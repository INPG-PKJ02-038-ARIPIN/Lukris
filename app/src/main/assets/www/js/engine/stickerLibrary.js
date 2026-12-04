/**
 * Animated Sticker controller:
 * - Google Noto Animated Emoji API (512.webp / 512.gif, categorized + instant local search)
 * - Openverse Images GIF search (`extension=gif`)
 * - Local native caching into `mediaDir` to avoid CORS / offline / export issues.
 */

let _stkReqSeq = 0;

function nextStickerReqId(prefix = 'stk') {
  _stkReqSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${_stkReqSeq}`;
}

export const NOTO_CATEGORY_LABELS = {
  all: 'Semua',
  smileys: 'Emosi',
  'smileys and emotions': 'Emosi',
  people: 'Orang',
  'animals and nature': 'Hewan & Alam',
  animals_nature: 'Hewan & Alam',
  'food and drink': 'Makanan',
  food_drink: 'Makanan',
  'travel and places': 'Tempat',
  travel_places: 'Tempat',
  activities: 'Aktivitas',
  objects: 'Objek',
  symbols: 'Simbol',
  flags: 'Bendera'
};

export function formatNotoCategoryLabel(catKey) {
  const raw = String(catKey || '').trim();
  if (!raw) return 'Lainnya';
  const low = raw.toLowerCase();
  if (NOTO_CATEGORY_LABELS[low]) return NOTO_CATEGORY_LABELS[low];
  return raw.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function normalizeNotoClientIndex(payload) {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  const cats = Array.isArray(payload?.categories) ? payload.categories : [];
  return {
    items,
    categories: cats
  };
}

export class StickerLibraryController {
  constructor(app) {
    this.app = app;
    this.pendingRequests = new Map();

    // Google Noto Animated Emoji state
    this.noto = {
      loaded: false,
      loading: false,
      error: '',
      query: '',
      category: 'all',
      categories: [],
      items: [],
      visibleLimit: 36 // multiple of 4 (9 rows x 4 columns)
    };

    // Openverse GIF sticker state
    this.gif = {
      query: '',
      page: 1,
      hasMore: false,
      loading: false,
      error: '',
      items: []
    };

    this.downloadingIds = new Set();
  }

  isDownloading(stickerId) {
    return this.downloadingIds.has(String(stickerId || ''));
  }

  _notifyPanelRefresh() {
    try {
      this.app?.panels?.renderStickersPanel?.();
    } catch {}
  }

  handleBridgeResult(reqId, payload) {
    const resolver = this.pendingRequests.get(reqId);
    if (resolver) {
      this.pendingRequests.delete(reqId);
      resolver(payload || { ok: false });
    }
  }

  async ensureNotoLoaded(forceRefresh = false) {
    if (this.noto.loaded && !forceRefresh && this.noto.items.length > 0) {
      return this.noto.items;
    }
    if (this.noto.loading) return this.noto.items;

    this.noto.loading = true;
    this.noto.error = '';
    this._notifyPanelRefresh();

    let res = null;
    if (typeof window !== 'undefined' && window.AndroidBridge?.fetchNotoAnimatedIndexAsync) {
      const reqId = nextStickerReqId('noto');
      res = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (this.pendingRequests.has(reqId)) {
            this.pendingRequests.delete(reqId);
            resolve({ ok: false, error: 'Waktu memuat emoji habis', items: [] });
          }
        }, 16000);
        this.pendingRequests.set(reqId, (payload) => {
          clearTimeout(timer);
          resolve(payload);
        });
        try {
          window.AndroidBridge.fetchNotoAnimatedIndexAsync(reqId, Boolean(forceRefresh));
        } catch (err) {
          clearTimeout(timer);
          this.pendingRequests.delete(reqId);
          resolve({ ok: false, error: err?.message || 'Bridge error', items: [] });
        }
      });
    } else {
      // Browser preview fallback
      try {
        const resp = await fetch('https://googlefonts.github.io/noto-emoji-animation/data/api.json');
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        const icons = Array.isArray(json?.icons) ? json.icons : [];
        const cats = new Set();
        const items = icons
          .map((icon, idx) => {
            const cp = String(icon?.codepoint || '').trim().toLowerCase().replace(/-/g, '_');
            if (!cp) return null;
            const iconCats = Array.isArray(icon.categories) ? icon.categories : [];
            iconCats.forEach((c) => { if (c) cats.add(String(c)); });
            const tags = Array.isArray(icon.tags) ? icon.tags.join(' ') : '';
            const rawName = String(icon.name || (icon.tags?.[0] || 'Emoji')).replace(/_/g, ' ');
            const name = rawName.replace(/\b\w/g, (c) => c.toUpperCase());
            return {
              id: `noto_${cp}`,
              source: 'noto',
              codepoint: cp,
              name,
              emoji: '',
              category: iconCats[0] || 'other',
              categories: iconCats,
              tags,
              popularity: Number(icon.popularity) || (10000 - idx),
              webpUrl: `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/512.webp`,
              gifUrl: `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/512.gif`,
              width: 512,
              height: 512
            };
          })
          .filter(Boolean)
          .sort((a, b) => b.popularity - a.popularity);
        res = { ok: true, items, categories: Array.from(cats) };
      } catch (err) {
        res = { ok: false, error: err?.message || 'Gagal memuat emoji gerak', items: [] };
      }
    }

    this.noto.loading = false;
    if (res?.ok && Array.isArray(res.items) && res.items.length > 0) {
      const normalized = normalizeNotoClientIndex(res);
      this.noto.items = normalized.items;
      this.noto.categories = normalized.categories;
      this.noto.loaded = true;
      this.noto.error = '';
    } else if (!this.noto.loaded) {
      this.noto.error = res?.error || 'Gagal memuat katalog emoji gerak';
    }
    this._notifyPanelRefresh();
    return this.noto.items;
  }

  getFilteredNotoItems() {
    const q = String(this.noto.query || '').trim().toLowerCase();
    const cat = String(this.noto.category || 'all').toLowerCase();
    return this.noto.items.filter((it) => {
      if (cat !== 'all') {
        const cats = Array.isArray(it.categories) ? it.categories.map((c) => String(c).toLowerCase()) : [];
        if (String(it.category || '').toLowerCase() !== cat && !cats.includes(cat)) {
          return false;
        }
      }
      if (!q) return true;
      const hay = `${it.name || ''} ${it.tags || ''} ${it.emoji || ''} ${it.category || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  async searchOpenverseGifs(query, { page = 1, append = false } = {}) {
    const cleanQ = String(query ?? this.gif.query ?? '').trim();
    this.gif.query = cleanQ;
    this.gif.loading = true;
    this.gif.error = '';
    if (!append) this.gif.page = 1;
    this._notifyPanelRefresh();

    let res = null;
    if (typeof window !== 'undefined' && window.AndroidBridge?.searchOpenverseGifStickersAsync) {
      const reqId = nextStickerReqId('ovgif');
      res = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (this.pendingRequests.has(reqId)) {
            this.pendingRequests.delete(reqId);
            resolve({ ok: false, error: 'Waktu pencarian stiker GIF habis', results: [] });
          }
        }, 16000);
        this.pendingRequests.set(reqId, (payload) => {
          clearTimeout(timer);
          resolve(payload);
        });
        try {
          window.AndroidBridge.searchOpenverseGifStickersAsync(reqId, cleanQ, page);
        } catch (err) {
          clearTimeout(timer);
          this.pendingRequests.delete(reqId);
          resolve({ ok: false, error: err?.message || 'Bridge search error', results: [] });
        }
      });
    } else {
      try {
        const qs = new URLSearchParams({
          q: cleanQ || 'sticker',
          extension: 'gif',
          page: String(page),
          page_size: '20'
        });
        const resp = await fetch(`https://api.openverse.org/v1/images/?${qs.toString()}`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const rawResults = Array.isArray(data.results) ? data.results : [];
        const items = rawResults
          .filter((r) => Boolean(r?.id && r?.url))
          .map((r) => ({
            id: `ov_${String(r.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}`,
            rawId: String(r.id),
            source: 'openverse',
            name: String(r.title || 'Stiker GIF').trim(),
            creator: String(r.creator || 'Creator').trim(),
            license: String(r.license || 'CC0').toUpperCase(),
            url: String(r.url),
            gifUrl: String(r.url),
            thumbnail: String(r.thumbnail || `https://api.openverse.org/v1/images/${encodeURIComponent(String(r.id))}/thumb/`),
            width: Number(r.width) || 512,
            height: Number(r.height) || 512
          }));
        res = {
          ok: true,
          page,
          hasMore: page < (Number(data.page_count) || 1) && items.length > 0,
          results: items
        };
      } catch (err) {
        res = { ok: false, error: err?.message || 'Gagal memuat stiker GIF', results: [] };
      }
    }

    this.gif.loading = false;
    if (res?.ok) {
      const incoming = Array.isArray(res.results) ? res.results : [];
      this.gif.page = Number(res.page) || page;
      this.gif.hasMore = Boolean(res.hasMore);
      if (append) {
        const seen = new Set(this.gif.items.map((x) => x.id));
        this.gif.items = [...this.gif.items, ...incoming.filter((x) => !seen.has(x.id))];
      } else {
        this.gif.items = incoming;
      }
    } else if (!append) {
      this.gif.error = res?.error || 'Gagal memuat stiker GIF';
    }
    this._notifyPanelRefresh();
    return this.gif.items;
  }

  async downloadSticker(item) {
    if (!item || !item.id) return { ok: false, error: 'Stiker tidak valid' };
    const idStr = String(item.id);
    if (this.downloadingIds.has(idStr)) {
      return { ok: false, error: 'Sedang mengunduh stiker...' };
    }

    this.downloadingIds.add(idStr);
    this._notifyPanelRefresh();

    try {
      if (typeof window !== 'undefined' && window.AndroidBridge?.downloadStickerAssetAsync) {
        const reqId = nextStickerReqId('stkdl');
        const payload = await new Promise((resolve) => {
          const timer = setTimeout(() => {
            if (this.pendingRequests.has(reqId)) {
              this.pendingRequests.delete(reqId);
              resolve({ ok: false, error: 'Waktu unduh stiker habis' });
            }
          }, 30000);
          this.pendingRequests.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res);
          });
          try {
            window.AndroidBridge.downloadStickerAssetAsync(reqId, JSON.stringify(item));
          } catch (err) {
            clearTimeout(timer);
            this.pendingRequests.delete(reqId);
            resolve({ ok: false, error: err?.message || 'Bridge download error' });
          }
        });
        return payload;
      }

      // Browser fallback: download as blob URL when possible so canvas decode works without taint
      const candidates = [item.webpUrl, item.url, item.gifUrl, item.thumbnail].filter(Boolean);
      for (const u of candidates) {
        try {
          const resp = await fetch(u);
          if (!resp.ok) continue;
          const blob = await resp.blob();
          const blobUrl = URL.createObjectURL(blob);
          const mimeType = blob.type || (String(u).toLowerCase().includes('.gif') ? 'image/gif' : 'image/webp');
          const isAnimMime = mimeType === 'image/gif' || mimeType === 'image/webp';
          return {
            ok: true,
            mediaItem: {
              id: `stk_${idStr}`,
              name: item.name || 'Sticker Gerak',
              type: 'image',
              mimeType,
              url: blobUrl,
              thumbUrl: blobUrl,
              width: Number(item.width) || 512,
              height: Number(item.height) || 512,
              durationMs: 3000,
              sizeBytes: blob.size || 0,
              isGif: isAnimMime,
              isAnimatedSticker: isAnimMime,
              stickerSource: item.source || 'noto',
              origin: `sticker_${item.source || 'noto'}`
            }
          };
        } catch {}
      }
      return { ok: false, error: 'Gagal mengunduh file stiker' };
    } finally {
      this.downloadingIds.delete(idStr);
      this._notifyPanelRefresh();
    }
  }
}
