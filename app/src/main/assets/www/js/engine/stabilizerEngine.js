import { clamp } from '../utils/math.js';
import { TimelineEngine } from './timelineEngine.js';
import { extractGrayscale } from './trackerEngine.js';

export const STABILIZE_PRESETS = [
  {
    id: 'minimum',
    label: 'Minimum Cut',
    smoothRadius: 5,
    maxShiftRatio: 0.055,
    maxRotDeg: 2.2,
    maxShear: 0.02,
    smoothStrength: 0.65,
    desc: 'Minimal crop (~5%), natural handheld feel'
  },
  {
    id: 'recommended',
    label: 'Recommended',
    smoothRadius: 11,
    maxShiftRatio: 0.11,
    maxRotDeg: 4.5,
    maxShear: 0.035,
    smoothStrength: 0.85,
    desc: 'Balanced optical EIS & auto-crop'
  },
  {
    id: 'mostStable',
    label: 'Most Stable',
    smoothRadius: 19,
    maxShiftRatio: 0.16,
    maxRotDeg: 6.8,
    maxShear: 0.048,
    smoothStrength: 0.96,
    desc: 'Maximum gimbal lock with tighter crop'
  }
];

function computeZoneSAD(prevGray, curGray, w, h, zx, zy, halfR, dx, dy) {
  let sum = 0;
  let count = 0;
  const x0 = Math.max(1, zx - halfR);
  const x1 = Math.min(w - 2, zx + halfR);
  const y0 = Math.max(1, zy - halfR);
  const y1 = Math.min(h - 2, zy + halfR);
  for (let y = y0; y <= y1; y++) {
    const cy = clamp(y + dy, 0, h - 1);
    const pRow = y * w;
    const cRow = cy * w;
    for (let x = x0; x <= x1; x++) {
      const cx = clamp(x + dx, 0, w - 1);
      sum += Math.abs(prevGray[pRow + x] - curGray[cRow + cx]);
      count++;
    }
  }
  return count > 0 ? sum / count : 255;
}

function measureZoneContrast(gray, w, h, zx, zy, halfR) {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  const x0 = Math.max(0, zx - halfR);
  const x1 = Math.min(w - 1, zx + halfR);
  const y0 = Math.max(0, zy - halfR);
  const y1 = Math.min(h - 1, zy + halfR);
  for (let y = y0; y <= y1; y += 2) {
    const row = y * w;
    for (let x = x0; x <= x1; x += 2) {
      const v = gray[row + x];
      sum += v;
      sumSq += v * v;
      n++;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return Math.sqrt(Math.max(0, sumSq / n - mean * mean));
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) * 0.5;
}

function fitRigidHypothesis(a, b) {
  const dZx = b.zx - a.zx;
  const dZy = b.zy - a.zy;
  const distSq = dZx * dZx + dZy * dZy;
  if (distSq < 16) {
    return {
      dx: (a.dx + b.dx) * 0.5,
      dy: (a.dy + b.dy) * 0.5,
      dRot: 0
    };
  }
  const dUx = b.dx - a.dx;
  const dUy = b.dy - a.dy;
  const rotEst = clamp((dZx * dUy - dZy * dUx) / distSq, -0.06, 0.06);
  const dxA = a.dx + a.zy * rotEst;
  const dyA = a.dy - a.zx * rotEst;
  const dxB = b.dx + b.zy * rotEst;
  const dyB = b.dy - b.zx * rotEst;
  return {
    dx: (dxA + dxB) * 0.5,
    dy: (dyA + dyB) * 0.5,
    dRot: rotEst
  };
}

/**
 * 9-zone sparse coarse-to-fine SAD block matching with RANSAC outlier rejection
 * (rejects moving foreground cars/people) + rolling-shutter scanline shear (shearX).
 * Measures inter-frame displacement (dx, dy), roll (dRot rad), and rolling-shutter skew (shearX).
 */
export function estimateInterFrameMotion(prevGray, curGray, width, height, searchRadius = 18) {
  const halfR = Math.max(5, Math.round(Math.min(width, height) * 0.078));
  const zones = [
    { rx: 0.22, ry: 0.22 },
    { rx: 0.50, ry: 0.22 },
    { rx: 0.78, ry: 0.22 },
    { rx: 0.22, ry: 0.50 },
    { rx: 0.50, ry: 0.50 },
    { rx: 0.78, ry: 0.50 },
    { rx: 0.22, ry: 0.78 },
    { rx: 0.50, ry: 0.78 },
    { rx: 0.78, ry: 0.78 }
  ];

  const zoneResults = [];
  for (const z of zones) {
    const zx = Math.round(z.rx * width);
    const zy = Math.round(z.ry * height);
    if (measureZoneContrast(prevGray, width, height, zx, zy, halfR) < 3.8) continue;

    let bestDx = 0;
    let bestDy = 0;
    let bestSad = Infinity;
    const coarseStep = 2;
    for (let dy = -searchRadius; dy <= searchRadius; dy += coarseStep) {
      for (let dx = -searchRadius; dx <= searchRadius; dx += coarseStep) {
        const sad = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, dx, dy);
        if (sad < bestSad) {
          bestSad = sad;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }

    let fineDx = bestDx;
    let fineDy = bestDy;
    let fineSad = bestSad;
    for (let dy = bestDy - 2; dy <= bestDy + 2; dy++) {
      for (let dx = bestDx - 2; dx <= bestDx + 2; dx++) {
        const sad = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, dx, dy);
        if (sad < fineSad) {
          fineSad = sad;
          fineDx = dx;
          fineDy = dy;
        }
      }
    }

    const sL = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fineDx - 1, fineDy);
    const sR = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fineDx + 1, fineDy);
    const sU = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fineDx, fineDy - 1);
    const sD = computeZoneSAD(prevGray, curGray, width, height, zx, zy, halfR, fineDx, fineDy + 1);
    const denomX = 2 * (sL - 2 * fineSad + sR);
    const denomY = 2 * (sU - 2 * fineSad + sD);
    const subX = denomX > 1e-3 ? clamp((sL - sR) / denomX, -0.5, 0.5) : 0;
    const subY = denomY > 1e-3 ? clamp((sU - sD) / denomY, -0.5, 0.5) : 0;

    zoneResults.push({
      zx: zx - width * 0.5,
      zy: zy - height * 0.5,
      dx: fineDx + subX,
      dy: fineDy + subY
    });
  }

  if (zoneResults.length === 0) {
    return { dx: 0, dy: 0, dRot: 0, shearX: 0, inlierCount: 0 };
  }
  if (zoneResults.length < 3) {
    return {
      dx: median(zoneResults.map((r) => r.dx)),
      dy: median(zoneResults.map((r) => r.dy)),
      dRot: 0,
      shearX: 0,
      inlierCount: zoneResults.length
    };
  }

  // Deterministic pair-wise RANSAC over sparse zones to reject moving foreground objects
  const inlierThresh = Math.max(2.0, Math.min(3.5, Math.min(width, height) * 0.025));
  let bestInliers = [];
  let bestScore = -1;

  for (let i = 0; i < zoneResults.length; i++) {
    for (let j = i + 1; j < zoneResults.length; j++) {
      const hyp = fitRigidHypothesis(zoneResults[i], zoneResults[j]);
      const inliers = [];
      let errSum = 0;
      for (const r of zoneResults) {
        const predDx = hyp.dx - r.zy * hyp.dRot;
        const predDy = hyp.dy + r.zx * hyp.dRot;
        const err = Math.hypot(r.dx - predDx, r.dy - predDy);
        if (err <= inlierThresh) {
          inliers.push(r);
          errSum += err;
        }
      }
      // Score favors higher consensus count and tighter residual error
      const score = inliers.length * 10 - errSum;
      if (score > bestScore) {
        bestScore = score;
        bestInliers = inliers;
      }
    }
  }

  const consensus = bestInliers.length >= 2 ? bestInliers : zoneResults;
  const dxMed = median(consensus.map((r) => r.dx));
  const dyMed = median(consensus.map((r) => r.dy));

  // Least-squares refinement of (dx, dy, dRot) over RANSAC inliers
  let num = 0;
  let den = 0;
  for (const r of consensus) {
    const r2 = r.zx * r.zx + r.zy * r.zy;
    if (r2 < 25) continue;
    const rx = r.dx - dxMed;
    const ry = r.dy - dyMed;
    if (Math.hypot(rx, ry) > inlierThresh * 1.8) continue;
    num += r.zx * ry - r.zy * rx;
    den += r2;
  }
  const dRot = den > 100 && consensus.length >= 3 ? clamp(num / den, -0.06, 0.06) : 0;

  let sumDx = 0;
  let sumDy = 0;
  for (const r of consensus) {
    sumDx += r.dx + r.zy * dRot;
    sumDy += r.dy - r.zx * dRot;
  }
  const dx = sumDx / consensus.length;
  const dy = sumDy / consensus.length;

  // Estimate rolling-shutter horizontal scanline shear residual wrt normalized vertical span
  let shearNum = 0;
  let shearDen = 0;
  const safeH = Math.max(1, height);
  for (const r of consensus) {
    const yn = r.zy / safeH;
    if (Math.abs(yn) < 0.12) continue;
    const expectedDx = dx - r.zy * dRot;
    const residDxNorm = (r.dx - expectedDx) / Math.max(1, width);
    shearNum += yn * residDxNorm;
    shearDen += yn * yn;
  }
  const shearX = shearDen > 0.02 && consensus.length >= 4
    ? clamp(shearNum / shearDen, -0.04, 0.04)
    : 0;

  return { dx, dy, dRot, shearX, inlierCount: consensus.length };
}

function gaussianSmoothSeries(values, radius) {
  const n = values.length;
  if (n <= 1 || radius <= 0) return [...values];
  const r = Math.max(1, Math.round(radius));
  const sigma = Math.max(0.8, r * 0.5);
  const twoSigmaSq = 2 * sigma * sigma;
  const kernel = [];
  let kSum = 0;
  for (let k = -r; k <= r; k++) {
    const w = Math.exp(-(k * k) / twoSigmaSq);
    kernel.push(w);
    kSum += w;
  }
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) {
      // Reflective boundary padding preserves entry/exit framing cleanly
      let idx = i + k;
      if (idx < 0) idx = Math.min(n - 1, -idx);
      if (idx >= n) idx = Math.max(0, 2 * (n - 1) - idx);
      acc += values[idx] * kernel[k + r];
    }
    out[i] = acc / kSum;
  }
  return out;
}

function softLimit(val, maxAbs) {
  if (maxAbs <= 1e-6) return 0;
  return maxAbs * Math.tanh(val / maxAbs);
}

/**
 * Turns inter-frame motion deltas into smoothed compensation transforms (dx, dy, rot, shearX)
 * and a guaranteed zero-black-border adaptive auto-crop scale.
 */
export function computeStabilizedTransforms(motions, srcW, srcH, level = 'recommended', opts = {}) {
  const preset = STABILIZE_PRESETS.find((p) => p.id === level) || STABILIZE_PRESETS[1];
  const safeW = Math.max(1, srcW || 1280);
  const safeH = Math.max(1, srcH || 720);
  const asp = safeW / safeH;
  const rollingShutterFix = opts.rollingShutterFix !== false;
  const autoCrop = opts.autoCrop !== false;
  const strength = opts.strength !== undefined && Number.isFinite(Number(opts.strength))
    ? clamp(Number(opts.strength), 0, 1)
    : preset.smoothStrength;
  const smoothRadius = opts.smoothing !== undefined && Number.isFinite(Number(opts.smoothing))
    ? clamp(Math.round(Number(opts.smoothing)), 1, 30)
    : preset.smoothRadius;

  if (!Array.isArray(motions) || motions.length === 0) {
    return {
      level: preset.id,
      strength,
      smoothing: smoothRadius,
      autoCrop,
      rollingShutterFix,
      cropScale: 1.0,
      avgShakePx: 0,
      frames: []
    };
  }

  const n = motions.length;
  const rawX = new Array(n).fill(0);
  const rawY = new Array(n).fill(0);
  const rawR = new Array(n).fill(0);
  const rawShear = new Array(n).fill(0);

  for (let i = 1; i < n; i++) {
    rawX[i] = rawX[i - 1] + (motions[i].dx || 0);
    rawY[i] = rawY[i - 1] + (motions[i].dy || 0);
    rawR[i] = rawR[i - 1] + (motions[i].dRot || 0);
    rawShear[i] = rawShear[i - 1] + (motions[i].shearX || 0);
  }

  // Dual-stage smoothing: primary low-pass envelope + subtle secondary velocity polish
  const smoothX1 = gaussianSmoothSeries(rawX, smoothRadius);
  const smoothY1 = gaussianSmoothSeries(rawY, smoothRadius);
  const smoothX = gaussianSmoothSeries(smoothX1, Math.max(2, Math.round(smoothRadius * 0.35)));
  const smoothY = gaussianSmoothSeries(smoothY1, Math.max(2, Math.round(smoothRadius * 0.35)));
  const smoothR = gaussianSmoothSeries(rawR, Math.max(2, Math.round(smoothRadius * 0.85)));
  const smoothShear = gaussianSmoothSeries(rawShear, Math.max(2, Math.round(smoothRadius * 0.5)));

  const maxShiftRatio = clamp(preset.maxShiftRatio * (0.55 + strength * 0.65), 0.02, 0.24);
  const maxShiftX = safeW * maxShiftRatio;
  const maxShiftY = safeH * maxShiftRatio;
  const maxRotRad = (preset.maxRotDeg * (0.55 + strength * 0.65) * Math.PI) / 180;
  const maxShear = preset.maxShear ?? 0.035;

  const hasMeshRows = motions.some((m) => Array.isArray(m?.meshRows) && m.meshRows.length === 8);
  const smoothedMeshBands = [];
  if (hasMeshRows && rollingShutterFix) {
    for (let band = 0; band < 8; band++) {
      const rawBand = new Array(n).fill(0);
      for (let i = 1; i < n; i++) {
        const val = Array.isArray(motions[i]?.meshRows) ? (Number(motions[i].meshRows[band]) || 0) : 0;
        rawBand[i] = rawBand[i - 1] + val;
      }
      const smBand = gaussianSmoothSeries(rawBand, Math.max(2, Math.round(smoothRadius * 0.45)));
      smoothedMeshBands.push({ rawBand, smBand });
    }
  }

  let reqCropScale = 1.0;
  let shakeAccum = 0;

  const frames = motions.map((m, i) => {
    const diffX = smoothX[i] - rawX[i];
    const diffY = smoothY[i] - rawY[i];
    const diffR = smoothR[i] - rawR[i];
    const diffShear = rollingShutterFix ? (smoothShear[i] - rawShear[i]) : 0;
    shakeAccum += Math.hypot(diffX, diffY);

    // Soft-tanh saturation prevents abrupt hits against crop limits during fast camera pans
    const dx = softLimit(diffX * strength, maxShiftX);
    const dy = softLimit(diffY * strength, maxShiftY);
    const rot = clamp(diffR * strength, -maxRotRad, maxRotRad);
    const shearX = rollingShutterFix
      ? clamp(diffShear * strength, -maxShear, maxShear)
      : 0;

    let meshRows = null;
    if (smoothedMeshBands.length === 8) {
      meshRows = new Array(8);
      for (let b = 0; b < 8; b++) {
        const bandDiff = (smoothedMeshBands[b].smBand[i] - smoothedMeshBands[b].rawBand[i]) - diffX;
        const normShift = clamp((bandDiff * strength) / safeW, -0.055, 0.055);
        meshRows[b] = Number(normShift.toFixed(5));
      }
    }

    const dxNorm = Math.min(0.32, Math.abs(dx) / safeW);
    const dyNorm = Math.min(0.32, Math.abs(dy) / safeH);
    const c = Math.abs(Math.cos(rot));
    const s = Math.abs(Math.sin(rot));
    const sh = Math.abs(shearX);

    // Exact bounding-box inverse UV constraint including rolling-shutter shear
    const needX = ((1 + sh) * c + s / Math.max(0.2, asp)) / Math.max(0.25, 1 - 2 * dxNorm);
    const needY = ((1 + sh) * s * asp + c) / Math.max(0.25, 1 - 2 * dyNorm);
    reqCropScale = Math.max(reqCropScale, needX, needY);

    return {
      srcFrame: m.srcFrame,
      dx: Number(dx.toFixed(2)),
      dy: Number(dy.toFixed(2)),
      rot: Number(rot.toFixed(5)),
      shearX: Number(shearX.toFixed(5)),
      ...(meshRows ? { meshRows } : {})
    };
  });

  const computedCrop = Number(clamp(reqCropScale + 0.005, 1.0, 1.6).toFixed(3));
  const cropScale = autoCrop ? computedCrop : 1.0;
  const avgShakePx = Number((shakeAccum / Math.max(1, n)).toFixed(2));

  return {
    level: preset.id,
    strength: Number(strength.toFixed(2)),
    smoothing: smoothRadius,
    autoCrop,
    rollingShutterFix,
    cropScale,
    computedCropScale: computedCrop,
    avgShakePx,
    frames
  };
}

function getSourceFrameForLayer(layer, timelineFrame) {
  const localF = Math.max(0, timelineFrame - (layer.startFrame || 0));
  const baseSrc = layer.mediaOffsetFrames || 0;
  const elapsedSrc = TimelineEngine.integrateSpeedCurveSourceFrames(layer, localF);
  if (!layer.reversed) {
    return Math.max(0, baseSrc + elapsedSrc);
  }
  const spanSrc = TimelineEngine.integrateSpeedCurveSourceFrames(
    layer,
    Math.max(1, (layer.endFrame || 0) - (layer.startFrame || 0))
  );
  return Math.max(0, baseSrc + spanSrc - elapsedSrc);
}

/**
 * Evaluates stabilized compensation transform for a layer at a given timeline frame.
 * Indexed by source media frame so splitting, moving, reversing, or speeding clips works automatically.
 */
export function getStabilizerAtFrame(layer, timelineFrame, fps = 30) {
  const st = layer?.stabilizer;
  if (!st || !st.enabled || !Array.isArray(st.frames) || st.frames.length === 0) {
    return { dx: 0, dy: 0, rot: 0, shearX: 0, meshRows: null, cropScale: 1 };
  }

  const targetSrcFrame = getSourceFrameForLayer(layer, timelineFrame);
  const list = st.frames;
  const cropScale = st.cropScale ?? 1;
  const rsOn = st.rollingShutterFix !== false;

  if (targetSrcFrame <= list[0].srcFrame) {
    return {
      dx: list[0].dx,
      dy: list[0].dy,
      rot: list[0].rot,
      shearX: list[0].shearX || 0,
      meshRows: (rsOn && Array.isArray(list[0].meshRows) && list[0].meshRows.length === 8) ? list[0].meshRows : null,
      cropScale
    };
  }
  const last = list[list.length - 1];
  if (targetSrcFrame >= last.srcFrame) {
    return {
      dx: last.dx,
      dy: last.dy,
      rot: last.rot,
      shearX: last.shearX || 0,
      meshRows: (rsOn && Array.isArray(last.meshRows) && last.meshRows.length === 8) ? last.meshRows : null,
      cropScale
    };
  }

  // Binary search bracket
  let lo = 0;
  let hi = list.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (list[mid].srcFrame <= targetSrcFrame) lo = mid;
    else hi = mid;
  }
  const a = list[lo];
  const b = list[hi];
  const span = Math.max(1e-5, b.srcFrame - a.srcFrame);
  const t = clamp((targetSrcFrame - a.srcFrame) / span, 0, 1);

  const shearA = a.shearX || 0;
  const shearB = b.shearX || 0;
  let meshRows = null;
  if (rsOn && Array.isArray(a.meshRows) && a.meshRows.length === 8) {
    const bMesh = Array.isArray(b.meshRows) && b.meshRows.length === 8 ? b.meshRows : a.meshRows;
    meshRows = new Array(8);
    for (let k = 0; k < 8; k++) {
      const mA = a.meshRows[k] || 0;
      const mB = bMesh[k] || 0;
      meshRows[k] = mA + (mB - mA) * t;
    }
  }

  return {
    dx: a.dx + (b.dx - a.dx) * t,
    dy: a.dy + (b.dy - a.dy) * t,
    rot: a.rot + (b.rot - a.rot) * t,
    shearX: shearA + (shearB - shearA) * t,
    meshRows,
    cropScale
  };
}

export class StabilizerEngine {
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

  async _tryAnalyzeNative({
    mediaItem,
    fps,
    srcW,
    srcH,
    aw,
    sampleFrames,
    level,
    strength,
    smoothing,
    autoCrop = true,
    rollingShutterFix,
    onProgress
  }) {
    const win = globalThis.window;
    const bridge = win?.AndroidBridge;
    if (!bridge?.startNativeStabilizerAnalysis || !mediaItem?.fileName) return null;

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

    const jobId = `stab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this._activeNativeJobId = jobId;

    return new Promise((resolve, reject) => {
      jobs.set(jobId, {
        onProgress: (ev) => {
          if (onProgress && ev) {
            onProgress(ev.pct ?? 0, ev.cur ?? 0, ev.total ?? sampleFrames.length, Boolean(ev.usedProxy), ev.engine || 'kotlin');
          }
        },
        onComplete: (payload) => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          if (!payload || !Array.isArray(payload.motions) || payload.motions.length === 0) {
            resolve(null);
            return;
          }
          const result = computeStabilizedTransforms(payload.motions, srcW, srcH, level, {
            rollingShutterFix,
            strength,
            smoothing,
            autoCrop
          });
          resolve({
            enabled: true,
            nativeAnalyzed: true,
            engine: payload.engine || 'kotlin',
            level: result.level,
            strength: result.strength,
            smoothing: result.smoothing,
            autoCrop: result.autoCrop,
            rollingShutterFix: result.rollingShutterFix,
            usedProxyAnalysis: Boolean(payload.usedProxy),
            cropScale: result.cropScale,
            computedCropScale: result.computedCropScale,
            avgShakePx: result.avgShakePx,
            srcW,
            srcH,
            rawMotions: payload.motions,
            frames: result.frames
          });
        },
        onError: (errMsg) => {
          jobs.delete(jobId);
          if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
          if (this.cancelled || String(errMsg).toLowerCase().includes('cancel')) {
            reject(new Error('Stabilization cancelled'));
          } else {
            resolve(null); // fall back seamlessly to JS video analysis
          }
        }
      });

      const started = bridge.startNativeStabilizerAnalysis(JSON.stringify({
        jobId,
        mediaId: mediaItem.id || '',
        fileName: mediaItem.fileName || '',
        proxyFileName: (mediaItem.proxyStatus === 'ready' && mediaItem.proxyFileName) ? mediaItem.proxyFileName : '',
        fps,
        srcW,
        srcH,
        aw,
        sampleFrames
      }));

      if (!started) {
        jobs.delete(jobId);
        if (this._activeNativeJobId === jobId) this._activeNativeJobId = null;
        resolve(null);
      }
    });
  }

  /**
   * Analyzes video frames across the clip's source range (preferring native Android
   * hardware MediaCodec Y-plane decoding when running inside APK, with JS fallback)
   * and writes `layer.stabilizer`.
   */
  async analyzeAndStabilize({
    project,
    videoLayer,
    mediaMap,
    level = 'recommended',
    strength,
    smoothing,
    autoCrop = true,
    rollingShutterFix = true,
    onProgress
  }) {
    if (!project || !videoLayer || videoLayer.type !== 'video') {
      throw new Error('Select a video layer to stabilize.');
    }
    this.cancelled = false;

    const fps = Math.max(1, project.fps || 30);
    const startF = Math.max(0, Math.round(videoLayer.startFrame));
    const endF = Math.max(startF + 1, Math.round(videoLayer.endFrame));

    // Determine source-frame range covered by this clip
    const sfA = getSourceFrameForLayer(videoLayer, startF);
    const sfB = getSourceFrameForLayer(videoLayer, endF);
    const minSrcFrame = Math.max(0, Math.floor(Math.min(sfA, sfB)));
    const maxSrcFrame = Math.max(minSrcFrame + 2, Math.ceil(Math.max(sfA, sfB)));
    const spanSrcFrames = maxSrcFrame - minSrcFrame;

    // Sample up to ~180 frames cleanly across clip (every frame for short clips, stride for long clips)
    const maxSamples = 180;
    const stepSrc = Math.max(1, Math.ceil(spanSrcFrames / maxSamples));

    const mediaItem = mediaMap.get(videoLayer.mediaId);
    const drawableInit = this.renderer.resolveLayerDrawable(videoLayer, startF, fps, mediaMap);
    const srcW = Math.max(64, Number(mediaItem?.width) || drawableInit?.w || project.width || 1280);
    const srcH = Math.max(64, Number(mediaItem?.height) || drawableInit?.h || project.height || 720);
    const aw = 192;

    const sampleFrames = [];
    for (let sf = minSrcFrame; sf <= maxSrcFrame; sf += stepSrc) {
      sampleFrames.push(sf);
    }
    if (sampleFrames[sampleFrames.length - 1] !== maxSrcFrame) {
      sampleFrames.push(maxSrcFrame);
    }

    // Prefer native Android hardware MediaCodec sequential Y-plane decoding + OpenCV inside APK
    const nativePayload = await this._tryAnalyzeNative({
      mediaItem,
      fps,
      srcW,
      srcH,
      aw,
      sampleFrames,
      level,
      strength,
      smoothing,
      autoCrop,
      rollingShutterFix,
      onProgress
    });
    if (this.cancelled) {
      throw new Error('Stabilization cancelled');
    }
    if (nativePayload) {
      videoLayer.stabilizer = nativePayload;
      if (onProgress) onProgress(100, sampleFrames.length, sampleFrames.length, nativePayload.usedProxyAnalysis, nativePayload.engine);
      return nativePayload;
    }

    const useProxyDecode = Boolean(
      mediaItem?.type === 'video' &&
      mediaItem?.proxyStatus === 'ready' &&
      mediaItem?.proxyUrl
    );
    const preferredUrl = useProxyDecode ? mediaItem.proxyUrl : null;
    const vid = this.renderer.getVideoElement(mediaItem, preferredUrl);
    if (!vid) {
      throw new Error('Video media element unavailable for stabilization.');
    }

    const ah = Math.max(96, Math.round((srcH / srcW) * aw));
    const scaleToSrcX = srcW / aw;
    const scaleToSrcY = srcH / ah;

    const canvas = document.createElement('canvas');
    canvas.width = aw;
    canvas.height = ah;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const motions = [];
    let prevGray = null;

    for (let i = 0; i < sampleFrames.length; i++) {
      if (this.cancelled) {
        throw new Error('Stabilization cancelled');
      }
      const sf = sampleFrames[i];
      const targetSec = Math.max(0, sf / fps);
      const vidDur = isFinite(vid.duration) && vid.duration > 0 ? vid.duration : targetSec + 0.5;
      const clampedSec = Math.min(Math.max(0, vidDur - 0.02), targetSec);

      await new Promise((resolve) => {
        if (Math.abs(vid.currentTime - clampedSec) <= 0.012 && vid.readyState >= 2) {
          resolve();
          return;
        }
        const done = () => {
          vid.removeEventListener('seeked', done);
          resolve();
        };
        vid.addEventListener('seeked', done, { once: true });
        try {
          vid.currentTime = clampedSec;
        } catch {
          done();
        }
        setTimeout(done, 240);
      });

      ctx.drawImage(vid, 0, 0, aw, ah);
      const imgData = ctx.getImageData(0, 0, aw, ah);
      const gray = extractGrayscale(imgData.data, aw, ah);

      if (i === 0 || !prevGray) {
        motions.push({ srcFrame: sf, dx: 0, dy: 0, dRot: 0, shearX: 0 });
      } else {
        const m = estimateInterFrameMotion(prevGray, gray, aw, ah, 16);
        motions.push({
          srcFrame: sf,
          dx: m.dx * scaleToSrcX,
          dy: m.dy * scaleToSrcY,
          dRot: m.dRot,
          shearX: m.shearX || 0
        });
      }
      prevGray = gray;

      if (onProgress) {
        const pct = Math.min(98, Math.round(((i + 1) / sampleFrames.length) * 98));
        onProgress(pct, i + 1, sampleFrames.length, useProxyDecode);
      }
      if (i % 2 === 1) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const result = computeStabilizedTransforms(motions, srcW, srcH, level, {
      rollingShutterFix,
      strength,
      smoothing,
      autoCrop
    });
    const stabPayload = {
      enabled: true,
      nativeAnalyzed: false,
      engine: 'js',
      level: result.level,
      strength: result.strength,
      smoothing: result.smoothing,
      autoCrop: result.autoCrop,
      rollingShutterFix: result.rollingShutterFix,
      usedProxyAnalysis: useProxyDecode,
      cropScale: result.cropScale,
      computedCropScale: result.computedCropScale,
      avgShakePx: result.avgShakePx,
      srcW,
      srcH,
      rawMotions: motions,
      frames: result.frames
    };
    videoLayer.stabilizer = stabPayload;
    if (onProgress) onProgress(100, sampleFrames.length, sampleFrames.length, useProxyDecode, 'js');
    return stabPayload;
  }

  static recomputePreset(stabilizerData, level, opts = {}) {
    if (!stabilizerData?.rawMotions?.length) return null;
    const nextLevel = level || stabilizerData.level || 'recommended';
    const presetChanged = Boolean(level && level !== stabilizerData.level);
    const rollingShutterFix = opts.rollingShutterFix !== undefined
      ? Boolean(opts.rollingShutterFix)
      : (stabilizerData.rollingShutterFix !== false);
    const autoCrop = opts.autoCrop !== undefined
      ? Boolean(opts.autoCrop)
      : (stabilizerData.autoCrop !== false);
    const strength = opts.strength !== undefined
      ? Number(opts.strength)
      : (presetChanged ? undefined : stabilizerData.strength);
    const smoothing = opts.smoothing !== undefined
      ? Number(opts.smoothing)
      : (presetChanged ? undefined : stabilizerData.smoothing);
    const res = computeStabilizedTransforms(
      stabilizerData.rawMotions,
      stabilizerData.srcW || 1280,
      stabilizerData.srcH || 720,
      nextLevel,
      { rollingShutterFix, autoCrop, strength, smoothing }
    );
    return {
      ...stabilizerData,
      enabled: true,
      level: res.level,
      strength: res.strength,
      smoothing: res.smoothing,
      autoCrop: res.autoCrop,
      rollingShutterFix: res.rollingShutterFix,
      cropScale: res.cropScale,
      computedCropScale: res.computedCropScale,
      avgShakePx: res.avgShakePx,
      frames: res.frames
    };
  }
}
