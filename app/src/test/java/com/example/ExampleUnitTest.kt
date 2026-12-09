package com.example

import org.junit.Assert.*
import org.junit.Test

/**
 * Example local unit test, which will execute on the development machine (host).
 *
 * See [testing documentation](http://d.android.com/tools/testing).
 */
class ExampleUnitTest {
  @Test
  fun addition_isCorrect() {
    assertEquals(4, 2 + 2)
  }

  @Test
  fun videoProxyWorker_hdDetectionAndDimensions() {
    assertTrue(VideoProxyWorker.isHighDefinitionVideo(1920, 1080))
    assertTrue(VideoProxyWorker.isHighDefinitionVideo(1080, 1920))
    assertTrue(VideoProxyWorker.isHighDefinitionVideo(1280, 720))
    assertFalse(VideoProxyWorker.isHighDefinitionVideo(640, 480))
    assertFalse(VideoProxyWorker.isHighDefinitionVideo(0, 720))

    val (wLand, hLand) = VideoProxyWorker.computeProxyDimensions(1920, 1080)
    assertTrue(wLand <= 640 && hLand <= 480)
    assertEquals(0, wLand % 2)
    assertEquals(0, hLand % 2)
    assertEquals(640, wLand)
    assertEquals(360, hLand)

    val (wPort, hPort) = VideoProxyWorker.computeProxyDimensions(1080, 1920)
    assertTrue(hPort <= 640 && wPort <= 480)
    assertEquals(0, wPort % 2)
    assertEquals(0, hPort % 2)
    assertEquals(360, wPort)
    assertEquals(640, hPort)

    assertEquals("proxy_abc123.mp4", VideoProxyWorker.proxyFileNameForId("abc123"))
  }

  @Test
  fun nativeVisionAlgorithms_ransacStabilizerAndSceneTracker() {
    val w = 192
    val h = 108
    data class Blob(val x: Float, val y: Float, val r: Float, val a: Float)
    val blobs = ArrayList<Blob>()
    for (gy in 18..90 step 18) {
      for (gx in 24..168 step 24) {
        blobs.add(Blob(gx.toFloat(), gy.toFloat(), 95f, if ((gx + gy) % 36 == 0) 90f else -85f))
      }
    }

    fun makeScene(camDx: Float, camDy: Float, fgCenterX: Float?): FloatArray {
      val buf = FloatArray(w * h)
      for (y in 0 until h) {
        for (x in 0 until w) {
          val sx = x - camDx
          val sy = y - camDy
          var v = 128f + (sx - 96f) * 0.2f + (sy - 54f) * 0.15f
          for (b in blobs) {
            val dx = sx - b.x
            val dy = sy - b.y
            v += b.a * kotlin.math.exp(-(dx * dx + dy * dy) / b.r)
          }
          if (fgCenterX != null && kotlin.math.abs(x - fgCenterX) < 18f && kotlin.math.abs(y - 54) < 16) {
            v = if (((x - fgCenterX).toInt() + (y - 54)) % 2 == 0) 235f else 20f
          }
          buf[y * w + x] = v.coerceIn(0f, 255f)
        }
      }
      return buf
    }

    val prev = makeScene(0f, 0f, 96f)
    val cur = makeScene(3.5f, -2.5f, 110f)
    val est = NativeVisionAlgorithms.estimateInterFrameMotion(prev, cur, w, h, 14)
    assertTrue("Expected dx~3.5, got ${est.dx}", kotlin.math.abs(est.dx - 3.5) < 0.75)
    assertTrue("Expected dy~-2.5, got ${est.dy}", kotlin.math.abs(est.dy - (-2.5)) < 0.75)
    assertTrue("Expected RANSAC consensus >= 6", est.inlierCount >= 6)

    // Verify multi-point X SceneTrackRunner tracks 4+ features across moving frames
    val runner = NativeVisionAlgorithms.SceneTrackRunner(
      aw = w,
      ah = h,
      projWidth = 1920f,
      projHeight = 1080f,
      analysisScale = 0.1f,
      targetPerFrame = 8,
      minTrackFrames = 2
    )
    runner.stepFrame(0, 3, 0, makeScene(0f, 0f, null))
    runner.stepFrame(1, 3, 2, makeScene(3f, -1f, null))
    val preview = runner.stepFrame(2, 3, 4, makeScene(6f, -2f, null))
    assertTrue("Expected >= 4 active X markers, got ${preview.size}", preview.size >= 4)
    val tracks = runner.buildFinalTracks(3)
    assertTrue("Expected >= 4 finalized tracks, got ${tracks.size}", tracks.size >= 4)
  }

  @Test
  fun nativeVideoAnalyzer_secondsToMicrosHandlesLongClipsWithoutOverflow() {
    // 2200s (>36.6 min) exceeds signed 32-bit Int microsecond max (~2147.48s)
    assertEquals(2_200_000_000L, NativeVideoAnalyzer.secondsToMicros(2200.0))
    assertEquals(3_600_500_000L, NativeVideoAnalyzer.secondsToMicros(3600.5))
    assertEquals(0L, NativeVideoAnalyzer.secondsToMicros(-5.0))
    assertEquals(0L, NativeVideoAnalyzer.secondsToMicros(Double.NaN))
    assertEquals(33_333L, NativeVideoAnalyzer.secondsToMicros(1.0 / 30.0))
  }

  @Test
  fun videoProxyWorker_analysisAndPlaybackPauseStatesAreIndependent() {
    val tmpDir = kotlin.io.path.createTempDirectory("mf_proxy_test").toFile()
    val worker = VideoProxyWorker(
      mediaDir = tmpDir,
      onProxyReady = { _, _ -> },
      onStatusChanged = { _ -> }
    )
    try {
      assertFalse(worker.isPaused())
      worker.setPlaybackActive(true)
      assertTrue(worker.isPlaybackPaused())
      assertFalse(worker.isAnalysisPaused())
      assertTrue(worker.isPaused())

      // Overlapping analysis jobs must not clobber or clear playback pause state
      worker.setAnalysisActive(true)
      worker.setAnalysisActive(true)
      assertTrue(worker.isAnalysisPaused())
      assertTrue(worker.isPlaybackPaused())

      worker.setAnalysisActive(false)
      assertTrue(worker.isAnalysisPaused())
      worker.setAnalysisActive(false)
      assertFalse(worker.isAnalysisPaused())
      assertTrue("Playback pause must stay active when analysis finishes", worker.isPlaybackPaused())
      assertTrue(worker.isPaused())

      // Extra false call must clamp safely at 0
      worker.setAnalysisActive(false)
      worker.setPlaybackActive(false)
      assertFalse(worker.isPaused())
    } finally {
      worker.release()
      tmpDir.deleteRecursively()
    }
  }

  @Test
  fun nativePlaybackHelpers_seekPrerollDoesNotCountDroppedFramesOnFirstKeyframe() {
    // 1. Seek to 4,000,000us (4.0s). First decoded keyframe arrives at 2,000,000us with hasFrame=false.
    // Must render the first keyframe immediately so view isn't blank, MUST NOT clear seekInFlight,
    // and MUST NOT count as dropped!
    val dKey = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 2_000_000L,
      targetUs = 4_000_000L,
      framePeriodUs = 33_333L,
      seekInFlightTargetUs = 4_000_000L,
      hasFrame = false,
      isPlaying = true,
      isEos = false,
      payloadSize = 1024
    )
    assertTrue(dKey.shouldRender)
    assertFalse("Seek target has not arrived yet; keep seekInFlight active", dKey.clearSeekInFlight)
    assertFalse(dKey.countAsDropped)

    // 2. Intermediate frame during seek pre-roll (2,500,000us < 4,000,000us) with hasFrame=true:
    // Must skip release without inflating droppedFrames counter!
    val dPreroll = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 2_500_000L,
      targetUs = 4_000_000L,
      framePeriodUs = 33_333L,
      seekInFlightTargetUs = 4_000_000L,
      hasFrame = true,
      isPlaying = true,
      isEos = false,
      payloadSize = 1024
    )
    assertFalse(dPreroll.shouldRender)
    assertFalse(dPreroll.clearSeekInFlight)
    assertFalse("Seek pre-roll skip must not increment droppedFrames", dPreroll.countAsDropped)

    // 3. Target frame arrives (>= seekTarget - tol): render AND clear seekInFlight
    val dArrive = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 3_980_000L,
      targetUs = 4_000_000L,
      framePeriodUs = 33_333L,
      seekInFlightTargetUs = 4_000_000L,
      hasFrame = true,
      isPlaying = true,
      isEos = false,
      payloadSize = 1024
    )
    assertTrue(dArrive.shouldRender)
    assertTrue(dArrive.clearSeekInFlight)
    assertFalse(dArrive.countAsDropped)

    // 4. Steady playback 60Hz VSync jitter (50ms late on 30fps source, seekInFlight=-1):
    // Within adaptive 2-frame tolerance (66.6ms) -> must still present rather than falsely dropping
    val dJitter = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 950_000L,
      targetUs = 1_000_000L,
      framePeriodUs = 33_333L,
      seekInFlightTargetUs = -1L,
      hasFrame = true,
      isPlaying = true,
      isEos = false,
      payloadSize = 1024
    )
    assertTrue(dJitter.shouldRender)
    assertFalse(dJitter.countAsDropped)

    // 5. Truly late frame during steady playback (> 80ms behind 30fps target): skip & count drop
    val dLate = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 900_000L,
      targetUs = 1_000_000L,
      framePeriodUs = 33_333L,
      seekInFlightTargetUs = -1L,
      hasFrame = true,
      isPlaying = true,
      isEos = false,
      payloadSize = 1024
    )
    assertFalse(dLate.shouldRender)
    assertTrue(dLate.countAsDropped)
    assertEquals(NativePlaybackHelpers.VideoFrameScheduleAction.DROP_LATE, dLate.action)
  }

  @Test
  fun nativePlaybackHelpers_highFpsHoldFutureAndTimestampSelection() {
    // 60fps source (~16,666us) decoded ahead of target clock -> must HOLD_FUTURE rather than overwrite SurfaceTexture early
    val dHold60 = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 1_050_000L,
      targetUs = 1_000_000L,
      framePeriodUs = 16_666L,
      seekInFlightTargetUs = -1L,
      hasFrame = true,
      isPlaying = true,
      isEos = false,
      payloadSize = 4096,
      isReversed = false
    )
    assertEquals(NativePlaybackHelpers.VideoFrameScheduleAction.HOLD_FUTURE, dHold60.action)
    assertTrue(dHold60.shouldHold)
    assertFalse(dHold60.shouldRender)
    assertFalse(dHold60.countAsDropped)

    // 120fps master/source cadence (~8,333us period clamped cleanly above 4,000us) within lead window -> RENDER_NOW
    val dRender120 = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 1_005_000L,
      targetUs = 1_000_000L,
      framePeriodUs = 8_333L,
      seekInFlightTargetUs = -1L,
      hasFrame = true,
      isPlaying = true,
      isEos = false,
      payloadSize = 4096,
      isReversed = false
    )
    assertEquals(NativePlaybackHelpers.VideoFrameScheduleAction.RENDER_NOW, dRender120.action)
    assertTrue(dRender120.shouldRender)
    assertFalse(dRender120.shouldHold)
    assertFalse(dRender120.countAsDropped)

    // 90fps cadence (~11,111us): frame > lateDropTolUs (65ms) behind -> DROP_LATE
    val dLate90 = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 920_000L,
      targetUs = 1_000_000L,
      framePeriodUs = 11_111L,
      seekInFlightTargetUs = -1L,
      hasFrame = true,
      isPlaying = true,
      isEos = false,
      payloadSize = 4096,
      isReversed = false
    )
    assertEquals(NativePlaybackHelpers.VideoFrameScheduleAction.DROP_LATE, dLate90.action)
    assertFalse(dLate90.shouldRender)
    assertTrue(dLate90.countAsDropped)
  }

  @Test
  fun nativePlaybackHelpers_packedTimesAndShaderFastPathAndDecoderPolicy() {
    val parsed = NativePlaybackHelpers.parsePackedTimeUpdates("layer_1=1433; __bg_blur__=1433;bad;-5=;layer_2=0")
    assertEquals(1433L, parsed["layer_1"])
    assertEquals(1433L, parsed["__bg_blur__"])
    assertEquals(0L, parsed["layer_2"])
    assertFalse(parsed.containsKey("bad"))

    assertTrue(
      NativePlaybackHelpers.isPlainShaderPass(
        brightness = 0f, contrast = 1f, saturation = 1f,
        temperature = 0f, tint = 0f, exposure = 0f, highlights = 0f, shadows = 0f, fade = 0f,
        sharpen = 0f, superResolution = 0f, blur = 0f, vignette = 0f, grain = 0f,
        chromaOn = 0f, outlineW = 0f, maskType = 0f,
        cropL = 0f, cropT = 0f, cropR = 0f, cropB = 0f,
        stabDx = 0f, stabDy = 0f, stabRot = 0f, stabScale = 1f, stabShearX = 0f, hasStabMesh = false,
        wipeType = 0f, hasVfx = false, hasHsl = false, tintOn = false, lutActive = false, aiSegOn = false
      )
    )
    assertFalse(
      NativePlaybackHelpers.isPlainShaderPass(
        brightness = 0.2f, contrast = 1f, saturation = 1f,
        temperature = 0f, tint = 0f, exposure = 0f, highlights = 0f, shadows = 0f, fade = 0f,
        sharpen = 0f, superResolution = 0f, blur = 0f, vignette = 0f, grain = 0f,
        chromaOn = 0f, outlineW = 0f, maskType = 0f,
        cropL = 0f, cropT = 0f, cropR = 0f, cropB = 0f,
        stabDx = 0f, stabDy = 0f, stabRot = 0f, stabScale = 1f, stabShearX = 0f, hasStabMesh = false,
        wipeType = 0f, hasVfx = false, hasHsl = false, tintOn = false, lutActive = false, aiSegOn = false
      )
    )

    val hwPlan = NativePlaybackHelpers.evaluateModularDecoderChoice(
      mime = "video/avc",
      preferHardware = true,
      hasHardwareDecoder = true,
      hasSoftwareDecoder = true,
      ffmpegLibraryPresent = false
    )
    assertEquals(NativePlaybackHelpers.VideoDecoderBackendKind.MEDIACODEC_HW, hwPlan.primary)
    assertEquals(NativePlaybackHelpers.VideoDecoderBackendKind.MEDIACODEC_SW, hwPlan.secondary)
    assertFalse(hwPlan.ffmpegAvailable)
  }

  @Test
  fun nativePlaybackHelpers_bakedChunkDecodeInterpolateAndMotionBlur() {
    val frameCount = 4
    val layerCount = 1
    val totalFloats = frameCount * layerCount * NativePlaybackHelpers.BAKED_STRIDE
    val srcFloats = FloatArray(totalFloats)
    for (f in 0 until frameCount) {
      val base = f * NativePlaybackHelpers.BAKED_STRIDE
      // Identity MVP with translating X (f * 0.1f)
      srcFloats[base + 0] = 1f
      srcFloats[base + 5] = 1f
      srcFloats[base + 10] = 1f
      srcFloats[base + 15] = 1f
      srcFloats[base + 12] = f * 0.1f
      srcFloats[base + 16] = if (f == 0) 0.5f else 1.0f // alpha
      srcFloats[base + 17] = (f * 16).toFloat() // timeMs
      srcFloats[base + 18] = f / 60f // timeSec
      srcFloats[base + 19] = f * 0.05f // brightness
      srcFloats[base + 20] = f * 0.5f // blur
      srcFloats[base + 21] = 2f // wipeType
      srcFloats[base + 22] = (f / 3f) // wipeProgress
      srcFloats[base + 23] = 1f // contrast
      srcFloats[base + 24] = 1f // saturation
      srcFloats[base + 25] = 0.7f // mbStrength
    }

    val leBytes = ByteArray(totalFloats * 4)
    for (i in 0 until totalFloats) {
      val bits = srcFloats[i].toRawBits()
      val b = i * 4
      leBytes[b] = (bits and 0xFF).toByte()
      leBytes[b + 1] = ((bits ushr 8) and 0xFF).toByte()
      leBytes[b + 2] = ((bits ushr 16) and 0xFF).toByte()
      leBytes[b + 3] = ((bits ushr 24) and 0xFF).toByte()
    }

    val decoded = NativePlaybackHelpers.decodeLittleEndianFloat32(leBytes, totalFloats)
    assertNotNull(decoded)
    assertEquals(totalFloats, decoded!!.size)
    assertEquals(0.2f, decoded[2 * NativePlaybackHelpers.BAKED_STRIDE + 12], 1e-5f)

    val chunk = NativePlaybackHelpers.BakedPlaybackChunk(
      startFrame = 10,
      endFrame = 13,
      fps = 60f,
      camMotionBlur = false,
      previewQuality = "good",
      bgBlurLayerIndex = -1,
      layers = listOf(NativePlaybackHelpers.BakedLayerHeader("layer_1", "video", "m_1")),
      floats = decoded
    )

    // Exact lookup at frame 12 (offset 2)
    val s12 = NativePlaybackHelpers.sampleBakedLayer(chunk, 12.0, 0)!!
    assertEquals(0.2f, s12.mvp[12], 1e-5f)
    assertEquals(32L, s12.timeMs)
    assertEquals(1.0f, s12.alpha, 1e-5f)

    // Fractional lookup at frame 10.5 (midpoint between f=0 and f=1)
    val sMid = NativePlaybackHelpers.sampleBakedLayer(chunk, 10.5, 0)!!
    assertEquals(0.05f, sMid.mvp[12], 1e-4f)
    assertEquals(0.75f, sMid.alpha, 1e-4f)
    assertEquals(8L, sMid.timeMs)

    // Motion velocity & subPasses ("good" -> 3 sub-passes)
    val s11 = NativePlaybackHelpers.sampleBakedLayer(chunk, 11.0, 0)!!
    assertTrue(NativePlaybackHelpers.hasBakedMotionVelocity(s11.mvp, s12.mvp))
    val subsGood = NativePlaybackHelpers.buildBakedSubPassSpecs(chunk, 12.0, 0, s12)
    assertNotNull(subsGood)
    assertEquals(3, subsGood!!.size)

    // Low quality skips motion blur sub-passes
    val lowChunk = chunk.copy(previewQuality = "low")
    assertEquals(null, NativePlaybackHelpers.buildBakedSubPassSpecs(lowChunk, 12.0, 0, s12))
  }

  @Test
  fun mediaStorageHelper_normalizeVideoFps_snapsStandardRatesAndRejectsInvalid() {
    assertEquals(24, MediaStorageHelper.normalizeVideoFps(23.976))
    assertEquals(30, MediaStorageHelper.normalizeVideoFps(29.97))
    assertEquals(50, MediaStorageHelper.normalizeVideoFps(50.0))
    assertEquals(60, MediaStorageHelper.normalizeVideoFps(59.94))
    assertEquals(90, MediaStorageHelper.normalizeVideoFps(90.1))
    assertEquals(120, MediaStorageHelper.normalizeVideoFps(119.88))
    assertEquals(144, MediaStorageHelper.normalizeVideoFps(143.9))
    assertEquals(240, MediaStorageHelper.normalizeVideoFps(280.0))
    assertEquals(0, MediaStorageHelper.normalizeVideoFps(0.0))
    assertEquals(0, MediaStorageHelper.normalizeVideoFps(-30.0))
    assertEquals(0, MediaStorageHelper.normalizeVideoFps(Double.NaN))
  }

  @Test
  fun audioLibraryManager_categoryFoldersAndFileNaming() {
    assertEquals("musik", AudioLibraryManager.normalizeCategory("musik"))
    assertEquals("musik", AudioLibraryManager.normalizeCategory("Music"))
    assertEquals("effect", AudioLibraryManager.normalizeCategory("effect"))
    assertEquals("effect", AudioLibraryManager.normalizeCategory("sfx"))
    assertEquals("effect", AudioLibraryManager.normalizeCategory("sound_effect"))

    assertEquals("Documents/Lukris/Audio/Musik", AudioLibraryManager.relativeFolderForCategory("musik"))
    assertEquals("Documents/Lukris/Audio/Effect", AudioLibraryManager.relativeFolderForCategory("effect"))
    assertEquals("music", AudioLibraryManager.openverseCategoryParam("musik"))
    assertEquals("sound_effect", AudioLibraryManager.openverseCategoryParam("effect"))

    assertEquals("ogg", AudioLibraryManager.resolveAudioExtension("https://cdn.example.org/file.dat", "audio/ogg; codecs=opus"))
    assertEquals("wav", AudioLibraryManager.resolveAudioExtension("https://cdn.example.org/sfx.wav?token=1", null))
    assertEquals("m4a", AudioLibraryManager.resolveAudioExtension("https://cdn.example.org/clip", "audio/mp4"))
    assertEquals("mp3", AudioLibraryManager.resolveAudioExtension("https://cdn.example.org/unknown", null))

    val built = AudioLibraryManager.buildAudioFileName("Epic Boom: SFX!", "ov-1234-abc", "WAV")
    assertEquals("Epic_Boom_SFX__ov_ov-1234-abc.wav", built)
    assertEquals("ov-1234-abc", AudioLibraryManager.extractOpenverseIdFromFileName(built))
    assertEquals("", AudioLibraryManager.extractOpenverseIdFromFileName("regular_audio.mp3"))

    assertTrue(AudioLibraryManager.isLocalAppAssetUrl("https://appassets.androidplatform.net/media/ov_musik_123.mp3"))
    assertTrue(AudioLibraryManager.isLocalAppAssetUrl("blob:https://appassets.androidplatform.net/uuid"))
    assertTrue(AudioLibraryManager.isLocalAppAssetUrl("content://media/external/file/42"))
    assertFalse(AudioLibraryManager.isLocalAppAssetUrl("https://cdn.freesound.org/previews/351/351256.mp3"))
  }

  @Test
  fun stickerLibraryManager_notoHelpersAndImageDetection() {
    assertEquals("1f600", StickerLibraryManager.normalizeNotoCodepoint("1F600"))
    assertEquals("1f44b_1f3fb", StickerLibraryManager.normalizeNotoCodepoint("1f44b-1f3fb"))
    assertEquals("😀", StickerLibraryManager.codepointToEmoji("1f600"))
    assertEquals("noto_id-abc_12", StickerLibraryManager.sanitizeStickerId("noto/id-abc!12"))
    assertEquals("Happy Face", StickerLibraryManager.formatLabelFromTagsOrName("happy_face", null))

    val webpHeader = byteArrayOf(
      'R'.code.toByte(), 'I'.code.toByte(), 'F'.code.toByte(), 'F'.code.toByte(),
      0, 0, 0, 0,
      'W'.code.toByte(), 'E'.code.toByte(), 'B'.code.toByte(), 'P'.code.toByte()
    )
    assertEquals("webp" to "image/webp", StickerLibraryManager.detectImageFormatFromBytes(webpHeader, 12))

    val gifHeader = "GIF89a......".toByteArray()
    assertEquals("gif" to "image/gif", StickerLibraryManager.detectImageFormatFromBytes(gifHeader, gifHeader.size))

    val pngHeader = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
    assertEquals("png" to "image/png", StickerLibraryManager.detectImageFormatFromBytes(pngHeader, pngHeader.size))

    val htmlGarbage = "<!DOCTYPE html>".toByteArray()
    assertNull(StickerLibraryManager.detectImageFormatFromBytes(htmlGarbage, htmlGarbage.size))
  }

  @Test
  fun videoProxyWorker_enqueueReturnsExplicitStatusAndProgressMath() {
    val tmpDir = kotlin.io.path.createTempDirectory("mf_proxy_enqueue_test").toFile()
    val worker = VideoProxyWorker(
      mediaDir = tmpDir,
      onProxyReady = { _, _ -> },
      onStatusChanged = { _ -> }
    )
    try {
      assertEquals(
        "skipped",
        worker.enqueue(VideoProxyWorker.ProxyJob("", "sample.mp4", 1280, 720, 3000L))
      )
      assertEquals(
        "skipped",
        worker.enqueue(VideoProxyWorker.ProxyJob("m1", "proxy_m1.mp4", 640, 360, 3000L))
      )
      worker.setPlaybackActive(true)
      assertEquals(
        "queued",
        worker.enqueue(VideoProxyWorker.ProxyJob("m2", "orig.mp4", 1280, 720, 3000L))
      )
      assertEquals(
        "queued",
        worker.enqueue(VideoProxyWorker.ProxyJob("m2", "orig.mp4", 1280, 720, 3000L))
      )

      assertEquals(1, VideoProxyWorker.computeTranscodePercent(0L, 10_000_000L, 1))
      assertEquals(49, VideoProxyWorker.computeTranscodePercent(5_000_000L, 10_000_000L, 150))
      assertEquals(99, VideoProxyWorker.computeTranscodePercent(12_000_000L, 10_000_000L, 300))
      assertEquals(14, VideoProxyWorker.computeTranscodePercent(0L, 0L, 30))
      assertEquals(95, VideoProxyWorker.computeTranscodePercent(0L, 0L, 900))
    } finally {
      worker.release()
      tmpDir.deleteRecursively()
    }
  }

  @Test
  fun nativePlaybackHelpers_decodesPackedParticleBatches() {
    val floats = FloatArray(NativePlaybackHelpers.PARTICLE_STRIDE * 2)
    // Particle 0: identity MVP, alpha 0.75, no tint, Q1 uvRect (0.5, 0.0, 0.5, 0.5)
    floats[0] = 1f; floats[5] = 1f; floats[10] = 1f; floats[15] = 1f
    floats[16] = 0.75f
    floats[17] = 0f
    floats[22] = 0.5f; floats[23] = 0f; floats[24] = 0.5f; floats[25] = 0.5f

    // Particle 1: custom tint (0.78, 0.90, 1.0, 0.35), Q3 uvRect (0.5, 0.5, 0.5, 0.5)
    val base = NativePlaybackHelpers.PARTICLE_STRIDE
    floats[base + 0] = 2f; floats[base + 5] = 2f; floats[base + 10] = 1f; floats[base + 15] = 1f
    floats[base + 16] = 0.42f
    floats[base + 17] = 1f
    floats[base + 18] = 0.78f; floats[base + 19] = 0.90f; floats[base + 20] = 1.0f; floats[base + 21] = 0.35f
    floats[base + 22] = 0.5f; floats[base + 23] = 0.5f; floats[base + 24] = 0.5f; floats[base + 25] = 0.5f

    val decoded = NativePlaybackHelpers.decodePackedParticlesFromFloats(floats, 0, 2)
    assertNotNull(decoded)
    assertEquals(2, decoded!!.size)
    assertEquals(0.75f, decoded[0].alpha, 1e-4f)
    assertFalse(decoded[0].hasTint)
    assertEquals(0.5f, decoded[0].uvRectX, 1e-4f)
    assertEquals(0.5f, decoded[0].uvRectW, 1e-4f)

    assertEquals(0.42f, decoded[1].alpha, 1e-4f)
    assertTrue(decoded[1].hasTint)
    assertEquals(0.78f, decoded[1].tintR, 1e-4f)
    assertEquals(0.35f, decoded[1].tintA, 1e-4f)
    assertEquals(0.5f, decoded[1].uvRectY, 1e-4f)

    assertNull(NativePlaybackHelpers.decodePackedParticlesFromFloats(floats, NativePlaybackHelpers.PARTICLE_STRIDE, 2))
  }

  @Test
  fun nativePlaybackHelpers_multiVideoDecoderFallbackBoostAndEviction() {
    // 1. HW input-buffer starvation (>700ms elapsed with zero frames decoded) triggers SW fallback
    assertTrue(
      NativePlaybackHelpers.shouldFallbackToSoftwareDecoder(
        isHardwareCodec = true,
        alreadyFellBack = false,
        hasFrame = false,
        elapsedSinceStartMs = 750L
      )
    )
    assertFalse(
      NativePlaybackHelpers.shouldFallbackToSoftwareDecoder(
        isHardwareCodec = true,
        alreadyFellBack = false,
        hasFrame = false,
        elapsedSinceStartMs = 650L
      )
    )
    assertFalse(
      NativePlaybackHelpers.shouldFallbackToSoftwareDecoder(
        isHardwareCodec = false,
        alreadyFellBack = false,
        hasFrame = false,
        elapsedSinceStartMs = 2000L
      )
    )
    assertFalse(
      NativePlaybackHelpers.shouldFallbackToSoftwareDecoder(
        isHardwareCodec = true,
        alreadyFellBack = true,
        hasFrame = false,
        elapsedSinceStartMs = 2000L
      )
    )
    assertFalse(
      NativePlaybackHelpers.shouldFallbackToSoftwareDecoder(
        isHardwareCodec = true,
        alreadyFellBack = false,
        hasFrame = true,
        elapsedSinceStartMs = 2000L
      )
    )

    // 2. Vendor boost hints enabled only for a single foreground decoder, never for prewarm or multi-video
    assertTrue(NativePlaybackHelpers.shouldAllowDecoderBoostHints(isPrewarm = false, projectedDecoderCount = 1))
    assertFalse(NativePlaybackHelpers.shouldAllowDecoderBoostHints(isPrewarm = true, projectedDecoderCount = 1))
    assertFalse(NativePlaybackHelpers.shouldAllowDecoderBoostHints(isPrewarm = false, projectedDecoderCount = 2))

    // 3. Stale idle decoder eviction on prewarmed cut (Video 1 + prewarmed Video 2 -> Video 2 only)
    assertTrue(
      NativePlaybackHelpers.shouldEvictIdleDecoderOnSync(
        activeSlotCount = 2,
        neededSlotCount = 1,
        maxActiveDecoders = 4,
        needsNewActiveDecoder = false,
        anyActiveWaitingFirstFrame = false
      )
    )
    assertFalse(
      NativePlaybackHelpers.shouldEvictIdleDecoderOnSync(
        activeSlotCount = 1,
        neededSlotCount = 1,
        maxActiveDecoders = 4,
        needsNewActiveDecoder = false,
        anyActiveWaitingFirstFrame = false
      )
    )

    // 4. Paused seek pre-roll: keyframe arrives before target -> do NOT clear seekInFlight so target frame continues decoding
    val pausedPreroll = NativePlaybackHelpers.evaluateVideoFrameAction(
      ptsUs = 5_000_000L,
      targetUs = 8_000_000L,
      framePeriodUs = 33_333L,
      seekInFlightTargetUs = 8_000_000L,
      hasFrame = false,
      isPlaying = false,
      isEos = false,
      payloadSize = 2048
    )
    assertTrue(pausedPreroll.shouldRender)
    assertFalse("Paused seek must keep seekInFlight active until target PTS arrives", pausedPreroll.clearSeekInFlight)
  }

  @Test
  fun nativePlaybackHelpers_oesSamplerUnitsAndSecondVideoDiagnostics() {
    // 1. Even when LUT and AI mask are inactive, sampler units MUST remain distinct (0, 1, 2)
    // and bind a valid GL_TEXTURE_2D dummy texture so samplerExternalOES never collides on unit 0.
    val dummyId = 42
    val inactiveBindings = NativePlaybackHelpers.resolveSamplerUnitAssignments(
      lutActive = false,
      lutTexId = 0,
      aiMaskActive = false,
      aiMaskTexId = 0,
      dummy2dTexId = dummyId
    )
    assertTrue(inactiveBindings.hasSeparateUnits)
    assertEquals(0, inactiveBindings.mainTexUnit)
    assertEquals(1, inactiveBindings.lutTexUnit)
    assertEquals(2, inactiveBindings.aiMaskTexUnit)
    assertEquals(dummyId, inactiveBindings.lutBindTexId)
    assertEquals(dummyId, inactiveBindings.aiMaskBindTexId)

    val activeBindings = NativePlaybackHelpers.resolveSamplerUnitAssignments(
      lutActive = true,
      lutTexId = 101,
      aiMaskActive = true,
      aiMaskTexId = 202,
      dummy2dTexId = dummyId
    )
    assertTrue(activeBindings.hasSeparateUnits)
    assertEquals(101, activeBindings.lutBindTexId)
    assertEquals(202, activeBindings.aiMaskBindTexId)

    // 2. Non-neutral auto-matched FX (as applied to a second video added after video 1) routes off oesFastProgram onto oesProgram
    assertFalse(
      NativePlaybackHelpers.isPlainShaderPass(
        brightness = 0.03f, contrast = 1.04f, saturation = 0.96f,
        temperature = 0.02f, tint = 0f, exposure = 0.05f, highlights = 0f, shadows = 0f, fade = 0f,
        sharpen = 0f, superResolution = 0f, blur = 0f, vignette = 0f, grain = 0f,
        chromaOn = 0f, outlineW = 0f, maskType = 0f,
        cropL = 0f, cropT = 0f, cropR = 0f, cropB = 0f,
        stabDx = 0f, stabDy = 0f, stabRot = 0f, stabScale = 1f, stabShearX = 0f, hasStabMesh = false,
        wipeType = 0f, hasVfx = false, hasHsl = false, tintOn = false, lutActive = false, aiSegOn = false
      )
    )

    // 3. Single-owner SurfaceTexture claim guard + decoded-frame vs proxy readiness + matrix check
    assertTrue(NativePlaybackHelpers.canClaimOesSlot(boundMediaId = null, inUseByDecoder = false, hasOwnerSlot = false))
    assertFalse(NativePlaybackHelpers.canClaimOesSlot(boundMediaId = "vid_1", inUseByDecoder = false, hasOwnerSlot = false))
    assertFalse(NativePlaybackHelpers.canClaimOesSlot(boundMediaId = null, inUseByDecoder = true, hasOwnerSlot = false))
    assertFalse(NativePlaybackHelpers.canClaimOesSlot(boundMediaId = null, inUseByDecoder = false, hasOwnerSlot = true))

    assertFalse(NativePlaybackHelpers.isDecodedFrameReady(hasActiveOwner = false, hasFrame = true))
    assertFalse(NativePlaybackHelpers.isDecodedFrameReady(hasActiveOwner = true, hasFrame = false))
    assertTrue(NativePlaybackHelpers.isDecodedFrameReady(hasActiveOwner = true, hasFrame = true))

    val identity = floatArrayOf(
      1f, 0f, 0f, 0f,
      0f, 1f, 0f, 0f,
      0f, 0f, 1f, 0f,
      0f, 0f, 0f, 1f
    )
    assertTrue(NativePlaybackHelpers.isTransformMatrixValid(identity))
    assertFalse(NativePlaybackHelpers.isTransformMatrixValid(FloatArray(16)))
    assertFalse(NativePlaybackHelpers.isTransformMatrixValid(floatArrayOf(Float.NaN, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 1f)))
  }

  @Test
  fun nativePlaybackHelpers_scaleTenToTwentyConcurrentVideos() {
    // 1. Safe HW decoder budget reserves headroom on MediaTek / mobile SoCs
    assertEquals(3, NativePlaybackHelpers.computeSafeHwDecoderBudget(reportedMaxInstances = 4, lowRamDevice = false))
    assertEquals(4, NativePlaybackHelpers.computeSafeHwDecoderBudget(reportedMaxInstances = 8, lowRamDevice = false))
    assertEquals(3, NativePlaybackHelpers.computeSafeHwDecoderBudget(reportedMaxInstances = 8, lowRamDevice = true))
    assertEquals(2, NativePlaybackHelpers.computeSafeHwDecoderBudget(reportedMaxInstances = 0, lowRamDevice = true))

    // 2. Divergent concurrent timestamps on the SAME mediaId isolate slot keys while matching times share
    val sameTimeDivergent = NativePlaybackHelpers.findDivergentConcurrentMediaIds(
      listOf("m1" to 1200L, "m1" to 1240L, "m2" to 500L)
    )
    assertTrue(sameTimeDivergent.isEmpty())
    assertEquals("m1", NativePlaybackHelpers.resolveVideoSlotKey("m1", "layer_a", hasDivergentConcurrentTime = false))

    val splitCloneDivergent = NativePlaybackHelpers.findDivergentConcurrentMediaIds(
      listOf("m1" to 1200L, "m1" to 5400L, "m2" to 500L)
    )
    assertTrue(splitCloneDivergent.contains("m1"))
    assertFalse(splitCloneDivergent.contains("m2"))
    assertEquals("m1#layer_a", NativePlaybackHelpers.resolveVideoSlotKey("m1", "layer_a", hasDivergentConcurrentTime = true))
    assertEquals(
      "m1#layer_a",
      NativePlaybackHelpers.resolveVideoSlotKey(
        mediaId = "m1",
        layerId = "__bg_blur__",
        hasDivergentConcurrentTime = true,
        isBackgroundBlur = true,
        primaryLayerIdForBg = "layer_a"
      )
    )

    // 3. 20 concurrent video layers + 1 background blur layer planned cleanly without HW exhaustion:
    //    - Top 3 -> HW MediaCodec (OES)
    //    - Slots 4..9 -> SW MediaCodec + Proxy preference
    //    - Slots 10..21 -> Bitmap frame fallback (never blank)
    val requests = ArrayList<NativePlaybackHelpers.VideoLayerSlotRequest>(21)
    requests.add(
      NativePlaybackHelpers.VideoLayerSlotRequest(
        slotKey = "m_bg",
        mediaId = "m_bg",
        layerId = "__bg_blur__",
        timeMs = 100L,
        priorityScore = 50f,
        isBackgroundBlur = true
      )
    )
    for (i in 1..20) {
      requests.add(
        NativePlaybackHelpers.VideoLayerSlotRequest(
          slotKey = "m_$i",
          mediaId = "m_$i",
          layerId = "layer_$i",
          timeMs = i * 250L,
          priorityScore = 1000f + i * 10f,
          isBackgroundBlur = false
        )
      )
    }
    val plan = NativePlaybackHelpers.planMultiVideoDecoderAllocations(
      requests = requests,
      preferGpu = true,
      maxConcurrentHwDecoders = 3,
      maxLiveDecoders = 9
    )
    assertEquals(21, plan.size)
    val hwAlloc = plan.values.filter { it.useLiveDecoder && it.allowHardware }
    val swProxyAlloc = plan.values.filter { it.useLiveDecoder && !it.allowHardware }
    val bitmapAlloc = plan.values.filter { !it.useLiveDecoder && it.fallbackToBitmap }
    assertEquals(3, hwAlloc.size)
    assertEquals(6, swProxyAlloc.size)
    assertEquals(12, bitmapAlloc.size)
    assertTrue("Top foreground clip m_20 must receive primary HW slot", plan["m_20"]?.allowHardware == true)
    assertTrue("Top foreground clip m_20 must be primary foreground", plan["m_20"]?.isPrimaryForeground == true)
    assertTrue("SW overflow slots must prefer proxy stream", swProxyAlloc.all { it.preferProxyOverflow })
    assertTrue("Low-priority bg blur + overflow clips must fall back to bitmap instead of blanking", plan["m_bg"]?.fallbackToBitmap == true)

    // 4. Fallback frame bucket quantization balances smoothness when paused vs playing
    assertEquals(2L, NativePlaybackHelpers.computeVideoFallbackBucket(900L, isPlaying = true))
    assertEquals(8L, NativePlaybackHelpers.computeVideoFallbackBucket(960L, isPlaying = false))
  }

  @Test
  fun nativePlaybackHelpers_pausedTextureEditsDecodeSynchronously() {
    assertFalse(NativePlaybackHelpers.shouldDecodeUploadedTextureAsync(isPlaying = false, payloadLength = 12_000))
    assertFalse(NativePlaybackHelpers.shouldDecodeUploadedTextureAsync(isPlaying = false, payloadLength = 180_000))
    assertTrue(NativePlaybackHelpers.shouldDecodeUploadedTextureAsync(isPlaying = false, payloadLength = 600_000))
    assertTrue(NativePlaybackHelpers.shouldDecodeUploadedTextureAsync(isPlaying = true, payloadLength = 12_000))
  }

  @Test
  fun projectFolderSyncHelper_fileNamingAndCleanup() {
    assertEquals(
      "My_Vlog__p123.mfproj.json",
      ProjectFolderSyncHelper.buildTargetProjectFileName("My Vlog", "p123")
    )
    assertEquals("Project", ProjectFolderSyncHelper.sanitizeFileSegment("   ///   "))
    assertTrue(ProjectFolderSyncHelper.isProjectJsonFileName("Demo__p1.mfproj.json"))
    assertTrue(ProjectFolderSyncHelper.isProjectJsonFileName("legacy.JSON"))
    assertFalse(ProjectFolderSyncHelper.isProjectJsonFileName("notes.txt"))
    assertTrue(ProjectFolderSyncHelper.isProjectFileForId("Old_Name__p123.mfproj.json", "p123"))
    assertTrue(ProjectFolderSyncHelper.isProjectFileForId("p123.json", "p123"))
    assertFalse(ProjectFolderSyncHelper.isProjectFileForId("Other__p999.mfproj.json", "p123"))

    val tempDir = java.nio.file.Files.createTempDirectory("lukris_unit_sync").toFile()
    try {
      assertTrue(
        ProjectFolderSyncHelper.writeProjectFileToDir(
          tempDir,
          "p123",
          "Old_Title__p123.mfproj.json",
          """{"id":"p123","name":"Old Title","layers":[]}"""
        )
      )
      assertTrue(
        ProjectFolderSyncHelper.writeProjectFileToDir(
          tempDir,
          "p123",
          "New_Title__p123.mfproj.json",
          """{"id":"p123","name":"New Title","layers":[]}"""
        )
      )
      val remaining = tempDir.listFiles()?.map { it.name } ?: emptyList()
      assertEquals(listOf("New_Title__p123.mfproj.json"), remaining)

      ProjectFolderSyncHelper.deleteProjectFilesFromDir(tempDir, "p123")
      val afterDelete = tempDir.listFiles()?.map { it.name } ?: emptyList()
      assertTrue(afterDelete.isEmpty())
    } finally {
      tempDir.deleteRecursively()
    }
  }
}


