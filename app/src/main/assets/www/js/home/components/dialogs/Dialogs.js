import { escapeHtml, formatBytesShort } from '../../coreEngine.js';
import { ProjectStorage } from '../../../storage/projectStorage.js';
import { captureHorizontalScrollState, restoreHorizontalScrollState } from '../../../utils/scrollPreserver.js';
import { hasCustomCoverUrl } from '../../projectManager.js';
import { renderDefaultLukrisThumbHtml } from '../projects/ProjectCard.js';
import { THEME_PALETTES, normalizeThemePalette } from '../../../utils/themePalettes.js';

function showModal(id) {
  const el = document.getElementById(id);
  if (el && window.bootstrap?.Modal) {
    window.bootstrap.Modal.getOrCreateInstance(el).show();
  }
}

function hideModal(id) {
  const el = document.getElementById(id);
  if (el && window.bootstrap?.Modal) {
    window.bootstrap.Modal.getInstance(el)?.hide();
  }
}

export class HomeDialogs {
  constructor(app) {
    this.app = app;
    this._pendingDeleteAction = null;
    this._pendingRenameId = null;
    this._activeSettingsTab = 'general';
    this._coverTargetProjectId = null;
    this._coverBlobUrl = null;
  }

  openNewProject(presetType = 'video') {
    const defRes = this.app.core.settings.general.defaultResolution || '1920x1080';
    const defFps = String(this.app.core.settings.general.defaultFps || 60);
    const titleEl = document.getElementById('inpLkNewName');
    const typeEl = document.getElementById('selLkNewType');
    const resEl = document.getElementById('selLkNewRes');
    const fpsEl = document.getElementById('selLkNewFps');
    const folderEl = document.getElementById('inpLkNewFolder');

    if (titleEl) {
      titleEl.value = presetType === 'image'
        ? 'Untitled Image Design'
        : presetType === 'canvas'
          ? 'Untitled Motion Canvas'
          : 'Untitled Video Project';
    }
    if (typeEl) typeEl.value = presetType;
    if (resEl) {
      const target = presetType === 'image' ? '1080x1350' : defRes;
      if ([...resEl.options].some((o) => o.value === target)) resEl.value = target;
    }
    if (fpsEl) fpsEl.value = defFps;
    if (folderEl) folderEl.value = 'My Projects';

    showModal('modalLkNewProject');
    setTimeout(() => titleEl?.select(), 120);
  }

  openRename(project) {
    if (!project) return;
    this._pendingRenameId = project.id;
    const inp = document.getElementById('inpLkRenameName');
    if (inp) inp.value = project.name || '';
    showModal('modalLkRename');
    setTimeout(() => inp?.select(), 120);
  }

  openConfirmDelete({ title, message, confirmLabel = 'Delete', onConfirm }) {
    this._pendingDeleteAction = onConfirm;
    const tEl = document.getElementById('lblLkConfirmTitle');
    const mEl = document.getElementById('lblLkConfirmMsg');
    const bEl = document.getElementById('btnLkConfirmDelete');
    if (tEl) tEl.textContent = title || 'Confirm Delete';
    if (mEl) mEl.textContent = message || 'Are you sure you want to continue?';
    if (bEl) bEl.textContent = confirmLabel;
    showModal('modalLkConfirmDelete');
  }

  openFolderInfo(info, project) {
    if (!info || !project) return;
    const body = document.getElementById('lkFolderModalBody');
    if (!body) return;
    body.innerHTML = `
      <div class="lk-detail-list">
        <div class="lk-detail-row">
          <div class="lk-muted-2xs text-uppercase mb-1">Project</div>
          <div class="fw-semibold">${escapeHtml(project.name)}</div>
        </div>
        <div class="lk-detail-row">
          <div class="lk-muted-2xs text-uppercase mb-1">Workspace Folder</div>
          <div class="small fw-semibold text-info"><i class="bi bi-folder2-open me-2"></i>${escapeHtml(info.folderName)}</div>
          <div class="lk-muted-xs font-monospace mt-1 text-break">${escapeHtml(info.virtualPath)}</div>
        </div>
        <div class="lk-detail-row">
          <div class="lk-muted-2xs text-uppercase mb-1">Persistence Engine</div>
          <div class="lk-muted-xs">${escapeHtml(info.storageBackend)}</div>
        </div>
      </div>
    `;
    const btnCopy = document.getElementById('btnLkCopyFolderPath');
    if (btnCopy) {
      btnCopy.onclick = async () => {
        try {
          await navigator.clipboard?.writeText(info.virtualPath);
          this.app.core.showToast('Path copied to clipboard', 'success');
        } catch {
          this.app.core.showToast(info.virtualPath, 'info');
        }
      };
    }
    const btnOpen = document.getElementById('btnLkOpenFromFolder');
    if (btnOpen) {
      btnOpen.onclick = () => {
        hideModal('modalLkFolder');
        this.app.openProjectInEditor(project.id);
      };
    }
    showModal('modalLkFolder');
  }

  openSettings(initialTab = 'general') {
    this._activeSettingsTab = initialTab;
    this._renderSettingsBody();
    showModal('modalLkSettings');
  }

  _renderSettingsBody() {
    const body = document.getElementById('lkSettingsModalBody');
    if (!body) return;
    const scrollSnap = captureHorizontalScrollState(body);
    const s = this.app.core.settings;
    const p = this.app.core.profile;
    const downloads = this.app.core.downloads;
    const tabs = [
      { id: 'general', label: 'General', icon: 'bi-sliders' },
      { id: 'appearance', label: 'Appearance', icon: 'bi-palette' },
      { id: 'performance', label: 'Performance', icon: 'bi-speedometer2' },
      { id: 'storage', label: 'Storage', icon: 'bi-hdd' },
      { id: 'cache', label: 'Cache Management', icon: 'bi-arrow-repeat' },
      { id: 'downloads', label: 'Download Manager', icon: 'bi-cloud-download' },
      { id: 'account', label: 'Account', icon: 'bi-person-badge' }
    ];

    let nativeStats = null;
    try {
      if (window.AndroidBridge?.getStorageStatsJson) {
        nativeStats = JSON.parse(window.AndroidBridge.getStorageStatsJson() || '{}');
      }
    } catch {}

    const activeTab = this._activeSettingsTab;
    let paneHtml = '';

    if (activeTab === 'general') {
      paneHtml = `
        <h6 class="fw-semibold mb-3">General Preferences</h6>
        <div class="row g-3">
          <div class="col-12 col-sm-6">
            <label class="form-label lk-muted-xs">Default Resolution</label>
            <select class="form-select form-select-sm lk-input" data-setting="general.defaultResolution">
              ${['1920x1080', '1080x1920', '1280x720', '1080x1080', '1080x1350'].map((r) =>
                `<option value="${r}" ${s.general.defaultResolution === r ? 'selected' : ''}>${r}</option>`
              ).join('')}
            </select>
          </div>
          <div class="col-12 col-sm-6">
            <label class="form-label lk-muted-xs">Default Frame Rate</label>
            <select class="form-select form-select-sm lk-input" data-setting="general.defaultFps" data-type="number">
              ${[24, 30, 60, 120].map((f) =>
                `<option value="${f}" ${Number(s.general.defaultFps) === f ? 'selected' : ''}>${f} FPS</option>`
              ).join('')}
            </select>
          </div>
          <div class="col-12 col-sm-6">
            <label class="form-label lk-muted-xs">Autosave Interval (Seconds)</label>
            <select class="form-select form-select-sm lk-input" data-setting="general.autosaveSec" data-type="number">
              ${[5, 10, 30, 60].map((sec) =>
                `<option value="${sec}" ${Number(s.general.autosaveSec) === sec ? 'selected' : ''}>Every ${sec}s</option>`
              ).join('')}
            </select>
          </div>
          <div class="col-12 col-sm-6">
            <label class="form-label lk-muted-xs">Interface Language</label>
            <select class="form-select form-select-sm lk-input" data-setting="general.language">
              <option value="en" ${s.general.language === 'en' ? 'selected' : ''}>English (Studio)</option>
              <option value="id" ${s.general.language === 'id' ? 'selected' : ''}>Bahasa Indonesia</option>
            </select>
          </div>
        </div>
        <div class="lk-setting-row mt-3">
          <div>
            <div class="small fw-semibold">Temporary Project Cache</div>
            <div class="lk-muted-xs">Safely remove temp previews &amp; expired exports while keeping saved project media</div>
          </div>
          <button type="button" id="btnGeneralClearCache" class="btn btn-sm lk-btn-secondary">
            <i class="bi bi-stars me-1 text-info"></i>Clear Cache
          </button>
        </div>
      `;
    } else if (activeTab === 'appearance') {
      paneHtml = `
        <h6 class="fw-semibold mb-3">Appearance</h6>
        <div class="lk-setting-row">
          <div>
            <div class="small fw-semibold">Theme Mode</div>
            <div class="lk-muted-xs">Switch between Obsidian Dark and Studio Light</div>
          </div>
          <div class="btn-group btn-group-sm">
            <button type="button" class="btn ${s.appearance.theme === 'dark' ? 'lk-btn-primary' : 'lk-btn-secondary'}" data-set-theme="dark">Dark</button>
            <button type="button" class="btn ${s.appearance.theme === 'light' ? 'lk-btn-primary' : 'lk-btn-secondary'}" data-set-theme="light">Light</button>
          </div>
        </div>
        <div class="py-2 border-bottom lk-border-hairline">
          <div class="d-flex align-items-center justify-content-between mb-2">
            <div>
              <div class="small fw-semibold">Warna Tema Studio</div>
              <div class="lk-muted-xs">Pilih nuansa warna &amp; aksen utama aplikasi</div>
            </div>
          </div>
          <div class="lk-theme-palette-grid" role="radiogroup" aria-label="Warna Tema Studio">
            ${THEME_PALETTES.map((p) => {
              const activePalette = normalizeThemePalette(s.appearance.accentColor);
              const isActive = activePalette === p.id;
              return `
                <button type="button" class="lk-theme-swatch-card ${isActive ? 'active' : ''}" data-set-accent="${p.id}" aria-label="Tema ${escapeHtml(p.label)}">
                  <span class="lk-theme-swatch-chip" style="background:${p.dark.surface};"><span class="lk-theme-swatch-dot" style="background:${p.dark.accent};color:${p.dark.accent};"></span></span>
                  <span class="min-w-0 flex-grow-1">
                    <span class="lk-theme-swatch-name text-truncate">${escapeHtml(p.label)}</span>
                    <span class="lk-theme-swatch-sub text-truncate">${escapeHtml(p.sublabel)}</span>
                  </span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
        <div class="lk-setting-row">
          <div>
            <div class="small fw-semibold">Compact Sidebar</div>
            <div class="lk-muted-xs">Use icon-only rail on desktop viewports</div>
          </div>
          <div class="form-check form-switch m-0">
            <input class="form-check-input" type="checkbox" data-setting="appearance.compactSidebar" ${s.appearance.compactSidebar ? 'checked' : ''} />
          </div>
        </div>
      `;
    } else if (activeTab === 'performance') {
      const curEngine = s.performance.playerEngine === 'webview' ? 'webview' : 'native_gpu';
      let nativeCapText = 'WebGL High-Performance · Webview Rendering Recommended';
      let recEngine = 'webview';
      try {
        if (window.AndroidBridge?.getNativePlayerCapabilities) {
          const cap = JSON.parse(window.AndroidBridge.getNativePlayerCapabilities() || '{}');
          if (cap.hardwareCodecAvailable) {
            const gpuLabel = cap.gpuRenderer ? `${cap.gpuRenderer} · ` : '';
            nativeCapText = `GPU Hardware Ready (${gpuLabel}${cap.hwVideoDecoders || 1} codec · ${cap.glesVersion || 'OpenGL ES'})`;
            recEngine = 'native_gpu';
          } else {
            nativeCapText = 'Limited Hardware Codec · Webview Rendering Recommended';
          }
        }
      } catch {}
      const recBadgeText = recEngine === 'native_gpu' ? 'Native GPU Recommended' : 'Webview Recommended';
      paneHtml = `
        <h6 class="fw-semibold mb-3">Performance Mode &amp; Engine</h6>
        <div class="lk-info-box mb-3">
          <div class="d-flex align-items-center justify-content-between gap-2 flex-wrap">
            <div class="small fw-semibold text-info"><i class="bi bi-speedometer2 me-2"></i>Device Capability Status</div>
            <span class="badge rounded-pill lk-perf-rec-badge ${recEngine === 'native_gpu' ? 'is-native-rec' : ''}">${escapeHtml(recBadgeText)}</span>
          </div>
          <div class="lk-muted-xs mt-1">${escapeHtml(nativeCapText)} · Video engine stays idle on Home screen.</div>
        </div>
        <div class="lk-setting-row flex-column align-items-stretch">
          <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
            <div>
              <div class="small fw-semibold">Performance Mode</div>
              <div class="lk-muted-xs">Toggle between Native GPU and Webview Rendering to optimize playback smoothness</div>
            </div>
          </div>
          <div class="lk-perf-mode-grid" role="radiogroup" aria-label="Performance Mode">
            <button type="button" class="lk-perf-option ${curEngine === 'native_gpu' ? 'active' : ''}" data-perf-toggle="native_gpu" role="radio" aria-checked="${curEngine === 'native_gpu' ? 'true' : 'false'}">
              <span class="lk-perf-opt-title"><i class="bi bi-gpu-card me-1"></i>Native GPU</span>
              <span class="lk-perf-opt-sub">MediaCodec + GLES Surface</span>
            </button>
            <button type="button" class="lk-perf-option ${curEngine === 'webview' ? 'active' : ''}" data-perf-toggle="webview" role="radio" aria-checked="${curEngine === 'webview' ? 'true' : 'false'}">
              <span class="lk-perf-opt-title"><i class="bi bi-globe2 me-1"></i>Webview Rendering</span>
              <span class="lk-perf-opt-sub">HTML5 Video + WebGL</span>
            </button>
          </div>
          <select id="selHomePlayerEngine" class="d-none" data-setting="performance.playerEngine" aria-hidden="true">
            <option value="native_gpu" ${curEngine === 'native_gpu' ? 'selected' : ''}>Native GPU</option>
            <option value="webview" ${curEngine === 'webview' ? 'selected' : ''}>Webview Rendering</option>
          </select>
        </div>
        <div class="lk-setting-row">
          <div>
            <div class="small fw-semibold">Hardware GPU Acceleration</div>
            <div class="lk-muted-xs">Prioritize GPU Surface &amp; GL shaders instead of CPU decoding</div>
          </div>
          <div class="form-check form-switch m-0">
            <input class="form-check-input" type="checkbox" data-setting="performance.hardwareAccel" ${s.performance.hardwareAccel ? 'checked' : ''} />
          </div>
        </div>
        <div class="lk-setting-row">
          <div>
            <div class="small fw-semibold">Lazy Thumbnail Loading</div>
            <div class="lk-muted-xs">Decode project covers only as they enter the viewport</div>
          </div>
          <div class="form-check form-switch m-0">
            <input class="form-check-input" type="checkbox" data-setting="performance.lazyThumbnails" ${s.performance.lazyThumbnails ? 'checked' : ''} />
          </div>
        </div>
        <div class="lk-setting-row">
          <div>
            <div class="small fw-semibold"><i class="bi bi-cpu-fill me-1 text-info"></i>Kualitas Pemutaran Preview</div>
            <div class="lk-muted-xs">Asli (tajam penuh), Bagus (hemat CPU/RAM ~45%), Rendah (paling ringan di HP kentang)</div>
          </div>
          <select class="form-select form-select-sm lk-input w-auto" data-setting="performance.previewQuality">
            <option value="original" ${s.performance.previewQuality === 'original' ? 'selected' : ''}>Asli (Full Native)</option>
            <option value="good" ${(!s.performance.previewQuality || s.performance.previewQuality === 'good') ? 'selected' : ''}>Bagus (Seimbang · Default)</option>
            <option value="low" ${s.performance.previewQuality === 'low' ? 'selected' : ''}>Rendah (Hemat CPU/GPU/RAM)</option>
          </select>
        </div>
        <div class="lk-setting-row">
          <div>
            <div class="small fw-semibold">Proxy Video HD (Preview)</div>
            <div class="lk-muted-xs">Generate file proxy ringan di latar belakang; Auto aktif saat timeline &ge;3 item bersamaan (export tetap asli)</div>
          </div>
          <select class="form-select form-select-sm lk-input w-auto" data-setting="performance.proxyMode">
            <option value="auto" ${s.performance.proxyMode === 'auto' ? 'selected' : ''}>Auto (&ge;3 Item)</option>
            <option value="half" ${s.performance.proxyMode === 'half' ? 'selected' : ''}>Selalu Proxy (Ringan)</option>
            <option value="full" ${s.performance.proxyMode === 'full' ? 'selected' : ''}>Full Native (Asli)</option>
          </select>
        </div>
      `;
    } else if (activeTab === 'storage') {
      const counts = this.app.projectManager.getCounts();
      const totalNative = nativeStats?.totalBytes ? formatBytesShort(nativeStats.totalBytes) : 'IndexedDB Local';
      paneHtml = `
        <h6 class="fw-semibold mb-3">Storage Overview</h6>
        <div class="row g-2 mb-3">
          <div class="col-6">
            <div class="lk-info-box">
              <div class="lk-muted-2xs">ACTIVE PROJECTS</div>
              <div class="fs-5 fw-bold">${counts.all}</div>
            </div>
          </div>
          <div class="col-6">
            <div class="lk-info-box">
              <div class="lk-muted-2xs">MEDIA &amp; EXPORTS</div>
              <div class="fs-5 fw-bold">${escapeHtml(totalNative)}</div>
            </div>
          </div>
        </div>
        <div class="mb-3">
          <label class="form-label lk-muted-xs">Workspace Directory</label>
          <input type="text" class="form-control form-control-sm lk-input" data-setting="storage.workspacePath" value="${escapeHtml(s.storage.workspacePath)}" />
        </div>
        <div class="lk-setting-row mb-3">
          <div class="min-w-0 flex-grow-1">
            <div class="small fw-semibold">Folder Backup &amp; Pulihkan Project (Penyimpanan HP)</div>
            <div class="lk-muted-xs">
              ${this.app?.state?.externalFolder?.connected
                ? `Terhubung: ${escapeHtml(this.app.state.externalFolder.folderLabel || 'Folder HP')}`
                : `Auto-mirror default: ${escapeHtml(this.app?.state?.externalFolder?.defaultMirrorPath || 'Download/LUKRIS Studio')} · Hubungkan folder agar project lama muncul otomatis setelah instal ulang.`}
            </div>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <button type="button" id="btnSettingsSyncFolder" class="btn btn-sm lk-btn-secondary">
              <i class="bi bi-arrow-repeat me-1"></i>Sinkronkan
            </button>
            <button type="button" id="btnSettingsConnectFolder" class="btn btn-sm lk-btn-primary">
              <i class="bi bi-folder2-open me-1"></i>${this.app?.state?.externalFolder?.connected ? 'Ganti' : 'Pilih Folder'}
            </button>
          </div>
        </div>
        <button type="button" id="btnSettingsCleanupMedia" class="btn btn-sm lk-btn-secondary">
          <i class="bi bi-stars me-1 text-warning"></i>Cleanup Unused Native Files
        </button>
      `;
    } else if (activeTab === 'cache') {
      const metaBytes = (() => {
        try { return new Blob([localStorage.getItem('lukris_projects_meta_v1') || '']).size; } catch { return 0; }
      })();
      const nativeCacheBytes = Number(nativeStats?.cacheBytes ?? nativeStats?.exportBytes ?? 0);
      const totalTempBytes = metaBytes + nativeCacheBytes;
      paneHtml = `
        <h6 class="fw-semibold mb-3">Cache Management</h6>
        <div class="lk-setting-row">
          <div>
            <div class="small fw-semibold">Temporary Project Assets &amp; Cache</div>
            <div class="lk-muted-xs">Temp renders, preview buffers &amp; asset indices (${formatBytesShort(totalTempBytes)}) · Saved project media stays safe</div>
          </div>
          <button type="button" id="btnClearAssetCache" class="btn btn-sm lk-btn-secondary">
            <i class="bi bi-stars me-1 text-info"></i>Clear Cache
          </button>
        </div>
        <div class="lk-setting-row">
          <div>
            <div class="small fw-semibold">Render &amp; Thumbnail Buffers</div>
            <div class="lk-muted-xs">Max allocation limit: ${s.performance.maxCacheMb} MB</div>
          </div>
          <select class="form-select form-select-sm lk-input w-auto" data-setting="performance.maxCacheMb" data-type="number">
            ${[256, 512, 1024, 2048].map((mb) =>
              `<option value="${mb}" ${Number(s.performance.maxCacheMb) === mb ? 'selected' : ''}>${mb} MB</option>`
            ).join('')}
          </select>
        </div>
      `;
    } else if (activeTab === 'downloads') {
      paneHtml = `
        <h6 class="fw-semibold mb-3">Download Manager</h6>
        <div class="d-flex flex-column gap-2">
          ${Array.isArray(downloads) && downloads.length > 0 ? downloads.map((d) => `
            <div class="lk-info-box d-flex align-items-center justify-content-between gap-2">
              <div class="min-w-0">
                <div class="small fw-semibold text-truncate">${escapeHtml(d.name)}</div>
                <div class="lk-muted-xs">${escapeHtml(d.size)} · ${d.status === 'installed' ? 'Ready offline' : 'Available'}</div>
              </div>
              <button type="button" class="btn btn-sm ${d.status === 'installed' ? 'lk-btn-secondary' : 'lk-btn-primary'}" data-dl-toggle="${escapeHtml(d.id)}">
                ${d.status === 'installed' ? 'Installed' : 'Download'}
              </button>
            </div>
          `).join('') : `
            <div class="lk-info-box text-center py-4">
              <div class="small fw-semibold mb-1">No downloads yet</div>
              <div class="lk-muted-xs">Imported fonts and offline asset downloads will appear here.</div>
            </div>
          `}
        </div>
      `;
    } else if (activeTab === 'account') {
      paneHtml = `
        <h6 class="fw-semibold mb-3">Account &amp; Workspace Profile</h6>
        <div class="d-flex align-items-center gap-3 mb-3">
          <span class="lk-avatar-lg" style="--lk-avatar-bg:${escapeHtml(p.avatarColor)};">${escapeHtml(p.initials)}</span>
          <div>
            <div class="fw-semibold">${escapeHtml(p.name)}</div>
            <div class="lk-muted-xs">${escapeHtml(p.email)} · <span class="text-info">${escapeHtml(p.plan)}</span></div>
          </div>
        </div>
        <div class="row g-2">
          <div class="col-12 col-sm-6">
            <label class="form-label lk-muted-xs">Display Name</label>
            <input type="text" id="inpSettingsProfileName" class="form-control form-control-sm lk-input" value="${escapeHtml(p.name)}" />
          </div>
          <div class="col-12 col-sm-6">
            <label class="form-label lk-muted-xs">Role / Studio Title</label>
            <input type="text" id="inpSettingsProfileRole" class="form-control form-control-sm lk-input" value="${escapeHtml(p.role)}" />
          </div>
        </div>
        <button type="button" id="btnSaveAccountProfile" class="btn btn-sm lk-btn-primary mt-3">Save Profile</button>
      `;
    }

    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-md-4">
          <div class="lk-settings-nav d-flex flex-md-column gap-1 overflow-x-auto pb-1" data-scroll-key="home_settings_nav">
            ${tabs.map((t) => `
              <button type="button" class="lk-settings-tab flex-shrink-0 ${activeTab === t.id ? 'active' : ''}" data-settings-tab="${t.id}">
                <i class="bi ${t.icon} me-2"></i><span>${t.label}</span>
              </button>
            `).join('')}
          </div>
        </div>
        <div class="col-12 col-md-8">
          <div class="lk-settings-pane">${paneHtml}</div>
        </div>
      </div>
    `;
    restoreHorizontalScrollState(body, scrollSnap);

    body.querySelectorAll('[data-settings-tab]').forEach((btn) => {
      btn.onclick = () => {
        this._activeSettingsTab = btn.dataset.settingsTab;
        this._renderSettingsBody();
      };
    });

    body.querySelectorAll('[data-setting]').forEach((el) => {
      el.onchange = () => {
        const path = el.dataset.setting.split('.');
        let val = el.type === 'checkbox' ? el.checked : el.value;
        if (el.dataset.type === 'number') val = Number(val);
        const patch = { [path[0]]: { [path[1]]: val } };
        this.app.core.updateSettings(patch);
        if (path[1] === 'compactSidebar') {
          this.app.refreshChrome();
        }
        this.app.core.showToast('Settings saved', 'success');
      };
    });

    body.querySelectorAll('[data-perf-toggle]').forEach((btn) => {
      btn.onclick = () => {
        const chosen = btn.dataset.perfToggle === 'webview' ? 'webview' : 'native_gpu';
        const selEl = body.querySelector('#selHomePlayerEngine');
        if (selEl) selEl.value = chosen;
        this.app.core.updateSettings({ performance: { playerEngine: chosen } });
        this._renderSettingsBody();
        this.app.core.showToast(
          `Performance Mode: ${chosen === 'native_gpu' ? 'Native GPU' : 'Webview Rendering'}`,
          'success'
        );
      };
    });

    body.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.onclick = () => {
        this.app.core.updateSettings({ appearance: { theme: btn.dataset.setTheme } });
        this._renderSettingsBody();
      };
    });

    body.querySelectorAll('[data-set-accent]').forEach((btn) => {
      btn.onclick = () => {
        this.app.core.updateSettings({ appearance: { accentColor: btn.dataset.setAccent } });
        this._renderSettingsBody();
      };
    });

    body.querySelectorAll('[data-dl-toggle]').forEach((btn) => {
      btn.onclick = () => {
        this.app.core.toggleDownloadInstall(btn.dataset.dlToggle);
        this._renderSettingsBody();
        this.app.core.showToast('Download queue updated', 'info');
      };
    });

    body.querySelector('#btnSaveAccountProfile')?.addEventListener('click', () => {
      const name = body.querySelector('#inpSettingsProfileName')?.value?.trim();
      const role = body.querySelector('#inpSettingsProfileRole')?.value?.trim();
      if (name) {
        this.app.core.updateProfile({ name, role: role || p.role });
        this.app.refreshChrome();
        this._renderSettingsBody();
        this.app.core.showToast('Profile updated', 'success');
      }
    });

    const handleSafeClearCache = async (btn) => {
      if (btn) btn.disabled = true;
      try {
        this.app.assetManager?._catalogCache?.clear?.();
        const res = await ProjectStorage.clearSafeTempCache();
        const freedLabel = res.freedBytes > 0 ? ` (${formatBytesShort(res.freedBytes)} freed)` : '';
        const countLabel = res.deletedCount > 0 ? ` · ${res.deletedCount} temp files removed` : '';
        this.app.core.showToast(`Cache cleared safely${countLabel}${freedLabel}`, 'success');
        this._renderSettingsBody();
      } catch {
        this.app.core.showToast('In-memory cache cleared', 'success');
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    body.querySelector('#btnClearAssetCache')?.addEventListener('click', (e) => {
      handleSafeClearCache(e.currentTarget);
    });

    body.querySelector('#btnGeneralClearCache')?.addEventListener('click', (e) => {
      handleSafeClearCache(e.currentTarget);
    });

    body.querySelector('#btnSettingsConnectFolder')?.addEventListener('click', () => {
      this.app.connectProjectStorageFolder?.();
    });

    body.querySelector('#btnSettingsSyncFolder')?.addEventListener('click', () => {
      this.app.syncExternalProjectsNow?.(true);
    });

    body.querySelector('#btnSettingsCleanupMedia')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (btn) btn.disabled = true;
      try {
        const res = await ProjectStorage.clearSafeTempCache();
        if (res.deletedCount > 0 || res.freedBytes > 0) {
          const freedLabel = res.freedBytes > 0 ? ` (${formatBytesShort(res.freedBytes)} freed)` : '';
          this.app.core.showToast(`Cleaned ${res.deletedCount} unused temp files${freedLabel}`, 'success');
        } else {
          this.app.core.showToast('Storage verified — no orphaned cache found', 'info');
        }
        this._renderSettingsBody();
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  openProfile() {
    this.openSettings('account');
  }

  openHelp() {
    showModal('modalLkHelp');
  }

  openAiTool(tool) {
    if (!tool) return;
    const titleEl = document.getElementById('lblLkAiToolTitle');
    const bodyEl = document.getElementById('lkAiToolModalBody');
    if (!titleEl || !bodyEl) return;

    titleEl.innerHTML = `<i class="bi ${escapeHtml(tool.icon)} me-2" style="color:${escapeHtml(tool.accent)};"></i>${escapeHtml(tool.name)}`;
    const isTts = tool.id === 'tts';
    const isPromptTool = tool.id === 'ai_image' || tool.id === 'ai_video';

    bodyEl.innerHTML = `
      <p class="lk-muted-xs mb-3 pb-3 border-bottom lk-border-hairline">${escapeHtml(tool.desc)} · Modul dimuat sesuai kebutuhan di Studio Editor.</p>

      ${isTts ? `
        <div class="mb-3">
          <label class="form-label lk-muted-xs">Voice Script</label>
          <textarea id="txtLkAiTtsInput" rows="3" class="form-control form-control-sm lk-input" placeholder="Type voiceover script for LUKRIS..."></textarea>
        </div>
        <div class="mb-3">
          <label class="form-label lk-muted-xs">Voice Style</label>
          <select id="selLkAiTtsStyle" class="form-select form-select-sm lk-input">
            <option value="neutral">Studio Natural</option>
            <option value="deep">Deep Cinema</option>
            <option value="calm">Warm Calm</option>
            <option value="fast">Energetic Reel</option>
          </select>
        </div>
      ` : isPromptTool ? `
        <div class="mb-3">
          <label class="form-label lk-muted-xs">Creative Prompt</label>
          <textarea id="txtLkAiPrompt" rows="3" class="form-control form-control-sm lk-input" placeholder="Describe the scene, lighting, and camera motion..."></textarea>
        </div>
      ` : ''}

      <div class="d-flex justify-content-end gap-2">
        <button type="button" class="btn btn-sm lk-btn-secondary" data-bs-dismiss="modal">Close</button>
        ${isTts && window.AndroidBridge?.synthesizeTts ? `
          <button type="button" id="btnLkRunNativeTts" class="btn btn-sm lk-btn-secondary">
            <i class="bi bi-soundwave me-1 text-info"></i>Synthesize Audio
          </button>
        ` : ''}
        <button type="button" id="btnLkLaunchAiInStudio" class="btn btn-sm lk-btn-primary">
          <i class="bi bi-box-arrow-up-right me-1"></i>Open in Studio
        </button>
      </div>
    `;

    bodyEl.querySelector('#btnLkRunNativeTts')?.addEventListener('click', () => {
      const txt = bodyEl.querySelector('#txtLkAiTtsInput')?.value?.trim();
      const style = bodyEl.querySelector('#selLkAiTtsStyle')?.value || 'neutral';
      if (!txt) {
        this.app.core.showToast('Please enter a script first', 'danger');
        return;
      }
      window.AndroidBridge.synthesizeTts(txt, style);
      this.app.core.showToast('Synthesizing studio voiceover...', 'info');
    });

    bodyEl.querySelector('#btnLkLaunchAiInStudio')?.addEventListener('click', () => {
      hideModal('modalLkAiTool');
      this.app.launchEditorWithAiTool(tool.editorTool);
    });

    showModal('modalLkAiTool');
  }

  async openCoverPicker(project) {
    if (!project) return;
    this._coverTargetProjectId = project.id;
    const bodyEl = document.getElementById('lkCoverPickerModalBody');
    if (!bodyEl) return;

    const projectName = escapeHtml(project.name || 'Untitled Project');
    const hasCustom = hasCustomCoverUrl(project.coverDataUrl);

    bodyEl.innerHTML = `
      <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
        <div class="small fw-semibold text-truncate">${projectName}</div>
        <span id="lblLkCoverStatusBadge" class="badge ${hasCustom ? 'bg-info bg-opacity-25 text-info' : 'bg-secondary bg-opacity-25 text-secondary'}">
          ${hasCustom ? 'Thumbnail Kustom' : 'Default Lukris'}
        </span>
      </div>

      <div id="lkCoverPreviewStage" class="lk-cover-preview-stage mb-3">
        ${hasCustom
          ? `<img src="${escapeHtml(project.coverDataUrl)}" alt="Thumbnail Preview" />`
          : renderDefaultLukrisThumbHtml({ compact: false })}
      </div>

      <div class="d-grid gap-2 mb-3">
        <button type="button" id="btnLkCoverUploadImage" class="btn btn-sm lk-btn-primary">
          <i class="bi bi-file-earmark-image me-2"></i>Upload File Gambar
        </button>
      </div>

      <div class="lk-info-box mb-3">
        <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
          <div class="small fw-semibold"><i class="bi bi-film me-1 text-info"></i>Ambil Frame dari Video</div>
          <button type="button" id="btnLkCoverPickVideoFile" class="btn btn-xs btn-outline-info">
            <i class="bi bi-folder2-open me-1"></i>Pilih Video...
          </button>
        </div>

        <select id="selLkCoverVideoSource" class="form-select form-select-sm lk-input mb-2 d-none"></select>

        <div id="lkCoverVideoScrubberWrap" class="d-none">
          <video id="vidLkCoverScrubber" muted playsinline crossorigin="anonymous" preload="auto" class="d-none"></video>
          <canvas id="cnvLkCoverVideoFrame" class="lk-cover-scrubber-canvas mb-2"></canvas>
          <div class="d-flex align-items-center justify-content-between mb-1">
            <label class="lk-muted-xs mb-0" for="rngLkCoverVideoTime">Posisi Frame Video</label>
            <div class="d-flex align-items-center gap-1">
              <span id="lblLkCoverVideoTime" class="lk-muted-xs font-monospace flex-shrink-0">0.0s / 0.0s</span>
              <button type="button" class="btn btn-link btn-sm p-0 text-info" title="Geser slider ke kiri atau kanan untuk memilih frame video sebagai thumbnail proyek." aria-label="Info Posisi Frame Video"><i class="bi bi-info-circle"></i></button>
            </div>
          </div>
          <input id="rngLkCoverVideoTime" type="range" min="0" max="1" step="0.05" value="0" class="form-range w-100 mb-2" aria-label="Posisi Frame Video" />
          <button type="button" id="btnLkCoverApplyVideoFrame" class="btn btn-sm lk-btn-secondary w-100">
            <i class="bi bi-camera me-1 text-info"></i>Pakai Frame Video Ini
          </button>
        </div>

        <div id="lblLkCoverNoVideoHint" class="lk-muted-xs">
          Pilih file video dari perangkat atau dari klip video di proyek ini untuk mengambil frame sebagai thumbnail.
        </div>
      </div>

      <div class="d-flex justify-content-between align-items-center gap-2">
        <button type="button" id="btnLkResetCover" class="btn btn-sm btn-outline-warning ${hasCustom ? '' : 'd-none'}">
          <i class="bi bi-arrow-counterclockwise me-1"></i>Reset Default
        </button>
        <button type="button" class="btn btn-sm lk-btn-secondary ms-auto" data-bs-dismiss="modal">Tutup</button>
      </div>
    `;

    const selEl = bodyEl.querySelector('#selLkCoverVideoSource');
    const scrubberWrap = bodyEl.querySelector('#lkCoverVideoScrubberWrap');
    const hintEl = bodyEl.querySelector('#lblLkCoverNoVideoHint');
    const vidEl = bodyEl.querySelector('#vidLkCoverScrubber');
    const cnvEl = bodyEl.querySelector('#cnvLkCoverVideoFrame');
    const rngEl = bodyEl.querySelector('#rngLkCoverVideoTime');
    const timeLbl = bodyEl.querySelector('#lblLkCoverVideoTime');
    const applyVideoBtn = bodyEl.querySelector('#btnLkCoverApplyVideoFrame');

    const drawVideoFrameToCanvas = () => {
      if (!vidEl || !cnvEl || !vidEl.videoWidth || !vidEl.videoHeight) return false;
      const vw = vidEl.videoWidth;
      const vh = vidEl.videoHeight;
      const maxW = 512;
      const scale = Math.min(1, maxW / Math.max(vw, vh));
      cnvEl.width = Math.max(2, Math.round(vw * scale));
      cnvEl.height = Math.max(2, Math.round(vh * scale));
      const ctx = cnvEl.getContext('2d');
      ctx?.drawImage(vidEl, 0, 0, cnvEl.width, cnvEl.height);
      return true;
    };

    const fmtSec = (s) => `${Math.max(0, Number(s) || 0).toFixed(1)}s`;

    const loadVideoIntoScrubber = (url, seekSec = 0) => {
      if (!url || !vidEl) return;
      scrubberWrap?.classList.remove('d-none');
      hintEl?.classList.add('d-none');
      if (this._coverBlobUrl && this._coverBlobUrl !== url && this._coverBlobUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(this._coverBlobUrl); } catch {}
      }
      if (url.startsWith('blob:')) this._coverBlobUrl = url;

      let initialSeekPending = true;
      vidEl.onloadedmetadata = () => {
        const dur = Number.isFinite(vidEl.duration) && vidEl.duration > 0 ? vidEl.duration : 1;
        if (rngEl) {
          rngEl.min = '0';
          rngEl.max = String(dur);
          rngEl.step = String(Math.max(0.02, Math.min(0.1, dur / 120)));
          const target = Math.min(dur, Math.max(0, Number(seekSec) || 0));
          rngEl.value = String(target);
          vidEl.currentTime = target;
        }
        if (timeLbl) timeLbl.textContent = `${fmtSec(vidEl.currentTime)} / ${fmtSec(dur)}`;
      };
      vidEl.onseeked = () => {
        initialSeekPending = false;
        drawVideoFrameToCanvas();
        const dur = Number.isFinite(vidEl.duration) && vidEl.duration > 0 ? vidEl.duration : 1;
        if (timeLbl) timeLbl.textContent = `${fmtSec(vidEl.currentTime)} / ${fmtSec(dur)}`;
      };
      vidEl.onloadeddata = () => {
        if (initialSeekPending) drawVideoFrameToCanvas();
      };
      vidEl.onerror = () => {
        this.app.core.showToast('Video tidak dapat dimuat untuk preview frame', 'danger');
      };
      vidEl.src = url;
      vidEl.load();
    };

    this._loadHomeCoverVideoIntoScrubber = loadVideoIntoScrubber;

    rngEl?.addEventListener('input', () => {
      if (!vidEl) return;
      const t = Number(rngEl.value) || 0;
      const dur = Number.isFinite(vidEl.duration) && vidEl.duration > 0 ? vidEl.duration : 1;
      if (timeLbl) timeLbl.textContent = `${fmtSec(t)} / ${fmtSec(dur)}`;
      try { vidEl.currentTime = t; } catch {}
    });

    bodyEl.querySelector('#btnLkCoverUploadImage')?.addEventListener('click', () => {
      this.app.triggerHomeCoverImagePick(project.id);
    });

    bodyEl.querySelector('#btnLkCoverPickVideoFile')?.addEventListener('click', () => {
      this.app.triggerHomeCoverVideoPick(project.id);
    });

    applyVideoBtn?.addEventListener('click', async () => {
      if (!drawVideoFrameToCanvas() || !cnvEl) {
        this.app.core.showToast('Pilih video dan tunggu frame termuat dahulu', 'danger');
        return;
      }
      try {
        const dataUrl = cnvEl.toDataURL('image/jpeg', 0.85);
        await this.app.applyHomeProjectCover(project.id, dataUrl);
        hideModal('modalLkCoverPicker');
      } catch {
        this.app.core.showToast('Gagal mengekstrak frame video', 'danger');
      }
    });

    bodyEl.querySelector('#btnLkResetCover')?.addEventListener('click', async () => {
      await this.app.applyHomeProjectCover(project.id, null);
      hideModal('modalLkCoverPicker');
    });

    showModal('modalLkCoverPicker');

    // Async populate any video sources already used in this project
    if (typeof indexedDB !== 'undefined') {
      try {
        const [fullProj, allMedia] = await Promise.all([
          ProjectStorage.getProject(project.id),
          ProjectStorage.listMedia()
        ]);
        const mediaById = new Map((allMedia || []).map((m) => [m.id, m]));
        const videoSources = [];
        const seenUrls = new Set();
        for (const layer of (fullProj?.layers || [])) {
          if (layer?.type !== 'video') continue;
          const m = mediaById.get(layer.mediaId);
          if (m?.url && !seenUrls.has(m.url)) {
            seenUrls.add(m.url);
            videoSources.push({ label: m.name || layer.name || 'Clip Video', url: m.url });
          }
        }
        if (videoSources.length > 0 && selEl && this._coverTargetProjectId === project.id) {
          selEl.innerHTML = videoSources
            .map((v, i) => `<option value="${escapeHtml(v.url)}" ${i === 0 ? 'selected' : ''}>${escapeHtml(v.label)}</option>`)
            .join('');
          selEl.classList.remove('d-none');
          selEl.onchange = () => loadVideoIntoScrubber(selEl.value, 0);
          loadVideoIntoScrubber(videoSources[0].url, 0);
        }
      } catch {}
    }
  }

  refreshOpenCoverModalPreview(coverDataUrl) {
    const stage = document.getElementById('lkCoverPreviewStage');
    const badge = document.getElementById('lblLkCoverStatusBadge');
    const resetBtn = document.getElementById('btnLkResetCover');
    const hasCustom = hasCustomCoverUrl(coverDataUrl);
    if (stage) {
      stage.innerHTML = hasCustom
        ? `<img src="${escapeHtml(coverDataUrl)}" alt="Thumbnail Preview" />`
        : renderDefaultLukrisThumbHtml({ compact: false });
    }
    if (badge) {
      badge.className = `badge ${hasCustom ? 'bg-info bg-opacity-25 text-info' : 'bg-secondary bg-opacity-25 text-secondary'}`;
      badge.textContent = hasCustom ? 'Thumbnail Kustom' : 'Default Lukris';
    }
    if (resetBtn) resetBtn.classList.toggle('d-none', !hasCustom);
  }

  bindStaticModalListeners() {
    document.getElementById('btnLkCreateAndOpen')?.addEventListener('click', async () => {
      const name = document.getElementById('inpLkNewName')?.value?.trim() || 'Untitled Project';
      const projectType = document.getElementById('selLkNewType')?.value || 'video';
      const [width, height] = (document.getElementById('selLkNewRes')?.value || '1920x1080').split('x').map(Number);
      const fps = Number(document.getElementById('selLkNewFps')?.value) || 60;
      const folder = document.getElementById('inpLkNewFolder')?.value?.trim() || 'My Projects';

      hideModal('modalLkNewProject');
      const created = await this.app.projectManager.createProject({ name, projectType, width, height, fps, folder });
      this.app.openProjectInEditor(created.id);
    });

    document.getElementById('btnLkCreateOnly')?.addEventListener('click', async () => {
      const name = document.getElementById('inpLkNewName')?.value?.trim() || 'Untitled Project';
      const projectType = document.getElementById('selLkNewType')?.value || 'video';
      const [width, height] = (document.getElementById('selLkNewRes')?.value || '1920x1080').split('x').map(Number);
      const fps = Number(document.getElementById('selLkNewFps')?.value) || 60;
      const folder = document.getElementById('inpLkNewFolder')?.value?.trim() || 'My Projects';

      hideModal('modalLkNewProject');
      await this.app.projectManager.createProject({ name, projectType, width, height, fps, folder });
      this.app.core.showToast(`Created "${name}"`, 'success');
      this.app.refreshCurrentPage();
    });

    const saveRename = async () => {
      const nextName = document.getElementById('inpLkRenameName')?.value?.trim();
      if (!nextName) {
        this.app.core.showToast('Project name cannot be empty', 'danger');
        return;
      }
      if (!this._pendingRenameId) return;
      await this.app.projectManager.renameProject(this._pendingRenameId, nextName);
      this._pendingRenameId = null;
      hideModal('modalLkRename');
      this.app.core.showToast(`Renamed to "${nextName}"`, 'success');
      await this.app.refreshCurrentPage();
    };

    document.getElementById('btnLkSaveRename')?.addEventListener('click', saveRename);
    document.getElementById('inpLkRenameName')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveRename();
      }
    });

    document.getElementById('btnLkConfirmDelete')?.addEventListener('click', async () => {
      const fn = this._pendingDeleteAction;
      this._pendingDeleteAction = null;
      hideModal('modalLkConfirmDelete');
      if (typeof fn === 'function') await fn();
    });

    document.getElementById('modalLkCoverPicker')?.addEventListener('hidden.bs.modal', () => {
      const vidEl = document.getElementById('vidLkCoverScrubber');
      if (vidEl) {
        try { vidEl.pause(); } catch {}
        try { vidEl.removeAttribute('src'); vidEl.load(); } catch {}
      }
      if (this._coverBlobUrl && this._coverBlobUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(this._coverBlobUrl); } catch {}
      }
      this._coverBlobUrl = null;
      this._loadHomeCoverVideoIntoScrubber = null;
    });
  }
}
