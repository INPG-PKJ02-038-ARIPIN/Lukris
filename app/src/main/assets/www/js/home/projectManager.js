/**
 * LUKRIS Project Manager (Home Screen Data Layer)
 * Uses localStorage for instant zero-lag dashboard rendering and
 * ProjectStorage (IndexedDB) for full project persistence when opening editor.
 * Zero Video/Audio/Rendering engine imports.
 */

import { ProjectStorage, createEmptyProject, deserializeProject } from '../storage/projectStorage.js';
import { deepClone, uid } from '../utils/math.js';

const META_STORAGE_KEY = 'lukris_projects_meta_v1';
const PURGED_DUMMY_KEY = 'lukris_purged_dummy_v1';
const LEGACY_DUMMY_NAMES = new Set([
  'Neon Cyber Reel 2026',
  'Product Launch Teaser',
  'Minimalist Poster Keyframe',
  'LUKRIS Motion Intro',
  'LUKRIS Demo',
  'MotionFlow Demo'
]);

export function hasCustomCoverUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/svg+xml')) return false;
  return true;
}

export class ProjectManager {
  constructor() {
    this.projects = [];
    this._loaded = false;
  }

  _readLocalMeta() {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(META_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _writeLocalMeta(list) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(list));
    } catch {}
  }

  _toMeta(proj) {
    const fps = Math.max(1, Number(proj.fps) || 60);
    const maxLayerEnd = Array.isArray(proj.layers)
      ? proj.layers.reduce((m, l) => Math.max(m, Number(l?.endFrame) || 0), 0)
      : 0;
    const effFrames = maxLayerEnd > 0 ? maxLayerEnd : 0;
    const computedSec = effFrames > 0 ? Math.max(1, Math.round(effFrames / fps)) : 0;
    const w = Number(proj.width) || 1280;
    const h = Number(proj.height) || 720;
    return {
      id: proj.id,
      name: proj.name || 'Untitled Project',
      projectType: proj.projectType || 'video',
      width: w,
      height: h,
      fps,
      durationFrames: effFrames,
      durationSec: Number.isFinite(Number(proj.durationSec)) ? Number(proj.durationSec) : computedSec,
      layerCount: Array.isArray(proj.layers) ? proj.layers.length : (proj.layerCount || 0),
      favorite: Boolean(proj.favorite),
      deletedAt: proj.deletedAt || null,
      folder: proj.folder || 'My Projects',
      coverDataUrl: hasCustomCoverUrl(proj.coverDataUrl) ? proj.coverDataUrl : null,
      backgroundColor: proj.backgroundColor || '#05070B',
      externalFolderUri: proj.externalFolderUri || null,
      createdAt: proj.createdAt || Date.now(),
      updatedAt: proj.updatedAt || Date.now()
    };
  }

  loadCachedSync() {
    let localMeta = this._readLocalMeta();
    const needsDummyPurge = typeof localStorage === 'undefined' || localStorage.getItem(PURGED_DUMMY_KEY) !== '1';
    if (needsDummyPurge) {
      localMeta = localMeta.filter((m) => m && !LEGACY_DUMMY_NAMES.has(m.name));
    }
    localMeta = localMeta.map((m) => ({
      ...m,
      coverDataUrl: hasCustomCoverUrl(m?.coverDataUrl) ? m.coverDataUrl : null
    }));
    if (needsDummyPurge) {
      this._writeLocalMeta(localMeta);
    }
    this.projects = localMeta;
    this._loaded = true;
    return this.projects;
  }

  async init() {
    let localMeta = this.loadCachedSync();
    const needsDummyPurge = typeof localStorage === 'undefined' || localStorage.getItem(PURGED_DUMMY_KEY) !== '1';

    // Reconcile with IndexedDB if available (browser/WebView)
    if (typeof indexedDB !== 'undefined') {
      try {
        const dbProjects = await ProjectStorage.listProjects();
        const keptDbProjects = [];
        for (const dbp of dbProjects) {
          if (needsDummyPurge && LEGACY_DUMMY_NAMES.has(dbp.name)) {
            try { await ProjectStorage.deleteProject(dbp.id); } catch {}
            continue;
          }
          keptDbProjects.push(dbp);
        }

        if (keptDbProjects.length > 0) {
          const metaMap = new Map(localMeta.map((m) => [m.id, m]));
          for (const dbp of keptDbProjects) {
            const existing = metaMap.get(dbp.id);
            const dbCover = hasCustomCoverUrl(dbp.coverDataUrl) ? dbp.coverDataUrl : null;
            const existingCover = hasCustomCoverUrl(existing?.coverDataUrl) ? existing.coverDataUrl : null;
            const merged = {
              ...this._toMeta(dbp),
              favorite: dbp.favorite ?? existing?.favorite ?? false,
              deletedAt: dbp.deletedAt ?? existing?.deletedAt ?? null,
              projectType: dbp.projectType || existing?.projectType || 'video',
              folder: dbp.folder || existing?.folder || 'My Projects',
              coverDataUrl: dbCover || existingCover || null,
              externalFolderUri: dbp.externalFolderUri || existing?.externalFolderUri || null
            };
            metaMap.set(dbp.id, merged);
          }
          localMeta = [...metaMap.values()];
          this._writeLocalMeta(localMeta);
        }
      } catch (e) {
        console.warn('IndexedDB sync skipped:', e);
      }
    }

    if (typeof localStorage !== 'undefined' && needsDummyPurge) {
      try {
        localStorage.removeItem('lukris_seeded_v1');
        localStorage.setItem(PURGED_DUMMY_KEY, '1');
      } catch {}
    }

    this.projects = localMeta;
    this._loaded = true;
    return this.projects;
  }

  getCounts() {
    const active = this.projects.filter((p) => !p.deletedAt);
    return {
      all: active.length,
      favorites: active.filter((p) => p.favorite).length,
      trash: this.projects.filter((p) => Boolean(p.deletedAt)).length
    };
  }

  queryProjects({
    search = '',
    sortBy = 'updatedAt',
    filterType = 'all',
    favoritesOnly = false,
    onlyTrashed = false,
    limit = null
  } = {}) {
    const q = String(search || '').trim().toLowerCase();
    let list = this.projects.filter((p) => {
      const isTrashed = Boolean(p.deletedAt);
      if (onlyTrashed) return isTrashed;
      if (isTrashed) return false;
      if (favoritesOnly && !p.favorite) return false;
      if (filterType && filterType !== 'all' && (p.projectType || 'video') !== filterType) return false;
      if (q) {
        const hay = `${p.name} ${p.folder || ''} ${p.projectType || ''} ${p.width}x${p.height}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return String(a.name || '').localeCompare(String(b.name || ''));
      }
      if (sortBy === 'createdAt') {
        return (b.createdAt || 0) - (a.createdAt || 0);
      }
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    if (typeof limit === 'number' && limit > 0) {
      return list.slice(0, limit);
    }
    return list;
  }

  getById(id) {
    return this.projects.find((p) => p.id === id) || null;
  }

  async createProject({
    name = 'Untitled Project',
    projectType = 'video',
    width = 1920,
    height = 1080,
    fps = 60,
    durationSec = 10,
    folder = 'My Projects',
    coverDataUrl = null
  } = {}) {
    const cleanName = String(name || 'Untitled Project').trim() || 'Untitled Project';

    const proj = createEmptyProject(cleanName, {
      projectType,
      width: Number(width) || 1920,
      height: Number(height) || 1080,
      fps: Number(fps) || 60,
      durationSec: Number(durationSec) || 10,
      folder,
      coverDataUrl: hasCustomCoverUrl(coverDataUrl) ? coverDataUrl : null
    });

    if (typeof indexedDB !== 'undefined') {
      try { await ProjectStorage.saveProject(proj); } catch {}
    }

    const meta = this._toMeta(proj);
    this.projects = [meta, ...this.projects.filter((p) => p.id !== meta.id)];
    this._writeLocalMeta(this.projects);
    return meta;
  }

  async importProjectFromJson(jsonText) {
    const imported = deserializeProject(jsonText);
    const now = Date.now();
    const existingIds = new Set(this.projects.map((p) => p?.id).filter(Boolean));
    if (!imported.id || existingIds.has(imported.id)) {
      imported.id = uid('proj');
    }
    imported.deletedAt = null;
    imported.createdAt = imported.createdAt || now;
    imported.updatedAt = now;

    if (typeof indexedDB !== 'undefined') {
      await ProjectStorage.saveProject(imported);
    }

    const meta = this._toMeta(imported);
    this.projects = [meta, ...this.projects.filter((p) => p.id !== meta.id)];
    this._writeLocalMeta(this.projects);
    return meta;
  }

  async updateProjectCover(id, coverDataUrl) {
    if (!id) return null;
    const cleanCover = hasCustomCoverUrl(coverDataUrl) ? coverDataUrl : null;
    const now = Date.now();
    this.projects = this.projects.map((p) => (p.id === id ? { ...p, coverDataUrl: cleanCover, updatedAt: now } : p));
    this._writeLocalMeta(this.projects);

    if (typeof indexedDB !== 'undefined') {
      try {
        const full = await ProjectStorage.getProject(id);
        if (full) {
          full.coverDataUrl = cleanCover;
          full.updatedAt = now;
          await ProjectStorage.saveProject(full);
        }
      } catch {}
    }
    return this.getById(id);
  }

  async renameProject(id, newName) {
    const clean = String(newName || '').trim();
    if (!clean) return null;
    const now = Date.now();
    this.projects = this.projects.map((p) => (p.id === id ? { ...p, name: clean, updatedAt: now } : p));
    this._writeLocalMeta(this.projects);

    if (typeof indexedDB !== 'undefined') {
      try {
        const full = await ProjectStorage.getProject(id);
        if (full) {
          full.name = clean;
          full.updatedAt = now;
          await ProjectStorage.saveProject(full);
        }
      } catch {}
    }
    return this.getById(id);
  }

  async duplicateProject(id) {
    const srcMeta = this.getById(id);
    if (!srcMeta) return null;
    const newId = uid('proj');
    const now = Date.now();
    const copyName = `${srcMeta.name} (Copy)`;

    if (typeof indexedDB !== 'undefined') {
      try {
        const full = await ProjectStorage.getProject(id);
        if (full) {
          const clone = deepClone(full);
          clone.id = newId;
          clone.name = copyName;
          clone.createdAt = now;
          clone.updatedAt = now;
          clone.deletedAt = null;
          await ProjectStorage.saveProject(clone);
        }
      } catch {}
    }

    const copyMeta = {
      ...srcMeta,
      id: newId,
      name: copyName,
      deletedAt: null,
      createdAt: now,
      updatedAt: now
    };
    this.projects = [copyMeta, ...this.projects];
    this._writeLocalMeta(this.projects);
    return copyMeta;
  }

  async toggleFavorite(id) {
    const target = this.getById(id);
    if (!target) return null;
    const nextFav = !target.favorite;
    this.projects = this.projects.map((p) => (p.id === id ? { ...p, favorite: nextFav } : p));
    this._writeLocalMeta(this.projects);

    if (typeof indexedDB !== 'undefined') {
      try {
        const full = await ProjectStorage.getProject(id);
        if (full) {
          full.favorite = nextFav;
          await ProjectStorage.saveProject(full);
        }
      } catch {}
    }
    return this.getById(id);
  }

  async moveToTrash(id) {
    const now = Date.now();
    this.projects = this.projects.map((p) => (p.id === id ? { ...p, deletedAt: now } : p));
    this._writeLocalMeta(this.projects);

    if (typeof indexedDB !== 'undefined') {
      try {
        const full = await ProjectStorage.getProject(id);
        if (full) {
          full.deletedAt = now;
          await ProjectStorage.saveProject(full);
        }
      } catch {}
    }
  }

  async restoreFromTrash(id) {
    this.projects = this.projects.map((p) => (p.id === id ? { ...p, deletedAt: null } : p));
    this._writeLocalMeta(this.projects);

    if (typeof indexedDB !== 'undefined') {
      try {
        const full = await ProjectStorage.getProject(id);
        if (full) {
          full.deletedAt = null;
          await ProjectStorage.saveProject(full);
        }
      } catch {}
    }
  }

  async deletePermanently(id) {
    this.projects = this.projects.filter((p) => p.id !== id);
    this._writeLocalMeta(this.projects);
    try { await ProjectStorage.deleteProject(id); } catch {}
  }

  async emptyTrash() {
    const trashedIds = this.projects.filter((p) => p.deletedAt).map((p) => p.id);
    this.projects = this.projects.filter((p) => !p.deletedAt);
    this._writeLocalMeta(this.projects);
    for (const id of trashedIds) {
      try { await ProjectStorage.deleteProject(id); } catch {}
    }
    return trashedIds.length;
  }

  async reconcileExternalSync(syncPayload) {
    if (!syncPayload || typeof syncPayload !== 'object') {
      return { restoredCount: 0, updatedCount: 0, removedCount: 0, pendingUploadIds: [] };
    }

    const restoredMedia = Array.isArray(syncPayload.restoredMediaItems) ? syncPayload.restoredMediaItems : [];
    for (const item of restoredMedia) {
      if (!item || !item.id) continue;
      try {
        await ProjectStorage.saveMediaItem({ ...item, addedAt: item.addedAt || Date.now() });
      } catch {}
    }

    const restoredFonts = Array.isArray(syncPayload.restoredFonts) ? syncPayload.restoredFonts : [];
    for (const font of restoredFonts) {
      if (!font || !font.id) continue;
      try {
        await ProjectStorage.saveFontItem(font);
      } catch {}
    }

    const folderTag = syncPayload.folderLabel || syncPayload.folderUri || (syncPayload.source && syncPayload.source !== 'none' ? syncPayload.source : 'Documents/Lukris');
    const extProjects = Array.isArray(syncPayload.projects) ? syncPayload.projects : [];
    const extIds = new Set((Array.isArray(syncPayload.externalIds) ? syncPayload.externalIds : []).filter(Boolean));
    for (const p of extProjects) {
      if (p?.id) extIds.add(p.id);
    }

    const metaMap = new Map(this.projects.map((m) => [m.id, m]));
    let restoredCount = 0;
    let updatedCount = 0;
    let removedCount = 0;

    for (const rawProj of extProjects) {
      if (!rawProj || !rawProj.id || !Array.isArray(rawProj.layers)) continue;
      let normalized;
      try {
        normalized = deserializeProject(rawProj);
      } catch {
        continue;
      }
      normalized.id = rawProj.id;
      normalized.createdAt = rawProj.createdAt || normalized.createdAt || Date.now();
      normalized.updatedAt = Number(rawProj.updatedAt) || normalized.updatedAt || Date.now();
      normalized.deletedAt = rawProj.deletedAt || null;
      if (folderTag) normalized.externalFolderUri = folderTag;

      const existingMeta = metaMap.get(normalized.id);
      let existingFull = null;
      if (typeof indexedDB !== 'undefined') {
        try { existingFull = await ProjectStorage.getProject(normalized.id); } catch {}
      }

      const localUpdated = Number(existingFull?.updatedAt ?? existingMeta?.updatedAt) || 0;
      const extUpdated = Number(normalized.updatedAt) || 0;

      if (!existingMeta && !existingFull) {
        await ProjectStorage.saveProjectLocalOnly(normalized);
        metaMap.set(normalized.id, this._toMeta(normalized));
        restoredCount++;
      } else if (extUpdated > localUpdated + 500 || !existingFull) {
        await ProjectStorage.saveProjectLocalOnly(normalized);
        metaMap.set(normalized.id, this._toMeta(normalized));
        updatedCount++;
      } else if (folderTag && existingMeta && existingMeta.externalFolderUri !== folderTag) {
        metaMap.set(normalized.id, { ...existingMeta, externalFolderUri: folderTag });
      }
    }

    const pendingUploadIds = [];
    const hasReadableListing = syncPayload.hasReadableListing !== undefined
      ? Boolean(syncPayload.hasReadableListing)
      : Boolean(syncPayload.hasFolderAccess || extIds.size > 0);
    if (syncPayload.folderPresent && hasReadableListing) {
      for (const [id, meta] of Array.from(metaMap.entries())) {
        if (!extIds.has(id)) {
          if (meta.externalFolderUri === folderTag || meta.externalFolderUri === 'Documents/Lukris') {
            metaMap.delete(id);
            try { await ProjectStorage.deleteProjectLocalOnly(id); } catch {}
            removedCount++;
          } else {
            pendingUploadIds.push(id);
          }
        }
      }
    }

    this.projects = [...metaMap.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    this._writeLocalMeta(this.projects);
    return {
      restoredCount,
      updatedCount,
      removedCount,
      pendingUploadIds,
      hasFolderAccess: Boolean(syncPayload.hasFolderAccess),
      needsFolderGrant: Boolean(syncPayload.needsFolderGrant),
      hasReadableListing
    };
  }

  async pushProjectsToExternal(projectIds = [], folderUri = null) {
    if (!Array.isArray(projectIds) || projectIds.length === 0) return;
    if (typeof window === 'undefined' || !window.AndroidBridge?.syncProjectToExternal) return;
    for (const id of projectIds) {
      try {
        let full = null;
        if (typeof indexedDB !== 'undefined') {
          full = await ProjectStorage.getProject(id);
        }
        const meta = this.getById(id);
        if (!full && meta) {
          full = createEmptyProject(meta.name || 'Untitled Project', {
            projectType: meta.projectType || 'video',
            width: meta.width || 1920,
            height: meta.height || 1080,
            fps: meta.fps || 60
          });
          full.id = meta.id;
          full.createdAt = meta.createdAt;
          full.updatedAt = meta.updatedAt;
          full.favorite = Boolean(meta.favorite);
          full.deletedAt = meta.deletedAt || null;
          full.folder = meta.folder || 'My Projects';
          full.coverDataUrl = meta.coverDataUrl || null;
        }
        if (full) {
          if (folderUri) full.externalFolderUri = folderUri;
          await ProjectStorage.saveProjectLocalOnly(full);
          const extPayload = await ProjectStorage.buildExternalSyncPayload(full);
          window.AndroidBridge.syncProjectToExternal(JSON.stringify(extPayload), false);
          if (folderUri) {
            this.projects = this.projects.map((p) => (p.id === id ? { ...p, externalFolderUri: folderUri } : p));
          }
        }
      } catch {}
    }
    this._writeLocalMeta(this.projects);
  }

  async saveImportedMediaItems(items) {
    if (!Array.isArray(items) || items.length === 0) return [];
    const normName = (n) => String(n || '').trim().toLowerCase();
    const normPath = (raw) => {
      const s = String(raw || '').trim();
      if (!s || s.startsWith('data:') || s.startsWith('blob:')) return '';
      return s.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    };
    const pathKeysOf = (it) => {
      const out = [];
      if (!it || typeof it !== 'object') return out;
      for (const f of ['sourceUri', 'originalUri', 'contentUri', 'filePath', 'originalPath', 'path', 'fileName', 'url']) {
        const k = normPath(it[f]);
        if (k && !out.includes(k)) out.push(k);
      }
      return out;
    };
    let existingList = [];
    if (typeof indexedDB !== 'undefined') {
      try { existingList = (await ProjectStorage.listMediaItems()) || []; } catch {}
    }
    const findDup = (cand) => {
      const cFp = String(cand?.fileFingerprint || '').trim().toLowerCase();
      const cName = normName(cand?.name);
      const cPaths = pathKeysOf(cand);
      const cSize = Number(cand?.sizeBytes) || 0;
      const cMod = Number(cand?.lastModified) || 0;
      const cType = String(cand?.type || '').trim().toLowerCase();
      for (const ex of existingList) {
        if (!ex) continue;
        const eFp = String(ex.fileFingerprint || '').trim().toLowerCase();
        if (cFp && eFp && cFp === eFp) return ex;
        if (cSize > 0 && cMod > 0 && Number(ex.sizeBytes) === cSize && Number(ex.lastModified) === cMod) {
          const eType = String(ex.type || '').trim().toLowerCase();
          if (!cType || !eType || cType === eType) return ex;
        }
        if (cPaths.length > 0 && pathKeysOf(ex).some((p) => cPaths.includes(p))) return ex;
        const eName = normName(ex.name);
        if (cName && eName && cName === eName) return ex;
      }
      return null;
    };
    const saved = [];
    for (const raw of items) {
      if (!raw) continue;
      const dup = findDup(raw);
      if (dup) {
        if (!saved.some((s) => s.id === dup.id)) saved.push(dup);
        continue;
      }
      const item = { ...raw, addedAt: Date.now() };
      if (typeof indexedDB !== 'undefined') {
        try { await ProjectStorage.saveMediaItem(item); } catch {}
      }
      existingList.unshift(item);
      saved.push(item);
    }
    return saved;
  }

  getFolderLocationInfo(id) {
    const p = this.getById(id);
    if (!p) return null;
    return {
      folderName: 'Documents/Lukris',
      virtualPath: `Internal/Documents/Lukris/${p.name}.mfproj.json`,
      storageBackend: 'Internal/Documents/Lukris (JSON Project) + IndexedDB Cache',
      projectId: p.id
    };
  }
}
