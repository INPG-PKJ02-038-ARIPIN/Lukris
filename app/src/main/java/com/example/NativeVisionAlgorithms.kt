package com.example

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Pure Kotlin numerical & computer-vision kernels for native hardware-decoded
 * video stabilization (9-zone RANSAC + rolling-shutter shear) and multi-point X
 * 3D scene tracking (Harris corners + coarse-to-fine multi-scale NCC/SAD matching).
 */
object NativeVisionAlgorithms {

    data class StabilizerMotion(
        val dx: Double,
        val dy: Double,
        val dRot: Double,
        val shearX: Double,
        val inlierCount: Int,
        val meshRows: DoubleArray = DoubleArray(8)
    )

    private data class ZoneVector(
        val zx: Double,
        val zy: Double,
        val dx: Double,
        val dy: Double
    )

    data class FeaturePoint(
        val x: Float,
        val y: Float,
        val score: Float = 0f,
        var colorHex: String = "#A3FF12"
    )

    data class TrackSample(
        val frame: Int,
        val x: Double,
        val y: Double,
        val z: Double,
        val scale: Double,
        val rotation: Double = 0.0,
        val rotX: Double = 0.0,
        val rotY: Double = 0.0,
        val score: Double,
        val coasting: Boolean
    )

    private data class TemplatePatch(
        val r: Int,
        val size: Int,
        val data: FloatArray,
        val mean: Float,
        val stdNorm: Float
    )

    private data class MatchResult(
        val x: Float,
        val y: Float,
        val score: Float,
        val relScale: Float
    )

    data class SceneTrackItem(
        val id: String,
        val label: String,
        val colorHex: String,
        val exitedEdge: Boolean,
        val points: List<TrackSample>
    )

    private fun clampD(v: Double, lo: Double, hi: Double): Double = max(lo, min(hi, v))
    private fun clampF(v: Float, lo: Float, hi: Float): Float = max(lo, min(hi, v))
    private fun clampI(v: Int, lo: Int, hi: Int): Int = max(lo, min(hi, v))

    private fun median(values: DoubleArray): Double {
        if (values.isEmpty()) return 0.0
        val s = values.sortedArray()
        val mid = s.size / 2
        return if (s.size % 2 == 1) s[mid] else (s[mid - 1] + s[mid]) * 0.5
    }

    /**
     * 3-level Gaussian-downsampled Luma Pyramid for Pyramidal Lucas-Kanade Optical Flow.
     */
    class LumaPyramid(
        val levels: Array<FloatArray>,
        val widths: IntArray,
        val heights: IntArray
    )

    fun buildLumaPyramid(baseGray: FloatArray, width: Int, height: Int, numLevels: Int = 3): LumaPyramid {
        val count = clampI(numLevels, 1, 4)
        val levels = Array(count) { FloatArray(0) }
        val widths = IntArray(count)
        val heights = IntArray(count)
        levels[0] = baseGray
        widths[0] = width
        heights[0] = height

        for (lv in 1 until count) {
            val pw = widths[lv - 1]
            val ph = heights[lv - 1]
            val src = levels[lv - 1]
            val nw = max(8, pw / 2)
            val nh = max(8, ph / 2)
            val dst = FloatArray(nw * nh)
            for (y in 0 until nh) {
                val sy0 = min(ph - 1, y * 2)
                val sy1 = min(ph - 1, y * 2 + 1)
                val r0 = sy0 * pw
                val r1 = sy1 * pw
                val outRow = y * nw
                for (x in 0 until nw) {
                    val sx0 = min(pw - 1, x * 2)
                    val sx1 = min(pw - 1, x * 2 + 1)
                    dst[outRow + x] = (src[r0 + sx0] + src[r0 + sx1] + src[r1 + sx0] + src[r1 + sx1]) * 0.25f
                }
            }
            levels[lv] = dst
            widths[lv] = nw
            heights[lv] = nh
        }
        return LumaPyramid(levels, widths, heights)
    }

    private fun bilinearSample(gray: FloatArray, w: Int, h: Int, x: Float, y: Float): Float {
        val cx = clampF(x, 0f, (w - 1).toFloat())
        val cy = clampF(y, 0f, (h - 1).toFloat())
        val x0 = cx.toInt().coerceIn(0, w - 1)
        val y0 = cy.toInt().coerceIn(0, h - 1)
        val x1 = min(w - 1, x0 + 1)
        val y1 = min(h - 1, y0 + 1)
        val fx = cx - x0
        val fy = cy - y0
        val v00 = gray[y0 * w + x0]
        val v10 = gray[y0 * w + x1]
        val v01 = gray[y1 * w + x0]
        val v11 = gray[y1 * w + x1]
        val top = v00 + (v10 - v00) * fx
        val bot = v01 + (v11 - v01) * fx
        return top + (bot - top) * fy
    }

    fun trackKltPyramidPoint(
        prevPyr: LumaPyramid,
        curPyr: LumaPyramid,
        px: Float,
        py: Float,
        initX: Float = px,
        initY: Float = py,
        halfWin: Int = 4,
        iterations: Int = 6
    ): Pair<Float, Float>? {
        val numLv = min(prevPyr.levels.size, curPyr.levels.size)
        var gx = initX
        var gy = initY
        val scaleTop = (1 shl (numLv - 1)).toFloat()
        gx /= scaleTop
        gy /= scaleTop

        for (lv in (numLv - 1) downTo 0) {
            val scale = (1 shl lv).toFloat()
            val pw = prevPyr.widths[lv]
            val ph = prevPyr.heights[lv]
            val prevL = prevPyr.levels[lv]
            val curL = curPyr.levels[lv]
            val ux = px / scale
            val uy = py / scale

            if (ux < 2f || ux > pw - 3f || uy < 2f || uy > ph - 3f) return null

            var gxx = 0.0
            var gxy = 0.0
            var gyy = 0.0
            for (dy in -halfWin..halfWin) {
                for (dx in -halfWin..halfWin) {
                    val sx = ux + dx
                    val sy = uy + dy
                    val ix = (bilinearSample(prevL, pw, ph, sx + 1f, sy) - bilinearSample(prevL, pw, ph, sx - 1f, sy)) * 0.5f
                    val iy = (bilinearSample(prevL, pw, ph, sx, sy + 1f) - bilinearSample(prevL, pw, ph, sx, sy - 1f)) * 0.5f
                    gxx += (ix * ix).toDouble()
                    gxy += (ix * iy).toDouble()
                    gyy += (iy * iy).toDouble()
                }
            }
            val det = gxx * gyy - gxy * gxy
            if (det < 1e-2) {
                if (lv > 0) {
                    gx *= 2f
                    gy *= 2f
                }
                continue
            }

            var vx = gx - ux
            var vy = gy - uy
            for (it in 0 until iterations) {
                var bx = 0.0
                var by = 0.0
                for (dy in -halfWin..halfWin) {
                    for (dx in -halfWin..halfWin) {
                        val sx = ux + dx
                        val sy = uy + dy
                        val tx = sx + vx
                        val ty = sy + vy
                        val iPrev = bilinearSample(prevL, pw, ph, sx, sy)
                        val iCur = bilinearSample(curL, pw, ph, tx, ty)
                        val diff = (iPrev - iCur).toDouble()
                        val ix = (bilinearSample(prevL, pw, ph, sx + 1f, sy) - bilinearSample(prevL, pw, ph, sx - 1f, sy)) * 0.5f
                        val iy = (bilinearSample(prevL, pw, ph, sx, sy + 1f) - bilinearSample(prevL, pw, ph, sx, sy - 1f)) * 0.5f
                        bx += diff * ix
                        by += diff * iy
                    }
                }
                val stepX = ((gyy * bx - gxy * by) / det).toFloat()
                val stepY = ((gxx * by - gxy * bx) / det).toFloat()
                vx += clampF(stepX, -3.5f, 3.5f)
                vy += clampF(stepY, -3.5f, 3.5f)
                if (abs(stepX) < 0.03f && abs(stepY) < 0.03f) break
            }

            gx = clampF(ux + vx, 1f, (pw - 2).toFloat())
            gy = clampF(uy + vy, 1f, (ph - 2).toFloat())
            if (lv > 0) {
                gx *= 2f
                gy *= 2f
            }
        }
        return gx to gy
    }

    private fun computeZoneSAD(
        prevGray: FloatArray,
        curGray: FloatArray,
        w: Int,
        h: Int,
        zx: Int,
        zy: Int,
        halfR: Int,
        dx: Int,
        dy: Int
    ): Double {
        var sum = 0.0
        var count = 0
        val x0 = max(1, zx - halfR)
        val x1 = min(w - 2, zx + halfR)
        val y0 = max(1, zy - halfR)
        val y1 = min(h - 2, zy + halfR)
        for (y in y0..y1) {
            val cy = clampI(y + dy, 0, h - 1)
            val pRow = y * w
            val cRow = cy * w
            for (x in x0..x1) {
                val cx = clampI(x + dx, 0, w - 1)
                sum += abs(prevGray[pRow + x] - curGray[cRow + cx])
                count++
            }
        }
        return if (count > 0) sum / count else 255.0
    }

    private fun measureZoneContrast(
        gray: FloatArray,
        w: Int,
        h: Int,
        zx: Int,
        zy: Int,
        halfR: Int
    ): Double {
        var sum = 0.0
        var sumSq = 0.0
        var n = 0
        val x0 = max(0, zx - halfR)
        val x1 = min(w - 1, zx + halfR)
        val y0 = max(0, zy - halfR)
        val y1 = min(h - 1, zy + halfR)
        var y = y0
        while (y <= y1) {
            val row = y * w
            var x = x0
            while (x <= x1) {
                val v = gray[row + x].toDouble()
                sum += v
                sumSq += v * v
                n++
                x += 2
            }
            y += 2
        }
        if (n == 0) return 0.0
        val mean = sum / n
        return sqrt(max(0.0, sumSq / n - mean * mean))
    }

    fun estimateInterFrameMotion(
        prevGray: FloatArray,
        curGray: FloatArray,
        width: Int,
        height: Int,
        searchRadius: Int = 16
    ): StabilizerMotion {
        val halfR = max(5, (min(width, height) * 0.078).roundToInt())
        val ratios = doubleArrayOf(0.22, 0.50, 0.78)
        val zoneResults = ArrayList<ZoneVector>(9)

        for (ry in ratios) {
            for (rx in ratios) {
                val zx = (rx * width).roundToInt()
                val zy = (ry * height).roundToInt()
                if (measureZoneContrast(prevGray, width, height, zx, zy, halfR) < 3.8) continue

                var bestDx = 0
                var bestDy = 0
                var bestSad = Double.POSITIVE_INFINITY
                var dy = -searchRadius
                while (dy <= searchRadius) {
                    var dx = -searchRadius
                    while (dx <= searchRadius) {
                        val sad = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, dx, dy)
                        if (sad < bestSad) {
                            bestSad = sad
                            bestDx = dx
                            bestDy = dy
                        }
                        dx += 2
                    }
                    dy += 2
                }

                var fineDx = bestDx
                var fineDy = bestDy
                var fineSad = bestSad
                for (fdy in (bestDy - 2)..(bestDy + 2)) {
                    for (fdx in (bestDx - 2)..(bestDx + 2)) {
                        val sad = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fdx, fdy)
                        if (sad < fineSad) {
                            fineSad = sad
                            fineDx = fdx
                            fineDy = fdy
                        }
                    }
                }

                val sL = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fineDx - 1, fineDy)
                val sR = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fineDx + 1, fineDy)
                val sU = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fineDx, fineDy - 1)
                val sD = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fineDx, fineDy + 1)
                val denomX = 2.0 * (sL - 2.0 * fineSad + sR)
                val denomY = 2.0 * (sU - 2.0 * fineSad + sD)
                val subX = if (denomX > 1e-3) clampD((sL - sR) / denomX, -0.5, 0.5) else 0.0
                val subY = if (denomY > 1e-3) clampD((sU - sD) / denomY, -0.5, 0.5) else 0.0

                zoneResults.add(
                    ZoneVector(
                        zx = zx - width * 0.5,
                        zy = zy - height * 0.5,
                        dx = fineDx + subX,
                        dy = fineDy + subY
                    )
                )
            }
        }

        if (zoneResults.isEmpty()) return StabilizerMotion(0.0, 0.0, 0.0, 0.0, 0)
        if (zoneResults.size < 3) {
            return StabilizerMotion(
                dx = median(DoubleArray(zoneResults.size) { zoneResults[it].dx }),
                dy = median(DoubleArray(zoneResults.size) { zoneResults[it].dy }),
                dRot = 0.0,
                shearX = 0.0,
                inlierCount = zoneResults.size
            )
        }

        val inlierThresh = clampD(min(width, height) * 0.025, 2.0, 3.5)
        var bestInliers = emptyList<ZoneVector>()
        var bestScore = -1.0

        for (i in 0 until zoneResults.size) {
            for (j in (i + 1) until zoneResults.size) {
                val a = zoneResults[i]
                val b = zoneResults[j]
                val dZx = b.zx - a.zx
                val dZy = b.zy - a.zy
                val distSq = dZx * dZx + dZy * dZy
                val rotEst = if (distSq >= 16.0) {
                    clampD((dZx * (b.dy - a.dy) - dZy * (b.dx - a.dx)) / distSq, -0.06, 0.06)
                } else 0.0
                val hypDx = ((a.dx + a.zy * rotEst) + (b.dx + b.zy * rotEst)) * 0.5
                val hypDy = ((a.dy - a.zx * rotEst) + (b.dy - b.zx * rotEst)) * 0.5

                val inliers = ArrayList<ZoneVector>(zoneResults.size)
                var errSum = 0.0
                for (r in zoneResults) {
                    val predDx = hypDx - r.zy * rotEst
                    val predDy = hypDy + r.zx * rotEst
                    val err = hypot(r.dx - predDx, r.dy - predDy)
                    if (err <= inlierThresh) {
                        inliers.add(r)
                        errSum += err
                    }
                }
                val score = inliers.size * 10.0 - errSum
                if (score > bestScore) {
                    bestScore = score
                    bestInliers = inliers
                }
            }
        }

        val consensus = if (bestInliers.size >= 2) bestInliers else zoneResults
        val dxMed = median(DoubleArray(consensus.size) { consensus[it].dx })
        val dyMed = median(DoubleArray(consensus.size) { consensus[it].dy })

        var num = 0.0
        var den = 0.0
        for (r in consensus) {
            val r2 = r.zx * r.zx + r.zy * r.zy
            if (r2 < 25.0) continue
            val rx = r.dx - dxMed
            val ry = r.dy - dyMed
            if (hypot(rx, ry) > inlierThresh * 1.8) continue
            num += r.zx * ry - r.zy * rx
            den += r2
        }
        val dRot = if (den > 100.0 && consensus.size >= 3) clampD(num / den, -0.06, 0.06) else 0.0

        var sumDx = 0.0
        var sumDy = 0.0
        for (r in consensus) {
            sumDx += r.dx + r.zy * dRot
            sumDy += r.dy - r.zx * dRot
        }
        val dx = sumDx / consensus.size
        val dy = sumDy / consensus.size

        var shearNum = 0.0
        var shearDen = 0.0
        val safeH = max(1, height).toDouble()
        val safeW = max(1, width).toDouble()
        for (r in consensus) {
            val yn = r.zy / safeH
            if (abs(yn) < 0.12) continue
            val expectedDx = dx - r.zy * dRot
            val residDxNorm = (r.dx - expectedDx) / safeW
            shearNum += yn * residDxNorm
            shearDen += yn * yn
        }
        val shearX = if (shearDen > 0.02 && consensus.size >= 4) {
            clampD(shearNum / shearDen, -0.04, 0.04)
        } else 0.0

        // Compute 8-band vertical rolling-shutter residual X offsets smoothed cleanly across rows
        val bandNorms = doubleArrayOf(-0.4375, -0.3125, -0.1875, -0.0625, 0.0625, 0.1875, 0.3125, 0.4375)
        val meshRows = DoubleArray(8)
        for (bi in 0 until 8) {
            val ynBand = bandNorms[bi]
            var wSum = 0.0
            var offSum = 0.0
            for (r in consensus) {
                val rYn = r.zy / safeH
                val distY = abs(rYn - ynBand)
                val weight = kotlin.math.exp(-(distY * distY) / 0.065)
                val expectedDx = dx - r.zy * dRot
                val residNorm = (r.dx - expectedDx) / safeW
                offSum += residNorm * weight
                wSum += weight
            }
            val linearPred = ynBand * shearX
            val localBand = if (wSum > 0.05) offSum / wSum else linearPred
            meshRows[bi] = clampD(localBand * 0.65 + linearPred * 0.35, -0.045, 0.045)
        }

        return StabilizerMotion(dx, dy, dRot, shearX, consensus.size, meshRows)
    }

    fun detectSceneFeatures(
        gray: FloatArray,
        width: Int,
        height: Int,
        existingPts: List<FeaturePoint> = emptyList(),
        maxPoints: Int = 12,
        cols: Int = 5,
        rows: Int = 4,
        minDist: Float = max(10f, min(width, height) * 0.11f),
        minCornerScore: Float = 70f,
        scratchGxx: FloatArray? = null,
        scratchGxy: FloatArray? = null,
        scratchGyy: FloatArray? = null
    ): List<FeaturePoint> {
        if (width < 24 || height < 24 || gray.size < width * height) return emptyList()
        val n = width * height
        val gxx = if (scratchGxx != null && scratchGxx.size >= n) scratchGxx else FloatArray(n)
        val gxy = if (scratchGxy != null && scratchGxy.size >= n) scratchGxy else FloatArray(n)
        val gyy = if (scratchGyy != null && scratchGyy.size >= n) scratchGyy else FloatArray(n)

        for (y in 1 until (height - 1)) {
            val rowOff = y * width
            for (x in 1 until (width - 1)) {
                val idx = rowOff + x
                val gx = (gray[idx + 1] - gray[idx - 1]) * 0.5f
                val gy = (gray[idx + width] - gray[idx - width]) * 0.5f
                gxx[idx] = gx * gx
                gxy[idx] = gx * gy
                gyy[idx] = gy * gy
            }
        }

        val margin = max(8, (min(width, height) * 0.07f).roundToInt())
        val xMin = margin
        val xMax = max(xMin + 2, width - margin - 1)
        val yMin = margin
        val yMax = max(yMin + 2, height - margin - 1)
        val cellW = max(1f, (xMax - xMin).toFloat() / cols)
        val cellH = max(1f, (yMax - yMin).toFloat() / rows)

        val cellBest = arrayOfNulls<FeaturePoint>(cols * rows)
        val allCands = ArrayList<FeaturePoint>(256)

        var y = yMin
        while (y <= yMax) {
            val cy = min(rows - 1, ((y - yMin) / cellH).toInt())
            var x = xMin
            while (x <= xMax) {
                var sxx = 0f
                var sxy = 0f
                var syy = 0f
                for (dy in -1..1) {
                    val ro = (y + dy) * width + (x - 1)
                    sxx += gxx[ro] + gxx[ro + 1] + gxx[ro + 2]
                    sxy += gxy[ro] + gxy[ro + 1] + gxy[ro + 2]
                    syy += gyy[ro] + gyy[ro + 1] + gyy[ro + 2]
                }
                val trace = sxx + syy
                val det = sxx * syy - sxy * sxy
                val harris = det - 0.04f * trace * trace
                if (harris >= minCornerScore) {
                    val cx = min(cols - 1, ((x - xMin) / cellW).toInt())
                    val cIdx = cy * cols + cx
                    val cand = FeaturePoint(x.toFloat(), y.toFloat(), harris)
                    allCands.add(cand)
                    val cur = cellBest[cIdx]
                    if (cur == null || harris > cur.score) {
                        cellBest[cIdx] = cand
                    }
                }
                x += 2
            }
            y += 2
        }

        val picked = ArrayList<FeaturePoint>(maxPoints)
        val minDistSq = minDist * minDist
        fun tooClose(px: Float, py: Float, threshSq: Float): Boolean {
            for (ep in existingPts) {
                val dx = px - ep.x
                val dy = py - ep.y
                if (dx * dx + dy * dy < threshSq) return true
            }
            for (pp in picked) {
                val dx = px - pp.x
                val dy = py - pp.y
                if (dx * dx + dy * dy < threshSq) return true
            }
            return false
        }

        val sortedCellBest = cellBest.filterNotNull().sortedByDescending { it.score }
        for (c in sortedCellBest) {
            if (picked.size >= maxPoints) break
            if (!tooClose(c.x, c.y, minDistSq)) picked.add(c)
        }

        if (picked.size < maxPoints && allCands.isNotEmpty()) {
            allCands.sortByDescending { it.score }
            for (c in allCands) {
                if (picked.size >= maxPoints) break
                if (!tooClose(c.x, c.y, minDistSq)) picked.add(c)
            }
        }

        if (picked.size + existingPts.size < 4 && allCands.isNotEmpty()) {
            val relaxedSq = (minDist * 0.55f) * (minDist * 0.55f)
            for (c in allCands) {
                if (picked.size >= maxPoints) break
                if (!tooClose(c.x, c.y, relaxedSq)) picked.add(c)
            }
        }

        return picked
    }

    private fun extractTemplatePatch(
        gray: FloatArray,
        w: Int,
        h: Int,
        cx: Float,
        cy: Float,
        radius: Int
    ): TemplatePatch {
        val size = radius * 2 + 1
        val data = FloatArray(size * size)
        var sum = 0f
        val x0 = cx.roundToInt() - radius
        val y0 = cy.roundToInt() - radius
        var idx = 0
        for (dy in 0 until size) {
            val py = clampI(y0 + dy, 0, h - 1)
            val rowOff = py * w
            for (dx in 0 until size) {
                val px = clampI(x0 + dx, 0, w - 1)
                val v = gray[rowOff + px]
                data[idx++] = v
                sum += v
            }
        }
        val mean = sum / data.size
        var sumSq = 0f
        for (v in data) {
            val d = v - mean
            sumSq += d * d
        }
        val stdNorm = max(1f, sqrt(sumSq))
        return TemplatePatch(radius, size, data, mean, stdNorm)
    }

    private fun evaluatePatchScore(
        tpl: TemplatePatch,
        gray: FloatArray,
        w: Int,
        h: Int,
        cx: Float,
        cy: Float,
        scale: Float = 1.0f
    ): Float {
        val size = tpl.size
        val r = tpl.r
        var sumP = 0f
        var sumPP = 0f
        var sumTP = 0f
        var sad = 0f
        val count = tpl.data.size

        if (abs(scale - 1.0f) < 0.005f) {
            val x0 = cx.roundToInt() - r
            val y0 = cy.roundToInt() - r
            var k = 0
            for (dy in 0 until size) {
                val py = clampI(y0 + dy, 0, h - 1)
                val rowOff = py * w
                for (dx in 0 until size) {
                    val px = clampI(x0 + dx, 0, w - 1)
                    val p = gray[rowOff + px]
                    val t = tpl.data[k++]
                    sumP += p
                    sumPP += p * p
                    sumTP += t * p
                    sad += abs(t - p)
                }
            }
        } else {
            var k = 0
            for (dy in -r..r) {
                val sy = clampI((cy + dy * scale).roundToInt(), 0, h - 1)
                val rowOff = sy * w
                for (dx in -r..r) {
                    val sx = clampI((cx + dx * scale).roundToInt(), 0, w - 1)
                    val p = gray[rowOff + sx]
                    val t = tpl.data[k++]
                    sumP += p
                    sumPP += p * p
                    sumTP += t * p
                    sad += abs(t - p)
                }
            }
        }

        val meanP = sumP / count
        val varP = max(1f, sumPP - count * meanP * meanP)
        val cov = sumTP - count * tpl.mean * meanP
        val ncc = cov / (tpl.stdNorm * sqrt(varP))
        val sadScore = max(0f, 1f - (sad / count) / 96f)
        return ncc * 0.72f + sadScore * 0.28f
    }

    private fun matchTemplateCoarseToFine(
        tpl: TemplatePatch,
        gray: FloatArray,
        w: Int,
        h: Int,
        predX: Float,
        predY: Float,
        searchRadius: Int
    ): MatchResult {
        val margin = max(2, tpl.r / 2)
        val xMin = clampI((predX - searchRadius).roundToInt(), margin, w - margin - 1)
        val xMax = clampI((predX + searchRadius).roundToInt(), margin, w - margin - 1)
        val yMin = clampI((predY - searchRadius).roundToInt(), margin, h - margin - 1)
        val yMax = clampI((predY + searchRadius).roundToInt(), margin, h - margin - 1)

        var bestX = clampF(predX, margin.toFloat(), (w - margin - 1).toFloat())
        var bestY = clampF(predY, margin.toFloat(), (h - margin - 1).toFloat())
        var bestScore = -2f

        var y = yMin
        while (y <= yMax) {
            var x = xMin
            while (x <= xMax) {
                val distPen = hypot((x - predX).toDouble(), (y - predY).toDouble()).toFloat() * 0.002f
                val sc = evaluatePatchScore(tpl, gray, w, h, x.toFloat(), y.toFloat(), 1.0f) - distPen
                if (sc > bestScore) {
                    bestScore = sc
                    bestX = x.toFloat()
                    bestY = y.toFloat()
                }
                x += 2
            }
            y += 2
        }

        val fxMin = clampI(bestX.roundToInt() - 2, margin, w - margin - 1)
        val fxMax = clampI(bestX.roundToInt() + 2, margin, w - margin - 1)
        val fyMin = clampI(bestY.roundToInt() - 2, margin, h - margin - 1)
        val fyMax = clampI(bestY.roundToInt() + 2, margin, h - margin - 1)
        var rawBest = bestScore
        for (fy in fyMin..fyMax) {
            for (fx in fxMin..fxMax) {
                val sc = evaluatePatchScore(tpl, gray, w, h, fx.toFloat(), fy.toFloat(), 1.0f)
                if (sc > rawBest) {
                    rawBest = sc
                    bestX = fx.toFloat()
                    bestY = fy.toFloat()
                }
            }
        }

        var relScale = 1.0f
        var scaleBest = rawBest
        for (s in floatArrayOf(0.95f, 1.05f)) {
            val sc = evaluatePatchScore(tpl, gray, w, h, bestX, bestY, s)
            if (sc > scaleBest + 0.012f) {
                scaleBest = sc
                relScale = s
            }
        }

        val sL = evaluatePatchScore(tpl, gray, w, h, max(1f, bestX - 1f), bestY, relScale)
        val sR = evaluatePatchScore(tpl, gray, w, h, min((w - 2).toFloat(), bestX + 1f), bestY, relScale)
        val sU = evaluatePatchScore(tpl, gray, w, h, bestX, max(1f, bestY - 1f), relScale)
        val sD = evaluatePatchScore(tpl, gray, w, h, bestX, min((h - 2).toFloat(), bestY + 1f), relScale)
        val denomX = 2f * (sL - 2f * scaleBest + sR)
        val denomY = 2f * (sU - 2f * scaleBest + sD)
        val subX = if (abs(denomX) > 1e-4f && denomX < 0f) clampF((sL - sR) / denomX, -0.5f, 0.5f) else 0f
        val subY = if (abs(denomY) > 1e-4f && denomY < 0f) clampF((sU - sD) / denomY, -0.5f, 0.5f) else 0f

        return MatchResult(
            x = clampF(bestX + subX, 1f, (w - 2).toFloat()),
            y = clampF(bestY + subY, 1f, (h - 2).toFloat()),
            score = clampF(scaleBest, 0f, 1f),
            relScale = relScale
        )
    }

    /**
     * Stateful streaming scene tracker corresponding 1:1 to JS `trackSceneSequence`.
     */
    class SceneTrackRunner(
        private val aw: Int,
        private val ah: Int,
        private val projWidth: Float,
        private val projHeight: Float,
        private val analysisScale: Float,
        private val targetPerFrame: Int = 12,
        private val maxTotalTracks: Int = 48,
        private val minTrackFrames: Int = 3,
        private val patchR: Int = 8,
        private val searchR: Int = 22,
        private val minConfidence: Float = 0.48f,
        private val projScaleX: Double = (1.0 / analysisScale),
        private val projOffsetX: Double = (-projWidth * 0.5),
        private val projScaleY: Double = (1.0 / analysisScale),
        private val projOffsetY: Double = (-projHeight * 0.5)
    ) {
        private data class ActiveTrack(
            val id: String,
            val label: String,
            val anchorTpl: TemplatePatch,
            var tpl: TemplatePatch,
            var curAx: Float,
            var curAy: Float,
            var vx: Float = 0f,
            var vy: Float = 0f,
            var curScale: Double = 1.0,
            var prevStepScale: Double = 1.0,
            val colorHex: String,
            var coastStreak: Int = 0,
            var refreshCounter: Int = 0,
            var exitedEdge: Boolean = false,
            val points: ArrayList<TrackSample> = ArrayList()
        )

        private val camDist: Double
        private val gxx = FloatArray(aw * ah)
        private val gxy = FloatArray(aw * ah)
        private val gyy = FloatArray(aw * ah)
        private val activeTracks = ArrayList<ActiveTrack>()
        private val finishedTracks = ArrayList<ActiveTrack>()
        private var nextSeqId = 1
        private var totalSpawned = 0
        private var prevFrameNum = -1
        private var prevPyramid: LumaPyramid? = null

        init {
            val fovRad = Math.toRadians(45.0)
            camDist = (projHeight * 0.5) / kotlin.math.tan(fovRad * 0.5)
        }

        private fun toProjX(ax: Float): Double = ax * projScaleX + projOffsetX
        private fun toProjY(ay: Float): Double = ay * projScaleY + projOffsetY

        private fun round1(v: Double): Double = (v * 10.0).roundToInt() / 10.0
        private fun round2(v: Double): Double = (v * 100.0).roundToInt() / 100.0
        private fun round3(v: Double): Double = (v * 1000.0).roundToInt() / 1000.0

        private fun spawnTracks(
            frameNum: Int,
            gray: FloatArray,
            budget: Int,
            colorResolver: ((Float, Float) -> String)?
        ) {
            if (budget <= 0 || totalSpawned >= maxTotalTracks) return
            val existing = activeTracks.map { FeaturePoint(it.curAx, it.curAy) }
            var detected = detectSceneFeatures(
                gray = gray,
                width = aw,
                height = ah,
                existingPts = existing,
                maxPoints = min(budget, maxTotalTracks - totalSpawned),
                minDist = max(12f, min(aw, ah) * 0.115f),
                minCornerScore = 70f,
                scratchGxx = gxx,
                scratchGxy = gxy,
                scratchGyy = gyy
            )
            if (detected.isEmpty() && activeTracks.size < 4) {
                detected = detectSceneFeatures(
                    gray = gray,
                    width = aw,
                    height = ah,
                    existingPts = existing,
                    maxPoints = min(budget, maxTotalTracks - totalSpawned),
                    minDist = max(10f, min(aw, ah) * 0.09f),
                    minCornerScore = 22f,
                    scratchGxx = gxx,
                    scratchGxy = gxy,
                    scratchGyy = gyy
                )
            }
            for (feat in detected) {
                val tpl = extractTemplatePatch(gray, aw, ah, feat.x, feat.y, patchR)
                if (tpl.stdNorm < 3.5f) continue
                val id = "trk_x_${nextSeqId++}"
                totalSpawned++
                val hex = colorResolver?.invoke(feat.x, feat.y) ?: feat.colorHex
                val trk = ActiveTrack(
                    id = id,
                    label = "X$totalSpawned",
                    anchorTpl = tpl,
                    tpl = tpl,
                    curAx = feat.x,
                    curAy = feat.y,
                    colorHex = hex
                )
                trk.points.add(
                    TrackSample(
                        frame = frameNum,
                        x = round1(toProjX(feat.x)),
                        y = round1(toProjY(feat.y)),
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
            val curPyramid = buildLumaPyramid(gray, aw, ah, 3)
            if (sampleIdx == 0 || prevFrameNum < 0 || prevPyramid == null) {
                spawnTracks(frameNum, gray, targetPerFrame, colorResolver)
            } else {
                val prevPyr = prevPyramid!!
                val frameDelta = max(1, frameNum - prevFrameNum)
                val keep = ArrayList<ActiveTrack>(activeTracks.size)

                for (trk in activeTracks) {
                    val radialBoost = if (trk.prevStepScale > 1.004) 1.08f else 1.0f
                    var predX = clampF(trk.curAx + trk.vx * frameDelta * radialBoost, 2f, (aw - 3).toFloat())
                    var predY = clampF(trk.curAy + trk.vy * frameDelta * radialBoost, 2f, (ah - 3).toFloat())

                    // 3-Level Pyramidal KLT optical flow prediction + forward-backward check to maintain lock during rapid motion
                    val kltGuess = trackKltPyramidPoint(prevPyr, curPyramid, trk.curAx, trk.curAy, predX, predY, halfWin = 3, iterations = 5)
                    if (kltGuess != null) {
                        val kx = kltGuess.first
                        val ky = kltGuess.second
                        if (hypot((kx - predX).toDouble(), (ky - predY).toDouble()) < aw * 0.22) {
                            val backGuess = trackKltPyramidPoint(curPyramid, prevPyr, kx, ky, trk.curAx, trk.curAy, halfWin = 3, iterations = 4)
                            val fbErr = if (backGuess != null) {
                                hypot((backGuess.first - trk.curAx).toDouble(), (backGuess.second - trk.curAy).toDouble())
                            } else 999.0
                            if (fbErr <= 2.4) {
                                predX = clampF(kx, 2f, (aw - 3).toFloat())
                                predY = clampF(ky, 2f, (ah - 3).toFloat())
                            }
                        }
                    }

                    val effSearchR = clampI(
                        (searchR + hypot(trk.vx.toDouble(), trk.vy.toDouble()) * frameDelta * 1.35 + trk.coastStreak * 2).roundToInt(),
                        searchR,
                        max(searchR, (aw * 0.32f).roundToInt())
                    )

                    val match = matchTemplateCoarseToFine(trk.tpl, gray, aw, ah, predX, predY, effSearchR)
                    val edgeMargin = 4f
                    val hitEdge = match.x <= edgeMargin || match.x >= aw - edgeMargin ||
                        match.y <= edgeMargin || match.y >= ah - edgeMargin
                    val nearEdge = predX <= aw * 0.06f || predX >= aw * 0.94f ||
                        predY <= ah * 0.06f || predY >= ah * 0.94f

                    if (match.score < minConfidence) {
                        if (!nearEdge && trk.coastStreak < 2) {
                            trk.coastStreak++
                            trk.curAx = predX
                            trk.curAy = predY
                            trk.curScale = clampD(trk.curScale * trk.prevStepScale.pow(frameDelta), 0.35, 4.5)
                            val depthZ = camDist * (1.0 - 1.0 / trk.curScale)
                            trk.points.add(
                                TrackSample(
                                    frame = frameNum,
                                    x = round1(toProjX(trk.curAx)),
                                    y = round1(toProjY(trk.curAy)),
                                    z = round1(depthZ),
                                    scale = round3(trk.curScale),
                                    score = round2(max(0.0, match.score.toDouble())),
                                    coasting = true
                                )
                            )
                            keep.add(trk)
                        } else {
                            trk.exitedEdge = hitEdge || nearEdge
                            finishedTracks.add(trk)
                        }
                        continue
                    }

                    trk.coastStreak = 0
                    val stepVx = (match.x - trk.curAx) / frameDelta
                    val stepVy = (match.y - trk.curAy) / frameDelta
                    trk.vx = trk.vx * 0.35f + stepVx * 0.65f
                    trk.vy = trk.vy * 0.35f + stepVy * 0.65f
                    trk.curAx = match.x
                    trk.curAy = match.y

                    val rawStepScale = clampD(match.relScale.toDouble(), 0.92, 1.12)
                    val perFrameScale = rawStepScale.pow(1.0 / frameDelta)
                    trk.prevStepScale = trk.prevStepScale * 0.3 + perFrameScale * 0.7
                    trk.curScale = clampD(trk.curScale * rawStepScale, 0.35, 4.5)
                    val depthZ = camDist * (1.0 - 1.0 / trk.curScale)

                    trk.refreshCounter++
                    if (match.score >= 0.80f && trk.refreshCounter >= 2) {
                        val anchorScore = evaluatePatchScore(
                            trk.anchorTpl,
                            gray,
                            aw,
                            ah,
                            trk.curAx,
                            trk.curAy,
                            clampD(trk.curScale, 0.7, 1.45).toFloat()
                        )
                        if (anchorScore >= 0.48f) {
                            val ref = extractTemplatePatch(gray, aw, ah, trk.curAx, trk.curAy, patchR)
                            if (ref.stdNorm >= 4f) {
                                trk.tpl = ref
                                trk.refreshCounter = 0
                            }
                        }
                    }

                    trk.points.add(
                        TrackSample(
                            frame = frameNum,
                            x = round1(toProjX(trk.curAx)),
                            y = round1(toProjY(trk.curAy)),
                            z = round1(depthZ),
                            scale = round3(trk.curScale),
                            score = round2(match.score.toDouble()),
                            coasting = false
                        )
                    )

                    if (hitEdge) {
                        trk.exitedEdge = true
                        finishedTracks.add(trk)
                    } else {
                        keep.add(trk)
                    }
                }

                activeTracks.clear()
                activeTracks.addAll(keep)
                if (activeTracks.size < targetPerFrame && sampleIdx < totalSamples - 1) {
                    spawnTracks(frameNum, gray, targetPerFrame - activeTracks.size, colorResolver)
                }
            }

            prevFrameNum = frameNum
            prevPyramid = LumaPyramid(
                levels = Array(curPyramid.levels.size) { lv -> if (lv == 0) curPyramid.levels[0].copyOf() else curPyramid.levels[lv] },
                widths = curPyramid.widths,
                heights = curPyramid.heights
            )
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

        fun buildFinalTracks(totalSamples: Int): List<SceneTrackItem> {
            val allRaw = ArrayList<ActiveTrack>(finishedTracks.size + activeTracks.size)
            allRaw.addAll(finishedTracks)
            allRaw.addAll(activeTracks)
            val minSampleCount = min(minTrackFrames, max(2, totalSamples))
            var kept = allRaw.filter { it.points.size >= minSampleCount }
            if (kept.isEmpty() && allRaw.isNotEmpty()) {
                kept = allRaw.sortedByDescending { it.points.size }.take(8)
            }
            return kept.mapIndexed { idx, t ->
                SceneTrackItem(
                    id = t.id,
                    label = "X${idx + 1}",
                    colorHex = t.colorHex,
                    exitedEdge = t.exitedEdge,
                    points = t.points
                )
            }
        }
    }

    /**
     * Stateful 2D/3D point tracker corresponding to JS TrackerEngine.trackFrameSequence.
     */
    fun trackPointOverFrames(
        frames: IntArray,
        grays: Array<FloatArray>,
        anchorIdx: Int,
        aw: Int,
        ah: Int,
        projWidth: Float,
        projHeight: Float,
        projScaleX: Double,
        projOffsetX: Double,
        projScaleY: Double,
        projOffsetY: Double,
        targetX: Double,
        targetY: Double,
        patchR: Int,
        searchR: Int,
        direction: String,
        trackScale: Boolean,
        trackTilt3D: Boolean,
        minConfidence: Float,
        maxCoastFrames: Int,
        onStepProgress: ((pct: Int, sample: TrackSample, count: Int) -> Unit)? = null
    ): List<TrackSample> {
        if (frames.isEmpty() || grays.isEmpty() || anchorIdx !in frames.indices) return emptyList()
        val fovRad = Math.toRadians(45.0)
        val camDist = (projHeight * 0.5) / kotlin.math.tan(fovRad * 0.5)
        fun toAx(px: Double): Float = ((px - projOffsetX) / (if (abs(projScaleX) > 1e-6) projScaleX else 1.0)).toFloat()
        fun toAy(py: Double): Float = ((py - projOffsetY) / (if (abs(projScaleY) > 1e-6) projScaleY else 1.0)).toFloat()
        fun toPx(ax: Float): Double = ax * projScaleX + projOffsetX
        fun toPy(ay: Float): Double = ay * projScaleY + projOffsetY
        fun r1(v: Double): Double = (v * 10.0).roundToInt() / 10.0
        fun r2(v: Double): Double = (v * 100.0).roundToInt() / 100.0
        fun r3(v: Double): Double = (v * 1000.0).roundToInt() / 1000.0

        val ax0 = clampF(toAx(targetX), 2f, (aw - 3).toFloat())
        val ay0 = clampF(toAy(targetY), 2f, (ah - 3).toFloat())
        val pR = clampI(patchR, 4, 24)
        val sR = clampI(searchR, 8, 64)
        val anchorGray = grays[anchorIdx]
        val anchorTpl = extractTemplatePatch(anchorGray, aw, ah, ax0, ay0, pR)
        val anchorFrame = frames[anchorIdx]

        val pointMap = HashMap<Int, TrackSample>(frames.size)
        pointMap[anchorFrame] = TrackSample(
            frame = anchorFrame,
            x = r1(targetX),
            y = r1(targetY),
            z = 0.0,
            scale = 1.0,
            score = 1.0,
            coasting = false
        )

        val totalSteps = when (direction) {
            "forward" -> max(1, (frames.size - 1) - anchorIdx)
            "backward" -> max(1, anchorIdx)
            else -> max(1, frames.size - 1)
        }
        var completed = 0

        val satOffset = max(8, (pR * 0.8f).roundToInt())
        val satPatchR = max(5, (pR * 0.65f).roundToInt())
        val anchorSatR = if (trackTilt3D && ax0 + satOffset < aw - 4) extractTemplatePatch(anchorGray, aw, ah, ax0 + satOffset, ay0, satPatchR) else null
        val anchorSatB = if (trackTilt3D && ay0 + satOffset < ah - 4) extractTemplatePatch(anchorGray, aw, ah, ax0, ay0 + satOffset, satPatchR) else null

        fun runSweep(stepDir: Int) {
            var curTpl = anchorTpl
            var curSatR = anchorSatR?.takeIf { it.stdNorm >= 4f }
            var curSatB = anchorSatB?.takeIf { it.stdNorm >= 4f }
            var satVecRx = satOffset.toFloat()
            var satVecRy = 0f
            var satVecBx = 0f
            var satVecBy = satOffset.toFloat()
            var curRot = 0.0
            var curRotX = 0.0
            var curRotY = 0.0

            var curAx = ax0
            var curAy = ay0
            var curScale = 1.0
            var prevStepScale = 1.0
            var vx = 0f
            var vy = 0f
            var coastStreak = 0
            var framesSinceRefresh = 0
            var prevGray: FloatArray? = anchorGray
            var prevPyr: LumaPyramid? = buildLumaPyramid(anchorGray, aw, ah, 3)

            var idx = anchorIdx + stepDir
            while (idx in frames.indices) {
                val f = frames[idx]
                val gray = grays[idx]
                val curPyr = buildLumaPyramid(gray, aw, ah, 3)

                val radialBoost = if (prevStepScale > 1.004) 1.08f else 1.0f
                var predAx = clampF(curAx + vx * radialBoost, 2f, (aw - 3).toFloat())
                var predAy = clampF(curAy + vy * radialBoost, 2f, (ah - 3).toFloat())

                if (prevPyr != null) {
                    val klt = trackKltPyramidPoint(prevPyr, curPyr, curAx, curAy, predAx, predAy, halfWin = 3, iterations = 5)
                    if (klt != null && hypot((klt.first - predAx).toDouble(), (klt.second - predAy).toDouble()) < aw * 0.24) {
                        val back = trackKltPyramidPoint(curPyr, prevPyr, klt.first, klt.second, curAx, curAy, halfWin = 3, iterations = 4)
                        val fbErr = if (back != null) hypot((back.first - curAx).toDouble(), (back.second - curAy).toDouble()) else 999.0
                        if (fbErr <= 2.4) {
                            predAx = clampF(klt.first, 2f, (aw - 3).toFloat())
                            predAy = clampF(klt.second, 2f, (ah - 3).toFloat())
                        }
                    }
                }

                val effSearchR = clampI(
                    (sR + hypot(vx.toDouble(), vy.toDouble()) * (1.45 + coastStreak * 0.28) + coastStreak * 2).roundToInt(),
                    sR,
                    max(sR, (aw * 0.34f).roundToInt())
                )
                val match = matchTemplateCoarseToFine(curTpl, gray, aw, ah, predAx, predAy, effSearchR)
                val edgeMargin = 4f
                val hitEdge = match.x <= edgeMargin || match.x >= aw - edgeMargin ||
                    match.y <= edgeMargin || match.y >= ah - edgeMargin
                val nearEdge = predAx <= aw * 0.08f || predAx >= aw * 0.92f ||
                    predAy <= ah * 0.08f || predAy >= ah * 0.92f

                var fwdBackFailed = false
                val jumpDist = hypot((match.x - predAx).toDouble(), (match.y - predAy).toDouble())
                if (prevGray != null && match.score >= minConfidence && (match.score < 0.74f || jumpDist > max(9f, pR * 0.6f))) {
                    val backR = max(4, (pR * 0.75f).roundToInt())
                    val cp = extractTemplatePatch(gray, aw, ah, match.x, match.y, backR)
                    if (cp.stdNorm >= 4f) {
                        val bm = matchTemplateCoarseToFine(cp, prevGray!!, aw, ah, curAx, curAy, min(20, effSearchR))
                        if (hypot((bm.x - curAx).toDouble(), (bm.y - curAy).toDouble()) > max(6f, pR * 0.45f) && match.score < 0.80f) {
                            fwdBackFailed = true
                        }
                    }
                }

                if (fwdBackFailed || match.score < minConfidence) {
                    val canCoast = !nearEdge && coastStreak < maxCoastFrames
                    if (canCoast) {
                        coastStreak++
                        curAx = predAx
                        curAy = predAy
                        curScale = clampD(curScale * prevStepScale, 0.35, 4.5)
                        val depthZ = camDist * (1.0 - 1.0 / curScale)
                        val coastPt = TrackSample(
                            frame = f,
                            x = r1(toPx(curAx)),
                            y = r1(toPy(curAy)),
                            z = r1(depthZ),
                            scale = r3(curScale),
                            rotation = curRot,
                            rotX = curRotX,
                            rotY = curRotY,
                            score = r2(max(0.0, match.score.toDouble())),
                            coasting = true
                        )
                        pointMap[f] = coastPt
                        completed++
                        val pct = min(99, ((completed.toDouble() / totalSteps) * 100.0).roundToInt())
                        onStepProgress?.invoke(pct, coastPt, pointMap.size)
                        prevGray = gray
                        prevPyr = curPyr
                        idx += stepDir
                        continue
                    }
                    break
                }

                val wasCoasting = coastStreak > 0
                coastStreak = 0
                val velBlend = if (wasCoasting) 0.85f else 0.65f
                vx = vx * (1f - velBlend) + (match.x - curAx) * velBlend
                vy = vy * (1f - velBlend) + (match.y - curAy) * velBlend
                curAx = match.x
                curAy = match.y
                val rawStepScale = if (trackScale) clampD(match.relScale.toDouble(), 0.93, 1.09) else 1.0
                val stepScale = prevStepScale * 0.25 + rawStepScale * 0.75
                prevStepScale = stepScale

                if (trackTilt3D && curSatR != null && curSatB != null) {
                    val predRx = clampF(curAx + satVecRx * stepScale.toFloat(), 2f, (aw - 3).toFloat())
                    val predRy = clampF(curAy + satVecRy * stepScale.toFloat(), 2f, (ah - 3).toFloat())
                    val predBx = clampF(curAx + satVecBx * stepScale.toFloat(), 2f, (aw - 3).toFloat())
                    val predBy = clampF(curAy + satVecBy * stepScale.toFloat(), 2f, (ah - 3).toFloat())
                    val mR = matchTemplateCoarseToFine(curSatR!!, gray, aw, ah, predRx, predRy, 8)
                    val mB = matchTemplateCoarseToFine(curSatB!!, gray, aw, ah, predBx, predBy, 8)
                    if (mR.score >= 0.65f && mB.score >= 0.65f) {
                        satVecRx = mR.x - curAx
                        satVecRy = mR.y - curAy
                        satVecBx = mB.x - curAx
                        satVecBy = mB.y - curAy
                        val lenR = hypot(satVecRx.toDouble(), satVecRy.toDouble())
                        val lenB = hypot(satVecBx.toDouble(), satVecBy.toDouble())
                        val rollRad = kotlin.math.atan2(satVecRy.toDouble(), satVecRx.toDouble())
                        val yawCos = clampD(lenR / max(1.0, satOffset.toDouble()), 0.35, 1.0)
                        val pitchCos = clampD(lenB / max(1.0, satOffset.toDouble()), 0.35, 1.0)
                        curRot = curRot * 0.6 + Math.toDegrees(rollRad) * 0.4
                        curRotY = curRotY * 0.6 + Math.toDegrees(kotlin.math.acos(yawCos)) * 0.4 * if (satVecRx >= 0f) 1.0 else -1.0
                        curRotX = curRotX * 0.6 + Math.toDegrees(kotlin.math.acos(pitchCos)) * 0.4 * if (satVecBy >= 0f) 1.0 else -1.0
                    }
                }

                curScale = if (trackScale) clampD(curScale * stepScale, 0.35, 4.5) else 1.0
                val depthZ = camDist * (1.0 - 1.0 / curScale)

                framesSinceRefresh++
                if (match.score >= 0.80f && framesSinceRefresh >= 2) {
                    val anchorOk = if (anchorTpl.stdNorm >= 6f) {
                        evaluatePatchScore(anchorTpl, gray, aw, ah, curAx, curAy, clampD(curScale, 0.65, 1.5).toFloat()) >= 0.45f
                    } else true
                    if (anchorOk) {
                        val ref = extractTemplatePatch(gray, aw, ah, curAx, curAy, pR)
                        if (ref.stdNorm >= 5f) {
                            curTpl = ref
                            framesSinceRefresh = 0
                        }
                    }
                }

                val pt = TrackSample(
                    frame = f,
                    x = r1(toPx(curAx)),
                    y = r1(toPy(curAy)),
                    z = r1(depthZ),
                    scale = r3(curScale),
                    rotation = r2(curRot),
                    rotX = r2(curRotX),
                    rotY = r2(curRotY),
                    score = r2(match.score.toDouble()),
                    coasting = false
                )
                pointMap[f] = pt
                completed++
                val pct = min(99, ((completed.toDouble() / totalSteps) * 100.0).roundToInt())
                onStepProgress?.invoke(pct, pt, pointMap.size)
                prevGray = gray
                prevPyr = curPyr
                if (hitEdge) break
                idx += stepDir
            }
        }

        if (direction == "forward" || direction == "both") runSweep(1)
        if (direction == "backward" || direction == "both") runSweep(-1)

        return pointMap.values.sortedBy { it.frame }
    }
}
