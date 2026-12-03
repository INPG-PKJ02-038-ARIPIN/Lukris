/**
 * Openverse Audio API client, native download-before-play controller,
 * and downloaded audio folder browser (`Documents/Lukris/Audio/Musik` & `Effect`).
 */

let _reqSeq = 0;

function nextReqId(prefix = 'ov') {
  _reqSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${_reqSeq}`;
}

export function formatAudioDurationClock(ms) {
  const totalSec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class OpenverseAudioController {
  constructor(app) {
    this.app = app;
    this.pendingSearches = new Map();
    this.pendingDownloads = new Map();

    // Separate catalog states per category ('musik' | 'effect')
    this.catalog = {
      musik: {
        query: '',
        licenseFilter: 'all',
        page: 1,
        hasMore: false,
        loading: false,
        error: '',
        items: []
      },
      effect: {
        query: '',
        licenseFilter: 'all',
        page: 1,
        hasMore: false,
        loading: false,
        error: '',
        items: []
      }
    };

    this.downloaded = {
      musikFolder: 'Documents/Lukris/Audio/Musik',
      effectFolder: 'Documents/Lukris/Audio/Effect',
      musik: [],
      effect: [],
      loaded: false
    };

    this.downloadingMap = new Map(); // trackKey -> { pct, category }
    this.playingKey = null;
    this.previewAudioEl = null;
    this._previewBlobUrl = null;
    this._browserBlobCache = new Map();
  }

  getTrackKey(track, category) {
    const cat = category === 'effect' ? 'effect' : 'musik';
    return `${cat}:${track?.id || track?.mediaId || track?.url || ''}`;
  }

  isDownloading(trackKey) {
    return this.downloadingMap.has(trackKey);
  }

  getDownloadProgress(trackKey) {
    return this.downloadingMap.get(trackKey)?.pct ?? null;
  }

  stopPreview(silent = false) {
    if (this.previewAudioEl) {
      try {
        this.previewAudioEl.pause();
        this.previewAudioEl.src = '';
      } catch {}
    }
    if (this._previewBlobUrl) {
      try { URL.revokeObjectURL(this._previewBlobUrl); } catch {}
      this._previewBlobUrl = null;
    }
    const prevKey = this.playingKey;
    this.playingKey = null;
    if (!silent && prevKey) {
      this._notifyPanelRefresh();
    }
  }

  _notifyPanelRefresh() {
    try {
      this.app?.panels?.renderAudioToolsPanel?.();
    } catch {}
  }

  handleSearchResult(reqId, payload) {
    const resolver = this.pendingSearches.get(reqId);
    if (resolver) {
      this.pendingSearches.delete(reqId);
      resolver(payload || { ok: false, results: [] });
    }
  }

  handleDownloadProgress(reqId, trackId, pct) {
    const entry = this.pendingDownloads.get(reqId);
    const cat = entry?.category || 'musik';
    const key = entry?.trackKey || `${cat}:${trackId}`;
    this.downloadingMap.set(key, { pct: Math.max(0, Math.min(100, Number(pct) || 0)), category: cat });
    this._notifyPanelRefresh();
  }

  handleDownloadComplete(reqId, payload) {
    const entry = this.pendingDownloads.get(reqId);
    if (entry) {
      this.pendingDownloads.delete(reqId);
      this.downloadingMap.delete(entry.trackKey);
      entry.resolve(payload || { ok: false, error: 'Download failed' });
    }
  }

  refreshDownloadedList() {
    if (typeof window !== 'undefined' && window.AndroidBridge?.listDownloadedAudioJson) {
      try {
        const raw = window.AndroidBridge.listDownloadedAudioJson();
        const parsed = JSON.parse(raw || '{}');
        this.downloaded = {
          musikFolder: parsed.musikFolder || 'Documents/Lukris/Audio/Musik',
          effectFolder: parsed.effectFolder || 'Documents/Lukris/Audio/Effect',
          musik: Array.isArray(parsed.musik) ? parsed.musik : [],
          effect: Array.isArray(parsed.effect) ? parsed.effect : [],
          loaded: true
        };
        this._syncDownloadedFlagsInCatalog('musik');
        this._syncDownloadedFlagsInCatalog('effect');
        return this.downloaded;
      } catch {}
    }
    this.downloaded.loaded = true;
    return this.downloaded;
  }

  _syncDownloadedFlagsInCatalog(category) {
    const cat = category === 'effect' ? 'effect' : 'musik';
    const list = cat === 'effect' ? this.downloaded.effect : this.downloaded.musik;
    const byOvId = new Map();
    for (const item of list) {
      if (item?.openverseId) byOvId.set(String(item.openverseId), item);
      if (item?.shortId) byOvId.set(String(item.shortId), item);
    }
    const catState = this.catalog[cat];
    if (!catState || !Array.isArray(catState.items)) return;
    for (const tr of catState.items) {
      const cleanId = String(tr?.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18);
      const matched = byOvId.get(String(tr?.id || '')) || byOvId.get(cleanId) || null;
      tr.downloaded = Boolean(matched);
      if (matched) tr.mediaItem = matched;
      else delete tr.mediaItem;
    }
  }

  async search(category, query, { page = 1, append = false, licenseFilter } = {}) {
    const cat = category === 'effect' ? 'effect' : 'musik';
    const state = this.catalog[cat];
    const cleanQuery = String(query ?? state.query ?? '').trim();
    const cleanLicense = licenseFilter ?? state.licenseFilter ?? 'all';

    state.query = cleanQuery;
    state.licenseFilter = cleanLicense;
    state.loading = true;
    state.error = '';
    if (!append) {
      state.page = 1;
    }
    this._notifyPanelRefresh();

    let res = null;
    if (typeof window !== 'undefined' && window.AndroidBridge?.searchOpenverseAudioAsync) {
      const reqId = nextReqId('search');
      res = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (this.pendingSearches.has(reqId)) {
            this.pendingSearches.delete(reqId);
            resolve({ ok: false, error: 'Waktu pencarian audio habis', results: [] });
          }
        }, 16000);
        this.pendingSearches.set(reqId, (payload) => {
          clearTimeout(timer);
          resolve(payload);
        });
        try {
          window.AndroidBridge.searchOpenverseAudioAsync(reqId, cleanQuery, cat, page, cleanLicense);
        } catch (err) {
          clearTimeout(timer);
          this.pendingSearches.delete(reqId);
          resolve({ ok: false, error: err?.message || 'Bridge search error', results: [] });
        }
      });
    } else {
      // Browser preview fallback
      try {
        let handledLots = false;
        if (cat === 'effect' && page === 1) {
          try {
            const lotsParams = new URLSearchParams({ limit: '20' });
            if (cleanQuery) lotsParams.set('q', cleanQuery);
            const lResp = await fetch(`https://api.lotsofsounds.com/api/v1/sounds/sample?${lotsParams.toString()}`);
            if (lResp.ok) {
              const lData = await lResp.json();
              const rawList = Array.isArray(lData.data) ? lData.data : [];
              if (rawList.length > 0) {
                const items = rawList
                  .filter((r) => Boolean(r?.stream_url))
                  .map((r, i) => {
                    const sUrl = String(r.stream_url);
                    const fullUrl = sUrl.startsWith('http') ? sUrl : `https://api.lotsofsounds.com${sUrl.startsWith('/') ? '' : '/'}${sUrl}`;
                    return {
                      id: String(r.id || `sfx_${i}`),
                      title: String(r.name || 'Sound Effect').trim(),
                      creator: 'Lots of Sounds',
                      license: 'CC0',
                      licenseUrl: '',
                      url: fullUrl,
                      durationMs: Math.max(0, Math.round((Number(r.duration) || 0) * 1000)),
                      filetype: 'mp3',
                      category: 'effect',
                      tagsText: Array.isArray(r.tags) ? r.tags.slice(0, 3).join(' · ') : '',
                      needsStreamResolve: true,
                      downloaded: this._browserBlobCache.has(`effect:${r.id}`)
                    };
                  });
                if (items.length > 0) {
                  res = { ok: true, page: 1, hasMore: true, results: items };
                  handledLots = true;
                }
              }
            }
          } catch {}
        }

        if (!handledLots) {
          const qs = new URLSearchParams({
            page: String(page),
            page_size: '20'
          });
          if (cleanQuery) qs.set('q', cleanQuery);
          if (cat === 'effect') qs.set('source', 'freesound');
          else qs.set('category', 'music');

          if (cleanLicense === 'cc0') qs.set('license', 'cc0');
          else if (cleanLicense === 'commercial') qs.set('license_type', 'commercial');

          const resp = await fetch(`https://api.openverse.org/v1/audio/?${qs.toString()}`);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const data = await resp.json();
          const raw = Array.isArray(data.results) ? data.results : [];
          const items = raw
            .filter((r) => Boolean(r?.url))
            .map((r, i) => ({
              id: String(r.id || `aud_${page}_${i}`),
              title: String(r.title || (cat === 'effect' ? 'Sound Effect' : 'Musik')).trim(),
              creator: String(r.creator || 'Audio Creator').trim(),
              license: String(r.license || 'CC').toUpperCase(),
              licenseUrl: r.license_url || '',
              url: r.url,
              durationMs: Number(r.duration) || 0,
              filetype: String(r.filetype || '').toLowerCase(),
              category: cat,
              tagsText: Array.isArray(r.tags) ? r.tags.slice(0, 3).map((t) => t?.name).filter(Boolean).join(' · ') : '',
              downloaded: this._browserBlobCache.has(`${cat}:${r.id}`)
            }));
          res = {
            ok: true,
            page,
            hasMore: page < (Number(data.page_count) || 1) && items.length > 0,
            results: items
          };
        }
      } catch (err) {
        res = { ok: false, error: err?.message || 'Gagal memuat daftar audio', results: [] };
      }
    }

    state.loading = false;
    if (res?.ok) {
      const nextItems = Array.isArray(res.results) ? res.results : [];
      state.items = append ? [...state.items, ...nextItems] : nextItems;
      state.page = Number(res.page) || page;
      state.hasMore = Boolean(res.hasMore);
      state.error = nextItems.length === 0 ? 'Tidak ada hasil ditemukan untuk kata kunci tersebut.' : '';
      this.refreshDownloadedList();
    } else {
      state.error = res?.error || 'Gagal mencari audio';
      if (!append && state.items.length === 0) state.items = [];
    }
    this._notifyPanelRefresh();
    return res;
  }

  async ensureTrackDownloaded(track, category) {
    const cat = category === 'effect' ? 'effect' : 'musik';
    const trackKey = this.getTrackKey(track, cat);
    const folderLabel = cat === 'effect' ? 'Documents/Lukris/Audio/Effect' : 'Documents/Lukris/Audio/Musik';

    // Already downloaded natively (catalog wrapper with .mediaItem or local downloaded entry itself)
    if (track?.downloaded && track?.mediaItem?.url) {
      return { ok: true, alreadyDownloaded: true, mediaItem: track.mediaItem, folderPath: folderLabel };
    }
    const trackUrl = String(track?.url || '');
    const isLocalUrl =
      trackUrl.startsWith('blob:') ||
      trackUrl.startsWith('file:') ||
      trackUrl.includes('appassets.androidplatform.net');
    if (
      trackUrl &&
      (isLocalUrl ||
        (track?.downloaded && (track?.folderPath || track?.sourceUri || track?.sourcePath)) ||
        (!track?.openverseId && track?.folderPath))
    ) {
      return {
        ok: true,
        alreadyDownloaded: true,
        mediaItem: track,
        folderPath: track.folderPath || folderLabel
      };
    }

    if (this.downloadingMap.has(trackKey)) {
      return { ok: false, busy: true, error: 'Sedang mengunduh...' };
    }

    if (typeof window !== 'undefined' && window.AndroidBridge?.downloadOpenverseAudioAsync) {
      this.downloadingMap.set(trackKey, { pct: 2, category: cat });
      this._notifyPanelRefresh();
      const reqId = nextReqId('dl');

      const res = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (this.pendingDownloads.has(reqId)) {
            this.pendingDownloads.delete(reqId);
            this.downloadingMap.delete(trackKey);
            resolve({ ok: false, error: 'Waktu unduh audio habis' });
          }
        }, 65000);
        this.pendingDownloads.set(reqId, {
          trackKey,
          category: cat,
          resolve: (payload) => {
            clearTimeout(timer);
            resolve(payload);
          }
        });
        try {
          window.AndroidBridge.downloadOpenverseAudioAsync(reqId, JSON.stringify(track), cat);
        } catch (err) {
          clearTimeout(timer);
          this.pendingDownloads.delete(reqId);
          this.downloadingMap.delete(trackKey);
          resolve({ ok: false, error: err?.message || 'Bridge download failed' });
        }
      });

      if (res?.ok && res?.mediaItem) {
        track.downloaded = true;
        track.mediaItem = res.mediaItem;
        this.refreshDownloadedList();
        if (!res.alreadyDownloaded) {
          this.app?.showToast?.(`Tersimpan di ${res.folderPath || folderLabel}`);
        }
      } else if (res?.error) {
        this.app?.showToast?.(res.error);
      }
      this._notifyPanelRefresh();
      return res;
    }

    // Browser preview fallback: download blob first before playing
    this.downloadingMap.set(trackKey, { pct: 35, category: cat });
    this._notifyPanelRefresh();
    try {
      let resp = await fetch(track.url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const cType = resp.headers.get('content-type') || '';
      if (track.needsStreamResolve || cType.includes('application/json')) {
        const sJson = await resp.json();
        const nested = sJson?.data?.stream_url || sJson?.stream_url;
        if (!nested) throw new Error('Tautan audio tidak ditemukan');
        resp = await fetch(nested);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const id = `ov_${cat}_${String(track.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18)}`;
      const mediaItem = {
        id,
        openverseId: String(track.id || ''),
        title: track.title || 'Audio Track',
        displayTitle: track.title || 'Audio Track',
        name: `${(track.title || 'Audio').replace(/\s+/g, '_')}.mp3`,
        creator: track.creator || 'Audio Creator',
        license: track.license || 'CC',
        category: cat,
        folderPath: folderLabel,
        displayPath: `${folderLabel}/${track.title || 'Audio'}.mp3`,
        type: 'audio',
        mimeType: blob.type || 'audio/mpeg',
        url: blobUrl,
        thumbUrl: '',
        width: 0,
        height: 0,
        durationMs: Number(track.durationMs) || 4000,
        sizeBytes: blob.size,
        hasAudio: true,
        downloaded: true,
        downloadedAt: Date.now()
      };
      this._browserBlobCache.set(trackKey, mediaItem);
      const list = cat === 'effect' ? this.downloaded.effect : this.downloaded.musik;
      if (!list.some((x) => x.id === mediaItem.id)) list.unshift(mediaItem);
      track.downloaded = true;
      track.mediaItem = mediaItem;
      this.downloadingMap.delete(trackKey);
      this._notifyPanelRefresh();
      return { ok: true, mediaItem, folderPath: folderLabel };
    } catch (err) {
      this.downloadingMap.delete(trackKey);
      this._notifyPanelRefresh();
      this.app?.showToast?.(err?.message || 'Gagal mengunduh audio');
      return { ok: false, error: err?.message || 'Gagal mengunduh audio' };
    }
  }

  async playTrack(track, category) {
    const cat = category === 'effect' ? 'effect' : 'musik';
    const key = this.getTrackKey(track, cat);
    if (this.playingKey === key) {
      this.stopPreview();
      return;
    }

    // Required flow: download to Documents/Lukris/Audio/Effect or Musik first before playing
    const dl = await this.ensureTrackDownloaded(track, cat);
    if (!dl?.ok || !dl?.mediaItem?.url) return;

    this.stopPreview(true);
    try {
      this.app?.pause?.();
    } catch {}

    const el = this.previewAudioEl || new Audio();
    this.previewAudioEl = el;
    el.onended = () => {
      if (this.playingKey === key) {
        this.playingKey = null;
        this._notifyPanelRefresh();
      }
    };
    el.onerror = () => {
      if (this.playingKey === key) {
        this.playingKey = null;
        this.app?.showToast?.('Gagal memutar audio terunduh');
        this._notifyPanelRefresh();
      }
    };
    el.src = dl.mediaItem.url;
    this.playingKey = key;
    this._notifyPanelRefresh();
    try {
      await el.play();
    } catch (err) {
      this.playingKey = null;
      this._notifyPanelRefresh();
      this.app?.showToast?.('Tidak dapat memulai audio preview');
    }
  }

  async addToTimeline(track, category) {
    const cat = category === 'effect' ? 'effect' : 'musik';
    const dl = await this.ensureTrackDownloaded(track, cat);
    if (!dl?.ok || !dl?.mediaItem) return;
    await this.app?.insertExternalAudioMediaItem?.(dl.mediaItem, cat);
  }

  deleteDownloaded(item, category) {
    const cat = category === 'effect' ? 'effect' : 'musik';
    const key = this.getTrackKey(item, cat);
    if (this.playingKey === key) this.stopPreview(true);

    if (typeof window !== 'undefined' && window.AndroidBridge?.deleteDownloadedAudio) {
      try {
        window.AndroidBridge.deleteDownloadedAudio(String(item.id || item.name || ''), cat);
      } catch {}
    } else {
      const list = cat === 'effect' ? this.downloaded.effect : this.downloaded.musik;
      const idx = list.findIndex((x) => x.id === item.id);
      if (idx >= 0) list.splice(idx, 1);
      this._browserBlobCache.delete(key);
    }
    this.refreshDownloadedList();
    this._notifyPanelRefresh();
    this.app?.showToast?.('File audio terunduh dihapus');
  }
}
