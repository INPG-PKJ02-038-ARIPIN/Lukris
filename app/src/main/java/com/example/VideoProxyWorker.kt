package com.example

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Process
import android.view.Surface
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Background worker that transcodes high-definition video assets (>= 720p) into
 * lightweight H.264 low-resolution proxy MP4 files (`proxy_<mediaId>.mp4`) using
 * hardware-accelerated MediaCodec -> SurfaceTexture (OES) -> EGL -> MediaCodec
 * zero-CPU-copy Surface-to-Surface transcoding whenever supported by the device.
 */
class VideoProxyWorker(
    private val mediaDir: File,
    private val onProxyReady: (mediaId: String, proxyInfo: JSONObject) -> Unit,
    private val onStatusChanged: (status: JSONObject) -> Unit = {},
    private val onProxyProgress: (mediaId: String, progressPct: Int) -> Unit = { _, _ -> },
    private val onProxyError: (mediaId: String, message: String) -> Unit = { _, _ -> }
) {
    data class ProxyJob(
        val mediaId: String,
        val fileName: String,
        val width: Int,
        val height: Int,
        val durationMs: Long
    )

    companion object {
        const val PROXY_MAX_LONG_SIDE = 640
        const val PROXY_MAX_SHORT_SIDE = 480
        const val PROXY_BITRATE_BPS = 1_200_000
        const val PROXY_TARGET_FPS = 30
        const val PROXY_MIN_FRAME_INTERVAL_US = 31_000L // ~30 fps cap

        fun isHighDefinitionVideo(width: Int, height: Int): Boolean {
            if (width <= 0 || height <= 0) return false
            val maxSide = max(width, height)
            val minSide = min(width, height)
            return maxSide >= 1280 || minSide >= 720
        }

        fun computeProxyDimensions(rawWidth: Int, rawHeight: Int): Pair<Int, Int> {
            val w = max(2, rawWidth)
            val h = max(2, rawHeight)
            val maxSide = max(w, h)
            val minSide = min(w, h)
            val scale = min(
                1f,
                min(PROXY_MAX_LONG_SIDE.toFloat() / maxSide, PROXY_MAX_SHORT_SIDE.toFloat() / minSide)
            )
            val outW = max(64, ((w * scale).roundToInt() / 2) * 2)
            val outH = max(64, ((h * scale).roundToInt() / 2) * 2)
            return outW to outH
        }

        fun proxyFileNameForId(mediaId: String): String {
            val clean = mediaId.replace(Regex("[^a-zA-Z0-9_-]"), "")
            return "proxy_${clean}.mp4"
        }

        fun computeTranscodePercent(ptsUs: Long, durationUs: Long, renderedFrames: Int): Int {
            return if (durationUs > 0L) {
                ((ptsUs.coerceAtLeast(0L).toDouble() / durationUs.toDouble()) * 98.0).toInt().coerceIn(1, 99)
            } else {
                min(95, 4 + (renderedFrames.coerceAtLeast(0) / 3))
            }
        }

        fun findBestCodecName(mime: String, isEncoder: Boolean, wantHardware: Boolean): String? {
            return try {
                val list = MediaCodecList(MediaCodecList.REGULAR_CODECS)
                val candidates = list.codecInfos.filter { info ->
                    info.isEncoder == isEncoder &&
                        !info.name.contains(".secure", ignoreCase = true) &&
                        info.supportedTypes.any { it.equals(mime, ignoreCase = true) }
                }
                val filtered = candidates.filter { info ->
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
    }

    private val queue = LinkedBlockingQueue<ProxyJob>()
    private val queuedOrActiveIds = ConcurrentHashMap.newKeySet<String>()
    private val states = ConcurrentHashMap<String, String>() // mediaId -> queued|processing|ready|skipped|error
    private val pauseLock = Object()
    private val running = AtomicBoolean(true)
    @Volatile private var isExporting = false
    @Volatile private var isPlaybackActive = false
    @Volatile private var deferUntilElapsedMs = 0L
    private val activeAnalysisCount = AtomicInteger(0)
    @Volatile private var activeMediaId: String? = null
    private val completedCount = AtomicInteger(0)
    private val failedCount = AtomicInteger(0)
    private val hwTranscodeCount = AtomicInteger(0)

    private val workerThread = Thread({ runLoop() }, "MF-VideoProxyWorker").apply {
        isDaemon = true
        start()
    }

    fun enqueue(job: ProxyJob): String {
        if (!running.get() || job.mediaId.isBlank() || job.fileName.isBlank()) return "skipped"
        val cleanName = File(job.fileName).name
        if (cleanName.startsWith("proxy_")) return "skipped"

        val proxyName = proxyFileNameForId(job.mediaId)
        val existingProxy = File(mediaDir, proxyName)
        if (existingProxy.exists() && existingProxy.length() > 1024L) {
            states[job.mediaId] = "ready"
            val dims = probeVideoDisplaySize(existingProxy) ?: computeProxyDimensions(job.width, job.height)
            try { onProxyProgress(job.mediaId, 100) } catch (_: Exception) {}
            onProxyReady(
                job.mediaId,
                buildReadyJson(job.mediaId, proxyName, dims.first, dims.second, existingProxy.length(), hwDecoded = true)
            )
            emitStatus()
            return "ready"
        }

        if (!queuedOrActiveIds.add(job.mediaId)) return states[job.mediaId] ?: "queued"
        states[job.mediaId] = "queued"
        queue.offer(job)
        emitStatus()
        return "queued"
    }

    fun reuseExistingProxy(
        mediaId: String,
        existingProxyName: String,
        rawWidth: Int,
        rawHeight: Int
    ): JSONObject? {
        if (!running.get() || mediaId.isBlank() || existingProxyName.isBlank()) return null
        val cleanName = File(existingProxyName).name
        val existingProxy = File(mediaDir, cleanName)
        if (!existingProxy.exists() || !existingProxy.isFile || existingProxy.length() <= 1024L) return null
        states[mediaId] = "ready"
        MediaStorageHelper.updateProxyFileForMedia(mediaId, cleanName)
        val dims = probeVideoDisplaySize(existingProxy) ?: computeProxyDimensions(rawWidth, rawHeight)
        val readyJson = buildReadyJson(mediaId, cleanName, dims.first, dims.second, existingProxy.length(), hwDecoded = true)
        try { onProxyProgress(mediaId, 100) } catch (_: Exception) {}
        try { onProxyReady(mediaId, readyJson) } catch (_: Exception) {}
        emitStatus()
        return readyJson
    }

    fun setExporting(exporting: Boolean) {
        isExporting = exporting
        if (!exporting) {
            synchronized(pauseLock) { pauseLock.notifyAll() }
        }
        emitStatus()
    }

    fun setPlaybackActive(playing: Boolean) {
        isPlaybackActive = playing
        if (!playing) {
            synchronized(pauseLock) { pauseLock.notifyAll() }
        }
    }

    fun setAnalysisActive(active: Boolean) {
        if (active) {
            activeAnalysisCount.incrementAndGet()
        } else {
            while (true) {
                val cur = activeAnalysisCount.get()
                val next = max(0, cur - 1)
                if (activeAnalysisCount.compareAndSet(cur, next)) {
                    if (next == 0) {
                        synchronized(pauseLock) { pauseLock.notifyAll() }
                    }
                    break
                }
            }
        }
    }

    private fun currentElapsedMs(): Long {
        return try {
            android.os.SystemClock.elapsedRealtime()
        } catch (_: Throwable) {
            System.nanoTime() / 1_000_000L
        }
    }

    fun deferForImport(delayMs: Long = 1_800L) {
        val target = currentElapsedMs() + delayMs.coerceIn(200L, 10_000L)
        if (target > deferUntilElapsedMs) {
            deferUntilElapsedMs = target
        }
    }

    fun clearImportDefer() {
        deferUntilElapsedMs = 0L
        synchronized(pauseLock) { pauseLock.notifyAll() }
    }

    fun isPlaybackPaused(): Boolean = isPlaybackActive

    fun isAnalysisPaused(): Boolean = activeAnalysisCount.get() > 0

    fun isPaused(): Boolean =
        isExporting ||
            isPlaybackActive ||
            activeAnalysisCount.get() > 0 ||
            (deferUntilElapsedMs > 0L && currentElapsedMs() < deferUntilElapsedMs)

    fun getStatusJson(): JSONObject {
        var queued = 0
        var processing = 0
        var ready = 0
        for (st in states.values) {
            when (st) {
                "queued" -> queued++
                "processing" -> processing++
                "ready" -> ready++
            }
        }
        return JSONObject().apply {
            put("queued", queued)
            put("processing", processing)
            put("ready", ready)
            put("completedTotal", completedCount.get())
            put("failedTotal", failedCount.get())
            put("hwTranscodedTotal", hwTranscodeCount.get())
            put("activeMediaId", activeMediaId ?: "")
            put("pausedForExport", isExporting)
            put("pausedForPlayback", isPlaybackActive)
            put("pausedForAnalysis", activeAnalysisCount.get() > 0)
        }
    }

    fun release() {
        running.set(false)
        queue.clear()
        synchronized(pauseLock) { pauseLock.notifyAll() }
        try {
            workerThread.interrupt()
        } catch (_: Exception) {}
    }

    private fun emitStatus() {
        try {
            onStatusChanged(getStatusJson())
        } catch (_: Exception) {}
    }

    private fun waitWhilePaused(): Boolean {
        while (running.get() && isPaused()) {
            synchronized(pauseLock) {
                if (running.get() && isPaused()) {
                    try {
                        pauseLock.wait(250)
                    } catch (_: InterruptedException) {
                        return false
                    }
                }
            }
        }
        return running.get()
    }

    private fun runLoop() {
        try {
            Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
        } catch (_: Exception) {}

        while (running.get()) {
            try {
                val job = queue.take()
                if (!running.get()) break
                if (!waitWhilePaused()) break

                activeMediaId = job.mediaId
                states[job.mediaId] = "processing"
                emitStatus()
                try { onProxyProgress(job.mediaId, 1) } catch (_: Exception) {}

                val sourceHandle = MediaStorageHelper.openResolvedMedia(mediaDir, job.fileName, job.mediaId)
                if (sourceHandle == null) {
                    states[job.mediaId] = "error"
                    failedCount.incrementAndGet()
                    queuedOrActiveIds.remove(job.mediaId)
                    activeMediaId = null
                    emitStatus()
                    val msg = "File video asli tidak ditemukan atau izin baca hilang"
                    NativeRuntimeLogStore.log("proxy", "error", "Proxy gagal (${job.mediaId}): $msg", "VideoProxyWorker")
                    try { onProxyError(job.mediaId, msg) } catch (_: Exception) {}
                    continue
                }

                val proxyName = proxyFileNameForId(job.mediaId)
                val finalFile = File(mediaDir, proxyName)
                val tmpFile = File(mediaDir, "${proxyName}.tmp")
                if (tmpFile.exists()) {
                    try { tmpFile.delete() } catch (_: Exception) {}
                }

                val outcome = try {
                    transcodeSurfaceToSurface(sourceHandle, tmpFile, job.mediaId, job.durationMs)
                } finally {
                    try { sourceHandle.close() } catch (_: Exception) {}
                }
                val result = outcome.result
                if (outcome.requeuePaused && running.get()) {
                    try { tmpFile.delete() } catch (_: Exception) {}
                    activeMediaId = null
                    states[job.mediaId] = "queued"
                    emitStatus()
                    if (!waitWhilePaused()) {
                        queuedOrActiveIds.remove(job.mediaId)
                        break
                    }
                    queue.offer(job)
                    continue
                }
                if (result != null && running.get() && tmpFile.exists() && tmpFile.length() > 1024L) {
                    if (finalFile.exists()) finalFile.delete()
                    if (tmpFile.renameTo(finalFile)) {
                        states[job.mediaId] = "ready"
                        completedCount.incrementAndGet()
                        if (result.usedHardwareDecoder) hwTranscodeCount.incrementAndGet()
                        MediaStorageHelper.updateProxyFileForMedia(job.mediaId, proxyName)
                        try { onProxyProgress(job.mediaId, 100) } catch (_: Exception) {}
                        onProxyReady(
                            job.mediaId,
                            buildReadyJson(
                                job.mediaId,
                                proxyName,
                                result.displayWidth,
                                result.displayHeight,
                                finalFile.length(),
                                result.usedHardwareDecoder
                            )
                        )
                    } else {
                        tmpFile.delete()
                        states[job.mediaId] = "error"
                        failedCount.incrementAndGet()
                        val msg = "Gagal menyimpan file proxy ke penyimpanan"
                        NativeRuntimeLogStore.log("proxy", "error", "Proxy gagal (${job.mediaId}): $msg", "VideoProxyWorker")
                        try { onProxyError(job.mediaId, msg) } catch (_: Exception) {}
                    }
                } else {
                    try { tmpFile.delete() } catch (_: Exception) {}
                    states[job.mediaId] = "error"
                    failedCount.incrementAndGet()
                    val msg = outcome.errorReason ?: "Transkode proxy tidak menghasilkan frame"
                    NativeRuntimeLogStore.log("proxy", "error", "Proxy gagal (${job.mediaId}): $msg", "VideoProxyWorker")
                    try { onProxyError(job.mediaId, msg) } catch (_: Exception) {}
                }
            } catch (_: InterruptedException) {
                break
            } catch (t: Exception) {
                failedCount.incrementAndGet()
                val errId = activeMediaId
                if (!errId.isNullOrBlank()) {
                    states[errId] = "error"
                    val msg = t.message?.takeIf { it.isNotBlank() } ?: "Error proxy worker (${t.javaClass.simpleName})"
                    NativeRuntimeLogStore.log("proxy", "error", "Proxy gagal ($errId): $msg", "VideoProxyWorker")
                    try { onProxyError(errId, msg) } catch (_: Exception) {}
                }
            } finally {
                activeMediaId?.let { queuedOrActiveIds.remove(it) }
                activeMediaId = null
                emitStatus()
            }
        }
    }

    private fun buildReadyJson(
        mediaId: String,
        proxyFileName: String,
        proxyWidth: Int,
        proxyHeight: Int,
        sizeBytes: Long,
        hwDecoded: Boolean
    ): JSONObject {
        return JSONObject().apply {
            put("mediaId", mediaId)
            put("proxyFileName", proxyFileName)
            put("proxyUrl", "https://${MediaStorageHelper.APP_HOST}/media/$proxyFileName")
            put("proxyWidth", proxyWidth)
            put("proxyHeight", proxyHeight)
            put("proxySizeBytes", sizeBytes)
            put("proxyHwAccelerated", hwDecoded)
            put("proxyStatus", "ready")
        }
    }

    private fun probeVideoDisplaySize(file: File): Pair<Int, Int>? {
        val mmr = MediaMetadataRetriever()
        return try {
            mmr.setDataSource(file.absolutePath)
            var w = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: return null
            var h = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: return null
            val rot = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            if (rot == 90 || rot == 270) {
                val tmp = w; w = h; h = tmp
            }
            w to h
        } catch (_: Exception) {
            null
        } finally {
            try { mmr.release() } catch (_: Exception) {}
        }
    }

    private data class TranscodeResult(
        val displayWidth: Int,
        val displayHeight: Int,
        val usedHardwareDecoder: Boolean
    )

    private data class TranscodeOutcome(
        val result: TranscodeResult? = null,
        val errorReason: String? = null,
        val requeuePaused: Boolean = false
    )

    private fun transcodeSurfaceToSurface(
        sourceHandle: MediaStorageHelper.ResolvedMediaHandle,
        outFile: File,
        mediaId: String = "",
        durationMsHint: Long = 0L
    ): TranscodeOutcome {
        var extractor: MediaExtractor? = null
        var decoder: MediaCodec? = null
        var encoder: MediaCodec? = null
        var muxer: MediaMuxer? = null
        var eglHelper: SurfaceTranscodeEgl? = null
        var callbackThread: HandlerThread? = null
        var decoderSurface: Surface? = null
        var surfaceTexture: SurfaceTexture? = null
        var muxerStarted = false

        try {
            extractor = MediaExtractor()
            sourceHandle.setDataSource(extractor)

            var videoTrack = -1
            var srcFormat: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("video/")) {
                    videoTrack = i
                    srcFormat = fmt
                    break
                }
            }
            if (videoTrack < 0 || srcFormat == null) {
                return TranscodeOutcome(errorReason = "Track video tidak ditemukan di dalam file")
            }
            extractor.selectTrack(videoTrack)

            val srcMime = srcFormat.getString(MediaFormat.KEY_MIME)
                ?: return TranscodeOutcome(errorReason = "Tipe codec video tidak dikenali")
            val rawW = if (srcFormat.containsKey(MediaFormat.KEY_WIDTH)) srcFormat.getInteger(MediaFormat.KEY_WIDTH) else 1280
            val rawH = if (srcFormat.containsKey(MediaFormat.KEY_HEIGHT)) srcFormat.getInteger(MediaFormat.KEY_HEIGHT) else 720
            var durationUs = if (srcFormat.containsKey(MediaFormat.KEY_DURATION)) {
                try { srcFormat.getLong(MediaFormat.KEY_DURATION) } catch (_: Exception) { 0L }
            } else 0L
            if (durationUs <= 0L && durationMsHint > 0L) {
                durationUs = durationMsHint * 1000L
            }
            var rotation = if (srcFormat.containsKey(MediaFormat.KEY_ROTATION)) {
                try { srcFormat.getInteger(MediaFormat.KEY_ROTATION) } catch (_: Exception) { 0 }
            } else 0
            if (rotation == 0 || durationUs <= 0L) {
                val mmr = MediaMetadataRetriever()
                try {
                    sourceHandle.setDataSource(mmr)
                    if (rotation == 0) {
                        rotation = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
                    }
                    if (durationUs <= 0L) {
                        val ms = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                        if (ms > 0L) durationUs = ms * 1000L
                    }
                } catch (_: Exception) {
                } finally {
                    try { mmr.release() } catch (_: Exception) {}
                }
            }

            val (encW, encH) = computeProxyDimensions(rawW, rawH)

            // 1. Configure H.264 encoder with Surface input (hardware -> default -> software fallback)
            val hwEncName = findBestCodecName(MediaFormat.MIMETYPE_VIDEO_AVC, isEncoder = true, wantHardware = true)
            val swEncName = findBestCodecName(MediaFormat.MIMETYPE_VIDEO_AVC, isEncoder = true, wantHardware = false)
            val encCandidates = listOfNotNull(
                hwEncName to PROXY_BITRATE_BPS,
                null to PROXY_BITRATE_BPS,
                swEncName to min(PROXY_BITRATE_BPS, 1_000_000)
            )
            var encoderInputSurface: Surface? = null
            var lastEncErr: String? = null
            for ((candName, bitrate) in encCandidates) {
                var cand: MediaCodec? = null
                try {
                    val encFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, encW, encH).apply {
                        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                        setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
                        setInteger(MediaFormat.KEY_FRAME_RATE, PROXY_TARGET_FPS)
                        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            setInteger(MediaFormat.KEY_PRIORITY, 1)
                        }
                    }
                    cand = if (candName != null) MediaCodec.createByCodecName(candName)
                    else MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
                    cand.configure(encFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                    encoderInputSurface = cand.createInputSurface()
                    cand.start()
                    encoder = cand
                    break
                } catch (e: Exception) {
                    lastEncErr = e.message ?: e.javaClass.simpleName
                    try { encoderInputSurface?.release() } catch (_: Exception) {}
                    encoderInputSurface = null
                    try { cand?.release() } catch (_: Exception) {}
                }
            }
            val activeEncoder = encoder
                ?: return TranscodeOutcome(errorReason = "Encoder H.264 (${encW}×${encH}) gagal: ${lastEncErr ?: "tidak didukung"}")
            val activeEncoderSurface = encoderInputSurface
                ?: return TranscodeOutcome(errorReason = "Input surface encoder proxy tidak tersedia")

            // 2. Setup EGL + OES SurfaceTexture on worker thread
            try {
                eglHelper = SurfaceTranscodeEgl(activeEncoderSurface, encW, encH)
                eglHelper.makeCurrent()
            } catch (e: Exception) {
                return TranscodeOutcome(errorReason = "Inisialisasi GPU EGL proxy gagal: ${e.message ?: e.javaClass.simpleName}")
            }

            callbackThread = HandlerThread("MF-ProxyStCallback").apply { start() }
            val callbackHandler = Handler(callbackThread.looper)
            val frameSyncLock = Object()
            var frameAvailable = false

            val st = SurfaceTexture(eglHelper.oesTextureId)
            surfaceTexture = st
            st.setOnFrameAvailableListener({
                synchronized(frameSyncLock) {
                    frameAvailable = true
                    frameSyncLock.notifyAll()
                }
            }, callbackHandler)
            decoderSurface = Surface(st)

            // 3. Configure hardware-preferred decoder -> SurfaceTexture
            var usedHwDecoder = false
            val hwDecName = findBestCodecName(srcMime, isEncoder = false, wantHardware = true)
            val swDecName = findBestCodecName(srcMime, isEncoder = false, wantHardware = false)
            val decCandidates = listOfNotNull(hwDecName to true, null to false, swDecName to false)
            var lastDecErr: String? = null

            for ((candName, preferHw) in decCandidates) {
                var cand: MediaCodec? = null
                try {
                    val decFmt = MediaFormat().apply {
                        setString(MediaFormat.KEY_MIME, srcMime)
                        setInteger(MediaFormat.KEY_WIDTH, rawW)
                        setInteger(MediaFormat.KEY_HEIGHT, rawH)
                        for (csd in listOf("csd-0", "csd-1", "csd-2")) {
                            if (srcFormat.containsKey(csd)) {
                                srcFormat.getByteBuffer(csd)?.let { setByteBuffer(csd, it) }
                            }
                        }
                        if (srcFormat.containsKey(MediaFormat.KEY_FRAME_RATE)) {
                            try { setInteger(MediaFormat.KEY_FRAME_RATE, srcFormat.getInteger(MediaFormat.KEY_FRAME_RATE)) } catch (_: Exception) {}
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            setInteger(MediaFormat.KEY_PRIORITY, 1)
                        }
                    }
                    cand = if (candName != null) MediaCodec.createByCodecName(candName) else MediaCodec.createDecoderByType(srcMime)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && preferHw) {
                        try {
                            val caps = cand.codecInfo.getCapabilitiesForType(srcMime)
                            if (caps?.isFeatureSupported(MediaCodecInfo.CodecCapabilities.FEATURE_LowLatency) == true) {
                                decFmt.setInteger(MediaFormat.KEY_LOW_LATENCY, 1)
                            }
                        } catch (_: Exception) {}
                    }
                    cand.configure(decFmt, decoderSurface, null, 0)
                    cand.start()
                    usedHwDecoder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        cand.codecInfo.isHardwareAccelerated
                    } else {
                        !cand.name.startsWith("OMX.google.", ignoreCase = true) &&
                            !cand.name.startsWith("c2.android.", ignoreCase = true)
                    }
                    decoder = cand
                    break
                } catch (e: Exception) {
                    lastDecErr = e.message ?: e.javaClass.simpleName
                    try { cand?.release() } catch (_: Exception) {}
                }
            }
            val activeDecoder = decoder
                ?: return TranscodeOutcome(errorReason = "Decoder $srcMime (${rawW}×${rawH}) gagal: ${lastDecErr ?: "codec tidak tersedia"}")

            // 4. Muxer (preserve source rotation cleanly in container metadata)
            val m = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = m
            if (rotation == 90 || rotation == 180 || rotation == 270) {
                m.setOrientationHint(rotation)
            }

            var trackIndex = -1
            val decInfo = MediaCodec.BufferInfo()
            val encInfo = MediaCodec.BufferInfo()
            var inputDone = false
            var decodeDone = false
            var encodeDone = false
            var signalEosSent = false
            var lastEncodedPtsUs = -1L
            var renderedFrames = 0
            val texMatrix = FloatArray(16)
            var lastProgressMs = android.os.SystemClock.elapsedRealtime()
            var lastPctReported = 1
            var lastPctEmitMs = 0L

            while (running.get() && !encodeDone) {
                if (isExporting) {
                    return TranscodeOutcome(requeuePaused = true)
                }
                if (isPaused()) {
                    // Release HW encoder/decoder immediately instead of holding codec slots while preview plays
                    return TranscodeOutcome(requeuePaused = true)
                }
                if (android.os.SystemClock.elapsedRealtime() - lastProgressMs > 30_000L) {
                    return TranscodeOutcome(errorReason = "Timeout 30 detik menunggu frame decoder ($srcMime)")
                }

                // Feed decoder input
                if (!inputDone) {
                    val inIdx = activeDecoder.dequeueInputBuffer(5_000)
                    if (inIdx >= 0) {
                        lastProgressMs = android.os.SystemClock.elapsedRealtime()
                        val buf = activeDecoder.getInputBuffer(inIdx)
                        if (buf != null) {
                            val sampleSize = extractor.readSampleData(buf, 0)
                            if (sampleSize < 0) {
                                activeDecoder.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                inputDone = true
                            } else {
                                val pts = extractor.sampleTime
                                activeDecoder.queueInputBuffer(inIdx, 0, sampleSize, pts, 0)
                                extractor.advance()
                            }
                        }
                    }
                }

                // Drain decoder output -> GL OES -> Encoder Surface
                if (!decodeDone) {
                    val outIdx = activeDecoder.dequeueOutputBuffer(decInfo, 5_000)
                    if (outIdx >= 0) {
                        lastProgressMs = android.os.SystemClock.elapsedRealtime()
                        val isEos = (decInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                        val hasFrame = decInfo.size > 0
                        val ptsUs = max(0L, decInfo.presentationTimeUs)
                        val shouldEncodeFrame = hasFrame && (
                            lastEncodedPtsUs < 0L ||
                                (ptsUs - lastEncodedPtsUs) >= PROXY_MIN_FRAME_INTERVAL_US
                            )

                        if (shouldEncodeFrame) {
                            synchronized(frameSyncLock) { frameAvailable = false }
                            activeDecoder.releaseOutputBuffer(outIdx, true)
                            var gotFrame = false
                            synchronized(frameSyncLock) {
                                val deadline = System.currentTimeMillis() + 500L
                                while (!frameAvailable && running.get()) {
                                    val rem = deadline - System.currentTimeMillis()
                                    if (rem <= 0L) break
                                    frameSyncLock.wait(rem)
                                }
                                gotFrame = frameAvailable
                                frameAvailable = false
                            }
                            if (gotFrame) {
                                eglHelper.makeCurrent()
                                st.updateTexImage()
                                st.getTransformMatrix(texMatrix)
                                eglHelper.drawOesQuad(texMatrix)
                                eglHelper.setPresentationTime(ptsUs * 1000L)
                                eglHelper.swapBuffers()
                                lastEncodedPtsUs = ptsUs
                                renderedFrames++
                                if (mediaId.isNotEmpty()) {
                                    val nowMs = android.os.SystemClock.elapsedRealtime()
                                    val pct = computeTranscodePercent(ptsUs, durationUs, renderedFrames)
                                    if (pct > lastPctReported && (pct - lastPctReported >= 1 || nowMs - lastPctEmitMs >= 140L)) {
                                        lastPctReported = pct
                                        lastPctEmitMs = nowMs
                                        try { onProxyProgress(mediaId, pct) } catch (_: Exception) {}
                                    }
                                }
                            }
                        } else {
                            activeDecoder.releaseOutputBuffer(outIdx, false)
                        }

                        if (isEos) {
                            decodeDone = true
                            if (!signalEosSent) {
                                activeEncoder.signalEndOfInputStream()
                                signalEosSent = true
                            }
                        }
                    }
                }

                // Drain encoder output -> MediaMuxer
                while (true) {
                    val encIdx = activeEncoder.dequeueOutputBuffer(encInfo, if (decodeDone) 5_000 else 0)
                    if (encIdx == MediaCodec.INFO_TRY_AGAIN_LATER) {
                        break
                    } else if (encIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        lastProgressMs = android.os.SystemClock.elapsedRealtime()
                        if (trackIndex < 0) {
                            trackIndex = m.addTrack(activeEncoder.outputFormat)
                            m.start()
                            muxerStarted = true
                        }
                    } else if (encIdx >= 0) {
                        lastProgressMs = android.os.SystemClock.elapsedRealtime()
                        val encoded = activeEncoder.getOutputBuffer(encIdx)
                        if (encoded != null && (encInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && encInfo.size > 0 && muxerStarted && trackIndex >= 0) {
                            encoded.position(encInfo.offset)
                            encoded.limit(encInfo.offset + encInfo.size)
                            m.writeSampleData(trackIndex, encoded, encInfo)
                        }
                        val encEos = (encInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                        activeEncoder.releaseOutputBuffer(encIdx, false)
                        if (encEos) {
                            encodeDone = true
                            break
                        }
                    }
                }
            }

            if (!running.get()) {
                return TranscodeOutcome(errorReason = "Worker proxy dihentikan")
            }
            if (renderedFrames <= 0 || !muxerStarted) {
                return TranscodeOutcome(errorReason = "Transkode menghasilkan $renderedFrames frame (muxer=$muxerStarted) untuk $srcMime")
            }
            val dispW = if (rotation == 90 || rotation == 270) encH else encW
            val dispH = if (rotation == 90 || rotation == 270) encW else encH
            return TranscodeOutcome(result = TranscodeResult(dispW, dispH, usedHwDecoder))
        } catch (e: Exception) {
            val detail = e.message?.takeIf { it.isNotBlank() } ?: e.javaClass.simpleName
            return TranscodeOutcome(errorReason = "Error transkode proxy: $detail")
        } finally {
            try { decoder?.stop() } catch (_: Exception) {}
            try { decoder?.release() } catch (_: Exception) {}
            try { extractor?.release() } catch (_: Exception) {}
            try { decoderSurface?.release() } catch (_: Exception) {}
            try { surfaceTexture?.release() } catch (_: Exception) {}
            try { callbackThread?.quitSafely() } catch (_: Exception) {}
            try { encoder?.stop() } catch (_: Exception) {}
            try { encoder?.release() } catch (_: Exception) {}
            try { eglHelper?.release() } catch (_: Exception) {}
            try { if (muxerStarted) muxer?.stop() } catch (_: Exception) {}
            try { muxer?.release() } catch (_: Exception) {}
        }
    }

    private class SurfaceTranscodeEgl(
        private val encoderSurface: Surface,
        private val width: Int,
        private val height: Int
    ) {
        private var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
        private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
        private var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE
        private var program = 0
        var oesTextureId = 0
            private set
        private var aPosHandle = 0
        private var aUvHandle = 0
        private var uTexHandle = 0
        private var uTexMatHandle = 0

        private val quadBuffer: FloatBuffer

        init {
            // Standard OpenGL quad (posX, posY, u, v) matching SurfaceTexture.getTransformMatrix
            val quadData = floatArrayOf(
                -1f, -1f, 0f, 0f,
                 1f, -1f, 1f, 0f,
                -1f,  1f, 0f, 1f,
                 1f,  1f, 1f, 1f
            )
            quadBuffer = ByteBuffer.allocateDirect(quadData.size * 4)
                .order(ByteOrder.nativeOrder())
                .asFloatBuffer()
                .put(quadData)
                .apply { position(0) }

            initEgl()
            makeCurrent()
            initGl()
        }

        private fun initEgl() {
            val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            check(display !== EGL14.EGL_NO_DISPLAY) { "EGL display unavailable" }
            val vers = IntArray(2)
            check(EGL14.eglInitialize(display, vers, 0, vers, 1)) { "EGL init failed" }
            eglDisplay = display

            val attribs = intArrayOf(
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
                EGL14.EGL_RED_SIZE, 8,
                EGL14.EGL_GREEN_SIZE, 8,
                EGL14.EGL_BLUE_SIZE, 8,
                EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                0x3142, 1, // EGL_RECORDABLE_ANDROID
                EGL14.EGL_NONE
            )
            val fallback = intArrayOf(
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
                EGL14.EGL_RED_SIZE, 8,
                EGL14.EGL_GREEN_SIZE, 8,
                EGL14.EGL_BLUE_SIZE, 8,
                EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                EGL14.EGL_NONE
            )
            val configs = arrayOfNulls<EGLConfig>(1)
            val num = IntArray(1)
            if (!EGL14.eglChooseConfig(display, attribs, 0, configs, 0, 1, num, 0) || num[0] <= 0 || configs[0] == null) {
                check(EGL14.eglChooseConfig(display, fallback, 0, configs, 0, 1, num, 0) && num[0] > 0 && configs[0] != null) {
                    "No EGLConfig for proxy transcode"
                }
            }
            val cfg = configs[0]!!
            eglContext = EGL14.eglCreateContext(display, cfg, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
            check(eglContext !== EGL14.EGL_NO_CONTEXT) { "No EGLContext" }
            eglSurface = EGL14.eglCreateWindowSurface(display, cfg, encoderSurface, intArrayOf(EGL14.EGL_NONE), 0)
            check(eglSurface !== EGL14.EGL_NO_SURFACE) { "No EGLSurface" }
        }

        private fun initGl() {
            val vs = """
                attribute vec2 aPos;
                attribute vec2 aUv;
                uniform mat4 uTexMatrix;
                varying vec2 vTexCoord;
                void main() {
                    gl_Position = vec4(aPos, 0.0, 1.0);
                    vTexCoord = (uTexMatrix * vec4(aUv, 0.0, 1.0)).xy;
                }
            """.trimIndent()
            val fs = """
                #extension GL_OES_EGL_image_external : require
                precision mediump float;
                varying vec2 vTexCoord;
                uniform samplerExternalOES uTex;
                void main() {
                    gl_FragColor = texture2D(uTex, clamp(vTexCoord, 0.0, 1.0));
                }
            """.trimIndent()

            val vSh = compileShader(GLES20.GL_VERTEX_SHADER, vs)
            val fSh = compileShader(GLES20.GL_FRAGMENT_SHADER, fs)
            program = GLES20.glCreateProgram()
            GLES20.glAttachShader(program, vSh)
            GLES20.glAttachShader(program, fSh)
            GLES20.glLinkProgram(program)
            GLES20.glDeleteShader(vSh)
            GLES20.glDeleteShader(fSh)

            aPosHandle = GLES20.glGetAttribLocation(program, "aPos")
            aUvHandle = GLES20.glGetAttribLocation(program, "aUv")
            uTexHandle = GLES20.glGetUniformLocation(program, "uTex")
            uTexMatHandle = GLES20.glGetUniformLocation(program, "uTexMatrix")

            val texIds = IntArray(1)
            GLES20.glGenTextures(1, texIds, 0)
            oesTextureId = texIds[0]
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTextureId)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        }

        private fun compileShader(type: Int, src: String): Int {
            val s = GLES20.glCreateShader(type)
            GLES20.glShaderSource(s, src)
            GLES20.glCompileShader(s)
            return s
        }

        fun makeCurrent() {
            if (eglDisplay !== EGL14.EGL_NO_DISPLAY && eglSurface !== EGL14.EGL_NO_SURFACE && eglContext !== EGL14.EGL_NO_CONTEXT) {
                EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)
            }
        }

        fun drawOesQuad(texMatrix: FloatArray) {
            GLES20.glViewport(0, 0, width, height)
            GLES20.glClearColor(0f, 0f, 0f, 1f)
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
            GLES20.glUseProgram(program)

            GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTextureId)
            GLES20.glUniform1i(uTexHandle, 0)
            GLES20.glUniformMatrix4fv(uTexMatHandle, 1, false, texMatrix, 0)

            quadBuffer.position(0)
            GLES20.glEnableVertexAttribArray(aPosHandle)
            GLES20.glVertexAttribPointer(aPosHandle, 2, GLES20.GL_FLOAT, false, 16, quadBuffer)
            quadBuffer.position(2)
            GLES20.glEnableVertexAttribArray(aUvHandle)
            GLES20.glVertexAttribPointer(aUvHandle, 2, GLES20.GL_FLOAT, false, 16, quadBuffer)

            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        }

        fun setPresentationTime(ptsNs: Long) {
            EGLExt.eglPresentationTimeANDROID(eglDisplay, eglSurface, ptsNs)
        }

        fun swapBuffers() {
            EGL14.eglSwapBuffers(eglDisplay, eglSurface)
        }

        fun release() {
            if (oesTextureId != 0) {
                try { GLES20.glDeleteTextures(1, intArrayOf(oesTextureId), 0) } catch (_: Exception) {}
                oesTextureId = 0
            }
            if (program != 0) {
                try { GLES20.glDeleteProgram(program) } catch (_: Exception) {}
                program = 0
            }
            if (eglDisplay !== EGL14.EGL_NO_DISPLAY) {
                try { EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT) } catch (_: Exception) {}
                if (eglSurface !== EGL14.EGL_NO_SURFACE) try { EGL14.eglDestroySurface(eglDisplay, eglSurface) } catch (_: Exception) {}
                if (eglContext !== EGL14.EGL_NO_CONTEXT) try { EGL14.eglDestroyContext(eglDisplay, eglContext) } catch (_: Exception) {}
                try { EGL14.eglReleaseThread() } catch (_: Exception) {}
                try { EGL14.eglTerminate(eglDisplay) } catch (_: Exception) {}
            }
            try { encoderSurface.release() } catch (_: Exception) {}
            eglDisplay = EGL14.EGL_NO_DISPLAY
            eglContext = EGL14.EGL_NO_CONTEXT
            eglSurface = EGL14.EGL_NO_SURFACE
        }
    }
}
