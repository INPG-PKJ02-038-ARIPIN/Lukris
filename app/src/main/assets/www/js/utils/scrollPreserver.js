/**
 * Captures and restores horizontal (and vertical) scroll positions across
 * re-rendered tab strips and category rows so clicking far-right tabs never
 * resets scroll position back to the left edge.
 */
const DEFAULT_SCROLL_SELECTORS = [
  '[data-scroll-key]',
  '.mf-cat-scroll',
  '.mf-ease-template-strip',
  '.mf-anim-slot-bar',
  '.mf-hscroll-tabs',
  '.lk-settings-nav',
  '.lk-filter-pills',
  '.overflow-x-auto'
].join(', ');

const _persistedScrollMemory = new Map();

function resolveScrollKey(el, idx) {
  if (!el) return null;
  if (el.dataset?.scrollKey) return `k:${el.dataset.scrollKey}`;
  if (el.id) return `id:${el.id}`;
  return `idx:${idx}:${el.className || ''}`;
}

export function captureHorizontalScrollState(rootEl) {
  if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return new Map();
  const snapshot = new Map();
  const els = rootEl.querySelectorAll(DEFAULT_SCROLL_SELECTORS);
  els.forEach((el, idx) => {
    const key = resolveScrollKey(el, idx);
    if (!key) return;
    const rec = { left: el.scrollLeft || 0, top: el.scrollTop || 0 };
    snapshot.set(key, rec);
    if (el.dataset?.scrollKey || el.id) {
      _persistedScrollMemory.set(key, rec);
    }
  });
  return snapshot;
}

export function restoreHorizontalScrollState(rootEl, snapshot = null) {
  if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
  const els = rootEl.querySelectorAll(DEFAULT_SCROLL_SELECTORS);
  els.forEach((el, idx) => {
    const key = resolveScrollKey(el, idx);
    if (!key) return;
    const saved = snapshot?.get(key) ?? _persistedScrollMemory.get(key);
    if (!saved) return;
    if (saved.left > 0) {
      el.scrollLeft = saved.left;
    }
  });
}

export function withPreservedScroll(rootEl, renderFn) {
  const snap = captureHorizontalScrollState(rootEl);
  const res = renderFn();
  restoreHorizontalScrollState(rootEl, snap);
  return res;
}
