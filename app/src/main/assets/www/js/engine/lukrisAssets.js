import snapshot from './motionSnapshot.js';

const endpoint = 'https://lukris-ollama.hf.space/api/v1/presets';
const cacheKey = 'lukris.motion.v1';
const prefix = 'assets_';
const tracks = new Set(['x','y','z','rotation','rotX','rotY','scaleX','scaleY','scaleZ','opacity','blur','skewX','letterSpacing']);
const easings = new Set(['linear','easeIn','easeOut','easeInOut','smooth','spring','anticipate','hold','expoIn','expoOut','easeOutBack','cubicBezier']);
const validCurve = curve => Array.isArray(curve) && curve.length === 4 && curve.every(Number.isFinite);
const bundled = new Map(snapshot.map(p => [p.id, p]));
const catalog = new Map(bundled);
const requests = new Map();
let active = new Set(bundled.keys());
let refreshed = 0;
let syncing;

// Only declarative motion data crosses the WebView boundary. Never execute remote scripts.
export function validMotion(p) {
  const original = bundled.get(p?.id);
  return !!original && p.isActive !== false && p.cat === original.cat && p.target === original.target &&
    Number.isInteger(p.durationFrames) && p.durationFrames > 0 && p.durationFrames <= 600 &&
    p.fps === 120 && typeof p.label === 'string' && p.label.length <= 80 &&
    ['sentence','word','char','wave','line'].includes(p.textAnimUnit) &&
    validCurve(p.bezier) && easings.has(p.easing) &&
    !!p.keyframes && Object.values(p.keyframes).some(t => t?.length) &&
    Object.entries(p.keyframes).every(([prop, points]) =>
      Array.isArray(points) && points.length <= 601 && (!points.length || tracks.has(prop)) &&
      points.every(pt => Number.isInteger(pt?.frame) && pt.frame >= 0 && pt.frame <= p.durationFrames &&
        (!pt.easing || easings.has(pt.easing)) && (!pt.bezier || validCurve(pt.bezier)) &&
        Number.isFinite(pt.value) && Math.abs(pt.value) < 1e6));
}

function install(p) {
  if (!validMotion(p)) throw Error('Data animasi tidak valid');
  const original = bundled.get(p.id);
  const item = { ...original, label: p.label, durationFrames: p.durationFrames,
    keyframes: p.keyframes, easing: p.easing, textAnimUnit: p.textAnimUnit, bezier: p.bezier, etag: p.etag };
  catalog.set(p.id, item);
  return item;
}

try {
  const saved = JSON.parse(globalThis.localStorage?.getItem(cacheKey) || '{}');
  for (const p of saved.items || []) if (validMotion(p)) install(p);
  if (Array.isArray(saved.active)) active = new Set(saved.active);
} catch { /* Storage can be disabled in a WebView. */ }

function persist() {
  try {
    const items = [...catalog.values()].filter(p => p !== bundled.get(p.id));
    localStorage.setItem(cacheKey, JSON.stringify({ active: [...active], items }));
  } catch { /* The bundled catalog remains available even when storage is full. */ }
}

export function assetPreset(id) {
  return id?.startsWith?.(prefix) ? catalog.get(id.slice(prefix.length)) : undefined;
}

export function motionCards(type, cat) {
  if (!['text','shape','image','video','sticker','model3d','vector'].includes(type)) return [];
  return [...catalog.values()].filter(p => active.has(p.id) && p.cat === cat &&
    (p.target === 'all' || p.target === (type === 'text' ? 'text' : 'visual')));
}

async function read(path, request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await request(endpoint + path, { signal: controller.signal, credentials: 'omit', cache: 'no-cache' });
    if (!res.ok) throw Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}

// Refresh existing GIF-backed entries atomically, including the second page.
export function syncMotions(request = globalThis.fetch) {
  if (syncing || Date.now() - refreshed < 300000) return syncing;
  syncing = (async () => {
    const updates = [];
    let total;
    for (let page = 1; page <= 20; page++) {
      const data = await read('?limit=300&page=' + page, request);
      if (data.meta?.page !== page || !Array.isArray(data.items)) throw Error('Halaman tidak valid');
      total ??= data.meta.total;
      if (!Number.isInteger(total) || data.meta.total !== total) return false;
      updates.push(...data.items);
      if (!data.meta.hasNext) {
        // Deleted presets stay resolvable in saved projects but disappear from the picker.
        if (updates.length !== total || new Set(updates.map(p => p.id)).size !== total) return false;
        const known = updates.filter(p => bundled.has(p.id));
        if (!known.every(validMotion)) return false;
        for (const p of known) if (p.etag !== catalog.get(p.id)?.etag) install(p);
        active = new Set(known.map(p => p.id));
        persist();
        refreshed = Date.now();
        return true;
      }
    }
    return false;
  })().catch(() => false).finally(() => { syncing = null; });
  return syncing;
}

export function downloadMotion(id, request = globalThis.fetch) {
  const current = assetPreset(id);
  if (!current) throw Error('ID animasi tidak dikenal');
  if (!requests.has(id)) {
    const task = read('/' + encodeURIComponent(current.id), request).then(({ preset }) => {
      if (preset?.id !== current.id) throw Error('ID animasi tidak cocok');
      const item = install(preset);
      persist();
      return { item, offline: false };
    }).catch(() => ({ item: assetPreset(id), offline: true }))
      .finally(() => requests.delete(id));
    requests.set(id, task);
  }
  return requests.get(id);
}

export function writeMotion(engine, layer, p, start, end, base) {
  const frame = f => start + Math.round(f / p.durationFrames * (end - start));
  const options = { presetTag: p.cat };
  for (const [prop, points] of Object.entries(p.keyframes)) {
    if (!points.length || !tracks.has(prop)) continue;
    const initial = base(prop, engine.getDefaultPropValue(layer, prop) ?? 0);
    const multiply = prop === 'opacity' || prop.startsWith('scale');
    // Assets stores easing on the destination, Lukris stores it on the source.
    const ordered = [...points].sort((a,b) => a.frame - b.frame);
    for (const [i, pt] of ordered.entries()) {
      const dest = ordered[i + 1];
      const easing = dest?.easing || p.easing;
      const value = multiply ? initial * pt.value : initial + pt.value;
      engine.setKeyframe(layer, prop, frame(pt.frame), value, easing === 'smooth' ? 'sineInOut' : easing, dest?.bezier || p.bezier, options);
    }
  }
  if (p.lightSpec && layer.type === 'text') {
    const glow = engine.getDefaultPropValue(layer, 'glowIntensity');
    const pulse = p.lightSpec.mode === 'neonFlicker' ? [0,1,.1,1,.2,.95,0] : [0,.45,1,.45,0];
    pulse.forEach((level,i) => {
      const f = start + Math.round((end-start)*i/(pulse.length-1));
      engine.setKeyframe(layer,'glowIntensity',f,glow+level*24*p.lightSpec.intensity,'easeInOut',p.bezier,options);
      engine.setKeyframe(layer,'glowColor',f,level ? p.lightSpec.color : engine.getDefaultPropValue(layer,'glowColor'),'linear',p.bezier,options);
    });
  }
}

export function motionCard(p, active, escape) {
  const id = prefix + p.id;
  const label = escape(p.label);
  return `<button type="button" class="lk-motion${active === id ? ' active' : ''}" data-anim-preview="${id}"
    aria-label="Unduh dan terapkan ${label}" title="${label}" aria-pressed="${active === id}">
    <img src="./assets/motion/${p.id}.gif" loading="lazy" decoding="async" alt="">
    <span class="lk-play" aria-hidden="true">▶</span>
  </button>`;
}
