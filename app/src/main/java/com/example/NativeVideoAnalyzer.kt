package com.example

import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.os.Build
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * Hardware-accelerated native Android video frame analyzer using MediaExtractor +
 * sequential MediaCodec YUV_420_888 Luma (Y-plane) extraction on a background thread.
 * Eliminates WebView HTML5 <video> seeking and full-frame RGBA readback overhead for
 * both Video Stabilization and Multi-Point X 3D Scene Tracking.
 */
class NativeVideoAnalyzer(
    private val mediaDir: File,
    private val proxyWorker: VideoProxyWorker? = null,
    private val onProgress: (jobId: String, progress: JSONObject) -> Unit,
    private val onComplete: (jobId: String, payload: JSONObject) -> Unit,
    private val onError: (jobId: String, errorMsg: String) -> Unit
) {
    private val executor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "MF-NativeAnalyzer").apply { isDaemon = true }
    }
    private val cancelledJobs = ConcurrentHashMap<String, AtomicBoolean>()

    fun cancel(jobId: String) {
        cancelledJobs[jobId]?.set(true)
    }

    fun release() {
        cancelledJobs.values.forEach { it.set(true) }
        executor.shutdownNow()
    }

    companion object {
        fun secondsToMicros(seconds: Double): Long {
            if (!seconds.isFinite()) return 0L
            return max(0L, (seconds * 1_000_000.0).roundToLong())
        }
    }

    fun startStabilizerJob(params: JSONObject): Boolean {
        val jobId = params.optString("jobId", "").trim()
        if (jobId.isEmpty() || executor.isShutdown) return false
        val cancelFlag = AtomicBoolean(false)
        cancelledJobs[jobId] = cancelFlag

        return try {
            executor.submit {
                try {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
                } catch (_: Exception) {}
                proxyWorker?.setAnalysisActive(true)
                try {
                    val res = runStabilizerInternal(jobId, params, cancelFlag)
                    if (cancelFlag.get()) {
                        onError(jobId, "Stabilization cancelled")
                    } else {
                        onComplete(jobId, res)
                    }
                } catch (e: Exception) {
                    val msg = if (cancelFlag.get()) "Stabilization cancelled" else (e.message ?: "native_stabilizer_failed")
                    onError(jobId, msg)
                } finally {
                    cancelledJobs.remove(jobId)
                    proxyWorker?.setAnalysisActive(false)
                }
            }
            true
        } catch (_: Exception) {
            cancelledJobs.remove(jobId)
            false
        }
    }

    fun startSceneTrackJob(params: JSONObject): Boolean {
        val jobId = params.optString("jobId", "").trim()
        if (jobId.isEmpty() || executor.isShutdown) return false
        val cancelFlag = AtomicBoolean(false)
        cancelledJobs[jobId] = cancelFlag

        return try {
            executor.submit {
                try {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
                } catch (_: Exception) {}
                proxyWorker?.setAnalysisActive(true)
                try {
                    val res = runSceneTrackInternal(jobId, params, cancelFlag)
                    if (cancelFlag.get()) {
                        onError(jobId, "Tracking cancelled")
                    } else {
                        onComplete(jobId, res)
                    }
                } catch (e: Exception) {
                    val msg = if (cancelFlag.get()) "Tracking cancelled" else (e.message ?: "native_tracking_failed")
                    onError(jobId, msg)
                } finally {
                    cancelledJobs.remove(jobId)
                    proxyWorker?.setAnalysisActive(false)
                }
            }
            true
        } catch (_: Exception) {
            cancelledJobs.remove(jobId)
            false
        }
    }

    fun startPointTrackJob(params: JSONObject): Boolean {
        val jobId = params.optString("jobId", "").trim()
        if (jobId.isEmpty() || executor.isShutdown) return false
        val cancelFlag = AtomicBoolean(false)
        cancelledJobs[jobId] = cancelFlag

        return try {
            executor.submit {
                try {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
                } catch (_: Exception) {}
                proxyWorker?.setAnalysisActive(true)
                try {
                    val res = runPointTrackInternal(jobId, params, cancelFlag)
                    if (cancelFlag.get()) {
                        onError(jobId, "Tracking cancelled")
                    } else {
                        onComplete(jobId, res)
                    }
                } catch (e: Exception) {
                    val msg = if (cancelFlag.get()) "Tracking cancelled" else (e.message ?: "native_point_tracking_failed")
                    onError(jobId, msg)
                } finally {
                    cancelledJobs.remove(jobId)
                    proxyWorker?.setAnalysisActive(false)
                }
            }
            true
        } catch (_: Exception) {
            cancelledJobs.remove(jobId)
            false
        }
    }

    fun startDetectFeaturesJob(params: JSONObject): Boolean {
        val jobId = params.optString("jobId", "").trim()
        if (jobId.isEmpty() || executor.isShutdown) return false
        val cancelFlag = AtomicBoolean(false)
        cancelledJobs[jobId] = cancelFlag

        return try {
            executor.submit {
                try {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
                } catch (_: Exception) {}
                proxyWorker?.setAnalysisActive(true)
                try {
                    val res = runDetectFeaturesInternal(params, cancelFlag)
                    if (cancelFlag.get()) {
                        onError(jobId, "Feature detection cancelled")
                    } else {
                        onComplete(jobId, res)
                    }
                } catch (e: Exception) {
                    val msg = if (cancelFlag.get()) "Feature detection cancelled" else (e.message ?: "native_detect_features_failed")
                    onError(jobId, msg)
                } finally {
                    cancelledJobs.remove(jobId)
                    proxyWorker?.setAnalysisActive(false)
                }
            }
            true
        } catch (_: Exception) {
            cancelledJobs.remove(jobId)
            false
        }
    }

    fun startPlanarTrackJob(params: JSONObject): Boolean {
        val jobId = params.optString("jobId", "").trim()
        if (jobId.isEmpty() || executor.isShutdown) return false
        val cancelFlag = AtomicBoolean(false)
        cancelledJobs[jobId] = cancelFlag

        return try {
            executor.submit {
                try {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
                } catch (_: Exception) {}
                proxyWorker?.setAnalysisActive(true)
                try {
                    val res = runPlanarTrackInternal(jobId, params, cancelFlag)
                    if (cancelFlag.get()) {
                        onError(jobId, "Planar tracking cancelled")
                    } else {
                        onComplete(jobId, res)
                    }
                } catch (e: Exception) {
                    val msg = if (cancelFlag.get()) "Planar tracking cancelled" else (e.message ?: "native_planar_tracking_failed")
                    onError(jobId, msg)
                } finally {
                    cancelledJobs.remove(jobId)
                    proxyWorker?.setAnalysisActive(false)
                }
            }
            true
        } catch (_: Exception) {
            cancelledJobs.remove(jobId)
            false
        }
    }

    private fun resolveVideoHandle(params: JSONObject): Pair<MediaStorageHelper.ResolvedMediaHandle, Boolean> {
        val mediaId = params.optString("mediaId", "").trim()
        val proxyName = params.optString("proxyFileName", "").trim()
        val origName = params.optString("fileName", "").trim()

        // Prefer lightweight proxy resolution for fast, low-memory OpenCV analysis when available
        if (proxyName.isNotEmpty()) {
            val pf = File(mediaDir, File(proxyName).name)
            if (pf.exists() && pf.isFile && pf.length() > 1024L) {
                return MediaStorageHelper.ResolvedMediaHandle(pf.name, pf, null, pf.length(), isProxy = true) to true
            }
        }
        if (origName.isNotEmpty() || mediaId.isNotEmpty()) {
            val h = MediaStorageHelper.openResolvedMedia(
                mediaDir,
                origName,
                mediaId,
                allowProxyFallback = true,
                preferProxy = true
            )
            if (h != null) return h to h.isProxy
        }
        throw IllegalStateException("native_file_unavailable")
    }

    private fun probeVideoRotation(
        handle: MediaStorageHelper.ResolvedMediaHandle,
        trackFormat: MediaFormat
    ): Int {
        val fmtRot = if (trackFormat.containsKey(MediaFormat.KEY_ROTATION)) {
            trackFormat.getInteger(MediaFormat.KEY_ROTATION)
        } else 0
        if (fmtRot != 0) return ((fmtRot % 360) + 360) % 360

        val mmr = MediaMetadataRetriever()
        return try {
            handle.setDataSource(mmr)
            val raw = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            ((raw % 360) + 360) % 360
        } catch (_: Exception) {
            0
        } finally {
            try { mmr.release() } catch (_: Exception) {}
        }
    }

    private fun buildOffsetLut(
        aw: Int,
        ah: Int,
        rawW: Int,
        rawH: Int,
        originX: Int,
        originY: Int,
        rowStride: Int,
        pixStride: Int,
        rotationDeg: Int
    ): IntArray {
        val lut = IntArray(aw * ah)
        val safeRawW = max(1, rawW)
        val safeRawH = max(1, rawH)
        val invAw = 1f / max(1, aw)
        val invAh = 1f / max(1, ah)
        for (oy in 0 until ah) {
            val ny = (oy + 0.5f) * invAh
            val rowOff = oy * aw
            for (ox in 0 until aw) {
                val nx = (ox + 0.5f) * invAw
                val rx: Int
                val ry: Int
                when (rotationDeg) {
                    90 -> {
                        rx = (ny * safeRawW).toInt().coerceIn(0, safeRawW - 1)
                        ry = ((1f - nx) * safeRawH).toInt().coerceIn(0, safeRawH - 1)
                    }
                    180 -> {
                        rx = ((1f - nx) * safeRawW).toInt().coerceIn(0, safeRawW - 1)
                        ry = ((1f - ny) * safeRawH).toInt().coerceIn(0, safeRawH - 1)
                    }
                    270 -> {
                        rx = ((1f - ny) * safeRawW).toInt().coerceIn(0, safeRawW - 1)
                        ry = (nx * safeRawH).toInt().coerceIn(0, safeRawH - 1)
                    }
                    else -> {
                        rx = (nx * safeRawW).toInt().coerceIn(0, safeRawW - 1)
                        ry = (ny * safeRawH).toInt().coerceIn(0, safeRawH - 1)
                    }
                }
                lut[rowOff + ox] = (originY + ry) * rowStride + (originX + rx) * pixStride
            }
        }
        return lut
    }

    private fun extractDownsampledLuma(
        image: Image,
        aw: Int,
        ah: Int,
        rotationDeg: Int,
        outGray: FloatArray,
        cachedLut: IntArray? = null,
        cachedLutKey: LongArray? = null
    ) {
        val plane = image.planes[0]
        val buf = plane.buffer
        val rowStride = plane.rowStride
        val pixStride = plane.pixelStride
        val crop = image.cropRect
        val rawW = max(1, crop.width())
        val rawH = max(1, crop.height())
        val left = crop.left
        val top = crop.top
        val cap = buf.limit()

        val key = (rawW.toLong() shl 42) or (rawH.toLong() shl 28) or (rowStride.toLong() shl 12) or (pixStride.toLong() shl 4) or (left.toLong() shl 20) or top.toLong()
        val lut = if (cachedLut != null && cachedLutKey != null && cachedLutKey[0] == key) {
            cachedLut
        } else {
            val fresh = buildOffsetLut(aw, ah, rawW, rawH, left, top, rowStride, pixStride, rotationDeg)
            if (cachedLut != null && cachedLutKey != null && fresh.size == cachedLut.size) {
                System.arraycopy(fresh, 0, cachedLut, 0, fresh.size)
                cachedLutKey[0] = key
                cachedLut
            } else fresh
        }

        val count = aw * ah
        for (i in 0 until count) {
            val pos = lut[i]
            outGray[i] = if (pos in 0 until cap) (buf.get(pos).toInt() and 0xFF).toFloat() else 0f
        }
    }

    private fun extractLumaFromByteBuffer(
        buf: ByteBuffer,
        format: MediaFormat,
        aw: Int,
        ah: Int,
        rotationDeg: Int,
        outGray: FloatArray,
        infoOffset: Int = 0
    ) {
        val rawW = max(1, format.getInteger(MediaFormat.KEY_WIDTH))
        val rawH = max(1, format.getInteger(MediaFormat.KEY_HEIGHT))
        val cropL = if (format.containsKey("crop-left")) {
            format.getInteger("crop-left").coerceIn(0, rawW - 1)
        } else 0
        val cropT = if (format.containsKey("crop-top")) {
            format.getInteger("crop-top").coerceIn(0, rawH - 1)
        } else 0
        val cropR = if (format.containsKey("crop-right")) {
            format.getInteger("crop-right").coerceIn(cropL, rawW - 1)
        } else (rawW - 1)
        val cropB = if (format.containsKey("crop-bottom")) {
            format.getInteger("crop-bottom").coerceIn(cropT, rawH - 1)
        } else (rawH - 1)
        val cropW = max(1, cropR - cropL + 1)
        val cropH = max(1, cropB - cropT + 1)
        val stride = if (format.containsKey(MediaFormat.KEY_STRIDE)) {
            max(rawW, format.getInteger(MediaFormat.KEY_STRIDE))
        } else rawW
        val sliceH = if (format.containsKey("slice-height")) {
            max(rawH, format.getInteger("slice-height"))
        } else rawH
        val basePos = max(buf.position(), infoOffset)
        val cap = buf.limit()
        val yLimit = min(cap, basePos + sliceH * stride)
        val invAw = 1f / max(1, aw)
        val invAh = 1f / max(1, ah)

        for (oy in 0 until ah) {
            val outRow = oy * aw
            val ny = (oy + 0.5f) * invAh
            for (ox in 0 until aw) {
                val nx = (ox + 0.5f) * invAw
                val rx: Int
                val ry: Int
                when (rotationDeg) {
                    90 -> {
                        rx = (ny * cropW).toInt().coerceIn(0, cropW - 1)
                        ry = ((1f - nx) * cropH).toInt().coerceIn(0, cropH - 1)
                    }
                    180 -> {
                        rx = ((1f - nx) * cropW).toInt().coerceIn(0, cropW - 1)
                        ry = ((1f - ny) * cropH).toInt().coerceIn(0, cropH - 1)
                    }
                    270 -> {
                        rx = ((1f - ny) * cropW).toInt().coerceIn(0, cropW - 1)
                        ry = (nx * cropH).toInt().coerceIn(0, cropH - 1)
                    }
                    else -> {
                        rx = (nx * cropW).toInt().coerceIn(0, cropW - 1)
                        ry = (ny * cropH).toInt().coerceIn(0, cropH - 1)
                    }
                }
                val pos = basePos + (cropT + ry) * stride + (cropL + rx)
                outGray[outRow + ox] = if (pos in basePos until yLimit) (buf.get(pos).toInt() and 0xFF).toFloat() else 0f
            }
        }
    }

    private fun mapOutToRaw(
        ox: Int,
        oy: Int,
        aw: Int,
        ah: Int,
        rawW: Int,
        rawH: Int,
        rotationDeg: Int
    ): Pair<Int, Int> {
        val nx = (ox + 0.5f) / max(1, aw)
        val ny = (oy + 0.5f) / max(1, ah)
        val rx: Int
        val ry: Int
        when (rotationDeg) {
            90 -> {
                rx = (ny * rawW).toInt().coerceIn(0, rawW - 1)
                ry = ((1f - nx) * rawH).toInt().coerceIn(0, rawH - 1)
            }
            180 -> {
                rx = ((1f - nx) * rawW).toInt().coerceIn(0, rawW - 1)
                ry = ((1f - ny) * rawH).toInt().coerceIn(0, rawH - 1)
            }
            270 -> {
                rx = ((1f - ny) * rawW).toInt().coerceIn(0, rawW - 1)
                ry = (nx * rawH).toInt().coerceIn(0, rawH - 1)
            }
            else -> {
                rx = (nx * rawW).toInt().coerceIn(0, rawW - 1)
                ry = (ny * rawH).toInt().coerceIn(0, rawH - 1)
            }
        }
        return rx to ry
    }

    private fun sampleColorHex(
        image: Image?,
        ax: Float,
        ay: Float,
        aw: Int,
        ah: Int,
        rotationDeg: Int
    ): String {
        if (image == null || image.planes.size < 3) return "#A3FF12"
        return try {
            val crop = image.cropRect
            val rawW = max(1, crop.width())
            val rawH = max(1, crop.height())
            val (rx, ry) = mapOutToRaw(ax.roundToInt().coerceIn(0, aw - 1), ay.roundToInt().coerceIn(0, ah - 1), aw, ah, rawW, rawH, rotationDeg)
            val sx = crop.left + rx
            val sy = crop.top + ry

            val yPlane = image.planes[0]
            val uPlane = image.planes[1]
            val vPlane = image.planes[2]

            val yPos = sy * yPlane.rowStride + sx * yPlane.pixelStride
            val uvX = sx / 2
            val uvY = sy / 2
            val uPos = uvY * uPlane.rowStride + uvX * uPlane.pixelStride
            val vPos = uvY * vPlane.rowStride + uvX * vPlane.pixelStride

            val yVal = (yPlane.buffer.get(yPos).toInt() and 0xFF).toFloat()
            val uVal = (uPlane.buffer.get(uPos).toInt() and 0xFF) - 128f
            val vVal = (vPlane.buffer.get(vPos).toInt() and 0xFF) - 128f

            val r = (yVal + 1.402f * vVal).roundToInt().coerceIn(0, 255)
            val g = (yVal - 0.344136f * uVal - 0.714136f * vVal).roundToInt().coerceIn(0, 255)
            val b = (yVal + 1.772f * uVal).roundToInt().coerceIn(0, 255)
            String.format("#%02X%02X%02X", r, g, b)
        } catch (_: Exception) {
            "#A3FF12"
        }
    }

    private fun openConfiguredDecoder(extractor: MediaExtractor, trackIdx: Int, mime: String): MediaCodec {
        val hwName = VideoProxyWorker.findBestCodecName(mime, isEncoder = false, wantHardware = true)
        val swName = VideoProxyWorker.findBestCodecName(mime, isEncoder = false, wantHardware = false)
        val attempts = listOf(
            Triple(hwName, true, true),    // 1: preferred HW codec + YUV420Flexible + latency hints
            Triple(null, true, false),     // 2: default codec + YUV420Flexible only
            Triple(swName, true, false),   // 3: explicit SW codec + YUV420Flexible (when HW pool full)
            Triple(swName, false, false),  // 4: explicit SW codec + raw container format
            Triple(null, false, false)     // 5: default codec + unmodified container format
        )
        var lastErr: Exception? = null
        for ((codecName, forceYuv, applyHints) in attempts) {
            var cand: MediaCodec? = null
            try {
                val fmt = extractor.getTrackFormat(trackIdx)
                if (forceYuv) {
                    fmt.setInteger(
                        MediaFormat.KEY_COLOR_FORMAT,
                        MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible
                    )
                }
                if (applyHints) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        try { fmt.setInteger(MediaFormat.KEY_OPERATING_RATE, Short.MAX_VALUE.toInt()) } catch (_: Exception) {}
                        try { fmt.setInteger(MediaFormat.KEY_PRIORITY, 0) } catch (_: Exception) {}
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        try { fmt.setInteger(MediaFormat.KEY_LOW_LATENCY, 1) } catch (_: Exception) {}
                    }
                }
                cand = if (codecName != null) {
                    MediaCodec.createByCodecName(codecName)
                } else {
                    MediaCodec.createDecoderByType(mime)
                }
                cand.configure(fmt, null, null, 0)
                cand.start()
                return cand
            } catch (e: Exception) {
                lastErr = e
                try { cand?.release() } catch (_: Exception) {}
            }
        }
        throw lastErr ?: IllegalStateException("native_decoder_configure_failed")
    }

    /**
     * Decodes requested timestamps sequentially in one forward hardware MediaCodec pass.
     * Supports strictly monotonic timestamps in O(1) memory, and handles reversed/arbitrary order cleanly.
     */
    private fun decodeTargetsSequentially(
        handle: MediaStorageHelper.ResolvedMediaHandle,
        targetTimesUs: LongArray,
        aw: Int,
        ah: Int,
        cancelFlag: AtomicBoolean,
        onSampleDecoded: (sampleIdx: Int, gray: FloatArray, imageOrNull: Image?, rotDeg: Int) -> Unit
    ) {
        if (targetTimesUs.isEmpty()) return

        val order = (targetTimesUs.indices).sortedBy { targetTimesUs[it] }
        val isMonotonic = order.indices.all { order[it] == it }
        val emitted = BooleanArray(targetTimesUs.size)
        var detectedRot = 0

        val extractor = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            handle.setDataSource(extractor)
            var videoTrackIndex = -1
            var trackFormat: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("video/")) {
                    videoTrackIndex = i
                    trackFormat = fmt
                    break
                }
            }
            if (videoTrackIndex < 0 || trackFormat == null) {
                throw IllegalStateException("native_no_video_track")
            }

            extractor.selectTrack(videoTrackIndex)
            val mime = trackFormat.getString(MediaFormat.KEY_MIME) ?: "video/avc"
            detectedRot = probeVideoRotation(handle, trackFormat)

            codec = openConfiguredDecoder(extractor, videoTrackIndex, mime)

            val startSeekUs = max(0L, targetTimesUs[order.first()] - 250_000L)
            extractor.seekTo(startSeekUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)

            val info = MediaCodec.BufferInfo()
            var inputDone = false
            var outputDone = false
            var orderPos = 0
            var curOutFormat = codec.outputFormat
            val sampleBufA = FloatArray(aw * ah)
            val sampleBufB = FloatArray(aw * ah)
            val tailBuf = FloatArray(aw * ah)
            var useA = true
            var hasTailFrame = false
            var latestPtsUs = -1L
            val storedFrames = if (!isMonotonic) HashMap<Int, ByteArray>(targetTimesUs.size) else null
            val lutBuf = IntArray(aw * ah)
            val lutKey = longArrayOf(Long.MIN_VALUE)
            var emptyPolls = 0
            var totalEmptyPolls = 0

            while (!outputDone && orderPos < order.size && !cancelFlag.get()) {
                if (!inputDone) {
                    val inIdx = codec.dequeueInputBuffer(4_000L)
                    if (inIdx >= 0) {
                        val inBuf = codec.getInputBuffer(inIdx)
                        val sampleSize = if (inBuf != null) extractor.readSampleData(inBuf, 0) else -1
                        if (sampleSize < 0) {
                            codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            val sampleTimeUs = extractor.sampleTime
                            codec.queueInputBuffer(inIdx, 0, sampleSize, sampleTimeUs, 0)
                            extractor.advance()
                        }
                    }
                }

                val outIdx = codec.dequeueOutputBuffer(info, 5_000L)
                when {
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        curOutFormat = codec.outputFormat
                        lutKey[0] = Long.MIN_VALUE
                        emptyPolls = 0
                        totalEmptyPolls = 0
                    }
                    outIdx == MediaCodec.INFO_TRY_AGAIN_LATER -> {
                        totalEmptyPolls++
                        if ((++emptyPolls > 400 && inputDone) || totalEmptyPolls > 1200) {
                            if (hasTailFrame) {
                                while (orderPos < order.size && !cancelFlag.get()) {
                                    val origIdx = order[orderPos]
                                    emitted[origIdx] = true
                                    if (isMonotonic) {
                                        val emitBuf = if (useA) sampleBufA else sampleBufB
                                        useA = !useA
                                        System.arraycopy(tailBuf, 0, emitBuf, 0, tailBuf.size)
                                        onSampleDecoded(origIdx, emitBuf, null, detectedRot)
                                    } else {
                                        val compact = ByteArray(aw * ah) { k ->
                                            tailBuf[k].roundToInt().coerceIn(0, 255).toByte()
                                        }
                                        storedFrames!![origIdx] = compact
                                    }
                                    orderPos++
                                }
                            }
                            break
                        }
                    }
                    outIdx >= 0 -> {
                        emptyPolls = 0
                        totalEmptyPolls = 0
                        val isEos = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                        val hasFrame = info.size > 0
                        val ptsUs = info.presentationTimeUs

                        if (hasFrame) {
                            val nextTargetUs = if (orderPos < order.size) targetTimesUs[order[orderPos]] else Long.MAX_VALUE
                            val neededNow = orderPos < order.size && (ptsUs >= nextTargetUs - 2_000L || isEos)
                            if (neededNow) {
                                val firstBuf = if (useA) sampleBufA else sampleBufB
                                useA = !useA
                                var img: Image? = null
                                try {
                                    img = codec.getOutputImage(outIdx)
                                } catch (_: Exception) {}

                                if (img != null) {
                                    extractDownsampledLuma(img, aw, ah, detectedRot, firstBuf, lutBuf, lutKey)
                                } else {
                                    val outBuf = codec.getOutputBuffer(outIdx)
                                    if (outBuf != null) {
                                        extractLumaFromByteBuffer(outBuf, curOutFormat, aw, ah, detectedRot, firstBuf, info.offset)
                                    }
                                }
                                System.arraycopy(firstBuf, 0, tailBuf, 0, firstBuf.size)
                                hasTailFrame = true
                                latestPtsUs = ptsUs

                                var emittedHere = 0
                                while (orderPos < order.size && !cancelFlag.get()) {
                                    val origIdx = order[orderPos]
                                    val tgtUs = targetTimesUs[origIdx]
                                    if (ptsUs >= tgtUs - 2_000L || isEos) {
                                        emitted[origIdx] = true
                                        if (isMonotonic) {
                                            val emitBuf = if (emittedHere == 0) {
                                                firstBuf
                                            } else {
                                                val nextBuf = if (useA) sampleBufA else sampleBufB
                                                useA = !useA
                                                System.arraycopy(firstBuf, 0, nextBuf, 0, firstBuf.size)
                                                nextBuf
                                            }
                                            onSampleDecoded(origIdx, emitBuf, img, detectedRot)
                                        } else {
                                            val compact = ByteArray(aw * ah) { k ->
                                                firstBuf[k].roundToInt().coerceIn(0, 255).toByte()
                                            }
                                            storedFrames!![origIdx] = compact
                                        }
                                        emittedHere++
                                        orderPos++
                                    } else {
                                        break
                                    }
                                }
                                try { img?.close() } catch (_: Exception) {}
                            } else if (ptsUs > latestPtsUs && (!hasTailFrame || inputDone || (nextTargetUs - ptsUs) <= 500_000L)) {
                                var img: Image? = null
                                try {
                                    img = codec.getOutputImage(outIdx)
                                } catch (_: Exception) {}
                                if (img != null) {
                                    extractDownsampledLuma(img, aw, ah, detectedRot, tailBuf, lutBuf, lutKey)
                                    try { img.close() } catch (_: Exception) {}
                                } else {
                                    val outBuf = codec.getOutputBuffer(outIdx)
                                    if (outBuf != null) {
                                        extractLumaFromByteBuffer(outBuf, curOutFormat, aw, ah, detectedRot, tailBuf, info.offset)
                                    }
                                }
                                hasTailFrame = true
                                latestPtsUs = ptsUs
                            }
                        } else if (isEos && hasTailFrame) {
                            while (orderPos < order.size && !cancelFlag.get()) {
                                val origIdx = order[orderPos]
                                emitted[origIdx] = true
                                if (isMonotonic) {
                                    val emitBuf = if (useA) sampleBufA else sampleBufB
                                    useA = !useA
                                    System.arraycopy(tailBuf, 0, emitBuf, 0, tailBuf.size)
                                    onSampleDecoded(origIdx, emitBuf, null, detectedRot)
                                } else {
                                    val compact = ByteArray(aw * ah) { k ->
                                        tailBuf[k].roundToInt().coerceIn(0, 255).toByte()
                                    }
                                    storedFrames!![origIdx] = compact
                                }
                                orderPos++
                            }
                        }

                        codec.releaseOutputBuffer(outIdx, false)
                        if (isEos) outputDone = true
                    }
                }
            }

            if (!isMonotonic && storedFrames != null && !cancelFlag.get()) {
                val scratch = FloatArray(aw * ah)
                for (i in targetTimesUs.indices) {
                    if (cancelFlag.get()) break
                    val bytes = storedFrames[i] ?: continue
                    emitted[i] = true
                    for (k in bytes.indices) scratch[k] = (bytes[k].toInt() and 0xFF).toFloat()
                    onSampleDecoded(i, scratch, null, detectedRot)
                }
            }
        } catch (_: Exception) {
            // Fall through to MediaMetadataRetriever rescue pass for any missed samples
        } finally {
            try { codec?.stop() } catch (_: Exception) {}
            try { codec?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
        }

        // MediaMetadataRetriever rescue pass if MediaCodec dropped/missed timestamps or failed to configure
        if (!cancelFlag.get() && emitted.any { !it }) {
            val mmr = MediaMetadataRetriever()
            try {
                handle.setDataSource(mmr)
                val scratch = FloatArray(aw * ah)
                for (i in targetTimesUs.indices) {
                    if (emitted[i] || cancelFlag.get()) continue
                    val bmp = try {
                        mmr.getFrameAtTime(targetTimesUs[i], MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                            ?: mmr.getFrameAtTime(targetTimesUs[i], MediaMetadataRetriever.OPTION_PREVIOUS_SYNC)
                    } catch (_: Exception) {
                        null
                    } ?: continue
                    try {
                        val bw = max(1, bmp.width)
                        val bh = max(1, bmp.height)
                        for (oy in 0 until ah) {
                            val sy = (((oy + 0.5f) / ah) * bh).toInt().coerceIn(0, bh - 1)
                            val rowOff = oy * aw
                            for (ox in 0 until aw) {
                                val sx = (((ox + 0.5f) / aw) * bw).toInt().coerceIn(0, bw - 1)
                                val px = bmp.getPixel(sx, sy)
                                val r = (px shr 16) and 0xFF
                                val g = (px shr 8) and 0xFF
                                val b = px and 0xFF
                                scratch[rowOff + ox] = (0.299f * r + 0.587f * g + 0.114f * b)
                            }
                        }
                        emitted[i] = true
                        onSampleDecoded(i, scratch.copyOf(), null, detectedRot)
                    } finally {
                        try { bmp.recycle() } catch (_: Exception) {}
                    }
                }
            } catch (_: Exception) {
            } finally {
                try { mmr.release() } catch (_: Exception) {}
            }
        }
    }

    private fun runStabilizerInternal(
        jobId: String,
        params: JSONObject,
        cancelFlag: AtomicBoolean
    ): JSONObject {
        val (handle, usedProxy) = resolveVideoHandle(params)
        return handle.use { h ->
            val fps = max(1.0, params.optDouble("fps", 30.0))
            val srcW = max(64.0, params.optDouble("srcW", 1280.0))
            val srcH = max(64.0, params.optDouble("srcH", 720.0))
            val aw = params.optInt("aw", 192).coerceIn(96, 320)
            val ah = max(72, ((srcH / srcW) * aw).roundToInt())

            val sfArr = params.getJSONArray("sampleFrames")
            val total = sfArr.length()
            val sampleFrames = IntArray(total) { sfArr.getInt(it) }
            val targetTimesUs = LongArray(total) { i ->
                secondsToMicros(sampleFrames[i] / fps)
            }

            val scaleToSrcX = srcW / aw
            val scaleToSrcY = srcH / ah
            val useOpenCv = OpenCvVisionEngine.isAvailable()
            var usedOpenCv = false
            val motions = JSONArray()
            var prevGray: FloatArray? = null
            var lastEmitMs = 0L

            decodeTargetsSequentially(h, targetTimesUs, aw, ah, cancelFlag) { idx, gray, _, _ ->
            val sf = sampleFrames[idx]
            if (prevGray == null || idx == 0) {
                val zeroMesh = JSONArray()
                for (mi in 0 until 8) zeroMesh.put(0.0)
                motions.put(
                    JSONObject()
                        .put("srcFrame", sf)
                        .put("dx", 0.0)
                        .put("dy", 0.0)
                        .put("dRot", 0.0)
                        .put("shearX", 0.0)
                        .put("meshRows", zeroMesh)
                )
            } else {
                val cvMotion = if (useOpenCv) OpenCvVisionEngine.estimateInterFrameMotion(prevGray!!, gray, aw, ah) else null
                val m = if (cvMotion != null) {
                    usedOpenCv = true
                    cvMotion
                } else {
                    NativeVisionAlgorithms.estimateInterFrameMotion(prevGray!!, gray, aw, ah, 16)
                }
                val meshArr = JSONArray()
                for (mv in m.meshRows) meshArr.put(mv)
                motions.put(
                    JSONObject()
                        .put("srcFrame", sf)
                        .put("dx", m.dx * scaleToSrcX)
                        .put("dy", m.dy * scaleToSrcY)
                        .put("dRot", m.dRot)
                        .put("shearX", m.shearX)
                        .put("meshRows", meshArr)
                )
            }
            // Copy gray reference (decodeTargetsSequentially alternates bufferA/bufferB!)
            prevGray = gray

            val now = System.currentTimeMillis()
            if (now - lastEmitMs >= 50L || idx == total - 1) {
                lastEmitMs = now
                val pct = min(98, (((idx + 1).toDouble() / max(1, total)) * 98.0).roundToInt())
                onProgress(
                    jobId,
                    JSONObject()
                        .put("pct", pct)
                        .put("cur", idx + 1)
                        .put("total", total)
                        .put("usedProxy", usedProxy)
                        .put("engine", if (usedOpenCv || useOpenCv) "opencv" else "kotlin")
                )
            }
        }

            JSONObject()
                .put("usedProxy", usedProxy)
                .put("engine", if (usedOpenCv) "opencv" else "kotlin")
                .put("srcW", srcW)
                .put("srcH", srcH)
                .put("motions", motions)
        }
    }

    private fun runSceneTrackInternal(
        jobId: String,
        params: JSONObject,
        cancelFlag: AtomicBoolean
    ): JSONObject {
        val (handle, usedProxy) = resolveVideoHandle(params)
        return handle.use { h ->
        val aw = params.optInt("aw", 384).coerceIn(120, 640)
        val ah = params.optInt("ah", 240).coerceIn(84, 640)
        val projW = params.optDouble("projWidth", 1080.0).toFloat()
        val projH = params.optDouble("projHeight", 1920.0).toFloat()
        val analysisScale = params.optDouble("analysisScale", 0.25).toFloat()
        val targetPerFrame = params.optInt("targetPointsPerFrame", 12).coerceIn(4, 20)
        val maxTotalTracks = params.optInt("maxTotalTracks", 48).coerceIn(8, 96)
        val minTrackFrames = params.optInt("minTrackFrames", 3).coerceIn(2, 12)
        val startFrame = params.optInt("startFrame", 0)
        val endFrame = params.optInt("endFrame", startFrame)

        val projScaleX = params.optDouble("projScaleX", 1.0 / analysisScale)
        val projOffsetX = params.optDouble("projOffsetX", -projW * 0.5)
        val projScaleY = params.optDouble("projScaleY", 1.0 / analysisScale)
        val projOffsetY = params.optDouble("projOffsetY", -projH * 0.5)

        val specs = params.getJSONArray("sampleSpecs")
        val total = specs.length()
        val sampleTimelineFrames = IntArray(total)
        val targetTimesUs = LongArray(total)
        for (i in 0 until total) {
            val s = specs.getJSONObject(i)
            sampleTimelineFrames[i] = s.getInt("frame")
            targetTimesUs[i] = secondsToMicros(s.getDouble("srcSec"))
        }

        val useOpenCv = OpenCvVisionEngine.isAvailable()
        val cvRunner = if (useOpenCv) {
            OpenCvVisionEngine.OpenCvSceneTrackRunner(
                aw = aw,
                ah = ah,
                projHeight = projH,
                targetPerFrame = targetPerFrame,
                maxTotalTracks = maxTotalTracks,
                minTrackFrames = minTrackFrames,
                projScaleX = projScaleX,
                projOffsetX = projOffsetX,
                projScaleY = projScaleY,
                projOffsetY = projOffsetY
            )
        } else null
        val ktRunner = if (!useOpenCv) {
            NativeVisionAlgorithms.SceneTrackRunner(
                aw = aw,
                ah = ah,
                projWidth = projW,
                projHeight = projH,
                analysisScale = analysisScale,
                targetPerFrame = targetPerFrame,
                maxTotalTracks = maxTotalTracks,
                minTrackFrames = minTrackFrames,
                projScaleX = projScaleX,
                projOffsetX = projOffsetX,
                projScaleY = projScaleY,
                projOffsetY = projOffsetY
            )
        } else null

        val startedMs = System.currentTimeMillis()
        var lastEmitMs = 0L

        val finalTracks = try {
            decodeTargetsSequentially(h, targetTimesUs, aw, ah, cancelFlag) { idx, gray, img, rotDeg ->
                val fNum = sampleTimelineFrames[idx]
                val preview = if (cvRunner != null) {
                    cvRunner.stepFrame(
                        sampleIdx = idx,
                        totalSamples = total,
                        frameNum = fNum,
                        gray = gray,
                        colorResolver = { ax, ay -> sampleColorHex(img, ax, ay, aw, ah, rotDeg) }
                    )
                } else {
                    ktRunner!!.stepFrame(
                        sampleIdx = idx,
                        totalSamples = total,
                        frameNum = fNum,
                        gray = gray,
                        colorResolver = { ax, ay -> sampleColorHex(img, ax, ay, aw, ah, rotDeg) }
                    )
                }

                val now = System.currentTimeMillis()
                if (now - lastEmitMs >= 70L || idx == total - 1) {
                    lastEmitMs = now
                    val pct = min(99, (((idx + 1).toDouble() / max(1, total)) * 100.0).roundToInt())
                    val elapsed = max(1L, now - startedMs)
                    val etaMs = if (idx > 0) ((elapsed.toDouble() / (idx + 1)) * (total - (idx + 1))).roundToLong() else 0L
                    val prevArr = JSONArray()
                    for (pt in preview) {
                        prevArr.put(
                            JSONObject()
                                .put("id", pt["id"])
                                .put("label", pt["label"])
                                .put("x", pt["x"])
                                .put("y", pt["y"])
                                .put("score", pt["score"])
                                .put("colorHex", pt["colorHex"])
                        )
                    }
                    onProgress(
                        jobId,
                        JSONObject()
                            .put("pct", pct)
                            .put("frame", fNum)
                            .put("startFrame", startFrame)
                            .put("endFrame", endFrame)
                            .put("sampleIndex", idx + 1)
                            .put("totalSampleFrames", total)
                            .put("activeCount", preview.size)
                            .put("totalTracks", preview.size)
                            .put("etaMs", etaMs)
                            .put("usedProxy", usedProxy)
                            .put("engine", if (useOpenCv) "opencv" else "kotlin")
                            .put("previewPoints", prevArr)
                    )
                }
            }
            cvRunner?.buildFinalTracks(total) ?: ktRunner!!.buildFinalTracks(total)
        } finally {
            cvRunner?.release()
        }
        val tracksJson = JSONArray()
        for (trk in finalTracks) {
            val ptsJson = JSONArray()
            for (pt in trk.points) {
                ptsJson.put(
                    JSONObject()
                        .put("frame", pt.frame)
                        .put("x", pt.x)
                        .put("y", pt.y)
                        .put("z", pt.z)
                        .put("scale", pt.scale)
                        .put("rotation", pt.rotation)
                        .put("rotX", pt.rotX)
                        .put("rotY", pt.rotY)
                        .put("score", pt.score)
                        .put("coasting", pt.coasting)
                )
            }
            tracksJson.put(
                JSONObject()
                    .put("id", trk.id)
                    .put("label", trk.label)
                    .put("colorHex", trk.colorHex)
                    .put("exitedEdge", trk.exitedEdge)
                    .put("points", ptsJson)
            )
        }

            JSONObject()
                .put("usedProxy", usedProxy)
                .put("engine", if (useOpenCv) "opencv" else "kotlin")
                .put("tracks", tracksJson)
        }
    }

    private fun runPointTrackInternal(
        jobId: String,
        params: JSONObject,
        cancelFlag: AtomicBoolean
    ): JSONObject {
        val (handle, usedProxy) = resolveVideoHandle(params)
        return handle.use { h ->
        val aw = params.optInt("aw", 360).coerceIn(120, 512)
        val ah = params.optInt("ah", 224).coerceIn(84, 512)
        val projW = params.optDouble("projWidth", 1080.0).toFloat()
        val projH = params.optDouble("projHeight", 1920.0).toFloat()
        val analysisScale = params.optDouble("analysisScale", 0.25)
        val projScaleX = params.optDouble("projScaleX", 1.0 / analysisScale)
        val projOffsetX = params.optDouble("projOffsetX", -projW * 0.5)
        val projScaleY = params.optDouble("projScaleY", 1.0 / analysisScale)
        val projOffsetY = params.optDouble("projOffsetY", -projH * 0.5)

        val anchorFrame = params.optInt("anchorFrame", 0)
        val targetX = params.optDouble("targetX", 0.0)
        val targetY = params.optDouble("targetY", 0.0)
        val direction = params.optString("direction", "forward")
        val patchR = params.optInt("patchR", 9).coerceIn(4, 24)
        val searchR = params.optInt("searchR", 24).coerceIn(8, 64)
        val trackScale = params.optBoolean("trackScale", true)
        val trackTilt3D = params.optBoolean("trackTilt3D", true)
        val minConfidence = params.optDouble("minConfidence", 0.48).toFloat()
        val maxCoastFrames = params.optInt("maxCoastFrames", 8).coerceIn(0, 20)

        val specs = params.getJSONArray("sampleSpecs")
        val total = specs.length()
        val frames = IntArray(total)
        val targetTimesUs = LongArray(total)
        var anchorIdx = 0
        for (i in 0 until total) {
            val s = specs.getJSONObject(i)
            frames[i] = s.getInt("frame")
            targetTimesUs[i] = secondsToMicros(s.getDouble("srcSec"))
            if (frames[i] == anchorFrame) anchorIdx = i
        }

        val grays = Array(total) { FloatArray(0) }
        var lastDecodeEmitMs = 0L
        decodeTargetsSequentially(h, targetTimesUs, aw, ah, cancelFlag) { idx, gray, _, _ ->
            grays[idx] = gray.copyOf()
            val now = System.currentTimeMillis()
            if (now - lastDecodeEmitMs >= 85L || idx == total - 1) {
                lastDecodeEmitMs = now
                val pct = min(65, (((idx + 1).toDouble() / max(1, total)) * 65.0).roundToInt())
                onProgress(
                    jobId,
                    JSONObject()
                        .put("pct", pct)
                        .put("phase", "decode")
                        .put("frame", frames[idx])
                        .put("count", idx + 1)
                        .put("score", 1.0)
                )
            }
        }

        if (cancelFlag.get() || grays[anchorIdx].isEmpty()) {
            throw IllegalStateException("native_point_track_no_anchor_frame")
        }

        val seedsArr = params.optJSONArray("seeds")
        if (seedsArr != null && seedsArr.length() > 0) {
            val seeds = ArrayList<OpenCvVisionEngine.SeedPoint>(seedsArr.length())
            for (i in 0 until seedsArr.length()) {
                val so = seedsArr.optJSONObject(i) ?: continue
                seeds.add(
                    OpenCvVisionEngine.SeedPoint(
                        id = so.optString("id", "mp_${i + 1}"),
                        label = so.optString("label", "X${i + 1}"),
                        projX = so.optDouble("x", 0.0),
                        projY = so.optDouble("y", 0.0),
                        colorHex = so.optString("colorHex", "#A3FF12")
                    )
                )
            }
            var lastTrackEmitMs = 0L
            val cvTracks = OpenCvVisionEngine.trackMultiPointsLk(
                frames = frames,
                grays = grays,
                anchorIdx = anchorIdx,
                aw = aw,
                ah = ah,
                projHeight = projH,
                projScaleX = projScaleX,
                projOffsetX = projOffsetX,
                projScaleY = projScaleY,
                projOffsetY = projOffsetY,
                seeds = seeds,
                direction = direction,
                maxCoastFrames = maxCoastFrames
            ) { stepPct, fNum, activeCount ->
                val now = System.currentTimeMillis()
                if (now - lastTrackEmitMs >= 70L || stepPct >= 98) {
                    lastTrackEmitMs = now
                    val overallPct = 65 + (stepPct * 0.34).roundToInt().coerceIn(0, 34)
                    onProgress(
                        jobId,
                        JSONObject()
                            .put("pct", overallPct)
                            .put("phase", "track")
                            .put("frame", fNum)
                            .put("activeCount", activeCount)
                            .put("engine", "opencv")
                    )
                }
            }
            val usedCv = cvTracks != null
            val finalTracks = cvTracks ?: seeds.map { s ->
                val pts = NativeVisionAlgorithms.trackPointOverFrames(
                    frames = frames,
                    grays = grays,
                    anchorIdx = anchorIdx,
                    aw = aw,
                    ah = ah,
                    projWidth = projW,
                    projHeight = projH,
                    projScaleX = projScaleX,
                    projOffsetX = projOffsetX,
                    projScaleY = projScaleY,
                    projOffsetY = projOffsetY,
                    targetX = s.projX,
                    targetY = s.projY,
                    patchR = patchR,
                    searchR = searchR,
                    direction = direction,
                    trackScale = trackScale,
                    trackTilt3D = trackTilt3D,
                    minConfidence = minConfidence,
                    maxCoastFrames = maxCoastFrames
                )
                NativeVisionAlgorithms.SceneTrackItem(
                    id = s.id,
                    label = s.label,
                    colorHex = s.colorHex,
                    exitedEdge = false,
                    points = pts
                )
            }
            val tracksJson = JSONArray()
            for (trk in finalTracks) {
                val ptsJson = JSONArray()
                for (pt in trk.points) {
                    ptsJson.put(
                        JSONObject()
                            .put("frame", pt.frame)
                            .put("x", pt.x)
                            .put("y", pt.y)
                            .put("z", pt.z)
                            .put("scale", pt.scale)
                            .put("rotation", pt.rotation)
                            .put("rotX", pt.rotX)
                            .put("rotY", pt.rotY)
                            .put("score", pt.score)
                            .put("coasting", pt.coasting)
                    )
                }
                tracksJson.put(
                    JSONObject()
                        .put("id", trk.id)
                        .put("label", trk.label)
                        .put("colorHex", trk.colorHex)
                        .put("exitedEdge", trk.exitedEdge)
                        .put("points", ptsJson)
                )
            }
            return@use JSONObject()
                .put("usedProxy", usedProxy)
                .put("engine", if (usedCv) "opencv" else "kotlin")
                .put("anchorFrame", anchorFrame)
                .put("direction", direction)
                .put("tracks", tracksJson)
        }

        var lastTrackEmitMs = 0L
        val tracked = NativeVisionAlgorithms.trackPointOverFrames(
            frames = frames,
            grays = grays,
            anchorIdx = anchorIdx,
            aw = aw,
            ah = ah,
            projWidth = projW,
            projHeight = projH,
            projScaleX = projScaleX,
            projOffsetX = projOffsetX,
            projScaleY = projScaleY,
            projOffsetY = projOffsetY,
            targetX = targetX,
            targetY = targetY,
            patchR = patchR,
            searchR = searchR,
            direction = direction,
            trackScale = trackScale,
            trackTilt3D = trackTilt3D,
            minConfidence = minConfidence,
            maxCoastFrames = maxCoastFrames
        ) { stepPct, sample, count ->
            val now = System.currentTimeMillis()
            if (now - lastTrackEmitMs >= 70L || stepPct >= 98) {
                lastTrackEmitMs = now
                val overallPct = 65 + (stepPct * 0.34).roundToInt().coerceIn(0, 34)
                onProgress(
                    jobId,
                    JSONObject()
                        .put("pct", overallPct)
                        .put("phase", "track")
                        .put("frame", sample.frame)
                        .put("count", count)
                        .put("score", sample.score)
                        .put("coasting", sample.coasting)
                        .put("x", sample.x)
                        .put("y", sample.y)
                )
            }
        }

        val ptsJson = JSONArray()
        for (pt in tracked) {
            ptsJson.put(
                JSONObject()
                    .put("frame", pt.frame)
                    .put("x", pt.x)
                    .put("y", pt.y)
                    .put("z", pt.z)
                    .put("scale", pt.scale)
                    .put("rotation", pt.rotation)
                    .put("rotX", pt.rotX)
                    .put("rotY", pt.rotY)
                    .put("score", pt.score)
                    .put("coasting", pt.coasting)
            )
        }
            JSONObject()
                .put("usedProxy", usedProxy)
                .put("engine", "kotlin")
                .put("anchorFrame", anchorFrame)
                .put("points", ptsJson)
        }
    }

    private fun runDetectFeaturesInternal(
        params: JSONObject,
        cancelFlag: AtomicBoolean
    ): JSONObject {
        val (handle, usedProxy) = resolveVideoHandle(params)
        return handle.use { h ->
            val aw = params.optInt("aw", 384).coerceIn(120, 640)
            val ah = params.optInt("ah", 240).coerceIn(84, 640)
            val maxPoints = params.optInt("maxPoints", 28).coerceIn(6, 80)
            val projW = params.optDouble("projWidth", 1080.0)
            val projH = params.optDouble("projHeight", 1920.0)
            val analysisScale = params.optDouble("analysisScale", 0.25)
            val projScaleX = params.optDouble("projScaleX", 1.0 / analysisScale)
            val projOffsetX = params.optDouble("projOffsetX", -projW * 0.5)
            val projScaleY = params.optDouble("projScaleY", 1.0 / analysisScale)
            val projOffsetY = params.optDouble("projOffsetY", -projH * 0.5)
            val srcSec = params.optDouble("srcSec", 0.0)
            val frameNum = params.optInt("frame", 0)

            var decodedGray: FloatArray? = null
            var colorSamples = ArrayList<String>()
            val ptsJson = JSONArray()
            var usedOpenCv = false

            decodeTargetsSequentially(h, longArrayOf(secondsToMicros(srcSec)), aw, ah, cancelFlag) { _, gray, img, rotDeg ->
                decodedGray = gray.copyOf()
                val minDist = max(8f, min(aw, ah) * 0.075f)
                val cvPts = OpenCvVisionEngine.detectFeatures(
                    gray = gray,
                    width = aw,
                    height = ah,
                    maxPoints = maxPoints,
                    minDist = minDist,
                    qualityLevel = 0.012
                )
                val list = if (cvPts != null) {
                    usedOpenCv = true
                    cvPts
                } else {
                    NativeVisionAlgorithms.detectSceneFeatures(
                        gray = gray,
                        width = aw,
                        height = ah,
                        maxPoints = maxPoints,
                        minDist = minDist
                    )
                }
                for (i in list.indices) {
                    val fp = list[i]
                    val col = sampleColorHex(img, fp.x, fp.y, aw, ah, rotDeg)
                    colorSamples.add(col)
                    val px = ((fp.x * projScaleX + projOffsetX) * 10.0).roundToInt() / 10.0
                    val py = ((fp.y * projScaleY + projOffsetY) * 10.0).roundToInt() / 10.0
                    ptsJson.put(
                        JSONObject()
                            .put("id", "cand_${frameNum}_${i + 1}")
                            .put("label", "X${i + 1}")
                            .put("x", px)
                            .put("y", py)
                            .put("score", (fp.score * 100.0).roundToInt() / 100.0)
                            .put("colorHex", col)
                    )
                }
            }

            if (decodedGray == null) {
                throw IllegalStateException("native_detect_no_frame")
            }

            JSONObject()
                .put("usedProxy", usedProxy)
                .put("engine", if (usedOpenCv) "opencv" else "kotlin")
                .put("frame", frameNum)
                .put("points", ptsJson)
        }
    }

    private fun runPlanarTrackInternal(
        jobId: String,
        params: JSONObject,
        cancelFlag: AtomicBoolean
    ): JSONObject {
        val (handle, usedProxy) = resolveVideoHandle(params)
        return handle.use { h ->
            val aw = params.optInt("aw", 360).coerceIn(128, 512)
            val ah = params.optInt("ah", 224).coerceIn(96, 512)
            val projW = params.optDouble("projWidth", 1080.0)
            val projH = params.optDouble("projHeight", 1920.0)
            val analysisScale = params.optDouble("analysisScale", 0.25)
            val projScaleX = params.optDouble("projScaleX", 1.0 / analysisScale)
            val projOffsetX = params.optDouble("projOffsetX", -projW * 0.5)
            val projScaleY = params.optDouble("projScaleY", 1.0 / analysisScale)
            val projOffsetY = params.optDouble("projOffsetY", -projH * 0.5)
            val anchorFrame = params.optInt("anchorFrame", 0)
            val direction = params.optString("direction", "both")

            val cornersArr = params.getJSONArray("corners")
            if (cornersArr.length() != 4) {
                throw IllegalArgumentException("planar_requires_4_corners")
            }
            val cx = DoubleArray(4) { i -> cornersArr.getJSONObject(i).getDouble("x") }
            val cy = DoubleArray(4) { i -> cornersArr.getJSONObject(i).getDouble("y") }

            val specs = params.getJSONArray("sampleSpecs")
            val total = specs.length()
            val frames = IntArray(total)
            val targetTimesUs = LongArray(total)
            var anchorIdx = 0
            for (i in 0 until total) {
                val s = specs.getJSONObject(i)
                frames[i] = s.getInt("frame")
                targetTimesUs[i] = secondsToMicros(s.getDouble("srcSec"))
                if (frames[i] == anchorFrame) anchorIdx = i
            }

            val grays = Array(total) { FloatArray(0) }
            var lastEmitMs = 0L
            decodeTargetsSequentially(h, targetTimesUs, aw, ah, cancelFlag) { idx, gray, _, _ ->
                grays[idx] = gray.copyOf()
                val now = System.currentTimeMillis()
                if (now - lastEmitMs >= 80L || idx == total - 1) {
                    lastEmitMs = now
                    val pct = min(60, (((idx + 1).toDouble() / max(1, total)) * 60.0).roundToInt())
                    onProgress(
                        jobId,
                        JSONObject()
                            .put("pct", pct)
                            .put("phase", "decode")
                            .put("frame", frames[idx])
                            .put("usedProxy", usedProxy)
                    )
                }
            }

            if (cancelFlag.get() || grays[anchorIdx].isEmpty()) {
                throw IllegalStateException("native_planar_no_anchor_frame")
            }

            var lastTrackEmitMs = 0L
            val cvSamples = OpenCvVisionEngine.trackPlanarSurface(
                frames = frames,
                grays = grays,
                anchorIdx = anchorIdx,
                aw = aw,
                ah = ah,
                projScaleX = projScaleX,
                projOffsetX = projOffsetX,
                projScaleY = projScaleY,
                projOffsetY = projOffsetY,
                anchorCornersProjX = cx,
                anchorCornersProjY = cy,
                direction = direction
            ) { stepPct, sample, count ->
                val now = System.currentTimeMillis()
                if (now - lastTrackEmitMs >= 70L || stepPct >= 98) {
                    lastTrackEmitMs = now
                    val overallPct = 60 + (stepPct * 0.39).roundToInt().coerceIn(0, 39)
                    onProgress(
                        jobId,
                        JSONObject()
                            .put("pct", overallPct)
                            .put("phase", "track")
                            .put("frame", sample.frame)
                            .put("count", count)
                            .put("inliers", sample.inliers)
                            .put("score", sample.score)
                            .put("engine", "opencv")
                    )
                }
            }

            if (cvSamples == null) {
                throw IllegalStateException("opencv_unavailable_for_planar")
            }

            val framesJson = JSONArray()
            for (s in cvSamples) {
                val cArr = JSONArray()
                for (ci in 0 until 4) {
                    cArr.put(JSONObject().put("x", s.cornersX[ci]).put("y", s.cornersY[ci]))
                }
                framesJson.put(
                    JSONObject()
                        .put("frame", s.frame)
                        .put("corners", cArr)
                        .put("x", s.centerX)
                        .put("y", s.centerY)
                        .put("scale", s.scale)
                        .put("rotation", s.rotation)
                        .put("score", s.score)
                        .put("inliers", s.inliers)
                        .put("coasting", s.coasting)
                )
            }

            JSONObject()
                .put("usedProxy", usedProxy)
                .put("engine", "opencv")
                .put("anchorFrame", anchorFrame)
                .put("direction", direction)
                .put("frames", framesJson)
        }
    }
}
