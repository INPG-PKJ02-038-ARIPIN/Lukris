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
    gsap.ticker.lagSmoothing(0);
  } catch {}
  _registered = true;
}

ensureGsapReady();

const MAX_TIMELINE_CACHE = 96;
const _easeFnCache = new Map();
const _customEaseCache = new Map();
const _layerTlCache = new Map();
const _charTlCache = new Map();

const LAYER_TRANSFORM_PROPS = [
  'x', 'y', 'z',
  'scaleX', 'scaleY', 'scaleZ',
  'extrudeDepth',
  'rotation', 'rotX', 'rotY',
  'opacity', 'anchorX', 'anchorY'
];

const TEXT_CHAR_PROPS = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'rotX', 'rotY', 'opacity'];

function getOrCreateBezierEase(bezier) {
  const safe = Array.isArray(bezier) && bezier.length >= 4 ? bezier : [0.42, 0, 0.58, 1];
  const x1 = clamp(Number.isFinite(Number(safe[0])) ? Number(safe[0]) : 0.42, 0, 1);
  const y1 = clamp(Number.isFinite(Number(safe[1])) ? Number(safe[1]) : 0, -2, 3);
  const x2 = clamp(Number.isFinite(Number(safe[2])) ? Number(safe[2]) : 0.58, 0, 1);
  const y2 = clamp(Number.isFinite(Number(safe[3])) ? Number(safe[3]) : 1, -2, 3);
  const key = `${x1.toFixed(4)}_${y1.toFixed(4)}_${x2.toFixed(4)}_${y2.toFixed(4)}`;
  let easeName = _customEaseCache.get(key);
  if (!easeName) {
    easeName = `lukrisBez_${_customEaseCache.size + 1}`;
    try {
      const path = `M0,0 C${x1.toFixed(4)},${y1.toFixed(4)} ${x2.toFixed(4)},${y2.toFixed(4)} 1,1`;
      CustomEase.create(easeName, path);
    } catch {
      easeName = 'power2.inOut';
    }
    _customEaseCache.set(key, easeName);
  }
  return easeName;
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
  let fn = _easeFnCache.get(easeSpec);
  if (!fn) {
    fn = gsap.parseEase(easeSpec) || gsap.parseEase('none');
    if (fn) _easeFnCache.set(easeSpec, fn);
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
    sig += `${k.frame}=${k.value}@${k.easing || 'linear'}[${b}];`;
  }
  return sig;
}

function setLruCache(map, key, val, limit = MAX_TIMELINE_CACHE) {
  if (map.size >= limit) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) {
      const old = map.get(firstKey);
      try { old?.tl?.kill?.(); } catch {}
      map.delete(firstKey);
    }
  }
  map.set(key, val);
}

/**
 * Evaluates a single keyframe track deterministically via a cached paused GSAP timeline
 * (plus Catmull-Rom 'smooth' spline interpolation where configured).
 */
function compilePropTimeline(list) {
  const sorted = [...list].sort((a, b) => a.frame - b.frame);
  const state = { v: Number(sorted[0].value) || 0 };
  const tl = gsap.timeline({ paused: true });
  const f0 = sorted[0].frame;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const span = Math.max(0, b.frame - a.frame);
    if (span <= 0) continue;
    const mode = a.easing || 'linear';
    const startVal = Number(a.value) || 0;
    const endVal = Number(b.value) || 0;

    if (mode === 'hold') {
      tl.set(state, { v: startVal }, a.frame - f0);
      tl.set(state, { v: endVal }, b.frame - f0);
      continue;
    }

    if (mode === 'smooth' && sorted.length > 2) {
      // Sample Catmull-Rom spline with GSAP linear micro-steps cleanly into the timeline
      const km1 = i > 0 ? sorted[i - 1] : a;
      const kp1 = i + 2 < sorted.length ? sorted[i + 2] : b;
      const v0 = startVal;
      const v1 = endVal;
      const m0 = ((v1 - (Number(km1.value) || 0)) / Math.max(1e-4, b.frame - km1.frame)) * span;
      const m1 = (((Number(kp1.value) || 0) - v0) / Math.max(1e-4, kp1.frame - a.frame)) * span;
      const segs = Math.min(12, Math.max(4, Math.ceil(span / 4)));
      let prevV = v0;
      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        const u2 = u * u;
        const u3 = u2 * u;
        const nextV = (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1;
        const segDur = span / segs;
        const segStart = (a.frame - f0) + ((s - 1) / segs) * span;
        tl.fromTo(
          state,
          { v: prevV },
          { v: Number.isFinite(nextV) ? nextV : endVal, duration: segDur, ease: 'none', immediateRender: false },
          segStart
        );
        prevV = nextV;
      }
      continue;
    }

    const easeSpec = resolveGsapEaseString(mode, a.bezier);
    tl.fromTo(
      state,
      { v: startVal },
      { v: endVal, duration: span, ease: easeSpec, immediateRender: false },
      a.frame - f0
    );
  }

  return { tl, state, sorted, f0, fLast: sorted[sorted.length - 1].frame };
}

export const GsapMotionEngine = {
  gsap,
  CustomEase,

  resolveEase: resolveGsapEaseString,
  getEaseFn: getGsapEaseFunction,
  evalEase: evalGsapEase,

  /**
   * Evaluates a numeric property track at any frame using a cached paused GSAP timeline.
   */
  evaluateTrackAtFrame(target, prop, frame, fallbackValue = 0, opts = null) {
    const rawList = target?.keyframes?.[prop];
    if (!Array.isArray(rawList) || rawList.length === 0) return fallbackValue;

    let list = rawList;
    if (opts?.excludePresetTags?.length) {
      list = rawList.filter((k) => !opts.excludePresetTags.includes(k.presetTag));
      if (list.length === 0) return fallbackValue;
    } else if (opts?.onlyPresetTag) {
      list = rawList.filter((k) => k.presetTag === opts.onlyPresetTag);
      if (list.length === 0) return fallbackValue;
    }

    if (list.length === 1) {
      const val = Number(list[0].value);
      return Number.isFinite(val) ? val : fallbackValue;
    }

    const f = Number(frame);
    const sig = buildKeyframeSignature(target, prop, opts);
    const cacheKey = `${target.id || 'target'}|${prop}|${sig}`;
    let entry = _layerTlCache.get(cacheKey);
    if (!entry) {
      entry = compilePropTimeline(list);
      setLruCache(_layerTlCache, cacheKey, entry);
    }

    const { sorted, f0, fLast, tl, state } = entry;
    if (f <= f0) return Number(sorted[0].value) ?? fallbackValue;
    if (f >= fLast) return Number(sorted[sorted.length - 1].value) ?? fallbackValue;

    const localTime = clamp(f - f0, 0, Math.max(0, fLast - f0));
    tl.time(localTime, true);
    return Number.isFinite(state.v) ? state.v : fallbackValue;
  },

  /**
   * Evaluates a hex color keyframe track using GSAP easing between stops.
   */
  evaluateColorAtFrame(target, frame, fallbackHex = '#ffffff', prop = 'color') {
    const safeFb = normalizeHexColor(fallbackHex, '#ffffff');
    const list = target?.keyframes?.[prop];
    if (!Array.isArray(list) || list.length === 0) return safeFb;
    if (list.length === 1 || frame <= list[0].frame) {
      return normalizeHexColor(String(list[0].value), safeFb);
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
        if (span <= 0 || frame === b.frame) return normalizeHexColor(String(b.value), safeFb);
        if (a.easing === 'hold') return normalizeHexColor(String(a.value), safeFb);
        const rawT = (frame - a.frame) / span;
        const mode = a.easing === 'smooth' ? 'easeInOut' : (a.easing || 'linear');
        const easedT = evalGsapEase(mode, rawT, a.bezier || [0.42, 0, 0.58, 1]);
        return lerpColorHex(String(a.value), String(b.value), easedT);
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

    let entry = _charTlCache.get(fullSig);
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

        // Build per-unit delta timeline driven by native GSAP stagger
        const unitPortion = unitCount <= 1
          ? 1
          : (cat === 'combo'
              ? Math.max(0.45, Math.min(0.78, 2.6 / Math.sqrt(unitCount)))
              : Math.max(0.28, Math.min(0.68, 2.2 / Math.sqrt(unitCount))));
        const unitDur = Math.max(1e-4, span * unitPortion);
        const staggerSpan = Math.max(0, span - unitDur);
        const staggerEach = unitCount > 1 ? staggerSpan / (unitCount - 1) : 0;

        const proxies = new Array(unitCount);
        for (let ci = 0; ci < unitCount; ci++) {
          proxies[ci] = {
            x: restVals.x ?? (base.x ?? 0),
            y: restVals.y ?? (base.y ?? 0),
            scaleX: restVals.scaleX ?? (base.scaleX ?? 1),
            scaleY: restVals.scaleY ?? (base.scaleY ?? 1),
            rotation: restVals.rotation ?? (base.rotation ?? 0),
            rotX: restVals.rotX ?? (base.rotX ?? 0),
            rotY: restVals.rotY ?? (base.rotY ?? 0),
            opacity: restVals.opacity ?? (base.opacity ?? 1)
          };
        }

        const tl = gsap.timeline({ paused: true });
        for (const prop of propsUsed) {
          const tagged = (layer.keyframes[prop] || [])
            .filter((k) => k.presetTag === cat)
            .sort((a, b) => a.frame - b.frame);
          if (tagged.length === 0) continue;

          for (let ci = 0; ci < unitCount; ci++) {
            const proxy = proxies[ci];
            const unitStart = ci * staggerEach;
            const firstVal = Number(tagged[0].value);
            proxy[prop] = Number.isFinite(firstVal) ? firstVal : (restVals[prop] ?? 0);
            if (tagged.length === 1) {
              tl.set(proxy, { [prop]: proxy[prop] }, unitStart);
              continue;
            }
            for (let ki = 0; ki < tagged.length - 1; ki++) {
              const ka = tagged[ki];
              const kb = tagged[ki + 1];
              const segStartFrac = (ka.frame - minF) / span;
              const segEndFrac = (kb.frame - minF) / span;
              const segDur = Math.max(1e-4, (segEndFrac - segStartFrac) * unitDur);
              const segAt = unitStart + segStartFrac * unitDur;
              const aVal = Number(ka.value);
              const bVal = Number(kb.value);
              const easeStr = resolveGsapEaseString(ka.easing || 'easeOut', ka.bezier);
              tl.fromTo(
                proxy,
                { [prop]: Number.isFinite(aVal) ? aVal : 0 },
                { [prop]: Number.isFinite(bVal) ? bVal : 0, duration: segDur, ease: easeStr, immediateRender: false },
                segAt
              );
            }
          }
        }

        categories.push({
          cat,
          minF,
          maxF,
          span,
          propsUsed,
          restVals,
          proxies,
          tl
        });
      }

      if (categories.length === 0 && !isWave) return null;

      entry = {
        categories,
        maxPadX: Math.min(520, Math.max(isWave ? 72 : 56, Math.ceil(maxAbsDx + 72))),
        maxPadY: Math.min(360, Math.max(isWave ? 84 : 56, Math.ceil(maxAbsDy + 72)))
      };
      setLruCache(_charTlCache, fullSig, entry, 48);
    }

    const { categories, maxPadX, maxPadY } = entry;
    let isAnimating = isWave;
    for (let ci = 0; ci < categories.length; ci++) {
      const c = categories[ci];
      const active = c.cat === 'in'
        ? frame <= c.maxF
        : c.cat === 'out'
          ? frame >= c.minF
          : (frame >= c.minF && frame < c.maxF);
      c._active = active;
      if (active) {
        isAnimating = true;
        const localT = clamp(frame - c.minF, 0, c.span);
        c.tl.time(localT, true);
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

        for (let ci = 0; ci < categories.length; ci++) {
          const c = categories[ci];
          if (!c._active) continue;
          const proxy = c.proxies[unitIdx];
          if (!proxy) continue;
          for (let pi = 0; pi < c.propsUsed.length; pi++) {
            const prop = c.propsUsed[pi];
            const val = proxy[prop];
            const rest = c.restVals[prop] ?? (base[prop] ?? (prop === 'scaleX' || prop === 'scaleY' || prop === 'opacity' ? 1 : 0));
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
   * Applies optimized GSAP easing profiles to layer keyframes (covering Text, Image, Video, Shape, Stickers, and Multi-Stage Sequences).
   */
  enhancePresetKeyframesWithGsap(layer, category, presetId) {
    if (!layer?.keyframes || !category) return;
    const isSticker = Boolean(layer.isSticker || layer.stickerSource || (layer.type === 'image' && String(layer.name || '').toLowerCase().includes('stiker')));
    const isMultiStage = Boolean(presetId && (presetId.startsWith('seq') || presetId.startsWith('textSeq')));
    const smoothIn = (presetId === 'bounceIn' || presetId === 'rubberIn' || presetId === 'popUp' || presetId === 'textPopBounce' || presetId === 'textElasticPop' || isSticker)
      ? 'easeOutBack'
      : 'easeOut';
    const smoothOut = (presetId === 'shrinkBounceOut' || presetId === 'textZoomBurstOut') ? 'anticipate' : 'easeIn';

    for (const prop of Object.keys(layer.keyframes)) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list) || list.length < 2) continue;
      for (let i = 0; i < list.length - 1; i++) {
        const kf = list[i];
        if (!kf || kf.presetTag !== category) continue;
        if (isMultiStage) {
          // Multi-stage presets keep explicit segment curves; upgrade generic easeOut/easeIn to GSAP expo/back curves
          if (kf.easing === 'linear' && (prop === 'scaleX' || prop === 'scaleY' || prop === 'rotY' || prop === 'rotX')) {
            kf.easing = category === 'out' ? 'anticipate' : 'easeOutBack';
          }
          continue;
        }
        if (category === 'in' && (prop === 'scaleX' || prop === 'scaleY') && i === 0 && (kf.easing === 'easeOut' || kf.easing === 'linear')) {
          if (presetId === 'zoomIn' || presetId === 'spinIn' || presetId === 'popUp' || presetId === 'bounceIn' || presetId === 'textPopBounce' || presetId === 'textElasticPop' || isSticker) {
            kf.easing = smoothIn;
          }
        } else if (category === 'out' && (prop === 'scaleX' || prop === 'scaleY') && i === 0 && kf.easing === 'easeIn') {
          kf.easing = smoothOut;
        } else if (category === 'combo' && kf.easing === 'linear' && (prop === 'rotation' || prop === 'scaleX' || prop === 'scaleY' || prop === 'rotY')) {
          if (presetId !== 'rotate360' && presetId !== 'shake' && presetId !== 'textWiggle') {
            kf.easing = 'easeInOut';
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
   * Subtle GSAP entrance stagger for bottom sheet contents (clears inline transform/opacity cleanly on completion).
   */
  animateUiSheetOpen(sheetEl) {
    if (typeof document === 'undefined' || !sheetEl) return;
    ensureGsapReady();
    try {
      const bodyEl = sheetEl.querySelector('.offcanvas-body');
      if (!bodyEl || !bodyEl.children || bodyEl.children.length === 0) return;
      const targets = [];
      for (let i = 0; i < bodyEl.children.length && targets.length < 6; i++) {
        const child = bodyEl.children[i];
        if (child && !child.classList?.contains('d-none')) targets.push(child);
      }
      if (targets.length === 0) return;
      gsap.killTweensOf(targets);
      gsap.fromTo(
        targets,
        { y: 12, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.22,
          stagger: 0.025,
          ease: 'power2.out',
          overwrite: 'auto',
          clearProps: 'transform,opacity'
        }
      );
    } catch {}
  },

  /**
   * Smooth GSAP stagger transition when switching bottom toolbar between Root and Clip tools.
   */
  animateUiToolbarSwap(containerEl) {
    if (typeof document === 'undefined' || !containerEl) return;
    ensureGsapReady();
    try {
      const btns = containerEl.querySelectorAll('.mf-nav-back-btn, .mf-nav-btn');
      if (!btns || btns.length === 0) return;
      const targets = Array.prototype.slice.call(btns, 0, 9);
      gsap.killTweensOf(targets);
      gsap.fromTo(
        targets,
        { y: 9, opacity: 0.15 },
        {
          y: 0,
          opacity: 1,
          duration: 0.2,
          stagger: 0.016,
          ease: 'power2.out',
          overwrite: 'auto',
          clearProps: 'transform,opacity'
        }
      );
    } catch {}
  },

  /**
   * Smooth GSAP pop entrance for Bootstrap modal dialogs.
   */
  animateUiModalShow(modalEl) {
    if (typeof document === 'undefined' || !modalEl) return;
    ensureGsapReady();
    try {
      const content = modalEl.querySelector('.modal-content') || modalEl;
      gsap.killTweensOf(content);
      gsap.fromTo(
        content,
        { y: 14, scale: 0.96, opacity: 0.65 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.22,
          ease: 'power3.out',
          overwrite: 'auto',
          clearProps: 'transform,opacity'
        }
      );
    } catch {}
  },

  /**
   * Subtle elastic pop entrance for editor toast notifications.
   */
  animateUiToast(toastEl) {
    if (typeof document === 'undefined' || !toastEl) return;
    ensureGsapReady();
    try {
      gsap.killTweensOf(toastEl);
      gsap.fromTo(
        toastEl,
        { y: 14, scale: 0.94 },
        {
          y: 0,
          scale: 1,
          duration: 0.24,
          ease: 'back.out(1.5)',
          overwrite: 'auto',
          clearProps: 'transform'
        }
      );
    } catch {}
  },

  /**
   * Tactile micro-bounce feedback for clicked buttons/tiles.
   */
  pulseUiControl(el) {
    if (typeof document === 'undefined' || !el) return;
    ensureGsapReady();
    try {
      gsap.killTweensOf(el);
      gsap.fromTo(
        el,
        { scale: 0.94 },
        {
          scale: 1,
          duration: 0.2,
          ease: 'back.out(2)',
          overwrite: 'auto',
          clearProps: 'transform'
        }
      );
    } catch {}
  },

  killTweensOf(target) {
    try {
      if (target) gsap.killTweensOf(target);
    } catch {}
  },

  clearCaches() {
    for (const entry of _layerTlCache.values()) {
      try { entry?.tl?.kill?.(); } catch {}
    }
    _layerTlCache.clear();
    for (const entry of _charTlCache.values()) {
      for (const c of (entry?.categories || [])) {
        try { c?.tl?.kill?.(); } catch {}
      }
    }
    _charTlCache.clear();
  }
};
