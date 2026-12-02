/**
 * Adobe .cube 3D LUT parser, built-in film LUT presets, and RGBA atlas PNG generator
 * for OpenGL ES Preview & Direct GL Export.
 */

export const BUILTIN_LUT_PRESETS = [
  { id: 'none', label: 'No LUT', cat: 'all' },
  { id: 'cinematic_teal_orange', label: 'Teal & Orange LUT', cat: 'cinema' },
  { id: 'kodak_2383', label: 'Kodak 2383 Print', cat: 'cinema' },
  { id: 'fuji_eterna', label: 'Fuji Eterna 250D', cat: 'film' },
  { id: 'cyberpunk_neon', label: 'Cyber Neon 3D', cat: 'neon' },
  { id: 'warm_sunset', label: 'Golden Sunset', cat: 'warm' }
];

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Parses an Adobe .cube 3D LUT file into normalized Float32 RGB table.
 */
export function parseCubeLut(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Empty .cube file');
  }
  const lines = text.split(/\r?\n/);
  let title = 'Custom LUT';
  let size = 0;
  let domainMin = [0, 0, 0];
  let domainMax = [1, 1, 1];
  const entries = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#')) continue;
    const upper = raw.toUpperCase();
    if (upper.startsWith('TITLE')) {
      const m = raw.match(/TITLE\s+"?([^"]+)"?/i);
      if (m?.[1]) title = m[1].trim();
      continue;
    }
    if (upper.startsWith('LUT_3D_SIZE')) {
      const parts = raw.split(/\s+/);
      size = Math.round(Number(parts[1]) || 0);
      continue;
    }
    if (upper.startsWith('LUT_1D_SIZE')) {
      throw new Error('1D LUT not supported (requires 3D .cube LUT)');
    }
    if (upper.startsWith('DOMAIN_MIN')) {
      const p = raw.split(/\s+/).slice(1).map(Number);
      if (p.length >= 3 && p.every(Number.isFinite)) domainMin = p.slice(0, 3);
      continue;
    }
    if (upper.startsWith('DOMAIN_MAX')) {
      const p = raw.split(/\s+/).slice(1).map(Number);
      if (p.length >= 3 && p.every(Number.isFinite)) domainMax = p.slice(0, 3);
      continue;
    }
    if (/^[A-Z_]+/.test(upper)) continue;

    const nums = raw.split(/\s+/);
    if (nums.length >= 3) {
      const r = Number(nums[0]);
      const g = Number(nums[1]);
      const b = Number(nums[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        const dr = Math.max(1e-5, domainMax[0] - domainMin[0]);
        const dg = Math.max(1e-5, domainMax[1] - domainMin[1]);
        const db = Math.max(1e-5, domainMax[2] - domainMin[2]);
        entries.push(
          clamp01((r - domainMin[0]) / dr),
          clamp01((g - domainMin[1]) / dg),
          clamp01((b - domainMin[2]) / db)
        );
      }
    }
  }

  if (size < 4 || size > 64) {
    const inferred = Math.round(Math.cbrt(entries.length / 3));
    if (inferred >= 4 && inferred <= 64 && inferred * inferred * inferred * 3 === entries.length) {
      size = inferred;
    } else {
      throw new Error(`Invalid LUT_3D_SIZE (${size})`);
    }
  }
  const expectedFloats = size * size * size * 3;
  if (entries.length < expectedFloats) {
    throw new Error(`.cube data incomplete (${entries.length / 3} / ${size * size * size})`);
  }

  return {
    title,
    size,
    table: new Float32Array(entries.slice(0, expectedFloats))
  };
}

function generateProceduralLut(id, size = 16) {
  const table = new Float32Array(size * size * size * 3);
  const denom = Math.max(1, size - 1);
  let ptr = 0;

  for (let bi = 0; bi < size; bi++) {
    const b = bi / denom;
    for (let gi = 0; gi < size; gi++) {
      const g = gi / denom;
      for (let ri = 0; ri < size; ri++) {
        const r = ri / denom;
        let nr = r;
        let ng = g;
        let nb = b;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        if (id === 'cinematic_teal_orange') {
          const shadowW = Math.pow(clamp01(1 - lum), 1.4);
          const highW = Math.pow(clamp01(lum), 1.3);
          nr = nr * (1 - 0.12 * shadowW) + 0.04 * highW + 0.11 * Math.max(0, r - b) * highW;
          ng = ng + 0.04 * shadowW - 0.02 * highW;
          nb = nb + 0.16 * shadowW - 0.10 * highW;
          // Mild film S-curve
          nr = nr * nr * (3 - 2 * nr) * 0.35 + nr * 0.65;
          ng = ng * ng * (3 - 2 * ng) * 0.35 + ng * 0.65;
          nb = nb * nb * (3 - 2 * nb) * 0.35 + nb * 0.65;
        } else if (id === 'kodak_2383') {
          // Print film density + rich contrast + slight warm highlights / cool blacks
          const sCurve = (x) => clamp01(0.03 + 0.94 * (x * x * (3 - 2 * x)));
          nr = sCurve(nr * 1.04 + 0.01 * lum);
          ng = sCurve(ng * 1.01);
          nb = sCurve(nb * 0.94 + 0.03 * (1 - lum));
          const satMix = 1.12;
          const nl = 0.299 * nr + 0.587 * ng + 0.114 * nb;
          nr = nl + (nr - nl) * satMix;
          ng = nl + (ng - nl) * satMix;
          nb = nl + (nb - nl) * satMix;
        } else if (id === 'fuji_eterna') {
          // Soft low-contrast cinema log-like muted highlights + emerald/cyan shadows
          const lift = (x) => clamp01(0.055 + x * 0.89);
          nr = lift(nr * 0.97 + 0.015 * lum);
          ng = lift(ng * 1.03 + 0.02 * (1 - lum));
          nb = lift(nb * 1.02 + 0.015 * (1 - lum));
          const nl = 0.299 * nr + 0.587 * ng + 0.114 * nb;
          nr = nl + (nr - nl) * 0.86;
          ng = nl + (ng - nl) * 0.88;
          nb = nl + (nb - nl) * 0.88;
        } else if (id === 'cyberpunk_neon') {
          const shadowW = clamp01(1 - lum * 1.15);
          const highW = clamp01((lum - 0.35) * 1.5);
          nr = nr * 1.08 + 0.14 * highW - 0.06 * shadowW;
          ng = ng * 0.88 + 0.08 * shadowW * (1 - r);
          nb = nb * 1.16 + 0.22 * shadowW + 0.10 * highW;
        } else if (id === 'warm_sunset') {
          const midW = Math.sin(clamp01(lum) * Math.PI);
          nr = nr * 1.08 + 0.10 * midW + 0.03;
          ng = ng * 1.01 + 0.04 * midW;
          nb = nb * 0.84 - 0.04 * lum;
        }

        table[ptr++] = clamp01(nr);
        table[ptr++] = clamp01(ng);
        table[ptr++] = clamp01(nb);
      }
    }
  }

  return { title: id, size, table };
}

/**
 * Encodes a parsed 3D LUT object into an RGBA (N*N) x N atlas PNG Data URL matching
 * DirectGlExportEngine & NativeGpuPreviewView `sampleLut3D` coordinate sampling.
 */
export function lutToAtlasDataUrl(lut) {
  if (!lut || !lut.size || !lut.table || typeof document === 'undefined') return '';
  const N = lut.size;
  const w = N * N;
  const h = N;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const tbl = lut.table;

  let src = 0;
  for (let b = 0; b < N; b++) {
    for (let g = 0; g < N; g++) {
      for (let r = 0; r < N; r++) {
        const px = b * N + r;
        const py = g;
        const dst = (py * w + px) * 4;
        data[dst] = Math.round(clamp01(tbl[src]) * 255);
        data[dst + 1] = Math.round(clamp01(tbl[src + 1]) * 255);
        data[dst + 2] = Math.round(clamp01(tbl[src + 2]) * 255);
        data[dst + 3] = 255;
        src += 3;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

class LutRegistry {
  constructor() {
    this.luts = new Map(); // lutKey -> { key, title, size, table, atlasDataUrl }
    this.uploadedPreviewKeys = new Set();
    this.uploadedExportKeys = new Set();
  }

  registerCustomCube(lutKey, cubeText) {
    const parsed = parseCubeLut(cubeText);
    const atlasDataUrl = lutToAtlasDataUrl(parsed);
    const entry = {
      key: lutKey,
      title: parsed.title,
      size: parsed.size,
      table: parsed.table,
      atlasDataUrl
    };
    this.luts.set(lutKey, entry);
    this.uploadedPreviewKeys.delete(lutKey);
    this.uploadedExportKeys.delete(lutKey);
    this._persistCustomCatalog(lutKey, cubeText, parsed.title);
    return entry;
  }

  ensureLut(lutKey, customCubeText = '') {
    if (!lutKey || lutKey === 'none') return null;
    if (this.luts.has(lutKey)) return this.luts.get(lutKey);

    if (customCubeText) {
      try {
        return this.registerCustomCube(lutKey, customCubeText);
      } catch {}
    }

    const stored = this._loadStoredCubeText(lutKey);
    if (stored) {
      try {
        const parsed = parseCubeLut(stored);
        const atlasDataUrl = lutToAtlasDataUrl(parsed);
        const entry = { key: lutKey, title: parsed.title, size: parsed.size, table: parsed.table, atlasDataUrl };
        this.luts.set(lutKey, entry);
        return entry;
      } catch {}
    }

    if (BUILTIN_LUT_PRESETS.some((p) => p.id === lutKey && p.id !== 'none')) {
      const gen = generateProceduralLut(lutKey, 16);
      const atlasDataUrl = lutToAtlasDataUrl(gen);
      const entry = { key: lutKey, title: gen.title, size: gen.size, table: gen.table, atlasDataUrl };
      this.luts.set(lutKey, entry);
      return entry;
    }
    return null;
  }

  ensureUploadedToPreview(lutKey, customCubeText = '') {
    if (!lutKey || lutKey === 'none') return false;
    const bridge = typeof window !== 'undefined' ? window.AndroidBridge : null;
    if (!bridge?.uploadNativeLut) return false;
    if (this.uploadedPreviewKeys.has(lutKey) && (!bridge.hasNativeLut || bridge.hasNativeLut(lutKey))) {
      return true;
    }
    const entry = this.ensureLut(lutKey, customCubeText);
    if (!entry?.atlasDataUrl) return false;
    try {
      bridge.uploadNativeLut(lutKey, entry.size, entry.atlasDataUrl);
      this.uploadedPreviewKeys.add(lutKey);
      return true;
    } catch {
      return false;
    }
  }

  ensureUploadedToDirectExport(lutKey, customCubeText = '') {
    if (!lutKey || lutKey === 'none') return false;
    const bridge = typeof window !== 'undefined' ? window.AndroidBridge : null;
    if (!bridge?.uploadDirectExportLut) return false;
    if (this.uploadedExportKeys.has(lutKey)) return true;
    const entry = this.ensureLut(lutKey, customCubeText);
    if (!entry?.atlasDataUrl) return false;
    try {
      bridge.uploadDirectExportLut(lutKey, entry.size, entry.atlasDataUrl);
      this.uploadedExportKeys.add(lutKey);
      return true;
    } catch {
      return false;
    }
  }

  resetExportSessionCache() {
    this.uploadedExportKeys.clear();
  }

  listCustomLuts() {
    const out = [];
    try {
      if (typeof localStorage === 'undefined') return out;
      const meta = JSON.parse(localStorage.getItem('mf_custom_luts_meta_v1') || '[]');
      if (Array.isArray(meta)) return meta;
    } catch {}
    return out;
  }

  _persistCustomCatalog(lutKey, cubeText, title) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(`mf_lut_cube_${lutKey}`, cubeText);
      const list = this.listCustomLuts().filter((x) => x.key !== lutKey);
      list.unshift({ key: lutKey, title: title || lutKey });
      localStorage.setItem('mf_custom_luts_meta_v1', JSON.stringify(list.slice(0, 12)));
    } catch {}
  }

  _loadStoredCubeText(lutKey) {
    try {
      if (typeof localStorage === 'undefined') return '';
      return localStorage.getItem(`mf_lut_cube_${lutKey}`) || '';
    } catch {
      return '';
    }
  }
}

export const LutManager = new LutRegistry();
