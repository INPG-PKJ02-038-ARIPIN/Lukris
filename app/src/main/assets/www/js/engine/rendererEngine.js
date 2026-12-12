import { KeyframeEngine } from './keyframeEngine.js';
import { ENVIRONMENT_PRESETS, SHAPE_3D_PRIMITIVES, TimelineEngine } from './timelineEngine.js';
import { getStabilizerAtFrame } from './stabilizerEngine.js';
import { MASK_PRESETS, VIDEO_EFFECT_PRESETS } from './capcutCatalog.js';
import { LutManager } from './lutParser.js';
import {
  pickChromaSampleFromRgba,
  computeAutoBgMask,
  applyChromaKeyToRgba,
  hexToRgb255
} from './bgRemovalEngine.js';
import { decodeAnimatedGif } from '../utils/gifDecoder.js';
import { Mat4 } from '../utils/mat4.js';
import {
  resolveSurfaceOrientation,
  getPlanarCornersAtFrame,
  computePlanarHomographyMat4
} from './trackerEngine.js';
import { SharedThreeWorld } from './threeWorldEngine.js';
import { GsapMotionEngine } from './gsapEngine.js';

const NOOP_TRANSITION_STATE = {
  dx: 0,
  dy: 0,
  rotDelta: 0,
  scaleMul: 1,
  alphaMul: 1,
  brightDelta: 0,
  blurDelta: 0,
  wipeType: 0,
  wipeProgress: 1,
  inJunctionTransition: false,
  isJunctionTop: false
};
const NOOP_VFX_ARRAY = Object.freeze([]);
const MIN_UNBOUNDED_ZOOM = 1e-6;
const MASK_PRESET_BY_ID = new Map(MASK_PRESETS.map((m) => [m.id, m]));
const VIDEO_EFFECT_PRESET_BY_ID = new Map(VIDEO_EFFECT_PRESETS.map((v) => [v.id, v]));

function _isKnownOpaqueMediaLayer(layer, mediaItem) {
  if (!layer) return false;
  if (layer.type === 'video') return true;
  if (layer.type !== 'image' || !mediaItem || mediaItem.isGif) return false;
  const mime = String(mediaItem.mimeType || '').toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return true;
  const fn = String(mediaItem.fileName || mediaItem.name || '').toLowerCase();
  if (fn.endsWith('.jpg') || fn.endsWith('.jpeg')) return true;
  const url = String(mediaItem.url || '').toLowerCase();
  return url.startsWith('data:image/jpeg') || url.startsWith('data:image/jpg');
}

export const DEFAULT_PROXY_CONCURRENT_THRESHOLD = 3;

export function countConcurrentTimelineItems(project, frame) {
  const layers = project?.layers;
  if (!Array.isArray(layers) || layers.length === 0) return 0;
  const f = Number(frame) || 0;
  let count = 0;
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (!l || l.visible === false || l.type === 'group' || l.type === 'camera') continue;
    if (f >= (Number(l.startFrame) || 0) && f <= (Number(l.endFrame) || 0)) {
      count++;
    }
  }
  return count;
}

export function computePeakConcurrentTimelineItems(project) {
  const layers = project?.layers;
  if (!Array.isArray(layers) || layers.length === 0) return 0;
  const events = [];
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (!l || l.visible === false || l.type === 'group' || l.type === 'camera') continue;
    const s = Number(l.startFrame) || 0;
    const e = Math.max(s, Number(l.endFrame) || 0);
    events.push({ frame: s, delta: 1 });
    events.push({ frame: e + 1, delta: -1 });
  }
  if (events.length === 0) return 0;
  events.sort((a, b) => (a.frame - b.frame) || (a.delta - b.delta));
  let cur = 0;
  let peak = 0;
  for (let i = 0; i < events.length; i++) {
    cur += events[i].delta;
    if (cur > peak) peak = cur;
  }
  return peak;
}

export function evaluateProxyDecision(project, frame, opts = {}) {
  const isExport = Boolean(opts.isExport);
  const proxyMode = (opts.proxyMode === 'half' || opts.proxyMode === 'full') ? opts.proxyMode : 'auto';
  const threshold = Math.max(1, Math.round(Number(opts.threshold) || DEFAULT_PROXY_CONCURRENT_THRESHOLD));
  const atFrameCount = countConcurrentTimelineItems(project, frame);
  const peakConcurrentItems = computePeakConcurrentTimelineItems(project);
  const concurrentItems = Math.max(atFrameCount, peakConcurrentItems);

  if (isExport) {
    return { useProxy: false, reason: 'export', proxyMode, threshold, atFrameCount, peakConcurrentItems, concurrentItems };
  }
  if (proxyMode === 'full') {
    return { useProxy: false, reason: 'mode_full', proxyMode, threshold, atFrameCount, peakConcurrentItems, concurrentItems };
  }
  if (proxyMode === 'half') {
    return { useProxy: true, reason: 'mode_half', proxyMode, threshold, atFrameCount, peakConcurrentItems, concurrentItems };
  }
  const useProxy = concurrentItems >= threshold;
  return {
    useProxy,
    reason: useProxy ? 'auto_threshold' : 'auto_below_threshold',
    proxyMode,
    threshold,
    atFrameCount,
    peakConcurrentItems,
    concurrentItems
  };
}

export function resolvePlaybackMediaSource(mediaItem, useProxy = false) {
  if (!mediaItem) {
    return { url: '', fileName: '', isProxy: false, width: 0, height: 0 };
  }
  const hasReadyProxy = Boolean(
    useProxy &&
    mediaItem.type === 'video' &&
    mediaItem.proxyStatus === 'ready' &&
    (mediaItem.proxyUrl || mediaItem.proxyFileName)
  );
  if (hasReadyProxy) {
    return {
      url: String(mediaItem.proxyUrl || mediaItem.url || ''),
      fileName: String(mediaItem.proxyFileName || mediaItem.fileName || ''),
      isProxy: true,
      width: Number(mediaItem.width) || 0,
      height: Number(mediaItem.height) || 0
    };
  }
  return {
    url: String(mediaItem.url || ''),
    fileName: String(mediaItem.fileName || ''),
    isProxy: false,
    width: Number(mediaItem.width) || 0,
    height: Number(mediaItem.height) || 0
  };
}

export function collectActiveTransitionJunctions(project, frame) {
  const layers = project?.layers;
  if (!Array.isArray(layers) || layers.length < 2) {
    return { activeById: null, pairs: [] };
  }
  const f = Number(frame);
  const hasExplicitTracks = Array.isArray(project.tracks) && project.tracks.length > 0;
  const byTrack = new Map();
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (
      !l ||
      !l.visible ||
      l.type === 'audio' ||
      l.type === 'group' ||
      l.type === 'camera' ||
      l.type === 'adjustment' ||
      l.type === 'environment'
    ) {
      continue;
    }
    const isMedia = l.type === 'video' || l.type === 'image';
    const tk = l.trackRole === 'main'
      ? '__main__'
      : (hasExplicitTracks && l.trackId ? l.trackId : (isMedia ? '__media__' : `__${l.type}`));
    let bucket = byTrack.get(tk);
    if (!bucket) {
      bucket = [];
      byTrack.set(tk, bucket);
    }
    bucket.push({ layer: l, index: i });
  }

  let activeById = null;
  const pairs = [];
  for (const bucket of byTrack.values()) {
    if (bucket.length < 2) continue;
    for (let a = 0; a < bucket.length; a++) {
      const leftEntry = bucket[a];
      const left = leftEntry.layer;
      const lStart = Number(left.startFrame) || 0;
      const lEnd = Number(left.endFrame) || 0;
      let bestRightEntry = null;
      let bestGap = Infinity;
      for (let b = 0; b < bucket.length; b++) {
        if (b === a) continue;
        const rightEntry = bucket[b];
        const right = rightEntry.layer;
        const rStart = Number(right.startFrame) || 0;
        const rEnd = Number(right.endFrame) || 0;
        const gap = rStart - lEnd;
        if (gap >= -15 && gap <= 2 && rStart >= lStart + 6 && rEnd > lEnd) {
          const absGap = Math.abs(gap);
          if (absGap < bestGap) {
            bestGap = absGap;
            bestRightEntry = rightEntry;
          }
        }
      }
      if (!bestRightEntry) continue;
      const right = bestRightEntry.layer;
      const outType = left.transitions?.outType || 'none';
      const inType = right.transitions?.inType || 'none';
      const activeType = outType !== 'none' ? outType : inType;
      if (!activeType || activeType === 'none') continue;

      const rStart = Number(right.startFrame) || 0;
      const seamFrame = Math.round((lEnd + rStart) / 2);
      const rawOut = Math.max(2, Number(left.transitions?.outFrames) || 12);
      const rawIn = Math.max(2, Number(right.transitions?.inFrames) || 12);
      const outDur = outType !== 'none' ? rawOut : Math.max(2, Math.floor(rawIn * 0.5));
      const inDur = inType !== 'none' ? rawIn : Math.max(2, Math.floor(rawOut * 0.5));
      const transStart = Math.max(Number(left.startFrame) || 0, seamFrame - outDur);
      const transEnd = Math.min(Number(right.endFrame) || seamFrame, seamFrame + inDur);
      if (transEnd <= transStart) continue;
      if (f < transStart || f > transEnd) continue;

      const p = Math.max(0, Math.min(1, (f - transStart) / Math.max(1, transEnd - transStart)));
      const eased = p < 0.5 ? (4 * p * p * p) : (1 - Math.pow(-2 * p + 2, 3) / 2);
      if (!activeById) activeById = new Map();
      activeById.set(left.id, {
        role: 'left',
        type: activeType,
        seamFrame,
        transStart,
        transEnd,
        progress: p,
        eased,
        partnerId: right.id,
        leftIndex: leftEntry.index,
        rightIndex: bestRightEntry.index
      });
      activeById.set(right.id, {
        role: 'right',
        type: activeType,
        seamFrame,
        transStart,
        transEnd,
        progress: p,
        eased,
        partnerId: left.id,
        leftIndex: leftEntry.index,
        rightIndex: bestRightEntry.index
      });
      pairs.push({
        leftIndex: leftEntry.index,
        rightIndex: bestRightEntry.index,
        leftId: left.id,
        rightId: right.id
      });
    }
  }

  return { activeById, pairs };
}

export function computeVisibleLayerPlan(project, frame, opts = {}) {
  const layers = project?.layers;
  if (!Array.isArray(layers) || layers.length === 0) {
    return {
      visibleIndices: [],
      occludedByTop: false,
      culledCount: 0,
      hasParentedLayer: false,
      topMediaLayer: null,
      layersById: null,
      junctionInfo: { activeById: null, pairs: [] }
    };
  }
  const mediaMap = opts.mediaMap || null;
  const isFlat2D = Boolean(opts.isFlat2D);
  const allowPending = Boolean(opts.allowPending);
  const skipOffloaded = Boolean(opts.skipOffloaded);
  const offloadedLayerIds = opts.offloadedLayerIds || null;
  const resolveTf = typeof opts.resolveEffectiveTransform === 'function'
    ? opts.resolveEffectiveTransform
    : (l, f) => KeyframeEngine.getTransformAtFrame(l, f);
  const resolveTr = typeof opts.computeTransitionState === 'function'
    ? opts.computeTransitionState
    : () => NOOP_TRANSITION_STATE;

  const junctionInfo = collectActiveTransitionJunctions(project, frame);
  const activeJunctionMap = junctionInfo.activeById;

  const pw = Math.max(1, Number(project.width) || 1280);
  const ph = Math.max(1, Number(project.height) || 720);
  const visibleIndices = [];
  let hasParentedLayer = false;
  let topMediaLayer = null;
  let layersById = null;
  let occludedByTop = false;
  let culledCount = 0;

  const ensureLayersMap = () => {
    if (!layersById) {
      layersById = new Map();
      for (let idx = 0; idx < layers.length; idx++) {
        layersById.set(layers[idx].id, layers[idx]);
      }
    }
    return layersById;
  };

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (!layer || !layer.visible || layer.type === 'audio' || layer.type === 'group' || layer.type === 'camera') {
      continue;
    }
    const inJunction = Boolean(activeJunctionMap?.has(layer.id));
    if (!inJunction && (frame < layer.startFrame || frame > layer.endFrame)) continue;

    if (layer.parentId) {
      hasParentedLayer = true;
      const parent = ensureLayersMap().get(layer.parentId);
      if (parent && (!parent.visible || (!activeJunctionMap?.has(parent.id) && (frame < parent.startFrame || frame > parent.endFrame)))) {
        continue;
      }
    }

    if (!topMediaLayer && (layer.type === 'video' || layer.type === 'image')) {
      topMediaLayer = layer;
    }

    const isOffloaded = Boolean(skipOffloaded && offloadedLayerIds?.has(layer.id));
    if (!isOffloaded) {
      visibleIndices.push(i);
    }

    // Mathematically lossless full-viewport opaque occlusion culling (flat 2D non-parented media only)
    if (
      isFlat2D &&
      !inJunction &&
      !isOffloaded &&
      !layer.parentId &&
      (layer.blendMode || 'normal') === 'normal'
    ) {
      const mediaItem = mediaMap?.get?.(layer.mediaId) || null;
      if (_isKnownOpaqueMediaLayer(layer, mediaItem)) {
        const fx = layer.fx || {};
        const maskType = layer.mask?.type || 'none';
        const crop = layer.crop || {};
        const hasCrop = (Number(crop.left) || 0) > 0.001 ||
          (Number(crop.right) || 0) > 0.001 ||
          (Number(crop.top) || 0) > 0.001 ||
          (Number(crop.bottom) || 0) > 0.001;
        const hasChromaOrAutoBg = (fx.removeBgMode && fx.removeBgMode !== 'none') || Boolean(fx.chromaEnabled);
        const hasMotionBlur = Boolean(layer.motionBlur?.enabled) || ((layer.keyframes?.motionBlur?.length || 0) > 0);

        if (maskType === 'none' && !hasCrop && !hasChromaOrAutoBg && !hasMotionBlur) {
          const tf = resolveTf(layer, frame, allowPending);
          const trState = resolveTr(layer, frame, pw, ph, project);
          if (
            tf &&
            tf.opacity >= 0.999 &&
            !trState?.inJunctionTransition &&
            (trState?.alphaMul ?? 1) >= 0.999 &&
            (trState?.wipeType || 0) === 0 &&
            Math.abs(tf.z || 0) <= 0.5 &&
            Math.abs(tf.rotX || 0) <= 0.05 &&
            Math.abs(tf.rotY || 0) <= 0.05 &&
            Math.abs(tf.anchorX || 0) < 0.5 &&
            Math.abs(tf.anchorY || 0) < 0.5
          ) {
            const baseW = Number(layer.width) || Number(mediaItem?.width) || 0;
            const baseH = Number(layer.height) || Number(mediaItem?.height) || 0;
            if (baseW > 0 && baseH > 0) {
              const rawRot = Number(tf.rotation || 0) + Number(trState?.rotDelta || 0);
              const rotDeg = ((rawRot % 360) + 360) % 360;
              const is0or180 = rotDeg < 0.05 || Math.abs(rotDeg - 180) < 0.05 || Math.abs(rotDeg - 360) < 0.05;
              const is90or270 = Math.abs(rotDeg - 90) < 0.05 || Math.abs(rotDeg - 270) < 0.05;
              if (is0or180 || is90or270) {
                const sx = Math.abs(Number(tf.scaleX ?? 1) * Number(trState?.scaleMul ?? 1));
                const sy = Math.abs(Number(tf.scaleY ?? 1) * Number(trState?.scaleMul ?? 1));
                const hw = baseW * sx * 0.5;
                const hh = baseH * sy * 0.5;
                const ew = is0or180 ? hw : hh;
                const eh = is0or180 ? hh : hw;
                const cx = Number(tf.x || 0) + Number(trState?.dx || 0);
                const cy = Number(tf.y || 0) + Number(trState?.dy || 0);
                if (
                  cx - ew <= -pw * 0.5 + 0.5 &&
                  cx + ew >= pw * 0.5 - 0.5 &&
                  cy - eh <= -ph * 0.5 + 0.5 &&
                  cy + eh >= ph * 0.5 - 0.5
                ) {
                  occludedByTop = true;
                  culledCount = Math.max(0, layers.length - 1 - i);
                  break;
                }
              }
            }
          }
        }
      }
    }
  }

  for (let pIdx = 0; pIdx < junctionInfo.pairs.length; pIdx++) {
    const { leftIndex, rightIndex } = junctionInfo.pairs[pIdx];
    const posL = visibleIndices.indexOf(leftIndex);
    const posR = visibleIndices.indexOf(rightIndex);
    if (posL !== -1 && posR !== -1 && posL < posR) {
      // visibleIndices is top-to-bottom: keep incoming rightIndex above outgoing leftIndex
      visibleIndices.splice(posR, 1);
      visibleIndices.splice(posL, 0, rightIndex);
    }
  }

  return {
    visibleIndices,
    occludedByTop,
    culledCount,
    hasParentedLayer,
    topMediaLayer,
    layersById,
    junctionInfo
  };
}

function motionShear(layer, frame) {
  if (!layer.keyframes?.skewX?.length) return 0;
  const angle = KeyframeEngine.getValueAtFrame(layer, 'skewX', frame, 0);
  return Math.tan(Math.max(-75, Math.min(75, angle)) * Math.PI / 180);
}

export class RendererEngine {
  constructor(previewCanvas, overlayCanvas) {
    this.canvas = previewCanvas;
    this.overlay = overlayCanvas;
    this.octx = overlayCanvas.getContext('2d');

    this.imageCache = new Map();       // mediaId -> HTMLImageElement
    this.previewImageCache = new Map(); // mediaId -> { url, canvas, origW, origH }
    this.gifCache = new Map();         // mediaId -> { frames, totalMs } | 'loading'
    this.videoCache = new Map();       // mediaId -> HTMLVideoElement
    this.videoLastFrameCache = new Map(); // mediaId -> { canvas, width, height }
    this.videoThumbFallbackCache = new Map(); // mediaId -> HTMLImageElement
    this.rasterCache = new Map();      // layerId -> { key, canvas }
    this.autoBgCache = new Map();      // layerId -> { key, outCanvas, maskCanvas, scratchCanvas, version, dominantBgHex }
    this.bgGradientCache = { key: '', canvas: null };
    this._videoHostEl = null;
    this._safeTexCanvas = null;
    this._videoScratchCanvas = null;
    this._samplePatchCanvas = null;
    this._chroma2dCanvas = null;
    this.onMediaFrameReady = null;
    this.onThreeAssetLoaded = null;
    this._threeWorldTexTick = 1;
    SharedThreeWorld.onAssetLoaded = () => {
      try { this.onThreeAssetLoaded?.(); } catch {}
    };
    this.maxPreviewSide = 854;
    this.maxPreviewImageSide = 1280;
    this.maxVideoDecoders = 3;
    this.preferGpu = true;
    this.proxyMode = 'auto';
    this.proxyConcurrentThreshold = DEFAULT_PROXY_CONCURRENT_THRESHOLD;
    this._currentFrameUseProxy = false;
    this._lastProxyDecision = {
      useProxy: false,
      reason: 'init',
      proxyMode: 'auto',
      threshold: DEFAULT_PROXY_CONCURRENT_THRESHOLD,
      atFrameCount: 0,
      peakConcurrentItems: 0,
      concurrentItems: 0
    };
    this.previewQuality = 'good';
    this.isPlaybackActive = false;
    this.vectorRasterScale = 0.72;
    this._charMeasureCache = new Map();
    this.skipHeavyCpuEffectsOnPreview = false;
    this.offloadBackground = false;
    this.fullNativeOffload = false;
    this.offloadedLayerIds = new Set();
    this._webpEncodeSupported = null;
    this._overlayWasDirty = true;
    this._lastCanvasArStr = '';
    this._previewLayoutDirty = true;
    this._viewportRectNeedsSync = true;
    this._cachedStageW = 0;
    this._cachedStageH = 0;
    this._stageResizeObserver = null;
    this.lastRenderDurationMs = 0;
    this.lastProcessDurationMs = 0;
    this.lastDrawDurationMs = 0;
    this.measuredFps = 0;
    this.droppedFrames = 0;
    this._lastFrameEndPerfMs = 0;
    this._adaptivePlayScale = 1.0;
    this._lastRenderArgs = null;
    this._hexRgb01Cache = new Map();

    this.glPreview = null;
    this.ctx2dFallback = null;
    this._fallback2dCanvas = null;
    this.exportCompositors = new WeakMap();
    this.lastOverlayBox = null;
    this.lastTrackerBox = null;
    this.lastSceneTrackerPoints = [];
    this.lastGizmoHandles = null;
    this.lastTriadHandles = null;
    this._activeTriadMode = null;
    this.renderedLayerQuads = [];
    this.trackerOverlay = null;
    this.chromaPickerOverlay = null;
    this.viewport3D = { enabled: false, tool: 'move', viewMode: 'camera', axisLock: 'free', sceneCam: null };
    this.pending3DLayerPose = null;
    this.pending3DCamPose = null;
    this._badge3DRevealAtMs = 0;
    this._badge3DActiveHold = false;
    this._badge3DFadeTimeout = 0;
    this._badge3DFadeRaf = 0;
    this._badge3DNowMs = null;
    this._originBadgeVisible = false;
    this._renderCamBadgeVisible = false;
    this.lastOriginHit = null;
    this.lastRenderCamHit = null;
    this._charGlyphCache = new Map();
    this._charAtlasCache = new Map();
    this._fontCacheEpoch = 1;
    this._nativeTexUploadSeq = 0;
  }

  _nextNativeTexToken() {
    this._nativeTexUploadSeq = (this._nativeTexUploadSeq || 0) + 1;
    return this._nativeTexUploadSeq;
  }

  _getLruEntry(map, key) {
    if (!map || !map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
  }

  _setLruEntry(map, key, val, maxEntries = 48, onEvict = null) {
    if (!map) return;
    if (map.has(key)) {
      const prev = map.get(key);
      map.delete(key);
      if (prev && prev !== val && onEvict) {
        try { onEvict(prev, key); } catch {}
      }
    }
    while (map.size >= maxEntries) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      const oldVal = map.get(oldestKey);
      map.delete(oldestKey);
      if (oldVal && onEvict) {
        try { onEvict(oldVal, oldestKey); } catch {}
      }
    }
    map.set(key, val);
  }

  ensurePreviewCompositor() {
    if (this.glPreview && !this.glPreview.contextLost && !this.glPreview.gl?.isContextLost?.()) {
      return this.glPreview;
    }
    this.glPreview = this.createWebGLCompositor(this.canvas, false);
    if (!this.glPreview && !this.ctx2dFallback) {
      this.ctx2dFallback = this.canvas.getContext('2d', { alpha: true });
    }
    return this.glPreview;
  }

  disposePreviewCompositor() {
    const comp = this.glPreview;
    if (comp) {
      try {
        const { gl } = comp;
        if (gl) {
          for (const tex of comp.textures?.values?.() || []) {
            try { gl.deleteTexture(tex); } catch {}
          }
          if (comp.adjTex) try { gl.deleteTexture(comp.adjTex); } catch {}
          if (comp.fxTexA) try { gl.deleteTexture(comp.fxTexA); } catch {}
          if (comp.fxTexB) try { gl.deleteTexture(comp.fxTexB); } catch {}
          if (comp.fxFboA) try { gl.deleteFramebuffer(comp.fxFboA); } catch {}
          if (comp.fxFboB) try { gl.deleteFramebuffer(comp.fxFboB); } catch {}
          if (comp.posBuf) try { gl.deleteBuffer(comp.posBuf); } catch {}
          if (comp.fboPosBuf) try { gl.deleteBuffer(comp.fboPosBuf); } catch {}
          if (comp.prog) try { gl.deleteProgram(comp.prog); } catch {}
        }
        comp.textures?.clear?.();
        comp.textureMeta?.clear?.();
      } catch {}
    }
    this.glPreview = null;
    this.ctx2dFallback = null;
  }

  setGpuPreference(preferGpu = true, proxyMode = 'auto', previewQuality = null) {
    this.preferGpu = Boolean(preferGpu);
    if (proxyMode === 'auto' || proxyMode === 'half' || proxyMode === 'full') {
      this.proxyMode = proxyMode;
    }
    if (previewQuality === 'original' || previewQuality === 'good' || previewQuality === 'low') {
      this.previewQuality = previewQuality;
      if (previewQuality === 'original') {
        this.maxPreviewSide = 1280;
        this.maxPreviewImageSide = 1920;
        this.maxVideoDecoders = this.preferGpu ? 4 : 2;
        this.vectorRasterScale = 1;
        this.proxyConcurrentThreshold = DEFAULT_PROXY_CONCURRENT_THRESHOLD;
        this.skipHeavyCpuEffectsOnPreview = false;
      } else if (previewQuality === 'low') {
        this.maxPreviewSide = 480;
        this.maxPreviewImageSide = 512;
        this.maxVideoDecoders = 2;
        this.vectorRasterScale = 0.48;
        this.proxyConcurrentThreshold = 1;
        this.skipHeavyCpuEffectsOnPreview = true;
      } else {
        this.maxPreviewSide = this.preferGpu ? 854 : 720;
        this.maxPreviewImageSide = this.preferGpu ? 1024 : 960;
        this.maxVideoDecoders = this.preferGpu ? 3 : 2;
        this.vectorRasterScale = 0.72;
        this.proxyConcurrentThreshold = 2;
        this.skipHeavyCpuEffectsOnPreview = false;
      }
      this._clearCanvasMap(this.previewImageCache, (v) => v?.canvas);
      this._clearCanvasMap(this.rasterCache, (v) => v?.canvas);
      this._clearCharTextCaches();
      return;
    }

    if (proxyMode === 'full') {
      this.maxPreviewSide = 1280;
      this.maxPreviewImageSide = 1920;
      this.vectorRasterScale = 1;
      this.skipHeavyCpuEffectsOnPreview = false;
    } else if (proxyMode === 'half') {
      this.maxPreviewSide = 640;
      this.maxPreviewImageSide = 960;
      this.vectorRasterScale = 0.75;
      this.skipHeavyCpuEffectsOnPreview = false;
    } else {
      this.maxPreviewSide = this.preferGpu ? 960 : 720;
      this.maxPreviewImageSide = this.preferGpu ? 1440 : 1080;
      this.vectorRasterScale = 1;
      this.skipHeavyCpuEffectsOnPreview = false;
    }
    this.maxVideoDecoders = this.preferGpu ? 3 : 2;
  }

  evaluateProjectProxy(project, frame, isExport = false) {
    const decision = evaluateProxyDecision(project, frame, {
      proxyMode: this.proxyMode,
      threshold: this.proxyConcurrentThreshold,
      isExport
    });
    if (!isExport) {
      this._lastProxyDecision = decision;
    }
    return decision;
  }

  resolveMediaSource(mediaItem, useProxy = false) {
    return resolvePlaybackMediaSource(mediaItem, useProxy);
  }

  markPreviewLayoutDirty() {
    this._previewLayoutDirty = true;
  }

  setNativeOffloadState(offloadBg = false, offloadedIds = null, fullNative = false) {
    this.offloadBackground = Boolean(offloadBg);
    this.fullNativeOffload = Boolean(fullNative);
    this.offloadedLayerIds = offloadedIds instanceof Set ? offloadedIds : new Set(offloadedIds || []);
  }

  _encodeCanvasDataUrl(canvas) {
    if (!canvas || typeof canvas.toDataURL !== 'function') return '';
    if (this._webpEncodeSupported !== false) {
      try {
        const webpQ = this._isDirectExportRender
          ? 0.92
          : (this.previewQuality === 'low' ? 0.62 : (this.previewQuality === 'good' ? 0.78 : 0.9));
        const webp = canvas.toDataURL('image/webp', webpQ);
        if (typeof webp === 'string' && webp.startsWith('data:image/webp')) {
          this._webpEncodeSupported = true;
          return webp;
        }
      } catch {}
      this._webpEncodeSupported = false;
    }
    try {
      return canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  _encodeDrawableForNative(texKey, el, token, uploadedTokens, textureUploads, throttleWhilePlaying = false) {
    const tokStr = String(token ?? '1');
    if (uploadedTokens && uploadedTokens.get(texKey) === tokStr) {
      return;
    }
    const elW = Math.max(0, Number(el?.naturalWidth || el?.width || 0));
    const elH = Math.max(0, Number(el?.naturalHeight || el?.height || 0));
    const dimSig = `${elW}x${elH}`;
    if (!this._lastNativeUploadDims) this._lastNativeUploadDims = new Map();
    const prevDimSig = this._lastNativeUploadDims.get(texKey);
    const dimsChanged = Boolean(prevDimSig && prevDimSig !== dimSig);
    const minIntervalMs = typeof throttleWhilePlaying === 'number'
      ? Math.max(0, throttleWhilePlaying)
      : (throttleWhilePlaying ? 85 : 0);
    if (!dimsChanged && minIntervalMs > 0 && uploadedTokens && uploadedTokens.has(texKey)) {
      if (!this._lastNativeUploadMs) this._lastNativeUploadMs = new Map();
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const prevMs = this._lastNativeUploadMs.get(texKey) || 0;
      if (nowMs - prevMs < minIntervalMs) {
        return;
      }
      this._lastNativeUploadMs.set(texKey, nowMs);
    } else if (minIntervalMs > 0) {
      if (!this._lastNativeUploadMs) this._lastNativeUploadMs = new Map();
      this._lastNativeUploadMs.set(texKey, typeof performance !== 'undefined' ? performance.now() : Date.now());
    }
    let dataUrl = '';
    try {
      if (typeof el?.toDataURL === 'function') {
        dataUrl = this._encodeCanvasDataUrl(el);
      } else if (typeof document !== 'undefined' && el) {
        const w = Math.max(2, el.naturalWidth || el.width || 128);
        const h = Math.max(2, el.naturalHeight || el.height || 128);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')?.drawImage(el, 0, 0, w, h);
        dataUrl = this._encodeCanvasDataUrl(c);
      }
    } catch {}
    if (!dataUrl) return;
    this._lastNativeUploadDims.set(texKey, dimSig);
    textureUploads.push({ texKey, token: tokStr, dataUrl });
  }

  getEnvironmentSpriteCanvas(ep = {}, overrideColorHex = null) {
    const shape = ep.shape || 'sphere';
    const isRandomCol = !overrideColorHex && (ep.randomColors === true || ep.colorMode === 'random');
    const color = overrideColorHex
      ? String(overrideColorHex)
      : (isRandomCol ? (shape === 'cloud' ? '#FFFFFF' : '#F1F5F9') : String(ep.color || '#FFFFFF'));
    const color2 = overrideColorHex
      ? String(overrideColorHex)
      : (isRandomCol ? (shape === 'cloud' ? '#CBD5E1' : '#94A3B8') : String(ep.color2 || color));
    const glow = Math.round(Math.max(0, Math.min(1, Number(ep.glow) || 0)) * 20);
    const key = overrideColorHex
      ? `env_${shape}_tint_${color}_${glow}_v2`
      : (isRandomCol ? `env_${shape}_random_base_${glow}_v2` : `env_${shape}_${color}_${color2}_${glow}_v2`);
    if (!this._envSpriteCache) this._envSpriteCache = new Map();
    const cached = this._envSpriteCache.get(key);
    if (cached) return cached;

    if (typeof document === 'undefined') return null;
    const isSnowAtlas = shape === 'snow';
    const isLargeBody = shape === 'cloud' || shape === 'moon' || shape === 'sun';
    const sz = isSnowAtlas ? 256 : (isLargeBody ? 128 : 64);
    const sc = sz / 64;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext('2d');
    const cx = sz * 0.5;
    const cy = sz * 0.5;

    if (shape === 'rain') {
      const grad = ctx.createLinearGradient(cx, 4, cx, sz - 4);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.25, color2);
      grad.addColorStop(0.85, color);
      grad.addColorStop(1, '#FFFFFF');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx - 3.5, 4, 7, sz - 8, 3.5) : ctx.rect(cx - 3.5, 4, 7, sz - 8);
      ctx.fill();
    } else if (shape === 'glow') {
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 30 * sc);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.22, color);
      g.addColorStop(0.55, color2);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 30 * sc, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === 'star') {
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 28 * sc);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.3, color);
      g.addColorStop(0.65, color2);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 28 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      for (let arm = 0; arm < 2; arm++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((arm * Math.PI) / 2);
        ctx.beginPath();
        ctx.ellipse(0, 0, 26 * sc, 2.2 * sc, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (shape === 'snow') {
      // 256x256 padded 2x2 volumetric snow atlas (each cell 128x128 with >=14px safety margin from seams)
      // Q0 (0,0): Faceted 6-branch dendritic ice crystal with side-barbs
      {
        const qx = 64, qy = 64;
        const g0 = ctx.createRadialGradient(qx, qy, 2, qx, qy, 46);
        g0.addColorStop(0, 'rgba(255,255,255,0.92)');
        g0.addColorStop(0.38, color);
        g0.addColorStop(0.76, color2);
        g0.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g0;
        ctx.beginPath();
        ctx.arc(qx, qy, 46, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(qx, qy);
        ctx.lineCap = 'round';
        for (let b = 0; b < 6; b++) {
          ctx.save();
          ctx.rotate((b * Math.PI) / 3);
          ctx.strokeStyle = 'rgba(255,255,255,0.96)';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -40);
          ctx.stroke();
          // Chevron side-barbs for crystalline facets
          ctx.lineWidth = 2.0;
          ctx.strokeStyle = 'rgba(241,245,249,0.92)';
          const forks = [[-17, 10], [-29, 7.5]];
          for (let f = 0; f < forks.length; f++) {
            const [fy, fl] = forks[f];
            ctx.beginPath();
            ctx.moveTo(0, fy);
            ctx.lineTo(-fl * 0.82, fy - fl * 0.62);
            ctx.moveTo(0, fy);
            ctx.lineTo(fl * 0.82, fy - fl * 0.62);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Q1 (128,0): Out-of-focus foreground DoF bokeh puff
      {
        const qx = 192, qy = 64;
        const g1 = ctx.createRadialGradient(qx, qy, 1, qx, qy, 49);
        g1.addColorStop(0, 'rgba(255,255,255,0.90)');
        g1.addColorStop(0.28, color);
        g1.addColorStop(0.62, color2);
        g1.addColorStop(0.86, 'rgba(226,232,240,0.16)');
        g1.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g1;
        ctx.beginPath();
        ctx.arc(qx, qy, 49, 0, Math.PI * 2);
        ctx.fill();
      }
      // Q2 (0,128): Soft multi-lobe frosted snow fluff cluster
      {
        const qx = 64, qy = 192;
        const lobes = [
          [0, 0, 26],
          [-16, -10, 20],
          [17, -8, 19],
          [-14, 13, 18],
          [14, 14, 21]
        ];
        for (let i = 0; i < lobes.length; i++) {
          const [ox, oy, rr] = lobes[i];
          const lx = qx + ox;
          const ly = qy + oy;
          const gl = ctx.createRadialGradient(lx - rr * 0.2, ly - rr * 0.25, 1, lx, ly, rr);
          gl.addColorStop(0, '#FFFFFF');
          gl.addColorStop(0.45, color);
          gl.addColorStop(0.82, color2);
          gl.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = gl;
          ctx.beginPath();
          ctx.arc(lx, ly, rr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Q3 (128,128): Anisotropic diamond ice sparkle glint
      {
        const qx = 192, qy = 192;
        const g3 = ctx.createRadialGradient(qx, qy, 1, qx, qy, 44);
        g3.addColorStop(0, '#FFFFFF');
        g3.addColorStop(0.24, color);
        g3.addColorStop(0.64, color2);
        g3.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g3;
        ctx.beginPath();
        ctx.arc(qx, qy, 44, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(qx, qy);
        for (let arm = 0; arm < 4; arm++) {
          ctx.save();
          ctx.rotate((arm * Math.PI) / 2);
          const fg = ctx.createLinearGradient(0, 0, 0, -45);
          fg.addColorStop(0, '#FFFFFF');
          fg.addColorStop(0.55, color);
          fg.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.moveTo(-4.2, 0);
          ctx.lineTo(0, -45);
          ctx.lineTo(4.2, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (shape === 'cloud') {
      // Soft volumetric 3D multi-puff cloud
      const puffs = [
        [0.24, 0.62, 0.17],
        [0.40, 0.44, 0.23],
        [0.60, 0.42, 0.24],
        [0.76, 0.60, 0.18],
        [0.50, 0.62, 0.22]
      ];
      for (let i = 0; i < puffs.length; i++) {
        const [px, py, pr] = puffs[i];
        const rx = px * sz;
        const ry = py * sz;
        const rr = pr * sz;
        const cg = ctx.createRadialGradient(rx - rr * 0.18, ry - rr * 0.28, rr * 0.08, rx, ry, rr);
        cg.addColorStop(0, color);
        cg.addColorStop(0.65, color2);
        cg.addColorStop(1, 'rgba(203, 213, 225, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(rx, ry, rr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (shape === 'moon') {
      // Shaded 3D Moon with glowing lunar corona & realistic surface craters
      const halo = ctx.createRadialGradient(cx, cy, sz * 0.26, cx, cy, sz * 0.49);
      halo.addColorStop(0, 'rgba(241, 245, 249, 0.55)');
      halo.addColorStop(0.55, 'rgba(148, 163, 184, 0.18)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, sz * 0.49, 0, Math.PI * 2);
      ctx.fill();

      const bodyR = sz * 0.34;
      const bodyGrad = ctx.createRadialGradient(cx - bodyR * 0.36, cy - bodyR * 0.34, bodyR * 0.1, cx, cy, bodyR);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.42, color);
      bodyGrad.addColorStop(0.82, color2);
      bodyGrad.addColorStop(1, 'rgba(30, 41, 59, 0.92)');
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, bodyR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(0, 0, sz, sz);
      const craters = [
        [-0.24, -0.18, 0.15, 0.20],
        [0.28, -0.22, 0.11, 0.16],
        [0.08, 0.26, 0.18, 0.19],
        [-0.36, 0.24, 0.10, 0.15],
        [0.34, 0.14, 0.08, 0.14]
      ];
      for (let i = 0; i < craters.length; i++) {
        const [ox, oy, cr, op] = craters[i];
        const rx = cx + ox * bodyR;
        const ry = cy + oy * bodyR;
        const rr = cr * bodyR;
        ctx.fillStyle = `rgba(15, 23, 42, ${op})`;
        ctx.beginPath();
        ctx.arc(rx, ry, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(rx + rr * 0.12, ry + rr * 0.12, rr * 0.85, 0.15, Math.PI * 1.1);
        ctx.stroke();
      }
      ctx.restore();
    } else if (shape === 'sun') {
      // Radiant 3D Sun with corona glow, sunbeams, and glowing photosphere
      const corona = ctx.createRadialGradient(cx, cy, sz * 0.18, cx, cy, sz * 0.49);
      corona.addColorStop(0, '#FFFFFF');
      corona.addColorStop(0.32, color);
      corona.addColorStop(0.68, color2);
      corona.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(cx, cy, sz * 0.49, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      for (let r = 0; r < 12; r++) {
        ctx.save();
        ctx.rotate((r * Math.PI) / 6);
        const rayGrad = ctx.createLinearGradient(0, 0, sz * 0.47, 0);
        rayGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
        rayGrad.addColorStop(0.6, 'rgba(253, 224, 71, 0.28)');
        rayGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.ellipse(sz * 0.24, 0, sz * 0.22, sz * 0.025, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      const coreR = sz * 0.27;
      const coreGrad = ctx.createRadialGradient(cx - coreR * 0.22, cy - coreR * 0.22, 2, cx, cy, coreR);
      coreGrad.addColorStop(0, '#FFFFFF');
      coreGrad.addColorStop(0.55, color);
      coreGrad.addColorStop(1, color2);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Shaded 3D sphere orb with specular highlight
      const g = ctx.createRadialGradient(23 * sc, 21 * sc, 3 * sc, cx, cy, 27 * sc);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.28, color);
      g.addColorStop(0.74, color2);
      g.addColorStop(1, 'rgba(10,16,32,0.88)');
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 27 * sc, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, sz, sz);
      ctx.restore();
    }

    if (this._envSpriteCache.size > 64) {
      const firstKey = this._envSpriteCache.keys().next().value;
      if (firstKey) this._envSpriteCache.delete(firstKey);
    }
    this._envSpriteCache.set(key, c);
    return c;
  }

  getAnimParticleSpriteCanvas(shape = 'spark') {
    if (!this._animSpriteCache) this._animSpriteCache = new Map();
    const key = String(shape || 'spark');
    const cached = this._animSpriteCache.get(key);
    if (cached) return cached;
    if (typeof document === 'undefined') return null;

    const sz = 64;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext('2d');
    const cx = sz * 0.5;
    const cy = sz * 0.5;

    if (key === 'confetti') {
      ctx.fillStyle = '#FFFFFF';
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(14, 20, 36, 24, 5);
        ctx.fill();
      } else {
        ctx.fillRect(14, 20, 36, 24);
      }
    } else if (key === 'shard') {
      const grad = ctx.createLinearGradient(12, 12, 52, 52);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.7, 'rgba(255,255,255,0.88)');
      grad.addColorStop(1, 'rgba(255,255,255,0.35)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, 8);
      ctx.lineTo(54, 28);
      ctx.lineTo(42, 54);
      ctx.lineTo(14, 46);
      ctx.closePath();
      ctx.fill();
    } else if (key === 'star') {
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 28);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      for (let arm = 0; arm < 2; arm++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((arm * Math.PI) / 2);
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (key === 'ember') {
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 29);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.32, 'rgba(255,255,255,0.92)');
      g.addColorStop(0.68, 'rgba(255,255,255,0.38)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 29, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 'spark' — bright core + 4-way streak flare
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 26);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.4, 'rgba(255,255,255,0.82)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      for (let arm = 0; arm < 2; arm++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((arm * Math.PI) / 2);
        ctx.beginPath();
        ctx.ellipse(0, 0, 28, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    this._animSpriteCache.set(key, c);
    return c;
  }

  _buildAnimParticleBatch(layer, frame, fps, project, viewMat, projMat, isFlat2DPreview, mediaMap, allowPending, parentTf = null) {
    if (!layer || !KeyframeEngine.hasParticleAnimation(layer)) return null;
    const mediaItem = layer.mediaId ? mediaMap?.get?.(layer.mediaId) : null;
    const rawW = Number(layer.width) || Number(mediaItem?.width) || 320;
    const rawH = Number(layer.height) || Number(mediaItem?.height) || 240;
    const tf = this.resolveEffectiveTransform(layer, frame, allowPending);
    const trState = this.computeTransitionState(layer, frame, project.width, project.height, project);
    const baseSx = Math.max(0.45, Math.abs(layer.transform?.scaleX ?? 1));
    const baseSy = Math.max(0.45, Math.abs(layer.transform?.scaleY ?? 1));
    const spanW = rawW * baseSx;
    const spanH = rawH * baseSy;

    const rawParticles = KeyframeEngine.evaluateAnimationParticles(layer, frame, project.width, project.height, fps, spanW, spanH);
    if (!rawParticles || rawParticles.length === 0) return null;

    const firstShape = rawParticles[0].shape || 'spark';
    const sprite = this.getAnimParticleSpriteCanvas(firstShape);
    if (!sprite) return null;

    let layerWorld = Mat4.identity();
    if (parentTf) {
      layerWorld = Mat4.translate(layerWorld, parentTf.x, -parentTf.y, isFlat2DPreview ? 0 : (parentTf.z || 0));
      layerWorld = Mat4.rotateZ(layerWorld, (-parentTf.rotation * Math.PI) / 180);
      if (!isFlat2DPreview) {
        layerWorld = Mat4.rotateX(layerWorld, ((parentTf.rotX || 0) * Math.PI) / 180);
        layerWorld = Mat4.rotateY(layerWorld, ((parentTf.rotY || 0) * Math.PI) / 180);
      }
      layerWorld = Mat4.scale(layerWorld, parentTf.scaleX, parentTf.scaleY, parentTf.scaleZ ?? 1);
    }
    layerWorld = Mat4.translate(layerWorld, tf.x + trState.dx, -(tf.y + trState.dy), isFlat2DPreview ? 0 : (tf.z || 0));

    const layerView = Mat4.multiply(viewMat, layerWorld);
    const viewZoom = Math.hypot(viewMat[0], viewMat[4], viewMat[8]) || 1;
    const parentUniformScale = parentTf ? Math.sqrt(Math.max(0.01, Math.abs((parentTf.scaleX ?? 1) * (parentTf.scaleY ?? 1)))) : 1;
    const billboardScale = viewZoom * parentUniformScale;
    const baseOp = Math.max(0, Math.min(1, (layer.transform?.opacity ?? 1))) *
      (parentTf ? Math.max(0, Math.min(1, parentTf.opacity ?? 1)) : 1) *
      (trState.alphaMul ?? 1);

    if (!this._animScratchMv) this._animScratchMv = new Float32Array(16);
    const mv = this._animScratchMv;
    mv[10] = 1;
    mv[15] = 1;
    const m0 = layerView[0], m1 = layerView[1], m2 = layerView[2];
    const m4 = layerView[4], m5 = layerView[5], m6 = layerView[6];
    const m8 = layerView[8], m9 = layerView[9], m10 = layerView[10];
    const m12 = layerView[12], m13 = layerView[13], m14 = layerView[14];

    const out = [];
    for (let i = 0; i < rawParticles.length; i++) {
      const p = rawParticles[i];
      const pa = p.alpha * baseOp;
      if (pa <= 0.004) continue;
      const wx = p.x;
      const wy = -p.y;
      const wz = isFlat2DPreview ? 0 : (p.z || 0);
      const vx = m0 * wx + m4 * wy + m8 * wz + m12;
      const vy = m1 * wx + m5 * wy + m9 * wz + m13;
      const vz = m2 * wx + m6 * wy + m10 * wz + m14;
      if (!isFlat2DPreview && vz > -16) continue;

      const pw = p.size * billboardScale;
      const ph = p.size * (p.shape === 'confetti' ? 0.68 : 1) * billboardScale;
      const cosT = p.tiltAngle ? Math.cos(p.tiltAngle) : 1;
      const sinT = p.tiltAngle ? Math.sin(p.tiltAngle) : 0;
      mv[0] = cosT * pw;
      mv[1] = -sinT * pw;
      mv[2] = 0;
      mv[3] = 0;
      mv[4] = sinT * ph;
      mv[5] = cosT * ph;
      mv[6] = 0;
      mv[7] = 0;
      mv[8] = 0;
      mv[9] = 0;
      mv[11] = 0;
      mv[12] = vx;
      mv[13] = vy;
      mv[14] = vz;

      out.push({
        mvp: Mat4.multiply(projMat, mv),
        alpha: pa,
        vz,
        colorRgb: p.colorRgb || null,
        colorHex: p.colorHex || null
      });
    }
    if (out.length === 0) return null;
    out.sort((a, b) => a.vz - b.vz);
    return {
      shape: firstShape,
      additive: Boolean(rawParticles[0].additive),
      sprite,
      texKey: `__animpart_${firstShape}`,
      texTok: `animpart_${firstShape}_v1`,
      particles: out
    };
  }

  _buildEnvParticleMvps(layer, subFrame, fps, project, viewMat, projMat, isFlat2DPreview, parentTf, tf, trState, envViewCtx = null) {
    const ep = layer.envProps || {};
    const clipSpeed = Number(layer.speed) || 1;
    const mediaOff = Number(layer.mediaOffsetFrames) || 0;
    const timeSec = Math.max(0, ((subFrame - (layer.startFrame || 0)) * clipSpeed + mediaOff) / Math.max(1, fps));
    const camPose = envViewCtx?.camPose || null;
    const rawParticles = TimelineEngine.evaluateEnvironmentParticles(layer, timeSec, project.width, project.height, camPose);
    if (!rawParticles || rawParticles.length === 0) return [];

    let layerWorld = Mat4.identity();
    if (parentTf) {
      layerWorld = Mat4.translate(layerWorld, parentTf.x, -parentTf.y, isFlat2DPreview ? 0 : (parentTf.z || 0));
      layerWorld = Mat4.rotateZ(layerWorld, (-parentTf.rotation * Math.PI) / 180);
      if (!isFlat2DPreview) {
        layerWorld = Mat4.rotateX(layerWorld, ((parentTf.rotX || 0) * Math.PI) / 180);
        layerWorld = Mat4.rotateY(layerWorld, ((parentTf.rotY || 0) * Math.PI) / 180);
      }
      layerWorld = Mat4.scale(layerWorld, parentTf.scaleX, parentTf.scaleY, parentTf.scaleZ ?? 1);
    }
    layerWorld = Mat4.translate(layerWorld, tf.x + trState.dx, -(tf.y + trState.dy), isFlat2DPreview ? 0 : (tf.z || 0));
    layerWorld = Mat4.rotateZ(layerWorld, (-(tf.rotation + (trState.rotDelta || 0)) * Math.PI) / 180);
    if (!isFlat2DPreview) {
      layerWorld = Mat4.rotateX(layerWorld, ((tf.rotX || 0) * Math.PI) / 180);
      layerWorld = Mat4.rotateY(layerWorld, ((tf.rotY || 0) * Math.PI) / 180);
    }
    const sx = (tf.scaleX ?? 1) * (trState.scaleMul ?? 1);
    const sy = (tf.scaleY ?? 1) * (trState.scaleMul ?? 1);
    const sz = tf.scaleZ ?? 1;
    layerWorld = Mat4.scale(layerWorld, sx, sy, sz);

    const layerView = Mat4.multiply(viewMat, layerWorld);
    const viewZoom = Math.hypot(viewMat[0], viewMat[4], viewMat[8]) || 1;
    const parentUniformScale = parentTf ? Math.sqrt(Math.max(0.01, Math.abs((parentTf.scaleX ?? 1) * (parentTf.scaleY ?? 1)))) : 1;
    const layerUniformScale = Math.sqrt(Math.max(0.01, Math.abs(sx * sy)));
    const billboardScale = viewZoom * parentUniformScale * layerUniformScale;
    const isSceneView = Boolean(envViewCtx?.isSceneView) && !isFlat2DPreview;
    const refCamDist = Math.max(240, Number(envViewCtx?.camDist) || (project.height / 2) / Math.tan((45 * Math.PI) / 360));
    const minVz = isSceneView ? Math.max(8, (Number(envViewCtx?.nearPlane) || 8) * 1.1) : 24;
    const fadeEndVz = isSceneView ? Math.max(minVz + 44, minVz * 5.0) : 200;
    const envSpreadZ = Math.max(400, Number(ep.spreadZ) || 2600);
    const farDistBase = Math.max(refCamDist * 1.5, envSpreadZ);
    const farFadeStart = Math.max(fadeEndVz + 240, farDistBase * 1.25);
    const farFadeEnd = Math.max(farFadeStart + 400, farDistBase * 2.0);
    const smoothstep01 = (v) => {
      const c = Math.max(0, Math.min(1, v));
      return c * c * (3 - 2 * c);
    };

    const isSnow = ep.shape === 'snow';
    const shapeScaleX = ep.shape === 'rain' ? 0.36 : ep.shape === 'cloud' ? 1.75 : 1;
    const shapeScaleY = ep.shape === 'rain' ? 1.85 : ep.shape === 'cloud' ? 0.95 : 1;
    const out = [];
    const m0 = layerView[0], m1 = layerView[1], m2 = layerView[2];
    const m4 = layerView[4], m5 = layerView[5], m6 = layerView[6];
    const m8 = layerView[8], m9 = layerView[9], m10 = layerView[10];
    const m12 = layerView[12], m13 = layerView[13], m14 = layerView[14];
    if (!this._envScratchMv) this._envScratchMv = new Float32Array(16);
    const mv = this._envScratchMv;
    mv[10] = 1;
    mv[15] = 1;

    for (let i = 0; i < rawParticles.length; i++) {
      const p = rawParticles[i];
      if (p.alpha <= 0.005) continue;
      const wx = p.x;
      const wy = -p.y;
      const wz = p.z;
      const vx = m0 * wx + m4 * wy + m8 * wz + m12;
      const vy = m1 * wx + m5 * wy + m9 * wz + m13;
      const vz = m2 * wx + m6 * wy + m10 * wz + m14;
      let nearFade = 1;
      let farFade = 1;
      if (!isFlat2DPreview) {
        if (vz > -minVz) continue;
        if (vz > -fadeEndVz) {
          nearFade = smoothstep01((-vz - minVz) / Math.max(1, fadeEndVz - minVz));
        }
        if (-vz > farFadeStart) {
          if (-vz >= farFadeEnd) continue;
          farFade = 1 - smoothstep01((-vz - farFadeStart) / Math.max(1, farFadeEnd - farFadeStart));
        }
      }
      const cell = isSnow && Number.isFinite(p.spriteCell) ? (p.spriteCell | 0) : 0;
      const fgSoft = (isSnow && cell === 1 && !isFlat2DPreview && -vz < refCamDist * 0.72)
        ? (0.45 + 0.55 * smoothstep01((-vz - minVz) / Math.max(1, refCamDist * 0.72 - minVz)))
        : 1;
      const effAlpha = p.alpha * nearFade * farFade * fgSoft;
      if (effAlpha <= 0.004) continue;

      let effSize = p.size;
      if (isSceneView) {
        const dist = Math.max(1, -vz);
        const distBoost = Math.max(1.18, Math.min(3.6, Math.pow(dist / refCamDist, 0.55) * 1.48));
        effSize = Math.max(p.size * distBoost, dist * 0.014);
      }
      const foreshortenX = (isSnow && cell !== 1) ? (0.44 + 0.56 * Math.abs(Math.cos(p.tumblePitch || 0))) : 1;
      const pw = effSize * shapeScaleX * foreshortenX * billboardScale;
      const ph = effSize * shapeScaleY * billboardScale;
      const cosT = p.tiltAngle ? Math.cos(p.tiltAngle) : 1;
      const sinT = p.tiltAngle ? Math.sin(p.tiltAngle) : 0;
      mv[0] = cosT * pw;
      mv[1] = -sinT * pw;
      mv[2] = 0;
      mv[3] = 0;
      mv[4] = sinT * ph;
      mv[5] = cosT * ph;
      mv[6] = 0;
      mv[7] = 0;
      mv[8] = 0;
      mv[9] = 0;
      mv[11] = 0;
      mv[12] = vx;
      mv[13] = vy;
      mv[14] = vz;

      const uvRect = isSnow ? [(cell % 2) * 0.5, Math.floor(cell / 2) * 0.5, 0.5, 0.5] : null;
      const depthMix = (isSnow && !p.colorRgb && !isFlat2DPreview)
        ? Math.max(0, Math.min(0.42, ((-vz - refCamDist * 0.55) / Math.max(400, envSpreadZ)) * 0.42))
        : 0;
      const depthTint = depthMix > 0.03 ? [0.78, 0.90, 1.0] : null;

      out.push({
        mvp: Mat4.multiply(projMat, mv),
        alpha: effAlpha,
        vz,
        colorRgb: p.colorRgb || null,
        colorHex: p.colorHex || null,
        ...(uvRect ? { uvRect } : {}),
        ...(depthTint ? { depthTint, depthTintAlpha: depthMix } : {})
      });
    }
    // Depth sort far-to-near so translucent/non-additive spheres layer naturally
    out.sort((a, b) => a.vz - b.vz);
    return out;
  }

  buildNativeGpuScene(project, frame, mediaMap, isPlaying = false, isFlat2DPreview = false, allowPending = true, opts = {}) {
    const fullNative = Boolean(opts?.fullNative);
    const isDirectExport = Boolean(opts?.isDirectExport);
    this._isDirectExportRender = isDirectExport;
    const uploadedTokens = opts?.uploadedTokens instanceof Map ? opts.uploadedTokens : null;
    const empty = { offloadBackground: false, fullNative: false, offloadedIds: new Set(), scenePayload: null, textureUploads: [], lutUploads: [] };
    if (!project || !Array.isArray(project.layers)) return empty;
    const bgMode = project.backgroundMode || 'color';
    if (!fullNative && bgMode !== 'color') return empty;

    const fps = Math.max(1, project.fps || 30);
    if (this.hasThreeWorldContent(project, frame, allowPending)) return empty;
    const camEnabled = !isFlat2DPreview && (Boolean(project.camera?.enabled) || (allowPending && Boolean(this.viewport3D?.enabled)));
    for (let i = 0; i < project.layers.length; i++) {
      const l = project.layers[i];
      if (!l || !l.visible || frame < l.startFrame || frame > l.endFrame) continue;
      const tf3d = this.resolveEffectiveTransform(l, frame, allowPending);
      if ((tf3d.extrudeDepth || 0) > 0.5) return empty;
    }
    const camMotionBlur = camEnabled && this.viewport3D?.viewMode !== 'scene' && (Boolean(project.camera?.motionBlur) || Boolean(project.settings?.motionBlur));
    if (!fullNative && camMotionBlur) {
      return empty;
    }

    const fovRad = (45 * Math.PI) / 180;
    const aspect = project.width / Math.max(1, project.height);
    const camDist = (project.height / 2) / Math.tan(fovRad / 2);
    const isSceneView = camEnabled && allowPending && Boolean(this.viewport3D?.enabled) && this.viewport3D?.viewMode === 'scene';
    const baseCam = camEnabled ? this.resolveEffectiveCamera(project, frame, isFlat2DPreview, allowPending) : null;
    const effZoom = Math.max(MIN_UNBOUNDED_ZOOM, baseCam?.zoom || 1);
    const baseEyeDist = isSceneView ? (camDist / effZoom) : camDist;
    const farPlane = Math.max(
      baseEyeDist * 30,
      (camDist * 80) / Math.min(1, effZoom),
      (camDist + Math.abs(baseCam?.z || 0)) * 20 + 60000,
      180000
    );
    const nearPlane = isSceneView
      ? Math.max(8, Math.min(camDist, baseEyeDist) * 0.025)
      : Math.max(12, camDist * 0.035);
    const baseProjMat = isFlat2DPreview
      ? Mat4.ortho(-project.width / 2, project.width / 2, -project.height / 2, project.height / 2, -5000, 5000)
      : Mat4.perspective(fovRad, aspect, nearPlane, farPlane);

    const applyOpticalZoom = (pm, zVal) => {
      if (isSceneView) return pm;
      const z = Math.max(MIN_UNBOUNDED_ZOOM, zVal || 1);
      if (Math.abs(z - 1) <= 1e-6) return pm;
      const out = new Float32Array(pm);
      out[0] *= z;
      out[5] *= z;
      return out;
    };

    const buildViewAndProj = (sampleFrame) => {
      let vm = Mat4.identity();
      let camZoom = 1;
      let resolvedCam = null;
      if (camEnabled) {
        resolvedCam = this.resolveEffectiveCamera(project, sampleFrame, isFlat2DPreview, allowPending);
        camZoom = Math.max(MIN_UNBOUNDED_ZOOM, resolvedCam.zoom || 1);
      }
      if (!isFlat2DPreview) {
        const curEyeDist = isSceneView ? (camDist / camZoom) : camDist;
        vm = Mat4.translate(vm, 0, 0, -curEyeDist);
      }
      if (resolvedCam) {
        vm = Mat4.rotateZ(vm, (-resolvedCam.rotZ * Math.PI) / 180);
        vm = Mat4.rotateX(vm, (resolvedCam.rotX * Math.PI) / 180);
        vm = Mat4.rotateY(vm, (resolvedCam.rotY * Math.PI) / 180);
        vm = Mat4.translate(vm, -resolvedCam.x, resolvedCam.y, -resolvedCam.z);
      }
      return { viewMat: vm, projMat: applyOpticalZoom(baseProjMat, camZoom) };
    };

    const extractFileName = (item, useProxy = false) => {
      if (!item) return '';
      if (useProxy && item.type === 'video' && item.proxyStatus === 'ready') {
        if (item.proxyFileName) return String(item.proxyFileName);
        const pu = String(item.proxyUrl || '');
        const pm = pu.match(/\/media\/([^/?#]+)/);
        if (pm) return pm[1];
      }
      if (item.fileName) return String(item.fileName);
      const u = String(item.url || '');
      const m = u.match(/\/media\/([^/?#]+)/);
      return m ? m[1] : '';
    };

    const proxyDecision = this.evaluateProjectProxy
      ? this.evaluateProjectProxy(project, frame, !allowPending)
      : evaluateProxyDecision(project, frame, { proxyMode: this.proxyMode, threshold: this.proxyConcurrentThreshold, isExport: !allowPending });
    const prevFrameProxyFlag = this._currentFrameUseProxy;
    this._currentFrameUseProxy = Boolean(proxyDecision.useProxy);

    let samples = (fullNative && camMotionBlur) ? Math.max(2, Math.min(6, project.camera.motionBlurSamples || 4)) : 1;
    if (isPlaying && samples > 1) {
      samples = this.previewQuality === 'low' ? 1 : Math.min(2, samples);
    }

    const framePlan = samples === 1
      ? computeVisibleLayerPlan(project, frame, {
          mediaMap,
          isFlat2D: isFlat2DPreview && !camEnabled,
          allowPending,
          skipOffloaded: false,
          resolveEffectiveTransform: (l, f, ap) => this.resolveEffectiveTransform(l, f, ap),
          computeTransitionState: (l, f, w, h, p) => this.computeTransitionState(l, f, w, h, p)
        })
      : null;
    const activeJunctionMap = framePlan?.junctionInfo?.activeById || collectActiveTransitionJunctions(project, frame).activeById;

    let layersById = framePlan?.layersById || null;
    const ensureLayersById = () => {
      if (!layersById) {
        layersById = new Map();
        for (let idx = 0; idx < project.layers.length; idx++) {
          layersById.set(project.layers[idx].id, project.layers[idx]);
        }
      }
      return layersById;
    };

    const offloadedIds = new Set();
    const nativeLayers = [];
    const textureUploads = [];
    const lutUploads = [];
    const seenLutKeys = new Set();

    const useDepth = Boolean(!isFlat2DPreview && (camEnabled || this.hasAny3DContentAtFrame(project, frame, allowPending)));

    const buildSerializedLayer = (layer, subFrame, masterAlpha, viewMat, projMat, allowMotionSubPasses) => {
      if (!layer.visible || layer.type === 'audio' || layer.type === 'group' || layer.type === 'camera') return null;
      const layerJuncMap = Math.abs(subFrame - frame) < 0.01
        ? activeJunctionMap
        : collectActiveTransitionJunctions(project, subFrame).activeById;
      const inJunction = Boolean(layerJuncMap?.has(layer.id));
      if (!inJunction && (subFrame < layer.startFrame || subFrame > layer.endFrame)) return null;

      let parentTf = null;
      if (layer.parentId) {
        const parent = ensureLayersById().get(layer.parentId);
        if (parent) {
          if (!parent.visible || (!layerJuncMap?.has(parent.id) && (subFrame < parent.startFrame || subFrame > parent.endFrame))) return null;
          parentTf = this.resolveEffectiveTransform(parent, subFrame, allowPending);
        }
      }

      const isAdjustment = layer.type === 'adjustment';
      if (isAdjustment && !fullNative) return 'STOP';

      const mediaItem = mediaMap?.get?.(layer.mediaId);
      const fileName = extractFileName(mediaItem, false);
      const mediaSrc = layer.type === 'video' ? this.resolveMediaSource(mediaItem, proxyDecision.useProxy) : null;
      const fx = layer.fx || {};
      const vfxList = TimelineEngine.getActiveVfxList(layer);
      const hasHsl = Array.isArray(fx.hsl) && fx.hsl.some((ch) => (ch?.[0] || 0) !== 0 || (ch?.[1] || 0) !== 0 || (ch?.[2] || 0) !== 0);
      const hasOutline = Number(fx.outlineWidth) > 0.05;
      const hasColorKf = layer.keyframes?.color?.length > 0;
      const isAutoBg = fx.removeBgMode === 'auto';

      if (!fullNative) {
        if (layer.type !== 'video' && layer.type !== 'image') return 'STOP';
        if (!mediaItem || !fileName || mediaItem.isGif || mediaItem.mediaMissing) return 'STOP';
        if (layer.motionBlur?.enabled) return 'STOP';
        if (isAutoBg || vfxList.length > 0 || hasHsl || hasOutline || hasColorKf) return 'STOP';
      }

      const computePoseMvpAlpha = (poseFrame, lsAlpha) => {
        const pTf = poseFrame !== subFrame && layer.parentId && ensureLayersById().get(layer.parentId)
          ? this.resolveEffectiveTransform(ensureLayersById().get(layer.parentId), poseFrame, allowPending)
          : parentTf;
        const tf = this.resolveEffectiveTransform(layer, poseFrame, allowPending);
        const trState = this.computeTransitionState(layer, poseFrame, project.width, project.height, project);
        let alpha = (isAdjustment ? 1.0 : masterAlpha * lsAlpha) * Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
        if (pTf) alpha *= Math.max(0, Math.min(1, pTf.opacity));
        if (!Number.isFinite(alpha)) alpha = 1;
        return { pTf, tf, trState, alpha };
      };

      let nativeType = layer.type;
      let texKey = '';
      let texW = Math.max(16, Number(layer.width) || Number(mediaItem?.width) || project.width || 1280);
      let texH = Math.max(16, Number(layer.height) || Number(mediaItem?.height) || project.height || 720);
      let resolvedFileName = (layer.type === 'video' && mediaSrc?.fileName) ? mediaSrc.fileName : fileName;
      let resolvedIsProxy = Boolean(layer.type === 'video' && mediaSrc?.isProxy);
      let resolvedMediaId = mediaItem?.id || '';
      const crop = layer.crop || {};
      const mask = layer.mask || {};
      const maskSpec = MASK_PRESET_BY_ID.get(mask.type);
      const maskShaderType = maskSpec ? maskSpec.shaderType : 0;

      let envParticles = null;
      let isCharAtlas = false;
      if (isAdjustment) {
        nativeType = 'adjustment';
        texW = Math.max(16, project.width || 1280);
        texH = Math.max(16, project.height || 720);
      } else if (layer.type === 'environment') {
        const ep = layer.envProps || {};
        const sprite = this.getEnvironmentSpriteCanvas(ep);
        if (!sprite) return null;
        nativeType = 'uploaded';
        const glowTok = Math.round(Math.max(0, Math.min(1, Number(ep.glow) || 0)) * 20);
        const isRandomCol = ep.randomColors === true || ep.colorMode === 'random';
        const colorTok = isRandomCol ? 'random' : `${ep.color || ''}_${ep.color2 || ''}`;
        texKey = `${layer.id}__env`;
        const texTok = `${ep.shape || 'sphere'}_${colorTok}_${glowTok}_v2`;
        texW = sprite.width;
        texH = sprite.height;
        this._encodeDrawableForNative(texKey, sprite, texTok, uploadedTokens, textureUploads, false);
        const pose = computePoseMvpAlpha(subFrame, 1.0);
        const rawParts = this._buildEnvParticleMvps(
          layer,
          subFrame,
          fps,
          project,
          viewMat,
          projMat,
          isFlat2DPreview,
          pose.pTf,
          pose.tf,
          pose.trState,
          { isSceneView, camDist, nearPlane }
        );
        envParticles = rawParts.map((p) => ({
          mvp: Array.from(p.mvp),
          alpha: p.alpha * pose.alpha,
          ...(p.colorRgb
            ? { tint: p.colorRgb }
            : p.depthTint
              ? { tint: [p.depthTint[0], p.depthTint[1], p.depthTint[2], p.depthTintAlpha || 0.3] }
              : {}),
          ...(p.uvRect ? { uvRect: p.uvRect } : {})
        }));
        if (envParticles.length === 0) return null;
      } else if (layer.type === 'text' || layer.type === 'shape') {
        let handledCharAtlas = false;
        const hasCropBox = (Number(crop.left) || 0) > 0.001 || (Number(crop.right) || 0) > 0.001 || (Number(crop.top) || 0) > 0.001 || (Number(crop.bottom) || 0) > 0.001;
        if (layer.type === 'text' && layer.textProps && GsapMotionEngine.isUnitTextAnimation(layer) && maskShaderType === 0 && !hasCropBox && !layer.motionBlur?.enabled) {
          const pose = computePoseMvpAlpha(subFrame, 1.0);
          const atlasRes = this._buildCharTextNativeAtlas(layer, subFrame, project, viewMat, projMat, isFlat2DPreview, pose, isDirectExport);
          if (atlasRes && atlasRes.particles.length > 0) {
            nativeType = 'uploaded';
            texKey = `${layer.id}__charatlas`;
            texW = atlasRes.atlasCanvas.width;
            texH = atlasRes.atlasCanvas.height;
            this._encodeDrawableForNative(texKey, atlasRes.atlasCanvas, atlasRes.token, uploadedTokens, textureUploads, false);
            envParticles = atlasRes.particles;
            handledCharAtlas = true;
            isCharAtlas = true;
          }
        }
        if (!handledCharAtlas) {
          const drawable = this.resolveProcessedDrawable(layer, subFrame, fps, mediaMap, Boolean(isDirectExport));
          if (!drawable || !drawable.el) return null;
          const isCharFallbackAnimating = Boolean(drawable.el?._mfCharAnimActive);
          nativeType = 'uploaded';
          texKey = isCharFallbackAnimating ? `${layer.id}__charfb` : layer.id;
          texW = Math.max(16, drawable.w || layer.width || 256);
          texH = Math.max(16, drawable.h || layer.height || 128);
          const isCharTextFallback = GsapMotionEngine.isUnitTextAnimation(layer);
          const charFallbackMs = this.previewQuality === 'low'
            ? 85
            : (this.previewQuality === 'good' ? 48 : 24);
          this._encodeDrawableForNative(
            texKey,
            drawable.el,
            drawable.token ?? 1,
            uploadedTokens,
            textureUploads,
            isCharFallbackAnimating ? (isPlaying && !isDirectExport ? charFallbackMs : 0) : (isCharTextFallback ? 0 : (isPlaying && !isDirectExport))
          );
        }
      } else if (layer.type === 'image') {
        const isDirectFile = Boolean(mediaItem && !mediaItem.mediaMissing && !mediaItem.isGif && fileName && !String(mediaItem.url || '').startsWith('data:'));
        if (!isDirectFile || (isAutoBg && !fullNative)) {
          const drawable = this.resolveProcessedDrawable(layer, subFrame, fps, mediaMap, false);
          if (!drawable || !drawable.el) return null;
          nativeType = 'uploaded';
          texKey = drawable.cacheKey || `${layer.id}__img`;
          texW = Math.max(16, drawable.w || layer.width || 256);
          texH = Math.max(16, drawable.h || layer.height || 256);
          this._encodeDrawableForNative(texKey, drawable.el, drawable.token ?? mediaItem?.url ?? 1, uploadedTokens, textureUploads, false);
        }
      } else if (layer.type === 'video') {
        const forcePlaceholder = !mediaItem || mediaItem.mediaMissing;
        if (forcePlaceholder || (isAutoBg && !fullNative) || !resolvedFileName) {
          const drawable = this.resolveProcessedDrawable(layer, subFrame, fps, mediaMap, false);
          if (!drawable || !drawable.el) return null;
          nativeType = 'uploaded';
          texKey = drawable.cacheKey || `${layer.id}__vid`;
          texW = Math.max(16, drawable.w || layer.width || 256);
          texH = Math.max(16, drawable.h || layer.height || 256);
          this._encodeDrawableForNative(texKey, drawable.el, drawable.token ?? Math.round(subFrame), uploadedTokens, textureUploads, isPlaying && !isDirectExport && !forcePlaceholder);
        }
      } else {
        return null;
      }

      const buildMvp = (pTf, tf, trState, evalFrame = subFrame) => {
        if (isAdjustment) return Array.from(Mat4.scale(Mat4.identity(), 2, 2, 1));
        if (layer.planarPin?.sourceLayerId) {
          const pinSrc = project.layers.find((pl) => pl.id === layer.planarPin.sourceLayerId);
          const pinCorners = pinSrc?.planarTrackData
            ? getPlanarCornersAtFrame(pinSrc.planarTrackData, evalFrame)
            : null;
          if (pinCorners) {
            const h4 = computePlanarHomographyMat4(pinCorners, {
              flipX: Boolean(layer.flipX),
              flipY: Boolean(layer.flipY),
              inset: Number(layer.planarPin.inset) || 0
            });
            if (h4) {
              return Array.from(Mat4.multiply(projMat, Mat4.multiply(viewMat, h4)));
            }
          }
        }
        let model = Mat4.identity();
        if (pTf) {
          model = Mat4.translate(model, pTf.x, -pTf.y, isFlat2DPreview ? 0 : (pTf.z || 0));
          model = Mat4.rotateZ(model, (-pTf.rotation * Math.PI) / 180);
          if (!isFlat2DPreview) {
            model = Mat4.rotateX(model, ((pTf.rotX || 0) * Math.PI) / 180);
            model = Mat4.rotateY(model, ((pTf.rotY || 0) * Math.PI) / 180);
          }
          const childHasRot = Math.abs(tf.rotation + (trState.rotDelta || 0)) > 0.05 ||
            Math.abs(tf.rotX || 0) > 0.05 ||
            Math.abs(tf.rotY || 0) > 0.05;
          const pIso = (pTf.scaleX + pTf.scaleY) * 0.5;
          const effPSX = (!isFlat2DPreview && childHasRot && Math.abs(pTf.scaleX - pTf.scaleY) > 0.01) ? pIso : pTf.scaleX;
          const effPSY = (!isFlat2DPreview && childHasRot && Math.abs(pTf.scaleX - pTf.scaleY) > 0.01) ? pIso : pTf.scaleY;
          model = Mat4.scale(model, effPSX, effPSY, 1);
        }
        const flipSX = layer.flipX ? -1 : 1;
        const flipSY = layer.flipY ? -1 : 1;
        model = Mat4.translate(model, tf.x + trState.dx, -(tf.y + trState.dy), isFlat2DPreview ? 0 : (tf.z || 0));
        model = Mat4.rotateZ(model, (-(tf.rotation + (trState.rotDelta || 0)) * Math.PI) / 180);
        if (!isFlat2DPreview) {
          model = Mat4.rotateX(model, ((tf.rotX || 0) * Math.PI) / 180);
          model = Mat4.rotateY(model, ((tf.rotY || 0) * Math.PI) / 180);
        }
        model = Mat4.scale(model, tf.scaleX * trState.scaleMul * flipSX, tf.scaleY * trState.scaleMul * flipSY, 1);
        model = Mat4.translate(model, -tf.anchorX, tf.anchorY, 0);
        model = Mat4.scale(model, texW, texH, 1);
        return Array.from(Mat4.multiply(projMat, Mat4.multiply(viewMat, model)));
      };

      const layerMb = layer.motionBlur || {};
      const kfMb = (layer.keyframes?.motionBlur?.length || 0) > 0
        ? KeyframeEngine.getValueAtFrame(layer, 'motionBlur', frame, 0)
        : 0;
      const mbEnabled = Boolean(layerMb.enabled) || kfMb > 0.5 || Boolean(project.settings?.motionBlur);
      const mbStrength = kfMb > 0.5
        ? Math.max(0.1, Math.min(1.5, kfMb / 100))
        : Math.max(0.1, Math.min(1.5, Number(layerMb.strength) || 0.7));
      const layerMbActive = !isCharAtlas && fullNative && !isAdjustment && allowMotionSubPasses &&
        !(isPlaying && this.previewQuality === 'low') &&
        mbEnabled &&
        this.hasLayerMotionVelocity(layer, frame, project.width, project.height, allowPending);

      let subPasses = null;
      if (layerMbActive) {
        const mbWeights = (isPlaying && this.previewQuality === 'good')
          ? [0.64, 0.38, 0.22]
          : [0.64, 0.45, 0.34, 0.26, 0.20, 0.15];
        const maxLs = mbWeights.length - 1;
        subPasses = [];
        for (let ls = maxLs; ls >= 0; ls--) {
          const effFrame = Math.max(layer.startFrame, Math.min(layer.endFrame, frame - (ls / maxLs) * 0.9 * mbStrength));
          const pose = computePoseMvpAlpha(effFrame, mbWeights[ls]);
          const tSec = layer.type === 'video' ? this._computeVideoTargetTime(layer, effFrame, fps, null, mediaItem) : 0;
          subPasses.push({
            mvp: buildMvp(pose.pTf, pose.tf, pose.trState, effFrame),
            alpha: pose.alpha,
            timeMs: Math.max(0, Math.round(tSec * 1000)),
            timeSec: (effFrame - layer.startFrame) / fps
          });
        }
      }

      const mainPose = computePoseMvpAlpha(subFrame, 1.0);
      const mvp = buildMvp(mainPose.pTf, mainPose.tf, mainPose.trState);
      const adjScale = isAdjustment ? this.getAdjustmentIntensityScale(layer, subFrame) : 1;
      const keyRgb = this.hexToRgb01(fx.chromaColor || '#00FF00');
      const outRgb = this.hexToRgb01(fx.outlineColor || '#FFFFFF');
      const chromaOn = !isAdjustment && !isAutoBg && fx.removeBgMode !== 'none' && (fx.removeBgMode === 'chroma' || Boolean(fx.chromaEnabled));
      const wx = mainPose.tf.x + mainPose.trState.dx + (mainPose.pTf ? mainPose.pTf.x : 0);
      const wyGl = -(mainPose.tf.y + mainPose.trState.dy + (mainPose.pTf ? mainPose.pTf.y : 0));
      const wz = (mainPose.tf.z || 0) + (mainPose.pTf ? (mainPose.pTf.z || 0) : 0);
      const eyeZ = viewMat[2] * wx + viewMat[6] * wyGl + viewMat[10] * wz + viewMat[14];
      const hasSoftCutout = chromaOn || isAutoBg || maskShaderType > 0 || (mainPose.trState.wipeType > 0) || Boolean(mainPose.trState.isJunctionTop) || (layer.type === 'text') || (layer.type === 'environment') || (layer.type === 'image' && !_isKnownOpaqueMediaLayer(layer, mediaItem));
      const depthBucket = isAdjustment
        ? 0
        : (((layer.blendMode || 'normal') === 'normal' && mainPose.alpha >= 0.98 && !hasSoftCutout && !(subPasses && subPasses.length > 1) && !(envParticles && envParticles.length > 0)) ? 1 : 2);
      const timeSec = layer.type === 'video' ? this._computeVideoTargetTime(layer, subFrame, fps, null, mediaItem) : 0;
      const stab = (!isAdjustment && fullNative) ? getStabilizerAtFrame(layer, subFrame, fps) : { dx: 0, dy: 0, rot: 0, shearX: 0, cropScale: 1 };

      let hslFlat = null;
      if (fullNative && hasHsl && Array.isArray(fx.hsl) && fx.hsl.length === 8) {
        hslFlat = [];
        for (let cIdx = 0; cIdx < 8; cIdx++) {
          const ch = fx.hsl[cIdx] || [0, 0, 0];
          hslFlat.push(Number(ch[0]) || 0, Number(ch[1]) || 0, Number(ch[2]) || 0);
        }
      }

      let colorTint = null;
      if (fullNative && layer.type !== 'text' && layer.type !== 'shape' && hasColorKf) {
        const tintHex = KeyframeEngine.getColorAtFrame(layer, subFrame, fx.tintColor || '#FFFFFF');
        const [tr, tg, tb] = this.hexToRgb01(tintHex);
        colorTint = [tr, tg, tb, 0.45];
      }

      const serializedVfx = fullNative
        ? vfxList.map((vItem) => {
            const spec = VIDEO_EFFECT_PRESET_BY_ID.get(vItem.type);
            return {
              shaderId: spec ? spec.shaderId : 0,
              intensity: (vItem.intensity ?? 0.65) * adjScale,
              timeSec: ((subFrame - layer.startFrame) / fps) * (vItem.speed || 1)
            };
          }).filter((v) => v.shaderId > 0 && v.intensity > 0.01)
        : undefined;

      const rawLutKey = String(fx.lutKey || layer.lutKey || '').trim();
      const lutKey = (rawLutKey && rawLutKey !== 'none') ? rawLutKey : '';
      const lutIntensity = lutKey ? Math.max(0, Math.min(1, Number(fx.lutIntensity ?? layer.lutIntensity ?? 1) * adjScale)) : 0;
      if (lutKey && fullNative) {
        if (!isDirectExport) {
          LutManager.ensureUploadedToPreview(lutKey, fx.lutCubeText || '');
        } else if (!seenLutKeys.has(lutKey)) {
          seenLutKeys.add(lutKey);
          lutUploads.push({ lutKey, customCubeText: fx.lutCubeText || '' });
        }
      }
      const superResolution = Math.max(0, Math.min(1, Number(fx.superResolution || 0) * adjScale));
      const aiSegOn = Boolean(fullNative && isAutoBg && (layer.type === 'video' || layer.type === 'image'));

      return {
        id: layer.id,
        type: nativeType,
        mediaId: resolvedMediaId,
        fileName: resolvedFileName,
        isProxy: resolvedIsProxy,
        texKey,
        timeMs: Math.max(0, Math.round(timeSec * 1000)),
        timeSec: (subFrame - layer.startFrame) / fps,
        texW,
        texH,
        reversed: Boolean(layer.reversed),
        mvp,
        alpha: mainPose.alpha,
        brightness: ((Number(fx.brightness) || 0) * adjScale) + (mainPose.trState.brightDelta || 0),
        contrast: 1 + ((fx.contrast ?? 1) - 1) * adjScale,
        saturation: 1 + ((fx.saturation ?? 1) - 1) * adjScale,
        temperature: (Number(fx.temperature) || 0) * adjScale,
        tint: (Number(fx.tint) || 0) * adjScale,
        exposure: (Number(fx.exposure) || 0) * adjScale,
        highlights: (Number(fx.highlights) || 0) * adjScale,
        shadows: (Number(fx.shadows) || 0) * adjScale,
        fade: (Number(fx.fade) || 0) * adjScale,
        sharpen: (Number(fx.sharpen) || 0) * adjScale,
        superResolution,
        blur: ((Number(fx.blur) || 0) * adjScale) + (mainPose.trState.blurDelta || 0),
        vignette: (Number(fx.vignette) || 0) * adjScale,
        grain: (Number(fx.grain) || 0) * adjScale,
        lutKey,
        lutIntensity,
        aiSegOn,
        aiSegFeather: Math.max(0.005, Math.min(0.45, Number(fx.autoBgFeather ?? 0.35) * 0.45)),
        aiSegThreshold: Math.max(0.05, Math.min(0.95, Number(fx.autoBgSensitivity ?? 0.48))),
        aiSegInvert: Boolean(fx.autoBgInvert),
        aiSegModel: String(fx.autoBgModel || 'auto'),
        chromaOn,
        chromaR: keyRgb[0],
        chromaG: keyRgb[1],
        chromaB: keyRgb[2],
        chromaSim: fx.chromaSimilarity ?? 0.35,
        chromaInt: fx.chromaIntensity ?? 1.0,
        chromaSmooth: fx.chromaSmoothness ?? 0.12,
        chromaSpill: fx.chromaSpill ?? 0.5,
        outlineW: isAdjustment ? 0 : (Number(fx.outlineWidth) || 0),
        outlineRgb: outRgb,
        maskType: maskShaderType,
        maskOffsetX: Number(mask.offsetX) || 0,
        maskOffsetY: Number(mask.offsetY) || 0,
        maskScaleX: mask.scaleX ?? 0.85,
        maskScaleY: mask.scaleY ?? 0.85,
        maskRot: ((Number(mask.rotation) || 0) * Math.PI) / 180,
        maskFeather: mask.feather ?? 0.05,
        maskInvert: Boolean(mask.invert),
        cropL: Number(crop.left) || 0,
        cropT: Number(crop.top) || 0,
        cropR: Number(crop.right) || 0,
        cropB: Number(crop.bottom) || 0,
        stabDx: stab.dx / Math.max(1, texW),
        stabDy: stab.dy / Math.max(1, texH),
        stabRot: stab.rot || 0,
        stabShearX: (stab.shearX || 0) + motionShear(layer, subFrame),
        ...(Array.isArray(stab.meshRows) && stab.meshRows.length === 8 ? { stabMesh: stab.meshRows } : {}),
        stabScale: stab.cropScale || 1,
        wipeType: mainPose.trState.wipeType || 0,
        wipeProgress: mainPose.trState.wipeProgress ?? 1,
        blendMode: layer.type === 'environment'
          ? (layer.envProps?.additive ? 'add' : (layer.blendMode || 'normal'))
          : (layer.blendMode || 'normal'),
        ...(serializedVfx && serializedVfx.length > 0 ? { vfx: serializedVfx } : {}),
        ...(hslFlat ? { hsl: hslFlat } : {}),
        ...(colorTint ? { colorTint } : {}),
        ...(subPasses && subPasses.length > 1 ? { subPasses } : {}),
        ...(envParticles && envParticles.length > 0 ? { particles: envParticles } : {}),
        _eyeZ: eyeZ,
        _depthBucket: depthBucket
      };
    };

    for (let s = samples - 1; s >= 0; s--) {
      const subFrame = samples === 1 ? frame : frame - (s / samples) * 0.65;
      const masterAlpha = samples === 1 ? 1.0 : (s === 0 ? 0.85 : 0.22);
      const { viewMat, projMat } = buildViewAndProj(subFrame);
      let stoppedEarly = false;
      if (samples === 1 && framePlan) {
        const vis = framePlan.visibleIndices;
        for (let vi = vis.length - 1; vi >= 0; vi--) {
          const layer = project.layers[vis[vi]];
          const entry = buildSerializedLayer(layer, subFrame, masterAlpha, viewMat, projMat, true);
          if (entry === 'STOP') {
            stoppedEarly = true;
            break;
          }
          if (entry) {
            offloadedIds.add(layer.id);
            nativeLayers.push(entry);
            if (fullNative && KeyframeEngine.hasParticleAnimation(layer)) {
              let pTf = null;
              if (layer.parentId) {
                const par = ensureLayersById().get(layer.parentId);
                if (par) pTf = this.resolveEffectiveTransform(par, subFrame, allowPending);
              }
              const animBatch = this._buildAnimParticleBatch(layer, subFrame, fps, project, viewMat, projMat, isFlat2DPreview, mediaMap, allowPending, pTf);
              if (animBatch && animBatch.particles.length > 0) {
                this._encodeDrawableForNative(animBatch.texKey, animBatch.sprite, animBatch.texTok, uploadedTokens, textureUploads, false);
                nativeLayers.push({
                  id: `${layer.id}__animpart`,
                  type: 'uploaded',
                  mediaId: '',
                  fileName: '',
                  isProxy: false,
                  texKey: animBatch.texKey,
                  timeMs: 0,
                  timeSec: 0,
                  texW: animBatch.sprite.width,
                  texH: animBatch.sprite.height,
                  reversed: false,
                  mvp: entry.mvp,
                  alpha: 1,
                  brightness: 0,
                  contrast: 1,
                  saturation: 1,
                  temperature: 0,
                  tint: 0,
                  exposure: 0,
                  highlights: 0,
                  shadows: 0,
                  fade: 0,
                  sharpen: 0,
                  superResolution: 0,
                  blur: 0,
                  vignette: 0,
                  grain: 0,
                  lutKey: '',
                  lutIntensity: 1,
                  aiSegOn: false,
                  aiSegFeather: 0.15,
                  aiSegInvert: false,
                  chromaOn: false,
                  chromaR: 0,
                  chromaG: 1,
                  chromaB: 0,
                  chromaSim: 0.35,
                  chromaInt: 1,
                  chromaSmooth: 0.12,
                  chromaSpill: 0.5,
                  outlineW: 0,
                  outlineRgb: [1, 1, 1],
                  maskType: 0,
                  maskOffsetX: 0,
                  maskOffsetY: 0,
                  maskScaleX: 0.85,
                  maskScaleY: 0.85,
                  maskRot: 0,
                  maskFeather: 0.05,
                  maskInvert: false,
                  cropL: 0,
                  cropT: 0,
                  cropR: 0,
                  cropB: 0,
                  stabDx: 0,
                  stabDy: 0,
                  stabRot: 0,
                  stabShearX: 0,
                  stabScale: 1,
                  wipeType: 0,
                  wipeProgress: 1,
                  blendMode: animBatch.additive ? 'add' : 'normal',
                  particles: animBatch.particles.map((pt) => ({
                    mvp: Array.from(pt.mvp),
                    alpha: pt.alpha,
                    ...(pt.colorRgb ? { tint: pt.colorRgb } : {})
                  })),
                  _eyeZ: entry._eyeZ,
                  _depthBucket: 0
                });
              }
            }
          }
        }
      } else {
        for (let i = project.layers.length - 1; i >= 0; i--) {
          const layer = project.layers[i];
          if (layer.type === 'adjustment' && s > 0) continue;
          const entry = buildSerializedLayer(layer, subFrame, masterAlpha, viewMat, projMat, samples === 1);
          if (entry === 'STOP') {
            stoppedEarly = true;
            break;
          }
          if (entry) {
            offloadedIds.add(layer.id);
            nativeLayers.push(entry);
            if (fullNative && KeyframeEngine.hasParticleAnimation(layer)) {
              let pTf = null;
              if (layer.parentId) {
                const par = ensureLayersById().get(layer.parentId);
                if (par) pTf = this.resolveEffectiveTransform(par, subFrame, allowPending);
              }
              const animBatch = this._buildAnimParticleBatch(layer, subFrame, fps, project, viewMat, projMat, isFlat2DPreview, mediaMap, allowPending, pTf);
              if (animBatch && animBatch.particles.length > 0) {
                this._encodeDrawableForNative(animBatch.texKey, animBatch.sprite, animBatch.texTok, uploadedTokens, textureUploads, false);
                nativeLayers.push({
                  id: `${layer.id}__animpart`,
                  type: 'uploaded',
                  mediaId: '',
                  fileName: '',
                  isProxy: false,
                  texKey: animBatch.texKey,
                  timeMs: 0,
                  timeSec: 0,
                  texW: animBatch.sprite.width,
                  texH: animBatch.sprite.height,
                  reversed: false,
                  mvp: entry.mvp,
                  alpha: 1,
                  brightness: 0,
                  contrast: 1,
                  saturation: 1,
                  temperature: 0,
                  tint: 0,
                  exposure: 0,
                  highlights: 0,
                  shadows: 0,
                  fade: 0,
                  sharpen: 0,
                  superResolution: 0,
                  blur: 0,
                  vignette: 0,
                  grain: 0,
                  lutKey: '',
                  lutIntensity: 1,
                  aiSegOn: false,
                  aiSegFeather: 0.15,
                  aiSegInvert: false,
                  chromaOn: false,
                  chromaR: 0,
                  chromaG: 1,
                  chromaB: 0,
                  chromaSim: 0.35,
                  chromaInt: 1,
                  chromaSmooth: 0.12,
                  chromaSpill: 0.5,
                  outlineW: 0,
                  outlineRgb: [1, 1, 1],
                  maskType: 0,
                  maskOffsetX: 0,
                  maskOffsetY: 0,
                  maskScaleX: 0.85,
                  maskScaleY: 0.85,
                  maskRot: 0,
                  maskFeather: 0.05,
                  maskInvert: false,
                  cropL: 0,
                  cropT: 0,
                  cropR: 0,
                  cropB: 0,
                  stabDx: 0,
                  stabDy: 0,
                  stabRot: 0,
                  stabShearX: 0,
                  stabScale: 1,
                  wipeType: 0,
                  wipeProgress: 1,
                  blendMode: animBatch.additive ? 'add' : 'normal',
                  particles: animBatch.particles.map((pt) => ({
                    mvp: Array.from(pt.mvp),
                    alpha: pt.alpha,
                    ...(pt.colorRgb ? { tint: pt.colorRgb } : {})
                  })),
                  _eyeZ: entry._eyeZ,
                  _depthBucket: 0
                });
              }
            }
          }
        }
      }
      if (stoppedEarly) break;
    }

    if (useDepth && nativeLayers.length > 1 && samples === 1) {
      const reordered = [];
      let seg = [];
      const flushSeg = () => {
        if (seg.length <= 1) {
          for (const e of seg) reordered.push(e);
        } else {
          const opaques = [];
          const sortedCutouts = [];
          for (let i = 0; i < seg.length; i++) {
            const e = seg[i];
            e._origIdx = i;
            if (e._depthBucket === 1) opaques.push(e);
            else sortedCutouts.push(e);
          }
          sortedCutouts.sort((a, b) => (Math.abs(a._eyeZ - b._eyeZ) > 0.25 ? (a._eyeZ - b._eyeZ) : 0) || (a._origIdx - b._origIdx));
          for (const e of opaques) reordered.push(e);
          for (const e of sortedCutouts) reordered.push(e);
        }
        seg = [];
      };
      for (let i = 0; i < nativeLayers.length; i++) {
        const e = nativeLayers[i];
        if (e.type === 'adjustment') {
          flushSeg();
          reordered.push(e);
        } else {
          seg.push(e);
        }
      }
      flushSeg();
      nativeLayers.length = 0;
      for (const e of reordered) {
        delete e._eyeZ;
        delete e._depthBucket;
        delete e._origIdx;
        nativeLayers.push(e);
      }
    } else {
      for (const e of nativeLayers) {
        delete e._eyeZ;
        delete e._depthBucket;
        delete e._origIdx;
      }
    }

    let bgLayer = null;
    if (fullNative && bgMode === 'blur' && !framePlan?.occludedByTop) {
      let topMedia = framePlan?.topMediaLayer || null;
      if (!topMedia) {
        for (let i = 0; i < project.layers.length; i++) {
          const l = project.layers[i];
          if (l.visible && (l.type === 'video' || l.type === 'image') && frame >= l.startFrame && frame <= l.endFrame) {
            topMedia = l;
            break;
          }
        }
      }
      if (topMedia) {
        const bgItem = mediaMap?.get?.(topMedia.mediaId);
        const bgSrc = topMedia.type === 'video' ? this.resolveMediaSource(bgItem, proxyDecision.useProxy) : null;
        const bgFn = bgSrc?.fileName || extractFileName(bgItem, false);
        const bw = Math.max(16, Number(bgItem?.width) || Number(topMedia.width) || project.width || 1280);
        const bh = Math.max(16, Number(bgItem?.height) || Number(topMedia.height) || project.height || 720);
        const scaleCover = Math.max(project.width / bw, project.height / bh);
        const sxCover = (bw * scaleCover) / project.width * 2;
        const syCover = (bh * scaleCover) / project.height * 2;
        const bgTimeSec = topMedia.type === 'video' ? this._computeVideoTargetTime(topMedia, frame, fps, null, bgItem) : 0;
        let bgNativeType = topMedia.type;
        let bgTexKey = '';
        const needsUpload = !bgItem || bgItem.isGif || !bgFn || String(bgItem.url || '').startsWith('data:');
        if (needsUpload) {
          const drawable = this.resolveLayerDrawable(topMedia, frame, fps, mediaMap, false);
          if (drawable?.el) {
            bgNativeType = 'uploaded';
            bgTexKey = `${topMedia.id}__bgblur`;
            this._encodeDrawableForNative(bgTexKey, drawable.el, drawable.token ?? frame, uploadedTokens, textureUploads);
          }
        }
        if (bgItem && (!needsUpload || bgTexKey)) {
          bgLayer = {
            id: '__bg_blur__',
            type: bgNativeType,
            mediaId: bgItem.id,
            fileName: bgFn,
            isProxy: Boolean(bgSrc?.isProxy),
            texKey: bgTexKey,
            timeMs: Math.max(0, Math.round(bgTimeSec * 1000)),
            timeSec: 0,
            texW: bw,
            texH: bh,
            reversed: Boolean(topMedia.reversed),
            mvp: Array.from(Mat4.scale(Mat4.identity(), sxCover, syCover, 1)),
            alpha: 1,
            brightness: -0.14,
            contrast: 1,
            saturation: 1,
            blur: 3.5 + (project.backgroundBlurLevel ?? 2) * 3.0,
            blendMode: 'normal'
          };
        }
      }
    }

    // Collect lookahead clips for instant cut transitions
    const prewarm = [];
    const lookaheadFrames = Math.round(fps * 1.5);
    let nextPrewarmTriggerFrame = Infinity;
    const seenIds = new Set(nativeLayers.filter((l) => l.type === 'video').map((l) => l.mediaId));
    for (const l of project.layers) {
      if (l.type !== 'video' || !l.visible || !l.mediaId) continue;
      if (l.startFrame <= frame) continue;
      const triggerFrame = Math.max(frame + 1, l.startFrame - lookaheadFrames);
      if (l.startFrame > frame + lookaheadFrames) {
        if (triggerFrame < nextPrewarmTriggerFrame) nextPrewarmTriggerFrame = triggerFrame;
        continue;
      }
      const item = mediaMap?.get?.(l.mediaId);
      const itemSrc = this.resolveMediaSource(item, proxyDecision.useProxy);
      const fn = itemSrc.fileName || extractFileName(item, false);
      if (!item || !fn || seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      const entrySec = this._computeVideoTargetTime(l, l.startFrame, fps, null, item);
      prewarm.push({ mediaId: item.id, fileName: fn, isProxy: Boolean(itemSrc.isProxy), entryTimeMs: Math.max(0, Math.round(entrySec * 1000)) });
      if (prewarm.length >= 2) break;
    }

    this._currentFrameUseProxy = prevFrameProxyFlag;

    const hasCamKeyframes = Boolean(
      project.camera?.keyframes &&
      Object.values(project.camera.keyframes).some((arr) => Array.isArray(arr) && arr.length > 0)
    );
    let staticEligible = Boolean(
      fullNative &&
      !isDirectExport &&
      !(this.viewport3D?.enabled && this.viewport3D?.viewMode === 'scene') &&
      !camMotionBlur &&
      !hasCamKeyframes &&
      textureUploads.length === 0 &&
      lutUploads.length === 0
    );
    const activeLayerMeta = [];
    let hasEnvLayer = false;
    let hasCharAtlasLayer = false;
    if (staticEligible) {
      for (const nl of nativeLayers) {
        if (nl.id.endsWith('__animpart') || nl.type === 'adjustment' || nl.type === 'environment' || nl.aiSegOn || (nl.subPasses && nl.subPasses.length > 1) || (nl.vfx && nl.vfx.length > 0)) {
          staticEligible = false;
          break;
        }
        const orig = ensureLayersById().get(nl.id);
        if (!orig) {
          staticEligible = false;
          break;
        }
        const isCharAtlas = Boolean(nl.texKey && nl.texKey.endsWith('__charatlas'));
        if (isCharAtlas) {
          hasCharAtlasLayer = true;
        }
        const isEnv = orig.type === 'environment';
        if (isEnv) hasEnvLayer = true;
        const origMedia = orig.mediaId ? mediaMap?.get?.(orig.mediaId) : null;
        if (origMedia?.isGif) {
          staticEligible = false;
          break;
        }
        if (orig.type === 'text' && !isCharAtlas && ((orig.textAnim?.type && orig.textAnim.type !== 'none') || orig.textAnimUnit === 'wave')) {
          staticEligible = false;
          break;
        }
        const hasKf = Boolean(orig.keyframes && Object.values(orig.keyframes).some((arr) => Array.isArray(arr) && arr.length > 0));
        const hasBeatSync = Boolean(orig.beatSync?.enabled && (project.beatMarkers?.length || 0) > 0);
        const hasTr = Boolean(
          (orig.transitions?.inType && orig.transitions.inType !== 'none') ||
          (orig.transitions?.outType && orig.transitions.outType !== 'none') ||
          (orig.transitionIn?.type && orig.transitionIn.type !== 'none') ||
          (orig.transitionOut?.type && orig.transitionOut.type !== 'none')
        );
        const hasStab = Boolean(orig.stabilizer?.enabled || orig.stabTrack);
        const hasParentKf = Boolean(
          orig.parentId &&
          ensureLayersById().get(orig.parentId)?.keyframes &&
          Object.values(ensureLayersById().get(orig.parentId).keyframes).some((arr) => Array.isArray(arr) && arr.length > 0)
        );
        const hasBlockedDynamic = isCharAtlas
          ? (hasBeatSync || hasStab || activeJunctionMap?.has(orig.id))
          : (hasKf || hasBeatSync || hasTr || hasStab || hasParentKf || activeJunctionMap?.has(orig.id));
        if (hasBlockedDynamic) {
          staticEligible = false;
          break;
        }
        activeLayerMeta.push({
          id: nl.id,
          type: nl.type,
          mediaId: nl.mediaId,
          isProxy: Boolean(nl.isProxy),
          isEnv,
          isCharAtlas,
          charAtlasToken: isCharAtlas ? String(this._charAtlasCache?.get(nl.id)?.token || uploadedTokens?.get?.(nl.texKey) || '') : ''
        });
      }
    }

    if (staticEligible) {
      this._nativeStaticScene = {
        projectRef: project,
        fps,
        width: project.width,
        height: project.height,
        isFlat2DPreview: Boolean(isFlat2DPreview),
        bgMode,
        bgBlurMediaId: bgLayer?.type === 'video' ? bgLayer.mediaId : '',
        bgBlurLayerId: bgLayer ? (nativeLayers.find((nl) => nl.type === 'video' && nl.mediaId === bgLayer.mediaId)?.id || '') : '',
        nextPrewarmTriggerFrame,
        proxyUse: Boolean(proxyDecision.useProxy),
        hasEnv: hasEnvLayer,
        hasCharAtlas: hasCharAtlasLayer,
        layerMeta: activeLayerMeta
      };
    } else if (!isDirectExport) {
      this._nativeStaticScene = null;
    }

    return {
      offloadBackground: true,
      fullNative,
      offloadedIds,
      textureUploads,
      lutUploads,
      proxyDecision,
      scenePayload: {
        bgMode: fullNative ? bgMode : 'color',
        bgHex: project.backgroundColor || '#05070B',
        grad0: project.backgroundGradient?.[0] || '#0F172A',
        grad1: project.backgroundGradient?.[1] || '#1E1B4B',
        ...(bgLayer ? { bgLayer } : {}),
        isPlaying: Boolean(isPlaying),
        useDepth,
        proxyActive: Boolean(proxyDecision.useProxy),
        concurrentItems: proxyDecision.concurrentItems,
        proxyThreshold: proxyDecision.threshold,
        layers: nativeLayers,
        prewarm
      }
    };
  }

  invalidateNativeStaticScene() {
    this._nativeStaticScene = null;
  }

  isNativeStaticSceneActive() {
    return Boolean(this._nativeStaticScene);
  }

  invalidateNativeBakedChunk() {
    this._nativeBakedChunkMeta = null;
  }

  canStepNativeBakedFrame(project, frame, isFlat2DPreview = false) {
    const meta = this._nativeBakedChunkMeta;
    if (!meta || meta.projectRef !== project || !project || !Array.isArray(project.layers)) return false;
    if (this.viewport3D?.enabled && this.viewport3D?.viewMode === 'scene') return false;
    if (Boolean(isFlat2DPreview) !== meta.isFlat2DPreview) return false;
    const f = Number(frame);
    if (!Number.isFinite(f) || f < meta.startFrame || f > meta.endFrame) return false;
    const fps = Math.max(1, project.fps || 30);
    if (fps !== meta.fps || project.width !== meta.width || project.height !== meta.height) return false;
    if ((project.backgroundMode || 'color') !== meta.bgMode) return false;
    return true;
  }

  buildNativeTimeDelta(project, frame, mediaMap, isPlaying = true, isFlat2DPreview = true) {
    const snap = this._nativeStaticScene;
    if (!snap || snap.hasEnv || snap.hasCharAtlas || snap.projectRef !== project || !project || !Array.isArray(project.layers)) return null;
    if ((this.viewport3D?.enabled && this.viewport3D?.viewMode === 'scene') || Boolean(isFlat2DPreview) !== snap.isFlat2DPreview) return null;
    const fps = Math.max(1, project.fps || 30);
    if (fps !== snap.fps || project.width !== snap.width || project.height !== snap.height) return null;
    if ((project.backgroundMode || 'color') !== snap.bgMode) return null;
    if (frame >= snap.nextPrewarmTriggerFrame) return null;
    if (collectActiveTransitionJunctions(project, frame).pairs.length > 0) return null;

    const proxyDec = this.evaluateProjectProxy
      ? this.evaluateProjectProxy(project, frame, false)
      : evaluateProxyDecision(project, frame, { proxyMode: this.proxyMode, threshold: this.proxyConcurrentThreshold, isExport: false });
    if (Boolean(proxyDec.useProxy) !== snap.proxyUse) return null;

    const layersById = new Map();
    const activeLayers = [];
    for (let i = 0; i < project.layers.length; i++) {
      const l = project.layers[i];
      layersById.set(l.id, l);
    }
    for (let i = project.layers.length - 1; i >= 0; i--) {
      const l = project.layers[i];
      if (!l.visible || l.type === 'audio' || l.type === 'group' || l.type === 'camera') continue;
      if (frame < l.startFrame || frame > l.endFrame) continue;
      if (l.planarPin?.sourceLayerId) return null;
      if (l.parentId) {
        const p = layersById.get(l.parentId);
        if (p && (!p.visible || frame < p.startFrame || frame > p.endFrame)) continue;
      }
      activeLayers.push(l);
    }

    if (activeLayers.length !== snap.layerMeta.length) return null;

    const pairs = [];
    for (let i = 0; i < activeLayers.length; i++) {
      const l = activeLayers[i];
      const meta = snap.layerMeta[i];
      if (!meta || l.id !== meta.id) return null;
      if (l.type === 'video') {
        const mediaItem = mediaMap?.get?.(l.mediaId);
        if (!mediaItem || mediaItem.id !== meta.mediaId) return null;
        const tSec = this._computeVideoTargetTime(l, frame, fps, null, mediaItem);
        const tMs = Math.max(0, Math.round(tSec * 1000));
        pairs.push(`${l.id}=${tMs}`);
        if (snap.bgBlurLayerId && snap.bgBlurLayerId === l.id) {
          pairs.push(`__bg_blur__=${tMs}`);
        }
      }
    }
    if (snap.bgBlurMediaId && !snap.bgBlurLayerId) {
      const bgOwner = activeLayers.find((l) => l.type === 'video' && l.mediaId === snap.bgBlurMediaId);
      if (bgOwner) {
        const bgItem = mediaMap?.get?.(bgOwner.mediaId);
        if (bgItem) {
          const bgSec = this._computeVideoTargetTime(bgOwner, frame, fps, null, bgItem);
          pairs.push(`__bg_blur__=${Math.max(0, Math.round(bgSec * 1000))}`);
        }
      }
    }
    return {
      packedTimes: pairs.join(';'),
      isPlaying: Boolean(isPlaying)
    };
  }

  buildNativeParticleTimeDelta(project, frame, mediaMap, isPlaying = true, isFlat2DPreview = true) {
    const snap = this._nativeStaticScene;
    if (!snap || (!snap.hasEnv && !snap.hasCharAtlas) || snap.projectRef !== project || !project || !Array.isArray(project.layers)) return null;
    if ((this.viewport3D?.enabled && this.viewport3D?.viewMode === 'scene') || Boolean(isFlat2DPreview) !== snap.isFlat2DPreview) return null;
    const fps = Math.max(1, project.fps || 30);
    if (fps !== snap.fps || project.width !== snap.width || project.height !== snap.height) return null;
    if ((project.backgroundMode || 'color') !== snap.bgMode) return null;
    if (frame >= snap.nextPrewarmTriggerFrame) return null;
    if (collectActiveTransitionJunctions(project, frame).pairs.length > 0) return null;

    const proxyDec = this.evaluateProjectProxy
      ? this.evaluateProjectProxy(project, frame, false)
      : evaluateProxyDecision(project, frame, { proxyMode: this.proxyMode, threshold: this.proxyConcurrentThreshold, isExport: false });
    if (Boolean(proxyDec.useProxy) !== snap.proxyUse) return null;

    const layersById = new Map();
    const activeLayers = [];
    for (let i = 0; i < project.layers.length; i++) {
      const l = project.layers[i];
      layersById.set(l.id, l);
    }
    for (let i = project.layers.length - 1; i >= 0; i--) {
      const l = project.layers[i];
      if (!l.visible || l.type === 'audio' || l.type === 'group' || l.type === 'camera') continue;
      if (frame < l.startFrame || frame > l.endFrame) continue;
      if (l.parentId) {
        const p = layersById.get(l.parentId);
        if (p && (!p.visible || frame < p.startFrame || frame > p.endFrame)) continue;
      }
      activeLayers.push(l);
    }

    if (activeLayers.length !== snap.layerMeta.length) return null;

    const fovRad = (45 * Math.PI) / 180;
    const aspect = project.width / Math.max(1, project.height);
    const camDist = (project.height / 2) / Math.tan(fovRad / 2);
    const camEnabled = !isFlat2DPreview && (Boolean(project.camera?.enabled) || Boolean(this.viewport3D?.enabled));
    const baseCam = camEnabled ? this.resolveEffectiveCamera(project, frame, isFlat2DPreview, true) : null;
    const effZoom = Math.max(MIN_UNBOUNDED_ZOOM, baseCam?.zoom || 1);
    const nearPlane = Math.max(12, camDist * 0.035);
    const farPlane = Math.max(camDist * 30, (camDist * 80) / Math.min(1, effZoom), (camDist + Math.abs(baseCam?.z || 0)) * 20 + 60000, 180000);
    let projMat = isFlat2DPreview
      ? Mat4.ortho(-project.width / 2, project.width / 2, -project.height / 2, project.height / 2, -5000, 5000)
      : Mat4.perspective(fovRad, aspect, nearPlane, farPlane);
    if (!isFlat2DPreview && Math.abs(effZoom - 1) > 1e-6) {
      projMat = new Float32Array(projMat);
      projMat[0] *= effZoom;
      projMat[5] *= effZoom;
    }
    let viewMat = Mat4.identity();
    if (!isFlat2DPreview) viewMat = Mat4.translate(viewMat, 0, 0, -camDist);
    if (baseCam) {
      viewMat = Mat4.rotateZ(viewMat, (-baseCam.rotZ * Math.PI) / 180);
      viewMat = Mat4.rotateX(viewMat, (baseCam.rotX * Math.PI) / 180);
      viewMat = Mat4.rotateY(viewMat, (baseCam.rotY * Math.PI) / 180);
      viewMat = Mat4.translate(viewMat, -baseCam.x, baseCam.y, -baseCam.z);
    }

    const pairs = [];
    const envBatches = [];
    let totalParticles = 0;
    for (let i = 0; i < activeLayers.length; i++) {
      const l = activeLayers[i];
      const meta = snap.layerMeta[i];
      if (!meta || l.id !== meta.id) return null;
      if (l.type === 'video') {
        const mediaItem = mediaMap?.get?.(l.mediaId);
        if (!mediaItem || mediaItem.id !== meta.mediaId) return null;
        const tSec = this._computeVideoTargetTime(l, frame, fps, null, mediaItem);
        const tMs = Math.max(0, Math.round(tSec * 1000));
        pairs.push(`${l.id}=${tMs}`);
        if (snap.bgBlurLayerId && snap.bgBlurLayerId === l.id) {
          pairs.push(`__bg_blur__=${tMs}`);
        }
      } else if (l.type === 'environment' && meta.isEnv) {
        const parentTf = l.parentId && layersById.get(l.parentId)
          ? this.resolveEffectiveTransform(layersById.get(l.parentId), frame, true)
          : null;
        const tf = this.resolveEffectiveTransform(l, frame, true);
        const trState = this.computeTransitionState(l, frame, project.width, project.height, project);
        let layerAlpha = Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
        if (parentTf) layerAlpha *= Math.max(0, Math.min(1, parentTf.opacity));
        if (!Number.isFinite(layerAlpha)) layerAlpha = 1;
        const rawParts = this._buildEnvParticleMvps(
          l,
          frame,
          fps,
          project,
          viewMat,
          projMat,
          isFlat2DPreview,
          parentTf,
          tf,
          trState,
          { isSceneView: false, camDist, nearPlane }
        );
        envBatches.push({ id: l.id, alpha: layerAlpha, parts: rawParts });
        totalParticles += rawParts.length;
      } else if (l.type === 'text' && meta.isCharAtlas) {
        const parentTf = l.parentId && layersById.get(l.parentId)
          ? this.resolveEffectiveTransform(layersById.get(l.parentId), frame, true)
          : null;
        const tf = this.resolveEffectiveTransform(l, frame, true);
        const trState = this.computeTransitionState(l, frame, project.width, project.height, project);
        let layerAlpha = Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
        if (parentTf) layerAlpha *= Math.max(0, Math.min(1, parentTf.opacity));
        if (!Number.isFinite(layerAlpha)) layerAlpha = 1;
        const atlasRes = this._buildCharTextNativeAtlas(
          l,
          frame,
          project,
          viewMat,
          projMat,
          isFlat2DPreview,
          { pTf: parentTf, tf, trState, alpha: layerAlpha },
          false
        );
        if (!atlasRes || !atlasRes.particles?.length || String(atlasRes.token) !== meta.charAtlasToken) {
          return null;
        }
        envBatches.push({ id: l.id, alpha: 1.0, parts: atlasRes.particles });
        totalParticles += atlasRes.particles.length;
      }
    }
    if (envBatches.length === 0) return null;

    if (snap.bgBlurMediaId && !snap.bgBlurLayerId) {
      const bgOwner = activeLayers.find((l) => l.type === 'video' && l.mediaId === snap.bgBlurMediaId);
      if (bgOwner) {
        const bgItem = mediaMap?.get?.(bgOwner.mediaId);
        if (bgItem) {
          const bgSec = this._computeVideoTargetTime(bgOwner, frame, fps, null, bgItem);
          pairs.push(`__bg_blur__=${Math.max(0, Math.round(bgSec * 1000))}`);
        }
      }
    }

    const PARTICLE_STRIDE = 26;
    const floats = new Float32Array(Math.max(1, totalParticles * PARTICLE_STRIDE));
    const header = new Array(envBatches.length);
    let cursor = 0;
    for (let bi = 0; bi < envBatches.length; bi++) {
      const b = envBatches[bi];
      const parts = b.parts;
      header[bi] = { id: b.id, count: parts.length, alpha: b.alpha };
      for (let pi = 0; pi < parts.length; pi++) {
        const pt = parts[pi];
        const mvp = pt.mvp;
        for (let k = 0; k < 16; k++) floats[cursor + k] = mvp[k];
        floats[cursor + 16] = Math.max(0, Math.min(1, pt.alpha * b.alpha));
        if (pt.colorRgb) {
          floats[cursor + 17] = 1;
          floats[cursor + 18] = pt.colorRgb[0];
          floats[cursor + 19] = pt.colorRgb[1];
          floats[cursor + 20] = pt.colorRgb[2];
          floats[cursor + 21] = 0.90;
        } else if (pt.depthTint) {
          floats[cursor + 17] = 1;
          floats[cursor + 18] = pt.depthTint[0];
          floats[cursor + 19] = pt.depthTint[1];
          floats[cursor + 20] = pt.depthTint[2];
          floats[cursor + 21] = pt.depthTintAlpha || 0.30;
        } else {
          floats[cursor + 17] = 0;
          floats[cursor + 18] = 1;
          floats[cursor + 19] = 1;
          floats[cursor + 20] = 1;
          floats[cursor + 21] = 0;
        }
        const uv = pt.uvRect;
        if (uv) {
          floats[cursor + 22] = uv[0];
          floats[cursor + 23] = uv[1];
          floats[cursor + 24] = uv[2];
          floats[cursor + 25] = uv[3];
        } else {
          floats[cursor + 22] = 0;
          floats[cursor + 23] = 0;
          floats[cursor + 24] = 1;
          floats[cursor + 25] = 1;
        }
        cursor += PARTICLE_STRIDE;
      }
    }

    return {
      packedTimes: pairs.join(';'),
      batchHeaderJson: JSON.stringify(header),
      packedFloatsBase64: totalParticles > 0 ? this._float32ToBase64(floats) : 'AAAA',
      isPlaying: Boolean(isPlaying)
    };
  }

  _float32ToBase64(float32Arr) {
    if (!float32Arr || float32Arr.length === 0) return '';
    const bytes = new Uint8Array(float32Arr.buffer, float32Arr.byteOffset, float32Arr.byteLength);
    if (typeof btoa === 'function') {
      const chunks = [];
      const step = 4096;
      for (let i = 0; i < bytes.length; i += step) {
        const sub = bytes.subarray(i, Math.min(bytes.length, i + step));
        chunks.push(String.fromCharCode.apply(null, sub));
      }
      return btoa(chunks.join(''));
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
    }
    return '';
  }

  buildNativeBakedChunk(project, startFrame, mediaMap, isFlat2DPreview = false, opts = {}) {
    const fullNative = Boolean(opts?.fullNative);
    const isDirectExport = Boolean(opts?.isDirectExport);
    if (!fullNative || isDirectExport || !project || !Array.isArray(project.layers)) return null;
    if (this.viewport3D?.enabled && this.viewport3D?.viewMode === 'scene') return null;
    if (project.layers.some((l) => l?.visible && l?.planarPin?.sourceLayerId)) return null;

    const f0 = Math.floor(Number(startFrame));
    if (!Number.isFinite(f0) || f0 < 0) return null;
    const fps = Math.max(1, project.fps || 30);
    const maxFrame = Number.isFinite(opts?.maxFrame)
      ? Math.floor(opts.maxFrame)
      : Math.max(f0, Math.round(project.durationFrames || 0));
    if (maxFrame - f0 + 1 < 4) return null;

    const bgMode = project.backgroundMode || 'color';
    const windowLimit = Math.max(30, Math.min(180, Math.round(fps * 3)));
    let hardEndFrame = Math.min(maxFrame, f0 + windowLimit - 1);

    const lookaheadFrames = Math.round(fps * 1.5);
    for (let i = 0; i < project.layers.length; i++) {
      const l = project.layers[i];
      if (!l || l.type !== 'video' || !l.visible || !l.mediaId) continue;
      if (l.startFrame <= f0) continue;
      if (l.startFrame > f0 + lookaheadFrames) {
        const triggerFrame = Math.max(f0 + 1, l.startFrame - lookaheadFrames);
        if (triggerFrame <= hardEndFrame) {
          hardEndFrame = Math.min(hardEndFrame, triggerFrame - 1);
        }
      }
    }
    if (hardEndFrame - f0 + 1 < 4) return null;

    const baseFlat2D = Boolean(isFlat2DPreview);
    const baseCamEnabled = !baseFlat2D && (Boolean(project.camera?.enabled) || Boolean(this.viewport3D?.enabled));
    const baseCamMotionBlur = baseCamEnabled && this.viewport3D?.viewMode !== 'scene' &&
      (Boolean(project.camera?.motionBlur) || Boolean(project.settings?.motionBlur));
    const baseSamples = (baseCamMotionBlur && this.previewQuality !== 'low') ? 2 : 1;

    const baseProxyDec = this.evaluateProjectProxy
      ? this.evaluateProjectProxy(project, f0, false)
      : evaluateProxyDecision(project, f0, { proxyMode: this.proxyMode, threshold: this.proxyConcurrentThreshold, isExport: false });
    const baseProxyUse = Boolean(baseProxyDec.useProxy);

    const layersById = new Map();
    for (let i = 0; i < project.layers.length; i++) {
      layersById.set(project.layers[i].id, project.layers[i]);
    }

    const resolveVisibleSetAt = (frame) => {
      if (baseSamples === 1) {
        const plan = computeVisibleLayerPlan(project, frame, {
          mediaMap,
          isFlat2D: baseFlat2D && !baseCamEnabled,
          allowPending: true,
          skipOffloaded: false,
          resolveEffectiveTransform: (l, f, ap) => this.resolveEffectiveTransform(l, f, ap),
          computeTransitionState: (l, f, w, h, p) => this.computeTransitionState(l, f, w, h, p)
        });
        const list = [];
        const vis = plan.visibleIndices || [];
        for (let vi = vis.length - 1; vi >= 0; vi--) {
          list.push(project.layers[vis[vi]]);
        }
        return { list, occludedByTop: Boolean(plan.occludedByTop), topMediaLayer: plan.topMediaLayer || null };
      }
      const juncAtF = collectActiveTransitionJunctions(project, frame);
      const activeJuncMap = juncAtF.activeById;
      const visIdxList = [];
      let topMediaLayer = null;
      for (let i = 0; i < project.layers.length; i++) {
        const layer = project.layers[i];
        if (!layer || !layer.visible || layer.type === 'audio' || layer.type === 'group' || layer.type === 'camera') continue;
        const inJ = Boolean(activeJuncMap?.has(layer.id));
        if (!inJ && (frame < layer.startFrame || frame > layer.endFrame)) continue;
        if (layer.parentId) {
          const p = layersById.get(layer.parentId);
          if (p && (!p.visible || (!activeJuncMap?.has(p.id) && (frame < p.startFrame || frame > p.endFrame)))) continue;
        }
        if (!topMediaLayer && (layer.type === 'video' || layer.type === 'image')) {
          topMediaLayer = layer;
        }
        visIdxList.push(i);
      }
      for (let pIdx = 0; pIdx < juncAtF.pairs.length; pIdx++) {
        const { leftIndex, rightIndex } = juncAtF.pairs[pIdx];
        const posL = visIdxList.indexOf(leftIndex);
        const posR = visIdxList.indexOf(rightIndex);
        if (posL !== -1 && posR !== -1 && posL < posR) {
          visIdxList.splice(posR, 1);
          visIdxList.splice(posL, 0, rightIndex);
        }
      }
      const list = [];
      for (let vi = visIdxList.length - 1; vi >= 0; vi--) {
        list.push(project.layers[visIdxList[vi]]);
      }
      return { list, occludedByTop: false, topMediaLayer };
    };

    const DYNAMIC_DRAWABLE_KF_PROPS = new Set([
      'color', 'strokeColor', 'gradientColor2', 'strokeGradientColor2',
      'textFillOpacity', 'strokeOpacity', 'strokeWidth',
      'shadowBlur', 'textShadowBlur', 'strokeShadowBlur',
      'glowIntensity', 'textGlow', 'strokeGlow',
      'blur', 'textBlur', 'strokeBlur',
      'fontSize', 'fontWeight', 'letterSpacing', 'wordSpacing', 'lineHeight', 'baselineShift',
      'fxGlow', 'fxTextGlow', 'fxStrokeGlow',
      'motionBlur', 'fxTextMotionBlur', 'fxStrokeMotionBlur',
      'fxRgbSplit', 'fxTextRgbSplit', 'fxStrokeRgbSplit',
      'fxDisplacement', 'fxTextDisplacement', 'fxStrokeDisplacement',
      'fxWave', 'fxTextWave', 'fxStrokeWave'
    ]);

    const isLayerBakeable = (layer) => {
      if (!layer) return false;
      if (layer.type === 'environment') return false;
      const mediaItem = mediaMap?.get?.(layer.mediaId);
      if (mediaItem?.isGif) return false;
      if (layer.type !== 'video' && layer.type !== 'image' && layer.type !== 'text' && layer.type !== 'shape' && layer.type !== 'adjustment') {
        return false;
      }
      if (
        GsapMotionEngine.isUnitTextAnimation(layer) &&
        (layer.textAnimUnit === 'wave' || KeyframeEngine.hasAnyPresetKeyframes(layer) || (layer.textAnim?.type && layer.textAnim.type !== 'none'))
      ) {
        return false;
      }
      if ((layer.type === 'text' || layer.type === 'shape') && layer.keyframes) {
        for (const [k, arr] of Object.entries(layer.keyframes)) {
          if (Array.isArray(arr) && arr.length > 0 && DYNAMIC_DRAWABLE_KF_PROPS.has(k)) {
            return false;
          }
        }
      }
      if (layer.type !== 'text' && layer.type !== 'shape' && (layer.keyframes?.color?.length || 0) > 0) return false;
      if (layer.stabilizer?.enabled || layer.stabTrack) return false;
      const vfxList = TimelineEngine.getActiveVfxList(layer);
      const fx = layer.fx || {};
      if (layer.type === 'adjustment' && (layer.keyframes?.intensity?.length || 0) > 0) {
        const hasExtraAdj =
          vfxList.length > 0 ||
          Math.abs(Number(fx.temperature) || 0) > 0.001 ||
          Math.abs(Number(fx.tint) || 0) > 0.001 ||
          Math.abs(Number(fx.exposure) || 0) > 0.001 ||
          Math.abs(Number(fx.highlights) || 0) > 0.001 ||
          Math.abs(Number(fx.shadows) || 0) > 0.001 ||
          Math.abs(Number(fx.fade) || 0) > 0.001 ||
          Math.abs(Number(fx.sharpen) || 0) > 0.001 ||
          Math.abs(Number(fx.superResolution) || 0) > 0.001 ||
          Math.abs(Number(fx.vignette) || 0) > 0.001 ||
          Math.abs(Number(fx.grain) || 0) > 0.001 ||
          Boolean(String(fx.lutKey || layer.lutKey || '').trim() && String(fx.lutKey || layer.lutKey || '').trim() !== 'none') ||
          (Array.isArray(fx.hsl) && fx.hsl.some((ch) => (ch?.[0] || 0) !== 0 || (ch?.[1] || 0) !== 0 || (ch?.[2] || 0) !== 0));
        if (hasExtraAdj) return false;
      }
      return true;
    };

    const baseVis = resolveVisibleSetAt(f0);
    const activeLayers = baseVis.list;
    if (activeLayers.length === 0) return null;
    const texDimsById = opts?.texDimsById instanceof Map ? opts.texDimsById : null;
    for (let i = 0; i < activeLayers.length; i++) {
      if (!isLayerBakeable(activeLayers[i])) return null;
      if (texDimsById && !texDimsById.has(activeLayers[i].id)) return null;
    }

    const baseLayerIds = activeLayers.map((l) => l.id);
    const baseBgTopMediaId = (bgMode === 'blur' && !baseVis.occludedByTop) ? (baseVis.topMediaLayer?.mediaId || '') : '';
    let bgBlurLayerIndex = -1;
    if (baseBgTopMediaId) {
      bgBlurLayerIndex = activeLayers.findIndex((l) => l.type === 'video' && l.mediaId === baseBgTopMediaId);
    }

    const STRIDE = 26;
    const layerCount = activeLayers.length;
    const maxFrames = hardEndFrame - f0 + 1;
    const buf = new Float32Array(maxFrames * layerCount * STRIDE);

    const fovRad = (45 * Math.PI) / 180;
    const aspect = project.width / Math.max(1, project.height);
    const camDist = (project.height / 2) / Math.tan(fovRad / 2);
    const nearPlane = Math.max(0.5, Math.min(4, camDist * 0.002));

    const texDims = activeLayers.map((layer) => {
      const d = texDimsById?.get(layer.id);
      if (d && d.texW > 0 && d.texH > 0) return d;
      const mediaItem = mediaMap?.get?.(layer.mediaId);
      if (layer.type === 'adjustment') {
        return { texW: Math.max(16, project.width || 1280), texH: Math.max(16, project.height || 720) };
      }
      return {
        texW: Math.max(16, Number(layer.width) || Number(mediaItem?.width) || project.width || 1280),
        texH: Math.max(16, Number(layer.height) || Number(mediaItem?.height) || project.height || 720)
      };
    });

    const prevFrameProxyFlag = this._currentFrameUseProxy;
    this._currentFrameUseProxy = baseProxyUse;
    let bakedFrames = 0;

    try {
      for (let f = f0; f <= hardEndFrame; f++) {
        const fFlat2D = !this.viewport3D?.enabled && !this.hasAny3DContentAtFrame(project, f, true);
        if (fFlat2D !== baseFlat2D) break;

        const proxyDec = this.evaluateProjectProxy
          ? this.evaluateProjectProxy(project, f, false)
          : evaluateProxyDecision(project, f, { proxyMode: this.proxyMode, threshold: this.proxyConcurrentThreshold, isExport: false });
        if (Boolean(proxyDec.useProxy) !== baseProxyUse) break;

        let hasExtrude = false;
        for (let i = 0; i < project.layers.length; i++) {
          const l = project.layers[i];
          if (!l || !l.visible || f < l.startFrame || f > l.endFrame) continue;
          const tf3d = this.resolveEffectiveTransform(l, f, true);
          if ((tf3d.extrudeDepth || 0) > 0.5) {
            hasExtrude = true;
            break;
          }
        }
        if (hasExtrude) break;

        const visAtF = resolveVisibleSetAt(f);
        if (visAtF.occludedByTop !== baseVis.occludedByTop) break;
        if (visAtF.list.length !== layerCount) break;
        let sameOrder = true;
        for (let i = 0; i < layerCount; i++) {
          if (visAtF.list[i].id !== baseLayerIds[i]) {
            sameOrder = false;
            break;
          }
        }
        if (!sameOrder) break;
        if (bgMode === 'blur' && !visAtF.occludedByTop && (visAtF.topMediaLayer?.mediaId || '') !== baseBgTopMediaId) {
          break;
        }

        const isSceneView = baseCamEnabled && Boolean(this.viewport3D?.enabled) && this.viewport3D?.viewMode === 'scene';
        const baseCam = baseCamEnabled ? this.resolveEffectiveCamera(project, f, baseFlat2D, true) : null;
        const effZoom = Math.max(MIN_UNBOUNDED_ZOOM, baseCam?.zoom || 1);
        const curEyeDist = isSceneView ? (camDist / effZoom) : camDist;
        const farPlane = Math.max(
          curEyeDist * 30,
          (camDist * 80) / Math.min(1, effZoom),
          (camDist + Math.abs(baseCam?.z || 0)) * 20 + 60000,
          180000
        );
        const frameNearPlane = isSceneView
          ? Math.max(8, Math.min(camDist, curEyeDist) * 0.025)
          : Math.max(12, camDist * 0.035);
        const projMat = baseFlat2D
          ? Mat4.ortho(-project.width / 2, project.width / 2, -project.height / 2, project.height / 2, -5000, 5000)
          : Mat4.perspective(fovRad, aspect, frameNearPlane, farPlane);
        if (!baseFlat2D && baseCamEnabled && baseCam && !isSceneView && Math.abs(effZoom - 1) > 1e-6) {
          projMat[0] *= effZoom;
          projMat[5] *= effZoom;
        }

        let viewMat = Mat4.identity();
        if (!baseFlat2D) {
          viewMat = Mat4.translate(viewMat, 0, 0, -curEyeDist);
        }
        if (baseCamEnabled && baseCam) {
          viewMat = Mat4.rotateZ(viewMat, (-baseCam.rotZ * Math.PI) / 180);
          viewMat = Mat4.rotateX(viewMat, (baseCam.rotX * Math.PI) / 180);
          viewMat = Mat4.rotateY(viewMat, (baseCam.rotY * Math.PI) / 180);
          viewMat = Mat4.translate(viewMat, -baseCam.x, baseCam.y, -baseCam.z);
        }

        const frameBase = (f - f0) * layerCount * STRIDE;
        for (let i = 0; i < layerCount; i++) {
          const layer = activeLayers[i];
          const isAdjustment = layer.type === 'adjustment';
          const mediaItem = mediaMap?.get?.(layer.mediaId);
          const fx = layer.fx || {};
          const pTf = layer.parentId && layersById.get(layer.parentId)
            ? this.resolveEffectiveTransform(layersById.get(layer.parentId), f, true)
            : null;
          const tf = this.resolveEffectiveTransform(layer, f, true);
          const trState = this.computeTransitionState(layer, f, project.width, project.height, project);
          let alpha = Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
          if (!isAdjustment && pTf) alpha *= Math.max(0, Math.min(1, pTf.opacity));
          if (!Number.isFinite(alpha)) alpha = 1;
          if (isAdjustment) alpha = Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;

          let mvp;
          if (isAdjustment) {
            mvp = Mat4.scale(Mat4.identity(), 2, 2, 1);
          } else {
            let model = Mat4.identity();
            if (pTf) {
              model = Mat4.translate(model, pTf.x, -pTf.y, baseFlat2D ? 0 : (pTf.z || 0));
              model = Mat4.rotateZ(model, (-pTf.rotation * Math.PI) / 180);
              if (!baseFlat2D) {
                model = Mat4.rotateX(model, ((pTf.rotX || 0) * Math.PI) / 180);
                model = Mat4.rotateY(model, ((pTf.rotY || 0) * Math.PI) / 180);
              }
              const childHasRot = Math.abs(tf.rotation + (trState.rotDelta || 0)) > 0.05 ||
                Math.abs(tf.rotX || 0) > 0.05 ||
                Math.abs(tf.rotY || 0) > 0.05;
              const pIso = (pTf.scaleX + pTf.scaleY) * 0.5;
              const effPSX = (!baseFlat2D && childHasRot && Math.abs(pTf.scaleX - pTf.scaleY) > 0.01) ? pIso : pTf.scaleX;
              const effPSY = (!baseFlat2D && childHasRot && Math.abs(pTf.scaleX - pTf.scaleY) > 0.01) ? pIso : pTf.scaleY;
              model = Mat4.scale(model, effPSX, effPSY, 1);
            }
            const flipSX = layer.flipX ? -1 : 1;
            const flipSY = layer.flipY ? -1 : 1;
            model = Mat4.translate(model, tf.x + trState.dx, -(tf.y + trState.dy), baseFlat2D ? 0 : (tf.z || 0));
            model = Mat4.rotateZ(model, (-(tf.rotation + (trState.rotDelta || 0)) * Math.PI) / 180);
            if (!baseFlat2D) {
              model = Mat4.rotateX(model, ((tf.rotX || 0) * Math.PI) / 180);
              model = Mat4.rotateY(model, ((tf.rotY || 0) * Math.PI) / 180);
            }
            model = Mat4.scale(model, tf.scaleX * trState.scaleMul * flipSX, tf.scaleY * trState.scaleMul * flipSY, 1);
            model = Mat4.translate(model, -tf.anchorX, tf.anchorY, 0);
            model = Mat4.scale(model, texDims[i].texW, texDims[i].texH, 1);
            mvp = Mat4.multiply(projMat, Mat4.multiply(viewMat, model));
          }

          const tSecVideo = layer.type === 'video' ? this._computeVideoTargetTime(layer, f, fps, null, mediaItem) : 0;
          const timeMs = Math.max(0, Math.round(tSecVideo * 1000));
          const timeSec = (f - layer.startFrame) / fps;
          const adjScale = isAdjustment ? this.getAdjustmentIntensityScale(layer, f) : 1;
          const brightness = ((Number(fx.brightness) || 0) * adjScale) + (trState.brightDelta || 0);
          const blur = ((Number(fx.blur) || 0) * adjScale) + (trState.blurDelta || 0);
          const contrast = 1 + ((fx.contrast ?? 1) - 1) * adjScale;
          const saturation = 1 + ((fx.saturation ?? 1) - 1) * adjScale;
          const wipeType = trState.wipeType || 0;
          const wipeProgress = trState.wipeProgress ?? 1;

          const layerMb = layer.motionBlur || {};
          const kfMb = (layer.keyframes?.motionBlur?.length || 0) > 0
            ? KeyframeEngine.getValueAtFrame(layer, 'motionBlur', f, 0)
            : 0;
          const mbEnabled = Boolean(layerMb.enabled) || kfMb > 0.5 || Boolean(project.settings?.motionBlur);
          const mbStrength = (!isAdjustment && this.previewQuality !== 'low' && mbEnabled)
            ? (kfMb > 0.5
                ? Math.max(0.1, Math.min(1.5, kfMb / 100))
                : Math.max(0.1, Math.min(1.5, Number(layerMb.strength) || 0.7)))
            : 0;

          const dst = frameBase + i * STRIDE;
          for (let m = 0; m < 16; m++) {
            buf[dst + m] = mvp[m];
          }
          buf[dst + 16] = alpha;
          buf[dst + 17] = timeMs;
          buf[dst + 18] = timeSec;
          buf[dst + 19] = brightness;
          buf[dst + 20] = blur;
          buf[dst + 21] = wipeType;
          buf[dst + 22] = wipeProgress;
          buf[dst + 23] = contrast;
          buf[dst + 24] = saturation;
          buf[dst + 25] = mbStrength;
        }
        bakedFrames++;
      }
    } finally {
      this._currentFrameUseProxy = prevFrameProxyFlag;
    }

    if (bakedFrames < 4) return null;
    const endFrame = f0 + bakedFrames - 1;
    const slice = bakedFrames === maxFrames ? buf : buf.subarray(0, bakedFrames * layerCount * STRIDE);
    const packedBase64 = this._float32ToBase64(slice);
    if (!packedBase64) return null;

    const headerObj = {
      startFrame: f0,
      endFrame,
      fps,
      camMotionBlur: Boolean(baseCamMotionBlur),
      previewQuality: this.previewQuality || 'good',
      bgBlurLayerIndex,
      layers: activeLayers.map((l) => ({
        id: l.id,
        type: l.type,
        mediaId: l.mediaId || ''
      }))
    };

    this._nativeBakedChunkMeta = {
      projectRef: project,
      startFrame: f0,
      endFrame,
      fps,
      width: project.width,
      height: project.height,
      bgMode,
      isFlat2DPreview: baseFlat2D
    };

    return {
      startFrame: f0,
      endFrame,
      frameCount: bakedFrames,
      layerIds: baseLayerIds,
      headerJson: JSON.stringify(headerObj),
      packedBase64
    };
  }

  setChromaPickerOverlay(state) {
    this.chromaPickerOverlay = state;
  }

  setTrackerOverlay(state) {
    this.trackerOverlay = state;
  }

  _now3DBadgeMs() {
    if (this._badge3DNowMs !== null && Number.isFinite(this._badge3DNowMs)) {
      return this._badge3DNowMs;
    }
    return (typeof performance !== 'undefined' && typeof performance.now === 'function')
      ? performance.now()
      : Date.now();
  }

  _clear3DBadgeTimers() {
    if (this._badge3DFadeTimeout) {
      clearTimeout(this._badge3DFadeTimeout);
      this._badge3DFadeTimeout = 0;
    }
    if (this._badge3DFadeRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._badge3DFadeRaf);
    }
    this._badge3DFadeRaf = 0;
  }

  get3DBadgeAlpha(nowMs = null) {
    if (!this.viewport3D?.enabled || this.isPlaybackActive) return 0;
    return (this._originBadgeVisible || this._renderCamBadgeVisible) ? 1 : 0;
  }

  _schedule3DBadgeFadeTick() {
    this._clear3DBadgeTimers();
  }

  toggle3DOriginBadge(force = null) {
    if (!this.viewport3D?.enabled) {
      this._originBadgeVisible = false;
      return false;
    }
    this._originBadgeVisible = (force === null) ? !this._originBadgeVisible : Boolean(force);
    return this._originBadgeVisible;
  }

  toggle3DRenderCamBadge(force = null) {
    if (!this.viewport3D?.enabled) {
      this._renderCamBadgeVisible = false;
      return false;
    }
    this._renderCamBadgeVisible = (force === null) ? !this._renderCamBadgeVisible : Boolean(force);
    return this._renderCamBadgeVisible;
  }

  hide3DOriginAndCamBadges() {
    const wasVisible = this._originBadgeVisible || this._renderCamBadgeVisible;
    this._originBadgeVisible = false;
    this._renderCamBadgeVisible = false;
    this._badge3DRevealAtMs = 0;
    this._badge3DActiveHold = false;
    this._clear3DBadgeTimers();
    return wasVisible;
  }

  reveal3DOriginAndCamBadges(hold = null) {
    // Labels appear only when directly clicked; zooming/panning/opening never auto-reveals them.
    if (!this.viewport3D?.enabled) {
      this.hide3DOriginAndCamBadges();
    }
  }

  setViewport3DState(state) {
    const prevEnabled = Boolean(this.viewport3D?.enabled);
    const prevViewMode = this.viewport3D?.viewMode || 'camera';
    this.viewport3D = state || { enabled: false, tool: 'move', viewMode: 'camera', axisLock: 'free', sceneCam: null };
    const nextEnabled = Boolean(this.viewport3D?.enabled);
    const nextViewMode = this.viewport3D?.viewMode || 'camera';
    if (!nextEnabled || !prevEnabled || prevViewMode !== nextViewMode) {
      this.hide3DOriginAndCamBadges();
    }
  }

  setActiveTriadMode(mode = null) {
    this._activeTriadMode = mode || null;
  }

  setPreviewSnapGuides(guides = null) {
    if (guides && (guides.snapX || guides.snapY)) {
      this.previewSnapGuides = { snapX: Boolean(guides.snapX), snapY: Boolean(guides.snapY) };
    } else {
      this.previewSnapGuides = null;
    }
  }

  setPending3DPose(layerPose = null, camPose = null) {
    this.pending3DLayerPose = layerPose;
    this.pending3DCamPose = camPose;
  }

  resolveRenderCameraPose(project, frame, allowPending = false) {
    const cam = KeyframeEngine.getCameraAtFrame(project.camera, frame);
    if (allowPending && this.pending3DCamPose && this.pending3DCamPose.props) {
      const manual3D = Boolean(this.viewport3D?.enabled && !this.viewport3D?.autoRecord);
      const sameFrame = Math.round(frame) === Math.round(this.pending3DCamPose.frame);
      const camKfs = project.camera?.keyframes || {};
      const merged = { ...cam };
      let applied = false;
      for (const [prop, val] of Object.entries(this.pending3DCamPose.props)) {
        const kfLen = Array.isArray(camKfs[prop]) ? camKfs[prop].length : 0;
        if (manual3D || sameFrame || kfLen < 2) {
          merged[prop] = val;
          applied = true;
        }
      }
      if (applied) {
        return { enabled: true, ...merged };
      }
    }
    return { enabled: Boolean(project.camera?.enabled), ...cam };
  }

  resolveEffectiveCamera(project, frame, flat2D = false, allowPending = false) {
    const camEnabled = !flat2D && (Boolean(project.camera?.enabled) || (allowPending && Boolean(this.viewport3D?.enabled)));
    if (!camEnabled) {
      return { enabled: false, x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0, zoom: 1 };
    }
    const safeZoom = (z) => {
      const n = Number(z);
      return Number.isFinite(n) && n > 0 ? Math.max(MIN_UNBOUNDED_ZOOM, n) : 1;
    };
    if (allowPending && this.viewport3D?.enabled && this.viewport3D?.viewMode === 'scene' && this.viewport3D?.sceneCam) {
      const sc = this.viewport3D.sceneCam;
      return {
        enabled: true,
        x: Number(sc.x) || 0,
        y: Number(sc.y) || 0,
        z: Number(sc.z) || 0,
        rotX: Number(sc.rotX) || 0,
        rotY: Number(sc.rotY) || 0,
        rotZ: Number(sc.rotZ) || 0,
        zoom: safeZoom(sc.zoom)
      };
    }
    const pose = this.resolveRenderCameraPose(project, frame, allowPending);
    return { ...pose, zoom: safeZoom(pose.zoom), enabled: true };
  }

  resolveEffectiveTransform(layer, frame, allowPending = false) {
    const isCharPresetActive = Boolean(
      GsapMotionEngine.isUnitTextAnimation(layer) &&
      KeyframeEngine.hasAnyPresetKeyframes(layer)
    );
    const tf = KeyframeEngine.getTransformAtFrame(
      layer,
      frame,
      isCharPresetActive ? { excludePresetTags: ['in', 'out', 'combo'] } : null
    );
    const merged = (
      allowPending &&
      this.viewport3D?.enabled &&
      this.pending3DLayerPose &&
      this.pending3DLayerPose.layerId === layer.id &&
      Math.round(frame) === Math.round(this.pending3DLayerPose.frame)
    ) ? { ...tf, ...this.pending3DLayerPose.props } : tf;
    const finiteOr = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);
    return {
      x: finiteOr(merged.x, 0),
      y: finiteOr(merged.y, 0),
      z: finiteOr(merged.z, 0),
      scaleX: finiteOr(merged.scaleX, 1),
      scaleY: finiteOr(merged.scaleY, 1),
      scaleZ: finiteOr(merged.scaleZ, 1),
      extrudeDepth: Math.max(0, finiteOr(merged.extrudeDepth, 0)),
      rotation: finiteOr(merged.rotation, 0),
      rotX: finiteOr(merged.rotX, 0),
      rotY: finiteOr(merged.rotY, 0),
      opacity: Math.max(0, Math.min(1, finiteOr(merged.opacity, 1))),
      anchorX: finiteOr(merged.anchorX, 0),
      anchorY: finiteOr(merged.anchorY, 0)
    };
  }

  getAdjustmentIntensityScale(layer, frame) {
    if (!layer || layer.type !== 'adjustment' || !(layer.keyframes?.intensity?.length > 0)) {
      return 1;
    }
    const base = Math.max(0.05, Number(KeyframeEngine.getDefaultPropValue(layer, 'intensity')) || 1);
    const val = Math.max(0, Number(KeyframeEngine.getValueAtFrame(layer, 'intensity', frame, base)) || 0);
    return val / base;
  }

  purgeMediaCache(mediaId) {
    if (!mediaId) return;
    this.imageCache.delete(mediaId);
    this.previewImageCache.delete(mediaId);
    this.gifCache.delete(mediaId);
    this.videoLastFrameCache.delete(mediaId);
    this.videoThumbFallbackCache.delete(mediaId);
    const vid = this.videoCache.get(mediaId);
    if (vid) {
      try {
        vid._wantsPlay = false;
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
        vid.remove();
      } catch {}
      this.videoCache.delete(mediaId);
    }
    if (this.glPreview?.textures?.has(mediaId)) {
      this.glPreview.gl.deleteTexture(this.glPreview.textures.get(mediaId));
      this.glPreview.textures.delete(mediaId);
    }
    this.glPreview?.textureMeta?.delete(mediaId);
  }

  _releaseVideoDecoder(mediaId, captureFallback = true) {
    const vid = this.videoCache.get(mediaId);
    if (!vid) return;
    if (captureFallback && vid.readyState >= 2 && vid.videoWidth > 0) {
      this.captureVideoFallbackFrame(mediaId, vid);
    }
    try {
      vid._wantsPlay = false;
      vid._wantsPlaySinceMs = 0;
      vid._playInFlight = false;
      vid._playInFlightSinceMs = 0;
      vid._pendingPlayTargetTime = null;
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
      vid.remove();
    } catch {}
    this.videoCache.delete(mediaId);
  }

  _touchVideoLru(mediaId) {
    if (!mediaId || !this.videoCache.has(mediaId)) return;
    const vid = this.videoCache.get(mediaId);
    this.videoCache.delete(mediaId);
    this.videoCache.set(mediaId, vid);
  }

  _enforceVideoDecoderBudget(project, frame, protectedIds = null) {
    const budget = Math.max(1, this.maxVideoDecoders || 3);
    if (this.videoCache.size <= budget) return;

    const keep = new Set(protectedIds || []);
    const fps = Math.max(1, project?.fps || 30);
    const lookahead = Math.round(fps * 2.0);
    if (project && Array.isArray(project.layers)) {
      for (const l of project.layers) {
        if (!l || l.type !== 'video' || !l.visible || !l.mediaId) continue;
        if (frame >= l.startFrame - 2 && frame <= l.endFrame + lookahead) {
          keep.add(l.mediaId);
        }
      }
    }

    for (const mid of [...this.videoCache.keys()]) {
      if (this.videoCache.size <= budget) break;
      if (keep.has(mid)) continue;
      this._releaseVideoDecoder(mid, true);
    }
  }

  _releaseCanvas(c) {
    if (!c || typeof c !== 'object') return;
    try {
      c.width = 0;
      c.height = 0;
    } catch {}
  }

  _clearCanvasMap(map, getter) {
    if (!map) return;
    for (const v of map.values()) {
      this._releaseCanvas(getter ? getter(v) : v);
    }
    map.clear();
  }

  _releaseCharGlyphEntry(entry) {
    if (!entry?.spriteMap) return;
    for (const sp of entry.spriteMap.values()) {
      this._releaseCanvas(sp?.canvas);
    }
    entry.spriteMap.clear();
  }

  _releaseAutoBgEntry(entry) {
    if (!entry) return;
    this._releaseCanvas(entry.outCanvas);
    this._releaseCanvas(entry.maskCanvas);
    this._releaseCanvas(entry.scratchCanvas);
  }

  _clearCharTextCaches() {
    if (this._charGlyphCache) {
      for (const e of this._charGlyphCache.values()) this._releaseCharGlyphEntry(e);
      this._charGlyphCache.clear();
    }
    if (this._charAtlasCache) {
      for (const e of this._charAtlasCache.values()) this._releaseCanvas(e?.atlasCanvas);
      this._charAtlasCache.clear();
    }
    this._charMeasureCache?.clear();
  }

  pruneUnusedCaches(project) {
    if (!project || !Array.isArray(project.layers)) return;
    const activeMediaIds = new Set();
    const activeLayerIds = new Set();
    for (const l of project.layers) {
      activeLayerIds.add(l.id);
      if (l.mediaId) activeMediaIds.add(l.mediaId);
    }
    for (const lid of [...this.rasterCache.keys()]) {
      if (!activeLayerIds.has(lid)) {
        const oldRaster = this.rasterCache.get(lid);
        this._releaseCanvas(oldRaster?.canvas);
        this.rasterCache.delete(lid);
        const oldBg = this.autoBgCache.get(lid);
        if (oldBg) {
          this._releaseAutoBgEntry(oldBg);
          this.autoBgCache.delete(lid);
        }
        if (this.glPreview?.textures?.has(lid)) {
          this.glPreview.gl.deleteTexture(this.glPreview.textures.get(lid));
          this.glPreview.textures.delete(lid);
        }
        if (this.glPreview?.textures?.has(`${lid}__autobg`)) {
          this.glPreview.gl.deleteTexture(this.glPreview.textures.get(`${lid}__autobg`));
          this.glPreview.textures.delete(`${lid}__autobg`);
        }
        this.glPreview?.textureMeta?.delete(lid);
        this.glPreview?.textureMeta?.delete(`${lid}__autobg`);
        this.glPreview?.texSizes?.delete(lid);
        this.glPreview?.texSizes?.delete(`${lid}__autobg`);
      }
    }
    for (const lid of [...this.autoBgCache.keys()]) {
      if (!activeLayerIds.has(lid)) {
        this._releaseAutoBgEntry(this.autoBgCache.get(lid));
        this.autoBgCache.delete(lid);
      }
    }
    if (this._charGlyphCache) {
      for (const lid of [...this._charGlyphCache.keys()]) {
        if (!activeLayerIds.has(lid)) {
          this._releaseCharGlyphEntry(this._charGlyphCache.get(lid));
          this._charGlyphCache.delete(lid);
        }
      }
    }
    if (this._charAtlasCache) {
      for (const lid of [...this._charAtlasCache.keys()]) {
        if (!activeLayerIds.has(lid)) {
          this._releaseCanvas(this._charAtlasCache.get(lid)?.atlasCanvas);
          this._charAtlasCache.delete(lid);
        }
      }
    }
    if (this._charMeasureCache) {
      for (const lid of [...this._charMeasureCache.keys()]) {
        if (!activeLayerIds.has(lid)) {
          this._charMeasureCache.delete(lid);
        }
      }
    }
    if (this._lastNativeUploadMs) {
      for (const texKey of [...this._lastNativeUploadMs.keys()]) {
        const sep = texKey.indexOf('__');
        const baseId = sep > 0 ? texKey.slice(0, sep) : texKey;
        if (!activeLayerIds.has(baseId) && !activeMediaIds.has(baseId)) {
          this._lastNativeUploadMs.delete(texKey);
        }
      }
    }
    for (const mid of [...this.videoCache.keys()]) {
      if (!activeMediaIds.has(mid)) {
        this.purgeMediaCache(mid);
      }
    }
    for (const mid of [...this.imageCache.keys()]) {
      if (!activeMediaIds.has(mid)) {
        this.imageCache.delete(mid);
      }
    }
    for (const mid of [...this.previewImageCache.keys()]) {
      if (!activeMediaIds.has(mid)) {
        this._releaseCanvas(this.previewImageCache.get(mid)?.canvas);
        this.previewImageCache.delete(mid);
      }
    }
    for (const mid of [...this.videoLastFrameCache.keys()]) {
      if (!activeMediaIds.has(mid)) {
        this._releaseCanvas(this.videoLastFrameCache.get(mid)?.canvas);
        this.videoLastFrameCache.delete(mid);
      }
    }
    for (const mid of [...this.videoThumbFallbackCache.keys()]) {
      if (!activeMediaIds.has(mid)) this.videoThumbFallbackCache.delete(mid);
    }
    for (const mid of [...this.gifCache.keys()]) {
      if (!activeMediaIds.has(mid)) this.gifCache.delete(mid);
    }
    if (this.glPreview?.textures) {
      for (const texKey of [...this.glPreview.textures.keys()]) {
        if (texKey === '__bg_grad') continue;
        const baseLayerId = texKey.endsWith('__autobg')
          ? texKey.slice(0, -8)
          : (texKey.endsWith('__env') ? texKey.slice(0, -5) : null);
        const isAlive = baseLayerId
          ? activeLayerIds.has(baseLayerId)
          : (activeMediaIds.has(texKey) || activeLayerIds.has(texKey));
        if (!isAlive) {
          this.glPreview.gl.deleteTexture(this.glPreview.textures.get(texKey));
          this.glPreview.textures.delete(texKey);
          this.glPreview.textureMeta?.delete(texKey);
          this.glPreview.texSizes?.delete(texKey);
        }
      }
    }
  }

  handleMemoryPressure(level = 40, project = null, frame = 0) {
    if (project) {
      this.pruneUnusedCaches(project);
    }
    if (level >= 80) {
      this._clearCanvasMap(this.videoLastFrameCache, (v) => v?.canvas);
      this._clearCanvasMap(this.rasterCache, (v) => v?.canvas);
      this._clearCanvasMap(this.previewImageCache, (v) => v?.canvas);
      this._clearCharTextCaches();
      this._clearCanvasMap(this._envSpriteCache);
      this._lastNativeUploadMs?.clear();
      this.maxVideoDecoders = 1;
    } else if (level >= 60) {
      this._clearCanvasMap(this.rasterCache, (v) => v?.canvas);
      this._clearCanvasMap(this.previewImageCache, (v) => v?.canvas);
      this._clearCharTextCaches();
      this._clearCanvasMap(this._envSpriteCache);
      this.maxVideoDecoders = 2;
    } else if (this.previewImageCache.size > 16) {
      const drop = this.previewImageCache.size - 16;
      let i = 0;
      for (const k of [...this.previewImageCache.keys()]) {
        if (i++ >= drop) break;
        this._releaseCanvas(this.previewImageCache.get(k)?.canvas);
        this.previewImageCache.delete(k);
      }
    }
    this._enforceVideoDecoderBudget(project, frame);
  }

  createWebGLCompositor(canvas, antialias = true) {
    const attrs = {
      alpha: !antialias,
      depth: true,
      preserveDrawingBuffer: Boolean(antialias),
      antialias: Boolean(antialias),
      desynchronized: !antialias,
      powerPreference: 'high-performance'
    };
    let gl = null;
    try {
      gl = canvas.getContext('webgl', attrs) || canvas.getContext('webgl');
    } catch {
      gl = null;
    }
    if (!gl) return null;
    if (typeof canvas.addEventListener === 'function' && !canvas._mfGlListenersAttached) {
      canvas._mfGlListenersAttached = true;
      canvas.addEventListener('webglcontextlost', (e) => {
        if (typeof e?.preventDefault === 'function') e.preventDefault();
        if (this.glPreview && this.glPreview.canvas === canvas) {
          this.glPreview.contextLost = true;
        }
      }, false);
      canvas.addEventListener('webglcontextrestored', () => {
        if (canvas === this.canvas) {
          this.glPreview = this.createWebGLCompositor(this.canvas, false);
        }
      }, false);
    }

    const vsSrc = `
      attribute vec3 aPos;
      attribute vec2 aUv;
      attribute vec3 aNormal;
      uniform mat4 uMvp;
      uniform vec4 uUvRect;
      uniform vec3 uLightLocal;
      uniform float u3DShade;
      uniform float uZOffset;
      varying vec2 vUv;
      varying float vLight;
      void main() {
        gl_Position = uMvp * vec4(aPos + vec3(0.0, 0.0, uZOffset), 1.0);
        vUv = aUv * uUvRect.zw + uUvRect.xy;
        if (u3DShade > 0.5) {
          vec3 n = length(aNormal) > 0.001 ? normalize(aNormal) : vec3(0.0, 0.0, 1.0);
          vec3 l = length(uLightLocal) > 0.001 ? normalize(uLightLocal) : vec3(0.35, 0.55, 0.75);
          float d = dot(n, l);
          float frontKey = max(0.0, d);
          float rim = max(0.0, -d) * 0.24;
          vLight = clamp(0.42 + 0.60 * frontKey + rim, 0.30, 1.12);
        } else {
          vLight = 1.0;
        }
      }
    `;
    const fsSrc = `
      precision mediump float;
      varying vec2 vUv;
      varying float vLight;
      uniform sampler2D uTex;
      uniform float uAlpha;
      uniform float uPremul;
      uniform float uDepthDiscard;
      uniform float uExtrudeMode;
      uniform vec4 uSideColor;
      uniform float uSliceShade;
      uniform float uBright;
      uniform float uContrast;
      uniform float uSat;
      uniform float uTemp;
      uniform float uTint;
      uniform float uExposure;
      uniform float uHighlights;
      uniform float uShadows;
      uniform float uFade;
      uniform float uSharpen;
      uniform float uBlur;
      uniform float uVignette;
      uniform float uGrain;
      uniform vec2 uTexel;
      uniform float uChromaOn;
      uniform vec3 uChromaKey;
      uniform float uChromaSim;
      uniform float uChromaInt;
      uniform float uChromaSmooth;
      uniform float uChromaSpill;
      uniform float uOutlineW;
      uniform vec3 uOutlineCol;
      uniform float uMaskType;
      uniform vec4 uMaskRect;
      uniform float uMaskRot;
      uniform float uMaskFeather;
      uniform float uMaskInvert;
      uniform vec4 uCropRect;
      uniform vec4 uStab;
      uniform vec2 uStabWarp;
      uniform vec3 uVfx;
      uniform vec2 uWipe;
      uniform vec3 uHsl[8];
      uniform vec4 uColorTint;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec3 rgb2hsl(vec3 c) {
        float cmax = max(c.r, max(c.g, c.b));
        float cmin = min(c.r, min(c.g, c.b));
        float delta = cmax - cmin;
        float l = 0.5 * (cmax + cmin);
        float s = 0.0;
        if (delta > 0.0001) {
          s = delta / (1.0 - abs(2.0 * l - 1.0) + 0.0001);
        }
        float h = 0.0;
        if (delta > 0.0001) {
          if (cmax == c.r) h = mod((c.g - c.b) / delta, 6.0);
          else if (cmax == c.g) h = (c.b - c.r) / delta + 2.0;
          else h = (c.r - c.g) / delta + 4.0;
          h /= 6.0;
          if (h < 0.0) h += 1.0;
        }
        return vec3(h, clamp(s, 0.0, 1.0), clamp(l, 0.0, 1.0));
      }

      float hue2rgb(float p, float q, float t) {
        if (t < 0.0) t += 1.0;
        if (t > 1.0) t -= 1.0;
        if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
        if (t < 0.5) return q;
        if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
        return p;
      }

      vec3 hsl2rgb(vec3 hsl) {
        if (hsl.y <= 0.0001) return vec3(hsl.z);
        float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
        float p = 2.0 * hsl.z - q;
        return vec3(
          hue2rgb(p, q, hsl.x + 1.0 / 3.0),
          hue2rgb(p, q, hsl.x),
          hue2rgb(p, q, hsl.x - 1.0 / 3.0)
        );
      }

      float hueDist(float h, float center) {
        float d = abs(h - center);
        return min(d, 1.0 - d);
      }

      float evalChromaAlpha(vec4 col) {
        if (uChromaOn < 0.5) return col.a;
        float y = 0.299 * col.r + 0.587 * col.g + 0.114 * col.b;
        float cb = -0.168736 * col.r - 0.331264 * col.g + 0.5 * col.b;
        float cr = 0.5 * col.r - 0.418688 * col.g - 0.081312 * col.b;
        float ky = 0.299 * uChromaKey.r + 0.587 * uChromaKey.g + 0.114 * uChromaKey.b;
        float kcb = -0.168736 * uChromaKey.r - 0.331264 * uChromaKey.g + 0.5 * uChromaKey.b;
        float kcr = 0.5 * uChromaKey.r - 0.418688 * uChromaKey.g - 0.081312 * uChromaKey.b;
        float dist = length(vec2(cb - kcb, cr - kcr)) + 0.15 * abs(y - ky);
        float rawMatte = smoothstep(uChromaSim, uChromaSim + max(0.005, uChromaSmooth), dist);
        return col.a * mix(1.0, rawMatte, clamp(uChromaInt, 0.0, 1.0));
      }

      void main() {
        vec2 uv = vUv;
        if (uStab.w > 1.0005 || abs(uStab.x) > 0.0001 || abs(uStab.y) > 0.0001 || abs(uStab.z) > 0.0001 || abs(uStabWarp.x) > 0.0001) {
          float stabAsp = uTexel.y / max(1e-6, uTexel.x);
          float cs = cos(uStab.z);
          float sn = sin(uStab.z);
          vec2 p = (uv - 0.5) / max(1.0, uStab.w);
          p.x -= p.y * uStabWarp.x;
          p.x *= stabAsp;
          vec2 rp = vec2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs);
          rp.x /= max(0.1, stabAsp);
          uv = clamp(rp - uStab.xy + 0.5, 0.0, 1.0);
        }
        float vfxType = uVfx.x;
        float vfxInt = uVfx.y;
        float vfxTime = uVfx.z;

        // Shake Cam UV jitter (4)
        if (vfxType > 3.5 && vfxType < 4.5 && vfxInt > 0.01) {
          float zoomComp = 1.0 - 0.06 * vfxInt;
          vec2 shakeOff = vec2(
            sin(vfxTime * 29.0) * 0.022,
            cos(vfxTime * 37.0) * 0.022
          ) * vfxInt;
          uv = (uv - 0.5) * zoomComp + 0.5 + shakeOff;
        }

        // Glitch horizontal block shift (1)
        if (vfxType > 0.5 && vfxType < 1.5 && vfxInt > 0.01) {
          float band = floor(uv.y * 20.0);
          float trigger = step(0.68, hash12(vec2(band, floor(vfxTime * 14.0))));
          float shift = (hash12(vec2(band + 7.0, floor(vfxTime * 18.0))) - 0.5) * 0.14 * vfxInt * trigger;
          uv.x = clamp(uv.x + shift, 0.0, 1.0);
        }

        // VHS horizontal tape wobble (3)
        if (vfxType > 2.5 && vfxType < 3.5 && vfxInt > 0.01) {
          float wob = sin(uv.y * 18.0 + vfxTime * 9.0) * 0.008 * vfxInt;
          uv.x = clamp(uv.x + wob, 0.0, 1.0);
        }

        // Pixelate / Mosaic (9)
        if (vfxType > 8.5 && vfxType < 9.5 && vfxInt > 0.01) {
          float cells = mix(140.0, 18.0, vfxInt);
          uv = (floor(uv * cells) + 0.5) / cells;
        }

        // 2x2 Mirror Grid Clone (10)
        if (vfxType > 9.5 && vfxType < 10.5 && vfxInt > 0.01) {
          vec2 scaled = uv * 2.0;
          vec2 tile = floor(scaled);
          vec2 fuv = fract(scaled);
          if (mod(tile.x, 2.0) > 0.5) fuv.x = 1.0 - fuv.x;
          if (mod(tile.y, 2.0) > 0.5) fuv.y = 1.0 - fuv.y;
          uv = mix(uv, fuv, clamp(vfxInt * 1.4, 0.0, 1.0));
        }

        // Fisheye 180 (12)
        if (vfxType > 11.5 && vfxType < 12.5 && vfxInt > 0.01) {
          vec2 d = uv - 0.5;
          float r = length(d);
          float bind = 0.707;
          float power = mix(0.0, 1.6, vfxInt);
          if (r > 0.001) {
            uv = 0.5 + normalize(d) * tan(r * power) * bind / max(0.01, tan(bind * power));
          }
        }

        // CRT Barrel Curve (14)
        if (vfxType > 13.5 && vfxType < 14.5 && vfxInt > 0.01) {
          vec2 dc = uv - 0.5;
          float d2 = dot(dc, dc);
          uv = uv + dc * (d2 * 0.35 * vfxInt);
        }

        vec4 c = texture2D(uTex, clamp(uv, 0.0, 1.0));

        // Zoom Blur (13)
        if (vfxType > 12.5 && vfxType < 13.5 && vfxInt > 0.01) {
          vec2 dir = (0.5 - uv) * 0.035 * vfxInt;
          vec4 zb = c * 0.28;
          zb += texture2D(uTex, clamp(uv + dir * 0.5, 0.0, 1.0)) * 0.22;
          zb += texture2D(uTex, clamp(uv + dir * 1.0, 0.0, 1.0)) * 0.20;
          zb += texture2D(uTex, clamp(uv + dir * 1.6, 0.0, 1.0)) * 0.16;
          zb += texture2D(uTex, clamp(uv + dir * 2.2, 0.0, 1.0)) * 0.14;
          c = zb;
        }

        // RGB Split / Glitch Chromatic Shift (1, 2)
        if ((vfxType > 0.5 && vfxType < 2.5) && vfxInt > 0.01) {
          float rgbOff = (vfxType < 1.5 ? 0.014 : 0.022) * vfxInt;
          float rCh = texture2D(uTex, clamp(uv + vec2(rgbOff, 0.0), 0.0, 1.0)).r;
          float bCh = texture2D(uTex, clamp(uv - vec2(rgbOff, 0.0), 0.0, 1.0)).b;
          c.r = rCh;
          c.b = bCh;
        }

        if (uBlur > 0.01) {
          vec2 off = uTexel * uBlur;
          vec4 acc = c * 0.25;
          acc += texture2D(uTex, clamp(uv + vec2(off.x, 0.0), 0.0, 1.0)) * 0.125;
          acc += texture2D(uTex, clamp(uv - vec2(off.x, 0.0), 0.0, 1.0)) * 0.125;
          acc += texture2D(uTex, clamp(uv + vec2(0.0, off.y), 0.0, 1.0)) * 0.125;
          acc += texture2D(uTex, clamp(uv - vec2(0.0, off.y), 0.0, 1.0)) * 0.125;
          acc += texture2D(uTex, clamp(uv + vec2(off.x, off.y), 0.0, 1.0)) * 0.0625;
          acc += texture2D(uTex, clamp(uv + vec2(-off.x, off.y), 0.0, 1.0)) * 0.0625;
          acc += texture2D(uTex, clamp(uv + vec2(off.x, -off.y), 0.0, 1.0)) * 0.0625;
          acc += texture2D(uTex, clamp(uv + vec2(-off.x, -off.y), 0.0, 1.0)) * 0.0625;
          c = acc;
        }

        // Sharpen
        if (uSharpen > 0.01) {
          vec3 n0 = texture2D(uTex, clamp(uv + vec2(uTexel.x, 0.0), 0.0, 1.0)).rgb;
          vec3 n1 = texture2D(uTex, clamp(uv - vec2(uTexel.x, 0.0), 0.0, 1.0)).rgb;
          vec3 n2 = texture2D(uTex, clamp(uv + vec2(0.0, uTexel.y), 0.0, 1.0)).rgb;
          vec3 n3 = texture2D(uTex, clamp(uv - vec2(0.0, uTexel.y), 0.0, 1.0)).rgb;
          vec3 sharpRgb = c.rgb * (1.0 + 2.4 * uSharpen) - (n0 + n1 + n2 + n3) * (0.6 * uSharpen);
          c.rgb = clamp(sharpRgb, 0.0, 1.0);
        }

        // Dream Glow bloom (8)
        if (vfxType > 7.5 && vfxType < 8.5 && vfxInt > 0.01) {
          vec2 boff = uTexel * (4.0 + 6.0 * vfxInt);
          vec3 bloom = (
            texture2D(uTex, clamp(uv + vec2(boff.x, 0.0), 0.0, 1.0)).rgb +
            texture2D(uTex, clamp(uv - vec2(boff.x, 0.0), 0.0, 1.0)).rgb +
            texture2D(uTex, clamp(uv + vec2(0.0, boff.y), 0.0, 1.0)).rgb +
            texture2D(uTex, clamp(uv - vec2(0.0, boff.y), 0.0, 1.0)).rgb
          ) * 0.25;
          c.rgb = mix(c.rgb, max(c.rgb, bloom * 1.18), 0.55 * vfxInt);
        }

        // Neon Edge Glow (11)
        if (vfxType > 10.5 && vfxType < 11.5 && vfxInt > 0.01) {
          vec2 eo = uTexel * 2.0;
          float lL = dot(texture2D(uTex, clamp(uv - vec2(eo.x, 0.0), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
          float lR = dot(texture2D(uTex, clamp(uv + vec2(eo.x, 0.0), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
          float lU = dot(texture2D(uTex, clamp(uv - vec2(0.0, eo.y), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
          float lD = dot(texture2D(uTex, clamp(uv + vec2(0.0, eo.y), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
          float edge = clamp(length(vec2(lR - lL, lD - lU)) * 3.8, 0.0, 1.0);
          vec3 neon = mix(vec3(0.0, 0.9, 1.0), vec3(1.0, 0.25, 0.55), sin(vfxTime * 3.0 + uv.x * 4.0) * 0.5 + 0.5) * edge;
          c.rgb = mix(c.rgb, max(c.rgb * 0.35, neon), vfxInt);
        }

        if (uChromaOn > 0.5) {
          float centerM = evalChromaAlpha(c);
          if (uChromaSmooth > 0.04 && uChromaInt > 0.01) {
            vec2 eOff = uTexel * (0.75 + uChromaSmooth * 4.5);
            float nb = (
              evalChromaAlpha(texture2D(uTex, clamp(uv + vec2(eOff.x, 0.0), 0.0, 1.0))) +
              evalChromaAlpha(texture2D(uTex, clamp(uv - vec2(eOff.x, 0.0), 0.0, 1.0))) +
              evalChromaAlpha(texture2D(uTex, clamp(uv + vec2(0.0, eOff.y), 0.0, 1.0))) +
              evalChromaAlpha(texture2D(uTex, clamp(uv - vec2(0.0, eOff.y), 0.0, 1.0)))
            ) * 0.25;
            float edgeBand = 1.0 - abs(centerM * 2.0 - 1.0);
            float edgeWeight = clamp(edgeBand * (0.45 + smoothstep(0.04, 0.45, uChromaSmooth) * 0.55), 0.0, 0.85);
            centerM = mix(centerM, min(centerM, nb * 0.65 + centerM * 0.35), edgeWeight);
          }
          c.a = centerM;
          if (uChromaSpill > 0.005 && uChromaInt > 0.01) {
            float cy = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
            float ccb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
            float ccr = 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
            float kcb = -0.168736 * uChromaKey.r - 0.331264 * uChromaKey.g + 0.5 * uChromaKey.b;
            float kcr = 0.5 * uChromaKey.r - 0.418688 * uChromaKey.g - 0.081312 * uChromaKey.b;
            float kMagSq = kcb * kcb + kcr * kcr;
            if (kMagSq > 0.0002) {
              float proj = (ccb * kcb + ccr * kcr) / kMagSq;
              if (proj > 0.0) {
                float spillAmt = clamp(uChromaSpill * clamp(1.20 - c.a, 0.22, 1.0) * clamp(uChromaInt, 0.35, 1.0), 0.0, 1.15);
                float ncb = ccb - kcb * proj * spillAmt;
                float ncr = ccr - kcr * proj * spillAmt;
                c.r = clamp(cy + 1.402 * ncr, 0.0, 1.0);
                c.g = clamp(cy - 0.344136 * ncb - 0.714136 * ncr, 0.0, 1.0);
                c.b = clamp(cy + 1.772 * ncb, 0.0, 1.0);
              }
            }
          }
        }

        // Subject / Cutout Outline Stroke
        if (uOutlineW > 0.005) {
          vec2 oo = uTexel * (uOutlineW * 12.0);
          float maxA = 0.0;
          maxA = max(maxA, evalChromaAlpha(texture2D(uTex, clamp(uv + vec2(oo.x, 0.0), 0.0, 1.0))));
          maxA = max(maxA, evalChromaAlpha(texture2D(uTex, clamp(uv - vec2(oo.x, 0.0), 0.0, 1.0))));
          maxA = max(maxA, evalChromaAlpha(texture2D(uTex, clamp(uv + vec2(0.0, oo.y), 0.0, 1.0))));
          maxA = max(maxA, evalChromaAlpha(texture2D(uTex, clamp(uv - vec2(0.0, oo.y), 0.0, 1.0))));
          maxA = max(maxA, evalChromaAlpha(texture2D(uTex, clamp(uv + vec2(oo.x, oo.y) * 0.7, 0.0, 1.0))));
          maxA = max(maxA, evalChromaAlpha(texture2D(uTex, clamp(uv + vec2(-oo.x, oo.y) * 0.7, 0.0, 1.0))));
          maxA = max(maxA, evalChromaAlpha(texture2D(uTex, clamp(uv + vec2(oo.x, -oo.y) * 0.7, 0.0, 1.0))));
          maxA = max(maxA, evalChromaAlpha(texture2D(uTex, clamp(uv + vec2(-oo.x, -oo.y) * 0.7, 0.0, 1.0))));
          float ring = smoothstep(0.15, 0.75, maxA) * (1.0 - smoothstep(0.2, 0.75, c.a));
          c.rgb = mix(c.rgb, uOutlineCol, ring);
          c.a = max(c.a, ring * maxA);
        }

        // Color Adjust
        c.rgb *= exp2(uExposure * 1.4);
        c.r += uTemp * 0.14 + uTint * 0.06;
        c.g += uTemp * 0.02 - uTint * 0.10;
        c.b -= uTemp * 0.14 - uTint * 0.06;
        c.rgb += uBright * 0.45;
        float lumAdj = dot(c.rgb, vec3(0.299, 0.587, 0.114));
        float shadowW = pow(max(0.0001, clamp(1.0 - lumAdj, 0.0, 1.0)), 1.6);
        float highW = pow(max(0.0001, clamp(lumAdj, 0.0, 1.0)), 1.6);
        c.rgb += uShadows * 0.35 * shadowW + uHighlights * 0.35 * highW;
        c.rgb = (c.rgb - 0.5) * uContrast + 0.5;
        float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
        c.rgb = mix(vec3(lum), c.rgb, uSat);

        // 8-Channel Selective HSL (Red, Orange, Yellow, Green, Cyan, Blue, Purple, Magenta)
        vec3 hsl = rgb2hsl(clamp(c.rgb, 0.0, 1.0));
        if (hsl.y > 0.04) {
          float w0 = max(0.0, 1.0 - hueDist(hsl.x, 0.0) / 0.09);
          float w1 = max(0.0, 1.0 - hueDist(hsl.x, 0.083) / 0.08);
          float w2 = max(0.0, 1.0 - hueDist(hsl.x, 0.166) / 0.08);
          float w3 = max(0.0, 1.0 - hueDist(hsl.x, 0.333) / 0.12);
          float w4 = max(0.0, 1.0 - hueDist(hsl.x, 0.500) / 0.10);
          float w5 = max(0.0, 1.0 - hueDist(hsl.x, 0.666) / 0.11);
          float w6 = max(0.0, 1.0 - hueDist(hsl.x, 0.777) / 0.09);
          float w7 = max(0.0, 1.0 - hueDist(hsl.x, 0.900) / 0.09);
          vec3 adj = w0 * uHsl[0] + w1 * uHsl[1] + w2 * uHsl[2] + w3 * uHsl[3] + w4 * uHsl[4] + w5 * uHsl[5] + w6 * uHsl[6] + w7 * uHsl[7];
          if (abs(adj.x) + abs(adj.y) + abs(adj.z) > 0.001) {
            hsl.x = fract(hsl.x + adj.x * 0.18 + 1.0);
            hsl.y = clamp(hsl.y + adj.y * 0.85, 0.0, 1.0);
            hsl.z = clamp(hsl.z + adj.z * 0.35, 0.0, 1.0);
            c.rgb = hsl2rgb(hsl);
          }
        }

        if (uFade > 0.005) {
          c.rgb = mix(c.rgb, max(c.rgb, vec3(0.16)), uFade);
        }

        // Independent Film Grain
        if (uGrain > 0.005) {
          float gVal = (hash12(uv * 540.0 + fract(vfxTime * 19.0 + 0.37) * 77.0) - 0.5) * 0.28 * uGrain;
          c.rgb += vec3(gVal);
        }

        // VHS Retro tint + scanlines (3)
        if (vfxType > 2.5 && vfxType < 3.5 && vfxInt > 0.01) {
          float scan = 0.88 + 0.12 * sin(uv.y * 420.0);
          float gr = (hash12(uv * 320.0 + fract(vfxTime) * 53.0) - 0.5) * 0.14 * vfxInt;
          c.rgb = c.rgb * scan + vec3(gr);
          c.r += 0.04 * vfxInt;
        }
        // Flash Pulse (5)
        if (vfxType > 4.5 && vfxType < 5.5 && vfxInt > 0.01) {
          float pulseRaw = max(0.0, sin(vfxTime * 8.0));
          float pulse = pulseRaw * pulseRaw * pulseRaw * pulseRaw;
          c.rgb += vec3(pulse * 0.55 * vfxInt);
        }
        // Film Grain VFX (6)
        if (vfxType > 5.5 && vfxType < 6.5 && vfxInt > 0.01) {
          float gr = (hash12(uv * 512.0 + fract(vfxTime * 24.0) * 91.0) - 0.5) * 0.24 * vfxInt;
          c.rgb += vec3(gr);
        }
        // Night Vision (7)
        if (vfxType > 6.5 && vfxType < 7.5 && vfxInt > 0.01) {
          float nl = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          float scan = 0.84 + 0.16 * sin(uv.y * 360.0);
          vec3 nvg = vec3(nl * 0.25, nl * 1.35 + 0.08, nl * 0.35) * scan;
          c.rgb = mix(c.rgb, nvg, vfxInt);
        }
        // CRT Scanline Phosphor (14)
        if (vfxType > 13.5 && vfxType < 14.5 && vfxInt > 0.01) {
          float sc = 0.78 + 0.22 * sin(uv.y * 380.0);
          float ph = 0.90 + 0.10 * cos(uv.x * 460.0);
          c.rgb *= mix(1.0, sc * ph, vfxInt);
        }
        // Comic Halftone Dots (15)
        if (vfxType > 14.5 && vfxType < 15.5 && vfxInt > 0.01) {
          vec2 cell = fract(uv * 72.0) - 0.5;
          float htLum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          float dotMask = smoothstep(htLum * 0.55 + 0.06, htLum * 0.55 - 0.06, length(cell));
          c.rgb = mix(c.rgb, c.rgb * (0.55 + 0.75 * dotMask), vfxInt);
        }
        // Black Strobe Beat (16)
        if (vfxType > 15.5 && vfxType < 16.5 && vfxInt > 0.01) {
          float blk = step(0.45, sin(vfxTime * 18.0));
          c.rgb *= mix(1.0, 1.0 - blk * 0.88, vfxInt);
        }

        if (uVignette > 0.005) {
          float vd = distance(vUv, vec2(0.5)) * 1.414;
          float vig = smoothstep(0.35, 1.05, vd);
          c.rgb *= (1.0 - vig * uVignette * 0.85);
        }
        if (uColorTint.a > 0.005) {
          c.rgb = mix(c.rgb, clamp(c.rgb * uColorTint.rgb * 1.15 + uColorTint.rgb * 0.25, 0.0, 1.0), uColorTint.a);
        }
        c.rgb = clamp(c.rgb, 0.0, 1.0);

        // Crop bounds (left, top, right, bottom)
        if (vUv.x < uCropRect.x || vUv.x > (1.0 - uCropRect.z) || vUv.y < uCropRect.y || vUv.y > (1.0 - uCropRect.w)) {
          c.a = 0.0;
        }

        // 7 Mask Shapes + Mask Rotation
        if (uMaskType > 0.5) {
          vec2 centered = vUv - vec2(0.5 + uMaskRect.x, 0.5 + uMaskRect.y);
          float cs = cos(-uMaskRot);
          float sn = sin(-uMaskRot);
          vec2 rCent = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs);
          vec2 mp = rCent / max(vec2(0.02), uMaskRect.zw * 0.5);
          float sd = 0.0;
          if (uMaskType < 1.5) {
            // 1: Rectangle
            vec2 mq = abs(mp) - vec2(1.0);
            sd = max(mq.x, mq.y);
          } else if (uMaskType < 2.5) {
            // 2: Circle / Ellipse
            sd = length(mp) - 1.0;
          } else if (uMaskType < 3.5) {
            // 3: Split linear half-plane
            sd = mp.y;
          } else if (uMaskType < 4.5) {
            // 4: Filmstrip horizontal mirror band
            sd = abs(mp.y) - 1.0;
          } else if (uMaskType < 5.5) {
            // 5: Heart SDF
            vec2 hp = vec2(abs(mp.x), -mp.y) * 0.85 + vec2(0.0, 0.5);
            if (hp.y + hp.x > 1.0) sd = length(hp - vec2(0.25, 0.75)) - 0.3535;
            else sd = min(length(hp - vec2(0.0, 1.0)), length(hp - vec2(0.5 * max(hp.x + hp.y, 0.0)))) * sign(hp.x - hp.y);
            sd *= 1.4;
          } else {
            // 6: 5-Point Star polar SDF (top point upward)
            float ang = atan(mp.y, mp.x);
            float rStar = 0.68 + 0.30 * cos(5.0 * ang + 1.5708);
            sd = length(mp) - rStar;
          }
          float fth = max(0.004, uMaskFeather * 2.0);
          float mAlpha = 1.0 - smoothstep(-fth, fth, sd);
          if (uMaskInvert > 0.5) mAlpha = 1.0 - mAlpha;
          c.a *= mAlpha;
        }

        if (uWipe.x > 0.5) {
          float p = clamp(uWipe.y, 0.0, 1.0);
          float soft = 0.03;
          if (uWipe.x < 1.5) {
            float e = mix(-soft, 1.0 + soft, p);
            c.a *= 1.0 - smoothstep(e - soft, e + soft, vUv.x);
          } else if (uWipe.x < 2.5) {
            float e = mix(1.0 + soft, -soft, p);
            c.a *= smoothstep(e - soft, e + soft, vUv.x);
          } else if (uWipe.x < 3.5) {
            float e = mix(1.0 + soft, -soft, p);
            c.a *= smoothstep(e - soft, e + soft, vUv.y);
          } else if (uWipe.x < 4.5) {
            float e = mix(-soft, 1.0 + soft, p);
            c.a *= 1.0 - smoothstep(e - soft, e + soft, vUv.y);
          } else {
            float e = mix(-soft, 0.72 + soft, p);
            c.a *= 1.0 - smoothstep(e - soft, e + soft, distance(vUv, vec2(0.5)));
          }
        }

        if (uExtrudeMode > 1.5) {
          vec3 edgeSample = texture2D(uTex, clamp(uv, 0.0, 1.0)).rgb;
          vec3 sideRgb = uSideColor.a > 0.01 ? mix(edgeSample, uSideColor.rgb, uSideColor.a) : edgeSample;
          c.rgb = clamp(sideRgb * vLight * uSliceShade, 0.0, 1.0);
        } else if (uExtrudeMode > 0.5) {
          vec3 lit = c.rgb * vLight * uSliceShade;
          if (uSideColor.a > 0.01 && uSliceShade < 0.995) {
            lit = mix(lit, uSideColor.rgb * vLight, clamp((1.0 - uSliceShade) * 2.1 * uSideColor.a, 0.0, 1.0));
          }
          c.rgb = clamp(lit, 0.0, 1.0);
        }

        float outAlpha = c.a * uAlpha;
        if ((uExtrudeMode > 0.5 || uDepthDiscard > 0.5) && outAlpha < 0.03) {
          discard;
        }
        if (uPremul > 0.5) {
          c.rgb *= outAlpha;
        }
        gl_FragColor = vec4(c.rgb, outAlpha);
      }
    `;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('WebGL shader compile failed:', gl.getShaderInfoLog(s));
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('WebGL program link failed:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.useProgram(prog);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -0.5, -0.5, 0,  0, 1,  0, 0, 1,
       0.5, -0.5, 0,  1, 1,  0, 0, 1,
      -0.5,  0.5, 0,  0, 0,  0, 0, 1,
       0.5,  0.5, 0,  1, 0,  0, 0, 1
    ]), gl.STATIC_DRAW);

    const fboPosBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fboPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -0.5, -0.5, 0,  0, 0,  0, 0, 1,
       0.5, -0.5, 0,  1, 0,  0, 0, 1,
      -0.5,  0.5, 0,  0, 1,  0, 0, 1,
       0.5,  0.5, 0,  1, 1,  0, 0, 1
    ]), gl.STATIC_DRAW);

    const boxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, boxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this._buildUnitCuboidVertexArray(), gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    const aUv = gl.getAttribLocation(prog, 'aUv');
    const aNormal = gl.getAttribLocation(prog, 'aNormal');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 32, 12);
    if (aNormal >= 0) {
      gl.enableVertexAttribArray(aNormal);
      gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 32, 20);
    }

    const uTex = gl.getUniformLocation(prog, 'uTex');
    gl.uniform1i(uTex, 0);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    return {
      canvas,
      gl,
      attrs,
      contextLost: false,
      prog,
      posBuf,
      fboPosBuf,
      boxBuf,
      extrudeMeshes: new Map(),
      aPos,
      aUv,
      aNormal,
      adjTex: null,
      adjW: 0,
      adjH: 0,
      uMvp: gl.getUniformLocation(prog, 'uMvp'),
      uUvRect: gl.getUniformLocation(prog, 'uUvRect'),
      uLightLocal: gl.getUniformLocation(prog, 'uLightLocal'),
      u3DShade: gl.getUniformLocation(prog, 'u3DShade'),
      uZOffset: gl.getUniformLocation(prog, 'uZOffset'),
      uExtrudeMode: gl.getUniformLocation(prog, 'uExtrudeMode'),
      uSideColor: gl.getUniformLocation(prog, 'uSideColor'),
      uSliceShade: gl.getUniformLocation(prog, 'uSliceShade'),
      uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
      uPremul: gl.getUniformLocation(prog, 'uPremul'),
      uDepthDiscard: gl.getUniformLocation(prog, 'uDepthDiscard'),
      uBright: gl.getUniformLocation(prog, 'uBright'),
      uContrast: gl.getUniformLocation(prog, 'uContrast'),
      uSat: gl.getUniformLocation(prog, 'uSat'),
      uTemp: gl.getUniformLocation(prog, 'uTemp'),
      uTint: gl.getUniformLocation(prog, 'uTint'),
      uExposure: gl.getUniformLocation(prog, 'uExposure'),
      uHighlights: gl.getUniformLocation(prog, 'uHighlights'),
      uShadows: gl.getUniformLocation(prog, 'uShadows'),
      uFade: gl.getUniformLocation(prog, 'uFade'),
      uSharpen: gl.getUniformLocation(prog, 'uSharpen'),
      uBlur: gl.getUniformLocation(prog, 'uBlur'),
      uVignette: gl.getUniformLocation(prog, 'uVignette'),
      uGrain: gl.getUniformLocation(prog, 'uGrain'),
      uTexel: gl.getUniformLocation(prog, 'uTexel'),
      uChromaOn: gl.getUniformLocation(prog, 'uChromaOn'),
      uChromaKey: gl.getUniformLocation(prog, 'uChromaKey'),
      uChromaSim: gl.getUniformLocation(prog, 'uChromaSim'),
      uChromaInt: gl.getUniformLocation(prog, 'uChromaInt'),
      uChromaSmooth: gl.getUniformLocation(prog, 'uChromaSmooth'),
      uChromaSpill: gl.getUniformLocation(prog, 'uChromaSpill'),
      uOutlineW: gl.getUniformLocation(prog, 'uOutlineW'),
      uOutlineCol: gl.getUniformLocation(prog, 'uOutlineCol'),
      uMaskType: gl.getUniformLocation(prog, 'uMaskType'),
      uMaskRect: gl.getUniformLocation(prog, 'uMaskRect'),
      uMaskRot: gl.getUniformLocation(prog, 'uMaskRot'),
      uMaskFeather: gl.getUniformLocation(prog, 'uMaskFeather'),
      uMaskInvert: gl.getUniformLocation(prog, 'uMaskInvert'),
      uCropRect: gl.getUniformLocation(prog, 'uCropRect'),
      uStab: gl.getUniformLocation(prog, 'uStab'),
      uStabWarp: gl.getUniformLocation(prog, 'uStabWarp'),
      uVfx: gl.getUniformLocation(prog, 'uVfx'),
      uWipe: gl.getUniformLocation(prog, 'uWipe'),
      uHsl: gl.getUniformLocation(prog, 'uHsl[0]'),
      uColorTint: gl.getUniformLocation(prog, 'uColorTint'),
      zeroHsl: new Float32Array(24),
      scratchHsl: new Float32Array(24),
      scratchProjMat: Mat4.identity(),
      scratchViewMat: Mat4.identity(),
      scratchModelMat: Mat4.identity(),
      scratchVmMat: Mat4.identity(),
      scratchMvpMat: Mat4.identity(),
      scratchBgMat: Mat4.identity(),
      lastQuadBuf: null,
      lastHslZero: false,
      fxFboA: null,
      fxFboB: null,
      fxTexA: null,
      fxTexB: null,
      fxW: 0,
      fxH: 0,
      textures: new Map(),
      textureMeta: new Map(),
      texSizes: new Map()
    };
  }

  _buildUnitCuboidVertexArray() {
    const out = [];
    const pushV = (x, y, z, u, v, nx, ny, nz) => {
      out.push(x, y, z, u, v, nx, ny, nz);
    };
    const pushTri = (a, b, c) => {
      pushV(...a); pushV(...b); pushV(...c);
    };
    // 0..11: Front (+Z) & Back (-Z) caps
    pushTri([-0.5, -0.5, 0.5, 0, 1, 0, 0, 1], [0.5, -0.5, 0.5, 1, 1, 0, 0, 1], [0.5, 0.5, 0.5, 1, 0, 0, 0, 1]);
    pushTri([-0.5, -0.5, 0.5, 0, 1, 0, 0, 1], [0.5, 0.5, 0.5, 1, 0, 0, 0, 1], [-0.5, 0.5, 0.5, 0, 0, 0, 0, 1]);

    pushTri([0.5, -0.5, -0.5, 0, 1, 0, 0, -1], [-0.5, -0.5, -0.5, 1, 1, 0, 0, -1], [-0.5, 0.5, -0.5, 1, 0, 0, 0, -1]);
    pushTri([0.5, -0.5, -0.5, 0, 1, 0, 0, -1], [-0.5, 0.5, -0.5, 1, 0, 0, 0, -1], [0.5, 0.5, -0.5, 0, 0, 0, 0, -1]);

    // 12..35: 4 Side walls (+X, -X, +Y, -Y)
    pushTri([0.5, -0.5, 0.5, 0.96, 0.96, 1, 0, 0], [0.5, -0.5, -0.5, 0.96, 0.96, 1, 0, 0], [0.5, 0.5, -0.5, 0.96, 0.04, 1, 0, 0]);
    pushTri([0.5, -0.5, 0.5, 0.96, 0.96, 1, 0, 0], [0.5, 0.5, -0.5, 0.96, 0.04, 1, 0, 0], [0.5, 0.5, 0.5, 0.96, 0.04, 1, 0, 0]);

    pushTri([-0.5, -0.5, -0.5, 0.04, 0.96, -1, 0, 0], [-0.5, -0.5, 0.5, 0.04, 0.96, -1, 0, 0], [-0.5, 0.5, 0.5, 0.04, 0.04, -1, 0, 0]);
    pushTri([-0.5, -0.5, -0.5, 0.04, 0.96, -1, 0, 0], [-0.5, 0.5, 0.5, 0.04, 0.04, -1, 0, 0], [-0.5, 0.5, -0.5, 0.04, 0.04, -1, 0, 0]);

    pushTri([-0.5, 0.5, 0.5, 0.04, 0.04, 0, 1, 0], [0.5, 0.5, 0.5, 0.96, 0.04, 0, 1, 0], [0.5, 0.5, -0.5, 0.96, 0.04, 0, 1, 0]);
    pushTri([-0.5, 0.5, 0.5, 0.04, 0.04, 0, 1, 0], [0.5, 0.5, -0.5, 0.96, 0.04, 0, 1, 0], [-0.5, 0.5, -0.5, 0.04, 0.04, 0, 1, 0]);

    pushTri([-0.5, -0.5, -0.5, 0.04, 0.96, 0, -1, 0], [0.5, -0.5, -0.5, 0.96, 0.96, 0, -1, 0], [0.5, -0.5, 0.5, 0.96, 0.96, 0, -1, 0]);
    pushTri([-0.5, -0.5, -0.5, 0.04, 0.96, 0, -1, 0], [0.5, -0.5, 0.5, 0.96, 0.96, 0, -1, 0], [-0.5, -0.5, 0.5, 0.04, 0.96, 0, -1, 0]);
    return new Float32Array(out);
  }

  _getExtrudedShapeMesh(compositor, layer, texW, texH) {
    const sp = layer?.shapeProps || {};
    const st = sp.shapeType || 'rectangle';
    const w = Math.max(2, Math.round(texW || layer?.width || 240));
    const h = Math.max(2, Math.round(texH || layer?.height || 240));
    const rad = st === 'rectangle' ? Math.min(sp.cornerRadius || 0, w / 2, h / 2) : 0;
    if (st === 'rectangle' && rad <= 2) {
      return { buf: compositor.boxBuf, capCount: 12, sideOffset: 12, sideCount: 24 };
    }
    const key = `${st}_${w}x${h}_r${Math.round(rad)}`;
    const existing = compositor.extrudeMeshes?.get(key);
    if (existing) return existing;

    const ring = [];
    if (st === 'circle' || st === 'ellipse') {
      const segs = 40;
      const rx = st === 'circle' ? (Math.min(w, h) * 0.5) / w : 0.5;
      const ry = st === 'circle' ? (Math.min(w, h) * 0.5) / h : 0.5;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const px = Math.cos(a) * rx;
        const py = Math.sin(a) * ry;
        const nx = Math.cos(a) / Math.max(0.05, rx);
        const ny = Math.sin(a) / Math.max(0.05, ry);
        const nLen = Math.hypot(nx, ny) || 1;
        ring.push({ x: px, y: py, u: 0.5 + px, v: 0.5 - py, nx: nx / nLen, ny: ny / nLen });
      }
    } else {
      const rnx = Math.max(0.002, rad / w);
      const rny = Math.max(0.002, rad / h);
      const corners = [
        { cx: 0.5 - rnx, cy: 0.5 - rny, a0: 0, a1: Math.PI * 0.5 },
        { cx: -0.5 + rnx, cy: 0.5 - rny, a0: Math.PI * 0.5, a1: Math.PI },
        { cx: -0.5 + rnx, cy: -0.5 + rny, a0: Math.PI, a1: Math.PI * 1.5 },
        { cx: 0.5 - rnx, cy: -0.5 + rny, a0: Math.PI * 1.5, a1: Math.PI * 2 }
      ];
      const arcSteps = 6;
      for (const c of corners) {
        for (let i = 0; i <= arcSteps; i++) {
          const a = c.a0 + ((c.a1 - c.a0) * i) / arcSteps;
          const px = c.cx + Math.cos(a) * rnx;
          const py = c.cy + Math.sin(a) * rny;
          ring.push({ x: px, y: py, u: 0.5 + px, v: 0.5 - py, nx: Math.cos(a), ny: Math.sin(a) });
        }
      }
    }

    const verts = [];
    const pushV = (x, y, z, u, v, nx, ny, nz) => verts.push(x, y, z, u, v, nx, ny, nz);
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const p0 = ring[i];
      const p1 = ring[(i + 1) % n];
      pushV(0, 0, 0.5, 0.5, 0.5, 0, 0, 1);
      pushV(p0.x, p0.y, 0.5, p0.u, p0.v, 0, 0, 1);
      pushV(p1.x, p1.y, 0.5, p1.u, p1.v, 0, 0, 1);
    }
    for (let i = 0; i < n; i++) {
      const p0 = ring[i];
      const p1 = ring[(i + 1) % n];
      pushV(0, 0, -0.5, 0.5, 0.5, 0, 0, -1);
      pushV(p1.x, p1.y, -0.5, p1.u, p1.v, 0, 0, -1);
      pushV(p0.x, p0.y, -0.5, p0.u, p0.v, 0, 0, -1);
    }
    const capCount = n * 6;
    for (let i = 0; i < n; i++) {
      const p0 = ring[i];
      const p1 = ring[(i + 1) % n];
      const eu0 = 0.5 + p0.x * 0.88;
      const ev0 = 0.5 - p0.y * 0.88;
      const eu1 = 0.5 + p1.x * 0.88;
      const ev1 = 0.5 - p1.y * 0.88;
      pushV(p0.x, p0.y, 0.5, eu0, ev0, p0.nx, p0.ny, 0);
      pushV(p0.x, p0.y, -0.5, eu0, ev0, p0.nx, p0.ny, 0);
      pushV(p1.x, p1.y, -0.5, eu1, ev1, p1.nx, p1.ny, 0);

      pushV(p0.x, p0.y, 0.5, eu0, ev0, p0.nx, p0.ny, 0);
      pushV(p1.x, p1.y, -0.5, eu1, ev1, p1.nx, p1.ny, 0);
      pushV(p1.x, p1.y, 0.5, eu1, ev1, p1.nx, p1.ny, 0);
    }
    const sideCount = n * 6;
    const gl = compositor.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    compositor.lastQuadBuf = null;
    if (compositor.extrudeMeshes.size >= 32) {
      const firstKey = compositor.extrudeMeshes.keys().next().value;
      const old = compositor.extrudeMeshes.get(firstKey);
      if (old?.buf) {
        try { gl.deleteBuffer(old.buf); } catch {}
      }
      compositor.extrudeMeshes.delete(firstKey);
    }
    const mesh = { buf, capCount, sideOffset: capCount, sideCount };
    compositor.extrudeMeshes.set(key, mesh);
    return mesh;
  }

  bindCompositorQuadBuffer(compositor, buf) {
    if (compositor.lastQuadBuf === buf) return;
    compositor.lastQuadBuf = buf;
    const { gl, aPos, aUv, aNormal } = compositor;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 32, 12);
    if (aNormal >= 0) {
      gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 32, 20);
    }
  }

  ensureFxPingPong(compositor, w, h) {
    const { gl } = compositor;
    const fw = Math.max(2, Math.min(1920, Math.round(w)));
    const fh = Math.max(2, Math.min(1920, Math.round(h)));
    gl.activeTexture(gl.TEXTURE0);
    const createTarget = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      return { tex, fbo, complete };
    };
    if (!compositor.fxFboA || !compositor.fxFboB) {
      const a = createTarget();
      const b = createTarget();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!a.complete || !b.complete) {
        try { if (a.fbo) gl.deleteFramebuffer(a.fbo); if (a.tex) gl.deleteTexture(a.tex); } catch {}
        try { if (b.fbo) gl.deleteFramebuffer(b.fbo); if (b.tex) gl.deleteTexture(b.tex); } catch {}
        return false;
      }
      compositor.fxTexA = a.tex;
      compositor.fxFboA = a.fbo;
      compositor.fxTexB = b.tex;
      compositor.fxFboB = b.fbo;
      compositor.fxW = fw;
      compositor.fxH = fh;
      return true;
    }
    if (compositor.fxW !== fw || compositor.fxH !== fh) {
      gl.bindTexture(gl.TEXTURE_2D, compositor.fxTexA);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, compositor.fxTexB);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      compositor.fxW = fw;
      compositor.fxH = fh;
      gl.bindFramebuffer(gl.FRAMEBUFFER, compositor.fxFboA);
      const okA = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return okA;
    }
    return true;
  }

  copyFramebufferToAdjustmentTex(compositor, w, h) {
    const { gl } = compositor;
    const maxW = Math.max(1, gl.drawingBufferWidth || w || 1);
    const maxH = Math.max(1, gl.drawingBufferHeight || h || 1);
    const cw = Math.max(1, Math.min(maxW, Math.round(w || maxW)));
    const ch = Math.max(1, Math.min(maxH, Math.round(h || maxH)));
    gl.activeTexture(gl.TEXTURE0);
    if (!compositor.adjTex) {
      compositor.adjTex = gl.createTexture();
      if (!compositor.adjTex) return null;
      gl.bindTexture(gl.TEXTURE_2D, compositor.adjTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      compositor.adjW = 0;
      compositor.adjH = 0;
    } else {
      gl.bindTexture(gl.TEXTURE_2D, compositor.adjTex);
    }
    try {
      if (compositor.adjW !== cw || compositor.adjH !== ch) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        compositor.adjW = cw;
        compositor.adjH = ch;
      }
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, cw, ch);
      return compositor.adjTex;
    } catch {
      try {
        gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, cw, ch, 0);
        compositor.adjW = cw;
        compositor.adjH = ch;
        return compositor.adjTex;
      } catch {
        return null;
      }
    }
  }

  getOrCreateTexture(compositor, key, sourceEl, cacheToken = null) {
    const { gl, textures, textureMeta } = compositor;
    const texSizes = compositor.texSizes || (compositor.texSizes = new Map());
    const isVideo = Boolean(
      sourceEl && (sourceEl.tagName === 'VIDEO' || (typeof HTMLVideoElement !== 'undefined' && sourceEl instanceof HTMLVideoElement))
    );
    const sw = sourceEl?.videoWidth || sourceEl?.naturalWidth || sourceEl?.width || 0;
    const sh = sourceEl?.videoHeight || sourceEl?.naturalHeight || sourceEl?.height || 0;
    const srcId = sourceEl?.dataset?.srcUrl || sourceEl?.currentSrc || sourceEl?.src || '';

    if (typeof gl.activeTexture === 'function') gl.activeTexture(gl.TEXTURE0);
    let tex = textures.get(key);
    let isNewTex = false;
    if (!tex) {
      isNewTex = true;
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      textures.set(key, tex);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (sw > 0 && sh > 0 && textureMeta) {
        const meta = textureMeta.get(key);
        if (!isVideo) {
          if (meta && meta.el === sourceEl && meta.src === srcId && meta.w === sw && meta.h === sh && meta.token === cacheToken) {
            return tex;
          }
        } else if (
          meta &&
          meta.isVideo &&
          meta.el === sourceEl &&
          meta.src === srcId &&
          meta.w === sw &&
          meta.h === sh &&
          sourceEl.paused &&
          !sourceEl.seeking &&
          !sourceEl._wantsPlay &&
          Math.abs((meta.videoTime ?? -1) - (sourceEl.currentTime || 0)) < 0.001
        ) {
          return tex;
        } else if (
          meta &&
          meta.isVideo &&
          sourceEl._vfcSupported &&
          !sourceEl.paused &&
          !sourceEl.seeking &&
          meta.el === sourceEl &&
          meta.src === srcId &&
          meta.w === sw &&
          meta.h === sh &&
          meta.vfcCount === (sourceEl._vfcCount || 0) &&
          Math.abs((meta.videoTime ?? -1) - (sourceEl.currentTime || 0)) < 0.001
        ) {
          return tex;
        }
      }
    }

    if (sw <= 0 || sh <= 0) {
      if (isNewTex && typeof Uint8Array !== 'undefined') {
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
        } catch {}
      }
      return tex;
    }

    const canSubImage = typeof gl.texSubImage2D === 'function';
    const uploadTex2D = (uploadEl, uw, uh) => {
      const prevSize = texSizes.get(key);
      if (!isNewTex && canSubImage && prevSize && prevSize.w === uw && prevSize.h === uh) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, uploadEl);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, uploadEl);
        texSizes.set(key, { w: uw, h: uh });
      }
    };

    try {
      const maxTex = Math.min(4096, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048);
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const vfcStalled = Boolean(
        isVideo &&
        sourceEl._vfcSupported &&
        sourceEl._wantsPlay &&
        !sourceEl.paused &&
        (sourceEl._vfcCount || 0) === 0 &&
        (nowMs - (sourceEl._wantsPlaySinceMs || nowMs)) > 320
      );
      const useVideoScratch = Boolean(
        isVideo &&
        typeof document !== 'undefined' &&
        sw > 0 &&
        sh > 0 &&
        (sourceEl._forceScratchCopy || (sourceEl._stallCount || 0) >= 2 || vfcStalled)
      );
      if (sw > maxTex || sh > maxTex) {
        const scale = Math.min(maxTex / sw, maxTex / sh);
        const tw = Math.max(2, Math.round(sw * scale));
        const th = Math.max(2, Math.round(sh * scale));
        if (!this._safeTexCanvas) this._safeTexCanvas = document.createElement('canvas');
        if (this._safeTexCanvas.width !== tw || this._safeTexCanvas.height !== th) {
          this._safeTexCanvas.width = tw;
          this._safeTexCanvas.height = th;
        }
        const sctx = this._safeTexCanvas.getContext('2d');
        sctx.clearRect(0, 0, tw, th);
        sctx.drawImage(sourceEl, 0, 0, tw, th);
        uploadTex2D(this._safeTexCanvas, tw, th);
      } else if (useVideoScratch) {
        if (!this._videoScratchCanvas) this._videoScratchCanvas = document.createElement('canvas');
        if (this._videoScratchCanvas.width !== sw || this._videoScratchCanvas.height !== sh) {
          this._videoScratchCanvas.width = sw;
          this._videoScratchCanvas.height = sh;
        }
        const vctx = this._videoScratchCanvas.getContext('2d');
        vctx.clearRect(0, 0, sw, sh);
        vctx.drawImage(sourceEl, 0, 0, sw, sh);
        uploadTex2D(this._videoScratchCanvas, sw, sh);
      } else {
        uploadTex2D(sourceEl, sw, sh);
      }
      if (!isVideo && sw > 0 && sh > 0 && textureMeta) {
        textureMeta.set(key, { isVideo: false, el: sourceEl, src: srcId, w: sw, h: sh, token: cacheToken });
      } else if (isVideo && sw > 0 && sh > 0 && textureMeta) {
        if (
          (sourceEl.paused && !sourceEl.seeking && !sourceEl._wantsPlay && sourceEl.readyState >= 2) ||
          (sourceEl._vfcSupported && !sourceEl.paused && !sourceEl.seeking && sourceEl.readyState >= 2 && (sourceEl._vfcCount || 0) > 0)
        ) {
          textureMeta.set(key, {
            isVideo: true,
            el: sourceEl,
            src: srcId,
            w: sw,
            h: sh,
            videoTime: sourceEl.currentTime || 0,
            vfcCount: sourceEl._vfcCount || 0
          });
        } else {
          textureMeta.delete(key);
        }
      }
    } catch {
      let recovered = false;
      if (sw > 0 && sh > 0) {
        try {
          if (!this._safeTexCanvas) this._safeTexCanvas = document.createElement('canvas');
          const tw = Math.min(1920, sw);
          const th = Math.min(1920, sh);
          if (this._safeTexCanvas.width !== tw || this._safeTexCanvas.height !== th) {
            this._safeTexCanvas.width = tw;
            this._safeTexCanvas.height = th;
          }
          const sctx = this._safeTexCanvas.getContext('2d');
          sctx.clearRect(0, 0, tw, th);
          sctx.drawImage(sourceEl, 0, 0, tw, th);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._safeTexCanvas);
          texSizes.set(key, { w: tw, h: th });
          recovered = true;
        } catch {}
      }
      if (!recovered && isNewTex && typeof Uint8Array !== 'undefined') {
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
          texSizes.delete(key);
        } catch {}
      }
    }
    return tex;
  }

  getPreviewCanvasSize(project) {
    const pw = Math.max(2, Number(project?.width) || 1280);
    const ph = Math.max(2, Number(project?.height) || 720);
    const baseMaxSide = Math.max(320, this.maxPreviewSide || 854);
    const scaleBias = this.isPlaybackActive ? Math.max(0.72, Math.min(1, this._adaptivePlayScale || 1)) : 1;
    const maxSide = Math.max(320, Math.round(baseMaxSide * scaleBias));
    const longest = Math.max(pw, ph);
    if (longest <= maxSide) return { width: pw, height: ph };
    const scale = maxSide / longest;
    const w = Math.max(2, Math.round((pw * scale) / 2) * 2);
    const h = Math.max(2, Math.round((ph * scale) / 2) * 2);
    return { width: w, height: h };
  }

  syncCanvasDimensions(project) {
    if (!this.canvas || !this.overlay) return;
    if (!this.fullNativeOffload) {
      const { width: prevW, height: prevH } = this.getPreviewCanvasSize(project);
      if (this.canvas.width !== prevW || this.canvas.height !== prevH) {
        this.canvas.width = prevW;
        this.canvas.height = prevH;
      }
    }
    const pw = Math.max(2, Number(project?.width) || 1280);
    const ph = Math.max(2, Number(project?.height) || 720);
    const arStr = `${pw} / ${ph}`;
    const arChanged = this._lastCanvasArStr !== arStr;
    if (arChanged) {
      this._lastCanvasArStr = arStr;
      this.canvas.style.aspectRatio = arStr;
      this.overlay.style.aspectRatio = arStr;
      this._previewLayoutDirty = true;
    }

    const stage = this.canvas.parentElement;
    if (stage && !this._stageResizeObserver && typeof ResizeObserver !== 'undefined') {
      try {
        this._stageResizeObserver = new ResizeObserver(() => {
          this._previewLayoutDirty = true;
        });
        this._stageResizeObserver.observe(stage);
      } catch {}
    }

    const curClientW = stage?.clientWidth || 0;
    const curClientH = stage?.clientHeight || 0;
    if (
      !this._previewLayoutDirty &&
      this._cachedStageW > 16 &&
      this._cachedStageH > 16 &&
      this.overlay.width > 0 &&
      (curClientW <= 0 || curClientW === this._cachedStageW) &&
      (curClientH <= 0 || curClientH === this._cachedStageH)
    ) {
      return;
    }

    const stageRect = (curClientW <= 0 || curClientH <= 0) ? stage?.getBoundingClientRect?.() : null;
    const stageW = (curClientW > 0 ? curClientW : stageRect?.width) || 0;
    const stageH = (curClientH > 0 ? curClientH : stageRect?.height) || 0;
    let w = 0;
    let h = 0;
    if (stageW > 16 && stageH > 16) {
      this._cachedStageW = stageW;
      this._cachedStageH = stageH;
      const scale = Math.min(stageW / pw, stageH / ph);
      w = Math.max(48, Math.round(pw * scale));
      h = Math.max(48, Math.round(ph * scale));
      const cssW = `${w}px`;
      const cssH = `${h}px`;
      if (this.canvas.style.width !== cssW) this.canvas.style.width = cssW;
      if (this.canvas.style.height !== cssH) this.canvas.style.height = cssH;
      this._previewLayoutDirty = false;
      this._viewportRectNeedsSync = true;
    } else {
      const rect = this.canvas.getBoundingClientRect();
      w = Math.max(100, Math.round(rect.width || 360));
      h = Math.max(100, Math.round(rect.height || 202));
    }
    if (this.overlay.width !== w || this.overlay.height !== h) {
      this.overlay.width = w;
      this.overlay.height = h;
      this.overlay.style.width = `${w}px`;
      this.overlay.style.height = `${h}px`;
    } else {
      const cssW = `${w}px`;
      const cssH = `${h}px`;
      if (this.overlay.style.width !== cssW) this.overlay.style.width = cssW;
      if (this.overlay.style.height !== cssH) this.overlay.style.height = cssH;
    }
  }

  _getPreviewImageCanvas(mediaItem, img) {
    const nw = img?.naturalWidth || 0;
    const nh = img?.naturalHeight || 0;
    const cap = Math.max(512, this.maxPreviewImageSide || 1280);
    if (nw <= cap && nh <= cap) return null;
    const cached = this.previewImageCache.get(mediaItem.id);
    if (cached && cached.url === mediaItem.url && cached.origW === nw && cached.origH === nh && cached.canvas) {
      return cached.canvas;
    }
    if (typeof document === 'undefined') return null;
    const scale = Math.min(cap / nw, cap / nh);
    const tw = Math.max(2, Math.round(nw * scale));
    const th = Math.max(2, Math.round(nh * scale));
    const c = document.createElement('canvas');
    c.width = tw;
    c.height = th;
    c.getContext('2d')?.drawImage(img, 0, 0, tw, th);
    this.previewImageCache.set(mediaItem.id, { url: mediaItem.url, canvas: c, origW: nw, origH: nh });
    return c;
  }

  getImageElement(mediaItem) {
    if (!mediaItem || !mediaItem.url) return null;
    const urlStr = String(mediaItem.url);
    if (mediaItem.isGif && !this.gifCache.has(mediaItem.id)) {
      this.gifCache.set(mediaItem.id, 'loading');
      decodeAnimatedGif(urlStr, { cacheKey: mediaItem.id })
        .then((decoded) => {
          this.gifCache.set(mediaItem.id, decoded);
          this.onMediaFrameReady?.(mediaItem);
        })
        .catch(() => {
          this.gifCache.set(mediaItem.id, { failed: true, frames: [], totalMs: 100 });
        });
    }
    if (this.imageCache.has(mediaItem.id)) {
      const existing = this._getLruEntry(this.imageCache, mediaItem.id);
      if (existing.dataset.srcUrl === urlStr && existing.dataset.failed !== '1') {
        return existing;
      }
      this.imageCache.delete(mediaItem.id);
      this.previewImageCache.delete(mediaItem.id);
    }
    const img = new Image();
    const isExternalHttp = typeof window !== 'undefined' &&
      /^https?:\/\//i.test(urlStr) &&
      !urlStr.startsWith(window.location.origin);
    if (isExternalHttp) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.dataset.srcUrl = urlStr;
    img.dataset.failed = '0';
    img.onload = () => {
      img.dataset.failed = '0';
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => this.onMediaFrameReady?.(mediaItem));
      } else {
        this.onMediaFrameReady?.(mediaItem);
      }
    };
    img.onerror = () => {
      if (img.crossOrigin) {
        img.removeAttribute('crossOrigin');
        img.crossOrigin = null;
        img.src = urlStr;
        return;
      }
      img.dataset.failed = '1';
    };
    img.src = urlStr;
    this._setLruEntry(this.imageCache, mediaItem.id, img, 48);
    return img;
  }

  getGifFrameCanvas(mediaItem, layer, frame, fps) {
    const entry = this.gifCache.get(mediaItem.id);
    if (!entry || entry === 'loading' || !entry.frames?.length) return null;
    const speed = layer.speed || 1;
    const elapsedMs = Math.max(0, ((frame - layer.startFrame) * speed * 1000) / Math.max(1, fps));
    const loopMs = elapsedMs % entry.totalMs;
    const found = entry.frames.find((f) => loopMs >= f.startMs && loopMs < f.endMs);
    return (found || entry.frames[entry.frames.length - 1]).canvas;
  }

  _ensureHiddenVideoHost() {
    if (typeof document === 'undefined' || !document.body) return null;
    const stageParent = document.getElementById('previewStage') || document.body;
    if (this._videoHostEl && this._videoHostEl.isConnected && this._videoHostEl.parentElement === stageParent) {
      return this._videoHostEl;
    }
    let host = document.getElementById('mfHiddenVideoHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'mfHiddenVideoHost';
      host.setAttribute('aria-hidden', 'true');
    }
    // Place inside previewStage at z-index:2 (above opaque previewCanvas z-index:1, below overlayCanvas z-index:3)
    // so Chromium/Android WebView compositor never treats <video> as occluded and keeps decoding live frames.
    host.style.cssText = 'position:absolute;right:0;bottom:0;width:24px;height:24px;opacity:0.01;pointer-events:none;overflow:hidden;z-index:2;';
    if (host.parentElement !== stageParent) {
      stageParent.appendChild(host);
    }
    this._videoHostEl = host;
    return host;
  }

  captureVideoFallbackFrame(mediaId, vid) {
    if (!mediaId || !vid || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) return null;
    let entry = this.videoLastFrameCache.get(mediaId);
    if (!entry) {
      entry = { canvas: document.createElement('canvas'), width: 0, height: 0 };
      this.videoLastFrameCache.set(mediaId, entry);
    }
    const vw = vid.videoWidth;
    const vh = vid.videoHeight;
    const scale = Math.min(1, 360 / Math.max(vw, vh));
    const cw = Math.max(2, Math.round(vw * scale));
    const ch = Math.max(2, Math.round(vh * scale));
    if (entry.canvas.width !== cw || entry.canvas.height !== ch) {
      entry.canvas.width = cw;
      entry.canvas.height = ch;
    }
    entry.width = vw;
    entry.height = vh;
    entry.canvas._mfVersion = (entry.canvas._mfVersion || 0) + 1;
    try {
      const ctx = entry.canvas.getContext('2d');
      ctx.drawImage(vid, 0, 0, cw, ch);
      return entry;
    } catch {
      return null;
    }
  }

  getVideoElement(mediaItem, preferredUrl = null) {
    const targetUrl = String(preferredUrl || mediaItem?.url || '');
    if (!mediaItem || !targetUrl) return null;
    if (this.videoCache.has(mediaItem.id)) {
      const existing = this.videoCache.get(mediaItem.id);
      if (existing.dataset.srcUrl === targetUrl) {
        this._touchVideoLru(mediaItem.id);
        const host = this._ensureHiddenVideoHost();
        if (host && !existing.isConnected) host.appendChild(existing);
        return existing;
      }
      this._releaseVideoDecoder(mediaItem.id, false);
    }
    const vid = document.createElement('video');
    const urlStr = targetUrl;
    const isExternalHttp = typeof window !== 'undefined' &&
      /^https?:\/\//i.test(urlStr) &&
      !urlStr.startsWith(window.location.origin);
    if (isExternalHttp) {
      vid.crossOrigin = 'anonymous';
    }
    vid.muted = true;
    vid.defaultMuted = true;
    vid.playsInline = true;
    vid.setAttribute('muted', '');
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', '');
    vid.preload = 'auto';
    vid.style.cssText = 'width:100%;height:100%;object-fit:fill;display:block;pointer-events:none;';
    vid.dataset.srcUrl = urlStr;
    vid.dataset.isProxy = (mediaItem.proxyUrl && urlStr === mediaItem.proxyUrl) ? '1' : '0';
    vid._wantsPlay = false;
    vid._pendingPlayTargetTime = null;
    vid._lastSyncSeekMs = 0;
    vid._playInFlight = false;
    vid._stallCount = 0;
    vid._forceScratchCopy = false;
    vid._hasMediaError = false;
    vid._errorRetryCount = 0;
    vid._lastFallbackCaptureMs = 0;
    vid._wantsPlaySinceMs = 0;
    vid._lastProgressWallMs = 0;
    vid._lastObservedMediaTime = undefined;
    vid._lastObservedTargetTime = undefined;
    vid._lastObservedVfcCount = 0;
    vid._vfcSupported = typeof vid.requestVideoFrameCallback === 'function';
    vid._vfcCount = 0;
    vid._vfcArmed = false;

    const armVfc = () => {
      if (!vid._vfcSupported || vid._vfcArmed || !vid._wantsPlay) return;
      vid._vfcArmed = true;
      try {
        vid.requestVideoFrameCallback(() => {
          vid._vfcArmed = false;
          vid._vfcCount = (vid._vfcCount || 0) + 1;
          vid._stallCount = 0;
          vid._forceScratchCopy = false;
          if (vid._wantsPlay && !vid.paused) armVfc();
        });
      } catch {
        vid._vfcArmed = false;
        vid._vfcSupported = false;
      }
    };
    vid._armVfc = armVfc;

    const safePlay = () => {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!vid._wantsPlay) return;
      if (vid._playInFlight && (nowMs - (vid._playInFlightSinceMs || 0)) < 900) return;
      vid._playInFlight = true;
      vid._playInFlightSinceMs = nowMs;
      try {
        const p = vid.play?.();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            vid._playInFlight = false;
            vid._playInFlightSinceMs = 0;
            armVfc();
          }).catch(() => {
            vid._playInFlight = false;
            vid._playInFlightSinceMs = 0;
          });
        } else {
          vid._playInFlight = false;
          vid._playInFlightSinceMs = 0;
          armVfc();
        }
      } catch {
        vid._playInFlight = false;
        vid._playInFlightSinceMs = 0;
      }
    };

    const notifyReady = (captureFallback = false) => {
      if (captureFallback && vid.readyState >= 2 && vid.videoWidth > 0) {
        this.captureVideoFallbackFrame(mediaItem.id, vid);
      }
      this.onMediaFrameReady?.(mediaItem);
    };
    const maybeResumePendingPlay = () => {
      if (!vid._wantsPlay) return;
      if (vid._pendingPlayTargetTime !== null && vid._pendingPlayTargetTime !== undefined && vid.readyState >= 1) {
        const tgt = vid._pendingPlayTargetTime;
        vid._pendingPlayTargetTime = null;
        if (!vid.seeking && Math.abs(vid.currentTime - tgt) > 0.08) {
          vid._lastSyncSeekMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          try { vid.currentTime = tgt; } catch {}
        }
      }
      if (vid.paused && vid.readyState >= 1) {
        safePlay();
      } else if (!vid.paused) {
        armVfc();
      }
    };

    vid.addEventListener('loadedmetadata', () => {
      if (vid._wantsPlay) {
        maybeResumePendingPlay();
      } else if (vid._pendingSeekTime !== undefined && vid._pendingSeekTime !== null) {
        const nextT = vid._pendingSeekTime;
        vid._pendingSeekTime = null;
        try { vid.currentTime = nextT; } catch {}
      } else if (vid.readyState < 2 && vid.paused && !vid._primedFrame0) {
        vid._primedFrame0 = true;
        try { vid.currentTime = 0.001; } catch {}
      }
      notifyReady(false);
    });
    vid.addEventListener('loadeddata', () => {
      maybeResumePendingPlay();
      notifyReady(!vid._wantsPlay);
    });
    vid.addEventListener('canplay', () => {
      vid._lastProgressWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      vid._stallCount = 0;
      maybeResumePendingPlay();
      notifyReady(false);
    });
    vid.addEventListener('playing', () => {
      vid._playInFlight = false;
      vid._playInFlightSinceMs = 0;
      vid._lastProgressWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      vid._stallCount = 0;
      vid._forceScratchCopy = false;
      armVfc();
      notifyReady(false);
    });
    vid.addEventListener('seeked', () => {
      vid._lastProgressWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (vid._wantsPlay) {
        vid._pendingSeekTime = null;
        if (vid.paused) safePlay();
        notifyReady(false);
        return;
      }
      if (vid._pendingSeekTime !== undefined && vid._pendingSeekTime !== null) {
        const nextT = vid._pendingSeekTime;
        vid._pendingSeekTime = null;
        if (Math.abs(vid.currentTime - nextT) > 0.025) {
          try { vid.currentTime = nextT; } catch {}
          return;
        }
      }
      notifyReady(true);
    });
    vid.addEventListener('ended', () => notifyReady(true));
    vid.addEventListener('error', () => {
      vid._hasMediaError = true;
      vid._wantsPlay = false;
      vid._playInFlight = false;
      vid._playInFlightSinceMs = 0;
      vid._pendingPlayTargetTime = null;
      vid._pendingSeekTime = null;
      this.onMediaFrameReady?.(mediaItem);
    });

    vid.src = urlStr;
    const host = this._ensureHiddenVideoHost();
    if (host) host.appendChild(vid);
    try { vid.load(); } catch {}
    this.videoCache.set(mediaItem.id, vid);
    return vid;
  }

  _computeVideoTargetTime(layer, frame, fps, vid, mediaItem) {
    const fClamped = Math.max(layer.startFrame, Math.min(layer.endFrame, frame));
    const baseSec = (layer.mediaOffsetFrames || 0) / fps;
    const elapsedSec = TimelineEngine.integrateSpeedCurveSourceFrames(layer, fClamped - layer.startFrame) / fps;
    const spanSec = TimelineEngine.integrateSpeedCurveSourceFrames(layer, Math.max(1, layer.endFrame - layer.startFrame)) / fps;
    const knownDur = vid?.duration && isFinite(vid.duration) && vid.duration > 0
      ? vid.duration
      : (mediaItem?.durationMs ? mediaItem.durationMs / 1000 : null);
    let targetTime;
    if (layer.reversed) {
      const endWindow = knownDur ? Math.min(Math.max(0, knownDur - 0.04), baseSec + spanSec) : baseSec + spanSec;
      targetTime = Math.max(0, endWindow - elapsedSec);
    } else {
      targetTime = Math.max(0, baseSec + elapsedSec);
    }
    return knownDur ? Math.max(0, Math.min(Math.max(0, knownDur - 0.04), targetTime)) : Math.max(0, targetTime);
  }

  resetVideoPlayTransientState() {
    this.droppedFrames = 0;
    this.maxVideoDecoders = Math.max(3, this.maxVideoDecoders || 3);
    for (const vid of this.videoCache.values()) {
      vid._pendingSeekTime = null;
      vid._pendingPlayTargetTime = null;
      vid._playInFlight = false;
      vid._playInFlightSinceMs = 0;
      vid._stallCount = 0;
      vid._forceScratchCopy = false;
      vid._hasMediaError = false;
    }
  }

  syncVideoPlayback(project, frame, mediaMap, isPlaying, shuttleRate = 1) {
    const fps = Math.max(1, project?.fps || 30);
    const activeMediaIds = new Set();
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const maxConcurrentDecoders = Math.max(1, this.maxVideoDecoders || 3);

    const triggerSafePlay = (vid) => {
      if (vid._playInFlight && (nowMs - (vid._playInFlightSinceMs || 0)) < 900) return;
      vid._playInFlight = true;
      vid._playInFlightSinceMs = nowMs;
      try {
        const p = vid.play?.();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            vid._playInFlight = false;
            vid._playInFlightSinceMs = 0;
            vid._armVfc?.();
          }).catch(() => {
            vid._playInFlight = false;
            vid._playInFlightSinceMs = 0;
          });
        } else {
          vid._playInFlight = false;
          vid._playInFlightSinceMs = 0;
          vid._armVfc?.();
        }
      } catch {
        vid._playInFlight = false;
        vid._playInFlightSinceMs = 0;
      }
    };

    const safeSeek = (vid, mediaId, nextTime) => {
      if (vid.readyState >= 2 && vid.videoWidth > 0 && !vid.seeking) {
        this.captureVideoFallbackFrame(mediaId, vid);
      }
      try { vid.currentTime = nextTime; } catch {}
    };

    if (isPlaying && shuttleRate > 0 && project && Array.isArray(project.layers)) {
      const proxyDec = this.evaluateProjectProxy
        ? this.evaluateProjectProxy(project, frame, false)
        : evaluateProxyDecision(project, frame, { proxyMode: this.proxyMode, threshold: this.proxyConcurrentThreshold, isExport: false });
      const isFlat2D = !this.viewport3D?.enabled && !this.hasAny3DContentAtFrame?.(project, frame, true);
      const visPlan = computeVisibleLayerPlan(project, frame, {
        mediaMap,
        isFlat2D,
        allowPending: true,
        skipOffloaded: Boolean(this.offloadedLayerIds?.size),
        offloadedLayerIds: this.offloadedLayerIds,
        resolveEffectiveTransform: this.resolveEffectiveTransform ? (l, f, ap) => this.resolveEffectiveTransform(l, f, ap) : undefined,
        computeTransitionState: this.computeTransitionState ? (l, f, w, h, p) => this.computeTransitionState(l, f, w, h, p || project) : undefined
      });
      for (let vi = 0; vi < visPlan.visibleIndices.length; vi++) {
        const layer = project.layers[visPlan.visibleIndices[vi]];
        if (layer.type !== 'video' || !layer.visible || !layer.mediaId) continue;
        if (this.offloadedLayerIds?.has(layer.id)) continue;
        if (!visPlan.junctionInfo?.activeById?.has(layer.id) && (frame < layer.startFrame || frame > layer.endFrame)) continue;
        const mediaItem = mediaMap?.get?.(layer.mediaId);
        if (!mediaItem) continue;
        if (!activeMediaIds.has(mediaItem.id) && activeMediaIds.size >= maxConcurrentDecoders) continue;
        const mediaSrc = this.resolveMediaSource
          ? this.resolveMediaSource(mediaItem, proxyDec.useProxy)
          : resolvePlaybackMediaSource(mediaItem, proxyDec.useProxy);
        let vid = this.getVideoElement(mediaItem, mediaSrc.url);
        if (!vid) continue;
        if (vid.error || vid._hasMediaError) {
          if ((vid._errorRetryCount || 0) < 1) {
            this._releaseVideoDecoder(mediaItem.id, false);
            vid = this.getVideoElement(mediaItem, mediaSrc.url);
            if (!vid) continue;
            vid._errorRetryCount = 1;
          } else {
            activeMediaIds.add(mediaItem.id);
            continue;
          }
        }
        activeMediaIds.add(mediaItem.id);

        const targetTime = this._computeVideoTargetTime(layer, frame, fps, vid, mediaItem);
        if (layer.reversed) {
          vid._wantsPlay = false;
          if (!vid.paused) vid.pause();
          if (!vid.seeking && Math.abs(vid.currentTime - targetTime) > 0.03) {
            safeSeek(vid, mediaItem.id, targetTime);
          }
          continue;
        }

        const dur = Math.max(1, layer.endFrame - layer.startFrame);
        const normT = Math.max(0, Math.min(1, (frame - layer.startFrame) / dur));
        const rate = Math.max(
          0.25,
          Math.min(4.0, shuttleRate * (layer.speed || 1) * TimelineEngine.evaluateLayerSpeedFactor(layer, normT))
        );
        vid.muted = true;
        vid._pendingSeekTime = null;
        if (!vid._wantsPlay) {
          vid._wantsPlay = true;
          vid._wantsPlaySinceMs = nowMs;
          vid._lastProgressWallMs = nowMs;
          vid._lastObservedMediaTime = vid.currentTime;
          vid._lastObservedTargetTime = targetTime;
          vid._lastObservedVfcCount = vid._vfcCount || 0;
        }
        vid._armVfc?.();
        if (Math.abs((vid.playbackRate || 1) - rate) > 0.04) {
          try { vid.playbackRate = rate; } catch {}
        }

        if (vid.readyState === 0) {
          vid._pendingPlayTargetTime = targetTime;
          if (vid.networkState === 0) {
            try { vid.load(); } catch {}
          }
          triggerSafePlay(vid);
        } else if (vid.paused) {
          vid._pendingPlayTargetTime = null;
          const stuckSeeking = vid.seeking && (nowMs - (vid._wantsPlaySinceMs || nowMs)) > 450;
          if ((!vid.seeking || stuckSeeking) && Math.abs(vid.currentTime - targetTime) > 0.08) {
            vid._lastSyncSeekMs = nowMs;
            if (stuckSeeking) {
              vid._wantsPlaySinceMs = nowMs;
              vid._playInFlight = false;
              vid._playInFlightSinceMs = 0;
            }
            safeSeek(vid, mediaItem.id, targetTime);
          }
          triggerSafePlay(vid);
        } else if (vid.ended && targetTime < (vid.duration || targetTime) - 0.12) {
          vid._lastSyncSeekMs = nowMs;
          safeSeek(vid, mediaItem.id, targetTime);
          triggerSafePlay(vid);
        } else {
          // Periodically cache last valid video frame so split/resync seeks never flash blank
          if (
            vid.readyState >= 2 &&
            vid.videoWidth > 0 &&
            !vid.seeking &&
            nowMs - (vid._lastFallbackCaptureMs || 0) > 480
          ) {
            vid._lastFallbackCaptureMs = nowMs;
            this.captureVideoFallbackFrame(mediaItem.id, vid);
          }

          // Track real frame/media progression to detect WebView SurfaceTexture/decoder stalls
          const mediaAdvanced = vid._lastObservedMediaTime === undefined ||
            Math.abs(vid.currentTime - vid._lastObservedMediaTime) > 0.004;
          const vfcAdvanced = (vid._vfcCount || 0) > (vid._lastObservedVfcCount || 0);
          if (mediaAdvanced || vfcAdvanced) {
            vid._lastObservedMediaTime = vid.currentTime;
            vid._lastObservedTargetTime = targetTime;
            vid._lastObservedVfcCount = vid._vfcCount || 0;
            vid._lastProgressWallMs = nowMs;
            if (mediaAdvanced && (!vid._vfcSupported || vfcAdvanced)) {
              vid._stallCount = 0;
              vid._forceScratchCopy = false;
            }
          } else if (
            !vid.seeking &&
            (
              (vid.readyState >= 2 && (nowMs - (vid._lastProgressWallMs || nowMs)) > 750) ||
              (vid.readyState === 1 && (nowMs - (vid._lastProgressWallMs || nowMs)) > 1100)
            ) &&
            Math.abs(targetTime - (vid._lastObservedTargetTime ?? targetTime)) > 0.25
          ) {
            vid._stallCount = (vid._stallCount || 0) + 1;
            vid._lastProgressWallMs = nowMs;
            vid._lastObservedTargetTime = targetTime;
            if (vid._stallCount >= 3) {
              vid._forceScratchCopy = true;
            }
          }

          if ((vid._stallCount || 0) >= 3) {
            // Decoder genuinely stalled: step-seek with ample breathing room (~650ms) so codec can finish decoding frames
            if (!vid.seeking && Math.abs(vid.currentTime - targetTime) > 0.2 && nowMs - (vid._lastSyncSeekMs || 0) > 650) {
              vid._lastSyncSeekMs = nowMs;
              safeSeek(vid, mediaItem.id, targetTime);
              if (vid.paused) triggerSafePlay(vid);
            }
          } else if (
            !vid.seeking &&
            Math.abs(vid.currentTime - targetTime) > 1.0 &&
            nowMs - (vid._lastSyncSeekMs || 0) > 950
          ) {
            vid._lastSyncSeekMs = nowMs;
            safeSeek(vid, mediaItem.id, targetTime);
          }
        }
      }

      // Pre-warm upcoming video clips starting within 1.5s ahead (so Image -> Video cuts render immediately)
      const lookaheadFrames = Math.round(fps * 1.5);
      for (const layer of project.layers) {
        if (layer.type !== 'video' || !layer.visible || !layer.mediaId) continue;
        if (layer.startFrame <= frame || layer.startFrame > frame + lookaheadFrames) continue;
        if (
          this.offloadBackground &&
          !layer.motionBlur?.enabled &&
          layer.fx?.removeBgMode !== 'auto' &&
          (layer.mask?.type || 'none') === 'none'
        ) {
          continue;
        }
        const mediaItem = mediaMap?.get?.(layer.mediaId);
        if (!mediaItem || activeMediaIds.has(mediaItem.id)) continue;
        if (activeMediaIds.size >= maxConcurrentDecoders) break;
        const lookaheadSrc = this.resolveMediaSource
          ? this.resolveMediaSource(mediaItem, proxyDec.useProxy)
          : resolvePlaybackMediaSource(mediaItem, proxyDec.useProxy);
        const vid = this.getVideoElement(mediaItem, lookaheadSrc.url);
        if (!vid || vid.error || vid._hasMediaError) continue;
        activeMediaIds.add(mediaItem.id);
        vid._wantsPlay = false;
        if (!vid.paused) {
          try { vid.pause(); } catch {}
        }
        const entryTarget = this._computeVideoTargetTime(layer, layer.startFrame, fps, vid, mediaItem);
        if (vid.readyState >= 1 && !vid.seeking && Math.abs(vid.currentTime - entryTarget) > 0.05) {
          safeSeek(vid, mediaItem.id, entryTarget);
        }
      }
    }

    for (const [id, vid] of this.videoCache.entries()) {
      if (!activeMediaIds.has(id)) {
        const wasPlaying = vid._wantsPlay || !vid.paused;
        vid._wantsPlay = false;
        vid._wantsPlaySinceMs = 0;
        vid._playInFlight = false;
        vid._playInFlightSinceMs = 0;
        vid._pendingPlayTargetTime = null;
        vid._stallCount = 0;
        vid._forceScratchCopy = false;
        if (!vid.paused) {
          try { vid.pause(); } catch {}
        }
        if (wasPlaying && vid.readyState >= 2 && vid.videoWidth > 0) {
          this.captureVideoFallbackFrame(id, vid);
        }
      }
    }
    this._enforceVideoDecoderBudget?.(project, frame, activeMediaIds);
  }

  async seekVideosForFrame(project, frame, mediaMap, awaitSeek = false, seekOpts = null) {
    const fps = Math.max(1, project.fps || 30);
    const promises = [];
    const activeSeekIds = new Set();
    const forceOriginal = Boolean(awaitSeek && !seekOpts?.preferProxy);
    const proxyDec = this.evaluateProjectProxy
      ? this.evaluateProjectProxy(project, frame, forceOriginal)
      : evaluateProxyDecision(project, frame, { proxyMode: this.proxyMode, threshold: this.proxyConcurrentThreshold, isExport: forceOriginal });
    const useProxyStream = seekOpts?.preferProxy ? true : proxyDec.useProxy;
    const targetLayerId = seekOpts?.targetLayerId || null;
    const isFlat2D = (awaitSeek || !this.viewport3D?.enabled) && !this.hasAny3DContentAtFrame?.(project, frame, !awaitSeek);
    const visPlan = computeVisibleLayerPlan(project, frame, {
      mediaMap,
      isFlat2D,
      allowPending: !awaitSeek,
      skipOffloaded: !awaitSeek && Boolean(this.offloadedLayerIds?.size),
      offloadedLayerIds: this.offloadedLayerIds,
      resolveEffectiveTransform: this.resolveEffectiveTransform ? (l, f, ap) => this.resolveEffectiveTransform(l, f, ap) : undefined,
      computeTransitionState: this.computeTransitionState ? (l, f, w, h, p) => this.computeTransitionState(l, f, w, h, p || project) : undefined
    });

    for (let vi = 0; vi < visPlan.visibleIndices.length; vi++) {
      const layer = project.layers[visPlan.visibleIndices[vi]];
      if (layer.type !== 'video' || !layer.visible || !layer.mediaId) continue;
      if (targetLayerId && layer.id !== targetLayerId) continue;
      if (!awaitSeek && this.offloadedLayerIds?.has(layer.id)) continue;
      if (!visPlan.junctionInfo?.activeById?.has(layer.id) && (frame < layer.startFrame || frame > layer.endFrame)) continue;
      const mediaItem = mediaMap?.get?.(layer.mediaId);
      if (!mediaItem) continue;
      const mediaSrc = this.resolveMediaSource
        ? this.resolveMediaSource(mediaItem, useProxyStream)
        : resolvePlaybackMediaSource(mediaItem, useProxyStream);
      const vid = this.getVideoElement(mediaItem, mediaSrc.url);
      if (!vid) continue;
      activeSeekIds.add(mediaItem.id);
      if (!awaitSeek) {
        vid._wantsPlay = false;
        vid._wantsPlaySinceMs = 0;
        vid._playInFlight = false;
        vid._playInFlightSinceMs = 0;
        vid._pendingPlayTargetTime = null;
      }
      if (!awaitSeek && !vid.paused) {
        if (vid.readyState >= 2 && vid.videoWidth > 0) {
          this.captureVideoFallbackFrame(mediaItem.id, vid);
        }
        try { vid.pause(); } catch {}
      }

      const clampedTime = this._computeVideoTargetTime(layer, frame, fps, vid, mediaItem);
      if (!isFinite(clampedTime) || clampedTime < 0) continue;

      const seekThreshold = awaitSeek ? 0.004 : 0.022;
      const needsSeek = Math.abs(vid.currentTime - clampedTime) > seekThreshold;
      const needsDecode = awaitSeek && vid.readyState < 2;
      if (needsSeek || needsDecode) {
        if (awaitSeek) {
          vid._pendingSeekTime = null;
          promises.push(
            new Promise((resolve) => {
              let settled = false;
              let timer = null;
              const done = () => {
                if (settled) return;
                settled = true;
                if (timer) clearTimeout(timer);
                vid.removeEventListener('seeked', done);
                vid.removeEventListener('loadeddata', done);
                vid.removeEventListener('canplay', done);
                vid.removeEventListener('error', done);
                if (vid.readyState >= 2 && vid.videoWidth > 0) {
                  this.captureVideoFallbackFrame(mediaItem.id, vid);
                }
                resolve();
              };
              const beginSeek = () => {
                if (settled) return;
                const stillNeedsSeek = Math.abs((vid.currentTime || 0) - clampedTime) > seekThreshold;
                if (stillNeedsSeek) {
                  vid.addEventListener('seeked', done, { once: true });
                  try { vid.currentTime = clampedTime; } catch { done(); }
                } else if (vid.readyState >= 2) {
                  done();
                } else {
                  vid.addEventListener('loadeddata', done, { once: true });
                  vid.addEventListener('canplay', done, { once: true });
                }
              };
              vid.addEventListener('error', done, { once: true });
              timer = setTimeout(done, 700);
              if (vid.readyState < 1) {
                vid.addEventListener('loadedmetadata', beginSeek, { once: true });
              } else {
                beginSeek();
              }
            })
          );
        } else if (vid.readyState < 1 || vid.seeking) {
          // Coalesce rapid scrub seeks or pre-metadata seeks so hardware decoder finishes frames cleanly
          vid._pendingSeekTime = clampedTime;
        } else {
          try { vid.currentTime = clampedTime; } catch {}
        }
      }
    }
    this._enforceVideoDecoderBudget?.(project, frame, activeSeekIds);
    if (awaitSeek && promises.length > 0) await Promise.all(promises);
  }

  _formatRichTextLines(tp) {
    let raw = String(tp.text || '');
    if (tp.textCase === 'upper') raw = raw.toUpperCase();
    else if (tp.textCase === 'lower') raw = raw.toLowerCase();
    return raw.split('\n');
  }

  _measureLineWithSpacing(ctx, line, letterSpacing, wordSpacing = 0) {
    if (!letterSpacing && !wordSpacing) return ctx.measureText(line).width;
    let total = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const wsExtra = ch === ' ' ? wordSpacing : 0;
      total += ctx.measureText(ch).width + wsExtra + (i < line.length - 1 ? letterSpacing : 0);
    }
    return total;
  }

  _getJustifyLineInfo(ctx, lines, lineIdx, justifyW, letterSpacing = 0, wordSpacing = 0) {
    const rawLine = String((lines && lines[lineIdx]) || '');
    const nextLine = (lines && lineIdx + 1 < lines.length) ? String(lines[lineIdx + 1] || '') : null;
    const isNonFinal = Boolean(lines && lines.length > 1 && nextLine !== null && nextLine.trim().length > 0);
    const trimmed = rawLine.trim();
    if (!isNonFinal || justifyW <= 0 || !/\S\s+\S/.test(trimmed)) {
      return { line: rawLine, extraWordGap: 0, isJustified: false };
    }
    let spaceCount = 0;
    for (let i = 0; i < trimmed.length; i++) {
      if (trimmed[i] === ' ') spaceCount++;
    }
    const naturalW = this._measureLineWithSpacing(ctx, trimmed, letterSpacing, wordSpacing);
    if (spaceCount > 0 && justifyW > naturalW + 0.5) {
      return {
        line: trimmed,
        extraWordGap: (justifyW - naturalW) / spaceCount,
        isJustified: true
      };
    }
    return { line: trimmed, extraWordGap: 0, isJustified: false };
  }

  _drawLineWithSpacing(ctx, line, xOffset, y, align, letterSpacing, isStroke, wordSpacing = 0, extraWordGap = 0) {
    const totalW = this._measureLineWithSpacing(ctx, line, letterSpacing, wordSpacing);
    let cursorX = align === 'center' ? xOffset - totalW / 2 : align === 'right' ? xOffset - totalW : xOffset;
    const prevAlign = ctx.textAlign;
    ctx.textAlign = 'left';
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (isStroke) ctx.strokeText(ch, cursorX, y);
      else ctx.fillText(ch, cursorX, y);
      cursorX += ctx.measureText(ch).width + (ch === ' ' ? (wordSpacing + extraWordGap) : 0) + letterSpacing;
    }
    ctx.textAlign = prevAlign;
  }

  clearFontRasterCache() {
    this._fontCacheEpoch = (this._fontCacheEpoch || 1) + 1;
    if (this.rasterCache) {
      this._clearCanvasMap(this.rasterCache, (v) => v?.canvas);
    }
    this._clearCharTextCaches();
    if (this._envSpriteCache) {
      this._clearCanvasMap(this._envSpriteCache);
    }
    this.invalidateNativeStaticScene?.();
    this.invalidateNativeBakedChunk?.();
  }

  invalidateTextLayerCaches(layerId) {
    if (!layerId) return;
    for (const rk of [layerId, `${layerId}__charfb`]) {
      const oldRaster = this.rasterCache?.get(rk);
      if (oldRaster) {
        this._releaseCanvas(oldRaster.canvas);
        this.rasterCache.delete(rk);
      }
    }
    this._charMeasureCache?.delete(layerId);
    const oldGlyph = this._charGlyphCache?.get(layerId);
    if (oldGlyph) {
      this._releaseCharGlyphEntry(oldGlyph);
      this._charGlyphCache.delete(layerId);
    }
    const oldAtlas = this._charAtlasCache?.get(layerId);
    if (oldAtlas) {
      this._releaseCanvas(oldAtlas.atlasCanvas);
      this._charAtlasCache.delete(layerId);
    }
  }

  _buildCanvasFontString(tp) {
    const fontSize = tp.fontSize || 64;
    const fontStyle = tp.italic ? 'italic ' : '';
    const rawWeight = String(tp.fontWeight ?? '700').trim().toLowerCase();
    const weight = rawWeight === 'normal' ? '400' : (rawWeight === 'bold' ? '700' : (rawWeight || '700'));
    const primary = String(tp.fontFamily || 'sans-serif').trim();
    const fallback = String(tp.fontFallback || 'sans-serif').trim();
    const quotedPrimary = /^(sans-serif|serif|monospace|cursive|system-ui)$/i.test(primary) ? primary : `"${primary}"`;
    const parts = [quotedPrimary];
    if (fallback && fallback.toLowerCase() !== primary.toLowerCase()) parts.push(fallback);
    else if (quotedPrimary !== 'sans-serif') parts.push('sans-serif');
    return `${fontStyle}${weight} ${fontSize}px ${parts.join(', ')}`;
  }

  _applyCanvasPassEffects(canvas, opts = {}) {
    if (!canvas || canvas.width < 2 || canvas.height < 2) return;
    const w = canvas.width;
    const h = canvas.height;
    const blurPx = Math.max(0, Number(opts.blur) || 0);
    const glowPct = Math.max(0, Number(opts.glow) || 0);
    const mbPct = Math.max(0, Number(opts.motionBlur) || 0);
    const rgbPct = Math.max(0, Number(opts.rgbSplit) || 0);
    const dispPct = Math.max(0, Number(opts.displacement) || 0);
    const wavePct = Math.max(0, Number(opts.wave) || 0);
    if (blurPx < 0.05 && glowPct < 0.1 && mbPct < 0.5 && rgbPct < 0.2 && dispPct < 0.2 && wavePct < 0.2) {
      return;
    }

    if (!this._fxPassScratch) this._fxPassScratch = document.createElement('canvas');
    const tmp = this._fxPassScratch;
    if (tmp.width !== w || tmp.height !== h) {
      tmp.width = w;
      tmp.height = h;
    }
    const tctx = tmp.getContext('2d');
    const cctx = canvas.getContext('2d');

    if (glowPct >= 0.1 || blurPx >= 0.05 || mbPct >= 0.5) {
      tctx.clearRect(0, 0, w, h);
      tctx.drawImage(canvas, 0, 0);
      cctx.clearRect(0, 0, w, h);

      if (glowPct >= 0.1) {
        const gRadius = Math.max(4, Number(opts.glowRadius) || 24);
        const gBlur = Math.max(4, Math.min(72, gRadius * (0.4 + (glowPct / 100) * 0.9)));
        const gAlpha = Math.min(1, 0.28 + glowPct * 0.0085);
        const passes = glowPct > 45 ? 3 : 2;
        cctx.save();
        cctx.shadowColor = opts.glowColor || '#A3FF12';
        cctx.shadowOffsetX = 0;
        cctx.shadowOffsetY = 0;
        for (let p = 0; p < passes; p++) {
          const mul = p === 0 ? 0.55 : (p === 1 ? 1.15 : 1.9);
          cctx.shadowBlur = gBlur * mul;
          cctx.globalAlpha = gAlpha * (p === 0 ? 1 : (p === 1 ? 0.72 : 0.45));
          cctx.drawImage(tmp, 0, 0);
        }
        cctx.restore();
      }

      if (mbPct >= 0.5) {
        const streakPx = Math.min(34, (mbPct / 100) * 20);
        const taps = 5;
        cctx.save();
        for (let i = -taps; i <= taps; i++) {
          const frac = i / taps;
          const weight = 1 - Math.abs(frac) * 0.55;
          cctx.globalAlpha = (1 / (taps * 1.45)) * weight;
          cctx.drawImage(tmp, frac * streakPx, 0);
        }
        cctx.restore();
        if (blurPx < 0.05 && glowPct < 0.1) {
          cctx.save();
          cctx.globalAlpha = 0.42;
          cctx.drawImage(tmp, 0, 0);
          cctx.restore();
        }
      }

      if (blurPx >= 0.05) {
        cctx.save();
        if (typeof cctx.filter === 'string') {
          cctx.filter = `blur(${blurPx.toFixed(1)}px)`;
          cctx.drawImage(tmp, 0, 0);
          cctx.filter = 'none';
        } else {
          const step = Math.min(14, blurPx * 0.7);
          const offs = [
            [-step, 0], [step, 0], [0, -step], [0, step],
            [-step * 0.7, -step * 0.7], [step * 0.7, step * 0.7]
          ];
          cctx.globalAlpha = 0.22;
          for (const [ox, oy] of offs) cctx.drawImage(tmp, ox, oy);
        }
        cctx.restore();
      } else if (glowPct >= 0.1 && mbPct < 0.5) {
        cctx.drawImage(tmp, 0, 0);
      }
    }

    if ((rgbPct >= 0.2 || dispPct >= 0.2 || wavePct >= 0.2) && (!this.skipHeavyCpuEffectsOnPreview || opts.isExport)) {
      try {
        const srcData = cctx.getImageData(0, 0, w, h);
        const src = srcData.data;
        const outData = cctx.createImageData(w, h);
        const dst = outData.data;
        const t = Number(opts.timeSec) || 0;
        const waveAmp = (wavePct / 100) * 18;
        const dispAmp = (dispPct / 100) * 20;
        const rgbShift = Math.round((rgbPct / 100) * 18);

        for (let y = 0; y < h; y++) {
          let rowShiftX = 0;
          if (waveAmp > 0.05) {
            rowShiftX += Math.sin(y * 0.085 + t * 5.2) * waveAmp;
          }
          if (dispAmp > 0.05) {
            const band = Math.floor(y / 6);
            rowShiftX += (Math.sin(band * 1.9 + t * 11.0) * 0.65 + Math.cos(y * 0.29 - t * 7.0) * 0.35) * dispAmp;
          }
          for (let x = 0; x < w; x++) {
            const dy = waveAmp > 0.05 ? Math.cos(x * 0.065 + t * 4.1) * (waveAmp * 0.45) : 0;
            const sy = Math.max(0, Math.min(h - 1, Math.round(y + dy)));
            const sxBase = x + Math.round(rowShiftX);
            const sxG = Math.max(0, Math.min(w - 1, sxBase));
            const sxR = rgbShift > 0 ? Math.max(0, Math.min(w - 1, sxBase - rgbShift)) : sxG;
            const sxB = rgbShift > 0 ? Math.max(0, Math.min(w - 1, sxBase + rgbShift)) : sxG;

            const idx = (y * w + x) * 4;
            const idxR = (sy * w + sxR) * 4;
            const idxG = (sy * w + sxG) * 4;
            const idxB = (sy * w + sxB) * 4;

            if (rgbShift > 0) {
              dst[idx] = src[idxR];
              dst[idx + 1] = src[idxG + 1];
              dst[idx + 2] = src[idxB + 2];
              dst[idx + 3] = Math.max(src[idxG + 3], Math.round((src[idxR + 3] + src[idxB + 3]) * 0.42));
            } else {
              dst[idx] = src[idxG];
              dst[idx + 1] = src[idxG + 1];
              dst[idx + 2] = src[idxG + 2];
              dst[idx + 3] = src[idxG + 3];
            }
          }
        }
        cctx.putImageData(outData, 0, 0);
      } catch {}
    }
  }

  _getGlyphMeasureCtx() {
    if (!this._glyphMeasureCtx) {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      this._glyphMeasureCtx = c.getContext('2d');
    }
    return this._glyphMeasureCtx;
  }

  _extractTextUnitLayout(lines = []) {
    const glyphToWord = [];
    const glyphToLine = [];
    let wordCounter = -1;
    let charCount = 0;
    const lineCount = Math.max(1, lines.length || 1);
    for (let li = 0; li < lines.length; li++) {
      const ln = lines[li] || '';
      let inWord = false;
      for (let ci = 0; ci < ln.length; ci++) {
        const ch = ln[ci];
        if (/\s/.test(ch)) {
          inWord = false;
        } else {
          if (!inWord) {
            wordCounter++;
            inWord = true;
          }
          charCount++;
          glyphToWord.push(wordCounter);
          glyphToLine.push(li);
        }
      }
    }
    return {
      charCount,
      wordCount: Math.max(1, wordCounter + 1),
      lineCount,
      glyphToWord,
      glyphToLine
    };
  }

  _computeCharTextLayoutAndSprites(
    layer,
    resolvedTp,
    resolvedTextColor,
    lines,
    w,
    h,
    fontSpec,
    xOffset,
    startY,
    lineHeight,
    letterSpacing,
    wordSpacing,
    curveDeg,
    needSprites = true,
    justifyW = 0
  ) {
    const tp = resolvedTp || {};
    const fontSize = Math.max(8, Number(tp.fontSize) || 64);
    const strokeActive = (tp.outlineEnabled !== false) && (Number(tp.strokeWidth) || 0) > 0;
    const strokeW = strokeActive ? (Number(tp.strokeWidth) || 0) : 0;
    const strokeCol = tp.strokeColor || '#A3FF12';
    const fillOpacity = Math.max(0, Math.min(1, Number(tp.textFillOpacity ?? 1)));
    const strokeOpacity = Math.max(0, Math.min(1, Number(tp.strokeOpacity ?? 1)));
    const gradOn = Boolean(tp.gradientEnabled);
    const gradCol2 = tp.gradientColor2 || '#A3FF12';
    const gradAngle = Number(tp.gradientAngle ?? 135);
    const sGradOn = Boolean(tp.strokeGradientEnabled);
    const sGradCol2 = tp.strokeGradientColor2 || '#7C4DFF';
    const sGradAngle = Number(tp.strokeGradientAngle ?? 135);
    const shActive = tp.shadowEnabled !== undefined ? Boolean(tp.shadowEnabled) : ((Number(tp.shadowBlur) || 0) > 0 || (Number(tp.shadowOffsetX) || 0) !== 0 || (Number(tp.shadowOffsetY) || 0) !== 0);
    const shBlur = shActive ? (Number(tp.shadowBlur) || 0) : 0;
    const shOffX = shActive ? (Number(tp.shadowOffsetX) || 0) : 0;
    const shOffY = shActive ? (Number(tp.shadowOffsetY ?? 3)) : 0;
    const shCol = tp.shadowColor || 'rgba(0,0,0,0.6)';
    const align = tp.align || 'center';
    const fontEpoch = this._fontCacheEpoch || 1;
    const sig = `f${fontEpoch}|${lines.join('\n')}|${w}|${h}|${fontSpec}|${resolvedTextColor}|${fillOpacity}|${gradOn ? `${gradCol2}@${gradAngle}` : ''}|${align}|${align === 'justify' ? justifyW : 0}|${strokeActive ? 1 : 0}|${strokeW}|${strokeCol}|${strokeOpacity}|${sGradOn ? `${sGradCol2}@${sGradAngle}` : ''}|${shActive ? 1 : 0}|${shBlur}|${shOffX}|${shOffY}|${shCol}|${letterSpacing}|${wordSpacing}|${startY}|${xOffset}|${curveDeg}|${tp.underline ? 1 : 0}`;

    let entry = this._getLruEntry(this._charGlyphCache, layer.id);
    if (!entry || entry.sig !== sig || !entry.glyphToWord) {
      const mCtx = this._getGlyphMeasureCtx();
      mCtx.save();
      mCtx.font = fontSpec;
      const glyphs = [];
      const glyphToWord = [];
      const glyphToLine = [];
      let glyphIdx = 0;
      let wordCounter = -1;
      if (Math.abs(curveDeg) > 1) {
        const absArc = (Math.min(170, Math.abs(curveDeg)) * Math.PI) / 180;
        const sign = curveDeg >= 0 ? 1 : -1;
        for (let li = 0; li < lines.length; li++) {
          const line = lines[li];
          const ly = startY + li * lineHeight;
          const lineW = Math.max(20, this._measureLineWithSpacing(mCtx, line, letterSpacing, wordSpacing));
          const radius = Math.max(60, lineW / Math.max(0.08, absArc));
          let adv = -lineW / 2;
          let inWord = false;
          for (let i = 0; i < line.length; i++) {
            const chStr = line[i];
            const chW = mCtx.measureText(chStr).width;
            if (/\s/.test(chStr)) {
              inWord = false;
            } else {
              if (!inWord) {
                wordCounter++;
                inWord = true;
              }
              const midS = adv + chW * 0.5;
              const theta = (midS / radius) * sign;
              const gx = Math.sin(theta) * radius;
              const gy = ly + (radius - Math.cos(theta) * radius) * sign;
              glyphs.push({ chStr, gx, gy, baseTheta: theta, chW, glyphIdx: glyphIdx++, wordIdx: wordCounter, lineIdx: li });
              glyphToWord.push(wordCounter);
              glyphToLine.push(li);
            }
            adv += chW + (chStr === ' ' ? wordSpacing : 0) + letterSpacing;
          }
        }
      } else {
        for (let li = 0; li < lines.length; li++) {
          const ly = startY + li * lineHeight;
          const jInfo = align === 'justify'
            ? this._getJustifyLineInfo(mCtx, lines, li, justifyW, letterSpacing, wordSpacing)
            : { line: lines[li], extraWordGap: 0, isJustified: false };
          const line = jInfo.line;
          const lineW = this._measureLineWithSpacing(mCtx, line, letterSpacing, wordSpacing);
          let cursorX = align === 'center' ? xOffset - lineW / 2 : align === 'right' ? xOffset - lineW : xOffset;
          let inWord = false;
          for (let i = 0; i < line.length; i++) {
            const chStr = line[i];
            const chW = mCtx.measureText(chStr).width;
            if (/\s/.test(chStr)) {
              inWord = false;
            } else {
              if (!inWord) {
                wordCounter++;
                inWord = true;
              }
              glyphs.push({ chStr, gx: cursorX + chW * 0.5, gy: ly, baseTheta: 0, chW, glyphIdx: glyphIdx++, wordIdx: wordCounter, lineIdx: li });
              glyphToWord.push(wordCounter);
              glyphToLine.push(li);
            }
            cursorX += chW + (chStr === ' ' ? (wordSpacing + jInfo.extraWordGap) : 0) + letterSpacing;
          }
        }
      }
      mCtx.restore();
      entry = {
        sig,
        glyphs,
        wordCount: Math.max(1, wordCounter + 1),
        lineCount: Math.max(1, lines.length),
        glyphToWord,
        glyphToLine,
        spriteMap: null
      };
      this._setLruEntry(this._charGlyphCache, layer.id, entry, 24, (oldEntry) => this._releaseCharGlyphEntry(oldEntry));
    }

    if (needSprites && !entry.spriteMap) {
      const mCtx = this._getGlyphMeasureCtx();
      mCtx.save();
      mCtx.font = fontSpec;
      const spriteMap = new Map();
      const pad = Math.ceil(Math.max(12, fontSize * 0.35 + strokeW * 1.5 + shBlur * 1.8 + Math.max(Math.abs(shOffX), Math.abs(shOffY))));
      for (let i = 0; i < entry.glyphs.length; i++) {
        const g = entry.glyphs[i];
        if (spriteMap.has(g.chStr)) continue;
        const chW = Math.max(4, Math.ceil(g.chW || mCtx.measureText(g.chStr).width || fontSize * 0.6));
        let gw = chW + pad * 2;
        let gh = Math.ceil(fontSize * 1.35) + pad * 2;
        if (gw % 2 !== 0) gw++;
        if (gh % 2 !== 0) gh++;
        const maxGlyphCanvasSide = 512;
        const spScale = Math.min(1, maxGlyphCanvasSide / Math.max(1, gw, gh));
        const pxGw = Math.max(2, Math.round(gw * spScale));
        const pxGh = Math.max(2, Math.round(gh * spScale));
        const spC = document.createElement('canvas');
        spC.width = pxGw;
        spC.height = pxGh;
        const spCtx = spC.getContext('2d');
        spCtx.font = fontSpec;
        spCtx.textAlign = 'center';
        spCtx.textBaseline = 'middle';
        spCtx.lineJoin = 'round';
        if (spScale < 0.9999) {
          spCtx.scale(spScale, spScale);
        }
        if (shBlur > 0 || shOffX !== 0 || shOffY !== 0) {
          spCtx.shadowColor = shCol;
          spCtx.shadowBlur = shBlur;
          spCtx.shadowOffsetX = shOffX;
          spCtx.shadowOffsetY = shOffY;
        }
        const cx = gw * 0.5;
        const cy = gh * 0.5;
        if (strokeActive && strokeOpacity > 0.005) {
          spCtx.save();
          spCtx.globalAlpha = strokeOpacity;
          spCtx.lineWidth = strokeW;
          if (sGradOn) {
            const sRad = (sGradAngle * Math.PI) / 180;
            const sdx = Math.cos(sRad) * chW * 0.55;
            const sdy = Math.sin(sRad) * fontSize * 0.48;
            const sg = spCtx.createLinearGradient(cx - sdx, cy - sdy, cx + sdx, cy + sdy);
            sg.addColorStop(0, strokeCol);
            sg.addColorStop(1, sGradCol2);
            spCtx.strokeStyle = sg;
          } else {
            spCtx.strokeStyle = strokeCol;
          }
          spCtx.strokeText(g.chStr, cx, cy);
          spCtx.restore();
        }
        if (fillOpacity > 0.005) {
          spCtx.save();
          spCtx.globalAlpha = fillOpacity;
          if (gradOn) {
            const fRad = (gradAngle * Math.PI) / 180;
            const fdx = Math.cos(fRad) * chW * 0.55;
            const fdy = Math.sin(fRad) * fontSize * 0.48;
            const fg = spCtx.createLinearGradient(cx - fdx, cy - fdy, cx + fdx, cy + fdy);
            fg.addColorStop(0, resolvedTextColor);
            fg.addColorStop(1, gradCol2);
            spCtx.fillStyle = fg;
          } else {
            spCtx.fillStyle = resolvedTextColor;
          }
          spCtx.fillText(g.chStr, cx, cy);
          spCtx.restore();
        }
        if (tp.underline && g.chW > 1) {
          spCtx.strokeStyle = resolvedTextColor;
          spCtx.lineWidth = Math.max(2, Math.round(fontSize * 0.065));
          spCtx.beginPath();
          spCtx.moveTo(cx - g.chW * 0.5, cy + fontSize * 0.44);
          spCtx.lineTo(cx + g.chW * 0.5, cy + fontSize * 0.44);
          spCtx.stroke();
        }
        spriteMap.set(g.chStr, {
          canvas: spC,
          gw: pxGw,
          gh: pxGh,
          cx: pxGw * 0.5,
          cy: pxGh * 0.5,
          logicalGw: gw,
          logicalGh: gh,
          logicalCx: cx,
          logicalCy: cy
        });
      }
      mCtx.restore();
      entry.spriteMap = spriteMap;
    }

    return entry;
  }

  _buildCharTextNativeAtlas(layer, frame, project, viewMat, projMat, isFlat2DPreview, pose, isDirectExport = false) {
    if (!layer || layer.type !== 'text' || !layer.textProps || !GsapMotionEngine.isUnitTextAnimation(layer)) return null;
    const baseTp = layer.textProps;
    const ts = KeyframeEngine.resolveTextStyleAtFrame(layer, frame);
    const animColor = ts ? ts.color : null;
    const resolvedTp = ts
      ? {
          ...baseTp,
          fontSize: ts.fontSize,
          fontWeight: String(ts.fontWeight),
          letterSpacing: ts.letterSpacing,
          wordSpacing: ts.wordSpacing,
          lineHeight: ts.lineHeight,
          baselineShift: ts.baselineShift,
          outlineEnabled: ts.outlineEnabled,
          strokeWidth: ts.strokeWidth,
          strokeColor: ts.strokeColor,
          strokeOpacity: ts.strokeOpacity,
          strokeGradientEnabled: ts.strokeGradientEnabled,
          strokeGradientColor2: ts.strokeGradientColor2,
          strokeGradientAngle: ts.strokeGradientAngle,
          gradientEnabled: ts.gradientEnabled,
          gradientColor2: ts.gradientColor2,
          gradientAngle: ts.gradientAngle,
          color: ts.color,
          textFillOpacity: ts.textFillOpacity,
          shadowEnabled: ts.shadowEnabled,
          shadowColor: ts.shadowColorRgba,
          shadowBlur: ts.shadowBlur,
          shadowOffsetX: ts.shadowOffsetX,
          shadowOffsetY: ts.shadowOffsetY
        }
      : baseTp;
    if (resolvedTp.bgEnabled) return null;
    const needsSplitPasses = Boolean(
      ts && (
        ts.textFillOpacity < 0.999 ||
        ts.strokeOpacity < 0.999 ||
        (ts.glowEnabled && ts.glowIntensity > 0.1) ||
        ts.textBlur > 0.05 ||
        ts.strokeBlur > 0.05 ||
        ts.textGlow > 0.1 ||
        ts.strokeGlow > 0.1 ||
        ts.fxTextGlow > 0.1 ||
        ts.fxStrokeGlow > 0.1 ||
        ts.fxTextMotionBlur > 0.5 ||
        ts.fxStrokeMotionBlur > 0.5 ||
        ts.fxTextRgbSplit > 0.2 ||
        ts.fxStrokeRgbSplit > 0.2 ||
        ts.fxTextDisplacement > 0.2 ||
        ts.fxStrokeDisplacement > 0.2 ||
        ts.fxTextWave > 0.2 ||
        ts.fxStrokeWave > 0.2 ||
        Math.abs(ts.textShadowBlur - ts.strokeShadowBlur) > 0.05
      )
    );
    if (needsSplitPasses) return null;

    const fontSize = resolvedTp.fontSize || 64;
    const fontSpec = this._buildCanvasFontString(resolvedTp);
    const lineHeight = fontSize * (Number(resolvedTp.lineHeight) || 1.18);
    const letterSpacing = Number(resolvedTp.letterSpacing) || 0;
    const wordSpacing = Number(resolvedTp.wordSpacing) || 0;
    const baselineShift = Number(resolvedTp.baselineShift) || 0;
    const curveDeg = Number(resolvedTp.curve) || 0;
    const margin = resolvedTp.margin || {};
    const mTop = Math.max(0, Number(margin.top ?? 0));
    const mRight = Math.max(0, Number(margin.right ?? 0));
    const mBottom = Math.max(0, Number(margin.bottom ?? 0));
    const mLeft = Math.max(0, Number(margin.left ?? 0));
    const strokeExtra = (resolvedTp.outlineEnabled !== false && (resolvedTp.strokeWidth || 0) > 0) ? (resolvedTp.strokeWidth || 0) * 2 : 0;
    const padLeft = mLeft;
    const padRight = mRight;
    const padTop = mTop;
    const padBottom = mBottom;

    const fontEpoch = this._fontCacheEpoch || 1;
    const measureSig = `f${fontEpoch}|${baseTp.text || ''}|${baseTp.textCase || ''}|${baseTp._rev || 0}|${fontSpec}|${lineHeight}|${letterSpacing}|${wordSpacing}|${baselineShift}|${curveDeg}|${mTop},${mRight},${mBottom},${mLeft}|${strokeExtra}`;
    if (!this._charMeasureCache) this._charMeasureCache = new Map();
    let mCached = this._getLruEntry(this._charMeasureCache, layer.id);
    if (!mCached || mCached.sig !== measureSig) {
      const lines = this._formatRichTextLines(baseTp);
      const unitLayout = this._extractTextUnitLayout(lines);
      let w = 32;
      let h = 32;
      let visualMidOffset = 0;
      if (unitLayout.charCount > 0) {
        const mCtx = this._getGlyphMeasureCtx();
        mCtx.save();
        mCtx.font = fontSpec;
        mCtx.textBaseline = 'middle';
        const maxLineW = lines.reduce((acc, ln) => Math.max(acc, this._measureLineWithSpacing(mCtx, ln, letterSpacing, wordSpacing)), 20);
        const curvePadH = Math.abs(curveDeg) > 1 ? Math.round(maxLineW * Math.min(0.45, Math.abs(curveDeg) / 220)) : 0;
        w = Math.max(32, Math.ceil(maxLineW + strokeExtra + padLeft + padRight + 12));
        h = Math.max(32, Math.ceil(lines.length * lineHeight + strokeExtra + padTop + padBottom + curvePadH + Math.abs(baselineShift) * 2));
        layer.width = w;
        layer.height = h;
        const glyphMetrics = mCtx.measureText(lines[0] || 'Ag');
        const mAsc = Number.isFinite(glyphMetrics.actualBoundingBoxAscent) ? glyphMetrics.actualBoundingBoxAscent : fontSize * 0.36;
        const mDesc = Number.isFinite(glyphMetrics.actualBoundingBoxDescent) ? glyphMetrics.actualBoundingBoxDescent : fontSize * 0.36;
        visualMidOffset = (mAsc - mDesc) * 0.5;
        mCtx.restore();
      }
      if (this._charMeasureCache.size >= 48) {
        const oldest = this._charMeasureCache.keys().next().value;
        if (oldest !== undefined) this._charMeasureCache.delete(oldest);
      }
      mCached = { sig: measureSig, lines, unitLayout, w, h, visualMidOffset };
      this._charMeasureCache.set(layer.id, mCached);
    }

    const { lines, unitLayout, w, h, visualMidOffset } = mCached;
    if (unitLayout.charCount === 0) return null;
    const charAnim = KeyframeEngine.getTextCharAnimationState(layer, frame, unitLayout, project?.fps || 30);
    if (!charAnim?.active || !charAnim?.isAnimating) return null;

    const startY = -((lines.length - 1) * lineHeight) / 2 + visualMidOffset - baselineShift;
    const xOffset = (resolvedTp.align === 'left' || resolvedTp.align === 'justify')
      ? (-w / 2 + padLeft)
      : resolvedTp.align === 'right'
        ? (w / 2 - padRight)
        : 0;
    const justifyW = resolvedTp.align === 'justify' ? Math.max(20, w - padLeft - padRight) : 0;
    const resolvedTextColor = animColor || resolvedTp.color || '#FFFFFF';

    const cachedEntry = this._computeCharTextLayoutAndSprites(
      layer,
      resolvedTp,
      resolvedTextColor,
      lines,
      w,
      h,
      fontSpec,
      xOffset,
      startY,
      lineHeight,
      letterSpacing,
      wordSpacing,
      curveDeg,
      true,
      justifyW
    );
    if (!cachedEntry?.glyphs?.length || !cachedEntry?.spriteMap?.size) return null;

      let atlasEntry = this._getLruEntry(this._charAtlasCache, layer.id);
      if (!atlasEntry || atlasEntry.sig !== cachedEntry.sig) {
      const gutter = 2;
      const maxDim = 2048;
      let curX = gutter;
      let curY = gutter;
      let rowH = 0;
      let neededW = 16;
      const placements = [];
      for (const [chStr, sp] of cachedEntry.spriteMap.entries()) {
        if (sp.gw + gutter * 2 > maxDim || sp.gh + gutter * 2 > maxDim) return null;
        if (curX + sp.gw + gutter > maxDim) {
          curX = gutter;
          curY += rowH + gutter;
          rowH = 0;
        }
        if (curY + sp.gh + gutter > maxDim) return null;
        placements.push({ chStr, sp, x: curX, y: curY });
        neededW = Math.max(neededW, curX + sp.gw + gutter);
        rowH = Math.max(rowH, sp.gh);
        curX += sp.gw + gutter;
      }
      const atlasW = Math.min(maxDim, Math.max(16, (neededW + 3) & ~1));
      const atlasH = Math.min(maxDim, Math.max(16, (curY + rowH + gutter + 3) & ~1));
      const atlasCanvas = atlasEntry?.atlasCanvas || document.createElement('canvas');
      if (atlasCanvas.width !== atlasW || atlasCanvas.height !== atlasH) {
        atlasCanvas.width = atlasW;
        atlasCanvas.height = atlasH;
      }
      const aCtx = atlasCanvas.getContext('2d');
      aCtx.clearRect(0, 0, atlasW, atlasH);
      const uvMap = new Map();
      for (let i = 0; i < placements.length; i++) {
        const pl = placements[i];
        aCtx.drawImage(pl.sp.canvas, pl.x, pl.y);
        uvMap.set(pl.chStr, [
          pl.x / atlasW,
          pl.y / atlasH,
          pl.sp.gw / atlasW,
          pl.sp.gh / atlasH
        ]);
      }
      const nextToken = this._nextNativeTexToken();
      atlasEntry = { sig: cachedEntry.sig, atlasCanvas, uvMap, token: nextToken };
      this._setLruEntry(this._charAtlasCache, layer.id, atlasEntry, 16, (oldAtlas) => this._releaseCanvas(oldAtlas?.atlasCanvas));
    }

    const baseModel = Mat4.identity();
    if (pose.pTf) {
      Mat4.translateInPlace(baseModel, pose.pTf.x, -pose.pTf.y, isFlat2DPreview ? 0 : (pose.pTf.z || 0));
      Mat4.rotateZInPlace(baseModel, (-pose.pTf.rotation * Math.PI) / 180);
      if (!isFlat2DPreview) {
        Mat4.rotateXInPlace(baseModel, ((pose.pTf.rotX || 0) * Math.PI) / 180);
        Mat4.rotateYInPlace(baseModel, ((pose.pTf.rotY || 0) * Math.PI) / 180);
      }
      Mat4.scaleInPlace(baseModel, pose.pTf.scaleX, pose.pTf.scaleY, 1);
    }
    const flipSX = layer.flipX ? -1 : 1;
    const flipSY = layer.flipY ? -1 : 1;
    Mat4.translateInPlace(baseModel, pose.tf.x + pose.trState.dx, -(pose.tf.y + pose.trState.dy), isFlat2DPreview ? 0 : (pose.tf.z || 0));
    Mat4.rotateZInPlace(baseModel, (-(pose.tf.rotation + (pose.trState.rotDelta || 0)) * Math.PI) / 180);
    if (!isFlat2DPreview) {
      Mat4.rotateXInPlace(baseModel, ((pose.tf.rotX || 0) * Math.PI) / 180);
      Mat4.rotateYInPlace(baseModel, ((pose.tf.rotY || 0) * Math.PI) / 180);
    }
    Mat4.scaleInPlace(baseModel, pose.tf.scaleX * pose.trState.scaleMul * flipSX, pose.tf.scaleY * pose.trState.scaleMul * flipSY, 1);
    Mat4.translateInPlace(baseModel, -pose.tf.anchorX, pose.tf.anchorY, 0);

    const glyphModel = new Float32Array(16);
    const glyphVm = new Float32Array(16);
    const glyphMvp = new Float32Array(16);
    const particles = [];
    for (let i = 0; i < cachedEntry.glyphs.length; i++) {
      const g = cachedEntry.glyphs[i];
      const sp = cachedEntry.spriteMap.get(g.chStr);
      const uvRect = atlasEntry.uvMap.get(g.chStr);
      if (!sp || !uvRect) continue;
      const d = charAnim.getCharDelta(g.glyphIdx);
      const alpha = pose.alpha * Math.max(0, Math.min(1, d.opMul));
      if (!Number.isFinite(alpha) || alpha <= 0.004) continue;

      Mat4.copyInto(glyphModel, baseModel);
      Mat4.translateInPlace(glyphModel, g.gx + d.dx, -(g.gy + d.dy), isFlat2DPreview ? 0 : (d.dz || 0));
      const totalRotZ = g.baseTheta + (d.dRot * Math.PI) / 180;
      if (Math.abs(totalRotZ) > 1e-4) {
        Mat4.rotateZInPlace(glyphModel, -totalRotZ);
      }
      let sx = d.sxMul;
      let sy = d.syMul;
      if (!isFlat2DPreview) {
        if (Math.abs(d.dRotX) > 1e-3) Mat4.rotateXInPlace(glyphModel, (d.dRotX * Math.PI) / 180);
        if (Math.abs(d.dRotY) > 1e-3) Mat4.rotateYInPlace(glyphModel, (d.dRotY * Math.PI) / 180);
      } else {
        const cosX = Math.cos((d.dRotX * Math.PI) / 180);
        const cosY = Math.cos((d.dRotY * Math.PI) / 180);
        sx *= Math.abs(cosY) < 0.05 ? (cosY >= 0 ? 0.05 : -0.05) : cosY;
        sy *= Math.abs(cosX) < 0.05 ? (cosX >= 0 ? 0.05 : -0.05) : cosX;
      }
      Mat4.scaleInPlace(glyphModel, sx * (sp.logicalGw || sp.gw), sy * (sp.logicalGh || sp.gh), 1);
      Mat4.multiplyInto(glyphVm, viewMat, glyphModel);
      Mat4.multiplyInto(glyphMvp, projMat, glyphVm);
      particles.push({
        mvp: Array.from(glyphMvp),
        alpha,
        uvRect
      });
    }

    return { atlasCanvas: atlasEntry.atlasCanvas, token: `${atlasEntry.token}`, particles };
  }

  getOrRasterizeVectorLayer(layer, frame = 0, isExport = false) {
    let w = layer.type === 'text' ? 0 : Math.max(2, Math.ceil(layer.width || 300));
    let h = layer.type === 'text' ? 0 : Math.max(2, Math.ceil(layer.height || 200));
    const rasterScale = isExport ? 1 : Math.max(0.4, Math.min(1, Number(this.vectorRasterScale) || 1));
    const ts = (layer.type === 'text' && layer.textProps)
      ? KeyframeEngine.resolveTextStyleAtFrame(layer, frame)
      : null;
    const animColor = ts
      ? ts.color
      : layer.type === 'shape' && layer.shapeProps
        ? KeyframeEngine.getColorAtFrame(layer, frame, layer.shapeProps.fillColor || '#7C4DFF')
        : null;

    let lines = [];
    let totalVisibleGlyphs = 0;
    let charAnim = null;
    if (layer.type === 'text' && layer.textProps) {
      lines = this._formatRichTextLines(layer.textProps);
      const unitLayout = this._extractTextUnitLayout(lines);
      totalVisibleGlyphs = unitLayout.charCount;
      if (GsapMotionEngine.isUnitTextAnimation(layer) && totalVisibleGlyphs > 0) {
        charAnim = KeyframeEngine.getTextCharAnimationState(layer, frame, unitLayout, this._activeProjectRef?.fps || 30);
      }
    }
    const charAnimActive = Boolean(charAnim?.active && charAnim?.isAnimating);
    const charSubFrame = charAnimActive
      ? (isExport
          ? (Math.round(frame * 2) / 2)
          : (this.isPlaybackActive && this.previewQuality === 'low'
              ? Math.round(frame / 2) * 2
              : Math.round(frame)))
      : null;
    let charEaseSig = '';
    if (charAnimActive && layer.keyframes) {
      for (const prop of ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'rotX', 'rotY', 'opacity']) {
        const arr = layer.keyframes[prop];
        if (!Array.isArray(arr) || arr.length === 0) continue;
        for (let ki = 0; ki < arr.length; ki++) {
          const k = arr[ki];
          if (k.presetTag) charEaseSig += `${prop}:${k.frame}:${k.value}:${k.presetTag}:${k.easing || ''}:${k.bezier ? k.bezier.join(',') : ''};`;
        }
      }
    }

    const hasTimeVaryingFx = Boolean(
      ts && (ts.fxTextDisplacement > 0.2 || ts.fxStrokeDisplacement > 0.2 || ts.fxTextWave > 0.2 || ts.fxStrokeWave > 0.2)
    );
    const fxSubFrame = hasTimeVaryingFx
      ? (!isExport ? Math.round(frame) : (Math.round(frame * 2) / 2))
      : 0;

    let key = `f${this._fontCacheEpoch || 1}|${layer.type}|${w}|${h}|${rasterScale}|${animColor || ''}|${fxSubFrame}`;
    if (ts) {
      key += `|ts:${ts.fontSize},${ts.fontWeight},${ts.letterSpacing},${ts.wordSpacing},${ts.lineHeight},${ts.baselineShift},${ts.outlineEnabled ? 1 : 0},${ts.strokeWidth},${ts.strokeColor},${ts.strokeOpacity},${ts.strokeBlur},${ts.strokeGlow},${ts.strokeGradientEnabled ? 1 : 0},${ts.strokeGradientColor2},${ts.strokeGradientAngle},${ts.gradientEnabled ? 1 : 0},${ts.gradientColor2},${ts.gradientAngle},${ts.color},${ts.textFillOpacity},${ts.textBlur},${ts.textGlow},${ts.glowEnabled ? 1 : 0},${ts.glowColor},${ts.glowRadius},${ts.shadowEnabled ? 1 : 0},${ts.shadowColorRgba},${ts.shadowBlur},${ts.shadowOffsetX},${ts.shadowOffsetY},${ts.textShadowBlur},${ts.strokeShadowBlur},${ts.fxTextGlow},${ts.fxStrokeGlow},${ts.fxTextMotionBlur},${ts.fxStrokeMotionBlur},${ts.fxTextRgbSplit},${ts.fxStrokeRgbSplit},${ts.fxTextDisplacement},${ts.fxStrokeDisplacement},${ts.fxTextWave},${ts.fxStrokeWave}`;
    }
    if (layer.textProps) {
      const tp = layer.textProps;
      const m = tp.margin || {};
      key += `|tp:${tp.text || ''}|${tp.fontFamily || ''}|${tp.fontFallback || ''}|${tp.fontSize || ''}|${tp.fontWeight || ''}|${tp.italic ? 1 : 0}|${tp.underline ? 1 : 0}|${tp.align || ''}|${tp.textCase || ''}|${tp.color || ''}|${tp.gradientEnabled ? 1 : 0}|${tp.gradientColor2 || ''}|${tp.gradientAngle ?? 135}|${tp.outlineEnabled !== false ? 1 : 0}|${tp.strokeWidth || 0}|${tp.strokeColor || ''}|${tp.strokeGradientEnabled ? 1 : 0}|${tp.strokeGradientColor2 || ''}|${tp.strokeGradientAngle ?? 135}|${tp.letterSpacing || 0}|${tp.wordSpacing || 0}|${tp.lineHeight || ''}|${tp.baselineShift || 0}|${tp.curve || 0}|${tp.bgEnabled ? 1 : 0}|${tp.bgColor || ''}|${tp.bgOpacity ?? ''}|${tp.bgPadding ?? ''}|${tp.bgRadius ?? ''}|${tp.bgStrokeWidth || 0}|${tp.bgStrokeColor || ''}|${tp.shadowEnabled !== false ? 1 : 0}|${tp.shadowBlur || 0}|${tp.shadowColor || ''}|${tp.shadowOpacity ?? ''}|${tp.shadowDistance ?? ''}|${tp.shadowAngle ?? ''}|${tp.shadowOffsetX || 0}|${tp.shadowOffsetY ?? ''}|${tp.glowEnabled ? 1 : 0}|${tp.glowColor || ''}|${tp.glowIntensity || 0}|${tp.glowRadius || 24}|${m.top ?? 0},${m.right ?? 0},${m.bottom ?? 0},${m.left ?? 0}|${tp._rev || 0}`;
    }
    if (layer.shapeProps) {
      const sp = layer.shapeProps;
      key += `|sp:${sp.shapeType || ''}|${sp.fillColor || ''}|${sp.strokeColor || ''}|${sp.strokeWidth || 0}|${sp.cornerRadius || 0}`;
    }
    key += charAnimActive
      ? `|ca:${charSubFrame}|${layer.textAnimUnit || 'sentence'}|${layer.presetInId || ''}|${layer.presetOutId || ''}|${layer.presetComboId || ''}|${layer.presetInDurFrames || 0}|${layer.presetOutDurFrames || 0}|${layer.presetComboDurFrames || 0}|${charEaseSig}`
      : '|static';
    const rasterCacheKey = charAnimActive ? `${layer.id}__charfb` : layer.id;
    const cached = this.rasterCache.get(rasterCacheKey);
    if (cached && cached.key === key) return cached.canvas;

    const extraFxPad = ts
      ? Math.min(
          140,
          Math.ceil(
            Math.max(ts.textBlur, ts.strokeBlur) * 1.5 +
            Math.max(ts.textGlow, ts.strokeGlow, ts.fxTextGlow, ts.fxStrokeGlow) * 0.45 +
            (ts.glowEnabled ? (ts.glowRadius || 24) * 0.9 : 0) +
            (ts.shadowEnabled ? (Math.max(ts.shadowBlur, ts.textShadowBlur, ts.strokeShadowBlur) * 1.35 + Math.abs(ts.shadowDistance || 0)) : 0) +
            Math.max(ts.fxTextRgbSplit, ts.fxStrokeRgbSplit, ts.fxTextDisplacement, ts.fxStrokeDisplacement, ts.fxTextWave, ts.fxStrokeWave) * 0.3 +
            Math.max(ts.fxTextMotionBlur, ts.fxStrokeMotionBlur) * 0.2
          )
        )
      : 0;
    const padX = (charAnimActive ? (charAnim.maxPadX || 56) : 56) + extraFxPad;
    const padY = (charAnimActive ? (charAnim.maxPadY || 56) : 56) + extraFxPad;
    const c = cached?.canvas || document.createElement('canvas');
    const ctx = c.getContext('2d');

    let fontSize = 64;
    let lineHeight = 72;
    let bgPad = 0;
    let padLeft = 0;
    let padRight = 0;
    let padTop = 0;
    let padBottom = 0;
    let letterSpacing = 0;
    let wordSpacing = 0;
    let baselineShift = 0;
    let curveDeg = 0;
    let fontSpec = '700 64px sans-serif';
    let resolvedTp = layer.textProps;
    if (layer.type === 'text' && layer.textProps) {
      const baseTp = layer.textProps;
      resolvedTp = ts
        ? {
            ...baseTp,
            fontSize: ts.fontSize,
            fontWeight: String(ts.fontWeight),
            letterSpacing: ts.letterSpacing,
            wordSpacing: ts.wordSpacing,
            lineHeight: ts.lineHeight,
            baselineShift: ts.baselineShift,
            outlineEnabled: ts.outlineEnabled,
            strokeWidth: ts.strokeWidth,
            strokeColor: ts.strokeColor,
            strokeOpacity: ts.strokeOpacity,
            strokeBlur: ts.strokeBlur,
            strokeGlow: ts.strokeGlow,
            strokeGradientEnabled: ts.strokeGradientEnabled,
            strokeGradientColor2: ts.strokeGradientColor2,
            strokeGradientAngle: ts.strokeGradientAngle,
            gradientEnabled: ts.gradientEnabled,
            gradientColor2: ts.gradientColor2,
            gradientAngle: ts.gradientAngle,
            color: ts.color,
            textFillOpacity: ts.textFillOpacity,
            textBlur: ts.textBlur,
            textGlow: ts.textGlow,
            shadowEnabled: ts.shadowEnabled,
            shadowOpacity: ts.shadowOpacity,
            shadowColor: ts.shadowColorRgba,
            shadowBlur: ts.shadowBlur,
            shadowOffsetX: ts.shadowOffsetX,
            shadowOffsetY: ts.shadowOffsetY,
            glowEnabled: ts.glowEnabled,
            glowColor: ts.glowColor,
            glowIntensity: ts.glowIntensity,
            glowRadius: ts.glowRadius
          }
        : baseTp;
      fontSize = resolvedTp.fontSize || 64;
      fontSpec = this._buildCanvasFontString(resolvedTp);
      ctx.font = fontSpec;
      lineHeight = fontSize * (Number(resolvedTp.lineHeight) || 1.18);
      letterSpacing = Number(resolvedTp.letterSpacing) || 0;
      wordSpacing = Number(resolvedTp.wordSpacing) || 0;
      baselineShift = Number(resolvedTp.baselineShift) || 0;
      curveDeg = Number(resolvedTp.curve) || 0;
      const margin = resolvedTp.margin || {};
      const mTop = Math.max(0, Number(margin.top ?? 0));
      const mRight = Math.max(0, Number(margin.right ?? 0));
      const mBottom = Math.max(0, Number(margin.bottom ?? 0));
      const mLeft = Math.max(0, Number(margin.left ?? 0));
      const strokeExtra = (resolvedTp.outlineEnabled !== false && (resolvedTp.strokeWidth || 0) > 0) ? (resolvedTp.strokeWidth || 0) * 2 : 0;
      const bgStrokeExtra = resolvedTp.bgEnabled ? Math.max(0, Number(resolvedTp.bgStrokeWidth) || 0) * 2 : 0;
      bgPad = resolvedTp.bgEnabled ? Math.max(4, Number(resolvedTp.bgPadding ?? 20)) : 0;
      padLeft = bgPad + mLeft;
      padRight = bgPad + mRight;
      padTop = Math.round(bgPad * 0.7) + mTop;
      padBottom = Math.round(bgPad * 0.7) + mBottom;
      const maxLineW = lines.reduce((acc, ln) => Math.max(acc, this._measureLineWithSpacing(ctx, ln, letterSpacing, wordSpacing)), 20);
      const curvePadH = Math.abs(curveDeg) > 1 ? Math.round(maxLineW * Math.min(0.45, Math.abs(curveDeg) / 220)) : 0;
      w = Math.max(32, Math.ceil(maxLineW + strokeExtra + bgStrokeExtra + padLeft + padRight + 12));
      h = Math.max(32, Math.ceil(lines.length * lineHeight + strokeExtra + bgStrokeExtra + padTop + padBottom + curvePadH + Math.abs(baselineShift) * 2));
      layer.width = w;
      layer.height = h;
    }

    const cw = w + padX * 2;
    const ch = h + padY * 2;
    const maxCanvasSide = isExport
      ? 2560
      : (this.previewQuality === 'low' ? 1024 : (this.previewQuality === 'good' ? 1440 : 1920));
    const downScale = Math.min(1, maxCanvasSide / Math.max(1, cw, ch));
    const pixelW = Math.max(2, Math.round(cw * downScale));
    const pixelH = Math.max(2, Math.round(ch * downScale));
    if (c.width !== pixelW || c.height !== pixelH) {
      c.width = pixelW;
      c.height = pixelH;
    }
    ctx.clearRect(0, 0, pixelW, pixelH);
    ctx.save();
    ctx.translate(pixelW / 2, pixelH / 2);
    if (downScale < 0.9999) {
      ctx.scale(downScale, downScale);
    }

    if (layer.type === 'text' && resolvedTp) {
      const tp = resolvedTp;
      if (tp.bgEnabled) {
        let bgOpMul = 1;
        if (charAnimActive && totalVisibleGlyphs > 0) {
          let sumOp = 0;
          for (let gi = 0; gi < totalVisibleGlyphs; gi++) {
            sumOp += charAnim.getCharDelta(gi).opMul;
          }
          bgOpMul = sumOp / totalVisibleGlyphs;
        }
        if (bgOpMul > 0.005) {
          ctx.save();
          ctx.globalAlpha = (tp.bgOpacity ?? 0.78) * bgOpMul;
          ctx.fillStyle = tp.bgColor || '#0B0E14';
          const rad = Math.min(Number(tp.bgRadius ?? 16), w / 2, h / 2);
          this.roundRectPath(ctx, -w / 2, -h / 2, w, h, Math.max(0, rad));
          ctx.fill();
          if ((Number(tp.bgStrokeWidth) || 0) > 0) {
            ctx.strokeStyle = tp.bgStrokeColor || '#A3FF12';
            ctx.lineWidth = Number(tp.bgStrokeWidth) || 2;
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      const resolvedTextColor = animColor || tp.color || '#FFFFFF';
      ctx.save();
      ctx.font = fontSpec;
      ctx.textBaseline = 'middle';
      const glyphMetrics = ctx.measureText(lines[0] || 'Ag');
      const mAsc = Number.isFinite(glyphMetrics.actualBoundingBoxAscent) ? glyphMetrics.actualBoundingBoxAscent : fontSize * 0.36;
      const mDesc = Number.isFinite(glyphMetrics.actualBoundingBoxDescent) ? glyphMetrics.actualBoundingBoxDescent : fontSize * 0.36;
      const visualMidOffset = (mAsc - mDesc) * 0.5;
      ctx.restore();
      const bgPadShiftY = tp.bgEnabled ? (padTop - padBottom) * 0.5 : 0;
      const bgPadShiftX = tp.bgEnabled ? (padLeft - padRight) * 0.5 : 0;
      const startY = -((lines.length - 1) * lineHeight) / 2 + visualMidOffset + bgPadShiftY - baselineShift;
      const xOffset = (tp.align === 'left' || tp.align === 'justify')
        ? (-w / 2 + padLeft)
        : tp.align === 'right'
          ? (w / 2 - padRight)
          : bgPadShiftX;
      const justifyW = tp.align === 'justify' ? Math.max(20, w - padLeft - padRight) : 0;

      const computeGradEndpoints = (angleDeg = 135) => {
        const rad = (Number(angleDeg) * Math.PI) / 180;
        const dx = Math.cos(rad) * w * 0.45;
        const dy = Math.sin(rad) * h * 0.45;
        return [-dx, -dy, dx, dy];
      };

      const drawTextGeometryPass = (tCtx, { drawStroke = true, drawFill = true, shadowVal = tp.shadowBlur || 0 }) => {
        tCtx.save();
        tCtx.font = fontSpec;
        tCtx.textAlign = tp.align === 'justify' ? 'left' : (tp.align || 'center');
        tCtx.textBaseline = 'middle';
        tCtx.lineJoin = 'round';
        const shEnabled = tp.shadowEnabled !== undefined
          ? Boolean(tp.shadowEnabled)
          : ((shadowVal || 0) > 0 || (tp.shadowOffsetX || 0) !== 0 || (tp.shadowOffsetY || 0) !== 0);
        if (shEnabled && ((shadowVal || 0) > 0 || (tp.shadowOffsetX || 0) !== 0 || (tp.shadowOffsetY || 0) !== 0)) {
          tCtx.shadowColor = tp.shadowColor || 'rgba(0,0,0,0.6)';
          tCtx.shadowBlur = Number(shadowVal) || 0;
          tCtx.shadowOffsetX = Number(tp.shadowOffsetX) || 0;
          tCtx.shadowOffsetY = Number(tp.shadowOffsetY ?? 3);
        }

        const strokeActive = (tp.outlineEnabled !== false) && (tp.strokeWidth || 0) > 0;
        let fillPaint = resolvedTextColor;
        if (tp.gradientEnabled) {
          const [gx0, gy0, gx1, gy1] = computeGradEndpoints(tp.gradientAngle ?? 135);
          const grad = tCtx.createLinearGradient(gx0, gy0, gx1, gy1);
          grad.addColorStop(0, resolvedTextColor);
          grad.addColorStop(1, tp.gradientColor2 || '#A3FF12');
          fillPaint = grad;
        }
        let strokePaint = tp.strokeColor || '#A3FF12';
        if (tp.strokeGradientEnabled) {
          const [sx0, sy0, sx1, sy1] = computeGradEndpoints(tp.strokeGradientAngle ?? 135);
          const sGrad = tCtx.createLinearGradient(sx0, sy0, sx1, sy1);
          sGrad.addColorStop(0, tp.strokeColor || '#A3FF12');
          sGrad.addColorStop(1, tp.strokeGradientColor2 || '#7C4DFF');
          strokePaint = sGrad;
        }

        const createGlyphLocalGradient = (gx, gy, theta, c0, c1, gradAngleDeg = 135) => {
          const cos = Math.cos(theta);
          const sin = Math.sin(theta);
          const [ex0, ey0, ex1, ey1] = computeGradEndpoints(gradAngleDeg);
          const x0g = ex0 - gx;
          const y0g = ey0 - gy;
          const x1g = ex1 - gx;
          const y1g = ey1 - gy;
          const g = tCtx.createLinearGradient(
            x0g * cos + y0g * sin,
            -x0g * sin + y0g * cos,
            x1g * cos + y1g * sin,
            -x1g * sin + y1g * cos
          );
          g.addColorStop(0, c0);
          g.addColorStop(1, c1);
          return g;
        };

        if (charAnimActive) {
          if (drawStroke && drawFill && !tp.gradientEnabled && !tp.strokeGradientEnabled) {
            const glyphEntry = this._computeCharTextLayoutAndSprites(
              layer,
              tp,
              resolvedTextColor,
              lines,
              w,
              h,
              fontSpec,
              xOffset,
              startY,
              lineHeight,
              letterSpacing,
              wordSpacing,
              curveDeg,
              true,
              justifyW
            );
            tCtx.shadowBlur = 0;
            tCtx.shadowOffsetX = 0;
            tCtx.shadowOffsetY = 0;
            for (let gi = 0; gi < glyphEntry.glyphs.length; gi++) {
              const g = glyphEntry.glyphs[gi];
              const d = charAnim.getCharDelta(g.glyphIdx);
              if (d.opMul <= 0.004) continue;
              const sp = glyphEntry.spriteMap.get(g.chStr);
              if (!sp) continue;
              const cosX = Math.cos((d.dRotX * Math.PI) / 180);
              const cosY = Math.cos((d.dRotY * Math.PI) / 180);
              const sx = d.sxMul * (Math.abs(cosY) < 0.05 ? (cosY >= 0 ? 0.05 : -0.05) : cosY);
              const sy = d.syMul * (Math.abs(cosX) < 0.05 ? (cosX >= 0 ? 0.05 : -0.05) : cosX);
              tCtx.save();
              tCtx.globalAlpha *= Math.max(0, Math.min(1, d.opMul));
              tCtx.translate(g.gx + d.dx, g.gy + d.dy);
              const totalRot = g.baseTheta + (d.dRot * Math.PI) / 180;
              if (Math.abs(totalRot) > 1e-4) tCtx.rotate(totalRot);
              if (Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4) tCtx.scale(sx, sy);
              tCtx.drawImage(
                sp.canvas,
                -(sp.logicalCx ?? sp.cx),
                -(sp.logicalCy ?? sp.cy),
                sp.logicalGw || sp.gw,
                sp.logicalGh || sp.gh
              );
              tCtx.restore();
            }
          } else {
          let glyphCursor = 0;
          const align = tp.align || 'center';
          const drawAnimatedGlyph = (chStr, gx, gy, baseTheta = 0, chW = 0) => {
            const isWs = /\s/.test(chStr);
            if (isWs) return;
            const d = charAnim.getCharDelta(glyphCursor++);
            if (d.opMul <= 0.004) return;
            const cosX = Math.cos((d.dRotX * Math.PI) / 180);
            const cosY = Math.cos((d.dRotY * Math.PI) / 180);
            const sx = d.sxMul * (Math.abs(cosY) < 0.05 ? (cosY >= 0 ? 0.05 : -0.05) : cosY);
            const sy = d.syMul * (Math.abs(cosX) < 0.05 ? (cosX >= 0 ? 0.05 : -0.05) : cosX);
            tCtx.save();
            tCtx.globalAlpha *= Math.max(0, Math.min(1, d.opMul));
            tCtx.translate(gx + d.dx, gy + d.dy);
            const totalRot = baseTheta + (d.dRot * Math.PI) / 180;
            if (Math.abs(totalRot) > 1e-4) tCtx.rotate(totalRot);
            if (Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4) tCtx.scale(sx, sy);
            tCtx.textAlign = 'center';
            if (drawStroke && strokeActive) {
              tCtx.lineWidth = tp.strokeWidth;
              if (tp.strokeGradientEnabled) {
                tCtx.strokeStyle = createGlyphLocalGradient(
                  gx + d.dx,
                  gy + d.dy,
                  totalRot,
                  tp.strokeColor || '#A3FF12',
                  tp.strokeGradientColor2 || '#7C4DFF',
                  tp.strokeGradientAngle ?? 135
                );
              } else {
                tCtx.strokeStyle = strokePaint;
              }
              tCtx.strokeText(chStr, 0, 0);
            }
            if (drawFill) {
              if (tp.gradientEnabled) {
                tCtx.fillStyle = createGlyphLocalGradient(
                  gx + d.dx,
                  gy + d.dy,
                  totalRot,
                  resolvedTextColor,
                  tp.gradientColor2 || '#A3FF12',
                  tp.gradientAngle ?? 135
                );
              } else {
                tCtx.fillStyle = fillPaint;
              }
              tCtx.fillText(chStr, 0, 0);
              if (tp.underline && chW > 1) {
                tCtx.strokeStyle = tCtx.fillStyle;
                tCtx.lineWidth = Math.max(2, Math.round(fontSize * 0.065));
                tCtx.beginPath();
                tCtx.moveTo(-chW * 0.5, fontSize * 0.44);
                tCtx.lineTo(chW * 0.5, fontSize * 0.44);
                tCtx.stroke();
              }
            }
            tCtx.restore();
          };

          if (Math.abs(curveDeg) > 1) {
            const absArc = (Math.min(170, Math.abs(curveDeg)) * Math.PI) / 180;
            const sign = curveDeg >= 0 ? 1 : -1;
            lines.forEach((line, idx) => {
              const ly = startY + idx * lineHeight;
              const lineW = Math.max(20, this._measureLineWithSpacing(tCtx, line, letterSpacing, wordSpacing));
              const radius = Math.max(60, lineW / Math.max(0.08, absArc));
              let adv = -lineW / 2;
              for (let i = 0; i < line.length; i++) {
                const chStr = line[i];
                const chW = tCtx.measureText(chStr).width;
                const midS = adv + chW * 0.5;
                const theta = (midS / radius) * sign;
                const gx = Math.sin(theta) * radius;
                const gy = ly + (radius - Math.cos(theta) * radius) * sign;
                drawAnimatedGlyph(chStr, gx, gy, theta, chW);
                adv += chW + (chStr === ' ' ? wordSpacing : 0) + letterSpacing;
              }
            });
          } else {
            lines.forEach((rawLn, idx) => {
              const ly = startY + idx * lineHeight;
              const jInfo = align === 'justify'
                ? this._getJustifyLineInfo(tCtx, lines, idx, justifyW, letterSpacing, wordSpacing)
                : { line: rawLn, extraWordGap: 0, isJustified: false };
              const line = jInfo.line;
              const lineW = this._measureLineWithSpacing(tCtx, line, letterSpacing, wordSpacing);
              let cursorX = align === 'center' ? xOffset - lineW / 2 : align === 'right' ? xOffset - lineW : xOffset;
              for (let i = 0; i < line.length; i++) {
                const chStr = line[i];
                const chW = tCtx.measureText(chStr).width;
                const gx = cursorX + chW * 0.5;
                drawAnimatedGlyph(chStr, gx, ly, 0, chW);
                cursorX += chW + (chStr === ' ' ? (wordSpacing + jInfo.extraWordGap) : 0) + letterSpacing;
              }
            });
          }
          }
        } else if (Math.abs(curveDeg) > 1) {
          const absArc = (Math.min(170, Math.abs(curveDeg)) * Math.PI) / 180;
          const sign = curveDeg >= 0 ? 1 : -1;
          lines.forEach((line, idx) => {
            const ly = startY + idx * lineHeight;
            const lineW = Math.max(20, this._measureLineWithSpacing(tCtx, line, letterSpacing, wordSpacing));
            const radius = Math.max(60, lineW / Math.max(0.08, absArc));
            let adv = -lineW / 2;
            for (let i = 0; i < line.length; i++) {
              const chStr = line[i];
              const chW = tCtx.measureText(chStr).width;
              const midS = adv + chW * 0.5;
              const theta = (midS / radius) * sign;
              const gx = Math.sin(theta) * radius;
              const gy = ly + (radius - Math.cos(theta) * radius) * sign;
              tCtx.save();
              tCtx.translate(gx, gy);
              tCtx.rotate(theta);
              tCtx.textAlign = 'center';
              if (drawStroke && strokeActive) {
                tCtx.lineWidth = tp.strokeWidth;
                tCtx.strokeStyle = tp.strokeGradientEnabled
                  ? createGlyphLocalGradient(gx, gy, theta, tp.strokeColor || '#A3FF12', tp.strokeGradientColor2 || '#7C4DFF', tp.strokeGradientAngle ?? 135)
                  : strokePaint;
                tCtx.strokeText(chStr, 0, 0);
              }
              if (drawFill) {
                tCtx.fillStyle = tp.gradientEnabled
                  ? createGlyphLocalGradient(gx, gy, theta, resolvedTextColor, tp.gradientColor2 || '#A3FF12', tp.gradientAngle ?? 135)
                  : fillPaint;
                tCtx.fillText(chStr, 0, 0);
                if (tp.underline && chW > 1 && !/\s/.test(chStr)) {
                  tCtx.strokeStyle = tCtx.fillStyle;
                  tCtx.lineWidth = Math.max(2, Math.round(fontSize * 0.065));
                  tCtx.beginPath();
                  tCtx.moveTo(-chW * 0.5, fontSize * 0.44);
                  tCtx.lineTo(chW * 0.5, fontSize * 0.44);
                  tCtx.stroke();
                }
              }
              tCtx.restore();
              adv += chW + (chStr === ' ' ? wordSpacing : 0) + letterSpacing;
            }
          });
        } else {
          const curAlign = tp.align || 'center';
          lines.forEach((rawLn, idx) => {
            const ly = startY + idx * lineHeight;
            const jInfo = curAlign === 'justify'
              ? this._getJustifyLineInfo(tCtx, lines, idx, justifyW, letterSpacing, wordSpacing)
              : { line: rawLn, extraWordGap: 0, isJustified: false };
            const line = jInfo.line;
            const lineW = this._measureLineWithSpacing(tCtx, line, letterSpacing, wordSpacing);
            const useSpacingDraw = Boolean(letterSpacing || wordSpacing || jInfo.isJustified);
            if (drawStroke && strokeActive) {
              tCtx.lineWidth = tp.strokeWidth;
              tCtx.strokeStyle = strokePaint;
              if (useSpacingDraw) this._drawLineWithSpacing(tCtx, line, xOffset, ly, curAlign, letterSpacing, true, wordSpacing, jInfo.extraWordGap);
              else tCtx.strokeText(line, xOffset, ly);
            }
            if (drawFill) {
              tCtx.fillStyle = fillPaint;
              if (useSpacingDraw) this._drawLineWithSpacing(tCtx, line, xOffset, ly, curAlign, letterSpacing, false, wordSpacing, jInfo.extraWordGap);
              else tCtx.fillText(line, xOffset, ly);

              if (tp.underline && lineW > 2) {
                const uLeft = (curAlign === 'left' || curAlign === 'justify')
                  ? xOffset
                  : curAlign === 'right'
                    ? xOffset - lineW
                    : xOffset - lineW / 2;
                const uW = jInfo.isJustified ? justifyW : lineW;
                tCtx.save();
                tCtx.strokeStyle = fillPaint;
                tCtx.lineWidth = Math.max(2, Math.round(fontSize * 0.065));
                tCtx.beginPath();
                tCtx.moveTo(uLeft, ly + fontSize * 0.44);
                tCtx.lineTo(uLeft + uW, ly + fontSize * 0.44);
                tCtx.stroke();
                tCtx.restore();
              }
            }
          });
        }
        tCtx.restore();
      };

      const needsSplitPasses = Boolean(
        ts && (
          ts.textFillOpacity < 0.999 ||
          ts.strokeOpacity < 0.999 ||
          (ts.glowEnabled && ts.glowIntensity > 0.1) ||
          ts.textBlur > 0.05 ||
          ts.strokeBlur > 0.05 ||
          ts.textGlow > 0.1 ||
          ts.strokeGlow > 0.1 ||
          ts.fxTextGlow > 0.1 ||
          ts.fxStrokeGlow > 0.1 ||
          ts.fxTextMotionBlur > 0.5 ||
          ts.fxStrokeMotionBlur > 0.5 ||
          ts.fxTextRgbSplit > 0.2 ||
          ts.fxStrokeRgbSplit > 0.2 ||
          ts.fxTextDisplacement > 0.2 ||
          ts.fxStrokeDisplacement > 0.2 ||
          ts.fxTextWave > 0.2 ||
          ts.fxStrokeWave > 0.2 ||
          Math.abs(ts.textShadowBlur - ts.strokeShadowBlur) > 0.05
        )
      );

      if (!needsSplitPasses) {
        drawTextGeometryPass(ctx, { drawStroke: true, drawFill: true, shadowVal: tp.shadowBlur || 0 });
      } else {
        const timeSec = (frame - (layer.startFrame || 0)) / 30;
        if (tp.outlineEnabled !== false && (tp.strokeWidth || 0) > 0 && ts.strokeOpacity > 0.004) {
          if (!this._outlineScratch) this._outlineScratch = document.createElement('canvas');
          const oc = this._outlineScratch;
          if (oc.width !== pixelW || oc.height !== pixelH) { oc.width = pixelW; oc.height = pixelH; }
          const octx = oc.getContext('2d');
          octx.clearRect(0, 0, pixelW, pixelH);
          octx.save();
          octx.translate(pixelW / 2, pixelH / 2);
          if (downScale < 0.9999) octx.scale(downScale, downScale);
          drawTextGeometryPass(octx, { drawStroke: true, drawFill: false, shadowVal: ts.strokeShadowBlur });
          octx.restore();
          this._applyCanvasPassEffects(oc, {
            blur: ts.strokeBlur,
            glow: Math.max(ts.strokeGlow, ts.fxStrokeGlow),
            glowColor: ts.glowEnabled ? (ts.glowColor || ts.strokeColor || '#A3FF12') : (ts.strokeColor || '#A3FF12'),
            glowRadius: ts.glowRadius,
            motionBlur: ts.fxStrokeMotionBlur,
            rgbSplit: ts.fxStrokeRgbSplit,
            displacement: ts.fxStrokeDisplacement,
            wave: ts.fxStrokeWave,
            timeSec,
            isExport
          });
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = ts.strokeOpacity;
          ctx.drawImage(oc, 0, 0);
          ctx.restore();
        }
        if (ts.textFillOpacity > 0.004) {
          if (!this._fillScratch) this._fillScratch = document.createElement('canvas');
          const fc = this._fillScratch;
          if (fc.width !== pixelW || fc.height !== pixelH) { fc.width = pixelW; fc.height = pixelH; }
          const fctx = fc.getContext('2d');
          fctx.clearRect(0, 0, pixelW, pixelH);
          fctx.save();
          fctx.translate(pixelW / 2, pixelH / 2);
          if (downScale < 0.9999) fctx.scale(downScale, downScale);
          drawTextGeometryPass(fctx, { drawStroke: false, drawFill: true, shadowVal: ts.textShadowBlur });
          fctx.restore();
          this._applyCanvasPassEffects(fc, {
            blur: ts.textBlur,
            glow: Math.max(ts.textGlow, ts.fxTextGlow, ts.glowEnabled ? ts.glowIntensity : 0),
            glowColor: ts.glowEnabled ? (ts.glowColor || ts.color || '#A3FF12') : (ts.color || '#FFFFFF'),
            glowRadius: ts.glowRadius,
            motionBlur: ts.fxTextMotionBlur,
            rgbSplit: ts.fxTextRgbSplit,
            displacement: ts.fxTextDisplacement,
            wave: ts.fxTextWave,
            timeSec,
            isExport
          });
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = ts.textFillOpacity;
          ctx.drawImage(fc, 0, 0);
          ctx.restore();
        }
      }
    } else if (layer.type === 'shape' && layer.shapeProps) {
      const sp = layer.shapeProps;
      const resolvedShapeFill = animColor || sp.fillColor || '#7C4DFF';
      ctx.fillStyle = resolvedShapeFill;
      ctx.strokeStyle = sp.strokeColor || '#A3FF12';
      ctx.lineWidth = sp.strokeWidth || 0;
      if (sp.shapeType === 'circle') {
        const r = Math.min(w, h) / 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        if (sp.strokeWidth > 0) ctx.stroke();
      } else if (sp.shapeType === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        if (sp.strokeWidth > 0) ctx.stroke();
      } else if (sp.shapeType === 'line') {
        ctx.beginPath();
        ctx.moveTo(-w / 2, 0);
        ctx.lineTo(w / 2, 0);
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2, sp.strokeWidth || 8);
        ctx.strokeStyle = layer.keyframes?.color?.length ? resolvedShapeFill : (sp.strokeColor || resolvedShapeFill || '#A3FF12');
        ctx.stroke();
      } else {
        const rad = Math.min(sp.cornerRadius || 0, w / 2, h / 2);
        this.roundRectPath(ctx, -w / 2, -h / 2, w, h, rad);
        ctx.fill();
        if (sp.strokeWidth > 0) ctx.stroke();
      }
    }

    ctx.restore();
    c._mfVersion = this._nextNativeTexToken();
    c._mfLogicalW = cw;
    c._mfLogicalH = ch;
    c._mfCharAnimActive = charAnimActive;
    this._setLruEntry(this.rasterCache, rasterCacheKey, { key, canvas: c, drawW: cw, drawH: ch, contentW: w, contentH: h }, 48, (oldEntry) => this._releaseCanvas(oldEntry?.canvas));
    return c;
  }

  roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  _getMissingMediaCanvas(layer, item) {
    if (!this._missingMediaCanvasCache) this._missingMediaCanvasCache = new Map();
    const key = `${item?.id || layer?.id || 'missing'}_${item?.name || layer?.name || ''}`;
    const existing = this._getLruEntry(this._missingMediaCanvasCache, key);
    if (existing) return existing;
    if (typeof document === 'undefined') return null;

    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 180;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1f1610';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.setLineDash?.([10, 6]);
      ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
      ctx.setLineDash?.([]);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('File Media Hilang', c.width / 2, c.height / 2 - 16);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '13px sans-serif';
      const label = String(item?.name || layer?.name || 'Klik Temukan File').slice(0, 32);
      ctx.fillText(label, c.width / 2, c.height / 2 + 12);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px sans-serif';
      ctx.fillText('Ketuk "Temukan File" untuk hubungkan ulang', c.width / 2, c.height / 2 + 36);
    }
    c._mfVersion = `missing_${key}`;
    this._setLruEntry(this._missingMediaCanvasCache, key, c, 16, (oldCanvas) => this._releaseCanvas(oldCanvas));
    return c;
  }

  resolveLayerDrawable(layer, frame, projectFps, mediaMap, isExport = false) {
    if (layer.type === 'image') {
      const item = mediaMap?.get?.(layer.mediaId);
      if (!item || item.mediaMissing) {
        const ph = this._getMissingMediaCanvas(layer, item);
        return ph ? { el: ph, w: layer.width || item?.width || ph.width, h: layer.height || item?.height || ph.height, token: ph._mfVersion } : null;
      }
      if (item.isGif) {
        const gifCanvas = this.getGifFrameCanvas(item, layer, frame, projectFps);
        if (gifCanvas) return { el: gifCanvas, w: layer.width || gifCanvas.width, h: layer.height || gifCanvas.height, token: gifCanvas._mfVersion || frame };
      }
      const img = this.getImageElement(item);
      if (img && img.complete && img.naturalWidth > 0) {
        const scaledPreview = !isExport ? this._getPreviewImageCanvas(item, img) : null;
        return {
          el: scaledPreview || img,
          w: layer.width || img.naturalWidth,
          h: layer.height || img.naturalHeight,
          token: scaledPreview ? `${item.url}#prev` : item.url
        };
      }
      return null;
    }
    if (layer.type === 'video') {
      const item = mediaMap?.get?.(layer.mediaId);
      if (!item || item.mediaMissing) {
        const ph = this._getMissingMediaCanvas(layer, item);
        return ph ? { el: ph, w: layer.width || item?.width || ph.width, h: layer.height || item?.height || ph.height, token: ph._mfVersion } : null;
      }
      const useProxy = !isExport && Boolean(this._currentFrameUseProxy);
      const mediaSrc = this.resolveMediaSource
        ? this.resolveMediaSource(item, useProxy)
        : resolvePlaybackMediaSource(item, useProxy);
      const vid = this.getVideoElement(item, mediaSrc.url);
      const cachedFrame = this.videoLastFrameCache.get(item.id);
      const logicalW = layer.width || item.width || 0;
      const logicalH = layer.height || item.height || 0;
      if (vid && vid.seeking && cachedFrame && cachedFrame.width > 0) {
        return { el: cachedFrame.canvas, w: logicalW || cachedFrame.width, h: logicalH || cachedFrame.height, token: cachedFrame.canvas._mfVersion || 1 };
      }
      if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && !vid.error && !vid._hasMediaError) {
        return { el: vid, w: logicalW || vid.videoWidth, h: logicalH || vid.videoHeight };
      }
      if (cachedFrame && cachedFrame.width > 0) {
        return { el: cachedFrame.canvas, w: logicalW || cachedFrame.width, h: logicalH || cachedFrame.height, token: cachedFrame.canvas._mfVersion || 1 };
      }
      if (item.thumbUrl) {
        let thumbImg = this.videoThumbFallbackCache.get(item.id);
        if (!thumbImg || thumbImg.dataset.srcUrl !== item.thumbUrl) {
          thumbImg = new Image();
          thumbImg.dataset.srcUrl = item.thumbUrl;
          thumbImg.onload = () => this.onMediaFrameReady?.(item);
          thumbImg.src = item.thumbUrl;
          this._setLruEntry(this.videoThumbFallbackCache, item.id, thumbImg, 32);
        }
        if (thumbImg.complete && thumbImg.naturalWidth > 0) {
          return { el: thumbImg, w: layer.width || item.width || thumbImg.naturalWidth, h: layer.height || item.height || thumbImg.naturalHeight, token: item.thumbUrl };
        }
      }
      return null;
    }
    if (layer.type === 'text' || layer.type === 'shape') {
      const c = this.getOrRasterizeVectorLayer(layer, frame, isExport);
      return {
        el: c,
        w: c._mfLogicalW || c.width,
        h: c._mfLogicalH || c.height,
        token: c._mfVersion || 1
      };
    }
    return null;
  }

  hasThreeWorldContent(project, frame = 0, allowPending = false) {
    if (!project) return false;
    const layers = project.layers || [];
    if (layers.length === 0) return false;
    const w3d = project.world3d;
    if (w3d && ((w3d.skybox && w3d.skybox !== 'none') || w3d.fogEnabled || w3d.floorEnabled)) {
      return true;
    }
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      if (!l || !l.visible || frame < l.startFrame || frame > l.endFrame) continue;
      if (l.type === 'light3d' || l.type === 'model3d') return true;
      if (l.type === 'shape' && SHAPE_3D_PRIMITIVES.has(l.shapeProps?.shapeType)) return true;
      if ((l.type === 'text' || l.type === 'shape') && l.material3d?.enabled) return true;
      if (l.type === 'environment' && l.envProps?.followCamera) return true;
    }
    return false;
  }

  projectHasThreeWorldOrExtrude(project) {
    if (!project) return false;
    const layers = project.layers || [];
    if (layers.length === 0) return false;
    const w3d = project.world3d;
    if (w3d && ((w3d.skybox && w3d.skybox !== 'none') || w3d.fogEnabled || w3d.floorEnabled)) {
      return true;
    }
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      if (!l || !l.visible) continue;
      if (l.type === 'light3d' || l.type === 'model3d') return true;
      if (l.type === 'shape' && SHAPE_3D_PRIMITIVES.has(l.shapeProps?.shapeType)) return true;
      if ((l.type === 'text' || l.type === 'shape') && l.material3d?.enabled) return true;
      if (l.type === 'environment' && l.envProps?.followCamera) return true;
      if ((Number(l.transform?.extrudeDepth) || 0) > 0.5 || (l.keyframes?.extrudeDepth?.length || 0) > 0) return true;
    }
    return false;
  }

  _collectThreeWorldFrameData(project, frame, mediaMap, isFlat2DPreview, allowPending, camPose = null) {
    const lightsData = [];
    const renderItems = [];
    const particleBatches = [];
    const threeRenderedIds = new Set();
    if (!project || !Array.isArray(project.layers)) {
      return { lightsData, renderItems, particleBatches, threeRenderedIds };
    }
    const fps = Math.max(1, Number(project.fps) || 30);
    const w3d = project.world3d || {};
    const byId = new Map(project.layers.map((l) => [l.id, l]));

    // Collect back-to-front so draw order matches project stack
    for (let i = project.layers.length - 1; i >= 0; i--) {
      const l = project.layers[i];
      if (!l || !l.visible || frame < l.startFrame || frame > l.endFrame) continue;
      if (allowPending && this.offloadedLayerIds?.has(l.id)) continue;

      let parentTf = null;
      if (l.parentId) {
        const parent = byId.get(l.parentId);
        if (parent) {
          if (!parent.visible || frame < parent.startFrame || frame > parent.endFrame) continue;
          parentTf = this.resolveEffectiveTransform(parent, frame, allowPending);
        }
      }

      if (l.type === 'light3d') {
        const tf = this.resolveEffectiveTransform(l, frame, allowPending);
        const trState = this.computeTransitionState(l, frame, project.width, project.height, project);
        const resolvedLight = KeyframeEngine.resolveLightAtFrame(l, frame);
        const px = (tf.x || 0) + (trState.dx || 0) + (parentTf?.x || 0);
        const py = (tf.y || 0) + (trState.dy || 0) + (parentTf?.y || 0);
        const pz = (tf.z || 0) + (parentTf?.z || 0);
        lightsData.push({
          layerId: l.id,
          ...resolvedLight,
          x: px,
          y: py,
          z: pz
        });
        threeRenderedIds.add(l.id);
        continue;
      }

      if (l.type === 'model3d') {
        const item = mediaMap?.get?.(l.mediaId) || null;
        const modelUrl = item?.url || item?.src || item?.uri || '';
        const tf = this.resolveEffectiveTransform(l, frame, allowPending);
        const trState = this.computeTransitionState(l, frame, project.width, project.height, project);
        let alpha = Math.max(0, Math.min(1, tf.opacity ?? 1)) * (trState.alphaMul ?? 1);
        if (parentTf) alpha *= Math.max(0, Math.min(1, parentTf.opacity ?? 1));
        if (alpha <= 0.002) continue;
        const hasAnimKf = (l.keyframes?.animTime?.length || 0) > 0;
        const animTimeOverride = hasAnimKf
          ? KeyframeEngine.getValueAtFrame(l, 'animTime', frame, 0)
          : NaN;
        renderItems.push({
          layer: l,
          modelUrl,
          tf,
          parentTf,
          trState,
          alpha,
          animTimeOverride
        });
        threeRenderedIds.add(l.id);
        continue;
      }

      const isPrim3D = l.type === 'shape' && SHAPE_3D_PRIMITIVES.has(l.shapeProps?.shapeType);
      const isLitPbr = !isFlat2DPreview && (isPrim3D || ((l.type === 'text' || l.type === 'shape') && Boolean(l.material3d?.enabled)));
      if (isLitPbr) {
        const drawable = this.resolveProcessedDrawable(l, frame, fps, mediaMap, !allowPending);
        const tf = this.resolveEffectiveTransform(l, frame, allowPending);
        const trState = this.computeTransitionState(l, frame, project.width, project.height, project);
        let alpha = Math.max(0, Math.min(1, tf.opacity ?? 1)) * (trState.alphaMul ?? 1);
        if (parentTf) alpha *= Math.max(0, Math.min(1, parentTf.opacity ?? 1));
        if (alpha <= 0.002) continue;
        renderItems.push({
          layer: l,
          canvasEl: drawable?.el || null,
          w: drawable?.w || l.width || 220,
          h: drawable?.h || l.height || 220,
          token: drawable?.token || 1,
          tf,
          parentTf,
          trState,
          alpha
        });
        threeRenderedIds.add(l.id);
        continue;
      }

      if (l.type === 'environment' && !isFlat2DPreview && (l.envProps?.followCamera || w3d.fogEnabled)) {
        const ep = l.envProps || {};
        const tf = this.resolveEffectiveTransform(l, frame, allowPending);
        const trState = this.computeTransitionState(l, frame, project.width, project.height, project);
        let baseAlpha = Math.max(0, Math.min(1, tf.opacity ?? 1)) * (trState.alphaMul ?? 1);
        if (parentTf) baseAlpha *= Math.max(0, Math.min(1, parentTf.opacity ?? 1));
        if (baseAlpha <= 0.002) continue;
        const clipSpeed = Number(l.speed) || 1;
        const mediaOff = Number(l.mediaOffsetFrames) || 0;
        const timeSec = Math.max(0, ((frame - (l.startFrame || 0)) * clipSpeed + mediaOff) / fps);
        const particles = TimelineEngine.evaluateEnvironmentParticles(l, timeSec, project.width, project.height, camPose);
        particleBatches.push({
          layerId: l.id,
          shape: ep.shape || 'sphere',
          color: ep.color || '#FFFFFF',
          color2: ep.color2 || ep.color || '#FFFFFF',
          additive: Boolean(ep.additive),
          opacity: baseAlpha * (ep.opacity ?? 0.9),
          particles
        });
        threeRenderedIds.add(l.id);
      }
    }
    return { lightsData, renderItems, particleBatches, threeRenderedIds };
  }

  hasAny3DContentAtFrame(project, frame, allowPending = false) {
    if (!project) return false;
    if (!Array.isArray(project.layers) || project.layers.length === 0) return false;
    if (project.camera?.enabled) return true;
    const w3d = project.world3d;
    if (w3d && ((w3d.skybox && w3d.skybox !== 'none') || w3d.fogEnabled || w3d.floorEnabled)) {
      return true;
    }
    for (let i = 0; i < (project.layers?.length || 0); i++) {
      const l = project.layers[i];
      if (!l.visible || l.type === 'audio' || l.type === 'group' || l.type === 'camera') continue;
      if (frame < l.startFrame || frame > l.endFrame) continue;
      if (l.type === 'environment' || l.type === 'light3d' || l.type === 'model3d') return true;
      if (l.type === 'shape' && SHAPE_3D_PRIMITIVES.has(l.shapeProps?.shapeType)) return true;
      if ((l.type === 'text' || l.type === 'shape') && l.material3d?.enabled) return true;
      const tf = this.resolveEffectiveTransform(l, frame, allowPending);
      if (Math.abs(tf.z || 0) > 0.5 || Math.abs(tf.rotX || 0) > 0.5 || Math.abs(tf.rotY || 0) > 0.5 || (tf.extrudeDepth || 0) > 0.5) {
        return true;
      }
    }
    return false;
  }

  resolveProcessedDrawable(layer, frame, projectFps, mediaMap, isExport = false) {
    const drawable = this.resolveLayerDrawable(layer, frame, projectFps, mediaMap, isExport);
    if (!drawable || !drawable.el) return null;

    const fx = layer.fx || {};
    const isAutoBg = (layer.type === 'video' || layer.type === 'image') && fx.removeBgMode === 'auto';
    if (!isAutoBg) return drawable;

    const sens = Math.round((fx.autoBgSensitivity ?? 0.48) * 100);
    const feather = Math.round((fx.autoBgFeather ?? 0.35) * 100);
    const invert = fx.autoBgInvert ? 1 : 0;
    const spill = Math.round((fx.chromaSpill ?? 0.35) * 100);
    const frameBucket = layer.type === 'video'
      ? (isExport ? Math.round(frame) : Math.floor(frame / 2))
      : (drawable.token || 0);
    const key = `${layer.mediaId || layer.id}_${frameBucket}_${sens}_${feather}_${invert}_${spill}_${isExport ? 1 : 0}`;

    let entry = this.autoBgCache.get(layer.id);
    if (entry && entry.key === key && entry.outCanvas) {
      return {
        el: entry.outCanvas,
        w: drawable.w,
        h: drawable.h,
        token: entry.version,
        cacheKey: `${layer.id}__autobg`,
        dominantBgHex: entry.dominantBgHex
      };
    }

    if (!entry) {
      entry = {
        key: '',
        outCanvas: document.createElement('canvas'),
        maskCanvas: document.createElement('canvas'),
        scratchCanvas: document.createElement('canvas'),
        version: 1,
        dominantBgHex: '#000000'
      };
      this.autoBgCache.set(layer.id, entry);
    }

    const srcW = Math.max(2, drawable.el.videoWidth || drawable.el.naturalWidth || drawable.el.width || drawable.w || 320);
    const srcH = Math.max(2, drawable.el.videoHeight || drawable.el.naturalHeight || drawable.el.height || drawable.h || 180);

    // Downsampled analysis canvas for fast low-end CPU execution
    const analysisMax = isExport ? 184 : 120;
    const aScale = Math.min(1, analysisMax / Math.max(srcW, srcH));
    const aw = Math.max(24, Math.round(srcW * aScale));
    const ah = Math.max(24, Math.round(srcH * aScale));

    if (entry.scratchCanvas.width !== aw || entry.scratchCanvas.height !== ah) {
      entry.scratchCanvas.width = aw;
      entry.scratchCanvas.height = ah;
    }
    const sctx = entry.scratchCanvas.getContext('2d', { willReadFrequently: true });
    let imgData = null;
    try {
      sctx.clearRect(0, 0, aw, ah);
      sctx.drawImage(drawable.el, 0, 0, aw, ah);
      imgData = sctx.getImageData(0, 0, aw, ah);
    } catch {
      return drawable;
    }

    const { alphaMask, dominantBgHex } = computeAutoBgMask(imgData.data, aw, ah, {
      sensitivity: fx.autoBgSensitivity ?? 0.48,
      feather: fx.autoBgFeather ?? 0.35,
      invert: Boolean(fx.autoBgInvert)
    });

    if (entry.maskCanvas.width !== aw || entry.maskCanvas.height !== ah) {
      entry.maskCanvas.width = aw;
      entry.maskCanvas.height = ah;
    }
    const mctx = entry.maskCanvas.getContext('2d');
    const mData = mctx.createImageData(aw, ah);
    for (let i = 0; i < alphaMask.length; i++) {
      const p = i * 4;
      mData.data[p] = 255;
      mData.data[p + 1] = 255;
      mData.data[p + 2] = 255;
      mData.data[p + 3] = alphaMask[i];
    }
    mctx.putImageData(mData, 0, 0);

    const outMax = isExport ? 1280 : 720;
    const oScale = Math.min(1, outMax / Math.max(srcW, srcH));
    const ow = Math.max(16, Math.round(srcW * oScale));
    const oh = Math.max(16, Math.round(srcH * oScale));
    if (entry.outCanvas.width !== ow || entry.outCanvas.height !== oh) {
      entry.outCanvas.width = ow;
      entry.outCanvas.height = oh;
    }
    const octx = entry.outCanvas.getContext('2d');
    octx.clearRect(0, 0, ow, oh);
    octx.globalCompositeOperation = 'source-over';
    octx.imageSmoothingEnabled = true;
    octx.drawImage(drawable.el, 0, 0, ow, oh);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(entry.maskCanvas, 0, 0, ow, oh);
    octx.globalCompositeOperation = 'source-over';

    entry.key = key;
    entry.version = this._nextNativeTexToken();
    entry.dominantBgHex = dominantBgHex;

    return {
      el: entry.outCanvas,
      w: drawable.w,
      h: drawable.h,
      token: entry.version,
      cacheKey: `${layer.id}__autobg`,
      dominantBgHex
    };
  }

  sampleLayerColorAtOverlayPoint(project, frame, mediaMap, layerId, px, py) {
    const ow = Math.max(1, this.overlay.clientWidth || this.overlay.width || project.width);
    const oh = Math.max(1, this.overlay.clientHeight || this.overlay.height || project.height);
    if (
      this.fullNativeOffload &&
      typeof window !== 'undefined' &&
      (window.AndroidBridge?.sampleNativePreviewLayerColor || window.AndroidBridge?.sampleNativePreviewColor)
    ) {
      try {
        const nx = Math.max(0, Math.min(1, px / ow));
        const ny = Math.max(0, Math.min(1, py / oh));
        const nativeHex = window.AndroidBridge.sampleNativePreviewLayerColor
          ? window.AndroidBridge.sampleNativePreviewLayerColor(nx, ny, layerId || '')
          : window.AndroidBridge.sampleNativePreviewColor(nx, ny);
        if (nativeHex && nativeHex.startsWith('#')) {
          const [r, g, b] = hexToRgb255(nativeHex);
          return { r, g, b, hex: nativeHex };
        }
      } catch {}
    }

    const layer = project?.layers?.find((l) => l.id === layerId);
    if (!layer) return null;
    const drawable = this.resolveLayerDrawable(layer, frame, project.fps || 30, mediaMap);
    if (!drawable || !drawable.el) return null;

    const ox = px * (this.overlay.width / ow);
    const oy = py * (this.overlay.height / oh);

    // Map overlay pixel into layer normalized [0..1] UV
    const use3D = Boolean(this.viewport3D?.enabled) || this.hasAny3DContentAtFrame(project, frame, true);
    const mats = this.computeCameraMatrices(project, frame, !use3D, true);
    const tf = this.resolveEffectiveTransform(layer, frame, true);

    let model = Mat4.identity();
    if (layer.parentId) {
      const parent = project.layers.find((p) => p.id === layer.parentId);
      if (parent) {
        const ptf = this.resolveEffectiveTransform(parent, frame, true);
        model = Mat4.translate(model, ptf.x, -ptf.y, use3D ? (ptf.z || 0) : 0);
        model = Mat4.rotateZ(model, (-ptf.rotation * Math.PI) / 180);
        model = Mat4.scale(model, ptf.scaleX, ptf.scaleY, 1);
      }
    }
    model = Mat4.translate(model, tf.x, -tf.y, use3D ? (tf.z || 0) : 0);
    model = Mat4.rotateZ(model, (-tf.rotation * Math.PI) / 180);
    if (use3D) {
      model = Mat4.rotateX(model, ((tf.rotX || 0) * Math.PI) / 180);
      model = Mat4.rotateY(model, ((tf.rotY || 0) * Math.PI) / 180);
    }
    model = Mat4.scale(model, tf.scaleX * (layer.flipX ? -1 : 1), tf.scaleY * (layer.flipY ? -1 : 1), 1);
    model = Mat4.translate(model, -tf.anchorX, tf.anchorY, 0);

    const mvp = Mat4.multiply(mats.pvMat, model);
    const hw = drawable.w / 2;
    const hh = drawable.h / 2;
    const pTL = this.projectMatPoint(mvp, -hw, hh, 0, this.overlay.width, this.overlay.height);
    const pTR = this.projectMatPoint(mvp, hw, hh, 0, this.overlay.width, this.overlay.height);
    const pBL = this.projectMatPoint(mvp, -hw, -hh, 0, this.overlay.width, this.overlay.height);

    let normX = ox / this.overlay.width;
    let normY = oy / this.overlay.height;
    if (pTL && pTR && pBL) {
      const ux = pTR.x - pTL.x;
      const uy = pTR.y - pTL.y;
      const vx = pBL.x - pTL.x;
      const vy = pBL.y - pTL.y;
      const det = ux * vy - uy * vx;
      if (Math.abs(det) > 1e-3) {
        const dx = ox - pTL.x;
        const dy = oy - pTL.y;
        normX = (dx * vy - dy * vx) / det;
        normY = (ux * dy - uy * dx) / det;
      }
    }
    normX = Math.max(0, Math.min(1, normX));
    normY = Math.max(0, Math.min(1, normY));

    const srcW = Math.max(4, drawable.el.videoWidth || drawable.el.naturalWidth || drawable.el.width || drawable.w);
    const srcH = Math.max(4, drawable.el.videoHeight || drawable.el.naturalHeight || drawable.el.height || drawable.h);
    const patchSize = 15;
    if (!this._samplePatchCanvas) this._samplePatchCanvas = document.createElement('canvas');
    this._samplePatchCanvas.width = patchSize;
    this._samplePatchCanvas.height = patchSize;
    const sctx = this._samplePatchCanvas.getContext('2d', { willReadFrequently: true });

    const cx = Math.max(0, Math.min(srcW - 1, normX * (srcW - 1)));
    const cy = Math.max(0, Math.min(srcH - 1, normY * (srcH - 1)));
    const cropR = Math.max(4, Math.min(srcW, srcH) * 0.025);
    const sx = Math.max(0, Math.min(srcW - cropR * 2, cx - cropR));
    const sy = Math.max(0, Math.min(srcH - cropR * 2, cy - cropR));
    const sw = Math.max(2, Math.min(srcW - sx, cropR * 2));
    const sh = Math.max(2, Math.min(srcH - sy, cropR * 2));

    sctx.clearRect(0, 0, patchSize, patchSize);
    sctx.drawImage(drawable.el, sx, sy, sw, sh, 0, 0, patchSize, patchSize);
    const rgba = sctx.getImageData(0, 0, patchSize, patchSize).data;
    return pickChromaSampleFromRgba(rgba, patchSize, patchSize, 0.5, 0.5, 2);
  }

  hexToRgb01(hex) {
    const key = hex || '#05070B';
    const cache = this._hexRgb01Cache;
    if (cache) {
      const hit = cache.get(key);
      if (hit) return hit;
    }
    let clean = key.charCodeAt(0) === 35 ? key.slice(1) : key;
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    const rgb = clean.length === 6
      ? [
          parseInt(clean.slice(0, 2), 16) / 255,
          parseInt(clean.slice(2, 4), 16) / 255,
          parseInt(clean.slice(4, 6), 16) / 255
        ]
      : [0.02, 0.03, 0.04];
    if (cache) {
      this._setLruEntry(cache, key, rgb, 128);
    }
    return rgb;
  }

  renderFrame(project, frame, mediaMap, selectedLayerId = null, targetCanvas = null, targetW = null, targetH = null, precomputedIsFlat2D = null) {
    const tStartMs = (!targetCanvas && typeof performance !== 'undefined') ? performance.now() : 0;
    if (!targetCanvas) {
      this._lastRenderArgs = {
        project,
        frame,
        mediaMap,
        selectedLayerId,
        isFlat2DPreview: precomputedIsFlat2D
      };
      this.syncCanvasDimensions(project);
      if (this.offloadBackground && this.fullNativeOffload) {
        try {
          this.drawOverlay(project, frame, selectedLayerId);
        } catch (err) {
          console.warn('Overlay render warning:', err);
        }
        return;
      }
    }

    let compositor = null;
    if (targetCanvas) {
      compositor = this.exportCompositors.get(targetCanvas);
      if (!compositor) {
        compositor = this.createWebGLCompositor(targetCanvas, true);
        if (compositor) this.exportCompositors.set(targetCanvas, compositor);
      }
    } else {
      compositor = this.ensurePreviewCompositor();
    }

    const w = targetW || (targetCanvas ? project.width : this.canvas.width) || project.width;
    const h = targetH || (targetCanvas ? project.height : this.canvas.height) || project.height;
    const isFlat2DPreview = typeof precomputedIsFlat2D === 'boolean'
      ? precomputedIsFlat2D
      : (!targetCanvas && !this.viewport3D?.enabled && !this.hasAny3DContentAtFrame(project, frame, true));
    const allowPending = !targetCanvas;
    this._currentFrameUseProxy = Boolean(
      !targetCanvas && (
        this.evaluateProjectProxy
          ? this.evaluateProjectProxy(project, frame, false)
          : evaluateProxyDecision(project, frame, { proxyMode: this.proxyMode, threshold: this.proxyConcurrentThreshold, isExport: false })
      ).useProxy
    );

    let rendered = false;
    const tDrawStartMs = (!targetCanvas && typeof performance !== 'undefined') ? performance.now() : 0;
    if (compositor && !compositor.contextLost && !compositor.gl?.isContextLost?.()) {
      try {
        this.renderWebGL(compositor, project, frame, mediaMap, w, h, isFlat2DPreview, allowPending);
        rendered = true;
      } catch (err) {
        console.warn('WebGL render failed, falling back safely:', err);
      }
    }
    if (!rendered) {
      let ctx = targetCanvas ? targetCanvas.getContext('2d', { alpha: false }) : this.ctx2dFallback;
      if (ctx) {
        try {
          this.renderCanvas2DFallback(ctx, project, frame, mediaMap, w, h, isFlat2DPreview, allowPending);
        } catch (err) {
          console.warn('Canvas 2D fallback render warning:', err);
        }
      } else if (!targetCanvas && this.octx) {
        if (!this._fallback2dCanvas) this._fallback2dCanvas = document.createElement('canvas');
        if (this._fallback2dCanvas.width !== w || this._fallback2dCanvas.height !== h) {
          this._fallback2dCanvas.width = w;
          this._fallback2dCanvas.height = h;
        }
        ctx = this._fallback2dCanvas.getContext('2d', { alpha: false });
        if (ctx) {
          try {
            this.renderCanvas2DFallback(ctx, project, frame, mediaMap, w, h, isFlat2DPreview, allowPending);
            if (this.overlay) {
              this.octx.save();
              this.octx.setTransform(1, 0, 0, 1, 0, 0);
              this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
              this.octx.drawImage(this._fallback2dCanvas, 0, 0, this.overlay.width, this.overlay.height);
              this.octx.restore();
              this.drawOverlay(project, frame, selectedLayerId, true);
              return;
            }
          } catch (err) {
            console.warn('Overlay 2D fallback render warning:', err);
          }
        }
      }
    }

    if (!targetCanvas) {
      try {
        this.drawOverlay(project, frame, selectedLayerId);
      } catch (err) {
        console.warn('Overlay render warning:', err);
      }
      if (typeof performance !== 'undefined') {
        const tEnd = performance.now();
        this.lastProcessDurationMs = tDrawStartMs > 0 ? Math.max(0, Number((tDrawStartMs - tStartMs).toFixed(2))) : 0;
        this.lastDrawDurationMs = tDrawStartMs > 0 ? Math.max(0, Number((tEnd - tDrawStartMs).toFixed(2))) : 0;
        this.lastRenderDurationMs = Math.max(0.1, Number((tEnd - tStartMs).toFixed(2)));
        if (this.isPlaybackActive) {
          if (this.lastRenderDurationMs > 30) {
            this._adaptivePlayScale = Math.max(0.72, Number(((this._adaptivePlayScale || 1) - 0.08).toFixed(2)));
          } else if (this.lastRenderDurationMs < 15 && (this._adaptivePlayScale || 1) < 1) {
            this._adaptivePlayScale = Math.min(1.0, Number(((this._adaptivePlayScale || 1) + 0.04).toFixed(2)));
          }
        } else {
          this._adaptivePlayScale = 1.0;
        }
        if (this._lastFrameEndPerfMs > 0) {
          const dt = tEnd - this._lastFrameEndPerfMs;
          if (dt > 0 && dt < 2000) {
            const instFps = 1000 / dt;
            this.measuredFps = this.measuredFps > 0
              ? Number((this.measuredFps * 0.75 + instFps * 0.25).toFixed(1))
              : Number(instFps.toFixed(1));
            const targetBudgetMs = 1000 / Math.max(1, Number(project?.fps) || 30);
            if (this.isPlaybackActive && dt > targetBudgetMs * 1.85) {
              this.droppedFrames += Math.max(1, Math.min(10, Math.floor(dt / targetBudgetMs) - 1));
            }
          }
        }
        this._lastFrameEndPerfMs = tEnd;
      }
    }
  }

  getDiagnosticsSnapshot(project = null, frame = 0, mediaMap = null) {
    let vidDropped = 0;
    let activeProxyStreams = 0;
    let sourceRes = '';
    let proxyRes = '';
    let sourceFps = null;
    if (this.videoCache) {
      for (const [mid, vid] of this.videoCache.entries()) {
        try {
          const q = typeof vid.getVideoPlaybackQuality === 'function' ? vid.getVideoPlaybackQuality() : null;
          if (q && Number.isFinite(q.droppedVideoFrames)) {
            vidDropped += Number(q.droppedVideoFrames);
          }
        } catch {}
        const isProxy = vid?.dataset?.isProxy === '1';
        if (isProxy) activeProxyStreams++;
        if (vid && vid.videoWidth > 0 && vid.videoHeight > 0) {
          const resStr = `${vid.videoWidth}×${vid.videoHeight}`;
          if (isProxy && !proxyRes) proxyRes = resStr;
          if (!isProxy && !sourceRes) sourceRes = resStr;
        }
        const mItem = mediaMap?.get?.(mid);
        if (mItem) {
          if (!sourceRes && mItem.width > 0 && mItem.height > 0) {
            sourceRes = `${mItem.width}×${mItem.height}`;
          }
          if (!proxyRes && isProxy && mItem.proxyWidth > 0 && mItem.proxyHeight > 0) {
            proxyRes = `${mItem.proxyWidth}×${mItem.proxyHeight}`;
          }
          if (sourceFps === null && Number(mItem.fps) > 0) {
            sourceFps = Number(mItem.fps);
          }
        }
      }
    }
    if (!sourceRes && project?.layers && mediaMap) {
      for (const l of project.layers) {
        if (!l?.visible || l.type !== 'video' || !l.mediaId) continue;
        if (frame < l.startFrame || frame > l.endFrame) continue;
        const m = mediaMap?.get?.(l.mediaId);
        if (m && m.width > 0 && m.height > 0) {
          sourceRes = `${m.width}×${m.height}`;
          if (Number(m.fps) > 0) sourceFps = Number(m.fps);
          break;
        }
      }
    }

    let textureBytes = 0;
    let textureCount = 0;
    if (this.glPreview?.textureMeta) {
      for (const meta of this.glPreview.textureMeta.values()) {
        textureCount++;
        const tw = Number(meta?.w || 0);
        const th = Number(meta?.h || 0);
        if (tw > 0 && th > 0) textureBytes += tw * th * 4;
      }
    }
    if (this.frameScratchMap) {
      for (const entry of this.frameScratchMap.values()) {
        const w = Number(entry?.width || entry?.canvas?.width || 0);
        const h = Number(entry?.height || entry?.canvas?.height || 0);
        if (w > 0 && h > 0) textureBytes += w * h * 4;
      }
    }
    if (this.imageCache) {
      for (const img of this.imageCache.values()) {
        const w = Number(img?.naturalWidth || img?.width || 0);
        const h = Number(img?.naturalHeight || img?.height || 0);
        if (w > 0 && h > 0) textureBytes += w * h * 4;
      }
    }

    return {
      processMs: this.lastProcessDurationMs || 0,
      renderMs: this.lastDrawDurationMs || 0,
      totalMs: this.lastRenderDurationMs || 0,
      fps: this.measuredFps || 0,
      droppedFrames: Math.max(this.droppedFrames || 0, vidDropped),
      activeDecoders: this.videoCache?.size || 0,
      activeProxyStreams,
      proxyActive: Boolean(this._currentFrameUseProxy || activeProxyStreams > 0),
      sourceRes: sourceRes || null,
      proxyRes: proxyRes || null,
      sourceFps,
      sourceCodec: null,
      textureCount,
      textureCacheMb: Number((textureBytes / (1024 * 1024)).toFixed(2))
    };
  }

  computeTransitionState(layer, frame, projectWidth, projectHeight, project = null) {
    const out = {
      alphaMul: 1,
      dx: 0,
      dy: 0,
      scaleMul: 1,
      rotDelta: 0,
      brightDelta: 0,
      blurDelta: layer.type !== 'text' && layer.keyframes?.blur?.length
        ? KeyframeEngine.getValueAtFrame(layer, 'blur', frame, 0) - (layer.fx?.blur || 0) : 0,
      wipeType: 0,
      wipeProgress: 1,
      inJunctionTransition: false,
      isJunctionTop: false
    };
    const activeProject = project || this._activeProjectRef || null;
    const juncInfo = activeProject ? collectActiveTransitionJunctions(activeProject, frame).activeById?.get(layer.id) : null;
    if (juncInfo) {
      out.inJunctionTransition = true;
      const isOutgoing = juncInfo.role === 'left';
      out.isJunctionTop = !isOutgoing;
      const p = juncInfo.progress;
      const e = juncInfo.eased;
      switch (juncInfo.type) {
        case 'crossfade':
          out.alphaMul = isOutgoing ? 1 : e;
          break;
        case 'fadeBlack':
          if (isOutgoing) {
            out.alphaMul = p < 0.5 ? Math.max(0, 1 - p * 2) : 0;
            out.brightDelta -= p < 0.5 ? (p * 2) * 0.85 : 0.85;
          } else {
            out.alphaMul = p >= 0.5 ? Math.min(1, (p - 0.5) * 2) : 0;
            out.brightDelta -= p >= 0.5 ? (1 - (p - 0.5) * 2) * 0.85 : 0.85;
          }
          break;
        case 'mixBlur':
          if (isOutgoing) {
            out.alphaMul = 1;
            out.blurDelta += e * 5.0;
          } else {
            out.alphaMul = e;
            out.blurDelta += (1 - e) * 5.0;
          }
          break;
        case 'flashWhite':
          if (isOutgoing) {
            out.alphaMul = p < 0.5 ? 1 : 0;
            out.brightDelta += (p < 0.5 ? Math.pow(p * 2, 1.5) : 1) * 1.65;
          } else {
            out.alphaMul = p >= 0.5 ? 1 : 0;
            out.brightDelta += (p >= 0.5 ? Math.pow(1 - (p - 0.5) * 2, 1.5) : 1) * 1.65;
          }
          break;
        case 'glitchCut': {
          const env = 1 - Math.abs(p * 2 - 1);
          out.scaleMul *= 1 + env * 0.14;
          out.dx += Math.sin(p * 38) * env * projectWidth * 0.055;
          out.dy += Math.cos(p * 29) * env * projectHeight * 0.03;
          out.brightDelta += env * 0.25;
          out.alphaMul = isOutgoing ? 1 : (p >= 0.48 ? Math.min(1, (p - 0.48) * 12) : 0);
          break;
        }
        case 'wipeRight':
          out.wipeType = isOutgoing ? 0 : 1;
          out.wipeProgress = isOutgoing ? 1 : e;
          break;
        case 'wipeLeft':
          out.wipeType = isOutgoing ? 0 : 2;
          out.wipeProgress = isOutgoing ? 1 : e;
          break;
        case 'wipeUp':
          out.wipeType = isOutgoing ? 0 : 3;
          out.wipeProgress = isOutgoing ? 1 : e;
          break;
        case 'wipeDown':
          out.wipeType = isOutgoing ? 0 : 4;
          out.wipeProgress = isOutgoing ? 1 : e;
          break;
        case 'circleIris':
          out.wipeType = isOutgoing ? 0 : 5;
          out.wipeProgress = isOutgoing ? 1 : e;
          break;
        case 'slideLeft':
          out.dx += isOutgoing ? -e * projectWidth : (1 - e) * projectWidth;
          break;
        case 'slideRight':
          out.dx += isOutgoing ? e * projectWidth : -(1 - e) * projectWidth;
          break;
        case 'slideUp':
          out.dy += isOutgoing ? -e * projectHeight : (1 - e) * projectHeight;
          break;
        case 'slideDown':
          out.dy += isOutgoing ? e * projectHeight : -(1 - e) * projectHeight;
          break;
        case 'zoomIn':
          if (isOutgoing) {
            out.scaleMul *= 1 + e * 0.65;
            out.alphaMul = 1;
          } else {
            out.scaleMul *= 0.28 + 0.72 * e;
            out.alphaMul = Math.min(1, e * 1.35);
          }
          break;
        case 'zoomOut':
          if (isOutgoing) {
            out.scaleMul *= 1;
            out.alphaMul = 1;
          } else {
            out.scaleMul *= 1.85 - 0.85 * e;
            out.alphaMul = e;
          }
          break;
        case 'spinIn':
          if (isOutgoing) {
            out.rotDelta -= e * 90;
            out.scaleMul *= 1 + e * 0.5;
            out.alphaMul = 1;
          } else {
            out.rotDelta += (1 - e) * 180;
            out.scaleMul *= 0.42 + 0.58 * e;
            out.alphaMul = e;
          }
          break;
        default:
          out.alphaMul = isOutgoing ? 1 : e;
          break;
      }
    }

    const tr = layer.transitions;
    if (tr) {
      const len = Math.max(1, layer.endFrame - layer.startFrame);
      const apply = (type, eased, raw, isOut) => {
        switch (type) {
          case 'crossfade':
            out.alphaMul *= eased;
            break;
          case 'fadeBlack':
            out.alphaMul *= Math.min(1, eased * 1.15);
            out.brightDelta -= (1 - eased) * 1.1;
            break;
          case 'mixBlur':
            out.alphaMul *= eased;
            out.blurDelta += (1 - eased) * 5.0;
            break;
          case 'flashWhite':
            out.alphaMul *= Math.min(1, 0.25 + eased * 0.75);
            out.brightDelta += (1 - eased) * 1.85;
            break;
          case 'glitchCut':
            out.dx += Math.sin(raw * 34) * (1 - eased) * projectWidth * 0.08;
            out.dy += Math.cos(raw * 27) * (1 - eased) * projectHeight * 0.04;
            out.alphaMul *= Math.min(1, 0.35 + eased * 0.65);
            break;
          case 'wipeRight':
            out.wipeType = 1;
            out.wipeProgress = Math.min(out.wipeProgress, eased);
            break;
          case 'wipeLeft':
            out.wipeType = 2;
            out.wipeProgress = Math.min(out.wipeProgress, eased);
            break;
          case 'wipeUp':
            out.wipeType = 3;
            out.wipeProgress = Math.min(out.wipeProgress, eased);
            break;
          case 'wipeDown':
            out.wipeType = 4;
            out.wipeProgress = Math.min(out.wipeProgress, eased);
            break;
          case 'circleIris':
            out.wipeType = 5;
            out.wipeProgress = Math.min(out.wipeProgress, eased);
            break;
          case 'slideLeft':
            out.dx += isOut ? -(1 - eased) * projectWidth * 0.92 : (1 - eased) * projectWidth * 0.92;
            out.alphaMul *= Math.min(1, raw * 3.0);
            break;
          case 'slideRight':
            out.dx += isOut ? (1 - eased) * projectWidth * 0.92 : -(1 - eased) * projectWidth * 0.92;
            out.alphaMul *= Math.min(1, raw * 3.0);
            break;
          case 'slideUp':
            out.dy += isOut ? -(1 - eased) * projectHeight * 0.92 : (1 - eased) * projectHeight * 0.92;
            out.alphaMul *= Math.min(1, raw * 3.0);
            break;
          case 'slideDown':
            out.dy += isOut ? (1 - eased) * projectHeight * 0.92 : -(1 - eased) * projectHeight * 0.92;
            out.alphaMul *= Math.min(1, raw * 3.0);
            break;
          case 'zoomIn':
            out.scaleMul *= isOut ? (1 + (1 - eased) * 1.15) : (0.28 + 0.72 * eased);
            out.alphaMul *= eased;
            break;
          case 'zoomOut':
            out.scaleMul *= isOut ? (0.28 + 0.72 * eased) : (1 + (1 - eased) * 1.15);
            out.alphaMul *= eased;
            break;
          case 'spinIn':
            out.rotDelta += isOut ? -(1 - eased) * 180 : (1 - eased) * 180;
            out.scaleMul *= 0.42 + 0.58 * eased;
            out.alphaMul *= eased;
            break;
          default:
            break;
        }
      };

      const skipInForJunction = juncInfo && juncInfo.role === 'right';
      const skipOutForJunction = juncInfo && juncInfo.role === 'left';
      if (!skipInForJunction && tr.inType && tr.inType !== 'none') {
        const inDur = Math.max(1, Math.min(len * 0.5, Number(tr.inFrames) || 15));
        if (frame < layer.startFrame + inDur) {
          const raw = Math.max(0, Math.min(1, (frame - layer.startFrame) / inDur));
          const eased = 1 - Math.pow(1 - raw, 3);
          apply(tr.inType, eased, raw, false);
        }
      }
      if (!skipOutForJunction && tr.outType && tr.outType !== 'none') {
        const outDur = Math.max(1, Math.min(len * 0.5, Number(tr.outFrames) || 15));
        if (frame > layer.endFrame - outDur) {
          const raw = Math.max(0, Math.min(1, (layer.endFrame - frame) / outDur));
          const eased = 1 - Math.pow(1 - raw, 3);
          apply(tr.outType, eased, raw, true);
        }
      }
    }

    // GSAP Beat Sync Impulse (scales, bounces, swings, or flashes layer on project beatMarkers)
    if (layer?.beatSync?.enabled && Array.isArray(activeProject?.beatMarkers) && activeProject.beatMarkers.length > 0) {
      const beatImpulse = GsapMotionEngine.evaluateBeatSyncAtFrame(
        layer,
        frame,
        activeProject.beatMarkers,
        activeProject.fps || 30
      );
      if (beatImpulse?.active) {
        out.scaleMul *= beatImpulse.scaleMul;
        out.dx += beatImpulse.dx;
        out.dy += beatImpulse.dy;
        out.rotDelta += beatImpulse.rotDelta;
        out.brightDelta += beatImpulse.brightDelta;
      }
    }

    return out;
  }

  getGradientBgCanvas(c0, c1) {
    const key = `${c0}_${c1}`;
    if (this.bgGradientCache.key === key && this.bgGradientCache.canvas) {
      return this.bgGradientCache.canvas;
    }
    const c = this.bgGradientCache.canvas || document.createElement('canvas');
    c.width = 16;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 16, 128);
    g.addColorStop(0, c0 || '#0F172A');
    g.addColorStop(1, c1 || '#1E1B4B');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 16, 128);
    this.bgGradientCache = { key, canvas: c };
    return c;
  }

  _resetDefaultShaderUniforms(compositor) {
    const {
      gl, uAlpha, uPremul, uDepthDiscard, uLightLocal, u3DShade, uZOffset, uExtrudeMode, uSideColor, uSliceShade,
      uBright, uContrast, uSat, uTemp,
      uTint, uExposure, uHighlights, uShadows, uFade, uSharpen,
      uBlur, uVignette, uGrain, uChromaOn, uOutlineW, uMaskType, uMaskRot,
      uCropRect, uStab, uStabWarp, uVfx, uWipe, uHsl, zeroHsl
    } = compositor;
    gl.uniform1f(uAlpha, 1);
    gl.uniform1f(uPremul, 0);
    if (compositor.uUvRect) gl.uniform4f(compositor.uUvRect, 0, 0, 1, 1);
    if (uDepthDiscard) gl.uniform1f(uDepthDiscard, 0);
    if (uLightLocal) gl.uniform3f(uLightLocal, 0.42, 0.58, 0.70);
    if (u3DShade) gl.uniform1f(u3DShade, 0);
    if (uZOffset) gl.uniform1f(uZOffset, 0);
    if (uExtrudeMode) gl.uniform1f(uExtrudeMode, 0);
    if (uSideColor) gl.uniform4f(uSideColor, 1, 1, 1, 0);
    if (uSliceShade) gl.uniform1f(uSliceShade, 1);
    gl.uniform1f(uBright, 0);
    gl.uniform1f(uContrast, 1);
    gl.uniform1f(uSat, 1);
    gl.uniform1f(uTemp, 0);
    gl.uniform1f(uTint, 0);
    gl.uniform1f(uExposure, 0);
    gl.uniform1f(uHighlights, 0);
    gl.uniform1f(uShadows, 0);
    gl.uniform1f(uFade, 0);
    gl.uniform1f(uSharpen, 0);
    gl.uniform1f(uBlur, 0);
    gl.uniform1f(uVignette, 0);
    gl.uniform1f(uGrain, 0);
    gl.uniform1f(uChromaOn, 0);
    if (compositor.uChromaInt) gl.uniform1f(compositor.uChromaInt, 1);
    gl.uniform1f(uOutlineW, 0);
    gl.uniform1f(uMaskType, 0);
    gl.uniform1f(uMaskRot, 0);
    gl.uniform4f(uCropRect, 0, 0, 0, 0);
    if (uStab) gl.uniform4f(uStab, 0, 0, 0, 1);
    if (uStabWarp) gl.uniform2f(uStabWarp, 0, 0);
    gl.uniform3f(uVfx, 0, 0, 0);
    gl.uniform2f(uWipe, 0, 1);
    if (uHsl && !compositor.lastHslZero) {
      gl.uniform3fv(uHsl, zeroHsl);
      compositor.lastHslZero = true;
    }
    if (compositor.uColorTint) gl.uniform4f(compositor.uColorTint, 1, 1, 1, 0);
  }

  hasLayerMotionVelocity(layer, frame, projectWidth, projectHeight, allowPending = false) {
    if (!layer) return false;
    const kf = layer.keyframes || {};
    const hasMotionKf =
      (kf.x?.length || 0) > 1 ||
      (kf.y?.length || 0) > 1 ||
      (kf.z?.length || 0) > 1 ||
      (kf.scaleX?.length || 0) > 1 ||
      (kf.scaleY?.length || 0) > 1 ||
      (kf.rotation?.length || 0) > 1 ||
      (kf.rotX?.length || 0) > 1 ||
      (kf.rotY?.length || 0) > 1 ||
      (kf.anchorX?.length || 0) > 1 ||
      (kf.anchorY?.length || 0) > 1;
    const tr = layer.transitions || {};
    const hasTr = (tr.inType && tr.inType !== 'none') || (tr.outType && tr.outType !== 'none');
    if (!hasMotionKf && !hasTr) return false;

    const fA = Math.max(layer.startFrame, frame - 0.5);
    const fB = Math.min(layer.endFrame, frame + 0.5);
    if (Math.abs(fB - fA) < 0.01) return false;

    const tfA = this.resolveEffectiveTransform(layer, fA, allowPending);
    const tfB = this.resolveEffectiveTransform(layer, fB, allowPending);
    if (
      Math.abs(tfB.x - tfA.x) > 0.35 ||
      Math.abs(tfB.y - tfA.y) > 0.35 ||
      Math.abs((tfB.z || 0) - (tfA.z || 0)) > 0.45 ||
      Math.abs(tfB.rotation - tfA.rotation) > 0.15 ||
      Math.abs((tfB.rotX || 0) - (tfA.rotX || 0)) > 0.15 ||
      Math.abs((tfB.rotY || 0) - (tfA.rotY || 0)) > 0.15 ||
      Math.abs(tfB.scaleX - tfA.scaleX) > 0.004 ||
      Math.abs(tfB.scaleY - tfA.scaleY) > 0.004
    ) {
      return true;
    }

    if (hasTr) {
      const trA = this.computeTransitionState(layer, fA, projectWidth, projectHeight, this._activeProjectRef);
      const trB = this.computeTransitionState(layer, fB, projectWidth, projectHeight, this._activeProjectRef);
      if (
        Math.abs(trB.dx - trA.dx) > 0.35 ||
        Math.abs(trB.dy - trA.dy) > 0.35 ||
        Math.abs((trB.rotDelta || 0) - (trA.rotDelta || 0)) > 0.15 ||
        Math.abs(trB.scaleMul - trA.scaleMul) > 0.004
      ) {
        return true;
      }
    }
    return false;
  }

  renderWebGL(compositor, project, frame, mediaMap, outW, outH, isFlat2DPreview = false, allowPending = false) {
    const {
      gl, prog, uMvp, uLightLocal, u3DShade, uZOffset, uExtrudeMode, uSideColor, uSliceShade,
      uAlpha, uPremul, uDepthDiscard,
      uBright, uContrast, uSat, uTemp,
      uTint, uExposure, uHighlights, uShadows, uFade, uSharpen,
      uBlur, uVignette, uGrain, uTexel,
      uChromaOn, uChromaKey, uChromaSim, uChromaInt, uChromaSmooth, uChromaSpill,
      uOutlineW, uOutlineCol,
      uMaskType, uMaskRect, uMaskRot, uMaskFeather, uMaskInvert, uCropRect, uStab, uStabWarp, uVfx, uWipe, uHsl, uColorTint, zeroHsl
    } = compositor;
    compositor.lastQuadBuf = null;
    compositor.lastHslZero = false;
    const baseProjMat = compositor.scratchBaseProjMat || (compositor.scratchBaseProjMat = Mat4.identity());
    const projMat = compositor.scratchProjMat || (compositor.scratchProjMat = Mat4.identity());
    const viewMat = compositor.scratchViewMat || (compositor.scratchViewMat = Mat4.identity());
    const modelMat = compositor.scratchModelMat || (compositor.scratchModelMat = Mat4.identity());
    const vmMat = compositor.scratchVmMat || (compositor.scratchVmMat = Mat4.identity());
    const mvpMat = compositor.scratchMvpMat || (compositor.scratchMvpMat = Mat4.identity());
    const bgMat = compositor.scratchBgMat || (compositor.scratchBgMat = Mat4.identity());
    const scratchHsl = compositor.scratchHsl || (compositor.scratchHsl = new Float32Array(24));

    gl.useProgram(prog);
    this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
    gl.viewport(0, 0, outW, outH);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);

    const isTransparentNativePass = Boolean(allowPending && this.offloadBackground);
    if (isTransparentNativePass) {
      gl.clearColor(0.0, 0.0, 0.0, 0.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    } else {
      const [bgR, bgG, bgB] = this.hexToRgb01(project.backgroundColor);
      gl.clearColor(bgR, bgG, bgB, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Draw Canvas Gradient or Canvas Blurred Video/Image Background if active
      const bgMode = project.backgroundMode || 'color';
      if (bgMode === 'gradient') {
        const gradC = this.getGradientBgCanvas(project.backgroundGradient?.[0], project.backgroundGradient?.[1]);
        this.getOrCreateTexture(compositor, '__bg_grad', gradC, this.bgGradientCache?.key || 'grad');
        this._resetDefaultShaderUniforms(compositor);
        Mat4.scaleInPlace(Mat4.identityInto(bgMat), 2, 2, 1);
        gl.uniformMatrix4fv(uMvp, false, bgMat);
        gl.uniform2f(uTexel, 1 / 16, 1 / 128);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (bgMode === 'blur') {
        let bgLayer = null;
        for (let i = 0; i < project.layers.length; i++) {
          const l = project.layers[i];
          if (l.visible && (l.type === 'video' || l.type === 'image') && frame >= l.startFrame && frame <= l.endFrame) {
            bgLayer = l;
            break;
          }
        }
        if (bgLayer) {
          const bgDrawable = this.resolveLayerDrawable(bgLayer, frame, project.fps || 30, mediaMap, !allowPending);
          if (bgDrawable) {
            this.getOrCreateTexture(compositor, bgLayer.mediaId || bgLayer.id, bgDrawable.el, bgDrawable.token ?? null);
            this._resetDefaultShaderUniforms(compositor);
            const scaleCover = Math.max(project.width / Math.max(1, bgDrawable.w), project.height / Math.max(1, bgDrawable.h));
            const sxCover = (bgDrawable.w * scaleCover) / project.width * 2;
            const syCover = (bgDrawable.h * scaleCover) / project.height * 2;
            Mat4.scaleInPlace(Mat4.identityInto(bgMat), sxCover, syCover, 1);
            gl.uniformMatrix4fv(uMvp, false, bgMat);
            gl.uniform2f(uTexel, 1 / Math.max(1, bgDrawable.w), 1 / Math.max(1, bgDrawable.h));
            gl.uniform1f(uBlur, 3.5 + (project.backgroundBlurLevel ?? 2) * 3.0);
            gl.uniform1f(uBright, -0.14);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          }
        }
      }
    }

    const camEnabled = !isFlat2DPreview && (Boolean(project.camera?.enabled) || (allowPending && Boolean(this.viewport3D?.enabled)));
    const useMotionBlur = camEnabled && this.viewport3D?.viewMode !== 'scene' && (Boolean(project.camera?.motionBlur) || Boolean(project.settings?.motionBlur));
    let samples = useMotionBlur ? Math.max(2, Math.min(6, project.camera.motionBlurSamples || 4)) : 1;
    if (allowPending && this.isPlaybackActive && samples > 1) {
      samples = this.previewQuality === 'low' ? 1 : Math.min(2, samples);
    }

    const framePlan = samples === 1
      ? computeVisibleLayerPlan(project, frame, {
          mediaMap,
          isFlat2D: isFlat2DPreview && !camEnabled,
          allowPending,
          skipOffloaded: Boolean(allowPending && this.offloadedLayerIds?.size),
          offloadedLayerIds: this.offloadedLayerIds,
          resolveEffectiveTransform: (l, f, ap) => this.resolveEffectiveTransform(l, f, ap),
          computeTransitionState: (l, f, pw, ph, p) => this.computeTransitionState(l, f, pw, ph, p)
        })
      : null;

    let layersById = framePlan?.layersById || null;
    const getLayersById = () => {
      if (!layersById) {
        layersById = new Map();
        for (let idx = 0; idx < project.layers.length; idx++) {
          layersById.set(project.layers[idx].id, project.layers[idx]);
        }
      }
      return layersById;
    };

    const fovRad = (45 * Math.PI) / 180;
    const aspect = project.width / Math.max(1, project.height);
    const camDist = (project.height / 2) / Math.tan(fovRad / 2);
    const isSceneView = camEnabled && allowPending && Boolean(this.viewport3D?.enabled) && this.viewport3D?.viewMode === 'scene';
    const baseCam = camEnabled ? this.resolveEffectiveCamera(project, frame, isFlat2DPreview, allowPending) : null;
    const effZoom = Math.max(MIN_UNBOUNDED_ZOOM, baseCam?.zoom || 1);
    const baseEyeDist = isSceneView ? (camDist / effZoom) : camDist;
    const farPlane = Math.max(
      baseEyeDist * 30,
      (camDist * 80) / Math.min(1, effZoom),
      (camDist + Math.abs(baseCam?.z || 0)) * 20 + 60000,
      180000
    );
    const nearPlane = isSceneView
      ? Math.max(8, Math.min(camDist, baseEyeDist) * 0.025)
      : Math.max(12, camDist * 0.035);
    if (isFlat2DPreview) {
      Mat4.orthoInto(baseProjMat, -project.width / 2, project.width / 2, -project.height / 2, project.height / 2, -5000, 5000);
    } else {
      Mat4.perspectiveInto(baseProjMat, fovRad, aspect, nearPlane, farPlane);
    }
    const fps = Math.max(1, project.fps || 30);
    const use3DDepth = !isFlat2DPreview && (camEnabled || this.hasAny3DContentAtFrame(project, frame, allowPending));

    const baseWorldMats = SharedThreeWorld.computeCameraMatrices(project, baseCam || { enabled: false }, isFlat2DPreview, isSceneView);
    const worldMats = {
      fovRad,
      camDist,
      eyeDist: baseEyeDist,
      nearPlane,
      farPlane,
      isSceneView,
      projMat: baseWorldMats.projMat,
      viewMat: baseWorldMats.viewMat,
      cam: baseCam
    };
    const threeData = this._collectThreeWorldFrameData(project, frame, mediaMap, isFlat2DPreview, allowPending, baseCam);
    let threeBackdropSynced = false;
    if (!isTransparentNativePass && !isFlat2DPreview) {
      const bdCanvas = SharedThreeWorld.renderWorldBackdrop(
        project,
        frame,
        worldMats,
        threeData.renderItems,
        threeData.lightsData,
        threeData.particleBatches,
        outW,
        outH
      );
      if (bdCanvas) {
        threeBackdropSynced = true;
        this.getOrCreateTexture(compositor, '__three_world_bg', bdCanvas, ++this._threeWorldTexTick);
        this._resetDefaultShaderUniforms(compositor);
        this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniformMatrix4fv(uMvp, false, Mat4.scaleInPlace(Mat4.identityInto(bgMat), 2, 2, 1));
        gl.uniform2f(uTexel, 1 / Math.max(1, outW), 1 / Math.max(1, outH));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    for (let s = samples - 1; s >= 0; s--) {
      const subFrame = samples === 1 ? frame : frame - (s / samples) * 0.65;
      const masterAlpha = samples === 1 ? 1.0 : (s === 0 ? 0.85 : 0.22);
      const subJuncMap = samples === 1 && framePlan?.junctionInfo
        ? framePlan.junctionInfo.activeById
        : collectActiveTransitionJunctions(project, subFrame).activeById;

      Mat4.copyInto(projMat, baseProjMat);
      Mat4.identityInto(viewMat);
      const subCam = camEnabled ? this.resolveEffectiveCamera(project, subFrame, isFlat2DPreview, allowPending) : null;
      const cz = Math.max(MIN_UNBOUNDED_ZOOM, subCam?.zoom || 1);
      const curEyeDist = isSceneView ? (camDist / cz) : camDist;
      if (!isFlat2DPreview) {
        Mat4.translateInPlace(viewMat, 0, 0, -curEyeDist);
      }

      if (subCam) {
        if (!isFlat2DPreview && !isSceneView && Math.abs(cz - 1) > 1e-6) {
          projMat[0] *= cz;
          projMat[5] *= cz;
        } else if (isFlat2DPreview && Math.abs(cz - 1) > 1e-6) {
          Mat4.scaleInPlace(viewMat, cz, cz, 1);
        }
        Mat4.rotateZInPlace(viewMat, (-subCam.rotZ * Math.PI) / 180);
        Mat4.rotateXInPlace(viewMat, (subCam.rotX * Math.PI) / 180);
        Mat4.rotateYInPlace(viewMat, (subCam.rotY * Math.PI) / 180);
        Mat4.translateInPlace(viewMat, -subCam.x, subCam.y, -subCam.z);
      }

      const layerLoopCount = (samples === 1 && framePlan) ? framePlan.visibleIndices.length : project.layers.length;
      let orderedLayers = null;
      if (use3DDepth && samples === 1 && layerLoopCount > 1) {
        orderedLayers = [];
        let seg = [];
        const flushSeg = () => {
          if (seg.length <= 1) {
            for (let si = 0; si < seg.length; si++) orderedLayers.push(seg[si].layer);
          } else {
            const opaques = [];
            const cutouts = [];
            for (let si = 0; si < seg.length; si++) {
              const item = seg[si];
              if (item.opaque) opaques.push(item);
              else cutouts.push(item);
            }
            cutouts.sort((a, b) => (Math.abs(a.eyeZ - b.eyeZ) > 0.25 ? (a.eyeZ - b.eyeZ) : 0) || (a.origOrder - b.origOrder));
            for (let si = 0; si < opaques.length; si++) orderedLayers.push(opaques[si].layer);
            for (let si = 0; si < cutouts.length; si++) orderedLayers.push(cutouts[si].layer);
          }
          seg = [];
        };
        let origOrd = 0;
        for (let idx = layerLoopCount - 1; idx >= 0; idx--) {
          const cand = (framePlan) ? project.layers[framePlan.visibleIndices[idx]] : project.layers[idx];
          if (!cand || !cand.visible || cand.type === 'audio' || cand.type === 'group' || cand.type === 'camera') continue;
          if (allowPending && this.offloadedLayerIds.has(cand.id)) continue;
          if (!subJuncMap?.has(cand.id) && (subFrame < cand.startFrame || subFrame > cand.endFrame)) continue;
          if (cand.type === 'adjustment') {
            flushSeg();
            orderedLayers.push(cand);
            continue;
          }
          const tfC = this.resolveEffectiveTransform(cand, subFrame, allowPending);
          const trC = this.computeTransitionState(cand, subFrame, project.width, project.height, project);
          const pTfC = (cand.parentId && getLayersById().get(cand.parentId))
            ? this.resolveEffectiveTransform(getLayersById().get(cand.parentId), subFrame, allowPending)
            : null;
          let alphaC = masterAlpha * Math.max(0, Math.min(1, tfC.opacity)) * trC.alphaMul;
          if (pTfC) alphaC *= Math.max(0, Math.min(1, pTfC.opacity));
          const fxC = cand.fx || {};
          const maskC = cand.mask || {};
          const maskSpecC = maskC.type && maskC.type !== 'none' ? MASK_PRESET_BY_ID.get(maskC.type) : null;
          const chromaC = fxC.removeBgMode !== 'auto' && fxC.removeBgMode !== 'none' && (fxC.removeBgMode === 'chroma' || Boolean(fxC.chromaEnabled));
          const mediaC = mediaMap?.get?.(cand.mediaId);
          const hasSoftCutoutC = chromaC || fxC.removeBgMode === 'auto' || Boolean(maskSpecC?.shaderType) ||
            (trC.wipeType > 0) || Boolean(trC.isJunctionTop) ||
            cand.type === 'text' || cand.type === 'environment' ||
            (cand.type === 'image' && !_isKnownOpaqueMediaLayer(cand, mediaC));
          const isOpaqueC = (cand.blendMode || 'normal') === 'normal' && alphaC >= 0.98 && !hasSoftCutoutC;
          const wx = tfC.x + trC.dx + (pTfC ? pTfC.x : 0);
          const wyGl = -(tfC.y + trC.dy + (pTfC ? pTfC.y : 0));
          const wz = (tfC.z || 0) + (pTfC ? (pTfC.z || 0) : 0);
          const eyeZ = viewMat[2] * wx + viewMat[6] * wyGl + viewMat[10] * wz + viewMat[14];
          seg.push({ layer: cand, opaque: isOpaqueC, eyeZ, origOrder: origOrd++ });
        }
        flushSeg();
      }
      const iterCount = orderedLayers ? orderedLayers.length : layerLoopCount;
      for (let idx = orderedLayers ? 0 : (layerLoopCount - 1); orderedLayers ? (idx < iterCount) : (idx >= 0); orderedLayers ? idx++ : idx--) {
        const layer = orderedLayers
          ? orderedLayers[idx]
          : ((samples === 1 && framePlan) ? project.layers[framePlan.visibleIndices[idx]] : project.layers[idx]);
        if (!layer.visible || layer.type === 'audio' || layer.type === 'group' || layer.type === 'camera' || layer.type === 'light3d') continue;
        if (threeData.threeRenderedIds.has(layer.id)) continue;
        if (allowPending && this.offloadedLayerIds.has(layer.id)) continue;
        if (!subJuncMap?.has(layer.id) && (subFrame < layer.startFrame || subFrame > layer.endFrame)) continue;

        let parentTf = null;
        if (layer.parentId) {
          const parent = getLayersById().get(layer.parentId);
          if (parent) {
            if (!parent.visible || (!subJuncMap?.has(parent.id) && (subFrame < parent.startFrame || subFrame > parent.endFrame))) continue;
            parentTf = this.resolveEffectiveTransform(parent, subFrame, allowPending);
          }
        }

        const isAdjustment = layer.type === 'adjustment';
        if (isAdjustment && s > 0) continue;

        const layerMb = layer.motionBlur || {};
        const kfMb = (layer.keyframes?.motionBlur?.length || 0) > 0
          ? KeyframeEngine.getValueAtFrame(layer, 'motionBlur', frame, 0)
          : 0;
        const mbEnabled = Boolean(layerMb.enabled) || kfMb > 0.5 || Boolean(project.settings?.motionBlur);
        const mbStrength = kfMb > 0.5
          ? Math.max(0.1, Math.min(1.5, kfMb / 100))
          : Math.max(0.1, Math.min(1.5, Number(layerMb.strength) || 0.7));
        const allowLayerMb = !(allowPending && this.isPlaybackActive && this.previewQuality === 'low');
        const layerMbActive = !isAdjustment && allowLayerMb && mbEnabled &&
          this.hasLayerMotionVelocity(layer, frame, project.width, project.height, allowPending);
        const mbWeights = (allowPending && this.isPlaybackActive && this.previewQuality === 'good')
          ? [0.64, 0.38, 0.22]
          : [0.64, 0.45, 0.34, 0.26, 0.20, 0.15];
        const layerSamples = (samples === 1 && layerMbActive) ? mbWeights.length : 1;

        for (let ls = layerSamples - 1; ls >= 0; ls--) {
          try {
          const effFrame = layerSamples > 1
            ? Math.max(layer.startFrame, Math.min(layer.endFrame, frame - (ls / (layerSamples - 1)) * 0.9 * mbStrength))
            : (layerMbActive && samples > 1 && s > 0
                ? Math.max(layer.startFrame, Math.min(layer.endFrame, frame - (s / samples) * (0.65 + mbStrength * 0.45)))
                : subFrame);
          const layerParentTf = layerSamples > 1 && layer.parentId && getLayersById().get(layer.parentId)
            ? this.resolveEffectiveTransform(getLayersById().get(layer.parentId), effFrame, allowPending)
            : parentTf;

          if (layer.type === 'environment') {
            const ep = layer.envProps || {};
            const sprite = this.getEnvironmentSpriteCanvas(ep);
            if (!sprite) continue;
            const tf = this.resolveEffectiveTransform(layer, effFrame, allowPending);
            const trState = this.computeTransitionState(layer, effFrame, project.width, project.height, project);
            const lsAlpha = layerSamples > 1 ? mbWeights[ls] : 1.0;
            let baseAlpha = masterAlpha * lsAlpha * Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
            if (layerParentTf) baseAlpha *= Math.max(0, Math.min(1, layerParentTf.opacity));
            if (!Number.isFinite(baseAlpha) || baseAlpha <= 0.002) continue;

            const particleList = this._buildEnvParticleMvps(
              layer,
              effFrame,
              fps,
              project,
              viewMat,
              projMat,
              isFlat2DPreview,
              layerParentTf,
              tf,
              trState,
              { isSceneView, camDist, nearPlane, camPose: subCam }
            );
            if (particleList.length === 0) continue;

            const glowTok = Math.round(Math.max(0, Math.min(1, Number(ep.glow) || 0)) * 20);
            const isRandomCol = ep.randomColors === true || ep.colorMode === 'random';
            const colorTok = isRandomCol ? 'random' : `${ep.color || ''}_${ep.color2 || ''}`;
            const envTexKey = `${layer.id}__env`;
            const envTexTok = `${ep.shape || 'sphere'}_${colorTok}_${glowTok}_v2`;
            this.getOrCreateTexture(compositor, envTexKey, sprite, envTexTok);
            this._resetDefaultShaderUniforms(compositor);
            this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
            const envBlend = ep.additive ? 'add' : (layer.blendMode || 'normal');
            if (envBlend === 'add') {
              gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
              gl.uniform1f(uPremul, 0);
            } else if (envBlend === 'screen') {
              gl.uniform1f(uPremul, 1);
              gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            } else if (envBlend === 'multiply') {
              gl.uniform1f(uPremul, 1);
              gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            } else {
              gl.uniform1f(uPremul, 0);
              gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            }
            const uUvRect = compositor.uUvRect;
            for (let pi = 0; pi < particleList.length; pi++) {
              const pt = particleList[pi];
              const pa = pt.alpha * baseAlpha;
              if (pa <= 0.005) continue;
              if (uColorTint) {
                if (pt.colorRgb) {
                  gl.uniform4f(uColorTint, pt.colorRgb[0], pt.colorRgb[1], pt.colorRgb[2], 0.90);
                } else if (pt.depthTint) {
                  gl.uniform4f(uColorTint, pt.depthTint[0], pt.depthTint[1], pt.depthTint[2], pt.depthTintAlpha || 0.30);
                } else {
                  gl.uniform4f(uColorTint, 1, 1, 1, 0);
                }
              }
              if (uUvRect) {
                const uv = pt.uvRect;
                if (uv) gl.uniform4f(uUvRect, uv[0], uv[1], uv[2], uv[3]);
                else gl.uniform4f(uUvRect, 0, 0, 1, 1);
              }
              gl.uniformMatrix4fv(uMvp, false, pt.mvp);
              gl.uniform1f(uAlpha, pa);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
            if (uUvRect) gl.uniform4f(uUvRect, 0, 0, 1, 1);
            if (uColorTint) gl.uniform4f(uColorTint, 1, 1, 1, 0);
            continue;
          }

          const drawable = isAdjustment ? null : this.resolveProcessedDrawable(layer, effFrame, fps, mediaMap, !allowPending);
          if (!isAdjustment && !drawable) continue;

          const tf = this.resolveEffectiveTransform(layer, effFrame, allowPending);
          const trState = this.computeTransitionState(layer, effFrame, project.width, project.height, project);
          const lsAlpha = layerSamples > 1 ? mbWeights[ls] : 1.0;
          let alpha = (isAdjustment ? 1.0 : masterAlpha * lsAlpha) * Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
          if (layerParentTf) alpha *= Math.max(0, Math.min(1, layerParentTf.opacity));
          if (!Number.isFinite(alpha) || alpha <= 0.002) continue;

          const effExtrude = !isAdjustment && !isFlat2DPreview
            ? Math.max(0, (tf.extrudeDepth || 0) * Math.max(0.05, Math.abs(tf.scaleZ ?? 1)))
            : 0;
          const isExtruded3D = effExtrude > 0.5;

          let mvp;
          let texelW;
          let texelH;
          if (isAdjustment) {
            const adjTex = this.copyFramebufferToAdjustmentTex(compositor, outW, outH);
            if (!adjTex) continue;
            this.bindCompositorQuadBuffer(compositor, compositor.fboPosBuf);
            mvp = Mat4.scaleInPlace(Mat4.identityInto(mvpMat), 2, 2, 1);
            texelW = Math.max(1, outW);
            texelH = Math.max(1, outH);
          } else {
            Mat4.identityInto(modelMat);
            if (layerParentTf) {
              Mat4.translateInPlace(modelMat, layerParentTf.x, -layerParentTf.y, isFlat2DPreview ? 0 : (layerParentTf.z || 0));
              Mat4.rotateZInPlace(modelMat, (-layerParentTf.rotation * Math.PI) / 180);
              if (!isFlat2DPreview) {
                Mat4.rotateXInPlace(modelMat, ((layerParentTf.rotX || 0) * Math.PI) / 180);
                Mat4.rotateYInPlace(modelMat, ((layerParentTf.rotY || 0) * Math.PI) / 180);
              }
              const childHasRot = Math.abs(tf.rotation + (trState.rotDelta || 0)) > 0.05 ||
                Math.abs(tf.rotX || 0) > 0.05 ||
                Math.abs(tf.rotY || 0) > 0.05;
              const pIso = (layerParentTf.scaleX + layerParentTf.scaleY) * 0.5;
              const effPSX = (!isFlat2DPreview && childHasRot && Math.abs(layerParentTf.scaleX - layerParentTf.scaleY) > 0.01) ? pIso : layerParentTf.scaleX;
              const effPSY = (!isFlat2DPreview && childHasRot && Math.abs(layerParentTf.scaleX - layerParentTf.scaleY) > 0.01) ? pIso : layerParentTf.scaleY;
              Mat4.scaleInPlace(modelMat, effPSX, effPSY, layerParentTf.scaleZ ?? 1);
            }

            const flipSX = layer.flipX ? -1 : 1;
            const flipSY = layer.flipY ? -1 : 1;
            Mat4.translateInPlace(modelMat, tf.x + trState.dx, -(tf.y + trState.dy), isFlat2DPreview ? 0 : (tf.z || 0));
            Mat4.rotateZInPlace(modelMat, (-(tf.rotation + (trState.rotDelta || 0)) * Math.PI) / 180);
            if (!isFlat2DPreview) {
              Mat4.rotateXInPlace(modelMat, ((tf.rotX || 0) * Math.PI) / 180);
              Mat4.rotateYInPlace(modelMat, ((tf.rotY || 0) * Math.PI) / 180);
            }
            Mat4.scaleInPlace(
              modelMat,
              tf.scaleX * trState.scaleMul * flipSX,
              tf.scaleY * trState.scaleMul * flipSY,
              isExtruded3D ? 1 : (tf.scaleZ ?? 1)
            );
            Mat4.translateInPlace(modelMat, -tf.anchorX, tf.anchorY, 0);
            Mat4.scaleInPlace(modelMat, drawable.w, drawable.h, isExtruded3D ? effExtrude : 1);

            let planarH4 = null;
            if (layer.planarPin?.sourceLayerId) {
              const pinSrc = project.layers.find((pl) => pl.id === layer.planarPin.sourceLayerId);
              const pinCorners = pinSrc?.planarTrackData
                ? getPlanarCornersAtFrame(pinSrc.planarTrackData, frame)
                : null;
              if (pinCorners) {
                planarH4 = computePlanarHomographyMat4(pinCorners, {
                  flipX: Boolean(layer.flipX),
                  flipY: Boolean(layer.flipY),
                  inset: Number(layer.planarPin.inset) || 0
                });
              }
            }
            if (planarH4) {
              Mat4.multiplyInto(vmMat, viewMat, planarH4);
              mvp = Mat4.multiplyInto(mvpMat, projMat, vmMat);
            } else {
              Mat4.multiplyInto(vmMat, viewMat, modelMat);
              mvp = Mat4.multiplyInto(mvpMat, projMat, vmMat);
            }
            this.getOrCreateTexture(compositor, drawable.cacheKey || layer.mediaId || layer.id, drawable.el, drawable.token ?? null);
            texelW = Math.max(1, drawable.w);
            texelH = Math.max(1, drawable.h);
          }

        const blend = layer.blendMode || 'normal';
        let premul = 0;
        if (blend === 'add') {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        } else if (blend === 'screen') {
          premul = 1;
          gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        } else if (blend === 'multiply') {
          premul = 1;
          gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        } else {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        }

        const fx = layer.fx || {};
        const mask = layer.mask || {};
        const crop = layer.crop || {};
        const vfxList = (!layer.vfxStack?.length && (!layer.vfx?.type || layer.vfx.type === 'none'))
          ? NOOP_VFX_ARRAY
          : TimelineEngine.getActiveVfxList(layer);
        const lastVfx = vfxList.length > 0 ? vfxList[vfxList.length - 1] : null;
        const keyRgb = this.hexToRgb01(fx.chromaColor || '#00FF00');
        const outRgb = this.hexToRgb01(fx.outlineColor || '#FFFFFF');
        const maskSpec = mask.type && mask.type !== 'none' ? MASK_PRESET_BY_ID.get(mask.type) : null;
        const maskShaderType = maskSpec ? maskSpec.shaderType : 0;

        const adjScale = isAdjustment ? this.getAdjustmentIntensityScale(layer, subFrame) : 1;
        // If 2+ stacked VFX are active, run pre-passes 0..N-2 through ping-pong FBOs first
        if (vfxList.length > 1) {
          const passW = isAdjustment ? outW : Math.min(outW, Math.max(64, Math.round(texelW)));
          const passH = isAdjustment ? outH : Math.min(outH, Math.max(64, Math.round(texelH)));
          const srcTex = isAdjustment
            ? compositor.adjTex
            : compositor.textures.get(drawable.cacheKey || layer.mediaId || layer.id);
          if (srcTex && this.ensureFxPingPong(compositor, passW, passH)) {
            let curSrcTex = srcTex;
            try {
              this._resetDefaultShaderUniforms(compositor);
              this.bindCompositorQuadBuffer(compositor, compositor.fboPosBuf);
              gl.disable(gl.DEPTH_TEST);
              gl.disable(gl.BLEND);
              gl.viewport(0, 0, compositor.fxW, compositor.fxH);
              gl.uniformMatrix4fv(uMvp, false, Mat4.scaleInPlace(Mat4.identityInto(bgMat), 2, 2, 1));
              gl.uniform2f(uTexel, 1 / Math.max(1, passW), 1 / Math.max(1, passH));

              let targetIdx = 0;
              for (let vi = 0; vi < vfxList.length - 1; vi++) {
                const vItem = vfxList[vi];
                const spec = VIDEO_EFFECT_PRESET_BY_ID.get(vItem.type);
                const sId = spec ? spec.shaderId : 0;
                const vTime = ((subFrame - layer.startFrame) / fps) * (vItem.speed || 1);
                const targetFbo = targetIdx === 0 ? compositor.fxFboA : compositor.fxFboB;
                const nextTex = targetIdx === 0 ? compositor.fxTexA : compositor.fxTexB;
                gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, curSrcTex);
                gl.uniform3f(uVfx, sId, (vItem.intensity ?? 0.65) * adjScale, vTime);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                curSrcTex = nextTex;
                targetIdx = 1 - targetIdx;
              }
            } finally {
              gl.bindFramebuffer(gl.FRAMEBUFFER, null);
              gl.viewport(0, 0, outW, outH);
              gl.enable(gl.BLEND);
              gl.activeTexture(gl.TEXTURE0);
              gl.bindTexture(gl.TEXTURE_2D, curSrcTex || srcTex);
              this.bindCompositorQuadBuffer(compositor, isAdjustment ? compositor.fboPosBuf : compositor.posBuf);
            }
          }
        }

        const vfxSpec = lastVfx ? VIDEO_EFFECT_PRESET_BY_ID.get(lastVfx.type) : null;
        const vfxShaderId = vfxSpec ? vfxSpec.shaderId : 0;
        const vfxTime = lastVfx ? (((subFrame - layer.startFrame) / fps) * (lastVfx.speed || 1)) : 0;

        gl.uniformMatrix4fv(uMvp, false, mvp);
        gl.uniform1f(uAlpha, alpha);
        gl.uniform1f(uPremul, premul);
        if (uDepthDiscard) gl.uniform1f(uDepthDiscard, (use3DDepth && !isAdjustment) ? 1 : 0);
        gl.uniform1f(uBright, ((Number(fx.brightness) || 0) * adjScale) + (trState.brightDelta || 0));
        gl.uniform1f(uContrast, 1 + ((fx.contrast ?? 1) - 1) * adjScale);
        gl.uniform1f(uSat, 1 + ((fx.saturation ?? 1) - 1) * adjScale);
        gl.uniform1f(uTemp, (Number(fx.temperature) || 0) * adjScale);
        gl.uniform1f(uTint, (Number(fx.tint) || 0) * adjScale);
        gl.uniform1f(uExposure, (Number(fx.exposure) || 0) * adjScale);
        gl.uniform1f(uHighlights, (Number(fx.highlights) || 0) * adjScale);
        gl.uniform1f(uShadows, (Number(fx.shadows) || 0) * adjScale);
        gl.uniform1f(uFade, (Number(fx.fade) || 0) * adjScale);
        gl.uniform1f(uSharpen, (Number(fx.sharpen) || 0) * adjScale);
        gl.uniform1f(uBlur, ((Number(fx.blur) || 0) * adjScale) + (trState.blurDelta || 0));
        gl.uniform1f(uVignette, (Number(fx.vignette) || 0) * adjScale);
        gl.uniform1f(uGrain, (Number(fx.grain) || 0) * adjScale);
        gl.uniform2f(uTexel, 1 / texelW, 1 / texelH);
        const chromaActive = !isAdjustment && fx.removeBgMode !== 'auto' && fx.removeBgMode !== 'none' &&
          (fx.removeBgMode === 'chroma' || Boolean(fx.chromaEnabled));
        gl.uniform1f(uChromaOn, chromaActive ? 1 : 0);
        gl.uniform3f(uChromaKey, keyRgb[0], keyRgb[1], keyRgb[2]);
        gl.uniform1f(uChromaSim, fx.chromaSimilarity ?? 0.35);
        if (uChromaInt) gl.uniform1f(uChromaInt, fx.chromaIntensity ?? 1.0);
        gl.uniform1f(uChromaSmooth, fx.chromaSmoothness ?? 0.12);
        gl.uniform1f(uChromaSpill, fx.chromaSpill ?? 0.5);
        gl.uniform1f(uOutlineW, isAdjustment ? 0 : (Number(fx.outlineWidth) || 0));
        gl.uniform3f(uOutlineCol, outRgb[0], outRgb[1], outRgb[2]);
        gl.uniform1f(uMaskType, maskShaderType);
        gl.uniform4f(
          uMaskRect,
          Number(mask.offsetX) || 0,
          Number(mask.offsetY) || 0,
          mask.scaleX ?? 0.85,
          mask.scaleY ?? 0.85
        );
        gl.uniform1f(uMaskRot, ((Number(mask.rotation) || 0) * Math.PI) / 180);
        gl.uniform1f(uMaskFeather, mask.feather ?? 0.05);
        gl.uniform1f(uMaskInvert, mask.invert ? 1 : 0);
        gl.uniform4f(
          uCropRect,
          Number(crop.left) || 0,
          Number(crop.top) || 0,
          Number(crop.right) || 0,
          Number(crop.bottom) || 0
        );
        if (uStab) {
          if (isAdjustment) {
            gl.uniform4f(uStab, 0, 0, 0, 1);
            if (uStabWarp) gl.uniform2f(uStabWarp, 0, 0);
          } else {
            const stab = getStabilizerAtFrame(layer, subFrame, fps);
            gl.uniform4f(
              uStab,
              stab.dx / texelW,
              stab.dy / texelH,
              stab.rot,
              stab.cropScale
            );
            if (uStabWarp) gl.uniform2f(uStabWarp, (stab.shearX || 0) + motionShear(layer, subFrame), 0);
          }
        }
        gl.uniform3f(uVfx, vfxShaderId, ((lastVfx?.intensity) ?? 0.65) * adjScale, vfxTime);
        gl.uniform2f(uWipe, trState.wipeType, trState.wipeProgress);
        if (uHsl) {
          if (Array.isArray(fx.hsl) && fx.hsl.length === 8) {
            for (let cIdx = 0; cIdx < 8; cIdx++) {
              const ch = fx.hsl[cIdx] || [0, 0, 0];
              scratchHsl[cIdx * 3] = Number(ch[0]) || 0;
              scratchHsl[cIdx * 3 + 1] = Number(ch[1]) || 0;
              scratchHsl[cIdx * 3 + 2] = Number(ch[2]) || 0;
            }
            gl.uniform3fv(uHsl, scratchHsl);
            compositor.lastHslZero = false;
          } else if (!compositor.lastHslZero) {
            gl.uniform3fv(uHsl, zeroHsl);
            compositor.lastHslZero = true;
          }
        }
        if (uColorTint) {
          if (layer.type !== 'text' && layer.type !== 'shape' && layer.keyframes?.color?.length > 0) {
            const tintHex = KeyframeEngine.getColorAtFrame(layer, subFrame, fx.tintColor || '#FFFFFF');
            const [tr, tg, tb] = this.hexToRgb01(tintHex);
            gl.uniform4f(uColorTint, tr, tg, tb, 0.45);
          } else {
            gl.uniform4f(uColorTint, 1, 1, 1, 0);
          }
        }

        if (uLightLocal) {
          if (isExtruded3D) {
            const c0x = modelMat[0], c0y = modelMat[1], c0z = modelMat[2];
            const c1x = modelMat[4], c1y = modelMat[5], c1z = modelMat[6];
            const c2x = modelMat[8], c2y = modelMat[9], c2z = modelMat[10];
            const l0 = Math.hypot(c0x, c0y, c0z) || 1;
            const l1 = Math.hypot(c1x, c1y, c1z) || 1;
            const l2 = Math.hypot(c2x, c2y, c2z) || 1;
            const lx = 0.42, ly = 0.58, lz = 0.70;
            gl.uniform3f(
              uLightLocal,
              (c0x * lx + c0y * ly + c0z * lz) / l0,
              (c1x * lx + c1y * ly + c1z * lz) / l1,
              (c2x * lx + c2y * ly + c2z * lz) / l2
            );
          } else {
            gl.uniform3f(uLightLocal, 0.42, 0.58, 0.70);
          }
        }
        if (u3DShade) gl.uniform1f(u3DShade, isExtruded3D ? 1 : 0);
        if (uZOffset) gl.uniform1f(uZOffset, 0);
        if (uExtrudeMode) gl.uniform1f(uExtrudeMode, 0);
        if (uSideColor) gl.uniform4f(uSideColor, 1, 1, 1, 0);
        if (uSliceShade) gl.uniform1f(uSliceShade, 1);

        if (isAdjustment) {
          gl.disable(gl.DEPTH_TEST);
          gl.depthMask(false);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
        } else if (isExtruded3D) {
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.LEQUAL);
          gl.depthMask(alpha >= 0.94);

          const hasCustomSideCol = Boolean(layer.extrudeColor && String(layer.extrudeColor).trim());
          const sideHex = hasCustomSideCol
            ? layer.extrudeColor
            : (layer.type === 'shape' ? (layer.shapeProps?.fillColor || '#7C4DFF') : '#1E293B');
          const [sr, sg, sb] = this.hexToRgb01(sideHex);
          const hasTransparencyGate =
            chromaActive ||
            fx.removeBgMode === 'auto' ||
            maskShaderType > 0 ||
            (Number(crop.left) || 0) > 0 ||
            (Number(crop.right) || 0) > 0 ||
            (Number(crop.top) || 0) > 0 ||
            (Number(crop.bottom) || 0) > 0 ||
            trState.wipeType > 0;
          const isShapeSolid =
            layer.type === 'shape' &&
            layer.shapeProps?.shapeType !== 'line' &&
            !hasTransparencyGate;
          const isMediaSolidBox =
            (layer.type === 'image' || layer.type === 'video') &&
            !hasTransparencyGate &&
            !String(layer.name || '').toLowerCase().includes('doodle') &&
            !String(layer.name || '').toLowerCase().includes('cutout');

          if (isShapeSolid) {
            const mesh = this._getExtrudedShapeMesh(compositor, layer, texelW, texH);
            this.bindCompositorQuadBuffer(compositor, mesh.buf);
            if (uExtrudeMode) gl.uniform1f(uExtrudeMode, 1);
            if (uSliceShade) gl.uniform1f(uSliceShade, 1.0);
            if (uSideColor) gl.uniform4f(uSideColor, sr, sg, sb, 0.0);
            gl.drawArrays(gl.TRIANGLES, 0, mesh.capCount);

            if (uExtrudeMode) gl.uniform1f(uExtrudeMode, 2);
            if (uSliceShade) gl.uniform1f(uSliceShade, 0.86);
            if (uSideColor) gl.uniform4f(uSideColor, sr, sg, sb, hasCustomSideCol ? 0.96 : 0.82);
            gl.drawArrays(gl.TRIANGLES, mesh.sideOffset, mesh.sideCount);
            this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
          } else if (isMediaSolidBox) {
            this.bindCompositorQuadBuffer(compositor, compositor.boxBuf);
            if (uExtrudeMode) gl.uniform1f(uExtrudeMode, 1);
            if (uSliceShade) gl.uniform1f(uSliceShade, 1.0);
            if (uSideColor) gl.uniform4f(uSideColor, sr, sg, sb, 0.0);
            gl.drawArrays(gl.TRIANGLES, 0, 12);

            if (uExtrudeMode) gl.uniform1f(uExtrudeMode, 2);
            if (uSliceShade) gl.uniform1f(uSliceShade, 0.86);
            if (uSideColor) gl.uniform4f(uSideColor, sr, sg, sb, hasCustomSideCol ? 0.92 : 0.0);
            gl.drawArrays(gl.TRIANGLES, 12, 24);
            this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
          } else {
            this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
            const maxSlices = (allowPending && this.isPlaybackActive) ? 14 : 26;
            const slices = Math.max(8, Math.min(maxSlices, Math.round(effExtrude / 3.2)));
            if (uExtrudeMode) gl.uniform1f(uExtrudeMode, 1);
            for (let sl = 0; sl <= slices; sl++) {
              const frac = sl / slices;
              const zOff = -0.5 + frac;
              const shade = frac >= 0.999 ? 1.0 : (0.50 + 0.38 * frac);
              if (uZOffset) gl.uniform1f(uZOffset, zOff);
              if (uSliceShade) gl.uniform1f(uSliceShade, shade);
              if (uSideColor) {
                if (frac >= 0.999) gl.uniform4f(uSideColor, 1, 1, 1, 0);
                else gl.uniform4f(uSideColor, sr, sg, sb, hasCustomSideCol ? 0.85 : 0.0);
              }
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
            if (uZOffset) gl.uniform1f(uZOffset, 0);
          }
        } else {
          if (use3DDepth) {
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            const mediaForDepth = mediaMap?.get?.(layer.mediaId);
            const isCutoutLayer = chromaActive || fx.removeBgMode === 'auto' || maskShaderType > 0 ||
              layer.type === 'text' || layer.type === 'environment' ||
              (layer.type === 'image' && !_isKnownOpaqueMediaLayer(layer, mediaForDepth));
            gl.depthMask(blend === 'normal' && alpha >= 0.98 && !layerMbActive && !isCutoutLayer);
          } else {
            gl.disable(gl.DEPTH_TEST);
          }
          this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
          } catch (layerErr) {
            console.warn('WebGL layer render skipped:', layer?.id, layerErr);
            try {
              gl.bindFramebuffer(gl.FRAMEBUFFER, null);
              gl.viewport(0, 0, outW, outH);
              gl.enable(gl.BLEND);
              this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
            } catch {}
          }
        }
      }
    }
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
    if (threeData.renderItems.length > 0 || threeData.particleBatches.length > 0) {
      const fgCanvas = SharedThreeWorld.renderWorldForeground(
        project,
        frame,
        worldMats,
        threeData.renderItems,
        threeData.lightsData,
        threeData.particleBatches,
        outW,
        outH,
        threeBackdropSynced
      );
      if (fgCanvas) {
        this.getOrCreateTexture(compositor, '__three_world_fg', fgCanvas, ++this._threeWorldTexTick);
        this._resetDefaultShaderUniforms(compositor);
        this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniformMatrix4fv(uMvp, false, Mat4.scaleInPlace(Mat4.identityInto(bgMat), 2, 2, 1));
        gl.uniform2f(uTexel, 1 / Math.max(1, outW), 1 / Math.max(1, outH));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    // Render active In/Out/Loop animation particles across all visible layers (including Three.js & partial-offloaded layers)
    if (project?.layers?.length) {
      const partLayersById = getLayersById();
      const { viewMat: pViewMat, projMat: pProjMat } = this.computeCameraMatrices(project, frame, isFlat2DPreview, allowPending);
      for (let i = project.layers.length - 1; i >= 0; i--) {
        const pLayer = project.layers[i];
        if (!pLayer || !pLayer.visible || pLayer.type === 'audio' || pLayer.type === 'group' || pLayer.type === 'camera' || pLayer.type === 'light3d') continue;
        if (frame < pLayer.startFrame || frame > pLayer.endFrame) continue;
        if (!KeyframeEngine.hasParticleAnimation(pLayer)) continue;
        let pParentTf = null;
        if (pLayer.parentId) {
          const par = partLayersById.get(pLayer.parentId);
          if (par && (!par.visible || frame < par.startFrame || frame > par.endFrame)) continue;
          if (par) pParentTf = this.resolveEffectiveTransform(par, frame, allowPending);
        }
        const batch = this._buildAnimParticleBatch(pLayer, frame, fps, project, pViewMat, pProjMat, isFlat2DPreview, mediaMap, allowPending, pParentTf);
        if (!batch || batch.particles.length === 0) continue;
        this.getOrCreateTexture(compositor, batch.texKey, batch.sprite, batch.texTok);
        this._resetDefaultShaderUniforms(compositor);
        this.bindCompositorQuadBuffer(compositor, compositor.posBuf);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.uniform1f(uPremul, 0);
        if (batch.additive) {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        } else {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        }
        if (compositor.uUvRect) gl.uniform4f(compositor.uUvRect, 0, 0, 1, 1);
        for (let pi = 0; pi < batch.particles.length; pi++) {
          const pt = batch.particles[pi];
          if (uColorTint && pt.colorRgb) {
            gl.uniform4f(uColorTint, pt.colorRgb[0], pt.colorRgb[1], pt.colorRgb[2], 0.96);
          }
          gl.uniformMatrix4fv(uMvp, false, pt.mvp);
          gl.uniform1f(uAlpha, pt.alpha);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        if (uColorTint) gl.uniform4f(uColorTint, 1, 1, 1, 0);
      }
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  renderCanvas2DFallback(ctx, project, frame, mediaMap, w, h, isFlat2DPreview = false, allowPending = false) {
    ctx.save();
    if (allowPending && this.offloadBackground) {
      ctx.clearRect(0, 0, w, h);
    } else {
      if (project.backgroundMode === 'gradient') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, project.backgroundGradient?.[0] || '#0F172A');
        g.addColorStop(1, project.backgroundGradient?.[1] || '#1E1B4B');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = project.backgroundColor || '#05070B';
      }
      ctx.fillRect(0, 0, w, h);
    }
    ctx.scale(w / project.width, h / project.height);

    const cam = this.resolveEffectiveCamera(project, frame, isFlat2DPreview, allowPending);
    const isSceneView2d = !isFlat2DPreview && cam.enabled && allowPending && Boolean(this.viewport3D?.enabled) && this.viewport3D?.viewMode === 'scene';
    const worldMats2d = SharedThreeWorld.computeCameraMatrices(project, cam, isFlat2DPreview, isSceneView2d);
    const threeData2d = this._collectThreeWorldFrameData(project, frame, mediaMap, isFlat2DPreview, allowPending, cam);
    let threeSynced2d = false;
    if (!(allowPending && this.offloadBackground) && !isFlat2DPreview) {
      const bd2d = SharedThreeWorld.renderWorldBackdrop(
        project,
        frame,
        worldMats2d,
        threeData2d.renderItems,
        threeData2d.lightsData,
        threeData2d.particleBatches,
        w,
        h
      );
      if (bd2d) {
        threeSynced2d = true;
        ctx.drawImage(bd2d, 0, 0, project.width, project.height);
      }
    }

    const framePlan2d = computeVisibleLayerPlan(project, frame, {
      mediaMap,
      isFlat2D: isFlat2DPreview && !cam.enabled,
      allowPending,
      skipOffloaded: Boolean(allowPending && this.offloadedLayerIds?.size),
      offloadedLayerIds: this.offloadedLayerIds,
      resolveEffectiveTransform: (l, f, ap) => this.resolveEffectiveTransform(l, f, ap),
      computeTransitionState: (l, f, pw, ph, p) => this.computeTransitionState(l, f, pw, ph, p || project)
    });
    let layersById = framePlan2d.layersById;
    const junc2dMap = framePlan2d.junctionInfo?.activeById || null;
    const getLayersById2d = () => {
      if (!layersById) {
        layersById = new Map();
        for (let idx = 0; idx < project.layers.length; idx++) {
          layersById.set(project.layers[idx].id, project.layers[idx]);
        }
      }
      return layersById;
    };
    const vis2d = framePlan2d.visibleIndices;
    for (let vi = vis2d.length - 1; vi >= 0; vi--) {
      const layer = project.layers[vis2d[vi]];
      if (!layer.visible || layer.type === 'audio' || layer.type === 'group' || layer.type === 'camera' || layer.type === 'light3d') continue;
      if (threeData2d.threeRenderedIds.has(layer.id)) continue;
      if (allowPending && this.offloadedLayerIds.has(layer.id)) continue;
      if (!junc2dMap?.has(layer.id) && (frame < layer.startFrame || frame > layer.endFrame)) continue;

      let parentTf = null;
      if (layer.parentId) {
        const parent = getLayersById2d().get(layer.parentId);
        if (parent) {
          if (!parent.visible || (!junc2dMap?.has(parent.id) && (frame < parent.startFrame || frame > parent.endFrame))) continue;
          parentTf = this.resolveEffectiveTransform(parent, frame, allowPending);
        }
      }

      if (layer.type === 'adjustment') {
        const tf = this.resolveEffectiveTransform(layer, frame, allowPending);
        const trState = this.computeTransitionState(layer, frame, project.width, project.height, project);
        let alpha = Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
        if (parentTf) alpha *= Math.max(0, Math.min(1, parentTf.opacity));
        if (alpha <= 0.002) continue;

        if (!this._adj2dCanvas) this._adj2dCanvas = document.createElement('canvas');
        if (this._adj2dCanvas.width !== w || this._adj2dCanvas.height !== h) {
          this._adj2dCanvas.width = w;
          this._adj2dCanvas.height = h;
        }
        const actx = this._adj2dCanvas.getContext('2d');
        actx.clearRect(0, 0, w, h);
        actx.drawImage(ctx.canvas, 0, 0, w, h);

        const fx = layer.fx || {};
        const vfxList = TimelineEngine.getActiveVfxList(layer);
        const adjScale = this.getAdjustmentIntensityScale(layer, frame);
        const bright = Math.max(0.1, 1 + ((Number(fx.brightness) || 0) + (Number(fx.exposure) || 0) * 0.45) * adjScale + (trState.brightDelta || 0));
        const contrast = Math.max(0.1, 1 + ((fx.contrast ?? 1) - 1) * adjScale);
        const sat = Math.max(0, 1 + ((fx.saturation ?? 1) - 1) * adjScale);
        const blurPx = Math.max(0, ((Number(fx.blur) || 0) * adjScale + (trState.blurDelta || 0)) * (w / Math.max(1, project.width)));
        const tempHue = ((Number(fx.temperature) || 0) * -22 + (Number(fx.tint) || 0) * 20) * adjScale;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const blendMap = { add: 'lighter', screen: 'screen', multiply: 'multiply' };
        ctx.globalCompositeOperation = blendMap[layer.blendMode] || 'source-over';
        ctx.globalAlpha = alpha;
        ctx.filter = `brightness(${bright.toFixed(2)}) contrast(${contrast.toFixed(2)}) saturate(${sat.toFixed(2)}) hue-rotate(${tempHue.toFixed(1)}deg) blur(${blurPx.toFixed(1)}px)`;

        const fps = Math.max(1, project.fps || 30);
        let shakeDx = 0;
        let shakeDy = 0;
        for (const vItem of vfxList) {
          const vt = ((frame - layer.startFrame) / fps) * (vItem.speed || 1);
          const vi = (vItem.intensity ?? 0.65) * adjScale;
          if (vItem.type === 'shake' || vItem.type === 'shakeCam') {
            shakeDx += Math.sin(vt * 29) * 14 * vi;
            shakeDy += Math.cos(vt * 37) * 14 * vi;
          }
        }
        ctx.drawImage(this._adj2dCanvas, shakeDx, shakeDy, w, h);
        ctx.filter = 'none';

        for (const vItem of vfxList) {
          const vt = ((frame - layer.startFrame) / fps) * (vItem.speed || 1);
          const vi = Math.max(0, Math.min(1.5, (vItem.intensity ?? 0.65) * adjScale));
          if (vItem.type === 'nightVision') {
            ctx.fillStyle = `rgba(30, 220, 90, ${(0.24 * vi).toFixed(3)})`;
            ctx.fillRect(0, 0, w, h);
          } else if (vItem.type === 'flash' || vItem.type === 'flashPulse') {
            const pulse = Math.pow(Math.max(0, Math.sin(vt * 8)), 4);
            ctx.fillStyle = `rgba(255, 255, 255, ${(pulse * 0.55 * vi).toFixed(3)})`;
            ctx.fillRect(0, 0, w, h);
          } else if (vItem.type === 'vhs' || vItem.type === 'vhsRetro' || vItem.type === 'crt' || vItem.type === 'crtScan') {
            ctx.fillStyle = `rgba(0, 0, 0, ${(0.18 * vi).toFixed(3)})`;
            for (let sy = 0; sy < h; sy += 6) ctx.fillRect(0, sy, w, 2);
          } else if (vItem.type === 'glitch' || vItem.type === 'rgbSplit') {
            ctx.fillStyle = `rgba(163, 255, 18, ${(0.16 * vi).toFixed(3)})`;
            ctx.fillRect(Math.sin(vt * 19) * 10, 0, w, h);
          } else if (vItem.type === 'strobe' || vItem.type === 'strobeBlack') {
            if (Math.sin(vt * 18) >= 0.45) {
              ctx.fillStyle = `rgba(0, 0, 0, ${(0.82 * vi).toFixed(3)})`;
              ctx.fillRect(0, 0, w, h);
            }
          } else if (vItem.type === 'dreamGlow') {
            ctx.fillStyle = `rgba(255, 240, 255, ${(0.16 * vi).toFixed(3)})`;
            ctx.fillRect(0, 0, w, h);
          } else if (vItem.type === 'edgeNeon') {
            ctx.fillStyle = `rgba(163, 255, 18, ${(0.14 * vi).toFixed(3)})`;
            ctx.fillRect(0, 0, w, h);
          } else if (vItem.type === 'filmGrain' || vItem.type === 'halftone') {
            ctx.fillStyle = `rgba(20, 20, 20, ${(0.12 * vi).toFixed(3)})`;
            ctx.fillRect(0, 0, w, h);
          } else if (vItem.type === 'zoomBlur') {
            ctx.save();
            ctx.globalAlpha = Math.min(0.45, 0.28 * vi);
            const z = 1 + 0.06 * vi;
            ctx.drawImage(this._adj2dCanvas, w * (1 - z) * 0.5, h * (1 - z) * 0.5, w * z, h * z);
            ctx.restore();
          }
        }
        if ((Number(fx.vignette) || 0) * adjScale > 0.01) {
          const vg = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, Math.hypot(w, h) * 0.55);
          vg.addColorStop(0, 'rgba(0,0,0,0)');
          vg.addColorStop(1, `rgba(0,0,0,${Math.min(0.88, (Number(fx.vignette) || 0) * adjScale * 0.85).toFixed(3)})`);
          ctx.fillStyle = vg;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
        continue;
      }

      const layerMb = layer.motionBlur || {};
      const kfMb = (layer.keyframes?.motionBlur?.length || 0) > 0
        ? KeyframeEngine.getValueAtFrame(layer, 'motionBlur', frame, 0)
        : 0;
      const mbEnabled = Boolean(layerMb.enabled) || kfMb > 0.5 || Boolean(project.settings?.motionBlur);
      const mbStrength = kfMb > 0.5
        ? Math.max(0.1, Math.min(1.5, kfMb / 100))
        : Math.max(0.1, Math.min(1.5, Number(layerMb.strength) || 0.7));
      const allowLayerMb2d = !(allowPending && this.isPlaybackActive && this.previewQuality === 'low');
      const layerMbActive = allowLayerMb2d && mbEnabled &&
        this.hasLayerMotionVelocity(layer, frame, project.width, project.height, allowPending);
      const mbWeights = (allowPending && this.isPlaybackActive && this.previewQuality === 'good')
        ? [0.66, 0.38, 0.22]
        : [0.66, 0.44, 0.32, 0.24, 0.18];
      const layerSamples = layerMbActive ? mbWeights.length : 1;

      for (let ls = layerSamples - 1; ls >= 0; ls--) {
        ctx.save();
        try {
        const effFrame = layerSamples > 1
          ? Math.max(layer.startFrame, Math.min(layer.endFrame, frame - (ls / (layerSamples - 1)) * 0.9 * mbStrength))
          : frame;
        const layerParentTf = layerSamples > 1 && layer.parentId && getLayersById2d().get(layer.parentId)
          ? this.resolveEffectiveTransform(getLayersById2d().get(layer.parentId), effFrame, allowPending)
          : parentTf;

        if (layer.type === 'environment') {
          const ep = layer.envProps || {};
          const sprite = this.getEnvironmentSpriteCanvas(ep);
          if (!sprite) continue;
          const tf = this.resolveEffectiveTransform(layer, effFrame, allowPending);
          const trState = this.computeTransitionState(layer, effFrame, project.width, project.height, project);
          const lsAlpha = layerSamples > 1 ? mbWeights[ls] : 1.0;
          let baseAlpha = lsAlpha * Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
          if (layerParentTf) baseAlpha *= Math.max(0, Math.min(1, layerParentTf.opacity));
          if (!Number.isFinite(baseAlpha) || baseAlpha <= 0.002) continue;

          const mats = this.computeCameraMatrices(project, effFrame, isFlat2DPreview, allowPending);
          const particleList = this._buildEnvParticleMvps(
            layer,
            effFrame,
            project.fps || 30,
            project,
            mats.viewMat,
            mats.projMat,
            isFlat2DPreview,
            layerParentTf,
            tf,
            trState,
            { camPose: cam }
          );
          if (particleList.length === 0) continue;

          const envBlendMap = { add: 'lighter', screen: 'screen', multiply: 'multiply' };
          ctx.globalCompositeOperation = ep.additive ? 'lighter' : (envBlendMap[layer.blendMode] || 'source-over');
          for (let pi = 0; pi < particleList.length; pi++) {
            const pt = particleList[pi];
            const pa = pt.alpha * baseAlpha;
            if (pa <= 0.005) continue;
            const pSprite = pt.colorHex ? (this.getEnvironmentSpriteCanvas(ep, pt.colorHex) || sprite) : sprite;
            const c = this.projectMatPoint(pt.mvp, 0, 0, 0, project.width, project.height);
            const rEdge = this.projectMatPoint(pt.mvp, 0.5, 0, 0, project.width, project.height);
            const bEdge = this.projectMatPoint(pt.mvp, 0, 0.5, 0, project.width, project.height);
            if (!c || !rEdge || !bEdge) continue;
            const halfW = Math.hypot(rEdge.x - c.x, rEdge.y - c.y);
            const halfH = Math.hypot(bEdge.x - c.x, bEdge.y - c.y);
            if (halfW < 0.4 || halfH < 0.4 || halfW > project.width * 2) continue;
            ctx.save();
            ctx.globalAlpha = pa;
            ctx.translate(c.x, c.y);
            const ang = Math.atan2(rEdge.y - c.y, rEdge.x - c.x);
            if (Math.abs(ang) > 0.005) ctx.rotate(ang);
            if (pt.uvRect) {
              const sx = pt.uvRect[0] * pSprite.width;
              const sy = pt.uvRect[1] * pSprite.height;
              const sw = pt.uvRect[2] * pSprite.width;
              const sh = pt.uvRect[3] * pSprite.height;
              ctx.drawImage(pSprite, sx, sy, sw, sh, -halfW, -halfH, halfW * 2, halfH * 2);
            } else {
              ctx.drawImage(pSprite, -halfW, -halfH, halfW * 2, halfH * 2);
            }
            ctx.restore();
          }
          continue;
        }

        const drawable = this.resolveProcessedDrawable(layer, effFrame, project.fps || 30, mediaMap, !allowPending);
        if (!drawable || !drawable.el) continue;
        const tf = this.resolveEffectiveTransform(layer, effFrame, allowPending);
        const trState = this.computeTransitionState(layer, effFrame, project.width, project.height, project);
        const lsAlpha = layerSamples > 1 ? mbWeights[ls] : 1.0;
        let alpha = lsAlpha * Math.max(0, Math.min(1, tf.opacity)) * trState.alphaMul;
        if (layerParentTf) alpha *= Math.max(0, Math.min(1, layerParentTf.opacity));
        if (!Number.isFinite(alpha) || alpha <= 0.002) continue;

        const blendMap = { add: 'lighter', screen: 'screen', multiply: 'multiply' };
        ctx.globalCompositeOperation = blendMap[layer.blendMode] || 'source-over';
        ctx.globalAlpha = alpha;

        const fx = layer.fx || {};
        const crop = layer.crop;
        const hasCrop2d = Boolean(crop && ((crop.left || 0) > 0 || (crop.right || 0) > 0 || (crop.top || 0) > 0 || (crop.bottom || 0) > 0));
        const stab = { ...getStabilizerAtFrame(layer, effFrame, project.fps || 30) };
        stab.shearX = (stab.shearX || 0) + motionShear(layer, effFrame);
        const hasStab2d = stab.cropScale > 1.0005 || Math.abs(stab.dx) > 0.05 || Math.abs(stab.dy) > 0.05 || Math.abs(stab.rot) > 0.0001 || Math.abs(stab.shearX || 0) > 0.0001;
        const chroma2dOn = fx.removeBgMode !== 'auto' && fx.removeBgMode !== 'none' &&
          (fx.removeBgMode === 'chroma' || Boolean(fx.chromaEnabled));
        const hasTint2d = !(chroma2dOn && (layer.type === 'video' || layer.type === 'image')) &&
          layer.type !== 'text' && layer.type !== 'shape' && (layer.keyframes?.color?.length || 0) > 0;

        const has3DPersp = !isFlat2DPreview && (
          Math.abs(tf.rotX || 0) > 0.05 ||
          Math.abs(tf.rotY || 0) > 0.05 ||
          Math.abs(tf.z || 0) > 0.5 ||
          Math.abs(layerParentTf?.rotX || 0) > 0.05 ||
          Math.abs(layerParentTf?.rotY || 0) > 0.05 ||
          Math.abs(layerParentTf?.z || 0) > 0.5 ||
          (cam.enabled && (
            Math.abs(cam.rotX || 0) > 0.05 ||
            Math.abs(cam.rotY || 0) > 0.05 ||
            Boolean(allowPending && this.viewport3D?.enabled)
          ))
        );

        const prepare2DSourceElement = () => {
          let baseEl = drawable.el;
          if (chroma2dOn && (layer.type === 'video' || layer.type === 'image')) {
            const cScale = Math.min(1, 256 / Math.max(1, drawable.w, drawable.h));
            const cw = Math.max(8, Math.round(drawable.w * cScale));
            const ch = Math.max(8, Math.round(drawable.h * cScale));
            if (!this._chroma2dCanvas) this._chroma2dCanvas = document.createElement('canvas');
            if (this._chroma2dCanvas.width !== cw || this._chroma2dCanvas.height !== ch) {
              this._chroma2dCanvas.width = cw;
              this._chroma2dCanvas.height = ch;
            }
            const cctx = this._chroma2dCanvas.getContext('2d', { willReadFrequently: true });
            cctx.clearRect(0, 0, cw, ch);
            cctx.drawImage(drawable.el, 0, 0, cw, ch);
            const idata = cctx.getImageData(0, 0, cw, ch);
            applyChromaKeyToRgba(
              idata.data,
              cw,
              ch,
              hexToRgb255(fx.chromaColor || '#00FF00'),
              fx.chromaSimilarity ?? 0.35,
              fx.chromaSmoothness ?? 0.12,
              fx.chromaSpill ?? 0.5,
              fx.chromaIntensity ?? 1.0
            );
            cctx.putImageData(idata, 0, 0);
            baseEl = this._chroma2dCanvas;
          } else if (hasTint2d) {
            const tintHex = KeyframeEngine.getColorAtFrame(layer, effFrame, layer.fx?.tintColor || '#FFFFFF');
            const tw = Math.max(2, Math.min(1024, Math.round(drawable.w)));
            const th = Math.max(2, Math.min(1024, Math.round(drawable.h)));
            if (!this._tint2dCanvas) this._tint2dCanvas = document.createElement('canvas');
            if (this._tint2dCanvas.width !== tw || this._tint2dCanvas.height !== th) {
              this._tint2dCanvas.width = tw;
              this._tint2dCanvas.height = th;
            }
            const tctx = this._tint2dCanvas.getContext('2d');
            tctx.clearRect(0, 0, tw, th);
            tctx.globalCompositeOperation = 'source-over';
            tctx.globalAlpha = 1;
            tctx.drawImage(drawable.el, 0, 0, tw, th);
            tctx.globalCompositeOperation = 'source-atop';
            tctx.globalAlpha = 0.42;
            tctx.fillStyle = tintHex;
            tctx.fillRect(0, 0, tw, th);
            tctx.globalCompositeOperation = 'source-over';
            tctx.globalAlpha = 1;
            baseEl = this._tint2dCanvas;
          }

          if (trState.wipeType <= 0 && !hasCrop2d && !hasStab2d) {
            return {
              el: baseEl,
              srcW: baseEl.naturalWidth || baseEl.videoWidth || baseEl.width || drawable.w,
              srcH: baseEl.naturalHeight || baseEl.videoHeight || baseEl.height || drawable.h
            };
          }

          const prepMax = 960;
          const prepScale = Math.min(1, prepMax / Math.max(1, drawable.w, drawable.h));
          const pw = Math.max(2, Math.round(drawable.w * prepScale));
          const ph = Math.max(2, Math.round(drawable.h * prepScale));
          if (!this._quad2dPrepCanvas) this._quad2dPrepCanvas = document.createElement('canvas');
          if (this._quad2dPrepCanvas.width !== pw || this._quad2dPrepCanvas.height !== ph) {
            this._quad2dPrepCanvas.width = pw;
            this._quad2dPrepCanvas.height = ph;
          }
          const pctx = this._quad2dPrepCanvas.getContext('2d');
          pctx.clearRect(0, 0, pw, ph);
          pctx.save();
          pctx.translate(pw / 2, ph / 2);
          pctx.scale(pw / Math.max(1, drawable.w), ph / Math.max(1, drawable.h));
          if (trState.wipeType > 0) {
            const p = Math.max(0, Math.min(1, trState.wipeProgress));
            pctx.beginPath();
            if (trState.wipeType === 1) pctx.rect(-drawable.w / 2, -drawable.h / 2, drawable.w * p, drawable.h);
            else if (trState.wipeType === 2) pctx.rect(drawable.w * (0.5 - p), -drawable.h / 2, drawable.w * p, drawable.h);
            else if (trState.wipeType === 3) pctx.rect(-drawable.w / 2, drawable.h * (0.5 - p), drawable.w, drawable.h * p);
            else if (trState.wipeType === 4) pctx.rect(-drawable.w / 2, -drawable.h / 2, drawable.w, drawable.h * p);
            else pctx.arc(0, 0, Math.hypot(drawable.w, drawable.h) * 0.52 * p, 0, Math.PI * 2);
            pctx.clip();
          }
          if (hasCrop2d) {
            const cL = Math.max(0, Math.min(0.49, Number(crop.left) || 0));
            const cR = Math.max(0, Math.min(0.49, Number(crop.right) || 0));
            const cT = Math.max(0, Math.min(0.49, Number(crop.top) || 0));
            const cB = Math.max(0, Math.min(0.49, Number(crop.bottom) || 0));
            const cw = Math.max(0, (1 - cL - cR) * drawable.w);
            const ch = Math.max(0, (1 - cT - cB) * drawable.h);
            pctx.beginPath();
            pctx.rect(-drawable.w / 2 + cL * drawable.w, -drawable.h / 2 + cT * drawable.h, cw, ch);
            pctx.clip();
          }
          if (hasStab2d) {
            pctx.beginPath();
            pctx.rect(-drawable.w / 2, -drawable.h / 2, drawable.w, drawable.h);
            pctx.clip();
            pctx.scale(stab.cropScale, stab.cropScale);
            if (Math.abs(stab.shearX || 0) > 0.0001) {
              pctx.transform(1, 0, stab.shearX * (drawable.w / Math.max(1, drawable.h)), 1, 0, 0);
            }
            pctx.rotate(stab.rot);
            pctx.translate(stab.dx, stab.dy);
          }
          pctx.drawImage(baseEl, -drawable.w / 2, -drawable.h / 2, drawable.w, drawable.h);
          pctx.restore();
          return { el: this._quad2dPrepCanvas, srcW: pw, srcH: ph };
        };

        if (has3DPersp) {
          const mats = this.computeCameraMatrices(project, effFrame, false, allowPending);
          let model3d = Mat4.identity();
          if (layerParentTf) {
            model3d = Mat4.translate(model3d, layerParentTf.x, -layerParentTf.y, layerParentTf.z || 0);
            model3d = Mat4.rotateZ(model3d, (-layerParentTf.rotation * Math.PI) / 180);
            model3d = Mat4.rotateX(model3d, ((layerParentTf.rotX || 0) * Math.PI) / 180);
            model3d = Mat4.rotateY(model3d, ((layerParentTf.rotY || 0) * Math.PI) / 180);
            const childHasRot = Math.abs(tf.rotation + (trState.rotDelta || 0)) > 0.05 ||
              Math.abs(tf.rotX || 0) > 0.05 ||
              Math.abs(tf.rotY || 0) > 0.05;
            const pIso = (layerParentTf.scaleX + layerParentTf.scaleY) * 0.5;
            const effPSX = (childHasRot && Math.abs(layerParentTf.scaleX - layerParentTf.scaleY) > 0.01) ? pIso : layerParentTf.scaleX;
            const effPSY = (childHasRot && Math.abs(layerParentTf.scaleX - layerParentTf.scaleY) > 0.01) ? pIso : layerParentTf.scaleY;
            model3d = Mat4.scale(model3d, effPSX, effPSY, layerParentTf.scaleZ ?? 1);
          }
          const flipSX = layer.flipX ? -1 : 1;
          const flipSY = layer.flipY ? -1 : 1;
          model3d = Mat4.translate(model3d, tf.x + trState.dx, -(tf.y + trState.dy), tf.z || 0);
          model3d = Mat4.rotateZ(model3d, (-(tf.rotation + (trState.rotDelta || 0)) * Math.PI) / 180);
          model3d = Mat4.rotateX(model3d, ((tf.rotX || 0) * Math.PI) / 180);
          model3d = Mat4.rotateY(model3d, ((tf.rotY || 0) * Math.PI) / 180);
          model3d = Mat4.scale(model3d, tf.scaleX * trState.scaleMul * flipSX, tf.scaleY * trState.scaleMul * flipSY, tf.scaleZ ?? 1);
          model3d = Mat4.translate(model3d, -tf.anchorX, tf.anchorY, 0);
          model3d = Mat4.scale(model3d, drawable.w, drawable.h, 1);

          const mvp3d = Mat4.multiply(mats.pvMat, model3d);
          const prepped = prepare2DSourceElement();
          const sw = Math.max(1, prepped.srcW);
          const sh = Math.max(1, prepped.srcH);
          const gridN = 8;
          const pts = new Array((gridN + 1) * (gridN + 1));
          const maxCoord = Math.max(project.width, project.height) * 8;
          for (let gy = 0; gy <= gridN; gy++) {
            const ly = 0.5 - gy / gridN;
            for (let gx = 0; gx <= gridN; gx++) {
              const lx = gx / gridN - 0.5;
              const p = this.projectMatPoint(mvp3d, lx, ly, 0, project.width, project.height);
              pts[gy * (gridN + 1) + gx] = (p && Math.abs(p.x) < maxCoord && Math.abs(p.y) < maxCoord) ? p : null;
            }
          }

          const drawProjectiveTri = (p0, p1, p2, u0, v0, u1, v1, u2, v2) => {
            if (!p0 || !p1 || !p2) return;
            const sDen = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
            if (Math.abs(sDen) < 1e-6) return;
            const dArea = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y);
            if (Math.abs(dArea) < 0.05) return;
            const inv = 1 / sDen;
            const a = ((p1.x - p0.x) * (v2 - v0) - (p2.x - p0.x) * (v1 - v0)) * inv;
            const b = ((p1.y - p0.y) * (v2 - v0) - (p2.y - p0.y) * (v1 - v0)) * inv;
            const c = ((u1 - u0) * (p2.x - p0.x) - (u2 - u0) * (p1.x - p0.x)) * inv;
            const d = ((u1 - u0) * (p2.y - p0.y) - (u2 - u0) * (p1.y - p0.y)) * inv;
            const e = p0.x - a * u0 - c * v0;
            const f = p0.y - b * u0 - d * v0;
            const cxTri = (p0.x + p1.x + p2.x) / 3;
            const cyTri = (p0.y + p1.y + p2.y) / 3;
            const expandPt = (pt) => {
              const dx = pt.x - cxTri;
              const dy = pt.y - cyTri;
              const len = Math.hypot(dx, dy) || 1;
              return [pt.x + (dx / len) * 0.65, pt.y + (dy / len) * 0.65];
            };
            const q0 = expandPt(p0);
            const q1 = expandPt(p1);
            const q2 = expandPt(p2);
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(q0[0], q0[1]);
            ctx.lineTo(q1[0], q1[1]);
            ctx.lineTo(q2[0], q2[1]);
            ctx.closePath();
            ctx.clip();
            ctx.transform(a, b, c, d, e, f);
            ctx.drawImage(prepped.el, 0, 0, sw, sh);
            ctx.restore();
          };

          for (let gy = 0; gy < gridN; gy++) {
            const v0 = (gy / gridN) * sh;
            const v1 = ((gy + 1) / gridN) * sh;
            for (let gx = 0; gx < gridN; gx++) {
              const u0 = (gx / gridN) * sw;
              const u1 = ((gx + 1) / gridN) * sw;
              const i00 = gy * (gridN + 1) + gx;
              const i10 = i00 + 1;
              const i01 = i00 + (gridN + 1);
              const i11 = i01 + 1;
              drawProjectiveTri(pts[i00], pts[i10], pts[i11], u0, v0, u1, v0, u1, v1);
              drawProjectiveTri(pts[i00], pts[i11], pts[i01], u0, v0, u1, v1, u0, v1);
            }
          }
        } else {
          ctx.translate(project.width / 2, project.height / 2);
          if (cam.enabled) {
            const zDenom = 1 + (cam.z || 0) / 1100;
            const camZScale = zDenom > 1e-4 ? (1 / zDenom) : 1e4;
            const camZoomSafe = Math.max(MIN_UNBOUNDED_ZOOM, Number(cam.zoom) > 0 ? Number(cam.zoom) : 1);
            ctx.scale(camZoomSafe * camZScale, camZoomSafe * camZScale);
            ctx.rotate(((cam.rotZ || 0) * Math.PI) / 180);
            ctx.translate(-(cam.x || 0), -(cam.y || 0));
          }
          if (layerParentTf) {
            ctx.translate(layerParentTf.x, layerParentTf.y);
            ctx.rotate((layerParentTf.rotation * Math.PI) / 180);
            ctx.scale(layerParentTf.scaleX, layerParentTf.scaleY);
          }
          const scaleZMul = !isFlat2DPreview ? Math.max(0.15, 1 + ((tf.scaleZ ?? 1) - 1) * 0.22) : 1;
          ctx.translate(tf.x + trState.dx, tf.y + trState.dy);
          ctx.rotate(((tf.rotation + (trState.rotDelta || 0)) * Math.PI) / 180);
          ctx.scale(
            tf.scaleX * trState.scaleMul * scaleZMul * (layer.flipX ? -1 : 1),
            tf.scaleY * trState.scaleMul * scaleZMul * (layer.flipY ? -1 : 1)
          );
          ctx.translate(-tf.anchorX, -tf.anchorY);
          const prepped = prepare2DSourceElement();
          ctx.drawImage(prepped.el, -drawable.w / 2, -drawable.h / 2, drawable.w, drawable.h);
        }
        } catch (layer2dErr) {
          console.warn('Canvas 2D layer skipped:', layer?.id, layer2dErr);
        } finally {
          ctx.restore();
        }
      }
    }
    if (threeData2d.renderItems.length > 0 || threeData2d.particleBatches.length > 0) {
      const fg2d = SharedThreeWorld.renderWorldForeground(
        project,
        frame,
        worldMats2d,
        threeData2d.renderItems,
        threeData2d.lightsData,
        threeData2d.particleBatches,
        w,
        h,
        threeSynced2d
      );
      if (fg2d) {
        ctx.drawImage(fg2d, 0, 0, project.width, project.height);
      }
    }
    // Render active In/Out/Loop animation particles in Canvas 2D fallback
    if (project?.layers?.length) {
      const fps2d = Math.max(1, project.fps || 30);
      const mats2d = this.computeCameraMatrices(project, frame, isFlat2DPreview, allowPending);
      const byId2d = getLayersById2d();
      for (let i = project.layers.length - 1; i >= 0; i--) {
        const pLayer = project.layers[i];
        if (!pLayer || !pLayer.visible || pLayer.type === 'audio' || pLayer.type === 'group' || pLayer.type === 'camera' || pLayer.type === 'light3d') continue;
        if (frame < pLayer.startFrame || frame > pLayer.endFrame) continue;
        if (!KeyframeEngine.hasParticleAnimation(pLayer)) continue;
        let pParentTf = null;
        if (pLayer.parentId) {
          const par = byId2d.get(pLayer.parentId);
          if (par && (!par.visible || frame < par.startFrame || frame > par.endFrame)) continue;
          if (par) pParentTf = this.resolveEffectiveTransform(par, frame, allowPending);
        }
        const batch = this._buildAnimParticleBatch(pLayer, frame, fps2d, project, mats2d.viewMat, mats2d.projMat, isFlat2DPreview, mediaMap, allowPending, pParentTf);
        if (!batch || batch.particles.length === 0) continue;
        ctx.save();
        ctx.globalCompositeOperation = batch.additive ? 'lighter' : 'source-over';
        for (let pi = 0; pi < batch.particles.length; pi++) {
          const pt = batch.particles[pi];
          const c = this.projectMatPoint(pt.mvp, 0, 0, 0, project.width, project.height);
          const rEdge = this.projectMatPoint(pt.mvp, 0.5, 0, 0, project.width, project.height);
          const bEdge = this.projectMatPoint(pt.mvp, 0, 0.5, 0, project.width, project.height);
          if (!c || !rEdge || !bEdge) continue;
          const halfW = Math.hypot(rEdge.x - c.x, rEdge.y - c.y);
          const halfH = Math.hypot(bEdge.x - c.x, bEdge.y - c.y);
          if (halfW < 0.4 || halfH < 0.4 || halfW > project.width * 2) continue;
          const spr = pt.colorHex ? (this.getEnvironmentSpriteCanvas({ shape: batch.shape === 'confetti' ? 'square' : 'glow', color: pt.colorHex, color2: pt.colorHex, glow: 0.7 }, pt.colorHex) || batch.sprite) : batch.sprite;
          ctx.save();
          ctx.globalAlpha = pt.alpha;
          ctx.translate(c.x, c.y);
          const ang = Math.atan2(rEdge.y - c.y, rEdge.x - c.x);
          if (Math.abs(ang) > 0.005) ctx.rotate(ang);
          ctx.drawImage(spr, -halfW, -halfH, halfW * 2, halfH * 2);
          ctx.restore();
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  computeCameraMatrices(project, frame, flat2D = false, allowPending = true) {
    const cam = this.resolveEffectiveCamera(project, frame, flat2D, allowPending);
    const isSceneView = !flat2D && cam.enabled && allowPending && Boolean(this.viewport3D?.enabled) && this.viewport3D?.viewMode === 'scene';
    return SharedThreeWorld.computeCameraMatrices(project, cam, flat2D, isSceneView);
  }

  projectMatPoint(mvp, x, y, z, ow, oh) {
    const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
    const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
    const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
    if (!Number.isFinite(cw) || cw <= 1e-3) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return null;
    return {
      x: (ndcX * 0.5 + 0.5) * ow,
      y: (0.5 - ndcY * 0.5) * oh,
      w: cw
    };
  }

  projectClippedSegment(mvp, ax, ay, az, bx, by, bz, ow, oh, epsW = 12) {
    const x0c = mvp[0] * ax + mvp[4] * ay + mvp[8] * az + mvp[12];
    const y0c = mvp[1] * ax + mvp[5] * ay + mvp[9] * az + mvp[13];
    const w0c = mvp[3] * ax + mvp[7] * ay + mvp[11] * az + mvp[15];
    const x1c = mvp[0] * bx + mvp[4] * by + mvp[8] * bz + mvp[12];
    const y1c = mvp[1] * bx + mvp[5] * by + mvp[9] * bz + mvp[13];
    const w1c = mvp[3] * bx + mvp[7] * by + mvp[11] * bz + mvp[15];
    if (!Number.isFinite(w0c) || !Number.isFinite(w1c)) return null;

    let t0 = 0;
    let t1 = 1;
    const dx = x1c - x0c;
    const dy = y1c - y0c;
    const dw = w1c - w0c;
    const clipPlane = (num0, denom) => {
      if (Math.abs(denom) < 1e-9) return num0 >= 0;
      const tHit = -num0 / denom;
      if (denom > 0) {
        if (tHit > t1) return false;
        if (tHit > t0) t0 = tHit;
      } else {
        if (tHit < t0) return false;
        if (tHit < t1) t1 = tHit;
      }
      return t0 <= t1;
    };

    const margin = 1.06;
    if (!clipPlane(w0c - epsW, dw)) return null;
    if (!clipPlane(margin * w0c + x0c, margin * dw + dx)) return null;
    if (!clipPlane(margin * w0c - x0c, margin * dw - dx)) return null;
    if (!clipPlane(margin * w0c + y0c, margin * dw + dy)) return null;
    if (!clipPlane(margin * w0c - y0c, margin * dw - dy)) return null;

    const cx0 = x0c + dx * t0;
    const cy0 = y0c + dy * t0;
    const cw0 = w0c + dw * t0;
    const cx1 = x0c + dx * t1;
    const cy1 = y0c + dy * t1;
    const cw1 = w0c + dw * t1;
    if (cw0 <= 1e-4 || cw1 <= 1e-4) return null;
    const sx0 = ((cx0 / cw0) * 0.5 + 0.5) * ow;
    const sy0 = (0.5 - (cy0 / cw0) * 0.5) * oh;
    const sx1 = ((cx1 / cw1) * 0.5 + 0.5) * ow;
    const sy1 = (0.5 - (cy1 / cw1) * 0.5) * oh;
    if (!Number.isFinite(sx0) || !Number.isFinite(sy0) || !Number.isFinite(sx1) || !Number.isFinite(sy1)) return null;
    return { x0: sx0, y0: sy0, x1: sx1, y1: sy1 };
  }

  _projectClippedPolygon(mvp, localVerts, ow, oh, epsW = 0.5) {
    if (!Array.isArray(localVerts) || localVerts.length < 3) return null;
    const clipVerts = [];
    for (let i = 0; i < localVerts.length; i++) {
      const v = localVerts[i];
      const x = v[0], y = v[1], z = v[2];
      const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
      const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
      const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
      if (!Number.isFinite(cw)) return null;
      clipVerts.push({ cx, cy, cw });
    }
    const out = [];
    for (let i = 0; i < clipVerts.length; i++) {
      const curr = clipVerts[i];
      const prev = clipVerts[(i + clipVerts.length - 1) % clipVerts.length];
      const currIn = curr.cw >= epsW;
      const prevIn = prev.cw >= epsW;
      if (currIn !== prevIn) {
        const t = (epsW - prev.cw) / (curr.cw - prev.cw || 1e-6);
        out.push({
          cx: prev.cx + (curr.cx - prev.cx) * t,
          cy: prev.cy + (curr.cy - prev.cy) * t,
          cw: epsW
        });
      }
      if (currIn) out.push(curr);
    }
    if (out.length < 3) return null;
    const pts = [];
    for (let i = 0; i < out.length; i++) {
      const p = out[i];
      const x = ((p.cx / p.cw) * 0.5 + 0.5) * ow;
      const y = (0.5 - (p.cy / p.cw) * 0.5) * oh;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      pts.push({ x, y, w: p.cw });
    }
    return pts;
  }

  drawBlender3DFloorAndTriad(octx, project, mats, ow, oh, frame = 0) {
    const { pvMat, viewMat, cam, camDist } = mats;
    const approxDist = Math.max(16, mats.eyeDist || (camDist / Math.max(MIN_UNBOUNDED_ZOOM, cam.zoom || 1)));
    // Smooth two-octave grid blending so grid spacing scales strictly with eye distance and stays world-anchored
    const logStep = Math.log2(Math.max(16, approxDist * 0.30));
    const loPow = Math.floor(logStep);
    const frac = Math.max(0, Math.min(1, logStep - loPow));
    const stepFine = Math.pow(2, loPow);
    const stepCoarse = stepFine * 2;
    const fineFade = 1 - Math.max(0, Math.min(1, (frac - 0.25) / 0.7));
    const halfCells = 12;
    const halfSpan = stepCoarse * halfCells;
    const floorY = -project.height * 0.45; // Fixed world Y floor plane
    const centerX = Math.round((cam.x || 0) / stepCoarse) * stepCoarse;
    const centerZ = Math.round((cam.z || 0) / stepCoarse) * stepCoarse;
    const minX = centerX - halfSpan;
    const maxX = centerX + halfSpan;
    const minZ = centerZ - halfSpan;
    const maxZ = centerZ + halfSpan;
    const isSceneView = this.viewport3D?.viewMode === 'scene';
    const axisLock = this.viewport3D?.axisLock || 'free';
    const segEpsW = Math.max(12, (mats.nearPlane || 16) * 0.85);
    const rcPose = isSceneView ? this.resolveRenderCameraPose(project, frame, true) : null;
    const activeLightsOverlay = isSceneView
      ? (project?.layers || [])
          .filter((l) => l && l.visible && l.type === 'light3d' && frame >= l.startFrame && frame <= l.endFrame)
          .map((l) => {
            const tf = this.resolveEffectiveTransform(l, frame, true);
            const lp = KeyframeEngine.resolveLightAtFrame(l, frame);
            return { ...lp, x: tf.x || 0, y: tf.y || 0, z: tf.z || 0 };
          })
      : null;
    const overlayOccluders = [];
    const projLayers = project?.layers || [];
    for (let li = 0; li < projLayers.length; li++) {
      const l = projLayers[li];
      if (!l || !l.visible || frame < l.startFrame || frame > l.endFrame) continue;
      if (l.type !== 'video' && l.type !== 'image' && l.type !== 'shape') continue;
      if (l.type === 'shape' && l.shapeProps?.shapeType && l.shapeProps.shapeType !== 'rectangle') continue;
      const tf = this.resolveEffectiveTransform(l, frame, true);
      if (!tf || (tf.opacity ?? 1) < 0.85) continue;
      if (l.fx?.chromaKey || (l.mask?.type && l.mask.type !== 'none') || (l.blendMode && l.blendMode !== 'normal')) continue;
      const lw = Math.max(1, Number(l.width) || Number(project?.width) || 0);
      const lh = Math.max(1, Number(l.height) || Number(project?.height) || 0);
      if (lw <= 1 || lh <= 1) continue;
      const parentLayer = l.parentId ? projLayers.find((p) => p && p.id === l.parentId) : null;
      const parentTf = parentLayer ? this.resolveEffectiveTransform(parentLayer, frame, true) : null;
      overlayOccluders.push({
        tf,
        parentTf,
        w: lw,
        h: lh,
        flipX: Boolean(l.flipX),
        flipY: Boolean(l.flipY),
        trState: null
      });
    }
    const threeRendered = SharedThreeWorld.renderSceneWorldToOverlay(
      octx,
      project,
      mats,
      rcPose,
      ow,
      oh,
      isSceneView,
      activeLightsOverlay,
      overlayOccluders
    );

    octx.save();
    octx.lineCap = 'round';
    octx.lineJoin = 'round';

    const drawGridLine = (ax, az, bx, bz, strokeStyle, lineWidth) => {
      const seg = this.projectClippedSegment(pvMat, ax, floorY, az, bx, floorY, bz, ow, oh, segEpsW);
      if (!seg) return;
      octx.strokeStyle = strokeStyle;
      octx.lineWidth = lineWidth;
      octx.beginPath();
      octx.moveTo(seg.x0, seg.y0);
      octx.lineTo(seg.x1, seg.y1);
      octx.stroke();
    };

    if (!threeRendered) {
      // Minor fine grid octave (fades smoothly)
      if (fineFade > 0.04) {
        const fineCells = halfCells * 2;
        for (let i = -fineCells; i <= fineCells; i++) {
          if (i % 2 === 0) continue; // Coarse pass handles even lines
          const gx = centerX + i * stepFine;
          const gz = centerZ + i * stepFine;
          const edgeFade = Math.max(0.14, 1 - (Math.abs(i) / (fineCells + 1)) * 0.74);
          const alpha = (0.14 * fineFade * edgeFade).toFixed(3);
          if (Math.abs(gx) >= 0.5) drawGridLine(gx, minZ, gx, maxZ, `rgba(148, 163, 184, ${alpha})`, 1);
          if (Math.abs(gz) >= 0.5) drawGridLine(minX, gz, maxX, gz, `rgba(148, 163, 184, ${alpha})`, 1);
        }
      }

      // Major coarse grid octave across floor
      for (let i = -halfCells; i <= halfCells; i++) {
        const gx = centerX + i * stepCoarse;
        const gz = centerZ + i * stepCoarse;
        const edgeFade = Math.max(0.20, 1 - (Math.abs(i) / (halfCells + 1)) * 0.65);
        const alpha = (0.22 * edgeFade).toFixed(3);
        if (Math.abs(gx) >= 0.5) drawGridLine(gx, minZ, gx, maxZ, `rgba(148, 163, 184, ${alpha})`, 1);
        if (Math.abs(gz) >= 0.5) drawGridLine(minX, gz, maxX, gz, `rgba(148, 163, 184, ${alpha})`, 1);
      }

      // Fixed world-anchored Red X (z=0) & Blue Z (x=0) floor axes
      const axMinX = Math.min(minX, -halfSpan);
      const axMaxX = Math.max(maxX, halfSpan);
      const axMinZ = Math.min(minZ, -halfSpan);
      const axMaxZ = Math.max(maxZ, halfSpan);
      drawGridLine(axMinX, 0, axMaxX, 0, 'rgba(255, 82, 82, 0.88)', 1.75);
      drawGridLine(0, axMinZ, 0, axMaxZ, 'rgba(79, 139, 255, 0.88)', 1.75);
    }

    const pFloorAnchor = this.projectMatPoint(pvMat, 0, floorY, 0, ow, oh);
    if (pFloorAnchor && pFloorAnchor.w >= segEpsW) {
      octx.save();
      octx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      octx.lineWidth = 1.1;
      octx.beginPath();
      octx.arc(pFloorAnchor.x, pFloorAnchor.y, 3.2, 0, Math.PI * 2);
      octx.stroke();
      octx.restore();
    }

    // World Center Origin (0, 0, 0): crisp Origin dot is always interactive; dashed drop-stem & label appear only when clicked
    const pOrigin = this.projectMatPoint(pvMat, 0, 0, 0, ow, oh);
    this.lastOriginHit = pOrigin ? { x: pOrigin.x, y: pOrigin.y, r: 22 } : null;
    if (pOrigin) {
      octx.save();
      octx.strokeStyle = '#69F0AE';
      octx.fillStyle = '#0B1220';
      octx.lineWidth = 1.6;
      octx.beginPath();
      octx.arc(pOrigin.x, pOrigin.y, isSceneView ? 5.5 : 4, 0, Math.PI * 2);
      octx.fill();
      octx.stroke();
      octx.fillStyle = '#69F0AE';
      octx.beginPath();
      octx.arc(pOrigin.x, pOrigin.y, 1.8, 0, Math.PI * 2);
      octx.fill();
      octx.restore();
    }
    if (this._originBadgeVisible && !this.isPlaybackActive) {
      const originDrop = this.projectClippedSegment(pvMat, 0, 0, 0, 0, floorY, 0, ow, oh, segEpsW);
      if (originDrop) {
        octx.save();
        octx.setLineDash([4, 3]);
        octx.strokeStyle = isSceneView ? 'rgba(105, 240, 174, 0.65)' : 'rgba(105, 240, 174, 0.4)';
        octx.lineWidth = 1.25;
        octx.beginPath();
        octx.moveTo(originDrop.x0, originDrop.y0);
        octx.lineTo(originDrop.x1, originDrop.y1);
        octx.stroke();
        octx.restore();
      }
      if (pOrigin) {
        octx.save();
        octx.font = 'bold 9px system-ui, sans-serif';
        octx.textAlign = 'left';
        octx.textBaseline = 'middle';
        const oTxt = 'Origin (0,0,0)';
        const otw = octx.measureText(oTxt).width + 8;
        const ox = Math.max(6, Math.min(ow - otw - 6, pOrigin.x + 8));
        const oy = Math.max(10, Math.min(oh - 10, pOrigin.y - 10));
        octx.fillStyle = 'rgba(10, 15, 25, 0.82)';
        octx.fillRect(ox - 3, oy - 7, otw, 14);
        octx.fillStyle = '#69F0AE';
        octx.fillText(oTxt, ox + 1, oy);
        octx.restore();
      }
    }

    // In Blender Scene Orbit mode, Three.js draws hardware Z-buffered Render Cam when WebGL is active,
    // or fallback 2D backface-culled Render Cam geometry when headless/fallback. Still track hit bounds!
    if (isSceneView) {
      const rc = rcPose || this.resolveRenderCameraPose(project, frame, true);
      const invZoom = 1 / Math.max(MIN_UNBOUNDED_ZOOM, rc.zoom || 1);
      const rcWorld = SharedThreeWorld.buildRenderCamWorldMatrix(rc);

      const mvpFrustum = Mat4.multiply(pvMat, rcWorld);
      const rcEyeMat = Mat4.multiply(viewMat, rcWorld);
      const xformEye = (v) => [
        rcEyeMat[0] * v[0] + rcEyeMat[4] * v[1] + rcEyeMat[8] * v[2] + rcEyeMat[12],
        rcEyeMat[1] * v[0] + rcEyeMat[5] * v[1] + rcEyeMat[9] * v[2] + rcEyeMat[13],
        rcEyeMat[2] * v[0] + rcEyeMat[6] * v[1] + rcEyeMat[10] * v[2] + rcEyeMat[14]
      ];
      const depth = camDist * 0.34;
      const hwFr = (project.width * 0.5) * (depth / camDist) * 0.85 * invZoom;
      const hhFr = (project.height * 0.5) * (depth / camDist) * 0.85 * invZoom;

      // Rigid 3D cinema camera proportions around optical eye (0, 0, camDist)
      const u = Math.max(54, Math.min(180, camDist * 0.115));
      const bw = u * 0.64;
      const bh = u * 0.44;
      const zBack = camDist + u * 1.48;
      const zFront = camDist + u * 0.24;
      const lw = u * 0.30;
      const lh = u * 0.22;
      const zPrism = camDist - u * 0.52;
      const pw = u * 0.82;
      const ph = Math.max(u * 0.46, pw * (project.height / Math.max(1, project.width)));

      // Box vertices (8 corners)
      const b0 = [-bw, bh, zFront];  const b1 = [bw, bh, zFront];
      const b2 = [bw, -bh, zFront];  const b3 = [-bw, -bh, zFront];
      const b4 = [-bw, bh, zBack];   const b5 = [bw, bh, zBack];
      const b6 = [bw, -bh, zBack];   const b7 = [-bw, -bh, zBack];

      // 4-sided Lens Hood Cone vertices connecting mount on zFront to hood aperture on zPrism
      const m0 = [-lw, lh, zFront];  const m1 = [lw, lh, zFront];
      const m2 = [lw, -lh, zFront];  const m3 = [-lw, -lh, zFront];
      const p0 = [-pw, ph, zPrism];  const p1 = [pw, ph, zPrism];
      const p2 = [pw, -ph, zPrism];  const p3 = [-pw, -ph, zPrism];

      // Solid 3D EVF Viewfinder Prism above camera roof
      const eb0 = [-u * 0.24, bh, zFront + u * 0.08];
      const eb1 = [ u * 0.24, bh, zFront + u * 0.08];
      const eb2 = [ u * 0.20, bh, zFront + u * 0.56];
      const eb3 = [-u * 0.20, bh, zFront + u * 0.56];
      const et0 = [-u * 0.16, bh + u * 0.26, zFront + u * 0.14];
      const et1 = [ u * 0.16, bh + u * 0.26, zFront + u * 0.14];
      const et2 = [ u * 0.12, bh + u * 0.22, zFront + u * 0.52];
      const et3 = [-u * 0.12, bh + u * 0.22, zFront + u * 0.52];

      const clipEpsW = Math.max(12, (mats.nearPlane || 16) * 0.9);
      if (!threeRendered) {
        // Vertex order strictly guarantees (v1 - v0) x (v2 - v0) points OUTWARD in local right-handed coords (+X right, +Y up, +Z back)
        const rawFaces = [
          // Camera Body Box (solid opaque)
          { verts: [b4, b7, b6, b5], fill: 'rgba(30, 41, 59, 0.99)', stroke: 'rgba(255, 193, 7, 0.94)', tag: 'back' },
          { verts: [b0, b1, b2, b3], fill: 'rgba(38, 50, 70, 0.99)', stroke: 'rgba(255, 193, 7, 0.94)' },
          { verts: [b4, b0, b3, b7], fill: 'rgba(51, 65, 85, 0.99)', stroke: 'rgba(255, 193, 7, 0.88)' },
          { verts: [b1, b5, b6, b2], fill: 'rgba(71, 85, 105, 0.99)', stroke: 'rgba(255, 193, 7, 0.88)' },
          { verts: [b0, b4, b5, b1], fill: 'rgba(100, 116, 139, 0.99)', stroke: 'rgba(255, 193, 7, 0.94)' },
          { verts: [b3, b2, b6, b7], fill: 'rgba(15, 23, 42, 0.99)', stroke: 'rgba(255, 193, 7, 0.84)' },
          // Solid 3D EVF Viewfinder Prism
          { verts: [et0, et3, et2, et1], fill: 'rgba(251, 191, 36, 0.96)', stroke: 'rgba(255, 237, 160, 0.98)' },
          { verts: [et0, et1, eb1, eb0], fill: 'rgba(245, 158, 11, 0.96)', stroke: 'rgba(255, 224, 130, 0.95)' },
          { verts: [et3, eb3, eb2, et2], fill: 'rgba(180, 83, 9, 0.96)', stroke: 'rgba(255, 193, 7, 0.92)' },
          { verts: [et3, et0, eb0, eb3], fill: 'rgba(217, 119, 6, 0.96)', stroke: 'rgba(255, 213, 79, 0.92)' },
          { verts: [et1, et2, eb2, eb1], fill: 'rgba(245, 158, 11, 0.96)', stroke: 'rgba(255, 224, 130, 0.95)' },
          // 4-sided Lens Hood & Solid Coated Front Glass
          { verts: [m0, m1, p1, p0], fill: 'rgba(55, 65, 81, 0.97)', stroke: 'rgba(255, 193, 7, 0.96)' },
          { verts: [m1, m2, p2, p1], fill: 'rgba(42, 52, 68, 0.97)', stroke: 'rgba(255, 193, 7, 0.92)' },
          { verts: [m2, m3, p3, p2], fill: 'rgba(17, 24, 39, 0.97)', stroke: 'rgba(255, 193, 7, 0.88)' },
          { verts: [m3, m0, p0, p3], fill: 'rgba(30, 41, 59, 0.97)', stroke: 'rgba(255, 193, 7, 0.92)' },
          { verts: [p0, p1, p2, p3], fill: 'rgba(15, 23, 42, 0.90)', stroke: 'rgba(255, 193, 7, 0.96)', tag: 'frontLens' }
        ];

        const sortedFaces = [];
        for (const f of rawFaces) {
          const eVerts = f.verts.map(xformEye);
          const e0 = eVerts[0];
          const e1 = eVerts[1];
          const e2 = eVerts[2];
          const u1 = [e1[0] - e0[0], e1[1] - e0[1], e1[2] - e0[2]];
          const u2 = [e2[0] - e0[0], e2[1] - e0[1], e2[2] - e0[2]];
          const nx = u1[1] * u2[2] - u1[2] * u2[1];
          const ny = u1[2] * u2[0] - u1[0] * u2[2];
          const nz = u1[0] * u2[1] - u1[1] * u2[0];
          let cx = 0, cy = 0, cz = 0;
          for (let vi = 0; vi < eVerts.length; vi++) {
            cx += eVerts[vi][0];
            cy += eVerts[vi][1];
            cz += eVerts[vi][2];
          }
          cx /= eVerts.length;
          cy /= eVerts.length;
          cz /= eVerts.length;
          if (nx * cx + ny * cy + nz * cz >= 0) continue;

          const pts = this._projectClippedPolygon(mvpFrustum, f.verts, ow, oh, clipEpsW);
          if (!pts) continue;
          const distSq = cx * cx + cy * cy + cz * cz;
          sortedFaces.push({ ...f, pts, distSq });
        }
        sortedFaces.sort((a, b) => b.distSq - a.distSq);

        // Draw extended forward sight frustum frame & dashed pyramid rays first
        const frCorners = [
          [-hwFr, hhFr, camDist - depth],
          [hwFr, hhFr, camDist - depth],
          [hwFr, -hhFr, camDist - depth],
          [-hwFr, -hhFr, camDist - depth]
        ];
        octx.strokeStyle = 'rgba(255, 193, 7, 0.72)';
        octx.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) {
          const a = frCorners[i];
          const b = frCorners[(i + 1) % 4];
          const seg = this.projectClippedSegment(mvpFrustum, a[0], a[1], a[2], b[0], b[1], b[2], ow, oh, clipEpsW);
          if (seg) {
            octx.beginPath();
            octx.moveTo(seg.x0, seg.y0);
            octx.lineTo(seg.x1, seg.y1);
            octx.stroke();
          }
        }
        octx.save();
        octx.setLineDash([4, 3]);
        octx.strokeStyle = 'rgba(255, 193, 7, 0.52)';
        octx.lineWidth = 1.25;
        const lensPts = [p0, p1, p2, p3];
        for (let i = 0; i < 4; i++) {
          const seg = this.projectClippedSegment(
            mvpFrustum,
            lensPts[i][0], lensPts[i][1], lensPts[i][2],
            frCorners[i][0], frCorners[i][1], frCorners[i][2],
            ow, oh,
            clipEpsW
          );
          if (seg) {
            octx.beginPath();
            octx.moveTo(seg.x0, seg.y0);
            octx.lineTo(seg.x1, seg.y1);
            octx.stroke();
          }
        }
        octx.restore();

        // Render rigid solid shaded 3D Render Cam body + EVF + lens hood back-to-front
        for (const face of sortedFaces) {
          octx.fillStyle = face.fill;
          octx.strokeStyle = face.stroke;
          octx.lineWidth = 1.4;
          octx.beginPath();
          octx.moveTo(face.pts[0].x, face.pts[0].y);
          for (let i = 1; i < face.pts.length; i++) {
            octx.lineTo(face.pts[i].x, face.pts[i].y);
          }
          octx.closePath();
          octx.fill();
          octx.stroke();

          if (face.tag === 'back') {
            const lcdVerts = [
              [-bw * 0.62, bh * 0.42, zBack + 1],
              [bw * 0.42, bh * 0.42, zBack + 1],
              [bw * 0.42, -bh * 0.52, zBack + 1],
              [-bw * 0.62, -bh * 0.52, zBack + 1]
            ];
            const lcdPts = this._projectClippedPolygon(mvpFrustum, lcdVerts, ow, oh, clipEpsW);
            if (lcdPts) {
              octx.fillStyle = 'rgba(14, 116, 144, 0.65)';
              octx.strokeStyle = 'rgba(125, 211, 252, 0.80)';
              octx.lineWidth = 1;
              octx.beginPath();
              octx.moveTo(lcdPts[0].x, lcdPts[0].y);
              for (let j = 1; j < lcdPts.length; j++) octx.lineTo(lcdPts[j].x, lcdPts[j].y);
              octx.closePath();
              octx.fill();
              octx.stroke();
            }
            const recDot = this.projectMatPoint(mvpFrustum, bw * 0.68, bh * 0.58, zBack + 1, ow, oh);
            if (recDot && recDot.w >= clipEpsW) {
              octx.fillStyle = '#EF4444';
              octx.beginPath();
              octx.arc(recDot.x, recDot.y, 3.2, 0, Math.PI * 2);
              octx.fill();
            }
          } else if (face.tag === 'frontLens') {
            const pGlassC = this.projectMatPoint(mvpFrustum, 0, 0, zPrism - 1, ow, oh);
            const pGlassR = this.projectMatPoint(mvpFrustum, pw * 0.42, 0, zPrism - 1, ow, oh);
            if (pGlassC && pGlassR && pGlassC.w >= clipEpsW && pGlassR.w >= clipEpsW) {
              const gr = Math.max(2, Math.min(48, Math.hypot(pGlassR.x - pGlassC.x, pGlassR.y - pGlassC.y)));
              octx.save();
              octx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
              octx.fillStyle = 'rgba(14, 116, 144, 0.45)';
              octx.lineWidth = 1.25;
              octx.beginPath();
              octx.arc(pGlassC.x, pGlassC.y, gr, 0, Math.PI * 2);
              octx.fill();
              octx.stroke();
              octx.restore();
            }
          }
        }
      }

      // Track Render Cam 2D screen bounds for click-to-toggle badge hit testing
      let minRcX = Infinity;
      let minRcY = Infinity;
      let maxRcX = -Infinity;
      let maxRcY = -Infinity;
      const rcHullPts = [b0, b1, b2, b3, b4, b5, b6, b7, p0, p1, p2, p3, et0, et1, et2, et3];
      for (let i = 0; i < rcHullPts.length; i++) {
        const hp = this.projectMatPoint(mvpFrustum, rcHullPts[i][0], rcHullPts[i][1], rcHullPts[i][2], ow, oh);
        if (!hp || hp.w < clipEpsW) continue;
        if (hp.x < minRcX) minRcX = hp.x;
        if (hp.y < minRcY) minRcY = hp.y;
        if (hp.x > maxRcX) maxRcX = hp.x;
        if (hp.y > maxRcY) maxRcY = hp.y;
      }
      this.lastRenderCamHit = (Number.isFinite(minRcX) && Number.isFinite(maxRcX))
        ? { minX: minRcX, minY: minRcY, maxX: maxRcX, maxY: maxRcY }
        : null;

      // Render Cam full (X, Y, Z) badge anchored at top of camera housing (shown only on click)
      if (this._renderCamBadgeVisible && !this.isPlaybackActive) {
        const pCamLabel = this.projectMatPoint(mvpFrustum, 0, bh + u * 0.75, (zFront + zBack) * 0.5, ow, oh)
          || this.projectMatPoint(mvpFrustum, 0, 0, camDist, ow, oh);
        if (pCamLabel) {
          octx.save();
          const lbl = `RENDER CAM (X:${Math.round(rc.x || 0)}, Y:${Math.round(rc.y || 0)}, Z:${Math.round(rc.z || 0)})`;
          octx.font = 'bold 9.5px system-ui, sans-serif';
          const ltw = octx.measureText(lbl).width + 12;
          const lx = Math.max(8, Math.min(ow - ltw - 8, pCamLabel.x - ltw * 0.5));
          const ly = Math.max(8, Math.min(oh - 22, pCamLabel.y - 16));
          octx.fillStyle = 'rgba(11, 16, 26, 0.9)';
          octx.strokeStyle = 'rgba(255, 193, 7, 0.85)';
          octx.lineWidth = 1;
          octx.fillRect(lx, ly, ltw, 16);
          octx.strokeRect(lx, ly, ltw, 16);
          octx.fillStyle = '#FFC107';
          octx.textAlign = 'center';
          octx.textBaseline = 'middle';
          octx.fillText(lbl, lx + ltw * 0.5, ly + 8);
          octx.restore();
        }
      }
    } else {
      // Active Camera View: subtle Passepartout viewfinder frame corners
      const pad = 7;
      const cLen = 14;
      octx.strokeStyle = 'rgba(255, 193, 7, 0.48)';
      octx.lineWidth = 1.4;
      octx.beginPath();
      octx.moveTo(pad, pad + cLen); octx.lineTo(pad, pad); octx.lineTo(pad + cLen, pad);
      octx.moveTo(ow - pad - cLen, pad); octx.lineTo(ow - pad, pad); octx.lineTo(ow - pad, pad + cLen);
      octx.moveTo(ow - pad, oh - pad - cLen); octx.lineTo(ow - pad, oh - pad); octx.lineTo(ow - pad - cLen, oh - pad);
      octx.moveTo(pad + cLen, oh - pad); octx.lineTo(pad, oh - pad); octx.lineTo(pad, oh - pad - cLen);
      octx.stroke();

      if (this._renderCamBadgeVisible && !this.isPlaybackActive) {
        const rc = this.resolveRenderCameraPose(project, frame, true);
        octx.save();
        const lbl = `RENDER CAM (X:${Math.round(rc.x || 0)}, Y:${Math.round(rc.y || 0)}, Z:${Math.round(rc.z || 0)})`;
        octx.font = 'bold 9.5px system-ui, sans-serif';
        const ltw = octx.measureText(lbl).width + 12;
        const lx = Math.max(10, Math.min(ow - ltw - 10, (ow - ltw) * 0.5));
        const ly = 12;
        octx.fillStyle = 'rgba(11, 16, 26, 0.9)';
        octx.strokeStyle = 'rgba(255, 193, 7, 0.85)';
        octx.lineWidth = 1;
        octx.fillRect(lx, ly, ltw, 16);
        octx.strokeRect(lx, ly, ltw, 16);
        octx.fillStyle = '#FFC107';
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(lbl, lx + ltw * 0.5, ly + 8);
        octx.restore();
      }
    }

    // Corner Interactive 3D Spherical XYZ Gimbal (bottom-left above 3D toolbar)
    const sphereR = Math.max(24, Math.min(32, Math.round(Math.min(ow, oh) * 0.145)));
    const triadX = Math.max(sphereR + 14, 46);
    const triadY = oh - Math.max(sphereR + 18, 52);
    const axisLen = Math.max(14, Math.round(sphereR * 0.58));
    let rotOnly = Mat4.identity();
    rotOnly = Mat4.rotateZ(rotOnly, (-cam.rotZ * Math.PI) / 180);
    rotOnly = Mat4.rotateX(rotOnly, (cam.rotX * Math.PI) / 180);
    rotOnly = Mat4.rotateY(rotOnly, (cam.rotY * Math.PI) / 180);

    const xformVec = (vx, vy, vz) => ([
      rotOnly[0] * vx + rotOnly[4] * vy + rotOnly[8] * vz,
      rotOnly[1] * vx + rotOnly[5] * vy + rotOnly[9] * vz,
      rotOnly[2] * vx + rotOnly[6] * vy + rotOnly[10] * vz
    ]);

    const activeTriad = this._activeTriadMode;
    const orbGrad = octx.createRadialGradient(
      triadX - sphereR * 0.34,
      triadY - sphereR * 0.36,
      sphereR * 0.14,
      triadX,
      triadY,
      sphereR + 2
    );
    orbGrad.addColorStop(0, 'rgba(30, 40, 56, 0.84)');
    orbGrad.addColorStop(0.65, 'rgba(13, 18, 28, 0.86)');
    orbGrad.addColorStop(1, 'rgba(6, 9, 15, 0.92)');

    octx.fillStyle = orbGrad;
    octx.beginPath();
    octx.arc(triadX, triadY, sphereR, 0, Math.PI * 2);
    octx.fill();
    octx.strokeStyle = activeTriad === 'triad_orbit'
      ? 'rgba(163, 255, 18, 0.92)'
      : (isSceneView ? 'rgba(255, 193, 7, 0.58)' : 'rgba(163, 255, 18, 0.38)');
    octx.lineWidth = activeTriad === 'triad_orbit' ? 1.8 : 1.1;
    octx.stroke();

    // 3 colored 3D orbital gimbal rings perpendicular to X, Y, and Z forming a 3D sphere
    const ringSpecs = [
      {
        axis: 'x',
        color: '#FF5252',
        normal: [1, 0, 0],
        samplePt: (t) => [0, Math.cos(t), Math.sin(t)]
      },
      {
        axis: 'y',
        color: '#69F0AE',
        normal: [0, 1, 0],
        samplePt: (t) => [Math.cos(t), 0, Math.sin(t)]
      },
      {
        axis: 'z',
        color: '#4F8BFF',
        normal: [0, 0, 1],
        samplePt: (t) => [Math.cos(t), Math.sin(t), 0]
      }
    ];

    const ringSegs = 40;
    const projectedRings = ringSpecs.map((spec) => {
      const [nx, ny, nz] = xformVec(spec.normal[0], spec.normal[1], spec.normal[2]);
      // Visible spherical curvature even when a ring lies nearly edge-on so all 3 XYZ circles form a globe
      const edgeTilt = Math.max(0, 1 - Math.abs(nz) / 0.34);
      const bowAmp = edgeTilt * 5.8;
      const nLen2d = Math.hypot(nx, ny) || 1;
      const bnx = nx / nLen2d;
      const bny = -ny / nLen2d;
      const pts = [];
      for (let i = 0; i <= ringSegs; i++) {
        const t = (i / ringSegs) * Math.PI * 2;
        const [lx, ly, lz] = spec.samplePt(t);
        const [rx, ry, rz] = xformVec(lx, ly, lz);
        const bow = bowAmp * rz;
        pts.push({
          x: triadX + rx * sphereR + bnx * bow,
          y: triadY - ry * sphereR + bny * bow,
          z: rz
        });
      }
      return {
        axis: spec.axis,
        color: spec.color,
        normal: [nx, ny, nz],
        points: pts
      };
    });

    const drawRingSegments = (ring, frontPass) => {
      const isRingActive = activeTriad === `triad_ring_${ring.axis}` || axisLock === ring.axis;
      octx.save();
      octx.lineCap = 'round';
      for (let i = 0; i < ring.points.length - 1; i++) {
        const p0 = ring.points[i];
        const p1 = ring.points[i + 1];
        const avgZ = (p0.z + p1.z) * 0.5;
        if (frontPass ? avgZ < 0 : avgZ >= 0) continue;

        if (frontPass && isRingActive) {
          octx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
          octx.lineWidth = 4.5;
          octx.globalAlpha = 0.58;
          octx.beginPath();
          octx.moveTo(p0.x, p0.y);
          octx.lineTo(p1.x, p1.y);
          octx.stroke();
        }

        octx.strokeStyle = ring.color;
        octx.globalAlpha = frontPass
          ? (isRingActive ? 1.0 : 0.94)
          : (isRingActive ? 0.56 : 0.34);
        octx.lineWidth = frontPass ? (isRingActive ? 2.9 : 2.1) : (isRingActive ? 1.8 : 1.25);
        octx.beginPath();
        octx.moveTo(p0.x, p0.y);
        octx.lineTo(p1.x, p1.y);
        octx.stroke();
      }
      octx.restore();
    };

    // Pass 1: back hemisphere orbital rings
    for (const r of projectedRings) {
      drawRingSegments(r, false);
    }

    // Pass 2: inner 3D X / Y / Z axis rods & handles
    const axes = [
      { label: 'X', vec: [1, 0, 0], color: '#FF5252' },
      { label: 'Y', vec: [0, 1, 0], color: '#69F0AE' },
      { label: 'Z', vec: [0, 0, 1], color: '#4F8BFF' }
    ];
    const projectedAxes = axes.map((a) => {
      const [rx, ry, rz] = xformVec(a.vec[0], a.vec[1], a.vec[2]);
      return {
        ...a,
        px: triadX + rx * axisLen,
        py: triadY - ry * axisLen,
        nx: triadX - rx * (axisLen * 0.72),
        ny: triadY + ry * (axisLen * 0.72),
        z: rz
      };
    }).sort((a, b) => a.z - b.z);

    octx.font = 'bold 8px system-ui, sans-serif';
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    for (const a of projectedAxes) {
      const isLocked = axisLock === a.label.toLowerCase() || activeTriad === `triad_axis_${a.label.toLowerCase()}`;
      // Subtle negative pole dot
      octx.save();
      octx.globalAlpha = 0.42;
      octx.strokeStyle = a.color;
      octx.lineWidth = 1.1;
      octx.beginPath();
      octx.moveTo(triadX, triadY);
      octx.lineTo(a.nx, a.ny);
      octx.stroke();
      octx.fillStyle = a.color;
      octx.beginPath();
      octx.arc(a.nx, a.ny, 2.2, 0, Math.PI * 2);
      octx.fill();
      octx.restore();

      // Positive axis rod + circular badge
      octx.strokeStyle = a.color;
      octx.lineWidth = isLocked ? 2.6 : 1.8;
      octx.beginPath();
      octx.moveTo(triadX, triadY);
      octx.lineTo(a.px, a.py);
      octx.stroke();

      octx.fillStyle = a.color;
      octx.beginPath();
      octx.arc(a.px, a.py, isLocked ? 6.0 : 4.8, 0, Math.PI * 2);
      octx.fill();
      if (isLocked) {
        octx.strokeStyle = '#FFFFFF';
        octx.lineWidth = 1.2;
        octx.stroke();
      }
      octx.fillStyle = '#071018';
      octx.fillText(a.label, a.px, a.py + 0.5);
    }

    // Center pivot dot
    octx.fillStyle = '#A3FF12';
    octx.beginPath();
    octx.arc(triadX, triadY, 2.4, 0, Math.PI * 2);
    octx.fill();

    // Pass 3: front hemisphere orbital rings
    for (const r of projectedRings) {
      drawRingSegments(r, true);
    }

    this.lastTriadHandles = {
      cx: triadX,
      cy: triadY,
      r: sphereR,
      rotOnly: Array.from(rotOnly),
      axes: projectedAxes.map((a) => ({ label: a.label, x: a.px, y: a.py })),
      rings: projectedRings
    };
    octx.restore();
  }

  drawOverlay(project, frame, selectedLayerId, preserveBackground = false) {
    const octx = this.octx;
    const ow = this.overlay.width;
    const oh = this.overlay.height;
    const is3DMode = Boolean(this.viewport3D?.enabled);
    const hasGrid = Boolean(project.settings?.showGrid);
    const hasTracker = Boolean(this.trackerOverlay?.active);
    const hasChroma = Boolean(this.chromaPickerOverlay?.active);
    const hasSnapGuides = Boolean(this.previewSnapGuides?.snapX || this.previewSnapGuides?.snapY);

    // During Preview Player playback, hide ALL studio guides (grid, red/blue floor axes, gizmos, Render Cam, triad)
    // and skip per-frame Canvas 2D clear/redraw overhead once already cleared.
    if (this.isPlaybackActive && !hasSnapGuides) {
      if (!preserveBackground && this._overlayWasDirty) {
        octx.clearRect(0, 0, ow, oh);
        this._overlayWasDirty = false;
        this.lastOverlayBox = null;
        this.lastTrackerBox = null;
        this.lastGizmoHandles = null;
        this.lastTriadHandles = null;
        this.lastOriginHit = null;
        this.lastRenderCamHit = null;
        this.renderedLayerQuads = [];
      }
      return;
    }

    const willPotentiallyDraw = hasGrid || is3DMode || hasTracker || hasChroma || hasSnapGuides || Boolean(selectedLayerId);

    if (!preserveBackground && (this._overlayWasDirty || willPotentiallyDraw)) {
      octx.clearRect(0, 0, ow, oh);
    }
    this._overlayWasDirty = willPotentiallyDraw || preserveBackground;
    this.lastOverlayBox = null;
    this.lastTrackerBox = null;
    this.lastGizmoHandles = null;
    this.lastTriadHandles = null;
    this.lastOriginHit = null;
    this.lastRenderCamHit = null;
    this.renderedLayerQuads = [];

    if (this.isPlaybackActive) {
      if (hasSnapGuides) this.drawPreviewSnapGuides?.(octx, ow, oh);
      return;
    }

    if (hasGrid) {
      octx.save();
      octx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      octx.lineWidth = 1;
      for (let i = 1; i <= 2; i++) {
        const gx = (ow * i) / 3;
        const gy = (oh * i) / 3;
        octx.beginPath(); octx.moveTo(gx, 0); octx.lineTo(gx, oh); octx.stroke();
        octx.beginPath(); octx.moveTo(0, gy); octx.lineTo(ow, gy); octx.stroke();
      }
      octx.restore();
    }

    const usePerspectiveOverlay = is3DMode || this.hasAny3DContentAtFrame(project, frame, true);
    const mats = this.computeCameraMatrices(project, frame, !usePerspectiveOverlay, true);
    if (is3DMode) {
      this.drawBlender3DFloorAndTriad(octx, project, mats, ow, oh, frame);
    }

    if (this.trackerOverlay && this.trackerOverlay.active) {
      this.drawTrackerReticleOverlay(octx, project, frame, ow, oh);
    }

    const sx = ow / project.width;
    const sy = oh / project.height;
    let selectedBoxInfo = null;

    // Collect projected hit-test quads (while playing, only project selected layer to skip O(N) matrix math)
    for (let i = 0; i < project.layers.length; i++) {
      const l = project.layers[i];
      if (!l.visible || l.type === 'audio' || l.type === 'group' || l.type === 'adjustment' || l.type === 'camera' || l.type === 'environment') continue;
      if (this.isPlaybackActive && l.id !== selectedLayerId) continue;
      if (frame < l.startFrame || frame > l.endFrame) continue;

      let parentTf = null;
      if (l.parentId) {
        const parent = project.layers.find((p) => p.id === l.parentId);
        if (parent) {
          if (!parent.visible || frame < parent.startFrame || frame > parent.endFrame) continue;
          parentTf = this.resolveEffectiveTransform(parent, frame, true);
        }
      }

      const tf = this.resolveEffectiveTransform(l, frame, true);
      let cachedRaster = this.rasterCache.get(l.id) || this.rasterCache.get(`${l.id}__charfb`);
      const mCached = l.type === 'text' ? this._charMeasureCache?.get(l.id) : null;
      if (l.type === 'text' && l.textProps && !cachedRaster && !mCached && globalThis.document?.createElement) {
        this.getOrRasterizeVectorLayer(l, frame, false);
        cachedRaster = this.rasterCache.get(l.id) || this.rasterCache.get(`${l.id}__charfb`);
      }
      const baseW = l.type === 'text'
        ? Math.max(32, cachedRaster?.contentW || mCached?.w || l.width || 120)
        : Math.max(l.width || 300, cachedRaster?.contentW || 0);
      const baseH = l.type === 'text'
        ? Math.max(32, cachedRaster?.contentH || mCached?.h || l.height || 64)
        : Math.max(l.height || 200, cachedRaster?.contentH || 0);

      let model = Mat4.identity();
      if (parentTf) {
        model = Mat4.translate(model, parentTf.x, -parentTf.y, usePerspectiveOverlay ? (parentTf.z || 0) : 0);
        model = Mat4.rotateZ(model, (-parentTf.rotation * Math.PI) / 180);
        if (usePerspectiveOverlay) {
          model = Mat4.rotateX(model, ((parentTf.rotX || 0) * Math.PI) / 180);
          model = Mat4.rotateY(model, ((parentTf.rotY || 0) * Math.PI) / 180);
        }
        const childHasRot = Math.abs(tf.rotation) > 0.05 ||
          Math.abs(tf.rotX || 0) > 0.05 ||
          Math.abs(tf.rotY || 0) > 0.05;
        const pIso = (parentTf.scaleX + parentTf.scaleY) * 0.5;
        const effPSX = (usePerspectiveOverlay && childHasRot && Math.abs(parentTf.scaleX - parentTf.scaleY) > 0.01) ? pIso : parentTf.scaleX;
        const effPSY = (usePerspectiveOverlay && childHasRot && Math.abs(parentTf.scaleX - parentTf.scaleY) > 0.01) ? pIso : parentTf.scaleY;
        model = Mat4.scale(model, effPSX, effPSY, parentTf.scaleZ ?? 1);
      }
      model = Mat4.translate(model, tf.x, -tf.y, usePerspectiveOverlay ? (tf.z || 0) : 0);
      model = Mat4.rotateZ(model, (-tf.rotation * Math.PI) / 180);
      if (usePerspectiveOverlay) {
        model = Mat4.rotateX(model, ((tf.rotX || 0) * Math.PI) / 180);
        model = Mat4.rotateY(model, ((tf.rotY || 0) * Math.PI) / 180);
      }
      model = Mat4.scale(model, tf.scaleX, tf.scaleY, tf.scaleZ ?? 1);
      model = Mat4.translate(model, -tf.anchorX, tf.anchorY, 0);

      const mvpBox = Mat4.multiply(mats.pvMat, model);
      const hw = baseW / 2;
      const hh = baseH / 2;
      const clippedCorners = this._projectClippedPolygon(
        mvpBox,
        [[-hw, hh, 0], [hw, hh, 0], [hw, -hh, 0], [-hw, -hh, 0]],
        ow,
        oh,
        1.0
      );
      let pCenter = this.projectMatPoint(mvpBox, 0, 0, 0, ow, oh);
      if (!pCenter && clippedCorners) {
        let sxSum = 0, sySum = 0, swSum = 0;
        for (const c of clippedCorners) {
          sxSum += c.x;
          sySum += c.y;
          swSum += c.w;
        }
        pCenter = {
          x: sxSum / clippedCorners.length,
          y: sySum / clippedCorners.length,
          w: Math.max(1, swSum / clippedCorners.length)
        };
      }
      const pTL = this.projectMatPoint(mvpBox, -hw, hh, 0, ow, oh);
      const pTR = this.projectMatPoint(mvpBox, hw, hh, 0, ow, oh);
      const pBR = this.projectMatPoint(mvpBox, hw, -hh, 0, ow, oh);
      const pBL = this.projectMatPoint(mvpBox, -hw, -hh, 0, ow, oh);
      const corners = (pTL && pTR && pBR && pBL) ? [pTL, pTR, pBR, pBL] : clippedCorners;
      if (!corners || corners.length < 3 || !pCenter) continue;

      this.renderedLayerQuads.push({ layerId: l.id, corners });
      if (l.id === selectedLayerId) {
        selectedBoxInfo = {
          l,
          model,
          pCenter,
          pTL: pTL || corners[0],
          pTR: pTR || corners[Math.min(1, corners.length - 1)],
          pBR: pBR || corners[Math.min(2, corners.length - 1)],
          pBL: pBL || corners[corners.length - 1],
          corners
        };
      }
    }

    if (!selectedBoxInfo) {
      const selectedLayer = project.layers.find((l) => l.id === selectedLayerId);
      if (is3DMode && (selectedLayer?.type === 'camera' || (this.viewport3D?.autoRecord && !selectedLayerId))) {
        const cx = ow * 0.5;
        const cy = oh * 0.5;
        const half = 68;
        const corners = [
          { x: cx - half, y: cy - half },
          { x: cx + half, y: cy - half },
          { x: cx + half, y: cy + half },
          { x: cx - half, y: cy + half }
        ];
        this.lastOverlayBox = {
          cx,
          cy,
          bw: half * 2,
          bh: half * 2,
          rad: 0,
          sx,
          sy,
          layerId: selectedLayer?.id || '__camera__',
          isCameraGizmo: true,
          corners
        };
        octx.save();
        octx.strokeStyle = this.viewport3D?.autoRecord ? 'rgba(248, 113, 113, 0.85)' : 'rgba(163, 255, 18, 0.8)';
        octx.lineWidth = 1.4;
        octx.setLineDash([5, 4]);
        octx.strokeRect(cx - half, cy - half, half * 2, half * 2);
        octx.setLineDash([]);
        const camModel = Mat4.identity();
        this.draw3DGizmo(octx, mats, camModel, { x: cx, y: cy }, ow, oh);
        const camTag = this.viewport3D?.autoRecord ? '3D CAM AUTO-REC (Geser X/Y/Z)' : '3D CAMERA RIG';
        octx.font = 'bold 10px system-ui, sans-serif';
        const tw = octx.measureText(camTag).width + 12;
        octx.fillStyle = 'rgba(11, 16, 26, 0.88)';
        octx.fillRect(cx - tw / 2, cy - half - 22, tw, 16);
        octx.fillStyle = this.viewport3D?.autoRecord ? '#fca5a5' : '#D4FF7A';
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(camTag, cx, cy - half - 14);
        octx.restore();
      }
      if (this.chromaPickerOverlay?.active) {
        this.drawChromaPickerLoupe(octx, ow, oh);
      }
      return;
    }
    const { l: layer, model, pCenter, pTL, pTR, pBR, pBL, corners } = selectedBoxInfo;

    const bw = Math.max(16, Math.hypot(pTR.x - pTL.x, pTR.y - pTL.y));
    const bh = Math.max(16, Math.hypot(pBL.x - pTL.x, pBL.y - pTL.y));
    const rad = Math.atan2(pTR.y - pTL.y, pTR.x - pTL.x);

    const camZoomEff = mats.cam?.enabled ? Math.max(MIN_UNBOUNDED_ZOOM, mats.cam.zoom || 1) : 1;
    const camDepthRatio = Math.max(0.05, pCenter.w / Math.max(1, mats.camDist || 1));
    const worldSx = (sx * camZoomEff) / camDepthRatio;
    const worldSy = (sy * camZoomEff) / camDepthRatio;

    this.lastOverlayBox = {
      cx: pCenter.x,
      cy: pCenter.y,
      bw,
      bh,
      rad,
      sx,
      sy,
      worldSx,
      worldSy,
      layerId: layer.id,
      corners
    };

    const isPending3D = Boolean(
      is3DMode &&
      this.pending3DLayerPose &&
      this.pending3DLayerPose.layerId === layer.id &&
      Math.round(frame) === Math.round(this.pending3DLayerPose.frame)
    );

    octx.save();
    octx.strokeStyle = isPending3D ? '#FFAB40' : '#A3FF12';
    octx.lineWidth = isPending3D ? 2 : 1.6;
    if (isPending3D) octx.setLineDash([5, 3]);
    octx.beginPath();
    octx.moveTo(corners[0].x, corners[0].y);
    for (let ci = 1; ci < corners.length; ci++) {
      octx.lineTo(corners[ci].x, corners[ci].y);
    }
    octx.closePath();
    octx.stroke();
    octx.setLineDash([]);

    // Scale corner squares
    octx.fillStyle = isPending3D ? '#FFAB40' : '#A3FF12';
    for (const c of corners) {
      octx.fillRect(c.x - 4.5, c.y - 4.5, 9, 9);
    }

    if (isPending3D) {
      const badgeTxt = '3D Belum Di-Key · Klik ◆ Keyframe';
      octx.font = 'bold 10px system-ui, sans-serif';
      const tw = octx.measureText(badgeTxt).width + 12;
      const bx = Math.max(8, Math.min(ow - tw - 8, pCenter.x - tw / 2));
      const by = Math.max(8, Math.min(pTL.y, pTR.y) - 24);
      octx.fillStyle = 'rgba(20, 14, 4, 0.9)';
      octx.strokeStyle = '#FFAB40';
      octx.lineWidth = 1;
      octx.fillRect(bx, by, tw, 17);
      octx.strokeRect(bx, by, tw, 17);
      octx.fillStyle = '#FFAB40';
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillText(badgeTxt, bx + tw / 2, by + 8.5);
    }

    if (this.viewport3D?.enabled) {
      this.draw3DGizmo(octx, mats, model, pCenter, ow, oh);
    } else {
      // Standard 2D rotation stem
      const midTopX = (pTL.x + pTR.x) / 2;
      const midTopY = (pTL.y + pTR.y) / 2;
      const nx = Math.sin(rad) * 20;
      const ny = -Math.cos(rad) * 20;
      octx.beginPath();
      octx.moveTo(midTopX, midTopY);
      octx.lineTo(midTopX + nx, midTopY + ny);
      octx.stroke();

      octx.beginPath();
      octx.arc(midTopX + nx, midTopY + ny, 6, 0, Math.PI * 2);
      octx.fillStyle = '#7C4DFF';
      octx.fill();
      octx.strokeStyle = '#FFFFFF';
      octx.stroke();
    }
    octx.restore();

    if (this.chromaPickerOverlay?.active) {
      this.drawChromaPickerLoupe(octx, ow, oh);
    }
    if (this.previewSnapGuides?.snapX || this.previewSnapGuides?.snapY) {
      this.drawPreviewSnapGuides(octx, ow, oh);
    }
  }

  drawPreviewSnapGuides(octx, ow, oh) {
    const sg = this.previewSnapGuides;
    if (!sg || (!sg.snapX && !sg.snapY)) return;
    const cx = Math.round(ow * 0.5) + 0.5;
    const cy = Math.round(oh * 0.5) + 0.5;
    octx.save();
    octx.setLineDash([]);
    if (sg.snapX) {
      octx.strokeStyle = 'rgba(5, 12, 22, 0.55)';
      octx.lineWidth = 3.2;
      octx.beginPath();
      octx.moveTo(cx, 0);
      octx.lineTo(cx, oh);
      octx.stroke();

      octx.strokeStyle = '#A3FF12';
      octx.lineWidth = 1.5;
      octx.beginPath();
      octx.moveTo(cx, 0);
      octx.lineTo(cx, oh);
      octx.stroke();
    }
    if (sg.snapY) {
      octx.strokeStyle = 'rgba(5, 12, 22, 0.55)';
      octx.lineWidth = 3.2;
      octx.beginPath();
      octx.moveTo(0, cy);
      octx.lineTo(ow, cy);
      octx.stroke();

      octx.strokeStyle = '#A3FF12';
      octx.lineWidth = 1.5;
      octx.beginPath();
      octx.moveTo(0, cy);
      octx.lineTo(ow, cy);
      octx.stroke();
    }
    if (sg.snapX && sg.snapY) {
      octx.fillStyle = '#A3FF12';
      octx.strokeStyle = '#FFFFFF';
      octx.lineWidth = 1.4;
      octx.beginPath();
      octx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      octx.fill();
      octx.stroke();
    }
    octx.restore();
  }

  drawChromaPickerLoupe(octx, ow, oh) {
    const cp = this.chromaPickerOverlay;
    if (!cp?.active) return;
    const scaleX = ow / Math.max(1, this.overlay.clientWidth || ow);
    const scaleY = oh / Math.max(1, this.overlay.clientHeight || oh);
    const px = cp.pointerX != null ? cp.pointerX * scaleX : ow * 0.5;
    const py = cp.pointerY != null ? cp.pointerY * scaleY : oh * 0.5;
    const hex = cp.sampledHex || '#00FF00';

    octx.save();
    // Crosshair at exact sample point
    octx.strokeStyle = '#FFFFFF';
    octx.lineWidth = 2;
    octx.beginPath();
    octx.arc(px, py, 10, 0, Math.PI * 2);
    octx.stroke();
    octx.strokeStyle = '#071018';
    octx.lineWidth = 1;
    octx.beginPath();
    octx.moveTo(px - 6, py); octx.lineTo(px + 6, py);
    octx.moveTo(px, py - 6); octx.lineTo(px, py + 6);
    octx.stroke();

    // Floating CapCut-style color ring loupe above finger
    const loupeY = Math.max(36, py - 46);
    const loupeX = Math.max(36, Math.min(ow - 36, px));
    octx.beginPath();
    octx.arc(loupeX, loupeY, 22, 0, Math.PI * 2);
    octx.fillStyle = hex;
    octx.fill();
    octx.lineWidth = 4;
    octx.strokeStyle = '#FFFFFF';
    octx.stroke();
    octx.lineWidth = 1.5;
    octx.strokeStyle = 'rgba(0,0,0,0.65)';
    octx.stroke();

    // Hex label pill
    const lbl = hex;
    octx.font = 'bold 10px system-ui, sans-serif';
    const tw = octx.measureText(lbl).width + 10;
    const pillY = loupeY + 26;
    octx.fillStyle = 'rgba(11, 14, 20, 0.88)';
    octx.fillRect(loupeX - tw / 2, pillY, tw, 15);
    octx.fillStyle = '#FFFFFF';
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    octx.fillText(lbl, loupeX, pillY + 7.5);
    octx.restore();
  }

  draw3DGizmo(octx, mats, model, pCenter, ow, oh) {
    const tool = this.viewport3D?.tool || 'move';
    if (tool === 'camera') return;

    const wx = model[12];
    const wyGl = model[13];
    const wz = model[14];

    if (tool === 'move') {
      const worldSpan = 110;
      const projectAxisTarget = (ax, ay, az) => {
        const direct = this.projectMatPoint(mats.pvMat, wx + ax, wyGl + ay, wz + az, ow, oh);
        if (direct) return direct;
        const seg = this.projectClippedSegment(mats.pvMat, wx, wyGl, wz, wx + ax, wyGl + ay, wz + az, ow, oh);
        return seg ? { x: seg.x1, y: seg.y1 } : null;
      };
      const pX = projectAxisTarget(worldSpan, 0, 0);
      const pY = projectAxisTarget(0, worldSpan, 0);
      const pZ = projectAxisTarget(0, 0, worldSpan) || { x: pCenter.x - 34, y: pCenter.y + 28 };

      const drawArrow = (target, color, label) => {
        if (!target) return null;
        let dx = target.x - pCenter.x;
        let dy = target.y - pCenter.y;
        const len = Math.hypot(dx, dy);
        if (len < 6) {
          // Ensure Z handle remains reachable even straight-on or while crossing near camera
          if (label === 'Z') { dx = -34; dy = 28; }
          else return null;
        } else if (len > 62) {
          dx = (dx / len) * 56;
          dy = (dy / len) * 56;
        } else if (len < 36) {
          dx = (dx / len) * 40;
          dy = (dy / len) * 40;
        }
        const tx = pCenter.x + dx;
        const ty = pCenter.y + dy;
        octx.strokeStyle = color;
        octx.lineWidth = 2.6;
        octx.beginPath();
        octx.moveTo(pCenter.x, pCenter.y);
        octx.lineTo(tx, ty);
        octx.stroke();

        octx.fillStyle = color;
        octx.beginPath();
        octx.arc(tx, ty, 7, 0, Math.PI * 2);
        octx.fill();
        octx.fillStyle = '#071018';
        octx.font = 'bold 9px system-ui, sans-serif';
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(label, tx, ty + 0.5);
        return { x: tx, y: ty, dirX: dx / Math.max(1, Math.hypot(dx, dy)), dirY: dy / Math.max(1, Math.hypot(dx, dy)) };
      };

      const hX = drawArrow(pX, '#FF5252', 'X');
      const hY = drawArrow(pY, '#69F0AE', 'Y');
      const hZ = drawArrow(pZ, '#4F8BFF', 'Z');

      // Center white free-move ring
      octx.strokeStyle = '#FFFFFF';
      octx.lineWidth = 1.8;
      octx.beginPath();
      octx.arc(pCenter.x, pCenter.y, 8, 0, Math.PI * 2);
      octx.stroke();

      this.lastGizmoHandles = { tool: 'move', cx: pCenter.x, cy: pCenter.y, x: hX, y: hY, z: hZ };
    } else if (tool === 'rotate') {
      const rOuter = 54;
      const rInner = 38;
      // Outer Z Roll ring
      octx.strokeStyle = 'rgba(79, 139, 255, 0.88)';
      octx.lineWidth = 2.4;
      octx.beginPath();
      octx.arc(pCenter.x, pCenter.y, rOuter, 0, Math.PI * 2);
      octx.stroke();

      // Horizontal Yaw Y ellipse
      octx.strokeStyle = 'rgba(105, 240, 174, 0.85)';
      octx.lineWidth = 2;
      octx.beginPath();
      octx.ellipse(pCenter.x, pCenter.y, rInner, rInner * 0.36, 0, 0, Math.PI * 2);
      octx.stroke();

      // Vertical Pitch X ellipse
      octx.strokeStyle = 'rgba(255, 82, 82, 0.85)';
      octx.lineWidth = 2;
      octx.beginPath();
      octx.ellipse(pCenter.x, pCenter.y, rInner * 0.36, rInner, 0, 0, Math.PI * 2);
      octx.stroke();

      this.lastGizmoHandles = { tool: 'rotate', cx: pCenter.x, cy: pCenter.y, rInner, rOuter };
    }
  }

  _drawSceneXMarker(octx, rx, ry, label, opts = {}) {
    const selected = Boolean(opts.selected);
    const arm = selected ? 10 : 7.5;
    const mainCol = selected ? '#FFAB40' : '#A3FF12';

    octx.save();
    octx.translate(rx, ry);

    // Subtle dark halo so X marker stays sharp on bright sky or white road markings
    octx.lineCap = 'round';
    octx.strokeStyle = 'rgba(7, 10, 16, 0.85)';
    octx.lineWidth = selected ? 5 : 3.6;
    octx.beginPath();
    octx.moveTo(-arm, -arm); octx.lineTo(arm, arm);
    octx.moveTo(arm, -arm); octx.lineTo(-arm, arm);
    octx.stroke();

    // Primary X cross
    octx.strokeStyle = mainCol;
    octx.lineWidth = selected ? 2.6 : 1.9;
    octx.beginPath();
    octx.moveTo(-arm, -arm); octx.lineTo(arm, arm);
    octx.moveTo(arm, -arm); octx.lineTo(-arm, arm);
    octx.stroke();

    if (selected) {
      octx.strokeStyle = 'rgba(255, 171, 64, 0.9)';
      octx.lineWidth = 1.6;
      octx.beginPath();
      octx.arc(0, 0, arm + 7, 0, Math.PI * 2);
      octx.stroke();
    }

    if (label && (selected || opts.showLabel)) {
      const txt = opts.badgeText ? `${label} · ${opts.badgeText}` : label;
      octx.font = selected ? 'bold 10px system-ui, sans-serif' : '600 8.5px system-ui, sans-serif';
      const tw = octx.measureText(txt).width + 8;
      const yOff = selected ? -(arm + 18) : -(arm + 11);
      octx.fillStyle = selected ? 'rgba(11, 14, 20, 0.92)' : 'rgba(11, 14, 20, 0.68)';
      octx.fillRect(-tw / 2, yOff - 7, tw, 13);
      octx.fillStyle = mainCol;
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillText(txt, 0, yOff - 0.5);
    }

    octx.restore();
  }

  _drawPerspectivePlanePreview(octx, rx, ry, scale, orient, ow, oh) {
    const rotX = ((orient?.rotX || 0) * Math.PI) / 180;
    const rotY = ((orient?.rotY || 0) * Math.PI) / 180;
    const rotZ = ((orient?.rotation || 0) * Math.PI) / 180;
    const half = Math.max(24, Math.min(48, 34 * (scale || 1)));
    const camF = Math.max(220, oh * 0.85);

    const projectPt = (lx, ly) => {
      // Rotate Z -> Y -> X matching RendererEngine model transform
      const cz = Math.cos(rotZ), sz = Math.sin(rotZ);
      let x = lx * cz - ly * sz;
      let y = lx * sz + ly * cz;
      let z = 0;

      const cy = Math.cos(rotY), sy = Math.sin(rotY);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      x = x1; z = z1;

      const cx = Math.cos(rotX), sx = Math.sin(rotX);
      const y2 = y * cx - z * sx;
      const z2 = y * sx + z * cx;
      y = y2; z = z2;

      const persp = camF / Math.max(80, camF - z);
      return { x: rx + x * persp, y: ry + y * persp };
    };

    const corners = [
      projectPt(-half, -half * 0.65),
      projectPt(half, -half * 0.65),
      projectPt(half, half * 0.65),
      projectPt(-half, half * 0.65)
    ];

    octx.save();
    octx.fillStyle = 'rgba(255, 171, 64, 0.14)';
    octx.strokeStyle = 'rgba(255, 171, 64, 0.88)';
    octx.lineWidth = 1.5;
    octx.beginPath();
    octx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i++) octx.lineTo(corners[i].x, corners[i].y);
    octx.closePath();
    octx.fill();
    octx.stroke();

    // Inner cross-grid lines to visualize wall perspective tilt
    const topMid = { x: (corners[0].x + corners[1].x) * 0.5, y: (corners[0].y + corners[1].y) * 0.5 };
    const botMid = { x: (corners[3].x + corners[2].x) * 0.5, y: (corners[3].y + corners[2].y) * 0.5 };
    const leftMid = { x: (corners[0].x + corners[3].x) * 0.5, y: (corners[0].y + corners[3].y) * 0.5 };
    const rightMid = { x: (corners[1].x + corners[2].x) * 0.5, y: (corners[1].y + corners[2].y) * 0.5 };
    octx.setLineDash([3, 3]);
    octx.strokeStyle = 'rgba(163, 255, 18, 0.72)';
    octx.lineWidth = 1;
    octx.beginPath();
    octx.moveTo(topMid.x, topMid.y); octx.lineTo(botMid.x, botMid.y);
    octx.moveTo(leftMid.x, leftMid.y); octx.lineTo(rightMid.x, rightMid.y);
    octx.stroke();
    octx.restore();
  }

  drawTrackerReticleOverlay(octx, project, frame, ow, oh) {
    const tr = this.trackerOverlay;
    const sx = ow / project.width;
    const sy = oh / project.height;

    const srcLayer = project.layers.find((l) => l.id === tr.sourceLayerId);
    const roundFrame = Math.round(frame);
    this.lastSceneTrackerPoints = [];
    this.lastCandidateTrackerPoints = [];
    this.lastPlanarHandles = [];

    // OpenCV Planar 4-Corner Perspective Quad Mode
    if (tr.mode === 'planar') {
      this.lastTrackerBox = null;
      const trackedCorners = (!tr.editingPlanarAnchor && srcLayer?.planarTrackData?.frames?.length)
        ? getPlanarCornersAtFrame(srcLayer.planarTrackData, frame)
        : null;
      const corners = trackedCorners || tr.planarCorners;
      if (Array.isArray(corners) && corners.length === 4) {
        const pts = corners.map((c) => ({
          rx: (project.width / 2 + (Number(c.x) || 0)) * sx,
          ry: (project.height / 2 + (Number(c.y) || 0)) * sy
        }));
        octx.save();
        // Translucent fill
        octx.fillStyle = trackedCorners ? 'rgba(0, 229, 255, 0.12)' : 'rgba(255, 171, 64, 0.14)';
        octx.beginPath();
        octx.moveTo(pts[0].rx, pts[0].ry);
        octx.lineTo(pts[1].rx, pts[1].ry);
        octx.lineTo(pts[2].rx, pts[2].ry);
        octx.lineTo(pts[3].rx, pts[3].ry);
        octx.closePath();
        octx.fill();

        // 3x3 internal perspective-like grid lines
        octx.strokeStyle = trackedCorners ? 'rgba(0, 229, 255, 0.45)' : 'rgba(255, 171, 64, 0.45)';
        octx.lineWidth = 1;
        for (const t of [1 / 3, 2 / 3]) {
          octx.beginPath();
          octx.moveTo(pts[0].rx + (pts[1].rx - pts[0].rx) * t, pts[0].ry + (pts[1].ry - pts[0].ry) * t);
          octx.lineTo(pts[3].rx + (pts[2].rx - pts[3].rx) * t, pts[3].ry + (pts[2].ry - pts[3].ry) * t);
          octx.moveTo(pts[0].rx + (pts[3].rx - pts[0].rx) * t, pts[0].ry + (pts[3].ry - pts[0].ry) * t);
          octx.lineTo(pts[1].rx + (pts[2].rx - pts[1].rx) * t, pts[1].ry + (pts[2].ry - pts[1].ry) * t);
          octx.stroke();
        }

        // Quad border
        octx.strokeStyle = trackedCorners ? '#a3ff12' : '#FFAB40';
        octx.lineWidth = 2.4;
        octx.beginPath();
        octx.moveTo(pts[0].rx, pts[0].ry);
        octx.lineTo(pts[1].rx, pts[1].ry);
        octx.lineTo(pts[2].rx, pts[2].ry);
        octx.lineTo(pts[3].rx, pts[3].ry);
        octx.closePath();
        octx.stroke();

        // Corner handles (TL, TR, BR, BL)
        const labels = ['TL', 'TR', 'BR', 'BL'];
        pts.forEach((p, idx) => {
          const isActive = tr.activePlanarCorner === idx;
          octx.fillStyle = isActive ? '#FFFFFF' : (trackedCorners ? '#a3ff12' : '#FFAB40');
          octx.strokeStyle = '#0B0F17';
          octx.lineWidth = 2;
          octx.beginPath();
          octx.arc(p.rx, p.ry, isActive ? 10 : 8, 0, Math.PI * 2);
          octx.fill();
          octx.stroke();

          octx.font = 'bold 10px sans-serif';
          octx.fillStyle = '#FFFFFF';
          octx.textAlign = 'center';
          octx.textBaseline = 'bottom';
          octx.fillText(labels[idx], p.rx, p.ry - 10);

          this.lastPlanarHandles.push({ index: idx, rx: p.rx, ry: p.ry });
        });
        octx.restore();
      }
      return;
    }

    // Detected Candidate X Feature Points (for user multi-point selection before tracking)
    const hasCandidates = Array.isArray(tr.candidatePoints) && tr.candidatePoints.length > 0;
    const selectedCandSet = new Set(Array.isArray(tr.selectedCandidateIds) ? tr.selectedCandidateIds : []);

    // Keyflow Multi-Point Auto 3D Scene X Markers Mode
    const hasSceneTracks = Boolean(srcLayer?.sceneTrackData?.tracks?.length);
    const isLiveSceneScan = Boolean(tr.isTracking && tr.mode !== 'manual' && Array.isArray(tr.livePreviewPoints));

    if (tr.mode !== 'manual' && (isLiveSceneScan || hasCandidates || hasSceneTracks)) {
      this.lastTrackerBox = null;

      if (isLiveSceneScan) {
        for (const lp of tr.livePreviewPoints) {
          const rx = (project.width / 2 + lp.x) * sx;
          const ry = (project.height / 2 + lp.y) * sy;
          this._drawSceneXMarker(octx, rx, ry, lp.label, { selected: false, showLabel: false });
        }
        return;
      }

      if (hasCandidates) {
        for (const cp of tr.candidatePoints) {
          const rx = (project.width / 2 + cp.x) * sx;
          const ry = (project.height / 2 + cp.y) * sy;
          const isPicked = selectedCandSet.has(cp.id);
          this._drawSceneXMarker(octx, rx, ry, cp.label, {
            selected: isPicked,
            showLabel: isPicked || tr.candidatePoints.length <= 24,
            badgeText: isPicked ? 'PILIH' : ''
          });
          this.lastCandidateTrackerPoints.push({
            id: cp.id,
            label: cp.label,
            rx,
            ry,
            x: cp.x,
            y: cp.y
          });
        }
        if (!hasSceneTracks) return;
      }

      const tracks = srcLayer?.sceneTrackData?.tracks || [];
      const activeAtFrame = [];
      for (const track of tracks) {
        if (!track?.points?.length) continue;
        if (roundFrame < track.startFrame || roundFrame > track.endFrame) continue;
        let pt = track.points.find((p) => p.frame === roundFrame);
        if (!pt) {
          pt = track.points.reduce((best, cand) => (
            !best || Math.abs(cand.frame - roundFrame) < Math.abs(best.frame - roundFrame) ? cand : best
          ), null);
        }
        if (!pt) continue;
        activeAtFrame.push({ track, pt });
      }

      const multiSelSet = new Set(Array.isArray(tr.selectedSceneTrackIds) ? tr.selectedSceneTrackIds : []);
      const selTrackObj = activeAtFrame.find((it) => it.track.id === tr.selectedSceneTrackId)
        || activeAtFrame[0]
        || null;

      // Draw motion trail for currently selected X marker(s)
      for (const { track } of activeAtFrame) {
        const isPrimary = selTrackObj?.track?.id === track.id;
        if (!isPrimary && !multiSelSet.has(track.id)) continue;
        if (track.points.length <= 1) continue;
        octx.save();
        octx.strokeStyle = isPrimary ? 'rgba(255, 171, 64, 0.78)' : 'rgba(0, 229, 255, 0.65)';
        octx.lineWidth = isPrimary ? 1.9 : 1.4;
        octx.setLineDash([4, 4]);
        octx.beginPath();
        track.points.forEach((p, idx) => {
          const px = (project.width / 2 + p.x) * sx;
          const py = (project.height / 2 + p.y) * sy;
          if (idx === 0) octx.moveTo(px, py);
          else octx.lineTo(px, py);
        });
        octx.stroke();
        octx.restore();
      }

      const surfLabels = {
        leftWall: 'Tembok Kiri',
        rightWall: 'Tembok Kanan',
        ground: 'Jalan',
        front: 'Depan'
      };

      for (const { track, pt } of activeAtFrame) {
        const rx = (project.width / 2 + pt.x) * sx;
        const ry = (project.height / 2 + pt.y) * sy;
        const isSel = selTrackObj?.track?.id === track.id || multiSelSet.has(track.id);
        const orient = resolveSurfaceOrientation(tr.surfaceMode || 'auto', track);

        if (selTrackObj?.track?.id === track.id) {
          this._drawPerspectivePlanePreview(octx, rx, ry, pt.scale || 1, orient, ow, oh);
        }

        const badge = surfLabels[tr.surfaceMode && tr.surfaceMode !== 'auto' ? tr.surfaceMode : track.surfaceHint] || '3D';
        this._drawSceneXMarker(octx, rx, ry, track.label, {
          selected: isSel,
          showLabel: isSel || activeAtFrame.length <= 16,
          badgeText: isSel ? badge : ''
        });

        this.lastSceneTrackerPoints.push({
          trackId: track.id,
          label: track.label,
          rx,
          ry,
          surfaceHint: track.surfaceHint
        });
      }
      return;
    }

    const points = srcLayer?.trackData?.points || [];

    // Draw tracked motion path trail if points exist
    if (points.length > 1) {
      octx.save();
      octx.strokeStyle = 'rgba(255, 171, 64, 0.78)';
      octx.lineWidth = 2;
      octx.setLineDash([4, 4]);
      octx.beginPath();
      points.forEach((p, idx) => {
        const px = (project.width / 2 + p.x) * sx;
        const py = (project.height / 2 + p.y) * sy;
        if (idx === 0) octx.moveTo(px, py);
        else octx.lineTo(px, py);
      });
      octx.stroke();
      octx.setLineDash([]);

      for (let i = 0; i < points.length; i += Math.max(1, Math.floor(points.length / 24))) {
        const p = points[i];
        const px = (project.width / 2 + p.x) * sx;
        const py = (project.height / 2 + p.y) * sy;
        octx.fillStyle = p.extrapolated ? '#FF5252' : p.coasting ? '#FFAB40' : '#69F0AE';
        octx.beginPath();
        octx.arc(px, py, 2.5, 0, Math.PI * 2);
        octx.fill();
      }
      octx.restore();
    }

    // Active reticle position: follow tracked point during playback/after tracking, or use manual aim target
    const matchedPt = (tr.followTrackedPoints && !tr.dragging) ? points.find((p) => p.frame === Math.round(frame)) : null;
    const tx = matchedPt ? matchedPt.x : tr.targetX;
    const ty = matchedPt ? matchedPt.y : tr.targetY;
    const rx = (project.width / 2 + tx) * sx;
    const ry = (project.height / 2 + ty) * sy;
    const boxW = Math.max(28, (tr.patchRadius || 28) * 2 * sx);
    const searchW = Math.max(boxW + 18, (tr.searchRadius || 95) * 2 * sx);

    this.lastTrackerBox = { rx, ry, sx, sy, boxW };

    const statusColor = matchedPt
      ? (matchedPt.extrapolated ? '#FF5252' : matchedPt.coasting ? '#FFAB40' : (matchedPt.score >= 0.7 ? '#69F0AE' : '#FFAB40'))
      : '#FFAB40';

    octx.save();
    octx.translate(rx, ry);

    // Outer dashed search window
    octx.strokeStyle = 'rgba(163, 255, 18, 0.45)';
    octx.lineWidth = 1;
    octx.setLineDash([4, 3]);
    octx.strokeRect(-searchW / 2, -searchW / 2, searchW, searchW);
    octx.setLineDash([]);

    // Inner template patch brackets
    const half = boxW / 2;
    const bLen = Math.min(12, half * 0.55);
    octx.strokeStyle = statusColor;
    octx.lineWidth = 2.2;
    octx.beginPath();
    // TL
    octx.moveTo(-half, -half + bLen); octx.lineTo(-half, -half); octx.lineTo(-half + bLen, -half);
    // TR
    octx.moveTo(half - bLen, -half); octx.lineTo(half, -half); octx.lineTo(half, -half + bLen);
    // BR
    octx.moveTo(half, half - bLen); octx.lineTo(half, half); octx.lineTo(half - bLen, half);
    // BL
    octx.moveTo(-half + bLen, half); octx.lineTo(-half, half); octx.lineTo(-half, half - bLen);
    octx.stroke();

    // Center crosshair +
    octx.strokeStyle = '#A3FF12';
    octx.lineWidth = 1.5;
    octx.beginPath();
    octx.moveTo(-8, 0); octx.lineTo(8, 0);
    octx.moveTo(0, -8); octx.lineTo(0, 8);
    octx.stroke();

    // Label pill above reticle
    const scoreTxt = matchedPt
      ? `${matchedPt.extrapolated ? 'EXIT' : matchedPt.coasting ? 'COAST' : 'LOCK'} ${Math.round((matchedPt.score || 1) * 100)}%`
      : 'AIM TARGET';
    octx.font = 'bold 10px system-ui, sans-serif';
    const tw = octx.measureText(scoreTxt).width + 10;
    octx.fillStyle = 'rgba(11, 14, 20, 0.85)';
    octx.fillRect(-tw / 2, -half - 20, tw, 15);
    octx.fillStyle = statusColor;
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    octx.fillText(scoreTxt, 0, -half - 12.5);

    octx.restore();

    // Floating 2.6x precision Magnifier Loupe when dragging target on small mobile screens
    if (tr.dragging && this.canvas && this.canvas.width > 0 && this.canvas.height > 0) {
      const loupeR = 28;
      const loupeX = Math.max(loupeR + 8, Math.min(ow - loupeR - 8, rx));
      const loupeY = ry - 64 >= loupeR + 8 ? ry - 64 : Math.min(oh - loupeR - 8, ry + 64);
      const scaleSrcX = this.canvas.width / Math.max(1, ow);
      const scaleSrcY = this.canvas.height / Math.max(1, oh);
      const zoom = 2.6;
      const srcR = (loupeR / zoom) * scaleSrcX;
      const srcX = rx * scaleSrcX;
      const srcY = ry * scaleSrcY;

      octx.save();
      octx.beginPath();
      octx.arc(loupeX, loupeY, loupeR, 0, Math.PI * 2);
      octx.clip();
      octx.fillStyle = '#05070B';
      octx.fillRect(loupeX - loupeR, loupeY - loupeR, loupeR * 2, loupeR * 2);
      try {
        octx.drawImage(
          this.canvas,
          Math.max(0, srcX - srcR),
          Math.max(0, srcY - srcR * (scaleSrcY / Math.max(0.01, scaleSrcX))),
          Math.max(4, srcR * 2),
          Math.max(4, srcR * 2 * (scaleSrcY / Math.max(0.01, scaleSrcX))),
          loupeX - loupeR,
          loupeY - loupeR,
          loupeR * 2,
          loupeR * 2
        );
      } catch {}

      // Precision crosshair inside loupe
      octx.strokeStyle = 'rgba(163, 255, 18, 0.9)';
      octx.lineWidth = 1.2;
      octx.beginPath();
      octx.moveTo(loupeX - 10, loupeY); octx.lineTo(loupeX + 10, loupeY);
      octx.moveTo(loupeX, loupeY - 10); octx.lineTo(loupeX, loupeY + 10);
      octx.stroke();
      octx.restore();

      // Ring & Color-Lock preview swatch badge
      octx.save();
      octx.beginPath();
      octx.arc(loupeX, loupeY, loupeR, 0, Math.PI * 2);
      octx.lineWidth = 2.5;
      octx.strokeStyle = '#FFAB40';
      octx.stroke();

      if (tr.sampledColorHex) {
        const badgeY = loupeY + loupeR + 10;
        const lbl = tr.sampledColorHex;
        octx.font = 'bold 9px system-ui, sans-serif';
        const bw = octx.measureText(lbl).width + 20;
        octx.fillStyle = 'rgba(11, 14, 20, 0.9)';
        octx.fillRect(loupeX - bw / 2, badgeY - 8, bw, 15);
        octx.fillStyle = tr.sampledColorHex;
        octx.fillRect(loupeX - bw / 2 + 4, badgeY - 4.5, 8, 8);
        octx.fillStyle = '#FFFFFF';
        octx.textAlign = 'left';
        octx.textBaseline = 'middle';
        octx.fillText(lbl, loupeX - bw / 2 + 15, badgeY - 0.5);
      }
      octx.restore();
    }
  }

  hitTestOverlay(px, py) {
    if (this.trackerOverlay?.active && this.trackerOverlay?.mode === 'planar' && this.lastPlanarHandles?.length) {
      let bestIdx = -1;
      let bestDist = 34;
      for (const h of this.lastPlanarHandles) {
        const d = Math.hypot(px - h.rx, py - h.ry);
        if (d <= bestDist) {
          bestDist = d;
          bestIdx = h.index;
        }
      }
      if (bestIdx >= 0) return `planar_corner:${bestIdx}`;
    }
    if (this.trackerOverlay?.active && this.trackerOverlay?.mode !== 'manual' && this.lastCandidateTrackerPoints?.length) {
      let bestCand = null;
      let bestDist = 28;
      for (const cp of this.lastCandidateTrackerPoints) {
        const d = Math.hypot(px - cp.rx, py - cp.ry);
        if (d <= bestDist) {
          bestDist = d;
          bestCand = cp.id;
        }
      }
      if (bestCand) return `cand_x:${bestCand}`;
    }
    if (this.trackerOverlay?.active && this.trackerOverlay?.mode !== 'manual' && this.lastSceneTrackerPoints?.length) {
      let bestId = null;
      let bestDist = 28;
      for (const sp of this.lastSceneTrackerPoints) {
        const d = Math.hypot(px - sp.rx, py - sp.ry);
        if (d <= bestDist) {
          bestDist = d;
          bestId = sp.trackId;
        }
      }
      if (bestId) return `scene_x:${bestId}`;
    }
    if (this.trackerOverlay?.active && this.lastTrackerBox) {
      const tb = this.lastTrackerBox;
      if (Math.hypot(px - tb.rx, py - tb.ry) <= Math.max(32, tb.boxW * 0.75)) {
        return 'tracker';
      }
    }

    // Check interactive bottom-left 3D Spherical XYZ Gimbal (orbital X/Y/Z rings, axis poles, and free orbit core)
    if (this.viewport3D?.enabled && this.lastTriadHandles) {
      const th = this.lastTriadHandles;
      const distCenter = Math.hypot(px - th.cx, py - th.cy);
      let bestPole = null;
      let bestPoleDist = Infinity;
      for (const a of th.axes || []) {
        const d = Math.hypot(px - a.x, py - a.y);
        if (d <= 8.5 && d < bestPoleDist) {
          bestPoleDist = d;
          bestPole = a.label.toLowerCase();
        }
      }
      let bestRing = null;
      let bestRingDist = Infinity;
      let bestRingScore = Infinity;
      if (Array.isArray(th.rings) && distCenter <= th.r + 14) {
        for (const ring of th.rings) {
          const pts = ring.points || [];
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const vx = p1.x - p0.x;
            const vy = p1.y - p0.y;
            const len2 = vx * vx + vy * vy;
            const t = len2 > 1e-4 ? Math.max(0, Math.min(1, ((px - p0.x) * vx + (py - p0.y) * vy) / len2)) : 0;
            const cx = p0.x + t * vx;
            const cy = p0.y + t * vy;
            const d = Math.hypot(px - cx, py - cy);
            const avgZ = (p0.z + p1.z) * 0.5;
            if (d <= 7.5) {
              // Strongly prefer front-facing ring arcs over occluded back arcs
              const score = d + (avgZ < -0.05 ? 4.5 : 0);
              if (score < bestRingScore) {
                bestRingScore = score;
                bestRingDist = d;
                bestRing = ring.axis;
              }
            }
          }
        }
      }
      if (bestRing && (!bestPole || bestRingDist <= bestPoleDist + 1.5 || distCenter >= th.r * 0.66)) {
        return `triad_ring_${bestRing}`;
      }
      if (bestPole) {
        return `triad_axis_${bestPole}`;
      }
      if (distCenter <= th.r + 8) {
        return 'triad_orbit';
      }
    }

    // Check 3D Gizmo handles first when Blender 3D Viewport is active
    if (this.viewport3D?.enabled && this.lastGizmoHandles) {
      const g = this.lastGizmoHandles;
      if (g.tool === 'move') {
        if (g.x && Math.hypot(px - g.x.x, py - g.x.y) <= 22) return 'gizmo_x';
        if (g.y && Math.hypot(px - g.y.x, py - g.y.y) <= 22) return 'gizmo_y';
        if (g.z && Math.hypot(px - g.z.x, py - g.z.y) <= 22) return 'gizmo_z';
        if (Math.hypot(px - g.cx, py - g.cy) <= 16) return 'move';
      } else if (g.tool === 'rotate') {
        const dist = Math.hypot(px - g.cx, py - g.cy);
        if (dist <= g.rOuter + 14) {
          return dist >= g.rInner + 4 ? 'gizmo_rot_z' : 'gizmo_rot_xy';
        }
      }
    }

    if (this.viewport3D?.enabled && this.viewport3D?.viewMode === 'scene' && this.lastRenderCamHit) {
      const rch = this.lastRenderCamHit;
      if (px >= rch.minX - 12 && px <= rch.maxX + 12 && py >= rch.minY - 12 && py <= rch.maxY + 12) {
        return 'render_cam_hit';
      }
    }

    const box = this.lastOverlayBox;
    if (box && !(this.viewport3D?.enabled && this.viewport3D.tool === 'camera')) {
      const dx = px - box.cx;
      const dy = py - box.cy;
      const cos = Math.cos(-box.rad);
      const sin = Math.sin(-box.rad);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;

      const minDim = Math.max(12, Math.min(box.bw || 40, box.bh || 40));
      const centerDragR = Math.min(22, minDim * 0.30);
      const cornerHitR = Math.min(18, Math.max(8, minDim * 0.22));

      if (!this.viewport3D?.enabled && Math.hypot(lx - 0, ly - (-box.bh / 2 - 22)) <= 20) {
        return 'rotate';
      }

      if (Math.hypot(dx, dy) <= centerDragR) {
        return 'move';
      }

      if (Array.isArray(box.corners) && box.corners.length >= 3) {
        for (const c of box.corners) {
          if (Math.hypot(px - c.x, py - c.y) <= cornerHitR) return 'scale';
        }
      }

      if (Array.isArray(box.corners) && box.corners.length >= 3 && this._pointInConvexQuad(px, py, box.corners, 14)) {
        return 'move';
      }
      if (Math.abs(lx) <= box.bw / 2 + 14 && Math.abs(ly) <= box.bh / 2 + 14) return 'move';
    }

    if (this.viewport3D?.enabled && this.lastOriginHit) {
      if (Math.hypot(px - this.lastOriginHit.x, py - this.lastOriginHit.y) <= (this.lastOriginHit.r || 22)) {
        return 'origin_badge_hit';
      }
    }

    if (this.viewport3D?.enabled) {
      return 'cam_orbit';
    }
    return null;
  }

  _pointInConvexQuad(px, py, corners, pad = 0) {
    const n = Array.isArray(corners) ? corners.length : 0;
    if (n < 3) return false;
    let cx = 0;
    let cy = 0;
    for (const c of corners) { cx += c.x; cy += c.y; }
    cx /= n;
    cy /= n;
    const pts = pad > 0 ? corners.map((c) => {
      const vx = c.x - cx;
      const vy = c.y - cy;
      const len = Math.max(1, Math.hypot(vx, vy));
      return { x: c.x + (vx / len) * pad, y: c.y + (vy / len) * pad };
    }) : corners;

    let pos = 0;
    let neg = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
      if (cross > 0) pos++;
      else if (cross < 0) neg++;
    }
    return pos === 0 || neg === 0;
  }

  hitTestAnyLayer(px, py) {
    if (!Array.isArray(this.renderedLayerQuads) || this.renderedLayerQuads.length === 0) return null;
    for (let i = this.renderedLayerQuads.length - 1; i >= 0; i--) {
      const q = this.renderedLayerQuads[i];
      if (this._pointInConvexQuad(px, py, q.corners, 14)) {
        return q.layerId;
      }
    }
    for (let i = this.renderedLayerQuads.length - 1; i >= 0; i--) {
      const q = this.renderedLayerQuads[i];
      if (this._pointInConvexQuad(px, py, q.corners, 22)) {
        return q.layerId;
      }
    }
    return null;
  }

  async captureSourceLayerPng(project, frame, mediaMap, layerId) {
    const layer = project.layers.find((l) => l.id === layerId);
    if (!layer) return null;
    await this.seekVideosForFrame(project, frame, mediaMap, true);
    const drawable = this.resolveLayerDrawable(layer, frame, project.fps || 30, mediaMap, true);
    if (!drawable || !drawable.el) return null;
    const w = Math.max(2, Math.round(drawable.el.videoWidth || drawable.el.naturalWidth || drawable.w || layer.width || 640));
    const h = Math.max(2, Math.round(drawable.el.videoHeight || drawable.el.naturalHeight || drawable.h || layer.height || 360));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(drawable.el, 0, 0, w, h);
    return {
      dataUrl: c.toDataURL('image/png'),
      width: w,
      height: h
    };
  }

  capturePreviewThumbnailDataUrl(maxW = 128, maxH = 96) {
    try {
      if (
        (this.fullNativeOffload || this.offloadBackground) &&
        typeof window !== 'undefined' &&
        window.AndroidBridge?.captureNativePreviewSnapshot
      ) {
        const nativeSnap = window.AndroidBridge.captureNativePreviewSnapshot(maxW, maxH);
        if (nativeSnap) return nativeSnap;
      }
      const src = this.canvas;
      if (!src || !src.width || !src.height) return null;
      if (!this.glPreview?.attrs?.preserveDrawingBuffer && this._lastRenderArgs) {
        const a = this._lastRenderArgs;
        this.renderFrame(a.project, a.frame, a.mediaMap, a.selectedLayerId, null, null, null, a.isFlat2DPreview);
      }
      const scale = Math.min(maxW / src.width, maxH / src.height, 1);
      const w = Math.max(24, Math.round(src.width * scale));
      const h = Math.max(24, Math.round(src.height * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(src, 0, 0, w, h);
      return c.toDataURL('image/jpeg', 0.72);
    } catch {
      return null;
    }
  }
}
