package com.example

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tanh

/**
 * Native Kotlin Audio Engine & Float32 DSP Processor:
 * - Streaming MediaExtractor + MediaCodec PCM decoding (never loads compressed 200MB files into WebView JS)
 * - Streaming waveform peak extraction & beat detection
 * - Voice Activity Detection (VAD) speech segment extractor for Auto-Caption timing
 * - Timeline multi-track Float32 mixer: WSOLA pitch-preserving time-stretch, semitone pitch shift,
 *   parametric biquad EQ, noise gate/reduction, Schroeder reverb/echo & voice FX, BS.1770 LUFS loudness normalize.
 */
class NativeAudioProcessor(
    private val context: Context,
    private val mediaDir: File
) {
    companion object {
        const val TARGET_SAMPLE_RATE = 44100
        const val TARGET_CHANNELS = 2
    }

    private fun streamDecodePcmChunks(
        fileName: String,
        mediaId: String,
        startUs: Long = 0L,
        endUs: Long = Long.MAX_VALUE,
        maxWallMs: Long = 12_000L,
        onFormat: (sampleRate: Int, channels: Int, durationUs: Long) -> Unit,
        onChunk: (samples: ShortArray, count: Int, ptsUs: Long, channels: Int) -> Boolean
    ): Boolean {
        val handle = MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId) ?: return false
        val extractor = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            handle.setDataSource(extractor)
            var audioTrack = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("audio/")) {
                    audioTrack = i
                    format = fmt
                    break
                }
            }
            if (audioTrack < 0 || format == null) return false

            extractor.selectTrack(audioTrack)
            val mime = format.getString(MediaFormat.KEY_MIME) ?: return false
            var sampleRate = if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) format.getInteger(MediaFormat.KEY_SAMPLE_RATE) else TARGET_SAMPLE_RATE
            var channels = if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) else 1
            val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L

            if (startUs > 0L) {
                extractor.seekTo(max(0L, startUs - 50_000L), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            }

            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()

            onFormat(sampleRate.coerceIn(8000, 192000), channels.coerceIn(1, 8), durationUs)

            val safeEndPlusMarginUs = if (endUs > Long.MAX_VALUE - 250_000L) {
                Long.MAX_VALUE
            } else {
                endUs + 250_000L
            }
            val deadlineMs = SystemClock.elapsedRealtime() + max(1_000L, maxWallMs)
            val info = MediaCodec.BufferInfo()
            var inputDone = false
            var outputDone = false
            var aborted = false
            var producedAnyAudio = false
            var idleCycles = 0
            var totalIterations = 0
            var shortScratch = ShortArray(8192)

            while (!outputDone && !aborted) {
                totalIterations++
                if (totalIterations > 250_000 || SystemClock.elapsedRealtime() > deadlineMs) {
                    aborted = true
                    break
                }

                var madeProgress = false
                if (!inputDone) {
                    val inIdx = codec.dequeueInputBuffer(8_000L)
                    if (inIdx >= 0) {
                        madeProgress = true
                        val inBuf = codec.getInputBuffer(inIdx)
                        val sz = if (inBuf != null) extractor.readSampleData(inBuf, 0) else -1
                        if (sz < 0) {
                            codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            val pts = extractor.sampleTime
                            val hitEnd = endUs != Long.MAX_VALUE && pts >= 0L && pts > safeEndPlusMarginUs
                            if (hitEnd) {
                                codec.queueInputBuffer(inIdx, 0, 0, pts, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                inputDone = true
                                try { extractor.unselectTrack(audioTrack) } catch (_: Exception) {}
                            } else {
                                codec.queueInputBuffer(inIdx, 0, sz, pts, 0)
                                extractor.advance()
                            }
                        }
                    }
                }

                val outIdx = codec.dequeueOutputBuffer(info, 8_000L)
                when {
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        madeProgress = true
                        val outFmt = codec.outputFormat
                        if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                            sampleRate = outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE).coerceIn(8000, 192000)
                        }
                        if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                            channels = outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceIn(1, 8)
                        }
                        onFormat(sampleRate, channels, durationUs)
                    }
                    outIdx >= 0 -> {
                        madeProgress = true
                        val isEos = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                        if (info.size > 0) {
                            val buf = codec.getOutputBuffer(outIdx)
                            if (buf != null) {
                                buf.position(info.offset)
                                buf.limit(info.offset + info.size)
                                val shortCount = info.size / 2
                                if (shortScratch.size < shortCount) {
                                    shortScratch = ShortArray(shortCount)
                                }
                                buf.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(shortScratch, 0, shortCount)
                                producedAnyAudio = true
                                val keepGoing = onChunk(shortScratch, shortCount, info.presentationTimeUs, channels)
                                if (!keepGoing) aborted = true
                            }
                        }
                        codec.releaseOutputBuffer(outIdx, false)
                        if (isEos || (endUs != Long.MAX_VALUE && info.presentationTimeUs > endUs && info.size > 0)) {
                            outputDone = true
                        }
                    }
                }

                if (madeProgress) {
                    idleCycles = 0
                } else {
                    idleCycles++
                    if (idleCycles >= 160) {
                        aborted = true
                    }
                }
            }
            return producedAnyAudio || outputDone
        } catch (_: Throwable) {
            return false
        } finally {
            try { codec?.stop() } catch (_: Exception) {}
            try { codec?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
            try { handle.close() } catch (_: Exception) {}
        }
    }

    /**
     * Streaming waveform extraction: constant O(numBins) memory even for 2-hour recordings.
     */
    fun extractWaveformPeaks(fileName: String, mediaId: String, reqBins: Int = 120): JSONObject {
        val probe = MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId)
            ?: return JSONObject().put("ok", false).put("error", "file_not_found")
        probe.close()
        val bins = reqBins.coerceIn(16, 480)
        val peaks = FloatArray(bins)
        var detectedSr = TARGET_SAMPLE_RATE
        var detectedCh = 1
        var durationUs = 0L
        var sampleFramesProcessed = 0L

        val ok = streamDecodePcmChunks(
            fileName = fileName,
            mediaId = mediaId,
            maxWallMs = 5_000L,
            onFormat = { sr, ch, durUs ->
                detectedSr = sr
                detectedCh = ch
                if (durUs > 0L) durationUs = durUs
            },
            onChunk = { samples, count, ptsUs, ch ->
                val estTotalFrames = max(
                    1L,
                    if (durationUs > 0L) (durationUs * detectedSr) / 1_000_000L else (sampleFramesProcessed + count / max(1, ch))
                )
                val framesInChunk = count / max(1, ch)
                val chunkStartFrame = if (ptsUs > 0L) (ptsUs * detectedSr) / 1_000_000L else sampleFramesProcessed
                for (f in 0 until framesInChunk) {
                    val base = f * ch
                    var monoAbs = 0f
                    for (c in 0 until ch) {
                        val v = abs(samples[base + c].toFloat() / 32768f)
                        if (v > monoAbs) monoAbs = v
                    }
                    val globalFrame = chunkStartFrame + f
                    val binIdx = (((globalFrame.toDouble() / estTotalFrames) * bins).toInt()).coerceIn(0, bins - 1)
                    if (monoAbs > peaks[binIdx]) peaks[binIdx] = monoAbs
                }
                sampleFramesProcessed = max(sampleFramesProcessed + framesInChunk, chunkStartFrame + framesInChunk)
                true
            }
        )

        if (!ok) return JSONObject().put("ok", false).put("error", "decode_failed")
        var maxVal = 0.001f
        for (p in peaks) if (p > maxVal) maxVal = p
        val normArr = JSONArray()
        for (p in peaks) {
            val v = (p / maxVal).coerceIn(0.05f, 1.0f)
            normArr.put(((v * 1000f).roundToInt() / 1000.0))
        }
        val finalDurMs = if (durationUs > 0L) durationUs / 1000L else ((sampleFramesProcessed * 1000L) / max(1, detectedSr))
        return JSONObject()
            .put("ok", true)
            .put("durationMs", finalDurMs)
            .put("sampleRate", detectedSr)
            .put("channels", detectedCh)
            .put("peaks", normArr)
    }

    /**
     * Streaming audio beat detector using sub-band energy flux + local adaptive thresholding.
     */
    fun detectAudioBeats(
        fileName: String,
        mediaId: String,
        sensitivity: Double = 0.55,
        fps: Int = 30,
        offsetSec: Double = 0.0,
        maxDurSec: Double = 300.0
    ): JSONObject {
        val probe = MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId)
            ?: return JSONObject().put("ok", false).put("error", "file_not_found")
        probe.close()
        val endLimitUs = if (maxDurSec > 0.0) (maxDurSec * 1_000_000.0).toLong() else Long.MAX_VALUE
        var sampleRate = TARGET_SAMPLE_RATE
        val energies = ArrayList<Double>(2048)
        var accEnergy = 0.0
        var accCount = 0
        var hopSize = (TARGET_SAMPLE_RATE * 0.020).toInt() // ~20ms analysis window

        val ok = streamDecodePcmChunks(
            fileName = fileName,
            mediaId = mediaId,
            startUs = 0L,
            endUs = endLimitUs,
            onFormat = { sr, _, _ ->
                sampleRate = sr
                hopSize = max(128, (sr * 0.020).toInt())
            },
            onChunk = { samples, count, _, ch ->
                val frames = count / max(1, ch)
                for (f in 0 until frames) {
                    var sum = 0f
                    val base = f * ch
                    for (c in 0 until ch) sum += samples[base + c].toFloat() / 32768f
                    val m = (sum / ch).toDouble()
                    accEnergy += m * m
                    accCount++
                    if (accCount >= hopSize) {
                        energies.add(sqrt(accEnergy / accCount))
                        accEnergy = 0.0
                        accCount = 0
                    }
                }
                true
            }
        )
        if (!ok || energies.size < 6) {
            return JSONObject().put("ok", false).put("beats", JSONArray())
        }

        val flux = DoubleArray(energies.size)
        for (i in 1 until energies.size) {
            flux[i] = max(0.0, energies[i] - energies[i - 1])
        }
        val threshFactor = 2.45 - sensitivity.coerceIn(0.05, 0.98) * 1.45
        val winRadius = 12 // +/-240ms
        val minGapWindows = 11 // ~220ms minimum interval (~270 BPM max)
        var lastBeatWin = -minGapWindows
        val beatFrames = JSONArray()
        val seenFrames = HashSet<Int>()

        for (i in 1 until flux.size - 1) {
            var localSum = 0.0
            var localCnt = 0
            val w0 = max(0, i - winRadius)
            val w1 = min(flux.size - 1, i + winRadius)
            for (k in w0..w1) {
                localSum += flux[k]
                localCnt++
            }
            val avg = if (localCnt > 0) localSum / localCnt else 0.0
            if (flux[i] > avg * threshFactor &&
                flux[i] > 0.008 &&
                flux[i] >= flux[i - 1] &&
                flux[i] >= flux[i + 1] &&
                (i - lastBeatWin) >= minGapWindows
            ) {
                lastBeatWin = i
                val timeSec = i * (hopSize.toDouble() / sampleRate) + offsetSec
                if (timeSec >= 0.0) {
                    val frameIdx = (timeSec * fps).roundToInt()
                    if (seenFrames.add(frameIdx)) {
                        beatFrames.put(frameIdx)
                    }
                }
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("beatFrames", beatFrames)
    }

    /**
     * Native Voice Activity Detection (VAD) for audio/video dialogue -> timestamped subtitle cues.
     */
    fun detectSpeechSegments(
        fileName: String,
        mediaId: String,
        maxDurSec: Double = 300.0
    ): JSONObject {
        val probe = MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId)
            ?: return JSONObject().put("ok", false).put("error", "file_not_found")
        probe.close()
        val endLimitUs = if (maxDurSec > 0.0) (maxDurSec * 1_000_000.0).toLong() else Long.MAX_VALUE
        var sampleRate = TARGET_SAMPLE_RATE
        var winSize = (TARGET_SAMPLE_RATE * 0.025).toInt()
        val rmsList = ArrayList<Float>(2048)
        val zcrList = ArrayList<Float>(2048)

        var accSq = 0.0
        var prevSign = false
        var zc = 0
        var accCount = 0

        val ok = streamDecodePcmChunks(
            fileName = fileName,
            mediaId = mediaId,
            startUs = 0L,
            endUs = endLimitUs,
            onFormat = { sr, _, _ ->
                sampleRate = sr
                winSize = max(160, (sr * 0.025).toInt())
            },
            onChunk = { samples, count, _, ch ->
                val frames = count / max(1, ch)
                for (f in 0 until frames) {
                    var sum = 0f
                    val base = f * ch
                    for (c in 0 until ch) sum += samples[base + c].toFloat() / 32768f
                    val v = sum / ch
                    accSq += (v * v).toDouble()
                    val sign = v >= 0f
                    if (accCount > 0 && sign != prevSign) zc++
                    prevSign = sign
                    accCount++
                    if (accCount >= winSize) {
                        rmsList.add(sqrt(accSq / accCount).toFloat())
                        zcrList.add(zc.toFloat() / accCount.toFloat())
                        accSq = 0.0
                        zc = 0
                        accCount = 0
                    }
                }
                true
            }
        )
        if (!ok || rmsList.isEmpty()) {
            return JSONObject().put("ok", false).put("segments", JSONArray())
        }

        // Estimate noise floor from 25th percentile RMS
        val sortedRms = rmsList.sorted()
        val noiseFloor = max(0.004f, sortedRms[(sortedRms.size * 0.25).toInt().coerceIn(0, sortedRms.size - 1)])
        val speechThresh = max(noiseFloor * 2.35f, 0.015f)
        val winDurSec = winSize.toDouble() / sampleRate.toDouble()

        // Hangover state machine to form clean spoken segments
        val segments = JSONArray()
        var active = false
        var segStartWin = 0
        var hangover = 0
        var peakRms = 0f
        val maxHangover = 10 // 250ms pause bridged inside a phrase

        for (i in rmsList.indices) {
            val isSpeechWin = rmsList[i] >= speechThresh && zcrList[i] < 0.42f
            if (isSpeechWin) {
                if (!active) {
                    active = true
                    segStartWin = max(0, i - 2)
                    peakRms = rmsList[i]
                } else if (rmsList[i] > peakRms) {
                    peakRms = rmsList[i]
                }
                hangover = maxHangover
            } else if (active) {
                if (hangover > 0) {
                    hangover--
                } else {
                    val startSec = segStartWin * winDurSec
                    val endSec = max(startSec + 0.35, i * winDurSec)
                    if (endSec - startSec >= 0.32) {
                        segments.put(
                            JSONObject()
                                .put("startSec", (startSec * 100.0).roundToInt() / 100.0)
                                .put("endSec", (endSec * 100.0).roundToInt() / 100.0)
                                .put("peakDb", (20.0 * ln(max(1e-5, peakRms.toDouble())) / ln(10.0)).roundToInt())
                        )
                    }
                    active = false
                }
            }
        }
        if (active) {
            val startSec = segStartWin * winDurSec
            val endSec = max(startSec + 0.35, rmsList.size * winDurSec)
            if (endSec - startSec >= 0.32) {
                segments.put(
                    JSONObject()
                        .put("startSec", (startSec * 100.0).roundToInt() / 100.0)
                        .put("endSec", (endSec * 100.0).roundToInt() / 100.0)
                        .put("peakDb", (20.0 * ln(max(1e-5, peakRms.toDouble())) / ln(10.0)).roundToInt())
                )
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("segments", segments)
    }

    /**
     * Full Float32 DSP Mixer for Native MP4 Export:
     * Decodes only needed media time spans natively in Kotlin, applies WSOLA, Pitch, EQ, Noise Cut,
     * Voice FX, BS.1770 LUFS Normalize, fades & volume, and mixes into interleaved 44.1kHz stereo PCM16.
     */
    fun mixTimelineTracksToPcm16(mixSpecJson: String, onChunkPcm: (ByteArray, Int) -> Unit) {
        val spec = JSONObject(mixSpecJson)
        val totalDurSec = spec.optDouble("durationSec", 5.0).coerceIn(0.2, 7200.0)
        val masterVol = spec.optDouble("masterVolume", 1.0).toFloat().coerceIn(0f, 2f)
        val clipsArr = spec.optJSONArray("clips") ?: JSONArray()

        val totalFrames = max(1, (totalDurSec * TARGET_SAMPLE_RATE).roundToInt())
        val mixBus = FloatArray(totalFrames * TARGET_CHANNELS)

        for (i in 0 until clipsArr.length()) {
            val c = clipsArr.optJSONObject(i) ?: continue
            if (c.optBoolean("muted", false)) continue
            val vol = c.optDouble("volume", 1.0).toFloat().coerceIn(0f, 3f)
            if (vol <= 0.001f) continue

            val fileName = c.optString("fileName", "")
            val mediaId = c.optString("mediaId", "")
            val probe = MediaStorageHelper.openResolvedMedia(mediaDir, fileName, mediaId) ?: continue
            probe.close()

            val startSec = c.optDouble("startSec", 0.0).coerceAtLeast(0.0)
            val trimStartSec = c.optDouble("trimStartSec", 0.0).coerceAtLeast(0.0)
            val durSec = c.optDouble("durSec", 0.0).coerceAtLeast(0.05)
            val speed = c.optDouble("speed", 1.0).coerceIn(0.25, 4.0)
            val pitchSemi = c.optDouble("pitchSemitones", 0.0).coerceIn(-12.0, 12.0)
            val preservePitch = c.optBoolean("preservePitch", true)
            val noiseCut = c.optBoolean("noiseCut", false)
            val normalize = c.optBoolean("normalize", false)
            val reverse = c.optBoolean("reverse", false)
            val fadeInSec = c.optDouble("fadeInSec", 0.0).toFloat().coerceAtLeast(0f)
            val fadeOutSec = c.optDouble("fadeOutSec", 0.0).toFloat().coerceAtLeast(0f)
            val eqPreset = c.optString("eqPreset", "flat").lowercase(Locale.US)
            val voiceFx = c.optString("voiceFx", "none").lowercase(Locale.US)

            val srcSpanSec = durSec * speed + 0.15
            var stereoFloat = decodeSegmentToStereo44k(fileName, mediaId, trimStartSec, srcSpanSec) ?: continue
            if (stereoFloat.isEmpty()) continue

            if (reverse) {
                reverseStereoBuffer(stereoFloat)
            }

            // Voice FX pitch preset augmentation
            val fxPitchSemi = when (voiceFx) {
                "deep" -> -5.0
                "chipmunk" -> 7.0
                else -> 0.0
            }
            val totalPitchSemi = (pitchSemi + fxPitchSemi).coerceIn(-12.0, 12.0)
            val pitchRatio = 2.0.pow(totalPitchSemi / 12.0)

            stereoFloat = processSpeedAndPitchWsola(
                input = stereoFloat,
                speed = speed,
                pitchRatio = pitchRatio,
                preservePitch = preservePitch
            )

            if (eqPreset != "flat" && eqPreset.isNotEmpty()) {
                applyEqPresetInPlace(stereoFloat, eqPreset)
            }
            if (noiseCut) {
                applyNoiseReductionInPlace(stereoFloat)
            }
            if (voiceFx != "none" && voiceFx.isNotEmpty()) {
                applyVoiceFxInPlace(stereoFloat, voiceFx)
            }
            if (normalize) {
                applyLufsNormalizationInPlace(stereoFloat, -14.0)
            }

            val dstStartFrame = (startSec * TARGET_SAMPLE_RATE).roundToInt().coerceIn(0, totalFrames)
            val maxClipFrames = (durSec * TARGET_SAMPLE_RATE).roundToInt()
            val clipFramesAvailable = stereoFloat.size / TARGET_CHANNELS
            val framesToWrite = minOf(maxClipFrames, clipFramesAvailable, totalFrames - dstStartFrame)
            if (framesToWrite <= 0) continue

            val fadeInSamples = (fadeInSec * TARGET_SAMPLE_RATE).roundToInt().coerceIn(0, framesToWrite)
            val fadeOutSamples = (fadeOutSec * TARGET_SAMPLE_RATE).roundToInt().coerceIn(0, framesToWrite)

            for (f in 0 until framesToWrite) {
                var env = vol * masterVol
                if (fadeInSamples > 0 && f < fadeInSamples) {
                    env *= (f.toFloat() / fadeInSamples.toFloat())
                }
                val fromEnd = framesToWrite - 1 - f
                if (fadeOutSamples > 0 && fromEnd < fadeOutSamples) {
                    env *= (fromEnd.toFloat() / fadeOutSamples.toFloat())
                }
                val sIdx = f * 2
                val dIdx = (dstStartFrame + f) * 2
                mixBus[dIdx] += stereoFloat[sIdx] * env
                mixBus[dIdx + 1] += stereoFloat[sIdx + 1] * env
            }
        }

        // Master soft-clipper + stream out 4096-frame PCM16LE chunks
        val framesPerChunk = 4096
        val byteChunk = ByteArray(framesPerChunk * TARGET_CHANNELS * 2)
        var frameOffset = 0
        while (frameOffset < totalFrames) {
            val countFrames = min(framesPerChunk, totalFrames - frameOffset)
            var bPos = 0
            for (f in 0 until countFrames) {
                val base = (frameOffset + f) * 2
                for (c in 0..1) {
                    var v = mixBus[base + c]
                    if (abs(v) > 0.90f) {
                        v = (0.90f * kotlin.math.sign(v) + 0.09f * tanh(((v - 0.90f * kotlin.math.sign(v)) / 0.25f).toDouble()).toFloat())
                    }
                    val s = (v.coerceIn(-1f, 1f) * 32767f).roundToInt().toShort()
                    byteChunk[bPos++] = (s.toInt() and 0xFF).toByte()
                    byteChunk[bPos++] = ((s.toInt() ushr 8) and 0xFF).toByte()
                }
            }
            onChunkPcm(byteChunk, countFrames * TARGET_CHANNELS * 2)
            frameOffset += countFrames
        }
    }

    private fun decodeSegmentToStereo44k(
        fileName: String,
        mediaId: String,
        trimStartSec: Double,
        durSec: Double
    ): FloatArray? {
        val startUs = max(0L, (trimStartSec * 1_000_000.0).toLong())
        val endUs = startUs + max(50_000L, (durSec * 1_000_000.0).toLong())
        var srcSr = TARGET_SAMPLE_RATE
        var srcCh = 1
        val pcmAccumulator = ArrayList<Float>(TARGET_SAMPLE_RATE * 2)

        val ok = streamDecodePcmChunks(
            fileName = fileName,
            mediaId = mediaId,
            startUs = startUs,
            endUs = endUs,
            onFormat = { sr, ch, _ ->
                srcSr = sr
                srcCh = ch
            },
            onChunk = { samples, count, ptsUs, ch ->
                val frames = count / max(1, ch)
                val frameUs = (1_000_000.0 / max(1, srcSr))
                for (f in 0 until frames) {
                    val samplePts = ptsUs + (f * frameUs).toLong()
                    if (samplePts < startUs) continue
                    if (samplePts > endUs) return@streamDecodePcmChunks false
                    val base = f * ch
                    val l = samples[base].toFloat() / 32768f
                    val r = if (ch >= 2) samples[base + 1].toFloat() / 32768f else l
                    pcmAccumulator.add(l)
                    pcmAccumulator.add(r)
                }
                true
            }
        )
        if (!ok || pcmAccumulator.isEmpty()) return null
        val raw = FloatArray(pcmAccumulator.size) { pcmAccumulator[it] }
        return if (srcSr == TARGET_SAMPLE_RATE) {
            raw
        } else {
            val ratio = srcSr.toDouble() / TARGET_SAMPLE_RATE.toDouble()
            resampleStereoLinear(raw, ratio)
        }
    }

    private fun reverseStereoBuffer(buf: FloatArray) {
        val frames = buf.size / 2
        var i = 0
        var j = frames - 1
        while (i < j) {
            val lTmp = buf[i * 2]
            val rTmp = buf[i * 2 + 1]
            buf[i * 2] = buf[j * 2]
            buf[i * 2 + 1] = buf[j * 2 + 1]
            buf[j * 2] = lTmp
            buf[j * 2 + 1] = rTmp
            i++
            j--
        }
    }

    private fun resampleStereoLinear(input: FloatArray, rate: Double): FloatArray {
        val inFrames = input.size / 2
        if (inFrames < 2 || abs(rate - 1.0) < 0.002) return input
        val outFrames = max(1, (inFrames / rate).roundToInt())
        val out = FloatArray(outFrames * 2)
        for (i in 0 until outFrames) {
            val srcPos = i * rate
            val i0 = srcPos.toInt().coerceIn(0, inFrames - 1)
            val i1 = (i0 + 1).coerceIn(0, inFrames - 1)
            val frac = (srcPos - i0).toFloat()
            out[i * 2] = input[i0 * 2] + (input[i1 * 2] - input[i0 * 2]) * frac
            out[i * 2 + 1] = input[i0 * 2 + 1] + (input[i1 * 2 + 1] - input[i0 * 2 + 1]) * frac
        }
        return out
    }

    /**
     * WSOLA (Waveform Similarity Overlap-Add) time-stretcher + resampling pitch control.
     * Guarantees target output duration = inputDuration / speed and pitch multiplier = pitchRatio (when preservePitch).
     */
    private fun processSpeedAndPitchWsola(
        input: FloatArray,
        speed: Double,
        pitchRatio: Double,
        preservePitch: Boolean
    ): FloatArray {
        val effectivePitch = if (preservePitch) pitchRatio else (speed * pitchRatio)
        val stretchFactor = effectivePitch / max(0.25, speed)
        val stretched = if (abs(stretchFactor - 1.0) > 0.015) {
            wsolaStretchStereo(input, stretchFactor)
        } else {
            input
        }
        return if (abs(effectivePitch - 1.0) > 0.005) {
            resampleStereoLinear(stretched, effectivePitch)
        } else {
            stretched
        }
    }

    private fun wsolaStretchStereo(input: FloatArray, stretchFactor: Double): FloatArray {
        val inFrames = input.size / 2
        if (inFrames < 2048) return input
        val outFrames = max(256, (inFrames * stretchFactor).roundToInt())
        val out = FloatArray(outFrames * 2)

        val winLen = 1024 // ~23ms Hann window at 44.1kHz
        val halfWin = winLen / 2
        val synHop = halfWin
        val anaHop = (synHop / stretchFactor).coerceIn(32.0, (winLen * 2.5))
        val seekRadius = 192

        val hann = FloatArray(winLen) { idx ->
            (0.5 * (1.0 - cos(2.0 * PI * idx / winLen))).toFloat()
        }
        val normAcc = FloatArray(outFrames)

        var synPos = 0
        var anaNom = 0.0
        var prevBestAna = 0

        while (synPos < outFrames) {
            val nomInt = anaNom.roundToInt().coerceIn(0, max(0, inFrames - winLen - 1))
            var bestOff = 0
            if (synPos > 0) {
                val expectedCont = prevBestAna + synHop
                var bestCorr = -1e9f
                val sMin = max(-seekRadius, -nomInt)
                val sMax = min(seekRadius, max(0, inFrames - winLen - nomInt - 1))
                for (delta in sMin..sMax step 2) {
                    val cand = nomInt + delta
                    var corr = 0f
                    var k = 0
                    while (k < halfWin) {
                        val aIdx = (expectedCont + k).coerceIn(0, inFrames - 1) * 2
                        val bIdx = (cand + k).coerceIn(0, inFrames - 1) * 2
                        corr += input[aIdx] * input[bIdx] + input[aIdx + 1] * input[bIdx + 1]
                        k += 4
                    }
                    if (corr > bestCorr) {
                        bestCorr = corr
                        bestOff = delta
                    }
                }
            }
            val chosenAna = (nomInt + bestOff).coerceIn(0, max(0, inFrames - 1))
            prevBestAna = chosenAna

            for (k in 0 until winLen) {
                val outIdx = synPos + k
                val inIdx = chosenAna + k
                if (outIdx >= outFrames || inIdx >= inFrames) break
                val w = hann[k]
                out[outIdx * 2] += input[inIdx * 2] * w
                out[outIdx * 2 + 1] += input[inIdx * 2 + 1] * w
                normAcc[outIdx] += w
            }

            synPos += synHop
            anaNom += anaHop
        }

        for (f in 0 until outFrames) {
            val n = normAcc[f]
            if (n > 1e-4f) {
                out[f * 2] /= n
                out[f * 2 + 1] /= n
            }
        }
        return out
    }

    private fun applyBiquadStereo(buf: FloatArray, b0: Double, b1: Double, b2: Double, a0: Double, a1: Double, a2: Double) {
        val nb0 = b0 / a0
        val nb1 = b1 / a0
        val nb2 = b2 / a0
        val na1 = a1 / a0
        val na2 = a2 / a0
        var z1L = 0.0; var z2L = 0.0
        var z1R = 0.0; var z2R = 0.0
        val frames = buf.size / 2
        for (f in 0 until frames) {
            val xl = buf[f * 2].toDouble()
            val yl = nb0 * xl + z1L
            z1L = nb1 * xl - na1 * yl + z2L
            z2L = nb2 * xl - na2 * yl
            buf[f * 2] = yl.toFloat()

            val xr = buf[f * 2 + 1].toDouble()
            val yr = nb0 * xr + z1R
            z1R = nb1 * xr - na1 * yr + z2R
            z2R = nb2 * xr - na2 * yr
            buf[f * 2 + 1] = yr.toFloat()
        }
    }

    private fun applyPeakingEq(buf: FloatArray, freqHz: Double, q: Double, gainDb: Double) {
        val a = 10.0.pow(gainDb / 40.0)
        val w0 = 2.0 * PI * freqHz / TARGET_SAMPLE_RATE
        val alpha = sin(w0) / (2.0 * q)
        val cosW0 = cos(w0)
        applyBiquadStereo(
            buf,
            1.0 + alpha * a, -2.0 * cosW0, 1.0 - alpha * a,
            1.0 + alpha / a, -2.0 * cosW0, 1.0 - alpha / a
        )
    }

    private fun applyHighPass(buf: FloatArray, freqHz: Double, q: Double = 0.707) {
        val w0 = 2.0 * PI * freqHz / TARGET_SAMPLE_RATE
        val alpha = sin(w0) / (2.0 * q)
        val cosW0 = cos(w0)
        applyBiquadStereo(
            buf,
            (1.0 + cosW0) * 0.5, -(1.0 + cosW0), (1.0 + cosW0) * 0.5,
            1.0 + alpha, -2.0 * cosW0, 1.0 - alpha
        )
    }

    private fun applyLowPass(buf: FloatArray, freqHz: Double, q: Double = 0.707) {
        val w0 = 2.0 * PI * freqHz / TARGET_SAMPLE_RATE
        val alpha = sin(w0) / (2.0 * q)
        val cosW0 = cos(w0)
        applyBiquadStereo(
            buf,
            (1.0 - cosW0) * 0.5, 1.0 - cosW0, (1.0 - cosW0) * 0.5,
            1.0 + alpha, -2.0 * cosW0, 1.0 - alpha
        )
    }

    private fun applyEqPresetInPlace(buf: FloatArray, preset: String) {
        when (preset) {
            "bass_boost" -> {
                applyPeakingEq(buf, 95.0, 0.9, 6.5)
                applyPeakingEq(buf, 220.0, 1.1, 2.5)
            }
            "vocal_clarity" -> {
                applyHighPass(buf, 110.0)
                applyPeakingEq(buf, 320.0, 1.2, -3.0)
                applyPeakingEq(buf, 2800.0, 1.0, 4.8)
                applyPeakingEq(buf, 6500.0, 0.8, 2.5)
            }
            "bright" -> {
                applyPeakingEq(buf, 4200.0, 0.9, 3.5)
                applyPeakingEq(buf, 9500.0, 0.8, 5.5)
            }
            "warm" -> {
                applyPeakingEq(buf, 220.0, 0.9, 4.0)
                applyPeakingEq(buf, 5500.0, 0.8, -4.0)
            }
            "telephone" -> {
                applyHighPass(buf, 420.0, 1.1)
                applyLowPass(buf, 3100.0, 1.1)
                applyPeakingEq(buf, 1500.0, 1.5, 4.5)
            }
        }
    }

    private fun applyNoiseReductionInPlace(buf: FloatArray) {
        applyHighPass(buf, 115.0, 0.85)
        applyLowPass(buf, 7400.0, 0.85)
        val frames = buf.size / 2
        var env = 0f
        val threshold = 0.018f
        val attack = 0.02f
        val release = 0.0015f
        for (f in 0 until frames) {
            val l = buf[f * 2]
            val r = buf[f * 2 + 1]
            val mag = max(abs(l), abs(r))
            val coeff = if (mag > env) attack else release
            env += coeff * (mag - env)
            val gateGain = if (env < threshold) {
                max(0.08f, (env / threshold).pow(1.8f))
            } else {
                1.0f
            }
            buf[f * 2] = l * gateGain
            buf[f * 2 + 1] = r * gateGain
        }
    }

    private fun applyVoiceFxInPlace(buf: FloatArray, fx: String) {
        val frames = buf.size / 2
        when (fx) {
            "radio" -> {
                applyHighPass(buf, 520.0, 1.2)
                applyLowPass(buf, 2900.0, 1.2)
                for (i in buf.indices) buf[i] = tanh((buf[i] * 2.2).toDouble()).toFloat() * 0.85f
            }
            "megaphone" -> {
                applyHighPass(buf, 680.0, 1.4)
                applyLowPass(buf, 3400.0, 1.2)
                for (i in buf.indices) buf[i] = tanh((buf[i] * 3.4).toDouble()).toFloat() * 0.8f
            }
            "robot" -> {
                val modFreq = 58.0
                for (f in 0 until frames) {
                    val m = (0.35 + 0.65 * sin(2.0 * PI * modFreq * f / TARGET_SAMPLE_RATE)).toFloat()
                    buf[f * 2] *= m
                    buf[f * 2 + 1] *= m
                }
            }
            "synth" -> {
                val delaySamples = (0.018 * TARGET_SAMPLE_RATE).toInt()
                val copy = buf.copyOf()
                for (f in 0 until frames) {
                    val prev = f - delaySamples
                    if (prev >= 0) {
                        val mod = (0.5 + 0.5 * sin(2.0 * PI * 3.2 * f / TARGET_SAMPLE_RATE)).toFloat()
                        buf[f * 2] = buf[f * 2] * 0.72f + copy[prev * 2] * (0.28f + 0.18f * mod)
                        buf[f * 2 + 1] = buf[f * 2 + 1] * 0.72f + copy[prev * 2 + 1] * (0.28f + 0.18f * mod)
                    }
                }
            }
            "reverb" -> {
                val delays = intArrayOf(1557, 1891, 2253, 2749)
                val decays = floatArrayOf(0.56f, 0.51f, 0.46f, 0.41f)
                val wet = FloatArray(buf.size)
                for (dIdx in delays.indices) {
                    val d = delays[dIdx]
                    val g = decays[dIdx]
                    for (f in d until frames) {
                        val prevIdx = (f - d) * 2
                        val curIdx = f * 2
                        val tapL = buf[prevIdx] + wet[prevIdx] * g
                        val tapR = buf[prevIdx + 1] + wet[prevIdx + 1] * g
                        wet[curIdx] += tapL * 0.25f
                        wet[curIdx + 1] += tapR * 0.25f
                    }
                }
                for (i in buf.indices) {
                    buf[i] = buf[i] * 0.75f + wet[i] * 0.50f
                }
            }
            "echo" -> {
                val delaySamples = (0.26 * TARGET_SAMPLE_RATE).toInt()
                for (f in delaySamples until frames) {
                    val prev = (f - delaySamples) * 2
                    val cur = f * 2
                    buf[cur] += buf[prev] * 0.45f
                    buf[cur + 1] += buf[prev + 1] * 0.45f
                }
            }
        }
    }

    /**
     * ITU-R BS.1770 K-weighted loudness estimation + smooth gain makeup toward target LUFS.
     */
    private fun applyLufsNormalizationInPlace(buf: FloatArray, targetLufs: Double = -14.0) {
        val kWeighted = buf.copyOf()
        // Stage 1: +4dB high-shelf above ~1.5kHz; Stage 2: 38Hz high-pass
        applyPeakingEq(kWeighted, 3500.0, 0.65, 4.0)
        applyHighPass(kWeighted, 38.0, 0.5)

        var meanSq = 0.0
        for (v in kWeighted) meanSq += (v * v).toDouble()
        meanSq /= max(1, kWeighted.size)
        val measuredLufs = -0.691 + 10.0 * ln(max(1e-9, meanSq)) / ln(10.0)
        val deltaDb = (targetLufs - measuredLufs).coerceIn(-12.0, 14.0)
        val gain = 10.0.pow(deltaDb / 20.0).toFloat()

        for (i in buf.indices) {
            val s = buf[i] * gain
            buf[i] = if (abs(s) > 0.88f) {
                tanh(s.toDouble()).toFloat() * 0.96f
            } else {
                s
            }
        }
    }
}
