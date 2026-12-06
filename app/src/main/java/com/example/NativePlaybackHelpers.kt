package com.example

import kotlin.math.abs
import kotlin.math.max

/**
 * Pure Kotlin helper functions for native playback scheduling, zero-JSON time-delta
 * synchronization, shader fast-path routing, and modular decoder backend selection.
 * Kept free of Android framework dependencies so core playback logic is unit-testable on JVM.
 */
object NativePlaybackHelpers {

    enum class VideoFrameScheduleAction {
        RENDER_NOW,
        HOLD_FUTURE,
        DROP_LATE
    }

    data class VideoFrameTimingDecision(
        val shouldRender: Boolean,
        val clearSeekInFlight: Boolean,
        val countAsDropped: Boolean,
        val lateDropTolUs: Long,
        val shouldHold: Boolean = false,
        val holdLeadUs: Long = 0L,
        val action: VideoFrameScheduleAction = if (shouldRender) VideoFrameScheduleAction.RENDER_NOW else VideoFrameScheduleAction.DROP_LATE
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
     * Computes timestamp-based frame presentation, holding future frames until their target PTS
     * (enabling accurate 30/60/90/120 FPS master cadence without premature SurfaceTexture overwrites),
     * seek pre-roll skipping, and late-frame drop accounting.
     */
    fun evaluateVideoFrameAction(
        ptsUs: Long,
        targetUs: Long,
        framePeriodUs: Long,
        seekInFlightTargetUs: Long,
        hasFrame: Boolean,
        isPlaying: Boolean,
        isEos: Boolean,
        payloadSize: Int,
        isReversed: Boolean = false
    ): VideoFrameTimingDecision {
        // Supports up to 240fps source intervals (e.g. 30/60/90/120fps) cleanly
        val safePeriodUs = framePeriodUs.coerceIn(4_000L, 100_000L)
        // Allow ~2 source frames of jitter tolerance during steady playback so fractional/off-cadence
        // master timeline rates (e.g. 60fps source on 30fps/90fps timeline) are not falsely dropped.
        val lateDropTolUs = max(65_000L, safePeriodUs * 2L)
        val holdLeadUs = max(6_000L, (safePeriodUs * 0.45).toLong())
        val seekArriveTolUs = max(35_000L, safePeriodUs)
        val inSeekPreroll = seekInFlightTargetUs >= 0L
        val seekArrived = !inSeekPreroll ||
            ptsUs >= seekInFlightTargetUs - seekArriveTolUs ||
            isEos

        if (inSeekPreroll) {
            // Render the very first decoded frame immediately so TextureView isn't blank, or once seek target arrives.
            val shouldRender = (!hasFrame && payloadSize > 0) || seekArrived || isEos || payloadSize == 0
            return VideoFrameTimingDecision(
                shouldRender = shouldRender,
                clearSeekInFlight = seekArrived,
                countAsDropped = false,
                lateDropTolUs = lateDropTolUs,
                shouldHold = false,
                holdLeadUs = holdLeadUs,
                action = if (shouldRender) VideoFrameScheduleAction.RENDER_NOW else VideoFrameScheduleAction.DROP_LATE
            )
        }

        // Hold future decoded frames during active forward playback until target clock reaches PTS - holdLeadUs.
        // While held, the existing OesSlot frame cleanly persists on GPU (frame duplication/selection).
        if (isPlaying && !isReversed && hasFrame && !isEos && payloadSize > 0 && ptsUs > targetUs + holdLeadUs) {
            return VideoFrameTimingDecision(
                shouldRender = false,
                clearSeekInFlight = false,
                countAsDropped = false,
                lateDropTolUs = lateDropTolUs,
                shouldHold = true,
                holdLeadUs = holdLeadUs,
                action = VideoFrameScheduleAction.HOLD_FUTURE
            )
        }

        val shouldRender = !hasFrame || ptsUs >= targetUs - lateDropTolUs || isEos || payloadSize == 0
        val countAsDropped = isPlaying && payloadSize > 0 && !shouldRender

        return VideoFrameTimingDecision(
            shouldRender = shouldRender,
            clearSeekInFlight = false,
            countAsDropped = countAsDropped,
            lateDropTolUs = lateDropTolUs,
            shouldHold = false,
            holdLeadUs = holdLeadUs,
            action = if (shouldRender) VideoFrameScheduleAction.RENDER_NOW else VideoFrameScheduleAction.DROP_LATE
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

    /**
     * Triggers fallback to software decoder whenever a hardware MediaCodec stalls without
     * delivering its first frame past [stallTimeoutMs] — including input-buffer starvation
     * (when dequeueInputBuffer keeps returning -1 under dual-HW contention).
     */
    fun shouldFallbackToSoftwareDecoder(
        isHardwareCodec: Boolean,
        alreadyFellBack: Boolean,
        hasFrame: Boolean,
        elapsedSinceStartMs: Long,
        stallTimeoutMs: Long = 700L
    ): Boolean {
        if (!isHardwareCodec || alreadyFellBack || hasFrame) return false
        return elapsedSinceStartMs > stallTimeoutMs
    }

    /**
     * Enables real-time priority / operating-rate boost hints only for a single active foreground
     * decoder; prewarm and multi-video decoders share HW pools safely without priority starvation.
     */
    fun shouldAllowDecoderBoostHints(
        isPrewarm: Boolean,
        projectedDecoderCount: Int
    ): Boolean {
        if (isPrewarm) return false
        return projectedDecoderCount <= 1
    }

    /**
     * Determines whether decoders not needed by the current/lookahead scene should be evicted
     * synchronously. Prevents a prewarmed cut from keeping the outgoing video's HW decoder open
     * and starving the new active video.
     */
    fun shouldEvictIdleDecoderOnSync(
        activeSlotCount: Int,
        neededSlotCount: Int,
        maxActiveDecoders: Int,
        needsNewActiveDecoder: Boolean,
        anyActiveWaitingFirstFrame: Boolean
    ): Boolean {
        if (activeSlotCount <= 0) return false
        if (activeSlotCount >= maxActiveDecoders) return true
        if (needsNewActiveDecoder || anyActiveWaitingFirstFrame) return true
        return neededSlotCount > 0 && activeSlotCount > neededSlotCount
    }

    data class SamplerUnitBindings(
        val mainTexUnit: Int,
        val lutTexUnit: Int,
        val aiMaskTexUnit: Int,
        val lutBindTexId: Int,
        val aiMaskBindTexId: Int
    ) {
        val hasSeparateUnits: Boolean
            get() = mainTexUnit != lutTexUnit &&
                mainTexUnit != aiMaskTexUnit &&
                lutTexUnit != aiMaskTexUnit
    }

    /**
     * Enforces distinct GL texture units for `uTex` (unit 0), `uLutTex` (unit 1), and `uAiMaskTex` (unit 2)
     * and supplies a valid 2D dummy texture whenever LUT or AI mask is inactive so OpenGL ES 2.0
     * never sees `samplerExternalOES` and `sampler2D` bound to the same texture image unit (`0`),
     * which causes GL_INVALID_OPERATION / blank video on strict drivers such as Mali-G52 MC2.
     */
    fun resolveSamplerUnitAssignments(
        lutActive: Boolean,
        lutTexId: Int,
        aiMaskActive: Boolean,
        aiMaskTexId: Int,
        dummy2dTexId: Int
    ): SamplerUnitBindings {
        val resolvedLutTex = if (lutActive && lutTexId > 0) lutTexId else dummy2dTexId
        val resolvedAiMaskTex = if (aiMaskActive && aiMaskTexId > 0) aiMaskTexId else dummy2dTexId
        return SamplerUnitBindings(
            mainTexUnit = 0,
            lutTexUnit = 1,
            aiMaskTexUnit = 2,
            lutBindTexId = resolvedLutTex,
            aiMaskBindTexId = resolvedAiMaskTex
        )
    }

    /**
     * Checks that a 4x4 SurfaceTexture transform matrix is finite and non-degenerate.
     */
    fun isTransformMatrixValid(matrix: FloatArray?): Boolean {
        if (matrix == null || matrix.size != 16) return false
        for (i in 0 until 16) {
            if (!matrix[i].isFinite()) return false
        }
        val scaleMag = abs(matrix[0]) + abs(matrix[1]) + abs(matrix[4]) + abs(matrix[5])
        return scaleMag > 1e-4f
    }

    /**
     * Guards OES SurfaceTexture slots so no two decoders can bind the same SurfaceTexture simultaneously.
     */
    fun canClaimOesSlot(
        boundMediaId: String?,
        inUseByDecoder: Boolean,
        hasOwnerSlot: Boolean
    ): Boolean {
        return boundMediaId == null && !inUseByDecoder && !hasOwnerSlot
    }

    /**
     * Separates proxy asset readiness from decoded GPU frame readiness.
     */
    fun isDecodedFrameReady(
        hasActiveOwner: Boolean,
        hasFrame: Boolean
    ): Boolean {
        return hasActiveOwner && hasFrame
    }

    data class VideoLayerSlotRequest(
        val slotKey: String,
        val mediaId: String,
        val layerId: String,
        val timeMs: Long,
        val priorityScore: Float,
        val isBackgroundBlur: Boolean = false
    )

    data class VideoDecoderAllocation(
        val slotKey: String,
        val mediaId: String,
        val layerId: String,
        val useLiveDecoder: Boolean,
        val allowHardware: Boolean,
        val preferProxyOverflow: Boolean,
        val fallbackToBitmap: Boolean,
        val isPrimaryForeground: Boolean
    )

    /**
     * Detects which mediaIds appear concurrently in the same frame at timestamps diverging
     * by more than [toleranceMs] (e.g. split-screen clones of the same footage or overlapping
     * self-transitions). Single-time / sequential cuts do not diverge and keep shared keys.
     */
    fun findDivergentConcurrentMediaIds(
        entries: List<Pair<String, Long>>,
        toleranceMs: Long = 120L
    ): Set<String> {
        if (entries.size < 2) return emptySet()
        val bounds = HashMap<String, LongArray>()
        for ((mediaId, timeMs) in entries) {
            if (mediaId.isBlank()) continue
            val t = max(0L, timeMs)
            val pair = bounds[mediaId]
            if (pair == null) {
                bounds[mediaId] = longArrayOf(t, t)
            } else {
                if (t < pair[0]) pair[0] = t
                if (t > pair[1]) pair[1] = t
            }
        }
        val divergent = HashSet<String>()
        for ((mediaId, range) in bounds) {
            if (range[1] - range[0] > toleranceMs) {
                divergent.add(mediaId)
            }
        }
        return divergent
    }

    /**
     * Resolves decoder slot key. Reuses [mediaId] when only one effective timestamp is active
     * so cut transitions and background blur remain zero-stutter, and isolates per-layer keys
     * (`mediaId#layerId`) when the same footage plays simultaneously at divergent offsets.
     */
    fun resolveVideoSlotKey(
        mediaId: String,
        layerId: String,
        hasDivergentConcurrentTime: Boolean,
        isBackgroundBlur: Boolean = false,
        primaryLayerIdForBg: String? = null
    ): String {
        if (!hasDivergentConcurrentTime || mediaId.isBlank()) return mediaId
        if (isBackgroundBlur) {
            val targetId = primaryLayerIdForBg?.takeIf { it.isNotBlank() } ?: layerId
            return if (targetId.isBlank()) mediaId else "$mediaId#$targetId"
        }
        return if (layerId.isBlank()) mediaId else "$mediaId#$layerId"
    }

    /**
     * Computes a safe concurrent hardware MediaCodec budget reserving headroom against vendor
     * codec exhaustion (`ERROR_INSUFFICIENT_RESOURCE` / `NO_MEMORY`) on 10-20 clip timelines.
     */
    fun computeSafeHwDecoderBudget(
        reportedMaxInstances: Int,
        lowRamDevice: Boolean
    ): Int {
        if (reportedMaxInstances <= 0) {
            return if (lowRamDevice) 2 else 3
        }
        val cap = if (lowRamDevice) 3 else 4
        return (reportedMaxInstances - 1).coerceIn(2, cap)
    }

    /**
     * Allocates concurrent video layers across:
     * 1) Top prioritized layers -> live Hardware MediaCodec (zero-copy OES) up to [maxConcurrentHwDecoders]
     * 2) Secondary active layers -> live Software MediaCodec + Proxy preference up to [maxLiveDecoders]
     * 3) Overflow concurrent layers (#N+1..20) -> async scaled bitmap frame fallback without blank frames
     */
    fun planMultiVideoDecoderAllocations(
        requests: List<VideoLayerSlotRequest>,
        preferGpu: Boolean,
        maxConcurrentHwDecoders: Int,
        maxLiveDecoders: Int
    ): Map<String, VideoDecoderAllocation> {
        if (requests.isEmpty()) return emptyMap()
        val safeLiveLimit = max(1, maxLiveDecoders)
        val safeHwLimit = if (preferGpu) max(0, minOf(maxConcurrentHwDecoders, safeLiveLimit)) else 0

        val deduped = LinkedHashMap<String, VideoLayerSlotRequest>(requests.size)
        for (req in requests) {
            if (req.slotKey.isBlank() || req.mediaId.isBlank()) continue
            val existing = deduped[req.slotKey]
            if (existing == null ||
                req.priorityScore > existing.priorityScore ||
                (!req.isBackgroundBlur && existing.isBackgroundBlur && req.priorityScore == existing.priorityScore)
            ) {
                deduped[req.slotKey] = req
            }
        }
        if (deduped.isEmpty()) return emptyMap()

        val sorted = deduped.values.sortedByDescending { it.priorityScore }
        val result = LinkedHashMap<String, VideoDecoderAllocation>(sorted.size)
        var liveCount = 0
        var hwCount = 0
        var primaryAssigned = false

        for (req in sorted) {
            if (liveCount < safeLiveLimit) {
                val allowHw = preferGpu && hwCount < safeHwLimit
                if (allowHw) hwCount++
                liveCount++
                val isPrimary = !req.isBackgroundBlur && !primaryAssigned
                if (isPrimary) primaryAssigned = true
                result[req.slotKey] = VideoDecoderAllocation(
                    slotKey = req.slotKey,
                    mediaId = req.mediaId,
                    layerId = req.layerId,
                    useLiveDecoder = true,
                    allowHardware = allowHw,
                    preferProxyOverflow = !allowHw,
                    fallbackToBitmap = false,
                    isPrimaryForeground = isPrimary
                )
            } else {
                result[req.slotKey] = VideoDecoderAllocation(
                    slotKey = req.slotKey,
                    mediaId = req.mediaId,
                    layerId = req.layerId,
                    useLiveDecoder = false,
                    allowHardware = false,
                    preferProxyOverflow = true,
                    fallbackToBitmap = true,
                    isPrimaryForeground = false
                )
            }
        }
        return result
    }

    fun computeVideoFallbackBucket(timeMs: Long, isPlaying: Boolean): Long {
        val safeMs = max(0L, timeMs)
        return if (isPlaying) safeMs / 450L else safeMs / 120L
    }

    /**
     * Decodes uploaded vector/overlay textures asynchronously only during active playback or
     * unusually large (>512 KB) payloads. Paused interactive edits (e.g. Font Size slider scrub)
     * decode synchronously inline so the Native GPU texture stays locked in step with the box.
     */
    fun shouldDecodeUploadedTextureAsync(isPlaying: Boolean, payloadLength: Int): Boolean {
        return isPlaying || payloadLength > 524_288
    }

    const val BAKED_STRIDE = 26
    const val PARTICLE_STRIDE = 26

    data class PackedParticleSample(
        val mvp: FloatArray,
        val alpha: Float,
        val hasTint: Boolean,
        val tintR: Float,
        val tintG: Float,
        val tintB: Float,
        val tintA: Float,
        val uvRectX: Float,
        val uvRectY: Float,
        val uvRectW: Float,
        val uvRectH: Float
    )

    data class BakedLayerHeader(
        val id: String,
        val type: String,
        val mediaId: String
    )

    data class BakedPlaybackChunk(
        val startFrame: Int,
        val endFrame: Int,
        val fps: Float,
        val camMotionBlur: Boolean,
        val previewQuality: String,
        val bgBlurLayerIndex: Int,
        val layers: List<BakedLayerHeader>,
        val floats: FloatArray
    ) {
        val frameCount: Int get() = (endFrame - startFrame + 1).coerceAtLeast(0)
    }

    data class BakedLayerSample(
        val mvp: FloatArray,
        val alpha: Float,
        val timeMs: Long,
        val timeSec: Float,
        val brightness: Float,
        val blur: Float,
        val wipeType: Float,
        val wipeProgress: Float,
        val contrast: Float,
        val saturation: Float,
        val mbStrength: Float
    )

    data class BakedSubPass(
        val mvp: FloatArray,
        val alpha: Float,
        val timeMs: Long,
        val timeSec: Float
    )

    /**
     * Decodes a packed little-endian IEEE 754 float32 byte array into a FloatArray.
     */
    fun decodeLittleEndianFloat32(bytes: ByteArray, expectedFloatCount: Int): FloatArray? {
        if (expectedFloatCount <= 0) return null
        if (bytes.size < expectedFloatCount * 4) return null
        val out = FloatArray(expectedFloatCount)
        var bi = 0
        for (i in 0 until expectedFloatCount) {
            val bits = (bytes[bi].toInt() and 0xFF) or
                ((bytes[bi + 1].toInt() and 0xFF) shl 8) or
                ((bytes[bi + 2].toInt() and 0xFF) shl 16) or
                ((bytes[bi + 3].toInt() and 0xFF) shl 24)
            out[i] = Float.fromBits(bits)
            bi += 4
        }
        return out
    }

    /**
     * Decodes a packed particle batch slice from IEEE 754 float32 buffer using [PARTICLE_STRIDE]:
     * [0..15]=mvp, [16]=alpha, [17]=hasTint(>0.5), [18..21]=tintRGBA, [22..25]=uvRectXYWH.
     */
    fun decodePackedParticlesFromFloats(
        floats: FloatArray,
        offsetFloats: Int,
        count: Int
    ): List<PackedParticleSample>? {
        if (count < 0 || offsetFloats < 0) return null
        val needed = offsetFloats + count * PARTICLE_STRIDE
        if (needed > floats.size) return null
        val out = ArrayList<PackedParticleSample>(count)
        for (i in 0 until count) {
            val base = offsetFloats + i * PARTICLE_STRIDE
            val mvp = FloatArray(16) { k -> floats[base + k] }
            val alpha = floats[base + 16].coerceIn(0f, 1f)
            val hasTint = floats[base + 17] > 0.5f
            val uvW = floats[base + 24]
            val uvH = floats[base + 25]
            out.add(
                PackedParticleSample(
                    mvp = mvp,
                    alpha = alpha,
                    hasTint = hasTint,
                    tintR = floats[base + 18],
                    tintG = floats[base + 19],
                    tintB = floats[base + 20],
                    tintA = floats[base + 21],
                    uvRectX = floats[base + 22],
                    uvRectY = floats[base + 23],
                    uvRectW = if (uvW > 0.001f) uvW else 1f,
                    uvRectH = if (uvH > 0.001f) uvH else 1f
                )
            )
        }
        return out
    }

    /**
     * Evaluates or linearly interpolates a baked layer sample at exact/fractional [frame].
     */
    fun sampleBakedLayer(chunk: BakedPlaybackChunk, frame: Double, layerIndex: Int): BakedLayerSample? {
        val layerCount = chunk.layers.size
        val frameCount = chunk.frameCount
        if (layerIndex < 0 || layerIndex >= layerCount || frameCount <= 0) return null
        if (chunk.floats.size < frameCount * layerCount * BAKED_STRIDE) return null

        val clamped = frame.coerceIn(chunk.startFrame.toDouble(), chunk.endFrame.toDouble())
        val rel = clamped - chunk.startFrame.toDouble()
        val f0 = rel.toInt().coerceIn(0, frameCount - 1)
        val f1 = (f0 + 1).coerceIn(0, frameCount - 1)
        val t = (rel - f0).toFloat().coerceIn(0f, 1f)

        val base0 = (f0 * layerCount + layerIndex) * BAKED_STRIDE
        val base1 = (f1 * layerCount + layerIndex) * BAKED_STRIDE
        val arr = chunk.floats

        if (f0 == f1 || t < 0.001f) {
            val mvp = FloatArray(16) { k -> arr[base0 + k] }
            return BakedLayerSample(
                mvp = mvp,
                alpha = arr[base0 + 16].coerceIn(0f, 1f),
                timeMs = max(0L, arr[base0 + 17].toLong()),
                timeSec = arr[base0 + 18],
                brightness = arr[base0 + 19],
                blur = arr[base0 + 20],
                wipeType = arr[base0 + 21],
                wipeProgress = arr[base0 + 22].coerceIn(0f, 1f),
                contrast = arr[base0 + 23],
                saturation = arr[base0 + 24],
                mbStrength = arr[base0 + 25].coerceAtLeast(0f)
            )
        }

        val inv = 1f - t
        val mvp = FloatArray(16) { k -> arr[base0 + k] * inv + arr[base1 + k] * t }
        val wipeBase = if (t >= 0.5f) base1 else base0
        return BakedLayerSample(
            mvp = mvp,
            alpha = (arr[base0 + 16] * inv + arr[base1 + 16] * t).coerceIn(0f, 1f),
            timeMs = max(0L, (arr[base0 + 17] * inv + arr[base1 + 17] * t).toLong()),
            timeSec = arr[base0 + 18] * inv + arr[base1 + 18] * t,
            brightness = arr[base0 + 19] * inv + arr[base1 + 19] * t,
            blur = arr[base0 + 20] * inv + arr[base1 + 20] * t,
            wipeType = arr[wipeBase + 21],
            wipeProgress = (arr[base0 + 22] * inv + arr[base1 + 22] * t).coerceIn(0f, 1f),
            contrast = arr[base0 + 23] * inv + arr[base1 + 23] * t,
            saturation = arr[base0 + 24] * inv + arr[base1 + 24] * t,
            mbStrength = (arr[base0 + 25] * inv + arr[base1 + 25] * t).coerceAtLeast(0f)
        )
    }

    fun hasBakedMotionVelocity(prevMvp: FloatArray, currMvp: FloatArray): Boolean {
        if (prevMvp.size != 16 || currMvp.size != 16) return false
        for (i in 12..14) {
            if (abs(currMvp[i] - prevMvp[i]) > 0.0005f) return true
        }
        for (i in 0..11) {
            if (abs(currMvp[i] - prevMvp[i]) > 0.0018f) return true
        }
        return false
    }

    fun mvpAlmostEqual(a: FloatArray, b: FloatArray): Boolean {
        if (a.size != 16 || b.size != 16) return false
        for (i in 0 until 16) {
            if (abs(a[i] - b[i]) > 1e-5f) return false
        }
        return true
    }

    fun buildBakedSubPassSpecs(
        chunk: BakedPlaybackChunk,
        frame: Double,
        layerIndex: Int,
        sample: BakedLayerSample
    ): List<BakedSubPass>? {
        val normQuality = chunk.previewQuality.lowercase()
        if (normQuality == "low" || chunk.camMotionBlur || sample.mbStrength <= 0.01f) return null
        if (frame <= chunk.startFrame.toDouble() + 0.01) return null
        val prevSample = sampleBakedLayer(chunk, (frame - 1.0).coerceAtLeast(chunk.startFrame.toDouble()), layerIndex)
            ?: return null
        if (!hasBakedMotionVelocity(prevSample.mvp, sample.mvp)) return null

        val weights = if (normQuality == "good") {
            floatArrayOf(0.64f, 0.38f, 0.22f)
        } else {
            floatArrayOf(0.64f, 0.45f, 0.34f, 0.26f, 0.20f, 0.15f)
        }
        val maxLs = weights.size - 1
        val out = ArrayList<BakedSubPass>(weights.size)
        for (ls in maxLs downTo 0) {
            val effFrame = (frame - (ls.toDouble() / maxLs) * 0.9 * sample.mbStrength)
                .coerceAtLeast(chunk.startFrame.toDouble())
            val s = sampleBakedLayer(chunk, effFrame, layerIndex) ?: sample
            out.add(
                BakedSubPass(
                    mvp = s.mvp,
                    alpha = (s.alpha * weights[ls]).coerceIn(0f, 1f),
                    timeMs = s.timeMs,
                    timeSec = s.timeSec
                )
            )
        }
        return out
    }
}
