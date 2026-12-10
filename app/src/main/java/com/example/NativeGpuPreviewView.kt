package com.example

import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.ExifInterface
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLUtils
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Base64
import android.util.LruCache
import android.view.Choreographer
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.widget.FrameLayout
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Hardware-accelerated GPU Preview Compositor using MediaCodec -> SurfaceTexture (OES)
 * and OpenGL ES 2.0 shaders inside a TextureView.
 *
 * Tuned for mobile GPUs (including MediaTek Helio G88 / Mali-G52 MC2):
 * - 6 OES texture slots with max 4 active concurrent hardware decoders & non-blocking async eviction
 * - Seek-in-flight tracking + EOS clamp to prevent mid-playback seek loops & freezes
 * - Upright layer UV space before uTexMatrix conversion for accurate portrait video effects
 * - Zero-WebGL full-scene support: backgrounds (color/gradient/blur), images, uploaded text/shape/GIF/cutout
 *   textures, 16 stacked VFX (ping-pong FBO), 8-channel HSL, outline, stabilizer, adjustment layers, motion blur
 */
class NativeGpuPreviewView(
    context: Context,
    private val mediaDir: File
) : TextureView(context), TextureView.SurfaceTextureListener {

    private data class VfxPassSpec(
        val shaderId: Float,
        val intensity: Float,
        val timeSec: Float
    )

    private data class MotionSubPassSpec(
        val mvp: FloatArray,
        val alpha: Float,
        val timeMs: Long,
        val timeSec: Float,
        val hasTint: Boolean = false,
        val tintR: Float = 1f,
        val tintG: Float = 1f,
        val tintB: Float = 1f,
        val tintA: Float = 0f,
        val uvRectX: Float = 0f,
        val uvRectY: Float = 0f,
        val uvRectW: Float = 1f,
        val uvRectH: Float = 1f
    )

    private data class LayerRenderSpec(
        val id: String,
        val type: String, // "video" | "image" | "uploaded" | "adjustment"
        val mediaId: String,
        val fileName: String,
        val texKey: String,
        val timeMs: Long,
        val isPlaying: Boolean,
        val reversed: Boolean,
        val mvp: FloatArray,
        val alpha: Float,
        val brightness: Float,
        val contrast: Float,
        val saturation: Float,
        val temperature: Float,
        val tint: Float,
        val exposure: Float,
        val highlights: Float,
        val shadows: Float,
        val fade: Float,
        val sharpen: Float,
        val blur: Float,
        val vignette: Float,
        val grain: Float,
        val texelX: Float,
        val texelY: Float,
        val chromaOn: Float,
        val chromaR: Float,
        val chromaG: Float,
        val chromaB: Float,
        val chromaSim: Float,
        val chromaInt: Float = 1f,
        val chromaSmooth: Float,
        val chromaSpill: Float,
        val outlineW: Float,
        val outlineR: Float,
        val outlineG: Float,
        val outlineB: Float,
        val maskType: Float,
        val maskOffsetX: Float,
        val maskOffsetY: Float,
        val maskScaleX: Float,
        val maskScaleY: Float,
        val maskRot: Float,
        val maskFeather: Float,
        val maskInvert: Float,
        val cropL: Float,
        val cropT: Float,
        val cropR: Float,
        val cropB: Float,
        val stabDx: Float,
        val stabDy: Float,
        val stabRot: Float,
        val stabScale: Float,
        val wipeType: Float,
        val wipeProgress: Float,
        val timeSec: Float,
        val blendMode: String,
        val vfxList: List<VfxPassSpec>,
        val hslFlat: FloatArray?, // 24 floats when active
        val tintOn: Boolean,
        val tintR: Float,
        val tintG: Float,
        val tintB: Float,
        val tintA: Float,
        val subPasses: List<MotionSubPassSpec>?,
        val isProxy: Boolean = false,
        val stabShearX: Float = 0f,
        val stabMesh: FloatArray? = null,
        val lutKey: String = "",
        val lutIntensity: Float = 1f,
        val superResolution: Float = 0f,
        val aiSegOn: Boolean = false,
        val aiSegFeather: Float = 0.08f,
        val aiSegInvert: Boolean = false,
        val aiSegThreshold: Float = 0.48f,
        val aiSegModel: String = "auto",
        val particles: List<MotionSubPassSpec>? = null
    ) {
        fun isPlainPass(): Boolean = NativePlaybackHelpers.isPlainShaderPass(
            brightness = brightness,
            contrast = contrast,
            saturation = saturation,
            temperature = temperature,
            tint = tint,
            exposure = exposure,
            highlights = highlights,
            shadows = shadows,
            fade = fade,
            sharpen = sharpen,
            superResolution = superResolution,
            blur = blur,
            vignette = vignette,
            grain = grain,
            chromaOn = chromaOn,
            outlineW = outlineW,
            maskType = maskType,
            cropL = cropL,
            cropT = cropT,
            cropR = cropR,
            cropB = cropB,
            stabDx = stabDx,
            stabDy = stabDy,
            stabRot = stabRot,
            stabScale = stabScale,
            stabShearX = stabShearX,
            hasStabMesh = stabMesh != null,
            wipeType = wipeType,
            hasVfx = vfxList.isNotEmpty(),
            hasHsl = hslFlat != null,
            tintOn = tintOn,
            lutActive = lutKey.isNotBlank() && lutIntensity > 0.005f,
            aiSegOn = aiSegOn
        )
    }

    private data class PrewarmSpec(
        val mediaId: String,
        val fileName: String,
        val entryTimeMs: Long,
        val isProxy: Boolean = false
    )

    private data class SceneSpec(
        val bgMode: String,
        val bgColor: Int,
        val grad0: Int,
        val grad1: Int,
        val bgBlurLayer: LayerRenderSpec?,
        val isPlaying: Boolean,
        val layers: List<LayerRenderSpec>,
        val prewarm: List<PrewarmSpec>,
        val prePassLayers: List<LayerRenderSpec>? = null,
        val useDepth: Boolean = false
    )

    private data class ImageTexEntry(
        val texId: Int,
        var lastUsedSeq: Long,
        val byteCount: Int = 0
    )

    private class UploadedTexEntry(
        @Volatile var token: String,
        @Volatile var latestRequestedToken: String = token,
        @Volatile var pendingBmp: Bitmap? = null,
        @Volatile var dirty: Boolean = false,
        var texId: Int = 0,
        @Volatile var byteCount: Int = 0
    )

    private class LutTexEntry(
        @Volatile var size: Int,
        @Volatile var pendingBmp: Bitmap? = null,
        @Volatile var dirty: Boolean = false,
        var texId: Int = 0,
        @Volatile var byteCount: Int = 0
    )

    private class AiMaskTexEntry(
        var cacheKey: String = "",
        var texId: Int = 0,
        var byteCount: Int = 0
    )

    private class VideoFallbackTexEntry(
        val slotKey: String,
        @Volatile var requestedBucket: Long = -1L,
        @Volatile var uploadedBucket: Long = -1L,
        @Volatile var pendingBmp: Bitmap? = null,
        @Volatile var dirty: Boolean = false,
        var texId: Int = 0,
        @Volatile var byteCount: Int = 0,
        @Volatile var lastUsedSeq: Long = 0L,
        @Volatile var inFlight: Boolean = false
    )

    private class OesSlot(
        val slotId: Int,
        val texId: Int,
        val surfaceTexture: SurfaceTexture,
        val surface: Surface
    ) {
        val surfaceTextureIdentity: Int = System.identityHashCode(surfaceTexture)
        val surfaceIdentity: Int = System.identityHashCode(surface)
        val texMatrix = FloatArray(16).apply {
            android.opengl.Matrix.setIdentityM(this, 0)
        }
        val framePendingUpdate = AtomicBoolean(false)
        @Volatile var hasFrame = false
        @Volatile var boundMediaId: String? = null
        @Volatile var ownerSlot: VideoDecoderSlot? = null
        @Volatile var inUseByDecoder = false
        @Volatile var frameAvailableCount = 0L
        @Volatile var updateTexImageCount = 0L
        @Volatile var lastFrameTimestampNs = 0L
        @Volatile var lastUpdateTexImageError = ""
        @Volatile var texMatrixValid = true
        var lastUsedSeq: Long = 0L

        @Synchronized
        fun resetForAcquire(mediaId: String, seq: Long) {
            boundMediaId = mediaId
            inUseByDecoder = true
            hasFrame = false
            framePendingUpdate.set(false)
            frameAvailableCount = 0L
            updateTexImageCount = 0L
            lastFrameTimestampNs = 0L
            lastUpdateTexImageError = ""
            texMatrixValid = true
            android.opengl.Matrix.setIdentityM(texMatrix, 0)
            lastUsedSeq = seq
        }

        @Synchronized
        fun releaseOwner(expectedOwner: VideoDecoderSlot) {
            if (ownerSlot === expectedOwner) {
                if (boundMediaId == expectedOwner.slotKey) {
                    boundMediaId = null
                }
                ownerSlot = null
                hasFrame = false
                framePendingUpdate.set(false)
                inUseByDecoder = false
                android.opengl.Matrix.setIdentityM(texMatrix, 0)
            } else if (boundMediaId == expectedOwner.slotKey && ownerSlot == null) {
                boundMediaId = null
            }
        }

        fun updateTexImageSafe(): Boolean {
            return try {
                surfaceTexture.updateTexImage()
                surfaceTexture.getTransformMatrix(texMatrix)
                updateTexImageCount++
                lastFrameTimestampNs = try { surfaceTexture.timestamp } catch (_: Exception) { 0L }
                texMatrixValid = NativePlaybackHelpers.isTransformMatrixValid(texMatrix)
                lastUpdateTexImageError = ""
                hasFrame = true
                true
            } catch (t: Throwable) {
                val msg = t.message ?: t.javaClass.simpleName
                if (lastUpdateTexImageError != msg) {
                    lastUpdateTexImageError = msg
                    NativeRuntimeLogStore.log(
                        "gpu",
                        "error",
                        "OesSlot($slotId, media=$boundMediaId) updateTexImage gagal: $msg",
                        "NativeGpuPreview"
                    )
                }
                false
            }
        }

        fun release() {
            try { surface.release() } catch (_: Exception) {}
            try { surfaceTexture.release() } catch (_: Exception) {}
        }
    }

    private inner class VideoDecoderSlot(
        val slotKey: String,
        val mediaId: String,
        val fileName: String,
        val sourceKey: String,
        val oesSlot: OesSlot,
        @Volatile var timelineLayerId: String,
        private val useHardwareGpu: Boolean,
        private val isPrewarm: Boolean = false,
        private val allowBoostHints: Boolean = true,
        private val preferProxy: Boolean = false
    ) {
        val decoderId: String = "dec_${decoderSeqCounter.incrementAndGet()}_${mediaId.take(6)}"
        private val lock = Object()
        private val running = AtomicBoolean(true)
        private val desiredTimeUs = AtomicLong(0L)
        @Volatile private var desiredPlaying = false
        @Volatile private var desiredReversed = false
        @Volatile private var currentPtsUs = -1L
        @Volatile private var seekInFlightTargetUs = -1L
        @Volatile private var dirtyTarget = true
        @Volatile var decoderState = "CREATED"
            private set
        @Volatile var sourceUriOrHandle = ""
            private set
        @Volatile var extractorTrackIndex = -1
            private set
        @Volatile var codecConfigured = false
            private set
        @Volatile var codecStarted = false
            private set
        @Volatile var inputQueuedCount = 0L
            private set
        @Volatile var outputReceivedCount = 0L
            private set
        @Volatile var renderedOutputCount = 0L
            private set
        @Volatile var lastOutputPtsUs = -1L
            private set
        @Volatile var lastOutputSize = 0
            private set
        @Volatile var firstOutputTimestampNs = 0L
            private set
        @Volatile var isHardwareCodec = false
            private set
        @Volatile var activeCodecName = ""
            private set
        @Volatile var sourceCodecLabel = ""
            private set
        @Volatile var sourceWidth = 0
            private set
        @Volatile var sourceHeight = 0
            private set
        @Volatile var sourceFps = 0f
            private set
        @Volatile private var framePeriodUs = 33_333L
        @Volatile var avgDecodeMs = -1f
            private set
        @Volatile var droppedFrames = 0L
            private set
        @Volatile var isProxyStream = fileName.startsWith("proxy_") || preferProxy
        private var worker: Thread? = null

        fun resetSessionMetrics() {
            droppedFrames = 0L
        }

        fun isAlive(): Boolean = running.get() && (worker?.isAlive == true)

        fun start(initialTimeMs: Long, playing: Boolean, reversed: Boolean = false) {
            desiredTimeUs.set(max(0L, initialTimeMs) * 1000L)
            desiredPlaying = playing
            desiredReversed = reversed
            dirtyTarget = true
            decoderState = "STARTING"
            worker = Thread({ decodeLoop() }, "MF-NatDec-${mediaId.take(6)}").apply {
                priority = Thread.MAX_PRIORITY - 1
                start()
            }
        }

        fun requestTarget(timeMs: Long, playing: Boolean, reversed: Boolean = false) {
            val nextUs = max(0L, timeMs) * 1000L
            val prevUs = desiredTimeUs.getAndSet(nextUs)
            val prevPlay = desiredPlaying
            val prevRev = desiredReversed
            desiredPlaying = playing
            desiredReversed = reversed
            val wakeTolUs = if (previewQuality == "low") 14_000L else 5_000L
            if (abs(nextUs - prevUs) > wakeTolUs || prevPlay != playing || prevRev != reversed) {
                dirtyTarget = true
                synchronized(lock) { lock.notifyAll() }
            }
        }

        fun releaseAsync() {
            running.set(false)
            decoderState = "RELEASING"
            synchronized(lock) { lock.notifyAll() }
        }

        fun joinAndFinalizeRelease(waitMs: Long) {
            val w = worker
            worker = null
            try {
                if (waitMs > 0L) w?.join(waitMs)
            } catch (_: Exception) {}
            if (w == null || !w.isAlive) {
                oesSlot.releaseOwner(this)
                decoderState = "RELEASED"
            }
        }

        fun release() {
            releaseAsync()
            joinAndFinalizeRelease(750L)
        }

        private fun findCodecName(mime: String, wantHardware: Boolean): String? {
            return try {
                val list = MediaCodecList(MediaCodecList.REGULAR_CODECS)
                val matching = list.codecInfos.filter { info ->
                    !info.isEncoder &&
                        !info.name.contains(".secure", ignoreCase = true) &&
                        info.supportedTypes.any { it.equals(mime, ignoreCase = true) }
                }
                val filtered = matching.filter { info ->
                    val isHw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        info.isHardwareAccelerated
                    } else {
                        !info.name.startsWith("OMX.google.", ignoreCase = true) &&
                            !info.name.startsWith("c2.android.", ignoreCase = true)
                    }
                    isHw == wantHardware
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    filtered.firstOrNull { !it.isAlias }?.name ?: filtered.firstOrNull()?.name
                } else {
                    filtered.firstOrNull()?.name
                }
            } catch (_: Exception) {
                null
            }
        }

        private fun copyVideoFormat(baseFormat: MediaFormat, mime: String, applyBoostHints: Boolean): MediaFormat {
            val fmt = MediaFormat()
            fmt.setString(MediaFormat.KEY_MIME, mime)
            val intKeys = listOf(
                MediaFormat.KEY_WIDTH,
                MediaFormat.KEY_HEIGHT,
                MediaFormat.KEY_FRAME_RATE,
                MediaFormat.KEY_ROTATION,
                MediaFormat.KEY_PROFILE,
                MediaFormat.KEY_LEVEL,
                MediaFormat.KEY_MAX_INPUT_SIZE,
                MediaFormat.KEY_COLOR_STANDARD,
                MediaFormat.KEY_COLOR_TRANSFER,
                MediaFormat.KEY_COLOR_RANGE
            )
            for (k in intKeys) {
                if (baseFormat.containsKey(k)) {
                    try { fmt.setInteger(k, baseFormat.getInteger(k)) } catch (_: Exception) {}
                }
            }
            for (csd in listOf("csd-0", "csd-1", "csd-2")) {
                if (baseFormat.containsKey(csd)) {
                    try {
                        baseFormat.getByteBuffer(csd)?.let { bb ->
                            val dup = bb.duplicate()
                            dup.clear()
                            fmt.setByteBuffer(csd, dup)
                        }
                    } catch (_: Exception) {}
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && applyBoostHints) {
                try { fmt.setInteger(MediaFormat.KEY_PRIORITY, 0) } catch (_: Exception) {}
                try { fmt.setInteger(MediaFormat.KEY_OPERATING_RATE, operatingRateForQuality()) } catch (_: Exception) {}
            }
            return fmt
        }

        private fun startCodecWithFallback(
            mime: String,
            baseFormat: MediaFormat,
            forceSoftware: Boolean = false
        ): MediaCodec? {
            val attempts = mutableListOf<Triple<String?, Boolean, Boolean>>() // codecName, boostHints, useRawFormat
            val hwName = if (forceSoftware) null else findCodecName(mime, true)
            val swName = findCodecName(mime, false)
            // Avoid realtime/high-operating-rate boost hints when prewarming or when multiple decoders run
            // (MediaTek/mobile HW codecs can stall a 2nd concurrent instance when boost hints are set).
            val projectedCount = if (allowBoostHints && videoSlots.size <= 1) 1 else max(2, videoSlots.size)
            val useBoostHints = NativePlaybackHelpers.shouldAllowDecoderBoostHints(isPrewarm, projectedCount)
            if (useHardwareGpu && !forceSoftware) {
                if (hwName != null) {
                    attempts += Triple(hwName, useBoostHints, false)
                    if (useBoostHints) attempts += Triple(hwName, false, false)
                }
                attempts += Triple(null, false, false)
                if (swName != null) attempts += Triple(swName, false, false)
                if (swName != null) attempts += Triple(swName, false, true)
                attempts += Triple(null, false, true)
            } else {
                if (swName != null) attempts += Triple(swName, false, false)
                if (swName != null) attempts += Triple(swName, false, true)
                attempts += Triple(null, false, false)
                attempts += Triple(null, false, true)
            }

            var lastErr = ""
            for ((codecName, applyBoostHints, useRawFormat) in attempts) {
                var candidate: MediaCodec? = null
                try {
                    val fmt = if (useRawFormat) {
                        for (csd in listOf("csd-0", "csd-1", "csd-2")) {
                            try { baseFormat.getByteBuffer(csd)?.clear() } catch (_: Exception) {}
                        }
                        baseFormat
                    } else {
                        copyVideoFormat(baseFormat, mime, applyBoostHints)
                    }
                    val created = if (codecName != null) {
                        MediaCodec.createByCodecName(codecName)
                    } else {
                        MediaCodec.createDecoderByType(mime)
                    }
                    candidate = created
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        try {
                            val caps = created.codecInfo.getCapabilitiesForType(mime)
                            val w = if (baseFormat.containsKey(MediaFormat.KEY_WIDTH)) baseFormat.getInteger(MediaFormat.KEY_WIDTH) else 0
                            val h = if (baseFormat.containsKey(MediaFormat.KEY_HEIGHT)) baseFormat.getInteger(MediaFormat.KEY_HEIGHT) else 0
                            if (w > 0 && h > 0 && caps?.videoCapabilities?.isSizeSupported(w, h) == false && codecName != null) {
                                created.release()
                                candidate = null
                                continue
                            }
                            if (!useRawFormat && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && applyBoostHints &&
                                caps?.isFeatureSupported(MediaCodecInfo.CodecCapabilities.FEATURE_LowLatency) == true
                            ) {
                                fmt.setInteger(MediaFormat.KEY_LOW_LATENCY, 1)
                            }
                        } catch (_: Exception) {}
                    }
                    created.configure(fmt, oesSlot.surface, null, 0)
                    codecConfigured = true
                    created.start()
                    codecStarted = true
                    decoderState = "RUNNING"
                    activeCodecName = try { created.name } catch (_: Exception) { codecName ?: "" }
                    isHardwareCodec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        try { created.codecInfo.isHardwareAccelerated } catch (_: Exception) { false }
                    } else {
                        !activeCodecName.startsWith("OMX.google.", ignoreCase = true) &&
                            !activeCodecName.startsWith("c2.android.", ignoreCase = true)
                    }
                    return created
                } catch (e: Exception) {
                    codecConfigured = false
                    codecStarted = false
                    lastErr = "${codecName ?: "default"}(raw=$useRawFormat): ${e.message ?: e.javaClass.simpleName}"
                    try { candidate?.release() } catch (_: Exception) {}
                }
            }
            decoderState = "CODEC_ERROR"
            NativeRuntimeLogStore.log(
                "gpu",
                "error",
                "startCodecWithFallback($decoderId, $mediaId, $mime) semua kandidat gagal: $lastErr",
                "NativeGpuPreview"
            )
            return null
        }

        private fun decodeLoop() {
            var mediaHandle: MediaStorageHelper.ResolvedMediaHandle? = null
            var extractor: MediaExtractor? = null
            var codec: MediaCodec? = null
            try {
                decoderState = "OPENING"
                mediaHandle = MediaStorageHelper.openResolvedMedia(
                    mediaDir,
                    fileName,
                    mediaId,
                    allowProxyFallback = true,
                    preferProxy = preferProxy
                ) ?: run {
                    decoderState = "OPEN_FAILED"
                    NativeRuntimeLogStore.log(
                        "gpu",
                        "error",
                        "openResolvedMedia($decoderId, $mediaId, $fileName) null — file video tidak dapat dibuka",
                        "NativeGpuPreview"
                    )
                    return
                }
                isProxyStream = mediaHandle.isProxy
                val srcEntry = MediaStorageHelper.findSourceEntry(mediaId, fileName)
                sourceUriOrHandle = when {
                    mediaHandle.isProxy && mediaHandle.file != null -> "proxy://${mediaHandle.file.name}"
                    mediaHandle.file != null -> mediaHandle.file.absolutePath
                    srcEntry != null && srcEntry.sourceUri.isNotBlank() -> srcEntry.sourceUri
                    srcEntry != null && srcEntry.sourcePath.isNotBlank() -> srcEntry.sourcePath
                    else -> mediaHandle.key
                }
                extractor = MediaExtractor()
                mediaHandle.setDataSource(extractor)
                var videoTrack = -1
                var videoFormat: MediaFormat? = null
                for (i in 0 until extractor.trackCount) {
                    val fmt = extractor.getTrackFormat(i)
                    val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                    if (mime.startsWith("video/")) {
                        videoTrack = i
                        videoFormat = fmt
                        break
                    }
                }
                if (videoTrack < 0 || videoFormat == null) {
                    decoderState = "NO_VIDEO_TRACK"
                    return
                }
                extractorTrackIndex = videoTrack
                extractor.selectTrack(videoTrack)
                val mime = videoFormat.getString(MediaFormat.KEY_MIME) ?: return
                sourceCodecLabel = when (mime.lowercase()) {
                    "video/avc" -> "H.264"
                    "video/hevc" -> "HEVC"
                    "video/x-vnd.on2.vp9" -> "VP9"
                    "video/x-vnd.on2.vp8" -> "VP8"
                    "video/av01" -> "AV1"
                    "video/mp4v-es" -> "MPEG-4"
                    else -> mime.removePrefix("video/").uppercase()
                }
                sourceWidth = if (videoFormat.containsKey(MediaFormat.KEY_WIDTH)) {
                    try { videoFormat.getInteger(MediaFormat.KEY_WIDTH) } catch (_: Exception) { 0 }
                } else 0
                sourceHeight = if (videoFormat.containsKey(MediaFormat.KEY_HEIGHT)) {
                    try { videoFormat.getInteger(MediaFormat.KEY_HEIGHT) } catch (_: Exception) { 0 }
                } else 0
                sourceFps = if (videoFormat.containsKey(MediaFormat.KEY_FRAME_RATE)) {
                    try { videoFormat.getInteger(MediaFormat.KEY_FRAME_RATE).toFloat() } catch (_: Exception) {
                        try { videoFormat.getFloat(MediaFormat.KEY_FRAME_RATE) } catch (_: Exception) { 0f }
                    }
                } else 0f
                framePeriodUs = if (sourceFps > 1f) {
                    (1_000_000f / sourceFps).toLong().coerceIn(4_000L, 100_000L)
                } else 33_333L

                val forceSwStart = !useHardwareGpu || SystemClock.uptimeMillis() < (hwFallbackUntilMs[mediaId] ?: 0L)
                var c = startCodecWithFallback(mime, videoFormat, forceSoftware = forceSwStart) ?: return
                codec = c
                NativeRuntimeLogStore.log(
                    "gpu",
                    "info",
                    "Decoder start id=$decoderId layer=$timelineLayerId media=$mediaId codec=$activeCodecName(hw=$isHardwareCodec) track=$videoTrack oesSlot=${oesSlot.slotId}(tex=${oesSlot.texId}) proxy=$isProxyStream src=$sourceUriOrHandle",
                    "NativeGpuPreview"
                )
                var codecStartedUptimeMs = SystemClock.uptimeMillis()
                var fellBackToSoftware = !isHardwareCodec

                val info = MediaCodec.BufferInfo()
                var inputEos = false
                var outputEos = false
                var pendingOutIdx = -1
                var pendingOutPtsUs = -1L
                var pendingOutSize = 0
                var pendingOutEos = false
                var pendingStepStartNs = 0L

                // Early PTS-delta estimator when container omits KEY_FRAME_RATE (common on mobile HEVC recordings)
                var lastDeltaMeasurePtsUs = -1L
                var ptsDeltaSumUs = 0L
                var ptsDeltaCount = 0

                fun markRenderedOutput(ptsUs: Long, size: Int) {
                    renderedOutputCount++
                    lastOutputPtsUs = ptsUs
                    lastOutputSize = size
                    if (firstOutputTimestampNs == 0L) {
                        firstOutputTimestampNs = System.nanoTime()
                        NativeRuntimeLogStore.log(
                            "gpu",
                            "ok",
                            "First frame rendered id=$decoderId layer=$timelineLayerId media=$mediaId pts=${ptsUs / 1000L}ms size=$size oesSlot=${oesSlot.slotId}(tex=${oesSlot.texId})",
                            "NativeGpuPreview"
                        )
                    }
                }

                fun releasePendingOutput(render: Boolean) {
                    val idx = pendingOutIdx
                    val size = pendingOutSize
                    val pts = pendingOutPtsUs
                    if (idx >= 0) {
                        pendingOutIdx = -1
                        try {
                            c.releaseOutputBuffer(idx, render)
                            if (render && size > 0) {
                                markRenderedOutput(pts, size)
                            }
                        } catch (_: Exception) {}
                    }
                }

                fun switchToSoftwareCodec(reason: String): Boolean {
                    if (fellBackToSoftware || !running.get()) return false
                    fellBackToSoftware = true
                    hwFallbackUntilMs[mediaId] = SystemClock.uptimeMillis() + 20_000L
                    NativeRuntimeLogStore.log(
                        "gpu",
                        "warn",
                        "$reason untuk $mediaId ($activeCodecName), fallback ke SW decoder",
                        "NativeGpuPreview"
                    )
                    releasePendingOutput(render = false)
                    try { c.stop() } catch (_: Exception) {}
                    try { c.release() } catch (_: Exception) {}
                    codec = null
                    val swCodec = startCodecWithFallback(mime, videoFormat, forceSoftware = true)
                        ?: return false
                    c = swCodec
                    codec = swCodec
                    codecStartedUptimeMs = SystemClock.uptimeMillis()
                    try {
                        extractor.seekTo(desiredTimeUs.get(), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
                    } catch (_: Exception) {}
                    inputEos = false
                    outputEos = false
                    currentPtsUs = -1L
                    seekInFlightTargetUs = desiredTimeUs.get()
                    dirtyTarget = true
                    return true
                }

                fun canCountDrop(): Boolean =
                    playbackSessionActive &&
                        desiredPlaying &&
                        (SystemClock.uptimeMillis() - playbackSessionStartUptimeMs) >= 280L

                fun recordDecodedPtsDelta(pts: Long, isInPreroll: Boolean) {
                    if (sourceFps > 1f || isInPreroll || pts <= 0L) {
                        if (isInPreroll) lastDeltaMeasurePtsUs = -1L
                        return
                    }
                    val prev = lastDeltaMeasurePtsUs
                    lastDeltaMeasurePtsUs = pts
                    if (prev >= 0L) {
                        val dt = pts - prev
                        if (dt in 4_000L..100_000L) {
                            ptsDeltaSumUs += dt
                            ptsDeltaCount++
                            if (ptsDeltaCount >= 4) {
                                val avgDt = ptsDeltaSumUs.toDouble() / ptsDeltaCount.toDouble()
                                if (avgDt > 1000.0) {
                                    val estFps = (1_000_000.0 / avgDt).roundToInt().toFloat().coerceIn(10f, 240f)
                                    sourceFps = estFps
                                    framePeriodUs = (1_000_000f / estFps).toLong().coerceIn(4_000L, 100_000L)
                                }
                            }
                        }
                    }
                }

                fun feedInputPackets(maxPackets: Int, allowWaitFirst: Boolean) {
                    var fed = 0
                    while (!inputEos && fed < maxPackets && running.get()) {
                        val timeoutUs = if (fed == 0 && allowWaitFirst) 8_000L else 0L
                        val inIdx = c.dequeueInputBuffer(timeoutUs)
                        if (inIdx < 0) break
                        val buf = c.getInputBuffer(inIdx)
                        if (buf != null) {
                            val size = extractor.readSampleData(buf, 0)
                            if (size < 0) {
                                c.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                inputEos = true
                            } else {
                                val pts = extractor.sampleTime
                                c.queueInputBuffer(inIdx, 0, size, pts, 0)
                                inputQueuedCount++
                                extractor.advance()
                            }
                        }
                        fed++
                    }
                }

                try {
                    while (running.get()) {
                        try {
                            val targetUs = desiredTimeUs.get()
                            val playing = desiredPlaying
                            val rev = desiredReversed

                            if (!dirtyTarget && !playing && currentPtsUs >= 0L && pendingOutIdx < 0 && seekInFlightTargetUs < 0L) {
                                synchronized(lock) {
                                    if (running.get() && !dirtyTarget && !desiredPlaying && seekInFlightTargetUs < 0L) {
                                        lock.wait(120)
                                    }
                                }
                                continue
                            }

                            val backTol = if (rev) 18_000L else if (playing) 220_000L else 90_000L
                            val fwdSeekThresholdUs = if (playing && !rev) 3_000_000L else 450_000L
                            val refPtsUs = if (pendingOutIdx >= 0) max(currentPtsUs, pendingOutPtsUs) else currentPtsUs
                            val catchingUpSeek = seekInFlightTargetUs >= 0L &&
                                (currentPtsUs < 0L || (currentPtsUs < seekInFlightTargetUs - 18_000L && currentPtsUs <= targetUs)) &&
                                targetUs >= seekInFlightTargetUs - 90_000L &&
                                targetUs <= seekInFlightTargetUs + 2_500_000L
                            val clampedAtEnd = outputEos &&
                                refPtsUs >= 0L &&
                                !rev &&
                                targetUs >= refPtsUs - 18_000L &&
                                pendingOutIdx < 0

                            val needSeek = !clampedAtEnd && !catchingUpSeek && (
                                currentPtsUs < 0L && pendingOutIdx < 0 ||
                                    (refPtsUs >= 0L && (targetUs < refPtsUs - backTol || targetUs > refPtsUs + fwdSeekThresholdUs))
                                )

                            val shouldIssueSeek = needSeek && (
                                seekInFlightTargetUs < 0L ||
                                    abs(targetUs - seekInFlightTargetUs) > 250_000L ||
                                    (rev && targetUs < seekInFlightTargetUs - 50_000L)
                                )

                            if (shouldIssueSeek) {
                                releasePendingOutput(render = false)
                                c.flush()
                                extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
                                inputEos = false
                                outputEos = false
                                currentPtsUs = -1L
                                seekInFlightTargetUs = targetUs
                            }

                            if (clampedAtEnd && playing) {
                                dirtyTarget = false
                                synchronized(lock) {
                                    if (running.get() && desiredPlaying && desiredTimeUs.get() >= currentPtsUs - 18_000L) {
                                        lock.wait(16)
                                    }
                                }
                                continue
                            }

                            // If a future decoded frame is already held pending its exact presentation timestamp,
                            // evaluate against current playback clock before polling MediaCodec for more outputs.
                            if (pendingOutIdx >= 0) {
                                val curTarget = desiredTimeUs.get()
                                val heldDecision = NativePlaybackHelpers.evaluateVideoFrameAction(
                                    ptsUs = pendingOutPtsUs,
                                    targetUs = curTarget,
                                    framePeriodUs = framePeriodUs,
                                    seekInFlightTargetUs = seekInFlightTargetUs,
                                    hasFrame = oesSlot.hasFrame,
                                    isPlaying = playing,
                                    isEos = pendingOutEos,
                                    payloadSize = pendingOutSize,
                                    isReversed = rev
                                )
                                if (heldDecision.shouldRender) {
                                    currentPtsUs = pendingOutPtsUs
                                    if (heldDecision.clearSeekInFlight) {
                                        seekInFlightTargetUs = -1L
                                    }
                                    if (seekInFlightTargetUs < 0L) {
                                        dirtyTarget = false
                                    }
                                    releasePendingOutput(render = true)
                                    if (pendingStepStartNs > 0L) {
                                        val decodeMs = (System.nanoTime() - pendingStepStartNs) / 1_000_000f
                                        avgDecodeMs = if (avgDecodeMs < 0f) decodeMs else (avgDecodeMs * 0.75f + decodeMs * 0.25f)
                                        pendingStepStartNs = 0L
                                    }
                                    continue
                                } else if (heldDecision.shouldHold) {
                                    // Keep HEVC/H.264 input DPB fed while waiting cleanly for target timestamp.
                                    feedInputPackets(maxPackets = 4, allowWaitFirst = false)
                                    val deltaUs = pendingOutPtsUs - desiredTimeUs.get() - heldDecision.holdLeadUs
                                    val waitMs = (deltaUs / 1000L).coerceIn(1L, 12L)
                                    synchronized(lock) {
                                        if (running.get() && desiredPlaying &&
                                            pendingOutPtsUs > desiredTimeUs.get() + heldDecision.holdLeadUs
                                        ) {
                                            lock.wait(waitMs)
                                        }
                                    }
                                    continue
                                } else {
                                    // Held frame is now stale (e.g. target jumped forward): discard without SurfaceTexture blitz.
                                    if (pendingOutSize > 0) {
                                        currentPtsUs = pendingOutPtsUs
                                        if (heldDecision.countAsDropped && canCountDrop()) {
                                            droppedFrames++
                                            totalDroppedFrames.incrementAndGet()
                                        }
                                    }
                                    if (heldDecision.clearSeekInFlight) {
                                        seekInFlightTargetUs = -1L
                                    }
                                    releasePendingOutput(render = false)
                                    pendingStepStartNs = 0L
                                }
                            }

                            val decodeStepStartNs = System.nanoTime()
                            val firstFramePending = !oesSlot.hasFrame
                            feedInputPackets(maxPackets = 6, allowWaitFirst = firstFramePending)

                            val outIdx = c.dequeueOutputBuffer(info, if (firstFramePending) 10_000 else 4_000)
                            if (outIdx >= 0) {
                                val pts = info.presentationTimeUs
                                val isEos = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                                if (info.size > 0) {
                                    outputReceivedCount++
                                    lastOutputPtsUs = pts
                                    lastOutputSize = info.size
                                }
                                if (isEos) outputEos = true
                                val curTarget = desiredTimeUs.get()
                                recordDecodedPtsDelta(pts, seekInFlightTargetUs >= 0L)
                                val decision = NativePlaybackHelpers.evaluateVideoFrameAction(
                                    ptsUs = pts,
                                    targetUs = curTarget,
                                    framePeriodUs = framePeriodUs,
                                    seekInFlightTargetUs = seekInFlightTargetUs,
                                    hasFrame = oesSlot.hasFrame,
                                    isPlaying = playing,
                                    isEos = outputEos,
                                    payloadSize = info.size,
                                    isReversed = rev
                                )
                                if (decision.shouldHold && !isEos && info.size > 0) {
                                    pendingOutIdx = outIdx
                                    pendingOutPtsUs = pts
                                    pendingOutSize = info.size
                                    pendingOutEos = outputEos
                                    pendingStepStartNs = decodeStepStartNs
                                } else if (decision.shouldRender && info.size > 0) {
                                    currentPtsUs = pts
                                    if (decision.clearSeekInFlight) {
                                        seekInFlightTargetUs = -1L
                                    }
                                    if (seekInFlightTargetUs < 0L) {
                                        dirtyTarget = false
                                    }
                                    c.releaseOutputBuffer(outIdx, true)
                                    markRenderedOutput(pts, info.size)
                                    val decodeMs = (System.nanoTime() - decodeStepStartNs) / 1_000_000f
                                    avgDecodeMs = if (avgDecodeMs < 0f) decodeMs else (avgDecodeMs * 0.75f + decodeMs * 0.25f)
                                } else {
                                    c.releaseOutputBuffer(outIdx, false)
                                    if (info.size > 0) {
                                        currentPtsUs = pts
                                        if (decision.countAsDropped && canCountDrop()) {
                                            droppedFrames++
                                            totalDroppedFrames.incrementAndGet()
                                        }
                                    }
                                    if (decision.clearSeekInFlight) {
                                        seekInFlightTargetUs = -1L
                                    }
                                }

                                if (outputEos && !playing) {
                                    seekInFlightTargetUs = -1L
                                    dirtyTarget = false
                                }
                            } else if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                                try {
                                    val outFmt = c.outputFormat
                                    if (sourceWidth <= 0 && outFmt.containsKey(MediaFormat.KEY_WIDTH)) {
                                        sourceWidth = outFmt.getInteger(MediaFormat.KEY_WIDTH)
                                    }
                                    if (sourceHeight <= 0 && outFmt.containsKey(MediaFormat.KEY_HEIGHT)) {
                                        sourceHeight = outFmt.getInteger(MediaFormat.KEY_HEIGHT)
                                    }
                                    if (sourceFps <= 0f && outFmt.containsKey(MediaFormat.KEY_FRAME_RATE)) {
                                        sourceFps = try { outFmt.getInteger(MediaFormat.KEY_FRAME_RATE).toFloat() } catch (_: Exception) {
                                            try { outFmt.getFloat(MediaFormat.KEY_FRAME_RATE) } catch (_: Exception) { 0f }
                                        }
                                        if (sourceFps > 1f) {
                                            framePeriodUs = (1_000_000f / sourceFps).toLong().coerceIn(4_000L, 100_000L)
                                        }
                                    }
                                } catch (_: Exception) {}
                            } else if (outIdx == MediaCodec.INFO_TRY_AGAIN_LATER) {
                                if (outputEos) {
                                    seekInFlightTargetUs = -1L
                                    dirtyTarget = false
                                    synchronized(lock) {
                                        if (running.get() && !dirtyTarget) lock.wait(60)
                                    }
                                } else if (NativePlaybackHelpers.shouldFallbackToSoftwareDecoder(
                                        isHardwareCodec = isHardwareCodec,
                                        alreadyFellBack = fellBackToSoftware,
                                        hasFrame = oesSlot.hasFrame,
                                        elapsedSinceStartMs = SystemClock.uptimeMillis() - codecStartedUptimeMs,
                                        stallTimeoutMs = 700L
                                    )
                                ) {
                                    if (!switchToSoftwareCodec("HW decoder stall")) return
                                }
                            }
                        } catch (t: Throwable) {
                            if (running.get() && isHardwareCodec && !fellBackToSoftware) {
                                val detail = t.message ?: t.javaClass.simpleName
                                if (!switchToSoftwareCodec("HW decoder error ($detail)")) throw t
                            } else {
                                throw t
                            }
                        }
                    }
                } finally {
                    releasePendingOutput(render = false)
                }
            } catch (t: Throwable) {
                decoderState = "ERROR"
                NativeRuntimeLogStore.log(
                    "gpu",
                    "error",
                    "VideoDecoderSlot($decoderId, $mediaId, layer=$timelineLayerId) gagal: ${t.message ?: t.javaClass.simpleName}",
                    "NativeGpuPreview"
                )
            } finally {
                running.set(false)
                if (decoderState == "RUNNING" || decoderState == "STARTING" || decoderState == "OPENING") {
                    decoderState = "RELEASED"
                }
                try { codec?.stop() } catch (_: Exception) {}
                try { codec?.release() } catch (_: Exception) {}
                try { extractor?.release() } catch (_: Exception) {}
                try { mediaHandle?.close() } catch (_: Exception) {}
                oesSlot.releaseOwner(this)
                videoSlots.remove(slotKey, this)
                requestRenderOnGlThread()
            }
        }
    }

    @Volatile private var engineEnabled = false
    @Volatile private var preferGpu = true
    @Volatile private var previewQuality: String = "good" // "original" | "good" | "low"
    @Volatile private var currentScene: SceneSpec? = null
    @Volatile private var bakedChunk: NativePlaybackHelpers.BakedPlaybackChunk? = null
    @Volatile private var surfaceReady = false
    @Volatile private var surfaceW = 0
    @Volatile private var surfaceH = 0
    @Volatile private var glRendererName: String = ""
    @Volatile private var glVersionString: String = ""
    @Volatile private var lastFrameRenderMs: Float = 0f
    @Volatile private var lastFrameProcessMs: Float = 0f
    @Volatile private var lastFrameGpuDrawMs: Float = 0f
    @Volatile private var lastActiveFrameMs: Float = 0f
    @Volatile private var actualRenderFps: Float = 0f
    @Volatile private var lastFrameEndNs: Long = 0L
    private val totalDroppedFrames = AtomicLong(0L)
    @Volatile private var playbackSessionActive = false
    @Volatile private var playbackSessionStartUptimeMs = 0L
    @Volatile private var cachedHwVideoDecoders: Int = -1
    @Volatile private var cachedSwVideoDecoders: Int = -1
    @Volatile private var lastRenderedSceneJson: String? = null
    @Volatile private var lastRenderedSurfaceW: Int = 0
    @Volatile private var lastRenderedSurfaceH: Int = 0

    private var renderThread: HandlerThread? = null
    private var renderHandler: Handler? = null
    private val mainUiHandler = Handler(Looper.getMainLooper())
    @Volatile private var mainChoreographer: Choreographer? = null
    @Volatile private var glChoreographer: Choreographer? = null
    private val vsyncScheduled = AtomicBoolean(false)
    @Volatile private var vsyncScheduledUptimeMs = 0L
    private val pendingGlDraw = AtomicBoolean(false)
    private val sceneContentDirty = AtomicBoolean(true)
    @Volatile private var lastGlDrawUptimeMs = 0L
    private var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
    private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
    private var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE
    private var pendingSurfaceTexture: SurfaceTexture? = null

    @Volatile private var aiProcessor: NativeAiProcessor? = null
    private var oesProgram = 0
    private var tex2dProgram = 0
    private var oesUniforms: ProgramUniforms? = null
    private var tex2dUniforms: ProgramUniforms? = null
    private var oesFastProgram = 0
    private var tex2dFastProgram = 0
    private var oesFastUniforms: FastProgramUniforms? = null
    private var tex2dFastUniforms: FastProgramUniforms? = null
    private var dummy2dTexId = 0
    private var quadVertexBuf: FloatBuffer? = null
    private var meshVertexBuf: FloatBuffer? = null
    private var meshVertexCount = 0

    // P4 Compositor & Shader GLES diagnostics
    @Volatile private var lastGlDrawError: String = ""
    @Volatile private var glDrawErrorCount: Long = 0L
    @Volatile private var lastRenderPassOk: Boolean = true
    @Volatile private var videoDrawCallCount: Long = 0L
    @Volatile private var compositorLastVideoLayerId: String = ""
    @Volatile private var compositorLastTexId: Int = 0
    @Volatile private var compositorLastTexTarget: String = ""
    @Volatile private var compositorLastShaderMode: String = ""
    @Volatile private var compositorVideoLayerVisible: Boolean = false

    private val oesPoolSize = 24
    @Volatile private var maxActiveVideoDecoders = 8
    @Volatile private var maxGpuFileTextures = 28
    @Volatile private var cachedSafeHwBudget = -1
    private val oesPool = mutableListOf<OesSlot>()
    private val oesSlotSeqCounter = AtomicLong(0L)
    private val decoderSeqCounter = AtomicLong(0L)
    private val decoderPoolLock = Any()
    private val lastDecoderResyncMs = ConcurrentHashMap<String, Long>()
    private val hwFallbackUntilMs = ConcurrentHashMap<String, Long>()

    private fun scheduleDecoderResyncIfNeeded(key: String) {
        if (!engineEnabled || key.isBlank()) return
        val now = android.os.SystemClock.uptimeMillis()
        val prev = lastDecoderResyncMs[key] ?: 0L
        if (now - prev < 450L) return
        lastDecoderResyncMs[key] = now
        val h = renderHandler ?: return
        h.removeCallbacks(sceneSyncRunnable)
        h.post(sceneSyncRunnable)
    }

    fun resyncDecodersIfNeeded() {
        if (!engineEnabled) return
        lastRenderedSceneJson = null
        lastDecoderResyncMs.clear()
        hwFallbackUntilMs.clear()
        sceneContentDirty.set(true)
        val h = renderHandler ?: return
        h.removeCallbacks(sceneSyncRunnable)
        h.post(sceneSyncRunnable)
    }
    private val videoSlots = ConcurrentHashMap<String, VideoDecoderSlot>()
    private val videoFallbackTextures = ConcurrentHashMap<String, VideoFallbackTexEntry>()
    @Volatile private var plannedFallbackKeys: Set<String> = emptySet()
    private val imageTextures = HashMap<String, ImageTexEntry>()
    private val imageSourceKeys = ConcurrentHashMap<String, String>()
    private val uploadedTextures = ConcurrentHashMap<String, UploadedTexEntry>()
    private val lutTextures = ConcurrentHashMap<String, LutTexEntry>()
    @Volatile private var textureEpoch = 1
    private val aiMaskTextures = HashMap<String, AiMaskTexEntry>()
    private val pendingDeleteTexIds = ConcurrentLinkedQueue<Int>()
    private val imageCacheLock = Any()
    private val imageCache = object : LruCache<String, Bitmap>(24 * 1024 * 1024) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
        override fun entryRemoved(evicted: Boolean, key: String, oldValue: Bitmap, newValue: Bitmap?) {
            if (evicted && oldValue !== newValue) {
                synchronized(imageCacheLock) {
                    try {
                        if (!oldValue.isRecycled) oldValue.recycle()
                    } catch (_: Exception) {}
                }
            }
        }
    }
    private val loadingImages = ConcurrentHashMap.newKeySet<String>()
    private val isReleased = AtomicBoolean(false)
    private val imageDecodeQueue = TextureDecodeQueue(
        workerCount = max(2, min(4, Runtime.getRuntime().availableProcessors() / 2)),
        maxPendingKeys = 48
    )
    private var slotSeqCounter = 0L

    private fun safeRecycleBitmap(bmp: Bitmap?) {
        if (bmp != null && !bmp.isRecycled) {
            try {
                bmp.recycle()
            } catch (_: Exception) {
            }
        }
    }

    internal fun getDecodeQueueStats(): TextureDecodeQueue.Stats = imageDecodeQueue.getStats()

    internal fun awaitDecodeQueueIdle(timeoutMs: Long = 5000L): Boolean = imageDecodeQueue.awaitIdle(timeoutMs)

    // Offscreen FBO targets for stacked VFX & adjustment layers
    private var fxFboA = 0
    private var fxFboB = 0
    private var fxTexA = 0
    private var fxTexB = 0
    private var fxW = 0
    private var fxH = 0

    private var sceneFboA = 0
    private var sceneFboB = 0
    private var sceneTexA = 0
    private var sceneTexB = 0
    private var sceneRboA = 0
    private var sceneRboB = 0
    private var sceneFboW = 0
    private var sceneFboH = 0
    private var sampleFbo = 0
    private var sampleTex = 0
    private val samplePixelBuf: ByteBuffer = ByteBuffer.allocateDirect(5 * 5 * 4).order(ByteOrder.nativeOrder())
    private val samplePickMat = FloatArray(16)
    private val sampleMvpMat = FloatArray(16)

    // Pre-allocated matrices & scratch buffers to eliminate per-frame GC churn
    private val identityMat = FloatArray(16).apply {
        android.opengl.Matrix.setIdentityM(this, 0)
    }
    private val fboFlipYMat = FloatArray(16).apply {
        android.opengl.Matrix.setIdentityM(this, 0)
        android.opengl.Matrix.translateM(this, 0, 0f, 1f, 0f)
        android.opengl.Matrix.scaleM(this, 0, 1f, -1f, 1f)
    }
    private val orthoMvp = FloatArray(16).apply {
        android.opengl.Matrix.setIdentityM(this, 0)
        android.opengl.Matrix.scaleM(this, 0, 2f, 2f, 1f)
    }
    private val zeroHsl = FloatArray(24)
    private val zeroStabMesh = FloatArray(8)
    private val tempIntArr = IntArray(1)

    private class ProgramUniforms(prog: Int) {
        val aPos = GLES20.glGetAttribLocation(prog, "aPos")
        val aUv = GLES20.glGetAttribLocation(prog, "aUv")
        val uMvp = GLES20.glGetUniformLocation(prog, "uMvp")
        val uTexMatrix = GLES20.glGetUniformLocation(prog, "uTexMatrix")
        val uUvRect = GLES20.glGetUniformLocation(prog, "uUvRect")
        val uTex = GLES20.glGetUniformLocation(prog, "uTex")
        val uLutTex = GLES20.glGetUniformLocation(prog, "uLutTex")
        val uLutOn = GLES20.glGetUniformLocation(prog, "uLutOn")
        val uLutSize = GLES20.glGetUniformLocation(prog, "uLutSize")
        val uLutIntensity = GLES20.glGetUniformLocation(prog, "uLutIntensity")
        val uAiMaskTex = GLES20.glGetUniformLocation(prog, "uAiMaskTex")
        val uAiMaskOn = GLES20.glGetUniformLocation(prog, "uAiMaskOn")
        val uAiMaskFeather = GLES20.glGetUniformLocation(prog, "uAiMaskFeather")
        val uAiMaskThreshold = GLES20.glGetUniformLocation(prog, "uAiMaskThreshold")
        val uAiMaskInvert = GLES20.glGetUniformLocation(prog, "uAiMaskInvert")
        val uAlpha = GLES20.glGetUniformLocation(prog, "uAlpha")
        val uPremul = GLES20.glGetUniformLocation(prog, "uPremul")
        val uDepthDiscard = GLES20.glGetUniformLocation(prog, "uDepthDiscard")
        val uColorAdjOn = GLES20.glGetUniformLocation(prog, "uColorAdjOn")
        val uBright = GLES20.glGetUniformLocation(prog, "uBright")
        val uContrast = GLES20.glGetUniformLocation(prog, "uContrast")
        val uSat = GLES20.glGetUniformLocation(prog, "uSat")
        val uTemp = GLES20.glGetUniformLocation(prog, "uTemp")
        val uTint = GLES20.glGetUniformLocation(prog, "uTint")
        val uExposure = GLES20.glGetUniformLocation(prog, "uExposure")
        val uHighlights = GLES20.glGetUniformLocation(prog, "uHighlights")
        val uShadows = GLES20.glGetUniformLocation(prog, "uShadows")
        val uFade = GLES20.glGetUniformLocation(prog, "uFade")
        val uSharpen = GLES20.glGetUniformLocation(prog, "uSharpen")
        val uSuperRes = GLES20.glGetUniformLocation(prog, "uSuperRes")
        val uBlur = GLES20.glGetUniformLocation(prog, "uBlur")
        val uVignette = GLES20.glGetUniformLocation(prog, "uVignette")
        val uGrain = GLES20.glGetUniformLocation(prog, "uGrain")
        val uTexel = GLES20.glGetUniformLocation(prog, "uTexel")
        val uChromaOn = GLES20.glGetUniformLocation(prog, "uChromaOn")
        val uChromaKey = GLES20.glGetUniformLocation(prog, "uChromaKey")
        val uChromaSim = GLES20.glGetUniformLocation(prog, "uChromaSim")
        val uChromaInt = GLES20.glGetUniformLocation(prog, "uChromaInt")
        val uChromaSmooth = GLES20.glGetUniformLocation(prog, "uChromaSmooth")
        val uChromaSpill = GLES20.glGetUniformLocation(prog, "uChromaSpill")
        val uOutlineW = GLES20.glGetUniformLocation(prog, "uOutlineW")
        val uOutlineCol = GLES20.glGetUniformLocation(prog, "uOutlineCol")
        val uMaskType = GLES20.glGetUniformLocation(prog, "uMaskType")
        val uMaskRect = GLES20.glGetUniformLocation(prog, "uMaskRect")
        val uMaskRot = GLES20.glGetUniformLocation(prog, "uMaskRot")
        val uMaskFeather = GLES20.glGetUniformLocation(prog, "uMaskFeather")
        val uMaskInvert = GLES20.glGetUniformLocation(prog, "uMaskInvert")
        val uCropRect = GLES20.glGetUniformLocation(prog, "uCropRect")
        val uStab = GLES20.glGetUniformLocation(prog, "uStab")
        val uStabWarp = GLES20.glGetUniformLocation(prog, "uStabWarp")
        val uStabMeshOn = GLES20.glGetUniformLocation(prog, "uStabMeshOn")
        val uStabMesh = GLES20.glGetUniformLocation(prog, "uStabMesh[0]")
        val uVfx = GLES20.glGetUniformLocation(prog, "uVfx")
        val uWipe = GLES20.glGetUniformLocation(prog, "uWipe")
        val uHslOn = GLES20.glGetUniformLocation(prog, "uHslOn")
        val uHsl = GLES20.glGetUniformLocation(prog, "uHsl[0]")
        val uColorTint = GLES20.glGetUniformLocation(prog, "uColorTint")
        val uBgGradOn = GLES20.glGetUniformLocation(prog, "uBgGradOn")
        val uBgGrad0 = GLES20.glGetUniformLocation(prog, "uBgGrad0")
        val uBgGrad1 = GLES20.glGetUniformLocation(prog, "uBgGrad1")
    }

    private class FastProgramUniforms(prog: Int) {
        val aPos = GLES20.glGetAttribLocation(prog, "aPos")
        val uMvp = GLES20.glGetUniformLocation(prog, "uMvp")
        val uTexMatrix = GLES20.glGetUniformLocation(prog, "uTexMatrix")
        val uUvRect = GLES20.glGetUniformLocation(prog, "uUvRect")
        val uTex = GLES20.glGetUniformLocation(prog, "uTex")
        val uAlpha = GLES20.glGetUniformLocation(prog, "uAlpha")
        val uPremul = GLES20.glGetUniformLocation(prog, "uPremul")
        val uDepthDiscard = GLES20.glGetUniformLocation(prog, "uDepthDiscard")
        val uColorTint = GLES20.glGetUniformLocation(prog, "uColorTint")
    }

    init {
        isOpaque = true
        surfaceTextureListener = this
        visibility = View.GONE
        try {
            if (Looper.myLooper() == Looper.getMainLooper()) {
                mainChoreographer = Choreographer.getInstance()
            } else {
                mainUiHandler.post {
                    try { mainChoreographer = Choreographer.getInstance() } catch (_: Exception) {}
                }
            }
        } catch (_: Exception) {}
    }

    @Volatile private var cachedThermalCode: Int = 0
    @Volatile private var lastThermalCheckUptimeMs: Long = 0L

    private fun currentThermalStatusSafe(): Int {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return 0
        val now = SystemClock.uptimeMillis()
        if (now - lastThermalCheckUptimeMs < 1000L) return cachedThermalCode
        lastThermalCheckUptimeMs = now
        return try {
            val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            val code = pm?.currentThermalStatus ?: 0
            cachedThermalCode = code
            code
        } catch (_: Exception) {
            cachedThermalCode
        }
    }

    private fun isThermalSafeForGpuBoost(): Boolean {
        return currentThermalStatusSafe() < PowerManager.THERMAL_STATUS_SEVERE
    }

    private fun normalizeQuality(raw: String?): String {
        return when (raw?.trim()?.lowercase()) {
            "original", "asli", "full", "high" -> "original"
            "low", "rendah", "half", "eco" -> "low"
            else -> "good"
        }
    }

    private fun renderScaleForQuality(): Float {
        val thermal = currentThermalStatusSafe()
        if (thermal >= PowerManager.THERMAL_STATUS_SEVERE) {
            return when (previewQuality) {
                "original" -> 0.85f
                "low" -> 0.42f
                else -> 0.64f
            }
        }
        return when (previewQuality) {
            "original" -> 1.0f
            "low" -> 0.48f
            else -> 0.72f
        }
    }

    private val cachedDeviceRamInfo: Pair<Long, Boolean> by lazy {
        try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            if (am != null) {
                val mi = ActivityManager.MemoryInfo()
                am.getMemoryInfo(mi)
                (mi.totalMem / (1024L * 1024L)) to am.isLowRamDevice
            } else 4096L to false
        } catch (_: Exception) {
            4096L to false
        }
    }

    private fun deviceRamMbAndLowMem(): Pair<Long, Boolean> = cachedDeviceRamInfo

    private fun imageMaxSideForQuality(): Int {
        val (ramMb, lowRam) = deviceRamMbAndLowMem()
        return when (previewQuality) {
            "original" -> if (!lowRam && ramMb >= 5500L) 2048 else 1600
            "low" -> 512
            else -> if (preferGpu) 1024 else 960
        }
    }

    private fun maxUploadBitmapSideForQuality(): Int {
        val (ramMb, lowRam) = deviceRamMbAndLowMem()
        return when (previewQuality) {
            "original" -> if (!lowRam && ramMb >= 5500L) 2048 else 1600
            "low" -> 560
            else -> 1024
        }
    }

    private fun operatingRateForQuality(): Int {
        if (preferGpu && isThermalSafeForGpuBoost()) {
            return when (previewQuality) {
                "original" -> 120
                "low" -> 60
                else -> 90
            }
        }
        return when (previewQuality) {
            "original" -> 60
            "low" -> 24
            else -> 30
        }
    }

    private fun decodeAheadWaitMsForQuality(): Long {
        if (preferGpu && isThermalSafeForGpuBoost()) {
            return when (previewQuality) {
                "original" -> 4L
                "low" -> 12L
                else -> 8L
            }
        }
        return when (previewQuality) {
            "original" -> 8L
            "low" -> 22L
            else -> 14L
        }
    }

    fun setPreviewQuality(quality: String?) {
        val next = normalizeQuality(quality)
        val changed = (previewQuality != next)
        previewQuality = next
        val (ramMb, lowRam) = deviceRamMbAndLowMem()
        val highRamBoost = !lowRam && ramMb >= 5500L
        val midRamBoost = !lowRam && ramMb >= 3500L
        maxActiveVideoDecoders = if (preferGpu) {
            when (next) {
                "original" -> if (highRamBoost) 12 else if (midRamBoost) 9 else 6
                "low" -> if (lowRam) 4 else 5
                else -> if (highRamBoost) 9 else if (midRamBoost) 7 else 5
            }
        } else {
            when (next) {
                "original" -> if (midRamBoost) 6 else 4
                "low" -> 3
                else -> if (lowRam) 4 else 5
            }
        }
        maxGpuFileTextures = when (next) {
            "original" -> if (highRamBoost) 40 else 32
            "low" -> if (preferGpu) 16 else 12
            else -> if (preferGpu) (if (highRamBoost) 32 else 24) else 18
        }
        val cacheBytes = when (next) {
            "original" -> if (highRamBoost) 48 * 1024 * 1024 else 32 * 1024 * 1024
            "low" -> 10 * 1024 * 1024
            else -> if (highRamBoost) 32 * 1024 * 1024 else 24 * 1024 * 1024
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                imageCache.resize(cacheBytes)
            }
            if (changed && next == "low") {
                imageCache.evictAll()
            }
        } catch (_: Exception) {}

        if (changed) {
            synchronized(decoderPoolLock) {
                while (videoSlots.size > maxActiveVideoDecoders) {
                    val oldest = videoSlots.entries.minByOrNull { it.value.oesSlot.lastUsedSeq }?.key ?: break
                    videoSlots.remove(oldest)?.releaseAsync()
                }
            }
            lastRenderedSceneJson = null
            if (surfaceReady && engineEnabled) {
                requestRenderOnGlThread()
            }
        }
    }

    fun setEngineConfig(enabled: Boolean, gpuPreferred: Boolean) {
        val changedMode = (preferGpu != gpuPreferred)
        val changedEnabled = (engineEnabled != enabled)
        engineEnabled = enabled
        preferGpu = gpuPreferred
        if (changedMode || changedEnabled) {
            lastRenderedSceneJson = null
        }
        post {
            val lp = layoutParams
            val hasValidBounds = lp != null && lp.width >= 2 && lp.height >= 2
            visibility = if (enabled && hasValidBounds) View.VISIBLE else View.GONE
            if (enabled && hasValidBounds && alpha == 0f) alpha = 1f
        }
        if (!enabled) {
            setPlaybackSessionActive(false)
            pauseAndReleaseDecoders()
        } else if (changedMode) {
            pauseAndReleaseDecoders()
        }
    }

    fun setPlaybackSessionActive(active: Boolean) {
        if (active) {
            totalDroppedFrames.set(0L)
            try {
                for (slot in videoSlots.values) {
                    slot.resetSessionMetrics()
                }
            } catch (_: Exception) {}
            actualRenderFps = 0f
            lastFrameEndNs = 0L
            playbackSessionStartUptimeMs = SystemClock.uptimeMillis()
            playbackSessionActive = true
        } else {
            playbackSessionActive = false
        }
    }

    @Volatile private var lastNormX = 0f
    @Volatile private var lastNormY = 0f
    @Volatile private var lastNormW = 0f
    @Volatile private var lastNormH = 0f
    @Volatile private var lastNormVisible = false

    private val parentLayoutChangeListener = View.OnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
        if ((right - left) != (oldRight - oldLeft) || (bottom - top) != (oldBottom - oldTop)) {
            applyViewportRectOnUiThread()
            post { applyViewportRectOnUiThread() }
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        (parent as? View)?.addOnLayoutChangeListener(parentLayoutChangeListener)
    }

    override fun onDetachedFromWindow() {
        (parent as? View)?.removeOnLayoutChangeListener(parentLayoutChangeListener)
        super.onDetachedFromWindow()
    }

    fun refreshViewportRect() {
        post { applyViewportRectOnUiThread() }
    }

    private fun applyViewportRectOnUiThread() {
        if (!engineEnabled) {
            if (visibility != View.GONE) visibility = View.GONE
            return
        }
        val parentView = parent as? View ?: return
        val pw = parentView.width
        val ph = parentView.height
        val shouldShow = lastNormVisible && pw > 0 && ph > 0 && lastNormW > 0.01f && lastNormH > 0.01f
        if (!shouldShow) {
            alpha = 0f
            val lpCur = layoutParams
            if (lpCur == null || lpCur.width < 2 || lpCur.height < 2) {
                if (visibility != View.GONE) visibility = View.GONE
            }
            return
        }

        val lp = (layoutParams as? FrameLayout.LayoutParams) ?: FrameLayout.LayoutParams(0, 0)
        val left = (lastNormX * pw).roundToInt().coerceIn(0, pw)
        val top = (lastNormY * ph).roundToInt().coerceIn(0, ph)
        val w = (lastNormW * pw).roundToInt().coerceIn(2, max(2, pw - left))
        val h = (lastNormH * ph).roundToInt().coerceIn(2, max(2, ph - top))
        if (lp.leftMargin != left || lp.topMargin != top || lp.width != w || lp.height != h) {
            lp.leftMargin = left
            lp.topMargin = top
            lp.width = w
            lp.height = h
            layoutParams = lp
            requestLayout()
            invalidate()
            lastRenderedSceneJson = null
        }
        if (visibility != View.VISIBLE || alpha < 0.99f) {
            visibility = View.VISIBLE
            lastRenderedSceneJson = null
        }
        alpha = 1f
        sceneContentDirty.set(true)
        requestRenderOnGlThread()
    }

    fun updateViewportRect(normX: Float, normY: Float, normW: Float, normH: Float, visible: Boolean) {
        val lp = layoutParams as? FrameLayout.LayoutParams
        val parentView = parent as? View
        val sizePotentiallyStale = visible && parentView != null && parentView.width > 0 && parentView.height > 0 &&
            (lp == null || kotlin.math.abs(lp.width - (normW * parentView.width)) > 2f ||
             kotlin.math.abs(lp.height - (normH * parentView.height)) > 2f ||
             visibility != View.VISIBLE ||
             alpha < 0.99f)
        if (!sizePotentiallyStale && lastNormX == normX && lastNormY == normY && lastNormW == normW && lastNormH == normH && lastNormVisible == visible) {
            return
        }
        lastNormX = normX
        lastNormY = normY
        lastNormW = normW
        lastNormH = normH
        lastNormVisible = visible
        post {
            applyViewportRectOnUiThread()
        }
    }

    fun getTextureEpoch(): Int = textureEpoch

    fun uploadTexture(texKey: String, token: String, dataUrlOrBase64: String) {
        if (isReleased.get() || texKey.isBlank() || dataUrlOrBase64.isBlank()) return
        val entry = uploadedTextures.computeIfAbsent(texKey) { UploadedTexEntry(token) }
        val shouldSkip: Boolean
        val hasExistingTex: Boolean
        synchronized(entry) {
            if (isReleased.get()) return
            shouldSkip = entry.token == token &&
                entry.latestRequestedToken == token &&
                (entry.texId != 0 || entry.pendingBmp != null)
            if (!shouldSkip) {
                entry.latestRequestedToken = token
            }
            hasExistingTex = entry.texId != 0
        }
        if (shouldSkip) return

        val resetTokenIfUnchanged = {
            synchronized(entry) {
                if (entry.latestRequestedToken == token && entry.texId == 0 && entry.pendingBmp == null) {
                    entry.token = ""
                    entry.latestRequestedToken = ""
                }
            }
        }

        val decodeAndStage = {
            if (isReleased.get() || entry.latestRequestedToken != token) {
                // Newer frame already queued or view released; skip Base64 & Bitmap decode completely
            } else {
                var decoded: Bitmap? = null
                var scaled: Bitmap? = null
                var staged = false
                try {
                    val b64 = dataUrlOrBase64.substringAfter("base64,", dataUrlOrBase64)
                    val bytes = Base64.decode(b64, Base64.DEFAULT)
                    if (!isReleased.get() && entry.latestRequestedToken == token) {
                        val maxSide = maxUploadBitmapSideForQuality()
                        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                        var sample = 1
                        while (bounds.outWidth / sample > maxSide * 2 || bounds.outHeight / sample > maxSide * 2) {
                            sample *= 2
                        }
                        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sample }
                        decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, decodeOpts)
                        val rawBmp = decoded
                        if (rawBmp != null) {
                            if (isReleased.get() || entry.latestRequestedToken != token) {
                                safeRecycleBitmap(rawBmp)
                                decoded = null
                            } else {
                                scaled = if (rawBmp.width > maxSide || rawBmp.height > maxSide) {
                                    val s = min(maxSide.toFloat() / rawBmp.width, maxSide.toFloat() / rawBmp.height)
                                    val nw = max(2, (rawBmp.width * s).roundToInt())
                                    val nh = max(2, (rawBmp.height * s).roundToInt())
                                    Bitmap.createScaledBitmap(rawBmp, nw, nh, true).also { outBmp ->
                                        if (outBmp !== rawBmp) {
                                            safeRecycleBitmap(rawBmp)
                                        }
                                        decoded = null
                                    }
                                } else {
                                    decoded = null
                                    rawBmp
                                }
                                val finalBmp = scaled!!
                                var prevToRecycle: Bitmap? = null
                                synchronized(entry) {
                                    if (isReleased.get() || entry.latestRequestedToken != token) {
                                        safeRecycleBitmap(finalBmp)
                                    } else {
                                        val prevPending = entry.pendingBmp
                                        entry.token = token
                                        entry.pendingBmp = finalBmp
                                        entry.dirty = true
                                        staged = true
                                        if (prevPending != null && prevPending !== finalBmp) {
                                            prevToRecycle = prevPending
                                        }
                                    }
                                }
                                // Ownership transferred to entry (or already recycled above)
                                scaled = null
                                safeRecycleBitmap(prevToRecycle)
                                if (staged) {
                                    lastRenderedSceneJson = null
                                    sceneContentDirty.set(true)
                                    requestRenderOnGlThread()
                                }
                            }
                        } else {
                            resetTokenIfUnchanged()
                        }
                    }
                } catch (_: Exception) {
                    resetTokenIfUnchanged()
                } catch (_: OutOfMemoryError) {
                    resetTokenIfUnchanged()
                } finally {
                    if (scaled != null && scaled !== decoded) {
                        safeRecycleBitmap(scaled)
                    }
                    safeRecycleBitmap(decoded)
                }
            }
        }
        val shouldDecodeAsync = NativePlaybackHelpers.shouldDecodeUploadedTextureAsync(
            currentScene?.isPlaying == true,
            dataUrlOrBase64.length
        )
        if (shouldDecodeAsync) {
            imageDecodeQueue.submit(
                key = "tex:$texKey",
                work = decodeAndStage,
                onCancel = resetTokenIfUnchanged
            )
        } else {
            // Cancel any older pending async job for this same key so it cannot lag behind sync decode.
            imageDecodeQueue.cancel("tex:$texKey")
            decodeAndStage()
        }
    }

    fun hasTexture(texKey: String, token: String): Boolean {
        val entry = uploadedTextures[texKey] ?: return false
        return synchronized(entry) {
            entry.token == token && entry.latestRequestedToken == token && (entry.texId != 0 || entry.pendingBmp != null)
        }
    }

    fun setAiProcessor(processor: NativeAiProcessor?) {
        aiProcessor = processor
    }

    fun uploadLutAtlas(lutKey: String, size: Int, dataUrlOrBase64: String) {
        if (isReleased.get() || lutKey.isBlank() || dataUrlOrBase64.isBlank()) return
        val lutSize = size.coerceIn(4, 64)
        imageDecodeQueue.submit(
            key = "lut:$lutKey",
            work = {
                if (isReleased.get()) return@submit
                var decoded: Bitmap? = null
                try {
                    val b64 = dataUrlOrBase64.substringAfter("base64,", dataUrlOrBase64)
                    val bytes = Base64.decode(b64, Base64.DEFAULT)
                    if (isReleased.get()) return@submit
                    decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return@submit
                    val bmp = decoded
                    val entry = lutTextures.computeIfAbsent(lutKey) { LutTexEntry(lutSize) }
                    var prevToRecycle: Bitmap? = null
                    var staged = false
                    synchronized(entry) {
                        if (isReleased.get()) {
                            safeRecycleBitmap(bmp)
                        } else {
                            val prev = entry.pendingBmp
                            entry.size = lutSize
                            entry.pendingBmp = bmp
                            entry.dirty = true
                            staged = true
                            if (prev != null && prev !== bmp) {
                                prevToRecycle = prev
                            }
                        }
                    }
                    decoded = null
                    safeRecycleBitmap(prevToRecycle)
                    if (staged) {
                        lastRenderedSceneJson = null
                        sceneContentDirty.set(true)
                        requestRenderOnGlThread()
                    }
                } catch (_: Exception) {
                } catch (_: OutOfMemoryError) {
                } finally {
                    safeRecycleBitmap(decoded)
                }
            }
        )
    }

    fun hasLutAtlas(lutKey: String): Boolean {
        val entry = lutTextures[lutKey] ?: return false
        return synchronized(entry) {
            entry.texId != 0 || entry.pendingBmp != null
        }
    }

    fun pruneTextures(activeKeys: Set<String>) {
        for (key in uploadedTextures.keys.toList()) {
            if (!activeKeys.contains(key)) {
                imageDecodeQueue.cancel("tex:$key")
                val removed = uploadedTextures.remove(key) ?: continue
                var pb: Bitmap? = null
                synchronized(removed) {
                    removed.latestRequestedToken = ""
                    removed.token = ""
                    if (removed.texId != 0) {
                        pendingDeleteTexIds.offer(removed.texId)
                        removed.texId = 0
                    }
                    pb = removed.pendingBmp
                    removed.pendingBmp = null
                    removed.dirty = false
                }
                safeRecycleBitmap(pb)
            }
        }
    }

    fun trimMemory(level: Int) {
        try {
            if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_MODERATE) {
                imageCache.evictAll()
            } else if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) {
                imageCache.trimToSize(max(4 * 1024 * 1024, imageCache.maxSize() / 2))
            }
        } catch (_: Exception) {}
    }

    fun captureSnapshotBase64(maxW: Int, maxH: Int): String {
        if (!engineEnabled || !surfaceReady || width <= 0 || height <= 0) return ""
        val bmp = captureBitmapSync() ?: return ""
        var scaled: Bitmap? = null
        return try {
            val scale = min(
                max(24, maxW).toFloat() / max(1, bmp.width),
                min(max(24, maxH).toFloat() / max(1, bmp.height), 1f)
            )
            val tw = max(24, (bmp.width * scale).roundToInt())
            val th = max(24, (bmp.height * scale).roundToInt())
            scaled = if (tw < bmp.width || th < bmp.height) {
                Bitmap.createScaledBitmap(bmp, tw, th, true)
            } else {
                bmp
            }
            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, 76, out)
            "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        } catch (_: Exception) {
            ""
        } catch (_: OutOfMemoryError) {
            ""
        } finally {
            if (scaled != null && scaled !== bmp) {
                safeRecycleBitmap(scaled)
            }
            safeRecycleBitmap(bmp)
        }
    }

    private fun ensureSampleFbo(): Boolean {
        if (sampleFbo != 0 && sampleTex != 0) return true
        val fboArr = IntArray(1)
        val texArr = IntArray(1)
        GLES20.glGenFramebuffers(1, fboArr, 0)
        GLES20.glGenTextures(1, texArr, 0)
        val fbo = fboArr[0]
        val tex = texArr[0]
        if (fbo == 0 || tex == 0) {
            if (fbo != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(fbo), 0)
            if (tex != 0) GLES20.glDeleteTextures(1, intArrayOf(tex), 0)
            return false
        }
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, tex)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_NEAREST)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_NEAREST)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, 5, 5, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
        GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, tex, 0)
        val status = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER)
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        if (status != GLES20.GL_FRAMEBUFFER_COMPLETE) {
            GLES20.glDeleteFramebuffers(1, intArrayOf(fbo), 0)
            GLES20.glDeleteTextures(1, intArrayOf(tex), 0)
            return false
        }
        sampleFbo = fbo
        sampleTex = tex
        return true
    }

    private fun sampleColorHexOnGlThread(normX: Float, normY: Float, targetLayerId: String): String {
        val scene = currentScene ?: return ""
        if (eglDisplay === EGL14.EGL_NO_DISPLAY || eglContext === EGL14.EGL_NO_CONTEXT || eglSurface === EGL14.EGL_NO_SURFACE) {
            return ""
        }
        if (EGL14.eglGetCurrentContext() != eglContext || EGL14.eglGetCurrentSurface(EGL14.EGL_DRAW) != eglSurface) {
            if (!EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)) return ""
        }
        for (slot in oesPool) {
            if (slot.boundMediaId != null && slot.framePendingUpdate.getAndSet(false)) {
                slot.updateTexImageSafe()
            }
        }
        if (!ensureSampleFbo()) return ""

        val candidates = if (targetLayerId.isNotBlank()) {
            val found = scene.layers.firstOrNull { it.id == targetLayerId && it.type != "adjustment" }
                ?: scene.prePassLayers?.firstOrNull { it.id == targetLayerId && it.type != "adjustment" }
            if (found != null) listOf(found) else emptyList()
        } else {
            scene.layers.filter { it.type == "video" || it.type == "image" }
        }
        if (candidates.isEmpty()) return ""

        val nx = normX.coerceIn(0f, 1f)
        val ny = normY.coerceIn(0f, 1f)
        val ndcX = nx * 2f - 1f
        val ndcY = 1f - ny * 2f
        val sx = max(1, surfaceW) / 5f
        val sy = max(1, surfaceH) / 5f
        android.opengl.Matrix.setIdentityM(samplePickMat, 0)
        android.opengl.Matrix.scaleM(samplePickMat, 0, sx, sy, 1f)
        android.opengl.Matrix.translateM(samplePickMat, 0, -ndcX, -ndcY, 0f)

        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, sampleFbo)
        GLES20.glViewport(0, 0, 5, 5)
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glDisable(GLES20.GL_POLYGON_OFFSET_FILL)
        GLES20.glDisable(GLES20.GL_BLEND)
        GLES20.glClearColor(0f, 0f, 0f, 0f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)

        var drew = false
        for (layer in candidates) {
            android.opengl.Matrix.multiplyMM(sampleMvpMat, 0, samplePickMat, 0, layer.mvp, 0)
            // Sample raw un-keyed pixel color (chromaOn=0, mask/outline/aiSeg bypassed)
            val rawLayer = layer.copy(
                alpha = 1f,
                chromaOn = 0f,
                chromaSpill = 0f,
                outlineW = 0f,
                maskType = 0f,
                aiSegOn = false,
                blur = 0f,
                sharpen = 0f,
                vignette = 0f,
                grain = 0f
            )
            drawSingleLayer(
                layer = rawLayer,
                targetFbo = sampleFbo,
                blendEnabled = candidates.size > 1,
                overrideMvp = sampleMvpMat,
                overrideAlpha = 1f,
                targetW = 5,
                targetH = 5,
                useDepth = false,
                depthWrite = false
            )
            drew = true
        }
        if (!drew) {
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
            return ""
        }

        samplePixelBuf.rewind()
        GLES20.glReadPixels(0, 0, 5, 5, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, samplePixelBuf)
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)

        samplePixelBuf.rewind()
        var rSum = 0L
        var gSum = 0L
        var bSum = 0L
        var count = 0
        for (i in 0 until 25) {
            val r = samplePixelBuf.get().toInt() and 0xFF
            val g = samplePixelBuf.get().toInt() and 0xFF
            val b = samplePixelBuf.get().toInt() and 0xFF
            val a = samplePixelBuf.get().toInt() and 0xFF
            if (a > 128) {
                rSum += r
                gSum += g
                bSum += b
                count++
            }
        }
        if (count <= 0) return ""
        return String.format(
            "#%02X%02X%02X",
            (rSum / count).toInt().coerceIn(0, 255),
            (gSum / count).toInt().coerceIn(0, 255),
            (bSum / count).toInt().coerceIn(0, 255)
        )
    }

    fun sampleColorHexAt(normX: Float, normY: Float, targetLayerId: String = ""): String {
        if (!engineEnabled || !surfaceReady || width <= 0 || height <= 0) return ""
        val h = renderHandler
        if (h != null && currentScene != null) {
            if (Looper.myLooper() == renderThread?.looper) {
                val glHex = sampleColorHexOnGlThread(normX, normY, targetLayerId)
                if (glHex.isNotEmpty() || targetLayerId.isNotBlank()) return glHex
            } else {
                val latch = CountDownLatch(1)
                var glHex = ""
                h.post {
                    try {
                        glHex = sampleColorHexOnGlThread(normX, normY, targetLayerId)
                    } catch (_: Exception) {
                    } finally {
                        latch.countDown()
                    }
                }
                try {
                    latch.await(150, TimeUnit.MILLISECONDS)
                } catch (_: Exception) {}
                if (glHex.isNotEmpty() || targetLayerId.isNotBlank()) return glHex
            }
        }
        val bmp = captureBitmapSync() ?: return ""
        return try {
            val cx = (normX.coerceIn(0f, 1f) * (bmp.width - 1)).roundToInt()
            val cy = (normY.coerceIn(0f, 1f) * (bmp.height - 1)).roundToInt()
            var rSum = 0L
            var gSum = 0L
            var bSum = 0L
            var count = 0
            for (dy in -2..2) {
                val py = (cy + dy).coerceIn(0, bmp.height - 1)
                for (dx in -2..2) {
                    val px = (cx + dx).coerceIn(0, bmp.width - 1)
                    val pxColor = bmp.getPixel(px, py)
                    rSum += Color.red(pxColor)
                    gSum += Color.green(pxColor)
                    bSum += Color.blue(pxColor)
                    count++
                }
            }
            bmp.recycle()
            if (count <= 0) return ""
            String.format(
                "#%02X%02X%02X",
                (rSum / count).toInt().coerceIn(0, 255),
                (gSum / count).toInt().coerceIn(0, 255),
                (bSum / count).toInt().coerceIn(0, 255)
            )
        } catch (_: Exception) {
            try { if (!bmp.isRecycled) bmp.recycle() } catch (_: Exception) {}
            ""
        }
    }

    private fun captureBitmapSync(): Bitmap? {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            return if (isAvailable && visibility == View.VISIBLE) getBitmap() else null
        }
        val latch = CountDownLatch(1)
        var result: Bitmap? = null
        post {
            try {
                if (isAvailable && width > 0 && height > 0) {
                    result = getBitmap()
                }
            } catch (_: Exception) {
            } finally {
                latch.countDown()
            }
        }
        try {
            latch.await(280, TimeUnit.MILLISECONDS)
        } catch (_: Exception) {}
        return result
    }

    fun renderScene(sceneJson: String) {
        if (!engineEnabled) return
        val parsed = parseSceneJson(sceneJson) ?: return
        if (!parsed.isPlaying &&
            lastFrameEndNs > 0L &&
            surfaceReady &&
            lastRenderedSceneJson == sceneJson &&
            lastRenderedSurfaceW == surfaceW &&
            lastRenderedSurfaceH == surfaceH
        ) {
            return
        }
        bakedChunk = null
        currentScene = parsed
        lastRenderedSceneJson = if (parsed.isPlaying) null else sceneJson
        lastRenderedSurfaceW = surfaceW
        lastRenderedSurfaceH = surfaceH
        sceneContentDirty.set(true)
        val h = renderHandler ?: return
        h.removeCallbacks(sceneSyncRunnable)
        h.post(sceneSyncRunnable)
    }

    fun updateLayerTimes(playing: Boolean, packedTimes: String) {
        if (!engineEnabled) return
        val scene = currentScene ?: return
        val updates = NativePlaybackHelpers.parsePackedTimeUpdates(packedTimes)
        val prevPlaying = scene.isPlaying
        var nonVideoChanged = (prevPlaying != playing)
        var anyVideoTargetSent = false

        val bgTargetMs = updates["__bg_blur__"]
            ?: scene.bgBlurLayer?.let { bl -> updates[bl.id] }
        val updatedBg = scene.bgBlurLayer?.let { bl ->
            val nextMs = bgTargetMs ?: bl.timeMs
            if (nextMs != bl.timeMs || bl.isPlaying != playing) {
                bl.copy(timeMs = nextMs, timeSec = nextMs / 1000f, isPlaying = playing)
            } else bl
        }
        if (updatedBg != null && updatedBg.type == "video" && updatedBg.mediaId.isNotBlank()) {
            val bgSlot = resolveBgVideoSlot(updatedBg, scene.layers)
            if (bgSlot != null && bgSlot.isAlive()) {
                bgSlot.requestTarget(updatedBg.timeMs, playing, updatedBg.reversed)
                anyVideoTargetSent = true
            } else if (!isIntentionalVideoFallback(updatedBg.mediaId, updatedBg.id)) {
                scheduleDecoderResyncIfNeeded(updatedBg.mediaId)
            }
        }

        val updatedLayers = if (updates.isEmpty() && prevPlaying == playing) {
            scene.layers.forEach { l ->
                if (l.type == "video" && l.mediaId.isNotBlank()) {
                    val sl = resolveActiveVideoSlot(l.mediaId, l.id)
                    if (sl != null && sl.isAlive()) {
                        anyVideoTargetSent = true
                    } else if (!isIntentionalVideoFallback(l.mediaId, l.id)) {
                        scheduleDecoderResyncIfNeeded("${l.mediaId}#${l.id}")
                    }
                }
            }
            scene.layers
        } else {
            ArrayList<LayerRenderSpec>(scene.layers.size).apply {
                for (l in scene.layers) {
                    val nextMs = updates[l.id]
                    if (nextMs != null || l.isPlaying != playing) {
                        val ms = nextMs ?: l.timeMs
                        val updated = l.copy(timeMs = ms, timeSec = ms / 1000f, isPlaying = playing)
                        if (updated.type == "video" && updated.mediaId.isNotBlank()) {
                            val sl = resolveActiveVideoSlot(updated.mediaId, updated.id)
                            if (sl != null && sl.isAlive()) {
                                sl.requestTarget(updated.timeMs, playing, updated.reversed)
                                anyVideoTargetSent = true
                            } else if (!isIntentionalVideoFallback(updated.mediaId, updated.id)) {
                                scheduleDecoderResyncIfNeeded("${updated.mediaId}#${updated.id}")
                            }
                        } else if (nextMs != null && nextMs != l.timeMs && updated.type != "video") {
                            nonVideoChanged = true
                        }
                        add(updated)
                    } else {
                        if (l.type == "video" && l.mediaId.isNotBlank()) {
                            val sl = resolveActiveVideoSlot(l.mediaId, l.id)
                            if (sl != null && sl.isAlive()) {
                                sl.requestTarget(l.timeMs, playing, l.reversed)
                                anyVideoTargetSent = true
                            } else if (!isIntentionalVideoFallback(l.mediaId, l.id)) {
                                scheduleDecoderResyncIfNeeded("${l.mediaId}#${l.id}")
                            }
                        }
                        add(l)
                    }
                }
            }
        }

        currentScene = scene.copy(
            bgBlurLayer = updatedBg,
            isPlaying = playing,
            layers = updatedLayers
        )
        lastRenderedSceneJson = null
        if (nonVideoChanged || !playing || (!anyVideoTargetSent && updatedLayers.isNotEmpty())) {
            sceneContentDirty.set(true)
            requestRenderOnGlThread()
        }
    }

    fun updateChromaParams(layerId: String, chromaJson: String): Boolean {
        if (!engineEnabled || layerId.isBlank() || chromaJson.isBlank()) return false
        val scene = currentScene ?: return false
        return try {
            val co = JSONObject(chromaJson)
            val cOn = if (co.optBoolean("chromaOn", false)) 1f else 0f
            val cR = co.optDouble("chromaR", 0.0).toFloat().coerceIn(0f, 1f)
            val cG = co.optDouble("chromaG", 1.0).toFloat().coerceIn(0f, 1f)
            val cB = co.optDouble("chromaB", 0.0).toFloat().coerceIn(0f, 1f)
            val cSim = co.optDouble("chromaSim", 0.35).toFloat().coerceIn(0.01f, 0.95f)
            val cInt = co.optDouble("chromaInt", 1.0).toFloat().coerceIn(0f, 1f)
            val cSmooth = co.optDouble("chromaSmooth", 0.12).toFloat().coerceIn(0.005f, 0.50f)
            val cSpill = co.optDouble("chromaSpill", 0.5).toFloat().coerceIn(0f, 1f)

            var patched = false
            val patchList: (List<LayerRenderSpec>?) -> List<LayerRenderSpec>? = { src ->
                src?.map { l ->
                    if (l.id == layerId) {
                        patched = true
                        l.copy(
                            chromaOn = cOn,
                            chromaR = cR,
                            chromaG = cG,
                            chromaB = cB,
                            chromaSim = cSim,
                            chromaInt = cInt,
                            chromaSmooth = cSmooth,
                            chromaSpill = cSpill
                        )
                    } else l
                }
            }
            val nextLayers = patchList(scene.layers) ?: scene.layers
            val nextPre = patchList(scene.prePassLayers)
            if (!patched) return false

            currentScene = scene.copy(layers = nextLayers, prePassLayers = nextPre)
            lastRenderedSceneJson = null
            bakedChunk = null
            sceneContentDirty.set(true)
            requestRenderOnGlThread()
            true
        } catch (_: Exception) {
            false
        }
    }

    fun updateParticleBatchesAndTimes(
        playing: Boolean,
        packedTimes: String,
        batchHeaderJson: String,
        packedFloatsBase64: String
    ): Boolean {
        if (!engineEnabled) return false
        val scene = currentScene ?: return false
        if (batchHeaderJson.isBlank() || packedFloatsBase64.isBlank()) return false
        return try {
            val headerArr = JSONArray(batchHeaderJson)
            if (headerArr.length() == 0) return false
            val batchSpecs = ArrayList<Triple<String, Int, Float>>(headerArr.length())
            var totalParticles = 0
            val layerIdsInScene = HashSet<String>(scene.layers.size)
            for (l in scene.layers) layerIdsInScene.add(l.id)

            for (i in 0 until headerArr.length()) {
                val ho = headerArr.optJSONObject(i) ?: return false
                val id = ho.optString("id", "")
                val count = ho.optInt("count", -1)
                val layerAlpha = ho.optDouble("alpha", 1.0).toFloat().coerceIn(0f, 1f)
                if (id.isBlank() || count < 0 || !layerIdsInScene.contains(id)) return false
                batchSpecs.add(Triple(id, count, layerAlpha))
                totalParticles += count
            }

            val rawBytes = Base64.decode(packedFloatsBase64, Base64.DEFAULT)
            val expectedFloats = totalParticles * NativePlaybackHelpers.PARTICLE_STRIDE
            val floats = if (expectedFloats == 0) {
                FloatArray(0)
            } else {
                NativePlaybackHelpers.decodeLittleEndianFloat32(rawBytes, expectedFloats) ?: return false
            }

            val batchesById = HashMap<String, Pair<Float, List<MotionSubPassSpec>>>(batchSpecs.size)
            var offsetFloats = 0
            for ((id, count, layerAlpha) in batchSpecs) {
                val decoded = NativePlaybackHelpers.decodePackedParticlesFromFloats(floats, offsetFloats, count)
                    ?: return false
                val mapped = ArrayList<MotionSubPassSpec>(decoded.size)
                for (p in decoded) {
                    mapped.add(
                        MotionSubPassSpec(
                            mvp = p.mvp,
                            alpha = p.alpha,
                            timeMs = 0L,
                            timeSec = 0f,
                            hasTint = p.hasTint,
                            tintR = p.tintR,
                            tintG = p.tintG,
                            tintB = p.tintB,
                            tintA = p.tintA,
                            uvRectX = p.uvRectX,
                            uvRectY = p.uvRectY,
                            uvRectW = p.uvRectW,
                            uvRectH = p.uvRectH
                        )
                    )
                }
                batchesById[id] = Pair(layerAlpha, mapped)
                offsetFloats += count * NativePlaybackHelpers.PARTICLE_STRIDE
            }

            val updates = NativePlaybackHelpers.parsePackedTimeUpdates(packedTimes)
            val bgTargetMs = updates["__bg_blur__"]
                ?: scene.bgBlurLayer?.let { bl -> updates[bl.id] }
            val updatedBg = scene.bgBlurLayer?.let { bl ->
                val nextMs = bgTargetMs ?: bl.timeMs
                if (nextMs != bl.timeMs || bl.isPlaying != playing) {
                    bl.copy(timeMs = nextMs, timeSec = nextMs / 1000f, isPlaying = playing)
                } else bl
            }
            if (updatedBg != null && updatedBg.type == "video" && updatedBg.mediaId.isNotBlank()) {
                val bgSlot = resolveBgVideoSlot(updatedBg, scene.layers)
                if (bgSlot != null && bgSlot.isAlive()) {
                    bgSlot.requestTarget(updatedBg.timeMs, playing, updatedBg.reversed)
                } else if (!isIntentionalVideoFallback(updatedBg.mediaId, updatedBg.id)) {
                    scheduleDecoderResyncIfNeeded(updatedBg.mediaId)
                }
            }

            val updatedLayers = ArrayList<LayerRenderSpec>(scene.layers.size)
            for (l in scene.layers) {
                val batch = batchesById[l.id]
                val nextMs = updates[l.id] ?: l.timeMs
                val nextLayer = if (batch != null) {
                    l.copy(
                        timeMs = nextMs,
                        timeSec = nextMs / 1000f,
                        isPlaying = playing,
                        alpha = batch.first,
                        particles = batch.second
                    )
                } else if (nextMs != l.timeMs || l.isPlaying != playing) {
                    l.copy(timeMs = nextMs, timeSec = nextMs / 1000f, isPlaying = playing)
                } else {
                    l
                }
                if (nextLayer.type == "video" && nextLayer.mediaId.isNotBlank()) {
                    val sl = resolveActiveVideoSlot(nextLayer.mediaId, nextLayer.id)
                    if (sl != null && sl.isAlive()) {
                        sl.requestTarget(nextLayer.timeMs, playing, nextLayer.reversed)
                    } else if (!isIntentionalVideoFallback(nextLayer.mediaId, nextLayer.id)) {
                        scheduleDecoderResyncIfNeeded("${nextLayer.mediaId}#${nextLayer.id}")
                    }
                }
                updatedLayers.add(nextLayer)
            }

            currentScene = scene.copy(
                bgBlurLayer = updatedBg,
                isPlaying = playing,
                layers = updatedLayers
            )
            lastRenderedSceneJson = null
            sceneContentDirty.set(true)
            requestRenderOnGlThread()
            true
        } catch (_: Exception) {
            false
        }
    }

    fun setBakedPlaybackChunk(headerJson: String, packedBase64: String): Boolean {
        if (!engineEnabled || headerJson.isBlank() || packedBase64.isBlank()) {
            bakedChunk = null
            return false
        }
        return try {
            val obj = JSONObject(headerJson)
            val startFrame = obj.optInt("startFrame", -1)
            val endFrame = obj.optInt("endFrame", -1)
            val fps = obj.optDouble("fps", 30.0).toFloat().coerceAtLeast(1f)
            val camMotionBlur = obj.optBoolean("camMotionBlur", false)
            val chunkPreviewQuality = obj.optString("previewQuality", previewQuality).ifBlank { previewQuality }
            val bgBlurLayerIndex = obj.optInt("bgBlurLayerIndex", -1)
            val layersArr = obj.optJSONArray("layers") ?: return false
            val layerHeaders = ArrayList<NativePlaybackHelpers.BakedLayerHeader>(layersArr.length())
            for (i in 0 until layersArr.length()) {
                val lo = layersArr.optJSONObject(i) ?: return false
                layerHeaders.add(
                    NativePlaybackHelpers.BakedLayerHeader(
                        id = lo.optString("id"),
                        type = lo.optString("type"),
                        mediaId = lo.optString("mediaId")
                    )
                )
            }
            val frameCount = endFrame - startFrame + 1
            if (frameCount <= 0 || layerHeaders.isEmpty()) {
                bakedChunk = null
                return false
            }
            val rawBytes = Base64.decode(packedBase64, Base64.DEFAULT)
            val expectedFloats = frameCount * layerHeaders.size * NativePlaybackHelpers.BAKED_STRIDE
            val floats = NativePlaybackHelpers.decodeLittleEndianFloat32(rawBytes, expectedFloats)
            if (floats == null) {
                bakedChunk = null
                return false
            }
            bakedChunk = NativePlaybackHelpers.BakedPlaybackChunk(
                startFrame = startFrame,
                endFrame = endFrame,
                fps = fps,
                camMotionBlur = camMotionBlur,
                previewQuality = chunkPreviewQuality,
                bgBlurLayerIndex = bgBlurLayerIndex,
                layers = layerHeaders,
                floats = floats
            )
            true
        } catch (_: Exception) {
            bakedChunk = null
            false
        }
    }

    fun stepBakedFrame(frame: Double, playing: Boolean): Boolean {
        if (!engineEnabled) return false
        val chunk = bakedChunk ?: return false
        val scene = currentScene ?: return false
        if (frame < chunk.startFrame.toDouble() - 0.001 || frame > chunk.endFrame.toDouble() + 0.001) {
            return false
        }

        val templateById = HashMap<String, LayerRenderSpec>(scene.layers.size)
        for (l in scene.layers) {
            templateById[l.id] = l
        }
        val templates = ArrayList<LayerRenderSpec>(chunk.layers.size)
        for (hdr in chunk.layers) {
            val tmpl = templateById[hdr.id] ?: run {
                bakedChunk = null
                return false
            }
            templates.add(tmpl)
        }

        val normQuality = chunk.previewQuality.lowercase()
        val useCamMb = chunk.camMotionBlur && normQuality != "low" && (frame > chunk.startFrame.toDouble() + 0.01)
        val mainAlphaMul = if (useCamMb) 0.85f else 1.0f

        var anyVideoTargetSent = false
        var visualPropsChanged = (scene.isPlaying != playing) || ((scene.prePassLayers != null) != useCamMb)
        val nextLayers = ArrayList<LayerRenderSpec>(templates.size)
        var bgTargetMs: Long? = null

        for (i in templates.indices) {
            val tmpl = templates[i]
            val sample = NativePlaybackHelpers.sampleBakedLayer(chunk, frame, i) ?: run {
                bakedChunk = null
                return false
            }
            val resolvedAlpha = (sample.alpha * mainAlphaMul).coerceIn(0f, 1f)
            val resolvedTimeMs = if (tmpl.type == "video") sample.timeMs else tmpl.timeMs
            if (i == chunk.bgBlurLayerIndex) {
                bgTargetMs = sample.timeMs
            }

            if (tmpl.type == "video" && tmpl.mediaId.isNotBlank()) {
                val sl = resolveActiveVideoSlot(tmpl.mediaId, tmpl.id)
                if (sl != null && sl.isAlive()) {
                    sl.requestTarget(resolvedTimeMs, playing, tmpl.reversed)
                    anyVideoTargetSent = true
                } else if (!isIntentionalVideoFallback(tmpl.mediaId, tmpl.id)) {
                    scheduleDecoderResyncIfNeeded("${tmpl.mediaId}#${tmpl.id}")
                }
            }

            val bakedSubs = if (!useCamMb) {
                NativePlaybackHelpers.buildBakedSubPassSpecs(chunk, frame, i, sample)?.map { sp ->
                    MotionSubPassSpec(
                        mvp = sp.mvp,
                        alpha = sp.alpha,
                        timeMs = sp.timeMs,
                        timeSec = sp.timeSec
                    )
                }
            } else null

            val isNextPlaying = playing && !tmpl.reversed
            if (!visualPropsChanged) {
                val hadSubs = (tmpl.subPasses?.size ?: 0) > 1
                val hasSubs = (bakedSubs?.size ?: 0) > 1
                if (hadSubs != hasSubs ||
                    abs(tmpl.alpha - resolvedAlpha) > 0.002f ||
                    abs(tmpl.brightness - sample.brightness) > 0.002f ||
                    abs(tmpl.blur - sample.blur) > 0.01f ||
                    abs(tmpl.wipeType - sample.wipeType) > 0.5f ||
                    abs(tmpl.wipeProgress - sample.wipeProgress) > 0.002f ||
                    abs(tmpl.contrast - sample.contrast) > 0.002f ||
                    abs(tmpl.saturation - sample.saturation) > 0.002f ||
                    (tmpl.vfxList.isNotEmpty() && abs(tmpl.timeSec - sample.timeSec) > 0.002f) ||
                    !NativePlaybackHelpers.mvpAlmostEqual(tmpl.mvp, sample.mvp) ||
                    (tmpl.type != "video" && resolvedTimeMs != tmpl.timeMs)
                ) {
                    visualPropsChanged = true
                }
            }

            nextLayers.add(
                tmpl.copy(
                    timeMs = resolvedTimeMs,
                    isPlaying = isNextPlaying,
                    mvp = sample.mvp,
                    alpha = resolvedAlpha,
                    brightness = sample.brightness,
                    contrast = sample.contrast,
                    saturation = sample.saturation,
                    blur = sample.blur,
                    wipeType = sample.wipeType,
                    wipeProgress = sample.wipeProgress,
                    timeSec = sample.timeSec,
                    subPasses = bakedSubs
                )
            )
        }

        val nextPrePass = if (useCamMb) {
            val preFrame = (frame - 0.325).coerceAtLeast(chunk.startFrame.toDouble())
            ArrayList<LayerRenderSpec>(templates.size).apply {
                for (i in templates.indices) {
                    val tmpl = templates[i]
                    if (tmpl.type == "adjustment") continue
                    val preSample = NativePlaybackHelpers.sampleBakedLayer(chunk, preFrame, i) ?: continue
                    val preAlpha = (preSample.alpha * 0.22f).coerceIn(0f, 1f)
                    if (preAlpha <= 0.002f) continue
                    add(
                        tmpl.copy(
                            timeMs = if (tmpl.type == "video") preSample.timeMs else tmpl.timeMs,
                            isPlaying = playing && !tmpl.reversed,
                            mvp = preSample.mvp,
                            alpha = preAlpha,
                            brightness = preSample.brightness,
                            contrast = preSample.contrast,
                            saturation = preSample.saturation,
                            blur = preSample.blur,
                            wipeType = preSample.wipeType,
                            wipeProgress = preSample.wipeProgress,
                            timeSec = preSample.timeSec,
                            subPasses = null
                        )
                    )
                }
            }
        } else null

        val updatedBg = scene.bgBlurLayer?.let { bl ->
            val nextMs = bgTargetMs ?: bl.timeMs
            if (nextMs != bl.timeMs || bl.isPlaying != playing) {
                bl.copy(timeMs = nextMs, timeSec = nextMs / 1000f, isPlaying = playing)
            } else bl
        }
        if (updatedBg != null && updatedBg.type == "video" && updatedBg.mediaId.isNotBlank()) {
            val bgSlot = resolveBgVideoSlot(updatedBg, nextLayers)
            if (bgSlot != null && bgSlot.isAlive()) {
                bgSlot.requestTarget(updatedBg.timeMs, playing, updatedBg.reversed)
                anyVideoTargetSent = true
            } else if (!isIntentionalVideoFallback(updatedBg.mediaId, updatedBg.id)) {
                scheduleDecoderResyncIfNeeded(updatedBg.mediaId)
            }
        }

        currentScene = scene.copy(
            bgBlurLayer = updatedBg,
            isPlaying = playing,
            layers = nextLayers,
            prePassLayers = nextPrePass
        )
        lastRenderedSceneJson = null
        if (visualPropsChanged || !playing || (!anyVideoTargetSent && nextLayers.isNotEmpty())) {
            sceneContentDirty.set(true)
            requestRenderOnGlThread()
        }
        return true
    }

    fun pauseAndReleaseDecoders() {
        synchronized(decoderPoolLock) {
            plannedFallbackKeys = emptySet()
            val dying = videoSlots.keys.toList().mapNotNull { k ->
                videoSlots.remove(k)?.also { it.releaseAsync() }
            }
            val deadline = SystemClock.uptimeMillis() + 300L
            for (d in dying) {
                val rem = (deadline - SystemClock.uptimeMillis()).coerceAtLeast(1L)
                d.joinAndFinalizeRelease(rem)
            }
            for (entry in videoFallbackTextures.values) {
                imageDecodeQueue.cancel("vfb:${entry.slotKey}")
                var pb: Bitmap? = null
                synchronized(entry) {
                    if (entry.texId != 0) {
                        pendingDeleteTexIds.offer(entry.texId)
                        entry.texId = 0
                    }
                    pb = entry.pendingBmp
                    entry.pendingBmp = null
                    entry.dirty = false
                    entry.requestedBucket = -1L
                    entry.uploadedBucket = -1L
                    entry.inFlight = false
                }
                safeRecycleBitmap(pb)
            }
            videoFallbackTextures.clear()
            lastRenderedSceneJson = null
            bakedChunk = null
            lastDecoderResyncMs.clear()
            hwFallbackUntilMs.clear()
        }
    }

    fun release() {
        isReleased.set(true)
        engineEnabled = false
        try { imageDecodeQueue.shutdownNow() } catch (_: Exception) {}
        pauseAndReleaseDecoders()
        stopGlThread()
        try { imageCache.evictAll() } catch (_: Exception) {}
        loadingImages.clear()
        for (entry in uploadedTextures.values) {
            var pb: Bitmap? = null
            synchronized(entry) {
                entry.latestRequestedToken = ""
                entry.token = ""
                entry.dirty = false
                pb = entry.pendingBmp
                entry.pendingBmp = null
            }
            safeRecycleBitmap(pb)
        }
        uploadedTextures.clear()
        for (entry in lutTextures.values) {
            var pb: Bitmap? = null
            synchronized(entry) {
                entry.dirty = false
                pb = entry.pendingBmp
                entry.pendingBmp = null
            }
            safeRecycleBitmap(pb)
        }
        lutTextures.clear()
        aiMaskTextures.clear()
        for (entry in videoFallbackTextures.values) {
            var pb: Bitmap? = null
            synchronized(entry) {
                entry.dirty = false
                pb = entry.pendingBmp
                entry.pendingBmp = null
            }
            safeRecycleBitmap(pb)
        }
        videoFallbackTextures.clear()
    }

    private fun ensureCodecCountsCached() {
        if (cachedHwVideoDecoders >= 0 && cachedSwVideoDecoders >= 0 && cachedSafeHwBudget > 0) return
        var hwVideoDecoders = 0
        var swVideoDecoders = 0
        var reportedMaxAvcHw = 0
        try {
            val list = MediaCodecList(MediaCodecList.REGULAR_CODECS)
            for (info in list.codecInfos) {
                if (info.isEncoder) continue
                if (info.name.contains(".secure", ignoreCase = true)) continue
                val isVideo = info.supportedTypes.any { it.startsWith("video/") }
                if (!isVideo) continue
                val isHw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    info.isHardwareAccelerated
                } else {
                    !info.name.startsWith("OMX.google.", true) && !info.name.startsWith("c2.android.", true)
                }
                if (isHw) {
                    hwVideoDecoders++
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                        info.supportedTypes.any { it.equals("video/avc", ignoreCase = true) }
                    ) {
                        try {
                            val maxInst = info.getCapabilitiesForType("video/avc")?.maxSupportedInstances ?: 0
                            if (maxInst > reportedMaxAvcHw) reportedMaxAvcHw = maxInst
                        } catch (_: Exception) {}
                    }
                } else {
                    swVideoDecoders++
                }
            }
        } catch (_: Exception) {}
        cachedHwVideoDecoders = hwVideoDecoders
        cachedSwVideoDecoders = swVideoDecoders
        val (_, lowRam) = deviceRamMbAndLowMem()
        cachedSafeHwBudget = NativePlaybackHelpers.computeSafeHwDecoderBudget(reportedMaxAvcHw, lowRam)
    }

    private fun safeHwConcurrentBudget(): Int {
        ensureCodecCountsCached()
        return max(2, cachedSafeHwBudget)
    }

    fun getCapabilitiesJson(): JSONObject {
        ensureCodecCountsCached()
        val hwVideoDecoders = max(0, cachedHwVideoDecoders)
        val swVideoDecoders = max(0, cachedSwVideoDecoders)
        return JSONObject().apply {
            put("hardwareCodecAvailable", hwVideoDecoders > 0)
            put("hwVideoDecoders", hwVideoDecoders)
            put("swVideoDecoders", swVideoDecoders)
            put("oesPoolSize", oesPoolSize)
            put("maxActiveVideoDecoders", maxActiveVideoDecoders)
            put("safeHwConcurrentBudget", safeHwConcurrentBudget())
            put("previewQuality", previewQuality)
            put("gpuRenderer", glRendererName)
            put("glesVersion", glVersionString.ifBlank { "OpenGL ES 2.0 Zero-WebGL" })
            put("decoderPrimary", if (preferGpu && hwVideoDecoders > 0) "MediaCodec HW" else "MediaCodec SW")
            put("ffmpegModularBundled", false)
        }
    }

    fun getRuntimeMetrics(): JSONObject {
        val lastAtMs = lastFrameEndNs / 1_000_000L
        val nowMs = System.nanoTime() / 1_000_000L
        val isRecent = lastAtMs > 0L && (nowMs - lastAtMs) < 1200L
        val activeDecoders = try { videoSlots.size } catch (_: Exception) { 0 }
        var hwActiveDecoders = 0
        var swActiveDecoders = 0
        var activeProxyStreams = 0
        var decodeMsSum = 0f
        var decodeMsCount = 0
        val codecNames = mutableListOf<String>()
        var primarySourceCodec = ""
        var primarySourceRes = ""
        var primarySourceFps = 0f
        var primaryProxyRes = ""
        val slotDetails = JSONArray()
        try {
            for (slot in videoSlots.values) {
                if (slot.isHardwareCodec) hwActiveDecoders++ else swActiveDecoders++
                if (slot.isProxyStream) activeProxyStreams++
                if (slot.avgDecodeMs >= 0f) {
                    decodeMsSum += slot.avgDecodeMs
                    decodeMsCount++
                }
                if (slot.activeCodecName.isNotBlank() && codecNames.size < 3) {
                    val tag = if (slot.isHardwareCodec) "HW" else "SW"
                    codecNames.add("${slot.activeCodecName} ($tag)")
                }
                if (primarySourceCodec.isEmpty() && slot.sourceCodecLabel.isNotEmpty()) {
                    primarySourceCodec = slot.sourceCodecLabel
                }
                if (slot.sourceWidth > 0 && slot.sourceHeight > 0) {
                    val resStr = "${slot.sourceWidth}×${slot.sourceHeight}"
                    if (slot.isProxyStream) {
                        if (primaryProxyRes.isEmpty()) primaryProxyRes = resStr
                    } else if (primarySourceRes.isEmpty()) {
                        primarySourceRes = resStr
                    }
                }
                if (primarySourceFps <= 0f && slot.sourceFps > 0f) {
                    primarySourceFps = slot.sourceFps
                }
                val oes = slot.oesSlot
                slotDetails.put(
                    JSONObject()
                        // P1 Decoder Identity
                        .put("mediaId", slot.mediaId)
                        .put("timelineLayerId", slot.timelineLayerId)
                        .put("sourceKey", slot.sourceKey)
                        .put("decoderId", slot.decoderId)
                        .put("decoderState", slot.decoderState)
                        .put("sourceUri", slot.sourceUriOrHandle)
                        .put("activeCodecName", slot.activeCodecName)
                        .put("sourceCodec", slot.sourceCodecLabel)
                        .put("sourceRes", if (slot.sourceWidth > 0 && slot.sourceHeight > 0) "${slot.sourceWidth}×${slot.sourceHeight}" else "")
                        .put("sourceFps", if (slot.sourceFps > 0f) String.format(java.util.Locale.US, "%.1f", slot.sourceFps).toDouble() else JSONObject.NULL)
                        .put("droppedFrames", slot.droppedFrames)
                        .put("isHardware", slot.isHardwareCodec)
                        // P2 Output Video Evidence
                        .put("extractorTrackIndex", slot.extractorTrackIndex)
                        .put("codecConfigured", slot.codecConfigured)
                        .put("codecStarted", slot.codecStarted)
                        .put("inputQueuedCount", slot.inputQueuedCount)
                        .put("outputReceivedCount", slot.outputReceivedCount)
                        .put("renderedOutputCount", slot.renderedOutputCount)
                        .put("lastOutputPtsUs", slot.lastOutputPtsUs)
                        .put("lastOutputSize", slot.lastOutputSize)
                        .put("firstOutputTimestampNs", slot.firstOutputTimestampNs)
                        // P3 SurfaceTexture Identity & Callbacks
                        .put("oesSlotId", oes.slotId)
                        .put("surfaceTextureIdentity", oes.surfaceTextureIdentity)
                        .put("surfaceIdentity", oes.surfaceIdentity)
                        .put("texId", oes.texId)
                        .put("frameAvailableCount", oes.frameAvailableCount)
                        .put("updateTexImageCount", oes.updateTexImageCount)
                        .put("lastFrameTimestampNs", oes.lastFrameTimestampNs)
                        .put("lastUpdateTexImageError", oes.lastUpdateTexImageError)
                        .put("texMatrixValid", oes.texMatrixValid)
                        // P5 Proxy vs Decoded-Frame Separation
                        .put("isProxy", slot.isProxyStream)
                        .put("decodedFrameReady", NativePlaybackHelpers.isDecodedFrameReady(oes.ownerSlot === slot, oes.hasFrame))
                )
            }
        } catch (_: Exception) {}
        val uploadedCount = try { uploadedTextures.size } catch (_: Exception) { 0 }
        val imageTexCount = try { imageTextures.size } catch (_: Exception) { 0 }
        var textureBytes = 0L
        try {
            for (e in imageTextures.values) textureBytes += e.byteCount.toLong()
            for (e in uploadedTextures.values) textureBytes += e.byteCount.toLong()
            for (e in lutTextures.values) textureBytes += e.byteCount.toLong()
            for (e in aiMaskTextures.values) textureBytes += e.byteCount.toLong()
            for (e in videoFallbackTextures.values) textureBytes += e.byteCount.toLong()
            if (fxTexA != 0 && fxW > 0 && fxH > 0) textureBytes += fxW.toLong() * fxH.toLong() * 8L
            if (sceneTexA != 0 && sceneFboW > 0 && sceneFboH > 0) textureBytes += sceneFboW.toLong() * sceneFboH.toLong() * 8L
        } catch (_: Exception) {}
        val videoFallbackTexCount = try { videoFallbackTextures.count { it.value.texId != 0 } } catch (_: Exception) { 0 }
        val bitmapCacheBytes = try { imageCache.size().toLong() } catch (_: Exception) { 0L }
        val shadersCompiled = (if (oesProgram != 0) 1 else 0) + (if (tex2dProgram != 0) 1 else 0)
        return JSONObject().apply {
            put("engineEnabled", engineEnabled)
            put("preferGpu", preferGpu)
            put("previewQuality", previewQuality)
            put("surfaceReady", surfaceReady)
            put("playbackSessionActive", playbackSessionActive)
            put("isIdle", !isRecent)
            put("glRenderer", glRendererName)
            put("glVersion", glVersionString)
            put("lastFrameMs", if (isRecent && lastFrameRenderMs > 0f) String.format(java.util.Locale.US, "%.2f", lastFrameRenderMs).toDouble() else 0.0)
            put("processMs", if (isRecent && lastFrameProcessMs >= 0f) String.format(java.util.Locale.US, "%.2f", lastFrameProcessMs).toDouble() else 0.0)
            put("renderMs", if (isRecent && lastFrameGpuDrawMs >= 0f) String.format(java.util.Locale.US, "%.2f", lastFrameGpuDrawMs).toDouble() else 0.0)
            put("decodeMs", if (decodeMsCount > 0) String.format(java.util.Locale.US, "%.2f", decodeMsSum / decodeMsCount).toDouble() else JSONObject.NULL)
            put("lastActiveFrameMs", if (lastActiveFrameMs > 0f) String.format(java.util.Locale.US, "%.2f", lastActiveFrameMs).toDouble() else 0.0)
            put("actualFps", if (isRecent) String.format(java.util.Locale.US, "%.1f", actualRenderFps).toDouble() else 0.0)
            put("droppedFrames", totalDroppedFrames.get())
            put("activeVideoDecoders", activeDecoders)
            put("hwActiveDecoders", hwActiveDecoders)
            put("swActiveDecoders", swActiveDecoders)
            put("maxConcurrentHwDecoders", safeHwConcurrentBudget())
            put("overflowBitmapFallbackCount", videoFallbackTexCount)
            put("activeCodecNames", codecNames.joinToString(", "))
            put("sourceCodec", primarySourceCodec.ifEmpty { JSONObject.NULL })
            put("sourceRes", primarySourceRes.ifEmpty { JSONObject.NULL })
            put("sourceFps", if (primarySourceFps > 0f) String.format(java.util.Locale.US, "%.1f", primarySourceFps).toDouble() else JSONObject.NULL)
            put("videoSlotsInfo", slotDetails)
            put("activeProxyStreams", activeProxyStreams)
            put("proxyRes", primaryProxyRes.ifEmpty { JSONObject.NULL })
            put("maxVideoDecoders", maxActiveVideoDecoders)
            put("uploadedTextures", uploadedCount + imageTexCount + videoFallbackTexCount)
            put("imageTextures", imageTexCount)
            put("layerTextures", uploadedCount)
            put("textureCacheMb", String.format(java.util.Locale.US, "%.2f", textureBytes / (1024.0 * 1024.0)).toDouble())
            put("bitmapCacheMb", String.format(java.util.Locale.US, "%.2f", bitmapCacheBytes / (1024.0 * 1024.0)).toDouble())
            put("shadersCompiled", shadersCompiled)
            // P4 Compositor & Shader Status
            put("oesProgramLinked", oesProgram != 0)
            put("oesFastProgramLinked", oesFastProgram != 0)
            put("tex2dProgramLinked", tex2dProgram != 0)
            put("compositorLastVideoLayerId", compositorLastVideoLayerId)
            put("compositorLastTexId", compositorLastTexId)
            put("compositorLastTexTarget", compositorLastTexTarget)
            put("compositorLastShaderMode", compositorLastShaderMode)
            put("compositorVideoLayerVisible", compositorVideoLayerVisible)
            put("videoDrawCallCount", videoDrawCallCount)
            put("lastRenderPassOk", lastRenderPassOk)
            put("lastGlError", lastGlDrawError)
            put("glDrawErrorCount", glDrawErrorCount)
        }
    }

    private fun parseLayerObject(lo: JSONObject, isPlayingScene: Boolean): LayerRenderSpec? {
        val mvpArr = lo.optJSONArray("mvp") ?: return null
        if (mvpArr.length() != 16) return null
        val mvp = FloatArray(16) { idx -> mvpArr.optDouble(idx, 0.0).toFloat() }
        val tw = max(16.0, lo.optDouble("texW", 720.0)).toFloat()
        val th = max(16.0, lo.optDouble("texH", 720.0)).toFloat()
        val reversed = lo.optBoolean("reversed", false)

        val vfxArr = lo.optJSONArray("vfx")
        val vfxList = if (vfxArr != null && vfxArr.length() > 0) {
            ArrayList<VfxPassSpec>(vfxArr.length()).apply {
                for (vi in 0 until vfxArr.length()) {
                    val vo = vfxArr.optJSONObject(vi) ?: continue
                    val sid = vo.optDouble("shaderId", 0.0).toFloat()
                    val inten = vo.optDouble("intensity", 0.0).toFloat()
                    if (sid > 0.5f && inten > 0.01f) {
                        add(VfxPassSpec(sid, inten, vo.optDouble("timeSec", 0.0).toFloat()))
                    }
                }
            }
        } else emptyList()

        val hslArr = lo.optJSONArray("hsl")
        var hslFlat: FloatArray? = null
        if (hslArr != null && hslArr.length() == 24) {
            var anyNonZero = false
            val buf = FloatArray(24)
            for (hi in 0 until 24) {
                val v = hslArr.optDouble(hi, 0.0).toFloat()
                buf[hi] = v
                if (abs(v) > 0.001f) anyNonZero = true
            }
            if (anyNonZero) hslFlat = buf
        }

        val outRgbArr = lo.optJSONArray("outlineRgb")
        val outR = outRgbArr?.optDouble(0, 1.0)?.toFloat() ?: 1f
        val outG = outRgbArr?.optDouble(1, 1.0)?.toFloat() ?: 1f
        val outB = outRgbArr?.optDouble(2, 1.0)?.toFloat() ?: 1f

        val tintArr = lo.optJSONArray("colorTint")
        val tintR = tintArr?.optDouble(0, 1.0)?.toFloat() ?: 1f
        val tintG = tintArr?.optDouble(1, 1.0)?.toFloat() ?: 1f
        val tintB = tintArr?.optDouble(2, 1.0)?.toFloat() ?: 1f
        val tintA = tintArr?.optDouble(3, 0.0)?.toFloat() ?: 0f

        val subArr = lo.optJSONArray("subPasses")
        val subPasses = if (subArr != null && subArr.length() > 1) {
            ArrayList<MotionSubPassSpec>(subArr.length()).apply {
                for (si in 0 until subArr.length()) {
                    val so = subArr.optJSONObject(si) ?: continue
                    val sMvpArr = so.optJSONArray("mvp") ?: continue
                    if (sMvpArr.length() != 16) continue
                    add(
                        MotionSubPassSpec(
                            mvp = FloatArray(16) { idx -> sMvpArr.optDouble(idx, 0.0).toFloat() },
                            alpha = so.optDouble("alpha", 1.0).toFloat(),
                            timeMs = so.optLong("timeMs", lo.optLong("timeMs", 0L)),
                            timeSec = so.optDouble("timeSec", lo.optDouble("timeSec", 0.0)).toFloat()
                        )
                    )
                }
            }
        } else null

        val partArr = lo.optJSONArray("particles")
        val particles = if (partArr != null && partArr.length() > 0) {
            ArrayList<MotionSubPassSpec>(partArr.length()).apply {
                for (pi in 0 until partArr.length()) {
                    val po = partArr.optJSONObject(pi) ?: continue
                    val pMvpArr = po.optJSONArray("mvp") ?: continue
                    if (pMvpArr.length() != 16) continue
                    val pTintArr = po.optJSONArray("tint")
                    val hasPartTint = pTintArr != null && pTintArr.length() >= 3
                    val pUvArr = po.optJSONArray("uvRect")
                    val hasPartUv = pUvArr != null && pUvArr.length() >= 4
                    add(
                        MotionSubPassSpec(
                            mvp = FloatArray(16) { idx -> pMvpArr.optDouble(idx, 0.0).toFloat() },
                            alpha = po.optDouble("alpha", 1.0).toFloat(),
                            timeMs = 0L,
                            timeSec = 0f,
                            hasTint = hasPartTint,
                            tintR = if (hasPartTint) pTintArr!!.optDouble(0, 1.0).toFloat() else 1f,
                            tintG = if (hasPartTint) pTintArr!!.optDouble(1, 1.0).toFloat() else 1f,
                            tintB = if (hasPartTint) pTintArr!!.optDouble(2, 1.0).toFloat() else 1f,
                            tintA = if (hasPartTint) pTintArr!!.optDouble(3, 0.90).toFloat() else 0f,
                            uvRectX = if (hasPartUv) pUvArr!!.optDouble(0, 0.0).toFloat() else 0f,
                            uvRectY = if (hasPartUv) pUvArr!!.optDouble(1, 0.0).toFloat() else 0f,
                            uvRectW = if (hasPartUv) pUvArr!!.optDouble(2, 1.0).toFloat() else 1f,
                            uvRectH = if (hasPartUv) pUvArr!!.optDouble(3, 1.0).toFloat() else 1f
                        )
                    )
                }
            }
        } else null

            val meshArr = lo.optJSONArray("stabMesh")
            var stabMesh: FloatArray? = null
            if (meshArr != null && meshArr.length() == 8) {
                var anyMesh = false
                val buf = FloatArray(8)
                for (mi in 0 until 8) {
                    val v = meshArr.optDouble(mi, 0.0).toFloat()
                    buf[mi] = v
                    if (abs(v) > 0.0001f) anyMesh = true
                }
                if (anyMesh) stabMesh = buf
            }

            return LayerRenderSpec(
            id = lo.optString("id"),
            type = lo.optString("type"),
            mediaId = lo.optString("mediaId"),
            fileName = lo.optString("fileName"),
            texKey = lo.optString("texKey"),
            timeMs = lo.optLong("timeMs", 0L),
            isPlaying = isPlayingScene && !reversed,
            reversed = reversed,
            mvp = mvp,
            alpha = lo.optDouble("alpha", 1.0).toFloat(),
            brightness = lo.optDouble("brightness", 0.0).toFloat(),
            contrast = lo.optDouble("contrast", 1.0).toFloat(),
            saturation = lo.optDouble("saturation", 1.0).toFloat(),
            temperature = lo.optDouble("temperature", 0.0).toFloat(),
            tint = lo.optDouble("tint", 0.0).toFloat(),
            exposure = lo.optDouble("exposure", 0.0).toFloat(),
            highlights = lo.optDouble("highlights", 0.0).toFloat(),
            shadows = lo.optDouble("shadows", 0.0).toFloat(),
            fade = lo.optDouble("fade", 0.0).toFloat(),
            sharpen = lo.optDouble("sharpen", 0.0).toFloat(),
            blur = lo.optDouble("blur", 0.0).toFloat(),
            vignette = lo.optDouble("vignette", 0.0).toFloat(),
            grain = lo.optDouble("grain", 0.0).toFloat(),
            texelX = 1f / tw,
            texelY = 1f / th,
            chromaOn = if (lo.optBoolean("chromaOn", false)) 1f else 0f,
            chromaR = lo.optDouble("chromaR", 0.0).toFloat(),
            chromaG = lo.optDouble("chromaG", 1.0).toFloat(),
            chromaB = lo.optDouble("chromaB", 0.0).toFloat(),
            chromaSim = lo.optDouble("chromaSim", 0.35).toFloat(),
            chromaInt = lo.optDouble("chromaInt", 1.0).toFloat().coerceIn(0f, 1f),
            chromaSmooth = lo.optDouble("chromaSmooth", 0.12).toFloat(),
            chromaSpill = lo.optDouble("chromaSpill", 0.5).toFloat(),
            outlineW = lo.optDouble("outlineW", 0.0).toFloat(),
            outlineR = outR,
            outlineG = outG,
            outlineB = outB,
            maskType = lo.optDouble("maskType", 0.0).toFloat(),
            maskOffsetX = lo.optDouble("maskOffsetX", 0.0).toFloat(),
            maskOffsetY = lo.optDouble("maskOffsetY", 0.0).toFloat(),
            maskScaleX = lo.optDouble("maskScaleX", 0.85).toFloat(),
            maskScaleY = lo.optDouble("maskScaleY", 0.85).toFloat(),
            maskRot = lo.optDouble("maskRot", 0.0).toFloat(),
            maskFeather = lo.optDouble("maskFeather", 0.05).toFloat(),
            maskInvert = if (lo.optBoolean("maskInvert", false)) 1f else 0f,
            cropL = lo.optDouble("cropL", 0.0).toFloat(),
            cropT = lo.optDouble("cropT", 0.0).toFloat(),
            cropR = lo.optDouble("cropR", 0.0).toFloat(),
            cropB = lo.optDouble("cropB", 0.0).toFloat(),
            stabDx = lo.optDouble("stabDx", 0.0).toFloat(),
            stabDy = lo.optDouble("stabDy", 0.0).toFloat(),
            stabRot = lo.optDouble("stabRot", 0.0).toFloat(),
            stabScale = lo.optDouble("stabScale", 1.0).toFloat(),
            wipeType = lo.optDouble("wipeType", 0.0).toFloat(),
            wipeProgress = lo.optDouble("wipeProgress", 1.0).toFloat(),
            timeSec = lo.optDouble("timeSec", 0.0).toFloat(),
            blendMode = lo.optString("blendMode", "normal"),
            vfxList = vfxList,
            hslFlat = hslFlat,
            tintOn = tintA > 0.005f,
            tintR = tintR,
            tintG = tintG,
            tintB = tintB,
            tintA = tintA,
            subPasses = subPasses,
            isProxy = lo.optBoolean("isProxy", false),
            stabShearX = lo.optDouble("stabShearX", 0.0).toFloat(),
            stabMesh = stabMesh,
            lutKey = lo.optString("lutKey", ""),
            lutIntensity = lo.optDouble("lutIntensity", 1.0).toFloat(),
            superResolution = lo.optDouble("superResolution", 0.0).toFloat(),
            aiSegOn = lo.optBoolean("aiSegOn", false),
            aiSegFeather = lo.optDouble("aiSegFeather", 0.08).toFloat(),
            aiSegInvert = lo.optBoolean("aiSegInvert", false),
            aiSegThreshold = lo.optDouble("aiSegThreshold", 0.48).toFloat(),
            aiSegModel = lo.optString("aiSegModel", "auto"),
            particles = particles
        )
    }

    private fun parseSceneJson(raw: String): SceneSpec? {
        return try {
            val obj = JSONObject(raw)
            val bgMode = obj.optString("bgMode", "color")
            val bgColor = parseColorSafe(obj.optString("bgHex", "#05070B"), Color.parseColor("#05070B"))
            val grad0 = parseColorSafe(obj.optString("grad0", "#0F172A"), Color.parseColor("#0F172A"))
            val grad1 = parseColorSafe(obj.optString("grad1", "#1E1B4B"), Color.parseColor("#1E1B4B"))
            val isPlaying = obj.optBoolean("isPlaying", false)
            val useDepth = obj.optBoolean("useDepth", false)
            val bgBlurLayer = obj.optJSONObject("bgLayer")?.let { parseLayerObject(it, isPlaying) }

            val layersArr = obj.optJSONArray("layers") ?: JSONArray()
            val layers = ArrayList<LayerRenderSpec>(layersArr.length())
            for (i in 0 until layersArr.length()) {
                val lo = layersArr.optJSONObject(i) ?: continue
                parseLayerObject(lo, isPlaying)?.let { layers.add(it) }
            }

            val preArr = obj.optJSONArray("prewarm") ?: JSONArray()
            val prewarm = ArrayList<PrewarmSpec>(preArr.length())
            for (i in 0 until preArr.length()) {
                val po = preArr.optJSONObject(i) ?: continue
                prewarm.add(
                    PrewarmSpec(
                        mediaId = po.optString("mediaId"),
                        fileName = po.optString("fileName"),
                        entryTimeMs = po.optLong("entryTimeMs", 0L),
                        isProxy = po.optBoolean("isProxy", false)
                    )
                )
            }

            SceneSpec(bgMode, bgColor, grad0, grad1, bgBlurLayer, isPlaying, layers, prewarm, useDepth = useDepth)
        } catch (_: Exception) {
            null
        }
    }

    private fun parseColorSafe(hex: String, fallback: Int): Int {
        return try {
            Color.parseColor(hex)
        } catch (_: Exception) {
            fallback
        }
    }

    private fun resolveActiveVideoSlot(mediaId: String, layerId: String): VideoDecoderSlot? {
        if (mediaId.isBlank()) return null
        if (layerId.isNotBlank()) {
            videoSlots["$mediaId#$layerId"]?.let { return it }
        }
        return videoSlots[mediaId]
    }

    private fun resolveBgVideoSlot(bgLayer: LayerRenderSpec, sceneLayers: List<LayerRenderSpec>): VideoDecoderSlot? {
        if (bgLayer.mediaId.isBlank()) return null
        videoSlots[bgLayer.mediaId]?.let { return it }
        for (l in sceneLayers) {
            if (l.type == "video" && l.mediaId == bgLayer.mediaId) {
                videoSlots["${l.mediaId}#${l.id}"]?.let { return it }
            }
        }
        return null
    }

    private fun resolveActiveSlotKey(mediaId: String, layerId: String): String {
        if (mediaId.isBlank()) return ""
        val scoped = "$mediaId#$layerId"
        if (layerId.isNotBlank() && (
                videoSlots.containsKey(scoped) ||
                    videoFallbackTextures.containsKey(scoped) ||
                    plannedFallbackKeys.contains(scoped)
                )
        ) {
            return scoped
        }
        return mediaId
    }

    private fun isIntentionalVideoFallback(mediaId: String, layerId: String): Boolean {
        val set = plannedFallbackKeys
        if (set.isEmpty()) return false
        if (layerId.isNotBlank() && set.contains("$mediaId#$layerId")) return true
        return set.contains(mediaId)
    }

    private fun estimateVideoLayerPriority(
        layer: LayerRenderSpec,
        layerIndex: Int,
        existingSlot: VideoDecoderSlot?,
        isBgBlur: Boolean
    ): Float {
        if (isBgBlur) return 40f + layer.alpha * 20f
        val wDenom = max(0.25f, abs(layer.mvp[15]))
        val scaleX = kotlin.math.hypot(layer.mvp[0].toDouble(), layer.mvp[1].toDouble()).toFloat() / wDenom
        val scaleY = kotlin.math.hypot(layer.mvp[4].toDouble(), layer.mvp[5].toDouble()).toFloat() / wDenom
        val areaScore = (scaleX * scaleY).coerceIn(0f, 4f) * 80f
        val alphaScore = layer.alpha.coerceIn(0f, 1f) * 200f
        val continuityBonus = if (existingSlot != null && existingSlot.isAlive() && existingSlot.oesSlot.hasFrame) 35f else 0f
        return 1000f + alphaScore + areaScore + layerIndex * 0.5f + continuityBonus
    }

    private fun syncDecoderPool(scene: SceneSpec) {
        synchronized(decoderPoolLock) {
            if (eglDisplay === EGL14.EGL_NO_DISPLAY || eglContext === EGL14.EGL_NO_CONTEXT) return

            val mediaTimePairs = ArrayList<Pair<String, Long>>(scene.layers.size)
            var firstLayerIdByMedia = HashMap<String, String>()
            for (l in scene.layers) {
                if (l.type == "video" && l.mediaId.isNotBlank()) {
                    mediaTimePairs.add(l.mediaId to l.timeMs)
                    if (!firstLayerIdByMedia.containsKey(l.mediaId)) {
                        firstLayerIdByMedia[l.mediaId] = l.id
                    }
                }
                if (l.type == "image" && l.mediaId.isNotBlank()) ensureImageLoaded(l.mediaId, l.fileName)
            }
            scene.bgBlurLayer?.let { bl ->
                if (bl.type == "image" && bl.mediaId.isNotBlank()) ensureImageLoaded(bl.mediaId, bl.fileName)
            }

            val divergentMediaIds = NativePlaybackHelpers.findDivergentConcurrentMediaIds(mediaTimePairs)
            val requests = ArrayList<NativePlaybackHelpers.VideoLayerSlotRequest>(scene.layers.size + 1)
            val requestLayerByKey = LinkedHashMap<String, LayerRenderSpec>(scene.layers.size + 1)

            val bgVideo = scene.bgBlurLayer?.takeIf { it.type == "video" && it.mediaId.isNotBlank() }
            if (bgVideo != null) {
                val bgSlotKey = NativePlaybackHelpers.resolveVideoSlotKey(
                    mediaId = bgVideo.mediaId,
                    layerId = bgVideo.id,
                    hasDivergentConcurrentTime = divergentMediaIds.contains(bgVideo.mediaId),
                    isBackgroundBlur = true,
                    primaryLayerIdForBg = firstLayerIdByMedia[bgVideo.mediaId]
                )
                requests.add(
                    NativePlaybackHelpers.VideoLayerSlotRequest(
                        slotKey = bgSlotKey,
                        mediaId = bgVideo.mediaId,
                        layerId = bgVideo.id,
                        timeMs = bgVideo.timeMs,
                        priorityScore = estimateVideoLayerPriority(bgVideo, -1, videoSlots[bgSlotKey], isBgBlur = true),
                        isBackgroundBlur = true
                    )
                )
                requestLayerByKey[bgSlotKey] = bgVideo
            }

            for (idx in scene.layers.indices) {
                val l = scene.layers[idx]
                if (l.type != "video" || l.mediaId.isBlank()) continue
                val sk = NativePlaybackHelpers.resolveVideoSlotKey(
                    mediaId = l.mediaId,
                    layerId = l.id,
                    hasDivergentConcurrentTime = divergentMediaIds.contains(l.mediaId),
                    isBackgroundBlur = false
                )
                requests.add(
                    NativePlaybackHelpers.VideoLayerSlotRequest(
                        slotKey = sk,
                        mediaId = l.mediaId,
                        layerId = l.id,
                        timeMs = l.timeMs,
                        priorityScore = estimateVideoLayerPriority(l, idx, videoSlots[sk], isBgBlur = false),
                        isBackgroundBlur = false
                    )
                )
                requestLayerByKey.putIfAbsent(sk, l)
            }

            val allocations = NativePlaybackHelpers.planMultiVideoDecoderAllocations(
                requests = requests,
                preferGpu = preferGpu,
                maxConcurrentHwDecoders = safeHwConcurrentBudget(),
                maxLiveDecoders = maxActiveVideoDecoders
            )

            val activeLiveKeys = LinkedHashSet<String>()
            val neededKeys = LinkedHashSet<String>()
            val nextFallbackKeys = HashSet<String>()
            for ((sk, alloc) in allocations) {
                if (alloc.useLiveDecoder) {
                    activeLiveKeys.add(sk)
                    neededKeys.add(sk)
                } else if (alloc.fallbackToBitmap) {
                    nextFallbackKeys.add(sk)
                }
            }
            plannedFallbackKeys = nextFallbackKeys
            for (p in scene.prewarm) {
                if (p.mediaId.isBlank() || neededKeys.size >= maxActiveVideoDecoders) break
                if (!divergentMediaIds.contains(p.mediaId)) {
                    neededKeys.add(p.mediaId)
                }
            }

            val needsNewActiveDecoder = activeLiveKeys.any { key ->
                val sl = videoSlots[key]
                sl == null || !sl.isAlive()
            }
            val activeWaitingBeforeSync = activeLiveKeys.any { key ->
                val sl = videoSlots[key]
                sl != null && !sl.oesSlot.hasFrame
            }

            // Evict any slot not needed by live decoder allocation (including overflow layers switched to bitmap fallback)
            val evictKeys = videoSlots.keys.filter { !neededKeys.contains(it) }
            if (evictKeys.isNotEmpty() && NativePlaybackHelpers.shouldEvictIdleDecoderOnSync(
                    activeSlotCount = videoSlots.size,
                    neededSlotCount = neededKeys.size,
                    maxActiveDecoders = maxActiveVideoDecoders,
                    needsNewActiveDecoder = needsNewActiveDecoder,
                    anyActiveWaitingFirstFrame = activeWaitingBeforeSync
                )
            ) {
                // Trigger parallel async teardown first so 10-20 clip cuts never wait N * 750ms sequentially
                val dying = evictKeys.mapNotNull { key ->
                    videoSlots.remove(key)?.also { it.releaseAsync() }
                }
                if (dying.isNotEmpty() && (needsNewActiveDecoder || activeWaitingBeforeSync || videoSlots.size + dying.size >= maxActiveVideoDecoders)) {
                    val deadlineMs = SystemClock.uptimeMillis() + 160L
                    for (d in dying) {
                        val rem = (deadlineMs - SystemClock.uptimeMillis()).coerceAtLeast(1L)
                        d.joinAndFinalizeRelease(rem)
                    }
                }
            }

            val seq = ++slotSeqCounter
            val singleForegroundBoost = activeLiveKeys.size <= 1 && scene.prewarm.isEmpty() && videoSlots.size <= 1

            for ((sk, alloc) in allocations) {
                if (!alloc.useLiveDecoder) continue
                val layer = requestLayerByKey[sk] ?: continue
                ensureVideoSlot(
                    slotKey = sk,
                    l = layer,
                    seq = seq,
                    allowBoostHints = singleForegroundBoost && alloc.isPrimaryForeground,
                    allowHardware = alloc.allowHardware,
                    preferProxyOverride = layer.isProxy || alloc.preferProxyOverflow,
                    protectedKeys = neededKeys
                )
            }

            // Skip prewarm while an active visible video is still decoding its first frame,
            // already fell back to SW decoding, or live concurrent tracks already saturate pool.
            val activeWaitingFirstFrame = activeLiveKeys.any { key ->
                val sl = videoSlots[key]
                sl == null || !sl.oesSlot.hasFrame
            }
            val activeUsingSoftware = activeLiveKeys.any { key ->
                val sl = videoSlots[key]
                sl != null && !sl.isHardwareCodec
            }
            if (!activeWaitingFirstFrame && !activeUsingSoftware && activeLiveKeys.size < maxActiveVideoDecoders) {
                for (p in scene.prewarm) {
                    if (p.mediaId.isBlank() || divergentMediaIds.contains(p.mediaId)) continue
                    if (activeLiveKeys.contains(p.mediaId)) continue
                    val resolvedKey = MediaStorageHelper.peekResolvedMediaKey(
                        mediaDir, p.fileName, p.mediaId, allowProxyFallback = true, preferProxy = p.isProxy
                    ) ?: continue
                    val existing = videoSlots[p.mediaId]
                    if (existing != null && existing.isAlive() && existing.sourceKey == resolvedKey) {
                        existing.oesSlot.lastUsedSeq = seq
                    } else {
                        if (existing != null) {
                            videoSlots.remove(p.mediaId)?.releaseAsync()
                        }
                        if (videoSlots.size < maxActiveVideoDecoders) {
                            val freeOes = acquireOesSlot(p.mediaId, seq, neededKeys) ?: continue
                            val slot = VideoDecoderSlot(
                                slotKey = p.mediaId,
                                mediaId = p.mediaId,
                                fileName = p.fileName,
                                sourceKey = resolvedKey,
                                oesSlot = freeOes,
                                timelineLayerId = "prewarm:${p.mediaId}",
                                useHardwareGpu = preferGpu && videoSlots.values.count { it.isHardwareCodec } < safeHwConcurrentBudget(),
                                isPrewarm = true,
                                allowBoostHints = false,
                                preferProxy = p.isProxy
                            )
                            freeOes.ownerSlot = slot
                            videoSlots[p.mediaId] = slot
                            slot.start(p.entryTimeMs, false, false)
                        }
                    }
                }
            }
        }
    }

    private fun ensureVideoSlot(
        slotKey: String,
        l: LayerRenderSpec,
        seq: Long,
        allowBoostHints: Boolean = true,
        allowHardware: Boolean = preferGpu,
        preferProxyOverride: Boolean = l.isProxy,
        protectedKeys: Set<String> = emptySet()
    ) {
        val resolvedKey = MediaStorageHelper.peekResolvedMediaKey(
            mediaDir, l.fileName, l.mediaId, allowProxyFallback = true, preferProxy = preferProxyOverride
        )
        val existing = videoSlots[slotKey]
        if (resolvedKey == null) {
            if (existing != null) {
                videoSlots.remove(slotKey)?.releaseAsync()
            }
            return
        }
        if (existing != null && existing.isAlive() && existing.sourceKey == resolvedKey) {
            existing.timelineLayerId = l.id
            existing.oesSlot.lastUsedSeq = seq
            existing.requestTarget(l.timeMs, l.isPlaying, l.reversed)
            if (existing.oesSlot.hasFrame) {
                sceneContentDirty.set(true)
            }
        } else {
            if (existing != null) {
                videoSlots.remove(slotKey)?.releaseAsync()
            }
            val freeOes = acquireOesSlot(slotKey, seq, protectedKeys) ?: return
            val slot = VideoDecoderSlot(
                slotKey = slotKey,
                mediaId = l.mediaId,
                fileName = l.fileName,
                sourceKey = resolvedKey,
                oesSlot = freeOes,
                timelineLayerId = l.id,
                useHardwareGpu = allowHardware,
                isPrewarm = false,
                allowBoostHints = allowBoostHints,
                preferProxy = preferProxyOverride
            )
            freeOes.ownerSlot = slot
            videoSlots[slotKey] = slot
            slot.start(l.timeMs, l.isPlaying, l.reversed)
        }
    }

    private fun createOesSlotOnGlThread(): OesSlot? {
        val h = renderHandler ?: return null
        if (eglDisplay === EGL14.EGL_NO_DISPLAY || eglContext === EGL14.EGL_NO_CONTEXT || eglSurface === EGL14.EGL_NO_SURFACE) {
            return null
        }
        if (EGL14.eglGetCurrentContext() != eglContext || EGL14.eglGetCurrentSurface(EGL14.EGL_DRAW) != eglSurface) {
            if (!EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)) return null
        }
        val ids = IntArray(1)
        GLES20.glGenTextures(1, ids, 0)
        val texId = ids[0]
        if (texId == 0) return null
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texId)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        val st = SurfaceTexture(texId)
        val slot = OesSlot(oesSlotSeqCounter.incrementAndGet().toInt(), texId, st, Surface(st))
        st.setOnFrameAvailableListener({
            slot.frameAvailableCount++
            slot.framePendingUpdate.set(true)
            requestRenderOnGlThread()
        }, h)
        oesPool.add(slot)
        return slot
    }

    private fun acquireOesSlot(slotKey: String, seq: Long, protectedKeys: Set<String> = emptySet()): OesSlot? {
        val unused = oesPool.firstOrNull {
            NativePlaybackHelpers.canClaimOesSlot(it.boundMediaId, it.inUseByDecoder, it.ownerSlot != null)
        }
        if (unused != null) {
            unused.resetForAcquire(slotKey, seq)
            return unused
        }
        if (oesPool.size < oesPoolSize) {
            val created = createOesSlotOnGlThread()
            if (created != null) {
                created.resetForAcquire(slotKey, seq)
                return created
            }
        }
        // Only evict OES slots NOT protected by active/needed layers in the current scene pass
        val oldestEvictable = oesPool
            .filter { it.boundMediaId != null && !protectedKeys.contains(it.boundMediaId) }
            .minByOrNull { it.lastUsedSeq }
        if (oldestEvictable != null) {
            val oldKey = oldestEvictable.boundMediaId
            if (oldKey != null) {
                videoSlots.remove(oldKey)?.releaseAsync()
            }
            val cleanFree = oesPool.firstOrNull {
                NativePlaybackHelpers.canClaimOesSlot(it.boundMediaId, it.inUseByDecoder, it.ownerSlot != null)
            }
            if (cleanFree != null) {
                cleanFree.resetForAcquire(slotKey, seq)
                return cleanFree
            }
        }
        // If an evicted slot's dying MediaCodec is still detaching, allocate an emergency clean SurfaceTexture
        // so the new video decoder never configures onto a still-connected Surface.
        if (oesPool.size < oesPoolSize + 4) {
            val emergency = createOesSlotOnGlThread()
            if (emergency != null) {
                emergency.resetForAcquire(slotKey, seq)
                return emergency
            }
        }
        return null
    }

    private fun ensureImageLoaded(mediaId: String, fileName: String) {
        val prevKey = imageSourceKeys[mediaId]
        val hasCached = imageCache.get(mediaId) != null || imageTextures.containsKey(mediaId)
        val entry = MediaStorageHelper.findSourceEntry(mediaId, fileName)
        val expectedKeyPrefix = if (entry != null) "${entry.mediaId}_${(entry.sourceUri.ifBlank { entry.sourcePath }).hashCode()}" else File(fileName).name
        if (hasCached && prevKey != null && (entry == null || prevKey.startsWith(mediaId + "_") || prevKey == expectedKeyPrefix)) {
            // Double-check if source disappeared when external
            if (entry == null) return
        }
        if (hasCached && entry != null && prevKey == "${entry.mediaId}_${(if (entry.sourceUri.isNotBlank()) entry.sourceUri else entry.sourcePath).hashCode()}") {
            return
        }
        if (hasCached && entry == null) return
        if (isReleased.get()) return
        if (!loadingImages.add(mediaId)) return
        imageDecodeQueue.submit(
            key = "img:$mediaId",
            work = {
                var raw: Bitmap? = null
                var finalBmp: Bitmap? = null
                try {
                    if (isReleased.get()) return@submit
                    MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId)?.use { handle ->
                        if (isReleased.get()) return@use
                        imageSourceKeys[mediaId] = handle.key
                        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        handle.decodeBitmap(bounds)
                        val maxSide = imageMaxSideForQuality()
                        var sample = 1
                        while (bounds.outWidth / sample > maxSide || bounds.outHeight / sample > maxSide) {
                            sample *= 2
                        }
                        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                        raw = handle.decodeBitmap(opts)
                        val decodedRaw = raw
                        if (decodedRaw != null) {
                            if (isReleased.get()) {
                                safeRecycleBitmap(decodedRaw)
                                raw = null
                                return@use
                            }
                            val rot = handle.readExifRotation()
                            finalBmp = if (rot != 0f) {
                                val m = Matrix().apply { postRotate(rot) }
                                Bitmap.createBitmap(decodedRaw, 0, 0, decodedRaw.width, decodedRaw.height, m, true).also { rotated ->
                                    if (rotated !== decodedRaw) {
                                        safeRecycleBitmap(decodedRaw)
                                    }
                                    raw = null
                                }
                            } else {
                                raw = null
                                decodedRaw
                            }
                            val readyBmp = finalBmp!!
                            if (isReleased.get()) {
                                safeRecycleBitmap(readyBmp)
                                finalBmp = null
                                return@use
                            }
                            imageTextures.remove(mediaId)?.let { entryTex ->
                                if (entryTex.texId != 0) pendingDeleteTexIds.offer(entryTex.texId)
                            }
                            imageCache.put(mediaId, readyBmp)
                            // Ownership transferred to imageCache
                            finalBmp = null
                            lastRenderedSceneJson = null
                            sceneContentDirty.set(true)
                            requestRenderOnGlThread()
                        }
                    } ?: run {
                        imageSourceKeys.remove(mediaId)
                        imageCache.remove(mediaId)
                        imageTextures.remove(mediaId)?.let { entryTex ->
                            if (entryTex.texId != 0) pendingDeleteTexIds.offer(entryTex.texId)
                        }
                    }
                } catch (_: Exception) {
                } catch (_: OutOfMemoryError) {
                } finally {
                    if (finalBmp != null && finalBmp !== raw) {
                        safeRecycleBitmap(finalBmp)
                    }
                    safeRecycleBitmap(raw)
                    loadingImages.remove(mediaId)
                }
            },
            onCancel = {
                loadingImages.remove(mediaId)
            }
        )
    }

    override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
        pendingSurfaceTexture = surface
        surfaceW = max(2, width)
        surfaceH = max(2, height)
        lastRenderedSceneJson = null
        surfaceReady = true
        startGlThread(surface)
    }

    override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
        surfaceW = max(2, width)
        surfaceH = max(2, height)
        lastRenderedSceneJson = null
        sceneContentDirty.set(true)
        requestRenderOnGlThread()
    }

    override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
        surfaceReady = false
        stopGlThread()
        return true
    }

    override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}

    private fun startGlThread(surface: SurfaceTexture) {
        stopGlThread()
        val thread = HandlerThread("MF-NativeGpuGL").apply { start() }
        renderThread = thread
        val handler = Handler(thread.looper)
        renderHandler = handler
        handler.post {
            glChoreographer = try { Choreographer.getInstance() } catch (_: Exception) { null }
            if (!initEglAndGl(surface)) {
                surfaceReady = false
                releaseEglAndGl()
                return@post
            }
            sceneContentDirty.set(true)
            currentScene?.let { syncDecoderPool(it) }
            drawGlFrame()
        }
    }

    private fun stopGlThread() {
        vsyncScheduled.set(false)
        pendingGlDraw.set(false)
        mainChoreographer?.let { ch ->
            mainUiHandler.post {
                try { ch.removeFrameCallback(vsyncFrameCallback) } catch (_: Exception) {}
            }
        }
        pauseAndReleaseDecoders()
        val handler = renderHandler
        val thread = renderThread
        renderHandler = null
        renderThread = null
        if (handler != null && thread != null) {
            handler.post {
                try { glChoreographer?.removeFrameCallback(vsyncFrameCallback) } catch (_: Exception) {}
                glChoreographer = null
                releaseEglAndGl()
                thread.quitSafely()
            }
            try { thread.join(350) } catch (_: Exception) {}
        }
    }

    private val vsyncFrameCallback: Choreographer.FrameCallback = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            vsyncScheduled.set(false)
            if (!surfaceReady || !engineEnabled) {
                pendingGlDraw.set(false)
                return
            }
            val activeCh = glChoreographer ?: mainChoreographer
            if (currentScene?.isPlaying == true && previewQuality == "low") {
                val nowUptime = SystemClock.uptimeMillis()
                if (nowUptime - lastGlDrawUptimeMs < 32L) {
                    if (pendingGlDraw.get() && activeCh != null && vsyncScheduled.compareAndSet(false, true)) {
                        vsyncScheduledUptimeMs = nowUptime
                        try {
                            activeCh.postFrameCallback(this)
                            return
                        } catch (_: Exception) {
                            vsyncScheduled.set(false)
                        }
                    } else if (activeCh != null) {
                        return
                    }
                }
            }
            if (pendingGlDraw.getAndSet(false)) {
                if (Looper.myLooper() != null && Looper.myLooper() == renderThread?.looper) {
                    drawGlFrame()
                } else {
                    val h = renderHandler ?: return
                    h.removeCallbacks(renderRunnable)
                    h.post(renderRunnable)
                }
            }
        }
    }

    private fun requestRenderOnGlThread() {
        val h = renderHandler ?: return
        val nowUptime = SystemClock.uptimeMillis()
        if (vsyncScheduled.get() && (nowUptime - vsyncScheduledUptimeMs) > 65L) {
            vsyncScheduled.set(false)
        }
        val glCh = glChoreographer
        if (glCh != null && surfaceReady && engineEnabled) {
            pendingGlDraw.set(true)
            if (vsyncScheduled.compareAndSet(false, true)) {
                vsyncScheduledUptimeMs = nowUptime
                if (Looper.myLooper() == renderThread?.looper) {
                    try {
                        glCh.postFrameCallback(vsyncFrameCallback)
                        return
                    } catch (_: Exception) {
                        vsyncScheduled.set(false)
                    }
                } else {
                    h.post {
                        if (surfaceReady && engineEnabled && vsyncScheduled.get()) {
                            try {
                                glCh.postFrameCallback(vsyncFrameCallback)
                            } catch (_: Exception) {
                                vsyncScheduled.set(false)
                                if (pendingGlDraw.getAndSet(false)) drawGlFrame()
                            }
                        } else {
                            vsyncScheduled.set(false)
                            if (surfaceReady && engineEnabled && pendingGlDraw.getAndSet(false)) {
                                drawGlFrame()
                            }
                        }
                    }
                    return
                }
            } else {
                return
            }
        }
        val ch = mainChoreographer
        if (ch != null && surfaceReady && engineEnabled) {
            pendingGlDraw.set(true)
            if (vsyncScheduled.compareAndSet(false, true)) {
                vsyncScheduledUptimeMs = nowUptime
                try {
                    ch.postFrameCallback(vsyncFrameCallback)
                    return
                } catch (_: Exception) {
                    vsyncScheduled.set(false)
                }
            } else {
                return
            }
        }
        vsyncScheduled.set(false)
        pendingGlDraw.set(false)
        h.removeCallbacks(renderRunnable)
        h.post(renderRunnable)
    }

    private val sceneSyncRunnable = Runnable {
        if (!engineEnabled) return@Runnable
        currentScene?.let { syncDecoderPool(it) }
        sceneContentDirty.set(true)
        if (surfaceReady) {
            if (currentScene?.isPlaying == true && (glChoreographer != null || mainChoreographer != null) && lastFrameEndNs > 0L) {
                requestRenderOnGlThread()
            } else {
                pendingGlDraw.set(false)
                drawGlFrame()
            }
        }
    }

    private val renderRunnable = Runnable {
        if (surfaceReady && engineEnabled) {
            drawGlFrame()
        }
    }

    private fun initEglAndGl(surface: SurfaceTexture): Boolean {
        val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        if (display === EGL14.EGL_NO_DISPLAY) return false
        val version = IntArray(2)
        if (!EGL14.eglInitialize(display, version, 0, version, 1)) {
            EGL14.eglGetError()
            return false
        }
        eglDisplay = display

        val attribListWithDepth = intArrayOf(
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
            EGL14.EGL_RED_SIZE, 8,
            EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_DEPTH_SIZE, 16,
            EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
            EGL14.EGL_NONE
        )
        val attribListFallback = intArrayOf(
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
            EGL14.EGL_RED_SIZE, 8,
            EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
            EGL14.EGL_NONE
        )
        val configs = arrayOfNulls<EGLConfig>(1)
        val numConfigs = IntArray(1)
        val pickedDepth = EGL14.eglChooseConfig(display, attribListWithDepth, 0, configs, 0, 1, numConfigs, 0) &&
            numConfigs[0] > 0 && configs[0] != null
        if (!pickedDepth) {
            if (!EGL14.eglChooseConfig(display, attribListFallback, 0, configs, 0, 1, numConfigs, 0) ||
                numConfigs[0] <= 0 || configs[0] == null
            ) {
                EGL14.eglGetError()
                return false
            }
        }
        val config = configs[0]!!

        val ctxAttribs = intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE)
        val ctx = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, ctxAttribs, 0)
        if (ctx === EGL14.EGL_NO_CONTEXT) {
            EGL14.eglGetError()
            return false
        }
        eglContext = ctx

        val surf = EGL14.eglCreateWindowSurface(display, config, surface, intArrayOf(EGL14.EGL_NONE), 0)
        if (surf === EGL14.EGL_NO_SURFACE) {
            EGL14.eglGetError()
            return false
        }
        eglSurface = surf

        if (!EGL14.eglMakeCurrent(display, surf, surf, ctx)) {
            EGL14.eglGetError()
            return false
        }
        EGL14.eglGetError()

        try {
            glRendererName = GLES20.glGetString(GLES20.GL_RENDERER) ?: ""
            glVersionString = GLES20.glGetString(GLES20.GL_VERSION) ?: ""
        } catch (_: Exception) {}

        val quadVerts = floatArrayOf(
            -0.5f, -0.5f, 0f, 1f,
             0.5f, -0.5f, 1f, 1f,
            -0.5f,  0.5f, 0f, 0f,
             0.5f,  0.5f, 1f, 0f
        )
        quadVertexBuf = ByteBuffer.allocateDirect(quadVerts.size * 4)
            .order(ByteOrder.nativeOrder())
            .asFloatBuffer()
            .put(quadVerts)
            .apply { position(0) }

        // Build 12x8 subdivided triangle strip mesh buffer for mesh-warp distortion stability
        val cols = 12
        val rows = 8
        val meshCoords = ArrayList<Float>((rows * (cols + 1) * 2 + rows * 2) * 4)
        for (r in 0 until rows) {
            val y0 = -0.5f + r.toFloat() / rows
            val y1 = -0.5f + (r + 1).toFloat() / rows
            val v0 = 1f - r.toFloat() / rows
            val v1 = 1f - (r + 1).toFloat() / rows
            if (r > 0) {
                meshCoords.add(-0.5f); meshCoords.add(y0); meshCoords.add(0f); meshCoords.add(v0)
            }
            for (c in 0..cols) {
                val x = -0.5f + c.toFloat() / cols
                val u = c.toFloat() / cols
                meshCoords.add(x); meshCoords.add(y0); meshCoords.add(u); meshCoords.add(v0)
                meshCoords.add(x); meshCoords.add(y1); meshCoords.add(u); meshCoords.add(v1)
            }
            if (r < rows - 1) {
                meshCoords.add(0.5f); meshCoords.add(y1); meshCoords.add(1f); meshCoords.add(v1)
            }
        }
        meshVertexCount = meshCoords.size / 4
        val meshArr = FloatArray(meshCoords.size) { meshCoords[it] }
        meshVertexBuf = ByteBuffer.allocateDirect(meshArr.size * 4)
            .order(ByteOrder.nativeOrder())
            .asFloatBuffer()
            .put(meshArr)
            .apply { position(0) }

        oesProgram = 0
        tex2dProgram = 0
        oesUniforms = null
        tex2dUniforms = null
        oesFastProgram = 0
        tex2dFastProgram = 0
        oesFastUniforms = null
        tex2dFastUniforms = null
        dummy2dTexId = createDummy2dTextureOnGlThread()
        return true
    }

    private fun createDummy2dTextureOnGlThread(): Int {
        val ids = IntArray(1)
        GLES20.glGenTextures(1, ids, 0)
        val id = ids[0]
        if (id == 0) return 0
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, id)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_NEAREST)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_NEAREST)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        val px = ByteBuffer.allocateDirect(4).order(ByteOrder.nativeOrder()).apply {
            put(0); put(0); put(0); put(0); position(0)
        }
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, 1, 1, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, px)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, 0)
        return id
    }

    private fun bindInitialFullProgramSamplerUnits(prog: Int, u: ProgramUniforms) {
        GLES20.glUseProgram(prog)
        if (u.uTex >= 0) GLES20.glUniform1i(u.uTex, 0)
        if (u.uLutTex >= 0) GLES20.glUniform1i(u.uLutTex, 1)
        if (u.uAiMaskTex >= 0) GLES20.glUniform1i(u.uAiMaskTex, 2)
    }

    private fun ensureOesProgram(): Boolean {
        if (oesProgram != 0 && oesUniforms != null) return true
        val prog = buildShaderProgram(isOes = true)
        if (prog == 0) return false
        val u = ProgramUniforms(prog)
        bindInitialFullProgramSamplerUnits(prog, u)
        oesProgram = prog
        oesUniforms = u
        return true
    }

    private fun ensureTex2dProgram(): Boolean {
        if (tex2dProgram != 0 && tex2dUniforms != null) return true
        val prog = buildShaderProgram(isOes = false)
        if (prog == 0) return false
        val u = ProgramUniforms(prog)
        bindInitialFullProgramSamplerUnits(prog, u)
        tex2dProgram = prog
        tex2dUniforms = u
        return true
    }

    private fun ensureOesFastProgram(): Boolean {
        if (oesFastProgram != 0 && oesFastUniforms != null) return true
        val prog = buildFastShaderProgram(isOes = true)
        if (prog == 0) return false
        oesFastProgram = prog
        oesFastUniforms = FastProgramUniforms(prog)
        return true
    }

    private fun ensureTex2dFastProgram(): Boolean {
        if (tex2dFastProgram != 0 && tex2dFastUniforms != null) return true
        val prog = buildFastShaderProgram(isOes = false)
        if (prog == 0) return false
        tex2dFastProgram = prog
        tex2dFastUniforms = FastProgramUniforms(prog)
        return true
    }

    private fun releaseOffscreenTargets() {
        val fbos = intArrayOf(fxFboA, fxFboB, sceneFboA, sceneFboB, sampleFbo).filter { it != 0 }.toIntArray()
        if (fbos.isNotEmpty()) {
            try { GLES20.glDeleteFramebuffers(fbos.size, fbos, 0) } catch (_: Exception) {}
        }
        val texs = intArrayOf(fxTexA, fxTexB, sceneTexA, sceneTexB, sampleTex).filter { it != 0 }.toIntArray()
        if (texs.isNotEmpty()) {
            try { GLES20.glDeleteTextures(texs.size, texs, 0) } catch (_: Exception) {}
        }
        val rbos = intArrayOf(sceneRboA, sceneRboB).filter { it != 0 }.toIntArray()
        if (rbos.isNotEmpty()) {
            try { GLES20.glDeleteRenderbuffers(rbos.size, rbos, 0) } catch (_: Exception) {}
        }
        fxFboA = 0; fxFboB = 0; fxTexA = 0; fxTexB = 0; fxW = 0; fxH = 0
        sceneFboA = 0; sceneFboB = 0; sceneTexA = 0; sceneTexB = 0; sceneRboA = 0; sceneRboB = 0; sceneFboW = 0; sceneFboH = 0
        sampleFbo = 0; sampleTex = 0
    }

    private fun releaseEglAndGl() {
        for (slot in oesPool) {
            try { GLES20.glDeleteTextures(1, intArrayOf(slot.texId), 0) } catch (_: Exception) {}
            slot.release()
        }
        oesPool.clear()
        for (entry in imageTextures.values) {
            try { GLES20.glDeleteTextures(1, intArrayOf(entry.texId), 0) } catch (_: Exception) {}
        }
        imageTextures.clear()
        textureEpoch++
        for (entry in uploadedTextures.values) {
            if (entry.texId != 0) {
                try { GLES20.glDeleteTextures(1, intArrayOf(entry.texId), 0) } catch (_: Exception) {}
                entry.texId = 0
            }
            if (entry.pendingBmp == null) {
                entry.token = ""
                entry.dirty = false
            }
        }
        for (entry in lutTextures.values) {
            if (entry.texId != 0) {
                try { GLES20.glDeleteTextures(1, intArrayOf(entry.texId), 0) } catch (_: Exception) {}
                entry.texId = 0
            }
        }
        for (entry in aiMaskTextures.values) {
            if (entry.texId != 0) {
                try { GLES20.glDeleteTextures(1, intArrayOf(entry.texId), 0) } catch (_: Exception) {}
                entry.texId = 0
            }
        }
        aiMaskTextures.clear()
        for (entry in videoFallbackTextures.values) {
            if (entry.texId != 0) {
                try { GLES20.glDeleteTextures(1, intArrayOf(entry.texId), 0) } catch (_: Exception) {}
                entry.texId = 0
            }
            var pb: Bitmap? = null
            synchronized(entry) {
                entry.dirty = false
                pb = entry.pendingBmp
                entry.pendingBmp = null
            }
            safeRecycleBitmap(pb)
        }
        videoFallbackTextures.clear()
        drainPendingTextureDeletes()
        releaseOffscreenTargets()

        if (oesProgram != 0) { try { GLES20.glDeleteProgram(oesProgram) } catch (_: Exception) {}; oesProgram = 0 }
        if (tex2dProgram != 0) { try { GLES20.glDeleteProgram(tex2dProgram) } catch (_: Exception) {}; tex2dProgram = 0 }
        if (oesFastProgram != 0) { try { GLES20.glDeleteProgram(oesFastProgram) } catch (_: Exception) {}; oesFastProgram = 0 }
        if (tex2dFastProgram != 0) { try { GLES20.glDeleteProgram(tex2dFastProgram) } catch (_: Exception) {}; tex2dFastProgram = 0 }
        if (dummy2dTexId != 0) { try { GLES20.glDeleteTextures(1, intArrayOf(dummy2dTexId), 0) } catch (_: Exception) {}; dummy2dTexId = 0 }
        oesUniforms = null; tex2dUniforms = null
        oesFastUniforms = null; tex2dFastUniforms = null

        if (eglDisplay !== EGL14.EGL_NO_DISPLAY) {
            EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
            if (eglSurface !== EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(eglDisplay, eglSurface)
            if (eglContext !== EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(eglDisplay, eglContext)
            EGL14.eglReleaseThread()
            EGL14.eglTerminate(eglDisplay)
        }
        eglDisplay = EGL14.EGL_NO_DISPLAY
        eglContext = EGL14.EGL_NO_CONTEXT
        eglSurface = EGL14.EGL_NO_SURFACE
    }

    private fun buildShaderProgram(isOes: Boolean): Int {
        val vs = """
            attribute vec2 aPos;
            attribute vec2 aUv;
            uniform mat4 uMvp;
            uniform vec4 uUvRect;
            varying vec2 vLayerUv;
            void main() {
                gl_Position = uMvp * vec4(aPos, 0.0, 1.0);
                vLayerUv = vec2(aPos.x + 0.5, 0.5 - aPos.y) * uUvRect.zw + uUvRect.xy;
            }
        """.trimIndent()
        val extHeader = if (isOes) "#extension GL_OES_EGL_image_external : require\n" else ""
        val samplerType = if (isOes) "samplerExternalOES" else "sampler2D"
        val sampleCoordExpr = if (isOes) {
            "(uTexMatrix * vec4(p.x, 1.0 - p.y, 0.0, 1.0)).xy"
        } else {
            "(uTexMatrix * vec4(p.x, p.y, 0.0, 1.0)).xy"
        }
        val fs = """
            ${extHeader}precision mediump float;
            varying vec2 vLayerUv;
            uniform $samplerType uTex;
            uniform mat4 uTexMatrix;
            uniform sampler2D uLutTex;
            uniform float uLutOn;
            uniform float uLutSize;
            uniform float uLutIntensity;
            uniform sampler2D uAiMaskTex;
            uniform float uAiMaskOn;
            uniform float uAiMaskFeather;
            uniform float uAiMaskThreshold;
            uniform float uAiMaskInvert;
            uniform float uAlpha;
            uniform float uPremul;
            uniform float uDepthDiscard;
            uniform float uColorAdjOn;
            uniform float uBright;
            uniform float uContrast;
            uniform float uSat;
            uniform float uTemp;
            uniform float uTint;
            uniform float uExposure;
            uniform float uHighlights;
            uniform float uShadows;
            uniform float uFade;
            uniform float uSharpen;
            uniform float uSuperRes;
            uniform float uBlur;
            uniform float uVignette;
            uniform float uGrain;
            uniform vec2 uTexel;
            uniform float uChromaOn;
            uniform vec3 uChromaKey;
            uniform float uChromaSim;
            uniform float uChromaInt;
            uniform float uChromaSmooth;
            uniform float uChromaSpill;
            uniform float uOutlineW;
            uniform vec3 uOutlineCol;
            uniform float uMaskType;
            uniform vec4 uMaskRect;
            uniform float uMaskRot;
            uniform float uMaskFeather;
            uniform float uMaskInvert;
            uniform vec4 uCropRect;
            uniform vec4 uStab;
            uniform vec2 uStabWarp;
            uniform float uStabMeshOn;
            uniform float uStabMesh[8];
            uniform vec3 uVfx;
            uniform vec2 uWipe;
            uniform float uHslOn;
            uniform vec3 uHsl[8];
            uniform vec4 uColorTint;
            uniform float uBgGradOn;
            uniform vec4 uBgGrad0;
            uniform vec4 uBgGrad1;

            float evalMeshOffset(float ny) {
                float pos = clamp(ny, 0.0, 1.0) * 7.0;
                float v = 0.0;
                v += uStabMesh[0] * max(0.0, 1.0 - abs(pos - 0.0));
                v += uStabMesh[1] * max(0.0, 1.0 - abs(pos - 1.0));
                v += uStabMesh[2] * max(0.0, 1.0 - abs(pos - 2.0));
                v += uStabMesh[3] * max(0.0, 1.0 - abs(pos - 3.0));
                v += uStabMesh[4] * max(0.0, 1.0 - abs(pos - 4.0));
                v += uStabMesh[5] * max(0.0, 1.0 - abs(pos - 5.0));
                v += uStabMesh[6] * max(0.0, 1.0 - abs(pos - 6.0));
                v += uStabMesh[7] * max(0.0, 1.0 - abs(pos - 7.0));
                return v;
            }

            vec3 sampleLut3D(vec3 col) {
                float sz = max(2.0, uLutSize);
                float slice = clamp(col.b, 0.0, 1.0) * (sz - 1.0);
                float s0 = floor(slice);
                float s1 = min(sz - 1.0, s0 + 1.0);
                float fb = slice - s0;
                float halfTexelU = 0.5 / (sz * sz);
                float halfTexelV = 0.5 / sz;
                float spanU = (sz - 1.0) / (sz * sz);
                float spanV = (sz - 1.0) / sz;
                float rOff = clamp(col.r, 0.0, 1.0) * spanU;
                float vCoord = halfTexelV + clamp(col.g, 0.0, 1.0) * spanV;
                vec2 uv0 = vec2(s0 / sz + halfTexelU + rOff, vCoord);
                vec2 uv1 = vec2(s1 / sz + halfTexelU + rOff, vCoord);
                vec3 c0 = texture2D(uLutTex, uv0).rgb;
                vec3 c1 = texture2D(uLutTex, uv1).rgb;
                return mix(c0, c1, fb);
            }

            vec4 sampleTex(vec2 p) {
                vec2 cp = clamp(p, 0.0, 1.0);
                vec2 sp = $sampleCoordExpr;
                return texture2D(uTex, clamp(sp, 0.0, 1.0));
            }

            float hash12(vec2 p) {
                vec3 p3 = fract(vec3(p.xyx) * 0.1031);
                p3 += dot(p3, p3.yzx + 33.33);
                return fract((p3.x + p3.y) * p3.z);
            }

            vec3 rgb2hsl(vec3 c) {
                float cmax = max(c.r, max(c.g, c.b));
                float cmin = min(c.r, min(c.g, c.b));
                float delta = cmax - cmin;
                float l = 0.5 * (cmax + cmin);
                float s = 0.0;
                if (delta > 0.0001) {
                    s = delta / (1.0 - abs(2.0 * l - 1.0) + 0.0001);
                }
                float h = 0.0;
                if (delta > 0.0001) {
                    if (cmax == c.r) h = mod((c.g - c.b) / delta, 6.0);
                    else if (cmax == c.g) h = (c.b - c.r) / delta + 2.0;
                    else h = (c.r - c.g) / delta + 4.0;
                    h /= 6.0;
                    if (h < 0.0) h += 1.0;
                }
                return vec3(h, clamp(s, 0.0, 1.0), clamp(l, 0.0, 1.0));
            }

            float hue2rgb(float p, float q, float t) {
                if (t < 0.0) t += 1.0;
                if (t > 1.0) t -= 1.0;
                if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
                if (t < 0.5) return q;
                if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
                return p;
            }

            vec3 hsl2rgb(vec3 hsl) {
                if (hsl.y <= 0.0001) return vec3(hsl.z);
                float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
                float p = 2.0 * hsl.z - q;
                return vec3(
                    hue2rgb(p, q, hsl.x + 1.0 / 3.0),
                    hue2rgb(p, q, hsl.x),
                    hue2rgb(p, q, hsl.x - 1.0 / 3.0)
                );
            }

            float hueDist(float h, float center) {
                float d = abs(h - center);
                return min(d, 1.0 - d);
            }

            float evalChromaAlpha(vec4 col) {
                if (uChromaOn < 0.5) return col.a;
                float y = 0.299 * col.r + 0.587 * col.g + 0.114 * col.b;
                float cb = -0.168736 * col.r - 0.331264 * col.g + 0.5 * col.b;
                float cr = 0.5 * col.r - 0.418688 * col.g - 0.081312 * col.b;
                float ky = 0.299 * uChromaKey.r + 0.587 * uChromaKey.g + 0.114 * uChromaKey.b;
                float kcb = -0.168736 * uChromaKey.r - 0.331264 * uChromaKey.g + 0.5 * uChromaKey.b;
                float kcr = 0.5 * uChromaKey.r - 0.418688 * uChromaKey.g - 0.081312 * uChromaKey.b;
                float dist = length(vec2(cb - kcb, cr - kcr)) + 0.15 * abs(y - ky);
                float rawMatte = smoothstep(uChromaSim, uChromaSim + max(0.005, uChromaSmooth), dist);
                return col.a * mix(1.0, rawMatte, clamp(uChromaInt, 0.0, 1.0));
            }

            void main() {
                if (uBgGradOn > 0.5) {
                    float t = clamp((vLayerUv.x * 256.0 + vLayerUv.y * 16384.0) / 16640.0, 0.0, 1.0);
                    gl_FragColor = vec4(mix(uBgGrad0.rgb, uBgGrad1.rgb, t), 1.0);
                    return;
                }

                if (vLayerUv.x < uCropRect.x || vLayerUv.x > 1.0 - uCropRect.z ||
                    vLayerUv.y < uCropRect.y || vLayerUv.y > 1.0 - uCropRect.w) {
                    discard;
                }

                vec2 uv = vLayerUv;
                if (uStab.w > 1.0005 || abs(uStab.x) > 0.0001 || abs(uStab.y) > 0.0001 || abs(uStab.z) > 0.0001 || abs(uStabWarp.x) > 0.0001 || uStabMeshOn > 0.5) {
                    float stabAsp = uTexel.y / max(1e-6, uTexel.x);
                    float cs = cos(uStab.z);
                    float sn = sin(uStab.z);
                    vec2 p = (uv - 0.5) / max(1.0, uStab.w);
                    p.x -= p.y * uStabWarp.x;
                    if (uStabMeshOn > 0.5) {
                        p.x -= evalMeshOffset(uv.y);
                    }
                    p.x *= stabAsp;
                    vec2 rp = vec2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs);
                    rp.x /= max(0.1, stabAsp);
                    uv = clamp(rp - uStab.xy + 0.5, 0.0, 1.0);
                }

                float vfxType = uVfx.x;
                float vfxInt = uVfx.y;
                float vfxTime = uVfx.z;

                if (vfxType > 3.5 && vfxType < 4.5 && vfxInt > 0.01) {
                    float zoomComp = 1.0 - 0.06 * vfxInt;
                    vec2 shakeOff = vec2(sin(vfxTime * 29.0) * 0.022, cos(vfxTime * 37.0) * 0.022) * vfxInt;
                    uv = (uv - 0.5) * zoomComp + 0.5 + shakeOff;
                }
                if (vfxType > 0.5 && vfxType < 1.5 && vfxInt > 0.01) {
                    float band = floor(uv.y * 20.0);
                    float trigger = step(0.68, hash12(vec2(band, floor(vfxTime * 14.0))));
                    float shift = (hash12(vec2(band + 7.0, floor(vfxTime * 18.0))) - 0.5) * 0.14 * vfxInt * trigger;
                    uv.x = clamp(uv.x + shift, 0.0, 1.0);
                }
                if (vfxType > 2.5 && vfxType < 3.5 && vfxInt > 0.01) {
                    float wob = sin(uv.y * 18.0 + vfxTime * 9.0) * 0.008 * vfxInt;
                    uv.x = clamp(uv.x + wob, 0.0, 1.0);
                }
                if (vfxType > 8.5 && vfxType < 9.5 && vfxInt > 0.01) {
                    float cells = mix(140.0, 18.0, vfxInt);
                    uv = (floor(uv * cells) + 0.5) / cells;
                }
                if (vfxType > 9.5 && vfxType < 10.5 && vfxInt > 0.01) {
                    vec2 scaled = uv * 2.0;
                    vec2 tile = floor(scaled);
                    vec2 fuv = fract(scaled);
                    if (mod(tile.x, 2.0) > 0.5) fuv.x = 1.0 - fuv.x;
                    if (mod(tile.y, 2.0) > 0.5) fuv.y = 1.0 - fuv.y;
                    uv = mix(uv, fuv, clamp(vfxInt * 1.4, 0.0, 1.0));
                }
                if (vfxType > 11.5 && vfxType < 12.5 && vfxInt > 0.01) {
                    vec2 d = uv - 0.5;
                    float r = length(d);
                    float bind = 0.707;
                    float power = mix(0.0, 1.6, vfxInt);
                    if (r > 0.001) {
                        uv = 0.5 + normalize(d) * tan(r * power) * bind / max(0.01, tan(bind * power));
                    }
                }
                if (vfxType > 13.5 && vfxType < 14.5 && vfxInt > 0.01) {
                    vec2 dc = uv - 0.5;
                    float d2 = dot(dc, dc);
                    uv = uv + dc * (d2 * 0.35 * vfxInt);
                }

                vec4 c = sampleTex(uv);

                if (vfxType > 12.5 && vfxType < 13.5 && vfxInt > 0.01) {
                    vec2 dir = (0.5 - uv) * 0.035 * vfxInt;
                    vec4 zb = c * 0.28;
                    zb += sampleTex(uv + dir * 0.5) * 0.22;
                    zb += sampleTex(uv + dir * 1.0) * 0.20;
                    zb += sampleTex(uv + dir * 1.6) * 0.16;
                    zb += sampleTex(uv + dir * 2.2) * 0.14;
                    c = zb;
                }
                if ((vfxType > 0.5 && vfxType < 2.5) && vfxInt > 0.01) {
                    float rgbOff = (vfxType < 1.5 ? 0.014 : 0.022) * vfxInt;
                    c.r = sampleTex(uv + vec2(rgbOff, 0.0)).r;
                    c.b = sampleTex(uv - vec2(rgbOff, 0.0)).b;
                }

                if (uBlur > 0.01) {
                    vec2 off = uTexel * uBlur;
                    vec4 acc = c * 0.25;
                    acc += sampleTex(uv + vec2(off.x, 0.0)) * 0.125;
                    acc += sampleTex(uv - vec2(off.x, 0.0)) * 0.125;
                    acc += sampleTex(uv + vec2(0.0, off.y)) * 0.125;
                    acc += sampleTex(uv - vec2(0.0, off.y)) * 0.125;
                    acc += sampleTex(uv + vec2(off.x, off.y)) * 0.0625;
                    acc += sampleTex(uv + vec2(-off.x, off.y)) * 0.0625;
                    acc += sampleTex(uv + vec2(off.x, -off.y)) * 0.0625;
                    acc += sampleTex(uv + vec2(-off.x, -off.y)) * 0.0625;
                    c = acc;
                }
                if (uSharpen > 0.01) {
                    vec3 n0 = sampleTex(uv + vec2(uTexel.x, 0.0)).rgb;
                    vec3 n1 = sampleTex(uv - vec2(uTexel.x, 0.0)).rgb;
                    vec3 n2 = sampleTex(uv + vec2(0.0, uTexel.y)).rgb;
                    vec3 n3 = sampleTex(uv - vec2(0.0, uTexel.y)).rgb;
                    c.rgb = clamp(c.rgb * (1.0 + 2.4 * uSharpen) - (n0 + n1 + n2 + n3) * (0.6 * uSharpen), 0.0, 1.0);
                }
                if (uSuperRes > 0.01) {
                    vec3 a = sampleTex(uv - vec2(uTexel.x, 0.0)).rgb;
                    vec3 b = sampleTex(uv + vec2(uTexel.x, 0.0)).rgb;
                    vec3 d = sampleTex(uv - vec2(0.0, uTexel.y)).rgb;
                    vec3 e = sampleTex(uv + vec2(0.0, uTexel.y)).rgb;
                    vec3 minN = min(min(a, b), min(d, e));
                    vec3 maxN = max(max(a, b), max(d, e));
                    vec3 mn = min(minN, c.rgb);
                    vec3 mx = max(maxN, c.rgb);
                    vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.02)), 0.0, 1.0);
                    vec3 w = sqrt(amp) * (-0.165 * uSuperRes);
                    c.rgb = clamp((c.rgb + (a + b + d + e) * w) / (1.0 + 4.0 * w), 0.0, 1.0);
                }
                if (vfxType > 7.5 && vfxType < 8.5 && vfxInt > 0.01) {
                    vec2 boff = uTexel * (4.0 + 6.0 * vfxInt);
                    vec3 bloom = (
                        sampleTex(uv + vec2(boff.x, 0.0)).rgb +
                        sampleTex(uv - vec2(boff.x, 0.0)).rgb +
                        sampleTex(uv + vec2(0.0, boff.y)).rgb +
                        sampleTex(uv - vec2(0.0, boff.y)).rgb
                    ) * 0.25;
                    c.rgb = mix(c.rgb, max(c.rgb, bloom * 1.18), 0.55 * vfxInt);
                }
                if (vfxType > 10.5 && vfxType < 11.5 && vfxInt > 0.01) {
                    vec2 eo = uTexel * 2.0;
                    float lL = dot(sampleTex(uv - vec2(eo.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
                    float lR = dot(sampleTex(uv + vec2(eo.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
                    float lU = dot(sampleTex(uv - vec2(0.0, eo.y)).rgb, vec3(0.299, 0.587, 0.114));
                    float lD = dot(sampleTex(uv + vec2(0.0, eo.y)).rgb, vec3(0.299, 0.587, 0.114));
                    float edge = clamp(length(vec2(lR - lL, lD - lU)) * 3.8, 0.0, 1.0);
                    vec3 neon = mix(vec3(0.0, 0.9, 1.0), vec3(1.0, 0.25, 0.55), sin(vfxTime * 3.0 + uv.x * 4.0) * 0.5 + 0.5) * edge;
                    c.rgb = mix(c.rgb, max(c.rgb * 0.35, neon), vfxInt);
                }

                if (uChromaOn > 0.5) {
                    float centerM = evalChromaAlpha(c);
                    if (uChromaSmooth > 0.04 && uChromaInt > 0.01) {
                        vec2 eOff = uTexel * (0.75 + uChromaSmooth * 4.5);
                        float nb = (
                            evalChromaAlpha(sampleTex(uv + vec2(eOff.x, 0.0))) +
                            evalChromaAlpha(sampleTex(uv - vec2(eOff.x, 0.0))) +
                            evalChromaAlpha(sampleTex(uv + vec2(0.0, eOff.y))) +
                            evalChromaAlpha(sampleTex(uv - vec2(0.0, eOff.y)))
                        ) * 0.25;
                        float edgeBand = 1.0 - abs(centerM * 2.0 - 1.0);
                        float edgeWeight = clamp(edgeBand * (0.45 + smoothstep(0.04, 0.45, uChromaSmooth) * 0.55), 0.0, 0.85);
                        centerM = mix(centerM, min(centerM, nb * 0.65 + centerM * 0.35), edgeWeight);
                    }
                    c.a = centerM;
                    if (uChromaSpill > 0.005 && uChromaInt > 0.01) {
                        float y = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
                        float cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
                        float cr = 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
                        float kcb = -0.168736 * uChromaKey.r - 0.331264 * uChromaKey.g + 0.5 * uChromaKey.b;
                        float kcr = 0.5 * uChromaKey.r - 0.418688 * uChromaKey.g - 0.081312 * uChromaKey.b;
                        float kMagSq = kcb * kcb + kcr * kcr;
                        if (kMagSq > 0.0002) {
                            float proj = (cb * kcb + cr * kcr) / kMagSq;
                            if (proj > 0.0) {
                                float spillAmt = clamp(uChromaSpill * clamp(1.20 - c.a, 0.22, 1.0) * clamp(uChromaInt, 0.35, 1.0), 0.0, 1.15);
                                float ncb = cb - kcb * proj * spillAmt;
                                float ncr = cr - kcr * proj * spillAmt;
                                c.r = clamp(y + 1.402 * ncr, 0.0, 1.0);
                                c.g = clamp(y - 0.344136 * ncb - 0.714136 * ncr, 0.0, 1.0);
                                c.b = clamp(y + 1.772 * ncb, 0.0, 1.0);
                            }
                        }
                    }
                }

                if (uOutlineW > 0.005) {
                    vec2 oo = uTexel * (uOutlineW * 12.0);
                    float maxA = 0.0;
                    maxA = max(maxA, evalChromaAlpha(sampleTex(uv + vec2(oo.x, 0.0))));
                    maxA = max(maxA, evalChromaAlpha(sampleTex(uv - vec2(oo.x, 0.0))));
                    maxA = max(maxA, evalChromaAlpha(sampleTex(uv + vec2(0.0, oo.y))));
                    maxA = max(maxA, evalChromaAlpha(sampleTex(uv - vec2(0.0, oo.y))));
                    maxA = max(maxA, evalChromaAlpha(sampleTex(uv + vec2(oo.x, oo.y) * 0.7)));
                    maxA = max(maxA, evalChromaAlpha(sampleTex(uv + vec2(-oo.x, oo.y) * 0.7)));
                    maxA = max(maxA, evalChromaAlpha(sampleTex(uv + vec2(oo.x, -oo.y) * 0.7)));
                    maxA = max(maxA, evalChromaAlpha(sampleTex(uv + vec2(-oo.x, -oo.y) * 0.7)));
                    float ring = smoothstep(0.15, 0.75, maxA) * (1.0 - smoothstep(0.2, 0.75, c.a));
                    c.rgb = mix(c.rgb, uOutlineCol, ring);
                    c.a = max(c.a, ring * maxA);
                }

                if (uColorAdjOn > 0.5) {
                    c.rgb *= exp2(uExposure * 1.4);
                    c.r += uTemp * 0.14 + uTint * 0.06;
                    c.g += uTemp * 0.02 - uTint * 0.10;
                    c.b -= uTemp * 0.14 - uTint * 0.06;
                    c.rgb += uBright * 0.45;
                    float lumAdj = dot(c.rgb, vec3(0.299, 0.587, 0.114));
                    float shadowW = pow(max(0.0001, clamp(1.0 - lumAdj, 0.0, 1.0)), 1.6);
                    float highW = pow(max(0.0001, clamp(lumAdj, 0.0, 1.0)), 1.6);
                    c.rgb += uShadows * 0.35 * shadowW + uHighlights * 0.35 * highW;
                    c.rgb = (c.rgb - 0.5) * uContrast + 0.5;
                    float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
                    c.rgb = mix(vec3(lum), c.rgb, uSat);
                    if (uFade > 0.005) {
                        c.rgb = mix(c.rgb, max(c.rgb, vec3(0.16)), uFade);
                    }
                }

                if (uHslOn > 0.5) {
                    vec3 hsl = rgb2hsl(clamp(c.rgb, 0.0, 1.0));
                    if (hsl.y > 0.04) {
                        float w0 = max(0.0, 1.0 - hueDist(hsl.x, 0.0) / 0.09);
                        float w1 = max(0.0, 1.0 - hueDist(hsl.x, 0.083) / 0.08);
                        float w2 = max(0.0, 1.0 - hueDist(hsl.x, 0.166) / 0.08);
                        float w3 = max(0.0, 1.0 - hueDist(hsl.x, 0.333) / 0.12);
                        float w4 = max(0.0, 1.0 - hueDist(hsl.x, 0.500) / 0.10);
                        float w5 = max(0.0, 1.0 - hueDist(hsl.x, 0.666) / 0.11);
                        float w6 = max(0.0, 1.0 - hueDist(hsl.x, 0.777) / 0.09);
                        float w7 = max(0.0, 1.0 - hueDist(hsl.x, 0.900) / 0.09);
                        vec3 adj = w0 * uHsl[0] + w1 * uHsl[1] + w2 * uHsl[2] + w3 * uHsl[3] +
                                   w4 * uHsl[4] + w5 * uHsl[5] + w6 * uHsl[6] + w7 * uHsl[7];
                        if (abs(adj.x) + abs(adj.y) + abs(adj.z) > 0.001) {
                            hsl.x = fract(hsl.x + adj.x * 0.18 + 1.0);
                            hsl.y = clamp(hsl.y + adj.y * 0.85, 0.0, 1.0);
                            hsl.z = clamp(hsl.z + adj.z * 0.35, 0.0, 1.0);
                            c.rgb = hsl2rgb(hsl);
                        }
                    }
                }

                if (uGrain > 0.005) {
                    float gVal = (hash12(uv * 540.0 + fract(vfxTime * 19.0 + 0.37) * 77.0) - 0.5) * 0.28 * uGrain;
                    c.rgb += vec3(gVal);
                }

                if (vfxType > 2.5 && vfxType < 3.5 && vfxInt > 0.01) {
                    float scan = 0.88 + 0.12 * sin(uv.y * 420.0);
                    float gr = (hash12(uv * 320.0 + fract(vfxTime) * 53.0) - 0.5) * 0.14 * vfxInt;
                    c.rgb = c.rgb * scan + vec3(gr);
                    c.r += 0.04 * vfxInt;
                }
                if (vfxType > 4.5 && vfxType < 5.5 && vfxInt > 0.01) {
                    float pulseRaw = max(0.0, sin(vfxTime * 8.0));
                    float pulse = pulseRaw * pulseRaw * pulseRaw * pulseRaw;
                    c.rgb += vec3(pulse * 0.55 * vfxInt);
                }
                if (vfxType > 5.5 && vfxType < 6.5 && vfxInt > 0.01) {
                    float gr = (hash12(uv * 512.0 + fract(vfxTime * 24.0) * 91.0) - 0.5) * 0.24 * vfxInt;
                    c.rgb += vec3(gr);
                }
                if (vfxType > 6.5 && vfxType < 7.5 && vfxInt > 0.01) {
                    float nl = dot(c.rgb, vec3(0.299, 0.587, 0.114));
                    float scan = 0.84 + 0.16 * sin(uv.y * 360.0);
                    vec3 nvg = vec3(nl * 0.25, nl * 1.35 + 0.08, nl * 0.35) * scan;
                    c.rgb = mix(c.rgb, nvg, vfxInt);
                }
                if (vfxType > 13.5 && vfxType < 14.5 && vfxInt > 0.01) {
                    float sc = 0.78 + 0.22 * sin(uv.y * 380.0);
                    float ph = 0.90 + 0.10 * cos(uv.x * 460.0);
                    c.rgb *= mix(1.0, sc * ph, vfxInt);
                }
                if (vfxType > 14.5 && vfxType < 15.5 && vfxInt > 0.01) {
                    vec2 cell = fract(uv * 72.0) - 0.5;
                    float htLum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
                    float dotMask = smoothstep(htLum * 0.55 + 0.06, htLum * 0.55 - 0.06, length(cell));
                    c.rgb = mix(c.rgb, c.rgb * (0.55 + 0.75 * dotMask), vfxInt);
                }
                if (vfxType > 15.5 && vfxType < 16.5 && vfxInt > 0.01) {
                    float blk = step(0.45, sin(vfxTime * 18.0));
                    c.rgb *= mix(1.0, 1.0 - blk * 0.88, vfxInt);
                }

                if (uVignette > 0.005) {
                    float vd = distance(vLayerUv, vec2(0.5)) * 1.414;
                    float vig = smoothstep(0.35, 1.05, vd);
                    c.rgb *= (1.0 - vig * uVignette * 0.85);
                }
                if (uLutOn > 0.5) {
                    vec3 lutRgb = sampleLut3D(clamp(c.rgb, 0.0, 1.0));
                    c.rgb = mix(c.rgb, lutRgb, clamp(uLutIntensity, 0.0, 1.0));
                }
                if (uColorTint.a > 0.005) {
                    c.rgb = mix(c.rgb, clamp(c.rgb * uColorTint.rgb * 1.15 + uColorTint.rgb * 0.25, 0.0, 1.0), uColorTint.a);
                }
                c.rgb = clamp(c.rgb, 0.0, 1.0);

                if (uAiMaskOn > 0.5) {
                    float rawSeg = texture2D(uAiMaskTex, clamp(vLayerUv, 0.0, 1.0)).a;
                    float segSoft = clamp(uAiMaskFeather, 0.005, 0.45);
                    float segThr = clamp(uAiMaskThreshold, 0.05, 0.95);
                    float segAlpha = smoothstep(max(0.0, segThr - segSoft), min(1.0, segThr + segSoft), rawSeg);
                    if (uAiMaskInvert > 0.5) segAlpha = 1.0 - segAlpha;
                    if (uChromaSpill > 0.005 && segAlpha > 0.005 && segAlpha < 0.96) {
                        float avgL = dot(c.rgb, vec3(0.299, 0.587, 0.114));
                        float edgeDeFringe = clamp(uChromaSpill * (1.0 - segAlpha) * 0.85, 0.0, 0.92);
                        c.rgb = mix(c.rgb, vec3(avgL), edgeDeFringe);
                    }
                    c.a *= segAlpha;
                }

                if (uMaskType > 0.5) {
                    vec2 centered = vLayerUv - vec2(0.5 + uMaskRect.x, 0.5 + uMaskRect.y);
                    float cs = cos(-uMaskRot);
                    float sn = sin(-uMaskRot);
                    vec2 rCent = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs);
                    vec2 mp = rCent / max(vec2(0.02), uMaskRect.zw * 0.5);
                    float sd = 0.0;
                    if (uMaskType < 1.5) {
                        vec2 mq = abs(mp) - vec2(1.0);
                        sd = max(mq.x, mq.y);
                    } else if (uMaskType < 2.5) {
                        sd = length(mp) - 1.0;
                    } else if (uMaskType < 3.5) {
                        sd = mp.y;
                    } else if (uMaskType < 4.5) {
                        sd = abs(mp.y) - 1.0;
                    } else if (uMaskType < 5.5) {
                        vec2 hp = vec2(abs(mp.x), -mp.y) * 0.85 + vec2(0.0, 0.5);
                        if (hp.y + hp.x > 1.0) sd = length(hp - vec2(0.25, 0.75)) - 0.3535;
                        else sd = min(length(hp - vec2(0.0, 1.0)), length(hp - vec2(0.5 * max(hp.x + hp.y, 0.0)))) * sign(hp.x - hp.y);
                        sd *= 1.4;
                    } else {
                        float ang = atan(mp.y, mp.x);
                        float rStar = 0.68 + 0.30 * cos(5.0 * ang + 1.5708);
                        sd = length(mp) - rStar;
                    }
                    float fth = max(0.004, uMaskFeather * 2.0);
                    float mAlpha = 1.0 - smoothstep(-fth, fth, sd);
                    if (uMaskInvert > 0.5) mAlpha = 1.0 - mAlpha;
                    c.a *= mAlpha;
                }
                if (uWipe.x > 0.5) {
                    float p = clamp(uWipe.y, 0.0, 1.0);
                    float soft = 0.03;
                    if (uWipe.x < 1.5) {
                        float e = mix(-soft, 1.0 + soft, p);
                        c.a *= 1.0 - smoothstep(e - soft, e + soft, vLayerUv.x);
                    } else if (uWipe.x < 2.5) {
                        float e = mix(1.0 + soft, -soft, p);
                        c.a *= smoothstep(e - soft, e + soft, vLayerUv.x);
                    } else if (uWipe.x < 3.5) {
                        float e = mix(1.0 + soft, -soft, p);
                        c.a *= smoothstep(e - soft, e + soft, vLayerUv.y);
                    } else if (uWipe.x < 4.5) {
                        float e = mix(-soft, 1.0 + soft, p);
                        c.a *= 1.0 - smoothstep(e - soft, e + soft, vLayerUv.y);
                    } else {
                        float e = mix(-soft, 0.72 + soft, p);
                        c.a *= 1.0 - smoothstep(e - soft, e + soft, distance(vLayerUv, vec2(0.5)));
                    }
                }
                float outAlpha = c.a * uAlpha;
                if (uDepthDiscard > 0.5 && outAlpha < 0.04) {
                    discard;
                }
                if (uPremul > 0.5) {
                    c.rgb *= outAlpha;
                }
                gl_FragColor = vec4(c.rgb, outAlpha);
            }
        """.trimIndent()
        val vShader = compileShader(GLES20.GL_VERTEX_SHADER, vs)
        val fShader = compileShader(GLES20.GL_FRAGMENT_SHADER, fs)
        if (vShader == 0 || fShader == 0) {
            if (vShader != 0) GLES20.glDeleteShader(vShader)
            if (fShader != 0) GLES20.glDeleteShader(fShader)
            return 0
        }
        val prog = GLES20.glCreateProgram()
        GLES20.glAttachShader(prog, vShader)
        GLES20.glAttachShader(prog, fShader)
        GLES20.glLinkProgram(prog)
        GLES20.glDeleteShader(vShader)
        GLES20.glDeleteShader(fShader)
        val linkStatus = IntArray(1)
        GLES20.glGetProgramiv(prog, GLES20.GL_LINK_STATUS, linkStatus, 0)
        if (linkStatus[0] == 0) {
            val log = GLES20.glGetProgramInfoLog(prog)
            NativeRuntimeLogStore.log("gpu", "error", "Shader link gagal (oes=$isOes): $log", "NativeGpuPreview")
            GLES20.glDeleteProgram(prog)
            return 0
        }
        return prog
    }

    private fun buildFastShaderProgram(isOes: Boolean): Int {
        val vs = """
            attribute vec2 aPos;
            uniform mat4 uMvp;
            uniform vec4 uUvRect;
            varying vec2 vLayerUv;
            void main() {
                gl_Position = uMvp * vec4(aPos, 0.0, 1.0);
                vLayerUv = vec2(aPos.x + 0.5, 0.5 - aPos.y) * uUvRect.zw + uUvRect.xy;
            }
        """.trimIndent()
        val extHeader = if (isOes) "#extension GL_OES_EGL_image_external : require\n" else ""
        val samplerType = if (isOes) "samplerExternalOES" else "sampler2D"
        val sampleExpr = if (isOes) {
            "(uTexMatrix * vec4(vLayerUv.x, 1.0 - vLayerUv.y, 0.0, 1.0)).xy"
        } else {
            "(uTexMatrix * vec4(vLayerUv.x, vLayerUv.y, 0.0, 1.0)).xy"
        }
        val fs = """
            ${extHeader}precision mediump float;
            varying vec2 vLayerUv;
            uniform $samplerType uTex;
            uniform mat4 uTexMatrix;
            uniform float uAlpha;
            uniform float uPremul;
            uniform float uDepthDiscard;
            uniform vec4 uColorTint;
            void main() {
                vec4 c = texture2D(uTex, $sampleExpr);
                if (uColorTint.a > 0.005) {
                    c.rgb = mix(c.rgb, clamp(c.rgb * uColorTint.rgb * 1.15 + uColorTint.rgb * 0.25, 0.0, 1.0), uColorTint.a);
                }
                float outAlpha = c.a * uAlpha;
                if (uDepthDiscard > 0.5 && outAlpha < 0.04) {
                    discard;
                }
                if (uPremul > 0.5) {
                    c.rgb *= outAlpha;
                }
                gl_FragColor = vec4(c.rgb, outAlpha);
            }
        """.trimIndent()
        val vShader = compileShader(GLES20.GL_VERTEX_SHADER, vs)
        val fShader = compileShader(GLES20.GL_FRAGMENT_SHADER, fs)
        if (vShader == 0 || fShader == 0) {
            if (vShader != 0) GLES20.glDeleteShader(vShader)
            if (fShader != 0) GLES20.glDeleteShader(fShader)
            return 0
        }
        val prog = GLES20.glCreateProgram()
        GLES20.glAttachShader(prog, vShader)
        GLES20.glAttachShader(prog, fShader)
        GLES20.glLinkProgram(prog)
        GLES20.glDeleteShader(vShader)
        GLES20.glDeleteShader(fShader)
        val linkStatus = IntArray(1)
        GLES20.glGetProgramiv(prog, GLES20.GL_LINK_STATUS, linkStatus, 0)
        if (linkStatus[0] == 0) {
            val log = GLES20.glGetProgramInfoLog(prog)
            NativeRuntimeLogStore.log("gpu", "error", "FastShader link gagal (oes=$isOes): $log", "NativeGpuPreview")
            GLES20.glDeleteProgram(prog)
            return 0
        }
        return prog
    }

    private fun compileShader(type: Int, src: String): Int {
        val s = GLES20.glCreateShader(type)
        if (s == 0) return 0
        GLES20.glShaderSource(s, src)
        GLES20.glCompileShader(s)
        val compiled = IntArray(1)
        GLES20.glGetShaderiv(s, GLES20.GL_COMPILE_STATUS, compiled, 0)
        if (compiled[0] == 0) {
            val log = GLES20.glGetShaderInfoLog(s)
            NativeRuntimeLogStore.log("gpu", "error", "Shader compile gagal (type=$type): $log", "NativeGpuPreview")
            GLES20.glDeleteShader(s)
            return 0
        }
        return s
    }

    private fun drainPendingTextureDeletes() {
        while (true) {
            val id = pendingDeleteTexIds.poll() ?: break
            if (id != 0) {
                tempIntArr[0] = id
                try { GLES20.glDeleteTextures(1, tempIntArr, 0) } catch (_: Exception) {}
            }
        }
    }

    private fun ensureFboPair(
        reqW: Int,
        reqH: Int,
        curW: Int,
        curH: Int,
        fboA: Int,
        fboB: Int,
        texA: Int,
        texB: Int,
        withDepth: Boolean = false,
        rboA: Int = 0,
        rboB: Int = 0,
        onDepthAllocated: ((Int, Int) -> Unit)? = null,
        onAllocated: (Int, Int, Int, Int, Int, Int) -> Unit
    ): Boolean {
        val fw = max(2, min(1920, reqW))
        val fh = max(2, min(1920, reqH))
        if (fboA != 0 && fboB != 0 && curW == fw && curH == fh) return true
        if (fboA == 0 || fboB == 0) {
            val fIds = IntArray(2)
            val tIds = IntArray(2)
            val rIds = IntArray(2)
            GLES20.glGenFramebuffers(2, fIds, 0)
            GLES20.glGenTextures(2, tIds, 0)
            if (withDepth) {
                GLES20.glGenRenderbuffers(2, rIds, 0)
            }
            for (i in 0..1) {
                GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, tIds[i])
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
                GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, fw, fh, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fIds[i])
                GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, tIds[i], 0)
                if (withDepth && rIds[i] != 0) {
                    GLES20.glBindRenderbuffer(GLES20.GL_RENDERBUFFER, rIds[i])
                    GLES20.glRenderbufferStorage(GLES20.GL_RENDERBUFFER, GLES20.GL_DEPTH_COMPONENT16, fw, fh)
                    GLES20.glFramebufferRenderbuffer(GLES20.GL_FRAMEBUFFER, GLES20.GL_DEPTH_ATTACHMENT, GLES20.GL_RENDERBUFFER, rIds[i])
                }
                if (GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) != GLES20.GL_FRAMEBUFFER_COMPLETE) {
                    if (withDepth && rIds[i] != 0) {
                        GLES20.glFramebufferRenderbuffer(GLES20.GL_FRAMEBUFFER, GLES20.GL_DEPTH_ATTACHMENT, GLES20.GL_RENDERBUFFER, 0)
                        GLES20.glDeleteRenderbuffers(2, rIds, 0)
                        rIds[0] = 0; rIds[1] = 0
                    }
                    if (GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) != GLES20.GL_FRAMEBUFFER_COMPLETE) {
                        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
                        GLES20.glDeleteFramebuffers(2, fIds, 0)
                        GLES20.glDeleteTextures(2, tIds, 0)
                        return false
                    }
                }
            }
            GLES20.glBindRenderbuffer(GLES20.GL_RENDERBUFFER, 0)
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
            onDepthAllocated?.invoke(rIds[0], rIds[1])
            onAllocated(fIds[0], fIds[1], tIds[0], tIds[1], fw, fh)
            return true
        }
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texA)
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, fw, fh, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texB)
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, fw, fh, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
        if (withDepth && rboA != 0 && rboB != 0) {
            GLES20.glBindRenderbuffer(GLES20.GL_RENDERBUFFER, rboA)
            GLES20.glRenderbufferStorage(GLES20.GL_RENDERBUFFER, GLES20.GL_DEPTH_COMPONENT16, fw, fh)
            GLES20.glBindRenderbuffer(GLES20.GL_RENDERBUFFER, rboB)
            GLES20.glRenderbufferStorage(GLES20.GL_RENDERBUFFER, GLES20.GL_DEPTH_COMPONENT16, fw, fh)
            GLES20.glBindRenderbuffer(GLES20.GL_RENDERBUFFER, 0)
        }
        onAllocated(fboA, fboB, texA, texB, fw, fh)
        return true
    }

    private fun applyBlendMode(blendMode: String): Float {
        return when (blendMode) {
            "add" -> {
                GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE)
                0f
            }
            "screen" -> {
                GLES20.glBlendFuncSeparate(GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_COLOR, GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA)
                1f
            }
            "multiply" -> {
                GLES20.glBlendFuncSeparate(GLES20.GL_DST_COLOR, GLES20.GL_ONE_MINUS_SRC_ALPHA, GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA)
                1f
            }
            else -> {
                GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
                0f
            }
        }
    }

    private fun drawGlFrame() {
        val frameStartNs = System.nanoTime()
        if (eglDisplay === EGL14.EGL_NO_DISPLAY ||
            eglContext === EGL14.EGL_NO_CONTEXT ||
            eglSurface === EGL14.EGL_NO_SURFACE ||
            surfaceW < 2 ||
            surfaceH < 2
        ) return
        try {
            if (EGL14.eglGetCurrentContext() != eglContext ||
                EGL14.eglGetCurrentSurface(EGL14.EGL_DRAW) != eglSurface
            ) {
                if (!EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)) {
                    EGL14.eglGetError()
                    return
                }
            }
        } catch (_: Exception) {
            return
        }

        drainPendingTextureDeletes()

        var anyOesUpdated = false
        for (slot in oesPool) {
            if (slot.boundMediaId != null && slot.framePendingUpdate.getAndSet(false)) {
                if (slot.updateTexImageSafe()) {
                    anyOesUpdated = true
                }
            }
        }

        val scene = currentScene
        if (scene == null) {
            sceneContentDirty.set(false)
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
            GLES20.glViewport(0, 0, surfaceW, surfaceH)
            GLES20.glDisable(GLES20.GL_BLEND)
            GLES20.glClearColor(0.02f, 0.03f, 0.04f, 1f)
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
            EGL14.eglSwapBuffers(eglDisplay, eglSurface)
            return
        }

        var hasDirtyTex = false
        if (!anyOesUpdated && scene.isPlaying && lastFrameEndNs > 0L) {
            for (e in uploadedTextures.values) {
                if (e.dirty) { hasDirtyTex = true; break }
            }
            if (!hasDirtyTex) {
                for (e in lutTextures.values) {
                    if (e.dirty) { hasDirtyTex = true; break }
                }
            }
            if (!hasDirtyTex) {
                for (e in videoFallbackTextures.values) {
                    if (e.dirty) { hasDirtyTex = true; break }
                }
            }
        }
        val contentDirty = sceneContentDirty.getAndSet(false)
        if (scene.isPlaying && lastFrameEndNs > 0L && !anyOesUpdated && !contentDirty && !hasDirtyTex) {
            return
        }

        lastGlDrawUptimeMs = SystemClock.uptimeMillis()
        val drawStartNs = System.nanoTime()
        val scale = renderScaleForQuality()
        val renderW = if (scale >= 0.99f) surfaceW else max(48, (surfaceW * scale).roundToInt())
        val renderH = if (scale >= 0.99f) surfaceH else max(48, (surfaceH * scale).roundToInt())

        var lastAdjIndex = -1
        for (i in scene.layers.indices) {
            if (scene.layers[i].type == "adjustment") lastAdjIndex = i
        }
        val useScaledSceneFbo = lastAdjIndex >= 0 || scale < 0.99f
        var curSceneFbo = 0
        var curSceneIdx = 0
        if (useScaledSceneFbo && ensureFboPair(
                reqW = renderW,
                reqH = renderH,
                curW = sceneFboW,
                curH = sceneFboH,
                fboA = sceneFboA,
                fboB = sceneFboB,
                texA = sceneTexA,
                texB = sceneTexB,
                withDepth = true,
                rboA = sceneRboA,
                rboB = sceneRboB,
                onDepthAllocated = { ra, rb -> sceneRboA = ra; sceneRboB = rb }
            ) { fa, fb, ta, tb, w, h ->
                sceneFboA = fa; sceneFboB = fb; sceneTexA = ta; sceneTexB = tb; sceneFboW = w; sceneFboH = h
            }) {
            curSceneFbo = sceneFboA
        }

        val activeW = if (curSceneFbo != 0) sceneFboW else surfaceW
        val activeH = if (curSceneFbo != 0) sceneFboH else surfaceH

        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, curSceneFbo)
        GLES20.glViewport(0, 0, activeW, activeH)
        GLES20.glDisable(GLES20.GL_BLEND)
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glDepthMask(true)

        val r = Color.red(scene.bgColor) / 255f
        val g = Color.green(scene.bgColor) / 255f
        val b = Color.blue(scene.bgColor) / 255f
        GLES20.glClearColor(r, g, b, 1f)
        if (scene.useDepth) {
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        } else {
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
        }

        if (scene.bgMode == "gradient" && ensureTex2dProgram()) {
            tex2dUniforms?.let { u ->
                GLES20.glUseProgram(tex2dProgram)
                drawBackgroundGradient(u, scene.grad0, scene.grad1)
            }
        } else if (scene.bgMode == "blur" && scene.bgBlurLayer != null) {
            drawSingleLayer(scene.bgBlurLayer, curSceneFbo, blendEnabled = false, targetW = activeW, targetH = activeH)
        }

        GLES20.glEnable(GLES20.GL_BLEND)
        val use3dDepth = scene.useDepth
        val prePasses = scene.prePassLayers
        if (prePasses != null) {
            for (idx in prePasses.indices) {
                val layer = prePasses[idx]
                if (layer.type == "adjustment") continue
                val parts = layer.particles
                val subs = layer.subPasses
                if (parts != null && parts.isNotEmpty()) {
                    drawParticleBatch(layer, curSceneFbo, parts, activeW, activeH, useDepth = use3dDepth)
                } else if (subs != null && subs.size > 1) {
                    for (si in subs.indices) {
                        val sub = subs[si]
                        if (sub.alpha <= 0.002f) continue
                        drawSingleLayer(layer, curSceneFbo, blendEnabled = true, overrideMvp = sub.mvp, overrideAlpha = sub.alpha, overrideTimeSec = sub.timeSec, targetW = activeW, targetH = activeH, useDepth = use3dDepth, depthWrite = false)
                    }
                } else if (layer.alpha > 0.002f) {
                    val isOpaque = use3dDepth &&
                        layer.blendMode == "normal" &&
                        layer.alpha >= 0.98f &&
                        layer.type != "uploaded" &&
                        !layer.aiSegOn &&
                        layer.chromaOn <= 0.5f &&
                        layer.maskType <= 0.5f &&
                        layer.wipeType <= 0.5f
                    drawSingleLayer(layer, curSceneFbo, blendEnabled = true, targetW = activeW, targetH = activeH, useDepth = use3dDepth, depthWrite = isOpaque)
                }
            }
        }
        for (idx in scene.layers.indices) {
            val layer = scene.layers[idx]
            if (layer.type == "adjustment") {
                if (curSceneFbo == 0 || lastAdjIndex < 0) continue
                GLES20.glDisable(GLES20.GL_POLYGON_OFFSET_FILL)
                GLES20.glDisable(GLES20.GL_DEPTH_TEST)
                GLES20.glDepthMask(true)
                val srcTex = if (curSceneIdx == 0) sceneTexA else sceneTexB
                val blitDirectToScreen = (idx == lastAdjIndex && scale >= 0.99f)
                val nextFbo = if (blitDirectToScreen) 0 else if (curSceneIdx == 0) sceneFboB else sceneFboA
                val passTargetW = if (nextFbo == 0) surfaceW else activeW
                val passTargetH = if (nextFbo == 0) surfaceH else activeH
                drawAdjustmentPass(layer, srcTex, nextFbo, passTargetW, passTargetH)
                curSceneFbo = nextFbo
                if (nextFbo != 0) curSceneIdx = 1 - curSceneIdx
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, curSceneFbo)
                GLES20.glViewport(0, 0, passTargetW, passTargetH)
                GLES20.glEnable(GLES20.GL_BLEND)
                continue
            }

            val parts = layer.particles
            val subs = layer.subPasses
            if (parts != null && parts.isNotEmpty()) {
                drawParticleBatch(layer, curSceneFbo, parts, activeW, activeH, useDepth = use3dDepth)
            } else if (subs != null && subs.size > 1) {
                for (si in subs.indices) {
                    val sub = subs[si]
                    if (sub.alpha <= 0.002f) continue
                    drawSingleLayer(layer, curSceneFbo, blendEnabled = true, overrideMvp = sub.mvp, overrideAlpha = sub.alpha, overrideTimeSec = sub.timeSec, targetW = activeW, targetH = activeH, useDepth = use3dDepth, depthWrite = false)
                }
            } else if (layer.alpha > 0.002f) {
                val isOpaque = use3dDepth &&
                    layer.blendMode == "normal" &&
                    layer.alpha >= 0.98f &&
                    layer.type != "uploaded" &&
                    !layer.aiSegOn &&
                    layer.chromaOn <= 0.5f &&
                    layer.maskType <= 0.5f &&
                    layer.wipeType <= 0.5f
                drawSingleLayer(layer, curSceneFbo, blendEnabled = true, targetW = activeW, targetH = activeH, useDepth = use3dDepth, depthWrite = isOpaque)
            }
        }

        GLES20.glDisable(GLES20.GL_POLYGON_OFFSET_FILL)
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glDepthMask(true)
        if (curSceneFbo != 0 && ensureTex2dProgram()) {
            val finalTex = if (curSceneIdx == 0) sceneTexA else sceneTexB
            val u = tex2dUniforms
            val vbuf = quadVertexBuf
            if (u != null && vbuf != null) {
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
                GLES20.glViewport(0, 0, surfaceW, surfaceH)
                GLES20.glDisable(GLES20.GL_BLEND)
                GLES20.glUseProgram(tex2dProgram)
                drawNeutralPass(u, vbuf, GLES20.GL_TEXTURE_2D, finalTex, fboFlipYMat, orthoMvp, 1f / max(1, activeW), 1f / max(1, activeH), null)
            }
        } else {
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        }
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        EGL14.eglSwapBuffers(eglDisplay, eglSurface)
        val frameEndNs = System.nanoTime()
        val procMs = (drawStartNs - frameStartNs) / 1_000_000f
        val drawMs = (frameEndNs - drawStartNs) / 1_000_000f
        val elapsedMs = (frameEndNs - frameStartNs) / 1_000_000f
        lastFrameProcessMs = if (lastFrameProcessMs <= 0f) procMs else (lastFrameProcessMs * 0.7f + procMs * 0.3f)
        lastFrameGpuDrawMs = if (lastFrameGpuDrawMs <= 0f) drawMs else (lastFrameGpuDrawMs * 0.7f + drawMs * 0.3f)
        lastFrameRenderMs = if (lastFrameRenderMs <= 0f) elapsedMs else (lastFrameRenderMs * 0.7f + elapsedMs * 0.3f)
        lastActiveFrameMs = lastFrameRenderMs
        if (lastFrameEndNs > 0L) {
            val dtSec = (frameEndNs - lastFrameEndNs) / 1_000_000_000f
            if (dtSec > 0.002f && dtSec < 1.0f) {
                val instFps = 1f / dtSec
                actualRenderFps = if (actualRenderFps <= 0f) instFps else (actualRenderFps * 0.75f + instFps * 0.25f)
            }
        }
        lastFrameEndNs = frameEndNs
    }

    private fun drawAdjustmentPass(
        layer: LayerRenderSpec,
        srcSceneTex: Int,
        targetFbo: Int,
        targetW: Int = surfaceW,
        targetH: Int = surfaceH
    ) {
        if (!ensureTex2dProgram()) return
        val u = tex2dUniforms ?: return
        val vbuf = quadVertexBuf ?: return
        var activeTex = srcSceneTex
        var texMat = fboFlipYMat
        var lastVfx: VfxPassSpec? = layer.vfxList.lastOrNull()

        if (layer.vfxList.size > 1) {
            val passW = min(targetW, 1280)
            val passH = min(targetH, 1280)
            if (ensureFboPair(passW, passH, fxW, fxH, fxFboA, fxFboB, fxTexA, fxTexB) { fa, fb, ta, tb, w, h ->
                    fxFboA = fa; fxFboB = fb; fxTexA = ta; fxTexB = tb; fxW = w; fxH = h
                }) {
                GLES20.glUseProgram(tex2dProgram)
                GLES20.glDisable(GLES20.GL_BLEND)
                GLES20.glViewport(0, 0, fxW, fxH)
                var targetIdx = 0
                for (vi in 0 until layer.vfxList.size - 1) {
                    val vItem = layer.vfxList[vi]
                    val fbo = if (targetIdx == 0) fxFboA else fxFboB
                    val nextTex = if (targetIdx == 0) fxTexA else fxTexB
                    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
                    GLES20.glClearColor(0f, 0f, 0f, 0f)
                    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
                    drawNeutralPass(u, vbuf, GLES20.GL_TEXTURE_2D, activeTex, texMat, orthoMvp, 1f / passW, 1f / passH, vItem)
                    activeTex = nextTex
                    texMat = fboFlipYMat
                    targetIdx = 1 - targetIdx
                }
            }
        }

        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, targetFbo)
        GLES20.glViewport(0, 0, targetW, targetH)
        GLES20.glUseProgram(tex2dProgram)

        val needBackdrop = layer.alpha < 0.999f ||
            layer.blendMode != "normal" ||
            layer.maskType > 0.5f ||
            layer.wipeType > 0.5f ||
            layer.cropL > 0.001f || layer.cropT > 0.001f || layer.cropR > 0.001f || layer.cropB > 0.001f

        if (needBackdrop) {
            GLES20.glDisable(GLES20.GL_BLEND)
            drawNeutralPass(u, vbuf, GLES20.GL_TEXTURE_2D, srcSceneTex, fboFlipYMat, orthoMvp, 1f / max(1, targetW), 1f / max(1, targetH), null)
            GLES20.glEnable(GLES20.GL_BLEND)
        } else {
            GLES20.glDisable(GLES20.GL_BLEND)
        }

        val premul = if (needBackdrop) applyBlendMode(layer.blendMode) else 0f
        drawQuadWithUniforms(
            u = u,
            vbuf = vbuf,
            texTarget = GLES20.GL_TEXTURE_2D,
            texId = activeTex,
            texMatrix = texMat,
            layer = layer,
            mvpOverride = orthoMvp,
            alphaOverride = if (needBackdrop) layer.alpha else 1f,
            premul = premul,
            vfxOverride = lastVfx,
            timeSecOverride = layer.timeSec
        )
    }

    private fun checkAndRecordGlDrawError(shaderMode: String, layerId: String, texId: Int, texTarget: Int) {
        // Polling glGetError() on every frame forces a synchronous GPU pipeline flush.
        // Always check during startup, on shader/texture state transitions, or every 60th draw.
        val transition = shaderMode != compositorLastShaderMode || texId != compositorLastTexId
        if (!transition && videoDrawCallCount > 12L && (videoDrawCallCount % 60L) != 0L && lastGlDrawError.isEmpty()) {
            lastRenderPassOk = true
            return
        }
        val err = GLES20.glGetError()
        val targetName = if (texTarget == GLES11Ext.GL_TEXTURE_EXTERNAL_OES) "OES" else "TEX2D"
        if (err != GLES20.GL_NO_ERROR) {
            glDrawErrorCount++
            lastGlDrawError = "0x${err.toString(16)}"
            lastRenderPassOk = false
            NativeRuntimeLogStore.log(
                "gpu",
                "error",
                "glDrawArrays error $lastGlDrawError shader=$shaderMode layer=$layerId tex=$texId($targetName)",
                "NativeGpuPreview"
            )
        } else {
            lastRenderPassOk = true
        }
    }

    private fun drawSingleLayer(
        layer: LayerRenderSpec,
        targetFbo: Int,
        blendEnabled: Boolean,
        overrideMvp: FloatArray? = null,
        overrideAlpha: Float? = null,
        overrideTimeSec: Float? = null,
        targetW: Int = surfaceW,
        targetH: Int = surfaceH,
        useDepth: Boolean = false,
        depthWrite: Boolean = false
    ) {
        val vbuf = quadVertexBuf ?: return
        var texTarget = GLES20.GL_TEXTURE_2D
        var srcTexId = 0
        var srcTexMat = identityMat
        var isOesSource = false

        when (layer.type) {
            "video" -> {
                val slot = resolveActiveVideoSlot(layer.mediaId, layer.id)
                val isReady = slot != null &&
                    slot.isAlive() &&
                    NativePlaybackHelpers.isDecodedFrameReady(
                        hasActiveOwner = slot.oesSlot.ownerSlot === slot,
                        hasFrame = slot.oesSlot.hasFrame
                    )
                if (isReady && slot != null) {
                    texTarget = GLES11Ext.GL_TEXTURE_EXTERNAL_OES
                    srcTexId = slot.oesSlot.texId
                    srcTexMat = slot.oesSlot.texMatrix
                    isOesSource = true
                } else {
                    val fbKey = resolveActiveSlotKey(layer.mediaId, layer.id)
                    if (!isIntentionalVideoFallback(layer.mediaId, layer.id) && (slot == null || !slot.isAlive())) {
                        scheduleDecoderResyncIfNeeded(fbKey)
                    }
                    val fbTex = getOrUploadVideoFallbackTexture(
                        slotKey = fbKey,
                        mediaId = layer.mediaId,
                        fileName = layer.fileName,
                        timeMs = layer.timeMs,
                        preferProxy = layer.isProxy,
                        isPlaying = layer.isPlaying
                    )
                    if (fbTex == null) {
                        compositorLastVideoLayerId = layer.id
                        compositorVideoLayerVisible = false
                        return
                    }
                    texTarget = GLES20.GL_TEXTURE_2D
                    srcTexId = fbTex
                    srcTexMat = identityMat
                    isOesSource = false
                }
            }
            "image" -> {
                srcTexId = getOrUploadImageTexture(layer.mediaId) ?: return
            }
            "uploaded" -> {
                srcTexId = getOrUploadUploadedTexture(layer.texKey) ?: return
            }
            else -> return
        }

        var activeTex = srcTexId
        var activeTarget = texTarget
        var activeMat = srcTexMat
        var activeOes = isOesSource
        val lastVfx = layer.vfxList.lastOrNull()

        if (layer.vfxList.size > 1) {
            val layerW = max(64, min(targetW, (1f / max(1e-4f, layer.texelX)).roundToInt()))
            val layerH = max(64, min(targetH, (1f / max(1e-4f, layer.texelY)).roundToInt()))
            if (ensureFboPair(layerW, layerH, fxW, fxH, fxFboA, fxFboB, fxTexA, fxTexB) { fa, fb, ta, tb, w, h ->
                    fxFboA = fa; fxFboB = fb; fxTexA = ta; fxTexB = tb; fxW = w; fxH = h
                }) {
                GLES20.glDisable(GLES20.GL_DEPTH_TEST)
                GLES20.glDisable(GLES20.GL_BLEND)
                GLES20.glViewport(0, 0, fxW, fxH)
                var targetIdx = 0
                for (vi in 0 until layer.vfxList.size - 1) {
                    val vItem = layer.vfxList[vi]
                    val fbo = if (targetIdx == 0) fxFboA else fxFboB
                    val nextTex = if (targetIdx == 0) fxTexA else fxTexB
                    if (activeOes) { if (!ensureOesProgram()) break } else { if (!ensureTex2dProgram()) break }
                    val passProg = if (activeOes) oesProgram else tex2dProgram
                    val passU = (if (activeOes) oesUniforms else tex2dUniforms) ?: break
                    GLES20.glUseProgram(passProg)
                    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
                    GLES20.glClearColor(0f, 0f, 0f, 0f)
                    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
                    drawNeutralPass(passU, vbuf, activeTarget, activeTex, activeMat, orthoMvp, layer.texelX, layer.texelY, vItem)
                    if (layer.type == "video" && activeOes) {
                        videoDrawCallCount++
                        checkAndRecordGlDrawError("oes_full_vfx", layer.id, activeTex, activeTarget)
                    }
                    activeTex = nextTex
                    activeTarget = GLES20.GL_TEXTURE_2D
                    activeMat = fboFlipYMat
                    activeOes = false
                    targetIdx = 1 - targetIdx
                }
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, targetFbo)
                GLES20.glViewport(0, 0, targetW, targetH)
            }
        }

        if (useDepth) {
            GLES20.glEnable(GLES20.GL_DEPTH_TEST)
            GLES20.glDepthFunc(GLES20.GL_LEQUAL)
            GLES20.glDepthMask(depthWrite)
            if (depthWrite) {
                GLES20.glEnable(GLES20.GL_POLYGON_OFFSET_FILL)
                GLES20.glPolygonOffset(2.0f, 4.0f)
            } else {
                GLES20.glDisable(GLES20.GL_POLYGON_OFFSET_FILL)
            }
        } else {
            GLES20.glDisable(GLES20.GL_POLYGON_OFFSET_FILL)
            GLES20.glDisable(GLES20.GL_DEPTH_TEST)
            GLES20.glDepthMask(false)
        }

        if (blendEnabled) {
            GLES20.glEnable(GLES20.GL_BLEND)
        } else {
            GLES20.glDisable(GLES20.GL_BLEND)
        }
        val premul = if (blendEnabled) applyBlendMode(layer.blendMode) else 0f
        if (layer.isPlainPass()) {
            val fastReady = if (activeOes) ensureOesFastProgram() else ensureTex2dFastProgram()
            val fastProg = if (activeOes) oesFastProgram else tex2dFastProgram
            val fastU = if (activeOes) oesFastUniforms else tex2dFastUniforms
            if (fastReady && fastProg != 0 && fastU != null) {
                GLES20.glUseProgram(fastProg)
                GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
                GLES20.glBindTexture(activeTarget, activeTex)
                GLES20.glUniform1i(fastU.uTex, 0)
                vbuf.position(0)
                GLES20.glEnableVertexAttribArray(fastU.aPos)
                GLES20.glVertexAttribPointer(fastU.aPos, 2, GLES20.GL_FLOAT, false, 16, vbuf)
                GLES20.glUniformMatrix4fv(fastU.uMvp, 1, false, overrideMvp ?: layer.mvp, 0)
                GLES20.glUniformMatrix4fv(fastU.uTexMatrix, 1, false, activeMat, 0)
                if (fastU.uUvRect >= 0) GLES20.glUniform4f(fastU.uUvRect, 0f, 0f, 1f, 1f)
                if (fastU.uColorTint >= 0) GLES20.glUniform4f(fastU.uColorTint, 1f, 1f, 1f, 0f)
                GLES20.glUniform1f(fastU.uAlpha, overrideAlpha ?: layer.alpha)
                GLES20.glUniform1f(fastU.uPremul, premul)
                if (fastU.uDepthDiscard >= 0) GLES20.glUniform1f(fastU.uDepthDiscard, if (useDepth) 1f else 0f)
                GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
                if (layer.type == "video") {
                    compositorLastVideoLayerId = layer.id
                    compositorLastTexId = activeTex
                    compositorLastTexTarget = if (activeTarget == GLES11Ext.GL_TEXTURE_EXTERNAL_OES) "GL_TEXTURE_EXTERNAL_OES" else "GL_TEXTURE_2D"
                    compositorLastShaderMode = if (activeOes) "oes_fast" else "tex2d_fast"
                    compositorVideoLayerVisible = (overrideAlpha ?: layer.alpha) > 0.002f
                    videoDrawCallCount++
                    checkAndRecordGlDrawError(compositorLastShaderMode, layer.id, activeTex, activeTarget)
                }
                return
            }
        }
        if (activeOes) { if (!ensureOesProgram()) return } else { if (!ensureTex2dProgram()) return }
        val prog = if (activeOes) oesProgram else tex2dProgram
        val u = (if (activeOes) oesUniforms else tex2dUniforms) ?: return
        GLES20.glUseProgram(prog)
        drawQuadWithUniforms(
            u = u,
            vbuf = vbuf,
            texTarget = activeTarget,
            texId = activeTex,
            texMatrix = activeMat,
            layer = layer,
            mvpOverride = overrideMvp,
            alphaOverride = overrideAlpha,
            premul = premul,
            vfxOverride = lastVfx,
            timeSecOverride = overrideTimeSec,
            depthDiscard = if (useDepth) 1f else 0f
        )
        if (layer.type == "video") {
            compositorLastVideoLayerId = layer.id
            compositorLastTexId = activeTex
            compositorLastTexTarget = if (activeTarget == GLES11Ext.GL_TEXTURE_EXTERNAL_OES) "GL_TEXTURE_EXTERNAL_OES" else "GL_TEXTURE_2D"
            compositorLastShaderMode = if (activeOes) "oes_full" else "tex2d_full"
            compositorVideoLayerVisible = (overrideAlpha ?: layer.alpha) > 0.002f
            videoDrawCallCount++
            checkAndRecordGlDrawError(compositorLastShaderMode, layer.id, activeTex, activeTarget)
        }
    }

    private fun drawParticleBatch(
        layer: LayerRenderSpec,
        targetFbo: Int,
        particles: List<MotionSubPassSpec>,
        targetW: Int = surfaceW,
        targetH: Int = surfaceH,
        useDepth: Boolean = false
    ) {
        val vbuf = quadVertexBuf ?: return
        val srcTexId = getOrUploadUploadedTexture(layer.texKey) ?: return
        var firstIdx = -1
        for (i in particles.indices) {
            if (particles[i].alpha > 0.002f) {
                firstIdx = i
                break
            }
        }
        if (firstIdx < 0) return
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, targetFbo)
        GLES20.glViewport(0, 0, targetW, targetH)
        if (useDepth) {
            GLES20.glEnable(GLES20.GL_DEPTH_TEST)
            GLES20.glDepthFunc(GLES20.GL_LEQUAL)
            GLES20.glDepthMask(false)
        } else {
            GLES20.glDisable(GLES20.GL_DEPTH_TEST)
            GLES20.glDepthMask(false)
        }
        GLES20.glEnable(GLES20.GL_BLEND)
        val premul = applyBlendMode(layer.blendMode)
        if (layer.isPlainPass() && ensureTex2dFastProgram() && tex2dFastProgram != 0 && tex2dFastUniforms != null) {
            val fu = tex2dFastUniforms!!
            GLES20.glUseProgram(tex2dFastProgram)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, srcTexId)
            GLES20.glUniform1i(fu.uTex, 0)
            vbuf.position(0)
            GLES20.glEnableVertexAttribArray(fu.aPos)
            GLES20.glVertexAttribPointer(fu.aPos, 2, GLES20.GL_FLOAT, false, 16, vbuf)
            GLES20.glUniformMatrix4fv(fu.uTexMatrix, 1, false, identityMat, 0)
            GLES20.glUniform1f(fu.uPremul, premul)
            if (fu.uDepthDiscard >= 0) GLES20.glUniform1f(fu.uDepthDiscard, if (useDepth) 1f else 0f)
            for (i in firstIdx until particles.size) {
                val p = particles[i]
                if (p.alpha <= 0.002f) continue
                if (fu.uColorTint >= 0) {
                    if (p.hasTint) {
                        GLES20.glUniform4f(fu.uColorTint, p.tintR, p.tintG, p.tintB, p.tintA)
                    } else if (layer.tintOn) {
                        GLES20.glUniform4f(fu.uColorTint, layer.tintR, layer.tintG, layer.tintB, layer.tintA)
                    } else {
                        GLES20.glUniform4f(fu.uColorTint, 1f, 1f, 1f, 0f)
                    }
                }
                if (fu.uUvRect >= 0) {
                    GLES20.glUniform4f(fu.uUvRect, p.uvRectX, p.uvRectY, p.uvRectW, p.uvRectH)
                }
                GLES20.glUniformMatrix4fv(fu.uMvp, 1, false, p.mvp, 0)
                GLES20.glUniform1f(fu.uAlpha, p.alpha)
                GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
            }
            if (fu.uUvRect >= 0) GLES20.glUniform4f(fu.uUvRect, 0f, 0f, 1f, 1f)
            if (fu.uColorTint >= 0) GLES20.glUniform4f(fu.uColorTint, 1f, 1f, 1f, 0f)
            return
        }
        if (!ensureTex2dProgram()) return
        val u = tex2dUniforms ?: return
        GLES20.glUseProgram(tex2dProgram)
        val first = particles[firstIdx]
        val firstTintLayer = if (first.hasTint) {
            layer.copy(tintOn = true, tintR = first.tintR, tintG = first.tintG, tintB = first.tintB, tintA = first.tintA)
        } else layer
        drawQuadWithUniforms(
            u = u,
            vbuf = vbuf,
            texTarget = GLES20.GL_TEXTURE_2D,
            texId = srcTexId,
            texMatrix = identityMat,
            layer = firstTintLayer,
            mvpOverride = first.mvp,
            alphaOverride = first.alpha,
            premul = premul,
            vfxOverride = layer.vfxList.lastOrNull(),
            timeSecOverride = layer.timeSec,
            uvRectX = first.uvRectX,
            uvRectY = first.uvRectY,
            uvRectW = first.uvRectW,
            uvRectH = first.uvRectH,
            depthDiscard = if (useDepth) 1f else 0f
        )
        for (i in (firstIdx + 1) until particles.size) {
            val p = particles[i]
            if (p.alpha <= 0.002f) continue
            if (p.hasTint) {
                GLES20.glUniform4f(u.uColorTint, p.tintR, p.tintG, p.tintB, p.tintA)
            } else if (layer.tintOn) {
                GLES20.glUniform4f(u.uColorTint, layer.tintR, layer.tintG, layer.tintB, layer.tintA)
            } else {
                GLES20.glUniform4f(u.uColorTint, 1f, 1f, 1f, 0f)
            }
            if (u.uUvRect >= 0) {
                GLES20.glUniform4f(u.uUvRect, p.uvRectX, p.uvRectY, p.uvRectW, p.uvRectH)
            }
            GLES20.glUniformMatrix4fv(u.uMvp, 1, false, p.mvp, 0)
            GLES20.glUniform1f(u.uAlpha, p.alpha)
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        }
        if (u.uUvRect >= 0) {
            GLES20.glUniform4f(u.uUvRect, 0f, 0f, 1f, 1f)
        }
        GLES20.glUniform4f(u.uColorTint, 1f, 1f, 1f, 0f)
    }

    private fun getOrUploadImageTexture(mediaId: String): Int? {
        val existing = imageTextures[mediaId]
        if (existing != null) {
            existing.lastUsedSeq = ++slotSeqCounter
            return existing.texId
        }
        val texId: Int
        val uploadedBytes: Int
        synchronized(imageCacheLock) {
            val bmp = imageCache.get(mediaId) ?: return null
            if (bmp.isRecycled) return null
            GLES20.glGenTextures(1, tempIntArr, 0)
            texId = tempIntArr[0]
            if (texId == 0) return null
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
            GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmp, 0)
            uploadedBytes = bmp.byteCount
        }
        imageTextures[mediaId] = ImageTexEntry(texId, ++slotSeqCounter, uploadedBytes)

        if (imageTextures.size > maxGpuFileTextures) {
            val oldestKey = imageTextures.entries.minByOrNull { it.value.lastUsedSeq }?.key
            if (oldestKey != null && oldestKey != mediaId) {
                imageTextures.remove(oldestKey)?.let { ev ->
                    pendingDeleteTexIds.offer(ev.texId)
                }
            }
        }
        return texId
    }

    private fun getOrUploadVideoFallbackTexture(
        slotKey: String,
        mediaId: String,
        fileName: String,
        timeMs: Long,
        preferProxy: Boolean,
        isPlaying: Boolean
    ): Int? {
        if (slotKey.isBlank() || mediaId.isBlank() || isReleased.get()) return null
        val entry = videoFallbackTextures.computeIfAbsent(slotKey) { VideoFallbackTexEntry(slotKey) }
        entry.lastUsedSeq = ++slotSeqCounter

        if (entry.dirty) {
            val bmpToUpload: Bitmap?
            synchronized(entry) {
                bmpToUpload = entry.pendingBmp
                entry.pendingBmp = null
                entry.dirty = false
            }
            if (bmpToUpload != null && !bmpToUpload.isRecycled) {
                try {
                    if (entry.texId == 0) {
                        GLES20.glGenTextures(1, tempIntArr, 0)
                        entry.texId = tempIntArr[0]
                    }
                    if (entry.texId != 0) {
                        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, entry.texId)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
                        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmpToUpload, 0)
                        entry.byteCount = bmpToUpload.byteCount
                        entry.uploadedBucket = entry.requestedBucket
                    }
                } finally {
                    safeRecycleBitmap(bmpToUpload)
                }
            }
        }

        val bucket = NativePlaybackHelpers.computeVideoFallbackBucket(timeMs, isPlaying)
        val shouldRequest = synchronized(entry) {
            if (!entry.inFlight && entry.requestedBucket != bucket) {
                entry.requestedBucket = bucket
                entry.inFlight = true
                true
            } else {
                false
            }
        }
        if (shouldRequest) {
            imageDecodeQueue.submit(
                key = "vfb:$slotKey",
                work = {
                    var raw: Bitmap? = null
                    var scaled: Bitmap? = null
                    val retriever = MediaMetadataRetriever()
                    try {
                        if (isReleased.get()) return@submit
                        MediaStorageHelper.openResolvedMedia(
                            mediaDir = mediaDir,
                            fileName = fileName,
                            mediaId = mediaId,
                            allowProxyFallback = true,
                            preferProxy = true
                        )?.use { handle ->
                            if (isReleased.get()) return@use
                            handle.setDataSource(retriever)
                            val targetUs = max(0L, timeMs) * 1000L
                            val opt = MediaMetadataRetriever.OPTION_CLOSEST_SYNC
                            raw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                                retriever.getScaledFrameAtTime(targetUs, opt, 360, 360)
                                    ?: retriever.getFrameAtTime(targetUs, opt)
                            } else {
                                retriever.getFrameAtTime(targetUs, opt)
                            }
                            val decoded = raw
                            if (decoded != null && !isReleased.get()) {
                                scaled = if (decoded.width > 360 || decoded.height > 360) {
                                    val s = min(360f / decoded.width, 360f / decoded.height)
                                    val nw = max(2, (decoded.width * s).roundToInt())
                                    val nh = max(2, (decoded.height * s).roundToInt())
                                    Bitmap.createScaledBitmap(decoded, nw, nh, true).also { sb ->
                                        if (sb !== decoded) safeRecycleBitmap(decoded)
                                        raw = null
                                    }
                                } else {
                                    raw = null
                                    decoded
                                }
                                val finalBmp = scaled
                                if (finalBmp != null && !isReleased.get()) {
                                    var prevPending: Bitmap? = null
                                    synchronized(entry) {
                                        prevPending = entry.pendingBmp
                                        entry.pendingBmp = finalBmp
                                        entry.dirty = true
                                    }
                                    scaled = null
                                    safeRecycleBitmap(prevPending)
                                    sceneContentDirty.set(true)
                                    requestRenderOnGlThread()
                                }
                            }
                        }
                    } catch (_: Throwable) {
                    } finally {
                        try { retriever.release() } catch (_: Exception) {}
                        if (scaled != null && scaled !== raw) safeRecycleBitmap(scaled)
                        safeRecycleBitmap(raw)
                        synchronized(entry) {
                            entry.inFlight = false
                        }
                    }
                },
                onCancel = {
                    synchronized(entry) {
                        entry.inFlight = false
                    }
                }
            )
        }

        if (videoFallbackTextures.size > 24) {
            val oldest = videoFallbackTextures.entries
                .filter { it.key != slotKey }
                .minByOrNull { it.value.lastUsedSeq }
            if (oldest != null) {
                val rem = videoFallbackTextures.remove(oldest.key)
                if (rem != null) {
                    imageDecodeQueue.cancel("vfb:${rem.slotKey}")
                    var pb: Bitmap? = null
                    synchronized(rem) {
                        if (rem.texId != 0) {
                            pendingDeleteTexIds.offer(rem.texId)
                            rem.texId = 0
                        }
                        pb = rem.pendingBmp
                        rem.pendingBmp = null
                        rem.dirty = false
                    }
                    safeRecycleBitmap(pb)
                }
            }
        }
        return if (entry.texId != 0) entry.texId else null
    }

    private fun getOrUploadUploadedTexture(texKey: String): Int? {
        if (texKey.isBlank()) return null
        val entry = uploadedTextures[texKey] ?: return null
        if (entry.dirty) {
            val bmpToUpload: Bitmap?
            synchronized(entry) {
                bmpToUpload = entry.pendingBmp
                entry.pendingBmp = null
                entry.dirty = false
            }
            if (bmpToUpload != null && !bmpToUpload.isRecycled) {
                try {
                    if (entry.texId == 0) {
                        GLES20.glGenTextures(1, tempIntArr, 0)
                        entry.texId = tempIntArr[0]
                    }
                    if (entry.texId != 0) {
                        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, entry.texId)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
                        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmpToUpload, 0)
                        entry.byteCount = bmpToUpload.byteCount
                    }
                } finally {
                    safeRecycleBitmap(bmpToUpload)
                }
            }
        }
        return if (entry.texId != 0) entry.texId else null
    }

    private fun getOrUploadLutTexture(lutKey: String): Pair<Int, Int>? {
        if (lutKey.isBlank()) return null
        val entry = lutTextures[lutKey] ?: return null
        if (entry.dirty) {
            val bmpToUpload: Bitmap?
            synchronized(entry) {
                bmpToUpload = entry.pendingBmp
                entry.pendingBmp = null
                entry.dirty = false
            }
            if (bmpToUpload != null && !bmpToUpload.isRecycled) {
                try {
                    if (entry.texId == 0) {
                        GLES20.glGenTextures(1, tempIntArr, 0)
                        entry.texId = tempIntArr[0]
                    }
                    if (entry.texId != 0) {
                        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, entry.texId)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
                        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
                        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmpToUpload, 0)
                        entry.byteCount = bmpToUpload.byteCount
                    }
                } finally {
                    safeRecycleBitmap(bmpToUpload)
                }
            }
        }
        return if (entry.texId != 0) (entry.texId to entry.size) else null
    }

    private fun getOrUploadAiMaskTexture(layer: LayerRenderSpec): Int? {
        if (!layer.aiSegOn) return null
        val ai = aiProcessor ?: return null
        val isImg = layer.type == "image"
        if (!isImg && layer.type != "video") return null
        val key = ai.cacheKey(layer.mediaId, layer.timeMs, isImg, layer.aiSegModel)
        val cached = ai.getCachedMask(key)
        val entry = aiMaskTextures.getOrPut(layer.id) { AiMaskTexEntry() }
        if (cached != null && !cached.isRecycled) {
            if (entry.texId == 0) {
                GLES20.glGenTextures(1, tempIntArr, 0)
                entry.texId = tempIntArr[0]
            }
            if (entry.texId != 0 && entry.cacheKey != key) {
                GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, entry.texId)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
                GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, cached, 0)
                entry.byteCount = cached.byteCount
                entry.cacheKey = key
            }
            return if (entry.texId != 0) entry.texId else null
        } else {
            ai.requestMaskAsync(key, layer.mediaId, layer.fileName, layer.timeMs, isImg, layer.aiSegModel) {
                lastRenderedSceneJson = null
                sceneContentDirty.set(true)
                requestRenderOnGlThread()
            }
            return if (entry.texId != 0) entry.texId else null
        }
    }

    private fun drawBackgroundGradient(u: ProgramUniforms, c0: Int, c1: Int) {
        val vbuf = quadVertexBuf ?: return
        vbuf.position(0)
        GLES20.glEnableVertexAttribArray(u.aPos)
        GLES20.glVertexAttribPointer(u.aPos, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        if (u.aUv >= 0) {
            vbuf.position(2)
            GLES20.glEnableVertexAttribArray(u.aUv)
            GLES20.glVertexAttribPointer(u.aUv, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        }
        GLES20.glUniformMatrix4fv(u.uMvp, 1, false, orthoMvp, 0)
        GLES20.glUniformMatrix4fv(u.uTexMatrix, 1, false, identityMat, 0)
        GLES20.glUniform1f(u.uBgGradOn, 1f)
        GLES20.glUniform4f(u.uBgGrad0, Color.red(c0) / 255f, Color.green(c0) / 255f, Color.blue(c0) / 255f, 1f)
        GLES20.glUniform4f(u.uBgGrad1, Color.red(c1) / 255f, Color.green(c1) / 255f, Color.blue(c1) / 255f, 1f)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GLES20.glUniform1f(u.uBgGradOn, 0f)
    }

    private fun drawNeutralPass(
        u: ProgramUniforms,
        vbuf: FloatBuffer,
        texTarget: Int,
        texId: Int,
        texMatrix: FloatArray,
        mvp: FloatArray,
        texelX: Float,
        texelY: Float,
        vfx: VfxPassSpec?
    ) {
        val unitBindings = NativePlaybackHelpers.resolveSamplerUnitAssignments(
            lutActive = false,
            lutTexId = 0,
            aiMaskActive = false,
            aiMaskTexId = 0,
            dummy2dTexId = dummy2dTexId
        )
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(texTarget, texId)
        GLES20.glUniform1i(u.uTex, unitBindings.mainTexUnit)
        if (u.uLutTex >= 0) {
            GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, unitBindings.lutBindTexId)
            GLES20.glUniform1i(u.uLutTex, unitBindings.lutTexUnit)
        }
        if (u.uAiMaskTex >= 0) {
            GLES20.glActiveTexture(GLES20.GL_TEXTURE2)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, unitBindings.aiMaskBindTexId)
            GLES20.glUniform1i(u.uAiMaskTex, unitBindings.aiMaskTexUnit)
        }
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)

        vbuf.position(0)
        GLES20.glEnableVertexAttribArray(u.aPos)
        GLES20.glVertexAttribPointer(u.aPos, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        if (u.aUv >= 0) {
            vbuf.position(2)
            GLES20.glEnableVertexAttribArray(u.aUv)
            GLES20.glVertexAttribPointer(u.aUv, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        }

        GLES20.glUniformMatrix4fv(u.uMvp, 1, false, mvp, 0)
        GLES20.glUniformMatrix4fv(u.uTexMatrix, 1, false, texMatrix, 0)
        if (u.uUvRect >= 0) GLES20.glUniform4f(u.uUvRect, 0f, 0f, 1f, 1f)
        GLES20.glUniform1f(u.uBgGradOn, 0f)
        GLES20.glUniform1f(u.uAlpha, 1f)
        GLES20.glUniform1f(u.uPremul, 0f)
        if (u.uDepthDiscard >= 0) GLES20.glUniform1f(u.uDepthDiscard, 0f)
        GLES20.glUniform1f(u.uColorAdjOn, 0f)
        GLES20.glUniform1f(u.uHslOn, 0f)
        GLES20.glUniform1f(u.uSharpen, 0f)
        GLES20.glUniform1f(u.uSuperRes, 0f)
        GLES20.glUniform1f(u.uLutOn, 0f)
        GLES20.glUniform1f(u.uAiMaskOn, 0f)
        if (u.uAiMaskThreshold >= 0) GLES20.glUniform1f(u.uAiMaskThreshold, 0.48f)
        GLES20.glUniform1f(u.uBlur, 0f)
        GLES20.glUniform1f(u.uVignette, 0f)
        GLES20.glUniform1f(u.uGrain, 0f)
        GLES20.glUniform2f(u.uTexel, texelX, texelY)
        GLES20.glUniform1f(u.uChromaOn, 0f)
        GLES20.glUniform1f(u.uChromaInt, 1f)
        GLES20.glUniform1f(u.uOutlineW, 0f)
        GLES20.glUniform1f(u.uMaskType, 0f)
        GLES20.glUniform4f(u.uCropRect, 0f, 0f, 0f, 0f)
        GLES20.glUniform4f(u.uStab, 0f, 0f, 0f, 1f)
        GLES20.glUniform2f(u.uStabWarp, 0f, 0f)
        GLES20.glUniform1f(u.uStabMeshOn, 0f)
        GLES20.glUniform2f(u.uWipe, 0f, 1f)
        GLES20.glUniform4f(u.uColorTint, 1f, 1f, 1f, 0f)
        if (vfx != null) {
            GLES20.glUniform3f(u.uVfx, vfx.shaderId, vfx.intensity, vfx.timeSec)
        } else {
            GLES20.glUniform3f(u.uVfx, 0f, 0f, 0f)
        }
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }

    private fun drawQuadWithUniforms(
        u: ProgramUniforms,
        vbuf: FloatBuffer,
        texTarget: Int,
        texId: Int,
        texMatrix: FloatArray,
        layer: LayerRenderSpec,
        mvpOverride: FloatArray? = null,
        alphaOverride: Float? = null,
        premul: Float = 0f,
        vfxOverride: VfxPassSpec? = null,
        timeSecOverride: Float? = null,
        uvRectX: Float = 0f,
        uvRectY: Float = 0f,
        uvRectW: Float = 1f,
        uvRectH: Float = 1f,
        depthDiscard: Float = 0f
    ) {
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(texTarget, texId)
        GLES20.glUniform1i(u.uTex, 0)

        vbuf.position(0)
        GLES20.glEnableVertexAttribArray(u.aPos)
        GLES20.glVertexAttribPointer(u.aPos, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        if (u.aUv >= 0) {
            vbuf.position(2)
            GLES20.glEnableVertexAttribArray(u.aUv)
            GLES20.glVertexAttribPointer(u.aUv, 2, GLES20.GL_FLOAT, false, 16, vbuf)
        }

        GLES20.glUniformMatrix4fv(u.uMvp, 1, false, mvpOverride ?: layer.mvp, 0)
        GLES20.glUniformMatrix4fv(u.uTexMatrix, 1, false, texMatrix, 0)
        if (u.uUvRect >= 0) GLES20.glUniform4f(u.uUvRect, uvRectX, uvRectY, uvRectW, uvRectH)
        GLES20.glUniform1f(u.uBgGradOn, 0f)
        GLES20.glUniform1f(u.uAlpha, alphaOverride ?: layer.alpha)
        GLES20.glUniform1f(u.uPremul, premul)
        if (u.uDepthDiscard >= 0) GLES20.glUniform1f(u.uDepthDiscard, depthDiscard)

        val colorAdjActive = abs(layer.brightness) > 0.002f ||
            abs(layer.contrast - 1f) > 0.002f ||
            abs(layer.saturation - 1f) > 0.002f ||
            abs(layer.temperature) > 0.002f ||
            abs(layer.tint) > 0.002f ||
            abs(layer.exposure) > 0.002f ||
            abs(layer.highlights) > 0.002f ||
            abs(layer.shadows) > 0.002f ||
            layer.fade > 0.005f
        GLES20.glUniform1f(u.uColorAdjOn, if (colorAdjActive) 1f else 0f)
        GLES20.glUniform1f(u.uBright, layer.brightness)
        GLES20.glUniform1f(u.uContrast, layer.contrast)
        GLES20.glUniform1f(u.uSat, layer.saturation)
        GLES20.glUniform1f(u.uTemp, layer.temperature)
        GLES20.glUniform1f(u.uTint, layer.tint)
        GLES20.glUniform1f(u.uExposure, layer.exposure)
        GLES20.glUniform1f(u.uHighlights, layer.highlights)
        GLES20.glUniform1f(u.uShadows, layer.shadows)
        GLES20.glUniform1f(u.uFade, layer.fade)

        val lutPair = getOrUploadLutTexture(layer.lutKey)
        val lutActive = lutPair != null && layer.lutIntensity > 0.005f
        val aiMaskTex = getOrUploadAiMaskTexture(layer)
        val aiMaskActive = aiMaskTex != null
        val unitBindings = NativePlaybackHelpers.resolveSamplerUnitAssignments(
            lutActive = lutActive,
            lutTexId = lutPair?.first ?: 0,
            aiMaskActive = aiMaskActive,
            aiMaskTexId = aiMaskTex ?: 0,
            dummy2dTexId = dummy2dTexId
        )

        if (u.uLutTex >= 0) {
            GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, unitBindings.lutBindTexId)
            GLES20.glUniform1i(u.uLutTex, unitBindings.lutTexUnit)
        }
        if (lutActive && lutPair != null) {
            GLES20.glUniform1f(u.uLutOn, 1f)
            GLES20.glUniform1f(u.uLutSize, lutPair.second.toFloat())
            GLES20.glUniform1f(u.uLutIntensity, layer.lutIntensity)
        } else {
            GLES20.glUniform1f(u.uLutOn, 0f)
            GLES20.glUniform1f(u.uLutSize, 16f)
            GLES20.glUniform1f(u.uLutIntensity, 0f)
        }

        if (u.uAiMaskTex >= 0) {
            GLES20.glActiveTexture(GLES20.GL_TEXTURE2)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, unitBindings.aiMaskBindTexId)
            GLES20.glUniform1i(u.uAiMaskTex, unitBindings.aiMaskTexUnit)
        }
        if (aiMaskActive) {
            GLES20.glUniform1f(u.uAiMaskOn, 1f)
            GLES20.glUniform1f(u.uAiMaskFeather, layer.aiSegFeather)
            if (u.uAiMaskThreshold >= 0) GLES20.glUniform1f(u.uAiMaskThreshold, layer.aiSegThreshold)
            GLES20.glUniform1f(u.uAiMaskInvert, if (layer.aiSegInvert) 1f else 0f)
        } else {
            GLES20.glUniform1f(u.uAiMaskOn, 0f)
            GLES20.glUniform1f(u.uAiMaskFeather, 0.08f)
            if (u.uAiMaskThreshold >= 0) GLES20.glUniform1f(u.uAiMaskThreshold, 0.48f)
            GLES20.glUniform1f(u.uAiMaskInvert, 0f)
        }
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)

        GLES20.glUniform1f(u.uSharpen, layer.sharpen)
        GLES20.glUniform1f(u.uSuperRes, layer.superResolution)
        GLES20.glUniform1f(u.uBlur, layer.blur)
        GLES20.glUniform1f(u.uVignette, layer.vignette)
        GLES20.glUniform1f(u.uGrain, layer.grain)
        GLES20.glUniform2f(u.uTexel, layer.texelX, layer.texelY)

        GLES20.glUniform1f(u.uChromaOn, layer.chromaOn)
        GLES20.glUniform3f(u.uChromaKey, layer.chromaR, layer.chromaG, layer.chromaB)
        GLES20.glUniform1f(u.uChromaSim, layer.chromaSim)
        GLES20.glUniform1f(u.uChromaInt, layer.chromaInt)
        GLES20.glUniform1f(u.uChromaSmooth, layer.chromaSmooth)
        GLES20.glUniform1f(u.uChromaSpill, layer.chromaSpill)

        GLES20.glUniform1f(u.uOutlineW, layer.outlineW)
        GLES20.glUniform3f(u.uOutlineCol, layer.outlineR, layer.outlineG, layer.outlineB)

        GLES20.glUniform1f(u.uMaskType, layer.maskType)
        GLES20.glUniform4f(u.uMaskRect, layer.maskOffsetX, layer.maskOffsetY, layer.maskScaleX, layer.maskScaleY)
        GLES20.glUniform1f(u.uMaskRot, layer.maskRot)
        GLES20.glUniform1f(u.uMaskFeather, layer.maskFeather)
        GLES20.glUniform1f(u.uMaskInvert, layer.maskInvert)

        GLES20.glUniform4f(u.uCropRect, layer.cropL, layer.cropT, layer.cropR, layer.cropB)
        GLES20.glUniform4f(u.uStab, layer.stabDx, layer.stabDy, layer.stabRot, layer.stabScale)
        GLES20.glUniform2f(u.uStabWarp, layer.stabShearX, 0f)
        val mesh = layer.stabMesh
        if (mesh != null) {
            GLES20.glUniform1f(u.uStabMeshOn, 1f)
            GLES20.glUniform1fv(u.uStabMesh, 8, mesh, 0)
        } else {
            GLES20.glUniform1f(u.uStabMeshOn, 0f)
            GLES20.glUniform1fv(u.uStabMesh, 8, zeroStabMesh, 0)
        }
        GLES20.glUniform2f(u.uWipe, layer.wipeType, layer.wipeProgress)

        val vfx = vfxOverride
        if (vfx != null) {
            GLES20.glUniform3f(u.uVfx, vfx.shaderId, vfx.intensity, vfx.timeSec)
        } else {
            GLES20.glUniform3f(u.uVfx, 0f, 0f, timeSecOverride ?: layer.timeSec)
        }

        val hsl = layer.hslFlat
        if (hsl != null) {
            GLES20.glUniform1f(u.uHslOn, 1f)
            GLES20.glUniform3fv(u.uHsl, 8, hsl, 0)
        } else {
            GLES20.glUniform1f(u.uHslOn, 0f)
            GLES20.glUniform3fv(u.uHsl, 8, zeroHsl, 0)
        }

        if (layer.tintOn) {
            GLES20.glUniform4f(u.uColorTint, layer.tintR, layer.tintG, layer.tintB, layer.tintA)
        } else {
            GLES20.glUniform4f(u.uColorTint, 1f, 1f, 1f, 0f)
        }

        val activeVbuf = if (mesh != null && meshVertexBuf != null && meshVertexCount > 0) meshVertexBuf!! else vbuf
        if (activeVbuf !== vbuf) {
            activeVbuf.position(0)
            GLES20.glVertexAttribPointer(u.aPos, 2, GLES20.GL_FLOAT, false, 16, activeVbuf)
            if (u.aUv >= 0) {
                activeVbuf.position(2)
                GLES20.glVertexAttribPointer(u.aUv, 2, GLES20.GL_FLOAT, false, 16, activeVbuf)
            }
        }
        val vertCount = if (activeVbuf !== vbuf) meshVertexCount else 4
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, vertCount)
    }
}
