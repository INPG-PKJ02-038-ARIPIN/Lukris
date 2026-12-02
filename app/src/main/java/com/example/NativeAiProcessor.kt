package com.example

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.MediaMetadataRetriever
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.LruCache
import androidx.core.content.ContextCompat
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.Segmentation
import com.google.mlkit.vision.segmentation.Segmenter
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Native On-Device AI & Speech Processor:
 * - ML Kit SelfieSegmenter (GPU/NNAPI accelerated when available) for Auto Background Removal / Cutout mattes
 * - LRU mask cache + non-blocking async request pipeline for real-time OpenGL ES preview
 * - Synchronous mask runner for Direct Native GLES Export
 * - Android SpeechRecognizer live dictation controller for Auto-Captions
 */
class NativeAiProcessor(
    private val context: Context,
    private val mediaDir: File,
    private val onSpeechEvent: (type: String, payload: JSONObject) -> Unit
) {
    private val maskExecutor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "MF-NativeAiSeg").apply { isDaemon = true }
    }

    private val streamSegmenter: Segmenter by lazy {
        val opts = SelfieSegmenterOptions.Builder()
            .setDetectorMode(SelfieSegmenterOptions.STREAM_MODE)
            .build()
        Segmentation.getClient(opts)
    }

    private val imageSegmenter: Segmenter by lazy {
        val opts = SelfieSegmenterOptions.Builder()
            .setDetectorMode(SelfieSegmenterOptions.SINGLE_IMAGE_MODE)
            .build()
        Segmentation.getClient(opts)
    }

    private val maskCache = object : LruCache<String, Bitmap>(24 * 1024 * 1024) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
        override fun entryRemoved(evicted: Boolean, key: String, oldValue: Bitmap, newValue: Bitmap?) {
            if (evicted && oldValue !== newValue) {
                try {
                    if (!oldValue.isRecycled) oldValue.recycle()
                } catch (_: Exception) {}
            }
        }
    }
    private val inFlightKeys = ConcurrentHashMap.newKeySet<String>()

    private val mainHandler = Handler(Looper.getMainLooper())
    private var speechRecognizer: SpeechRecognizer? = null
    @Volatile
    private var speechActive = false
    @Volatile
    private var speechLang = "id-ID"

    fun cacheKey(mediaId: String, timeMs: Long, isImage: Boolean): String {
        if (isImage) return "img:$mediaId"
        val qMs = ((timeMs / 40L) * 40L).coerceAtLeast(0L) // quantize ~25fps bucket for high scrub hit-rate
        return "vid:$mediaId:$qMs"
    }

    fun getCachedMask(key: String): Bitmap? {
        val bmp = maskCache.get(key)
        return if (bmp != null && !bmp.isRecycled) bmp else null
    }

    fun clearMaskCache() {
        try { maskCache.evictAll() } catch (_: Exception) {}
    }

    fun requestMaskAsync(
        key: String,
        mediaId: String,
        fileName: String,
        timeMs: Long,
        isImage: Boolean,
        onReady: () -> Unit
    ) {
        if (getCachedMask(key) != null) return
        if (!inFlightKeys.add(key)) return

        maskExecutor.execute {
            try {
                val srcBmp = loadFrameBitmapForSeg(mediaId, fileName, timeMs, isImage, maxSide = 320)
                if (srcBmp != null) {
                    val maskBmp = segmentBitmapSync(srcBmp, useStreamMode = !isImage)
                    if (!srcBmp.isRecycled) srcBmp.recycle()
                    if (maskBmp != null) {
                        maskCache.put(key, maskBmp)
                        onReady()
                    }
                }
            } catch (_: Exception) {
            } finally {
                inFlightKeys.remove(key)
            }
        }
    }

    fun getOrComputeMaskSync(
        key: String,
        mediaId: String,
        fileName: String,
        timeMs: Long,
        isImage: Boolean,
        sourceBitmap: Bitmap? = null
    ): Bitmap? {
        getCachedMask(key)?.let { return it }
        val ownsSource: Boolean
        val src = if (sourceBitmap != null && !sourceBitmap.isRecycled) {
            ownsSource = false
            downscaleBitmap(sourceBitmap, 384)
        } else {
            ownsSource = true
            loadFrameBitmapForSeg(mediaId, fileName, timeMs, isImage, maxSide = 384)
        } ?: return null

        return try {
            val maskBmp = segmentBitmapSync(src, useStreamMode = !isImage)
            if (maskBmp != null) {
                maskCache.put(key, maskBmp)
            }
            maskBmp
        } finally {
            if ((ownsSource || src !== sourceBitmap) && !src.isRecycled) {
                try { src.recycle() } catch (_: Exception) {}
            }
        }
    }

    fun segmentBitmapSync(srcBmp: Bitmap, useStreamMode: Boolean = true): Bitmap? {
        if (srcBmp.isRecycled || srcBmp.width < 8 || srcBmp.height < 8) return null
        val seg = if (useStreamMode) streamSegmenter else imageSegmenter
        val inputImage = InputImage.fromBitmap(srcBmp, 0)
        val latch = CountDownLatch(1)
        var maskBmp: Bitmap? = null

        seg.process(inputImage)
            .addOnSuccessListener { segMask ->
                try {
                    val mw = segMask.width
                    val mh = segMask.height
                    val buf = segMask.buffer
                    buf.rewind()
                    val pixels = IntArray(mw * mh)
                    for (i in 0 until (mw * mh)) {
                        val conf = buf.getFloat().coerceIn(0f, 1f)
                        val a = (conf * 255f).roundToInt().coerceIn(0, 255)
                        pixels[i] = Color.argb(a, a, a, a)
                    }
                    maskBmp = Bitmap.createBitmap(pixels, mw, mh, Bitmap.Config.ARGB_8888)
                } catch (_: Exception) {
                } finally {
                    latch.countDown()
                }
            }
            .addOnFailureListener {
                latch.countDown()
            }

        try {
            latch.await(2500L, TimeUnit.MILLISECONDS)
        } catch (_: Exception) {}
        return maskBmp
    }

    private fun resolveMediaFile(fileName: String, mediaId: String): File? {
        if (mediaId.isNotBlank()) {
            val proxy = File(mediaDir, VideoProxyWorker.proxyFileNameForId(mediaId))
            if (proxy.exists() && proxy.isFile && proxy.length() > 1024L) return proxy
        }
        if (fileName.isNotBlank()) {
            val clean = File(fileName).name
            val f = File(mediaDir, clean)
            if (f.exists() && f.isFile && f.length() > 0L) return f
        }
        return null
    }

    private fun downscaleBitmap(bmp: Bitmap, maxSide: Int): Bitmap {
        val w = bmp.width
        val h = bmp.height
        if (w <= maxSide && h <= maxSide) return bmp
        val s = min(maxSide.toFloat() / max(1, w), maxSide.toFloat() / max(1, h))
        val nw = max(16, (w * s).roundToInt())
        val nh = max(16, (h * s).roundToInt())
        return Bitmap.createScaledBitmap(bmp, nw, nh, true)
    }

    private fun loadFrameBitmapForSeg(
        mediaId: String,
        fileName: String,
        timeMs: Long,
        isImage: Boolean,
        maxSide: Int
    ): Bitmap? {
        val file = resolveMediaFile(fileName, mediaId) ?: return null
        return if (isImage) {
            try {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(file.absolutePath, bounds)
                var sample = 1
                while (bounds.outWidth / sample > maxSide || bounds.outHeight / sample > maxSide) {
                    sample *= 2
                }
                BitmapFactory.decodeFile(file.absolutePath, BitmapFactory.Options().apply { inSampleSize = sample })
            } catch (_: Exception) {
                null
            }
        } else {
            val mmr = MediaMetadataRetriever()
            try {
                mmr.setDataSource(file.absolutePath)
                val raw = mmr.getFrameAtTime(max(0L, timeMs) * 1000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    ?: mmr.getFrameAtTime(max(0L, timeMs) * 1000L)
                    ?: return null
                val scaled = downscaleBitmap(raw, maxSide)
                if (scaled !== raw && !raw.isRecycled) raw.recycle()
                scaled
            } catch (_: Exception) {
                null
            } finally {
                try { mmr.release() } catch (_: Exception) {}
            }
        }
    }

    fun startSpeechRecognition(langTag: String = "id-ID") {
        speechLang = langTag.ifBlank { Locale.getDefault().toLanguageTag() }
        mainHandler.post {
            val hasMic = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
            if (!hasMic) {
                onSpeechEvent("error", JSONObject().put("message", "Izin mikrofon diperlukan untuk Auto-Caption."))
                return@post
            }
            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                onSpeechEvent("error", JSONObject().put("message", "Layanan SpeechRecognizer perangkat tidak tersedia."))
                return@post
            }
            speechActive = true
            beginListeningSession()
        }
    }

    private fun beginListeningSession() {
        if (!speechActive) return
        try {
            speechRecognizer?.destroy()
        } catch (_: Exception) {}
        val sr = SpeechRecognizer.createSpeechRecognizer(context)
        speechRecognizer = sr
        sr.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
                onSpeechEvent("state", JSONObject().put("status", "listening").put("lang", speechLang))
            }
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {
                onSpeechEvent("rms", JSONObject().put("db", rmsdB.toDouble()))
            }
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onError(error: Int) {
                if (!speechActive) return
                // Restart automatically on benign silence/no-match while dictation toggle stays ON
                if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                    mainHandler.postDelayed({ if (speechActive) beginListeningSession() }, 180L)
                } else {
                    speechActive = false
                    onSpeechEvent("error", JSONObject().put("code", error).put("message", "SpeechRecognizer code $error"))
                }
            }
            override fun onResults(results: Bundle?) {
                val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val text = matches?.firstOrNull()?.trim().orEmpty()
                if (text.isNotEmpty()) {
                    onSpeechEvent("final", JSONObject().put("text", text).put("candidates", JSONArray(matches ?: emptyList<String>())))
                }
                if (speechActive) {
                    mainHandler.postDelayed({ if (speechActive) beginListeningSession() }, 120L)
                }
            }
            override fun onPartialResults(partialResults: Bundle?) {
                val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val text = matches?.firstOrNull()?.trim().orEmpty()
                if (text.isNotEmpty()) {
                    onSpeechEvent("partial", JSONObject().put("text", text))
                }
            }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, speechLang)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
        }
        try {
            sr.startListening(intent)
        } catch (e: Exception) {
            speechActive = false
            onSpeechEvent("error", JSONObject().put("message", e.message ?: "Speech start failed"))
        }
    }

    fun stopSpeechRecognition() {
        speechActive = false
        mainHandler.post {
            try { speechRecognizer?.stopListening() } catch (_: Exception) {}
            try { speechRecognizer?.destroy() } catch (_: Exception) {}
            speechRecognizer = null
            onSpeechEvent("state", JSONObject().put("status", "stopped"))
        }
    }

    fun release() {
        stopSpeechRecognition()
        clearMaskCache()
        try { streamSegmenter.close() } catch (_: Exception) {}
        try { imageSegmenter.close() } catch (_: Exception) {}
        try { maskExecutor.shutdownNow() } catch (_: Exception) {}
    }
}
