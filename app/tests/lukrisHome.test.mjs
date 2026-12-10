import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Minimal localStorage shim for Node unit tests
const memStore = new Map();
globalThis.localStorage = {
  get length() { return memStore.size; },
  key: (i) => Array.from(memStore.keys())[i] ?? null,
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => { memStore.set(k, String(v)); },
  removeItem: (k) => { memStore.delete(k); },
  clear: () => { memStore.clear(); }
};

import { CoreEngine, formatDurationCompact, formatResolutionLabel } from '../src/main/assets/www/js/home/coreEngine.js';
import { ProjectManager } from '../src/main/assets/www/js/home/projectManager.js';
import { AssetMetadataManager } from '../src/main/assets/www/js/home/assetMetadataManager.js';

test('Home Screen isolation: no heavy Video/Audio/Rendering engine imports on Home modules', () => {
  const homeDir = path.resolve('app/src/main/assets/www/js/home');
  const forbidden = [
    'audioEngine.js',
    'rendererEngine.js',
    'exportEngine.js',
    'timelineEngine.js',
    'trackerEngine.js',
    'stabilizerEngine.js',
    'bgRemovalEngine.js',
    'colorMatchEngine.js',
    'keyframeEngine.js'
  ];

  const walk = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out;
  };

  for (const file of walk(homeDir)) {
    const src = fs.readFileSync(file, 'utf8');
    for (const eng of forbidden) {
      assert.ok(!src.includes(eng), `Home file ${file} must not import ${eng}`);
    }
  }
});

test('CoreEngine starts with zero dummy notifications/downloads and manages settings, profile, and formatters', () => {
  memStore.clear();
  localStorage.setItem('lukris_notifications_v1', JSON.stringify([{ id: 'notif_welcome', unread: true }]));
  localStorage.setItem('lukris_downloads_v1', JSON.stringify([{ id: 'dl_cinema_lut', name: 'Dummy' }]));

  const core = new CoreEngine();
  assert.equal(core.notifications.length, 0);
  assert.equal(core.downloads.length, 0);
  assert.equal(core.getUnreadNotificationsCount(), 0);

  assert.equal(core.settings.appearance.theme, 'dark');
  core.updateSettings({ appearance: { theme: 'light', compactSidebar: true }, general: { defaultFps: 60 } });
  assert.equal(core.settings.appearance.theme, 'light');
  assert.equal(core.settings.general.defaultFps, 60);

  core.updateProfile({ name: 'Lukris Editor' });
  assert.equal(core.profile.initials, 'LE');

  assert.equal(formatDurationCompact(75), '01:15');
  assert.equal(formatResolutionLabel(1920, 1080), '1920×1080');
});

test('ProjectManager starts empty with zero dummy projects, purges legacy demos, and supports full CRUD', async () => {
  memStore.clear();
  localStorage.setItem('lukris_projects_meta_v1', JSON.stringify([
    { id: 'old_demo_1', name: 'Neon Cyber Reel 2026' },
    { id: 'old_demo_2', name: 'LUKRIS Demo' }
  ]));

  const pm = new ProjectManager();
  await pm.init();

  const initialCounts = pm.getCounts();
  assert.equal(initialCounts.all, 0);
  assert.equal(initialCounts.favorites, 0);
  assert.equal(initialCounts.trash, 0);

  const created = await pm.createProject({
    name: 'Alpha Commercial',
    projectType: 'video',
    width: 1920,
    height: 1080,
    fps: 60,
    durationSec: 20
  });
  const createdImg = await pm.createProject({
    name: 'Zeta Poster',
    projectType: 'image',
    width: 1080,
    height: 1350,
    fps: 30,
    durationSec: 6
  });
  assert.equal(pm.getCounts().all, 2);

  await pm.renameProject(created.id, 'Alpha Commercial Final');
  assert.equal(pm.getById(created.id).name, 'Alpha Commercial Final');

  const dup = await pm.duplicateProject(created.id);
  assert.ok(dup.name.includes('(Copy)'));
  assert.equal(pm.getCounts().all, 3);

  await pm.toggleFavorite(created.id);
  assert.equal(pm.getById(created.id).favorite, true);

  const imageOnly = pm.queryProjects({ filterType: 'image' });
  assert.equal(imageOnly.length, 1);
  assert.equal(imageOnly[0].id, createdImg.id);

  const sortedByName = pm.queryProjects({ sortBy: 'name' });
  assert.equal(sortedByName[0].name, 'Alpha Commercial Final');

  await pm.moveToTrash(dup.id);
  assert.equal(pm.getCounts().trash, 1);
  assert.equal(pm.getCounts().all, 2);

  await pm.restoreFromTrash(dup.id);
  assert.equal(pm.getCounts().trash, 0);

  await pm.moveToTrash(dup.id);
  await pm.emptyTrash();
  assert.equal(pm.getCounts().trash, 0);
  assert.equal(pm.getCounts().all, 2);
});

test('AssetMetadataManager exposes real catalog counts and lazy-loads previews without dummy items', async () => {
  const am = new AssetMetadataManager();
  const cats = am.getCategoriesSummary();
  assert.equal(cats.length, 8);
  assert.equal(cats.find((c) => c.id === 'music').count, 0);
  assert.equal(cats.find((c) => c.id === 'shapes').count, 4);
  assert.equal(cats.find((c) => c.id === 'fonts').count, 4);
  assert.equal(am.getTemplatesSummary().length, 3);
  assert.equal(am.getAiToolsSummary().length, 6);

  const fx = await am.loadCategoryItems('videoEffects');
  assert.equal(fx.length, 16);
  const sfx = await am.loadCategoryItems('soundEffects');
  assert.equal(sfx.length, 16);
  const music = await am.loadCategoryItems('music');
  assert.deepEqual(music, []);
  const shapes = await am.loadCategoryItems('shapes');
  assert.equal(shapes.length, 4);
});

test('Editor app.js starts with an empty timeline on first open (no LUKRIS Demo seed)', () => {
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');
  assert.ok(!appSrc.includes("createEmptyProject('LUKRIS Demo'"));
  assert.ok(!appSrc.includes("bgShape.name = 'Accent Card'"));
  assert.ok(!appSrc.includes("title.name = 'LUKRIS Title'"));
});

test('120 FPS is supported in ProjectManager, ExportEngine, timecode, and UI options', async () => {
  memStore.clear();
  const pm = new ProjectManager();
  await pm.init();
  const proj120 = await pm.createProject({ name: 'ProMotion 120', fps: 120, durationSec: 5 });
  assert.equal(proj120.fps, 120);
  assert.equal(proj120.durationFrames, 0);
  const { createEmptyProject } = await import('../src/main/assets/www/js/storage/projectStorage.js');
  const full120 = createEmptyProject('ProMotion 120', { fps: 120, durationSec: 5 });
  assert.equal(full120.durationFrames, 600);

  const { ExportEngine } = await import('../src/main/assets/www/js/export/exportEngine.js');
  const exp = new ExportEngine(null, null);
  assert.ok(exp.getBitrateMbps('high', '1080p', 120) > exp.getBitrateMbps('high', '1080p', 60));

  const editorHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/editor.html'), 'utf8');
  const indexHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/index.html'), 'utf8');
  assert.ok(editorHtml.includes('<option value="120">'));
  assert.ok(editorHtml.includes('data-fps-idx="3">90</button>'));
  assert.ok(editorHtml.includes('data-fps-idx="4">120</button>'));
  assert.ok(indexHtml.includes('<option value="120">'));
});

test('Dedicated CreditsPage renders Lukris copyright and is accessible via buttons', async () => {
  const { renderCreditsPage } = await import('../src/main/assets/www/js/home/pages/CreditsPage.js');
  const fakeEl = { innerHTML: '' };
  renderCreditsPage(fakeEl);
  assert.ok(fakeEl.innerHTML.includes('Dibuat oleh Lukris'));
  assert.ok(fakeEl.innerHTML.includes('&copy; 2026 Lukris'));
  assert.ok(fakeEl.innerHTML.includes('data-nav="home"'));

  const sidebarSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/sidebar/Sidebar.js'), 'utf8');
  const headerSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/header/TopHeader.js'), 'utf8');
  const homePageSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/pages/HomePage.js'), 'utf8');
  const homeModSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/homeModule.js'), 'utf8');

  assert.ok(sidebarSrc.includes('data-nav="credits"'));
  assert.ok(sidebarSrc.includes('./assets/lukris-logo.png'));
  assert.ok(headerSrc.includes('data-nav="credits"'));
  assert.ok(homePageSrc.includes('data-nav="credits"'));
  assert.ok(homeModSrc.includes("route === 'credits'"));

  const creditsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/pages/CreditsPage.js'), 'utf8');
  assert.ok(creditsSrc.includes('./assets/lukris-logo.png'));
  assert.ok(fs.existsSync(path.resolve('app/src/main/assets/www/assets/lukris-logo.png')));
});

test('Performance optimizations across Android WebView, Home CSS, RendererEngine, and TimelineView', () => {
  const mainAct = fs.readFileSync(path.resolve('app/src/main/java/com/example/MainActivity.kt'), 'utf8');
  const storageHelper = fs.readFileSync(path.resolve('app/src/main/java/com/example/MediaStorageHelper.kt'), 'utf8');
  const homeCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/lukris-home.css'), 'utf8');
  const studioCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/studio.css'), 'utf8');
  const rendererSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/engine/rendererEngine.js'), 'utf8');
  const timelineSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/ui/timelineView.js'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');

  assert.ok(mainAct.includes('override fun onTrimMemory'));
  assert.ok(mainAct.includes('LAYER_TYPE_HARDWARE'));
  assert.ok(mainAct.includes('RENDERER_PRIORITY_IMPORTANT'));
  assert.ok(storageHelper.includes('public, max-age=86400'));
  assert.ok(homeCss.includes('content-visibility: auto'));
  assert.ok(!studioCss.includes('will-change: left, width, transform;'));
  assert.ok(rendererSrc.includes('handleMemoryPressure('));
  assert.ok(rendererSrc.includes('desynchronized: !antialias'));
  assert.ok(timelineSrc.includes('this._scrollRafId'));
  assert.ok(appSrc.includes('onMemoryTrim:'));
  assert.ok(appSrc.includes("addEventListener('pagehide'"));

  const indexHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/index.html'), 'utf8');
  const editorHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/editor.html'), 'utf8');
  const gifSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/utils/gifDecoder.js'), 'utf8');
  const proguardSrc = fs.readFileSync(path.resolve('app/proguard-rules.pro'), 'utf8');

  assert.ok(indexHtml.includes('rel="modulepreload"'));
  assert.ok(editorHtml.includes('rel="modulepreload"'));
  assert.ok(!studioCss.includes('backdrop-filter'));
  assert.ok(gifSrc.includes('willReadFrequently: true'));
  assert.ok(storageHelper.includes('BufferedInputStream'));
  assert.ok(proguardSrc.includes('@android.webkit.JavascriptInterface'));
});

test('Safe Clear Cache button exists in Home & Editor Settings and clears temporary cache without deleting saved assets', async () => {
  memStore.clear();
  localStorage.setItem('lukris_projects_meta_v1', JSON.stringify([{ id: 'proj_keep', name: 'Important Project' }]));
  localStorage.setItem('lukris_tmp_preview_1', 'temp-preview-data');
  localStorage.setItem('mf_tmp_frame_buf', 'temp-frame-data');

  let nativeArgSeen = null;
  globalThis.window = {
    AndroidBridge: {
      clearTempCache(arg) {
        nativeArgSeen = arg;
        return JSON.stringify({ deletedCount: 3, freedBytes: 4096 });
      }
    }
  };

  const { ProjectStorage } = await import('../src/main/assets/www/js/storage/projectStorage.js');
  const res = await ProjectStorage.clearSafeTempCache();
  assert.equal(localStorage.getItem('lukris_tmp_preview_1'), null);
  assert.equal(localStorage.getItem('mf_tmp_frame_buf'), null);
  assert.ok(localStorage.getItem('lukris_projects_meta_v1')?.includes('Important Project'));
  assert.equal(nativeArgSeen, '__SKIP_MEDIA__');
  assert.ok(res.deletedCount >= 5);
  assert.ok(res.freedBytes >= 4096);
  delete globalThis.window;

  const dialogsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/dialogs/Dialogs.js'), 'utf8');
  const editorHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/editor.html'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');
  const mainAct = fs.readFileSync(path.resolve('app/src/main/java/com/example/MainActivity.kt'), 'utf8');
  const storageHelper = fs.readFileSync(path.resolve('app/src/main/java/com/example/MediaStorageHelper.kt'), 'utf8');

  assert.ok(dialogsSrc.includes('ProjectStorage.clearSafeTempCache()'));
  assert.ok(!dialogsSrc.includes("cleanupUnusedNativeFiles('[]')"));
  assert.ok(dialogsSrc.includes('btnClearAssetCache'));
  assert.ok(dialogsSrc.includes('btnGeneralClearCache'));
  assert.ok(editorHtml.includes('id="btnSettingsClearCache"'));
  assert.ok(appSrc.includes('clearTemporaryCacheSafely('));
  assert.ok(mainAct.includes('fun clearTempCache('));
  assert.ok(storageHelper.includes('fun clearTempCache('));
});

test('Draggable horizontal divider separates preview canvas and timeline in editor', () => {
  const editorHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/editor.html'), 'utf8');
  const studioCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/studio.css'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');

  const previewIdx = editorHtml.indexOf('class="mf-preview-section');
  const resizerIdx = editorHtml.indexOf('id="previewTimelineResizer"');
  const transportIdx = editorHtml.indexOf('class="mf-transport-bar');
  const timelineIdx = editorHtml.indexOf('class="mf-timeline-wrapper');

  assert.ok(previewIdx > 0 && resizerIdx > previewIdx && transportIdx > resizerIdx && timelineIdx > transportIdx);
  assert.ok(studioCss.includes('.mf-split-resizer'));
  assert.ok(studioCss.includes('cursor: ns-resize'));
  assert.ok(studioCss.includes('touch-action: none'));
  assert.ok(studioCss.includes('.mf-preview-section.is-fullview + .mf-split-resizer'));
  assert.ok(appSrc.includes('initPreviewTimelineResizer()'));
  assert.ok(appSrc.includes('mf_preview_split_height'));
});

test('Timeline provides direct Pisah Audio buttons on selected video clips, bottom toolbar, and track wheel menu', () => {
  const studioCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/studio.css'), 'utf8');
  const timelineSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/ui/timelineView.js'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');

  assert.ok(studioCss.includes('.mf-clip-detach-btn'));
  assert.ok(timelineSrc.includes("detachBtn.className = 'mf-clip-detach-btn'"));
  assert.ok(timelineSrc.includes('this.cb.onDetachAudio?.('));
  assert.ok(appSrc.includes('onDetachAudio: (id) => this.detachAudioFromSelected(id)'));
  assert.ok(appSrc.includes('detachAudioFromSelected(targetLayerId = null)'));
  assert.ok(appSrc.includes("'Pisah Audio', () => this.detachAudioFromSelected()"));
});

test('App launches to Home menu first and Editor requires an explicitly selected or created project', () => {
  const storageHelper = fs.readFileSync(path.resolve('app/src/main/java/com/example/MediaStorageHelper.kt'), 'utf8');
  const mainAct = fs.readFileSync(path.resolve('app/src/main/java/com/example/MainActivity.kt'), 'utf8');
  const editorHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/editor.html'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');
  const homeModSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/homeModule.js'), 'utf8');
  const creditsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/pages/CreditsPage.js'), 'utf8');
  const homePageSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/pages/HomePage.js'), 'utf8');
  const cardSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/projects/ProjectCard.js'), 'utf8');

  assert.ok(storageHelper.includes('const val BASE_URL = "https://$APP_HOST/index.html"'));
  assert.ok(mainAct.includes('loadUrl(MediaStorageHelper.BASE_URL)'));

  // Editor entry guards (both early HTML script & app.js init)
  assert.ok(editorHtml.includes("if (!params.get('projectId') && !params.get('new'))"));
  assert.ok(editorHtml.includes("window.location.replace('./index.html')"));
  assert.ok(appSrc.includes("window.location.replace('./index.html')"));
  assert.ok(!appSrc.includes('deserializeProject(activeProjects[0])'));

  // All transitions from Home/Credits into Editor go via a real projectId
  assert.ok(!creditsSrc.includes('href="./editor.html"'));
  assert.ok(!homeModSrc.includes("'./editor.html?importMedia=1'"));
  assert.ok(!homeModSrc.includes('`./editor.html?aiTool='));
  assert.ok(homeModSrc.includes("addEventListener('pageshow'"));

  // Home page surfaces Pilih Project prominently before Quick Create and cards have Buka button
  assert.ok(homePageSrc.indexOf('lkRecentProjectsContainer') < homePageSrc.indexOf('renderQuickCreate()'));
  assert.ok(cardSrc.includes('class="lk-open-proj-btn"'));

  // Search box is moved out of TopHeader and placed above Pilih Project
  const topHeaderSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/header/TopHeader.js'), 'utf8');
  const controlsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/projects/ProjectControls.js'), 'utf8');
  assert.equal(topHeaderSrc.includes('lk-search-wrap'), false);
  assert.equal(topHeaderSrc.includes('inpHeaderSearch'), false);
  assert.ok(controlsSrc.includes('renderProjectSearchBar'));
  assert.ok(homePageSrc.indexOf('renderProjectSearchBar') < homePageSrc.indexOf('renderProjectControls'));
});

test('Home Settings & CoreEngine support switching playerEngine between native_gpu and webview with GPU toggle', () => {
  memStore.clear();
  const core = new CoreEngine();
  assert.equal(core.settings.performance.playerEngine, 'native_gpu');
  assert.equal(core.settings.performance.hardwareAccel, true);

  core.updateSettings({ performance: { playerEngine: 'webview', hardwareAccel: false } });
  const reloaded = new CoreEngine();
  assert.equal(reloaded.settings.performance.playerEngine, 'webview');
  assert.equal(reloaded.settings.performance.hardwareAccel, false);

  const dialogsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/dialogs/Dialogs.js'), 'utf8');
  assert.ok(dialogsSrc.includes('Performance Mode'));
  assert.ok(dialogsSrc.includes('Native GPU'));
  assert.ok(dialogsSrc.includes('Webview Rendering'));
  assert.ok(dialogsSrc.includes('data-perf-toggle="native_gpu"'));
  assert.ok(dialogsSrc.includes('data-perf-toggle="webview"'));
  assert.ok(dialogsSrc.includes('id="selHomePlayerEngine"'));
  assert.ok(dialogsSrc.includes('data-setting="performance.playerEngine"'));
  assert.ok(dialogsSrc.includes('value="native_gpu"'));
  assert.ok(dialogsSrc.includes('value="webview"'));
  assert.ok(dialogsSrc.includes('getNativePlayerCapabilities'));
  assert.ok(dialogsSrc.includes('Native GPU Recommended'));
  assert.ok(dialogsSrc.includes('Webview Recommended'));
});

test('Home project grid displays 2 compact cards per row with 3-dot CRUD and rename menu', async () => {
  const cardSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/projects/ProjectCard.js'), 'utf8');
  const listSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/projects/ProjectList.js'), 'utf8');
  const homeCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/lukris-home.css'), 'utf8');
  const homeModSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/homeModule.js'), 'utf8');
  const dialogsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/dialogs/Dialogs.js'), 'utf8');

  // 2 projects per row on mobile, compact gutters
  assert.ok(cardSrc.includes('col-6 col-md-4 col-xl-3'));
  assert.ok(listSrc.includes('row g-2 g-md-3'));

  // Compact thumbnail & non-clipping card so 3-dot dropdown is never cut off
  assert.ok(homeCss.includes('aspect-ratio: 16 / 10;'));
  assert.ok(homeCss.includes('max-height: 108px;'));
  assert.ok(homeCss.includes('.lk-project-card.is-menu-open'));
  assert.ok(homeCss.includes('overflow: visible;'));

  // 3-dot CRUD + Rename actions
  assert.ok(cardSrc.includes('class="lk-dots-btn"'));
  assert.ok(cardSrc.includes('bi-three-dots-vertical'));
  assert.ok(cardSrc.includes('data-bs-toggle="dropdown"'));
  for (const act of ['open', 'rename', 'duplicate', 'favorite', 'folder', 'delete', 'restore', 'delete-forever']) {
    assert.ok(cardSrc.includes(`data-proj-act="${act}"`), `Missing menu action: ${act}`);
  }
  assert.ok(homeModSrc.includes('show.bs.dropdown'));
  assert.ok(dialogsSrc.includes('inpLkRenameName'));

  // Verify ProjectManager CRUD & rename operations
  memStore.clear();
  const pm = new ProjectManager();
  await pm.init();
  const created = await pm.createProject({ name: 'Project Awal', width: 1080, height: 1920 });
  assert.equal(pm.getById(created.id)?.name, 'Project Awal');

  await pm.renameProject(created.id, 'Project Baru');
  assert.equal(pm.getById(created.id)?.name, 'Project Baru');

  const dup = await pm.duplicateProject(created.id);
  assert.ok(dup && dup.name === 'Project Baru (Copy)');

  await pm.toggleFavorite(created.id);
  assert.equal(pm.getById(created.id)?.favorite, true);

  await pm.moveToTrash(created.id);
  assert.ok(pm.getById(created.id)?.deletedAt);
  await pm.restoreFromTrash(created.id);
  assert.equal(pm.getById(created.id)?.deletedAt, null);

  await pm.deletePermanently(dup.id);
  assert.equal(pm.getById(dup.id), null);
});

test('Home menu shows loading spinner pill during heavy project/media/trash/template actions', () => {
  const indexHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/index.html'), 'utf8');
  const homeCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/lukris-home.css'), 'utf8');
  const homeModSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/homeModule.js'), 'utf8');

  assert.ok(indexHtml.includes('id="lkHomeLoadingPill"'));
  assert.ok(indexHtml.includes('id="lkHomeLoadingText"'));
  assert.ok(homeCss.includes('.lk-home-loading-pill'));
  assert.ok(homeModSrc.includes('async withLoading('));
  assert.ok((homeModSrc.match(/withLoading\(/g) || []).length >= 9);
});

test('Home hero removes Semua Project/Templates, empty state replaces New Project button with guidance text, and editor toolbar rearranges Home/Folder/SaveDot/Settings', async () => {
  const { renderHeroSection } = await import('../src/main/assets/www/js/home/components/dashboard/HeroSection.js');
  const { renderProjectEmptyState } = await import('../src/main/assets/www/js/home/components/projects/ProjectList.js');

  const heroHtml = renderHeroSection();
  assert.ok(heroHtml.includes('id="btnHeroNewProject"'));
  assert.ok(heroHtml.includes('Buat Project Baru'));
  assert.equal(heroHtml.includes('id="btnHeroBrowseProjects"'), false);
  assert.equal(heroHtml.includes('Semua Project'), false);
  assert.equal(heroHtml.includes('id="btnHeroExploreTemplates"'), false);
  assert.equal(heroHtml.includes('>Templates<'), false);

  const emptyHtml = renderProjectEmptyState({ isTrash: false, favoritesOnly: false, hasSearch: false });
  assert.equal(emptyHtml.includes('data-action="open-new-project"'), false);
  assert.ok(emptyHtml.includes('Silakan klik <strong>Buat Project Baru</strong>'));

  const editorHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/editor.html'), 'utf8');
  const headerStart = editorHtml.indexOf('<header class="mf-toolbar');
  const headerEnd = editorHtml.indexOf('</header>', headerStart);
  const toolbar = editorHtml.slice(headerStart, headerEnd);

  assert.equal(toolbar.includes('id="btnProjects"'), false);
  assert.equal(toolbar.includes('bi-house-door-fill'), false);

  const idxGoHome = toolbar.indexOf('id="btnGoHome"');
  const idxArrowLeft = toolbar.indexOf('bi-arrow-left', idxGoHome);
  const idxSaveDot = toolbar.indexOf('id="badgeSaveState"');
  const idxTitleBtn = toolbar.indexOf('id="btnRenameQuick"');
  const idxMode2d3d = toolbar.indexOf('id="btnToolbarToolsDropdown"');
  const idxSettings = toolbar.indexOf('id="btnProjectSettings"');
  const idxExport = toolbar.indexOf('id="btnOpenExport"');

  assert.ok(idxGoHome > -1 && idxArrowLeft > idxGoHome && idxArrowLeft < idxSaveDot);
  assert.ok(idxSaveDot > idxGoHome && idxSaveDot < idxTitleBtn, 'Save indicator lamp should be on the left of project title');
  assert.ok(idxSettings > idxMode2d3d && idxSettings < idxExport, 'Settings gear icon should be on the right of 2D/3D mode button');

  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');
  assert.equal(appSrc.includes("document.getElementById('btnProjects').onclick"), false);
});

test('Default home empty state displays Belum ada proyek without the removed English subtitle', async () => {
  const { renderProjectEmptyState } = await import('../src/main/assets/www/js/home/components/projects/ProjectList.js');
  const html = renderProjectEmptyState({ isTrash: false, favoritesOnly: false, hasSearch: false });

  assert.ok(html.includes('Belum ada proyek'));
  assert.equal(html.includes('No projects yet'), false);
  assert.equal(html.includes('Start your first video, image design, or motion canvas in seconds.'), false);
  assert.ok(html.includes('Silakan klik <strong>Buat Project Baru</strong>'));
});

test('Home Appearance settings & CoreEngine support all 8 studio theme color palettes', async () => {
  memStore.clear();
  const { THEME_PALETTES, THEME_PALETTE_IDS, normalizeThemePalette } = await import('../src/main/assets/www/js/utils/themePalettes.js');
  const expectedIds = [
    'lime',
    'purple_night',
    'crimson_edge',
    'indigo_shadow',
    'magenta_dream',
    'royal_shadow',
    'cyan_classic',
    'emerald_black'
  ];
  assert.deepEqual(THEME_PALETTE_IDS, expectedIds);
  assert.equal(THEME_PALETTES.length, 8);
  assert.equal(normalizeThemePalette('indigo'), 'indigo_shadow');
  assert.equal(normalizeThemePalette('cyan'), 'cyan_classic');
  assert.equal(normalizeThemePalette('emerald'), 'emerald_black');

  const core = new CoreEngine();
  assert.equal(core.settings.appearance.accentColor, 'lime');
  for (const id of expectedIds) {
    core.updateSettings({ appearance: { accentColor: id } });
    const reloaded = new CoreEngine();
    assert.equal(reloaded.settings.appearance.accentColor, id);
    assert.equal(localStorage.getItem('mf_theme_palette'), id);
  }

  const dialogsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/dialogs/Dialogs.js'), 'utf8');
  const tokensCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/lukris-tokens.css'), 'utf8');
  const indexHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/index.html'), 'utf8');
  assert.ok(dialogsSrc.includes('lk-theme-palette-grid') && dialogsSrc.includes('data-set-accent='));
  assert.ok(indexHtml.includes('data-lk-accent') && indexHtml.includes('mf_theme_palette'));
  for (const id of expectedIds.slice(1)) {
    assert.ok(tokensCss.includes(`html[data-lk-accent="${id}"]`), `Dark palette rule missing for ${id}`);
    assert.ok(tokensCss.includes(`html.lk-theme-light[data-lk-accent="${id}"]`), `Light Home palette rule missing for ${id}`);
  }
});

test('TopHeader removes subtitle under Welcome back! and prevents profile avatar clipping on narrow screens', async () => {
  const { renderTopHeader } = await import('../src/main/assets/www/js/home/components/header/TopHeader.js');
  const container = { innerHTML: '' };
  renderTopHeader(container, {
    searchQuery: '',
    unreadCount: 0,
    notifications: [],
    profile: { name: 'Lukris User', email: 'local', initials: 'LU', avatarColor: '#a3ff12' }
  });

  assert.ok(container.innerHTML.includes('Welcome back!'));
  assert.equal(container.innerHTML.includes('What would you like to create today?'), false);
  assert.equal(container.innerHTML.includes('lk-subtitle'), false);
  assert.ok(container.innerHTML.includes('id="btnUserAvatar"'));
  assert.ok(container.innerHTML.includes('lk-header-title-row d-flex align-items-center justify-content-between gap-2 w-100 min-w-0'));
  assert.ok(container.innerHTML.includes('lk-header-actions d-flex align-items-center gap-2 flex-shrink-0'));

  const homeCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/lukris-home.css'), 'utf8');
  assert.ok(homeCss.includes('.lk-header-title-row'));
  assert.ok(homeCss.includes('max-width: 100%;'));
  assert.ok(homeCss.includes('min-width: 0;'));
});

test('Home menu provides Import Project button and imports JSON projects cleanly', async () => {
  const { renderHeroSection } = await import('../src/main/assets/www/js/home/components/dashboard/HeroSection.js');
  const { renderProjectsPage } = await import('../src/main/assets/www/js/home/pages/ProjectsPage.js');
  const heroHtml = renderHeroSection();
  assert.ok(heroHtml.includes('id="btnHeroImportProject"'));
  assert.ok(heroHtml.includes('data-action="import-project"'));
  assert.ok(heroHtml.includes('Import Project'));

  const projContainer = {
    innerHTML: '',
    querySelector: () => ({ innerHTML: '' })
  };
  renderProjectsPage(projContainer, {
    projects: [],
    viewMode: 'grid',
    sortBy: 'updatedAt',
    filterType: 'all',
    favoritesOnly: false,
    searchQuery: '',
    lazyThumbnails: true,
    mode: 'projects'
  });
  assert.ok(projContainer.innerHTML.includes('id="btnProjectsImportProject"'));
  assert.ok(projContainer.innerHTML.includes('data-action="import-project"'));

  const indexHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/index.html'), 'utf8');
  const homeModSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/homeModule.js'), 'utf8');
  assert.ok(indexHtml.includes('id="inpLkImportProjectJson"'));
  assert.ok(homeModSrc.includes("case 'import-project':"));
  assert.ok(homeModSrc.includes('triggerProjectImport()'));
  assert.ok(homeModSrc.includes('onProjectJsonImported:'));

  memStore.clear();
  const pm = new ProjectManager();
  await pm.init();
  const existing = await pm.createProject({ name: 'Existing Project' });
  const importedJson = JSON.stringify({
    id: existing.id,
    name: 'Imported Reel',
    width: 1080,
    height: 1920,
    fps: 60,
    layers: [{ id: 'lyr_1', type: 'text', startFrame: 0, endFrame: 120 }],
    deletedAt: 123456
  });

  const importedMeta = await pm.importProjectFromJson(importedJson);
  assert.equal(importedMeta.name, 'Imported Reel');
  assert.notEqual(importedMeta.id, existing.id);
  assert.equal(importedMeta.deletedAt, null);
  assert.equal(importedMeta.layerCount, 1);
  assert.equal(pm.getCounts().all, 2);
});

test('Auto Documents/Lukris folder sync restores projects, removes manual folder UI, and wires zero-duplication missing media detection & Temukan File', async () => {
  const { ProjectStorage } = await import('../src/main/assets/www/js/storage/projectStorage.js');
  const { renderHomePage } = await import('../src/main/assets/www/js/home/pages/HomePage.js');
  const dialogsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/components/dialogs/Dialogs.js'), 'utf8');

  // 1) Simulate fresh install (empty localStorage & new ProjectManager)
  memStore.clear();
  const pm = new ProjectManager();
  await pm.init();
  assert.equal(pm.getCounts().all, 0);

  const extProj1 = {
    id: 'proj_old_1',
    name: 'Project Lama 1080p',
    width: 1920,
    height: 1080,
    fps: 60,
    updatedAt: 2000,
    layers: [{ id: 'l1', type: 'video', mediaId: 'med_1', fileName: 'clip.mp4', startFrame: 0, endFrame: 120 }],
    mediaRefs: [{
      id: 'med_1',
      name: 'clip.mp4',
      fileName: 'clip.mp4',
      type: 'video',
      sourceUri: 'content://com.android.externalstorage.documents/document/primary%3AMovies%2Fclip.mp4',
      sourcePath: '/storage/emulated/0/Movies/clip.mp4',
      displayPath: 'Movies/clip.mp4',
      sizeBytes: 4096000,
      fileFingerprint: 'v1:4096000:abcdef'
    }]
  };
  const extProj2 = {
    id: 'proj_old_2',
    name: 'Project Lama Poster',
    width: 1080,
    height: 1350,
    fps: 60,
    updatedAt: 1500,
    layers: []
  };

  const syncRes1 = await pm.reconcileExternalSync({
    folderPresent: true,
    folderLabel: 'Documents/Lukris',
    source: 'documents_lukris',
    externalIds: ['proj_old_1', 'proj_old_2'],
    projects: [extProj1, extProj2]
  });

  assert.equal(syncRes1.restoredCount, 2);
  assert.equal(pm.getCounts().all, 2);
  assert.equal(pm.getById('proj_old_1')?.externalFolderUri, 'Documents/Lukris');

  // 2) Create a new unsynced local project, then simulate deleting proj_old_2 from Documents/Lukris
  const localUnsynced = await pm.createProject({ name: 'Baru Lokal' });
  const syncRes2 = await pm.reconcileExternalSync({
    folderPresent: true,
    folderLabel: 'Documents/Lukris',
    source: 'documents_lukris',
    externalIds: ['proj_old_1'],
    projects: [extProj1]
  });

  assert.equal(syncRes2.removedCount, 1);
  assert.equal(pm.getById('proj_old_2'), null);
  assert.ok(pm.getById('proj_old_1'));
  assert.ok(syncRes2.pendingUploadIds.includes(localUnsynced.id));
  const savedExt1 = await ProjectStorage.getProject('proj_old_1');
  assert.equal(savedExt1?.mediaRefs?.[0]?.fileFingerprint, 'v1:4096000:abcdef');

  // 3) Manual backup/restore UI & folder sync banner are completely removed
  const fakeHomeEl = { innerHTML: '', querySelector: () => ({ innerHTML: '' }) };
  renderHomePage(fakeHomeEl, {
    recentProjects: [],
    totalRecentCount: 0,
    viewMode: 'grid',
    sortBy: 'updatedAt',
    filterType: 'all',
    favoritesOnly: false,
    searchQuery: '',
    lazyThumbnails: true,
    libraryCategories: [],
    activeLibraryCategory: null,
    libraryPreviewItems: null,
    loadingLibraryCategory: null,
    templates: [],
    aiTools: []
  });
  assert.equal(fakeHomeEl.innerHTML.includes('id="lkFolderSyncBanner"'), false);
  assert.equal(dialogsSrc.includes('Folder Backup &amp; Pulihkan Project'), false);
  assert.equal(dialogsSrc.includes('btnSettingPickFolder'), false);

  // 4) Verify Android Manifest, auto Documents/Lukris helper, zero-duplication SAF, and Temukan File UI
  const manifest = fs.readFileSync(path.resolve('app/src/main/AndroidManifest.xml'), 'utf8');
  const syncHelper = fs.readFileSync(path.resolve('app/src/main/java/com/example/ProjectFolderSyncHelper.kt'), 'utf8');
  const mediaHelper = fs.readFileSync(path.resolve('app/src/main/java/com/example/MediaStorageHelper.kt'), 'utf8');
  const mainAct = fs.readFileSync(path.resolve('app/src/main/java/com/example/MainActivity.kt'), 'utf8');
  const editorHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/editor.html'), 'utf8');
  const panelsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/ui/panels.js'), 'utf8');
  const timelineSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/ui/timelineView.js'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');

  assert.ok(manifest.includes('android:hasFragileUserData="true"'));
  assert.equal(manifest.includes('MANAGE_EXTERNAL_STORAGE'), false);
  assert.ok(syncHelper.includes('ensureLukrisFolderExists'));
  assert.ok(syncHelper.includes('Documents/Lukris'));
  assert.ok(syncHelper.includes('scanAndRestoreExternalProjects'));
  assert.equal(mainAct.includes('OpenDocumentTree()'), false);
  assert.equal(mainAct.includes('fun pickProjectStorageFolder('), false);
  assert.ok(mainAct.includes('OpenMultipleDocuments()'));
  assert.ok(mainAct.includes('fun relocateMissingMedia('));
  assert.ok(mediaHelper.includes('fun checkMediaAvailabilityJson('));
  assert.ok(mediaHelper.includes('fun probeAndCompareRelocatedUri('));
  assert.ok(mediaHelper.includes('fun openResolvedMedia('));
  assert.ok(editorHtml.includes('id="mfMissingMediaBanner"'));
  assert.ok(editorHtml.includes('id="modalRelocateMediaResult"'));
  assert.ok(panelsSrc.includes('data-act="relocate"'));
  assert.ok(timelineSrc.includes('is-media-missing'));
  assert.ok(appSrc.includes('startRelocateMissingMedia('));
  assert.ok(appSrc.includes('_syncMediaAvailability('));
});

test('Auto-FPS matching preserves defaultFps 60 fallback in homeModule and wires applyAutoFpsFromVideo before clip creation in app.js', () => {
  const homeModSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/homeModule.js'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');

  assert.ok(homeModSrc.includes('matchedHomeFps > 0 ? matchedHomeFps : (this.core.settings.general.defaultFps || 60)'));
  assert.ok(appSrc.includes('TimelineEngine.shouldAutoMatchFirstVideoFps('));
  assert.ok(appSrc.includes('TimelineEngine.applyAutoFpsFromVideo('));
  assert.ok(appSrc.includes('this.project.settings.fpsLockedByUser = true'));
});

test('Downloaded audio items with appassets URLs bypass network fetch and CreditsPage lists audio API credits', async () => {
  const { OpenverseAudioController } = await import('../src/main/assets/www/js/engine/openverseAudio.js');
  const { renderCreditsPage } = await import('../src/main/assets/www/js/home/pages/CreditsPage.js');

  const ctrl = new OpenverseAudioController({});
  assert.equal(ctrl.catalog.musik.query, '');
  assert.equal(ctrl.catalog.effect.query, '');

  const localDownloadedItem = {
    id: 'ov_musik_abc123',
    openverseId: 'abc123',
    title: 'Sample Beat',
    folderPath: 'Documents/Lukris/Audio/Musik',
    url: 'https://appassets.androidplatform.net/media/ov_musik_abc123.mp3',
    downloaded: true
  };
  const dlRes = await ctrl.ensureTrackDownloaded(localDownloadedItem, 'musik');
  assert.equal(dlRes.ok, true);
  assert.equal(dlRes.alreadyDownloaded, true);
  assert.equal(dlRes.mediaItem.id, 'ov_musik_abc123');

  const el = { innerHTML: '' };
  renderCreditsPage(el);
  assert.ok(el.innerHTML.includes('Openverse Audio API'));
  assert.ok(el.innerHTML.includes('Lots of Sounds'));

  const studioCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/studio.css'), 'utf8');
  const panelsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/ui/panels.js'), 'utf8');
  assert.ok(studioCss.includes('grid-template-columns: minmax(0, 1fr) 74px'));
  assert.ok(studioCss.includes('@keyframes mfAudioMarquee'));
  assert.ok(panelsSrc.includes('mf-ov-marquee-viewport'));
  assert.ok(panelsSrc.includes('_applyAudioMarquee'));
});

test('Animated Stickers integrate Google Noto Animated Emoji + Openverse GIF with 4-per-row eager animation and WebP/GIF decode', async () => {
  const { StickerLibraryController, formatNotoCategoryLabel } = await import('../src/main/assets/www/js/engine/stickerLibrary.js');
  const { detectAnimatedImageMime } = await import('../src/main/assets/www/js/utils/gifDecoder.js');
  const { renderCreditsPage } = await import('../src/main/assets/www/js/home/pages/CreditsPage.js');

  const webpSig = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const gifSig = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0]);
  assert.equal(detectAnimatedImageMime(webpSig, ''), 'image/webp');
  assert.equal(detectAnimatedImageMime(gifSig, ''), 'image/gif');
  assert.equal(detectAnimatedImageMime(new Uint8Array(0), 'https://example.org/emoji.webp?v=1'), 'image/webp');

  assert.equal(formatNotoCategoryLabel('smileys'), 'Emosi');

  const stk = new StickerLibraryController({});
  stk.noto.items = [
    { id: 'noto_1f600', name: 'Grinning', category: 'smileys', categories: ['smileys'], tags: 'happy smile', emoji: '😀' },
    { id: 'noto_1f525', name: 'Fire', category: 'travel_places', categories: ['travel_places'], tags: 'hot flame', emoji: '🔥' }
  ];
  stk.noto.category = 'smileys';
  assert.equal(stk.getFilteredNotoItems().length, 1);
  assert.equal(stk.getFilteredNotoItems()[0].id, 'noto_1f600');

  stk.noto.category = 'all';
  stk.noto.query = 'flame';
  assert.equal(stk.getFilteredNotoItems().length, 1);
  assert.equal(stk.getFilteredNotoItems()[0].id, 'noto_1f525');

  const el = { innerHTML: '' };
  renderCreditsPage(el);
  assert.ok(el.innerHTML.includes('Google Noto Emoji Animation'));
  assert.ok(el.innerHTML.includes('Openverse Images API'));

  const studioCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/studio.css'), 'utf8');
  const panelsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/ui/panels.js'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');

  assert.ok(studioCss.includes('.mf-sticker-grid-4'));
  assert.ok(studioCss.includes('grid-template-columns: repeat(4, minmax(0, 1fr))'));
  assert.ok(panelsSrc.includes('loading="eager"'));
  assert.ok(panelsSrc.includes('data-add-noto-sticker'));
  assert.ok(panelsSrc.includes('data-add-gif-sticker'));
  assert.ok(appSrc.includes('async insertAnimatedSticker('));
  assert.ok(appSrc.includes('onStickerBridgeResult'));
});

test('Video import and proxy progress report real stages and retain clear error reasons without looping at 100%', () => {
  const appSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/app.js'), 'utf8');
  const panelsSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/ui/panels.js'), 'utf8');
  const studioCss = fs.readFileSync(path.resolve('app/src/main/assets/www/css/studio.css'), 'utf8');
  const mainKt = fs.readFileSync(path.resolve('app/src/main/java/com/example/MainActivity.kt'), 'utf8');
  const proxyKt = fs.readFileSync(path.resolve('app/src/main/java/com/example/VideoProxyWorker.kt'), 'utf8');

  // Native importPickedUris must explicitly enqueue VideoProxyWorker and set proxyStatus
  assert.ok(mainKt.includes('videoProxyWorker.enqueue('));
  assert.ok(mainKt.includes('importedObj.put("proxyStatus", proxyStatus)'));
  assert.ok(mainKt.includes('onStageProgress = { stagePct, stageName ->'));

  // Proxy worker must return explicit status and capture exact failure messages
  assert.ok(proxyKt.includes('fun enqueue(job: ProxyJob): String'));
  assert.ok(proxyKt.includes('data class TranscodeOutcome'));
  assert.ok(proxyKt.includes('onProxyProgress(job.mediaId, 1)'));

  // JS state machine must prevent 100% spinner loop & retain detailed errors
  assert.ok(appSrc.includes("if (item.importStage === 'error') return false;"));
  assert.ok(appSrc.includes("const awaitingProxy = itemData.type === 'video' && (effectiveProxyStatus === 'queued' || effectiveProxyStatus === 'processing');"));
  assert.ok(appSrc.includes('25 + Math.round(rawProxyPct * 0.74)'));
  assert.ok(appSrc.includes('existing.importError = reason;'));
  assert.ok(appSrc.includes('item.proxyError = reason;'));
  assert.ok(appSrc.includes('staleProxy'));

  // UI must display clear Importing / Membuat proxy / error text and allow deleting errored items
  assert.ok(panelsSrc.includes("stageLabel = 'Importing...';"));
  assert.ok(panelsSrc.includes("stageLabel = item.proxyStatus === 'queued' ? 'Antrean proxy...' : 'Membuat proxy...';"));
  assert.ok(panelsSrc.includes('mf-media-loading-overlay is-error'));
  assert.ok(panelsSrc.includes('mf-media-error-line'));
  assert.ok(panelsSrc.includes('Proxy gagal:'));
  assert.ok(studioCss.includes('.mf-media-card.is-error'));
});

test('Sidebar includes UI New button and PhysicalUiPage wires bundled WebGPU module with lifecycle cleanup', async () => {
  const { renderSidebar } = await import('../src/main/assets/www/js/home/components/sidebar/Sidebar.js');
  const sidebarEl = { innerHTML: '' };
  renderSidebar(sidebarEl, {
    activeRoute: 'ui-new',
    counts: { all: 0, favorites: 0, trash: 0 },
    profile: { name: 'Lukris', plan: 'Studio', initials: 'LU' },
    collapsed: false
  });
  assert.ok(sidebarEl.innerHTML.includes('data-nav="ui-new"'));
  assert.ok(sidebarEl.innerHTML.includes('UI New'));

  const homeModSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/homeModule.js'), 'utf8');
  const pageSrc = fs.readFileSync(path.resolve('app/src/main/assets/www/js/home/pages/PhysicalUiPage.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.resolve('app/src/main/assets/www/index.html'), 'utf8');
  const rendererSrc = fs.readFileSync(path.resolve('physical-ui/renderer.ts'), 'utf8');

  assert.ok(homeModSrc.includes("'ui-new'"));
  assert.ok(homeModSrc.includes('_teardownActivePage()'));
  assert.ok(homeModSrc.includes("addEventListener('pagehide'"));
  assert.ok(pageSrc.includes('mountPhysicalUi'));
  assert.ok(pageSrc.includes('handle?.unmount?.()'));
  assert.ok(indexHtml.includes('./vendor/physical-ui/physical-ui.bundle.css'));
  assert.ok(rendererSrc.includes('dc?.destroy()'));
  assert.ok(rendererSrc.includes('gpu?.dispose()'));
  assert.ok(fs.existsSync(path.resolve('app/src/main/assets/www/vendor/physical-ui/physical-ui.bundle.js')));
  assert.ok(fs.existsSync(path.resolve('app/src/main/assets/www/vendor/physical-ui/physical-ui.bundle.css')));
});
