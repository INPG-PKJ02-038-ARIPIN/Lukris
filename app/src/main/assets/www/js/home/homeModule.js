/**
 * LUKRIS Home Module Coordinator
 * Strictly loads ONLY CoreEngine, ProjectManager, AssetMetadataManager, and Home UI.
 * Secondary pages & library category previews are dynamically imported on demand.
 * Video Engine, Audio Engine, and Rendering Engine are NEVER loaded here.
 */

import { CoreEngine, debounce } from './coreEngine.js';
import { ProjectManager } from './projectManager.js';
import { AssetMetadataManager } from './assetMetadataManager.js';
import { renderSidebar, renderMobileBottomNav } from './components/sidebar/Sidebar.js';
import { renderTopHeader } from './components/header/TopHeader.js';
import { renderHomePage } from './pages/HomePage.js';
import { HomeDialogs } from './components/dialogs/Dialogs.js';
import { captureHorizontalScrollState, restoreHorizontalScrollState } from '../utils/scrollPreserver.js';
import { readFileAsObjectUrlChunked, readFileAsTextChunked } from '../utils/chunkedFileReader.js';

export class LukrisHomeApp {
  constructor() {
    this.core = new CoreEngine();
    this.projectManager = new ProjectManager();
    this.assetManager = new AssetMetadataManager();
    this.dialogs = new HomeDialogs(this);

    this.state = {
      activeRoute: 'home', // 'home' | 'projects' | 'templates' | 'library' | 'ai-tools' | 'ui-new' | 'favorites' | 'trash' | 'credits'
      searchQuery: '',
      viewMode: this._loadPref('lukris_view_mode', 'grid'),
      sortBy: this._loadPref('lukris_sort_by', 'updatedAt'),
      filterType: 'all',
      favoritesOnly: false,
      activeLibraryCategory: null,
      libraryPreviewItems: null,
      loadingLibraryCategory: null,
      activeTemplateCategory: 'All',
      folderSyncStatus: {
        folderPresent: true,
        hasFolderAccess: true,
        hasReadableListing: true,
        needsFolderGrant: false,
        isReinstallDetected: false,
        shouldAutoPromptFolderGrant: false,
        folderLabel: 'Documents/Lukris'
      }
    };

    this._pageRenderSeq = 0;
    this._activePageCleanup = null;
    this._loadingCounter = 0;
    this._homeMediaIntent = 'import_project';
    this._coverTargetProjectId = null;
  }

  async withLoading(label, fn) {
    this._loadingCounter += 1;
    const pill = document.getElementById('lkHomeLoadingPill');
    const txt = document.getElementById('lkHomeLoadingText');
    if (txt && label) txt.textContent = label;
    if (pill) pill.classList.remove('d-none');
    try {
      return await fn();
    } finally {
      this._loadingCounter = Math.max(0, this._loadingCounter - 1);
      if (this._loadingCounter === 0 && pill) {
        pill.classList.add('d-none');
      }
    }
  }

  _loadPref(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  }

  _savePref(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch {}
  }

  async init() {
    this.projectManager.loadCachedSync();
    try {
      const reqPage = new URLSearchParams(window.location.search || '').get('page');
      if (reqPage === 'credits' || reqPage === 'ui-new') this.state.activeRoute = reqPage;
    } catch {}
    try {
      const rawStatus = window.AndroidBridge?.getProjectFolderStatus?.();
      if (rawStatus) {
        const parsed = JSON.parse(rawStatus);
        if (parsed && typeof parsed === 'object') {
          this.state.folderSyncStatus = { ...this.state.folderSyncStatus, ...parsed };
        }
      }
    } catch {}
    this.dialogs.bindStaticModalListeners();
    this._bindDelegatedEvents();
    this._bindNativeBridge();
    this._bindKeyboardShortcuts();

    // Render Main Menu immediately so WebView never blocks on IndexedDB
    this.refreshChrome();
    await this.refreshCurrentPage();

    try {
      await Promise.all([
        this.projectManager.init(),
        this.assetManager.refreshDynamicCounts()
      ]);
      this.refreshChrome();
      await this.refreshCurrentPage();
    } catch (e) {
      console.warn('Home background sync warning:', e);
    }

    this.syncExternalProjectsNow();
    this._maybeShowAutoFolderRecoveryPrompt();

    window.addEventListener('pageshow', async (evt) => {
      if (evt.persisted) {
        this.projectManager.loadCachedSync();
        this.refreshChrome();
        await this.refreshCurrentPage();
        try {
          await this.projectManager.init();
          this.refreshChrome();
          await this.refreshCurrentPage();
        } catch {}
      }
      this.syncExternalProjectsNow();
    });

    window.addEventListener('pagehide', () => {
      this._teardownActivePage();
    });
  }

  refreshChrome() {
    const counts = this.projectManager.getCounts();
    const sidebarEl = document.getElementById('lkSidebar');
    const drawerSidebarEl = document.getElementById('lkMobileDrawerBody');
    const mobileBottomEl = document.getElementById('lkMobileBottomNav');
    const headerEl = document.getElementById('lkTopHeader');
    const collapsed = Boolean(this.core.settings.appearance.compactSidebar);

    const sidebarProps = {
      activeRoute: this.state.activeRoute,
      counts,
      profile: this.core.profile,
      collapsed
    };

    renderSidebar(sidebarEl, sidebarProps);
    if (drawerSidebarEl) renderSidebar(drawerSidebarEl, { ...sidebarProps, collapsed: false });
    renderMobileBottomNav(mobileBottomEl, { activeRoute: this.state.activeRoute });
    renderTopHeader(headerEl, {
      unreadCount: this.core.getUnreadNotificationsCount(),
      notifications: this.core.notifications,
      profile: this.core.profile
    });
  }

  openSearchOverlay() {
    const overlay = document.getElementById('lkSearchOverlay');
    const trigger = document.getElementById('btnToggleSearchOverlay');
    const inp = document.getElementById('inpHeaderSearch');
    if (!overlay) return;
    overlay.hidden = false;
    overlay.classList.remove('d-none');
    trigger?.setAttribute('aria-expanded', 'true');
    trigger?.classList.add('active');
    if (inp) {
      requestAnimationFrame(() => {
        inp.focus();
        const len = inp.value.length;
        try { inp.setSelectionRange(len, len); } catch (_) {}
      });
    }
  }

  closeSearchOverlay() {
    const overlay = document.getElementById('lkSearchOverlay');
    const trigger = document.getElementById('btnToggleSearchOverlay');
    if (!overlay || overlay.hidden || overlay.classList.contains('d-none')) return;
    overlay.hidden = true;
    overlay.classList.add('d-none');
    trigger?.setAttribute('aria-expanded', 'false');
    trigger?.classList.toggle('active', Boolean(this.state.searchQuery));
  }

  _wireHeaderSearch() {
    const inp = document.getElementById('inpHeaderSearch');
    const clearBtn = document.getElementById('btnClearHeaderSearch');
    const trigger = document.getElementById('btnToggleSearchOverlay');
    if (inp && !inp.dataset.lkSearchBound) {
      inp.dataset.lkSearchBound = '1';
      const onDebouncedSearch = debounce((val) => {
        this.state.searchQuery = val;
        this._updateProjectListInPlace();
      }, 150);
      inp.addEventListener('input', (e) => {
        const val = e.target.value;
        clearBtn?.classList.toggle('is-empty', !val);
        const overlayOpen = !document.getElementById('lkSearchOverlay')?.classList.contains('d-none');
        trigger?.classList.toggle('active', Boolean(val) || overlayOpen);
        onDebouncedSearch(val);
      });
    }
  }

  async _updateProjectListInPlace() {
    const route = this.state.activeRoute;
    const isHome = route === 'home';
    const isProjectsRoute = route === 'projects' || route === 'favorites' || route === 'trash';
    if (!isHome && !isProjectsRoute) {
      await this.refreshCurrentPage();
      return;
    }
    const container = document.getElementById(isHome ? 'lkRecentProjectsContainer' : 'lkAllProjectsContainer');
    if (!container) {
      await this.refreshCurrentPage();
      return;
    }
    const list = this.projectManager.queryProjects({
      search: this.state.searchQuery,
      sortBy: this.state.sortBy,
      filterType: this.state.filterType,
      favoritesOnly: route === 'favorites' ? true : this.state.favoritesOnly,
      onlyTrashed: route === 'trash'
    });
    const visibleList = isHome ? list.slice(0, 8) : list;
    const countPill = document.querySelector('#lkMainContent .lk-count-pill');
    if (countPill) countPill.textContent = String(list.length);
    const { mountProjectsList } = await import('./components/projects/ProjectList.js');
    mountProjectsList(container, visibleList, {
      viewMode: this.state.viewMode,
      isTrash: route === 'trash',
      lazyThumb: Boolean(this.core.settings.performance.lazyThumbnails),
      favoritesOnly: route === 'favorites' || this.state.favoritesOnly,
      hasSearch: Boolean(this.state.searchQuery || this.state.filterType !== 'all' || this.state.favoritesOnly)
    });
  }

  _teardownActivePage() {
    if (typeof this._activePageCleanup === 'function') {
      try {
        this._activePageCleanup();
      } catch (err) {
        console.warn('Page cleanup warning:', err);
      }
      this._activePageCleanup = null;
    }
  }

  async navigateTo(route) {
    const valid = ['home', 'projects', 'templates', 'library', 'ai-tools', 'ui-new', 'favorites', 'trash', 'credits'];
    const target = valid.includes(route) ? route : 'home';
    if (this.state.activeRoute === target) {
      this._hideMobileDrawer();
      return;
    }
    this.state.activeRoute = target;
    this.state.activeLibraryCategory = null;
    this.state.libraryPreviewItems = null;
    this._hideMobileDrawer();
    this.refreshChrome();
    await this.refreshCurrentPage();
    document.getElementById('lkMainScroll')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  _hideMobileDrawer() {
    const drawer = document.getElementById('lkMobileDrawer');
    if (drawer?.classList.contains('show') && window.bootstrap?.Offcanvas) {
      window.bootstrap.Offcanvas.getInstance(drawer)?.hide();
    }
  }

  async refreshCurrentPage() {
    const seq = ++this._pageRenderSeq;
    const mountEl = document.getElementById('lkMainContent');
    if (!mountEl) return;
    this._teardownActivePage();
    const scrollHost = document.getElementById('lkMainScroll');
    const route = this.state.activeRoute;
    scrollHost?.classList.toggle('is-ui-new-active', route === 'ui-new');
    const scrollSnap = captureHorizontalScrollState(mountEl);

    const lazyThumbnails = Boolean(this.core.settings.performance.lazyThumbnails);

    if (route === 'home') {
      const allActive = this.projectManager.queryProjects({
        search: this.state.searchQuery,
        sortBy: this.state.sortBy,
        filterType: this.state.filterType,
        favoritesOnly: this.state.favoritesOnly,
        onlyTrashed: false
      });
      renderHomePage(mountEl, {
        recentProjects: allActive.slice(0, 8),
        totalRecentCount: allActive.length,
        viewMode: this.state.viewMode,
        sortBy: this.state.sortBy,
        filterType: this.state.filterType,
        favoritesOnly: this.state.favoritesOnly,
        searchQuery: this.state.searchQuery,
        lazyThumbnails,
        libraryCategories: this.assetManager.getCategoriesSummary(),
        activeLibraryCategory: this.state.activeLibraryCategory,
        libraryPreviewItems: this.state.libraryPreviewItems,
        loadingLibraryCategory: this.state.loadingLibraryCategory,
        templates: this.assetManager.getTemplatesSummary(3),
        aiTools: this.assetManager.getAiToolsSummary(),
        folderSyncStatus: this.state.folderSyncStatus
      });
      this._wireHeaderSearch();
      restoreHorizontalScrollState(mountEl, scrollSnap);
      return;
    }

    if (route === 'projects' || route === 'favorites' || route === 'trash') {
      const { renderProjectsPage } = await import('./pages/ProjectsPage.js');
      if (seq !== this._pageRenderSeq) return;
      const projects = this.projectManager.queryProjects({
        search: this.state.searchQuery,
        sortBy: this.state.sortBy,
        filterType: this.state.filterType,
        favoritesOnly: route === 'favorites' ? true : this.state.favoritesOnly,
        onlyTrashed: route === 'trash'
      });
      renderProjectsPage(mountEl, {
        projects,
        viewMode: this.state.viewMode,
        sortBy: this.state.sortBy,
        filterType: this.state.filterType,
        favoritesOnly: this.state.favoritesOnly,
        searchQuery: this.state.searchQuery,
        lazyThumbnails,
        mode: route,
        folderSyncStatus: this.state.folderSyncStatus
      });
      this._wireHeaderSearch();
      restoreHorizontalScrollState(mountEl, scrollSnap);
      return;
    }

    if (route === 'library') {
      const { renderLibraryPage } = await import('./pages/LibraryPage.js');
      if (seq !== this._pageRenderSeq) return;
      renderLibraryPage(mountEl, {
        libraryCategories: this.assetManager.getCategoriesSummary(),
        activeLibraryCategory: this.state.activeLibraryCategory,
        libraryPreviewItems: this.state.libraryPreviewItems,
        loadingLibraryCategory: this.state.loadingLibraryCategory
      });
      restoreHorizontalScrollState(mountEl, scrollSnap);
      return;
    }

    if (route === 'templates') {
      const { renderTemplatesPage } = await import('./pages/TemplatesPage.js');
      if (seq !== this._pageRenderSeq) return;
      renderTemplatesPage(mountEl, {
        templates: this.assetManager.getTemplatesSummary(),
        activeTemplateCategory: this.state.activeTemplateCategory
      });
      restoreHorizontalScrollState(mountEl, scrollSnap);
      return;
    }

    if (route === 'ai-tools') {
      const { renderAiToolsPage } = await import('./pages/AiToolsPage.js');
      if (seq !== this._pageRenderSeq) return;
      renderAiToolsPage(mountEl, {
        aiTools: this.assetManager.getAiToolsSummary()
      });
      restoreHorizontalScrollState(mountEl, scrollSnap);
      return;
    }

    if (route === 'ui-new') {
      const { renderPhysicalUiPage } = await import('./pages/PhysicalUiPage.js');
      if (seq !== this._pageRenderSeq) return;
      const cleanup = await renderPhysicalUiPage(mountEl, {
        isStale: () => seq !== this._pageRenderSeq
      });
      if (seq !== this._pageRenderSeq) {
        try { cleanup?.(); } catch {}
        return;
      }
      this._activePageCleanup = cleanup;
      return;
    }

    if (route === 'credits') {
      const { renderCreditsPage } = await import('./pages/CreditsPage.js');
      if (seq !== this._pageRenderSeq) return;
      renderCreditsPage(mountEl);
      restoreHorizontalScrollState(mountEl, scrollSnap);
    }
  }

  _bindDelegatedEvents() {
    document.addEventListener('click', async (e) => {
      const openSearchBtn = e.target.closest('[data-action="open-search-overlay"]');
      if (openSearchBtn) {
        e.preventDefault();
        const overlay = document.getElementById('lkSearchOverlay');
        if (overlay && !overlay.classList.contains('d-none')) {
          this.closeSearchOverlay();
        } else {
          this.openSearchOverlay();
        }
        return;
      }

      if (e.target.closest('#btnClearHeaderSearch')) {
        e.stopPropagation();
        this.state.searchQuery = '';
        const inp = document.getElementById('inpHeaderSearch');
        const clearBtn = document.getElementById('btnClearHeaderSearch');
        if (inp) {
          inp.value = '';
          inp.focus();
        }
        clearBtn?.classList.add('is-empty');
        await this._updateProjectListInPlace();
        return;
      }

      const activeSearchOverlay = document.getElementById('lkSearchOverlay');
      if (activeSearchOverlay && !activeSearchOverlay.classList.contains('d-none')) {
        if (!e.target.closest('.lk-search-overlay-box')) {
          this.closeSearchOverlay();
          if (e.target === activeSearchOverlay) {
            return;
          }
        }
      }

      const navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        e.preventDefault();
        await this.navigateTo(navBtn.dataset.nav);
        return;
      }

      if (e.target.closest('#btnMarkAllNotifsRead')) {
        e.stopPropagation();
        this.core.markAllNotificationsRead();
        this.refreshChrome();
        this.core.showToast('All notifications marked read', 'info');
        return;
      }

      if (e.target.closest('#btnMobileMenu')) {
        const drawer = document.getElementById('lkMobileDrawer');
        if (drawer && window.bootstrap?.Offcanvas) {
          window.bootstrap.Offcanvas.getOrCreateInstance(drawer).show();
        }
        return;
      }

      if (e.target.closest('#btnToggleSidebarCollapse')) {
        const cur = Boolean(this.core.settings.appearance.compactSidebar);
        this.core.updateSettings({ appearance: { compactSidebar: !cur } });
        this.refreshChrome();
        return;
      }

      const viewBtn = e.target.closest('[data-view-mode]');
      if (viewBtn) {
        this.state.viewMode = viewBtn.dataset.viewMode === 'list' ? 'list' : 'grid';
        this._savePref('lukris_view_mode', this.state.viewMode);
        await this.refreshCurrentPage();
        return;
      }

      const filterBtn = e.target.closest('[data-proj-filter]');
      if (filterBtn) {
        this.state.filterType = filterBtn.dataset.projFilter || 'all';
        await this.refreshCurrentPage();
        return;
      }

      const tplCatBtn = e.target.closest('[data-tpl-cat]');
      if (tplCatBtn) {
        this.state.activeTemplateCategory = tplCatBtn.dataset.tplCat || 'All';
        await this.refreshCurrentPage();
        return;
      }

      const projActBtn = e.target.closest('[data-proj-act]');
      if (projActBtn) {
        e.stopPropagation();
        const ddToggle = projActBtn.closest('.dropdown')?.querySelector('[data-bs-toggle="dropdown"]');
        if (ddToggle && window.bootstrap?.Dropdown) {
          window.bootstrap.Dropdown.getOrCreateInstance(ddToggle).hide();
        }
        const act = projActBtn.dataset.projAct;
        const id = projActBtn.dataset.projId;
        await this._handleProjectAction(act, id);
        return;
      }

      const actBtn = e.target.closest('[data-action]');
      if (actBtn) {
        const action = actBtn.dataset.action;
        await this._handleGlobalAction(action, actBtn);
      }
    });

    document.addEventListener('show.bs.dropdown', (e) => {
      const card = e.target?.closest?.('.lk-project-card, .lk-project-row');
      if (card) card.classList.add('is-menu-open');
    });

    document.addEventListener('hidden.bs.dropdown', (e) => {
      const card = e.target?.closest?.('.lk-project-card, .lk-project-row');
      if (card) card.classList.remove('is-menu-open');
    });

    document.addEventListener('change', async (e) => {
      if (e.target?.id === 'selProjectSort') {
        this.state.sortBy = e.target.value || 'updatedAt';
        this._savePref('lukris_sort_by', this.state.sortBy);
        await this.refreshCurrentPage();
      }
    });

    document.getElementById('inpLkWebImportMedia')?.addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      if (files.length === 0) return;
      await this.withLoading(`Mengimpor ${files.length} media...`, async () => {
        const items = [];
        for (const f of files) {
          const objUrl = await readFileAsObjectUrlChunked(f, { chunkBytes: 256 * 1024 });
          items.push({
            id: `web_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: f.name,
            type: f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'audio' : 'image',
            mimeType: f.type,
            url: objUrl,
            thumbUrl: '',
            width: 1280,
            height: 720,
            durationMs: 5000,
            sizeBytes: f.size
          });
        }
        await this.projectManager.saveImportedMediaItems(items);
        e.target.value = '';
        const firstItem = items[0];
        const baseName = String(firstItem?.name || 'Imported Media').replace(/\.[^.]+$/, '').slice(0, 40) || 'Imported Project';
        const created = await this.projectManager.createProject({
          name: baseName,
          projectType: firstItem?.type === 'image' ? 'image' : 'video',
          width: firstItem?.width || 1920,
          height: firstItem?.height || 1080,
          fps: this.core.settings.general.defaultFps || 60
        });
        this.core.showToast(`Imported ${items.length} media file(s) — opening project`, 'success');
        window.location.href = `./editor.html?projectId=${encodeURIComponent(created.id)}&importMedia=1`;
      });
    });

    document.getElementById('inpLkCoverImageFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      const targetId = this._coverTargetProjectId;
      this._homeMediaIntent = 'import_project';
      if (!f || !targetId) return;
      const objUrl = await readFileAsObjectUrlChunked(f, { chunkBytes: 256 * 1024 });
      try {
        const dataUrl = await this._encodeCoverImageUrl(objUrl);
        if (dataUrl) {
          await this.applyHomeProjectCover(targetId, dataUrl);
          const modalEl = document.getElementById('modalLkCoverPicker');
          if (modalEl && window.bootstrap?.Modal) {
            window.bootstrap.Modal.getInstance(modalEl)?.hide();
          }
        } else {
          this.core.showToast('Gagal memuat file gambar thumbnail', 'danger');
        }
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    });

    document.getElementById('inpLkCoverVideoFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      this._homeMediaIntent = 'import_project';
      if (!f) return;
      const objUrl = await readFileAsObjectUrlChunked(f, { chunkBytes: 256 * 1024 });
      this.dialogs._loadHomeCoverVideoIntoScrubber?.(objUrl, 0);
    });

    document.getElementById('inpLkImportProjectJson')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const jsonText = await readFileAsTextChunked(file, { chunkBytes: 256 * 1024 });
        await window.__mfNative?.onProjectJsonImported?.(jsonText);
      } catch (err) {
        this.core.showToast(err?.message || 'Gagal membaca file project JSON', 'danger');
      }
    });
  }

  async _handleProjectAction(act, id) {
    const project = this.projectManager.getById(id);
    if (!project) return;

    switch (act) {
      case 'open':
        this.openProjectInEditor(id);
        break;
      case 'thumbnail':
        await this.dialogs.openCoverPicker(project);
        break;
      case 'rename':
        this.dialogs.openRename(project);
        break;
      case 'duplicate': {
        const copy = await this.withLoading('Menggandakan proyek...', () => this.projectManager.duplicateProject(id));
        this.refreshChrome();
        await this.refreshCurrentPage();
        if (copy) this.core.showToast(`Duplicated "${copy.name}"`, 'success');
        break;
      }
      case 'favorite': {
        const updated = await this.projectManager.toggleFavorite(id);
        this.refreshChrome();
        await this.refreshCurrentPage();
        if (updated) {
          this.core.showToast(
            updated.favorite ? 'Added to Favorites' : 'Removed from Favorites',
            'info'
          );
        }
        break;
      }
      case 'folder': {
        const info = this.projectManager.getFolderLocationInfo(id);
        this.dialogs.openFolderInfo(info, project);
        break;
      }
      case 'delete':
        this.dialogs.openConfirmDelete({
          title: 'Move Project to Trash?',
          message: `"${project.name}" will be moved to Trash. You can restore it anytime.`,
          confirmLabel: 'Move to Trash',
          onConfirm: async () => {
            await this.withLoading('Memindahkan ke Trash...', () => this.projectManager.moveToTrash(id));
            this.refreshChrome();
            await this.refreshCurrentPage();
            this.core.showToast(`Moved "${project.name}" to Trash`, 'info');
          }
        });
        break;
      case 'restore':
        await this.withLoading('Memulihkan proyek...', () => this.projectManager.restoreFromTrash(id));
        this.refreshChrome();
        await this.refreshCurrentPage();
        this.core.showToast(`Restored "${project.name}"`, 'success');
        break;
      case 'delete-forever':
        this.dialogs.openConfirmDelete({
          title: 'Delete Permanently?',
          message: `Permanently delete "${project.name}"? This action cannot be undone.`,
          confirmLabel: 'Delete Permanently',
          onConfirm: async () => {
            await this.withLoading('Menghapus permanen...', () => this.projectManager.deletePermanently(id));
            this.refreshChrome();
            await this.refreshCurrentPage();
            this.core.showToast('Project permanently deleted', 'danger');
          }
        });
        break;
    }
  }

  async _handleGlobalAction(action, el) {
    switch (action) {
      case 'open-new-project':
        await this.createAndOpenProjectDirect('video');
        break;
      case 'import-project':
        this.triggerProjectImport();
        break;
      case 'quick-video':
        await this.createAndOpenProjectDirect('video');
        break;
      case 'quick-image':
        await this.createAndOpenProjectDirect('image');
        break;
      case 'quick-canvas':
        await this.createAndOpenProjectDirect('canvas');
        break;
      case 'quick-import':
        this.triggerMediaImport();
        break;
      case 'toggle-fav-filter':
        this.state.favoritesOnly = !this.state.favoritesOnly;
        await this.refreshCurrentPage();
        break;
      case 'reset-project-filters':
        this.state.searchQuery = '';
        this.state.filterType = 'all';
        this.state.favoritesOnly = false;
        this.refreshChrome();
        await this.refreshCurrentPage();
        break;
      case 'empty-trash': {
        const trashCount = this.projectManager.getCounts().trash;
        if (trashCount === 0) return;
        this.dialogs.openConfirmDelete({
          title: 'Empty Trash?',
          message: `Permanently delete all ${trashCount} project(s) in Trash?`,
          confirmLabel: 'Empty Trash',
          onConfirm: async () => {
            await this.withLoading('Mengosongkan Sampah...', () => this.projectManager.emptyTrash());
            this.refreshChrome();
            await this.refreshCurrentPage();
            this.core.showToast('Trash emptied', 'info');
          }
        });
        break;
      }
      case 'preview-library-cat': {
        const catId = el.dataset.libCat;
        if (!catId) return;
        if (this.state.activeLibraryCategory === catId) {
          this.state.activeLibraryCategory = null;
          this.state.libraryPreviewItems = null;
          await this.refreshCurrentPage();
          return;
        }
        this.state.activeLibraryCategory = catId;
        this.state.loadingLibraryCategory = catId;
        this.state.libraryPreviewItems = null;
        await this.refreshCurrentPage();

        const items = await this.assetManager.loadCategoryItems(catId);
        if (this.state.activeLibraryCategory === catId) {
          this.state.loadingLibraryCategory = null;
          this.state.libraryPreviewItems = items;
          await this.refreshCurrentPage();
        }
        break;
      }
      case 'close-library-preview':
        this.state.activeLibraryCategory = null;
        this.state.libraryPreviewItems = null;
        await this.refreshCurrentPage();
        break;
      case 'use-library-item': {
        const catId = el.dataset.libCat;
        this.core.showToast(`Selected ${catId} asset — opening Studio Editor`, 'info');
        await this.withLoading('Menyiapkan proyek aset...', async () => {
          const created = await this.projectManager.createProject({
            name: 'Asset Studio Project',
            projectType: 'video',
            width: 1920,
            height: 1080,
            fps: this.core.settings.general.defaultFps || 60,
            durationSec: 12
          });
          this.openProjectInEditor(created.id);
        });
        break;
      }
      case 'use-template': {
        const tplId = el.dataset.templateId;
        const tpl = this.assetManager.getTemplatesSummary().find((t) => t.id === tplId);
        if (!tpl) return;
        await this.withLoading('Memuat template ke Studio...', async () => {
          const [w, h] = tpl.resolution.split('×').map(Number);
          const created = await this.projectManager.createProject({
            name: tpl.name,
            projectType: 'video',
            width: w || 1920,
            height: h || 1080,
            fps: this.core.settings.general.defaultFps || 60,
            durationSec: 15,
            folder: 'Templates'
          });
          window.location.href = `./editor.html?projectId=${encodeURIComponent(created.id)}&template=${encodeURIComponent(tpl.engineTemplateId || 'flashBeat')}`;
        });
        break;
      }
      case 'launch-ai-tool': {
        const aiId = el.dataset.aiId;
        const tool = this.assetManager.getAiToolsSummary().find((t) => t.id === aiId);
        this.dialogs.openAiTool(tool);
        break;
      }
      case 'open-settings':
        this._hideMobileDrawer();
        this.dialogs.openSettings('general');
        break;
      case 'open-profile':
        this._hideMobileDrawer();
        this.dialogs.openProfile();
        break;
      case 'open-help':
        this._hideMobileDrawer();
        this.dialogs.openHelp();
        break;
      case 'connect-lukris-folder':
        if (window.AndroidBridge?.requestLukrisFolderAccess) {
          window.AndroidBridge.requestLukrisFolderAccess();
        } else {
          this.syncExternalProjectsNow();
        }
        break;
      case 'rescan-lukris-folder':
        this.syncExternalProjectsNow();
        this.core.showToast('Memindai folder Documents/Lukris...', 'info');
        break;
    }
  }

  async createAndOpenProjectDirect(presetType = 'video') {
    if (this._creatingDirect) return;
    this._creatingDirect = true;
    try {
      await this.withLoading('Menyiapkan proyek & Studio...', async () => {
        const isImage = presetType === 'image';
        const isCanvas = presetType === 'canvas';
        const name = isImage
          ? 'Untitled Image Design'
          : isCanvas
            ? 'Untitled Motion Canvas'
            : 'Untitled Video Project';
        const [width, height] = isImage ? [1080, 1350] : [1920, 1080];
        const created = await this.projectManager.createProject({
          name,
          projectType: presetType,
          width,
          height,
          fps: this.core.settings.general.defaultFps || 60,
          durationSec: isImage ? 6 : 15,
          folder: 'My Projects'
        });
        this.openProjectInEditor(created.id);
      });
    } finally {
      this._creatingDirect = false;
    }
  }

  openProjectInEditor(projectId) {
    if (!projectId) return;
    this._teardownActivePage();
    const pill = document.getElementById('lkHomeLoadingPill');
    const txt = document.getElementById('lkHomeLoadingText');
    if (txt) txt.textContent = 'Membuka Studio Editor...';
    if (pill) pill.classList.remove('d-none');
    window.location.href = `./editor.html?projectId=${encodeURIComponent(projectId)}`;
  }

  async launchEditorWithAiTool(editorTool) {
    const toolMeta = this.assetManager.getAiToolsSummary().find((t) => t.editorTool === editorTool);
    const created = await this.projectManager.createProject({
      name: toolMeta?.title || 'AI Studio Project',
      projectType: 'video',
      width: 1920,
      height: 1080,
      fps: this.core.settings.general.defaultFps || 60,
      durationSec: 15
    });
    window.location.href = `./editor.html?projectId=${encodeURIComponent(created.id)}&aiTool=${encodeURIComponent(editorTool || 'effects')}`;
  }

  triggerProjectImport() {
    if (window.AndroidBridge?.importProjectJson) {
      window.AndroidBridge.importProjectJson();
      return;
    }
    const inp = document.getElementById('inpLkImportProjectJson');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  }

  syncExternalProjectsNow() {
    if (window.AndroidBridge?.requestExternalProjectSync) {
      window.AndroidBridge.requestExternalProjectSync();
    }
  }

  triggerMediaImport() {
    this._homeMediaIntent = 'import_project';
    if (window.AndroidBridge?.pickVisualMedia) {
      window.AndroidBridge.pickVisualMedia('all');
      return;
    }
    const inp = document.getElementById('inpLkWebImportMedia');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  }

  triggerHomeCoverImagePick(projectId) {
    this._coverTargetProjectId = projectId;
    this._homeMediaIntent = 'project_cover_image';
    if (window.AndroidBridge?.pickVisualMedia) {
      window.AndroidBridge.pickVisualMedia('image');
      return;
    }
    const inp = document.getElementById('inpLkCoverImageFile');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  }

  triggerHomeCoverVideoPick(projectId) {
    this._coverTargetProjectId = projectId;
    this._homeMediaIntent = 'project_cover_video';
    if (window.AndroidBridge?.pickVisualMedia) {
      window.AndroidBridge.pickVisualMedia('video');
      return;
    }
    const inp = document.getElementById('inpLkCoverVideoFile');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  }

  _encodeCoverImageUrl(url, fallbackThumbUrl = '') {
    return new Promise((resolve) => {
      if (!url) return resolve(fallbackThumbUrl || '');
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const nw = img.naturalWidth || 256;
          const nh = img.naturalHeight || 256;
          const maxSide = 512;
          const scale = Math.min(1, maxSide / Math.max(1, nw, nh));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(nw * scale));
          c.height = Math.max(1, Math.round(nh * scale));
          c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.85));
        } catch {
          resolve(fallbackThumbUrl || url);
        }
      };
      img.onerror = () => resolve(fallbackThumbUrl || '');
      img.src = url;
    });
  }

  async applyHomeProjectCover(projectId, dataUrl) {
    const updated = await this.projectManager.updateProjectCover(projectId, dataUrl);
    this.dialogs.refreshOpenCoverModalPreview(updated?.coverDataUrl || null);
    this.refreshChrome();
    await this.refreshCurrentPage();
    this.core.showToast(
      dataUrl ? 'Thumbnail project diperbarui' : 'Thumbnail dikembalikan ke default Lukris',
      'success'
    );
    return updated;
  }

  _bindNativeBridge() {
    window.__mfNative = {
      handleBack: () => {
        const openModal = document.querySelector('.modal.show');
        if (openModal && window.bootstrap?.Modal) {
          window.bootstrap.Modal.getInstance(openModal)?.hide();
          return true;
        }
        const openDrawer = document.querySelector('.offcanvas.show');
        if (openDrawer && window.bootstrap?.Offcanvas) {
          window.bootstrap.Offcanvas.getInstance(openDrawer)?.hide();
          return true;
        }
        if (this.state.activeRoute !== 'home') {
          this.navigateTo('home');
          return true;
        }
        return false;
      },
      onMediaImportStarted: (count) => {
        this.core.showToast(`Mengimpor ${count} file...`, 'info');
      },
      onMediaImportProgress: (fileIdx, totalFiles, pct) => {
        const lbl = document.getElementById('lkLoadingText');
        if (lbl) {
          lbl.textContent = `Membaca blok media (${fileIdx}/${totalFiles}) · ${pct}%`;
        }
      },
      onMediaImported: async (items) => {
        if (!Array.isArray(items) || items.length === 0) return;
        const intent = this._homeMediaIntent || 'import_project';
        const targetId = this._coverTargetProjectId;
        this._homeMediaIntent = 'import_project';

        if (intent === 'project_cover_image' && targetId) {
          const firstImg = items.find((m) => m?.type === 'image') || items[0];
          const encoded = await this._encodeCoverImageUrl(firstImg?.url || firstImg?.thumbUrl || '', firstImg?.thumbUrl || '');
          if (encoded) {
            await this.applyHomeProjectCover(targetId, encoded);
            const modalEl = document.getElementById('modalLkCoverPicker');
            if (modalEl && window.bootstrap?.Modal) {
              window.bootstrap.Modal.getInstance(modalEl)?.hide();
            }
          } else {
            this.core.showToast('Gagal memuat gambar thumbnail', 'danger');
          }
          return;
        }

        if (intent === 'project_cover_video') {
          const firstVid = items.find((m) => m?.type === 'video') || items[0];
          if (firstVid?.url) {
            this.dialogs._loadHomeCoverVideoIntoScrubber?.(firstVid.url, 0);
          } else {
            this.core.showToast('Pilih file video yang valid', 'danger');
          }
          return;
        }

        try {
          await this.withLoading(`Mengimpor ${items.length} file media...`, async () => {
            await this.projectManager.saveImportedMediaItems(items);
            const firstItem = items[0];
            const baseName = String(firstItem?.name || 'Imported Media').replace(/\.[^.]+$/, '').slice(0, 40) || 'Imported Project';
            const rawW = Number(firstItem?.width) || 0;
            const rawH = Number(firstItem?.height) || 0;
            let projW = 1920;
            let projH = 1080;
            if (rawW > 0 && rawH > 0) {
              const r = rawW / rawH;
              const toEven = (n) => Math.max(240, Math.round(n / 2) * 2);
              if (rawH > rawW) {
                projH = Math.min(2560, toEven(1080 / r));
                projW = toEven(projH * r);
              } else {
                projW = Math.min(2560, toEven(1080 * r));
                projH = toEven(projW / r);
              }
            }
            const firstVideo = items.find((m) => m?.type === 'video' && Number(m?.fps) > 0.5)
              || (firstItem?.type === 'video' ? firstItem : null);
            const normalizeHomeVideoFps = (raw) => {
              const v = Number(raw);
              if (!Number.isFinite(v) || v <= 0.5) return 0;
              const clamped = Math.max(1, Math.min(240, v));
              const std = [12, 15, 24, 25, 30, 48, 50, 60, 72, 90, 120, 144, 240];
              for (const s of std) {
                if (Math.abs(clamped - s) <= 0.45) return s;
              }
              return Math.round(clamped);
            };
            const matchedHomeFps = firstVideo ? normalizeHomeVideoFps(firstVideo.fps) : 0;
            const created = await this.projectManager.createProject({
              name: baseName,
              projectType: firstItem?.type === 'image' ? 'image' : 'video',
              width: projW,
              height: projH,
              fps: matchedHomeFps > 0 ? matchedHomeFps : (this.core.settings.general.defaultFps || 60),
              durationSec: Math.max(5, Math.round((firstItem?.durationMs || 15000) / 1000))
            });
            this.core.showToast(`Imported ${items.length} media file(s)`, 'success');
            window.location.href = `./editor.html?projectId=${encodeURIComponent(created.id)}&importMedia=1`;
          });
        } catch (err) {
          this.core.showToast(err?.message || 'Gagal mengimpor media', 'danger');
        }
      },
      onMediaImportCancelled: () => {},
      onMediaImportError: (msg) => {
        this.core.showToast(String(msg || 'Gagal mengimpor media'), 'danger');
      },
      onProjectJsonImported: async (jsonText) => {
        try {
          await this.withLoading('Mengimpor project...', async () => {
            const imported = await this.projectManager.importProjectFromJson(jsonText);
            this.refreshChrome();
            await this.refreshCurrentPage();
            this.core.showToast(`Project "${imported.name}" berhasil diimpor`, 'success');
            this.openProjectInEditor(imported.id);
          });
        } catch (err) {
          this.core.showToast('File project JSON tidak valid', 'danger');
        }
      },
      onLukrisFolderAccessChanged: async (granted) => {
        const hasAccess = Boolean(granted);
        const isReinstall = hasAccess ? false : Boolean(this.state.folderSyncStatus?.isReinstallDetected);
        this.state.folderSyncStatus = {
          ...(this.state.folderSyncStatus || {}),
          hasFolderAccess: hasAccess,
          hasReadableListing: hasAccess || Boolean(this.state.folderSyncStatus?.hasReadableListing),
          isReinstallDetected: isReinstall,
          shouldAutoPromptFolderGrant: false,
          needsFolderGrant: !hasAccess && isReinstall
        };
        await this.refreshCurrentPage();
        if (this.dialogs?._activeSettingsTab === 'storage') {
          this.dialogs._renderSettingsBody?.();
        }
        if (hasAccess) {
          this.core.showToast('Folder Documents/Lukris terhubung', 'success');
        }
      },
      onExternalProjectsSynced: async (payload) => {
        if (!payload || typeof payload !== 'object') return;
        const prevNeedsGrant = Boolean(this.state.folderSyncStatus?.needsFolderGrant);
        this.state.folderSyncStatus = {
          ...(this.state.folderSyncStatus || {}),
          folderPresent: Boolean(payload.folderPresent),
          hasFolderAccess: Boolean(payload.hasFolderAccess),
          hasReadableListing: Boolean(payload.hasReadableListing),
          needsFolderGrant: Boolean(payload.needsFolderGrant),
          isReinstallDetected: Boolean(payload.isReinstallDetected),
          shouldAutoPromptFolderGrant: Boolean(payload.shouldAutoPromptFolderGrant),
          folderLabel: payload.folderLabel || 'Documents/Lukris'
        };
        const res = await this.projectManager.reconcileExternalSync(payload);
        if (res.pendingUploadIds?.length > 0 && payload.hasFolderAccess) {
          this.projectManager.pushProjectsToExternal(res.pendingUploadIds, payload.folderLabel || 'Documents/Lukris').catch(() => {});
        }
        const statusChanged = prevNeedsGrant !== this.state.folderSyncStatus.needsFolderGrant;
        if (res.restoredCount > 0 || res.updatedCount > 0 || res.removedCount > 0 || statusChanged) {
          this.refreshChrome();
          await this.refreshCurrentPage();
        }
        if (this.dialogs?._activeSettingsTab === 'storage') {
          this.dialogs._renderSettingsBody?.();
        }
        if (res.restoredCount > 0) {
          this.core.showToast(`${res.restoredCount} project dimuat dari Documents/Lukris`, 'success');
        }
        this._maybeShowAutoFolderRecoveryPrompt();
      },
      onAppResumed: () => {
        this.syncExternalProjectsNow();
      },
      onTtsState: (state, msg) => {
        if (state === 'done') this.core.showToast(msg || 'Voiceover saved to Media Library', 'success');
        else if (state === 'error') this.core.showToast(msg || 'TTS error', 'danger');
      }
    };
  }

  _maybeShowAutoFolderRecoveryPrompt() {
    const st = this.state?.folderSyncStatus;
    if (!st?.needsFolderGrant || !st?.shouldAutoPromptFolderGrant) return;
    if (this._autoFolderPromptShown) return;
    if (!window.AndroidBridge?.requestLukrisFolderAccess) return;
    this._autoFolderPromptShown = true;
    this.state.folderSyncStatus.shouldAutoPromptFolderGrant = false;
    try { window.AndroidBridge?.markLukrisFolderPromptShown?.(); } catch {}

    const existing = document.getElementById('lkAutoFolderRecoveryModal');
    if (existing) existing.remove();
    const wrap = document.createElement('div');
    wrap.id = 'lkAutoFolderRecoveryModal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Pulihkan Project Lukris');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2050;background:rgba(4,8,18,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';
    wrap.innerHTML = `
      <div class="rounded-4 border border-secondary-subtle p-3 shadow-lg" style="width:100%;max-width:360px;background:#0f172a;color:#f1f5f9;">
        <div class="d-flex align-items-center gap-2 mb-2">
          <span class="d-inline-flex align-items-center justify-content-center rounded-3 bg-warning bg-opacity-15 text-warning" style="width:38px;height:38px;">
            <i class="bi bi-folder2-open fs-5"></i>
          </span>
          <div>
            <div class="fw-bold small">Pulihkan Project Lama</div>
            <div class="text-secondary" style="font-size:0.72rem;">Folder <code>Documents/Lukris</code> terdeteksi</div>
          </div>
        </div>
        <p class="small text-secondary mb-3" style="font-size:0.78rem;line-height:1.45;">
          Kami mendeteksi folder <strong>Documents/Lukris</strong> dari instalasi sebelumnya. Berikan izin akses folder ini <strong>1 kali</strong> agar semua project lama otomatis muncul kembali.
        </p>
        <div class="d-flex justify-content-end gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary px-3" id="btnAutoFolderLater" style="min-height:38px;">Nanti</button>
          <button type="button" class="btn btn-sm btn-warning text-dark fw-semibold px-3" id="btnAutoFolderGrant" style="min-height:38px;">
            <i class="bi bi-folder-check me-1"></i>Beri Izin Folder
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    const close = () => { try { wrap.remove(); } catch {} };
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.querySelector('#btnAutoFolderLater')?.addEventListener('click', close);
    wrap.querySelector('#btnAutoFolderGrant')?.addEventListener('click', () => {
      close();
      try { window.AndroidBridge?.requestLukrisFolderAccess?.(); } catch {}
    });
  }

  _bindKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const overlay = document.getElementById('lkSearchOverlay');
        if (overlay && !overlay.classList.contains('d-none')) {
          e.preventDefault();
          this.closeSearchOverlay();
          return;
        }
      }
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        this.openSearchOverlay();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        this.createAndOpenProjectDirect('video');
      }
    });
  }
}

let _lukrisBooted = false;
function bootLukrisHome() {
  if (_lukrisBooted) return;
  _lukrisBooted = true;
  try {
    const app = new LukrisHomeApp();
    window.__lukrisHome = app;
    app.init().catch((err) => {
      console.error('LukrisHomeApp init failed:', err);
    });
  } catch (err) {
    console.error('LukrisHomeApp bootstrap failed:', err);
  }
}

if (typeof document !== 'undefined' && document.readyState !== 'loading') {
  bootLukrisHome();
} else {
  window.addEventListener('DOMContentLoaded', bootLukrisHome);
}
