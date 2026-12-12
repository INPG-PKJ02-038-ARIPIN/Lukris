import { AudioEngine } from './engine/audioEngine.js';
import { OpenverseAudioController } from './engine/openverseAudio.js';
import { StickerLibraryController } from './engine/stickerLibrary.js';
import { PixabayLibraryController } from './engine/pixabayLibrary.js';
import {
  FONT_PRESETS,
  PIP_LAYOUT_PRESETS,
  SFX_PACK,
  TEXT_TEMPLATES,
  parseSrtOrLyrics,
  renderStickerPngDataUrl,
  resolveTextTemplate,
  synthesizeSfxWavDataUrl
} from './engine/capcutCatalog.js';
import { KEYFRAME_LANE_GROUPS, KeyframeEngine } from './engine/keyframeEngine.js';
import { GsapMotionEngine } from './engine/gsapEngine.js';
import { RendererEngine } from './engine/rendererEngine.js';
import { SharedThreeWorld } from './engine/threeWorldEngine.js';
import { StabilizerEngine } from './engine/stabilizerEngine.js';
import { TimelineEngine } from './engine/timelineEngine.js';
import { TrackerEngine } from './engine/trackerEngine.js';
import { ColorMatchEngine } from './engine/colorMatchEngine.js';
import { ExportEngine } from './export/exportEngine.js';
import { WasmBridge } from './engine/wasmBridge.js';
import {
  HistoryManager,
  ProjectStorage,
  createEmptyProject,
  deserializeProject,
  serializeProject
} from './storage/projectStorage.js';
import { PanelsUI } from './ui/panels.js';
import { TimelineView } from './ui/timelineView.js';
import {
  clamp,
  computeCoverFrameState,
  computeCoverSliderThumbDragValue,
  computePreviewCenterSnap,
  deepClone,
  formatBytes,
  formatTimecode,
  normalizeHexColor,
  normalizePreviewQuality,
  uid
} from './utils/math.js';
import { readFileAsObjectUrlChunked, readFileAsTextChunked } from './utils/chunkedFileReader.js';
import { Mat4 } from './utils/mat4.js';
import { TaskQueueManager } from './utils/taskQueue.js';
import {
  TelemetryLogStore,
  buildDiagnosticReportText,
  buildTelemetryDiagnosis,
  buildTelemetrySnapshotLogs
} from './utils/telemetryMonitor.js';
import {
  DEFAULT_THEME_PALETTE,
  getActiveDocumentAccentColors,
  getThemePaletteColors,
  getThemePaletteEntry,
  normalizeThemePalette
} from './utils/themePalettes.js';

const MF_RUNTIME_LOGS_MAX = 400;
const MF_SHARED_ACTIVITY_LOG_KEY = 'lukris_shared_activity_logs_v1';
const MIN_UNBOUNDED_ZOOM = 1e-6;
const _mfJsRuntimeLogs = [];
if (typeof window !== 'undefined') {
  window.LUKRIS_ENGINES = {
    gsap: GsapMotionEngine.gsap,
    CustomEase: GsapMotionEngine.CustomEase,
    THREE: SharedThreeWorld.THREE
  };
}

function pushMfRuntimeLog(category = 'lifecycle', level = 'info', message = '', source = 'JS') {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) return;
  const now = Date.now();
  const d = new Date(now);
  const pad = (n) => String(n).padStart(2, '0');
  const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  _mfJsRuntimeLogs.push({
    ts: now,
    time: timeStr,
    category: String(category || 'lifecycle'),
    level: String(level || 'info'),
    message: cleanMsg.slice(0, 420),
    source: String(source || 'JS')
  });
  if (_mfJsRuntimeLogs.length > MF_RUNTIME_LOGS_MAX) {
    _mfJsRuntimeLogs.splice(0, _mfJsRuntimeLogs.length - MF_RUNTIME_LOGS_MAX);
  }
  if (typeof window !== 'undefined' && (level === 'warn' || level === 'error')) {
    try {
      window.__mfApp?.scheduleHealthIndicatorRefresh?.();
    } catch {}
  }
}

if (typeof window !== 'undefined') {
  window.__mfRuntimeLogs = _mfJsRuntimeLogs;
  window.__mfPushRuntimeLog = pushMfRuntimeLog;
  if (!window.__mfConsoleHooked) {
    window.__mfConsoleHooked = true;
    const origWarn = console.warn?.bind(console);
    const origError = console.error?.bind(console);
    console.warn = (...args) => {
      try {
        pushMfRuntimeLog('webview', 'warn', args.map((a) => (typeof a === 'string' ? a : (a?.message || String(a)))).join(' '), 'console.warn');
      } catch {}
      return origWarn?.(...args);
    };
    console.error = (...args) => {
      try {
        pushMfRuntimeLog('error', 'error', args.map((a) => (typeof a === 'string' ? a : (a?.message || String(a)))).join(' '), 'console.error');
      } catch {}
      return origError?.(...args);
    };
    window.addEventListener('error', (ev) => {
      pushMfRuntimeLog('error', 'error', `${ev?.message || 'Script error'} (${ev?.filename || ''}:${ev?.lineno || 0})`, 'window.onerror');
    });
    window.addEventListener('unhandledrejection', (ev) => {
      const reason = ev?.reason?.message || String(ev?.reason || 'Unhandled promise rejection');
      pushMfRuntimeLog('error', 'error', reason, 'unhandledrejection');
    });
    pushMfRuntimeLog('lifecycle', 'info', 'Editor JS runtime siap', 'app.js');
  }
}

class MotionFlowApp {
  constructor() {
    this.project = createEmptyProject('Untitled Project');
    this.mediaItems = [];
    this.customFonts = [];
    this.mediaMap = new Map();
    this.selectedLayerId = null;
    this.selectedLayerIds = new Set();
    this.multiSelectMode = false;
    this.copiedLayers = [];
    this.shuttleRate = 0;
    this.importIntent = 'library';
    this.mediaPickerContext = null;
    this.currentFrame = 0;
    this.isPlaying = false;
    this.rafId = null;
    this.playToken = 0;
    this.lastTickMs = 0;
    this.autosaveTimer = null;
    this._saveSeq = 0;
    this._saveStateMode = 'saved';
    this._autosaveFailed = false;
    this._autosaveErrorMsg = '';
    this._healthMonitorTimer = null;
    this._healthColorCycleTimer = null;
    this._healthRefreshTimer = null;
    this._healthWarningCycleIdx = 0;
    this._healthWarningSig = '';
    this._activeHealthWarnings = [];
    this._lastMemoryTrimAtMs = 0;
    this._lastMemoryTrimLevel = 0;
    this._lastHealthTelemetryAtMs = 0;
    this._lastGlErrorBaseline = 0;
    this._lastGlErrorSeenAtMs = 0;
    this._lastAudioDropoutBaseline = 0;
    this._lastAudioDropoutAtMs = 0;
    this._lastSavedAtMs = null;
    if (typeof window !== 'undefined') window.__mfApp = this;
    this.copiedClipStyle = null;
    this.ttsStatusText = '';
    this._drawMode = 'doodle';
    this._cutoutTargetLayerId = null;
    this._cutoutSourceCanvas = null;
    this._templatePreview = null;
    this._mediaRafId = null;
    this.isPreviewFullview = false;
    this._fullviewResizeTimers = [];
    this._fullviewAutoHideTimer = null;
    this._fullviewControlsVisible = true;
    this._isFullviewSeeking = false;
    this._liveAutoRecRefreshTimer = null;
    this.isNativeGpuPreviewActive = false;
    this._nativeSceneOffloadActive = false;
    this._nativeFullOffload = false;
    this._nativeTexTokens = new Map();
    this._lastNativeViewportSig = '';
    this._previewResizeObserver = null;
    this._activePreviewEngineEffective = 'native_gpu';
    this.exportLocation = { uri: '', displayName: '', webHandle: null };
    this._bottomNavModeKey = null;
    this._bottomNavScrollByMode = new Map();
    this._settingsMonitorTimer = null;
    this._settingsMonitorHistory = [];
    this._activeSettingsTab = 'project';
    this._selectedTelemetryCard = null;
    this._lastTelemetrySnapshot = null;
    this._lastNativeSceneJsonSent = '';
    this._proxyWorkerStatus = null;
    this._telemetryLogStore = new TelemetryLogStore(100);
    this._loadedFontKeys = new Set();
    this.taskQueue = new TaskQueueManager((snap) => this.renderTaskQueueHud(snap));

    this.history = new HistoryManager(20, 4 * 1024 * 1024);
    this.audioEngine = new AudioEngine();
    this.renderer = new RendererEngine(
      document.getElementById('previewCanvas'),
      document.getElementById('overlayCanvas')
    );
    this.renderer.onMediaFrameReady = (mediaItem) => {
      if (this._mediaRafId) return;
      if (this.isPlaying && mediaItem?.type !== 'video' && !mediaItem?.isGif) return;
      if (this.isPlaying && (performance.now() - (this._lastPlaybackRenderPerfMs || 0)) < 20) return;
      this._mediaRafId = requestAnimationFrame(() => {
        this._mediaRafId = null;
        if (this.isPlaying && (performance.now() - (this._lastPlaybackRenderPerfMs || 0)) < 20) return;
        try {
          this.renderPreview();
        } catch (err) {
          console.warn('Media frame render error:', err);
        }
      });
    };
    this.exportEngine = new ExportEngine(this.renderer, this.audioEngine);
    this.trackerEngine = new TrackerEngine(this.renderer);
    this.stabilizerEngine = new StabilizerEngine(this.renderer);
    this.colorMatchEngine = new ColorMatchEngine(this.renderer);
    this.stabilizerState = {
      isStabilizing: false,
      targetLayerId: null,
      level: 'recommended',
      rollingShutterFix: true,
      progressPct: 0,
      progressDetail: ''
    };
    this.viewport3D = {
      enabled: false,
      tool: 'move', // 'move' | 'rotate' | 'scale' | 'camera'
      autoRecord: false,
      viewMode: 'camera', // 'camera' | 'scene'
      axisLock: 'free', // 'free' | 'x' | 'y' | 'z'
      sceneCam: this._getDefaultSceneCam()
    };
    this._pending3DLayerPose = null;
    this._pending3DCamPose = null;
    this.renderer.setViewport3DState(this.viewport3D);
    this.renderer.setPending3DPose(null, null);
    this.trackerState = {
      active: false,
      mode: 'scene', // 'scene' (Keyflow Multi-Point Auto X) | 'manual' (Single Point +)
      isTracking: false,
      dragging: false,
      followTrackedPoints: false,
      sourceLayerId: null,
      selectedSceneTrackId: null,
      surfaceMode: 'auto', // 'auto' | 'leftWall' | 'rightWall' | 'ground' | 'front'
      livePreviewPoints: null,
      etaText: '',
      targetX: 0,
      targetY: 0,
      patchRadius: 28,
      searchRadius: 95,
      trackScale: true,
      trackTilt3D: true,
      use3DDepth: true,
      colorLock: 'auto', // 'auto' | 'on' | 'off'
      sampledColorHex: null,
      exitMode: 'passBy',
      progressPct: 0,
      progressDetail: ''
    };
    this.chromaPickerState = {
      active: false,
      layerId: null,
      pointerX: null,
      pointerY: null,
      sampledHex: '#00FF00',
      dragging: false,
      undoPushed: false
    };
    this.voiceoverState = {
      recording: false,
      elapsedSec: 0,
      timerId: null,
      statusText: 'Tap Mic to record voiceover at playhead',
      webRecorder: null,
      webChunks: []
    };
    this.copyStylePickSourceId = null;
    this._copyStyleModalContext = null;
    this.openverseAudio = new OpenverseAudioController(this);
    this.stickerLibrary = new StickerLibraryController(this);
    this.pixabayLibrary = new PixabayLibraryController(this);
    this.panels = new PanelsUI(this);
    this.installThumbOnlyRangeSliders();
    this.timelineView = new TimelineView({
      onSeekFrame: (f) => this.seekToFrame(f),
      onScrollSeekFrame: (f) => this.seekFromTimelineScroll(f),
      isPlaying: () => this.isPlaying,
      onScrubStart: () => { if (this.isPlaying) this.pause(); },
      onScrubEnd: () => {
        this.panels.renderTextKeyframePanel();
        this.panels.renderClipToolsPanel();
        this.panels.renderKeyframesPanel();
        this.panels.renderEaseCurvePanel({ syncPlayhead: true });
        if (this.trackerState?.active) {
          this.syncSceneTrackerHuds();
          this.panels.renderTrackerPanel();
        }
      },
      onSelectLayer: (id, opts) => this.selectLayer(id, opts),
      onToggleMute: (id) => this.toggleMute(id),
      onDetachAudio: (id) => this.detachAudioFromSelected(id),
      onToggleVisibility: (id) => this.toggleVisibility(id),
      onToggleLock: (id) => this.toggleLock(id),
      onToggleTrackCompact: (id) => this.toggleTrackCompact(id),
      onPushUndo: () => this.pushUndo(),
      onPreviewRefresh: () => this.renderPreview(),
      onCommitTimelineChange: () => this.onTimelineMutated(),
      onPinchZoom: () => this.refreshTimelineOnly(),
      onReorderLayerToIndex: (id, idx) => this.mutateProject(() => {
        TimelineEngine.moveLayerToIndex(this.project, id, idx);
        TimelineEngine.normalizeTrackZOrder(this.project);
      }),
      onReorderTrackZone: (sourceZone, targetZone, insertBefore) => {
        this.reorderTrackZone(sourceZone, targetZone, insertBefore);
      },
      onMoveKeyframeFrame: (layerId, oldF, newF) => {
        const layer = this.project.layers.find((l) => l.id === layerId);
        if (!layer) return;
        KeyframeEngine.moveAllKeyframesAtFrame(layer, oldF, newF);
        if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.project, layer);
        this.onTimelineMutated();
        this.showToast(`Moved keyframe F${oldF} → F${newF}`);
      },
      onToggleKfExpanded: (layerId) => this.toggleKfExpanded(layerId),
      onTogglePropLaneKeyframe: (layerId, laneKey, frame) => this.togglePropLaneKeyframe(layerId, laneKey, frame),
      onMovePropKeyframe: (layerId, propKeys, oldF, newF) => {
        const layer = this.project.layers.find((l) => l.id === layerId);
        if (!layer) return;
        KeyframeEngine.movePropGroupKeyframe(layer, propKeys, oldF, newF);
        if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.project, layer);
        this.onTimelineMutated();
        this.showToast(`Keyframe digeser F${oldF} → F${newF}`);
      },
      onDeletePropKeyframe: (layerId, propKeys, frame) => {
        const layer = this.project.layers.find((l) => l.id === layerId);
        if (!layer) return;
        this.mutateProject(() => {
          KeyframeEngine.removePropGroupKeyframe(layer, propKeys, frame);
          if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.project, layer);
        });
        this.showToast(`Keyframe F${frame} dihapus`);
      },
      onSetPropKeyframeEasing: (layerId, propKeys, frame, easing) => {
        const layer = this.project.layers.find((l) => l.id === layerId);
        if (!layer) return;
        this.mutateProject(() => {
          KeyframeEngine.setPropGroupEasing(layer, propKeys, frame, easing);
          if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.project, layer);
        });
      },
      onMoveSelectedKeyframes: (items, deltaFrames) => this.moveSelectedKeyframesAction(items, deltaFrames, { skipUndo: true }),
      onSetSelectedKeyframesEasing: (items, easing, bezier) => this.setSelectedKeyframesEasingAction(items, easing, bezier),
      onDeleteSelectedKeyframes: (items) => this.deleteSelectedKeyframesAction(items),
      onCopyKeyframes: (clip) => {
        if (clip?.items?.length) this.showToast(`${clip.items.length} keyframe disalin`);
      },
      onPasteKeyframes: (clip, targetFrame, fallbackLayerId) => this.pasteCopiedKeyframesAction(clip, targetFrame, fallbackLayerId),
      onSetPropKeyframeColor: (layerId, frame, hexColor, easing) => {
        const layer = this.project.layers.find((l) => l.id === layerId);
        if (!layer) return;
        this.mutateProject(() => KeyframeEngine.setKeyframe(layer, 'color', frame, hexColor, easing));
      },
      onFocusKeyframeProp: (layerId, propKey) => {
        this.selectLayer(layerId, { force: true, skipTimelineRender: true });
        const focusLayer = this.getSelectedLayer();
        const manualFrames = focusLayer ? KeyframeEngine.getManualKeyframeFrames(focusLayer) : [];
        if (manualFrames.length >= 2) {
          this.panels.easeCurveScope = propKey && focusLayer?.keyframes?.[propKey]?.some((k) => !k.presetTag) ? propKey : 'all';
          this.openSheet('sheetEaseCurve');
        } else {
          if (propKey) this.panels.selectedKfProp = propKey;
          this.openSheet('sheetKeyframes');
        }
      },
      onOpenTransitionJunction: (leftId, rightId) => {
        this.openTransitionsSheet({ mode: 'junction', leftId, rightId, layerId: leftId });
      },
      onReorderMainClipByFrame: (id, centerFrame) => {
        const moved = TimelineEngine.reorderMainTrackClipByFrame(this.project, id, centerFrame);
        if (moved) {
          this.onTimelineMutated();
          this.showToast('Reordered Main Track clip');
        } else {
          this.refreshTimelineOnly();
        }
      },
      onDropClipInTimeline: (id, dropSpec) => {
        const ok = TimelineEngine.dropLayerInTimeline(this.project, id, dropSpec);
        if (ok) {
          this.onTimelineMutated();
          const msg = dropSpec.isSameTypeMerge
            ? 'Item digabung sejajar dalam 1 baris'
            : dropSpec.targetRole === 'main'
              ? 'Moved clip to Main Track'
              : dropSpec.targetRole === 'overlay'
                ? 'Moved clip to Overlay track'
                : 'Moved item in timeline';
          this.showToast(msg);
        } else {
          this.refreshTimelineOnly();
        }
      },
      onDetachOverlayRow: (id) => {
        this.mutateProject(() => {
          TimelineEngine.detachLayerToNewOverlayRow(this.project, id);
        });
        this.showToast('Item dipisahkan ke baris baru');
      },
      getSelectedLayerId: () => this.selectedLayerId,
      onToggleRippleMode: () => this.toggleRippleMode(),
      onToggleMainTrackProp: (prop) => this.toggleMainTrackProp(prop),
      onMainTrackThumbClick: () => this.handleMainTrackThumbClick(),
      onMainTrackCoverClick: () => this.handleMainTrackCoverPick(),
      onQuickAddMainClip: () => {
        this.mediaPickerContext = null;
        if (this.mediaItems.some((m) => m.type === 'video' || m.type === 'image')) {
          this.openSheet('sheetMedia');
        } else {
          this.triggerDeviceVisualPick('library');
        }
      },
      onCloseMainGaps: () => this.closeMainTrackGaps(),
      onSnapBypassChange: (bypassed) => this.updateSnapButtonState(bypassed),
      onToggleMultiSelectLayer: (id) => this.toggleMultiSelectLayer(id),
      onMarqueeSelect: (ids) => this.setMarqueeSelection(ids),
      onOpenClipContextMenu: (id, x, y) => this.openClipContextMenu(id, x, y),
      onResizeTransitionJunction: (leftId, rightId, totalDurFrames) => {
        this.mutateProject(() => TimelineEngine.resizeTransitionJunction(this.project, leftId, rightId, totalDurFrames));
      },
      onClickMarker: (markerObj, x, y) => this.openMarkerColorPopover(markerObj, x, y),
      onRelocateMissingMedia: (mediaId) => this.startRelocateMissingMedia(mediaId),
      onPickCopyStyleTarget: (layerId) => this.handlePickCopyStyleTarget(layerId),
      getPlayheadFrame: () => this.currentFrame
    });

    this.toastInstance = null;
    const _studioToastEl = document.getElementById('studioToast');
    if (_studioToastEl) {
      _studioToastEl.classList.remove('show');
      _studioToastEl.classList.add('d-none');
    }
    if (typeof document !== 'undefined' && !window._lukrisModalAnimBound) {
      window._lukrisModalAnimBound = true;
      document.addEventListener('show.bs.modal', (ev) => {
        if (ev?.target) GsapMotionEngine.animateUiModalShow(ev.target);
      });
    }
  }

  async init() {
    WasmBridge.tryInit();
    this.mediaItems = [];
    this.rebuildMediaMap();

    this.customFonts = await ProjectStorage.listFontItems();
    for (const f of this.customFonts) {
      await this.registerFontFace(f);
    }

    const urlParams = new URLSearchParams(window.location.search || '');
    const reqProjectId = urlParams.get('projectId');
    const reqNewType = urlParams.get('new');
    const reqTemplate = urlParams.get('template');
    const reqAiTool = urlParams.get('aiTool');
    const reqImportMedia = urlParams.get('importMedia');

    let savedProjects = await ProjectStorage.listProjects();
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('lukris_purged_dummy_v1') !== '1') {
        const legacyDummyNames = new Set([
          'Neon Cyber Reel 2026',
          'Product Launch Teaser',
          'Minimalist Poster Keyframe',
          'LUKRIS Motion Intro',
          'LUKRIS Demo',
          'MotionFlow Demo'
        ]);
        for (const p of savedProjects) {
          if (legacyDummyNames.has(p.name)) {
            await ProjectStorage.deleteProject(p.id);
          }
        }
        savedProjects = savedProjects.filter((p) => !legacyDummyNames.has(p.name));
        localStorage.removeItem('lukris_seeded_v1');
        localStorage.setItem('lukris_purged_dummy_v1', '1');
      }
    } catch {}

    let loadedTarget = null;
    if (reqProjectId) {
      const found = savedProjects.find((p) => p.id === reqProjectId) || await ProjectStorage.getProject(reqProjectId);
      if (found && !found.deletedAt) loadedTarget = deserializeProject(found);
    }

    if (reqNewType) {
      const reqName = urlParams.get('name') || (reqNewType === 'image' ? 'New Image Design' : reqNewType === 'canvas' ? 'New Canvas' : 'Untitled Project');
      const reqW = Math.max(120, Number(urlParams.get('width')) || 1280);
      const reqH = Math.max(120, Number(urlParams.get('height')) || 720);
      const reqFps = Math.max(12, Number(urlParams.get('fps')) || 60);
      const reqDur = Math.max(2, Number(urlParams.get('durationSec')) || 10);
      this.project = createEmptyProject(reqName, {
        projectType: reqNewType,
        width: reqW,
        height: reqH,
        fps: reqFps,
        durationSec: reqDur
      });
      await ProjectStorage.saveProject(this.project);
      try {
        window.history?.replaceState(null, '', `./editor.html?projectId=${encodeURIComponent(this.project.id)}`);
      } catch {}
    } else if (loadedTarget) {
      this.project = loadedTarget;
    } else {
      // Must select or create a project from the Home menu before entering the editor
      if (typeof window !== 'undefined' && window.location?.replace) {
        window.location.replace('./index.html');
      }
      return;
    }

    if (this.project.layers.length > 0) {
      this.selectedLayerId = this.project.layers[0].id;
      this.selectedLayerIds = new Set([this.selectedLayerId]);
    }

    await this._hydrateMediaItemsFromProject(this.project);

    this.bindUIEvents();
    this.bindOverlayGestures();
    this.bindNativeBridgeCallbacks();

    await this._syncMediaAvailability({ silent: false });

    this.applyThemeMode(this._getStoredThemeMode() || this.project?.settings?.themeMode || 'dark');
    this.applyThemePalette(this._getStoredThemePalette() || this.project?.settings?.themePalette || DEFAULT_THEME_PALETTE, false);
    if (typeof ResizeObserver === 'function' && this.renderer?.canvas && !this._previewResizeObserver) {
      this._previewResizeObserver = new ResizeObserver(() => {
        this.syncNativePreviewViewport();
      });
      this._previewResizeObserver.observe(this.renderer.canvas);
    }
    this.setSaveState(true);
    this.startHealthMonitor();
    this.updateAllUI();
    this._enqueueProjectVideoProxies();
    const hasHeavyPreload = (this.project?.layers || []).some(
      (l) => ((l.type === 'audio' || l.type === 'video') && l.mediaId) || (l.type === 'text' && l.textProps?.fontFamily)
    );
    if (hasHeavyPreload) {
      this.taskQueue.enqueue('Menyiapkan Aset Proyek', async (report) => {
        report(20, 'Memuat waveform audio...');
        await this._preloadProjectAudioBuffers((pct, label) => report(20 + Math.round(pct * 0.5), label));
        report(78, 'Memuat font proyek...');
        await this.preloadUsedProjectFonts();
        report(100, 'Proyek siap');
      }, 'Menghidrasi timeline...');
    } else {
      this._preloadProjectAudioBuffers();
      this.preloadUsedProjectFonts();
    }

    if (reqTemplate) {
      setTimeout(() => {
        if (typeof this.applyAutoEditTemplate === 'function') {
          this.applyAutoEditTemplate(reqTemplate);
        } else {
          this.openSheet('sheetTemplates');
        }
      }, 150);
    } else if (reqAiTool) {
      setTimeout(() => {
        if (reqAiTool === 'bg_remover') this.openSheet('sheetAdjust', null, 'chroma');
        else if (reqAiTool === 'auto_captions') bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCaptions'))?.show();
        else if (reqAiTool === 'tts' || reqAiTool === 'voice_enhance') this.openSheet('sheetAudioTools', null, 'voiceover');
        else this.openSheet('sheetEffects');
      }, 150);
    } else if (reqImportMedia === '1') {
      setTimeout(() => this.openSheet('sheetMedia'), 150);
    }
  }

  async _preloadProjectAudioBuffers(onProgress = null) {
    if (!this.project?.layers?.length || !this.audioEngine) return;
    const neededIds = new Set();
    for (const l of this.project.layers) {
      if ((l.type === 'audio' || l.type === 'video') && l.mediaId) {
        neededIds.add(l.mediaId);
      }
    }
    const list = [...neededIds];
    let loadedAny = false;
    for (let i = 0; i < list.length; i++) {
      const mid = list[i];
      if (typeof onProgress === 'function') {
        onProgress(Math.round(((i + 0.5) / Math.max(1, list.length)) * 100), `Memuat audio ${i + 1}/${list.length}...`);
      }
      if (this.audioEngine.buffers.has(mid) || this.audioEngine.failedIds.has(mid)) continue;
      const item = this.mediaMap.get(mid);
      if (!item || item.mediaMissing) continue;
      const buf = await this.audioEngine.loadBuffer(item);
      if (buf) loadedAny = true;
    }
    if (loadedAny) this.refreshTimelineOnly();
  }

  handleMainTrackThumbClick() {
    const mainClips = TimelineEngine.getMainTrackClips(this.project);
    if (mainClips.length === 0) {
      this.mediaPickerContext = null;
      if (this.mediaItems.some((m) => m.type === 'video' || m.type === 'image')) {
        this.openSheet('sheetMedia');
      } else {
        this.triggerDeviceAnyMediaPick('library');
      }
      return;
    }
    this.openCoverPickerModal();
  }

  handleMainTrackCoverPick() {
    this.openCoverPickerModal();
  }

  _syncCoverModalPreview() {
    const imgEl = document.getElementById('imgCoverModalPreview');
    const defEl = document.getElementById('coverModalDefaultPreview');
    const srcEl = document.getElementById('lblCoverModalSource');
    const resetBtn = document.getElementById('btnResetProjectCover');
    const expHero = document.getElementById('imgExportPreviewThumb');
    const expProg = document.getElementById('imgExportProgressThumb');

    const rawCover = String(this.project?.coverDataUrl || '').trim();
    const hasCustom = Boolean(rawCover && !rawCover.startsWith('data:image/svg+xml'));

    if (imgEl) {
      imgEl.classList.toggle('d-none', !hasCustom);
      if (hasCustom) imgEl.src = rawCover;
      else imgEl.removeAttribute('src');
    }
    if (defEl) defEl.classList.toggle('d-none', hasCustom);
    if (srcEl) srcEl.textContent = hasCustom ? 'Thumbnail Custom' : 'Default Lukris';
    if (resetBtn) resetBtn.classList.toggle('d-none', !hasCustom);

    if (hasCustom) {
      if (expHero) expHero.src = rawCover;
      if (expProg) expProg.src = rawCover;
    }
  }

  setCoverModalTab(mode = 'frame') {
    const activeTab = mode === 'upload' ? 'upload' : 'frame';
    this._coverModalTab = activeTab;
    const btnFrame = document.getElementById('btnCoverTabFrame');
    const btnUpload = document.getElementById('btnCoverTabUpload');
    const paneFrame = document.getElementById('coverTabPaneFrame');
    const paneUpload = document.getElementById('coverTabPaneUpload');

    btnFrame?.classList.toggle('active', activeTab === 'frame');
    btnUpload?.classList.toggle('active', activeTab === 'upload');
    btnFrame?.setAttribute('aria-selected', activeTab === 'frame' ? 'true' : 'false');
    btnUpload?.setAttribute('aria-selected', activeTab === 'upload' ? 'true' : 'false');
    paneFrame?.classList.toggle('d-none', activeTab !== 'frame');
    paneUpload?.classList.toggle('d-none', activeTab !== 'upload');

    if (activeTab === 'frame') {
      if (this._coverScrubberMode === 'timeline') {
        const rng = document.getElementById('rngCoverVideoTime');
        this._renderTimelineCoverScrubberFrame(Number(rng?.value) || 0);
      } else {
        this._drawCoverScrubberFrame();
      }
    }
  }

  _syncCoverSliderUi(timeSec, durationSec) {
    const fps = Math.max(1, Number(this.project?.fps) || 60);
    const state = computeCoverFrameState(timeSec, durationSec, fps);
    const rng = document.getElementById('rngCoverVideoTime');
    const lbl = document.getElementById('lblCoverVideoTime');
    const badge = document.getElementById('lblCoverScrubberFrameBadge');

    if (rng) {
      rng.min = '0';
      rng.max = state.durationSec.toFixed(3);
      rng.step = Math.max(1 / fps, 0.01).toFixed(4);
      rng.value = state.timeSec.toFixed(3);
    }
    if (lbl) lbl.textContent = state.timeLabel;
    if (badge) badge.textContent = state.badgeLabel;
    return state;
  }

  _populateCoverVideoSources() {
    const sel = document.getElementById('selCoverVideoSource');
    const pane = document.getElementById('coverVideoScrubberPane');
    const emptyHint = document.getElementById('lblCoverVideoEmptyHint');
    const vid = document.getElementById('vidCoverScrubber');
    if (!sel) return;

    const sources = [];
    const seenUrls = new Set();
    for (const l of (this.project?.layers || [])) {
      if (l?.type === 'video' && l.mediaId) {
        const m = this.mediaMap.get(l.mediaId);
        const url = m?.proxyUrl || m?.url;
        if (url && !seenUrls.has(url)) {
          seenUrls.add(url);
          sources.push({ label: `Timeline: ${l.name || m?.name || 'Video'}`, url });
        }
      }
    }
    for (const m of (this.mediaItems || [])) {
      if (m?.type === 'video' && (m.proxyUrl || m.url)) {
        const url = m.proxyUrl || m.url;
        if (!seenUrls.has(url)) {
          seenUrls.add(url);
          sources.push({ label: `Library: ${m.name || 'Video'}`, url });
        }
      }
    }

    const fps = Math.max(1, Number(this.project?.fps) || 30);
    const tlMaxFrames = Math.max(1, TimelineEngine.getTimelineEndFrame(this.project) || fps * 5);
    sources.push({
      label: `Timeline: Semua Layer & Efek (${tlMaxFrames} frame)`,
      url: '__timeline__'
    });

    sel.innerHTML = '';
    sources.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.url;
      opt.textContent = s.label;
      sel.appendChild(opt);
    });
    sel.classList.remove('d-none');
    pane?.classList.remove('d-none');
    emptyHint?.classList.add('d-none');

    const initialUrl = sources[0]?.url || '__timeline__';
    sel.value = initialUrl;
    if (initialUrl === '__timeline__') {
      if (vid) vid.removeAttribute('src');
      this._loadTimelineIntoCoverScrubber();
    } else {
      this._loadVideoIntoCoverScrubber(initialUrl);
    }
  }

  _loadTimelineIntoCoverScrubber() {
    this._coverScrubberMode = 'timeline';
    const vid = document.getElementById('vidCoverScrubber');
    const pane = document.getElementById('coverVideoScrubberPane');
    const emptyHint = document.getElementById('lblCoverVideoEmptyHint');
    if (vid) {
      vid.onloadedmetadata = null;
      vid.onseeked = null;
      vid.onloadeddata = null;
      vid.onerror = null;
      vid.removeAttribute('src');
    }
    pane?.classList.remove('d-none');
    emptyHint?.classList.add('d-none');

    const fps = Math.max(1, Number(this.project?.fps) || 30);
    const maxFrames = Math.max(1, TimelineEngine.getTimelineEndFrame(this.project) || fps * 5);
    const durSec = maxFrames / fps;
    const initTime = Math.max(0, Math.min(durSec, (Number(this.currentFrame) || 0) / fps));
    this._coverTimelineDurSec = durSec;
    this._syncCoverSliderUi(initTime, durSec);
    this._renderTimelineCoverScrubberFrame(initTime);
  }

  _renderTimelineCoverScrubberFrame(targetSec) {
    const cnv = document.getElementById('cnvCoverVideoFrame');
    if (!cnv || !this.renderer) return;
    const fps = Math.max(1, Number(this.project?.fps) || 30);
    const maxFrames = Math.max(1, TimelineEngine.getTimelineEndFrame(this.project) || fps * 5);
    const durSec = Math.max(1 / fps, maxFrames / fps);
    const state = this._syncCoverSliderUi(targetSec, durSec);
    const targetFrame = Math.max(0, Math.min(maxFrames, state.frameIndex));

    const token = (this._coverTimelineRenderSeq = (this._coverTimelineRenderSeq || 0) + 1);
    const drawSnapshotToCoverCanvas = () => {
      if ((this.renderer?.fullNativeOffload || this.renderer?.offloadBackground) && typeof window !== 'undefined' && window.AndroidBridge?.captureNativePreviewSnapshot) {
        const dataUrl = this.renderer.capturePreviewThumbnailDataUrl(480, 270);
        if (dataUrl) {
          const img = new Image();
          img.onload = () => {
            if (token !== this._coverTimelineRenderSeq) return;
            const maxW = 480;
            const nw = img.naturalWidth || 480;
            const nh = img.naturalHeight || 270;
            const scale = Math.min(1, maxW / nw);
            cnv.width = Math.max(64, Math.round(nw * scale));
            cnv.height = Math.max(64, Math.round(nh * scale));
            const ctx = cnv.getContext('2d');
            ctx?.clearRect(0, 0, cnv.width, cnv.height);
            ctx?.drawImage(img, 0, 0, cnv.width, cnv.height);
          };
          img.src = dataUrl;
          return;
        }
      }
      const srcCanvas = this.renderer?.canvas || document.getElementById('previewCanvas');
      if (!srcCanvas || !srcCanvas.width || !srcCanvas.height) return;
      const maxW = 480;
      const scale = Math.min(1, maxW / srcCanvas.width);
      cnv.width = Math.max(64, Math.round(srcCanvas.width * scale));
      cnv.height = Math.max(64, Math.round(srcCanvas.height * scale));
      const ctx = cnv.getContext('2d');
      ctx?.clearRect(0, 0, cnv.width, cnv.height);
      ctx?.drawImage(srcCanvas, 0, 0, cnv.width, cnv.height);
    };

    Promise.resolve()
      .then(async () => {
        if (this.currentFrame !== targetFrame) {
          this.currentFrame = targetFrame;
          this.timelineView?.setPlayheadFrame?.(targetFrame);
          this.updateTimecodeDisplay?.();
        }
        if (!(this.isNativeGpuPreviewActive && this._nativeFullOffload)) {
          await this.renderer.seekVideosForFrame(this.project, targetFrame, this.mediaMap, true);
        }
        if (token !== this._coverTimelineRenderSeq) return;
        this.renderPreview();
        drawSnapshotToCoverCanvas();
      })
      .catch(() => {
        if (token === this._coverTimelineRenderSeq) {
          try {
            this.renderPreview();
            drawSnapshotToCoverCanvas();
          } catch {}
        }
      });
  }

  _loadVideoIntoCoverScrubber(url) {
    if (!url || url === '__timeline__') {
      return this._loadTimelineIntoCoverScrubber();
    }
    this._coverScrubberMode = 'video';
    const vid = document.getElementById('vidCoverScrubber');
    const pane = document.getElementById('coverVideoScrubberPane');
    const emptyHint = document.getElementById('lblCoverVideoEmptyHint');
    if (!vid) return;

    if (this._coverVideoBlobUrl && this._coverVideoBlobUrl !== url && this._coverVideoBlobUrl.startsWith('blob:')) {
      try { URL.revokeObjectURL(this._coverVideoBlobUrl); } catch {}
      this._coverVideoBlobUrl = null;
    }
    if (url.startsWith('blob:')) this._coverVideoBlobUrl = url;

    pane?.classList.remove('d-none');
    emptyHint?.classList.add('d-none');

    let initApplied = false;
    vid.onloadedmetadata = () => {
      const dur = Math.max(0.1, Number(vid.duration) || 1);
      const initSec = Math.min(dur * 0.1, 0.2);
      this._syncCoverSliderUi(initSec, dur);
      try { vid.currentTime = initSec; } catch {}
    };
    vid.onseeked = () => {
      initApplied = true;
      this._drawCoverScrubberFrame();
    };
    vid.onloadeddata = () => {
      if (!initApplied) this._drawCoverScrubberFrame();
    };
    vid.onerror = () => {
      this.showToast('Gagal memuat pratinjau video untuk thumbnail');
    };
    vid.src = url;
    try { vid.load(); } catch {}
  }

  _scrubCoverToTime(targetSec) {
    if (this._coverScrubberMode === 'timeline') {
      this._renderTimelineCoverScrubberFrame(targetSec);
      return;
    }
    const vid = document.getElementById('vidCoverScrubber');
    if (!vid) return;
    const dur = Math.max(0.1, Number(vid.duration) || 1);
    const state = this._syncCoverSliderUi(targetSec, dur);
    try { vid.currentTime = state.timeSec; } catch {}
  }

  _drawCoverScrubberFrame() {
    if (this._coverScrubberMode === 'timeline') {
      const rng = document.getElementById('rngCoverVideoTime');
      this._renderTimelineCoverScrubberFrame(Number(rng?.value) || 0);
      return;
    }
    const vid = document.getElementById('vidCoverScrubber');
    const cnv = document.getElementById('cnvCoverVideoFrame');
    if (!vid || !cnv || !vid.videoWidth || !vid.videoHeight) return;
    const maxW = 480;
    const scale = Math.min(1, maxW / vid.videoWidth);
    cnv.width = Math.max(64, Math.round(vid.videoWidth * scale));
    cnv.height = Math.max(64, Math.round(vid.videoHeight * scale));
    const ctx = cnv.getContext('2d');
    ctx?.drawImage(vid, 0, 0, cnv.width, cnv.height);
  }

  openCoverPickerModal(initialTab = 'frame') {
    this.pause();
    this._syncCoverModalPreview();
    this._populateCoverVideoSources();
    this.setCoverModalTab(initialTab);
    const modalEl = document.getElementById('modalCoverPicker');
    if (modalEl) {
      bootstrap.Modal.getOrCreateInstance(modalEl).show();
    } else {
      this.captureCoverFrame();
    }
  }

  async _applyProjectCoverFromImageUrl(url, fallbackThumbUrl = '') {
    const buildCoverDataUrl = () => new Promise((resolve) => {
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
      img.onerror = () => resolve(fallbackThumbUrl || url);
      img.src = url;
    });

    const dataUrl = await buildCoverDataUrl();
    if (!dataUrl) {
      this.showToast('Gagal memuat gambar cover');
      return false;
    }
    this.mutateProject(() => {
      this.project.coverDataUrl = dataUrl;
    });
    await ProjectStorage.saveProject(this.project);
    await this.panels.renderProjectsList();
    this._syncCoverModalPreview();
    this.showToast('Cover thumbnail diperbarui');
    return true;
  }

  reorderTrackZone(sourceZone, targetZone, insertBefore) {
    const def = ['overlay', 'main', 'audio'];
    if (!def.includes(sourceZone) || !def.includes(targetZone) || sourceZone === targetZone) return;
    const saved = Array.isArray(this.project?.settings?.zoneOrder) ? this.project.settings.zoneOrder : def;
    const order = [];
    for (const z of saved) {
      if (def.includes(z) && !order.includes(z)) order.push(z);
    }
    for (const z of def) {
      if (!order.includes(z)) order.push(z);
    }
    const withoutSrc = order.filter((z) => z !== sourceZone);
    const tgtIdx = withoutSrc.indexOf(targetZone);
    if (tgtIdx === -1) return;
    const insertIdx = insertBefore ? tgtIdx : tgtIdx + 1;
    withoutSrc.splice(insertIdx, 0, sourceZone);
    if (withoutSrc.every((z, i) => z === order[i])) return;
    this.mutateProject(() => {
      if (!this.project.settings) this.project.settings = {};
      this.project.settings.zoneOrder = withoutSrc;
    });
  }

  rebuildMediaMap() {
    this.mediaMap.clear();
    this.mediaItems.forEach((m) => this.mediaMap.set(m.id, m));
  }

  getSelectedLayer() {
    return this.project.layers.find((l) => l.id === this.selectedLayerId) || null;
  }

  _normalizeMediaNameKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  _normalizeMediaPathKey(raw) {
    const s = String(raw || '').trim();
    if (!s || s.startsWith('data:') || s.startsWith('blob:')) return '';
    return s.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  }

  _extractMediaPathKeys(item) {
    const keys = [];
    if (!item || typeof item !== 'object') return keys;
    const fields = ['sourceUri', 'originalUri', 'contentUri', 'filePath', 'originalPath', 'path', 'fileName', 'url'];
    for (const field of fields) {
      const k = this._normalizeMediaPathKey(item[field]);
      if (k && !keys.includes(k)) keys.push(k);
    }
    return keys;
  }

  findDuplicateMediaItem(candidate, excludeId = null) {
    if (!candidate || typeof candidate !== 'object') return null;
    const list = Array.isArray(this.mediaItems) ? this.mediaItems : [];
    const candFp = String(candidate.fileFingerprint || '').trim().toLowerCase();
    const candName = this._normalizeMediaNameKey(candidate.name);
    const candPaths = this._extractMediaPathKeys(candidate);
    const candSize = Number(candidate.sizeBytes) || 0;
    const candLastMod = Number(candidate.lastModified) || 0;
    const candType = String(candidate.type || '').trim().toLowerCase();
    const candDataUrl = typeof candidate.url === 'string' && candidate.url.startsWith('data:') ? candidate.url : '';

    for (const existing of list) {
      if (!existing || (excludeId && existing.id === excludeId)) continue;
      const exFp = String(existing.fileFingerprint || '').trim().toLowerCase();
      if (candFp && exFp && candFp === exFp) {
        return { item: existing, reason: 'file sama' };
      }
      if (candDataUrl && existing.url === candDataUrl) {
        return { item: existing, reason: 'file sama' };
      }
      if (candSize > 0 && candLastMod > 0 && Number(existing.sizeBytes) === candSize && Number(existing.lastModified) === candLastMod) {
        const exType = String(existing.type || '').trim().toLowerCase();
        if (!candType || !exType || candType === exType) {
          return { item: existing, reason: 'file sama' };
        }
      }
      if (candPaths.length > 0) {
        const exPaths = this._extractMediaPathKeys(existing);
        if (exPaths.some((p) => candPaths.includes(p))) {
          return { item: existing, reason: 'path sama' };
        }
      }
      const exName = this._normalizeMediaNameKey(existing.name);
      if (candName && exName && candName === exName) {
        return { item: existing, reason: 'nama sama' };
      }
    }
    return null;
  }

  _canonicalPathForExactMatch(raw) {
    const s = String(raw || '').trim();
    if (!s || s.startsWith('data:') || s.startsWith('blob:')) return '';
    return s.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  }

  isExactSameMediaFile(a, b) {
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const typeA = String(a.type || '').trim().toLowerCase();
    const typeB = String(b.type || '').trim().toLowerCase();
    if (typeA && typeB && typeA !== typeB) return false;

    const sizeA = Number(a.sizeBytes) || 0;
    const sizeB = Number(b.sizeBytes) || 0;
    if (sizeA <= 0 || sizeB <= 0 || sizeA !== sizeB) return false;

    const nameA = this._normalizeMediaNameKey(a.name);
    const nameB = this._normalizeMediaNameKey(b.name);
    if (!nameA || !nameB || nameA !== nameB) return false;

    const fpA = String(a.fileFingerprint || '').trim().toLowerCase();
    const fpB = String(b.fileFingerprint || '').trim().toLowerCase();
    if (fpA && fpB && fpA !== fpB) return false;

    const lmA = Number(a.lastModified) || 0;
    const lmB = Number(b.lastModified) || 0;
    if (lmA > 0 && lmB > 0 && lmA !== lmB) return false;

    const wA = Number(a.width) || 0;
    const hA = Number(a.height) || 0;
    const wB = Number(b.width) || 0;
    const hB = Number(b.height) || 0;
    if (wA > 0 && hA > 0 && wB > 0 && hB > 0 && (wA !== wB || hA !== hB)) return false;

    const durA = Number(a.durationMs) || 0;
    const durB = Number(b.durationMs) || 0;
    if (durA > 0 && durB > 0 && Math.abs(durA - durB) > 250) return false;

    const uriA = String(a.sourceUri || a.originalUri || '').trim();
    const uriB = String(b.sourceUri || b.originalUri || '').trim();
    const pathA = this._canonicalPathForExactMatch(a.sourcePath || a.filePath || a.originalPath || '');
    const pathB = this._canonicalPathForExactMatch(b.sourcePath || b.filePath || b.originalPath || '');
    const dispA = this._canonicalPathForExactMatch(a.displayPath || '');
    const dispB = this._canonicalPathForExactMatch(b.displayPath || '');

    if (uriA && uriB && uriA !== uriB) return false;
    if (pathA && pathB && pathA !== pathB) return false;
    if (dispA && dispB && dispA !== dispB) return false;

    return Boolean(
      (uriA && uriA === uriB) ||
      (pathA && pathA === pathB) ||
      (dispA && dispA === dispB) ||
      (fpA && fpA === fpB)
    );
  }

  findReusableCatalogMedia(candidate, catalogList = []) {
    if (!candidate || !Array.isArray(catalogList) || catalogList.length === 0) return null;
    for (const item of catalogList) {
      if (!item || (candidate.id && item.id === candidate.id)) continue;
      if (item.proxyStatus !== 'ready' || (!item.proxyFileName && !item.proxyUrl)) continue;
      if (this.isExactSameMediaFile(candidate, item)) {
        return item;
      }
    }
    return null;
  }

  _applyReusableProxyFromCatalog(targetItem, reusable) {
    if (!targetItem || !reusable) return false;
    targetItem.proxyFileName = reusable.proxyFileName || targetItem.proxyFileName || '';
    targetItem.proxyUrl = reusable.proxyUrl || targetItem.proxyUrl || '';
    targetItem.proxyWidth = Number(reusable.proxyWidth) || targetItem.proxyWidth || 0;
    targetItem.proxyHeight = Number(reusable.proxyHeight) || targetItem.proxyHeight || 0;
    targetItem.proxySizeBytes = Number(reusable.proxySizeBytes) || targetItem.proxySizeBytes || 0;
    targetItem.proxyHwAccelerated = Boolean(reusable.proxyHwAccelerated);
    targetItem.proxyStatus = 'ready';
    targetItem.importing = false;
    targetItem.progressPct = 100;
    targetItem.importStage = 'ready';
    return true;
  }

  _buildMediaRefSnapshot(m) {
    if (!m || !m.id) return null;
    return {
      id: m.id,
      name: m.name || 'Media',
      type: m.type || 'video',
      mimeType: m.mimeType || '',
      fileName: m.fileName || '',
      url: m.url || '',
      thumbUrl: m.thumbUrl || '',
      proxyFileName: m.proxyFileName || '',
      proxyUrl: m.proxyUrl || '',
      proxyWidth: Number(m.proxyWidth) || 0,
      proxyHeight: Number(m.proxyHeight) || 0,
      proxySizeBytes: Number(m.proxySizeBytes) || 0,
      proxyHwAccelerated: Boolean(m.proxyHwAccelerated),
      proxyStatus: m.proxyStatus || (m.type === 'video' ? 'skipped' : 'none'),
      sourceUri: m.sourceUri || '',
      sourcePath: m.sourcePath || '',
      displayPath: m.displayPath || '',
      fileFingerprint: m.fileFingerprint || '',
      sizeBytes: Number(m.sizeBytes) || 0,
      lastModified: Number(m.lastModified) || 0,
      width: Number(m.width) || 0,
      height: Number(m.height) || 0,
      durationMs: Number(m.durationMs) || 0,
      fps: Number(m.fps) || 0,
      hasAudio: Boolean(m.hasAudio),
      isGif: Boolean(m.isGif),
      origin: m.origin || '',
      addedAt: Number(m.addedAt) || Date.now()
    };
  }

  _syncProjectMediaRefsFromItems(proj = this.project) {
    if (!proj || typeof proj !== 'object') return;
    const refs = [];
    const seen = new Set();
    for (const m of (this.mediaItems || [])) {
      if (!m || !m.id || seen.has(m.id)) continue;
      seen.add(m.id);
      const snap = this._buildMediaRefSnapshot(m);
      if (snap) refs.push(snap);
    }
    proj.mediaRefs = refs;
  }

  _schedulePersistProjectMediaRefs() {
    this._syncProjectMediaRefsFromItems(this.project);
    if (!this.project?.id) return;
    if (this._mediaRefsSaveTimer) clearTimeout(this._mediaRefsSaveTimer);
    this._mediaRefsSaveTimer = setTimeout(() => {
      this._mediaRefsSaveTimer = null;
      try { ProjectStorage.saveProject(this.project).catch(() => {}); } catch {}
    }, 120);
  }

  _logDuplicateMediaSkipped(candidate, dupInfo) {
    const label = String(candidate?.name || dupInfo?.item?.name || 'Media').trim();
    const reason = dupInfo?.reason || 'duplikat';
    pushMfRuntimeLog('import', 'warn', `Impor media duplikat ditolak (${reason}): ${label}`, 'MediaLibrary');
    const logListEl = document.getElementById('allLogsList');
    if (logListEl && logListEl.offsetParent !== null) {
      this.renderAllLogsPane();
    }
  }

  _remapPendingImportBatchId(oldId, newId) {
    if (!oldId || !newId) return;
    const batches = window.__mfNative?._pendingImportBatches || [];
    for (const b of batches) {
      if (!Array.isArray(b.itemIds) || !b.itemIds.includes(oldId)) continue;
      if (b.intent === 'library') {
        b.itemIds = b.itemIds.filter((id) => id !== oldId);
      } else {
        const next = [];
        for (const id of b.itemIds) {
          const mapped = id === oldId ? newId : id;
          if (!next.includes(mapped)) next.push(mapped);
        }
        b.itemIds = next;
      }
    }
  }

  showToast(msg, opts = null) {
    const cleanMsg = String(msg ?? '').trim();
    const toastEl = document.getElementById('studioToast');
    if (toastEl) {
      toastEl.classList.remove('show');
      toastEl.classList.add('d-none');
    }
    if (!cleanMsg) return;
    let level = opts?.level || 'info';
    if (!opts?.level) {
      const lower = cleanMsg.toLowerCase();
      if (/(gagal|error|tidak ditemukan|rusak|ditolak|failed|invalid)/.test(lower)) {
        level = 'error';
      } else if (/(duplikat|dilewati|lewati|peringatan|warn|batal|maksimal|kosong|belum|pilih |cannot|skip)/.test(lower)) {
        level = 'warn';
      }
    }
    pushMfRuntimeLog(opts?.category || 'activity', level, cleanMsg, opts?.source || 'Notifikasi');
    const logListEl = document.getElementById('allLogsList');
    if (logListEl && logListEl.offsetParent !== null) {
      this.renderAllLogsPane();
    }
  }

  pushUndo() {
    this.history.pushSnapshot(this.project);
    this.updateUndoRedoButtons();
  }

  mutateProject(mutator, opts = {}) {
    if (!opts.preserveTemplatePreview) {
      this.stopTemplateLivePreview({ skipRender: true });
    }
    this.clearPending3DPose(false, { keepCamera: !opts?.clearCameraPending });
    this.pushUndo();
    mutator();
    this.onTimelineMutated();
  }

  commitWithoutHistory() {
    this.onTimelineMutated();
  }

  getPlayheadMaxFrame() {
    return TimelineEngine.getPlayheadMaxFrame(this.project);
  }

  installThumbOnlyRangeSliders() {
    if (typeof document === 'undefined' || document.__lukrisThumbOnlySliders) return;
    document.__lukrisThumbOnlySliders = true;
    const isHitOnThumb = (input, clientX, clientY) => {
      if (!input || input.disabled) return true;
      const rect = input.getBoundingClientRect();
      if (rect.width <= 0 && rect.height <= 0) return true;
      const min = Number.isFinite(parseFloat(input.min)) ? parseFloat(input.min) : 0;
      const max = Number.isFinite(parseFloat(input.max)) ? parseFloat(input.max) : 100;
      const val = Number.isFinite(parseFloat(input.value)) ? parseFloat(input.value) : min;
      const ratio = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
      const isVertical = rect.height > rect.width * 1.5;
      const thumbSize = 20;
      const hitRadius = 24;
      if (isVertical) {
        const usableH = Math.max(0, rect.height - thumbSize);
        const thumbY = rect.bottom - (thumbSize * 0.5) - ratio * usableH;
        return Math.abs(clientY - thumbY) <= hitRadius;
      }
      const usableW = Math.max(0, rect.width - thumbSize);
      const thumbX = rect.left + (thumbSize * 0.5) + ratio * usableW;
      return Math.abs(clientX - thumbX) <= hitRadius;
    };
    const guardStart = (e) => {
      const target = e.target;
      if (!target || target.tagName !== 'INPUT' || target.type !== 'range') return;
      const pt = e.touches && e.touches.length > 0 ? e.touches[0] : e;
      if (typeof pt.clientX !== 'number' || typeof pt.clientY !== 'number') return;
      if (!isHitOnThumb(target, pt.clientX, pt.clientY)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('pointerdown', guardStart, { capture: true, passive: false });
    document.addEventListener('mousedown', guardStart, { capture: true, passive: false });
  }

  reset3DStateIfTimelineEmpty() {
    if (!this.project || (Array.isArray(this.project.layers) && this.project.layers.length > 0)) {
      return false;
    }
    let changed = false;
    if (this.viewport3D?.enabled || this.viewport3D?.viewMode !== 'camera' || this.viewport3D?.autoRecord) {
      this.clearPending3DPose?.(false);
      this.viewport3D.enabled = false;
      this.viewport3D.viewMode = 'camera';
      this.viewport3D.axisLock = 'free';
      this.viewport3D.autoRecord = false;
      if (typeof this._getDefaultSceneCam === 'function') {
        this.viewport3D.sceneCam = this._getDefaultSceneCam();
      }
      changed = true;
    }
    if (this.project.camera) {
      const cam = this.project.camera;
      const hasCamKf = Object.values(cam.keyframes || {}).some((arr) => Array.isArray(arr) && arr.length > 0);
      if (
        cam.enabled || hasCamKf ||
        cam.x || cam.y || cam.z || cam.rotX || cam.rotY || cam.rotZ ||
        (Number.isFinite(cam.zoom) && Math.abs(cam.zoom - 1) > 0.001)
      ) {
        cam.enabled = false;
        cam.x = 0;
        cam.y = 0;
        cam.z = 0;
        cam.rotX = 0;
        cam.rotY = 0;
        cam.rotZ = 0;
        cam.zoom = 1;
        cam.keyframes = { x: [], y: [], z: [], rotX: [], rotY: [], rotZ: [], zoom: [] };
        changed = true;
      }
    }
    if (this.project.world3d) {
      const w3d = this.project.world3d;
      if ((w3d.skybox && w3d.skybox !== 'none') || w3d.fogEnabled || w3d.floorEnabled || w3d.enabled) {
        w3d.enabled = false;
        w3d.skybox = 'none';
        w3d.fogEnabled = false;
        w3d.floorEnabled = false;
        changed = true;
      }
    }
    if (changed) {
      this.renderer?.setViewport3DState?.(this.viewport3D);
      this.renderer?.threeWorld?.clearScene?.();
      this._lastNativeSceneJsonSent = '';
      this._lastNativeViewportSig = '';
      this.renderer?.invalidateNativeStaticScene?.();
      this.renderer?.invalidateNativeBakedChunk?.();
      this.syncViewport3DUI?.();
    }
    return changed;
  }

  onTimelineMutated() {
    this.renderer?.invalidateNativeStaticScene?.();
    this.renderer?.invalidateNativeBakedChunk?.();
    this.reset3DStateIfTimelineEmpty();
    TimelineEngine.normalizeTrackZOrder(this.project);
    if (this.project?.settings?.rippleMode !== false && this.project?.layers?.some((l) => l.trackRole === 'main')) {
      TimelineEngine.reflowMainTrack(this.project, 0);
    }
    this.currentFrame = Math.max(0, Math.min(this.getPlayheadMaxFrame(), Math.round(this.currentFrame || 0)));
    this.scheduleAutosave();
    this.updateAllUI();
  }

  _getStoredThemeMode() {
    try {
      const saved = localStorage.getItem('mf_theme_mode');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }

  _getStoredThemePalette(fallback = null) {
    try {
      const direct = localStorage.getItem('mf_theme_palette');
      if (direct) return normalizeThemePalette(direct, DEFAULT_THEME_PALETTE);
      const raw = JSON.parse(localStorage.getItem('lukris_settings_v1') || '{}');
      if (raw?.appearance?.accentColor) {
        return normalizeThemePalette(raw.appearance.accentColor, DEFAULT_THEME_PALETTE);
      }
      return fallback ? normalizeThemePalette(fallback, DEFAULT_THEME_PALETTE) : null;
    } catch {
      return fallback ? normalizeThemePalette(fallback, DEFAULT_THEME_PALETTE) : null;
    }
  }

  _syncThemeButtonsUI(theme) {
    const isLight = theme === 'light';
    const selInp = document.getElementById('selProjectTheme');
    if (selInp) selInp.value = theme;
    const btnDark = document.getElementById('btnThemeDark');
    const btnLight = document.getElementById('btnThemeLight');
    if (btnDark) {
      btnDark.className = isLight
        ? 'btn btn-dark border-secondary-subtle px-2 py-1'
        : 'btn btn-info text-dark fw-semibold px-2 py-1';
    }
    if (btnLight) {
      btnLight.className = isLight
        ? 'btn btn-info text-dark fw-semibold px-2 py-1'
        : 'btn btn-dark border-secondary-subtle px-2 py-1';
    }
  }

  _syncThemePaletteUI(paletteId) {
    const palette = normalizeThemePalette(paletteId, DEFAULT_THEME_PALETTE);
    const entry = getThemePaletteEntry(palette);
    const selInp = document.getElementById('selProjectThemePalette');
    if (selInp) selInp.value = palette;
    const lblAccent = document.getElementById('lblProjectAccentName');
    if (lblAccent) lblAccent.textContent = entry.label;
    document.querySelectorAll('[data-theme-palette-opt]').forEach((btn) => {
      const active = btn.dataset.themePaletteOpt === palette;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
    });
  }

  _loadGlobalPerfSettings() {
    const fallback = { playerEngine: 'native_gpu', hardwareAccel: true, proxyMode: 'auto', previewQuality: 'good' };
    try {
      const raw = JSON.parse(localStorage.getItem('lukris_settings_v1') || '{}');
      const perf = raw?.performance || {};
      return {
        playerEngine: 'native_gpu',
        hardwareAccel: perf.hardwareAccel !== false,
        proxyMode: perf.proxyMode || 'auto',
        previewQuality: normalizePreviewQuality(perf.previewQuality, 'good')
      };
    } catch {
      return fallback;
    }
  }

  _saveGlobalPerfSettings(perfPatch = {}) {
    try {
      const raw = JSON.parse(localStorage.getItem('lukris_settings_v1') || '{}');
      const base = (raw && typeof raw === 'object') ? raw : {};
      const merged = {
        playerEngine: 'native_gpu',
        hardwareAccel: true,
        proxyMode: 'auto',
        previewQuality: 'good',
        lazyThumbnails: true,
        maxCacheMb: 512,
        ...(base.performance || {}),
        ...perfPatch,
        playerEngine: 'native_gpu'
      };
      merged.previewQuality = normalizePreviewQuality(merged.previewQuality, 'good');
      base.performance = merged;
      localStorage.setItem('lukris_settings_v1', JSON.stringify(base));
    } catch {}
  }

  _syncPreviewQualityUI(quality) {
    const q = normalizePreviewQuality(quality, 'good');
    const labels = {
      original: { short: 'Asli', badge: 'Asli · 100% Tajam' },
      good: { short: 'Bagus', badge: 'Bagus · 72% Scale' },
      low: { short: 'Rendah', badge: 'Rendah · 48% Hemat' }
    };
    const info = labels[q] || labels.good;
    if (typeof document === 'undefined') return;
    const lblToolbar = document.getElementById('lblToolbarPreviewQuality');
    if (lblToolbar) lblToolbar.textContent = info.short;
    const badgeSpec = document.getElementById('badgePreviewQualitySpec');
    if (badgeSpec) badgeSpec.textContent = info.badge;
    const selQ = document.getElementById('selSettingPreviewQuality');
    if (selQ) selQ.value = q;
    document.querySelectorAll('[data-preview-quality-pill]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.previewQualityPill === q);
    });
    document.querySelectorAll('[data-preview-quality-opt]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.previewQualityOpt === q);
    });
  }

  setPreviewQuality(quality, showNotice = true) {
    const q = normalizePreviewQuality(quality, 'good');
    this._saveGlobalPerfSettings({ previewQuality: q });
    this.applyPlayerEngineConfig();
    if (!this.isPlaying) {
      this.renderer?.seekVideosForFrame?.(this.project, this.currentFrame, this.mediaMap, false)?.catch?.(() => {});
      this.renderPreview();
    }
    if (showNotice) {
      const name = q === 'original' ? 'Asli (Penuh)' : q === 'low' ? 'Rendah (Hemat CPU/GPU/RAM)' : 'Bagus (Seimbang)';
      this.showToast(`Kualitas Preview: ${name}`);
    }
  }

  syncNativePreviewViewport(force = false) {
    if (!this.isNativeGpuPreviewActive || !window.AndroidBridge?.updateNativePreviewViewport) return;
    const canvasEl = this.renderer?.canvas || document.getElementById('previewCanvas');
    if (!canvasEl) return;
    if (!force && this._lastNativeViewportSig && this.renderer && !this.renderer._viewportRectNeedsSync) {
      return;
    }
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const rect = canvasEl.getBoundingClientRect();
    const visible = !this.activeMediaPreviewId && vw > 0 && vh > 0 && rect.width > 4 && rect.height > 4 && this._nativeSceneOffloadActive !== false;
    const nx = visible ? Math.max(0, rect.left / vw) : 0;
    const ny = visible ? Math.max(0, rect.top / vh) : 0;
    const nw = visible ? Math.max(0, Math.min(1 - nx, rect.width / vw)) : 0;
    const nh = visible ? Math.max(0, Math.min(1 - ny, rect.height / vh)) : 0;
    const sig = `${nx.toFixed(4)}|${ny.toFixed(4)}|${nw.toFixed(4)}|${nh.toFixed(4)}|${visible ? 1 : 0}`;
    if (this.renderer) {
      this.renderer._viewportRectNeedsSync = false;
    }
    if (!force && sig === this._lastNativeViewportSig) return;
    this._lastNativeViewportSig = sig;
    try {
      window.AndroidBridge.updateNativePreviewViewport(nx, ny, nw, nh, visible);
    } catch {}
  }

  _resolveEffectiveEngineState(activeProject = this.project, activeFrame = this.currentFrame, perf = null) {
    const bridgeAvailable = Boolean(
      typeof window !== 'undefined' &&
      window.AndroidBridge?.setNativePreviewConfig &&
      window.AndroidBridge?.renderNativePreviewScene
    );
    if (!bridgeAvailable) {
      return { mode: 'native_gpu', useNative: false, bridgeAvailable: false };
    }
    return { mode: 'native_gpu', useNative: true, bridgeAvailable: true };
  }

  _syncRuntimePreviewEngineState(nativeGpuEnabled, perf, logSwitch = true) {
    const fullNativeCapable = nativeGpuEnabled && Boolean(window.AndroidBridge?.uploadNativeTexture);
    const prevActive = Boolean(this.isNativeGpuPreviewActive);
    this.isNativeGpuPreviewActive = nativeGpuEnabled;
    this._activePreviewEngineEffective = 'native_gpu';
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('mf-native-gpu-active', nativeGpuEnabled);
      document.documentElement.classList.toggle('mf-native-gpu-full', fullNativeCapable);
    }
    const theme = this._getStoredThemeMode() || this.project?.settings?.themeMode || 'dark';
    const activePalette = this._getStoredThemePalette() || this.project?.settings?.themePalette || DEFAULT_THEME_PALETTE;
    const paletteCols = getThemePaletteColors(activePalette, theme);
    const backdropHex = paletteCols?.bg || (theme === 'light' ? '#F1F5F9' : '#0B0E14');
    try {
      window.AndroidBridge?.setNativePreviewQuality?.(perf.previewQuality);
      window.AndroidBridge?.setNativePreviewConfig?.(nativeGpuEnabled, Boolean(perf.hardwareAccel), backdropHex);
    } catch {}
    if (!nativeGpuEnabled) {
      this._nativeSceneOffloadActive = false;
      this._nativeFullOffload = false;
      this._nativeTexTokens.clear();
      this.renderer?.invalidateNativeStaticScene?.();
      this.renderer?.invalidateNativeBakedChunk?.();
      this.renderer?.setNativeOffloadState?.(false, new Set(), false);
      this._lastNativeViewportSig = '';
      try { window.AndroidBridge?.pauseNativePreviewDecoders?.(); } catch {}
      try { window.AndroidBridge?.updateNativePreviewViewport?.(0, 0, 0, 0, false); } catch {}
    } else {
      if (fullNativeCapable) {
        this.renderer?.disposePreviewCompositor?.();
      }
      this.syncNativePreviewViewport(true);
    }
    if (logSwitch && prevActive !== nativeGpuEnabled) {
      this._lastNativeSceneJsonSent = '';
      this._telemetryLogStore?.record(
        'gpu',
        'Native GPU GLES Aktif',
        'info',
        `engine_switch_native_${nativeGpuEnabled}`
      );
    }
  }

  _syncPerfModeCardsUI() {
    if (typeof document === 'undefined') return;
    const selEngine = document.getElementById('selSettingPlayerEngine');
    if (selEngine && selEngine.value !== 'native_gpu') selEngine.value = 'native_gpu';
    document.querySelectorAll('[data-perf-mode-opt]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.perfModeOpt === 'native_gpu');
    });
  }

  applyPlayerEngineConfig() {
    const perf = this._loadGlobalPerfSettings();
    this.renderer?.setGpuPreference?.(perf.hardwareAccel, perf.proxyMode, perf.previewQuality);
    this._syncPreviewQualityUI(perf.previewQuality);
    this._syncPerfModeCardsUI();
    const resolved = this._resolveEffectiveEngineState(this.project, this.currentFrame, perf);
    const nativeGpuEnabled = resolved.useNative;
    this._syncRuntimePreviewEngineState(nativeGpuEnabled, perf, false);
    this._lastNativeSceneJsonSent = '';
    const modeDesc = `Native GPU GLES (${perf.previewQuality.toUpperCase()} · Proxy ${String(perf.proxyMode || 'auto').toUpperCase()} · Akselerasi ${perf.hardwareAccel ? 'ON' : 'CPU Fallback'})`;
    this._telemetryLogStore?.record(
      'gpu',
      modeDesc,
      'info',
      `engine_cfg_native_${nativeGpuEnabled}_${perf.hardwareAccel}_${perf.previewQuality}_${perf.proxyMode}`
    );
    return perf;
  }

  _enqueueProjectVideoProxies(extraItems = null) {
    // Zero-duplication mode (CapCut-style): play & export directly from the target media source
    // without transcoding/duplicating video files into app-internal storage.
    void extraItems;
  }

  _updateProxySettingsStatusLabel() {
    if (typeof document === 'undefined') return;
    const lbl = document.getElementById('lblSettingProxyStatus');
    if (!lbl) return;
    const videos = (this.mediaItems || []).filter((m) => m && m.type === 'video');
    const readyCount = videos.filter((m) => m.proxyStatus === 'ready').length;
    let workerStatus = this._proxyWorkerStatus;
    if (!workerStatus && typeof window !== 'undefined' && window.AndroidBridge?.getProxyWorkerStatusJson) {
      try { workerStatus = JSON.parse(window.AndroidBridge.getProxyWorkerStatusJson() || 'null'); } catch {}
    }
    const dec = this.renderer?.evaluateProjectProxy?.(this.project, this.currentFrame, false);
    const busy = (Number(workerStatus?.queued) || 0) + (Number(workerStatus?.processing) || 0);
    const activeTxt = dec?.useProxy
      ? 'Proxy aktif otomatis untuk semua video'
      : 'Full-Res Preview (Mode Manual)';
    lbl.textContent = `${activeTxt} · Proxy siap: ${readyCount}/${videos.length}${busy > 0 ? ` · Memproses ${busy}...` : ''}`;
  }

  applyThemeMode(mode) {
    const theme = mode === 'light' ? 'light' : 'dark';
    const isLight = theme === 'light';
    try {
      localStorage.setItem('mf_theme_mode', theme);
      const raw = JSON.parse(localStorage.getItem('lukris_settings_v1') || '{}');
      const base = (raw && typeof raw === 'object') ? raw : {};
      base.appearance = { ...(base.appearance || {}), theme };
      localStorage.setItem('lukris_settings_v1', JSON.stringify(base));
    } catch {}
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-bs-theme', theme);
      document.documentElement.classList.toggle('mf-theme-light', isLight);
      document.documentElement.classList.toggle('lk-theme-light', isLight);
      document.body?.classList.toggle('mf-theme-light', isLight);
    }
    this._syncThemeButtonsUI(theme);
    this.applyPlayerEngineConfig();
    this.timelineView?.redrawRulerOnly();
  }

  applyThemePalette(paletteId, persist = true) {
    const palette = normalizeThemePalette(paletteId, DEFAULT_THEME_PALETTE);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-lk-accent', palette);
    }
    if (persist) {
      try {
        localStorage.setItem('mf_theme_palette', palette);
        const raw = JSON.parse(localStorage.getItem('lukris_settings_v1') || '{}');
        const base = (raw && typeof raw === 'object') ? raw : {};
        base.appearance = { ...(base.appearance || {}), accentColor: palette };
        localStorage.setItem('lukris_settings_v1', JSON.stringify(base));
      } catch {}
    }
    this._syncThemePaletteUI(palette);
    const theme = this._getStoredThemeMode() || this.project?.settings?.themeMode || 'dark';
    const paletteCols = getThemePaletteColors(palette, theme);
    try {
      const perf = this._loadGlobalPerfSettings();
      window.AndroidBridge?.setNativePreviewConfig?.(
        Boolean(this.isNativeGpuPreviewActive),
        Boolean(perf.hardwareAccel),
        paletteCols?.bg || (theme === 'light' ? '#F1F5F9' : '#0B0E14')
      );
    } catch {}
    this.panels?.textTplThumbCache?.clear?.();
    this.timelineView?.redrawRulerOnly?.();
    this.timelineView?.render?.(this.project, this.currentFrame, this.selectedLayerId, this.audioEngine, this.mediaMap);
    this.renderPreview?.();
    if (this._activeSettingsTab === 'monitor') {
      this._renderTelemetryChart?.();
    }
  }

  setSaveState(isSaved, opts = {}) {
    if (opts?.mode === 'saving') {
      this._saveStateMode = 'saving';
    } else if (opts?.mode === 'error') {
      this._saveStateMode = 'error';
      this._autosaveFailed = true;
      this._autosaveErrorMsg = String(opts?.errorMsg || 'Autosave gagal');
    } else if (isSaved) {
      this._saveStateMode = 'saved';
      this._autosaveFailed = false;
      this._autosaveErrorMsg = '';
      this._lastSavedAtMs = Date.now();
    } else {
      this._saveStateMode = 'saving';
    }
    this.updateHealthIndicator({ probeNative: false });
  }

  scheduleAutosave() {
    this._saveSeq += 1;
    this.setSaveState(false, { mode: 'saving' });
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => {
      this._flushCoalescedAutosave();
    }, 400);
  }

  async _flushCoalescedAutosave() {
    if (this._saveInFlight) {
      this._savePending = true;
      return;
    }
    this._saveInFlight = true;
    try {
      do {
        this._savePending = false;
        const seq = this._saveSeq;
        try {
          await ProjectStorage.saveProject(this.project);
          if (seq === this._saveSeq && !this._savePending) {
            this.setSaveState(true);
          }
        } catch (err) {
          console.error('Autosave failed:', err);
          this.setSaveState(false, {
            mode: 'error',
            errorMsg: err?.message || 'Gagal menyimpan otomatis'
          });
        }
      } while (this._savePending);
    } finally {
      this._saveInFlight = false;
    }
  }

  startHealthMonitor() {
    this.stopHealthMonitor();
    this.updateHealthIndicator({ probeNative: false });
    this._healthMonitorTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const shouldProbe = !this.isPlaying;
      this.updateHealthIndicator({ probeNative: shouldProbe });
    }, 3500);
  }

  stopHealthMonitor() {
    if (this._healthMonitorTimer) {
      clearInterval(this._healthMonitorTimer);
      this._healthMonitorTimer = null;
    }
    if (this._healthColorCycleTimer) {
      clearInterval(this._healthColorCycleTimer);
      this._healthColorCycleTimer = null;
    }
    if (this._healthRefreshTimer) {
      clearTimeout(this._healthRefreshTimer);
      this._healthRefreshTimer = null;
    }
    this.hideHealthStatusTooltip?.();
  }

  scheduleHealthIndicatorRefresh() {
    if (this._healthRefreshTimer) return;
    this._healthRefreshTimer = setTimeout(() => {
      this._healthRefreshTimer = null;
      this.updateHealthIndicator({ probeNative: false });
    }, 80);
  }

  collectActiveHealthWarnings(snapshot = null) {
    const now = Date.now();
    const warnings = [];
    const m = snapshot || this._lastTelemetrySnapshot || null;

    if (this._autosaveFailed || this._saveStateMode === 'error') {
      warnings.push({
        id: 'autosave_error',
        colorKey: 'red',
        label: this._autosaveErrorMsg || 'Autosave gagal menyimpan perubahan'
      });
    }

    const recentErrorLogs = _mfJsRuntimeLogs.filter(
      (entry) => entry && entry.level === 'error' && (now - Number(entry.ts || 0)) <= 25000
    );
    const glErrors = Number(m?.glDrawErrorCount ?? 0);
    if (glErrors > this._lastGlErrorBaseline) {
      this._lastGlErrorBaseline = glErrors;
      this._lastGlErrorSeenAtMs = now;
    }
    const recentGlError = (m && m.lastRenderPassOk === false) ||
      (this._lastGlErrorSeenAtMs > 0 && (now - this._lastGlErrorSeenAtMs) <= 25000);
    if ((recentErrorLogs.length > 0 || recentGlError) && !warnings.some((w) => w.colorKey === 'red')) {
      warnings.push({
        id: 'system_error',
        colorKey: 'red',
        label: recentGlError
          ? `Error render GPU${m?.lastGlError ? `: ${m.lastGlError}` : ''}`
          : `Error runtime (${recentErrorLogs[recentErrorLogs.length - 1]?.message || 'lihat log'})`
      });
    }

    const missingMedia = (this.mediaItems || []).filter((item) => item && item.mediaMissing);
    if (missingMedia.length > 0) {
      warnings.push({
        id: 'media_missing',
        colorKey: 'amber',
        label: `Media hilang (${missingMedia.length} file tidak ditemukan)`
      });
    }

    if (m) {
      const thermalHot = m.isThrottling === true ||
        (Number.isFinite(Number(m.thermalCode)) && Number(m.thermalCode) >= 2) ||
        (m.batteryTempC !== null && m.batteryTempC >= 41) ||
        (m.maxSensorTempC !== null && m.maxSensorTempC >= 52);
      if (thermalHot) {
        const tempVal = m.batteryTempC !== null ? m.batteryTempC : m.maxSensorTempC;
        const tempSuffix = tempVal !== null ? ` (${Number(tempVal).toFixed(1)}°C)` : '';
        warnings.push({
          id: 'thermal_warn',
          colorKey: 'orange',
          label: `Suhu perangkat tinggi / throttling${tempSuffix}`
        });
      }
    }

    const recentTrim = this._lastMemoryTrimAtMs > 0 && (now - this._lastMemoryTrimAtMs) <= 25000;
    const highMemPressure = m?.memoryPressure === 'High' || m?.memoryPressure === 'Critical';
    const highRamPct = m?.ramPct !== null && m?.ramPct !== undefined && Number(m.ramPct) >= 85;
    if (highMemPressure || highRamPct || recentTrim) {
      const ramInfo = m?.ramPct !== null && m?.ramPct !== undefined ? ` (${Math.round(Number(m.ramPct))}%)` : '';
      warnings.push({
        id: 'memory_warn',
        colorKey: 'magenta',
        label: `Tekanan RAM/memori tinggi${ramInfo}`
      });
    }

    const audioDropouts = Number(m?.audio?.dropoutCount ?? 0);
    if (audioDropouts > this._lastAudioDropoutBaseline) {
      this._lastAudioDropoutBaseline = audioDropouts;
      this._lastAudioDropoutAtMs = now;
    }
    const recentAudioDropout = Boolean(m?.audio?.lastError) ||
      (this._lastAudioDropoutAtMs > 0 && (now - this._lastAudioDropoutAtMs) <= 20000);
    const perfOverload = Boolean(
      (this.isPlaying && m && Number(m.frameBudgetPct) > 92) ||
      (m?.cpuAppPct !== null && m?.cpuAppPct !== undefined && Number(m.cpuAppPct) >= 82)
    );
    const recentWarnLogs = _mfJsRuntimeLogs.filter(
      (entry) => entry && entry.level === 'warn' && entry.source !== 'Media' && (now - Number(entry.ts || 0)) <= 20000
    );
    if (recentAudioDropout || perfOverload || recentWarnLogs.length > 0) {
      const label = recentAudioDropout
        ? 'Gangguan / dropout audio'
        : perfOverload
          ? 'Beban CPU/GPU tinggi'
          : `Peringatan runtime (${recentWarnLogs[recentWarnLogs.length - 1]?.message || 'peringatan'})`;
      warnings.push({
        id: 'perf_audio_warn',
        colorKey: 'cyan',
        label
      });
    }

    return warnings;
  }

  updateHealthIndicator({ probeNative = false } = {}) {
    const now = Date.now();
    if (probeNative && (now - this._lastHealthTelemetryAtMs) >= 1800) {
      try {
        this._lastTelemetrySnapshot = this.collectRealtimeSystemTelemetry();
        this._lastHealthTelemetryAtMs = now;
      } catch {}
    }

    const warnings = this.collectActiveHealthWarnings(this._lastTelemetrySnapshot);
    this._activeHealthWarnings = warnings;
    const sig = warnings.map((w) => `${w.id}:${w.colorKey}`).join('|');

    if (warnings.length > 1) {
      if (sig !== this._healthWarningSig) {
        this._healthWarningSig = sig;
        this._healthWarningCycleIdx = 0;
      }
      if (!this._healthColorCycleTimer) {
        this._healthColorCycleTimer = setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          if (!this._activeHealthWarnings || this._activeHealthWarnings.length <= 1) {
            clearInterval(this._healthColorCycleTimer);
            this._healthColorCycleTimer = null;
            return;
          }
          this._healthWarningCycleIdx = (this._healthWarningCycleIdx + 1) % this._activeHealthWarnings.length;
          this._applyHealthBadgeVisual(this._activeHealthWarnings, this._healthWarningCycleIdx);
        }, 850);
      }
    } else {
      this._healthWarningSig = sig;
      this._healthWarningCycleIdx = 0;
      if (this._healthColorCycleTimer) {
        clearInterval(this._healthColorCycleTimer);
        this._healthColorCycleTimer = null;
      }
    }

    this._applyHealthBadgeVisual(warnings, this._healthWarningCycleIdx);
  }

  _applyHealthBadgeVisual(warnings = [], cycleIdx = 0) {
    const badge = document.getElementById('badgeSaveState');
    if (!badge) return;

    const allStateClasses = [
      'is-saved',
      'is-saving',
      'is-unsaved',
      'is-warn-red',
      'is-warn-amber',
      'is-warn-orange',
      'is-warn-magenta',
      'is-warn-cyan'
    ];
    badge.classList.remove(...allStateClasses);

    if (!warnings || warnings.length === 0) {
      const isSaving = this._saveStateMode === 'saving';
      badge.classList.add(isSaving ? 'is-saving' : 'is-saved');
      const statusText = isSaving
        ? 'Semua aman · Autosave sedang menyimpan...'
        : 'Semua aman · Autosave berjalan';
      badge.title = statusText;
      badge.setAttribute('aria-label', statusText);
      return;
    }

    const active = warnings[cycleIdx % warnings.length] || warnings[0];
    badge.classList.add(`is-warn-${active.colorKey}`);
    const summary = warnings.map((w) => w.label).join(' · ');
    const fullText = warnings.length > 1
      ? `${warnings.length} peringatan: ${summary}`
      : `Peringatan: ${summary}`;
    badge.title = fullText;
    badge.setAttribute('aria-label', fullText);

    const tooltipEl = typeof document !== 'undefined' ? document.getElementById('mfHealthStatusTooltip') : null;
    if (tooltipEl && !tooltipEl.classList.contains('d-none')) {
      this._renderHealthStatusTooltip(warnings, cycleIdx);
    }
  }

  _getHealthColorHex(colorKey = 'green') {
    switch (colorKey) {
      case 'red': return '#ef4444';
      case 'amber': return '#facc15';
      case 'orange': return '#fb923c';
      case 'magenta': return '#d946ef';
      case 'cyan': return getActiveDocumentAccentColors().accent;
      case 'saving': return '#4ade80';
      default: return '#22c55e';
    }
  }

  _getHealthCategoryTitle(warnId = '') {
    switch (warnId) {
      case 'autosave_error': return 'Autosave Gagal';
      case 'system_error': return 'Error Sistem / GPU';
      case 'media_missing': return 'Media Hilang';
      case 'thermal_warn': return 'Suhu Tinggi';
      case 'memory_warn': return 'Memori / RAM';
      case 'perf_audio_warn': return 'Performa / Audio';
      default: return 'Peringatan';
    }
  }

  _formatClockTime(ms) {
    if (!ms || !Number.isFinite(Number(ms))) return '';
    const d = new Date(Number(ms));
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  _ensureHealthStatusTooltipEl() {
    if (typeof document === 'undefined') return null;
    let el = document.getElementById('mfHealthStatusTooltip');
    if (!el) {
      el = document.createElement('div');
      el.id = 'mfHealthStatusTooltip';
      el.className = 'mf-health-tooltip d-none';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Status Sistem dan Autosave');
      document.body.appendChild(el);
    }
    return el;
  }

  _positionHealthStatusTooltip(tooltipEl, badgeEl) {
    if (!tooltipEl || !badgeEl) return;
    const rect = badgeEl.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 360;
    const popW = Math.min(304, Math.max(220, vw - 16));
    tooltipEl.style.width = `${Math.round(popW)}px`;

    let left = rect.left + (rect.width / 2) - 42;
    if (left < 8) left = 8;
    if (left + popW > vw - 8) left = Math.max(8, vw - popW - 8);
    const top = Math.max(8, rect.bottom + 8);
    const arrowLeft = Math.max(16, Math.min(popW - 16, (rect.left + rect.width / 2) - left));

    tooltipEl.style.left = `${Math.round(left)}px`;
    tooltipEl.style.top = `${Math.round(top)}px`;
    tooltipEl.style.setProperty('--ht-arrow-left', `${Math.round(arrowLeft)}px`);
  }

  _renderHealthStatusTooltip(warnings = [], cycleIdx = 0) {
    const tooltipEl = this._ensureHealthStatusTooltipEl();
    const badgeEl = document.getElementById('badgeSaveState');
    if (!tooltipEl || !badgeEl) return;

    const hasWarnings = Array.isArray(warnings) && warnings.length > 0;
    const isSaving = this._saveStateMode === 'saving';
    const activeWarn = hasWarnings ? (warnings[cycleIdx % warnings.length] || warnings[0]) : null;
    const accentColor = hasWarnings
      ? this._getHealthColorHex(activeWarn.colorKey)
      : this._getHealthColorHex(isSaving ? 'saving' : 'green');

    tooltipEl.style.setProperty('--ht-accent', accentColor);
    tooltipEl.textContent = '';

    const hdr = document.createElement('div');
    hdr.className = 'mf-health-tooltip-hdr';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'mf-health-tooltip-title-wrap';

    const led = document.createElement('span');
    led.className = 'mf-health-tooltip-led';

    const titleEl = document.createElement('span');
    titleEl.className = 'mf-health-tooltip-title';
    if (hasWarnings) {
      titleEl.textContent = warnings.some((w) => w.colorKey === 'red')
        ? 'Error Terdeteksi'
        : 'Peringatan Sistem';
    } else {
      titleEl.textContent = isSaving ? 'Menyimpan Proyek...' : 'Semua Baik & Aman';
    }

    titleWrap.appendChild(led);
    titleWrap.appendChild(titleEl);

    const badgePill = document.createElement('span');
    badgePill.className = 'mf-health-tooltip-badge';
    badgePill.textContent = hasWarnings
      ? `${warnings.length} Warning`
      : (isSaving ? 'AUTOSAVE...' : 'AUTOSAVE OK');

    hdr.appendChild(titleWrap);
    hdr.appendChild(badgePill);
    tooltipEl.appendChild(hdr);

    const listEl = document.createElement('div');
    listEl.className = 'mf-health-tooltip-list';

    const appendRow = (dotColor, labelText, valueText) => {
      const row = document.createElement('div');
      row.className = 'mf-health-tooltip-row';

      const dot = document.createElement('span');
      dot.className = 'mf-health-tooltip-row-dot';
      dot.style.backgroundColor = dotColor;
      dot.style.boxShadow = `0 0 6px ${dotColor}`;

      const textWrap = document.createElement('div');
      const strong = document.createElement('span');
      strong.className = 'mf-health-tooltip-row-label';
      strong.textContent = `${labelText}: `;
      const spanVal = document.createElement('span');
      spanVal.textContent = valueText;

      textWrap.appendChild(strong);
      textWrap.appendChild(spanVal);
      row.appendChild(dot);
      row.appendChild(textWrap);
      listEl.appendChild(row);
    };

    const savedTime = this._formatClockTime(this._lastSavedAtMs);
    const saveLine = this._autosaveFailed
      ? (this._autosaveErrorMsg || 'Gagal menyimpan perubahan')
      : isSaving
        ? 'Sedang menyimpan perubahan...'
        : (savedTime ? `Aktif & tersimpan (${savedTime})` : 'Aktif & tersimpan');

    if (hasWarnings) {
      for (const w of warnings) {
        appendRow(
          this._getHealthColorHex(w.colorKey),
          this._getHealthCategoryTitle(w.id),
          w.label
        );
      }
      if (!this._autosaveFailed) {
        appendRow('#22c55e', 'Autosave', saveLine);
      }
    } else {
      appendRow('#22c55e', 'Autosave', saveLine);
      const totalMedia = (this.mediaItems || []).length;
      appendRow(
        '#22c55e',
        'Media',
        totalMedia > 0 ? `Semua terhubung (${totalMedia} file)` : 'Tidak ada media hilang'
      );

      const m = this._lastTelemetrySnapshot;
      const perfParts = [];
      if (m?.ramPct !== null && m?.ramPct !== undefined) perfParts.push(`RAM ${Math.round(Number(m.ramPct))}%`);
      const tempVal = m?.batteryTempC !== null && m?.batteryTempC !== undefined
        ? m.batteryTempC
        : m?.maxSensorTempC;
      if (tempVal !== null && tempVal !== undefined) perfParts.push(`Suhu ${Number(tempVal).toFixed(1)}°C`);
      appendRow(
        '#22c55e',
        'Sistem',
        perfParts.length > 0 ? `Normal (${perfParts.join(' · ')})` : 'Performa, RAM & render stabil'
      );
    }

    tooltipEl.appendChild(listEl);

    const foot = document.createElement('div');
    foot.className = 'mf-health-tooltip-foot';
    const footLeft = document.createElement('span');
    footLeft.textContent = `Cek terakhir ${this._formatClockTime(Date.now())}`;
    const footRight = document.createElement('span');
    footRight.textContent = 'Ketuk luar untuk tutup';
    foot.appendChild(footLeft);
    foot.appendChild(footRight);
    tooltipEl.appendChild(foot);

    this._positionHealthStatusTooltip(tooltipEl, badgeEl);
  }

  showHealthStatusTooltip() {
    const badgeEl = document.getElementById('badgeSaveState');
    const tooltipEl = this._ensureHealthStatusTooltipEl();
    if (!badgeEl || !tooltipEl) return;
    this.updateHealthIndicator({ probeNative: true });
    tooltipEl.classList.remove('d-none');
    badgeEl.classList.add('is-tooltip-open');
    badgeEl.setAttribute('aria-expanded', 'true');
    this._renderHealthStatusTooltip(this._activeHealthWarnings || [], this._healthWarningCycleIdx || 0);
  }

  hideHealthStatusTooltip() {
    const badgeEl = document.getElementById('badgeSaveState');
    const tooltipEl = typeof document !== 'undefined' ? document.getElementById('mfHealthStatusTooltip') : null;
    if (tooltipEl) tooltipEl.classList.add('d-none');
    if (badgeEl) {
      badgeEl.classList.remove('is-tooltip-open');
      badgeEl.setAttribute('aria-expanded', 'false');
    }
  }

  toggleHealthStatusTooltip() {
    const tooltipEl = typeof document !== 'undefined' ? document.getElementById('mfHealthStatusTooltip') : null;
    if (tooltipEl && !tooltipEl.classList.contains('d-none')) {
      this.hideHealthStatusTooltip();
    } else {
      this.showHealthStatusTooltip();
    }
  }

  updateUndoRedoButtons() {
    const canUndo = this.history.canUndo();
    const canRedo = this.history.canRedo();
    const undoBtn = document.getElementById('btnUndo');
    const redoBtn = document.getElementById('btnRedo');
    if (undoBtn) undoBtn.disabled = !canUndo;
    if (redoBtn) redoBtn.disabled = !canRedo;
    document.querySelectorAll('[data-sheet-undo]').forEach((btn) => {
      btn.disabled = !canUndo;
    });
    document.querySelectorAll('[data-sheet-redo]').forEach((btn) => {
      btn.disabled = !canRedo;
    });
  }

  updateSnapButtonState(modifierBypass = this.timelineView?._modifierHeld) {
    const snapBtn = document.getElementById('btnToggleSnap');
    if (!snapBtn) return;
    const enabled = Boolean(this.project?.settings?.snapToTimeline);
    const bypassed = enabled && Boolean(modifierBypass);
    snapBtn.classList.toggle('active', enabled);
    snapBtn.classList.toggle('snap-bypassed', bypassed);
    snapBtn.title = bypassed
      ? 'Snapping nonaktif sementara (Modifier ditahan)'
      : enabled
        ? 'Snap: ON (Tahan Alt/Shift/Ctrl saat drag untuk matikan sementara)'
        : 'Snap: OFF';
  }

  updateProjectTitleDisplay() {
    const rawName = String(this.project?.name || 'Untitled Project').trim() || 'Untitled Project';
    const btnRename = document.getElementById('btnRenameQuick');
    if (btnRename) {
      btnRename.title = rawName;
      btnRename.setAttribute('aria-label', `Project Name: ${rawName}`);
    }
    const viewport = document.getElementById('lblProjectName');
    if (!viewport) return;
    const isLong = rawName.length > 18;
    const track = viewport.querySelector('.mf-project-name-track');
    if (!track) {
      viewport.textContent = isLong ? rawName.slice(0, 18) : rawName;
      return;
    }
    viewport.classList.toggle('is-marquee', isLong);
    if (isLong) {
      const durSec = Math.max(7, Math.min(18, rawName.length * 0.34));
      viewport.style.setProperty('--mf-marquee-dur', `${durSec.toFixed(1)}s`);
      if (viewport.dataset.lastMarqueeName !== rawName) {
        viewport.dataset.lastMarqueeName = rawName;
        track.innerHTML = '';
        const spanA = document.createElement('span');
        spanA.className = 'mf-project-name-text';
        spanA.textContent = rawName;
        const spanB = document.createElement('span');
        spanB.className = 'mf-project-name-text';
        spanB.setAttribute('aria-hidden', 'true');
        spanB.textContent = rawName;
        track.appendChild(spanA);
        track.appendChild(spanB);
      }
    } else {
      if (viewport.dataset.lastMarqueeName !== rawName || track.children.length !== 1) {
        viewport.dataset.lastMarqueeName = rawName;
        track.innerHTML = '';
        const spanA = document.createElement('span');
        spanA.className = 'mf-project-name-text';
        spanA.textContent = rawName;
        track.appendChild(spanA);
      }
    }
  }

  updateAllUI() {
    this.updateProjectTitleDisplay();
    this.updateSnapButtonState();
    document.getElementById('btnToggleRipple')?.classList.toggle('active', this.project.settings?.rippleMode !== false);
    const trackOn = Boolean(this.trackerState.active);
    document.getElementById('btnOpenTrackerQuick')?.classList.toggle('tracking-active', trackOn);
    document.getElementById('btnToolbarHamburger')?.classList.toggle('tracking-active', trackOn);
    document.getElementById('badgeTrackerState')?.classList.toggle('d-none', !trackOn);
    const btnCompactAll = document.getElementById('btnCompactAllTracks');
    if (btnCompactAll) {
      const hasAnyLayers = this.project.layers.length > 0;
      const singleTracks = this.project.layers.filter((l) => l.trackRole !== 'main');
      const hasMain = this.project.layers.some((l) => l.trackRole === 'main');
      const allCompact = hasAnyLayers &&
        singleTracks.every((l) => Boolean(l.trackCompact)) &&
        (!hasMain || Boolean(this.project.settings?.mainTrackCompact));
      btnCompactAll.classList.toggle('active', allCompact);
      const ic = btnCompactAll.querySelector('i');
      if (ic) ic.className = allCompact ? 'bi bi-arrows-expand' : 'bi bi-arrows-collapse';
    }
    this.syncViewport3DUI();
    this.syncMotionBlurUI();
    this.syncPlayMoreActionsUI();
    this.updateExportSpecPill();

    this.updateUndoRedoButtons();
    this.updateTransportLabels();
    this.timelineView.multiSelectMode = Boolean(this.multiSelectMode);
    this.timelineView.selectedLayerIds = new Set(this.selectedLayerIds);
    this.timelineView.render(this.project, this.currentFrame, this.selectedLayerId, this.audioEngine, this.mediaMap);
    const totalGroupCount = Math.max(this.timelineView.checkedLayerIds.size, this.selectedLayerIds.size);
    document.getElementById('btnGroupChecked')?.classList.toggle('d-none', totalGroupCount < 2);
    this.renderPreview();
    this.panels.refreshAll();
    this.renderBottomToolbar();
  }

  isProjectMotionBlurEnabled() {
    if (this.project?.settings?.motionBlur !== undefined) {
      return Boolean(this.project.settings.motionBlur);
    }
    if (this.project?.camera?.motionBlur !== undefined) {
      return Boolean(this.project.camera.motionBlur);
    }
    return true;
  }

  syncMotionBlurUI() {
    const enabled = this.isProjectMotionBlurEnabled();
    const btn = document.getElementById('btnToggleMotionBlur');
    const badge = document.getElementById('badgeMotionBlurState');
    if (btn) {
      btn.classList.toggle('is-active', enabled);
      btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      btn.title = enabled
        ? 'Motion Blur: ON (Ketuk untuk mematikan)'
        : 'Motion Blur: OFF (Ketuk untuk mengaktifkan)';
    }
    if (badge) {
      badge.textContent = enabled ? 'ON' : 'OFF';
    }
    const mbChk = document.getElementById('chkSettingMotionBlur');
    if (mbChk) mbChk.checked = enabled;
    const camMbChk = document.getElementById('camMotionBlur');
    if (camMbChk) camMbChk.checked = enabled;
  }

  setProjectMotionBlur(enabled, showNotice = true) {
    const next = Boolean(enabled);
    this.mutateProject(() => {
      if (!this.project.settings) this.project.settings = {};
      if (!this.project.camera) this.project.camera = {};
      this.project.settings.motionBlur = next;
      this.project.camera.motionBlur = next;
    });
    this.syncMotionBlurUI();
    if (showNotice) {
      this.showToast(`Motion Blur: ${next ? 'ON' : 'OFF'}`);
    }
  }

  getValidSelectedLayerIds() {
    const layers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const validSet = new Set(layers.map((l) => l.id));
    const ids = [...(this.selectedLayerIds || [])].filter((id) => validSet.has(id));
    if (ids.length === 0 && this.selectedLayerId && validSet.has(this.selectedLayerId)) {
      ids.push(this.selectedLayerId);
    }
    return ids;
  }

  setMultiSelectMode(enabled, opts = {}) {
    const next = Boolean(enabled);
    this.multiSelectMode = next;
    if (next && this.selectedLayerId && (!this.selectedLayerIds || this.selectedLayerIds.size === 0)) {
      this.selectedLayerIds = new Set([this.selectedLayerId]);
    }
    if (this.timelineView) {
      this.timelineView.multiSelectMode = next;
    }
    this.syncPlayMoreActionsUI();
    if (!opts.skipUpdateAll) {
      this.updateAllUI();
    }
    if (!opts.silent) {
      const count = this.getValidSelectedLayerIds().length;
      if (next) {
        this.showToast(
          count > 0
            ? `Mode Pilih Beberapa aktif (${count} dipilih) — ketuk klip lain lalu tekan Selesai`
            : 'Mode Pilih Beberapa aktif — ketuk beberapa klip lalu tekan Selesai'
        );
      } else {
        this.showToast(count > 0 ? `Selesai memilih (${count} klip terpilih)` : 'Mode Pilih Beberapa selesai');
      }
    }
  }

  syncPlayMoreActionsUI() {
    const layers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const selectedIds = this.getValidSelectedLayerIds();
    const count = selectedIds.length;
    const selectedLayers = selectedIds
      .map((id) => layers.find((l) => l.id === id))
      .filter(Boolean);
    const multiOn = Boolean(this.multiSelectMode);

    if (this.copyStylePickSourceId && !layers.some((l) => l.id === this.copyStylePickSourceId)) {
      this.copyStylePickSourceId = null;
    }
    const copyPickActive = Boolean(this.copyStylePickSourceId);
    if (this.timelineView) {
      this.timelineView.copyStylePickSourceId = this.copyStylePickSourceId || null;
    }

    const moreBtn = document.getElementById('btnPlayMoreDropdown');
    const moreBadge = document.getElementById('badgePlayMultiCount');
    if (moreBtn) {
      moreBtn.classList.toggle('is-multi-active', multiOn || count > 1 || copyPickActive);
    }
    if (moreBadge) {
      const showMoreBadge = multiOn || count > 1;
      moreBadge.classList.toggle('d-none', !showMoreBadge);
      moreBadge.textContent = String(count);
    }

    const multiBtn = document.getElementById('btnPlayMultiSelect');
    const multiMenuBadge = document.getElementById('badgeMenuMultiCount');
    const doneBtn = document.getElementById('btnPlayMultiDone');
    if (multiBtn) {
      multiBtn.classList.toggle('is-active', multiOn);
    }
    if (multiMenuBadge) {
      const showMenuBadge = multiOn || count > 1;
      multiMenuBadge.classList.toggle('d-none', !showMenuBadge);
      multiMenuBadge.textContent = String(count);
    }
    if (doneBtn) {
      doneBtn.classList.toggle('d-none', !multiOn);
    }

    const allSameGroup = Boolean(
      selectedLayers.length >= 2 &&
      selectedLayers[0].groupId &&
      selectedLayers.every((l) => l.groupId === selectedLayers[0].groupId)
    );
    const singleGrouped = Boolean(selectedLayers.length === 1 && selectedLayers[0].groupId);
    const isUngroupAction = allSameGroup || singleGrouped;
    const anyGrouped = selectedLayers.some((l) => Boolean(l.groupId));
    const activeGroupSize = isUngroupAction && selectedLayers[0]?.groupId
      ? layers.filter((l) => l.groupId === selectedLayers[0].groupId).length
      : selectedLayers.length;

    const grpBtn = document.getElementById('btnPlayGroupLayers');
    const grpIcon = document.getElementById('iconPlayGroupLayers');
    const grpLbl = document.getElementById('lblPlayGroupLayers');
    const grpBadge = document.getElementById('badgePlayGroupState');
    if (grpBtn) {
      grpBtn.classList.toggle('is-active', isUngroupAction);
      grpBtn.classList.toggle('opacity-75', !isUngroupAction && count < 2);
    }
    if (grpIcon) {
      grpIcon.className = isUngroupAction
        ? 'bi bi-diagram-2 text-warning'
        : count >= 2
          ? 'bi bi-collection text-info'
          : 'bi bi-collection text-secondary';
    }
    if (grpLbl) {
      if (isUngroupAction) grpLbl.textContent = 'Lepas Grup';
      else if (count >= 2) grpLbl.textContent = anyGrouped ? 'Gabung Grup Baru' : 'Grup Item';
      else grpLbl.textContent = 'Grup (Pilih 2+)';
    }
    if (grpBadge) {
      const showGrpBadge = isUngroupAction || count >= 2;
      grpBadge.classList.toggle('d-none', !showGrpBadge);
      if (showGrpBadge) grpBadge.textContent = String(activeGroupSize);
    }

    const floatBar = document.getElementById('multiSelectFloatingBar');
    const floatCount = document.getElementById('lblMultiSelectBarCount');
    const floatGroupBtn = document.getElementById('btnMultiSelectBarGroup');
    if (floatBar) {
      floatBar.classList.toggle('d-none', !multiOn);
    }
    if (floatCount) {
      floatCount.textContent = `Pilih klip: ${count}`;
    }
    if (floatGroupBtn) {
      const showFloatGrp = isUngroupAction || count >= 2;
      floatGroupBtn.classList.toggle('d-none', !showFloatGrp);
      const span = floatGroupBtn.querySelector('span');
      if (span) span.textContent = isUngroupAction ? 'Lepas Grup' : `Grup (${count})`;
    }

    // Copy Style: hidden by default, shown ONLY when >= 1 item is selected on timeline
    const copySection = document.getElementById('playCopyStyleSection');
    const copyBtn = document.getElementById('btnPlayCopyStyle');
    const copyLbl = document.getElementById('lblPlayCopyStyle');
    if (copySection) {
      copySection.classList.toggle('d-none', count === 0);
    }
    if (copyBtn) {
      copyBtn.classList.toggle('is-active', copyPickActive);
      copyBtn.disabled = count === 0;
    }
    if (copyLbl) {
      copyLbl.textContent = copyPickActive ? 'Copy Style (Pilih Target...)' : 'Copy Style';
    }

    const pickBanner = document.getElementById('copyStylePickBanner');
    const pickBannerLbl = document.getElementById('lblCopyStylePickBanner');
    if (pickBanner) {
      pickBanner.classList.toggle('d-none', !copyPickActive);
    }
    if (pickBannerLbl && copyPickActive) {
      const srcLayer = layers.find((l) => l.id === this.copyStylePickSourceId);
      const srcName = srcLayer?.name ? `«${srcLayer.name}»` : 'item terpilih';
      pickBannerLbl.textContent = `Copy Style ${srcName} · Klik item tujuan`;
    }

    const dupBtn = document.getElementById('btnPlayDuplicateClip');
    const dupLbl = document.getElementById('lblPlayDuplicateClip');
    if (dupBtn) dupBtn.disabled = count === 0;
    if (dupLbl) dupLbl.textContent = count > 1 ? `Duplikat (${count})` : 'Duplikat';

    const delBtn = document.getElementById('btnPlayDeleteClip');
    const delLbl = document.getElementById('lblPlayDeleteClip');
    if (delBtn) delBtn.disabled = count === 0;
    if (delLbl) delLbl.textContent = count > 1 ? `Hapus (${count})` : 'Hapus';
  }

  refreshTimelineOnly() {
    this.timelineView.selectedLayerIds = new Set(this.selectedLayerIds);
    this.timelineView.render(this.project, this.currentFrame, this.selectedLayerId, this.audioEngine, this.mediaMap);
    const totalGroupCount = Math.max(this.timelineView.checkedLayerIds.size, this.selectedLayerIds.size);
    document.getElementById('btnGroupChecked')?.classList.toggle('d-none', totalGroupCount < 2);
  }

  getEffectiveLayerTransform(layer, frame = this.currentFrame) {
    if (!layer) return null;
    const base = KeyframeEngine.getTransformAtFrame(layer, frame);
    const f = Math.round(frame);
    if (this._pending3DLayerPose && this._pending3DLayerPose.layerId === layer.id && this._pending3DLayerPose.frame === f) {
      return { ...base, ...this._pending3DLayerPose.props };
    }
    return base;
  }

  getEffectiveCamera(frame = this.currentFrame) {
    const base = KeyframeEngine.getCameraAtFrame(this.project?.camera, frame);
    const f = Math.round(frame);
    if (this._pending3DCamPose && this._pending3DCamPose.props) {
      const manual3D = Boolean(this.viewport3D?.enabled && !this.viewport3D?.autoRecord);
      const sameFrame = this._pending3DCamPose.frame === f;
      const camKfs = this.project?.camera?.keyframes || {};
      const out = { ...base };
      let applied = false;
      for (const [prop, val] of Object.entries(this._pending3DCamPose.props)) {
        const kfLen = Array.isArray(camKfs[prop]) ? camKfs[prop].length : 0;
        if (manual3D || sameFrame || kfLen < 2) {
          out[prop] = val;
          applied = true;
        }
      }
      if (applied) return out;
    }
    return base;
  }

  clearPending3DPose(shouldRender = false, opts = {}) {
    const clearLayer = !opts?.keepLayer && Boolean(this._pending3DLayerPose);
    const clearCam = !opts?.keepCamera && Boolean(this._pending3DCamPose);
    const hadAny = clearLayer || clearCam;
    if (!opts?.keepLayer) this._pending3DLayerPose = null;
    if (!opts?.keepCamera) this._pending3DCamPose = null;
    this.renderer?.setPending3DPose?.(this._pending3DLayerPose, this._pending3DCamPose);
    if (shouldRender && hadAny) {
      this.updateTransportLabels();
      this.syncViewport3DUI();
      this.renderPreview();
      this.panels?.renderTextKeyframePanel();
      this.panels?.renderCameraPanel();
    }
    return hadAny;
  }

  getActiveKeyframeJumpFrames() {
    const layer = this.getSelectedLayer();
    const layerFrames = layer
      ? KeyframeEngine.getAllKeyframeFrames(layer, KeyframeEngine.getTimelineKeyframeFilterOpts(layer))
      : [];
    if (layerFrames.length > 0) return layerFrames;
    if (this.viewport3D?.enabled || this.project?.camera?.enabled) {
      return KeyframeEngine.getAllCameraKeyframeFrames(this.project?.camera);
    }
    return [];
  }

  jumpToKeyframe(dir = 1) {
    const frames = this.getActiveKeyframeJumpFrames();
    if (!frames.length) {
      return this.showToast('Belum ada keyframe pada item terpilih');
    }
    const cur = Math.round(this.currentFrame);
    const target = dir < 0
      ? KeyframeEngine.getPrevKeyframeFrame(frames, cur)
      : KeyframeEngine.getNextKeyframeFrame(frames, cur);
    if (target === null) {
      return this.showToast(dir < 0 ? 'Sudah di keyframe pertama' : 'Sudah di keyframe terakhir');
    }
    this.pause();
    this.seekToFrame(target);
  }

  commitPending3DLayerKeyframe(layer) {
    if (!layer || !this._pending3DLayerPose || this._pending3DLayerPose.layerId !== layer.id) return false;
    const staged = {
      frame: this._pending3DLayerPose.frame,
      props: { ...this._pending3DLayerPose.props }
    };
    this.mutateProject(() => {
      KeyframeEngine.commitStaged3DLayerPose(layer, staged.frame, staged.props, 'easeInOut');
    });
    this.showToast(`Keyframe 3D disimpan @ F${staged.frame}`);
    return true;
  }

  commitPending3DCameraKeyframe(targetFrame = null) {
    if (!this._pending3DCamPose) return false;
    const f = targetFrame !== null && Number.isFinite(Number(targetFrame))
      ? Math.max(0, Math.round(Number(targetFrame)))
      : Math.max(0, Math.round(this.currentFrame));
    const staged = {
      frame: f,
      props: { ...this._pending3DCamPose.props }
    };
    const cam = this.project.camera;
    this.mutateProject(() => {
      cam.enabled = true;
      KeyframeEngine.commitStaged3DCameraPose(cam, staged.frame, staged.props, 'smooth');
      this._syncCameraTimelineItemIfNeeded(false);
    }, { clearCameraPending: true });
    this.showToast(`Keyframe Kamera 3D disimpan @ F${staged.frame}`);
    return true;
  }

  resolveFullviewOrientation(project = this.project) {
    const w = Number(project?.width) || 0;
    const h = Number(project?.height) || 0;
    return w > h ? 'landscape' : 'portrait';
  }

  _clearFullviewControlsTimer() {
    if (this._fullviewAutoHideTimer) {
      clearTimeout(this._fullviewAutoHideTimer);
      this._fullviewAutoHideTimer = null;
    }
  }

  _scheduleFullviewControlsAutoHide() {
    this._clearFullviewControlsTimer();
    if (!this.isPreviewFullview || this._isFullviewSeeking) return;
    this._fullviewAutoHideTimer = setTimeout(() => {
      this._fullviewAutoHideTimer = null;
      if (this.isPreviewFullview && !this._isFullviewSeeking) {
        this._hideFullviewControls();
      }
    }, 2000);
  }

  _showFullviewControls(autoHide = true) {
    const bar = document.getElementById('fullviewOverlayBar');
    this._fullviewControlsVisible = true;
    if (bar) {
      bar.style.transition = 'opacity 0.22s ease';
      bar.style.opacity = '1';
      bar.style.pointerEvents = 'auto';
    }
    if (autoHide) {
      this._scheduleFullviewControlsAutoHide();
    } else {
      this._clearFullviewControlsTimer();
    }
  }

  _hideFullviewControls() {
    this._clearFullviewControlsTimer();
    this._fullviewControlsVisible = false;
    const bar = document.getElementById('fullviewOverlayBar');
    if (bar) {
      bar.style.transition = 'opacity 0.22s ease';
      bar.style.opacity = '0';
      bar.style.pointerEvents = 'none';
    }
  }

  _syncFullviewUI() {
    const on = Boolean(this.isPreviewFullview);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('mf-fullview-active', on);
      document.body?.classList?.toggle('mf-fullview-active', on);
    }
    const sec = document.querySelector('.mf-preview-section');
    if (sec) sec.classList.toggle('is-fullview', on);
    const bar = document.getElementById('fullviewOverlayBar');
    if (bar) {
      bar.classList.toggle('d-none', !on);
      bar.classList.toggle('d-flex', on);
      if (on) {
        this._showFullviewControls(true);
      } else {
        this._clearFullviewControlsTimer();
        this._fullviewControlsVisible = true;
        bar.style.opacity = '';
        bar.style.pointerEvents = '';
        bar.style.transition = '';
      }
    }
    const btnFit = document.getElementById('btnZoomFit');
    if (btnFit) btnFit.classList.toggle('active', on);
    const icFit = document.getElementById('iconFullviewBtn');
    if (icFit) icFit.className = on ? 'bi bi-fullscreen-exit' : 'bi bi-fullscreen';
  }

  _scheduleFullviewCanvasRefresh() {
    if (Array.isArray(this._fullviewResizeTimers)) {
      this._fullviewResizeTimers.forEach((t) => clearTimeout(t));
    }
    this._fullviewResizeTimers = [0, 60, 160, 320, 550, 900].map((ms) => setTimeout(() => {
      this._lastNativeViewportSig = '';
      this.renderer?.markPreviewLayoutDirty?.();
      this.renderer?.syncCanvasDimensions(this.project);
      this.syncNativePreviewViewport(true);
      this.renderPreview();
    }, ms));
  }

  enterPreviewFullview() {
    if (this.isPreviewFullview) return;
    const orient = this.resolveFullviewOrientation();
    this.isPreviewFullview = true;
    this._syncFullviewUI();
    this.updateTransportLabels();
    try {
      window.AndroidBridge?.setFullviewMode?.(true, orient);
    } catch {}
    try {
      screen.orientation?.lock?.(orient === 'landscape' ? 'landscape' : 'portrait')?.catch?.(() => {});
    } catch {}
    this._scheduleFullviewCanvasRefresh();
  }

  exitPreviewFullview() {
    if (!this.isPreviewFullview) return;
    this.isPreviewFullview = false;
    this._syncFullviewUI();
    this.updateTransportLabels();
    try {
      window.AndroidBridge?.setFullviewMode?.(false, 'auto');
    } catch {}
    try {
      screen.orientation?.unlock?.();
    } catch {}
    this._scheduleFullviewCanvasRefresh();
    setTimeout(() => {
      this._clampPreviewSplitHeight?.();
      this.timelineView?.redrawRulerOnly?.();
    }, 260);
  }

  togglePreviewFullview() {
    if (this.isPreviewFullview) {
      this.exitPreviewFullview();
    } else {
      this.enterPreviewFullview();
    }
  }

  initPreviewTimelineResizer() {
    const resizer = document.getElementById('previewTimelineResizer');
    const previewSection = document.querySelector('.mf-preview-section');
    if (!resizer || !previewSection) return;

    const SPLIT_HEIGHT_KEY = 'mf_preview_split_height';
    let syncRaf = 0;

    const getPreviewBounds = () => {
      const toolbarH = document.querySelector('.mf-toolbar')?.offsetHeight || 42;
      const resizerH = resizer.offsetHeight || 14;
      const transportH = document.querySelector('.mf-transport-bar')?.offsetHeight || 40;
      const navH = document.getElementById('mfBottomNav')?.offsetHeight || 52;
      const minTimelineH = 110;
      const minPreviewH = 110;
      const viewportH = window.innerHeight || document.documentElement.clientHeight || 720;
      const maxPreviewH = Math.max(
        minPreviewH + 40,
        viewportH - toolbarH - resizerH - transportH - navH - minTimelineH
      );
      return { minPreviewH, maxPreviewH };
    };

    const scheduleVisualSync = () => {
      if (syncRaf) return;
      syncRaf = requestAnimationFrame(() => {
        syncRaf = 0;
        this.renderer?.markPreviewLayoutDirty?.();
        this.renderer?.syncCanvasDimensions(this.project);
        this.syncNativePreviewViewport(true);
        this.renderPreview();
        this.timelineView?._syncOverlayLineHeights?.();
        this.timelineView?.redrawRulerOnly?.();
      });
    };

    const applyPreviewHeight = (rawPx, persist = false) => {
      if (this.isPreviewFullview) return;
      const { minPreviewH, maxPreviewH } = getPreviewBounds();
      const clamped = Math.round(Math.max(minPreviewH, Math.min(maxPreviewH, rawPx)));
      previewSection.style.height = `${clamped}px`;
      if (persist) {
        try {
          localStorage.setItem(SPLIT_HEIGHT_KEY, String(clamped));
        } catch {}
      }
      scheduleVisualSync();
    };

    const resetPreviewHeight = () => {
      previewSection.style.height = '';
      try {
        localStorage.removeItem(SPLIT_HEIGHT_KEY);
      } catch {}
      scheduleVisualSync();
      this.showToast('Preview & timeline height reset');
    };

    this._clampPreviewSplitHeight = () => {
      if (this.isPreviewFullview || !previewSection.style.height) return;
      const current = parseFloat(previewSection.style.height);
      if (Number.isFinite(current)) {
        applyPreviewHeight(current, false);
      }
    };

    try {
      const saved = Number(localStorage.getItem(SPLIT_HEIGHT_KEY));
      if (Number.isFinite(saved) && saved >= 100) {
        applyPreviewHeight(saved, false);
      }
    } catch {}

    let dragging = false;
    let startY = 0;
    let startHeight = 0;
    let moved = false;
    let activePointerId = null;
    let lastTapAt = 0;

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove('is-dragging');
      document.body.classList.remove('mf-resizing-split');
      if (activePointerId !== null) {
        try {
          resizer.releasePointerCapture(activePointerId);
        } catch {}
      }
      activePointerId = null;
      if (moved) {
        const finalHeight = parseFloat(previewSection.style.height) || previewSection.getBoundingClientRect().height;
        applyPreviewHeight(finalHeight, true);
      } else if (e?.type === 'pointerup') {
        const now = Date.now();
        if (now - lastTapAt < 320) {
          lastTapAt = 0;
          resetPreviewHeight();
        } else {
          lastTapAt = now;
        }
      }
    };

    resizer.addEventListener('pointerdown', (e) => {
      if (this.isPreviewFullview) return;
      if (e.button && e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      moved = false;
      startY = e.clientY;
      startHeight = previewSection.getBoundingClientRect().height;
      activePointerId = e.pointerId;
      resizer.classList.add('is-dragging');
      document.body.classList.add('mf-resizing-split');
      try {
        resizer.setPointerCapture(e.pointerId);
      } catch {}
    });

    resizer.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dy = e.clientY - startY;
      if (Math.abs(dy) > 3) moved = true;
      applyPreviewHeight(startHeight + dy, false);
    });

    resizer.addEventListener('pointerup', endDrag);
    resizer.addEventListener('pointercancel', endDrag);
    resizer.addEventListener('dblclick', () => {
      if (!this.isPreviewFullview) resetPreviewHeight();
    });

    resizer.addEventListener('keydown', (e) => {
      if (this.isPreviewFullview) return;
      const current = previewSection.getBoundingClientRect().height;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        applyPreviewHeight(current - 16, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        applyPreviewHeight(current + 16, true);
      } else if (e.key === 'Home' || e.key === 'Enter') {
        e.preventDefault();
        resetPreviewHeight();
      }
    });
  }

  _syncCameraTimelineItemIfNeeded(autoCreate = false) {
    if (!this.project) return null;
    const camLayer = autoCreate
      ? TimelineEngine.getOrCreateCameraLayer(this.project, { kfExpanded: false })
      : TimelineEngine.getCameraLayer(this.project);
    if (!camLayer) return null;
    TimelineEngine.syncCameraToLayer(this.project, camLayer);
    return camLayer;
  }

  _scheduleLiveAutoRecTimelineRefresh() {
    if (this._liveAutoRecRefreshTimer) return;
    this._liveAutoRecRefreshTimer = setTimeout(() => {
      this._liveAutoRecRefreshTimer = null;
      this.refreshTimelineOnly();
      this.updateTransportLabels();
      this.panels?.renderKeyframesPanel();
      this.panels?.renderEaseCurvePanel();
    }, 110);
  }

  _syncAffectedCameraLayers(items) {
    if (!Array.isArray(items) || !this.project) return;
    const seen = new Set();
    for (const it of items) {
      if (!it?.layerId || seen.has(it.layerId)) continue;
      seen.add(it.layerId);
      const l = this.project.layers.find((x) => x.id === it.layerId);
      if (l?.type === 'camera') TimelineEngine.syncLayerToCamera(this.project, l);
    }
  }

  moveSelectedKeyframesAction(items, deltaFrames, opts = {}) {
    if (!Array.isArray(items) || items.length === 0 || !deltaFrames) return;
    const runMove = () => {
      const moved = KeyframeEngine.moveSelectedKeyframes(this.project, items, deltaFrames);
      this._syncAffectedCameraLayers(items);
      if (this.timelineView && !opts.skipUndo) {
        this.timelineView.selectedKfs = items.map((it) => ({
          layerId: it.layerId,
          laneKey: it.laneKey,
          frame: Math.max(0, Math.round(it.frame + deltaFrames))
        }));
      }
      return moved;
    };
    if (opts.skipUndo) {
      runMove();
      this.onTimelineMutated();
    } else {
      this.mutateProject(runMove);
    }
    this.showToast(`${items.length} keyframe digeser ${deltaFrames >= 0 ? `+${deltaFrames}` : deltaFrames}f`);
  }

  setSelectedKeyframesEasingAction(items, easing, bezier = null, opts = {}) {
    if (!Array.isArray(items) || items.length === 0) return;
    this.mutateProject(() => {
      KeyframeEngine.setSelectedKeyframesEasing(this.project, items, easing, bezier);
      this._syncAffectedCameraLayers(items);
    }, opts);
    this.showToast(`Kurva ${items.length} keyframe → ${easing}`);
  }

  deleteSelectedKeyframesAction(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    this.mutateProject(() => {
      KeyframeEngine.removeSelectedKeyframes(this.project, items);
      this._syncAffectedCameraLayers(items);
      if (this.timelineView) this.timelineView.selectedKfs = [];
    });
    this.showToast(`${items.length} keyframe dihapus`);
  }

  pasteCopiedKeyframesAction(clip, targetFrame = this.currentFrame, fallbackLayerId = this.selectedLayerId) {
    if (!clip?.items?.length) return;
    let pasted = [];
    this.mutateProject(() => {
      pasted = KeyframeEngine.pasteKeyframesAtFrame(this.project, clip, targetFrame, fallbackLayerId);
      this._syncAffectedCameraLayers(pasted);
      if (this.timelineView && pasted.length > 0) {
        this.timelineView.selectedKfs = pasted;
      }
    });
    if (pasted.length > 0) {
      this.showToast(`${pasted.length} keyframe ditempel @ F${Math.round(targetFrame)}`);
    }
  }

  updateTransportLabels(explicitMaxFrame = null) {
    const cache = this._hudCache || (this._hudCache = {});
    const tc = formatTimecode(this.currentFrame, this.project.fps);
    const maxPlayheadFrame = explicitMaxFrame != null ? explicitMaxFrame : this.getPlayheadMaxFrame();
    if (cache.tc !== tc) {
      cache.tc = tc;
      const tcEl = document.getElementById('lblTimecode');
      if (tcEl) tcEl.textContent = tc;
      const fvTime = document.getElementById('lblFullviewTime');
      if (fvTime) fvTime.textContent = tc;
    }

    const curFrame = Math.round(this.currentFrame);
    const fcText = `F ${curFrame} / ${maxPlayheadFrame}`;
    if (cache.fcText !== fcText) {
      cache.fcText = fcText;
      const fcEl = document.getElementById('lblFrameCounter');
      if (fcEl) fcEl.textContent = fcText;
    }

    if (cache.isPlaying !== this.isPlaying) {
      cache.isPlaying = this.isPlaying;
      const fvIcon = document.getElementById('iconFullviewPlayPause');
      if (fvIcon) fvIcon.className = this.isPlaying ? 'bi bi-pause-fill' : 'bi bi-play-fill';
    }

    const fvSeek = document.getElementById('rangeFullviewSeek');
    if (fvSeek) {
      const seekMax = Math.max(1, maxPlayheadFrame);
      if (cache.fvSeekMax !== seekMax) {
        cache.fvSeekMax = seekMax;
        fvSeek.max = String(seekMax);
      }
      if (!this._isFullviewSeeking) {
        const clampedSeek = Math.max(0, Math.min(seekMax, Math.round(this.currentFrame || 0)));
        if (cache.fvSeekVal !== clampedSeek) {
          cache.fvSeekVal = clampedSeek;
          fvSeek.value = String(clampedSeek);
        }
      }
    }

    const layer = this.getSelectedLayer();
    const is3D = Boolean(this.viewport3D?.enabled);
    const layerId = layer?.id || '';
    // During playback, skip re-evaluating keyframe diamonds/jumps when integer frame & selection haven't changed
    if (
      this.isPlaying &&
      cache.kfFrame === curFrame &&
      cache.kfLayerId === layerId &&
      cache.kfIs3D === is3D &&
      !this._pending3DLayerPose &&
      !this._pending3DCamPose
    ) {
      return;
    }
    cache.kfFrame = curFrame;
    cache.kfLayerId = layerId;
    cache.kfIs3D = is3D;

    const showCamOnQuick = !layer && is3D;
    const hasPendingLayer = Boolean(layer && this._pending3DLayerPose?.layerId === layer.id && this._pending3DLayerPose.frame === curFrame);
    const hasPendingCam = Boolean(this._pending3DCamPose && this._pending3DCamPose.frame === curFrame);
    const hasKf = layer
      ? KeyframeEngine.hasAnyKeyframeAtFrame(layer, curFrame)
      : (showCamOnQuick && KeyframeEngine.hasAnyCameraKeyframeAtFrame(this.project?.camera, curFrame));
    const isPending = hasPendingLayer || (showCamOnQuick && hasPendingCam);

    const kfSig = `${hasKf ? 1 : 0}|${isPending ? 1 : 0}`;
    if (cache.kfSig !== kfSig) {
      cache.kfSig = kfSig;
      const kfBtn = document.getElementById('btnQuickKeyframe');
      if (kfBtn) {
        kfBtn.classList.toggle('active', Boolean(hasKf) && !isPending);
        kfBtn.classList.toggle('is-pending-3d', isPending);
        kfBtn.title = isPending
          ? 'Klik untuk simpan posisi 3D sebagai Keyframe'
          : hasKf
            ? 'Hapus Keyframe di frame ini'
            : 'Tambah Keyframe di frame ini';
        const ic = kfBtn.querySelector('i');
        if (ic) ic.className = (hasKf || isPending) ? 'bi bi-diamond-fill' : 'bi bi-diamond';
      }
    }

    const manualKfCount = layer ? KeyframeEngine.getManualKeyframeFrames(layer).length : 0;
    const easeCurveSig = `${layer?.id || ''}|${manualKfCount >= 2 ? 1 : 0}|${manualKfCount}`;
    if (cache.easeCurveSig !== easeCurveSig) {
      cache.easeCurveSig = easeCurveSig;
      const ecBtn = document.getElementById('btnNavEaseCurve');
      if (ecBtn) {
        const enabled = manualKfCount >= 2;
        ecBtn.disabled = !enabled;
        ecBtn.title = enabled
          ? `Ease Curva Editor (${manualKfCount} keyframe manual)`
          : 'Minimal 2 keyframe manual (tombol ◆ di kiri Play) untuk aktif';
      }
    }

    const jumpFrames = this.getActiveKeyframeJumpFrames();
    const prevDisabled = KeyframeEngine.getPrevKeyframeFrame(jumpFrames, curFrame) === null;
    const nextDisabled = KeyframeEngine.getNextKeyframeFrame(jumpFrames, curFrame) === null;
    if (cache.prevDisabled !== prevDisabled) {
      cache.prevDisabled = prevDisabled;
      const prevBtn = document.getElementById('btnPrevKeyframe');
      if (prevBtn) prevBtn.disabled = prevDisabled;
    }
    if (cache.nextDisabled !== nextDisabled) {
      cache.nextDisabled = nextDisabled;
      const nextBtn = document.getElementById('btnNextKeyframe');
      if (nextBtn) nextBtn.disabled = nextDisabled;
    }

    const isVideoSel = Boolean(layer && layer.type === 'video');
    const isDetached = Boolean(layer?.audioDetached);
    const detachSig = `${isVideoSel ? 1 : 0}|${isDetached ? 1 : 0}`;
    if (cache.detachSig !== detachSig) {
      cache.detachSig = detachSig;
      const detachQuickBtn = document.getElementById('btnDetachAudioQuick');
      if (detachQuickBtn) {
        detachQuickBtn.classList.toggle('d-none', !isVideoSel);
        detachQuickBtn.classList.toggle('is-detached', isDetached);
        detachQuickBtn.title = isDetached
          ? 'Audio sudah dipisahkan (Tap untuk pisah audio lagi)'
          : 'Pisah Audio dari Video di Timeline';
      }
    }
  }

  renderPreview() {
    try {
      const isTpl = Boolean(this._templatePreview?.active && this._templatePreview.previewProject);
      if (!isTpl && this.project && (!Array.isArray(this.project.layers) || this.project.layers.length === 0)) {
        this.reset3DStateIfTimelineEmpty();
      }
      const activeProject = isTpl ? this._templatePreview.previewProject : this.project;
      const activeFrame = isTpl ? this._templatePreview.previewFrame : this.currentFrame;
      const isNativePlaying = this.isPlaying && !isTpl;
      const isNativeBakedPlay = isNativePlaying || isTpl;
      const bakedPlayFlag = isNativePlaying ? true : Boolean(isTpl && !this._templatePreview?.isHolding);
      this.renderer.isPlaybackActive = isNativePlaying;
      const isFlat2DPreview = !this.viewport3D?.enabled &&
        !this.renderer.hasAny3DContentAtFrame(activeProject, activeFrame, true);

      if (
        isNativePlaying &&
        this.isNativeGpuPreviewActive &&
        this._nativeSceneOffloadActive &&
        this._nativeFullOffload &&
        (this.renderer._nativeStaticScene?.hasEnv || this.renderer._nativeStaticScene?.hasCharAtlas) &&
        window.AndroidBridge?.updateNativeParticleFrame
      ) {
        const pDelta = this.renderer.buildNativeParticleTimeDelta?.(
          activeProject,
          activeFrame,
          this.mediaMap,
          true,
          isFlat2DPreview
        );
        if (pDelta) {
          let applied = false;
          try {
            applied = Boolean(
              window.AndroidBridge.updateNativeParticleFrame(
                true,
                pDelta.packedTimes,
                pDelta.batchHeaderJson,
                pDelta.packedFloatsBase64
              )
            );
          } catch {
            applied = false;
          }
          if (applied) {
            if (this.renderer._overlayWasDirty) {
              this.renderer.drawOverlay(activeProject, activeFrame, this.selectedLayerId);
            }
            this._lastPlaybackRenderPerfMs = performance.now();
            return;
          }
          this.renderer.invalidateNativeStaticScene?.();
        }
      }

      if (
        isNativePlaying &&
        this.isNativeGpuPreviewActive &&
        this._nativeSceneOffloadActive &&
        this._nativeFullOffload &&
        window.AndroidBridge?.updateNativePreviewTimes
      ) {
        const delta = this.renderer.buildNativeTimeDelta?.(
          activeProject,
          activeFrame,
          this.mediaMap,
          true,
          isFlat2DPreview
        );
        if (delta) {
          window.AndroidBridge.updateNativePreviewTimes(true, delta.packedTimes);
          if (this.renderer._overlayWasDirty) {
            this.renderer.drawOverlay(activeProject, activeFrame, this.selectedLayerId);
          }
          this._lastPlaybackRenderPerfMs = performance.now();
          return;
        }
      }

      if (
        isNativeBakedPlay &&
        (isTpl || this.shuttleRate > 0) &&
        this.isNativeGpuPreviewActive &&
        this._nativeSceneOffloadActive &&
        this._nativeFullOffload &&
        window.AndroidBridge?.stepNativeBakedFrame &&
        this.renderer.canStepNativeBakedFrame?.(activeProject, activeFrame, isFlat2DPreview)
      ) {
        let stepped = false;
        try {
          stepped = Boolean(window.AndroidBridge.stepNativeBakedFrame(activeFrame, bakedPlayFlag));
        } catch {
          stepped = false;
        }
        if (stepped) {
          if (this.renderer._overlayWasDirty) {
            this.renderer.drawOverlay(activeProject, activeFrame, this.selectedLayerId);
          }
          this._lastPlaybackRenderPerfMs = performance.now();
          return;
        }
        this.renderer.invalidateNativeBakedChunk?.();
      }

      if (!isNativeBakedPlay || (!isTpl && this.shuttleRate <= 0)) {
        this.renderer.invalidateNativeBakedChunk?.();
      }
      if (this.isNativeGpuPreviewActive && window.AndroidBridge?.renderNativePreviewScene) {
        const canUploadTextures = Boolean(window.AndroidBridge?.uploadNativeTexture);
        if (canUploadTextures && window.AndroidBridge?.getNativeTextureEpoch) {
          try {
            const ep = Number(window.AndroidBridge.getNativeTextureEpoch() || 0);
            if (ep > 0 && ep !== this._nativeTexEpoch) {
              this._nativeTexEpoch = ep;
              this._nativeTexTokens.clear();
              this._lastNativeSceneJsonSent = '';
            }
          } catch {}
        }
        const offload = this.renderer.buildNativeGpuScene(
          activeProject,
          activeFrame,
          this.mediaMap,
          isNativePlaying,
          isFlat2DPreview,
          true,
          { fullNative: canUploadTextures, uploadedTokens: this._nativeTexTokens }
        );
        const uploadedNowKeys = new Set();
        if (canUploadTextures && Array.isArray(offload.textureUploads) && offload.textureUploads.length > 0) {
          for (const up of offload.textureUploads) {
            if (up?.texKey && up?.dataUrl) {
              try {
                window.AndroidBridge.uploadNativeTexture(up.texKey, String(up.token || '1'), up.dataUrl);
                this._nativeTexTokens.set(up.texKey, String(up.token || '1'));
                uploadedNowKeys.add(up.texKey);
              } catch {}
            }
          }
          if (!isNativePlaying && !isTpl && this._nativeTexTokens.size > 24 && window.AndroidBridge?.pruneNativeTextures) {
            try {
              const keepKeys = [];
              const liveIds = new Set((activeProject?.layers || []).map((l) => l.id));
              for (const k of this._nativeTexTokens.keys()) {
                const baseId = k.split('__')[0];
                if (liveIds.has(baseId)) keepKeys.push(k);
                else this._nativeTexTokens.delete(k);
              }
              window.AndroidBridge.pruneNativeTextures(JSON.stringify(keepKeys));
            } catch {}
          }
          this._lastNativeSceneJsonSent = '';
          this._telemetryLogStore?.record(
            'gpu',
            `Mengunggah ${offload.textureUploads.length} tekstur layer baru ke memori Native GPU`,
            'info',
            `tex_up_${offload.textureUploads.length}`
          );
        }
        if (
          canUploadTextures &&
          !isNativePlaying &&
          window.AndroidBridge?.hasNativeTexture &&
          Array.isArray(offload.scenePayload?.layers)
        ) {
          const verifyNowMs = performance.now();
          if (verifyNowMs - (this._lastNativeTexVerifyMs || 0) > 180) {
            const missingKeys = [];
            for (const nl of offload.scenePayload.layers) {
              if (nl?.type === 'uploaded' && nl.texKey && !uploadedNowKeys.has(nl.texKey)) {
                const tok = this._nativeTexTokens.get(nl.texKey);
                if (tok && !window.AndroidBridge.hasNativeTexture(nl.texKey, String(tok))) {
                  missingKeys.push(nl.texKey);
                }
              }
            }
            if (missingKeys.length > 0) {
              this._lastNativeTexVerifyMs = verifyNowMs;
              for (const mk of missingKeys) {
                this._nativeTexTokens.delete(mk);
              }
              this._lastNativeSceneJsonSent = '';
              if (!this._nativeTexRecoveryTimer) {
                this._nativeTexRecoveryTimer = setTimeout(() => {
                  this._nativeTexRecoveryTimer = null;
                  if (!this.isPlaying) this.renderPreview();
                }, 80);
              }
            }
          }
        }
        this._nativeSceneOffloadActive = Boolean(offload.offloadBackground && offload.scenePayload);
        this._nativeFullOffload = Boolean(offload.fullNative && this._nativeSceneOffloadActive);
        this.renderer.setNativeOffloadState(this._nativeSceneOffloadActive, offload.offloadedIds, this._nativeFullOffload);
        if (this._nativeFullOffload) {
          this.renderer.disposePreviewCompositor();
        }
        if (typeof document !== 'undefined') {
          document.documentElement.classList.toggle('mf-native-gpu-full', this._nativeFullOffload);
        }
        if (this._nativeSceneOffloadActive) {
          const payloadStr = JSON.stringify(offload.scenePayload);
          if (isNativePlaying || isTpl || payloadStr !== this._lastNativeSceneJsonSent) {
            this._lastNativeSceneJsonSent = (isNativePlaying || isTpl) ? '' : payloadStr;
            window.AndroidBridge.renderNativePreviewScene(payloadStr);
            if (
              isNativeBakedPlay &&
              (isTpl || this.shuttleRate > 0) &&
              this._nativeFullOffload &&
              window.AndroidBridge?.setNativeBakedPlaybackChunk &&
              !this.renderer.isNativeStaticSceneActive?.()
            ) {
              try {
                const texDimsById = new Map();
                for (const nl of (offload.scenePayload?.layers || [])) {
                  if (nl?.id && nl.texW > 0 && nl.texH > 0) {
                    texDimsById.set(nl.id, { texW: nl.texW, texH: nl.texH });
                  }
                }
                const bakedMax = isTpl
                  ? Math.max(Math.ceil(this._templatePreview?.winEnd ?? activeFrame), Math.floor(activeFrame) + 4)
                  : this.getPlayheadMaxFrame();
                const baked = this.renderer.buildNativeBakedChunk?.(
                  activeProject,
                  activeFrame,
                  this.mediaMap,
                  isFlat2DPreview,
                  { fullNative: true, maxFrame: bakedMax, texDimsById }
                );
                if (baked && !window.AndroidBridge.setNativeBakedPlaybackChunk(baked.headerJson, baked.packedBase64)) {
                  this.renderer.invalidateNativeBakedChunk?.();
                }
              } catch {
                this.renderer.invalidateNativeBakedChunk?.();
              }
            }
          }
        } else {
          this.renderer.invalidateNativeBakedChunk?.();
        }
      } else {
        this._nativeSceneOffloadActive = false;
        this._nativeFullOffload = false;
        this._lastNativeSceneJsonSent = '';
        this.renderer.invalidateNativeStaticScene?.();
        this.renderer.invalidateNativeBakedChunk?.();
        this.renderer.setNativeOffloadState(false, new Set(), false);
      }

      this.renderer.renderFrame(activeProject, activeFrame, this.mediaMap, this.selectedLayerId, null, null, null, isFlat2DPreview);
      if (isNativePlaying) {
        this._lastPlaybackRenderPerfMs = performance.now();
      }
      if (this.isNativeGpuPreviewActive) {
        this.syncNativePreviewViewport();
      }
    } catch (err) {
      console.warn('Preview render recovery:', err);
    }
  }

  stopTemplateLivePreview(opts = {}) {
    const prev = this._templatePreview;
    if (!prev) return;
    if (prev.rafId) cancelAnimationFrame(prev.rafId);
    this._templatePreview = null;
    this.panels?.syncAnimPreviewTileState?.(null);
    this.renderer?.invalidateNativeStaticScene?.();
    this.renderer?.invalidateNativeBakedChunk?.();
    this._lastNativeSceneJsonSent = '';
    if (opts.settleToRestFrame && prev.spec?.kind === 'layerAnimation' && this.project) {
      const targetLayer = (this.project.layers || []).find((l) => l.id === prev.spec.layerId);
      if (targetLayer) {
        const cat = prev.spec.category;
        const sf = Math.round(targetLayer.startFrame || 0);
        const ef = Math.round(targetLayer.endFrame || sf);
        const cf = Math.round(this.currentFrame || 0);
        if (cat === 'in') {
          const inDur = Math.max(0, Math.round(Number(targetLayer.presetInDurFrames) || Number(prev.spec.durationFrames) || 0));
          const restFrame = Math.min(ef, sf + inDur);
          if (cf >= sf && cf < restFrame) {
            this.currentFrame = restFrame;
            this.timeline?.render?.();
            this.updateTransportLabels?.();
          }
        } else if (cat === 'out') {
          const outDur = Math.max(0, Math.round(Number(targetLayer.presetOutDurFrames) || Number(prev.spec.durationFrames) || 0));
          const restFrame = Math.max(sf, ef - outDur);
          if (cf > restFrame && cf <= ef) {
            this.currentFrame = restFrame;
            this.timeline?.render?.();
            this.updateTransportLabels?.();
          }
        }
      }
    }
    if (!opts.skipRender && !this.isPlaying) {
      if (!this._nativeFullOffload) {
        this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, false).catch(() => {});
      }
      this.renderPreview();
    }
  }

  startTemplateLivePreview(spec) {
    this.stopTemplateLivePreview({ skipRender: true });
    if (!spec || !this.project) return false;
    if (this.isPlaying) this.pause();

    const cloneObj = (o) => (o ? JSON.parse(JSON.stringify(o)) : {});
    const cloneLayer = (l) => ({
      ...l,
      transform: { ...(l.transform || {}) },
      textProps: l.textProps ? cloneObj(l.textProps) : l.textProps,
      shapeProps: l.shapeProps ? cloneObj(l.shapeProps) : l.shapeProps,
      fx: l.fx ? cloneObj(l.fx) : l.fx,
      keyframes: cloneObj(l.keyframes || {}),
      transitions: { inType: 'none', inFrames: 15, outType: 'none', outFrames: 15, ...(l.transitions || {}) }
    });

    const previewProject = {
      ...this.project,
      layers: this.project.layers.map((l) => l)
    };
    const fps = Math.max(1, previewProject.fps || 30);
    let winStart = this.currentFrame;
    let winEnd = this.currentFrame + 24;

    if (spec.kind === 'animation') {
      const targetId = spec.layerId || this.selectedLayerId;
      const idx = previewProject.layers.findIndex((l) => l.id === targetId);
      if (idx === -1) return false;
      const orig = previewProject.layers[idx];
      if (!orig || orig.type === 'audio' || orig.type === 'group') return false;

      if (orig.type === 'text' && orig.textProps?.fontFamily) {
        this.ensureCanvasFontLoaded?.(orig.textProps.fontFamily, orig.textProps.fontWeight, orig.textProps.italic, false);
      }
      const cloned = cloneLayer(orig);
      if (spec.textAnimUnit) {
        cloned.textAnimUnit = spec.textAnimUnit;
      }
      previewProject.layers[idx] = cloned;
      const cat = KeyframeEngine.getPresetCategory(spec.presetId);
      // When previewing a Loop ('combo') animation, isolate it on the temp clone so existing In/Out fade or off-screen positions never hide the loop preview
      if (cat === 'combo') {
        KeyframeEngine.clearPresetCategory(cloned, 'in');
        KeyframeEngine.clearPresetCategory(cloned, 'out');
      }
      cloned.activePresetId = spec.presetId;
      const durF = Math.max(4, Math.min(600, Number(spec.durationFrames) || 24));
      KeyframeEngine.applyPreset(
        cloned,
        spec.presetId,
        previewProject.width || 1280,
        previewProject.height || 720,
        durF
      );
      if (spec.easing && cat !== 'none') {
        KeyframeEngine.setPresetCategoryCurve(cloned, cat, spec.easing, spec.bezier);
      }
      const appliedDur = cat === 'in'
        ? (cloned.presetInDurFrames || durF)
        : (cat === 'out' ? (cloned.presetOutDurFrames || durF) : (cloned.presetComboDurFrames || durF));
      if (cat === 'in') {
        winStart = cloned.startFrame;
        winEnd = Math.min(cloned.endFrame, cloned.startFrame + appliedDur + 4);
      } else if (cat === 'out') {
        winEnd = cloned.endFrame;
        winStart = Math.max(cloned.startFrame, cloned.endFrame - appliedDur - 4);
      } else {
        const lw = KeyframeEngine.getLoopWindow(cloned);
        winStart = lw.start;
        winEnd = Math.min(lw.end, lw.start + Math.max(6, appliedDur));
        if (winEnd <= winStart + 1) {
          winStart = cloned.startFrame;
          winEnd = Math.max(cloned.startFrame + 6, cloned.endFrame);
        }
      }
    } else if (spec.kind === 'layerAnimation') {
      const targetId = spec.layerId || this.selectedLayerId;
      const idx = previewProject.layers.findIndex((l) => l.id === targetId);
      if (idx === -1) return false;
      const orig = previewProject.layers[idx];
      if (!orig || orig.type === 'audio' || orig.type === 'group') return false;

      if (orig.type === 'text' && orig.textProps?.fontFamily) {
        this.ensureCanvasFontLoaded?.(orig.textProps.fontFamily, orig.textProps.fontWeight, orig.textProps.italic, false);
      }
      const cloned = cloneLayer(orig);
      previewProject.layers[idx] = cloned;
      const cat = spec.category || 'in';
      const durProp = cat === 'in'
        ? 'presetInDurFrames'
        : (cat === 'out' ? 'presetOutDurFrames' : 'presetComboDurFrames');
      let minF = Infinity;
      let maxF = -Infinity;
      for (const arr of Object.values(cloned.keyframes || {})) {
        if (!Array.isArray(arr)) continue;
        for (const k of arr) {
          if (k?.presetTag === cat) {
            minF = Math.min(minF, k.frame);
            maxF = Math.max(maxF, k.frame);
          }
        }
      }
      const fallbackDur = Math.max(4, Math.min(600, Number(cloned[durProp]) || Number(spec.durationFrames) || 24));
      if (cat === 'combo') {
        const lw = KeyframeEngine.getLoopWindow(cloned);
        winStart = Number.isFinite(minF) ? Math.max(cloned.startFrame, minF) : lw.start;
        winEnd = Math.min(lw.end, winStart + fallbackDur);
        if (winEnd <= winStart + 1 && Number.isFinite(maxF) && maxF > winStart) {
          winEnd = Math.min(cloned.endFrame, maxF);
        }
      } else if (Number.isFinite(minF) && Number.isFinite(maxF) && maxF > minF) {
        winStart = Math.max(cloned.startFrame, minF);
        winEnd = Math.min(cloned.endFrame, maxF + 4);
      } else if (cat === 'in') {
        winStart = cloned.startFrame;
        winEnd = Math.min(cloned.endFrame, cloned.startFrame + fallbackDur + 4);
      } else if (cat === 'out') {
        winEnd = cloned.endFrame;
        winStart = Math.max(cloned.startFrame, cloned.endFrame - fallbackDur - 4);
      }
    } else if (spec.kind === 'transition') {
      const tgt = spec.target || {};
      const typeId = spec.typeId || 'none';
      const durF = Math.max(4, Math.min(120, Number(spec.durationFrames) || 18));
      let leftId = tgt.leftId || null;
      let rightId = tgt.rightId || null;
      if (!leftId || !rightId) {
        const juncs = TimelineEngine.findTransitionJunctions(previewProject);
        const selId = tgt.layerId || this.selectedLayerId;
        const matched = juncs.find((j) => j.leftId === selId || j.rightId === selId) || juncs[0] || null;
        if (matched) {
          leftId = matched.leftId;
          rightId = matched.rightId;
        }
      }
      if (!leftId || !rightId) return false;
      const lIdx = previewProject.layers.findIndex((l) => l.id === leftId);
      const rIdx = previewProject.layers.findIndex((l) => l.id === rightId);
      if (lIdx === -1 || rIdx === -1) return false;
      const leftClone = cloneLayer(previewProject.layers[lIdx]);
      const rightClone = cloneLayer(previewProject.layers[rIdx]);
      previewProject.layers[lIdx] = leftClone;
      previewProject.layers[rIdx] = rightClone;
      TimelineEngine.applyTransitionBetweenClips(previewProject, leftId, rightId, typeId, durF);
      const seam = Math.round((leftClone.endFrame + rightClone.startFrame) / 2);
      const halfSpan = Math.ceil(durF * 0.7) + 4;
      winStart = Math.max(leftClone.startFrame, seam - halfSpan);
      winEnd = Math.min(rightClone.endFrame, seam + halfSpan);
    } else {
      return false;
    }

    if (winEnd <= winStart) winEnd = winStart + 1;
    const span = winEnd - winStart;
    const token = (this._templatePreviewToken = (this._templatePreviewToken || 0) + 1);
    const state = {
      active: true,
      token,
      spec,
      previewProject,
      previewFrame: winStart,
      winStart,
      winEnd,
      isHolding: false,
      rafId: null
    };
    this._templatePreview = state;

    const frameMs = 1000 / fps;
    const playOnceOnly = spec.kind === 'animation' || spec.kind === 'layerAnimation';
    const isLoopPreview = (spec.kind === 'animation' && KeyframeEngine.getPresetCategory(spec.presetId) === 'combo') ||
      (spec.kind === 'layerAnimation' && spec.category === 'combo');
    const holdMs = isLoopPreview ? 0 : (playOnceOnly ? 220 : 340);
    const cycleMs = Math.max(250, span * frameMs + holdMs);
    const startMs = performance.now();
    let lastSeekFrame = -9999;
    let lastRenderedFrame = -9999;
    let lastRenderNow = 0;
    const minRenderIntervalMs = fps > 35 ? 28 : 0;

    const activePreviewId = spec.displayPresetId || spec.presetId || null;
    if (activePreviewId) {
      this.panels?.syncAnimPreviewTileState?.(activePreviewId, { replayCss: true });
    }

    const step = (now) => {
      if (!this._templatePreview || this._templatePreview.token !== token) return;
      try {
        if (minRenderIntervalMs > 0 && (now - lastRenderNow) < minRenderIntervalMs) {
          state.rafId = requestAnimationFrame(step);
          return;
        }
        const elapsed = now - startMs;
        if (playOnceOnly && elapsed >= cycleMs) {
          this.stopTemplateLivePreview({ settleToRestFrame: spec.kind === 'layerAnimation' });
          return;
        }
        const elapsedInCycle = playOnceOnly ? elapsed : (elapsed % Math.max(200, cycleMs));
        const rawStep = elapsedInCycle / frameMs;
        state.isHolding = rawStep > span;
        const curF = Math.min(winEnd, Math.round(winStart + Math.min(span, rawStep)));
        if (curF !== lastRenderedFrame) {
          lastRenderedFrame = curF;
          lastRenderNow = now;
          state.previewFrame = curF;
          if (!this._nativeFullOffload && Math.abs(curF - lastSeekFrame) >= 2) {
            lastSeekFrame = curF;
            this.renderer.seekVideosForFrame(previewProject, curF, this.mediaMap, false).catch(() => {});
          }
          this.renderPreview();
        }
      } catch (err) {
        console.warn('Template preview step recovery:', err);
      }
      if (this._templatePreview && this._templatePreview.token === token) {
        state.rafId = requestAnimationFrame(step);
      }
    };

    try {
      if (!this._nativeFullOffload) {
        this.renderer.seekVideosForFrame(previewProject, winStart, this.mediaMap, false).catch(() => {});
      }
      this.renderPreview();
    } catch (err) {
      console.warn('Template preview initial render recovery:', err);
    }
    state.rafId = requestAnimationFrame(step);
    return true;
  }

  async seekToFrame(frame) {
    this.stopTemplateLivePreview({ skipRender: true });
    const token = (this._seekVersion = (this._seekVersion || 0) + 1);
    const maxF = this.getPlayheadMaxFrame();
    const clamped = Math.max(0, Math.min(maxF, Math.round(frame)));
    if (this._pending3DLayerPose && this._pending3DLayerPose.frame !== clamped) {
      this.clearPending3DPose(false, { keepCamera: true });
    }
    if (this._pending3DCamPose && this._pending3DCamPose.frame !== clamped) {
      const manual3D = Boolean(this.viewport3D?.enabled && !this.viewport3D?.autoRecord);
      const camKfs = this.project?.camera?.keyframes || {};
      const hasStickyCamProp = manual3D || Object.keys(this._pending3DCamPose.props || {}).some(
        (p) => (camKfs[p]?.length || 0) < 2
      );
      if (!hasStickyCamProp) {
        this.clearPending3DPose(false, { keepLayer: true });
      }
    }
    this.currentFrame = clamped;
    this.timelineView.updatePlayhead(this.currentFrame, { autoScroll: true, forceAutoScroll: true });
    this.updateTransportLabels();
    this.syncViewport3DUI();
    if (this.isPlaying && this.shuttleRate > 0) {
      this.renderer.syncVideoPlayback(this.project, this.currentFrame, this.mediaMap, true, this.shuttleRate);
    } else {
      await this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, false);
    }
    if (token !== this._seekVersion) return;
    if (this.trackerState?.active && !this.trackerState?.isTracking) {
      this.updateTrackerSampleSwatch();
    }
    this.renderPreview();
    if (this.isPlaying) {
      this.audioEngine.startPlayback(this.project, this.currentFrame, this.mediaMap);
    }
    if (!this.timelineView.isScrubbing) {
      this.panels.refreshAll();
    }
  }

  seekFromTimelineScroll(frame) {
    if (this.isPlaying) {
      this.pause();
    }
    const maxF = this.getPlayheadMaxFrame();
    const clamped = Math.max(0, Math.min(maxF, Math.round(frame)));
    if (clamped === this.currentFrame) return;

    this.stopTemplateLivePreview({ skipRender: true });
    if (this._pending3DLayerPose && this._pending3DLayerPose.frame !== clamped) {
      this.clearPending3DPose(false, { keepCamera: true });
    }
    if (this._pending3DCamPose && this._pending3DCamPose.frame !== clamped) {
      const manual3D = Boolean(this.viewport3D?.enabled && !this.viewport3D?.autoRecord);
      const camKfs = this.project?.camera?.keyframes || {};
      const hasStickyCamProp = manual3D || Object.keys(this._pending3DCamPose.props || {}).some(
        (p) => (camKfs[p]?.length || 0) < 2
      );
      if (!hasStickyCamProp) {
        this.clearPending3DPose(false, { keepLayer: true });
      }
    }

    this.currentFrame = clamped;
    this.updateTransportLabels();
    this.syncViewport3DUI();
    this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, false).catch(() => {});
    if (this.trackerState?.active && !this.trackerState?.isTracking) {
      this.updateTrackerSampleSwatch();
    }
    this.renderPreview();

    if (this._scrollPanelRefreshTimer) clearTimeout(this._scrollPanelRefreshTimer);
    this._scrollPanelRefreshTimer = setTimeout(() => {
      this._scrollPanelRefreshTimer = null;
      if (!this.timelineView?.isScrubbing && !this.isPlaying) {
        this.panels.refreshAll();
      }
    }, 120);
  }

  togglePlay() {
    if (this.isPlaying && !this.rafId) {
      this.isPlaying = false;
    }
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  play(rate = 1) {
    if (this.activeMediaPreviewId) {
      this.closeMediaPreview({ skipRestore: true });
    }
    const absRate = Math.max(1, Math.min(4, Math.abs(Number(rate) || 1)));
    const dir = Number(rate) < 0 ? -1 : 1;
    this.shuttleRate = dir * absRate;
    const maxPlayheadFrame = this.getPlayheadMaxFrame();
    if (maxPlayheadFrame <= 0) {
      this.currentFrame = 0;
      this.timelineView.updatePlayhead(0, { autoScroll: true, forceAutoScroll: true });
      this.updateTransportLabels();
      this.showToast('Tambahkan item ke timeline terlebih dahulu');
      return;
    }
    if (this.isPlaying && this.rafId) {
      this._playAnchorPerfMs = performance.now();
      this._playAnchorFrame = this.currentFrame;
      if (this.shuttleRate !== 1) this.audioEngine.stopAll();
      if (!(this.isNativeGpuPreviewActive && this._nativeFullOffload)) {
        this.renderer.syncVideoPlayback(this.project, this.currentFrame, this.mediaMap, true, this.shuttleRate);
      }
      return;
    }
    this.stopTemplateLivePreview({ skipRender: true });
    this.renderer.resetVideoPlayTransientState?.();
    this.clearPending3DPose(false, { keepCamera: true });
    if (!Number.isFinite(this.currentFrame)) this.currentFrame = 0;
    if (dir > 0 && this.currentFrame >= maxPlayheadFrame) {
      this.currentFrame = 0;
    } else if (dir < 0 && this.currentFrame <= 0) {
      this.currentFrame = maxPlayheadFrame;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.isPlaying = true;
    try { window.AndroidBridge?.setPreviewPlaybackActive?.(true); } catch {}
    const token = ++this.playToken;
    const playIcon = document.getElementById('iconPlayPause');
    if (playIcon) playIcon.className = 'bi bi-pause-fill';
    const fvIconPlay = document.getElementById('iconFullviewPlayPause');
    if (fvIconPlay) fvIconPlay.className = 'bi bi-pause-fill';
    let startPerfMs = performance.now();
    this.lastTickMs = startPerfMs;
    this._playAnchorPerfMs = startPerfMs;
    this._playAnchorFrame = this.currentFrame;
    this._initialAudioSynced = false;
    let lastHudUpdateMs = startPerfMs;
    try {
      if (this.shuttleRate === 1) {
        Promise.resolve(this.audioEngine.startPlayback(this.project, this.currentFrame, this.mediaMap)).catch(() => {});
      }
      if (this.shuttleRate > 0) {
        if (!this.isNativeGpuPreviewActive) {
          this.renderer.syncVideoPlayback(this.project, this.currentFrame, this.mediaMap, true, this.shuttleRate);
        }
      } else {
        this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, false).catch(() => {});
      }
      this.renderPreview();
    } catch (err) {
      console.warn('Playback startup render warning:', err);
    }
    const readyMs = performance.now();
    startPerfMs = readyMs;
    this.lastTickMs = readyMs;
    this._playAnchorPerfMs = readyMs;
    this._playAnchorFrame = this.currentFrame;
    lastHudUpdateMs = readyMs;

    const projectFps = Math.max(1, Number(this.project.fps) || 30);
    const playQuality = this._loadGlobalPerfSettings().previewQuality;
    let ticking = false;
    const finishTick = () => {
      ticking = false;
      if (this.isPlaying && token === this.playToken) {
        this.rafId = requestAnimationFrame(tick);
      } else if (token === this.playToken) {
        this.rafId = null;
      }
    };
    const tick = (now) => {
      if (!this.isPlaying || token !== this.playToken) {
        if (token === this.playToken) this.rafId = null;
        return;
      }
      if (ticking) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }
      const nativeFull = Boolean(this.isNativeGpuPreviewActive && this._nativeFullOffload);
      const curQuality = this.renderer?.previewQuality || playQuality || 'good';
      const maxRenderFps = curQuality === 'low'
        ? (this.isNativeGpuPreviewActive ? 30 : 24)
        : projectFps;
      const renderIntervalMs = 1000 / Math.min(projectFps, maxRenderFps);
      const elapsed = now - this.lastTickMs;
      // 2.5ms VSync phase tolerance eliminates 60Hz RAF jitter (32.9ms -> 50ms skip)
      if (elapsed >= Math.max(4, renderIntervalMs - 2.5)) {
        ticking = true;
        try {
          if (!Number.isFinite(this.currentFrame)) this.currentFrame = 0;
          const dtSinceAnchorMs = Math.max(0, now - (this._playAnchorPerfMs || now));
          if (elapsed > 260) {
            // Large background/GC stall: advance conservatively and re-anchor clock
            const clampAdvance = Math.min(10, Math.max(1, Math.round(elapsed / (1000 / projectFps)))) * this.shuttleRate;
            this.currentFrame += clampAdvance;
            this._playAnchorPerfMs = now;
            this._playAnchorFrame = this.currentFrame;
          } else {
            let targetFloat = (this._playAnchorFrame || 0) + (dtSinceAnchorMs * this.shuttleRate * projectFps) / 1000;
            if (this.shuttleRate === 1) {
              const audioFrame = this.audioEngine?.getAudiblePlaybackFrame?.(this.project, this.currentFrame);
              if (audioFrame !== null && audioFrame !== undefined && Number.isFinite(audioFrame)) {
                const driftMs = ((targetFloat - audioFrame) / projectFps) * 1000;
                const inStartupWindow = (now - startPerfMs) < 900;
                if (!this._initialAudioSynced && inStartupWindow && Math.abs(driftMs) > 8 && Math.abs(driftMs) < 900) {
                  this._initialAudioSynced = true;
                  this._playAnchorFrame = audioFrame;
                  this._playAnchorPerfMs = now;
                  targetFloat = audioFrame;
                } else {
                  this._initialAudioSynced = true;
                  if (Math.abs(driftMs) > (inStartupWindow ? 14 : 20) && Math.abs(driftMs) < 480) {
                    const gain = inStartupWindow ? 0.80 : 0.52;
                    const correctedFloat = targetFloat - (targetFloat - audioFrame) * gain;
                    this._playAnchorFrame = correctedFloat;
                    this._playAnchorPerfMs = now;
                    targetFloat = correctedFloat;
                  }
                }
              }
            }
            const targetInt = this.shuttleRate >= 0
              ? Math.floor(targetFloat + 0.08)
              : Math.ceil(targetFloat - 0.08);
            if ((this.shuttleRate > 0 && targetInt <= this.currentFrame) || (this.shuttleRate < 0 && targetInt >= this.currentFrame)) {
              finishTick();
              return;
            }
            const rawStep = targetInt - this.currentFrame;
            if (Math.abs(rawStep) > 10) {
              this.currentFrame += Math.sign(rawStep) * 10;
              this._playAnchorPerfMs = now;
              this._playAnchorFrame = this.currentFrame;
            } else {
              this.currentFrame = targetInt;
            }
          }
          this.lastTickMs = now;

          const loopMaxF = this.getPlayheadMaxFrame();
          if (loopMaxF <= 0) {
            this.currentFrame = 0;
            this.pause();
            this.timelineView.updatePlayhead(0, { autoScroll: true, forceAutoScroll: true });
            this.updateTransportLabels(0);
            this.renderPreview();
            ticking = false;
            return;
          }
          if (this.currentFrame >= loopMaxF) {
            this.currentFrame = loopMaxF;
            this.pause();
            this.timelineView.updatePlayhead(loopMaxF, { autoScroll: true, forceAutoScroll: true });
            this.updateTransportLabels(loopMaxF);
            this.renderPreview();
            ticking = false;
            return;
          } else if (this.currentFrame <= 0) {
            this.currentFrame = 0;
            this.pause();
            this.timelineView.updatePlayhead(0, { autoScroll: true, forceAutoScroll: true });
            this.updateTransportLabels(loopMaxF);
            this.renderPreview();
            ticking = false;
            return;
          }
          const hudIntervalMs = curQuality === 'low' ? 80 : 50;
          if ((now - lastHudUpdateMs) >= hudIntervalMs) {
            lastHudUpdateMs = now;
            this.timelineView.updatePlayhead(this.currentFrame, { autoScroll: true });
            this.updateTransportLabels(loopMaxF);
          }
          if (this.shuttleRate === 1) {
            this.audioEngine?.syncPlayback?.(this.project, this.currentFrame, this.mediaMap);
          }
          if (this.shuttleRate > 0) {
            if (!nativeFull) {
              this.renderer.syncVideoPlayback(this.project, this.currentFrame, this.mediaMap, true, this.shuttleRate);
            }
            if (!this.isPlaying || token !== this.playToken) {
              ticking = false;
              return;
            }
            this.renderPreview();
            finishTick();
            return;
          }
          this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, false)
            .catch(() => {})
            .finally(() => {
              try {
                if (this.isPlaying && token === this.playToken) {
                  this.renderPreview();
                }
              } catch (err) {
                console.warn('Reverse playback render recovery:', err);
              }
              finishTick();
            });
          return;
        } catch (err) {
          console.warn('Playback tick recovery:', err);
          finishTick();
          return;
        }
      }
      if (this.isPlaying && token === this.playToken) {
        this.rafId = requestAnimationFrame(tick);
      } else if (token === this.playToken) {
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  pause() {
    this.isPlaying = false;
    this.shuttleRate = 0;
    this.playToken++;
    try { window.AndroidBridge?.setPreviewPlaybackActive?.(false); } catch {}
    if (this.renderer) {
      this.renderer.isPlaybackActive = false;
      this.renderer.invalidateNativeStaticScene?.();
      this.renderer.invalidateNativeBakedChunk?.();
    }
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.audioEngine.stopAll();
    this.renderer.syncVideoPlayback(this.project, this.currentFrame, this.mediaMap, false, 0);
    const pauseIcon = document.getElementById('iconPlayPause');
    if (pauseIcon) pauseIcon.className = 'bi bi-play-fill';
    const fvIconPause = document.getElementById('iconFullviewPlayPause');
    if (fvIconPause) fvIconPause.className = 'bi bi-play-fill';
    this.timelineView?.updatePlayhead?.(this.currentFrame, { autoScroll: false });
    this.updateTransportLabels();
    this.renderPreview();
  }

  setShuttlePlay(dir) {
    if (dir === 0) {
      this.pause();
      this.showToast('Shuttle Pause (K)');
      return;
    }
    const curDir = this.shuttleRate < 0 ? -1 : this.shuttleRate > 0 ? 1 : 0;
    const curMag = Math.abs(this.shuttleRate || 0);
    const nextMag = (this.isPlaying && curDir === dir)
      ? (curMag >= 4 ? 1 : curMag === 2 ? 4 : 2)
      : 1;
    const nextRate = dir * nextMag;
    this.play(nextRate);
    this.showToast(`Shuttle ${nextRate > 0 ? `+${nextRate}x` : `${nextRate}x`}`);
  }

  jumpCutPoint(dir = 1) {
    const cuts = TimelineEngine.getCutPointFrames(this.project);
    if (!cuts.length) return;
    const cur = Math.round(this.currentFrame);
    let target = cur;
    if (dir > 0) {
      const next = cuts.find((f) => f > cur + 1);
      target = next !== undefined ? next : cuts[cuts.length - 1];
    } else {
      for (let i = cuts.length - 1; i >= 0; i--) {
        if (cuts[i] < cur - 1) {
          target = cuts[i];
          break;
        }
      }
      if (target === cur) target = 0;
    }
    this.pause();
    this.seekToFrame(target);
    this.showToast(`Cut Point @ F${target}`);
  }

  _syncUiAfterSelectionChange() {
    this.updateTransportLabels();
    const updatedInPlace = this.timelineView?.updateSelectionOnly?.(
      this.project,
      this.selectedLayerId,
      this.selectedLayerIds,
      Boolean(this.multiSelectMode)
    );
    if (!updatedInPlace) {
      this.updateAllUI();
      return;
    }
    const totalGroupCount = Math.max(this.timelineView?.checkedLayerIds?.size || 0, this.selectedLayerIds.size);
    document.getElementById('btnGroupChecked')?.classList.toggle('d-none', totalGroupCount < 2);
    this.renderPreview();
    this.panels.refreshAll();
    this.renderBottomToolbar();
  }

  selectLayer(layerId, opts = {}) {
    if (this.selectedLayerId === layerId && !opts.force) return;
    if (this._pending3DLayerPose && this._pending3DLayerPose.layerId !== layerId) {
      this._pending3DLayerPose = null;
      this.renderer.setPending3DPose(null, this._pending3DCamPose);
    }
    this.selectedLayerId = layerId;
    if (!opts.preserveMulti) {
      this.selectedLayerIds = layerId ? new Set([layerId]) : new Set();
    }
    if (opts.skipTimelineRender) {
      this.updateTransportLabels();
      this.renderPreview();
      this.panels.refreshAll();
      this.renderBottomToolbar();
      return;
    }
    if (opts.force) {
      this.updateAllUI();
      return;
    }
    this._syncUiAfterSelectionChange();
  }

  toggleMultiSelectLayer(layerId) {
    if (!layerId) return;
    if (!this.selectedLayerIds || this.selectedLayerIds.size === 0) {
      this.selectedLayerIds = new Set(this.selectedLayerId ? [this.selectedLayerId] : []);
    }
    if (this.selectedLayerIds.has(layerId)) {
      this.selectedLayerIds.delete(layerId);
      if (this.selectedLayerId === layerId) {
        this.selectedLayerId = [...this.selectedLayerIds][0] || null;
      }
    } else {
      this.selectedLayerIds.add(layerId);
      this.selectedLayerId = layerId;
    }
    this._syncUiAfterSelectionChange();
  }

  setMarqueeSelection(ids) {
    const clean = Array.isArray(ids) ? ids.filter((id) => this.project.layers.some((l) => l.id === id)) : [];
    this.selectedLayerIds = new Set(clean);
    this.selectedLayerId = clean[0] || null;
    this.updateAllUI();
    if (clean.length >= 2) {
      this.showToast(`Selected ${clean.length} clips`);
    }
  }

  selectAllLayersByPlayheadSide(side = 'right') {
    const isLeft = side === 'left';
    const matches = TimelineEngine.selectLayersByPlayheadSide(this.project, side, this.currentFrame);
    const ids = matches.map((l) => l.id);
    this.selectedLayerIds = new Set(ids);
    this.selectedLayerId = ids[0] || null;
    this.updateAllUI();
    if (ids.length > 0) {
      this.showToast(
        isLeft
          ? `Selected ${ids.length} item di kiri playhead`
          : `Selected ${ids.length} item di kanan playhead`
      );
    } else {
      this.showToast(
        isLeft
          ? 'Tidak ada item di kiri playhead'
          : 'Tidak ada item di kanan playhead'
      );
    }
  }

  toggleMute(layerId) {
    const l = this.project.layers.find((x) => x.id === layerId);
    if (!l) return;
    this.mutateProject(() => {
      if (!l.audioProps) {
        l.audioProps = {
          volume: 1.0,
          fadeInFrames: 0,
          fadeOutFrames: 0,
          muted: false,
          voiceEffect: 'none',
          reduceNoise: false,
          normalize: false
        };
      }
      l.audioProps.muted = !l.audioProps.muted;
    });
  }

  toggleVisibility(layerId) {
    const l = this.project.layers.find((x) => x.id === layerId);
    if (!l) return;
    this.mutateProject(() => { l.visible = !l.visible; });
  }

  toggleLock(layerId) {
    const l = this.project.layers.find((x) => x.id === layerId);
    if (!l) return;
    this.mutateProject(() => { l.locked = !l.locked; });
  }

  toggleTrackCompact(layerId) {
    const l = this.project.layers.find((x) => x.id === layerId);
    if (!l) return;
    this.mutateProject(() => { l.trackCompact = !l.trackCompact; });
  }

  toggleKfExpanded(layerId) {
    const l = this.project.layers.find((x) => x.id === layerId);
    if (!l) return;
    l.kfExpanded = !l.kfExpanded;
    if (l.kfExpanded) {
      this.selectedLayerId = l.id;
    }
    this.scheduleAutosave();
    this.updateAllUI();
  }

  togglePropLaneKeyframe(layerId, laneKey, frame = this.currentFrame) {
    const l = this.project.layers.find((x) => x.id === layerId);
    if (!l) return;
    const is3D = Boolean(this.viewport3D?.enabled);
    if (l.type !== 'camera' && this._pending3DLayerPose?.layerId === l.id && (laneKey === 'position' || laneKey === 'rotation' || laneKey === 'scale' || laneKey === 'opacity')) {
      this.commitPending3DLayerKeyframe(l);
      return;
    }
    let res = null;
    this.mutateProject(() => {
      res = KeyframeEngine.togglePropLaneKeyframeAtFrame(l, laneKey, frame, l.type === 'camera' ? 'smooth' : 'easeInOut', { is3D });
      if (l.type === 'camera') TimelineEngine.syncLayerToCamera(this.project, l);
    });
    if (res) {
      const group = KeyframeEngine.getLaneGroupByKey(laneKey, l);
      const label = group?.label || laneKey;
      this.showToast(res.added ? `Keyframe ${label} + F${res.frame}` : `Keyframe ${label} @ F${res.frame} dihapus`);
    }
  }

  toggleAllTracksCompact() {
    if (!this.project.layers.length) return;
    const singleTracks = this.project.layers.filter((l) => l.trackRole !== 'main');
    const hasMain = this.project.layers.some((l) => l.trackRole === 'main');
    const allCompact =
      singleTracks.every((l) => Boolean(l.trackCompact)) &&
      (!hasMain || Boolean(this.project.settings?.mainTrackCompact));
    const next = !allCompact;
    this.mutateProject(() => {
      singleTracks.forEach((l) => { l.trackCompact = next; });
      if (hasMain) {
        if (!this.project.settings) this.project.settings = {};
        this.project.settings.mainTrackCompact = next;
      }
    });
  }

  setLayerTransformProps(layer, propMap, pushHistory = true, opts = {}) {
    if (!layer || !propMap || typeof propMap !== 'object') return;
    const entries = [];
    for (const [prop, value] of Object.entries(propMap)) {
      const numVal = Number(value);
      if (Number.isFinite(numVal)) entries.push([prop, numVal]);
    }
    if (!entries.length) return;
    const curFrame = Math.max(0, Math.round(this.currentFrame));
    const has3DProp = entries.some(([prop]) => prop === 'z' || prop === 'rotX' || prop === 'rotY');
    const in3D = Boolean(this.viewport3D?.enabled);
    const autoRec = Boolean(this.viewport3D?.autoRecord);
    const allowDirect3D = Boolean(opts?.allowDirect3D);

    // Strict 3D mode: moving/tilting in 3D stages pose until user explicitly clicks Add Keyframe
    if ((in3D || (has3DProp && !allowDirect3D)) && !autoRec) {
      if (!this._pending3DLayerPose || this._pending3DLayerPose.layerId !== layer.id || this._pending3DLayerPose.frame !== curFrame) {
        this._pending3DLayerPose = { layerId: layer.id, frame: curFrame, props: {} };
      }
      for (const [prop, numVal] of entries) {
        this._pending3DLayerPose.props[prop] = numVal;
      }
      this.renderer.setPending3DPose(this._pending3DLayerPose, this._pending3DCamPose);
      this.updateTransportLabels();
      this.syncViewport3DUI();
      if (pushHistory) {
        this.panels.renderTextKeyframePanel();
      }
      this.renderPreview();
      return;
    }

    const applyFn = () => {
      const mulProps = new Set(['scaleX', 'scaleY', 'scaleZ', 'opacity']);
      for (const [prop, numVal] of entries) {
        const track = layer.keyframes?.[prop];
        const hasTrack = Array.isArray(track) && track.length > 0;
        const hasManualKf = hasTrack && track.some((k) => !k?.presetTag);
        if (hasManualKf) {
          KeyframeEngine.setKeyframe(layer, prop, curFrame, numVal);
        } else if (hasTrack) {
          if (!layer.transform) layer.transform = {};
          const prevBase = Number(layer.transform[prop] ?? KeyframeEngine.getDefaultPropValue(layer, prop));
          const isUnitTextLayer = layer.type === 'text' && Boolean(layer.textAnimUnit) && layer.textAnimUnit !== 'sentence';
          const curEval = isUnitTextLayer
            ? prevBase
            : Number(KeyframeEngine.getValueAtFrame(layer, prop, curFrame, prevBase));
          if (mulProps.has(prop)) {
            if (Math.abs(curEval) > 0.001) {
              const ratio = numVal / curEval;
              const nextBase = prop === 'opacity'
                ? Math.max(0, Math.min(1, prevBase * ratio))
                : prevBase * ratio;
              layer.transform[prop] = nextBase;
              for (let ki = 0; ki < track.length; ki++) {
                const kv = Number(track[ki].value) * ratio;
                track[ki].value = prop === 'opacity' ? Math.max(0, Math.min(1, kv)) : kv;
              }
            } else {
              layer.transform[prop] = prop === 'opacity' ? Math.max(0, Math.min(1, numVal)) : numVal;
            }
          } else {
            const delta = numVal - curEval;
            layer.transform[prop] = prevBase + delta;
            for (let ki = 0; ki < track.length; ki++) {
              track[ki].value = Number(track[ki].value) + delta;
            }
          }
        } else if (in3D && autoRec) {
          const anchorFrame = Math.max(0, Math.round(layer.startFrame || 0));
          const baseVal = Number(layer.transform?.[prop] ?? KeyframeEngine.getDefaultPropValue(layer, prop));
          if (curFrame !== anchorFrame) {
            KeyframeEngine.setKeyframe(layer, prop, anchorFrame, baseVal);
          }
          KeyframeEngine.setKeyframe(layer, prop, curFrame, numVal);
        } else {
          if (!layer.transform) layer.transform = {};
          layer.transform[prop] = numVal;
        }
      }
      if (layer.type === 'camera') TimelineEngine.syncLayerToCamera(this.project, layer);
    };
    if (pushHistory) {
      this.mutateProject(applyFn);
    } else {
      applyFn();
      this.renderer?.invalidateNativeStaticScene?.();
      this.renderer?.invalidateNativeBakedChunk?.();
      this._lastNativeSceneJsonSent = '';
      if (in3D && autoRec) this._scheduleLiveAutoRecTimelineRefresh();
      this.renderPreview();
    }
  }

  setLayerTransformProp(layer, prop, value, pushHistory = true) {
    this.setLayerTransformProps(layer, { [prop]: value }, pushHistory);
  }

  setTextInspectorProp(layer, prop, value, pushHistory = true) {
    if (!layer || layer.type !== 'text' || !prop) return;
    const COLOR_PROPS = new Set(['color', 'strokeColor', 'gradientColor2', 'strokeGradientColor2', 'shadowColor', 'glowColor']);
    const BOOL_PROPS = new Set(['italic', 'underline', 'gradientEnabled', 'strokeGradientEnabled', 'outlineEnabled', 'shadowEnabled', 'glowEnabled']);
    const STRING_PROPS = new Set(['text', 'align', 'textCase', 'fontFamily', 'fontFallback', 'fontWeight']);
    const isColor = COLOR_PROPS.has(prop);
    const isBool = BOOL_PROPS.has(prop);
    const isStr = STRING_PROPS.has(prop);

    let nextVal;
    if (isColor) {
      nextVal = normalizeHexColor(String(value || '#ffffff'), '#ffffff');
    } else if (isBool) {
      nextVal = Boolean(value);
    } else if (isStr) {
      nextVal = prop === 'fontWeight' ? String(value || '700') : String(value ?? '');
    } else {
      nextVal = Number(value);
      if (!Number.isFinite(nextVal)) return;
    }

    const TRANSFORM_PROPS = new Set(['x', 'y', 'z', 'scaleX', 'scaleY', 'scaleZ', 'extrudeDepth', 'rotX', 'rotY', 'rotation', 'anchorX', 'anchorY', 'opacity']);
    const curFrame = Math.max(0, Math.round(this.currentFrame || 0));
    const anchorFrame = Math.max(0, Math.round(layer.startFrame || 0));

    const applyFn = () => {
      if (!layer.transform) layer.transform = {};
      if (!layer.textProps) layer.textProps = {};
      layer.textProps._rev = (Number(layer.textProps._rev) || 0) + 1;
      if (this.renderer?.invalidateTextLayerCaches) {
        this.renderer.invalidateTextLayerCaches(layer.id);
      } else {
        this.renderer?.rasterCache?.delete(layer.id);
        this.renderer?._charMeasureCache?.delete(layer.id);
      }
      if (isBool) {
        layer.textProps[prop] = nextVal;
        if (prop === 'outlineEnabled') {
          if (nextVal) {
            if (Array.isArray(layer.textProps._savedStrokeWidthKf) && layer.textProps._savedStrokeWidthKf.length > 0 &&
                !(layer.keyframes?.strokeWidth?.length > 0)) {
              if (!layer.keyframes) layer.keyframes = {};
              layer.keyframes.strokeWidth = JSON.parse(JSON.stringify(layer.textProps._savedStrokeWidthKf));
            }
            delete layer.textProps._savedStrokeWidthKf;
            const restoreW = Math.max(1, Number(layer.textProps.lastStrokeWidth) || 4);
            if ((Number(layer.textProps.strokeWidth) || 0) <= 0) {
              layer.textProps.strokeWidth = restoreW;
            }
            if ((layer.keyframes?.strokeWidth?.length || 0) > 0) {
              const curSw = KeyframeEngine.getValueAtFrame(layer, 'strokeWidth', curFrame, 0);
              if (curSw <= 0) KeyframeEngine.setKeyframe(layer, 'strokeWidth', curFrame, restoreW);
            }
          } else {
            if ((Number(layer.textProps.strokeWidth) || 0) > 0) {
              layer.textProps.lastStrokeWidth = Number(layer.textProps.strokeWidth);
            }
            layer.textProps.strokeWidth = 0;
            if ((layer.keyframes?.strokeWidth?.length || 0) > 0) {
              layer.textProps._savedStrokeWidthKf = JSON.parse(JSON.stringify(layer.keyframes.strokeWidth));
              delete layer.keyframes.strokeWidth;
            }
          }
        } else if (prop === 'shadowEnabled') {
          if (nextVal) {
            if (layer.textProps.shadowOpacity == null) layer.textProps.shadowOpacity = 0.65;
            if ((Number(layer.textProps.shadowBlur) || 0) <= 0.05 && (Number(layer.textProps.shadowDistance) || 0) <= 0.05) {
              layer.textProps.shadowBlur = Number(layer.textProps._lastShadowBlur) || 12;
              layer.textProps.shadowDistance = Number(layer.textProps._lastShadowDistance) || 4;
              const ang = Number(layer.textProps.shadowAngle ?? 90);
              const rad = (ang * Math.PI) / 180;
              layer.textProps.shadowOffsetX = Math.round(Math.cos(rad) * layer.textProps.shadowDistance * 10) / 10;
              layer.textProps.shadowOffsetY = Math.round(Math.sin(rad) * layer.textProps.shadowDistance * 10) / 10;
            }
          } else {
            if ((Number(layer.textProps.shadowBlur) || 0) > 0) {
              layer.textProps._lastShadowBlur = Number(layer.textProps.shadowBlur);
            }
            if ((Number(layer.textProps.shadowDistance) || 0) > 0) {
              layer.textProps._lastShadowDistance = Number(layer.textProps.shadowDistance);
            }
          }
        } else if (prop === 'glowEnabled') {
          if (nextVal) {
            const restoreG = Math.max(10, Number(layer.textProps.lastGlowIntensity) || 65);
            if (!layer.textProps.glowColor) {
              layer.textProps.glowColor = layer.textProps.color || '#A3FF12';
            }
            if ((Number(layer.textProps.glowRadius) || 0) <= 0) {
              layer.textProps.glowRadius = 24;
            }
            if ((Number(layer.textProps.glowIntensity) || 0) <= 0.1 && (Number(layer.textProps.textGlow) || 0) <= 0.1) {
              layer.textProps.glowIntensity = restoreG;
            }
          } else {
            const prevG = Math.max(Number(layer.textProps.glowIntensity) || 0, Number(layer.textProps.textGlow) || 0);
            if (prevG > 0) layer.textProps.lastGlowIntensity = prevG;
          }
        }
        return;
      }
      if (isStr && prop !== 'fontWeight') {
        layer.textProps[prop] = nextVal;
        if (prop === 'text') {
          const trimmed = nextVal.trim();
          if (trimmed && (layer.name === 'Title Text' || !layer.name)) {
            layer.name = trimmed.slice(0, 26);
          }
        }
        if (prop === 'fontFamily' || prop === 'fontFallback') {
          layer.textProps._rev = (Number(layer.textProps._rev) || 0) + 1;
          this.renderer?.clearFontRasterCache?.();
          this.ensureCanvasFontLoaded?.(layer.textProps.fontFamily, layer.textProps.fontWeight, layer.textProps.italic, false);
        }
        return;
      }

      const keyframeVal = prop === 'fontWeight'
        ? (String(nextVal).trim().toLowerCase() === 'normal'
            ? 400
            : (String(nextVal).trim().toLowerCase() === 'bold' ? 700 : (Number(nextVal) || 700)))
        : nextVal;
      const kfOpts = KeyframeEngine.getTimelineKeyframeFilterOpts(layer);
      const hasTrack = (layer.keyframes?.[prop]?.length || 0) > 0 && (layer.keyframes?.[prop] || []).some((k) => !kfOpts?.excludePresetTags?.includes(k.presetTag));
      const baseVal = TRANSFORM_PROPS.has(prop)
        ? Number(layer.transform[prop] ?? KeyframeEngine.getDefaultPropValue(layer, prop))
        : KeyframeEngine.getDefaultPropValue(layer, prop);

      if (hasTrack) {
        KeyframeEngine.setKeyframe(layer, prop, curFrame, keyframeVal);
      } else if (curFrame !== anchorFrame && KeyframeEngine.getAllKeyframeFrames(layer, kfOpts).length >= 1) {
        KeyframeEngine.setKeyframe(layer, prop, anchorFrame, baseVal);
        KeyframeEngine.setKeyframe(layer, prop, curFrame, keyframeVal);
      } else if (TRANSFORM_PROPS.has(prop)) {
        layer.transform[prop] = keyframeVal;
      } else {
        layer.textProps[prop] = nextVal;
      }
      if (prop === 'fontWeight' || prop === 'italic') {
        layer.textProps._rev = (Number(layer.textProps._rev) || 0) + 1;
        this.renderer?.clearFontRasterCache?.();
        this.ensureCanvasFontLoaded?.(layer.textProps.fontFamily, layer.textProps.fontWeight, layer.textProps.italic, false);
      }
      if (prop === 'fontSize' && (layer.keyframes?.fontSize?.length || 0) === 0) {
        layer.textProps.fontSize = nextVal;
      }
      if (prop === 'strokeWidth' && Number(nextVal) > 0) {
        layer.textProps.outlineEnabled = true;
        layer.textProps.lastStrokeWidth = Number(nextVal);
      }
      if ((prop === 'glowIntensity' || prop === 'textGlow' || prop === 'strokeGlow') && Number(nextVal) > 0.1) {
        layer.textProps.glowEnabled = true;
        layer.textProps.lastGlowIntensity = Number(nextVal);
      }
      if (prop === 'shadowDistance' || prop === 'shadowAngle') {
        const dist = prop === 'shadowDistance'
          ? Math.max(0, Number(nextVal) || 0)
          : Math.max(0, Number(layer.textProps.shadowDistance ?? Math.hypot(Number(layer.textProps.shadowOffsetX) || 0, Number(layer.textProps.shadowOffsetY) || 0)));
        const ang = prop === 'shadowAngle'
          ? Number(nextVal) || 0
          : Number(layer.textProps.shadowAngle ?? 90);
        const rad = (ang * Math.PI) / 180;
        layer.textProps.shadowDistance = dist;
        layer.textProps.shadowAngle = ang;
        layer.textProps.shadowOffsetX = Math.round(Math.cos(rad) * dist * 10) / 10;
        layer.textProps.shadowOffsetY = Math.round(Math.sin(rad) * dist * 10) / 10;
        if (dist > 0.1) layer.textProps.shadowEnabled = true;
      }
      if ((prop === 'shadowBlur' || prop === 'textShadowBlur' || prop === 'strokeShadowBlur') && Number(nextVal) > 0.1) {
        layer.textProps.shadowEnabled = true;
      }
      if (prop === 'blur' && layer.fx) {
        layer.fx.blur = nextVal;
      }
    };

    if (pushHistory) {
      this.mutateProject(applyFn);
    } else {
      applyFn();
      this.renderer?.invalidateNativeStaticScene?.();
      this.renderer?.invalidateNativeBakedChunk?.();
      this._lastNativeSceneJsonSent = '';
      this._scheduleLiveAutoRecTimelineRefresh();
      this.renderPreview();
    }
  }

  toggleTextInspectorPropKeyframe(layer, prop, frame = this.currentFrame) {
    if (!layer || !prop) return null;
    const f = Math.max(0, Math.round(frame));
    const isColor = prop === 'color' || prop === 'strokeColor' || prop === 'gradientColor2' || prop === 'strokeGradientColor2' || prop === 'shadowColor' || prop === 'glowColor';
    let added = false;
    this.mutateProject(() => {
      if (layer.textProps) {
        layer.textProps._rev = (Number(layer.textProps._rev) || 0) + 1;
      }
      this.renderer?.rasterCache?.delete(layer.id);
      this.renderer?._charMeasureCache?.delete(layer.id);
      const existing = KeyframeEngine.getKeyframeAtFrame(layer, prop, f);
      if (existing) {
        KeyframeEngine.removeKeyframe(layer, prop, f);
        added = false;
      } else {
        let curVal;
        if (isColor) {
          curVal = KeyframeEngine.getColorAtFrame(layer, f, KeyframeEngine.getDefaultPropValue(layer, prop), prop);
        } else if (['x', 'y', 'z', 'scaleX', 'scaleY', 'scaleZ', 'rotX', 'rotY', 'rotation', 'anchorX', 'anchorY', 'opacity'].includes(prop)) {
          const tf = KeyframeEngine.getTransformAtFrame(layer, f);
          curVal = tf[prop] ?? KeyframeEngine.getDefaultPropValue(layer, prop);
        } else {
          curVal = KeyframeEngine.getValueAtFrame(layer, prop, f, KeyframeEngine.getDefaultPropValue(layer, prop));
        }
        KeyframeEngine.setKeyframe(layer, prop, f, curVal);
        added = true;
      }
    });
    this.showToast(added ? `Keyframe ${prop} + F${f}` : `Keyframe ${prop} @ F${f} dihapus`);
    return added;
  }

  setCameraProps(propMap, pushHistory = false, recordKeyframe = null) {
    if (!propMap || typeof propMap !== 'object') return;
    const entries = [];
    for (const [prop, value] of Object.entries(propMap)) {
      const numVal = Number(value);
      if (!Number.isFinite(numVal)) continue;
      entries.push([prop, prop === 'zoom' ? this._safePositiveZoom(numVal) : numVal]);
    }
    if (!entries.length) return;
    const cam = this.project.camera;
    const curFrame = Math.max(0, Math.round(this.currentFrame));
    const autoRec = recordKeyframe !== null
      ? Boolean(recordKeyframe)
      : Boolean(this.viewport3D?.enabled && this.viewport3D?.autoRecord);

    // Strict 3D Camera rule: without Auto-Rec, camera movement stages preview until Keyframe button is clicked
    // Sticky across playback & scrub when unkeyframed so moved camera never resets on Play
    if (!autoRec) {
      const prevProps = this._pending3DCamPose?.props ? { ...this._pending3DCamPose.props } : {};
      if (!this._pending3DCamPose || this._pending3DCamPose.frame !== curFrame) {
        this._pending3DCamPose = { frame: curFrame, props: prevProps };
      }
      for (const [prop, numVal] of entries) {
        this._pending3DCamPose.props[prop] = numVal;
      }
      this.renderer.setPending3DPose(this._pending3DLayerPose, this._pending3DCamPose);
      this._lastNativeSceneJsonSent = '';
      this.renderer?.invalidateNativeBakedChunk?.();
      this.updateTransportLabels();
      this.syncViewport3DUI();
      if (pushHistory) {
        this.panels?.renderCameraPanel();
      }
      this.renderPreview();
      return;
    }

    const applyFn = () => {
      cam.enabled = true;
      for (const [prop, numVal] of entries) {
        const track = cam.keyframes?.[prop];
        const hasTrack = Array.isArray(track) && track.length > 0;
        if (!hasTrack && curFrame > 0) {
          const baseVal = Number(cam[prop] ?? (prop === 'zoom' ? 1 : 0));
          KeyframeEngine.setKeyframe(cam, prop, 0, baseVal, 'smooth');
        }
        KeyframeEngine.setKeyframe(cam, prop, curFrame, numVal, 'smooth');
        if (curFrame === 0 || !hasTrack) {
          cam[prop] = numVal;
        }
        if (this._pending3DCamPose?.props) {
          delete this._pending3DCamPose.props[prop];
        }
      }
      if (this._pending3DCamPose && Object.keys(this._pending3DCamPose.props || {}).length === 0) {
        this._pending3DCamPose = null;
      }
      this.renderer?.setPending3DPose?.(this._pending3DLayerPose, this._pending3DCamPose);
      this._syncCameraTimelineItemIfNeeded(Boolean(this.viewport3D?.autoRecord));
    };
    this._lastNativeSceneJsonSent = '';
    this.renderer?.invalidateNativeBakedChunk?.();
    if (pushHistory) {
      this.mutateProject(applyFn, { clearCameraPending: true });
    } else {
      applyFn();
      this._scheduleLiveAutoRecTimelineRefresh();
      this.renderPreview();
    }
  }

  setCameraProp(prop, value, pushHistory = false, recordKeyframe = null) {
    this.setCameraProps({ [prop]: value }, pushHistory, recordKeyframe);
  }

  _computeTimedAdjustmentDuration(startFrame) {
    const fps = Math.max(1, this.project.fps || 30);
    const clip = (this.project.layers || []).find(
      (l) => (l.type === 'video' || l.type === 'image') && startFrame >= l.startFrame && startFrame < l.endFrame
    );
    if (clip) {
      return Math.max(30, Math.min(clip.endFrame - startFrame, fps * 5));
    }
    return fps * 3;
  }

  applyFilterAsTimelineItem(filterPreset, { forceNew = false } = {}) {
    if (!filterPreset) return null;
    const cur = this.getSelectedLayer();
    const isFilterAdj = cur && cur.type === 'adjustment' &&
      (cur.adjustmentKind === 'filter' || (!cur.adjustmentKind && TimelineEngine.getActiveVfxList(cur).length === 0));
    if (!forceNew && isFilterAdj) {
      this.mutateProject(() => {
        cur.adjustmentKind = 'filter';
        cur.name = filterPreset.id === 'normal' ? 'Filter: Normal' : `Filter: ${filterPreset.label}`;
        TimelineEngine.applyFilterWithIntensity(cur, filterPreset.id, filterPreset.fx, cur.filterIntensity ?? 1);
      });
      this.showToast(`Filter timeline diperbarui: ${filterPreset.label}`);
      return cur;
    }

    const startFrame = Math.max(0, Math.round(this.currentFrame || 0));
    const durationFrames = this._computeTimedAdjustmentDuration(startFrame);
    let created = null;
    this.mutateProject(() => {
      created = TimelineEngine.createAdjustmentLayer(this.project, startFrame, {
        adjustmentKind: 'filter',
        name: `Filter: ${filterPreset.label}`,
        durationFrames,
        filterId: filterPreset.id,
        filterIntensity: 1,
        fx: { ...filterPreset.fx }
      });
      TimelineEngine.addLayer(this.project, created);
      TimelineEngine.normalizeTrackZOrder(this.project);
      this.selectedLayerId = created.id;
      this.selectedLayerIds = new Set([created.id]);
    });
    this.showToast(`Filter "${filterPreset.label}" ditambahkan ke timeline — tahan pojok kiri/kanan atas untuk atur durasi`);
    return created;
  }

  applyEffectAsTimelineItem(vfxPreset, { forceNew = false, stackOnExisting = false } = {}) {
    if (!vfxPreset) return null;
    const cur = this.getSelectedLayer();
    const isEffectAdj = cur && cur.type === 'adjustment' &&
      (cur.adjustmentKind === 'effect' || (!cur.adjustmentKind && TimelineEngine.getActiveVfxList(cur).length > 0));

    if (!forceNew && isEffectAdj) {
      let nextVfxId = this.panels?.selectedVfxId || null;
      this.mutateProject(() => {
        cur.adjustmentKind = 'effect';
        if (stackOnExisting) {
          const added = TimelineEngine.addLayerVfx(cur, vfxPreset.id, 0.75, 1.0);
          if (added) nextVfxId = added.id;
        } else if (vfxPreset.id === 'none') {
          TimelineEngine.setPrimaryLayerVfx(cur, 'none');
          cur.name = 'Effect FX';
          nextVfxId = null;
        } else if (nextVfxId && Array.isArray(cur.vfxStack) && cur.vfxStack.some((x) => x.id === nextVfxId)) {
          TimelineEngine.updateLayerVfx(cur, nextVfxId, { type: vfxPreset.id, enabled: true });
          cur.name = `FX: ${vfxPreset.label}`;
        } else {
          const stack = TimelineEngine.setPrimaryLayerVfx(cur, vfxPreset.id, cur.vfx?.intensity || 0.75, cur.vfx?.speed || 1.0);
          cur.name = `FX: ${vfxPreset.label}`;
          nextVfxId = stack[0]?.id || null;
        }
      });
      if (this.panels) {
        this.panels.selectedVfxId = nextVfxId;
        this.panels.renderEffectsPanel();
      }
      if (this.isPlaying && this.shuttleRate > 0) {
        this.renderer.syncVideoPlayback(this.project, this.currentFrame, this.mediaMap, true, this.shuttleRate);
      }
      this.showToast(`${stackOnExisting ? 'Efek dilapis' : 'Efek timeline diperbarui'}: ${vfxPreset.label}`);
      return cur;
    }

    if (vfxPreset.id === 'none') {
      this.showToast('Pilih efek untuk ditambahkan ke timeline');
      return null;
    }

    const startFrame = Math.max(0, Math.round(this.currentFrame || 0));
    const durationFrames = this._computeTimedAdjustmentDuration(startFrame);
    let created = null;
    this.mutateProject(() => {
      created = TimelineEngine.createAdjustmentLayer(this.project, startFrame, {
        adjustmentKind: 'effect',
        name: `FX: ${vfxPreset.label}`,
        durationFrames,
        vfx: { type: vfxPreset.id, intensity: 0.75, speed: 1.0 }
      });
      const stack = TimelineEngine.setPrimaryLayerVfx(created, vfxPreset.id, 0.75, 1.0);
      TimelineEngine.addLayer(this.project, created);
      TimelineEngine.normalizeTrackZOrder(this.project);
      this.selectedLayerId = created.id;
      this.selectedLayerIds = new Set([created.id]);
      if (this.panels) this.panels.selectedVfxId = stack[0]?.id || null;
    });
    if (this.panels) this.panels.renderEffectsPanel();
    if (this.isPlaying && this.shuttleRate > 0) {
      this.renderer.syncVideoPlayback(this.project, this.currentFrame, this.mediaMap, true, this.shuttleRate);
    }
    this.showToast(`Efek "${vfxPreset.label}" ditambahkan ke timeline — tahan pojok kiri/kanan atas untuk atur durasi`);
    return created;
  }

  setViewport3DEnabled(enabled) {
    const next = Boolean(enabled);
    if (!next) {
      this.clearPending3DPose(false);
      this.viewport3D.viewMode = 'camera';
      this.viewport3D.axisLock = 'free';
    }
    this.viewport3D.enabled = next;
    if (this.project?.camera) {
      if (next) {
        this.project.camera.enabled = true;
      } else {
        const hasCamKeyframes = Object.values(this.project.camera.keyframes || {}).some(
          (arr) => Array.isArray(arr) && arr.length > 0
        );
        if (!hasCamKeyframes) {
          this.project.camera.enabled = false;
        }
      }
    }
    this.renderer.setViewport3DState(this.viewport3D);
    this._lastNativeSceneJsonSent = '';
    this._lastNativeViewportSig = '';
    this.renderer?.invalidateNativeStaticScene?.();
    this.renderer?.invalidateNativeBakedChunk?.();
    this.syncViewport3DUI();
    this.updateTransportLabels();
    this.panels?.renderCameraPanel();
    this.panels?.renderTextKeyframePanel();
    this.renderPreview();
  }

  toggleViewport3D() {
    this.setViewport3DEnabled(!this.viewport3D.enabled);
  }

  _getDefaultSceneCam() {
    // Positioned cleanly behind and angled toward Render Cam + World Origin (0,0,0) so 3D camera body & layers are visible immediately
    return { x: 0, y: 0, z: 520, rotX: -18, rotY: 28, rotZ: 0, zoom: 0.74 };
  }

  setLayerExtrudeDepth(layer, depth, pushHistory = true) {
    if (!layer) return;
    const clamped = Math.max(0, Math.min(400, Number(depth) || 0));
    const curFrame = Math.max(0, Math.round(this.currentFrame || 0));
    const applyFn = () => {
      if (!layer.transform) layer.transform = {};
      if ((layer.keyframes?.extrudeDepth?.length || 0) > 0) {
        KeyframeEngine.setKeyframe(layer, 'extrudeDepth', curFrame, clamped);
      } else {
        layer.transform.extrudeDepth = clamped;
      }
    };
    if (pushHistory) {
      this.mutateProject(applyFn);
    } else {
      applyFn();
      this.renderPreview();
    }
  }

  setViewport3DViewMode(viewMode) {
    const next = viewMode === 'scene' ? 'scene' : 'camera';
    if (!this.viewport3D.enabled && next === 'scene') {
      this.setViewport3DEnabled(true);
    }
    this.viewport3D.viewMode = next;
    if (next === 'scene' && !this.viewport3D.sceneCam) {
      this.viewport3D.sceneCam = this._getDefaultSceneCam();
    }
    this.renderer.setViewport3DState(this.viewport3D);
    this._lastNativeSceneJsonSent = '';
    this._lastNativeViewportSig = '';
    this.renderer?.invalidateNativeStaticScene?.();
    this.renderer?.invalidateNativeBakedChunk?.();
    this.syncViewport3DUI();
    this.panels?.renderCameraPanel();
    this.renderPreview();
    this.showToast(
      next === 'scene'
        ? 'Scene View (Free Orbit 360°): terbang bebas ke belakang Render Cam & lihat rig 3D'
        : 'Camera View (WYSIWYG): preview tepat sesuai hasil Export'
    );
  }

  toggleViewport3DViewMode() {
    this.setViewport3DViewMode(this.viewport3D.viewMode === 'scene' ? 'camera' : 'scene');
  }

  setViewport3DAxisLock(axis) {
    const allowed = ['free', 'x', 'y', 'z'];
    const next = allowed.includes(axis) ? axis : 'free';
    this.viewport3D.axisLock = next;
    this.renderer.setViewport3DState(this.viewport3D);
    this.syncViewport3DUI();
    this.panels?.renderCameraPanel();
    this.renderPreview();
  }

  cycleViewport3DAxisLock() {
    const order = ['free', 'x', 'y', 'z'];
    const idx = order.indexOf(this.viewport3D.axisLock || 'free');
    this.setViewport3DAxisLock(order[(idx + 1) % order.length]);
  }

  snapActiveCameraToSceneView() {
    const sc = this.viewport3D?.sceneCam;
    if (!sc) return;
    const f = Math.round(this.currentFrame);
    const props = {
      x: Number((sc.x || 0).toFixed(1)),
      y: Number((sc.y || 0).toFixed(1)),
      z: Number((sc.z || 0).toFixed(1)),
      rotX: Number((sc.rotX || 0).toFixed(1)),
      rotY: Number((sc.rotY || 0).toFixed(1)),
      rotZ: Number((sc.rotZ || 0).toFixed(1)),
      zoom: this._roundUnboundedZoom(sc.zoom || 1)
    };
    this.viewport3D.viewMode = 'camera';
    this.renderer.setViewport3DState(this.viewport3D);
    if (this.viewport3D.autoRecord) {
      this.mutateProject(() => {
        this.project.camera.enabled = true;
        KeyframeEngine.commitStaged3DCameraPose(this.project.camera, f, props, 'smooth');
        this._syncCameraTimelineItemIfNeeded(true);
      });
      this.showToast(`Kamera Render di-Snap & direkam @ F${f}`);
    } else {
      this._pending3DCamPose = { frame: f, props };
      this.renderer.setPending3DPose(this._pending3DLayerPose, this._pending3DCamPose);
      this.updateTransportLabels();
      this.syncViewport3DUI();
      this.panels?.renderCameraPanel();
      this.renderPreview();
      this.showToast(`Kamera Render di-Snap ke Scene View — klik ◆ Keyframe @ F${f}`);
    }
  }

  _cancelSmoothCamTween() {
    if (this._camGsapTween) {
      try { this._camGsapTween.kill(); } catch {}
      this._camGsapTween = null;
    }
    if (this._camSmoothRaf) {
      cancelAnimationFrame(this._camSmoothRaf);
      this._camSmoothRaf = 0;
    }
    this._camSmoothGoal = null;
  }

  _tweenSceneCamTo(targetProps, toastMsg = null, duration = 0.34) {
    if (!this.viewport3D?.enabled) return;
    this._cancelSmoothCamTween();
    const sc = this.viewport3D.sceneCam || (this.viewport3D.sceneCam = this._getDefaultSceneCam());
    const proxy = {
      x: Number(sc.x) || 0,
      y: Number(sc.y) || 0,
      z: Number(sc.z) || 0,
      rotX: Number(sc.rotX) || 0,
      rotY: Number(sc.rotY) || 0,
      rotZ: Number(sc.rotZ) || 0,
      logZoom: Math.log(this._safePositiveZoom(sc.zoom || 1))
    };
    const goal = {};
    if (targetProps.x !== undefined) goal.x = targetProps.x;
    if (targetProps.y !== undefined) goal.y = targetProps.y;
    if (targetProps.z !== undefined) goal.z = targetProps.z;
    if (targetProps.rotX !== undefined) goal.rotX = targetProps.rotX;
    if (targetProps.rotY !== undefined) goal.rotY = targetProps.rotY;
    if (targetProps.rotZ !== undefined) goal.rotZ = targetProps.rotZ;
    if (targetProps.zoom !== undefined) goal.logZoom = Math.log(this._safePositiveZoom(targetProps.zoom));

    const applyProxy = () => {
      if (!this.viewport3D?.enabled || this.viewport3D.viewMode !== 'scene') {
        this._cancelSmoothCamTween();
        return;
      }
      sc.x = Number(proxy.x.toFixed(1));
      sc.y = Number(proxy.y.toFixed(1));
      sc.z = Number(proxy.z.toFixed(1));
      sc.rotX = Number(proxy.rotX.toFixed(2));
      sc.rotY = Number(proxy.rotY.toFixed(2));
      sc.rotZ = Number(proxy.rotZ.toFixed(2));
      sc.zoom = this._roundUnboundedZoom(Math.exp(proxy.logZoom));
      this._lastNativeSceneJsonSent = '';
      this.syncViewport3DUI();
      this.renderPreview();
    };

    this._camGsapTween = GsapMotionEngine.tweenProps(proxy, goal, {
      duration,
      ease: 'power3.out',
      onUpdate: applyProxy,
      onComplete: () => {
        this._camGsapTween = null;
        this.renderer?.invalidateNativeBakedChunk?.();
        this.panels?.renderCameraPanel();
      }
    });
    if (toastMsg) this.showToast(toastMsg);
  }

  snapViewportOrientationToAxis(axis) {
    if (axis === 'behind') {
      if (!this.viewport3D.enabled) this.setViewport3DEnabled(true);
      this.viewport3D.viewMode = 'scene';
      const rc = this.getEffectiveCamera(this.currentFrame);
      const targetBehind = {
        x: Number((rc.x || 0).toFixed(1)),
        y: Number((rc.y || 0).toFixed(1)),
        z: Number(((rc.z || 0) + 680).toFixed(1)),
        rotX: Number(((rc.rotX || 0) - 14).toFixed(1)),
        rotY: Number(((rc.rotY || 0) + 18).toFixed(1)),
        rotZ: Number((rc.rotZ || 0).toFixed(1)),
        zoom: 0.76
      };
      this.renderer.setViewport3DState(this.viewport3D);
      this.renderer?.hide3DOriginAndCamBadges?.();
      this._tweenSceneCamTo(targetBehind, 'Scene View -> Belakang Render Cam 3D', 0.36);
      return;
    }
    const presets = {
      x: { rotX: 0, rotY: -90, rotZ: 0 },
      y: { rotX: -82, rotY: 0, rotZ: 0 },
      z: { rotX: 0, rotY: 0, rotZ: 0 },
      reset: this._getDefaultSceneCam()
    };
    const p = presets[axis] || presets.z;
    this.renderer?.hide3DOriginAndCamBadges?.();
    if (this.viewport3D.viewMode === 'scene') {
      this._tweenSceneCamTo(p, `Scene View -> Sumbu ${axis.toUpperCase()}`, 0.32);
      return;
    }
    this.setCameraProps({ rotX: p.rotX, rotY: p.rotY, rotZ: p.rotZ }, false);
    this.showToast(`Kamera -> Sumbu ${axis.toUpperCase()}`);
  }

  resetTriadSphereOrientation() {
    if (!this.viewport3D?.enabled) return false;
    this._lastTriadTap = null;
    this.renderer?.hide3DOriginAndCamBadges?.();
    if (this.viewport3D.viewMode === 'scene') {
      const def = this._getDefaultSceneCam();
      this._tweenSceneCamTo(
        { rotX: def.rotX, rotY: def.rotY, rotZ: def.rotZ },
        'Bola 3D kembali ke posisi default awal',
        0.32
      );
      return true;
    }
    const autoRec = Boolean(this.viewport3D?.autoRecord);
    this.setCameraProps({ rotX: 0, rotY: 0, rotZ: 0 }, autoRec, autoRec ? true : false);
    this.showToast('Bola 3D kembali ke posisi default awal');
    return true;
  }

  toggleViewport3DAutoRecord() {
    this.setViewport3DAutoRecord(!this.viewport3D.autoRecord);
  }

  setViewport3DAutoRecord(enabled) {
    const next = Boolean(enabled);
    this.viewport3D.autoRecord = next;
    if (next) {
      if (!this.viewport3D.enabled || this.viewport3D.viewMode === 'scene') {
        this.viewport3D.enabled = true;
        this.viewport3D.viewMode = 'camera';
        this.renderer.setViewport3DState(this.viewport3D);
      }
      const curFrame = Math.max(0, Math.round(this.currentFrame));
      const curEffective = this.getEffectiveCamera(curFrame);
      this.mutateProject(() => {
        const cam = this.project.camera;
        cam.enabled = true;
        const camLayer = TimelineEngine.getOrCreateCameraLayer(this.project, { kfExpanded: false });
        const camFrames = KeyframeEngine.getAllCameraKeyframeFrames(cam);
        if (camFrames.length === 0) {
          const base = KeyframeEngine.getCameraAtFrame(cam, 0);
          for (const p of ['x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'zoom']) {
            const def = p === 'zoom' ? 1 : 0;
            KeyframeEngine.setKeyframe(cam, p, 0, Number((curFrame === 0 ? curEffective[p] : base[p]) ?? def), 'smooth');
            if (curFrame > 0) {
              KeyframeEngine.setKeyframe(cam, p, curFrame, Number(curEffective[p] ?? def), 'smooth');
            }
          }
        } else {
          for (const p of ['x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'zoom']) {
            const def = p === 'zoom' ? 1 : 0;
            KeyframeEngine.setKeyframe(cam, p, curFrame, Number(curEffective[p] ?? def), 'smooth');
          }
        }
        TimelineEngine.syncCameraToLayer(this.project, camLayer);
        if (!this.selectedLayerId) {
          this.selectedLayerId = camLayer.id;
          this.selectedLayerIds = new Set([camLayer.id]);
        }
      }, { clearCameraPending: true });
    } else {
      this.syncViewport3DUI();
      this.panels.renderCameraPanel();
    }
    this.showToast(
      next
        ? 'Auto-Rec 3D ON: item "3D Camera Rec" tampil di timeline & otomatis rekam keyframe'
        : 'Auto-Rec 3D OFF: gerak 3D tetap statis sampai klik ◆ Keyframe'
    );
  }

  smoothCameraPath() {
    const cam = this.project.camera;
    let totalKfs = 0;
    for (const arr of Object.values(cam.keyframes || {})) {
      totalKfs += Array.isArray(arr) ? arr.length : 0;
    }
    if (totalKfs < 2) {
      return this.showToast('Buat minimal 2 keyframe kamera untuk dihaluskan');
    }
    this.mutateProject(() => {
      KeyframeEngine.smoothCameraKeyframes(cam, 0.38);
      this._syncCameraTimelineItemIfNeeded(false);
    }, { clearCameraPending: true });
    this.showToast('Jalur gerakan kamera 3D diperhalus (Smooth Spline)');
  }

  setViewport3DTool(tool) {
    this.viewport3D.tool = tool;
    this.renderer.setViewport3DState(this.viewport3D);
    this.syncViewport3DUI();
    this.renderPreview();
  }

  syncViewport3DUI() {
    const on = Boolean(this.viewport3D?.enabled);
    document.getElementById('btnPreviewMode2D')?.classList.toggle('active', !on);
    document.getElementById('btnResetCameraQuick')?.classList.toggle('active', on);
    const modeLabel = document.getElementById('lblToolbarViewMode');
    if (modeLabel) modeLabel.textContent = on ? '3D' : '2D';
    document.getElementById('btnToolbarHamburger')?.classList.toggle('is-3d', on);
    const hud = document.getElementById('hud3DViewport');
    if (hud) {
      const wasVisible = !hud.classList.contains('d-none');
      hud.classList.toggle('d-none', !on);
      hud.classList.toggle('d-flex', on);
      if (wasVisible !== on) {
        this.renderer?.markPreviewLayoutDirty?.();
        this.renderer?.syncCanvasDimensions?.(this.project);
        this.syncNativePreviewViewport?.(true);
      }
    }
    const tool = this.viewport3D?.tool || 'move';
    document.getElementById('btn3DToolMove')?.classList.toggle('active', tool === 'move');
    document.getElementById('btn3DToolRotate')?.classList.toggle('active', tool === 'rotate');
    document.getElementById('btn3DToolScale')?.classList.toggle('active', tool === 'scale');
    document.getElementById('btn3DToolCam')?.classList.toggle('active', tool === 'camera');
    document.getElementById('btn3DCamAutoRec')?.classList.toggle('active', Boolean(this.viewport3D?.autoRecord));

    const axisLock = this.viewport3D?.axisLock || 'free';
    const axisBtn = document.getElementById('btn3DAxisLock');
    if (axisBtn) {
      axisBtn.dataset.axisLock = axisLock;
      axisBtn.textContent = axisLock === 'free' ? 'Free' : axisLock.toUpperCase();
    }

    const isSceneView = this.viewport3D?.viewMode === 'scene';
    const viewBtn = document.getElementById('btn3DViewToggle');
    if (viewBtn) {
      viewBtn.textContent = isSceneView ? 'Scene' : 'Cam';
      viewBtn.classList.toggle('is-scene-view', isSceneView);
    }
    document.getElementById('btn3DSnapCam')?.classList.toggle('d-none', !isSceneView);

    const curFrame = Math.round(this.currentFrame);
    const hasPendingLayer = Boolean(this._pending3DLayerPose && this._pending3DLayerPose.frame === curFrame);
    const hasPendingCam = Boolean(this._pending3DCamPose && this._pending3DCamPose.frame === curFrame);
    const hasCamKf = KeyframeEngine.hasAnyCameraKeyframeAtFrame(this.project?.camera, curFrame);
    const camKfBtn = document.getElementById('btn3DCamKf');
    if (camKfBtn) {
      camKfBtn.classList.toggle('active', hasCamKf && !hasPendingCam);
      camKfBtn.classList.toggle('is-pending-3d', hasPendingCam);
    }

    const cam = isSceneView ? (this.viewport3D.sceneCam || this.getEffectiveCamera(this.currentFrame)) : this.getEffectiveCamera(this.currentFrame);
    const axisTag = axisLock === 'free' ? '' : `${axisLock.toUpperCase()} · `;
    if (isSceneView) {
      this.set3DHudReadout(
        `SCENE · ${axisTag}Pos (${Math.round(cam.x || 0)}, ${Math.round(cam.y || 0)}, ${Math.round(cam.z || 0)}) · Y:${Math.round(cam.rotY)}° X:${Math.round(cam.rotX)}°`
      );
    } else if (hasPendingLayer || hasPendingCam) {
      this.set3DHudReadout(`${axisTag}Pending 3D · Klik ◆ Keyframe (F${curFrame})`);
    } else {
      const recTag = this.viewport3D?.autoRecord ? 'REC · ' : '';
      this.set3DHudReadout(
        `${recTag}${axisTag}Cam (${Math.round(cam.x || 0)}, ${Math.round(cam.y || 0)}, ${Math.round(cam.z || 0)}) · Y:${Math.round(cam.rotY)}° X:${Math.round(cam.rotX)}° (${this._formatZoomLabel(cam.zoom || 1)})`
      );
    }
  }

  set3DHudReadout(text) {
    const el = document.getElementById('lbl3DHudReadout');
    if (el && text) el.textContent = text;
  }

  _schedule3DSceneCamSmooth(patch) {
    const sc = this.viewport3D?.sceneCam;
    if (!sc || !patch) return;
    if (!this._sceneCamGestureTarget) {
      this._sceneCamGestureTarget = {
        x: Number(sc.x) || 0,
        y: Number(sc.y) || 0,
        z: Number(sc.z) || 0,
        rotX: Number(sc.rotX) || 0,
        rotY: Number(sc.rotY) || 0,
        rotZ: Number(sc.rotZ) || 0,
        zoom: this._safePositiveZoom(sc.zoom || 1)
      };
    }
    const tgt = this._sceneCamGestureTarget;
    if (Number.isFinite(patch.x)) tgt.x = patch.x;
    if (Number.isFinite(patch.y)) tgt.y = patch.y;
    if (Number.isFinite(patch.z)) tgt.z = patch.z;
    if (Number.isFinite(patch.rotX)) tgt.rotX = patch.rotX;
    if (Number.isFinite(patch.rotY)) tgt.rotY = patch.rotY;
    if (Number.isFinite(patch.rotZ)) tgt.rotZ = patch.rotZ;
    if (Number.isFinite(patch.zoom)) tgt.zoom = this._safePositiveZoom(patch.zoom);

    if (this._sceneCamGestureRaf) return;
    this._sceneCamGestureLastTs = performance.now();
    const step = (now) => {
      this._sceneCamGestureRaf = 0;
      const goal = this._sceneCamGestureTarget;
      const cur = this.viewport3D?.sceneCam;
      if (!goal || !cur || !this.viewport3D?.enabled || this.viewport3D?.viewMode !== 'scene') {
        this._sceneCamGestureTarget = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - (this._sceneCamGestureLastTs || now)) / 1000));
      this._sceneCamGestureLastTs = now;
      // Exponential smoothing: responsive under finger, zero micro-jitter, gentle glide-out
      const k = 1 - Math.exp(-dt * 28);

      const curLogZ = Math.log(this._safePositiveZoom(cur.zoom || 1));
      const goalLogZ = Math.log(this._safePositiveZoom(goal.zoom || 1));
      const nextLogZ = curLogZ + (goalLogZ - curLogZ) * k;

      cur.x = (Number(cur.x) || 0) + (goal.x - (Number(cur.x) || 0)) * k;
      cur.y = (Number(cur.y) || 0) + (goal.y - (Number(cur.y) || 0)) * k;
      cur.z = (Number(cur.z) || 0) + (goal.z - (Number(cur.z) || 0)) * k;
      cur.rotX = (Number(cur.rotX) || 0) + (goal.rotX - (Number(cur.rotX) || 0)) * k;
      cur.rotY = (Number(cur.rotY) || 0) + (goal.rotY - (Number(cur.rotY) || 0)) * k;
      cur.rotZ = (Number(cur.rotZ) || 0) + (goal.rotZ - (Number(cur.rotZ) || 0)) * k;
      cur.zoom = Math.exp(nextLogZ);

      const settled =
        Math.abs(goal.x - cur.x) < 0.15 &&
        Math.abs(goal.y - cur.y) < 0.15 &&
        Math.abs(goal.z - cur.z) < 0.15 &&
        Math.abs(goal.rotX - cur.rotX) < 0.04 &&
        Math.abs(goal.rotY - cur.rotY) < 0.04 &&
        Math.abs(goal.rotZ - cur.rotZ) < 0.04 &&
        Math.abs(goalLogZ - nextLogZ) < 0.0015;

      if (settled) {
        cur.x = goal.x;
        cur.y = goal.y;
        cur.z = goal.z;
        cur.rotX = goal.rotX;
        cur.rotY = goal.rotY;
        cur.rotZ = goal.rotZ;
        cur.zoom = goal.zoom;
        this._sceneCamGestureTarget = null;
      }

      const axisLock = this.viewport3D?.axisLock || 'free';
      const axisTag = axisLock === 'free' ? '' : `${axisLock.toUpperCase()} · `;
      this.set3DHudReadout(
        `SCENE · ${axisTag}Pos (${Math.round(cur.x || 0)}, ${Math.round(cur.y || 0)}, ${Math.round(cur.z || 0)}) · Y:${Math.round(cur.rotY)}° X:${Math.round(cur.rotX)}°`
      );
      this.renderPreview();

      if (!settled) {
        this._sceneCamGestureRaf = requestAnimationFrame(step);
      }
    };
    this._sceneCamGestureRaf = requestAnimationFrame(step);
  }

  keyframeCameraAtPlayhead() {
    if (this._pending3DCamPose) {
      this.commitPending3DCameraKeyframe();
      return;
    }
    const cam = this.project.camera;
    const f = Math.round(this.currentFrame);
    const hasKf = KeyframeEngine.hasAnyCameraKeyframeAtFrame(cam, f);
    if (hasKf) {
      this.mutateProject(() => {
        for (const p of ['x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'zoom']) {
          KeyframeEngine.removeKeyframe(cam, p, f);
        }
        this._syncCameraTimelineItemIfNeeded(false);
      });
      this.showToast(`Keyframe Kamera 3D dihapus @ F${f}`);
      return;
    }
    this.mutateProject(() => {
      cam.enabled = true;
      const cur = KeyframeEngine.getCameraAtFrame(cam, f);
      KeyframeEngine.setKeyframe(cam, 'x', f, cur.x, 'smooth');
      KeyframeEngine.setKeyframe(cam, 'y', f, cur.y, 'smooth');
      KeyframeEngine.setKeyframe(cam, 'z', f, cur.z, 'smooth');
      KeyframeEngine.setKeyframe(cam, 'rotX', f, cur.rotX, 'smooth');
      KeyframeEngine.setKeyframe(cam, 'rotY', f, cur.rotY, 'smooth');
      KeyframeEngine.setKeyframe(cam, 'rotZ', f, cur.rotZ || 0, 'smooth');
      KeyframeEngine.setKeyframe(cam, 'zoom', f, cur.zoom, 'smooth');
      this._syncCameraTimelineItemIfNeeded(Boolean(this.viewport3D?.autoRecord));
    });
    this.showToast(`3D Camera keyframed @ F${f}`);
  }

  resetCameraRig() {
    if (this._camSmoothRaf) {
      cancelAnimationFrame(this._camSmoothRaf);
      this._camSmoothRaf = 0;
      this._camSmoothGoal = null;
    }
    if (this._sceneCamGestureRaf) {
      cancelAnimationFrame(this._sceneCamGestureRaf);
      this._sceneCamGestureRaf = 0;
      this._sceneCamGestureTarget = null;
    }
    this.renderer?.hide3DOriginAndCamBadges?.();
    if (this.viewport3D?.viewMode === 'scene') {
      this.viewport3D.sceneCam = this._getDefaultSceneCam();
      this.syncViewport3DUI();
      this.panels?.renderCameraPanel();
      this.renderPreview();
      this.showToast('3D Scene View reset (di belakang Render Cam)');
      return;
    }
    this.clearPending3DPose(false);
    const cam = this.project.camera;
    this.mutateProject(() => {
      Object.assign(cam, {
        enabled: this.viewport3D.enabled,
        x: 0,
        y: 0,
        z: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        zoom: 1,
        keyframes: { x: [], y: [], z: [], rotX: [], rotY: [], rotZ: [], zoom: [] }
      });
      this._syncCameraTimelineItemIfNeeded(false);
    }, { clearCameraPending: true });
    this.showToast('3D Camera reset');
  }

  _get3DCameraBaseDistance() {
    const h = Math.max(1, this.project?.height || 1080);
    return (h / 2) / Math.tan((45 * Math.PI) / 360);
  }

  _safePositiveZoom(z) {
    const n = Number(z);
    if (!Number.isFinite(n) || n <= 0) return 1;
    return Math.max(MIN_UNBOUNDED_ZOOM, n);
  }

  _roundUnboundedZoom(z) {
    return Number(this._safePositiveZoom(z).toPrecision(6));
  }

  _formatZoomLabel(z) {
    const val = this._safePositiveZoom(z);
    if (val >= 100) return `${val.toFixed(1)}x`;
    if (val >= 0.1) return `${val.toFixed(2)}x`;
    if (val >= 0.001) return `${val.toFixed(4)}x`;
    return `${val.toExponential(1)}x`;
  }

  _buildCamRotMat(rx = 0, ry = 0, rz = 0) {
    let m = Mat4.identity();
    m = Mat4.rotateZ(m, (-rz * Math.PI) / 180);
    m = Mat4.rotateX(m, (rx * Math.PI) / 180);
    m = Mat4.rotateY(m, (ry * Math.PI) / 180);
    return m;
  }

  _decomposeCamRotMat(m, refPose = {}) {
    const RAD2DEG = 180 / Math.PI;
    const sinA = Math.max(-1, Math.min(1, m[6]));
    const wrapNear = (deg, ref) => {
      const r = Number.isFinite(ref) ? ref : 0;
      return deg + Math.round((r - deg) / 360) * 360;
    };
    const refRX = Number(refPose?.rotX) || 0;
    const refRY = Number(refPose?.rotY) || 0;
    const refRZ = Number(refPose?.rotZ) || 0;

    if (Math.sqrt(Math.max(0, 1 - sinA * sinA)) > 1e-3) {
      const a1 = Math.asin(sinA);
      const a2 = a1 >= 0 ? Math.PI - a1 : -Math.PI - a1;
      let best = null;
      let bestCost = Infinity;
      for (const a of [a1, a2]) {
        const cosA = Math.cos(a);
        const b = Math.atan2(-m[2] / cosA, m[10] / cosA);
        const g = Math.atan2(-m[4] / cosA, m[5] / cosA);
        const rx = wrapNear(a * RAD2DEG, refRX);
        const ry = wrapNear(b * RAD2DEG, refRY);
        const rz = wrapNear(-g * RAD2DEG, refRZ);
        const cost = (rx - refRX) ** 2 + (ry - refRY) ** 2 + (rz - refRZ) ** 2;
        if (cost < bestCost) {
          bestCost = cost;
          best = {
            rotX: Number(rx.toFixed(2)),
            rotY: Number(ry.toFixed(2)),
            rotZ: Number(rz.toFixed(2))
          };
        }
      }
      if (best) return best;
    }

    const a = sinA >= 0 ? Math.PI / 2 : -Math.PI / 2;
    const b = (refRY * Math.PI) / 180;
    const sumOrDiff = Math.atan2(m[1], m[0]);
    const g = sinA >= 0 ? (sumOrDiff - b) : (sumOrDiff + b);
    return {
      rotX: Number(wrapNear(a * RAD2DEG, refRX).toFixed(2)),
      rotY: Number(wrapNear(b * RAD2DEG, refRY).toFixed(2)),
      rotZ: Number(wrapNear(-g * RAD2DEG, refRZ).toFixed(2))
    };
  }

  _evalGimbalRingScreenTangent(camPose, axis, px, py, cx, cy, r) {
    const rx0 = camPose?.rotX || 0;
    const ry0 = camPose?.rotY || 0;
    const rz0 = camPose?.rotZ || 0;
    const m0 = this._buildCamRotMat(rx0, ry0, rz0);
    const epsDeg = 0.5;
    const epsRad = (epsDeg * Math.PI) / 180;
    let rDelta = Mat4.identity();
    if (axis === 'x') rDelta = Mat4.rotateX(rDelta, epsRad);
    else if (axis === 'y') rDelta = Mat4.rotateY(rDelta, epsRad);
    else rDelta = Mat4.rotateZ(rDelta, -epsRad);
    const m1 = Mat4.multiply(m0, rDelta);

    const xf = (m, v) => [
      m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
      m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
      m[2] * v[0] + m[6] * v[1] + m[10] * v[2]
    ];
    const nVec = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1];
    const n = xf(m0, nVec);
    let bestLocal = [0, 0, 1];
    let bestScore = Infinity;
    const segs = 40;
    for (let i = 0; i < segs; i++) {
      const t = (i / segs) * Math.PI * 2;
      const lv = axis === 'x'
        ? [0, Math.cos(t), Math.sin(t)]
        : axis === 'y'
          ? [Math.cos(t), 0, Math.sin(t)]
          : [Math.cos(t), Math.sin(t), 0];
      const [rx, ry, rz] = xf(m0, lv);
      const sx = cx + rx * r;
      const sy = cy - ry * r;
      const score = Math.hypot(px - sx, py - sy) + (rz < -0.05 ? 12 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestLocal = lv;
      }
    }
    const p0 = xf(m0, bestLocal);
    const p1 = xf(m1, bestLocal);
    return {
      nz: n[2],
      tx: ((p1[0] - p0[0]) * r) / epsDeg,
      ty: (-(p1[1] - p0[1]) * r) / epsDeg
    };
  }

  _scheduleSmoothCameraMotion({ isSceneView, targetZoom = null, targetX = null, targetY = null, targetZ = null } = {}) {
    const cur = isSceneView
      ? (this.viewport3D.sceneCam || this._getDefaultSceneCam())
      : this.getEffectiveCamera(this.currentFrame);
    if (!this._camSmoothGoal || this._camSmoothGoal.isSceneView !== isSceneView) {
      this._camSmoothGoal = {
        isSceneView,
        zoom: this._safePositiveZoom(cur.zoom || 1),
        x: Number(cur.x) || 0,
        y: Number(cur.y) || 0,
        z: Number(cur.z) || 0,
        touchZoom: false,
        touchX: false,
        touchY: false,
        touchZ: false
      };
    }
    if (targetZoom !== null && Number.isFinite(targetZoom)) {
      this._camSmoothGoal.zoom = this._safePositiveZoom(targetZoom);
      this._camSmoothGoal.touchZoom = true;
    }
    if (targetX !== null && Number.isFinite(targetX)) {
      this._camSmoothGoal.x = targetX;
      this._camSmoothGoal.touchX = true;
    }
    if (targetY !== null && Number.isFinite(targetY)) {
      this._camSmoothGoal.y = targetY;
      this._camSmoothGoal.touchY = true;
    }
    if (targetZ !== null && Number.isFinite(targetZ)) {
      this._camSmoothGoal.z = targetZ;
      this._camSmoothGoal.touchZ = true;
    }

    const g = this._camSmoothGoal;
    const proxy = {
      logZoom: Math.log(this._safePositiveZoom(cur.zoom || 1)),
      x: Number(cur.x) || 0,
      y: Number(cur.y) || 0,
      z: Number(cur.z) || 0
    };
    const toProps = {};
    if (g.touchZoom) toProps.logZoom = Math.log(this._safePositiveZoom(g.zoom));
    if (g.touchX) toProps.x = g.x;
    if (g.touchY) toProps.y = g.y;
    if (g.touchZ) toProps.z = g.z;

    if (this._camGsapTween) {
      try { this._camGsapTween.kill(); } catch {}
      this._camGsapTween = null;
    }

    const applyStep = (isDone = false) => {
      const goal = this._camSmoothGoal;
      if (!goal || !this.viewport3D?.enabled || (this.viewport3D.viewMode === 'scene') !== goal.isSceneView) {
        this._cancelSmoothCamTween();
        return;
      }
      const updates = {};
      if (goal.touchZoom) updates.zoom = this._roundUnboundedZoom(Math.exp(proxy.logZoom));
      if (goal.touchX) updates.x = Number(proxy.x.toFixed(1));
      if (goal.touchY) updates.y = Number(proxy.y.toFixed(1));
      if (goal.touchZ) updates.z = Number(proxy.z.toFixed(1));

      if (goal.isSceneView) {
        const live = this.viewport3D.sceneCam || (this.viewport3D.sceneCam = this._getDefaultSceneCam());
        Object.assign(live, updates);
        this.syncViewport3DUI();
        this.renderPreview();
      } else {
        const autoRec = Boolean(this.viewport3D?.autoRecord);
        const recFlag = autoRec && isDone ? true : (autoRec ? null : false);
        this.setCameraProps(updates, false, recFlag);
        if (autoRec && isDone) this.scheduleAutosave();
      }
    };

    this._camGsapTween = GsapMotionEngine.tweenProps(proxy, toProps, {
      duration: 0.22,
      ease: 'power2.out',
      onUpdate: () => applyStep(false),
      onComplete: () => {
        applyStep(true);
        this._camGsapTween = null;
        this._camSmoothGoal = null;
      }
    });
  }

  zoomViewport3DSmooth(factor = 1.25) {
    if (!this.viewport3D?.enabled) return;
    const isSceneView = this.viewport3D.viewMode === 'scene';
    const baseZoom = (this._camSmoothGoal && this._camSmoothGoal.isSceneView === isSceneView && this._camSmoothGoal.touchZoom)
      ? this._camSmoothGoal.zoom
      : (isSceneView
        ? (this.viewport3D.sceneCam?.zoom || 0.74)
        : (this.getEffectiveCamera(this.currentFrame)?.zoom || 1));
    const nextZoom = this._safePositiveZoom(baseZoom * factor);
    this._scheduleSmoothCameraMotion({ isSceneView, targetZoom: nextZoom });
  }

  splitSelectedAtPlayhead() {
    const f = Math.round(this.currentFrame);
    let layer = this.getSelectedLayer();
    if (!layer) {
      const mainSeq = TimelineEngine.getMainTrackClips(this.project);
      layer = mainSeq.find((c) => f > c.startFrame + 2 && f < c.endFrame - 2) || null;
    }
    if (!layer) return this.showToast('Select a clip or place playhead inside Main Track clip');
    if (f <= layer.startFrame + 2 || f >= layer.endFrame - 2) {
      return this.showToast('Place playhead inside the clip to split');
    }
    let created = null;
    this.mutateProject(() => {
      created = TimelineEngine.splitClipAtFrame(this.project, layer.id, f);
    });
    if (created) {
      this.selectedLayerId = created.id;
      this.updateAllUI();
      this.showToast('Clip split at playhead');
    }
  }

  deleteSplitSideAtPlayhead(side) {
    const f = Math.round(this.currentFrame);
    const layer = this.getSelectedLayer();
    const prevRedo = Array.isArray(this.history?.redoStack) ? [...this.history.redoStack] : [];
    this.pushUndo();
    const res = TimelineEngine.trimDeleteSideAtPlayhead(this.project, layer?.id || null, side, f);
    if (!res) {
      if (Array.isArray(this.history?.undoStack)) {
        this.history.undoStack.pop();
        this.history.redoStack = prevRedo;
        this.updateUndoRedoButtons();
      }
      return this.showToast(
        side === 'left'
          ? 'Nothing left of playhead to trim/delete'
          : 'Nothing right of playhead to trim/delete'
      );
    }
    this.selectedLayerId = res.selectedId;
    const nextFrame = Math.max(0, Math.min(this.getPlayheadMaxFrame(), res.playheadFrame));
    this.currentFrame = nextFrame;
    this.onTimelineMutated();
    this.seekToFrame(nextFrame);
    this.showToast(
      res.action === 'trimmed_left' || res.action === 'deleted_left'
        ? 'Deleted left of split'
        : 'Deleted right of split'
    );
  }

  duplicateSelectedLayer() {
    const multiIds = [...(this.selectedLayerIds || [])].filter((id) => this.project.layers.some((l) => l.id === id));
    if (multiIds.length > 1) {
      const clones = TimelineEngine.cloneLayersForClipboard(this.project, multiIds);
      const maxEnd = Math.max(...clones.map((l) => Number(l.endFrame) || 0));
      let pasted = [];
      this.mutateProject(() => {
        pasted = TimelineEngine.pasteLayersAtFrame(this.project, clones, maxEnd);
        if (pasted.length > 0) {
          this.selectedLayerIds = new Set(pasted.map((l) => l.id));
          this.selectedLayerId = pasted[0].id;
        }
      });
      if (pasted.length > 0) this.showToast(`Duplicated ${pasted.length} clips`);
      return;
    }
    const layer = this.getSelectedLayer();
    if (!layer) return;
    this.mutateProject(() => {
      const copy = TimelineEngine.duplicateLayer(this.project, layer.id);
      if (copy) {
        if (copy.trackRole === 'main' && this.project.settings?.rippleMode !== false) {
          TimelineEngine.reflowMainTrack(this.project, 0);
        }
        this.selectedLayerId = copy.id;
        this.selectedLayerIds = new Set([copy.id]);
      }
    });
  }

  copySelectedLayers() {
    const ids = [...(this.selectedLayerIds || [])].filter((id) => this.project.layers.some((l) => l.id === id));
    if (ids.length === 0 && this.selectedLayerId) ids.push(this.selectedLayerId);
    if (ids.length === 0) return this.showToast('Select clip(s) to copy');
    this.copiedLayers = TimelineEngine.cloneLayersForClipboard(this.project, ids);
    this.showToast(`Copied ${this.copiedLayers.length} clip(s)`);
  }

  pasteCopiedLayers() {
    if (!Array.isArray(this.copiedLayers) || this.copiedLayers.length === 0) {
      return this.showToast('Clipboard empty — copy a clip first (Ctrl+C)');
    }
    let pasted = [];
    this.mutateProject(() => {
      pasted = TimelineEngine.pasteLayersAtFrame(this.project, this.copiedLayers, this.currentFrame);
      if (pasted.length > 0) {
        this.selectedLayerIds = new Set(pasted.map((l) => l.id));
        this.selectedLayerId = pasted[0].id;
      }
    });
    if (pasted.length > 0) {
      this.showToast(`Pasted ${pasted.length} clip(s) @ F${this.currentFrame}`);
    }
  }

  groupSelectedLayersAction() {
    const layers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const checked = [...(this.timelineView?.checkedLayerIds || [])];
    const selected = this.getValidSelectedLayerIds();
    const ids = checked.length >= 2 ? checked : selected;
    const matched = ids
      .map((id) => layers.find((l) => l.id === id))
      .filter(Boolean);

    const allSameGroup = Boolean(
      matched.length >= 2 &&
      matched[0].groupId &&
      matched.every((l) => l.groupId === matched[0].groupId)
    );
    const singleGrouped = Boolean(matched.length === 1 && matched[0].groupId);

    if (allSameGroup || singleGrouped) {
      const targetGroupId = matched[0].groupId;
      const memberIds = layers.filter((l) => l.groupId === targetGroupId).map((l) => l.id);
      let ungroupedCount = 0;
      this.mutateProject(() => {
        ungroupedCount = TimelineEngine.ungroupTimelineLayers(this.project, memberIds);
        this.timelineView?.checkedLayerIds?.clear();
      });
      if (ungroupedCount > 0) {
        this.showToast(`Grup dilepas (${ungroupedCount} item)`);
      }
      return;
    }

    if (matched.length < 2) {
      return this.showToast('Aktifkan "Pilih Beberapa" lalu pilih minimal 2 item untuk digrup');
    }

    let result = null;
    this.mutateProject(() => {
      result = TimelineEngine.groupTimelineLayers(this.project, matched.map((l) => l.id));
      if (result) {
        this.multiSelectMode = false;
        if (this.timelineView) this.timelineView.multiSelectMode = false;
        this.selectedLayerIds = new Set(result.layerIds);
        this.selectedLayerId = result.layerIds[0] || this.selectedLayerId;
      }
      this.timelineView?.checkedLayerIds?.clear();
    });
    if (result) {
      this.showToast(`${result.count} item digrup — geser salah satu untuk menggeser semua`);
    }
  }

  deleteSelectedLayer() {
    const multiIds = this.getValidSelectedLayerIds();
    if (multiIds.length === 0) return;
    const targets = multiIds
      .map((id) => this.project.layers.find((l) => l.id === id))
      .filter(Boolean);
    if (targets.length === 0) return;
    const hadMain = targets.some((l) => l.trackRole === 'main');
    this.mutateProject(() => {
      for (const t of targets) {
        TimelineEngine.deleteLayer(this.project, t.id);
        this.timelineView?.checkedLayerIds?.delete(t.id);
      }
      if (hadMain && this.project.settings?.rippleMode !== false) {
        TimelineEngine.reflowMainTrack(this.project, 0);
      }
      if (hadMain) {
        const remainingMain = TimelineEngine.getMainTrackClips(this.project);
        this.selectedLayerId = remainingMain[0]?.id || this.project.layers[0]?.id || null;
      } else {
        this.selectedLayerId = this.project.layers[0]?.id || null;
      }
      this.selectedLayerIds = this.selectedLayerId && !this.multiSelectMode
        ? new Set([this.selectedLayerId])
        : new Set();
    });
    if (targets.length > 1) {
      this.showToast(`${targets.length} klip dihapus`);
    } else if (hadMain && this.project.settings?.rippleMode !== false) {
      this.showToast('Clip deleted & Main Track gap closed');
    }
  }

  closeFloatingPopovers() {
    document.querySelectorAll('.mf-clip-context-menu, .mf-marker-popover').forEach((el) => el.remove());
    this.timelineView?.closeTrackWheelMenu?.();
    if (this._popoverDismissFn) {
      window.removeEventListener('pointerdown', this._popoverDismissFn, true);
      this._popoverDismissFn = null;
    }
  }

  openClipContextMenu(layerId, clientX, clientY) {
    this.closeFloatingPopovers();
    const layer = this.project.layers.find((l) => l.id === layerId);
    if (!layer) return;
    const preserveMulti = this.selectedLayerIds?.has(layerId) && this.selectedLayerIds.size > 1;
    this.selectLayer(layerId, { force: true, preserveMulti });

    const menu = document.createElement('div');
    menu.className = 'mf-clip-context-menu';

    const isEnv = layer.type === 'environment';
    const items = isEnv
      ? [
          { icon: 'bi-sliders2 text-info', label: 'Atur Environment', fn: () => this.openSheet('sheetEnvironment', null, null, 'Atur Environment') },
          { icon: 'bi-scissors text-info', label: 'Split', fn: () => this.splitSelectedAtPlayhead() },
          { icon: 'bi-copy', label: 'Duplicate', fn: () => this.duplicateSelectedLayer() },
          { icon: 'bi-clipboard', label: 'Copy Clip', fn: () => this.copySelectedLayers() },
          ...(this.selectedLayerIds.size >= 2
            ? [{ icon: 'bi-collection text-warning', label: 'Group', fn: () => this.groupSelectedLayersAction() }]
            : []),
          { icon: 'bi-trash', label: 'Delete', danger: true, fn: () => this.deleteSelectedLayer() }
        ]
      : [
          { icon: 'bi-scissors text-info', label: 'Split', fn: () => this.splitSelectedAtPlayhead() },
          { icon: 'bi-copy', label: 'Duplicate', fn: () => this.duplicateSelectedLayer() },
          { icon: 'bi-clipboard', label: 'Copy Clip', fn: () => this.copySelectedLayers() },
          { icon: 'bi-eyedropper text-info', label: 'Copy FX', fn: () => this.copySelectedStyle() },
          ...(this.copiedClipStyle ? [{ icon: 'bi-clipboard-check text-warning', label: 'Paste FX', fn: () => this.pasteStyleToSelected() }] : []),
          { icon: 'bi-stars text-info', label: 'Effects', fn: () => this.openSheet('sheetEffects', null, null, 'Effects') },
          ...(this.canUseTransitions() && (layer.type === 'video' || layer.type === 'image')
            ? [{ icon: 'bi-intersect text-info', label: 'Transition', fn: () => this.openTransitionsSheet({ layerId: layer.id, title: 'Transition' }) }]
            : []),
          ...(layer.type === 'video'
            ? [{ icon: 'bi-music-note text-warning', label: 'Pisah Audio', fn: () => this.detachAudioFromSelected() }]
            : []),
          ...(layer.type === 'video' || layer.type === 'audio'
            ? [{ icon: 'bi-speedometer2 text-info', label: 'Speed Curve', fn: () => this.openSheet('sheetClipTools', null, null, 'Speed Curve') }]
            : []),
          ...(layer.type === 'video' || layer.type === 'image'
            ? [{ icon: 'bi-aspect-ratio text-info', label: 'Auto Reframe', fn: () => this.autoReframeLayer(layer.id, 'smart') }]
            : []),
          ...(this.selectedLayerIds.size >= 2
            ? [{ icon: 'bi-collection text-warning', label: 'Group', fn: () => this.groupSelectedLayersAction() }]
            : layer.groupId
              ? [{ icon: 'bi-diagram-2 text-warning', label: 'Ungroup', fn: () => this.groupSelectedLayersAction() }]
              : layer.type === 'group'
                ? [{ icon: 'bi-diagram-2 text-warning', label: 'Ungroup', fn: () => { this.mutateProject(() => TimelineEngine.ungroupChildren(this.project, layer.id)); } }]
                : []),
          { icon: 'bi-trash', label: 'Delete', danger: true, fn: () => this.deleteSelectedLayer() }
        ];

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mf-ctx-btn${item.danger ? ' danger' : ''}`;
      btn.innerHTML = `<i class="bi ${item.icon} fs-6"></i><span>${item.label}</span>`;
      btn.onclick = (ev) => {
        ev.stopPropagation();
        this.closeFloatingPopovers();
        item.fn();
      };
      menu.appendChild(btn);
    }

    document.body.appendChild(menu);
    const mw = menu.offsetWidth || 240;
    const mh = menu.offsetHeight || 200;
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, clientX - mw * 0.5));
    const top = Math.max(8, Math.min(window.innerHeight - mh - 8, clientY - mh - 14));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;

    this._popoverDismissFn = (ev) => {
      if (!menu.contains(ev.target)) {
        this.closeFloatingPopovers();
      }
    };
    setTimeout(() => {
      if (this._popoverDismissFn) window.addEventListener('pointerdown', this._popoverDismissFn, true);
    }, 60);
  }

  openMarkerColorPopover(markerObj, clientX, clientY) {
    this.closeFloatingPopovers();
    if (!markerObj) return;
    const pop = document.createElement('div');
    pop.className = 'mf-marker-popover';
    const colors = ['#34d399', '#a3ff12', '#fbbf24', '#f472b6', '#a78bfa', '#f87171'];
    pop.innerHTML = `
      <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
        <span class="small fw-semibold text-light">${this.panels.esc(markerObj.label || 'Marker')} · F${markerObj.frame}</span>
        <button type="button" class="btn btn-xs btn-outline-light py-0 px-2" data-mkr-jump>Jump</button>
      </div>
      <div class="d-flex align-items-center gap-2 mb-2">
        ${colors.map((c) => `
          <button type="button" class="mf-marker-color-dot ${(markerObj.color || '#34d399').toLowerCase() === c ? 'active' : ''}" style="background:${c};" data-mkr-col="${c}" aria-label="Color ${c}"></button>
        `).join('')}
      </div>
      <button type="button" class="btn btn-xs btn-outline-danger w-100 py-1" data-mkr-del><i class="bi bi-trash me-1"></i>Delete Marker</button>
    `;
    document.body.appendChild(pop);
    const pw = pop.offsetWidth || 210;
    const ph = pop.offsetHeight || 115;
    pop.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - pw - 8, clientX - pw * 0.5)))}px`;
    pop.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - ph - 8, clientY + 12)))}px`;

    pop.querySelector('[data-mkr-jump]').onclick = () => {
      this.closeFloatingPopovers();
      this.seekToFrame(markerObj.frame);
    };
    pop.querySelectorAll('[data-mkr-col]').forEach((dot) => {
      dot.onclick = () => {
        this.mutateProject(() => TimelineEngine.setMarkerColor(this.project, markerObj.id, dot.dataset.mkrCol));
        this.closeFloatingPopovers();
      };
    });
    pop.querySelector('[data-mkr-del]').onclick = () => {
      this.mutateProject(() => TimelineEngine.removeMarkerById(this.project, markerObj.id));
      this.closeFloatingPopovers();
      this.showToast('Marker removed');
    };

    this._popoverDismissFn = (ev) => {
      if (!pop.contains(ev.target)) {
        this.closeFloatingPopovers();
      }
    };
    setTimeout(() => {
      if (this._popoverDismissFn) window.addEventListener('pointerdown', this._popoverDismissFn, true);
    }, 60);
  }

  toggleRippleMode() {
    const next = !(this.project.settings?.rippleMode !== false);
    this.mutateProject(() => {
      if (!this.project.settings) this.project.settings = {};
      this.project.settings.rippleMode = next;
      if (next) {
        TimelineEngine.reflowMainTrack(this.project, 0);
      }
    });
    this.showToast(next ? 'Magnetic Main Track ON (gaps auto-close)' : 'Magnetic Main Track OFF (free gaps)');
  }

  toggleMainTrackProp(prop) {
    const mainClips = TimelineEngine.getMainTrackClips(this.project);
    if (mainClips.length === 0) return;
    this.mutateProject(() => {
      if (prop === 'visible') {
        const anyVisible = mainClips.some((c) => c.visible);
        mainClips.forEach((c) => { c.visible = !anyVisible; });
      } else if (prop === 'locked') {
        const allLocked = mainClips.every((c) => c.locked);
        mainClips.forEach((c) => { c.locked = !allLocked; });
      } else if (prop === 'muted') {
        const audioClips = mainClips.filter((c) => c.audioProps);
        if (audioClips.length > 0) {
          const allMuted = audioClips.every((c) => c.audioProps.muted);
          audioClips.forEach((c) => { c.audioProps.muted = !allMuted; });
        } else {
          mainClips.forEach((c) => {
            c.audioProps = {
              volume: 1.0,
              fadeInFrames: 0,
              fadeOutFrames: 0,
              muted: true,
              voiceEffect: 'none',
              reduceNoise: false,
              normalize: false
            };
          });
        }
      } else if (prop === 'compact') {
        if (!this.project.settings) this.project.settings = {};
        this.project.settings.mainTrackCompact = !this.project.settings.mainTrackCompact;
      }
    });
  }

  closeMainTrackGaps() {
    this.mutateProject(() => {
      TimelineEngine.reflowMainTrack(this.project, 0);
    });
    this.showToast('Closed Main Track gaps');
  }

  switchSelectedTrackRole(targetRole) {
    const layer = this.getSelectedLayer();
    if (!layer || (layer.type !== 'video' && layer.type !== 'image')) return;
    let changed = false;
    this.mutateProject(() => {
      changed = TimelineEngine.switchLayerTrackRole(this.project, layer.id, targetRole, this.currentFrame);
    });
    if (changed) {
      this.showToast(targetRole === 'main' ? 'Moved clip to Main Track' : 'Moved clip to Overlay track');
    }
  }

  moveSelectedMainClip(delta) {
    const layer = this.getSelectedLayer();
    if (!layer || layer.trackRole !== 'main') return;
    let moved = false;
    this.mutateProject(() => {
      moved = TimelineEngine.moveMainTrackClipStep(this.project, layer.id, delta);
    });
    if (moved) {
      this.showToast(delta < 0 ? 'Moved clip left on Main Track' : 'Moved clip right on Main Track');
    }
  }

  async detachAudioFromSelected(targetLayerId = null) {
    const layer = targetLayerId
      ? this.project.layers.find((l) => l.id === targetLayerId)
      : this.getSelectedLayer();
    if (!layer || layer.type !== 'video') return;
    await this.taskQueue.enqueue('Memisahkan Audio Klip', async (report) => {
      report(30, 'Mengekstrak track audio...');
      let audioLayer = null;
      this.mutateProject(() => {
        audioLayer = TimelineEngine.detachAudioFromVideo(this.project, layer.id);
      });
      if (audioLayer) {
        const mediaItem = audioLayer.mediaId ? this.mediaMap.get(audioLayer.mediaId) : null;
        if (mediaItem && this.audioEngine && !this.audioEngine.buffers.has(mediaItem.id)) {
          report(70, 'Membuat waveform audio...');
          try { await this.audioEngine.loadBuffer(mediaItem); } catch {}
        }
        this.selectedLayerId = audioLayer.id;
        this.selectedLayerIds = new Set([audioLayer.id]);
        this.updateAllUI();
        report(100, 'Audio dipisahkan');
        this.showToast('Audio dipisahkan ke track bawah');
      }
    }, 'Menyiapkan pemisahan...');
  }

  rippleDeleteSelectedLayer() {
    const layer = this.getSelectedLayer();
    if (!layer) return;
    this.mutateProject(() => {
      TimelineEngine.rippleDeleteLayer(this.project, layer.id);
      this.selectedLayerId = null;
    });
    this.showToast('Ripple deleted clip & closed gap');
  }

  toggleMarkerAtPlayhead() {
    let added = false;
    this.mutateProject(() => {
      added = TimelineEngine.toggleTimelineMarker(this.project, this.currentFrame);
    });
    this.showToast(added ? `Added Marker @ F${this.currentFrame}` : 'Removed Marker');
  }

  toggleBeatAtPlayhead() {
    let added = false;
    this.mutateProject(() => {
      added = TimelineEngine.toggleBeatMarker(this.project, this.currentFrame);
    });
    this.showToast(added ? `Added Beat Marker @ F${this.currentFrame}` : 'Removed Beat Marker');
  }

  replaceSelectedClip() {
    const layer = this.getSelectedLayer();
    if (!layer) return this.showToast('Select a clip first');
    this.mediaPickerContext = 'replace';
    this.importIntent = 'replace_selected';
    this.panels.renderMediaLibrary(this.mediaItems);
    bootstrap.Offcanvas.getOrCreateInstance(document.getElementById('sheetMedia')).show();
  }

  async replaceSelectedWithMedia(mediaItem) {
    const layer = this.getSelectedLayer();
    if (!layer || !mediaItem) return;
    if (!this.isMediaItemReady(mediaItem)) {
      this.showToast('Media masih diproses, tunggu hingga 100% siap');
      return;
    }
    const existingOthers = this.project.layers.filter((l) => l.id !== layer.id);
    const visualLayers = this.project.layers.filter((l) => l.type === 'video' || l.type === 'image');
    const videoLayers = this.project.layers.filter((l) => l.type === 'video');
    let ratioMatchedLabel = '';
    let matchedFpsLabel = '';
    this.mutateProject(() => {
      if (
        visualLayers.length === 1 &&
        visualLayers[0].id === layer.id &&
        (mediaItem.type === 'video' || mediaItem.type === 'image') &&
        mediaItem.width > 0 &&
        mediaItem.height > 0 &&
        this.project.settings?.ratioLockedByUser !== true
      ) {
        if (TimelineEngine.applyAutoRatioFromMedia(this.project, mediaItem.width, mediaItem.height)) {
          ratioMatchedLabel = this.project.settings?.autoMatchedRatioLabel || `${this.project.width}x${this.project.height}`;
        }
      }
      layer.colorMatch = null;
      TimelineEngine.replaceLayerMedia(this.project, layer.id, mediaItem);
    });
    if (ratioMatchedLabel) {
      this.renderer?.markPreviewLayoutDirty?.();
      this._lastNativeViewportSig = '';
      this.syncNativePreviewViewport(true);
    }
    if (matchedFpsLabel) {
      this.renderer?.invalidateNativeStaticScene?.();
      this.renderer?.invalidateNativeBakedChunk?.();
      this.updateExportSpecPill();
    }
    this.mediaPickerContext = null;
    this.importIntent = 'library';
    this.hideOpenSheets();
    const matchNotes = [
      ratioMatchedLabel ? `Rasio ${ratioMatchedLabel}` : '',
      matchedFpsLabel || ''
    ].filter(Boolean).join(' · ');
    this.showToast(
      matchNotes
        ? `Replaced clip · ${matchNotes}`
        : `Replaced clip with "${mediaItem.name}"`
    );
    if (mediaItem.type === 'video' || mediaItem.type === 'image') {
      await this.autoMatchLayerColor(layer, existingOthers);
    }
  }

  async freezeSelectedFrame() {
    const layer = this.getSelectedLayer();
    if (!layer || (layer.type !== 'video' && layer.type !== 'image')) {
      return this.showToast('Select a video or image clip to freeze');
    }
    this.pause();
    await this.taskQueue.enqueue('Membekukan Frame (Freeze)', async (report) => {
      report(25, 'Mencari frame presisi...');
      await this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, true);
      report(55, 'Menangkap gambar PNG...');
      const captured = await this.renderer.captureSourceLayerPng(this.project, this.currentFrame, this.mediaMap, layer.id);
      if (!captured || !captured.dataUrl) {
        this.showToast('Could not capture frame for freeze');
        return;
      }
      report(80, 'Menyimpan ke media & timeline...');
      const frozenId = `freeze_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const frozenItem = {
        id: frozenId,
        name: `${layer.name}_Freeze`,
        type: 'image',
        mimeType: 'image/png',
        url: captured.dataUrl,
        thumbUrl: captured.dataUrl,
        width: captured.width || layer.width || this.project.width,
        height: captured.height || layer.height || this.project.height,
        durationMs: 3000,
        sizeBytes: Math.round(captured.dataUrl.length * 0.75),
        addedAt: Date.now()
      };
      await ProjectStorage.saveMediaItem(frozenItem);
      this.mediaItems.unshift(frozenItem);
      this.rebuildMediaMap();
      this._syncProjectMediaRefsFromItems();
      this.panels.renderMediaLibrary(this.mediaItems);

      let created = null;
      this.mutateProject(() => {
        created = TimelineEngine.insertFreezeFrame(
          this.project,
          layer.id,
          this.currentFrame,
          frozenItem,
          (this.project.fps || 30) * 3
        );
        if (created) this.selectedLayerId = created.id;
      });
      report(100, 'Freeze selesai');
      if (created) {
        this.showToast('Inserted 3s Freeze Frame');
      }
    }, 'Menangkap frame...');
  }

  triggerDeviceAnyMediaPick(intent = 'library') {
    this.importIntent = intent;
    pushMfRuntimeLog('import', 'info', `Memicu pemilih media (${intent})`, 'app.js');
    if (window.AndroidBridge?.pickAnyMedia) {
      window.AndroidBridge.pickAnyMedia();
    } else if (window.AndroidBridge?.pickVisualMedia) {
      window.AndroidBridge.pickVisualMedia('all');
    } else {
      document.getElementById('fallbackFileInput')?.click();
    }
  }

  triggerDeviceVisualPick(intent = 'library') {
    this.importIntent = intent;
    if (window.AndroidBridge?.pickVisualMedia) {
      window.AndroidBridge.pickVisualMedia('all');
    } else {
      document.getElementById('fallbackFileInput')?.click();
    }
  }

  triggerDeviceAudioPick(intent = 'audio_at_playhead') {
    this.importIntent = intent;
    if (window.AndroidBridge?.pickAudioMedia) {
      window.AndroidBridge.pickAudioMedia();
    } else {
      document.getElementById('fallbackFileInput')?.click();
    }
  }

  pickAndImportModel3D(intent = 'model3d_add') {
    this.importIntent = intent;
    pushMfRuntimeLog('import', 'info', `Memicu pemilih model 3D (${intent})`, 'app.js');
    if (window.AndroidBridge?.pickModel3D) {
      window.AndroidBridge.pickModel3D();
    } else {
      document.getElementById('inpModel3DFile')?.click();
    }
  }

  updateExportSpecPill() {
    const ep = this.project.exportPrefs || {};
    const res = ep.resPreset || '1080p';
    const fps = ep.fps || this.project.fps || 60;
    const specVal = document.getElementById('lblQuickExportSpecVal');
    if (specVal) specVal.textContent = `${res}·${fps}`;
  }

  refreshExportEstimate() {
    const resPreset = document.getElementById('selExportRes')?.value || '1080p';
    const fps = Number(document.getElementById('selExportFps')?.value) || 60;
    const quality = document.getElementById('selExportQuality')?.value || 'high';
    const includeAudio = Boolean(document.getElementById('chkExportAudio')?.checked);
    const trimEl = document.getElementById('chkExportTrimTail');
    const trimTrailingEmpty = trimEl ? Boolean(trimEl.checked) : true;

    this.project.exportPrefs = { resPreset, fps, quality, includeAudio, trimTrailingEmpty };
    this.updateExportSpecPill();
    this.scheduleAutosave();

    const dims = this.exportEngine.computeOutputDimensions(this.project, resPreset);
    const mbps = this.exportEngine.getBitrateMbps(quality, resPreset, fps);
    const effFrames = this.exportEngine.getEffectiveDurationFrames(this.project, trimTrailingEmpty);
    const estMb = this.exportEngine.estimateFileSizeMb(this.project, resPreset, quality, includeAudio, trimTrailingEmpty, fps);
    const durSec = (effFrames / Math.max(1, this.project.fps || 60)).toFixed(1);

    const resLabelMap = { '480p': '480p', '720p': '720p', '1080p': '1080p', '4k': '2K/4K' };
    const fpsHintMap = { 24: 'Cinema', 30: 'Standard', 60: 'Ultra Smooth', 90: '90Hz Smooth', 120: '120Hz Pro' };
    const qualLabelMap = { low: 'Low', medium: 'Recommended', high: 'High', ultra: 'Ultra (PNG)' };

    const resValEl = document.getElementById('lblExportResVal');
    const resDimsEl = document.getElementById('lblExportResDims');
    if (resValEl) resValEl.textContent = resLabelMap[resPreset] || resPreset;
    if (resDimsEl) resDimsEl.textContent = `${dims.width}×${dims.height}`;

    const fpsValEl = document.getElementById('lblExportFpsVal');
    const fpsHintEl = document.getElementById('lblExportFpsHint');
    if (fpsValEl) fpsValEl.textContent = `${fps}fps`;
    if (fpsHintEl) fpsHintEl.textContent = fpsHintMap[fps] || `${fps} FPS`;

    const qualValEl = document.getElementById('lblExportBitrateVal');
    const mbpsSubEl = document.getElementById('lblExportMbpsSub');
    if (qualValEl) qualValEl.textContent = qualLabelMap[quality] || quality;
    if (mbpsSubEl) mbpsSubEl.textContent = `${mbps} Mbps`;

    const estSizeText = (effFrames <= 0 || estMb <= 0)
      ? '~0 KB'
      : estMb < 0.1
        ? `~${Math.max(1, Math.round(estMb * 1024))} KB`
        : `~${estMb.toFixed(1)} MB`;

    const estEl = document.getElementById('lblExportEstimate');
    if (estEl) {
      estEl.textContent = effFrames <= 0
        ? `${dims.width}×${dims.height} · ${fps} FPS · 0.0s (Kosong)`
        : `${dims.width}×${dims.height} · ${fps} FPS · ${durSec}s`;
    }
    const sizeBadge = document.getElementById('lblExportSizeBadge');
    if (sizeBadge) sizeBadge.textContent = estSizeText;
    const ctaLabel = document.getElementById('btnStartExportLabel');
    if (ctaLabel) {
      ctaLabel.textContent = effFrames <= 0
        ? 'Export MP4 (~0 KB · Kosong)'
        : `Export MP4 (${estSizeText})`;
    }
  }

  _setSheetTitle(targetEl, titleText) {
    if (!targetEl || !titleText) return;
    const titleEl = targetEl.querySelector('.offcanvas-title');
    if (!titleEl) return;
    const iconEl = titleEl.querySelector(':scope > i');
    if (iconEl) {
      while (iconEl.nextSibling) iconEl.nextSibling.remove();
      titleEl.appendChild(document.createTextNode(String(titleText)));
    } else {
      titleEl.textContent = String(titleText);
    }
  }

  openSheet(sheetId, styleTab = null, subTab = null, customTitle = null) {
    let resolvedSheetId = sheetId;
    if (resolvedSheetId === 'sheetStyle') {
      if (styleTab === 'camera') resolvedSheetId = 'sheetCamera';
      else if (styleTab === 'mask') resolvedSheetId = 'sheetMask';
      else if (styleTab === 'tracker') resolvedSheetId = 'sheetTracker';
      else if (styleTab === 'fx') {
        if (subTab === 'filters') resolvedSheetId = 'sheetFilters';
        else if (subTab === 'effects') resolvedSheetId = 'sheetEffects';
        else resolvedSheetId = 'sheetAdjust';
      } else {
        const sel = this.getSelectedLayer();
        resolvedSheetId = sel?.type === 'text'
          ? 'sheetTextKeyframe'
          : sel?.type === 'shape'
            ? 'sheetShapeStyle'
            : sel?.type === 'light3d'
              ? 'sheetLight3D'
              : sel?.type === 'model3d'
                ? 'sheetModel3D'
                : 'sheetClipTools';
      }
    }
    if (resolvedSheetId === 'sheetEdit') {
      const sel = this.getSelectedLayer();
      if (subTab === 'templates') resolvedSheetId = 'sheetTextTemplates';
      else if (subTab === 'bubble') resolvedSheetId = 'sheetBubble';
      else if (subTab === 'voice') resolvedSheetId = 'sheetTtsCaps';
      else if (sel?.type === 'text') resolvedSheetId = 'sheetTextKeyframe';
      else if (sel?.type === 'shape') resolvedSheetId = 'sheetShapeStyle';
      else if (sel?.type === 'light3d') resolvedSheetId = 'sheetLight3D';
      else if (sel?.type === 'model3d') resolvedSheetId = 'sheetModel3D';
      else resolvedSheetId = 'sheetClipTools';
    }
    if (resolvedSheetId === 'sheetInspector') {
      const sel = this.getSelectedLayer();
      resolvedSheetId = sel?.type === 'text'
        ? 'sheetTextKeyframe'
        : sel?.type === 'shape'
          ? 'sheetShapeStyle'
          : sel?.type === 'light3d'
            ? 'sheetLight3D'
            : sel?.type === 'model3d'
              ? 'sheetModel3D'
              : 'sheetClipTools';
    }

    const DEFAULT_SHEET_TITLES = {
      sheetProjects: 'Projects',
      sheetMedia: 'Media',
      sheetAddLayer: 'Shapes',
      sheetKeyframes: 'Animation',
      sheetEaseCurve: 'Ease Curva',
      sheetTextKeyframe: 'Edit Text',
      sheetTextTemplates: 'Templates',
      sheetPresets: 'Preset Saya',
      sheetBubble: 'Bubble',
      sheetTtsCaps: 'TTS/Caps',
      sheetClipTools: 'Speed',
      sheetShapeStyle: 'Style',
      sheetFilters: 'Filters',
      sheetEffects: 'Effects',
      sheetCamera: '3D Cam',
      sheetEnvironment: 'Environment',
      sheetLight3D: 'Lampu 3D',
      sheetModel3D: 'Model 3D',
      sheetAdjust: 'Adjust',
      sheetMask: 'Mask/Crop',
      sheetTracker: 'Track',
      sheetRatio: 'Canvas',
      sheetStickers: 'Stickers',
      sheetAudioTools: 'Audio',
      sheetStockMedia: 'Stok Media',
      sheetTemplates: 'Templates',
      sheetTransitions: 'Transitions'
    };
    const triggerTitle = customTitle || this._pendingTriggerButtonLabel || null;
    this._pendingTriggerButtonLabel = null;
    const effectiveTitle = triggerTitle || DEFAULT_SHEET_TITLES[resolvedSheetId] || null;

    if (resolvedSheetId === 'sheetAdjust' && (subTab === 'adjust' || subTab === 'chroma')) {
      this.panels.activeAdjustSubTab = subTab;
    }
    if (resolvedSheetId === 'sheetStickers') {
      if (subTab === 'noto' || subTab === 'gif' || subTab === 'static') {
        this.panels.stickerModeTab = subTab;
      } else if (!this.panels.stickerModeTab || this.panels.stickerModeTab === 'stickers') {
        this.panels.stickerModeTab = 'noto';
      }
    }
    if (resolvedSheetId === 'sheetAudioTools' && subTab) this.panels.activeAudioHubTab = subTab;
    if (resolvedSheetId === 'sheetStockMedia' && (subTab === 'image' || subTab === 'video' || subTab === 'downloaded')) {
      this.panels.activeStockMediaTab = subTab;
    }
    if (resolvedSheetId === 'sheetKeyframes') {
      this.panels.activeKeyframesTitle = effectiveTitle || 'Animation';
    }
    if (resolvedSheetId === 'sheetClipTools') {
      const sel = this.getSelectedLayer();
      if (subTab) {
        this.panels.activeClipToolTab = subTab;
        if (subTab === 'grading') {
          this.panels.activeFxSubTab = 'adjust';
        }
      } else if (sel?.type === 'audio') {
        this.panels.activeClipToolTab = this.panels.activeClipToolTab || 'volume';
      } else {
        this.panels.activeClipToolTab = 'clip';
      }
      this.panels.activeClipToolTitle = effectiveTitle || (subTab === 'grading' ? 'Color Grading' : subTab === 'transform' ? 'Transform' : (sel?.type === 'image' ? 'Edit Image' : 'Speed'));
    }

    const targetEl = document.getElementById(resolvedSheetId);
    if (!targetEl) return;
    if (effectiveTitle) {
      this._setSheetTitle(targetEl, effectiveTitle);
    }

    const bsOffcanvas = (typeof bootstrap !== 'undefined' ? bootstrap : window.bootstrap)?.Offcanvas;

    if (this._sheetCleanupTimer) {
      clearTimeout(this._sheetCleanupTimer);
      this._sheetCleanupTimer = null;
    }
    delete targetEl.dataset.forceClosing;
    targetEl.removeAttribute('aria-hidden');

    if (targetEl.classList.contains('hiding')) {
      try { bsOffcanvas?.getInstance?.(targetEl)?.dispose?.(); } catch {}
      targetEl.classList.remove('hiding', 'showing', 'show');
    }

    document.querySelectorAll('.offcanvas.show, .offcanvas.showing').forEach((el) => {
      if (el !== targetEl) {
        el.dataset.forceClosing = '1';
        try {
          const inst = bsOffcanvas?.getOrCreateInstance?.(el);
          inst?._focustrap?.deactivate?.();
          inst?.hide?.();
        } catch {}
        if (!bsOffcanvas) {
          el.classList.remove('show', 'showing', 'hiding');
          el.setAttribute('aria-hidden', 'true');
          el.removeAttribute('aria-modal');
          el.removeAttribute('role');
        }
      }
    });

    if (resolvedSheetId === 'sheetTextTemplates') this.panels.renderTextTemplatesPanel({ force: true });
    else if (resolvedSheetId === 'sheetPresets') this.panels.renderPresetsPanel({ force: true });
    else if (resolvedSheetId === 'sheetBubble') this.panels.renderBubblePanel({ force: true });
    else if (resolvedSheetId === 'sheetTtsCaps') this.panels.renderTtsCapsPanel({ force: true });
    else if (resolvedSheetId === 'sheetClipTools') this.panels.renderClipToolsPanel({ force: true });
    else if (resolvedSheetId === 'sheetShapeStyle') this.panels.renderShapeStylePanel({ force: true });
    else if (resolvedSheetId === 'sheetFilters') this.panels.renderFiltersPanel({ force: true });
    else if (resolvedSheetId === 'sheetEffects') this.panels.renderEffectsPanel({ force: true });
    else if (resolvedSheetId === 'sheetCamera') this.panels.renderCameraPanel({ force: true });
    else if (resolvedSheetId === 'sheetEnvironment') this.panels.renderEnvironmentPanel({ force: true });
    else if (resolvedSheetId === 'sheetLight3D') this.panels.renderLight3DPanel({ force: true });
    else if (resolvedSheetId === 'sheetModel3D') this.panels.renderModel3DPanel({ force: true });
    else if (resolvedSheetId === 'sheetAdjust') this.panels.renderAdjustPanel({ force: true });
    else if (resolvedSheetId === 'sheetMask') this.panels.renderMaskPanel({ force: true });
    else if (resolvedSheetId === 'sheetTracker') this.panels.renderTrackerPanel({ force: true });
    else if (resolvedSheetId === 'sheetKeyframes') this.panels.renderKeyframesPanel({ force: true });
    else if (resolvedSheetId === 'sheetEaseCurve') this.panels.renderEaseCurvePanel({ force: true, syncPlayhead: true });
    else if (resolvedSheetId === 'sheetTextKeyframe') this.panels.renderTextKeyframePanel({ force: true });
    else if (resolvedSheetId === 'sheetRatio') this.panels.renderRatioPanel({ force: true });
    else if (resolvedSheetId === 'sheetMedia') this.panels.renderMediaLibrary(this.mediaItems, { force: true });
    else if (resolvedSheetId === 'sheetStickers') {
      this.panels.renderStickersPanel();
      this.panels.ensureInitialStickersLoaded();
    }
    else if (resolvedSheetId === 'sheetAudioTools') {
      this.openverseAudio?.refreshDownloadedList?.();
      this.panels.renderAudioToolsPanel();
      this.panels.ensureInitialOpenverseAudioLoaded();
    }
    else if (resolvedSheetId === 'sheetStockMedia') {
      this.pixabayLibrary?.refreshDownloadedList?.();
      this.panels.renderStockMediaPanel();
      this.panels.ensureInitialStockMediaLoaded();
    }
    else if (resolvedSheetId === 'sheetTemplates') this.panels.renderTemplatesPanel();
    else if (resolvedSheetId === 'sheetTransitions') this.panels.renderTransitionsPanel();

    const bsSheet = bsOffcanvas?.getOrCreateInstance?.(targetEl);
    if (bsSheet) {
      if (bsSheet._isShown && !targetEl.classList.contains('show') && !targetEl.classList.contains('showing')) {
        bsSheet._isShown = false;
        try { bsSheet._focustrap?.deactivate?.(); } catch {}
      }
      if (bsSheet._backdrop && bsSheet._backdrop._element && !bsSheet._backdrop._element.isConnected) {
        bsSheet._backdrop._isAppended = false;
      }
      bsSheet.show();
    } else {
      targetEl.classList.add('show');
      targetEl.setAttribute('aria-modal', 'true');
      targetEl.setAttribute('role', 'dialog');
    }
    GsapMotionEngine.animateUiSheetOpen(targetEl);
  }

  canUseTransitions() {
    const layers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    let count = 0;
    for (let i = 0; i < layers.length; i++) {
      const t = layers[i]?.type;
      if (t === 'video' || t === 'image') {
        count++;
        if (count >= 2) return true;
      }
    }
    return false;
  }

  openTransitionsSheet(opts = {}) {
    if (!this.canUseTransitions()) {
      this.showToast('Tambahkan minimal 2 item Video/Gambar di timeline untuk Transisi');
      return;
    }
    this.pause();
    this.panels.transitionTarget = {
      mode: opts.mode || 'junction',
      leftId: opts.leftId || null,
      rightId: opts.rightId || null,
      layerId: opts.layerId || this.selectedLayerId || null
    };
    const triggerTitle = opts.title || this._pendingTriggerButtonLabel || 'Transitions';
    this.openSheet('sheetTransitions', null, null, triggerTitle);
  }

  applyTransitionFromSheet(typeId, durationFrames, target) {
    const tgt = { ...(target || this.panels.transitionTarget || {}), mode: 'junction' };
    let leftId = tgt.leftId && this.project.layers.some((l) => l.id === tgt.leftId) ? tgt.leftId : null;
    let rightId = tgt.rightId && this.project.layers.some((l) => l.id === tgt.rightId) ? tgt.rightId : null;
    if (!leftId || !rightId) {
      const junctions = TimelineEngine.findTransitionJunctions(this.project);
      const selId = tgt.layerId || this.selectedLayerId;
      const found = junctions.find((j) => j.leftId === selId || j.rightId === selId) || junctions[0] || null;
      if (found) {
        leftId = found.leftId;
        rightId = found.rightId;
      }
    }
    if (!leftId || !rightId) {
      this.showToast('Susun atau rapatkan 2 klip berurutan di timeline untuk Transisi');
      return;
    }

    let applied = false;
    this.mutateProject(() => {
      applied = TimelineEngine.applyTransitionBetweenClips(this.project, leftId, rightId, typeId, durationFrames);
    }, { preserveTemplatePreview: typeId !== 'none' });
    if (applied) {
      const resolvedTarget = { mode: 'junction', leftId, rightId, layerId: leftId };
      this.panels.transitionTarget = resolvedTarget;
      if (typeId && typeId !== 'none') {
        this.startTemplateLivePreview({
          kind: 'transition',
          typeId,
          durationFrames,
          target: resolvedTarget
        });
      }
      if (!this.panels?.isSheetOpen?.('sheetTransitions')) {
        this.panels?.renderTransitionsPanel?.();
      }
      this.showToast(typeId === 'none' ? 'Transition cleared' : `Transition "${typeId}" applied`);
    }
  }

  applyTransitionFromDrag(leftId, rightId, typeId) {
    if (!leftId || !rightId || !typeId) return;
    const durF = Math.max(8, Math.round((this.project.fps || 30) * 0.8));
    let applied = false;
    this.mutateProject(() => {
      applied = TimelineEngine.applyTransitionBetweenClips(this.project, leftId, rightId, typeId, durF);
    });
    if (applied) {
      this.panels.transitionTarget = { mode: 'junction', leftId, rightId, layerId: leftId };
      if (!this.panels?.isSheetOpen?.('sheetTransitions')) {
        this.panels.renderTransitionsPanel();
      }
      this.showToast(`Applied "${typeId}" transition between clips`);
    }
  }

  applyTransitionToAllFromSheet(typeId, durationFrames) {
    const junctions = TimelineEngine.findTransitionJunctions(this.project);
    if (junctions.length === 0) {
      this.panels.renderTransitionsPanel();
      return this.showToast('No adjacent clip seams found');
    }
    let count = 0;
    this.mutateProject(() => {
      count = TimelineEngine.applyTransitionToAllJunctions(this.project, typeId, durationFrames);
    });
    if (!this.panels?.isSheetOpen?.('sheetTransitions')) {
      this.panels.renderTransitionsPanel();
    }
    this.showToast(
      typeId === 'none' ? `Cleared transitions on ${count} cut seam(s)` : `Applied "${typeId}" to ${count} cut seam(s)`
    );
  }

  rotateSelected90(deltaDeg = 90) {
    const layer = this.getSelectedLayer();
    if (!layer) return;
    const tf = KeyframeEngine.getTransformAtFrame(layer, this.currentFrame);
    this.setLayerTransformProp(layer, 'rotation', Math.round((tf.rotation || 0) + deltaDeg), true);
  }

  flipSelected(axis = 'x') {
    const layer = this.getSelectedLayer();
    if (!layer) return;
    this.mutateProject(() => {
      if (axis === 'x') layer.flipX = !layer.flipX;
      else layer.flipY = !layer.flipY;
    });
    this.showToast(axis === 'x' ? (layer.flipX ? 'Mirrored Horizontal' : 'Mirror Off') : (layer.flipY ? 'Flipped Vertical' : 'Flip V Off'));
  }

  resetSelectedTransform(targetLayer = null) {
    const layer = targetLayer || this.getSelectedLayer();
    if (!layer) return;
    const defaults = {
      x: 0,
      y: 0,
      z: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      rotation: 0,
      rotX: 0,
      rotY: 0,
      anchorX: 0,
      anchorY: 0,
      opacity: 1
    };
    this.mutateProject(() => {
      if (!layer.transform) layer.transform = {};
      Object.assign(layer.transform, defaults);
      layer.flipX = false;
      layer.flipY = false;
      for (const prop of Object.keys(defaults)) {
        if ((layer.keyframes?.[prop]?.length || 0) > 0) {
          KeyframeEngine.setKeyframe(layer, prop, Math.max(0, Math.round(this.currentFrame || 0)), defaults[prop]);
        }
      }
    });
    this.showToast('Transform direset');
  }

  fitSelectedToCanvas(targetLayer = null) {
    const layer = targetLayer || this.getSelectedLayer();
    if (!layer) return;
    const pw = Math.max(1, Number(this.project?.width) || 1080);
    const ph = Math.max(1, Number(this.project?.height) || 1920);
    const lw = Math.max(1, Number(layer.width) || pw);
    const lh = Math.max(1, Number(layer.height) || ph);
    const fitScale = Number(Math.min(pw / lw, ph / lh).toFixed(4));
    this.setLayerTransformProps(layer, {
      x: 0,
      y: 0,
      scaleX: fitScale,
      scaleY: fitScale,
      rotation: 0
    }, true, { allowDirect3D: true });
    this.showToast('Disesuaikan ke kanvas');
  }

  insertTextTemplate(tpl) {
    const resolved = resolveTextTemplate(tpl);
    let created = null;
    this.mutateProject(() => {
      created = TimelineEngine.insertTextTemplate(this.project, resolved, this.currentFrame);
      if (created?.textLayer) {
        this.selectedLayerId = created.textLayer.id;
        this.selectedLayerIds = new Set([created.textLayer.id]);
      }
    });
    if (resolved?.textProps?.fontFamily) {
      this.ensureCanvasFontLoaded?.(resolved.textProps.fontFamily, resolved.textProps.fontWeight, resolved.textProps.italic);
    }
    this.hideOpenSheets();
    this.openSheet('sheetTextKeyframe');
    const shapeCount = created?.shapeLayers?.length || 0;
    this.showToast(shapeCount > 0
      ? `Added "${resolved.label}" + ${shapeCount} animated shape(s)`
      : `Added "${resolved.label}" text template`);
  }

  async insertSticker(sticker) {
    const dataUrl = renderStickerPngDataUrl(sticker);
    const id = `stk_${sticker.id}_${Date.now().toString(36)}`;
    const candidateSticker = {
      id,
      name: `Sticker_${sticker.label}`,
      type: 'image',
      mimeType: 'image/png',
      url: dataUrl,
      thumbUrl: dataUrl,
      width: 256,
      height: 256,
      durationMs: 3000,
      sizeBytes: Math.round(dataUrl.length * 0.75),
      addedAt: Date.now()
    };
    const dupSticker = this.findDuplicateMediaItem(candidateSticker);
    const mediaItem = dupSticker ? dupSticker.item : candidateSticker;
    if (!dupSticker) {
      await ProjectStorage.saveMediaItem(mediaItem);
      this.mediaItems.unshift(mediaItem);
      this.rebuildMediaMap();
      this._syncProjectMediaRefsFromItems();
    }
    try {
      this.renderer?.getImageElement?.(mediaItem);
    } catch {}
    this.mutateProject(() => {
      const layer = TimelineEngine.createMediaLayer(this.project, mediaItem, this.currentFrame);
      const cw = this.project.width || 1280;
      const ch = this.project.height || 720;
      const targetMax = Math.round(Math.min(cw, ch) * 0.36);
      layer.width = Math.max(64, Math.min(280, targetMax));
      layer.height = layer.width;
      TimelineEngine.addLayer(this.project, layer);
      this.selectedLayerId = layer.id;
    });
    this.renderer?.invalidateNativeStaticScene?.();
    this.hideOpenSheets();
    this.showToast(`Added ${sticker.label} sticker`);
  }

  insertSavedDoodleToTimeline(mediaItem) {
    if (!mediaItem) return;
    try {
      this.renderer?.getImageElement?.(mediaItem);
    } catch {}
    this.mutateProject(() => {
      const layer = TimelineEngine.createMediaLayer(this.project, mediaItem, this.currentFrame);
      TimelineEngine.addLayer(this.project, layer);
      this.selectedLayerId = layer.id;
    });
    this.renderer?.invalidateNativeStaticScene?.();
    this.hideOpenSheets();
    this.showToast(`Added "${mediaItem.name}" to timeline`);
  }

  async insertAnimatedSticker(stickerItem) {
    if (!stickerItem || !this.stickerLibrary) return false;
    const res = await this.stickerLibrary.downloadSticker(stickerItem);
    if (!res?.ok || !res?.mediaItem) {
      this.showToast(res?.error || 'Gagal mengunduh stiker gerak', 'warning');
      return false;
    }

    const mimeStr = String(res.mediaItem.mimeType || '').toLowerCase();
    const isAnimFormat = res.mediaItem.isGif !== undefined
      ? Boolean(res.mediaItem.isGif)
      : (mimeStr === 'image/gif' || mimeStr === 'image/webp');
    const incoming = {
      ...res.mediaItem,
      type: 'image',
      isGif: isAnimFormat,
      addedAt: Date.now()
    };
    let mediaItem = (this.mediaItems || []).find((m) => m && m.id === incoming.id);
    if (!mediaItem) {
      mediaItem = incoming;
      try {
        await ProjectStorage.saveMediaItem(mediaItem);
      } catch {}
      this.mediaItems.unshift(mediaItem);
      this.rebuildMediaMap();
    } else {
      Object.assign(mediaItem, incoming);
      try {
        await ProjectStorage.saveMediaItem(mediaItem);
      } catch {}
    }
    this._syncProjectMediaRefsFromItems();

    // Pre-warm animated WebP/GIF frame decoding immediately
    try {
      this.renderer?.getImageElement?.(mediaItem);
    } catch {}

    this.mutateProject(() => {
      const layer = TimelineEngine.createMediaLayer(this.project, mediaItem, this.currentFrame);
      const cw = this.project.width || 1280;
      const ch = this.project.height || 720;
      const mw = Math.max(64, Number(mediaItem.width) || 512);
      const mh = Math.max(64, Number(mediaItem.height) || 512);
      const targetMax = Math.round(Math.min(cw, ch) * 0.42);
      const scaleFit = Math.min(targetMax / mw, targetMax / mh, 1.5);
      layer.width = Math.max(48, Math.round(mw * scaleFit));
      layer.height = Math.max(48, Math.round(mh * scaleFit));
      TimelineEngine.addLayer(this.project, layer);
      this.selectedLayerId = layer.id;
    });

    this.hideOpenSheets();
    this.showToast(`Stiker "${mediaItem.name}" ditambahkan ke timeline`);
    return true;
  }

  previewSfx(sfxId) {
    try {
      const url = synthesizeSfxWavDataUrl(sfxId);
      const a = new Audio(url);
      a.play().catch(() => {});
    } catch {}
  }

  async insertSfx(sfxId) {
    const spec = SFX_PACK.find((s) => s.id === sfxId) || SFX_PACK[0];
    const dataUrl = synthesizeSfxWavDataUrl(spec.id);
    const id = `sfx_${spec.id}_${Date.now().toString(36)}`;
    const candidateSfx = {
      id,
      name: `SFX_${spec.label}.wav`,
      type: 'audio',
      mimeType: 'audio/wav',
      url: dataUrl,
      thumbUrl: '',
      width: 0,
      height: 0,
      durationMs: spec.durMs,
      sizeBytes: Math.round(dataUrl.length * 0.75),
      addedAt: Date.now()
    };
    const dupSfx = this.findDuplicateMediaItem(candidateSfx);
    const mediaItem = dupSfx ? dupSfx.item : candidateSfx;
    if (!dupSfx) {
      await ProjectStorage.saveMediaItem(mediaItem);
      this.mediaItems.unshift(mediaItem);
      this.rebuildMediaMap();
      this._syncProjectMediaRefsFromItems();
    }
    this.audioEngine.loadBuffer(mediaItem).then(() => this.refreshTimelineOnly());
    this.mutateProject(() => {
      const layer = TimelineEngine.createMediaLayer(this.project, mediaItem, this.currentFrame);
      TimelineEngine.addLayer(this.project, layer);
      this.selectedLayerId = layer.id;
    });
    this.hideOpenSheets();
    this.showToast(`Added SFX "${spec.label}"`);
  }

  async insertExternalAudioMediaItem(rawMediaItem, category = 'musik') {
    if (!rawMediaItem || !rawMediaItem.id || !rawMediaItem.url) return;
    let mediaItem = (this.mediaItems || []).find((m) => m && m.id === rawMediaItem.id);
    if (!mediaItem) {
      const dupAudio = this.findDuplicateMediaItem(rawMediaItem, rawMediaItem.id);
      if (dupAudio) {
        mediaItem = dupAudio.item;
        this._logDuplicateMediaSkipped(rawMediaItem, dupAudio);
      } else {
        mediaItem = {
          ...rawMediaItem,
          type: 'audio',
          addedAt: rawMediaItem.addedAt || Date.now()
        };
        try {
          await ProjectStorage.saveMediaItem(mediaItem);
        } catch {}
        this.mediaItems.unshift(mediaItem);
        this.rebuildMediaMap();
        this._syncProjectMediaRefsFromItems();
      }
    } else {
      Object.assign(mediaItem, rawMediaItem);
      try {
        await ProjectStorage.saveMediaItem(mediaItem);
      } catch {}
      this._syncProjectMediaRefsFromItems();
    }

    Promise.resolve(this.audioEngine.loadBuffer(mediaItem))
      .then(() => this.refreshTimelineOnly())
      .catch(() => {});

    this.mutateProject(() => {
      const layer = TimelineEngine.createMediaLayer(this.project, mediaItem, this.currentFrame);
      TimelineEngine.addLayer(this.project, layer);
      TimelineEngine.normalizeTrackZOrder(this.project);
      this.selectedLayerId = layer.id;
    });
    this.openverseAudio?.stopPreview?.(true);
    this.hideOpenSheets();
    const label = mediaItem.displayTitle || mediaItem.title || mediaItem.name || (category === 'effect' ? 'Effect' : 'Musik');
    this.showToast(`Menambahkan "${label}" ke timeline`);
  }

  async registerPixabayDownloadedMedia(rawMediaItem) {
    if (!rawMediaItem || !rawMediaItem.id || !rawMediaItem.url) return null;
    const mediaType = rawMediaItem.type === 'video' ? 'video' : 'image';
    let mediaItem = (this.mediaItems || []).find((m) => m && m.id === rawMediaItem.id);
    if (!mediaItem) {
      mediaItem = {
        ...rawMediaItem,
        type: mediaType,
        addedAt: rawMediaItem.addedAt || Date.now()
      };
      try {
        await ProjectStorage.saveMediaItem(mediaItem);
      } catch {}
      this.mediaItems.unshift(mediaItem);
      this.rebuildMediaMap();
      this._syncProjectMediaRefsFromItems();
    } else {
      Object.assign(mediaItem, rawMediaItem, { type: mediaType });
      try {
        await ProjectStorage.saveMediaItem(mediaItem);
      } catch {}
      this._syncProjectMediaRefsFromItems();
    }
    if (mediaType === 'image') {
      try {
        this.renderer?.getImageElement?.(mediaItem);
      } catch {}
    }
    return mediaItem;
  }

  async insertPixabayMediaItem(rawMediaItem) {
    const mediaItem = await this.registerPixabayDownloadedMedia(rawMediaItem);
    if (!mediaItem) return false;
    await this.addMediaToTimeline(mediaItem);
    return true;
  }

  startVoiceoverTimer() {
    clearInterval(this.voiceoverState.timerId);
    this.voiceoverState.elapsedSec = 0;
    this.voiceoverState.timerId = setInterval(() => {
      this.voiceoverState.elapsedSec++;
      this.panels.renderAudioToolsPanel();
    }, 1000);
  }

  stopVoiceoverTimer() {
    clearInterval(this.voiceoverState.timerId);
    this.voiceoverState.timerId = null;
  }

  async toggleVoiceoverRecord() {
    const vo = this.voiceoverState;
    if (window.AndroidBridge?.startVoiceover && window.AndroidBridge?.stopVoiceover) {
      if (vo.recording) {
        window.AndroidBridge.stopVoiceover();
      } else {
        this.pause();
        this.importIntent = 'audio_at_playhead';
        window.AndroidBridge.startVoiceover();
      }
      return;
    }

    // Browser / WebView fallback using MediaRecorder
    if (vo.recording && vo.webRecorder) {
      vo.webRecorder.stop();
      vo.recording = false;
      this.stopVoiceoverTimer();
      vo.statusText = 'Saving voiceover...';
      this.panels.renderAudioToolsPanel();
      return;
    }
    try {
      this.pause();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      vo.webChunks = [];
      rec.ondataavailable = (ev) => { if (ev.data?.size) vo.webChunks.push(ev.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(vo.webChunks, { type: rec.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        this.importIntent = 'audio_at_playhead';
        window.__mfNative.onMediaImported([{
          id: `vo_${Date.now().toString(36)}`,
          name: `Voiceover_${new Date().toLocaleTimeString().replace(/[: ]/g, '')}`,
          type: 'audio',
          mimeType: blob.type,
          url,
          thumbUrl: '',
          width: 0,
          height: 0,
          durationMs: Math.max(500, vo.elapsedSec * 1000),
          sizeBytes: blob.size
        }]);
        vo.statusText = 'Tap Mic to record voiceover at playhead';
        this.panels.renderAudioToolsPanel();
      };
      vo.webRecorder = rec;
      vo.recording = true;
      vo.statusText = 'Recording voiceover... Tap Stop when done';
      this.startVoiceoverTimer();
      this.panels.renderAudioToolsPanel();
      rec.start();
    } catch {
      this.showToast('Microphone unavailable');
    }
  }

  async captureCoverFrame(options = {}) {
    this.pause();
    if (!(this.isNativeGpuPreviewActive && this._nativeFullOffload)) {
      await this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, true);
    }
    this.renderPreview();
    const snap = this.renderer.capturePreviewThumbnailDataUrl(256, 192);
    if (!snap) return this.showToast('Unable to capture cover frame');
    this.mutateProject(() => {
      this.project.coverDataUrl = snap;
    });
    await ProjectStorage.saveProject(this.project);
    await this.panels.renderProjectsList();
    this._syncCoverModalPreview();
    if (!options?.keepModalOpen) {
      bootstrap.Modal.getInstance(document.getElementById('modalCoverPicker'))?.hide();
    }
    this.showToast(`Captured cover thumbnail @ F${this.currentFrame}`);
  }

  copySelectedStyle() {
    const layer = this.getSelectedLayer();
    if (!layer || layer.type === 'audio' || layer.type === 'group') {
      return this.showToast('Select a visual clip to copy its style');
    }
    this.copiedClipStyle = TimelineEngine.copyAttributesFromLayer(layer);
    this.syncPlayMoreActionsUI();
    this.panels.renderAdjustPanel();
    this.renderBottomToolbar();
    this.showToast('Copied Color, Filter, VFX & Mask style');
  }

  startCopyStylePickMode() {
    const src = this.getSelectedLayer();
    if (!src) {
      return this.showToast('Pilih minimal 1 item di timeline terlebih dahulu');
    }
    if (this.multiSelectMode) {
      this.setMultiSelectMode(false, { silent: true, skipUpdateAll: true });
    }
    this.copyStylePickSourceId = src.id;
    if (this.timelineView) {
      this.timelineView.copyStylePickSourceId = src.id;
    }
    this.syncPlayMoreActionsUI();
    this.showToast(`Klik item lain di timeline untuk Copy Style dari "${src.name || src.type}"`);
  }

  cancelCopyStylePickMode(silent = false) {
    if (!this.copyStylePickSourceId) return;
    this.copyStylePickSourceId = null;
    if (this.timelineView) {
      this.timelineView.copyStylePickSourceId = null;
    }
    this.syncPlayMoreActionsUI();
    if (!silent) {
      this.showToast('Mode Copy Style dibatalkan');
    }
  }

  handlePickCopyStyleTarget(targetLayerId) {
    const sourceId = this.copyStylePickSourceId;
    if (!sourceId) return;
    const layers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const src = layers.find((l) => l.id === sourceId);
    const tgt = layers.find((l) => l.id === targetLayerId);
    if (!src || !tgt) {
      this.cancelCopyStylePickMode(true);
      return;
    }
    if (src.id === tgt.id) {
      this.showToast('Klik item lain di timeline sebagai tujuan Copy Style');
      return;
    }
    this.cancelCopyStylePickMode(true);
    this.selectLayer(tgt.id, { force: true });
    this.openCopyStyleDialog(src.id, tgt.id);
  }

  openCopyStyleDialog(sourceId, targetId) {
    const layers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const src = layers.find((l) => l.id === sourceId);
    const tgt = layers.find((l) => l.id === targetId);
    if (!src || !tgt) return;

    const typeLabels = {
      text: 'Teks',
      shape: 'Shape',
      video: 'Video',
      image: 'Gambar',
      audio: 'Audio',
      adjustment: 'Adjustment',
      environment: 'Environment'
    };
    const esc = (s) => this.panels?.esc ? this.panels.esc(s) : String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const srcLbl = document.getElementById('copyStyleSourceLabel');
    const tgtLbl = document.getElementById('copyStyleTargetLabel');
    if (srcLbl) srcLbl.textContent = `${typeLabels[src.type] || src.type} · ${src.name || 'Item'}`;
    if (tgtLbl) tgtLbl.textContent = `${typeLabels[tgt.type] || tgt.type} · ${tgt.name || 'Item'}`;

    const groups = TimelineEngine.getCopyStyleGroups(src, tgt);
    const listEl = document.getElementById('copyStyleGroupsList');
    const selectAllChk = document.getElementById('chkCopyStyleSelectAll');
    const countLbl = document.getElementById('lblCopyStyleCheckedCount');
    const applyBtn = document.getElementById('btnApplyCopyStyle');

    this._copyStyleModalContext = { sourceId: src.id, targetId: tgt.id };

    const syncCheckSummary = () => {
      if (!listEl) return;
      const chks = [...listEl.querySelectorAll('.mf-copystyle-group-chk')];
      const checkedCount = chks.filter((c) => c.checked).length;
      if (countLbl) countLbl.textContent = `${checkedCount} / ${chks.length}`;
      if (applyBtn) applyBtn.disabled = checkedCount === 0;
      if (selectAllChk) {
        selectAllChk.disabled = chks.length === 0;
        selectAllChk.checked = chks.length > 0 && checkedCount === chks.length;
        selectAllChk.indeterminate = checkedCount > 0 && checkedCount < chks.length;
      }
      chks.forEach((c) => {
        c.closest('.mf-copystyle-group-row')?.classList.toggle('is-checked', c.checked);
      });
    };

    if (listEl) {
      if (groups.length === 0) {
        listEl.innerHTML = `<div class="small text-secondary text-center py-3">Tipe <b>${esc(typeLabels[src.type] || src.type)}</b> ke <b>${esc(typeLabels[tgt.type] || tgt.type)}</b> tidak memiliki grup style yang kompatibel.</div>`;
      } else {
        listEl.innerHTML = groups.map((g) => `
          <label class="mf-copystyle-group-row ${g.defaultChecked ? 'is-checked' : ''}">
            <input class="form-check-input mf-copystyle-group-chk" type="checkbox" value="${esc(g.id)}" ${g.defaultChecked ? 'checked' : ''} />
            <div class="min-w-0 flex-grow-1">
              <div class="mf-copystyle-group-title"><i class="bi ${esc(g.icon)} text-info"></i><span>${esc(g.title)}</span></div>
              <div class="mf-copystyle-group-desc">${esc(g.desc)}</div>
            </div>
          </label>
        `).join('');
        listEl.querySelectorAll('.mf-copystyle-group-chk').forEach((chk) => {
          chk.onchange = () => syncCheckSummary();
        });
      }
    }

    if (selectAllChk) {
      selectAllChk.onchange = () => {
        const next = Boolean(selectAllChk.checked);
        listEl?.querySelectorAll('.mf-copystyle-group-chk').forEach((chk) => {
          chk.checked = next;
        });
        syncCheckSummary();
      };
    }

    syncCheckSummary();
    const modalEl = document.getElementById('modalCopyStyle');
    if (modalEl) {
      bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
  }

  applyCopyStyleFromModal() {
    const ctx = this._copyStyleModalContext;
    if (!ctx) return;
    const layers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const src = layers.find((l) => l.id === ctx.sourceId);
    const tgt = layers.find((l) => l.id === ctx.targetId);
    if (!src || !tgt) {
      bootstrap.Modal.getInstance(document.getElementById('modalCopyStyle'))?.hide();
      return;
    }
    const listEl = document.getElementById('copyStyleGroupsList');
    const selectedGroups = listEl
      ? [...listEl.querySelectorAll('.mf-copystyle-group-chk:checked')].map((c) => c.value)
      : [];
    if (selectedGroups.length === 0) {
      return this.showToast('Centang minimal 1 grup style untuk diterapkan');
    }
    let applied = [];
    this.mutateProject(() => {
      applied = TimelineEngine.applyCopyStyleGroups(src, tgt, selectedGroups);
    });
    if (tgt.type === 'text' && tgt.textProps?.fontFamily) {
      this.preloadUsedProjectFonts?.();
    }
    bootstrap.Modal.getInstance(document.getElementById('modalCopyStyle'))?.hide();
    this._copyStyleModalContext = null;
    this.showToast(`Copy Style (${applied.length} grup) diterapkan ke "${tgt.name || tgt.type}"`);
  }

  copyStyleByType(styleType) {
    const validTypes = ['text', 'image', 'video', 'shape'];
    if (!validTypes.includes(styleType)) return;
    const labelMap = { text: 'Text', image: 'Gambar', video: 'Video', shape: 'Shape' };
    const typeLabel = labelMap[styleType] || styleType;
    const layers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const primary = this.getSelectedLayer();
    const selectedPool = this.getValidSelectedLayerIds()
      .map((id) => layers.find((l) => l.id === id))
      .filter(Boolean);

    let sourceLayer = null;
    if (primary && primary.type === styleType) {
      sourceLayer = primary;
    } else {
      sourceLayer = selectedPool.find((l) => l.type === styleType) || null;
    }
    if (!sourceLayer) {
      const f = Math.round(this.currentFrame || 0);
      sourceLayer = layers.find((l) => l.type === styleType && f >= l.startFrame && f < l.endFrame) || null;
    }
    if (!sourceLayer) {
      for (let i = layers.length - 1; i >= 0; i--) {
        if (layers[i]?.type === styleType) {
          sourceLayer = layers[i];
          break;
        }
      }
    }
    if (!sourceLayer) {
      return this.showToast(`Tidak ada klip ${typeLabel} untuk disalin stylenya`);
    }
    this.copiedClipStyle = TimelineEngine.copyAttributesFromLayer(sourceLayer);
    if (this.copiedClipStyle) this.copiedClipStyle.sourceType = styleType;
    this.syncPlayMoreActionsUI();
    this.panels.renderAdjustPanel();
    this.renderBottomToolbar();
    this.showToast(`Style ${typeLabel} disalin dari "${sourceLayer.name || typeLabel}"`);
  }

  pasteStyleToSelected() {
    if (!this.copiedClipStyle) return this.showToast('Copy a clip style first');
    const selectedIds = [...(this.selectedLayerIds || [])];
    if (selectedIds.length === 0 && this.selectedLayerId) selectedIds.push(this.selectedLayerId);
    const targets = this.project.layers.filter(
      (l) => selectedIds.includes(l.id) && l.type !== 'audio' && l.type !== 'group'
    );
    if (targets.length === 0) {
      return this.showToast('Select target visual clip(s)');
    }
    this.mutateProject(() => {
      targets.forEach((t) => TimelineEngine.pasteAttributesToLayer(t, this.copiedClipStyle));
    });
    this.showToast(
      targets.length > 1
        ? `Pasted attributes to ${targets.length} clips`
        : `Pasted style to "${targets[0].name}"`
    );
  }

  autoReframeLayer(layerId, mode = 'smart') {
    const layer = this.project.layers.find((l) => l.id === layerId);
    if (!layer) return this.showToast('Select a visual clip first');
    let ok = false;
    this.mutateProject(() => {
      ok = TimelineEngine.applyAutoReframe(this.project, layer, mode);
    });
    if (ok) {
      this.showToast(`Auto Reframed "${layer.name}" (${this.project.width}×${this.project.height})`);
    }
  }

  async autoReframeAllClips(mode = 'smart') {
    const visuals = this.project.layers.filter(
      (l) => l.type === 'video' || l.type === 'image' || l.type === 'text' || l.type === 'shape'
    );
    if (visuals.length === 0) return this.showToast('No visual clips to reframe');
    await this.taskQueue.enqueue('Auto Reframe Klip', async (report) => {
      let count = 0;
      const total = visuals.length;
      this.mutateProject(() => {
        visuals.forEach((l, idx) => {
          if (TimelineEngine.applyAutoReframe(this.project, l, mode)) count++;
          report(Math.round(((idx + 1) / total) * 100), `${l.name || l.type} (${idx + 1}/${total})`);
        });
      });
      this.showToast(`Auto Reframed ${count} clip(s) (${mode})`);
    }, `${visuals.length} klip...`);
  }

  applyFilterAndAdjustToAllClips(sourceLayer) {
    if (!sourceLayer) return;
    let count = 0;
    this.mutateProject(() => {
      count = TimelineEngine.applyFilterAndAdjustToAll(this.project, sourceLayer);
    });
    this.showToast(count > 0 ? `Applied filter & look to ${count} other clip(s)` : 'No other visual clips on timeline');
  }

  applyPipPreset(presetId) {
    const layer = this.getSelectedLayer();
    if (!layer || layer.type === 'audio' || layer.type === 'group') {
      return this.showToast('Select a video, image, text, or shape layer first');
    }
    const preset = PIP_LAYOUT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    this.mutateProject(() => {
      const pw = this.project.width || 1280;
      const ph = this.project.height || 720;
      layer.transform.x = preset.x !== undefined ? preset.x : Math.round((preset.xNorm || 0) * pw);
      layer.transform.y = preset.y !== undefined ? preset.y : Math.round((preset.yNorm || 0) * ph);
      layer.transform.scaleX = preset.scale ?? 1;
      layer.transform.scaleY = preset.scale ?? 1;
      if (preset.crop) layer.crop = { ...preset.crop };
      if (preset.mask) layer.mask = { ...preset.mask };
      else if (preset.id === 'full') layer.mask = { type: 'none', scaleX: 0.85, scaleY: 0.85, offsetX: 0, offsetY: 0, rotation: 0, feather: 0.05, invert: false };
    });
    this.showToast(`Applied layout: ${preset.label}`);
  }

  synthesizeTtsForLayer(text, voiceStyle = 'natural') {
    const clean = String(text || '').trim();
    if (!clean) return this.showToast('Enter some text before generating voice');
    if (!window.AndroidBridge?.synthesizeTts) {
      this.ttsStatusText = 'Android native TTS unavailable in desktop browser';
      this.panels.renderTtsCapsPanel();
      return this.showToast(this.ttsStatusText);
    }
    this.pause();
    this.importIntent = 'audio_at_playhead';
    this.ttsStatusText = 'Synthesizing TTS speech (.wav)...';
    this.panels.renderTtsCapsPanel();
    window.AndroidBridge.synthesizeTts(clean, voiceStyle);
  }

  async autoDetectBeatsForLayer(layer, sensitivity = 0.55) {
    if (!layer || (layer.type !== 'audio' && layer.type !== 'video') || !layer.mediaId) {
      return this.showToast('Select an Audio or Video clip with sound first');
    }
    const mediaItem = this.mediaMap.get(layer.mediaId);
    if (!mediaItem) return this.showToast('Media source missing');
    await this.taskQueue.enqueue('Mendeteksi Beat Audio', async (report) => {
      report(18, `Membaca PCM: ${mediaItem.name || layer.name}`);
      const beats = await this.audioEngine.detectBeatsForLayer(layer, mediaItem, this.project.fps || 30, sensitivity);
      report(88, beats?.length ? `${beats.length} beat ditemukan` : 'Selesai');
      if (!beats || beats.length === 0) {
        this.showToast('No strong beat peaks detected');
        return;
      }
      this.mutateProject(() => {
        const merged = new Set([...(this.project.beatMarkers || []), ...beats]);
        this.project.beatMarkers = [...merged].sort((a, b) => a - b);
      });
      this.showToast(`Added ${beats.length} auto beat markers`);
    }, layer.name || 'Audio');
  }

  async autoDetectBeatsFirstAvailable(sensitivity = 0.55) {
    const sel = this.getSelectedLayer();
    const target = (sel && (sel.type === 'audio' || sel.type === 'video') && sel.mediaId)
      ? sel
      : (this.project?.layers || []).find((l) => l.type === 'audio' && l.mediaId)
        || (this.project?.layers || []).find((l) => l.type === 'video' && l.mediaId);
    if (!target) {
      this.showToast('Tambahkan Audio atau Video bersuara ke timeline untuk deteksi beat otomatis');
      return false;
    }
    await this.autoDetectBeatsForLayer(target, sensitivity);
    return true;
  }

  async populateAutoBeatCaptionsSrt() {
    await this.taskQueue.enqueue('Sinkronisasi Auto Caption', async (report) => {
      const fps = Math.max(1, this.project.fps || 30);
      let beats = [...(this.project.beatMarkers || [])].sort((a, b) => a - b);
      if (beats.length < 2) {
        report(22, 'Menganalisis puncak beat...');
        const sndLayer = this.project.layers.find((l) => (l.type === 'audio' || l.type === 'video') && l.mediaId);
        if (sndLayer) {
          const mediaItem = this.mediaMap.get(sndLayer.mediaId);
          if (mediaItem) {
            const detected = await this.audioEngine.detectBeatsForLayer(sndLayer, mediaItem, fps, this.panels.beatSensitivity || 0.55);
            if (detected?.length >= 2) {
              beats = detected;
              this.mutateProject(() => {
                const merged = new Set([...(this.project.beatMarkers || []), ...detected]);
                this.project.beatMarkers = [...merged].sort((a, b) => a - b);
              });
            }
          }
        }
      }

      report(68, 'Menyusun blok subtitle...');
      const fmtSrt = (frame) => {
        const msTotal = Math.max(0, Math.round((frame / fps) * 1000));
        const h = Math.floor(msTotal / 3600000);
        const m = Math.floor((msTotal % 3600000) / 60000);
        const s = Math.floor((msTotal % 60000) / 1000);
        const ms = msTotal % 1000;
        const pad = (n, len = 2) => String(n).padStart(len, '0');
        return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
      };

      const cues = [];
      if (beats.length >= 2) {
        const step = beats.length > 16 ? 2 : 1;
        for (let i = 0; i < beats.length; i += step) {
          const sf = beats[i];
          const nextF = beats[Math.min(beats.length - 1, i + step)];
          const ef = Math.max(sf + Math.round(fps * 0.6), Math.min(sf + Math.round(fps * 2.2), nextF > sf ? nextF - 2 : sf + fps));
          cues.push({ sf, ef, text: `Beat Caption ${cues.length + 1}` });
        }
      } else {
        const visuals = TimelineEngine.getMainTrackClips(this.project);
        if (visuals.length > 0) {
          visuals.forEach((v, idx) => {
            cues.push({ sf: v.startFrame, ef: Math.max(v.startFrame + 15, v.endFrame - 2), text: `${v.name || `Scene ${idx + 1}`}` });
          });
        } else {
          const total = Math.max(fps * 2, this.project.durationFrames || fps * 6);
          const step = Math.round(fps * 2);
          for (let f = 0; f < total && cues.length < 12; f += step) {
            cues.push({ sf: f, ef: Math.min(total, f + step - 2), text: `Caption ${cues.length + 1}` });
          }
        }
      }

      const srtText = cues
        .slice(0, 24)
        .map((c, idx) => `${idx + 1}\n${fmtSrt(c.sf)} --> ${fmtSrt(c.ef)}\n${c.text}`)
        .join('\n\n');
      const box = document.getElementById('txtBatchCaptions');
      if (box) box.value = srtText;
      report(100, `${Math.min(24, cues.length)} blok siap`);
      this.showToast(`Auto-generated ${Math.min(24, cues.length)} synced caption cues — edit text or tap Generate Captions`);
    }, 'Menyiapkan caption...');
  }

  toggleLiveSpeechCaptions() {
    if (!window.AndroidBridge?.startSpeechCaptions) {
      return this.showToast('Live SpeechRecognizer membutuhkan APK Android Native');
    }
    if (this._speechListening) {
      window.AndroidBridge.stopSpeechCaptions?.();
      this._speechListening = false;
      this._speechStartMs = 0;
      const btn = document.getElementById('btnLiveSpeechCaption');
      if (btn) {
        btn.classList.remove('btn-danger');
        btn.classList.add('btn-outline-success');
        btn.innerHTML = '<i class="bi bi-mic-fill me-1"></i>Dikte Suara';
      }
      document.getElementById('speechCaptionStatusRow')?.classList.add('d-none');
      return;
    }
    window.AndroidBridge.startSpeechCaptions('id-ID');
  }

  async populateVadAutoCaptionsSrt() {
    const sel = this.getSelectedLayer();
    const sndLayer = (sel && (sel.type === 'audio' || sel.type === 'video') && sel.mediaId)
      ? sel
      : (this.project.layers || []).find((l) => (l.type === 'audio' || l.type === 'video') && l.mediaId);
    if (!sndLayer) {
      return this.showToast('Tambahkan klip Video atau Audio dengan dialog terlebih dahulu');
    }
    const mediaItem = this.mediaMap.get(sndLayer.mediaId);
    if (!mediaItem) {
      return this.showToast('Media sumber tidak ditemukan');
    }

    await this.taskQueue.enqueue('Deteksi Segmen Dialog (VAD)', async (report) => {
      report(25, 'Memindai energi vokal native...');
      const regions = await this.audioEngine.detectSpeechRegionsNative(mediaItem);
      if (!regions || regions.length === 0) {
        report(100, 'Tidak ada segmen suara');
        this.showToast('Tidak terdeteksi segmen suara jelas pada klip ini');
        return;
      }
      report(70, `Menyusun ${regions.length} segmen ke .SRT...`);
      const fps = Math.max(1, this.project.fps || 30);
      const speed = Math.max(0.1, sndLayer.speed || 1);
      const trimStartSec = (sndLayer.trimStartFrame || 0) / fps;
      const layerStartSec = (sndLayer.startFrame || 0) / fps;
      const layerEndSec = (sndLayer.endFrame || 0) / fps;

      const box = document.getElementById('txtBatchCaptions');
      const existingPlainLines = (box?.value || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !/^\d+$/.test(l) && !/-->/.test(l));

      const fmtSrtSec = (secVal) => {
        const msTotal = Math.max(0, Math.round(secVal * 1000));
        const h = Math.floor(msTotal / 3600000);
        const m = Math.floor((msTotal % 3600000) / 60000);
        const s = Math.floor((msTotal % 60000) / 1000);
        const ms = msTotal % 1000;
        const p = (n, l = 2) => String(n).padStart(l, '0');
        return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
      };

      const cues = [];
      for (const seg of regions) {
        const tlStart = layerStartSec + (seg.startSec - trimStartSec) / speed;
        const tlEnd = layerStartSec + (seg.endSec - trimStartSec) / speed;
        if (tlEnd <= layerStartSec || tlStart >= layerEndSec) continue;
        const clampedStart = Math.max(layerStartSec, tlStart);
        const clampedEnd = Math.min(layerEndSec, Math.max(clampedStart + 0.35, tlEnd));
        const lineText = existingPlainLines[cues.length] || `[Dialog ${cues.length + 1}]`;
        cues.push({ startSec: clampedStart, endSec: clampedEnd, text: lineText });
      }

      if (cues.length === 0) {
        report(100, 'Di luar rentang trim');
        this.showToast('Segmen suara berada di luar rentang trim klip aktif');
        return;
      }

      const srtText = cues
        .map((c, idx) => `${idx + 1}\n${fmtSrtSec(c.startSec)} --> ${fmtSrtSec(c.endSec)}\n${c.text}`)
        .join('\n\n');
      if (box) box.value = srtText;
      report(100, `${cues.length} segmen dialog siap`);
      this.showToast(`${cues.length} slot dialog VAD tersinkron — edit teks atau gunakan Dikte Suara`);
    }, sndLayer.name || 'Audio');
  }

  async applyAutoEditTemplate(templateId) {
    const visuals = this.mediaItems.filter((m) => m.type === 'video' || m.type === 'image');
    if (visuals.length === 0) {
      this.showToast('Import at least 1 video or photo first');
      return;
    }
    await this.taskQueue.enqueue('Menerapkan Template Auto-Edit', async (report) => {
      report(30, 'Menyusun klip & kamera 3D...');
      let count = 0;
      this.mutateProject(() => {
        count = TimelineEngine.autoEditArrangeClips(this.project, this.mediaItems, templateId);
        const firstVis = this.project.layers.find((l) => l.type !== 'audio');
        this.selectedLayerId = firstVis ? firstVis.id : null;
        this.selectedLayerIds = this.selectedLayerId ? new Set([this.selectedLayerId]) : new Set();
      });
      this.hideOpenSheets();
      report(72, 'Sinkronisasi frame & beat...');
      await this.seekToFrame(0);
      report(100, 'Auto-Edit selesai');
      this.showToast(`Auto-edited ${count} clip(s) with 3D camera & beats`);
    }, 'Menyiapkan template...');
  }

  async importSrtOrGenerateCaptions(rawText, secPerLine = 2.0, styleId = 'minimalCaption') {
    const cues = parseSrtOrLyrics(rawText, this.project.fps || 30, this.currentFrame, secPerLine);
    if (!cues || cues.length === 0) {
      return this.showToast('Paste .SRT blocks or lyrics lines first');
    }
    const tpl = resolveTextTemplate(styleId || 'minimalCaption');
    if (tpl?.textProps?.fontFamily) {
      this.ensureCanvasFontLoaded?.(tpl.textProps.fontFamily, tpl.textProps.fontWeight, tpl.textProps.italic);
    }
    const runBuild = (report = null) => {
      let lastId = null;
      this.mutateProject(() => {
        for (let i = 0; i < cues.length; i++) {
          const cue = cues[i];
          if (report && i % 3 === 0) {
            report(20 + Math.round((i / cues.length) * 70), `Menyusun subtitle ${i + 1}/${cues.length}...`);
          }
          const layer = TimelineEngine.createTextLayer(this.project, cue.startFrame);
          layer.name = `Sub: ${cue.text.slice(0, 14)}`;
          layer.startFrame = cue.startFrame;
          layer.endFrame = cue.endFrame;
          layer.transform.y = Math.round((this.project.height || 720) * 0.34);
          if (tpl?.textProps) {
            Object.assign(layer.textProps, tpl.textProps, {
              text: cue.text,
              margin: { ...(tpl.textProps.margin || { top: 8, right: 18, bottom: 8, left: 18 }) }
            });
            layer.textTemplateId = tpl.id;
          } else {
            layer.textProps.text = cue.text;
          }
          TimelineEngine.addLayer(this.project, layer);
          lastId = layer.id;
        }
        if (lastId) {
          this.selectedLayerId = lastId;
          this.selectedLayerIds = new Set([lastId]);
        }
      });
    };
    if (cues.length >= 4) {
      await this.taskQueue.enqueue('Membuat Subtitle Batch', async (report) => {
        report(15, `Memproses ${cues.length} baris teks...`);
        runBuild(report);
        report(100, 'Subtitle siap');
      }, `${cues.length} caption...`);
    } else {
      runBuild(null);
    }
    bootstrap.Modal.getInstance(document.getElementById('modalCaptions'))?.hide();
    this.showToast(`Generated ${cues.length} timed caption clip(s) (splittable)`);
  }

  async openCutoutBrushForSelected() {
    const layer = this.getSelectedLayer();
    if (!layer || (layer.type !== 'video' && layer.type !== 'image')) {
      return this.showToast('Select a Video or Image layer to cut out');
    }
    this.pause();
    await this.taskQueue.enqueue('Menyiapkan Cutout Brush', async (report) => {
      report(30, 'Mencari frame video...');
      await this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, true);
      report(68, 'Menangkap resolusi penuh...');
      const captured = await this.renderer.captureSourceLayerPng(this.project, this.currentFrame, this.mediaMap, layer.id);
      if (!captured || !captured.dataUrl) {
        this.showToast('Could not capture layer frame for cutout');
        return;
      }
      report(90, 'Memuat kanvas brush...');
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const modalEl = document.getElementById('modalDraw');
          const canvas = document.getElementById('drawPadCanvas');
          if (!modalEl || !canvas) { resolve(); return; }
          const maxSide = 760;
          const scale = Math.min(1, maxSide / Math.max(1, img.width, img.height));
          canvas.width = Math.max(120, Math.round(img.width * scale));
          canvas.height = Math.max(120, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          const srcCopy = document.createElement('canvas');
          srcCopy.width = canvas.width;
          srcCopy.height = canvas.height;
          srcCopy.getContext('2d').drawImage(canvas, 0, 0);

          this._drawMode = 'cutout';
          this._cutoutTargetLayerId = layer.id;
          this._cutoutSourceCanvas = srcCopy;
          this._drawUndoStack = [];
          this._drawEraser = true;

          const dmIcon = document.getElementById('drawModalIcon');
          if (dmIcon) dmIcon.className = 'bi bi-scissors me-2 text-warning';
          const dmTitle = document.getElementById('drawModalTitleText');
          if (dmTitle) dmTitle.textContent = 'Cutout';
          document.getElementById('drawColorsRow')?.classList.add('d-none');
          document.getElementById('drawCutoutHint')?.classList.remove('d-none');
          const btnSaveDraw = document.getElementById('btnSaveDrawText');
          if (btnSaveDraw) btnSaveDraw.textContent = 'Apply Cutout to Clip';
          const eraserBtn = document.getElementById('btnDrawEraser');
          eraserBtn?.classList.add('btn-info', 'text-dark');

          bootstrap.Modal.getOrCreateInstance(modalEl).show();
          resolve();
        };
        img.onerror = () => resolve();
        img.src = captured.dataUrl;
      });
      report(100, 'Siap');
    }, 'Menyiapkan kanvas...');
  }

  openDrawModal() {
    this.pause();
    const modalEl = document.getElementById('modalDraw');
    if (!modalEl) return;
    this._drawMode = 'doodle';
    this._cutoutTargetLayerId = null;
    this._cutoutSourceCanvas = null;
    const dmIcon = document.getElementById('drawModalIcon');
    if (dmIcon) dmIcon.className = 'bi bi-brush me-2 text-info';
    const dmTitle = document.getElementById('drawModalTitleText');
    if (dmTitle) dmTitle.textContent = 'Draw';
    document.getElementById('drawColorsRow')?.classList.remove('d-none');
    document.getElementById('drawCutoutHint')?.classList.add('d-none');
    const btnSaveDraw = document.getElementById('btnSaveDrawText');
    if (btnSaveDraw) btnSaveDraw.textContent = 'Add Doodle to Timeline';

    const canvas = document.getElementById('drawPadCanvas');
    if (!canvas) return;
    const targetW = Math.min(960, Math.max(360, this.project.width || 720));
    const targetH = Math.max(240, Math.round(targetW * ((this.project.height || 720) / (this.project.width || 1280))));
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, targetW, targetH);
    this._drawUndoStack = [];
    this._drawCurrentColor = document.getElementById('drawCustomColor')?.value || '#A3FF12';
    this._drawEraser = false;
    document.getElementById('btnDrawEraser')?.classList.remove('active', 'btn-info', 'text-dark');
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  renderTaskQueueHud(snap) {
    const hud = document.getElementById('taskQueueHud');
    if (!hud) return;
    if (!snap || !snap.active) {
      hud.classList.add('d-none');
      return;
    }
    hud.classList.remove('d-none');
    const pct = Math.max(0, Math.min(100, Number(snap.progress) || 0));
    const pctEl = document.getElementById('lblTaskQueuePct');
    const ringEl = document.getElementById('taskQueueRingProgress');
    const titleEl = document.getElementById('lblTaskQueueTitle');
    const detailEl = document.getElementById('lblTaskQueueDetail');
    const badgeEl = document.getElementById('badgeTaskQueueCount');
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (ringEl) {
      const circ = 87.96;
      ringEl.style.strokeDashoffset = String((circ * (1 - pct / 100)).toFixed(2));
    }
    if (titleEl) titleEl.textContent = snap.label || 'Memproses...';
    if (detailEl) detailEl.textContent = snap.detail || 'Menjalankan tugas...';
    if (badgeEl) {
      const qCount = Number(snap.pendingCount) || 0;
      badgeEl.classList.toggle('d-none', qCount <= 0);
      if (qCount > 0) badgeEl.textContent = `+${qCount}`;
    }
  }

  renderBottomToolbar() {
    const container = document.getElementById('bottomNavScroll');
    if (!container) return;
    const layer = this.getSelectedLayer();

    if (!container._scrollPreserverBound) {
      container._scrollPreserverBound = true;
      container.addEventListener('scroll', () => {
        if (this._bottomNavModeKey) {
          this._bottomNavScrollByMode.set(this._bottomNavModeKey, container.scrollLeft || 0);
        }
      }, { passive: true });
    }
    const prevModeKey = this._bottomNavModeKey;
    const nextModeKey = layer ? `layer:${layer.type}` : 'root';
    const modeChanged = Boolean(prevModeKey && prevModeKey !== nextModeKey);
    if (prevModeKey) {
      this._bottomNavScrollByMode.set(prevModeKey, container.scrollLeft || 0);
    }
    const restoreScrollLeft = this._bottomNavScrollByMode.get(nextModeKey) || 0;
    this._bottomNavModeKey = nextModeKey;

    const makeBtn = (icon, label, onClick, extraCls = '') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn mf-nav-btn ${extraCls}`.trim();
      btn.innerHTML = `<i class="bi ${icon}"></i><span>${label}</span>`;
      btn.onclick = (ev) => {
        this._pendingTriggerButtonLabel = label;
        try {
          onClick?.(ev);
        } finally {
          queueMicrotask(() => {
            if (this._pendingTriggerButtonLabel === label) {
              this._pendingTriggerButtonLabel = null;
            }
          });
        }
      };
      return btn;
    };

    container.innerHTML = '';

    const canTransitions = this.canUseTransitions();
    if (!layer) {
      // CapCut ROOT TOOLBAR (when no clip is selected) — Edit Clips removed cleanly
      const rootItems = [
        ['bi-collection-play', 'Media', () => { this.mediaPickerContext = null; this.openSheet('sheetMedia'); }],
        ['bi-images text-info', 'Stok Media', () => this.openSheet('sheetStockMedia')],
        ['bi-music-note-beamed text-warning', 'Audio', () => this.openSheet('sheetAudioTools', null, 'music')],
        ['bi-fonts text-primary', 'Text', () => {
          this.mutateProject(() => {
            const t = TimelineEngine.createTextLayer(this.project, this.currentFrame);
            TimelineEngine.addLayer(this.project, t);
            this.selectedLayerId = t.id;
          });
          this.openSheet('sheetTextKeyframe');
        }],
        ['bi-emoji-smile text-warning', 'Stickers', () => this.openSheet('sheetStickers', null, 'stickers')],
        ['bi-bookmark-star-fill text-warning', 'Preset', () => this.openSheet('sheetPresets')],
        ['bi-badge-cc text-info', 'Captions', () => bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCaptions')).show()],
        ...(canTransitions ? [['bi-intersect text-info', 'Transitions', () => this.openTransitionsSheet()]] : []),
        ['bi-brush text-info', 'Draw', () => this.openDrawModal()],
        ['bi-stars text-info', 'Effects', () => this.openSheet('sheetEffects')],
        ['bi-palette-fill text-success', 'Filters', () => this.openSheet('sheetFilters')],
        ['bi-layers-half text-success', 'Overlay', () => this.triggerDeviceAnyMediaPick('overlay_at_playhead')],
        ['bi-sliders2-vertical text-warning', 'Adj Layer', () => {
          this.mutateProject(() => {
            const adj = TimelineEngine.createAdjustmentLayer(this.project, this.currentFrame);
            TimelineEngine.addLayer(this.project, adj);
            TimelineEngine.normalizeTrackZOrder(this.project);
            this.selectedLayerId = adj.id;
          });
          this.openSheet('sheetAdjust', null, 'adjust');
        }],
        ['bi-pentagon text-warning', 'Shapes', () => this.openSheet('sheetAddLayer')],
        ['bi-bookmark-plus text-success', 'Marker', () => this.toggleMarkerAtPlayhead()],
        ['bi-music-note-list text-warning', 'Beat', () => this.toggleBeatAtPlayhead()],
        ['bi-aspect-ratio', 'Canvas', () => this.openSheet('sheetRatio')],
        ['bi-badge-3d text-info', '3D Cam', () => {
          if (!this.viewport3D.enabled) this.toggleViewport3D();
          this.openSheet('sheetCamera');
        }],
        ['bi-snow2 text-info', 'Environment', () => {
          const envLayer = this.project.layers.find((l) => l.type === 'environment');
          if (envLayer) {
            this.selectLayer(envLayer.id);
            if (!this.viewport3D.enabled) this.setViewport3DEnabled(true);
            this.openSheet('sheetEnvironment');
          } else {
            this.addEnvironmentLayerAndOpen('spheres');
          }
        }],
        ['bi-lightbulb-fill text-warning', 'Lampu 3D', () => {
          const ltLayer = this.project.layers.find((l) => l.type === 'light3d');
          if (ltLayer) {
            this.selectLayer(ltLayer.id);
            if (!this.viewport3D.enabled) this.setViewport3DEnabled(true);
            this.openSheet('sheetLight3D');
          } else {
            this.addLight3DLayerAndOpen('spot');
          }
        }],
        ['bi-box-seam text-info', 'Model 3D', () => {
          this.openSheet('sheetModel3D');
        }]
      ];
      rootItems.forEach(([ic, lbl, fn]) => container.appendChild(makeBtn(ic, lbl, fn)));
      container.scrollLeft = restoreScrollLeft;
      return;
    }

    // CapCut CONTEXTUAL CLIP TOOLBAR (sticky Back '<' + tools matching selected layer type)
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'mf-nav-back-btn';
    backBtn.title = 'Back to Root Menu';
    backBtn.innerHTML = `<i class="bi bi-chevron-left fs-6"></i><span>Back</span>`;
    backBtn.onclick = () => this.selectLayer(null);
    container.appendChild(backBtn);

    const clipItemAnim = ['bi-film text-info', 'Animation', () => this.openSheet('sheetKeyframes')];
    const textItemAnim = ['bi-type text-primary', 'Animation', () => this.openSheet('sheetKeyframes')];
    const commonAnim = ['bi-diamond-half text-info', 'Animation', () => this.openSheet('sheetKeyframes')];
    const manualKfCount = KeyframeEngine.getManualKeyframeFrames(layer).length;
    const canEaseCurve = manualKfCount >= 2;
    const commonEaseCurve = [
      'bi-bezier2 text-info',
      'Ease Curva',
      () => {
        if (KeyframeEngine.getManualKeyframeFrames(layer).length < 2) {
          this.showToast('Minimal 2 keyframe manual untuk membuka Ease Curva Editor');
          return;
        }
        this.openSheet('sheetEaseCurve');
      },
      '',
      !canEaseCurve,
      'btnNavEaseCurve'
    ];
    const clipTransition = ['bi-intersect text-info', 'Transisi', () => this.openTransitionsSheet({ layerId: layer.id })];
    const commonDup = ['bi-copy', 'Duplicate', () => this.duplicateSelectedLayer()];
    const commonSavePreset = ['bi-bookmark-plus-fill text-warning', 'Preset', () => this.openSheet('sheetPresets')];
    const commonDel = ['bi-trash', 'Delete', () => this.deleteSelectedLayer(), 'mf-nav-danger'];
    const commonRippleDel = ['bi-backspace', 'Ripple Del', () => this.rippleDeleteSelectedLayer(), 'mf-nav-danger'];
    const commonCopyStyle = ['bi-eyedropper text-info', 'Copy FX', () => this.copySelectedStyle()];
    const commonPasteStyle = this.copiedClipStyle ? ['bi-clipboard-check text-warning', 'Paste FX', () => this.pasteStyleToSelected()] : null;

    let ctxItems = [];
    const mainCount = TimelineEngine.getMainTrackClips(this.project).length;
    const trackToggleBtn = [
      'bi-layers-half text-info',
      layer.trackRole === 'main' ? 'Overlay' : 'Main Track',
      () => this.switchSelectedTrackRole(layer.trackRole === 'main' ? 'overlay' : 'main')
    ];
    const reorderBtns = (layer.trackRole === 'main' && mainCount > 1)
      ? [
          ['bi-arrow-left-square text-light', 'Move Left', () => this.moveSelectedMainClip(-1)],
          ['bi-arrow-right-square text-light', 'Move Right', () => this.moveSelectedMainClip(1)]
        ]
      : [];

    if (layer.type === 'video') {
      ctxItems = [
        ['bi-speedometer2 text-info', 'Speed', () => this.openSheet('sheetClipTools', null, 'clip', 'Speed & Clip')],
        ['bi-palette-fill text-warning', 'Color Grading', () => this.openSheet('sheetClipTools', null, 'grading', 'Color Grading')],
        ['bi-bounding-box text-info', 'Transform', () => this.openSheet('sheetClipTools', null, 'transform', 'Transform')],
        ['bi-volume-up', 'Volume/FX', () => this.openSheet('sheetClipTools', null, 'clip', 'Volume & Clip')],
        ['bi-music-note-beamed text-warning', 'Pisah Audio', () => this.detachAudioFromSelected()],
        clipItemAnim,
        commonEaseCurve,
        ...(canTransitions ? [clipTransition] : []),
        trackToggleBtn,
        ...reorderBtns,
        ['bi-stars text-info', 'Effects', () => this.openSheet('sheetEffects')],
        ['bi-palette-fill text-success', 'Filters', () => this.openSheet('sheetFilters')],
        ['bi-sliders2', 'Adjust', () => this.openSheet('sheetAdjust', null, 'adjust')],
        ['bi-scissors text-warning', 'Cutout', () => this.openCutoutBrushForSelected()],
        ['bi-person-bounding-box text-success', 'Remove BG', () => this.openSheet('sheetAdjust', null, 'chroma')],
        ['bi-pip text-info', 'PIP/Split', () => this.openSheet('sheetMask')],
        ['bi-crop text-warning', 'Crop/Rot', () => this.openSheet('sheetMask')],
        ['bi-camera-reels text-info', 'Stabilize', () => this.openStabilizerUI(layer.id)],
        ['bi-snow text-info', 'Freeze', () => this.freezeSelectedFrame()],
        ['bi-crosshair text-warning', 'Track 3D', () => this.openTrackerUI(layer.id)],
        ['bi-circle-half', 'Mask/Crop', () => this.openSheet('sheetMask')],
        commonCopyStyle,
        ...(commonPasteStyle ? [commonPasteStyle] : []),
        ['bi-arrow-left-right', 'Replace', () => this.replaceSelectedClip()],
        ['bi-arrow-counterclockwise', 'Reverse', () => {
          this.mutateProject(() => { layer.reversed = !layer.reversed; });
          this.showToast(layer.reversed ? 'Clip Reversed' : 'Reverse Off');
        }],
        commonSavePreset,
        commonDup,
        commonRippleDel,
        commonDel
      ];
    } else if (layer.type === 'image') {
      ctxItems = [
        ['bi-palette-fill text-warning', 'Color Grading', () => this.openSheet('sheetClipTools', null, 'grading', 'Color Grading')],
        ['bi-bounding-box text-info', 'Transform', () => this.openSheet('sheetClipTools', null, 'transform', 'Transform')],
        ['bi-sliders2 text-success', 'Edit Image', () => this.openSheet('sheetClipTools', null, 'clip', 'Edit Image')],
        clipItemAnim,
        commonEaseCurve,
        ...(canTransitions ? [clipTransition] : []),
        trackToggleBtn,
        ...reorderBtns,
        ['bi-stars text-info', 'Effects', () => this.openSheet('sheetEffects')],
        ['bi-palette-fill text-success', 'Filters', () => this.openSheet('sheetFilters')],
        ['bi-sliders2', 'Adjust', () => this.openSheet('sheetAdjust', null, 'adjust')],
        ['bi-scissors text-warning', 'Cutout', () => this.openCutoutBrushForSelected()],
        ['bi-person-bounding-box text-success', 'Remove BG', () => this.openSheet('sheetAdjust', null, 'chroma')],
        ['bi-pip text-info', 'PIP/Split', () => this.openSheet('sheetMask')],
        ['bi-crop text-warning', 'Crop/Rot', () => this.openSheet('sheetMask')],
        ['bi-snow text-info', 'Freeze', () => this.freezeSelectedFrame()],
        ['bi-circle-half', 'Mask/Crop', () => this.openSheet('sheetMask')],
        commonCopyStyle,
        ...(commonPasteStyle ? [commonPasteStyle] : []),
        ['bi-arrow-left-right', 'Replace', () => this.replaceSelectedClip()],
        commonSavePreset,
        commonDup,
        commonRippleDel,
        commonDel
      ];
    } else if (layer.type === 'text') {
      const settNavBtn = [
        'bi-sliders text-info',
        'Edit Text',
        () => {
          this.openSheet('sheetTextKeyframe');
        },
        '',
        false,
        'btnTextSett'
      ];
      ctxItems = [
        settNavBtn,
        ['bi-card-heading text-warning', 'Templates', () => this.openSheet('sheetTextTemplates')],
        textItemAnim,
        commonEaseCurve,
        ['bi-megaphone text-info', 'TTS/Caps', () => this.openSheet('sheetTtsCaps')],
        ['bi-chat-square-text', 'Bubble', () => this.openSheet('sheetBubble')],
        ['bi-stars text-info', 'Effects', () => this.openSheet('sheetEffects')],
        ['bi-crosshair text-warning', 'Track 3D', () => this.openTrackerUI()],
        ['bi-sliders2', 'Adjust/FX', () => this.openSheet('sheetAdjust', null, 'adjust')],
        ['bi-circle-half', 'Mask/Crop', () => this.openSheet('sheetMask')],
        commonSavePreset,
        commonDup,
        commonDel
      ];
    } else if (layer.type === 'shape') {
      ctxItems = [
        ['bi-palette2 text-warning', 'Style', () => this.openSheet('sheetShapeStyle')],
        commonAnim,
        commonEaseCurve,
        ['bi-stars text-info', 'Effects', () => this.openSheet('sheetEffects')],
        ['bi-crosshair text-warning', 'Track 3D', () => this.openTrackerUI()],
        ['bi-sliders2', 'Adjust/FX', () => this.openSheet('sheetAdjust', null, 'adjust')],
        ['bi-circle-half', 'Mask/Crop', () => this.openSheet('sheetMask')],
        commonSavePreset,
        commonDup,
        commonDel
      ];
    } else if (layer.type === 'audio') {
      ctxItems = [
        ['bi-volume-up text-warning', 'Volume', () => this.openSheet('sheetClipTools', null, 'volume')],
        ['bi-graph-up text-info', 'Fade', () => this.openSheet('sheetClipTools', null, 'fade')],
        ['bi-soundwave text-info', 'Voice FX', () => this.openSheet('sheetClipTools', null, 'voicefx')],
        ['bi-speedometer2 text-info', 'Speed', () => this.openSheet('sheetClipTools', null, 'speed')],
        ['bi-stars text-success', 'Clean', () => this.openSheet('sheetClipTools', null, 'clean')],
        ['bi-sliders text-info', 'Pitch/EQ', () => this.openSheet('sheetClipTools', null, 'dsp')],
        ['bi-music-note-list text-warning', 'Beat', () => this.openSheet('sheetClipTools', null, 'beat')],
        commonEaseCurve,
        ['bi-bookmark-plus text-success', 'Marker', () => this.toggleMarkerAtPlayhead()],
        ['bi-arrow-counterclockwise', 'Reverse', () => {
          this.mutateProject(() => { layer.reversed = !layer.reversed; });
          this.showToast(layer.reversed ? 'Audio Reversed' : 'Reverse Off');
        }],
        ['bi-arrow-left-right', 'Replace', () => this.replaceSelectedClip()],
        commonSavePreset,
        commonDup,
        commonRippleDel,
        commonDel
      ];
    } else if (layer.type === 'adjustment') {
      ctxItems = [
        ['bi-stars text-info', 'Effects', () => this.openSheet('sheetEffects')],
        ['bi-palette-fill text-success', 'Filters', () => this.openSheet('sheetFilters')],
        ['bi-sliders2 text-warning', 'Adjust/HSL', () => this.openSheet('sheetAdjust', null, 'adjust')],
        ['bi-circle-half', 'Mask/Crop', () => this.openSheet('sheetMask')],
        commonAnim,
        commonEaseCurve,
        commonCopyStyle,
        ...(commonPasteStyle ? [commonPasteStyle] : []),
        commonSavePreset,
        commonDup,
        commonDel
      ];
    } else if (layer.type === 'environment') {
      ctxItems = [
        ['bi-sliders2 text-info', 'Atur Environment', () => this.openSheet('sheetEnvironment'), '', false, 'btnEnvConfigure'],
        commonSavePreset,
        commonDel
      ];
    } else if (layer.type === 'light3d') {
      ctxItems = [
        ['bi-lightbulb-fill text-warning', 'Atur Lampu 3D', () => this.openSheet('sheetLight3D'), '', false, 'btnLight3DConfigure'],
        commonAnim,
        commonEaseCurve,
        commonSavePreset,
        commonDup,
        commonDel
      ];
    } else if (layer.type === 'model3d') {
      ctxItems = [
        ['bi-box-seam text-info', 'Atur Model 3D', () => this.openSheet('sheetModel3D'), '', false, 'btnModel3DConfigure'],
        commonAnim,
        commonEaseCurve,
        ['bi-stars text-info', 'Effects', () => this.openSheet('sheetEffects')],
        commonSavePreset,
        commonDup,
        commonDel
      ];
    } else {
      ctxItems = [
        ['bi-diagram-2 text-warning', 'Ungroup', () => {
          this.mutateProject(() => TimelineEngine.ungroupChildren(this.project, layer.id));
          this.showToast('Group children ungrouped');
        }],
        commonAnim,
        commonEaseCurve,
        commonSavePreset,
        commonDup,
        commonDel
      ];
    }

    ctxItems.forEach((args) => {
      const [icon, label, onClick, extraCls = '', isDisabled = false, btnId = ''] = args;
      const btn = makeBtn(icon, label, onClick, extraCls);
      if (btnId) btn.id = btnId;
      if (isDisabled) btn.disabled = true;
      if (btnId === 'btnNavEaseCurve') {
        btn.title = canEaseCurve
          ? `Ease Curva Editor (${manualKfCount} keyframe manual)`
          : 'Minimal 2 keyframe manual (tombol ◆ di kiri Play) untuk aktif';
      }
      container.appendChild(btn);
    });
    container.scrollLeft = restoreScrollLeft;
    if (modeChanged) GsapMotionEngine.animateUiToolbarSwap(container);
  }

  openStabilizerUI(layerId = null) {
    if (layerId) this.selectedLayerId = layerId;
    this.openSheet('sheetClipTools', null, null, 'Stabilize');
    setTimeout(() => {
      document.getElementById('videoStabilizerCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }

  async runVideoStabilizer(layerId, level = 'recommended') {
    const layer = this.project.layers.find((l) => l.id === layerId);
    if (!layer || layer.type !== 'video') return this.showToast('Select a video layer first');
    this.pause();

    return this.taskQueue.enqueue('Stabilisasi Video', async (report) => {
      this.stabilizerState.isStabilizing = true;
      this.stabilizerState.targetLayerId = layer.id;
      this.stabilizerState.level = level;
      this.stabilizerState.progressPct = 0;
      this.stabilizerState.progressDetail = 'Scanning video frames...';
      this.panels.renderClipToolsPanel();

      const prevStab = layer.stabilizer ? JSON.parse(JSON.stringify(layer.stabilizer)) : null;
      const startedAt = performance.now();
      try {
        const result = await this.stabilizerEngine.analyzeAndStabilize({
          project: this.project,
          videoLayer: layer,
          mediaMap: this.mediaMap,
          level,
          strength: this.stabilizerState.strength,
          smoothing: this.stabilizerState.smoothing,
          autoCrop: this.stabilizerState.autoCrop !== false,
          rollingShutterFix: this.stabilizerState.rollingShutterFix !== false,
          onProgress: (pct, cur, total, usedProxy, engine) => {
            this.stabilizerState.progressPct = pct;
            const elapsedSec = (performance.now() - startedAt) / 1000;
            const etaSec = cur > 3 ? Math.max(0, Math.round((elapsedSec / cur) * (total - cur))) : null;
            const modeTag = (engine === 'opencv' ? ' · OpenCV' : '') + (usedProxy ? ' · Proxy' : '');
            const etaTag = etaSec !== null && pct < 98 ? ` · ~${etaSec}s` : '';
            this.stabilizerState.progressDetail = `Frame ${cur} / ${total}${modeTag}${etaTag}`;
            report(pct, this.stabilizerState.progressDetail);
            const bar = document.getElementById('stabProgressBar');
            if (bar) bar.style.width = `${pct}%`;
            const lbl = document.getElementById('stabPctLbl');
            if (lbl) lbl.textContent = `${pct}%`;
            const det = document.getElementById('stabDetailLbl');
            if (det) det.textContent = this.stabilizerState.progressDetail;
          }
        });

        this.stabilizerState.isStabilizing = false;
        this.stabilizerState.targetLayerId = null;
        const newStab = result;
        layer.stabilizer = prevStab;
        this.mutateProject(() => {
          layer.stabilizer = newStab;
        });
        await this.seekToFrame(this.currentFrame);
        const engLabel = result.engine === 'opencv' ? ' [OpenCV]' : '';
        this.showToast(`Stabilized${engLabel} · Crop ${result.cropScale}x`);
      } catch (err) {
        this.stabilizerState.isStabilizing = false;
        this.stabilizerState.targetLayerId = null;
        layer.stabilizer = prevStab;
        this.panels.renderClipToolsPanel();
        if (err?.message !== 'Stabilization cancelled') {
          this.showToast(err?.message || 'Stabilization failed');
        } else {
          this.showToast('Stabilization cancelled');
        }
      }
    }, layer.name || 'Video');
  }

  cancelVideoStabilizer() {
    this.stabilizerEngine.cancel();
    this.stabilizerState.isStabilizing = false;
    this.stabilizerState.targetLayerId = null;
    this.panels.renderClipToolsPanel();
  }

  recomputeStabilizerLevel(layerId, level) {
    const layer = this.project.layers.find((l) => l.id === layerId);
    if (!layer?.stabilizer?.rawMotions?.length) return;
    const recomputed = StabilizerEngine.recomputePreset(layer.stabilizer, level, {
      rollingShutterFix: this.stabilizerState.rollingShutterFix !== false,
      autoCrop: this.stabilizerState.autoCrop !== false
    });
    if (!recomputed) return;
    this.stabilizerState.strength = recomputed.strength;
    this.stabilizerState.smoothing = recomputed.smoothing;
    this.mutateProject(() => {
      layer.stabilizer = recomputed;
    });
    this.showToast(`Stabilizer: ${recomputed.level} · Crop ${recomputed.cropScale}x`);
  }

  updateStabilizerParams(layerId, patch = {}) {
    if (patch.strength !== undefined) this.stabilizerState.strength = patch.strength;
    if (patch.smoothing !== undefined) this.stabilizerState.smoothing = patch.smoothing;
    if (patch.autoCrop !== undefined) this.stabilizerState.autoCrop = Boolean(patch.autoCrop);
    const layer = this.project.layers.find((l) => l.id === layerId);
    if (!layer?.stabilizer?.rawMotions?.length) {
      this.panels.renderClipToolsPanel({ force: true });
      return;
    }
    const recomputed = StabilizerEngine.recomputePreset(layer.stabilizer, layer.stabilizer.level, {
      rollingShutterFix: this.stabilizerState.rollingShutterFix !== false,
      autoCrop: this.stabilizerState.autoCrop !== false,
      ...(patch.strength !== undefined ? { strength: patch.strength } : {}),
      ...(patch.smoothing !== undefined ? { smoothing: patch.smoothing } : {})
    });
    if (!recomputed) return;
    this.mutateProject(() => {
      layer.stabilizer = recomputed;
    });
  }

  toggleStabilizerEnabled(layerId, enabled) {
    const layer = this.project.layers.find((l) => l.id === layerId);
    if (!layer?.stabilizer) return;
    this.mutateProject(() => {
      layer.stabilizer.enabled = Boolean(enabled);
    });
  }

  toggleStabilizerRollingShutter(layerId, enabled) {
    this.stabilizerState.rollingShutterFix = Boolean(enabled);
    const layer = this.project.layers.find((l) => l.id === layerId);
    if (!layer?.stabilizer?.rawMotions?.length) {
      this.panels.renderClipToolsPanel({ force: true });
      return;
    }
    const recomputed = StabilizerEngine.recomputePreset(layer.stabilizer, layer.stabilizer.level, {
      rollingShutterFix: this.stabilizerState.rollingShutterFix,
      autoCrop: this.stabilizerState.autoCrop !== false
    });
    if (!recomputed) return;
    this.mutateProject(() => {
      layer.stabilizer = recomputed;
    });
    this.showToast(this.stabilizerState.rollingShutterFix ? 'Rolling Shutter Fix On' : 'Rolling Shutter Fix Off');
  }

  clearVideoStabilizer(layerId) {
    const layer = this.project.layers.find((l) => l.id === layerId);
    if (!layer) return;
    this.mutateProject(() => {
      layer.stabilizer = null;
    });
    this.showToast('Stabilizer removed');
  }

  ensureTrackerSourceSelected(preferredId = null) {
    const visual = this.project.layers.filter((l) => l.type === 'video' || l.type === 'image');
    if (preferredId && visual.some((v) => v.id === preferredId)) {
      this.trackerState.sourceLayerId = preferredId;
      return visual.find((v) => v.id === preferredId);
    }
    const sel = this.getSelectedLayer();
    if (sel && (sel.type === 'video' || sel.type === 'image')) {
      this.trackerState.sourceLayerId = sel.id;
      return sel;
    }
    if (!visual.some((v) => v.id === this.trackerState.sourceLayerId)) {
      const firstVid = visual.find((v) => v.type === 'video') || visual[0] || null;
      this.trackerState.sourceLayerId = firstVid ? firstVid.id : null;
    }
    return visual.find((v) => v.id === this.trackerState.sourceLayerId) || null;
  }

  updateTrackerSampleSwatch() {
    const tr = this.trackerState;
    const overlay = document.getElementById('overlayCanvas');
    const src = this.ensureTrackerSourceSelected();
    if (!tr?.active || !src || !overlay) return;
    const ow = Math.max(1, overlay.clientWidth || this.project.width);
    const oh = Math.max(1, overlay.clientHeight || this.project.height);
    const px = ((this.project.width / 2 + tr.targetX) / Math.max(1, this.project.width)) * ow;
    const py = ((this.project.height / 2 + tr.targetY) / Math.max(1, this.project.height)) * oh;
    const sample = this.renderer.sampleLayerColorAtOverlayPoint(
      this.project,
      this.currentFrame,
      this.mediaMap,
      src.id,
      px,
      py
    );
    if (sample?.hex) {
      tr.sampledColorHex = sample.hex;
      const dot = document.getElementById('trkSwatchDot');
      const hexLbl = document.getElementById('trkSwatchHex');
      if (dot) dot.style.background = sample.hex;
      if (hexLbl) hexLbl.textContent = sample.hex;
    }
  }

  getActiveSceneTracksAtFrame(srcLayer, frame = this.currentFrame) {
    const tracks = srcLayer?.sceneTrackData?.tracks || [];
    if (!tracks.length) return [];
    const rf = Math.round(frame);
    return tracks.filter((t) => rf >= t.startFrame && rf <= t.endFrame);
  }

  ensureSceneTrackSelected(srcLayer, frame = this.currentFrame) {
    if (!srcLayer?.sceneTrackData?.tracks?.length) {
      this.trackerState.selectedSceneTrackId = null;
      return null;
    }
    const active = this.getActiveSceneTracksAtFrame(srcLayer, frame);
    const pool = active.length > 0 ? active : srcLayer.sceneTrackData.tracks;
    const matched = pool.find((t) => t.id === this.trackerState.selectedSceneTrackId);
    if (matched) return matched;
    const pick = pool[0] || null;
    this.trackerState.selectedSceneTrackId = pick ? pick.id : null;
    return pick;
  }

  syncSceneTrackerHuds() {
    const loadingEl = document.getElementById('sceneTrackLoadingOverlay');
    const quickHudEl = document.getElementById('sceneTrackerQuickHud');
    const tr = this.trackerState;
    const src = this.ensureTrackerSourceSelected();

    const showLoading = Boolean(tr.isTracking && tr.mode !== 'manual');
    if (loadingEl) {
      loadingEl.classList.toggle('d-none', !showLoading);
      loadingEl.classList.toggle('d-flex', showLoading);
      if (showLoading) {
        const bar = document.getElementById('barSceneTrackLoading');
        const pctBadge = document.getElementById('lblSceneTrackPctBadge');
        const metaLbl = document.getElementById('lblSceneTrackProgressMeta');
        const etaLbl = document.getElementById('lblSceneTrackEta');
        if (bar) bar.style.width = `${tr.progressPct || 0}%`;
        if (pctBadge) pctBadge.textContent = `${tr.progressPct || 0}%`;
        if (metaLbl) metaLbl.textContent = tr.progressDetail || 'Memindai titik X...';
        if (etaLbl) etaLbl.textContent = tr.etaText || 'Mengunci fitur dinding & jalan...';
      }
    }

    const hasSceneTracks = Boolean(src?.sceneTrackData?.tracks?.length);
    const showQuickHud = Boolean(tr.active && tr.mode !== 'manual' && !tr.isTracking && hasSceneTracks);
    if (quickHudEl) {
      quickHudEl.classList.toggle('d-none', !showQuickHud);
      quickHudEl.classList.toggle('d-flex', showQuickHud);
      if (showQuickHud) {
        const sel = this.ensureSceneTrackSelected(src, this.currentFrame);
        const selLbl = document.getElementById('lblSceneTrackHudSel');
        const infoLbl = document.getElementById('lblSceneTrackHudInfo');
        const surfMap = {
          leftWall: 'Tembok Kiri',
          rightWall: 'Tembok Kanan',
          ground: 'Jalan',
          front: 'Depan'
        };
        if (selLbl) selLbl.textContent = sel?.label || 'X1';
        if (infoLbl) {
          const activeCnt = this.getActiveSceneTracksAtFrame(src, this.currentFrame).length;
          const surfTxt = surfMap[tr.surfaceMode !== 'auto' ? tr.surfaceMode : sel?.surfaceHint] || 'Auto';
          infoLbl.textContent = sel
            ? `${surfTxt} · ${activeCnt} titik X di frame`
            : `${src.sceneTrackData.tracks.length} titik X · Tap X`;
        }
      }
    }
  }

  syncTrackerOverlay() {
    this.renderer.setTrackerOverlay(this.trackerState.active ? this.trackerState : null);
    const trackOn = Boolean(this.trackerState.active);
    document.getElementById('btnOpenTrackerQuick')?.classList.toggle('tracking-active', trackOn);
    document.getElementById('btnToolbarHamburger')?.classList.toggle('tracking-active', trackOn);
    document.getElementById('badgeTrackerState')?.classList.toggle('d-none', !trackOn);
    if (this.trackerState.active) {
      this.updateTrackerSampleSwatch();
    }
    this.syncSceneTrackerHuds();
    this.renderPreview();
  }

  ensureDefaultPlanarCorners() {
    const tr = this.trackerState;
    if (!Array.isArray(tr.planarCorners) || tr.planarCorners.length !== 4) {
      const hw = Math.round((this.project?.width || 1080) * 0.22);
      const hh = Math.round((this.project?.height || 1920) * 0.14);
      tr.planarCorners = [
        { x: -hw, y: -hh }, // TL
        { x: +hw, y: -hh }, // TR
        { x: +hw, y: +hh }, // BR
        { x: -hw, y: +hh }  // BL
      ];
      tr.editingPlanarAnchor = true;
    }
    return tr.planarCorners;
  }

  resetPlanarCorners() {
    this.trackerState.planarCorners = null;
    this.ensureDefaultPlanarCorners();
    this.trackerState.editingPlanarAnchor = true;
    this.syncTrackerOverlay();
    this.panels.renderTrackerPanel({ force: true });
  }

  async detectTrackerFeaturePoints() {
    this.pause();
    const src = this.ensureTrackerSourceSelected();
    if (!src || src.type !== 'video') {
      this.showToast('Pilih layer video untuk deteksi titik X');
      return;
    }
    try {
      this.showToast('Mendeteksi titik fitur X...');
      const res = await this.trackerEngine.detectFrameFeatures({
        project: this.project,
        videoLayer: src,
        mediaMap: this.mediaMap,
        frame: this.currentFrame,
        maxPoints: 28
      });
      this.trackerState.mode = 'scene';
      this.trackerState.active = true;
      this.trackerState.candidatePoints = res.points || [];
      this.trackerState.selectedCandidateIds = [];
      this.syncTrackerOverlay();
      this.panels.renderTrackerPanel({ force: true });
      const tag = res.engine === 'opencv' ? ' [OpenCV]' : '';
      this.showToast(`${res.points.length} titik X terdeteksi${tag} · Tap untuk memilih`);
    } catch (err) {
      this.showToast(err?.message || 'Gagal mendeteksi titik fitur');
    }
  }

  toggleCandidateFeaturePoint(candId) {
    if (!candId) return;
    const list = Array.isArray(this.trackerState.selectedCandidateIds)
      ? [...this.trackerState.selectedCandidateIds]
      : [];
    const idx = list.indexOf(candId);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(candId);
    this.trackerState.selectedCandidateIds = list;
    this.syncTrackerOverlay();
    this.panels.renderTrackerPanel({ force: true });
  }

  async runMultiPointXTrack(direction = 'both') {
    this.pause();
    const src = this.ensureTrackerSourceSelected();
    if (!src || src.type !== 'video') {
      this.showToast('Pilih layer video terlebih dahulu');
      return;
    }
    const selSet = new Set(this.trackerState.selectedCandidateIds || []);
    const seeds = (this.trackerState.candidatePoints || []).filter((p) => selSet.has(p.id));
    if (!seeds.length) {
      this.showToast('Pilih minimal 1 titik X terlebih dahulu');
      return;
    }
    return this.taskQueue.enqueue('Multi-Point Tracking (X)', async (report) => {
      const tr = this.trackerState;
      tr.isTracking = true;
      tr.progressPct = 0;
      tr.progressDetail = `Melacak ${seeds.length} titik X (${direction})...`;
      this.panels.renderTrackerPanel({ force: true });
      const prevData = src.sceneTrackData ? JSON.parse(JSON.stringify(src.sceneTrackData)) : null;
      try {
        const result = await this.trackerEngine.trackMultiPoints({
          project: this.project,
          videoLayer: src,
          mediaMap: this.mediaMap,
          anchorFrame: this.currentFrame,
          seeds,
          direction,
          onProgress: (ev) => {
            const pct = ev?.pct ?? 0;
            tr.progressPct = pct;
            tr.progressDetail = `F${ev?.frame ?? 0} · ${ev?.activeCount ?? seeds.length} titik aktif · OpenCV`;
            report(pct, tr.progressDetail);
            const lbl = document.getElementById('trkPctLbl');
            if (lbl) lbl.textContent = `${pct}%`;
            const det = document.getElementById('trkDetailLbl');
            if (det) det.textContent = tr.progressDetail;
          }
        });
        tr.isTracking = false;
        tr.candidatePoints = [];
        tr.selectedCandidateIds = [];
        tr.selectedSceneTrackId = result.tracks[0]?.id || null;
        tr.selectedSceneTrackIds = result.tracks.map((t) => t.id);
        src.sceneTrackData = prevData;
        this.mutateProject(() => {
          src.sceneTrackData = result;
        });
        this.syncTrackerOverlay();
        this.panels.renderTrackerPanel({ force: true });
        this.showToast(`${result.tracks.length} titik X berhasil dilacak (${result.engine})`);
      } catch (err) {
        tr.isTracking = false;
        src.sceneTrackData = prevData;
        this.panels.renderTrackerPanel({ force: true });
        this.showToast(err?.message || 'Multi-point tracking gagal');
      }
    }, src.name || 'Video');
  }

  async runPlanarSurfaceTrack(direction = 'both') {
    this.pause();
    const src = this.ensureTrackerSourceSelected();
    if (!src || src.type !== 'video') {
      this.showToast('Pilih layer video terlebih dahulu');
      return;
    }
    const corners = this.ensureDefaultPlanarCorners();
    return this.taskQueue.enqueue('Planar Tracking (OpenCV)', async (report) => {
      const tr = this.trackerState;
      tr.isTracking = true;
      tr.progressPct = 0;
      tr.progressDetail = `Menghitung homography planar (${direction})...`;
      this.panels.renderTrackerPanel({ force: true });
      const prevPlanar = src.planarTrackData ? JSON.parse(JSON.stringify(src.planarTrackData)) : null;
      try {
        const result = await this.trackerEngine.trackPlanarSurface({
          project: this.project,
          videoLayer: src,
          mediaMap: this.mediaMap,
          anchorFrame: this.currentFrame,
          corners,
          direction,
          onProgress: (ev) => {
            const pct = ev?.pct ?? 0;
            tr.progressPct = pct;
            const inl = ev?.inliers !== undefined ? ` · ${ev.inliers} inliers` : '';
            tr.progressDetail = `F${ev?.frame ?? 0}${inl} · OpenCV`;
            report(pct, tr.progressDetail);
            const lbl = document.getElementById('trkPctLbl');
            if (lbl) lbl.textContent = `${pct}%`;
            const det = document.getElementById('trkDetailLbl');
            if (det) det.textContent = tr.progressDetail;
          }
        });
        tr.isTracking = false;
        tr.editingPlanarAnchor = false;
        src.planarTrackData = prevPlanar;
        this.mutateProject(() => {
          src.planarTrackData = result;
        });
        this.syncTrackerOverlay();
        this.panels.renderTrackerPanel({ force: true });
        this.showToast(`Planar tracking selesai (${result.frames.length} frame · OpenCV)`);
      } catch (err) {
        tr.isTracking = false;
        src.planarTrackData = prevPlanar;
        this.panels.renderTrackerPanel({ force: true });
        this.showToast(err?.message || 'Planar tracking gagal');
      }
    }, src.name || 'Video');
  }

  pinNewTextToPlanar(srcLayer, text = 'LUKRIS 3D') {
    if (!srcLayer?.planarTrackData?.frames?.length) {
      this.showToast('Jalankan planar tracking terlebih dahulu');
      return;
    }
    const pData = srcLayer.planarTrackData;
    const newLayer = TimelineEngine.createTextLayer({
      text: text || 'LUKRIS 3D',
      startFrame: pData.startFrame ?? srcLayer.startFrame ?? 0,
      endFrame: pData.endFrame ?? srcLayer.endFrame ?? 90,
      trackIndex: Math.max(0, (srcLayer.trackIndex ?? 0) + 1)
    });
    this.mutateProject(() => {
      TrackerEngine.applyPlanarTrackToLayer(newLayer, srcLayer, pData, { autoTrim: true });
      this.project.layers.push(newLayer);
      this.selectedLayerId = newLayer.id;
    });
    this.panels.renderTrackerPanel({ force: true });
    this.renderPreview();
    this.showToast(`Teks "${text}" ditempel ke permukaan planar`);
  }

  pinExistingLayerToPlanar(srcLayer, targetLayerId) {
    if (!srcLayer?.planarTrackData?.frames?.length) {
      this.showToast('Jalankan planar tracking terlebih dahulu');
      return;
    }
    const target = this.project.layers.find((l) => l.id === targetLayerId);
    if (!target || target.id === srcLayer.id) return;
    this.mutateProject(() => {
      TrackerEngine.applyPlanarTrackToLayer(target, srcLayer, srcLayer.planarTrackData, { autoTrim: true });
    });
    this.panels.renderTrackerPanel({ force: true });
    this.renderPreview();
    this.showToast(`Layer "${target.name}" ditempel ke permukaan planar`);
  }

  unpinPlanarLayer(layerId) {
    const target = this.project.layers.find((l) => l.id === layerId);
    if (!target) return;
    this.mutateProject(() => {
      delete target.planarPin;
    });
    this.panels.renderTrackerPanel({ force: true });
    this.renderPreview();
    this.showToast(`Pin planar dilepas dari "${target.name}"`);
  }

  openTrackerUI(sourceLayerId = null, opts = {}) {
    this.pause();
    const src = this.ensureTrackerSourceSelected(sourceLayerId);
    if (src) {
      this.trackerState.active = true;
      if (!opts.keepMode) {
        this.trackerState.mode = src.type === 'video' ? 'scene' : (this.trackerState.mode || 'manual');
      }
      if (this.currentFrame < src.startFrame || this.currentFrame > src.endFrame) {
        this.seekToFrame(src.startFrame);
      }
      if (src.sceneTrackData?.tracks?.length) {
        this.ensureSceneTrackSelected(src, this.currentFrame);
      }
    }
    const triggerTitle = opts.title || this._pendingTriggerButtonLabel || 'Track 3D';
    this.syncTrackerOverlay();
    this.openSheet('sheetTracker', null, null, triggerTitle);

    // Keyflow UX: selecting a video without existing scene tracks and clicking Tracking launches analysis automatically
    const shouldAutoAnalyze =
      opts.autoAnalyze !== false &&
      src?.type === 'video' &&
      this.trackerState.mode === 'scene' &&
      !this.trackerState.isTracking &&
      !(src.sceneTrackData?.tracks?.length);
    if (shouldAutoAnalyze) {
      this.runAutoSceneTrack();
    }
  }

  async runAutoSceneTrack(opts = {}) {
    const src = this.ensureTrackerSourceSelected();
    if (!src) return this.showToast('Tambahkan layer Video terlebih dahulu');
    this.pause();

    return this.taskQueue.enqueue('Auto 3D Camera Track (X)', async (report) => {
      const prevSceneData = src.sceneTrackData ? JSON.parse(JSON.stringify(src.sceneTrackData)) : null;
      this.trackerState.mode = 'scene';
      this.trackerState.active = true;
      this.trackerState.isTracking = true;
      this.trackerState.livePreviewPoints = [];
      this.trackerState.progressPct = 0;
      this.trackerState.progressDetail = 'Memindai frame video...';
      this.trackerState.etaText = 'Mendeteksi titik fitur X...';
      this.syncSceneTrackerHuds();
      this.panels.renderTrackerPanel();

      let lastUiSyncMs = 0;
      let lastPreviewSyncMs = 0;
      const restoreVideoAfterTrack = async (targetFrame) => {
        this._lastNativeSceneJsonSent = '';
        this.renderer?.markPreviewLayoutDirty?.();
        await this.seekToFrame(targetFrame);
        try {
          await this.renderer?.seekVideosForFrame?.(this.project, this.currentFrame, this.mediaMap, false);
        } catch {}
        this.syncNativePreviewViewport(true);
        this.renderPreview();
      };
      try {
        const result = await this.trackerEngine.trackSceneLayer({
          project: this.project,
          videoLayer: src,
          mediaMap: this.mediaMap,
          sampleStep: opts.sampleStep ?? null,
          targetPointsPerFrame: opts.targetPointsPerFrame ?? 12,
          onFrameAnalyzed: (ev) => {
            this.trackerState.progressPct = ev.pct;
            this.trackerState.livePreviewPoints = ev.previewPoints || [];
            this.trackerState.progressDetail = `F${ev.frame}/${ev.endFrame} · ${ev.activeCount} titik X aktif (${ev.totalTracks} total)`;
            if (ev.etaMs > 1200) {
              const sec = Math.ceil(ev.etaMs / 1000);
              const etaLabel = sec >= 60 ? `~${Math.floor(sec / 60)}m ${sec % 60}s lagi` : `~${sec} dtk lagi`;
              this.trackerState.etaText = etaLabel;
            } else {
              this.trackerState.etaText = 'Hampir selesai...';
            }
            report(ev.pct, this.trackerState.progressDetail);

            const now = Date.now();
            if (now - lastUiSyncMs >= 90 || ev.pct >= 98) {
              lastUiSyncMs = now;
              this.currentFrame = ev.frame;
              this.timelineView.updatePlayhead(this.currentFrame, { autoScroll: true });
              this.updateTransportLabels();
              this.syncSceneTrackerHuds();
              if (now - lastPreviewSyncMs >= 320 || ev.pct >= 98) {
                lastPreviewSyncMs = now;
                this.renderPreview();
              }
              const bar = document.querySelector('#trackerBody .progress-bar');
              if (bar) bar.style.width = `${ev.pct}%`;
              const pctLbl = document.getElementById('trkPctLbl');
              if (pctLbl) pctLbl.textContent = `${ev.pct}%`;
              const detLbl = document.getElementById('trkDetailLbl');
              if (detLbl) detLbl.textContent = this.trackerState.progressDetail;
            }
          }
        });

        this.trackerState.isTracking = false;
        this.trackerState.livePreviewPoints = null;
        if (this.trackerEngine.cancelled && !(result?.tracks?.length)) {
          src.sceneTrackData = prevSceneData;
          await restoreVideoAfterTrack(src.startFrame);
          this.syncTrackerOverlay();
          this.panels.renderTrackerPanel({ force: true });
          this.showToast('Analisis tracking dibatalkan');
          return;
        }

        src.sceneTrackData = prevSceneData;
        this.mutateProject(() => {
          src.sceneTrackData = result;
        });
        this.ensureSceneTrackSelected(src, src.startFrame);
        await restoreVideoAfterTrack(src.startFrame);
        this.syncTrackerOverlay();
        this.panels.renderTrackerPanel({ force: true });
        const activeStart = this.getActiveSceneTracksAtFrame(src, src.startFrame).length;
        this.showToast(`Selesai! ${result.tracks.length} titik X ditemukan (${activeStart} X di frame awal)`);
      } catch (err) {
        this.trackerState.isTracking = false;
        this.trackerState.livePreviewPoints = null;
        src.sceneTrackData = prevSceneData;
        await restoreVideoAfterTrack(this.currentFrame);
        this.syncTrackerOverlay();
        this.panels.renderTrackerPanel({ force: true });
        this.showToast(err?.message || 'Analisis tracking gagal');
      }
    }, src.name || '3D Tracking');
  }

  async runMotionTrack(direction = 'forward') {
    const src = this.ensureTrackerSourceSelected();
    if (!src) return this.showToast('Add a Video or Image layer first');
    this.pause();

    return this.taskQueue.enqueue('Motion Tracking 3D', async (report) => {
      const anchorFrame = Math.max(src.startFrame, Math.min(src.endFrame, this.currentFrame));
      const prevTrackData = src.trackData ? JSON.parse(JSON.stringify(src.trackData)) : null;
      this.trackerState.mode = 'manual';
      this.trackerState.isTracking = true;
      this.trackerState.active = true;
      this.trackerState.followTrackedPoints = true;
      this.trackerState.progressPct = 0;
      this.trackerState.progressDetail = `Analyzing from F${anchorFrame}...`;
      src.trackData = { sourceLayerId: src.id, anchorFrame, points: [] };
      this.panels.renderTrackerPanel();

      let lastManualUiMs = 0;
      try {
        const result = await this.trackerEngine.trackLayer({
          project: this.project,
          videoLayer: src,
          mediaMap: this.mediaMap,
          anchorFrame,
          targetX: this.trackerState.targetX,
          targetY: this.trackerState.targetY,
          direction,
          patchRadiusProj: this.trackerState.patchRadius,
          searchRadiusProj: this.trackerState.searchRadius,
          trackScale: this.trackerState.trackScale,
          trackTilt3D: this.trackerState.trackTilt3D,
          colorLock: this.trackerState.colorLock || 'auto',
          onFrameTracked: (pct, pt, count) => {
            this.trackerState.progressPct = pct;
            const modeTag = pt.coasting ? 'COAST · ' : '';
            this.trackerState.progressDetail = `${modeTag}F${pt.frame} (${count} pts · ${Math.round(pt.score * 100)}%)`;
            report(pct, this.trackerState.progressDetail);
            if (!src.trackData) src.trackData = { points: [] };
            src.trackData.points = [...(src.trackData.points || []).filter((p) => p.frame !== pt.frame), pt];
            const now = Date.now();
            if (now - lastManualUiMs >= 95 || pct >= 98) {
              lastManualUiMs = now;
              this.currentFrame = pt.frame;
              this.timelineView.updatePlayhead(this.currentFrame, { autoScroll: true });
              this.updateTransportLabels();
              this.renderPreview();
              const bar = document.querySelector('#trackerBody .progress-bar');
              if (bar) bar.style.width = `${pct}%`;
              const pctLbl = document.getElementById('trkPctLbl');
              if (pctLbl) pctLbl.textContent = `${pct}%`;
              const detLbl = document.getElementById('trkDetailLbl');
              if (detLbl) detLbl.textContent = this.trackerState.progressDetail;
            }
          }
        });

        this.trackerState.isTracking = false;
        src.trackData = prevTrackData;
        this.mutateProject(() => {
          src.trackData = result;
        });
        await this.seekToFrame(result.anchorFrame);
        if (this.trackerState.colorLock === 'on' && !result.colorLockUsed) {
          this.showToast(`Tracked ${result.points.length} frames (Area netral — Color-Lock fallback ke ZNCC)`);
        } else {
          this.showToast(`Tracked ${result.points.length} frames (${Math.round(result.avgConfidence * 100)}% lock)`);
        }
      } catch (err) {
        this.trackerState.isTracking = false;
        src.trackData = prevTrackData;
        this.panels.renderTrackerPanel();
        this.renderPreview();
        this.showToast(err?.message || 'Tracking failed');
      }
    }, src.name || 'Tracking');
  }

  cancelMotionTrack() {
    this.trackerEngine.cancel();
    this.trackerState.isTracking = false;
    this.trackerState.livePreviewPoints = null;
    this.syncSceneTrackerHuds();
    this.panels.renderTrackerPanel({ force: true });
  }

  pushRealtimeChromaUniforms(layer) {
    if (!layer) return false;
    const fx = this.panels?.ensureLayerFx ? this.panels.ensureLayerFx(layer) : (layer.fx || {});
    const chromaOn = fx.removeBgMode !== 'auto' && fx.removeBgMode !== 'none' &&
      (fx.removeBgMode === 'chroma' || Boolean(fx.chromaEnabled));
    if (this.isNativeGpuPreviewActive && typeof window !== 'undefined' && window.AndroidBridge?.updateNativeChromaParams) {
      const hex = String(fx.chromaColor || '#00FF00').replace('#', '').trim();
      const fullHex = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
      const num = parseInt(fullHex, 16);
      const r = Number.isFinite(num) ? ((num >> 16) & 255) / 255 : 0;
      const g = Number.isFinite(num) ? ((num >> 8) & 255) / 255 : 1;
      const b = Number.isFinite(num) ? (num & 255) / 255 : 0;
      const payload = JSON.stringify({
        chromaOn,
        chromaR: r,
        chromaG: g,
        chromaB: b,
        chromaSim: fx.chromaSimilarity ?? 0.35,
        chromaInt: fx.chromaIntensity ?? 1.0,
        chromaSmooth: fx.chromaSmoothness ?? 0.12,
        chromaSpill: fx.chromaSpill ?? 0.5
      });
      try {
        if (window.AndroidBridge.updateNativeChromaParams(layer.id, payload)) {
          this._lastNativeSceneJsonSent = '';
          return true;
        }
      } catch {}
    }
    this.renderPreview();
    return false;
  }

  startChromaColorPicker(layerId = null) {
    const layer = (layerId && this.project.layers.find((l) => l.id === layerId)) || this.getSelectedLayer();
    if (!layer || (layer.type !== 'video' && layer.type !== 'image')) {
      return this.showToast('Select a Video or Image layer first');
    }
    this.pause();
    const fx = this.panels.ensureLayerFx(layer);
    this.chromaPickerState = {
      active: true,
      layerId: layer.id,
      pointerX: null,
      pointerY: null,
      sampledHex: fx.chromaColor || '#00FF00',
      dragging: false,
      undoPushed: false
    };
    this.renderer.setChromaPickerOverlay(this.chromaPickerState);
    this.hideOpenSheets();
    this.syncChromaPickerHud();
    this.renderPreview();
    this.showToast('Tap or drag on video to pick background color');
  }

  stopChromaColorPicker(reopenSheet = true) {
    if (!this.chromaPickerState?.active) return;
    const wasUndoPushed = Boolean(this.chromaPickerState.undoPushed);
    this.chromaPickerState.active = false;
    this.chromaPickerState.dragging = false;
    this.chromaPickerState.undoPushed = false;
    this.renderer.setChromaPickerOverlay(null);
    this.syncChromaPickerHud();
    if (wasUndoPushed) {
      this.onTimelineMutated();
    } else {
      this.renderPreview();
    }
    if (reopenSheet) {
      this.openSheet('sheetAdjust', null, 'chroma');
    }
  }

  syncChromaPickerHud() {
    const hud = document.getElementById('chromaPickerHud');
    const swatch = document.getElementById('chromaPickerSwatch');
    const lbl = document.getElementById('chromaPickerHexLbl');
    if (!hud) return;
    const active = Boolean(this.chromaPickerState?.active);
    hud.classList.toggle('d-none', !active);
    hud.classList.toggle('d-flex', active);
    if (active) {
      const hex = this.chromaPickerState.sampledHex || '#00FF00';
      if (swatch) swatch.style.background = hex;
      if (lbl) lbl.textContent = `${hex} · Tap/Drag Video`;
    }
  }

  _sampleChromaColorAt(px, py) {
    const cp = this.chromaPickerState;
    if (!cp?.active || !cp.layerId) return;
    const layer = this.project.layers.find((l) => l.id === cp.layerId);
    if (!layer) return;
    cp.pointerX = px;
    cp.pointerY = py;
    const sample = this.renderer.sampleLayerColorAtOverlayPoint(
      this.project,
      this.currentFrame,
      this.mediaMap,
      layer.id,
      px,
      py
    );
    if (sample?.hex) {
      if (!cp.undoPushed) {
        this.pushUndo();
        cp.undoPushed = true;
      }
      const fx = this.panels.ensureLayerFx(layer);
      fx.removeBgMode = 'chroma';
      fx.chromaEnabled = true;
      fx.chromaColor = sample.hex;
      cp.sampledHex = sample.hex;
      this.syncChromaPickerHud();
      if (this.pushRealtimeChromaUniforms(layer)) {
        this.renderer.drawOverlay(this.project, this.currentFrame, this.selectedLayerId);
      }
      return;
    }
    if (this._nativeFullOffload) {
      this.renderer.drawOverlay(this.project, this.currentFrame, this.selectedLayerId);
    } else {
      this.renderPreview();
    }
  }

  _shouldUseTrack3DDepth() {
    return Boolean(this.trackerState.use3DDepth && (this.project?.camera?.enabled || this.viewport3D?.enabled));
  }

  pinNewTrackedTextToSceneX(srcLayer, trackId, textContent, offsetY = 0, offsetX = 0, surfaceMode = this.trackerState.surfaceMode || 'auto') {
    const sceneTrack = srcLayer?.sceneTrackData;
    const trackItem = sceneTrack?.tracks?.find((t) => t.id === trackId) || this.ensureSceneTrackSelected(srcLayer, this.currentFrame);
    if (!sceneTrack || !trackItem?.points?.length) {
      return this.showToast('Pilih tanda X pada video terlebih dahulu');
    }
    const cleanText = String(textContent || '').trim() || 'LANDMARK';
    this.mutateProject(() => {
      const txtLayer = TimelineEngine.createTextLayer(this.project, trackItem.startFrame);
      txtLayer.name = cleanText.slice(0, 18);
      txtLayer.textProps.text = cleanText;
      txtLayer.textProps.fontSize = 54;
      TimelineEngine.addLayer(this.project, txtLayer);
      TrackerEngine.applySceneTrackToLayer(txtLayer, sceneTrack, trackItem, {
        surfaceMode,
        offsetX,
        offsetY,
        applyScale: this.trackerState.trackScale,
        use3DDepth: this._shouldUseTrack3DDepth(),
        autoTrim: true,
        maxEndFrame: srcLayer.endFrame,
        projWidth: this.project.width,
        projHeight: this.project.height,
        exitMode: this.trackerState.exitMode || 'passBy'
      });
      this.selectedLayerId = txtLayer.id;
    });
    this.panels.renderTrackerPanel({ force: true });
    this.syncTrackerOverlay();
    this.showToast(`Teks menempel ke ${trackItem.label} (${surfaceMode === 'auto' ? 'Auto Perspektif' : surfaceMode})`);
  }

  pinExistingLayerToSceneX(srcLayer, trackId, targetLayerId, surfaceMode = this.trackerState.surfaceMode || 'auto') {
    const sceneTrack = srcLayer?.sceneTrackData;
    const trackItem = sceneTrack?.tracks?.find((t) => t.id === trackId) || this.ensureSceneTrackSelected(srcLayer, this.currentFrame);
    const target = this.project.layers.find((l) => l.id === targetLayerId);
    if (!sceneTrack || !trackItem?.points?.length || !target) {
      return this.showToast('Pilih tanda X dan layer target');
    }
    const anchorPt = trackItem.points[0];
    const curTf = KeyframeEngine.getTransformAtFrame(target, anchorPt.frame);
    const dx = curTf.x - anchorPt.x;
    const dy = curTf.y - anchorPt.y;
    const keepOffset = Math.hypot(dx, dy) < Math.max(this.project.width, this.project.height) * 0.45;

    this.mutateProject(() => {
      TrackerEngine.applySceneTrackToLayer(target, sceneTrack, trackItem, {
        surfaceMode,
        offsetX: keepOffset ? dx : 0,
        offsetY: keepOffset ? dy : 0,
        applyScale: this.trackerState.trackScale,
        use3DDepth: this._shouldUseTrack3DDepth(),
        autoTrim: true,
        maxEndFrame: srcLayer.endFrame,
        projWidth: this.project.width,
        projHeight: this.project.height,
        exitMode: this.trackerState.exitMode || 'passBy'
      });
      this.selectedLayerId = target.id;
    });
    this.panels.renderTrackerPanel({ force: true });
    this.syncTrackerOverlay();
    this.showToast(`"${target.name}" ditempel ke ${trackItem.label}`);
  }

  updatePinnedSceneSurface(srcLayer, layerId, surfaceMode) {
    const sceneTrack = srcLayer?.sceneTrackData;
    const layer = this.project.layers.find((l) => l.id === layerId);
    const trackItem = sceneTrack?.tracks?.find((t) => t.id === layer?.pinnedSceneTrackId);
    if (!layer || !trackItem) return;
    this.mutateProject(() => {
      TrackerEngine.applySceneTrackToLayer(layer, sceneTrack, trackItem, {
        surfaceMode,
        offsetX: layer.pinnedOffsetX || 0,
        offsetY: layer.pinnedOffsetY || 0,
        applyScale: this.trackerState.trackScale,
        use3DDepth: this._shouldUseTrack3DDepth(),
        autoTrim: true,
        maxEndFrame: srcLayer.endFrame,
        projWidth: this.project.width,
        projHeight: this.project.height,
        exitMode: layer.pinnedExitMode || this.trackerState.exitMode || 'passBy'
      });
    });
    this.showToast(`Perspektif "${layer.name}" diubah tanpa track ulang`);
  }

  pinNewTrackedText(srcLayer, textContent, offsetY = 0, offsetX = 0) {
    if (!srcLayer?.trackData?.points?.length) return this.showToast('Track the video target first');
    const startF = srcLayer.trackData.startFrame;
    this.mutateProject(() => {
      const txtLayer = TimelineEngine.createTextLayer(this.project, startF);
      txtLayer.name = textContent.slice(0, 18);
      txtLayer.textProps.text = textContent;
      txtLayer.textProps.fontSize = 54;
      TimelineEngine.addLayer(this.project, txtLayer);
      TrackerEngine.applyTrackToLayer(txtLayer, srcLayer.trackData, {
        offsetX,
        offsetY,
        applyScale: this.trackerState.trackScale,
        use3DDepth: this._shouldUseTrack3DDepth(),
        applyTilt3D: this.trackerState.trackTilt3D,
        autoTrim: true,
        maxEndFrame: srcLayer.endFrame,
        projWidth: this.project.width,
        projHeight: this.project.height,
        exitMode: this.trackerState.exitMode
      });
      this.selectedLayerId = txtLayer.id;
    });
    this.trackerState.active = false;
    this.syncTrackerOverlay();
    this.hideOpenSheets();
    this.showToast('Pinned new Text to 3D tracked path');
  }

  pinExistingLayerToTrack(srcLayer, targetLayerId) {
    if (!srcLayer?.trackData?.points?.length) return this.showToast('Track the video target first');
    const target = this.project.layers.find((l) => l.id === targetLayerId);
    if (!target) return;

    const anchorPt = srcLayer.trackData.points.find((p) => p.frame === srcLayer.trackData.anchorFrame) || srcLayer.trackData.points[0];
    const curTf = KeyframeEngine.getTransformAtFrame(target, anchorPt.frame);
    const dx = curTf.x - anchorPt.x;
    const dy = curTf.y - anchorPt.y;
    const keepOffset = Math.hypot(dx, dy) < Math.max(this.project.width, this.project.height) * 0.45;

    this.mutateProject(() => {
      TrackerEngine.applyTrackToLayer(target, srcLayer.trackData, {
        offsetX: keepOffset ? dx : 0,
        offsetY: keepOffset ? dy : 0,
        applyScale: this.trackerState.trackScale,
        use3DDepth: this._shouldUseTrack3DDepth(),
        applyTilt3D: this.trackerState.trackTilt3D,
        autoTrim: true,
        maxEndFrame: srcLayer.endFrame,
        projWidth: this.project.width,
        projHeight: this.project.height,
        exitMode: this.trackerState.exitMode
      });
      this.selectedLayerId = target.id;
    });
    this.trackerState.active = false;
    this.syncTrackerOverlay();
    this.hideOpenSheets();
    this.showToast(`Pinned "${target.name}" to 3D tracked path`);
  }

  updatePinnedTrackedText(layerId, newText) {
    const layer = this.project.layers.find((l) => l.id === layerId && l.type === 'text');
    const clean = String(newText || '').trim();
    if (!layer || !clean) return;
    this.mutateProject(() => {
      if (!layer.textProps) layer.textProps = {};
      layer.textProps.text = clean;
      layer.name = clean.slice(0, 18);
    });
    this.showToast(`Teks ter-pin diubah ke "${layer.name}" tanpa track ulang`);
  }

  _invalidateAfterFontReady(shouldRender = true) {
    this._nativeTexTokens?.clear?.();
    this._lastNativeSceneJsonSent = '';
    this.renderer?.clearFontRasterCache?.();
    this.panels?.textTplThumbCache?.clear?.();
    if (shouldRender && this.project) {
      this.renderPreview();
    }
  }

  async ensureCanvasFontLoaded(family, weight = '400', italic = false, deferRender = false) {
    if (!family || /^(sans-serif|serif|monospace|cursive|system-ui)$/i.test(String(family))) return;
    if (typeof document === 'undefined' || !document.fonts?.load) return;
    const rawW = String(weight || '400').trim().toLowerCase();
    const w = rawW === 'normal' ? '400' : (rawW === 'bold' ? '700' : (rawW || '400'));
    const st = italic ? 'italic' : 'normal';
    const prefix = italic ? 'italic ' : '';
    const descriptor = `${prefix}${w} 32px "${family}"`;
    const fallbackDesc = w !== '400' ? `${prefix}400 32px "${family}"` : null;
    const key = `${family}|${w}|${st}`;
    const checkFn = typeof document.fonts.check === 'function' ? document.fonts.check.bind(document.fonts) : null;
    if (this._loadedFontKeys.has(key)) {
      const stillLoaded = checkFn ? checkFn(descriptor) : true;
      if (stillLoaded) return;
      this._loadedFontKeys.delete(key);
    }
    if (checkFn && checkFn(descriptor)) {
      this._loadedFontKeys.add(key);
      return;
    }
    if (!this._fontLoadPromises) this._fontLoadPromises = new Map();
    const isPriority = !deferRender;
    let loadPromise = this._fontLoadPromises.get(key);
    if (!loadPromise) {
      if (isPriority) this._priorityFontLoading = (this._priorityFontLoading || 0) + 1;
      let timer = null;
      loadPromise = Promise.race([
        (async () => {
          await Promise.allSettled([document.fonts.load(descriptor)]);
          if (fallbackDesc && (!checkFn || !checkFn(descriptor))) {
            await Promise.allSettled([document.fonts.load(fallbackDesc)]);
          }
        })(),
        new Promise((resolve) => { timer = setTimeout(resolve, 1500); })
      ]).finally(() => {
        if (timer) clearTimeout(timer);
        this._fontLoadPromises?.delete(key);
        if (isPriority) this._priorityFontLoading = Math.max(0, (this._priorityFontLoading || 1) - 1);
      });
      this._fontLoadPromises.set(key, loadPromise);
    }
    try {
      await loadPromise;
      const isNowLoaded = !checkFn || checkFn(descriptor) || (fallbackDesc ? checkFn(fallbackDesc) : false);
      if (isNowLoaded) {
        this._loadedFontKeys.add(key);
      }
      if (!deferRender) {
        this._invalidateAfterFontReady(true);
      }
    } catch {}
  }

  async preloadUsedProjectFonts() {
    const layers = this.project?.layers || [];
    const promises = [];
    for (const l of layers) {
      if (l?.type === 'text' && l.textProps?.fontFamily) {
        promises.push(this.ensureCanvasFontLoaded(l.textProps.fontFamily, l.textProps.fontWeight, l.textProps.italic, true));
      }
    }
    if (promises.length > 0) {
      await Promise.allSettled(promises);
      this._invalidateAfterFontReady(true);
    }
  }

  async registerFontFace(fontItem) {
    try {
      let face;
      try {
        face = new FontFace(fontItem.name, `url("${fontItem.url}")`, { weight: '100 900', style: 'normal' });
      } catch {
        face = new FontFace(fontItem.name, `url("${fontItem.url}")`);
      }
      const loaded = await face.load();
      document.fonts.add(loaded);
      this._loadedFontKeys?.add?.(`${fontItem.name}|400|normal`);
      this._loadedFontKeys?.add?.(`${fontItem.name}|700|normal`);
      this._loadedFontKeys?.add?.(`${fontItem.name}|800|normal`);
      this._invalidateAfterFontReady(true);
    } catch {}
  }

  importCustomFont() {
    if (window.AndroidBridge?.pickFontFile) {
      window.AndroidBridge.pickFontFile();
    } else {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.ttf,.otf,.woff,.woff2';
      inp.onchange = async () => {
        const f = inp.files?.[0];
        if (!f) return;
        const url = URL.createObjectURL(f);
        const name = f.name.replace(/\.[^.]+$/, '');
        window.__mfNative.onFontImported({ id: `f_${Date.now()}`, name, fileName: f.name, url });
      };
      inp.click();
    }
  }

  async autoMatchLayerColor(layer, existingPoolLayers, opts = {}) {
    if (!layer || !this.colorMatchEngine) return null;
    if (!opts.force && this.project.settings?.autoColorMatch === false) return null;
    if (!this.project.layers.some((l) => l.id === layer.id)) return null;

    const result = await this.colorMatchEngine.autoMatchLayerToTimeline(
      this.project,
      layer,
      existingPoolLayers,
      this.mediaMap,
      opts.intensity ?? (layer.colorMatch?.intensity ?? 0.78)
    );
    if (result) {
      this.renderPreview();
      this.refreshTimelineOnly();
      this.panels.renderAdjustPanel();
      this.scheduleAutosave();
      if (!opts.silent) {
        this.showToast(`Color matched "${layer.name}" to timeline palette`);
      }
    }
    return result;
  }

  async matchSelectedToTimelinePalette() {
    const layer = this.getSelectedLayer();
    if (!layer || (layer.type !== 'video' && layer.type !== 'image')) {
      return this.showToast('Select a video or image layer first');
    }
    const existingOthers = this.project.layers.filter((l) => l.id !== layer.id);
    if (existingOthers.length === 0) {
      return this.showToast('Add at least one other visual clip to match');
    }
    await this.taskQueue.enqueue('Auto Color Match', async (report) => {
      report(30, 'Menganalisis palet timeline...');
      this.pushUndo();
      const res = await this.autoMatchLayerColor(layer, existingOthers, { force: true, silent: true });
      report(100, res ? 'Warna disamakan' : 'Palet belum siap');
      if (res) {
        this.showToast('Matched color palette to existing timeline');
      } else {
        this.showToast('No visual palette found on existing timeline');
      }
    }, layer.name || 'Clip');
  }

  isMediaItemReady(item) {
    if (!item) return false;
    if (item.importStage === 'error') return false;
    if (item.importing === true) return false;
    if (Number.isFinite(Number(item.progressPct)) && Number(item.progressPct) < 100) return false;
    if (item.type === 'video' && (item.proxyStatus === 'queued' || item.proxyStatus === 'processing')) return false;
    return true;
  }

  async _applyCompletedImportIntent(imported, intent) {
    if (!Array.isArray(imported) || imported.length === 0) return;
    if (intent === 'replace_selected' && this.getSelectedLayer()) {
      await Promise.race([
        this.replaceSelectedWithMedia(imported[0]),
        new Promise((res) => setTimeout(res, 2500))
      ]);
      this.panels.renderMediaLibrary(this.mediaItems, { force: true });
      return;
    }
    if (intent === 'model3d_add') {
      this.mediaPickerContext = null;
      this.panels.renderMediaLibrary(this.mediaItems, { force: true });
      let createdModelLayer = null;
      this.mutateProject(() => {
        for (const item of imported) {
          const modelItem = item.type === 'model3d' ? item : { ...item, type: 'model3d' };
          const layer = TimelineEngine.createModel3DLayer(this.project, modelItem, this.currentFrame);
          TimelineEngine.addLayer(this.project, layer);
          TimelineEngine.normalizeTrackZOrder(this.project);
          createdModelLayer = layer;
        }
        if (createdModelLayer) this.selectedLayerId = createdModelLayer.id;
      });
      if (!this.viewport3D?.enabled) {
        this.setViewport3DEnabled(true);
      }
      this.hideOpenSheets();
      this.openSheet('sheetModel3D');
      this.showToast(`Model 3D (${createdModelLayer?.name || imported[0]?.name || 'GLB'}) ditambahkan`);
      return;
    }
    if (intent === 'main_append' || intent === 'overlay_at_playhead' || intent === 'audio_at_playhead') {
      this.mediaPickerContext = null;
      this.panels.renderMediaLibrary(this.mediaItems, { force: true });
      const existingBeforeImport = [...this.project.layers];
      const shouldAutoMatchRatio = TimelineEngine.shouldAutoMatchFirstMedia(this.project, existingBeforeImport);
      const createdLayers = [];
      let cursor = intent === 'main_append'
        ? TimelineEngine.getMainTrackEndFrame(this.project)
        : this.currentFrame;

      let firstCreated = null;
      let lastCreated = null;
      let matchedRatioLabel = '';
      let matchedFpsLabel = '';
      this.mutateProject(() => {
        if (shouldAutoMatchRatio && (intent === 'main_append' || intent === 'overlay_at_playhead')) {
          const firstVis = imported.find((m) => (m.type === 'video' || m.type === 'image') && m.width > 0 && m.height > 0);
          if (firstVis) {
            TimelineEngine.applyAutoRatioFromMedia(this.project, firstVis.width, firstVis.height);
            matchedRatioLabel = this.project.settings?.autoMatchedRatioLabel || `${this.project.width}x${this.project.height}`;
          }
        }
        for (const item of imported) {
          if (intent === 'main_append' && item.type !== 'audio') {
            const layer = TimelineEngine.createMediaLayer(this.project, item, cursor, {
              trackRole: 'main',
              fillCanvas: true
            });
            TimelineEngine.addToMainTrack(this.project, layer);
            createdLayers.push(layer);
            if (!firstCreated) firstCreated = layer;
            lastCreated = layer;
            cursor = layer.endFrame;
          } else {
            const role = (intent === 'overlay_at_playhead' && item.type !== 'audio') ? 'overlay' : null;
            const layer = TimelineEngine.createMediaLayer(this.project, item, cursor, {
              trackRole: role,
              fillCanvas: Boolean(shouldAutoMatchRatio && item === imported.find((m) => m.type === 'video' || m.type === 'image'))
            });
            TimelineEngine.addLayer(this.project, layer);
            TimelineEngine.normalizeTrackZOrder(this.project);
            createdLayers.push(layer);
            if (!firstCreated) firstCreated = layer;
            lastCreated = layer;
            cursor = layer.endFrame;
          }
        }
        if (lastCreated) this.selectedLayerId = lastCreated.id;
      });
      if (matchedRatioLabel) {
        this.renderer?.markPreviewLayoutDirty?.();
        this._lastNativeViewportSig = '';
        this.syncNativePreviewViewport(true);
      }
      if (matchedFpsLabel) {
        this.renderer?.invalidateNativeStaticScene?.();
        this.renderer?.invalidateNativeBakedChunk?.();
        this.updateExportSpecPill();
      }
      this.hideOpenSheets();
      if (firstCreated) {
        await Promise.race([
          this.seekToFrame(firstCreated.startFrame),
          new Promise((res) => setTimeout(res, 2000))
        ]);
      }
      const pool = [...existingBeforeImport];
      let matchedAny = false;
      for (const created of createdLayers) {
        if ((created.type === 'video' || created.type === 'image') && pool.length > 0) {
          try {
            const matched = await Promise.race([
              this.autoMatchLayerColor(created, pool, { silent: true }),
              new Promise((res) => setTimeout(() => res(false), 1600))
            ]);
            if (matched) matchedAny = true;
          } catch {}
        }
        if (created.type === 'video' || created.type === 'image') {
          pool.push(created);
        }
      }
      const ratioNote = matchedRatioLabel ? ` · Rasio ${matchedRatioLabel}` : '';
      const fpsNote = matchedFpsLabel ? ` · ${matchedFpsLabel}` : '';
      this.showToast(
        matchedAny
          ? `Added ${imported.length} clip(s)${ratioNote}${fpsNote} · Auto color matched`
          : `Added ${imported.length} clip(s) to timeline${ratioNote}${fpsNote}`
      );
    }
  }

  async addMediaToTimeline(mediaItem, opts = {}) {
    if (!this.isMediaItemReady(mediaItem)) {
      this.showToast('Media masih diproses, tunggu hingga 100% siap');
      return;
    }
    if (this.activeMediaPreviewId) {
      this.closeMediaPreview({ skipRestore: true });
    }
    const existingBefore = [...this.project.layers];
    const shouldAutoMatchRatio = TimelineEngine.shouldAutoMatchFirstMedia(this.project, existingBefore);
    const asOverlay = Boolean(opts.asOverlay || this.mediaPickerContext === 'overlay');
    this.mediaPickerContext = null;

    let createdLayer = null;
    let matchedRatioLabel = '';
    let matchedFpsLabel = '';
    this.mutateProject(() => {
      if (
        shouldAutoMatchRatio &&
        (mediaItem.type === 'video' || mediaItem.type === 'image') &&
        mediaItem.width > 0 &&
        mediaItem.height > 0
      ) {
        TimelineEngine.applyAutoRatioFromMedia(this.project, mediaItem.width, mediaItem.height);
        matchedRatioLabel = this.project.settings?.autoMatchedRatioLabel || `${this.project.width}x${this.project.height}`;
      }
      if (mediaItem.type === 'model3d' || mediaItem.type === 'audio' || asOverlay) {
        createdLayer = TimelineEngine.createMediaLayer(this.project, mediaItem, this.currentFrame, {
          trackRole: mediaItem.type === 'audio' ? null : 'overlay',
          fillCanvas: Boolean(shouldAutoMatchRatio && mediaItem.type !== 'audio' && mediaItem.type !== 'model3d')
        });
        TimelineEngine.addLayer(this.project, createdLayer);
        TimelineEngine.normalizeTrackZOrder(this.project);
      } else {
        createdLayer = TimelineEngine.createMediaLayer(this.project, mediaItem, 0, {
          trackRole: 'main',
          fillCanvas: true
        });
        TimelineEngine.addToMainTrack(this.project, createdLayer);
      }
      this.selectedLayerId = createdLayer.id;
    });
    if (matchedRatioLabel) {
      this.renderer?.markPreviewLayoutDirty?.();
      this._lastNativeViewportSig = '';
      this.syncNativePreviewViewport(true);
    }
    if (matchedFpsLabel) {
      this.renderer?.invalidateNativeStaticScene?.();
      this.renderer?.invalidateNativeBakedChunk?.();
      this.updateExportSpecPill();
    }
    this.hideOpenSheets();
    if (mediaItem.type === 'model3d') {
      if (!this.viewport3D?.enabled) this.setViewport3DEnabled(true);
      this.openSheet('sheetModel3D');
    }
    const targetName = mediaItem.type === 'model3d' ? '3D World' : (asOverlay && mediaItem.type !== 'audio' ? 'Overlay' : 'Main Track');
    const autoTags = [
      matchedRatioLabel ? `Rasio ${matchedRatioLabel}` : '',
      matchedFpsLabel || ''
    ].filter(Boolean).join(' · ');
    this.showToast(
      autoTags
        ? `Added "${mediaItem.name}" · ${autoTags}`
        : `Added "${mediaItem.name}" to ${targetName}`
    );

    if (createdLayer && (mediaItem.type === 'video' || mediaItem.type === 'image')) {
      await this.autoMatchLayerColor(createdLayer, existingBefore);
    }
  }

  _fmtMediaPrevSec(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  _bindMediaPreviewOverlayEvents() {
    if (this._mediaPreviewBound) return;
    this._mediaPreviewBound = true;
    const vid = document.getElementById('mediaPreviewVideo');
    const aud = document.getElementById('mediaPreviewAudio');
    const btnPlay = document.getElementById('btnMediaPrevPlayPause');
    const iconPlay = document.getElementById('iconMediaPrevPlayPause');
    const rng = document.getElementById('rngMediaPrevSeek');
    const lblTime = document.getElementById('lblMediaPrevTime');
    const btnAdd = document.getElementById('btnMediaPrevAdd');
    const btnClose = document.getElementById('btnMediaPrevClose');

    const activePlayer = () => {
      const item = this._activeMediaPreviewItem;
      if (!item) return null;
      return item.type === 'video' ? vid : item.type === 'audio' ? aud : null;
    };
    const syncPlayerUI = () => {
      const p = activePlayer();
      if (!p) return;
      const dur = Number.isFinite(p.duration) && p.duration > 0 ? p.duration : ((this._activeMediaPreviewItem?.durationMs || 5000) / 1000);
      const cur = Math.max(0, Math.min(dur, p.currentTime || 0));
      if (rng && !this._mediaPrevSeeking) {
        rng.value = String(Math.round((cur / Math.max(0.01, dur)) * 1000));
      }
      if (lblTime) lblTime.textContent = `${this._fmtMediaPrevSec(cur)} / ${this._fmtMediaPrevSec(dur)}`;
      if (iconPlay) iconPlay.className = p.paused ? 'bi bi-play-fill' : 'bi bi-pause-fill';
    };

    [vid, aud].forEach((el) => {
      if (!el) return;
      el.addEventListener('loadedmetadata', syncPlayerUI);
      el.addEventListener('timeupdate', syncPlayerUI);
      el.addEventListener('play', syncPlayerUI);
      el.addEventListener('pause', syncPlayerUI);
      el.addEventListener('ended', syncPlayerUI);
    });

    btnPlay?.addEventListener('click', () => {
      const p = activePlayer();
      if (!p) return;
      if (p.paused) {
        if (p.ended) {
          try { p.currentTime = 0; } catch {}
        }
        p.play?.().catch?.(() => {});
      } else {
        p.pause?.();
      }
      syncPlayerUI();
    });

    if (rng) {
      rng.addEventListener('pointerdown', () => { this._mediaPrevSeeking = true; });
      rng.addEventListener('pointerup', () => { this._mediaPrevSeeking = false; });
      rng.addEventListener('input', () => {
        const p = activePlayer();
        if (!p) return;
        const dur = Number.isFinite(p.duration) && p.duration > 0 ? p.duration : ((this._activeMediaPreviewItem?.durationMs || 5000) / 1000);
        const target = (Number(rng.value || 0) / 1000) * dur;
        try { p.currentTime = target; } catch {}
        if (lblTime) lblTime.textContent = `${this._fmtMediaPrevSec(target)} / ${this._fmtMediaPrevSec(dur)}`;
      });
    }

    btnAdd?.addEventListener('click', async () => {
      const item = this._activeMediaPreviewItem;
      if (!item) return;
      this.closeMediaPreview({ skipRestore: true });
      if (this.mediaPickerContext === 'replace' && this.getSelectedLayer()) {
        await this.replaceSelectedWithMedia(item);
      } else {
        await this.addMediaToTimeline(item);
      }
    });

    btnClose?.addEventListener('click', () => {
      this.closeMediaPreview();
    });
  }

  previewMediaLibraryItem(item) {
    if (!item) return;
    if (!this.isMediaItemReady(item)) {
      this.showToast('Media masih diproses, tunggu hingga 100% siap');
      return;
    }
    this._bindMediaPreviewOverlayEvents();
    if (this.isPlaying) this.pause();

    this.activeMediaPreviewId = item.id;
    this._activeMediaPreviewItem = item;
    this._lastNativeViewportSig = '';
    try { window.AndroidBridge?.updateNativePreviewViewport?.(0, 0, 0, 0, false); } catch {}

    const sheetEl = document.getElementById('sheetMedia');
    if (sheetEl) bootstrap.Offcanvas.getInstance(sheetEl)?.hide();

    const overlay = document.getElementById('mediaPreviewOverlay');
    const vid = document.getElementById('mediaPreviewVideo');
    const img = document.getElementById('mediaPreviewImg');
    const aud = document.getElementById('mediaPreviewAudio');
    const audBox = document.getElementById('mediaPreviewAudioBox');
    const lblName = document.getElementById('lblMediaPrevName');
    const lblTime = document.getElementById('lblMediaPrevTime');
    const lblAudTitle = document.getElementById('lblMediaPrevAudioTitle');
    const lblAudMeta = document.getElementById('lblMediaPrevAudioMeta');
    const seekWrap = document.getElementById('mediaPreviewSeekWrap');
    const btnPlay = document.getElementById('btnMediaPrevPlayPause');
    const iconPlay = document.getElementById('iconMediaPrevPlayPause');
    const rng = document.getElementById('rngMediaPrevSeek');

    if (vid) {
      try { vid.pause(); } catch {}
      vid.removeAttribute('src');
      vid.classList.add('d-none');
    }
    if (aud) {
      try { aud.pause(); } catch {}
      aud.removeAttribute('src');
    }
    if (img) {
      img.removeAttribute('src');
      img.classList.add('d-none');
    }
    audBox?.classList.add('d-none');

    if (lblName) lblName.textContent = item.name || 'Media Preview';
    const durSec = (Number(item.durationMs) || 5000) / 1000;
    if (rng) rng.value = '0';

    if (item.type === 'video' && vid) {
      vid.src = item.url || item.proxyUrl || '';
      vid.muted = false;
      vid.currentTime = 0;
      vid.classList.remove('d-none');
      seekWrap?.classList.remove('d-none');
      btnPlay?.classList.remove('d-none');
      if (lblTime) lblTime.textContent = `00:00 / ${this._fmtMediaPrevSec(durSec)}`;
      if (iconPlay) iconPlay.className = 'bi bi-pause-fill';
      vid.play?.().catch?.(() => {
        if (iconPlay) iconPlay.className = 'bi bi-play-fill';
      });
    } else if (item.type === 'audio' && aud) {
      aud.src = item.url || '';
      aud.currentTime = 0;
      audBox?.classList.remove('d-none');
      if (lblAudTitle) lblAudTitle.textContent = item.name || 'Audio Track';
      if (lblAudMeta) lblAudMeta.textContent = `Audio · ${this._fmtMediaPrevSec(durSec)}`;
      seekWrap?.classList.remove('d-none');
      btnPlay?.classList.remove('d-none');
      if (lblTime) lblTime.textContent = `00:00 / ${this._fmtMediaPrevSec(durSec)}`;
      if (iconPlay) iconPlay.className = 'bi bi-pause-fill';
      aud.play?.().catch?.(() => {
        if (iconPlay) iconPlay.className = 'bi bi-play-fill';
      });
    } else if (img) {
      img.src = item.url || item.thumbUrl || '';
      img.classList.remove('d-none');
      seekWrap?.classList.add('d-none');
      btnPlay?.classList.add('d-none');
      if (lblTime) lblTime.textContent = `${item.width || 1280}×${item.height || 720}`;
    }

    overlay?.classList.remove('d-none');
    this.panels.renderMediaLibrary(this.mediaItems, { force: true });
  }

  closeMediaPreview(opts = {}) {
    const hadPreview = Boolean(this.activeMediaPreviewId);
    this.activeMediaPreviewId = null;
    this._activeMediaPreviewItem = null;
    this._mediaPrevSeeking = false;
    const overlay = document.getElementById('mediaPreviewOverlay');
    const vid = document.getElementById('mediaPreviewVideo');
    const img = document.getElementById('mediaPreviewImg');
    const aud = document.getElementById('mediaPreviewAudio');
    if (vid) {
      try { vid.pause(); } catch {}
      vid.removeAttribute('src');
      vid.classList.add('d-none');
    }
    if (aud) {
      try { aud.pause(); } catch {}
      aud.removeAttribute('src');
    }
    if (img) {
      img.removeAttribute('src');
      img.classList.add('d-none');
    }
    overlay?.classList.add('d-none');
    if (hadPreview && !opts.skipRestore) {
      this._lastNativeViewportSig = '';
      this.syncNativePreviewViewport(true);
      this.renderPreview();
    }
    if (hadPreview) {
      this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
    }
  }

  addEnvironmentLayerAndOpen(presetId = 'spheres') {
    const triggerTitle = this._pendingTriggerButtonLabel || 'Environment';
    const layer = TimelineEngine.createEnvironmentLayer(this.project, presetId, this.currentFrame);
    this._lastNativeSceneJsonSent = '';
    this.renderer?.invalidateNativeBakedChunk?.();
    this.mutateProject(() => {
      TimelineEngine.addLayer(this.project, layer);
      TimelineEngine.normalizeTrackZOrder(this.project);
      this.selectedLayerId = layer.id;
    });
    if (!this.viewport3D?.enabled) {
      this.setViewport3DEnabled(true);
    } else {
      this.renderPreview();
    }
    this.openSheet('sheetEnvironment', null, null, triggerTitle);
    this.showToast(`Environment 3D (${layer.name}) ditambahkan`);
    return layer;
  }

  addLight3DLayerAndOpen(lightType = 'spot') {
    const triggerTitle = this._pendingTriggerButtonLabel || 'Lampu 3D';
    const layer = TimelineEngine.createLight3DLayer(this.project, lightType, this.currentFrame);
    this._lastNativeSceneJsonSent = '';
    this.renderer?.invalidateNativeBakedChunk?.();
    this.mutateProject(() => {
      TimelineEngine.addLayer(this.project, layer);
      TimelineEngine.normalizeTrackZOrder(this.project);
      this.selectedLayerId = layer.id;
    });
    if (!this.viewport3D?.enabled) {
      this.setViewport3DEnabled(true);
    } else {
      this.renderPreview();
    }
    this.openSheet('sheetLight3D', null, null, triggerTitle);
    this.showToast(`Lampu 3D (${layer.name}) ditambahkan`);
    return layer;
  }

  pruneAllUnusedCaches() {
    this.renderer?.pruneUnusedCaches?.(this.project);
    this.audioEngine?.pruneUnusedCaches?.(this.project);
    this.timelineView?.pruneFilmstripCache?.(this.project);
    if (this.project?.layers) {
      const keepLayerIds = new Set();
      const keepKeys = [];
      for (const l of this.project.layers) {
        keepLayerIds.add(l.id);
        keepKeys.push(l.id, `${l.id}__img`, `${l.id}__vid`, `${l.id}__autobg`, `${l.id}__bgblur`, `${l.id}__env`, `${l.id}__charatlas`);
      }
      GsapMotionEngine.pruneCachesForProject(keepLayerIds);
      const keepSet = new Set(keepKeys);
      for (const k of [...this._nativeTexTokens.keys()]) {
        if (!keepSet.has(k)) this._nativeTexTokens.delete(k);
      }
      try {
        window.AndroidBridge?.pruneNativeTextures?.(JSON.stringify(keepKeys));
      } catch {}
    }
  }

  async refreshMediaStorageStats() {
    const lbl = document.getElementById('lblStorageStats');
    if (!lbl) return;
    const totalMediaBytes = (this.mediaItems || []).reduce((acc, m) => acc + (Number(m?.sizeBytes) || 0), 0);
    let nativeExtra = '';
    if (window.AndroidBridge?.getStorageStatsJson) {
      try {
        const stats = JSON.parse(window.AndroidBridge.getStorageStatsJson() || '{}');
        if (Number.isFinite(stats.totalBytes)) {
          nativeExtra = ` · Cache/File Internal: ${formatBytes(stats.totalBytes)}`;
        }
      } catch {}
    }
    lbl.textContent = `Total Media Library: ${formatBytes(totalMediaBytes)}${nativeExtra}`;
  }

  async cleanupUnusedMediaAndCache() {
    const savedProjects = await ProjectStorage.listProjects();
    const usedIds = new Set();
    const collectFrom = (proj) => {
      if (!proj || !Array.isArray(proj.layers)) return;
      for (const l of proj.layers) {
        if (l?.mediaId) usedIds.add(l.mediaId);
      }
    };
    collectFrom(this.project);
    for (const p of savedProjects) {
      if (p?.id !== this.project?.id) collectFrom(p);
    }

    const unusedItems = (this.mediaItems || []).filter((m) => m && !usedIds.has(m.id));
    let removeUnused = false;
    if (unusedItems.length > 0) {
      removeUnused = typeof window === 'undefined' || typeof window.confirm !== 'function'
        ? true
        : window.confirm(
            `Ditemukan ${unusedItems.length} file media yang tidak dipakai di project mana pun. Hapus file tak terpakai & bersihkan cache RAM?`
          );
    }

    await this.taskQueue.enqueue('Membersihkan Cache & Media', async (report) => {
      if (removeUnused) {
        for (let i = 0; i < unusedItems.length; i++) {
          const item = unusedItems[i];
          report(10 + Math.round(((i + 1) / Math.max(1, unusedItems.length)) * 55), `Menghapus ${item.name || 'media'}...`);
          await ProjectStorage.deleteMediaItem(item.id);
          this.audioEngine?.purgeMediaCache?.(item.id);
          this.renderer?.purgeMediaCache?.(item.id);
          this.colorMatchEngine?.purgeMediaCache?.(item.id);
          this.timelineView?.filmstripCache?.delete(item.id);
          if (typeof item.url === 'string' && item.url.startsWith('blob:')) {
            try { URL.revokeObjectURL(item.url); } catch {}
          }
          if (typeof item.thumbUrl === 'string' && item.thumbUrl.startsWith('blob:') && item.thumbUrl !== item.url) {
            try { URL.revokeObjectURL(item.thumbUrl); } catch {}
          }
          if (window.AndroidBridge?.deleteMediaFile && item.fileName) {
            window.AndroidBridge.deleteMediaFile(item.fileName);
          }
        }
        const deletedIds = new Set(unusedItems.map((m) => m.id));
        this.mediaItems = this.mediaItems.filter((m) => !deletedIds.has(m.id));
        this.rebuildMediaMap();
      }

      report(72, 'Membersihkan buffer RAM...');
      this.pruneAllUnusedCaches();
      this.panels?.filterThumbCache?.clear?.();

      let orphanRes = { deletedCount: 0, freedBytes: 0 };
      if (window.AndroidBridge?.cleanupUnusedNativeFiles) {
        try {
          const keepScan = await ProjectStorage.collectKeepFileNames(this.project);
          const keepFiles = keepScan?.keepFiles
            ? keepScan.keepFiles
            : (this.mediaItems || []).flatMap((m) => [m?.fileName, m?.proxyFileName].filter(Boolean));
          orphanRes = JSON.parse(window.AndroidBridge.cleanupUnusedNativeFiles(JSON.stringify(keepFiles)) || '{}');
        } catch {}
      }

      this._syncProjectMediaRefsFromItems();
      this.panels.renderMediaLibrary(this.mediaItems, { force: true });
      await this.refreshMediaStorageStats();
      report(100, 'Pembersihan selesai');
      const removedCount = (removeUnused ? unusedItems.length : 0) + (Number(orphanRes.deletedCount) || 0);
      const freedMsg = orphanRes.freedBytes > 0 ? ` (${formatBytes(orphanRes.freedBytes)} dibebaskan)` : '';
      this.showToast(
        removedCount > 0
          ? `Cache dibersihkan · ${removedCount} file tak terpakai dihapus${freedMsg}`
          : 'Cache RAM & thumbnail dibersihkan'
      );
    }, 'Memindai cache...');
  }

  refreshSettingsCacheStats() {
    const lbl = document.getElementById('lblSettingsCacheStats');
    if (!lbl) return;
    let cacheBytes = 0;
    if (window.AndroidBridge?.getStorageStatsJson) {
      try {
        const stats = JSON.parse(window.AndroidBridge.getStorageStatsJson() || '{}');
        cacheBytes = Number(stats.cacheBytes ?? stats.exportBytes ?? 0);
      } catch {}
    }
    const filmstripCount = this.timelineView?.filmstripCache?.size || 0;
    const filterCount = this.panels?.filterThumbCache?.size || 0;
    const memHints = filmstripCount + filterCount;
    if (cacheBytes > 0) {
      lbl.textContent = `Temp cache & expired exports: ${formatBytes(cacheBytes)} · Saved media stays safe`;
    } else if (memHints > 0) {
      lbl.textContent = `${memHints} cached preview buffers in RAM · Saved project media stays safe`;
    } else {
      lbl.textContent = 'Temp previews, RAM buffers & expired exports · Saved media stays safe';
    }
  }

  async clearTemporaryCacheSafely(triggerBtn = null) {
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      await this.taskQueue.enqueue('Membersihkan Cache Sementara', async (report) => {
        report(30, 'Membersihkan buffer RAM...');
        this.pruneAllUnusedCaches();
        this.renderer?.handleMemoryPressure?.(100, this.project);
        this.panels?.filterThumbCache?.clear?.();
        this.timelineView?.filmstripCache?.clear?.();
        report(70, 'Menghapus file temp...');
        const res = await ProjectStorage.clearSafeTempCache(this.project);
        await this.refreshMediaStorageStats();
        this.refreshSettingsCacheStats();
        this.renderPreview();
        this._telemetryLogStore?.record(
          'ram',
          `Cache dibersihkan manual (${res.deletedCount || 0} file temp, ${formatBytes(res.freedBytes || 0)} dibebaskan)`,
          'ok',
          `clear_cache_${Date.now()}`
        );
        report(100, 'Cache bersih');
        const freedMsg = res.freedBytes > 0 ? ` (${formatBytes(res.freedBytes)} freed)` : '';
        const countMsg = res.deletedCount > 0 ? ` · ${res.deletedCount} temp files removed` : '';
        this.showToast(`Temporary cache cleared safely${countMsg}${freedMsg}`);
      }, 'Membersihkan...');
    } catch {
      this.showToast('Temporary RAM cache cleared');
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
    }
  }

  async deleteMediaFromLibrary(mediaItem) {
    if (!mediaItem || (!this.isMediaItemReady(mediaItem) && mediaItem.importStage !== 'error')) {
      this.showToast('Tidak dapat menghapus media yang sedang diproses');
      return;
    }

    this.mediaItems = (this.mediaItems || []).filter((m) => m && m.id !== mediaItem.id);
    this.rebuildMediaMap();
    this._syncProjectMediaRefsFromItems();
    if (this.project?.id) {
      try { await ProjectStorage.saveProject(this.project); } catch {}
    }

    let idUsedElsewhere = false;
    let fileUsedElsewhere = false;
    let proxyUsedElsewhere = false;
    try {
      const allProjects = await ProjectStorage.listProjects();
      const targetProxy = String(mediaItem.proxyFileName || '').trim();
      const targetFile = String(mediaItem.fileName || '').trim();
      for (const p of (allProjects || [])) {
        if (!p || p.id === this.project?.id) continue;
        for (const l of (p.layers || [])) {
          if (!l) continue;
          if (l.mediaId === mediaItem.id) idUsedElsewhere = true;
          if (targetFile && l.fileName === targetFile) fileUsedElsewhere = true;
        }
        for (const r of (p.mediaRefs || [])) {
          const rid = typeof r === 'string' ? r : r?.id;
          if (rid === mediaItem.id) idUsedElsewhere = true;
          if (r && typeof r === 'object') {
            if (targetFile && r.fileName === targetFile) fileUsedElsewhere = true;
            if (targetProxy && r.proxyFileName === targetProxy) proxyUsedElsewhere = true;
          }
        }
      }
      if (!proxyUsedElsewhere && targetProxy) {
        const cat = await ProjectStorage.listMediaItems();
        proxyUsedElsewhere = (cat || []).some(
          (c) => c && c.id !== mediaItem.id && c.proxyFileName === targetProxy
        );
      }
    } catch {}

    this.audioEngine.purgeMediaCache(mediaItem.id);
    this.renderer.purgeMediaCache(mediaItem.id);
    this.colorMatchEngine?.purgeMediaCache(mediaItem.id);
    this.timelineView?.filmstripCache?.delete(mediaItem.id);
    if (typeof mediaItem.url === 'string' && mediaItem.url.startsWith('blob:')) {
      try { URL.revokeObjectURL(mediaItem.url); } catch {}
    }
    if (typeof mediaItem.thumbUrl === 'string' && mediaItem.thumbUrl.startsWith('blob:') && mediaItem.thumbUrl !== mediaItem.url) {
      try { URL.revokeObjectURL(mediaItem.thumbUrl); } catch {}
    }

    if (!idUsedElsewhere) {
      await ProjectStorage.deleteMediaItem(mediaItem.id);
    }
    if (window.AndroidBridge?.deleteMediaFile && mediaItem.fileName && !fileUsedElsewhere && !proxyUsedElsewhere && !idUsedElsewhere) {
      window.AndroidBridge.deleteMediaFile(mediaItem.fileName);
    }

    this.panels.renderMediaLibrary(this.mediaItems, { force: true });
    this.updateAllUI();
  }

  async getSavedProjects() {
    return ProjectStorage.listProjects();
  }

  async loadUserPresets({ force = false } = {}) {
    if (!force && Array.isArray(this.userPresets)) {
      return this.userPresets;
    }
    const list = await ProjectStorage.listUserPresets();
    this.userPresets = Array.isArray(list) ? list : [];
    const badge = document.getElementById('badgeUserPresetCount');
    if (badge) badge.textContent = String(this.userPresets.length);
    return this.userPresets;
  }

  getSelectedLayerIdsForPreset() {
    const ids = new Set();
    if (this.selectedLayerIds && typeof this.selectedLayerIds[Symbol.iterator] === 'function') {
      for (const id of this.selectedLayerIds) if (id) ids.add(id);
    }
    if (this.timelineView?.checkedLayerIds && typeof this.timelineView.checkedLayerIds[Symbol.iterator] === 'function') {
      for (const id of this.timelineView.checkedLayerIds) if (id) ids.add(id);
    }
    if (this.selectedLayerId) ids.add(this.selectedLayerId);
    const valid = new Set((this.project?.layers || []).map((l) => l?.id).filter(Boolean));
    return Array.from(ids).filter((id) => valid.has(id));
  }

  _collectContainerGroupLayerIds(rootGroupId) {
    const allLayers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const result = new Set();
    const queue = [rootGroupId];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (!cur || result.has(cur)) continue;
      const found = allLayers.find((l) => l?.id === cur);
      if (!found) continue;
      result.add(found.id);
      for (const child of allLayers) {
        if (child && child.parentId === found.id && !result.has(child.id)) {
          queue.push(child.id);
        }
      }
    }
    return Array.from(result);
  }

  _findRootGroupIdForLayer(layer) {
    const allLayers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const byId = new Map(allLayers.filter((l) => l?.id).map((l) => [l.id, l]));
    let cur = layer;
    let topGroupId = cur?.type === 'group' ? cur.id : null;
    const seen = new Set();
    while (cur && cur.parentId && !seen.has(cur.parentId)) {
      seen.add(cur.parentId);
      const parent = byId.get(cur.parentId);
      if (!parent) break;
      if (parent.type === 'group') topGroupId = parent.id;
      cur = parent;
    }
    return topGroupId;
  }

  resolvePresetSaveTarget() {
    const allLayers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const selectedIds = this.getSelectedLayerIdsForPreset();
    if (selectedIds.length === 0) {
      return { ready: false, reason: 'none', isGroup: false, layerIds: [], ungroupedIds: [], count: 0, label: '' };
    }

    const byId = new Map(allLayers.filter((l) => l?.id).map((l) => [l.id, l]));
    const selectedLayers = selectedIds.map((id) => byId.get(id)).filter(Boolean);
    if (selectedLayers.length === 0) {
      return { ready: false, reason: 'none', isGroup: false, layerIds: [], ungroupedIds: [], count: 0, label: '' };
    }

    if (selectedLayers.length === 1) {
      const only = selectedLayers[0];
      const rootGroupId = this._findRootGroupIdForLayer(only);
      if (rootGroupId) {
        const groupIds = this._collectContainerGroupLayerIds(rootGroupId);
        const grp = byId.get(rootGroupId);
        return {
          ready: true,
          reason: 'ok',
          isGroup: groupIds.length > 1 || only.type === 'group',
          groupType: 'container',
          layerIds: groupIds,
          ungroupedIds: [],
          count: groupIds.length,
          label: grp?.name || 'Grup'
        };
      }
      if (only.groupId) {
        const siblings = allLayers.filter((l) => l && l.groupId === only.groupId).map((l) => l.id);
        if (siblings.length >= 2) {
          return {
            ready: true,
            reason: 'ok',
            isGroup: true,
            groupType: 'timeline',
            layerIds: siblings,
            ungroupedIds: [],
            count: siblings.length,
            label: `Grup (${siblings.length} item)`
          };
        }
      }
      const singleLabel = only.type === 'text'
        ? (only.textProps?.text?.trim()?.slice(0, 28) || only.name || 'Teks')
        : (only.name || only.type || 'Item');
      return {
        ready: true,
        reason: 'ok',
        isGroup: false,
        groupType: null,
        layerIds: [only.id],
        ungroupedIds: [],
        count: 1,
        label: singleLabel
      };
    }

    // Multiple layers selected: only valid if ALL belong to the exact same group
    const rootGroups = new Set(selectedLayers.map((l) => this._findRootGroupIdForLayer(l)).filter(Boolean));
    if (rootGroups.size === 1 && selectedLayers.every((l) => this._findRootGroupIdForLayer(l) !== null)) {
      const rootGroupId = Array.from(rootGroups)[0];
      const groupIds = this._collectContainerGroupLayerIds(rootGroupId);
      const grp = byId.get(rootGroupId);
      return {
        ready: true,
        reason: 'ok',
        isGroup: true,
        groupType: 'container',
        layerIds: groupIds,
        ungroupedIds: [],
        count: groupIds.length,
        label: grp?.name || 'Grup'
      };
    }

    const timelineGroups = new Set(selectedLayers.map((l) => l.groupId).filter(Boolean));
    if (timelineGroups.size === 1 && selectedLayers.every((l) => Boolean(l.groupId))) {
      const gid = Array.from(timelineGroups)[0];
      const siblings = allLayers.filter((l) => l && l.groupId === gid).map((l) => l.id);
      if (siblings.length >= 2) {
        return {
          ready: true,
          reason: 'ok',
          isGroup: true,
          groupType: 'timeline',
          layerIds: siblings,
          ungroupedIds: [],
          count: siblings.length,
          label: `Grup (${siblings.length} item)`
        };
      }
    }

    return {
      ready: false,
      reason: 'must_group',
      isGroup: false,
      layerIds: [],
      ungroupedIds: selectedLayers.map((l) => l.id),
      count: selectedLayers.length,
      label: ''
    };
  }

  groupSelectedForPreset(layerIds = null) {
    const ids = Array.isArray(layerIds) && layerIds.length > 0 ? layerIds : this.getSelectedLayerIdsForPreset();
    const valid = (this.project?.layers || []).filter((l) => l && ids.includes(l.id) && l.type !== 'group');
    if (valid.length < 2) {
      this.showToast('Pilih minimal 2 item untuk dijadikan grup');
      return null;
    }
    let res = null;
    this.mutateProject(() => {
      res = TimelineEngine.groupTimelineLayers(this.project, valid.map((l) => l.id));
    });
    if (res) {
      this.updateAllUI();
      this.showToast(`${res.count} item berhasil dijadikan grup`);
    }
    return res;
  }

  _classifyPresetLayer(layer, mediaItem = null) {
    if (!layer || typeof layer !== 'object') return 'other';
    if (layer.type === 'text') return 'text';
    if (layer.type === 'shape') return 'shape';
    if (layer.type === 'audio') return 'audio';
    if (layer.type === 'video') return 'video';
    if (layer.type === 'adjustment') return 'effect';
    if (layer.type === 'image') {
      const nameStr = String(layer.name || mediaItem?.name || layer.fileName || mediaItem?.fileName || '').toLowerCase();
      const urlStr = String(layer.mediaUrl || mediaItem?.url || '').toLowerCase();
      const mimeStr = String(mediaItem?.mimeType || '').toLowerCase();
      if (layer.isGif || mediaItem?.isGif || mimeStr.includes('gif') || nameStr.endsWith('.gif') || urlStr.includes('.gif')) {
        return 'gif';
      }
      if (layer.isSticker || layer.stickerSource || mediaItem?.isSticker || mediaItem?.stickerSource || nameStr.includes('sticker') || nameStr.includes('emoji') || nameStr.includes('noto')) {
        return 'sticker';
      }
      return 'image';
    }
    if (layer.type === 'sticker') return 'sticker';
    return 'other';
  }

  _inferPresetCategory(kinds) {
    const unique = Array.from(new Set(kinds));
    if (unique.length === 0) return 'other';
    if (unique.length > 1) return 'combo';
    const only = unique[0];
    if (only === 'text') return 'text';
    if (only === 'shape') return 'shape';
    if (only === 'sticker') return 'sticker';
    if (only === 'audio') return 'audio';
    if (only === 'image' || only === 'video' || only === 'gif') return 'media';
    return 'other';
  }

  _shiftLayerKeyframes(layer, deltaFrames) {
    if (!layer || !layer.keyframes || typeof layer.keyframes !== 'object' || !deltaFrames) return;
    for (const prop of Object.keys(layer.keyframes)) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list)) continue;
      for (const kf of list) {
        if (kf && Number.isFinite(Number(kf.frame))) {
          kf.frame = Math.max(0, Math.round(Number(kf.frame) + deltaFrames));
        }
      }
    }
  }

  _sanitizePresetMediaItem(item) {
    if (!item || typeof item !== 'object' || !item.id) return null;
    const rawUrl = typeof item.url === 'string' ? item.url : '';
    const rawThumb = typeof item.thumbUrl === 'string' ? item.thumbUrl : '';
    const safeUrl = rawUrl.startsWith('blob:') ? '' : rawUrl;
    const safeThumb = rawThumb.startsWith('blob:') ? '' : rawThumb;
    return {
      id: item.id,
      name: item.name || item.fileName || 'Media',
      type: item.type || 'image',
      mimeType: item.mimeType || '',
      fileName: item.fileName || '',
      proxyFileName: item.proxyFileName || '',
      proxyStatus: item.proxyStatus || (item.type === 'video' ? 'skipped' : 'none'),
      url: safeUrl,
      thumbUrl: safeThumb,
      sourceUri: item.sourceUri || '',
      sourcePath: item.sourcePath || '',
      displayPath: item.displayPath || item.sourcePath || '',
      fileFingerprint: item.fileFingerprint || '',
      sizeBytes: Number(item.sizeBytes) || 0,
      lastModified: Number(item.lastModified) || 0,
      width: Number(item.width) || 0,
      height: Number(item.height) || 0,
      durationMs: Number(item.durationMs) || 0,
      durationSec: Number(item.durationSec) || 0,
      isGif: Boolean(item.isGif),
      isSticker: Boolean(item.isSticker),
      stickerSource: item.stickerSource || ''
    };
  }

  async saveLayersAsPreset({ name = '', layerIds = [], category = 'auto' } = {}) {
    const allLayers = Array.isArray(this.project?.layers) ? this.project.layers : [];
    const targetIdSet = new Set((layerIds || []).filter(Boolean));
    const chosen = allLayers.filter((l) => l && targetIdSet.has(l.id));
    if (chosen.length === 0) {
      this.showToast('Pilih 1 item atau 1 grup di timeline untuk disimpan sebagai preset');
      return null;
    }

    if (chosen.length > 1) {
      const sameTimelineGroup = chosen.every((l) => Boolean(l.groupId)) && new Set(chosen.map((l) => l.groupId)).size === 1;
      const sameContainerGroup = chosen.every((l) => this._findRootGroupIdForLayer(l) !== null) && new Set(chosen.map((l) => this._findRootGroupIdForLayer(l))).size === 1;
      if (!sameTimelineGroup && !sameContainerGroup) {
        this.showToast('Jadikan grup dulu di timeline untuk menyimpan beberapa item sebagai preset');
        return null;
      }
    }

    const sorted = chosen.slice().sort((a, b) => (Number(a.zIndex) || 0) - (Number(b.zIndex) || 0));
    const minStart = sorted.reduce((acc, l) => Math.min(acc, Math.max(0, Number(l.startFrame) || 0)), Infinity);
    const baseStart = Number.isFinite(minStart) ? minStart : 0;
    let maxRelEnd = 1;

    const typeCounts = {};
    const kinds = [];
    const embeddedMedia = [];
    const seenMediaIds = new Set();

    const presetLayers = sorted.map((orig, idx) => {
      const cloned = deepClone(orig);
      const start = Math.max(0, Math.round(Number(cloned.startFrame) || 0));
      const end = Math.max(start + 1, Math.round(Number(cloned.endFrame) || (start + 60)));
      cloned.startFrame = start - baseStart;
      cloned.endFrame = end - baseStart;
      if (cloned.endFrame > maxRelEnd) maxRelEnd = cloned.endFrame;
      this._shiftLayerKeyframes(cloned, -baseStart);
      cloned._presetOrder = idx;

      // Capture referenced media item snapshot
      const mediaObj = cloned.mediaId
        ? (this.mediaMap?.get(cloned.mediaId) || (this.mediaItems || []).find((m) => m?.id === cloned.mediaId) || (this.project?.mediaRefs || []).find((m) => m?.id === cloned.mediaId))
        : null;
      const kind = this._classifyPresetLayer(cloned, mediaObj);
      kinds.push(kind);
      typeCounts[kind] = (typeCounts[kind] || 0) + 1;

      if (cloned.mediaId && !seenMediaIds.has(cloned.mediaId)) {
        seenMediaIds.add(cloned.mediaId);
        const snap = this._sanitizePresetMediaItem(mediaObj || {
          id: cloned.mediaId,
          name: cloned.name || cloned.fileName || 'Media',
          type: cloned.type === 'audio' ? 'audio' : (cloned.type === 'video' ? 'video' : 'image'),
          fileName: cloned.fileName || '',
          url: cloned.mediaUrl || '',
          sourceUri: cloned.sourceUri || '',
          sourcePath: cloned.sourcePath || '',
          isGif: Boolean(cloned.isGif),
          isSticker: Boolean(cloned.isSticker),
          stickerSource: cloned.stickerSource || ''
        });
        if (snap) embeddedMedia.push(snap);
      }

      // Drop runtime-only non-serializable refs if any
      delete cloned._runtimeEl;
      delete cloned._cachedCanvas;
      return cloned;
    });

    const firstText = presetLayers.find((l) => l.type === 'text');
    const resolvedCategory = (category && category !== 'auto') ? category : this._inferPresetCategory(kinds);
    const defaultName = sorted.length === 1
      ? (firstText?.textProps?.text?.trim()?.slice(0, 28) || sorted[0].name || 'Preset Baru')
      : `Preset ${sorted.length} Layer`;
    const finalName = String(name || '').trim() || defaultName;
    const fps = Math.max(1, Number(this.project?.fps) || 60);

    const record = await ProjectStorage.saveUserPreset({
      id: uid('preset'),
      schemaVersion: 1,
      name: finalName,
      category: resolvedCategory,
      layerCount: presetLayers.length,
      typeCounts,
      durationFrames: maxRelEnd,
      fps,
      durationSec: Number((maxRelEnd / fps).toFixed(2)),
      canvasWidth: Number(this.project?.width) || 1280,
      canvasHeight: Number(this.project?.height) || 720,
      textSample: firstText?.textProps?.text ? String(firstText.textProps.text).trim().slice(0, 48) : '',
      textFont: firstText?.textProps?.fontFamily || '',
      textColor: firstText?.textProps?.fillColor || firstText?.textProps?.color || '',
      mediaItems: embeddedMedia,
      layers: presetLayers
    });

    await this.loadUserPresets({ force: true });
    this.showToast(`Preset "${finalName}" tersimpan (${presetLayers.length} layer)`);
    return record;
  }

  async _ensurePresetMediaRegistered(mediaSnap) {
    if (!mediaSnap || !mediaSnap.id) return null;
    const existingById = this.mediaMap?.get(mediaSnap.id) || (this.mediaItems || []).find((m) => m?.id === mediaSnap.id);
    if (existingById) return existingById.id;

    const existingByFile = (this.mediaItems || []).find((m) => {
      if (!m) return false;
      if (mediaSnap.fileName && m.fileName && m.fileName === mediaSnap.fileName) return true;
      if (mediaSnap.fileFingerprint && m.fileFingerprint && m.fileFingerprint === mediaSnap.fileFingerprint) return true;
      if (mediaSnap.url && !mediaSnap.url.startsWith('data:') && m.url === mediaSnap.url) return true;
      return false;
    });
    if (existingByFile) return existingByFile.id;

    const item = {
      ...deepClone(mediaSnap),
      addedAt: Date.now(),
      importing: false,
      progressPct: 100,
      importStage: 'ready'
    };
    if (!item.url && item.fileName && window.AndroidBridge?.getMediaAssetUrl) {
      try { item.url = window.AndroidBridge.getMediaAssetUrl(item.fileName) || ''; } catch {}
    }
    if (!item.url && item.fileName && typeof window !== 'undefined' && window.location?.origin?.startsWith('https://appassets.androidplatform.net')) {
      item.url = `${window.location.origin}/media/${encodeURIComponent(item.fileName)}`;
    }
    if (!Array.isArray(this.mediaItems)) this.mediaItems = [];
    this.mediaItems.push(item);
    if (this.mediaMap) this.mediaMap.set(item.id, item);
    if (!Array.isArray(this.project.mediaRefs)) this.project.mediaRefs = [];
    if (!this.project.mediaRefs.some((r) => r?.id === item.id)) {
      this.project.mediaRefs.push(deepClone(item));
    }
    try { await ProjectStorage.saveMediaItem(item); } catch {}
    return item.id;
  }

  async insertUserPreset(presetId, { targetFrame = null, replaceTextStyleOnly = false } = {}) {
    const presets = await this.loadUserPresets();
    const preset = presets.find((p) => p?.id === presetId);
    if (!preset || !Array.isArray(preset.layers) || preset.layers.length === 0) {
      this.showToast('Preset tidak ditemukan atau kosong');
      return [];
    }

    // Optional mode: apply single text preset styling & animation onto currently selected text layer
    if (replaceTextStyleOnly && preset.layers.length === 1 && preset.layers[0]?.type === 'text') {
      const sel = this.getSelectedLayer();
      if (!sel || sel.type !== 'text') {
        this.showToast('Pilih layer teks dulu untuk menerapkan gaya');
        return [];
      }
      const src = deepClone(preset.layers[0]);
      const keepText = sel.textProps?.text ?? '';
      const selStart = Math.max(0, Math.round(Number(sel.startFrame) || 0));
      this.mutateProject(() => {
        if (src.textProps) {
          sel.textProps = { ...deepClone(src.textProps), text: keepText };
        }
        if (src.fx) sel.fx = deepClone(src.fx);
        if (src.blendMode) sel.blendMode = src.blendMode;
        if (src.textAnimUnit) sel.textAnimUnit = src.textAnimUnit;
        if (src.presetInId !== undefined) sel.presetInId = src.presetInId;
        if (src.presetOutId !== undefined) sel.presetOutId = src.presetOutId;
        if (src.presetComboId !== undefined) sel.presetComboId = src.presetComboId;
        if (src.presetInDurSec !== undefined) sel.presetInDurSec = src.presetInDurSec;
        if (src.presetOutDurSec !== undefined) sel.presetOutDurSec = src.presetOutDurSec;
        if (src.presetComboDurSec !== undefined) sel.presetComboDurSec = src.presetComboDurSec;
        if (src.keyframes) {
          sel.keyframes = deepClone(src.keyframes);
          this._shiftLayerKeyframes(sel, selStart);
        }
      });
      if (sel.textProps?.fontFamily && typeof this.ensureCanvasFontLoaded === 'function') {
        try { await this.ensureCanvasFontLoaded(sel.textProps.fontFamily); } catch {}
      }
      this.updateAllUI();
      this.showToast(`Gaya teks "${preset.name}" diterapkan`);
      return [sel.id];
    }

    // Register / deduplicate embedded media items first
    const mediaIdMap = new Map();
    for (const m of (preset.mediaItems || [])) {
      const mappedId = await this._ensurePresetMediaRegistered(m);
      if (m?.id && mappedId) mediaIdMap.set(m.id, mappedId);
    }

    const insertAt = Math.max(0, Math.round(targetFrame !== null && targetFrame !== undefined ? Number(targetFrame) : (Number(this.currentFrame) || 0)));
    const curFps = Math.max(1, Number(this.project?.fps) || 60);
    const srcFps = Math.max(1, Number(preset.fps) || curFps);
    const fpsRatio = curFps / srcFps;

    const idMap = new Map();
    const groupIdMap = new Map();
    for (const src of preset.layers) {
      if (src?.id) idMap.set(src.id, uid('layer'));
      if (src?.groupId && !groupIdMap.has(src.groupId)) {
        groupIdMap.set(src.groupId, uid('grp'));
      }
    }

    const hasMainClips = TimelineEngine.getMainTrackClips(this.project).length > 0;
    const insertedIds = [];
    const fontsToLoad = new Set();
    let maxEndFrame = Number(this.project?.durationFrames) || 0;
    let hasAudioInserted = false;

    this.mutateProject(() => {
      const sorted = preset.layers.slice().sort((a, b) => (Number(a._presetOrder ?? a.zIndex) || 0) - (Number(b._presetOrder ?? b.zIndex) || 0));
      for (const raw of sorted) {
        const layer = deepClone(raw);
        delete layer._presetOrder;
        const newId = (raw.id && idMap.get(raw.id)) || uid('layer');
        layer.id = newId;

        const relStart = Math.max(0, Math.round((Number(raw.startFrame) || 0) * fpsRatio));
        const relEnd = Math.max(relStart + 1, Math.round((Number(raw.endFrame) || (relStart + curFps)) * fpsRatio));
        layer.startFrame = insertAt + relStart;
        layer.endFrame = insertAt + relEnd;
        if (layer.endFrame > maxEndFrame) maxEndFrame = layer.endFrame;

        if (layer.keyframes && typeof layer.keyframes === 'object') {
          for (const prop of Object.keys(layer.keyframes)) {
            const list = layer.keyframes[prop];
            if (!Array.isArray(list)) continue;
            for (const kf of list) {
              if (kf && Number.isFinite(Number(kf.frame))) {
                kf.frame = Math.max(0, Math.round(insertAt + Number(kf.frame) * fpsRatio));
              }
            }
          }
        }

        // Remap internal references; clear dangling external links
        if (layer.parentId) {
          layer.parentId = idMap.get(layer.parentId) || null;
        }
        if (layer.companionOfLayerId) {
          layer.companionOfLayerId = idMap.get(layer.companionOfLayerId) || null;
        }
        if (layer.groupId) {
          layer.groupId = groupIdMap.get(layer.groupId) || null;
        }
        if (layer.planarPin?.sourceLayerId) {
          layer.planarPin.sourceLayerId = idMap.get(layer.planarPin.sourceLayerId) || null;
        }
        if (layer.mediaId && mediaIdMap.has(layer.mediaId)) {
          layer.mediaId = mediaIdMap.get(layer.mediaId);
        }

        // Keep main track intact when inserting preset over an existing project
        if (layer.trackRole === 'main' && hasMainClips) {
          layer.trackRole = 'overlay';
          delete layer.mainOrder;
        }

        if (layer.type === 'text' && layer.textProps?.fontFamily) {
          fontsToLoad.add(layer.textProps.fontFamily);
        }
        if (layer.type === 'audio' || layer.type === 'video') {
          hasAudioInserted = true;
        }

        TimelineEngine.addLayer(this.project, layer);
        insertedIds.push(newId);
      }

      if (maxEndFrame > (Number(this.project.durationFrames) || 0)) {
        this.project.durationFrames = maxEndFrame;
      }
      TimelineEngine.normalizeTrackZOrder(this.project);

      if (insertedIds.length > 0) {
        this.selectedLayerId = insertedIds[insertedIds.length - 1];
        if (this.selectedLayerIds instanceof Set) {
          this.selectedLayerIds.clear();
          insertedIds.forEach((id) => this.selectedLayerIds.add(id));
        }
      }
    });

    if (fontsToLoad.size > 0 && typeof this.ensureCanvasFontLoaded === 'function') {
      for (const fam of fontsToLoad) {
        try { await this.ensureCanvasFontLoaded(fam); } catch {}
      }
    }
    if (hasAudioInserted && typeof this._preloadProjectAudioBuffers === 'function') {
      try { await this._preloadProjectAudioBuffers(); } catch {}
    }
    if (typeof this._syncMediaAvailability === 'function' && (preset.mediaItems || []).length > 0) {
      try { await this._syncMediaAvailability({ silent: true }); } catch {}
    }
    this.updateAllUI();
    this.showToast(`Preset "${preset.name}" disisipkan (${insertedIds.length} layer)`);
    return insertedIds;
  }

  async renameUserPreset(presetId, newName) {
    const updated = await ProjectStorage.renameUserPreset(presetId, newName);
    if (!updated) return null;
    await this.loadUserPresets({ force: true });
    this.showToast(`Nama preset diubah ke "${updated.name}"`);
    return updated;
  }

  async deleteUserPreset(presetId) {
    const ok = await ProjectStorage.deleteUserPreset(presetId);
    if (!ok) return false;
    await this.loadUserPresets({ force: true });
    this.showToast('Preset dihapus');
    return true;
  }

  async openProjectById(id) {
    await this.taskQueue.enqueue('Membuka Proyek', async (report) => {
      report(25, 'Membaca data proyek...');
      const found = await ProjectStorage.getProject(id);
      if (!found) return;
      this.pause();
      this.project = deserializeProject(found);
      await this._hydrateMediaItemsFromProject(this.project);
      await this._syncMediaAvailability({ silent: false });
      this.pruneAllUnusedCaches();
      this.history.clear();
      this.currentFrame = 0;
      this.selectedLayerId = this.project.layers[0]?.id || null;
      this.hideOpenSheets();
      this.applyThemeMode(this.project?.settings?.themeMode || this._getStoredThemeMode());
      this.applyThemePalette(this._getStoredThemePalette() || this.project?.settings?.themePalette || DEFAULT_THEME_PALETTE, false);
      this.setSaveState(true);
      this.updateAllUI();
      report(68, 'Memuat audio & font...');
      await this._preloadProjectAudioBuffers((pct, label) => report(68 + Math.round(pct * 0.2), label));
      await this.preloadUsedProjectFonts();
      report(100, 'Proyek siap');
      this.showToast(`Opened "${this.project.name}"`);
    }, 'Memuat timeline...');
  }

  async _hydrateMediaItemsFromProject(proj) {
    if (!proj || typeof proj !== 'object') return;
    let catalog = [];
    try {
      catalog = await ProjectStorage.listMediaItems();
    } catch {}
    const catalogById = new Map((catalog || []).filter((m) => m && m.id).map((m) => [m.id, m]));
    const byId = new Map();
    const refs = Array.isArray(proj.mediaRefs) ? proj.mediaRefs : [];
    const changed = [];

    const sanitizeOne = (rawObj, fallbackCat = null) => {
      const cat = fallbackCat || {};
      const base = { ...cat, ...rawObj };
      const rawProxy = base.proxyStatus || (base.type === 'video' ? 'skipped' : 'none');
      const sanitizedProxy = (base.type === 'video' && (rawProxy === 'queued' || rawProxy === 'processing'))
        ? 'skipped'
        : rawProxy;
      const merged = {
        ...base,
        sourceUri: rawObj.sourceUri || cat.sourceUri || '',
        sourcePath: rawObj.sourcePath || cat.sourcePath || '',
        displayPath: rawObj.displayPath || cat.displayPath || rawObj.sourcePath || cat.sourcePath || '',
        fileFingerprint: rawObj.fileFingerprint || cat.fileFingerprint || '',
        sizeBytes: Number(rawObj.sizeBytes) || Number(cat.sizeBytes) || 0,
        lastModified: Number(rawObj.lastModified) || Number(cat.lastModified) || 0,
        width: Number(rawObj.width) || Number(cat.width) || 0,
        height: Number(rawObj.height) || Number(cat.height) || 0,
        durationMs: Number(rawObj.durationMs) || Number(cat.durationMs) || 0,
        proxyStatus: sanitizedProxy,
        importing: false,
        progressPct: 100,
        importStage: rawObj.importStage === 'error' ? 'error' : 'ready'
      };
      if (merged.type === 'video' && merged.proxyStatus !== 'ready') {
        const reusable = this.findReusableCatalogMedia(merged, catalog);
        if (reusable) this._applyReusableProxyFromCatalog(merged, reusable);
      }
      return merged;
    };

    for (const r of refs) {
      if (!r || typeof r !== 'object' || !r.id) continue;
      const merged = sanitizeOne(r, catalogById.get(r.id));
      byId.set(r.id, merged);
      changed.push(merged);
    }

    for (const l of (proj.layers || [])) {
      if (!l || !l.mediaId) continue;
      if (!byId.has(l.mediaId) && (l.type === 'video' || l.type === 'image' || l.type === 'audio')) {
        const cat = catalogById.get(l.mediaId);
        const synthesized = sanitizeOne({
          id: l.mediaId,
          name: l.name || l.fileName || cat?.name || 'Media',
          type: l.type,
          fileName: l.fileName || cat?.fileName || '',
          url: l.mediaUrl || cat?.url || '',
          thumbUrl: cat?.thumbUrl || '',
          sourceUri: l.sourceUri || '',
          sourcePath: l.sourcePath || '',
          displayPath: l.displayPath || l.sourcePath || '',
          fileFingerprint: l.fileFingerprint || '',
          sizeBytes: Number(l.sizeBytes) || 0,
          lastModified: Number(l.lastModified) || 0,
          width: Number(l.width) || 0,
          height: Number(l.height) || 0,
          durationMs: Number(l.durationMs) || 0,
          fps: Number(l.fps) || 0
        }, cat);
        byId.set(l.mediaId, synthesized);
        changed.push(synthesized);
      }
    }

    this.mediaItems = [...byId.values()];
    this.rebuildMediaMap();
    this._syncProjectMediaRefsFromItems(proj);
    for (const item of changed) {
      try { await ProjectStorage.saveMediaItem(item); } catch {}
    }
  }

  async _syncMediaAvailability(opts = {}) {
    const list = Array.isArray(this.mediaItems) ? this.mediaItems : [];
    if (list.length === 0) {
      this._updateMissingMediaBanner();
      return;
    }

    try {
      if (window.AndroidBridge?.registerProjectMediaSources) {
        window.AndroidBridge.registerProjectMediaSources(JSON.stringify(list));
      }
    } catch {}

    let availabilityMap = null;
    if (window.AndroidBridge?.checkMediaAvailability) {
      try {
        const res = JSON.parse(window.AndroidBridge.checkMediaAvailability(JSON.stringify(list)) || '{}');
        if (Array.isArray(res.results)) {
          availabilityMap = new Map(res.results.map((r) => [r.id, r]));
        }
      } catch {}
    }

    let missingChanged = false;
    for (const item of list) {
      if (!item || !item.id) continue;
      let found = true;
      let reason = '';
      if (availabilityMap && availabilityMap.has(item.id)) {
        const r = availabilityMap.get(item.id);
        found = Boolean(r.found);
        reason = r.reason || '';
      } else if (typeof item.url === 'string' && !item.url && (item.sourcePath || item.fileName || item.sizeBytes > 0)) {
        found = false;
        reason = 'missing';
      }
      const nextMissing = !found;
      if (Boolean(item.mediaMissing) !== nextMissing || (item.missingReason || '') !== (found ? '' : reason)) {
        missingChanged = true;
      }
      item.mediaMissing = nextMissing;
      item.missingReason = found ? '' : reason;
      if (nextMissing) {
        this.audioEngine?.purgeMediaCache?.(item.id);
        this.renderer?.purgeMediaCache?.(item.id);
        this.timelineView?.filmstripCache?.delete?.(item.id);
      }
    }

    this.rebuildMediaMap();
    this._updateMissingMediaBanner();
    this.panels?.renderMediaLibrary?.(this.mediaItems);
    if (missingChanged) {
      this.renderer?.invalidateNativeStaticScene?.();
      this.refreshTimelineOnly();
      this.renderPreview();
    }

    if (!this._loggedMissingMediaSigMap) this._loggedMissingMediaSigMap = new Map();
    let loggedAny = false;
    for (const item of list) {
      if (!item || !item.id) continue;
      if (item.mediaMissing) {
        const sig = `${item.name || item.fileName || item.id}|${item.missingReason || 'missing'}`;
        if (this._loggedMissingMediaSigMap.get(item.id) !== sig) {
          this._loggedMissingMediaSigMap.set(item.id, sig);
          const itemLabel = item.name || item.fileName || item.id;
          pushMfRuntimeLog(
            'activity',
            'warn',
            `Media "${itemLabel}" tidak ditemukan (dihapus, diganti nama, atau dipindah). Gunakan "Temukan File" di panel Media.`,
            'Media'
          );
          loggedAny = true;
        }
      } else if (this._loggedMissingMediaSigMap.has(item.id)) {
        this._loggedMissingMediaSigMap.delete(item.id);
        const itemLabel = item.name || item.fileName || item.id;
        pushMfRuntimeLog('activity', 'info', `Media "${itemLabel}" terhubung kembali.`, 'Media');
        loggedAny = true;
      }
    }
    if (loggedAny) {
      const logListEl = document.getElementById('allLogsList');
      if (logListEl && logListEl.offsetParent !== null) {
        this.renderAllLogsPane();
      }
    }
    this.scheduleHealthIndicatorRefresh();
  }

  _getUsedMissingMediaItems() {
    const usedIds = new Set((this.project?.layers || []).map((l) => l?.mediaId).filter(Boolean));
    const missing = (this.mediaItems || []).filter((m) => m && m.mediaMissing);
    const usedMissing = missing.filter((m) => usedIds.has(m.id));
    return usedMissing.length > 0 ? usedMissing : missing;
  }

  _updateMissingMediaBanner() {
    if (typeof document === 'undefined') return;
    const banner = document.getElementById('mfMissingMediaBanner');
    if (banner) {
      banner.classList.add('d-none');
    }
  }

  startRelocateMissingMedia(mediaId = null) {
    const candidates = this._getUsedMissingMediaItems();
    const targetId = mediaId || candidates[0]?.id;
    if (!targetId) {
      this.showToast('Semua file media project tersedia');
      return;
    }
    const item = this.mediaMap.get(targetId) || (this.mediaItems || []).find((m) => m && m.id === targetId);
    if (!item) return;

    const matchingLayer = (this.project?.layers || []).find((l) => l && l.mediaId === item.id);
    const refFromProj = Array.isArray(this.project?.mediaRefs)
      ? this.project.mediaRefs.find((r) => r && r.id === item.id)
      : null;

    const expectedPayload = {
      ...refFromProj,
      ...item,
      id: item.id,
      name: item.name || refFromProj?.name || matchingLayer?.name || 'Media',
      type: item.type || refFromProj?.type || matchingLayer?.type || 'video',
      sizeBytes: Number(item.sizeBytes) || Number(refFromProj?.sizeBytes) || 0,
      fileFingerprint: item.fileFingerprint || refFromProj?.fileFingerprint || '',
      width: Number(item.width) || Number(refFromProj?.width) || Number(matchingLayer?.width) || 0,
      height: Number(item.height) || Number(refFromProj?.height) || Number(matchingLayer?.height) || 0,
      durationMs: Number(item.durationMs) || Number(refFromProj?.durationMs) || 0,
      displayPath: item.displayPath || item.sourcePath || refFromProj?.displayPath || refFromProj?.sourcePath || ''
    };

    this._pendingRelocateMediaId = item.id;
    this._pendingRelocateExpected = expectedPayload;

    if (window.AndroidBridge?.relocateMissingMedia) {
      window.AndroidBridge.relocateMissingMedia(JSON.stringify(expectedPayload));
      return;
    }
    const inp = document.getElementById('inpRelocateMediaFallback');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  }

  async _computeWebPartialFingerprint(file) {
    if (!file || typeof crypto === 'undefined' || !crypto.subtle) return '';
    try {
      const size = Number(file.size) || 0;
      const chunkLen = 16384;
      const offsets = size <= chunkLen * 3
        ? [[0, size]]
        : [
            [0, chunkLen],
            [Math.max(0, Math.floor((size - chunkLen) / 2)), Math.max(0, Math.floor((size - chunkLen) / 2)) + chunkLen],
            [Math.max(0, size - chunkLen), size]
          ];
      const parts = [];
      let totalLen = 0;
      for (const [start, end] of offsets) {
        const ab = await file.slice(start, end).arrayBuffer();
        const u8 = new Uint8Array(ab);
        parts.push(u8);
        totalLen += u8.length;
      }
      const joined = new Uint8Array(totalLen);
      let cursor = 0;
      for (const p of parts) {
        joined.set(p, cursor);
        cursor += p.length;
      }
      const digest = await crypto.subtle.digest('SHA-256', joined);
      const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      return `v1:${size}:${hex}`;
    } catch {
      return '';
    }
  }

  handleRelocateProbeResult(res) {
    if (!res || !res.ok || !res.candidate) {
      this.showToast(res?.error || 'Gagal membaca file yang dipilih');
      return;
    }
    this._pendingRelocateProbe = res;
    const expected = res.expected || this._pendingRelocateExpected || {};
    const cand = res.candidate || {};

    const alertBox = document.getElementById('relocateMatchAlert');
    const badgeEl = document.getElementById('relocateMatchBadge');
    const subEl = document.getElementById('relocateMatchSub');
    const titleEl = document.getElementById('relocateMatchTitle');
    const reasonsEl = document.getElementById('relocateReasonsList');

    if (alertBox) {
      alertBox.classList.remove('is-match', 'is-renamed', 'is-mismatch');
      if (res.matchStatus === 'same_content_renamed') alertBox.classList.add('is-renamed');
      else if (res.isSameFile) alertBox.classList.add('is-match');
      else alertBox.classList.add('is-mismatch');
    }
    if (badgeEl) {
      badgeEl.className = `badge ${res.matchStatus === 'same_content_renamed' ? 'text-bg-info' : (res.isSameFile ? 'text-bg-success' : 'text-bg-warning')}`;
      badgeEl.textContent = res.matchStatus === 'exact'
        ? 'Sama Persis (100%)'
        : res.matchStatus === 'same_content_renamed'
          ? 'File Sama (Ganti Nama/Lokasi)'
          : res.isSameFile
            ? 'Teridentifikasi Sama'
            : 'File Berbeda';
    }
    if (subEl) {
      subEl.textContent = cand.type ? String(cand.type).toUpperCase() : '';
    }
    if (titleEl) {
      titleEl.textContent = res.matchLabel || (res.isSameFile ? 'File cocok dengan referensi project' : 'File berbeda dengan file asli');
    }
    if (reasonsEl) {
      const reasons = Array.isArray(res.reasons) ? res.reasons : [];
      reasonsEl.innerHTML = reasons.map((r) => `<li>${this.panels ? this.panels.esc(String(r)) : String(r)}</li>`).join('');
    }

    const fmtMeta = (obj) => {
      const bits = [];
      if (obj.width && obj.height) bits.push(`${obj.width}×${obj.height}`);
      if (obj.durationMs) bits.push(`${(Number(obj.durationMs) / 1000).toFixed(1)}d`);
      if (obj.sizeBytes) bits.push(formatBytes(Number(obj.sizeBytes)));
      return bits.join(' · ') || '-';
    };

    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt('relocateOrigName', expected.name || 'Media Asli');
    setTxt('relocateOrigPath', expected.displayPath || expected.sourcePath || expected.fileName || 'Lokasi asal tidak tercatat');
    setTxt('relocateOrigMeta', fmtMeta(expected));
    setTxt('relocateCandName', cand.name || 'File Dipilih');
    setTxt('relocateCandPath', cand.displayPath || cand.sourcePath || cand.sourceUri || '-');
    setTxt('relocateCandMeta', fmtMeta(cand));

    const confirmBtn = document.getElementById('btnRelocateConfirm');
    if (confirmBtn) {
      confirmBtn.className = res.isSameFile
        ? 'btn btn-sm mf-btn-accent fw-bold ms-auto'
        : 'btn btn-sm btn-warning fw-bold ms-auto';
      confirmBtn.innerHTML = res.isSameFile
        ? '<i class="bi bi-link-45deg me-1"></i>Hubungkan Kembali'
        : '<i class="bi bi-exclamation-circle me-1"></i>Tetap Gunakan (Ganti)';
    }

    const modalEl = document.getElementById('modalRelocateMediaResult');
    if (modalEl && typeof bootstrap !== 'undefined') {
      bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
  }

  async confirmRelocateProbeResult() {
    const probe = this._pendingRelocateProbe;
    const cand = probe?.candidate;
    const targetId = probe?.targetMediaId || this._pendingRelocateMediaId;
    if (!cand || !targetId) return;

    try {
      if (window.AndroidBridge?.confirmRelocateMedia) {
        window.AndroidBridge.confirmRelocateMedia(JSON.stringify(cand));
      }
    } catch {}

    const idx = (this.mediaItems || []).findIndex((m) => m && m.id === targetId);
    const prev = idx >= 0 ? this.mediaItems[idx] : (this._pendingRelocateExpected || {});
    const updatedItem = {
      ...prev,
      ...cand,
      id: targetId,
      mediaMissing: false,
      missingReason: '',
      importing: false,
      progressPct: 100,
      importStage: 'ready'
    };
    if (idx >= 0) this.mediaItems[idx] = updatedItem;
    else this.mediaItems.unshift(updatedItem);

    this.renderer?.purgeMediaCache?.(targetId);
    this.audioEngine?.purgeMediaCache?.(targetId);
    this.colorMatchEngine?.purgeMediaCache?.(targetId);
    this.timelineView?.filmstripCache?.delete?.(targetId);
    this.renderer?._missingMediaCanvasCache?.clear?.();

    for (const l of (this.project?.layers || [])) {
      if (!l || l.mediaId !== targetId) continue;
      l.mediaUrl = updatedItem.url || l.mediaUrl;
      l.fileName = updatedItem.fileName || l.fileName;
      l.sourceUri = updatedItem.sourceUri || '';
      l.sourcePath = updatedItem.sourcePath || '';
      l.displayPath = updatedItem.displayPath || updatedItem.sourcePath || '';
      l.fileFingerprint = updatedItem.fileFingerprint || '';
      if (updatedItem.name && probe?.matchStatus === 'same_content_renamed') {
        l.name = updatedItem.name;
      }
    }
    if (Array.isArray(this.project?.mediaRefs)) {
      const rIdx = this.project.mediaRefs.findIndex((r) => r && r.id === targetId);
      const refEntry = { ...updatedItem };
      if (rIdx >= 0) this.project.mediaRefs[rIdx] = refEntry;
      else this.project.mediaRefs.push(refEntry);
    }

    this.rebuildMediaMap();
    try { await ProjectStorage.saveMediaItem(updatedItem); } catch {}
    try { await ProjectStorage.saveProject(this.project); } catch {}
    this.setSaveState(true);

    if (updatedItem.type === 'audio' || updatedItem.type === 'video') {
      Promise.resolve(this.audioEngine.loadBuffer(updatedItem)).then((buf) => {
        if (buf) this.refreshTimelineOnly();
      }).catch(() => {});
    }

    const modalEl = document.getElementById('modalRelocateMediaResult');
    if (modalEl && typeof bootstrap !== 'undefined') {
      bootstrap.Modal.getInstance(modalEl)?.hide();
    }
    this._pendingRelocateProbe = null;
    this._lastNativeSceneJsonSent = '';
    await this._syncMediaAvailability({ silent: true });
    this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
    this.updateAllUI();
    this.showToast(`"${updatedItem.name}" berhasil dihubungkan kembali`);
  }

  async renameProjectById(id, newName) {
    if (id === this.project.id) {
      this.mutateProject(() => { this.project.name = newName; });
    } else {
      const p = await ProjectStorage.getProject(id);
      if (p) {
        p.name = newName;
        await ProjectStorage.saveProject(p);
      }
    }
    this.panels.renderProjectsList();
  }

  async deleteProjectById(id) {
    const list = await ProjectStorage.listProjects();
    if (list.length <= 1) {
      this.showToast('Keep at least one project');
      return;
    }
    await ProjectStorage.deleteProject(id);
    if (id === this.project.id) {
      const remaining = await ProjectStorage.listProjects();
      this.project = deserializeProject(remaining[0]);
      this.pruneAllUnusedCaches();
      this.history.clear();
      this.currentFrame = 0;
      this.selectedLayerId = this.project.layers[0]?.id || null;
      this.applyThemeMode(this.project?.settings?.themeMode || this._getStoredThemeMode());
      this.applyThemePalette(this._getStoredThemePalette() || this.project?.settings?.themePalette || DEFAULT_THEME_PALETTE, false);
      this.setSaveState(true);
      this.updateAllUI();
      this._preloadProjectAudioBuffers();
    }
    this.panels.renderProjectsList();
  }

  _yieldUiFrame() {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        const t = setTimeout(finish, 24);
        requestAnimationFrame(() => {
          clearTimeout(t);
          setTimeout(finish, 0);
        });
      } else {
        setTimeout(resolve, 0);
      }
    });
  }

  hideOpenSheets() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.offcanvas.show, .offcanvas.showing').forEach((el) => {
      el.dataset.forceClosing = '1';
      try {
        window.bootstrap?.Offcanvas?.getOrCreateInstance?.(el)?.hide();
      } catch {}
    });
    if (this._sheetCleanupTimer) clearTimeout(this._sheetCleanupTimer);
    this._sheetCleanupTimer = setTimeout(() => {
      this._sheetCleanupTimer = null;
      const closingSheets = document.querySelectorAll('.offcanvas[data-force-closing="1"]');
      closingSheets.forEach((el) => {
        delete el.dataset.forceClosing;
        el.classList.remove('show', 'showing', 'hiding');
        el.setAttribute('aria-hidden', 'true');
        el.removeAttribute('aria-modal');
        el.removeAttribute('role');
        const inst = window.bootstrap?.Offcanvas?.getInstance?.(el);
        if (inst) {
          inst._isShown = false;
          try { inst._focustrap?.deactivate?.(); } catch {}
          if (inst._backdrop) inst._backdrop._isAppended = false;
        }
      });
      if (document.querySelectorAll('.offcanvas.show, .offcanvas.showing').length === 0) {
        document.querySelectorAll('.offcanvas-backdrop').forEach((bd) => bd.remove());
        if (document.querySelectorAll('.modal.show').length === 0) {
          document.body.style.overflow = '';
          document.body.style.paddingRight = '';
        }
      }
    }, 380);
  }

  bindOverlayGestures() {
    const overlay = document.getElementById('overlayCanvas');
    const pointers = new Map();
    let gesture = null;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    overlay.addEventListener('pointerdown', (e) => {
      const rect = overlay.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      pointers.set(e.pointerId, { x: px, y: py });
      try { overlay.setPointerCapture(e.pointerId); } catch {}

      // 2-finger Blender Camera Pinch-Zoom & Pan inside preview box (unbounded & depth-scaled)
      if (pointers.size === 2 && this.viewport3D?.enabled) {
        this.renderer?.hide3DOriginAndCamBadges?.();
        this._cancelSmoothCamTween();
        const pts = [...pointers.values()];
        const startDist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const startMidX = (pts[0].x + pts[1].x) / 2;
        const startMidY = (pts[0].y + pts[1].y) / 2;
        const isSceneView = this.viewport3D.viewMode === 'scene';
        const stage3D = !isSceneView && !this.viewport3D?.autoRecord;
        const alreadyPushed = Boolean(gesture?.undoPushed);
        if (!isSceneView && !stage3D && !alreadyPushed) this.pushUndo();
        const origCam = isSceneView
          ? { ...(this.viewport3D.sceneCam || (this.viewport3D.sceneCam = this._getDefaultSceneCam())) }
          : this.getEffectiveCamera(this.currentFrame);
        const startZoom = this._safePositiveZoom(origCam.zoom || 1);
        gesture = {
          mode: 'cam_pinch_pan',
          isSceneView,
          undoPushed: !isSceneView && !stage3D,
          staged3DOnly: stage3D,
          dragStarted: true,
          startDist,
          prevDist: startDist,
          startMidX,
          startMidY,
          prevMidX: startMidX,
          prevMidY: startMidY,
          curZoom: startZoom,
          curX: Number(origCam.x || 0),
          curY: Number(origCam.y || 0),
          curZ: Number(origCam.z || 0),
          origCam,
          camDist: this._get3DCameraBaseDistance(),
          sx: Math.max(0.05, rect.width / Math.max(1, this.project.width)),
          sy: Math.max(0.05, rect.height / Math.max(1, this.project.height))
        };
        return;
      }

      if (pointers.size > 1 || gesture?.mode === 'wait_all_lift') return;

      if (this.chromaPickerState?.active) {
        this.chromaPickerState.dragging = true;
        gesture = { mode: 'chroma_pick', undoPushed: false, dragStarted: true };
        this._sampleChromaColorAt(px, py);
        return;
      }

      const hit = this.renderer.hitTestOverlay(px, py);

      if (hit && hit.startsWith('planar_corner:')) {
        const cornerIdx = Number(hit.slice('planar_corner:'.length));
        const corners = this.ensureDefaultPlanarCorners();
        if (cornerIdx >= 0 && cornerIdx < 4) {
          this.trackerState.activePlanarCorner = cornerIdx;
          this.trackerState.editingPlanarAnchor = true;
          const sx = rect.width / Math.max(1, this.project.width);
          const sy = rect.height / Math.max(1, this.project.height);
          gesture = {
            mode: 'planar_corner',
            cornerIdx,
            undoPushed: false,
            dragStarted: true,
            startX: px,
            startY: py,
            origCX: corners[cornerIdx].x,
            origCY: corners[cornerIdx].y,
            sx,
            sy
          };
          this.renderPreview();
          return;
        }
      }

      if (hit && hit.startsWith('cand_x:')) {
        const candId = hit.slice('cand_x:'.length);
        this.toggleCandidateFeaturePoint(candId);
        return;
      }

      if (hit && hit.startsWith('scene_x:')) {
        const trackId = hit.slice('scene_x:'.length);
        this.trackerState.selectedSceneTrackId = trackId;
        this.syncSceneTrackerHuds();
        this.panels.renderTrackerPanel({ force: true });
        this.renderPreview();
        const src = this.ensureTrackerSourceSelected();
        const tItem = src?.sceneTrackData?.tracks?.find((t) => t.id === trackId);
        if (tItem) {
          this.showToast(`${tItem.label} dipilih · Tap + Teks untuk menempel`);
        }
        return;
      }

      if (hit === 'tracker') {
        const tb = this.renderer.lastTrackerBox;
        this.trackerState.dragging = true;
        this.trackerState.followTrackedPoints = false;
        this.updateTrackerSampleSwatch();
        gesture = {
          mode: 'tracker',
          undoPushed: false,
          dragStarted: false,
          startX: px,
          startY: py,
          origTX: this.trackerState.targetX,
          origTY: this.trackerState.targetY,
          box: tb
        };
        this.renderPreview();
        return;
      }

      if (hit && hit.startsWith('triad_')) {
        const isSceneView = this.viewport3D?.viewMode === 'scene';
        const staged3DOnly = !isSceneView && !this.viewport3D?.autoRecord;
        const origCam = isSceneView
          ? { ...(this.viewport3D.sceneCam || (this.viewport3D.sceneCam = this._getDefaultSceneCam())) }
          : this.getEffectiveCamera(this.currentFrame);
        const th = this.renderer.lastTriadHandles || { cx: 40, cy: rect.height - 52, r: 28 };
        this.renderer.setActiveTriadMode(hit);
        this.renderPreview();
        gesture = {
          mode: hit,
          isSceneView,
          staged3DOnly,
          undoPushed: false,
          dragStarted: false,
          startX: px,
          startY: py,
          prevX: px,
          prevY: py,
          prevScreenAngle: Math.atan2(py - th.cy, px - th.cx),
          accumDeg: 0,
          th,
          origCam,
          lastRecFrame: -999
        };
        return;
      }

      if (hit === 'origin_badge_hit' || hit === 'render_cam_hit') {
        const isSceneView = this.viewport3D?.viewMode === 'scene';
        const origCam = isSceneView
          ? { ...(this.viewport3D.sceneCam || (this.viewport3D.sceneCam = this._getDefaultSceneCam())) }
          : this.getEffectiveCamera(this.currentFrame);
        gesture = {
          mode: hit,
          badgeKind: hit,
          isSceneView,
          undoPushed: false,
          staged3DOnly: !isSceneView && !this.viewport3D?.autoRecord,
          dragStarted: false,
          createdAt: performance.now(),
          startX: px,
          startY: py,
          origCam,
          lastRecFrame: -999
        };
        return;
      }

      if (hit === 'cam_orbit') {
        const pendingLayerPick = this.viewport3D.tool !== 'camera'
          ? this.renderer.hitTestAnyLayer(px, py)
          : null;
        if (pendingLayerPick) {
          if (this.multiSelectMode) {
            this.toggleMultiSelectLayer(pendingLayerPick);
            return;
          }
          const pickedLayerObj = this.project?.layers?.find((l) => l.id === pendingLayerPick);
          if (pickedLayerObj && !pickedLayerObj.locked && pickedLayerObj.type !== 'environment') {
            this.selectLayer(pendingLayerPick);
            const activePicked = this.getSelectedLayer();
            if (activePicked && !activePicked.locked && activePicked.type !== 'environment') {
              const fallbackBox = {
                cx: px,
                cy: py,
                bw: 120,
                bh: 120,
                sx: rect.width / Math.max(1, this.project?.width || 1280),
                sy: rect.height / Math.max(1, this.project?.height || 720)
              };
              const pickedBox = this.renderer.lastOverlayBox || fallbackBox;
              const origTf = this.getEffectiveLayerTransform(activePicked, this.currentFrame);
              gesture = {
                mode: 'move',
                undoPushed: false,
                staged3DOnly: Boolean(this.viewport3D?.enabled && !this.viewport3D?.autoRecord),
                dragStarted: false,
                startX: px,
                startY: py,
                origTf,
                layer: activePicked,
                box: pickedBox,
                gizmo: this.renderer.lastGizmoHandles,
                startAngle: 0,
                startDist: 10
              };
              return;
            }
          }
        }
        const isSceneView = this.viewport3D.viewMode === 'scene';
        const origCam = isSceneView
          ? { ...(this.viewport3D.sceneCam || (this.viewport3D.sceneCam = this._getDefaultSceneCam())) }
          : this.getEffectiveCamera(this.currentFrame);
        gesture = {
          mode: 'cam_orbit',
          isSceneView,
          undoPushed: false,
          staged3DOnly: !isSceneView && !this.viewport3D?.autoRecord,
          dragStarted: false,
          createdAt: performance.now(),
          startX: px,
          startY: py,
          origCam,
          pendingLayerPick,
          lastRecFrame: -999
        };
        return;
      }

      let layer = this.getSelectedLayer();
      const box = this.renderer.lastOverlayBox;
      const isCamRig = Boolean(box?.isCameraGizmo || layer?.type === 'camera');
      if (!hit) {
        const picked = this.renderer.hitTestAnyLayer(px, py);
        if (picked) {
          if (this.multiSelectMode) {
            this.toggleMultiSelectLayer(picked);
            return;
          }
          this.selectLayer(picked);
          layer = this.getSelectedLayer();
          if (layer && !layer.locked && layer.type !== 'environment') {
            const fallbackBox = {
              cx: px,
              cy: py,
              bw: 120,
              bh: 120,
              sx: rect.width / Math.max(1, this.project?.width || 1280),
              sy: rect.height / Math.max(1, this.project?.height || 720)
            };
            const pickedBox = this.renderer.lastOverlayBox || fallbackBox;
            const origTf = this.getEffectiveLayerTransform(layer, this.currentFrame);
            gesture = {
              mode: 'move',
              undoPushed: false,
              staged3DOnly: Boolean(this.viewport3D?.enabled && !this.viewport3D?.autoRecord),
              dragStarted: false,
              startX: px,
              startY: py,
              origTf,
              layer,
              box: pickedBox,
              gizmo: this.renderer.lastGizmoHandles,
              startAngle: 0,
              startDist: 10
            };
          }
          return;
        }
        if (!this.viewport3D?.enabled && !this.multiSelectMode && layer) {
          gesture = { mode: 'deselect_tap', undoPushed: false, startX: px, startY: py };
        }
        return;
      }

      if (layer?.locked) return;
      if (layer?.type === 'environment' && !isCamRig) return;
      if (!layer && !isCamRig) return;

      const gizmo = this.renderer.lastGizmoHandles;
      const origTf = layer && !isCamRig ? this.getEffectiveLayerTransform(layer, this.currentFrame) : null;
      const origCam = isCamRig ? this.getEffectiveCamera(this.currentFrame) : null;
      const bcx = box?.cx ?? px;
      const bcy = box?.cy ?? py;

      gesture = {
        mode: hit,
        isCameraGizmo: isCamRig,
        undoPushed: false,
        staged3DOnly: Boolean(this.viewport3D?.enabled && !this.viewport3D?.autoRecord),
        dragStarted: false,
        startX: px,
        startY: py,
        origTf,
        origCam,
        layer,
        box,
        gizmo,
        startAngle: Math.atan2(py - bcy, px - bcx),
        startDist: Math.max(10, Math.hypot(px - bcx, py - bcy))
      };
    });

    overlay.addEventListener('pointermove', (e) => {
      const rect = overlay.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: px, y: py });
      }
      if (!gesture || gesture.mode === 'wait_all_lift') return;

      if (gesture.mode === 'origin_badge_hit' || gesture.mode === 'render_cam_hit') {
        if (pointers.size !== 1) return;
        const dist = Math.hypot(px - gesture.startX, py - gesture.startY);
        if (dist <= 8) return;
        gesture.mode = 'cam_orbit';
        gesture.dragStarted = true;
        this.renderer?.hide3DOriginAndCamBadges?.();
        if (!gesture.isSceneView && !gesture.staged3DOnly && !gesture.undoPushed) {
          this.pushUndo();
          gesture.undoPushed = true;
        }
      }

      if (gesture.mode === 'chroma_pick') {
        this._sampleChromaColorAt(px, py);
        return;
      }

      if (gesture.mode === 'cam_pinch_pan' && pointers.size >= 2) {
        const pts = [...pointers.values()];
        const curDist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const curMidX = (pts[0].x + pts[1].x) / 2;
        const curMidY = (pts[0].y + pts[1].y) / 2;
        const { origCam, sx, sy, staged3DOnly, isSceneView } = gesture;
        const rawZoom = gesture.curZoom * (curDist / Math.max(12, gesture.prevDist || gesture.startDist));
        const nextZoom = isSceneView
          ? this._roundUnboundedZoom(Math.max(0.06, Math.min(24, rawZoom)))
          : this._roundUnboundedZoom(rawZoom);
        const stepZoom = this._safePositiveZoom((gesture.curZoom + nextZoom) * 0.5);
        const stepDx = curMidX - (gesture.prevMidX ?? gesture.startMidX);
        const stepDy = curMidY - (gesture.prevMidY ?? gesture.startMidY);
        const panScaleX = 1 / (stepZoom * sx);
        const panScaleY = 1 / (stepZoom * sy);
        const rotM = gesture.origRotMat || (gesture.origRotMat = this._buildCamRotMat(origCam.rotX || 0, origCam.rotY || 0, origCam.rotZ || 0));
        const vx = stepDx * panScaleX;
        const vy = -stepDy * panScaleY;
        gesture.curX = Number((gesture.curX - (rotM[0] * vx + rotM[1] * vy)).toFixed(1));
        gesture.curY = Number((gesture.curY + (rotM[4] * vx + rotM[5] * vy)).toFixed(1));
        gesture.curZ = Number((gesture.curZ - (rotM[8] * vx + rotM[9] * vy)).toFixed(1));
        gesture.curZoom = nextZoom;
        gesture.prevDist = curDist;
        gesture.prevMidX = curMidX;
        gesture.prevMidY = curMidY;
        const nextX = gesture.curX;
        const nextY = gesture.curY;
        const nextZ = gesture.curZ;
        if (isSceneView) {
          this._schedule3DSceneCamSmooth({ zoom: nextZoom, x: nextX, y: nextY, z: nextZ });
          return;
        }
        const canKeyNow = !staged3DOnly && (!this.isPlaying || Math.abs(this.currentFrame - (gesture.lastRecFrame ?? -999)) >= 2);
        this.setCameraProps(
          { zoom: nextZoom, x: nextX, y: nextY, z: nextZ },
          false,
          staged3DOnly ? false : (canKeyNow ? null : false)
        );
        if (canKeyNow) gesture.lastRecFrame = this.currentFrame;
        gesture.lastZoom = nextZoom;
        gesture.lastX = nextX;
        gesture.lastY = nextY;
        gesture.lastZ = nextZ;
        const recPrefix = staged3DOnly ? 'Pending 3D · ' : (this.viewport3D.autoRecord ? 'REC · ' : '');
        this.set3DHudReadout(`${recPrefix}Cam (${Math.round(nextX)}, ${Math.round(nextY)}, ${Math.round(nextZ)}) · ${this._formatZoomLabel(nextZoom)}`);
        return;
      }

      if (gesture.mode === 'cam_orbit') {
        if (pointers.size !== 1) return;
        const dist = Math.hypot(px - gesture.startX, py - gesture.startY);
        if (!gesture.dragStarted && dist < 4) return;
        if (!gesture.dragStarted) {
          gesture.dragStarted = true;
          gesture.orbitAnchorX = px;
          gesture.orbitAnchorY = py;
          this.renderer?.hide3DOriginAndCamBadges?.();
          if (!gesture.isSceneView && !gesture.staged3DOnly && !gesture.undoPushed) {
            this.pushUndo();
            gesture.undoPushed = true;
          }
        }
        const dx = px - (gesture.orbitAnchorX ?? gesture.startX);
        const dy = py - (gesture.orbitAnchorY ?? gesture.startY);
        const degPerPx = 180 / Math.max(260, Math.min(rect.width, rect.height) * 0.85);
        const axisLock = this.viewport3D?.axisLock || 'free';
        const nextRY = axisLock === 'x' ? (gesture.origCam.rotY || 0) : Number(((gesture.origCam.rotY || 0) + dx * degPerPx).toFixed(1));
        const nextRX = axisLock === 'y' ? (gesture.origCam.rotX || 0) : Number(((gesture.origCam.rotX || 0) + dy * degPerPx).toFixed(1));
        if (gesture.isSceneView) {
          this._schedule3DSceneCamSmooth({ rotY: nextRY, rotX: nextRX });
          return;
        }
        const canKeyNow = !gesture.staged3DOnly && (!this.isPlaying || Math.abs(this.currentFrame - (gesture.lastRecFrame ?? -999)) >= 2);
        const rotUpdates = {};
        if (axisLock !== 'x') rotUpdates.rotY = nextRY;
        if (axisLock !== 'y') rotUpdates.rotX = nextRX;
        this.setCameraProps(rotUpdates, false, gesture.staged3DOnly ? false : (canKeyNow ? null : false));
        if (canKeyNow) gesture.lastRecFrame = this.currentFrame;
        gesture.lastRY = nextRY;
        gesture.lastRX = nextRX;
        const recPrefix = gesture.staged3DOnly ? 'Pending 3D · ' : (this.viewport3D.autoRecord ? 'REC · ' : '');
        this.set3DHudReadout(`${recPrefix}Orbit Y:${Math.round(nextRY)}° X:${Math.round(nextRX)}°`);
        return;
      }

      if (gesture.mode === 'planar_corner') {
        const corners = this.ensureDefaultPlanarCorners();
        const dx = (px - gesture.startX) / Math.max(1e-4, gesture.sx);
        const dy = (py - gesture.startY) / Math.max(1e-4, gesture.sy);
        corners[gesture.cornerIdx] = {
          x: clamp(Math.round(gesture.origCX + dx), -this.project.width / 2, this.project.width / 2),
          y: clamp(Math.round(gesture.origCY + dy), -this.project.height / 2, this.project.height / 2)
        };
        this.renderPreview();
        return;
      }

      if (gesture.mode === 'tracker') {
        const dx = (px - gesture.startX) / gesture.box.sx;
        const dy = (py - gesture.startY) / gesture.box.sy;
        this.trackerState.targetX = clamp(Math.round(gesture.origTX + dx), -this.project.width / 2, this.project.width / 2);
        this.trackerState.targetY = clamp(Math.round(gesture.origTY + dy), -this.project.height / 2, this.project.height / 2);
        const trkX = document.getElementById('trkX');
        const trkY = document.getElementById('trkY');
        if (trkX) trkX.value = String(this.trackerState.targetX);
        if (trkY) trkY.value = String(this.trackerState.targetY);
        this.updateTrackerSampleSwatch();
        this.renderPreview();
        return;
      }

      if (gesture.mode && gesture.mode.startsWith('triad_')) {
        if (pointers.size !== 1) return;
        const distFromStart = Math.hypot(px - gesture.startX, py - gesture.startY);
        if (!gesture.dragStarted) {
          if (distFromStart < 4) return;
          gesture.dragStarted = true;
          this.renderer?.hide3DOriginAndCamBadges?.();
          if (!gesture.isSceneView && !gesture.staged3DOnly && !gesture.undoPushed) {
            this.pushUndo();
            gesture.undoPushed = true;
          }
          if (gesture.mode.startsWith('triad_axis_')) {
            this.renderer.setActiveTriadMode('triad_orbit');
          }
        }
        const th = gesture.th || this.renderer.lastTriadHandles || { cx: 40, cy: rect.height - 52, r: 28 };
        const dxStep = px - gesture.prevX;
        const dyStep = py - gesture.prevY;
        const curAngle = Math.atan2(py - th.cy, px - th.cx);
        let dTheta = curAngle - gesture.prevScreenAngle;
        if (dTheta > Math.PI) dTheta -= Math.PI * 2;
        if (dTheta < -Math.PI) dTheta += Math.PI * 2;
        gesture.prevX = px;
        gesture.prevY = py;
        gesture.prevScreenAngle = curAngle;

        const isRing = gesture.mode.startsWith('triad_ring_');
        if (isRing) {
          const ringAxis = gesture.mode.slice('triad_ring_'.length);
          const curPose = gesture.isSceneView
            ? (this.viewport3D.sceneCam || gesture.origCam)
            : this.getEffectiveCamera(this.currentFrame);
          const { nz, tx, ty } = this._evalGimbalRingScreenTangent(curPose, ringAxis, px, py, th.cx, th.cy, th.r);
          let degDelta = 0;
          if (Math.abs(nz) >= 0.35 && Math.hypot(px - th.cx, py - th.cy) >= 6) {
            const cwx = -(py - th.cy);
            const cwy = px - th.cx;
            const sign = (tx * cwx + ty * cwy) >= 0 ? 1 : -1;
            degDelta = sign * ((dTheta * 180) / Math.PI);
          } else {
            const minLen2 = Math.pow((th.r * Math.PI) / 180, 2) * 0.35;
            const denom = Math.max(minLen2, tx * tx + ty * ty);
            degDelta = (dxStep * tx + dyStep * ty) / denom;
          }
          gesture.accumDeg += degDelta;
          const mOrig = gesture.origRotMat || (gesture.origRotMat = this._buildCamRotMat(
            gesture.origCam.rotX || 0,
            gesture.origCam.rotY || 0,
            gesture.origCam.rotZ || 0
          ));
          const rad = (gesture.accumDeg * Math.PI) / 180;
          let rDelta = Mat4.identity();
          if (ringAxis === 'x') rDelta = Mat4.rotateX(rDelta, rad);
          else if (ringAxis === 'y') rDelta = Mat4.rotateY(rDelta, rad);
          else rDelta = Mat4.rotateZ(rDelta, -rad);
          const mNext = Mat4.multiply(mOrig, rDelta);
          const nextRot = this._decomposeCamRotMat(mNext, curPose);
          const rotPayload = {
            rotX: Number(nextRot.rotX.toFixed(1)),
            rotY: Number(nextRot.rotY.toFixed(1)),
            rotZ: Number(nextRot.rotZ.toFixed(1))
          };
          if (gesture.isSceneView) {
            this._schedule3DSceneCamSmooth(rotPayload);
          } else {
            const canKeyNow = !gesture.staged3DOnly && (!this.isPlaying || Math.abs(this.currentFrame - (gesture.lastRecFrame ?? -999)) >= 2);
            this.setCameraProps(rotPayload, false, gesture.staged3DOnly ? false : (canKeyNow ? null : false));
            if (canKeyNow) gesture.lastRecFrame = this.currentFrame;
            gesture.lastRot = rotPayload;
            const recPrefix = gesture.staged3DOnly ? 'Pending 3D · ' : (this.viewport3D.autoRecord ? 'REC · ' : '');
            const primaryDeg = ringAxis === 'x' ? rotPayload.rotX : ringAxis === 'y' ? rotPayload.rotY : rotPayload.rotZ;
            this.set3DHudReadout(`${recPrefix}Gimbal ${ringAxis.toUpperCase()}: ${Math.round(primaryDeg)}°`);
          }
          return;
        }

        // triad_orbit or dragged triad_axis_*: free dual-axis sphere orbit
        const dx = px - gesture.startX;
        const dy = py - gesture.startY;
        const axisLock = this.viewport3D?.axisLock || 'free';
        const nextRY = axisLock === 'x' ? (gesture.origCam.rotY || 0) : Number(((gesture.origCam.rotY || 0) + dx * 0.65).toFixed(1));
        const nextRX = axisLock === 'y' ? (gesture.origCam.rotX || 0) : Number(((gesture.origCam.rotX || 0) + dy * 0.65).toFixed(1));
        if (gesture.isSceneView) {
          this._schedule3DSceneCamSmooth({ rotY: nextRY, rotX: nextRX });
        } else {
          const canKeyNow = !gesture.staged3DOnly && (!this.isPlaying || Math.abs(this.currentFrame - (gesture.lastRecFrame ?? -999)) >= 2);
          const rotUpdates = {};
          if (axisLock !== 'x') rotUpdates.rotY = nextRY;
          if (axisLock !== 'y') rotUpdates.rotX = nextRX;
          this.setCameraProps(rotUpdates, false, gesture.staged3DOnly ? false : (canKeyNow ? null : false));
          if (canKeyNow) gesture.lastRecFrame = this.currentFrame;
          gesture.lastRY = nextRY;
          gesture.lastRX = nextRX;
          const recPrefix = gesture.staged3DOnly ? 'Pending 3D · ' : (this.viewport3D.autoRecord ? 'REC · ' : '');
          this.set3DHudReadout(`${recPrefix}Sphere Orbit Y:${Math.round(nextRY)}° X:${Math.round(nextRX)}°`);
        }
        return;
      }

      const { mode, isCameraGizmo, startX, startY, origTf, origCam, layer, box, gizmo, startAngle, startDist, staged3DOnly } = gesture;
      if (!gesture.dragStarted) {
        if (Math.hypot(px - startX, py - startY) < 3) return;
        gesture.dragStarted = true;
        if (!staged3DOnly && !gesture.undoPushed) {
          this.pushUndo();
          gesture.undoPushed = true;
        }
      }

      const axisLock = this.viewport3D?.enabled ? (this.viewport3D.axisLock || 'free') : 'free';

      if (isCameraGizmo && origCam) {
        const camRecFlag = staged3DOnly ? false : null;
        const camDist = this._get3DCameraBaseDistance();
        const depthScale = Math.max(0.28, Math.abs(camDist - (origCam.z || 0)) / Math.max(1, camDist));
        const zoomScale = 1 / this._safePositiveZoom(origCam.zoom || 1);
        const camSx = Math.max(1e-4, box?.sx ?? 1);
        const camSy = Math.max(1e-4, box?.sy ?? 1);
        if (mode === 'gizmo_x' && gizmo?.x) {
          const proj = (px - startX) * gizmo.x.dirX + (py - startY) * gizmo.x.dirY;
          const nx = Number((origCam.x + (proj * depthScale * zoomScale) / camSx).toFixed(1));
          this.setCameraProp('x', nx, false, camRecFlag);
          this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : 'REC · '}Cam (${Math.round(nx)}, ${Math.round(origCam.y || 0)}, ${Math.round(origCam.z || 0)})`);
        } else if (mode === 'gizmo_y' && gizmo?.y) {
          const proj = (px - startX) * gizmo.y.dirX + (py - startY) * gizmo.y.dirY;
          const ny = Number((origCam.y - (proj * depthScale * zoomScale) / camSy).toFixed(1));
          this.setCameraProp('y', ny, false, camRecFlag);
          this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : 'REC · '}Cam (${Math.round(origCam.x || 0)}, ${Math.round(ny)}, ${Math.round(origCam.z || 0)})`);
        } else if (mode === 'gizmo_z' && gizmo?.z) {
          const proj = (px - startX) * gizmo.z.dirX + (py - startY) * gizmo.z.dirY;
          const nz = Number(((origCam.z || 0) + (proj * 1.8 * depthScale * zoomScale) / camSx).toFixed(1));
          this.setCameraProp('z', nz, false, camRecFlag);
          this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : 'REC · '}Cam (${Math.round(origCam.x || 0)}, ${Math.round(origCam.y || 0)}, ${Math.round(nz)})`);
        } else if (mode === 'gizmo_rot_xy') {
          const nextRY = axisLock === 'x' ? (origCam.rotY || 0) : Number(((origCam.rotY || 0) + (px - startX) * 0.5).toFixed(1));
          const nextRX = axisLock === 'y' ? (origCam.rotX || 0) : Number(((origCam.rotX || 0) + (py - startY) * 0.5).toFixed(1));
          const rotUpdates = {};
          if (axisLock !== 'x') rotUpdates.rotY = nextRY;
          if (axisLock !== 'y') rotUpdates.rotX = nextRX;
          this.setCameraProps(rotUpdates, false, camRecFlag);
          this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : 'REC · '}Cam Orbit Y:${Math.round(nextRY)}° X:${Math.round(nextRX)}°`);
        } else if (mode === 'gizmo_rot_z' || mode === 'rotate') {
          const curAngle = Math.atan2(py - box.cy, px - box.cx);
          const degDelta = ((curAngle - startAngle) * 180) / Math.PI;
          const nRZ = Number(((origCam.rotZ || 0) + degDelta).toFixed(1));
          this.setCameraProp('rotZ', nRZ, false, camRecFlag);
          this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : 'REC · '}Cam Roll Z: ${Math.round(nRZ)}°`);
        } else if (mode === 'move') {
          if (axisLock === 'z') {
            const nz = Number(((origCam.z || 0) - ((py - startY) * 1.8 * depthScale * zoomScale) / camSx).toFixed(1));
            this.setCameraProp('z', nz, false, camRecFlag);
            this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : 'REC · '}Cam (${Math.round(origCam.x || 0)}, ${Math.round(origCam.y || 0)}, ${Math.round(nz)})`);
          } else {
            const nx = Number((origCam.x + ((px - startX) * depthScale * zoomScale) / camSx).toFixed(1));
            const ny = Number((origCam.y + ((py - startY) * depthScale * zoomScale) / camSy).toFixed(1));
            const moveUpdates = {};
            if (axisLock !== 'y') moveUpdates.x = nx;
            if (axisLock !== 'x') moveUpdates.y = ny;
            this.setCameraProps(moveUpdates, false, camRecFlag);
            this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : 'REC · '}Cam (${Math.round(axisLock === 'y' ? origCam.x : nx)}, ${Math.round(axisLock === 'x' ? origCam.y : ny)}, ${Math.round(origCam.z || 0)})`);
          }
        } else if (mode === 'scale') {
          const curDist = Math.max(10, Math.hypot(px - box.cx, py - box.cy));
          const nZoom = this._roundUnboundedZoom((origCam.zoom || 1) * (curDist / startDist));
          this.setCameraProp('zoom', nZoom, false, camRecFlag);
          this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : 'REC · '}Cam Zoom ${this._formatZoomLabel(nZoom)}`);
        }
        return;
      }

      const dragSx = Math.max(1e-5, box?.worldSx ?? box?.sx ?? 1);
      const dragSy = Math.max(1e-5, box?.worldSy ?? box?.sy ?? 1);

      if (mode === 'gizmo_x' && gizmo?.x) {
        const proj = (px - startX) * gizmo.x.dirX + (py - startY) * gizmo.x.dirY;
        const rawX = Math.round(origTf.x + proj / dragSx);
        const threshX = clamp(Math.round(12 / dragSx), 2, 120);
        const snap = computePreviewCenterSnap({
          rawX,
          rawY: origTf.y,
          thresholdX: threshX,
          thresholdY: 0,
          lockX: false,
          lockY: true,
          centerX: 0,
          centerY: 0
        });
        const nx = Math.round(snap.x);
        this.renderer.setPreviewSnapGuides({ snapX: snap.snapX, snapY: false });
        this.setLayerTransformProp(layer, 'x', nx, false);
        this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : ''}Move X: ${nx}px${snap.snapX ? ' · Center' : ''}`);
      } else if (mode === 'gizmo_y' && gizmo?.y) {
        const proj = (px - startX) * gizmo.y.dirX + (py - startY) * gizmo.y.dirY;
        const rawY = Math.round(origTf.y - proj / dragSy);
        const threshY = clamp(Math.round(12 / dragSy), 2, 120);
        const snap = computePreviewCenterSnap({
          rawX: origTf.x,
          rawY,
          thresholdX: 0,
          thresholdY: threshY,
          lockX: true,
          lockY: false,
          centerX: 0,
          centerY: 0
        });
        const ny = Math.round(snap.y);
        this.renderer.setPreviewSnapGuides({ snapX: false, snapY: snap.snapY });
        this.setLayerTransformProp(layer, 'y', ny, false);
        this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : ''}Move Y: ${ny}px${snap.snapY ? ' · Center' : ''}`);
      } else if (mode === 'gizmo_z' && gizmo?.z) {
        this.renderer.setPreviewSnapGuides(null);
        const proj = (px - startX) * gizmo.z.dirX + (py - startY) * gizmo.z.dirY;
        const nz = Math.round((origTf.z || 0) + (proj * 1.35) / dragSx);
        this.setLayerTransformProp(layer, 'z', nz, false);
        this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : ''}Depth Z: ${nz}`);
      } else if (mode === 'gizmo_rot_xy') {
        this.renderer.setPreviewSnapGuides(null);
        const dx = px - startX;
        const dy = py - startY;
        const nRY = axisLock === 'x' ? (origTf.rotY || 0) : Math.round((origTf.rotY || 0) + dx * 0.65);
        const nRX = axisLock === 'y' ? (origTf.rotX || 0) : Math.round((origTf.rotX || 0) - dy * 0.65);
        const rotUpdates = {};
        if (axisLock !== 'x') rotUpdates.rotY = nRY;
        if (axisLock !== 'y') rotUpdates.rotX = nRX;
        this.setLayerTransformProps(layer, rotUpdates, false);
        this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : ''}Tilt X:${nRX}° Yaw Y:${nRY}°`);
      } else if (mode === 'gizmo_rot_z' || mode === 'rotate') {
        this.renderer.setPreviewSnapGuides(null);
        const curAngle = Math.atan2(py - box.cy, px - box.cx);
        const degDelta = ((curAngle - startAngle) * 180) / Math.PI;
        const nRot = Math.round(origTf.rotation + degDelta);
        this.setLayerTransformProp(layer, 'rotation', nRot, false);
        if (this.viewport3D.enabled) this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : ''}Roll Z: ${nRot}°`);
      } else if (mode === 'move') {
        const dx = (px - startX) / dragSx;
        const dy = (py - startY) / dragSy;
        if (axisLock === 'z') {
          this.renderer.setPreviewSnapGuides(null);
          const nz = Math.round((origTf.z || 0) - dy * 1.35);
          this.setLayerTransformProp(layer, 'z', nz, false);
          if (this.viewport3D.enabled) this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : ''}Lock Z: ${nz}`);
        } else {
          const rawX = axisLock === 'y' ? Math.round(origTf.x) : Math.round(origTf.x + dx);
          const rawY = axisLock === 'x' ? Math.round(origTf.y) : Math.round(origTf.y + dy);
          const threshX = clamp(Math.round(12 / dragSx), 2, 120);
          const threshY = clamp(Math.round(12 / dragSy), 2, 120);
          const snap = computePreviewCenterSnap({
            rawX,
            rawY,
            thresholdX: threshX,
            thresholdY: threshY,
            lockX: axisLock === 'y',
            lockY: axisLock === 'x',
            centerX: 0,
            centerY: 0
          });
          const nx = Math.round(snap.x);
          const ny = Math.round(snap.y);
          this.renderer.setPreviewSnapGuides({ snapX: snap.snapX, snapY: snap.snapY });
          const moveUpdates = {};
          if (axisLock !== 'y') moveUpdates.x = nx;
          if (axisLock !== 'x') moveUpdates.y = ny;
          this.setLayerTransformProps(layer, moveUpdates, false);
          if (this.viewport3D.enabled) {
            const axisTag = axisLock === 'free' ? '' : `Lock ${axisLock.toUpperCase()} · `;
            this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : ''}${axisTag}Pos (${nx}, ${ny})`);
          }
        }
      } else if (mode === 'scale') {
        const curDist = Math.max(10, Math.hypot(px - box.cx, py - box.cy));
        const ratio = curDist / startDist;
        const sxVal = Math.max(0.01, Number((origTf.scaleX * ratio).toFixed(4)));
        const syVal = Math.max(0.01, Number((origTf.scaleY * ratio).toFixed(4)));
        this.setLayerTransformProps(layer, { scaleX: sxVal, scaleY: syVal }, false);
        if (this.viewport3D.enabled) this.set3DHudReadout(`${staged3DOnly ? 'Pending 3D · ' : ''}Scale ${sxVal.toFixed(2)}x`);
      }
    });

    // Smooth mouse-wheel / trackpad zoom & dolly in 3D Viewport (completely unbounded — fly freely behind/through Render Cam)
    overlay.addEventListener('wheel', (e) => {
      if (!this.viewport3D?.enabled) return;
      e.preventDefault();
      this.renderer?.hide3DOriginAndCamBadges?.();
      const isSceneView = this.viewport3D.viewMode === 'scene';
      const cur = isSceneView
        ? (this.viewport3D.sceneCam || (this.viewport3D.sceneCam = this._getDefaultSceneCam()))
        : this.getEffectiveCamera(this.currentFrame);
      const curGoal = (this._camSmoothGoal && this._camSmoothGoal.isSceneView === isSceneView)
        ? this._camSmoothGoal
        : {
            zoom: this._safePositiveZoom(cur.zoom || 1),
            x: Number(cur.x || 0),
            y: Number(cur.y || 0),
            z: Number(cur.z || 0)
          };

      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.0045);
        this._scheduleSmoothCameraMotion({
          isSceneView,
          targetZoom: this._safePositiveZoom(curGoal.zoom * factor)
        });
        return;
      }

      const zoomScale = 1 / this._safePositiveZoom(curGoal.zoom);
      const dollyStep = e.deltaY * 0.9 * zoomScale;
      if (isSceneView) {
        const rotM = this._buildCamRotMat(cur.rotX || 0, cur.rotY || 0, cur.rotZ || 0);
        this._scheduleSmoothCameraMotion({
          isSceneView: true,
          targetX: Number((curGoal.x + rotM[2] * dollyStep).toFixed(1)),
          targetY: Number((curGoal.y - rotM[6] * dollyStep).toFixed(1)),
          targetZ: Number((curGoal.z + rotM[10] * dollyStep).toFixed(1))
        });
      } else {
        const nextZ = curGoal.z + dollyStep;
        this._scheduleSmoothCameraMotion({ isSceneView: false, targetZ: nextZ });
      }
    }, { passive: false });

    const endGesture = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size > 0 && gesture?.mode === 'cam_pinch_pan') {
        if (!gesture.isSceneView && !gesture.staged3DOnly && this.viewport3D.autoRecord && gesture.lastZoom !== undefined) {
          const commitProps = { zoom: gesture.lastZoom, x: gesture.lastX, y: gesture.lastY };
          if (gesture.lastZ !== undefined) commitProps.z = gesture.lastZ;
          this.setCameraProps(commitProps, false, true);
        }
        const wasStaged = gesture.staged3DOnly || gesture.isSceneView;
        gesture = { mode: 'wait_all_lift', undoPushed: false };
        if (wasStaged) {
          this.updateTransportLabels();
          this.syncViewport3DUI();
          this.renderPreview();
        } else {
          this.onTimelineMutated();
        }
        return;
      }
      if (pointers.size === 0) {
        const hadSnapGuides = Boolean(this.renderer.previewSnapGuides?.snapX || this.renderer.previewSnapGuides?.snapY);
        this.renderer.setPreviewSnapGuides(null);
        if (!gesture && hadSnapGuides) {
          this.renderPreview();
        }
        if (gesture) {
          const g = gesture;
          gesture = null;
          if (g.mode === 'origin_badge_hit' || g.mode === 'render_cam_hit') {
            if (g.mode === 'origin_badge_hit') {
              this.renderer?.toggle3DOriginBadge?.();
            } else {
              this.renderer?.toggle3DRenderCamBadge?.();
            }
            this.renderPreview();
            return;
          }
          if (g.mode && g.mode.startsWith('triad_')) {
            this.renderer.setActiveTriadMode(null);
            const rect = overlay.getBoundingClientRect();
            const upX = e.clientX - rect.left;
            const upY = e.clientY - rect.top;
            const isTriadTap = !g.dragStarted && Math.hypot(upX - g.startX, upY - g.startY) <= 10;
            if (isTriadTap) {
              const nowMs = (typeof performance !== 'undefined' && typeof performance.now === 'function')
                ? performance.now()
                : Date.now();
              const prevTap = this._lastTriadTap;
              const isDoubleTap = Boolean(
                prevTap &&
                (nowMs - prevTap.atMs) <= 360 &&
                Math.hypot(upX - prevTap.x, upY - prevTap.y) <= 36
              );
              if (isDoubleTap) {
                this._lastTriadTap = null;
                this.resetTriadSphereOrientation();
                return;
              }
              this._lastTriadTap = { atMs: nowMs, x: upX, y: upY };
              if (g.mode.startsWith('triad_axis_')) {
                this.snapViewportOrientationToAxis(g.mode.slice('triad_axis_'.length));
                return;
              }
            } else {
              this._lastTriadTap = null;
            }
            if (!g.isSceneView && !g.staged3DOnly && this.viewport3D.autoRecord) {
              if (g.lastRot) {
                this.setCameraProps(g.lastRot, false, true);
              } else {
                const commitRot = {};
                if (g.lastRY !== undefined) commitRot.rotY = g.lastRY;
                if (g.lastRX !== undefined) commitRot.rotX = g.lastRX;
                if (Object.keys(commitRot).length) this.setCameraProps(commitRot, false, true);
              }
            }
            if (g.staged3DOnly && g.dragStarted) {
              this.updateTransportLabels();
              this.syncViewport3DUI();
              this.panels?.renderCameraPanel();
              this.renderPreview();
            } else if (g.undoPushed) {
              this.onTimelineMutated();
            } else {
              this.syncViewport3DUI();
              this.renderPreview();
            }
            return;
          }
          if (g.mode === 'deselect_tap') {
            const rect = overlay.getBoundingClientRect();
            const upX = e.clientX - rect.left;
            const upY = e.clientY - rect.top;
            if (Math.hypot(upX - g.startX, upY - g.startY) <= 8) {
              this.selectLayer(null);
            }
            if (hadSnapGuides) this.renderPreview();
            return;
          }
          if (g.mode === 'cam_orbit' && !g.dragStarted) {
            if (g.pendingLayerPick) {
              this.selectLayer(g.pendingLayerPick);
            }
            if (hadSnapGuides) this.renderPreview();
            return;
          }
          if (g.mode === 'cam_orbit' && !g.isSceneView && !g.staged3DOnly && this.viewport3D.autoRecord && g.lastRY !== undefined) {
            this.setCameraProps({ rotY: g.lastRY, rotX: g.lastRX }, false, true);
          }
          if (g.mode === 'cam_pinch_pan' && !g.isSceneView && !g.staged3DOnly && this.viewport3D.autoRecord && g.lastZoom !== undefined) {
            const commitProps = { zoom: g.lastZoom, x: g.lastX, y: g.lastY };
            if (g.lastZ !== undefined) commitProps.z = g.lastZ;
            this.setCameraProps(commitProps, false, true);
          }
          if (g.mode === 'chroma_pick') {
            this.chromaPickerState.dragging = false;
            this.renderPreview();
            return;
          }
          if (g.mode === 'tracker') {
            this.trackerState.dragging = false;
            this.updateTrackerSampleSwatch();
            this.renderPreview();
          } else if (g.staged3DOnly && g.dragStarted) {
            this.updateTransportLabels();
            this.syncViewport3DUI();
            this.panels?.renderTextKeyframePanel();
            this.panels?.renderCameraPanel();
            this.renderPreview();
          } else if (g.undoPushed) {
            this.onTimelineMutated();
          } else if (hadSnapGuides) {
            this.renderPreview();
          }
        }
      }
    };
    overlay.addEventListener('pointerup', endGesture);
    overlay.addEventListener('pointercancel', endGesture);
  }

  bindNativeBridgeCallbacks() {
    window.__mfNative = {
      getPixabayApiKey: () => window.AndroidBridge?.getPixabayApiKey?.() || '',
      onOpenverseSearchResult: (reqId, payload) => {
        this.openverseAudio?.handleSearchResult?.(reqId, payload);
      },
      onAudioDownloadProgress: (reqId, trackId, pct) => {
        this.openverseAudio?.handleDownloadProgress?.(reqId, trackId, pct);
      },
      onAudioDownloadComplete: (reqId, payload) => {
        this.openverseAudio?.handleDownloadComplete?.(reqId, payload);
      },
      onStickerBridgeResult: (reqId, payload) => {
        this.stickerLibrary?.handleBridgeResult?.(reqId, payload);
      },
      onPixabaySearchResult: (reqId, payload) => {
        this.pixabayLibrary?.handleSearchResult?.(reqId, payload);
      },
      onPixabayDownloadProgress: (reqId, pxId, pct) => {
        this.pixabayLibrary?.handleDownloadProgress?.(reqId, pxId, pct);
      },
      onPixabayDownloadComplete: (reqId, payload) => {
        this.pixabayLibrary?.handleDownloadComplete?.(reqId, payload);
      },
      onAiModelDownloadProgress: (payload) => {
        if (!payload?.modelId) return;
        if (!this.aiModelDownloadState) this.aiModelDownloadState = {};
        this.aiModelDownloadState[payload.modelId] = payload;
        const pct = Math.max(0, Math.min(100, Math.round((payload.progress || 0) * 100)));
        const progEl = document.querySelector(`[data-ai-model-progress="${payload.modelId}"]`);
        if (progEl && payload.status === 'downloading') {
          progEl.classList.remove('d-none');
          const bar = progEl.querySelector('.progress-bar');
          if (bar) bar.style.width = `${pct}%`;
        } else if (payload.status === 'ready' || payload.status === 'error' || payload.status === 'verifying') {
          if (payload.status === 'ready') {
            this.renderer?.autoBgCache?.clear?.();
            window.AndroidBridge?.clearAiMaskCache?.();
            this.renderPreview();
            this.showToast(`Model AI ${payload.modelId} siap digunakan`);
          } else if (payload.status === 'error') {
            this.showToast(payload.message || 'Gagal mengunduh model AI');
          }
          if (this.panels?.isSheetOpen?.('sheetAdjust')) {
            this.panels.renderAdjustPanel({ force: true });
          }
        }
      },
      onAiMaskPrebakeProgress: (payload) => {
        if (!payload) return;
        const wrap = document.getElementById('aiPrebakeStatusWrap');
        const lbl = document.getElementById('aiPrebakeLabel');
        const pctEl = document.getElementById('aiPrebakePct');
        const bar = document.getElementById('aiPrebakeBar');
        const pct = Math.max(0, Math.min(100, Math.round((payload.progress || 0) * 100)));
        if (payload.status === 'running') {
          this.aiMaskPrebakeActive = true;
          this.aiMaskPrebakePct = payload.progress || 0;
          this.aiMaskPrebakeLabel = `Pre-bake ${payload.processed || 0}/${payload.total || 0} frame...`;
          if (wrap) wrap.classList.remove('d-none');
          if (lbl) lbl.textContent = this.aiMaskPrebakeLabel;
          if (pctEl) pctEl.textContent = `${pct}%`;
          if (bar) bar.style.width = `${pct}%`;
        } else if (payload.status === 'done') {
          this.aiMaskPrebakeActive = false;
          this.aiMaskPrebakePct = 1;
          if (wrap) wrap.classList.add('d-none');
          this.renderPreview();
          this.showToast(`Pre-bake AI selesai (${payload.succeeded || 0} frame)`);
        } else if (payload.status === 'error') {
          this.aiMaskPrebakeActive = false;
          if (wrap) wrap.classList.add('d-none');
          this.showToast(payload.message || 'Pre-bake AI gagal');
        }
      },
      onViewportResized: () => {
        this._lastNativeViewportSig = '';
        this._clampPreviewSplitHeight?.();
        this.renderer?.markPreviewLayoutDirty?.();
        this.renderer?.syncCanvasDimensions?.(this.project);
        this.syncNativePreviewViewport(true);
        this.renderPreview();
      },
      handleBack: () => {
        if (this.chromaPickerState?.active) {
          this.stopChromaColorPicker(true);
          return true;
        }
        const openModal = document.querySelector('.modal.show');
        if (openModal) {
          if (openModal.id === 'modalPixabayPreview') {
            this.pixabayLibrary?.closePreviewModal?.();
          } else {
            bootstrap.Modal.getInstance(openModal)?.hide();
          }
          return true;
        }
        const openSheet = document.querySelector('.offcanvas.show');
        if (openSheet) {
          bootstrap.Offcanvas.getInstance(openSheet)?.hide();
          return true;
        }
        if (this.isPreviewFullview) {
          this.exitPreviewFullview();
          return true;
        }
        this.pause();
        ProjectStorage.saveProject(this.project).finally(() => {
          window.location.href = './index.html';
        });
        return true;
      },
      onVoiceoverState: (state, msg) => {
        const vo = this.voiceoverState;
        if (state === 'recording') {
          vo.recording = true;
          vo.statusText = msg || 'Recording voiceover... Tap Stop when done';
          this.startVoiceoverTimer();
        } else {
          vo.recording = false;
          this.stopVoiceoverTimer();
          vo.statusText = state === 'denied' || state === 'error'
            ? (msg || 'Microphone unavailable')
            : 'Tap Mic to record voiceover at playhead';
          if (state === 'denied' || state === 'error') {
            this.showToast(vo.statusText);
          }
        }
        this.panels.renderAudioToolsPanel();
      },
      onTtsState: (state, msg) => {
        this.ttsStatusText = msg || (state === 'done' ? 'Voice clip generated on timeline!' : 'TTS status updated');
        if (state === 'error') this.showToast(this.ttsStatusText);
        else if (state === 'done') this.showToast('Added AI Voiceover track at playhead');
        const lbl = document.getElementById('lblTtsStatus');
        if (lbl) lbl.textContent = this.ttsStatusText;
      },
      onSpeechCaptionEvent: (type, payload = {}) => {
        const statusRow = document.getElementById('speechCaptionStatusRow');
        const statusLbl = document.getElementById('lblSpeechCaptionStatus');
        const rmsLbl = document.getElementById('lblSpeechRms');
        const btn = document.getElementById('btnLiveSpeechCaption');
        const box = document.getElementById('txtBatchCaptions');

        const setListeningUi = (active, textMsg) => {
          this._speechListening = active;
          if (btn) {
            btn.classList.toggle('btn-danger', active);
            btn.classList.toggle('btn-outline-success', !active);
            btn.innerHTML = active
              ? '<i class="bi bi-stop-circle-fill me-1"></i>Stop Dikte'
              : '<i class="bi bi-mic-fill me-1"></i>Dikte Suara';
          }
          if (statusRow) statusRow.classList.toggle('d-none', !active && type !== 'error');
          if (statusLbl && textMsg) statusLbl.textContent = textMsg;
        };

        if (type === 'state') {
          if (payload.status === 'listening') {
            if (!this._speechStartMs) {
              const fps = Math.max(1, this.project.fps || 30);
              this._speechBaseSec = (this.currentFrame || 0) / fps;
              this._speechStartMs = Date.now();
              this._speechCueIndex = 0;
            }
            setListeningUi(true, `Mendengarkan (${payload.lang || 'id-ID'})...`);
          } else {
            this._speechStartMs = 0;
            setListeningUi(false, 'Dikte selesai');
          }
        } else if (type === 'rms') {
          if (rmsLbl && Number.isFinite(payload.db)) {
            rmsLbl.textContent = `${Math.round(payload.db)} dB`;
          }
        } else if (type === 'partial') {
          if (statusLbl && payload.text) {
            statusLbl.textContent = `Live: "${payload.text}"`;
          }
        } else if (type === 'final' && payload.text) {
          const text = String(payload.text).trim();
          if (text && box) {
            const elapsedSec = this._speechStartMs ? Math.max(0.5, (Date.now() - this._speechStartMs) / 1000) : 2.0;
            const cueStart = (this._speechBaseSec || 0) + Math.max(0, elapsedSec - Math.min(3.5, Math.max(1.2, text.split(/\s+/).length * 0.42)));
            const cueEnd = (this._speechBaseSec || 0) + elapsedSec + 0.15;
            const fmtSrtTime = (secVal) => {
              const msTotal = Math.max(0, Math.round(secVal * 1000));
              const h = Math.floor(msTotal / 3600000);
              const m = Math.floor((msTotal % 3600000) / 60000);
              const s = Math.floor((msTotal % 60000) / 1000);
              const ms = msTotal % 1000;
              const p = (n, l = 2) => String(n).padStart(l, '0');
              return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
            };
            const existingBlocks = box.value.trim();
            this._speechCueIndex = (this._speechCueIndex || 0) + 1;
            const nextCue = `${this._speechCueIndex}\n${fmtSrtTime(cueStart)} --> ${fmtSrtTime(cueEnd)}\n${text}`;
            box.value = existingBlocks ? `${existingBlocks}\n\n${nextCue}` : nextCue;
            box.scrollTop = box.scrollHeight;
            if (statusLbl) statusLbl.textContent = `Ditambahkan: "${text}"`;
          }
        } else if (type === 'error') {
          this._speechStartMs = 0;
          setListeningUi(false, payload.message || 'Speech recognition error');
          this.showToast(payload.message || 'SpeechRecognizer unavailable');
        }
      },
      onMediaImportStarted: (count) => {
        pushMfRuntimeLog('import', 'info', `Memulai impor ${count} file (chunked)`, 'AndroidBridge');
        this.showToast(`Mengimpor ${count} file...`);
      },
      onMediaImportProgress: (fileIdx, totalFiles, pct) => {
        const cleanPct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
        const idx = Math.max(1, Number(fileIdx) || 1);
        const tot = Math.max(idx, Number(totalFiles) || 1);
        if (this.taskQueue?.active) {
          this.renderTaskQueueHud({
            active: true,
            title: `Mengimpor Media (${idx}/${tot})`,
            percent: cleanPct,
            detail: `Membaca blok data ${cleanPct}%`
          });
        }
        if (cleanPct === 100 || cleanPct % 25 === 0) {
          pushMfRuntimeLog('import', 'info', `Progres impor file ${idx}/${tot}: ${cleanPct}%`, 'ChunkReader');
        }
      },
      _exportJobs: new Map(),
      onExportProgress: (pct, detail) => {
        window.__mfNative?._exportProgressHandler?.(pct, detail);
      },
      onExportComplete: (jobId, resultJson) => {
        window.__mfNative?._exportJobs?.get?.(jobId)?.onComplete?.(resultJson);
      },
      onExportError: (jobId, errMsg) => {
        window.__mfNative?._exportJobs?.get?.(jobId)?.onError?.(errMsg);
      },
      onMediaImportCancelled: () => {
        pushMfRuntimeLog('import', 'info', 'Impor media dibatalkan', 'AndroidBridge');
      },
      onMediaImportError: (msg) => {
        const clean = String(msg || 'Gagal mengimpor media');
        pushMfRuntimeLog('import', 'error', clean, 'AndroidBridge');
        this.showToast(clean);
      },
      _pendingImportBatches: [],
      _coverImportIds: new Set(),
      _skippedDuplicateIds: new Map(),
      _finalizeImportBatchIfReady: async (mediaId) => {
        const batches = window.__mfNative._pendingImportBatches || [];
        for (let bIdx = batches.length - 1; bIdx >= 0; bIdx--) {
          const batch = batches[bIdx];
          if (!batch.itemIds.includes(mediaId)) continue;
          const allReady = batch.itemIds.every((id) => {
            const it = (this.mediaItems || []).find((m) => m && m.id === id);
            return it && this.isMediaItemReady(it);
          });
          if (!allReady) continue;
          batches.splice(bIdx, 1);
          const readyItems = batch.itemIds
            .map((id) => (this.mediaItems || []).find((m) => m && m.id === id))
            .filter(Boolean);
          if (readyItems.length > 0 && batch.intent !== 'library') {
            await this._applyCompletedImportIntent(readyItems, batch.intent);
          }
        }
      },
      onMediaImportQueued: (queuedItems) => {
        if (!Array.isArray(queuedItems) || queuedItems.length === 0) return;
        const intent = this.importIntent || 'library';
        this.importIntent = 'library';
        if (intent === 'project_cover' || intent === 'project_cover_video') {
          for (const q of queuedItems) {
            if (q?.id) window.__mfNative._coverImportIds.add(q.id);
          }
          return;
        }
        const batchIds = [];
        const reusedReadyIds = [];
        for (let i = queuedItems.length - 1; i >= 0; i--) {
          const q = queuedItems[i];
          if (!q || !q.id) continue;
          const dup = this.findDuplicateMediaItem(q, q.id);
          if (dup) {
            window.__mfNative._skippedDuplicateIds.set(q.id, dup.item.id);
            this._logDuplicateMediaSkipped(q, dup);
            if (intent !== 'library' && !batchIds.includes(dup.item.id)) {
              batchIds.unshift(dup.item.id);
              reusedReadyIds.push(dup.item.id);
            }
            continue;
          }
          const isVideo = q.type === 'video';
          const placeholder = {
            id: q.id,
            name: q.name || 'Media',
            type: q.type || 'video',
            sizeBytes: Number(q.sizeBytes) || 0,
            lastModified: Number(q.lastModified) || 0,
            sourceUri: q.sourceUri || '',
            originalUri: q.originalUri || '',
            filePath: q.filePath || '',
            originalPath: q.originalPath || '',
            fileFingerprint: q.fileFingerprint || '',
            width: 0,
            height: 0,
            durationMs: 0,
            fps: 30,
            url: '',
            thumbUrl: '',
            fileName: q.fileName || '',
            importing: true,
            progressPct: 0,
            importStage: 'importing',
            proxyStatus: isVideo ? 'queued' : 'none',
            importError: '',
            proxyError: '',
            addedAt: Date.now()
          };
          const existingIdx = (this.mediaItems || []).findIndex((m) => m && m.id === q.id);
          if (existingIdx >= 0) {
            this.mediaItems[existingIdx] = { ...this.mediaItems[existingIdx], ...placeholder };
          } else {
            this.mediaItems.unshift(placeholder);
          }
          batchIds.unshift(q.id);
        }
        if (batchIds.length > 0) {
          window.__mfNative._pendingImportBatches.push({ intent, itemIds: batchIds });
        }
        this.rebuildMediaMap();
        this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
        this.openSheet('sheetMedia');
        if (reusedReadyIds.length > 0 && intent !== 'library') {
          window.__mfNative._finalizeImportBatchIfReady(reusedReadyIds[0]);
        }
      },
      onMediaImportItemProgress: (mediaId, pct, stage) => {
        if (!mediaId) return;
        if (window.__mfNative._coverImportIds.has(mediaId)) return;
        if (window.__mfNative._skippedDuplicateIds.has(mediaId)) return;
        const item = (this.mediaItems || []).find((m) => m && m.id === mediaId);
        if (!item) return;
        if (item.importStage === 'proxy' || item.importStage === 'ready' || item.importStage === 'error') return;
        const cleanPct = Math.max(0, Math.min(99, Math.round(Number(pct) || 0)));
        const stageName = String(stage || 'importing');
        if (item.progressPct === cleanPct && item.importStage === stageName) return;
        item.importing = true;
        item.progressPct = cleanPct;
        item.importStage = stageName;
        const prevRenderPct = item._lastRenderedPct ?? -1;
        if (Math.abs(cleanPct - prevRenderPct) >= 2 || stageName !== item._lastRenderedStage) {
          item._lastRenderedPct = cleanPct;
          item._lastRenderedStage = stageName;
          this.panels?.renderMediaLibrary?.(this.mediaItems);
        }
      },
      onMediaItemCopyDone: async (itemData) => {
        if (!itemData || !itemData.id) return;
        if (window.__mfNative._coverImportIds.has(itemData.id)) {
          window.__mfNative._coverImportIds.delete(itemData.id);
          if (itemData.type === 'video' && (itemData.proxyUrl || itemData.url)) {
            this.setCoverModalTab('frame');
            this._loadVideoIntoCoverScrubber(itemData.proxyUrl || itemData.url);
          }
          return;
        }
        if (window.__mfNative._skippedDuplicateIds.has(itemData.id)) return;
        const dupCopy = this.findDuplicateMediaItem(itemData, itemData.id);
        if (dupCopy) {
          window.__mfNative._skippedDuplicateIds.set(itemData.id, dupCopy.item.id);
          this.mediaItems = (this.mediaItems || []).filter((m) => m && m.id !== itemData.id);
          this._remapPendingImportBatchId(itemData.id, dupCopy.item.id);
          this._logDuplicateMediaSkipped(itemData, dupCopy);
          this.rebuildMediaMap();
          this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
          await window.__mfNative._finalizeImportBatchIfReady(dupCopy.item.id);
          return;
        }
        const idx = (this.mediaItems || []).findIndex((m) => m && m.id === itemData.id);
        const existing = idx >= 0 ? this.mediaItems[idx] : null;
        const merged = {
          ...(existing || {}),
          ...itemData,
          importing: true,
          progressPct: 25,
          importStage: 'proxy',
          proxyStatus: 'processing',
          addedAt: existing?.addedAt || Date.now()
        };
        delete merged._lastRenderedPct;
        delete merged._lastRenderedStage;
        if (idx >= 0) this.mediaItems[idx] = merged;
        else this.mediaItems.unshift(merged);
        this.rebuildMediaMap();
        this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
      },
      onMediaItemReady: async (itemData) => {
        if (!itemData || !itemData.id) return;
        if (window.__mfNative._coverImportIds.has(itemData.id)) {
          window.__mfNative._coverImportIds.delete(itemData.id);
          if (itemData.type === 'image') {
            await this._applyProjectCoverFromImageUrl(itemData.url || itemData.thumbUrl || '', itemData.thumbUrl || '');
          } else if (itemData.type === 'video' && (itemData.proxyUrl || itemData.url)) {
            this.setCoverModalTab('frame');
            this._loadVideoIntoCoverScrubber(itemData.proxyUrl || itemData.url);
          }
          return;
        }
        if (window.__mfNative._skippedDuplicateIds.has(itemData.id)) {
          if (itemData.type !== 'video') {
            window.__mfNative._skippedDuplicateIds.delete(itemData.id);
          }
          return;
        }
        const dupReady = this.findDuplicateMediaItem(itemData, itemData.id);
        if (dupReady) {
          window.__mfNative._skippedDuplicateIds.set(itemData.id, dupReady.item.id);
          this.mediaItems = (this.mediaItems || []).filter((m) => m && m.id !== itemData.id);
          this._remapPendingImportBatchId(itemData.id, dupReady.item.id);
          this._logDuplicateMediaSkipped(itemData, dupReady);
          this.rebuildMediaMap();
          this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
          await window.__mfNative._finalizeImportBatchIfReady(dupReady.item.id);
          return;
        }
        const idx = (this.mediaItems || []).findIndex((m) => m && m.id === itemData.id);
        const existing = idx >= 0 ? this.mediaItems[idx] : null;
        const alreadyFinishedProxy = existing && (existing.proxyStatus === 'ready' || existing.proxyStatus === 'error');
        const rawProxyStatus = itemData.proxyStatus || (itemData.type === 'video' ? 'skipped' : 'none');
        const effectiveProxyStatus = alreadyFinishedProxy ? existing.proxyStatus : rawProxyStatus;
        const awaitingProxy = itemData.type === 'video' && (effectiveProxyStatus === 'queued' || effectiveProxyStatus === 'processing');
        const readyItem = {
          ...(existing || {}),
          ...itemData,
          proxyStatus: effectiveProxyStatus,
          importing: awaitingProxy,
          progressPct: awaitingProxy ? Math.max(25, Math.min(99, Number(existing?.progressPct) || 25)) : 100,
          importStage: awaitingProxy ? 'proxy' : 'ready',
          importError: '',
          addedAt: existing?.addedAt || Date.now()
        };
        if (readyItem.type === 'video' && readyItem.proxyStatus !== 'ready') {
          try {
            const cat = await ProjectStorage.listMediaItems();
            const reusable = this.findReusableCatalogMedia(readyItem, cat);
            if (reusable) this._applyReusableProxyFromCatalog(readyItem, reusable);
          } catch {}
        }
        delete readyItem._lastRenderedPct;
        delete readyItem._lastRenderedStage;
        if (idx >= 0) this.mediaItems[idx] = readyItem;
        else this.mediaItems.unshift(readyItem);
        try {
          await ProjectStorage.saveMediaItem(readyItem);
        } catch {}
        this.rebuildMediaMap();
        this._schedulePersistProjectMediaRefs();
        this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
        this._updateProxySettingsStatusLabel();
        if (!readyItem.importing && (readyItem.type === 'audio' || readyItem.type === 'video')) {
          setTimeout(() => {
            Promise.resolve(this.audioEngine.loadBuffer(readyItem)).then((buf) => {
              if (buf) this.refreshTimelineOnly();
            }).catch(() => {});
          }, 120);
        }
        await window.__mfNative._finalizeImportBatchIfReady(readyItem.id);
      },
      onMediaProxyProgress: (mediaId, pct) => {
        if (!mediaId || window.__mfNative._skippedDuplicateIds.has(mediaId)) return;
        const item = (this.mediaItems || []).find((m) => m && m.id === mediaId);
        if (!item || item.importStage === 'error') return;
        const rawProxyPct = Math.max(0, Math.min(100, Number(pct) || 0));
        const combinedPct = Math.max(25, Math.min(99, 25 + Math.round(rawProxyPct * 0.74)));
        const nextPct = Math.max(Number(item.progressPct) || 25, combinedPct);
        const stageChanged = item.importStage !== 'proxy' || item.proxyStatus !== 'processing';
        item.importing = true;
        item.proxyStatus = 'processing';
        item.importStage = 'proxy';
        item.progressPct = nextPct;
        const prevRenderPct = item._lastRenderedPct ?? -1;
        if (stageChanged || Math.abs(nextPct - prevRenderPct) >= 2) {
          item._lastRenderedPct = nextPct;
          item._lastRenderedStage = 'proxy';
          this.panels?.renderMediaLibrary?.(this.mediaItems, { force: stageChanged });
        }
      },
      onMediaProxyError: async (mediaId, errMsg) => {
        if (!mediaId) return;
        if (window.__mfNative._skippedDuplicateIds.delete(mediaId)) return;
        const item = (this.mediaItems || []).find((m) => m && m.id === mediaId);
        if (!item) return;
        const reason = String(errMsg || 'Pembuatan proxy gagal').trim();
        item.proxyStatus = 'error';
        item.proxyError = reason;
        item.importing = false;
        item.progressPct = 100;
        item.importStage = 'ready';
        delete item._lastRenderedPct;
        delete item._lastRenderedStage;
        try {
          await ProjectStorage.saveMediaItem(item);
        } catch {}
        this.rebuildMediaMap();
        this._schedulePersistProjectMediaRefs();
        this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
        this._updateProxySettingsStatusLabel();
        pushMfRuntimeLog('import', 'warn', `Proxy gagal untuk ${item.name}: ${reason}`, 'VideoProxyWorker');
        await window.__mfNative._finalizeImportBatchIfReady(item.id);
      },
      onMediaImportItemError: (mediaId, errMsg) => {
        window.__mfNative._coverImportIds.delete(mediaId);
        if (window.__mfNative._skippedDuplicateIds.delete(mediaId)) return;
        const reason = String(errMsg || 'Gagal mengimpor media').trim();
        const existing = (this.mediaItems || []).find((m) => m && m.id === mediaId);
        if (existing) {
          existing.importing = false;
          existing.importStage = 'error';
          existing.importError = reason;
          existing.proxyStatus = existing.type === 'video' ? 'error' : 'none';
          delete existing._lastRenderedPct;
          delete existing._lastRenderedStage;
        }
        for (const b of (window.__mfNative._pendingImportBatches || [])) {
          b.itemIds = b.itemIds.filter((id) => id !== mediaId);
        }
        pushMfRuntimeLog('import', 'error', `${existing?.name || mediaId}: ${reason}`, 'ImportMedia');
        this.rebuildMediaMap();
        this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
        this.showToast(reason);
      },
      onProxyWorkerStatus: (status) => {
        if (status && typeof status === 'object') {
          this._proxyWorkerStatus = status;
          this._updateProxySettingsStatusLabel();
        }
      },
      onMediaProxyReady: async (proxyInfo) => {
        if (!proxyInfo || !proxyInfo.mediaId) return;
        if (window.__mfNative._skippedDuplicateIds.delete(proxyInfo.mediaId)) return;
        const item = (this.mediaItems || []).find((m) => m && m.id === proxyInfo.mediaId);
        if (!item) return;
        item.proxyFileName = proxyInfo.proxyFileName || item.proxyFileName || '';
        item.proxyUrl = proxyInfo.proxyUrl || item.proxyUrl || '';
        item.proxyWidth = Number(proxyInfo.proxyWidth) || item.proxyWidth || 0;
        item.proxyHeight = Number(proxyInfo.proxyHeight) || item.proxyHeight || 0;
        item.proxySizeBytes = Number(proxyInfo.proxySizeBytes) || item.proxySizeBytes || 0;
        item.proxyHwAccelerated = Boolean(proxyInfo.proxyHwAccelerated);
        item.proxyStatus = 'ready';
        item.importing = false;
        item.progressPct = 100;
        item.importStage = 'ready';
        delete item._lastRenderedPct;
        delete item._lastRenderedStage;
        try {
          await ProjectStorage.saveMediaItem(item);
        } catch {}
        this.rebuildMediaMap();
        this._schedulePersistProjectMediaRefs();
        this._lastNativeSceneJsonSent = '';
        this.panels?.renderMediaLibrary?.(this.mediaItems, { force: true });
        this._updateProxySettingsStatusLabel();
        this._telemetryLogStore?.record(
          'gpu',
          `Proxy ringan siap: ${item.name} (${item.proxyWidth}×${item.proxyHeight}${item.proxyHwAccelerated ? ' · HW Decode' : ''})`,
          'info',
          `proxy_ready_${item.id}`
        );
        if (item.type === 'video') {
          setTimeout(() => {
            Promise.resolve(this.audioEngine.loadBuffer(item)).then((buf) => {
              if (buf) this.refreshTimelineOnly();
            }).catch(() => {});
          }, 120);
        }
        await window.__mfNative._finalizeImportBatchIfReady(item.id);
        const dec = this.renderer?.evaluateProjectProxy?.(this.project, this.currentFrame, false);
        if (dec?.useProxy) {
          if (!this.isPlaying) {
            this.renderer?.seekVideosForFrame?.(this.project, this.currentFrame, this.mediaMap, false)?.catch?.(() => {});
          }
          this.renderPreview();
        }
      },
      _analysisJobs: new Map(),
      onAnalysisProgress: (jobId, progress) => {
        window.__mfNative?._analysisJobs?.get?.(jobId)?.onProgress?.(progress);
      },
      onAnalysisComplete: (jobId, payload) => {
        window.__mfNative?._analysisJobs?.get?.(jobId)?.onComplete?.(payload);
      },
      onAnalysisError: (jobId, errMsg) => {
        window.__mfNative?._analysisJobs?.get?.(jobId)?.onError?.(errMsg);
      },
      onWaveformPeaksReady: (reqId, payload) => {
        this.audioEngine?.resolveNativeWaveformRequest?.(reqId, payload);
      },
      _filmstripRequests: new Map(),
      requestVideoFilmstrip: (fileName, proxyFileName = '', maxFrames = 6) => {
        if (!window.AndroidBridge?.extractVideoFilmstripAsync) {
          return Promise.resolve([]);
        }
        return new Promise((resolve) => {
          const reqId = `fs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const timer = setTimeout(() => {
            if (window.__mfNative?._filmstripRequests?.has(reqId)) {
              window.__mfNative._filmstripRequests.delete(reqId);
              resolve([]);
            }
          }, 5500);
          window.__mfNative._filmstripRequests.set(reqId, (payload) => {
            clearTimeout(timer);
            const tiles = payload?.ok && Array.isArray(payload.tiles) ? payload.tiles : [];
            resolve(tiles);
          });
          try {
            window.AndroidBridge.extractVideoFilmstripAsync(reqId, fileName || '', proxyFileName || '', maxFrames);
          } catch {
            clearTimeout(timer);
            window.__mfNative._filmstripRequests.delete(reqId);
            resolve([]);
          }
        });
      },
      onVideoFilmstripReady: (reqId, payload) => {
        const cb = window.__mfNative?._filmstripRequests?.get?.(reqId);
        if (cb) {
          window.__mfNative._filmstripRequests.delete(reqId);
          cb(payload);
        }
      },
      onMediaImported: async (items) => {
        if (!Array.isArray(items) || items.length === 0) return;
        const intent = this.importIntent || 'library';
        this.importIntent = 'library';
        pushMfRuntimeLog('import', 'info', `Menerima ${items.length} media (${intent})`, 'onMediaImported');

        if (intent === 'project_cover') {
          const firstImg = items.find((m) => m?.type === 'image') || items[0];
          if (firstImg) {
            await this._applyProjectCoverFromImageUrl(firstImg.url || firstImg.thumbUrl || '', firstImg.thumbUrl || '');
          }
          return;
        }
        if (intent === 'project_cover_video') {
          const firstVid = items.find((m) => m?.type === 'video') || items[0];
          if (firstVid && (firstVid.proxyUrl || firstVid.url)) {
            this.setCoverModalTab('frame');
            this._loadVideoIntoCoverScrubber(firstVid.proxyUrl || firstVid.url);
          }
          return;
        }

        try {
          await this.taskQueue.enqueue('Memproses Media Impor', async (report) => {
            const imported = [];
            const totalItems = items.length;
            for (let idx = 0; idx < totalItems; idx++) {
              const raw = items[idx];
              report(
                Math.max(5, Math.round(((idx + 0.4) / totalItems) * 55)),
                `Menyimpan ${raw?.name || `Media ${idx + 1}`} (${idx + 1}/${totalItems})`
              );
              await this._yieldUiFrame();
              const dup = this.findDuplicateMediaItem(raw, raw?.id);
              if (dup) {
                this._logDuplicateMediaSkipped(raw, dup);
                if (intent !== 'library' && !imported.some((m) => m.id === dup.item.id)) {
                  imported.push(dup.item);
                }
                continue;
              }
              const item = { ...raw, addedAt: Date.now() };
              if (item.type === 'video' && item.proxyStatus !== 'ready') {
                try {
                  const cat = await ProjectStorage.listMediaItems();
                  const reusable = this.findReusableCatalogMedia(item, cat);
                  if (reusable) this._applyReusableProxyFromCatalog(item, reusable);
                } catch {}
              }
              try {
                await ProjectStorage.saveMediaItem(item);
              } catch (saveErr) {
                pushMfRuntimeLog('storage', 'warn', `Simpan IDB media dilewati: ${saveErr?.message || saveErr}`, 'onMediaImported');
              }
              this.mediaItems.unshift(item);
              imported.push(item);
            }
            this.rebuildMediaMap();
            this._schedulePersistProjectMediaRefs();
            if (imported.length === 0) {
              this.panels.renderMediaLibrary(this.mediaItems, { force: true });
              report(100, 'Duplikat dilewati');
              return;
            }

            if (intent === 'replace_selected' && this.getSelectedLayer()) {
              report(85, 'Mengganti klip...');
              await this._yieldUiFrame();
              await Promise.race([
                this.replaceSelectedWithMedia(imported[0]),
                new Promise((res) => setTimeout(res, 2500))
              ]);
              this.panels.renderMediaLibrary(this.mediaItems);
              report(100, 'Selesai');
              return;
            }

            if (intent === 'model3d_add') {
              this.mediaPickerContext = null;
              this.panels.renderMediaLibrary(this.mediaItems);
              report(78, 'Memasang Model 3D ke timeline...');
              await this._yieldUiFrame();
              let createdModelLayer = null;
              this.mutateProject(() => {
                for (const item of imported) {
                  const modelItem = item.type === 'model3d' ? item : { ...item, type: 'model3d' };
                  const layer = TimelineEngine.createModel3DLayer(this.project, modelItem, this.currentFrame);
                  TimelineEngine.addLayer(this.project, layer);
                  TimelineEngine.normalizeTrackZOrder(this.project);
                  createdModelLayer = layer;
                }
                if (createdModelLayer) this.selectedLayerId = createdModelLayer.id;
              });
              if (!this.viewport3D?.enabled) {
                this.setViewport3DEnabled(true);
              }
              this.openSheet('sheetModel3D');
              report(100, 'Impor selesai');
              this.showToast(`Model 3D (${createdModelLayer?.name || imported[0]?.name || 'GLB'}) ditambahkan`);
              return;
            }

            if (intent === 'main_append' || intent === 'overlay_at_playhead' || intent === 'audio_at_playhead') {
              this.mediaPickerContext = null;
              this.panels.renderMediaLibrary(this.mediaItems);
              report(68, 'Menyusun di timeline...');
              await this._yieldUiFrame();
              const existingBeforeImport = [...this.project.layers];
              const shouldAutoMatchRatio = TimelineEngine.shouldAutoMatchFirstMedia(this.project, existingBeforeImport);
              const createdLayers = [];
              let cursor = intent === 'main_append'
                ? TimelineEngine.getMainTrackEndFrame(this.project)
                : this.currentFrame;

              let firstCreated = null;
              let lastCreated = null;
              let matchedRatioLabel = '';
              let matchedFpsLabel = '';
              this.mutateProject(() => {
                // Automatically match canvas aspect ratio to the first visual media placed on timeline
                if (shouldAutoMatchRatio && (intent === 'main_append' || intent === 'overlay_at_playhead')) {
                  const firstVis = imported.find((m) => (m.type === 'video' || m.type === 'image') && m.width > 0 && m.height > 0);
                  if (firstVis) {
                    TimelineEngine.applyAutoRatioFromMedia(this.project, firstVis.width, firstVis.height);
                    matchedRatioLabel = this.project.settings?.autoMatchedRatioLabel || `${this.project.width}x${this.project.height}`;
                  }
                }
                for (const item of imported) {
                  if (intent === 'main_append' && item.type !== 'audio') {
                    const layer = TimelineEngine.createMediaLayer(this.project, item, cursor, {
                      trackRole: 'main',
                      fillCanvas: true
                    });
                    TimelineEngine.addToMainTrack(this.project, layer);
                    createdLayers.push(layer);
                    if (!firstCreated) firstCreated = layer;
                    lastCreated = layer;
                    cursor = layer.endFrame;
                  } else {
                    const role = (intent === 'overlay_at_playhead' && item.type !== 'audio') ? 'overlay' : null;
                    const layer = TimelineEngine.createMediaLayer(this.project, item, cursor, {
                      trackRole: role,
                      fillCanvas: Boolean(shouldAutoMatchRatio && item === imported.find((m) => m.type === 'video' || m.type === 'image'))
                    });
                    TimelineEngine.addLayer(this.project, layer);
                    TimelineEngine.normalizeTrackZOrder(this.project);
                    createdLayers.push(layer);
                    if (!firstCreated) firstCreated = layer;
                    lastCreated = layer;
                    cursor = layer.endFrame;
                  }
                }
                if (lastCreated) this.selectedLayerId = lastCreated.id;
              });
              if (matchedRatioLabel) {
                this.renderer?.markPreviewLayoutDirty?.();
                this._lastNativeViewportSig = '';
                this.syncNativePreviewViewport(true);
              }
              if (matchedFpsLabel) {
                this.renderer?.invalidateNativeStaticScene?.();
                this.renderer?.invalidateNativeBakedChunk?.();
                this.updateExportSpecPill();
              }
              this.hideOpenSheets();
              if (firstCreated) {
                report(78, 'Menyiapkan pratinjau...');
                await this._yieldUiFrame();
                await Promise.race([
                  this.seekToFrame(firstCreated.startFrame),
                  new Promise((res) => setTimeout(res, 2000))
                ]);
              }

              const pool = [...existingBeforeImport];
              let matchedAny = false;
              for (let i = 0; i < createdLayers.length; i++) {
                const created = createdLayers[i];
                if ((created.type === 'video' || created.type === 'image') && pool.length > 0) {
                  report(80 + Math.round(((i + 1) / Math.max(1, createdLayers.length)) * 18), `Color match ${created.name}...`);
                  await this._yieldUiFrame();
                  try {
                    const matched = await Promise.race([
                      this.autoMatchLayerColor(created, pool, { silent: true }),
                      new Promise((res) => setTimeout(() => res(false), 1600))
                    ]);
                    if (matched) matchedAny = true;
                  } catch {}
                }
                if (created.type === 'video' || created.type === 'image') {
                  pool.push(created);
                }
              }
              report(100, 'Impor selesai');
              const ratioNote = matchedRatioLabel ? ` · Rasio ${matchedRatioLabel}` : '';
              const fpsNote = matchedFpsLabel ? ` · ${matchedFpsLabel}` : '';
              this.showToast(
                matchedAny
                  ? `Added ${imported.length} clip(s)${ratioNote}${fpsNote} · Auto color matched`
                  : `Added ${imported.length} clip(s) to timeline${ratioNote}${fpsNote}`
              );
            } else {
              this.panels.renderMediaLibrary(this.mediaItems, { force: true });
              this.openSheet('sheetMedia');
              report(100, 'Impor selesai');
              this.showToast(`Imported ${imported.length} media ke Library — ketuk untuk preview atau + untuk timeline`);
            }

            // Hydrate audio playback buffers after import settles without blocking timeline render
            setTimeout(() => {
              for (const it of imported) {
                if (it && (it.type === 'audio' || it.type === 'video')) {
                  Promise.resolve(this.audioEngine.loadBuffer(it)).then((buf) => {
                    if (buf) this.refreshTimelineOnly();
                  }).catch(() => {});
                }
              }
            }, 180);
          }, `${items.length} file...`);
        } catch (err) {
          pushMfRuntimeLog('import', 'error', `Gagal memproses media: ${err?.message || err}`, 'onMediaImported');
          this.showToast(err?.message || 'Gagal memproses media yang diimpor');
        }
      },
      onProjectJsonImported: async (jsonText) => {
        await this.taskQueue.enqueue('Membuka Proyek JSON', async (report) => {
          try {
            report(35, 'Memvalidasi data timeline...');
            const imported = deserializeProject(jsonText);
            this.project = imported;
            await this._hydrateMediaItemsFromProject(this.project);
            await ProjectStorage.saveProject(imported);
            this.pruneAllUnusedCaches();
            this.history.clear();
            this.currentFrame = 0;
            this.selectedLayerId = this.project.layers[0]?.id || null;
            this.hideOpenSheets();
            this.applyThemeMode(this.project?.settings?.themeMode || this._getStoredThemeMode());
            this.applyThemePalette(this._getStoredThemePalette() || this.project?.settings?.themePalette || DEFAULT_THEME_PALETTE, false);
            await this._syncMediaAvailability({ silent: false });
            report(80, 'Memuat layer & font...');
            this.updateAllUI();
            this._preloadProjectAudioBuffers();
            this.preloadUsedProjectFonts();
            this._enqueueProjectVideoProxies();
            report(100, 'Proyek siap');
            this.showToast(`Imported "${imported.name}"`);
          } catch (err) {
            this.showToast('Invalid project JSON file');
          }
        }, 'Membaca file...');
      },
      onProjectJsonExported: () => {
        this.showToast('Project JSON saved');
      },
      onFontImported: async (fontObj) => {
        if (!fontObj || !fontObj.url) return;
        await this.taskQueue.enqueue('Memasang Font Baru', async (report) => {
          report(35, `Menyimpan "${fontObj.name}"...`);
          await ProjectStorage.saveFontItem(fontObj);
          this.customFonts.push(fontObj);
          report(75, 'Mendekode typeface...');
          await this.registerFontFace(fontObj);
          this._loadedFontKeys.add(`${fontObj.name}|400|normal`);
          const layer = this.getSelectedLayer();
          if (layer?.type === 'text' && layer.textProps) {
            this.mutateProject(() => {
              layer.textProps.fontFamily = fontObj.name;
              layer.textProps._rev = (Number(layer.textProps._rev) || 0) + 1;
            });
            this.ensureCanvasFontLoaded?.(fontObj.name, layer.textProps.fontWeight, layer.textProps.italic, false);
            this._invalidateAfterFontReady(true);
          } else {
            this.panels.renderTextKeyframePanel({ force: true });
          }
          report(100, 'Font terpasang');
          this.showToast(`Loaded font "${fontObj.name}"`);
        }, fontObj.name || 'Custom Font');
      },
      onExportLocationPicked: (info) => {
        if (info?.uri) {
          this.exportLocation = {
            uri: info.uri,
            displayName: info.displayName || 'Custom Location.mp4',
            webHandle: null
          };
          this.updateExportLocationUI();
          this.showToast(`Lokasi export dipilih: ${this.exportLocation.displayName}`);
        }
      },
      onExportSavedToLocation: (res) => {
        if (res?.ok) {
          const lbl = document.getElementById('lblExportResultInfo');
          if (lbl) lbl.textContent = `${res.displayName || 'Export.mp4'} disimpan ke lokasi pilihan Anda`;
          this.showToast(`Disimpan: ${res.displayName || 'Lokasi Pilihan'}`);
        } else {
          this.showToast(res?.error || 'Gagal menyimpan file ke lokasi pilihan');
        }
      },
      onDiagnosticReportExported: (ok) => {
        this.showToast(ok ? 'Diagnostic Report berhasil disimpan' : 'Export Diagnostic Report dibatalkan');
      },
      onRelocateMediaProbed: (probeResult) => {
        this.handleRelocateProbeResult(probeResult);
      },
      onRelocateMediaCancelled: () => {
        this.showToast('Pencarian file dibatalkan');
      },
      onAppResumed: () => {
        this._lastNativeSceneJsonSent = '';
        this._nativeBakedChunkMeta = null;
        if (this.renderer) {
          this.renderer._nativeStaticScene = null;
        }
        this._syncMediaAvailability({ silent: true });
        if (this.project) {
          this.renderPreview();
        }
      },
      onMemoryTrim: (level) => this.handleMemoryTrim(level, { fromSystem: true })
    };
  }

  handleMemoryTrim(level = 40, opts = {}) {
    this.renderer?.handleMemoryPressure?.(level, this.project, this.currentFrame);
    this.audioEngine?.pruneUnusedCaches?.(this.project);
    if (level >= 40) GsapMotionEngine.clearCaches();
    if (level >= 60) {
      try { SharedThreeWorld?.dispose?.(); } catch {}
    }
    if (opts?.fromSystem) {
      this._lastMemoryTrimAtMs = Date.now();
      this._lastMemoryTrimLevel = Number(level || 40);
      this.scheduleHealthIndicatorRefresh();
    }
    this._telemetryLogStore?.record(
      'ram',
      `Pemangkasan memori otomatis oleh sistem Android (level ${level})`,
      level >= 60 ? 'warn' : 'info',
      `mem_trim_${level}`
    );
  }

  startSettingsTelemetryMonitor() {
    this.stopSettingsTelemetryMonitor();
    this.sampleAndRenderTelemetry();
    this._settingsMonitorTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      this.sampleAndRenderTelemetry();
    }, 1500);
  }

  stopSettingsTelemetryMonitor() {
    if (this._settingsMonitorTimer) {
      clearInterval(this._settingsMonitorTimer);
      this._settingsMonitorTimer = null;
    }
  }

  collectRealtimeSystemTelemetry() {
    let nativeData = null;
    try {
      if (window.AndroidBridge?.getSystemTelemetryJson) {
        nativeData = JSON.parse(window.AndroidBridge.getSystemTelemetryJson() || 'null');
      }
    } catch {}

    const jsSnap = this.renderer?.getDiagnosticsSnapshot
      ? this.renderer.getDiagnosticsSnapshot(this.project, this.currentFrame, this.mediaMap)
      : {
          processMs: 0,
          renderMs: 0,
          totalMs: Number(this.renderer?.lastRenderDurationMs || 0),
          fps: Number(this.renderer?.measuredFps || 0),
          droppedFrames: 0,
          activeDecoders: 0,
          activeProxyStreams: 0,
          proxyActive: false,
          sourceRes: null,
          proxyRes: null,
          sourceFps: null,
          sourceCodec: null,
          textureCount: 0,
          textureCacheMb: 0
        };

    const targetFps = Math.max(24, Number(this.project?.fps || 30));
    const budgetMs = 1000 / targetFps;

    let webglRenderer = '';
    try {
      const gl = this.renderer?.glPreview?.gl;
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        webglRenderer = dbg
          ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
          : (gl.getParameter(gl.RENDERER) || '');
      }
    } catch {}

    const nativeGpu = nativeData?.gpu || {};
    const usingNativeGpu = Boolean(nativeGpu.engineEnabled && nativeGpu.surfaceReady);
    const gpuIsIdle = usingNativeGpu ? Boolean(nativeGpu.isIdle) : !this.isPlaying;
    const gpuLastActiveMs = usingNativeGpu
      ? Math.max(0, Number(nativeGpu.lastActiveFrameMs || nativeGpu.lastFrameMs || 0))
      : Math.max(0, Number(jsSnap.totalMs || 0));
    const gpuFrameMs = usingNativeGpu
      ? (gpuIsIdle ? 0 : Math.max(0, Number(nativeGpu.lastFrameMs || 0)))
      : (this.isPlaying ? Math.max(0, Number(jsSnap.totalMs || 0)) : 0);
    const processMs = usingNativeGpu
      ? (gpuIsIdle ? 0 : Math.max(0, Number(nativeGpu.processMs || 0)))
      : (this.isPlaying ? Math.max(0, Number(jsSnap.processMs || 0)) : 0);
    const renderMs = usingNativeGpu
      ? (gpuIsIdle ? 0 : Math.max(0, Number(nativeGpu.renderMs || 0)))
      : (this.isPlaying ? Math.max(0, Number(jsSnap.renderMs || 0)) : 0);
    const decodeMs = usingNativeGpu
      ? (nativeGpu.decodeMs !== null && nativeGpu.decodeMs !== undefined && Number.isFinite(Number(nativeGpu.decodeMs))
          ? Number(nativeGpu.decodeMs)
          : null)
      : null; // WebView <video> does not expose MediaCodec decode duration
    const gpuFps = (usingNativeGpu && !gpuIsIdle && Number(nativeGpu.actualFps) > 0)
      ? Number(nativeGpu.actualFps)
      : (this.isPlaying ? Math.max(0, Number(jsSnap.fps || 0)) : 0);
    const frameBudgetPct = Math.max(0, Math.min(100, (gpuFrameMs / Math.max(1, budgetMs)) * 100));
    const droppedFrames = usingNativeGpu
      ? Math.max(0, Number(nativeGpu.droppedFrames ?? 0))
      : Math.max(0, Number(jsSnap.droppedFrames ?? 0));
    const gpuRendererName = String(nativeGpu.glRenderer || webglRenderer || 'N/A');
    const hwDecoders = Number(nativeData?.hwDecoders ?? 0);
    const swDecoders = Number(nativeData?.swDecoders ?? 0);
    const activeDecoders = usingNativeGpu
      ? Number(nativeGpu.activeVideoDecoders ?? 0)
      : Number(jsSnap.activeDecoders ?? 0);
    const hwActiveDecoders = usingNativeGpu ? Number(nativeGpu.hwActiveDecoders ?? 0) : null;
    const swActiveDecoders = usingNativeGpu ? Number(nativeGpu.swActiveDecoders ?? 0) : null;
    const activeCodecNames = usingNativeGpu ? String(nativeGpu.activeCodecNames || '') : '';
    const activeProxyStreams = usingNativeGpu
      ? Number(nativeGpu.activeProxyStreams ?? 0)
      : Number(jsSnap.activeProxyStreams ?? 0);
    const proxyActive = usingNativeGpu ? activeProxyStreams > 0 : Boolean(jsSnap.proxyActive);
    const proxyRes = usingNativeGpu ? (nativeGpu.proxyRes || null) : (jsSnap.proxyRes || null);
    const sourceCodec = usingNativeGpu ? (nativeGpu.sourceCodec || null) : (jsSnap.sourceCodec || null);
    const sourceRes = usingNativeGpu ? (nativeGpu.sourceRes || jsSnap.sourceRes || null) : (jsSnap.sourceRes || null);
    const sourceFps = usingNativeGpu
      ? (nativeGpu.sourceFps !== null && nativeGpu.sourceFps !== undefined ? Number(nativeGpu.sourceFps) : jsSnap.sourceFps)
      : jsSnap.sourceFps;
    const maxDecoders = usingNativeGpu ? Number(nativeGpu.maxVideoDecoders ?? 0) : Number(this.renderer?.maxActiveVideoDecoders ?? 0);
    const proxyReadyCount = Number(nativeData?.proxy?.ready ?? 0);
    const proxyQueuedCount = Number(nativeData?.proxy?.queued ?? 0) + Number(nativeData?.proxy?.processing ?? 0);
    const uploadedTextures = usingNativeGpu
      ? Number(nativeGpu.uploadedTextures ?? 0)
      : Number(jsSnap.textureCount ?? 0);
    const textureCacheMb = usingNativeGpu
      ? (nativeGpu.textureCacheMb !== null && nativeGpu.textureCacheMb !== undefined ? Number(nativeGpu.textureCacheMb) : null)
      : (jsSnap.textureCacheMb !== null && jsSnap.textureCacheMb !== undefined ? Number(jsSnap.textureCacheMb) : null);
    const shadersCompiled = Number(nativeGpu.shadersCompiled ?? 0);

    const cores = Number(nativeData?.cpuCores || navigator.hardwareConcurrency || 0);
    const activeThreads = Number(nativeData?.activeThreads ?? 0);
    const hasSysCpu = nativeData?.cpuSystemPercent !== null &&
      nativeData?.cpuSystemPercent !== undefined &&
      Number.isFinite(Number(nativeData.cpuSystemPercent));
    const hasAppCpu = nativeData?.cpuAppPercent !== null &&
      nativeData?.cpuAppPercent !== undefined &&
      Number.isFinite(Number(nativeData.cpuAppPercent));
    const cpuAppPct = hasAppCpu ? Math.max(0, Math.min(100, Number(nativeData.cpuAppPercent))) : null;
    const cpuSysPct = hasSysCpu ? Math.max(0, Math.min(100, Number(nativeData.cpuSystemPercent))) : null;

    // 100% honest CPU telemetry: NEVER synthesize CPU % from frame render ms
    let cpuPct = null;
    let cpuSource = 'OS CPU: N/A';
    if (cpuAppPct !== null) {
      cpuPct = cpuAppPct;
      cpuSource = cpuSysPct !== null ? `OS CPU: ${cpuSysPct.toFixed(1)}%` : 'OS CPU: N/A (Restricted)';
    } else if (cpuSysPct !== null) {
      cpuPct = cpuSysPct;
      cpuSource = '/proc/stat';
    }

    let ramPct = null;
    let ramDetail = 'N/A';
    let appRamDetail = 'N/A';
    const hasNativeRam = Number(nativeData?.ramTotalMb) > 0;
    const perfMem = typeof performance !== 'undefined' ? performance.memory : null;
    const appPssMb = nativeData?.appPssMb !== null && nativeData?.appPssMb !== undefined && Number.isFinite(Number(nativeData.appPssMb))
      ? Number(nativeData.appPssMb)
      : null;
    const jvmHeapUsedMb = nativeData?.jvmHeapUsedMb !== null && nativeData?.jvmHeapUsedMb !== undefined
      ? Number(nativeData.jvmHeapUsedMb)
      : null;
    const jvmHeapMaxMb = nativeData?.jvmHeapMaxMb !== null && nativeData?.jvmHeapMaxMb !== undefined
      ? Number(nativeData.jvmHeapMaxMb)
      : null;
    const nativeHeapAllocMb = nativeData?.nativeHeapAllocatedMb !== null && nativeData?.nativeHeapAllocatedMb !== undefined && Number.isFinite(Number(nativeData.nativeHeapAllocatedMb))
      ? Number(nativeData.nativeHeapAllocatedMb)
      : null;
    const nativeHeapSizeMb = nativeData?.nativeHeapSizeMb !== null && nativeData?.nativeHeapSizeMb !== undefined && Number.isFinite(Number(nativeData.nativeHeapSizeMb))
      ? Number(nativeData.nativeHeapSizeMb)
      : null;
    const nativePssMb = nativeData?.nativePssMb !== null && nativeData?.nativePssMb !== undefined && Number.isFinite(Number(nativeData.nativePssMb))
      ? Number(nativeData.nativePssMb)
      : null;
    const memoryPressure = nativeData?.memoryPressure ? String(nativeData.memoryPressure) : 'N/A';
    const lastTrimLevel = nativeData?.lastTrimLevel !== undefined ? Number(nativeData.lastTrimLevel) : null;

    if (hasNativeRam) {
      ramPct = Math.max(0, Math.min(100, Number(nativeData.ramPercent || 0)));
      ramDetail = `${nativeData.ramUsedMb}/${nativeData.ramTotalMb} MB (Free ${nativeData.ramAvailMb} MB)`;
      appRamDetail = `${appPssMb !== null ? appPssMb.toFixed(1) : 'N/A'} MB · ${jvmHeapUsedMb !== null ? jvmHeapUsedMb.toFixed(1) : 'N/A'}/${jvmHeapMaxMb ?? 'N/A'} MB`;
    } else if (perfMem && perfMem.jsHeapSizeLimit > 0) {
      const usedMb = Math.round(perfMem.usedJSHeapSize / (1024 * 1024));
      const limitMb = Math.round(perfMem.jsHeapSizeLimit / (1024 * 1024));
      ramPct = Math.max(0, Math.min(100, (perfMem.usedJSHeapSize / perfMem.jsHeapSizeLimit) * 100));
      ramDetail = `JS Heap: ${usedMb}/${limitMb} MB`;
      const devMem = Number(navigator.deviceMemory || 0);
      appRamDetail = devMem > 0 ? `Device ~${devMem} GB · PSS N/A` : 'PSS N/A (Browser)';
    } else {
      ramDetail = Number(navigator.deviceMemory || 0) > 0 ? `Device ~${navigator.deviceMemory} GB (Used N/A)` : 'N/A';
      appRamDetail = 'N/A';
    }

    const thermalSupported = Boolean(nativeData?.thermalSupported);
    const headroomSupported = Boolean(nativeData?.headroomSupported);
    const thermalCode = nativeData?.thermalCode !== undefined ? Number(nativeData.thermalCode) : -1;
    const thermalLabel = String(nativeData?.thermalLabel || 'Unsupported');
    const thermalHeadroom = nativeData?.thermalHeadroom !== null &&
      nativeData?.thermalHeadroom !== undefined &&
      Number.isFinite(Number(nativeData.thermalHeadroom))
      ? Number(nativeData.thermalHeadroom)
      : null;
    const isThrottling = typeof nativeData?.isThrottling === 'boolean' ? nativeData.isThrottling : null;
    const throttlingReason = String(nativeData?.throttlingReason || (thermalSupported ? 'None' : 'Unsupported'));
    const batteryTempC = nativeData?.batteryTempC !== null &&
      nativeData?.batteryTempC !== undefined &&
      Number.isFinite(Number(nativeData.batteryTempC))
      ? Number(nativeData.batteryTempC)
      : null;
    const cpuTempC = nativeData?.cpuTempC !== null &&
      nativeData?.cpuTempC !== undefined &&
      Number.isFinite(Number(nativeData.cpuTempC))
      ? Number(nativeData.cpuTempC)
      : null;
    const gpuTempC = nativeData?.gpuTempC !== null &&
      nativeData?.gpuTempC !== undefined &&
      Number.isFinite(Number(nativeData.gpuTempC))
      ? Number(nativeData.gpuTempC)
      : null;
    const maxSensorTempC = nativeData?.maxSensorTempC !== null &&
      nativeData?.maxSensorTempC !== undefined &&
      Number.isFinite(Number(nativeData.maxSensorTempC))
      ? Number(nativeData.maxSensorTempC)
      : null;
    const temperatures = Array.isArray(nativeData?.temperatures) ? nativeData.temperatures : [];
    const tempAvailable = Boolean(nativeData?.tempAvailable || temperatures.length > 0 || thermalHeadroom !== null);
    const deviceModel = nativeData?.deviceModel
      ? `${nativeData.deviceModel} (API ${nativeData.sdkInt || '?'})`
      : `${navigator.platform || 'Web Browser'}`;
    const proxyBadge = proxyActive ? ' · PROXY' : '';
    const engineSummary = usingNativeGpu
      ? `Native GPU ${gpuIsIdle ? 'Idle' : 'Active'}${proxyBadge} · ${uploadedTextures} tex · Shader ${shadersCompiled}/2`
      : `Native GPU GLES${proxyBadge} · Menunggu Surface · Master ${targetFps} FPS`;

    const audio = this.audioEngine?.getDiagnostics
      ? this.audioEngine.getDiagnostics(Boolean(this.isPlaying))
      : { playbackStatus: 'N/A', ctxState: 'N/A', activeTracks: 0, pcmTracks: 0, streamTracks: 0, bufferState: 'N/A', driftMs: null, dropoutCount: 0, sampleRate: null, outputLatencyMs: null, lastError: '' };

    return {
      deviceModel,
      engineSummary,
      targetFps,
      thermalSupported,
      headroomSupported,
      thermalCode,
      thermalLabel,
      thermalHeadroom,
      isThrottling,
      throttlingReason,
      batteryTempC,
      cpuTempC,
      gpuTempC,
      maxSensorTempC,
      temperatures,
      tempAvailable,
      gpuUtilPct: null,
      frameBudgetPct,
      gpuLoadPct: frameBudgetPct,
      gpuFrameMs,
      processMs,
      renderMs,
      decodeMs,
      gpuLastActiveMs,
      gpuFps,
      droppedFrames,
      gpuIsIdle,
      gpuRendererName,
      hwDecoders,
      swDecoders,
      activeDecoders,
      hwActiveDecoders,
      swActiveDecoders,
      activeCodecNames,
      sourceCodec,
      sourceRes,
      sourceFps,
      activeProxyStreams,
      proxyActive,
      proxyRes,
      maxDecoders,
      proxyReadyCount,
      proxyQueuedCount,
      uploadedTextures,
      textureCacheMb,
      shadersCompiled,
      usingNativeGpu,
      videoSlotsInfo: Array.isArray(nativeGpu.videoSlotsInfo) ? nativeGpu.videoSlotsInfo : [],
      compositorLastVideoLayerId: nativeGpu.compositorLastVideoLayerId || '',
      compositorLastTexId: Number(nativeGpu.compositorLastTexId ?? 0),
      compositorLastTexTarget: nativeGpu.compositorLastTexTarget || '',
      compositorLastShaderMode: nativeGpu.compositorLastShaderMode || '',
      compositorVideoLayerVisible: Boolean(nativeGpu.compositorVideoLayerVisible),
      videoDrawCallCount: Number(nativeGpu.videoDrawCallCount ?? 0),
      lastRenderPassOk: nativeGpu.lastRenderPassOk !== false,
      lastGlError: nativeGpu.lastGlError || '',
      glDrawErrorCount: Number(nativeGpu.glDrawErrorCount ?? 0),
      cpuPct,
      cpuAppPct,
      cpuSysPct,
      cores,
      activeThreads,
      cpuSource,
      ramPct,
      ramDetail,
      appRamDetail,
      appPssMb,
      jvmHeapUsedMb,
      jvmHeapMaxMb,
      nativeHeapAllocMb,
      nativeHeapSizeMb,
      nativePssMb,
      memoryPressure,
      lastTrimLevel,
      audio
    };
  }

  _getTelemetryAppState() {
    const activeTasks = [];
    if (this.taskQueue?.active?.title) activeTasks.push(this.taskQueue.active.title);
    const cacheItemsCount = (this.timelineView?.filmstripCache?.size || 0) +
      (this.panels?.filterThumbCache?.size || 0) +
      (this.renderer?.imageCache?.size || 0);
    return {
      projectName: this.project?.name || 'Untitled',
      resolution: `${this.project?.width || 0}×${this.project?.height || 0}`,
      targetFps: this.project?.fps || 30,
      layerCount: this.project?.layers?.length || 0,
      mediaCount: this.mediaItems?.length || 0,
      isPlaying: Boolean(this.isPlaying),
      is3D: Boolean(this.viewport3D?.enabled),
      playerEngineMode: this._loadGlobalPerfSettings().playerEngine,
      activeTaskTitles: activeTasks,
      cacheItemsCount
    };
  }

  selectTelemetryCard(cardName) {
    const valid = ['gpu', 'cpu', 'ram', 'audio', 'thermal'].includes(cardName) ? cardName : null;
    const next = (valid && this._selectedTelemetryCard === valid) ? null : valid;
    this._selectedTelemetryCard = next;

    document.querySelectorAll('[data-telemetry-card]').forEach((el) => {
      const active = Boolean(next && el.dataset.telemetryCard === next);
      el.classList.toggle('is-selected', active);
      el.setAttribute('aria-expanded', active ? 'true' : 'false');
    });

    this.renderTelemetryDetailPanel();
    if (next) {
      const panel = document.getElementById('telemetryDetailPanel');
      panel?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  }

  renderTelemetryDetailPanel() {
    const panel = document.getElementById('telemetryDetailPanel');
    if (!panel) return;
    const cat = this._selectedTelemetryCard;
    if (!cat) {
      panel.classList.add('d-none');
      return;
    }
    panel.classList.remove('d-none');

    const m = this._lastTelemetrySnapshot || this.collectRealtimeSystemTelemetry();
    const appState = this._getTelemetryAppState();
    const diag = buildTelemetryDiagnosis(cat, m, appState);
    const entries = this._telemetryLogStore.getEntries(cat);

    const titleEl = document.getElementById('lblTelemetryDetailTitle');
    const subEl = document.getElementById('lblTelemetryDetailSub');
    const logListEl = document.getElementById('telemetryLogList');
    const tipsListEl = document.getElementById('telemetryTipsList');
    const optBtn = document.getElementById('btnTelemetryQuickOptimize');

    if (titleEl) {
      titleEl.textContent = diag.title;
      const colorCls = cat === 'cpu'
        ? 'text-warning'
        : cat === 'ram'
          ? 'text-success'
          : cat === 'audio'
            ? 'text-primary'
            : cat === 'thermal'
              ? 'text-danger'
              : 'text-info';
      titleEl.className = `small fw-bold ${colorCls}`;
    }
    if (subEl) subEl.textContent = diag.subtitle;
    if (optBtn) {
      optBtn.classList.toggle('d-none', cat !== 'ram');
    }

    if (logListEl) {
      logListEl.textContent = '';
      if (entries.length === 0) {
        const emptyRow = document.createElement('div');
        emptyRow.className = 'text-secondary small';
        emptyRow.textContent = 'Belum ada log berjalan untuk kategori ini.';
        logListEl.appendChild(emptyRow);
      } else {
        for (const item of entries) {
          const row = document.createElement('div');
          row.className = `mf-telemetry-log-row lvl-${item.level || 'info'}`;

          const dot = document.createElement('span');
          dot.className = 'mf-telemetry-log-dot';

          const time = document.createElement('span');
          time.className = 'mf-telemetry-log-time';
          time.textContent = `[${item.time}]`;

          const msg = document.createElement('span');
          msg.textContent = item.text;
          if ((item.count || 1) > 1) {
            const cnt = document.createElement('span');
            cnt.className = 'mf-telemetry-log-count';
            cnt.textContent = `×${item.count}`;
            msg.appendChild(cnt);
          }

          row.appendChild(dot);
          row.appendChild(time);
          row.appendChild(msg);
          logListEl.appendChild(row);
        }
      }
    }

    if (tipsListEl) {
      tipsListEl.textContent = '';
      for (const tip of diag.tips) {
        const li = document.createElement('li');
        li.textContent = tip;
        tipsListEl.appendChild(li);
      }
    }
  }

  sampleAndRenderTelemetry() {
    const pane = document.getElementById('settingsPaneMonitor');
    if (!pane || pane.classList.contains('d-none')) return;

    const m = this.collectRealtimeSystemTelemetry();
    this._lastTelemetrySnapshot = m;
    this._lastHealthTelemetryAtMs = Date.now();
    this.updateHealthIndicator({ probeNative: false });
    buildTelemetrySnapshotLogs(this._telemetryLogStore, m, this._getTelemetryAppState());

    const setTxt = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setTxt('lblMonitorDeviceModel', m.deviceModel);
    setTxt('lblMonitorEngineBadge', m.engineSummary);

    const thermEl = document.getElementById('lblMonitorThermal');
    if (thermEl) {
      const tempVal = m.batteryTempC !== null ? m.batteryTempC : m.maxSensorTempC;
      const tempTxt = tempVal !== null ? ` · ${tempVal.toFixed(1)}°C` : '';
      const thrTag = m.isThrottling === true ? ' · THROTTLE' : '';
      thermEl.textContent = `Thermal: ${m.thermalLabel}${tempTxt}${thrTag}`;
      const cls = m.isThrottling === true || m.thermalCode >= 4
        ? 'text-bg-danger'
        : m.thermalCode >= 2
          ? 'text-bg-warning'
          : 'text-bg-secondary';
      thermEl.className = `badge rounded-pill ${cls}`;
    }

    // 1. Video & GPU card (strictly honest: no fake GPU %)
    setTxt(
      'lblMonitorGpuStat',
      m.gpuIsIdle ? `Idle · 0.0 FPS · ${m.droppedFrames} Drop` : `${m.gpuFps.toFixed(1)} FPS · ${m.droppedFrames} Drop`
    );
    setTxt('lblMonitorGpuRenderer', `Renderer: ${m.gpuRendererName} · GPU Util: N/A`);
    const barGpu = document.getElementById('barMonitorGpu');
    if (barGpu) barGpu.style.width = `${Math.round(m.frameBudgetPct)}%`;
    setTxt(
      'lblMonitorVidProcRender',
      m.gpuIsIdle ? '0.00 / 0.00 ms' : `${m.processMs.toFixed(2)} / ${m.renderMs.toFixed(2)} ms`
    );
    setTxt(
      'lblMonitorVidDecodeMs',
      m.decodeMs !== null ? `${m.decodeMs.toFixed(2)} ms` : 'N/A'
    );
    const srcParts = [
      m.sourceCodec || null,
      m.sourceRes || null,
      m.sourceFps !== null && m.sourceFps !== undefined ? `${m.sourceFps}fps` : null
    ].filter(Boolean);
    setTxt('lblMonitorVidSource', srcParts.length > 0 ? srcParts.join(' · ') : 'N/A');
    setTxt(
      'lblMonitorHwDecoders',
      m.usingNativeGpu
        ? `${m.activeDecoders}/${m.maxDecoders} (HW ${m.hwActiveDecoders ?? 0} · SW ${m.swActiveDecoders ?? 0})${m.activeCodecNames ? ` · ${m.activeCodecNames}` : ''}`
        : `${m.activeDecoders} WebView (HW/SW N/A)`
    );
    setTxt(
      'lblMonitorVidProxy',
      m.proxyActive
        ? `Aktif (${m.proxyRes || 'Scaled'})`
        : `Off (Original · Siap ${m.proxyReadyCount})`
    );
    setTxt(
      'lblMonitorGpuFrameDetail',
      m.gpuIsIdle
        ? `Idle (0 ms${m.gpuLastActiveMs > 0 ? ` · last ${m.gpuLastActiveMs.toFixed(1)} ms` : ''})`
        : `${m.gpuFrameMs.toFixed(2)} ms (${Math.round(m.frameBudgetPct)}%)`
    );

    // 2. CPU card (no fake fallback)
    const cpuBadge = document.getElementById('lblMonitorCpuPct');
    if (cpuBadge) {
      cpuBadge.textContent = m.cpuPct !== null ? `${m.cpuPct.toFixed(1)}%` : 'N/A';
    }
    const barCpu = document.getElementById('barMonitorCpu');
    if (barCpu) barCpu.style.width = `${m.cpuPct !== null ? Math.round(m.cpuPct) : 0}%`;
    setTxt(
      'lblMonitorCpuCores',
      `Cores: ${m.cores > 0 ? m.cores : 'N/A'}${m.activeThreads > 0 ? ` · Thread: ${m.activeThreads}` : ''}`
    );
    setTxt('lblMonitorCpuSource', m.cpuSource);

    // 3. RAM & Memory Pressure card
    setTxt('lblMonitorRamPct', m.ramPct !== null ? `${m.ramPct.toFixed(1)}%` : 'N/A');
    const barRam = document.getElementById('barMonitorRam');
    if (barRam) barRam.style.width = `${m.ramPct !== null ? Math.round(m.ramPct) : 0}%`;
    const pressureBadge = document.getElementById('lblMonitorMemPressure');
    if (pressureBadge) {
      pressureBadge.textContent = `Pressure: ${m.memoryPressure}`;
      pressureBadge.className = `badge font-monospace ${
        m.memoryPressure === 'Critical' ? 'bg-danger-subtle text-danger'
          : m.memoryPressure === 'High' ? 'bg-warning-subtle text-warning'
          : m.memoryPressure === 'Moderate' ? 'bg-info-subtle text-info'
          : m.memoryPressure === 'Normal' ? 'bg-success-subtle text-success'
          : 'bg-secondary-subtle text-secondary'
      }`;
    }
    setTxt('lblMonitorRamDetail', m.ramDetail);
    setTxt('lblMonitorAppRam', m.appRamDetail);
    setTxt(
      'lblMonitorNativeHeap',
      m.nativeHeapAllocMb !== null
        ? `${m.nativeHeapAllocMb.toFixed(1)}/${m.nativeHeapSizeMb ?? 'N/A'} MB`
        : 'N/A'
    );
    setTxt(
      'lblMonitorTexCache',
      m.textureCacheMb !== null
        ? `${m.textureCacheMb.toFixed(2)} MB (${m.uploadedTextures} tex)`
        : 'N/A'
    );

    // 4. Audio Diagnostics card
    const a = m.audio || {};
    const audioStatusEl = document.getElementById('lblMonitorAudioStatus');
    if (audioStatusEl) {
      audioStatusEl.textContent = a.playbackStatus || 'Idle';
      audioStatusEl.className = `badge font-monospace ${
        a.playbackStatus === 'Playing' ? 'bg-success-subtle text-success'
          : a.playbackStatus === 'Buffering' || a.playbackStatus === 'Suspended' ? 'bg-warning-subtle text-warning'
          : 'bg-secondary-subtle text-secondary'
      }`;
    }
    setTxt('lblMonitorAudioBuffer', a.bufferState || 'Idle');
    setTxt(
      'lblMonitorAudioDrift',
      `${a.driftMs !== null && a.driftMs !== undefined ? `${a.driftMs} ms` : 'N/A'} · ${a.dropoutCount ?? 0} drop`
    );
    setTxt(
      'lblMonitorAudioTracks',
      `${a.activeTracks ?? 0} (${a.nativeTracks ?? 0} Native / ${a.pcmTracks ?? 0} PCM / ${a.streamTracks ?? 0} Stream)`
    );
    setTxt(
      'lblMonitorAudioHw',
      a.sampleRate ? `${a.sampleRate} Hz · ${a.outputLatencyMs !== null ? `${a.outputLatencyMs} ms` : 'Latency N/A'}` : 'N/A'
    );

    // 5. Thermal card
    const tempSummaryEl = document.getElementById('lblMonitorTempSummary');
    const throttleBadgeEl = document.getElementById('lblMonitorThrottleBadge');
    const tempContainer = document.getElementById('monitorTempContainer');
    const displayTemp = m.batteryTempC !== null ? m.batteryTempC : m.maxSensorTempC;
    if (tempSummaryEl) {
      if (displayTemp !== null) {
        tempSummaryEl.textContent = `${displayTemp.toFixed(1)}°C`;
        tempSummaryEl.className = `badge font-monospace ${displayTemp >= 45 ? 'bg-danger-subtle text-danger' : displayTemp >= 39 ? 'bg-warning-subtle text-warning' : 'bg-info-subtle text-info'}`;
      } else {
        tempSummaryEl.textContent = 'N/A';
        tempSummaryEl.className = 'badge bg-secondary-subtle text-secondary font-monospace';
      }
    }
    if (throttleBadgeEl) {
      throttleBadgeEl.textContent = m.isThrottling === true ? 'THROTTLE' : m.isThrottling === false ? 'No Throttle' : 'Unsupported';
      throttleBadgeEl.className = `badge font-monospace ${
        m.isThrottling === true ? 'bg-danger-subtle text-danger'
          : m.isThrottling === false ? 'bg-success-subtle text-success'
          : 'bg-secondary-subtle text-secondary'
      }`;
    }
    setTxt('lblMonitorBatteryTemp', m.batteryTempC !== null ? `${m.batteryTempC.toFixed(1)}°C` : 'N/A');
    setTxt('lblMonitorThermalOs', m.thermalLabel || 'Unsupported');
    setTxt('lblMonitorThermalHeadroom', m.thermalHeadroom !== null ? `${Math.round(m.thermalHeadroom * 100)}%` : 'N/A');
    setTxt('lblMonitorThrottleReason', m.throttlingReason || 'Unsupported');

    if (tempContainer) {
      tempContainer.textContent = '';
      if (m.temperatures && m.temperatures.length > 0) {
        for (const sensor of m.temperatures) {
          const pill = document.createElement('div');
          pill.className = 'mf-temp-sensor-pill';
          const left = document.createElement('div');
          left.className = 'min-w-0';
          const lbl = document.createElement('div');
          lbl.className = 'mf-temp-sensor-label text-truncate';
          lbl.textContent = String(sensor.label || sensor.zone || 'Sensor');
          const src = document.createElement('div');
          src.className = 'mf-temp-sensor-src text-truncate';
          src.textContent = String(sensor.source || 'HW');
          left.appendChild(lbl);
          left.appendChild(src);

          const val = document.createElement('span');
          const tC = Number(sensor.tempC || 0);
          val.className = `mf-temp-sensor-val font-monospace ${tC >= 46 ? 'text-danger' : tC >= 39 ? 'text-warning' : 'text-info'}`;
          val.textContent = `${tC.toFixed(1)}°C`;

          pill.appendChild(left);
          pill.appendChild(val);
          tempContainer.appendChild(pill);
        }
      } else {
        const note = document.createElement('div');
        note.className = 'text-secondary';
        note.style.fontSize = '0.7rem';
        note.textContent = m.thermalHeadroom !== null
          ? `Sensor suhu langsung tidak terekspos · Thermal Headroom: ${Math.round(m.thermalHeadroom * 100)}%`
          : 'Sensor suhu perangkat keras tambahan N/A / dibatasi sistem.';
        tempContainer.appendChild(note);
      }
    }

    // 6. Realtime multi-series chart history (FPS, Frame Budget, CPU, RAM, Temp)
    const fpsNorm = Math.max(0, Math.min(100, (m.gpuFps / Math.max(1, m.targetFps || 30)) * 100));
    const tempForChart = m.batteryTempC !== null ? m.batteryTempC : m.maxSensorTempC;
    const tempNorm = tempForChart !== null ? Math.max(0, Math.min(100, ((tempForChart - 20) / 50) * 100)) : null;
    this._settingsMonitorHistory.push({
      fpsNorm: Math.round(fpsNorm),
      fps: Number((m.gpuFps || 0).toFixed(1)),
      budget: Math.round(m.frameBudgetPct),
      cpu: m.cpuPct !== null ? Math.round(m.cpuPct) : null,
      ram: m.ramPct !== null ? Math.round(m.ramPct) : null,
      tempNorm: tempNorm !== null ? Math.round(tempNorm) : null,
      temp: tempForChart !== null ? Number(tempForChart.toFixed(1)) : null
    });
    if (this._settingsMonitorHistory.length > 48) {
      this._settingsMonitorHistory.shift();
    }
    this.drawMonitorSparkline();

    // 7. Error & Warning History inline panel
    const errListEl = document.getElementById('monitorErrorHistoryList');
    const errCountEl = document.getElementById('lblMonitorErrorCount');
    const errRows = this.collectMergedRuntimeLogs('error');
    if (errCountEl) {
      errCountEl.textContent = String(errRows.length);
      errCountEl.className = `badge font-monospace ${errRows.length > 0 ? 'bg-danger-subtle text-danger' : 'bg-secondary-subtle text-secondary'}`;
    }
    if (errListEl) {
      errListEl.textContent = '';
      if (errRows.length === 0) {
        const emptyErr = document.createElement('div');
        emptyErr.className = 'text-secondary small';
        emptyErr.textContent = 'Belum ada error atau warning pada sesi ini.';
        errListEl.appendChild(emptyErr);
      } else {
        for (const item of errRows.slice(0, 12)) {
          const row = document.createElement('div');
          row.className = `mf-telemetry-log-row lvl-${item.level === 'error' ? 'danger' : 'warn'}`;
          const dot = document.createElement('span');
          dot.className = 'mf-telemetry-log-dot';
          const time = document.createElement('span');
          time.className = 'mf-telemetry-log-time';
          time.textContent = `[${item.time || '--:--:--'}]`;
          const msg = document.createElement('span');
          msg.textContent = `[${String(item.category || 'SYS').toUpperCase()}] ${item.message}`;
          row.appendChild(dot);
          row.appendChild(time);
          row.appendChild(msg);
          errListEl.appendChild(row);
        }
      }
    }

    if (this._selectedTelemetryCard) {
      this.renderTelemetryDetailPanel();
    }
  }

  async copyDebugLogsReport() {
    const snap = this._lastTelemetrySnapshot || this.collectRealtimeSystemTelemetry();
    const report = buildDiagnosticReportText(
      snap,
      this._getTelemetryAppState(),
      this._settingsMonitorHistory,
      this.collectMergedRuntimeLogs('all')
    );
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(report);
        copied = true;
      }
    } catch {}
    if (!copied) {
      try {
        copied = Boolean(window.AndroidBridge?.copyTextToClipboard?.(report));
      } catch {}
    }
    this.showToast(copied ? 'Debug logs & snapshot disalin ke clipboard' : 'Gagal menyalin debug logs');
  }

  exportDiagnosticReport() {
    const snap = this._lastTelemetrySnapshot || this.collectRealtimeSystemTelemetry();
    const report = buildDiagnosticReportText(
      snap,
      this._getTelemetryAppState(),
      this._settingsMonitorHistory,
      this.collectMergedRuntimeLogs('all')
    );
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `lukris_diagnostic_${stamp}.txt`;
    if (window.AndroidBridge?.exportDiagnosticReportFile) {
      window.AndroidBridge.exportDiagnosticReportFile(fileName, report);
      return;
    }
    try {
      const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.showToast(`Diagnostic report diunduh: ${fileName}`);
    } catch {
      this.showToast('Gagal mengekspor diagnostic report');
    }
  }

  collectMergedRuntimeLogs(catFilter = 'all') {
    let nativeLogs = [];
    try {
      if (window.AndroidBridge?.getRuntimeLogsJson) {
        const parsed = JSON.parse(window.AndroidBridge.getRuntimeLogsJson() || '[]');
        if (Array.isArray(parsed)) nativeLogs = parsed;
      }
    } catch {}
    let sharedLogs = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(MF_SHARED_ACTIVITY_LOG_KEY) || '[]');
      if (Array.isArray(parsed)) sharedLogs = parsed;
    } catch {}
    const merged = [...nativeLogs, ...sharedLogs, ..._mfJsRuntimeLogs]
      .filter((item) => item && item.message)
      .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
    if (!catFilter || catFilter === 'all') return merged;
    if (catFilter === 'error') {
      return merged.filter((l) => l.level === 'error' || l.level === 'warn' || l.category === 'error');
    }
    return merged.filter((l) => String(l.category || '').toLowerCase() === catFilter.toLowerCase());
  }

  renderAllLogsPane() {
    const listEl = document.getElementById('allLogsList');
    const countEl = document.getElementById('lblAllLogsCount');
    const catFilter = document.getElementById('selLogsCatFilter')?.value || 'all';
    const rows = this.collectMergedRuntimeLogs(catFilter);
    if (countEl) countEl.textContent = `${rows.length} log`;
    if (!listEl) return;
    listEl.textContent = '';
    if (rows.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'text-center text-secondary py-4 small';
      empty.textContent = 'Belum ada catatan aktivitas pada filter ini.';
      listEl.appendChild(empty);
      return;
    }
    for (const item of rows) {
      const row = document.createElement('div');
      row.className = `mf-all-log-row lvl-${item.level || 'info'}`;

      const meta = document.createElement('div');
      meta.className = 'mf-all-log-meta';
      const timeSpan = document.createElement('span');
      timeSpan.className = 'font-monospace';
      timeSpan.textContent = item.time || '--:--:--';
      const catBadge = document.createElement('span');
      catBadge.className = 'mf-all-log-cat';
      catBadge.textContent = String(item.category || 'sys').toUpperCase();
      const srcSpan = document.createElement('span');
      srcSpan.className = 'mf-all-log-src text-truncate';
      srcSpan.textContent = String(item.source || '');
      meta.appendChild(timeSpan);
      meta.appendChild(catBadge);
      meta.appendChild(srcSpan);

      const msgEl = document.createElement('div');
      msgEl.className = 'mf-all-log-msg';
      msgEl.textContent = String(item.message || '');

      row.appendChild(meta);
      row.appendChild(msgEl);
      listEl.appendChild(row);
    }
  }

  drawMonitorSparkline() {
    const cnv = document.getElementById('cnvMonitorSparkline');
    if (!cnv) return;
    const ctx = cnv.getContext('2d');
    if (!ctx) return;
    const w = cnv.width || 380;
    const h = cnv.height || 84;
    ctx.clearRect(0, 0, w, h);

    const isLight = document.documentElement.classList.contains('mf-theme-light');
    ctx.fillStyle = isLight ? '#f1f5f9' : '#060911';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.1)' : 'rgba(148,163,184,0.14)';
    ctx.lineWidth = 1;
    [0.25, 0.5, 0.75].forEach((f) => {
      const y = Math.round(h * f) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    });

    const pts = this._settingsMonitorHistory;
    if (!pts || pts.length === 0) return;

    const drawSeries = (key, color, lineW = 1.7) => {
      ctx.beginPath();
      let started = false;
      const count = pts.length;
      for (let i = 0; i < count; i++) {
        const raw = pts[i][key];
        if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) {
          started = false;
          continue;
        }
        const x = count === 1 ? w : (i / Math.max(1, count - 1)) * w;
        const val = Math.max(0, Math.min(100, Number(raw)));
        const y = h - 4 - (val / 100) * (h - 8);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    };

    drawSeries('ram', '#4ade80', 1.6);
    drawSeries('cpu', '#fbbf24', 1.6);
    drawSeries('budget', getActiveDocumentAccentColors().accent, 1.5);
    drawSeries('fpsNorm', '#60a5fa', 1.8);
    drawSeries('tempNorm', '#f87171', 1.5);
  }

  updateExportLocationUI() {
    const lbl = document.getElementById('lblExportLocation');
    const clearBtn = document.getElementById('btnClearExportLocation');
    const hasCustom = Boolean(this.exportLocation?.uri || this.exportLocation?.webHandle);
    if (lbl) {
      lbl.textContent = hasCustom
        ? (this.exportLocation.displayName || 'Lokasi Pilihan')
        : 'Movies/LUKRIS STUDIO (Default)';
      lbl.classList.toggle('text-info', hasCustom);
      lbl.classList.toggle('text-secondary', !hasCustom);
    }
    if (clearBtn) {
      clearBtn.classList.toggle('d-none', !hasCustom);
    }
  }

  _initSliderInfoPopoverHandler() {
    if (typeof document === 'undefined' || this._sliderPopoverBound) return;
    this._sliderPopoverBound = true;
    let activeBtn = null;
    const hidePopover = () => {
      const pop = document.getElementById('mfSliderInfoPopover');
      if (pop) pop.classList.add('d-none');
      activeBtn = null;
    };
    const showPopover = (btn) => {
      const info = String(btn.dataset.sliderInfo || '').trim();
      if (!info) return;
      if (activeBtn === btn) {
        hidePopover();
        return;
      }
      activeBtn = btn;
      let pop = document.getElementById('mfSliderInfoPopover');
      if (!pop) {
        pop = document.createElement('div');
        pop.id = 'mfSliderInfoPopover';
        pop.className = 'mf-slider-tooltip-popover d-none';
        pop.setAttribute('role', 'tooltip');
        document.body.appendChild(pop);
      }
      const title = String(btn.dataset.sliderTitle || 'Info Slider').trim();
      pop.textContent = '';
      const ttlEl = document.createElement('div');
      ttlEl.className = 'mf-slider-tooltip-title';
      ttlEl.textContent = title;
      const bodyEl = document.createElement('div');
      bodyEl.className = 'mf-slider-tooltip-body';
      bodyEl.textContent = info;
      pop.appendChild(ttlEl);
      pop.appendChild(bodyEl);
      pop.classList.remove('d-none');

      const btnRect = btn.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth || 360;
      const vh = window.innerHeight || document.documentElement.clientHeight || 640;
      const popW = Math.min(260, Math.max(190, pop.offsetWidth || 230));
      const popH = pop.offsetHeight || 72;
      let left = btnRect.right - popW;
      if (left < 10) left = 10;
      if (left + popW > vw - 10) left = Math.max(10, vw - popW - 10);
      let top = btnRect.top - popH - 8;
      if (top < 10) top = Math.min(vh - popH - 10, btnRect.bottom + 8);
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    };
    document.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('.mf-slider-info-btn');
      if (btn) {
        e.preventDefault();
        e.stopPropagation();
        showPopover(btn);
      } else if (!e.target?.closest?.('#mfSliderInfoPopover')) {
        hidePopover();
      }
    });
    document.addEventListener('pointerdown', (e) => {
      if (activeBtn && !e.target?.closest?.('.mf-slider-info-btn') && !e.target?.closest?.('#mfSliderInfoPopover')) {
        hidePopover();
      }
    });
    document.addEventListener('scroll', hidePopover, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hidePopover();
    });
  }

  bindUIEvents() {
    this._initSliderInfoPopoverHandler();
    document.addEventListener('hidden.bs.offcanvas', () => {
      this.stopTemplateLivePreview({ settleToRestFrame: true });
      this.openverseAudio?.stopPreview?.(true);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause();
        this.stopTemplateLivePreview({ skipRender: true });
        this.stopSettingsTelemetryMonitor();
        this.stopHealthMonitor();
        try { window.AndroidBridge?.pauseNativePreviewDecoders?.(); } catch {}
        this.handleMemoryTrim(40);
      } else {
        this._syncMediaAvailability({ silent: true });
        this.startHealthMonitor();
      }
    });
    window.addEventListener('pagehide', () => {
      this.pause();
      this.stopTemplateLivePreview({ skipRender: true });
      this.stopSettingsTelemetryMonitor();
      this.stopHealthMonitor();
      try { window.AndroidBridge?.pauseNativePreviewDecoders?.(); } catch {}
      try { window.AndroidBridge?.setNativePreviewConfig?.(false, false, '#0B0E14'); } catch {}
      if (this._mediaRafId) {
        cancelAnimationFrame(this._mediaRafId);
        this._mediaRafId = null;
      }
      clearTimeout(this.autosaveTimer);
      this.handleMemoryTrim(60);
    });

    const btnGroupChecked = document.getElementById('btnGroupChecked');
    if (btnGroupChecked) btnGroupChecked.onclick = () => this.groupSelectedLayersAction();

    // Top Toolbar
    const badgeSaveState = document.getElementById('badgeSaveState');
    if (badgeSaveState) {
      badgeSaveState.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.toggleHealthStatusTooltip();
      });
      badgeSaveState.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          this.toggleHealthStatusTooltip();
        }
      });
      document.addEventListener('pointerdown', (e) => {
        const tooltipEl = document.getElementById('mfHealthStatusTooltip');
        if (!tooltipEl || tooltipEl.classList.contains('d-none')) return;
        if (e.target?.closest?.('#badgeSaveState') || e.target?.closest?.('#mfHealthStatusTooltip')) return;
        this.hideHealthStatusTooltip();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          this.hideHealthStatusTooltip();
        }
      });
      window.addEventListener('resize', () => {
        const tooltipEl = document.getElementById('mfHealthStatusTooltip');
        if (tooltipEl && !tooltipEl.classList.contains('d-none')) {
          this._positionHealthStatusTooltip(tooltipEl, badgeSaveState);
        }
      });
    }
    document.getElementById('btnGoHome')?.addEventListener('click', async () => {
      this.pause();
      try { window.AndroidBridge?.pauseNativePreviewDecoders?.(); } catch {}
      try { window.AndroidBridge?.setNativePreviewConfig?.(false, false, '#0B0E14'); } catch {}
      try { await ProjectStorage.saveProject(this.project); } catch {}
      window.location.href = './index.html';
    });
    const btnProjectsEl = document.getElementById('btnProjects');
    if (btnProjectsEl) {
      btnProjectsEl.onclick = async () => {
        await this.panels.renderProjectsList();
        bootstrap.Offcanvas.getOrCreateInstance(document.getElementById('sheetProjects')).show();
      };
    }
    document.getElementById('btnRenameQuick').onclick = () => {
      const next = prompt('Rename Project:', this.project.name);
      if (next && next.trim()) {
        this.mutateProject(() => { this.project.name = next.trim(); });
      }
    };
    this.undoAction = () => {
      const prev = this.history.undo(this.project);
      if (prev) {
        this.clearPending3DPose(false);
        if (this.panels) this.panels._isScrubbingTextKf = false;
        this.project = prev;
        this.currentFrame = Math.min(this.currentFrame, this.getPlayheadMaxFrame());
        if (this.selectedLayerId && !this.project.layers.some((l) => l.id === this.selectedLayerId)) {
          this.selectedLayerId = this.project.layers[0]?.id || null;
        }
        this.selectedLayerIds = this.selectedLayerId ? new Set([this.selectedLayerId]) : new Set();
        this.scheduleAutosave();
        this.updateAllUI();
      }
    };
    this.redoAction = () => {
      const next = this.history.redo(this.project);
      if (next) {
        this.clearPending3DPose(false);
        if (this.panels) this.panels._isScrubbingTextKf = false;
        this.project = next;
        this.currentFrame = Math.min(this.currentFrame, this.getPlayheadMaxFrame());
        if (this.selectedLayerId && !this.project.layers.some((l) => l.id === this.selectedLayerId)) {
          this.selectedLayerId = this.project.layers[0]?.id || null;
        }
        this.selectedLayerIds = this.selectedLayerId ? new Set([this.selectedLayerId]) : new Set();
        this.scheduleAutosave();
        this.updateAllUI();
      }
    };
    const btnUndo = document.getElementById('btnUndo');
    if (btnUndo) btnUndo.onclick = () => this.undoAction();
    const btnRedo = document.getElementById('btnRedo');
    if (btnRedo) btnRedo.onclick = () => this.redoAction();
    document.querySelectorAll('[data-sheet-undo]').forEach((btn) => {
      btn.onclick = () => this.undoAction();
    });
    document.querySelectorAll('[data-sheet-redo]').forEach((btn) => {
      btn.onclick = () => this.redoAction();
    });

    // Project Settings & Realtime GPU/CPU/RAM Monitor
    let pendingThemeBeforeSettings = null;
    let pendingPaletteBeforeSettings = null;
    const modalSettingsEl = document.getElementById('modalSettings');
    modalSettingsEl?.querySelectorAll('[data-theme-opt]').forEach((btn) => {
      btn.onclick = () => {
        const chosen = btn.dataset.themeOpt === 'light' ? 'light' : 'dark';
        this.applyThemeMode(chosen);
      };
    });
    modalSettingsEl?.querySelectorAll('[data-theme-palette-opt]').forEach((btn) => {
      btn.onclick = () => {
        const chosenPalette = normalizeThemePalette(btn.dataset.themePaletteOpt, DEFAULT_THEME_PALETTE);
        this.applyThemePalette(chosenPalette, false);
      };
    });

    const switchSettingsTab = (tabName) => {
      const targetTab = (tabName === 'monitor' || tabName === 'quality' || tabName === 'logs') ? tabName : 'project';
      this._activeSettingsTab = targetTab;
      const tabStrip = modalSettingsEl?.querySelector('[data-scroll-key="editor_settings_tabs"]');
      const prevTabScroll = tabStrip ? tabStrip.scrollLeft : 0;

      modalSettingsEl?.querySelectorAll('[data-editor-settings-tab]').forEach((b) => {
        const active = b.dataset.editorSettingsTab === targetTab;
        b.className = `mf-settings-tab-btn flex-shrink-0 ${active ? 'is-active' : ''}`;
      });
      document.getElementById('settingsPaneProject')?.classList.toggle('d-none', targetTab !== 'project');
      document.getElementById('settingsPaneQuality')?.classList.toggle('d-none', targetTab !== 'quality');
      document.getElementById('settingsPaneMonitor')?.classList.toggle('d-none', targetTab !== 'monitor');
      document.getElementById('settingsPaneLogs')?.classList.toggle('d-none', targetTab !== 'logs');

      if (tabStrip) tabStrip.scrollLeft = prevTabScroll;
      if (targetTab === 'monitor') {
        this.startSettingsTelemetryMonitor();
      } else {
        this.stopSettingsTelemetryMonitor();
      }
      if (targetTab === 'logs') {
        this.renderAllLogsPane();
      }
    };

    modalSettingsEl?.querySelectorAll('[data-editor-settings-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchSettingsTab(btn.dataset.editorSettingsTab);
      });
    });

    document.getElementById('selLogsCatFilter')?.addEventListener('change', () => this.renderAllLogsPane());
    document.getElementById('btnRefreshAllLogs')?.addEventListener('click', () => this.renderAllLogsPane());
    document.getElementById('btnClearAllLogs')?.addEventListener('click', () => {
      _mfJsRuntimeLogs.length = 0;
      try { localStorage.removeItem(MF_SHARED_ACTIVITY_LOG_KEY); } catch {}
      try { window.AndroidBridge?.clearRuntimeLogsNative?.(); } catch {}
      this.renderAllLogsPane();
    });
    document.getElementById('btnCopyDebugLogs')?.addEventListener('click', () => {
      this.copyDebugLogsReport();
    });
    document.getElementById('btnExportDiagnosticReport')?.addEventListener('click', () => {
      this.exportDiagnosticReport();
    });

    modalSettingsEl?.querySelectorAll('[data-preview-quality-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setPreviewQuality(btn.dataset.previewQualityOpt, true);
      });
    });

    modalSettingsEl?.querySelectorAll('[data-perf-mode-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._syncPerfModeCardsUI(btn.dataset.perfModeOpt);
      });
    });

    document.getElementById('selSettingPlayerEngine')?.addEventListener('change', (e) => {
      this._syncPerfModeCardsUI(e.target.value);
    });

    document.querySelectorAll('[data-preview-quality-pill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setPreviewQuality(btn.dataset.previewQualityPill, true);
      });
    });

    modalSettingsEl?.addEventListener('hidden.bs.modal', () => {
      this.stopSettingsTelemetryMonitor();
      if (pendingThemeBeforeSettings !== null) {
        this.applyThemeMode(pendingThemeBeforeSettings);
        pendingThemeBeforeSettings = null;
      }
      if (pendingPaletteBeforeSettings !== null) {
        this.applyThemePalette(pendingPaletteBeforeSettings, false);
        pendingPaletteBeforeSettings = null;
      }
    });

    document.getElementById('btnProjectSettings').onclick = () => {
      document.getElementById('inpProjectName').value = this.project.name;
      const resVal = `${this.project.width}x${this.project.height}`;
      const sel = document.getElementById('selProjectRes');
      if ([...sel.options].some((o) => o.value === resVal)) {
        sel.value = resVal;
      } else {
        let customOpt = sel.querySelector('option[data-custom-res="1"]');
        if (!customOpt) {
          customOpt = document.createElement('option');
          customOpt.dataset.customRes = '1';
          sel.appendChild(customOpt);
        }
        customOpt.value = resVal;
        customOpt.textContent = `${this.project.width}×${this.project.height} (Auto Media)`;
        sel.value = resVal;
      }
      const fpsSel = document.getElementById('selProjectFps');
      const curFpsStr = String(this.project.fps || 60);
      if ([...fpsSel.options].some((o) => o.value === curFpsStr)) {
        fpsSel.value = curFpsStr;
      } else {
        let customFpsOpt = fpsSel.querySelector('option[data-custom-fps="1"]');
        if (!customFpsOpt) {
          customFpsOpt = document.createElement('option');
          customFpsOpt.dataset.customFps = '1';
          fpsSel.appendChild(customFpsOpt);
        }
        customFpsOpt.value = curFpsStr;
        customFpsOpt.textContent = `${curFpsStr} FPS (Auto Media)`;
        fpsSel.value = curFpsStr;
      }
      document.getElementById('inpProjectBg').value = this.project.backgroundColor || '#05070B';
      const rippleChk = document.getElementById('chkSettingRipple');
      if (rippleChk) rippleChk.checked = this.project.settings?.rippleMode !== false;
      const cmChk = document.getElementById('chkSettingAutoColorMatch');
      if (cmChk) cmChk.checked = this.project.settings?.autoColorMatch !== false;
      const mbChk = document.getElementById('chkSettingMotionBlur');
      if (mbChk) {
        mbChk.checked = this.project.settings?.motionBlur !== undefined
          ? Boolean(this.project.settings.motionBlur)
          : (this.project.camera?.motionBlur !== undefined ? Boolean(this.project.camera.motionBlur) : true);
      }
      const perf = this._loadGlobalPerfSettings();
      const selEngine = document.getElementById('selSettingPlayerEngine');
      if (selEngine) selEngine.value = perf.playerEngine;
      const chkGpu = document.getElementById('chkSettingGpuAccel');
      if (chkGpu) chkGpu.checked = perf.hardwareAccel !== false;
      const selProxy = document.getElementById('selSettingProxyMode');
      if (selProxy) selProxy.value = perf.proxyMode || 'auto';
      this._updateProxySettingsStatusLabel();
      this._syncPreviewQualityUI(perf.previewQuality);
      this._syncPerfModeCardsUI(perf.playerEngine);
      const lblStatus = document.getElementById('lblSettingEngineStatus');
      if (lblStatus) {
        let statusText = 'Native GPU GLES Pipeline Active';
        try {
          if (window.AndroidBridge?.getNativePlayerCapabilities) {
            const cap = JSON.parse(window.AndroidBridge.getNativePlayerCapabilities() || '{}');
            if (cap.hardwareCodecAvailable) {
              const gpuLabel = cap.gpuRenderer ? `${cap.gpuRenderer} · ` : '';
              statusText = `GPU Ready (GLES · ${gpuLabel}${cap.hwVideoDecoders || 1} HW codec)`;
            } else {
              statusText = `Native GLES (SW Fallback · ${cap.swVideoDecoders || 1} codec)`;
            }
          }
        } catch {}
        lblStatus.textContent = statusText;
      }
      const curTheme = this.project.settings?.themeMode || this._getStoredThemeMode();
      pendingThemeBeforeSettings = curTheme;
      this._syncThemeButtonsUI(curTheme);
      const curPalette = this._getStoredThemePalette() || this.project.settings?.themePalette || DEFAULT_THEME_PALETTE;
      pendingPaletteBeforeSettings = curPalette;
      this._syncThemePaletteUI(curPalette);
      this.refreshSettingsCacheStats();
      switchSettingsTab(this._activeSettingsTab || 'project');
      bootstrap.Modal.getOrCreateInstance(modalSettingsEl).show();
    };

    document.getElementById('btnSettingsClearCache')?.addEventListener('click', (e) => {
      this.clearTemporaryCacheSafely(e.currentTarget);
    });

    modalSettingsEl?.querySelectorAll('[data-telemetry-card]').forEach((cardEl) => {
      const activate = () => this.selectTelemetryCard(cardEl.dataset.telemetryCard);
      cardEl.addEventListener('click', activate);
      cardEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      });
    });

    document.getElementById('btnCloseTelemetryDetail')?.addEventListener('click', () => {
      this.selectTelemetryCard(null);
    });

    document.getElementById('btnTelemetryQuickOptimize')?.addEventListener('click', async (e) => {
      await this.clearTemporaryCacheSafely(e.currentTarget);
      this.sampleAndRenderTelemetry();
    });

    document.getElementById('btnApplySettings').onclick = () => {
      const [w, h] = document.getElementById('selProjectRes').value.split('x').map(Number);
      const fps = Number(document.getElementById('selProjectFps').value) || 60;
      const bg = document.getElementById('inpProjectBg').value;
      const name = document.getElementById('inpProjectName').value.trim() || this.project.name;
      const rippleMode = document.getElementById('chkSettingRipple')?.checked !== false;
      const autoColorMatch = document.getElementById('chkSettingAutoColorMatch')?.checked !== false;
      const motionBlurEnabled = document.getElementById('chkSettingMotionBlur')?.checked !== false;
      const themeMode = document.getElementById('selProjectTheme')?.value === 'light' ? 'light' : 'dark';
      const themePalette = normalizeThemePalette(document.getElementById('selProjectThemePalette')?.value, DEFAULT_THEME_PALETTE);
      const prevPerf = this._loadGlobalPerfSettings();
      const nextEngine = 'native_gpu';
      const nextGpu = document.getElementById('chkSettingGpuAccel')?.checked !== false;
      const nextProxyRaw = document.getElementById('selSettingProxyMode')?.value;
      const nextProxyMode = (nextProxyRaw === 'half' || nextProxyRaw === 'full') ? nextProxyRaw : 'auto';
      const nextQuality = normalizePreviewQuality(
        document.getElementById('selSettingPreviewQuality')?.value,
        prevPerf.previewQuality || 'good'
      );
      const engineChanged = prevPerf.playerEngine !== nextEngine ||
        prevPerf.hardwareAccel !== nextGpu ||
        prevPerf.previewQuality !== nextQuality ||
        prevPerf.proxyMode !== nextProxyMode;
      const paletteChanged = pendingPaletteBeforeSettings !== null && pendingPaletteBeforeSettings !== themePalette;
      this._saveGlobalPerfSettings({ playerEngine: nextEngine, hardwareAccel: nextGpu, proxyMode: nextProxyMode, previewQuality: nextQuality });
      pendingThemeBeforeSettings = null;
      pendingPaletteBeforeSettings = null;
      this.applyThemeMode(themeMode);
      this.applyThemePalette(themePalette, true);
      if (engineChanged) {
        this.renderer.seekVideosForFrame(this.project, this.currentFrame, this.mediaMap, false).catch(() => {});
      }
      const ratioManuallyChanged = w !== this.project.width || h !== this.project.height;
      const prevProjectFps = Math.max(1, Number(this.project.fps) || 60);
      const fpsManuallyChanged = fps !== prevProjectFps;
      this.mutateProject(() => {
        this.project.name = name;
        this.project.width = w;
        this.project.height = h;
        if (fpsManuallyChanged) {
          TimelineEngine.rescaleProjectFps(this.project, fps);
          this.currentFrame = Math.max(0, Math.round(this.currentFrame * (fps / prevProjectFps)));
        } else {
          this.project.fps = fps;
        }
        this.project.backgroundColor = bg;
        if (!this.project.settings) this.project.settings = {};
        if (ratioManuallyChanged) this.project.settings.ratioLockedByUser = true;
        if (fpsManuallyChanged) {
          this.project.settings.fpsLockedByUser = true;
          if (this.project.exportPrefs && this.project.settings.exportFpsLockedByUser !== true) {
            this.project.exportPrefs.fps = fps;
          }
        }
        this.project.settings.rippleMode = rippleMode;
        this.project.settings.autoColorMatch = autoColorMatch;
        this.project.settings.motionBlur = motionBlurEnabled;
        if (!this.project.camera) this.project.camera = {};
        this.project.camera.motionBlur = motionBlurEnabled;
        this.project.settings.themeMode = themeMode;
        this.project.settings.themePalette = themePalette;
        if (rippleMode) {
          TimelineEngine.reflowMainTrack(this.project, 0);
        }
        this.currentFrame = Math.min(this.currentFrame, this.getPlayheadMaxFrame());
      });
      if (ratioManuallyChanged) {
        this.renderer?.markPreviewLayoutDirty?.();
        this.syncNativePreviewViewport(true);
      }
      if (fpsManuallyChanged) {
        this.renderer?.invalidateNativeStaticScene?.();
        this.renderer?.invalidateNativeBakedChunk?.();
        this.updateExportSpecPill();
      }
      if (engineChanged) {
        const qLbl = nextQuality === 'original' ? 'Asli' : nextQuality === 'low' ? 'Rendah' : 'Bagus';
        const eLbl = nextGpu ? 'Native GPU GLES' : 'Native GLES CPU Fallback';
        this.showToast(`Preview: ${qLbl} · ${eLbl}`);
      } else if (paletteChanged) {
        this.showToast(`Warna tema: ${getThemePaletteEntry(themePalette).label}`);
      }
      this.stopSettingsTelemetryMonitor();
      bootstrap.Modal.getInstance(modalSettingsEl)?.hide();
    };

    // Toolbar hamburger menu toggles (Track, 2D/3D, Preview Quality, Motion Blur, Settings, Export)
    const setToolbarHamburgerOpen = (open) => {
      const ddBtn = document.getElementById('btnToolbarHamburger');
      const ddMenu = document.getElementById('menuToolbarHamburger')
        || ddBtn?.closest('.dropdown')?.querySelector('.dropdown-menu');
      const next = Boolean(open);
      if (ddMenu) ddMenu.classList.toggle('show', next);
      if (ddBtn) {
        ddBtn.classList.toggle('show', next);
        ddBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
      }
      if (next) {
        this.syncMotionBlurUI();
      }
    };
    const hideToolbarToolsDropdown = () => {
      setToolbarHamburgerOpen(false);
    };
    const hamburgerBtn = document.getElementById('btnToolbarHamburger');
    if (hamburgerBtn) {
      hamburgerBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const ddMenu = document.getElementById('menuToolbarHamburger')
          || hamburgerBtn.closest('.dropdown')?.querySelector('.dropdown-menu');
        const isCurrentlyOpen = Boolean(ddMenu?.classList.contains('show'));
        setToolbarHamburgerOpen(!isCurrentlyOpen);
      });
    }
    if (!this._hamburgerOutsideBound) {
      this._hamburgerOutsideBound = true;
      document.addEventListener('pointerdown', (e) => {
        const ddMenu = document.getElementById('menuToolbarHamburger')
          || document.getElementById('btnToolbarHamburger')?.closest('.dropdown')?.querySelector('.dropdown-menu');
        if (!ddMenu || !ddMenu.classList.contains('show')) return;
        const target = e.target;
        if (target?.closest?.('#btnToolbarHamburger') || target?.closest?.('#menuToolbarHamburger')) return;
        setToolbarHamburgerOpen(false);
      }, true);
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const ddMenu = document.getElementById('menuToolbarHamburger');
        if (ddMenu?.classList.contains('show')) {
          setToolbarHamburgerOpen(false);
        }
      });
    }
    document.getElementById('btnToggleMotionBlur')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setProjectMotionBlur(!this.isProjectMotionBlurEnabled(), true);
    });
    document.getElementById('btnProjectSettings')?.addEventListener('click', () => {
      hideToolbarToolsDropdown();
    });
    document.getElementById('btnOpenTrackerQuick')?.addEventListener('click', () => {
      hideToolbarToolsDropdown();
      this.openTrackerUI(null, { title: 'Track' });
    });
    document.getElementById('btnCancelSceneTrackHud')?.addEventListener('click', () => {
      this.cancelMotionTrack();
    });
    document.getElementById('btnSceneTrackHudAddText')?.addEventListener('click', () => {
      const src = this.ensureTrackerSourceSelected();
      const sel = this.ensureSceneTrackSelected(src, this.currentFrame);
      if (!src || !sel) return this.showToast('Pilih tanda X pada video terlebih dahulu');
      const inpVal = document.getElementById('trkSceneNewTextVal')?.value?.trim() || 'LANDMARK';
      this.pinNewTrackedTextToSceneX(src, sel.id, inpVal, 0, 0, this.trackerState.surfaceMode || 'auto');
    });
    document.getElementById('btnSceneTrackHudSheet')?.addEventListener('click', () => {
      this.openSheet('sheetTracker');
    });
    document.getElementById('btnSceneTrackHudDone')?.addEventListener('click', () => {
      this.trackerState.active = false;
      this.syncTrackerOverlay();
    });
    document.getElementById('btnChromaPickerDone')?.addEventListener('click', () => {
      this.stopChromaColorPicker(true);
    });
    document.getElementById('btnPreviewMode2D')?.addEventListener('click', () => {
      hideToolbarToolsDropdown();
      this.setViewport3DEnabled(false);
    });
    document.getElementById('btnResetCameraQuick')?.addEventListener('click', () => {
      hideToolbarToolsDropdown();
      this.setViewport3DEnabled(true);
    });
    document.getElementById('btn3DToolMove').onclick = () => this.setViewport3DTool('move');
    document.getElementById('btn3DToolRotate').onclick = () => this.setViewport3DTool('rotate');
    document.getElementById('btn3DToolScale').onclick = () => this.setViewport3DTool('scale');
    document.getElementById('btn3DToolCam').onclick = () => this.setViewport3DTool('camera');
    document.getElementById('btn3DAxisLock')?.addEventListener('click', () => this.cycleViewport3DAxisLock());
    document.getElementById('btn3DViewToggle')?.addEventListener('click', () => this.toggleViewport3DViewMode());
    document.getElementById('btn3DSnapCam')?.addEventListener('click', () => this.snapActiveCameraToSceneView());
    document.getElementById('btn3DCamAutoRec')?.addEventListener('click', () => this.toggleViewport3DAutoRecord());
    document.getElementById('btn3DCamSmoothPath')?.addEventListener('click', () => this.smoothCameraPath());
    document.getElementById('btn3DCamKf').onclick = () => this.keyframeCameraAtPlayhead();
    document.getElementById('btn3DZoomOut')?.addEventListener('click', () => this.zoomViewport3DSmooth(1 / 1.28));
    document.getElementById('btn3DZoomIn')?.addEventListener('click', () => this.zoomViewport3DSmooth(1.28));
    document.getElementById('btn3DCamReset').onclick = () => this.resetCameraRig();
    document.getElementById('btn3DOpenSheet').onclick = () => {
      this.openSheet('sheetCamera');
    };
    document.getElementById('btn3DAddEnv')?.addEventListener('click', () => {
      const envLayer = this.project.layers.find((l) => l.type === 'environment');
      if (envLayer) {
        this.selectLayer(envLayer.id);
        this.openSheet('sheetEnvironment');
      } else {
        this.addEnvironmentLayerAndOpen('spheres');
      }
    });

    // Transport Controls
    const btnJumpStart = document.getElementById('btnJumpStart');
    if (btnJumpStart) btnJumpStart.onclick = () => this.seekToFrame(0);
    const btnStepBack = document.getElementById('btnStepBack');
    if (btnStepBack) btnStepBack.onclick = () => { this.pause(); this.seekToFrame(this.currentFrame - 1); };
    const btnPlayPause = document.getElementById('btnPlayPause');
    if (btnPlayPause) btnPlayPause.onclick = () => this.togglePlay();

    // Transport-right dropdown: Multi-Select (Pilih Beberapa / Selesai), Copy Style (Text/Gambar/Video/Shape), Duplikat, Hapus
    let lastPlayActionsOpenedAt = 0;
    const getNowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
    const setPlayActionsOpen = (open) => {
      const ddBtn = document.getElementById('btnPlayMoreDropdown');
      const ddMenu = document.getElementById('menuPlayActions');
      const next = Boolean(open);
      if (ddMenu) {
        ddMenu.style.setProperty('--mf-play-menu-shift', '0px');
        ddMenu.classList.toggle('show', next);
      }
      if (ddBtn) {
        ddBtn.classList.toggle('show', next);
        ddBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
      }
      if (next) {
        lastPlayActionsOpenedAt = getNowMs();
        hideToolbarToolsDropdown();
        this.syncPlayMoreActionsUI();
        if (ddMenu && typeof window !== 'undefined' && typeof ddMenu.getBoundingClientRect === 'function') {
          const rect = ddMenu.getBoundingClientRect();
          const vw = window.innerWidth || document.documentElement?.clientWidth || 0;
          if (vw > 0 && rect.width > 0) {
            const pad = 8;
            let shift = 0;
            if (rect.right > vw - pad) shift -= (rect.right - (vw - pad));
            if (rect.left + shift < pad) shift += (pad - (rect.left + shift));
            if (Math.abs(shift) > 0.5) {
              ddMenu.style.setProperty('--mf-play-menu-shift', `${Math.round(shift)}px`);
            }
          }
        }
      }
    };
    const playMoreBtn = document.getElementById('btnPlayMoreDropdown');
    const playActionsMenu = document.getElementById('menuPlayActions');
    if (playMoreBtn && !playMoreBtn.dataset?.mfPlayActionsBound) {
      if (playMoreBtn.dataset) playMoreBtn.dataset.mfPlayActionsBound = '1';
      playMoreBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      playMoreBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const ddMenu = document.getElementById('menuPlayActions');
        const isCurrentlyOpen = Boolean(ddMenu?.classList.contains('show'));
        if (isCurrentlyOpen && (getNowMs() - lastPlayActionsOpenedAt) < 160) {
          return;
        }
        setPlayActionsOpen(!isCurrentlyOpen);
      });
    }
    if (playActionsMenu && !playActionsMenu.dataset?.mfPlayMenuBound) {
      if (playActionsMenu.dataset) playActionsMenu.dataset.mfPlayMenuBound = '1';
      playActionsMenu.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
    }
    if (!this._playActionsOutsideBound) {
      this._playActionsOutsideBound = true;
      document.addEventListener('pointerdown', (e) => {
        const ddMenu = document.getElementById('menuPlayActions');
        if (!ddMenu || !ddMenu.classList.contains('show')) return;
        if ((getNowMs() - lastPlayActionsOpenedAt) < 160) return;
        const ddBtn = document.getElementById('btnPlayMoreDropdown');
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if ((ddBtn && path.includes(ddBtn)) || path.includes(ddMenu)) return;
        const target = e.target;
        if (target?.closest?.('#btnPlayMoreDropdown') || target?.closest?.('#menuPlayActions')) return;
        setPlayActionsOpen(false);
      }, true);
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const ddMenu = document.getElementById('menuPlayActions');
        if (ddMenu?.classList.contains('show')) {
          setPlayActionsOpen(false);
        }
        if (this.copyStylePickSourceId) {
          this.cancelCopyStylePickMode();
        }
      });
    }
    document.getElementById('btnPlayMultiSelect')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.copyStylePickSourceId) this.cancelCopyStylePickMode(true);
      if (!this.multiSelectMode) {
        this.setMultiSelectMode(true);
        setPlayActionsOpen(false);
      } else {
        this.syncPlayMoreActionsUI();
      }
    });
    document.getElementById('btnPlayMultiDone')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setMultiSelectMode(false);
      setPlayActionsOpen(false);
    });
    document.getElementById('btnMultiSelectBarDone')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setMultiSelectMode(false);
    });
    document.getElementById('btnPlayGroupLayers')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.groupSelectedLayersAction();
      setPlayActionsOpen(false);
    });
    document.getElementById('btnMultiSelectBarGroup')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.groupSelectedLayersAction();
    });
    document.getElementById('btnPlayCopyStyle')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setPlayActionsOpen(false);
      this.startCopyStylePickMode();
    });
    document.getElementById('btnCopyStylePickCancel')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cancelCopyStylePickMode();
    });
    document.getElementById('btnApplyCopyStyle')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.applyCopyStyleFromModal();
    });
    document.getElementById('btnPlayDuplicateClip')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.duplicateSelectedLayer();
      setPlayActionsOpen(false);
    });
    document.getElementById('btnPlayDeleteClip')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.deleteSelectedLayer();
      setPlayActionsOpen(false);
    });

    const btnStepForward = document.getElementById('btnStepForward');
    if (btnStepForward) btnStepForward.onclick = () => { this.pause(); this.seekToFrame(this.currentFrame + 1); };
    const btnSplitClip = document.getElementById('btnSplitClip');
    if (btnSplitClip) btnSplitClip.onclick = () => this.splitSelectedAtPlayhead();
    document.getElementById('btnDelLeft')?.addEventListener('click', () => this.deleteSplitSideAtPlayhead('left'));
    document.getElementById('btnDelRight')?.addEventListener('click', () => this.deleteSplitSideAtPlayhead('right'));
    document.getElementById('btnSelectAllLeft')?.addEventListener('click', () => this.selectAllLayersByPlayheadSide('left'));
    document.getElementById('btnSelectAllRight')?.addEventListener('click', () => this.selectAllLayersByPlayheadSide('right'));
    document.getElementById('btnDetachAudioQuick')?.addEventListener('click', () => this.detachAudioFromSelected());
    const btnToggleSnap = document.getElementById('btnToggleSnap');
    if (btnToggleSnap) btnToggleSnap.onclick = () => {
      this.project.settings.snapToTimeline = !this.project.settings.snapToTimeline;
      this.onTimelineMutated();
      this.showToast(this.project.settings.snapToTimeline ? 'Snapping ON' : 'Snapping OFF');
    };
    window.addEventListener('keydown', (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      const key = String(e.key || '').toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (e.altKey) return;
        if (key === 'z' && e.shiftKey) {
          e.preventDefault();
          this.redoAction();
        } else if (key === 'z') {
          e.preventDefault();
          this.undoAction();
        } else if (key === 'y') {
          e.preventDefault();
          this.redoAction();
        } else if (key === 'c') {
          e.preventDefault();
          this.copySelectedLayers();
        } else if (key === 'v') {
          e.preventDefault();
          this.pasteCopiedLayers();
        } else if (key === 'd') {
          e.preventDefault();
          this.duplicateSelectedLayer();
        } else if (key === 'g') {
          e.preventDefault();
          this.groupSelectedLayersAction();
        }
        return;
      }
      if (e.altKey) return;
      if (key === ' ') {
        e.preventDefault();
        this.togglePlay();
      } else if (key === 'j') {
        e.preventDefault();
        this.setShuttlePlay(-1);
      } else if (key === 'k') {
        e.preventDefault();
        this.setShuttlePlay(0);
      } else if (key === 'l') {
        e.preventDefault();
        this.setShuttlePlay(1);
      } else if (key === 'arrowup') {
        e.preventDefault();
        this.jumpCutPoint(-1);
      } else if (key === 'arrowdown') {
        e.preventDefault();
        this.jumpCutPoint(1);
      } else if (key === 'home') {
        e.preventDefault();
        this.seekToFrame(0);
      } else if (key === 'end') {
        e.preventDefault();
        this.seekToFrame(this.getPlayheadMaxFrame());
      } else if (key === 'm') {
        e.preventDefault();
        this.toggleMarkerAtPlayhead();
      } else if (key === 'b') {
        e.preventDefault();
        this.toggleBeatAtPlayhead();
      } else if (this.viewport3D?.enabled && !e.shiftKey && (key === 'x' || key === 'y' || key === 'z')) {
        e.preventDefault();
        const curAxis = this.viewport3D.axisLock || 'free';
        this.setViewport3DAxisLock(curAxis === key ? 'free' : key);
      } else if (this.viewport3D?.enabled && (key === 'g' || key === 'r' || key === 's')) {
        e.preventDefault();
        const toolMap = { g: 'move', r: 'rotate', s: 'scale' };
        this.setViewport3DTool(toolMap[key]);
      } else if (this.viewport3D?.enabled && (key === '0' || key === 'v')) {
        e.preventDefault();
        this.toggleViewport3DViewMode();
      } else if (key === 'z' && e.shiftKey) {
        e.preventDefault();
        this.timelineView.zoomToFit(this.project);
        this.refreshTimelineOnly();
      } else if (key === '+' || key === '=') {
        e.preventDefault();
        this.timelineView.zoomIn(this.currentFrame);
        this.refreshTimelineOnly();
      } else if (key === '-') {
        e.preventDefault();
        this.timelineView.zoomOut(this.currentFrame);
        this.refreshTimelineOnly();
      } else if (key === 'escape' && this.isPreviewFullview) {
        e.preventDefault();
        this.exitPreviewFullview();
      } else if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        this.deleteSelectedLayer();
      }
    });
    document.getElementById('btnToggleRipple')?.addEventListener('click', () => {
      this.toggleRippleMode();
    });
    const btnZoomIn = document.getElementById('btnZoomIn');
    if (btnZoomIn) btnZoomIn.onclick = () => { this.timelineView.zoomIn(this.currentFrame); this.refreshTimelineOnly(); };
    const btnZoomOut = document.getElementById('btnZoomOut');
    if (btnZoomOut) btnZoomOut.onclick = () => { this.timelineView.zoomOut(this.currentFrame); this.refreshTimelineOnly(); };
    document.getElementById('btnZoomFit')?.addEventListener('click', () => {
      this.togglePreviewFullview();
    });
    document.getElementById('btnExitFullview')?.addEventListener('click', () => {
      this.exitPreviewFullview();
    });
    document.getElementById('btnFullviewPlayPause')?.addEventListener('click', () => {
      this.togglePlay();
      if (this.isPreviewFullview) this._showFullviewControls(true);
    });
    const fvSeekEl = document.getElementById('rangeFullviewSeek');
    if (fvSeekEl) {
      fvSeekEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this._isFullviewSeeking = true;
        this._showFullviewControls(false);
      });
      fvSeekEl.addEventListener('input', (e) => {
        this._isFullviewSeeking = true;
        if (this.isPlaying) this.pause();
        const targetF = Number(e.target.value) || 0;
        this.seekToFrame(targetF);
        this._showFullviewControls(false);
      });
      const endFvSeek = () => {
        this._isFullviewSeeking = false;
        if (this.isPreviewFullview) this._showFullviewControls(true);
      };
      fvSeekEl.addEventListener('change', endFvSeek);
      fvSeekEl.addEventListener('pointerup', endFvSeek);
      fvSeekEl.addEventListener('pointercancel', endFvSeek);
    }
    document.getElementById('previewStage')?.addEventListener('pointerdown', (e) => {
      if (!this.isPreviewFullview) return;
      if (e.target?.closest?.('#fullviewOverlayBar')) return;
      this._showFullviewControls(true);
    }, { capture: true });
    this.initPreviewTimelineResizer();
    const syncViewportOnLayout = () => {
      this._lastNativeViewportSig = '';
      this._clampPreviewSplitHeight?.();
      this.timelineView.redrawRulerOnly();
      this.renderer?.markPreviewLayoutDirty?.();
      this.renderer?.syncCanvasDimensions(this.project);
      this.syncNativePreviewViewport(true);
      this.renderPreview();
    };
    window.addEventListener('resize', syncViewportOnLayout);
    try {
      window.visualViewport?.addEventListener?.('resize', syncViewportOnLayout);
      screen.orientation?.addEventListener?.('change', () => {
        setTimeout(syncViewportOnLayout, 40);
        setTimeout(syncViewportOnLayout, 180);
      });
    } catch {}
    const stageElForObs = document.getElementById('previewStage');
    if (stageElForObs && typeof ResizeObserver !== 'undefined') {
      this._previewStageResizeObs = new ResizeObserver(() => {
        this._lastNativeViewportSig = '';
        this.renderer?.markPreviewLayoutDirty?.();
        this.renderer?.syncCanvasDimensions(this.project);
        this.syncNativePreviewViewport(true);
        if (this.isPreviewFullview) this.renderPreview();
      });
      this._previewStageResizeObs.observe(stageElForObs);
    }

    document.getElementById('btnPrevKeyframe')?.addEventListener('click', () => this.jumpToKeyframe(-1));
    document.getElementById('btnNextKeyframe')?.addEventListener('click', () => this.jumpToKeyframe(1));

    document.getElementById('btnQuickKeyframe').onclick = () => {
      const layer = this.getSelectedLayer();
      if (!layer || layer.type === 'camera') {
        if (this.viewport3D?.enabled || layer?.type === 'camera') {
          this.keyframeCameraAtPlayhead();
          return;
        }
        return this.showToast('Pilih clip di timeline atau aktifkan mode 3D terlebih dahulu');
      }
      if (this._pending3DLayerPose && this._pending3DLayerPose.layerId === layer.id) {
        this.commitPending3DLayerKeyframe(layer);
        return;
      }
      const f = Math.round(this.currentFrame);
      const is3D = Boolean(this.viewport3D?.enabled);
      this.mutateProject(() => {
        const exists = KeyframeEngine.hasAnyKeyframeAtFrame(layer, f);
        if (exists) {
          if (layer.keyframes) {
            Object.keys(layer.keyframes).forEach((p) => KeyframeEngine.removeKeyframe(layer, p, f));
          }
          this.showToast(`Keyframe dihapus @ F${f}`);
        } else if (layer.type === 'audio') {
          const vol = KeyframeEngine.getValueAtFrame(layer, 'volume', f, layer.audioProps?.volume ?? 1);
          KeyframeEngine.setKeyframe(layer, 'volume', f, vol);
          this.showToast(`Keyframe volume @ F${f}`);
        } else if (layer.type === 'adjustment') {
          const tf = KeyframeEngine.getTransformAtFrame(layer, f);
          KeyframeEngine.setKeyframe(layer, 'opacity', f, tf.opacity);
          if (layer.adjustmentKind === 'filter' || layer.adjustmentKind === 'effect') {
            const intVal = KeyframeEngine.getValueAtFrame(layer, 'intensity', f, KeyframeEngine.getDefaultPropValue(layer, 'intensity'));
            KeyframeEngine.setKeyframe(layer, 'intensity', f, intVal);
          }
          this.showToast(`Keyframe adjustment @ F${f}`);
        } else {
          const tf = KeyframeEngine.getTransformAtFrame(layer, f);
          const include3D = is3D ||
            Math.abs(tf.z || 0) > 0.01 || Math.abs(tf.rotX || 0) > 0.01 || Math.abs(tf.rotY || 0) > 0.01 ||
            ['z', 'rotX', 'rotY'].some((p) => (layer.keyframes?.[p]?.length || 0) > 0);
          KeyframeEngine.setKeyframe(layer, 'x', f, tf.x);
          KeyframeEngine.setKeyframe(layer, 'y', f, tf.y);
          KeyframeEngine.setKeyframe(layer, 'scaleX', f, tf.scaleX);
          KeyframeEngine.setKeyframe(layer, 'scaleY', f, tf.scaleY);
          KeyframeEngine.setKeyframe(layer, 'rotation', f, tf.rotation);
          KeyframeEngine.setKeyframe(layer, 'opacity', f, tf.opacity);
          if (include3D) {
            KeyframeEngine.setKeyframe(layer, 'z', f, tf.z || 0);
            KeyframeEngine.setKeyframe(layer, 'rotX', f, tf.rotX || 0);
            KeyframeEngine.setKeyframe(layer, 'rotY', f, tf.rotY || 0);
          }
          this.showToast(`Keyframe ${include3D ? '3D ' : '2D '}ditambahkan @ F${f}`);
        }
      });
    };

    document.getElementById('btnCompactAllTracks')?.addEventListener('click', () => {
      this.toggleAllTracksCompact();
    });

    document.getElementById('btnTimelineQuickAdd')?.addEventListener('click', () => {
      this.triggerDeviceAnyMediaPick('library');
    });

    // Projects Sheet actions
    document.getElementById('btnNewProject').onclick = async () => {
      const name = prompt('New Project Name:', 'New Motion Project');
      if (!name) return;
      this.pause();
      this.project = createEmptyProject(name.trim() || 'New Motion Project');
      this.pruneAllUnusedCaches();
      await ProjectStorage.saveProject(this.project);
      this.history.clear();
      this.currentFrame = 0;
      this.selectedLayerId = null;
      this.hideOpenSheets();
      this.setSaveState(true);
      this.updateAllUI();
    };
    document.getElementById('btnExportProjectJson').onclick = async () => {
      await this.taskQueue.enqueue('Mengekspor Proyek JSON', async (report) => {
        report(40, 'Menyusun data proyek...');
        const jsonStr = serializeProject(this.project);
        report(80, 'Menyimpan file...');
        if (window.AndroidBridge?.exportProjectJson) {
          window.AndroidBridge.exportProjectJson(`${this.project.name}.mfproj.json`, jsonStr);
        } else {
          const blob = new Blob([jsonStr], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${this.project.name}.mfproj.json`;
          a.click();
          setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 1500);
        }
        report(100, 'Ekspor JSON selesai');
      }, 'Serialisasi JSON...');
    };
    document.getElementById('btnCaptureCover')?.addEventListener('click', () => {
      this.openCoverPickerModal('frame');
    });
    document.getElementById('btnExportChangeCover')?.addEventListener('click', () => {
      this.openCoverPickerModal('frame');
    });
    document.getElementById('btnCoverTabFrame')?.addEventListener('click', () => {
      this.setCoverModalTab('frame');
    });
    document.getElementById('btnCoverTabUpload')?.addEventListener('click', () => {
      this.setCoverModalTab('upload');
    });
    document.getElementById('btnCoverUploadImage')?.addEventListener('click', () => {
      if (window.AndroidBridge?.pickVisualMedia) {
        this.importIntent = 'project_cover';
        window.AndroidBridge.pickVisualMedia('image');
      } else {
        const inp = document.getElementById('coverImageFileInput');
        if (inp) {
          inp.value = '';
          inp.click();
        }
      }
    });
    document.getElementById('btnCoverPickVideoFile')?.addEventListener('click', () => {
      if (window.AndroidBridge?.pickVisualMedia) {
        this.importIntent = 'project_cover_video';
        window.AndroidBridge.pickVisualMedia('video');
      } else {
        const inp = document.getElementById('coverVideoFileInput');
        if (inp) {
          inp.value = '';
          inp.click();
        }
      }
    });
    document.getElementById('selCoverVideoSource')?.addEventListener('change', (e) => {
      if (e.target.value) this._loadVideoIntoCoverScrubber(e.target.value);
    });
    document.getElementById('rngCoverVideoTime')?.addEventListener('input', (e) => {
      this._scrubCoverToTime(Number(e.target.value) || 0);
    });
    document.getElementById('btnCoverUseVideoFrame')?.addEventListener('click', async () => {
      const cnv = document.getElementById('cnvCoverVideoFrame');
      if (!cnv || !cnv.width || !cnv.height) {
        return this.showToast('Pilih video & frame terlebih dahulu');
      }
      if (this._coverScrubberMode !== 'timeline') {
        this._drawCoverScrubberFrame();
      }
      try {
        const dataUrl = cnv.toDataURL('image/jpeg', 0.85);
        await this._applyProjectCoverFromImageUrl(dataUrl, dataUrl);
        bootstrap.Modal.getInstance(document.getElementById('modalCoverPicker'))?.hide();
      } catch {
        this.showToast('Gagal mengambil frame video');
      }
    });
    document.getElementById('modalCoverPicker')?.addEventListener('hidden.bs.modal', () => {
      this._coverTimelineRenderSeq = (this._coverTimelineRenderSeq || 0) + 1;
      if (this._coverVideoBlobUrl && this._coverVideoBlobUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(this._coverVideoBlobUrl); } catch {}
        this._coverVideoBlobUrl = null;
      }
      const vid = document.getElementById('vidCoverScrubber');
      if (vid) {
        vid.onloadedmetadata = null;
        vid.onseeked = null;
        vid.onloadeddata = null;
        vid.onerror = null;
        vid.removeAttribute('src');
      }
    });
    document.getElementById('btnResetProjectCover')?.addEventListener('click', async () => {
      this.mutateProject(() => {
        this.project.coverDataUrl = null;
      });
      await ProjectStorage.saveProject(this.project);
      await this.panels.renderProjectsList();
      this._syncCoverModalPreview();
      try {
        this.renderPreview();
        const snap = this.renderer?.capturePreviewThumbnailDataUrl(256, 192);
        const heroImg = document.getElementById('imgExportPreviewThumb');
        const progImg = document.getElementById('imgExportProgressThumb');
        if (snap) {
          if (heroImg) heroImg.src = snap;
          if (progImg) progImg.src = snap;
        }
      } catch {}
      this.showToast('Thumbnail dikembalikan ke Default Lukris');
    });
    document.getElementById('coverVideoFileInput')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      const url = await readFileAsObjectUrlChunked(f, { chunkBytes: 256 * 1024 });
      this.setCoverModalTab('frame');
      this._loadVideoIntoCoverScrubber(url);
    });
    document.getElementById('inpSrtFile')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const txt = await readFileAsTextChunked(f, { chunkBytes: 128 * 1024 });
      const box = document.getElementById('txtBatchCaptions');
      if (box) box.value = txt;
    });
    document.getElementById('btnLiveSpeechCaption')?.addEventListener('click', () => {
      this.toggleLiveSpeechCaptions();
    });
    document.getElementById('btnVadAutoCaptions')?.addEventListener('click', () => {
      this.populateVadAutoCaptionsSrt();
    });
    document.getElementById('modalCaptions')?.addEventListener('hidden.bs.modal', () => {
      if (this._speechListening) {
        window.AndroidBridge?.stopSpeechCaptions?.();
        this._speechListening = false;
        this._speechStartMs = 0;
      }
    });
    document.getElementById('btnAutoBeatCaptions')?.addEventListener('click', () => {
      this.populateAutoBeatCaptionsSrt();
    });
    document.getElementById('btnApplyBatchCaptions')?.addEventListener('click', () => {
      const raw = document.getElementById('txtBatchCaptions')?.value || '';
      const sec = Number(document.getElementById('inpCaptionSecPerLine')?.value) || 2.0;
      const styleId = document.getElementById('selCaptionStyle')?.value || 'minimalCaption';
      this.importSrtOrGenerateCaptions(raw, sec, styleId);
    });
    document.getElementById('btnImportProjectJson').onclick = () => {
      if (window.AndroidBridge?.importProjectJson) {
        window.AndroidBridge.importProjectJson();
      } else {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.json,application/json';
        inp.onchange = async () => {
          const f = inp.files?.[0];
          if (f) window.__mfNative.onProjectJsonImported(await readFileAsTextChunked(f, { chunkBytes: 256 * 1024 }));
        };
        inp.click();
      }
    };

    // Unified Media Import button (Video / Image / GIF / Audio) — selalu masuk ke Media Library dahulu
    const btnImportMediaEl = document.getElementById('btnImportMedia');
    if (btnImportMediaEl) {
      btnImportMediaEl.onclick = () => {
        const intent = this.mediaPickerContext === 'replace'
          ? 'replace_selected'
          : 'library';
        this.triggerDeviceAnyMediaPick(intent);
      };
    }
    document.getElementById('btnOpenStockMediaFromSheet')?.addEventListener('click', () => {
      this.openSheet('sheetStockMedia');
    });
    document.getElementById('btnCleanupStorage')?.addEventListener('click', () => {
      this.cleanupUnusedMediaAndCache();
    });
    document.getElementById('fallbackFileInput').onchange = async (e) => {
      const files = [...(e.target.files || [])];
      if (files.length === 0) return;
      const readFileChunked = async (file, fileIdx, totalFiles) => {
        let lastEmitPct = -1;
        return await readFileAsObjectUrlChunked(file, {
          chunkBytes: 256 * 1024,
          onProgress: (frac) => {
            const pct = Math.min(100, Math.round(frac * 100));
            if (pct !== lastEmitPct && (pct === 100 || pct - lastEmitPct >= 8)) {
              lastEmitPct = pct;
              window.__mfNative?.onMediaImportProgress?.(fileIdx + 1, totalFiles, pct);
            }
          }
        });
      };
      const probeMedia = (url, type) => new Promise((resolve) => {
        if (type === 'image') {
          const img = new Image();
          img.onload = () => resolve({ width: img.naturalWidth || 1280, height: img.naturalHeight || 720, durationMs: 5000, thumbUrl: url });
          img.onerror = () => resolve({ width: 1280, height: 720, durationMs: 5000, thumbUrl: url });
          img.src = url;
        } else if (type === 'video') {
          const vid = document.createElement('video');
          vid.preload = 'metadata';
          vid.muted = true;
          let done = false;
          const finish = (meta) => { if (!done) { done = true; resolve(meta); } };
          vid.onloadeddata = () => {
            const captureThumb = () => {
              let thumbUrl = '';
              try {
                const c = document.createElement('canvas');
                c.width = 160;
                c.height = Math.max(90, Math.round(160 * ((vid.videoHeight || 720) / Math.max(1, vid.videoWidth || 1280))));
                c.getContext('2d')?.drawImage(vid, 0, 0, c.width, c.height);
                thumbUrl = c.toDataURL('image/jpeg', 0.78);
              } catch {}
              finish({
                width: vid.videoWidth || 1280,
                height: vid.videoHeight || 720,
                durationMs: Math.max(1000, Math.round((vid.duration || 5) * 1000)),
                thumbUrl
              });
            };
            const dur = isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
            const probeSec = dur > 0.35 ? Math.min(0.6, dur * 0.14) : 0;
            if (probeSec > 0.05) {
              const onSeek = () => {
                vid.removeEventListener('seeked', onSeek);
                captureThumb();
              };
              vid.addEventListener('seeked', onSeek, { once: true });
              try {
                vid.currentTime = probeSec;
                setTimeout(onSeek, 350);
              } catch {
                captureThumb();
              }
            } else {
              captureThumb();
            }
          };
          vid.onerror = () => finish({ width: 1280, height: 720, durationMs: 5000, thumbUrl: '' });
          setTimeout(() => finish({ width: 1280, height: 720, durationMs: 5000, thumbUrl: '' }), 2800);
          vid.src = url;
        } else {
          const aud = document.createElement('audio');
          aud.preload = 'metadata';
          aud.onloadedmetadata = () => resolve({ width: 0, height: 0, durationMs: Math.max(500, Math.round((aud.duration || 5) * 1000)), thumbUrl: '' });
          aud.onerror = () => resolve({ width: 0, height: 0, durationMs: 5000, thumbUrl: '' });
          setTimeout(() => resolve({ width: 0, height: 0, durationMs: 5000, thumbUrl: '' }), 2000);
          aud.src = url;
        }
      });

      const imported = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const url = await readFileChunked(f, i, files.length);
        const type = f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'audio' : 'image';
        const meta = await probeMedia(url, type);
        imported.push({
          id: `web_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: f.name,
          type,
          mimeType: f.type,
          url,
          thumbUrl: meta.thumbUrl,
          width: meta.width,
          height: meta.height,
          durationMs: meta.durationMs,
          sizeBytes: f.size
        });
      }
      e.target.value = '';
      window.__mfNative.onMediaImported(imported);
    };

    document.getElementById('inpModel3DFile')?.addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      e.target.value = '';
      if (files.length === 0) return;
      const imported = files.map((f) => ({
        id: `web_m3d_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        type: 'model3d',
        mimeType: f.name.toLowerCase().endsWith('.gltf') ? 'model/gltf+json' : 'model/gltf-binary',
        url: URL.createObjectURL(f),
        thumbUrl: '',
        width: 400,
        height: 400,
        durationMs: 5000,
        sizeBytes: f.size,
        lastModified: Number(f.lastModified) || 0
      }));
      if (this.importIntent !== 'model3d_add') {
        this.importIntent = 'model3d_add';
      }
      window.__mfNative.onMediaImported(imported);
    });

    document.getElementById('btnBannerFindMissingMedia')?.addEventListener('click', () => {
      this.startRelocateMissingMedia();
    });
    document.getElementById('btnRelocatePickAgain')?.addEventListener('click', () => {
      const modalEl = document.getElementById('modalRelocateMediaResult');
      if (modalEl && typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getInstance(modalEl)?.hide();
      }
      this.startRelocateMissingMedia(this._pendingRelocateMediaId);
    });
    document.getElementById('btnRelocateConfirm')?.addEventListener('click', () => {
      this.confirmRelocateProbeResult();
    });
    document.getElementById('inpRelocateMediaFallback')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      const expected = this._pendingRelocateExpected || {};
      const url = await readFileAsObjectUrlChunked(f, { chunkBytes: 256 * 1024 });
      const fp = await this._computeWebPartialFingerprint(f);
      const type = f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'audio' : 'image';
      const fpMatch = Boolean(expected.fileFingerprint && fp && expected.fileFingerprint === fp);
      const sizeMatch = Boolean(expected.sizeBytes && f.size === Number(expected.sizeBytes));
      const nameMatch = Boolean(expected.name && f.name === expected.name);
      const matchStatus = fpMatch && sizeMatch && nameMatch
        ? 'exact'
        : (fpMatch && sizeMatch ? 'same_content_renamed' : (nameMatch && sizeMatch && !expected.fileFingerprint ? 'likely_match' : 'mismatch'));
      const isSameFile = matchStatus !== 'mismatch';
      const reasons = [];
      if (fpMatch && sizeMatch && nameMatch) {
        reasons.push('Sidik jari isi file & ukuran identik dengan file asli');
        reasons.push(`Nama file sama: ${f.name}`);
      } else if (fpMatch && sizeMatch) {
        reasons.push(`Isi file identik meskipun nama berubah (${expected.name || '-'} → ${f.name})`);
      } else if (isSameFile) {
        reasons.push(`Nama & ukuran file cocok (${f.name})`);
      } else {
        if (expected.fileFingerprint && fp && expected.fileFingerprint !== fp) reasons.push('Sidik jari isi file berbeda');
        if (expected.name && !nameMatch) reasons.push(`Nama berbeda (${expected.name} vs ${f.name})`);
        if (expected.sizeBytes && !sizeMatch) reasons.push(`Ukuran berbeda (${formatBytes(Number(expected.sizeBytes))} vs ${formatBytes(f.size)})`);
      }
      this.handleRelocateProbeResult({
        ok: true,
        targetMediaId: this._pendingRelocateMediaId,
        matchStatus,
        isSameFile,
        matchLabel: matchStatus === 'exact'
          ? 'File Teridentifikasi SAMA (Cocok 100%)'
          : matchStatus === 'same_content_renamed'
            ? 'File Teridentifikasi SAMA (Nama Berubah)'
            : isSameFile
              ? 'File Cocok dengan Referensi Asli'
              : 'File TIDAK SAMA dengan File Asli',
        reasons,
        expected,
        candidate: {
          id: this._pendingRelocateMediaId,
          name: f.name,
          type,
          mimeType: f.type,
          fileName: f.name,
          url,
          thumbUrl: type === 'image' ? url : '',
          sizeBytes: f.size,
          lastModified: Number(f.lastModified) || 0,
          fileFingerprint: fp,
          displayPath: f.name
        }
      });
    });

    document.getElementById('coverImageFileInput')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      this.importIntent = 'library';
      if (!f) return;
      const objUrl = await readFileAsObjectUrlChunked(f, { chunkBytes: 256 * 1024 });
      try {
        await this._applyProjectCoverFromImageUrl(objUrl);
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    });

    // Add Layer Sheet buttons
    const addAndSelect = (layer) => {
      this.mutateProject(() => {
        TimelineEngine.addLayer(this.project, layer);
        this.selectedLayerId = layer.id;
      });
      this.hideOpenSheets();
    };
    document.getElementById('btnAddTextLayer').onclick = () => addAndSelect(TimelineEngine.createTextLayer(this.project, this.currentFrame));
    document.getElementById('btnAddShapeRect').onclick = () => addAndSelect(TimelineEngine.createShapeLayer(this.project, 'rectangle', this.currentFrame));
    document.getElementById('btnAddShapeCircle').onclick = () => addAndSelect(TimelineEngine.createShapeLayer(this.project, 'circle', this.currentFrame));
    document.getElementById('btnAddShapeEllipse').onclick = () => addAndSelect(TimelineEngine.createShapeLayer(this.project, 'ellipse', this.currentFrame));
    document.getElementById('btnAddShapeLine').onclick = () => addAndSelect(TimelineEngine.createShapeLayer(this.project, 'line', this.currentFrame));
    document.getElementById('btnAddGroupLayer').onclick = () => addAndSelect(TimelineEngine.createGroupLayer(this.project, this.currentFrame));
    document.getElementById('btnAddAdjustmentLayer')?.addEventListener('click', () => {
      this.mutateProject(() => {
        const adj = TimelineEngine.createAdjustmentLayer(this.project, this.currentFrame);
        TimelineEngine.addLayer(this.project, adj);
        TimelineEngine.normalizeTrackZOrder(this.project);
        this.selectedLayerId = adj.id;
      });
      this.openSheet('sheetAdjust', null, 'adjust');
    });
    document.getElementById('btnAddEnvironmentLayer')?.addEventListener('click', () => {
      this.addEnvironmentLayerAndOpen('spheres');
    });
    document.getElementById('btnAddLight3DLayer')?.addEventListener('click', () => {
      this.addLight3DLayerAndOpen('spot');
    });
    document.getElementById('btnAddModel3DLayer')?.addEventListener('click', () => {
      this.hideOpenSheets();
      this.pickAndImportModel3D('model3d_add');
    });
    const addShape3DAndOpen = (primType) => {
      const layer = TimelineEngine.createShapeLayer(this.project, primType, this.currentFrame);
      addAndSelect(layer);
      if (!this.viewport3D?.enabled) this.setViewport3DEnabled(true);
      this.openSheet('sheetShapeStyle');
    };
    document.getElementById('btnAddShapeCube')?.addEventListener('click', () => addShape3DAndOpen('cube'));
    document.getElementById('btnAddShapeSphere')?.addEventListener('click', () => addShape3DAndOpen('sphere'));
    document.getElementById('btnAddShapeCylinder')?.addEventListener('click', () => addShape3DAndOpen('cylinder'));
    document.getElementById('btnAddShapeTorus')?.addEventListener('click', () => addShape3DAndOpen('torus'));
    this._bindMediaPreviewOverlayEvents();

    // Doodle Draw Modal bindings
    const drawCanvas = document.getElementById('drawPadCanvas');
    if (drawCanvas) {
      const dctx = drawCanvas.getContext('2d', { willReadFrequently: true });
      let drawing = false;
      let lastPt = null;
      const toCanvasPt = (ev) => {
        const r = drawCanvas.getBoundingClientRect();
        return {
          x: ((ev.clientX - r.left) / Math.max(1, r.width)) * drawCanvas.width,
          y: ((ev.clientY - r.top) / Math.max(1, r.height)) * drawCanvas.height
        };
      };
      drawCanvas.addEventListener('pointerdown', (ev) => {
        this._drawUndoStack = this._drawUndoStack || [];
        if (this._drawUndoStack.length > 20) this._drawUndoStack.shift();
        this._drawUndoStack.push(dctx.getImageData(0, 0, drawCanvas.width, drawCanvas.height));
        drawing = true;
        lastPt = toCanvasPt(ev);
        try { drawCanvas.setPointerCapture(ev.pointerId); } catch {}
      });
      drawCanvas.addEventListener('pointermove', (ev) => {
        if (!drawing || !lastPt) return;
        const pt = toCanvasPt(ev);
        const size = Number(document.getElementById('drawBrushSize')?.value || 10);
        dctx.save();
        dctx.lineCap = 'round';
        dctx.lineJoin = 'round';
        dctx.lineWidth = size;
        if (this._drawEraser) {
          dctx.globalCompositeOperation = 'destination-out';
          dctx.strokeStyle = 'rgba(0,0,0,1)';
        } else if (this._drawMode === 'cutout' && this._cutoutSourceCanvas) {
          dctx.globalCompositeOperation = 'source-over';
          dctx.strokeStyle = dctx.createPattern(this._cutoutSourceCanvas, 'no-repeat');
        } else {
          dctx.globalCompositeOperation = 'source-over';
          dctx.strokeStyle = this._drawCurrentColor || '#A3FF12';
        }
        dctx.beginPath();
        dctx.moveTo(lastPt.x, lastPt.y);
        dctx.lineTo(pt.x, pt.y);
        dctx.stroke();
        dctx.restore();
        lastPt = pt;
      });
      const stopDraw = () => { drawing = false; lastPt = null; };
      drawCanvas.addEventListener('pointerup', stopDraw);
      drawCanvas.addEventListener('pointercancel', stopDraw);

      document.querySelectorAll('[data-draw-color]').forEach((btn) => {
        btn.onclick = () => {
          this._drawCurrentColor = btn.dataset.drawColor;
          this._drawEraser = false;
          document.getElementById('drawCustomColor').value = this._drawCurrentColor;
          document.getElementById('btnDrawEraser')?.classList.remove('active', 'btn-info', 'text-dark');
        };
      });
      document.getElementById('drawCustomColor')?.addEventListener('change', (e) => {
        this._drawCurrentColor = e.target.value;
        this._drawEraser = false;
        document.getElementById('btnDrawEraser')?.classList.remove('active', 'btn-info', 'text-dark');
      });
      document.getElementById('btnDrawEraser')?.addEventListener('click', (e) => {
        this._drawEraser = !this._drawEraser;
        e.currentTarget.classList.toggle('btn-info', this._drawEraser);
        e.currentTarget.classList.toggle('text-dark', this._drawEraser);
      });
      document.getElementById('btnDrawUndo')?.addEventListener('click', () => {
        const snap = this._drawUndoStack?.pop();
        if (snap) dctx.putImageData(snap, 0, 0);
      });
      document.getElementById('btnDrawClear')?.addEventListener('click', () => {
        dctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
        if (this._drawMode === 'cutout' && this._cutoutSourceCanvas) {
          dctx.drawImage(this._cutoutSourceCanvas, 0, 0);
        }
      });
      document.getElementById('btnSaveDrawLayer')?.addEventListener('click', async () => {
        const isCutout = this._drawMode === 'cutout' && this._cutoutTargetLayerId;
        await this.taskQueue.enqueue(isCutout ? 'Menyimpan Cutout PNG' : 'Menyimpan Gambar Kanvas', async (report) => {
          report(30, 'Mengodekan gambar PNG...');
          const dataUrl = drawCanvas.toDataURL('image/png');
          const id = `${isCutout ? 'cutout' : 'draw'}_${Date.now().toString(36)}`;
          const mediaItem = {
            id,
            name: `${isCutout ? 'Cutout' : 'Doodle'}_${new Date().toLocaleTimeString().replace(/[: ]/g, '')}.png`,
            type: 'image',
            mimeType: 'image/png',
            url: dataUrl,
            thumbUrl: dataUrl,
            width: drawCanvas.width,
            height: drawCanvas.height,
            durationMs: 3000,
            sizeBytes: Math.round(dataUrl.length * 0.75),
            addedAt: Date.now()
          };
          report(68, 'Menyimpan ke pustaka...');
          await ProjectStorage.saveMediaItem(mediaItem);
          this.mediaItems.unshift(mediaItem);
          this.rebuildMediaMap();
          try {
            this.renderer?.getImageElement?.(mediaItem);
          } catch {}
          this.panels.renderMediaLibrary(this.mediaItems);
          if (isCutout) {
            const target = this.project.layers.find((l) => l.id === this._cutoutTargetLayerId);
            if (target) {
              this.mutateProject(() => {
                TimelineEngine.replaceLayerMedia(this.project, target.id, mediaItem);
              });
              this.showToast('Applied manual alpha cutout to clip');
            }
          } else {
            this.mutateProject(() => {
              const layer = TimelineEngine.createMediaLayer(this.project, mediaItem, this.currentFrame);
              TimelineEngine.addLayer(this.project, layer);
              this.selectedLayerId = layer.id;
            });
            this.showToast('Added Doodle layer to timeline');
          }
          this.renderer?.invalidateNativeStaticScene?.();
          this.panels?.renderStickersPanel?.();
          report(100, 'Selesai');
          bootstrap.Modal.getInstance(document.getElementById('modalDraw'))?.hide();
        }, 'Memproses kanvas...');
      });
    }

    // Export MP4 Sheet (CapCut-Style Discrete Sliders) & Quick Spec Pill
    const RES_STEPS = ['480p', '720p', '1080p', '4k'];
    const FPS_STEPS = [24, 30, 60, 90, 120];
    const QUAL_STEPS = ['low', 'medium', 'high', 'ultra'];

    const syncResStep = (idx, supports4K = true) => {
      const maxIdx = supports4K ? 3 : 2;
      const clamped = Math.max(0, Math.min(maxIdx, Number(idx) || 0));
      const rng = document.getElementById('rngExportRes');
      if (rng) {
        rng.max = String(maxIdx);
        rng.value = String(clamped);
      }
      document.getElementById('selExportRes').value = RES_STEPS[clamped];
      document.querySelectorAll('#ticksExportRes .mf-tick-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.resIdx) === clamped);
      });
      this.refreshExportEstimate();
    };

    const syncFpsStep = (idx) => {
      const clamped = Math.max(0, Math.min(FPS_STEPS.length - 1, Number(idx) || 0));
      const rng = document.getElementById('rngExportFps');
      if (rng) rng.value = String(clamped);
      document.getElementById('selExportFps').value = String(FPS_STEPS[clamped]);
      document.querySelectorAll('#ticksExportFps .mf-tick-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.fpsIdx) === clamped);
      });
      this.refreshExportEstimate();
    };

    const syncQualityStep = (idx) => {
      const clamped = Math.max(0, Math.min(QUAL_STEPS.length - 1, Number(idx) || 0));
      const rng = document.getElementById('rngExportQuality');
      if (rng) rng.value = String(clamped);
      document.getElementById('selExportQuality').value = QUAL_STEPS[clamped];
      document.querySelectorAll('#ticksExportQuality .mf-tick-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.qualIdx) === clamped);
      });
      this.refreshExportEstimate();
    };

    let cachedSupports4K = false;
    const openExportDialog = (modalTitle = 'Export') => {
      this.pause();
      const exportTitleEl = document.querySelector('#modalExport .modal-title');
      if (exportTitleEl) exportTitleEl.textContent = modalTitle;
      const caps = this.exportEngine.getCapabilities();
      cachedSupports4K = Boolean(caps.supports4K);
      const btn4k = document.getElementById('optExport4k');
      if (btn4k) {
        btn4k.disabled = !cachedSupports4K;
        btn4k.textContent = cachedSupports4K ? '2K/4K' : '4K (N/A)';
      }
      document.getElementById('exportCapsHint').textContent = cachedSupports4K
        ? `Hardware H.264 supports up to ${caps.maxWidth}×${caps.maxHeight} · Up to 120 FPS interpolation ready`
        : `Hardware H.264 max: ${caps.maxWidth}×${caps.maxHeight} · Up to 120 FPS smooth export ready`;

      // Use custom cover if saved, otherwise capture current preview frame thumbnail for CapCut-style export cover
      try {
        const savedCover = String(this.project?.coverDataUrl || '').trim();
        const hasCustomCover = Boolean(savedCover && !savedCover.startsWith('data:image/svg+xml'));
        this.renderPreview();
        const thumbUrl = hasCustomCover ? savedCover : this.renderer?.capturePreviewThumbnailDataUrl(256, 192);
        const heroImg = document.getElementById('imgExportPreviewThumb');
        const progImg = document.getElementById('imgExportProgressThumb');
        if (thumbUrl) {
          if (heroImg) heroImg.src = thumbUrl;
          if (progImg) progImg.src = thumbUrl;
        }
      } catch {}

      const ep = this.project.exportPrefs || {};
      const resIdx = Math.max(0, RES_STEPS.indexOf(ep.resPreset || '1080p'));
      const savedFps = Number(ep.fps || this.project.fps || 60);
      const fpsIdx = FPS_STEPS.reduce((best, v, i) => (Math.abs(v - savedFps) < Math.abs(FPS_STEPS[best] - savedFps) ? i : best), 2);
      const qualIdx = Math.max(0, QUAL_STEPS.indexOf(ep.quality || 'high'));

      document.getElementById('chkExportAudio').checked = ep.includeAudio !== false;
      const trimEl = document.getElementById('chkExportTrimTail');
      if (trimEl) trimEl.checked = ep.trimTrailingEmpty !== false;
      document.getElementById('inpExportFileName').value = `${this.project.name.replace(/\s+/g, '_')}.mp4`;
      this.updateExportLocationUI();

      syncResStep(resIdx, cachedSupports4K);
      syncFpsStep(fpsIdx);
      syncQualityStep(qualIdx);

      document.getElementById('exportConfigPane').classList.remove('d-none');
      document.getElementById('exportProgressPane').classList.add('d-none');
      document.getElementById('exportDonePane').classList.add('d-none');
      document.getElementById('btnStartExport').classList.remove('d-none');
      document.getElementById('btnCancelExport').classList.add('d-none');
      document.getElementById('btnCloseExportX').disabled = false;
      bootstrap.Modal.getOrCreateInstance(document.getElementById('modalExport')).show();
    };
    document.getElementById('btnOpenExport').onclick = () => {
      hideToolbarToolsDropdown();
      openExportDialog('Export');
    };
    document.getElementById('btnQuickExportSpec')?.addEventListener('click', () => {
      hideToolbarToolsDropdown();
      openExportDialog('Spec Output');
    });

    document.getElementById('btnPickExportLocation')?.addEventListener('click', async () => {
      const rawName = document.getElementById('inpExportFileName')?.value?.trim() || `${this.project.name.replace(/\s+/g, '_')}.mp4`;
      const safeName = /\.mp4$/i.test(rawName) ? rawName : `${rawName}.mp4`;
      if (window.AndroidBridge?.pickExportLocation) {
        window.AndroidBridge.pickExportLocation(safeName);
        return;
      }
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName: safeName.replace(/\.mp4$/i, '.webm'),
            types: [{ description: 'Video File', accept: { 'video/mp4': ['.mp4'], 'video/webm': ['.webm'] } }]
          });
          this.exportLocation = { uri: 'web-fs-handle', displayName: handle.name || safeName, webHandle: handle };
          this.updateExportLocationUI();
          this.showToast(`Lokasi export dipilih: ${this.exportLocation.displayName}`);
        } catch (err) {
          if (err?.name !== 'AbortError') this.showToast('Gagal memilih lokasi file');
        }
        return;
      }
      this.showToast('Browser otomatis menyimpan hasil export ke folder Downloads');
    });

    document.getElementById('btnClearExportLocation')?.addEventListener('click', () => {
      window.AndroidBridge?.clearExportLocation?.();
      this.exportLocation = { uri: '', displayName: '', webHandle: null };
      this.updateExportLocationUI();
      this.showToast('Lokasi export dikembalikan ke Movies/LUKRIS STUDIO');
    });

    document.getElementById('rngExportRes')?.addEventListener('input', (e) => syncResStep(e.target.value, cachedSupports4K));
    document.querySelectorAll('#ticksExportRes .mf-tick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        syncResStep(btn.dataset.resIdx, cachedSupports4K);
      });
    });

    document.getElementById('rngExportFps')?.addEventListener('input', (e) => {
      if (!this.project.settings) this.project.settings = {};
      this.project.settings.exportFpsLockedByUser = true;
      syncFpsStep(e.target.value);
    });
    document.querySelectorAll('#ticksExportFps .mf-tick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.project.settings) this.project.settings = {};
        this.project.settings.exportFpsLockedByUser = true;
        syncFpsStep(btn.dataset.fpsIdx);
      });
    });

    document.getElementById('rngExportQuality')?.addEventListener('input', (e) => syncQualityStep(e.target.value));
    document.querySelectorAll('#ticksExportQuality .mf-tick-btn').forEach((btn) => {
      btn.addEventListener('click', () => syncQualityStep(btn.dataset.qualIdx));
    });

    ['#chkExportAudio', '#chkExportTrimTail'].forEach((sel) => {
      document.querySelector(sel)?.addEventListener('change', () => this.refreshExportEstimate());
    });

    document.getElementById('btnCancelExport').onclick = () => {
      this.exportEngine.cancel();
    };

    document.getElementById('btnStartExport').onclick = async () => {
      const resPreset = document.getElementById('selExportRes').value;
      const fps = Number(document.getElementById('selExportFps').value) || 60;
      const quality = document.getElementById('selExportQuality').value;
      const includeAudio = document.getElementById('chkExportAudio').checked;
      const trimTrailingEmpty = document.getElementById('chkExportTrimTail')?.checked !== false;
      const fileName = document.getElementById('inpExportFileName').value.trim() || 'LUKRIS_STUDIO_Export.mp4';

      const effFrames = this.exportEngine.getEffectiveDurationFrames(this.project, trimTrailingEmpty);
      if (effFrames <= 0) {
        this.showToast('Timeline masih kosong. Tambahkan video, foto, teks, atau objek sebelum export.');
        return;
      }

      document.getElementById('exportConfigPane').classList.add('d-none');
      document.getElementById('exportProgressPane').classList.remove('d-none');
      document.getElementById('btnStartExport').classList.add('d-none');
      document.getElementById('btnCancelExport').classList.remove('d-none');
      document.getElementById('btnCloseExportX').disabled = true;

      const exportStartedAtMs = Date.now();
      const fmtClock = (sec) => {
        const s = Math.max(0, Math.round(sec));
        return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      };
      const specPillEl = document.getElementById('lblExportSpecPill');
      if (specPillEl) specPillEl.textContent = `${String(resPreset).toUpperCase()} · ${fps} FPS`;
      const etaEl = document.getElementById('lblExportEta');
      const statusEl = document.getElementById('lblExportStatus');
      if (etaEl) etaEl.textContent = '00:00 · Memperkirakan waktu...';
      if (statusEl) statusEl.textContent = 'Merender Video GPU';
      document.getElementById('lblExportPercent').textContent = '0%';
      document.getElementById('barExportProgress').style.width = '0%';

      try {
        const result = await this.exportEngine.exportProject({
          project: this.project,
          mediaMap: this.mediaMap,
          resPreset,
          fps,
          quality,
          includeAudio,
          trimTrailingEmpty,
          fileName,
          customUri: this.exportLocation?.uri || '',
          fileHandle: this.exportLocation?.webHandle || null,
          onProgress: (pct, detail) => {
            const safePct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
            document.getElementById('lblExportPercent').textContent = `${safePct}%`;
            document.getElementById('barExportProgress').style.width = `${safePct}%`;
            document.getElementById('lblExportDetail').textContent = detail;
            const elapsedSec = (Date.now() - exportStartedAtMs) / 1000;
            if (statusEl) {
              statusEl.textContent = safePct >= 91 ? 'Menyelesaikan File MP4' : safePct < 10 ? 'Menyiapkan Audio & Encoder' : 'Merender Video GPU';
            }
            if (etaEl) {
              if (safePct >= 8 && safePct < 100 && elapsedSec >= 0.4) {
                const estRem = Math.max(0, (elapsedSec / safePct) * (100 - safePct));
                etaEl.textContent = `${fmtClock(elapsedSec)} · ~${Math.max(1, Math.ceil(estRem))} dtk tersisa`;
              } else if (safePct >= 100) {
                etaEl.textContent = `Selesai dalam ${fmtClock(elapsedSec)}`;
              } else {
                etaEl.textContent = `${fmtClock(elapsedSec)} · Memulai encoder...`;
              }
            }
          }
        });

        document.getElementById('lblExportPercent').textContent = '100%';
        document.getElementById('barExportProgress').style.width = '100%';
        document.getElementById('lblExportDetail').textContent = 'Export selesai 100%';
        if (statusEl) statusEl.textContent = 'Export Selesai';
        if (etaEl) etaEl.textContent = `Selesai dalam ${fmtClock((Date.now() - exportStartedAtMs) / 1000)}`;
        await new Promise((r) => setTimeout(r, 150));
        document.getElementById('exportProgressPane').classList.add('d-none');
        document.getElementById('exportDonePane').classList.remove('d-none');
        document.getElementById('btnCancelExport').classList.add('d-none');
        document.getElementById('btnCloseExportX').disabled = false;
        const sizeKb = Math.round((result.sizeBytes || 0) / 1024);
        document.getElementById('lblExportResultInfo').textContent = result.isCustomLocation
          ? `${result.fileName} disimpan ke lokasi pilihan (${sizeKb} KB)`
          : result.contentUri
            ? `${result.fileName} saved to Movies/LUKRIS STUDIO (${sizeKb} KB)`
            : `${result.fileName} saved internally (${sizeKb} KB — tap Play, Share, or Save As)`;

        document.getElementById('btnOpenExported').onclick = () => {
          if (window.AndroidBridge?.openExportedFile && result.internalPath) {
            window.AndroidBridge.openExportedFile(result.internalPath);
          }
        };
        document.getElementById('btnShareExported').onclick = () => {
          if (window.AndroidBridge?.shareExportedFile && result.internalPath) {
            window.AndroidBridge.shareExportedFile(result.internalPath);
          }
        };
        const btnSaveAs = document.getElementById('btnSaveExportAs');
        if (btnSaveAs) {
          const canSaveAs = Boolean(window.AndroidBridge?.saveExportToLocation && result.internalPath);
          btnSaveAs.classList.toggle('d-none', !canSaveAs);
          btnSaveAs.onclick = () => {
            if (window.AndroidBridge?.saveExportToLocation && result.internalPath) {
              window.AndroidBridge.saveExportToLocation(result.internalPath, result.fileName || fileName);
            }
          };
        }
      } catch (err) {
        document.getElementById('exportProgressPane').classList.add('d-none');
        document.getElementById('exportConfigPane').classList.remove('d-none');
        document.getElementById('btnStartExport').classList.remove('d-none');
        document.getElementById('btnCancelExport').classList.add('d-none');
        document.getElementById('btnCloseExportX').disabled = false;
        this.showToast(err?.message || 'Export failed');
      }
    };
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new MotionFlowApp();
  Promise.resolve(app.init()).catch((err) => {
    console.error('MotionFlowApp init failed:', err);
    try { app.renderBottomToolbar(); } catch {}
    try { app.showToast(err?.message || 'Editor failed to initialize'); } catch {}
  });
});
