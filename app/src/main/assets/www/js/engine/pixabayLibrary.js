/**
 * Pixabay Stock Media Library controller:
 * - Hanya Gambar (foto/ilustrasi/vektor) dan Video (MP4) — terpisah rapi per tab.
 * - Pilihan orientasi dropdown: Semua (`all`), Portrait (`height > width`), atau Landscape (`width > height`).
 * - Unduh permanen ke `Documents/Lukris/Media/Images` & `Documents/Lukris/Media/Videos`.
 * - Popup preview (~80% layar HP) terpisah dari tombol Unduh, dengan tombol Close eksplisit.
 */

let _pxReqSeq = 0;

function nextPxReqId(prefix = 'px') {
  _pxReqSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${_pxReqSeq}`;
}

export const PIXABAY_SUPPORTED_TYPES = Object.freeze(['image', 'video']);

export function normalizePixabayMediaType(raw) {
  return String(raw || '').trim().toLowerCase() === 'video' ? 'video' : 'image';
}

export function normalizePixabayOrientation(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'landscape' || v === 'horizontal') return 'landscape';
  if (v === 'portrait' || v === 'vertical') return 'portrait';
  return 'all';
}

export function matchesPixabayOrientation(width, height, orientation) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w <= 0 || h <= 0) return false;
  const norm = normalizePixabayOrientation(orientation);
  if (norm === 'landscape') return w > h;
  if (norm === 'portrait') return h > w;
  return true;
}

export function getPixabayGridColumnCount(_orientation, viewportWidth = 390) {
  return Number(viewportWidth) >= 576 ? 3 : 2;
}

export function formatPixabayDuration(ms) {
  const totalSec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function sanitizePixabayApiKey(raw) {
  let k = String(raw || '').replace(/[\r\n]/g, '').replace(/\\"/g, '"').trim();
  while (
    (k.startsWith('"') && k.endsWith('"')) ||
    (k.startsWith("'") && k.endsWith("'")) ||
    (k.startsWith('`') && k.endsWith('`'))
  ) {
    if (k.length < 2) break;
    k = k.slice(1, -1).trim();
  }
  if (/^PIXABAY_API_KEY=/i.test(k)) {
    k = k.slice(k.indexOf('=') + 1).trim();
  }
  const urlMatch = k.match(/(?:^|[?&])key=([^&\s]+)/i);
  if (urlMatch && urlMatch[1]) {
    k = urlMatch[1].trim();
  }
  k = k.replace(/your_pixabay_api_key_here/gi, '').trim();
  while (k.length >= 16 && k.length % 2 === 0) {
    const half = k.length / 2;
    if (k.slice(0, half) === k.slice(half)) k = k.slice(0, half);
    else break;
  }
  return k;
}

export function isValidPixabayApiKey(raw) {
  const k = sanitizePixabayApiKey(raw);
  if (!k || /\s/.test(k)) return false;
  const low = k.toLowerCase();
  return !low.includes('your_pixabay_api_key_here') && low !== 'null' && low !== 'undefined';
}

export class PixabayLibraryController {
  constructor(app) {
    this.app = app;
    this.pendingSearches = new Map();
    this.pendingDownloads = new Map();
    this.downloadingMap = new Map(); // itemKey -> { pct, mediaType }
    this.showKeySetup = false;
    this.keyError = '';

    this.catalog = {
      image: {
        query: '',
        draftQuery: '',
        orientation: 'all',
        subType: 'all',
        page: 1,
        nextPage: 2,
        hasMore: false,
        loading: false,
        error: '',
        needsApiKey: false,
        items: []
      },
      video: {
        query: '',
        draftQuery: '',
        orientation: 'all',
        subType: 'all',
        page: 1,
        nextPage: 2,
        hasMore: false,
        loading: false,
        error: '',
        needsApiKey: false,
        items: []
      }
    };

    this.downloaded = {
      imageFolder: 'Documents/Lukris/Media/Images',
      videoFolder: 'Documents/Lukris/Media/Videos',
      images: [],
      videos: [],
      loaded: false
    };

    this.previewItem = null;
  }

  hasSavedCustomApiKey() {
    try {
      if (typeof window !== 'undefined' && window.AndroidBridge?.hasSavedCustomPixabayApiKey) {
        return Boolean(window.AndroidBridge.hasSavedCustomPixabayApiKey());
      }
      if (typeof localStorage !== 'undefined') {
        return isValidPixabayApiKey(localStorage.getItem('lukris_pixabay_custom_key_v1') || '');
      }
    } catch {}
    return false;
  }

  async saveCustomApiKey(rawKey, activeMediaType = 'image') {
    const clean = sanitizePixabayApiKey(rawKey);
    if (!isValidPixabayApiKey(clean)) {
      this.keyError = 'Format API key Pixabay tidak valid atau masih kosong.';
      this._notifyPanelRefresh();
      return { ok: false, error: this.keyError };
    }

    let res = { ok: true, hasKey: true };
    if (typeof window !== 'undefined' && window.AndroidBridge?.setPixabayApiKey) {
      try {
        res = JSON.parse(window.AndroidBridge.setPixabayApiKey(clean) || '{}');
      } catch (err) {
        res = { ok: false, error: err?.message || 'Gagal menyimpan API key' };
      }
    } else if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('lukris_pixabay_custom_key_v1', clean);
      } catch {}
    }

    if (!res || !res.ok) {
      this.keyError = res?.error || 'Gagal menyimpan API key Pixabay.';
      this._notifyPanelRefresh();
      return res;
    }

    this.keyError = '';
    this.showKeySetup = false;
    for (const typeKey of ['image', 'video']) {
      this.catalog[typeKey].error = '';
      this.catalog[typeKey].needsApiKey = false;
      this.catalog[typeKey].items = [];
    }
    this._notifyPanelRefresh();

    const targetType = normalizePixabayMediaType(activeMediaType);
    const st = this.catalog[targetType];
    await this.search(targetType, st.draftQuery ?? st.query ?? '', {
      orientation: st.orientation,
      subType: st.subType,
      page: 1,
      append: false
    });
    return { ok: true, hasKey: true };
  }

  clearCustomApiKey(activeMediaType = 'image') {
    if (typeof window !== 'undefined' && window.AndroidBridge?.clearPixabayApiKey) {
      try {
        window.AndroidBridge.clearPixabayApiKey();
      } catch {}
    } else if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem('lukris_pixabay_custom_key_v1');
      } catch {}
    }
    this.keyError = '';
    const targetType = normalizePixabayMediaType(activeMediaType);
    const st = this.catalog[targetType];
    st.items = [];
    st.error = '';
    st.needsApiKey = false;
    this._notifyPanelRefresh();
    this.search(targetType, st.draftQuery ?? st.query ?? '', {
      orientation: st.orientation,
      subType: st.subType,
      page: 1,
      append: false
    });
  }

  getItemKey(item, mediaType = item?.mediaType || 'image') {
    const t = normalizePixabayMediaType(mediaType);
    const id = item?.pixabayId || item?.id || item?.downloadUrl || '';
    return `${t}:${id}`;
  }

  isDownloading(itemKey) {
    return this.downloadingMap.has(itemKey);
  }

  getDownloadProgress(itemKey) {
    return this.downloadingMap.get(itemKey)?.pct ?? null;
  }

  _notifyPanelRefresh() {
    try {
      this.app?.panels?.renderStockMediaPanel?.();
      this._syncPreviewModalFooterState();
    } catch {}
  }

  handleSearchResult(reqId, payload) {
    const resolver = this.pendingSearches.get(reqId);
    if (resolver) {
      this.pendingSearches.delete(reqId);
      resolver(payload || { ok: false, results: [] });
    }
  }

  handleDownloadProgress(reqId, pxId, pct) {
    const entry = this.pendingDownloads.get(reqId);
    const mediaType = entry?.mediaType || 'image';
    const key = entry?.itemKey || `${mediaType}:${pxId}`;
    this.downloadingMap.set(key, {
      pct: Math.max(0, Math.min(100, Number(pct) || 0)),
      mediaType
    });
    this._notifyPanelRefresh();
  }

  handleDownloadComplete(reqId, payload) {
    const entry = this.pendingDownloads.get(reqId);
    if (entry) {
      this.pendingDownloads.delete(reqId);
      this.downloadingMap.delete(entry.itemKey);
      entry.resolve(payload || { ok: false, error: 'Gagal mengunduh media' });
    }
  }

  refreshDownloadedList() {
    if (typeof window !== 'undefined' && window.AndroidBridge?.listDownloadedPixabayJson) {
      try {
        const raw = window.AndroidBridge.listDownloadedPixabayJson();
        const parsed = JSON.parse(raw || '{}');
        this.downloaded = {
          imageFolder: parsed.imageFolder || 'Documents/Lukris/Media/Images',
          videoFolder: parsed.videoFolder || 'Documents/Lukris/Media/Videos',
          images: Array.isArray(parsed.images) ? parsed.images : [],
          videos: Array.isArray(parsed.videos) ? parsed.videos : [],
          loaded: true
        };
        this._syncDownloadedFlagsInCatalog('image');
        this._syncDownloadedFlagsInCatalog('video');
        return this.downloaded;
      } catch {}
    }
    this.downloaded.loaded = true;
    return this.downloaded;
  }

  _syncDownloadedFlagsInCatalog(mediaType) {
    const t = normalizePixabayMediaType(mediaType);
    const list = t === 'video' ? this.downloaded.videos : this.downloaded.images;
    const byPxId = new Map();
    for (const item of list) {
      if (item?.pixabayId) byPxId.set(String(item.pixabayId), item);
    }
    const catState = this.catalog[t];
    if (!catState || !Array.isArray(catState.items)) return;
    for (const entry of catState.items) {
      const pxId = String(entry?.pixabayId || entry?.id || '');
      const matched = byPxId.get(pxId) || null;
      entry.downloaded = Boolean(matched);
      if (matched) entry.mediaItem = matched;
      else delete entry.mediaItem;
    }
  }

  setOrientation(mediaType, orientation) {
    const t = normalizePixabayMediaType(mediaType);
    const nextOrient = normalizePixabayOrientation(orientation);
    const st = this.catalog[t];
    if (!st) return;
    if (st.orientation === nextOrient && st.items.length > 0) return;
    st.orientation = nextOrient;
    st.items = [];
    st.page = 1;
    st.nextPage = 2;
    st.hasMore = false;
    this.search(t, st.draftQuery ?? st.query ?? '', {
      orientation: nextOrient,
      subType: st.subType,
      page: 1,
      append: false
    });
  }

  setSubType(mediaType, subType) {
    const t = normalizePixabayMediaType(mediaType);
    const st = this.catalog[t];
    if (!st) return;
    const cleanSub = String(subType || 'all').trim().toLowerCase() || 'all';
    if (st.subType === cleanSub && st.items.length > 0) return;
    st.subType = cleanSub;
    st.items = [];
    st.page = 1;
    st.nextPage = 2;
    st.hasMore = false;
    this.search(t, st.draftQuery ?? st.query ?? '', {
      orientation: st.orientation,
      subType: cleanSub,
      page: 1,
      append: false
    });
  }

  async search(mediaType, query, { orientation, subType, page = 1, append = false } = {}) {
    const t = normalizePixabayMediaType(mediaType);
    const state = this.catalog[t];
    const cleanQuery = String(query ?? state.query ?? '').trim();
    const normOrient = normalizePixabayOrientation(orientation ?? state.orientation);
    const cleanSub = String(subType ?? state.subType ?? 'all').trim().toLowerCase() || 'all';
    const targetPage = Math.max(1, Number(page) || 1);

    state.query = cleanQuery;
    state.draftQuery = cleanQuery;
    state.orientation = normOrient;
    state.subType = cleanSub;
    state.loading = true;
    state.error = '';
    state.needsApiKey = false;
    if (!append) {
      state.page = 1;
      state.nextPage = 2;
    }
    this._notifyPanelRefresh();

    let res = null;
    if (typeof window !== 'undefined' && window.AndroidBridge?.searchPixabayMediaAsync) {
      const reqId = nextPxReqId('pxs');
      res = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (this.pendingSearches.has(reqId)) {
            this.pendingSearches.delete(reqId);
            resolve({ ok: false, error: 'Waktu pencarian Pixabay habis', results: [] });
          }
        }, 20000);
        this.pendingSearches.set(reqId, (payload) => {
          clearTimeout(timer);
          resolve(payload);
        });
        try {
          window.AndroidBridge.searchPixabayMediaAsync(
            reqId,
            t,
            cleanQuery,
            normOrient,
            targetPage,
            cleanSub
          );
        } catch (err) {
          clearTimeout(timer);
          this.pendingSearches.delete(reqId);
          resolve({ ok: false, error: err?.message || 'Bridge search error', results: [] });
        }
      });
    } else {
      // Browser/Web fallback for desktop preview if AndroidBridge isn't mounted
      res = await this._browserFallbackSearch(t, cleanQuery, normOrient, targetPage, cleanSub);
    }

    state.loading = false;
    if (!res || !res.ok) {
      state.needsApiKey = Boolean(res?.needsApiKey);
      state.error = res?.error || `Gagal memuat ${t === 'video' ? 'video' : 'gambar'} Pixabay`;
      if (!append) state.items = [];
      this._notifyPanelRefresh();
      return [];
    }

    const rawIncoming = Array.isArray(res.results) ? res.results : [];
    const incoming = rawIncoming.filter((it) =>
      matchesPixabayOrientation(it.width, it.height, normOrient)
    );
    state.page = targetPage;
    state.nextPage = Number(res.nextPage) || (targetPage + 1);
    state.hasMore = Boolean(res.hasMore);
    state.error = '';

    if (append) {
      const seen = new Set(state.items.map((x) => this.getItemKey(x, t)));
      for (const item of incoming) {
        const k = this.getItemKey(item, t);
        if (!seen.has(k)) {
          seen.add(k);
          state.items.push(item);
        }
      }
    } else {
      state.items = incoming;
    }

    this._syncDownloadedFlagsInCatalog(t);
    this._notifyPanelRefresh();
    return state.items;
  }

  async _browserFallbackSearch(mediaType, cleanQuery, normOrient, targetPage, cleanSub) {
    try {
      let localKey = '';
      try {
        if (typeof localStorage !== 'undefined') {
          localKey = sanitizePixabayApiKey(localStorage.getItem('lukris_pixabay_custom_key_v1') || '');
        }
      } catch {}
      const bridgeKey = sanitizePixabayApiKey(window.AndroidBridge?.getPixabayApiKey?.() || '');
      const apiKey = isValidPixabayApiKey(localKey)
        ? localKey
        : (isValidPixabayApiKey(bridgeKey) ? bridgeKey : '');
      if (!apiKey) {
        return {
          ok: false,
          needsApiKey: true,
          error: 'API Key Pixabay belum diatur. Tempel API key Anda di bawah ini untuk menampilkan gambar & video.',
          results: []
        };
      }
      const isVid = mediaType === 'video';
      const endpoint = isVid ? 'https://pixabay.com/api/videos/' : 'https://pixabay.com/api/';
      const safePage = Math.max(1, Math.min(25, Math.floor(Number(targetPage) || 1)));
      const safeQuery = String(cleanQuery || '').trim().slice(0, 100);
      const qs = new URLSearchParams({
        key: apiKey,
        safesearch: 'true',
        page: String(safePage),
        per_page: '20'
      });
      if (safeQuery) qs.set('q', safeQuery);
      if (isVid) {
        qs.set('video_type', cleanSub);
      } else {
        qs.set('image_type', cleanSub);
        const pixOrient = normOrient === 'portrait'
          ? 'vertical'
          : (normOrient === 'landscape' ? 'horizontal' : 'all');
        qs.set('orientation', pixOrient);
      }
      const resp = await fetch(`${endpoint}?${qs.toString()}`);
      if (!resp.ok) {
        let detail = '';
        try {
          detail = (await resp.text()).trim().replace(/\s+/g, ' ').slice(0, 140);
        } catch {}
        const isKeyErr = (resp.status === 400 || resp.status === 401 || resp.status === 403) &&
          (!detail || /API key/i.test(detail));
        return {
          ok: false,
          needsApiKey: isKeyErr,
          error: detail
            ? `Permintaan Pixabay ditolak (HTTP ${resp.status}: ${detail})`
            : `Permintaan Pixabay ditolak (HTTP ${resp.status})`,
          results: []
        };
      }
      const data = await resp.json();
      const hits = Array.isArray(data.hits) ? data.hits : [];
      const results = [];
      for (const h of hits) {
        if (isVid) {
          const v = h?.videos?.medium?.url ? h.videos.medium : (h?.videos?.small || h?.videos?.large);
          const pv = h?.videos?.small?.url ? h.videos.small : v;
          if (!v?.url || !matchesPixabayOrientation(v.width, v.height, normOrient)) continue;
          const durSec = Number(h.duration) || 0;
          results.push({
            id: String(h.id),
            pixabayId: String(h.id),
            mediaType: 'video',
            orientation: normOrient,
            title: String(h.tags || '').split(',')[0]?.trim() || `Video #${h.id}`,
            tags: String(h.tags || ''),
            user: h.user || 'Pixabay Creator',
            width: Number(v.width),
            height: Number(v.height),
            durationSec: durSec,
            durationMs: durSec * 1000,
            sizeBytes: Number(v.size) || 0,
            thumbUrl: v.thumbnail || pv?.thumbnail || '',
            previewUrl: pv?.url || v.url,
            downloadUrl: v.url,
            downloaded: false
          });
        } else {
          const w = Number(h.imageWidth || h.webformatWidth || h.previewWidth || 0);
          const ht = Number(h.imageHeight || h.webformatHeight || h.previewHeight || 0);
          if (!matchesPixabayOrientation(w, ht, normOrient)) continue;
          results.push({
            id: String(h.id),
            pixabayId: String(h.id),
            mediaType: 'image',
            orientation: normOrient,
            title: String(h.tags || '').split(',')[0]?.trim() || `Image #${h.id}`,
            tags: String(h.tags || ''),
            user: h.user || 'Pixabay Creator',
            width: w,
            height: ht,
            durationMs: 0,
            sizeBytes: Number(h.imageSize) || 0,
            thumbUrl: h.webformatURL || h.previewURL || '',
            previewUrl: h.largeImageURL || h.webformatURL || '',
            downloadUrl: h.largeImageURL || h.webformatURL || '',
            downloaded: false
          });
        }
      }
      return {
        ok: true,
        mediaType,
        orientation: normOrient,
        page: targetPage,
        nextPage: targetPage + 1,
        hasMore: (targetPage * 30) < (Number(data.totalHits) || 0),
        results
      };
    } catch (err) {
      return { ok: false, error: err?.message || 'Network error', results: [] };
    }
  }

  async downloadItem(item, { addToTimelineAfter = false } = {}) {
    if (!item) return { ok: false, error: 'Item tidak valid' };
    const mediaType = normalizePixabayMediaType(item.mediaType || item.type);
    const key = this.getItemKey(item, mediaType);

    if (item.downloaded && item.mediaItem?.url) {
      if (addToTimelineAfter) {
        await this.app?.insertPixabayMediaItem?.(item.mediaItem);
      }
      return { ok: true, alreadyDownloaded: true, mediaItem: item.mediaItem };
    }

    if (this.downloadingMap.has(key)) {
      this.app?.showToast?.('Sedang mengunduh, tunggu sebentar...');
      return { ok: false, error: 'Sedang mengunduh' };
    }

    this.downloadingMap.set(key, { pct: 3, mediaType });
    this._notifyPanelRefresh();

    let res = null;
    if (typeof window !== 'undefined' && window.AndroidBridge?.downloadPixabayAssetAsync) {
      const reqId = nextPxReqId('pxdl');
      res = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (this.pendingDownloads.has(reqId)) {
            this.pendingDownloads.delete(reqId);
            this.downloadingMap.delete(key);
            resolve({ ok: false, error: 'Waktu unduh melebihi batas' });
          }
        }, 90000);
        this.pendingDownloads.set(reqId, {
          itemKey: key,
          mediaType,
          resolve: (payload) => {
            clearTimeout(timer);
            resolve(payload);
          }
        });
        try {
          window.AndroidBridge.downloadPixabayAssetAsync(reqId, JSON.stringify(item));
        } catch (err) {
          clearTimeout(timer);
          this.pendingDownloads.delete(reqId);
          this.downloadingMap.delete(key);
          resolve({ ok: false, error: err?.message || 'Bridge download error' });
        }
      });
    } else {
      // Browser/desktop fallback
      this.downloadingMap.delete(key);
      const url = item.downloadUrl || item.previewUrl || item.thumbUrl;
      res = url
        ? {
            ok: true,
            mediaType,
            mediaItem: {
              id: `px_${mediaType === 'video' ? 'vid' : 'img'}_${item.id || Date.now()}`,
              pixabayId: String(item.pixabayId || item.id || ''),
              mediaType,
              type: mediaType,
              name: item.title || `Pixabay_${item.id}`,
              title: item.title || `Pixabay_${item.id}`,
              displayTitle: item.title || `Pixabay_${item.id}`,
              user: item.user || 'Pixabay',
              orientation: normalizePixabayOrientation(item.orientation),
              url,
              thumbUrl: item.thumbUrl || url,
              width: Number(item.width) || 1280,
              height: Number(item.height) || 720,
              durationMs: mediaType === 'video' ? Math.max(1000, Number(item.durationMs) || 5000) : 5000,
              sizeBytes: Number(item.sizeBytes) || 0,
              hasAudio: false,
              downloaded: true
            }
          }
        : { ok: false, error: 'URL tidak tersedia' };
    }

    this.downloadingMap.delete(key);

    if (!res || !res.ok || !res.mediaItem) {
      this._notifyPanelRefresh();
      this.app?.showToast?.(res?.error || 'Gagal mengunduh media Pixabay', 'warning');
      return { ok: false, error: res?.error || 'Gagal mengunduh' };
    }

    item.downloaded = true;
    item.mediaItem = res.mediaItem;
    if (this.previewItem && this.getItemKey(this.previewItem, mediaType) === key) {
      this.previewItem.downloaded = true;
      this.previewItem.mediaItem = res.mediaItem;
    }

    this.refreshDownloadedList();
    await this.app?.registerPixabayDownloadedMedia?.(res.mediaItem);
    this._notifyPanelRefresh();

    if (addToTimelineAfter) {
      await this.app?.insertPixabayMediaItem?.(res.mediaItem);
    } else {
      const folderHint = mediaType === 'video' ? 'Videos' : 'Images';
      this.app?.showToast?.(`Berhasil diunduh ke Media/${folderHint}`);
    }
    return res;
  }

  deleteDownloaded(item) {
    const mediaId = String(item?.id || item?.mediaItem?.id || '').trim();
    if (!mediaId) return false;
    if (typeof window !== 'undefined' && window.AndroidBridge?.deleteDownloadedPixabayMedia) {
      try {
        window.AndroidBridge.deleteDownloadedPixabayMedia(mediaId);
      } catch {}
    }
    this.refreshDownloadedList();
    this._notifyPanelRefresh();
    this.app?.showToast?.('File unduhan dihapus');
    return true;
  }

  openPreviewModal(rawItem) {
    if (!rawItem) return;
    const item = { ...rawItem };
    this.previewItem = item;

    const modalEl = document.getElementById('modalPixabayPreview');
    if (!modalEl) return;

    const titleEl = document.getElementById('lblPxPreviewTitle');
    const metaEl = document.getElementById('lblPxPreviewMeta');
    const typeBadgeEl = document.getElementById('badgePxPreviewType');
    const orientBadgeEl = document.getElementById('badgePxPreviewOrient');
    const imgEl = document.getElementById('imgPxPreviewStage');
    const vidEl = document.getElementById('vidPxPreviewStage');
    const spinnerEl = document.getElementById('pxPreviewSpinner');

    const mediaType = normalizePixabayMediaType(item.mediaType || item.type);
    const isVideo = mediaType === 'video';
    const orient = normalizePixabayOrientation(item.orientation || ((Number(item.width) > Number(item.height)) ? 'landscape' : 'portrait'));
    const title = item.displayTitle || item.title || item.name || (isVideo ? 'Video Pixabay' : 'Gambar Pixabay');

    if (titleEl) titleEl.textContent = title;
    if (typeBadgeEl) {
      typeBadgeEl.className = `badge ${isVideo ? 'bg-info-subtle text-info' : 'bg-warning-subtle text-warning'} flex-shrink-0`;
      typeBadgeEl.innerHTML = `<i class="bi ${isVideo ? 'bi-camera-video-fill' : 'bi-image-fill'} me-1"></i>${isVideo ? 'VIDEO' : 'GAMBAR'}`;
    }
    if (orientBadgeEl) {
      orientBadgeEl.className = 'badge bg-secondary-subtle text-light flex-shrink-0';
      orientBadgeEl.textContent = orient === 'landscape' ? 'Landscape' : 'Portrait';
    }

    const resText = (item.width > 0 && item.height > 0) ? `${item.width}×${item.height}` : '';
    const durText = (isVideo && item.durationMs > 0) ? formatPixabayDuration(item.durationMs) : '';
    const authorText = item.user || item.creator ? `oleh ${item.user || item.creator}` : 'Pixabay';
    if (metaEl) {
      metaEl.textContent = [resText, durText, authorText].filter(Boolean).join(' · ');
    }

    // Stop any previous playback cleanly
    if (vidEl) {
      try { vidEl.pause(); } catch {}
      vidEl.removeAttribute('src');
      try { vidEl.load(); } catch {}
    }
    if (imgEl) {
      imgEl.removeAttribute('src');
    }

    if (spinnerEl) spinnerEl.classList.remove('d-none');

    if (isVideo) {
      if (imgEl) imgEl.classList.add('d-none');
      if (vidEl) {
        vidEl.classList.remove('d-none');
        const srcUrl = item.mediaItem?.url || item.url || item.previewUrl || item.downloadUrl || '';
        const posterUrl = item.thumbUrl || '';
        if (posterUrl) vidEl.poster = posterUrl;
        else vidEl.removeAttribute('poster');
        vidEl.onloadeddata = () => spinnerEl?.classList.add('d-none');
        vidEl.onerror = () => spinnerEl?.classList.add('d-none');
        vidEl.src = srcUrl;
        try {
          vidEl.play?.().catch?.(() => {});
        } catch {}
      }
    } else {
      if (vidEl) vidEl.classList.add('d-none');
      if (imgEl) {
        imgEl.classList.remove('d-none');
        const imgSrc = item.mediaItem?.url || item.url || item.previewUrl || item.thumbUrl || '';
        imgEl.onload = () => spinnerEl?.classList.add('d-none');
        imgEl.onerror = () => spinnerEl?.classList.add('d-none');
        imgEl.alt = title;
        imgEl.src = imgSrc;
      }
    }

    this._bindPreviewModalActions(modalEl);
    this._syncPreviewModalFooterState();

    const bsModal = (typeof bootstrap !== 'undefined' ? bootstrap : window.bootstrap)?.Modal;
    if (bsModal) {
      bsModal.getOrCreateInstance(modalEl).show();
    } else {
      modalEl.classList.add('show');
      modalEl.style.display = 'block';
    }
  }

  closePreviewModal() {
    const modalEl = document.getElementById('modalPixabayPreview');
    const vidEl = document.getElementById('vidPxPreviewStage');
    if (vidEl) {
      try { vidEl.pause(); } catch {}
      vidEl.removeAttribute('src');
      try { vidEl.load(); } catch {}
    }
    if (!modalEl) return;
    const bsModal = (typeof bootstrap !== 'undefined' ? bootstrap : window.bootstrap)?.Modal;
    if (bsModal) {
      bsModal.getInstance(modalEl)?.hide();
    } else {
      modalEl.classList.remove('show');
      modalEl.style.display = 'none';
    }
  }

  _bindPreviewModalActions(modalEl) {
    if (modalEl.dataset.pxBound === '1') return;
    modalEl.dataset.pxBound = '1';

    modalEl.addEventListener('hidden.bs.modal', () => {
      const vidEl = document.getElementById('vidPxPreviewStage');
      if (vidEl) {
        try { vidEl.pause(); } catch {}
        vidEl.removeAttribute('src');
        try { vidEl.load(); } catch {}
      }
    });

    document.getElementById('btnPxPreviewCloseTop')?.addEventListener('click', () => this.closePreviewModal());
    document.getElementById('btnPxPreviewCloseBottom')?.addEventListener('click', () => this.closePreviewModal());

    document.getElementById('btnPxPreviewDownload')?.addEventListener('click', async () => {
      if (!this.previewItem) return;
      await this.downloadItem(this.previewItem, { addToTimelineAfter: false });
    });

    document.getElementById('btnPxPreviewUse')?.addEventListener('click', async () => {
      if (!this.previewItem) return;
      const item = this.previewItem;
      if (item.downloaded && item.mediaItem?.url) {
        this.closePreviewModal();
        await this.app?.insertPixabayMediaItem?.(item.mediaItem);
        return;
      }
      const res = await this.downloadItem(item, { addToTimelineAfter: false });
      if (res?.ok && res?.mediaItem) {
        this.closePreviewModal();
        await this.app?.insertPixabayMediaItem?.(res.mediaItem);
      }
    });
  }

  _syncPreviewModalFooterState() {
    const item = this.previewItem;
    if (!item) return;
    const dlBtn = document.getElementById('btnPxPreviewDownload');
    const useBtn = document.getElementById('btnPxPreviewUse');
    const mediaType = normalizePixabayMediaType(item.mediaType || item.type);
    const key = this.getItemKey(item, mediaType);
    const isDl = this.isDownloading(key);
    const pct = this.getDownloadProgress(key);
    const isSaved = Boolean(item.downloaded && (item.mediaItem?.url || item.url));

    if (dlBtn) {
      dlBtn.disabled = isDl || isSaved;
      if (isDl) {
        dlBtn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>Unduh ${pct ?? 0}%`;
      } else if (isSaved) {
        dlBtn.innerHTML = `<i class="bi bi-check-circle-fill me-1"></i>Terunduh`;
      } else {
        dlBtn.innerHTML = `<i class="bi bi-download me-1"></i>Unduh`;
      }
    }
    if (useBtn) {
      useBtn.disabled = isDl;
      useBtn.innerHTML = isSaved
        ? `<i class="bi bi-plus-circle-fill me-1"></i>Tambah ke Timeline`
        : `<i class="bi bi-cloud-arrow-down-fill me-1"></i>Unduh &amp; Pakai`;
    }
  }
}
