import { clamp } from '../utils/math.js';
import { KeyframeEngine } from './keyframeEngine.js';
import { TimelineEngine } from './timelineEngine.js';

/**
 * Extracts grayscale luminance [0..255] from RGBA pixel buffer.
 */
export function extractGrayscale(rgba, width, height) {
  const len = width * height;
  const gray = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const p = i * 4;
    gray[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  }
  return gray;
}

/**
 * Converts RGB [0..255] to HSV where h in [0, 360), s in [0, 1], v in [0, 1].
 */
export function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const cmax = Math.max(rn, gn, bn);
  const cmin = Math.min(rn, gn, bn);
  const delta = cmax - cmin;
  let h = 0;
  if (delta > 1e-5) {
    if (cmax === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (cmax === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
    if (h < 0) h += 360;
  }
  const s = cmax > 1e-5 ? delta / cmax : 0;
  return { h, s, v: cmax };
}

function rgbToHex255(r, g, b) {
  const toH = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`.toUpperCase();
}

function hueDiffDeg(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Extracts a center-weighted chromatic color signature from an RGBA patch around (cx, cy).
 * Used to distinguish a uniquely colored detail (e.g. a yellow mark) on repetitive backgrounds (white fence slats).
 */
export function extractColorSignature(rgba, width, height, cx, cy, radius = 10) {
  if (!rgba || width < 2 || height < 2) {
    return { valid: false, hue: 0, sat: 0, val: 0, chromaRatio: 0, hueTol: 36, satMin: 0.15, hex: '#FFFFFF', chromaContrast: 0 };
  }
  const r = Math.max(2, Math.round(radius));
  let sumSin = 0;
  let sumCos = 0;
  let chromaW = 0;
  let totalW = 0;
  let sumS = 0;
  let sumV = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let cSumR = 0;
  let cSumG = 0;
  let cSumB = 0;

  for (let dy = -r; dy <= r; dy++) {
    const py = clamp(Math.round(cy + dy), 0, height - 1);
    for (let dx = -r; dx <= r; dx++) {
      const px = clamp(Math.round(cx + dx), 0, width - 1);
      const dist = Math.hypot(dx, dy) / Math.max(1, r);
      if (dist > 1.08) continue;
      const spatialW = Math.max(0.15, 1.0 - dist * 0.65);
      const i = (py * width + px) * 4;
      const pr = rgba[i];
      const pg = rgba[i + 1];
      const pb = rgba[i + 2];
      const hsv = rgbToHsv(pr, pg, pb);
      totalW += spatialW;
      sumR += pr * spatialW;
      sumG += pg * spatialW;
      sumB += pb * spatialW;

      if (hsv.s >= 0.22 && hsv.v >= 0.20) {
        const cw = spatialW * hsv.s * hsv.s * (0.2 + 0.8 * hsv.v);
        const radH = (hsv.h * Math.PI) / 180;
        sumSin += Math.sin(radH) * cw;
        sumCos += Math.cos(radH) * cw;
        sumS += hsv.s * cw;
        sumV += hsv.v * cw;
        cSumR += pr * cw;
        cSumG += pg * cw;
        cSumB += pb * cw;
        chromaW += cw;
      }
    }
  }

  const chromaRatio = totalW > 0 ? chromaW / totalW : 0;
  if (chromaW <= 1e-4 || chromaRatio < 0.03) {
    const hex = totalW > 0 ? rgbToHex255(sumR / totalW, sumG / totalW, sumB / totalW) : '#FFFFFF';
    return { valid: false, hue: 0, sat: 0, val: 0, chromaRatio, hueTol: 36, satMin: 0.18, hex, chromaContrast: 0 };
  }

  let meanHue = (Math.atan2(sumSin, sumCos) * 180) / Math.PI;
  if (meanHue < 0) meanHue += 360;
  const meanSat = sumS / chromaW;
  const meanVal = sumV / chromaW;
  const hex = rgbToHex255(cSumR / chromaW, cSumG / chromaW, cSumB / chromaW);

  // Measure how concentrated the distinctive chroma is relative to neutral/dark pixels in patch
  const chromaContrast = clamp(chromaRatio * meanSat * 3.8, 0, 1);

  return {
    valid: chromaRatio >= 0.03 && meanSat >= 0.28 && meanVal >= 0.22,
    hue: Number(meanHue.toFixed(1)),
    sat: Number(meanSat.toFixed(3)),
    val: Number(meanVal.toFixed(3)),
    chromaRatio: Number(chromaRatio.toFixed(3)),
    hueTol: clamp(32 + (1 - meanSat) * 16, 26, 46),
    satMin: Math.max(0.18, meanSat * 0.45),
    hex,
    chromaContrast: Number(chromaContrast.toFixed(3))
  };
}

/**
 * Evaluates how well a candidate RGBA patch at (candX, candY) matches a target color signature [0..1].
 * Center pixels receive higher weight so background surrounding the mark cannot drown out small distinctive marks.
 */
export function evalColorAffinityAt(sig, rgba, fw, fh, candX, candY, radius = 8, relScale = 1.0) {
  if (!sig?.valid || !rgba) return 0;
  const r = Math.max(2, Math.round(radius));
  const step = r >= 10 ? 2 : 1;
  let matchSum = 0;
  let weightSum = 0;
  let peakMatch = 0;

  for (let dy = -r; dy <= r; dy += step) {
    const py = Math.round(candY + dy * relScale);
    if (py < 0 || py >= fh) continue;
    for (let dx = -r; dx <= r; dx += step) {
      const px = Math.round(candX + dx * relScale);
      if (px < 0 || px >= fw) continue;
      const dist = Math.hypot(dx, dy) / Math.max(1, r);
      if (dist > 1.1) continue;
      const w = Math.max(0.2, 1.0 - dist * 0.65);
      const i = (py * fw + px) * 4;
      const hsv = rgbToHsv(rgba[i], rgba[i + 1], rgba[i + 2]);
      let pixAffinity = 0;
      if (hsv.s >= sig.satMin && hsv.v >= 0.08) {
        const hd = hueDiffDeg(hsv.h, sig.hue);
        if (hd <= sig.hueTol) {
          const hScore = 1 - hd / sig.hueTol;
          const sScore = clamp(hsv.s / Math.max(0.2, sig.sat), 0.35, 1.0);
          pixAffinity = hScore * sScore;
        }
      }
      matchSum += pixAffinity * w;
      weightSum += w;
      if (pixAffinity > peakMatch) peakMatch = pixAffinity;
    }
  }

  if (weightSum <= 1e-5) return 0;
  const meanAffinity = matchSum / weightSum;
  // Compare against expected chromaRatio so small marks (e.g. 15% of patch) still score ~1.0 when present
  const expectedFill = clamp(sig.chromaRatio * 0.85, 0.06, 0.75);
  const coverageScore = clamp(meanAffinity / expectedFill, 0, 1);
  return clamp(coverageScore * 0.78 + peakMatch * 0.22, 0, 1);
}

/**
 * Bilinear grayscale sample at floating-point pixel coordinates.
 */
export function sampleGrayBilinear(gray, width, height, x, y) {
  const cx = clamp(x, 0, width - 1.001);
  const cy = clamp(y, 0, height - 1.001);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;

  const v00 = gray[y0 * width + x0];
  const v10 = gray[y0 * width + x1];
  const v01 = gray[y1 * width + x0];
  const v11 = gray[y1 * width + x1];

  const top = v00 + (v10 - v00) * fx;
  const bot = v01 + (v11 - v01) * fx;
  return top + (bot - top) * fy;
}

/**
 * Captures a square grayscale template patch centered at (cx, cy) with given half-size radius.
 */
export function extractTemplatePatch(gray, width, height, cx, cy, radius) {
  const size = radius * 2 + 1;
  const patch = new Float32Array(size * size);
  let sum = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const val = sampleGrayBilinear(gray, width, height, cx + dx, cy + dy);
      const idx = (dy + radius) * size + (dx + radius);
      patch[idx] = val;
      sum += val;
    }
  }
  const mean = sum / patch.length;
  let normSq = 0;
  for (let i = 0; i < patch.length; i++) {
    const d = patch[i] - mean;
    patch[i] = d; // store zero-mean directly
    normSq += d * d;
  }
  return {
    patch,
    size,
    radius,
    stdNorm: Math.sqrt(normSq)
  };
}

/**
 * Computes Zero-Mean Normalized Cross-Correlation (ZNCC) in [-1, 1] at (candX, candY) & optional scale.
 */
export function evalZNCCAt(tpl, frameGray, fw, fh, candX, candY, relScale = 1.0) {
  if (tpl.stdNorm < 1e-3) return 0;
  const r = tpl.radius;
  const size = tpl.size;
  const n = size * size;

  if (candX < 1 || candX > fw - 2 || candY < 1 || candY > fh - 2) {
    return -1;
  }

  let sumF = 0;
  let sumFF = 0;
  let sumTF = 0;

  if (Math.abs(relScale - 1.0) < 1e-4) {
    const xInt = Math.round(candX);
    const yInt = Math.round(candY);
    if (xInt - r >= 0 && xInt + r < fw && yInt - r >= 0 && yInt + r < fh) {
      let idx = 0;
      for (let dy = -r; dy <= r; dy++) {
        const rowOff = (yInt + dy) * fw + (xInt - r);
        for (let dx = 0; dx < size; dx++) {
          const fv = frameGray[rowOff + dx];
          const tv = tpl.patch[idx++];
          sumF += fv;
          sumFF += fv * fv;
          sumTF += tv * fv;
        }
      }
    } else {
      let idx = 0;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const fv = sampleGrayBilinear(frameGray, fw, fh, candX + dx, candY + dy);
          const tv = tpl.patch[idx++];
          sumF += fv;
          sumFF += fv * fv;
          sumTF += tv * fv;
        }
      }
    }
  } else {
    let idx = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const fv = sampleGrayBilinear(frameGray, fw, fh, candX + dx * relScale, candY + dy * relScale);
        const tv = tpl.patch[idx++];
        sumF += fv;
        sumFF += fv * fv;
        sumTF += tv * fv;
      }
    }
  }

  const varF = Math.max(0, sumFF - (sumF * sumF) / n);
  const denom = tpl.stdNorm * Math.sqrt(varF);
  if (denom < 1e-3) return 0;
  return clamp(sumTF / denom, -1, 1);
}

/**
 * Coarse-to-fine ZNCC + optional Color-Lock Hybrid matcher with parabolic sub-pixel refinement & scale search.
 */
export function matchTemplateCoarseToFine(
  tpl,
  frameGray,
  fw,
  fh,
  predX,
  predY,
  searchRadius = 22,
  trackScale = false,
  colorOpts = null
) {
  const useColor = Boolean(colorOpts?.rgba && colorOpts?.chromaProfile?.valid);
  const cw = useColor ? clamp(colorOpts.colorWeight ?? 0.45, 0.1, 0.85) : 0;

  const evalCombined = (x, y, sc = 1.0) => {
    const z = evalZNCCAt(tpl, frameGray, fw, fh, x, y, sc);
    if (!useColor) return { total: z, zncc: z, color: 0 };
    const col = evalColorAffinityAt(colorOpts.chromaProfile, colorOpts.rgba, fw, fh, x, y, tpl.radius, sc);
    const colSigned = col * 2 - 1;
    // If luminance template is weak (isoluminant color mark), lean harder on color signature
    const effW = tpl.stdNorm < 5 ? Math.max(cw, 0.72) : cw;
    const total = z * (1 - effW) + colSigned * effW;
    return { total, zncc: z, color: col };
  };

  let bestX = predX;
  let bestY = predY;
  let bestEval = { total: -2, zncc: -1, color: 0 };

  const minX = Math.max(2, Math.floor(predX - searchRadius));
  const maxX = Math.min(fw - 3, Math.ceil(predX + searchRadius));
  const minY = Math.max(2, Math.floor(predY - searchRadius));
  const maxY = Math.min(fh - 3, Math.ceil(predY + searchRadius));

  for (let y = minY; y <= maxY; y += 2) {
    for (let x = minX; x <= maxX; x += 2) {
      const ev = evalCombined(x, y, 1.0);
      if (ev.total > bestEval.total) {
        bestEval = ev;
        bestX = x;
        bestY = y;
      }
    }
  }

  const fMinX = Math.max(2, Math.floor(bestX - 3));
  const fMaxX = Math.min(fw - 3, Math.ceil(bestX + 3));
  const fMinY = Math.max(2, Math.floor(bestY - 3));
  const fMaxY = Math.min(fh - 3, Math.ceil(bestY + 3));

  let fineX = Math.round(bestX);
  let fineY = Math.round(bestY);
  let fineEval = bestEval;

  for (let y = fMinY; y <= fMaxY; y++) {
    for (let x = fMinX; x <= fMaxX; x++) {
      const ev = evalCombined(x, y, 1.0);
      if (ev.total > fineEval.total) {
        fineEval = ev;
        fineX = x;
        fineY = y;
      }
    }
  }

  const sL = evalCombined(fineX - 1, fineY, 1.0).total;
  const sR = evalCombined(fineX + 1, fineY, 1.0).total;
  const sU = evalCombined(fineX, fineY - 1, 1.0).total;
  const sD = evalCombined(fineX, fineY + 1, 1.0).total;

  const denomX = 2 * (sL - 2 * fineEval.total + sR);
  const denomY = 2 * (sU - 2 * fineEval.total + sD);
  const subX = Math.abs(denomX) > 1e-4 ? clamp((sL - sR) / denomX, -0.5, 0.5) : 0;
  const subY = Math.abs(denomY) > 1e-4 ? clamp((sU - sD) / denomY, -0.5, 0.5) : 0;
  const finalX = fineX + subX;
  const finalY = fineY + subY;

  let bestScale = 1.0;
  let finalScore = useColor
    ? clamp(fineEval.zncc * (1 - cw * 0.65) + fineEval.color * (cw * 0.65), -1, 1)
    : fineEval.zncc;

  if (trackScale && finalScore >= 0.42) {
    let bestScaleEval = fineEval;
    const scaleCandidates = [0.94, 0.965, 0.985, 1.0, 1.015, 1.035, 1.06, 1.09];
    for (const sc of scaleCandidates) {
      const ev = evalCombined(finalX, finalY, sc);
      if (ev.total > bestScaleEval.total + 0.0015) {
        bestScaleEval = ev;
        bestScale = sc;
      }
    }
    const sMinus = evalCombined(finalX, finalY, bestScale - 0.01).total;
    const sPlus = evalCombined(finalX, finalY, bestScale + 0.01).total;
    const sDenom = 2 * (sMinus - 2 * bestScaleEval.total + sPlus);
    if (Math.abs(sDenom) > 1e-4) {
      const subSc = clamp((sMinus - sPlus) / sDenom, -0.5, 0.5) * 0.01;
      bestScale = clamp(bestScale + subSc, 0.92, 1.12);
    }
    const scaledScore = useColor
      ? clamp(bestScaleEval.zncc * (1 - cw * 0.65) + bestScaleEval.color * (cw * 0.65), -1, 1)
      : bestScaleEval.zncc;
    finalScore = Math.max(finalScore, scaledScore);
    fineEval = bestScaleEval;
  }

  return {
    x: finalX,
    y: finalY,
    score: finalScore,
    znccScore: fineEval.zncc,
    colorScore: fineEval.color,
    relScale: bestScale
  };
}

/**
 * Temporal Gaussian smoothing for tracked motion paths to suppress walking footstep jitter
 * while keeping the anchor frame locked exactly at the marked spot.
 */
export function smoothTrackedPoints(points, anchorFrame = null, strength = 0.55) {
  if (!Array.isArray(points) || points.length < 4) return points || [];
  const s = clamp(Number(strength) || 0.55, 0, 0.95);
  if (s <= 0.01) return points;

  const weights = [0.12, 0.22, 0.32, 0.22, 0.12];
  const smoothed = points.map((pt, idx) => {
    if (idx === 0 || idx === points.length - 1 || (anchorFrame !== null && pt.frame === anchorFrame)) {
      return { ...pt };
    }
    let wx = 0, wy = 0, wz = 0, wsc = 0, wrot = 0, wrx = 0, wry = 0, wSum = 0;
    for (let k = -2; k <= 2; k++) {
      const ni = clamp(idx + k, 0, points.length - 1);
      const np = points[ni];
      const w = weights[k + 2] * (0.5 + 0.5 * (np.score ?? 1));
      wx += np.x * w;
      wy += np.y * w;
      wz += (np.z || 0) * w;
      wsc += (np.scale || 1) * w;
      wrot += (np.rotation || 0) * w;
      wrx += (np.rotX || 0) * w;
      wry += (np.rotY || 0) * w;
      wSum += w;
    }
    if (wSum <= 1e-5) return { ...pt };
    const mix = (orig, avg) => orig * (1 - s) + avg * s;
    return {
      ...pt,
      x: Number(mix(pt.x, wx / wSum).toFixed(1)),
      y: Number(mix(pt.y, wy / wSum).toFixed(1)),
      z: Number(mix(pt.z || 0, wz / wSum).toFixed(1)),
      scale: Number(mix(pt.scale || 1, wsc / wSum).toFixed(3)),
      rotation: Number(mix(pt.rotation || 0, wrot / wSum).toFixed(2)),
      rotX: Number(mix(pt.rotX || 0, wrx / wSum).toFixed(2)),
      rotY: Number(mix(pt.rotY || 0, wry / wSum).toFixed(2))
    };
  });
  return smoothed;
}

/**
 * Estimates 3D planar Roll (Z), Pitch (X), Yaw (Y) from two orthogonal satellite vectors
 * relative to baseline offset d0.
 */
export function solvePlanar3DOrientation(dxVec, dyVec, d0, prevState = { rotation: 0, rotX: 0, rotY: 0 }) {
  const lenX = Math.hypot(dxVec.x, dxVec.y);
  const lenY = Math.hypot(dyVec.x, dyVec.y);
  if (lenX < 2 || lenY < 2 || d0 < 2) return prevState;

  const rollDeg = clamp((Math.atan2(dxVec.y, dxVec.x) * 180) / Math.PI, -65, 65);
  const aspectRatio = clamp(lenX / Math.max(1e-3, lenY), 0.55, 1.8);
  // Perspective foreshortening indicates 3D yaw/pitch relative to camera
  const yawRaw = aspectRatio < 1 ? Math.acos(clamp(aspectRatio, 0.5, 1)) * (180 / Math.PI) * 0.65 : 0;
  const pitchRaw = aspectRatio > 1 ? Math.acos(clamp(1 / aspectRatio, 0.5, 1)) * (180 / Math.PI) * 0.65 : 0;
  const signY = (dyVec.x >= 0 ? 1 : -1);
  const signX = (dxVec.y >= 0 ? -1 : 1);

  return {
    rotation: Number((prevState.rotation * 0.4 + rollDeg * 0.6).toFixed(2)),
    rotY: Number((prevState.rotY * 0.55 + clamp(yawRaw * signY, -40, 40) * 0.45).toFixed(2)),
    rotX: Number((prevState.rotX * 0.55 + clamp(pitchRaw * signX, -40, 40) * 0.45).toFixed(2))
  };
}

/**
 * Spatial-grid Shi-Tomasi / Harris corner detector for multi-point X camera tracking.
 * Distributes 8..16 crisp landmark points evenly across walls, road edges, signs, and horizon.
 */
export function detectSceneFeatures(gray, rgba, width, height, existingPts = [], opts = {}) {
  if (!gray || width < 24 || height < 24) return [];
  const maxPoints = clamp(Math.round(opts.maxPoints ?? 12), 2, 28);
  const cols = clamp(Math.round(opts.cols ?? 5), 2, 8);
  const rows = clamp(Math.round(opts.rows ?? 4), 2, 8);
  const margin = Math.max(8, Math.round(opts.margin ?? Math.min(width, height) * 0.07));
  const minDist = Math.max(10, Number(opts.minDist ?? Math.min(width, height) * 0.11));
  const minCornerScore = Number(opts.minCornerScore ?? 90);

  // Per-pixel gradient products
  const n = width * height;
  const gxx = new Float32Array(n);
  const gxy = new Float32Array(n);
  const gyy = new Float32Array(n);

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOff + x;
      const gx = (gray[idx + 1] - gray[idx - 1]) * 0.5;
      const gy = (gray[idx + width] - gray[idx - width]) * 0.5;
      gxx[idx] = gx * gx;
      gxy[idx] = gx * gy;
      gyy[idx] = gy * gy;
    }
  }

  const xMin = margin;
  const xMax = Math.max(xMin + 2, width - margin - 1);
  const yMin = margin;
  const yMax = Math.max(yMin + 2, height - margin - 1);
  const cellW = Math.max(1, (xMax - xMin) / cols);
  const cellH = Math.max(1, (yMax - yMin) / rows);

  // Collect best corner candidate per cell (2-pixel stride for fast mobile execution)
  const cellBest = Array.from({ length: cols * rows }, () => null);
  const allCands = [];

  for (let y = yMin; y <= yMax; y += 2) {
    const cy = Math.min(rows - 1, Math.floor((y - yMin) / cellH));
    for (let x = xMin; x <= xMax; x += 2) {
      let sxx = 0;
      let sxy = 0;
      let syy = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ro = (y + dy) * width + (x - 1);
        sxx += gxx[ro] + gxx[ro + 1] + gxx[ro + 2];
        sxy += gxy[ro] + gxy[ro + 1] + gxy[ro + 2];
        syy += gyy[ro] + gyy[ro + 1] + gyy[ro + 2];
      }
      const trace = sxx + syy;
      const det = sxx * syy - sxy * sxy;
      const harris = det - 0.04 * trace * trace;
      if (harris < minCornerScore) continue;

      const cx = Math.min(cols - 1, Math.floor((x - xMin) / cellW));
      const cIdx = cy * cols + cx;
      const cand = { x, y, score: harris };
      allCands.push(cand);
      if (!cellBest[cIdx] || harris > cellBest[cIdx].score) {
        cellBest[cIdx] = cand;
      }
    }
  }

  const picked = [];
  const tooClose = (px, py) => {
    for (let i = 0; i < existingPts.length; i++) {
      const ep = existingPts[i];
      if (Math.hypot(px - ep.x, py - ep.y) < minDist) return true;
    }
    for (let i = 0; i < picked.length; i++) {
      const pp = picked[i];
      if (Math.hypot(px - pp.x, py - pp.y) < minDist) return true;
    }
    return false;
  };

  // Pass 1: spatial diversity (1 peak corner per grid cell first)
  const sortedCellBest = cellBest.filter(Boolean).sort((a, b) => b.score - a.score);
  for (const c of sortedCellBest) {
    if (picked.length >= maxPoints) break;
    if (tooClose(c.x, c.y)) continue;
    picked.push(c);
  }

  // Pass 2: fill remaining budget with strongest global corners that keep minDist spacing
  if (picked.length < maxPoints) {
    allCands.sort((a, b) => b.score - a.score);
    for (const c of allCands) {
      if (picked.length >= maxPoints) break;
      if (tooClose(c.x, c.y)) continue;
      picked.push(c);
    }
  }

  // Pass 3: if still sparse on low-texture clips, relax spacing slightly
  if (picked.length + existingPts.length < 4 && allCands.length > 0) {
    const relaxedMin = minDist * 0.55;
    for (const c of allCands) {
      if (picked.length >= maxPoints) break;
      const clash = existingPts.some((e) => Math.hypot(c.x - e.x, c.y - e.y) < relaxedMin)
        || picked.some((p) => Math.hypot(c.x - p.x, c.y - p.y) < relaxedMin);
      if (!clash) picked.push(c);
    }
  }

  return picked.map((p) => {
    let colorHex = '#A3FF12';
    if (rgba) {
      const sig = extractColorSignature(rgba, width, height, p.x, p.y, 6);
      if (sig?.hex) colorHex = sig.hex;
    }
    return { x: p.x, y: p.y, cornerScore: p.score, colorHex };
  });
}

/**
 * Estimates Focus of Expansion (vanishing point) from forward/moving multi-point trajectories.
 */
export function estimateFocusOfExpansion(tracks, projWidth = 1080, projHeight = 1920) {
  const rays = [];
  for (const trk of tracks || []) {
    const pts = trk.points;
    if (!pts || pts.length < 3) continue;
    const p0 = pts[0];
    const p1 = pts[pts.length - 1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const mag = Math.hypot(dx, dy);
    if (mag < 6) continue;
    rays.push({ x: p0.x, y: p0.y, vx: dx / mag, vy: dy / mag, mag });
  }
  if (rays.length < 2) {
    return { x: 0, y: Number((-projHeight * 0.05).toFixed(1)) };
  }

  let sumX = 0;
  let sumY = 0;
  let wSum = 0;
  for (let i = 0; i < rays.length; i++) {
    for (let j = i + 1; j < rays.length; j++) {
      const a = rays[i];
      const b = rays[j];
      const det = a.vx * (-b.vy) - a.vy * (-b.vx);
      if (Math.abs(det) < 0.14) continue;
      const rx = b.x - a.x;
      const ry = b.y - a.y;
      const t = (rx * (-b.vy) - ry * (-b.vx)) / det;
      const ix = a.x + t * a.vx;
      const iy = a.y + t * a.vy;
      if (Math.abs(ix) > projWidth * 0.85 || Math.abs(iy) > projHeight * 0.85) continue;
      const w = Math.abs(det) * Math.min(a.mag, b.mag);
      sumX += ix * w;
      sumY += iy * w;
      wSum += w;
    }
  }
  if (wSum <= 1e-4) {
    return { x: 0, y: Number((-projHeight * 0.05).toFixed(1)) };
  }
  return {
    x: Number(clamp(sumX / wSum, -projWidth * 0.45, projWidth * 0.45).toFixed(1)),
    y: Number(clamp(sumY / wSum, -projHeight * 0.45, projHeight * 0.45).toFixed(1))
  };
}

/**
 * Resolves surface orientation preset angles for pinning text/objects flush against a wall/road/plane.
 */
export function resolveSurfaceOrientation(surfaceMode = 'auto', trackItem = null, customTilt = null) {
  const base = (() => {
    switch (surfaceMode) {
      case 'leftWall':
        return { rotX: -2, rotY: 52, rotation: 0 };
      case 'rightWall':
        return { rotX: -2, rotY: -52, rotation: 0 };
      case 'ground':
        return { rotX: -56, rotY: 0, rotation: 0 };
      case 'front':
        return { rotX: 0, rotY: 0, rotation: 0 };
      case 'auto':
      default:
        return trackItem?.suggestedOrientation
          ? { ...trackItem.suggestedOrientation }
          : { rotX: 0, rotY: 0, rotation: 0 };
    }
  })();

  return {
    rotX: Number((base.rotX + (Number(customTilt?.rotX) || 0)).toFixed(2)),
    rotY: Number((base.rotY + (Number(customTilt?.rotY) || 0)).toFixed(2)),
    rotation: Number((base.rotation + (Number(customTilt?.rotation) || 0)).toFixed(2))
  };
}

/**
 * Estimates whether a tracked X marker belongs to left roadside wall, right roadside wall,
 * road/ground surface, or front-facing plane, and computes natural 3D perspective orientation.
 */
export function solveSurfaceOrientationForTrack(trackItem, allTracks = [], projWidth = 1080, projHeight = 1920, foe = { x: 0, y: 0 }) {
  const pts = trackItem?.points || [];
  if (pts.length < 2) {
    return {
      surfaceHint: 'front',
      suggestedOrientation: { rotX: 0, rotY: 0, rotation: 0 }
    };
  }
  const p0 = pts[0];
  const p1 = pts[pts.length - 1];
  const vx = (p1.x - p0.x) / Math.max(1, pts.length - 1);
  const vy = (p1.y - p0.y) / Math.max(1, pts.length - 1);
  const midPt = pts[Math.floor(pts.length * 0.35)];
  const relX = (midPt.x - (foe?.x || 0)) / Math.max(1, projWidth);
  const relY = (midPt.y - (foe?.y || 0)) / Math.max(1, projHeight);
  const scaleGrowth = (p1.scale || 1) / Math.max(0.2, p0.scale || 1);

  // Use overlapping neighbor tilt if available
  const avgRotYFromPts = pts.reduce((acc, p) => acc + (p.rotY || 0), 0) / pts.length;
  const avgRotXFromPts = pts.reduce((acc, p) => acc + (p.rotX || 0), 0) / pts.length;
  const avgRollFromPts = pts.reduce((acc, p) => acc + (p.rotation || 0), 0) / pts.length;

  // Compute radial roadside slope against horizon
  const movingLeft = vx < -0.25 && relX < -0.10;
  const movingRight = vx > 0.25 && relX > 0.10;
  const movingDown = vy > 0.28 && relY > 0.14 && Math.abs(relX) < 0.28;

  let surfaceHint = 'front';
  let rotX = avgRotXFromPts;
  let rotY = avgRotYFromPts;
  let rotation = clamp(avgRollFromPts, -25, 25);

  if (movingDown && Math.abs(vy) >= Math.abs(vx) * 0.85) {
    surfaceHint = 'ground';
    const pitch = clamp(-44 - Math.min(20, Math.abs(relY) * 42), -66, -34);
    rotX = Number((pitch * 0.78 + avgRotXFromPts * 0.22).toFixed(1));
    rotY = Number(clamp(-relX * 26, -18, 18).toFixed(1));
  } else if (movingLeft) {
    surfaceHint = 'leftWall';
    const wallYaw = clamp(34 + Math.min(26, Math.abs(relX) * 58 + (scaleGrowth - 1) * 28), 32, 62);
    rotY = Number((wallYaw * 0.8 + Math.abs(avgRotYFromPts) * 0.2).toFixed(1));
    rotX = Number(clamp(-relY * 14, -12, 12).toFixed(1));
  } else if (movingRight) {
    surfaceHint = 'rightWall';
    const wallYaw = -clamp(34 + Math.min(26, Math.abs(relX) * 58 + (scaleGrowth - 1) * 28), 32, 62);
    rotY = Number((wallYaw * 0.8 - Math.abs(avgRotYFromPts) * 0.2).toFixed(1));
    rotX = Number(clamp(-relY * 14, -12, 12).toFixed(1));
  } else {
    surfaceHint = 'front';
    rotY = Number(clamp(-relX * 24 + avgRotYFromPts * 0.4, -28, 28).toFixed(1));
    rotX = Number(clamp(relY * 16 + avgRotXFromPts * 0.4, -22, 22).toFixed(1));
  }

  // Check co-moving neighbor pair to refine perspective yaw if track has close neighbors on same side
  let neighborDeltaYaw = 0;
  let neighborCount = 0;
  for (const other of allTracks || []) {
    if (!other || other.id === trackItem.id || !other.points?.length) continue;
    const o0 = other.points.find((p) => p.frame === p0.frame);
    const o1 = other.points.find((p) => p.frame === p1.frame);
    if (!o0 || !o1) continue;
    const d0 = Math.hypot(o0.x - p0.x, o0.y - p0.y);
    const d1 = Math.hypot(o1.x - p1.x, o1.y - p1.y);
    if (d0 >= 24 && d0 <= Math.max(projWidth, projHeight) * 0.35 && d1 > d0 * 1.03) {
      neighborDeltaYaw += (p0.x < (foe?.x || 0) ? 4 : -4);
      neighborCount++;
    }
  }
  if (neighborCount > 0 && (surfaceHint === 'leftWall' || surfaceHint === 'rightWall')) {
    rotY = Number(clamp(rotY + neighborDeltaYaw / neighborCount, -64, 64).toFixed(1));
  }

  return {
    surfaceHint,
    suggestedOrientation: { rotX, rotY, rotation }
  };
}

/**
 * Fills integer frames between sampled keyframes via smooth linear interpolation so
 * every single video frame displays exact, jitter-free X markers.
 */
export function interpolateSceneTrackPoints(points) {
  if (!Array.isArray(points) || points.length <= 1) return points || [];
  const sorted = [...points].sort((a, b) => a.frame - b.frame);
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    out.push(a);
    if (i === sorted.length - 1) break;
    const b = sorted[i + 1];
    const gap = b.frame - a.frame;
    if (gap <= 1) continue;
    for (let step = 1; step < gap; step++) {
      const t = step / gap;
      const lerp = (va, vb) => va + (vb - va) * t;
      out.push({
        frame: a.frame + step,
        x: Number(lerp(a.x, b.x).toFixed(1)),
        y: Number(lerp(a.y, b.y).toFixed(1)),
        z: Number(lerp(a.z || 0, b.z || 0).toFixed(1)),
        scale: Number(lerp(a.scale || 1, b.scale || 1).toFixed(3)),
        rotation: Number(lerp(a.rotation || 0, b.rotation || 0).toFixed(2)),
        rotX: Number(lerp(a.rotX || 0, b.rotX || 0).toFixed(2)),
        rotY: Number(lerp(a.rotY || 0, b.rotY || 0).toFixed(2)),
        score: Number(lerp(a.score ?? 1, b.score ?? 1).toFixed(2)),
        coasting: Boolean(a.coasting && b.coasting),
        interpolated: true
      });
    }
  }
  return out;
}

/**
 * Computes pairwise neighbor-distance expansion scale & depth Z for multi-point tracks
 * whenever incoming track points have flat scale (e.g. legacy cached tracks or 1.0 LK fallback).
 */
export function estimateSceneTracksScale(tracks, projWidth = 1080, projHeight = 1920) {
  if (!Array.isArray(tracks) || tracks.length < 2) return tracks || [];
  let maxDev = 0;
  for (const t of tracks) {
    for (const p of t?.points || []) {
      const dev = Math.abs((Number(p?.scale) || 1) - 1);
      if (dev > maxDev) maxDev = dev;
    }
  }
  if (maxDev > 0.03) return tracks;

  const camDist = (Math.max(64, projHeight) * 0.5) / Math.tan((22.5 * Math.PI) / 180);
  const minDist = Math.max(18, Math.min(projWidth, projHeight) * 0.04);
  const maxLocalDist = Math.max(projWidth, projHeight) * 0.55;

  const frameMap = new Map();
  for (let ti = 0; ti < tracks.length; ti++) {
    const pts = tracks[ti]?.points || [];
    for (let pi = 0; pi < pts.length; pi++) {
      const pt = pts[pi];
      if (!pt || pt.coasting) continue;
      let bucket = frameMap.get(pt.frame);
      if (!bucket) {
        bucket = new Map();
        frameMap.set(pt.frame, bucket);
      }
      bucket.set(ti, pt);
    }
  }

  const sortedFrames = Array.from(frameMap.keys()).sort((a, b) => a - b);
  if (sortedFrames.length < 2) return tracks;

  const curScale = new Float64Array(tracks.length).fill(1.0);
  const prevStep = new Float64Array(tracks.length).fill(1.0);
  const scaleByTrackFrame = Array.from({ length: tracks.length }, () => new Map());

  for (let fi = 0; fi < sortedFrames.length; fi++) {
    const f = sortedFrames[fi];
    const curBucket = frameMap.get(f);
    if (fi > 0) {
      const prevBucket = frameMap.get(sortedFrames[fi - 1]);
      const shared = [];
      for (const [ti, pt] of curBucket.entries()) {
        const prevPt = prevBucket?.get(ti);
        if (prevPt) shared.push({ ti, prevPt, pt });
      }
      if (shared.length >= 2) {
        const globalRatios = [];
        const localRatios = new Map();
        for (let a = 0; a < shared.length; a++) {
          for (let b = a + 1; b < shared.length; b++) {
            const sa = shared[a];
            const sb = shared[b];
            const dp = Math.hypot(sa.prevPt.x - sb.prevPt.x, sa.prevPt.y - sb.prevPt.y);
            if (dp < minDist) continue;
            const dn = Math.hypot(sa.pt.x - sb.pt.x, sa.pt.y - sb.pt.y);
            if (!Number.isFinite(dn) || dn <= 1) continue;
            const r = dn / dp;
            if (r >= 0.78 && r <= 1.28) {
              globalRatios.push(r);
              if (dp <= maxLocalDist) {
                if (!localRatios.has(sa.ti)) localRatios.set(sa.ti, []);
                if (!localRatios.has(sb.ti)) localRatios.set(sb.ti, []);
                localRatios.get(sa.ti).push(r);
                localRatios.get(sb.ti).push(r);
              }
            }
          }
        }
        if (globalRatios.length > 0) {
          globalRatios.sort((x, y) => x - y);
          const gMed = globalRatios[globalRatios.length >> 1];
          for (const s of shared) {
            const loc = localRatios.get(s.ti);
            let raw = gMed;
            if (loc && loc.length >= 2) {
              loc.sort((x, y) => x - y);
              raw = loc[loc.length >> 1] * 0.72 + gMed * 0.28;
            }
            const stepSc = clamp(prevStep[s.ti] * 0.3 + raw * 0.7, 0.85, 1.18);
            prevStep[s.ti] = stepSc;
            curScale[s.ti] = clamp(curScale[s.ti] * stepSc, 0.25, 6.0);
          }
        }
      }
    }
    for (const ti of curBucket.keys()) {
      scaleByTrackFrame[ti].set(f, curScale[ti]);
    }
  }

  return tracks.map((t, ti) => {
    const pts = t?.points || [];
    if (!pts.length) return t;
    const sMap = scaleByTrackFrame[ti];
    const baseSc = sMap.get(pts[0].frame) || 1.0;
    let lastSc = 1.0;
    const nextPts = pts.map((pt) => {
      const rawSc = sMap.get(pt.frame);
      const normSc = rawSc != null ? clamp(rawSc / Math.max(0.1, baseSc), 0.25, 6.0) : lastSc;
      lastSc = normSc;
      const depthZ = camDist * (1 - 1 / normSc);
      return {
        ...pt,
        scale: Number(normSc.toFixed(3)),
        z: Number(depthZ.toFixed(1))
      };
    });
    return { ...t, points: nextPts };
  });
}

export class TrackerEngine {
  constructor(renderer) {
    this.renderer = renderer;
    this.cancelled = false;
    this._activeNativeJobId = null;
  }

  cancel() {
    this.cancelled = true;
    if (this._activeNativeJobId) {
      try {
        globalThis.window?.AndroidBridge?.cancelNativeAnalysis?.(this._activeNativeJobId);
      } catch {}
    }
  }

  async _tryTrackPointNative({
    project,
    videoLayer,
    mediaMap,
    anchorFrame,
    targetX,
    targetY,
    direction = 'forward',
    patchRadiusProj = 28,
    searchRadiusProj = 95,
    trackScale = true,
    trackTilt3D = true,
    minConfidence = 0.48,
    maxCoastFrames = 8,
    onFrameTracked
  }) {
    const win = globalThis.window;
    const bridge = win?.AndroidBridge;
    if (!bridge?.startNativePointTrackAnalysis || videoLayer?.type !== 'video') return null;

    const mediaItem = mediaMap?.get?.(videoLayer.mediaId);
    if (!mediaItem?.fileName) return null;

    const kf = videoLayer.keyframes || {};
    const hasAnimatedTf = (kf.x?.length || 0) > 1 || (kf.y?.length || 0) > 1 ||
      (kf.z?.length || 0) > 1 ||
      (kf.scaleX?.length || 0) > 1 || (kf.scaleY?.length || 0) > 1 ||
      (kf.rotation?.length || 0) > 1 || (kf.rotX?.length || 0) > 1 || (kf.rotY?.length || 0) > 1 ||
      (kf.anchorX?.length || 0) > 1 || (kf.anchorY?.length || 0) > 1;
    if (hasAnimatedTf) return null;

    const startF = clamp(Math.round(anchorFrame), videoLayer.startFrame, videoLayer.endFrame);
    const tf = KeyframeEngine.getTransformAtFrame(videoLayer, startF);
    if (
      Math.abs(tf.rotation || 0) > 0.05 ||
      Math.abs(tf.rotX || 0) > 0.05 ||
      Math.abs(tf.rotY || 0) > 0.05 ||
      Math.abs(tf.z || 0) > 1
    ) {
      return null;
    }

    const fps = Math.max(1, project.fps || 30);
    const drawable = this.renderer?.resolveLayerDrawable?.(videoLayer, startF, fps, mediaMap);
    const drawableW = Math.max(64, drawable?.w || videoLayer.width || mediaItem.width || project.width || 1280);
    const drawableH = Math.max(64, drawable?.h || videoLayer.height || mediaItem.height || project.height || 720);

    const effScaleX = (tf.scaleX || 1) * (videoLayer.flipX ? -1 : 1);
    const effScaleY = (tf.scaleY || 1) * (videoLayer.flipY ? -1 : 1);
    const dispW = Math.max(64, drawableW * Math.abs(effScaleX));
    const dispH = Math.max(64, drawableH * Math.abs(effScaleY));
    const analysisScale = Math.min(0.45, 280 / Math.max(dispW, dispH));
    const aw = Math.max(120, Math.round(drawableW * analysisScale));
    const ah = Math.max(84, Math.round(drawableH * analysisScale));

    const projScaleX = (drawableW * effScaleX) / aw;
    const projOffsetX = -0.5 * drawableW * effScaleX - (tf.anchorX || 0) * effScaleX + (tf.x || 0);
    const projScaleY = (drawableH * effScaleY) / ah;
    const projOffsetY = -0.5 * drawableH * effScaleY - (tf.anchorY || 0) * effScaleY + (tf.y || 0);

    const minF = direction === 'forward' ? startF : videoLayer.startFrame;
    const maxF = direction === 'backward' ? startF : videoLayer.endFrame;
    const sampleSpecs = [];
    const baseSrc = videoLayer.mediaOffsetFrames || 0;
    const spanSrc = TimelineEngine.integrateSpeedCurveSourceFrames(
      videoLayer,
      Math.max(1, (videoLayer.endFrame || 0) - (videoLayer.startFrame || 0))
    );
    for (let f = minF; f <= maxF; f++) {
      const localF = Math.max(0, f - (videoLayer.startFrame || 0));
      const elapsedSrc = TimelineEngine.integrateSpeedCurveSourceFrames(videoLayer, localF);
      const srcFrame = videoLayer.reversed
        ? Math.max(0, baseSrc + spanSrc - elapsedSrc)
        : Math.max(0, baseSrc + elapsedSrc);
      sampleSpecs.push({ frame: f, srcSec: Math.max(0, srcFrame / fps) });
    }
    if (sampleSpecs.length === 0) return null;

    if (!win.__mfNative) win.__mfNative = {};
    if (!(win.__mfNative._analysisJobs instanceof Map)) {
      win.__mfNative._analysisJobs = new Map();
    }
    const jobs = win.__mfNative._analysisJobs;
    if (!win.__mfNative.onAnalysisProgress) {
      win.__mfNative.onAnalysisProgress = (id, ev) => jobs.get(id)?.onProgress?.(ev);
    }
    if (!win.__mfNative.onAnalysisComplete) {
      win.__mfNative.onAnalysisComplete = (id, data) => jobs.get(id)?.onComplete?.(data);
    }
    if (!win.__mfNative.onAnalysisError) {
      win.__mfNative.onAnalysisError = (id, err) => jobs.get(id)?.onError?.(err);
    }

    const jobId = `point_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this._activeNativeJobId = jobId;

    return new Promise((resolve) => {
      jobs.set(jobId, {
        onProgress: (ev) => {
          if (!onFrameTracked || !ev) return;
          const pt = {
            frame: ev.frame ?? startF,
            x: ev.x ?? targetX,
            y: ev.y ?? targetY,
            z: 0,
            scale: 1,
            rotation: 0,
            rotX: 0,
            rotY: 0,
            score: ev.score ?? 1,
            coasting: Boolean(ev.coasting)
          };
          onFrameTracked(ev.pct ?? 0, pt, ev.count ?? 1);
        },
        onComplete: (payload) => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          if (!payload || !Array.isArray(payload.points) || payload.points.length === 0) {
            resolve(null);
            return;
          }
          const rawPoints = payload.points.slice().sort((a, b) => a.frame - b.frame);
          const points = smoothTrackedPoints(rawPoints, startF, 0.55);
          const avgScore = points.reduce((acc, p) => acc + (p.score || 0), 0) / Math.max(1, points.length);
          const coastedFrames = points.filter((p) => p.coasting).length;
          resolve({
            sourceLayerId: videoLayer.id,
            anchorFrame: startF,
            startFrame: points[0]?.frame ?? startF,
            endFrame: points[points.length - 1]?.frame ?? startF,
            avgConfidence: Number(avgScore.toFixed(2)),
            colorLockUsed: false,
            colorSignature: null,
            coastedFrames,
            nativeAnalyzed: true,
            usedProxyAnalysis: Boolean(payload.usedProxy),
            points
          });
        },
        onError: () => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          resolve(null);
        }
      });

      const started = bridge.startNativePointTrackAnalysis(JSON.stringify({
        jobId,
        mediaId: mediaItem.id || '',
        fileName: mediaItem.fileName || '',
        proxyFileName: (mediaItem.proxyStatus === 'ready' && mediaItem.proxyFileName) ? mediaItem.proxyFileName : '',
        aw,
        ah,
        projWidth: project.width,
        projHeight: project.height,
        analysisScale,
        projScaleX,
        projOffsetX,
        projScaleY,
        projOffsetY,
        anchorFrame: startF,
        targetX,
        targetY,
        direction,
        patchR: clamp(Math.round(patchRadiusProj * analysisScale), 6, 20),
        searchR: clamp(Math.round(searchRadiusProj * analysisScale), 12, 48),
        trackScale,
        trackTilt3D,
        minConfidence: Math.min(0.48, minConfidence),
        maxCoastFrames,
        sampleSpecs
      }));

      if (!started) {
        jobs.delete(jobId);
        if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
        resolve(null);
      }
    });
  }

  /**
   * Tracks a target point in 3D space (X left/right, Y up/down, Depth Z forward/backward + optional planar tilt/roll)
   * across frames on a source video/visual layer. Coordinates targetX/targetY are in Project Space (center = 0,0).
   */
  async trackLayer({
    project,
    videoLayer,
    mediaMap,
    anchorFrame,
    targetX,
    targetY,
    direction = 'forward', // 'forward' | 'backward' | 'both'
    patchRadiusProj = 28,
    searchRadiusProj = 95,
    trackScale = true,
    trackTilt3D = true,
    colorLock = 'auto', // 'auto' | 'on' | 'off'
    minConfidence = 0.50,
    maxCoastFrames = 8,
    onFrameTracked
  }) {
    this.cancelled = false;
    const startF = clamp(Math.round(anchorFrame), videoLayer.startFrame, videoLayer.endFrame);

    if (videoLayer?.type === 'video' && colorLock !== 'on') {
      const nativeRes = await this._tryTrackPointNative({
        project,
        videoLayer,
        mediaMap,
        anchorFrame: startF,
        targetX,
        targetY,
        direction,
        patchRadiusProj,
        searchRadiusProj,
        trackScale,
        trackTilt3D,
        minConfidence,
        maxCoastFrames,
        onFrameTracked
      });
      if (nativeRes) return nativeRes;
    }

    const analysisScale = Math.min(0.45, 320 / Math.max(project.width, project.height));
    const aw = Math.max(120, Math.round(project.width * analysisScale));
    const ah = Math.max(90, Math.round(project.height * analysisScale));
    const canvas = document.createElement('canvas');
    canvas.width = aw;
    canvas.height = ah;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const captureFrame = async (f) => {
      await this.renderer.seekVideosForFrame(project, f, mediaMap, true, {
        targetLayerId: videoLayer.id,
        preferProxy: true
      });
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, aw, ah);

      const drawable = this.renderer.resolveLayerDrawable(videoLayer, f, project.fps || 30, mediaMap);
      if (!drawable) return null;

      const tf = KeyframeEngine.getTransformAtFrame(videoLayer, f);
      ctx.save();
      ctx.scale(analysisScale, analysisScale);
      ctx.translate(project.width / 2 + tf.x, project.height / 2 + tf.y);
      ctx.rotate((tf.rotation * Math.PI) / 180);
      ctx.scale(tf.scaleX, tf.scaleY);
      ctx.translate(-tf.anchorX, -tf.anchorY);
      ctx.drawImage(drawable.el, -drawable.w / 2, -drawable.h / 2, drawable.w, drawable.h);
      ctx.restore();

      const img = ctx.getImageData(0, 0, aw, ah);
      return {
        rgba: img.data,
        gray: extractGrayscale(img.data, aw, ah)
      };
    };

    return this.trackFrameSequence({
      sourceLayerId: videoLayer.id,
      width: aw,
      height: ah,
      projWidth: project.width,
      projHeight: project.height,
      analysisScale,
      startFrame: startF,
      minFrame: videoLayer.startFrame,
      maxFrame: videoLayer.endFrame,
      direction,
      targetX,
      targetY,
      patchRadius: clamp(Math.round(patchRadiusProj * analysisScale), 6, 20),
      searchRadius: clamp(Math.round(searchRadiusProj * analysisScale), 12, 48),
      trackScale,
      trackTilt3D,
      colorLock,
      minConfidence,
      maxCoastFrames,
      captureFrame,
      onFrameTracked,
      yieldEvery: 2
    });
  }

  /**
   * Core frame-buffer 3D + HSV Color-Lock + Occlusion-Coasting tracker.
   * Separated from DOM Canvas rasterization so both UI playback and headless tests share exact tracker logic.
   */
  async trackFrameSequence({
    sourceLayerId = null,
    width,
    height,
    projWidth = width,
    projHeight = height,
    analysisScale = 1,
    startFrame,
    minFrame,
    maxFrame,
    direction = 'forward',
    targetX = 0,
    targetY = 0,
    patchRadius = 10,
    searchRadius = 24,
    trackScale = true,
    trackTilt3D = true,
    colorLock = 'auto',
    minConfidence = 0.50,
    maxCoastFrames = 8,
    captureFrame,
    onFrameTracked,
    yieldEvery = 0
  }) {
    this.cancelled = false;

    const aw = width;
    const ah = height;
    const fovRad = (45 * Math.PI) / 180;
    const camDist = (projHeight / 2) / Math.tan(fovRad / 2);

    const toAnalysisX = (px) => (projWidth / 2 + px) * analysisScale;
    const toAnalysisY = (py) => (projHeight / 2 + py) * analysisScale;
    const toProjX = (ax) => ax / analysisScale - projWidth / 2;
    const toProjY = (ay) => ay / analysisScale - projHeight / 2;

    const patchR = clamp(Math.round(patchRadius), 4, 24);
    const searchR = clamp(Math.round(searchRadius), 8, 64);
    const satOffset = Math.max(8, Math.round(patchR * 0.8));
    const satPatchR = Math.max(5, Math.round(patchR * 0.65));

    const startF = clamp(Math.round(startFrame), minFrame, maxFrame);
    const anchorBuf = await captureFrame(startF);
    if (!anchorBuf?.gray) {
      throw new Error('Video frame not ready for tracking. Wait for video preview to load.');
    }

    const ax0 = toAnalysisX(targetX);
    const ay0 = toAnalysisY(targetY);
    const anchorTpl = extractTemplatePatch(anchorBuf.gray, aw, ah, ax0, ay0, patchR);
    const anchorColorSig = anchorBuf.rgba
      ? extractColorSignature(anchorBuf.rgba, aw, ah, ax0, ay0, patchR)
      : { valid: false, hex: '#FFFFFF', chromaContrast: 0 };

    const useColorLock =
      colorLock === 'on'
        ? Boolean(anchorColorSig.valid)
        : colorLock === 'off'
          ? false
          : Boolean(anchorColorSig.valid);

    if (anchorTpl.stdNorm < 5 && !(useColorLock && anchorColorSig.valid)) {
      throw new Error('Target area lacks contrast/detail. Aim at a distinct landmark (sign, line, corner, or colored mark).');
    }

    const baseColorWeight = useColorLock
      ? (colorLock === 'on'
        ? clamp(0.42 + anchorColorSig.chromaContrast * 0.30, 0.42, 0.72)
        : clamp(0.32 + anchorColorSig.chromaContrast * 0.30, 0.32, 0.62))
      : 0;

    const anchorSatR = trackTilt3D && ax0 + satOffset < aw - 4
      ? extractTemplatePatch(anchorBuf.gray, aw, ah, ax0 + satOffset, ay0, satPatchR)
      : null;
    const anchorSatB = trackTilt3D && ay0 + satOffset < ah - 4
      ? extractTemplatePatch(anchorBuf.gray, aw, ah, ax0, ay0 + satOffset, satPatchR)
      : null;

    const pointMap = new Map();
    pointMap.set(startF, {
      frame: startF,
      x: Number(targetX.toFixed(1)),
      y: Number(targetY.toFixed(1)),
      z: 0,
      scale: 1.0,
      rotation: 0,
      rotX: 0,
      rotY: 0,
      score: 1.0,
      colorScore: useColorLock ? 1.0 : 0,
      coasting: false
    });

    const totalSteps =
      direction === 'forward'
        ? Math.max(1, maxFrame - startF)
        : direction === 'backward'
          ? Math.max(1, startF - minFrame)
          : Math.max(1, maxFrame - minFrame);
    let completedSteps = 0;
    let coastedFrames = 0;

    const runSweep = async (stepDir) => {
      let curTpl = anchorTpl;
      let curSatR = anchorSatR && anchorSatR.stdNorm >= 4 ? anchorSatR : null;
      let curSatB = anchorSatB && anchorSatB.stdNorm >= 4 ? anchorSatB : null;
      let satVecR = { x: satOffset, y: 0 };
      let satVecB = { x: 0, y: satOffset };
      let orientState = { rotation: 0, rotX: 0, rotY: 0 };

      let curAx = ax0;
      let curAy = ay0;
      let curScale = 1.0;
      let prevStepScale = 1.0;
      let vx = 0;
      let vy = 0;
      let coastStreak = 0;
      let framesSinceRefresh = 0;
      let prevGray = null;

      const limitFrame = stepDir > 0 ? maxFrame : minFrame;
      for (let f = startF + stepDir; stepDir > 0 ? f <= limitFrame : f >= limitFrame; f += stepDir) {
        if (this.cancelled) break;

        const frameBuf = await captureFrame(f);
        if (!frameBuf?.gray) break;
        const { gray, rgba } = frameBuf;

        // Expansion-aware prediction for approaching/receding walking camera footage
        const radialBoost = prevStepScale > 1.004 ? 1.08 : 1.0;
        const predAx = clamp(curAx + vx * radialBoost, 2, aw - 3);
        const predAy = clamp(curAy + vy * radialBoost, 2, ah - 3);
        const effSearchR = clamp(
          Math.round(searchR + Math.hypot(vx, vy) * (1.45 + coastStreak * 0.28) + coastStreak * 2),
          searchR,
          Math.max(searchR, Math.round(aw * 0.34))
        );
        const colorOpts = useColorLock && rgba
          ? { rgba, chromaProfile: anchorColorSig, colorWeight: baseColorWeight }
          : null;
        const match = matchTemplateCoarseToFine(curTpl, gray, aw, ah, predAx, predAy, effSearchR, trackScale, colorOpts);

        const edgeMargin = 4;
        const hitEdge =
          match.x <= edgeMargin ||
          match.x >= aw - edgeMargin ||
          match.y <= edgeMargin ||
          match.y >= ah - edgeMargin;
        const nearEdge =
          predAx <= aw * 0.08 || predAx >= aw * 0.92 || predAy <= ah * 0.08 || predAy >= ah * 0.92;

        // Forward-backward consistency guard when score is moderate or displacement is large
        let fwdBackFailed = false;
        const stepJumpDist = Math.hypot(match.x - predAx, match.y - predAy);
        if (prevGray && match.score >= minConfidence && (match.score < 0.74 || stepJumpDist > Math.max(9, patchR * 0.6))) {
          const backPatchR = Math.max(4, Math.round(patchR * 0.75));
          const curPatch = extractTemplatePatch(gray, aw, ah, match.x, match.y, backPatchR);
          if (curPatch.stdNorm >= 4) {
            const backMatch = matchTemplateCoarseToFine(curPatch, prevGray, aw, ah, curAx, curAy, Math.min(20, effSearchR), false, null);
            const fbErr = Math.hypot(backMatch.x - curAx, backMatch.y - curAy);
            if (fbErr > Math.max(6, patchR * 0.45) && match.score < 0.80) {
              fwdBackFailed = true;
            }
          }
        }

        const isLowConf = fwdBackFailed || match.score < minConfidence || (useColorLock && anchorColorSig.chromaContrast >= 0.25 && (match.colorScore || 0) < 0.12 && match.znccScore < 0.85);

        if (isLowConf) {
          // Occlusion Coast Mode: predict position/depth briefly without corrupting frozen template & color lock
          const canCoast = !nearEdge && coastStreak < maxCoastFrames && (pointMap.size >= 2 || maxCoastFrames > 0);
          if (canCoast) {
            coastStreak++;
            coastedFrames++;
            curAx = predAx;
            curAy = predAy;
            curScale = clamp(curScale * prevStepScale, 0.35, 4.5);
            const depthZ = camDist * (1 - 1 / curScale);
            const coastPt = {
              frame: f,
              x: Number(toProjX(curAx).toFixed(1)),
              y: Number(toProjY(curAy).toFixed(1)),
              z: Number(depthZ.toFixed(1)),
              scale: Number(curScale.toFixed(3)),
              rotation: orientState.rotation,
              rotX: orientState.rotX,
              rotY: orientState.rotY,
              score: Number(Math.max(0, match.score).toFixed(2)),
              colorScore: Number((match.colorScore || 0).toFixed(2)),
              coasting: true
            };
            pointMap.set(f, coastPt);
            completedSteps++;
            if (onFrameTracked) {
              const pct = Math.min(99, Math.round((completedSteps / totalSteps) * 100));
              onFrameTracked(pct, coastPt, pointMap.size);
            }
            prevGray = gray;
            if (yieldEvery > 0 && completedSteps % yieldEvery === 0) {
              await new Promise((r) => setTimeout(r, 0));
            }
            continue;
          }

          // Permanent loss or edge exit -> extrapolate brief pass-by exit if moving toward frame border
          const speed = Math.hypot(vx, vy);
          if (speed >= 1.0 && (hitEdge || nearEdge || predAx < aw * 0.16 || predAx > aw * 0.84 || predAy < ah * 0.16 || predAy > ah * 0.84)) {
            for (let ex = 0; ex < 2; ex++) {
              const exFrame = f + ex * stepDir;
              if (exFrame > maxFrame || exFrame < minFrame) break;
              const accel = 1 + 0.08 * (ex + 1);
              const exAx = curAx + vx * (ex + 1) * accel;
              const exAy = curAy + vy * (ex + 1) * accel;
              const exScale = clamp(curScale * Math.pow(prevStepScale || 1, ex + 1), 0.35, 4.5);
              const exZ = camDist * (1 - 1 / exScale);
              pointMap.set(exFrame, {
                frame: exFrame,
                x: Number(toProjX(exAx).toFixed(1)),
                y: Number(toProjY(exAy).toFixed(1)),
                z: Number(exZ.toFixed(1)),
                scale: Number(exScale.toFixed(3)),
                rotation: orientState.rotation,
                rotX: orientState.rotX,
                rotY: orientState.rotY,
                score: Number(Math.max(0, match.score).toFixed(2)),
                extrapolated: true
              });
            }
          }
          break;
        }

        const wasCoasting = coastStreak > 0;
        coastStreak = 0;

        // Re-acquiring after coasting uses faster velocity blend; steady lock smooths footstep jitter
        const velBlend = wasCoasting ? 0.85 : 0.65;
        vx = vx * (1 - velBlend) + (match.x - curAx) * velBlend;
        vy = vy * (1 - velBlend) + (match.y - curAy) * velBlend;
        curAx = match.x;
        curAy = match.y;
        const rawStepScale = clamp(match.relScale || 1.0, 0.93, 1.09);
        const stepScale = prevStepScale * 0.25 + rawStepScale * 0.75;
        prevStepScale = stepScale;

        // Track satellite patches to measure 3D planar roll/tilt & reinforce depth expansion
        if (trackTilt3D && curSatR && curSatB) {
          const predRx = clamp(curAx + satVecR.x * stepScale, 2, aw - 3);
          const predRy = clamp(curAy + satVecR.y * stepScale, 2, ah - 3);
          const predBx = clamp(curAx + satVecB.x * stepScale, 2, aw - 3);
          const predBy = clamp(curAy + satVecB.y * stepScale, 2, ah - 3);
          const mR = matchTemplateCoarseToFine(curSatR, gray, aw, ah, predRx, predRy, 8, false);
          const mB = matchTemplateCoarseToFine(curSatB, gray, aw, ah, predBx, predBy, 8, false);

          if (mR.score >= 0.65 && mB.score >= 0.65) {
            satVecR = { x: mR.x - curAx, y: mR.y - curAy };
            satVecB = { x: mB.x - curAx, y: mB.y - curAy };
            orientState = solvePlanar3DOrientation(satVecR, satVecB, satOffset, orientState);
            if (mR.score >= 0.80) {
              const refR = extractTemplatePatch(gray, aw, ah, mR.x, mR.y, satPatchR);
              if (refR.stdNorm >= 4) curSatR = refR;
            }
            if (mB.score >= 0.80) {
              const refB = extractTemplatePatch(gray, aw, ah, mB.x, mB.y, satPatchR);
              if (refB.stdNorm >= 4) curSatB = refB;
            }
          }
        }

        curScale = clamp(curScale * stepScale, 0.35, 4.5);
        const depthZ = camDist * (1 - 1 / curScale);

        framesSinceRefresh++;
        const colorConsistent = !useColorLock || (match.colorScore || 0) >= 0.45;
        if (match.score >= 0.80 && colorConsistent && framesSinceRefresh >= 2) {
          const anchorCheckScore = anchorTpl.stdNorm >= 6
            ? evalZNCCAt(anchorTpl, gray, aw, ah, curAx, curAy, clamp(curScale, 0.65, 1.5))
            : 1.0;
          if (anchorCheckScore >= 0.45) {
            const refreshed = extractTemplatePatch(gray, aw, ah, curAx, curAy, patchR);
            if (refreshed.stdNorm >= 5) {
              curTpl = refreshed;
              framesSinceRefresh = 0;
            }
          }
        }

        const pt = {
          frame: f,
          x: Number(toProjX(curAx).toFixed(1)),
          y: Number(toProjY(curAy).toFixed(1)),
          z: Number(depthZ.toFixed(1)),
          scale: Number(curScale.toFixed(3)),
          rotation: orientState.rotation,
          rotX: orientState.rotX,
          rotY: orientState.rotY,
          score: Number(match.score.toFixed(2)),
          colorScore: Number((match.colorScore || 0).toFixed(2)),
          coasting: false
        };
        pointMap.set(f, pt);

        completedSteps++;
        if (onFrameTracked) {
          const pct = Math.min(99, Math.round((completedSteps / totalSteps) * 100));
          onFrameTracked(pct, pt, pointMap.size);
        }

        prevGray = gray;
        if (hitEdge) break;

        if (yieldEvery > 0 && completedSteps % yieldEvery === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    };

    if (direction === 'forward' || direction === 'both') {
      await runSweep(1);
    }
    if (!this.cancelled && (direction === 'backward' || direction === 'both')) {
      await runSweep(-1);
    }

    const rawPoints = Array.from(pointMap.values()).sort((a, b) => a.frame - b.frame);
    const points = smoothTrackedPoints(rawPoints, startF, 0.55);
    const avgScore =
      points.length > 0
        ? points.reduce((acc, p) => acc + (p.score || 0), 0) / points.length
        : 0;

    return {
      sourceLayerId,
      anchorFrame: startF,
      startFrame: points[0]?.frame ?? startF,
      endFrame: points[points.length - 1]?.frame ?? startF,
      avgConfidence: Number(avgScore.toFixed(2)),
      colorLockUsed: useColorLock,
      colorSignature: anchorColorSig.valid ? { hex: anchorColorSig.hex, hue: anchorColorSig.hue, sat: anchorColorSig.sat } : null,
      coastedFrames,
      points
    };
  }

  /**
   * Converts tracked 3D motion points into real editable keyframes on targetLayer,
   * supporting X/Y panning, approach Scale or true WebGL Depth Z, 3D planar tilt/roll, and auto-exit trim/fade.
   */
  static applyTrackToLayer(targetLayer, trackResult, options = {}) {
    if (!targetLayer || !trackResult?.points?.length) return false;
    const {
      offsetX = 0,
      offsetY = 0,
      applyScale = true,
      use3DDepth = false,
      applyTilt3D = false,
      autoTrim = true,
      maxEndFrame = null,
      projWidth = 1080,
      projHeight = 1920,
      exitedEdge = Boolean(trackResult?.exitedEdge),
      exitMode = 'passBy' // 'passBy' | 'fadeTrim' | 'slideTrim' | 'none'
    } = options;

    const pts = trackResult.points;
    const firstF = pts[0].frame;
    const lastF = pts[pts.length - 1].frame;

    targetLayer.keyframes = {
      ...(targetLayer.keyframes || {}),
      x: [],
      y: [],
      ...(use3DDepth ? { z: [] } : { z: [] }),
      ...(applyScale && !use3DDepth ? { scaleX: [], scaleY: [] } : {}),
      ...(applyTilt3D ? { rotation: [], rotX: [], rotY: [] } : {})
    };
    if (!use3DDepth) {
      delete targetLayer.keyframes.z;
    }

    const baseSX = targetLayer.transform?.scaleX ?? 1;
    const baseSY = targetLayer.transform?.scaleY ?? 1;
    const baseZ = targetLayer.transform?.z ?? 0;
    const baseRot = targetLayer.transform?.rotation ?? 0;
    const baseRotX = targetLayer.transform?.rotX ?? 0;
    const baseRotY = targetLayer.transform?.rotY ?? 0;
    const halfW = Math.max(64, Number(projWidth) || 1080) * 0.5;
    const halfH = Math.max(64, Number(projHeight) || 1920) * 0.5;

    for (const pt of pts) {
      const sc = Math.max(0.15, Number(pt.scale) || 1);
      if (use3DDepth) {
        // Place at true 3D depth Z so perspective scales automatically and camera orbit produces 3D parallax
        const wx = (pt.x + offsetX * sc) / sc;
        const wy = (pt.y + offsetY * sc) / sc;
        KeyframeEngine.setKeyframe(targetLayer, 'x', pt.frame, Number(wx.toFixed(1)), 'linear');
        KeyframeEngine.setKeyframe(targetLayer, 'y', pt.frame, Number(wy.toFixed(1)), 'linear');
        KeyframeEngine.setKeyframe(targetLayer, 'z', pt.frame, Number((baseZ + (pt.z || 0)).toFixed(1)), 'linear');
      } else {
        const effScale = applyScale ? sc : 1;
        KeyframeEngine.setKeyframe(targetLayer, 'x', pt.frame, Number((pt.x + offsetX * effScale).toFixed(1)), 'linear');
        KeyframeEngine.setKeyframe(targetLayer, 'y', pt.frame, Number((pt.y + offsetY * effScale).toFixed(1)), 'linear');
        if (applyScale) {
          KeyframeEngine.setKeyframe(targetLayer, 'scaleX', pt.frame, Number((baseSX * sc).toFixed(3)), 'linear');
          KeyframeEngine.setKeyframe(targetLayer, 'scaleY', pt.frame, Number((baseSY * sc).toFixed(3)), 'linear');
        }
      }

      if (applyTilt3D) {
        KeyframeEngine.setKeyframe(targetLayer, 'rotation', pt.frame, Number((baseRot + (pt.rotation || 0)).toFixed(1)), 'linear');
        KeyframeEngine.setKeyframe(targetLayer, 'rotX', pt.frame, Number((baseRotX + (pt.rotX || 0)).toFixed(1)), 'linear');
        KeyframeEngine.setKeyframe(targetLayer, 'rotY', pt.frame, Number((baseRotY + (pt.rotY || 0)).toFixed(1)), 'linear');
      }
    }

    let finalEndF = lastF;
    if (autoTrim && lastF > firstF) {
      targetLayer.startFrame = firstF;
      targetLayer.endFrame = lastF;
    }

    const span = Math.max(1, lastF - firstF);
    const applySmoothFadeOut = (fadeStartF, fadeEndF) => {
      targetLayer.keyframes.opacity = [];
      const baseOp = targetLayer.transform?.opacity ?? 1;
      const clampedStart = Math.max(firstF, Math.round(fadeStartF));
      const clampedEnd = Math.max(clampedStart + 2, Math.round(fadeEndF));
      const midF = Math.round(clampedStart + (clampedEnd - clampedStart) * 0.58);
      KeyframeEngine.setKeyframe(targetLayer, 'opacity', clampedStart, baseOp, 'smooth');
      if (midF > clampedStart && midF < clampedEnd) {
        KeyframeEngine.setKeyframe(targetLayer, 'opacity', midF, Number((baseOp * 0.45).toFixed(3)), 'smooth');
      }
      KeyframeEngine.setKeyframe(targetLayer, 'opacity', clampedEnd, 0, 'linear');
    };

    // Estimate clean exit velocity from non-coasting samples (avoiding border-stalled last 1-2 samples)
    const computeExitMotion = () => {
      const solid = pts.filter((p) => !p.coasting);
      const src = solid.length >= 2 ? solid : pts;
      const pEnd = src[src.length - 1];
      const endIdx = src.length - 1;
      const startIdx = Math.max(0, endIdx - Math.min(10, Math.max(3, Math.round(src.length * 0.25))));
      const pStart = src[startIdx];
      const df = Math.max(1, pEnd.frame - pStart.frame);
      const vx = (pEnd.x - pStart.x) / df;
      const vy = (pEnd.y - pStart.y) / df;
      const scStart = Math.max(0.2, Number(pStart.scale) || 1);
      const scEnd = Math.max(0.2, Number(pEnd.scale) || 1);
      const scaleRate = clamp(Math.pow(scEnd / scStart, 1 / df), 0.985, 1.055);
      return { pLast: pts[pts.length - 1], vx, vy, lastSc: Math.max(0.2, Number(pts[pts.length - 1].scale) || 1), scaleRate };
    };

    // Estimate outward normal toward the nearest canvas border so stalled border points exit cleanly off-screen
    const computeNearestBorderDir = (px, py) => {
      const dLeft = Math.abs(px - (-halfW));
      const dRight = Math.abs(halfW - px);
      const dTop = Math.abs(py - (-halfH));
      const dBottom = Math.abs(halfH - py);
      const m = Math.min(dLeft, dRight, dTop, dBottom);
      if (m === dTop) return { dx: 0, dy: -1, edge: 'top' };
      if (m === dBottom) return { dx: 0, dy: 1, edge: 'bottom' };
      if (m === dLeft) return { dx: -1, dy: 0, edge: 'left' };
      return { dx: 1, dy: 0, edge: 'right' };
    };

    if (exitMode === 'passBy' && pts.length >= 2 && span >= 4) {
      const { pLast, vx, vy, lastSc, scaleRate } = computeExitMotion();
      const rawTail = clamp(Math.round(span * 0.25), 10, 24);
      const availTail = maxEndFrame != null ? Math.max(0, Math.round(maxEndFrame) - lastF) : rawTail;
      const tailFrames = Math.min(rawTail, availTail);
      finalEndF = lastF + tailFrames;

      const nearCanvasEdge = exitedEdge ||
        Math.abs(pLast.x) >= halfW * 0.74 ||
        Math.abs(pLast.y) >= halfH * 0.74;

      if (tailFrames >= 2) {
        const lastX = KeyframeEngine.getValueAtFrame(targetLayer, 'x', lastF, pLast.x);
        const lastY = KeyframeEngine.getValueAtFrame(targetLayer, 'y', lastF, pLast.y);
        const lastZ = use3DDepth ? KeyframeEngine.getValueAtFrame(targetLayer, 'z', lastF, baseZ + (pLast.z || 0)) : 0;
        const speed = Math.hypot(vx, vy);
        const borderDir = computeNearestBorderDir(pLast.x, pLast.y);
        const passScaleRate = scaleRate > 1.002 ? scaleRate : 1.012;
        const finalSc = clamp(lastSc * Math.pow(passScaleRate, tailFrames), 0.25, 6.0);

        let effVx = vx;
        let effVy = vy;
        if (speed < 0.8) {
          const fallbackSpeed = Math.max(6.0, Math.min(halfW, halfH) * 0.025);
          effVx = borderDir.dx * fallbackSpeed;
          effVy = borderDir.dy * fallbackSpeed;
        } else if (nearCanvasEdge) {
          // Ensure velocity never stalls or rebounds inward against the border
          const dotOut = vx * borderDir.dx + vy * borderDir.dy;
          if (dotOut < 1.5) {
            const boost = Math.max(5.0, speed * 0.85);
            effVx = vx + borderDir.dx * boost;
            effVy = vy + borderDir.dy * boost;
          }
        }

        // Guarantee full off-screen clearance (including scaled text bounding size) when exiting an edge
        const estLayerHalfW = Math.max(120, (Number(targetLayer.width) || 320) * 0.5 * baseSX * finalSc);
        const estLayerHalfH = Math.max(70, (Number(targetLayer.height) || Number(targetLayer.textProps?.fontSize) * 1.8 || 120) * 0.5 * baseSY * finalSc);
        const endAccel = 1 + 0.045 * tailFrames;
        let targetEndScreenX = pLast.x + offsetX * finalSc + effVx * tailFrames * endAccel;
        let targetEndScreenY = pLast.y + offsetY * finalSc + effVy * tailFrames * endAccel;

        if (nearCanvasEdge) {
          if (borderDir.edge === 'top' || effVy < -1.0) {
            const clearTopY = -halfH - estLayerHalfH - 48;
            if (borderDir.edge === 'top' && targetEndScreenY > clearTopY) {
              targetEndScreenY = clearTopY;
            }
          }
          if (borderDir.edge === 'bottom' || effVy > 1.0) {
            const clearBotY = halfH + estLayerHalfH + 48;
            if (borderDir.edge === 'bottom' && targetEndScreenY < clearBotY) {
              targetEndScreenY = clearBotY;
            }
          }
          if (borderDir.edge === 'left' || effVx < -1.0) {
            const clearLeftX = -halfW - estLayerHalfW - 48;
            if (borderDir.edge === 'left' && targetEndScreenX > clearLeftX) {
              targetEndScreenX = clearLeftX;
            }
          }
          if (borderDir.edge === 'right' || effVx > 1.0) {
            const clearRightX = halfW + estLayerHalfW + 48;
            if (borderDir.edge === 'right' && targetEndScreenX < clearRightX) {
              targetEndScreenX = clearRightX;
            }
          }
        }

        const startScreenX = use3DDepth ? (pLast.x + offsetX * lastSc) : lastX;
        const startScreenY = use3DDepth ? (pLast.y + offsetY * lastSc) : lastY;
        const totalDx = targetEndScreenX - startScreenX;
        const totalDy = targetEndScreenY - startScreenY;

        const midT = Math.max(1, Math.round(tailFrames * 0.5));
        for (const t of [midT, tailFrames]) {
          const kfFrame = lastF + t;
          const frac = t / tailFrames;
          const easeFrac = frac * (0.72 + 0.28 * frac);
          const curSc = clamp(lastSc * Math.pow(passScaleRate, t), 0.25, 6.0);
          const pScreenX = startScreenX + totalDx * easeFrac;
          const pScreenY = startScreenY + totalDy * easeFrac;
          if (use3DDepth) {
            const wx = pScreenX / curSc;
            const wy = pScreenY / curSc;
            const camDist = halfH / Math.tan((22.5 * Math.PI) / 180);
            const zAtT = baseZ + camDist * (1 - 1 / curSc);
            KeyframeEngine.setKeyframe(targetLayer, 'x', kfFrame, Number(wx.toFixed(1)), 'linear');
            KeyframeEngine.setKeyframe(targetLayer, 'y', kfFrame, Number(wy.toFixed(1)), 'linear');
            KeyframeEngine.setKeyframe(targetLayer, 'z', kfFrame, Number((Number.isFinite(zAtT) ? zAtT : lastZ).toFixed(1)), 'linear');
          } else {
            KeyframeEngine.setKeyframe(targetLayer, 'x', kfFrame, Number(pScreenX.toFixed(1)), 'linear');
            KeyframeEngine.setKeyframe(targetLayer, 'y', kfFrame, Number(pScreenY.toFixed(1)), 'linear');
            if (applyScale) {
              KeyframeEngine.setKeyframe(targetLayer, 'scaleX', kfFrame, Number((baseSX * curSc).toFixed(3)), 'linear');
              KeyframeEngine.setKeyframe(targetLayer, 'scaleY', kfFrame, Number((baseSY * curSc).toFixed(3)), 'linear');
            }
          }
        }
        if (autoTrim) targetLayer.endFrame = finalEndF;
      }

      const totalVisibleSpan = finalEndF - firstF;
      const minFade = totalVisibleSpan >= 12 ? 12 : Math.min(6, Math.max(1, totalVisibleSpan - 1));
      const fadeFrames = tailFrames >= 4
        ? clamp(Math.round(tailFrames * 0.85), minFade, Math.min(24, totalVisibleSpan))
        : clamp(Math.round(span * 0.22), minFade, Math.min(18, totalVisibleSpan));
      applySmoothFadeOut(finalEndF - fadeFrames, finalEndF);
    } else if (exitMode === 'fadeTrim' && span >= 6) {
      const fadeFrames = clamp(Math.round(span * 0.35), Math.min(10, span - 1), 32);
      applySmoothFadeOut(lastF - fadeFrames, lastF);
    } else if (exitMode === 'slideTrim' && pts.length >= 2 && span >= 6) {
      const { pLast, vx, vy, lastSc, scaleRate } = computeExitMotion();
      const rawTail = clamp(Math.round(span * 0.25), 8, 20);
      const availTail = maxEndFrame != null ? Math.max(0, Math.round(maxEndFrame) - lastF) : rawTail;
      const exitSpan = Math.min(rawTail, availTail);
      const slideEndF = lastF + exitSpan;
      const mag = Math.hypot(vx, vy);
      const borderDir = computeNearestBorderDir(pLast.x, pLast.y);
      const dirX = mag > 0.6 ? vx / mag : borderDir.dx;
      const dirY = mag > 0.6 ? vy / mag : borderDir.dy;
      const extraDist = Math.max(halfH * 0.45, mag * exitSpan * 2.2);
      const lastX = KeyframeEngine.getValueAtFrame(targetLayer, 'x', lastF, pLast.x);
      const lastY = KeyframeEngine.getValueAtFrame(targetLayer, 'y', lastF, pLast.y);
      if (exitSpan >= 2) {
        KeyframeEngine.setKeyframe(targetLayer, 'x', slideEndF, Number((lastX + dirX * extraDist).toFixed(1)), 'easeIn');
        KeyframeEngine.setKeyframe(targetLayer, 'y', slideEndF, Number((lastY + dirY * extraDist).toFixed(1)), 'easeIn');
        if (applyScale && !use3DDepth) {
          const endSc = clamp(lastSc * Math.pow(scaleRate, exitSpan), 0.25, 6.0);
          KeyframeEngine.setKeyframe(targetLayer, 'scaleX', slideEndF, Number((baseSX * endSc).toFixed(3)), 'easeIn');
          KeyframeEngine.setKeyframe(targetLayer, 'scaleY', slideEndF, Number((baseSY * endSc).toFixed(3)), 'easeIn');
        }
      }
      const fadeSpan = Math.max(exitSpan, Math.min(16, Math.round(span * 0.3)));
      applySmoothFadeOut(slideEndF - fadeSpan, slideEndF);
      if (autoTrim) targetLayer.endFrame = slideEndF;
    }

    targetLayer.pinnedSourceLayerId = trackResult.sourceLayerId;
    return true;
  }

  async _tryTrackSceneNative({
    project,
    videoLayer,
    mediaMap,
    startF,
    endF,
    effStep,
    targetPointsPerFrame,
    maxTotalTracks,
    minTrackFrames,
    onFrameAnalyzed
  }) {
    const win = globalThis.window;
    const bridge = win?.AndroidBridge;
    if (!bridge?.startNativeSceneTrackAnalysis || videoLayer?.type !== 'video') return null;

    const mediaItem = mediaMap?.get?.(videoLayer.mediaId);
    if (!mediaItem?.fileName) return null;

    // Require static rotation/keyframe/3D-tilt layer placement so direct video Y-plane coords stay 1:1 exact
    const kf = videoLayer.keyframes || {};
    const hasAnimatedTf = (kf.x?.length || 0) > 1 || (kf.y?.length || 0) > 1 ||
      (kf.z?.length || 0) > 1 ||
      (kf.scaleX?.length || 0) > 1 || (kf.scaleY?.length || 0) > 1 ||
      (kf.rotation?.length || 0) > 1 || (kf.rotX?.length || 0) > 1 || (kf.rotY?.length || 0) > 1 ||
      (kf.anchorX?.length || 0) > 1 || (kf.anchorY?.length || 0) > 1;
    if (hasAnimatedTf) return null;

    const tf = KeyframeEngine.getTransformAtFrame(videoLayer, startF);
    if (
      Math.abs(tf.rotation || 0) > 0.05 ||
      Math.abs(tf.rotX || 0) > 0.05 ||
      Math.abs(tf.rotY || 0) > 0.05 ||
      Math.abs(tf.z || 0) > 1
    ) {
      return null;
    }

    const fps = Math.max(1, project.fps || 30);
    const drawable = this.renderer?.resolveLayerDrawable?.(videoLayer, startF, fps, mediaMap);
    const drawableW = Math.max(64, drawable?.w || videoLayer.width || mediaItem.width || project.width || 1280);
    const drawableH = Math.max(64, drawable?.h || videoLayer.height || mediaItem.height || project.height || 720);

    const effScaleX = (tf.scaleX || 1) * (videoLayer.flipX ? -1 : 1);
    const effScaleY = (tf.scaleY || 1) * (videoLayer.flipY ? -1 : 1);
    const dispW = Math.max(64, drawableW * Math.abs(effScaleX));
    const dispH = Math.max(64, drawableH * Math.abs(effScaleY));
    const analysisScale = Math.min(0.65, 512 / Math.max(dispW, dispH));
    const aw = clamp(Math.round(drawableW * analysisScale), 160, 640);
    const ah = clamp(Math.round(drawableH * analysisScale), 120, 640);

    const projScaleX = (drawableW * effScaleX) / aw;
    const projOffsetX = -0.5 * drawableW * effScaleX - (tf.anchorX || 0) * effScaleX + (tf.x || 0);
    const projScaleY = (drawableH * effScaleY) / ah;
    const projOffsetY = -0.5 * drawableH * effScaleY - (tf.anchorY || 0) * effScaleY + (tf.y || 0);

    const sampleSpecs = [];
    const baseSrc = videoLayer.mediaOffsetFrames || 0;
    const spanSrc = TimelineEngine.integrateSpeedCurveSourceFrames(
      videoLayer,
      Math.max(1, (videoLayer.endFrame || 0) - (videoLayer.startFrame || 0))
    );
    const pushFrameSpec = (f) => {
      const localF = Math.max(0, f - (videoLayer.startFrame || 0));
      const elapsedSrc = TimelineEngine.integrateSpeedCurveSourceFrames(videoLayer, localF);
      const srcFrame = videoLayer.reversed
        ? Math.max(0, baseSrc + spanSrc - elapsedSrc)
        : Math.max(0, baseSrc + elapsedSrc);
      sampleSpecs.push({ frame: f, srcSec: Math.max(0, srcFrame / fps) });
    };
    for (let f = startF; f <= endF; f += effStep) {
      pushFrameSpec(f);
    }
    if (sampleSpecs.length === 0 || sampleSpecs[sampleSpecs.length - 1].frame !== endF) {
      pushFrameSpec(endF);
    }

    if (!win.__mfNative) win.__mfNative = {};
    if (!(win.__mfNative._analysisJobs instanceof Map)) {
      win.__mfNative._analysisJobs = new Map();
    }
    const jobs = win.__mfNative._analysisJobs;
    if (!win.__mfNative.onAnalysisProgress) {
      win.__mfNative.onAnalysisProgress = (id, ev) => jobs.get(id)?.onProgress?.(ev);
    }
    if (!win.__mfNative.onAnalysisComplete) {
      win.__mfNative.onAnalysisComplete = (id, data) => jobs.get(id)?.onComplete?.(data);
    }
    if (!win.__mfNative.onAnalysisError) {
      win.__mfNative.onAnalysisError = (id, err) => jobs.get(id)?.onError?.(err);
    }

    const jobId = `scene_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this._activeNativeJobId = jobId;

    return new Promise((resolve) => {
      jobs.set(jobId, {
        onProgress: (ev) => {
          if (onFrameAnalyzed && ev) {
            onFrameAnalyzed(ev);
          }
        },
        onComplete: (payload) => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          if (this.cancelled) {
            resolve({
              version: 2,
              sourceLayerId: videoLayer.id,
              startFrame: startF,
              endFrame: endF,
              sampleStep: effStep,
              foe: { x: 0, y: 0 },
              avgConfidence: 0,
              tracks: []
            });
            return;
          }
          if (!payload || !Array.isArray(payload.tracks)) {
            resolve(null);
            return;
          }
          resolve(
            this._finalizeSceneTracks({
              kept: payload.tracks,
              sourceLayerId: videoLayer.id,
              startFrame: startF,
              endFrame: endF,
              step: effStep,
              projWidth: project.width,
              projHeight: project.height,
              extraMeta: {
                nativeAnalyzed: true,
                usedProxyAnalysis: Boolean(payload.usedProxy)
              }
            })
          );
        },
        onError: () => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          if (this.cancelled) {
            resolve({
              version: 2,
              sourceLayerId: videoLayer.id,
              startFrame: startF,
              endFrame: endF,
              sampleStep: effStep,
              foe: { x: 0, y: 0 },
              avgConfidence: 0,
              tracks: []
            });
          } else {
            resolve(null);
          }
        }
      });

      const started = bridge.startNativeSceneTrackAnalysis(JSON.stringify({
        jobId,
        mediaId: mediaItem.id || '',
        fileName: mediaItem.fileName || '',
        proxyFileName: (mediaItem.proxyStatus === 'ready' && mediaItem.proxyFileName) ? mediaItem.proxyFileName : '',
        aw,
        ah,
        projWidth: project.width,
        projHeight: project.height,
        analysisScale,
        projScaleX,
        projOffsetX,
        projScaleY,
        projOffsetY,
        startFrame: startF,
        endFrame: endF,
        targetPointsPerFrame,
        maxTotalTracks,
        minTrackFrames,
        sampleSpecs
      }));

      if (!started) {
        jobs.delete(jobId);
        if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
        resolve(null);
      }
    });
  }

  /**
   * Keyflow-style Automatic Multi-Point 3D Scene Camera Tracker on a timeline video layer.
   * Uses native Android MediaCodec Y-plane hardware decoding when available, with JS fallback.
   */
  async trackSceneLayer({
    project,
    videoLayer,
    mediaMap,
    sampleStep = null,
    targetPointsPerFrame = 12,
    maxTotalTracks = 48,
    minTrackFrames = 3,
    onFrameAnalyzed
  }) {
    this.cancelled = false;
    const startF = Math.max(0, Math.round(videoLayer.startFrame || 0));
    const endF = Math.max(startF, Math.round(videoLayer.endFrame || startF));
    const span = Math.max(1, endF - startF + 1);
    const effStep = sampleStep != null
      ? clamp(Math.round(sampleStep), 1, 6)
      : (span <= 450 ? 1 : span <= 900 ? 2 : 3);

    const nativeResult = await this._tryTrackSceneNative({
      project,
      videoLayer,
      mediaMap,
      startF,
      endF,
      effStep,
      targetPointsPerFrame,
      maxTotalTracks,
      minTrackFrames,
      onFrameAnalyzed
    });
    if (nativeResult) {
      return nativeResult;
    }

    const analysisScale = Math.min(0.4, 280 / Math.max(project.width, project.height));
    const aw = Math.max(120, Math.round(project.width * analysisScale));
    const ah = Math.max(84, Math.round(project.height * analysisScale));
    const canvas = document.createElement('canvas');
    canvas.width = aw;
    canvas.height = ah;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const captureFrame = async (f) => {
      await this.renderer.seekVideosForFrame(project, f, mediaMap, true, {
        targetLayerId: videoLayer.id,
        preferProxy: true
      });
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, aw, ah);

      const drawable = this.renderer.resolveLayerDrawable(videoLayer, f, project.fps || 30, mediaMap);
      if (!drawable) return null;

      const tf = KeyframeEngine.getTransformAtFrame(videoLayer, f);
      const flipSX = videoLayer.flipX ? -1 : 1;
      const flipSY = videoLayer.flipY ? -1 : 1;
      ctx.save();
      ctx.scale(analysisScale, analysisScale);
      ctx.translate(project.width / 2 + tf.x, project.height / 2 + tf.y);
      ctx.rotate((tf.rotation * Math.PI) / 180);
      ctx.scale(tf.scaleX * flipSX, tf.scaleY * flipSY);
      ctx.translate(-tf.anchorX, -tf.anchorY);
      ctx.drawImage(drawable.el, -drawable.w / 2, -drawable.h / 2, drawable.w, drawable.h);
      ctx.restore();

      const img = ctx.getImageData(0, 0, aw, ah);
      return {
        rgba: img.data,
        gray: extractGrayscale(img.data, aw, ah)
      };
    };

    return this.trackSceneSequence({
      sourceLayerId: videoLayer.id,
      width: aw,
      height: ah,
      projWidth: project.width,
      projHeight: project.height,
      analysisScale,
      startFrame: startF,
      endFrame: endF,
      sampleStep: effStep,
      targetPointsPerFrame,
      maxTotalTracks,
      minTrackFrames,
      captureFrame,
      onFrameAnalyzed,
      yieldEvery: 1
    });
  }

  /**
   * Core multi-point X feature detector & tracker across a frame sequence.
   * Produces persistent track lifespans so every frame shows 1..12+ X points with wall perspective.
   */
  async trackSceneSequence({
    sourceLayerId = null,
    width,
    height,
    projWidth = width,
    projHeight = height,
    analysisScale = 1,
    startFrame = 0,
    endFrame = 0,
    sampleStep = 1,
    targetPointsPerFrame = 12,
    maxTotalTracks = 48,
    minTrackFrames = 3,
    patchRadius = 8,
    searchRadius = 22,
    minConfidence = 0.48,
    captureFrame,
    onFrameAnalyzed,
    yieldEvery = 0
  }) {
    this.cancelled = false;
    const aw = width;
    const ah = height;
    const step = clamp(Math.round(sampleStep || 1), 1, 8);
    const patchR = clamp(Math.round(patchRadius), 5, 16);
    const searchR = clamp(Math.round(searchRadius), 10, 44);
    const targetPerFrame = clamp(Math.round(targetPointsPerFrame), 4, 20);
    const fovRad = (45 * Math.PI) / 180;
    const camDist = (projHeight / 2) / Math.tan(fovRad / 2);

    const toProjX = (ax) => ax / analysisScale - projWidth / 2;
    const toProjY = (ay) => ay / analysisScale - projHeight / 2;

    const framesToSample = [];
    for (let f = startFrame; f <= endFrame; f += step) {
      framesToSample.push(f);
    }
    if (framesToSample[framesToSample.length - 1] !== endFrame) {
      framesToSample.push(endFrame);
    }

    const totalSampleFrames = Math.max(1, framesToSample.length);
    const activeTracks = [];
    const finishedTracks = [];
    let nextSeqId = 1;
    let totalTracksSpawned = 0;
    const startedAtMs = Date.now();

    const spawnNewTracks = (frameNum, buf, budgetCount) => {
      if (budgetCount <= 0 || totalTracksSpawned >= maxTotalTracks) return;
      const existingCoords = activeTracks.map((t) => ({ x: t.curAx, y: t.curAy }));
      const detected = detectSceneFeatures(buf.gray, buf.rgba, aw, ah, existingCoords, {
        maxPoints: Math.min(budgetCount, maxTotalTracks - totalTracksSpawned),
        minDist: Math.max(12, Math.min(aw, ah) * 0.115),
        minCornerScore: 70
      });

      for (const feat of detected) {
        const tpl = extractTemplatePatch(buf.gray, aw, ah, feat.x, feat.y, patchR);
        if (tpl.stdNorm < 3.5) continue;
        const px = Number(toProjX(feat.x).toFixed(1));
        const py = Number(toProjY(feat.y).toFixed(1));
        const id = `trk_x_${nextSeqId++}`;
        totalTracksSpawned++;
        activeTracks.push({
          id,
          label: `X${totalTracksSpawned}`,
          anchorTpl: tpl,
          tpl,
          curAx: feat.x,
          curAy: feat.y,
          vx: 0,
          vy: 0,
          curScale: 1.0,
          prevStepScale: 1.0,
          colorHex: feat.colorHex || '#A3FF12',
          coastStreak: 0,
          refreshCounter: 0,
          exitedEdge: false,
          points: [
            {
              frame: frameNum,
              x: px,
              y: py,
              z: 0,
              scale: 1.0,
              rotation: 0,
              rotX: 0,
              rotY: 0,
              score: 1.0,
              coasting: false
            }
          ]
        });
      }
    };

    let prevSceneGray = null;
    for (let sIdx = 0; sIdx < framesToSample.length; sIdx++) {
      if (this.cancelled) break;
      const f = framesToSample[sIdx];
      const buf = await captureFrame(f);
      if (!buf?.gray) continue;

      if (sIdx === 0) {
        spawnNewTracks(f, buf, targetPerFrame);
      } else {
        const prevFrame = framesToSample[sIdx - 1];
        const frameDelta = Math.max(1, f - prevFrame);
        const keepActive = [];

        for (const trk of activeTracks) {
          const radialBoost = trk.prevStepScale > 1.004 ? 1.08 : 1.0;
          const predX = clamp(trk.curAx + trk.vx * frameDelta * radialBoost, 2, aw - 3);
          const predY = clamp(trk.curAy + trk.vy * frameDelta * radialBoost, 2, ah - 3);
          const effSearchR = clamp(
            Math.round(searchR + Math.hypot(trk.vx, trk.vy) * frameDelta * 1.35 + trk.coastStreak * 2),
            searchR,
            Math.max(searchR, Math.round(aw * 0.32))
          );

          const match = matchTemplateCoarseToFine(trk.tpl, buf.gray, aw, ah, predX, predY, effSearchR, true, null);
          const edgeMargin = 4;
          const hitEdge =
            match.x <= edgeMargin ||
            match.x >= aw - edgeMargin ||
            match.y <= edgeMargin ||
            match.y >= ah - edgeMargin;
          const nearEdge =
            predX <= aw * 0.06 || predX >= aw * 0.94 || predY <= ah * 0.06 || predY >= ah * 0.94;

          let sceneFwdBackFailed = false;
          const sceneJumpDist = Math.hypot(match.x - predX, match.y - predY);
          if (prevSceneGray && match.score >= minConfidence && (match.score < 0.76 || sceneJumpDist > Math.max(8, patchR * 0.5))) {
            const bpR = Math.max(4, Math.round(patchR * 0.75));
            const cp = extractTemplatePatch(buf.gray, aw, ah, match.x, match.y, bpR);
            if (cp.stdNorm >= 4) {
              const bm = matchTemplateCoarseToFine(cp, prevSceneGray, aw, ah, trk.curAx, trk.curAy, Math.min(18, effSearchR), false, null);
              if (Math.hypot(bm.x - trk.curAx, bm.y - trk.curAy) > Math.max(6, patchR * 0.45) && match.score < 0.80) {
                sceneFwdBackFailed = true;
              }
            }
          }

          if (sceneFwdBackFailed || match.score < minConfidence) {
            if (!nearEdge && trk.coastStreak < 2) {
              trk.coastStreak++;
              trk.curAx = predX;
              trk.curAy = predY;
              trk.curScale = clamp(trk.curScale * Math.pow(trk.prevStepScale, frameDelta), 0.35, 4.5);
              const depthZ = camDist * (1 - 1 / trk.curScale);
              trk.points.push({
                frame: f,
                x: Number(toProjX(trk.curAx).toFixed(1)),
                y: Number(toProjY(trk.curAy).toFixed(1)),
                z: Number(depthZ.toFixed(1)),
                scale: Number(trk.curScale.toFixed(3)),
                rotation: 0,
                rotX: 0,
                rotY: 0,
                score: Number(Math.max(0, match.score).toFixed(2)),
                coasting: true
              });
              keepActive.push(trk);
            } else {
              trk.exitedEdge = hitEdge || nearEdge;
              finishedTracks.push(trk);
            }
            continue;
          }

          trk.coastStreak = 0;
          const stepVx = (match.x - trk.curAx) / frameDelta;
          const stepVy = (match.y - trk.curAy) / frameDelta;
          trk.vx = trk.vx * 0.35 + stepVx * 0.65;
          trk.vy = trk.vy * 0.35 + stepVy * 0.65;
          trk.curAx = match.x;
          trk.curAy = match.y;

          const rawStepScale = clamp(match.relScale || 1.0, 0.92, 1.12);
          const perFrameScale = Math.pow(rawStepScale, 1 / frameDelta);
          trk.prevStepScale = trk.prevStepScale * 0.3 + perFrameScale * 0.7;
          trk.curScale = clamp(trk.curScale * rawStepScale, 0.35, 4.5);
          const depthZ = camDist * (1 - 1 / trk.curScale);

          trk.refreshCounter++;
          if (match.score >= 0.80 && trk.refreshCounter >= 2) {
            const anchorOk = trk.anchorTpl && trk.anchorTpl.stdNorm >= 5
              ? evalZNCCAt(trk.anchorTpl, buf.gray, aw, ah, trk.curAx, trk.curAy, clamp(trk.curScale, 0.7, 1.45)) >= 0.48
              : true;
            if (anchorOk) {
              const ref = extractTemplatePatch(buf.gray, aw, ah, trk.curAx, trk.curAy, patchR);
              if (ref.stdNorm >= 4) {
                trk.tpl = ref;
                trk.refreshCounter = 0;
              }
            }
          }

          trk.points.push({
            frame: f,
            x: Number(toProjX(trk.curAx).toFixed(1)),
            y: Number(toProjY(trk.curAy).toFixed(1)),
            z: Number(depthZ.toFixed(1)),
            scale: Number(trk.curScale.toFixed(3)),
            rotation: 0,
            rotX: 0,
            rotY: 0,
            score: Number(match.score.toFixed(2)),
            coasting: false
          });

          if (hitEdge) {
            trk.exitedEdge = true;
            finishedTracks.push(trk);
          } else {
            keepActive.push(trk);
          }
        }

        activeTracks.length = 0;
        activeTracks.push(...keepActive);

        // Reseed fresh X points whenever roadside features exit so every frame retains 1..12+ X markers
        if (activeTracks.length < targetPerFrame && sIdx < framesToSample.length - 1) {
          spawnNewTracks(f, buf, targetPerFrame - activeTracks.length);
        }
      }
      prevSceneGray = buf.gray;

      if (onFrameAnalyzed) {
        const pct = Math.min(99, Math.round(((sIdx + 1) / totalSampleFrames) * 100));
        const elapsedMs = Math.max(1, Date.now() - startedAtMs);
        const estRemainingMs = sIdx > 0 ? Math.round((elapsedMs / (sIdx + 1)) * (totalSampleFrames - (sIdx + 1))) : 0;
        const previewPoints = activeTracks.map((t) => {
          const lp = t.points[t.points.length - 1];
          return { id: t.id, label: t.label, x: lp.x, y: lp.y, score: lp.score, colorHex: t.colorHex };
        });
        onFrameAnalyzed({
          pct,
          frame: f,
          startFrame,
          endFrame,
          sampleIndex: sIdx + 1,
          totalSampleFrames,
          activeCount: activeTracks.length,
          totalTracks: finishedTracks.length + activeTracks.length,
          etaMs: estRemainingMs,
          previewPoints
        });
      }

      if (yieldEvery > 0 && (sIdx + 1) % yieldEvery === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const allRaw = [...finishedTracks, ...activeTracks];
    const minSampleCount = Math.min(minTrackFrames, Math.max(2, framesToSample.length));
    let kept = allRaw.filter((t) => t.points.length >= minSampleCount);
    if (kept.length === 0 && allRaw.length > 0) {
      kept = [...allRaw].sort((a, b) => b.points.length - a.points.length).slice(0, 8);
    }

    return this._finalizeSceneTracks({
      kept,
      sourceLayerId,
      startFrame,
      endFrame,
      step,
      projWidth,
      projHeight
    });
  }

  _finalizeSceneTracks({
    kept,
    sourceLayerId,
    startFrame,
    endFrame,
    step,
    projWidth,
    projHeight,
    extraMeta = null
  }) {
    // Smooth, interpolate across every integer frame, and strip temporary template buffers
    const rawPreTracks = kept.map((t, idx) => {
      const smoothed = smoothTrackedPoints(t.points, t.points[0]?.frame ?? startFrame, 0.28);
      const densePts = interpolateSceneTrackPoints(smoothed);
      const avgScore = densePts.reduce((acc, p) => acc + (p.score || 0), 0) / Math.max(1, densePts.length);
      return {
        id: t.id || `trk_x_${idx + 1}`,
        label: `X${idx + 1}`,
        startFrame: densePts[0]?.frame ?? startFrame,
        endFrame: densePts[densePts.length - 1]?.frame ?? endFrame,
        avgConfidence: Number(avgScore.toFixed(2)),
        exitedEdge: Boolean(t.exitedEdge),
        colorHex: t.colorHex || '#A3FF12',
        points: densePts
      };
    });
    const preTracks = estimateSceneTracksScale(rawPreTracks, projWidth, projHeight);

    const foe = estimateFocusOfExpansion(preTracks, projWidth, projHeight);
    const tracks = preTracks.map((t) => {
      const surf = solveSurfaceOrientationForTrack(t, preTracks, projWidth, projHeight, foe);
      const orient = surf.suggestedOrientation;
      return {
        ...t,
        surfaceHint: surf.surfaceHint,
        suggestedOrientation: orient,
        points: t.points.map((pt) => ({
          ...pt,
          rotX: orient.rotX,
          rotY: orient.rotY,
          rotation: Number(((Number(pt.rotation) || 0) + (orient.rotation || 0)).toFixed(2))
        }))
      };
    });

    const avgConfidence = tracks.length > 0
      ? Number((tracks.reduce((acc, t) => acc + (t.avgConfidence || 0), 0) / tracks.length).toFixed(2))
      : 0;

    return {
      version: 2,
      sourceLayerId,
      startFrame,
      endFrame,
      sampleStep: step,
      foe,
      avgConfidence,
      ...(extraMeta || {}),
      tracks
    };
  }

  /**
   * Pins a target layer (e.g. Text or Sticker) to a specific discovered X marker from sceneTrackData,
   * automatically applying 3D perspective wall orientation and pass-by disappearance keyframes.
   */
  static applySceneTrackToLayer(targetLayer, sceneTrack, trackItem, options = {}) {
    if (!targetLayer || !trackItem?.points?.length) return false;
    const {
      surfaceMode = 'auto',
      customTilt = null,
      offsetX = 0,
      offsetY = 0,
      applyScale = true,
      use3DDepth = true,
      autoTrim = true,
      maxEndFrame = null,
      projWidth = 1080,
      projHeight = 1920,
      exitMode = 'passBy'
    } = options;

    // Enrich legacy cached flat-scale tracks on the fly if multi-point scene data is available
    let effectiveItem = trackItem;
    if (Array.isArray(sceneTrack?.tracks) && sceneTrack.tracks.length >= 2) {
      const enriched = estimateSceneTracksScale(sceneTrack.tracks, projWidth, projHeight);
      const matched = enriched.find((t) => t && t.id === trackItem.id);
      if (matched) effectiveItem = matched;
    }

    const orient = resolveSurfaceOrientation(surfaceMode, effectiveItem, customTilt);
    const normalizedTrack = {
      sourceLayerId: sceneTrack?.sourceLayerId || targetLayer.pinnedSourceLayerId,
      anchorFrame: effectiveItem.startFrame,
      startFrame: effectiveItem.startFrame,
      endFrame: effectiveItem.endFrame,
      exitedEdge: Boolean(effectiveItem.exitedEdge),
      avgConfidence: effectiveItem.avgConfidence || 0.9,
      points: effectiveItem.points.map((pt) => ({
        ...pt,
        rotX: orient.rotX,
        rotY: orient.rotY,
        rotation: Number(((Number(pt.rotation) || 0) + (orient.rotation || 0)).toFixed(2))
      }))
    };

    const ok = TrackerEngine.applyTrackToLayer(targetLayer, normalizedTrack, {
      offsetX,
      offsetY,
      applyScale,
      use3DDepth,
      applyTilt3D: true,
      autoTrim,
      maxEndFrame,
      projWidth,
      projHeight,
      exitedEdge: Boolean(effectiveItem.exitedEdge),
      exitMode
    });
    if (ok) {
      targetLayer.pinnedSceneTrackId = trackItem.id;
      targetLayer.pinnedSurfaceMode = surfaceMode;
      targetLayer.pinnedOffsetX = Number(offsetX) || 0;
      targetLayer.pinnedOffsetY = Number(offsetY) || 0;
      targetLayer.pinnedExitMode = exitMode;
    }
    return ok;
  }

  _ensureNativeJobMap() {
    const win = globalThis.window;
    if (!win) return null;
    if (!win.__mfNative) win.__mfNative = {};
    if (!(win.__mfNative._analysisJobs instanceof Map)) {
      win.__mfNative._analysisJobs = new Map();
    }
    const jobs = win.__mfNative._analysisJobs;
    if (!win.__mfNative.onAnalysisProgress) {
      win.__mfNative.onAnalysisProgress = (id, ev) => jobs.get(id)?.onProgress?.(ev);
    }
    if (!win.__mfNative.onAnalysisComplete) {
      win.__mfNative.onAnalysisComplete = (id, data) => jobs.get(id)?.onComplete?.(data);
    }
    if (!win.__mfNative.onAnalysisError) {
      win.__mfNative.onAnalysisError = (id, err) => jobs.get(id)?.onError?.(err);
    }
    return jobs;
  }

  _buildNativeProjectionParams(project, videoLayer, mediaItem, refFrame, targetAw = 224) {
    const fps = Math.max(1, project.fps || 30);
    const drawableInit = this.renderer?.resolveLayerDrawable?.(videoLayer, refFrame, fps, new Map(mediaItem ? [[mediaItem.id, mediaItem]] : []));
    const srcW = Math.max(64, drawableInit?.w || Number(videoLayer?.width) || Number(mediaItem?.width) || project.width || 1280);
    const srcH = Math.max(64, drawableInit?.h || Number(videoLayer?.height) || Number(mediaItem?.height) || project.height || 720);
    const aw = clamp(Math.round(targetAw), 120, 512);
    const ah = clamp(Math.round((srcH / srcW) * aw), 84, 512);
    const tf = KeyframeEngine.getTransformAtFrame(videoLayer, refFrame);
    const effScaleX = (Number(tf?.scaleX) || 1) * (videoLayer.flipX ? -1 : 1);
    const effScaleY = (Number(tf?.scaleY) || 1) * (videoLayer.flipY ? -1 : 1);
    const cx = Number(tf?.x) || 0;
    const cy = Number(tf?.y) || 0;
    const ax = Number(tf?.anchorX) || 0;
    const ay = Number(tf?.anchorY) || 0;
    const projScaleX = (srcW * effScaleX) / aw;
    const projScaleY = (srcH * effScaleY) / ah;
    const projOffsetX = -0.5 * srcW * effScaleX - ax * effScaleX + cx;
    const projOffsetY = -0.5 * srcH * effScaleY - ay * effScaleY + cy;
    return {
      aw,
      ah,
      srcW,
      srcH,
      fps,
      projWidth: project.width || 1080,
      projHeight: project.height || 1920,
      analysisScale: aw / Math.max(1, project.width || 1080),
      projScaleX,
      projOffsetX,
      projScaleY,
      projOffsetY
    };
  }

  _computeSourceSecAtFrame(videoLayer, frame, fps, mediaItem) {
    if (this.renderer?._computeVideoTargetTime) {
      return Math.max(0, Number(this.renderer._computeVideoTargetTime(videoLayer, frame, fps, null, mediaItem)) || 0);
    }
    const localF = Math.max(0, frame - (videoLayer.startFrame || 0));
    const baseSrc = videoLayer.mediaOffsetFrames || 0;
    const elapsedSrc = TimelineEngine.integrateSpeedCurveSourceFrames
      ? TimelineEngine.integrateSpeedCurveSourceFrames(videoLayer, localF)
      : localF;
    return Math.max(0, (baseSrc + elapsedSrc) / Math.max(1, fps));
  }

  _buildSampleSpecs(videoLayer, project, mediaItem, anchorFrame, maxSamples = 140) {
    const fps = Math.max(1, project.fps || 30);
    const startF = Math.max(0, Math.round(videoLayer.startFrame || 0));
    const endF = Math.max(startF + 1, Math.round(videoLayer.endFrame || startF + 1));
    const span = endF - startF;
    const step = Math.max(1, Math.ceil(span / maxSamples));
    const frameSet = new Set();
    for (let f = startF; f <= endF; f += step) frameSet.add(f);
    frameSet.add(endF);
    const clampedAnchor = clamp(Math.round(anchorFrame ?? startF), startF, endF);
    frameSet.add(clampedAnchor);
    const sorted = Array.from(frameSet).sort((a, b) => a - b);
    return {
      startF,
      endF,
      step,
      anchorFrame: clampedAnchor,
      sampleSpecs: sorted.map((f) => ({
        frame: f,
        srcSec: this._computeSourceSecAtFrame(videoLayer, f, fps, mediaItem)
      }))
    };
  }

  /**
   * Detects strong feature points (X markers) on a single video frame at proxy resolution.
   * Uses native OpenCV goodFeaturesToTrack when running in Android APK, with JS fallback.
   */
  async detectFrameFeatures({ project, videoLayer, mediaMap, frame, maxPoints = 28 }) {
    if (!project || !videoLayer || videoLayer.type !== 'video') {
      throw new Error('Pilih layer video terlebih dahulu.');
    }
    const mediaItem = mediaMap?.get(videoLayer.mediaId);
    const fNum = clamp(Math.round(frame ?? videoLayer.startFrame ?? 0), Math.round(videoLayer.startFrame || 0), Math.round(videoLayer.endFrame || 0));
    const meta = this._buildNativeProjectionParams(project, videoLayer, mediaItem, fNum, 480);
    const srcSec = this._computeSourceSecAtFrame(videoLayer, fNum, meta.fps, mediaItem);

    const bridge = globalThis.window?.AndroidBridge;
    const jobs = this._ensureNativeJobMap();
    if (bridge?.startNativeDetectFeatures && jobs && mediaItem?.fileName) {
      const jobId = `det_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const nativeRes = await new Promise((resolve) => {
        jobs.set(jobId, {
          onComplete: (payload) => {
            jobs.delete(jobId);
            resolve(payload || null);
          },
          onError: () => {
            jobs.delete(jobId);
            resolve(null);
          }
        });
        const ok = bridge.startNativeDetectFeatures(JSON.stringify({
          jobId,
          mediaId: mediaItem.id || '',
          fileName: mediaItem.fileName || '',
          proxyFileName: (mediaItem.proxyStatus === 'ready' && mediaItem.proxyFileName) ? mediaItem.proxyFileName : '',
          frame: fNum,
          srcSec,
          maxPoints,
          ...meta
        }));
        if (!ok) {
          jobs.delete(jobId);
          resolve(null);
        }
      });
      if (nativeRes && Array.isArray(nativeRes.points) && nativeRes.points.length > 0) {
        return {
          frame: fNum,
          engine: nativeRes.engine || 'opencv',
          usedProxy: Boolean(nativeRes.usedProxy),
          points: nativeRes.points
        };
      }
    }

    // JS fallback using current video frame gradient peaks
    const canvas = document.createElement('canvas');
    canvas.width = meta.aw;
    canvas.height = meta.ah;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const vid = this.renderer?.getVideoElement?.(mediaItem, mediaItem?.proxyStatus === 'ready' ? mediaItem.proxyUrl : null);
    if (!vid) {
      return { frame: fNum, engine: 'js', usedProxy: false, points: [] };
    }
    ctx.drawImage(vid, 0, 0, meta.aw, meta.ah);
    const gray = extractGrayscale(ctx.getImageData(0, 0, meta.aw, meta.ah).data, meta.aw, meta.ah);
    const margin = Math.max(8, Math.round(Math.min(meta.aw, meta.ah) * 0.08));
    const scored = [];
    for (let y = margin; y < meta.ah - margin; y += 4) {
      for (let x = margin; x < meta.aw - margin; x += 4) {
        const gx = gray[y * meta.aw + (x + 1)] - gray[y * meta.aw + (x - 1)];
        const gy = gray[(y + 1) * meta.aw + x] - gray[(y - 1) * meta.aw + x];
        const s = Math.min(gx * gx, gy * gy) + 0.1 * (gx * gx + gy * gy);
        if (s > 120) scored.push({ x, y, s });
      }
    }
    scored.sort((a, b) => b.s - a.s);
    const minD = Math.max(10, Math.min(meta.aw, meta.ah) * 0.09);
    const kept = [];
    for (const c of scored) {
      if (kept.length >= maxPoints) break;
      if (kept.some((k) => Math.hypot(k.x - c.x, k.y - c.y) < minD)) continue;
      kept.push(c);
    }
    return {
      frame: fNum,
      engine: 'js',
      usedProxy: Boolean(mediaItem?.proxyStatus === 'ready'),
      points: kept.map((c, idx) => ({
        id: `cand_${fNum}_${idx + 1}`,
        label: `X${idx + 1}`,
        x: Number((c.x * meta.projScaleX + meta.projOffsetX).toFixed(1)),
        y: Number((c.y * meta.projScaleY + meta.projOffsetY).toFixed(1)),
        score: Number(((kept.length - idx) / Math.max(1, kept.length)).toFixed(2)),
        colorHex: '#A3FF12'
      }))
    };
  }

  /**
   * Tracks multiple user-selected X feature points simultaneously forward, backward, or both
   * using OpenCV Pyramidal LK with forward-backward consistency check.
   */
  async trackMultiPoints({
    project,
    videoLayer,
    mediaMap,
    anchorFrame,
    seeds = [],
    direction = 'both',
    onProgress
  }) {
    if (!project || !videoLayer || videoLayer.type !== 'video') {
      throw new Error('Pilih layer video terlebih dahulu.');
    }
    if (!Array.isArray(seeds) || seeds.length === 0) {
      throw new Error('Pilih minimal 1 titik X untuk dilacak.');
    }
    this.cancelled = false;
    const mediaItem = mediaMap?.get(videoLayer.mediaId);
    const specInfo = this._buildSampleSpecs(videoLayer, project, mediaItem, anchorFrame, 240);
    const sampleCount = specInfo.sampleSpecs?.length || 0;
    const targetAw = sampleCount <= 120 ? 448 : sampleCount <= 190 ? 384 : 336;
    const meta = this._buildNativeProjectionParams(project, videoLayer, mediaItem, specInfo.anchorFrame, targetAw);

    const bridge = globalThis.window?.AndroidBridge;
    const jobs = this._ensureNativeJobMap();
    if (!bridge?.startNativeMultiPointTrackAnalysis || !jobs || !mediaItem?.fileName) {
      throw new Error('OpenCV multi-point tracker membutuhkan native Android runtime.');
    }

    const jobId = `mpt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this._activeNativeJobId = jobId;

    const payload = await new Promise((resolve, reject) => {
      jobs.set(jobId, {
        onProgress: (ev) => {
          if (onProgress && ev) onProgress(ev);
        },
        onComplete: (data) => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          resolve(data);
        },
        onError: (err) => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          reject(new Error(String(err || 'Multi-point tracking gagal')));
        }
      });
      const ok = bridge.startNativeMultiPointTrackAnalysis(JSON.stringify({
        jobId,
        mediaId: mediaItem.id || '',
        fileName: mediaItem.fileName || '',
        proxyFileName: (mediaItem.proxyStatus === 'ready' && mediaItem.proxyFileName) ? mediaItem.proxyFileName : '',
        anchorFrame: specInfo.anchorFrame,
        direction,
        seeds: seeds.map((s, idx) => ({
          id: s.id || `x_${Date.now()}_${idx + 1}`,
          label: s.label || `X${idx + 1}`,
          x: Number(s.x) || 0,
          y: Number(s.y) || 0,
          colorHex: s.colorHex || '#A3FF12'
        })),
        sampleSpecs: specInfo.sampleSpecs,
        ...meta
      }));
      if (!ok) {
        jobs.delete(jobId);
        if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
        reject(new Error('Gagal memulai job native multi-point tracker'));
      }
    });

    const rawTracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
    const rawFormatted = rawTracks
      .filter((t) => Array.isArray(t.points) && t.points.length >= 1)
      .map((t, idx) => {
        const sorted = [...t.points].sort((a, b) => a.frame - b.frame);
        const smoothed = smoothTrackedPoints(sorted, specInfo.anchorFrame, 0.22);
        const pts = interpolateSceneTrackPoints(smoothed);
        const avgConf = pts.reduce((acc, p) => acc + (Number(p.score) || 0.8), 0) / Math.max(1, pts.length);
        return {
          id: t.id || `mx_${idx + 1}`,
          label: t.label || `X${idx + 1}`,
          colorHex: t.colorHex || '#A3FF12',
          exitedEdge: Boolean(t.exitedEdge),
          surfaceHint: 'front',
          startFrame: pts[0].frame,
          endFrame: pts[pts.length - 1].frame,
          avgConfidence: Number(avgConf.toFixed(2)),
          points: pts
        };
      });
    const formatted = estimateSceneTracksScale(rawFormatted, project.width || 1080, project.height || 1920);

    const sceneData = {
      sourceLayerId: videoLayer.id,
      anchorFrame: specInfo.anchorFrame,
      startFrame: specInfo.startF,
      endFrame: specInfo.endF,
      sampleStep: specInfo.step,
      direction,
      engine: payload?.engine || 'opencv',
      usedProxyAnalysis: Boolean(payload?.usedProxy),
      avgConfidence: formatted.length
        ? Number((formatted.reduce((a, t) => a + t.avgConfidence, 0) / formatted.length).toFixed(2))
        : 0,
      tracks: formatted
    };
    videoLayer.sceneTrackData = sceneData;
    return sceneData;
  }

  /**
   * Planar 4-corner perspective surface tracker powered by OpenCV findHomography (RANSAC).
   * Stores cached result in `videoLayer.planarTrackData` so playback never re-analyzes.
   */
  async trackPlanarSurface({
    project,
    videoLayer,
    mediaMap,
    anchorFrame,
    corners,
    direction = 'both',
    onProgress
  }) {
    if (!project || !videoLayer || videoLayer.type !== 'video') {
      throw new Error('Pilih layer video terlebih dahulu.');
    }
    if (!Array.isArray(corners) || corners.length !== 4) {
      throw new Error('Planar tracking membutuhkan 4 sudut (TL, TR, BR, BL).');
    }
    this.cancelled = false;
    const mediaItem = mediaMap?.get(videoLayer.mediaId);
    const specInfo = this._buildSampleSpecs(videoLayer, project, mediaItem, anchorFrame, 240);
    const sampleCount = specInfo.sampleSpecs?.length || 0;
    const targetAw = sampleCount <= 120 ? 448 : sampleCount <= 190 ? 384 : 336;
    const meta = this._buildNativeProjectionParams(project, videoLayer, mediaItem, specInfo.anchorFrame, targetAw);

    const bridge = globalThis.window?.AndroidBridge;
    const jobs = this._ensureNativeJobMap();
    if (!bridge?.startNativePlanarTrackAnalysis || !jobs || !mediaItem?.fileName) {
      throw new Error('OpenCV planar tracker membutuhkan native Android runtime.');
    }

    const jobId = `pln_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this._activeNativeJobId = jobId;

    const payload = await new Promise((resolve, reject) => {
      jobs.set(jobId, {
        onProgress: (ev) => {
          if (onProgress && ev) onProgress(ev);
        },
        onComplete: (data) => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          resolve(data);
        },
        onError: (err) => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          reject(new Error(String(err || 'Planar tracking gagal')));
        }
      });
      const ok = bridge.startNativePlanarTrackAnalysis(JSON.stringify({
        jobId,
        mediaId: mediaItem.id || '',
        fileName: mediaItem.fileName || '',
        proxyFileName: (mediaItem.proxyStatus === 'ready' && mediaItem.proxyFileName) ? mediaItem.proxyFileName : '',
        anchorFrame: specInfo.anchorFrame,
        direction,
        corners: corners.map((c) => ({ x: Number(c.x) || 0, y: Number(c.y) || 0 })),
        sampleSpecs: specInfo.sampleSpecs,
        ...meta
      }));
      if (!ok) {
        jobs.delete(jobId);
        if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
        reject(new Error('Gagal memulai job native planar tracker'));
      }
    });

    const frames = Array.isArray(payload?.frames)
      ? [...payload.frames].sort((a, b) => a.frame - b.frame)
      : [];
    if (!frames.length) {
      throw new Error('Tidak ada frame planar yang berhasil dilacak.');
    }
    const avgScore = frames.reduce((a, f) => a + (Number(f.score) || 0), 0) / frames.length;
    const planarData = {
      sourceLayerId: videoLayer.id,
      anchorFrame: specInfo.anchorFrame,
      startFrame: frames[0].frame,
      endFrame: frames[frames.length - 1].frame,
      direction,
      engine: payload?.engine || 'opencv',
      usedProxyAnalysis: Boolean(payload?.usedProxy),
      avgConfidence: Number(avgScore.toFixed(2)),
      frames
    };
    videoLayer.planarTrackData = planarData;
    return planarData;
  }

  /**
   * Pins any Text, Sticker, or Image layer to a cached planar surface track.
   * Rendering uses exact 4x4 projective homography in both Native GLES preview & export.
   */
  static applyPlanarTrackToLayer(targetLayer, srcLayer, planarData, options = {}) {
    if (!targetLayer || !srcLayer || !planarData?.frames?.length) return false;
    const startFrame = Number(planarData.startFrame ?? srcLayer.startFrame ?? 0);
    const endFrame = Number(planarData.endFrame ?? srcLayer.endFrame ?? startFrame + 60);
    targetLayer.planarPin = {
      sourceLayerId: srcLayer.id,
      startFrame,
      endFrame,
      inset: clamp(Number(options.inset ?? 0), -0.35, 0.35)
    };
    if (options.autoTrim !== false) {
      targetLayer.startFrame = Math.max(0, startFrame);
      targetLayer.endFrame = Math.max(targetLayer.startFrame + 1, endFrame);
    }
    return true;
  }
}

/**
 * Interpolates 4 planar corners [TL, TR, BR, BL] in project space for any playback frame
 * directly from cached `planarTrackData` (O(log N), zero re-analysis).
 */
export function getPlanarCornersAtFrame(planarData, frame) {
  const list = planarData?.frames;
  if (!Array.isArray(list) || list.length === 0) return null;
  if (frame <= list[0].frame) return list[0].corners || null;
  const last = list[list.length - 1];
  if (frame >= last.frame) return last.corners || null;

  let lo = 0;
  let hi = list.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (list[mid].frame <= frame) lo = mid;
    else hi = mid;
  }
  const a = list[lo];
  const b = list[hi];
  if (!Array.isArray(a.corners) || !Array.isArray(b.corners) || a.corners.length !== 4 || b.corners.length !== 4) {
    return a.corners || b.corners || null;
  }
  const span = Math.max(1e-5, b.frame - a.frame);
  const t = clamp((frame - a.frame) / span, 0, 1);
  return [0, 1, 2, 3].map((i) => ({
    x: a.corners[i].x + (b.corners[i].x - a.corners[i].x) * t,
    y: a.corners[i].y + (b.corners[i].y - a.corners[i].y) * t
  }));
}

/**
 * Solves an 8-DOF 2D projective homography mapping the GL unit quad
 * [TL=(-0.5,+0.5), TR=(+0.5,+0.5), BR=(+0.5,-0.5), BL=(-0.5,-0.5)]
 * to destination 4 corners in GL world space (x, -y), and embeds it into a
 * column-major 4x4 projective matrix for hardware perspective-correct rendering
 * across NativeGpuPreviewView, DirectGlExportEngine, and WebGL preview.
 */
export function computePlanarHomographyMat4(cornersProj, { flipX = false, flipY = false, inset = 0 } = {}) {
  if (!Array.isArray(cornersProj) || cornersProj.length !== 4) return null;
  const hx = 0.5 * (1 - clamp(inset, -0.35, 0.35)) * (flipX ? -1 : 1);
  const hy = 0.5 * (1 - clamp(inset, -0.35, 0.35)) * (flipY ? -1 : 1);
  const src = [
    [-hx, +hy], // TL
    [+hx, +hy], // TR
    [+hx, -hy], // BR
    [-hx, -hy]  // BL
  ];
  const dst = cornersProj.map((c) => [Number(c.x) || 0, -(Number(c.y) || 0)]);

  // Build 8x9 augmented linear system A * h = b (h22 = 1)
  const M = Array.from({ length: 8 }, () => new Float64Array(9));
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = src[i];
    const [dx, dy] = dst[i];
    const r0 = i * 2;
    const r1 = r0 + 1;
    M[r0][0] = sx; M[r0][1] = sy; M[r0][2] = 1;
    M[r0][6] = -dx * sx; M[r0][7] = -dx * sy; M[r0][8] = dx;

    M[r1][3] = sx; M[r1][4] = sy; M[r1][5] = 1;
    M[r1][6] = -dy * sx; M[r1][7] = -dy * sy; M[r1][8] = dy;
  }

  // Gaussian elimination with partial pivoting
  for (let col = 0; col < 8; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < 8; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const piv = M[col][col];
    for (let c = col; c < 9; c++) M[col][c] /= piv;
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (Math.abs(f) < 1e-12) continue;
      for (let c = col; c < 9; c++) M[r][c] -= f * M[col][c];
    }
  }

  const h00 = M[0][8], h01 = M[1][8], h02 = M[2][8];
  const h10 = M[3][8], h11 = M[4][8], h12 = M[5][8];
  const h20 = M[6][8], h21 = M[7][8], h22 = 1.0;

  // Reject NaN or flipped/negative w at any corner
  for (let i = 0; i < 4; i++) {
    const w = h20 * src[i][0] + h21 * src[i][1] + h22;
    if (!Number.isFinite(w) || Math.abs(w) < 1e-4) return null;
  }

  // Embed 3x3 homography in column-major 4x4 projective matrix
  return new Float32Array([
    h00, h10, 0, h20,
    h01, h11, 0, h21,
    0,   0,   1, 0,
    h02, h12, 0, h22
  ]);
}

