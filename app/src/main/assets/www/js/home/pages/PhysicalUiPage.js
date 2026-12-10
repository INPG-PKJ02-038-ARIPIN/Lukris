export async function renderPhysicalUiPage(container, { isStale } = {}) {
  if (!container) return () => {};

  container.innerHTML = `
    <section class="lk-physical-ui-shell" aria-label="UI New Physical WebGPU Interface">
      <div class="lk-physical-ui-topbar">
        <div class="d-flex align-items-center gap-2 min-w-0">
          <button
            type="button"
            id="btnPhysicalUiBackHome"
            class="btn lk-btn-secondary btn-sm lk-physical-ui-back-btn"
            data-nav="home"
            aria-label="Kembali ke Home"
          >
            <i class="bi bi-arrow-left me-1" aria-hidden="true"></i>Kembali
          </button>
          <div class="min-w-0">
            <h2 class="lk-physical-ui-title mb-0 text-truncate">UI New — Physical UI</h2>
            <p class="lk-physical-ui-subtitle mb-0 text-truncate">Tactile WebGPU Surface &amp; Dynamic Lighting</p>
          </div>
        </div>
        <span id="lkPhysicalUiStatusBadge" class="lk-physical-ui-status is-init" aria-live="polite">
          <span class="lk-physical-ui-dot" aria-hidden="true"></span>
          <span>WebGPU Initializing...</span>
        </span>
      </div>
      <div id="lkPhysicalUiStage" class="lk-physical-ui-stage"></div>
    </section>
  `;

  const stageEl = container.querySelector('#lkPhysicalUiStage');
  const badgeEl = container.querySelector('#lkPhysicalUiStatusBadge');
  if (!stageEl) return () => {};

  const updateBadge = (status) => {
    if (!badgeEl || !badgeEl.isConnected) return;
    badgeEl.classList.remove('is-init', 'is-ready', 'is-unsupported');
    if (status?.state === 'ready') {
      badgeEl.classList.add('is-ready');
      badgeEl.innerHTML = '<span class="lk-physical-ui-dot" aria-hidden="true"></span><span>WebGPU Active</span>';
    } else if (status?.state === 'unsupported') {
      badgeEl.classList.add('is-unsupported');
      badgeEl.innerHTML = '<span class="lk-physical-ui-dot" aria-hidden="true"></span><span>Fallback Mode</span>';
    } else {
      badgeEl.classList.add('is-init');
      badgeEl.innerHTML = '<span class="lk-physical-ui-dot" aria-hidden="true"></span><span>WebGPU Initializing...</span>';
    }
  };

  let handle = null;
  let tornDown = false;
  let layoutRafId = 0;

  try {
    const mod = await import('../../../vendor/physical-ui/physical-ui.bundle.js');
    if (tornDown || isStale?.() || !stageEl.isConnected) {
      return () => {};
    }
    if (stageEl.clientWidth === 0 || stageEl.clientHeight === 0) {
      await new Promise((resolve) => {
        layoutRafId = requestAnimationFrame(() => {
          layoutRafId = 0;
          resolve();
        });
      });
    }
    if (tornDown || isStale?.() || !stageEl.isConnected) {
      return () => {};
    }
    handle = mod.mountPhysicalUi(stageEl, {
      onStatusChange: updateBadge,
    });
  } catch (err) {
    updateBadge({ state: 'unsupported', message: err?.message });
    if (stageEl.isConnected) {
      stageEl.innerHTML = `
        <div class="p-4 text-center">
          <div class="alert alert-warning d-inline-block text-start small mb-0" role="alert">
            <strong>Gagal memuat Physical UI.</strong><br/>
            <span>${String(err?.message || 'Unknown error')}</span>
          </div>
        </div>
      `;
    }
  }

  return () => {
    if (tornDown) return;
    tornDown = true;
    if (layoutRafId) {
      try { cancelAnimationFrame(layoutRafId); } catch {}
      layoutRafId = 0;
    }
    try {
      handle?.unmount?.();
    } catch (err) {
      console.warn('Physical UI unmount warning:', err);
    } finally {
      handle = null;
      if (stageEl.isConnected) {
        stageEl.innerHTML = '';
      }
    }
  };
}
