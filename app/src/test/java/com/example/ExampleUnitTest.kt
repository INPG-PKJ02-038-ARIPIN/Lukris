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
}
