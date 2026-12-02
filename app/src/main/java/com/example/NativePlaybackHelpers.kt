package com.example

import kotlin.math.abs
import kotlin.math.max

/**
 * Pure Kotlin helper functions for native playback scheduling, zero-JSON time-delta
 * synchronization, shader fast-path routing, and modular decoder backend selection.
 * Kept free of Android framework dependencies so core playback logic is unit-testable on JVM.
 */
object NativePlaybackHelpers {

    data class VideoFrameTimingDecision(
        val shouldRender: Boolean,
        val clearSeekInFlight: Boolean,
        val countAsDropped: Boolean,
        val lateDropTolUs: Long
    )

    enum class VideoDecoderBackendKind {
        MEDIACODEC_HW,
        MEDIACODEC_SW,
        FFMPEG_MODULAR_FALLBACK
    }

    data class DecoderBackendPlan(
        val primary: VideoDecoderBackendKind,
        val secondary: VideoDecoderBackendKind,
        val ffmpegAvailable: Boolean,
        val reason: String
    )

    /**
     * Parses compact delta string `"layerId=timeMs;..."` sent by WebView JS during steady playback
     * to avoid per-frame JSON.stringify + JSONObject allocations.
     */
    fun parsePackedTimeUpdates(packedTimes: String): Map<String, Long> {
        if (packedTimes.isBlank()) return emptyMap()
        val out = LinkedHashMap<String, Long>()
        var start = 0
        val len = packedTimes.length
        while (start < len) {
            val semi = packedTimes.indexOf(';', start)
            val end = if (semi < 0) len else semi
            if (end > start) {
                val eq = packedTimes.indexOf('=', start)
                if (eq > start && eq < end) {
                    val key = packedTimes.substring(start, eq).trim()
                    val ms = packedTimes.substring(eq + 1, end).trim().toLongOrNull()
                    if (key.isNotEmpty() && ms != null) {
                        out[key] = max(0L, ms)
                    }
                }
            }
            if (semi < 0) break
            start = semi + 1
        }
        return out
    }

    /**
     * Computes frame presentation & seek pre-roll accounting without corrupting seekInFlightTargetUs
     * on the very first keyframe (prevents bursty false dropped-frame counts after seeks/start).
     */
    fun evaluateVideoFrameAction(
        ptsUs: Long,
        targetUs: Long,
        framePeriodUs: Long,
        seekInFlightTargetUs: Long,
        hasFrame: Boolean,
        isPlaying: Boolean,
        isEos: Boolean,
        payloadSize: Int
    ): VideoFrameTimingDecision {
        val safePeriodUs = framePeriodUs.coerceIn(8_000L, 100_000L)
        // Allow ~2 source frames of VSync jitter tolerance during steady playback so 30fps on 60Hz VSync
        // is not falsely dropped when JS RAF lands slightly past 16.7ms/33.3ms boundaries.
        val lateDropTolUs = max(65_000L, safePeriodUs * 2L)
        val seekArriveTolUs = max(35_000L, safePeriodUs)
        val inSeekPreroll = seekInFlightTargetUs >= 0L
        val seekArrived = !inSeekPreroll ||
            ptsUs >= seekInFlightTargetUs - seekArriveTolUs ||
            isEos

        val shouldRender = if (inSeekPreroll) {
            // Render the very first decoded frame immediately so TextureView isn't blank, or once seek target arrives.
            (!hasFrame && payloadSize > 0) || seekArrived || isEos || payloadSize == 0
        } else {
            !hasFrame || ptsUs >= targetUs - lateDropTolUs || isEos || payloadSize == 0
        }

        val countAsDropped = isPlaying &&
            payloadSize > 0 &&
            !shouldRender &&
            !inSeekPreroll

        return VideoFrameTimingDecision(
            shouldRender = shouldRender,
            clearSeekInFlight = inSeekPreroll && seekArrived,
            countAsDropped = countAsDropped,
            lateDropTolUs = lateDropTolUs
        )
    }

    /**
     * Returns true when a layer uses only transform/alpha blending and can run through the
     * lightweight GLES fast-path shader instead of the full 500-line multi-effect shader.
     */
    fun isPlainShaderPass(
        brightness: Float,
        contrast: Float,
        saturation: Float,
        temperature: Float,
        tint: Float,
        exposure: Float,
        highlights: Float,
        shadows: Float,
        fade: Float,
        sharpen: Float,
        superResolution: Float,
        blur: Float,
        vignette: Float,
        grain: Float,
        chromaOn: Float,
        outlineW: Float,
        maskType: Float,
        cropL: Float,
        cropT: Float,
        cropR: Float,
        cropB: Float,
        stabDx: Float,
        stabDy: Float,
        stabRot: Float,
        stabScale: Float,
        stabShearX: Float,
        hasStabMesh: Boolean,
        wipeType: Float,
        hasVfx: Boolean,
        hasHsl: Boolean,
        tintOn: Boolean,
        lutActive: Boolean,
        aiSegOn: Boolean
    ): Boolean {
        if (hasVfx || hasHsl || tintOn || lutActive || aiSegOn || hasStabMesh) return false
        if (chromaOn > 0.5f || outlineW > 0.05f || maskType > 0.5f || wipeType > 0.5f) return false
        if (cropL > 0.001f || cropT > 0.001f || cropR > 0.001f || cropB > 0.001f) return false
        if (abs(stabDx) > 0.0005f || abs(stabDy) > 0.0005f || abs(stabRot) > 0.0005f ||
            abs(stabScale - 1f) > 0.001f || abs(stabShearX) > 0.0005f
        ) return false
        if (sharpen > 0.005f || superResolution > 0.005f || blur > 0.05f ||
            vignette > 0.005f || grain > 0.005f || fade > 0.005f
        ) return false
        if (abs(brightness) > 0.002f || abs(contrast - 1f) > 0.002f || abs(saturation - 1f) > 0.002f ||
            abs(temperature) > 0.002f || abs(tint) > 0.002f || abs(exposure) > 0.002f ||
            abs(highlights) > 0.002f || abs(shadows) > 0.002f
        ) return false
        return true
    }

    /**
     * Modular decoder backend selector. MediaCodec Hardware remains primary for zero-copy OES,
     * followed by MediaCodec Software, with an optional modular FFmpeg hook when explicitly linked.
     */
    fun evaluateModularDecoderChoice(
        mime: String,
        preferHardware: Boolean,
        hasHardwareDecoder: Boolean,
        hasSoftwareDecoder: Boolean,
        ffmpegLibraryPresent: Boolean = false
    ): DecoderBackendPlan {
        val normMime = mime.lowercase()
        val standardMobileCodec = normMime == "video/avc" ||
            normMime == "video/hevc" ||
            normMime == "video/x-vnd.on2.vp9" ||
            normMime == "video/x-vnd.on2.vp8" ||
            normMime == "video/av01" ||
            normMime == "video/mp4v-es"

        if (preferHardware && hasHardwareDecoder) {
            return DecoderBackendPlan(
                primary = VideoDecoderBackendKind.MEDIACODEC_HW,
                secondary = if (hasSoftwareDecoder) VideoDecoderBackendKind.MEDIACODEC_SW else VideoDecoderBackendKind.FFMPEG_MODULAR_FALLBACK,
                ffmpegAvailable = ffmpegLibraryPresent,
                reason = "MediaCodec HW zero-copy OES aktif"
            )
        }
        if (hasSoftwareDecoder || standardMobileCodec) {
            return DecoderBackendPlan(
                primary = VideoDecoderBackendKind.MEDIACODEC_SW,
                secondary = if (ffmpegLibraryPresent) VideoDecoderBackendKind.FFMPEG_MODULAR_FALLBACK else VideoDecoderBackendKind.MEDIACODEC_SW,
                ffmpegAvailable = ffmpegLibraryPresent,
                reason = "MediaCodec SW fallback aktif"
            )
        }
        return DecoderBackendPlan(
            primary = VideoDecoderBackendKind.MEDIACODEC_SW,
            secondary = VideoDecoderBackendKind.FFMPEG_MODULAR_FALLBACK,
            ffmpegAvailable = ffmpegLibraryPresent,
            reason = if (ffmpegLibraryPresent) "Codec non-standar dialihkan ke modul FFmpeg" else "Codec non-standar (FFmpeg modular belum dibundel)"
        )
    }
}
