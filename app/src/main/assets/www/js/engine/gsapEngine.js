import { gsap } from '../../vendor/gsap/gsap-core.js';
import { CustomEase } from '../../vendor/gsap/CustomEase.js';
import { clamp, lerp, lerpColorHex, normalizeHexColor } from '../utils/math.js';

let _registered = false;
function ensureGsapReady() {
  if (_registered) return;
  try {
    gsap.registerPlugin(CustomEase);
  } catch {}
  try {
    gsap.config({ nullTargetWarn: false });
    // Frame evaluation uses pure compiled segments (not gsap.ticker).
    // Keep default lagSmoothing(500, 33) so live tweenProps() camera transitions stay smooth after frame drops.
    gsap.ticker.lagSmoothing(500, 33);
    // Sleep ticker immediately when no live tweenProps are active to avoid idle CPU drain
    if (typeof gsap.ticker.sleep === 'function') gsap.ticker.sleep();
  } catch {}
  _registered = true;
}

function runUiWaapi(el, keyframes, { duration = 220, delay = 0, easing = 'cubic-bezier(0.22, 1, 0.36, 1)' } = {}) {
  if (!el || typeof el.animate !== 'function') return null;
  try {
    if (el._lkUiAnim) {
      try { el._lkUiAnim.cancel(); } catch {}
    }
    const anim = el.animate(keyframes, {
      duration: Math.max(16, Math.round(duration)),
      delay: Math.max(0, Math.round(delay)),
      easing,
      fill: 'none'
    });
    el._lkUiAnim = anim;
    anim.onfinish = () => { if (el._lkUiAnim === anim) el._lkUiAnim = null; };
    anim.oncancel = () => { if (el._lkUiAnim === anim) el._lkUiAnim = null; };
    return anim;
  } catch {
    return null;
  }
}

ensureGsapReady();

const MAX_TIMELINE_CACHE = 96;
const MAX_CHAR_TIMELINE_CACHE = 48;
const MAX_CUSTOM_EASE_CACHE = 128;
const MAX_EASE_FN_CACHE = 160;
const _easeFnCache = new Map();
const _customEaseCache = new Map();
const _layerTlCache = new Map();
const _charTlCache = new Map();
let _bezierEaseSeq = 0;

function getLruCache(map, key) {
  if (!map.has(key)) return undefined;
  const val = map.get(key);
  map.delete(key);
  map.set(key, val);
  return val;
}

function setLruCache(map, key, val, limit = MAX_TIMELINE_CACHE, onEvict = null) {
  if (map.has(key)) {
    map.delete(key);
    map.set(key, val);
    return;
  }
  while (map.size >= limit) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    const oldVal = map.get(oldestKey);
    map.delete(oldestKey);
    if (onEvict) {
      try { onEvict(oldestKey, oldVal); } catch {}
    }
  }
  map.set(key, val);
}

const LAYER_TRANSFORM_PROPS = [
  'x', 'y', 'z',
  'scaleX', 'scaleY', 'scaleZ',
  'extrudeDepth',
  'rotation', 'rotX', 'rotY',
  'opacity', 'anchorX', 'anchorY'
];

const TEXT_CHAR_PROPS = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'rotX', 'rotY', 'opacity'];

const CUSTOM_EASE_PREFIX = 'lukrisBez_';

function getGsapEaseRegistry() {
  try {
    const reg = gsap.parseEase();
    return (reg && typeof reg === 'object') ? reg : null;
  } catch {
    return null;
  }
}

function unregisterGsapCustomEase(easeName) {
  if (!easeName || typeof easeName !== 'string' || !easeName.startsWith(CUSTOM_EASE_PREFIX)) return;
  _easeFnCache.delete(easeName);
  const reg = getGsapEaseRegistry();
  if (reg && Object.prototype.hasOwnProperty.call(reg, easeName)) {
    try { delete reg[easeName]; } catch {}
  }
}

function countGsapRegistryCustomEases() {
  const reg = getGsapEaseRegistry();
  if (!reg) return 0;
  let count = 0;
  for (const k of Object.keys(reg)) {
    if (k.startsWith(CUSTOM_EASE_PREFIX)) count++;
  }
  return count;
}

function getOrCreateBezierEase(bezier) {
  const safe = Array.isArray(bezier) && bezier.length >= 4 ? bezier : [0.42, 0, 0.58, 1];
  const x1 = clamp(Number.isFinite(Number(safe[0])) ? Number(safe[0]) : 0.42, 0, 1);
  const y1 = clamp(Number.isFinite(Number(safe[1])) ? Number(safe[1]) : 0, -2, 3);
  const x2 = clamp(Number.isFinite(Number(safe[2])) ? Number(safe[2]) : 0.58, 0, 1);
  const y2 = clamp(Number.isFinite(Number(safe[3])) ? Number(safe[3]) : 1, -2, 3);
  const key = `${x1.toFixed(4)}_${y1.toFixed(4)}_${x2.toFixed(4)}_${y2.toFixed(4)}`;
  const cachedName = getLruCache(_customEaseCache, key);
  if (cachedName) return cachedName;

  const easeName = `${CUSTOM_EASE_PREFIX}${++_bezierEaseSeq}`;
  try {
    const path = `M0,0 C${x1.toFixed(4)},${y1.toFixed(4)} ${x2.toFixed(4)},${y2.toFixed(4)} 1,1`;
    const created = CustomEase.create(easeName, path);
    if (typeof created !== 'function') {
      unregisterGsapCustomEase(easeName);
      return 'power2.inOut';
    }
    setLruCache(_customEaseCache, key, easeName, MAX_CUSTOM_EASE_CACHE, (_oldKey, oldEaseName) => {
      unregisterGsapCustomEase(oldEaseName);
    });
    return easeName;
  } catch {
    unregisterGsapCustomEase(easeName);
    return 'power2.inOut';
  }
}

export function resolveGsapEaseString(easing = 'linear', bezier = [0.42, 0, 0.58, 1]) {
  ensureGsapReady();
  switch (easing) {
    case 'easeIn':
      return 'power2.in';
    case 'easeOut':
      return 'power2.out';
    case 'easeInOut':
    case 'smooth':
      return 'power2.inOut';
    case 'easeOutBack':
      return 'back.out(1.70158)';
    case 'anticipate':
      return 'back.in(1.70158)';
    case 'spring':
      return 'elastic.out(1, 0.44)';
    case 'sineInOut':
      return 'sine.inOut';
    case 'expoOut':
      return 'expo.out';
    case 'expoIn':
      return 'expo.in';
    case 'bounceOut':
      return 'bounce.out';
    case 'hold':
      return 'steps(1)';
    case 'cubicBezier':
      return getOrCreateBezierEase(bezier);
    case 'linear':
    case 'none':
    default:
      return 'none';
  }
}

export function getGsapEaseFunction(easing = 'linear', bezier = [0.42, 0, 0.58, 1]) {
  const easeSpec = resolveGsapEaseString(easing, bezier);
  let fn = getLruCache(_easeFnCache, easeSpec);
  if (!fn) {
    fn = gsap.parseEase(easeSpec) || gsap.parseEase('none');
    if (typeof fn === 'function') {
      setLruCache(_easeFnCache, easeSpec, fn, MAX_EASE_FN_CACHE);
    }
  }
  return fn;
}

export function evalGsapEase(easing = 'linear', t = 0, bezier = [0.42, 0, 0.58, 1]) {
  const x = clamp(Number.isFinite(Number(t)) ? Number(t) : 0, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (easing === 'hold') return 0;
  if (easing === 'linear' || easing === 'none' || !easing) return x;
  const fn = getGsapEaseFunction(easing, bezier);
  const res = typeof fn === 'function' ? fn(x) : x;
  return Number.isFinite(res) ? res : x;
}

function buildKeyframeSignature(target, prop, opts = null) {
  const raw = target?.keyframes?.[prop];
  if (!Array.isArray(raw) || raw.length === 0) return '';
  const excl = opts?.excludePresetTags?.length ? opts.excludePresetTags.join(',') : '';
  const only = opts?.onlyPresetTag || '';
  let sig = `${excl}|${only}:`;
  for (let i = 0; i < raw.length; i++) {
    const k = raw[i];
    if (!k) continue;
    if (opts?.excludePresetTags?.includes(k.presetTag)) continue;
    if (opts?.onlyPresetTag && k.presetTag !== opts.onlyPresetTag) continue;
    const b = Array.isArray(k.bezier) ? k.bezier.join(',') : '';
    sig += `${k.frame}=${k.value}@${k.easing || 'linear'}[${b}]#${k.presetTag || ''};`;
  }
  return sig;
}

/**
 * Compiles a sorted keyframe track into lightweight numeric segments paired with
 * cached GSAP ease functions (including CustomEase bezier curves & Catmull-Rom splines).
 * Produces identical output to paused GSAP timelines at O(log K) cost with zero tween churn.
 */
function compilePropTimeline(list) {
  const sorted = [...list].sort((a, b) => a.frame - b.frame);
  const segs = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const span = b.frame - a.frame;
    if (span <= 0) continue;
    const mode = a.easing || 'linear';
    const startVal = Number(a.value) || 0;
    const endVal = Number(b.value) || 0;
    let m0 = 0;
    let m1 = 0;
    const isSmooth = mode === 'smooth' && sorted.length > 2;
    if (isSmooth) {
      const km1 = i > 0 ? sorted[i - 1] : a;
      const kp1 = i + 2 < sorted.length ? sorted[i + 2] : b;
      m0 = ((endVal - (Number(km1.value) || 0)) / Math.max(1e-4, b.frame - km1.frame)) * span;
      m1 = (((Number(kp1.value) || 0) - startVal) / Math.max(1e-4, kp1.frame - a.frame)) * span;
    }
    const isHold = mode === 'hold';
    const isLinear = !isHold && !isSmooth && (mode === 'linear' || mode === 'none');
    const easeFn = (!isHold && !isSmooth && !isLinear) ? getGsapEaseFunction(mode, a.bezier) : null;
    segs.push({
      fA: a.frame,
      fB: b.frame,
      invSpan: 1 / span,
      v0: startVal,
      v1: endVal,
      delta: endVal - startVal,
      isHold,
      isSmooth,
      isLinear,
      m0,
      m1,
      easeFn
    });
  }
  const firstVal = Number(sorted[0].value);
  const lastVal = Number(sorted[sorted.length - 1].value);
  return {
    sorted,
    segs,
    f0: sorted[0].frame,
    fLast: sorted[sorted.length - 1].frame,
    firstVal: Number.isFinite(firstVal) ? firstVal : 0,
    lastVal: Number.isFinite(lastVal) ? lastVal : 0
  };
}

function sampleCompiledTrack(entry, f, fallbackValue = 0) {
  if (!entry) return fallbackValue;
  if (f <= entry.f0) return entry.firstVal;
  if (f >= entry.fLast) return entry.lastVal;
  const segs = entry.segs;
  const len = segs.length;
  if (len === 0) return entry.firstVal;

  // Binary search segment containing f
  let lo = 0;
  let hi = len - 1;
  let seg = segs[0];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segs[mid];
    if (f < s.fA) {
      hi = mid - 1;
    } else if (f > s.fB) {
      lo = mid + 1;
    } else {
      seg = s;
      break;
    }
  }
  if (seg.isHold) return f >= seg.fB ? seg.v1 : seg.v0;
  const u = clamp((f - seg.fA) * seg.invSpan, 0, 1);
  if (seg.isLinear) return seg.v0 + seg.delta * u;
  if (seg.isSmooth) {
    const u2 = u * u;
    const u3 = u2 * u;
    const val = (2 * u3 - 3 * u2 + 1) * seg.v0 + (u3 - 2 * u2 + u) * seg.m0 + (-2 * u3 + 3 * u2) * seg.v1 + (u3 - u2) * seg.m1;
    return Number.isFinite(val) ? val : seg.v1;
  }
  const e = seg.easeFn ? seg.easeFn(u) : u;
  const out = seg.v0 + seg.delta * (Number.isFinite(e) ? e : u);
  return Number.isFinite(out) ? out : fallbackValue;
}

export const GsapMotionEngine = {
  gsap,
  CustomEase,

  resolveEase: resolveGsapEaseString,
  getEaseFn: getGsapEaseFunction,
  evalEase: evalGsapEase,

  /**
   * Evaluates a numeric property track at any frame using O(log K) compiled segments
   * paired with cached GSAP ease functions.
   */
  evaluateTrackAtFrame(target, prop, frame, fallbackValue = 0, opts = null) {
    const rawList = target?.keyframes?.[prop];
    if (!Array.isArray(rawList) || rawList.length === 0) return fallbackValue;

    let list = rawList;
    if (opts?.excludePresetTags?.length) {
      list = list.filter((k) => k && !opts.excludePresetTags.includes(k.presetTag));
      if (list.length === 0) return fallbackValue;
    }
    if (opts?.onlyPresetTag) {
      list = list.filter((k) => k && k.presetTag === opts.onlyPresetTag);
      if (list.length === 0) return fallbackValue;
    }

    if (list.length === 1) {
      const val = Number(list[0].value);
      return Number.isFinite(val) ? val : fallbackValue;
    }

    const f = Number(frame);
    const sig = buildKeyframeSignature(target, prop, opts);
    const cacheKey = `${target.id || 'target'}|${prop}|${sig}`;
    let entry = getLruCache(_layerTlCache, cacheKey);
    if (!entry) {
      entry = compilePropTimeline(list);
      setLruCache(_layerTlCache, cacheKey, entry, MAX_TIMELINE_CACHE);
    }

    return sampleCompiledTrack(entry, f, fallbackValue);
  },

  /**
   * Evaluates a hex color keyframe track using GSAP easing between stops.
   */
  evaluateColorAtFrame(target, frame, fallbackHex = '#ffffff', prop = 'color') {
    const safeFb = normalizeHexColor(fallbackHex, '#ffffff');
    const rawList = target?.keyframes?.[prop];
    if (!Array.isArray(rawList) || rawList.length === 0) return safeFb;
    if (rawList.length === 1) {
      return normalizeHexColor(String(rawList[0].value), safeFb);
    }

    // Avoid allocating a sorted copy when keyframes are already ascending
    let isSorted = true;
    for (let i = 1; i < rawList.length; i++) {
      if (rawList[i].frame < rawList[i - 1].frame) {
        isSorted = false;
        break;
      }
    }
    const list = isSorted ? rawList : [...rawList].sort((a, b) => a.frame - b.frame);

    if (frame < list[0].frame) {
      return normalizeHexColor(String(list[0].value), safeFb);
    }
    if (frame === list[0].frame) {
      let idx = 0;
      while (idx + 1 < list.length && list[idx + 1].frame === list[0].frame) idx++;
      return normalizeHexColor(String(list[idx].value), safeFb);
    }
    const last = list[list.length - 1];
    if (frame >= last.frame) {
      return normalizeHexColor(String(last.value), safeFb);
    }
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (frame >= a.frame && frame <= b.frame) {
        const span = b.frame - a.frame;
        if (span <= 0) continue;
        if (frame === b.frame) {
          let idx = i + 1;
          while (idx + 1 < list.length && list[idx + 1].frame === b.frame) idx++;
          return normalizeHexColor(String(list[idx].value), safeFb);
        }
        const colA = normalizeHexColor(String(a.value), safeFb);
        if (a.easing === 'hold') return colA;
        const colB = normalizeHexColor(String(b.value), safeFb);
        const rawT = (frame - a.frame) / span;
        const mode = a.easing === 'smooth' ? 'easeInOut' : (a.easing || 'linear');
        const easedT = evalGsapEase(mode, rawT, a.bezier || [0.42, 0, 0.58, 1]);
        return lerpColorHex(colA, colB, easedT);
      }
    }
    return safeFb;
  },

  /**
   * Resolves all base transform properties for Text, Image, Video, Shape, and Sticker layers.
   */
  evaluateTransformAtFrame(layer, frame, defaultPropResolver, opts = null) {
    const base = layer?.transform || {};
    const out = {};
    for (let i = 0; i < LAYER_TRANSFORM_PROPS.length; i++) {
      const p = LAYER_TRANSFORM_PROPS[i];
      const def = p === 'scaleX' || p === 'scaleY' || p === 'scaleZ' || p === 'opacity' ? 1 : 0;
      const fb = base[p] ?? (defaultPropResolver ? defaultPropResolver(layer, p) : def);
      let v = this.evaluateTrackAtFrame(layer, p, frame, fb, opts);
      if (p === 'extrudeDepth') v = Math.max(0, v);
      out[p] = v;
    }
    return out;
  },

  /**
   * Checks whether a layer uses unit-based (per-char, per-word, per-line, wave) text animation.
   */
  isUnitTextAnimation(layer) {
    if (!layer || layer.type !== 'text') return false;
    const u = layer.textAnimUnit;
    return u === 'char' || u === 'word' || u === 'line' || u === 'wave';
  },

  /**
   * Evaluates deterministic per-frame audio Beat Sync impulse (scale pulse, bounce Y,
   * alternating rotation swing, flash brightness) eased with GSAP curves.
   * Works identically across WebView, Native GPU preview, Baked Chunks, and MP4 export.
   */
  evaluateBeatSyncAtFrame(layer, frame, beatMarkers = [], fps = 30) {
    const neutral = {
      active: false,
      pulseNorm: 0,
      scaleMul: 1,
      dx: 0,
      dy: 0,
      rotDelta: 0,
      brightDelta: 0,
      beatFrame: null
    };
    const bs = layer?.beatSync;
    if (!bs || !bs.enabled || !Array.isArray(beatMarkers) || beatMarkers.length === 0) {
      return neutral;
    }

    const f = Number(frame) || 0;
    const triggerEvery = Math.max(1, Math.min(8, Math.round(Number(bs.triggerEvery) || 1)));
    const decayFrames = Math.max(2, Math.min(45, Number(bs.decayFrames) || Math.round((Number(fps) || 30) * 0.34)));
    const mode = bs.mode || 'pulse';
    const amp = clamp(Number.isFinite(Number(bs.intensity)) ? Number(bs.intensity) : 0.75, 0.05, 2.5);

    // Find latest triggered beat at or before frame (beats usually ascending; handle safely)
    let latestBeat = -Infinity;
    let latestOrdinal = 0;
    let stepOrd = 0;
    for (let i = 0; i < beatMarkers.length; i++) {
      const bf = Number(beatMarkers[i]);
      if (!Number.isFinite(bf)) continue;
      if (i % triggerEvery !== 0) continue;
      if (bf <= f && bf >= latestBeat) {
        latestBeat = bf;
        latestOrdinal = stepOrd;
      }
      stepOrd++;
    }

    if (!Number.isFinite(latestBeat)) return neutral;
    const dt = f - latestBeat;
    if (dt < 0 || dt > decayFrames) return neutral;

    const u = clamp(dt / decayFrames, 0, 1);
    const easeKind = (mode === 'zoomKick' || mode === 'bounceY') ? 'easeOut' : 'sineInOut';
    const pulseNorm = u <= 0 ? 1 : Math.max(0, 1 - evalGsapEase(easeKind, u));
    if (pulseNorm <= 0.001) return neutral;

    const sign = (latestOrdinal % 2 === 0) ? 1 : -1;
    let scaleMul = 1;
    let dx = 0;
    let dy = 0;
    let rotDelta = 0;
    let brightDelta = 0;

    switch (mode) {
      case 'zoomKick':
        scaleMul = 1 + pulseNorm * 0.24 * amp;
        dy = -pulseNorm * 6 * amp;
        break;
      case 'bounceY':
        dy = -pulseNorm * 34 * amp;
        scaleMul = 1 + pulseNorm * 0.06 * amp;
        break;
      case 'swing':
        rotDelta = sign * pulseNorm * 9.5 * amp;
        dx = sign * pulseNorm * 16 * amp;
        scaleMul = 1 + pulseNorm * 0.05 * amp;
        break;
      case 'flash':
        brightDelta = pulseNorm * 0.42 * amp;
        scaleMul = 1 + pulseNorm * 0.04 * amp;
        break;
      case 'combo':
        scaleMul = 1 + pulseNorm * 0.16 * amp;
        dy = -pulseNorm * 22 * amp;
        rotDelta = sign * pulseNorm * 5.5 * amp;
        brightDelta = pulseNorm * 0.18 * amp;
        break;
      case 'pulse':
      default:
        scaleMul = 1 + pulseNorm * 0.15 * amp;
        brightDelta = pulseNorm * 0.07 * amp;
        break;
    }

    return {
      active: true,
      pulseNorm,
      scaleMul: clamp(scaleMul, 0.5, 2.5),
      dx,
      dy,
      rotDelta,
      brightDelta: clamp(brightDelta, -0.5, 1.2),
      beatFrame: latestBeat
    };
  },

  /**
   * Builds and seeks a paused staggered GSAP timeline for unit-based Text animations:
   * - 'char': Per Huruf
   * - 'word': Per Kata
   * - 'line': Per Baris
   * - 'wave': Gelombang (continuous GSAP-shaped sinusoidal wave + optional preset stagger)
   * Accepts either a glyph count number (backward-compatible) or layout metadata object.
   */
  evaluateTextCharState(layer, frame, layoutOrCount = 1, defaultPropResolver = null, fps = 30) {
    if (!layer || layer.type !== 'text') return null;
    const unit = layer.textAnimUnit || 'sentence';
    if (unit !== 'char' && unit !== 'word' && unit !== 'line' && unit !== 'wave') {
      return null;
    }
    const isWave = unit === 'wave';
    if (!isWave && !layer.keyframes) {
      return null;
    }

    const meta = (layoutOrCount && typeof layoutOrCount === 'object')
      ? layoutOrCount
      : {
          charCount: Number(layoutOrCount) || 1,
          wordCount: Number(layoutOrCount) || 1,
          lineCount: 1,
          glyphToWord: null,
          glyphToLine: null
        };

    const base = layer.transform || {};
    const N = Math.max(1, Math.round(meta.charCount) || 1);
    const unitCount = unit === 'word'
      ? Math.max(1, Math.round(meta.wordCount) || N)
      : unit === 'line'
        ? Math.max(1, Math.round(meta.lineCount) || 1)
        : N;

    let fullSig = `${layer.id || 'txt'}|${unit}|N${N}|U${unitCount}|${base.x ?? 0},${base.y ?? 0},${base.scaleX ?? 1},${base.scaleY ?? 1},${base.rotation ?? 0},${base.rotX ?? 0},${base.rotY ?? 0},${base.opacity ?? 1}|`;
    for (let pi = 0; pi < TEXT_CHAR_PROPS.length; pi++) {
      const prop = TEXT_CHAR_PROPS[pi];
      fullSig += `${prop}:${buildKeyframeSignature(layer, prop)}|`;
    }

    let entry = getLruCache(_charTlCache, fullSig);
    if (!entry) {
      const categories = [];
      let maxAbsDx = 0;
      let maxAbsDy = 0;

      for (const cat of ['in', 'out', 'combo']) {
        let minF = Infinity;
        let maxF = -Infinity;
        const propsUsed = [];
        for (const prop of TEXT_CHAR_PROPS) {
          const arr = layer.keyframes?.[prop];
          if (!Array.isArray(arr)) continue;
          const tagged = arr.filter((k) => k.presetTag === cat);
          if (tagged.length === 0) continue;
          propsUsed.push(prop);
          for (const k of tagged) {
            if (k.frame < minF) minF = k.frame;
            if (k.frame > maxF) maxF = k.frame;
          }
        }
        if (propsUsed.length === 0 || !Number.isFinite(minF) || !Number.isFinite(maxF)) continue;

        const span = Math.max(1, maxF - minF);
        const restRefFrame = cat === 'in' ? maxF : minF;
        const restVals = {};
        for (const prop of propsUsed) {
          const defVal = defaultPropResolver ? defaultPropResolver(layer, prop) : (prop === 'scaleX' || prop === 'scaleY' || prop === 'opacity' ? 1 : 0);
          const fb = base[prop] ?? defVal;
          restVals[prop] = cat === 'combo'
            ? fb
            : this.evaluateTrackAtFrame(layer, prop, restRefFrame, fb, { onlyPresetTag: cat });
        }

        for (const k of (layer.keyframes?.x || [])) {
          if (k.presetTag === cat) maxAbsDx = Math.max(maxAbsDx, Math.abs(Number(k.value) - (restVals.x ?? (base.x ?? 0))));
        }
        for (const k of (layer.keyframes?.y || [])) {
          if (k.presetTag === cat) maxAbsDy = Math.max(maxAbsDy, Math.abs(Number(k.value) - (restVals.y ?? (base.y ?? 0))));
        }

        // Build lightweight per-property compiled tracks instead of N*K GSAP tween objects
        const unitPortion = unitCount <= 1
          ? 1
          : (cat === 'combo'
              ? Math.max(0.45, Math.min(0.78, 2.6 / Math.sqrt(unitCount)))
              : Math.max(0.28, Math.min(0.68, 2.2 / Math.sqrt(unitCount))));
        const unitDur = Math.max(1e-4, span * unitPortion);
        const staggerSpan = Math.max(0, span - unitDur);
        const staggerEach = unitCount > 1 ? staggerSpan / (unitCount - 1) : 0;

        const propTracks = {};
        for (const prop of propsUsed) {
          const tagged = (layer.keyframes[prop] || [])
            .filter((k) => k.presetTag === cat)
            .sort((a, b) => a.frame - b.frame);
          if (tagged.length === 0) continue;
          propTracks[prop] = compilePropTimeline(tagged);
        }

        categories.push({
          cat,
          minF,
          maxF,
          span,
          unitDur,
          invUnitDur: 1 / unitDur,
          staggerEach,
          propsUsed,
          restVals,
          propTracks
        });
      }

      if (categories.length === 0 && !isWave) return null;

      entry = {
        categories,
        maxPadX: Math.min(520, Math.max(isWave ? 72 : 56, Math.ceil(maxAbsDx + 72))),
        maxPadY: Math.min(360, Math.max(isWave ? 84 : 56, Math.ceil(maxAbsDy + 72)))
      };
      setLruCache(_charTlCache, fullSig, entry, MAX_CHAR_TIMELINE_CACHE);
    }

    const { categories, maxPadX, maxPadY } = entry;
    const catCount = categories.length;
    const catActive = new Array(catCount);
    const catLocalT = new Array(catCount);
    let isAnimating = isWave;
    for (let ci = 0; ci < catCount; ci++) {
      const c = categories[ci];
      const active = c.cat === 'in'
        ? frame <= c.maxF
        : c.cat === 'out'
          ? frame >= c.minF
          : (frame >= c.minF && frame < c.maxF);
      catActive[ci] = active;
      if (active) {
        isAnimating = true;
        catLocalT[ci] = clamp(frame - c.minF, 0, c.span);
      } else {
        catLocalT[ci] = 0;
      }
    }

    if (!isAnimating) {
      return {
        active: true,
        isAnimating: false,
        unit,
        maxPadX: 56,
        maxPadY: 56,
        getCharDelta: () => ({
          dx: 0, dy: 0, sxMul: 1, syMul: 1, dRot: 0, dRotX: 0, dRotY: 0, opMul: 1
        })
      };
    }

    const glyphToWord = Array.isArray(meta.glyphToWord) ? meta.glyphToWord : null;
    const glyphToLine = Array.isArray(meta.glyphToLine) ? meta.glyphToLine : null;
    const safeFps = Math.max(1, Number(fps) || 30);
    const waveTimeSec = (Number(frame) || 0) / safeFps;
    const waveFontBase = Math.max(12, Number(layer.textProps?.fontSize) || 64);
    const waveAmpY = clamp(waveFontBase * 0.22, 8, 28);

    return {
      active: true,
      isAnimating: true,
      unit,
      maxPadX,
      maxPadY,
      getCharDelta: (charIndex) => {
        const glyphClamped = Math.max(0, Math.min(N - 1, charIndex));
        let unitIdx = glyphClamped;
        if (unit === 'word') {
          unitIdx = glyphToWord && glyphClamped < glyphToWord.length
            ? Math.max(0, Math.min(unitCount - 1, glyphToWord[glyphClamped]))
            : Math.max(0, Math.min(unitCount - 1, glyphClamped));
        } else if (unit === 'line') {
          unitIdx = glyphToLine && glyphClamped < glyphToLine.length
            ? Math.max(0, Math.min(unitCount - 1, glyphToLine[glyphClamped]))
            : 0;
        }

        let dx = 0;
        let dy = 0;
        let sxMul = 1;
        let syMul = 1;
        let dRot = 0;
        let dRotX = 0;
        let dRotY = 0;
        let opMul = 1;

        for (let ci = 0; ci < catCount; ci++) {
          if (!catActive[ci]) continue;
          const c = categories[ci];
          const unitStart = unitIdx * c.staggerEach;
          const unitFrac = clamp((catLocalT[ci] - unitStart) * c.invUnitDur, 0, 1);
          const sampleFrame = c.minF + unitFrac * c.span;
          for (let pi = 0; pi < c.propsUsed.length; pi++) {
            const prop = c.propsUsed[pi];
            const track = c.propTracks[prop];
            if (!track) continue;
            const rest = c.restVals[prop] ?? (base[prop] ?? (prop === 'scaleX' || prop === 'scaleY' || prop === 'opacity' ? 1 : 0));
            const val = sampleCompiledTrack(track, sampleFrame, rest);
            if (prop === 'x') dx += (val - rest);
            else if (prop === 'y') dy += (val - rest);
            else if (prop === 'scaleX') sxMul *= Math.abs(rest) > 1e-4 ? (val / rest) : val;
            else if (prop === 'scaleY') syMul *= Math.abs(rest) > 1e-4 ? (val / rest) : val;
            else if (prop === 'rotation') dRot += (val - rest);
            else if (prop === 'rotX') dRotX += (val - rest);
            else if (prop === 'rotY') dRotY += (val - rest);
            else if (prop === 'opacity') {
              const factor = rest > 1e-4 ? Math.max(0, Math.min(1.5, val / rest)) : Math.max(0, val);
              opMul *= factor;
            }
          }
        }

        if (isWave) {
          const phase = waveTimeSec * 4.4 - glyphClamped * 0.58;
          // Shape sine oscillation through GSAP's sine.inOut feel for organic crest/trough dwell
          const sinRaw = Math.sin(phase);
          const waveY = sinRaw * waveAmpY;
          const crestBias = 0.5 + 0.5 * Math.cos(phase);
          const easedCrest = evalGsapEase('sineInOut', crestBias);
          dy += waveY;
          dRot += Math.cos(phase) * 7.5;
          dRotY += Math.sin(phase * 0.7) * 10;
          const wScale = 0.94 + easedCrest * 0.14;
          sxMul *= wScale;
          syMul *= wScale;
        }

        return {
          dx,
          dy,
          sxMul,
          syMul,
          dRot,
          dRotX,
          dRotY,
          opMul: Math.max(0, Math.min(1, opMul))
        };
      }
    };
  },

  /**
   * Applies optimized easing profiles to layer keyframes (covering Text, Image, Video, Shape, Stickers, and Multi-Stage Sequences).
   */
  enhancePresetKeyframesWithGsap(layer, category, presetId) {
    if (!layer?.keyframes || !category) return;
    const isSticker = Boolean(layer.isSticker || layer.stickerSource || (layer.type === 'image' && String(layer.name || '').toLowerCase().includes('stiker')));
    const isMultiStage = Boolean(presetId && (presetId.startsWith('seq') || presetId.startsWith('textSeq')));
    const isElasticIn = presetId === 'bounceIn' || presetId === 'rubberIn' || presetId === 'popUp' || presetId === 'textPopBounce' || presetId === 'textElasticPop' || isSticker;
    const smoothIn = isElasticIn ? 'easeOutBack' : 'expoOut';
    const smoothOut = (presetId === 'shrinkBounceOut' || presetId === 'textZoomBurstOut') ? 'anticipate' : 'expoIn';

    for (const prop of Object.keys(layer.keyframes)) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list) || list.length < 2) continue;
      // Only enhance segments belonging strictly to this preset category
      const taggedIdxs = [];
      for (let i = 0; i < list.length; i++) {
        if (list[i]?.presetTag === category) taggedIdxs.push(i);
      }
      if (taggedIdxs.length < 2) continue;
      const lastTaggedIdx = taggedIdxs[taggedIdxs.length - 1];
      for (let ti = 0; ti < taggedIdxs.length - 1; ti++) {
        const i = taggedIdxs[ti];
        const kf = list[i];
        if (!kf || i >= lastTaggedIdx) continue;
        if (isMultiStage) {
          if (kf.easing === 'linear' && (prop === 'scaleX' || prop === 'scaleY' || prop === 'rotY' || prop === 'rotX')) {
            kf.easing = category === 'out' ? 'anticipate' : 'easeOutBack';
          }
          continue;
        }
        if (category === 'in' && (prop === 'scaleX' || prop === 'scaleY') && ti === 0 && (kf.easing === 'easeOut' || kf.easing === 'expoOut' || kf.easing === 'linear')) {
          if (presetId === 'zoomIn' || presetId === 'spinIn' || presetId === 'popUp' || presetId === 'bounceIn' || presetId === 'textPopBounce' || presetId === 'textElasticPop' || isSticker) {
            kf.easing = smoothIn;
          }
        } else if (category === 'out' && (prop === 'scaleX' || prop === 'scaleY' || prop === 'x' || prop === 'y' || prop === 'rotation') && ti === 0 && (kf.easing === 'easeIn' || kf.easing === 'expoIn')) {
          if (prop === 'scaleX' || prop === 'scaleY' || kf.easing === 'easeIn') {
            kf.easing = smoothOut;
          }
        } else if (category === 'combo' && kf.easing === 'linear' && (prop === 'rotation' || prop === 'scaleX' || prop === 'scaleY' || prop === 'rotY' || prop === 'x' || prop === 'y')) {
          if (presetId !== 'rotate360' && presetId !== 'shake' && presetId !== 'textWiggle') {
            kf.easing = 'sineInOut';
          }
        }
      }
    }
  },

  /**
   * Smooth live GSAP tween for 3D camera presets, zoom/pan transitions, and UI controls.
   */
  tweenProps(target, toProps, { duration = 0.28, ease = 'power3.out', onUpdate = null, onComplete = null } = {}) {
    ensureGsapReady();
    if (!target || typeof target !== 'object') return null;
    try {
      return gsap.to(target, {
        ...toProps,
        duration,
        ease,
        overwrite: 'auto',
        onUpdate,
        onComplete
      });
    } catch {
      Object.assign(target, toProps);
      onUpdate?.();
      onComplete?.();
      return null;
    }
  },

  /**
   * Subtle compositor-thread entrance stagger for bottom sheet contents (zero GSAP CSSPlugin warning overhead).
   */
  animateUiSheetOpen(sheetEl) {
    if (typeof document === 'undefined' || !sheetEl) return;
    try {
      const bodyEl = sheetEl.querySelector('.offcanvas-body');
      if (!bodyEl || !bodyEl.children || bodyEl.children.length === 0) return;
      let count = 0;
      for (let i = 0; i < bodyEl.children.length && count < 6; i++) {
        const child = bodyEl.children[i];
        if (!child || child.classList?.contains('d-none')) continue;
        runUiWaapi(
          child,
          [
            { transform: 'translate3d(0, 10px, 0)', opacity: 0 },
            { transform: 'translate3d(0, 0, 0)', opacity: 1 }
          ],
          { duration: 190, delay: count * 20 }
        );
        count++;
      }
    } catch {}
  },

  /**
   * Smooth stagger transition when switching bottom toolbar between Root and Clip tools.
   */
  animateUiToolbarSwap(containerEl) {
    if (typeof document === 'undefined' || !containerEl) return;
    try {
      const btns = containerEl.querySelectorAll('.mf-nav-back-btn, .mf-nav-btn');
      if (!btns || btns.length === 0) return;
      const limit = Math.min(btns.length, 9);
      for (let i = 0; i < limit; i++) {
        runUiWaapi(
          btns[i],
          [
            { transform: 'translate3d(0, 8px, 0)', opacity: 0.2 },
            { transform: 'translate3d(0, 0, 0)', opacity: 1 }
          ],
          { duration: 170, delay: i * 14 }
        );
      }
    } catch {}
  },

  /**
   * Smooth pop entrance for Bootstrap modal dialogs.
   */
  animateUiModalShow(modalEl) {
    if (typeof document === 'undefined' || !modalEl) return;
    try {
      const content = modalEl.querySelector('.modal-content') || modalEl;
      runUiWaapi(
        content,
        [
          { transform: 'translate3d(0, 12px, 0) scale(0.97)', opacity: 0.7 },
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
        ],
        { duration: 190 }
      );
    } catch {}
  },

  /**
   * Subtle pop entrance for editor toast notifications.
   */
  animateUiToast(toastEl) {
    if (typeof document === 'undefined' || !toastEl) return;
    try {
      runUiWaapi(
        toastEl,
        [
          { transform: 'translate3d(0, 12px, 0) scale(0.95)' },
          { transform: 'translate3d(0, 0, 0) scale(1)' }
        ],
        { duration: 200, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' }
      );
    } catch {}
  },

  /**
   * Tactile micro-bounce feedback for clicked buttons/tiles.
   */
  pulseUiControl(el) {
    if (typeof document === 'undefined' || !el) return;
    try {
      runUiWaapi(
        el,
        [
          { transform: 'scale(0.94)' },
          { transform: 'scale(1)' }
        ],
        { duration: 160, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
      );
    } catch {}
  },

  killTweensOf(target) {
    try {
      if (!target) return;
      if (target._lkUiAnim) {
        try { target._lkUiAnim.cancel(); } catch {}
        target._lkUiAnim = null;
      }
      gsap.killTweensOf(target);
    } catch {}
  },

  pruneCachesForProject(activeIds) {
    if (!activeIds || (activeIds instanceof Set && activeIds.size === 0)) {
      this.clearCaches();
      return;
    }
    const keep = activeIds instanceof Set ? activeIds : new Set(activeIds);
    for (const key of [..._layerTlCache.keys()]) {
      const sep = key.indexOf('|');
      const id = sep > 0 ? key.slice(0, sep) : key;
      if (!keep.has(id)) _layerTlCache.delete(key);
    }
    for (const key of [..._charTlCache.keys()]) {
      const sep = key.indexOf('|');
      const id = sep > 0 ? key.slice(0, sep) : key;
      if (!keep.has(id)) _charTlCache.delete(key);
    }
  },

  getCacheStats() {
    return {
      layerTl: _layerTlCache.size,
      charTl: _charTlCache.size,
      customEase: _customEaseCache.size,
      easeFn: _easeFnCache.size,
      gsapRegistryCustomEase: countGsapRegistryCustomEases(),
      limits: {
        layerTl: MAX_TIMELINE_CACHE,
        charTl: MAX_CHAR_TIMELINE_CACHE,
        customEase: MAX_CUSTOM_EASE_CACHE,
        easeFn: MAX_EASE_FN_CACHE
      }
    };
  },

  clearCaches() {
    _layerTlCache.clear();
    _charTlCache.clear();
    for (const easeName of _customEaseCache.values()) {
      unregisterGsapCustomEase(easeName);
    }
    _customEaseCache.clear();
    _easeFnCache.clear();
  }
};
