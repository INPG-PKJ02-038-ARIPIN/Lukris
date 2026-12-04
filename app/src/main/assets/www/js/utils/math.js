import { WasmBridge } from '../engine/wasmBridge.js';

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function formatTimecode(frame, fps = 30) {
  const safeFps = Math.max(1, fps);
  const f = Math.max(0, Math.floor(frame));
  const ff = f % safeFps;
  const totalSec = Math.floor(f / safeFps);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60) % 60;
  const hh = Math.floor(totalSec / 3600);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

export function formatDurationMs(ms) {
  const s = Math.max(0, Math.round((ms || 0) / 1000));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i > 1 ? 1 : 0)} ${sizes[i]}`;
}

/**
 * Evaluates a cubic-bezier easing curve P1(x1, y1), P2(x2, y2) at time t in [0, 1].
 */
export function evalCubicBezier(t, x1 = 0.42, y1 = 0, x2 = 0.58, y2 = 1) {
  const ct = Number.isFinite(Number(t)) ? clamp(Number(t), 0, 1) : 0;
  if (ct <= 0) return 0;
  if (ct >= 1) return 1;
  const cx1 = clamp(Number.isFinite(Number(x1)) ? Number(x1) : 0.42, 0, 1);
  const cy1 = clamp(Number.isFinite(Number(y1)) ? Number(y1) : 0, -2, 3);
  const cx2 = clamp(Number.isFinite(Number(x2)) ? Number(x2) : 0.58, 0, 1);
  const cy2 = clamp(Number.isFinite(Number(y2)) ? Number(y2) : 1, -2, 3);
  const wasmVal = WasmBridge.evalCubicBezier(ct, cx1, cy1, cx2, cy2);
  if (wasmVal !== null && Number.isFinite(wasmVal)) return wasmVal;

  const sampleX = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * cx1 + 3 * inv * u * u * cx2 + u * u * u;
  };
  const sampleDerivX = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * cx1 + 6 * inv * u * (cx2 - cx1) + 3 * u * u * (1 - cx2);
  };
  const sampleY = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * cy1 + 3 * inv * u * u * cy2 + u * u * u;
  };

  let u = ct;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(u) - ct;
    const d = sampleDerivX(u);
    if (Math.abs(err) < 1e-5) break;
    if (Math.abs(d) < 1e-6) break;
    u = clamp(u - err / d, 0, 1);
  }
  // Fallback binary refine if needed
  let lo = 0;
  let hi = 1;
  if (Math.abs(sampleX(u) - ct) > 1e-4) {
    u = ct;
    for (let i = 0; i < 12; i++) {
      const x = sampleX(u);
      if (Math.abs(x - ct) < 1e-5) break;
      if (ct > x) lo = u;
      else hi = u;
      u = (lo + hi) * 0.5;
    }
  }
  const outY = sampleY(u);
  return Number.isFinite(outY) ? outY : ct;
}

export function applyEasing(t, easing = 'linear', bezier = [0.42, 0, 0.58, 1]) {
  const x = clamp(Number.isFinite(Number(t)) ? Number(t) : 0, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const safeBez = Array.isArray(bezier) && bezier.length >= 4 ? bezier : [0.42, 0, 0.58, 1];
  let out = x;
  switch (easing) {
    case 'hold':
      out = x >= 1 ? 1 : 0;
      break;
    case 'easeIn':
      out = x * x * x;
      break;
    case 'easeOut':
      out = 1 - Math.pow(1 - x, 3);
      break;
    case 'easeInOut':
      out = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      break;
    case 'easeOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      out = 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
      break;
    }
    case 'anticipate': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      out = c3 * x * x * x - c1 * x * x;
      break;
    }
    case 'spring': {
      const freq = Math.PI * 3.5;
      out = 1 - Math.exp(-6.0 * x) * Math.cos(freq * x);
      break;
    }
    case 'cubicBezier':
      out = evalCubicBezier(x, safeBez[0], safeBez[1], safeBez[2], safeBez[3]);
      break;
    case 'linear':
    default:
      out = x;
      break;
  }
  return Number.isFinite(out) ? out : x;
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function normalizeHexColor(val, fallback = '#ffffff') {
  if (typeof val !== 'string') return fallback;
  let hex = val.trim();
  if (!hex.startsWith('#')) hex = `#${hex}`;
  if (/^#[0-9a-fA-F]{3}$/.test(hex)) {
    hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return hex.toLowerCase();
  }
  return fallback;
}

export function hexToRgbBytes(hex) {
  const norm = normalizeHexColor(hex, '#ffffff').slice(1);
  return [
    parseInt(norm.slice(0, 2), 16),
    parseInt(norm.slice(2, 4), 16),
    parseInt(norm.slice(4, 6), 16)
  ];
}

export function lerpColorHex(hexA, hexB, t) {
  const [r1, g1, b1] = hexToRgbBytes(hexA);
  const [r2, g2, b2] = hexToRgbBytes(hexB);
  const k = clamp(Number(t) || 0, 0, 1);
  const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(lerp(r1, r2, k))}${toHex(lerp(g1, g2, k))}${toHex(lerp(b1, b2, k))}`;
}

export function computePreviewCenterSnap({
  rawX = 0,
  rawY = 0,
  thresholdX = 12,
  thresholdY = 12,
  lockX = false,
  lockY = false,
  centerX = 0,
  centerY = 0
}) {
  const rx = Number.isFinite(Number(rawX)) ? Number(rawX) : centerX;
  const ry = Number.isFinite(Number(rawY)) ? Number(rawY) : centerY;
  const tx = Math.max(0, Number(thresholdX) || 0);
  const ty = Math.max(0, Number(thresholdY) || 0);
  const snapX = !lockX && Math.abs(rx - centerX) <= tx;
  const snapY = !lockY && Math.abs(ry - centerY) <= ty;
  return {
    x: snapX ? centerX : rx,
    y: snapY ? centerY : ry,
    snapX,
    snapY
  };
}

export function computePrecisionScrubStepDelta({
  dx = 0,
  absOffsetY = 0,
  min = 0,
  max = 100,
  trackWidth = 280,
  fineStep = 0.1,
  scrubSpan = null
}) {
  const safeDx = Number(dx) || 0;
  if (safeDx === 0) return { delta: 0, gearLabel: '1.0x', speedFactor: 1, gear: 1 };
  const range = Math.max(1e-4, Number(max) - Number(min));
  const step = Math.max(1e-4, Number(fineStep) || 0.1);
  const effSpan = scrubSpan && scrubSpan > 0
    ? Math.min(range, Number(scrubSpan))
    : Math.min(range, Math.max(step * 120, range * 0.45));
  const baseRate = effSpan / Math.max(120, Number(trackWidth) || 280);
  const speed = Math.abs(safeDx);

  let speedFactor = 1.0;
  if (speed <= 2.2) speedFactor = 0.22;
  else if (speed <= 5.5) speedFactor = 0.55;
  else if (speed <= 12.0) speedFactor = 1.0;
  else speedFactor = Math.min(2.2, 1.0 + (speed - 12.0) * 0.06);

  let gear = 1.0;
  let gearLabel = speed <= 2.2 ? 'Ultra Fine' : 'Normal';
  if (absOffsetY >= 68) {
    gear = 0.15;
    gearLabel = 'Micro 0.15x';
  } else if (absOffsetY >= 30) {
    gear = 0.35;
    gearLabel = 'Fine 0.35x';
  }

  return {
    delta: safeDx * baseRate * speedFactor * gear,
    gearLabel,
    speedFactor,
    gear
  };
}

export function hexToHsv(hex) {
  const [r8, g8, b8] = hexToRgbBytes(hex);
  const r = r8 / 255;
  const g = g8 / 255;
  const b = b8 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 1e-5) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const s = max <= 1e-5 ? 0 : (d / max) * 100;
  const v = max * 100;
  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 10) / 10,
    v: Math.round(v * 10) / 10
  };
}

export function hsvToHex(h = 0, s = 100, v = 100) {
  const hh = (((Number(h) || 0) % 360) + 360) % 360;
  const ss = clamp(Number.isFinite(Number(s)) ? Number(s) : 100, 0, 100) / 100;
  const vv = clamp(Number.isFinite(Number(v)) ? Number(v) : 100, 0, 100) / 100;
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hh < 60) { r1 = c; g1 = x; }
  else if (hh < 120) { r1 = x; g1 = c; }
  else if (hh < 180) { g1 = c; b1 = x; }
  else if (hh < 240) { g1 = x; b1 = c; }
  else if (hh < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  const toHex = (n) => clamp(Math.round((n + m) * 255), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

export function hexToRgbaCss(hex, alpha = 1) {
  const [r, g, b] = hexToRgbBytes(hex);
  const a = clamp(Number.isFinite(Number(alpha)) ? Number(alpha) : 1, 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

export function parseColorHexAndAlpha(val, fallbackHex = '#000000', fallbackAlpha = 1) {
  const safeFbAlpha = clamp(Number.isFinite(Number(fallbackAlpha)) ? Number(fallbackAlpha) : 1, 0, 1);
  const safeFbHex = normalizeHexColor(fallbackHex, '#000000');
  if (typeof val !== 'string') return { hex: safeFbHex, alpha: safeFbAlpha };
  const s = val.trim();
  const rgbaMatch = s.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i);
  if (rgbaMatch) {
    const toHex = (n) => clamp(Math.round(Number(n) || 0), 0, 255).toString(16).padStart(2, '0');
    const hex = `#${toHex(rgbaMatch[1])}${toHex(rgbaMatch[2])}${toHex(rgbaMatch[3])}`;
    const alpha = rgbaMatch[4] !== undefined
      ? clamp(Number.isFinite(Number(rgbaMatch[4])) ? Number(rgbaMatch[4]) : safeFbAlpha, 0, 1)
      : safeFbAlpha;
    return { hex, alpha };
  }
  return { hex: normalizeHexColor(s, safeFbHex), alpha: safeFbAlpha };
}

export function normalizePreviewQuality(val, fallback = 'good') {
  const raw = String(val || '').trim().toLowerCase();
  if (raw === 'original' || raw === 'asli' || raw === 'full' || raw === 'high') return 'original';
  if (raw === 'low' || raw === 'rendah' || raw === 'half' || raw === 'eco') return 'low';
  if (raw === 'good' || raw === 'bagus' || raw === 'auto' || raw === 'medium') return 'good';
  return fallback;
}

export function computeCoverFrameState(timeSec = 0, durationSec = 1, fps = 30) {
  const safeFps = Math.max(1, Math.round(Number(fps) || 30));
  const safeDur = Math.max(1 / safeFps, Number.isFinite(Number(durationSec)) ? Number(durationSec) : 1);
  const safeTime = clamp(Number.isFinite(Number(timeSec)) ? Number(timeSec) : 0, 0, safeDur);
  const totalFrames = Math.max(1, Math.round(safeDur * safeFps));
  const frameIndex = clamp(Math.round(safeTime * safeFps), 0, totalFrames);
  const pct = clamp((safeTime / safeDur) * 100, 0, 100);
  return {
    timeSec: safeTime,
    durationSec: safeDur,
    fps: safeFps,
    frameIndex,
    totalFrames,
    pct,
    timeLabel: `F${frameIndex} · ${safeTime.toFixed(1)}s / ${safeDur.toFixed(1)}s`,
    badgeLabel: `Frame ${frameIndex} · ${safeTime.toFixed(1)}s`
  };
}

export function computeCoverSliderThumbDragValue(startSec, dxPx, trackWidthPx, minSec = 0, maxSec = 1, stepSec = 1 / 30) {
  const minV = Number.isFinite(Number(minSec)) ? Number(minSec) : 0;
  const maxV = Math.max(minV + 1e-4, Number.isFinite(Number(maxSec)) ? Number(maxSec) : 1);
  const sV = clamp(Number.isFinite(Number(startSec)) ? Number(startSec) : minV, minV, maxV);
  const span = maxV - minV;
  const widthPx = Math.max(40, Number(trackWidthPx) || 200);
  const deltaRatio = (Number(dxPx) || 0) / widthPx;
  let raw = clamp(sV + deltaRatio * span, minV, maxV);
  const step = Number(stepSec);
  if (Number.isFinite(step) && step > 0) {
    raw = minV + Math.round((raw - minV) / step) * step;
    raw = clamp(raw, minV, maxV);
  }
  return Math.round(raw * 1000) / 1000;
}




