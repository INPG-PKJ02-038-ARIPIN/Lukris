package com.example

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTimestamp
import android.media.AudioTrack
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.PlaybackParams
import android.os.Build
import android.os.Process
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Low-latency Native Android Audio Preview Player using MediaExtractor + MediaCodec -> AudioTrack.
 * Bypasses WebView HTTP 206 `<audio>` streaming limitations for MP4/MOV/MKV video audio & large audio tracks.
 */
class NativeAudioPreviewPlayer(
    private val mediaDir: File
) {
    companion object {
        private const val DEFAULT_SAMPLE_RATE = 44100
        private const val STARTUP_GRACE_MS = 380L
        private const val DRIFT_RESYNC_THRESHOLD_MS = 60.0
        private const val RESYNC_COOLDOWN_MS = 450L
    }

    private data class TrackSpec(
        val layerId: String,
        val mediaId: String,
        val fileName: String,
        val targetSrcSec: Double,
        val speed: Float,
        val volume: Float,
        val active: Boolean
    )

    private val sessionToken = AtomicLong(0L)
    private val runners = ConcurrentHashMap<String, TrackRunner>()
    private val mediaHasAudioCache = ConcurrentHashMap<String, Boolean>()
    private val dropouts = AtomicInteger(0)
    @Volatile private var activeSession = false
    @Volatile private var lastError: String = ""
    @Volatile private var lastDriftMs: Int? = null
    @Volatile private var lastSampleRate: Int = 0
    @Volatile private var playStartedWallMs: Long = 0L

    fun startPlayback(specJson: String): Boolean {
        val parsed = try {
            JSONObject(specJson)
        } catch (t: Throwable) {
            lastError = "Spec audio native tidak valid: ${t.message}"
            return false
        }
        val tracksArr = parsed.optJSONArray("tracks") ?: JSONArray()
        val specs = ArrayList<TrackSpec>(tracksArr.length())
        for (i in 0 until tracksArr.length()) {
            val obj = tracksArr.optJSONObject(i) ?: continue
            val layerId = obj.optString("layerId", "").trim()
            val mediaId = obj.optString("mediaId", "").trim()
            val fileName = obj.optString("fileName", "").trim()
            if (layerId.isEmpty() || (fileName.isEmpty() && mediaId.isEmpty())) continue
            specs.add(
                TrackSpec(
                    layerId = layerId,
                    mediaId = mediaId,
                    fileName = fileName,
                    targetSrcSec = obj.optDouble("targetSrcSec", 0.0).coerceAtLeast(0.0),
                    speed = obj.optDouble("speed", 1.0).toFloat().coerceIn(0.25f, 4.0f),
                    volume = obj.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1.5f),
                    active = obj.optBoolean("active", true)
                )
            )
        }

        stopAllInternal(clearError = true)
        dropouts.set(0)
        if (specs.isEmpty()) return false

        val token = sessionToken.get()
        playStartedWallMs = SystemClock.elapsedRealtime()
        activeSession = true
        lastDriftMs = null

        for (spec in specs) {
            val cacheKey = spec.fileName.ifBlank { spec.mediaId }
            if (mediaHasAudioCache[cacheKey] == false) continue
            val probe = MediaStorageHelper.openResolvedMedia(mediaDir, spec.fileName, spec.mediaId) ?: continue
            probe.close()
            val runner = TrackRunner(
                token = token,
                initialSpec = spec,
                cacheKey = cacheKey
            )
            runners[spec.layerId] = runner
            if (spec.active) {
                runner.start()
            }
        }
        if (runners.isEmpty()) {
            activeSession = false
        }
        return runners.isNotEmpty()
    }

    fun syncPlayback(updatesJson: String) {
        if (!activeSession || runners.isEmpty()) return
        val token = sessionToken.get()
        val arr = try {
            JSONArray(updatesJson)
        } catch (_: Throwable) {
            return
        }
        val nowWall = SystemClock.elapsedRealtime()
        val startupGracePassed = (nowWall - playStartedWallMs) >= STARTUP_GRACE_MS
        var maxMeasuredDrift: Double? = null

        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val layerId = obj.optString("layerId", "").trim()
            if (layerId.isEmpty()) continue
            val runner = runners[layerId] ?: continue
            if (runner.token != token) continue

            val active = obj.optBoolean("active", false)
            val targetSrcSec = obj.optDouble("targetSrcSec", 0.0).coerceAtLeast(0.0)
            val speed = obj.optDouble("speed", 1.0).toFloat().coerceIn(0.25f, 4.0f)
            val volume = obj.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1.5f)

            if (!active) {
                if (runner.hasStarted()) {
                    runner.stop()
                    runners.remove(layerId, runner)
                }
                continue
            }

            runner.updateTarget(targetSrcSec, speed, volume)
            if (!runner.hasStarted()) {
                runner.start()
                continue
            }

            val actualSec = runner.estimateCurrentSrcSec()
            if (actualSec != null && actualSec.isFinite()) {
                val drift = abs(actualSec - targetSrcSec) * 1000.0
                if (drift.isFinite()) {
                    maxMeasuredDrift = if (maxMeasuredDrift == null) drift else max(maxMeasuredDrift, drift)
                    if (startupGracePassed && drift > DRIFT_RESYNC_THRESHOLD_MS) {
                        runner.requestResyncIfReady(targetSrcSec, nowWall)
                    }
                }
            }
        }

        if (maxMeasuredDrift != null) {
            lastDriftMs = maxMeasuredDrift.roundToInt()
        }
    }

    fun stopAll() {
        stopAllInternal(clearError = false)
    }

    private fun stopAllInternal(clearError: Boolean) {
        activeSession = false
        sessionToken.incrementAndGet()
        lastDriftMs = null
        if (clearError) {
            lastError = ""
        }
        val snapshot = runners.values.toList()
        runners.clear()
        for (runner in snapshot) {
            runner.stop()
        }
    }

    fun release() {
        stopAllInternal(clearError = true)
        mediaHasAudioCache.clear()
    }

    fun getMetricsJson(): JSONObject {
        val token = sessionToken.get()
        var activeTracks = 0
        var playingTracks = 0
        var noAudioTracks = 0
        var activeSampleRate = lastSampleRate

        for (runner in runners.values) {
            if (runner.token != token || runner.isStopped()) continue
            if (runner.noAudioTrack) {
                noAudioTracks++
                continue
            }
            if (runner.ended) continue
            activeTracks++
            if (runner.isPlayingAudio()) {
                playingTracks++
            }
            if (runner.sampleRate > 0) {
                activeSampleRate = runner.sampleRate
            }
        }

        val bufState = when {
            playingTracks > 0 -> "Native AudioTrack ($playingTracks track)"
            activeTracks > 0 -> "Preparing Native Audio ($activeTracks track)"
            else -> "Idle"
        }

        return JSONObject().apply {
            put("activeTracks", activeTracks)
            put("playingTracks", playingTracks)
            put("noAudioTracks", noAudioTracks)
            put("sampleRate", if (activeSampleRate > 0) activeSampleRate else JSONObject.NULL)
            put("driftMs", lastDriftMs ?: JSONObject.NULL)
            put("dropouts", dropouts.get())
            put("bufferState", bufState)
            put("lastError", lastError)
        }
    }

    fun getClockJson(): JSONObject {
        val token = sessionToken.get()
        val arr = JSONArray()
        for (runner in runners.values) {
            if (runner.token != token || !runner.isPlayingAudio()) continue
            val consumedFrames = runner.consumedFramesCount()
            if (consumedFrames <= 0L) continue
            val srcSec = runner.estimateCurrentSrcSec() ?: continue
            if (!srcSec.isFinite()) continue
            arr.put(
                JSONObject()
                    .put("layerId", runner.layerIdName())
                    .put("srcSec", srcSec)
                    .put("speed", runner.currentSpeed().toDouble())
            )
        }
        return JSONObject()
            .put("playing", arr.length() > 0)
            .put("tracks", arr)
    }

    private inner class TrackRunner(
        val token: Long,
        initialSpec: TrackSpec,
        private val cacheKey: String
    ) {
        private val layerId: String = initialSpec.layerId
        private val mediaId: String = initialSpec.mediaId
        private val fileName: String = initialSpec.fileName
        private val startedFlag = AtomicBoolean(false)
        private val stoppedFlag = AtomicBoolean(false)
        private val trackLock = Any()

        @Volatile private var audioTrack: AudioTrack? = null
        @Volatile private var desiredSrcSec: Double = initialSpec.targetSrcSec
        @Volatile private var desiredSpeed: Float = initialSpec.speed
        @Volatile private var desiredVolume: Float = initialSpec.volume
        @Volatile private var pendingSeekUs: Long = -1L
        @Volatile private var lastResyncWallMs: Long = 0L

        @Volatile var sampleRate: Int = 0
            private set
        @Volatile var noAudioTrack: Boolean = false
            private set
        @Volatile var ended: Boolean = false
            private set
        @Volatile private var playingAudio: Boolean = false
        @Volatile private var anchorSrcSec: Double = initialSpec.targetSrcSec
        @Volatile private var anchorHeadFrames: Long = 0L

        private var thread: Thread? = null

        fun hasStarted(): Boolean = startedFlag.get()
        fun isStopped(): Boolean = stoppedFlag.get()
        fun isPlayingAudio(): Boolean = playingAudio && !stoppedFlag.get() && !ended
        fun layerIdName(): String = layerId
        fun currentSpeed(): Float = desiredSpeed

        fun consumedFramesCount(): Long {
            if (!playingAudio || stoppedFlag.get() || ended) return 0L
            val track = audioTrack ?: return 0L
            return try {
                if (track.playState != AudioTrack.PLAYSTATE_PLAYING) return 0L
                val head = track.playbackHeadPosition.toLong() and 0xFFFFFFFFL
                max(0L, head - anchorHeadFrames)
            } catch (_: Throwable) {
                0L
            }
        }

        fun updateTarget(srcSec: Double, speed: Float, volume: Float) {
            desiredSrcSec = srcSec.coerceAtLeast(0.0)
            desiredSpeed = speed.coerceIn(0.25f, 4.0f)
            desiredVolume = volume.coerceIn(0f, 1.5f)
        }

        private val audioTimestamp = AudioTimestamp()

        fun requestResyncIfReady(targetSec: Double, nowWallMs: Long) {
            if (!activeSession || stoppedFlag.get() || ended) return
            if (nowWallMs - playStartedWallMs < STARTUP_GRACE_MS) return
            if (nowWallMs - lastResyncWallMs < RESYNC_COOLDOWN_MS) return
            lastResyncWallMs = nowWallMs
            pendingSeekUs = (targetSec.coerceAtLeast(0.0) * 1_000_000.0).toLong()
            dropouts.incrementAndGet()
        }

        fun estimateCurrentSrcSec(): Double? {
            if (!playingAudio || stoppedFlag.get() || ended) return null
            val sr = sampleRate
            if (sr <= 0) return null
            val track = audioTrack ?: return null
            return try {
                if (track.playState != AudioTrack.PLAYSTATE_PLAYING) return null
                var hwFramePos = -1L
                try {
                    if (track.getTimestamp(audioTimestamp) && audioTimestamp.framePosition >= anchorHeadFrames) {
                        val elapsedSinceStampNs = max(0L, System.nanoTime() - audioTimestamp.nanoTime)
                        if (elapsedSinceStampNs < 500_000_000L) {
                            hwFramePos = audioTimestamp.framePosition +
                                ((elapsedSinceStampNs / 1_000_000_000.0) * sr * desiredSpeed).toLong()
                        }
                    }
                } catch (_: Throwable) {}
                val head = if (hwFramePos >= anchorHeadFrames) {
                    hwFramePos
                } else {
                    track.playbackHeadPosition.toLong() and 0xFFFFFFFFL
                }
                val deltaFrames = max(0L, head - anchorHeadFrames)
                anchorSrcSec + (deltaFrames.toDouble() / sr.toDouble()) * desiredSpeed.toDouble()
            } catch (_: Throwable) {
                null
            }
        }

        fun start() {
            if (!startedFlag.compareAndSet(false, true)) return
            if (stoppedFlag.get() || token != sessionToken.get()) return
            val t = Thread({ runLoop() }, "MF-AudioPreview-${layerId.takeLast(6)}").apply {
                isDaemon = true
            }
            thread = t
            t.start()
        }

        fun stop() {
            if (!stoppedFlag.compareAndSet(false, true)) return
            playingAudio = false
            synchronized(trackLock) {
                val track = audioTrack
                audioTrack = null
                if (track != null) {
                    try { track.pause() } catch (_: Throwable) {}
                    try { track.flush() } catch (_: Throwable) {}
                    try { track.stop() } catch (_: Throwable) {}
                    try { track.release() } catch (_: Throwable) {}
                }
            }
            try {
                thread?.interrupt()
            } catch (_: Throwable) {}
        }

        private fun createOrRecreateAudioTrack(sr: Int, ch: Int): AudioTrack? {
            val outChannels = if (ch <= 1) 1 else 2
            val chMask = if (outChannels == 1) AudioFormat.CHANNEL_OUT_MONO else AudioFormat.CHANNEL_OUT_STEREO
            val minBuf = AudioTrack.getMinBufferSize(sr, chMask, AudioFormat.ENCODING_PCM_16BIT)
            if (minBuf <= 0) return null
            val targetBuf = max(minBuf * 2, (sr / 20) * outChannels * 2) // ~50ms low-latency buffer
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                .build()
            val fmt = AudioFormat.Builder()
                .setSampleRate(sr)
                .setChannelMask(chMask)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .build()
            val track = AudioTrack.Builder()
                .setAudioAttributes(attrs)
                .setAudioFormat(fmt)
                .setBufferSizeInBytes(targetBuf)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()

            try {
                track.setVolume(desiredVolume.coerceIn(0f, 1f))
            } catch (_: Throwable) {}
            applySpeedToTrack(track, desiredSpeed)
            track.play()
            return track
        }

        private fun applySpeedToTrack(track: AudioTrack, speed: Float) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    val safeSpeed = speed.coerceIn(0.25f, 4.0f)
                    if (abs(safeSpeed - 1f) > 0.015f || abs(track.playbackParams.speed - 1f) > 0.015f) {
                        val params = PlaybackParams().setSpeed(safeSpeed)
                        track.playbackParams = params
                    }
                } catch (_: Throwable) {}
            }
        }

        private fun runLoop() {
            try {
                Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
            } catch (_: Throwable) {
                try {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
                } catch (_: Throwable) {}
            }

            var mediaHandle: MediaStorageHelper.ResolvedMediaHandle? = null
            val extractor = MediaExtractor()
            var codec: MediaCodec? = null
            try {
                mediaHandle = MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId) ?: return
                mediaHandle.setDataSource(extractor)
                var audioTrackIdx = -1
                var format: MediaFormat? = null
                for (i in 0 until extractor.trackCount) {
                    val fmt = extractor.getTrackFormat(i)
                    val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                    if (mime.startsWith("audio/")) {
                        audioTrackIdx = i
                        format = fmt
                        break
                    }
                }

                if (audioTrackIdx < 0 || format == null) {
                    mediaHasAudioCache[cacheKey] = false
                    noAudioTrack = true
                    return
                }
                mediaHasAudioCache[cacheKey] = true

                extractor.selectTrack(audioTrackIdx)
                val mime = format.getString(MediaFormat.KEY_MIME) ?: return
                var sr = if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                    format.getInteger(MediaFormat.KEY_SAMPLE_RATE).coerceIn(8000, 192000)
                } else {
                    DEFAULT_SAMPLE_RATE
                }
                var ch = if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                    format.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceIn(1, 8)
                } else {
                    2
                }
                var pcmEncoding = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                    format.getInteger(MediaFormat.KEY_PCM_ENCODING)
                } else {
                    AudioFormat.ENCODING_PCM_16BIT
                }
                val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) {
                    format.getLong(MediaFormat.KEY_DURATION)
                } else {
                    0L
                }

                val startTargetUs = (desiredSrcSec * 1_000_000.0).toLong().coerceAtLeast(0L)
                if (durationUs > 0L && startTargetUs >= durationUs - 15_000L) {
                    ended = true
                    return
                }
                if (startTargetUs > 0L) {
                    extractor.seekTo(max(0L, startTargetUs - 25_000L), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
                }

                codec = MediaCodec.createDecoderByType(mime)
                codec.configure(format, null, null, 0)
                codec.start()

                var skipUntilPtsUs = if (startTargetUs > 0L) max(0L, startTargetUs - 2_000L) else -1L
                var track: AudioTrack? = null
                var trackChannels = 0
                var trackSampleRate = 0
                var lastAppliedVol = desiredVolume
                var lastAppliedSpeed = desiredSpeed
                var anchored = false
                var inputDone = false
                var outputDone = false
                var pcmScratch = ByteArray(16384)
                val info = MediaCodec.BufferInfo()

                while (!stoppedFlag.get() && token == sessionToken.get() && !outputDone) {
                    val seekReqUs = pendingSeekUs
                    if (seekReqUs >= 0L) {
                        pendingSeekUs = -1L
                        try {
                            codec.flush()
                            extractor.seekTo(max(0L, seekReqUs - 25_000L), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
                            skipUntilPtsUs = if (seekReqUs > 0L) max(0L, seekReqUs - 2_000L) else -1L
                            inputDone = false
                            outputDone = false
                            anchored = false
                            synchronized(trackLock) {
                                track?.let {
                                    it.pause()
                                    it.flush()
                                    it.play()
                                    anchorHeadFrames = it.playbackHeadPosition.toLong() and 0xFFFFFFFFL
                                }
                            }
                            anchorSrcSec = seekReqUs / 1_000_000.0
                        } catch (_: Throwable) {}
                    }

                    val curVol = desiredVolume.coerceIn(0f, 1f)
                    if (abs(curVol - lastAppliedVol) > 0.008f) {
                        lastAppliedVol = curVol
                        try { track?.setVolume(curVol) } catch (_: Throwable) {}
                    }
                    val curSpeed = desiredSpeed.coerceIn(0.25f, 4.0f)
                    if (abs(curSpeed - lastAppliedSpeed) > 0.02f && track != null) {
                        lastAppliedSpeed = curSpeed
                        synchronized(trackLock) {
                            track?.let {
                                anchorSrcSec = estimateCurrentSrcSec() ?: (desiredSrcSec)
                                anchorHeadFrames = it.playbackHeadPosition.toLong() and 0xFFFFFFFFL
                                applySpeedToTrack(it, curSpeed)
                            }
                        }
                    }

                    if (!inputDone) {
                        val inIdx = codec.dequeueInputBuffer(5_000L)
                        if (inIdx >= 0) {
                            val inBuf = codec.getInputBuffer(inIdx)
                            val sampleSize = if (inBuf != null) extractor.readSampleData(inBuf, 0) else -1
                            if (sampleSize < 0) {
                                codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                inputDone = true
                            } else {
                                val pts = extractor.sampleTime
                                codec.queueInputBuffer(inIdx, 0, sampleSize, pts, 0)
                                extractor.advance()
                            }
                        }
                    }

                    val outIdx = codec.dequeueOutputBuffer(info, 5_000L)
                    when {
                        outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                            val outFmt = codec.outputFormat
                            if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                                sr = outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE).coerceIn(8000, 192000)
                            }
                            if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                                ch = outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceIn(1, 8)
                            }
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                                pcmEncoding = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING)
                            }
                            sampleRate = sr
                            lastSampleRate = sr
                        }
                        outIdx >= 0 -> {
                            val isEos = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                            if (info.size > 0 && !stoppedFlag.get() && token == sessionToken.get()) {
                                val outBuf = codec.getOutputBuffer(outIdx)
                                if (outBuf != null) {
                                    outBuf.position(info.offset)
                                    outBuf.limit(info.offset + info.size)

                                    val outCh = if (ch <= 1) 1 else 2
                                    if (track == null || trackSampleRate != sr || trackChannels != outCh) {
                                        synchronized(trackLock) {
                                            track?.let { old ->
                                                try { old.pause(); old.flush(); old.stop(); old.release() } catch (_: Throwable) {}
                                            }
                                            track = createOrRecreateAudioTrack(sr, ch)
                                            audioTrack = track
                                            trackSampleRate = sr
                                            trackChannels = outCh
                                            sampleRate = sr
                                            lastSampleRate = sr
                                            lastAppliedVol = desiredVolume.coerceIn(0f, 1f)
                                            lastAppliedSpeed = desiredSpeed.coerceIn(0.25f, 4.0f)
                                            anchored = false
                                        }
                                        if (track == null) {
                                            lastError = "Gagal inisialisasi AudioTrack (${sr}Hz, ${ch}ch)"
                                            outputDone = true
                                        }
                                    }

                                    val activeTrack = track
                                    if (activeTrack != null && !outputDone) {
                                        val isFloatPcm = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N &&
                                            pcmEncoding == AudioFormat.ENCODING_PCM_FLOAT
                                        val bytesPerSampleIn = if (isFloatPcm) 4 else 2
                                        val inFrames = info.size / (max(1, ch) * bytesPerSampleIn)
                                        val bufDurUs = if (sr > 0) (inFrames * 1_000_000L) / sr else 0L
                                        val bufEndPtsUs = info.presentationTimeUs + bufDurUs

                                        if (skipUntilPtsUs >= 0L && bufEndPtsUs <= skipUntilPtsUs) {
                                            // Pre-roll buffer before seek target
                                        } else if (inFrames > 0) {
                                            var skipFrames = 0
                                            if (skipUntilPtsUs >= 0L && info.presentationTimeUs < skipUntilPtsUs && sr > 0) {
                                                val trimUs = skipUntilPtsUs - info.presentationTimeUs
                                                skipFrames = ((trimUs * sr) / 1_000_000L).toInt().coerceIn(0, inFrames)
                                            }
                                            if (bufEndPtsUs >= skipUntilPtsUs) {
                                                skipUntilPtsUs = -1L
                                            }

                                            val emitFrames = inFrames - skipFrames
                                            if (emitFrames > 0) {
                                                val outBytes = emitFrames * outCh * 2
                                                if (pcmScratch.size < outBytes) {
                                                    pcmScratch = ByteArray(outBytes)
                                                }
                                                encodePcm16(outBuf, info.offset, ch, outCh, isFloatPcm, skipFrames, emitFrames, pcmScratch)

                                                if (!anchored) {
                                                    anchored = true
                                                    val emittedPtsUs = info.presentationTimeUs +
                                                        if (sr > 0) (skipFrames * 1_000_000L) / sr else 0L
                                                    anchorSrcSec = max(0.0, emittedPtsUs / 1_000_000.0)
                                                    anchorHeadFrames = try {
                                                        activeTrack.playbackHeadPosition.toLong() and 0xFFFFFFFFL
                                                    } catch (_: Throwable) { 0L }
                                                    playingAudio = true
                                                }

                                                var writtenOffset = 0
                                                while (writtenOffset < outBytes && !stoppedFlag.get() && token == sessionToken.get()) {
                                                    val n = try {
                                                        activeTrack.write(pcmScratch, writtenOffset, outBytes - writtenOffset, AudioTrack.WRITE_BLOCKING)
                                                    } catch (_: Throwable) {
                                                        -1
                                                    }
                                                    if (n <= 0) break
                                                    writtenOffset += n
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            codec.releaseOutputBuffer(outIdx, false)
                            if (isEos) {
                                outputDone = true
                            }
                        }
                    }
                }

                if (outputDone && !stoppedFlag.get() && token == sessionToken.get()) {
                    ended = true
                    playingAudio = false
                }
            } catch (t: Throwable) {
                if (!stoppedFlag.get() && t !is InterruptedException) {
                    lastError = "NativeAudio error (${fileName.ifBlank { mediaId }}): ${t.message ?: t.javaClass.simpleName}"
                    NativeRuntimeLogStore.log("audio", "error", lastError, "NativeAudioPreview")
                }
            } finally {
                playingAudio = false
                try { codec?.stop() } catch (_: Throwable) {}
                try { codec?.release() } catch (_: Throwable) {}
                try { extractor.release() } catch (_: Throwable) {}
                try { mediaHandle?.close() } catch (_: Throwable) {}
                synchronized(trackLock) {
                    val track = audioTrack
                    audioTrack = null
                    if (track != null) {
                        try { track.pause() } catch (_: Throwable) {}
                        try { track.flush() } catch (_: Throwable) {}
                        try { track.stop() } catch (_: Throwable) {}
                        try { track.release() } catch (_: Throwable) {}
                    }
                }
            }
        }

        private fun encodePcm16(
            srcBuf: ByteBuffer,
            baseOffset: Int,
            inCh: Int,
            outCh: Int,
            isFloat: Boolean,
            skipFrames: Int,
            emitFrames: Int,
            dst: ByteArray
        ) {
            val leBuf = srcBuf.duplicate().order(ByteOrder.LITTLE_ENDIAN)
            if (!isFloat && inCh == outCh) {
                val byteStart = baseOffset + skipFrames * inCh * 2
                val byteCount = emitFrames * outCh * 2
                leBuf.position(byteStart)
                leBuf.get(dst, 0, byteCount)
                return
            }

            if (!isFloat) {
                val shortBuf = leBuf.also { it.position(baseOffset) }.asShortBuffer()
                var outPos = 0
                for (f in 0 until emitFrames) {
                    val srcBase = (skipFrames + f) * inCh
                    if (outCh == 1) {
                        val s = shortBuf.get(srcBase).toInt()
                        dst[outPos++] = (s and 0xFF).toByte()
                        dst[outPos++] = ((s ushr 8) and 0xFF).toByte()
                    } else {
                        val l = shortBuf.get(srcBase).toInt()
                        val r = if (inCh > 1) shortBuf.get(srcBase + 1).toInt() else l
                        dst[outPos++] = (l and 0xFF).toByte()
                        dst[outPos++] = ((l ushr 8) and 0xFF).toByte()
                        dst[outPos++] = (r and 0xFF).toByte()
                        dst[outPos++] = ((r ushr 8) and 0xFF).toByte()
                    }
                }
                return
            }

            val floatBuf = leBuf.also { it.position(baseOffset) }.asFloatBuffer()
            var outPos = 0
            for (f in 0 until emitFrames) {
                val srcBase = (skipFrames + f) * inCh
                if (outCh == 1) {
                    val v = (floatBuf.get(srcBase).coerceIn(-1f, 1f) * 32767f).roundToInt().coerceIn(-32768, 32767)
                    dst[outPos++] = (v and 0xFF).toByte()
                    dst[outPos++] = ((v ushr 8) and 0xFF).toByte()
                } else {
                    val l = (floatBuf.get(srcBase).coerceIn(-1f, 1f) * 32767f).roundToInt().coerceIn(-32768, 32767)
                    val rVal = if (inCh > 1) floatBuf.get(srcBase + 1) else floatBuf.get(srcBase)
                    val r = (rVal.coerceIn(-1f, 1f) * 32767f).roundToInt().coerceIn(-32768, 32767)
                    dst[outPos++] = (l and 0xFF).toByte()
                    dst[outPos++] = ((l ushr 8) and 0xFF).toByte()
                    dst[outPos++] = (r and 0xFF).toByte()
                    dst[outPos++] = ((r ushr 8) and 0xFF).toByte()
                }
            }
        }
    }
}
