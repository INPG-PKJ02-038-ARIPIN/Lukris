import { assetPreset, downloadMotion, motionCards, motionCard, syncMotions } from '../engine/lukrisAssets.js';
import { ANIMATABLE_PROPS, ANIMATION_PRESETS, CUBIC_BEZIER_PRESETS, EASING_TYPES, KeyframeEngine } from '../engine/keyframeEngine.js';
import { GsapMotionEngine } from '../engine/gsapEngine.js';
import {
  ANIMATION_CATALOG,
  AUTO_EDIT_TEMPLATES,
  CAMERA_MOTION_PRESETS,
  FILTER_PRESETS,
  FONT_PRESETS,
  HSL_CHANNELS,
  MASK_PRESETS,
  PIP_LAYOUT_PRESETS,
  SFX_PACK,
  STICKER_PACK,
  TEXT_TEMPLATES,
  TEXT_TEMPLATE_CATEGORIES,
  TRANSITION_CATEGORIES,
  TRANSITION_PRESETS,
  VIDEO_EFFECT_PRESETS,
  getAnimationCatalogForLayerType,
  resolveTextTemplate
} from '../engine/capcutCatalog.js';
import {
  ENVIRONMENT_PRESETS,
  LIGHT_3D_PRESETS,
  MATERIAL_3D_PRESETS,
  SHAPE_3D_PRIMITIVES,
  SPEED_CURVE_PRESETS,
  TimelineEngine,
  computeDefaultEnvSpread
} from '../engine/timelineEngine.js';
import { DEFAULT_WORLD_3D, normalizeWorld3D } from '../storage/projectStorage.js';
import { SKYBOX_PRESETS, SharedThreeWorld } from '../engine/threeWorldEngine.js';
import { STABILIZE_PRESETS } from '../engine/stabilizerEngine.js';
import { TrackerEngine } from '../engine/trackerEngine.js';
import { BUILTIN_LUT_PRESETS, LutManager } from '../engine/lutParser.js';
import { setLayerColorMatchIntensity, toggleLayerColorMatch } from '../engine/colorMatchEngine.js';
import { getActiveDocumentAccentColors } from '../utils/themePalettes.js';
import {
  applyEasing,
  clamp,
  computePrecisionScrubStepDelta,
  formatBytes,
  formatDurationMs,
  hexToRgbaCss,
  normalizeHexColor,
  parseColorHexAndAlpha
} from '../utils/math.js';
import { captureHorizontalScrollState, restoreHorizontalScrollState } from '../utils/scrollPreserver.js';
import { formatAudioDurationClock } from '../engine/openverseAudio.js';
import { formatNotoCategoryLabel } from '../engine/stickerLibrary.js';
import {
  formatPixabayDuration,
  matchesPixabayOrientation,
  normalizePixabayOrientation
} from '../engine/pixabayLibrary.js';

const TEXT_COLOR_PALETTE_50 = [
  // Row 1: Whites, Silvers, Slate & Blacks (10)
  '#FFFFFF', '#F1F5F9', '#CBD5E1', '#94A3B8', '#64748B', '#475569', '#334155', '#1E293B', '#0F172A', '#000000',
  // Row 2: Roses, Reds, Corals, Oranges & Golds (10)
  '#FFE4E6', '#FDA4AF', '#FB7185', '#F43F5E', '#EF4444', '#DC2626', '#FF6B35', '#F97316', '#F59E0B', '#FACC15',
  // Row 3: Yellows, Limes, Greens, Emeralds & Teals (10)
  '#FEF08A', '#D9F99D', '#A3FF12', '#84CC16', '#4ADE80', '#22C55E', '#10B981', '#14B8A6', '#2DD4BF', '#065F46',
  // Row 4: Cyans, Skies, Blues, Indigos & Navies (10)
  '#A5F3FC', '#22D3EE', '#06B6D4', '#38BDF8', '#0EA5E9', '#3B82F6', '#2563EB', '#1D4ED8', '#6366F1', '#312E81',
  // Row 5: Lavenders, Violets, Purples, Magentas & Warm Metals (10)
  '#DDD6FE', '#A78BFA', '#8B5CF6', '#7C4DFF', '#A855F7', '#D946EF', '#EC4899', '#F472B6', '#FDBA74', '#B45309'
];

const CAPCUT_SHADOW_PRESETS = [
  { id: 'soft', label: 'Soft', opacity: 0.65, blur: 14, distance: 4, angle: 90, color: '#000000' },
  { id: 'drop', label: 'Drop', opacity: 0.78, blur: 8, distance: 10, angle: 45, color: '#000000' },
  { id: 'hard', label: 'Tegas', opacity: 0.92, blur: 0, distance: 6, angle: 45, color: '#000000' },
  { id: 'long', label: 'Panjang', opacity: 0.75, blur: 22, distance: 18, angle: 135, color: '#0F172A' }
];

const TEXT_GLOW_PRESETS = [
  { id: 'halo', label: 'Soft Halo', intensity: 52, radius: 22 },
  { id: 'neon', label: 'Neon', intensity: 82, radius: 32 },
  { id: 'hyper', label: 'Hyper Glow', intensity: 100, radius: 48 }
];

const LANDSCAPE_FILTER_SRC = './img/filter_landscape.jpg';

const SAMPLE_PREVIEW_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90">' +
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
  '<stop offset="0%" stop-color="#ff7043"/><stop offset="50%" stop-color="#7c4dff"/><stop offset="100%" stop-color="#00bcd4"/>' +
  '</linearGradient></defs>' +
  '<rect width="120" height="90" fill="url(#g)"/>' +
  '<circle cx="88" cy="24" r="14" fill="#ffe082"/>' +
  '<path d="M0 74 L38 42 L72 68 L96 50 L120 72 L120 90 L0 90 Z" fill="#101826" opacity="0.88"/>' +
  '</svg>'
);

function getPresetLabel(id) {
  return assetPreset(id)?.label || ANIMATION_CATALOG.find(item => item.id === id)?.label || id || 'Kosong';
}

export class PanelsUI {
  constructor(app) {
    this.app = app;
    this.selectedKfProp = 'x';
    this.copiedKeyframe = null;
    this.activeStyleTab = 'layer';
    this.activeFxSubTab = 'effects';
    this.activeAdjustSubTab = 'adjust';
    this.activeAnimTab = 'in';
    this.presetDurByTab = { in: null, out: null, combo: null };
    this.presetDurUserSet = { in: false, out: false, combo: false };
    this.easeCurveScope = 'all';
    this.easeCurveSelectedSegStart = null;
    this.easeCurveActivePresetId = null;
    this._customEasePresets = this._loadCustomEasePresets();
    this.activeTransSide = 'in';
    this.activeAudioHubTab = 'music';
    this.activeMusicSubTab = 'browse';
    this.activeDownloadedCat = 'musik';
    this.activeEffectSubTab = 'online';
    this.activeEffectCat = 'all';
    this.activeStockMediaTab = 'image';
    this.activeStockOrientation = 'all';
    this.activeStockDownloadedTab = 'image';
    this.stickerModeTab = 'noto';
    this.activeStaticStickerCat = 'all';
    this.staticStickerQuery = '';
    this.activeFilterCat = 'all';
    this.activeMediaCat = 'all';
    this.activeSfxCat = 'all';
    this.activeTransCat = 'all';
    this.transitionTarget = { mode: 'junction', leftId: null, rightId: null, layerId: null };
    this.selectedHslIdx = 0;
    this.filterThumbCache = new Map();
    this._landscapeImg = null;
    this._landscapeImgState = 'idle';
    this._filterThumbBatchRaf = null;
    this.selectedVfxId = null;
    this.selectedSpeedPtIdx = 1;
    this.beatSensitivity = 0.55;
    this._bezierAnimRafId = null;
    this.activeFontCat = 'all';
    this.fontSearchQuery = '';
    this._fontMountRafId = null;
    this._fontHydrateToken = 0;
    this._fontObserver = null;
    this._fontGridScrollTop = 0;
    this.activeTextTplCat = 'all';
    this.textTplSearchQuery = '';
    this.textTplThumbCache = new Map();
    this._textTplThumbRaf = null;
    this.activeTextKfTab = 'typography';
    this.textKfTargetScope = 'both';
    this._isScrubbingTextKf = false;
    this._textColorDrawerOpen = false;
    this._textColorDrawerTab = 'fill';
    this._textGradStopByTarget = { color: 0, strokeColor: 0 };
    this.activeClipToolTab = 'clip';
    this._clipUniformScale = true;
    this._isScrubbingClipTransform = false;
    this.favoritesByCat = this._loadCatalogFavorites();
  }

  _setBoundedCache(map, key, val, maxEntries = 64) {
    if (!map) return;
    if (map.has(key)) map.delete(key);
    while (map.size >= maxEntries) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
    map.set(key, val);
  }

  isSheetOpen(sheetId) {
    if (typeof document === 'undefined') return false;
    const el = document.getElementById(sheetId);
    if (!el || el.classList?.contains('hiding')) return false;
    return Boolean(el.classList?.contains('show') || el.classList?.contains('showing'));
  }

  setBodyHtmlPreservingScroll(bodyEl, html) {
    if (!bodyEl) return;
    const snap = captureHorizontalScrollState(bodyEl);
    bodyEl.innerHTML = html;
    restoreHorizontalScrollState(bodyEl, snap);
  }

  getBezierForEasingMode(mode, curBez = [0.42, 0, 0.58, 1]) {
    switch (mode) {
      case 'linear': return [0, 0, 1, 1];
      case 'easeIn': return [0.42, 0, 1, 1];
      case 'easeOut': return [0, 0, 0.58, 1];
      case 'easeInOut': return [0.42, 0, 0.58, 1];
      case 'smooth': return [0.25, 0.1, 0.25, 1];
      case 'easeOutBack':
      case 'spring':
        return [0.34, 1.45, 0.64, 1];
      case 'anticipate': return [0.36, -0.35, 0.65, 1];
      case 'hold': return [0, 0, 1, 1];
      case 'cubicBezier':
      default: {
        const b = Array.isArray(curBez) && curBez.length >= 4 ? curBez : [0.42, 0, 0.58, 1];
        const parseCoord = (raw, fallback, min, max) => {
          const n = Number(raw);
          return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
        };
        return [
          parseCoord(b[0], 0.42, 0, 1),
          parseCoord(b[1], 0, -0.5, 1.5),
          parseCoord(b[2], 0.58, 0, 1),
          parseCoord(b[3], 1, -0.5, 1.5)
        ];
      }
    }
  }

  buildEaseCurveThumbSvg(easingMode, bezier = [0.42, 0, 0.58, 1]) {
    const W = 72;
    const H = 58;
    const padX = 9;
    const padY = 15;
    const boxW = W - padX * 2;
    const boxH = H - padY * 2;
    const toX = (t) => padX + t * boxW;
    const toY = (v) => (padY + boxH) - v * boxH;
    const safeBez = this.getBezierForEasingMode(easingMode, bezier);
    const steps = 32;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = applyEasing(t, easingMode, safeBez);
      pts.push(`${i === 0 ? 'M' : 'L'} ${toX(t).toFixed(1)} ${toY(y).toFixed(1)}`);
    }
    const pathD = easingMode === 'cubicBezier'
      ? `M ${padX} ${padY + boxH} C ${toX(safeBez[0]).toFixed(1)} ${toY(safeBez[1]).toFixed(1)}, ${toX(safeBez[2]).toFixed(1)} ${toY(safeBez[3]).toFixed(1)}, ${padX + boxW} ${padY}`
      : pts.join(' ');
    const areaD = `${pathD} L ${padX + boxW} ${padY + boxH} L ${padX} ${padY + boxH} Z`;
    return `
      <svg viewBox="0 0 ${W} ${H}" class="mf-ease-thumb-svg" aria-hidden="true">
        <rect x="${padX}" y="${padY}" width="${boxW}" height="${boxH}" rx="2.5" fill="rgba(148,163,184,0.05)" stroke="rgba(148,163,184,0.24)" stroke-width="0.9" />
        <line x1="${padX}" y1="${padY + boxH}" x2="${padX + boxW}" y2="${padY}" stroke="rgba(148,163,184,0.20)" stroke-width="0.8" stroke-dasharray="2,2" />
        <path d="${areaD}" fill="currentColor" fill-opacity="0.10" />
        <path d="${pathD}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="${padX}" cy="${padY + boxH}" r="2.2" fill="currentColor" />
        <circle cx="${padX + boxW}" cy="${padY}" r="2.2" fill="currentColor" />
      </svg>
    `;
  }

  _ensureLandscapeImageLoaded() {
    if (this._landscapeImgState === 'ready' || this._landscapeImgState === 'loading' || this._landscapeImgState === 'error') {
      return;
    }
    this._landscapeImgState = 'loading';
    const img = new Image();
    img.onload = () => {
      this._landscapeImg = img;
      this._landscapeImgState = 'ready';
      this._upgradeRenderedFilterThumbs();
    };
    img.onerror = () => {
      this._landscapeImgState = 'error';
      document.querySelectorAll('img[data-filter-thumb]').forEach((el) => {
        el.src = SAMPLE_PREVIEW_SVG;
      });
    };
    img.src = LANDSCAPE_FILTER_SRC;
  }

  _renderGradedLandscapeThumb(fp) {
    if (!fp || this._landscapeImgState !== 'ready' || !this._landscapeImg) return null;
    if (this.filterThumbCache.has(fp.id)) return this.filterThumbCache.get(fp.id);

    const w = 90;
    const h = 120;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const img = this._landscapeImg;
    const iw = img.naturalWidth || w;
    const ih = img.naturalHeight || h;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);

    const fx = fp.fx || {};
    const expMul = Math.pow(2, (fx.exposure || 0) * 1.4);
    const temp = fx.temperature || 0;
    const tint = fx.tint || 0;
    const bright = (fx.brightness || 0) * 0.45;
    const shadows = (fx.shadows || 0) * 0.35;
    const highlights = (fx.highlights || 0) * 0.35;
    const contrast = fx.contrast ?? 1;
    const sat = fx.saturation ?? 1;
    const fade = fx.fade || 0;
    const vig = fx.vignette || 0;

    const needsPixelPass =
      expMul !== 1 || temp !== 0 || tint !== 0 || bright !== 0 ||
      shadows !== 0 || highlights !== 0 || contrast !== 1 || sat !== 1 ||
      fade > 0.005 || vig > 0.005;

    if (needsPixelPass) {
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

      for (let y = 0; y < h; y++) {
        const ny = y / h - 0.5;
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          let r = (data[i] / 255) * expMul;
          let g = (data[i + 1] / 255) * expMul;
          let b = (data[i + 2] / 255) * expMul;

          r += temp * 0.14 + tint * 0.06 + bright;
          g += temp * 0.02 - tint * 0.10 + bright;
          b += -temp * 0.14 + tint * 0.06 + bright;

          if (shadows !== 0 || highlights !== 0) {
            const lumAdj = clamp01(0.299 * r + 0.587 * g + 0.114 * b);
            const shadowW = Math.pow(1 - lumAdj, 1.6);
            const highW = Math.pow(lumAdj, 1.6);
            const delta = shadows * shadowW + highlights * highW;
            r += delta;
            g += delta;
            b += delta;
          }

          if (contrast !== 1) {
            r = (r - 0.5) * contrast + 0.5;
            g = (g - 0.5) * contrast + 0.5;
            b = (b - 0.5) * contrast + 0.5;
          }

          if (sat !== 1) {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            r = lum + (r - lum) * sat;
            g = lum + (g - lum) * sat;
            b = lum + (b - lum) * sat;
          }

          if (fade > 0.005) {
            const fr = Math.max(r, 0.16);
            const fg = Math.max(g, 0.16);
            const fb = Math.max(b, 0.16);
            r = r + (fr - r) * fade;
            g = g + (fg - g) * fade;
            b = b + (fb - b) * fade;
          }

          if (vig > 0.005) {
            const nx = x / w - 0.5;
            const vd = Math.hypot(nx, ny) * 1.414;
            const t = clamp01((vd - 0.35) / 0.70);
            const sm = t * t * (3 - 2 * t);
            const vMul = 1 - sm * vig * 0.85;
            r *= vMul;
            g *= vMul;
            b *= vMul;
          }

          data[i] = Math.round(clamp01(r) * 255);
          data[i + 1] = Math.round(clamp01(g) * 255);
          data[i + 2] = Math.round(clamp01(b) * 255);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const url = c.toDataURL('image/jpeg', 0.82);
    this._setBoundedCache(this.filterThumbCache, fp.id, url, 64);
    return url;
  }

  _scheduleFilterThumbBatch() {
    if (this._landscapeImgState !== 'ready' || typeof requestAnimationFrame !== 'function') return;
    if (this._filterThumbBatchRaf !== null) {
      cancelAnimationFrame(this._filterThumbBatchRaf);
      this._filterThumbBatchRaf = null;
    }
    const step = () => {
      this._filterThumbBatchRaf = null;
      if (!this.isSheetOpen('sheetFilters') && !this.isSheetOpen('sheetAdjust') && !this.isSheetOpen('sheetStyle')) return;
      const pending = [
        ...document.querySelectorAll('#filtersBody img[data-filter-thumb], #adjustBody img[data-filter-thumb], #styleBody img[data-filter-thumb]')
      ].filter((imgEl) => imgEl.dataset.filterGraded !== '1');
      if (pending.length === 0) return;
      const batch = pending.slice(0, 3);
      for (const imgEl of batch) {
        const fid = imgEl.dataset.filterThumb;
        const fp = FILTER_PRESETS.find((p) => p.id === fid);
        if (fp) {
          const graded = this._renderGradedLandscapeThumb(fp);
          if (graded) {
            imgEl.src = graded;
            imgEl.style.filter = 'none';
            imgEl.dataset.filterGraded = '1';
            imgEl.closest('.mf-tile-stage')?.classList.add('is-thumb-loaded');
          }
        }
      }
      if (pending.length > 3) {
        this._filterThumbBatchRaf = requestAnimationFrame(step);
      } else {
        const fltLoad = document.getElementById('filterThumbLoadingBar');
        if (fltLoad) fltLoad.classList.add('d-none');
      }
    };
    this._filterThumbBatchRaf = requestAnimationFrame(step);
  }

  _upgradeRenderedFilterThumbs() {
    this._scheduleFilterThumbBatch();
  }

  _getUnifiedFontCatalog() {
    const sysFonts = [
      { id: 'sys_sans', family: 'sans-serif', label: 'Sans Serif', category: 'System', weight: '600', italic: false, sample: 'AaBb 123' },
      { id: 'sys_serif', family: 'serif', label: 'Serif', category: 'System', weight: '600', italic: false, sample: 'AaBb 123' },
      { id: 'sys_mono', family: 'monospace', label: 'Monospace', category: 'System', weight: '500', italic: false, sample: 'AaBb 123' },
      { id: 'sys_cursive', family: 'cursive', label: 'Display / Script', category: 'System', weight: '600', italic: false, sample: 'AaBb 123' }
    ];
    const customFonts = (this.app.customFonts || []).map((f) => ({
      id: `custom_${f.id || f.name}`,
      family: f.name,
      label: f.name,
      category: 'Custom',
      weight: '400',
      italic: false,
      sample: 'AaBb 123'
    }));
    return [...customFonts, ...FONT_PRESETS, ...sysFonts];
  }

  _isFontPreviewReady(family, weight = '400', italic = false) {
    if (!family || /^(sans-serif|serif|monospace|cursive|system-ui)$/i.test(String(family))) return true;
    const key = `${family}|${weight || '400'}|${italic ? 'italic' : 'normal'}`;
    if (this.app._loadedFontKeys?.has(key)) return true;
    try {
      if (typeof document !== 'undefined' && document.fonts?.check) {
        const ok = document.fonts.check(`${italic ? 'italic ' : ''}${weight || '400'} 16px "${family}"`);
        if (ok) {
          this.app._loadedFontKeys?.add(key);
          return true;
        }
      }
    } catch {}
    return false;
  }

  _fontFamilyCss(family) {
    const f = String(family || 'sans-serif');
    if (/^(sans-serif|serif|monospace|cursive|fantasy|system-ui)$/i.test(f)) return f;
    return `'${this.esc(f)}',sans-serif`;
  }

  _renderFontCardHtml(f, currentFamily) {
    const ready = this._isFontPreviewReady(f.family, f.weight, f.italic);
    const active = currentFamily === f.family;
    const cssFam = this._fontFamilyCss(f.family);
    return `
      <button type="button"
        class="mf-font-card ${active ? 'active' : ''} ${ready ? 'is-font-ready' : 'is-font-loading'}"
        data-pick-font="${this.esc(f.id)}"
        data-font-family="${this.esc(f.family)}"
        data-font-weight="${this.esc(f.weight || '400')}"
        data-font-italic="${f.italic ? '1' : '0'}">
        <div class="mf-font-card-head">
          <span class="mf-font-card-name" style="font-family:${cssFam};font-weight:${this.esc(f.weight || '400')};font-style:${f.italic ? 'italic' : 'normal'};">${this.esc(f.label)}</span>
          <span class="mf-font-card-spinner spinner-border spinner-border-sm text-info d-none" role="status" aria-hidden="true"></span>
        </div>
        <span class="mf-font-card-meta">
          <span class="badge bg-secondary-subtle text-info" style="font-size:0.54rem;">${this.esc(f.category)}</span>
          <span class="mf-font-card-sample-mini" style="font-family:${cssFam};font-weight:${this.esc(f.weight || '400')};font-style:${f.italic ? 'italic' : 'normal'};">${this.esc(f.sample || 'AaBb 123')}</span>
        </span>
      </button>
    `;
  }

  _cancelFontListHydration() {
    this._fontHydrateToken += 1;
    if (this._fontMountRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._fontMountRafId);
      this._fontMountRafId = null;
    }
    if (this._fontObserver) {
      try { this._fontObserver.disconnect(); } catch {}
      this._fontObserver = null;
    }
  }

  _mountAndHydrateFontGrid(body, filteredFonts, tp, layerArg = null) {
    this._cancelFontListHydration();
    const grid = body?.querySelector('#fontPickerGrid');
    const bar = body?.querySelector('#fontPickerLoadingBar');
    const lbl = body?.querySelector('#lblFontLoadingProgress');
    if (!grid) return;

    const layer = layerArg || this.app?.getSelectedLayer?.() || null;
    const token = this._fontHydrateToken;
    const allCatalog = this._getUnifiedFontCatalog();
    const pickFontByBtn = (btn) => {
      const fid = btn.dataset.pickFont;
      const entry = allCatalog.find((f) => f.id === fid);
      if (!entry) return;
      this._fontGridScrollTop = grid.scrollTop || 0;
      const effWeight = entry.category !== 'System' ? (entry.weight || '700') : (tp.fontWeight || '700');
      const effItalic = entry.category !== 'System' ? Boolean(entry.italic) : Boolean(tp.italic);
      // Kick off high-priority local font load BEFORE re-rendering picker queue
      const fontLoadTask = this.app.ensureCanvasFontLoaded?.(entry.family, effWeight, effItalic, false);
      this.app.mutateProject(() => {
        tp.fontFamily = entry.family;
        tp._rev = (Number(tp._rev) || 0) + 1;
        if (entry.category !== 'System') {
          tp.fontWeight = effWeight;
          tp.italic = effItalic;
          if (Array.isArray(layer?.keyframes?.fontWeight) && layer.keyframes.fontWeight.length > 0) {
            const numW = Math.max(100, Math.min(900, Number(effWeight) || 700));
            KeyframeEngine.setKeyframe(layer, 'fontWeight', this.app.currentFrame, numW);
          }
        }
        if (layer?.id) {
          this.app._nativeTexTokens?.delete?.(layer.id);
          this.app._nativeTexTokens?.delete?.(`${layer.id}__charatlas`);
        }
        this.app._lastNativeSceneJsonSent = '';
        this.app.renderer?.clearFontRasterCache?.();
      });
      if (fontLoadTask && typeof fontLoadTask.then === 'function') {
        fontLoadTask.then(() => {
          if (layer?.textProps?.fontFamily === entry.family) {
            this.app.renderer?.clearFontRasterCache?.();
          }
        }).catch(() => {});
      }
      this.renderTextKeyframePanel({ force: true });
    };

    grid.onclick = (e) => {
      const btn = e.target?.closest?.('[data-pick-font]');
      if (btn) pickFontByBtn(btn);
    };

    if (filteredFonts.length === 0) {
      grid.innerHTML = `<div class="small text-secondary py-2 px-1">Font tidak ditemukan.</div>`;
      if (bar) bar.classList.add('d-none');
      return;
    }

    const INITIAL_BATCH = 12;
    const CHUNK_SIZE = 10;
    const firstSlice = filteredFonts.slice(0, INITIAL_BATCH);
    grid.innerHTML = firstSlice.map((f) => this._renderFontCardHtml(f, tp.fontFamily)).join('');
    if (this._fontGridScrollTop > 0) {
      grid.scrollTop = this._fontGridScrollTop;
    }

    const totalFonts = filteredFonts.length;
    const updateBarState = () => {
      if (bar) bar.classList.add('d-none');
    };

    const loadQueue = [];
    const queuedFamilies = new Set();
    let pumping = false;

    const markCardReady = (card) => {
      card.classList.remove('is-font-loading');
      card.classList.add('is-font-ready');
      card.querySelector('.mf-font-card-spinner')?.classList.add('d-none');
    };

    const pumpQueue = async () => {
      if (pumping || token !== this._fontHydrateToken) return;
      pumping = true;
      try {
        while (loadQueue.length > 0 && token === this._fontHydrateToken) {
          if (!this.isSheetOpen('sheetTextKeyframe')) break;
          if ((this.app._priorityFontLoading || 0) > 0) {
            await new Promise((r) => setTimeout(r, 40));
            continue;
          }
          const batch = loadQueue.splice(0, 2);
          await Promise.all(batch.map(async (item) => {
            const { card, family, weight, italic } = item;
            if (!this._isFontPreviewReady(family, weight, italic)) {
              try {
                if (typeof document !== 'undefined' && document.fonts?.load) {
                  const desc = `${italic ? 'italic ' : ''}${weight} 18px "${family}"`;
                  await Promise.race([
                    document.fonts.load(desc),
                    new Promise((resolve) => setTimeout(resolve, 2500))
                  ]);
                  if (typeof document.fonts.check !== 'function' || document.fonts.check(desc)) {
                    this.app._loadedFontKeys?.add(`${family}|${weight}|${italic ? 'italic' : 'normal'}`);
                  }
                }
              } catch {}
            }
            if (token === this._fontHydrateToken && card.isConnected) {
              markCardReady(card);
            }
          }));
          updateBarState(cursor < totalFonts);
          await new Promise((r) => {
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(r);
            else setTimeout(r, 16);
          });
        }
      } finally {
        pumping = false;
        if (token === this._fontHydrateToken) {
          updateBarState(cursor < totalFonts);
        }
      }
    };

    const enqueueCard = (card, priority = false) => {
      if (!card || !card.classList.contains('is-font-loading')) return;
      const family = card.dataset.fontFamily;
      const weight = card.dataset.fontWeight || '400';
      const italic = card.dataset.fontItalic === '1';
      if (this._isFontPreviewReady(family, weight, italic)) {
        markCardReady(card);
        return;
      }
      const key = `${family}|${weight}|${italic ? '1' : '0'}`;
      if (queuedFamilies.has(key)) return;
      queuedFamilies.add(key);
      const item = { card, family, weight, italic };
      if (priority) loadQueue.unshift(item);
      else loadQueue.push(item);
      pumpQueue();
    };

    if (typeof IntersectionObserver !== 'undefined') {
      this._fontObserver = new IntersectionObserver((entries) => {
        if (token !== this._fontHydrateToken) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            enqueueCard(entry.target, true);
            this._fontObserver?.unobserve(entry.target);
          }
        }
      }, { root: grid, rootMargin: '90px' });
    }

    const observeCards = (cards) => {
      for (const c of cards) {
        if (!c.classList.contains('is-font-loading')) continue;
        if (this._fontObserver) this._fontObserver.observe(c);
        else enqueueCard(c, false);
      }
    };

    let cursor = firstSlice.length;
    observeCards(grid.querySelectorAll('.mf-font-card.is-font-loading'));
    updateBarState(cursor < totalFonts);

    const mountNextChunk = () => {
      if (token !== this._fontHydrateToken || !grid.isConnected) return;
      if (cursor >= totalFonts) {
        this._fontMountRafId = null;
        if (this._fontGridScrollTop > 0) {
          grid.scrollTop = this._fontGridScrollTop;
          this._fontGridScrollTop = 0;
        }
        // Gently hydrate remaining offscreen fonts so fast scrolling is ready too
        grid.querySelectorAll('.mf-font-card.is-font-loading').forEach((c) => enqueueCard(c, false));
        updateBarState(false);
        return;
      }
      const slice = filteredFonts.slice(cursor, cursor + CHUNK_SIZE);
      cursor += slice.length;
      const html = slice.map((f) => this._renderFontCardHtml(f, tp.fontFamily)).join('');
      const prevCount = grid.children.length;
      grid.insertAdjacentHTML('beforeend', html);
      const added = [...grid.children].slice(prevCount);
      observeCards(added);
      updateBarState(cursor < totalFonts);
      this._fontMountRafId = requestAnimationFrame(mountNextChunk);
    };

    if (cursor < totalFonts && typeof requestAnimationFrame === 'function') {
      this._fontMountRafId = requestAnimationFrame(mountNextChunk);
    } else {
      while (cursor < totalFonts) {
        const slice = filteredFonts.slice(cursor, cursor + CHUNK_SIZE);
        cursor += slice.length;
        grid.insertAdjacentHTML('beforeend', slice.map((f) => this._renderFontCardHtml(f, tp.fontFamily)).join(''));
      }
      grid.querySelectorAll('.mf-font-card.is-font-loading').forEach((c) => enqueueCard(c, false));
      updateBarState(false);
    }
  }

  getFilterPreviewInfo(fp) {
    this._ensureLandscapeImageLoaded();
    if (this.filterThumbCache.has(fp.id)) {
      return { src: this.filterThumbCache.get(fp.id), cssFilter: 'none', graded: true };
    }
    if (this._landscapeImgState === 'error') {
      return { src: SAMPLE_PREVIEW_SVG, cssFilter: fp.css || 'none', graded: true };
    }
    return { src: LANDSCAPE_FILTER_SRC, cssFilter: fp.css || 'none', graded: false };
  }

  getPreviewThumbSrc() {
    if (this.app.project?.layers?.some((l) => l.visible && (l.type === 'video' || l.type === 'image'))) {
      const snap = this.app.renderer?.capturePreviewThumbnailDataUrl?.(90, 120);
      if (snap) return snap;
    }
    this._ensureLandscapeImageLoaded();
    return this._landscapeImgState === 'error' ? SAMPLE_PREVIEW_SVG : LANDSCAPE_FILTER_SRC;
  }

  _loadCatalogFavorites() {
    const out = {};
    try {
      if (typeof localStorage === 'undefined') return out;
      const raw = localStorage.getItem('mf_catalog_favs_v1');
      if (!raw) return out;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, arr] of Object.entries(parsed)) {
          if (Array.isArray(arr)) out[k] = new Set(arr.map(String));
        }
      }
    } catch {}
    return out;
  }

  _saveCatalogFavorites() {
    try {
      if (typeof localStorage === 'undefined') return;
      const plain = {};
      for (const [k, set] of Object.entries(this.favoritesByCat || {})) {
        if (set instanceof Set && set.size > 0) plain[k] = [...set];
      }
      localStorage.setItem('mf_catalog_favs_v1', JSON.stringify(plain));
    } catch {}
  }

  _isFavoriteItem(catKey, itemId) {
    return Boolean(this.favoritesByCat?.[catKey]?.has(String(itemId)));
  }

  _toggleFavoriteItem(catKey, itemId) {
    if (!this.favoritesByCat) this.favoritesByCat = {};
    if (!(this.favoritesByCat[catKey] instanceof Set)) {
      this.favoritesByCat[catKey] = new Set();
    }
    const idStr = String(itemId);
    const set = this.favoritesByCat[catKey];
    let nowFav = false;
    if (set.has(idStr)) {
      set.delete(idStr);
    } else {
      set.add(idStr);
      nowFav = true;
    }
    this._saveCatalogFavorites();
    return nowFav;
  }

  _bindFavoriteButtons(rootEl, rerenderFn = null) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.mf-tile-fav-btn[data-fav-cat][data-fav-id]').forEach((btn) => {
      const handleFav = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const catKey = btn.dataset.favCat;
        const itemId = btn.dataset.favId;
        const nowFav = this._toggleFavoriteItem(catKey, itemId);
        btn.classList.toggle('is-fav', nowFav);
        const icon = btn.querySelector('i');
        if (icon) {
          icon.classList.toggle('bi-star-fill', nowFav);
          icon.classList.toggle('bi-star', !nowFav);
        }
        if (typeof rerenderFn === 'function' && (
          (catKey === 'textTemplate' && this.activeTextTplCat === 'favorites') ||
          (catKey === 'filter' && this.activeFilterCat === 'favorites') ||
          (catKey === 'effect' && this.activeEffectCat === 'favorites') ||
          (catKey === 'transition' && this.activeTransCat === 'favorites')
        )) {
          rerenderFn();
        }
      };
      btn.addEventListener('click', handleFav);
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') handleFav(e);
      });
    });
  }

  _hydrateAsyncStageImages(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.mf-tile-stage.has-async-thumb img.mf-tile-thumb').forEach((imgEl) => {
      if (imgEl.dataset.filterGraded === '0' || imgEl.dataset.tplLoaded === '0') return;
      if (imgEl.complete && imgEl.naturalWidth > 0) {
        imgEl.closest('.mf-tile-stage')?.classList.add('is-thumb-loaded');
      }
    });
  }

  _renderTileOverlaysHtml(favCat, itemId, { isPro = false, bottomBadgeHtml = '' } = {}) {
    const isFav = this._isFavoriteItem(favCat, itemId);
    return `
      ${isPro ? '<span class="mf-tile-pro-badge">PRO</span>' : ''}
      <button type="button" class="mf-tile-fav-btn ${isFav ? 'is-fav' : ''}" data-fav-cat="${this.esc(favCat)}" data-fav-id="${this.esc(itemId)}" title="Favorit" aria-label="Toggle Favorit">
        <i class="bi ${isFav ? 'bi-star-fill' : 'bi-star'}"></i>
      </button>
      ${bottomBadgeHtml || ''}
    `;
  }

  _sliderInfoBtnHtml(title, infoText) {
    return `<button type="button" class="mf-slider-info-btn" data-slider-title="${this.esc(title)}" data-slider-info="${this.esc(infoText)}" aria-label="Info ${this.esc(title)}" title="Info ${this.esc(title)}"><i class="bi bi-info"></i></button>`;
  }

  _sliderHeadHtml({ labelHtml, infoTitle, infoText, rightExtraHtml = '' }) {
    return `
      <div class="mf-slider-head">
        <label class="form-label small text-secondary mb-0">${labelHtml}</label>
        <div class="mf-slider-head-right">${rightExtraHtml || ''}${this._sliderInfoBtnHtml(infoTitle, infoText)}</div>
      </div>
    `;
  }

  _getTextKfSpecInfo(spec) {
    const infoById = {
      x: 'Menggeser posisi teks secara horizontal (kiri atau kanan) pada kanvas.',
      y: 'Menggeser posisi teks secara vertikal (atas atau bawah) pada kanvas.',
      z: 'Mengatur kedalaman (depan atau belakang) teks dalam ruang kamera 3D.',
      scaleX: 'Mengatur ukuran lebar horizontal teks secara independen.',
      scaleY: 'Mengatur ukuran tinggi vertikal teks secara independen.',
      scaleZ: 'Mengatur skala kedalaman Z teks saat kamera 3D aktif.',
      extrudeDepth: 'Menambahkan ketebalan 3D nyata pada layer (mis. persegi menjadi kubus 3D, teks menjadi timbul 3D).',
      rotX: 'Memiringkan teks ke depan atau belakang pada sumbu X (3D Tilt).',
      rotY: 'Memutar perspektif teks ke kiri atau kanan pada sumbu Y (3D Yaw).',
      rotation: 'Memutar sudut kemiringan teks searah atau berlawanan jarum jam.',
      anchorX: 'Menggeser titik poros rotasi dan skala teks secara horizontal.',
      anchorY: 'Menggeser titik poros rotasi dan skala teks secara vertikal.',
      opacity: 'Mengatur tingkat transparansi atau kejelasan warna isi dan outline teks.',
      strokeWidth: 'Mengatur ketebalan garis tepi (outline) di sekeliling huruf.',
      shadowOpacity: 'Mengatur tingkat kepekatan atau transparansi bayangan teks (seperti di CapCut).',
      shadowBlur: 'Mengatur tingkat kehalusan dan sebaran bayangan di belakang teks.',
      shadowDistance: 'Mengatur jarak pergeseran bayangan menjauh dari badan teks.',
      shadowAngle: 'Mengatur arah sudut jatuh bayangan terhadap teks (-180° hingga 180°).',
      glowIntensity: 'Mengatur kuat pendar cahaya bercahaya (glow) di sekitar teks.',
      glowRadius: 'Mengatur luas sebaran pendar cahaya di sekeliling huruf.',
      blur: 'Memberikan efek kabur (blur) pada teks atau garis tepinya.',
      fontSize: 'Mengatur ukuran besar-kecil huruf secara keseluruhan (hingga 4000 px agar bisa diperbesar melewati render cam).',
      fontWeight: 'Mengatur ketebalan huruf dari tipis hingga ekstra tebal.',
      letterSpacing: 'Mengatur jarak kerenggangan antar setiap huruf.',
      wordSpacing: 'Mengatur jarak spasi antar setiap kata.',
      lineHeight: 'Mengatur jarak vertikal antar baris teks.',
      baselineShift: 'Menggeser posisi vertikal huruf naik atau turun dari garis baseline.',
      curve: 'Melengkungkan susunan teks membentuk busur ke atas atau ke bawah.',
      fxGlow: 'Menambahkan efek cahaya neon bersinar pada layer teks.',
      fxMotionBlur: 'Menambahkan jejak blur gerak saat teks berpindah atau beranimasi.',
      fxRgbSplit: 'Memisahkan kanal warna RGB untuk efek glitch kromatik.',
      fxDisplacement: 'Memberikan distorsi permukaan bergelombang pada bentuk huruf.',
      fxWave: 'Memberikan animasi gelombang berirama pada teks.'
    };
    return infoById[spec?.id] || `Mengatur parameter ${spec?.label || 'layer'} pada frame saat ini.`;
  }

  _renderCardMetaHtml(catLabel, label) {
    return `
      <div class="mf-tile-meta">
        <div class="mf-tile-cat-row">
          <span class="mf-tile-cat">${this.esc(catLabel || '')}</span>
          <span class="mf-tile-selected-pill"><i class="bi bi-check-circle-fill"></i></span>
        </div>
        <div class="mf-tile-label">${this.esc(label)}</div>
      </div>
    `;
  }

  _renderFilterTileHtml(fp, activeFilterId) {
    const pInfo = this.getFilterPreviewInfo(fp);
    const isSel = (activeFilterId || 'normal') === fp.id;
    return `
      <div role="button" tabindex="0" class="mf-preview-tile ${isSel ? 'active' : ''}" data-fx-preset="${fp.id}" aria-label="${this.esc(fp.label)}">
        <div class="mf-tile-stage has-async-thumb ${pInfo.graded ? 'is-thumb-loaded' : ''}">
          <div class="mf-tile-skeleton"></div>
          <img src="${pInfo.src}" data-filter-thumb="${fp.id}" data-filter-graded="${pInfo.graded ? '1' : '0'}" class="mf-tile-thumb" style="filter:${pInfo.cssFilter};" alt="${this.esc(fp.label)}" loading="lazy" decoding="async" onload="if(this.dataset.filterGraded==='1')this.closest('.mf-tile-stage')?.classList.add('is-thumb-loaded')" onerror="this.closest('.mf-tile-stage')?.classList.add('is-thumb-loaded')" />
          ${this._renderTileOverlaysHtml('filter', fp.id, { isPro: fp.isPro })}
        </div>
        ${this._renderCardMetaHtml(fp.categoryLabel || 'Filter', fp.label)}
      </div>
    `;
  }

  _renderEffectTileHtml(ef, thumbSrc, activeVfxType) {
    const isSel = (activeVfxType || 'none') === ef.id;
    const addBtnHtml = ef.id !== 'none'
      ? `<button type="button" class="mf-tile-add-btn" data-vfx-add="${ef.id}" title="Tambah/Lapis ${this.esc(ef.label)} FX" aria-label="Tambah ${this.esc(ef.label)}"><i class="bi bi-plus-lg"></i></button>`
      : '';
    return `
      <div role="button" tabindex="0" class="mf-preview-tile ${ef.id !== 'none' ? 'has-add-btn' : ''} ${isSel ? 'active' : ''}" data-vfx-id="${ef.id}" aria-label="${this.esc(ef.label)}">
        <div class="mf-tile-stage has-async-thumb">
          <div class="mf-tile-skeleton"></div>
          <img src="${thumbSrc}" class="mf-tile-thumb" style="filter:${ef.css};" alt="${this.esc(ef.label)}" loading="lazy" decoding="async" onload="this.closest('.mf-tile-stage')?.classList.add('is-thumb-loaded')" onerror="this.closest('.mf-tile-stage')?.classList.add('is-thumb-loaded')" />
          ${this._renderTileOverlaysHtml('effect', ef.id, {
            isPro: ef.isPro,
            bottomBadgeHtml: `<span class="mf-tile-badge" style="color:${ef.accent};">${this.esc(ef.badge)}</span>`
          })}
          ${addBtnHtml}
        </div>
        ${this._renderCardMetaHtml(ef.categoryLabel || 'Effect', ef.label)}
      </div>
    `;
  }

  _isDarkColorHex(hex) {
    const clean = String(hex || '').trim().replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum < 0.34;
  }

  _renderTextTemplateThumbDataUrl(rawTpl) {
    const tpl = resolveTextTemplate(rawTpl);
    if (this.textTplThumbCache.has(tpl.id)) {
      return this.textTplThumbCache.get(tpl.id);
    }
    if (typeof document === 'undefined') return '';
    const w = 120;
    const h = 160;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const tp = tpl.textProps || {};

    const hasBacking = Boolean(tp.bgEnabled) || (Array.isArray(tpl.shapes) && tpl.shapes.length > 0);
    const lightPaperBg = !hasBacking && this._isDarkColorHex(tp.color);
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    if (lightPaperBg) {
      bgGrad.addColorStop(0, '#f1f5f9');
      bgGrad.addColorStop(1, '#cbd5e1');
    } else {
      bgGrad.addColorStop(0, '#1c263f');
      bgGrad.addColorStop(0.55, '#111827');
      bgGrad.addColorStop(1, '#090d16');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle studio spotlight vignette
    const activeAccentRgb = getActiveDocumentAccentColors().rgb || '163, 255, 18';
    const rad = ctx.createRadialGradient(w * 0.5, h * 0.44, 6, w * 0.5, h * 0.44, w * 0.78);
    rad.addColorStop(0, lightPaperBg ? 'rgba(255,255,255,0.45)' : `rgba(${activeAccentRgb},0.16)`);
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.52;
    const sScale = 0.145;

    // Draw companion shape previews sorted by zOffset
    const sortedShapes = [...(tpl.shapes || [])].sort((a, b) => (a.zOffset ?? -1) - (b.zOffset ?? -1));
    for (const sp of sortedShapes) {
      ctx.save();
      ctx.globalAlpha = sp.opacity ?? 1;
      const sx = cx + (Number(sp.dx) || 0) * sScale;
      const sy = cy + (Number(sp.dy) || 0) * sScale;
      const sw = Math.max(4, Math.min(w - 14, (Number(sp.width) || 320) * sScale));
      const sh = Math.max(2, Math.min(h - 24, (Number(sp.height) || 84) * sScale));
      ctx.translate(sx, sy);
      if (sp.rotation) ctx.rotate((sp.rotation * Math.PI) / 180);

      if (sp.shapeType === 'line') {
        ctx.strokeStyle = sp.strokeColor || sp.fillColor || '#A3FF12';
        ctx.lineWidth = Math.max(1.5, Math.min(4, (sp.height || 4) * 0.45));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-sw * 0.5, 0);
        ctx.lineTo(sw * 0.5, 0);
        ctx.stroke();
      } else if (sp.shapeType === 'circle' || sp.shapeType === 'ellipse') {
        ctx.fillStyle = sp.fillColor || '#A3FF12';
        ctx.beginPath();
        ctx.ellipse(0, 0, sw * 0.5, sh * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        if (sp.strokeWidth > 0) {
          ctx.strokeStyle = sp.strokeColor || '#FFFFFF';
          ctx.lineWidth = Math.max(1, sp.strokeWidth * 0.35);
          ctx.stroke();
        }
      } else {
        const radCorner = Math.min(sh * 0.5, (sp.cornerRadius || 0) * sScale);
        ctx.fillStyle = sp.fillColor || '#0F172A';
        ctx.beginPath();
        ctx.roundRect(-sw * 0.5, -sh * 0.5, sw, sh, radCorner);
        ctx.fill();
        if (sp.strokeWidth > 0) {
          ctx.strokeStyle = sp.strokeColor || '#A3FF12';
          ctx.lineWidth = Math.max(1, sp.strokeWidth * 0.35);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Prepare display sample lines
    let sampleText = String(tpl.sample || tp.text || tpl.label).split('\n').slice(0, 2).join('\n');
    if (tp.textCase === 'upper') sampleText = sampleText.toUpperCase();
    else if (tp.textCase === 'lower') sampleText = sampleText.toLowerCase();
    const lines = sampleText.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2);
    const maxLen = Math.max(1, ...lines.map((l) => l.length));
    const basePx = Math.max(11, Math.min(22, Math.round(92 / Math.max(4.5, maxLen * 0.72))));
    const italicStr = tp.italic ? 'italic ' : '';
    const weightStr = tp.fontWeight || '700';
    const fam = tp.fontFamily && !/^(sans-serif|serif|monospace|cursive)$/i.test(tp.fontFamily)
      ? `"${tp.fontFamily}", ${tp.fontFallback || 'sans-serif'}`
      : (tp.fontFamily || tp.fontFallback || 'sans-serif');
    ctx.font = `${italicStr}${weightStr} ${basePx}px ${fam}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lineGap = basePx * Math.min(1.35, Math.max(1.05, Number(tp.lineHeight) || 1.18));
    const maxTextW = Math.min(w - 18, Math.max(...lines.map((l) => ctx.measureText(l).width)));
    const totalTextH = lines.length * lineGap;

    if (tp.bgEnabled) {
      const padX = 9;
      const padY = 6;
      const pillW = Math.min(w - 12, maxTextW + padX * 2);
      const pillH = Math.min(h - 28, totalTextH + padY * 2);
      ctx.save();
      ctx.globalAlpha = tp.bgOpacity ?? 0.85;
      ctx.fillStyle = tp.bgColor || '#0B0E14';
      ctx.beginPath();
      ctx.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, Math.min(10, (tp.bgRadius || 10) * 0.45));
      ctx.fill();
      if ((tp.bgStrokeWidth || 0) > 0) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = tp.bgStrokeColor || '#A3FF12';
        ctx.lineWidth = Math.max(1, Math.min(3, tp.bgStrokeWidth * 0.5));
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    if ((tp.shadowBlur || 0) > 0) {
      ctx.shadowColor = tp.shadowColor || 'rgba(0,0,0,0.7)';
      ctx.shadowBlur = Math.min(12, Math.max(2, (tp.shadowBlur || 6) * 0.4));
      ctx.shadowOffsetX = Math.max(-4, Math.min(4, (tp.shadowOffsetX || 0) * 0.35));
      ctx.shadowOffsetY = Math.max(-4, Math.min(4, (tp.shadowOffsetY || 0) * 0.35));
    }
    if (tp.gradientEnabled && tp.gradientColor2) {
      const tg = ctx.createLinearGradient(cx - maxTextW * 0.5, cy - totalTextH * 0.5, cx + maxTextW * 0.5, cy + totalTextH * 0.5);
      tg.addColorStop(0, tp.color || '#FFFFFF');
      tg.addColorStop(1, tp.gradientColor2);
      ctx.fillStyle = tg;
    } else {
      ctx.fillStyle = tp.color || '#FFFFFF';
    }

    const startY = cy - ((lines.length - 1) * lineGap) * 0.5;
    lines.forEach((line, idx) => {
      const ly = startY + idx * lineGap;
      if ((tp.strokeWidth || 0) > 0) {
        ctx.strokeStyle = tp.strokeColor || '#000000';
        ctx.lineWidth = Math.max(1.2, Math.min(4, tp.strokeWidth * 0.45));
        ctx.lineJoin = 'round';
        ctx.strokeText(line, cx, ly, w - 16);
      }
      ctx.fillText(line, cx, ly, w - 16);
      if (tp.underline) {
        const lw = Math.min(w - 22, ctx.measureText(line).width);
        ctx.fillRect(cx - lw * 0.5, ly + basePx * 0.44, lw, 1.5);
      }
    });
    ctx.restore();

    const url = c.toDataURL('image/png');
    this._setBoundedCache(this.textTplThumbCache, tpl.id, url, 64);
    return url;
  }

  _scheduleTextTplThumbBatch(rootEl) {
    if (typeof requestAnimationFrame !== 'function' || !rootEl) return;
    if (this._textTplThumbRaf !== null) {
      cancelAnimationFrame(this._textTplThumbRaf);
      this._textTplThumbRaf = null;
    }
    const step = () => {
      this._textTplThumbRaf = null;
      const pending = [...rootEl.querySelectorAll('img[data-tpl-thumb]')].filter((el) => el.dataset.tplLoaded !== '1');
      if (pending.length === 0) return;
      const batch = pending.slice(0, 8);
      for (const imgEl of batch) {
        const tpl = TEXT_TEMPLATES.find((t) => t.id === imgEl.dataset.tplThumb);
        if (tpl) {
          if (tpl.textProps?.fontFamily) {
            this.app.ensureCanvasFontLoaded?.(tpl.textProps.fontFamily, tpl.textProps.fontWeight, tpl.textProps.italic);
          }
          const dataUrl = this._renderTextTemplateThumbDataUrl(tpl);
          if (dataUrl) imgEl.src = dataUrl;
        }
        imgEl.dataset.tplLoaded = '1';
        imgEl.closest('.mf-tile-stage')?.classList.add('is-thumb-loaded');
      }
      if (pending.length > 8) {
        this._textTplThumbRaf = requestAnimationFrame(step);
      }
    };
    this._textTplThumbRaf = requestAnimationFrame(step);
  }

  _getFilteredTextTemplates() {
    const q = String(this.textTplSearchQuery || '').trim().toLowerCase();
    const cat = this.activeTextTplCat || 'all';
    return TEXT_TEMPLATES.filter((tpl) => {
      let catOk = true;
      if (cat === 'favorites') catOk = this._isFavoriteItem('textTemplate', tpl.id);
      else if (cat === 'withShapes') catOk = Array.isArray(tpl.shapes) && tpl.shapes.length > 0;
      else if (cat !== 'all') catOk = tpl.cat === cat;
      if (!catOk) return false;
      if (!q) return true;
      return (
        tpl.label.toLowerCase().includes(q) ||
        tpl.categoryLabel.toLowerCase().includes(q) ||
        (tpl.description || '').toLowerCase().includes(q) ||
        (tpl.textProps?.fontFamily || '').toLowerCase().includes(q)
      );
    });
  }

  _renderTextTemplateGridSection({ mode = 'insert', activeTemplateId = null, scrollKey = 'tpl_cats', searchId = 'inpTplSearch' } = {}) {
    const filtered = this._getFilteredTextTemplates();
    const favCount = this.favoritesByCat?.textTemplate?.size || 0;
    const attrName = mode === 'apply' ? 'data-apply-txt-tpl' : 'data-insert-tpl';

    return `
      <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
        <span class="small fw-semibold text-info text-truncate"><i class="bi bi-collection-play me-1"></i>Katalog Text (${filtered.length}/${TEXT_TEMPLATES.length})</span>
        <input id="${searchId}" type="search" class="form-control form-control-sm" style="max-width:155px;height:26px;font-size:0.72rem;" placeholder="Cari 56+ template..." value="${this.esc(this.textTplSearchQuery)}" />
      </div>
      <div class="mf-cat-scroll mb-2" data-scroll-key="${scrollKey}">
        ${TEXT_TEMPLATE_CATEGORIES.map((c) => {
          const suffix = c.id === 'favorites' && favCount > 0 ? ` (${favCount})` : '';
          return `
            <button type="button" class="btn btn-xs ${this.activeTextTplCat === c.id ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'} py-0 px-2 text-nowrap" data-tpl-cat="${c.id}">${this.esc(c.label)}${suffix}</button>
          `;
        }).join('')}
      </div>
      ${filtered.length === 0 ? `
        <div class="text-center text-secondary py-4 small">
          ${this.activeTextTplCat === 'favorites' ? 'Belum ada template favorit. Ketuk ikon ★ pada kartu template.' : 'Tidak ada template teks yang cocok.'}
        </div>
      ` : `
        <div class="mf-tile-grid">
          ${filtered.map((tpl) => {
            const cachedUrl = this.textTplThumbCache.get(tpl.id) || '';
            const isActive = activeTemplateId && activeTemplateId === tpl.id;
            const hasShapes = Array.isArray(tpl.shapes) && tpl.shapes.length > 0;
            const bottomBadge = hasShapes
              ? `<span class="mf-tile-badge" style="color:var(--mf-accent);">+SHAPE</span>`
              : '';
            return `
              <div role="button" tabindex="0" class="mf-preview-tile ${isActive ? 'active' : ''}" ${attrName}="${tpl.id}" title="${this.esc(tpl.description || tpl.label)}" aria-label="${this.esc(tpl.label)}">
                <div class="mf-tile-stage has-async-thumb ${cachedUrl ? 'is-thumb-loaded' : ''}">
                  <div class="mf-tile-skeleton"></div>
                  <img ${cachedUrl ? `src="${cachedUrl}"` : ''} data-tpl-thumb="${tpl.id}" data-tpl-loaded="${cachedUrl ? '1' : '0'}" class="mf-tile-thumb" alt="${this.esc(tpl.label)}" decoding="async" />
                  ${this._renderTileOverlaysHtml('textTemplate', tpl.id, { isPro: false, bottomBadgeHtml: bottomBadge })}
                </div>
                ${this._renderCardMetaHtml(tpl.categoryLabel, tpl.label)}
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;
  }

  _bindTextTemplateGridSection(body, { mode = 'insert', searchId = 'inpTplSearch', rerenderFn, onSelectTemplate } = {}) {
    if (!body) return;
    body.querySelectorAll('[data-tpl-cat]').forEach((btn) => {
      btn.onclick = () => {
        this.activeTextTplCat = btn.dataset.tplCat || 'all';
        if (typeof rerenderFn === 'function') rerenderFn();
      };
    });
    const searchEl = body.querySelector(`#${searchId}`);
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        this.textTplSearchQuery = e.target.value || '';
        const caret = e.target.selectionStart ?? this.textTplSearchQuery.length;
        if (typeof rerenderFn === 'function') rerenderFn();
        const nextInp = document.getElementById(searchId);
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(caret, caret); } catch {}
        }
      });
    }
    this._bindFavoriteButtons(body, rerenderFn);
    this._scheduleTextTplThumbBatch(body);
    const attrSelector = mode === 'apply' ? '[data-apply-txt-tpl]' : '[data-insert-tpl]';
    const dataKey = mode === 'apply' ? 'applyTxtTpl' : 'insertTpl';
    body.querySelectorAll(attrSelector).forEach((card) => {
      const triggerSelect = (e) => {
        if (e.target.closest('.mf-tile-fav-btn')) return;
        const tpl = resolveTextTemplate(card.dataset[dataKey]);
        if (tpl && typeof onSelectTemplate === 'function') onSelectTemplate(tpl);
      };
      card.addEventListener('click', triggerSelect);
      card.addEventListener('keydown', (e) => {
        if (e.target.closest('.mf-tile-fav-btn')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerSelect(e);
        }
      });
    });
  }

  refreshAll(opts = {}) {
    if (opts.force || this.isSheetOpen('sheetKeyframes')) this.renderKeyframesPanel(opts);
    if (opts.force || this.isSheetOpen('sheetEaseCurve')) this.renderEaseCurvePanel(opts);
    if (opts.force || this.isSheetOpen('sheetTextKeyframe')) this.renderTextKeyframePanel(opts);
    if (opts.force || this.isSheetOpen('sheetTextTemplates')) this.renderTextTemplatesPanel(opts);
    if (opts.force || this.isSheetOpen('sheetPresets')) this.renderPresetsPanel(opts);
    if (opts.force || this.isSheetOpen('sheetBubble')) this.renderBubblePanel(opts);
    if (opts.force || this.isSheetOpen('sheetTtsCaps')) this.renderTtsCapsPanel(opts);
    if (opts.force || this.isSheetOpen('sheetClipTools')) this.renderClipToolsPanel(opts);
    if (opts.force || this.isSheetOpen('sheetShapeStyle')) this.renderShapeStylePanel(opts);
    if (opts.force || this.isSheetOpen('sheetFilters')) this.renderFiltersPanel(opts);
    if (opts.force || this.isSheetOpen('sheetEffects')) this.renderEffectsPanel(opts);
    if (opts.force || this.isSheetOpen('sheetCamera')) this.renderCameraPanel(opts);
    if (opts.force || this.isSheetOpen('sheetAdjust')) this.renderAdjustPanel(opts);
    if (opts.force || this.isSheetOpen('sheetMask')) this.renderMaskPanel(opts);
    if (opts.force || this.isSheetOpen('sheetTracker')) this.renderTrackerPanel(opts);
    if (opts.force || this.isSheetOpen('sheetEnvironment')) this.renderEnvironmentPanel(opts);
    if (opts.force || this.isSheetOpen('sheetLight3D')) this.renderLight3DPanel(opts);
    if (opts.force || this.isSheetOpen('sheetModel3D')) this.renderModel3DPanel(opts);
    if (opts.force || this.isSheetOpen('sheetRatio')) this.renderRatioPanel(opts);
    if (this.isSheetOpen('sheetTransitions')) this.renderTransitionsPanel();
  }

  async renderProjectsList() {
    const container = document.getElementById('projectsList');
    if (!container) return;
    const projects = await this.app.getSavedProjects();
    container.innerHTML = '';
    const frag = document.createDocumentFragment();

    projects.forEach((p) => {
      const isCurrent = p.id === this.app.project.id;
      const col = document.createElement('div');
      col.className = 'col-12 col-md-6';
      const hasCover = Boolean(p.coverDataUrl && !String(p.coverDataUrl).startsWith('data:image/svg+xml'));
      col.innerHTML = `
        <div class="p-2 rounded border ${isCurrent ? 'border-info bg-info bg-opacity-10' : 'border-secondary-subtle bg-dark'} d-flex justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
            ${hasCover
              ? `<img src="${p.coverDataUrl}" class="mf-proj-cover" alt="Cover" loading="lazy" decoding="async" />`
              : `<div class="mf-proj-cover d-flex align-items-center justify-content-center" style="background:linear-gradient(135deg,#070b14,#13112b);gap:3px;padding:2px 4px;"><img src="./assets/lukris-logo.png" alt="Lukris" style="width:14px;height:14px;object-fit:contain;border-radius:3px;" /><span style="font-size:0.62rem;font-weight:800;color:#e2e8f0;">Lukris</span></div>`}
            <div class="min-w-0">
              <div class="fw-semibold small text-truncate">${this.esc(p.name)} ${isCurrent ? '<span class="badge bg-info text-dark ms-1">Active</span>' : ''}</div>
              <div class="text-secondary" style="font-size:0.7rem;">${p.width}×${p.height} · ${p.fps} FPS · ${p.layers?.length || 0} layers</div>
            </div>
          </div>
          <div class="d-flex gap-1 flex-shrink-0">
            <button class="btn btn-xs btn-outline-info py-1 px-2" data-act="open">Open</button>
            <button class="btn btn-xs btn-outline-light py-1 px-2" data-act="rename"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-xs btn-outline-danger py-1 px-2" data-act="del"><i class="bi bi-trash"></i></button>
          </div>
        </div>
      `;
      col.querySelector('[data-act="open"]').onclick = () => this.app.openProjectById(p.id);
      col.querySelector('[data-act="rename"]').onclick = () => {
        const next = prompt('Rename project:', p.name);
        if (next && next.trim()) this.app.renameProjectById(p.id, next.trim());
      };
      col.querySelector('[data-act="del"]').onclick = () => this.app.deleteProjectById(p.id);
      frag.appendChild(col);
    });
    container.appendChild(frag);
  }

  renderMediaLibrary(mediaItems, opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetMedia')) return;
    const grid = document.getElementById('mediaLibraryGrid');
    const empty = document.getElementById('mediaLibraryEmpty');
    if (!grid || !empty) return;
    const list = Array.isArray(mediaItems) ? mediaItems : [];

    const filterBar = document.getElementById('mediaFilterBar');
    if (filterBar) {
      const catGroup = filterBar.querySelector('.mf-hscroll-tabs') || filterBar.querySelector('.btn-group');
      if (catGroup) {
        catGroup.classList.add('mf-hscroll-tabs');
        catGroup.dataset.scrollKey = 'media_cats';
      }
      const prevBarScroll = filterBar.scrollLeft || 0;
      const prevCatScroll = catGroup?.scrollLeft || 0;
      filterBar.querySelectorAll('[data-media-cat]').forEach((btn) => {
        const isAct = btn.dataset.mediaCat === this.activeMediaCat;
        btn.className = `mf-media-filter-chip ${isAct ? 'is-active' : ''}`;
        btn.onclick = () => {
          const savedBarScroll = filterBar.scrollLeft || 0;
          const savedCatScroll = catGroup?.scrollLeft || 0;
          this.activeMediaCat = btn.dataset.mediaCat || 'all';
          this.renderMediaLibrary(this.app.mediaItems, { force: true });
          filterBar.scrollLeft = savedBarScroll;
          if (catGroup) catGroup.scrollLeft = savedCatScroll;
        };
      });
      filterBar.scrollLeft = prevBarScroll;
      if (catGroup) catGroup.scrollLeft = prevCatScroll;
    }

    const filtered = this.activeMediaCat === 'all'
      ? list
      : list.filter((m) => m.type === this.activeMediaCat);

    const lblCount = document.getElementById('lblMediaCount');
    if (lblCount) {
      lblCount.textContent = filtered.length === list.length
        ? `${list.length} item`
        : `${filtered.length} / ${list.length} item`;
    }

    grid.innerHTML = '';
    empty.classList.toggle('d-none', filtered.length > 0);

    const isReplace = this.app.mediaPickerContext === 'replace';
    const isOverlay = this.app.mediaPickerContext === 'overlay';
    const sel = this.app.getSelectedLayer();
    const frag = document.createDocumentFragment();
    const missingList = list.filter((m) => m && m.mediaMissing);
    if (missingList.length > 0) {
      const missingBanner = document.createElement('div');
      missingBanner.className = 'col-12';
      missingBanner.innerHTML = `
        <div class="alert alert-warning py-1 px-2 mb-1 d-flex align-items-center justify-content-between gap-2 small">
          <span class="min-w-0 text-truncate"><i class="bi bi-exclamation-triangle-fill me-1"></i><strong>${missingList.length} media</strong> hilang / diganti nama / dipindah dari folder asal</span>
          <button type="button" id="btnMediaSheetFindMissing" class="btn btn-xs btn-warning fw-bold flex-shrink-0 py-0 px-2">Temukan File</button>
        </div>
      `;
      missingBanner.querySelector('#btnMediaSheetFindMissing').onclick = () => {
        this.app.startRelocateMissingMedia?.(missingList[0].id);
      };
      frag.appendChild(missingBanner);
    }
    if (isReplace && sel) {
      const banner = document.createElement('div');
      banner.className = 'col-12';
      banner.innerHTML = `
        <div class="alert alert-info py-1 px-2 mb-1 d-flex align-items-center justify-content-between small">
          <span><i class="bi bi-arrow-left-right me-1"></i>Replacing <strong>${this.esc(sel.name)}</strong> — tap a clip below or import new media</span>
          <button id="btnCancelReplaceMode" class="btn btn-xs btn-outline-light py-0 px-2">Cancel</button>
        </div>
      `;
      banner.querySelector('#btnCancelReplaceMode').onclick = () => {
        this.app.mediaPickerContext = null;
        this.renderMediaLibrary(list, { force: true });
      };
      frag.appendChild(banner);
    } else if (isOverlay) {
      const banner = document.createElement('div');
      banner.className = 'col-12';
      banner.innerHTML = `
        <div class="alert alert-success py-1 px-2 mb-1 d-flex align-items-center justify-content-between small">
          <span><i class="bi bi-layers-half me-1"></i>Adding as <strong>Overlay (PIP)</strong> at playhead</span>
          <button id="btnCancelOverlayMode" class="btn btn-xs btn-outline-light py-0 px-2">Main Track Instead</button>
        </div>
      `;
      banner.querySelector('#btnCancelOverlayMode').onclick = () => {
        this.app.mediaPickerContext = null;
        this.renderMediaLibrary(list, { force: true });
      };
      frag.appendChild(banner);
    }

    filtered.forEach((item) => {
      const col = document.createElement('div');
      col.className = 'col-6 col-sm-4 col-md-3';
      const isErrored = item.importStage === 'error';
      const isReady = !isErrored && (this.app.isMediaItemReady ? this.app.isMediaItemReady(item) : true);
      const isMissing = !isErrored && Boolean(item.mediaMissing);
      const canUse = isReady && !isMissing;
      const canDelete = isReady || isErrored;
      const isPreviewing = canUse && this.app.activeMediaPreviewId === item.id;
      const pct = Math.max(0, Math.min(100, Math.round(item.progressPct ?? (isReady ? 100 : 0))));
      let stageLabel = 'Memproses...';
      if (isErrored) {
        stageLabel = 'Impor gagal';
      } else if (item.importStage === 'proxy') {
        stageLabel = item.proxyStatus === 'queued' ? 'Antrean proxy...' : 'Membuat proxy...';
      } else if (item.importStage === 'importing' || item.importStage === 'referencing') {
        stageLabel = 'Importing...';
      } else if (item.importStage === 'copying') {
        stageLabel = 'Menyalin...';
      }
      const importErrText = isErrored ? String(item.importError || 'Gagal mengimpor file') : '';
      const proxyErrText = !isErrored && item.type === 'video' && item.proxyStatus === 'error'
        ? String(item.proxyError || 'Pembuatan proxy gagal')
        : '';
      const typeIcon = item.type === 'video'
        ? 'bi-camera-video-fill'
        : (item.type === 'audio' ? 'bi-music-note-beamed' : (item.type === 'model3d' ? 'bi-box-seam' : 'bi-image'));
      const durBadge = item.durationMs ? `<span class="mf-media-dur-pill">${formatDurationMs(item.durationMs)}</span>` : '';
      const typeBadge = `<span class="mf-media-type-pill"><i class="bi ${typeIcon}"></i></span>`;
      const thumbInner = item.thumbUrl
        ? `<img src="${item.thumbUrl}" class="mf-media-thumb" alt="${this.esc(item.name)}" loading="lazy" decoding="async" />`
        : `<div class="mf-media-thumb d-flex align-items-center justify-content-center"><i class="bi ${item.type === 'audio' ? 'bi-music-note-beamed text-warning' : (item.type === 'model3d' ? 'bi-box-seam text-info' : 'bi-film text-info')} fs-2"></i></div>`;
      const loadingOverlay = isErrored
        ? `<div class="mf-media-loading-overlay is-error">
            <i class="bi bi-exclamation-octagon-fill mf-media-error-icon" aria-hidden="true"></i>
            <div class="mf-media-progress-pct">Gagal</div>
            <div class="mf-media-error-reason" title="${this.esc(importErrText)}">${this.esc(importErrText)}</div>
          </div>`
        : (!isReady
          ? `<div class="mf-media-loading-overlay">
              <div class="mf-media-spinner" aria-hidden="true"></div>
              <div class="mf-media-progress-pct">${pct}%</div>
              <div class="mf-media-progress-stage">${stageLabel}</div>
              <div class="mf-media-progress-track"><div class="mf-media-progress-fill" style="width:${pct}%"></div></div>
            </div>`
          : '');
      const missingPill = isReady && isMissing
        ? `<span class="mf-media-missing-pill"><i class="bi bi-exclamation-triangle-fill me-1"></i>${item.missingReason === 'permission_revoked' ? 'Izin Hilang' : 'Hilang / Dipindah'}</span>`
        : '';

      const resLabel = item.type === 'audio'
        ? (item.durationMs ? formatDurationMs(item.durationMs) : 'Audio')
        : (item.type === 'model3d'
          ? 'Model 3D (.GLB/.GLTF)'
          : ((item.width && item.height) ? `${item.width}×${item.height}` : stageLabel));
      const proxyBadge = canUse && item.type === 'video' && item.proxyStatus === 'ready'
        ? '<span class="mf-media-proxy-pill">PROXY</span>'
        : (canUse && proxyErrText
          ? `<span class="mf-media-proxy-fail-pill" title="${this.esc(proxyErrText)}">PROXY GAGAL</span>`
          : '');
      const pathLabel = item.displayPath || item.sourcePath || '';
      const errorDetailLine = importErrText
        ? `<div class="mf-media-error-line" title="${this.esc(importErrText)}">${this.esc(importErrText)}</div>`
        : (proxyErrText
          ? `<div class="mf-media-error-line" title="${this.esc(proxyErrText)}">Proxy gagal: ${this.esc(proxyErrText)}</div>`
          : '');
      const addBtnTitle = isErrored
        ? 'Gagal'
        : (!isReady
          ? `${pct}%`
          : (isReplace && sel ? 'Replace' : (isOverlay && item.type !== 'audio' ? 'Overlay' : 'Tambah')));
      const primaryBtnHtml = isMissing
        ? `<button type="button" class="btn btn-xs btn-warning fw-bold flex-grow-1" data-act="relocate" title="Temukan dan identifikasi file asli">
            <i class="bi bi-search me-1"></i><span>Temukan File</span>
          </button>`
        : `<button type="button" class="btn btn-xs mf-btn-accent mf-media-add-btn flex-grow-1" data-act="add" title="${isErrored ? this.esc(importErrText) : (isReady ? 'Tambahkan ke Timeline' : 'Menunggu proses selesai')}" ${!isReady ? 'disabled aria-disabled="true"' : ''}>
            <i class="bi ${isErrored ? 'bi-exclamation-circle' : (!isReady ? 'bi-hourglass-split' : (isReplace ? 'bi-arrow-left-right' : 'bi-plus-lg'))}"></i><span>${addBtnTitle}</span>
          </button>`;

      col.innerHTML = `
        <div class="mf-media-card ${isPreviewing ? 'is-previewing' : ''} ${(!isReady && !isErrored) ? 'is-processing' : ''} ${isErrored ? 'is-error' : ''} ${isMissing ? 'is-missing' : ''} h-100 d-flex flex-column">
          <div class="mf-media-thumb-wrap" data-act="preview" role="button" tabindex="${isReady ? '0' : '-1'}" aria-disabled="${!isReady}" aria-label="${isMissing ? 'Temukan File ' : 'Preview '}${this.esc(item.name)}">
            ${thumbInner}
            ${typeBadge}
            ${durBadge}
            ${canUse && item.type === 'video' ? '<span class="mf-media-play-hint"><i class="bi bi-play-fill"></i></span>' : ''}
            ${missingPill}
            ${loadingOverlay}
          </div>
          <div class="mf-media-body d-flex flex-column justify-content-between flex-grow-1">
            <div data-act="preview" style="cursor:${isReady ? 'pointer' : (isErrored ? 'default' : 'wait')};">
              <div class="mf-media-name text-truncate" title="${this.esc(item.name)}">${this.esc(item.name)}</div>
              <div class="mf-media-meta">${resLabel} · ${formatBytes(item.sizeBytes)}${proxyBadge}</div>
              ${errorDetailLine}
              ${!errorDetailLine && pathLabel ? `<div class="mf-media-path-line" title="${this.esc(pathLabel)}">${this.esc(pathLabel)}</div>` : ''}
            </div>
            <div class="d-flex align-items-center gap-1 mt-2">
              ${primaryBtnHtml}
              <button type="button" class="btn btn-xs btn-outline-danger mf-media-del-btn" data-act="del" aria-label="Hapus Media" ${!canDelete ? 'disabled aria-disabled="true"' : ''}><i class="bi bi-trash"></i></button>
            </div>
          </div>
        </div>
      `;
      const triggerPreview = () => {
        if (!isReady) return;
        if (isMissing) {
          this.app.startRelocateMissingMedia?.(item.id);
          return;
        }
        this.app.previewMediaLibraryItem?.(item);
      };
      col.querySelectorAll('[data-act="preview"]').forEach((el) => {
        el.onclick = triggerPreview;
        el.onkeydown = (e) => {
          if (!isReady) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerPreview();
          }
        };
      });
      const relocateBtn = col.querySelector('[data-act="relocate"]');
      if (relocateBtn) {
        relocateBtn.onclick = (e) => {
          e.stopPropagation();
          this.app.startRelocateMissingMedia?.(item.id);
        };
      }
      const addBtn = col.querySelector('[data-act="add"]');
      if (addBtn) {
        addBtn.onclick = (e) => {
          e.stopPropagation();
          if (!canUse) return;
          if (this.app.mediaPickerContext === 'replace' && this.app.getSelectedLayer()) {
            this.app.replaceSelectedWithMedia(item);
          } else {
            this.app.addMediaToTimeline(item, { asOverlay: isOverlay });
          }
        };
      }
      col.querySelector('[data-act="del"]').onclick = (e) => {
        e.stopPropagation();
        if (!canDelete) return;
        this.app.deleteMediaFromLibrary(item);
      };
      frag.appendChild(col);
    });
    grid.appendChild(frag);
    this.app.refreshMediaStorageStats?.();
  }



  renderKeyframesPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetKeyframes')) return;
    const body = document.getElementById('keyframesBody');
    if (!body) return;
    const prevScrollTop = opts.resetScroll ? 0 : body.scrollTop;
    const layer = this.app.getSelectedLayer();
    const canApplyToLayer = Boolean(layer && layer.type !== 'audio' && layer.type !== 'group' && layer.type !== 'camera');
    const isTextLayer = layer?.type === 'text';
    const isMediaLayer = layer?.type === 'video' || layer?.type === 'image';

    const sheetTitleEl = document.querySelector('#sheetKeyframes .offcanvas-title');
    const activeKfTitle = this.activeKeyframesTitle || 'Animation';
    if (sheetTitleEl) {
      if (isTextLayer) {
        sheetTitleEl.innerHTML = `<i class="bi bi-type me-2 text-primary"></i>${this.esc(activeKfTitle)}`;
      } else if (isMediaLayer) {
        sheetTitleEl.innerHTML = `<i class="bi bi-film me-2 text-info"></i>${this.esc(activeKfTitle)}`;
      } else {
        sheetTitleEl.innerHTML = `<i class="bi bi-diamond-half me-2 text-info"></i>${this.esc(activeKfTitle)}`;
      }
    }

    const frame = Math.round(this.app.currentFrame);
    const selectedKfs = this.app.timelineView?.selectedKfs || [];
    const propList = layer?.type === 'camera'
      ? ANIMATABLE_PROPS.filter((p) => ['x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'zoom'].includes(p.key))
      : layer?.type === 'light3d'
        ? ANIMATABLE_PROPS.filter((p) => ['x', 'y', 'z', 'targetX', 'targetY', 'targetZ', 'lightColor', 'lightIntensity', 'lightAngle', 'lightPenumbra', 'lightDistance'].includes(p.key))
        : ANIMATABLE_PROPS;
    if ((layer?.type === 'camera' || layer?.type === 'light3d') && !propList.some((p) => p.key === this.selectedKfProp)) {
      this.selectedKfProp = 'x';
    }
    const prop = this.selectedKfProp;
    const propMeta = ANIMATABLE_PROPS.find((p) => p.key === prop);
    const isColorProp = prop === 'color' || Boolean(propMeta?.isColor);
    const tf = layer ? this.app.getEffectiveLayerTransform(layer, frame) : {};
    const curVal = layer
      ? (isColorProp
        ? KeyframeEngine.getColorAtFrame(layer, frame, KeyframeEngine.getDefaultPropValue(layer, prop), prop)
        : (prop === 'volume' || prop === 'intensity' || prop === 'zoom' || prop === 'rotZ' || prop === 'animTime' || layer.type === 'camera' || layer.type === 'light3d')
          ? KeyframeEngine.getValueAtFrame(layer, prop, frame, KeyframeEngine.getDefaultPropValue(layer, prop))
          : (tf[prop] ?? KeyframeEngine.getDefaultPropValue(layer, prop)))
      : 0;
    const kfAtCur = layer ? KeyframeEngine.getKeyframeAtFrame(layer, prop, frame) : null;
    const list = layer ? KeyframeEngine.ensurePropTrack(layer, prop) : [];
    const propFrames = list.map((k) => k.frame);
    const hasPrevPropKf = KeyframeEngine.getPrevKeyframeFrame(propFrames, frame) !== null;
    const hasNextPropKf = KeyframeEngine.getNextKeyframeFrame(propFrames, frame) !== null;
    const activeTabPresetId = this.activeAnimTab === 'in'
      ? layer?.presetInId
      : (this.activeAnimTab === 'out' ? layer?.presetOutId : layer?.presetComboId);
    const hasActiveTabPreset = Boolean(
      canApplyToLayer && activeTabPresetId && KeyframeEngine.getPrimaryPresetProp(layer, this.activeAnimTab)
    );
    const curveFallback = layer ? KeyframeEngine.getSegmentStartKeyframeAtOrBefore(layer, prop, frame) : null;
    const activeCurve = (hasActiveTabPreset && (!kfAtCur || kfAtCur.presetTag === this.activeAnimTab))
      ? KeyframeEngine.getPresetCategoryCurve(layer, this.activeAnimTab, prop)
      : (kfAtCur || curveFallback);
    const previewAnimSpec = (
      this.app._templatePreview?.active &&
      (this.app._templatePreview.spec?.kind === 'animation' || this.app._templatePreview.spec?.kind === 'layerAnimation')
    )
      ? this.app._templatePreview.spec
      : null;
    const previewActivePresetId = previewAnimSpec?.displayPresetId || previewAnimSpec?.presetId || null;
    const activeEasing = previewAnimSpec?.easing || activeCurve?.easing || 'easeInOut';
    const bez = this.getBezierForEasingMode(
      activeEasing,
      previewAnimSpec?.bezier || activeCurve?.bezier || [0.42, 0, 0.58, 1]
    );
    const isBezierPresetMatch = (targetBez) => (
      activeEasing === 'cubicBezier' &&
      Array.isArray(targetBez) &&
      targetBez.length >= 4 &&
      targetBez.every((v, idx) => Math.abs(Number(v) - Number(bez[idx])) < 0.02)
    );
    const assets = motionCards(layer?.type, this.activeAnimTab);
    if (canApplyToLayer) {
      const tab = this.activeAnimTab;
      void syncMotions()?.then(changed => {
        if (!changed || this.activeAnimTab !== tab || layer !== this.app.getSelectedLayer()) return;
        if (motionCards(layer.type, tab).length !== assets.length) this.renderKeyframesPanel();
      });
    }
    const countCards = cat => getAnimationCatalogForLayerType(layer?.type, cat).length + motionCards(layer?.type, cat).length;
    const animItems = getAnimationCatalogForLayerType(layer?.type, this.activeAnimTab);
    const fps = Math.max(1, Number(this.app.project?.fps) || 30);
    const clipLenFrames = layer ? Math.max(2, (layer.endFrame ?? 90) - (layer.startFrame ?? 0)) : 180;
    const tabDurProp = this.activeAnimTab === 'in'
      ? 'presetInDurFrames'
      : (this.activeAnimTab === 'out' ? 'presetOutDurFrames' : 'presetComboDurFrames');
    const savedLayerDur = Number(layer?.[tabDurProp]);
    const defaultTabDur = this.getDefaultAnimDurationFrames(layer, this.activeAnimTab, activeTabPresetId);
    const rawTabDur = (Number.isFinite(savedLayerDur) && savedLayerDur > 0)
      ? savedLayerDur
      : (this.presetDurUserSet?.[this.activeAnimTab] && Number(this.presetDurByTab?.[this.activeAnimTab]) > 0
        ? Number(this.presetDurByTab[this.activeAnimTab])
        : defaultTabDur);
    const effectiveDur = layer
      ? KeyframeEngine.getClampedPresetDuration(layer, this.activeAnimTab, rawTabDur)
      : Math.max(3, Math.min(600, rawTabDur));
    const maxTabDur = layer
      ? Math.max(3, KeyframeEngine.getClampedPresetDuration(layer, this.activeAnimTab, Math.min(600, clipLenFrames)))
      : 180;
    const minTabDur = Math.min(3, maxTabDur);
    const curSecText = (effectiveDur / fps).toFixed(2);

    const matchingBatchLayers = canApplyToLayer && (isTextLayer || isMediaLayer)
      ? (this.app.project?.layers || []).filter((l) => !l.locked && (isTextLayer ? l.type === 'text' : (l.type === 'video' || l.type === 'image')))
      : [];
    const flashDurCls = this._flashAnimDurCard ? 'is-highlight' : '';
    this._flashAnimDurCard = false;

    const isPresetActive = (id) => Boolean(layer && (
      layer.presetInId === id || layer.presetOutId === id || layer.presetComboId === id || layer.activePresetId === id
    ));
    const activePresetChips = layer ? [
      layer.presetInId ? { cat: 'in', label: `In: ${getPresetLabel(layer.presetInId)}` } : null,
      layer.presetComboId ? { cat: 'combo', label: `Loop: ${getPresetLabel(layer.presetComboId)}` } : null,
      layer.presetOutId ? { cat: 'out', label: `Out: ${getPresetLabel(layer.presetOutId)}` } : null
    ].filter(Boolean) : [];
    const copiedGroup = this.app.timelineView?.copiedKfGroup;
    const TEXT_UNIT_OPTIONS = [
      { id: 'sentence', label: '1 Kalimat', short: '1 Kalimat', icon: 'bi-text-paragraph' },
      { id: 'char', label: 'Per Huruf', short: '1 Huruf', icon: 'bi-type' },
      { id: 'word', label: 'Per Kata', short: '1 Kata', icon: 'bi-fonts' },
      { id: 'line', label: 'Per Baris', short: '1 Baris', icon: 'bi-text-left' },
      { id: 'wave', label: 'Gelombang', short: 'Gelombang', icon: 'bi-water' }
    ];
    const normalizeTextUnit = (u) => (TEXT_UNIT_OPTIONS.some((o) => o.id === u) ? u : 'sentence');
    const getUnitMeta = (u) => TEXT_UNIT_OPTIONS.find((o) => o.id === u) || TEXT_UNIT_OPTIONS[0];
    const currentLayerTextUnit = normalizeTextUnit(layer?.textAnimUnit);
    const getTileTextUnit = () => (isTextLayer ? currentLayerTextUnit : 'sentence');
    const renderTextChipInnerHtml = (animItem, unit) => {
      if (unit === 'char') {
        return `<div class="mf-anim-text-chip is-char-mode" style="color:#ffffff;">${['T', 'e', 'k', 's'].map((ch, idx) => `<span class="mf-anim-char ${animItem.animClass}" style="animation-delay:${(idx * 0.09).toFixed(2)}s;">${ch}</span>`).join('')}</div>`;
      }
      if (unit === 'wave') {
        return `<div class="mf-anim-text-chip is-char-mode" style="color:var(--mf-accent);">${['G', 'e', 'l', 'o', 'm'].map((ch, idx) => `<span class="mf-anim-char mf-anim-float-bob" style="animation-delay:${(idx * 0.11).toFixed(2)}s;">${ch}</span>`).join('')}</div>`;
      }
      if (unit === 'word') {
        return `<div class="mf-anim-text-chip is-char-mode" style="color:#ffffff;gap:4px;font-size:0.78rem;">${['Kata', 'Satu'].map((w, idx) => `<span class="mf-anim-char ${animItem.animClass}" style="animation-delay:${(idx * 0.16).toFixed(2)}s;">${w}</span>`).join('')}</div>`;
      }
      if (unit === 'line') {
        return `<div class="mf-anim-text-chip is-char-mode flex-column" style="color:#ffffff;gap:1px;font-size:0.68rem;">${['Baris 1', 'Baris 2'].map((ln, idx) => `<span class="mf-anim-char ${animItem.animClass}" style="animation-delay:${(idx * 0.18).toFixed(2)}s;">${ln}</span>`).join('')}</div>`;
      }
      return `<div class="mf-anim-text-chip ${animItem.animClass}" style="color:#ffffff;">Teks</div>`;
    };

    const beatCount = Array.isArray(this.app.project?.beatMarkers) ? this.app.project.beatMarkers.length : 0;
    const bs = layer?.beatSync || { enabled: false, mode: 'pulse', intensity: 0.75, decayFrames: 10, triggerEvery: 1 };
    const beatSyncModes = [
      { id: 'pulse', label: 'Pulse' },
      { id: 'bounceY', label: 'Pantul Y' },
      { id: 'swing', label: 'Ayun' },
      { id: 'flash', label: 'Kilau' },
      { id: 'zoomKick', label: 'Zoom' },
      { id: 'combo', label: 'Combo' }
    ];

    this.setBodyHtmlPreservingScroll(body, `
      <div class="mf-anim-browser-wrap mb-2">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <div class="d-flex align-items-center gap-1 flex-wrap">
            <div class="btn-group btn-group-sm mf-hscroll-tabs" role="group" data-scroll-key="kf_anim_tabs">
              <button type="button" class="btn ${this.activeAnimTab === 'in' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-anim-tab="in">In (${countCards('in')})</button>
              <button type="button" class="btn ${this.activeAnimTab === 'combo' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-anim-tab="combo">Loop (${countCards('combo')})</button>
              <button type="button" class="btn ${this.activeAnimTab === 'out' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-anim-tab="out">Out (${countCards('out')})</button>
            </div>
            ${isTextLayer ? `
              <select id="selTextAnimUnit" class="form-select form-select-sm bg-dark text-light border-secondary-subtle" style="width:auto;min-width:96px;font-size:0.72rem;padding-top:0.2rem;padding-bottom:0.2rem;" aria-label="Unit Teks" title="Unit Teks">
                ${TEXT_UNIT_OPTIONS.map((uo) => `<option value="${uo.id}" ${currentLayerTextUnit === uo.id ? 'selected' : ''}>${uo.label}</option>`).join('')}
              </select>
            ` : ''}
          </div>
          <div class="d-flex align-items-center gap-1">
            ${isMediaLayer && this.app?.canUseTransitions?.() ? `
              <button type="button" id="btnJumpToTransitions" class="btn btn-xs btn-outline-info py-1 px-2" title="Buka Transisi antar klip Video/Gambar">
                <i class="bi bi-intersect me-1"></i>Transisi Antar Klip
              </button>
            ` : ''}
            ${canApplyToLayer && activeTabPresetId && matchingBatchLayers.length >= 2 ? `
              <button type="button" id="btnApplyAnimAll" class="btn btn-xs btn-outline-info py-1 px-2" title="Terapkan preset ${this.activeAnimTab === 'combo' ? 'LOOP' : this.activeAnimTab.toUpperCase()} ini ke semua item sejenis">
                <i class="bi bi-layers me-1"></i>Ke Semua (${matchingBatchLayers.length})
              </button>
            ` : ''}
          </div>
        </div>

        <div class="small text-secondary mb-2" style="font-size:0.7rem;">
          <i class="bi ${isTextLayer ? 'bi-type text-primary' : 'bi-play-circle text-info'} me-1"></i>${
            isTextLayer
              ? `<strong>Animation</strong> — pilih mode <strong>1 Kalimat / Per Huruf / Per Kata / Per Baris / Gelombang</strong>, lalu klik preset untuk menerapkan ke <strong>${this.esc(layer.name)}</strong>.`
              : isMediaLayer
                ? `<strong>Animation</strong> — menganimasikan item <strong>${this.esc(layer.name)}</strong>. Klik preset untuk langsung menerapkan &amp; preview.`
                : canApplyToLayer
                  ? `Klik preset untuk langsung menerapkan &amp; preview animation ke <strong>${this.esc(layer.name)}</strong>.`
                  : 'Klik kartu untuk <strong>preview</strong> animation, atau pilih item video, gambar, teks, stiker, atau shape di timeline terlebih dahulu.'
          }
        </div>

        ${assets.length ? `<div class="lk-motion-hint" role="status" aria-live="polite">Lukris Assets · ${assets.length} GIF · Ketuk untuk menerapkan</div>` : ''}
        <div class="mf-tile-grid mf-anim-tile-grid mb-2">
          ${canApplyToLayer ? `
            <div role="button" tabindex="0" class="mf-preview-tile ${!activeTabPresetId ? 'active' : ''}" data-clear-tile="${this.activeAnimTab}" aria-label="None (${this.activeAnimTab === 'combo' ? 'loop' : this.activeAnimTab})">
              <div class="mf-tile-stage">
                <i class="bi bi-slash-circle text-secondary fs-5"></i>
              </div>
              ${this._renderCardMetaHtml('Reset', 'None')}
            </div>
          ` : ''}
          ${assets.map(p => motionCard(p, activeTabPresetId, label => this.esc(label))).join('')}
          ${animItems.map((a) => {
            const tileUnit = getTileTextUnit();
            const animCatLabel = a.multiStage ? 'Multi' : (a.target === 'text' ? (a.cat === 'combo' ? 'Loop' : 'Teks') : (a.cat === 'in' ? 'In' : a.cat === 'out' ? 'Out' : 'Loop'));
            return `
            <div role="button" tabindex="0" class="mf-preview-tile ${isPresetActive(a.id) ? 'active' : ''} ${previewActivePresetId === a.id ? 'is-previewing' : ''}" data-anim-preview="${a.id}" aria-label="Terapkan ${a.label}">
              <div class="mf-tile-stage ${isTextLayer ? 'mf-anim-text-stage' : ''}">
                ${isTextLayer
                  ? renderTextChipInnerHtml(a, tileUnit)
                  : `<div class="mf-anim-clip-chip ${a.animClass}" style="background:linear-gradient(135deg, ${a.color}, #2563eb);"><i class="bi bi-image-fill"></i></div>`
                }
                ${this._renderTileOverlaysHtml('animation', a.id, { isPro: false })}
              </div>
              ${this._renderCardMetaHtml(animCatLabel, a.label)}
            </div>
          `;
          }).join('')}
        </div>

        <div id="animDurCard" class="mf-anim-dur-card is-sticky py-1 px-2 ${flashDurCls} ${activeTabPresetId ? '' : 'd-none'}">
          <div class="mf-slider-head mb-1">
            <span class="small fw-semibold text-info text-truncate" style="font-size:0.72rem;">
              <i class="bi bi-stopwatch me-1"></i>Durasi ${this.activeAnimTab === 'combo' ? 'LOOP' : this.activeAnimTab.toUpperCase()}${activeTabPresetId ? ` • ${this.esc(getPresetLabel(activeTabPresetId))}` : ''}
            </span>
            <div class="mf-slider-head-right">
              <span id="lblPresetDurSec" class="badge text-bg-dark border border-info-subtle font-monospace" style="font-size:0.66rem;">${curSecText}s</span>
              <input id="presetDurFrames" type="number" min="${minTabDur}" max="${maxTabDur}" value="${effectiveDur}" class="form-control form-control-sm text-center px-1" style="width:52px;" title="Durasi dalam frame" />
              <span class="small text-secondary" style="font-size:0.66rem;">f</span>
              ${this._sliderInfoBtnHtml('Durasi Animasi', 'Mengatur berapa lama animasi masuk (In), loop di tengah, atau keluar (Out) berjalan pada klip.')}
            </div>
          </div>
          <div class="d-flex align-items-center gap-1">
            <button type="button" id="btnAnimDurMinus" class="btn btn-xs btn-outline-secondary px-2" title="Kurangi 0.1 detik">-0.1s</button>
            <input id="presetDurRange" type="range" class="form-range flex-grow-1 mx-1" min="${minTabDur}" max="${maxTabDur}" step="1" value="${effectiveDur}" />
            <button type="button" id="btnAnimDurPlus" class="btn btn-xs btn-outline-secondary px-2" title="Tambah 0.1 detik">+0.1s</button>
          </div>
        </div>

        ${canApplyToLayer ? `
          <div id="beatSyncCard" class="p-2 rounded-2 bg-dark border ${bs.enabled ? 'border-warning-subtle' : 'border-secondary-subtle'} mt-2">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="chkBeatSyncEnabled" ${bs.enabled ? 'checked' : ''} />
                <label class="form-check-label small fw-semibold text-warning" for="chkBeatSyncEnabled">
                  <i class="bi bi-music-note-beamed me-1"></i>Beat Sync
                </label>
              </div>
              <div class="d-flex align-items-center gap-1">
                <span class="badge text-bg-dark border border-warning-subtle" style="font-size:0.62rem;">${beatCount} beat</span>
                <button type="button" id="btnBeatSyncAutoDetect" class="btn btn-xs btn-outline-warning py-0 px-2" title="Deteksi ketukan dari audio timeline secara otomatis">
                  <i class="bi bi-activity me-1"></i>${beatCount > 0 ? 'Deteksi Ulang' : 'Deteksi Beat Audio'}
                </button>
              </div>
            </div>
            <div class="small text-secondary mb-2" style="font-size:0.66rem;">
              ${beatCount > 0
                ? 'Skala, posisi, ayunan, atau kilau klip otomatis memantul mengikuti ketukan musik.'
                : 'Belum ada marker beat — tekan <strong>Deteksi Beat Audio</strong> atau tombol <strong>Beat</strong> di toolbar.'}
            </div>
            ${bs.enabled ? `
              <div class="d-flex flex-wrap gap-1 mb-2">
                ${beatSyncModes.map((m) => `
                  <button type="button" class="btn btn-xs ${(bs.mode || 'pulse') === m.id ? 'btn-warning text-dark fw-semibold' : 'btn-outline-secondary'} py-0 px-2" data-beatsync-mode="${m.id}">${m.label}</button>
                `).join('')}
              </div>
              <div class="row g-2 align-items-center">
                <div class="col-6">
                  <div class="d-flex justify-content-between small text-secondary" style="font-size:0.65rem;">
                    <span>Intensitas</span>
                    <span id="lblBeatSyncInt">${Math.round((bs.intensity ?? 0.75) * 100)}%</span>
                  </div>
                  <input id="rngBeatSyncInt" type="range" class="form-range" min="0.15" max="2.0" step="0.05" value="${bs.intensity ?? 0.75}" />
                </div>
                <div class="col-6">
                  <div class="d-flex justify-content-between small text-secondary" style="font-size:0.65rem;">
                    <span>Redaman</span>
                    <span id="lblBeatSyncDecay">${bs.decayFrames ?? 10}f</span>
                  </div>
                  <input id="rngBeatSyncDecay" type="range" class="form-range" min="3" max="28" step="1" value="${bs.decayFrames ?? 10}" />
                </div>
              </div>
              <div class="d-flex align-items-center justify-content-between gap-1 mt-1">
                <span class="small text-secondary" style="font-size:0.65rem;">Pemicu Ketukan:</span>
                <div class="btn-group btn-group-xs">
                  ${[1, 2, 4].map((stepN) => `
                    <button type="button" class="btn btn-xs ${(bs.triggerEvery || 1) === stepN ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}" data-beatsync-every="${stepN}">Tiap ${stepN} Beat</button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        ` : ''}
      </div>

      ${layer ? `
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 px-2 py-1 rounded-2 bg-dark border border-secondary-subtle">
          <div class="d-flex flex-wrap align-items-center gap-1">
            <span class="small text-secondary" style="font-size:0.68rem;"><i class="bi bi-diamond-fill text-info me-1"></i>${isTextLayer ? 'Animation Text aktif' : 'Preset = Keyframe siap pakai'}</span>
            ${activePresetChips.map((c) => `
              <span class="badge text-bg-dark border border-info-subtle d-inline-flex align-items-center gap-1">
                <span>${this.esc(c.label)}</span>
                <button type="button" class="btn-close btn-close-white" style="font-size:0.45rem;" data-clear-preset-cat="${c.cat}" aria-label="Hapus preset ${c.cat}"></button>
              </span>
            `).join('')}
          </div>
          ${!isTextLayer ? `
            <button type="button" id="btnRevealKfLanes" class="btn btn-sm btn-outline-info py-0 px-2" style="font-size:0.7rem;">
              <i class="bi bi-sliders2 me-1"></i>Lane Timeline
            </button>
          ` : ''}
        </div>

        ${selectedKfs.length > 1 ? `
          <div class="mb-2 px-2 py-2 rounded-2 bg-dark border border-info-subtle">
            <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
              <span class="small text-info fw-semibold"><i class="bi bi-ui-checks me-1"></i>${selectedKfs.length} Keyframe Dipilih (Multi-Select)</span>
              <div class="d-flex gap-1">
                <button id="btnBatchKfShiftLeft" type="button" class="btn btn-xs btn-outline-light" title="Geser -5 Frame">-5f</button>
                <button id="btnBatchKfShiftRight" type="button" class="btn btn-xs btn-outline-light" title="Geser +5 Frame">+5f</button>
                <button id="btnBatchKfCopy" type="button" class="btn btn-xs btn-outline-info" title="Copy Semua Terpilih"><i class="bi bi-clipboard"></i></button>
                <button id="btnBatchKfDelete" type="button" class="btn btn-xs btn-outline-danger" title="Hapus Semua Terpilih"><i class="bi bi-trash3"></i></button>
              </div>
            </div>
            <div class="small text-secondary" style="font-size:0.66rem;">Ubah Interpolasi / Kurva di bawah untuk menerapkan serentak ke ${selectedKfs.length} keyframe.</div>
          </div>
        ` : ''}

        <hr class="border-secondary-subtle my-2" />
        <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
          <div class="small text-info fw-semibold"><i class="bi bi-diamond-half me-1"></i>Keyframe Interpolation (${prop})</div>
          <div class="btn-group btn-group-xs">
            ${copiedGroup?.items?.length ? `<button id="btnPasteMultiKf" type="button" class="btn btn-xs btn-outline-info me-1" title="Paste ${copiedGroup.items.length} KF di F${frame}"><i class="bi bi-clipboard-check me-1"></i>Paste ${copiedGroup.items.length} KF</button>` : ''}
            <button id="btnPanelPrevKf" type="button" class="btn btn-xs btn-outline-secondary" ${hasPrevPropKf ? '' : 'disabled'} title="Keyframe Sebelumnya"><i class="bi bi-caret-left-fill"></i></button>
            <button id="btnPanelNextKf" type="button" class="btn btn-xs btn-outline-secondary" ${hasNextPropKf ? '' : 'disabled'} title="Keyframe Berikutnya"><i class="bi bi-caret-right-fill"></i></button>
          </div>
        </div>
        <div class="row g-2 mb-2 align-items-end">
          <div class="col-5">
            <label class="form-label small text-secondary mb-0">Property</label>
            <select id="kfPropSel" class="form-select form-select-sm">
              ${propList.map((p) => `<option value="${p.key}" ${p.key === prop ? 'selected' : ''}>${p.label}</option>`).join('')}
            </select>
          </div>
          <div class="col-4">
            <label class="form-label small text-secondary mb-0">Val @ F${frame}</label>
            ${isColorProp
              ? `<input id="kfValInp" type="color" class="form-control form-control-color form-control-sm w-100" value="${normalizeHexColor(String(curVal), '#ffffff')}" />`
              : `<input id="kfValInp" type="number" step="${propMeta?.step ?? 0.1}" class="form-control form-control-sm" value="${Number(Number(curVal).toFixed(2))}" />`
            }
          </div>
          <div class="col-3 d-flex gap-1">
            <button id="btnAddSetKf" class="btn btn-sm mf-btn-accent flex-grow-1" title="Set Keyframe"><i class="bi bi-diamond-fill"></i></button>
            <button id="btnCopyKf" class="btn btn-sm btn-outline-light" title="Copy Keyframe" ${kfAtCur ? '' : 'disabled'}><i class="bi bi-clipboard"></i></button>
            <button id="btnPasteKf" class="btn btn-sm btn-outline-info" title="Paste Keyframe" ${this.copiedKeyframe ? '' : 'disabled'}><i class="bi bi-clipboard-check"></i></button>
          </div>
        </div>

        <div class="mf-ease-editor-card mb-2">
          <div class="d-flex flex-wrap align-items-center justify-content-between gap-1 mb-2">
            <span class="small fw-semibold text-info"><i class="bi bi-bezier2 me-1"></i>Ease Curve Editor</span>
            <span id="lblEaseReadout" class="badge text-bg-dark border border-info-subtle font-monospace" style="font-size:0.62rem;">
              ${activeEasing === 'cubicBezier' ? `cubic-bezier(${bez.map((n) => Number(n).toFixed(2)).join(', ')})` : activeEasing}
            </span>
          </div>
          <div class="mb-2">
            <div class="small text-secondary mb-1" style="font-size:0.65rem;">Template Kurva (${6 + CUBIC_BEZIER_PRESETS.length})</div>
            <div class="mf-ease-template-strip" data-scroll-key="kf_ease_templates">
              ${[
                { id: 'linear', lbl: 'Linear' },
                { id: 'easeIn', lbl: 'Ease In' },
                { id: 'easeOut', lbl: 'Ease Out' },
                { id: 'easeInOut', lbl: 'In-Out' },
                { id: 'spring', lbl: 'Spring' },
                { id: 'hold', lbl: 'Hold' }
              ].map((mc) => `
                <button type="button" class="mf-ease-template-card ${activeEasing === mc.id ? 'active' : ''}" data-ease-mode-chip="${mc.id}" title="${mc.lbl}">
                  ${this.buildEaseCurveThumbSvg(mc.id, this.getBezierForEasingMode(mc.id))}
                  <span class="mf-ease-thumb-label">${mc.lbl}</span>
                </button>
              `).join('')}
              ${CUBIC_BEZIER_PRESETS.map((bp) => `
                <button type="button" class="mf-ease-template-card ${isBezierPresetMatch(bp.bezier) ? 'active' : ''}" data-bezier-preset="${bp.id}" title="${bp.label}">
                  ${this.buildEaseCurveThumbSvg('cubicBezier', bp.bezier)}
                  <span class="mf-ease-thumb-label">${bp.label}</span>
                </button>
              `).join('')}
            </div>
          </div>
          <div class="row g-2 align-items-start">
            <div class="col-6">
              <label class="form-label small text-secondary mb-0">Curve Mode</label>
              <select id="kfEasingSel" class="form-select form-select-sm mb-2">
                ${EASING_TYPES.map((e) => `<option value="${e.key}" ${e.key === activeEasing ? 'selected' : ''}>${e.label}</option>`).join('')}
              </select>
              <div id="kfBezierWrap">
                <label class="form-label small text-secondary mb-0" style="font-size:0.66rem;">Handles (x1, y1, x2, y2)</label>
                <div class="input-group input-group-sm">
                  <input id="bzX1" type="number" min="0" max="1" step="0.05" class="form-control px-1" value="${bez[0]}" />
                  <input id="bzY1" type="number" min="-0.5" max="1.5" step="0.05" class="form-control px-1" value="${bez[1]}" />
                  <input id="bzX2" type="number" min="0" max="1" step="0.05" class="form-control px-1" value="${bez[2]}" />
                  <input id="bzY2" type="number" min="-0.5" max="1.5" step="0.05" class="form-control px-1" value="${bez[3]}" />
                </div>
              </div>
            </div>
            <div class="col-6" id="kfBezierGraphWrap">
              <svg id="svgBezier" viewBox="0 0 180 140" class="mf-bezier-svg"></svg>
              <div class="mf-ease-preview-track" title="Live Curve Motion Preview">
                <div id="easePreviewBall" class="mf-ease-preview-ball"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="d-flex flex-wrap gap-1">
          ${(() => {
            const visibleList = isTextLayer ? list.filter((k) => !k.presetTag) : list;
            if (visibleList.length === 0) {
              return `<span class="small text-secondary">${isTextLayer ? 'Animasi teks diatur langsung melalui panel Animation.' : 'Klik kartu preset di atas untuk menerapkan animasi atau tambah keyframe manual.'}</span>`;
            }
            return visibleList.map((k) => {
              const valLabel = isColorProp
                ? `<span class="rounded-1 border border-light-subtle" style="display:inline-block;width:9px;height:9px;background:${normalizeHexColor(String(k.value), '#ffffff')};"></span> ${normalizeHexColor(String(k.value), '#ffffff')}`
                : Number(Number(k.value).toFixed(2));
              return `
                <div class="badge ${k.frame === frame ? 'text-bg-info' : 'text-bg-dark border border-secondary-subtle'} d-inline-flex align-items-center gap-1 py-1 px-2">
                  <span class="cursor-pointer d-inline-flex align-items-center gap-1" data-kf-jump="${k.frame}">F${k.frame}: ${valLabel} (${k.easing})</span>
                  <button class="btn-close btn-close-white ms-1" style="font-size:0.5rem;" data-kf-del="${k.id}" aria-label="Delete Keyframe"></button>
                </div>
              `;
            }).join('');
          })()}
        </div>
      ` : ''}
    `);

    if (layer) {
      this.drawBezierGraph(body.querySelector('#svgBezier'), bez, kfAtCur, body, layer, prop, frame, curVal, activeEasing);
    }

    body.querySelector('#btnJumpToTransitions')?.addEventListener('click', () => {
      this.app.stopTemplateLivePreview();
      this.app.hideOpenSheets();
      this.app.openTransitionsSheet({ layerId: layer.id });
    });

    const switchAnimTab = (nextTab) => {
      this._motionIntent = null;
      this.app.stopTemplateLivePreview({ skipRender: true });
      this.activeAnimTab = nextTab;
      this.app.renderPreview();
      this.renderKeyframesPanel();
    };

    body.querySelectorAll('[data-anim-tab]').forEach((btn) => {
      btn.onclick = () => switchAnimTab(btn.dataset.animTab);
    });

    const durRangeEl = body.querySelector('#presetDurRange');
    const durNumEl = body.querySelector('#presetDurFrames');
    const durSecLbl = body.querySelector('#lblPresetDurSec');
    const syncDurationControlsUI = (framesVal) => {
      if (durRangeEl) durRangeEl.value = String(framesVal);
      if (durNumEl) durNumEl.value = String(framesVal);
      if (durSecLbl) durSecLbl.textContent = `${(framesVal / fps).toFixed(2)}s`;
    };

    const applyTabDuration = (rawVal, { live = false } = {}) => {
      const clamped = layer
        ? KeyframeEngine.getClampedPresetDuration(layer, this.activeAnimTab, rawVal)
        : Math.max(minTabDur, Math.min(maxTabDur, Math.round(Number(rawVal) || defaultTabDur)));
      if (!this.presetDurByTab) this.presetDurByTab = { in: null, out: null, combo: null };
      if (!this.presetDurUserSet) this.presetDurUserSet = { in: false, out: false, combo: false };
      this.presetDurByTab[this.activeAnimTab] = clamped;
      this.presetDurUserSet[this.activeAnimTab] = true;
      syncDurationControlsUI(clamped);
      const previewingTile = body.querySelector('[data-anim-preview].is-previewing');
      if (previewingTile && !live) {
        this.app.startTemplateLivePreview({
          kind: 'animation',
          presetId: previewingTile.dataset.animPreview,
          durationFrames: clamped,
          layerId: canApplyToLayer ? layer.id : null
        });
      }
      let lastLiveTlRefreshMs = 0;
      if (canApplyToLayer && activeTabPresetId) {
        const prevCurve = KeyframeEngine.getPresetCategoryCurve(layer, this.activeAnimTab, prop);
        if (live) {
          KeyframeEngine.applyPreset(layer, activeTabPresetId, this.app.project.width, this.app.project.height, clamped);
          if (prevCurve) {
            KeyframeEngine.setPresetCategoryCurve(layer, this.activeAnimTab, prevCurve.easing, prevCurve.bezier);
          }
          this.app.renderer?.invalidateNativeStaticScene?.();
          this.app.renderer?.invalidateNativeBakedChunk?.();
          if (this.app) this.app._lastNativeSceneJsonSent = '';
          this.app.renderPreview();
          const nowMs = performance.now();
          if (nowMs - lastLiveTlRefreshMs > 90) {
            lastLiveTlRefreshMs = nowMs;
            this.app.refreshTimelineOnly();
          }
        } else {
          this.app.mutateProject(() => {
            KeyframeEngine.applyPreset(layer, activeTabPresetId, this.app.project.width, this.app.project.height, clamped);
            if (prevCurve) {
              KeyframeEngine.setPresetCategoryCurve(layer, this.activeAnimTab, prevCurve.easing, prevCurve.bezier);
            }
          }, { preserveTemplatePreview: true });
          this.app.startTemplateLivePreview({
            kind: 'layerAnimation',
            category: this.activeAnimTab,
            layerId: layer.id,
            durationFrames: clamped
          });
        }
      }
      return clamped;
    };

    let sliderUndoPushed = false;
    durRangeEl?.addEventListener('input', (e) => {
      if (canApplyToLayer && activeTabPresetId && !sliderUndoPushed) {
        this.app.pushUndo();
        sliderUndoPushed = true;
      }
      applyTabDuration(Number(e.target.value), { live: true });
    });
    durRangeEl?.addEventListener('change', (e) => {
      const clamped = applyTabDuration(Number(e.target.value), { live: sliderUndoPushed });
      if (sliderUndoPushed) {
        sliderUndoPushed = false;
        this.app.refreshTimelineOnly();
        this.app.scheduleAutosave();
        this.renderKeyframesPanel();
      } else if (canApplyToLayer && activeTabPresetId) {
        this.app.showToast(`Durasi ${this.activeAnimTab.toUpperCase()}: ${(clamped / fps).toFixed(2)}s`);
      }
    });
    durNumEl?.addEventListener('change', (e) => {
      const clamped = applyTabDuration(Number(e.target.value), { live: false });
      if (canApplyToLayer && activeTabPresetId) {
        this.app.showToast(`Durasi ${this.activeAnimTab.toUpperCase()}: ${(clamped / fps).toFixed(2)}s`);
      }
    });
    const stepFrames = Math.max(1, Math.round(fps * 0.1));
    body.querySelector('#btnAnimDurMinus')?.addEventListener('click', () => {
      const curF = Number(body.querySelector('#presetDurFrames')?.value) || effectiveDur;
      const clamped = applyTabDuration(Math.max(minTabDur, curF - stepFrames), { live: false });
      if (canApplyToLayer && activeTabPresetId) {
        this.app.showToast(`Durasi ${this.activeAnimTab.toUpperCase()}: ${(clamped / fps).toFixed(2)}s`);
      }
    });
    body.querySelector('#btnAnimDurPlus')?.addEventListener('click', () => {
      const curF = Number(body.querySelector('#presetDurFrames')?.value) || effectiveDur;
      const clamped = applyTabDuration(Math.min(maxTabDur, curF + stepFrames), { live: false });
      if (canApplyToLayer && activeTabPresetId) {
        this.app.showToast(`Durasi ${this.activeAnimTab.toUpperCase()}: ${(clamped / fps).toFixed(2)}s`);
      }
    });

    body.querySelector('#btnApplyAnimAll')?.addEventListener('click', () => {
      if (!canApplyToLayer || !activeTabPresetId || matchingBatchLayers.length < 2) return;
      this.app.stopTemplateLivePreview({ skipRender: true });
      const durF = Number(body.querySelector('#presetDurFrames')?.value) || effectiveDur || 24;
      const count = matchingBatchLayers.length;
      this.app.mutateProject(() => {
        KeyframeEngine.applyBatchPreset(
          matchingBatchLayers,
          activeTabPresetId,
          this.app.project.width,
          this.app.project.height,
          durF,
          this.activeAnimTab
        );
      });
      this.app.showToast(`"${getPresetLabel(activeTabPresetId)}" diterapkan ke ${count} item`);
    });

    body.querySelectorAll('[data-clear-tile]').forEach((tile) => {
      tile.onclick = () => {
        if (!canApplyToLayer) return;
        this.app.stopTemplateLivePreview({ skipRender: true });
        const cat = tile.dataset.clearTile;
        if (cat === 'out') layer._userClearedOut = true;
        body.querySelector('#animDurCard')?.classList.add('d-none');
        this.app.mutateProject(() => {
          KeyframeEngine.clearPresetCategory(layer, cat);
        });
        this.app.showToast(`Animation ${cat.toUpperCase()} dihapus`);
      };
    });

    if (layer) {
      const revealBtn = body.querySelector('#btnRevealKfLanes');
      if (revealBtn) {
        revealBtn.onclick = () => {
          layer.kfExpanded = true;
          this.app.scheduleAutosave();
          this.app.refreshTimelineOnly();
          this.app.hideOpenSheets();
        };
      }

      body.querySelector('#btnBatchKfShiftLeft')?.addEventListener('click', () => {
        this.app.moveSelectedKeyframesAction(selectedKfs, -5);
      });
      body.querySelector('#btnBatchKfShiftRight')?.addEventListener('click', () => {
        this.app.moveSelectedKeyframesAction(selectedKfs, 5);
      });
      body.querySelector('#btnBatchKfCopy')?.addEventListener('click', () => {
        const clip = KeyframeEngine.cloneKeyframesForClipboard(this.app.project, selectedKfs);
        if (clip && this.app.timelineView) {
          this.app.timelineView.copiedKfGroup = clip;
          this.app.showToast(`${clip.items.length} keyframe disalin`);
          this.renderKeyframesPanel();
        }
      });
      body.querySelector('#btnBatchKfDelete')?.addEventListener('click', () => {
        this.app.deleteSelectedKeyframesAction(selectedKfs);
      });
      body.querySelector('#btnPasteMultiKf')?.addEventListener('click', () => {
        if (copiedGroup) this.app.pasteCopiedKeyframesAction(copiedGroup, frame, layer.id);
      });

      body.querySelectorAll('[data-clear-preset-cat]').forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const cat = btn.dataset.clearPresetCat;
          if (cat === 'out') layer._userClearedOut = true;
          this.app.mutateProject(() => {
            KeyframeEngine.clearPresetCategory(layer, cat);
          });
          this.app.showToast(`Animation ${cat.toUpperCase()} dihapus`);
        };
      });

      body.querySelector('#kfPropSel').onchange = (e) => {
        this.selectedKfProp = e.target.value;
        this.renderKeyframesPanel();
      };

      body.querySelector('#btnPanelPrevKf')?.addEventListener('click', () => {
        const target = KeyframeEngine.getPrevKeyframeFrame(propFrames, frame);
        if (target !== null) this.app.seekToFrame(target);
      });
      body.querySelector('#btnPanelNextKf')?.addEventListener('click', () => {
        const target = KeyframeEngine.getNextKeyframeFrame(propFrames, frame);
        if (target !== null) this.app.seekToFrame(target);
      });

      const parseBezInput = (sel, fallback, min, max) => {
        const raw = Number(body.querySelector(sel)?.value);
        return Number.isFinite(raw) ? Math.max(min, Math.min(max, raw)) : fallback;
      };
      const applyCurveEdit = (nextEasing, nextBezRaw = bez, toastMsg = null) => {
        const nextBez = this.getBezierForEasingMode(nextEasing, nextBezRaw);
        ['#bzX1', '#bzY1', '#bzX2', '#bzY2'].forEach((s, idx) => {
          const inp = body.querySelector(s);
          if (inp) inp.value = nextBez[idx];
        });
        const selEl = body.querySelector('#kfEasingSel');
        if (selEl) selEl.value = nextEasing;

        const curSpec = this.app._templatePreview?.active ? this.app._templatePreview.spec : null;
        if (selectedKfs.length > 1) {
          this.app.setSelectedKeyframesEasingAction(
            selectedKfs,
            nextEasing,
            nextBez,
            { preserveTemplatePreview: Boolean(curSpec || hasActiveTabPreset) }
          );
          if (hasActiveTabPreset) {
            this.app.startTemplateLivePreview({
              kind: 'layerAnimation',
              category: this.activeAnimTab,
              layerId: layer.id,
              durationFrames: effectiveDur
            });
          }
        } else if (curSpec?.kind === 'animation' && curSpec.presetId && !hasActiveTabPreset) {
          const durF = Number(body.querySelector('#presetDurFrames')?.value) || effectiveDur || 24;
          this.app.startTemplateLivePreview({
            ...curSpec,
            durationFrames: durF,
            easing: nextEasing,
            bezier: nextBez
          });
          this.renderKeyframesPanel();
        } else if (hasActiveTabPreset && (!kfAtCur || kfAtCur.presetTag === this.activeAnimTab)) {
          this.app.mutateProject(() => {
            KeyframeEngine.setPresetCategoryCurve(layer, this.activeAnimTab, nextEasing, nextBez);
            if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.app.project, layer);
          }, { preserveTemplatePreview: true });
          this.app.startTemplateLivePreview({
            kind: 'layerAnimation',
            category: this.activeAnimTab,
            layerId: layer.id,
            durationFrames: effectiveDur
          });
        } else {
          const targetKf = kfAtCur || KeyframeEngine.getSegmentStartKeyframeAtOrBefore(layer, prop, frame);
          this.app.mutateProject(() => {
            if (targetKf) {
              targetKf.easing = nextEasing;
              targetKf.bezier = [...nextBez];
            } else {
              KeyframeEngine.setKeyframe(layer, prop, frame, curVal, nextEasing, nextBez);
            }
            if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.app.project, layer);
          }, { preserveTemplatePreview: Boolean(curSpec) });
          if (curSpec?.kind === 'animation' && curSpec.presetId) {
            const durF = Number(body.querySelector('#presetDurFrames')?.value) || effectiveDur || 24;
            this.app.startTemplateLivePreview({
              ...curSpec,
              durationFrames: durF,
              easing: nextEasing,
              bezier: nextBez
            });
          } else if (curSpec?.kind === 'layerAnimation') {
            this.app.startTemplateLivePreview(curSpec);
          }
        }
        if (toastMsg) this.app.showToast(toastMsg);
      };
      this._activeCurveCommitFn = applyCurveEdit;

      body.querySelector('#btnAddSetKf').onclick = () => {
        const rawVal = body.querySelector('#kfValInp').value;
        const val = isColorProp ? normalizeHexColor(String(rawVal), '#ffffff') : Number(rawVal);
        const easing = body.querySelector('#kfEasingSel').value;
        const bezVal = [
          parseBezInput('#bzX1', 0.42, 0, 1),
          parseBezInput('#bzY1', 0, -0.5, 1.5),
          parseBezInput('#bzX2', 0.58, 0, 1),
          parseBezInput('#bzY2', 1, -0.5, 1.5)
        ];
        this.app.mutateProject(() => {
          KeyframeEngine.setKeyframe(layer, prop, frame, val, easing, bezVal);
          if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.app.project, layer);
        });
      };

      body.querySelector('#kfEasingSel').onchange = (e) => {
        const easing = e.target.value;
        const mappedBez = this.getBezierForEasingMode(easing, bez);
        applyCurveEdit(easing, mappedBez);
      };

      body.querySelectorAll('[data-ease-mode-chip]').forEach((btn) => {
        btn.onclick = () => {
          const easing = btn.dataset.easeModeChip;
          const mappedBez = this.getBezierForEasingMode(easing, bez);
          applyCurveEdit(easing, mappedBez);
        };
      });

      body.querySelectorAll('[data-bezier-preset]').forEach((btn) => {
        btn.onclick = () => {
          const spec = CUBIC_BEZIER_PRESETS.find((p) => p.id === btn.dataset.bezierPreset);
          if (!spec) return;
          applyCurveEdit('cubicBezier', spec.bezier, `Kurva: ${spec.label}`);
        };
      });

      ['#bzX1', '#bzY1', '#bzX2', '#bzY2'].forEach((sel, idx) => {
        const inp = body.querySelector(sel);
        if (!inp) return;
        inp.onchange = (e) => {
          const rawVal = Number(e.target.value);
          const fallback = [0.42, 0, 0.58, 1][idx];
          const val = idx % 2 === 0
            ? Math.max(0, Math.min(1, Number.isFinite(rawVal) ? rawVal : fallback))
            : Math.max(-0.5, Math.min(1.5, Number.isFinite(rawVal) ? rawVal : fallback));
          e.target.value = val;
          const nextBez = [
            parseBezInput('#bzX1', 0.42, 0, 1),
            parseBezInput('#bzY1', 0, -0.5, 1.5),
            parseBezInput('#bzX2', 0.58, 0, 1),
            parseBezInput('#bzY2', 1, -0.5, 1.5)
          ];
          nextBez[idx] = val;
          applyCurveEdit('cubicBezier', nextBez);
        };
      });

      body.querySelector('#btnCopyKf').onclick = () => {
        if (kfAtCur) {
          this.copiedKeyframe = {
            prop,
            value: kfAtCur.value,
            easing: kfAtCur.easing,
            bezier: [...(kfAtCur.bezier || [0.42, 0, 0.58, 1])]
          };
          this.app.showToast('Keyframe copied');
          this.renderKeyframesPanel();
        }
      };

      body.querySelector('#btnPasteKf').onclick = () => {
        if (this.copiedKeyframe) {
          const pasteColor = isColorProp
            ? normalizeHexColor(String(this.copiedKeyframe.value), '#ffffff')
            : Number(this.copiedKeyframe.value);
          if (!isColorProp && !Number.isFinite(pasteColor)) {
            this.app.showToast('Tipe keyframe berbeda');
            return;
          }
          this.app.mutateProject(() => {
            KeyframeEngine.setKeyframe(layer, prop, frame, isColorProp ? pasteColor : Number(this.copiedKeyframe.value), this.copiedKeyframe.easing, this.copiedKeyframe.bezier);
            if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.app.project, layer);
          });
        }
      };

      body.querySelectorAll('[data-kf-jump]').forEach((el) => {
        el.onclick = () => this.app.seekToFrame(Number(el.dataset.kfJump));
      });

      body.querySelectorAll('[data-kf-del]').forEach((el) => {
        el.onclick = () => {
          this.app.mutateProject(() => {
            KeyframeEngine.removeKeyframe(layer, prop, el.dataset.kfDel);
            if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.app.project, layer);
          });
        };
      });
    } else {
      this._activeCurveCommitFn = null;
    }

    const unitSelectEl = body.querySelector('#selTextAnimUnit');
    if (unitSelectEl) {
      unitSelectEl.onchange = (e) => {
        if (!isTextLayer) return;
        const nextUnit = normalizeTextUnit(e.target.value);
        const unitMeta = getUnitMeta(nextUnit);
        this.app.mutateProject(() => {
          layer.textAnimUnit = nextUnit;
          layer.motionUnitOverride = nextUnit;
          this.app.renderer?.invalidateTextLayerCaches?.(layer.id);
        }, { preserveTemplatePreview: true });
        const curCat = KeyframeEngine.hasAnyPresetKeyframes(layer)
          ? (layer.presetInId ? 'in' : (layer.presetOutId ? 'out' : 'combo'))
          : 'combo';
        if (KeyframeEngine.hasAnyPresetKeyframes(layer) || nextUnit === 'wave') {
          this.app.startTemplateLivePreview({
            kind: 'layerAnimation',
            category: curCat,
            layerId: layer.id,
            durationFrames: nextUnit === 'wave' ? 60 : (Number(body.querySelector('#presetDurFrames')?.value) || effectiveDur || 24)
          });
        }
        this.renderKeyframesPanel();
        this.app.showToast(`Mode teks: ${unitMeta.label}`);
      };
    }

    if (canApplyToLayer) {
      const ensureBeatSyncObj = () => {
        if (!layer.beatSync || typeof layer.beatSync !== 'object') {
          layer.beatSync = { enabled: false, mode: 'pulse', intensity: 0.75, decayFrames: 10, triggerEvery: 1 };
        }
        return layer.beatSync;
      };
      body.querySelector('#chkBeatSyncEnabled')?.addEventListener('change', (e) => {
        const nextEnabled = Boolean(e.target.checked);
        this.app.mutateProject(() => {
          const curBs = ensureBeatSyncObj();
          curBs.enabled = nextEnabled;
        });
        this.renderKeyframesPanel();
        if (nextEnabled && (!this.app.project?.beatMarkers || this.app.project.beatMarkers.length === 0)) {
          this.app.showToast('Beat Sync aktif — ketuk Deteksi Beat Audio untuk hasil musik');
        } else {
          this.app.showToast(nextEnabled ? 'Beat Sync diaktifkan' : 'Beat Sync dimatikan');
        }
      });
      body.querySelector('#btnBeatSyncAutoDetect')?.addEventListener('click', async () => {
        if (typeof this.app.autoDetectBeatsFirstAvailable === 'function') {
          await this.app.autoDetectBeatsFirstAvailable(this.beatSensitivity || 0.55);
          if (!layer.beatSync?.enabled) {
            this.app.mutateProject(() => {
              const curBs = ensureBeatSyncObj();
              curBs.enabled = true;
            });
          }
          this.renderKeyframesPanel();
        }
      });
      body.querySelectorAll('[data-beatsync-mode]').forEach((modeBtn) => {
        modeBtn.onclick = () => {
          GsapMotionEngine.pulseUiControl(modeBtn);
          const nextMode = modeBtn.dataset.beatsyncMode;
          this.app.mutateProject(() => {
            const curBs = ensureBeatSyncObj();
            curBs.enabled = true;
            curBs.mode = nextMode;
          });
          this.renderKeyframesPanel();
        };
      });
      body.querySelectorAll('[data-beatsync-every]').forEach((evBtn) => {
        evBtn.onclick = () => {
          GsapMotionEngine.pulseUiControl(evBtn);
          const stepN = Math.max(1, Number(evBtn.dataset.beatsyncEvery) || 1);
          this.app.mutateProject(() => {
            const curBs = ensureBeatSyncObj();
            curBs.triggerEvery = stepN;
          });
          this.renderKeyframesPanel();
        };
      });
      let beatSliderUndo = false;
      const bindBeatSlider = (sel, lblSel, propName, fmtFn) => {
        const inp = body.querySelector(sel);
        if (!inp) return;
        inp.addEventListener('input', (e) => {
          if (!beatSliderUndo) {
            beatSliderUndo = true;
            this.app.pushUndo();
          }
          const curBs = ensureBeatSyncObj();
          curBs[propName] = Number(e.target.value);
          const lbl = body.querySelector(lblSel);
          if (lbl) lbl.textContent = fmtFn(curBs[propName]);
          this.app.renderer?.invalidateNativeStaticScene?.();
          this.app.renderer?.invalidateNativeBakedChunk?.();
          if (this.app) this.app._lastNativeSceneJsonSent = '';
          this.app.renderPreview();
        });
        inp.addEventListener('change', () => {
          beatSliderUndo = false;
          this.app.onTimelineMutated();
        });
      };
      bindBeatSlider('#rngBeatSyncInt', '#lblBeatSyncInt', 'intensity', (v) => `${Math.round(v * 100)}%`);
      bindBeatSlider('#rngBeatSyncDecay', '#lblBeatSyncDecay', 'decayFrames', (v) => `${Math.round(v)}f`);
    }

    body.querySelectorAll('[data-anim-preview]').forEach((tile) => {
      tile.onclick = async (e) => {
        if (e.target.closest('.mf-tile-fav-btn')) return;
        const pid = tile.dataset.animPreview;
        if (!pid) return;
        if (tile.getAttribute('aria-busy') === 'true') return;
        const intent = this._motionIntent = Symbol();
        let motion = assetPreset(pid);
        let offline = false;
        if (motion) {
          if (layer.locked) return this.app.showToast('Buka kunci layer terlebih dahulu');
          tile.setAttribute('aria-busy', 'true');
          body.querySelector('.lk-motion-hint').textContent = 'Mengunduh ' + motion.label + '…';
          const result = await downloadMotion(pid);
          tile.removeAttribute('aria-busy');
          if (intent !== this._motionIntent || !tile.isConnected ||
              layer !== this.app.getSelectedLayer() || layer.locked || this.activeAnimTab !== result.item.cat) return;
          motion = result.item;
          offline = result.offline;
        }
        const pCat = KeyframeEngine.getPresetCategory(pid);
        const tabKey = pCat !== 'none' ? pCat : this.activeAnimTab;
        const rawDur = this.presetDurUserSet?.[tabKey]
          ? (Number(body.querySelector('#presetDurFrames')?.value) || effectiveDur)
          : this.getDefaultAnimDurationFrames(layer, tabKey, pid);
        const durF = KeyframeEngine.getClampedPresetDuration(layer, pCat, rawDur);

        if (!canApplyToLayer) {
          this.app.startTemplateLivePreview({
            kind: 'animation',
            presetId: pid,
            durationFrames: durF,
            layerId: null,
            textAnimUnit: isTextLayer ? getTileTextUnit(pid) : undefined
          });
          this.app.showToast('Pilih item video, gambar, teks, stiker, atau shape di timeline untuk menerapkan animasi');
          return;
        }

        if (!this.presetDurByTab) this.presetDurByTab = { in: null, out: null, combo: null };
        if (pCat !== 'none') {
          this.activeAnimTab = pCat;
          this.presetDurByTab[pCat] = durF;
        }
        if (pCat === 'in' || pCat === 'out') {
          delete layer._userClearedOut;
        }
        const selectedUnit = isTextLayer ? (layer.motionUnitOverride || motion?.textAnimUnit || getTileTextUnit(pid)) : null;
        this._flashAnimDurCard = true;
        const tileLabel = motion?.label || tile.querySelector('.mf-tile-label')?.textContent || pid;
        if (isTextLayer && layer.textProps?.fontFamily) {
          this.app.ensureCanvasFontLoaded?.(layer.textProps.fontFamily, layer.textProps.fontWeight, layer.textProps.italic, false);
        }
        this.app.mutateProject(() => {
          layer.activePresetId = pid;
          if (isTextLayer && selectedUnit) {
            layer.textAnimUnit = selectedUnit;
          }
          KeyframeEngine.applyPreset(layer, pid, this.app.project.width, this.app.project.height, durF);
          const sf = Math.round(layer.startFrame || 0);
          const ef = Math.round(layer.endFrame || sf);
          const cf = Math.round(this.app.currentFrame || 0);
          if (pCat === 'in') {
            const restF = Math.min(ef, sf + Math.max(0, Math.round(layer.presetInDurFrames || durF)));
            if (cf >= sf && cf < restF) {
              this.app.currentFrame = restF;
            }
          } else if (pCat === 'out') {
            const restF = Math.max(sf, ef - Math.max(0, Math.round(layer.presetOutDurFrames || durF)));
            if (cf > restF && cf <= ef) {
              this.app.currentFrame = restF;
            }
          }
          if (pCat !== 'none') {
            const curPropHasTag = Array.isArray(layer.keyframes?.[this.selectedKfProp]) &&
              layer.keyframes[this.selectedKfProp].some((k) => k.presetTag === pCat);
            if (!curPropHasTag) {
              const primaryProp = KeyframeEngine.getPrimaryPresetProp(layer, pCat);
              if (primaryProp) this.selectedKfProp = primaryProp;
            }
          }
        }, { preserveTemplatePreview: true });
        document.getElementById('animDurCard')?.classList.remove('d-none');
        this.app.startTemplateLivePreview({
          kind: 'layerAnimation',
          category: pCat !== 'none' ? pCat : this.activeAnimTab,
          layerId: layer.id,
          durationFrames: durF,
          displayPresetId: pid
        });
        this.syncAnimPreviewTileState(pid, { replayCss: true });
        const hint = body.querySelector('.lk-motion-hint');
        if (hint && motion) hint.textContent = tileLabel + (offline ? ' · Salinan offline' : ' · Diterapkan');
        this.app.showToast(`Animation "${tileLabel}" (${(durF / fps).toFixed(2)}s) diterapkan${offline ? " • salinan offline" : ""}`);
      };
      tile.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          tile.click();
        }
      };
    });

    this._bindFavoriteButtons(body);

    if (prevScrollTop > 0) {
      body.scrollTop = prevScrollTop;
    }
  }

  syncAnimPreviewTileState(activePresetId, opts = {}) {
    const body = document.getElementById('keyframesBody');
    if (!body) return;
    body.querySelectorAll('[data-anim-preview]').forEach((tile) => {
      const match = Boolean(activePresetId && tile.dataset.animPreview === activePresetId);
      if (!match) {
        tile.classList.remove('is-previewing');
        return;
      }
      if (opts.replayCss) {
        tile.classList.remove('is-previewing');
        void tile.offsetWidth;
      }
      tile.classList.add('is-previewing');
    });
  }

  drawBezierGraph(svg, bez, kfAtCur, rootEl, layer, prop, frame, curVal, easingMode = 'cubicBezier') {
    if (!svg) return;
    if (this._bezierAnimRafId) {
      cancelAnimationFrame(this._bezierAnimRafId);
      this._bezierAnimRafId = null;
    }

    const W = 180;
    const H = 140;
    const padX = 22;
    const padTop = 30;
    const boxW = W - padX * 2;
    const boxH = H - padTop * 2;
    const toSvgX = (x) => padX + x * boxW;
    const toSvgY = (y) => (padTop + boxH) - y * boxH;
    let curMode = easingMode;

    const render = () => {
      const displayBez = curMode === 'cubicBezier' ? bez : this.getBezierForEasingMode(curMode, bez);
      const p1x = toSvgX(displayBez[0]);
      const p1y = toSvgY(displayBez[1]);
      const p2x = toSvgX(displayBez[2]);
      const p2y = toSvgY(displayBez[3]);
      const readout = rootEl?.querySelector('#lblEaseReadout');
      if (readout) {
        readout.textContent = curMode === 'cubicBezier'
          ? `cubic-bezier(${bez.map((n) => Number(n).toFixed(2)).join(', ')})`
          : curMode;
      }

      const gridLines = `
        <rect x="${padX}" y="${padTop}" width="${boxW}" height="${boxH}" fill="none" stroke="rgba(148,163,184,0.28)" stroke-width="1" />
        <line x1="${padX + boxW * 0.25}" y1="${padTop}" x2="${padX + boxW * 0.25}" y2="${padTop + boxH}" stroke="rgba(148,163,184,0.12)" stroke-width="0.8" />
        <line x1="${padX + boxW * 0.5}" y1="${padTop}" x2="${padX + boxW * 0.5}" y2="${padTop + boxH}" stroke="rgba(148,163,184,0.22)" stroke-width="0.9" />
        <line x1="${padX + boxW * 0.75}" y1="${padTop}" x2="${padX + boxW * 0.75}" y2="${padTop + boxH}" stroke="rgba(148,163,184,0.12)" stroke-width="0.8" />
        <line x1="${padX}" y1="${padTop + boxH * 0.25}" x2="${padX + boxW}" y2="${padTop + boxH * 0.25}" stroke="rgba(148,163,184,0.12)" stroke-width="0.8" />
        <line x1="${padX}" y1="${padTop + boxH * 0.5}" x2="${padX + boxW}" y2="${padTop + boxH * 0.5}" stroke="rgba(148,163,184,0.22)" stroke-width="0.9" />
        <line x1="${padX}" y1="${padTop + boxH * 0.75}" x2="${padX + boxW}" y2="${padTop + boxH * 0.75}" stroke="rgba(148,163,184,0.12)" stroke-width="0.8" />
        <line x1="${padX}" y1="${padTop + boxH}" x2="${padX + boxW}" y2="${padTop}" stroke="rgba(148,163,184,0.26)" stroke-width="1" stroke-dasharray="3,3" />
      `;

      const pts = [];
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = applyEasing(t, curMode, bez);
        pts.push(`${i === 0 ? 'M' : 'L'} ${toSvgX(t).toFixed(1)} ${toSvgY(y).toFixed(1)}`);
      }
      const curvePath = curMode === 'cubicBezier'
        ? `M ${padX} ${padTop + boxH} C ${p1x.toFixed(1)} ${p1y.toFixed(1)}, ${p2x.toFixed(1)} ${p2y.toFixed(1)}, ${padX + boxW} ${padTop}`
        : pts.join(' ');

      svg.innerHTML = `
        ${gridLines}
        <line x1="${padX}" y1="${padTop + boxH}" x2="${p1x}" y2="${p1y}" stroke="#7C4DFF" stroke-width="1.3" stroke-dasharray="2,2" />
        <line x1="${padX + boxW}" y1="${padTop}" x2="${p2x}" y2="${p2y}" stroke="#FFAB40" stroke-width="1.3" stroke-dasharray="2,2" />
        <path d="${curvePath}" fill="none" stroke="#A3FF12" stroke-width="2.8" stroke-linecap="round" />
        <circle cx="${padX}" cy="${padTop + boxH}" r="3.2" fill="#A3FF12" />
        <circle cx="${padX + boxW}" cy="${padTop}" r="3.2" fill="#A3FF12" />
        <circle cx="${p1x}" cy="${p1y}" r="22" fill="transparent" data-handle="1" style="cursor:grab;" />
        <circle cx="${p1x}" cy="${p1y}" r="8" fill="#7C4DFF" stroke="#fff" stroke-width="1.8" data-handle="1" style="cursor:grab;" />
        <circle cx="${p2x}" cy="${p2y}" r="22" fill="transparent" data-handle="2" style="cursor:grab;" />
        <circle cx="${p2x}" cy="${p2y}" r="8" fill="#FFAB40" stroke="#fff" stroke-width="1.8" data-handle="2" style="cursor:grab;" />
      `;
    };
    render();

    const ball = rootEl?.querySelector('#easePreviewBall');
    if (this._bezierAnimRafId) {
      cancelAnimationFrame(this._bezierAnimRafId);
      this._bezierAnimRafId = null;
    }
    if (ball && typeof requestAnimationFrame === 'function') {
      const sheetEl = svg.closest('.offcanvas');
      if (sheetEl && !sheetEl.dataset.bezierHideBound) {
        sheetEl.dataset.bezierHideBound = '1';
        sheetEl.addEventListener('hidden.bs.offcanvas', () => {
          if (this._bezierAnimRafId) {
            cancelAnimationFrame(this._bezierAnimRafId);
            this._bezierAnimRafId = null;
          }
        });
      }
      const startMs = performance.now();
      let lastBallMs = 0;
      const tick = (now) => {
        if (!document.body.contains(svg) || (sheetEl && !sheetEl.classList.contains('show') && !sheetEl.classList.contains('showing'))) {
          this._bezierAnimRafId = null;
          return;
        }
        if (now - lastBallMs >= 40) {
          lastBallMs = now;
          const cycle = ((now - startMs) % 1400) / 1400;
          const t = cycle < 0.8 ? cycle / 0.8 : 1;
          const eased = applyEasing(t, curMode, bez);
          const pct = Math.max(2, Math.min(92, eased * 86 + 3));
          ball.style.left = `${pct.toFixed(1)}%`;
        }
        this._bezierAnimRafId = requestAnimationFrame(tick);
      };
      this._bezierAnimRafId = requestAnimationFrame(tick);
    }

    let activeHandle = null;
    const origBez = [...bez];
    const toSvgPoint = (clientX, clientY) => {
      const rect = svg.getBoundingClientRect();
      return {
        vx: ((clientX - rect.left) / Math.max(1, rect.width)) * W,
        vy: ((clientY - rect.top) / Math.max(1, rect.height)) * H
      };
    };
    const updateBezCoords = (vx, vy) => {
      const nx = Math.max(0, Math.min(1, Number(((vx - padX) / boxW).toFixed(2))));
      const ny = Math.max(-0.65, Math.min(1.65, Number((((padTop + boxH) - vy) / boxH).toFixed(2))));
      if (activeHandle === 1) {
        bez[0] = nx; bez[1] = ny;
      } else {
        bez[2] = nx; bez[3] = ny;
      }
      const x1El = rootEl?.querySelector('#bzX1');
      const y1El = rootEl?.querySelector('#bzY1');
      const x2El = rootEl?.querySelector('#bzX2');
      const y2El = rootEl?.querySelector('#bzY2');
      if (x1El) x1El.value = bez[0];
      if (y1El) y1El.value = bez[1];
      if (x2El) x2El.value = bez[2];
      if (y2El) y2El.value = bez[3];
    };
    svg.onpointerdown = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const targetHandleAttr = e.target?.getAttribute?.('data-handle');
      let picked = targetHandleAttr ? Number(targetHandleAttr) : 0;
      const { vx, vy } = toSvgPoint(e.clientX, e.clientY);
      const curDisp = curMode === 'cubicBezier' ? bez : this.getBezierForEasingMode(curMode, bez);
      if (!picked) {
        const d1 = Math.hypot(vx - toSvgX(curDisp[0]), vy - toSvgY(curDisp[1]));
        const d2 = Math.hypot(vx - toSvgX(curDisp[2]), vy - toSvgY(curDisp[3]));
        const minDist = Math.min(d1, d2);
        if (minDist <= 34) {
          picked = d1 <= d2 ? 1 : 2;
        }
      }
      if (!picked) return;
      if (curMode !== 'cubicBezier') {
        bez[0] = curDisp[0];
        bez[1] = curDisp[1];
        bez[2] = curDisp[2];
        bez[3] = curDisp[3];
        curMode = 'cubicBezier';
        const sel = rootEl?.querySelector('#kfEasingSel');
        if (sel) sel.value = 'cubicBezier';
      }
      activeHandle = picked;
      try { svg.setPointerCapture(e.pointerId); } catch {}
      updateBezCoords(vx, vy);
      render();
    };
    svg.onpointermove = (e) => {
      if (!activeHandle) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const { vx, vy } = toSvgPoint(e.clientX, e.clientY);
      updateBezCoords(vx, vy);
      render();
    };
    const finishHandle = (e) => {
      if (!activeHandle) return;
      if (e?.pointerId !== undefined) {
        try { svg.releasePointerCapture(e.pointerId); } catch {}
      }
      const nextBez = [...bez];
      activeHandle = null;
      if (typeof this._activeCurveCommitFn === 'function') {
        if (kfAtCur) kfAtCur.bezier = [...origBez];
        this._activeCurveCommitFn('cubicBezier', nextBez);
      } else {
        const selectedKfs = this.app.timelineView?.selectedKfs || [];
        if (selectedKfs.length > 1) {
          this.app.setSelectedKeyframesEasingAction(selectedKfs, 'cubicBezier', nextBez);
        } else {
          if (kfAtCur) kfAtCur.bezier = [...origBez];
          this.app.mutateProject(() => {
            if (kfAtCur) {
              kfAtCur.bezier = nextBez;
              kfAtCur.easing = 'cubicBezier';
            } else if (layer) {
              KeyframeEngine.setKeyframe(layer, prop, frame, curVal, 'cubicBezier', nextBez);
            }
            if (layer?.type === 'camera') TimelineEngine.syncLayerToCamera(this.app.project, layer);
          });
        }
      }
    };
    svg.onpointerup = finishHandle;
    svg.onpointercancel = () => { activeHandle = null; };
  }

  /**
   * Computes varied default animation duration (strictly >= 0.70s) per layer type, tab, and preset.
   */
  getDefaultAnimDurationSec(layerType, tab = 'in', presetId = null) {
    const type = String(layerType || 'video').toLowerCase();
    const cat = tab === 'out' ? 'out' : (tab === 'combo' ? 'combo' : 'in');
    const baseByType = {
      text: { in: 0.80, out: 0.72, combo: 1.15 },
      image: { in: 0.95, out: 0.82, combo: 1.35 },
      video: { in: 0.88, out: 0.76, combo: 1.25 },
      default: { in: 0.85, out: 0.75, combo: 1.20 }
    };
    const table = baseByType[type] || baseByType.default;
    let sec = table[cat] ?? 0.85;
    if (presetId) {
      const idStr = String(presetId);
      const lower = idStr.toLowerCase();
      // Deterministic variation pool (always >= 0.70s)
      let hash = 0;
      for (let i = 0; i < idStr.length; i++) {
        hash = ((hash * 31) + idStr.charCodeAt(i)) | 0;
      }
      const inPool = type === 'image'
        ? [0.75, 0.85, 0.90, 0.95, 1.05, 1.15, 1.25]
        : type === 'video'
          ? [0.75, 0.80, 0.85, 0.95, 1.00, 1.10, 1.20]
          : [0.70, 0.75, 0.80, 0.85, 0.95, 1.05, 1.15];
      const outPool = type === 'image'
        ? [0.70, 0.75, 0.80, 0.85, 0.95, 1.05]
        : type === 'video'
          ? [0.70, 0.75, 0.80, 0.90, 0.95, 1.00]
          : [0.70, 0.72, 0.75, 0.80, 0.88, 0.95];
      const comboPool = type === 'image'
        ? [1.05, 1.15, 1.25, 1.35, 1.45, 1.60]
        : type === 'video'
          ? [0.95, 1.05, 1.15, 1.25, 1.35, 1.50]
          : [0.90, 1.00, 1.10, 1.20, 1.30, 1.45];
      const pool = cat === 'out' ? outPool : (cat === 'combo' ? comboPool : inPool);
      sec = pool[Math.abs(hash) % pool.length];
      if (lower.includes('seq') || lower.includes('cinema') || lower.includes('multi')) {
        sec = Math.max(sec, 1.15);
      } else if (lower.includes('elastic') || lower.includes('bounce') || lower.includes('rubber')) {
        sec = Math.max(sec, 0.85);
      }
    }
    return Math.max(0.70, Number(sec.toFixed(2)));
  }

  getDefaultAnimDurationFrames(layer, tab = 'in', presetId = null) {
    const fps = Math.max(1, Number(this.app.project?.fps) || 30);
    const motion = assetPreset(presetId);
    const sec = motion ? motion.durationFrames / motion.fps : this.getDefaultAnimDurationSec(layer?.type, tab, presetId);
    const rawFrames = Math.max(1, Math.round(sec * fps));
    return layer ? KeyframeEngine.getClampedPresetDuration(layer, tab, rawFrames) : rawFrames;
  }

  _loadCustomEasePresets() {
    try {
      const raw = globalThis.localStorage?.getItem('lukris_custom_ease_presets_v2');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch {
      return {};
    }
  }

  _saveCustomEasePresets() {
    try {
      globalThis.localStorage?.setItem('lukris_custom_ease_presets_v2', JSON.stringify(this._customEasePresets || {}));
    } catch {}
  }

  getEditableEaseCurvePresets() {
    const overrides = this._customEasePresets || {};
    return CUBIC_BEZIER_PRESETS.slice(0, 12).map((bp) => {
      const custom = overrides[bp.id];
      const validCustom = Array.isArray(custom) && custom.length === 4 && custom.every((n) => Number.isFinite(Number(n)));
      return {
        id: bp.id,
        label: bp.label,
        defaultBezier: [...bp.bezier],
        bezier: validCustom ? custom.map((n) => Number(n)) : [...bp.bezier],
        isEdited: Boolean(
          validCustom && bp.bezier.some((v, idx) => Math.abs(Number(v) - Number(custom[idx])) >= 0.005)
        )
      };
    });
  }

  /**
   * Dedicated Ease Curva Editor panel for manual keyframes added via btnQuickKeyframe.
   * Requires at least 2 distinct manual keyframe frames on the selected layer.
   */
  renderEaseCurvePanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetEaseCurve')) return;
    const body = document.getElementById('easeCurveBody');
    if (!body) return;
    const prevScrollTop = body.scrollTop;
    const layer = this.app.getSelectedLayer();
    const fps = Math.max(1, Number(this.app.project?.fps) || 30);
    const curFrame = Math.round(this.app.currentFrame || 0);
    const manualFrames = layer ? KeyframeEngine.getManualKeyframeFrames(layer) : [];
    const badgeEl = document.getElementById('badgeEaseCurveKfCount');
    if (badgeEl) {
      badgeEl.textContent = `${manualFrames.length} KF`;
      badgeEl.className = manualFrames.length >= 2
        ? 'badge bg-info-subtle text-info flex-shrink-0'
        : 'badge bg-secondary-subtle text-secondary flex-shrink-0';
    }

    if (!layer || manualFrames.length < 2) {
      if (this._bezierAnimRafId) {
        cancelAnimationFrame(this._bezierAnimRafId);
        this._bezierAnimRafId = null;
      }
      this._activeCurveCommitFn = null;
      const missingCount = Math.max(0, 2 - manualFrames.length);
      this.setBodyHtmlPreservingScroll(body, `
        <div class="mf-ease-editor-card text-center py-4 px-3">
          <div class="mb-2 text-info"><i class="bi bi-bezier2 fs-2"></i></div>
          <div class="fw-semibold small mb-1">${!layer ? 'Pilih Item Timeline Terlebih Dahulu' : 'Minimal 2 Keyframe Manual Diperlukan'}</div>
          <p class="small text-secondary mb-3" style="font-size:0.72rem;">
            ${!layer
              ? 'Pilih klip video, gambar, teks, shape, atau audio di timeline lalu tambahkan minimal 2 keyframe lewat tombol <i class="bi bi-diamond text-info"></i> di kiri tombol Play.'
              : `Item ini baru memiliki <strong>${manualFrames.length}</strong> keyframe manual. Tambahkan <strong>${missingCount}</strong> keyframe lagi di frame berbeda menggunakan tombol <i class="bi bi-diamond text-info"></i> di pojok kiri tombol Play untuk mengaktifkan Ease Curva Editor.`}
          </p>
          ${layer ? `
            <button type="button" id="btnEaseCurveQuickAddKf" class="btn btn-sm mf-btn-accent fw-semibold px-3">
              <i class="bi bi-diamond-fill me-1"></i>Tambah Keyframe @ F${curFrame}
            </button>
          ` : ''}
        </div>
      `);
      body.querySelector('#btnEaseCurveQuickAddKf')?.addEventListener('click', () => {
        document.getElementById('btnQuickKeyframe')?.click();
        this.renderEaseCurvePanel({ force: true });
      });
      return;
    }

    // Build consecutive manual keyframe segments [fStart -> fEnd]
    const segments = [];
    for (let i = 0; i < manualFrames.length - 1; i++) {
      segments.push({
        index: i,
        start: manualFrames[i],
        end: manualFrames[i + 1],
        durSec: Math.max(0.01, (manualFrames[i + 1] - manualFrames[i]) / fps)
      });
    }

    // Pick active segment: prefer segment containing playhead if user moved playhead, else remembered start
    let activeSeg = null;
    if (this.easeCurveSelectedSegStart !== null) {
      activeSeg = segments.find((s) => s.start === this.easeCurveSelectedSegStart) || null;
    }
    const segAtPlayhead = segments.find((s) => curFrame >= s.start && curFrame < s.end);
    if (!activeSeg || (opts.syncPlayhead && segAtPlayhead)) {
      activeSeg = segAtPlayhead
        || (curFrame >= manualFrames[manualFrames.length - 1] ? segments[segments.length - 1] : segments[0]);
    }
    this.easeCurveSelectedSegStart = activeSeg.start;

    const manualProps = KeyframeEngine.getManualKeyframeProps(layer);
    const scopeOptions = [
      { key: 'all', label: `Semua Properti (${manualProps.length})` },
      ...manualProps.map((mp) => {
        const meta = ANIMATABLE_PROPS.find((p) => p.key === mp.key);
        return { key: mp.key, label: meta?.label || mp.key };
      })
    ];
    if (this.easeCurveScope !== 'all' && !manualProps.some((p) => p.key === this.easeCurveScope)) {
      this.easeCurveScope = 'all';
    }
    const activeScope = this.easeCurveScope;

    // Resolve manual keyframe(s) at activeSeg.start
    const getTargetManualKfsAtFrame = (targetFrame, scopeKey = activeScope) => {
      const hits = [];
      if (!layer.keyframes) return hits;
      const keys = scopeKey === 'all' ? Object.keys(layer.keyframes) : [scopeKey];
      for (const pk of keys) {
        const arr = layer.keyframes[pk];
        if (!Array.isArray(arr)) continue;
        const found = arr.find((k) => !k.presetTag && Math.round(k.frame) === targetFrame);
        if (found) hits.push({ prop: pk, kf: found });
      }
      return hits;
    };

    const refHits = getTargetManualKfsAtFrame(activeSeg.start, activeScope);
    const primaryHit = refHits[0] || getTargetManualKfsAtFrame(activeSeg.start, 'all')[0] || null;
    const rawEasing = primaryHit?.kf?.easing || 'cubicBezier';
    const bez = this.getBezierForEasingMode(
      rawEasing,
      primaryHit?.kf?.bezier || [0.25, 0.1, 0.25, 1.0]
    ).map((n) => Number(Number(n).toFixed(2)));

    const presets12 = this.getEditableEaseCurvePresets();
    const isBezMatch = (a, b) => (
      Array.isArray(a) && Array.isArray(b) && a.length >= 4 && b.length >= 4 &&
      a.every((v, idx) => Math.abs(Number(v) - Number(b[idx])) < 0.02)
    );
    const matchedPreset = presets12.find((p) => p.id === this.easeCurveActivePresetId && isBezMatch(p.bezier, bez))
      || presets12.find((p) => isBezMatch(p.bezier, bez))
      || null;
    const activePresetObj = presets12.find((p) => p.id === this.easeCurveActivePresetId) || matchedPreset || null;

    const layerLabel = layer.name || layer.type || 'Clip';

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <div class="small text-secondary text-truncate" style="font-size:0.68rem;">
          <i class="bi bi-diamond-fill text-warning me-1"></i><strong>${this.esc(layerLabel)}</strong> · ${segments.length} segmen kurva manual
        </div>
        <div class="d-flex align-items-center gap-1">
          <select id="ecScopeSel" class="form-select form-select-sm py-0" style="font-size:0.68rem;max-width:155px;" title="Target properti keyframe">
            ${scopeOptions.map((o) => `<option value="${this.esc(o.key)}" ${o.key === activeScope ? 'selected' : ''}>${this.esc(o.label)}</option>`).join('')}
          </select>
          ${segments.length > 1 ? `
            <button type="button" id="btnEcApplyAllSegs" class="btn btn-xs btn-outline-info py-0 px-2" title="Terapkan kurva aktif ke semua segmen keyframe manual">
              Semua
            </button>
          ` : ''}
        </div>
      </div>

      <div class="d-flex flex-nowrap gap-1 overflow-x-auto mf-hscroll-tabs mb-2 pb-1" data-scroll-key="ec_segments">
        ${segments.map((seg) => {
          const isSel = seg.start === activeSeg.start;
          return `
            <button type="button" class="btn btn-xs ${isSel ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle text-light'} flex-shrink-0 py-1 px-2" data-ec-seg="${seg.start}" title="Edit kurva dari F${seg.start} ke F${seg.end}">
              KF${seg.index + 1}→${seg.index + 2} <span class="font-monospace opacity-75">F${seg.start}–${seg.end} (${seg.durSec.toFixed(2)}s)</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="mf-ease-editor-card mb-2">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-1 mb-2">
          <span class="small fw-semibold text-info">
            <i class="bi bi-bezier2 me-1"></i>Ease Curve Editor
            ${activePresetObj ? `<span class="text-light-emphasis fw-normal ms-1" style="font-size:0.66rem;">· ${this.esc(activePresetObj.label)}${activePresetObj.isEdited ? ' (Edited)' : ''}</span>` : ''}
          </span>
          <div class="d-flex align-items-center gap-1">
            <span id="lblEaseReadout" class="badge text-bg-dark border border-info-subtle font-monospace" style="font-size:0.62rem;">
              cubic-bezier(${bez.map((n) => Number(n).toFixed(2)).join(', ')})
            </span>
            ${activePresetObj?.isEdited ? `
              <button type="button" id="btnEcResetPreset" class="btn btn-xs btn-outline-warning py-0 px-1" style="font-size:0.6rem;" title="Kembalikan kurva preset ${this.esc(activePresetObj.label)} ke default">
                <i class="bi bi-arrow-counterclockwise"></i>
              </button>
            ` : ''}
          </div>
        </div>

        <div class="mb-2">
          <div class="d-flex align-items-center justify-content-between mb-1">
            <span class="small text-secondary" style="font-size:0.65rem;">Template Kurva Unik (${presets12.length}) — semua dapat diedit</span>
            ${presets12.some((p) => p.isEdited) ? `
              <button type="button" id="btnEcResetAllPresets" class="btn btn-link btn-xs text-warning p-0 text-decoration-none" style="font-size:0.62rem;">Reset Semua</button>
            ` : ''}
          </div>
          <div class="mf-ease-template-strip" data-scroll-key="ec_ease_templates_12">
            ${presets12.map((bp) => {
              const isAct = (this.easeCurveActivePresetId ? this.easeCurveActivePresetId === bp.id && isBezMatch(bp.bezier, bez) : isBezMatch(bp.bezier, bez));
              return `
                <button type="button" class="mf-ease-template-card ${isAct ? 'active' : ''}" data-ec-preset="${bp.id}" title="${this.esc(bp.label)} — klik untuk pakai & edit">
                  ${this.buildEaseCurveThumbSvg('cubicBezier', bp.bezier)}
                  <span class="mf-ease-thumb-label">${this.esc(bp.label)}${bp.isEdited ? ' •' : ''}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="row g-2 align-items-start">
          <div class="col-6">
            <div id="kfBezierWrap">
              <label class="form-label small text-secondary mb-1" style="font-size:0.66rem;">Edit Handles (x1, y1, x2, y2)</label>
              <div class="row g-1 mb-2">
                <div class="col-6">
                  <div class="input-group input-group-sm">
                    <span class="input-group-text px-1" style="font-size:0.62rem;color:#b39ddb;">x1</span>
                    <input id="bzX1" type="number" min="0" max="1" step="0.02" class="form-control px-1" value="${bez[0]}" />
                  </div>
                </div>
                <div class="col-6">
                  <div class="input-group input-group-sm">
                    <span class="input-group-text px-1" style="font-size:0.62rem;color:#b39ddb;">y1</span>
                    <input id="bzY1" type="number" min="-0.65" max="1.65" step="0.02" class="form-control px-1" value="${bez[1]}" />
                  </div>
                </div>
                <div class="col-6">
                  <div class="input-group input-group-sm">
                    <span class="input-group-text px-1" style="font-size:0.62rem;color:#ffcc80;">x2</span>
                    <input id="bzX2" type="number" min="0" max="1" step="0.02" class="form-control px-1" value="${bez[2]}" />
                  </div>
                </div>
                <div class="col-6">
                  <div class="input-group input-group-sm">
                    <span class="input-group-text px-1" style="font-size:0.62rem;color:#ffcc80;">y2</span>
                    <input id="bzY2" type="number" min="-0.65" max="1.65" step="0.02" class="form-control px-1" value="${bez[3]}" />
                  </div>
                </div>
              </div>
              <div class="small text-secondary" style="font-size:0.62rem;line-height:1.3;">
                Geser titik <span style="color:#b39ddb;font-weight:600;">ungu</span> &amp; <span style="color:#ffcc80;font-weight:600;">oranye</span> di grafik untuk mengedit kurva langsung.
              </div>
            </div>
          </div>
          <div class="col-6" id="kfBezierGraphWrap">
            <svg id="svgBezier" viewBox="0 0 180 140" class="mf-bezier-svg"></svg>
            <div class="mf-ease-preview-track" title="Live Curve Motion Preview">
              <div id="easePreviewBall" class="mf-ease-preview-ball"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="d-flex flex-wrap align-items-center gap-1">
        <span class="small text-secondary me-1" style="font-size:0.64rem;">Lompat KF:</span>
        ${manualFrames.map((mf, idx) => `
          <button type="button" class="badge ${mf === curFrame ? 'text-bg-info' : 'text-bg-dark border border-secondary-subtle'} py-1 px-2 border-0" data-ec-jump="${mf}" title="Pindah playhead ke F${mf}">
            ◆ KF${idx + 1} · F${mf}
          </button>
        `).join('')}
      </div>
    `);

    const applyManualCurve = (nextBezRaw, { presetId = undefined, updateActivePreset = true, allSegments = false } = {}) => {
      const nextBez = [
        Math.max(0, Math.min(1, Number(Number(nextBezRaw[0] ?? 0.25).toFixed(2)))),
        Math.max(-0.65, Math.min(1.65, Number(Number(nextBezRaw[1] ?? 0.1).toFixed(2)))),
        Math.max(0, Math.min(1, Number(Number(nextBezRaw[2] ?? 0.25).toFixed(2)))),
        Math.max(-0.65, Math.min(1.65, Number(Number(nextBezRaw[3] ?? 1.0).toFixed(2))))
      ];
      if (presetId !== undefined) {
        this.easeCurveActivePresetId = presetId;
      } else if (updateActivePreset && this.easeCurveActivePresetId) {
        if (!this._customEasePresets) this._customEasePresets = {};
        this._customEasePresets[this.easeCurveActivePresetId] = [...nextBez];
        this._saveCustomEasePresets();
      }
      const framesToUpdate = allSegments ? segments.map((s) => s.start) : [activeSeg.start];
      this.app.mutateProject(() => {
        for (const tf of framesToUpdate) {
          const hits = getTargetManualKfsAtFrame(tf, activeScope);
          for (const h of hits) {
            h.kf.easing = 'cubicBezier';
            h.kf.bezier = [...nextBez];
          }
        }
        if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.app.project, layer);
      });
      this.renderEaseCurvePanel({ force: true });
    };

    this._activeCurveCommitFn = (_mode, nextBez) => {
      applyManualCurve(nextBez, { updateActivePreset: true });
    };

    this.drawBezierGraph(
      body.querySelector('#svgBezier'),
      [...bez],
      primaryHit?.kf || null,
      body,
      layer,
      primaryHit?.prop || 'x',
      activeSeg.start,
      primaryHit?.kf?.value ?? 0,
      'cubicBezier'
    );

    body.querySelector('#ecScopeSel')?.addEventListener('change', (e) => {
      this.easeCurveScope = e.target.value || 'all';
      this.renderEaseCurvePanel({ force: true });
    });

    body.querySelectorAll('[data-ec-seg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const startF = Math.round(Number(btn.dataset.ecSeg));
        if (Number.isFinite(startF)) {
          this.easeCurveSelectedSegStart = startF;
          this.app.seekToFrame(startF);
          this.renderEaseCurvePanel({ force: true });
        }
      });
    });

    body.querySelectorAll('[data-ec-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.ecPreset;
        const found = presets12.find((p) => p.id === pid);
        if (!found) return;
        applyManualCurve(found.bezier, { presetId: found.id, updateActivePreset: false });
      });
    });

    body.querySelector('#btnEcApplyAllSegs')?.addEventListener('click', () => {
      applyManualCurve(bez, { updateActivePreset: false, allSegments: true });
      this.app.showToast(`Kurva diterapkan ke semua ${segments.length} segmen keyframe manual`);
    });

    body.querySelector('#btnEcResetPreset')?.addEventListener('click', () => {
      if (!activePresetObj) return;
      if (this._customEasePresets) {
        delete this._customEasePresets[activePresetObj.id];
        this._saveCustomEasePresets();
      }
      applyManualCurve(activePresetObj.defaultBezier, { presetId: activePresetObj.id, updateActivePreset: false });
    });

    body.querySelector('#btnEcResetAllPresets')?.addEventListener('click', () => {
      this._customEasePresets = {};
      this._saveCustomEasePresets();
      if (activePresetObj) {
        applyManualCurve(activePresetObj.defaultBezier, { presetId: activePresetObj.id, updateActivePreset: false });
      } else {
        this.renderEaseCurvePanel({ force: true });
      }
    });

    ['#bzX1', '#bzY1', '#bzX2', '#bzY2'].forEach((sel) => {
      body.querySelector(sel)?.addEventListener('change', () => {
        const nx1 = Number(body.querySelector('#bzX1')?.value ?? bez[0]);
        const ny1 = Number(body.querySelector('#bzY1')?.value ?? bez[1]);
        const nx2 = Number(body.querySelector('#bzX2')?.value ?? bez[2]);
        const ny2 = Number(body.querySelector('#bzY2')?.value ?? bez[3]);
        if ([nx1, ny1, nx2, ny2].every((v) => Number.isFinite(v))) {
          applyManualCurve([nx1, ny1, nx2, ny2], { updateActivePreset: true });
        }
      });
    });

    body.querySelectorAll('[data-ec-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fTarget = Math.round(Number(btn.dataset.ecJump));
        if (Number.isFinite(fTarget)) {
          this.app.seekToFrame(fTarget);
          this.renderEaseCurvePanel({ force: true, syncPlayhead: true });
        }
      });
    });

    if (prevScrollTop > 0) {
      body.scrollTop = prevScrollTop;
    }
  }

  ensureLayerFx(layer) {
    if (!layer.fx) {
      layer.fx = {
        brightness: 0, contrast: 1, saturation: 1, temperature: 0,
        tint: 0, exposure: 0, highlights: 0, shadows: 0, fade: 0, sharpen: 0,
        superResolution: 0,
        blur: 0, vignette: 0, grain: 0, outlineWidth: 0, outlineColor: '#FFFFFF',
        lutKey: 'none', lutIntensity: 1.0, lutCubeText: '',
        hsl: Array.from({ length: 8 }, () => [0, 0, 0]),
        chromaEnabled: false, chromaColor: '#00FF00', chromaSimilarity: 0.35, chromaIntensity: 1.0, chromaSmoothness: 0.12, chromaSpill: 0.5,
        removeBgMode: 'none', autoBgModel: 'auto', autoBgSensitivity: 0.48, autoBgFeather: 0.35, autoBgInvert: false
      };
    }
    if (layer.fx.chromaIntensity === undefined) layer.fx.chromaIntensity = 1.0;
    if (layer.fx.superResolution === undefined) layer.fx.superResolution = 0;
    if (!layer.fx.lutKey) layer.fx.lutKey = 'none';
    if (layer.fx.lutIntensity === undefined) layer.fx.lutIntensity = 1.0;
    if (layer.fx.lutCubeText === undefined) layer.fx.lutCubeText = '';
    if (layer.fx.grain === undefined) layer.fx.grain = 0;
    if (layer.fx.outlineWidth === undefined) layer.fx.outlineWidth = 0;
    if (!layer.fx.outlineColor) layer.fx.outlineColor = '#FFFFFF';
    if (!layer.fx.removeBgMode) layer.fx.removeBgMode = layer.fx.chromaEnabled ? 'chroma' : 'none';
    if (!layer.fx.autoBgModel) layer.fx.autoBgModel = 'auto';
    if (layer.fx.autoBgSensitivity === undefined) layer.fx.autoBgSensitivity = 0.48;
    if (layer.fx.autoBgFeather === undefined) layer.fx.autoBgFeather = 0.35;
    if (layer.fx.autoBgInvert === undefined) layer.fx.autoBgInvert = false;
    if (!Array.isArray(layer.fx.hsl) || layer.fx.hsl.length !== 8) {
      layer.fx.hsl = Array.from({ length: 8 }, () => [0, 0, 0]);
    }
    return layer.fx;
  }

  ensureLayerVfx(layer) {
    const def = { type: 'none', intensity: 0.75, speed: 1 };
    layer.vfx = layer.vfx ? Object.assign(def, layer.vfx) : def;
    return layer.vfx;
  }

  ensureLayerCrop(layer) {
    const def = { left: 0, right: 0, top: 0, bottom: 0 };
    layer.crop = layer.crop ? Object.assign(def, layer.crop) : def;
    return layer.crop;
  }

  ensureLayerMask(layer) {
    const def = { type: 'none', scaleX: 0.85, scaleY: 0.85, offsetX: 0, offsetY: 0, rotation: 0, feather: 0.05, invert: false };
    layer.mask = layer.mask ? Object.assign(def, layer.mask) : def;
    return layer.mask;
  }

  ensureLayerTransitions(layer) {
    const def = { inType: 'none', inFrames: 15, outType: 'none', outFrames: 15 };
    layer.transitions = layer.transitions ? Object.assign(def, layer.transitions) : def;
    return layer.transitions;
  }

  ensureLayerMotionBlur(layer) {
    const def = { enabled: false, strength: 0.7 };
    layer.motionBlur = layer.motionBlur
      ? {
          enabled: Boolean(layer.motionBlur.enabled),
          strength: Number.isFinite(Number(layer.motionBlur.strength))
            ? Math.max(0.1, Math.min(1.5, Number(layer.motionBlur.strength)))
            : 0.7
        }
      : def;
    return layer.motionBlur;
  }

  renderLayerMotionBlurCardHtml(layer) {
    if (!layer || !['video', 'image', 'text', 'shape'].includes(layer.type)) return '';
    const mb = this.ensureLayerMotionBlur(layer);
    return `
      <div class="p-2 rounded bg-dark border border-secondary-subtle mt-2 mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <div>
            <span class="small fw-semibold text-info"><i class="bi bi-wind me-1"></i>Procedural Motion Blur</span>
            <div class="text-secondary" style="font-size:0.64rem;">Blur otomatis pada pergerakan keyframe &amp; transisi (2D/3D)</div>
          </div>
          <div class="form-check form-switch mb-0">
            <input class="form-check-input" type="checkbox" id="chkLayerMotionBlur" ${mb.enabled ? 'checked' : ''} />
          </div>
        </div>
        <div id="layerMotionBlurStrengthWrap" class="${mb.enabled ? '' : 'd-none'} mt-1">
          ${this._sliderHeadHtml({
            labelHtml: `Shutter Strength (<span id="lblLayerMbStrength">${Math.round(mb.strength * 100)}%</span>)`,
            infoTitle: 'Shutter Strength',
            infoText: 'Mengatur kekuatan blur gerak (motion blur) saat klip berpindah, membesar, atau berputar.'
          })}
          <input id="rngLayerMbStrength" type="range" min="0.1" max="1.5" step="0.05" class="form-range" value="${mb.strength}" />
        </div>
      </div>
    `;
  }

  bindLayerMotionBlurEvents(body, layer) {
    if (!body || !layer || !['video', 'image', 'text', 'shape'].includes(layer.type)) return;
    const mb = this.ensureLayerMotionBlur(layer);
    const chk = body.querySelector('#chkLayerMotionBlur');
    const wrap = body.querySelector('#layerMotionBlurStrengthWrap');
    if (chk) {
      chk.onchange = (e) => {
        const enabled = e.target.checked;
        wrap?.classList.toggle('d-none', !enabled);
        this.app.mutateProject(() => {
          this.ensureLayerMotionBlur(layer).enabled = enabled;
        });
      };
    }
    this.bindLiveRange(
      body.querySelector('#rngLayerMbStrength'),
      body.querySelector('#lblLayerMbStrength'),
      mb,
      'strength',
      (v) => `${Math.round(v * 100)}%`
    );
  }

  renderLayer3DExtrudeCardHtml(layer) {
    if (!layer || !['video', 'image', 'text', 'shape'].includes(layer.type)) return '';
    const curFrame = Math.max(0, Math.round(this.app.currentFrame || 0));
    const staticDepth = Math.max(0, Number(layer.transform?.extrudeDepth) || 0);
    const curDepth = (layer.keyframes?.extrudeDepth?.length || 0) > 0
      ? Math.max(0, Number(KeyframeEngine.getValueAtFrame(layer, 'extrudeDepth', curFrame, staticDepth) || 0))
      : staticDepth;
    const hasKf = KeyframeEngine.hasKeyframeAtFrame(layer, 'extrudeDepth', curFrame);
    const customColor = typeof layer.extrudeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(layer.extrudeColor)
      ? layer.extrudeColor
      : '';
    const pickerVal = customColor || '#334155';
    const isPrimShape = layer.type === 'shape' && SHAPE_3D_PRIMITIVES.has(layer.shapeProps?.shapeType);
    const mat = layer.material3d || {};
    const matEnabled = Boolean(mat.enabled || isPrimShape);
    const matPreset = mat.preset || 'matte';
    const metalnessPct = Math.round(Math.max(0, Math.min(1, Number(mat.metalness ?? MATERIAL_3D_PRESETS[matPreset]?.metalness ?? 0.06))) * 100);
    const roughnessPct = Math.round(Math.max(0.02, Math.min(1, Number(mat.roughness ?? MATERIAL_3D_PRESETS[matPreset]?.roughness ?? 0.85))) * 100);
    const bevelPx = Math.max(0, Math.min(10, Number(mat.bevel ?? 1.5)));
    const castShadow = mat.castShadow !== false;
    const receiveShadow = mat.receiveShadow !== false;
    const supportsPbr = layer.type === 'text' || layer.type === 'shape';
    const typeHint = isPrimShape
      ? 'Bangun primitif 3D solid dengan pencahayaan studio, bayangan, & material PBR.'
      : (layer.type === 'shape'
          ? 'Bentuk 2D jadi bangun 3D nyata + material Metal/Kaca/Matte berpencahayaan.'
          : (layer.type === 'text'
              ? 'Teks solid 3D berbevel dengan bayangan, pantulan cahaya, dan material PBR.'
              : 'Memberi ketebalan 3D nyata agar objek bervolume saat diputar 360°.'));
    return `
      <div class="p-2 rounded bg-dark border border-secondary-subtle mt-2 mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <div>
            <span class="small fw-semibold text-warning"><i class="bi bi-box me-1"></i>3D Extrude &amp; Material PBR</span>
            <div class="text-secondary" style="font-size:0.64rem;">${typeHint}</div>
          </div>
          ${isPrimShape ? '' : `
          <div class="d-flex align-items-center gap-1">
            <button id="btnLayerExtrudeReset" type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" title="Matikan ketebalan 3D (0px)">0px</button>
            <button id="btnLayerExtrudeCube" type="button" class="btn btn-xs btn-outline-warning py-0 px-2" title="Set ketebalan 3D standar (48px)">3D 48px</button>
            <button id="btnLayerExtrudeKf" type="button" class="btn btn-xs ${hasKf ? 'btn-info text-dark fw-semibold' : 'btn-outline-info'} py-0 px-2" title="Keyframe ketebalan 3D"><i class="bi bi-diamond-fill"></i></button>
          </div>`}
        </div>
        ${isPrimShape ? '' : `
        <div class="mb-2">
          ${this._sliderHeadHtml({
            labelHtml: `Ketebalan 3D (<span id="lblLayerExtrudeDepth">${Math.round(curDepth)} px</span>)`,
            infoTitle: 'Ketebalan Extrude 3D',
            infoText: 'Menambah kedalaman volume ke belakang (sumbu Z lokal) sehingga teks/bentuk tampak padat 3D dari segala sudut.'
          })}
          <input id="rngLayerExtrudeDepth" type="range" min="0" max="240" step="2" class="form-range" value="${Math.round(curDepth)}" />
        </div>
        <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
          <div class="form-check form-switch mb-0">
            <input class="form-check-input" type="checkbox" id="chkLayerExtrudeCustomColor" ${customColor ? 'checked' : ''} />
            <label class="form-check-label small text-secondary" for="chkLayerExtrudeCustomColor">Warna Sisi Kustom</label>
          </div>
          <input id="inpLayerExtrudeColor" type="color" class="form-control form-control-color form-control-sm ${customColor ? '' : 'opacity-50'}" value="${pickerVal}" style="width:48px;" ${customColor ? '' : 'disabled'} />
        </div>`}
        ${supportsPbr ? `
        <div class="border-top border-secondary-subtle pt-2 mt-1">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="small fw-semibold text-info"><i class="bi bi-lightbulb me-1"></i>Material PBR Berpencahayaan</span>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="chkLayerMat3DEnabled" ${matEnabled ? 'checked' : ''} ${isPrimShape ? 'disabled' : ''} />
            </div>
          </div>
          <div class="d-flex flex-wrap gap-1 mb-2">
            ${Object.values(MATERIAL_3D_PRESETS).map((p) => `
              <button type="button" class="btn btn-xs ${matPreset === p.id && matEnabled ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'} py-0 px-2" data-mat3d-preset="${p.id}">${this.esc(p.label)}</button>
            `).join('')}
          </div>
          <div class="row g-2">
            <div class="col-6">
              <label class="form-label small text-secondary mb-0">Metalness (<span id="lblMat3DMetal">${metalnessPct}%</span>)</label>
              <input id="rngMat3DMetal" type="range" min="0" max="100" step="2" class="form-range" value="${metalnessPct}" />
            </div>
            <div class="col-6">
              <label class="form-label small text-secondary mb-0">Roughness (<span id="lblMat3DRough">${roughnessPct}%</span>)</label>
              <input id="rngMat3DRough" type="range" min="2" max="100" step="2" class="form-range" value="${roughnessPct}" />
            </div>
            ${isPrimShape ? '' : `
            <div class="col-12">
              <label class="form-label small text-secondary mb-0">Bevel Tepi 3D (<span id="lblMat3DBevel">${bevelPx.toFixed(1)} px</span>)</label>
              <input id="rngMat3DBevel" type="range" min="0" max="8" step="0.5" class="form-range" value="${bevelPx}" />
            </div>`}
          </div>
          <div class="d-flex flex-wrap gap-3 mt-1">
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="chkMat3DCastShadow" ${castShadow ? 'checked' : ''} />
              <label class="form-check-label small text-secondary" for="chkMat3DCastShadow">Cast Shadow</label>
            </div>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="chkMat3DRecvShadow" ${receiveShadow ? 'checked' : ''} />
              <label class="form-check-label small text-secondary" for="chkMat3DRecvShadow">Receive Shadow</label>
            </div>
          </div>
        </div>` : ''}
      </div>
    `;
  }

  bindLayer3DExtrudeEvents(body, layer) {
    if (!body || !layer || !['video', 'image', 'text', 'shape'].includes(layer.type)) return;
    const rng = body.querySelector('#rngLayerExtrudeDepth');
    const lbl = body.querySelector('#lblLayerExtrudeDepth');
    if (rng) {
      let startSnapshot = null;
      const captureOnce = () => {
        if (startSnapshot) return;
        startSnapshot = {
          depth: Number(layer.transform?.extrudeDepth || 0),
          kfs: JSON.parse(JSON.stringify(layer.keyframes?.extrudeDepth || []))
        };
      };
      rng.addEventListener('pointerdown', captureOnce);
      rng.addEventListener('focus', captureOnce);
      rng.addEventListener('input', (e) => {
        captureOnce();
        const v = Math.max(0, Math.min(400, Number(e.target.value) || 0));
        if (lbl) lbl.textContent = `${Math.round(v)} px`;
        this.app.setLayerExtrudeDepth(layer, v, false);
      });
      rng.addEventListener('change', (e) => {
        const nextV = Math.max(0, Math.min(400, Number(e.target.value) || 0));
        if (startSnapshot) {
          if (!layer.transform) layer.transform = {};
          layer.transform.extrudeDepth = startSnapshot.depth;
          if (!layer.keyframes) layer.keyframes = {};
          if (startSnapshot.kfs.length > 0) layer.keyframes.extrudeDepth = startSnapshot.kfs;
          else delete layer.keyframes.extrudeDepth;
          startSnapshot = null;
        }
        this.app.setLayerExtrudeDepth(layer, nextV, true);
      });
    }
    body.querySelector('#btnLayerExtrudeReset')?.addEventListener('click', () => {
      if (rng) rng.value = '0';
      if (lbl) lbl.textContent = '0 px';
      this.app.setLayerExtrudeDepth(layer, 0, true);
    });
    body.querySelector('#btnLayerExtrudeCube')?.addEventListener('click', () => {
      if (rng) rng.value = '48';
      if (lbl) lbl.textContent = '48 px';
      this.app.setLayerExtrudeDepth(layer, 48, true);
    });
    body.querySelector('#btnLayerExtrudeKf')?.addEventListener('click', () => {
      const curF = Math.max(0, Math.round(this.app.currentFrame || 0));
      const curVal = Number(rng?.value ?? layer.transform?.extrudeDepth ?? 0) || 0;
      const hadKf = KeyframeEngine.hasKeyframeAtFrame(layer, 'extrudeDepth', curF);
      this.app.mutateProject(() => {
        if (hadKf) {
          KeyframeEngine.removeKeyframe(layer, 'extrudeDepth', curF);
        } else {
          KeyframeEngine.setKeyframe(layer, 'extrudeDepth', curF, curVal);
        }
      });
      this.app.showToast(hadKf ? `Keyframe 3D Extrude dihapus @ F${curF}` : `3D Extrude (${Math.round(curVal)}px) keyframed @ F${curF}`);
    });
    const chkCustom = body.querySelector('#chkLayerExtrudeCustomColor');
    const inpColor = body.querySelector('#inpLayerExtrudeColor');
    if (chkCustom && inpColor) {
      chkCustom.onchange = (e) => {
        const on = e.target.checked;
        inpColor.disabled = !on;
        inpColor.classList.toggle('opacity-50', !on);
        this.app.mutateProject(() => {
          layer.extrudeColor = on ? (inpColor.value || '#334155') : '';
        });
      };
      inpColor.oninput = (e) => {
        layer.extrudeColor = e.target.value;
        this.app.renderPreview();
      };
      inpColor.onchange = (e) => {
        this.app.mutateProject(() => {
          layer.extrudeColor = e.target.value;
        });
      };
    }

    // Material 3D PBR bindings (for text and shapes)
    const ensureMat = () => {
      if (!layer.material3d) layer.material3d = { enabled: false, preset: 'matte', metalness: 0.06, roughness: 0.85, bevel: 1.5, emissiveIntensity: 0, tintColor: '', castShadow: true, receiveShadow: true };
      return layer.material3d;
    };
    const rerenderOwner = () => {
      if (layer.type === 'text') this.renderTextKeyframePanel({ force: true });
      else if (layer.type === 'shape') this.renderShapeStylePanel({ force: true });
    };
    body.querySelector('#chkLayerMat3DEnabled')?.addEventListener('change', (e) => {
      const enabled = e.target.checked;
      this.app.mutateProject(() => {
        const m = ensureMat();
        m.enabled = enabled;
        if (enabled && (!layer.transform?.extrudeDepth || layer.transform.extrudeDepth < 2)) {
          if (!layer.transform) layer.transform = {};
          layer.transform.extrudeDepth = layer.type === 'text' ? 24 : 36;
        }
      });
      if (enabled && !this.app.viewport3D?.enabled) {
        this.app.setViewport3DEnabled(true);
      }
      rerenderOwner();
    });
    body.querySelectorAll('[data-mat3d-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.mat3dPreset;
        const spec = MATERIAL_3D_PRESETS[pid];
        if (!spec) return;
        this.app.mutateProject(() => {
          const m = ensureMat();
          m.enabled = true;
          m.preset = spec.id;
          m.metalness = spec.metalness;
          m.roughness = spec.roughness;
          m.emissiveIntensity = spec.emissiveIntensity || 0;
          m.tintColor = spec.tintColor || '';
          if (!layer.transform) layer.transform = {};
          const isPrim = layer.type === 'shape' && SHAPE_3D_PRIMITIVES.has(layer.shapeProps?.shapeType);
          if (!isPrim && (!layer.transform.extrudeDepth || layer.transform.extrudeDepth < 2)) {
            layer.transform.extrudeDepth = layer.type === 'text' ? 24 : 36;
          }
        });
        if (!this.app.viewport3D?.enabled) this.app.setViewport3DEnabled(true);
        this.app.showToast(`Material 3D: ${spec.label}`);
        rerenderOwner();
      });
    });
    const bindMatRange = (sel, lblSel, key, scaleFn, fmtFn) => {
      const el = body.querySelector(sel);
      if (!el) return;
      let startVal = null;
      el.addEventListener('pointerdown', () => { startVal = ensureMat()[key]; });
      el.addEventListener('input', (e) => {
        if (startVal === null) startVal = ensureMat()[key];
        const raw = scaleFn(Number(e.target.value));
        const m = ensureMat();
        m.enabled = true;
        m[key] = raw;
        const lblNode = body.querySelector(lblSel);
        if (lblNode) lblNode.textContent = fmtFn(raw, Number(e.target.value));
        this.app.renderPreview();
      });
      el.addEventListener('change', (e) => {
        const raw = scaleFn(Number(e.target.value));
        const m = ensureMat();
        if (startVal !== null) m[key] = startVal;
        startVal = null;
        this.app.mutateProject(() => {
          m.enabled = true;
          m[key] = raw;
        });
      });
    };
    bindMatRange('#rngMat3DMetal', '#lblMat3DMetal', 'metalness', (v) => Math.max(0, Math.min(1, v / 100)), (_r, v) => `${Math.round(v)}%`);
    bindMatRange('#rngMat3DRough', '#lblMat3DRough', 'roughness', (v) => Math.max(0.02, Math.min(1, v / 100)), (_r, v) => `${Math.round(v)}%`);
    bindMatRange('#rngMat3DBevel', '#lblMat3DBevel', 'bevel', (v) => Math.max(0, Math.min(10, v)), (r) => `${r.toFixed(1)} px`);
    body.querySelector('#chkMat3DCastShadow')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { ensureMat().castShadow = e.target.checked; });
    });
    body.querySelector('#chkMat3DRecvShadow')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { ensureMat().receiveShadow = e.target.checked; });
    });
  }

  bindLiveRange(inputEl, labelEl, obj, key, fmtFn) {
    if (!inputEl) return;
    let startVal = obj[key];
    let captured = false;
    const capture = () => {
      if (!captured) {
        startVal = obj[key];
        captured = true;
      }
    };
    inputEl.addEventListener('pointerdown', capture);
    inputEl.addEventListener('focus', capture);
    inputEl.addEventListener('input', (e) => {
      capture();
      const v = Number(e.target.value);
      obj[key] = v;
      if (labelEl) labelEl.textContent = fmtFn(v);
      this.app.renderPreview();
    });
    inputEl.addEventListener('change', (e) => {
      const nextVal = Number(e.target.value);
      obj[key] = startVal;
      captured = false;
      this.app.mutateProject(() => {
        obj[key] = nextVal;
      });
    });
  }

  bindChromaLiveRange(inputEl, labelEl, layer, fx, key, fmtFn) {
    if (!inputEl) return;
    let startVal = fx[key];
    let captured = false;
    const capture = () => {
      if (!captured) {
        startVal = fx[key];
        captured = true;
      }
    };
    inputEl.addEventListener('pointerdown', capture);
    inputEl.addEventListener('focus', capture);
    inputEl.addEventListener('input', (e) => {
      capture();
      const v = Number(e.target.value);
      fx.removeBgMode = 'chroma';
      fx.chromaEnabled = true;
      fx[key] = v;
      if (labelEl) labelEl.textContent = fmtFn(v);
      this.app.pushRealtimeChromaUniforms?.(layer);
    });
    inputEl.addEventListener('change', (e) => {
      const nextVal = Number(e.target.value);
      fx[key] = startVal;
      captured = false;
      this.app.mutateProject(() => {
        fx.removeBgMode = 'chroma';
        fx.chromaEnabled = true;
        fx[key] = nextVal;
      });
    });
  }

  buildChromaKeyCardHtml(layer, fx, { showEnableToggle = false } = {}) {
    const isChromaOn = fx.removeBgMode === 'chroma' || (fx.removeBgMode !== 'auto' && Boolean(fx.chromaEnabled));
    const chromaColorUpper = String(fx.chromaColor || '#00FF00').toUpperCase();
    const chromaSwatches = ['#00D13B', '#00FF00', '#0055FF', '#00C2FF', '#0A0A0A', '#F5F5F5'];
    const canPickColor = layer.type === 'video' || layer.type === 'image';
    const simVal = fx.chromaSimilarity ?? 0.35;
    const intVal = fx.chromaIntensity ?? 1.0;
    const smVal = fx.chromaSmoothness ?? 0.12;
    const spVal = fx.chromaSpill ?? 0.5;
    return `
      <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
        <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
          ${showEnableToggle ? `
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="fxChromaOn" ${isChromaOn ? 'checked' : ''} />
              <label class="form-check-label small fw-semibold text-success" for="fxChromaOn">Chroma Key <span class="badge bg-success-subtle text-success border border-success-subtle ms-1" style="font-size:0.60rem;">GPU GLES</span></label>
            </div>
          ` : `
            <span class="small fw-semibold text-success"><i class="bi bi-eyedropper me-1"></i>Chroma Key <span class="badge bg-success-subtle text-success border border-success-subtle ms-1" style="font-size:0.60rem;">GPU GLES</span></span>
          `}
          <button id="btnChromaReset" type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" title="Reset Chroma Key">Reset</button>
        </div>
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <button id="btnChromaEyedropper" type="button" class="btn btn-xs btn-success text-dark fw-semibold px-2 py-1" ${canPickColor ? '' : 'disabled'}>
            <i class="bi bi-eyedropper me-1"></i>Eyedropper
          </button>
          <div class="d-flex align-items-center gap-1">
            ${chromaSwatches.map((hex) => `
              <button type="button" class="mf-chroma-preset-dot ${chromaColorUpper === hex ? 'active' : ''}" data-chroma-preset="${hex}" style="background:${hex};" title="Use ${hex}"></button>
            `).join('')}
            <input id="fxChromaColor" type="color" class="form-control form-control-color form-control-sm ms-1" style="width:36px;height:26px;" value="${fx.chromaColor || '#00FF00'}" title="Key Color" />
          </div>
        </div>
        <div class="row g-2">
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Tolerance (<span id="lblChromaSim">${Math.round(simVal * 100)}%</span>)`,
              infoTitle: 'Tolerance',
              infoText: 'Mengatur jangkauan kemiripan warna green/blue screen yang dihapus.'
            })}
            <input id="fxChromaSim" type="range" min="0.02" max="0.80" step="0.01" class="form-range" value="${simVal}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Intensity (<span id="lblChromaInt">${Math.round(intVal * 100)}%</span>)`,
              infoTitle: 'Intensity',
              infoText: 'Mengatur kekuatan penghapusan latar belakang Chroma Key (0%–100%).'
            })}
            <input id="fxChromaInt" type="range" min="0" max="1" step="0.01" class="form-range" value="${intVal}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Edge Softness (<span id="lblChromaSm">${Math.round(smVal * 100)}%</span>)`,
              infoTitle: 'Edge Softness',
              infoText: 'Melembutkan transisi tepi dan bayangan area yang dihapus agar tidak bergerigi.'
            })}
            <input id="fxChromaSm" type="range" min="0.01" max="0.45" step="0.01" class="form-range" value="${smVal}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Spill Suppression (<span id="lblChromaSp">${Math.round(spVal * 100)}%</span>)`,
              infoTitle: 'Spill Suppression',
              infoText: 'Menghilangkan pantulan warna hijau/biru yang menempel pada tepi subjek.'
            })}
            <input id="fxChromaSp" type="range" min="0" max="1" step="0.01" class="form-range" value="${spVal}" />
          </div>
        </div>
      </div>
    `;
  }

  bindChromaKeyCardEvents(body, layer, fx, { onRefresh = null } = {}) {
    if (!body || !layer || !fx) return;
    body.querySelector('#fxChromaOn')?.addEventListener('change', (e) => {
      const enabled = e.target.checked;
      this.app.mutateProject(() => {
        fx.chromaEnabled = enabled;
        fx.removeBgMode = enabled ? 'chroma' : 'none';
      });
    });
    body.querySelector('#btnChromaEyedropper')?.addEventListener('click', () => {
      this.app.startChromaColorPicker(layer.id);
    });
    const syncColorUi = (hexVal) => {
      const upper = String(hexVal || '#00FF00').toUpperCase();
      const colInput = body.querySelector('#fxChromaColor');
      if (colInput && colInput.value.toUpperCase() !== upper) colInput.value = hexVal;
      body.querySelectorAll('[data-chroma-preset]').forEach((d) => {
        d.classList.toggle('active', String(d.dataset.chromaPreset || '').toUpperCase() === upper);
      });
    };
    body.querySelectorAll('[data-chroma-preset]').forEach((dot) => {
      dot.onclick = () => {
        const picked = dot.dataset.chromaPreset || '#00FF00';
        this.app.mutateProject(() => {
          fx.removeBgMode = 'chroma';
          fx.chromaEnabled = true;
          fx.chromaColor = picked;
        });
        syncColorUi(picked);
        onRefresh?.();
      };
    });
    const colorInput = body.querySelector('#fxChromaColor');
    if (colorInput) {
      let startCol = fx.chromaColor || '#00FF00';
      let colCaptured = false;
      const capCol = () => {
        if (!colCaptured) {
          startCol = fx.chromaColor || '#00FF00';
          colCaptured = true;
        }
      };
      colorInput.addEventListener('pointerdown', capCol);
      colorInput.addEventListener('input', (e) => {
        capCol();
        fx.removeBgMode = 'chroma';
        fx.chromaEnabled = true;
        fx.chromaColor = e.target.value;
        syncColorUi(e.target.value);
        this.app.pushRealtimeChromaUniforms?.(layer);
      });
      colorInput.addEventListener('change', (e) => {
        const nextCol = e.target.value;
        fx.chromaColor = startCol;
        colCaptured = false;
        this.app.mutateProject(() => {
          fx.removeBgMode = 'chroma';
          fx.chromaEnabled = true;
          fx.chromaColor = nextCol;
        });
        syncColorUi(nextCol);
        onRefresh?.();
      });
    }
    body.querySelector('#btnChromaReset')?.addEventListener('click', () => {
      this.app.mutateProject(() => {
        fx.chromaColor = '#00FF00';
        fx.chromaSimilarity = 0.35;
        fx.chromaIntensity = 1.0;
        fx.chromaSmoothness = 0.12;
        fx.chromaSpill = 0.5;
      });
      onRefresh?.();
    });
    this.bindChromaLiveRange(body.querySelector('#fxChromaSim'), body.querySelector('#lblChromaSim'), layer, fx, 'chromaSimilarity', (v) => `${Math.round(v * 100)}%`);
    this.bindChromaLiveRange(body.querySelector('#fxChromaInt'), body.querySelector('#lblChromaInt'), layer, fx, 'chromaIntensity', (v) => `${Math.round(v * 100)}%`);
    this.bindChromaLiveRange(body.querySelector('#fxChromaSm'), body.querySelector('#lblChromaSm'), layer, fx, 'chromaSmoothness', (v) => `${Math.round(v * 100)}%`);
    this.bindChromaLiveRange(body.querySelector('#fxChromaSp'), body.querySelector('#lblChromaSp'), layer, fx, 'chromaSpill', (v) => `${Math.round(v * 100)}%`);
  }

  bindTemplatePreviewTiles(rootEl, tileSelector, onToggleCallback = null) {
    if (!rootEl) return;
    const tiles = [...rootEl.querySelectorAll(tileSelector)];
    const togglePreview = (tile) => {
      const wasPreviewing = tile.classList.contains('is-previewing');
      tiles.forEach((other) => other.classList.remove('is-previewing'));
      const nowPreviewing = !wasPreviewing;
      if (nowPreviewing) {
        void tile.offsetWidth;
        tile.classList.add('is-previewing');
      }
      if (typeof onToggleCallback === 'function') {
        onToggleCallback(tile, nowPreviewing);
      }
    };
    tiles.forEach((tile) => {
      tile.addEventListener('click', (e) => {
        if (e.target.closest('.mf-tile-add-btn, .mf-anim-unit-toggle, .mf-tile-fav-btn')) return;
        togglePreview(tile);
      });
      tile.addEventListener('keydown', (e) => {
        if (e.target.closest('.mf-tile-add-btn, .mf-anim-unit-toggle, .mf-tile-fav-btn')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          togglePreview(tile);
        }
      });
    });
  }

  _speedVToY(v) {
    const lv = Math.log2(Math.max(0.25, Math.min(5.0, Number(v) || 1)));
    return 104 - ((lv + 2) / 4.321928) * 90;
  }

  _speedYToV(y) {
    const norm = Math.max(0, Math.min(1, (104 - y) / 90));
    const val = Math.pow(2, norm * 4.321928 - 2);
    return Number(Math.max(0.25, Math.min(5.0, val)).toFixed(2));
  }

  _buildSpeedCurveSvgPaths(pts) {
    const toX = (t) => 14 + Math.max(0, Math.min(1, t)) * 252;
    const samples = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const v = TimelineEngine.evaluateCurveArrayFactor(pts, u);
      samples.push([toX(u), this._speedVToY(v)]);
    }
    const lineD = samples.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L ${samples[samples.length - 1][0].toFixed(1)} 106 L ${samples[0][0].toFixed(1)} 106 Z`;
    return { lineD, areaD, toX };
  }

  renderSpeedCurveEditorHtml(layer) {
    const curCurve = layer.speedCurve || 'none';
    const hasCustom = Array.isArray(layer.customSpeedCurve) && layer.customSpeedCurve.length >= 2;
    const pts = TimelineEngine.getLayerSpeedCurvePoints(layer);
    const activeIdx = Math.max(0, Math.min(pts.length - 1, this.selectedSpeedPtIdx || 0));
    const activePt = pts[activeIdx] || [0, 1];
    const canDelPt = pts.length > 2 && activeIdx > 0 && activeIdx < pts.length - 1;
    const { lineD, areaD, toX } = this._buildSpeedCurveSvgPaths(pts);
    const y1x = this._speedVToY(1.0).toFixed(1);
    const y2x = this._speedVToY(2.0).toFixed(1);
    const y05x = this._speedVToY(0.5).toFixed(1);

    const pal = getActiveDocumentAccentColors();
    const miniCurveSvg = (presetPts) => {
      const d = presetPts.map(([t, v], idx) => {
        const x = 4 + t * 56;
        const y = 26 - Math.min(3, Math.max(0.2, v)) * 7.5;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join(' ');
      return `<svg viewBox="0 0 64 28" style="width:60px;height:24px;display:block;margin:0 auto;"><path d="${d}" fill="none" stroke="${pal.accent}" stroke-width="2" stroke-linecap="round"/></svg>`;
    };

    return `
      <div>
        <div class="d-flex justify-content-between align-items-center mb-1">
          <label class="form-label small text-secondary mb-0">
            <i class="bi bi-bezier2 text-info me-1"></i>Speed Curve ${hasCustom ? '<span class="badge bg-info ms-1" style="font-size:0.55rem;">Custom</span>' : ''}
          </label>
          <div class="d-flex align-items-center gap-1">
            <span id="lblCurveActivePt" class="badge bg-dark border border-info-subtle text-info">${Number(activePt[1]).toFixed(2)}x @ ${Math.round(activePt[0] * 100)}%</span>
            <button id="btnSpeedCurveDelPt" type="button" class="btn btn-xs btn-outline-warning py-0 px-2" ${canDelPt ? '' : 'disabled'}>Del Pt</button>
            <button id="btnSpeedCurveReset" type="button" class="btn btn-xs btn-outline-secondary py-0 px-2">Reset 1x</button>
          </div>
        </div>
        <div class="mf-speed-curve-editor mb-2">
          <svg id="svgSpeedCurveEditor" viewBox="0 0 280 118" class="mf-speed-curve-svg">
            <defs>
              <linearGradient id="mfSpeedFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${pal.accent}" stop-opacity="0.34"/>
                <stop offset="100%" stop-color="${pal.accent}" stop-opacity="0.02"/>
              </linearGradient>
            </defs>
            <line x1="14" y1="${y2x}" x2="266" y2="${y2x}" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
            <line x1="14" y1="${y1x}" x2="266" y2="${y1x}" stroke="rgba(${pal.rgb},0.38)" stroke-dasharray="4 3" stroke-width="1"/>
            <line x1="14" y1="${y05x}" x2="266" y2="${y05x}" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
            <text x="2" y="${Number(y2x) + 3}" fill="#6e7f9c" font-size="7.5">2x</text>
            <text x="2" y="${Number(y1x) + 3}" fill="${pal.accent}" font-size="7.5">1x</text>
            <text x="2" y="${Number(y05x) + 3}" fill="#6e7f9c" font-size="7.5">.5</text>
            <path id="svgSpeedArea" d="${areaD}" fill="url(#mfSpeedFill)"/>
            <path id="svgSpeedPath" d="${lineD}" fill="none" stroke="${pal.accent}" stroke-width="2.4" stroke-linecap="round"/>
            ${pts.map(([t, v], idx) => `
              <circle class="mf-speed-pt" data-pt-idx="${idx}" cx="${toX(t).toFixed(1)}" cy="${this._speedVToY(v).toFixed(1)}"
                r="${idx === activeIdx ? 6.5 : 5}"
                fill="${idx === activeIdx ? '#ffffff' : pal.accent}"
                stroke="#071018" stroke-width="2" />
            `).join('')}
          </svg>
          <div class="text-secondary d-flex justify-content-between px-1" style="font-size:0.62rem;">
            <span>Geser titik untuk lengkungan Bezier halus</span>
            <span>Tap garis untuk tambah titik</span>
          </div>
        </div>
        <div class="d-flex gap-1 overflow-x-auto pb-1">
          ${Object.entries(SPEED_CURVE_PRESETS).map(([key, preset]) => `
            <button type="button" class="mf-speed-curve-card ${!hasCustom && curCurve === key ? 'active' : ''}" data-speed-curve="${key}">
              ${miniCurveSvg(preset.pts)}
              <div style="font-size:0.62rem;" class="text-light text-truncate">${preset.label}</div>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  bindSpeedCurveEditorEvents(body, layer) {
    body.querySelectorAll('[data-speed-curve]').forEach((btn) => {
      btn.onclick = () => {
        const curveId = btn.dataset.speedCurve;
        const presetPts = SPEED_CURVE_PRESETS[curveId]?.pts || [[0, 1], [1, 1]];
        this.selectedSpeedPtIdx = Math.min(1, presetPts.length - 1);
        this.app.mutateProject(() => {
          layer.speedCurve = curveId;
          layer.customSpeedCurve = curveId === 'none' ? null : presetPts.map(([t, v]) => [t, v]);
        });
        this.app.showToast(`Speed Curve: ${SPEED_CURVE_PRESETS[curveId]?.label || curveId}`);
      };
    });

    body.querySelector('#btnSpeedCurveReset')?.addEventListener('click', () => {
      this.selectedSpeedPtIdx = 0;
      this.app.mutateProject(() => {
        layer.speedCurve = 'none';
        layer.customSpeedCurve = null;
      });
      this.app.showToast('Speed Curve reset to 1.0x Normal');
    });

    body.querySelector('#btnSpeedCurveDelPt')?.addEventListener('click', () => {
      const pts = TimelineEngine.getLayerSpeedCurvePoints(layer).map(([t, v]) => [t, v]);
      const idx = this.selectedSpeedPtIdx;
      if (pts.length <= 2 || idx <= 0 || idx >= pts.length - 1) return;
      pts.splice(idx, 1);
      this.selectedSpeedPtIdx = Math.max(0, idx - 1);
      this.app.mutateProject(() => {
        layer.speedCurve = 'custom';
        layer.customSpeedCurve = pts;
      });
    });

    const svg = body.querySelector('#svgSpeedCurveEditor');
    if (!svg) return;

    const clientToSvg = (e) => {
      const rect = svg.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 280;
      const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 118;
      return { sx, sy };
    };

    const repaintSvgInPlace = (pts, activeIdx) => {
      const { lineD, areaD, toX } = this._buildSpeedCurveSvgPaths(pts);
      const pathEl = svg.querySelector('#svgSpeedPath');
      const areaEl = svg.querySelector('#svgSpeedArea');
      if (pathEl) pathEl.setAttribute('d', lineD);
      if (areaEl) areaEl.setAttribute('d', areaD);
      const curAccent = getActiveDocumentAccentColors().accent;
      svg.querySelectorAll('.mf-speed-pt').forEach((c) => {
        const idx = Number(c.dataset.ptIdx);
        const pt = pts[idx];
        if (!pt) return;
        c.setAttribute('cx', toX(pt[0]).toFixed(1));
        c.setAttribute('cy', this._speedVToY(pt[1]).toFixed(1));
        c.setAttribute('r', idx === activeIdx ? '6.5' : '5');
        c.setAttribute('fill', idx === activeIdx ? '#ffffff' : curAccent);
      });
      const lbl = body.querySelector('#lblCurveActivePt');
      const ap = pts[activeIdx];
      if (lbl && ap) {
        lbl.textContent = `${Number(ap[1]).toFixed(2)}x @ ${Math.round(ap[0] * 100)}%`;
      }
    };

    let dragState = null;
    svg.addEventListener('pointerdown', (e) => {
      const ptEl = e.target.closest('.mf-speed-pt');
      if (!ptEl) {
        const { sx, sy } = clientToSvg(e);
        const newT = Number(Math.max(0.04, Math.min(0.96, (sx - 14) / 252)).toFixed(3));
        const newV = this._speedYToV(sy);
        const pts = TimelineEngine.getLayerSpeedCurvePoints(layer).map(([t, v]) => [t, v]);
        pts.push([newT, newV]);
        pts.sort((a, b) => a[0] - b[0]);
        this.selectedSpeedPtIdx = pts.findIndex((p) => p[0] === newT && p[1] === newV);
        this.app.mutateProject(() => {
          layer.speedCurve = 'custom';
          layer.customSpeedCurve = pts;
        });
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const idx = Number(ptEl.dataset.ptIdx);
      const pts = TimelineEngine.getLayerSpeedCurvePoints(layer).map(([t, v]) => [t, v]);
      if (idx < 0 || idx >= pts.length) return;
      this.selectedSpeedPtIdx = idx;
      const prevState = {
        speedCurve: layer.speedCurve || 'none',
        customSpeedCurve: layer.customSpeedCurve ? layer.customSpeedCurve.map(([t, v]) => [t, v]) : null
      };
      dragState = { idx, pts, prevState, moved: false };
      try { svg.setPointerCapture(e.pointerId); } catch {}
    });

    svg.addEventListener('pointermove', (e) => {
      if (!dragState) return;
      dragState.moved = true;
      const { sx, sy } = clientToSvg(e);
      const { idx, pts } = dragState;
      let nextT = Math.max(0, Math.min(1, (sx - 14) / 252));
      if (idx === 0) nextT = 0;
      else if (idx === pts.length - 1) nextT = 1;
      else {
        const minT = pts[idx - 1][0] + 0.03;
        const maxT = pts[idx + 1][0] - 0.03;
        nextT = Math.max(minT, Math.min(maxT, nextT));
      }
      const nextV = this._speedYToV(sy);
      pts[idx] = [Number(nextT.toFixed(3)), nextV];
      layer.speedCurve = 'custom';
      layer.customSpeedCurve = pts.map(([t, v]) => [t, v]);
      repaintSvgInPlace(pts, idx);
      this.app.renderPreview();
    });

    const endDrag = () => {
      if (!dragState) return;
      const { idx, pts, prevState, moved } = dragState;
      dragState = null;
      if (!moved) {
        this.renderClipToolsPanel({ force: true });
        return;
      }
      const finalPts = pts.map(([t, v]) => [t, v]);
      layer.speedCurve = prevState.speedCurve;
      layer.customSpeedCurve = prevState.customSpeedCurve;
      this.selectedSpeedPtIdx = idx;
      this.app.mutateProject(() => {
        layer.speedCurve = 'custom';
        layer.customSpeedCurve = finalPts;
      });
    };
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
  }

  bindTransitionDragToSeam(rootEl, tileAttr) {
    if (!rootEl) return;
    rootEl.querySelectorAll(`[${tileAttr}]`).forEach((tile) => {
      tile.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.mf-tile-add-btn')) return;
        const typeId = tile.getAttribute(tileAttr);
        if (!typeId || typeId === 'none') return;
        const label = tile.querySelector('.mf-tile-label')?.textContent?.trim() || typeId;
        const startX = e.clientX;
        const startY = e.clientY;
        const sheetEl = tile.closest('.offcanvas');
        let dragging = false;
        let ghost = null;
        let hoveredBtn = null;

        const clearHover = () => {
          if (hoveredBtn) hoveredBtn.classList.remove('drop-hover');
          hoveredBtn = null;
        };

        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          clearHover();
          if (ghost) { ghost.remove(); ghost = null; }
          if (sheetEl) {
            sheetEl.style.opacity = '';
            sheetEl.style.pointerEvents = '';
          }
        };

        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          if (!dragging) {
            // Drag upward toward timeline or outside tile stage starts Drag-to-Seam mode
            if (dy < -24 || Math.hypot(dx, dy) > 42) {
              dragging = true;
              ghost = document.createElement('div');
              ghost.className = 'mf-trans-drag-ghost';
              ghost.innerHTML = `<i class="bi bi-intersect me-1"></i>${this.esc(label)}`;
              document.body.appendChild(ghost);
              if (sheetEl) {
                sheetEl.style.opacity = '0.26';
                sheetEl.style.pointerEvents = 'none';
              }
            } else {
              return;
            }
          }
          if (ghost) {
            ghost.style.left = `${ev.clientX}px`;
            ghost.style.top = `${ev.clientY}px`;
          }
          const seams = [...document.querySelectorAll('.mf-trans-seam-btn')];
          let nearest = null;
          let bestDist = 44;
          for (const s of seams) {
            const r = s.getBoundingClientRect();
            const cx = (r.left + r.right) * 0.5;
            const cy = (r.top + r.bottom) * 0.5;
            const d = Math.hypot(ev.clientX - cx, ev.clientY - cy);
            if (d < bestDist) {
              bestDist = d;
              nearest = s;
            }
          }
          if (hoveredBtn !== nearest) {
            clearHover();
            if (nearest) {
              nearest.classList.add('drop-hover');
              hoveredBtn = nearest;
            }
          }
        };

        const onUp = () => {
          const dropSeam = hoveredBtn;
          const wasDragging = dragging;
          cleanup();
          if (wasDragging && dropSeam) {
            tile.dataset.suppressClickOnce = '1';
            const leftId = dropSeam.dataset.leftId;
            const rightId = dropSeam.dataset.rightId;
            if (leftId && rightId) {
              this.app.applyTransitionFromDrag(leftId, rightId, typeId);
            }
          }
        };

        const onCancel = () => cleanup();
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      });
    });
  }

  renderStylePanel(opts = {}) {
    if (opts.force) {
      if (this.activeStyleTab === 'camera') this.renderCameraPanel({ force: true });
      else if (this.activeStyleTab === 'mask') this.renderMaskPanel({ force: true });
      else if (this.activeStyleTab === 'tracker') this.renderTrackerPanel({ force: true });
      else if (this.activeStyleTab === 'fx') {
        if (this.activeFxSubTab === 'filters') this.renderFiltersPanel({ force: true });
        else if (this.activeFxSubTab === 'effects') this.renderEffectsPanel({ force: true });
        else this.renderAdjustPanel({ force: true });
      } else {
        const sel = this.app.getSelectedLayer();
        if (sel?.type === 'text') this.renderTextKeyframePanel({ force: true });
        else if (sel?.type === 'shape') this.renderShapeStylePanel({ force: true });
        else this.renderClipToolsPanel({ force: true });
      }
      return;
    }
    this.refreshAll(opts);
  }

  renderTextTemplatesPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetTextTemplates')) return;
    const body = document.getElementById('textTemplatesBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();
    const isTextSel = Boolean(layer && layer.type === 'text' && layer.textProps);

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
        <span class="small text-secondary">${isTextSel ? 'Tap preset untuk menerapkan ke teks terpilih:' : 'Tap preset untuk menambahkan teks baru ke timeline:'}</span>
        ${isTextSel ? `<button id="btnTplOpenDraw" type="button" class="btn btn-xs btn-outline-warning py-1 px-2 flex-shrink-0"><i class="bi bi-brush me-1"></i>Draw</button>` : ''}
      </div>
      ${this._renderTextTemplateGridSection({
        mode: isTextSel ? 'apply' : 'insert',
        activeTemplateId: isTextSel ? (layer.textTemplateId || null) : null,
        scrollKey: 'tpl_panel_cats',
        searchId: 'inpTplPanelSearch'
      })}
    `);

    body.querySelector('#btnTplOpenDraw')?.addEventListener('click', () => this.app.openDrawModal());
    this._bindTextTemplateGridSection(body, {
      mode: isTextSel ? 'apply' : 'insert',
      searchId: 'inpTplPanelSearch',
      rerenderFn: () => this.renderTextTemplatesPanel({ force: true }),
      onSelectTemplate: (tpl) => {
        if (isTextSel) {
          if (tpl.textProps?.fontFamily) {
            this.app.ensureCanvasFontLoaded?.(tpl.textProps.fontFamily, tpl.textProps.fontWeight, tpl.textProps.italic);
          }
          let spawnedShapes = 0;
          this.app.mutateProject(() => {
            const res = TimelineEngine.applyTextTemplate(this.app.project, layer, tpl, {
              replaceText: !String(layer.textProps?.text || '').trim()
            });
            spawnedShapes = res?.shapeLayers?.length || 0;
          });
          this.app.showToast(spawnedShapes > 0
            ? `Applied "${tpl.label}" (+${spawnedShapes} shape animasi)`
            : `Applied "${tpl.label}" template`);
        } else {
          this.app.insertTextTemplate(tpl);
        }
      }
    });
  }

  renderBubblePanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetBubble')) return;
    const body = document.getElementById('bubbleBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();
    if (!layer || layer.type !== 'text' || !layer.textProps) {
      body.innerHTML = `<div class="text-center text-secondary py-4 small">Pilih layer Teks untuk mengatur Text Bubble &amp; Label Pill.</div>`;
      return;
    }
    const tp = layer.textProps;
    this.setBodyHtmlPreservingScroll(body, `
      <div class="p-2 rounded bg-dark border border-secondary-subtle">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <div class="form-check form-switch mb-0">
            <input class="form-check-input" type="checkbox" id="txtBgEnabled" ${tp.bgEnabled ? 'checked' : ''} />
            <label class="form-check-label small fw-semibold text-info" for="txtBgEnabled">Text Bubble / Label Pill</label>
          </div>
          <input id="txtBgColor" type="color" class="form-control form-control-color form-control-sm" style="width:46px;" value="${tp.bgColor || '#0B0E14'}" />
        </div>
        <div class="row g-2">
          <div class="col-4">
            ${this._sliderHeadHtml({
              labelHtml: `Bg Op (<span id="lblTxtBgOp">${Math.round((tp.bgOpacity ?? 0.78) * 100)}%</span>)`,
              infoTitle: 'Bg Opacity',
              infoText: 'Mengatur transparansi latar belakang gelembung/kotak label teks.'
            })}
            <input id="txtBgOp" type="range" min="0.1" max="1" step="0.05" class="form-range" value="${tp.bgOpacity ?? 0.78}" />
          </div>
          <div class="col-4">
            ${this._sliderHeadHtml({
              labelHtml: `Radius (<span id="lblTxtBgRad">${tp.bgRadius ?? 16}</span>)`,
              infoTitle: 'Bubble Radius',
              infoText: 'Mengatur seberapa membulat sudut latar belakang gelembung teks.'
            })}
            <input id="txtBgRad" type="range" min="0" max="48" step="2" class="form-range" value="${tp.bgRadius ?? 16}" />
          </div>
          <div class="col-4">
            ${this._sliderHeadHtml({
              labelHtml: `Pad (<span id="lblTxtBgPad">${tp.bgPadding ?? 20}</span>)`,
              infoTitle: 'Bubble Padding',
              infoText: 'Mengatur jarak ruang tepi di dalam gelembung di sekeliling huruf teks.'
            })}
            <input id="txtBgPad" type="range" min="4" max="48" step="2" class="form-range" value="${tp.bgPadding ?? 20}" />
          </div>
          <div class="col-6">
            <label class="form-label small text-secondary mb-0">Border W</label>
            <input id="txtBgStrokeW" type="number" min="0" max="16" class="form-control form-control-sm" value="${tp.bgStrokeWidth ?? 0}" />
          </div>
          <div class="col-6">
            <label class="form-label small text-secondary mb-0">Border Color</label>
            <input id="txtBgStrokeCol" type="color" class="form-control form-control-color form-control-sm w-100" value="${tp.bgStrokeColor || '#A3FF12'}" />
          </div>
        </div>
      </div>
    `);
    body.querySelector('#txtBgEnabled')?.addEventListener('change', (e) => this.app.mutateProject(() => { tp.bgEnabled = e.target.checked; }));
    body.querySelector('#txtBgColor')?.addEventListener('change', (e) => this.app.mutateProject(() => { tp.bgColor = e.target.value; tp.bgEnabled = true; }));
    body.querySelector('#txtBgStrokeW')?.addEventListener('change', (e) => this.app.mutateProject(() => { tp.bgStrokeWidth = Math.max(0, Number(e.target.value) || 0); tp.bgEnabled = true; }));
    body.querySelector('#txtBgStrokeCol')?.addEventListener('change', (e) => this.app.mutateProject(() => { tp.bgStrokeColor = e.target.value; tp.bgEnabled = true; }));
    this.bindLiveRange(body.querySelector('#txtBgOp'), body.querySelector('#lblTxtBgOp'), tp, 'bgOpacity', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#txtBgRad'), body.querySelector('#lblTxtBgRad'), tp, 'bgRadius', (v) => String(Math.round(v)));
    this.bindLiveRange(body.querySelector('#txtBgPad'), body.querySelector('#lblTxtBgPad'), tp, 'bgPadding', (v) => String(Math.round(v)));
  }

  renderTtsCapsPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetTtsCaps')) return;
    const body = document.getElementById('ttsCapsBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();
    const tp = layer?.type === 'text' ? layer.textProps : null;

    this.setBodyHtmlPreservingScroll(body, `
      <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
        <div class="small fw-semibold text-info mb-1"><i class="bi bi-megaphone-fill me-1"></i>Text-to-Speech (Generate Voice Clip)</div>
        ${tp ? `
          <div class="input-group input-group-sm mb-2">
            <select id="txtTtsStyle" class="form-select">
              <option value="natural">Natural Voice</option>
              <option value="deep">Deep Narrator</option>
              <option value="high">Energetic High</option>
              <option value="fast">Fast Commentary</option>
              <option value="calm">Calm Story</option>
            </select>
            <button id="btnTextTtsSpeak" type="button" class="btn mf-btn-accent fw-semibold"><i class="bi bi-soundwave me-1"></i>Generate Voice</button>
          </div>
          <div id="lblTtsStatus" class="small text-secondary">${this.esc(this.app.ttsStatusText || 'Synthesizes current text into an Audio track at playhead.')}</div>
        ` : `<div class="small text-secondary">Pilih layer Teks terlebih dahulu untuk membuat suara TTS.</div>`}
      </div>
      <button id="btnTextOpenCaptions" type="button" class="btn btn-sm btn-outline-info w-100">
        <i class="bi bi-badge-cc me-1"></i>Open Batch .SRT / Lyrics Captions Importer
      </button>
    `);

    if (tp) {
      body.querySelector('#btnTextTtsSpeak')?.addEventListener('click', () => {
        const style = body.querySelector('#txtTtsStyle')?.value || 'natural';
        this.app.synthesizeTtsForLayer(tp.text, style);
      });
    }
    body.querySelector('#btnTextOpenCaptions')?.addEventListener('click', () => {
      this.app.hideOpenSheets();
      bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCaptions')).show();
    });
  }

  renderShapeStylePanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetShapeStyle')) return;
    const body = document.getElementById('shapeStyleBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();
    if (!layer || layer.type !== 'shape' || !layer.shapeProps) {
      body.innerHTML = `<div class="text-center text-secondary py-4 small">Pilih layer Shape untuk mengatur bentuk, warna, dan ukuran.</div>`;
      return;
    }
    const sp = layer.shapeProps;
    this.setBodyHtmlPreservingScroll(body, `
      <div class="row g-2">
        <div class="col-6">
          <label class="form-label small text-secondary mb-0">Shape Type</label>
          <select id="shpType" class="form-select form-select-sm">
            <option value="rectangle" ${sp.shapeType === 'rectangle' ? 'selected' : ''}>Rectangle</option>
            <option value="circle" ${sp.shapeType === 'circle' ? 'selected' : ''}>Circle</option>
            <option value="ellipse" ${sp.shapeType === 'ellipse' ? 'selected' : ''}>Ellipse</option>
            <option value="line" ${sp.shapeType === 'line' ? 'selected' : ''}>Line</option>
            <option value="cube" ${sp.shapeType === 'cube' ? 'selected' : ''}>Kubus 3D</option>
            <option value="sphere" ${sp.shapeType === 'sphere' ? 'selected' : ''}>Bola 3D</option>
            <option value="cylinder" ${sp.shapeType === 'cylinder' ? 'selected' : ''}>Silinder 3D</option>
            <option value="cone" ${sp.shapeType === 'cone' ? 'selected' : ''}>Kerucut 3D</option>
            <option value="torus" ${sp.shapeType === 'torus' ? 'selected' : ''}>Torus 3D</option>
          </select>
        </div>
        <div class="col-3">
          <label class="form-label small text-secondary mb-0">Width</label>
          <input id="shpW" type="number" min="10" max="2000" class="form-control form-control-sm" value="${layer.width}" />
        </div>
        <div class="col-3">
          <label class="form-label small text-secondary mb-0">Height</label>
          <input id="shpH" type="number" min="4" max="2000" class="form-control form-control-sm" value="${layer.height}" />
        </div>
        <div class="col-3">
          <label class="form-label small text-secondary mb-0">Fill Color</label>
          <input id="shpFill" type="color" class="form-control form-control-color form-control-sm w-100" value="${sp.fillColor}" />
        </div>
        <div class="col-3">
          <label class="form-label small text-secondary mb-0">Stroke</label>
          <input id="shpStroke" type="color" class="form-control form-control-color form-control-sm w-100" value="${sp.strokeColor}" />
        </div>
        <div class="col-3">
          <label class="form-label small text-secondary mb-0">Stroke W</label>
          <input id="shpStrokeW" type="number" min="0" max="40" class="form-control form-control-sm" value="${sp.strokeWidth}" />
        </div>
        <div class="col-3">
          <label class="form-label small text-secondary mb-0">Radius</label>
          <input id="shpRad" type="number" min="0" max="200" class="form-control form-control-sm" value="${sp.cornerRadius || 0}" />
        </div>
      </div>
      ${this.renderLayer3DExtrudeCardHtml(layer)}
      ${this.renderLayerMotionBlurCardHtml(layer)}
    `);
    body.querySelector('#shpType').onchange = (e) => {
      const nextShape = e.target.value;
      const isPrim = SHAPE_3D_PRIMITIVES.has(nextShape);
      this.app.mutateProject(() => {
        sp.shapeType = nextShape;
        if (isPrim) {
          if (!layer.material3d) layer.material3d = { enabled: true, preset: 'metal', metalness: 0.85, roughness: 0.25, bevel: 1.5, emissiveIntensity: 0, tintColor: '', castShadow: true, receiveShadow: true };
          else layer.material3d.enabled = true;
        }
      });
      if (isPrim && !this.app.viewport3D?.enabled) {
        this.app.setViewport3DEnabled(true);
      }
      this.renderShapeStylePanel({ force: true });
    };
    body.querySelector('#shpW').onchange = (e) => this.app.mutateProject(() => { layer.width = Number(e.target.value) || 100; });
    body.querySelector('#shpH').onchange = (e) => this.app.mutateProject(() => { layer.height = Number(e.target.value) || 100; });
    body.querySelector('#shpFill').onchange = (e) => this.app.mutateProject(() => { sp.fillColor = e.target.value; });
    body.querySelector('#shpStroke').onchange = (e) => this.app.mutateProject(() => { sp.strokeColor = e.target.value; });
    body.querySelector('#shpStrokeW').onchange = (e) => this.app.mutateProject(() => { sp.strokeWidth = Number(e.target.value) || 0; });
    body.querySelector('#shpRad').onchange = (e) => this.app.mutateProject(() => { sp.cornerRadius = Number(e.target.value) || 0; });
    this.bindLayer3DExtrudeEvents(body, layer);
    this.bindLayerMotionBlurEvents(body, layer);
  }

  renderClipToolsPanel(opts = {}) {
    if (!opts.force && (!this.isSheetOpen('sheetClipTools') || this._isScrubbingClipTransform)) return;
    const body = document.getElementById('clipToolsBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();

    const titleEl = document.querySelector('#sheetClipTools .offcanvas-title');
    const activeClipTitle = this.activeClipToolTitle || 'Speed';
    const isVideoOrImage = Boolean(layer && (layer.type === 'video' || layer.type === 'image'));
    const clipTab = isVideoOrImage && ['clip', 'grading', 'transform'].includes(this.activeClipToolTab)
      ? this.activeClipToolTab
      : 'clip';
    const topClipTabsHtml = isVideoOrImage ? `
      <div class="btn-group btn-group-sm mf-hscroll-tabs w-100 mb-2" data-scroll-key="clip_tools_main_tabs" role="tablist">
        <button type="button" class="btn ${clipTab === 'clip' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-clip-tool-tab="clip">
          <i class="bi ${layer.type === 'video' ? 'bi-sliders2' : 'bi-image'} me-1"></i>${layer.type === 'video' ? 'Klip & Audio' : 'Info & 3D'}
        </button>
        <button type="button" class="btn ${clipTab === 'grading' ? 'btn-warning text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-clip-tool-tab="grading">
          <i class="bi bi-palette-fill me-1"></i>Color Grading
        </button>
        <button type="button" class="btn ${clipTab === 'transform' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-clip-tool-tab="transform">
          <i class="bi bi-bounding-box me-1"></i>Transform
        </button>
      </div>
    ` : '';

    let innerHtml = '';
    if (!layer) {
      if (titleEl) titleEl.innerHTML = `<i class="bi bi-sliders2 me-2 text-info"></i>${this.esc(activeClipTitle)}`;
      innerHtml = `<div class="text-center text-secondary py-4 small">Pilih layer Video, Audio, atau Gambar di timeline untuk membuka alat &amp; pengaturan klip.</div>`;
    } else if (layer.type === 'audio') {
      const ap = layer.audioProps || { volume: 1, fadeInFrames: 0, fadeOutFrames: 0, muted: false, voiceEffect: 'none', reduceNoise: false, normalize: false };
      const beatCount = Array.isArray(this.app.project.beatMarkers) ? this.app.project.beatMarkers.length : 0;
      const tab = this.activeClipToolTab || 'volume';
      const voiceEffects = [
        { id: 'none', label: 'Normal' },
        { id: 'deep', label: 'Deep' },
        { id: 'chipmunk', label: 'High' },
        { id: 'robot', label: 'Robot' },
        { id: 'radio', label: 'Radio' },
        { id: 'echo', label: 'Echo' },
        { id: 'reverb', label: 'Reverb' },
        { id: 'megaphone', label: 'Megaphone' },
        { id: 'synth', label: 'Synth' }
      ];
      const eqPresets = [
        { id: 'flat', label: 'Flat' },
        { id: 'bass_boost', label: 'Bass Boost' },
        { id: 'vocal_clarity', label: 'Vocal Clarity' },
        { id: 'bright', label: 'Bright' },
        { id: 'warm', label: 'Warm' },
        { id: 'telephone', label: 'Telephone' }
      ];
      const titleMap = {
        volume: `<i class="bi bi-volume-up me-2 text-warning"></i>Volume`,
        fade: `<i class="bi bi-graph-up me-2 text-info"></i>Fade`,
        voicefx: `<i class="bi bi-soundwave me-2 text-info"></i>Voice FX`,
        speed: `<i class="bi bi-speedometer2 me-2 text-info"></i>Speed`,
        clean: `<i class="bi bi-stars me-2 text-success"></i>Clean`,
        dsp: `<i class="bi bi-sliders me-2 text-info"></i>Pitch/EQ`,
        beat: `<i class="bi bi-music-note-list me-2 text-warning"></i>Beat`
      };
      if (titleEl) titleEl.innerHTML = titleMap[tab] || titleMap.volume;

      if (tab === 'fade') {
        const maxFade = Math.max(30, Math.min(300, Math.floor(((layer.endFrame ?? 90) - (layer.startFrame ?? 0)) / 2) || 150));
        const fadeInVal = Math.max(0, Math.min(300, Math.round(Number(ap.fadeInFrames) || 0)));
        const fadeOutVal = Math.max(0, Math.min(300, Math.round(Number(ap.fadeOutFrames) || 0)));
        innerHtml = `
          <div class="d-flex flex-column gap-3 py-1">
            <div>
              ${this._sliderHeadHtml({
                labelHtml: `Fade In (<span id="lblAudFadeIn">${fadeInVal}f</span>)`,
                infoTitle: 'Fade In',
                infoText: 'Suara masuk perlahan di awal klip audio.'
              })}
              <div class="d-flex align-items-center gap-2">
                <input id="audFadeInRange" type="range" min="0" max="${maxFade}" step="1" class="form-range flex-grow-1" value="${Math.min(fadeInVal, maxFade)}" />
                <input id="audFadeIn" type="number" min="0" max="300" class="form-control form-control-sm text-center" style="width:68px;" value="${fadeInVal}" />
              </div>
            </div>
            <div>
              ${this._sliderHeadHtml({
                labelHtml: `Fade Out (<span id="lblAudFadeOut">${fadeOutVal}f</span>)`,
                infoTitle: 'Fade Out',
                infoText: 'Suara memudar perlahan di akhir klip audio.'
              })}
              <div class="d-flex align-items-center gap-2">
                <input id="audFadeOutRange" type="range" min="0" max="${maxFade}" step="1" class="form-range flex-grow-1" value="${Math.min(fadeOutVal, maxFade)}" />
                <input id="audFadeOut" type="number" min="0" max="300" class="form-control form-control-sm text-center" style="width:68px;" value="${fadeOutVal}" />
              </div>
            </div>
          </div>
        `;
      } else if (tab === 'voicefx') {
        innerHtml = `
          <div class="py-1">
            <label class="form-label small text-secondary mb-2">Pilih Efek Suara</label>
            <div class="d-flex flex-wrap gap-2">
              ${voiceEffects.map((ve) => `
                <button type="button" class="btn btn-sm ${(ap.voiceEffect || 'none') === ve.id ? 'btn-info text-dark fw-semibold' : 'btn-outline-light'} px-3 py-1" data-voice-fx="${ve.id}">${ve.label}</button>
              `).join('')}
            </div>
          </div>
        `;
      } else if (tab === 'speed') {
        innerHtml = `
          <div class="d-flex flex-column gap-2 py-1">
            <div>
              ${this._sliderHeadHtml({
                labelHtml: `Kecepatan (<span id="lblAudSpeed">${(layer.speed || 1).toFixed(2)}x</span>)`,
                infoTitle: 'Kecepatan Audio',
                infoText: 'Mengatur kecepatan putar audio (0.25x lambat hingga 4.00x cepat).'
              })}
              <input id="audSpeed" type="range" min="0.25" max="4" step="0.05" class="form-range" value="${layer.speed || 1}" />
            </div>
            <div class="d-flex justify-content-between align-items-center pt-1">
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="audPreservePitch" ${ap.preservePitch !== false ? 'checked' : ''} />
                <label class="form-check-label small" for="audPreservePitch">Pertahankan Pitch (WSOLA)</label>
              </div>
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="audReverse" ${layer.reversed ? 'checked' : ''} />
                <label class="form-check-label small text-info" for="audReverse">Reverse</label>
              </div>
            </div>
          </div>
        `;
      } else if (tab === 'clean') {
        innerHtml = `
          <div class="d-flex flex-column gap-2 py-1">
            <div class="d-flex align-items-center justify-content-between p-2 rounded bg-dark border border-secondary-subtle">
              <div>
                <div class="small fw-semibold text-success">Noise Cut</div>
                <div class="text-secondary" style="font-size:0.7rem;">Mengurangi suara bising latar belakang</div>
              </div>
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="audNoise" ${ap.reduceNoise ? 'checked' : ''} />
              </div>
            </div>
            <div class="d-flex align-items-center justify-content-between p-2 rounded bg-dark border border-secondary-subtle">
              <div>
                <div class="small fw-semibold text-warning">Auto Normalize</div>
                <div class="text-secondary" style="font-size:0.7rem;">Menyeimbangkan tingkat kekerasan suara otomatis</div>
              </div>
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="audNormalize" ${ap.normalize ? 'checked' : ''} />
              </div>
            </div>
          </div>
        `;
      } else if (tab === 'dsp') {
        innerHtml = `
          <div class="d-flex flex-column gap-3 py-1">
            <div>
              ${this._sliderHeadHtml({
                labelHtml: `Pitch Shift (<span id="lblAudPitch">${(ap.pitchSemitones || 0) > 0 ? `+${Number(ap.pitchSemitones || 0).toFixed(1)}` : Number(ap.pitchSemitones || 0).toFixed(1)} st</span>)`,
                infoTitle: 'Pitch Shift',
                infoText: 'Menaikkan atau menurunkan tinggi nada suara dalam satuan semitone.'
              })}
              <input id="audPitchSemi" type="range" min="-12" max="12" step="0.5" class="form-range" value="${ap.pitchSemitones || 0}" />
            </div>
            <div>
              <label class="form-label small text-secondary mb-1">Parametric EQ Preset</label>
              <div class="d-flex flex-wrap gap-2">
                ${eqPresets.map((eq) => `
                  <button type="button" class="btn btn-sm ${(ap.eqPreset || 'flat') === eq.id ? 'btn-info text-dark fw-semibold' : 'btn-outline-light'} px-3 py-1" data-aud-eq="${eq.id}">${eq.label}</button>
                `).join('')}
              </div>
            </div>
          </div>
        `;
      } else if (tab === 'beat') {
        innerHtml = `
          <div class="d-flex flex-column gap-2 py-1">
            <div class="small text-secondary">Total penanda beat saat ini: <strong class="text-warning">${beatCount}</strong></div>
            <div class="d-flex flex-wrap gap-2">
              <button id="btnToggleBeatMarker" class="btn btn-sm btn-outline-warning px-3"><i class="bi bi-music-note-list me-1"></i>Tambah / Hapus Beat di Playhead</button>
              <button id="btnAutoBeatDetect" class="btn btn-sm btn-info text-dark fw-semibold px-3" title="Auto-detect rhythm peaks"><i class="bi bi-activity me-1"></i>Auto Detect Beat</button>
            </div>
          </div>
        `;
      } else {
        // Default: dedicated Volume panel ONLY
        innerHtml = `
          <div class="d-flex flex-column gap-2 py-1">
            <div class="d-flex align-items-center justify-content-between mb-1">
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="audMute" ${ap.muted ? 'checked' : ''} />
                <label class="form-check-label small fw-semibold" for="audMute">Bisukan (Mute)</label>
              </div>
              <a href="#" id="btnAudVolKf" class="btn btn-xs btn-outline-info py-1 px-2 text-decoration-none"><i class="bi bi-diamond-fill me-1"></i>Keyframe</a>
            </div>
            <div>
              ${this._sliderHeadHtml({
                labelHtml: `Volume (<span id="lblAudVol">${Math.round((ap.volume ?? 1) * 100)}%</span>)`,
                infoTitle: 'Volume Audio',
                infoText: 'Mengatur keras-pelannya tingkat suara klip dari 0% hingga 200%.'
              })}
              <input id="audVol" type="range" min="0" max="2" step="0.05" class="form-range" value="${ap.volume ?? 1}" />
            </div>
          </div>
        `;
      }
    } else if (isVideoOrImage && clipTab === 'grading') {
      if (titleEl) titleEl.innerHTML = `<i class="bi bi-palette-fill me-2 text-warning"></i>Color Grading`;
      if (!['adjust', 'filters', 'chroma', 'effects'].includes(this.activeFxSubTab)) {
        this.activeFxSubTab = 'adjust';
      }
      innerHtml = `${topClipTabsHtml}${this.buildFxTabHtml(layer)}`;
    } else if (isVideoOrImage && clipTab === 'transform') {
      if (titleEl) titleEl.innerHTML = `<i class="bi bi-bounding-box me-2 text-info"></i>Transform`;
      innerHtml = `${topClipTabsHtml}${this._buildClipTransformTabHtml(layer)}`;
    } else if (layer.type === 'video') {
      if (titleEl) titleEl.innerHTML = `<i class="bi bi-sliders2 me-2 text-info"></i>${this.esc(activeClipTitle)}`;
      const ap = layer.audioProps || { volume: 1, fadeInFrames: 0, fadeOutFrames: 0, muted: false, voiceEffect: 'none', reduceNoise: false };
      const beatCount = Array.isArray(this.app.project.beatMarkers) ? this.app.project.beatMarkers.length : 0;
      const voiceEffects = [
        { id: 'none', label: 'Normal' },
        { id: 'deep', label: 'Deep' },
        { id: 'chipmunk', label: 'High' },
        { id: 'robot', label: 'Robot' },
        { id: 'radio', label: 'Radio' },
        { id: 'echo', label: 'Echo' },
        { id: 'reverb', label: 'Reverb' },
        { id: 'megaphone', label: 'Megaphone' },
        { id: 'synth', label: 'Synth' }
      ];
      innerHtml = `
        ${topClipTabsHtml}
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <div class="d-flex flex-wrap gap-2">
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="audMute" ${ap.muted ? 'checked' : ''} />
              <label class="form-check-label small" for="audMute">Mute</label>
            </div>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="audNoise" ${ap.reduceNoise ? 'checked' : ''} />
              <label class="form-check-label small text-success" for="audNoise">Noise Cut</label>
            </div>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="audNormalize" ${ap.normalize ? 'checked' : ''} />
              <label class="form-check-label small text-warning" for="audNormalize">Normalize</label>
            </div>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="audReverse" ${layer.reversed ? 'checked' : ''} />
              <label class="form-check-label small text-info" for="audReverse">Reverse</label>
            </div>
          </div>
          <div class="d-flex flex-wrap gap-1">
            <button id="btnToggleBeatMarker" class="btn btn-xs btn-outline-warning py-1 px-2"><i class="bi bi-music-note-list me-1"></i>Beat (${beatCount})</button>
            <button id="btnAutoBeatDetect" class="btn btn-xs btn-outline-info py-1 px-2" title="Auto-detect rhythm peaks"><i class="bi bi-activity me-1"></i>Auto Beat</button>
            ${layer.type === 'video' ? `<button id="btnStyleFreeze" class="btn btn-xs btn-outline-info py-1 px-2"><i class="bi bi-snow me-1"></i>Freeze</button>` : ''}
            ${layer.type === 'video' ? `<button id="btnStyleDetachAudio" class="btn btn-xs btn-outline-warning py-1 px-2"><i class="bi bi-music-note me-1"></i>Pisah Audio</button>` : ''}
            <button id="btnStyleReplace" class="btn btn-xs btn-outline-light py-1 px-2"><i class="bi bi-arrow-left-right"></i></button>
          </div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Volume (<span id="lblAudVol">${Math.round(ap.volume * 100)}%</span>)`,
              infoTitle: 'Volume Audio',
              infoText: 'Mengatur keras-pelannya tingkat suara klip dari 0% hingga 200%.',
              rightExtraHtml: `<a href="#" id="btnAudVolKf" class="text-info text-decoration-none small"><i class="bi bi-diamond-fill"></i></a>`
            })}
            <input id="audVol" type="range" min="0" max="2" step="0.05" class="form-range" value="${ap.volume}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Speed (<span id="lblAudSpeed">${(layer.speed || 1).toFixed(2)}x</span>)`,
              infoTitle: 'Kecepatan Klip',
              infoText: 'Mengatur kecepatan putar klip (slow motion < 1x atau dipercepat > 1x).'
            })}
            <input id="audSpeed" type="range" min="0.25" max="4" step="0.05" class="form-range" value="${layer.speed || 1}" />
          </div>
          <div class="col-6">
            <label class="form-label small text-secondary mb-0">Fade In (Frames)</label>
            <input id="audFadeIn" type="number" min="0" max="300" class="form-control form-control-sm" value="${ap.fadeInFrames || 0}" />
          </div>
          <div class="col-6">
            <label class="form-label small text-secondary mb-0">Fade Out (Frames)</label>
            <input id="audFadeOut" type="number" min="0" max="300" class="form-control form-control-sm" value="${ap.fadeOutFrames || 0}" />
          </div>
        </div>
        <div class="mb-2">
          <label class="form-label small text-secondary mb-1">Voice Effect</label>
          <div class="d-flex flex-wrap gap-1">
            ${voiceEffects.map((ve) => `
              <button type="button" class="btn btn-xs ${(ap.voiceEffect || 'none') === ve.id ? 'btn-info text-dark fw-semibold' : 'btn-outline-light'} py-1 px-2" data-voice-fx="${ve.id}">${ve.label}</button>
            `).join('')}
          </div>
        </div>
        <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="small fw-semibold text-info"><i class="bi bi-sliders me-1"></i>Native Audio DSP (WSOLA &amp; EQ)</span>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="audPreservePitch" ${ap.preservePitch !== false ? 'checked' : ''} />
              <label class="form-check-label small" for="audPreservePitch">Preserve Pitch</label>
            </div>
          </div>
          <div class="mb-2">
            ${this._sliderHeadHtml({
              labelHtml: `Pitch Shift (<span id="lblAudPitch">${(ap.pitchSemitones || 0) > 0 ? `+${Number(ap.pitchSemitones || 0).toFixed(1)}` : Number(ap.pitchSemitones || 0).toFixed(1)} st</span>)`,
              infoTitle: 'Pitch Shift',
              infoText: 'Menaikkan atau menurunkan tinggi nada suara dalam satuan semitone.'
            })}
            <input id="audPitchSemi" type="range" min="-12" max="12" step="0.5" class="form-range" value="${ap.pitchSemitones || 0}" />
          </div>
          <div>
            <label class="form-label small text-secondary mb-1">Parametric EQ Preset</label>
            <div class="d-flex flex-wrap gap-1">
              ${[
                { id: 'flat', label: 'Flat' },
                { id: 'bass_boost', label: 'Bass Boost' },
                { id: 'vocal_clarity', label: 'Vocal Clarity' },
                { id: 'bright', label: 'Bright' },
                { id: 'warm', label: 'Warm' },
                { id: 'telephone', label: 'Telephone' }
              ].map((eq) => `
                <button type="button" class="btn btn-xs ${(ap.eqPreset || 'flat') === eq.id ? 'btn-info text-dark fw-semibold' : 'btn-outline-light'} py-1 px-2" data-aud-eq="${eq.id}">${eq.label}</button>
              `).join('')}
            </div>
          </div>
        </div>
        ${layer.type === 'video' ? (() => {
          const stState = this.app.stabilizerState || {};
          const stab = layer.stabilizer || null;
          const activeLevel = stab?.level || stState.level || 'recommended';
          const presetObj = STABILIZE_PRESETS.find((p) => p.id === activeLevel) || STABILIZE_PRESETS[1];
          const curStrength = Math.round(((stab?.strength ?? stState.strength ?? presetObj.smoothStrength) || 0.85) * 100);
          const curSmoothing = Math.round(stab?.smoothing ?? stState.smoothing ?? presetObj.smoothRadius ?? 11);
          const autoCropEnabled = stab ? (stab.autoCrop !== false) : (stState.autoCrop !== false);
          const rsEnabled = stab ? (stab.rollingShutterFix !== false) : (stState.rollingShutterFix !== false);
          const isBusy = Boolean(stState.isStabilizing && stState.targetLayerId === layer.id);
          const engineBadge = stab?.engine === 'opencv'
            ? `<span class="badge bg-success-subtle text-success" style="font-size:0.58rem;">OpenCV</span>`
            : '';
          return `
            <div id="videoStabilizerCard" class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
              <div class="d-flex justify-content-between align-items-center mb-1 gap-1">
                <span class="small fw-semibold text-info text-truncate"><i class="bi bi-camera-reels me-1"></i>Video Stabilizer ${engineBadge}</span>
                ${stab?.frames?.length ? `
                  <div class="d-flex align-items-center gap-2 flex-shrink-0">
                    <span class="badge bg-info-subtle text-info" style="font-size:0.62rem;">Crop ${stab.cropScale}x · ${stab.avgShakePx}px</span>
                    <div class="form-check form-switch mb-0">
                      <input class="form-check-input" type="checkbox" id="chkStabEnabled" ${stab.enabled ? 'checked' : ''} />
                    </div>
                  </div>
                ` : ''}
              </div>
              <div class="btn-group btn-group-sm mf-hscroll-tabs w-100 mb-2" data-scroll-key="stab_levels">
                ${STABILIZE_PRESETS.map((sp) => `
                  <button type="button" class="btn ${activeLevel === sp.id ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-stab-lvl="${sp.id}" ${isBusy ? 'disabled' : ''}>${sp.label}</button>
                `).join('')}
              </div>
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <div class="d-flex justify-content-between small text-secondary" style="font-size:0.68rem;">
                    <span>Strength</span><span id="stabStrengthVal">${curStrength}%</span>
                  </div>
                  <input type="range" class="form-range" id="rngStabStrength" min="0" max="100" step="1" value="${curStrength}" ${isBusy ? 'disabled' : ''} />
                </div>
                <div class="col-6">
                  <div class="d-flex justify-content-between small text-secondary" style="font-size:0.68rem;">
                    <span>Smoothing</span><span id="stabSmoothVal">${curSmoothing}</span>
                  </div>
                  <input type="range" class="form-range" id="rngStabSmoothing" min="1" max="30" step="1" value="${curSmoothing}" ${isBusy ? 'disabled' : ''} />
                </div>
              </div>
              <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="small text-secondary" style="font-size:0.72rem;"><i class="bi bi-crop me-1"></i>Auto Crop (Anti Border Hitam)</span>
                <div class="form-check form-switch mb-0">
                  <input class="form-check-input" type="checkbox" id="chkStabAutoCrop" ${autoCropEnabled ? 'checked' : ''} ${isBusy ? 'disabled' : ''} />
                </div>
              </div>
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="small text-secondary" style="font-size:0.72rem;"><i class="bi bi-grid-3x3-gap me-1"></i>Rolling Shutter / Jello Fix</span>
                <div class="form-check form-switch mb-0">
                  <input class="form-check-input" type="checkbox" id="chkStabRollingShutter" ${rsEnabled ? 'checked' : ''} ${isBusy ? 'disabled' : ''} />
                </div>
              </div>
              ${isBusy ? `
                <div class="d-flex justify-content-between small mb-1">
                  <span class="text-info">Analyzing optical flow (OpenCV)...</span>
                  <span id="stabPctLbl">${stState.progressPct || 0}%</span>
                </div>
                <div class="progress mf-export-progress mb-1">
                  <div id="stabProgressBar" class="progress-bar bg-info" style="width:${stState.progressPct || 0}%"></div>
                </div>
                <div class="d-flex justify-content-between align-items-center">
                  <span id="stabDetailLbl" class="small text-secondary">${this.esc(stState.progressDetail || '')}</span>
                  <button id="btnStabCancel" type="button" class="btn btn-xs btn-outline-danger py-0 px-2">Cancel</button>
                </div>
              ` : `
                <div class="d-flex gap-1">
                  <button id="btnStabAnalyze" type="button" class="btn btn-xs mf-btn-accent flex-grow-1 py-1 fw-semibold">
                    <i class="bi bi-magic me-1"></i>${stab?.frames?.length ? 'Re-Stabilize Video' : 'Analyze & Stabilize'}
                  </button>
                  ${stab?.frames?.length ? `<button id="btnStabClear" type="button" class="btn btn-xs btn-outline-danger py-1 px-2">Clear</button>` : ''}
                </div>
              `}
            </div>
          `;
        })() : ''}
        ${layer.type === 'video' ? this.renderLayer3DExtrudeCardHtml(layer) : ''}
        ${layer.type === 'video' ? this.renderLayerMotionBlurCardHtml(layer) : ''}
        ${this.renderSpeedCurveEditorHtml(layer)}
      `;
    } else if (layer.type === 'image') {
      if (titleEl) titleEl.innerHTML = `<i class="bi bi-image me-2 text-success"></i>${this.esc(activeClipTitle === 'Speed' ? 'Edit Image' : activeClipTitle)}`;
      innerHtml = `
        ${topClipTabsHtml}
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span class="small fw-semibold text-success"><i class="bi bi-image me-1"></i>Image Layer Settings</span>
          <button id="btnStyleReplaceImg" class="btn btn-xs btn-outline-light py-1 px-2"><i class="bi bi-arrow-left-right me-1"></i>Replace Media</button>
        </div>
        ${this.renderLayer3DExtrudeCardHtml(layer)}
        ${this.renderLayerMotionBlurCardHtml(layer)}
        <div class="text-secondary small text-center mt-1">Gunakan tab Color Grading untuk Adjust/HSL, Filters, Effects &amp; Cutout, atau tab Transform untuk posisi, skala &amp; rotasi.</div>
      `;
    } else {
      if (titleEl) titleEl.innerHTML = `<i class="bi bi-sliders2 me-2 text-info"></i>${this.esc(activeClipTitle)}`;
      innerHtml = `<div class="text-secondary small py-3 text-center">Gunakan panel Effects, Filters, Adjust, Mask, dan Keyframes untuk mengatur item ${this.esc(layer.type)} ini.</div>`;
    }

    this.setBodyHtmlPreservingScroll(body, innerHtml);
    if (!layer) return;

    if (isVideoOrImage) {
      body.querySelectorAll('[data-clip-tool-tab]').forEach((btn) => {
        btn.onclick = () => {
          this._isScrubbingClipTransform = false;
          const nextTab = btn.dataset.clipToolTab || 'clip';
          this.activeClipToolTab = nextTab;
          if (nextTab === 'grading') {
            this.activeFxSubTab = 'adjust';
          }
          this.renderClipToolsPanel({ force: true });
        };
      });
      if (clipTab === 'grading') {
        this.bindFxTabEvents(body, layer, () => this.renderClipToolsPanel({ force: true }));
        return;
      }
      if (clipTab === 'transform') {
        this._bindClipTransformTabEvents(body, layer, () => this.renderClipToolsPanel({ force: true }));
        return;
      }
    }

    if (layer.type === 'image') {
      body.querySelector('#btnStyleReplaceImg')?.addEventListener('click', () => this.app.replaceSelectedClip());
      this.bindLayer3DExtrudeEvents(body, layer);
      this.bindLayerMotionBlurEvents(body, layer);
    } else if (layer.type === 'audio' || layer.type === 'video') {
      if (!layer.audioProps) layer.audioProps = { volume: 1, fadeInFrames: 0, fadeOutFrames: 0, muted: false, voiceEffect: 'none', reduceNoise: false, normalize: false };
      const ap = layer.audioProps;
      body.querySelector('#btnToggleBeatMarker')?.addEventListener('click', () => this.app.toggleBeatAtPlayhead());
      body.querySelector('#btnAutoBeatDetect')?.addEventListener('click', () => this.app.autoDetectBeatsForLayer(layer));
      body.querySelector('#btnStyleFreeze')?.addEventListener('click', () => this.app.freezeSelectedFrame());
      body.querySelector('#btnStyleDetachAudio')?.addEventListener('click', () => this.app.detachAudioFromSelected());
      body.querySelector('#btnStyleReplace')?.addEventListener('click', () => this.app.replaceSelectedClip());
      body.querySelector('#btnAudVolKf')?.addEventListener('click', (e) => {
        e.preventDefault();
        const curVol = KeyframeEngine.getValueAtFrame(layer, 'volume', this.app.currentFrame, ap.volume ?? 1);
        this.app.mutateProject(() => {
          KeyframeEngine.setKeyframe(layer, 'volume', this.app.currentFrame, curVol, 'linear');
        });
        this.app.showToast(`Volume keyframed (${Math.round(curVol * 100)}%) @ F${this.app.currentFrame}`);
      });
      body.querySelector('#audMute')?.addEventListener('change', (e) => this.app.mutateProject(() => { ap.muted = e.target.checked; }));
      body.querySelector('#audNoise')?.addEventListener('change', (e) => {
        this.app.mutateProject(() => { ap.reduceNoise = e.target.checked; });
        this.app.showToast(e.target.checked ? 'Noise Reduction enabled' : 'Noise Reduction off');
      });
      body.querySelector('#audNormalize')?.addEventListener('change', (e) => {
        this.app.mutateProject(() => { ap.normalize = e.target.checked; });
        this.app.showToast(e.target.checked ? 'Auto Loudness Normalize On' : 'Normalize Off');
      });
      body.querySelector('#audReverse')?.addEventListener('change', (e) => this.app.mutateProject(() => { layer.reversed = e.target.checked; }));
      if (layer.type === 'video') {
        body.querySelectorAll('[data-stab-lvl]').forEach((btn) => {
          btn.onclick = () => {
            const lvl = btn.dataset.stabLvl;
            const pObj = STABILIZE_PRESETS.find((p) => p.id === lvl);
            this.app.stabilizerState.level = lvl;
            if (pObj) {
              this.app.stabilizerState.strength = pObj.smoothStrength;
              this.app.stabilizerState.smoothing = pObj.smoothRadius;
            }
            if (layer.stabilizer?.frames?.length) {
              this.app.recomputeStabilizerLevel(layer.id, lvl);
            } else {
              this.renderClipToolsPanel({ force: true });
            }
          };
        });
        body.querySelector('#rngStabStrength')?.addEventListener('input', (e) => {
          const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
          const lbl = body.querySelector('#stabStrengthVal');
          if (lbl) lbl.textContent = `${pct}%`;
          this.app.stabilizerState.strength = pct / 100;
        });
        body.querySelector('#rngStabStrength')?.addEventListener('change', (e) => {
          const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
          this.app.updateStabilizerParams(layer.id, { strength: pct / 100 });
        });
        body.querySelector('#rngStabSmoothing')?.addEventListener('input', (e) => {
          const val = Math.max(1, Math.min(30, Math.round(Number(e.target.value) || 11)));
          const lbl = body.querySelector('#stabSmoothVal');
          if (lbl) lbl.textContent = String(val);
          this.app.stabilizerState.smoothing = val;
        });
        body.querySelector('#rngStabSmoothing')?.addEventListener('change', (e) => {
          const val = Math.max(1, Math.min(30, Math.round(Number(e.target.value) || 11)));
          this.app.updateStabilizerParams(layer.id, { smoothing: val });
        });
        body.querySelector('#chkStabAutoCrop')?.addEventListener('change', (e) => {
          this.app.updateStabilizerParams(layer.id, { autoCrop: e.target.checked });
        });
        body.querySelector('#chkStabEnabled')?.addEventListener('change', (e) => {
          this.app.toggleStabilizerEnabled(layer.id, e.target.checked);
        });
        body.querySelector('#chkStabRollingShutter')?.addEventListener('change', (e) => {
          this.app.toggleStabilizerRollingShutter(layer.id, e.target.checked);
        });
        body.querySelector('#btnStabAnalyze')?.addEventListener('click', () => {
          this.app.runVideoStabilizer(layer.id, this.app.stabilizerState.level);
        });
        body.querySelector('#btnStabCancel')?.addEventListener('click', () => {
          this.app.cancelVideoStabilizer();
        });
        body.querySelector('#btnStabClear')?.addEventListener('click', () => {
          this.app.clearVideoStabilizer(layer.id);
        });
        this.bindLayer3DExtrudeEvents(body, layer);
        this.bindLayerMotionBlurEvents(body, layer);
      }
      const audVolEl = body.querySelector('#audVol');
      if (audVolEl) {
        this.bindLiveRange(audVolEl, body.querySelector('#lblAudVol'), ap, 'volume', (v) => `${Math.round(v * 100)}%`);
      }
      const audSpeedEl = body.querySelector('#audSpeed');
      const lblAudSpeed = body.querySelector('#lblAudSpeed');
      if (audSpeedEl) {
        audSpeedEl.oninput = (e) => { if (lblAudSpeed) lblAudSpeed.textContent = `${Number(e.target.value).toFixed(2)}x`; };
        audSpeedEl.onchange = (e) => this.app.mutateProject(() => TimelineEngine.setClipSpeed(this.app.project, layer.id, Number(e.target.value)));
      }
      const audFadeInEl = body.querySelector('#audFadeIn');
      const audFadeInRange = body.querySelector('#audFadeInRange');
      const lblAudFadeIn = body.querySelector('#lblAudFadeIn');
      if (audFadeInRange) {
        audFadeInRange.oninput = (e) => {
          const v = Math.max(0, Math.round(Number(e.target.value) || 0));
          if (audFadeInEl) audFadeInEl.value = String(v);
          if (lblAudFadeIn) lblAudFadeIn.textContent = `${v}f`;
        };
        audFadeInRange.onchange = (e) => this.app.mutateProject(() => { ap.fadeInFrames = Math.max(0, Math.round(Number(e.target.value) || 0)); });
      }
      if (audFadeInEl) {
        audFadeInEl.onchange = (e) => {
          const v = Math.max(0, Math.min(300, Math.round(Number(e.target.value) || 0)));
          if (audFadeInRange) audFadeInRange.value = String(Math.min(v, Number(audFadeInRange.max) || 300));
          if (lblAudFadeIn) lblAudFadeIn.textContent = `${v}f`;
          this.app.mutateProject(() => { ap.fadeInFrames = v; });
        };
      }
      const audFadeOutEl = body.querySelector('#audFadeOut');
      const audFadeOutRange = body.querySelector('#audFadeOutRange');
      const lblAudFadeOut = body.querySelector('#lblAudFadeOut');
      if (audFadeOutRange) {
        audFadeOutRange.oninput = (e) => {
          const v = Math.max(0, Math.round(Number(e.target.value) || 0));
          if (audFadeOutEl) audFadeOutEl.value = String(v);
          if (lblAudFadeOut) lblAudFadeOut.textContent = `${v}f`;
        };
        audFadeOutRange.onchange = (e) => this.app.mutateProject(() => { ap.fadeOutFrames = Math.max(0, Math.round(Number(e.target.value) || 0)); });
      }
      if (audFadeOutEl) {
        audFadeOutEl.onchange = (e) => {
          const v = Math.max(0, Math.min(300, Math.round(Number(e.target.value) || 0)));
          if (audFadeOutRange) audFadeOutRange.value = String(Math.min(v, Number(audFadeOutRange.max) || 300));
          if (lblAudFadeOut) lblAudFadeOut.textContent = `${v}f`;
          this.app.mutateProject(() => { ap.fadeOutFrames = v; });
        };
      }
      body.querySelectorAll('[data-voice-fx]').forEach((btn) => {
        btn.onclick = () => {
          const vfx = btn.dataset.voiceFx;
          this.app.mutateProject(() => { ap.voiceEffect = vfx; });
          this.app.showToast(`Voice Effect: ${btn.textContent.trim()}`);
        };
      });
      body.querySelector('#audPreservePitch')?.addEventListener('change', (e) => {
        this.app.mutateProject(() => { ap.preservePitch = e.target.checked; });
        this.app.showToast(e.target.checked ? 'WSOLA Pitch Preservation On' : 'Chipmunk/Resample Speed Mode');
      });
      const audPitchEl = body.querySelector('#audPitchSemi');
      if (audPitchEl) {
        this.bindLiveRange(
          audPitchEl,
          body.querySelector('#lblAudPitch'),
          ap,
          'pitchSemitones',
          (v) => `${v > 0 ? '+' : ''}${Number(v).toFixed(1)} st`
        );
      }
      body.querySelectorAll('[data-aud-eq]').forEach((btn) => {
        btn.onclick = () => {
          const eqId = btn.dataset.audEq || 'flat';
          this.app.mutateProject(() => { ap.eqPreset = eqId; });
          this.app.showToast(`EQ: ${btn.textContent.trim()}`);
        };
      });
      this.bindSpeedCurveEditorEvents(body, layer);
    }
  }

  _getClipTransformSpecs() {
    const pw = Math.max(320, Number(this.app.project?.width) || 1080);
    const ph = Math.max(320, Number(this.app.project?.height) || 1920);
    const halfW = pw / 2;
    const halfH = ph / 2;
    const roundDec = (v, d = 1) => {
      const m = Math.pow(10, d);
      return Math.round(Number(v) * m) / m;
    };
    return [
      { id: 'x', prop: 'x', label: 'Position X', unit: 'px', min: -pw, max: pw * 2, fineStep: 1, decimals: 1, toUi: (r) => roundDec(halfW + Number(r || 0), 1), toRaw: (u) => roundDec(Number(u) - halfW, 2), resetRaw: 0, info: 'Menggeser posisi horizontal klip pada kanvas.' },
      { id: 'y', prop: 'y', label: 'Position Y', unit: 'px', min: -ph, max: ph * 2, fineStep: 1, decimals: 1, toUi: (r) => roundDec(halfH + Number(r || 0), 1), toRaw: (u) => roundDec(Number(u) - halfH, 2), resetRaw: 0, info: 'Menggeser posisi vertikal klip pada kanvas.' },
      { id: 'scaleX', prop: 'scaleX', label: 'Scale X', unit: '%', min: 5, max: 500, fineStep: 1, decimals: 1, toUi: (r) => roundDec((Number(r ?? 1) || 0.01) * 100, 1), toRaw: (u) => roundDec(Math.max(0.01, Number(u) / 100), 4), resetRaw: 1, info: 'Memperbesar atau memperkecil skala horizontal klip.' },
      { id: 'scaleY', prop: 'scaleY', label: 'Scale Y', unit: '%', min: 5, max: 500, fineStep: 1, decimals: 1, toUi: (r) => roundDec((Number(r ?? 1) || 0.01) * 100, 1), toRaw: (u) => roundDec(Math.max(0.01, Number(u) / 100), 4), resetRaw: 1, info: 'Memperbesar atau memperkecil skala vertikal klip.' },
      { id: 'rotation', prop: 'rotation', label: 'Rotation', unit: '°', min: -360, max: 360, fineStep: 0.5, decimals: 1, resetRaw: 0, info: 'Memutar klip searah atau berlawanan arah jarum jam.' },
      { id: 'opacity', prop: 'opacity', label: 'Opacity', unit: '%', min: 0, max: 100, fineStep: 1, decimals: 0, toUi: (r) => Math.round(clamp(Number(r ?? 1), 0, 1) * 100), toRaw: (u) => roundDec(clamp(Number(u) / 100, 0, 1), 4), resetRaw: 1, info: 'Mengatur transparansi klip dari 0% hingga 100%.' },
      { id: 'z', prop: 'z', label: 'Position Z (3D)', unit: 'px', min: -1500, max: 1500, fineStep: 2, decimals: 0, resetRaw: 0, info: 'Mengatur kedalaman maju-mundur pada ruang 3D.' },
      { id: 'rotX', prop: 'rotX', label: 'Tilt X (3D)', unit: '°', min: -180, max: 180, fineStep: 0.5, decimals: 1, resetRaw: 0, info: 'Memiringkan klip ke depan atau belakang pada sumbu X 3D.' },
      { id: 'rotY', prop: 'rotY', label: 'Tilt Y (3D)', unit: '°', min: -180, max: 180, fineStep: 0.5, decimals: 1, resetRaw: 0, info: 'Memutar klip ke kiri atau kanan pada sumbu Y 3D.' },
      { id: 'scaleZ', prop: 'scaleZ', label: 'Scale Z (3D)', unit: '%', min: 10, max: 500, fineStep: 1, decimals: 1, toUi: (r) => roundDec((Number(r ?? 1) || 0.01) * 100, 1), toRaw: (u) => roundDec(Math.max(0.01, Number(u) / 100), 4), resetRaw: 1, info: 'Mengatur skala kedalaman sumbu Z 3D.' },
      { id: 'anchorX', prop: 'anchorX', label: 'Anchor X', unit: 'px', min: -500, max: 500, fineStep: 1, decimals: 1, resetRaw: 0, info: 'Menggeser titik poros rotasi dan skala secara horizontal.' },
      { id: 'anchorY', prop: 'anchorY', label: 'Anchor Y', unit: 'px', min: -500, max: 500, fineStep: 1, decimals: 1, resetRaw: 0, info: 'Menggeser titik poros rotasi dan skala secara vertikal.' }
    ];
  }

  _buildClipTransformTabHtml(layer) {
    const frame = Math.max(0, Math.round(this.app.currentFrame || 0));
    const tf = this.app.getEffectiveLayerTransform(layer, frame) || {};
    const specs = this._getClipTransformSpecs();
    const kfOpts = KeyframeEngine.getTimelineKeyframeFilterOpts(layer);
    const uniformLock = this._clipUniformScale !== false;
    const formatNum = (val, decimals) => {
      const m = Math.pow(10, decimals);
      const r = Math.round(Number(val) * m) / m;
      if (decimals <= 0) return String(Math.round(r));
      return Number.isInteger(r) ? String(r) : r.toFixed(decimals).replace(/\.?0+$/, '');
    };
    const cardsHtml = specs.map((spec) => {
      const rawVal = Number(tf[spec.prop] ?? KeyframeEngine.getDefaultPropValue(layer, spec.prop) ?? spec.resetRaw ?? 0);
      const uiVal = typeof spec.toUi === 'function' ? spec.toUi(rawVal) : rawVal;
      const clampedUi = clamp(uiVal, spec.min, spec.max);
      const valStr = formatNum(uiVal, spec.decimals);
      const hasKfAtFrame = Boolean(KeyframeEngine.getKeyframeAtFrame(layer, spec.prop, frame, kfOpts));
      const hasTrack = (layer.keyframes?.[spec.prop] || []).some((k) => !kfOpts?.excludePresetTags?.includes(k.presetTag));
      return `
        <div class="mf-text-kf-param-card ${hasKfAtFrame ? 'has-kf' : ''}" data-ctf-card="${spec.id}">
          <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
            <div class="d-flex align-items-center gap-1 min-w-0 flex-wrap">
              <span class="small fw-semibold">${spec.label}</span>
              ${hasTrack ? `<span class="badge bg-info-subtle text-info" style="font-size:0.56rem;">Anim</span>` : ''}
            </div>
            <div class="d-flex align-items-center gap-1 flex-shrink-0">
              <button type="button" class="btn btn-dark border-secondary-subtle mf-prec-step-btn" data-ctf-step="-1" data-ctf-id="${spec.id}" aria-label="Kurangi ${spec.label}">-</button>
              <input type="number" class="form-control form-control-sm mf-prec-val-input" value="${valStr}" step="${spec.fineStep}" data-ctf-num="${spec.id}" aria-label="Nilai ${spec.label}" />
              <button type="button" class="btn btn-dark border-secondary-subtle mf-prec-step-btn" data-ctf-step="1" data-ctf-id="${spec.id}" aria-label="Tambah ${spec.label}">+</button>
              <button type="button" class="btn btn-xs mf-prec-kf-btn ${hasKfAtFrame ? 'btn-info text-dark' : 'btn-outline-info'}" data-ctf-diamond="${spec.prop}" title="Toggle Keyframe ${spec.label} @ F${frame}">
                <i class="bi ${hasKfAtFrame ? 'bi-diamond-fill' : 'bi-diamond'}"></i>
              </button>
              ${this._sliderInfoBtnHtml(spec.label, spec.info)}
            </div>
          </div>
          <input type="range" class="form-range mf-sett-range" data-ctf-range="${spec.id}" min="${spec.min}" max="${spec.max}" step="${spec.fineStep}" value="${clampedUi}" aria-label="${spec.label}" />
        </div>
      `;
    }).join('');
    return `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-1 mb-2 p-2 rounded bg-dark border border-secondary-subtle">
        <div class="d-flex flex-wrap gap-1">
          <button id="btnCtfFitCanvas" type="button" class="btn btn-xs btn-outline-info py-1 px-2"><i class="bi bi-aspect-ratio me-1"></i>Fit</button>
          <button id="btnCtfFlipX" type="button" class="btn btn-xs ${layer.flipX ? 'btn-info text-dark fw-semibold' : 'btn-outline-light'} py-1 px-2"><i class="bi bi-symmetry-vertical me-1"></i>Flip H</button>
          <button id="btnCtfFlipY" type="button" class="btn btn-xs ${layer.flipY ? 'btn-info text-dark fw-semibold' : 'btn-outline-light'} py-1 px-2"><i class="bi bi-symmetry-horizontal me-1"></i>Flip V</button>
          <button id="btnCtfRotL" type="button" class="btn btn-xs btn-outline-light py-1 px-2">-90°</button>
          <button id="btnCtfRotR" type="button" class="btn btn-xs btn-outline-light py-1 px-2">+90°</button>
        </div>
        <div class="d-flex align-items-center gap-1">
          <button id="btnCtfLockScale" type="button" class="btn btn-xs ${uniformLock ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'} py-1 px-2" title="Kunci proporsi Scale X dan Scale Y">
            <i class="bi ${uniformLock ? 'bi-lock-fill' : 'bi-unlock'} me-1"></i>Rasio
          </button>
          <button id="btnCtfReset" type="button" class="btn btn-xs btn-outline-danger py-1 px-2">Reset</button>
        </div>
      </div>
      <div class="d-flex flex-column gap-2" id="clipTransformParamsList">
        ${cardsHtml}
      </div>
      ${this.renderLayer3DExtrudeCardHtml(layer)}
    `;
  }

  _bindClipTransformTabEvents(body, layer, onRefresh = null) {
    if (!body || !layer) return;
    const frame = Math.max(0, Math.round(this.app.currentFrame || 0));
    const specs = this._getClipTransformSpecs();
    const specById = new Map(specs.map((s) => [s.id, s]));
    const refresh = () => (typeof onRefresh === 'function' ? onRefresh() : this.renderClipToolsPanel({ force: true }));
    const formatNum = (val, decimals) => {
      const m = Math.pow(10, decimals);
      const r = Math.round(Number(val) * m) / m;
      if (decimals <= 0) return String(Math.round(r));
      return Number.isInteger(r) ? String(r) : r.toFixed(decimals).replace(/\.?0+$/, '');
    };

    body.querySelector('#btnCtfReset')?.addEventListener('click', () => {
      this.app.resetSelectedTransform(layer);
      refresh();
    });
    body.querySelector('#btnCtfFitCanvas')?.addEventListener('click', () => {
      this.app.fitSelectedToCanvas(layer);
      refresh();
    });
    body.querySelector('#btnCtfFlipX')?.addEventListener('click', () => {
      this.app.flipSelected('x');
      refresh();
    });
    body.querySelector('#btnCtfFlipY')?.addEventListener('click', () => {
      this.app.flipSelected('y');
      refresh();
    });
    body.querySelector('#btnCtfRotL')?.addEventListener('click', () => {
      this.app.rotateSelected90(-90);
      refresh();
    });
    body.querySelector('#btnCtfRotR')?.addEventListener('click', () => {
      this.app.rotateSelected90(90);
      refresh();
    });
    body.querySelector('#btnCtfLockScale')?.addEventListener('click', () => {
      this._clipUniformScale = !(this._clipUniformScale !== false);
      refresh();
    });

    const readSpecUi = (spec) => {
      const tf = this.app.getEffectiveLayerTransform(layer, frame) || {};
      const rawVal = Number(tf[spec.prop] ?? KeyframeEngine.getDefaultPropValue(layer, spec.prop) ?? spec.resetRaw ?? 0);
      return typeof spec.toUi === 'function' ? spec.toUi(rawVal) : rawVal;
    };

    const syncSiblingScaleUi = (siblingProp, rawVal) => {
      const sibSpec = specById.get(siblingProp);
      if (!sibSpec) return;
      const sibUi = typeof sibSpec.toUi === 'function' ? sibSpec.toUi(rawVal) : rawVal;
      const sibNum = body.querySelector(`[data-ctf-num="${siblingProp}"]`);
      const sibRange = body.querySelector(`[data-ctf-range="${siblingProp}"]`);
      if (sibNum && document.activeElement !== sibNum) sibNum.value = formatNum(sibUi, sibSpec.decimals);
      if (sibRange && document.activeElement !== sibRange) sibRange.value = String(clamp(sibUi, sibSpec.min, sibSpec.max));
    };

    const applySpecUiValue = (spec, nextUi, pushHistory = false, ratioSeed = null) => {
      const clampedUi = clamp(Number(nextUi), spec.min, spec.max);
      const m = Math.pow(10, spec.decimals);
      const quantizedUi = Math.round(clampedUi * m) / m;
      const rawVal = typeof spec.toRaw === 'function' ? spec.toRaw(quantizedUi) : quantizedUi;

      const numEl = body.querySelector(`[data-ctf-num="${spec.id}"]`);
      const rangeEl = body.querySelector(`[data-ctf-range="${spec.id}"]`);
      if (numEl && document.activeElement !== numEl) numEl.value = formatNum(quantizedUi, spec.decimals);
      if (rangeEl && document.activeElement !== rangeEl) rangeEl.value = String(quantizedUi);

      const updates = { [spec.prop]: rawVal };
      if ((spec.prop === 'scaleX' || spec.prop === 'scaleY') && this._clipUniformScale !== false) {
        const siblingProp = spec.prop === 'scaleX' ? 'scaleY' : 'scaleX';
        let sibVal;
        if (ratioSeed && ratioSeed.baseSelf > 1e-4) {
          sibVal = Number(clamp((rawVal / ratioSeed.baseSelf) * ratioSeed.baseSib, 0.01, 5).toFixed(4));
        } else {
          const curTf = this.app.getEffectiveLayerTransform(layer, frame) || {};
          const curSelf = Math.max(0.01, Number(curTf[spec.prop] ?? 1));
          const curSib = Math.max(0.01, Number(curTf[siblingProp] ?? 1));
          sibVal = Number(clamp((rawVal / curSelf) * curSib, 0.01, 5).toFixed(4));
        }
        updates[siblingProp] = sibVal;
        syncSiblingScaleUi(siblingProp, sibVal);
      }

      this.app.setLayerTransformProps(layer, updates, pushHistory, { allowDirect3D: true });
      return quantizedUi;
    };

    body.querySelectorAll('[data-ctf-diamond]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.toggleTextInspectorPropKeyframe(layer, btn.dataset.ctfDiamond, frame);
        refresh();
      });
    });

    body.querySelectorAll('[data-ctf-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spec = specById.get(btn.dataset.ctfId);
        if (!spec) return;
        const dir = Number(btn.dataset.ctfStep) || 1;
        const numEl = body.querySelector(`[data-ctf-num="${spec.id}"]`);
        const curUi = Number(numEl?.value ?? readSpecUi(spec));
        applySpecUiValue(spec, curUi + dir * spec.fineStep, true);
        refresh();
      });
    });

    body.querySelectorAll('[data-ctf-num]').forEach((inp) => {
      const spec = specById.get(inp.dataset.ctfNum);
      if (!spec) return;
      inp.addEventListener('change', () => {
        const v = Number(inp.value);
        if (Number.isFinite(v)) {
          applySpecUiValue(spec, v, true);
          refresh();
        }
      });
    });

    body.querySelectorAll('[data-ctf-range]').forEach((rangeEl) => {
      const spec = specById.get(rangeEl.dataset.ctfRange);
      if (!spec) return;
      let pushedUndo = false;
      let ratioSeed = null;
      const beginScrub = () => {
        if (!pushedUndo) {
          this.app.pushUndo?.();
          pushedUndo = true;
          if (spec.prop === 'scaleX' || spec.prop === 'scaleY') {
            const sibProp = spec.prop === 'scaleX' ? 'scaleY' : 'scaleX';
            const tfNow = this.app.getEffectiveLayerTransform(layer, frame) || {};
            ratioSeed = {
              baseSelf: Math.max(0.01, Number(tfNow[spec.prop] ?? 1)),
              baseSib: Math.max(0.01, Number(tfNow[sibProp] ?? 1))
            };
          }
        }
        this._isScrubbingClipTransform = true;
      };
      rangeEl.addEventListener('pointerdown', beginScrub);
      rangeEl.addEventListener('touchstart', beginScrub, { passive: true });
      rangeEl.addEventListener('input', (e) => {
        beginScrub();
        applySpecUiValue(spec, Number(e.target.value), false, ratioSeed);
      });
      rangeEl.addEventListener('change', (e) => {
        this._isScrubbingClipTransform = false;
        applySpecUiValue(spec, Number(e.target.value), !pushedUndo, ratioSeed);
        ratioSeed = null;
        if (pushedUndo) {
          pushedUndo = false;
          this.app.commitWithoutHistory?.();
        }
        refresh();
      });
      rangeEl.addEventListener('pointercancel', () => {
        this._isScrubbingClipTransform = false;
        pushedUndo = false;
        ratioSeed = null;
      });
      rangeEl.addEventListener('dblclick', () => {
        if (spec.resetRaw === undefined) return;
        const resetUi = typeof spec.toUi === 'function' ? spec.toUi(spec.resetRaw) : spec.resetRaw;
        applySpecUiValue(spec, resetUi, true);
        refresh();
      });
    });

    this.bindLayer3DExtrudeEvents(body, layer);
  }

  renderCameraPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetCamera')) return;
    const body = document.getElementById('cameraBody');
    if (!body) return;
    const cam = this.app.project.camera;
    const autoRec = Boolean(this.app.viewport3D?.autoRecord);
    const viewMode = this.app.viewport3D?.viewMode || 'camera';
    const axisLock = this.app.viewport3D?.axisLock || 'free';
    const curF = Math.round(this.app.currentFrame);
    const curCam = this.app.getEffectiveCamera(curF);
    const pendingCam = Boolean(this.app._pending3DCamPose && this.app._pending3DCamPose.frame === curF);
    const hasCamKf = KeyframeEngine.hasAnyCameraKeyframeAtFrame(cam, curF);

    this.setBodyHtmlPreservingScroll(body, `
      ${pendingCam ? `
        <div class="alert alert-warning py-1 px-2 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-2 small">
          <span><i class="bi bi-camera-video me-1"></i>Kamera 3D bergerak di <strong>F${curF}</strong> — klik Keyframe untuk menyimpan.</span>
          <button id="btnCamDiscardPending" type="button" class="btn btn-xs btn-outline-light py-0 px-2">Batal</button>
        </div>
      ` : ''}
      <div class="d-flex flex-wrap gap-3 mb-2">
        <div class="form-check form-switch mb-0">
          <input class="form-check-input" type="checkbox" id="camEnabled" ${cam.enabled ? 'checked' : ''} />
          <label class="form-check-label small fw-semibold" for="camEnabled">WebGL 3D Camera</label>
        </div>
        <div class="form-check form-switch mb-0">
          <input class="form-check-input" type="checkbox" id="camAutoRec" ${autoRec ? 'checked' : ''} />
          <label class="form-check-label small text-danger fw-semibold" for="camAutoRec">Auto-Rec Motion</label>
        </div>
        <div class="form-check form-switch mb-0">
          <input class="form-check-input" type="checkbox" id="camMotionBlur" ${cam.motionBlur ? 'checked' : ''} />
          <label class="form-check-label small" for="camMotionBlur">Motion Blur</label>
        </div>
      </div>

      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 p-2 rounded bg-dark border border-secondary-subtle">
        <div class="btn-group btn-group-sm" role="group" aria-label="3D Viewport Mode">
          <button id="btnCamViewCamera" type="button" class="btn ${viewMode === 'camera' ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}">Camera View</button>
          <button id="btnCamViewScene" type="button" class="btn ${viewMode === 'scene' ? 'btn-warning text-dark fw-semibold' : 'btn-outline-secondary'}">Scene Orbit</button>
        </div>
        <div class="d-flex flex-wrap align-items-center gap-1">
          <button id="btnCamBehindView" type="button" class="btn btn-xs btn-outline-warning py-1 px-2" title="Posisikan sudut pandang Scene di belakang Render Cam 3D">
            <i class="bi bi-camera-video me-1"></i>Belakang Cam
          </button>
          <button id="btnCamSnapToView" type="button" class="btn btn-xs btn-outline-warning py-1 px-2 ${viewMode === 'scene' ? '' : 'd-none'}">
            <i class="bi bi-crosshair2 me-1"></i>Snap Render Cam ke View
          </button>
        </div>
        <div class="btn-group btn-group-xs" role="group" aria-label="Axis Lock">
          ${['free', 'x', 'y', 'z'].map((ax) => `
            <button type="button" class="btn ${axisLock === ax ? 'btn-info text-dark fw-bold' : 'btn-outline-secondary'}" data-cam-axis-lock="${ax}">${ax === 'free' ? 'Free' : ax.toUpperCase()}</button>
          `).join('')}
        </div>
      </div>

      <div class="small text-secondary mb-1 d-flex justify-content-between">
        <span>Posisi Render Cam 3D: <strong class="text-warning">(X:${Math.round(curCam.x)}, Y:${Math.round(curCam.y)}, Z:${Math.round(curCam.z)})</strong></span>
        <span>Origin Dunia: <strong class="text-success">(0, 0, 0)</strong></span>
      </div>

      <div class="row g-2">
        <div class="col-4 col-sm-3"><label class="form-label small text-secondary mb-0">Cam X</label><input id="camX" type="number" class="form-control form-control-sm" value="${Math.round(curCam.x)}" /></div>
        <div class="col-4 col-sm-3"><label class="form-label small text-secondary mb-0">Cam Y</label><input id="camY" type="number" class="form-control form-control-sm" value="${Math.round(curCam.y)}" /></div>
        <div class="col-4 col-sm-3"><label class="form-label small text-secondary mb-0">Cam Z</label><input id="camZ" type="number" class="form-control form-control-sm" value="${Math.round(curCam.z)}" /></div>
        <div class="col-3"><label class="form-label small text-secondary mb-0">Rot X (°)</label><input id="camRX" type="number" class="form-control form-control-sm" value="${Math.round(curCam.rotX)}" /></div>
        <div class="col-3"><label class="form-label small text-secondary mb-0">Rot Y (°)</label><input id="camRY" type="number" class="form-control form-control-sm" value="${Math.round(curCam.rotY)}" /></div>
        <div class="col-3"><label class="form-label small text-secondary mb-0">Rot Z (°)</label><input id="camRZ" type="number" class="form-control form-control-sm" value="${Math.round(curCam.rotZ || 0)}" /></div>
        <div class="col-3"><label class="form-label small text-secondary mb-0">Zoom</label><input id="camZoom" type="number" step="any" min="0" class="form-control form-control-sm" value="${Number((Number(curCam.zoom) > 0 ? Number(curCam.zoom) : 1).toPrecision(5))}" /></div>
      </div>
      <div class="mt-2 d-flex gap-1 mb-2">
        <button id="btnCamKf" class="btn btn-sm ${pendingCam ? 'btn-warning text-dark fw-semibold' : hasCamKf ? 'btn-info text-dark fw-semibold' : 'mf-btn-accent'} flex-grow-1"><i class="bi bi-diamond-fill me-1"></i>${pendingCam ? `Simpan Key @ F${curF}` : hasCamKf ? `Hapus Key @ F${curF}` : `Key @ F${curF}`}</button>
        <button id="btnCamSmoothPath" class="btn btn-sm btn-outline-info"><i class="bi bi-bezier2 me-1"></i>Smooth Path</button>
        <button id="btnCamReset" class="btn btn-sm btn-outline-light">Reset</button>
      </div>
      <div>
        <label class="form-label small text-secondary mb-1">Camera Motion Keyframe Presets</label>
        <div class="d-flex flex-wrap gap-1">
          ${CAMERA_MOTION_PRESETS.map((cp) => `
            <button type="button" class="btn btn-xs btn-outline-info py-1 px-2" data-cam-preset="${cp.id}">
              <i class="bi ${cp.icon} me-1"></i>${cp.label}
            </button>
          `).join('')}
        </div>
      </div>
    `);

    body.querySelector('#camEnabled').onchange = (e) => {
      const enabled = e.target.checked;
      this.app.mutateProject(() => { cam.enabled = enabled; });
      this.app.setViewport3DEnabled(enabled);
    };
    body.querySelector('#camAutoRec')?.addEventListener('change', (e) => {
      this.app.setViewport3DAutoRecord(e.target.checked);
    });
    body.querySelector('#camMotionBlur').onchange = (e) => {
      if (this.app.setProjectMotionBlur) {
        this.app.setProjectMotionBlur(e.target.checked, false);
      } else {
        this.app.mutateProject(() => { cam.motionBlur = e.target.checked; });
      }
    };
    body.querySelector('#btnCamViewCamera')?.addEventListener('click', () => this.app.setViewport3DViewMode('camera'));
    body.querySelector('#btnCamViewScene')?.addEventListener('click', () => this.app.setViewport3DViewMode('scene'));
    body.querySelector('#btnCamBehindView')?.addEventListener('click', () => this.app.snapViewportOrientationToAxis('behind'));
    body.querySelector('#btnCamSnapToView')?.addEventListener('click', () => this.app.snapActiveCameraToSceneView());
    body.querySelectorAll('[data-cam-axis-lock]').forEach((btn) => {
      btn.addEventListener('click', () => this.app.setViewport3DAxisLock(btn.dataset.camAxisLock));
    });
    const bindCam = (id, prop, fallback = 0, minVal = -Infinity, maxVal = Infinity) => {
      body.querySelector(id).onchange = (e) => {
        const parsed = Number(e.target.value);
        const val = Number.isFinite(parsed) ? Math.max(minVal, Math.min(maxVal, parsed)) : fallback;
        this.app.setCameraProp(prop, val, true);
      };
    };
    bindCam('#camX', 'x');
    bindCam('#camY', 'y');
    bindCam('#camZ', 'z');
    bindCam('#camRX', 'rotX', 0);
    bindCam('#camRY', 'rotY', 0);
    bindCam('#camRZ', 'rotZ');
    bindCam('#camZoom', 'zoom', 1, 1e-6, Infinity);
    body.querySelector('#btnCamDiscardPending')?.addEventListener('click', () => this.app.clearPending3DPose(true));
    body.querySelector('#btnCamKf').onclick = () => this.app.keyframeCameraAtPlayhead();
    body.querySelector('#btnCamSmoothPath')?.addEventListener('click', () => this.app.smoothCameraPath());
    body.querySelector('#btnCamReset').onclick = () => this.app.resetCameraRig();
    body.querySelectorAll('[data-cam-preset]').forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.camPreset;
        this.app.mutateProject(() => {
          KeyframeEngine.applyCameraPreset(cam, pid, this.app.project.durationFrames);
          TimelineEngine.syncCameraToLayer(this.app.project);
        }, { clearCameraPending: true });
        this.app.showToast(`Applied camera motion: ${btn.textContent.trim()}`);
      };
    });
  }

  renderLutControlsHtml(target, isVirtual) {
    const fx = target?.fx || {};
    const activeLutKey = fx.lutKey || target?.lutKey || 'none';
    const lutInt = fx.lutIntensity ?? target?.lutIntensity ?? 1.0;
    const customLuts = LutManager.listCustomLuts();
    return `
      <div class="p-2 rounded bg-dark border border-secondary-subtle mt-2">
        <div class="d-flex justify-content-between align-items-center mb-1 gap-2">
          <span class="small fw-semibold text-warning"><i class="bi bi-film me-1"></i>3D LUT (.cube) GPU Color Grading</span>
          <label class="btn btn-xs btn-outline-warning py-0 px-2 mb-0" style="cursor:pointer;">
            <i class="bi bi-upload me-1"></i>Import .cube
            <input id="inpImportCubeLut" type="file" accept=".cube,.txt" class="d-none" />
          </label>
        </div>
        <div class="d-flex flex-wrap gap-1 mb-2">
          ${BUILTIN_LUT_PRESETS.map((lp) => `
            <button type="button" class="btn btn-xs ${activeLutKey === lp.id ? 'btn-warning text-dark fw-semibold' : 'btn-outline-light'} py-1 px-2" data-lut-key="${this.esc(lp.id)}">${this.esc(lp.label)}</button>
          `).join('')}
          ${customLuts.map((cl) => `
            <button type="button" class="btn btn-xs ${activeLutKey === cl.key ? 'btn-info text-dark fw-semibold' : 'btn-outline-info'} py-1 px-2" data-lut-key="${this.esc(cl.key)}"><i class="bi bi-file-earmark-code me-1"></i>${this.esc(cl.title || cl.key)}</button>
          `).join('')}
        </div>
        ${!isVirtual && activeLutKey !== 'none' ? `
          <div>
            ${this._sliderHeadHtml({
              labelHtml: `LUT Intensity (<span id="lblLutInt">${Math.round(lutInt * 100)}%</span>)`,
              infoTitle: 'LUT Intensity',
              infoText: 'Mengatur kekuatan pewarnaan sinematik 3D LUT yang diterapkan pada klip.'
            })}
            <input id="fxLutInt" type="range" min="0" max="1" step="0.05" class="form-range" value="${lutInt}" />
          </div>
        ` : ''}
      </div>
    `;
  }

  bindLutControlEvents(body, layer, rerenderFn) {
    const applyLut = (lutKey, titleLabel = '', cubeText = '') => {
      if (lutKey && lutKey !== 'none') {
        try {
          if (cubeText) LutManager.registerCustomCube(lutKey, cubeText);
          LutManager.ensureUploadedToPreview(lutKey, cubeText);
        } catch {}
      }
      if (!layer) {
        const startFrame = Math.max(0, Math.round(this.app.currentFrame || 0));
        const durationFrames = this.app._computeTimedAdjustmentDuration(startFrame);
        this.app.mutateProject(() => {
          const adj = TimelineEngine.createAdjustmentLayer(this.app.project, startFrame, {
            adjustmentKind: 'filter',
            name: `LUT: ${titleLabel || lutKey}`,
            durationFrames,
            fx: { lutKey, lutIntensity: 1.0, lutCubeText: cubeText || '' }
          });
          TimelineEngine.addLayer(this.app.project, adj);
          TimelineEngine.normalizeTrackZOrder(this.app.project);
          this.app.selectedLayerId = adj.id;
          this.app.selectedLayerIds = new Set([adj.id]);
        });
        this.app.showToast(`3D LUT "${titleLabel || lutKey}" ditambahkan ke timeline`);
        rerenderFn();
        return;
      }
      const fx = this.ensureLayerFx(layer);
      this.app.mutateProject(() => {
        fx.lutKey = lutKey;
        if (cubeText) fx.lutCubeText = cubeText;
        else if (lutKey === 'none') fx.lutCubeText = '';
        if (fx.lutIntensity === undefined || fx.lutIntensity === 0) fx.lutIntensity = 1.0;
      });
      rerenderFn();
    };

    body.querySelectorAll('[data-lut-key]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.lutKey || 'none';
        applyLut(key, btn.textContent.trim(), '');
      };
    });

    body.querySelector('#inpImportCubeLut')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const text = await f.text();
        const lutKey = `custom_${Date.now().toString(36)}`;
        const entry = LutManager.registerCustomCube(lutKey, text);
        applyLut(lutKey, entry.title || f.name.replace(/\.cube$/i, ''), text);
        this.app.showToast(`Imported 3D LUT: ${entry.title} (${entry.size}³)`);
      } catch (err) {
        this.app.showToast(`Invalid .cube file: ${err?.message || 'parse error'}`);
      }
    });

    if (layer) {
      const fx = this.ensureLayerFx(layer);
      this.bindLiveRange(body.querySelector('#fxLutInt'), body.querySelector('#lblLutInt'), fx, 'lutIntensity', (v) => `${Math.round(v * 100)}%`);
    }
  }

  renderFiltersPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetFilters')) return;
    const body = document.getElementById('filtersBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();
    if (layer && (layer.type === 'audio' || layer.type === 'group')) {
      body.innerHTML = `<div class="text-center text-secondary py-4 small">Filters apply to Video, Image, Text, Shape, or Adjustment layers.</div>`;
      return;
    }
    const isVirtual = !layer;
    const target = layer || { type: 'virtual', filterId: 'normal', filterIntensity: 1, fx: {}, keyframes: {} };
    const isAdjustment = !isVirtual && target.type === 'adjustment';
    const filterCats = [
      { id: 'all', label: 'All' },
      { id: 'favorites', label: 'Favorit' },
      { id: 'cinema', label: 'Cinema' },
      { id: 'warm', label: 'Warm/Vibe' },
      { id: 'bw', label: 'Film/B&W' },
      { id: 'neon', label: 'Neon/Ice' }
    ];
    const visibleFilters = this.activeFilterCat === 'all'
      ? FILTER_PRESETS
      : this.activeFilterCat === 'favorites'
        ? FILTER_PRESETS.filter((f) => this._isFavoriteItem('filter', f.id))
        : FILTER_PRESETS.filter((f) => f.id === 'normal' || f.cat === this.activeFilterCat);

    const curF = Math.round(this.app.currentFrame);
    const hasIntTrack = !isVirtual && (target.keyframes?.intensity?.length || 0) > 0;
    const hasIntKfAtF = !isVirtual && Boolean(KeyframeEngine.getKeyframeAtFrame(target, 'intensity', curF));
    const effFilterInt = hasIntTrack
      ? KeyframeEngine.getValueAtFrame(target, 'intensity', curF, target.filterIntensity ?? 1)
      : (target.filterIntensity ?? 1);

    this.setBodyHtmlPreservingScroll(body, `
      ${isAdjustment ? `
        <div class="alert alert-warning bg-dark border-warning-subtle py-1 px-2 mb-2 small d-flex align-items-center gap-2">
          <i class="bi bi-sliders2-vertical text-warning"></i>
          <span><strong>Timeline Filter</strong> — Geser atau tahan pojok kiri/kanan atas di timeline untuk atur durasi.</span>
        </div>
      ` : isVirtual ? `
        <div class="alert alert-info bg-dark border-info-subtle py-1 px-2 mb-2 small d-flex align-items-center gap-2">
          <i class="bi bi-layers-half text-info"></i>
          <span>Tap <strong>Filter</strong> untuk menambahkannya sebagai item di Timeline agar bisa diatur kemunculannya.</span>
        </div>
      ` : ''}
      <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
        <span class="small text-secondary">${isAdjustment && target.adjustmentKind === 'filter' ? 'Filter Timeline terpilih' : 'Tap filter = buat item Filter di Timeline'}</span>
        <div class="d-flex gap-1 flex-shrink-0">
          <button id="btnAddNewFilterItem" type="button" class="btn btn-xs btn-outline-info py-0 px-2"><i class="bi bi-plus-circle me-1"></i>+ Item Baru</button>
          ${!isVirtual ? `<button id="btnFilterReset" type="button" class="btn btn-xs btn-outline-secondary py-0 px-2">Reset</button>` : ''}
        </div>
      </div>
      <div class="mf-cat-scroll mb-1" data-scroll-key="flt_cats">
        ${filterCats.map((c) => `
          <button type="button" class="btn btn-xs ${this.activeFilterCat === c.id ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'} py-0 px-2 text-nowrap" data-flt-cat="${c.id}">${c.label}</button>
        `).join('')}
      </div>
      ${visibleFilters.some((fp) => !this.getFilterPreviewInfo(fp).graded) ? `
        <div id="filterThumbLoadingBar" class="mf-font-loading-bar" role="status" aria-live="polite">
          <span class="spinner-border spinner-border-sm text-info flex-shrink-0" aria-hidden="true"></span>
          <span class="text-truncate">Memuat preview foto filter...</span>
        </div>
      ` : ''}
      <div class="mf-tile-grid mb-2">
        ${visibleFilters.length === 0
          ? `<div class="text-secondary small py-3" style="grid-column:1 / -1;text-align:center;">Belum ada filter favorit.</div>`
          : visibleFilters.map((fp) => this._renderFilterTileHtml(fp, target.filterId || 'normal')).join('')}
      </div>
      ${!isVirtual ? `
        <div class="row g-2 align-items-end">
          <div class="col-8">
            ${this._sliderHeadHtml({
              labelHtml: `Filter Intensity (<span id="lblFilterInt">${Math.round(effFilterInt * 100)}%</span>)`,
              infoTitle: 'Filter Intensity',
              infoText: 'Mengatur seberapa kuat preset filter warna mempengaruhi tampilan gambar/video.',
              rightExtraHtml: isAdjustment ? `<button id="btnToggleFilterIntKf" type="button" class="btn btn-xs ${hasIntKfAtF ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" title="Keyframe Intensitas Filter @ F${curF}"><i class="bi ${hasIntKfAtF ? 'bi-diamond-fill' : 'bi-diamond'}"></i></button>` : ''
            })}
            <input id="fxFilterInt" type="range" min="0" max="1" step="0.05" class="form-range" value="${effFilterInt}" />
          </div>
          <div class="col-4">
            <button id="btnFilterApplyAll" type="button" class="btn btn-xs btn-outline-info w-100 py-1">Apply to All</button>
          </div>
        </div>
      ` : ''}
      ${this.renderLutControlsHtml(target, isVirtual)}
    `);

    this.bindLutControlEvents(body, layer, () => this.renderFiltersPanel({ force: true }));
    this._bindFavoriteButtons(body, () => this.renderFiltersPanel({ force: true }));
    this._hydrateAsyncStageImages(body);
    this._scheduleFilterThumbBatch();

    body.querySelectorAll('[data-flt-cat]').forEach((btn) => {
      btn.onclick = () => {
        this.activeFilterCat = btn.dataset.fltCat;
        this.renderFiltersPanel({ force: true });
      };
    });
    body.querySelector('#btnAddNewFilterItem')?.addEventListener('click', () => {
      const preset = FILTER_PRESETS.find((p) => p.id === layer?.filterId && p.id !== 'normal')
        || FILTER_PRESETS.find((p) => p.id !== 'normal')
        || FILTER_PRESETS[0];
      if (preset) this.app.applyFilterAsTimelineItem(preset, { forceNew: true });
    });
    body.querySelectorAll('[data-fx-preset]').forEach((btn) => {
      btn.onclick = (e) => {
        if (e.target.closest('.mf-tile-fav-btn')) return;
        const fp = FILTER_PRESETS.find((p) => p.id === btn.dataset.fxPreset);
        if (fp) this.app.applyFilterAsTimelineItem(fp);
      };
    });

    if (!layer) return;
    const fx = this.ensureLayerFx(layer);
    body.querySelector('#btnFilterReset')?.addEventListener('click', () => {
      this.app.mutateProject(() => {
        layer.filterId = 'normal';
        layer.filterIntensity = 1;
        TimelineEngine.applyFilterWithIntensity(layer, 'normal', FILTER_PRESETS[0].fx, 1);
      });
    });
    body.querySelector('#btnToggleFilterIntKf')?.addEventListener('click', () => {
      this.app.togglePropLaneKeyframe(layer.id, 'intensity', Math.round(this.app.currentFrame));
    });
    body.querySelector('#btnFilterApplyAll')?.addEventListener('click', () => this.app.applyFilterAndAdjustToAllClips(layer));

    const filterIntEl = body.querySelector('#fxFilterInt');
    const lblFilterInt = body.querySelector('#lblFilterInt');
    if (filterIntEl) {
      let startInt = layer.filterIntensity ?? 1;
      let startIntKfs = JSON.parse(JSON.stringify(layer.keyframes?.intensity || []));
      let capInt = false;
      const capStart = () => {
        if (!capInt) {
          startInt = layer.filterIntensity ?? 1;
          startIntKfs = JSON.parse(JSON.stringify(layer.keyframes?.intensity || []));
          capInt = true;
        }
      };
      filterIntEl.addEventListener('pointerdown', capStart);
      filterIntEl.addEventListener('input', (e) => {
        capStart();
        const val = Number(e.target.value);
        const fp = FILTER_PRESETS.find((p) => p.id === (layer.filterId || 'normal')) || FILTER_PRESETS[0];
        if (lblFilterInt) lblFilterInt.textContent = `${Math.round(val * 100)}%`;
        if ((layer.keyframes?.intensity?.length || 0) > 0) {
          KeyframeEngine.setKeyframe(layer, 'intensity', Math.round(this.app.currentFrame), val);
        } else {
          TimelineEngine.applyFilterWithIntensity(layer, fp.id, fp.fx, val);
        }
        this.app.renderPreview();
      });
      filterIntEl.addEventListener('change', (e) => {
        const nextVal = Number(e.target.value);
        const fp = FILTER_PRESETS.find((p) => p.id === (layer.filterId || 'normal')) || FILTER_PRESETS[0];
        if (!layer.keyframes) layer.keyframes = {};
        layer.keyframes.intensity = startIntKfs;
        TimelineEngine.applyFilterWithIntensity(layer, fp.id, fp.fx, startInt);
        capInt = false;
        this.app.mutateProject(() => {
          if ((layer.keyframes?.intensity?.length || 0) > 0) {
            KeyframeEngine.setKeyframe(layer, 'intensity', Math.round(this.app.currentFrame), nextVal);
          } else {
            TimelineEngine.applyFilterWithIntensity(layer, fp.id, fp.fx, nextVal);
          }
        });
      });
    }
    void fx;
  }

  renderEffectsPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetEffects')) return;
    const body = document.getElementById('effectsBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();
    if (layer && (layer.type === 'audio' || layer.type === 'group')) {
      body.innerHTML = `<div class="text-center text-secondary py-4 small">Video Effects apply to Video, Image, Text, Shape, or Adjustment layers.</div>`;
      return;
    }
    const isVirtual = !layer;
    const target = layer || { type: 'virtual', vfx: { type: 'none', intensity: 0.75, speed: 1 }, vfxStack: [], keyframes: {} };
    const vfx = isVirtual ? target.vfx : this.ensureLayerVfx(target);
    const thumbSrc = this.getPreviewThumbSrc();
    const effectCats = [
      { id: 'all', label: 'All' },
      { id: 'favorites', label: 'Favorit' },
      { id: 'trending', label: 'Trending' },
      { id: 'retro', label: 'Retro' },
      { id: 'lens', label: 'Lens/Optic' }
    ];
    const visibleVfx = this.activeEffectCat === 'all'
      ? VIDEO_EFFECT_PRESETS
      : this.activeEffectCat === 'favorites'
        ? VIDEO_EFFECT_PRESETS.filter((e) => this._isFavoriteItem('effect', e.id))
        : VIDEO_EFFECT_PRESETS.filter((e) => e.id === 'none' || e.cat === this.activeEffectCat);
    const isAdjustment = !isVirtual && target.type === 'adjustment';
    const vfxStack = Array.isArray(target.vfxStack) && target.vfxStack.length > 0
      ? target.vfxStack
      : TimelineEngine.getActiveVfxList(target);
    const activeEntry = vfxStack.find((item) => item.id === this.selectedVfxId) || vfxStack[0] || vfx;
    if (activeEntry?.id && vfxStack.some((x) => x.id === activeEntry.id)) {
      this.selectedVfxId = activeEntry.id;
    }

    const curF = Math.round(this.app.currentFrame);
    const hasIntTrack = !isVirtual && (target.keyframes?.intensity?.length || 0) > 0;
    const hasIntKfAtF = !isVirtual && Boolean(KeyframeEngine.getKeyframeAtFrame(target, 'intensity', curF));
    const effInt = hasIntTrack
      ? KeyframeEngine.getValueAtFrame(target, 'intensity', curF, activeEntry?.intensity ?? 0.75)
      : (activeEntry?.intensity ?? 0.75);

    this.setBodyHtmlPreservingScroll(body, `
      ${isAdjustment ? `
        <div class="alert alert-warning bg-dark border-warning-subtle py-1 px-2 mb-2 small d-flex align-items-center gap-2">
          <i class="bi bi-sliders2-vertical text-warning"></i>
          <span><strong>Timeline Effect</strong> — Geser atau tahan pojok kiri/kanan atas di timeline untuk atur durasi.</span>
        </div>
      ` : isVirtual ? `
        <div class="alert alert-info bg-dark border-info-subtle py-1 px-2 mb-2 small d-flex align-items-center gap-2">
          <i class="bi bi-layers-half text-info"></i>
          <span>Tap <strong>Effect</strong> untuk menambahkannya sebagai item di Timeline agar bisa diatur kemunculannya.</span>
        </div>
      ` : ''}
      <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
        <span class="small text-secondary">${isAdjustment && target.adjustmentKind === 'effect' ? `Item Efek aktif (${vfxStack.filter((x) => x.enabled !== false && x.type !== 'none').length}) · Tap <strong class="text-info">+</strong> utk lapis` : 'Tap efek = buat item Timeline baru di playhead'}</span>
        <div class="d-flex gap-1 flex-shrink-0">
          <button id="btnAddNewEffectItem" type="button" class="btn btn-xs btn-outline-info py-0 px-2"><i class="bi bi-plus-circle me-1"></i>+ Item Baru</button>
          ${!isVirtual && !isAdjustment ? `<button id="btnAddAdjLayerQuick" type="button" class="btn btn-xs btn-outline-warning py-0 px-2"><i class="bi bi-sliders2-vertical me-1"></i>+ Adj</button>` : ''}
          ${!isVirtual ? `<button id="btnEffectReset" type="button" class="btn btn-xs btn-outline-secondary py-0 px-2">Reset</button>` : ''}
        </div>
      </div>
      ${vfxStack.length > 0 ? `
        <div class="d-flex flex-column gap-1 mb-2">
          ${vfxStack.map((item, idx) => {
            const meta = VIDEO_EFFECT_PRESETS.find((e) => e.id === item.type);
            const isSel = activeEntry && activeEntry.id === item.id;
            return `
              <div class="mf-vfx-stack-item d-flex align-items-center justify-content-between gap-2 ${isSel ? 'border-info' : ''}" data-vfx-select="${item.id}" style="cursor:pointer;">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span class="badge ${item.enabled === false ? 'bg-secondary' : 'bg-info text-dark'}" style="font-size:0.6rem;">#${idx + 1}</span>
                  <span class="small fw-semibold text-truncate ${item.enabled === false ? 'text-secondary text-decoration-line-through' : 'text-light'}">${this.esc(meta?.label || item.type)}</span>
                  <span class="text-secondary" style="font-size:0.64rem;">${Math.round((item.intensity ?? 0.65) * 100)}%</span>
                </div>
                <div class="d-flex align-items-center gap-1 flex-shrink-0">
                  <button type="button" class="btn btn-xs ${item.enabled === false ? 'btn-outline-secondary' : 'btn-outline-info'} py-0 px-1" data-vfx-toggle="${item.id}" title="Toggle Effect">
                    <i class="bi ${item.enabled === false ? 'bi-eye-slash' : 'bi-eye'}"></i>
                  </button>
                  <button type="button" class="btn btn-xs btn-outline-danger py-0 px-1" data-vfx-del="${item.id}" title="Remove Effect">
                    <i class="bi bi-x-lg"></i>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
      <div class="mf-cat-scroll mb-1" data-scroll-key="ef_cats">
        ${effectCats.map((c) => `
          <button type="button" class="btn btn-xs ${this.activeEffectCat === c.id ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'} py-0 px-2 text-nowrap" data-ef-cat="${c.id}">${c.label}</button>
        `).join('')}
      </div>
      <div class="mf-tile-grid mb-2">
        ${visibleVfx.length === 0
          ? `<div class="text-secondary small py-3" style="grid-column:1 / -1;text-align:center;">Belum ada efek favorit.</div>`
          : visibleVfx.map((ef) => this._renderEffectTileHtml(ef, thumbSrc, activeEntry?.type || 'none')).join('')}
      </div>
      ${!isVirtual ? `
        <div class="row g-2 align-items-end">
          <div class="col-4">
            ${this._sliderHeadHtml({
              labelHtml: `Intensity (<span id="lblVfxInt">${Math.round(effInt * 100)}%</span>)`,
              infoTitle: 'Effect Intensity',
              infoText: 'Mengatur kekuatan efek visual (VFX) yang aktif pada klip atau adjustment.',
              rightExtraHtml: isAdjustment ? `<button id="btnToggleVfxIntKf" type="button" class="btn btn-xs ${hasIntKfAtF ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" title="Keyframe Intensitas Efek @ F${curF}"><i class="bi ${hasIntKfAtF ? 'bi-diamond-fill' : 'bi-diamond'}"></i></button>` : ''
            })}
            <input id="vfxIntensity" type="range" min="0.05" max="1.2" step="0.05" class="form-range" value="${effInt}" />
          </div>
          <div class="col-4">
            ${this._sliderHeadHtml({
              labelHtml: `Speed (<span id="lblVfxSpd">${(activeEntry?.speed ?? 1).toFixed(1)}x</span>)`,
              infoTitle: 'Effect Speed',
              infoText: 'Mengatur kecepatan animasi efek visual seperti getaran, kilau, atau glitch.'
            })}
            <input id="vfxSpeed" type="range" min="0.2" max="3" step="0.1" class="form-range" value="${activeEntry?.speed ?? 1}" />
          </div>
          <div class="col-4">
            <button id="btnFxApplyAll" type="button" class="btn btn-xs btn-outline-info w-100 py-1">Apply to All</button>
          </div>
        </div>
      ` : ''}
    `);

    this._bindFavoriteButtons(body, () => this.renderEffectsPanel({ force: true }));
    this._hydrateAsyncStageImages(body);

    body.querySelectorAll('[data-ef-cat]').forEach((btn) => {
      btn.onclick = () => {
        this.activeEffectCat = btn.dataset.efCat;
        this.renderEffectsPanel({ force: true });
      };
    });
    body.querySelector('#btnAddNewEffectItem')?.addEventListener('click', () => {
      const activeType = layer?.vfxStack?.[0]?.type || layer?.vfx?.type;
      const preset = VIDEO_EFFECT_PRESETS.find((p) => p.id === activeType && p.id !== 'none')
        || VIDEO_EFFECT_PRESETS.find((p) => p.id !== 'none');
      if (preset) this.app.applyEffectAsTimelineItem(preset, { forceNew: true });
    });
    body.querySelector('#btnAddAdjLayerQuick')?.addEventListener('click', () => {
      this.app.mutateProject(() => {
        const adj = TimelineEngine.createAdjustmentLayer(this.app.project, this.app.currentFrame);
        TimelineEngine.addLayer(this.app.project, adj);
        TimelineEngine.normalizeTrackZOrder(this.app.project);
        this.app.selectedLayerId = adj.id;
      });
      this.app.showToast('Added Adjustment Layer track');
    });
    body.querySelectorAll('[data-vfx-add]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const vid = btn.dataset.vfxAdd;
        const preset = VIDEO_EFFECT_PRESETS.find((p) => p.id === vid) || { id: vid, label: vid };
        const isAdjEffect = layer?.type === 'adjustment' &&
          (layer.adjustmentKind === 'effect' || (!layer.adjustmentKind && TimelineEngine.getActiveVfxList(layer).length > 0));
        this.app.applyEffectAsTimelineItem(preset, {
          forceNew: !isAdjEffect,
          stackOnExisting: isAdjEffect
        });
      };
    });
    body.querySelectorAll('[data-vfx-id]').forEach((btn) => {
      btn.onclick = (e) => {
        if (e.target.closest('[data-vfx-add], .mf-tile-fav-btn')) return;
        const vid = btn.dataset.vfxId;
        const preset = VIDEO_EFFECT_PRESETS.find((p) => p.id === vid) || { id: vid, label: vid };
        this.app.applyEffectAsTimelineItem(preset);
      };
    });

    if (!layer) return;
    body.querySelector('#btnEffectReset')?.addEventListener('click', () => {
      this.selectedVfxId = null;
      this.app.mutateProject(() => {
        vfx.type = 'none';
        TimelineEngine.setPrimaryLayerVfx(layer, 'none');
      });
    });
    body.querySelectorAll('[data-vfx-select]').forEach((row) => {
      row.onclick = (e) => {
        if (e.target.closest('[data-vfx-toggle]') || e.target.closest('[data-vfx-del]')) return;
        this.selectedVfxId = row.dataset.vfxSelect;
        this.renderEffectsPanel({ force: true });
      };
    });
    body.querySelectorAll('[data-vfx-toggle]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.app.mutateProject(() => TimelineEngine.toggleLayerVfx(layer, btn.dataset.vfxToggle));
      };
    });
    body.querySelectorAll('[data-vfx-del]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const delId = btn.dataset.vfxDel;
        if (this.selectedVfxId === delId) this.selectedVfxId = null;
        this.app.mutateProject(() => TimelineEngine.removeLayerVfx(layer, delId));
      };
    });

    const vfxTarget = (Array.isArray(layer.vfxStack) && layer.vfxStack.find((x) => x.id === this.selectedVfxId))
      || (Array.isArray(layer.vfxStack) && layer.vfxStack[0])
      || vfx;
    const vfxIntEl = body.querySelector('#vfxIntensity');
    const lblVfxInt = body.querySelector('#lblVfxInt');
    if (vfxIntEl) {
      let startVal = vfxTarget.intensity ?? 0.75;
      let startKfs = JSON.parse(JSON.stringify(layer.keyframes?.intensity || []));
      let cap = false;
      const capVfxStart = () => {
        if (!cap) {
          startVal = vfxTarget.intensity ?? 0.75;
          startKfs = JSON.parse(JSON.stringify(layer.keyframes?.intensity || []));
          cap = true;
        }
      };
      vfxIntEl.addEventListener('pointerdown', capVfxStart);
      vfxIntEl.addEventListener('input', (e) => {
        capVfxStart();
        const val = Number(e.target.value);
        if (lblVfxInt) lblVfxInt.textContent = `${Math.round(val * 100)}%`;
        if ((layer.keyframes?.intensity?.length || 0) > 0) {
          KeyframeEngine.setKeyframe(layer, 'intensity', Math.round(this.app.currentFrame), val);
        } else {
          vfxTarget.intensity = val;
          if (vfxTarget !== vfx) vfx.intensity = val;
        }
        this.app.renderPreview();
      });
      vfxIntEl.addEventListener('change', (e) => {
        const nextVal = Number(e.target.value);
        if (!layer.keyframes) layer.keyframes = {};
        layer.keyframes.intensity = startKfs;
        vfxTarget.intensity = startVal;
        if (vfxTarget !== vfx) vfx.intensity = startVal;
        cap = false;
        this.app.mutateProject(() => {
          if ((layer.keyframes?.intensity?.length || 0) > 0) {
            KeyframeEngine.setKeyframe(layer, 'intensity', Math.round(this.app.currentFrame), nextVal);
          } else if (vfxTarget?.id && Array.isArray(layer.vfxStack) && layer.vfxStack.some((x) => x.id === vfxTarget.id)) {
            TimelineEngine.updateLayerVfx(layer, vfxTarget.id, { intensity: nextVal });
          } else {
            vfx.intensity = nextVal;
          }
        });
      });
    }
    const vfxSpdEl = body.querySelector('#vfxSpeed');
    const lblVfxSpd = body.querySelector('#lblVfxSpd');
    if (vfxSpdEl) {
      let startSpd = vfxTarget.speed ?? 1;
      let capSpd = false;
      vfxSpdEl.addEventListener('pointerdown', () => { if (!capSpd) { startSpd = vfxTarget.speed ?? 1; capSpd = true; } });
      vfxSpdEl.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        if (lblVfxSpd) lblVfxSpd.textContent = `${val.toFixed(1)}x`;
        vfxTarget.speed = val;
        if (vfxTarget !== vfx) vfx.speed = val;
        this.app.renderPreview();
      });
      vfxSpdEl.addEventListener('change', (e) => {
        const nextVal = Number(e.target.value);
        vfxTarget.speed = startSpd;
        if (vfxTarget !== vfx) vfx.speed = startSpd;
        capSpd = false;
        this.app.mutateProject(() => {
          if (vfxTarget?.id && Array.isArray(layer.vfxStack) && layer.vfxStack.some((x) => x.id === vfxTarget.id)) {
            TimelineEngine.updateLayerVfx(layer, vfxTarget.id, { speed: nextVal });
          } else {
            vfx.speed = nextVal;
          }
        });
      });
    }
    body.querySelector('#btnToggleVfxIntKf')?.addEventListener('click', () => {
      this.app.togglePropLaneKeyframe(layer.id, 'intensity', Math.round(this.app.currentFrame));
    });
    body.querySelector('#btnFxApplyAll')?.addEventListener('click', () => this.app.applyFilterAndAdjustToAllClips(layer));
  }

  renderAdjustPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetAdjust')) return;
    const body = document.getElementById('adjustBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();
    if (!layer || layer.type === 'audio' || layer.type === 'group') {
      body.innerHTML = `<div class="text-center text-secondary py-4 small">Select a Video, Image, Text, Shape, or Adjustment layer to adjust Color, HSL, and Cutout.</div>`;
      return;
    }
    const fx = this.ensureLayerFx(layer);
    const blend = layer.blendMode || 'normal';
    const isAdjustment = layer.type === 'adjustment';
    let activeSub = this.activeAdjustSubTab === 'chroma' ? 'chroma' : 'adjust';
    if (isAdjustment) activeSub = 'adjust';
    const curHsl = fx.hsl?.[this.selectedHslIdx] || [0, 0, 0];
    const activeCh = HSL_CHANNELS[this.selectedHslIdx] || HSL_CHANNELS[0];
    const removeBgMode = fx.removeBgMode || (fx.chromaEnabled ? 'chroma' : 'none');
    const chromaColorUpper = String(fx.chromaColor || '#00FF00').toUpperCase();
    const chromaSwatches = ['#00D13B', '#0055FF', '#00C2FF', '#0A0A0A', '#F5F5F5'];

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex justify-content-between align-items-center mb-2 gap-1">
        <div class="btn-group btn-group-sm mf-hscroll-tabs flex-grow-1" data-scroll-key="adj_subtabs">
          <button type="button" class="btn ${activeSub === 'adjust' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-adj-sub="adjust">Adjust / HSL</button>
          ${!isAdjustment ? `<button type="button" class="btn ${activeSub === 'chroma' ? 'btn-success text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-adj-sub="chroma">Remove BG</button>` : ''}
        </div>
        <button id="btnAdjReset" class="btn btn-xs btn-outline-secondary py-1 px-2 flex-shrink-0">Reset</button>
      </div>
      ${activeSub === 'chroma' ? `
        <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
          <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
            <span class="small fw-semibold text-success"><i class="bi bi-person-bounding-box me-1"></i>Remove Background</span>
            <div class="btn-group btn-group-xs">
              <button type="button" class="btn ${removeBgMode === 'none' ? 'btn-secondary fw-semibold' : 'btn-outline-secondary'}" data-rbg-mode="none">Off</button>
              <button type="button" class="btn ${removeBgMode === 'auto' ? 'btn-success text-dark fw-semibold' : 'btn-outline-success'}" data-rbg-mode="auto"><i class="bi bi-magic me-1"></i>Auto</button>
              <button type="button" class="btn ${removeBgMode === 'chroma' ? 'btn-success text-dark fw-semibold' : 'btn-outline-success'}" data-rbg-mode="chroma"><i class="bi bi-eyedropper me-1"></i>Color Picker</button>
            </div>
          </div>

          ${removeBgMode === 'auto' ? `
            <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
              <span class="text-secondary" style="font-size:0.68rem;">Segmentasi AI on-device (ONNX + Subject ML Kit + OpenCV)</span>
              <div class="d-flex gap-1 flex-shrink-0">
                ${layer.type === 'video' ? `<button id="btnAutoBgPrebake" type="button" class="btn btn-xs btn-outline-success py-0 px-2">Pre-bake Video</button>` : ''}
                <button id="btnAutoBgRefresh" type="button" class="btn btn-xs btn-outline-info py-0 px-2">Re-analyze</button>
              </div>
            </div>
            <div class="mb-2">
              <label class="form-label mb-1" style="font-size:0.70rem;">Model AI Matting</label>
              <select id="fxAutoBgModel" class="form-select form-select-sm">
                <option value="auto" ${(fx.autoBgModel || 'auto') === 'auto' ? 'selected' : ''}>Auto Pintar (Rekomendasi)</option>
                <option value="rvm_mobilenetv3" ${fx.autoBgModel === 'rvm_mobilenetv3' ? 'selected' : ''}>RVM Video (Anti-Flicker Manusia)</option>
                <option value="u2netp" ${fx.autoBgModel === 'u2netp' ? 'selected' : ''}>U-2-Netp Lite (Cepat &amp; Objek)</option>
                <option value="isnet_general" ${fx.autoBgModel === 'isnet_general' ? 'selected' : ''}>IS-Net HD (Rambut &amp; Objek Detail)</option>
                <option value="mlkit_subject" ${fx.autoBgModel === 'mlkit_subject' ? 'selected' : ''}>Subject ML Kit (Bawaan)</option>
                <option value="opencv_saliency" ${fx.autoBgModel === 'opencv_saliency' ? 'selected' : ''}>OpenCV Offline (Fallback)</option>
              </select>
            </div>
            ${this._buildAiBgModelManagerHtml(fx.autoBgModel || 'auto')}
            <div id="aiPrebakeStatusWrap" class="${this.app?.aiMaskPrebakeActive ? '' : 'd-none'} mb-2 p-1 rounded border border-success-subtle bg-black bg-opacity-25">
              <div class="d-flex justify-content-between align-items-center" style="font-size:0.66rem;">
                <span class="text-success-emphasis" id="aiPrebakeLabel">${this.app?.aiMaskPrebakeLabel || 'Pre-baking matte video...'}</span>
                <span class="text-secondary" id="aiPrebakePct">${Math.round((this.app?.aiMaskPrebakePct || 0) * 100)}%</span>
              </div>
              <div class="progress mt-1" style="height:4px;">
                <div id="aiPrebakeBar" class="progress-bar bg-success" style="width:${Math.round((this.app?.aiMaskPrebakePct || 0) * 100)}%"></div>
              </div>
            </div>
            <div class="row g-2 mb-2">
              <div class="col-4">
                ${this._sliderHeadHtml({
                  labelHtml: `Threshold (<span id="lblAutoBgSens">${Math.round((fx.autoBgSensitivity ?? 0.48) * 100)}%</span>)`,
                  infoTitle: 'Threshold Auto BG',
                  infoText: 'Mengatur batas toleransi pemisahan subjek utama dari latar belakang.'
                })}
                <input id="fxAutoBgSens" type="range" min="0.08" max="0.92" step="0.02" class="form-range" value="${fx.autoBgSensitivity ?? 0.48}" />
              </div>
              <div class="col-4">
                ${this._sliderHeadHtml({
                  labelHtml: `Feather (<span id="lblAutoBgFeather">${Math.round((fx.autoBgFeather ?? 0.35) * 100)}%</span>)`,
                  infoTitle: 'Feather Auto BG',
                  infoText: 'Menghaluskan tepian potongan subjek agar tidak tampak kasar atau patah.'
                })}
                <input id="fxAutoBgFeather" type="range" min="0" max="0.95" step="0.02" class="form-range" value="${fx.autoBgFeather ?? 0.35}" />
              </div>
              <div class="col-4">
                ${this._sliderHeadHtml({
                  labelHtml: `Despill (<span id="lblChromaSp">${Math.round((fx.chromaSpill ?? 0.5) * 100)}%</span>)`,
                  infoTitle: 'Color Despill',
                  infoText: 'Menghilangkan pantulan sisa warna latar belakang pada tepi objek atau kulit.'
                })}
                <input id="fxChromaSp" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.chromaSpill ?? 0.5}" />
              </div>
            </div>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="fxAutoBgInvert" ${fx.autoBgInvert ? 'checked' : ''} />
              <label class="form-check-label small" for="fxAutoBgInvert">Invert Foreground / Background</label>
            </div>
          ` : removeBgMode === 'chroma' ? `
            ${this.buildChromaKeyCardHtml(layer, fx, { showEnableToggle: false })}
          ` : `
            <div class="text-secondary" style="font-size:0.70rem;">Choose <b>Auto</b> to isolate subjects automatically, or <b>Color Picker</b> to remove any picked background color with GPU GLES Chroma Key.</div>
          `}
        </div>
        <div class="p-2 rounded bg-dark border border-secondary-subtle">
          <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
            <div>
              <div class="small fw-semibold text-info"><i class="bi bi-scissors me-1"></i>Custom Cutout &amp; Alpha Stroke</div>
              <div class="text-secondary" style="font-size:0.65rem;">Erase BG manually with brush &amp; add glowing outline</div>
            </div>
            <button id="btnOpenCutoutBrush" type="button" class="btn btn-xs btn-outline-warning py-1 px-2" ${layer.type === 'video' || layer.type === 'image' ? '' : 'disabled'}>
              <i class="bi bi-eraser-fill me-1"></i>Brush Cutout
            </button>
          </div>
          <div class="row g-2 align-items-center">
            <div class="col-8">
              ${this._sliderHeadHtml({
                labelHtml: `Subject Outline (<span id="lblFxOutlineW">${Math.round((fx.outlineWidth || 0) * 100)}</span>)`,
                infoTitle: 'Subject Outline',
                infoText: 'Menambahkan garis tepi berwarna mengelilingi subjek yang sudah dipotong.'
              })}
              <input id="fxOutlineW" type="range" min="0" max="1" step="0.05" class="form-range" value="${fx.outlineWidth || 0}" />
            </div>
            <div class="col-4">
              <label class="form-label small text-secondary mb-0">Stroke Color</label>
              <input id="fxOutlineCol" type="color" class="form-control form-control-color form-control-sm w-100" value="${fx.outlineColor || '#FFFFFF'}" />
            </div>
          </div>
        </div>
      ` : `
        <div class="d-flex justify-content-between align-items-center gap-1 mb-2">
          <div class="d-flex gap-1">
            <button id="btnStyleCopy" type="button" class="btn btn-xs btn-outline-info py-1 px-2"><i class="bi bi-copy me-1"></i>Copy Style</button>
            <button id="btnStylePaste" type="button" class="btn btn-xs btn-outline-warning py-1 px-2" ${this.app.copiedClipStyle ? '' : 'disabled'}><i class="bi bi-clipboard-check me-1"></i>Paste Style</button>
          </div>
          <button id="btnAdjApplyAll" type="button" class="btn btn-xs btn-outline-light py-1 px-2">Apply to All</button>
        </div>
        ${(layer.type === 'video' || layer.type === 'image') ? (() => {
          const cm = layer.colorMatch;
          const cmEnabled = Boolean(cm?.enabled);
          const cmPct = Math.round((cm?.intensity ?? 0.78) * 100);
          const tlSwatches = cm?.targetPalette?.swatches || [];
          const srcSwatches = cm?.sourcePalette?.swatches || [];
          return `
            <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
              <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
                <div class="d-flex align-items-center gap-1">
                  <i class="bi bi-palette2 text-info"></i>
                  <span class="small fw-semibold">Auto Color Match</span>
                  <span class="badge ${cmEnabled ? 'bg-info text-dark' : 'bg-secondary'} px-1" style="font-size:0.58rem;">${cmEnabled ? 'Matched' : 'Off'}</span>
                </div>
                <div class="d-flex align-items-center gap-2">
                  <button id="btnColorMatchNow" type="button" class="btn btn-xs btn-outline-info py-0 px-2">Match Timeline</button>
                  ${cm ? `
                    <div class="form-check form-switch m-0">
                      <input class="form-check-input" type="checkbox" id="chkColorMatchOn" ${cmEnabled ? 'checked' : ''} aria-label="Toggle Auto Color Match" />
                    </div>
                  ` : ''}
                </div>
              </div>
              ${cm ? `
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                  <div class="d-flex align-items-center gap-1">
                    <span class="text-secondary" style="font-size:0.64rem;">Timeline Avg</span>
                    <div class="mf-color-swatch-row">
                      ${tlSwatches.slice(0, 4).map((s) => `<span class="mf-color-swatch-dot" style="background:${s.hex};" title="${s.hex}"></span>`).join('')}
                    </div>
                  </div>
                  <i class="bi bi-arrow-left text-info small"></i>
                  <div class="d-flex align-items-center gap-1">
                    <span class="text-secondary" style="font-size:0.64rem;">Clip Raw</span>
                    <div class="mf-color-swatch-row">
                      ${srcSwatches.slice(0, 4).map((s) => `<span class="mf-color-swatch-dot" style="background:${s.hex};" title="${s.hex}"></span>`).join('')}
                    </div>
                  </div>
                </div>
                <div>
                  ${this._sliderHeadHtml({
                    labelHtml: `Match Strength (<span id="lblColorMatchInt">${cmPct}%</span>)`,
                    infoTitle: 'Match Strength',
                    infoText: 'Mengatur seberapa kuat warna klip disesuaikan agar senada dengan klip lain.'
                  })}
                  <input id="rngColorMatchInt" type="range" min="0" max="1" step="0.02" class="form-range" value="${cm.intensity ?? 0.78}" />
                </div>
              ` : `
                <div class="text-secondary" style="font-size:0.66rem;">Matches this clip's brightness, contrast &amp; white balance to the average palette of existing timeline clips.</div>
              `}
            </div>
          `;
        })() : ''}
        <div class="row g-2 mb-2 align-items-center">
          <div class="col-7">
            <label class="form-label small text-secondary mb-0">Blend Mode</label>
            <select id="fxBlendMode" class="form-select form-select-sm">
              <option value="normal" ${blend === 'normal' ? 'selected' : ''}>Normal</option>
              <option value="add" ${blend === 'add' ? 'selected' : ''}>Add (Glow / Linear Dodge)</option>
              <option value="screen" ${blend === 'screen' ? 'selected' : ''}>Screen</option>
              <option value="multiply" ${blend === 'multiply' ? 'selected' : ''}>Multiply</option>
            </select>
          </div>
          <div class="col-5 pt-3">
            ${layer.type === 'video' ? `
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="fxReverseChk" ${layer.reversed ? 'checked' : ''} />
                <label class="form-check-label small" for="fxReverseChk">Reverse Clip</label>
              </div>
            ` : `<span class="small text-secondary">WebGL Color Engine</span>`}
          </div>
        </div>
        <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
          <div class="small fw-semibold text-info mb-1"><i class="bi bi-palette me-1"></i>HSL Selective Color (${activeCh.label})</div>
          <div class="mf-cat-scroll mb-2" data-scroll-key="adj_hsl_channels">
            ${HSL_CHANNELS.map((ch) => `
              <button type="button" class="mf-hsl-pill ${this.selectedHslIdx === ch.idx ? 'active' : ''}" data-hsl-ch="${ch.idx}" title="${ch.label}">
                <span class="mf-hsl-dot" style="background:${ch.color};"></span>
              </button>
            `).join('')}
          </div>
          <div class="row g-2">
            <div class="col-4">
              ${this._sliderHeadHtml({
                labelHtml: `Hue (<span id="lblHslH">${Math.round(curHsl[0] * 100)}</span>)`,
                infoTitle: 'HSL Hue',
                infoText: 'Menggeser rona warna pada rentang warna HSL yang dipilih.'
              })}
              <input id="fxHslH" type="range" min="-1" max="1" step="0.05" class="form-range" value="${curHsl[0]}" />
            </div>
            <div class="col-4">
              ${this._sliderHeadHtml({
                labelHtml: `Sat (<span id="lblHslS">${Math.round(curHsl[1] * 100)}</span>)`,
                infoTitle: 'HSL Saturation',
                infoText: 'Mengatur kepekatan warna pada rentang warna HSL yang dipilih.'
              })}
              <input id="fxHslS" type="range" min="-1" max="1" step="0.05" class="form-range" value="${curHsl[1]}" />
            </div>
            <div class="col-4">
              ${this._sliderHeadHtml({
                labelHtml: `Lum (<span id="lblHslL">${Math.round(curHsl[2] * 100)}</span>)`,
                infoTitle: 'HSL Luminance',
                infoText: 'Mengatur kecerahan spesifik pada rentang warna HSL yang dipilih.'
              })}
              <input id="fxHslL" type="range" min="-1" max="1" step="0.05" class="form-range" value="${curHsl[2]}" />
            </div>
          </div>
        </div>
        <div class="row g-2">
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Brightness (<span id="lblFxBright">${Number(fx.brightness || 0).toFixed(2)}</span>)`,
              infoTitle: 'Brightness',
              infoText: 'Menambah atau mengurangi tingkat kecerahan keseluruhan gambar.'
            })}
            <input id="fxBright" type="range" min="-0.8" max="0.8" step="0.02" class="form-range" value="${fx.brightness || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Contrast (<span id="lblFxContrast">${Number(fx.contrast ?? 1).toFixed(2)}</span>)`,
              infoTitle: 'Contrast',
              infoText: 'Mengatur perbedaan antara area terang dan area gelap gambar.'
            })}
            <input id="fxContrast" type="range" min="0.2" max="2.2" step="0.02" class="form-range" value="${fx.contrast ?? 1}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Saturation (<span id="lblFxSat">${Number(fx.saturation ?? 1).toFixed(2)}</span>)`,
              infoTitle: 'Saturation',
              infoText: 'Mengatur kepekatan warna keseluruhan (0 = hitam putih, >1 = lebih hidup).'
            })}
            <input id="fxSat" type="range" min="0" max="2.2" step="0.02" class="form-range" value="${fx.saturation ?? 1}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Exposure (<span id="lblFxExp">${Number(fx.exposure || 0).toFixed(2)}</span>)`,
              infoTitle: 'Exposure',
              infoText: 'Mengatur intensitas cahaya tangkapan gambar seperti bukaan kamera.'
            })}
            <input id="fxExp" type="range" min="-1.0" max="1.0" step="0.02" class="form-range" value="${fx.exposure || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Highlights (<span id="lblFxHigh">${Number(fx.highlights || 0).toFixed(2)}</span>)`,
              infoTitle: 'Highlights',
              infoText: 'Menyeimbangkan detail pada bagian gambar yang paling terang.'
            })}
            <input id="fxHigh" type="range" min="-0.6" max="0.6" step="0.02" class="form-range" value="${fx.highlights || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Shadows (<span id="lblFxShad">${Number(fx.shadows || 0).toFixed(2)}</span>)`,
              infoTitle: 'Shadows',
              infoText: 'Mencerahkan atau menggelapkan detail di area bayangan gelap.'
            })}
            <input id="fxShad" type="range" min="-0.6" max="0.6" step="0.02" class="form-range" value="${fx.shadows || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Temp (<span id="lblFxTemp">${Number(fx.temperature || 0).toFixed(2)}</span>)`,
              infoTitle: 'Temperature',
              infoText: 'Mengubah nuansa suhu warna ke arah biru sejuk atau oranye hangat.'
            })}
            <input id="fxTemp" type="range" min="-0.8" max="0.8" step="0.02" class="form-range" value="${fx.temperature || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Tint (<span id="lblFxTint">${Number(fx.tint || 0).toFixed(2)}</span>)`,
              infoTitle: 'Tint',
              infoText: 'Menggeser keseimbangan rona warna antara hijau dan magenta.'
            })}
            <input id="fxTint" type="range" min="-0.8" max="0.8" step="0.02" class="form-range" value="${fx.tint || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Fade (<span id="lblFxFade">${Math.round((fx.fade || 0) * 100)}%</span>)`,
              infoTitle: 'Fade',
              infoText: 'Mengangkat titik hitam untuk tampilan film retro pudar/matte.'
            })}
            <input id="fxFade" type="range" min="0" max="0.8" step="0.02" class="form-range" value="${fx.fade || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Sharpen (<span id="lblFxSharp">${Number(fx.sharpen || 0).toFixed(2)}</span>)`,
              infoTitle: 'Sharpen',
              infoText: 'Mempertajam detail tepi objek agar tampak lebih jernih dan tegas.'
            })}
            <input id="fxSharp" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.sharpen || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `<span class="text-info"><i class="bi bi-stars me-1"></i>AI Super Res (<span id="lblFxSuperRes">${Math.round((fx.superResolution || 0) * 100)}%</span>)</span>`,
              infoTitle: 'AI Super Res',
              infoText: 'Meningkatkan kejelasan detail halus dan kontras lokal video beresolusi rendah.'
            })}
            <input id="fxSuperRes" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.superResolution || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `GPU Blur (<span id="lblFxBlur">${Number(fx.blur || 0).toFixed(1)}</span>)`,
              infoTitle: 'GPU Blur',
              infoText: 'Mengaburkan seluruh klip dengan akselerasi shader GPU.'
            })}
            <input id="fxBlur" type="range" min="0" max="10" step="0.2" class="form-range" value="${fx.blur || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Vignette (<span id="lblFxVig">${Math.round((fx.vignette || 0) * 100)}%</span>)`,
              infoTitle: 'Vignette',
              infoText: 'Menggelapkan sudut-sudut bingkai untuk memusatkan fokus ke tengah layar.'
            })}
            <input id="fxVig" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.vignette || 0}" />
          </div>
          <div class="col-12">
            ${this._sliderHeadHtml({
              labelHtml: `Film Grain (<span id="lblFxGrain">${Math.round((fx.grain || 0) * 100)}%</span>)`,
              infoTitle: 'Film Grain',
              infoText: 'Menambahkan tekstur bintik analog layaknya kamera seluloid klasik.'
            })}
            <input id="fxGrain" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.grain || 0}" />
          </div>
        </div>
        ${this.renderLayerMotionBlurCardHtml(layer)}
      `}
    `);

    body.querySelectorAll('[data-adj-sub]').forEach((btn) => {
      btn.onclick = () => {
        this.activeAdjustSubTab = btn.dataset.adjSub;
        this.renderAdjustPanel({ force: true });
      };
    });
    body.querySelector('#btnAdjApplyAll')?.addEventListener('click', () => this.app.applyFilterAndAdjustToAllClips(layer));
    body.querySelector('#btnStyleCopy')?.addEventListener('click', () => this.app.copySelectedStyle());
    body.querySelector('#btnStylePaste')?.addEventListener('click', () => this.app.pasteStyleToSelected());
    body.querySelector('#btnColorMatchNow')?.addEventListener('click', () => this.app.matchSelectedToTimelinePalette());
    body.querySelector('#chkColorMatchOn')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => toggleLayerColorMatch(layer, e.target.checked));
    });
    const cmRng = body.querySelector('#rngColorMatchInt');
    const lblCm = body.querySelector('#lblColorMatchInt');
    if (cmRng) {
      let startCm = layer.colorMatch?.intensity ?? 0.78;
      let capCm = false;
      const capStart = () => { if (!capCm) { startCm = layer.colorMatch?.intensity ?? 0.78; capCm = true; } };
      cmRng.addEventListener('pointerdown', capStart);
      cmRng.addEventListener('input', (e) => {
        capStart();
        const v = Number(e.target.value);
        if (lblCm) lblCm.textContent = `${Math.round(v * 100)}%`;
        setLayerColorMatchIntensity(layer, v);
        this.app.renderPreview();
      });
      cmRng.addEventListener('change', (e) => {
        const nextV = Number(e.target.value);
        setLayerColorMatchIntensity(layer, startCm);
        capCm = false;
        this.app.mutateProject(() => {
          setLayerColorMatchIntensity(layer, nextV);
        });
      });
    }
    body.querySelector('#btnOpenCutoutBrush')?.addEventListener('click', () => {
      this.app.hideOpenSheets();
      this.app.openCutoutBrushForSelected();
    });
    body.querySelector('#btnAdjReset')?.addEventListener('click', () => {
      this.app.mutateProject(() => {
        Object.assign(fx, FILTER_PRESETS[0].fx, {
          blur: 0, sharpen: 0, superResolution: 0, grain: 0, outlineWidth: 0, outlineColor: '#FFFFFF',
          lutKey: 'none', lutIntensity: 1.0, lutCubeText: '',
          hsl: Array.from({ length: 8 }, () => [0, 0, 0]),
          chromaEnabled: false, chromaColor: '#00FF00', chromaSimilarity: 0.35, chromaIntensity: 1.0, chromaSmoothness: 0.12, chromaSpill: 0.5,
          removeBgMode: 'none', autoBgModel: 'auto', autoBgSensitivity: 0.48, autoBgFeather: 0.35, autoBgInvert: false
        });
        layer.blendMode = 'normal';
      });
    });
    body.querySelector('#fxBlendMode')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { layer.blendMode = e.target.value; });
    });
    body.querySelector('#fxReverseChk')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { layer.reversed = e.target.checked; });
    });
    body.querySelectorAll('[data-hsl-ch]').forEach((btn) => {
      btn.onclick = () => {
        this.selectedHslIdx = Number(btn.dataset.hslCh) || 0;
        this.renderAdjustPanel({ force: true });
      };
    });
    const hslVec = fx.hsl[this.selectedHslIdx];
    this.bindLiveRange(body.querySelector('#fxHslH'), body.querySelector('#lblHslH'), hslVec, 0, (v) => String(Math.round(v * 100)));
    this.bindLiveRange(body.querySelector('#fxHslS'), body.querySelector('#lblHslS'), hslVec, 1, (v) => String(Math.round(v * 100)));
    this.bindLiveRange(body.querySelector('#fxHslL'), body.querySelector('#lblHslL'), hslVec, 2, (v) => String(Math.round(v * 100)));

    this.bindLiveRange(body.querySelector('#fxBright'), body.querySelector('#lblFxBright'), fx, 'brightness', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxContrast'), body.querySelector('#lblFxContrast'), fx, 'contrast', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxSat'), body.querySelector('#lblFxSat'), fx, 'saturation', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxExp'), body.querySelector('#lblFxExp'), fx, 'exposure', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxHigh'), body.querySelector('#lblFxHigh'), fx, 'highlights', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxShad'), body.querySelector('#lblFxShad'), fx, 'shadows', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxTemp'), body.querySelector('#lblFxTemp'), fx, 'temperature', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxTint'), body.querySelector('#lblFxTint'), fx, 'tint', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxFade'), body.querySelector('#lblFxFade'), fx, 'fade', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxSharp'), body.querySelector('#lblFxSharp'), fx, 'sharpen', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxSuperRes'), body.querySelector('#lblFxSuperRes'), fx, 'superResolution', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxBlur'), body.querySelector('#lblFxBlur'), fx, 'blur', (v) => v.toFixed(1));
    this.bindLiveRange(body.querySelector('#fxVig'), body.querySelector('#lblFxVig'), fx, 'vignette', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxGrain'), body.querySelector('#lblFxGrain'), fx, 'grain', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxOutlineW'), body.querySelector('#lblFxOutlineW'), fx, 'outlineWidth', (v) => String(Math.round(v * 100)));
    body.querySelector('#fxOutlineCol')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { fx.outlineColor = e.target.value; });
    });

    body.querySelectorAll('[data-rbg-mode]').forEach((btn) => {
      btn.onclick = async () => {
        const mode = btn.dataset.rbgMode;
        if (mode === 'auto' && this.app.taskQueue) {
          await this.app.taskQueue.enqueue('Menghapus Background Otomatis', async (report) => {
            report(25, 'Menganalisis subjek & tepi...');
            this.app.mutateProject(() => {
              fx.removeBgMode = 'auto';
              fx.autoBgModel = fx.autoBgModel || 'auto';
              fx.chromaEnabled = false;
              fx.autoBgSensitivity = fx.autoBgSensitivity ?? 0.48;
              fx.autoBgFeather = fx.autoBgFeather ?? 0.35;
              this.app.renderer?.autoBgCache?.delete(layer.id);
              window.AndroidBridge?.clearAiMaskCache?.();
            });
            report(72, 'Merender alpha matte...');
            await new Promise((r) => setTimeout(r, 16));
            this.app.renderPreview();
            if (layer.type === 'video') {
              this._triggerVideoAiPrebake(layer, fx);
            }
            report(100, 'Background dihapus');
          }, 'Menyiapkan segmentasi AI...');
        } else {
          this.app.mutateProject(() => {
            fx.removeBgMode = mode;
            fx.chromaEnabled = mode === 'chroma';
          });
        }
        this.renderAdjustPanel({ force: true });
      };
    });
    body.querySelector('#fxAutoBgModel')?.addEventListener('change', (e) => {
      const nextModel = e.target.value || 'auto';
      this.app.mutateProject(() => {
        fx.autoBgModel = nextModel;
        this.app.renderer?.autoBgCache?.delete(layer.id);
        window.AndroidBridge?.clearAiMaskCache?.();
      });
      const models = this._getNativeAiModelsStatus().onnxModels || [];
      const found = models.find((m) => m.id === nextModel);
      if (found && !found.downloaded) {
        this.app.showToast(`Model ${found.title} belum diunduh — klik Unduh di bawah untuk mengaktifkannya.`);
      }
      this.renderAdjustPanel({ force: true });
    });
    body.querySelectorAll('[data-ai-dl-model]').forEach((btn) => {
      btn.onclick = () => {
        const modelId = btn.dataset.aiDlModel;
        if (!modelId) return;
        if (typeof window.AndroidBridge?.downloadAiBgModelAsync !== 'function') {
          this.app.showToast('Unduhan model ONNX hanya tersedia pada perangkat Android.');
          return;
        }
        if (!this.app.aiModelDownloadState) this.app.aiModelDownloadState = {};
        this.app.aiModelDownloadState[modelId] = { modelId, status: 'downloading', progress: 0.02 };
        window.AndroidBridge.downloadAiBgModelAsync(modelId);
        this.renderAdjustPanel({ force: true });
      };
    });
    body.querySelectorAll('[data-ai-del-model]').forEach((btn) => {
      btn.onclick = () => {
        const modelId = btn.dataset.aiDelModel;
        if (!modelId) return;
        const ok = window.AndroidBridge?.deleteAiBgModel?.(modelId);
        if (ok) {
          if (this.app.aiModelDownloadState) delete this.app.aiModelDownloadState[modelId];
          this.app.renderer?.autoBgCache?.delete(layer.id);
          window.AndroidBridge?.clearAiMaskCache?.();
          this.app.renderPreview();
          this.app.showToast('Model AI lokal dihapus');
          this.renderAdjustPanel({ force: true });
        }
      };
    });
    body.querySelector('#btnAutoBgPrebake')?.addEventListener('click', () => {
      this._triggerVideoAiPrebake(layer, fx);
    });
    body.querySelector('#btnAutoBgRefresh')?.addEventListener('click', async () => {
      if (this.app.taskQueue) {
        await this.app.taskQueue.enqueue('Analisis Ulang Background', async (report) => {
          report(35, 'Membersihkan cache matte...');
          this.app.renderer?.autoBgCache?.delete(layer.id);
          window.AndroidBridge?.clearAiMaskCache?.();
          await new Promise((r) => setTimeout(r, 16));
          report(80, 'Merender frame...');
          this.app.renderPreview();
          if (layer.type === 'video') {
            this._triggerVideoAiPrebake(layer, fx);
          }
          report(100, 'Selesai');
        }, 'Memproses ulang...');
      } else {
        this.app.renderer?.autoBgCache?.delete(layer.id);
        window.AndroidBridge?.clearAiMaskCache?.();
        this.app.renderPreview();
      }
      this.app.showToast('Re-analyzed subject & background');
    });
    body.querySelector('#fxAutoBgInvert')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => {
        fx.autoBgInvert = e.target.checked;
        this.app.renderer?.autoBgCache?.delete(layer.id);
      });
    });
    this.bindLiveRange(body.querySelector('#fxAutoBgSens'), body.querySelector('#lblAutoBgSens'), fx, 'autoBgSensitivity', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxAutoBgFeather'), body.querySelector('#lblAutoBgFeather'), fx, 'autoBgFeather', (v) => `${Math.round(v * 100)}%`);
    if (removeBgMode === 'auto') {
      this.bindLiveRange(body.querySelector('#fxChromaSp'), body.querySelector('#lblChromaSp'), fx, 'chromaSpill', (v) => `${Math.round(v * 100)}%`);
    } else if (removeBgMode === 'chroma') {
      this.bindChromaKeyCardEvents(body, layer, fx, { onRefresh: () => this.renderAdjustPanel({ force: true }) });
    }
    this.bindLayerMotionBlurEvents(body, layer);
  }

  _getNativeAiModelsStatus() {
    try {
      const raw = window.AndroidBridge?.getAiBgModelsStatusJson?.();
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.onnxModels)) return parsed;
      }
    } catch (_e) {}
    return {
      onnxModels: [
        { id: 'rvm_mobilenetv3', title: 'RVM Video', subtitle: 'Temporal anti-flicker video manusia (~14 MB)', approxMb: 14.3, downloaded: false, downloading: false },
        { id: 'u2netp', title: 'U-2-Netp Lite', subtitle: 'Cepat untuk foto, produk & objek (~4.7 MB)', approxMb: 4.7, downloaded: false, downloading: false },
        { id: 'isnet_general', title: 'IS-Net HD', subtitle: 'Presisi tinggi rambut, bulu & objek (~176 MB)', approxMb: 176.0, downloaded: false, downloading: false }
      ],
      hasOpenCvFallback: true,
      hasMlKitSubject: true
    };
  }

  _buildAiBgModelManagerHtml(selectedModel) {
    const status = this._getNativeAiModelsStatus();
    const dlState = this.app?.aiModelDownloadState || {};
    const models = status.onnxModels || [];
    if (!models.length) return '';
    const rows = models.map((m) => {
      const st = dlState[m.id];
      const isDl = m.downloading || st?.status === 'downloading' || st?.status === 'verifying';
      const pct = Math.max(2, Math.min(99, Math.round((st?.progress || 0) * 100)));
      const isReady = Boolean(m.downloaded || st?.status === 'ready');
      const highlight = selectedModel === m.id ? 'border-success' : 'border-secondary-subtle';
      const badge = isDl
        ? `<span class="badge bg-info text-dark" style="font-size:0.60rem;">${st?.status === 'verifying' ? 'Verifikasi' : `${pct}%`}</span>`
        : isReady
          ? `<span class="badge bg-success text-dark" style="font-size:0.60rem;">Siap</span>`
          : `<span class="badge bg-secondary" style="font-size:0.60rem;">${Number(m.approxMb || 0).toFixed(1)} MB</span>`;
      const actionBtn = isDl
        ? `<button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2" disabled>...</button>`
        : isReady
          ? `<button type="button" class="btn btn-xs btn-outline-danger py-0 px-2" data-ai-del-model="${m.id}" title="Hapus file model">Hapus</button>`
          : `<button type="button" class="btn btn-xs btn-outline-success py-0 px-2" data-ai-dl-model="${m.id}">Unduh</button>`;
      return `
        <div class="p-1 rounded border ${highlight} bg-black bg-opacity-25">
          <div class="d-flex justify-content-between align-items-center gap-1">
            <div class="min-w-0">
              <div class="d-flex align-items-center gap-1">
                <span class="fw-semibold text-light" style="font-size:0.68rem;">${m.title}</span>
                ${badge}
              </div>
              <div class="text-secondary text-truncate" style="font-size:0.61rem;">${m.subtitle || ''}</div>
            </div>
            ${actionBtn}
          </div>
          <div class="progress mt-1 ${isDl ? '' : 'd-none'}" data-ai-model-progress="${m.id}" style="height:3px;">
            <div class="progress-bar bg-info" style="width:${pct}%"></div>
          </div>
        </div>`;
    }).join('');
    return `
      <div class="mb-2 d-flex flex-column gap-1">
        <div class="d-flex justify-content-between align-items-center">
          <span class="text-secondary" style="font-size:0.65rem;">Model ONNX On-Device (sekali unduh, berjalan offline)</span>
        </div>
        ${rows}
      </div>`;
  }

  _triggerVideoAiPrebake(layer, fx) {
    if (!layer || layer.type !== 'video') return;
    if (typeof window.AndroidBridge?.precomputeVideoAiMasksAsync !== 'function') return;
    const media = this.app?.project?.media?.find((m) => m.id === layer.mediaId);
    if (!media) return;
    const fps = this.app?.project?.fps || 30;
    const trimStartMs = Math.max(0, Math.round(((layer.trimStartFrames || 0) / fps) * 1000));
    const durFrames = Math.max(1, (layer.endFrame || 30) - (layer.startFrame || 0));
    const trimEndMs = trimStartMs + Math.round((durFrames / fps) * 1000);
    const reqId = `prebake_${layer.id}_${Date.now()}`;
    this.app.aiMaskPrebakeActive = true;
    this.app.aiMaskPrebakeReqId = reqId;
    this.app.aiMaskPrebakePct = 0.02;
    this.app.aiMaskPrebakeLabel = 'Memproses matte video...';
    const wrap = document.getElementById('aiPrebakeStatusWrap');
    if (wrap) wrap.classList.remove('d-none');
    window.AndroidBridge.precomputeVideoAiMasksAsync(reqId, JSON.stringify({
      mediaId: media.id,
      fileName: media.fileName || '',
      proxyFileName: media.proxyReady ? (media.proxyFileName || '') : '',
      trimStartMs,
      trimEndMs,
      modelId: fx?.autoBgModel || 'auto'
    }));
  }

  renderMaskPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetMask')) return;
    const body = document.getElementById('maskBody');
    if (!body) return;
    const layer = this.app.getSelectedLayer();
    if (!layer) {
      body.innerHTML = `<div class="text-center text-secondary py-4 small">Select a visual layer on the timeline to edit Mask, Crop &amp; PIP.</div>`;
      return;
    }
    this.setBodyHtmlPreservingScroll(body, this.buildMaskTransTabHtml(layer));
    this.bindMaskTransTabEvents(body, layer);
  }

  renderTrackerPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetTracker')) return;
    const body = document.getElementById('trackerBody');
    if (!body) return;
    this.setBodyHtmlPreservingScroll(body, this.buildTrackerTabHtml());
    this.bindTrackerTabEvents(body);
  }

  renderRatioPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetRatio')) return;
    const body = document.getElementById('ratioBody');
    if (!body) return;
    const p = this.app.project;
    const curKey = `${p.width}x${p.height}`;
    const ratios = [
      { key: '1080x1920', label: '9:16', sub: 'TikTok / Reels', w: 14, h: 24 },
      { key: '1920x1080', label: '16:9', sub: 'YouTube', w: 24, h: 14 },
      { key: '1080x1080', label: '1:1', sub: 'Square', w: 18, h: 18 },
      { key: '1080x1350', label: '4:5', sub: 'IG Portrait', w: 16, h: 20 },
      { key: '1080x1440', label: '3:4', sub: 'Classic', w: 15, h: 20 },
      { key: '1440x1080', label: '4:3', sub: 'Vintage', w: 20, h: 15 },
      { key: '1920x816', label: '2.35:1', sub: 'Cinema', w: 26, h: 11 }
    ];
    const bgMode = p.backgroundMode || 'color';
    const bgSwatches = ['#05070B', '#000000', '#FFFFFF', '#162038', '#1F132A', '#132A23'];
    const gradients = [
      ['#0F172A', '#1E1B4B'],
      ['#1A0B2E', '#FF4081'],
      ['#0F1D06', '#A3FF12'],
      ['#1C110A', '#FF7043'],
      ['#082018', '#00C853'],
      ['#212121', '#607D8B']
    ];
    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex gap-2 overflow-x-auto pb-2 mb-2" data-scroll-key="ratio_strip">
        ${ratios.map((r) => `
          <button type="button" class="btn btn-sm ${curKey === r.key ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'} flex-shrink-0 d-flex flex-column align-items-center justify-content-center" style="min-width:74px;min-height:66px;" data-ratio="${r.key}">
            <span class="d-inline-block border ${curKey === r.key ? 'border-dark' : 'border-info'} rounded-1 mb-1" style="width:${r.w}px;height:${r.h}px;"></span>
            <span class="small lh-1">${r.label}</span>
            <span style="font-size:0.58rem;opacity:0.75;">${r.sub}</span>
          </button>
        `).join('')}
      </div>
      <div class="pt-2 border-top border-secondary-subtle">
        <div class="d-flex align-items-center justify-content-between mb-2">
          <span class="small text-secondary fw-semibold">Canvas Background</span>
          <div class="btn-group btn-group-sm mf-hscroll-tabs" data-scroll-key="ratio_bg_tabs">
            <button type="button" class="btn ${bgMode === 'color' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-bg-mode="color">Color</button>
            <button type="button" class="btn ${bgMode === 'gradient' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-bg-mode="gradient">Gradient</button>
            <button type="button" class="btn ${bgMode === 'blur' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-bg-mode="blur">Blur BG</button>
          </div>
        </div>

        ${bgMode === 'color' ? `
          <div class="d-flex align-items-center gap-1 flex-wrap">
            ${bgSwatches.map((hex) => `
              <button type="button" class="btn p-0 rounded-circle border border-secondary" style="width:26px;height:26px;background:${hex};" data-bg="${hex}" aria-label="Background ${hex}"></button>
            `).join('')}
            <input id="ratioBgPicker" type="color" class="form-control form-control-color form-control-sm ms-1" style="width:42px;height:26px;" value="${p.backgroundColor || '#05070B'}" />
          </div>
        ` : bgMode === 'gradient' ? `
          <div class="d-flex align-items-center gap-2 overflow-x-auto" data-scroll-key="ratio_grad_strip">
            ${gradients.map(([c1, c2]) => `
              <button type="button" class="btn p-0 rounded border border-secondary flex-shrink-0" style="width:44px;height:28px;background:linear-gradient(135deg,${c1},${c2});" data-bg-grad="${c1},${c2}" aria-label="Gradient"></button>
            `).join('')}
          </div>
        ` : `
          <div>
            ${this._sliderHeadHtml({
              labelHtml: `Background Blur Level (${p.backgroundBlurLevel || 2})`,
              infoTitle: 'Background Blur Level',
              infoText: 'Mengatur tingkat kehalusan blur pada latar belakang saat rasio video berbeda dari kanvas.'
            })}
            <input id="ratioBlurLevel" type="range" min="1" max="5" step="1" class="form-range" value="${p.backgroundBlurLevel || 2}" />
          </div>
        `}
      </div>
      <div class="pt-2 mt-2 border-top border-secondary-subtle d-flex align-items-center justify-content-between gap-2">
        <span class="small text-secondary fw-semibold"><i class="bi bi-crop text-info me-1"></i>Auto Reframe</span>
        <div class="d-flex gap-1">
          <button id="btnRatioReframeSmart" type="button" class="btn btn-xs btn-outline-info py-1 px-2">Smart Fit</button>
          <button id="btnRatioReframeDynamic" type="button" class="btn btn-xs mf-btn-accent py-1 px-2">Dynamic Track</button>
        </div>
      </div>
    `);
    body.querySelector('#btnRatioReframeSmart')?.addEventListener('click', () => this.app.autoReframeAllClips('smart'));
    body.querySelector('#btnRatioReframeDynamic')?.addEventListener('click', () => this.app.autoReframeAllClips('dynamic'));
    body.querySelectorAll('[data-ratio]').forEach((btn) => {
      btn.onclick = () => {
        const [w, h] = btn.dataset.ratio.split('x').map(Number);
        this.app.mutateProject(() => {
          p.width = w;
          p.height = h;
          if (!p.settings) p.settings = {};
          p.settings.ratioLockedByUser = true;
        });
        this.renderRatioPanel();
      };
    });
    body.querySelectorAll('[data-bg-mode]').forEach((btn) => {
      btn.onclick = () => {
        this.app.mutateProject(() => { p.backgroundMode = btn.dataset.bgMode; });
        this.renderRatioPanel();
      };
    });
    body.querySelectorAll('[data-bg]').forEach((btn) => {
      btn.onclick = () => {
        this.app.mutateProject(() => { p.backgroundColor = btn.dataset.bg; p.backgroundMode = 'color'; });
        this.renderRatioPanel();
      };
    });
    body.querySelector('#ratioBgPicker')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { p.backgroundColor = e.target.value; p.backgroundMode = 'color'; });
    });
    body.querySelectorAll('[data-bg-grad]').forEach((btn) => {
      btn.onclick = () => {
        const cols = btn.dataset.bgGrad.split(',');
        this.app.mutateProject(() => { p.backgroundGradient = cols; p.backgroundMode = 'gradient'; });
      };
    });
    body.querySelector('#ratioBlurLevel')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { p.backgroundBlurLevel = Number(e.target.value) || 2; p.backgroundMode = 'blur'; });
    });
  }

  buildFxTabHtml(layer) {
    if (layer && (layer.type === 'audio' || layer.type === 'group')) {
      return `<div class="text-center text-secondary py-4 small">Video Effects, Filters, Adjust, and Chroma Key apply to Video, Image, Text, and Shape layers.</div>`;
    }
    const isVirtual = !layer;
    const target = layer || {
      type: 'virtual',
      filterId: 'normal',
      filterIntensity: 1,
      fx: {},
      vfx: { type: 'none', intensity: 0.75, speed: 1 },
      vfxStack: []
    };
    const fx = isVirtual ? target.fx : this.ensureLayerFx(target);
    const vfx = isVirtual ? target.vfx : this.ensureLayerVfx(target);
    const blend = target.blendMode || 'normal';
    const thumbSrc = this.getPreviewThumbSrc();
    const effectCats = [
      { id: 'all', label: 'All' },
      { id: 'favorites', label: 'Favorit' },
      { id: 'trending', label: 'Trending' },
      { id: 'retro', label: 'Retro' },
      { id: 'lens', label: 'Lens/Optic' }
    ];
    const filterCats = [
      { id: 'all', label: 'All' },
      { id: 'favorites', label: 'Favorit' },
      { id: 'cinema', label: 'Cinema' },
      { id: 'warm', label: 'Warm/Vibe' },
      { id: 'bw', label: 'Film/B&W' },
      { id: 'neon', label: 'Neon/Ice' }
    ];
    const visibleVfx = this.activeEffectCat === 'all'
      ? VIDEO_EFFECT_PRESETS
      : this.activeEffectCat === 'favorites'
        ? VIDEO_EFFECT_PRESETS.filter((e) => this._isFavoriteItem('effect', e.id))
        : VIDEO_EFFECT_PRESETS.filter((e) => e.id === 'none' || e.cat === this.activeEffectCat);
    const visibleFilters = this.activeFilterCat === 'all'
      ? FILTER_PRESETS
      : this.activeFilterCat === 'favorites'
        ? FILTER_PRESETS.filter((f) => this._isFavoriteItem('filter', f.id))
        : FILTER_PRESETS.filter((f) => f.id === 'normal' || f.cat === this.activeFilterCat);
    const isAdjustment = !isVirtual && target.type === 'adjustment';
    let activeSub = this.activeFxSubTab || 'effects';
    if (isVirtual && activeSub !== 'effects' && activeSub !== 'filters') activeSub = 'effects';
    if (isAdjustment && activeSub === 'chroma') activeSub = 'adjust';
    const curHsl = fx.hsl?.[this.selectedHslIdx] || [0, 0, 0];
    const activeCh = HSL_CHANNELS[this.selectedHslIdx] || HSL_CHANNELS[0];

    return `
      ${isAdjustment ? `
        <div class="alert alert-warning bg-dark border-warning-subtle py-1 px-2 mb-2 small d-flex align-items-center gap-2">
          <i class="bi bi-sliders2-vertical text-warning"></i>
          <span><strong>Timeline ${target.adjustmentKind === 'filter' ? 'Filter' : target.adjustmentKind === 'effect' ? 'Effect' : 'Adjustment'}</strong> — Geser atau tahan pojok kiri/kanan atas di timeline untuk atur waktu muncul &amp; hilang.</span>
        </div>
      ` : isVirtual ? `
        <div class="alert alert-info bg-dark border-info-subtle py-1 px-2 mb-2 small d-flex align-items-center gap-2">
          <i class="bi bi-layers-half text-info"></i>
          <span>Tap <strong>Effects</strong> atau <strong>Filters</strong> untuk menambahkannya sebagai item di Timeline agar bisa diatur kemunculannya.</span>
        </div>
      ` : ''}
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 gap-1">
        <div class="btn-group btn-group-sm mf-hscroll-tabs flex-grow-1" data-scroll-key="style_fx_subtabs">
          <button type="button" class="btn ${activeSub === 'effects' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-fx-sub="effects">Effects</button>
          <button type="button" class="btn ${activeSub === 'filters' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-fx-sub="filters">Filters</button>
          ${!isVirtual ? `<button type="button" class="btn ${activeSub === 'adjust' ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-fx-sub="adjust">Adjust/HSL</button>` : ''}
          ${!isVirtual && !isAdjustment ? `<button type="button" class="btn ${activeSub === 'chroma' ? 'btn-success text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-fx-sub="chroma">Cutout</button>` : ''}
        </div>
        ${!isVirtual ? `<button id="btnFxReset" class="btn btn-xs btn-outline-secondary py-1 px-2 flex-shrink-0">Reset</button>` : ''}
      </div>

      ${activeSub === 'effects' ? (() => {
        const vfxStack = Array.isArray(target.vfxStack) && target.vfxStack.length > 0
          ? target.vfxStack
          : TimelineEngine.getActiveVfxList(target);
        const activeEntry = vfxStack.find((item) => item.id === this.selectedVfxId) || vfxStack[0] || vfx;
        if (activeEntry?.id && vfxStack.some((x) => x.id === activeEntry.id)) {
          this.selectedVfxId = activeEntry.id;
        }
        return `
        <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
          <span class="small text-secondary">${isAdjustment && target.adjustmentKind === 'effect' ? `Item Efek aktif (${vfxStack.filter((x) => x.enabled !== false && x.type !== 'none').length}) · Tap <strong class="text-info">+</strong> utk lapis` : 'Tap efek = buat item Timeline baru di playhead'}</span>
          <div class="d-flex gap-1 flex-shrink-0">
            <button id="btnAddNewEffectItem" type="button" class="btn btn-xs btn-outline-info py-0 px-2"><i class="bi bi-plus-circle me-1"></i>+ Item Baru</button>
            ${!isVirtual && !isAdjustment ? `<button id="btnAddAdjLayerQuick" type="button" class="btn btn-xs btn-outline-warning py-0 px-2"><i class="bi bi-sliders2-vertical me-1"></i>+ Adj</button>` : ''}
          </div>
        </div>
        ${vfxStack.length > 0 ? `
          <div class="d-flex flex-column gap-1 mb-2">
            ${vfxStack.map((item, idx) => {
              const meta = VIDEO_EFFECT_PRESETS.find((e) => e.id === item.type);
              const isSel = activeEntry && activeEntry.id === item.id;
              return `
                <div class="mf-vfx-stack-item d-flex align-items-center justify-content-between gap-2 ${isSel ? 'border-info' : ''}" data-vfx-select="${item.id}" style="cursor:pointer;">
                  <div class="d-flex align-items-center gap-2 min-w-0">
                    <span class="badge ${item.enabled === false ? 'bg-secondary' : 'bg-info text-dark'}" style="font-size:0.6rem;">#${idx + 1}</span>
                    <span class="small fw-semibold text-truncate ${item.enabled === false ? 'text-secondary text-decoration-line-through' : 'text-light'}">${this.esc(meta?.label || item.type)}</span>
                    <span class="text-secondary" style="font-size:0.64rem;">${Math.round((item.intensity ?? 0.65) * 100)}%</span>
                  </div>
                  <div class="d-flex align-items-center gap-1 flex-shrink-0">
                    <button type="button" class="btn btn-xs ${item.enabled === false ? 'btn-outline-secondary' : 'btn-outline-info'} py-0 px-1" data-vfx-toggle="${item.id}" title="Toggle Effect">
                      <i class="bi ${item.enabled === false ? 'bi-eye-slash' : 'bi-eye'}"></i>
                    </button>
                    <button type="button" class="btn btn-xs btn-outline-danger py-0 px-1" data-vfx-del="${item.id}" title="Remove Effect">
                      <i class="bi bi-x-lg"></i>
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
        <div class="mf-cat-scroll mb-1" data-scroll-key="style_ef_cats">
          ${effectCats.map((c) => `
            <button type="button" class="btn btn-xs ${this.activeEffectCat === c.id ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'} py-0 px-2 text-nowrap" data-ef-cat="${c.id}">${c.label}</button>
          `).join('')}
        </div>
        <div class="mf-tile-grid mb-2">
          ${visibleVfx.length === 0
            ? `<div class="text-secondary small py-3" style="grid-column:1 / -1;text-align:center;">Belum ada efek favorit.</div>`
            : visibleVfx.map((ef) => this._renderEffectTileHtml(ef, thumbSrc, activeEntry?.type || 'none')).join('')}
        </div>
        ${!isVirtual ? (() => {
          const curF = Math.round(this.app.currentFrame);
          const hasIntTrack = (target.keyframes?.intensity?.length || 0) > 0;
          const hasIntKfAtF = Boolean(KeyframeEngine.getKeyframeAtFrame(target, 'intensity', curF));
          const effInt = hasIntTrack
            ? KeyframeEngine.getValueAtFrame(target, 'intensity', curF, activeEntry?.intensity ?? 0.75)
            : (activeEntry?.intensity ?? 0.75);
          return `
        <div class="row g-2 align-items-end">
          <div class="col-4">
            ${this._sliderHeadHtml({
              labelHtml: `Intensity (<span id="lblVfxInt">${Math.round(effInt * 100)}%</span>)`,
              infoTitle: 'Effect Intensity',
              infoText: 'Mengatur kekuatan efek visual (VFX) yang aktif pada klip atau adjustment.',
              rightExtraHtml: isAdjustment ? `<button id="btnToggleVfxIntKf" type="button" class="btn btn-xs ${hasIntKfAtF ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" title="Keyframe Intensitas Efek @ F${curF}"><i class="bi ${hasIntKfAtF ? 'bi-diamond-fill' : 'bi-diamond'}"></i></button>` : ''
            })}
            <input id="vfxIntensity" type="range" min="0.05" max="1.2" step="0.05" class="form-range" value="${effInt}" />
          </div>
          <div class="col-4">
            ${this._sliderHeadHtml({
              labelHtml: `Speed (<span id="lblVfxSpd">${(activeEntry?.speed ?? 1).toFixed(1)}x</span>)`,
              infoTitle: 'Effect Speed',
              infoText: 'Mengatur kecepatan animasi efek visual seperti getaran, kilau, atau glitch.'
            })}
            <input id="vfxSpeed" type="range" min="0.2" max="3" step="0.1" class="form-range" value="${activeEntry?.speed ?? 1}" />
          </div>
          <div class="col-4">
            <button id="btnFxApplyAll" type="button" class="btn btn-xs btn-outline-info w-100 py-1">Apply to All</button>
          </div>
        </div>
        `;
        })() : ''}
      `;
      })() : activeSub === 'filters' ? `
        <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
          <span class="small text-secondary">${isAdjustment && target.adjustmentKind === 'filter' ? 'Filter Timeline terpilih' : 'Tap filter = buat item Filter di Timeline'}</span>
          <button id="btnAddNewFilterItem" type="button" class="btn btn-xs btn-outline-info py-0 px-2 flex-shrink-0"><i class="bi bi-plus-circle me-1"></i>+ Item Baru</button>
        </div>
        <div class="mf-cat-scroll mb-1" data-scroll-key="style_flt_cats">
          ${filterCats.map((c) => `
            <button type="button" class="btn btn-xs ${this.activeFilterCat === c.id ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'} py-0 px-2 text-nowrap" data-flt-cat="${c.id}">${c.label}</button>
          `).join('')}
        </div>
        <div class="mf-tile-grid mb-2">
          ${visibleFilters.length === 0
            ? `<div class="text-secondary small py-3" style="grid-column:1 / -1;text-align:center;">Belum ada filter favorit.</div>`
            : visibleFilters.map((fp) => this._renderFilterTileHtml(fp, target.filterId || 'normal')).join('')}
        </div>
        ${!isVirtual ? (() => {
          const curF = Math.round(this.app.currentFrame);
          const hasIntTrack = (target.keyframes?.intensity?.length || 0) > 0;
          const hasIntKfAtF = Boolean(KeyframeEngine.getKeyframeAtFrame(target, 'intensity', curF));
          const effFilterInt = hasIntTrack
            ? KeyframeEngine.getValueAtFrame(target, 'intensity', curF, target.filterIntensity ?? 1)
            : (target.filterIntensity ?? 1);
          return `
        <div class="row g-2 align-items-end">
          <div class="col-8">
            ${this._sliderHeadHtml({
              labelHtml: `Filter Intensity (<span id="lblFilterInt">${Math.round(effFilterInt * 100)}%</span>)`,
              infoTitle: 'Filter Intensity',
              infoText: 'Mengatur seberapa kuat preset filter warna mempengaruhi tampilan gambar/video.',
              rightExtraHtml: isAdjustment ? `<button id="btnToggleFilterIntKf" type="button" class="btn btn-xs ${hasIntKfAtF ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" title="Keyframe Intensitas Filter @ F${curF}"><i class="bi ${hasIntKfAtF ? 'bi-diamond-fill' : 'bi-diamond'}"></i></button>` : ''
            })}
            <input id="fxFilterInt" type="range" min="0" max="1" step="0.05" class="form-range" value="${effFilterInt}" />
          </div>
          <div class="col-4">
            <button id="btnFilterApplyAll" type="button" class="btn btn-xs btn-outline-info w-100 py-1">Apply to All</button>
          </div>
        </div>
        `;
        })() : ''}
        ${this.renderLutControlsHtml(target, isVirtual)}
      ` : activeSub === 'chroma' ? `
        ${this.buildChromaKeyCardHtml(layer, fx, { showEnableToggle: true })}
        <div class="p-2 rounded bg-dark border border-secondary-subtle">
          <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
            <div>
              <div class="small fw-semibold text-info"><i class="bi bi-scissors me-1"></i>Custom Cutout &amp; Alpha Stroke</div>
              <div class="text-secondary" style="font-size:0.65rem;">Erase BG manually with brush &amp; add glowing outline</div>
            </div>
            <button id="btnOpenCutoutBrush" type="button" class="btn btn-xs btn-outline-warning py-1 px-2" ${layer.type === 'video' || layer.type === 'image' ? '' : 'disabled'}>
              <i class="bi bi-eraser-fill me-1"></i>Brush Cutout
            </button>
          </div>
          <div class="row g-2 align-items-center">
            <div class="col-8">
              ${this._sliderHeadHtml({
                labelHtml: `Subject Outline (<span id="lblFxOutlineW">${Math.round((fx.outlineWidth || 0) * 100)}</span>)`,
                infoTitle: 'Subject Outline',
                infoText: 'Menambahkan garis tepi berwarna mengelilingi subjek yang sudah dipotong.'
              })}
              <input id="fxOutlineW" type="range" min="0" max="1" step="0.05" class="form-range" value="${fx.outlineWidth || 0}" />
            </div>
            <div class="col-4">
              <label class="form-label small text-secondary mb-0">Stroke Color</label>
              <input id="fxOutlineCol" type="color" class="form-control form-control-color form-control-sm w-100" value="${fx.outlineColor || '#FFFFFF'}" />
            </div>
          </div>
        </div>
      ` : `
        <div class="d-flex justify-content-between align-items-center gap-1 mb-2">
          <div class="d-flex gap-1">
            <button id="btnStyleCopy" type="button" class="btn btn-xs btn-outline-info py-1 px-2"><i class="bi bi-copy me-1"></i>Copy Style</button>
            <button id="btnStylePaste" type="button" class="btn btn-xs btn-outline-warning py-1 px-2" ${this.app.copiedClipStyle ? '' : 'disabled'}><i class="bi bi-clipboard-check me-1"></i>Paste Style</button>
          </div>
          <button id="btnAdjApplyAll" type="button" class="btn btn-xs btn-outline-light py-1 px-2">Apply to All</button>
        </div>

        ${(layer.type === 'video' || layer.type === 'image') ? (() => {
          const cm = layer.colorMatch;
          const cmEnabled = Boolean(cm?.enabled);
          const cmPct = Math.round((cm?.intensity ?? 0.78) * 100);
          const tlSwatches = cm?.targetPalette?.swatches || [];
          const srcSwatches = cm?.sourcePalette?.swatches || [];
          return `
            <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
              <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
                <div class="d-flex align-items-center gap-1">
                  <i class="bi bi-palette2 text-info"></i>
                  <span class="small fw-semibold">Auto Color Match</span>
                  <span class="badge ${cmEnabled ? 'bg-info text-dark' : 'bg-secondary'} px-1" style="font-size:0.58rem;">${cmEnabled ? 'Matched' : 'Off'}</span>
                </div>
                <div class="d-flex align-items-center gap-2">
                  <button id="btnColorMatchNow" type="button" class="btn btn-xs btn-outline-info py-0 px-2">Match Timeline</button>
                  ${cm ? `
                    <div class="form-check form-switch m-0">
                      <input class="form-check-input" type="checkbox" id="chkColorMatchOn" ${cmEnabled ? 'checked' : ''} aria-label="Toggle Auto Color Match" />
                    </div>
                  ` : ''}
                </div>
              </div>
              ${cm ? `
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                  <div class="d-flex align-items-center gap-1">
                    <span class="text-secondary" style="font-size:0.64rem;">Timeline Avg</span>
                    <div class="mf-color-swatch-row">
                      ${tlSwatches.slice(0, 4).map((s) => `<span class="mf-color-swatch-dot" style="background:${s.hex};" title="${s.hex}"></span>`).join('')}
                    </div>
                  </div>
                  <i class="bi bi-arrow-left text-info small"></i>
                  <div class="d-flex align-items-center gap-1">
                    <span class="text-secondary" style="font-size:0.64rem;">Clip Raw</span>
                    <div class="mf-color-swatch-row">
                      ${srcSwatches.slice(0, 4).map((s) => `<span class="mf-color-swatch-dot" style="background:${s.hex};" title="${s.hex}"></span>`).join('')}
                    </div>
                  </div>
                </div>
                <div>
                  ${this._sliderHeadHtml({
                    labelHtml: `Match Strength (<span id="lblColorMatchInt">${cmPct}%</span>)`,
                    infoTitle: 'Match Strength',
                    infoText: 'Mengatur seberapa kuat warna klip disesuaikan agar senada dengan klip lain.'
                  })}
                  <input id="rngColorMatchInt" type="range" min="0" max="1" step="0.02" class="form-range" value="${cm.intensity ?? 0.78}" />
                </div>
              ` : `
                <div class="text-secondary" style="font-size:0.66rem;">Matches this clip's brightness, contrast &amp; white balance to the average palette of existing timeline clips.</div>
              `}
            </div>
          `;
        })() : ''}

        <div class="row g-2 mb-2 align-items-center">
          <div class="col-7">
            <label class="form-label small text-secondary mb-0">Blend Mode</label>
            <select id="fxBlendMode" class="form-select form-select-sm">
              <option value="normal" ${blend === 'normal' ? 'selected' : ''}>Normal</option>
              <option value="add" ${blend === 'add' ? 'selected' : ''}>Add (Glow / Linear Dodge)</option>
              <option value="screen" ${blend === 'screen' ? 'selected' : ''}>Screen</option>
              <option value="multiply" ${blend === 'multiply' ? 'selected' : ''}>Multiply</option>
            </select>
          </div>
          <div class="col-5 pt-3">
            ${layer.type === 'video' ? `
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="fxReverseChk" ${layer.reversed ? 'checked' : ''} />
                <label class="form-check-label small" for="fxReverseChk">Reverse Clip</label>
              </div>
            ` : `<span class="small text-secondary">WebGL Color Engine</span>`}
          </div>
        </div>

        <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
          <div class="small fw-semibold text-info mb-1"><i class="bi bi-palette me-1"></i>HSL Selective Color (${activeCh.label})</div>
          <div class="mf-cat-scroll mb-2" data-scroll-key="style_hsl_channels">
            ${HSL_CHANNELS.map((ch) => `
              <button type="button" class="mf-hsl-pill ${this.selectedHslIdx === ch.idx ? 'active' : ''}" data-hsl-ch="${ch.idx}" title="${ch.label}">
                <span class="mf-hsl-dot" style="background:${ch.color};"></span>
              </button>
            `).join('')}
          </div>
          <div class="row g-2">
            <div class="col-4">
              ${this._sliderHeadHtml({
                labelHtml: `Hue (<span id="lblHslH">${Math.round(curHsl[0] * 100)}</span>)`,
                infoTitle: 'HSL Hue',
                infoText: 'Menggeser rona warna pada rentang warna HSL yang dipilih.'
              })}
              <input id="fxHslH" type="range" min="-1" max="1" step="0.05" class="form-range" value="${curHsl[0]}" />
            </div>
            <div class="col-4">
              ${this._sliderHeadHtml({
                labelHtml: `Sat (<span id="lblHslS">${Math.round(curHsl[1] * 100)}</span>)`,
                infoTitle: 'HSL Saturation',
                infoText: 'Mengatur kepekatan warna pada rentang warna HSL yang dipilih.'
              })}
              <input id="fxHslS" type="range" min="-1" max="1" step="0.05" class="form-range" value="${curHsl[1]}" />
            </div>
            <div class="col-4">
              ${this._sliderHeadHtml({
                labelHtml: `Lum (<span id="lblHslL">${Math.round(curHsl[2] * 100)}</span>)`,
                infoTitle: 'HSL Luminance',
                infoText: 'Mengatur kecerahan spesifik pada rentang warna HSL yang dipilih.'
              })}
              <input id="fxHslL" type="range" min="-1" max="1" step="0.05" class="form-range" value="${curHsl[2]}" />
            </div>
          </div>
        </div>

        <div class="row g-2">
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Brightness (<span id="lblFxBright">${Number(fx.brightness || 0).toFixed(2)}</span>)`,
              infoTitle: 'Brightness',
              infoText: 'Menambah atau mengurangi tingkat kecerahan keseluruhan gambar.'
            })}
            <input id="fxBright" type="range" min="-0.8" max="0.8" step="0.02" class="form-range" value="${fx.brightness || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Contrast (<span id="lblFxContrast">${Number(fx.contrast ?? 1).toFixed(2)}</span>)`,
              infoTitle: 'Contrast',
              infoText: 'Mengatur perbedaan antara area terang dan area gelap gambar.'
            })}
            <input id="fxContrast" type="range" min="0.2" max="2.2" step="0.02" class="form-range" value="${fx.contrast ?? 1}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Saturation (<span id="lblFxSat">${Number(fx.saturation ?? 1).toFixed(2)}</span>)`,
              infoTitle: 'Saturation',
              infoText: 'Mengatur kepekatan warna keseluruhan (0 = hitam putih, >1 = lebih hidup).'
            })}
            <input id="fxSat" type="range" min="0" max="2.2" step="0.02" class="form-range" value="${fx.saturation ?? 1}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Exposure (<span id="lblFxExp">${Number(fx.exposure || 0).toFixed(2)}</span>)`,
              infoTitle: 'Exposure',
              infoText: 'Mengatur intensitas cahaya tangkapan gambar seperti bukaan kamera.'
            })}
            <input id="fxExp" type="range" min="-1.0" max="1.0" step="0.02" class="form-range" value="${fx.exposure || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Highlights (<span id="lblFxHigh">${Number(fx.highlights || 0).toFixed(2)}</span>)`,
              infoTitle: 'Highlights',
              infoText: 'Menyeimbangkan detail pada bagian gambar yang paling terang.'
            })}
            <input id="fxHigh" type="range" min="-0.6" max="0.6" step="0.02" class="form-range" value="${fx.highlights || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Shadows (<span id="lblFxShad">${Number(fx.shadows || 0).toFixed(2)}</span>)`,
              infoTitle: 'Shadows',
              infoText: 'Mencerahkan atau menggelapkan detail di area bayangan gelap.'
            })}
            <input id="fxShad" type="range" min="-0.6" max="0.6" step="0.02" class="form-range" value="${fx.shadows || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Temp (<span id="lblFxTemp">${Number(fx.temperature || 0).toFixed(2)}</span>)`,
              infoTitle: 'Temperature',
              infoText: 'Mengubah nuansa suhu warna ke arah biru sejuk atau oranye hangat.'
            })}
            <input id="fxTemp" type="range" min="-0.8" max="0.8" step="0.02" class="form-range" value="${fx.temperature || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Tint (<span id="lblFxTint">${Number(fx.tint || 0).toFixed(2)}</span>)`,
              infoTitle: 'Tint',
              infoText: 'Menggeser keseimbangan rona warna antara hijau dan magenta.'
            })}
            <input id="fxTint" type="range" min="-0.8" max="0.8" step="0.02" class="form-range" value="${fx.tint || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Fade (<span id="lblFxFade">${Math.round((fx.fade || 0) * 100)}%</span>)`,
              infoTitle: 'Fade',
              infoText: 'Mengangkat titik hitam untuk tampilan film retro pudar/matte.'
            })}
            <input id="fxFade" type="range" min="0" max="0.8" step="0.02" class="form-range" value="${fx.fade || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Sharpen (<span id="lblFxSharp">${Number(fx.sharpen || 0).toFixed(2)}</span>)`,
              infoTitle: 'Sharpen',
              infoText: 'Mempertajam detail tepi objek agar tampak lebih jernih dan tegas.'
            })}
            <input id="fxSharp" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.sharpen || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `<span class="text-info"><i class="bi bi-stars me-1"></i>AI Super Res (<span id="lblFxSuperRes">${Math.round((fx.superResolution || 0) * 100)}%</span>)</span>`,
              infoTitle: 'AI Super Res',
              infoText: 'Meningkatkan kejelasan detail halus dan kontras lokal video beresolusi rendah.'
            })}
            <input id="fxSuperRes" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.superResolution || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `GPU Blur (<span id="lblFxBlur">${Number(fx.blur || 0).toFixed(1)}</span>)`,
              infoTitle: 'GPU Blur',
              infoText: 'Mengaburkan seluruh klip dengan akselerasi shader GPU.'
            })}
            <input id="fxBlur" type="range" min="0" max="10" step="0.2" class="form-range" value="${fx.blur || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Vignette (<span id="lblFxVig">${Math.round((fx.vignette || 0) * 100)}%</span>)`,
              infoTitle: 'Vignette',
              infoText: 'Menggelapkan sudut-sudut bingkai untuk memusatkan fokus ke tengah layar.'
            })}
            <input id="fxVig" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.vignette || 0}" />
          </div>
          <div class="col-12">
            ${this._sliderHeadHtml({
              labelHtml: `Film Grain (<span id="lblFxGrain">${Math.round((fx.grain || 0) * 100)}%</span>)`,
              infoTitle: 'Film Grain',
              infoText: 'Menambahkan tekstur bintik analog layaknya kamera seluloid klasik.'
            })}
            <input id="fxGrain" type="range" min="0" max="1" step="0.02" class="form-range" value="${fx.grain || 0}" />
          </div>
        </div>
        ${this.renderLayerMotionBlurCardHtml(layer)}
      `}
    `;
  }

  bindFxTabEvents(body, layer, onRefresh = null) {
    if (layer && (layer.type === 'audio' || layer.type === 'group')) return;
    const refresh = typeof onRefresh === 'function' ? onRefresh : () => this.renderStylePanel();

    body.querySelectorAll('[data-fx-sub]').forEach((btn) => {
      btn.onclick = () => {
        this.activeFxSubTab = btn.dataset.fxSub;
        refresh();
      };
    });
    body.querySelectorAll('[data-ef-cat]').forEach((btn) => {
      btn.onclick = () => {
        this.activeEffectCat = btn.dataset.efCat;
        refresh();
      };
    });
    body.querySelectorAll('[data-flt-cat]').forEach((btn) => {
      btn.onclick = () => {
        this.activeFilterCat = btn.dataset.fltCat;
        refresh();
      };
    });

    body.querySelector('#btnAddNewEffectItem')?.addEventListener('click', () => {
      const activeType = layer?.vfxStack?.[0]?.type || layer?.vfx?.type;
      const preset = VIDEO_EFFECT_PRESETS.find((p) => p.id === activeType && p.id !== 'none')
        || VIDEO_EFFECT_PRESETS.find((p) => p.id !== 'none');
      if (preset) this.app.applyEffectAsTimelineItem(preset, { forceNew: true });
    });

    body.querySelector('#btnAddNewFilterItem')?.addEventListener('click', () => {
      const preset = FILTER_PRESETS.find((p) => p.id === layer?.filterId && p.id !== 'normal')
        || FILTER_PRESETS.find((p) => p.id !== 'normal')
        || FILTER_PRESETS[0];
      if (preset) this.app.applyFilterAsTimelineItem(preset, { forceNew: true });
    });

    body.querySelector('#btnAddAdjLayerQuick')?.addEventListener('click', () => {
      this.app.mutateProject(() => {
        const adj = TimelineEngine.createAdjustmentLayer(this.app.project, this.app.currentFrame);
        TimelineEngine.addLayer(this.app.project, adj);
        TimelineEngine.normalizeTrackZOrder(this.app.project);
        this.app.selectedLayerId = adj.id;
      });
      this.app.showToast('Added Adjustment Layer track');
    });

    body.querySelectorAll('[data-vfx-add]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const vid = btn.dataset.vfxAdd;
        const preset = VIDEO_EFFECT_PRESETS.find((p) => p.id === vid) || { id: vid, label: vid };
        const isAdjEffect = layer?.type === 'adjustment' &&
          (layer.adjustmentKind === 'effect' || (!layer.adjustmentKind && TimelineEngine.getActiveVfxList(layer).length > 0));
        this.app.applyEffectAsTimelineItem(preset, {
          forceNew: !isAdjEffect,
          stackOnExisting: isAdjEffect
        });
      };
    });

    body.querySelectorAll('[data-vfx-id]').forEach((btn) => {
      btn.onclick = (e) => {
        if (e.target.closest('[data-vfx-add], .mf-tile-fav-btn')) return;
        const vid = btn.dataset.vfxId;
        const preset = VIDEO_EFFECT_PRESETS.find((p) => p.id === vid) || { id: vid, label: vid };
        this.app.applyEffectAsTimelineItem(preset);
      };
    });

    body.querySelectorAll('[data-fx-preset]').forEach((btn) => {
      btn.onclick = (e) => {
        if (e.target.closest('.mf-tile-fav-btn')) return;
        const fp = FILTER_PRESETS.find((p) => p.id === btn.dataset.fxPreset);
        if (fp) {
          this.app.applyFilterAsTimelineItem(fp);
        }
      };
    });
    this.bindLutControlEvents(body, layer, refresh);
    this._bindFavoriteButtons(body, refresh);
    this._hydrateAsyncStageImages(body);
    this._scheduleFilterThumbBatch();

    if (!layer) return;

    const fx = this.ensureLayerFx(layer);
    const vfx = this.ensureLayerVfx(layer);

    body.querySelectorAll('[data-vfx-select]').forEach((row) => {
      row.onclick = (e) => {
        if (e.target.closest('[data-vfx-toggle]') || e.target.closest('[data-vfx-del]')) return;
        this.selectedVfxId = row.dataset.vfxSelect;
        refresh();
      };
    });
    body.querySelectorAll('[data-vfx-toggle]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.app.mutateProject(() => TimelineEngine.toggleLayerVfx(layer, btn.dataset.vfxToggle));
      };
    });
    body.querySelectorAll('[data-vfx-del]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const delId = btn.dataset.vfxDel;
        if (this.selectedVfxId === delId) this.selectedVfxId = null;
        this.app.mutateProject(() => TimelineEngine.removeLayerVfx(layer, delId));
      };
    });

    const vfxTarget = (Array.isArray(layer.vfxStack) && layer.vfxStack.find((x) => x.id === this.selectedVfxId))
      || (Array.isArray(layer.vfxStack) && layer.vfxStack[0])
      || vfx;
    const bindVfxSlider = (el, lblEl, key, fmt) => {
      if (!el) return;
      let startVal = vfxTarget[key];
      let cap = false;
      el.addEventListener('pointerdown', () => { if (!cap) { startVal = vfxTarget[key]; cap = true; } });
      el.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        if (lblEl) lblEl.textContent = fmt(val);
        vfxTarget[key] = val;
        if (vfxTarget !== vfx) vfx[key] = val;
        this.app.renderPreview();
      });
      el.addEventListener('change', (e) => {
        const nextVal = Number(e.target.value);
        vfxTarget[key] = startVal;
        cap = false;
        this.app.mutateProject(() => {
          if (vfxTarget?.id && Array.isArray(layer.vfxStack) && layer.vfxStack.some((x) => x.id === vfxTarget.id)) {
            TimelineEngine.updateLayerVfx(layer, vfxTarget.id, { [key]: nextVal });
          } else {
            vfx[key] = nextVal;
          }
        });
      });
    };
    const vfxIntEl = body.querySelector('#vfxIntensity');
    const lblVfxInt = body.querySelector('#lblVfxInt');
    if (vfxIntEl) {
      let startVal = vfxTarget.intensity ?? 0.75;
      let startKfs = JSON.parse(JSON.stringify(layer.keyframes?.intensity || []));
      let cap = false;
      const capVfxStart = () => {
        if (!cap) {
          startVal = vfxTarget.intensity ?? 0.75;
          startKfs = JSON.parse(JSON.stringify(layer.keyframes?.intensity || []));
          cap = true;
        }
      };
      vfxIntEl.addEventListener('pointerdown', capVfxStart);
      vfxIntEl.addEventListener('input', (e) => {
        capVfxStart();
        const val = Number(e.target.value);
        if (lblVfxInt) lblVfxInt.textContent = `${Math.round(val * 100)}%`;
        if ((layer.keyframes?.intensity?.length || 0) > 0) {
          KeyframeEngine.setKeyframe(layer, 'intensity', Math.round(this.app.currentFrame), val);
        } else {
          vfxTarget.intensity = val;
          if (vfxTarget !== vfx) vfx.intensity = val;
        }
        this.app.renderPreview();
      });
      vfxIntEl.addEventListener('change', (e) => {
        const nextVal = Number(e.target.value);
        if (!layer.keyframes) layer.keyframes = {};
        layer.keyframes.intensity = startKfs;
        vfxTarget.intensity = startVal;
        if (vfxTarget !== vfx) vfx.intensity = startVal;
        cap = false;
        this.app.mutateProject(() => {
          if ((layer.keyframes?.intensity?.length || 0) > 0) {
            KeyframeEngine.setKeyframe(layer, 'intensity', Math.round(this.app.currentFrame), nextVal);
          } else if (vfxTarget?.id && Array.isArray(layer.vfxStack) && layer.vfxStack.some((x) => x.id === vfxTarget.id)) {
            TimelineEngine.updateLayerVfx(layer, vfxTarget.id, { intensity: nextVal });
          } else {
            vfx.intensity = nextVal;
          }
        });
      });
    }
    bindVfxSlider(body.querySelector('#vfxSpeed'), body.querySelector('#lblVfxSpd'), 'speed', (v) => `${v.toFixed(1)}x`);

    body.querySelector('#btnToggleVfxIntKf')?.addEventListener('click', () => {
      this.app.togglePropLaneKeyframe(layer.id, 'intensity', Math.round(this.app.currentFrame));
    });
    body.querySelector('#btnToggleFilterIntKf')?.addEventListener('click', () => {
      this.app.togglePropLaneKeyframe(layer.id, 'intensity', Math.round(this.app.currentFrame));
    });

    const filterIntEl = body.querySelector('#fxFilterInt');
    const lblFilterInt = body.querySelector('#lblFilterInt');
    if (filterIntEl) {
      let startInt = layer.filterIntensity ?? 1;
      let startIntKfs = JSON.parse(JSON.stringify(layer.keyframes?.intensity || []));
      let capInt = false;
      const capStart = () => {
        if (!capInt) {
          startInt = layer.filterIntensity ?? 1;
          startIntKfs = JSON.parse(JSON.stringify(layer.keyframes?.intensity || []));
          capInt = true;
        }
      };
      filterIntEl.addEventListener('pointerdown', capStart);
      filterIntEl.addEventListener('input', (e) => {
        capStart();
        const val = Number(e.target.value);
        const fp = FILTER_PRESETS.find((p) => p.id === (layer.filterId || 'normal')) || FILTER_PRESETS[0];
        if (lblFilterInt) lblFilterInt.textContent = `${Math.round(val * 100)}%`;
        if ((layer.keyframes?.intensity?.length || 0) > 0) {
          KeyframeEngine.setKeyframe(layer, 'intensity', Math.round(this.app.currentFrame), val);
        } else {
          TimelineEngine.applyFilterWithIntensity(layer, fp.id, fp.fx, val);
        }
        this.app.renderPreview();
      });
      filterIntEl.addEventListener('change', (e) => {
        const nextVal = Number(e.target.value);
        const fp = FILTER_PRESETS.find((p) => p.id === (layer.filterId || 'normal')) || FILTER_PRESETS[0];
        if (!layer.keyframes) layer.keyframes = {};
        layer.keyframes.intensity = startIntKfs;
        TimelineEngine.applyFilterWithIntensity(layer, fp.id, fp.fx, startInt);
        capInt = false;
        this.app.mutateProject(() => {
          if ((layer.keyframes?.intensity?.length || 0) > 0) {
            KeyframeEngine.setKeyframe(layer, 'intensity', Math.round(this.app.currentFrame), nextVal);
          } else {
            TimelineEngine.applyFilterWithIntensity(layer, fp.id, fp.fx, nextVal);
          }
        });
      });
    }

    body.querySelector('#btnFxApplyAll')?.addEventListener('click', () => this.app.applyFilterAndAdjustToAllClips(layer));
    body.querySelector('#btnFilterApplyAll')?.addEventListener('click', () => this.app.applyFilterAndAdjustToAllClips(layer));
    body.querySelector('#btnAdjApplyAll')?.addEventListener('click', () => this.app.applyFilterAndAdjustToAllClips(layer));
    body.querySelector('#btnStyleCopy')?.addEventListener('click', () => this.app.copySelectedStyle());
    body.querySelector('#btnStylePaste')?.addEventListener('click', () => this.app.pasteStyleToSelected());
    body.querySelector('#btnColorMatchNow')?.addEventListener('click', () => this.app.matchSelectedToTimelinePalette());
    body.querySelector('#chkColorMatchOn')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => toggleLayerColorMatch(layer, e.target.checked));
    });
    const cmRng = body.querySelector('#rngColorMatchInt');
    const lblCm = body.querySelector('#lblColorMatchInt');
    if (cmRng) {
      let startCm = layer.colorMatch?.intensity ?? 0.78;
      let capCm = false;
      const capStart = () => { if (!capCm) { startCm = layer.colorMatch?.intensity ?? 0.78; capCm = true; } };
      cmRng.addEventListener('pointerdown', capStart);
      cmRng.addEventListener('input', (e) => {
        capStart();
        const v = Number(e.target.value);
        if (lblCm) lblCm.textContent = `${Math.round(v * 100)}%`;
        setLayerColorMatchIntensity(layer, v);
        this.app.renderPreview();
      });
      cmRng.addEventListener('change', (e) => {
        const nextV = Number(e.target.value);
        setLayerColorMatchIntensity(layer, startCm);
        capCm = false;
        this.app.mutateProject(() => {
          setLayerColorMatchIntensity(layer, nextV);
        });
      });
    }
    body.querySelector('#btnOpenCutoutBrush')?.addEventListener('click', () => {
      this.app.hideOpenSheets();
      this.app.openCutoutBrushForSelected();
    });

    body.querySelector('#btnFxReset')?.addEventListener('click', () => {
      this.selectedVfxId = null;
      this.app.mutateProject(() => {
        layer.filterId = 'normal';
        layer.filterIntensity = 1;
        Object.assign(fx, FILTER_PRESETS[0].fx, {
          blur: 0, sharpen: 0, superResolution: 0, grain: 0, outlineWidth: 0, outlineColor: '#FFFFFF',
          lutKey: 'none', lutIntensity: 1.0, lutCubeText: '',
          hsl: Array.from({ length: 8 }, () => [0, 0, 0]),
          chromaEnabled: false, chromaColor: '#00FF00', chromaSimilarity: 0.35, chromaIntensity: 1.0, chromaSmoothness: 0.12, chromaSpill: 0.5,
          removeBgMode: 'none'
        });
        vfx.type = 'none';
        TimelineEngine.setPrimaryLayerVfx(layer, 'none');
        layer.blendMode = 'normal';
      });
    });

    body.querySelector('#fxBlendMode')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { layer.blendMode = e.target.value; });
    });
    body.querySelector('#fxReverseChk')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { layer.reversed = e.target.checked; });
    });

    body.querySelectorAll('[data-hsl-ch]').forEach((btn) => {
      btn.onclick = () => {
        this.selectedHslIdx = Number(btn.dataset.hslCh) || 0;
        refresh();
      };
    });
    const hslVec = fx.hsl[this.selectedHslIdx];
    this.bindLiveRange(body.querySelector('#fxHslH'), body.querySelector('#lblHslH'), hslVec, 0, (v) => String(Math.round(v * 100)));
    this.bindLiveRange(body.querySelector('#fxHslS'), body.querySelector('#lblHslS'), hslVec, 1, (v) => String(Math.round(v * 100)));
    this.bindLiveRange(body.querySelector('#fxHslL'), body.querySelector('#lblHslL'), hslVec, 2, (v) => String(Math.round(v * 100)));

    this.bindLiveRange(body.querySelector('#fxBright'), body.querySelector('#lblFxBright'), fx, 'brightness', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxContrast'), body.querySelector('#lblFxContrast'), fx, 'contrast', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxSat'), body.querySelector('#lblFxSat'), fx, 'saturation', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxExp'), body.querySelector('#lblFxExp'), fx, 'exposure', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxHigh'), body.querySelector('#lblFxHigh'), fx, 'highlights', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxShad'), body.querySelector('#lblFxShad'), fx, 'shadows', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxTemp'), body.querySelector('#lblFxTemp'), fx, 'temperature', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxTint'), body.querySelector('#lblFxTint'), fx, 'tint', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxFade'), body.querySelector('#lblFxFade'), fx, 'fade', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxSharp'), body.querySelector('#lblFxSharp'), fx, 'sharpen', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#fxSuperRes'), body.querySelector('#lblFxSuperRes'), fx, 'superResolution', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxBlur'), body.querySelector('#lblFxBlur'), fx, 'blur', (v) => v.toFixed(1));
    this.bindLiveRange(body.querySelector('#fxVig'), body.querySelector('#lblFxVig'), fx, 'vignette', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxGrain'), body.querySelector('#lblFxGrain'), fx, 'grain', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#fxOutlineW'), body.querySelector('#lblFxOutlineW'), fx, 'outlineWidth', (v) => String(Math.round(v * 100)));
    body.querySelector('#fxOutlineCol')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { fx.outlineColor = e.target.value; });
    });

    this.bindChromaKeyCardEvents(body, layer, fx, { onRefresh: refresh });
    this.bindLayerMotionBlurEvents(body, layer);
  }

  buildMaskTransTabHtml(layer) {
    if (layer.type === 'audio' || layer.type === 'group') {
      return `<div class="text-center text-secondary py-4 small">Crop, Masking &amp; PIP apply to visual layers (Video, Image, Text, Shape).</div>`;
    }
    const mask = this.ensureLayerMask(layer);
    const crop = this.ensureLayerCrop(layer);
    const isMediaLayer = (layer.type === 'video' || layer.type === 'image') && Boolean(this.app?.canUseTransitions?.());
    const layerJunctions = isMediaLayer
      ? TimelineEngine.findTransitionJunctions(this.app.project).filter((j) => j.leftId === layer.id || j.rightId === layer.id)
      : [];
    const activeLayerJunc = layerJunctions.find((j) => j.id === this._maskActiveJunctionId)
      || layerJunctions.find((j) => j.leftId === layer.id)
      || layerJunctions[0]
      || null;
    if (activeLayerJunc) this._maskActiveJunctionId = activeLayerJunc.id;
    const curTrId = activeLayerJunc ? (activeLayerJunc.type || 'none') : 'none';
    const curTrFrames = activeLayerJunc ? (activeLayerJunc.durationFrames || 15) : 15;

    return `
      ${isMediaLayer ? `
        <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <span class="small fw-semibold text-info">
              <i class="bi bi-intersect me-1"></i>Transisi Antar Klip
            </span>
            <div class="d-flex align-items-center gap-1 flex-shrink-0">
              <button id="btnOpenFullTransitions" type="button" class="btn btn-xs btn-outline-info py-1 px-2"><i class="bi bi-intersect me-1"></i>Panel Penuh</button>
              ${activeLayerJunc ? `
                <span class="small text-secondary">F</span>
                <input id="trCurFrames" type="number" min="4" max="120" class="form-control form-control-sm" style="width:56px;" value="${curTrFrames}" />
              ` : ''}
            </div>
          </div>
          ${activeLayerJunc ? `
            ${layerJunctions.length > 1 ? `
              <select id="selMaskTransJunction" class="form-select form-select-sm mb-2">
                ${layerJunctions.map((j) => `
                  <option value="${j.id}" ${j.id === activeLayerJunc.id ? 'selected' : ''}>
                    ${this.esc(j.left.name)} ⇄ ${this.esc(j.right.name)} (@F${j.seamFrame})
                  </option>
                `).join('')}
              </select>
            ` : `
              <div class="small text-secondary mb-2" style="font-size:0.68rem;">
                Sambungan: <strong class="text-light">${this.esc(activeLayerJunc.left.name)} ⇄ ${this.esc(activeLayerJunc.right.name)}</strong> (Out &amp; In sekaligus)
              </div>
            `}
            <div class="mf-tile-grid">
              ${TRANSITION_PRESETS.map((tp) => `
                <div role="button" tabindex="0" class="mf-preview-tile has-add-btn ${(curTrId || 'none') === tp.id ? 'active' : ''}" data-tr-preview="${tp.id}" aria-label="Preview ${tp.label}">
                  <div class="mf-tile-stage">
                    <div class="mf-tr-stage ${tp.animClass || 'mf-tr-none'}">
                      <div class="mf-tr-clip-a">A</div>
                      <div class="mf-tr-clip-b">B</div>
                      <div class="mf-tr-flash-ov"></div>
                    </div>
                    ${this._renderTileOverlaysHtml('transition', tp.id, {
                      isPro: tp.isPro,
                      bottomBadgeHtml: tp.badge ? `<span class="mf-tile-badge">${this.esc(tp.badge)}</span>` : ''
                    })}
                    <button type="button" class="mf-tile-add-btn" data-tr-pick="${tp.id}" title="Apply ${tp.label}" aria-label="Apply ${tp.label}">
                      <i class="bi bi-plus-lg"></i>
                    </button>
                  </div>
                  ${this._renderCardMetaHtml(tp.categoryLabel || 'Transition', tp.label)}
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="small text-secondary py-2" style="font-size:0.72rem;">
              Susun atau rapatkan 2 klip Video/Gambar berurutan di timeline untuk menambahkan transisi antar klip (In &amp; Out sekaligus).
            </div>
          `}
        </div>
      ` : ''}

      <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span class="small fw-semibold text-warning"><i class="bi bi-crop me-1"></i>Crop Frame Bounds</span>
          <button id="btnCropReset" type="button" class="btn btn-xs btn-outline-secondary py-0 px-2">Reset Crop</button>
        </div>
        <div class="row g-2">
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Left (<span id="lblCropL">${Math.round(crop.left * 100)}%</span>)`,
              infoTitle: 'Crop Left',
              infoText: 'Memotong sisi kiri bingkai video atau gambar ke arah dalam.'
            })}
            <input id="cropL" type="range" min="0" max="0.45" step="0.01" class="form-range" value="${crop.left}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Right (<span id="lblCropR">${Math.round(crop.right * 100)}%</span>)`,
              infoTitle: 'Crop Right',
              infoText: 'Memotong sisi kanan bingkai video atau gambar ke arah dalam.'
            })}
            <input id="cropR" type="range" min="0" max="0.45" step="0.01" class="form-range" value="${crop.right}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Top (<span id="lblCropT">${Math.round(crop.top * 100)}%</span>)`,
              infoTitle: 'Crop Top',
              infoText: 'Memotong bagian atas bingkai video atau gambar ke arah bawah.'
            })}
            <input id="cropT" type="range" min="0" max="0.45" step="0.01" class="form-range" value="${crop.top}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Bottom (<span id="lblCropB">${Math.round(crop.bottom * 100)}%</span>)`,
              infoTitle: 'Crop Bottom',
              infoText: 'Memotong bagian bawah bingkai video atau gambar ke arah atas.'
            })}
            <input id="cropB" type="range" min="0" max="0.45" step="0.01" class="form-range" value="${crop.bottom}" />
          </div>
        </div>
      </div>

      <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span class="small fw-semibold text-info"><i class="bi bi-pip me-1"></i>PIP &amp; Split Screen Layouts</span>
        </div>
        <div class="mf-cat-scroll" data-scroll-key="mask_pip_presets">
          ${PIP_LAYOUT_PRESETS.map((pp) => `
            <button type="button" class="btn btn-xs btn-outline-light py-1 px-2 text-nowrap" data-pip-preset="${pp.id}">${pp.label}</button>
          `).join('')}
        </div>
      </div>

      <div class="p-2 rounded bg-dark border border-secondary-subtle">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span class="small fw-semibold text-info"><i class="bi bi-bounding-box-circles me-1"></i>Mask Shape</span>
          <div class="form-check form-switch mb-0">
            <input class="form-check-input" type="checkbox" id="mskInvert" ${mask.invert ? 'checked' : ''} />
            <label class="form-check-label small" for="mskInvert">Invert</label>
          </div>
        </div>
        <div class="mf-tile-grid mb-2">
          ${MASK_PRESETS.map((mp) => `
            <div role="button" tabindex="0" class="mf-preview-tile ${(mask.type || 'none') === mp.id ? 'active' : ''}" data-mask-pick="${mp.id}" aria-label="${this.esc(mp.label)}">
              <div class="mf-tile-stage">
                <i class="bi ${mp.icon} fs-3 text-info"></i>
                ${this._renderTileOverlaysHtml('mask', mp.id, { isPro: mp.isPro })}
              </div>
              ${this._renderCardMetaHtml(mp.categoryLabel || 'Mask', mp.label)}
            </div>
          `).join('')}
        </div>
        <div class="row g-2">
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Rotate (<span id="lblMskRot">${Math.round(mask.rotation || 0)}°</span>)`,
              infoTitle: 'Mask Rotate',
              infoText: 'Memutar sudut orientasi bentuk masking pada klip.'
            })}
            <input id="mskRot" type="range" min="-180" max="180" step="2" class="form-range" value="${mask.rotation || 0}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Feather (<span id="lblMskFeather">${mask.feather.toFixed(2)}</span>)`,
              infoTitle: 'Mask Feather',
              infoText: 'Melembutkan batas tepi masking agar berbaur halus dengan background.'
            })}
            <input id="mskFeather" type="range" min="0" max="0.25" step="0.01" class="form-range" value="${mask.feather}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Width (<span id="lblMskW">${Math.round(mask.scaleX * 100)}%</span>)`,
              infoTitle: 'Mask Width',
              infoText: 'Mengatur lebar area bentuk masking secara horizontal.'
            })}
            <input id="mskW" type="range" min="0.1" max="1.2" step="0.02" class="form-range" value="${mask.scaleX}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Height (<span id="lblMskH">${Math.round(mask.scaleY * 100)}%</span>)`,
              infoTitle: 'Mask Height',
              infoText: 'Mengatur tinggi area bentuk masking secara vertikal.'
            })}
            <input id="mskH" type="range" min="0.1" max="1.2" step="0.02" class="form-range" value="${mask.scaleY}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Center X (<span id="lblMskX">${mask.offsetX.toFixed(2)}</span>)`,
              infoTitle: 'Mask Center X',
              infoText: 'Menggeser posisi titik tengah masking ke kiri atau kanan.'
            })}
            <input id="mskX" type="range" min="-0.5" max="0.5" step="0.02" class="form-range" value="${mask.offsetX}" />
          </div>
          <div class="col-6">
            ${this._sliderHeadHtml({
              labelHtml: `Center Y (<span id="lblMskY">${mask.offsetY.toFixed(2)}</span>)`,
              infoTitle: 'Mask Center Y',
              infoText: 'Menggeser posisi titik tengah masking ke atas atau bawah.'
            })}
            <input id="mskY" type="range" min="-0.5" max="0.5" step="0.02" class="form-range" value="${mask.offsetY}" />
          </div>
        </div>
      </div>
    `;
  }

  bindMaskTransTabEvents(body, layer) {
    if (layer.type === 'audio' || layer.type === 'group') return;
    const mask = this.ensureLayerMask(layer);
    const crop = this.ensureLayerCrop(layer);
    const layerJunctions = (layer.type === 'video' || layer.type === 'image')
      ? TimelineEngine.findTransitionJunctions(this.app.project).filter((j) => j.leftId === layer.id || j.rightId === layer.id)
      : [];
    const activeLayerJunc = layerJunctions.find((j) => j.id === this._maskActiveJunctionId)
      || layerJunctions.find((j) => j.leftId === layer.id)
      || layerJunctions[0]
      || null;

    body.querySelector('#selMaskTransJunction')?.addEventListener('change', (e) => {
      this.app.stopTemplateLivePreview();
      this._maskActiveJunctionId = e.target.value;
      this.renderMaskPanel({ force: true });
    });

    if (activeLayerJunc) {
      this.bindTemplatePreviewTiles(body, '[data-tr-preview]', (tile, isPreviewing) => {
        if (tile.dataset.suppressClickOnce === '1') {
          delete tile.dataset.suppressClickOnce;
          tile.classList.remove('is-previewing');
          return;
        }
        if (!isPreviewing) {
          this.app.stopTemplateLivePreview();
          return;
        }
        const typeId = tile.dataset.trPreview;
        const durF = Math.max(4, Number(body.querySelector('#trCurFrames')?.value) || activeLayerJunc.durationFrames || 15);
        this.app.startTemplateLivePreview({
          kind: 'transition',
          typeId,
          durationFrames: durF,
          target: { mode: 'junction', leftId: activeLayerJunc.leftId, rightId: activeLayerJunc.rightId, layerId: activeLayerJunc.leftId }
        });
      });
      this.bindTransitionDragToSeam(body, 'data-tr-preview');

      body.querySelectorAll('[data-tr-pick]').forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          this.app.stopTemplateLivePreview({ skipRender: true });
          const val = btn.dataset.trPick;
          const durF = Math.max(4, Number(body.querySelector('#trCurFrames')?.value) || activeLayerJunc.durationFrames || 15);
          this.app.mutateProject(() => {
            TimelineEngine.applyTransitionBetweenClips(this.app.project, activeLayerJunc.leftId, activeLayerJunc.rightId, val, durF);
          }, { preserveTemplatePreview: val !== 'none' });
          if (val && val !== 'none') {
            this.app.startTemplateLivePreview({
              kind: 'transition',
              typeId: val,
              durationFrames: durF,
              target: { mode: 'junction', leftId: activeLayerJunc.leftId, rightId: activeLayerJunc.rightId, layerId: activeLayerJunc.leftId }
            });
          }
          const label = btn.closest('.mf-preview-tile')?.querySelector('.mf-tile-label')?.textContent || val;
          this.app.showToast(val === 'none' ? 'Transisi dihapus' : `Transisi "${label}" diterapkan`);
        };
      });

      body.querySelector('#trCurFrames')?.addEventListener('change', (e) => {
        const val = Math.max(4, Math.min(120, Number(e.target.value) || 15));
        const curType = activeLayerJunc.type && activeLayerJunc.type !== 'none' ? activeLayerJunc.type : 'none';
        if (curType === 'none') return;
        this.app.mutateProject(() => {
          TimelineEngine.applyTransitionBetweenClips(this.app.project, activeLayerJunc.leftId, activeLayerJunc.rightId, curType, val);
        });
      });
    }

    body.querySelector('#btnOpenFullTransitions')?.addEventListener('click', () => {
      this.app.stopTemplateLivePreview();
      this.app.hideOpenSheets();
      this.app.openTransitionsSheet({
        mode: 'junction',
        leftId: activeLayerJunc?.leftId || null,
        rightId: activeLayerJunc?.rightId || null,
        layerId: layer.id
      });
    });

    body.querySelector('#btnCropReset')?.addEventListener('click', () => {
      this.app.mutateProject(() => { crop.left = 0; crop.right = 0; crop.top = 0; crop.bottom = 0; });
    });
    this.bindLiveRange(body.querySelector('#cropL'), body.querySelector('#lblCropL'), crop, 'left', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#cropR'), body.querySelector('#lblCropR'), crop, 'right', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#cropT'), body.querySelector('#lblCropT'), crop, 'top', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#cropB'), body.querySelector('#lblCropB'), crop, 'bottom', (v) => `${Math.round(v * 100)}%`);

    body.querySelectorAll('[data-pip-preset]').forEach((btn) => {
      btn.onclick = () => this.app.applyPipPreset(btn.dataset.pipPreset);
    });
    body.querySelectorAll('[data-mask-pick]').forEach((btn) => {
      btn.onclick = (e) => {
        if (e.target.closest('.mf-tile-fav-btn')) return;
        this.app.mutateProject(() => { mask.type = btn.dataset.maskPick; });
      };
    });
    this._bindFavoriteButtons(body);
    body.querySelector('#mskInvert')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { mask.invert = e.target.checked; });
    });
    this.bindLiveRange(body.querySelector('#mskRot'), body.querySelector('#lblMskRot'), mask, 'rotation', (v) => `${Math.round(v)}°`);
    this.bindLiveRange(body.querySelector('#mskFeather'), body.querySelector('#lblMskFeather'), mask, 'feather', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#mskW'), body.querySelector('#lblMskW'), mask, 'scaleX', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#mskH'), body.querySelector('#lblMskH'), mask, 'scaleY', (v) => `${Math.round(v * 100)}%`);
    this.bindLiveRange(body.querySelector('#mskX'), body.querySelector('#lblMskX'), mask, 'offsetX', (v) => v.toFixed(2));
    this.bindLiveRange(body.querySelector('#mskY'), body.querySelector('#lblMskY'), mask, 'offsetY', (v) => v.toFixed(2));
  }

  ensureInitialStickersLoaded() {
    const stk = this.app?.stickerLibrary;
    if (!stk) return;
    const activeTab = (this.stickerModeTab === 'gif' || this.stickerModeTab === 'static')
      ? this.stickerModeTab
      : 'noto';
    if (activeTab === 'noto') {
      if (!stk.noto.loaded && !stk.noto.loading && !stk.noto.error) {
        stk.ensureNotoLoaded(false);
      }
    } else if (activeTab === 'gif') {
      if (stk.gif.items.length === 0 && !stk.gif.loading && !stk.gif.error) {
        stk.searchOpenverseGifs(stk.gif.query || '', { page: 1 });
      }
    }
  }

  renderStickersPanel() {
    const body = document.getElementById('stickersBody');
    if (!body) return;
    const prevActive = document.activeElement;
    const preservedFocus = (prevActive && body.contains(prevActive) && (
      prevActive.id === 'inpNotoStickerQuery' ||
      prevActive.id === 'inpGifStickerQuery' ||
      prevActive.id === 'inpStaticStickerQuery'
    ))
      ? { id: prevActive.id, start: prevActive.selectionStart, end: prevActive.selectionEnd }
      : null;

    const stk = this.app?.stickerLibrary;
    const activeTab = (this.stickerModeTab === 'gif' || this.stickerModeTab === 'static')
      ? this.stickerModeTab
      : 'noto';

    const notoState = stk?.noto || { items: [], categories: [], query: '', category: 'all', visibleLimit: 36, loading: false, error: '', loaded: false };
    const gifState = stk?.gif || { items: [], query: '', loading: false, error: '', hasMore: false, page: 1 };

    let contentHtml = '';
    if (activeTab === 'noto') {
      const filteredNoto = stk ? stk.getFilteredNotoItems() : [];
      const visibleNoto = filteredNoto.slice(0, notoState.visibleLimit || 36);
      const cats = ['all', ...(Array.isArray(notoState.categories) ? notoState.categories : [])];

      contentHtml = `
        <form id="frmNotoStickerSearch" class="d-flex align-items-center gap-1 mb-2">
          <div class="input-group input-group-sm flex-grow-1">
            <span class="input-group-text"><i class="bi bi-search"></i></span>
            <input id="inpNotoStickerQuery" type="search" class="form-control form-control-sm" placeholder="Cari emoji gerak (happy, love, fire)..." value="${this.esc(notoState.query || '')}" />
          </div>
          ${notoState.query ? `<button id="btnClearNotoQuery" type="button" class="btn btn-sm btn-outline-secondary px-2 flex-shrink-0" aria-label="Hapus pencarian"><i class="bi bi-x-lg"></i></button>` : ''}
        </form>
        ${cats.length > 1 ? `
          <div class="mf-cat-scroll pb-1 mb-2" data-scroll-key="stk_noto_cats">
            ${cats.map((c) => `
              <button type="button" class="mf-media-filter-chip ${String(notoState.category || 'all').toLowerCase() === String(c).toLowerCase() ? 'is-active' : ''}" data-noto-cat="${this.esc(c)}">
                ${this.esc(formatNotoCategoryLabel(c))}
              </button>
            `).join('')}
          </div>
        ` : ''}
        ${notoState.loading && notoState.items.length === 0 ? `
          <div class="text-center py-4 small text-info">
            <span class="spinner-border spinner-border-sm me-2"></span>Memuat emoji gerak...
          </div>
        ` : notoState.error && notoState.items.length === 0 ? `
          <div class="text-center py-3 small text-warning">
            <div class="mb-2">${this.esc(notoState.error)}</div>
            <button id="btnRetryNotoStickers" type="button" class="btn btn-xs btn-outline-info">Coba Lagi</button>
          </div>
        ` : visibleNoto.length === 0 ? `
          <div class="text-center py-3 small text-secondary">Tidak ada emoji gerak yang cocok.</div>
        ` : `
          <div class="mf-sticker-grid-4">
            ${visibleNoto.map((item) => {
              const isDl = Boolean(stk?.isDownloading(item.id));
              return `
                <button type="button" class="mf-sticker-anim-tile ${isDl ? 'is-downloading' : ''}" data-add-noto-sticker="${this.esc(item.id)}" aria-label="${this.esc(item.name)}">
                  <div class="mf-sticker-anim-stage">
                    <img class="mf-animated-sticker-img" src="${this.esc(item.webpUrl)}" data-fallback-src="${this.esc(item.gifUrl)}" data-emoji-char="${this.esc(item.emoji || '✨')}" alt="${this.esc(item.name)}" loading="eager" decoding="async" />
                    ${isDl ? `<div class="mf-sticker-dl-overlay"><span class="spinner-border spinner-border-sm"></span></div>` : ''}
                  </div>
                  <div class="mf-sticker-tile-label">${this.esc(item.name)}</div>
                </button>
              `;
            }).join('')}
          </div>
          ${filteredNoto.length > visibleNoto.length ? `
            <div class="text-center mt-2">
              <button id="btnNotoLoadMore" type="button" class="btn btn-xs btn-outline-info px-3 py-1">
                Tampilkan Lebih Banyak (${visibleNoto.length}/${filteredNoto.length})
              </button>
            </div>
          ` : ''}
        `}
      `;
    } else if (activeTab === 'gif') {
      const gifChips = [
        { q: '', label: 'Populer' },
        { q: 'sparkle', label: 'Sparkle' },
        { q: 'fire', label: 'Fire' },
        { q: 'heart', label: 'Heart' },
        { q: 'reaction', label: 'Reaction' },
        { q: 'arrow', label: 'Arrow' },
        { q: 'cute', label: 'Cute' }
      ];
      const activeGifQ = String(gifState.query || '').trim().toLowerCase();
      contentHtml = `
        <form id="frmGifStickerSearch" class="d-flex align-items-center gap-1 mb-2">
          <div class="input-group input-group-sm flex-grow-1">
            <span class="input-group-text"><i class="bi bi-search"></i></span>
            <input id="inpGifStickerQuery" type="search" class="form-control form-control-sm" placeholder="Cari stiker GIF (sparkle, fire, cute)..." value="${this.esc(gifState.query || '')}" />
          </div>
          ${gifState.query ? `<button id="btnClearGifQuery" type="button" class="btn btn-sm btn-outline-secondary px-2 flex-shrink-0" aria-label="Hapus pencarian"><i class="bi bi-x-lg"></i></button>` : ''}
          <button type="submit" class="btn btn-sm mf-btn-accent fw-semibold px-3 flex-shrink-0">Cari</button>
        </form>
        <div class="mf-cat-scroll pb-1 mb-2" data-scroll-key="stk_gif_tags">
          ${gifChips.map((c) => `
            <button type="button" class="mf-media-filter-chip ${activeGifQ === c.q ? 'is-active' : ''}" data-gif-quick-q="${this.esc(c.q)}">
              ${this.esc(c.label)}
            </button>
          `).join('')}
        </div>
        ${gifState.loading && gifState.items.length === 0 ? `
          <div class="text-center py-4 small text-info">
            <span class="spinner-border spinner-border-sm me-2"></span>Memuat stiker GIF...
          </div>
        ` : gifState.error && gifState.items.length === 0 ? `
          <div class="text-center py-3 small text-warning">
            <div class="mb-2">${this.esc(gifState.error)}</div>
            <button id="btnRetryGifStickers" type="button" class="btn btn-xs btn-outline-info">Coba Lagi</button>
          </div>
        ` : gifState.items.length === 0 ? `
          <div class="text-center py-3 small text-secondary">
            <div class="mb-2">Belum ada stiker GIF ditemukan untuk kata kunci ini.</div>
            <button id="btnRetryGifStickers" type="button" class="btn btn-xs btn-outline-info">Muat Populer</button>
          </div>
        ` : `
          <div class="mf-sticker-grid-4">
            ${gifState.items.map((item) => {
              const isDl = Boolean(stk?.isDownloading(item.id));
              const rawUrl = String(item.url || '');
              const thumbUrl = String(item.thumbnail || rawUrl);
              const primaryPreview = (rawUrl.startsWith('http://') && thumbUrl.startsWith('https://')) ? thumbUrl : rawUrl;
              const fallbackPreview = primaryPreview === thumbUrl ? rawUrl : thumbUrl;
              return `
                <button type="button" class="mf-sticker-anim-tile ${isDl ? 'is-downloading' : ''}" data-add-gif-sticker="${this.esc(item.id)}" aria-label="${this.esc(item.name)}">
                  <div class="mf-sticker-anim-stage">
                    <img class="mf-animated-sticker-img is-gif-cover" src="${this.esc(primaryPreview)}" data-fallback-src="${this.esc(fallbackPreview)}" data-gif-fallback="1" referrerpolicy="no-referrer" alt="${this.esc(item.name)}" loading="eager" decoding="async" />
                    ${isDl ? `<div class="mf-sticker-dl-overlay"><span class="spinner-border spinner-border-sm"></span></div>` : ''}
                  </div>
                  <div class="mf-sticker-tile-label">${this.esc(item.name)}</div>
                </button>
              `;
            }).join('')}
          </div>
          ${gifState.hasMore ? `
            <div class="text-center mt-2">
              <button id="btnGifLoadMore" type="button" class="btn btn-xs btn-outline-info px-3 py-1" ${gifState.loading ? 'disabled' : ''}>
                ${gifState.loading ? 'Memuat...' : 'Muat Lebih Banyak'}
              </button>
            </div>
          ` : ''}
        `}
      `;
    } else {
      const staticCats = [
        { id: 'all', label: 'Semua' },
        { id: 'favorites', label: 'Favorit' },
        { id: 'emoji', label: 'Emoji' },
        { id: 'badge', label: 'Badge' },
        { id: 'overlay', label: 'Overlay' },
        { id: 'social', label: 'Social' },
        { id: 'doodle', label: 'Doodle Saya' }
      ];
      const activeStaticCat = this.activeStaticStickerCat || 'all';
      const staticQ = String(this.staticStickerQuery || '').trim().toLowerCase();
      const savedDoodles = (this.app?.mediaItems || []).filter((m) => {
        if (!m || m.type !== 'image') return false;
        const idStr = String(m.id || '');
        if (!idStr.startsWith('draw_') && !idStr.startsWith('cutout_')) return false;
        if (!staticQ) return true;
        return `${m.name || ''} doodle cutout`.toLowerCase().includes(staticQ);
      });
      const filteredStickers = activeStaticCat === 'doodle'
        ? []
        : STICKER_PACK.filter((s) => {
            if (activeStaticCat === 'favorites' && !this._isFavoriteItem('sticker', s.id)) return false;
            if (activeStaticCat !== 'all' && activeStaticCat !== 'favorites' && (s.cat || 'emoji') !== activeStaticCat) return false;
            if (!staticQ) return true;
            return `${s.label || ''} ${s.categoryLabel || ''} ${s.sub || ''} ${s.badge || ''}`.toLowerCase().includes(staticQ);
          });

      contentHtml = `
        <form id="frmStaticStickerSearch" class="d-flex align-items-center gap-1 mb-2">
          <div class="input-group input-group-sm flex-grow-1">
            <span class="input-group-text"><i class="bi bi-search"></i></span>
            <input id="inpStaticStickerQuery" type="search" class="form-control form-control-sm" placeholder="Cari stiker, badge, atau doodle..." value="${this.esc(this.staticStickerQuery || '')}" />
          </div>
          ${this.staticStickerQuery ? `<button id="btnClearStaticQuery" type="button" class="btn btn-sm btn-outline-secondary px-2 flex-shrink-0" aria-label="Hapus pencarian"><i class="bi bi-x-lg"></i></button>` : ''}
        </form>
        <div class="mf-cat-scroll pb-1 mb-2" data-scroll-key="stk_static_cats">
          ${staticCats.map((c) => `
            <button type="button" class="mf-media-filter-chip ${activeStaticCat === c.id ? 'is-active' : ''}" data-static-cat="${this.esc(c.id)}">
              ${this.esc(c.label)}
            </button>
          `).join('')}
        </div>
        ${(activeStaticCat === 'all' || activeStaticCat === 'doodle') ? `
          <div class="mf-sticker-doodle-section mb-2">
            <div class="d-flex align-items-center justify-content-between mb-1">
              <span class="small fw-semibold text-secondary">Doodle &amp; Cutout (${savedDoodles.length})</span>
              <button id="btnStaticCreateDoodle" type="button" class="btn btn-xs btn-outline-info px-2 py-0">+ Gambar Baru</button>
            </div>
            ${savedDoodles.length === 0 ? `
              <div class="small text-secondary py-2 px-2 rounded border border-secondary border-opacity-25 d-flex align-items-center justify-content-between">
                <span>Belum ada gambar doodle tersimpan.</span>
                <button id="btnStaticEmptyDraw" type="button" class="btn btn-xs mf-btn-accent fw-semibold px-2">Buat Doodle</button>
              </div>
            ` : `
              <div class="mf-sticker-grid-4">
                ${savedDoodles.map((d) => `
                  <button type="button" class="mf-sticker-anim-tile mf-sticker-static-tile" data-add-saved-doodle="${this.esc(d.id)}" aria-label="${this.esc(d.name)}">
                    <div class="mf-sticker-anim-stage">
                      <img class="mf-animated-sticker-img" src="${this.esc(d.thumbUrl || d.url)}" alt="${this.esc(d.name)}" loading="eager" decoding="async" />
                    </div>
                    <div class="mf-sticker-tile-label">${this.esc(d.name)}</div>
                  </button>
                `).join('')}
              </div>
            `}
          </div>
        ` : ''}
        ${activeStaticCat !== 'doodle' ? (
          filteredStickers.length === 0 ? `
            <div class="text-center py-3 small text-secondary">Tidak ada stiker statis yang cocok.</div>
          ` : `
            <div class="mf-sticker-grid-4">
              ${filteredStickers.map((s) => `
                <div role="button" tabindex="0" class="mf-sticker-anim-tile mf-sticker-static-tile" data-add-sticker="${this.esc(s.id)}" aria-label="${this.esc(s.label)}">
                  <div class="mf-sticker-anim-stage">
                    ${s.badge
                      ? `<span class="badge px-2 py-1 border" style="background:rgba(11,14,20,0.92);border-color:${this.esc(s.color || '#FF1744')} !important;color:#fff;font-size:0.72rem;letter-spacing:0.04em;"><span style="color:${this.esc(s.color || '#FF1744')};">●</span> ${this.esc(s.badge)}</span>`
                      : `<span class="mf-sticker-box">${s.emoji}</span>`}
                    ${this._renderTileOverlaysHtml('sticker', s.id, { isPro: s.isPro })}
                  </div>
                  <div class="mf-sticker-tile-label">${this.esc(s.label)}</div>
                </div>
              `).join('')}
            </div>
          `
        ) : ''}
      `;
    }

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
        <div class="d-flex flex-nowrap align-items-center gap-1 overflow-x-auto mf-hscroll-tabs" data-scroll-key="stk_main_tabs">
          <button type="button" class="mf-media-filter-chip flex-shrink-0 ${activeTab === 'noto' ? 'is-active' : ''}" data-sticker-tab="noto">
            <i class="bi bi-emoji-laughing me-1"></i>Emoji Gerak
          </button>
          <button type="button" class="mf-media-filter-chip flex-shrink-0 ${activeTab === 'gif' ? 'is-active' : ''}" data-sticker-tab="gif">
            <i class="bi bi-filetype-gif me-1"></i>Stiker GIF
          </button>
          <button type="button" class="mf-media-filter-chip flex-shrink-0 ${activeTab === 'static' ? 'is-active' : ''}" data-sticker-tab="static">
            <i class="bi bi-stars me-1"></i>Stiker &amp; Doodle
          </button>
        </div>
        <button id="btnStkOpenDraw" type="button" class="btn btn-xs btn-outline-warning flex-shrink-0 px-2 py-1"><i class="bi bi-brush me-1"></i>Doodle</button>
      </div>
      ${contentHtml}
    `);

    if (preservedFocus) {
      const targetInp = body.querySelector(`#${preservedFocus.id}`);
      if (targetInp) {
        targetInp.focus();
        try {
          if (typeof preservedFocus.start === 'number') {
            targetInp.setSelectionRange(preservedFocus.start, preservedFocus.end ?? preservedFocus.start);
          }
        } catch {}
      }
    }

    body.querySelectorAll('img.mf-animated-sticker-img').forEach((imgEl) => {
      imgEl.addEventListener('error', () => {
        const fb = imgEl.dataset.fallbackSrc;
        if (fb && !imgEl.dataset.triedFallback && fb !== imgEl.src) {
          imgEl.dataset.triedFallback = '1';
          imgEl.src = fb;
          return;
        }
        const emojiChar = imgEl.dataset.emojiChar;
        if (emojiChar && imgEl.parentElement) {
          imgEl.style.display = 'none';
          if (!imgEl.parentElement.querySelector('.mf-sticker-fallback-emoji')) {
            const span = document.createElement('span');
            span.className = 'mf-sticker-fallback-emoji';
            span.textContent = emojiChar;
            imgEl.parentElement.appendChild(span);
          }
        } else if (imgEl.dataset.gifFallback === '1' && imgEl.parentElement) {
          imgEl.style.display = 'none';
          if (!imgEl.parentElement.querySelector('.mf-sticker-fallback-gif')) {
            const span = document.createElement('span');
            span.className = 'mf-sticker-fallback-gif';
            span.innerHTML = '<i class="bi bi-filetype-gif"></i><span>GIF</span>';
            imgEl.parentElement.appendChild(span);
          }
        }
      });
    });

    body.querySelectorAll('[data-sticker-tab]').forEach((btn) => {
      btn.onclick = () => {
        const nextTab = btn.dataset.stickerTab || 'noto';
        if (this.stickerModeTab !== nextTab) {
          this.stickerModeTab = nextTab;
          this.renderStickersPanel();
          this.ensureInitialStickersLoaded();
        }
      };
    });

    const openDraw = () => {
      this.app.hideOpenSheets();
      this.app.openDrawModal();
    };
    body.querySelector('#btnStkOpenDraw')?.addEventListener('click', openDraw);

    if (activeTab === 'noto' && stk) {
      const notoInput = body.querySelector('#inpNotoStickerQuery');
      body.querySelector('#frmNotoStickerSearch')?.addEventListener('submit', (e) => {
        e.preventDefault();
        stk.noto.query = (notoInput?.value || '').trim();
        stk.noto.visibleLimit = 36;
        this.renderStickersPanel();
      });
      notoInput?.addEventListener('input', () => {
        stk.noto.query = notoInput.value;
        stk.noto.visibleLimit = 36;
        this.renderStickersPanel();
      });
      body.querySelector('#btnClearNotoQuery')?.addEventListener('click', () => {
        stk.noto.query = '';
        stk.noto.visibleLimit = 36;
        this.renderStickersPanel();
      });
      body.querySelectorAll('[data-noto-cat]').forEach((btn) => {
        btn.onclick = () => {
          stk.noto.category = btn.dataset.notoCat || 'all';
          stk.noto.visibleLimit = 36;
          this.renderStickersPanel();
        };
      });
      body.querySelector('#btnRetryNotoStickers')?.addEventListener('click', () => {
        stk.noto.error = '';
        stk.ensureNotoLoaded(true);
      });
      body.querySelector('#btnNotoLoadMore')?.addEventListener('click', () => {
        stk.noto.visibleLimit = (stk.noto.visibleLimit || 36) + 36;
        this.renderStickersPanel();
      });
      body.querySelectorAll('[data-add-noto-sticker]').forEach((btn) => {
        btn.onclick = () => {
          const item = stk.noto.items.find((x) => x.id === btn.dataset.addNotoSticker);
          if (item) this.app.insertAnimatedSticker(item);
        };
      });
    } else if (activeTab === 'gif' && stk) {
      const gifInput = body.querySelector('#inpGifStickerQuery');
      body.querySelector('#frmGifStickerSearch')?.addEventListener('submit', (e) => {
        e.preventDefault();
        stk.searchOpenverseGifs((gifInput?.value || '').trim(), { page: 1 });
      });
      body.querySelector('#btnClearGifQuery')?.addEventListener('click', () => {
        stk.searchOpenverseGifs('', { page: 1 });
      });
      body.querySelectorAll('[data-gif-quick-q]').forEach((btn) => {
        btn.onclick = () => {
          stk.searchOpenverseGifs(btn.dataset.gifQuickQ || '', { page: 1 });
        };
      });
      body.querySelector('#btnRetryGifStickers')?.addEventListener('click', () => {
        stk.searchOpenverseGifs(stk.gif.query || '', { page: 1 });
      });
      body.querySelector('#btnGifLoadMore')?.addEventListener('click', () => {
        stk.searchOpenverseGifs(stk.gif.query || '', { page: (stk.gif.page || 1) + 1, append: true });
      });
      body.querySelectorAll('[data-add-gif-sticker]').forEach((btn) => {
        btn.onclick = () => {
          const item = stk.gif.items.find((x) => x.id === btn.dataset.addGifSticker);
          if (item) this.app.insertAnimatedSticker(item);
        };
      });
    } else {
      const staticInput = body.querySelector('#inpStaticStickerQuery');
      body.querySelector('#frmStaticStickerSearch')?.addEventListener('submit', (e) => {
        e.preventDefault();
        this.staticStickerQuery = (staticInput?.value || '').trim();
        this.renderStickersPanel();
      });
      staticInput?.addEventListener('input', () => {
        this.staticStickerQuery = staticInput.value;
        this.renderStickersPanel();
      });
      body.querySelector('#btnClearStaticQuery')?.addEventListener('click', () => {
        this.staticStickerQuery = '';
        this.renderStickersPanel();
      });
      body.querySelectorAll('[data-static-cat]').forEach((btn) => {
        btn.onclick = () => {
          this.activeStaticStickerCat = btn.dataset.staticCat || 'all';
          this.renderStickersPanel();
        };
      });
      body.querySelector('#btnStaticCreateDoodle')?.addEventListener('click', openDraw);
      body.querySelector('#btnStaticEmptyDraw')?.addEventListener('click', openDraw);
      body.querySelectorAll('[data-add-saved-doodle]').forEach((btn) => {
        btn.onclick = () => {
          const media = (this.app?.mediaItems || []).find((m) => m && m.id === btn.dataset.addSavedDoodle);
          if (media) this.app.insertSavedDoodleToTimeline(media);
        };
      });
      this._bindFavoriteButtons(body, () => this.renderStickersPanel());
      body.querySelectorAll('[data-add-sticker]').forEach((btn) => {
        const triggerInsert = (e) => {
          if (e.target.closest('.mf-tile-fav-btn')) return;
          const sticker = STICKER_PACK.find((s) => s.id === btn.dataset.addSticker);
          if (sticker) this.app.insertSticker(sticker);
        };
        btn.onclick = triggerInsert;
        btn.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerInsert(e);
          }
        };
      });
    }
  }

  ensureInitialOpenverseAudioLoaded() {
    const ov = this.app?.openverseAudio;
    if (!ov) return;
    if (this.activeAudioHubTab === 'music' && this.activeMusicSubTab === 'browse') {
      const catState = ov.catalog.musik;
      if (catState.items.length === 0 && !catState.loading && !catState.error) {
        ov.search('musik', catState.query || '', { page: 1 });
      }
    } else if (this.activeAudioHubTab === 'sfx' && this.activeEffectSubTab === 'online') {
      const catState = ov.catalog.effect;
      if (catState.items.length === 0 && !catState.loading && !catState.error) {
        ov.search('effect', catState.query || '', { page: 1 });
      }
    }
  }

  _applyAudioMarquee(container) {
    if (!container || typeof requestAnimationFrame !== 'function') return;
    const measure = () => {
      container.querySelectorAll('.mf-ov-marquee-viewport').forEach((vp) => {
        const txt = vp.querySelector('.mf-ov-marquee-text');
        if (!txt) return;
        const wrapW = vp.clientWidth || 0;
        const textW = txt.scrollWidth || 0;
        const overflow = textW - wrapW;
        if (wrapW > 0 && overflow > 2) {
          const shift = Math.ceil(overflow + 6);
          const durSec = Math.max(5.5, Math.min(16, (shift + 45) / 28)).toFixed(2);
          txt.style.setProperty('--mf-marquee-dist', `-${shift}px`);
          txt.style.setProperty('--mf-marquee-dur', `${durSec}s`);
          txt.classList.add('is-marquee');
        } else {
          txt.classList.remove('is-marquee');
          txt.style.removeProperty('--mf-marquee-dist');
        }
      });
    };
    requestAnimationFrame(measure);
    setTimeout(measure, 220);
    const sheetEl = document.getElementById('sheetAudioTools');
    if (sheetEl && !sheetEl.dataset.marqueeBound) {
      sheetEl.dataset.marqueeBound = '1';
      sheetEl.addEventListener('shown.bs.offcanvas', () => measure());
    }
  }

  _renderOpenverseTrackListHtml(ov, catKey, items, { emptyText = 'Belum ada hasil audio.' } = {}) {
    if (!Array.isArray(items) || items.length === 0) {
      return `<div class="text-center text-secondary small py-3">${this.esc(emptyText)}</div>`;
    }
    return `
      <div class="d-flex flex-column gap-2">
        ${items.map((track, idx) => {
          const trackKey = ov.getTrackKey(track, catKey);
          const isDl = ov.isDownloading(trackKey);
          const dlPct = ov.getDownloadProgress(trackKey);
          const isPlaying = ov.playingKey === trackKey;
          const isSaved = Boolean(track.downloaded);
          const durText = track.durationMs > 0 ? formatAudioDurationClock(track.durationMs) : '--:--';
          const licText = track.license || 'CC';
          const creatorText = track.creator || 'Audio Creator';
          const subMeta = [
            durText,
            licText,
            track.tagsText || creatorText
          ].filter(Boolean).join(' · ');

          return `
            <div class="mf-sfx-tile mf-ov-track-card ${isPlaying ? 'is-playing' : ''}">
              <div class="mf-ov-track-meta">
                <div class="mf-sfx-tile-title d-flex align-items-center gap-1">
                  <i class="bi ${catKey === 'effect' ? 'bi-soundwave text-info' : 'bi-music-note-beamed text-warning'} flex-shrink-0"></i>
                  <div class="mf-ov-marquee-viewport">
                    <span class="mf-ov-marquee-text">${this.esc(track.title || (catKey === 'effect' ? 'Sound Effect' : 'Musik'))}</span>
                  </div>
                </div>
                <div class="mf-sfx-tile-dur d-flex align-items-center">
                  <div class="mf-ov-marquee-viewport">
                    <span class="mf-ov-marquee-text">${this.esc(subMeta)}</span>
                  </div>
                </div>
                ${isDl ? `
                  <div class="d-flex align-items-center gap-1 mt-1">
                    <span class="spinner-border spinner-border-sm text-info flex-shrink-0" style="width:11px;height:11px;" aria-hidden="true"></span>
                    <span class="text-info text-truncate" style="font-size:0.65rem;">Mengunduh ke ${catKey === 'effect' ? 'Effect' : 'Musik'}... ${dlPct ?? 0}%</span>
                  </div>
                ` : isSaved ? `
                  <div class="mt-1 d-flex align-items-center gap-1">
                    <span class="badge bg-success-subtle text-success" style="font-size:0.58rem;"><i class="bi bi-check-circle-fill me-1"></i>Tersimpan</span>
                  </div>
                ` : ''}
              </div>
              <div class="mf-ov-track-actions">
                <button type="button" class="btn btn-xs ${isPlaying ? 'btn-warning text-dark' : 'btn-outline-light'} mf-sfx-act-btn" data-ov-play="${idx}" data-ov-cat="${catKey}" aria-label="${isPlaying ? 'Stop' : 'Unduh dan Putar'}" ${isDl ? 'disabled' : ''}>
                  ${isDl
                    ? '<span class="spinner-border spinner-border-sm" style="width:12px;height:12px;"></span>'
                    : `<i class="bi ${isPlaying ? 'bi-stop-fill' : 'bi-play-fill'}"></i>`}
                </button>
                <button type="button" class="btn btn-xs mf-btn-accent mf-sfx-act-btn" data-ov-add="${idx}" data-ov-cat="${catKey}" aria-label="Tambah ke Timeline" ${isDl ? 'disabled' : ''}>
                  <i class="bi bi-plus-lg"></i>
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  _renderDownloadedAudioListHtml(ov, catKey) {
    const dl = ov.downloaded || { musik: [], effect: [] };
    const list = catKey === 'effect' ? (dl.effect || []) : (dl.musik || []);
    const folderPath = catKey === 'effect'
      ? (dl.effectFolder || 'Documents/Lukris/Audio/Effect')
      : (dl.musikFolder || 'Documents/Lukris/Audio/Musik');

    return `
      <div class="d-flex align-items-center justify-content-between gap-2 mb-2 px-2 py-1 rounded border border-secondary-subtle mf-ov-folder-banner">
        <span class="text-truncate small text-secondary" style="font-size:0.7rem;">
          <i class="bi bi-folder2-open me-1 text-info"></i>${this.esc(folderPath)}
        </span>
        <button id="btnAudRefreshDownloaded" type="button" class="btn btn-xs btn-outline-info py-0 px-2 flex-shrink-0">
          <i class="bi bi-arrow-clockwise me-1"></i>Segarkan
        </button>
      </div>
      ${list.length === 0 ? `
        <div class="text-center py-3 px-2 rounded border border-secondary-subtle mf-ov-empty-box">
          <i class="bi bi-cloud-arrow-down fs-4 text-secondary d-block mb-1"></i>
          <div class="small fw-semibold">Belum ada file ${catKey === 'effect' ? 'Effect' : 'Musik'} terunduh</div>
          <div class="mf-helper-text">Klik tombol Play atau + pada tab ${catKey === 'effect' ? 'Effect' : 'Musik'} untuk mengunduh ke ${this.esc(folderPath)}.</div>
        </div>
      ` : `
        <div class="d-flex flex-column gap-2">
          ${list.map((item, idx) => {
            const trackKey = ov.getTrackKey(item, catKey);
            const isPlaying = ov.playingKey === trackKey;
            const durText = item.durationMs > 0 ? formatAudioDurationClock(item.durationMs) : '--:--';
            const sizeText = item.sizeBytes > 0 ? formatBytes(item.sizeBytes) : '';
            const titleText = item.displayTitle || item.title || item.name || 'Audio';
            const metaText = [durText, sizeText, item.license || 'LOCAL'].filter(Boolean).join(' · ');
            return `
              <div class="mf-sfx-tile mf-ov-track-card has-3-actions ${isPlaying ? 'is-playing' : ''}">
                <div class="mf-ov-track-meta">
                  <div class="mf-sfx-tile-title d-flex align-items-center gap-1">
                    <i class="bi ${catKey === 'effect' ? 'bi-soundwave text-info' : 'bi-music-note-beamed text-warning'} flex-shrink-0"></i>
                    <div class="mf-ov-marquee-viewport">
                      <span class="mf-ov-marquee-text">${this.esc(titleText)}</span>
                    </div>
                  </div>
                  <div class="mf-sfx-tile-dur d-flex align-items-center">
                    <div class="mf-ov-marquee-viewport">
                      <span class="mf-ov-marquee-text">${this.esc(metaText)}</span>
                    </div>
                  </div>
                </div>
                <div class="mf-ov-track-actions">
                  <button type="button" class="btn btn-xs ${isPlaying ? 'btn-warning text-dark' : 'btn-outline-light'} mf-sfx-act-btn" data-dl-play="${idx}" data-dl-cat="${catKey}" aria-label="${isPlaying ? 'Stop' : 'Putar'}">
                    <i class="bi ${isPlaying ? 'bi-stop-fill' : 'bi-play-fill'}"></i>
                  </button>
                  <button type="button" class="btn btn-xs mf-btn-accent mf-sfx-act-btn" data-dl-add="${idx}" data-dl-cat="${catKey}" aria-label="Tambah ke Timeline">
                    <i class="bi bi-plus-lg"></i>
                  </button>
                  <button type="button" class="btn btn-xs btn-outline-danger mf-sfx-act-btn" data-dl-del="${idx}" data-dl-cat="${catKey}" aria-label="Hapus Unduhan">
                    <i class="bi bi-trash3"></i>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;
  }

  renderAudioToolsPanel() {
    const body = document.getElementById('audioToolsBody');
    if (!body) return;
    const prevActive = document.activeElement;
    const preservedFocus = (prevActive && body.contains(prevActive) && (prevActive.id === 'inpOpenverseMusicQuery' || prevActive.id === 'inpOpenverseEffectQuery'))
      ? { id: prevActive.id, start: prevActive.selectionStart, end: prevActive.selectionEnd }
      : null;
    const vo = this.app.voiceoverState || { recording: false, elapsedSec: 0, statusText: 'Tap Mic to record voiceover at playhead' };
    const sel = this.app.getSelectedLayer();
    const canExtract = sel?.type === 'video' || this.app.project.layers.some((l) => l.type === 'video');
    const canBeatLayer = this.app.project.layers.find((l) => (l.id === sel?.id || true) && (l.type === 'audio' || l.type === 'video') && l.mediaId);
    const ov = this.app.openverseAudio;
    const dlCounts = {
      musik: ov?.downloaded?.musik?.length || 0,
      effect: ov?.downloaded?.effect?.length || 0
    };
    const totalDlCount = dlCounts.musik + dlCounts.effect;

    const musicMoodChips = [
      { q: 'ambient', label: 'Ambient' },
      { q: 'cinematic', label: 'Cinematic' },
      { q: 'lofi', label: 'Lo-Fi' },
      { q: 'electronic', label: 'Electronic' },
      { q: 'acoustic', label: 'Acoustic' },
      { q: 'piano', label: 'Piano' },
      { q: 'hip hop', label: 'Beat' }
    ];
    const effectTagChips = [
      { q: 'whoosh', label: 'Whoosh' },
      { q: 'impact', label: 'Impact' },
      { q: 'rain', label: 'Rain' },
      { q: 'click', label: 'UI Click' },
      { q: 'explosion', label: 'Explosion' },
      { q: 'nature', label: 'Nature' },
      { q: 'bell', label: 'Bell' }
    ];

    const sfxCats = [
      { id: 'all', label: 'All' },
      { id: 'trans', label: 'Transition' },
      { id: 'ui', label: 'UI / Pop' },
      { id: 'impact', label: 'Impact' },
      { id: 'retro', label: 'Retro' }
    ];
    const visibleSfx = this.activeSfxCat === 'all'
      ? SFX_PACK
      : SFX_PACK.filter((s) => s.cat === this.activeSfxCat);

    const musikState = ov?.catalog?.musik || { query: '', licenseFilter: 'all', items: [], loading: false, error: '', hasMore: false };
    const effectState = ov?.catalog?.effect || { query: '', licenseFilter: 'all', items: [], loading: false, error: '', hasMore: false };

    let tabBodyHtml = '';
    if (this.activeAudioHubTab === 'music') {
      tabBodyHtml = `
        <div class="d-flex flex-nowrap align-items-center gap-1 overflow-x-auto mf-hscroll-tabs mb-2 pb-1" data-scroll-key="aud_music_subtabs">
          <button type="button" class="mf-media-filter-chip flex-shrink-0 ${this.activeMusicSubTab === 'browse' ? 'is-active' : ''}" data-music-sub="browse">
            <i class="bi bi-globe2 me-1"></i>Musik Online
          </button>
          <button type="button" class="mf-media-filter-chip flex-shrink-0 ${this.activeMusicSubTab === 'downloaded' ? 'is-active' : ''}" data-music-sub="downloaded">
            <i class="bi bi-folder-check me-1"></i>Terdownload (${totalDlCount})
          </button>
        </div>

        ${this.activeMusicSubTab === 'downloaded' ? `
          <div class="d-flex flex-nowrap align-items-center gap-1 mb-2">
            <button type="button" class="mf-media-filter-chip ${this.activeDownloadedCat === 'musik' ? 'is-active' : ''}" data-dl-cat-tab="musik">
              <i class="bi bi-music-note-beamed me-1"></i>Musik (${dlCounts.musik})
            </button>
            <button type="button" class="mf-media-filter-chip ${this.activeDownloadedCat === 'effect' ? 'is-active' : ''}" data-dl-cat-tab="effect">
              <i class="bi bi-soundwave me-1"></i>Effect (${dlCounts.effect})
            </button>
          </div>
          ${this._renderDownloadedAudioListHtml(ov, this.activeDownloadedCat)}
        ` : `
          <form id="frmOpenverseMusicSearch" class="d-flex align-items-center gap-1 mb-2">
            <div class="input-group input-group-sm flex-grow-1">
              <span class="input-group-text"><i class="bi bi-search"></i></span>
              <input id="inpOpenverseMusicQuery" type="search" class="form-control form-control-sm" placeholder="Cari musik gratis (misal: cinematic, lofi)..." value="${this.esc(musikState.draftQuery ?? musikState.query ?? '')}" />
            </div>
            <button type="submit" class="btn btn-sm mf-btn-accent fw-semibold px-3 flex-shrink-0">Cari</button>
          </form>
          <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
            <div class="mf-cat-scroll flex-grow-1 pb-1" data-scroll-key="aud_music_moods">
              ${musicMoodChips.map((c) => `
                <button type="button" class="mf-media-filter-chip ${musikState.query.toLowerCase() === c.q ? 'is-active' : ''}" data-ov-quick-q="${c.q}" data-ov-quick-cat="musik">${c.label}</button>
              `).join('')}
            </div>
            <button type="button" class="btn btn-xs ${musikState.licenseFilter === 'cc0' ? 'btn-success' : 'btn-outline-secondary'} flex-shrink-0 py-1 px-2" data-ov-cc0-toggle="musik" title="Filter hanya lisensi CC0 Public Domain">
              CC0
            </button>
          </div>
          ${musikState.loading && musikState.items.length === 0 ? `
            <div class="text-center py-4 small text-info">
              <span class="spinner-border spinner-border-sm me-2"></span>Memuat daftar musik...
            </div>
          ` : musikState.error && musikState.items.length === 0 ? `
            <div class="text-center py-3 small text-warning">
              <div class="mb-2">${this.esc(musikState.error)}</div>
              <button id="btnRetryOvMusik" type="button" class="btn btn-xs btn-outline-info">Coba Lagi</button>
            </div>
          ` : `
            ${this._renderOpenverseTrackListHtml(ov, 'musik', musikState.items, { emptyText: 'Ketik kata kunci musik di atas untuk mencari.' })}
            ${musikState.hasMore ? `
              <div class="text-center mt-2">
                <button type="button" class="btn btn-xs btn-outline-info px-3 py-1" data-ov-more="musik" ${musikState.loading ? 'disabled' : ''}>
                  ${musikState.loading ? 'Memuat...' : 'Muat Lebih Banyak'}
                </button>
              </div>
            ` : ''}
          `}
        `}
      `;
    } else if (this.activeAudioHubTab === 'sfx') {
      tabBodyHtml = `
        <div class="d-flex flex-nowrap align-items-center justify-content-between gap-1 mb-2 pb-1">
          <div class="d-flex flex-nowrap gap-1 overflow-x-auto mf-hscroll-tabs" data-scroll-key="aud_sfx_subtabs">
            <button type="button" class="mf-media-filter-chip flex-shrink-0 ${this.activeEffectSubTab === 'online' ? 'is-active' : ''}" data-sfx-sub="online">
              <i class="bi bi-cloud-download me-1"></i>Effect Online
            </button>
            <button type="button" class="mf-media-filter-chip flex-shrink-0 ${this.activeEffectSubTab === 'offline' ? 'is-active' : ''}" data-sfx-sub="offline">
              <i class="bi bi-lightning-charge me-1"></i>SFX Bawaan (Offline)
            </button>
          </div>
          <button id="btnJumpEffectDownloads" type="button" class="btn btn-xs btn-outline-info flex-shrink-0 py-1 px-2" title="Lihat daftar Effect yang sudah terunduh">
            <i class="bi bi-folder-check me-1"></i>${dlCounts.effect}
          </button>
        </div>

        ${this.activeEffectSubTab === 'online' ? `
          <form id="frmOpenverseEffectSearch" class="d-flex align-items-center gap-1 mb-2">
            <div class="input-group input-group-sm flex-grow-1">
              <span class="input-group-text"><i class="bi bi-search"></i></span>
              <input id="inpOpenverseEffectQuery" type="search" class="form-control form-control-sm" placeholder="Cari sound effect (whoosh, rain, impact)..." value="${this.esc(effectState.draftQuery ?? effectState.query ?? '')}" />
            </div>
            <button type="submit" class="btn btn-sm mf-btn-accent fw-semibold px-3 flex-shrink-0">Cari</button>
          </form>
          <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
            <div class="mf-cat-scroll flex-grow-1 pb-1" data-scroll-key="aud_effect_tags">
              ${effectTagChips.map((c) => `
                <button type="button" class="mf-media-filter-chip ${effectState.query.toLowerCase() === c.q ? 'is-active' : ''}" data-ov-quick-q="${c.q}" data-ov-quick-cat="effect">${c.label}</button>
              `).join('')}
            </div>
            <button type="button" class="btn btn-xs ${effectState.licenseFilter === 'cc0' ? 'btn-success' : 'btn-outline-secondary'} flex-shrink-0 py-1 px-2" data-ov-cc0-toggle="effect" title="Filter hanya lisensi CC0 Public Domain">
              CC0
            </button>
          </div>
          ${effectState.loading && effectState.items.length === 0 ? `
            <div class="text-center py-4 small text-info">
              <span class="spinner-border spinner-border-sm me-2"></span>Memuat daftar sound effect...
            </div>
          ` : effectState.error && effectState.items.length === 0 ? `
            <div class="text-center py-3 small text-warning">
              <div class="mb-2">${this.esc(effectState.error)}</div>
              <button id="btnRetryOvEffect" type="button" class="btn btn-xs btn-outline-info">Coba Lagi</button>
            </div>
          ` : `
            ${this._renderOpenverseTrackListHtml(ov, 'effect', effectState.items, { emptyText: 'Ketik kata kunci efek suara di atas untuk mencari.' })}
            ${effectState.hasMore ? `
              <div class="text-center mt-2">
                <button type="button" class="btn btn-xs btn-outline-info px-3 py-1" data-ov-more="effect" ${effectState.loading ? 'disabled' : ''}>
                  ${effectState.loading ? 'Memuat...' : 'Muat Lebih Banyak'}
                </button>
              </div>
            ` : ''}
          `}
        ` : `
          <div class="mf-cat-scroll mb-2 pb-1" data-scroll-key="aud_sfx_cats">
            ${sfxCats.map((c) => `
              <button type="button" class="mf-media-filter-chip ${this.activeSfxCat === c.id ? 'is-active' : ''}" data-sfx-cat="${c.id}">${c.label}</button>
            `).join('')}
          </div>
          <div class="d-flex flex-column gap-2">
            ${visibleSfx.map((s) => `
              <div class="mf-sfx-tile mf-ov-track-card">
                <div class="mf-ov-track-meta">
                  <div class="mf-sfx-tile-title d-flex align-items-center gap-1">
                    <i class="bi ${s.icon} flex-shrink-0" style="color:${s.color};"></i>
                    <div class="mf-ov-marquee-viewport">
                      <span class="mf-ov-marquee-text">${this.esc(s.label)}</span>
                    </div>
                  </div>
                  <div class="mf-sfx-tile-dur">${(s.durMs / 1000).toFixed(2)}s WAV</div>
                </div>
                <div class="mf-ov-track-actions">
                  <button type="button" class="btn btn-xs btn-outline-light mf-sfx-act-btn" data-sfx-play="${s.id}" aria-label="Preview SFX"><i class="bi bi-volume-up"></i></button>
                  <button type="button" class="btn btn-xs mf-btn-accent mf-sfx-act-btn" data-sfx-add="${s.id}" aria-label="Add SFX"><i class="bi bi-plus-lg"></i></button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      `;
    } else if (this.activeAudioHubTab === 'voiceover') {
      tabBodyHtml = `
        <div class="text-center py-2">
          <div class="small text-info mb-2 fw-semibold">${this.esc(vo.statusText)}</div>
          <button id="btnVoToggle" type="button" class="mf-vo-rec-btn ${vo.recording ? 'recording' : ''}" aria-label="Toggle Voiceover Recording">
            <i class="bi ${vo.recording ? 'bi-stop-fill' : 'bi-mic-fill'}"></i>
          </button>
          <div class="mt-2 font-monospace small ${vo.recording ? 'text-danger fw-bold' : 'text-secondary'}">${vo.recording ? `REC 00:${String(vo.elapsedSec || 0).padStart(2, '0')}` : '44.1kHz WAV Mono'}</div>
        </div>
      `;
    } else {
      tabBodyHtml = `
        <div class="row g-2 py-2">
          <div class="col-12 col-sm-4">
            <button id="btnAudHubDevice" type="button" class="btn mf-audio-action-tile w-100 d-flex flex-column align-items-center justify-content-center gap-1">
              <i class="bi bi-upload fs-4 text-warning"></i>
              <span class="small fw-semibold">Upload dari Device</span>
              <span class="mf-helper-text">MP3, WAV, M4A</span>
            </button>
          </div>
          <div class="col-6 col-sm-4">
            <button id="btnAudHubExtract" type="button" class="btn mf-audio-action-tile w-100 d-flex flex-column align-items-center justify-content-center gap-1" ${canExtract ? '' : 'disabled'}>
              <i class="bi bi-file-earmark-music fs-4 text-info"></i>
              <span class="small fw-semibold">Extract Audio</span>
              <span class="mf-helper-text">Separate lane</span>
            </button>
          </div>
          <div class="col-6 col-sm-4">
            <button id="btnAudHubAutoBeats" type="button" class="btn mf-audio-action-tile w-100 d-flex flex-column align-items-center justify-content-center gap-1" ${canBeatLayer ? '' : 'disabled'}>
              <i class="bi bi-activity fs-4 text-success"></i>
              <span class="small fw-semibold">Auto Beats</span>
              <span class="mf-helper-text">Detect peaks</span>
            </button>
          </div>
        </div>
        <div class="mf-settings-group d-flex align-items-center justify-content-between gap-2">
          <div class="flex-grow-1">
            ${this._sliderHeadHtml({
              labelHtml: `Beat Sensitivity (<span id="lblBeatSens">${Math.round((this.beatSensitivity || 0.55) * 100)}%</span>)`,
              infoTitle: 'Beat Sensitivity',
              infoText: 'Mengatur kepekaan deteksi hentakan irama musik saat menandai beat otomatis.'
            })}
            <input id="rngBeatSensitivity" type="range" min="0.2" max="0.95" step="0.05" class="form-range" value="${this.beatSensitivity || 0.55}" />
          </div>
          <button id="btnAudHubClearBeats" type="button" class="btn btn-xs btn-outline-danger py-1 px-2 flex-shrink-0" ${(this.app.project.beatMarkers?.length || 0) ? '' : 'disabled'}>
            Clear (${this.app.project.beatMarkers?.length || 0})
          </button>
        </div>
      `;
    }

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex flex-nowrap gap-1 overflow-x-auto mf-hscroll-tabs mb-2 pb-1" data-scroll-key="aud_hub_tabs">
        <button type="button" class="mf-settings-tab-btn flex-shrink-0 ${this.activeAudioHubTab === 'music' ? 'is-active' : ''}" data-aud-tab="music">
          <i class="bi bi-music-note-beamed me-1"></i>Musik
        </button>
        <button type="button" class="mf-settings-tab-btn flex-shrink-0 ${this.activeAudioHubTab === 'sfx' ? 'is-active' : ''}" data-aud-tab="sfx">
          <i class="bi bi-soundwave me-1"></i>Effect
        </button>
        <button type="button" class="mf-settings-tab-btn flex-shrink-0 ${this.activeAudioHubTab === 'voiceover' ? 'is-active' : ''}" data-aud-tab="voiceover">
          <i class="bi bi-mic-fill me-1"></i>Rekam
        </button>
        <button type="button" class="mf-settings-tab-btn flex-shrink-0 ${this.activeAudioHubTab === 'import' ? 'is-active' : ''}" data-aud-tab="import">
          <i class="bi bi-upload me-1"></i>Upload dari Device
        </button>
      </div>

      ${tabBodyHtml}
    `);

    this._applyAudioMarquee(body);

    body.querySelectorAll('[data-aud-tab]').forEach((btn) => {
      btn.onclick = () => {
        this.activeAudioHubTab = btn.dataset.audTab;
        if (this.activeAudioHubTab === 'music' && this.activeMusicSubTab === 'downloaded') {
          ov?.refreshDownloadedList?.();
        }
        this.renderAudioToolsPanel();
        this.ensureInitialOpenverseAudioLoaded();
      };
    });

    body.querySelectorAll('[data-music-sub]').forEach((btn) => {
      btn.onclick = () => {
        this.activeMusicSubTab = btn.dataset.musicSub;
        if (this.activeMusicSubTab === 'downloaded') ov?.refreshDownloadedList?.();
        this.renderAudioToolsPanel();
        this.ensureInitialOpenverseAudioLoaded();
      };
    });

    body.querySelectorAll('[data-dl-cat-tab]').forEach((btn) => {
      btn.onclick = () => {
        this.activeDownloadedCat = btn.dataset.dlCatTab;
        ov?.refreshDownloadedList?.();
        this.renderAudioToolsPanel();
      };
    });

    body.querySelectorAll('[data-sfx-sub]').forEach((btn) => {
      btn.onclick = () => {
        this.activeEffectSubTab = btn.dataset.sfxSub;
        this.renderAudioToolsPanel();
        this.ensureInitialOpenverseAudioLoaded();
      };
    });

    body.querySelector('#btnJumpEffectDownloads')?.addEventListener('click', () => {
      this.activeAudioHubTab = 'music';
      this.activeMusicSubTab = 'downloaded';
      this.activeDownloadedCat = 'effect';
      ov?.refreshDownloadedList?.();
      this.renderAudioToolsPanel();
    });

    body.querySelector('#btnAudRefreshDownloaded')?.addEventListener('click', () => {
      ov?.refreshDownloadedList?.();
      this.renderAudioToolsPanel();
    });

    if (preservedFocus) {
      const nextInp = body.querySelector(`#${preservedFocus.id}`);
      if (nextInp) {
        nextInp.focus({ preventScroll: true });
        try {
          if (typeof preservedFocus.start === 'number' && typeof preservedFocus.end === 'number') {
            nextInp.setSelectionRange(preservedFocus.start, preservedFocus.end);
          }
        } catch {}
      }
    }

    body.querySelector('#inpOpenverseMusicQuery')?.addEventListener('input', (e) => {
      if (ov?.catalog?.musik) ov.catalog.musik.draftQuery = e.target.value;
    });

    body.querySelector('#inpOpenverseEffectQuery')?.addEventListener('input', (e) => {
      if (ov?.catalog?.effect) ov.catalog.effect.draftQuery = e.target.value;
    });

    body.querySelector('#frmOpenverseMusicSearch')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = body.querySelector('#inpOpenverseMusicQuery')?.value || '';
      if (ov?.catalog?.musik) ov.catalog.musik.draftQuery = q;
      ov?.search?.('musik', q, { page: 1 });
    });

    body.querySelector('#frmOpenverseEffectSearch')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = body.querySelector('#inpOpenverseEffectQuery')?.value || '';
      if (ov?.catalog?.effect) ov.catalog.effect.draftQuery = q;
      ov?.search?.('effect', q, { page: 1 });
    });

    body.querySelector('#btnRetryOvMusik')?.addEventListener('click', () => {
      ov?.search?.('musik', ov.catalog.musik.query || '', { page: 1 });
    });

    body.querySelector('#btnRetryOvEffect')?.addEventListener('click', () => {
      ov?.search?.('effect', ov.catalog.effect.query || '', { page: 1 });
    });

    body.querySelectorAll('[data-ov-quick-q]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.ovQuickCat;
        const q = btn.dataset.ovQuickQ;
        if (ov?.catalog?.[cat]) ov.catalog[cat].draftQuery = q;
        ov?.search?.(cat, q, { page: 1 });
      };
    });

    body.querySelectorAll('[data-ov-cc0-toggle]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.ovCc0Toggle;
        const cur = ov?.catalog?.[cat]?.licenseFilter || 'all';
        const next = cur === 'cc0' ? 'all' : 'cc0';
        ov?.search?.(cat, ov.catalog[cat]?.query || '', { page: 1, licenseFilter: next });
      };
    });

    body.querySelectorAll('[data-ov-more]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.ovMore;
        const st = ov?.catalog?.[cat];
        if (!st || st.loading) return;
        ov.search(cat, st.query, { page: (st.page || 1) + 1, append: true });
      };
    });

    body.querySelectorAll('[data-ov-play]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.ovCat;
        const idx = Number(btn.dataset.ovPlay);
        const track = ov?.catalog?.[cat]?.items?.[idx];
        if (track) ov.playTrack(track, cat);
      };
    });

    body.querySelectorAll('[data-ov-add]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.ovCat;
        const idx = Number(btn.dataset.ovAdd);
        const track = ov?.catalog?.[cat]?.items?.[idx];
        if (track) ov.addToTimeline(track, cat);
      };
    });

    body.querySelectorAll('[data-dl-play]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.dlCat;
        const idx = Number(btn.dataset.dlPlay);
        const list = cat === 'effect' ? ov?.downloaded?.effect : ov?.downloaded?.musik;
        const item = list?.[idx];
        if (item) ov.playTrack(item, cat);
      };
    });

    body.querySelectorAll('[data-dl-add]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.dlCat;
        const idx = Number(btn.dataset.dlAdd);
        const list = cat === 'effect' ? ov?.downloaded?.effect : ov?.downloaded?.musik;
        const item = list?.[idx];
        if (item) ov.addToTimeline(item, cat);
      };
    });

    body.querySelectorAll('[data-dl-del]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.dlCat;
        const idx = Number(btn.dataset.dlDel);
        const list = cat === 'effect' ? ov?.downloaded?.effect : ov?.downloaded?.musik;
        const item = list?.[idx];
        if (item) ov.deleteDownloaded(item, cat);
      };
    });

    body.querySelectorAll('[data-sfx-cat]').forEach((btn) => {
      btn.onclick = () => {
        this.activeSfxCat = btn.dataset.sfxCat;
        this.renderAudioToolsPanel();
      };
    });
    body.querySelectorAll('[data-sfx-play]').forEach((btn) => {
      btn.onclick = () => this.app.previewSfx(btn.dataset.sfxPlay);
    });
    body.querySelectorAll('[data-sfx-add]').forEach((btn) => {
      btn.onclick = () => this.app.insertSfx(btn.dataset.sfxAdd);
    });
    body.querySelector('#btnVoToggle')?.addEventListener('click', () => this.app.toggleVoiceoverRecord());
    body.querySelector('#btnAudHubDevice')?.addEventListener('click', () => {
      this.app.hideOpenSheets();
      this.app.triggerDeviceAudioPick('audio_at_playhead');
    });
    body.querySelector('#btnAudHubExtract')?.addEventListener('click', () => {
      if (!sel || sel.type !== 'video') {
        const firstVid = this.app.project.layers.find((l) => l.type === 'video');
        if (firstVid) this.app.selectedLayerId = firstVid.id;
      }
      this.app.detachAudioFromSelected();
      this.app.hideOpenSheets();
    });
    body.querySelector('#rngBeatSensitivity')?.addEventListener('input', (e) => {
      this.beatSensitivity = Number(e.target.value) || 0.55;
      const lbl = body.querySelector('#lblBeatSens');
      if (lbl) lbl.textContent = `${Math.round(this.beatSensitivity * 100)}%`;
    });
    body.querySelector('#btnAudHubClearBeats')?.addEventListener('click', () => {
      this.app.mutateProject(() => { this.app.project.beatMarkers = []; });
      this.renderAudioToolsPanel();
      this.app.showToast('Cleared beat markers');
    });
    body.querySelector('#btnAudHubAutoBeats')?.addEventListener('click', async () => {
      const target = (sel && (sel.type === 'audio' || sel.type === 'video') && sel.mediaId)
        ? sel
        : this.app.project.layers.find((l) => (l.type === 'audio' || l.type === 'video') && l.mediaId);
      if (target) {
        await this.app.autoDetectBeatsForLayer(target, this.beatSensitivity);
        this.app.hideOpenSheets();
      }
    });
  }

  ensureInitialStockMediaLoaded() {
    const px = this.app?.pixabayLibrary;
    if (!px) return;
    if (this.activeStockMediaTab === 'image' || this.activeStockMediaTab === 'video') {
      const catState = px.catalog[this.activeStockMediaTab];
      if (catState && catState.items.length === 0 && !catState.loading && !catState.error) {
        px.search(this.activeStockMediaTab, catState.query || '', {
          orientation: this.activeStockOrientation,
          subType: catState.subType || 'all',
          page: 1
        });
      }
    }
  }

  _renderPixabayMediaGridHtml(px, mediaType, orientation, items, { isDownloadedView = false } = {}) {
    const normOrient = normalizePixabayOrientation(orientation);
    const filtered = (Array.isArray(items) ? items : []).filter((it) => {
      if (!it) return false;
      if (it.width > 0 && it.height > 0) {
        return matchesPixabayOrientation(it.width, it.height, normOrient);
      }
      return true;
    });

    if (filtered.length === 0) {
      const orientText = normOrient === 'landscape'
        ? ' Landscape'
        : (normOrient === 'portrait' ? ' Portrait' : '');
      const emptyLabel = isDownloadedView
        ? `Belum ada ${mediaType === 'video' ? 'video' : 'gambar'}${orientText} yang diunduh.`
        : `Tidak ada ${mediaType === 'video' ? 'video' : 'gambar'}${orientText} ditemukan.`;
      return `<div class="text-center text-secondary small py-4 px-2 rounded border border-secondary-subtle mf-ov-empty-box">${this.esc(emptyLabel)}</div>`;
    }

    const isVideo = mediaType === 'video';
    return `
      <div class="mf-px-grid" data-px-grid-orient="${normOrient}">
        ${filtered.map((item, idx) => {
          const itemKey = px.getItemKey(item, mediaType);
          const isDl = px.isDownloading(itemKey);
          const dlPct = px.getDownloadProgress(itemKey);
          const isSaved = Boolean(isDownloadedView || item.downloaded);
          const resText = (item.width > 0 && item.height > 0) ? `${item.width}×${item.height}` : '';
          const durText = (isVideo && item.durationMs > 0) ? formatPixabayDuration(item.durationMs) : '';
          const typeLabel = isVideo ? (durText ? `VIDEO · ${durText}` : 'VIDEO') : 'GAMBAR';
          const titleText = item.displayTitle || item.title || item.name || (isVideo ? 'Video' : 'Gambar');
          const thumbSrc = item.thumbUrl || item.mediaItem?.thumbUrl || item.url || '';

          return `
            <div class="mf-px-card" data-px-card-idx="${idx}">
              <div class="mf-px-thumb-wrap">
                ${thumbSrc
                  ? `<img src="${this.esc(thumbSrc)}" class="mf-px-thumb-img" alt="${this.esc(titleText)}" loading="lazy" decoding="async" />`
                  : `<div class="w-100 h-100 d-flex align-items-center justify-content-center text-secondary"><i class="bi ${isVideo ? 'bi-film' : 'bi-image'} fs-3"></i></div>`}
                <span class="mf-px-badge-type">
                  <i class="bi ${isVideo ? 'bi-camera-video-fill text-info' : 'bi-image-fill text-warning'} me-1"></i>${this.esc(typeLabel)}
                </span>
                ${isSaved ? `<span class="mf-px-badge-saved" title="Tersimpan di perangkat"><i class="bi bi-check-lg"></i></span>` : ''}
                ${resText ? `<span class="mf-px-badge-res">${this.esc(resText)}</span>` : ''}
                ${isDl ? `
                  <div class="mf-px-dl-overlay">
                    <span class="spinner-border spinner-border-sm text-info" aria-hidden="true"></span>
                    <span>${dlPct ?? 0}%</span>
                  </div>
                ` : ''}
              </div>
              <div class="mf-px-card-foot">
                <div class="mf-px-card-title" title="${this.esc(titleText)}">${this.esc(titleText)}</div>
                <div class="mf-px-card-actions ${isDownloadedView ? 'has-3-btns' : ''}">
                  <button type="button" class="btn btn-xs btn-outline-light mf-px-act-btn" data-px-preview="${idx}" data-px-dl-view="${isDownloadedView ? '1' : '0'}" aria-label="Lihat ${this.esc(titleText)}">
                    <i class="bi bi-eye"></i><span>Lihat</span>
                  </button>
                  ${isSaved ? `
                    <button type="button" class="btn btn-xs mf-btn-accent mf-px-act-btn" data-px-use="${idx}" data-px-dl-view="${isDownloadedView ? '1' : '0'}" aria-label="Pakai ${this.esc(titleText)}" ${isDl ? 'disabled' : ''}>
                      <i class="bi bi-plus-lg"></i><span>Pakai</span>
                    </button>
                  ` : `
                    <button type="button" class="btn btn-xs btn-outline-info mf-px-act-btn" data-px-download="${idx}" aria-label="Unduh ${this.esc(titleText)}" ${isDl ? 'disabled' : ''}>
                      <i class="bi bi-download"></i><span>${isDl ? `${dlPct ?? 0}%` : 'Unduh'}</span>
                    </button>
                  `}
                  ${isDownloadedView ? `
                    <button type="button" class="btn btn-xs btn-outline-danger mf-px-act-btn px-2" data-px-del="${idx}" aria-label="Hapus Unduhan">
                      <i class="bi bi-trash3"></i>
                    </button>
                  ` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  renderStockMediaPanel() {
    const body = document.getElementById('stockMediaBody');
    if (!body) return;

    const prevActive = document.activeElement;
    const preservedFocus = (prevActive && body.contains(prevActive) && (
      prevActive.id === 'inpPixabayImageQuery' ||
      prevActive.id === 'inpPixabayVideoQuery' ||
      prevActive.id === 'inpPixabayApiKey'
    ))
      ? { id: prevActive.id, start: prevActive.selectionStart, end: prevActive.selectionEnd }
      : null;

    const px = this.app?.pixabayLibrary;
    if (!px) return;

    const dlCounts = {
      image: px.downloaded?.images?.length || 0,
      video: px.downloaded?.videos?.length || 0
    };
    const totalDlCount = dlCounts.image + dlCounts.video;

    const topicChips = [
      { q: 'nature', label: 'Alam' },
      { q: 'city', label: 'Kota' },
      { q: 'technology', label: 'Teknologi' },
      { q: 'abstract', label: 'Abstrak' },
      { q: 'sky', label: 'Langit' },
      { q: 'business', label: 'Bisnis' },
      { q: 'people', label: 'Orang' }
    ];

    const imageSubTypes = [
      { id: 'all', label: 'Semua' },
      { id: 'photo', label: 'Foto' },
      { id: 'illustration', label: 'Ilustrasi' },
      { id: 'vector', label: 'Vektor' }
    ];

    const videoSubTypes = [
      { id: 'all', label: 'Semua' },
      { id: 'film', label: 'Film' },
      { id: 'animation', label: 'Animasi' }
    ];

    const activeOrient = normalizePixabayOrientation(this.activeStockOrientation);
    const orientationSelectHtml = `
      <select id="selPixabayOrientation" class="form-select form-select-sm mf-px-orient-select flex-shrink-0" aria-label="Pilih Orientasi Media">
        <option value="all" ${activeOrient === 'all' ? 'selected' : ''}>Semua</option>
        <option value="portrait" ${activeOrient === 'portrait' ? 'selected' : ''}>Portrait</option>
        <option value="landscape" ${activeOrient === 'landscape' ? 'selected' : ''}>Landscape</option>
      </select>
    `;

    let tabBodyHtml = '';
    let renderedItems = [];

    if (this.activeStockMediaTab === 'downloaded') {
      const dlType = this.activeStockDownloadedTab === 'video' ? 'video' : 'image';
      const rawList = dlType === 'video' ? (px.downloaded?.videos || []) : (px.downloaded?.images || []);
      const folderPath = dlType === 'video'
        ? (px.downloaded?.videoFolder || 'Documents/Lukris/Media/Videos')
        : (px.downloaded?.imageFolder || 'Documents/Lukris/Media/Images');

      renderedItems = rawList.filter((it) => {
        if (!it) return false;
        if (it.width > 0 && it.height > 0) return matchesPixabayOrientation(it.width, it.height, activeOrient);
        return true;
      });

      tabBodyHtml = `
        <div class="d-flex flex-nowrap align-items-center justify-content-between gap-2 mb-2">
          <div class="d-flex flex-nowrap align-items-center gap-1">
            <button type="button" class="mf-media-filter-chip ${dlType === 'image' ? 'is-active' : ''}" data-px-dl-tab="image">
              <i class="bi bi-image me-1"></i>Gambar (${dlCounts.image})
            </button>
            <button type="button" class="mf-media-filter-chip ${dlType === 'video' ? 'is-active' : ''}" data-px-dl-tab="video">
              <i class="bi bi-camera-video me-1"></i>Video (${dlCounts.video})
            </button>
          </div>
          <div class="d-flex flex-nowrap align-items-center gap-1 flex-shrink-0">
            ${orientationSelectHtml}
            <button id="btnPxRefreshDownloaded" type="button" class="btn btn-xs btn-outline-info py-1 px-2 flex-shrink-0" title="Segarkan Unduhan">
              <i class="bi bi-arrow-clockwise"></i>
            </button>
          </div>
        </div>
        <div class="small text-secondary mb-2 text-truncate" style="font-size:0.7rem;">
          <i class="bi bi-folder2-open me-1 text-info"></i>${this.esc(folderPath)}
        </div>
        ${this._renderPixabayMediaGridHtml(px, dlType, activeOrient, renderedItems, { isDownloadedView: true })}
      `;
    } else {
      const mediaType = this.activeStockMediaTab === 'video' ? 'video' : 'image';
      const st = px.catalog[mediaType];
      if (st.orientation !== activeOrient) {
        st.orientation = activeOrient;
      }
      const queryInputId = mediaType === 'video' ? 'inpPixabayVideoQuery' : 'inpPixabayImageQuery';
      const formId = mediaType === 'video' ? 'frmPixabayVideoSearch' : 'frmPixabayImageSearch';
      const subTypes = mediaType === 'video' ? videoSubTypes : imageSubTypes;

      renderedItems = (st.items || []).filter((it) =>
        matchesPixabayOrientation(it.width, it.height, activeOrient)
      );

      const orientLoadingLabel = activeOrient === 'landscape'
        ? ' Landscape'
        : (activeOrient === 'portrait' ? ' Portrait' : '');

      const activeCatalogNeedsKey = Boolean(px.catalog.image?.needsApiKey || px.catalog.video?.needsApiKey);
      const showKeyBox = Boolean(px.showKeySetup || st.needsApiKey || activeCatalogNeedsKey);
      const hasCustomKey = Boolean(px.hasSavedCustomApiKey?.());

      const keySetupHtml = showKeyBox ? `
        <div id="pxApiKeyBox" class="mf-px-key-box p-2 mb-2 rounded border border-info-subtle">
          <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
            <span class="small fw-semibold text-info"><i class="bi bi-key-fill me-1"></i>API Key Pixabay</span>
            ${hasCustomKey ? `
              <button id="btnClearPixabayApiKey" type="button" class="btn btn-xs btn-outline-danger py-0 px-2">Hapus Key</button>
            ` : ''}
          </div>
          <form id="frmPixabayApiKey" class="d-flex align-items-center gap-1">
            <input id="inpPixabayApiKey" type="text" class="form-control form-control-sm" placeholder="Tempel Pixabay API Key di sini..." autocomplete="off" spellcheck="false" aria-label="Tempel Pixabay API Key" />
            <button id="btnSavePixabayApiKey" type="submit" class="btn btn-sm mf-btn-accent fw-semibold flex-shrink-0">Simpan &amp; Muat</button>
          </form>
          ${px.keyError ? `<div class="small text-warning mt-1">${this.esc(px.keyError)}</div>` : ''}
          <div class="text-secondary mt-1" style="font-size:0.68rem;">
            Tersimpan di perangkat. Dapatkan gratis di <code>pixabay.com/api/docs/</code>.
          </div>
        </div>
      ` : '';

      tabBodyHtml = `
        ${keySetupHtml}
        <form id="${formId}" class="d-flex align-items-center gap-1 mb-2">
          <div class="input-group input-group-sm flex-grow-1" style="min-width:0;">
            <span class="input-group-text"><i class="bi bi-search"></i></span>
            <input id="${queryInputId}" type="search" class="form-control form-control-sm" placeholder="Cari stok ${mediaType === 'video' ? 'video' : 'gambar'} Pixabay..." value="${this.esc(st.draftQuery ?? st.query ?? '')}" />
          </div>
          <button type="submit" class="btn btn-sm mf-btn-accent fw-semibold px-3 flex-shrink-0">Cari</button>
          ${orientationSelectHtml}
        </form>

        <div class="d-flex align-items-center gap-2 mb-2">
          <div class="mf-cat-scroll flex-grow-1 pb-1" data-scroll-key="px_topics_${mediaType}">
            ${subTypes.map((sub) => `
              <button type="button" class="mf-media-filter-chip ${(st.subType || 'all') === sub.id ? 'is-active' : ''}" data-px-subtype="${sub.id}">${sub.label}</button>
            `).join('')}
            ${topicChips.map((c) => `
              <button type="button" class="mf-media-filter-chip ${(st.query || '').toLowerCase() === c.q ? 'is-active' : ''}" data-px-topic="${c.q}">${c.label}</button>
            `).join('')}
          </div>
        </div>

        ${st.loading && renderedItems.length === 0 ? `
          <div class="text-center py-4 small text-info">
            <span class="spinner-border spinner-border-sm me-2"></span>Memuat ${mediaType === 'video' ? 'video' : 'gambar'}${orientLoadingLabel}...
          </div>
        ` : st.error && renderedItems.length === 0 ? `
          <div class="text-center py-3 px-2 rounded border border-warning-subtle small text-warning">
            <div class="mb-2">${this.esc(st.error)}</div>
            ${!st.needsApiKey ? `<button id="btnRetryPixabaySearch" type="button" class="btn btn-xs btn-outline-info">Coba Lagi</button>` : ''}
          </div>
        ` : `
          ${this._renderPixabayMediaGridHtml(px, mediaType, activeOrient, renderedItems, { isDownloadedView: false })}
          ${st.hasMore ? `
            <div class="text-center mt-2">
              <button type="button" class="btn btn-xs btn-outline-info px-3 py-1" id="btnPixabayLoadMore" ${st.loading ? 'disabled' : ''}>
                ${st.loading ? 'Memuat...' : 'Muat Lebih Banyak'}
              </button>
            </div>
          ` : ''}
        `}
      `;
    }

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
        <div class="d-flex flex-nowrap gap-1 overflow-x-auto mf-hscroll-tabs pb-1 flex-grow-1" data-scroll-key="px_main_tabs">
          <button type="button" class="mf-settings-tab-btn flex-shrink-0 ${this.activeStockMediaTab === 'image' ? 'is-active' : ''}" data-px-tab="image">
            <i class="bi bi-image me-1"></i>Gambar
          </button>
          <button type="button" class="mf-settings-tab-btn flex-shrink-0 ${this.activeStockMediaTab === 'video' ? 'is-active' : ''}" data-px-tab="video">
            <i class="bi bi-camera-video me-1"></i>Video
          </button>
          <button type="button" class="mf-settings-tab-btn flex-shrink-0 ${this.activeStockMediaTab === 'downloaded' ? 'is-active' : ''}" data-px-tab="downloaded">
            <i class="bi bi-folder-check me-1"></i>Terunduh (${totalDlCount})
          </button>
        </div>
        <button id="btnTogglePxKeyConfig" type="button" class="btn btn-xs ${px.showKeySetup ? 'btn-info' : 'btn-outline-secondary'} flex-shrink-0 py-1 px-2" title="Atur API Key Pixabay" aria-label="Atur API Key Pixabay">
          <i class="bi bi-key"></i>
        </button>
      </div>
      ${tabBodyHtml}
    `);

    if (preservedFocus) {
      const nextInp = body.querySelector(`#${preservedFocus.id}`);
      if (nextInp) {
        nextInp.focus({ preventScroll: true });
        try {
          if (typeof preservedFocus.start === 'number' && typeof preservedFocus.end === 'number') {
            nextInp.setSelectionRange(preservedFocus.start, preservedFocus.end);
          }
        } catch {}
      }
    }

    body.querySelector('#btnTogglePxKeyConfig')?.addEventListener('click', () => {
      px.showKeySetup = !px.showKeySetup;
      px.keyError = '';
      this.renderStockMediaPanel();
    });

    body.querySelector('#frmPixabayApiKey')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawKey = body.querySelector('#inpPixabayApiKey')?.value || '';
      const activeType = this.activeStockMediaTab === 'video' ? 'video' : 'image';
      await px.saveCustomApiKey(rawKey, activeType);
    });

    body.querySelector('#btnClearPixabayApiKey')?.addEventListener('click', () => {
      const activeType = this.activeStockMediaTab === 'video' ? 'video' : 'image';
      px.clearCustomApiKey(activeType);
    });

    body.querySelectorAll('[data-px-tab]').forEach((btn) => {
      btn.onclick = () => {
        this.activeStockMediaTab = btn.dataset.pxTab;
        if (this.activeStockMediaTab === 'downloaded') {
          px.refreshDownloadedList();
        }
        this.renderStockMediaPanel();
        this.ensureInitialStockMediaLoaded();
      };
    });

    body.querySelectorAll('[data-px-dl-tab]').forEach((btn) => {
      btn.onclick = () => {
        this.activeStockDownloadedTab = btn.dataset.pxDlTab;
        px.refreshDownloadedList();
        this.renderStockMediaPanel();
      };
    });

    body.querySelector('#btnPxRefreshDownloaded')?.addEventListener('click', () => {
      px.refreshDownloadedList();
      this.renderStockMediaPanel();
    });

    body.querySelector('#selPixabayOrientation')?.addEventListener('change', (e) => {
      const nextOrient = normalizePixabayOrientation(e.target.value);
      this.activeStockOrientation = nextOrient;
      if (this.activeStockMediaTab === 'image' || this.activeStockMediaTab === 'video') {
        px.setOrientation(this.activeStockMediaTab, nextOrient);
      } else {
        this.renderStockMediaPanel();
      }
    });

    const curMediaType = this.activeStockMediaTab === 'video' ? 'video' : 'image';
    body.querySelector('#inpPixabayImageQuery')?.addEventListener('input', (e) => {
      px.catalog.image.draftQuery = e.target.value;
    });
    body.querySelector('#inpPixabayVideoQuery')?.addEventListener('input', (e) => {
      px.catalog.video.draftQuery = e.target.value;
    });

    body.querySelector('#frmPixabayImageSearch')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = body.querySelector('#inpPixabayImageQuery')?.value || '';
      px.search('image', q, { orientation: activeOrient, subType: px.catalog.image.subType, page: 1 });
    });
    body.querySelector('#frmPixabayVideoSearch')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = body.querySelector('#inpPixabayVideoQuery')?.value || '';
      px.search('video', q, { orientation: activeOrient, subType: px.catalog.video.subType, page: 1 });
    });

    body.querySelectorAll('[data-px-subtype]').forEach((btn) => {
      btn.onclick = () => {
        px.setSubType(curMediaType, btn.dataset.pxSubtype);
      };
    });

    body.querySelectorAll('[data-px-topic]').forEach((btn) => {
      btn.onclick = () => {
        const q = btn.dataset.pxTopic || '';
        px.catalog[curMediaType].draftQuery = q;
        px.search(curMediaType, q, { orientation: activeOrient, subType: px.catalog[curMediaType].subType, page: 1 });
      };
    });

    body.querySelector('#btnRetryPixabaySearch')?.addEventListener('click', () => {
      const st = px.catalog[curMediaType];
      px.search(curMediaType, st.query || '', { orientation: activeOrient, subType: st.subType, page: 1 });
    });

    body.querySelector('#btnPixabayLoadMore')?.addEventListener('click', () => {
      const st = px.catalog[curMediaType];
      if (!st || st.loading) return;
      px.search(curMediaType, st.query || '', {
        orientation: activeOrient,
        subType: st.subType,
        page: st.nextPage || ((st.page || 1) + 1),
        append: true
      });
    });

    body.querySelectorAll('[data-px-preview]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.pxPreview);
        const item = renderedItems[idx];
        if (item) px.openPreviewModal(item);
      };
    });

    body.querySelectorAll('[data-px-download]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.pxDownload);
        const item = renderedItems[idx];
        if (item) px.downloadItem(item, { addToTimelineAfter: false });
      };
    });

    body.querySelectorAll('[data-px-use]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.pxUse);
        const item = renderedItems[idx];
        if (!item) return;
        const targetMedia = item.mediaItem || (item.url ? item : null);
        if (targetMedia) {
          await this.app?.insertPixabayMediaItem?.(targetMedia);
        } else {
          await px.downloadItem(item, { addToTimelineAfter: true });
        }
      };
    });

    body.querySelectorAll('[data-px-del]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.pxDel);
        const item = renderedItems[idx];
        if (item) px.deleteDownloaded(item);
      };
    });
  }

  renderTemplatesPanel() {
    const body = document.getElementById('templatesBody');
    if (!body) return;
    const visualCount = (this.app.mediaItems || []).filter((m) => m.type === 'video' || m.type === 'image').length;
    body.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-2">
        <span class="small text-secondary">Applies beats, transitions, curves &amp; 3D camera across your imported clips.</span>
        <span class="badge ${visualCount > 0 ? 'bg-info text-dark' : 'bg-secondary'}">${visualCount} clips ready</span>
      </div>
      <div class="row g-2">
        ${AUTO_EDIT_TEMPLATES.map((tpl) => `
          <div class="col-12 col-sm-4">
            <div class="mf-auto-tpl-card h-100 d-flex flex-column justify-content-between gap-2">
              <div>
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="fw-semibold small">${tpl.label}</span>
                  <span class="badge" style="background:${tpl.accent};color:#071018;font-size:0.6rem;">${tpl.badge}</span>
                </div>
                <div class="text-secondary" style="font-size:0.72rem;">${tpl.desc}</div>
              </div>
              <button type="button" class="btn btn-sm mf-btn-accent fw-semibold w-100" data-auto-tpl="${tpl.id}">
                <i class="bi bi-magic me-1"></i>Apply Template
              </button>
            </div>
          </div>
        `).join('')}
      </div>
    `;
    body.querySelectorAll('[data-auto-tpl]').forEach((btn) => {
      btn.onclick = () => this.app.applyAutoEditTemplate(btn.dataset.autoTpl);
    });
  }

  renderTransitionsPanel() {
    const body = document.getElementById('transitionsBody');
    if (!body) return;

    const project = this.app.project;
    const fps = Math.max(1, project.fps || 30);
    const allJunctions = TimelineEngine.findTransitionJunctions(project);
    const mediaJunctions = allJunctions.filter((j) =>
      (j.left?.type === 'video' || j.left?.type === 'image') &&
      (j.right?.type === 'video' || j.right?.type === 'image')
    );
    const junctions = mediaJunctions.length > 0 ? mediaJunctions : allJunctions;

    let tgt = { mode: 'junction', leftId: null, rightId: null, layerId: null, ...(this.transitionTarget || {}) };
    tgt.mode = 'junction';
    let activeJunction = null;

    if (tgt.leftId && tgt.rightId) {
      activeJunction = junctions.find((j) => j.leftId === tgt.leftId && j.rightId === tgt.rightId) || null;
    }
    if (!activeJunction && junctions.length > 0) {
      const selId = tgt.layerId || this.app.selectedLayerId;
      activeJunction = junctions.find((j) => j.leftId === selId || j.rightId === selId)
        || [...junctions].sort((a, b) => Math.abs(a.seamFrame - this.app.currentFrame) - Math.abs(b.seamFrame - this.app.currentFrame))[0];
    }

    if (activeJunction) {
      tgt.leftId = activeJunction.leftId;
      tgt.rightId = activeJunction.rightId;
      tgt.layerId = activeJunction.leftId;
    } else {
      tgt.leftId = null;
      tgt.rightId = null;
    }
    this.transitionTarget = tgt;

    if (!activeJunction) {
      this.setBodyHtmlPreservingScroll(body, `
        <div class="p-3 rounded bg-dark border border-secondary-subtle text-center">
          <div class="mb-2"><i class="bi bi-intersect text-info fs-3"></i></div>
          <div class="small fw-semibold text-light mb-1">Transisi Antar Klip (In &amp; Out Sekaligus)</div>
          <div class="small text-secondary mb-2" style="font-size:0.74rem;">
            Transisi selalu menggabungkan akhir Klip A (Out) dan awal Klip B (In) secara bersamaan.
            Susun atau rapatkan 2 klip Video/Gambar berurutan di timeline tanpa celah untuk memakai Transisi.
          </div>
          <div class="small text-info-emphasis" style="font-size:0.7rem;">
            Untuk animasi gerak satu klip saja (In / Loop / Out), gunakan menu <strong>Animation</strong>.
          </div>
        </div>
      `);
      return;
    }

    const currentType = activeJunction.type || 'none';
    const currentFrames = activeJunction.durationFrames || Math.round(fps * 0.8);
    const currentSec = Math.max(0.2, Math.min(2.0, Number((currentFrames / fps).toFixed(1))));

    const transCats = [
      TRANSITION_CATEGORIES[0],
      { id: 'favorites', label: 'Favorit' },
      ...TRANSITION_CATEGORIES.slice(1)
    ];
    const visiblePresets = this.activeTransCat === 'all'
      ? TRANSITION_PRESETS
      : this.activeTransCat === 'favorites'
        ? TRANSITION_PRESETS.filter((p) => this._isFavoriteItem('transition', p.id))
        : TRANSITION_PRESETS.filter((p) => p.id === 'none' || p.cat === this.activeTransCat);

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <span class="badge text-bg-info text-dark fw-semibold py-1 px-2">
          <i class="bi bi-intersect me-1"></i>Antar Klip (${junctions.length})
        </span>
        <select id="selTransJunction" class="form-select form-select-sm flex-grow-1 min-w-0" style="max-width:100%;">
          ${junctions.map((j) => `
            <option value="${j.id}" ${j.id === activeJunction.id ? 'selected' : ''}>
              ${this.esc(j.left.name)} ⇄ ${this.esc(j.right.name)} (@F${j.seamFrame})
            </option>
          `).join('')}
        </select>
      </div>

      <div class="small text-secondary mb-2" style="font-size:0.7rem;">
        <i class="bi bi-intersect text-info me-1"></i><strong>Transisi menggabungkan Out Klip A → In Klip B sekaligus.</strong> Tap kartu untuk <strong>preview</strong>, tekan <strong class="text-info">+</strong> atau geser ke titik potong timeline.
      </div>

      <div class="mf-cat-scroll mb-2" data-scroll-key="tr_cats">
        ${transCats.map((c) => `
          <button type="button" class="btn btn-xs ${this.activeTransCat === c.id ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'} py-0 px-2 text-nowrap" data-tr-cat="${c.id}">${c.label}</button>
        `).join('')}
      </div>

      <div class="mf-tile-grid mb-2">
        ${visiblePresets.length === 0
          ? `<div class="text-secondary small py-3" style="grid-column:1 / -1;text-align:center;">Belum ada transisi favorit.</div>`
          : visiblePresets.map((tp) => {
            const isTplTrPreviewing = Boolean(
              this.app?._templatePreview?.active &&
              this.app._templatePreview.spec?.kind === 'transition' &&
              this.app._templatePreview.spec?.typeId === tp.id
            );
            return `
          <div role="button" tabindex="0" class="mf-preview-tile has-add-btn ${currentType === tp.id ? 'active' : ''} ${isTplTrPreviewing ? 'is-previewing' : ''}" data-tr-sheet-preview="${tp.id}" aria-label="Preview ${tp.label}">
            <div class="mf-tile-stage">
              <div class="mf-tr-stage ${tp.animClass}">
                <div class="mf-tr-clip-a">A</div>
                <div class="mf-tr-clip-b">B</div>
                <div class="mf-tr-flash-ov"></div>
              </div>
              ${this._renderTileOverlaysHtml('transition', tp.id, {
                isPro: tp.isPro,
                bottomBadgeHtml: tp.badge ? `<span class="mf-tile-badge">${this.esc(tp.badge)}</span>` : ''
              })}
              <button type="button" class="mf-tile-add-btn" data-tr-apply="${tp.id}" title="Apply ${tp.label}" aria-label="Apply ${tp.label}">
                <i class="bi bi-plus-lg"></i>
              </button>
            </div>
            ${this._renderCardMetaHtml(tp.categoryLabel || 'Transition', tp.label)}
          </div>
        `; }).join('')}
      </div>

      <div class="p-2 rounded bg-dark border border-secondary-subtle">
        <div class="mf-slider-head mb-1">
          <label class="form-label small text-secondary mb-0" for="rngTransSheetDur">Duration: <strong id="lblTransSheetDur" class="text-info">${currentSec.toFixed(1)}s</strong> (${currentFrames}f)</label>
          <div class="mf-slider-head-right">
            <button id="btnTransPreviewSeam" type="button" class="btn btn-xs btn-outline-light py-1 px-2"><i class="bi bi-play-fill me-1"></i>Preview</button>
            <button id="btnTransApplyAll" type="button" class="btn btn-xs btn-outline-info py-1 px-2" ${junctions.length < 2 ? 'disabled' : ''}><i class="bi bi-check2-all me-1"></i>Apply to All</button>
            ${this._sliderInfoBtnHtml('Durasi Transisi', 'Mengatur durasi gabungan transisi keluar Klip A dan masuk Klip B sekaligus.')}
          </div>
        </div>
        <input id="rngTransSheetDur" type="range" min="0.2" max="2.0" step="0.1" class="form-range" value="${currentSec}" />
      </div>
    `);

    body.querySelector('#selTransJunction')?.addEventListener('change', (e) => {
      this.app.stopTemplateLivePreview();
      const found = junctions.find((j) => j.id === e.target.value);
      if (found) {
        this.transitionTarget = { mode: 'junction', leftId: found.leftId, rightId: found.rightId, layerId: found.leftId };
        this.renderTransitionsPanel();
      }
    });

    body.querySelectorAll('[data-tr-cat]').forEach((btn) => {
      btn.onclick = () => {
        this.app.stopTemplateLivePreview();
        this.activeTransCat = btn.dataset.trCat;
        this.renderTransitionsPanel();
      };
    });

    const getChosenFrames = () => {
      const secVal = Number(body.querySelector('#rngTransSheetDur')?.value || currentSec);
      return Math.max(4, Math.round(secVal * fps));
    };

    this.bindTemplatePreviewTiles(body, '[data-tr-sheet-preview]', (tile, isPreviewing) => {
      if (tile.dataset.suppressClickOnce === '1') {
        delete tile.dataset.suppressClickOnce;
        tile.classList.remove('is-previewing');
        return;
      }
      if (!isPreviewing) {
        this.app.stopTemplateLivePreview();
        return;
      }
      const typeId = tile.dataset.trSheetPreview;
      const durF = getChosenFrames();
      this.app.startTemplateLivePreview({
        kind: 'transition',
        typeId,
        durationFrames: durF,
        target: { ...this.transitionTarget }
      });
    });
    this.bindTransitionDragToSeam(body, 'data-tr-sheet-preview');

    body.querySelectorAll('[data-tr-apply]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.app.stopTemplateLivePreview({ skipRender: true });
        const typeId = btn.dataset.trApply;
        const durF = getChosenFrames();
        this.app.applyTransitionFromSheet(typeId, durF, this.transitionTarget);
      };
    });
    this._bindFavoriteButtons(body, () => this.renderTransitionsPanel());

    body.querySelector('#rngTransSheetDur')?.addEventListener('input', (e) => {
      const secVal = Number(e.target.value) || 0.8;
      const lbl = body.querySelector('#lblTransSheetDur');
      if (lbl) lbl.textContent = `${secVal.toFixed(1)}s`;
    });
    body.querySelector('#rngTransSheetDur')?.addEventListener('change', (e) => {
      const secVal = Number(e.target.value) || 0.8;
      const durF = Math.max(4, Math.round(secVal * fps));
      if (currentType && currentType !== 'none') {
        this.app.applyTransitionFromSheet(currentType, durF, this.transitionTarget);
      }
    });

    body.querySelector('#btnTransApplyAll')?.addEventListener('click', () => {
      const durF = getChosenFrames();
      this.app.applyTransitionToAllFromSheet(currentType, durF);
    });

    body.querySelector('#btnTransPreviewSeam')?.addEventListener('click', async () => {
      if (!activeJunction) return;
      const startPreview = Math.max(0, activeJunction.seamFrame - Math.round(fps * 1.1));
      this.app.pause();
      await this.app.seekToFrame(startPreview);
      this.app.play();
    });
  }

  buildTrackerTabHtml() {
    const tr = this.app.trackerState;
    const visualSources = this.app.project.layers.filter((l) => l.type === 'video' || l.type === 'image');
    const srcLayer = visualSources.find((l) => l.id === tr.sourceLayerId) || visualSources[0] || null;
    const trackData = srcLayer?.trackData || null;
    const sceneData = srcLayer?.sceneTrackData || null;
    const pinnableLayers = this.app.project.layers.filter(
      (l) => l.id !== srcLayer?.id && l.type !== 'audio' && l.type !== 'adjustment'
    );
    const pinnedTextLayers = this.app.project.layers.filter(
      (l) => l.type === 'text' && l.pinnedSourceLayerId === srcLayer?.id
    );
    const pinnedSceneLayers = this.app.project.layers.filter(
      (l) => l.pinnedSourceLayerId === srcLayer?.id && l.pinnedSceneTrackId
    );

    if (!srcLayer) {
      return `<div class="text-center text-secondary py-4 small">Import and add a Video (or Image) clip to the timeline first to use Motion Tracking.</div>`;
    }

    const mode = tr.mode || 'scene';
    const curFrame = Math.round(this.app.currentFrame || 0);
    const activeSceneTracks = sceneData?.tracks?.length
      ? sceneData.tracks.filter((t) => curFrame >= t.startFrame && curFrame <= t.endFrame)
      : [];
    const selectedSceneTrack = activeSceneTracks.find((t) => t.id === tr.selectedSceneTrackId)
      || sceneData?.tracks?.find((t) => t.id === tr.selectedSceneTrackId)
      || activeSceneTracks[0]
      || sceneData?.tracks?.[0]
      || null;
    const surfLabels = {
      leftWall: 'Tembok Kiri',
      rightWall: 'Tembok Kanan',
      ground: 'Permukaan Jalan',
      front: 'Depan'
    };

    const ptCount = trackData?.points?.length || 0;
    const swatchHex = tr.sampledColorHex || trackData?.colorSignature?.hex || '#FFEB3B';
    const coastBadge = trackData?.coastedFrames > 0 ? ` · ${trackData.coastedFrames} coasted` : '';
    const colorBadge = trackData?.colorSignature?.hex
      ? `<span class="d-inline-block rounded-circle ms-1 align-middle border border-light" style="width:10px;height:10px;background:${trackData.colorSignature.hex};" title="Color-Lock ${trackData.colorSignature.hex}"></span>`
      : '';

    const planarData = srcLayer?.planarTrackData || null;
    const pinnedPlanarLayers = this.app.project.layers.filter(
      (l) => l.planarPin?.sourceLayerId === srcLayer?.id
    );
    const candidates = Array.isArray(tr.candidatePoints) ? tr.candidatePoints : [];
    const selectedCandIds = new Set(Array.isArray(tr.selectedCandidateIds) ? tr.selectedCandidateIds : []);
    const trackDir = tr.multiDirection || 'both';
    const isSceneMode = mode === 'scene';
    const isPlanarMode = mode === 'planar';
    const isManualMode = mode === 'manual';

    return `
      <div class="btn-group btn-group-sm w-100 mb-2">
        <button id="btnTrkModeScene" type="button" class="btn ${isSceneMode ? 'btn-warning text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" ${tr.isTracking ? 'disabled' : ''}>
          <i class="bi bi-x-diamond-fill me-1"></i>Titik X
        </button>
        <button id="btnTrkModePlanar" type="button" class="btn ${isPlanarMode ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" ${tr.isTracking ? 'disabled' : ''}>
          <i class="bi bi-bounding-box me-1"></i>Planar 4-Titik
        </button>
        <button id="btnTrkModeManual" type="button" class="btn ${isManualMode ? 'btn-light text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" ${tr.isTracking ? 'disabled' : ''}>
          <i class="bi bi-crosshair me-1"></i>Manual (+)
        </button>
      </div>

      <div class="row g-2 mb-2 align-items-end">
        <div class="col-7">
          <label class="form-label small text-secondary mb-0">Video / Source Layer</label>
          <select id="trkSourceSel" class="form-select form-select-sm" ${tr.isTracking ? 'disabled' : ''}>
            ${visualSources.map((v) => `<option value="${v.id}" ${v.id === srcLayer.id ? 'selected' : ''}>${this.esc(v.name)}</option>`).join('')}
          </select>
        </div>
        <div class="col-5">
          <button id="btnTrkAimToggle" class="btn btn-sm w-100 ${tr.active ? 'btn-warning text-dark fw-semibold' : 'btn-outline-warning'}">
            <i class="bi ${isPlanarMode ? 'bi-bounding-box' : (isSceneMode ? 'bi-x-lg' : 'bi-crosshair')} me-1"></i>${tr.active ? (isPlanarMode ? 'Quad: ON' : (isSceneMode ? 'Titik X: ON' : 'Aiming On')) : (isPlanarMode ? 'Tampil Quad' : (isSceneMode ? 'Tampilkan X' : 'Aim Target'))}
          </button>
        </div>
      </div>

      ${isPlanarMode ? `
        ${tr.isTracking ? `
          <div class="p-2 rounded bg-dark border border-info-subtle mb-2">
            <div class="d-flex justify-content-between small mb-1">
              <span class="text-info fw-semibold"><i class="bi bi-cpu me-1"></i>OpenCV Planar Homography Tracking...</span>
              <span id="trkPctLbl" class="fw-bold text-info">${tr.progressPct}%</span>
            </div>
            <div class="progress mf-export-progress mb-1">
              <div class="progress-bar bg-info" style="width:${tr.progressPct}%"></div>
            </div>
            <div class="d-flex justify-content-between align-items-center gap-2">
              <span id="trkDetailLbl" class="small text-secondary text-truncate">${this.esc(tr.progressDetail)}</span>
              <button id="btnTrkCancel" class="btn btn-xs btn-outline-danger py-0 px-2 flex-shrink-0">Stop</button>
            </div>
          </div>
        ` : `
          <div class="p-2 rounded bg-dark border border-info-subtle mb-2">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="small fw-semibold text-info"><i class="bi bi-bounding-box me-1"></i>Planar Tracking <span class="badge bg-success-subtle text-success" style="font-size:0.58rem;">OpenCV</span></span>
              <div class="d-flex gap-1">
                <button id="btnPlanarResetQuad" type="button" class="btn btn-xs btn-outline-warning py-0 px-2">Reset Quad</button>
                ${planarData?.frames?.length ? `<button id="btnPlanarClear" type="button" class="btn btn-xs btn-outline-danger py-0 px-2">Hapus</button>` : ''}
              </div>
            </div>
            <div class="small text-secondary mb-2" style="font-size:0.72rem;">Geser 4 sudut <strong>TL / TR / BR / BL</strong> pada permukaan datar di preview (dinding, layar, poster, papan), lalu jalankan tracking.</div>
            <div class="d-flex gap-1 mb-2">
              <button id="btnPlanarTrackBack" type="button" class="btn btn-sm btn-outline-info flex-grow-1"><i class="bi bi-skip-backward-fill me-1"></i>Mundur</button>
              <button id="btnPlanarTrackBoth" type="button" class="btn btn-sm btn-info text-dark fw-bold flex-grow-1"><i class="bi bi-arrows-expand-vertical me-1"></i>Maju+Mundur</button>
              <button id="btnPlanarTrackFwd" type="button" class="btn btn-sm mf-btn-accent fw-semibold flex-grow-1">Maju<i class="bi bi-skip-forward-fill ms-1"></i></button>
            </div>
            ${planarData?.frames?.length ? `
              <div class="small text-success mb-2" style="font-size:0.72rem;">
                <i class="bi bi-check-circle-fill me-1"></i>Tersimpan: F${planarData.startFrame} → F${planarData.endFrame} (${planarData.frames.length} frame · ${Math.round((planarData.avgConfidence || 0) * 100)}%${planarData.usedProxyAnalysis ? ' · Proxy' : ''})
              </div>
              <div class="input-group input-group-sm mb-2">
                <input id="trkPlanarNewTextVal" type="text" class="form-control" placeholder="Ketik teks untuk ditempel..." value="LUKRIS 3D" />
                <button id="btnPinPlanarNewText" type="button" class="btn mf-btn-accent fw-semibold">
                  <i class="bi bi-pin-angle-fill me-1"></i>Tempel Teks
                </button>
              </div>
              ${pinnableLayers.length > 0 ? `
                <div class="input-group input-group-sm mb-2">
                  <select id="trkPlanarTargetLayerSel" class="form-select">
                    ${pinnableLayers.map((l) => `<option value="${l.id}">${this.esc(l.name)} (${l.type})</option>`).join('')}
                  </select>
                  <button id="btnPinPlanarExistingLayer" type="button" class="btn btn-outline-info">Tempel Sticker/Img</button>
                </div>
              ` : ''}
              ${pinnedPlanarLayers.length > 0 ? `
                <div class="border-top border-secondary-subtle pt-2 mt-1">
                  <div class="small text-secondary mb-1">Layer Ter-Pin ke Permukaan Planar (Perspektif GLES):</div>
                  ${pinnedPlanarLayers.map((pl) => `
                    <div class="d-flex align-items-center justify-content-between gap-1 mb-1">
                      <span class="small text-light text-truncate">${this.esc(pl.name)} <span class="text-secondary">(${pl.type})</span></span>
                      <button type="button" class="btn btn-xs btn-outline-danger py-0 px-2" data-unpin-planar="${pl.id}">Lepas</button>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            ` : ''}
          </div>
        `}
      ` : isSceneMode ? `
        ${tr.isTracking ? `
          <div class="p-2 rounded bg-dark border border-warning-subtle mb-2">
            <div class="d-flex justify-content-between small mb-1">
              <span class="text-warning fw-semibold"><i class="bi bi-cpu me-1"></i>Menganalisis titik fitur X (OpenCV)...</span>
              <span id="trkPctLbl" class="fw-bold text-warning">${tr.progressPct}%</span>
            </div>
            <div class="progress mf-export-progress mb-1">
              <div class="progress-bar bg-warning" style="width:${tr.progressPct}%"></div>
            </div>
            <div class="d-flex justify-content-between align-items-center gap-2">
              <span id="trkDetailLbl" class="small text-secondary text-truncate">${this.esc(tr.progressDetail)}</span>
              <button id="btnTrkCancel" class="btn btn-xs btn-outline-danger py-0 px-2 flex-shrink-0">Stop</button>
            </div>
          </div>
        ` : `
          <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="small fw-semibold text-warning"><i class="bi bi-x-lg me-1"></i>Deteksi &amp; Multi-Point Tracking <span class="badge bg-success-subtle text-success" style="font-size:0.58rem;">OpenCV</span></span>
              ${candidates.length ? `<button id="btnClearCandX" type="button" class="btn btn-xs btn-outline-secondary py-0 px-2">Tutup</button>` : ''}
            </div>
            <div class="d-flex gap-1 mb-2">
              <button id="btnDetectFeaturesX" type="button" class="btn btn-xs btn-outline-info flex-grow-1 py-1 fw-semibold">
                <i class="bi bi-bullseye me-1"></i>Deteksi Titik X @ F${curFrame}
              </button>
              <button id="btnStartAutoSceneTrack" type="button" class="btn btn-xs btn-warning text-dark flex-grow-1 py-1 fw-bold">
                <i class="bi bi-magic me-1"></i>Auto Scan Semua
              </button>
            </div>
            ${candidates.length > 0 ? `
              <div class="small text-secondary mb-1" style="font-size:0.7rem;">Tap titik <strong>X</strong> di video atau pilih di bawah (${selectedCandIds.size} dipilih):</div>
              <div class="d-flex gap-1 overflow-x-auto pb-1 mb-2" data-scroll-key="tracker_cand_x_chips">
                ${candidates.map((cp) => {
                  const picked = selectedCandIds.has(cp.id);
                  return `<button type="button" class="btn btn-xs ${picked ? 'btn-warning text-dark fw-bold' : 'btn-outline-secondary'} flex-shrink-0 py-0 px-2" data-cand-x-toggle="${cp.id}">${this.esc(cp.label)}</button>`;
                }).join('')}
              </div>
              <div class="d-flex gap-1">
                <button type="button" class="btn btn-xs btn-outline-info flex-grow-1 py-1" data-multi-track-dir="backward" ${selectedCandIds.size === 0 ? 'disabled' : ''}><i class="bi bi-skip-backward-fill me-1"></i>Mundur</button>
                <button type="button" class="btn btn-xs btn-warning text-dark fw-bold flex-grow-1 py-1" data-multi-track-dir="both" ${selectedCandIds.size === 0 ? 'disabled' : ''}>Track ${selectedCandIds.size} X</button>
                <button type="button" class="btn btn-xs mf-btn-accent fw-semibold flex-grow-1 py-1" data-multi-track-dir="forward" ${selectedCandIds.size === 0 ? 'disabled' : ''}>Maju<i class="bi bi-skip-forward-fill ms-1"></i></button>
              </div>
            ` : !sceneData?.tracks?.length ? `
              <div class="small text-secondary text-center" style="font-size:0.72rem;">Deteksi banyak titik <strong>X</strong> lalu pilih 1 atau beberapa titik sekaligus untuk dilacak maju/mundur.</div>
            ` : ''}
          </div>
        `}
        ${!tr.isTracking && sceneData?.tracks?.length ? `
          <div class="p-2 rounded bg-dark border border-info-subtle mb-2">
            <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
              <div class="small fw-semibold text-info">
                <i class="bi bi-x-lg text-warning me-1"></i>${sceneData.tracks.length} titik X · <strong>${activeSceneTracks.length} X aktif @ F${curFrame}</strong>
                ${sceneData.engine === 'opencv' ? `<span class="badge bg-success-subtle text-success ms-1" style="font-size:0.56rem;">OpenCV</span>` : ''}
              </div>
              <div class="d-flex gap-1">
                <button id="btnSceneTrkClear" type="button" class="btn btn-xs btn-outline-danger py-0 px-2">Hapus</button>
              </div>
            </div>

            <div class="mb-2">
              <div class="small text-secondary mb-1">Pilih Tanda X di Frame Ini (atau tap langsung di video):</div>
              <div class="d-flex gap-1 overflow-x-auto pb-1" data-scroll-key="tracker_scene_x_chips">
                ${(activeSceneTracks.length > 0 ? activeSceneTracks : sceneData.tracks.slice(0, 12)).map((t) => {
                  const isSel = selectedSceneTrack && t.id === selectedSceneTrack.id;
                  const sTag = surfLabels[t.surfaceHint] || '3D';
                  return `
                    <button type="button" class="btn btn-xs ${isSel ? 'btn-warning text-dark fw-bold' : 'btn-outline-info'} flex-shrink-0 py-1 px-2" data-scene-x-select="${t.id}">
                      ${this.esc(t.label)} <span style="opacity:0.78;font-size:0.65rem;">(${sTag})</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="row g-2 mb-2">
              <div class="col-6">
                <label class="form-label small text-secondary mb-0">Tempel Perspektif Permukaan</label>
                <select id="trkSceneSurfaceMode" class="form-select form-select-sm">
                  <option value="auto" ${(tr.surfaceMode || 'auto') === 'auto' ? 'selected' : ''}>Auto Tembok (${selectedSceneTrack ? (surfLabels[selectedSceneTrack.surfaceHint] || '3D') : '3D'})</option>
                  <option value="leftWall" ${tr.surfaceMode === 'leftWall' ? 'selected' : ''}>Tembok Pinggir Kiri</option>
                  <option value="rightWall" ${tr.surfaceMode === 'rightWall' ? 'selected' : ''}>Tembok Pinggir Kanan</option>
                  <option value="ground" ${tr.surfaceMode === 'ground' ? 'selected' : ''}>Permukaan Jalan / Lantai</option>
                  <option value="front" ${tr.surfaceMode === 'front' ? 'selected' : ''}>Hadap Kamera (Datar)</option>
                </select>
              </div>
              <div class="col-6">
                <label class="form-label small text-secondary mb-0">Saat Melewati Kamera</label>
                <select id="trkExitMode" class="form-select form-select-sm">
                  <option value="passBy" ${(tr.exitMode || 'passBy') === 'passBy' ? 'selected' : ''}>Ikut Berlalu &amp; Hilang</option>
                  <option value="fadeTrim" ${tr.exitMode === 'fadeTrim' ? 'selected' : ''}>Fade Out Perlahan</option>
                  <option value="slideTrim" ${tr.exitMode === 'slideTrim' ? 'selected' : ''}>Geser Keluar + Fade</option>
                  <option value="none" ${tr.exitMode === 'none' ? 'selected' : ''}>Tetap Tampil</option>
                </select>
              </div>
            </div>

            <div class="input-group input-group-sm mb-2">
              <input id="trkSceneNewTextVal" type="text" class="form-control" placeholder="Ketik teks untuk ditempel ke tembok..." value="PINGGIR JALAN" />
              <input id="trkSceneOffsetX" type="number" class="form-control" style="max-width:54px;" value="0" placeholder="X" title="Offset X (px)" />
              <input id="trkSceneOffsetY" type="number" class="form-control" style="max-width:54px;" value="0" placeholder="Y" title="Offset Y (px)" />
              <button id="btnPinSceneNewText" type="button" class="btn mf-btn-accent fw-semibold">
                <i class="bi bi-pin-angle-fill me-1"></i>Tempel Teks
              </button>
            </div>

            ${pinnableLayers.length > 0 ? `
              <div class="input-group input-group-sm mb-2">
                <select id="trkSceneTargetLayerSel" class="form-select">
                  ${pinnableLayers.map((l) => `<option value="${l.id}">${this.esc(l.name)} (${l.type})</option>`).join('')}
                </select>
                <button id="btnPinSceneExistingLayer" type="button" class="btn btn-outline-info">Tempel Layer</button>
              </div>
            ` : ''}

            ${pinnedSceneLayers.length > 0 ? `
              <div class="border-top border-secondary-subtle pt-2 mt-1">
                <div class="small text-secondary mb-1">Objek Ter-Pin ke Titik X (Edit tanpa track ulang):</div>
                ${pinnedSceneLayers.map((pl) => `
                  <div class="d-flex align-items-center gap-1 mb-1">
                    ${pl.type === 'text' ? `
                      <input type="text" class="form-control form-control-sm" data-pinned-text-input="${pl.id}" value="${this.esc(pl.textProps?.text || pl.name)}" />
                      <button type="button" class="btn btn-xs btn-outline-warning px-2" data-pinned-text-save="${pl.id}">Ubah</button>
                    ` : `<span class="small text-light text-truncate flex-grow-1">${this.esc(pl.name)}</span>`}
                    <select class="form-select form-select-sm" style="max-width:128px;" data-pinned-surface-sel="${pl.id}">
                      <option value="auto" ${(pl.pinnedSurfaceMode || 'auto') === 'auto' ? 'selected' : ''}>Auto Tembok</option>
                      <option value="leftWall" ${pl.pinnedSurfaceMode === 'leftWall' ? 'selected' : ''}>Tembok Kiri</option>
                      <option value="rightWall" ${pl.pinnedSurfaceMode === 'rightWall' ? 'selected' : ''}>Tembok Kanan</option>
                      <option value="ground" ${pl.pinnedSurfaceMode === 'ground' ? 'selected' : ''}>Jalan</option>
                      <option value="front" ${pl.pinnedSurfaceMode === 'front' ? 'selected' : ''}>Datar</option>
                    </select>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}
      ` : `
        <div class="row g-2 mb-2">
          <div class="col-3">
            <label class="form-label small text-secondary mb-0">Target X</label>
            <input id="trkX" type="number" class="form-control form-control-sm" value="${Math.round(tr.targetX)}" ${tr.isTracking ? 'disabled' : ''} />
          </div>
          <div class="col-3">
            <label class="form-label small text-secondary mb-0">Target Y</label>
            <input id="trkY" type="number" class="form-control form-control-sm" value="${Math.round(tr.targetY)}" ${tr.isTracking ? 'disabled' : ''} />
          </div>
          <div class="col-3">
            <label class="form-label small text-secondary mb-0">Box Size</label>
            <select id="trkBoxSize" class="form-select form-select-sm" ${tr.isTracking ? 'disabled' : ''}>
              <option value="20" ${tr.patchRadius === 20 ? 'selected' : ''}>Small</option>
              <option value="28" ${tr.patchRadius === 28 ? 'selected' : ''}>Medium</option>
              <option value="40" ${tr.patchRadius === 40 ? 'selected' : ''}>Large</option>
            </select>
          </div>
          <div class="col-3">
            <label class="form-label small text-secondary mb-0">On Exit</label>
            <select id="trkExitMode" class="form-select form-select-sm" ${tr.isTracking ? 'disabled' : ''}>
              <option value="passBy" ${tr.exitMode === 'passBy' ? 'selected' : ''}>Pass-By Fade</option>
              <option value="fadeTrim" ${tr.exitMode === 'fadeTrim' ? 'selected' : ''}>Gradual Fade</option>
              <option value="slideTrim" ${tr.exitMode === 'slideTrim' ? 'selected' : ''}>Slide + Fade</option>
              <option value="none" ${tr.exitMode === 'none' ? 'selected' : ''}>Keep Visible</option>
            </select>
          </div>
        </div>

        <div class="row g-2 mb-2 align-items-center">
          <div class="col-7">
            <label class="form-label small text-secondary mb-0">Pixel / Color-Lock Mode</label>
            <select id="trkColorLock" class="form-select form-select-sm" ${tr.isTracking ? 'disabled' : ''}>
              <option value="auto" ${(tr.colorLock || 'auto') === 'auto' ? 'selected' : ''}>Auto (Bentuk + Warna)</option>
              <option value="on" ${tr.colorLock === 'on' ? 'selected' : ''}>Kunci Warna Ketat (e.g. Tanda Kuning)</option>
              <option value="off" ${tr.colorLock === 'off' ? 'selected' : ''}>Bentuk / Luma Saja</option>
            </select>
          </div>
          <div class="col-5">
            <label class="form-label small text-secondary mb-0">Sampled Pixel</label>
            <div class="d-flex align-items-center gap-2 px-2 py-1 rounded bg-dark border border-secondary-subtle">
              <span id="trkSwatchDot" class="rounded-circle border border-light flex-shrink-0" style="width:14px;height:14px;background:${swatchHex};"></span>
              <span id="trkSwatchHex" class="small fw-semibold text-light text-truncate">${tr.sampledColorHex || 'Drag [+]'}</span>
            </div>
          </div>
        </div>

        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <div class="d-flex flex-wrap gap-3">
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="trkScaleChk" ${tr.trackScale ? 'checked' : ''} ${tr.isTracking ? 'disabled' : ''} />
              <label class="form-check-label small" for="trkScaleChk">Scale / Zoom</label>
            </div>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="trkTilt3DChk" ${tr.trackTilt3D ? 'checked' : ''} ${tr.isTracking ? 'disabled' : ''} />
              <label class="form-check-label small" for="trkTilt3DChk">3D Tilt &amp; Roll</label>
            </div>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="trkDepthZChk" ${tr.use3DDepth ? 'checked' : ''} ${tr.isTracking ? 'disabled' : ''} />
              <label class="form-check-label small" for="trkDepthZChk">True Depth (Z)</label>
            </div>
          </div>
          <span class="small text-secondary">World Lock · Drag <span class="text-warning">[+]</span></span>
        </div>

        ${tr.isTracking ? `
          <div class="p-2 rounded bg-dark border border-warning-subtle mb-2">
            <div class="d-flex justify-content-between small mb-1">
              <span class="text-warning fw-semibold">Tracking 3D motion &amp; color lock...</span>
              <span id="trkPctLbl">${tr.progressPct}%</span>
            </div>
            <div class="progress mf-export-progress mb-1">
              <div class="progress-bar bg-warning" style="width:${tr.progressPct}%"></div>
            </div>
            <div class="d-flex justify-content-between align-items-center">
              <span id="trkDetailLbl" class="small text-secondary">${this.esc(tr.progressDetail)}</span>
              <button id="btnTrkCancel" class="btn btn-xs btn-outline-danger py-0 px-2">Stop</button>
            </div>
          </div>
        ` : `
          <div class="d-flex gap-1 mb-2">
            <button id="btnTrkBack" class="btn btn-sm btn-outline-info flex-grow-1"><i class="bi bi-skip-backward-fill me-1"></i>Track Back</button>
            <button id="btnTrkBoth" class="btn btn-sm btn-warning text-dark fw-semibold flex-grow-1"><i class="bi bi-arrows-expand-vertical me-1"></i>Track Both</button>
            <button id="btnTrkFwd" class="btn btn-sm mf-btn-accent fw-semibold flex-grow-1">Track Fwd<i class="bi bi-skip-forward-fill ms-1"></i></button>
          </div>
        `}

        ${ptCount > 0 ? `
          <div class="p-2 rounded bg-dark border border-secondary-subtle">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="small fw-semibold text-info">Tracked F${trackData.startFrame} → F${trackData.endFrame} (${ptCount} pts · ${Math.round((trackData.avgConfidence || 0) * 100)}%${coastBadge})${colorBadge}</span>
              <button id="btnTrkClear" class="btn btn-xs btn-outline-danger py-0 px-2">Clear</button>
            </div>
            <div class="input-group input-group-sm mb-2">
              <input id="trkNewTextVal" type="text" class="form-control" placeholder="e.g. Pinggir Jalan / Pagar Kuning" value="LANDMARK" />
              <input id="trkOffsetX" type="number" class="form-control" style="max-width:58px;" value="0" placeholder="X" title="Offset X dari tanda (px)" />
              <input id="trkOffsetY" type="number" class="form-control" style="max-width:58px;" value="0" placeholder="Y" title="Offset Y dari tanda (px)" />
              <button id="btnPinNewText" class="btn mf-btn-accent fw-semibold"><i class="bi bi-pin-angle-fill me-1"></i>Pin Text</button>
            </div>
            ${pinnableLayers.length > 0 ? `
              <div class="input-group input-group-sm mb-2">
                <select id="trkTargetLayerSel" class="form-select">
                  ${pinnableLayers.map((l) => `<option value="${l.id}">${this.esc(l.name)} (${l.type})</option>`).join('')}
                </select>
                <button id="btnPinExistingLayer" class="btn btn-outline-info">Pin Layer</button>
              </div>
            ` : ''}
            ${pinnedTextLayers.length > 0 ? `
              <div class="border-top border-secondary-subtle pt-2 mt-1">
                <div class="small text-secondary mb-1">Anchor Ter-Pin (Ubah teks tanpa track ulang):</div>
                ${pinnedTextLayers.map((pl) => `
                  <div class="input-group input-group-sm mb-1">
                    <input type="text" class="form-control" data-pinned-text-input="${pl.id}" value="${this.esc(pl.textProps?.text || pl.name)}" />
                    <button type="button" class="btn btn-outline-warning" data-pinned-text-save="${pl.id}">Ubah</button>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}
      `}
    `;
  }

  bindTrackerTabEvents(body) {
    const tr = this.app.trackerState;
    const visualSources = this.app.project.layers.filter((l) => l.type === 'video' || l.type === 'image');
    const srcLayer = visualSources.find((l) => l.id === tr.sourceLayerId) || visualSources[0] || null;
    if (!srcLayer) return;

    body.querySelector('#btnTrkModeScene')?.addEventListener('click', () => {
      tr.mode = 'scene';
      tr.active = true;
      this.app.syncTrackerOverlay();
      this.renderTrackerPanel({ force: true });
    });

    body.querySelector('#btnTrkModePlanar')?.addEventListener('click', () => {
      tr.mode = 'planar';
      tr.active = true;
      this.app.ensureDefaultPlanarCorners();
      this.app.syncTrackerOverlay();
      this.renderTrackerPanel({ force: true });
    });

    body.querySelector('#btnTrkModeManual')?.addEventListener('click', () => {
      tr.mode = 'manual';
      tr.active = true;
      this.app.syncTrackerOverlay();
      this.renderTrackerPanel({ force: true });
    });

    body.querySelector('#btnDetectFeaturesX')?.addEventListener('click', () => {
      this.app.detectTrackerFeaturePoints();
    });

    body.querySelector('#btnClearCandX')?.addEventListener('click', () => {
      tr.candidatePoints = [];
      tr.selectedCandidateIds = [];
      this.app.syncTrackerOverlay();
      this.renderTrackerPanel({ force: true });
    });

    body.querySelectorAll('[data-cand-x-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.toggleCandidateFeaturePoint(btn.dataset.candXToggle);
      });
    });

    body.querySelectorAll('[data-multi-track-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.runMultiPointXTrack(btn.dataset.multiTrackDir || 'both');
      });
    });

    body.querySelector('#btnPlanarResetQuad')?.addEventListener('click', () => {
      this.app.resetPlanarCorners();
    });

    body.querySelector('#btnPlanarClear')?.addEventListener('click', () => {
      this.app.mutateProject(() => { srcLayer.planarTrackData = null; });
      tr.editingPlanarAnchor = true;
      this.app.syncTrackerOverlay();
      this.renderTrackerPanel({ force: true });
    });

    body.querySelector('#btnPlanarTrackBack')?.addEventListener('click', () => {
      this.app.runPlanarSurfaceTrack('backward');
    });
    body.querySelector('#btnPlanarTrackBoth')?.addEventListener('click', () => {
      this.app.runPlanarSurfaceTrack('both');
    });
    body.querySelector('#btnPlanarTrackFwd')?.addEventListener('click', () => {
      this.app.runPlanarSurfaceTrack('forward');
    });

    body.querySelector('#btnPinPlanarNewText')?.addEventListener('click', () => {
      const txt = body.querySelector('#trkPlanarNewTextVal')?.value?.trim() || 'LUKRIS 3D';
      this.app.pinNewTextToPlanar(srcLayer, txt);
    });

    body.querySelector('#btnPinPlanarExistingLayer')?.addEventListener('click', () => {
      const targetId = body.querySelector('#trkPlanarTargetLayerSel')?.value;
      if (targetId) this.app.pinExistingLayerToPlanar(srcLayer, targetId);
    });

    body.querySelectorAll('[data-unpin-planar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.unpinPlanarLayer(btn.dataset.unpinPlanar);
      });
    });

    body.querySelector('#trkSourceSel')?.addEventListener('change', (e) => {
      tr.sourceLayerId = e.target.value;
      tr.active = true;
      tr.candidatePoints = [];
      tr.selectedCandidateIds = [];
      this.app.syncTrackerOverlay();
      this.renderTrackerPanel({ force: true });
    });

    body.querySelector('#btnTrkAimToggle')?.addEventListener('click', () => {
      tr.active = !tr.active;
      if (tr.active) tr.followTrackedPoints = false;
      this.app.syncTrackerOverlay();
      this.renderTrackerPanel({ force: true });
    });

    body.querySelector('#btnStartAutoSceneTrack')?.addEventListener('click', () => {
      this.app.runAutoSceneTrack();
    });

    body.querySelector('#btnSceneTrkClear')?.addEventListener('click', () => {
      this.app.mutateProject(() => { srcLayer.sceneTrackData = null; });
      tr.selectedSceneTrackId = null;
      this.app.syncTrackerOverlay();
      this.renderTrackerPanel({ force: true });
    });

    body.querySelectorAll('[data-scene-x-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tr.selectedSceneTrackId = btn.dataset.sceneXSelect;
        tr.active = true;
        this.app.syncTrackerOverlay();
        this.renderTrackerPanel({ force: true });
      });
    });

    body.querySelector('#trkSceneSurfaceMode')?.addEventListener('change', (e) => {
      tr.surfaceMode = e.target.value || 'auto';
      this.app.syncTrackerOverlay();
    });

    body.querySelector('#btnPinSceneNewText')?.addEventListener('click', () => {
      const txt = body.querySelector('#trkSceneNewTextVal')?.value?.trim() || 'PINGGIR JALAN';
      const offX = Number(body.querySelector('#trkSceneOffsetX')?.value);
      const offY = Number(body.querySelector('#trkSceneOffsetY')?.value);
      const sel = this.app.ensureSceneTrackSelected(srcLayer, this.app.currentFrame);
      if (!sel) return this.app.showToast('Pilih tanda X pada video');
      this.app.pinNewTrackedTextToSceneX(
        srcLayer,
        sel.id,
        txt,
        isFinite(offY) ? offY : 0,
        isFinite(offX) ? offX : 0,
        tr.surfaceMode || 'auto'
      );
    });

    body.querySelector('#btnPinSceneExistingLayer')?.addEventListener('click', () => {
      const targetId = body.querySelector('#trkSceneTargetLayerSel')?.value;
      const sel = this.app.ensureSceneTrackSelected(srcLayer, this.app.currentFrame);
      if (targetId && sel) {
        this.app.pinExistingLayerToSceneX(srcLayer, sel.id, targetId, tr.surfaceMode || 'auto');
      }
    });

    body.querySelectorAll('[data-pinned-surface-sel]').forEach((selEl) => {
      selEl.addEventListener('change', (e) => {
        const lid = selEl.dataset.pinnedSurfaceSel;
        this.app.updatePinnedSceneSurface(srcLayer, lid, e.target.value || 'auto');
      });
    });

    const syncCoords = () => {
      tr.targetX = Number(body.querySelector('#trkX')?.value) || 0;
      tr.targetY = Number(body.querySelector('#trkY')?.value) || 0;
      tr.active = true;
      tr.followTrackedPoints = false;
      this.app.syncTrackerOverlay();
    };
    body.querySelector('#trkX')?.addEventListener('change', syncCoords);
    body.querySelector('#trkY')?.addEventListener('change', syncCoords);

    body.querySelector('#trkBoxSize')?.addEventListener('change', (e) => {
      tr.patchRadius = Number(e.target.value) || 28;
      this.app.syncTrackerOverlay();
    });
    body.querySelector('#trkExitMode')?.addEventListener('change', (e) => {
      tr.exitMode = e.target.value;
    });
    body.querySelector('#trkColorLock')?.addEventListener('change', (e) => {
      tr.colorLock = e.target.value || 'auto';
    });
    body.querySelector('#trkScaleChk')?.addEventListener('change', (e) => {
      tr.trackScale = e.target.checked;
    });
    body.querySelector('#trkTilt3DChk')?.addEventListener('change', (e) => {
      tr.trackTilt3D = e.target.checked;
    });
    body.querySelector('#trkDepthZChk')?.addEventListener('change', (e) => {
      tr.use3DDepth = e.target.checked;
    });

    body.querySelector('#btnTrkFwd')?.addEventListener('click', () => this.app.runMotionTrack('forward'));
    body.querySelector('#btnTrkBack')?.addEventListener('click', () => this.app.runMotionTrack('backward'));
    body.querySelector('#btnTrkBoth')?.addEventListener('click', () => this.app.runMotionTrack('both'));
    body.querySelector('#btnTrkCancel')?.addEventListener('click', () => this.app.cancelMotionTrack());

    body.querySelector('#btnTrkClear')?.addEventListener('click', () => {
      this.app.mutateProject(() => { srcLayer.trackData = null; });
    });

    body.querySelector('#btnPinNewText')?.addEventListener('click', () => {
      const txt = body.querySelector('#trkNewTextVal')?.value?.trim() || 'LANDMARK';
      const offX = Number(body.querySelector('#trkOffsetX')?.value);
      const offY = Number(body.querySelector('#trkOffsetY')?.value);
      this.app.pinNewTrackedText(srcLayer, txt, isFinite(offY) ? offY : 0, isFinite(offX) ? offX : 0);
    });

    body.querySelector('#btnPinExistingLayer')?.addEventListener('click', () => {
      const targetId = body.querySelector('#trkTargetLayerSel')?.value;
      if (targetId) this.app.pinExistingLayerToTrack(srcLayer, targetId);
    });

    body.querySelectorAll('[data-pinned-text-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lid = btn.dataset.pinnedTextSave;
        const inp = body.querySelector(`[data-pinned-text-input="${lid}"]`);
        if (inp) this.app.updatePinnedTrackedText(lid, inp.value);
      });
    });
  }

  _getTextKeyframeInspectorSpecs(layer, frame) {
    const pw = Math.max(1, Number(this.app.project?.width) || 1080);
    const ph = Math.max(1, Number(this.app.project?.height) || 1920);
    const halfW = pw / 2;
    const halfH = ph / 2;
    const scope = this.textKfTargetScope || 'both';
    const scopeBadge = scope === 'text' ? 'Teks' : (scope === 'outline' ? 'Outline' : 'Teks & Outline');
    const roundDec = (v, dec) => {
      const m = Math.pow(10, dec);
      return Math.round(Number(v) * m) / m;
    };
    const pickScopedProp = (textProp, outlineProp, bothProp) => (
      scope === 'text' ? textProp : (scope === 'outline' ? outlineProp : bothProp)
    );

    return {
      scope,
      scopeBadge,
      tabs: [
        { key: 'typography', label: 'Typography', icon: 'bi-fonts' },
        { key: 'appearance', label: 'Appearance', icon: 'bi-palette2' },
        { key: 'template', label: 'Template', icon: 'bi-card-heading' },
        { key: 'transform', label: 'Transform', icon: 'bi-bounding-box' },
        { key: 'effect', label: 'Effect', icon: 'bi-stars' }
      ],
      paramsByTab: {
        transform: [
          {
            id: 'x',
            prop: 'x',
            label: 'Position X',
            unit: 'px',
            min: -pw,
            max: pw * 2,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 360,
            toUi: (raw) => roundDec(halfW + Number(raw || 0), 1),
            toRaw: (ui) => roundDec(Number(ui) - halfW, 2),
            resetRaw: 0
          },
          {
            id: 'y',
            prop: 'y',
            label: 'Position Y',
            unit: 'px',
            min: -ph,
            max: ph * 2,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 360,
            toUi: (raw) => roundDec(halfH + Number(raw || 0), 1),
            toRaw: (ui) => roundDec(Number(ui) - halfH, 2),
            resetRaw: 0
          },
          {
            id: 'z',
            prop: 'z',
            label: 'Position Z',
            unit: '',
            min: -1500,
            max: 1500,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 320,
            resetRaw: 0
          },
          {
            id: 'scaleX',
            prop: 'scaleX',
            label: 'Scale X',
            unit: '%',
            min: 1,
            max: 500,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 90,
            toUi: (raw) => roundDec((Number(raw) || 1) * 100, 1),
            toRaw: (ui) => roundDec(Number(ui) / 100, 4),
            resetRaw: 1
          },
          {
            id: 'scaleY',
            prop: 'scaleY',
            label: 'Scale Y',
            unit: '%',
            min: 1,
            max: 500,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 90,
            toUi: (raw) => roundDec((Number(raw) || 1) * 100, 1),
            toRaw: (ui) => roundDec(Number(ui) / 100, 4),
            resetRaw: 1
          },
          {
            id: 'scaleZ',
            prop: 'scaleZ',
            label: 'Scale Z',
            unit: '%',
            min: 1,
            max: 500,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 90,
            toUi: (raw) => roundDec((Number(raw) || 1) * 100, 1),
            toRaw: (ui) => roundDec(Number(ui) / 100, 4),
            resetRaw: 1
          },
          {
            id: 'extrudeDepth',
            prop: 'extrudeDepth',
            label: '3D Extrude',
            unit: 'px',
            min: 0,
            max: 240,
            fineStep: 1,
            decimals: 0,
            scrubSpan: 120,
            resetRaw: 0
          },
          {
            id: 'rotX',
            prop: 'rotX',
            label: 'Tilt X',
            unit: '°',
            min: -180,
            max: 180,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 120,
            resetRaw: 0
          },
          {
            id: 'rotY',
            prop: 'rotY',
            label: 'Tilt Y',
            unit: '°',
            min: -180,
            max: 180,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 120,
            resetRaw: 0
          },
          {
            id: 'rotation',
            prop: 'rotation',
            label: 'Tilt Z',
            unit: '°',
            min: -720,
            max: 720,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 120,
            resetRaw: 0
          },
          {
            id: 'anchorX',
            prop: 'anchorX',
            label: 'Anchor X',
            unit: 'px',
            min: -500,
            max: 500,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 160,
            resetRaw: 0
          },
          {
            id: 'anchorY',
            prop: 'anchorY',
            label: 'Anchor Y',
            unit: 'px',
            min: -500,
            max: 500,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 160,
            resetRaw: 0
          }
        ],
        appearance: [
          {
            id: 'opacity',
            prop: pickScopedProp('textFillOpacity', 'strokeOpacity', 'opacity'),
            label: 'Opacity',
            unit: '%',
            min: 0,
            max: 100,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 45,
            scopeable: true,
            toUi: (raw) => roundDec((raw == null ? 1 : Number(raw)) * 100, 1),
            toRaw: (ui) => roundDec(clamp(Number(ui) / 100, 0, 1), 4),
            resetRaw: 1
          },
          {
            id: 'color',
            type: 'color',
            prop: scope === 'outline' ? 'strokeColor' : 'color',
            secondaryProp: scope === 'both' ? 'strokeColor' : null,
            label: scope === 'outline' ? 'Outline Color' : 'Fill Color',
            secondaryLabel: 'Outline',
            scopeable: true,
            resetRaw: scope === 'outline' ? '#a3ff12' : '#ffffff'
          },
          {
            id: 'strokeWidth',
            prop: 'strokeWidth',
            label: 'Ketebalan Outline',
            unit: 'px',
            min: 0,
            max: 40,
            fineStep: 0.5,
            decimals: 1,
            scrubSpan: 12,
            fixedTargetLabel: 'Outline',
            resetRaw: 0
          },
          {
            id: 'shadowOpacity',
            prop: 'shadowOpacity',
            label: 'Opasitas Shadow',
            unit: '%',
            min: 0,
            max: 100,
            fineStep: 1,
            decimals: 0,
            scrubSpan: 45,
            fixedTargetLabel: 'Shadow',
            toUi: (raw) => roundDec((raw == null ? 0.65 : Number(raw)) * 100, 0),
            toRaw: (ui) => roundDec(clamp(Number(ui) / 100, 0, 1), 3),
            resetRaw: 0.65
          },
          {
            id: 'shadowBlur',
            prop: pickScopedProp('textShadowBlur', 'strokeShadowBlur', 'shadowBlur'),
            label: 'Blur Shadow',
            unit: 'px',
            min: 0,
            max: 80,
            fineStep: 0.5,
            decimals: 1,
            scrubSpan: 24,
            scopeable: true,
            resetRaw: 12
          },
          {
            id: 'shadowDistance',
            prop: 'shadowDistance',
            label: 'Jarak Shadow',
            unit: 'px',
            min: 0,
            max: 60,
            fineStep: 0.5,
            decimals: 1,
            scrubSpan: 24,
            fixedTargetLabel: 'Shadow',
            resetRaw: 4
          },
          {
            id: 'shadowAngle',
            prop: 'shadowAngle',
            label: 'Sudut Shadow',
            unit: '°',
            min: -180,
            max: 180,
            fineStep: 1,
            decimals: 0,
            scrubSpan: 120,
            fixedTargetLabel: 'Shadow',
            resetRaw: 90
          },
          {
            id: 'glowIntensity',
            prop: pickScopedProp('textGlow', 'strokeGlow', 'glowIntensity'),
            label: 'Intensitas Cahaya',
            unit: '%',
            min: 0,
            max: 100,
            fineStep: 1,
            decimals: 0,
            scrubSpan: 35,
            scopeable: true,
            resetRaw: 0
          },
          {
            id: 'glowRadius',
            prop: 'glowRadius',
            label: 'Ukuran Sebaran Cahaya',
            unit: 'px',
            min: 4,
            max: 72,
            fineStep: 1,
            decimals: 0,
            scrubSpan: 32,
            fixedTargetLabel: 'Glow',
            resetRaw: 24
          },
          {
            id: 'blur',
            prop: pickScopedProp('textBlur', 'strokeBlur', 'blur'),
            label: 'Blur',
            unit: 'px',
            min: 0,
            max: 60,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 16,
            scopeable: true,
            resetRaw: 0
          }
        ],
        typography: [
          {
            id: 'fontSize',
            prop: 'fontSize',
            label: 'Font Size',
            unit: 'px',
            min: 10,
            max: 4000,
            fineStep: 0.1,
            decimals: 1,
            rangeExponent: 2.5,
            getButtonStep: (curVal) => (curVal >= 1000 ? 50 : curVal >= 300 ? 15 : curVal >= 120 ? 5 : 1),
            scrubSpan: 64,
            resetRaw: 72
          },
          {
            id: 'fontWeight',
            prop: 'fontWeight',
            label: 'Font Weight',
            unit: '',
            min: 100,
            max: 900,
            fineStep: 1,
            decimals: 0,
            scrubSpan: 320,
            resetRaw: 700
          },
          {
            id: 'letterSpacing',
            prop: 'letterSpacing',
            label: 'Letter Spacing',
            unit: 'px',
            min: -20,
            max: 80,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 22,
            resetRaw: 0
          },
          {
            id: 'wordSpacing',
            prop: 'wordSpacing',
            label: 'Word Spacing',
            unit: 'px',
            min: -30,
            max: 100,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 26,
            resetRaw: 0
          },
          {
            id: 'lineHeight',
            prop: 'lineHeight',
            label: 'Line Height',
            unit: 'x',
            min: 0.5,
            max: 3.0,
            fineStep: 0.01,
            decimals: 2,
            scrubSpan: 1.0,
            resetRaw: 1.18
          },
          {
            id: 'baselineShift',
            prop: 'baselineShift',
            label: 'Baseline Shift',
            unit: 'px',
            min: -80,
            max: 80,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 32,
            resetRaw: 0
          },
          {
            id: 'curve',
            prop: 'curve',
            label: 'Curved Arc',
            unit: '°',
            min: -120,
            max: 120,
            fineStep: 1,
            decimals: 0,
            scrubSpan: 120,
            resetRaw: 0
          }
        ],
        effect: [
          {
            id: 'fxGlow',
            prop: pickScopedProp('fxTextGlow', 'fxStrokeGlow', 'fxGlow'),
            label: 'Glow',
            unit: '%',
            min: 0,
            max: 100,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 35,
            scopeable: true,
            resetRaw: 0
          },
          {
            id: 'fxMotionBlur',
            prop: pickScopedProp('fxTextMotionBlur', 'fxStrokeMotionBlur', 'motionBlur'),
            label: 'Motion Blur',
            unit: '%',
            min: 0,
            max: 100,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 35,
            scopeable: true,
            resetRaw: 0
          },
          {
            id: 'fxRgbSplit',
            prop: pickScopedProp('fxTextRgbSplit', 'fxStrokeRgbSplit', 'fxRgbSplit'),
            label: 'RGB Split',
            unit: '%',
            min: 0,
            max: 100,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 35,
            scopeable: true,
            resetRaw: 0
          },
          {
            id: 'fxDisplacement',
            prop: pickScopedProp('fxTextDisplacement', 'fxStrokeDisplacement', 'fxDisplacement'),
            label: 'Displacement',
            unit: '%',
            min: 0,
            max: 100,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 35,
            scopeable: true,
            resetRaw: 0
          },
          {
            id: 'fxWave',
            prop: pickScopedProp('fxTextWave', 'fxStrokeWave', 'fxWave'),
            label: 'Wave Distortion',
            unit: '%',
            min: 0,
            max: 100,
            fineStep: 0.1,
            decimals: 1,
            scrubSpan: 35,
            scopeable: true,
            resetRaw: 0
          }
        ]
      }
    };
  }

  _readTextKfSpecValue(layer, frame, tf, textStyle, spec) {
    const prop = spec.prop;
    if (spec.type === 'color') {
      return KeyframeEngine.getColorAtFrame(layer, frame, KeyframeEngine.getDefaultPropValue(layer, prop), prop);
    }
    let rawVal;
    if (prop === 'x' || prop === 'y' || prop === 'z' || prop === 'scaleX' || prop === 'scaleY' || prop === 'scaleZ' || prop === 'extrudeDepth' || prop === 'rotation' || prop === 'rotX' || prop === 'rotY' || prop === 'anchorX' || prop === 'anchorY' || prop === 'opacity') {
      rawVal = tf[prop] ?? KeyframeEngine.getDefaultPropValue(layer, prop);
    } else if ((layer.keyframes?.[prop]?.length || 0) > 0) {
      rawVal = KeyframeEngine.getValueAtFrame(layer, prop, frame, KeyframeEngine.getDefaultPropValue(layer, prop));
    } else if (textStyle && prop in textStyle) {
      rawVal = textStyle[prop];
    } else {
      rawVal = KeyframeEngine.getDefaultPropValue(layer, prop);
    }
    const uiVal = typeof spec.toUi === 'function' ? spec.toUi(rawVal) : Number(rawVal);
    return Number.isFinite(uiVal) ? uiVal : 0;
  }

  _renderColorPalette50GridHtml({ selectedHex = '#ffffff', prop = 'color', disabled = false }) {
    const activeNorm = normalizeHexColor(String(selectedHex || '#ffffff'), '#ffffff').toUpperCase();
    return `
      <div class="mf-color-palette-50 ${disabled ? 'opacity-75' : ''}" role="listbox" aria-label="Palet 50 Warna">
        ${TEXT_COLOR_PALETTE_50.map((hex) => {
          const isSel = hex.toUpperCase() === activeNorm;
          const upper = hex.toUpperCase();
          return `
            <button
              type="button"
              class="mf-palette50-swatch ${isSel ? 'active' : ''}"
              data-palette-prop="${prop}"
              data-palette-hex="${upper}"
              style="--mf-swatch-bg:${upper};"
              title="${upper}"
              aria-label="Pilih warna ${upper}"
              aria-selected="${isSel ? 'true' : 'false'}"
            ></button>
          `;
        }).join('')}
      </div>
    `;
  }

  _renderPaletteColorCardHtml({
    cardId,
    title,
    colorProp,
    hexVal,
    gradToggleProp = null,
    gradEnabled = false,
    gradColor2Prop = null,
    gradColor2Hex = '#A3FF12',
    gradAngleProp = null,
    gradAngle = 135,
    layer,
    frame,
    disabled = false,
    lockedReason = '',
    enableBtnId = '',
    enableSwitchProp = '',
    compact = false
  }) {
    const kfOpts = KeyframeEngine.getTimelineKeyframeFilterOpts(layer);
    const hasColorKf = Boolean(KeyframeEngine.getKeyframeAtFrame(layer, colorProp, frame, kfOpts));
    const hasGrad2Kf = gradColor2Prop ? Boolean(KeyframeEngine.getKeyframeAtFrame(layer, gradColor2Prop, frame, kfOpts)) : false;
    const activeStopIdx = (gradEnabled && gradColor2Prop && (this._textGradStopByTarget?.[colorProp] === 1)) ? 1 : 0;
    const activeTargetProp = activeStopIdx === 1 ? gradColor2Prop : colorProp;
    const activeTargetHex = activeStopIdx === 1 ? gradColor2Hex : hexVal;
    const safeAngle = Number.isFinite(Number(gradAngle)) ? Number(gradAngle) : 135;
    const swatchBg = gradEnabled && gradColor2Prop
      ? `linear-gradient(${safeAngle}deg, ${hexVal}, ${gradColor2Hex})`
      : hexVal;
    const activeKfProp = activeStopIdx === 1 && gradColor2Prop ? gradColor2Prop : colorProp;
    const hasActiveKf = activeStopIdx === 1 ? hasGrad2Kf : hasColorKf;

    return `
      <div class="mf-text-kf-param-card ${hasColorKf || hasGrad2Kf ? 'has-kf' : ''} ${disabled ? 'mf-outline-locked-card' : ''} ${compact ? 'mf-compact-style-card' : ''}" data-palette-card="${cardId}">
        <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
          <div class="d-flex align-items-center gap-2 min-w-0">
            <span class="mf-hsv-swatch-lg" style="background:${swatchBg};"></span>
            <div class="min-w-0">
              <div class="small fw-semibold text-truncate">${this.esc(title)}</div>
              <div class="font-monospace text-info" style="font-size:0.62rem;">
                ${gradEnabled && gradColor2Prop
                  ? `${String(hexVal).toUpperCase()} → ${String(gradColor2Hex).toUpperCase()} (${Math.round(safeAngle)}°)`
                  : String(hexVal).toUpperCase()}
              </div>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            ${enableSwitchProp ? `
              <button type="button" class="btn btn-xs mf-prec-kf-btn ${hasActiveKf ? 'btn-info text-dark' : 'btn-outline-info'}" data-tkf-diamond="${activeKfProp}" title="Toggle Keyframe Warna @ F${frame}">
                <i class="bi ${hasActiveKf ? 'bi-diamond-fill' : 'bi-diamond'}"></i>
              </button>
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="chk_${cardId}_${compact ? 'c' : 'f'}" data-tkf-bool="${enableSwitchProp}" ${!disabled ? 'checked' : ''} aria-label="Aktifkan ${this.esc(title)}" />
              </div>
            ` : (disabled && enableBtnId ? `
              <button type="button" id="${enableBtnId}" class="btn btn-xs btn-warning text-dark fw-bold py-1 px-2">
                <i class="bi bi-toggle-on me-1"></i>Aktifkan
              </button>
            ` : `
              <button type="button" class="btn btn-xs mf-prec-kf-btn ${hasActiveKf ? 'btn-info text-dark' : 'btn-outline-info'}" data-tkf-diamond="${activeKfProp}" title="Toggle Keyframe Warna @ F${frame}">
                <i class="bi ${hasActiveKf ? 'bi-diamond-fill' : 'bi-diamond'}"></i>
              </button>
            `)}
          </div>
        </div>

        ${disabled && lockedReason ? `
          <div class="small text-warning mb-2" style="font-size:0.68rem;">
            <i class="bi bi-info-circle me-1"></i>${this.esc(lockedReason)}
          </div>
        ` : ''}

        ${gradToggleProp && gradColor2Prop ? `
          <div class="d-flex align-items-center justify-content-between gap-2 flex-wrap mb-2">
            <div class="btn-group btn-group-sm mf-color-mode-switch" role="group" aria-label="Mode Warna">
              <button type="button" class="btn btn-xs ${!gradEnabled ? 'btn-info text-dark fw-bold' : 'btn-outline-secondary'}" data-grad-mode="solid" data-grad-prop="${gradToggleProp}">Solid</button>
              <button type="button" class="btn btn-xs ${gradEnabled ? 'btn-info text-dark fw-bold' : 'btn-outline-secondary'}" data-grad-mode="gradient" data-grad-prop="${gradToggleProp}">
                <i class="bi bi-rainbow me-1"></i>Gradient
              </button>
            </div>
            ${gradEnabled && !disabled ? `
              <div class="d-flex align-items-center gap-1">
                <button type="button" class="mf-grad-stop-chip ${activeStopIdx === 0 ? 'active' : ''}" data-grad-target="${colorProp}" data-grad-stop="0">
                  <span class="mf-grad-stop-dot" style="background:${hexVal};"></span>
                  <span>Warna 1</span>
                </button>
                <button type="button" class="mf-grad-stop-chip ${activeStopIdx === 1 ? 'active' : ''}" data-grad-target="${colorProp}" data-grad-stop="1">
                  <span class="mf-grad-stop-dot" style="background:${gradColor2Hex};"></span>
                  <span>Warna 2</span>
                </button>
              </div>
            ` : ''}
          </div>
          ${gradEnabled && gradAngleProp && !disabled ? `
            <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
              <span class="small text-secondary" style="font-size:0.66rem;">Arah Gradient:</span>
              <div class="btn-group btn-group-sm" role="group" aria-label="Arah Gradient">
                ${[0, 45, 90, 135, 180].map((deg) => `
                  <button type="button" class="btn btn-xs ${Math.round(safeAngle) === deg ? 'btn-info text-dark fw-bold' : 'btn-dark border-secondary-subtle'} py-0 px-2" data-grad-angle-prop="${gradAngleProp}" data-grad-angle="${deg}" style="font-size:0.64rem;">${deg}°</button>
                `).join('')}
              </div>
            </div>
          ` : ''}
        ` : ''}

        <div class="mf-palette50-label-row mb-1">
          <span class="small text-secondary" style="font-size:0.66rem;">
            ${gradEnabled && gradColor2Prop
              ? `Pilih Warna ${activeStopIdx === 1 ? 'Gradient 2' : 'Gradient 1'} (50 Warna)`
              : 'Pilih Warna (50 Warna)'}
          </span>
          <span class="font-monospace text-info" style="font-size:0.62rem;">${String(activeTargetHex).toUpperCase()}</span>
        </div>
        ${this._renderColorPalette50GridHtml({
          selectedHex: activeTargetHex,
          prop: activeTargetProp,
          disabled
        })}
      </div>
    `;
  }

  _renderCapCutShadowCardHtml({ layer, frame, ts, tp, specsById, renderSliderCardsHtml, compact = false }) {
    const shadowEnabled = Boolean(ts.shadowEnabled);
    const parsedShadow = parseColorHexAndAlpha(tp.shadowColor, '#000000', 0.65);
    const shadowHex = ts.shadowColor || parsedShadow.hex;
    const kfOpts = KeyframeEngine.getTimelineKeyframeFilterOpts(layer);
    const hasShColorKf = Boolean(KeyframeEngine.getKeyframeAtFrame(layer, 'shadowColor', frame, kfOpts));
    const shadowSpecs = ['shadowOpacity', 'shadowBlur', 'shadowDistance', 'shadowAngle']
      .map((id) => specsById.get(id))
      .filter(Boolean);

    return `
      <div class="mf-text-kf-param-card mf-capcut-shadow-card ${hasShColorKf ? 'has-kf' : ''} ${compact ? 'mf-compact-style-card' : ''}">
        <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
          <div class="d-flex align-items-center gap-2 min-w-0">
            <span class="mf-hsv-swatch-lg" style="background:${ts.shadowColorRgba || hexToRgbaCss(shadowHex, ts.shadowOpacity ?? 0.65)};"></span>
            <div class="min-w-0">
              <div class="small fw-semibold text-truncate"><i class="bi bi-shadows me-1 text-info"></i>Shadow Teks</div>
              <div class="font-monospace text-info" style="font-size:0.62rem;">
                ${shadowEnabled ? `${shadowHex.toUpperCase()} · Blur ${Math.round(ts.shadowBlur)} · Jarak ${Math.round(ts.shadowDistance)}` : 'OFF'}
              </div>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <button type="button" class="btn btn-xs mf-prec-kf-btn ${hasShColorKf ? 'btn-info text-dark' : 'btn-outline-info'}" data-tkf-diamond="shadowColor" title="Toggle Keyframe Warna Shadow @ F${frame}" ${!shadowEnabled ? 'disabled' : ''}>
              <i class="bi ${hasShColorKf ? 'bi-diamond-fill' : 'bi-diamond'}"></i>
            </button>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="chk_shadowEnabled_${compact ? 'c' : 'f'}" data-tkf-bool="shadowEnabled" ${shadowEnabled ? 'checked' : ''} aria-label="Aktifkan Shadow Teks" />
            </div>
          </div>
        </div>

        <div class="d-flex align-items-center gap-1 flex-wrap mb-2">
          <span class="small text-secondary me-1" style="font-size:0.66rem;">Gaya CapCut:</span>
          ${CAPCUT_SHADOW_PRESETS.map((sp) => `
            <button type="button" class="btn btn-xs btn-dark border-secondary-subtle py-0 px-2" data-shadow-preset="${sp.id}" style="font-size:0.64rem;">${sp.label}</button>
          `).join('')}
        </div>

        <div class="${!shadowEnabled ? 'mf-outline-locked-card' : ''}">
          <div class="mf-palette50-label-row mb-1">
            <span class="small text-secondary" style="font-size:0.66rem;">Warna Shadow (50 Warna)</span>
            <span class="font-monospace text-info" style="font-size:0.62rem;">${shadowHex.toUpperCase()}</span>
          </div>
          ${this._renderColorPalette50GridHtml({
            selectedHex: shadowHex,
            prop: 'shadowColor',
            disabled: !shadowEnabled
          })}
          ${shadowEnabled ? `
            <div class="d-flex flex-column gap-2 mt-2">
              ${renderSliderCardsHtml(shadowSpecs)}
            </div>
          ` : `
            <div class="small text-secondary mt-2" style="font-size:0.68rem;">
              Aktifkan switch Shadow di kanan atas untuk mengatur Opasitas, Blur, Jarak, dan Sudut bayangan.
            </div>
          `}
        </div>
      </div>
    `;
  }

  _renderTextGlowCardHtml({ layer, frame, ts, tp, specsById, renderSliderCardsHtml, compact = false }) {
    const glowEnabled = Boolean(ts.glowEnabled);
    const glowHex = ts.glowColor || tp.glowColor || ts.color || '#A3FF12';
    const kfOpts = KeyframeEngine.getTimelineKeyframeFilterOpts(layer);
    const hasGlowColorKf = Boolean(KeyframeEngine.getKeyframeAtFrame(layer, 'glowColor', frame, kfOpts));
    const glowSpecs = ['glowIntensity', 'glowRadius']
      .map((id) => specsById.get(id))
      .filter(Boolean);

    return `
      <div class="mf-text-kf-param-card mf-text-glow-card ${hasGlowColorKf ? 'has-kf' : ''} ${compact ? 'mf-compact-style-card' : ''}">
        <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
          <div class="d-flex align-items-center gap-2 min-w-0">
            <span class="mf-hsv-swatch-lg" style="background:${glowHex};box-shadow:${glowEnabled ? `0 0 12px ${glowHex}` : 'none'};"></span>
            <div class="min-w-0">
              <div class="small fw-semibold text-truncate"><i class="bi bi-brightness-high-fill me-1 text-info"></i>Efek Bercahaya (Glow)</div>
              <div class="font-monospace text-info" style="font-size:0.62rem;">
                ${glowEnabled ? `${glowHex.toUpperCase()} · ${Math.round(ts.glowIntensity)}% · ${Math.round(ts.glowRadius)}px` : 'OFF'}
              </div>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <button type="button" class="btn btn-xs mf-prec-kf-btn ${hasGlowColorKf ? 'btn-info text-dark' : 'btn-outline-info'}" data-tkf-diamond="glowColor" title="Toggle Keyframe Warna Glow @ F${frame}" ${!glowEnabled ? 'disabled' : ''}>
              <i class="bi ${hasGlowColorKf ? 'bi-diamond-fill' : 'bi-diamond'}"></i>
            </button>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="chk_glowEnabled_${compact ? 'c' : 'f'}" data-tkf-bool="glowEnabled" ${glowEnabled ? 'checked' : ''} aria-label="Aktifkan Efek Bercahaya Teks" />
            </div>
          </div>
        </div>

        <div class="d-flex align-items-center gap-1 flex-wrap mb-2">
          <span class="small text-secondary me-1" style="font-size:0.66rem;">Preset Glow:</span>
          ${TEXT_GLOW_PRESETS.map((gp) => `
            <button type="button" class="btn btn-xs btn-dark border-secondary-subtle py-0 px-2" data-glow-preset="${gp.id}" style="font-size:0.64rem;">${gp.label}</button>
          `).join('')}
        </div>

        <div class="${!glowEnabled ? 'mf-outline-locked-card' : ''}">
          <div class="mf-palette50-label-row mb-1">
            <span class="small text-secondary" style="font-size:0.66rem;">Warna Cahaya (50 Warna)</span>
            <span class="font-monospace text-info" style="font-size:0.62rem;">${glowHex.toUpperCase()}</span>
          </div>
          ${this._renderColorPalette50GridHtml({
            selectedHex: glowHex,
            prop: 'glowColor',
            disabled: !glowEnabled
          })}
          ${glowEnabled ? `
            <div class="d-flex flex-column gap-2 mt-2">
              ${renderSliderCardsHtml(glowSpecs)}
            </div>
          ` : `
            <div class="small text-secondary mt-2" style="font-size:0.68rem;">
              Aktifkan switch Efek Bercahaya atau pilih preset di atas untuk membuat teks bersinar neon.
            </div>
          `}
        </div>
      </div>
    `;
  }

  _bindPaletteAndStyleCards(body, layer) {
    body.querySelectorAll('[data-palette-prop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prop = btn.dataset.paletteProp;
        const hex = btn.dataset.paletteHex;
        if (!prop || !hex) return;
        this.app.setTextInspectorProp(layer, prop, hex, true);
        if (prop === 'strokeColor' || prop === 'strokeGradientColor2') {
          this.app.setTextInspectorProp(layer, 'outlineEnabled', true, false);
        }
        if (prop === 'shadowColor') this.app.setTextInspectorProp(layer, 'shadowEnabled', true, false);
        if (prop === 'glowColor') this.app.setTextInspectorProp(layer, 'glowEnabled', true, false);
        this.renderTextKeyframePanel({ force: true });
      });
    });

    body.querySelectorAll('[data-grad-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prop = btn.dataset.gradProp;
        const isGrad = btn.dataset.gradMode === 'gradient';
        if (!prop) return;
        this.app.setTextInspectorProp(layer, prop, isGrad, true);
        if (prop === 'strokeGradientEnabled') {
          this.app.setTextInspectorProp(layer, 'outlineEnabled', true, false);
        }
        this.renderTextKeyframePanel({ force: true });
      });
    });

    body.querySelectorAll('[data-grad-stop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.gradTarget || 'color';
        const stopIdx = Number(btn.dataset.gradStop) === 1 ? 1 : 0;
        if (!this._textGradStopByTarget) this._textGradStopByTarget = {};
        this._textGradStopByTarget[target] = stopIdx;
        this.renderTextKeyframePanel({ force: true });
      });
    });

    body.querySelectorAll('[data-grad-angle-prop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prop = btn.dataset.gradAngleProp;
        const deg = Number(btn.dataset.gradAngle);
        if (!prop || !Number.isFinite(deg)) return;
        this.app.setTextInspectorProp(layer, prop, deg, true);
        this.renderTextKeyframePanel({ force: true });
      });
    });

    body.querySelectorAll('[data-shadow-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = CAPCUT_SHADOW_PRESETS.find((p) => p.id === btn.dataset.shadowPreset);
        if (!preset) return;
        this.app.mutateProject(() => {
          if (!layer.textProps) layer.textProps = {};
          const rad = (preset.angle * Math.PI) / 180;
          layer.textProps.shadowEnabled = true;
          layer.textProps.shadowColor = preset.color;
          layer.textProps.shadowOpacity = preset.opacity;
          layer.textProps.shadowBlur = preset.blur;
          layer.textProps.shadowDistance = preset.distance;
          layer.textProps.shadowAngle = preset.angle;
          layer.textProps.shadowOffsetX = Math.round(Math.cos(rad) * preset.distance * 10) / 10;
          layer.textProps.shadowOffsetY = Math.round(Math.sin(rad) * preset.distance * 10) / 10;
        });
        this.renderTextKeyframePanel({ force: true });
      });
    });

    body.querySelectorAll('[data-glow-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = TEXT_GLOW_PRESETS.find((p) => p.id === btn.dataset.glowPreset);
        if (!preset) return;
        this.app.mutateProject(() => {
          if (!layer.textProps) layer.textProps = {};
          layer.textProps.glowEnabled = true;
          if (!layer.textProps.glowColor) {
            layer.textProps.glowColor = layer.textProps.color || '#A3FF12';
          }
          layer.textProps.glowIntensity = preset.intensity;
          layer.textProps.lastGlowIntensity = preset.intensity;
          layer.textProps.glowRadius = preset.radius;
        });
        this.renderTextKeyframePanel({ force: true });
      });
    });
  }

  renderTextKeyframePanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetTextKeyframe')) return;
    if (!opts.force && this._isScrubbingTextKf) return;
    const body = document.getElementById('textKeyframeBody');
    if (!body) return;

    const layer = this.app.getSelectedLayer();
    if (!layer || layer.type !== 'text') {
      body.innerHTML = `<div class="text-center text-secondary py-4 small">Pilih layer Teks di timeline untuk membuka Edit Text.</div>`;
      return;
    }

    const frame = Math.max(0, Math.round(this.app.currentFrame || 0));
    const kfOpts = KeyframeEngine.getTimelineKeyframeFilterOpts(layer);
    const normalizedTab = this.activeTextKfTab === 'effects' ? 'effect' : this.activeTextKfTab;
    const activeTab = ['typography', 'appearance', 'template', 'transform', 'effect'].includes(normalizedTab)
      ? normalizedTab
      : 'typography';

    const specsBundle = this._getTextKeyframeInspectorSpecs(layer, frame);
    const tf = KeyframeEngine.getTransformAtFrame(layer, frame);
    const ts = KeyframeEngine.resolveTextStyleAtFrame(layer, frame);
    const tp = layer.textProps || {};
    const params = specsBundle.paramsByTab[activeTab] || [];
    const showScopeBar = activeTab === 'appearance' || activeTab === 'effect';
    const outlineActive = Boolean(ts.outlineEnabled ?? ((ts.strokeWidth || 0) > 0.05));
    const needsOutlineHint = showScopeBar && specsBundle.scope === 'outline' && !outlineActive;
    const activeTextAnimLabels = [
      layer.presetInId ? (getPresetLabel(layer.presetInId)) : null,
      layer.presetOutId ? (getPresetLabel(layer.presetOutId)) : null,
      layer.presetComboId ? (getPresetLabel(layer.presetComboId)) : null
    ].filter(Boolean);
    const activeAnimSummary = activeTextAnimLabels.join(' · ');

    const formatNum = (val, decimals) => {
      const m = Math.pow(10, decimals);
      const r = Math.round(Number(val) * m) / m;
      if (decimals <= 0) return String(Math.round(r));
      return Number.isInteger(r) ? String(r) : r.toFixed(decimals).replace(/\.?0+$/, '');
    };

    const renderSliderCardsHtml = (list) => list.map((spec) => {
      const hasKfAtFrame = Boolean(KeyframeEngine.getKeyframeAtFrame(layer, spec.prop, frame, kfOpts));
      const hasTrack = (layer.keyframes?.[spec.prop] || []).some((k) => !kfOpts?.excludePresetTags?.includes(k.presetTag));
      const targetBadge = spec.fixedTargetLabel || (spec.scopeable ? specsBundle.scopeBadge : '');
      const uiVal = this._readTextKfSpecValue(layer, frame, tf, ts, spec);
      const clampedUi = clamp(uiVal, spec.min, spec.max);
      const valStr = formatNum(uiVal, spec.decimals);
      const infoText = this._getTextKfSpecInfo(spec);
      const hasExp = Boolean(spec.rangeExponent && spec.rangeExponent !== 1 && spec.max > spec.min);
      const rangeMin = hasExp ? 0 : spec.min;
      const rangeMax = hasExp ? 1000 : spec.max;
      const rangeStep = hasExp ? 1 : spec.fineStep;
      const rangeVal = hasExp
        ? Math.round(Math.pow(clamp((clampedUi - spec.min) / (spec.max - spec.min), 0, 1), 1 / spec.rangeExponent) * 1000)
        : clampedUi;
      return `
        <div class="mf-text-kf-param-card ${hasKfAtFrame ? 'has-kf' : ''}" data-param-card="${spec.id}">
          <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
            <div class="d-flex align-items-center gap-1 min-w-0 flex-wrap">
              <span class="small fw-semibold">${spec.label}</span>
              ${targetBadge ? `<span class="mf-text-kf-scope-pill">${targetBadge}</span>` : ''}
              ${hasTrack ? `<span class="badge bg-info-subtle text-info" style="font-size:0.56rem;">Anim</span>` : ''}
            </div>
            <div class="d-flex align-items-center gap-1 flex-shrink-0">
              <button type="button" class="btn btn-dark border-secondary-subtle mf-prec-step-btn" data-tkf-step="-1" data-tkf-id="${spec.id}" aria-label="Kurangi ${spec.label}">-</button>
              <input type="number" class="form-control form-control-sm mf-prec-val-input" value="${valStr}" step="${spec.fineStep}" data-tkf-num="${spec.id}" aria-label="Nilai ${spec.label}" />
              <button type="button" class="btn btn-dark border-secondary-subtle mf-prec-step-btn" data-tkf-step="1" data-tkf-id="${spec.id}" aria-label="Tambah ${spec.label}">+</button>
              <button type="button" class="btn btn-xs mf-prec-kf-btn ${hasKfAtFrame ? 'btn-info text-dark' : 'btn-outline-info'}" data-tkf-diamond="${spec.prop}" title="Toggle Keyframe ${spec.label} @ F${frame}">
                <i class="bi ${hasKfAtFrame ? 'bi-diamond-fill' : 'bi-diamond'}"></i>
              </button>
              ${this._sliderInfoBtnHtml(spec.label, infoText)}
            </div>
          </div>
          <input type="range" class="form-range mf-sett-range" data-tkf-range="${spec.id}" data-tkf-slider="${spec.id}" min="${rangeMin}" max="${rangeMax}" step="${rangeStep}" value="${rangeVal}" aria-label="${spec.label}" />
        </div>
      `;
    }).join('');

    const appearanceSpecs = specsBundle.paramsByTab.appearance || [];
    const appearanceSpecById = new Map(appearanceSpecs.map((s) => [s.id, s]));
    const fontColorHex = KeyframeEngine.getColorAtFrame(layer, frame, KeyframeEngine.getDefaultPropValue(layer, 'color'), 'color');
    const strokeColorHex = KeyframeEngine.getColorAtFrame(layer, frame, KeyframeEngine.getDefaultPropValue(layer, 'strokeColor'), 'strokeColor');
    const gradColor2Hex = KeyframeEngine.getColorAtFrame(layer, frame, KeyframeEngine.getDefaultPropValue(layer, 'gradientColor2'), 'gradientColor2');
    const strokeGradColor2Hex = KeyframeEngine.getColorAtFrame(layer, frame, KeyframeEngine.getDefaultPropValue(layer, 'strokeGradientColor2'), 'strokeGradientColor2');
    const fillSwatchPreview = ts.gradientEnabled
      ? `linear-gradient(${Number(ts.gradientAngle ?? 135)}deg, ${fontColorHex}, ${gradColor2Hex})`
      : fontColorHex;
    const outlineRingColor = outlineActive ? strokeColorHex : 'rgba(148,163,184,0.45)';

    let tabBodyHtml = '';
    if (activeTab === 'typography') {
      const isBold = Number(ts.fontWeight || tp.fontWeight || 700) >= 600;
      const isItalic = Boolean(tp.italic);
      const isUnderline = Boolean(tp.underline);
      const textCase = tp.textCase || 'normal';
      const align = tp.align || 'center';
      const allCatalog = this._getUnifiedFontCatalog();
      const customFonts = this.app.customFonts || [];
      const fontCats = ['all', 'Display', 'Sans', 'Serif', 'Script', 'Hand', 'Tech', 'Pixel', 'Mono', 'Rounded', 'Comic', 'Retro', ...(customFonts.length ? ['Custom'] : []), 'System'];
      const q = String(this.fontSearchQuery || '').trim().toLowerCase();
      const filteredFonts = allCatalog.filter((f) => {
        const catOk = this.activeFontCat === 'all' || f.category === this.activeFontCat;
        const qOk = !q || f.label.toLowerCase().includes(q) || f.category.toLowerCase().includes(q) || f.sample.toLowerCase().includes(q);
        return catOk && qOk;
      });
      const drawerOpen = Boolean(this._textColorDrawerOpen);
      const drawerTab = ['fill', 'outline', 'shadow', 'glow'].includes(this._textColorDrawerTab)
        ? this._textColorDrawerTab
        : 'fill';
      const strokeWidthSpec = appearanceSpecById.get('strokeWidth');

      let drawerBodyHtml = '';
      if (drawerOpen) {
        if (drawerTab === 'fill') {
          drawerBodyHtml = this._renderPaletteColorCardHtml({
            cardId: 'drawer_font_color',
            title: 'Warna Teks (50 Warna)',
            colorProp: 'color',
            hexVal: fontColorHex,
            gradToggleProp: 'gradientEnabled',
            gradEnabled: Boolean(ts.gradientEnabled),
            gradColor2Prop: 'gradientColor2',
            gradColor2Hex,
            gradAngleProp: 'gradientAngle',
            gradAngle: ts.gradientAngle ?? 135,
            layer,
            frame,
            disabled: false,
            compact: true
          });
        } else if (drawerTab === 'outline') {
          drawerBodyHtml = `
            ${this._renderPaletteColorCardHtml({
              cardId: 'drawer_outline_color',
              title: 'Warna Outline (50 Warna)',
              colorProp: 'strokeColor',
              hexVal: strokeColorHex,
              gradToggleProp: 'strokeGradientEnabled',
              gradEnabled: Boolean(ts.strokeGradientEnabled),
              gradColor2Prop: 'strokeGradientColor2',
              gradColor2Hex: strokeGradColor2Hex,
              gradAngleProp: 'strokeGradientAngle',
              gradAngle: ts.strokeGradientAngle ?? 135,
              layer,
              frame,
              disabled: !outlineActive,
              lockedReason: 'Ketuk warna di bawah atau aktifkan switch untuk menyalakan Outline.',
              enableBtnId: 'btnDrawerEnableOutline',
              enableSwitchProp: 'outlineEnabled',
              compact: true
            })}
            ${outlineActive && strokeWidthSpec ? `<div class="mt-2">${renderSliderCardsHtml([strokeWidthSpec])}</div>` : ''}
          `;
        } else if (drawerTab === 'shadow') {
          drawerBodyHtml = this._renderCapCutShadowCardHtml({
            layer,
            frame,
            ts,
            tp,
            specsById: appearanceSpecById,
            renderSliderCardsHtml,
            compact: true
          });
        } else {
          drawerBodyHtml = this._renderTextGlowCardHtml({
            layer,
            frame,
            ts,
            tp,
            specsById: appearanceSpecById,
            renderSliderCardsHtml,
            compact: true
          });
        }
      }

      tabBodyHtml = `
        <div class="mf-text-kf-param-card mb-2">
          <div class="d-flex align-items-center justify-content-between mb-1">
            <label for="tkfTextInput" class="small fw-semibold text-info mb-0"><i class="bi bi-pencil-square me-1"></i>Edit Teks</label>
            <span class="small text-secondary font-monospace" style="font-size:0.62rem;">${String(tp.fontFamily || 'sans-serif')}</span>
          </div>
          <textarea id="tkfTextInput" class="form-control form-control-sm mf-typo-textarea mb-2" rows="2" placeholder="Ketik teks di sini...">${this.esc(tp.text || '')}</textarea>
          <div class="mf-typo-format-bar">
            <button type="button" id="tkfBtnBold" class="mf-typo-fmt-btn fw-bold ${isBold ? 'active' : ''}" title="Bold" aria-label="Bold">B</button>
            <button type="button" id="tkfBtnItalic" class="mf-typo-fmt-btn fst-italic ${isItalic ? 'active' : ''}" title="Italic" aria-label="Italic">I</button>
            <button type="button" id="tkfBtnUnderline" class="mf-typo-fmt-btn text-decoration-underline ${isUnderline ? 'active' : ''}" title="Underline" aria-label="Underline">U</button>
            <button type="button" id="tkfBtnColorTrigger" class="mf-typo-color-btn ${drawerOpen ? 'active' : ''}" title="Pilih Warna Teks, Outline, Shadow & Glow" aria-label="Pilih Warna Teks" aria-expanded="${drawerOpen ? 'true' : 'false'}">
              <span class="mf-typo-color-chip" style="background:${fillSwatchPreview};box-shadow:0 0 0 2px ${outlineRingColor};"></span>
              ${ts.glowEnabled ? `<span class="mf-typo-glow-dot" style="background:${ts.glowColor || '#A3FF12'};"></span>` : ''}
            </button>
            <div class="btn-group btn-group-sm" role="group" aria-label="Text Case">
              <button type="button" class="btn btn-xs ${textCase === 'normal' ? 'btn-info text-dark fw-bold' : 'btn-outline-secondary'}" data-tkf-case="normal" title="Normal Case">Aa</button>
              <button type="button" class="btn btn-xs ${textCase === 'upper' ? 'btn-info text-dark fw-bold' : 'btn-outline-secondary'}" data-tkf-case="upper" title="UPPERCASE">AA</button>
              <button type="button" class="btn btn-xs ${textCase === 'lower' ? 'btn-info text-dark fw-bold' : 'btn-outline-secondary'}" data-tkf-case="lower" title="lowercase">aa</button>
            </div>
            <div id="tkfAlignGroup" class="mf-word-align-group" role="group" aria-label="Text Alignment">
              <button type="button" class="mf-word-align-btn ${align === 'left' ? 'active' : ''}" data-tkf-align="left" title="Align Left (Rata Kiri)" aria-label="Align Left" aria-pressed="${align === 'left'}">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="1.5" y="2.5" width="13" height="1.6" rx="0.6"/>
                  <rect x="1.5" y="5.8" width="8.5" height="1.6" rx="0.6"/>
                  <rect x="1.5" y="9.1" width="13" height="1.6" rx="0.6"/>
                  <rect x="1.5" y="12.4" width="7" height="1.6" rx="0.6"/>
                </svg>
              </button>
              <button type="button" class="mf-word-align-btn ${align === 'center' ? 'active' : ''}" data-tkf-align="center" title="Center (Rata Tengah)" aria-label="Center" aria-pressed="${align === 'center'}">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="1.5" y="2.5" width="13" height="1.6" rx="0.6"/>
                  <rect x="3.75" y="5.8" width="8.5" height="1.6" rx="0.6"/>
                  <rect x="1.5" y="9.1" width="13" height="1.6" rx="0.6"/>
                  <rect x="4.5" y="12.4" width="7" height="1.6" rx="0.6"/>
                </svg>
              </button>
              <button type="button" class="mf-word-align-btn ${align === 'right' ? 'active' : ''}" data-tkf-align="right" title="Align Right (Rata Kanan)" aria-label="Align Right" aria-pressed="${align === 'right'}">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="1.5" y="2.5" width="13" height="1.6" rx="0.6"/>
                  <rect x="6" y="5.8" width="8.5" height="1.6" rx="0.6"/>
                  <rect x="1.5" y="9.1" width="13" height="1.6" rx="0.6"/>
                  <rect x="7.5" y="12.4" width="7" height="1.6" rx="0.6"/>
                </svg>
              </button>
              <button type="button" class="mf-word-align-btn ${align === 'justify' ? 'active' : ''}" data-tkf-align="justify" title="Justify (Rata Kanan-Kiri)" aria-label="Justify" aria-pressed="${align === 'justify'}">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="1.5" y="2.5" width="13" height="1.6" rx="0.6"/>
                  <rect x="1.5" y="5.8" width="13" height="1.6" rx="0.6"/>
                  <rect x="1.5" y="9.1" width="13" height="1.6" rx="0.6"/>
                  <rect x="1.5" y="12.4" width="13" height="1.6" rx="0.6"/>
                </svg>
              </button>
            </div>
            <div class="ms-auto d-flex align-items-center gap-2 px-2 py-1 rounded bg-dark">
              <label class="small fw-semibold mb-0 ${outlineActive ? 'text-info' : 'text-secondary'}" for="tkfOutlineToggle" style="font-size:0.72rem;">Outline</label>
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="tkfOutlineToggle" ${outlineActive ? 'checked' : ''} />
              </div>
            </div>
          </div>

          ${drawerOpen ? `
            <div id="tkfQuickColorDrawer" class="mf-quick-color-drawer mt-2 pt-2">
              <div class="d-flex align-items-center justify-content-between gap-1 mb-2 flex-wrap">
                <div class="btn-group btn-group-sm" role="group" aria-label="Target Warna dan Efek">
                  <button type="button" class="btn btn-xs ${drawerTab === 'fill' ? 'btn-info text-dark fw-bold' : 'btn-dark border-secondary-subtle'}" data-color-drawer-tab="fill">Warna Teks</button>
                  <button type="button" class="btn btn-xs ${drawerTab === 'outline' ? 'btn-info text-dark fw-bold' : 'btn-dark border-secondary-subtle'}" data-color-drawer-tab="outline">Outline</button>
                  <button type="button" class="btn btn-xs ${drawerTab === 'shadow' ? 'btn-info text-dark fw-bold' : 'btn-dark border-secondary-subtle'}" data-color-drawer-tab="shadow">Shadow</button>
                  <button type="button" class="btn btn-xs ${drawerTab === 'glow' ? 'btn-info text-dark fw-bold' : 'btn-dark border-secondary-subtle'}" data-color-drawer-tab="glow">Bercahaya</button>
                </div>
                <button type="button" id="tkfBtnCloseColorDrawer" class="btn btn-xs btn-outline-secondary py-0 px-2" title="Tutup Palet"><i class="bi bi-x-lg"></i></button>
              </div>
              ${drawerBodyHtml}
            </div>
          ` : ''}
        </div>

        ${outlineActive && !drawerOpen && strokeWidthSpec ? `<div class="mb-2">${renderSliderCardsHtml([strokeWidthSpec])}</div>` : ''}

        <div class="p-2 rounded bg-dark mf-text-kf-section-box mb-2">
          <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
            <span class="small fw-semibold text-info"><i class="bi bi-fonts me-1"></i>Preview Font Studio (${filteredFonts.length}/${allCatalog.length})</span>
            <div class="d-flex align-items-center gap-1">
              <a href="#" id="btnSettImportFont" class="small text-info text-decoration-none me-1" style="font-size:0.68rem;">+.TTF</a>
              <input id="inpFontSearch" type="search" class="form-control form-control-sm" style="max-width:130px;height:26px;font-size:0.72rem;" placeholder="Cari font..." value="${this.esc(this.fontSearchQuery)}" />
            </div>
          </div>
          <div class="mf-cat-scroll mb-2" data-scroll-key="sett_font_cats">
            ${fontCats.map((cat) => `
              <button type="button" class="btn btn-xs ${this.activeFontCat === cat ? 'btn-info text-dark fw-semibold' : 'btn-dark'} py-0 px-2 text-nowrap" data-font-cat="${cat}">${cat === 'all' ? `All (${allCatalog.length})` : cat}</button>
            `).join('')}
          </div>
          <div id="fontPickerLoadingBar" class="mf-font-loading-bar d-none" role="status" aria-live="polite">
            <span class="spinner-border spinner-border-sm text-info flex-shrink-0" aria-hidden="true"></span>
            <span id="lblFontLoadingProgress" class="text-truncate">Memuat tampilan font...</span>
          </div>
          <div id="fontPickerGrid" class="mf-font-picker-grid" data-scroll-key="sett_font_grid"></div>
        </div>

        <div class="d-flex flex-column gap-2" id="textKfParamsList">
          ${renderSliderCardsHtml(params)}
        </div>
        <div class="mf-text-kf-param-card mt-2">
          <div class="row g-2">
            <div class="col-12">
              <label for="tkfFallback" class="form-label small text-secondary mb-0">Fallback Font</label>
              <input id="tkfFallback" type="text" class="form-control form-control-sm" placeholder="system-ui, sans-serif" value="${this.esc(tp.fontFallback || 'system-ui, -apple-system, sans-serif')}" />
            </div>
            <div class="col-3">
              <label for="tkfMarginTop" class="form-label small text-secondary mb-0">Margin T</label>
              <input id="tkfMarginTop" type="number" min="0" max="120" class="form-control form-control-sm" value="${tp.margin?.top ?? 8}" />
            </div>
            <div class="col-3">
              <label for="tkfMarginRight" class="form-label small text-secondary mb-0">Margin R</label>
              <input id="tkfMarginRight" type="number" min="0" max="120" class="form-control form-control-sm" value="${tp.margin?.right ?? 18}" />
            </div>
            <div class="col-3">
              <label for="tkfMarginBottom" class="form-label small text-secondary mb-0">Margin B</label>
              <input id="tkfMarginBottom" type="number" min="0" max="120" class="form-control form-control-sm" value="${tp.margin?.bottom ?? 8}" />
            </div>
            <div class="col-3">
              <label for="tkfMarginLeft" class="form-label small text-secondary mb-0">Margin L</label>
              <input id="tkfMarginLeft" type="number" min="0" max="120" class="form-control form-control-sm" value="${tp.margin?.left ?? 18}" />
            </div>
          </div>
        </div>
      `;
    } else if (activeTab === 'appearance') {
      const handledIds = new Set(['color', 'shadowOpacity', 'shadowBlur', 'shadowDistance', 'shadowAngle', 'glowIntensity', 'glowRadius']);
      const sliderSpecs = params.filter((p) => p.type !== 'color' && !handledIds.has(p.id));

      tabBodyHtml = `
        <div class="d-flex flex-column gap-2" id="textKfParamsList">
          ${this._renderPaletteColorCardHtml({
            cardId: 'font_color',
            title: 'Warna Teks (50 Warna)',
            colorProp: 'color',
            hexVal: fontColorHex,
            gradToggleProp: 'gradientEnabled',
            gradEnabled: Boolean(ts.gradientEnabled),
            gradColor2Prop: 'gradientColor2',
            gradColor2Hex,
            gradAngleProp: 'gradientAngle',
            gradAngle: ts.gradientAngle ?? 135,
            layer,
            frame,
            disabled: false
          })}
          ${this._renderPaletteColorCardHtml({
            cardId: 'outline_color',
            title: 'Warna Outline (50 Warna)',
            colorProp: 'strokeColor',
            hexVal: strokeColorHex,
            gradToggleProp: 'strokeGradientEnabled',
            gradEnabled: Boolean(ts.strokeGradientEnabled),
            gradColor2Prop: 'strokeGradientColor2',
            gradColor2Hex: strokeGradColor2Hex,
            gradAngleProp: 'strokeGradientAngle',
            gradAngle: ts.strokeGradientAngle ?? 135,
            layer,
            frame,
            disabled: !outlineActive,
            lockedReason: 'Ketuk warna di bawah atau aktifkan switch Outline di kanan untuk mengatur warna & gradient.',
            enableBtnId: 'btnSettEnableOutline',
            enableSwitchProp: 'outlineEnabled'
          })}
          ${this._renderCapCutShadowCardHtml({
            layer,
            frame,
            ts,
            tp,
            specsById: appearanceSpecById,
            renderSliderCardsHtml
          })}
          ${this._renderTextGlowCardHtml({
            layer,
            frame,
            ts,
            tp,
            specsById: appearanceSpecById,
            renderSliderCardsHtml
          })}
          ${renderSliderCardsHtml(sliderSpecs)}
          ${this.renderLayer3DExtrudeCardHtml(layer)}
        </div>
      `;
    } else if (activeTab === 'template') {
      tabBodyHtml = `
        <div class="p-2 rounded bg-dark mf-text-kf-section-box">
          ${this._renderTextTemplateGridSection({
            mode: 'apply',
            activeTemplateId: layer.textTemplateId || null,
            scrollKey: 'sett_tpl_cats',
            searchId: 'inpSettTplSearch'
          })}
        </div>
      `;
    } else {
      tabBodyHtml = `
        <div class="d-flex flex-column gap-2" id="textKfParamsList">
          ${renderSliderCardsHtml(params)}
        </div>
      `;
    }

    const html = `
      <button type="button" id="btnTextAnimShortcut" class="mf-text-anim-shortcut mb-2" title="Buka panel Animation Text">
        <span class="d-flex align-items-center gap-2 min-w-0">
          <i class="bi bi-magic text-info flex-shrink-0"></i>
          <span class="fw-semibold small text-truncate">Animation Text</span>
          ${activeAnimSummary ? `<span class="badge bg-info-subtle text-info text-truncate" style="font-size:0.65rem;max-width:140px;">${this.esc(activeAnimSummary)}</span>` : ''}
        </span>
        <i class="bi bi-chevron-right text-info flex-shrink-0"></i>
      </button>

      <div class="mf-hscroll-tabs gap-1 mb-2 pb-1" data-scroll-key="text_kf_tabs" role="tablist">
        ${specsBundle.tabs.map((t) => `
          <button type="button" class="btn btn-sm ${activeTab === t.key ? 'btn-info text-dark fw-semibold' : 'btn-dark'}" data-text-kf-tab="${t.key}">
            <i class="bi ${t.icon} me-1"></i>${t.label}
          </button>
        `).join('')}
      </div>

      ${showScopeBar ? `
        <div class="mf-text-kf-scope-bar mb-2">
          <div class="small fw-semibold text-info d-flex align-items-center gap-1">
            <i class="bi bi-bullseye"></i><span>Target Parameter:</span>
          </div>
          <div class="btn-group btn-group-sm" role="group" aria-label="Target Scope">
            <button type="button" class="btn ${specsBundle.scope === 'text' ? 'btn-info text-dark fw-bold' : 'btn-outline-info'}" data-text-kf-scope="text">Teks</button>
            <button type="button" class="btn ${specsBundle.scope === 'outline' ? 'btn-info text-dark fw-bold' : 'btn-outline-info'}" data-text-kf-scope="outline">Outline</button>
            <button type="button" class="btn ${specsBundle.scope === 'both' ? 'btn-info text-dark fw-bold' : 'btn-outline-info'}" data-text-kf-scope="both">Keduanya</button>
          </div>
        </div>
      ` : ''}

      ${needsOutlineHint ? `
        <div class="alert alert-warning py-1 px-2 mb-2 d-flex align-items-center justify-content-between gap-2 small">
          <span><i class="bi bi-info-circle me-1"></i>Outline saat ini OFF — aktifkan Outline agar efek Outline terlihat.</span>
          <button id="btnQuickEnableOutline" type="button" class="btn btn-xs btn-warning text-dark fw-bold flex-shrink-0">Outline ON</button>
        </div>
      ` : ''}

      ${tabBodyHtml}
    `;

    this.setBodyHtmlPreservingScroll(body, html);

    // Shortcut to Animation Text panel
    body.querySelector('#btnTextAnimShortcut')?.addEventListener('click', () => this.app.openSheet('sheetKeyframes', null, null, 'Animation Text'));
    body.querySelector('#btnQuickEnableOutline')?.addEventListener('click', () => {
      this.app.setTextInspectorProp(layer, 'outlineEnabled', true, true);
      this.renderTextKeyframePanel({ force: true });
    });
    body.querySelector('#btnSettEnableOutline')?.addEventListener('click', () => {
      this.app.setTextInspectorProp(layer, 'outlineEnabled', true, true);
      this.renderTextKeyframePanel({ force: true });
    });
    body.querySelector('#btnDrawerEnableOutline')?.addEventListener('click', () => {
      this.app.setTextInspectorProp(layer, 'outlineEnabled', true, true);
      this.renderTextKeyframePanel({ force: true });
    });

    // Multi-tab switch
    body.querySelectorAll('[data-text-kf-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._isScrubbingTextKf = false;
        this.activeTextKfTab = btn.dataset.textKfTab;
        this.renderTextKeyframePanel({ force: true });
      });
    });

    // Target Scope switch (Teks / Outline / Keduanya)
    body.querySelectorAll('[data-text-kf-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.textKfTargetScope = btn.dataset.textKfScope;
        this.renderTextKeyframePanel({ force: true });
      });
    });

    // Typography tab controls
    if (activeTab === 'typography') {
      const txtInput = body.querySelector('#tkfTextInput');
      if (txtInput) {
        let origText = tp.text || '';
        let captured = false;
        let pushedUndo = false;
        const syncImePreviewViewport = () => {
          this.app.syncNativePreviewViewport?.(true);
          this.app.renderPreview?.();
          setTimeout(() => {
            this.app.syncNativePreviewViewport?.(true);
            this.app.renderPreview?.();
          }, 140);
        };
        txtInput.addEventListener('focus', () => {
          origText = tp.text || '';
          captured = true;
          syncImePreviewViewport();
        });
        txtInput.addEventListener('blur', () => {
          syncImePreviewViewport();
        });
        txtInput.addEventListener('input', (e) => {
          if (!captured) {
            origText = tp.text || '';
            captured = true;
          }
          if (!pushedUndo) {
            this.app.pushUndo?.();
            pushedUndo = true;
          }
          this._isScrubbingTextKf = true;
          this.app.setTextInspectorProp(layer, 'text', e.target.value, false);
        });
        txtInput.addEventListener('change', (e) => {
          const nextText = e.target.value;
          this._isScrubbingTextKf = false;
          captured = false;
          if (pushedUndo) {
            pushedUndo = false;
            this.app.setTextInspectorProp(layer, 'text', nextText, false);
            this.app.commitWithoutHistory?.();
          } else if (nextText !== origText) {
            if (layer.textProps) layer.textProps.text = origText;
            this.app.setTextInspectorProp(layer, 'text', nextText, true);
          }
        });
      }

      body.querySelector('#tkfBtnBold')?.addEventListener('click', () => {
        const curW = Number(ts.fontWeight || tp.fontWeight || 700);
        this.app.setTextInspectorProp(layer, 'fontWeight', curW >= 600 ? '400' : '800', true);
        this.renderTextKeyframePanel({ force: true });
      });
      body.querySelector('#tkfBtnItalic')?.addEventListener('click', () => {
        this.app.setTextInspectorProp(layer, 'italic', !tp.italic, true);
        this.renderTextKeyframePanel({ force: true });
      });
      body.querySelector('#tkfBtnUnderline')?.addEventListener('click', () => {
        this.app.setTextInspectorProp(layer, 'underline', !tp.underline, true);
        this.renderTextKeyframePanel({ force: true });
      });
      body.querySelectorAll('[data-tkf-case]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.app.setTextInspectorProp(layer, 'textCase', btn.dataset.tkfCase || 'normal', true);
          this.renderTextKeyframePanel({ force: true });
        });
      });
      body.querySelectorAll('[data-tkf-align]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.app.setTextInspectorProp(layer, 'align', btn.dataset.tkfAlign || 'center', true);
          this.renderTextKeyframePanel({ force: true });
        });
      });
      body.querySelector('#tkfBtnColorTrigger')?.addEventListener('click', () => {
        this._textColorDrawerOpen = !this._textColorDrawerOpen;
        this.renderTextKeyframePanel({ force: true });
      });
      body.querySelector('#tkfBtnCloseColorDrawer')?.addEventListener('click', () => {
        this._textColorDrawerOpen = false;
        this.renderTextKeyframePanel({ force: true });
      });
      body.querySelectorAll('[data-color-drawer-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._textColorDrawerTab = btn.dataset.colorDrawerTab || 'fill';
          this._textColorDrawerOpen = true;
          this.renderTextKeyframePanel({ force: true });
        });
      });
      body.querySelector('#tkfOutlineToggle')?.addEventListener('change', (e) => {
        this.app.setTextInspectorProp(layer, 'outlineEnabled', e.target.checked, true);
        this.renderTextKeyframePanel({ force: true });
      });

      body.querySelector('#btnSettImportFont')?.addEventListener('click', (e) => {
        e.preventDefault();
        this.app.importCustomFont?.();
      });
      body.querySelectorAll('[data-font-cat]').forEach((btn) => {
        btn.onclick = () => {
          this.activeFontCat = btn.dataset.fontCat || 'all';
          this._fontGridScrollTop = 0;
          this.renderTextKeyframePanel({ force: true });
        };
      });
      body.querySelector('#inpFontSearch')?.addEventListener('input', (e) => {
        this.fontSearchQuery = e.target.value || '';
        this._fontGridScrollTop = 0;
        const caret = e.target.selectionStart ?? this.fontSearchQuery.length;
        this.renderTextKeyframePanel({ force: true });
        const nextInp = body.querySelector('#inpFontSearch');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(caret, caret); } catch {}
        }
      });

      body.querySelector('#tkfFallback')?.addEventListener('change', (e) => {
        this.app.setTextInspectorProp(layer, 'fontFallback', e.target.value.trim() || 'system-ui, sans-serif', true);
      });
      const bindTkfMargin = (sel, key) => {
        body.querySelector(sel)?.addEventListener('change', (e) => {
          this.app.mutateProject(() => {
            if (!layer.textProps.margin || typeof layer.textProps.margin !== 'object') {
              layer.textProps.margin = { top: 8, right: 18, bottom: 8, left: 18 };
            }
            layer.textProps.margin[key] = Math.max(0, Math.min(120, Number(e.target.value) || 0));
          });
        });
      };
      bindTkfMargin('#tkfMarginTop', 'top');
      bindTkfMargin('#tkfMarginRight', 'right');
      bindTkfMargin('#tkfMarginBottom', 'bottom');
      bindTkfMargin('#tkfMarginLeft', 'left');

      const allCatalog = this._getUnifiedFontCatalog();
      const q = String(this.fontSearchQuery || '').trim().toLowerCase();
      const filteredFonts = allCatalog.filter((f) => {
        const catOk = this.activeFontCat === 'all' || f.category === this.activeFontCat;
        const qOk = !q || f.label.toLowerCase().includes(q) || f.category.toLowerCase().includes(q) || f.sample.toLowerCase().includes(q);
        return catOk && qOk;
      });
      this._mountAndHydrateFontGrid(body, filteredFonts, tp, layer);
    }

    // Template tab controls
    if (activeTab === 'template') {
      this._bindTextTemplateGridSection(body, {
        mode: 'apply',
        searchId: 'inpSettTplSearch',
        rerenderFn: () => this.renderTextKeyframePanel({ force: true }),
        onSelectTemplate: (tpl) => {
          if (tpl.textProps?.fontFamily) {
            this.app.ensureCanvasFontLoaded?.(tpl.textProps.fontFamily, tpl.textProps.fontWeight, tpl.textProps.italic);
          }
          let spawnedShapes = 0;
          this.app.mutateProject(() => {
            const res = TimelineEngine.applyTextTemplate(this.app.project, layer, tpl, {
              replaceText: !String(layer.textProps?.text || '').trim()
            });
            spawnedShapes = res?.shapeLayers?.length || 0;
          });
          this.app.showToast(spawnedShapes > 0
            ? `Applied "${tpl.label}" (+${spawnedShapes} shape animasi)`
            : `Applied "${tpl.label}" template`);
        }
      });
    }

    // 50-Color Palette, gradient mode/angle, CapCut shadow & glow controls (active in Typography drawer & Appearance tab)
    this._bindPaletteAndStyleCards(body, layer);
    if (activeTab === 'appearance') {
      this.bindLayer3DExtrudeEvents(body, layer);
    }
    body.querySelectorAll('[data-tkf-bool]').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        this.app.setTextInspectorProp(layer, chk.dataset.tkfBool, e.target.checked, true);
        this.renderTextKeyframePanel({ force: true });
      });
    });

    // Individual keyframe diamond toggles
    body.querySelectorAll('[data-tkf-diamond]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.toggleTextInspectorPropKeyframe(layer, btn.dataset.tkfDiamond, frame);
        this.renderTextKeyframePanel({ force: true });
      });
    });

    // Precision sliders + steppers + direct numeric inputs
    const extraDrawerSpecs = activeTab === 'typography'
      ? (specsBundle.paramsByTab.appearance || []).filter((p) => (
          p.id === 'strokeWidth' ||
          p.id === 'shadowOpacity' ||
          p.id === 'shadowBlur' ||
          p.id === 'shadowDistance' ||
          p.id === 'shadowAngle' ||
          p.id === 'glowIntensity' ||
          p.id === 'glowRadius'
        ))
      : [];
    const specById = new Map([...params, ...extraDrawerSpecs].filter((p) => p.type !== 'color').map((p) => [p.id, p]));
    const uiToRangePos = (spec, uiVal) => {
      const clamped = clamp(Number(uiVal), spec.min, spec.max);
      if (!spec.rangeExponent || spec.rangeExponent === 1 || spec.max <= spec.min) {
        return clamped;
      }
      const norm = clamp((clamped - spec.min) / (spec.max - spec.min), 0, 1);
      return Math.round(Math.pow(norm, 1 / spec.rangeExponent) * 1000);
    };
    const rangePosToUi = (spec, rangePos) => {
      const pos = Number(rangePos);
      if (!spec.rangeExponent || spec.rangeExponent === 1 || spec.max <= spec.min) {
        return pos;
      }
      const norm = clamp(pos / 1000, 0, 1);
      const val = spec.min + (spec.max - spec.min) * Math.pow(norm, spec.rangeExponent);
      return val >= 150 ? Math.round(val) : val;
    };
    const applySpecUiValue = (spec, nextUi, pushHistory = false) => {
      const clampedUi = clamp(Number(nextUi), spec.min, spec.max);
      const m = Math.pow(10, spec.decimals);
      const quantizedUi = Math.round(clampedUi * m) / m;
      const rawVal = typeof spec.toRaw === 'function' ? spec.toRaw(quantizedUi) : quantizedUi;

      const numEl = body.querySelector(`[data-tkf-num="${spec.id}"]`);
      const rangeEl = body.querySelector(`[data-tkf-range="${spec.id}"]`);
      const valStr = formatNum(quantizedUi, spec.decimals);
      if (numEl && document.activeElement !== numEl) numEl.value = valStr;
      if (rangeEl && document.activeElement !== rangeEl) rangeEl.value = String(uiToRangePos(spec, quantizedUi));

      this.app.setTextInspectorProp(layer, spec.prop, rawVal, pushHistory);
      return quantizedUi;
    };

    body.querySelectorAll('[data-tkf-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spec = specById.get(btn.dataset.tkfId);
        if (!spec) return;
        const dir = Number(btn.dataset.tkfStep) || 1;
        const numEl = body.querySelector(`[data-tkf-num="${spec.id}"]`);
        const curUi = Number(numEl?.value ?? this._readTextKfSpecValue(layer, frame, tf, ts, spec));
        const stepAmt = typeof spec.getButtonStep === 'function' ? spec.getButtonStep(curUi) : spec.fineStep;
        applySpecUiValue(spec, curUi + dir * stepAmt, true);
        this.renderTextKeyframePanel({ force: true });
      });
    });

    body.querySelectorAll('[data-tkf-num]').forEach((inp) => {
      const spec = specById.get(inp.dataset.tkfNum);
      if (!spec) return;
      inp.addEventListener('change', () => {
        const v = Number(inp.value);
        if (Number.isFinite(v)) {
          applySpecUiValue(spec, v, true);
          this.renderTextKeyframePanel({ force: true });
        }
      });
    });

    body.querySelectorAll('[data-tkf-range]').forEach((rangeEl) => {
      const spec = specById.get(rangeEl.dataset.tkfRange);
      if (!spec) return;
      let pushedUndo = false;
      const beginRangeScrub = () => {
        if (!pushedUndo) {
          this.app.pushUndo?.();
          pushedUndo = true;
        }
        this._isScrubbingTextKf = true;
      };
      rangeEl.addEventListener('pointerdown', beginRangeScrub);
      rangeEl.addEventListener('touchstart', beginRangeScrub, { passive: true });
      rangeEl.addEventListener('input', (e) => {
        beginRangeScrub();
        applySpecUiValue(spec, rangePosToUi(spec, Number(e.target.value)), false);
      });
      rangeEl.addEventListener('change', (e) => {
        this._isScrubbingTextKf = false;
        applySpecUiValue(spec, rangePosToUi(spec, Number(e.target.value)), !pushedUndo);
        if (pushedUndo) {
          pushedUndo = false;
          this.app.commitWithoutHistory?.();
        }
        this.renderTextKeyframePanel({ force: true });
      });
      rangeEl.addEventListener('pointercancel', () => {
        this._isScrubbingTextKf = false;
        pushedUndo = false;
      });
      rangeEl.addEventListener('dblclick', () => {
        if (spec.resetRaw === undefined) return;
        const resetUi = typeof spec.toUi === 'function' ? spec.toUi(spec.resetRaw) : spec.resetRaw;
        applySpecUiValue(spec, resetUi, true);
        this.renderTextKeyframePanel({ force: true });
      });
    });
  }

  static computeEnvSliderDragValue(startVal, deltaX, trackWidth, min, max, step) {
    const lo = Number.isFinite(Number(min)) ? Number(min) : 0;
    const hi = Number.isFinite(Number(max)) && Number(max) > lo ? Number(max) : lo + 100;
    const st = Number.isFinite(Number(step)) && Number(step) > 0 ? Number(step) : 1;
    const width = Math.max(24, Number(trackWidth) || 120);
    const base = Number.isFinite(Number(startVal)) ? Number(startVal) : lo;
    const dx = Number.isFinite(Number(deltaX)) ? Number(deltaX) : 0;
    const raw = base + (dx / width) * (hi - lo);
    const clamped = Math.max(lo, Math.min(hi, raw));
    const stepped = lo + Math.round((clamped - lo) / st) * st;
    return Math.max(lo, Math.min(hi, Number(stepped.toFixed(6))));
  }

  _envThumbTrackHtml(inputId, label, min, max, value) {
    const lo = Number(min);
    const hi = Number(max);
    const clamped = Math.max(lo, Math.min(hi, Number.isFinite(Number(value)) ? Number(value) : lo));
    const pct = clamp(((clamped - lo) / Math.max(1e-6, hi - lo)) * 100, 0, 100);
    return `
      <div class="mf-prec-slider-wrap mf-env-slider-wrap" data-env-slider-for="${this.esc(inputId)}">
        <div class="mf-prec-slider-track">
          <div class="mf-prec-slider-fill" style="width:${pct.toFixed(3)}%"></div>
          <div class="mf-prec-slider-thumb" role="slider" tabindex="0"
            aria-label="${this.esc(label)}"
            aria-valuemin="${lo}" aria-valuemax="${hi}" aria-valuenow="${clamped}"
            style="left:${pct.toFixed(3)}%"></div>
        </div>
      </div>`;
  }

  renderEnvironmentPanel(opts = {}) {
    if (!opts.force && (!this.isSheetOpen('sheetEnvironment') || this._isScrubbingEnv)) return;
    const body = document.getElementById('environmentBody');
    if (!body) return;
    const sel = this.app.getSelectedLayer();
    const envLayer = sel?.type === 'environment'
      ? sel
      : this.app.project?.layers?.find((l) => l.type === 'environment') || null;

    if (!envLayer) {
      body.innerHTML = `
        <div class="text-secondary small mb-2">Tambahkan partikel / objek environment 3D (salju, hujan, debu, cahaya, bintang, awan, bulan, matahari) atau atur langit, kabut, dan lantai reflektif 3D.</div>
        <div class="row g-2 mb-3">
          ${ENVIRONMENT_PRESETS.map((p) => `
            <div class="col-6">
              <button type="button" class="btn btn-sm btn-dark border-secondary-subtle w-100 py-2 d-flex align-items-center gap-2 text-start" data-create-env-preset="${p.id}">
                <i class="bi ${p.icon} text-info fs-5"></i>
                <div class="min-w-0">
                  <div class="fw-semibold small text-truncate">${this.esc(p.label)}</div>
                  <div class="text-secondary" style="font-size:0.65rem;">${p.count === 1 ? '1 objek 3D' : `${p.count} partikel`} · ${p.motionMode === 'free' ? 'Bebas' : 'Terarah'}</div>
                </div>
              </button>
            </div>
          `).join('')}
        </div>
        ${this._renderGlobalWorld3DCardHtml()}
      `;
      body.querySelectorAll('[data-create-env-preset]').forEach((btn) => {
        btn.onclick = () => this.app.addEnvironmentLayerAndOpen(btn.dataset.createEnvPreset);
      });
      this._bindGlobalWorld3DEvents(body);
      return;
    }

    const ep = envLayer.envProps || {};
    const pw = Math.max(320, Number(this.app.project?.width) || 1280);
    const ph = Math.max(320, Number(this.app.project?.height) || 720);
    const activePresetId = ep.presetId || 'spheres';
    const motionMode = ep.motionMode === 'free' ? 'free' : 'directed';
    const colorMode = (ep.randomColors === true || ep.colorMode === 'random') ? 'random' : 'dual';
    const isCelestial = ep.shape === 'sun' || ep.shape === 'moon';
    const baseSpread = computeDefaultEnvSpread(pw, ph, isCelestial);
    const spreadScale = Math.round(((Number(ep.spreadX) || baseSpread.spreadX) / baseSpread.spreadX) * 100);
    const envCountVal = Math.max(1, Math.min(220, Math.round(ep.count ?? 64)));
    const envSpeedVal = Math.max(0, Math.min(900, Math.round(ep.speed ?? 120)));
    const envAzVal = Math.max(-180, Math.min(180, Math.round(ep.dirAzimuth ?? 0)));
    const envElVal = Math.max(-90, Math.min(90, Math.round(ep.dirElevation ?? 0)));
    const envGravVal = Math.max(-350, Math.min(500, Math.round(ep.gravity ?? 0)));
    const envWindVal = Math.max(-300, Math.min(300, Math.round(ep.wind ?? 0)));
    const envTurbVal = Math.max(0, Math.min(180, Math.round(ep.turbulence ?? 30)));
    const envSpreadVal = Math.max(30, Math.min(300, spreadScale));
    const envDensityVal = Math.max(25, Math.min(300, Math.round((ep.density ?? 1.0) * 100)));
    const envSizeMinVal = Math.max(4, Math.min(360, Math.round(ep.sizeMin ?? 12)));
    const envSizeMaxVal = Math.max(6, Math.min(420, Math.round(ep.sizeMax ?? 42)));
    const envOpVal = Math.max(10, Math.min(100, Math.round((ep.opacity ?? 0.88) * 100)));

    body.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-1 gap-2">
        <span class="badge bg-info text-dark">${this.esc(envLayer.name)}</span>
        <div class="d-flex gap-1">
          <button type="button" id="btnEnvNewLayer" class="btn btn-xs btn-outline-info py-1 px-2"><i class="bi bi-plus-lg me-1"></i>Tambah Baru</button>
          <button type="button" id="btnEnvReseed" class="btn btn-xs btn-outline-light py-1 px-2"><i class="bi bi-shuffle me-1"></i>Acak Posisi</button>
        </div>
      </div>
      <div class="text-secondary mb-2" style="font-size:0.72rem;"><i class="bi bi-lock-fill me-1 text-info"></i>Objek Environment 3D tidak dapat digeser di kanvas — atur arah, kecepatan, gravitasi & pola gerak di sini.</div>

      <div class="small text-secondary mb-1">Preset Environment 3D</div>
      <div class="row g-1 mb-2">
        ${ENVIRONMENT_PRESETS.map((p) => `
          <div class="col-6">
            <button type="button" class="btn btn-xs w-100 py-2 px-2 d-flex align-items-center gap-2 text-start ${activePresetId === p.id ? 'btn-info text-dark fw-semibold' : 'btn-dark border-secondary-subtle'}" data-env-preset="${p.id}">
              <i class="bi ${p.icon} fs-6"></i>
              <span class="text-truncate" style="font-size:0.74rem;">${this.esc(p.label)}</span>
            </button>
          </div>
        `).join('')}
      </div>

      <div class="small text-secondary mb-1">Pola Pergerakan</div>
      <div class="btn-group btn-group-sm w-100 mb-2" role="group">
        <button type="button" class="btn ${motionMode === 'directed' ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}" data-env-motion="directed">
          <i class="bi bi-compass me-1"></i>Terarah (Arah &amp; Gravitasi)
        </button>
        <button type="button" class="btn ${motionMode === 'free' ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}" data-env-motion="free">
          <i class="bi bi-shuffle me-1"></i>Bebas (Acak Mengambang)
        </button>
      </div>

      <div class="small text-secondary mb-1">Pewarnaan Objek</div>
      <div class="btn-group btn-group-sm w-100 mb-3" role="group">
        <button type="button" class="btn ${colorMode === 'dual' ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}" data-env-color-mode="dual">
          <i class="bi bi-palette me-1"></i>2 Warna Pilihan
        </button>
        <button type="button" class="btn ${colorMode === 'random' ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}" data-env-color-mode="random">
          <i class="bi bi-rainbow me-1"></i>Warna Acak
        </button>
      </div>

      <div class="row g-2 mb-2">
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Jumlah Aktif <span id="lblEnvCount" class="text-info">${envCountVal}</span>`,
            infoTitle: 'Jumlah Objek Aktif',
            infoText: 'Mengatur banyaknya partikel atau elemen 3D environment yang tampil bersamaan di layar.'
          })}
          <input id="rngEnvCount" type="range" class="form-range" min="1" max="220" step="1" value="${envCountVal}" aria-label="Jumlah Aktif" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Kecepatan <span id="lblEnvSpeed" class="text-info">${envSpeedVal}</span>`,
            infoTitle: 'Kecepatan Partikel',
            infoText: 'Mengatur seberapa cepat partikel salju, hujan, bintang, atau cahaya bergerak melintasi ruang 3D.'
          })}
          <input id="rngEnvSpeed" type="range" class="form-range" min="0" max="900" step="5" value="${envSpeedVal}" aria-label="Kecepatan" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Arah Horizontal <span id="lblEnvAz" class="text-info">${envAzVal}°</span>`,
            infoTitle: 'Arah Horizontal',
            infoText: 'Mengatur sudut arah gerakan partikel ke kiri atau kanan secara horizontal.'
          })}
          <input id="rngEnvAz" type="range" class="form-range" min="-180" max="180" step="2" value="${envAzVal}" aria-label="Arah Horizontal" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Arah Vertikal <span id="lblEnvEl" class="text-info">${envElVal}°</span>`,
            infoTitle: 'Arah Vertikal',
            infoText: 'Mengatur sudut arah gerakan partikel ke atas atau ke bawah secara vertikal.'
          })}
          <input id="rngEnvEl" type="range" class="form-range" min="-90" max="90" step="2" value="${envElVal}" aria-label="Arah Vertikal" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Gravitasi <span id="lblEnvGrav" class="text-info">${envGravVal}</span>`,
            infoTitle: 'Gravitasi',
            infoText: 'Mengatur kekuatan tarikan jatuh ke bawah (positif) atau mengapung naik ke atas (negatif).'
          })}
          <input id="rngEnvGrav" type="range" class="form-range" min="-350" max="500" step="5" value="${envGravVal}" aria-label="Gravitasi" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Angin Samping <span id="lblEnvWind" class="text-info">${envWindVal}</span>`,
            infoTitle: 'Angin Samping',
            infoText: 'Menambahkan dorongan tiupan angin menyamping ke kiri atau kanan pada partikel 3D.'
          })}
          <input id="rngEnvWind" type="range" class="form-range" min="-300" max="300" step="5" value="${envWindVal}" aria-label="Angin Samping" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Turbulensi <span id="lblEnvTurb" class="text-info">${envTurbVal}</span>`,
            infoTitle: 'Turbulensi',
            infoText: 'Menambahkan goyangan atau pusaran acak alami agar gerak partikel tidak terlalu kaku.'
          })}
          <input id="rngEnvTurb" type="range" class="form-range" min="0" max="180" step="2" value="${envTurbVal}" aria-label="Turbulensi" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Luas Area 3D <span id="lblEnvSpread" class="text-info">${envSpreadVal}%</span>`,
            infoTitle: 'Luas Area 3D',
            infoText: 'Mengatur jangkauan ruang X, Y, dan Z partikel secara berkesinambungan sambil menjaga kepadatan tetap seragam.'
          })}
          <input id="rngEnvSpread" type="range" class="form-range" min="30" max="300" step="5" value="${envSpreadVal}" aria-label="Luas Area 3D" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Kerapatan <span id="lblEnvDensity" class="text-info">${envDensityVal}%</span>`,
            infoTitle: 'Kerapatan Partikel',
            infoText: 'Menambah atau mengurangi kerapatan partikel secara halus di dalam Luas Area 3D tanpa mempersempit jangkauannya.'
          })}
          <input id="rngEnvDensity" type="range" class="form-range" min="25" max="300" step="5" value="${envDensityVal}" aria-label="Kerapatan" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Ukuran Min <span id="lblEnvSizeMin" class="text-info">${envSizeMinVal}px</span>`,
            infoTitle: 'Ukuran Minimum',
            infoText: 'Mengatur ukuran terkecil dari partikel environment 3D yang dimunculkan.'
          })}
          <input id="rngEnvSizeMin" type="range" class="form-range" min="4" max="360" step="2" value="${envSizeMinVal}" aria-label="Ukuran Min" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Ukuran Max <span id="lblEnvSizeMax" class="text-info">${envSizeMaxVal}px</span>`,
            infoTitle: 'Ukuran Maksimum',
            infoText: 'Mengatur ukuran terbesar dari partikel environment 3D yang dimunculkan.'
          })}
          <input id="rngEnvSizeMax" type="range" class="form-range" min="6" max="420" step="2" value="${envSizeMaxVal}" aria-label="Ukuran Max" />
        </div>
        <div class="col-6">
          ${this._sliderHeadHtml({
            labelHtml: `Opasitas <span id="lblEnvOp" class="text-info">${envOpVal}%</span>`,
            infoTitle: 'Opasitas Environment',
            infoText: 'Mengatur tingkat ketransparanan partikel atau cahaya environment terhadap video utama.'
          })}
          <input id="rngEnvOp" type="range" class="form-range" min="10" max="100" step="2" value="${envOpVal}" aria-label="Opasitas" />
        </div>
        ${colorMode === 'random'
          ? `
          <div class="col-6 d-flex flex-column justify-content-end">
            <label class="form-label small text-secondary mb-1">Palet Acak Multi-Warna</label>
            <button type="button" id="btnEnvShuffleColors" class="btn btn-sm btn-outline-info w-100 d-flex align-items-center justify-content-center gap-2">
              <span class="d-inline-flex gap-1" aria-hidden="true">
                <span style="width:8px;height:8px;border-radius:50%;background:#A3FF12;"></span>
                <span style="width:8px;height:8px;border-radius:50%;background:#FF5E7E;"></span>
                <span style="width:8px;height:8px;border-radius:50%;background:#FACC15;"></span>
                <span style="width:8px;height:8px;border-radius:50%;background:#22C55E;"></span>
              </span>
              <span>Acak Warna</span>
            </button>
          </div>`
          : `
          <div class="col-6 d-flex align-items-end gap-2">
            <div class="flex-grow-1">
              <label class="form-label small text-secondary mb-0">Warna 1</label>
              <input id="colEnv1" type="color" class="form-control form-control-color w-100" value="${ep.color || '#D4FF7A'}" />
            </div>
            <div class="flex-grow-1">
              <label class="form-label small text-secondary mb-0">Warna 2</label>
              <input id="colEnv2" type="color" class="form-control form-control-color w-100" value="${ep.color2 || '#A3FF12'}" />
            </div>
          </div>`}
      </div>

      <div class="d-flex flex-wrap gap-3 mt-1 mb-3">
        <div class="form-check form-switch mb-0">
          <input class="form-check-input" type="checkbox" id="chkEnvAdditive" ${ep.additive ? 'checked' : ''} />
          <label class="form-check-label small" for="chkEnvAdditive">Mode Pijar Cahaya (Additive Glow)</label>
        </div>
        <div class="form-check form-switch mb-0">
          <input class="form-check-input" type="checkbox" id="chkEnvFollowCam" ${ep.followCamera ? 'checked' : ''} />
          <label class="form-check-label small text-info" for="chkEnvFollowCam">Ikuti Ruang Kamera 3D</label>
        </div>
      </div>

      ${this._renderGlobalWorld3DCardHtml()}
    `;

    const applyEnvUpdate = (mutateFn, commit = false) => {
      if (!envLayer.envProps) envLayer.envProps = {};
      if (commit) {
        this.app.mutateProject(() => {
          mutateFn(envLayer.envProps);
        }, {});
      } else {
        mutateFn(envLayer.envProps);
        this.app.renderPreview();
      }
    };

    body.querySelector('#btnEnvNewLayer')?.addEventListener('click', () => {
      this.app.addEnvironmentLayerAndOpen(activePresetId);
    });
    body.querySelector('#btnEnvReseed')?.addEventListener('click', () => {
      applyEnvUpdate((p) => { p.seed = Math.floor(Math.random() * 900000) + 1000; }, true);
    });
    body.querySelector('#btnEnvShuffleColors')?.addEventListener('click', () => {
      applyEnvUpdate((p) => {
        p.colorMode = 'random';
        p.randomColors = true;
        p.colorSeed = Math.floor(Math.random() * 900000) + 1000;
      }, true);
    });
    body.querySelectorAll('[data-env-motion]').forEach((btn) => {
      btn.onclick = () => {
        const nextMode = btn.dataset.envMotion === 'free' ? 'free' : 'directed';
        applyEnvUpdate((p) => { p.motionMode = nextMode; }, true);
        this.renderEnvironmentPanel({ force: true });
      };
    });
    body.querySelectorAll('[data-env-color-mode]').forEach((btn) => {
      btn.onclick = () => {
        const nextColorMode = btn.dataset.envColorMode === 'random' ? 'random' : 'dual';
        applyEnvUpdate((p) => {
          p.colorMode = nextColorMode;
          p.randomColors = nextColorMode === 'random';
          if (nextColorMode === 'random' && !p.colorSeed) {
            p.colorSeed = Math.floor(Math.random() * 900000) + 1000;
          }
        }, true);
        this.renderEnvironmentPanel({ force: true });
      };
    });
    body.querySelectorAll('[data-env-preset]').forEach((btn) => {
      btn.onclick = () => {
        const preset = ENVIRONMENT_PRESETS.find((x) => x.id === btn.dataset.envPreset);
        if (!preset) return;
        this.app.mutateProject(() => {
          const w = Math.max(320, Number(this.app.project?.width) || 1280);
          const h = Math.max(320, Number(this.app.project?.height) || 720);
          const celestial = preset.shape === 'sun' || preset.shape === 'moon';
          const defaultSpread = computeDefaultEnvSpread(w, h, celestial);
          const prevColorMode = envLayer.envProps?.colorMode || 'dual';
          envLayer.name = `Env · ${preset.label}`;
          envLayer.blendMode = preset.additive ? 'add' : 'normal';
          envLayer.envProps = {
            ...(envLayer.envProps || {}),
            presetId: preset.id,
            shape: preset.shape,
            motionMode: preset.motionMode || 'directed',
            count: celestial ? preset.count : Math.min(220, Math.round(preset.count * 1.6)),
            dirAzimuth: preset.dirAzimuth,
            dirElevation: preset.dirElevation,
            speed: preset.speed,
            gravity: preset.gravity,
            wind: preset.wind,
            turbulence: preset.turbulence,
            sizeMin: preset.sizeMin,
            sizeMax: preset.sizeMax,
            density: envLayer.envProps?.density ?? 1.0,
            spreadX: defaultSpread.spreadX,
            spreadY: defaultSpread.spreadY,
            spreadZ: defaultSpread.spreadZ,
            color: preset.color,
            color2: preset.color2,
            colorMode: preset.colorMode || prevColorMode,
            randomColors: (preset.colorMode || prevColorMode) === 'random',
            opacity: preset.opacity,
            glow: preset.glow,
            additive: Boolean(preset.additive)
          };
        });
        this.renderEnvironmentPanel({ force: true });
      };
    });

    const syncSliderVisual = (sliderId, lblSelector, suffixText, value) => {
      const inp = body.querySelector(sliderId);
      if (!inp) return;
      const minV = Number(inp.min);
      const maxV = Number(inp.max);
      const v = Math.max(minV, Math.min(maxV, Number(value)));
      inp.value = String(v);
      const lblNode = body.querySelector(lblSelector);
      if (lblNode) lblNode.textContent = `${v}${suffixText}`;
    };

    const bindRange = (id, lblId, suffix, parseFn, applyFn, clampValFn = null) => {
      const el = body.querySelector(id);
      if (!el) return;
      const minV = Number(el.min);
      const maxV = Number(el.max);
      const stepV = Number(el.step) || 1;
      let dirty = false;

      const applyLive = (rawVal, commit = false) => {
        let v = parseFn(rawVal);
        if (typeof clampValFn === 'function') v = clampValFn(v);
        v = PanelsUI.computeEnvSliderDragValue(v, 0, 120, minV, maxV, stepV);
        syncSliderVisual(id, lblId, suffix, v);
        applyEnvUpdate((p) => applyFn(p, v), commit);
        return v;
      };

      el.addEventListener?.('pointerdown', () => {
        this._isScrubbingEnv = true;
        dirty = false;
      });
      el.oninput = (e) => {
        dirty = true;
        applyLive(e.target.value, false);
      };
      el.onchange = (e) => {
        dirty = false;
        this._isScrubbingEnv = false;
        applyLive(e.target.value, true);
      };
      const endScrub = () => {
        this._isScrubbingEnv = false;
        if (dirty) {
          dirty = false;
          applyLive(el.value, true);
        }
      };
      el.addEventListener?.('pointerup', endScrub);
      el.addEventListener?.('pointercancel', endScrub);
    };

    bindRange('#rngEnvCount', '#lblEnvCount', '', Number, (p, v) => { p.count = v; });
    bindRange('#rngEnvSpeed', '#lblEnvSpeed', '', Number, (p, v) => { p.speed = v; });
    bindRange('#rngEnvAz', '#lblEnvAz', '°', Number, (p, v) => { p.dirAzimuth = v; });
    bindRange('#rngEnvEl', '#lblEnvEl', '°', Number, (p, v) => { p.dirElevation = v; });
    bindRange('#rngEnvGrav', '#lblEnvGrav', '', Number, (p, v) => { p.gravity = v; });
    bindRange('#rngEnvWind', '#lblEnvWind', '', Number, (p, v) => { p.wind = v; });
    bindRange('#rngEnvTurb', '#lblEnvTurb', '', Number, (p, v) => { p.turbulence = v; });
    bindRange('#rngEnvSpread', '#lblEnvSpread', '%', Number, (p, v) => {
      const mul = v / 100;
      const w = Math.max(320, Number(this.app.project?.width) || 1280);
      const h = Math.max(320, Number(this.app.project?.height) || 720);
      const celestial = p.shape === 'sun' || p.shape === 'moon';
      const baseSpread = computeDefaultEnvSpread(w, h, celestial);
      p.spreadX = Math.round(baseSpread.spreadX * mul);
      p.spreadY = Math.round(baseSpread.spreadY * mul);
      p.spreadZ = Math.round(baseSpread.spreadZ * mul);
    });
    bindRange('#rngEnvDensity', '#lblEnvDensity', '%', Number, (p, v) => {
      p.density = Math.max(0.25, Math.min(3.0, v / 100));
    });
    bindRange('#rngEnvSizeMin', '#lblEnvSizeMin', 'px', Number, (p, v) => {
      p.sizeMin = v;
      if ((p.sizeMax || v) < v) {
        p.sizeMax = v;
        syncSliderVisual('#rngEnvSizeMax', '#lblEnvSizeMax', 'px', v);
      }
    });
    bindRange(
      '#rngEnvSizeMax',
      '#lblEnvSizeMax',
      'px',
      Number,
      (p, v) => { p.sizeMax = Math.max(p.sizeMin || 4, v); },
      (v) => Math.max(Number(envLayer.envProps?.sizeMin ?? 4), v)
    );
    bindRange('#rngEnvOp', '#lblEnvOp', '%', Number, (p, v) => { p.opacity = Math.max(0.05, Math.min(1, v / 100)); });

    body.querySelector('#colEnv1')?.addEventListener('input', (e) => {
      applyEnvUpdate((p) => { p.color = e.target.value; }, false);
    });
    body.querySelector('#colEnv1')?.addEventListener('change', (e) => {
      applyEnvUpdate((p) => { p.color = e.target.value; }, true);
    });
    body.querySelector('#colEnv2')?.addEventListener('input', (e) => {
      applyEnvUpdate((p) => { p.color2 = e.target.value; }, false);
    });
    body.querySelector('#colEnv2')?.addEventListener('change', (e) => {
      applyEnvUpdate((p) => { p.color2 = e.target.value; }, true);
    });
    body.querySelector('#chkEnvAdditive')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => {
        if (!envLayer.envProps) envLayer.envProps = {};
        envLayer.envProps.additive = e.target.checked;
        envLayer.blendMode = e.target.checked ? 'add' : 'normal';
      }, {});
    });
    body.querySelector('#chkEnvFollowCam')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => {
        if (!envLayer.envProps) envLayer.envProps = {};
        envLayer.envProps.followCamera = e.target.checked;
      }, {});
      this.app.showToast(e.target.checked ? 'Partikel mengikuti posisi kamera 3D' : 'Partikel mengikuti titik pusat dunia');
    });
    this._bindGlobalWorld3DEvents(body);
  }

  _renderGlobalWorld3DCardHtml() {
    const w3 = normalizeWorld3D(this.app.project?.world3d || DEFAULT_WORLD_3D);
    return `
      <div class="p-2 rounded bg-dark border border-secondary-subtle mt-2">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span class="small fw-semibold text-warning"><i class="bi bi-globe2 me-1"></i>Dunia 3D Global (Skybox, Fog &amp; Lantai)</span>
          <div class="form-check form-switch mb-0">
            <input class="form-check-input" type="checkbox" id="chkW3DShadows" ${w3.shadowsEnabled !== false ? 'checked' : ''} />
            <label class="form-check-label small text-secondary" for="chkW3DShadows">Bayangan 3D</label>
          </div>
        </div>

        <div class="small text-secondary mb-1">Latar Langit 3D (Skybox)</div>
        <div class="d-flex flex-wrap gap-1 mb-2">
          ${SKYBOX_PRESETS.map((sb) => `
            <button type="button" class="btn btn-xs ${w3.skybox === sb.id ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'} py-1 px-2" data-w3d-skybox="${sb.id}">${this.esc(sb.label)}</button>
          `).join('')}
        </div>

        <div class="row g-2 mb-2">
          <div class="col-6">
            <label class="form-label small text-secondary mb-0">Ambient Light (<span id="lblW3DAmbInt">${Math.round(w3.ambientIntensity * 100)}%</span>)</label>
            <input id="rngW3DAmbInt" type="range" min="0" max="250" step="5" class="form-range" value="${Math.round(w3.ambientIntensity * 100)}" />
          </div>
          <div class="col-6 d-flex align-items-end gap-2">
            <div class="flex-grow-1">
              <label class="form-label small text-secondary mb-0">Ambient Tint</label>
              <input id="colW3DAmb" type="color" class="form-control form-control-color form-control-sm w-100" value="${w3.ambientColor}" />
            </div>
            <div class="flex-grow-1">
              <label class="form-label small text-secondary mb-0">Terang Sky (<span id="lblW3DSkyInt">${w3.skyboxIntensity.toFixed(1)}x</span>)</label>
              <input id="rngW3DSkyInt" type="range" min="0.2" max="2.5" step="0.1" class="form-range" value="${w3.skyboxIntensity}" />
            </div>
          </div>
        </div>

        <div class="border-top border-secondary-subtle pt-2 mb-2">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="chkW3DFog" ${w3.fogEnabled ? 'checked' : ''} />
              <label class="form-check-label small fw-semibold text-info" for="chkW3DFog"><i class="bi bi-cloud-fog2 me-1"></i>Kabut Kedalaman (Depth Fog)</label>
            </div>
            <div class="btn-group btn-group-xs">
              <button type="button" class="btn ${w3.fogMode === 'linear' ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}" data-w3d-fogmode="linear">Linear</button>
              <button type="button" class="btn ${w3.fogMode === 'exp2' ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}" data-w3d-fogmode="exp2">Exp2</button>
            </div>
          </div>
          <div class="row g-2 ${w3.fogEnabled ? '' : 'opacity-50'}">
            <div class="col-3">
              <label class="form-label small text-secondary mb-0">Warna</label>
              <input id="colW3DFog" type="color" class="form-control form-control-color form-control-sm w-100" value="${w3.fogColor}" />
            </div>
            ${w3.fogMode === 'exp2' ? `
              <div class="col-9">
                <label class="form-label small text-secondary mb-0">Kerapatan Kabut (<span id="lblW3DFogDens">${(w3.fogDensity * 1000).toFixed(2)}</span>)</label>
                <input id="rngW3DFogDens" type="range" min="0.05" max="4" step="0.05" class="form-range" value="${(w3.fogDensity * 1000).toFixed(2)}" />
              </div>
            ` : `
              <div class="col-4">
                <label class="form-label small text-secondary mb-0">Near (<span id="lblW3DFogNear">${Math.round(w3.fogNear)}</span>)</label>
                <input id="rngW3DFogNear" type="range" min="50" max="2000" step="25" class="form-range" value="${Math.round(w3.fogNear)}" />
              </div>
              <div class="col-5">
                <label class="form-label small text-secondary mb-0">Far (<span id="lblW3DFogFar">${Math.round(w3.fogFar)}</span>)</label>
                <input id="rngW3DFogFar" type="range" min="300" max="6000" step="50" class="form-range" value="${Math.round(w3.fogFar)}" />
              </div>
            `}
          </div>
        </div>

        <div class="border-top border-secondary-subtle pt-2">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="chkW3DFloor" ${w3.floorEnabled ? 'checked' : ''} />
              <label class="form-check-label small fw-semibold text-success" for="chkW3DFloor"><i class="bi bi-layers-half me-1"></i>Lantai Reflektif 3D</label>
            </div>
            <div class="form-check form-switch mb-0">
              <input class="form-check-input" type="checkbox" id="chkW3DFloorGrid" ${w3.floorGrid !== false ? 'checked' : ''} />
              <label class="form-check-label small text-secondary" for="chkW3DFloorGrid">Grid</label>
            </div>
          </div>
          <div class="row g-2 ${w3.floorEnabled ? '' : 'opacity-50'}">
            <div class="col-3">
              <label class="form-label small text-secondary mb-0">Warna</label>
              <input id="colW3DFloor" type="color" class="form-control form-control-color form-control-sm w-100" value="${w3.floorColor}" />
            </div>
            <div class="col-3">
              <label class="form-label small text-secondary mb-0">Tinggi Y (<span id="lblW3DFloorY">${Math.round(w3.floorY)}</span>)</label>
              <input id="rngW3DFloorY" type="range" min="-700" max="300" step="10" class="form-range" value="${Math.round(w3.floorY)}" />
            </div>
            <div class="col-3">
              <label class="form-label small text-secondary mb-0">Cermin (<span id="lblW3DMirror">${Math.round(w3.floorMirror * 100)}%</span>)</label>
              <input id="rngW3DMirror" type="range" min="0" max="100" step="2" class="form-range" value="${Math.round(w3.floorMirror * 100)}" />
            </div>
            <div class="col-3">
              <label class="form-label small text-secondary mb-0">Kilau (<span id="lblW3DRough">${Math.round((1 - w3.floorRoughness) * 100)}%</span>)</label>
              <input id="rngW3DFloorRough" type="range" min="2" max="100" step="2" class="form-range" value="${Math.round(w3.floorRoughness * 100)}" />
            </div>
          </div>
        </div>
      </div>
    `;
  }

  _bindGlobalWorld3DEvents(body) {
    if (!body) return;
    const ensureW3D = () => {
      if (!this.app.project.world3d) this.app.project.world3d = { ...DEFAULT_WORLD_3D };
      return this.app.project.world3d;
    };
    const updateW3D = (fn, commit = false) => {
      if (commit) {
        this.app.mutateProject(() => { fn(ensureW3D()); });
      } else {
        fn(ensureW3D());
        this.app.renderPreview();
      }
    };
    const ensure3DOn = () => {
      if (!this.app.viewport3D?.enabled) this.app.setViewport3DEnabled(true);
    };

    body.querySelector('#chkW3DShadows')?.addEventListener('change', (e) => {
      updateW3D((w) => { w.shadowsEnabled = e.target.checked; }, true);
    });
    body.querySelectorAll('[data-w3d-skybox]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sbId = btn.dataset.w3dSkybox || 'none';
        updateW3D((w) => { w.skybox = sbId; }, true);
        if (sbId !== 'none') ensure3DOn();
        this.renderEnvironmentPanel({ force: true });
      });
    });
    body.querySelectorAll('[data-w3d-fogmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateW3D((w) => { w.fogMode = btn.dataset.w3dFogmode || 'linear'; w.fogEnabled = true; }, true);
        this.renderEnvironmentPanel({ force: true });
      });
    });
    body.querySelector('#chkW3DFog')?.addEventListener('change', (e) => {
      updateW3D((w) => { w.fogEnabled = e.target.checked; }, true);
      if (e.target.checked) ensure3DOn();
      this.renderEnvironmentPanel({ force: true });
    });
    body.querySelector('#chkW3DFloor')?.addEventListener('change', (e) => {
      updateW3D((w) => { w.floorEnabled = e.target.checked; }, true);
      if (e.target.checked) ensure3DOn();
      this.renderEnvironmentPanel({ force: true });
    });
    body.querySelector('#chkW3DFloorGrid')?.addEventListener('change', (e) => {
      updateW3D((w) => { w.floorGrid = e.target.checked; }, true);
    });

    const bindColor = (sel, prop) => {
      const el = body.querySelector(sel);
      if (!el) return;
      el.addEventListener('input', (e) => updateW3D((w) => { w[prop] = e.target.value; }, false));
      el.addEventListener('change', (e) => updateW3D((w) => { w[prop] = e.target.value; }, true));
    };
    bindColor('#colW3DAmb', 'ambientColor');
    bindColor('#colW3DFog', 'fogColor');
    bindColor('#colW3DFloor', 'floorColor');

    const bindW3DRange = (sel, lblSel, prop, parseFn, fmtFn) => {
      const el = body.querySelector(sel);
      if (!el) return;
      let startVal = null;
      el.addEventListener('pointerdown', () => { startVal = ensureW3D()[prop]; });
      el.addEventListener('input', (e) => {
        if (startVal === null) startVal = ensureW3D()[prop];
        const v = parseFn(Number(e.target.value));
        const lbl = body.querySelector(lblSel);
        if (lbl) lbl.textContent = fmtFn(v, Number(e.target.value));
        updateW3D((w) => { w[prop] = v; }, false);
      });
      el.addEventListener('change', (e) => {
        const v = parseFn(Number(e.target.value));
        const w = ensureW3D();
        if (startVal !== null) w[prop] = startVal;
        startVal = null;
        updateW3D((d) => { d[prop] = v; }, true);
      });
    };
    bindW3DRange('#rngW3DAmbInt', '#lblW3DAmbInt', 'ambientIntensity', (n) => Math.max(0, Math.min(3, n / 100)), (_v, raw) => `${Math.round(raw)}%`);
    bindW3DRange('#rngW3DSkyInt', '#lblW3DSkyInt', 'skyboxIntensity', (n) => Math.max(0.1, Math.min(3, n)), (v) => `${v.toFixed(1)}x`);
    bindW3DRange('#rngW3DFogDens', '#lblW3DFogDens', 'fogDensity', (n) => Math.max(0.00005, Math.min(0.02, n / 1000)), (_v, raw) => Number(raw).toFixed(2));
    bindW3DRange('#rngW3DFogNear', '#lblW3DFogNear', 'fogNear', (n) => Math.max(20, n), (v) => String(Math.round(v)));
    bindW3DRange('#rngW3DFogFar', '#lblW3DFogFar', 'fogFar', (n) => Math.max(120, n), (v) => String(Math.round(v)));
    bindW3DRange('#rngW3DFloorY', '#lblW3DFloorY', 'floorY', (n) => n, (v) => String(Math.round(v)));
    bindW3DRange('#rngW3DMirror', '#lblW3DMirror', 'floorMirror', (n) => Math.max(0, Math.min(1, n / 100)), (_v, raw) => `${Math.round(raw)}%`);
    bindW3DRange('#rngW3DFloorRough', '#lblW3DRough', 'floorRoughness', (n) => Math.max(0.02, Math.min(1, n / 100)), (_v, raw) => `${Math.round(100 - raw)}%`);
  }

  renderLight3DPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetLight3D')) return;
    const body = document.getElementById('light3DBody');
    if (!body) return;
    const sel = this.app.getSelectedLayer();
    const layer = sel?.type === 'light3d'
      ? sel
      : this.app.project?.layers?.find((l) => l.type === 'light3d') || null;

    if (!layer) {
      this.setBodyHtmlPreservingScroll(body, `
        <div class="text-secondary small mb-2">Tambahkan Pencahayaan Studio 3D (Spotlight, Point Light, atau Directional Sun) yang menerangi teks, shape, dan model 3D serta dapat dianimasikan via keyframe.</div>
        <div class="row g-2">
          ${Object.values(LIGHT_3D_PRESETS).map((lp) => `
            <div class="col-4">
              <button type="button" class="btn btn-sm btn-dark border-secondary-subtle w-100 py-3 d-flex flex-column align-items-center gap-1" data-add-light-type="${lp.id}">
                <i class="bi ${lp.id === 'directional' ? 'bi-sun-fill text-warning' : (lp.id === 'point' ? 'bi-lightbulb-fill text-info' : 'bi-lamp-fill text-warning')} fs-4"></i>
                <span class="small fw-semibold">${this.esc(lp.label)}</span>
              </button>
            </div>
          `).join('')}
        </div>
      `);
      body.querySelectorAll('[data-add-light-type]').forEach((btn) => {
        btn.addEventListener('click', () => this.app.addLight3DLayerAndOpen(btn.dataset.addLightType));
      });
      return;
    }

    const frame = Math.max(0, Math.round(this.app.currentFrame || 0));
    const resolved = KeyframeEngine.resolveLightAtFrame(layer, frame);
    const lType = resolved.lightType || 'spot';
    const hasColorKf = KeyframeEngine.hasKeyframeAtFrame(layer, 'lightColor', frame);
    const hasIntKf = KeyframeEngine.hasKeyframeAtFrame(layer, 'lightIntensity', frame);
    const hasAngKf = KeyframeEngine.hasKeyframeAtFrame(layer, 'lightAngle', frame);
    const hasPenKf = KeyframeEngine.hasKeyframeAtFrame(layer, 'lightPenumbra', frame);
    const hasDistKf = KeyframeEngine.hasKeyframeAtFrame(layer, 'lightDistance', frame);
    const hasPosKf = ['x', 'y', 'z'].some((p) => KeyframeEngine.hasKeyframeAtFrame(layer, p, frame));
    const hasTgtKf = ['targetX', 'targetY', 'targetZ'].some((p) => KeyframeEngine.hasKeyframeAtFrame(layer, p, frame));

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex justify-content-between align-items-center mb-2 gap-2">
        <span class="badge bg-warning text-dark"><i class="bi bi-lightbulb-fill me-1"></i>${this.esc(layer.name)}</span>
        <div class="btn-group btn-group-xs">
          ${Object.values(LIGHT_3D_PRESETS).map((lp) => `
            <button type="button" class="btn ${lType === lp.id ? 'btn-warning text-dark fw-semibold' : 'btn-outline-secondary'}" data-light-type="${lp.id}">${this.esc(lp.label)}</button>
          `).join('')}
        </div>
      </div>

      <div class="row g-2 mb-2">
        <div class="col-4">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <label class="form-label small text-secondary mb-0">Warna</label>
            <button type="button" class="btn btn-xs ${hasColorKf ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" data-light-kf="lightColor"><i class="bi bi-diamond-fill"></i></button>
          </div>
          <input id="colLight3D" type="color" class="form-control form-control-color form-control-sm w-100" value="${resolved.color}" />
        </div>
        <div class="col-8">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <label class="form-label small text-secondary mb-0">Intensitas (<span id="lblLightInt">${resolved.intensity.toFixed(2)}</span>)</label>
            <button type="button" class="btn btn-xs ${hasIntKf ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" data-light-kf="lightIntensity"><i class="bi bi-diamond-fill"></i></button>
          </div>
          <input id="rngLightInt" type="range" min="0" max="5" step="0.05" class="form-range" value="${resolved.intensity}" />
        </div>
      </div>

      ${lType === 'spot' ? `
      <div class="row g-2 mb-2">
        <div class="col-6">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <label class="form-label small text-secondary mb-0">Sudut Sorot (<span id="lblLightAng">${Math.round(resolved.angle)}°</span>)</label>
            <button type="button" class="btn btn-xs ${hasAngKf ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" data-light-kf="lightAngle"><i class="bi bi-diamond-fill"></i></button>
          </div>
          <input id="rngLightAng" type="range" min="5" max="85" step="1" class="form-range" value="${Math.round(resolved.angle)}" />
        </div>
        <div class="col-6">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <label class="form-label small text-secondary mb-0">Softness (<span id="lblLightPen">${Math.round(resolved.penumbra * 100)}%</span>)</label>
            <button type="button" class="btn btn-xs ${hasPenKf ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" data-light-kf="lightPenumbra"><i class="bi bi-diamond-fill"></i></button>
          </div>
          <input id="rngLightPen" type="range" min="0" max="1" step="0.05" class="form-range" value="${resolved.penumbra}" />
        </div>
      </div>` : ''}

      ${lType !== 'directional' ? `
      <div class="mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <label class="form-label small text-secondary mb-0">Jarak Jangkauan (<span id="lblLightDist">${Math.round(resolved.distance)} px</span>)</label>
          <button type="button" class="btn btn-xs ${hasDistKf ? 'btn-info text-dark' : 'btn-outline-info'} py-0 px-1" data-light-kf="lightDistance"><i class="bi bi-diamond-fill"></i></button>
        </div>
        <input id="rngLightDist" type="range" min="200" max="9000" step="100" class="form-range" value="${Math.round(resolved.distance)}" />
      </div>` : ''}

      <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span class="small fw-semibold text-info">Posisi Lampu 3D</span>
          <button type="button" class="btn btn-xs ${hasPosKf ? 'btn-info text-dark fw-semibold' : 'btn-outline-info'} py-0 px-2" id="btnLightPosKf"><i class="bi bi-diamond-fill me-1"></i>Key Posisi</button>
        </div>
        <div class="row g-2">
          <div class="col-4"><label class="form-label small text-secondary mb-0">X</label><input id="inpLightX" type="number" class="form-control form-control-sm" value="${Math.round(resolved.x)}" /></div>
          <div class="col-4"><label class="form-label small text-secondary mb-0">Y</label><input id="inpLightY" type="number" class="form-control form-control-sm" value="${Math.round(resolved.y)}" /></div>
          <div class="col-4"><label class="form-label small text-secondary mb-0">Z</label><input id="inpLightZ" type="number" class="form-control form-control-sm" value="${Math.round(resolved.z)}" /></div>
        </div>
      </div>

      ${lType !== 'point' ? `
      <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span class="small fw-semibold text-warning">Target Arah Sorot (Aim)</span>
          <button type="button" class="btn btn-xs ${hasTgtKf ? 'btn-info text-dark fw-semibold' : 'btn-outline-info'} py-0 px-2" id="btnLightTgtKf"><i class="bi bi-diamond-fill me-1"></i>Key Target</button>
        </div>
        <div class="row g-2">
          <div class="col-4"><label class="form-label small text-secondary mb-0">Target X</label><input id="inpLightTgtX" type="number" class="form-control form-control-sm" value="${Math.round(resolved.targetX)}" /></div>
          <div class="col-4"><label class="form-label small text-secondary mb-0">Target Y</label><input id="inpLightTgtY" type="number" class="form-control form-control-sm" value="${Math.round(resolved.targetY)}" /></div>
          <div class="col-4"><label class="form-label small text-secondary mb-0">Target Z</label><input id="inpLightTgtZ" type="number" class="form-control form-control-sm" value="${Math.round(resolved.targetZ)}" /></div>
        </div>
      </div>` : ''}

      <div class="d-flex justify-content-between align-items-center mt-1">
        <div class="form-check form-switch mb-0">
          <input class="form-check-input" type="checkbox" id="chkLightCastShadow" ${resolved.castShadow ? 'checked' : ''} />
          <label class="form-check-label small" for="chkLightCastShadow">Proyeksikan Bayangan 3D (Cast Shadow)</label>
        </div>
        <button type="button" id="btnLightAddMore" class="btn btn-xs btn-outline-warning py-1 px-2"><i class="bi bi-plus-lg me-1"></i>Lampu Baru</button>
      </div>
    `);

    const lp = layer.lightProps || (layer.lightProps = {});
    const setLightProp = (propKey, kfProp, val, commit = true) => {
      const apply = () => {
        if (kfProp === 'x' || kfProp === 'y' || kfProp === 'z') {
          if (!layer.transform) layer.transform = {};
          if ((layer.keyframes?.[kfProp]?.length || 0) > 0) {
            KeyframeEngine.setKeyframe(layer, kfProp, frame, val);
          } else {
            layer.transform[kfProp] = val;
          }
        } else {
          if (kfProp && (layer.keyframes?.[kfProp]?.length || 0) > 0) {
            KeyframeEngine.setKeyframe(layer, kfProp, frame, val);
          } else {
            lp[propKey] = val;
          }
        }
      };
      if (commit) this.app.mutateProject(apply);
      else {
        apply();
        this.app.renderPreview();
      }
    };

    body.querySelectorAll('[data-light-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextType = btn.dataset.lightType;
        this.app.mutateProject(() => { lp.lightType = nextType; });
        this.renderLight3DPanel({ force: true });
      });
    });
    body.querySelector('#btnLightAddMore')?.addEventListener('click', () => this.app.addLight3DLayerAndOpen('spot'));
    body.querySelector('#chkLightCastShadow')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { lp.castShadow = e.target.checked; });
    });

    const colEl = body.querySelector('#colLight3D');
    colEl?.addEventListener('input', (e) => setLightProp('color', 'lightColor', e.target.value, false));
    colEl?.addEventListener('change', (e) => setLightProp('color', 'lightColor', e.target.value, true));

    const bindRange = (sel, lblSel, propKey, kfProp, fmtFn) => {
      const el = body.querySelector(sel);
      if (!el) return;
      el.addEventListener('input', (e) => {
        const v = Number(e.target.value);
        const lbl = body.querySelector(lblSel);
        if (lbl) lbl.textContent = fmtFn(v);
        setLightProp(propKey, kfProp, v, false);
      });
      el.addEventListener('change', (e) => {
        setLightProp(propKey, kfProp, Number(e.target.value), true);
      });
    };
    bindRange('#rngLightInt', '#lblLightInt', 'intensity', 'lightIntensity', (v) => v.toFixed(2));
    bindRange('#rngLightAng', '#lblLightAng', 'angle', 'lightAngle', (v) => `${Math.round(v)}°`);
    bindRange('#rngLightPen', '#lblLightPen', 'penumbra', 'lightPenumbra', (v) => `${Math.round(v * 100)}%`);
    bindRange('#rngLightDist', '#lblLightDist', 'distance', 'lightDistance', (v) => `${Math.round(v)} px`);

    const bindNum = (sel, propKey, kfProp) => {
      body.querySelector(sel)?.addEventListener('change', (e) => {
        setLightProp(propKey, kfProp, Number(e.target.value) || 0, true);
      });
    };
    bindNum('#inpLightX', 'x', 'x');
    bindNum('#inpLightY', 'y', 'y');
    bindNum('#inpLightZ', 'z', 'z');
    bindNum('#inpLightTgtX', 'targetX', 'targetX');
    bindNum('#inpLightTgtY', 'targetY', 'targetY');
    bindNum('#inpLightTgtZ', 'targetZ', 'targetZ');

    body.querySelectorAll('[data-light-kf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kfKey = btn.dataset.lightKf;
        const propName = kfKey === 'lightColor' ? 'color'
          : kfKey === 'lightIntensity' ? 'intensity'
          : kfKey === 'lightAngle' ? 'angle'
          : kfKey === 'lightPenumbra' ? 'penumbra' : 'distance';
        this.app.mutateProject(() => {
          if (KeyframeEngine.hasKeyframeAtFrame(layer, kfKey, frame)) {
            KeyframeEngine.removeKeyframe(layer, kfKey, frame);
          } else {
            KeyframeEngine.setKeyframe(layer, kfKey, frame, resolved[propName]);
          }
        });
        this.renderLight3DPanel({ force: true });
      });
    });
    body.querySelector('#btnLightPosKf')?.addEventListener('click', () => {
      this.app.mutateProject(() => {
        if (hasPosKf) {
          ['x', 'y', 'z'].forEach((k) => KeyframeEngine.removeKeyframe(layer, k, frame));
        } else {
          KeyframeEngine.setKeyframe(layer, 'x', frame, resolved.x);
          KeyframeEngine.setKeyframe(layer, 'y', frame, resolved.y);
          KeyframeEngine.setKeyframe(layer, 'z', frame, resolved.z);
        }
      });
      this.renderLight3DPanel({ force: true });
    });
    body.querySelector('#btnLightTgtKf')?.addEventListener('click', () => {
      this.app.mutateProject(() => {
        if (hasTgtKf) {
          ['targetX', 'targetY', 'targetZ'].forEach((k) => KeyframeEngine.removeKeyframe(layer, k, frame));
        } else {
          KeyframeEngine.setKeyframe(layer, 'targetX', frame, resolved.targetX);
          KeyframeEngine.setKeyframe(layer, 'targetY', frame, resolved.targetY);
          KeyframeEngine.setKeyframe(layer, 'targetZ', frame, resolved.targetZ);
        }
      });
      this.renderLight3DPanel({ force: true });
    });
  }

  renderModel3DPanel(opts = {}) {
    if (!opts.force && !this.isSheetOpen('sheetModel3D')) return;
    const body = document.getElementById('model3DBody');
    if (!body) return;
    const sel = this.app.getSelectedLayer();
    const layer = sel?.type === 'model3d'
      ? sel
      : this.app.project?.layers?.find((l) => l.type === 'model3d') || null;

    if (!layer) {
      this.setBodyHtmlPreservingScroll(body, `
        <div class="text-secondary small mb-3">Import objek atau karakter 3D berformat <strong>.GLB</strong> atau <strong>.GLTF</strong> dari penyimpanan perangkat tanpa menggandakan file asli.</div>
        <button id="btnModel3DImportEmpty" type="button" class="btn btn-sm mf-btn-accent w-100 py-2 fw-semibold">
          <i class="bi bi-box-seam me-2"></i>Import File Model 3D (.glb / .gltf)
        </button>
      `);
      body.querySelector('#btnModel3DImportEmpty')?.addEventListener('click', () => {
        this.app.pickAndImportModel3D();
      });
      return;
    }

    const media = this.app.mediaMap?.get(layer.mediaId) || null;
    const metaRec = media?.url ? SharedThreeWorld.getModelMetadata(media.url) : null;
    const mp = layer.modelProps || { animClipIndex: 0, animSpeed: 1.0, animLoop: true, modelScale: 1.0, materialPreset: 'original', castShadow: true, receiveShadow: true };
    const animations = metaRec?.animations || [];
    const frame = Math.max(0, Math.round(this.app.currentFrame || 0));
    const hasAnimKf = (layer.keyframes?.animTime?.length || 0) > 0;
    const hasAnimKfAtCur = KeyframeEngine.hasKeyframeAtFrame(layer, 'animTime', frame);
    const activeClipDur = animations[mp.animClipIndex || 0]?.duration || 5;
    const curAnimTime = hasAnimKf
      ? KeyframeEngine.getValueAtFrame(layer, 'animTime', frame, 0)
      : Math.min(activeClipDur, ((frame - layer.startFrame) / Math.max(1, this.app.project?.fps || 30)) * (mp.animSpeed ?? 1));

    const statsText = metaRec?.status === 'ready' && metaRec.stats
      ? `${metaRec.stats.meshCount || 0} mesh · ${(metaRec.stats.vertexCount || 0).toLocaleString()} vertex · ${animations.length} animasi`
      : (metaRec?.status === 'error' ? `Gagal muat: ${metaRec.error || 'format tidak didukung'}` : 'Memuat geometri .GLB/.GLTF...');

    this.setBodyHtmlPreservingScroll(body, `
      <div class="d-flex justify-content-between align-items-center mb-2 gap-2">
        <div class="min-w-0">
          <div class="small fw-semibold text-info text-truncate"><i class="bi bi-box-seam me-1"></i>${this.esc(layer.name)}</div>
          <div class="text-secondary" style="font-size:0.68rem;">${this.esc(statsText)}</div>
        </div>
        <button id="btnModel3DImportNew" type="button" class="btn btn-xs btn-outline-info py-1 px-2 flex-shrink-0">
          <i class="bi bi-plus-lg me-1"></i>Import Baru
        </button>
      </div>

      <div class="mb-2">
        <label class="form-label small text-secondary mb-0">Skala Model 3D (<span id="lblModelScale">${Number(mp.modelScale || 1).toFixed(2)}x</span>)</label>
        <input id="rngModelScale" type="range" min="0.1" max="5" step="0.05" class="form-range" value="${Number(mp.modelScale || 1)}" />
      </div>

      <div class="mb-2">
        <label class="form-label small text-secondary mb-1">Material / Tekstur Model</label>
        <div class="d-flex flex-wrap gap-1">
          <button type="button" class="btn btn-xs ${(mp.materialPreset || 'original') === 'original' ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'} py-0 px-2" data-model-mat="original">Asli Model</button>
          ${Object.values(MATERIAL_3D_PRESETS).map((p) => `
            <button type="button" class="btn btn-xs ${mp.materialPreset === p.id ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'} py-0 px-2" data-model-mat="${p.id}">${this.esc(p.label)}</button>
          `).join('')}
        </div>
      </div>

      ${animations.length > 0 ? `
      <div class="p-2 rounded bg-dark border border-secondary-subtle mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1 gap-2">
          <span class="small fw-semibold text-warning"><i class="bi bi-play-circle me-1"></i>Animasi Kerangka (Skeletal / GLTF)</span>
          <div class="form-check form-switch mb-0">
            <input class="form-check-input" type="checkbox" id="chkModelLoop" ${mp.animLoop !== false ? 'checked' : ''} />
            <label class="form-check-label small" for="chkModelLoop">Loop</label>
          </div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-7">
            <select id="selModelClip" class="form-select form-select-sm">
              ${animations.map((a, idx) => `
                <option value="${idx}" ${(mp.animClipIndex || 0) === idx ? 'selected' : ''}>${this.esc(a.name || `Anim ${idx + 1}`)} (${Number(a.duration || 0).toFixed(1)}s)</option>
              `).join('')}
            </select>
          </div>
          <div class="col-5">
            <label class="form-label small text-secondary mb-0">Speed (<span id="lblModelSpeed">${Number(mp.animSpeed ?? 1).toFixed(2)}x</span>)</label>
            <input id="rngModelSpeed" type="range" min="0" max="3" step="0.05" class="form-range" value="${Number(mp.animSpeed ?? 1)}" />
          </div>
        </div>
        <div>
          <div class="d-flex justify-content-between align-items-center mb-1">
            <label class="form-label small text-secondary mb-0">Waktu Animasi Keyframe (<span id="lblModelAnimTime">${Number(curAnimTime).toFixed(2)}s</span>)</label>
            <button id="btnModelAnimKf" type="button" class="btn btn-xs ${hasAnimKfAtCur ? 'btn-info text-dark fw-semibold' : 'btn-outline-info'} py-0 px-2"><i class="bi bi-diamond-fill"></i></button>
          </div>
          <input id="rngModelAnimTime" type="range" min="0" max="${Math.max(0.5, activeClipDur).toFixed(2)}" step="0.02" class="form-range" value="${Number(curAnimTime).toFixed(2)}" />
        </div>
      </div>` : ''}

      <div class="d-flex flex-wrap gap-3 mt-1">
        <div class="form-check form-switch mb-0">
          <input class="form-check-input" type="checkbox" id="chkModelCastShadow" ${mp.castShadow !== false ? 'checked' : ''} />
          <label class="form-check-label small text-secondary" for="chkModelCastShadow">Cast Shadow</label>
        </div>
        <div class="form-check form-switch mb-0">
          <input class="form-check-input" type="checkbox" id="chkModelRecvShadow" ${mp.receiveShadow !== false ? 'checked' : ''} />
          <label class="form-check-label small text-secondary" for="chkModelRecvShadow">Receive Shadow</label>
        </div>
      </div>
    `);

    const modelProps = layer.modelProps || (layer.modelProps = {});
    body.querySelector('#btnModel3DImportNew')?.addEventListener('click', () => this.app.pickAndImportModel3D());
    body.querySelector('#selModelClip')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { modelProps.animClipIndex = Math.max(0, Number(e.target.value) || 0); });
      this.renderModel3DPanel({ force: true });
    });
    body.querySelector('#chkModelLoop')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { modelProps.animLoop = e.target.checked; });
    });
    body.querySelector('#chkModelCastShadow')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { modelProps.castShadow = e.target.checked; });
    });
    body.querySelector('#chkModelRecvShadow')?.addEventListener('change', (e) => {
      this.app.mutateProject(() => { modelProps.receiveShadow = e.target.checked; });
    });
    body.querySelectorAll('[data-model-mat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.mutateProject(() => { modelProps.materialPreset = btn.dataset.modelMat || 'original'; });
        this.renderModel3DPanel({ force: true });
      });
    });

    const rngScale = body.querySelector('#rngModelScale');
    if (rngScale) {
      let s0 = modelProps.modelScale ?? 1;
      rngScale.addEventListener('pointerdown', () => { s0 = modelProps.modelScale ?? 1; });
      rngScale.addEventListener('input', (e) => {
        modelProps.modelScale = Number(e.target.value);
        const lbl = body.querySelector('#lblModelScale');
        if (lbl) lbl.textContent = `${Number(e.target.value).toFixed(2)}x`;
        this.app.renderPreview();
      });
      rngScale.addEventListener('change', (e) => {
        const nextV = Number(e.target.value);
        modelProps.modelScale = s0;
        this.app.mutateProject(() => { modelProps.modelScale = nextV; });
      });
    }
    const rngSpeed = body.querySelector('#rngModelSpeed');
    if (rngSpeed) {
      let sp0 = modelProps.animSpeed ?? 1;
      rngSpeed.addEventListener('pointerdown', () => { sp0 = modelProps.animSpeed ?? 1; });
      rngSpeed.addEventListener('input', (e) => {
        modelProps.animSpeed = Number(e.target.value);
        const lbl = body.querySelector('#lblModelSpeed');
        if (lbl) lbl.textContent = `${Number(e.target.value).toFixed(2)}x`;
        this.app.renderPreview();
      });
      rngSpeed.addEventListener('change', (e) => {
        const nextV = Number(e.target.value);
        modelProps.animSpeed = sp0;
        this.app.mutateProject(() => { modelProps.animSpeed = nextV; });
      });
    }
    const rngAnimTime = body.querySelector('#rngModelAnimTime');
    if (rngAnimTime) {
      rngAnimTime.addEventListener('input', (e) => {
        const tVal = Number(e.target.value) || 0;
        const lbl = body.querySelector('#lblModelAnimTime');
        if (lbl) lbl.textContent = `${tVal.toFixed(2)}s`;
        KeyframeEngine.setKeyframe(layer, 'animTime', frame, tVal);
        this.app.renderPreview();
      });
      rngAnimTime.addEventListener('change', (e) => {
        const tVal = Number(e.target.value) || 0;
        this.app.mutateProject(() => { KeyframeEngine.setKeyframe(layer, 'animTime', frame, tVal); });
        this.renderModel3DPanel({ force: true });
      });
    }
    body.querySelector('#btnModelAnimKf')?.addEventListener('click', () => {
      const tVal = Number(rngAnimTime?.value ?? curAnimTime) || 0;
      this.app.mutateProject(() => {
        if (KeyframeEngine.hasKeyframeAtFrame(layer, 'animTime', frame)) {
          KeyframeEngine.removeKeyframe(layer, 'animTime', frame);
        } else {
          KeyframeEngine.setKeyframe(layer, 'animTime', frame, tVal);
        }
      });
      this.renderModel3DPanel({ force: true });
    });
  }

  _presetKindMeta(kind) {
    const map = {
      text: { label: 'Teks', icon: 'bi-fonts', cls: 'text-info border-info-subtle' },
      shape: { label: 'Shape', icon: 'bi-pentagon-fill', cls: 'text-warning border-warning-subtle' },
      sticker: { label: 'Stiker/Emot', icon: 'bi-emoji-smile-fill', cls: 'text-warning border-warning-subtle' },
      gif: { label: 'GIF', icon: 'bi-filetype-gif', cls: 'text-success border-success-subtle' },
      image: { label: 'Gambar', icon: 'bi-image-fill', cls: 'text-success border-success-subtle' },
      video: { label: 'Video', icon: 'bi-film', cls: 'text-primary border-primary-subtle' },
      audio: { label: 'Audio', icon: 'bi-music-note-beamed', cls: 'text-info border-info-subtle' },
      effect: { label: 'Efek', icon: 'bi-stars', cls: 'text-info border-info-subtle' },
      other: { label: 'Layer', icon: 'bi-layers-fill', cls: 'text-light border-secondary-subtle' }
    };
    return map[kind] || map.other;
  }

  _presetCategoryLabel(cat) {
    const map = {
      all: 'Semua',
      text: 'Teks',
      combo: 'Campuran',
      media: 'Media',
      shape: 'Shape',
      sticker: 'Stiker',
      audio: 'Audio',
      other: 'Lainnya'
    };
    return map[cat] || 'Lainnya';
  }

  async renderPresetsPanel(opts = {}) {
    const body = document.getElementById('presetsBody');
    if (!body) return;

    // Avoid wiping active typing when background refresh triggers without force
    if (!opts.force) {
      const activeEl = document.activeElement;
      if (activeEl && body.contains(activeEl) && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return;
      }
    }

    const presets = await this.app.loadUserPresets({ force: Boolean(opts.reloadStorage) });
    const badge = document.getElementById('badgeUserPresetCount');
    if (badge) badge.textContent = String(presets.length);

    if (!this._presetUiState) {
      this._presetUiState = {
        filter: 'all',
        search: '',
        draftName: '',
        renamingId: null,
        confirmDeleteId: null
      };
    }
    const st = this._presetUiState;
    const projectLayers = Array.isArray(this.app.project?.layers) ? this.app.project.layers : [];
    const saveTarget = this.app.resolvePresetSaveTarget();
    const selectedEditorLayer = this.app.getSelectedLayer?.();
    const canApplyTextStyle = selectedEditorLayer?.type === 'text';

    // Category filter + search
    const q = String(st.search || '').trim().toLowerCase();
    const filtered = presets.filter((p) => {
      if (!p) return false;
      if (st.filter !== 'all' && p.category !== st.filter) return false;
      if (q) {
        const hay = `${p.name || ''} ${p.textSample || ''} ${this._presetCategoryLabel(p.category)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Build preset cards HTML
    const cardsHtml = filtered.length === 0
      ? `<div class="text-center py-4 px-3 rounded-3 border border-secondary-subtle bg-dark bg-opacity-50">
           <i class="bi bi-bookmark-star fs-3 text-secondary d-block mb-1"></i>
           <div class="small fw-semibold text-light">${presets.length === 0 ? 'Belum ada preset tersimpan' : 'Preset tidak ditemukan'}</div>
           <div class="text-secondary" style="font-size:0.74rem;">${presets.length === 0 ? 'Pilih 1 item di timeline atau grupkan beberapa item terlebih dahulu, lalu simpan sebagai preset untuk dipakai ulang.' : 'Coba ubah kata kunci pencarian atau filter kategori.'}</div>
         </div>`
      : filtered.map((p) => {
          const isSingleText = p.layerCount === 1 && p.layers?.[0]?.type === 'text';
          const countsEntries = Object.entries(p.typeCounts || {}).filter(([, n]) => Number(n) > 0);
          const typeChips = countsEntries.map(([k, n]) => {
            const meta = this._presetKindMeta(k);
            return `<span class="badge bg-dark border ${meta.cls} fw-normal" style="font-size:0.65rem;"><i class="bi ${meta.icon} me-1"></i>${n} ${meta.label}</span>`;
          }).join('');
          const firstThumb = (p.mediaItems || []).find((m) => m?.thumbUrl || (m?.type === 'image' && m?.url)) || null;
          const thumbSrc = firstThumb?.thumbUrl || (firstThumb?.type === 'image' ? firstThumb?.url : '') || '';
          const previewBox = thumbSrc
            ? `<div class="rounded-2 overflow-hidden flex-shrink-0 border border-secondary-subtle d-flex align-items-center justify-content-center" style="width:46px;height:46px;background:#0b1220;">
                 <img src="${this.esc(thumbSrc)}" alt="" style="width:100%;height:100%;object-fit:cover;" loading="lazy" />
               </div>`
            : isSingleText
              ? `<div class="rounded-2 flex-shrink-0 border border-info-subtle d-flex align-items-center justify-content-center px-1 text-center overflow-hidden" style="width:46px;height:46px;background:linear-gradient(135deg,#0f172a,#1e1b4b);color:${this.esc(p.textColor || '#ffffff')};font-family:${this.esc(p.textFont || 'sans-serif')};font-size:0.72rem;font-weight:700;line-height:1.1;">
                   ${this.esc((p.textSample || 'Aa').slice(0, 6))}
                 </div>`
              : `<div class="rounded-2 flex-shrink-0 border border-warning-subtle d-flex flex-column align-items-center justify-content-center" style="width:46px;height:46px;background:linear-gradient(135deg,#1f172a,#2b1c0e);">
                   <i class="bi bi-layers-fill text-warning" style="font-size:0.95rem;"></i>
                   <span class="text-warning fw-bold" style="font-size:0.6rem;line-height:1;">${p.layerCount || p.layers?.length || 1}x</span>
                 </div>`;
          const durLabel = `${Number(p.durationSec || 0).toFixed(1)}s`;
          const isRenaming = st.renamingId === p.id;
          const isConfirmDel = st.confirmDeleteId === p.id;

          return `
            <div class="col-12 col-md-6">
              <div class="p-2 rounded-3 border border-secondary-subtle bg-dark d-flex flex-column gap-2 h-100" data-preset-card="${this.esc(p.id)}">
                <div class="d-flex align-items-start gap-2">
                  ${previewBox}
                  <div class="min-w-0 flex-grow-1">
                    ${isRenaming
                      ? `<div class="input-group input-group-sm mb-1">
                           <input type="text" class="form-control bg-black text-light border-warning" data-preset-rename-input="${this.esc(p.id)}" value="${this.esc(p.name)}" maxlength="48" />
                           <button type="button" class="btn btn-warning text-dark" data-preset-rename-save="${this.esc(p.id)}" title="Simpan nama"><i class="bi bi-check-lg"></i></button>
                           <button type="button" class="btn btn-outline-secondary" data-preset-rename-cancel title="Batal"><i class="bi bi-x-lg"></i></button>
                         </div>`
                      : `<div class="d-flex align-items-center gap-1 min-w-0">
                           <div class="fw-semibold small text-truncate text-light">${this.esc(p.name)}</div>
                           <span class="badge bg-secondary bg-opacity-25 text-secondary border border-secondary-subtle ms-auto flex-shrink-0" style="font-size:0.62rem;">${this.esc(this._presetCategoryLabel(p.category))}</span>
                         </div>`}
                    <div class="text-secondary d-flex align-items-center gap-2" style="font-size:0.69rem;">
                      <span><i class="bi bi-layers me-1"></i>${p.layerCount || p.layers?.length || 0} item</span>
                      <span><i class="bi bi-clock me-1"></i>${durLabel}</span>
                      ${p.textSample ? `<span class="text-truncate" style="max-width:110px;">“${this.esc(p.textSample)}”</span>` : ''}
                    </div>
                    ${typeChips ? `<div class="d-flex flex-wrap gap-1 mt-1">${typeChips}</div>` : ''}
                  </div>
                </div>
                <div class="d-flex align-items-center gap-1 pt-1 border-top border-secondary-subtle border-opacity-50">
                  <button type="button" class="btn btn-sm btn-warning text-dark fw-semibold flex-grow-1 py-1" data-preset-insert="${this.esc(p.id)}" style="font-size:0.74rem;min-height:34px;">
                    <i class="bi bi-plus-circle-fill me-1"></i>Sisipkan
                  </button>
                  ${isSingleText && canApplyTextStyle
                    ? `<button type="button" class="btn btn-sm btn-outline-info py-1" data-preset-apply-style="${this.esc(p.id)}" style="font-size:0.72rem;min-height:34px;" title="Terapkan gaya & animasi ke teks terpilih">
                         <i class="bi bi-palette me-1"></i>Gaya
                       </button>`
                    : ''}
                  <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" data-preset-rename="${this.esc(p.id)}" style="min-height:34px;" title="Ubah nama" aria-label="Ubah nama preset">
                    <i class="bi bi-pencil"></i>
                  </button>
                  <button type="button" class="btn btn-sm ${isConfirmDel ? 'btn-danger' : 'btn-outline-danger'} py-1 px-2" data-preset-delete="${this.esc(p.id)}" style="min-height:34px;font-size:0.72rem;" title="${isConfirmDel ? 'Klik lagi untuk hapus' : 'Hapus preset'}" aria-label="Hapus preset">
                    ${isConfirmDel ? 'Hapus?' : '<i class="bi bi-trash"></i>'}
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join('');

    // Build save target summary section
    let saveCardBodyHtml = '';
    if (saveTarget.ready) {
      const idSet = new Set(saveTarget.layerIds);
      const targetCounts = {};
      for (const l of projectLayers) {
        if (!l || !idSet.has(l.id) || l.type === 'group') continue;
        const mObj = l.mediaId ? (this.app.mediaMap?.get(l.mediaId) || null) : null;
        const k = this.app._classifyPresetLayer(l, mObj);
        targetCounts[k] = (targetCounts[k] || 0) + 1;
      }
      const targetChips = Object.entries(targetCounts).map(([k, n]) => {
        const meta = this._presetKindMeta(k);
        return `<span class="badge bg-black border ${meta.cls} fw-normal" style="font-size:0.66rem;"><i class="bi ${meta.icon} me-1"></i>${n} ${meta.label}</span>`;
      }).join('');
      const modeBadge = saveTarget.isGroup
        ? `<span class="badge bg-warning text-dark" style="font-size:0.65rem;"><i class="bi bi-diagram-2-fill me-1"></i>Grup · ${saveTarget.count} item</span>`
        : `<span class="badge bg-info text-dark" style="font-size:0.65rem;"><i class="bi bi-square-fill me-1"></i>1 Item</span>`;

      saveCardBodyHtml = `
        <div class="d-flex flex-wrap align-items-center gap-1 mb-2">
          ${modeBadge}
          <span class="small text-light text-truncate">${this.esc(saveTarget.label)}</span>
          ${targetChips}
        </div>
        <div class="input-group input-group-sm">
          <input type="text" class="form-control bg-black text-light border-secondary-subtle" id="inpPresetName" placeholder="Nama preset (opsional)" value="${this.esc(st.draftName)}" maxlength="48" />
          <button type="button" class="btn btn-warning text-dark fw-semibold px-3" id="btnSaveUserPreset">
            <i class="bi bi-save2 me-1"></i>Simpan
          </button>
        </div>
        <div class="text-secondary mt-1" style="font-size:0.67rem;">
          ${saveTarget.isGroup ? 'Menyimpan seluruh isi grup beserta animasi, efek, keyframe &amp; media.' : 'Hanya menyimpan 1 item terpilih. Untuk menyimpan beberapa item sekaligus, jadikan grup dulu di timeline.'}
        </div>
      `;
    } else if (saveTarget.reason === 'must_group') {
      saveCardBodyHtml = `
        <div class="d-flex align-items-center justify-content-between gap-2 p-2 rounded-2 bg-warning bg-opacity-10 border border-warning-subtle">
          <div class="small text-light" style="font-size:0.74rem;">
            <i class="bi bi-diagram-2-fill text-warning me-1"></i>
            <strong>${saveTarget.count} item</strong> terpilih belum digrup. Jadikan grup dulu untuk menyimpan beberapa item sebagai 1 preset.
          </div>
          <button type="button" class="btn btn-sm btn-warning text-dark fw-semibold flex-shrink-0" id="btnGroupForPreset" style="font-size:0.72rem;min-height:32px;">
            <i class="bi bi-diagram-2 me-1"></i>Jadikan Grup
          </button>
        </div>
      `;
    } else {
      saveCardBodyHtml = `
        <div class="text-secondary small" style="font-size:0.74rem;">
          <i class="bi bi-info-circle me-1 text-info"></i>
          Pilih <strong>1 item</strong> di timeline untuk simpan preset tunggal, atau <strong>jadikan grup</strong> beberapa item terlebih dahulu untuk simpan preset campuran.
        </div>
      `;
    }

    const filters = ['all', 'text', 'combo', 'media', 'shape', 'sticker', 'audio'];

    body.innerHTML = `
      <div class="d-flex flex-column gap-2">
        <!-- SAVE NEW PRESET CARD -->
        <div class="p-2 rounded-3 border border-warning-subtle bg-dark bg-opacity-75">
          <div class="fw-semibold small text-warning d-flex align-items-center gap-1 mb-2">
            <i class="bi bi-bookmark-plus-fill"></i>
            <span>Simpan Preset Baru</span>
          </div>
          ${saveCardBodyHtml}
        </div>

        <!-- SEARCH & CATEGORY FILTER -->
        <div class="d-flex flex-column gap-1">
          <div class="input-group input-group-sm">
            <span class="input-group-text bg-dark text-secondary border-secondary-subtle"><i class="bi bi-search"></i></span>
            <input type="search" class="form-control bg-dark text-light border-secondary-subtle" id="inpPresetSearch" placeholder="Cari preset tersimpan..." value="${this.esc(st.search)}" />
          </div>
          <div class="d-flex gap-1 overflow-x-auto pb-1" style="scrollbar-width:none;">
            ${filters.map((fKey) => {
              const active = st.filter === fKey;
              return `<button type="button" class="btn btn-sm py-0 px-2 flex-shrink-0 ${active ? 'btn-info text-dark fw-semibold' : 'btn-outline-secondary'}" data-preset-filter="${fKey}" style="font-size:0.7rem;min-height:28px;">${this._presetCategoryLabel(fKey)}</button>`;
            }).join('')}
          </div>
        </div>

        <!-- SAVED PRESETS GRID -->
        <div class="row g-2">
          ${cardsHtml}
        </div>
      </div>
    `;

    // Wire events
    const inpName = body.querySelector('#inpPresetName');
    inpName?.addEventListener('input', (e) => {
      st.draftName = e.target.value;
    });
    inpName?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        body.querySelector('#btnSaveUserPreset')?.click();
      }
    });

    body.querySelector('#btnGroupForPreset')?.addEventListener('click', () => {
      const grouped = this.app.groupSelectedForPreset(saveTarget.ungroupedIds);
      if (grouped) {
        this.renderPresetsPanel({ force: true });
      }
    });

    body.querySelector('#btnSaveUserPreset')?.addEventListener('click', async () => {
      const freshTarget = this.app.resolvePresetSaveTarget();
      if (!freshTarget.ready) {
        this.app.showToast(
          freshTarget.reason === 'must_group'
            ? 'Jadikan grup dulu di timeline untuk menyimpan beberapa item sebagai preset'
            : 'Pilih 1 item atau 1 grup di timeline dulu'
        );
        this.renderPresetsPanel({ force: true });
        return;
      }
      const saved = await this.app.saveLayersAsPreset({
        name: st.draftName,
        layerIds: freshTarget.layerIds
      });
      if (saved) {
        st.draftName = '';
        st.confirmDeleteId = null;
        this.renderPresetsPanel({ force: true });
      }
    });

    const inpSearch = body.querySelector('#inpPresetSearch');
    inpSearch?.addEventListener('input', (e) => {
      st.search = e.target.value;
      const caret = e.target.selectionStart;
      this.renderPresetsPanel({ force: true }).then(() => {
        const nextInp = document.getElementById('inpPresetSearch');
        if (nextInp) {
          nextInp.focus();
          try { if (caret !== null) nextInp.setSelectionRange(caret, caret); } catch {}
        }
      });
    });

    body.querySelectorAll('[data-preset-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        st.filter = btn.getAttribute('data-preset-filter') || 'all';
        this.renderPresetsPanel({ force: true });
      });
    });

    body.querySelectorAll('[data-preset-insert]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-preset-insert');
        btn.disabled = true;
        try {
          await this.app.insertUserPreset(id);
        } finally {
          btn.disabled = false;
        }
      });
    });

    body.querySelectorAll('[data-preset-apply-style]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-preset-apply-style');
        btn.disabled = true;
        try {
          await this.app.insertUserPreset(id, { replaceTextStyleOnly: true });
        } finally {
          btn.disabled = false;
        }
      });
    });

    body.querySelectorAll('[data-preset-rename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-preset-rename');
        st.renamingId = st.renamingId === id ? null : id;
        st.confirmDeleteId = null;
        this.renderPresetsPanel({ force: true }).then(() => {
          const inp = body.querySelector(`[data-preset-rename-input="${id}"]`);
          inp?.focus();
          inp?.select?.();
        });
      });
    });

    body.querySelectorAll('[data-preset-rename-save]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-preset-rename-save');
        const inp = body.querySelector(`[data-preset-rename-input="${id}"]`);
        const val = String(inp?.value || '').trim();
        if (!val) return;
        await this.app.renameUserPreset(id, val);
        st.renamingId = null;
        this.renderPresetsPanel({ force: true });
      });
    });

    body.querySelectorAll('[data-preset-rename-input]').forEach((inp) => {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const id = inp.getAttribute('data-preset-rename-input');
          body.querySelector(`[data-preset-rename-save="${id}"]`)?.click();
        } else if (e.key === 'Escape') {
          st.renamingId = null;
          this.renderPresetsPanel({ force: true });
        }
      });
    });

    body.querySelectorAll('[data-preset-rename-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        st.renamingId = null;
        this.renderPresetsPanel({ force: true });
      });
    });

    body.querySelectorAll('[data-preset-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-preset-delete');
        if (st.confirmDeleteId !== id) {
          st.confirmDeleteId = id;
          st.renamingId = null;
          this.renderPresetsPanel({ force: true });
          return;
        }
        st.confirmDeleteId = null;
        await this.app.deleteUserPreset(id);
        this.renderPresetsPanel({ force: true });
      });
    });
  }

  esc(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
}
