package com.example

import android.graphics.Bitmap
import android.graphics.Color
import org.opencv.android.OpenCVLoader
import org.opencv.android.Utils
import org.opencv.calib3d.Calib3d
import org.opencv.core.Core
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.MatOfByte
import org.opencv.core.MatOfFloat
import org.opencv.core.MatOfPoint
import org.opencv.core.MatOfPoint2f
import org.opencv.core.Point
import org.opencv.core.Rect
import org.opencv.core.Scalar
import org.opencv.core.Size
import org.opencv.core.TermCriteria
import org.opencv.imgproc.Imgproc
import org.opencv.video.Video
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Modular, lightweight OpenCV computer-vision backend for Lukris Studio:
 * - Video Stabilization: Shi-Tomasi features + Pyramidal Lucas-Kanade (with FB check) + RANSAC estimateAffinePartial2D + rolling-shutter 8-band residual shear
 * - Feature Point Detection: goodFeaturesToTrack (X-markers) with spatial grid diversity
 * - Multi-Point Motion Tracking: Simultaneous bidirectional / forward / backward LK tracking with forward-backward consistency check
 * - Planar Tracking: Dense interior feature cloud + RANSAC findHomography + Core.perspectiveTransform for 4-corner perspective pinning
 *
 * Gracefully reports [isAvailable] = false if native OpenCV shared library cannot be loaded
 * (e.g. JVM unit test or unsupported ABI), allowing seamless fallback to [NativeVisionAlgorithms].
 */
object OpenCvVisionEngine {

    @Volatile
    private var initAttempted = false

    @Volatile
    private var loaded = false

    private val initLock = Any()

    fun isAvailable(): Boolean {
        if (initAttempted) return loaded
        synchronized(initLock) {
            if (initAttempted) return loaded
            loaded = try {
                OpenCVLoader.initLocal()
            } catch (_: Throwable) {
                false
            }
            initAttempted = true
            try {
                NativeRuntimeLogStore.log(
                    "vision",
                    if (loaded) "ok" else "warn",
                    if (loaded) "OpenCV native library initialized (${Core.VERSION})" else "OpenCV unavailable, using Kotlin vision fallback",
                    "OpenCvVisionEngine"
                )
            } catch (_: Throwable) {}
            return loaded
        }
    }

    data class PlanarFrameSample(
        val frame: Int,
        val cornersX: DoubleArray, // [TL, TR, BR, BL] in project space
        val cornersY: DoubleArray, // [TL, TR, BR, BL] in project space
        val centerX: Double,
        val centerY: Double,
        val scale: Double,
        val rotation: Double,
        val score: Double,
        val inliers: Int,
        val coasting: Boolean
    )

    data class SeedPoint(
        val id: String,
        val label: String,
        val projX: Double,
        val projY: Double,
        val colorHex: String = "#A3FF12"
    )

    private fun clampD(v: Double, lo: Double, hi: Double): Double = max(lo, min(hi, v))
    private fun clampF(v: Float, lo: Float, hi: Float): Float = max(lo, min(hi, v))
    private fun r1(v: Double): Double = (v * 10.0).roundToInt() / 10.0
    private fun r2(v: Double): Double = (v * 100.0).roundToInt() / 100.0
    private fun r3(v: Double): Double = (v * 1000.0).roundToInt() / 1000.0

    /**
     * Converts FloatArray luma [0..255] into a reusable CV_8UC1 OpenCV Mat.
     */
    private fun fillGrayMat(gray: FloatArray, width: Int, height: Int, target: Mat, byteScratch: ByteArray) {
        val count = min(gray.size, min(width * height, byteScratch.size))
        for (i in 0 until count) {
            val v = gray[i].toInt()
            byteScratch[i] = (if (v < 0) 0 else if (v > 255) 255 else v).toByte()
        }
        target.put(0, 0, byteScratch)
    }

    private fun toGrayMat(gray: FloatArray, width: Int, height: Int): Mat {
        val mat = Mat(height, width, CvType.CV_8UC1)
        val bytes = ByteArray(width * height)
        fillGrayMat(gray, width, height, mat, bytes)
        return mat
    }

    private val lkCriteria = TermCriteria(TermCriteria.COUNT + TermCriteria.EPS, 30, 0.01)
    private val subPixCriteria = TermCriteria(TermCriteria.COUNT + TermCriteria.EPS, 24, 0.01)

    private fun wrapAngleDeg(deg: Double): Double {
        var d = deg
        while (d > 180.0) d -= 360.0
        while (d < -180.0) d += 360.0
        return d
    }

    /**
     * Estimates inter-frame camera motion (dx, dy, dRot, shearX, 8-band rolling shutter meshRows)
     * using OpenCV Shi-Tomasi corners + forward-backward Pyramidal LK optical flow + RANSAC affine partial 2D.
     * Returns null if OpenCV is not available so caller can fall back cleanly.
     */
    fun estimateInterFrameMotion(
        prevGray: FloatArray,
        curGray: FloatArray,
        width: Int,
        height: Int
    ): NativeVisionAlgorithms.StabilizerMotion? {
        if (!isAvailable() || width < 32 || height < 32) return null
        val prevMat = toGrayMat(prevGray, width, height)
        val curMat = toGrayMat(curGray, width, height)
        val corners = MatOfPoint()
        val prevPts = MatOfPoint2f()
        val nextPts = MatOfPoint2f()
        val backPts = MatOfPoint2f()
        val statusFwd = MatOfByte()
        val statusBwd = MatOfByte()
        val errFwd = MatOfFloat()
        val errBwd = MatOfFloat()
        val inlierMask = Mat()
        var affine: Mat? = null

        try {
            val minDist = max(6.0, min(width, height) * 0.055)
            Imgproc.goodFeaturesToTrack(
                prevMat,
                corners,
                160,
                0.012,
                minDist,
                Mat(),
                3,
                false,
                0.04
            )
            val cornerArr = corners.toArray()
            if (cornerArr.size < 4) {
                return NativeVisionAlgorithms.StabilizerMotion(0.0, 0.0, 0.0, 0.0, 0)
            }
            prevPts.fromArray(*cornerArr)

            val winSize = Size(15.0, 15.0)
            Video.calcOpticalFlowPyrLK(prevMat, curMat, prevPts, nextPts, statusFwd, errFwd, winSize, 3, lkCriteria)
            Video.calcOpticalFlowPyrLK(curMat, prevMat, nextPts, backPts, statusBwd, errBwd, winSize, 3, lkCriteria)

            val pArr = prevPts.toArray()
            val nArr = nextPts.toArray()
            val bArr = backPts.toArray()
            val stF = statusFwd.toArray()
            val stB = statusBwd.toArray()

            val goodPrev = ArrayList<Point>(pArr.size)
            val goodNext = ArrayList<Point>(pArr.size)
            val maxFbErr = max(1.5, min(width, height) * 0.012)
            val maxStep = max(width, height) * 0.25

            for (i in pArr.indices) {
                if (stF.getOrNull(i)?.toInt() != 1 || stB.getOrNull(i)?.toInt() != 1) continue
                val p = pArr[i]
                val n = nArr[i]
                val b = bArr[i]
                if (!n.x.isFinite() || !n.y.isFinite()) continue
                if (n.x < 1.0 || n.x > width - 2.0 || n.y < 1.0 || n.y > height - 2.0) continue
                if (hypot(p.x - b.x, p.y - b.y) > maxFbErr) continue
                if (hypot(n.x - p.x, n.y - p.y) > maxStep) continue
                goodPrev.add(p)
                goodNext.add(n)
            }

            if (goodPrev.size < 3) {
                return NativeVisionAlgorithms.StabilizerMotion(0.0, 0.0, 0.0, 0.0, goodPrev.size)
            }

            val gpMat = MatOfPoint2f(*goodPrev.toTypedArray())
            val gnMat = MatOfPoint2f(*goodNext.toTypedArray())
            try {
                affine = Calib3d.estimateAffinePartial2D(
                    gpMat,
                    gnMat,
                    inlierMask,
                    Calib3d.RANSAC,
                    max(2.0, min(width, height) * 0.018),
                    500,
                    0.99,
                    10
                )
            } finally {
                gpMat.release()
                gnMat.release()
            }

            if (affine == null || affine.empty() || affine.rows() < 2 || affine.cols() < 3) {
                return NativeVisionAlgorithms.StabilizerMotion(0.0, 0.0, 0.0, 0.0, goodPrev.size)
            }

            val m00 = affine.get(0, 0)[0]
            val m01 = affine.get(0, 1)[0]
            val m02 = affine.get(0, 2)[0]
            val m10 = affine.get(1, 0)[0]
            val m11 = affine.get(1, 1)[0]
            val m12 = affine.get(1, 2)[0]

            val cx = width * 0.5
            val cy = height * 0.5
            // Center-relative translation matches Lukris stabilizer UV coordinate convention
            val dx = (m00 * cx + m01 * cy + m02) - cx
            val dy = (m10 * cx + m11 * cy + m12) - cy
            val dRot = clampD(atan2(m10, m00), -0.10, 0.10)

            val maskBytes = ByteArray(goodPrev.size)
            if (!inlierMask.empty() && inlierMask.rows() >= goodPrev.size) {
                inlierMask.get(0, 0, maskBytes)
            } else {
                maskBytes.fill(1)
            }

            // Compute rolling-shutter linear shearX & 8-band vertical residual offsets from RANSAC inliers
            val safeW = max(1, width).toDouble()
            val safeH = max(1, height).toDouble()
            var inlierCount = 0
            var shearNum = 0.0
            var shearDen = 0.0
            val inlierYn = ArrayList<Double>(goodPrev.size)
            val inlierResidNorm = ArrayList<Double>(goodPrev.size)

            for (i in goodPrev.indices) {
                if (maskBytes[i].toInt() == 0) continue
                inlierCount++
                val p = goodPrev[i]
                val n = goodNext[i]
                val predX = m00 * p.x + m01 * p.y + m02
                val residNorm = (n.x - predX) / safeW
                val yn = (p.y - cy) / safeH
                inlierYn.add(yn)
                inlierResidNorm.add(residNorm)
                if (abs(yn) >= 0.10) {
                    shearNum += yn * residNorm
                    shearDen += yn * yn
                }
            }

            val shearX = if (shearDen > 0.02 && inlierCount >= 6) {
                clampD(shearNum / shearDen, -0.045, 0.045)
            } else 0.0

            val bandNorms = doubleArrayOf(-0.4375, -0.3125, -0.1875, -0.0625, 0.0625, 0.1875, 0.3125, 0.4375)
            val meshRows = DoubleArray(8)
            for (bi in 0 until 8) {
                val ynBand = bandNorms[bi]
                var wSum = 0.0
                var offSum = 0.0
                for (k in inlierYn.indices) {
                    val distY = abs(inlierYn[k] - ynBand)
                    val w = exp(-(distY * distY) / 0.055)
                    offSum += inlierResidNorm[k] * w
                    wSum += w
                }
                val linearPred = ynBand * shearX
                val localBand = if (wSum > 0.08) offSum / wSum else linearPred
                meshRows[bi] = clampD(localBand * 0.65 + linearPred * 0.35, -0.045, 0.045)
            }

            return NativeVisionAlgorithms.StabilizerMotion(
                dx = clampD(dx, -width * 0.35, width * 0.35),
                dy = clampD(dy, -height * 0.35, height * 0.35),
                dRot = dRot,
                shearX = shearX,
                inlierCount = inlierCount,
                meshRows = meshRows
            )
        } catch (_: Throwable) {
            return null
        } finally {
            prevMat.release()
            curMat.release()
            corners.release()
            prevPts.release()
            nextPts.release()
            backPts.release()
            statusFwd.release()
            statusBwd.release()
            errFwd.release()
            errBwd.release()
            inlierMask.release()
            affine?.release()
        }
    }

    /**
     * Detects evenly distributed Shi-Tomasi corner feature points (rendered as X markers)
     * using OpenCV goodFeaturesToTrack with a spatial exclusion mask around [existingPts].
     */
    fun detectFeatures(
        gray: FloatArray,
        width: Int,
        height: Int,
        existingPts: List<NativeVisionAlgorithms.FeaturePoint> = emptyList(),
        maxPoints: Int = 24,
        minDist: Float = max(10f, min(width, height) * 0.085f),
        qualityLevel: Double = 0.015
    ): List<NativeVisionAlgorithms.FeaturePoint>? {
        if (!isAvailable() || width < 24 || height < 24) return null
        val mat = toGrayMat(gray, width, height)
        val mask = Mat(height, width, CvType.CV_8UC1, Scalar(255.0))
        val corners = MatOfPoint()
        try {
            val margin = max(6, (min(width, height) * 0.055f).roundToInt())
            // Exclude narrow frame border so tracked X points start safely inside image
            Imgproc.rectangle(mask, Point(0.0, 0.0), Point(width.toDouble(), margin.toDouble()), Scalar(0.0), -1)
            Imgproc.rectangle(mask, Point(0.0, (height - margin).toDouble()), Point(width.toDouble(), height.toDouble()), Scalar(0.0), -1)
            Imgproc.rectangle(mask, Point(0.0, 0.0), Point(margin.toDouble(), height.toDouble()), Scalar(0.0), -1)
            Imgproc.rectangle(mask, Point((width - margin).toDouble(), 0.0), Point(width.toDouble(), height.toDouble()), Scalar(0.0), -1)

            val exclR = max(5, minDist.roundToInt())
            for (ep in existingPts) {
                Imgproc.circle(mask, Point(ep.x.toDouble(), ep.y.toDouble()), exclR, Scalar(0.0), -1)
            }

            Imgproc.goodFeaturesToTrack(
                mat,
                corners,
                maxPoints.coerceIn(1, 120),
                qualityLevel.coerceIn(0.002, 0.25),
                max(4.0, minDist.toDouble()),
                mask,
                3,
                false,
                0.04
            )
            var arr = corners.toArray()
            if (arr.size < 4 && existingPts.size < 4) {
                corners.release()
                val relaxed = MatOfPoint()
                try {
                    Imgproc.goodFeaturesToTrack(
                        mat,
                        relaxed,
                        maxPoints.coerceIn(1, 120),
                        0.004,
                        max(4.0, (minDist * 0.6f).toDouble()),
                        mask,
                        3,
                        false,
                        0.04
                    )
                    arr = relaxed.toArray()
                } finally {
                    relaxed.release()
                }
            }
            if (arr.isNotEmpty()) {
                val refined = MatOfPoint2f(*arr)
                try {
                    Imgproc.cornerSubPix(mat, refined, Size(5.0, 5.0), Size(-1.0, -1.0), subPixCriteria)
                    val rArr = refined.toArray()
                    if (rArr.size == arr.size) {
                        for (i in rArr.indices) {
                            val rp = rArr[i]
                            if (rp.x.isFinite() && rp.y.isFinite() && rp.x >= 2.0 && rp.x <= width - 3.0 && rp.y >= 2.0 && rp.y <= height - 3.0) {
                                arr[i] = rp
                            }
                        }
                    }
                } catch (_: Throwable) {
                } finally {
                    refined.release()
                }
            }
            return arr.mapIndexed { idx, p ->
                NativeVisionAlgorithms.FeaturePoint(
                    x = p.x.toFloat(),
                    y = p.y.toFloat(),
                    score = (arr.size - idx).toFloat() / max(1, arr.size)
                )
            }
        } catch (_: Throwable) {
            return null
        } finally {
            mat.release()
            mask.release()
            try { corners.release() } catch (_: Throwable) {}
        }
    }

    /**
     * Tracks a batch of user-selected (or auto-detected) X points simultaneously across [frames]
     * in "forward", "backward", or "both" (bidirectional) directions using OpenCV Pyramidal LK
     * with forward-backward consistency check and brief occlusion coasting.
     */
    fun trackMultiPointsLk(
        frames: IntArray,
        grays: Array<FloatArray>,
        anchorIdx: Int,
        aw: Int,
        ah: Int,
        projHeight: Float,
        projScaleX: Double,
        projOffsetX: Double,
        projScaleY: Double,
        projOffsetY: Double,
        seeds: List<SeedPoint>,
        direction: String = "both",
        maxCoastFrames: Int = 6,
        onStepProgress: ((pct: Int, frameNum: Int, activeCount: Int) -> Unit)? = null
    ): List<NativeVisionAlgorithms.SceneTrackItem>? {
        if (!isAvailable() || frames.isEmpty() || grays.isEmpty() || seeds.isEmpty() || anchorIdx !in frames.indices) {
            return null
        }
        val safeSx = if (abs(projScaleX) > 1e-6) projScaleX else 1.0
        val safeSy = if (abs(projScaleY) > 1e-6) projScaleY else 1.0
        fun toAx(px: Double): Double = clampD((px - projOffsetX) / safeSx, 2.0, (aw - 3).toDouble())
        fun toAy(py: Double): Double = clampD((py - projOffsetY) / safeSy, 2.0, (ah - 3).toDouble())
        fun toPx(ax: Double): Double = ax * projScaleX + projOffsetX
        fun toPy(ay: Double): Double = ay * projScaleY + projOffsetY

        val nSeeds = seeds.size
        val sampleMaps = Array(nSeeds) { HashMap<Int, NativeVisionAlgorithms.TrackSample>(frames.size) }
        val exitedFlags = BooleanArray(nSeeds)
        val anchorFrame = frames[anchorIdx]

        for (i in 0 until nSeeds) {
            val s = seeds[i]
            sampleMaps[i][anchorFrame] = NativeVisionAlgorithms.TrackSample(
                frame = anchorFrame,
                x = r1(s.projX),
                y = r1(s.projY),
                z = 0.0,
                scale = 1.0,
                rotation = 0.0,
                rotX = 0.0,
                rotY = 0.0,
                score = 1.0,
                coasting = false
            )
        }

        val totalSteps = when (direction) {
            "forward" -> max(1, frames.size - 1 - anchorIdx)
            "backward" -> max(1, anchorIdx)
            else -> max(1, frames.size - 1)
        }
        var doneSteps = 0
        val maxFbErr = clampD(min(aw, ah) * 0.0065, 0.85, 2.0)
        val maxJump = max(aw, ah) * 0.25
        val winDim = clampD(min(aw, ah) * 0.075, 17.0, 25.0).roundToInt().let { if (it % 2 == 0) it + 1 else it }
        val winSize = Size(winDim.toDouble(), winDim.toDouble())
        val pyrLevels = 4
        val edgeMargin = max(6.0, winDim * 0.42)
        val fovRad = Math.toRadians(45.0)
        val camDist = (projHeight * 0.5) / kotlin.math.tan(fovRad * 0.5)
        val byteScratch = ByteArray(aw * ah)

        // When only 1 seed is tracked, augment LK with 4 local satellite probes around the seed
        // so camera push-in/zoom still produces real optical-flow scale magnification & roll.
        val useSingleSatRing = nSeeds == 1
        val satRad = clampD(min(aw, ah) * 0.065, 10.0, 26.0)
        val satOffsets = arrayOf(
            Point(satRad, 0.0),
            Point(-satRad, 0.0),
            Point(0.0, satRad),
            Point(0.0, -satRad)
        )

        data class StepSim(val scale: Double, val dRotDeg: Double)

        fun computeStepSim(
            okIds: List<Int>,
            prevPts: List<Point>,
            nextPts: List<Point>,
            maxNeighborDist: Double
        ): Map<Int, StepSim> {
            val m = okIds.size
            if (m < 2) return emptyMap()
            val globalRatios = ArrayList<Double>(m * m / 2)
            val globalAngs = ArrayList<Double>(m * m / 2)
            val perRatios = Array(m) { ArrayList<Double>() }
            val perAngs = Array(m) { ArrayList<Double>() }
            val minBaseDist = max(6.0, min(aw, ah) * 0.028)
            for (a in 0 until m) {
                for (b in a + 1 until m) {
                    val pdx = prevPts[b].x - prevPts[a].x
                    val pdy = prevPts[b].y - prevPts[a].y
                    val dp = hypot(pdx, pdy)
                    if (dp < minBaseDist) continue
                    val ndx = nextPts[b].x - nextPts[a].x
                    val ndy = nextPts[b].y - nextPts[a].y
                    val dn = hypot(ndx, ndy)
                    if (!dn.isFinite() || dn <= 1.0) continue
                    val ratio = dn / dp
                    val dAng = wrapAngleDeg(Math.toDegrees(atan2(ndy, ndx) - atan2(pdy, pdx)))
                    if (ratio in 0.78..1.28 && abs(dAng) <= 18.0) {
                        globalRatios.add(ratio)
                        globalAngs.add(dAng)
                        if (dp <= maxNeighborDist) {
                            perRatios[a].add(ratio)
                            perRatios[b].add(ratio)
                            perAngs[a].add(dAng)
                            perAngs[b].add(dAng)
                        }
                    }
                }
            }
            if (globalRatios.isEmpty()) return emptyMap()
            globalRatios.sort()
            globalAngs.sort()
            val globalMed = globalRatios[globalRatios.size / 2]
            val globalAngMed = globalAngs[globalAngs.size / 2]
            val out = HashMap<Int, StepSim>(m)
            for (i in 0 until m) {
                val local = perRatios[i]
                val rawSc = if (local.size >= 2) {
                    local.sort()
                    local[local.size / 2] * 0.72 + globalMed * 0.28
                } else {
                    globalMed
                }
                val lAng = perAngs[i]
                val rawAng = if (lAng.size >= 2) {
                    lAng.sort()
                    lAng[lAng.size / 2] * 0.72 + globalAngMed * 0.28
                } else {
                    globalAngMed
                }
                out[okIds[i]] = StepSim(
                    scale = clampD(rawSc, 0.85, 1.18),
                    dRotDeg = clampD(rawAng, -12.0, 12.0)
                )
            }
            return out
        }

        fun runSweep(stepDir: Int) {
            val curX = DoubleArray(nSeeds) { toAx(seeds[it].projX) }
            val curY = DoubleArray(nSeeds) { toAy(seeds[it].projY) }
            val curScale = DoubleArray(nSeeds) { 1.0 }
            val prevStepScale = DoubleArray(nSeeds) { 1.0 }
            val curRotDeg = DoubleArray(nSeeds) { 0.0 }
            val vx = DoubleArray(nSeeds)
            val vy = DoubleArray(nSeeds)
            val alive = BooleanArray(nSeeds) { true }
            val coastStreak = IntArray(nSeeds)

            // Scale-adaptive reference frame to suppress cumulative frame-to-frame LK drift
            val refX = curX.copyOf()
            val refY = curY.copyOf()
            val refScale = DoubleArray(nSeeds) { 1.0 }
            val refValid = BooleanArray(nSeeds) { true }
            var stepsSinceRef = 0

            val prevMat = Mat(ah, aw, CvType.CV_8UC1)
            val curMat = Mat(ah, aw, CvType.CV_8UC1)
            val refMat = Mat(ah, aw, CvType.CV_8UC1)
            fillGrayMat(grays[anchorIdx], aw, ah, prevMat, byteScratch)
            prevMat.copyTo(refMat)

            try {
                var idx = anchorIdx + stepDir
                while (idx in frames.indices) {
                    val fNum = frames[idx]
                    val gray = grays[idx]
                    if (gray.isEmpty()) {
                        idx += stepDir
                        continue
                    }
                    fillGrayMat(gray, aw, ah, curMat, byteScratch)

                    val activeIndices = ArrayList<Int>(nSeeds)
                    for (i in 0 until nSeeds) if (alive[i]) activeIndices.add(i)
                    if (activeIndices.isEmpty()) break

                    val satActive = ArrayList<Point>(4)
                    if (useSingleSatRing && activeIndices.size == 1) {
                        val sx0 = curX[0]
                        val sy0 = curY[0]
                        for (off in satOffsets) {
                            val px = sx0 + off.x
                            val py = sy0 + off.y
                            if (px > edgeMargin && px < aw - edgeMargin && py > edgeMargin && py < ah - edgeMargin) {
                                satActive.add(Point(px, py))
                            }
                        }
                    }

                    val totalLk = activeIndices.size + satActive.size
                    val prevArr = Array(totalLk) { k ->
                        if (k < activeIndices.size) {
                            val si = activeIndices[k]
                            Point(curX[si], curY[si])
                        } else {
                            satActive[k - activeIndices.size]
                        }
                    }
                    val initNextArr = Array(totalLk) { k ->
                        if (k < activeIndices.size) {
                            val si = activeIndices[k]
                            Point(
                                clampD(curX[si] + vx[si], 1.0, (aw - 2).toDouble()),
                                clampD(curY[si] + vy[si], 1.0, (ah - 2).toDouble())
                            )
                        } else {
                            val sp = satActive[k - activeIndices.size]
                            Point(
                                clampD(sp.x + vx[0], 1.0, (aw - 2).toDouble()),
                                clampD(sp.y + vy[0], 1.0, (ah - 2).toDouble())
                            )
                        }
                    }

                    val pMat = MatOfPoint2f(*prevArr)
                    val nMat = MatOfPoint2f(*initNextArr)
                    val bMat = MatOfPoint2f()
                    val stF = MatOfByte()
                    val stB = MatOfByte()
                    val errF = MatOfFloat()
                    val errB = MatOfFloat()

                    try {
                        Video.calcOpticalFlowPyrLK(
                            prevMat, curMat, pMat, nMat, stF, errF, winSize, pyrLevels, lkCriteria,
                            Video.OPTFLOW_USE_INITIAL_FLOW, 1e-4
                        )
                        Video.calcOpticalFlowPyrLK(curMat, prevMat, nMat, bMat, stB, errB, winSize, pyrLevels, lkCriteria)

                        val nextPts = nMat.toArray()
                        val backPts = bMat.toArray()
                        val sf = stF.toArray()
                        val sb = stB.toArray()

                        val okIds = ArrayList<Int>(activeIndices.size)
                        val okPrev = ArrayList<Point>(activeIndices.size)
                        val okNext = ArrayList<Point>(activeIndices.size)
                        val okConfs = HashMap<Int, Double>(activeIndices.size)
                        val okHitEdge = HashMap<Int, Boolean>(activeIndices.size)
                        val okNextMap = HashMap<Int, Point>(activeIndices.size)

                        for (k in activeIndices.indices) {
                            val si = activeIndices[k]
                            val p = prevArr[k]
                            val n = nextPts[k]
                            val b = backPts[k]
                            val okStatus = sf.getOrNull(k)?.toInt() == 1 && sb.getOrNull(k)?.toInt() == 1
                            val fbErr = if (okStatus && b.x.isFinite() && b.y.isFinite()) hypot(p.x - b.x, p.y - b.y) else 999.0
                            val jump = if (okStatus && n.x.isFinite() && n.y.isFinite()) hypot(n.x - p.x, n.y - p.y) else 999.0
                            val hitEdge = !n.x.isFinite() || !n.y.isFinite() ||
                                n.x <= edgeMargin || n.x >= aw - edgeMargin ||
                                n.y <= edgeMargin || n.y >= ah - edgeMargin
                            if (okStatus && fbErr <= maxFbErr && jump <= maxJump) {
                                okIds.add(si)
                                okPrev.add(p)
                                okNext.add(n)
                                okNextMap[si] = n
                                okConfs[si] = clampD(1.0 - (fbErr / (maxFbErr * 1.35)), 0.35, 1.0)
                                okHitEdge[si] = hitEdge
                            }
                        }

                        // Drift-cancelling re-lock against reference keyframe (when scale drift < 12%)
                        stepsSinceRef++
                        if (stepsSinceRef >= 3 && okIds.isNotEmpty()) {
                            val relockIds = okIds.filter { si ->
                                refValid[si] && okHitEdge[si] != true &&
                                    (curScale[si] / max(0.1, refScale[si])) in 0.88..1.12
                            }
                            if (relockIds.isNotEmpty()) {
                                val rPrev = Array(relockIds.size) { j -> Point(refX[relockIds[j]], refY[relockIds[j]]) }
                                val rInit = Array(relockIds.size) { j ->
                                    val np = okNextMap[relockIds[j]]!!
                                    Point(np.x, np.y)
                                }
                                val rpMat = MatOfPoint2f(*rPrev)
                                val rnMat = MatOfPoint2f(*rInit)
                                val rbMat = MatOfPoint2f()
                                val rsf = MatOfByte()
                                val rsb = MatOfByte()
                                val refErrF = MatOfFloat()
                                val refErrB = MatOfFloat()
                                try {
                                    Video.calcOpticalFlowPyrLK(
                                        refMat, curMat, rpMat, rnMat, rsf, refErrF, winSize, pyrLevels, lkCriteria,
                                        Video.OPTFLOW_USE_INITIAL_FLOW, 1e-4
                                    )
                                    Video.calcOpticalFlowPyrLK(curMat, refMat, rnMat, rbMat, rsb, refErrB, winSize, pyrLevels, lkCriteria)
                                    val rNext = rnMat.toArray()
                                    val rBack = rbMat.toArray()
                                    val rsfA = rsf.toArray()
                                    val rsbA = rsb.toArray()
                                    for (j in relockIds.indices) {
                                        val si = relockIds[j]
                                        val okR = rsfA.getOrNull(j)?.toInt() == 1 && rsbA.getOrNull(j)?.toInt() == 1
                                        if (!okR) continue
                                        val rn = rNext[j]
                                        val rb = rBack[j]
                                        if (!rn.x.isFinite() || !rn.y.isFinite() || !rb.x.isFinite() || !rb.y.isFinite()) continue
                                        val rFb = hypot(rPrev[j].x - rb.x, rPrev[j].y - rb.y)
                                        val curPt = okNextMap[si] ?: continue
                                        val delta = hypot(rn.x - curPt.x, rn.y - curPt.y)
                                        if (rFb <= maxFbErr * 1.15 && delta <= max(2.8, min(aw, ah) * 0.012)) {
                                            val blended = Point(curPt.x * 0.35 + rn.x * 0.65, curPt.y * 0.35 + rn.y * 0.65)
                                            okNextMap[si] = blended
                                            val posInOk = okIds.indexOf(si)
                                            if (posInOk >= 0) okNext[posInOk] = blended
                                        }
                                    }
                                } finally {
                                    rpMat.release()
                                    rnMat.release()
                                    rbMat.release()
                                    rsf.release()
                                    rsb.release()
                                    refErrF.release()
                                    refErrB.release()
                                }
                            }
                        }

                        // Compute per-point optical-flow expansion scale & roll rotation
                        val stepSimMap = if (useSingleSatRing && okIds.size == 1) {
                            val p0 = okPrev[0]
                            val n0 = okNext[0]
                            val ratios = ArrayList<Double>(4)
                            val angs = ArrayList<Double>(4)
                            for (sIdx in satActive.indices) {
                                val k = activeIndices.size + sIdx
                                val okS = sf.getOrNull(k)?.toInt() == 1 && sb.getOrNull(k)?.toInt() == 1
                                if (!okS) continue
                                val sp = prevArr[k]
                                val sn = nextPts[k]
                                val sbPt = backPts[k]
                                if (!sn.x.isFinite() || !sn.y.isFinite() || !sbPt.x.isFinite() || !sbPt.y.isFinite()) continue
                                if (hypot(sp.x - sbPt.x, sp.y - sbPt.y) > maxFbErr * 1.4) continue
                                val pdx = sp.x - p0.x
                                val pdy = sp.y - p0.y
                                val dp = hypot(pdx, pdy)
                                val ndx = sn.x - n0.x
                                val ndy = sn.y - n0.y
                                val dn = hypot(ndx, ndy)
                                if (dp >= 4.0 && dn > 1.0) {
                                    val r = dn / dp
                                    val da = wrapAngleDeg(Math.toDegrees(atan2(ndy, ndx) - atan2(pdy, pdx)))
                                    if (r in 0.85..1.18 && abs(da) <= 15.0) {
                                        ratios.add(r)
                                        angs.add(da)
                                    }
                                }
                            }
                            if (ratios.size >= 2) {
                                ratios.sort()
                                angs.sort()
                                mapOf(0 to StepSim(clampD(ratios[ratios.size / 2], 0.88, 1.15), clampD(angs[angs.size / 2], -10.0, 10.0)))
                            } else emptyMap()
                        } else {
                            computeStepSim(okIds, okPrev, okNext, max(aw, ah) * 0.55)
                        }

                        var needRefRefresh = stepsSinceRef >= 10
                        for (k in activeIndices.indices) {
                            val si = activeIndices[k]
                            val n = okNextMap[si]
                            if (n != null) {
                                val hitEdge = okHitEdge[si] == true
                                val stepVx = n.x - curX[si]
                                val stepVy = n.y - curY[si]
                                vx[si] = vx[si] * 0.25 + stepVx * 0.75
                                vy[si] = vy[si] * 0.25 + stepVy * 0.75
                                curX[si] = n.x
                                curY[si] = n.y
                                coastStreak[si] = 0
                                val sim = stepSimMap[si]
                                val rawStepSc = sim?.scale ?: 1.0
                                val smoothedStepSc = prevStepScale[si] * 0.2 + rawStepSc * 0.8
                                prevStepScale[si] = smoothedStepSc
                                curScale[si] = clampD(curScale[si] * smoothedStepSc, 0.25, 6.0)
                                curRotDeg[si] = clampD(curRotDeg[si] + (sim?.dRotDeg ?: 0.0), -180.0, 180.0)
                                if ((curScale[si] / max(0.1, refScale[si])) !in 0.89..1.11) {
                                    needRefRefresh = true
                                }
                                val depthZ = camDist * (1.0 - 1.0 / curScale[si])
                                sampleMaps[si][fNum] = NativeVisionAlgorithms.TrackSample(
                                    frame = fNum,
                                    x = r1(toPx(curX[si])),
                                    y = r1(toPy(curY[si])),
                                    z = r1(depthZ),
                                    scale = r3(curScale[si]),
                                    rotation = r2(curRotDeg[si]),
                                    score = r2(okConfs[si] ?: 0.8),
                                    coasting = false
                                )
                                if (hitEdge) {
                                    exitedFlags[si] = true
                                    alive[si] = false
                                }
                            } else {
                                refValid[si] = false
                                val nextPredX = curX[si] + vx[si]
                                val nextPredY = curY[si] + vy[si]
                                val leavesEdge = nextPredX <= edgeMargin || nextPredX >= aw - edgeMargin ||
                                    nextPredY <= edgeMargin || nextPredY >= ah - edgeMargin
                                val nearEdge = curX[si] <= aw * 0.08 || curX[si] >= aw * 0.92 ||
                                    curY[si] <= ah * 0.08 || curY[si] >= ah * 0.92
                                if (!nearEdge && !leavesEdge && coastStreak[si] < maxCoastFrames) {
                                    coastStreak[si]++
                                    curX[si] = nextPredX
                                    curY[si] = nextPredY
                                    curScale[si] = clampD(curScale[si] * prevStepScale[si], 0.25, 6.0)
                                    val depthZ = camDist * (1.0 - 1.0 / curScale[si])
                                    vx[si] *= 0.92
                                    vy[si] *= 0.92
                                    sampleMaps[si][fNum] = NativeVisionAlgorithms.TrackSample(
                                        frame = fNum,
                                        x = r1(toPx(curX[si])),
                                        y = r1(toPy(curY[si])),
                                        z = r1(depthZ),
                                        scale = r3(curScale[si]),
                                        rotation = r2(curRotDeg[si]),
                                        score = r2(max(0.15, 0.45 - coastStreak[si] * 0.05)),
                                        coasting = true
                                    )
                                } else {
                                    exitedFlags[si] = leavesEdge || nearEdge
                                    alive[si] = false
                                }
                            }
                        }
                        if (needRefRefresh && okIds.isNotEmpty()) {
                            curMat.copyTo(refMat)
                            stepsSinceRef = 0
                            for (si in 0 until nSeeds) {
                                val goodNow = okNextMap.containsKey(si) && okHitEdge[si] != true
                                refValid[si] = goodNow
                                if (goodNow) {
                                    refX[si] = curX[si]
                                    refY[si] = curY[si]
                                    refScale[si] = curScale[si]
                                }
                            }
                        }
                    } finally {
                        pMat.release()
                        nMat.release()
                        bMat.release()
                        stF.release()
                        stB.release()
                        errF.release()
                        errB.release()
                    }

                    curMat.copyTo(prevMat)
                    doneSteps++
                    val pct = min(99, ((doneSteps.toDouble() / totalSteps) * 100.0).roundToInt())
                    val liveNow = alive.count { it }
                    onStepProgress?.invoke(pct, fNum, liveNow)
                    idx += stepDir
                }
            } finally {
                prevMat.release()
                curMat.release()
                refMat.release()
            }
        }

        if (direction == "forward" || direction == "both") runSweep(+1)
        if (direction == "backward" || direction == "both") runSweep(-1)

        return seeds.mapIndexed { i, s ->
            val pts = sampleMaps[i].values.sortedBy { it.frame }
            NativeVisionAlgorithms.SceneTrackItem(
                id = s.id,
                label = s.label,
                colorHex = s.colorHex,
                exitedEdge = exitedFlags[i],
                points = pts
            )
        }
    }

    /**
     * Planar surface tracker powered by OpenCV Shi-Tomasi interior cloud + Pyramidal LK +
     * RANSAC findHomography + Core.perspectiveTransform.
     * Supports "forward", "backward", and "both" directions.
     * Input [anchorCornersProjX] / [anchorCornersProjY] are 4 corners [TL, TR, BR, BL] in project space.
     */
    fun trackPlanarSurface(
        frames: IntArray,
        grays: Array<FloatArray>,
        anchorIdx: Int,
        aw: Int,
        ah: Int,
        projScaleX: Double,
        projOffsetX: Double,
        projScaleY: Double,
        projOffsetY: Double,
        anchorCornersProjX: DoubleArray,
        anchorCornersProjY: DoubleArray,
        direction: String = "both",
        onStepProgress: ((pct: Int, sample: PlanarFrameSample, count: Int) -> Unit)? = null
    ): List<PlanarFrameSample>? {
        if (!isAvailable() || frames.isEmpty() || grays.isEmpty() || anchorIdx !in frames.indices) return null
        if (anchorCornersProjX.size != 4 || anchorCornersProjY.size != 4) return null

        val safeSx = if (abs(projScaleX) > 1e-6) projScaleX else 1.0
        val safeSy = if (abs(projScaleY) > 1e-6) projScaleY else 1.0
        fun toAx(px: Double): Double = clampD((px - projOffsetX) / safeSx, 1.0, (aw - 2).toDouble())
        fun toAy(py: Double): Double = clampD((py - projOffsetY) / safeSy, 1.0, (ah - 2).toDouble())
        fun toPx(ax: Double): Double = ax * projScaleX + projOffsetX
        fun toPy(ay: Double): Double = ay * projScaleY + projOffsetY

        val baseCornersA = Array(4) { i -> Point(toAx(anchorCornersProjX[i]), toAy(anchorCornersProjY[i])) }
        val baseArea = quadArea(baseCornersA).coerceAtLeast(16.0)
        val baseTopAngle = atan2(baseCornersA[1].y - baseCornersA[0].y, baseCornersA[1].x - baseCornersA[0].x)

        fun buildSample(frame: Int, quadA: Array<Point>, score: Double, inliers: Int, coasting: Boolean): PlanarFrameSample {
            val px = DoubleArray(4) { i -> r1(toPx(quadA[i].x)) }
            val py = DoubleArray(4) { i -> r1(toPy(quadA[i].y)) }
            val cx = (px[0] + px[1] + px[2] + px[3]) * 0.25
            val cy = (py[0] + py[1] + py[2] + py[3]) * 0.25
            val area = quadArea(quadA).coerceAtLeast(1.0)
            val sc = clampD(sqrt(area / baseArea), 0.15, 6.0)
            val curAngle = atan2(quadA[1].y - quadA[0].y, quadA[1].x - quadA[0].x)
            var dRotDeg = Math.toDegrees(curAngle - baseTopAngle)
            while (dRotDeg > 180.0) dRotDeg -= 360.0
            while (dRotDeg < -180.0) dRotDeg += 360.0
            return PlanarFrameSample(
                frame = frame,
                cornersX = px,
                cornersY = py,
                centerX = r1(cx),
                centerY = r1(cy),
                scale = r3(sc),
                rotation = r2(dRotDeg),
                score = r2(score),
                inliers = inliers,
                coasting = coasting
            )
        }

        val outMap = HashMap<Int, PlanarFrameSample>(frames.size)
        val anchorSample = buildSample(frames[anchorIdx], baseCornersA, 1.0, 40, false)
        outMap[frames[anchorIdx]] = anchorSample

        val totalSteps = when (direction) {
            "forward" -> max(1, frames.size - 1 - anchorIdx)
            "backward" -> max(1, anchorIdx)
            else -> max(1, frames.size - 1)
        }
        var doneSteps = 0
        val winSize = Size(17.0, 17.0)
        val maxFbErr = max(1.6, min(aw, ah) * 0.015)
        val byteScratch = ByteArray(aw * ah)

        fun detectInteriorFeatures(grayMat: Mat, quad: Array<Point>): MutableList<Point> {
            val mask = Mat.zeros(ah, aw, CvType.CV_8UC1)
            val poly = MatOfPoint(
                Point(quad[0].x, quad[0].y),
                Point(quad[1].x, quad[1].y),
                Point(quad[2].x, quad[2].y),
                Point(quad[3].x, quad[3].y)
            )
            val corners = MatOfPoint()
            try {
                Imgproc.fillConvexPoly(mask, poly, Scalar(255.0))
                // Slightly dilate mask so edge textures of flat posters/screens/signs also contribute
                val k = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, Size(7.0, 7.0))
                try {
                    Imgproc.dilate(mask, mask, k)
                } finally {
                    k.release()
                }
                Imgproc.goodFeaturesToTrack(grayMat, corners, 96, 0.008, 4.0, mask, 3, false, 0.04)
                val list = corners.toArray().toMutableList()
                // Always seed the 4 corners + midpoint grid if low-texture surface
                if (list.size < 16) {
                    for (gy in 0..3) {
                        val v = gy / 3.0
                        for (gx in 0..3) {
                            val u = gx / 3.0
                            val topX = quad[0].x + (quad[1].x - quad[0].x) * u
                            val topY = quad[0].y + (quad[1].y - quad[0].y) * u
                            val botX = quad[3].x + (quad[2].x - quad[3].x) * u
                            val botY = quad[3].y + (quad[2].y - quad[3].y) * u
                            val px = clampD(topX + (botX - topX) * v, 2.0, (aw - 3).toDouble())
                            val py = clampD(topY + (botY - topY) * v, 2.0, (ah - 3).toDouble())
                            list.add(Point(px, py))
                        }
                    }
                }
                return list
            } finally {
                mask.release()
                poly.release()
                corners.release()
            }
        }

        fun runSweep(stepDir: Int) {
            var curQuad = Array(4) { i -> Point(baseCornersA[i].x, baseCornersA[i].y) }
            val cornerVx = DoubleArray(4)
            val cornerVy = DoubleArray(4)
            val prevMat = Mat(ah, aw, CvType.CV_8UC1)
            val curMat = Mat(ah, aw, CvType.CV_8UC1)
            fillGrayMat(grays[anchorIdx], aw, ah, prevMat, byteScratch)
            var trackedPts = detectInteriorFeatures(prevMat, curQuad)

            try {
                var idx = anchorIdx + stepDir
                while (idx in frames.indices) {
                    val fNum = frames[idx]
                    val gray = grays[idx]
                    if (gray.isEmpty()) {
                        idx += stepDir
                        continue
                    }
                    fillGrayMat(gray, aw, ah, curMat, byteScratch)

                    if (trackedPts.size < 18) {
                        trackedPts = detectInteriorFeatures(prevMat, curQuad)
                    }

                    val pMat = MatOfPoint2f(*trackedPts.toTypedArray())
                    val nMat = MatOfPoint2f()
                    val bMat = MatOfPoint2f()
                    val stF = MatOfByte()
                    val stB = MatOfByte()
                    val errF = MatOfFloat()
                    val errB = MatOfFloat()

                    var updatedQuad: Array<Point>? = null
                    var inliers = 0
                    var score = 0.0
                    var nextSurviving = ArrayList<Point>()

                    try {
                        if (trackedPts.size >= 4) {
                            Video.calcOpticalFlowPyrLK(prevMat, curMat, pMat, nMat, stF, errF, winSize, 3, lkCriteria)
                            Video.calcOpticalFlowPyrLK(curMat, prevMat, nMat, bMat, stB, errB, winSize, 3, lkCriteria)

                            val pArr = pMat.toArray()
                            val nArr = nMat.toArray()
                            val bArr = bMat.toArray()
                            val sf = stF.toArray()
                            val sb = stB.toArray()

                            val goodP = ArrayList<Point>(pArr.size)
                            val goodN = ArrayList<Point>(pArr.size)
                            val maxStep = max(aw, ah) * 0.28

                            for (k in pArr.indices) {
                                if (sf.getOrNull(k)?.toInt() != 1 || sb.getOrNull(k)?.toInt() != 1) continue
                                val p = pArr[k]
                                val n = nArr[k]
                                val b = bArr[k]
                                if (!n.x.isFinite() || !n.y.isFinite()) continue
                                if (hypot(p.x - b.x, p.y - b.y) > maxFbErr) continue
                                if (hypot(n.x - p.x, n.y - p.y) > maxStep) continue
                                goodP.add(p)
                                goodN.add(n)
                            }

                            if (goodP.size >= 6) {
                                val gp = MatOfPoint2f(*goodP.toTypedArray())
                                val gn = MatOfPoint2f(*goodN.toTypedArray())
                                val hMask = Mat()
                                var H: Mat? = null
                                try {
                                    H = Calib3d.findHomography(gp, gn, Calib3d.RANSAC, max(2.2, min(aw, ah) * 0.018), hMask, 1000, 0.995)
                                    if (H != null && !H.empty() && H.rows() == 3 && H.cols() == 3) {
                                        val mBytes = ByteArray(goodP.size)
                                        if (!hMask.empty() && hMask.rows() >= goodP.size) {
                                            hMask.get(0, 0, mBytes)
                                        }
                                        for (k in mBytes.indices) {
                                            if (mBytes[k].toInt() != 0) {
                                                inliers++
                                                nextSurviving.add(goodN[k])
                                            }
                                        }
                                        if (inliers >= 4) {
                                            val srcQ = MatOfPoint2f(*curQuad)
                                            val dstQ = MatOfPoint2f()
                                            try {
                                                Core.perspectiveTransform(srcQ, dstQ, H)
                                                val cand = dstQ.toArray()
                                                if (cand.size == 4 && isReasonableQuad(cand, aw, ah, baseArea)) {
                                                    updatedQuad = cand
                                                    score = clampD(inliers.toDouble() / max(8.0, goodP.size.toDouble()), 0.35, 1.0)
                                                }
                                            } finally {
                                                srcQ.release()
                                                dstQ.release()
                                            }
                                        }
                                    }
                                } finally {
                                    gp.release()
                                    gn.release()
                                    hMask.release()
                                    H?.release()
                                }
                            }

                            // Fallback to partial affine (pos + rot + scale) when full perspective homography degenerates
                            if (updatedQuad == null && goodP.size >= 3) {
                                val gp = MatOfPoint2f(*goodP.toTypedArray())
                                val gn = MatOfPoint2f(*goodN.toTypedArray())
                                val aMask = Mat()
                                var A: Mat? = null
                                try {
                                    A = Calib3d.estimateAffinePartial2D(gp, gn, aMask, Calib3d.RANSAC, 3.0)
                                    if (A != null && !A.empty() && A.rows() == 2 && A.cols() == 3) {
                                        val m00 = A.get(0, 0)[0]
                                        val m01 = A.get(0, 1)[0]
                                        val m02 = A.get(0, 2)[0]
                                        val m10 = A.get(1, 0)[0]
                                        val m11 = A.get(1, 1)[0]
                                        val m12 = A.get(1, 2)[0]
                                        val cand = Array(4) { ci ->
                                            val q = curQuad[ci]
                                            Point(m00 * q.x + m01 * q.y + m02, m10 * q.x + m11 * q.y + m12)
                                        }
                                        if (isReasonableQuad(cand, aw, ah, baseArea)) {
                                            updatedQuad = cand
                                            inliers = goodP.size
                                            score = clampD(goodP.size / 14.0, 0.28, 0.78)
                                            nextSurviving = goodN
                                        }
                                    }
                                } finally {
                                    gp.release()
                                    gn.release()
                                    aMask.release()
                                    A?.release()
                                }
                            }
                        }
                    } finally {
                        pMat.release()
                        nMat.release()
                        bMat.release()
                        stF.release()
                        stB.release()
                        errF.release()
                        errB.release()
                    }

                    val coasting: Boolean
                    if (updatedQuad != null) {
                        for (ci in 0 until 4) {
                            cornerVx[ci] = cornerVx[ci] * 0.35 + (updatedQuad[ci].x - curQuad[ci].x) * 0.65
                            cornerVy[ci] = cornerVy[ci] * 0.35 + (updatedQuad[ci].y - curQuad[ci].y) * 0.65
                        }
                        curQuad = updatedQuad
                        trackedPts = if (nextSurviving.size >= 24) {
                            nextSurviving
                        } else {
                            detectInteriorFeatures(curMat, curQuad)
                        }
                        coasting = false
                    } else {
                        // Gentle velocity coasting on motion blur / brief occlusion
                        curQuad = Array(4) { ci ->
                            Point(curQuad[ci].x + cornerVx[ci] * 0.65, curQuad[ci].y + cornerVy[ci] * 0.65)
                        }
                        for (ci in 0 until 4) {
                            cornerVx[ci] *= 0.75
                            cornerVy[ci] *= 0.75
                        }
                        trackedPts = detectInteriorFeatures(curMat, curQuad)
                        score = 0.22
                        coasting = true
                    }

                    val sample = buildSample(fNum, curQuad, score, inliers, coasting)
                    outMap[fNum] = sample
                    curMat.copyTo(prevMat)
                    doneSteps++
                    val pct = min(99, ((doneSteps.toDouble() / totalSteps) * 100.0).roundToInt())
                    onStepProgress?.invoke(pct, sample, outMap.size)
                    idx += stepDir
                }
            } finally {
                prevMat.release()
                curMat.release()
            }
        }

        if (direction == "forward" || direction == "both") runSweep(+1)
        if (direction == "backward" || direction == "both") runSweep(-1)

        return outMap.values.sortedBy { it.frame }
    }

    private fun quadArea(q: Array<Point>): Double {
        var sum = 0.0
        for (i in 0 until 4) {
            val a = q[i]
            val b = q[(i + 1) % 4]
            sum += a.x * b.y - b.x * a.y
        }
        return abs(sum) * 0.5
    }

    private fun isReasonableQuad(q: Array<Point>, aw: Int, ah: Int, baseArea: Double): Boolean {
        for (p in q) {
            if (!p.x.isFinite() || !p.y.isFinite()) return false
            if (p.x < -aw * 1.5 || p.x > aw * 2.5 || p.y < -ah * 1.5 || p.y > ah * 2.5) return false
        }
        val area = quadArea(q)
        if (area < max(8.0, baseArea * 0.04) || area > baseArea * 28.0) return false
        // Verify convexity (same cross-product sign for all 4 corners)
        var sign = 0.0
        for (i in 0 until 4) {
            val p0 = q[i]
            val p1 = q[(i + 1) % 4]
            val p2 = q[(i + 2) % 4]
            val cross = (p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x)
            if (abs(cross) > 1e-3) {
                if (sign == 0.0) sign = cross
                else if (sign * cross < 0.0) return false
            }
        }
        return true
    }

    /**
     * Streaming OpenCV Scene Track Runner for multi-point X camera tracking.
     * Drops directly into NativeVideoAnalyzer.runSceneTrackInternal with identical output contract.
     */
    class OpenCvSceneTrackRunner(
        private val aw: Int,
        private val ah: Int,
        private val projHeight: Float,
        private val targetPerFrame: Int = 14,
        private val maxTotalTracks: Int = 64,
        private val minTrackFrames: Int = 3,
        private val projScaleX: Double,
        private val projOffsetX: Double,
        private val projScaleY: Double,
        private val projOffsetY: Double
    ) {
        private data class ActiveTrack(
            val id: String,
            val label: String,
            var curAx: Double,
            var curAy: Double,
            var curScale: Double = 1.0,
            var prevStepScale: Double = 1.0,
            var curRotDeg: Double = 0.0,
            var vx: Double = 0.0,
            var vy: Double = 0.0,
            val colorHex: String,
            var coastStreak: Int = 0,
            var exitedEdge: Boolean = false,
            val points: ArrayList<NativeVisionAlgorithms.TrackSample> = ArrayList()
        )

        private val activeTracks = ArrayList<ActiveTrack>()
        private val finishedTracks = ArrayList<ActiveTrack>()
        private var nextSeqId = 1
        private var totalSpawned = 0
        private var prevFrameNum = -1
        private var prevMat: Mat? = null
        private val byteScratch = ByteArray(aw * ah)
        private val maxFbErr = clampD(min(aw, ah) * 0.0065, 0.85, 2.0)
        private val winDim = clampD(min(aw, ah) * 0.072, 17.0, 25.0).roundToInt().let { if (it % 2 == 0) it + 1 else it }
        private val winSize = Size(winDim.toDouble(), winDim.toDouble())
        private val pyrLevels = 4
        private val edgeMargin = max(6.0, winDim * 0.42)
        private val camDist = (projHeight * 0.5) / kotlin.math.tan(Math.toRadians(22.5))

        private fun toPx(ax: Double): Double = ax * projScaleX + projOffsetX
        private fun toPy(ay: Double): Double = ay * projScaleY + projOffsetY

        private fun spawn(frameNum: Int, gray: FloatArray, budget: Int, colorResolver: ((Float, Float) -> String)?) {
            if (budget <= 0 || totalSpawned >= maxTotalTracks) return
            val existing = activeTracks.map { NativeVisionAlgorithms.FeaturePoint(it.curAx.toFloat(), it.curAy.toFloat()) }
            val detected = detectFeatures(
                gray = gray,
                width = aw,
                height = ah,
                existingPts = existing,
                maxPoints = min(budget, maxTotalTracks - totalSpawned),
                minDist = max(10f, min(aw, ah) * 0.095f)
            ) ?: return
            for (feat in detected) {
                val id = "trk_x_${nextSeqId++}"
                totalSpawned++
                val hex = colorResolver?.invoke(feat.x, feat.y) ?: feat.colorHex
                val trk = ActiveTrack(
                    id = id,
                    label = "X$totalSpawned",
                    curAx = feat.x.toDouble(),
                    curAy = feat.y.toDouble(),
                    colorHex = hex
                )
                trk.points.add(
                    NativeVisionAlgorithms.TrackSample(
                        frame = frameNum,
                        x = r1(toPx(trk.curAx)),
                        y = r1(toPy(trk.curAy)),
                        z = 0.0,
                        scale = 1.0,
                        score = 1.0,
                        coasting = false
                    )
                )
                activeTracks.add(trk)
            }
        }

        fun stepFrame(
            sampleIdx: Int,
            totalSamples: Int,
            frameNum: Int,
            gray: FloatArray,
            colorResolver: ((Float, Float) -> String)? = null
        ): List<Map<String, Any>> {
            val curMat = Mat(ah, aw, CvType.CV_8UC1)
            fillGrayMat(gray, aw, ah, curMat, byteScratch)

            val pm = prevMat
            if (sampleIdx == 0 || prevFrameNum < 0 || pm == null) {
                spawn(frameNum, gray, targetPerFrame, colorResolver)
            } else if (activeTracks.isNotEmpty()) {
                val frameDelta = max(1, abs(frameNum - prevFrameNum))
                val prevArr = Array(activeTracks.size) { i -> Point(activeTracks[i].curAx, activeTracks[i].curAy) }
                val initArr = Array(activeTracks.size) { i ->
                    val t = activeTracks[i]
                    Point(
                        clampD(t.curAx + t.vx * frameDelta, 1.0, (aw - 2).toDouble()),
                        clampD(t.curAy + t.vy * frameDelta, 1.0, (ah - 2).toDouble())
                    )
                }
                val pMat = MatOfPoint2f(*prevArr)
                val nMat = MatOfPoint2f(*initArr)
                val bMat = MatOfPoint2f()
                val stF = MatOfByte()
                val stB = MatOfByte()
                val errF = MatOfFloat()
                val errB = MatOfFloat()
                val keep = ArrayList<ActiveTrack>(activeTracks.size)

                try {
                    Video.calcOpticalFlowPyrLK(
                        pm, curMat, pMat, nMat, stF, errF, winSize, pyrLevels, lkCriteria,
                        Video.OPTFLOW_USE_INITIAL_FLOW, 1e-4
                    )
                    Video.calcOpticalFlowPyrLK(curMat, pm, nMat, bMat, stB, errB, winSize, pyrLevels, lkCriteria)
                    val nextPts = nMat.toArray()
                    val backPts = bMat.toArray()
                    val sf = stF.toArray()
                    val sb = stB.toArray()
                    val maxStep = max(aw, ah) * 0.25

                    val okIdx = ArrayList<Int>(activeTracks.size)
                    val okConfs = DoubleArray(activeTracks.size)
                    val okHit = BooleanArray(activeTracks.size)
                    val isOk = BooleanArray(activeTracks.size)

                    for (i in activeTracks.indices) {
                        val p = prevArr[i]
                        val n = nextPts[i]
                        val b = backPts[i]
                        val ok = sf.getOrNull(i)?.toInt() == 1 && sb.getOrNull(i)?.toInt() == 1
                        val fbErr = if (ok && b.x.isFinite() && b.y.isFinite()) hypot(p.x - b.x, p.y - b.y) else 999.0
                        val jump = if (ok && n.x.isFinite() && n.y.isFinite()) hypot(n.x - p.x, n.y - p.y) else 999.0
                        val hitEdge = !n.x.isFinite() || !n.y.isFinite() ||
                            n.x <= edgeMargin || n.x >= aw - edgeMargin ||
                            n.y <= edgeMargin || n.y >= ah - edgeMargin
                        if (ok && fbErr <= maxFbErr && jump <= maxStep) {
                            isOk[i] = true
                            okIdx.add(i)
                            okConfs[i] = clampD(1.0 - (fbErr / (maxFbErr * 1.35)), 0.4, 1.0)
                            okHit[i] = hitEdge
                        }
                    }

                    // Estimate per-track expansion ratio & camera roll delta from co-moving neighbor pairs
                    val stepScales = DoubleArray(activeTracks.size) { 1.0 }
                    val stepRots = DoubleArray(activeTracks.size) { 0.0 }
                    if (okIdx.size >= 2) {
                        val minBaseDist = max(8.0, min(aw, ah) * 0.04)
                        val maxLocalDist = max(aw, ah) * 0.52
                        val globalRatios = ArrayList<Double>()
                        val globalAngs = ArrayList<Double>()
                        val localRatios = Array(activeTracks.size) { ArrayList<Double>() }
                        val localAngs = Array(activeTracks.size) { ArrayList<Double>() }
                        for (a in 0 until okIdx.size) {
                            val ia = okIdx[a]
                            for (b in a + 1 until okIdx.size) {
                                val ib = okIdx[b]
                                val pdx = prevArr[ib].x - prevArr[ia].x
                                val pdy = prevArr[ib].y - prevArr[ia].y
                                val dp = hypot(pdx, pdy)
                                if (dp < minBaseDist) continue
                                val ndx = nextPts[ib].x - nextPts[ia].x
                                val ndy = nextPts[ib].y - nextPts[ia].y
                                val dn = hypot(ndx, ndy)
                                if (!dn.isFinite() || dn <= 1.0) continue
                                val r = dn / dp
                                val dAng = wrapAngleDeg(Math.toDegrees(atan2(ndy, ndx) - atan2(pdy, pdx)))
                                if (r in 0.78..1.28 && abs(dAng) <= 18.0) {
                                    globalRatios.add(r)
                                    globalAngs.add(dAng)
                                    if (dp <= maxLocalDist) {
                                        localRatios[ia].add(r)
                                        localRatios[ib].add(r)
                                        localAngs[ia].add(dAng)
                                        localAngs[ib].add(dAng)
                                    }
                                }
                            }
                        }
                        if (globalRatios.isNotEmpty()) {
                            globalRatios.sort()
                            globalAngs.sort()
                            val gMed = globalRatios[globalRatios.size / 2]
                            val gAngMed = globalAngs[globalAngs.size / 2]
                            for (idxOk in okIdx) {
                                val loc = localRatios[idxOk]
                                val raw = if (loc.size >= 2) {
                                    loc.sort()
                                    loc[loc.size / 2] * 0.72 + gMed * 0.28
                                } else {
                                    gMed
                                }
                                val lAng = localAngs[idxOk]
                                val rawAng = if (lAng.size >= 2) {
                                    lAng.sort()
                                    lAng[lAng.size / 2] * 0.72 + gAngMed * 0.28
                                } else {
                                    gAngMed
                                }
                                stepScales[idxOk] = clampD(raw, 0.85, 1.18)
                                stepRots[idxOk] = clampD(rawAng, -12.0, 12.0)
                            }
                        }
                    }

                    for (i in activeTracks.indices) {
                        val trk = activeTracks[i]
                        if (isOk[i]) {
                            val n = nextPts[i]
                            trk.vx = trk.vx * 0.25 + ((n.x - trk.curAx) / frameDelta) * 0.75
                            trk.vy = trk.vy * 0.25 + ((n.y - trk.curAy) / frameDelta) * 0.75
                            trk.curAx = n.x
                            trk.curAy = n.y
                            trk.coastStreak = 0
                            val perFrameSc = Math.pow(stepScales[i], 1.0 / frameDelta)
                            trk.prevStepScale = trk.prevStepScale * 0.2 + perFrameSc * 0.8
                            trk.curScale = clampD(trk.curScale * stepScales[i], 0.25, 6.0)
                            trk.curRotDeg = clampD(trk.curRotDeg + stepRots[i], -180.0, 180.0)
                            val depthZ = camDist * (1.0 - 1.0 / trk.curScale)
                            trk.points.add(
                                NativeVisionAlgorithms.TrackSample(
                                    frame = frameNum,
                                    x = r1(toPx(trk.curAx)),
                                    y = r1(toPy(trk.curAy)),
                                    z = r1(depthZ),
                                    scale = r3(trk.curScale),
                                    rotation = r2(trk.curRotDeg),
                                    score = r2(okConfs[i]),
                                    coasting = false
                                )
                            )
                            if (okHit[i]) {
                                trk.exitedEdge = true
                                finishedTracks.add(trk)
                            } else {
                                keep.add(trk)
                            }
                        } else {
                            val predX = trk.curAx + trk.vx * frameDelta
                            val predY = trk.curAy + trk.vy * frameDelta
                            val leavesEdge = predX <= edgeMargin || predX >= aw - edgeMargin ||
                                predY <= edgeMargin || predY >= ah - edgeMargin
                            val nearEdge = trk.curAx <= aw * 0.08 || trk.curAx >= aw * 0.92 ||
                                trk.curAy <= ah * 0.08 || trk.curAy >= ah * 0.92
                            if (!nearEdge && !leavesEdge && trk.coastStreak < 2) {
                                trk.coastStreak++
                                trk.curAx = predX
                                trk.curAy = predY
                                trk.curScale = clampD(trk.curScale * Math.pow(trk.prevStepScale, frameDelta.toDouble()), 0.25, 6.0)
                                val depthZ = camDist * (1.0 - 1.0 / trk.curScale)
                                trk.points.add(
                                    NativeVisionAlgorithms.TrackSample(
                                        frame = frameNum,
                                        x = r1(toPx(trk.curAx)),
                                        y = r1(toPy(trk.curAy)),
                                        z = r1(depthZ),
                                        scale = r3(trk.curScale),
                                        rotation = r2(trk.curRotDeg),
                                        score = 0.35,
                                        coasting = true
                                    )
                                )
                                keep.add(trk)
                            } else {
                                trk.exitedEdge = leavesEdge || nearEdge
                                finishedTracks.add(trk)
                            }
                        }
                    }
                } finally {
                    pMat.release()
                    nMat.release()
                    bMat.release()
                    stF.release()
                    stB.release()
                    errF.release()
                    errB.release()
                }

                activeTracks.clear()
                activeTracks.addAll(keep)
                if (activeTracks.size < targetPerFrame && sampleIdx < totalSamples - 1) {
                    spawn(frameNum, gray, targetPerFrame - activeTracks.size, colorResolver)
                }
            } else if (sampleIdx < totalSamples - 1) {
                spawn(frameNum, gray, targetPerFrame, colorResolver)
            }

            prevMat?.release()
            prevMat = curMat
            prevFrameNum = frameNum

            return activeTracks.map { t ->
                val lp = t.points.last()
                mapOf(
                    "id" to t.id,
                    "label" to t.label,
                    "x" to lp.x,
                    "y" to lp.y,
                    "score" to lp.score,
                    "colorHex" to t.colorHex
                )
            }
        }

        fun buildFinalTracks(totalSamples: Int): List<NativeVisionAlgorithms.SceneTrackItem> {
            prevMat?.release()
            prevMat = null
            val all = ArrayList<ActiveTrack>(finishedTracks.size + activeTracks.size)
            all.addAll(finishedTracks)
            all.addAll(activeTracks)
            val minCount = min(minTrackFrames, max(2, totalSamples))
            var kept = all.filter { it.points.size >= minCount }
            if (kept.isEmpty() && all.isNotEmpty()) {
                kept = all.sortedByDescending { it.points.size }.take(10)
            }
            return kept.mapIndexed { idx, t ->
                NativeVisionAlgorithms.SceneTrackItem(
                    id = t.id,
                    label = "X${idx + 1}",
                    colorHex = t.colorHex,
                    exitedEdge = t.exitedEdge,
                    points = t.points
                )
            }
        }

        fun release() {
            prevMat?.release()
            prevMat = null
        }
    }

    /**
     * Lightweight offline OpenCV GrabCut foreground/saliency segmentation fallback.
     * Used only when ONNX models and ML Kit Subject Segmentation are unavailable.
     * Returns an ARGB_8888 alpha mask bitmap matching [srcBmp] aspect ratio.
     */
    fun segmentForegroundMask(srcBmp: Bitmap): Bitmap? {
        if (!isAvailable()) return null
        if (srcBmp.isRecycled || srcBmp.width < 16 || srcBmp.height < 16) return null

        val maxSide = 192
        val scale = min(maxSide.toFloat() / max(1, srcBmp.width), maxSide.toFloat() / max(1, srcBmp.height))
            .coerceAtMost(1f)
        val w = max(24, (srcBmp.width * scale).roundToInt())
        val h = max(24, (srcBmp.height * scale).roundToInt())
        val workBmp = if (w == srcBmp.width && h == srcBmp.height) {
            srcBmp
        } else {
            Bitmap.createScaledBitmap(srcBmp, w, h, true)
        }

        val rgba = Mat()
        val rgb = Mat()
        val mask = Mat(h, w, CvType.CV_8UC1, Scalar(Imgproc.GC_PR_BGD.toDouble()))
        val bgModel = Mat()
        val fgModel = Mat()
        val softMask = Mat()

        return try {
            Utils.bitmapToMat(workBmp, rgba)
            Imgproc.cvtColor(rgba, rgb, Imgproc.COLOR_RGBA2RGB)

            // Seed center region as probable foreground and outer border as definite background
            val padX = max(2, (w * 0.10).roundToInt())
            val padY = max(2, (h * 0.10).roundToInt())
            val coreX0 = max(padX + 1, (w * 0.24).roundToInt())
            val coreY0 = max(padY + 1, (h * 0.20).roundToInt())
            val coreX1 = min(w - padX - 1, (w * 0.76).roundToInt())
            val coreY1 = min(h - padY - 1, (h * 0.82).roundToInt())

            val maskBytes = ByteArray(w * h)
            for (y in 0 until h) {
                for (x in 0 until w) {
                    val idx = y * w + x
                    maskBytes[idx] = when {
                        x < padX || x >= w - padX || y < padY || y >= h - padY -> Imgproc.GC_BGD.toByte()
                        x in coreX0 until coreX1 && y in coreY0 until coreY1 -> Imgproc.GC_PR_FGD.toByte()
                        else -> Imgproc.GC_PR_BGD.toByte()
                    }
                }
            }
            mask.put(0, 0, maskBytes)

            Imgproc.grabCut(rgb, mask, Rect(), bgModel, fgModel, 2, Imgproc.GC_INIT_WITH_MASK)

            mask.get(0, 0, maskBytes)
            val binBytes = ByteArray(w * h)
            var fgCount = 0
            for (i in maskBytes.indices) {
                val m = maskBytes[i].toInt() and 0xFF
                val isFg = m == Imgproc.GC_FGD || m == Imgproc.GC_PR_FGD
                if (isFg) {
                    binBytes[i] = 255.toByte()
                    fgCount++
                } else {
                    binBytes[i] = 0
                }
            }
            // Guard against degenerate empty mask
            if (fgCount < (w * h) / 60) {
                return null
            }

            softMask.create(h, w, CvType.CV_8UC1)
            softMask.put(0, 0, binBytes)
            val kernel = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, Size(5.0, 5.0))
            try {
                Imgproc.morphologyEx(softMask, softMask, Imgproc.MORPH_CLOSE, kernel)
            } finally {
                kernel.release()
            }
            Imgproc.GaussianBlur(softMask, softMask, Size(5.0, 5.0), 1.4)

            softMask.get(0, 0, binBytes)
            val pixels = IntArray(w * h)
            for (i in pixels.indices) {
                val a = binBytes[i].toInt() and 0xFF
                pixels[i] = Color.argb(a, a, a, a)
            }
            Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888)
        } catch (_: Throwable) {
            null
        } finally {
            try { rgba.release() } catch (_: Throwable) {}
            try { rgb.release() } catch (_: Throwable) {}
            try { mask.release() } catch (_: Throwable) {}
            try { bgModel.release() } catch (_: Throwable) {}
            try { fgModel.release() } catch (_: Throwable) {}
            try { softMask.release() } catch (_: Throwable) {}
            if (workBmp !== srcBmp && !workBmp.isRecycled) {
                try { workBmp.recycle() } catch (_: Throwable) {}
            }
        }
    }
}
