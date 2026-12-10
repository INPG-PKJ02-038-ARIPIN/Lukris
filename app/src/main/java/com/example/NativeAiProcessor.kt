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
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenter
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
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
 * - Multi-tier Background Removal & Video Matting:
 *   1. ONNX Runtime Mobile (RVM MobileNetV3 temporal video, U-2-Netp lightweight, IS-Net HD)
 *   2. Google ML Kit Subject Segmentation (general objects, pets, products & people)
 *   3. Offline OpenCV GrabCut saliency fallback (works 100% offline with zero downloaded models)
 * - Sequential video clip pre-baking + LRU mask cache for flicker-free GLES preview & export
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
    private val prebakeExecutor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "MF-NativeAiPrebake").apply { isDaemon = true }
    }

    val onnxEngine = OnnxBgRemovalEngine(context)

    private val subjectSegmenter: SubjectSegmenter by lazy {
        val opts = SubjectSegmenterOptions.Builder()
            .enableForegroundConfidenceMask()
            .build()
        SubjectSegmentation.getClient(opts)
    }

    private val maskCache = object : LruCache<String, Bitmap>(48 * 1024 * 1024) {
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
    private val activePrebakes = ConcurrentHashMap<String, Boolean>()

    private val mainHandler = Handler(Looper.getMainLooper())
    private var speechRecognizer: SpeechRecognizer? = null
    @Volatile
    private var speechActive = false
    @Volatile
    private var speechLang = "id-ID"

    fun cacheKey(mediaId: String, timeMs: Long, isImage: Boolean, modelId: String = "auto"): String {
        val normModel = normalizeModelId(modelId)
        if (isImage) return "img:$normModel:$mediaId"
        val qMs = ((timeMs / 40L) * 40L).coerceAtLeast(0L) // quantize ~25fps bucket for scrub & pre-bake hits
        return "vid:$normModel:$mediaId:$qMs"
    }

    private fun normalizeModelId(raw: String?): String {
        val clean = raw?.trim()?.lowercase(Locale.US).orEmpty()
        return when (clean) {
            OnnxBgRemovalEngine.MODEL_RVM,
            OnnxBgRemovalEngine.MODEL_U2NETP,
            OnnxBgRemovalEngine.MODEL_ISNET,
            "mlkit_subject",
            "opencv_saliency",
            "auto" -> clean
            else -> "auto"
        }
    }

    fun getCachedMask(key: String): Bitmap? {
        val bmp = maskCache.get(key)
        return if (bmp != null && !bmp.isRecycled) bmp else null
    }

    fun clearMaskCache(clearRecurrentState: Boolean = true) {
        try { maskCache.evictAll() } catch (_: Exception) {}
        if (clearRecurrentState) {
            onnxEngine.clearRecurrentStates(null)
        }
    }

    fun getModelsStatusJson(): String {
        val root = JSONObject()
        root.put("onnxModels", onnxEngine.getStatusJson())
        root.put("hasOpenCvFallback", OpenCvVisionEngine.isAvailable())
        root.put("hasMlKitSubject", true)
        return root.toString()
    }

    fun downloadModelAsync(modelId: String, onProgress: (JSONObject) -> Unit) {
        onnxEngine.downloadModelAsync(modelId) { payload ->
            if (payload.optString("status") == "ready") {
                clearMaskCache(clearRecurrentState = true)
            }
            onProgress(payload)
        }
    }

    fun deleteModel(modelId: String): Boolean {
        val deleted = onnxEngine.deleteModel(modelId)
        clearMaskCache(clearRecurrentState = true)
        return deleted
    }

    fun requestMaskAsync(
        key: String,
        mediaId: String,
        fileName: String,
        timeMs: Long,
        isImage: Boolean,
        modelId: String = "auto",
        onReady: () -> Unit
    ) {
        if (getCachedMask(key) != null) return
        if (!inFlightKeys.add(key)) return

        val resolvedModel = normalizeModelId(modelId)
        maskExecutor.execute {
            try {
                val maxSide = preferredInputSize(resolvedModel, isImage)
                val srcBmp = loadFrameBitmapForSeg(mediaId, fileName, timeMs, isImage, maxSide = maxSide)
                if (srcBmp != null) {
                    val maskBmp = segmentBitmapSync(
                        srcBmp = srcBmp,
                        isImage = isImage,
                        modelId = resolvedModel,
                        mediaId = mediaId,
                        timeMs = timeMs
                    )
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
        modelId: String = "auto",
        sourceBitmap: Bitmap? = null
    ): Bitmap? {
        getCachedMask(key)?.let { return it }
        val resolvedModel = normalizeModelId(modelId)
        val maxSide = preferredInputSize(resolvedModel, isImage)
        val ownsSource: Boolean
        val src = if (sourceBitmap != null && !sourceBitmap.isRecycled) {
            ownsSource = false
            downscaleBitmap(sourceBitmap, maxSide)
        } else {
            ownsSource = true
            loadFrameBitmapForSeg(mediaId, fileName, timeMs, isImage, maxSide = maxSide)
        } ?: return null

        return try {
            val maskBmp = segmentBitmapSync(
                srcBmp = src,
                isImage = isImage,
                modelId = resolvedModel,
                mediaId = mediaId,
                timeMs = timeMs
            )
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

    /**
     * Pre-bakes a video clip's AI matte masks sequentially in temporal order (25fps grid = 40ms)
     * so RVM MobileNetV3 recurrent states run smoothly with zero flicker during preview/export.
     */
    fun precomputeVideoMasksAsync(
        requestId: String,
        mediaId: String,
        fileName: String,
        proxyFileName: String,
        trimStartMs: Long,
        trimEndMs: Long,
        modelId: String,
        onProgress: (JSONObject) -> Unit
    ) {
        val normModel = normalizeModelId(modelId)
        activePrebakes[requestId] = true

        prebakeExecutor.execute {
            val chosenName = if (proxyFileName.isNotBlank()) proxyFileName else fileName
            val handle = MediaStorageHelper.openResolvedMedia(mediaDir, chosenName, mediaId)
                ?: MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId)
            if (handle == null) {
                activePrebakes.remove(requestId)
                onProgress(
                    JSONObject()
                        .put("requestId", requestId)
                        .put("status", "error")
                        .put("message", "Berkas video tidak dapat dibuka untuk pre-bake AI.")
                )
                return@execute
            }

            val mmr = MediaMetadataRetriever()
            try {
                handle.use { h ->
                    h.setDataSource(mmr)
                    val durMetaMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                        ?.toLongOrNull() ?: 0L
                    val startQ = ((max(0L, trimStartMs) / 40L) * 40L)
                    val endBound = if (trimEndMs > startQ) trimEndMs else max(startQ + 40L, durMetaMs)
                    val endQ = ((min(endBound, startQ + 60_000L) / 40L) * 40L).coerceAtLeast(startQ)

                    val stepMs = 40L
                    val totalSteps = (((endQ - startQ) / stepMs) + 1L).toInt().coerceAtLeast(1)
                    onnxEngine.clearRecurrentStates(mediaId)

                    val maxSide = preferredInputSize(normModel, isImage = false)
                    var processed = 0
                    var succeeded = 0
                    var t = startQ
                    while (t <= endQ && activePrebakes[requestId] == true) {
                        val key = cacheKey(mediaId, t, isImage = false, modelId = normModel)
                        if (getCachedMask(key) == null) {
                            val raw = mmr.getFrameAtTime(t * 1000L, MediaMetadataRetriever.OPTION_CLOSEST)
                                ?: mmr.getFrameAtTime(t * 1000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                            if (raw != null) {
                                val scaled = downscaleBitmap(raw, maxSide)
                                if (scaled !== raw && !raw.isRecycled) raw.recycle()
                                val mask = segmentBitmapSync(
                                    srcBmp = scaled,
                                    isImage = false,
                                    modelId = normModel,
                                    mediaId = mediaId,
                                    timeMs = t
                                )
                                if (!scaled.isRecycled) scaled.recycle()
                                if (mask != null) {
                                    maskCache.put(key, mask)
                                    succeeded++
                                }
                            }
                        } else {
                            succeeded++
                        }
                        processed++
                        if (processed == 1 || processed % 6 == 0 || processed >= totalSteps) {
                            onProgress(
                                JSONObject()
                                    .put("requestId", requestId)
                                    .put("status", "running")
                                    .put("progress", processed.toDouble() / totalSteps.toDouble())
                                    .put("processed", processed)
                                    .put("total", totalSteps)
                            )
                        }
                        t += stepMs
                    }

                    onProgress(
                        JSONObject()
                            .put("requestId", requestId)
                            .put("status", "done")
                            .put("progress", 1.0)
                            .put("processed", processed)
                            .put("succeeded", succeeded)
                            .put("total", totalSteps)
                    )
                }
            } catch (t: Throwable) {
                onProgress(
                    JSONObject()
                        .put("requestId", requestId)
                        .put("status", "error")
                        .put("message", t.message ?: "Pre-bake mask gagal")
                )
            } finally {
                activePrebakes.remove(requestId)
                try { mmr.release() } catch (_: Exception) {}
            }
        }
    }

    private fun preferredInputSize(modelId: String, isImage: Boolean): Int {
        return when (modelId) {
            OnnxBgRemovalEngine.MODEL_ISNET -> 1024
            OnnxBgRemovalEngine.MODEL_RVM -> 512
            OnnxBgRemovalEngine.MODEL_U2NETP -> 320
            "auto" -> when {
                isImage && onnxEngine.isModelDownloaded(OnnxBgRemovalEngine.MODEL_ISNET) -> 1024
                !isImage && onnxEngine.isModelDownloaded(OnnxBgRemovalEngine.MODEL_RVM) -> 512
                else -> 384
            }
            else -> 384
        }
    }

    fun segmentBitmapSync(
        srcBmp: Bitmap,
        useStreamMode: Boolean = true,
        isImage: Boolean = !useStreamMode,
        modelId: String = "auto",
        mediaId: String = "frame",
        timeMs: Long = 0L
    ): Bitmap? {
        if (srcBmp.isRecycled || srcBmp.width < 8 || srcBmp.height < 8) return null
        val normModel = normalizeModelId(modelId)

        val candidates: List<String> = when (normModel) {
            OnnxBgRemovalEngine.MODEL_RVM -> listOf(
                OnnxBgRemovalEngine.MODEL_RVM, "mlkit_subject", "opencv_saliency"
            )
            OnnxBgRemovalEngine.MODEL_U2NETP -> listOf(
                OnnxBgRemovalEngine.MODEL_U2NETP, "mlkit_subject", "opencv_saliency"
            )
            OnnxBgRemovalEngine.MODEL_ISNET -> listOf(
                OnnxBgRemovalEngine.MODEL_ISNET, OnnxBgRemovalEngine.MODEL_U2NETP, "mlkit_subject", "opencv_saliency"
            )
            "mlkit_subject" -> listOf("mlkit_subject", "opencv_saliency")
            "opencv_saliency" -> listOf("opencv_saliency")
            else -> if (isImage) {
                listOf(
                    OnnxBgRemovalEngine.MODEL_ISNET,
                    OnnxBgRemovalEngine.MODEL_U2NETP,
                    OnnxBgRemovalEngine.MODEL_RVM,
                    "mlkit_subject",
                    "opencv_saliency"
                )
            } else {
                listOf(
                    OnnxBgRemovalEngine.MODEL_RVM,
                    OnnxBgRemovalEngine.MODEL_U2NETP,
                    OnnxBgRemovalEngine.MODEL_ISNET,
                    "mlkit_subject",
                    "opencv_saliency"
                )
            }
        }

        for (candidate in candidates) {
            val result: Bitmap? = when (candidate) {
                OnnxBgRemovalEngine.MODEL_RVM,
                OnnxBgRemovalEngine.MODEL_U2NETP,
                OnnxBgRemovalEngine.MODEL_ISNET -> {
                    if (onnxEngine.isModelDownloaded(candidate)) {
                        onnxEngine.segmentBitmap(candidate, mediaId, timeMs, isImage, srcBmp)
                    } else {
                        null
                    }
                }
                "mlkit_subject" -> runSubjectSegmentation(srcBmp)
                "opencv_saliency" -> OpenCvVisionEngine.segmentForegroundMask(srcBmp)
                else -> null
            }
            if (result != null) return result
        }
        return null
    }

    private fun runSubjectSegmentation(srcBmp: Bitmap): Bitmap? {
        val inputImage = InputImage.fromBitmap(srcBmp, 0)
        val latch = CountDownLatch(1)
        var maskBmp: Bitmap? = null

        try {
            subjectSegmenter.process(inputImage)
                .addOnSuccessListener { result ->
                    try {
                        val buf = result.foregroundConfidenceMask
                        if (buf != null) {
                            buf.rewind()
                            val mw = srcBmp.width
                            val mh = srcBmp.height
                            val count = mw * mh
                            if (buf.remaining() >= count) {
                                val pixels = IntArray(count)
                                for (i in 0 until count) {
                                    val conf = buf.get().coerceIn(0f, 1f)
                                    val a = (conf * 255f).roundToInt().coerceIn(0, 255)
                                    pixels[i] = Color.argb(a, a, a, a)
                                }
                                maskBmp = Bitmap.createBitmap(pixels, mw, mh, Bitmap.Config.ARGB_8888)
                            }
                        }
                    } catch (_: Exception) {
                    } finally {
                        latch.countDown()
                    }
                }
                .addOnFailureListener {
                    latch.countDown()
                }

            latch.await(2800L, TimeUnit.MILLISECONDS)
        } catch (_: Throwable) {}
        return maskBmp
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
        val handle = MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId) ?: return null
        return handle.use { h ->
            if (isImage) {
                try {
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    h.decodeBitmap(bounds)
                    var sample = 1
                    while (bounds.outWidth / sample > maxSide || bounds.outHeight / sample > maxSide) {
                        sample *= 2
                    }
                    h.decodeBitmap(BitmapFactory.Options().apply { inSampleSize = sample })
                } catch (_: Exception) {
                    null
                }
            } else {
                val mmr = MediaMetadataRetriever()
                try {
                    h.setDataSource(mmr)
                    val raw = mmr.getFrameAtTime(max(0L, timeMs) * 1000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                        ?: mmr.getFrameAtTime(max(0L, timeMs) * 1000L)
                        ?: return@use null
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
        activePrebakes.clear()
        stopSpeechRecognition()
        clearMaskCache(clearRecurrentState = true)
        onnxEngine.release()
        try { subjectSegmenter.close() } catch (_: Exception) {}
        try { maskExecutor.shutdownNow() } catch (_: Exception) {}
        try { prebakeExecutor.shutdownNow() } catch (_: Exception) {}
    }
}
