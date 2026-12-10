import { deepClone, uid } from '../utils/math.js';
import { DEFAULT_THEME_PALETTE, normalizeThemePalette } from '../utils/themePalettes.js';

const DB_NAME = 'MotionFlowDB';
const DB_VERSION = 3;
const STORE_PROJECTS = 'projects';
const STORE_MEDIA = 'media';
const STORE_FONTS = 'fonts';
const STORE_PRESETS = 'user_presets';
const USER_PRESETS_LS_KEY = 'mf_user_presets_v1';

let _dbPromise = null;

function openDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      _dbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        _dbPromise = null;
        reject(new Error('IndexedDB open timed out'));
      }
    }, 3500);
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(arg);
    };
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA)) {
          db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_FONTS)) {
          db.createObjectStore(STORE_FONTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_PRESETS)) {
          db.createObjectStore(STORE_PRESETS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          _dbPromise = null;
          try { db.close(); } catch {}
        };
        db.onclose = () => {
          _dbPromise = null;
        };
        finish(resolve, db);
      };
      req.onerror = () => {
        _dbPromise = null;
        finish(reject, req.error || new Error('IndexedDB error'));
      };
      req.onblocked = () => {
        _dbPromise = null;
        finish(reject, new Error('IndexedDB blocked'));
      };
    } catch (err) {
      _dbPromise = null;
      finish(reject, err);
    }
  });
  return _dbPromise;
}

function runIdbTxWithTimeout(db, storeName, mode, execFn, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`IndexedDB ${storeName} (${mode}) timed out`));
      }
    }, timeoutMs);
    const done = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(val);
    };
    try {
      const tx = db.transaction(storeName, mode);
      tx.onabort = () => done(reject, tx.error || new Error('IndexedDB transaction aborted'));
      tx.onerror = () => done(reject, tx.error || new Error('IndexedDB transaction error'));
      execFn(tx, (val) => done(resolve, val), (err) => done(reject, err));
    } catch (err) {
      _dbPromise = null;
      done(reject, err);
    }
  });
}

export const DEFAULT_WORLD_3D = {
  ambientColor: '#dbeafe',
  ambientIntensity: 0.72,
  skybox: 'none', // 'none' | 'studio_soft' | 'sunset_horizon' | 'night_cosmos' | 'cyber_neon' | 'aurora_sky' | 'daylight_clouds'
  skyboxIntensity: 1.0,
  fogEnabled: false,
  fogMode: 'linear', // 'linear' | 'exp2'
  fogColor: '#0b1220',
  fogNear: 500,
  fogFar: 2600,
  fogDensity: 0.00055,
  floorEnabled: false,
  floorY: -280,
  floorColor: '#0f172a',
  floorMirror: 0.42,
  floorRoughness: 0.25,
  floorGrid: true,
  shadowsEnabled: true
};

export function normalizeWorld3D(rawWorld = null) {
  const src = rawWorld && typeof rawWorld === 'object' ? rawWorld : {};
  return {
    ambientColor: typeof src.ambientColor === 'string' ? src.ambientColor : DEFAULT_WORLD_3D.ambientColor,
    ambientIntensity: Number.isFinite(Number(src.ambientIntensity)) ? Math.max(0, Math.min(3, Number(src.ambientIntensity))) : DEFAULT_WORLD_3D.ambientIntensity,
    skybox: typeof src.skybox === 'string' && src.skybox ? src.skybox : DEFAULT_WORLD_3D.skybox,
    skyboxIntensity: Number.isFinite(Number(src.skyboxIntensity)) ? Math.max(0.1, Math.min(3, Number(src.skyboxIntensity))) : DEFAULT_WORLD_3D.skyboxIntensity,
    fogEnabled: Boolean(src.fogEnabled),
    fogMode: src.fogMode === 'exp2' ? 'exp2' : 'linear',
    fogColor: typeof src.fogColor === 'string' ? src.fogColor : DEFAULT_WORLD_3D.fogColor,
    fogNear: Number.isFinite(Number(src.fogNear)) ? Math.max(20, Number(src.fogNear)) : DEFAULT_WORLD_3D.fogNear,
    fogFar: Number.isFinite(Number(src.fogFar)) ? Math.max(120, Number(src.fogFar)) : DEFAULT_WORLD_3D.fogFar,
    fogDensity: Number.isFinite(Number(src.fogDensity)) ? Math.max(0.00005, Math.min(0.02, Number(src.fogDensity))) : DEFAULT_WORLD_3D.fogDensity,
    floorEnabled: Boolean(src.floorEnabled),
    floorY: Number.isFinite(Number(src.floorY)) ? Number(src.floorY) : DEFAULT_WORLD_3D.floorY,
    floorColor: typeof src.floorColor === 'string' ? src.floorColor : DEFAULT_WORLD_3D.floorColor,
    floorMirror: Number.isFinite(Number(src.floorMirror)) ? Math.max(0, Math.min(1, Number(src.floorMirror))) : DEFAULT_WORLD_3D.floorMirror,
    floorRoughness: Number.isFinite(Number(src.floorRoughness)) ? Math.max(0.02, Math.min(1, Number(src.floorRoughness))) : DEFAULT_WORLD_3D.floorRoughness,
    floorGrid: src.floorGrid !== false,
    shadowsEnabled: src.shadowsEnabled !== false
  };
}

export function createEmptyProject(name = 'Untitled Project', options = {}) {
  const fps = options.fps || 60;
  const durationSec = options.durationSec || 10;
  const defaultMotionBlur = options.motionBlur !== undefined ? Boolean(options.motionBlur) : true;
  return {
    schemaVersion: 1,
    id: uid('proj'),
    name,
    width: options.width || 1280,
    height: options.height || 720,
    fps,
    durationFrames: fps * durationSec,
    backgroundColor: options.backgroundColor || '#05070B',
    backgroundMode: options.backgroundMode || 'color', // 'color' | 'gradient' | 'blur'
    backgroundGradient: options.backgroundGradient || ['#0F172A', '#1E1B4B'],
    backgroundBlurLevel: options.backgroundBlurLevel ?? 2,
    world3d: normalizeWorld3D(options.world3d),
    camera: {
      enabled: false,
      motionBlur: defaultMotionBlur,
      motionBlurSamples: 4,
      x: 0,
      y: 0,
      z: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      zoom: 1,
      keyframes: {
        x: [],
        y: [],
        z: [],
        rotX: [],
        rotY: [],
        rotZ: [],
        zoom: []
      }
    },
    mediaRefs: [],
    markers: [],
    beatMarkers: [],
    layers: [],
    exportPrefs: {
      resPreset: options.resPreset || '1080p',
      fps: options.fps || fps,
      quality: options.quality || 'high',
      includeAudio: true
    },
    settings: {
      snapToTimeline: true,
      showGrid: false,
      rippleMode: true,
      autoColorMatch: true,
      motionBlur: defaultMotionBlur,
      mainTrackCompact: false,
      zoneOrder: ['overlay', 'main', 'audio'],
      themeMode: options.themeMode === 'light' ? 'light' : 'dark',
      themePalette: normalizeThemePalette(options.themePalette, DEFAULT_THEME_PALETTE)
    },
    coverDataUrl: options.coverDataUrl || null,
    projectType: options.projectType || 'video',
    favorite: Boolean(options.favorite),
    deletedAt: options.deletedAt || null,
    folder: options.folder || 'My Projects',
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

export function serializeProject(project) {
  return JSON.stringify(project, null, 2);
}

export function deserializeProject(jsonString) {
  const rawObj = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;
  if (!rawObj || typeof rawObj !== 'object' || !Array.isArray(rawObj.layers)) {
    throw new Error('Invalid LUKRIS STUDIO project JSON');
  }
  const { _externalMediaManifest: _omitMedia, _externalFontManifest: _omitFonts, ...raw } = rawObj;
  const base = createEmptyProject(raw.name || 'Imported Project', {
    width: Number(raw.width) || 1280,
    height: Number(raw.height) || 720,
    fps: Number(raw.fps) || 60
  });
  return {
    ...base,
    ...raw,
    id: raw.id || uid('proj'),
    world3d: normalizeWorld3D(raw.world3d),
    camera: {
      ...base.camera,
      ...(raw.camera || {}),
      keyframes: { ...base.camera.keyframes, ...(raw.camera?.keyframes || {}) }
    },
    settings: {
      ...base.settings,
      ...(raw.settings || {}),
      rippleMode: raw.settings?.rippleMode ?? true,
      autoColorMatch: raw.settings?.autoColorMatch ?? true,
      mainTrackCompact: Boolean(raw.settings?.mainTrackCompact),
      zoneOrder: (() => {
        const def = ['overlay', 'main', 'audio'];
        const rawZones = Array.isArray(raw.settings?.zoneOrder) ? raw.settings.zoneOrder : def;
        const next = [];
        for (const z of rawZones) {
          if (def.includes(z) && !next.includes(z)) next.push(z);
        }
        for (const z of def) {
          if (!next.includes(z)) next.push(z);
        }
        return next;
      })(),
      themeMode: raw.settings?.themeMode === 'light' ? 'light' : 'dark',
      themePalette: normalizeThemePalette(raw.settings?.themePalette, DEFAULT_THEME_PALETTE)
    },
    exportPrefs: { ...base.exportPrefs, ...(raw.exportPrefs || {}) },
    backgroundMode: raw.backgroundMode || base.backgroundMode,
    backgroundGradient: Array.isArray(raw.backgroundGradient) ? raw.backgroundGradient : base.backgroundGradient,
    backgroundBlurLevel: raw.backgroundBlurLevel ?? base.backgroundBlurLevel,
    markers: Array.isArray(raw.markers)
      ? raw.markers
          .map((m, idx) => {
            if (typeof m === 'number' && Number.isFinite(m)) {
              return { id: `mkr_${idx}`, frame: Math.max(0, Math.round(m)), label: 'Marker', color: '#34d399' };
            }
            if (m && typeof m === 'object' && Number.isFinite(Number(m.frame))) {
              return {
                id: m.id || `mkr_${idx}`,
                frame: Math.max(0, Math.round(Number(m.frame))),
                label: String(m.label || 'Marker'),
                color: String(m.color || '#34d399')
              };
            }
            return null;
          })
          .filter(Boolean)
          .sort((a, b) => a.frame - b.frame)
      : [],
    beatMarkers: Array.isArray(raw.beatMarkers) ? raw.beatMarkers : [],
    mediaRefs: Array.isArray(raw.mediaRefs) ? raw.mediaRefs : [],
    layers: raw.layers,
    projectType: raw.projectType || 'video',
    favorite: Boolean(raw.favorite),
    deletedAt: raw.deletedAt || null,
    folder: raw.folder || 'My Projects',
    updatedAt: Date.now()
  };
}

const META_STORAGE_KEY = 'lukris_projects_meta_v1';

function extractProjectMeta(project) {
  if (!project || !project.id) return null;
  const fps = Math.max(1, Number(project.fps) || 60);
  const maxLayerEnd = Array.isArray(project.layers)
    ? project.layers.reduce((m, l) => Math.max(m, Number(l?.endFrame) || 0), 0)
    : 0;
  const effectiveFrames = maxLayerEnd > 0 ? maxLayerEnd : 0;
  return {
    id: project.id,
    name: project.name || 'Untitled Project',
    projectType: project.projectType || 'video',
    width: Number(project.width) || 1280,
    height: Number(project.height) || 720,
    fps,
    durationFrames: effectiveFrames,
    durationSec: effectiveFrames > 0 ? Math.max(1, Math.round(effectiveFrames / fps)) : 0,
    layerCount: Array.isArray(project.layers) ? project.layers.length : 0,
    favorite: Boolean(project.favorite),
    deletedAt: project.deletedAt || null,
    folder: project.folder || 'My Projects',
    coverDataUrl: project.coverDataUrl || null,
    backgroundColor: project.backgroundColor || '#05070B',
    externalFolderUri: project.externalFolderUri || null,
    createdAt: project.createdAt || Date.now(),
    updatedAt: project.updatedAt || Date.now()
  };
}

function syncMetaToLocalStorage(project, deletedId = null) {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    let list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) list = [];
    if (deletedId) {
      list = list.filter((p) => p && p.id !== deletedId);
    } else if (project) {
      const meta = extractProjectMeta(project);
      if (meta) {
        const idx = list.findIndex((p) => p && p.id === meta.id);
        if (idx >= 0) list[idx] = { ...list[idx], ...meta };
        else list.unshift(meta);
      }
    }
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

const _memProjects = new Map();
const _memMedia = new Map();
const _memFonts = new Map();
const _memPresets = new Map();
let _mediaCacheLoaded = false;
let _fontsCacheLoaded = false;
let _presetsCacheLoaded = false;

function _readFallbackPresets() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(USER_PRESETS_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((p) => p && typeof p === 'object' && p.id) : [];
  } catch {
    return [];
  }
}

function _writeFallbackPresets(list) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(USER_PRESETS_LS_KEY, JSON.stringify(list));
  } catch {}
}

function logStorageEvent(level, message) {
  try {
    if (typeof window !== 'undefined' && typeof window.__mfPushRuntimeLog === 'function') {
      window.__mfPushRuntimeLog('storage', level, message, 'ProjectStorage');
    }
  } catch {}
}

export const ProjectStorage = {
  async buildExternalSyncPayload(project) {
    const payload = project && typeof project === 'object' ? { ...project } : project;
    if (!payload || typeof payload !== 'object') return payload;
    try {
      const refMediaIds = new Set();
      const refFileNames = new Set();
      if (Array.isArray(payload.layers)) {
        for (const l of payload.layers) {
          if (l?.mediaId) refMediaIds.add(l.mediaId);
          if (l?.fileName) refFileNames.add(String(l.fileName));
        }
      }
      if (Array.isArray(payload.mediaRefs)) {
        for (const r of payload.mediaRefs) {
          if (typeof r === 'string') refMediaIds.add(r);
          else if (r?.id) refMediaIds.add(r.id);
          if (r?.fileName) refFileNames.add(String(r.fileName));
        }
      }

      const [mediaItems, fontItems] = await Promise.all([
        this.listMediaItems().catch(() => []),
        this.listFontItems().catch(() => [])
      ]);
      const existingRefsById = new Map();
      if (Array.isArray(payload.mediaRefs)) {
        for (const r of payload.mediaRefs) {
          if (r && typeof r === 'object' && r.id) existingRefsById.set(r.id, r);
        }
      }

      const normalizeMediaRef = (m) => {
        if (!m || !m.id) return null;
        return {
          id: m.id,
          name: m.name || m.fileName || 'Media',
          type: m.type || 'video',
          mimeType: m.mimeType || '',
          fileName: m.fileName || '',
          url: m.url || '',
          thumbUrl: typeof m.thumbUrl === 'string' && !m.thumbUrl.startsWith('blob:') ? m.thumbUrl : '',
          sourceUri: m.sourceUri || '',
          sourcePath: m.sourcePath || '',
          displayPath: m.displayPath || m.sourcePath || '',
          sizeBytes: Number(m.sizeBytes) || 0,
          lastModified: Number(m.lastModified) || 0,
          fileFingerprint: m.fileFingerprint || '',
          width: Number(m.width) || 0,
          height: Number(m.height) || 0,
          durationMs: Number(m.durationMs) || 0,
          fps: Number(m.fps) || 0,
          hasAudio: Boolean(m.hasAudio),
          isGif: Boolean(m.isGif),
          origin: m.origin || ''
        };
      };

      const matchedMap = new Map(existingRefsById);
      for (const m of mediaItems) {
        if (!m || !m.id) continue;
        if (refMediaIds.has(m.id) || (m.fileName && refFileNames.has(String(m.fileName))) || existingRefsById.has(m.id)) {
          matchedMap.set(m.id, normalizeMediaRef(m));
        }
      }
      const normalizedRefs = [...matchedMap.values()].filter(Boolean);
      if (normalizedRefs.length > 0) {
        payload.mediaRefs = normalizedRefs;
        payload._externalMediaManifest = normalizedRefs;
      }
      if (Array.isArray(fontItems) && fontItems.length > 0) {
        payload._externalFontManifest = fontItems.map((f) => ({ ...f }));
      }
    } catch {}
    return payload;
  },

  async saveProjectLocalOnly(project) {
    if (!project) return project;
    if (!project.updatedAt) project.updatedAt = Date.now();
    const payload = typeof structuredClone === 'function' ? structuredClone(project) : deepClone(project);
    if (payload?.id) _memProjects.set(payload.id, payload);
    syncMetaToLocalStorage(project, null);
    try {
      const db = await openDB();
      await runIdbTxWithTimeout(db, STORE_PROJECTS, 'readwrite', (tx, done, fail) => {
        tx.objectStore(STORE_PROJECTS).put(payload);
        tx.oncomplete = () => done(project);
        tx.onerror = () => fail(tx.error || new Error('saveProjectLocalOnly failed'));
      }, 4500);
    } catch (err) {
      logStorageEvent('warn', `saveProjectLocalOnly fallback mem: ${err?.message || err}`);
    }
    return project;
  },

  async saveProject(project) {
    project.updatedAt = Date.now();
    await this.saveProjectLocalOnly(project);
    if (typeof window !== 'undefined' && window.AndroidBridge?.syncProjectToExternal) {
      try {
        const extPayload = await this.buildExternalSyncPayload(project);
        window.AndroidBridge.syncProjectToExternal(JSON.stringify(extPayload), false);
      } catch (err) {
        logStorageEvent('warn', `syncProjectToExternal skipped: ${err?.message || err}`);
      }
    }
    return project;
  },

  async getProject(id) {
    try {
      const db = await openDB();
      const res = await runIdbTxWithTimeout(db, STORE_PROJECTS, 'readonly', (tx, done, fail) => {
        const req = tx.objectStore(STORE_PROJECTS).get(id);
        req.onsuccess = () => done(req.result || null);
        req.onerror = () => fail(req.error || new Error('getProject failed'));
      }, 4000);
      if (res) {
        _memProjects.set(res.id, res);
        return res;
      }
    } catch (err) {
      logStorageEvent('warn', `getProject fallback mem: ${err?.message || err}`);
    }
    return _memProjects.get(id) || null;
  },

  async listProjects() {
    try {
      const db = await openDB();
      const res = await runIdbTxWithTimeout(db, STORE_PROJECTS, 'readonly', (tx, done, fail) => {
        const req = tx.objectStore(STORE_PROJECTS).getAll();
        req.onsuccess = () => done((req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
        req.onerror = () => fail(req.error || new Error('listProjects failed'));
      }, 4500);
      for (const p of res) {
        if (p?.id) _memProjects.set(p.id, p);
      }
      return res;
    } catch (err) {
      logStorageEvent('warn', `listProjects fallback mem: ${err?.message || err}`);
      return Array.from(_memProjects.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
  },

  async deleteProjectLocalOnly(id) {
    _memProjects.delete(id);
    syncMetaToLocalStorage(null, id);
    try {
      const db = await openDB();
      await runIdbTxWithTimeout(db, STORE_PROJECTS, 'readwrite', (tx, done, fail) => {
        tx.objectStore(STORE_PROJECTS).delete(id);
        tx.oncomplete = () => done();
        tx.onerror = () => fail(tx.error || new Error('deleteProjectLocalOnly failed'));
      }, 4000);
    } catch (err) {
      logStorageEvent('warn', `deleteProjectLocalOnly fallback: ${err?.message || err}`);
    }
  },

  async deleteProject(id) {
    await this.deleteProjectLocalOnly(id);
    if (typeof window !== 'undefined' && window.AndroidBridge?.deleteExternalProject) {
      try {
        window.AndroidBridge.deleteExternalProject(String(id));
      } catch {}
    }
  },

  async saveMediaItem(item) {
    if (item?.id) _memMedia.set(item.id, item);
    if (typeof indexedDB === 'undefined') return item;
    try {
      const db = await openDB();
      await runIdbTxWithTimeout(db, STORE_MEDIA, 'readwrite', (tx, done, fail) => {
        tx.objectStore(STORE_MEDIA).put(item);
        tx.oncomplete = () => done(item);
        tx.onerror = () => fail(tx.error || new Error('saveMediaItem failed'));
      }, 4000);
    } catch (err) {
      logStorageEvent('warn', `saveMediaItem fallback mem (${item?.name || item?.id || 'media'}): ${err?.message || err}`);
    }
    return item;
  },

  async listMediaItems() {
    if (typeof indexedDB === 'undefined' || _mediaCacheLoaded) {
      return Array.from(_memMedia.values()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    }
    try {
      const db = await openDB();
      const rows = await runIdbTxWithTimeout(db, STORE_MEDIA, 'readonly', (tx, done, fail) => {
        const req = tx.objectStore(STORE_MEDIA).getAll();
        req.onsuccess = () => done(req.result || []);
        req.onerror = () => fail(req.error || new Error('listMediaItems failed'));
      }, 4000);
      const merged = new Map();
      for (const r of rows) {
        if (r?.id) {
          _memMedia.set(r.id, r);
          merged.set(r.id, r);
        }
      }
      for (const [k, v] of _memMedia.entries()) {
        if (!merged.has(k)) merged.set(k, v);
      }
      _mediaCacheLoaded = true;
      return Array.from(merged.values()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    } catch (err) {
      logStorageEvent('warn', `listMediaItems fallback mem: ${err?.message || err}`);
      return Array.from(_memMedia.values()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    }
  },

  async deleteMediaItem(id) {
    _memMedia.delete(id);
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await openDB();
      await runIdbTxWithTimeout(db, STORE_MEDIA, 'readwrite', (tx, done, fail) => {
        tx.objectStore(STORE_MEDIA).delete(id);
        tx.oncomplete = () => done();
        tx.onerror = () => fail(tx.error || new Error('deleteMediaItem failed'));
      }, 3500);
    } catch (err) {
      logStorageEvent('warn', `deleteMediaItem fallback: ${err?.message || err}`);
    }
  },

  async saveFontItem(font) {
    if (font?.id) _memFonts.set(font.id, font);
    if (typeof indexedDB === 'undefined') return font;
    try {
      const db = await openDB();
      await runIdbTxWithTimeout(db, STORE_FONTS, 'readwrite', (tx, done, fail) => {
        tx.objectStore(STORE_FONTS).put(font);
        tx.oncomplete = () => done(font);
        tx.onerror = () => fail(tx.error || new Error('saveFontItem failed'));
      }, 4000);
    } catch (err) {
      logStorageEvent('warn', `saveFontItem fallback mem: ${err?.message || err}`);
    }
    return font;
  },

  async listFontItems() {
    if (typeof indexedDB === 'undefined' || _fontsCacheLoaded) return Array.from(_memFonts.values());
    try {
      const db = await openDB();
      const rows = await runIdbTxWithTimeout(db, STORE_FONTS, 'readonly', (tx, done, fail) => {
        const req = tx.objectStore(STORE_FONTS).getAll();
        req.onsuccess = () => done(req.result || []);
        req.onerror = () => fail(req.error || new Error('listFontItems failed'));
      }, 4000);
      for (const f of rows) {
        if (f?.id) _memFonts.set(f.id, f);
      }
      _fontsCacheLoaded = true;
      return Array.from(_memFonts.values());
    } catch (err) {
      logStorageEvent('warn', `listFontItems fallback mem: ${err?.message || err}`);
      return Array.from(_memFonts.values());
    }
  },

  async listUserPresets() {
    const sortDesc = (arr) => arr
      .filter((p) => p && typeof p === 'object' && p.id)
      .sort((a, b) => (Number(b.updatedAt || b.createdAt) || 0) - (Number(a.updatedAt || a.createdAt) || 0));

    if (_presetsCacheLoaded) {
      return sortDesc(Array.from(_memPresets.values()).map((p) => deepClone(p)));
    }
    if (typeof indexedDB === 'undefined') {
      for (const p of _readFallbackPresets()) _memPresets.set(p.id, p);
      _presetsCacheLoaded = true;
      return sortDesc(Array.from(_memPresets.values()).map((p) => deepClone(p)));
    }
    try {
      const db = await openDB();
      const rows = await runIdbTxWithTimeout(db, STORE_PRESETS, 'readonly', (tx, done, fail) => {
        const req = tx.objectStore(STORE_PRESETS).getAll();
        req.onsuccess = () => done(req.result || []);
        req.onerror = () => fail(req.error || new Error('listUserPresets failed'));
      }, 4000);
      for (const p of rows) {
        if (p?.id) _memPresets.set(p.id, p);
      }
      // Merge any localStorage-only presets saved during temporary IDB fallback
      for (const fp of _readFallbackPresets()) {
        if (fp?.id && !_memPresets.has(fp.id)) _memPresets.set(fp.id, fp);
      }
      _presetsCacheLoaded = true;
      return sortDesc(Array.from(_memPresets.values()).map((p) => deepClone(p)));
    } catch (err) {
      logStorageEvent('warn', `listUserPresets fallback: ${err?.message || err}`);
      for (const p of _readFallbackPresets()) {
        if (p?.id && !_memPresets.has(p.id)) _memPresets.set(p.id, p);
      }
      return sortDesc(Array.from(_memPresets.values()).map((p) => deepClone(p)));
    }
  },

  async saveUserPreset(preset) {
    if (!preset || typeof preset !== 'object') return null;
    const now = Date.now();
    const record = deepClone({
      ...preset,
      id: preset.id || uid('preset'),
      name: String(preset.name || 'Preset').trim() || 'Preset',
      createdAt: Number(preset.createdAt) || now,
      updatedAt: now
    });
    _memPresets.set(record.id, record);
    _presetsCacheLoaded = true;
    if (typeof indexedDB === 'undefined') {
      _writeFallbackPresets(Array.from(_memPresets.values()));
      return deepClone(record);
    }
    try {
      const db = await openDB();
      await runIdbTxWithTimeout(db, STORE_PRESETS, 'readwrite', (tx, done, fail) => {
        tx.objectStore(STORE_PRESETS).put(record);
        tx.oncomplete = () => done(record);
        tx.onerror = () => fail(tx.error || new Error('saveUserPreset failed'));
      }, 5000);
    } catch (err) {
      logStorageEvent('warn', `saveUserPreset fallback ls: ${err?.message || err}`);
      _writeFallbackPresets(Array.from(_memPresets.values()));
    }
    return deepClone(record);
  },

  async renameUserPreset(id, newName) {
    if (!id) return null;
    const trimmed = String(newName || '').trim();
    if (!trimmed) return null;
    if (!_presetsCacheLoaded) await this.listUserPresets();
    const existing = _memPresets.get(id);
    if (!existing) return null;
    return this.saveUserPreset({ ...existing, name: trimmed, updatedAt: Date.now() });
  },

  async deleteUserPreset(id) {
    if (!id) return false;
    _memPresets.delete(id);
    try {
      const lsList = _readFallbackPresets().filter((p) => p?.id !== id);
      _writeFallbackPresets(lsList);
    } catch {}
    if (typeof indexedDB === 'undefined') return true;
    try {
      const db = await openDB();
      await runIdbTxWithTimeout(db, STORE_PRESETS, 'readwrite', (tx, done, fail) => {
        tx.objectStore(STORE_PRESETS).delete(id);
        tx.oncomplete = () => done(true);
        tx.onerror = () => fail(tx.error || new Error('deleteUserPreset failed'));
      }, 4000);
      return true;
    } catch (err) {
      logStorageEvent('warn', `deleteUserPreset fallback: ${err?.message || err}`);
      return true;
    }
  },

  async collectKeepFileNames(extraProject = null) {
    if (typeof indexedDB === 'undefined') {
      return null;
    }
    const keepFiles = new Set();
    const referencedMediaIds = new Set();
    const scanProject = (proj) => {
      if (!proj || typeof proj !== 'object') return;
      if (Array.isArray(proj.layers)) {
        for (const l of proj.layers) {
          if (l?.mediaId) referencedMediaIds.add(l.mediaId);
          if (l?.fileName) keepFiles.add(String(l.fileName));
        }
      }
      if (Array.isArray(proj.mediaRefs)) {
        for (const r of proj.mediaRefs) {
          if (typeof r === 'string') referencedMediaIds.add(r);
          else if (r?.id) referencedMediaIds.add(r.id);
          if (r?.fileName) keepFiles.add(String(r.fileName));
          if (r?.proxyFileName) keepFiles.add(String(r.proxyFileName));
        }
      }
    };

    try {
      const projects = await this.listProjects();
      for (const p of projects) scanProject(p);
    } catch {
      return null;
    }
    if (extraProject) scanProject(extraProject);

    try {
      const presets = await this.listUserPresets();
      for (const preset of presets) {
        if (Array.isArray(preset?.layers)) {
          for (const l of preset.layers) {
            if (l?.mediaId) referencedMediaIds.add(l.mediaId);
            if (l?.fileName) keepFiles.add(String(l.fileName));
          }
        }
        if (Array.isArray(preset?.mediaItems)) {
          for (const m of preset.mediaItems) {
            if (m?.id) referencedMediaIds.add(m.id);
            if (m?.fileName) keepFiles.add(String(m.fileName));
            if (m?.proxyFileName) keepFiles.add(String(m.proxyFileName));
          }
        }
      }
    } catch {}

    let mediaItems = [];
    try {
      mediaItems = await this.listMediaItems();
    } catch {
      return null;
    }

    const tempUnusedItems = [];
    const recentGraceMs = 5 * 60 * 1000;
    const now = Date.now();
    for (const item of mediaItems) {
      if (!item) continue;
      const isReferenced = referencedMediaIds.has(item.id);
      const isExplicitTemp = Boolean(item.isTemp || item.temporary);
      const isRecent = (now - (Number(item.addedAt) || 0)) < recentGraceMs;
      if (isExplicitTemp && !isReferenced && !isRecent) {
        tempUnusedItems.push(item);
      } else if (item.fileName) {
        keepFiles.add(String(item.fileName));
        if (item.proxyFileName) {
          keepFiles.add(String(item.proxyFileName));
        }
      }
    }

    return {
      keepFiles: Array.from(keepFiles),
      tempUnusedItems,
      referencedMediaIds
    };
  },

  async clearSafeTempCache(extraProject = null) {
    let deletedCount = 0;
    let freedBytes = 0;
    let scan = null;
    try {
      scan = await this.collectKeepFileNames(extraProject);
    } catch {
      scan = null;
    }

    if (scan && Array.isArray(scan.tempUnusedItems) && scan.tempUnusedItems.length > 0) {
      for (const item of scan.tempUnusedItems) {
        try {
          await this.deleteMediaItem(item.id);
          deletedCount++;
          freedBytes += Number(item.sizeBytes) || 0;
          if (typeof item.url === 'string' && item.url.startsWith('blob:')) {
            try { URL.revokeObjectURL(item.url); } catch {}
          }
          if (typeof item.thumbUrl === 'string' && item.thumbUrl.startsWith('blob:') && item.thumbUrl !== item.url) {
            try { URL.revokeObjectURL(item.thumbUrl); } catch {}
          }
        } catch {}
      }
    }

    // Clear only explicitly temporary localStorage cache keys (never projects, settings, or profile)
    if (typeof localStorage !== 'undefined') {
      try {
        const allKeys = typeof localStorage.key === 'function' && Number.isFinite(localStorage.length)
          ? Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
          : Object.keys(localStorage);
        for (const k of allKeys) {
          if (k && (k.startsWith('lukris_tmp_') || k.startsWith('mf_tmp_') || k.startsWith('lukris_preview_cache_'))) {
            freedBytes += (localStorage.getItem(k) || '').length * 2;
            localStorage.removeItem(k);
            deletedCount++;
          }
        }
      } catch {}
    }

    const nativeArg = scan ? JSON.stringify(scan.keepFiles) : '__SKIP_MEDIA__';
    if (typeof window !== 'undefined' && window.AndroidBridge?.clearTempCache) {
      try {
        const res = JSON.parse(window.AndroidBridge.clearTempCache(nativeArg) || '{}');
        deletedCount += Number(res.deletedCount) || 0;
        freedBytes += Number(res.freedBytes) || 0;
      } catch {}
    } else if (scan && typeof window !== 'undefined' && window.AndroidBridge?.cleanupUnusedNativeFiles) {
      try {
        const res = JSON.parse(window.AndroidBridge.cleanupUnusedNativeFiles(JSON.stringify(scan.keepFiles)) || '{}');
        deletedCount += Number(res.deletedCount) || 0;
        freedBytes += Number(res.freedBytes) || 0;
      } catch {}
    }

    return {
      deletedCount,
      freedBytes,
      protectedCount: scan ? scan.keepFiles.length : null
    };
  }
};

export class HistoryManager {
  constructor(limit = 20, maxBytes = 4 * 1024 * 1024) {
    this.limit = Math.max(1, Math.min(20, Number(limit) || 20));
    this.maxBytes = Math.max(256 * 1024, Number(maxBytes) || (4 * 1024 * 1024));
    this.undoStack = [];
    this.redoStack = [];
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }

  _byteSizeOf(str) {
    return typeof str === 'string' ? str.length * 2 : 0;
  }

  _stackBytes(stack) {
    if (!Array.isArray(stack) || stack.length === 0) return 0;
    let total = 0;
    for (let i = 0; i < stack.length; i++) {
      total += this._byteSizeOf(stack[i]);
    }
    return total;
  }

  getStats() {
    const undoBytes = this._stackBytes(this.undoStack);
    const redoBytes = this._stackBytes(this.redoStack);
    return {
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      limit: this.limit,
      undoBytes,
      redoBytes,
      totalBytes: undoBytes + redoBytes,
      maxBytes: this.maxBytes
    };
  }

  _enforceBudget() {
    while (this.undoStack.length > this.limit) {
      this.undoStack.shift();
    }
    while (this.redoStack.length > this.limit) {
      this.redoStack.shift();
    }
    let totalBytes = this._stackBytes(this.undoStack) + this._stackBytes(this.redoStack);
    while (totalBytes > this.maxBytes && (this.undoStack.length > 1 || this.redoStack.length > 0)) {
      if (this.redoStack.length > 0 && (this.undoStack.length <= 1 || this.redoStack.length >= this.undoStack.length)) {
        const dropped = this.redoStack.shift();
        totalBytes -= this._byteSizeOf(dropped);
      } else if (this.undoStack.length > 1) {
        const dropped = this.undoStack.shift();
        totalBytes -= this._byteSizeOf(dropped);
      } else {
        break;
      }
    }
  }

  _serializeLightweight(project) {
    if (!project || typeof project !== 'object') return JSON.stringify(project);
    if (!project.coverDataUrl) return JSON.stringify(project);
    const { coverDataUrl: _omit, ...rest } = project;
    return JSON.stringify(rest);
  }

  _restoreSnapshot(rawJson, currentProject) {
    const restored = JSON.parse(rawJson);
    if (restored && typeof restored === 'object' && restored.coverDataUrl === undefined && currentProject?.coverDataUrl) {
      restored.coverDataUrl = currentProject.coverDataUrl;
    }
    return restored;
  }

  pushSnapshot(project) {
    const serialized = this._serializeLightweight(project);
    if (this.undoStack.length > 0 && this.undoStack[this.undoStack.length - 1] === serialized) {
      return;
    }
    this.undoStack.push(serialized);
    this.redoStack = [];
    this._enforceBudget();
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  undo(currentProject) {
    if (!this.canUndo()) return null;
    const raw = this.undoStack.pop();
    this.redoStack.push(this._serializeLightweight(currentProject));
    this._enforceBudget();
    return this._restoreSnapshot(raw, currentProject);
  }

  redo(currentProject) {
    if (!this.canRedo()) return null;
    const raw = this.redoStack.pop();
    this.undoStack.push(this._serializeLightweight(currentProject));
    this._enforceBudget();
    return this._restoreSnapshot(raw, currentProject);
  }
}
