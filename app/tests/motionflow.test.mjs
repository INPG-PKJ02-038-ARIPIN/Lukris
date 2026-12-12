import test from 'node:test';
import assert from 'node:assert/strict';

import { KEYFRAME_LANE_GROUPS, CAMERA_LANE_GROUPS, LIGHT_LANE_GROUPS, CUBIC_BEZIER_PRESETS, ANIMATION_PRESETS, PARTICLE_ANIMATION_SPECS, KeyframeEngine, EASING_TYPES, parseNumericFontWeight } from '../src/main/assets/www/js/engine/keyframeEngine.js';
import { ProjectManager } from '../src/main/assets/www/js/home/projectManager.js';
import { GsapMotionEngine } from '../src/main/assets/www/js/engine/gsapEngine.js';
import { SKYBOX_PRESETS, SharedThreeWorld, ThreeWorldEngine, extractContoursFromBinaryMask } from '../src/main/assets/www/js/engine/threeWorldEngine.js';
import { buildThreeFromGltfJson, parseGlbBuffer } from '../src/main/assets/www/js/engine/gltfLoader3D.js';
import {
  DEFAULT_CHUNK_BYTES,
  readBlobInChunks,
  readFileAsArrayBufferChunked,
  readFileAsTextChunked
} from '../src/main/assets/www/js/utils/chunkedFileReader.js';
import {
  applyEasing,
  computeCoverFrameState,
  computeCoverSliderThumbDragValue,
  computePrecisionScrubStepDelta,
  computePreviewCenterSnap,
  evalCubicBezier,
  hexToHsv,
  hsvToHex,
  lerpColorHex,
  normalizeHexColor,
  normalizePreviewQuality
} from '../src/main/assets/www/js/utils/math.js';
import { PanelsUI } from '../src/main/assets/www/js/ui/panels.js';
import {
  STABILIZE_PRESETS,
  StabilizerEngine,
  computeStabilizedTransforms,
  estimateInterFrameMotion,
  getStabilizerAtFrame
} from '../src/main/assets/www/js/engine/stabilizerEngine.js';
import {
  TimelineEngine,
  ENVIRONMENT_RANDOM_PALETTE,
  MATERIAL_3D_PRESETS,
  LIGHT_3D_PRESETS,
  SHAPE_3D_PRIMITIVES,
  computeDefaultEnvSpread
} from '../src/main/assets/www/js/engine/timelineEngine.js';
import { AudioEngine, detectBeatsFromPcm } from '../src/main/assets/www/js/engine/audioEngine.js';
import fs from 'node:fs';
import { parseSrtOrLyrics, FILTER_PRESETS, VIDEO_EFFECT_PRESETS, TRANSITION_PRESETS, TRANSITION_CATEGORIES, ANIMATION_CATALOG, getAnimationCatalogForLayerType, FONT_PRESETS, TEXT_TEMPLATES, TEXT_TEMPLATE_CATEGORIES, MASK_PRESETS, STICKER_PACK, resolveTextTemplate } from '../src/main/assets/www/js/engine/capcutCatalog.js';
import { ExportEngine } from '../src/main/assets/www/js/export/exportEngine.js';
import { HistoryManager, DEFAULT_WORLD_3D, normalizeWorld3D, createEmptyProject, deserializeProject, serializeProject } from '../src/main/assets/www/js/storage/projectStorage.js';
import { TaskQueueManager } from '../src/main/assets/www/js/utils/taskQueue.js';
import { captureHorizontalScrollState, restoreHorizontalScrollState } from '../src/main/assets/www/js/utils/scrollPreserver.js';
import {
  TelemetryLogStore,
  buildDiagnosticReportText,
  buildTelemetryDiagnosis,
  buildTelemetrySnapshotLogs
} from '../src/main/assets/www/js/utils/telemetryMonitor.js';
import {
  DEFAULT_PROXY_CONCURRENT_THRESHOLD,
  RendererEngine,
  computePeakConcurrentTimelineItems,
  computeVisibleLayerPlan,
  countConcurrentTimelineItems,
  evaluateProxyDecision,
  resolvePlaybackMediaSource
} from '../src/main/assets/www/js/engine/rendererEngine.js';
import {
  extractGrayscale,
  extractTemplatePatch,
  extractColorSignature,
  evalColorAffinityAt,
  matchTemplateCoarseToFine,
  smoothTrackedPoints,
  detectSceneFeatures,
  resolveSurfaceOrientation,
  solveSurfaceOrientationForTrack,
  TrackerEngine
} from '../src/main/assets/www/js/engine/trackerEngine.js';
import {
  pickChromaSampleFromRgba,
  computeAutoBgMask,
  applyAlphaMaskToRgba,
  applyChromaKeyToRgba
} from '../src/main/assets/www/js/engine/bgRemovalEngine.js';
import {
  analyzeRgbaPalette,
  analyzeShapePalette,
  applyFxToPalette,
  computeTimelineAveragePalette,
  computeColorMatchFx,
  applyColorMatchToLayer,
  setLayerColorMatchIntensity,
  toggleLayerColorMatch
} from '../src/main/assets/www/js/engine/colorMatchEngine.js';
import {
  TIMELINE_LEFT_PAD,
  computeCenterPadLeft,
  frameToTimelineX,
  timelineXToFrame,
  frameToCenterScrollLeft,
  scrollLeftToCenterFrame,
  shouldActivateClipHold,
  computeRulerWindow,
  resolvePlayheadScrollLeft
} from '../src/main/assets/www/js/ui/timelineView.js';

test('KeyframeEngine smooth Catmull-Rom spline & smoothCameraKeyframes', () => {
  assert.ok(EASING_TYPES.some((e) => e.key === 'smooth'));

  const cam = {
    x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0, zoom: 1,
    keyframes: { x: [], y: [], z: [], rotX: [], rotY: [], rotZ: [], zoom: [] }
  };

  KeyframeEngine.setKeyframe(cam, 'rotY', 0, 0, 'smooth');
  KeyframeEngine.setKeyframe(cam, 'rotY', 20, 45, 'smooth');
  KeyframeEngine.setKeyframe(cam, 'rotY', 60, 15, 'smooth');
  KeyframeEngine.setKeyframe(cam, 'rotY', 90, 90, 'smooth');

  const mid = KeyframeEngine.getValueAtFrame(cam, 'rotY', 30, 0);
  assert.ok(Number.isFinite(mid) && mid > 15 && mid < 55, `Expected smooth midpoint in (15, 55), got ${mid}`);

  // Unequal spacing overshoot sanity check
  for (let f = 0; f <= 90; f += 3) {
    const v = KeyframeEngine.getValueAtFrame(cam, 'rotY', f, 0);
    assert.ok(Number.isFinite(v) && v >= -10 && v <= 105, `Out of bounds at F${f}: ${v}`);
  }

  // Smooth path helper reduces jagged zigzag spike while preserving endpoints
  const noisy = {
    x: [
      { frame: 0, value: 0, easing: 'linear' },
      { frame: 10, value: 100, easing: 'linear' },
      { frame: 20, value: 0, easing: 'linear' },
      { frame: 30, value: 100, easing: 'linear' }
    ],
    y: [], z: [], rotX: [], rotY: [], rotZ: [], zoom: []
  };
  KeyframeEngine.smoothCameraKeyframes({ keyframes: noisy }, 0.5);
  assert.equal(noisy.x[0].value, 0);
  assert.equal(noisy.x[3].value, 100);
  assert.ok(noisy.x[1].value < 100 && noisy.x[1].easing === 'smooth');
});

test('KeyframeEngine volume track lookup works without deprecated evaluateTrack', () => {
  const proj = createEmptyProject('Test');
  const layer = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  KeyframeEngine.setKeyframe(layer, 'volume', 0, 1, 'linear');
  KeyframeEngine.setKeyframe(layer, 'volume', 30, 0.25, 'linear');
  const v = KeyframeEngine.getValueAtFrame(layer, 'volume', 15, 1);
  assert.ok(Math.abs(v - 0.625) < 0.01);
});

test('StabilizerEngine motion estimation recovers synthetic camera shake', () => {
  const w = 160;
  const h = 90;
  const blobs = [
    { x: 40, y: 23, r: 90, a: 85 },
    { x: 120, y: 24, r: 110, a: -75 },
    { x: 80, y: 45, r: 140, a: 95 },
    { x: 40, y: 66, r: 100, a: -80 },
    { x: 120, y: 67, r: 95, a: 80 },
    { x: 64, y: 36, r: 75, a: 60 },
    { x: 98, y: 54, r: 85, a: -65 }
  ];
  const makePattern = (shiftX, shiftY) => {
    const buf = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sx = x - shiftX;
        const sy = y - shiftY;
        let val = 128 + (sx - 80) * 0.25 + (sy - 45) * 0.18;
        for (const b of blobs) {
          const dx = sx - b.x;
          const dy = sy - b.y;
          val += b.a * Math.exp(-(dx * dx + dy * dy) / b.r);
        }
        buf[y * w + x] = Math.max(0, Math.min(255, val));
      }
    }
    return buf;
  };

  const prev = makePattern(0, 0);
  const cur = makePattern(4.2, -3.1); // cur(x + 4.2, y - 3.1) == prev(x, y)
  const est = estimateInterFrameMotion(prev, cur, w, h, 12);
  assert.ok(Math.abs(est.dx - 4.2) < 0.6, `Expected dx ≈ 4.2, got ${est.dx}`);
  assert.ok(Math.abs(est.dy - (-3.1)) < 0.6, `Expected dy ≈ -3.1, got ${est.dy}`);
});

test('StabilizerEngine computes zero-black-border cropScale across all 3 EIS presets', () => {
  const srcW = 1280;
  const srcH = 720;
  const asp = srcW / srcH;

  // Simulated handheld jitter + panning + rolling shutter jello
  const motions = Array.from({ length: 60 }, (_, i) => ({
    srcFrame: i,
    dx: i === 0 ? 0 : (i % 2 === 0 ? 18 : -16) + 2, // jitter + gentle pan right
    dy: i === 0 ? 0 : (i % 3 === 0 ? 12 : -9),
    dRot: i === 0 ? 0 : (i % 2 === 0 ? 0.018 : -0.016),
    shearX: i === 0 ? 0 : (i % 2 === 0 ? 0.008 : -0.008)
  }));

  for (const preset of STABILIZE_PRESETS) {
    const res = computeStabilizedTransforms(motions, srcW, srcH, preset.id, { rollingShutterFix: true });
    assert.equal(res.frames.length, 60);
    assert.ok(res.cropScale >= 1.0 && res.cropScale <= 1.6);

    // Check WebGL inverse UV corners (with rolling-shutter shearX) remain inside [0, 1]^2 on every frame
    for (const f of res.frames) {
      const dxNorm = f.dx / srcW;
      const dyNorm = f.dy / srcH;
      const cs = Math.cos(f.rot);
      const sn = Math.sin(f.rot);
      const sh = f.shearX || 0;

      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const py = (v - 0.5) / res.cropScale;
        const pxRaw = (u - 0.5) / res.cropScale - py * sh;
        const px = pxRaw * asp;
        const rpx = (px * cs + py * sn) / asp;
        const rpy = -px * sn + py * cs;
        const su = rpx - dxNorm + 0.5;
        const sv = rpy - dyNorm + 0.5;
        assert.ok(su >= -1e-4 && su <= 1 + 1e-4, `${preset.id} F${f.srcFrame} U out of bounds: ${su}`);
        assert.ok(sv >= -1e-4 && sv <= 1 + 1e-4, `${preset.id} F${f.srcFrame} V out of bounds: ${sv}`);
      }
    }
  }

  // Preset recomputation works instantly without re-decoding video
  const rec = StabilizerEngine.recomputePreset({
    srcW, srcH, rawMotions: motions, enabled: true
  }, 'mostStable');
  assert.equal(rec.level, 'mostStable');
  assert.ok(rec.frames.length === 60);
});

test('getStabilizerAtFrame maps split/trimmed/offset clips via source time', () => {
  const layer = {
    startFrame: 30,
    endFrame: 90,
    mediaOffsetFrames: 60,
    speed: 1,
    speedCurve: 'none',
    stabilizer: {
      enabled: true,
      cropScale: 1.08,
      frames: [
        { srcFrame: 60, dx: 10, dy: -4, rot: 0.01 },
        { srcFrame: 90, dx: -10, dy: 4, rot: -0.01 }
      ]
    }
  };
  // Timeline frame 45 => 15 frames into clip + offset 60 = srcFrame 75 (midpoint)
  const mid = getStabilizerAtFrame(layer, 45, 30);
  assert.ok(Math.abs(mid.dx - 0) < 0.05);
  assert.ok(Math.abs(mid.dy - 0) < 0.05);
  assert.equal(mid.cropScale, 1.08);
});

test('ProjectStorage deserializeProject preserves rotZ on legacy camera imports', () => {
  const legacyJson = JSON.stringify({
    name: 'LegacyProj',
    layers: [],
    camera: {
      enabled: true,
      x: 12,
      keyframes: { x: [{ frame: 0, value: 12, easing: 'linear' }] }
    }
  });
  const proj = deserializeProject(legacyJson);
  assert.ok(Array.isArray(proj.camera.keyframes.rotZ));
  assert.equal(proj.camera.x, 12);
});

test('TimelineEngine split, move, trim & AudioEngine beat detector', () => {
  const proj = createEmptyProject('TLTest', { width: 1280, height: 720, fps: 30, durationSec: 10 });
  const clip = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  clip.startFrame = 10;
  clip.endFrame = 70;
  TimelineEngine.addLayer(proj, clip);

  const right = TimelineEngine.splitClipAtFrame(proj, clip.id, 40);
  assert.ok(right);
  assert.equal(clip.endFrame, 40);
  assert.equal(right.startFrame, 40);
  assert.equal(right.endFrame, 70);

  // Beat peak detection on synthetic 120 BPM drum pulse at 16 kHz sample rate
  const sr = 16000;
  const pcm = new Float32Array(sr * 3);
  for (let sec = 0.5; sec < 3; sec += 0.5) {
    const idx = Math.floor(sec * sr);
    for (let k = 0; k < 320; k++) pcm[idx + k] = 0.95;
  }
  const beats = detectBeatsFromPcm(pcm, sr, 30, 0, 0.75);
  assert.ok(beats.length >= 4, `Expected >= 4 detected beats, got ${beats.length}`);
});

test('CapCut Catalog & ZNCC Tracker core sanity', () => {
  const cues = parseSrtOrLyrics('1\n00:00:01,000 --> 00:00:03,000\nHello MotionFlow', 30);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].startFrame, 30);
  assert.equal(cues[0].endFrame, 90);
  assert.ok(FILTER_PRESETS.length >= 10 && VIDEO_EFFECT_PRESETS.length >= 10);

  const w = 64;
  const h = 64;
  const rgba1 = new Uint8ClampedArray(w * h * 4);
  const rgba2 = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v1 = Math.max(0, Math.min(255, Math.round(128 + 100 * Math.exp(-(((x - 30) ** 2 + (y - 30) ** 2) / 36)))));
      const v2 = Math.max(0, Math.min(255, Math.round(128 + 100 * Math.exp(-(((x - 34) ** 2 + (y - 28) ** 2) / 36)))));
      rgba1[i] = rgba1[i + 1] = rgba1[i + 2] = v1; rgba1[i + 3] = 255;
      rgba2[i] = rgba2[i + 1] = rgba2[i + 2] = v2; rgba2[i + 3] = 255;
    }
  }
  const g1 = extractGrayscale(rgba1, w, h);
  const g2 = extractGrayscale(rgba2, w, h);
  const tpl = extractTemplatePatch(g1, w, h, 30, 30, 6);
  const m = matchTemplateCoarseToFine(tpl, g2, w, h, 30, 30, 12, false);
  assert.ok(m.score > 0.9 && Math.abs(m.x - 34) < 0.7 && Math.abs(m.y - 28) < 0.7);
});

test('TimelineEngine between-clip transitions, split transition reset & Apply to All', () => {
  const proj = createEmptyProject('TransTest', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const clipA = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  clipA.startFrame = 0;
  clipA.endFrame = 90;
  clipA.transitions = { inType: 'fadeBlack', inFrames: 12, outType: 'zoomIn', outFrames: 10 };
  TimelineEngine.addLayer(proj, clipA);

  // Split at F45: left keeps inType=fadeBlack and resets outType=none; right resets inType=none and keeps outType=zoomIn
  const clipB = TimelineEngine.splitClipAtFrame(proj, clipA.id, 45);
  assert.ok(clipB);
  assert.equal(clipA.transitions.inType, 'fadeBlack');
  assert.equal(clipA.transitions.outType, 'none');
  assert.equal(clipB.transitions.inType, 'none');
  assert.equal(clipB.transitions.outType, 'zoomIn');

  // Add a 3rd sequential clip C [90..150]
  const clipC = TimelineEngine.createShapeLayer(proj, 'circle', 90);
  clipC.startFrame = 90;
  clipC.endFrame = 150;
  TimelineEngine.addLayer(proj, clipC);

  const junctions = TimelineEngine.findTransitionJunctions(proj);
  assert.equal(junctions.length, 2);
  assert.equal(junctions[0].leftId, clipA.id);
  assert.equal(junctions[0].rightId, clipB.id);
  assert.equal(junctions[1].leftId, clipB.id);
  assert.equal(junctions[1].rightId, clipC.id);

  const ok = TimelineEngine.applyTransitionBetweenClips(proj, clipA.id, clipB.id, 'crossfade', 24);
  assert.equal(ok, true);
  assert.equal(clipA.transitions.outType, 'crossfade');
  assert.equal(clipB.transitions.inType, 'crossfade');
  assert.equal(clipA.transitions.outFrames, 12);
  assert.equal(clipB.transitions.inFrames, 12);

  const countAll = TimelineEngine.applyTransitionToAllJunctions(proj, 'slideLeft', 20);
  assert.equal(countAll, 2);
  assert.equal(clipB.transitions.outType, 'slideLeft');
  assert.equal(clipC.transitions.inType, 'slideLeft');

  // Catalog sanity
  assert.ok(TRANSITION_PRESETS.length >= 15);
  assert.ok(TRANSITION_CATEGORIES.length >= 4);
  const ids = new Set(TRANSITION_PRESETS.map((t) => t.id));
  assert.equal(ids.size, TRANSITION_PRESETS.length);
  assert.ok(TRANSITION_PRESETS.every((t) => Boolean(t.animClass)));
});

import {
  computeMinPxPerFrame,
  computeRulerLodSpec,
  computeDynamicRulerTicks,
  formatRulerLabel,
  formatDurationShort,
  formatSignedDurationDelta,
  getClipStatusBadges,
  isSnapActive,
  computeEdgeAutoScrollDelta,
  resolveMainTrackThumbSrc,
  cloneKeyframesMap,
  TimelineView
} from '../src/main/assets/www/js/ui/timelineView.js';

test('ExportEngine effective trimmed duration & even dimensions', () => {
  const proj = createEmptyProject('ExpTest', { width: 1080, height: 1920, fps: 30, durationSec: 12 });
  const clip = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  clip.startFrame = 0;
  clip.endFrame = 120; // 4.0s content inside 12.0s timeline
  TimelineEngine.addLayer(proj, clip);

  const exporter = new ExportEngine(null, null);
  assert.equal(exporter.getEffectiveDurationFrames(proj, true), 120);
  assert.equal(exporter.getEffectiveDurationFrames(proj, false), 360);

  const dims = exporter.computeOutputDimensions(proj, '1080p');
  assert.equal(dims.width, 1080);
  assert.equal(dims.height, 1920);
  assert.equal(dims.width % 2, 0);
  assert.equal(dims.height % 2, 0);
});

test('TimelineEngine findTransitionJunctions detects main clip seams across overlapping PiP/stickers', () => {
  const proj = createEmptyProject('OverlaySeam', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const clipA = TimelineEngine.createMediaLayer(proj, { id: 'v1', name: 'A', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 0);
  clipA.startFrame = 0;
  clipA.endFrame = 90;

  const stickerC = TimelineEngine.createMediaLayer(proj, { id: 'img1', name: 'Sticker', type: 'image', width: 200, height: 200, durationMs: 2000 }, 20);
  stickerC.startFrame = 20;
  stickerC.endFrame = 70;

  const pipD = TimelineEngine.createMediaLayer(proj, { id: 'img2', name: 'PiP', type: 'image', width: 300, height: 300, durationMs: 4000 }, 15);
  pipD.startFrame = 15;
  pipD.endFrame = 120;

  const clipB = TimelineEngine.createMediaLayer(proj, { id: 'v2', name: 'B', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 90);
  clipB.startFrame = 90;
  clipB.endFrame = 180;

  TimelineEngine.addLayer(proj, clipA);
  TimelineEngine.addLayer(proj, stickerC);
  TimelineEngine.addLayer(proj, pipD);
  TimelineEngine.addLayer(proj, clipB);

  const junctions = TimelineEngine.findTransitionJunctions(proj);
  assert.ok(junctions.some((j) => j.leftId === clipA.id && j.rightId === clipB.id && j.seamFrame === 90));
});

test('TimelineEngine detachAudioFromVideo preserves audio FX, speedCurve, reversed & volume keyframes', () => {
  const proj = createEmptyProject('AudioDetach', { width: 1280, height: 720, fps: 30, durationSec: 6 });
  const vid = TimelineEngine.createMediaLayer(proj, { id: 'm1', name: 'Clip1', type: 'video', width: 1280, height: 720, durationMs: 4000 }, 10);
  vid.endFrame = 130;
  vid.speed = 1.5;
  vid.speedCurve = 'montage';
  vid.reversed = true;
  vid.mediaOffsetFrames = 12;
  vid.audioProps = {
    volume: 0.75,
    fadeInFrames: 10,
    fadeOutFrames: 15,
    muted: false,
    voiceEffect: 'deep',
    reduceNoise: true,
    normalize: true
  };
  KeyframeEngine.setKeyframe(vid, 'volume', 10, 0.2, 'linear');
  KeyframeEngine.setKeyframe(vid, 'volume', 100, 0.9, 'linear');
  TimelineEngine.addLayer(proj, vid);

  const detached = TimelineEngine.detachAudioFromVideo(proj, vid.id);
  assert.ok(detached);
  assert.equal(detached.type, 'audio');
  assert.equal(vid.audioProps.muted, true);
  assert.equal(detached.audioProps.muted, false);
  assert.equal(detached.audioProps.volume, 0.75);
  assert.equal(detached.audioProps.voiceEffect, 'deep');
  assert.equal(detached.audioProps.reduceNoise, true);
  assert.equal(detached.audioProps.normalize, true);
  assert.equal(detached.speedCurve, 'montage');
  assert.equal(detached.reversed, true);
  assert.equal(detached.mediaOffsetFrames, 12);
  assert.equal(detached.keyframes.volume.length, 2);
});

test('TimelineEngine replaceLayerMedia clears stale tracking/stabilizer & deleteLayer unpins children', () => {
  const proj = createEmptyProject('ReplacePin', { width: 1280, height: 720, fps: 30, durationSec: 6 });
  const vid = TimelineEngine.createMediaLayer(proj, { id: 'v1', name: 'Orig', type: 'video', width: 1280, height: 720, durationMs: 4000 }, 0);
  vid.reversed = true;
  vid.trackData = { sourceLayerId: vid.id, anchorFrame: 0, points: [{ frame: 0, x: 10, y: 20 }] };
  vid.stabilizer = { enabled: true, level: 'recommended', cropScale: 1.12, frames: [] };
  TimelineEngine.addLayer(proj, vid);

  const txt = TimelineEngine.createTextLayer(proj, 0);
  txt.pinnedSourceLayerId = vid.id;
  TimelineEngine.addLayer(proj, txt);

  const ok = TimelineEngine.replaceLayerMedia(proj, vid.id, {
    id: 'img_new',
    name: 'Photo',
    type: 'image',
    width: 800,
    height: 800,
    durationMs: 3000
  });
  assert.equal(ok, true);
  assert.equal(vid.type, 'image');
  assert.equal(vid.reversed, false);
  assert.equal(vid.trackData, null);
  assert.equal(vid.stabilizer, null);

  TimelineEngine.deleteLayer(proj, vid.id);
  assert.equal(txt.pinnedSourceLayerId, null);
});

test('TimelineEngine rippleDelete, freezeFrame, reverse split, speedCurve & copy/paste attributes', () => {
  const proj = createEmptyProject('OpsTest', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const c1 = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  c1.startFrame = 0; c1.endFrame = 60;
  c1.filterId = 'cinema';
  c1.filterIntensity = 0.8;
  c1.blendMode = 'screen';
  c1.fx.contrast = 1.25;
  c1.reversed = true;
  c1.speed = 2;
  c1.mediaOffsetFrames = 10;

  const c2 = TimelineEngine.createShapeLayer(proj, 'circle', 60);
  c2.startFrame = 60; c2.endFrame = 120;
  KeyframeEngine.setKeyframe(c2, 'x', 60, 0, 'linear');
  KeyframeEngine.setKeyframe(c2, 'x', 120, 100, 'linear');

  TimelineEngine.addLayer(proj, c2);
  TimelineEngine.addLayer(proj, c1);

  // Attribute copy & paste
  const attrs = TimelineEngine.copyAttributesFromLayer(c1);
  assert.equal(TimelineEngine.pasteAttributesToLayer(c2, attrs), true);
  assert.equal(c2.filterId, 'cinema');
  assert.equal(c2.blendMode, 'screen');
  assert.equal(c2.fx.contrast, 1.25);

  // Reversed split offset check: leftOffset gets end-side delta, rightOffset keeps origOffset
  const splitRight = TimelineEngine.splitClipAtFrame(proj, c1.id, 30);
  assert.ok(splitRight);
  assert.equal(splitRight.mediaOffsetFrames, 10);
  assert.equal(c1.mediaOffsetFrames, 10 + 30 * 2);

  // Ripple delete splitRight [30..60] shifts c2 [60..120] left by 30 frames (plus keyframes)
  assert.equal(TimelineEngine.rippleDeleteLayer(proj, splitRight.id), true);
  assert.equal(c2.startFrame, 30);
  assert.equal(c2.endFrame, 90);
  assert.equal(c2.keyframes.x[0].frame, 30);
  assert.equal(c2.keyframes.x[1].frame, 90);

  // Insert freeze frame inside c2 at frame 60 (30 frames long) shifts right half +30 frames
  const frozen = TimelineEngine.insertFreezeFrame(proj, c2.id, 60, { id: 'frz1', name: 'Frz' }, 30);
  assert.ok(frozen);
  assert.equal(frozen.startFrame, 60);
  assert.equal(frozen.endFrame, 90);
  assert.equal(c2.endFrame, 60);

  // Speed curve monotonic integral integration
  const curveClip = { startFrame: 0, endFrame: 60, speed: 1, speedCurve: 'montage' };
  const halfSrc = TimelineEngine.integrateSpeedCurveSourceFrames(curveClip, 30);
  const fullSrc = TimelineEngine.integrateSpeedCurveSourceFrames(curveClip, 60);
  assert.ok(halfSrc > 0 && fullSrc > halfSrc);
});

test('Dynamic 30fps Ruler LOD & Labels + CapCut Plain Lyrics Fallback', () => {
  // Overview (~34.5 px/s @ 30fps => tier 2: 5s major / 1s minor)
  const overview = computeRulerLodSpec(1.15, 30);
  assert.equal(overview.tier, 2);
  assert.equal(overview.majorFrames, 150);
  assert.equal(overview.minorFrames, 30);

  // Zoomed in (~90 px/s @ 30fps => tier 3: 1s major, 1s labels)
  const zoom1s = computeRulerLodSpec(3.0, 30);
  assert.equal(zoom1s.tier, 3);
  assert.equal(zoom1s.majorFrames, 30);

  // Deep frame-level zoom (~960 px/s @ 30fps => tier 7: 1f labels)
  const zoomFrame = computeRulerLodSpec(32.0, 30);
  assert.equal(zoomFrame.tier, 7);
  assert.equal(zoomFrame.labelFrames, 1);

  assert.equal(formatRulerLabel(0, 30), '0s');
  assert.equal(formatRulerLabel(150, 30), '5s');
  assert.equal(formatRulerLabel(1800, 30), '1m');
  assert.equal(formatRulerLabel(2730, 30), '1m31s');
  assert.equal(formatRulerLabel(45, 30), '+15f');

  // Plain lyric lines fallback
  const lyrics = parseSrtOrLyrics('Baris satu\n\nBaris dua', 30, 30, 2);
  assert.equal(lyrics.length, 2);
  assert.equal(lyrics[0].startFrame, 30);
  assert.equal(lyrics[0].endFrame, 90);
  assert.equal(lyrics[1].startFrame, 90);
  assert.equal(lyrics[1].endFrame, 150);
});

test('AudioEngine zero-volume silence and failed buffer cache behavior', async () => {
  const engine = new AudioEngine();
  const events = [];
  const mockGain = {
    setValueAtTime: (v, t) => events.push(['set', v, t]),
    linearRampToValueAtTime: (v, t) => events.push(['ramp', v, t])
  };
  // Zero volume with fadeOut should remain strictly 0 (not ramp up to 0.0001)
  engine._scheduleGainWithKeyframes(mockGain, { keyframes: {}, endFrame: 90 }, 0, 0, 0, 0, 30, 0.5, 0.5, 3.0, 3.0, 0, 3.0);
  assert.deepEqual(events, [['set', 0, 0]]);

  // Non-existing URL adds to failedIds and avoids repeated fetches until purged
  const missing = await engine.loadBuffer({ id: 'missing_1', url: '' });
  assert.equal(missing, null);
  engine.failedIds.add('bad_1');
  assert.equal(await engine.loadBuffer({ id: 'bad_1', url: 'https://example.invalid/bad.wav' }), null);
  engine.purgeMediaCache('bad_1');
  assert.equal(engine.failedIds.has('bad_1'), false);
});

test('AudioEngine sampleWaveformBins handles trim offset, reverse, speed & zoomed slice', () => {
  const engine = new AudioEngine();
  const sr = 1000;
  // 2.0 seconds audio: [0..1s] quiet 0.05, [1..2s] loud 0.90 pulse
  const ch0 = new Float32Array(sr * 2);
  for (let i = 0; i < sr; i++) ch0[i] = (i % 2 === 0 ? 0.05 : -0.05);
  for (let i = sr; i < sr * 2; i++) ch0[i] = (i % 2 === 0 ? 0.9 : -0.9);
  const mockBuf = {
    sampleRate: sr,
    duration: 2.0,
    numberOfChannels: 1,
    length: ch0.length,
    getChannelData: () => ch0
  };
  engine.buffers.set('aud_sync', mockBuf);

  // 1. Full 2s clip at 30fps (60 frames): first half quiet, second half loud
  const fullLayer = { startFrame: 0, endFrame: 60, mediaOffsetFrames: 0, speed: 1, speedCurve: 'none', reversed: false };
  const full = engine.sampleWaveformBins('aud_sync', fullLayer, 30, 0, 1, 20);
  assert.equal(full.hasBuffer, true);
  assert.ok(full.peaks[2] < 0.1 && full.peaks[17] > 0.8);

  // 2. Left-trimmed by 30 frames (1.0s offset): whole 1s clip is loud
  const trimmedLayer = { startFrame: 30, endFrame: 60, mediaOffsetFrames: 30, speed: 1, speedCurve: 'none', reversed: false };
  const trimmed = engine.sampleWaveformBins('aud_sync', trimmedLayer, 30, 0, 1, 20);
  assert.ok(trimmed.peaks[0] > 0.8 && trimmed.peaks[19] > 0.8);

  // 3. Reversed full 2s clip: loud part flips to the start!
  const revLayer = { startFrame: 0, endFrame: 60, mediaOffsetFrames: 0, speed: 1, speedCurve: 'none', reversed: true };
  const rev = engine.sampleWaveformBins('aud_sync', revLayer, 30, 0, 1, 20);
  assert.ok(rev.peaks[2] > 0.8 && rev.peaks[17] < 0.1);

  // 4. Zoomed slice [0.55..0.95] on full clip captures only the loud segment
  const zoomed = engine.sampleWaveformBins('aud_sync', fullLayer, 30, 0.55, 0.95, 20);
  assert.ok(zoomed.peaks.every((p) => p > 0.8));

  // 5. Speed 2x on 1s timeline clip traverses full 2s audio (first half quiet, second half loud)
  const fastLayer = { startFrame: 0, endFrame: 30, mediaOffsetFrames: 0, speed: 2, speedCurve: 'none', reversed: false };
  const fast = engine.sampleWaveformBins('aud_sync', fastLayer, 30, 0, 1, 20);
  assert.ok(fast.peaks[2] < 0.1 && fast.peaks[17] > 0.8);
});

test('ExportEngine supports 60fps bitrate scaling and file size estimation', () => {
  const proj = createEmptyProject('Exp60', { width: 1080, height: 1920, fps: 30, durationSec: 8 });
  const clip = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  clip.startFrame = 0;
  clip.endFrame = 120; // 4s active content
  TimelineEngine.addLayer(proj, clip);

  const exporter = new ExportEngine(null, null);
  const mbps30 = exporter.getBitrateMbps('high', '1080p', 30);
  const mbps60 = exporter.getBitrateMbps('high', '1080p', 60);
  assert.equal(mbps30, 12);
  assert.ok(mbps60 > mbps30 && mbps60 <= 40, `Expected 60fps Mbps in (12..40], got ${mbps60}`);

  const size30 = exporter.estimateFileSizeMb(proj, '1080p', 'high', true, true, 30);
  const size60 = exporter.estimateFileSizeMb(proj, '1080p', 'high', true, true, 60);
  assert.ok(size60 > size30, `Expected 60fps estimated MB (${size60}) > 30fps (${size30})`);
});

test('ColorMatchEngine analyzes pixel palettes, computes duration-weighted timeline average & adjusts new layer fx', () => {
  const makeSolidRgba = (r, g, b, pxCount = 16) => {
    const arr = new Uint8ClampedArray(pxCount * 4);
    for (let i = 0; i < pxCount; i++) {
      arr[i * 4] = r;
      arr[i * 4 + 1] = g;
      arr[i * 4 + 2] = b;
      arr[i * 4 + 3] = 255;
    }
    return arr;
  };

  // Warm bright sunset palette vs dark cool blue palette
  const warmPal = analyzeRgbaPalette(makeSolidRgba(235, 160, 75), 4, 4);
  const coolPal = analyzeRgbaPalette(makeSolidRgba(45, 70, 155), 4, 4);
  assert.ok(warmPal && coolPal);
  assert.ok(warmPal.warmth > 0.4, `Expected warm palette warmth > 0.4, got ${warmPal.warmth}`);
  assert.ok(coolPal.warmth < -0.2, `Expected cool palette warmth < -0.2, got ${coolPal.warmth}`);
  assert.ok(warmPal.meanLuma > coolPal.meanLuma);
  assert.ok(warmPal.swatches.length >= 1 && warmPal.swatches[0].hex.startsWith('#'));

  // Shape palette & grading awareness
  const shapePal = analyzeShapePalette({ fillColor: '#E07030', strokeColor: '#FFD166' });
  assert.ok(shapePal && shapePal.warmth > 0.3);
  const brightened = applyFxToPalette(coolPal, { exposure: 0.4, brightness: 0.2, contrast: 1.1 });
  assert.ok(brightened.meanLuma > coolPal.meanLuma);
  const warmed = applyFxToPalette(coolPal, { temperature: 0.5 });
  assert.ok(warmed.warmth > coolPal.warmth);

  // Project timeline with existing warm Main Track clip, ignored sticker/audio, and new cool clip
  const proj = createEmptyProject('ColorMatchProj', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const warmClip = TimelineEngine.createMediaLayer(proj, { id: 'm_warm', name: 'Sunset', type: 'image', width: 1080, height: 1920, durationMs: 4000 }, 0, { trackRole: 'main' });
  const coolNew = TimelineEngine.createMediaLayer(proj, { id: 'm_cool', name: 'BlueClip', type: 'image', width: 1080, height: 1920, durationMs: 3000 }, 120, { trackRole: 'main' });
  const stickerOverlay = TimelineEngine.createMediaLayer(proj, { id: 'stk_badge', name: 'Sticker', type: 'image', width: 200, height: 200, durationMs: 2000 }, 0, { trackRole: 'overlay' });
  const bgMusic = TimelineEngine.createMediaLayer(proj, { id: 'aud_1', name: 'BGM', type: 'audio', durationMs: 4000 }, 0);

  TimelineEngine.addToMainTrack(proj, warmClip);
  TimelineEngine.addToMainTrack(proj, coolNew);
  TimelineEngine.addLayer(proj, stickerOverlay);
  TimelineEngine.addLayer(proj, bgMusic);

  // Use a separate blue-tinted palette on sticker to confirm stk_ & target clip are excluded
  const paletteMap = new Map([
    ['m_warm', warmPal],
    ['m_cool', coolPal],
    ['stk_badge', coolPal]
  ]);

  const timelineAvg = computeTimelineAveragePalette(proj, paletteMap, { excludeLayerId: coolNew.id });
  assert.ok(timelineAvg);
  assert.equal(timelineAvg.layerCount, 1);
  assert.ok(timelineAvg.warmth > 0.4);

  const computed = computeColorMatchFx(coolPal, timelineAvg, 0.8);
  assert.ok(computed.temperature > 0.2, `Expected positive warmth temperature shift, got ${computed.temperature}`);
  assert.ok(computed.exposure > 0 || computed.brightness > 0);

  coolNew.fx.contrast = 1.1; // Pre-existing user base contrast should be preserved/multiplied
  assert.equal(applyColorMatchToLayer(coolNew, coolPal, timelineAvg, 0.8), true);
  assert.equal(coolNew.colorMatch.enabled, true);
  assert.ok(coolNew.fx.temperature > 0.2);

  // Adjusting match intensity scales adjustments smoothly
  const temp80 = coolNew.fx.temperature;
  assert.equal(setLayerColorMatchIntensity(coolNew, 0.4), true);
  assert.ok(coolNew.fx.temperature > 0 && coolNew.fx.temperature < temp80);

  // Toggling Color Match OFF restores baseFx; toggling ON re-applies
  assert.equal(toggleLayerColorMatch(coolNew, false), true);
  assert.equal(coolNew.fx.temperature, 0);
  assert.equal(coolNew.fx.contrast, 1.1);
  assert.equal(toggleLayerColorMatch(coolNew, true), true);
  assert.ok(coolNew.fx.temperature > 0);
});

test('CapCut-style Main Track magnetic timeline: append, Z-order, ripple delete/trim, reorder, split & role switch', () => {
  const proj = createEmptyProject('CapCutTL', { width: 1080, height: 1920, fps: 30, durationSec: 15 });
  assert.equal(proj.settings.rippleMode, true);
  assert.equal(proj.settings.autoColorMatch, true);

  const m1 = TimelineEngine.createMediaLayer(proj, { id: 'v1', name: 'Clip 1', type: 'video', width: 1080, height: 1920, durationMs: 2000 }, 0); // 60f
  const m2 = TimelineEngine.createMediaLayer(proj, { id: 'v2', name: 'Clip 2', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 0); // 90f
  const m3 = TimelineEngine.createMediaLayer(proj, { id: 'v3', name: 'Clip 3', type: 'image', width: 1080, height: 1920, durationMs: 1000 }, 0); // 30f

  TimelineEngine.addToMainTrack(proj, m1);
  TimelineEngine.addToMainTrack(proj, m2);
  TimelineEngine.addToMainTrack(proj, m3);

  // Add independent Overlay (PiP) + Audio track
  const pip = TimelineEngine.createMediaLayer(proj, { id: 'p1', name: 'PiP', type: 'image', width: 400, height: 400, durationMs: 2000 }, 30, { trackRole: 'overlay' });
  TimelineEngine.addLayer(proj, pip);
  const audio = TimelineEngine.createMediaLayer(proj, { id: 'a1', name: 'BGM', type: 'audio', durationMs: 4000 }, 15);
  TimelineEngine.addLayer(proj, audio);
  TimelineEngine.normalizeTrackZOrder(proj);

  // Verify zero-gap contiguous placement: m1 [0..60], m2 [60..150], m3 [150..180]
  assert.equal(m1.startFrame, 0); assert.equal(m1.endFrame, 60);
  assert.equal(m2.startFrame, 60); assert.equal(m2.endFrame, 150);
  assert.equal(m3.startFrame, 150); assert.equal(m3.endFrame, 180);

  // Z-order: Overlay sits above Main Track, Audio sits below Main Track
  const pipIdx = proj.layers.indexOf(pip);
  const m1Idx = proj.layers.indexOf(m1);
  const audIdx = proj.layers.indexOf(audio);
  assert.ok(pipIdx < m1Idx && m1Idx < audIdx, `Expected overlay(${pipIdx}) < main(${m1Idx}) < audio(${audIdx})`);

  // Keyframe on m3 shifts along with m3 during magnetic trim/delete
  KeyframeEngine.setKeyframe(m3, 'x', 160, 50, 'linear');

  // Magnetic right-edge trim of m1 from 60 -> 90 ripples m2 [90..180] and m3 [180..210] (+30f)
  TimelineEngine.trimMainOrClip(proj, m1.id, 'right', 90, false, 0);
  assert.equal(m1.endFrame, 90);
  assert.equal(m2.startFrame, 90); assert.equal(m2.endFrame, 180);
  assert.equal(m3.startFrame, 180); assert.equal(m3.endFrame, 210);
  assert.equal(m3.keyframes.x[0].frame, 190);
  assert.equal(pip.startFrame, 30); // Overlay stays pinned independently!

  // Horizontal drag-to-reorder: drag m3 past m1's center toward frame 5 => order becomes [m3, m1, m2]
  assert.equal(TimelineEngine.reorderMainTrackClipByFrame(proj, m3.id, 5), true);
  assert.deepEqual(TimelineEngine.getMainTrackClips(proj).map((c) => c.id), [m3.id, m1.id, m2.id]);
  assert.equal(m3.startFrame, 0); assert.equal(m3.endFrame, 30);
  assert.equal(m1.startFrame, 30); assert.equal(m1.endFrame, 120);
  assert.equal(m2.startFrame, 120); assert.equal(m2.endFrame, 210);

  // Split m1 [30..120] at 75 => right half inherits trackRole: 'main', and Main Track stays separated from PiP seams
  const m1Right = TimelineEngine.splitClipAtFrame(proj, m1.id, 75);
  assert.ok(m1Right);
  assert.equal(m1Right.trackRole, 'main');
  const junctions = TimelineEngine.findTransitionJunctions(proj);
  assert.ok(junctions.some((j) => j.leftId === m1.id && j.rightId === m1Right.id && j.seamFrame === 75));
  assert.ok(!junctions.some((j) => j.leftId === pip.id || j.rightId === pip.id));

  // Switch m1Right from Main Track -> Overlay closes its gap magnetically without shifting PiP
  assert.equal(TimelineEngine.switchLayerTrackRole(proj, m1Right.id, 'overlay'), true);
  assert.equal(m1Right.trackRole, 'overlay');
  assert.deepEqual(TimelineEngine.getMainTrackClips(proj).map((c) => c.id), [m3.id, m1.id, m2.id]);
  assert.equal(m2.startFrame, 75); assert.equal(m2.endFrame, 165);

  // Switch m1Right back Overlay -> Main Track appends it cleanly to end [165..210]
  assert.equal(TimelineEngine.switchLayerTrackRole(proj, m1Right.id, 'main'), true);
  assert.equal(m1Right.trackRole, 'main');
  assert.equal(m1Right.startFrame, 165); assert.equal(m1Right.endFrame, 210);

  // Magnetic delete of m1 closes gap for m2 [30..120] and m1Right [120..165]
  assert.equal(TimelineEngine.deleteMainOrLayer(proj, m1.id), true);
  assert.equal(m2.startFrame, 30); assert.equal(m2.endFrame, 120);
  assert.equal(m1Right.startFrame, 120); assert.equal(m1Right.endFrame, 165);

  // Turning rippleMode OFF allows deleting m2 while leaving an intentional gap [30..120]
  proj.settings.rippleMode = false;
  assert.equal(TimelineEngine.deleteMainOrLayer(proj, m2.id), true);
  assert.equal(m1Right.startFrame, 120);
  // Closing gaps via reflowMainTrack packs remaining clips [m3: 0..30, m1Right: 30..75]
  TimelineEngine.reflowMainTrack(proj, 0);
  assert.equal(m1Right.startFrame, 30); assert.equal(m1Right.endFrame, 75);
});

test('Timeline items extend beyond duration, trim/delete split Left & Right at playhead, and 2D drag & drop across tracks', () => {
  const proj = createEmptyProject('ExtendDrop', { width: 1080, height: 1920, fps: 30, durationSec: 5 }); // 150f initial
  const v1 = TimelineEngine.createMediaLayer(proj, { id: 'vid1', name: 'V1', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 0); // 90f
  const txt = TimelineEngine.createTextLayer(proj, 15); // [15..105]
  const aud = TimelineEngine.createMediaLayer(proj, { id: 'aud1', name: 'Music', type: 'audio', durationMs: 2000 }, 0); // [0..60]
  const ovl = TimelineEngine.createMediaLayer(proj, { id: 'ovl1', name: 'PiP', type: 'image', width: 400, height: 400, durationMs: 2000 }, 20, { trackRole: 'overlay' });

  TimelineEngine.addToMainTrack(proj, v1);
  TimelineEngine.addLayer(proj, txt);
  TimelineEngine.addLayer(proj, aud);
  TimelineEngine.addLayer(proj, ovl);
  TimelineEngine.normalizeTrackZOrder(proj);

  // 1. Extending any item type past project duration expands durationFrames smoothly
  TimelineEngine.trimMainOrClip(proj, txt.id, 'right', 210, false, 0);
  assert.equal(txt.endFrame, 210);
  assert.ok(proj.durationFrames >= 210);
  TimelineEngine.trimMainOrClip(proj, aud.id, 'right', 240, false, 0);
  assert.equal(aud.endFrame, 240);
  assert.ok(proj.durationFrames >= 240);

  // 2. Delete Left inside clip trims head, preserves mediaOffsetFrames & boundary keyframe, ripples Main Track
  const v2 = TimelineEngine.createMediaLayer(proj, { id: 'vid2', name: 'V2', type: 'video', width: 1080, height: 1920, durationMs: 2000 }, 0); // 60f -> [90..150]
  TimelineEngine.addToMainTrack(proj, v2);
  KeyframeEngine.setKeyframe(v1, 'x', 0, 10, 'linear');
  KeyframeEngine.setKeyframe(v1, 'x', 90, 100, 'linear');
  const trimLeftRes = TimelineEngine.trimDeleteSideAtPlayhead(proj, v1.id, 'left', 30);
  assert.ok(trimLeftRes && trimLeftRes.action === 'trimmed_left');
  assert.equal(v1.mediaOffsetFrames, 30);
  assert.equal(v1.startFrame, 0); // Reflowed flush to 0 on Magnetic Main Track
  assert.equal(v1.endFrame, 60);
  assert.equal(v2.startFrame, 60);
  assert.equal(v1.keyframes.x[0].frame, 0);

  // 3. Delete Right inside text clip trims tail cleanly
  const trimRightRes = TimelineEngine.trimDeleteSideAtPlayhead(proj, txt.id, 'right', 120);
  assert.ok(trimRightRes && trimRightRes.action === 'trimmed_right');
  assert.equal(txt.endFrame, 120);

  // 4. Split v2 [60..120] at 90, then Del Left at seam deletes left piece (v2) and keeps right piece flush
  const v2Right = TimelineEngine.splitClipAtFrame(proj, v2.id, 90);
  assert.ok(v2Right);
  const delSeamLeft = TimelineEngine.trimDeleteSideAtPlayhead(proj, v2Right.id, 'left', 90);
  assert.ok(delSeamLeft && delSeamLeft.action === 'deleted_left');
  assert.equal(proj.layers.some((l) => l.id === v2.id), false);
  assert.equal(v2Right.startFrame, 60);
  assert.equal(v2Right.endFrame, 90);

  // 5. Split text [15..120] at 60, then Del Right at seam deletes right piece (txtRight) cleanly
  const txtRight = TimelineEngine.splitClipAtFrame(proj, txt.id, 60);
  assert.ok(txtRight);
  const delSeamRight = TimelineEngine.trimDeleteSideAtPlayhead(proj, txtRight.id, 'right', 60);
  assert.ok(delSeamRight && delSeamRight.action === 'deleted_right');
  assert.equal(proj.layers.some((l) => l.id === txtRight.id), false);
  assert.equal(txt.endFrame, 60);

  // 6. 2D Drag & Drop: drag Overlay (ovl) onto Main Track at slot 0 (before v1), then drag v2Right to Overlay
  assert.equal(
    TimelineEngine.dropLayerInTimeline(proj, ovl.id, { targetRole: 'main', targetStartFrame: 0, dragCenterFrame: 5 }),
    true
  );
  assert.equal(ovl.trackRole, 'main');
  assert.deepEqual(TimelineEngine.getMainTrackClips(proj).map((c) => c.id), [ovl.id, v1.id, v2Right.id]);
  assert.equal(
    TimelineEngine.dropLayerInTimeline(proj, v2Right.id, { targetRole: 'overlay', targetStartFrame: 45 }),
    true
  );
  assert.equal(v2Right.trackRole, 'overlay');
  assert.equal(v2Right.startFrame, 45);
});

test('Clip anatomy badges, duration delta formatting (+00:02.3), and left/right corner duration extension', () => {
  assert.equal(formatDurationShort(69, 30), '00:02.3');
  assert.equal(formatSignedDurationDelta(69, 30), '+00:02.3');
  assert.equal(formatSignedDurationDelta(-36, 30), '-00:01.2');

  const proj = createEmptyProject('BadgeTest', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const clip = TimelineEngine.createMediaLayer(proj, { id: 'v1', name: 'Hero', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 30);
  clip.speed = 2.0;
  clip.vfx.type = 'glitch';
  clip.reversed = true;
  clip.audioProps.muted = true;
  KeyframeEngine.setKeyframe(clip, 'x', 45, 120, 'linear');
  TimelineEngine.addLayer(proj, clip);

  const badges = getClipStatusBadges(clip);
  const kinds = badges.map((b) => b.kind);
  assert.ok(kinds.includes('speed'));
  assert.equal(badges.find((b) => b.kind === 'speed').text, '×2');
  assert.ok(kinds.includes('fx'));
  assert.ok(kinds.includes('keyframe'));
  assert.ok(kinds.includes('mute'));
  assert.ok(kinds.includes('reverse'));

  // Left-corner drag left extends overlay clip startFrame from 30 -> 10 (+20f duration)
  TimelineEngine.trimMainOrClip(proj, clip.id, 'left', 10, false, 0);
  assert.equal(clip.startFrame, 10);
  assert.equal(clip.endFrame - clip.startFrame, 110);

  // Right-corner drag right extends endFrame from 120 -> 189 (+69f = +00:02.3)
  TimelineEngine.trimMainOrClip(proj, clip.id, 'right', 189, false, 0);
  assert.equal(clip.endFrame, 189);
  assert.equal(clip.endFrame - clip.startFrame, 179);

  // Magnetic Main Track clip at frame 0 can also extend via left-corner drag left
  const mainClip = TimelineEngine.createMediaLayer(proj, { id: 'v2', name: 'Main1', type: 'video', width: 1080, height: 1920, durationMs: 2000 }, 0);
  TimelineEngine.addToMainTrack(proj, mainClip);
  TimelineEngine.trimMainOrClip(proj, mainClip.id, 'left', -30, false, 0);
  assert.equal(mainClip.startFrame, 0);
  assert.equal(mainClip.endFrame, 90);
});

test('Adaptive dynamic ruler ticks keep clean label & minor tick spacing across zoom levels', () => {
  for (const fps of [30, 60]) {
    for (const px of [0.25, 1.15, 2.0, 5.0, 32.0]) {
      const spec = computeDynamicRulerTicks(px, fps);
      assert.ok(spec.labelFrames >= 1);
      assert.ok(spec.minorFrames >= 1 && spec.minorFrames <= spec.labelFrames);
      assert.ok(spec.majorFrames >= spec.labelFrames);
      const minExpectedPx = spec.labelFrames < fps ? 42 : 48;
      if (spec.labelFrames < fps * 600) {
        assert.ok(spec.labelFrames * px >= minExpectedPx, `Expected label spacing >= ${minExpectedPx}px at px=${px}, fps=${fps}, got ${spec.labelFrames * px}`);
      }
      if (spec.minorFrames < spec.labelFrames) {
        assert.ok(spec.minorFrames * px >= 8, `Expected minor tick spacing >= 8px, got ${spec.minorFrames * px}`);
      }
    }
  }
  const zoomedOut = computeDynamicRulerTicks(0.25, 30);
  const zoomedIn = computeDynamicRulerTicks(32.0, 30);
  assert.ok(zoomedOut.labelFrames > zoomedIn.labelFrames);
  assert.equal(zoomedIn.showSubFrames, true);
  assert.equal(zoomedOut.showSubFrames, false);
});

test('Per-track lock/hide/mute/compact state, Main Track compact persistence, and Adjustment Layer Z-order/FX rules', () => {
  const proj = createEmptyProject('StackAdjustTest', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  assert.equal(proj.settings.mainTrackCompact, false);

  const m1 = TimelineEngine.createMediaLayer(proj, { id: 'm1', name: 'MainClip', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 0);
  TimelineEngine.addToMainTrack(proj, m1);

  const aud = TimelineEngine.createMediaLayer(proj, { id: 'a1', name: 'BGM', type: 'audio', durationMs: 4000 }, 0);
  TimelineEngine.addLayer(proj, aud);

  const pip = TimelineEngine.createMediaLayer(proj, { id: 'p1', name: 'PiP', type: 'image', width: 400, height: 400, durationMs: 2000 }, 15, { trackRole: 'overlay' });
  TimelineEngine.addLayer(proj, pip);

  const adj = TimelineEngine.createAdjustmentLayer(proj, 10);
  adj.fx.filterPreset = 'vintage';
  adj.fx.contrast = 1.35;
  TimelineEngine.addLayer(proj, adj);

  TimelineEngine.normalizeTrackZOrder(proj);

  // Adjustment & overlay tracks sit above Main Track in project.layers, while audio sits below Main Track
  const adjIdx = proj.layers.findIndex((l) => l.id === adj.id);
  const pipIdx = proj.layers.findIndex((l) => l.id === pip.id);
  const mainIdx = proj.layers.findIndex((l) => l.id === m1.id);
  const audIdx = proj.layers.findIndex((l) => l.id === aud.id);
  assert.ok(adjIdx < mainIdx, 'Adjustment layer should appear above main track');
  assert.ok(pipIdx < mainIdx, 'Overlay PiP should appear above main track');
  assert.ok(mainIdx < audIdx, 'Audio track should appear below main track');

  // Toggle compact height, lock, visibility, and mute flags + serialize/deserialize roundtrip
  adj.trackCompact = true;
  pip.locked = true;
  pip.visible = false;
  aud.audioProps.muted = true;
  proj.settings.mainTrackCompact = true;

  const restored = deserializeProject(JSON.parse(JSON.stringify(proj)));
  assert.equal(restored.settings.mainTrackCompact, true);
  assert.equal(restored.layers.find((l) => l.id === adj.id).trackCompact, true);
  assert.equal(restored.layers.find((l) => l.id === pip.id).locked, true);
  assert.equal(restored.layers.find((l) => l.id === pip.id).visible, false);
  assert.equal(restored.layers.find((l) => l.id === aud.id).audioProps.muted, true);

  // Split & trim works cleanly on Adjustment Layer
  const adjRight = TimelineEngine.splitClipAtFrame(restored, adj.id, 45);
  assert.ok(adjRight);
  assert.equal(adjRight.type, 'adjustment');
  assert.equal(adjRight.startFrame, 45);
  TimelineEngine.trimMainOrClip(restored, adjRight.id, 'right', 150, false, 0);
  assert.equal(adjRight.endFrame, 150);

  // Bulk applyFilterAndAdjustToAll updates visual clips but preserves adjustment layers' independent FX
  const srcClip = restored.layers.find((l) => l.id === m1.id);
  srcClip.fx.brightness = 0.25;
  srcClip.fx.filterPreset = 'cool';
  TimelineEngine.applyFilterAndAdjustToAll(restored, srcClip);
  assert.equal(restored.layers.find((l) => l.id === pip.id).fx.brightness, 0.25);
  assert.equal(restored.layers.find((l) => l.id === adj.id).fx.filterPreset, 'vintage');
  assert.equal(restored.layers.find((l) => l.id === adj.id).fx.contrast, 1.35);
});

test('Timeline snapping (move & trim) attaches to clip edges, playhead, markers & beat markers, with magnet/modifier bypass and edge auto-scroll', () => {
  const proj = createEmptyProject('SnapAutoScroll', { width: 1080, height: 1920, fps: 30, durationSec: 12 });
  assert.equal(isSnapActive(proj, false), true);
  assert.equal(isSnapActive(proj, true), false);

  // Add reference clip [60..120], timeline marker @ 180, beat marker @ 240, moving overlay clip [0..30]
  const refClip = TimelineEngine.createShapeLayer(proj, 'rectangle', 60);
  refClip.startFrame = 60;
  refClip.endFrame = 120;
  TimelineEngine.addLayer(proj, refClip);

  const movClip = TimelineEngine.createShapeLayer(proj, 'circle', 0);
  movClip.startFrame = 0;
  movClip.endFrame = 30;
  TimelineEngine.addLayer(proj, movClip);

  assert.equal(TimelineEngine.toggleTimelineMarker(proj, 180, 'Hook'), true);
  assert.equal(TimelineEngine.toggleBeatMarker(proj, 240), true);
  assert.equal(proj.markers.length, 1);
  assert.equal(proj.markers[0].frame, 180);

  // Serialization preserves markers cleanly
  const rehydrated = deserializeProject(JSON.parse(JSON.stringify(proj)));
  assert.equal(rehydrated.markers.length, 1);
  assert.equal(rehydrated.markers[0].frame, 180);

  // 1. Move clip start snaps to another clip's endEdge (120)
  const snapClipEnd = TimelineEngine.moveClip(rehydrated, movClip.id, 118, true, 15, 4);
  assert.equal(snapClipEnd.startFrame, 120);
  assert.equal(snapClipEnd.snapInfo.kind, 'row-sibling');

  // 2. Move clip tail snaps to another clip's startEdge (60 -> movClip becomes [30..60])
  const snapClipStartViaTail = TimelineEngine.moveClip(rehydrated, movClip.id, 32, true, 15, 4);
  assert.equal(snapClipStartViaTail.startFrame, 30);
  assert.equal(snapClipStartViaTail.endFrame, 60);
  assert.equal(snapClipStartViaTail.snapInfo.kind, 'row-sibling');

  // 3. Move clip snaps to Playhead (F150)
  const snapPlayhead = TimelineEngine.moveClip(rehydrated, movClip.id, 148, true, 150, 4);
  assert.equal(snapPlayhead.startFrame, 150);
  assert.equal(snapPlayhead.snapInfo.kind, 'playhead');

  // 4. Move clip snaps to Timeline Marker (F180)
  const snapMarker = TimelineEngine.moveClip(rehydrated, movClip.id, 183, true, 0, 4);
  assert.equal(snapMarker.startFrame, 180);
  assert.equal(snapMarker.snapInfo.kind, 'marker');

  // 5. Move clip snaps to Beat Marker (F240)
  const snapBeat = TimelineEngine.moveClip(rehydrated, movClip.id, 237, true, 0, 4);
  assert.equal(snapBeat.startFrame, 240);
  assert.equal(snapBeat.snapInfo.kind, 'beat');

  // 6. Trimming right & left edges snap to clip edges, markers, beats, and playhead
  const mov = rehydrated.layers.find((l) => l.id === movClip.id);
  TimelineEngine.moveClip(rehydrated, mov.id, 130, false, 0, 4); // [130..160]
  const trimRightToMarker = TimelineEngine.trimMainOrClip(rehydrated, mov.id, 'right', 178, true, 0, 4);
  assert.equal(mov.endFrame, 180);
  assert.equal(trimRightToMarker.snapInfo.kind, 'marker');

  const trimRightToBeat = TimelineEngine.trimMainOrClip(rehydrated, mov.id, 'right', 243, true, 0, 4);
  assert.equal(mov.endFrame, 240);
  assert.equal(trimRightToBeat.snapInfo.kind, 'beat');

  const trimLeftToClipEdge = TimelineEngine.trimMainOrClip(rehydrated, mov.id, 'left', 122, true, 0, 4);
  assert.equal(mov.startFrame, 120);
  assert.equal(trimLeftToClipEdge.snapInfo.kind, 'row-sibling');

  const trimLeftToPlayhead = TimelineEngine.trimMainOrClip(rehydrated, mov.id, 'left', 148, true, 150, 4);
  assert.equal(mov.startFrame, 150);
  assert.equal(trimLeftToPlayhead.snapInfo.kind, 'playhead');

  // 7. Global toggle OFF or Modifier held disables snapping temporarily
  rehydrated.settings.snapToTimeline = false;
  assert.equal(isSnapActive(rehydrated, false), false);
  TimelineEngine.moveClip(rehydrated, mov.id, 178, isSnapActive(rehydrated, false), 0, 4);
  assert.equal(mov.startFrame, 178);

  rehydrated.settings.snapToTimeline = true;
  assert.equal(isSnapActive(rehydrated, true), false);
  TimelineEngine.trimMainOrClip(rehydrated, mov.id, 'right', 238, isSnapActive(rehydrated, true), 0, 4);
  assert.equal(mov.endFrame, 238);

  // 8. Edge auto-scroll velocity calculation for left/right drag edges
  assert.equal(computeEdgeAutoScrollDelta(250, 100, 460, 0), 0); // Safe center
  assert.equal(computeEdgeAutoScrollDelta(105, 100, 460, 0), 0); // Left edge but scrollLeft is 0
  assert.ok(computeEdgeAutoScrollDelta(105, 100, 460, 80) < 0); // Left edge scrolls backward
  assert.equal(computeEdgeAutoScrollDelta(105, 100, 460, 3), -3); // Clamped to remaining scrollLeft
  assert.ok(computeEdgeAutoScrollDelta(455, 100, 460, 40) > 0); // Right edge scrolls forward
});

test('Per-property keyframe lanes (position, scale, rotation, opacity, volume, color), individual move/delete/easing, and combinable In/Out presets', () => {
  // 1. Hex normalization & RGB color interpolation
  assert.equal(normalizeHexColor('#f0a'), '#ff00aa');
  assert.equal(normalizeHexColor('invalid', '#123456'), '#123456');
  assert.equal(lerpColorHex('#000000', '#ffffff', 0.5), '#808080');

  // Verify all 6 requested property lane groups exist
  assert.deepEqual(
    KEYFRAME_LANE_GROUPS.map((g) => g.key),
    ['position', 'scale', 'rotation', 'opacity', 'volume', 'color']
  );

  const proj = createEmptyProject('KfLanes', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0); // [0..90]
  textLayer.endFrame = 90;
  const audioLayer = TimelineEngine.createMediaLayer(proj, { id: 'a1', name: 'Music', type: 'audio', durationMs: 3000 }, 0);
  const adjLayer = TimelineEngine.createAdjustmentLayer(proj, 0);
  const videoLayer = TimelineEngine.createMediaLayer(proj, { id: 'v1', name: 'Clip', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 0);

  // 2. Visible keyframe lanes adapt by track type
  assert.deepEqual(KeyframeEngine.getVisibleKeyframeLanes(audioLayer).map((g) => g.key), ['volume']);
  assert.deepEqual(KeyframeEngine.getVisibleKeyframeLanes(adjLayer).map((g) => g.key), ['opacity', 'color']);
  assert.deepEqual(
    KeyframeEngine.getVisibleKeyframeLanes(videoLayer).map((g) => g.key),
    ['position', 'scale', 'rotation', 'opacity', 'volume', 'color']
  );

  // 3. Color keyframing linear vs easeInOut interpolation
  KeyframeEngine.setKeyframe(textLayer, 'color', 0, '#ff0000', 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'color', 30, '#0000ff', 'easeInOut');
  assert.equal(KeyframeEngine.getColorAtFrame(textLayer, 15, '#ffffff'), '#800080');
  assert.equal(KeyframeEngine.getValueAtFrame(textLayer, 'color', 30, '#ffffff'), '#0000ff');

  // 4. Moving one property lane diamond ONLY shifts that property group, keeping sibling properties at same frame intact
  KeyframeEngine.setKeyframe(videoLayer, 'x', 20, 100, 'linear');
  KeyframeEngine.setKeyframe(videoLayer, 'y', 20, -40, 'linear');
  KeyframeEngine.setKeyframe(videoLayer, 'opacity', 20, 0.5, 'easeOut');
  KeyframeEngine.setKeyframe(videoLayer, 'opacity', 60, 1.0, 'linear');

  const movedPos = KeyframeEngine.movePropGroupKeyframe(videoLayer, ['x', 'y', 'z'], 20, 45);
  assert.equal(movedPos, true);
  assert.equal(videoLayer.keyframes.x[0].frame, 45);
  assert.equal(videoLayer.keyframes.y[0].frame, 45);
  assert.equal(videoLayer.keyframes.opacity[0].frame, 20); // Opacity stayed at F20!

  // 5. Easing switching & 1-by-1 deletion per property group
  assert.equal(KeyframeEngine.setPropGroupEasing(videoLayer, ['opacity'], 20, 'linear'), true);
  assert.equal(videoLayer.keyframes.opacity[0].easing, 'linear');
  assert.equal(KeyframeEngine.removePropGroupKeyframe(videoLayer, ['opacity'], 20), true);
  assert.equal(videoLayer.keyframes.opacity.length, 1);
  assert.equal(videoLayer.keyframes.opacity[0].frame, 60);

  // Toggle lane keyframe at playhead (adds then removes cleanly)
  const togAdd = KeyframeEngine.togglePropLaneKeyframeAtFrame(audioLayer, 'volume', 35, 'easeInOut');
  assert.equal(togAdd.added, true);
  assert.equal(audioLayer.keyframes.volume.length, 1);
  const togDel = KeyframeEngine.togglePropLaneKeyframeAtFrame(audioLayer, 'volume', 35, 'easeInOut');
  assert.equal(togDel.added, false);
  assert.equal(audioLayer.keyframes.volume.length, 0);

  // 6. Presets = ready-to-use keyframes: In + Out presets combine cleanly and stay individually editable/deletable
  KeyframeEngine.applyPreset(textLayer, 'fadeIn', proj.width, proj.height, 20);
  KeyframeEngine.applyPreset(textLayer, 'slideOutRight', proj.width, proj.height, 20);
  assert.equal(textLayer.presetInId, 'fadeIn');
  assert.equal(textLayer.presetOutId, 'slideOutRight');
  assert.deepEqual(textLayer.keyframes.opacity.map(k => k.presetTag), ['in','in','out','out','out']);
  assert.equal(textLayer.keyframes.x.length, 2); // F70=base, F90=+width*0.65
  assert.equal(textLayer.keyframes.opacity[0].presetTag, 'in');
  assert.equal(textLayer.keyframes.x[0].presetTag, 'out');

  // Preset keyframes can be moved/deleted individually on timeline lanes
  assert.equal(KeyframeEngine.movePropGroupKeyframe(textLayer, ['x', 'y', 'z'], 70, 65), true);
  assert.equal(textLayer.keyframes.x[0].frame, 65);
  assert.equal(KeyframeEngine.removePropGroupKeyframe(textLayer, ['opacity'], 0), true);
  assert.equal(textLayer.keyframes.opacity.length, 4);

  // Clearing In preset removes only remaining 'in' keyframes, preserving Out preset ('slideOutRight')
  KeyframeEngine.clearPresetCategory(textLayer, 'in');
  assert.equal(textLayer.presetInId, null);
  assert.deepEqual(textLayer.keyframes.opacity.map(k => k.presetTag), ['out','out','out']);
  assert.equal(textLayer.keyframes.opacity.at(-1).value, 0);
  assert.equal(textLayer.presetOutId, 'slideOutRight');
  assert.equal(textLayer.keyframes.x.length, 2);
});

test('Stacked VFX + Adjustment Layer badges, custom speed curves, multi-select clipboard, cut points/markers, symmetric transitions, and auto-reframe', () => {
  const proj = createEmptyProject('CapCutAudit', { width: 1080, height: 1920, fps: 30, durationSec: 12 });
  const v1 = TimelineEngine.createMediaLayer(proj, { id: 'm1', name: 'Clip 1', type: 'video', width: 1920, height: 1080, durationMs: 4000 }, 0);
  v1.trackRole = 'main';
  v1.startFrame = 0;
  v1.endFrame = 120;
  const v2 = TimelineEngine.createMediaLayer(proj, { id: 'm2', name: 'Clip 2', type: 'video', width: 1920, height: 1080, durationMs: 4000 }, 120);
  v2.trackRole = 'main';
  v2.startFrame = 120;
  v2.endFrame = 240;
  const adj = TimelineEngine.createAdjustmentLayer(proj, 30);
  adj.startFrame = 30;
  adj.endFrame = 150;
  TimelineEngine.addLayer(proj, v1);
  TimelineEngine.addLayer(proj, v2);
  TimelineEngine.addLayer(proj, adj);

  // 1. Stacked VFX & numeric status badge on clip and adjustment layer
  TimelineEngine.setPrimaryLayerVfx(v1, 'bloom', 0.8, 1.0);
  const addedFx = TimelineEngine.addLayerVfx(v1, 'chromatic', 0.6, 1.2);
  assert.ok(addedFx && addedFx.id);
  v1.filterId = 'vivid';
  assert.equal(TimelineEngine.countActiveEffects(v1), 3);

  const badgesMulti = getClipStatusBadges(v1);
  const fxBadge = badgesMulti.find((b) => b.kind === 'fx');
  assert.ok(fxBadge && fxBadge.stacked === true && fxBadge.text === '3');

  // Toggle & remove from stack
  assert.equal(TimelineEngine.toggleLayerVfx(v1, addedFx.id), true);
  assert.equal(TimelineEngine.countActiveEffects(v1), 2);
  assert.equal(TimelineEngine.removeLayerVfx(v1, addedFx.id), true);
  assert.equal(TimelineEngine.getActiveVfxList(v1).length, 1);

  // Adjustment layer supports stacked effects & filter
  TimelineEngine.setPrimaryLayerVfx(adj, 'crt', 0.5, 1.0);
  TimelineEngine.addLayerVfx(adj, 'vignettePulse', 0.7, 1.5);
  assert.equal(TimelineEngine.countActiveEffects(adj), 2);
  const adjBadge = getClipStatusBadges(adj).find((b) => b.kind === 'fx');
  assert.ok(adjBadge && adjBadge.stacked === true && adjBadge.text === '2');

  // Copy/paste attributes preserves full stacked vfxStack
  const attrs = TimelineEngine.copyAttributesFromLayer(v1);
  assert.equal(TimelineEngine.pasteAttributesToLayer(v2, attrs), true);
  assert.equal(v2.filterId, 'vivid');
  assert.equal(TimelineEngine.getActiveVfxList(v2).length, 1);

  // 2. Custom Speed Curve bezier points & monotonic integration
  v1.speedCurve = 'custom';
  v1.customSpeedCurve = [[0, 1.0], [0.25, 2.5], [0.6, 0.4], [1, 1.2]];
  const pts = TimelineEngine.getLayerSpeedCurvePoints(v1);
  assert.equal(pts.length, 4);
  const midSpeed = TimelineEngine.evaluateLayerSpeedFactor(v1, 0.25);
  assert.ok(midSpeed > 1.8 && midSpeed <= 2.6, `Expected curve peak near 2.5, got ${midSpeed}`);
  let prevSrc = -1;
  for (let f = 0; f <= 120; f += 10) {
    const src = TimelineEngine.integrateSpeedCurveSourceFrames(v1, f);
    assert.ok(src >= prevSrc, `Expected monotonic source frame at ${f}, got ${src} < ${prevSrc}`);
    prevSrc = src;
  }

  // 3. Multi-select clipboard preserves relative frame offsets across selected layers
  const txt = TimelineEngine.createTextLayer(proj, 40);
  txt.startFrame = 40;
  txt.endFrame = 100;
  TimelineEngine.addLayer(proj, txt);
  const clipboard = TimelineEngine.cloneLayersForClipboard(proj, [v1.id, txt.id]);
  assert.equal(clipboard.length, 2);
  const pasted = TimelineEngine.pasteLayersAtFrame(proj, clipboard, 200);
  assert.equal(pasted.length, 2);
  const pastedV = pasted.find((l) => l.name.startsWith('Clip 1'));
  const pastedT = pasted.find((l) => l.type === 'text');
  assert.equal(pastedV.startFrame, 200);
  assert.equal(pastedT.startFrame, 240); // Preserved +40f offset!

  // Splitting caption/text layer creates two independent contiguous text clips
  const splitRight = TimelineEngine.splitClipAtFrame(proj, txt.id, 70);
  assert.ok(splitRight);
  assert.equal(txt.endFrame, 70);
  assert.equal(splitRight.startFrame, 70);
  assert.equal(splitRight.endFrame, 100);

  // 4. Cut points & colored markers
  const mkr = { id: 'mkr_test', frame: 85, color: '#a3ff12', label: 'Beat' };
  proj.markers.push(mkr);
  assert.equal(TimelineEngine.setMarkerColor(proj, 'mkr_test', '#f43f5e'), true);
  assert.equal(mkr.color, '#f43f5e');
  const cuts = TimelineEngine.getCutPointFrames(proj);
  assert.ok(cuts.includes(0) && cuts.includes(70) && cuts.includes(85) && cuts.includes(120) && cuts.includes(240));
  assert.equal(TimelineEngine.removeMarkerById(proj, 'mkr_test'), true);

  // 5. Center-pulled symmetric transition + horizontal resize
  assert.equal(TimelineEngine.applyTransitionBetweenClips(proj, v1.id, v2.id, 'crossfade', 30), true);
  assert.equal(v1.transitions.outType, 'crossfade');
  assert.equal(v2.transitions.inType, 'crossfade');
  assert.equal(v1.transitions.outFrames, 15);
  assert.equal(v2.transitions.inFrames, 15);
  assert.equal(TimelineEngine.resizeTransitionJunction(proj, v1.id, v2.id, 40), true);
  assert.equal(v1.transitions.outFrames, 20);
  assert.equal(v2.transitions.inFrames, 20);

  // 6. Auto Reframe fits 16:9 clip inside 9:16 canvas without black bars and supports dynamic pan
  assert.equal(TimelineEngine.applyAutoReframe(proj, v1, 'dynamic'), true);
  assert.ok(v1.transform.scaleX > 1.7, `Expected vertical cover scale > 1.7, got ${v1.transform.scaleX}`);
  assert.ok(Array.isArray(v1.keyframes.x) && v1.keyframes.x.length >= 2);
});

test('3-zone track enforcement, magnetic Main Track (zero gaps when ON, free gaps when OFF), and audio detach', () => {
  const proj = createEmptyProject('Zone & Magnet Rules');

  // 1. Main Track strictly accepts ONLY video & image; text/shape/audio are routed to their respective zones
  const txt = TimelineEngine.createTextLayer(proj, 0);
  const shp = TimelineEngine.createShapeLayer(proj, 'circle', 0);
  const aud = TimelineEngine.createMediaLayer(proj, { id: 'm_aud', name: 'BGM.mp3', type: 'audio', durationMs: 4000 }, 0);
  TimelineEngine.addToMainTrack(proj, txt);
  TimelineEngine.addToMainTrack(proj, shp);
  TimelineEngine.addToMainTrack(proj, aud);
  assert.equal(TimelineEngine.getMainTrackClips(proj).length, 0);
  assert.equal(txt.trackRole, 'overlay');
  assert.equal(shp.trackRole, 'overlay');
  assert.equal(aud.trackRole, null);

  // Attempting to drop text onto Main Track is rejected
  assert.equal(TimelineEngine.dropLayerInTimeline(proj, txt.id, { targetRole: 'main', dragCenterFrame: 0 }), false);
  assert.equal(txt.trackRole, 'overlay');

  // 2. Adding 3 visual clips to Main Track with Magnet ON (default) keeps them tightly contiguous with zero gaps
  const c1 = TimelineEngine.createMediaLayer(proj, { id: 'm1', name: 'Clip 1.mp4', type: 'video', durationMs: 3000, width: 1280, height: 720 }, 0);
  const c2 = TimelineEngine.createMediaLayer(proj, { id: 'm2', name: 'Photo 2.jpg', type: 'image', durationMs: 2000, width: 1280, height: 720 }, 0);
  const c3 = TimelineEngine.createMediaLayer(proj, { id: 'm3', name: 'Clip 3.mp4', type: 'video', durationMs: 2500, width: 1280, height: 720 }, 0);
  TimelineEngine.addToMainTrack(proj, c1);
  TimelineEngine.addToMainTrack(proj, c2);
  TimelineEngine.addToMainTrack(proj, c3);

  const mainOn = TimelineEngine.getMainTrackClips(proj);
  assert.equal(mainOn.length, 3);
  assert.equal(mainOn[0].startFrame, 0);
  assert.equal(mainOn[1].startFrame, mainOn[0].endFrame);
  assert.equal(mainOn[2].startFrame, mainOn[1].endFrame);

  // 3. Z-order places overlays on top, Main Track in center, audio at bottom
  const zones = proj.layers.map((l) => (l.type === 'audio' ? 'audio' : l.trackRole === 'main' ? 'main' : 'overlay'));
  const firstMainIdx = zones.indexOf('main');
  const lastMainIdx = zones.lastIndexOf('main');
  const firstAudioIdx = zones.indexOf('audio');
  assert.ok(zones.slice(0, firstMainIdx).every((z) => z === 'overlay'));
  assert.ok(zones.slice(firstMainIdx, lastMainIdx + 1).every((z) => z === 'main'));
  assert.ok(firstAudioIdx > lastMainIdx);
  assert.ok(zones.slice(firstAudioIdx).every((z) => z === 'audio'));

  // 4. Turning Magnet OFF allows creating empty space/gaps on Main Track without overlapping neighbors
  proj.settings.rippleMode = false;
  TimelineEngine.moveClip(proj, c3.id, c2.endFrame + 45, false, 0, 0);
  assert.equal(c3.startFrame, c2.endFrame + 45);
  // Attempting to drag c3 backwards into c2 while Magnet OFF prevents overlap on the single row
  TimelineEngine.moveClip(proj, c3.id, c2.endFrame - 20, false, 0, 0);
  assert.ok(c3.startFrame >= c2.endFrame || c3.endFrame <= c2.startFrame, 'Main Track clips should not overlap when Magnet is OFF');

  // Re-enabling Magnet closes gaps immediately via reflowMainTrack
  proj.settings.rippleMode = true;
  TimelineEngine.reflowMainTrack(proj, 0);
  const snappedMain = TimelineEngine.getMainTrackClips(proj);
  assert.equal(snappedMain[0].startFrame, 0);
  assert.equal(snappedMain[1].startFrame, snappedMain[0].endFrame);
  assert.equal(snappedMain[2].startFrame, snappedMain[1].endFrame);

  // 5. Detach Audio from video moves extracted audio to bottom Audio zone, copies speed curve, and mutes video
  c1.speedCurve = 'custom';
  c1.customSpeedCurve = [[0, 1.0], [0.5, 2.0], [1, 1.0]];
  const detached = TimelineEngine.detachAudioFromVideo(proj, c1.id);
  assert.ok(detached);
  assert.equal(detached.type, 'audio');
  assert.equal(detached.trackRole, null);
  assert.equal(detached.startFrame, c1.startFrame);
  assert.equal(detached.endFrame, c1.endFrame);
  assert.equal(detached.speedCurve, 'custom');
  assert.deepEqual(detached.customSpeedCurve, [[0, 1.0], [0.5, 2.0], [1, 1.0]]);
  assert.equal(c1.audioProps.muted, true);
  assert.equal(c1.audioDetached, true);
  assert.ok(proj.layers.indexOf(detached) > proj.layers.indexOf(c1));
});

import { Mat4 } from '../src/main/assets/www/js/utils/mat4.js';

test('Mat4.ortho builds valid flat 2D orthographic projection matrix', () => {
  const m = Mat4.ortho(-640, 640, -360, 360, -1000, 1000);
  assert.equal(m.length, 16);
  // Center maps to (0, 0) and (+640, +360) maps to (+1, +1)
  assert.ok(Math.abs(m[0] * 640 - 1) < 1e-6);
  assert.ok(Math.abs(m[5] * 360 - 1) < 1e-6);
  assert.equal(m[15], 1);
});

test('TimelineEngine Filter and Effect adjustment items manage timeline visibility spans and badges', () => {
  const proj = createEmptyProject('FilterEffectTimeline', { width: 1280, height: 720, fps: 30, durationSec: 10 });
  const mainVid = TimelineEngine.createMediaLayer(proj, { id: 'v1', name: 'Clip', type: 'video', width: 1280, height: 720, durationMs: 5000 }, 0);
  TimelineEngine.addToMainTrack(proj, mainVid);

  const filterItem = TimelineEngine.createAdjustmentLayer(proj, 15, {
    adjustmentKind: 'filter',
    name: 'Filter: Cinema',
    durationFrames: 45,
    filterId: 'cinema',
    filterIntensity: 0.9
  });
  TimelineEngine.addLayer(proj, filterItem);

  const effectItem = TimelineEngine.createAdjustmentLayer(proj, 30, {
    adjustmentKind: 'effect',
    name: 'FX: Shake',
    durationFrames: 60,
    vfx: { type: 'shake', intensity: 0.8, speed: 1.2 }
  });
  TimelineEngine.setPrimaryLayerVfx(effectItem, 'shake', 0.8, 1.2);
  TimelineEngine.addLayer(proj, effectItem);
  TimelineEngine.normalizeTrackZOrder(proj);

  assert.equal(filterItem.adjustmentKind, 'filter');
  assert.equal(filterItem.startFrame, 15);
  assert.equal(filterItem.endFrame, 60);
  assert.equal(effectItem.adjustmentKind, 'effect');
  assert.equal(effectItem.startFrame, 30);
  assert.equal(effectItem.endFrame, 90);
  assert.equal(effectItem.vfxStack[0].type, 'shake');

  // Filter & Effect timeline items sit above main track in overlay zone
  assert.ok(proj.layers.indexOf(filterItem) < proj.layers.indexOf(mainVid));
  assert.ok(proj.layers.indexOf(effectItem) < proj.layers.indexOf(mainVid));

  // Trim/extend filter item start and end safely
  TimelineEngine.trimMainOrClip(proj, filterItem.id, 'left', 5, false, 0, 0);
  TimelineEngine.trimMainOrClip(proj, filterItem.id, 'right', 90, false, 0, 0);
  assert.equal(filterItem.startFrame, 5);
  assert.equal(filterItem.endFrame, 90);

  const fBadges = getClipStatusBadges(filterItem);
  assert.ok(fBadges.some((b) => b.kind === 'filter'));
  const eBadges = getClipStatusBadges(effectItem);
  assert.ok(eBadges.some((b) => b.kind === 'fx'));
});

test('KeyframeEngine supports Hold step easing for numbers & colors plus Prev/Next navigation', () => {
  assert.ok(EASING_TYPES.some((e) => e.key === 'hold'));
  const proj = createEmptyProject('HoldNav', { width: 1280, height: 720, fps: 30, durationSec: 5 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  TimelineEngine.addLayer(proj, textLayer);

  KeyframeEngine.setKeyframe(textLayer, 'x', 0, 0, 'hold');
  KeyframeEngine.setKeyframe(textLayer, 'x', 30, 200, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'x', 60, 400, 'easeOut');

  assert.equal(KeyframeEngine.getValueAtFrame(textLayer, 'x', 0, 0), 0);
  assert.equal(KeyframeEngine.getValueAtFrame(textLayer, 'x', 29, 0), 0);
  assert.equal(KeyframeEngine.getValueAtFrame(textLayer, 'x', 30, 0), 200);
  assert.equal(KeyframeEngine.getValueAtFrame(textLayer, 'x', 45, 0), 300);

  KeyframeEngine.setKeyframe(textLayer, 'color', 10, '#ff0000', 'hold');
  KeyframeEngine.setKeyframe(textLayer, 'color', 40, '#00ff00', 'linear');
  assert.equal(KeyframeEngine.getColorAtFrame(textLayer, 25, '#ffffff'), '#ff0000');
  assert.equal(KeyframeEngine.getColorAtFrame(textLayer, 40, '#ffffff'), '#00ff00');

  const frames = KeyframeEngine.getAllKeyframeFrames(textLayer);
  assert.deepEqual(frames, [0, 10, 30, 40, 60]);
  assert.equal(KeyframeEngine.getPrevKeyframeFrame(frames, 30), 10);
  assert.equal(KeyframeEngine.getPrevKeyframeFrame(frames, 0), null);
  assert.equal(KeyframeEngine.getNextKeyframeFrame(frames, 30), 40);
  assert.equal(KeyframeEngine.getNextKeyframeFrame(frames, 60), null);
});

test('KeyframeEngine strict 3D commitStaged3DLayerPose and commitStaged3DCameraPose (Rule of Two)', () => {
  const proj = createEmptyProject('Strict3D', { width: 1280, height: 720, fps: 30, durationSec: 5 });
  const clip = TimelineEngine.createShapeLayer(proj, 'rectangle', 10);
  clip.endFrame = 100;
  clip.transform.x = 25;
  clip.transform.z = 0;
  clip.transform.rotY = 0;
  TimelineEngine.addLayer(proj, clip);

  // Without explicit commit, clip location at any frame remains at initial 3D transform
  const beforeF50 = KeyframeEngine.getTransformAtFrame(clip, 50);
  assert.equal(beforeF50.x, 25);
  assert.equal(beforeF50.z, 0);
  assert.equal(beforeF50.rotY, 0);

  // Explicit Add Keyframe commits staged 3D pose at F50 AND anchors startFrame F10
  KeyframeEngine.commitStaged3DLayerPose(clip, 50, { z: -180, rotY: 42 }, 'easeInOut');
  assert.equal(KeyframeEngine.getTransformAtFrame(clip, 10).z, 0);
  assert.equal(KeyframeEngine.getTransformAtFrame(clip, 10).rotY, 0);
  assert.equal(KeyframeEngine.getTransformAtFrame(clip, 50).z, -180);
  assert.equal(KeyframeEngine.getTransformAtFrame(clip, 50).rotY, 42);
  assert.ok(KeyframeEngine.getTransformAtFrame(clip, 30).z < 0 && KeyframeEngine.getTransformAtFrame(clip, 30).z > -180);

  // Camera commit anchors F0 and keys target frame F40
  const cam = proj.camera;
  cam.rotY = 5;
  cam.z = 0;
  KeyframeEngine.commitStaged3DCameraPose(cam, 40, { rotY: -35, z: 220 }, 'smooth');
  assert.equal(KeyframeEngine.getCameraAtFrame(cam, 0).rotY, 5);
  assert.equal(KeyframeEngine.getCameraAtFrame(cam, 40).rotY, -35);
  assert.equal(KeyframeEngine.getCameraAtFrame(cam, 40).z, 220);
  assert.equal(KeyframeEngine.hasAnyCameraKeyframeAtFrame(cam, 0), true);
  assert.equal(KeyframeEngine.hasAnyCameraKeyframeAtFrame(cam, 40), true);
});

test('KeyframeEngine split & trim preserve scaleX/opacity defaults and segment easing, plus 3D lane toggle & intensity lane', () => {
  const proj = createEmptyProject('SplitTrimKf', { width: 1280, height: 720, fps: 30, durationSec: 6 });
  const clip = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  clip.endFrame = 120;
  clip.transform.scaleX = 1.5;
  TimelineEngine.addLayer(proj, clip);

  KeyframeEngine.setKeyframe(clip, 'scaleX', 0, 1.0, 'easeIn');
  KeyframeEngine.setKeyframe(clip, 'scaleX', 100, 2.0, 'easeOut');

  // Toggle 3D position lane includes z, while 2D excludes z unless already set
  KeyframeEngine.togglePropLaneKeyframeAtFrame(clip, 'position', 20, 'linear', { is3D: true });
  assert.equal(clip.keyframes.z.length, 1);
  assert.equal(clip.keyframes.x.length, 1);

  // Split clip at F50 preserves easing on seam boundary keyframe
  const right = TimelineEngine.splitClipAtFrame(proj, clip.id, 50);
  assert.ok(right);
  assert.equal(clip.keyframes.scaleX.at(-1).frame, 50);
  assert.equal(clip.keyframes.scaleX.at(-1).easing, 'easeIn');
  assert.equal(right.keyframes.scaleX[0].frame, 50);
  assert.equal(right.keyframes.scaleX[0].easing, 'easeIn');
  assert.ok(Math.abs(right.keyframes.scaleX[0].value - KeyframeEngine.getValueAtFrame(clip, 'scaleX', 50, 1)) < 0.01);

  // Trim right side at F80 preserves midpoint scale value & easing
  TimelineEngine.trimDeleteSideAtPlayhead(proj, right.id, 'right', 80);
  const trimmedEndKf = right.keyframes.scaleX.find((k) => k.frame === 80);
  assert.ok(trimmedEndKf);
  assert.ok(trimmedEndKf.value > 1.0 && trimmedEndKf.value < 2.0);

  // Filter adjustment item exposes intensity lane & interpolates properly
  const filterItem = TimelineEngine.createAdjustmentLayer(proj, 10, {
    adjustmentKind: 'filter',
    name: 'Filter: Cinema',
    durationFrames: 60,
    filterId: 'cinema',
    filterIntensity: 0.8
  });
  const visLanes = KeyframeEngine.getVisibleKeyframeLanes(filterItem).map((g) => g.key);
  assert.ok(visLanes.includes('intensity'));
  KeyframeEngine.setKeyframe(filterItem, 'intensity', 10, 0.2, 'linear');
  KeyframeEngine.setKeyframe(filterItem, 'intensity', 50, 1.0, 'linear');
  assert.ok(Math.abs(KeyframeEngine.getValueAtFrame(filterItem, 'intensity', 30, 0.8) - 0.6) < 0.01);

  // Short-clip shake preset keeps unique monotonic keyframe frames
  const shortClip = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  shortClip.endFrame = 10;
  KeyframeEngine.applyPreset(shortClip, 'shake', 1280, 720, 24);
  const shakeFrames = shortClip.keyframes.x.map((k) => k.frame);
  assert.equal(new Set(shakeFrames).size, shakeFrames.length);
});

test('Keyframe interpolation curves (easeOutBack, spring, anticipate, bezier presets) & multiselect batch operations', () => {
  // 1. Extended easing curves behave meaningfully
  assert.ok(EASING_TYPES.some((e) => e.key === 'easeOutBack'));
  assert.ok(EASING_TYPES.some((e) => e.key === 'spring'));
  assert.ok(EASING_TYPES.some((e) => e.key === 'anticipate'));
  assert.ok(CUBIC_BEZIER_PRESETS.length >= 4);

  // Overshoot exceeds 1.0 briefly before settling at 1.0
  assert.equal(applyEasing(0, 'easeOutBack'), 0);
  assert.equal(applyEasing(1, 'easeOutBack'), 1);
  assert.ok(applyEasing(0.6, 'easeOutBack') > 1.0);

  // Anticipate pulls backward (< 0) near start
  assert.equal(applyEasing(0, 'anticipate'), 0);
  assert.equal(applyEasing(1, 'anticipate'), 1);
  assert.ok(applyEasing(0.18, 'anticipate') < 0);

  // Spring oscillates cleanly to 1.0
  assert.equal(applyEasing(0, 'spring'), 0);
  assert.equal(applyEasing(1, 'spring'), 1);
  assert.ok(applyEasing(0.32, 'spring') > 0.9);

  // 2. Multiselect move, easing, copy/paste, batch delete across multiple props/layers
  const proj = createEmptyProject('MultiSelectKF', { width: 1080, height: 1920, fps: 30, durationSec: 8 });
  const clipA = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  clipA.endFrame = 180;
  TimelineEngine.addLayer(proj, clipA);

  KeyframeEngine.setKeyframe(clipA, 'x', 10, 0, 'linear');
  KeyframeEngine.setKeyframe(clipA, 'y', 10, 0, 'linear');
  KeyframeEngine.setKeyframe(clipA, 'scaleX', 30, 1.0, 'linear');
  KeyframeEngine.setKeyframe(clipA, 'scaleY', 30, 1.0, 'linear');

  const selection = [
    { layerId: clipA.id, laneKey: 'position', props: ['x', 'y', 'z'], frame: 10 },
    { layerId: clipA.id, laneKey: 'scale', props: ['scaleX', 'scaleY'], frame: 30 }
  ];

  // Batch curve update
  const updated = KeyframeEngine.setSelectedKeyframesEasing(proj, selection, 'spring');
  assert.equal(updated, 2);
  assert.equal(clipA.keyframes.x[0].easing, 'spring');
  assert.equal(clipA.keyframes.scaleX[0].easing, 'spring');

  // Batch copy & paste at F80 preserves relative +20f offset
  const clipboard = KeyframeEngine.cloneKeyframesForClipboard(proj, selection);
  assert.ok(clipboard && clipboard.items.length === 4);
  const pasted = KeyframeEngine.pasteKeyframesAtFrame(proj, clipboard, 80, clipA.id);
  assert.equal(pasted.length, 2);
  assert.ok(clipA.keyframes.x.some((k) => k.frame === 80 && k.easing === 'spring'));
  assert.ok(clipA.keyframes.scaleX.some((k) => k.frame === 100 && k.easing === 'spring'));

  // Batch move pasted keyframes +15f -> F95 and F115
  KeyframeEngine.moveSelectedKeyframes(proj, pasted, 15);
  assert.ok(clipA.keyframes.x.some((k) => k.frame === 95));
  assert.ok(clipA.keyframes.scaleX.some((k) => k.frame === 115));

  // Batch delete removes shifted keyframes while leaving original F10/F30 intact
  const movedRefs = pasted.map((p) => ({ ...p, frame: p.frame + 15 }));
  KeyframeEngine.removeSelectedKeyframes(proj, movedRefs);
  assert.equal(clipA.keyframes.x.length, 1);
  assert.equal(clipA.keyframes.x[0].frame, 10);
});

test('Auto-Rec 3D Camera timeline item bidirectional sync, visibility lanes & delete cleanup', () => {
  const proj = createEmptyProject('AutoRecCam', { width: 1280, height: 720, fps: 30, durationSec: 6 });
  proj.camera.enabled = true;
  KeyframeEngine.setKeyframe(proj.camera, 'x', 0, 0, 'smooth');
  KeyframeEngine.setKeyframe(proj.camera, 'x', 45, 160, 'smooth');
  KeyframeEngine.setKeyframe(proj.camera, 'z', 45, -220, 'smooth');
  KeyframeEngine.setKeyframe(proj.camera, 'rotY', 45, 28, 'smooth');
  KeyframeEngine.setKeyframe(proj.camera, 'zoom', 45, 1.35, 'smooth');

  const camLayer = TimelineEngine.getOrCreateCameraLayer(proj, { kfExpanded: true });
  assert.equal(camLayer.type, 'camera');
  assert.equal(camLayer.kfExpanded, true);
  assert.equal(TimelineEngine.getOrCreateCameraLayer(proj).id, camLayer.id);

  // Synced keyframes appear inside camera timeline item with CAMERA_LANE_GROUPS
  const lanes = KeyframeEngine.getVisibleKeyframeLanes(camLayer).map((g) => g.key);
  assert.deepEqual(lanes, CAMERA_LANE_GROUPS.map((g) => g.key));
  assert.equal(camLayer.keyframes.x.length, 2);
  assert.equal(camLayer.keyframes.z[0].value, -220);

  // Editing keyframe on timeline item syncs back to project.camera
  KeyframeEngine.movePropGroupKeyframe(camLayer, ['x', 'y', 'z'], 45, 60);
  TimelineEngine.syncLayerToCamera(proj, camLayer);
  assert.equal(proj.camera.keyframes.x.find((k) => k.frame === 60)?.value, 160);
  assert.equal(proj.camera.keyframes.z.find((k) => k.frame === 60)?.value, -220);

  // Deleting camera timeline item clears camera keyframes cleanly
  TimelineEngine.deleteLayer(proj, camLayer.id);
  assert.equal(TimelineEngine.getCameraLayer(proj), null);
  assert.equal(KeyframeEngine.getAllCameraKeyframeFrames(proj.camera).length, 0);
});

test('Per-layer procedural motionBlur defaults, velocity detection & Dark/Light themeMode storage', () => {
  const proj = createEmptyProject('ThemeAndBlur', { width: 1080, height: 1920, fps: 30, durationSec: 5 });
  assert.equal(proj.settings.themeMode, 'dark');
  proj.settings.themeMode = 'light';

  const txt = TimelineEngine.createTextLayer(proj, 0);
  assert.deepEqual(txt.motionBlur, { enabled: false, strength: 0.7 });
  txt.motionBlur.enabled = true;
  txt.motionBlur.strength = 1.15;
  KeyframeEngine.setKeyframe(txt, 'x', 0, -240, 'cubicBezier', [0.22, 1, 0.36, 1]);
  KeyframeEngine.setKeyframe(txt, 'x', 30, 240, 'cubicBezier', [0.22, 1, 0.36, 1]);
  TimelineEngine.addLayer(proj, txt);

  const staticShape = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  staticShape.motionBlur.enabled = true;
  TimelineEngine.addLayer(proj, staticShape);

  const roundtrip = deserializeProject(serializeProject(proj));
  assert.equal(roundtrip.settings.themeMode, 'light');
  const rtTxt = roundtrip.layers.find((l) => l.id === txt.id);
  assert.equal(rtTxt.motionBlur.enabled, true);
  assert.equal(rtTxt.motionBlur.strength, 1.15);

  // Verify RendererEngine motion velocity detection for 2D/3D movement vs static layer
  const proto = RendererEngine.prototype;
  const fakeRenderer = {
    resolveEffectiveTransform: (layer, frame) => ({
      x: KeyframeEngine.getValueAtFrame(layer, 'x', frame, layer.transform.x),
      y: KeyframeEngine.getValueAtFrame(layer, 'y', frame, layer.transform.y),
      z: KeyframeEngine.getValueAtFrame(layer, 'z', frame, layer.transform.z || 0),
      scaleX: KeyframeEngine.getValueAtFrame(layer, 'scaleX', frame, layer.transform.scaleX),
      scaleY: KeyframeEngine.getValueAtFrame(layer, 'scaleY', frame, layer.transform.scaleY),
      rotation: KeyframeEngine.getValueAtFrame(layer, 'rotation', frame, layer.transform.rotation),
      rotX: KeyframeEngine.getValueAtFrame(layer, 'rotX', frame, layer.transform.rotX || 0),
      rotY: KeyframeEngine.getValueAtFrame(layer, 'rotY', frame, layer.transform.rotY || 0)
    }),
    computeTransitionState: () => ({ dx: 0, dy: 0, rotDelta: 0, scaleMul: 1 })
  };

  assert.equal(proto.hasLayerMotionVelocity.call(fakeRenderer, rtTxt, 15, 1080, 1920, false), true);
  assert.equal(proto.hasLayerMotionVelocity.call(fakeRenderer, staticShape, 15, 1080, 1920, false), false);

  // Verify 3D Z/rotY keyframe movement also triggers motion blur velocity
  KeyframeEngine.setKeyframe(staticShape, 'z', 0, 0, 'smooth');
  KeyframeEngine.setKeyframe(staticShape, 'z', 30, 300, 'smooth');
  assert.equal(proto.hasLayerMotionVelocity.call(fakeRenderer, staticShape, 15, 1080, 1920, false), true);

  // Verify Ease Curve cubic-bezier presets produce valid monotonic / overshoot values
  for (const bp of CUBIC_BEZIER_PRESETS) {
    assert.equal(applyEasing(0, 'cubicBezier', bp.bezier), 0);
    assert.equal(applyEasing(1, 'cubicBezier', bp.bezier), 1);
    const midVal = applyEasing(0.5, 'cubicBezier', bp.bezier);
    assert.ok(Number.isFinite(midVal), `Preset ${bp.id} midpoint should be finite`);
  }
});

test('Main Track left thumbnail resolution (cover priority, clip fallback, empty + state) & cloneKeyframesMap', () => {
  const proj = createEmptyProject('ThumbTest', { width: 1080, height: 1920, fps: 30, durationSec: 5 });
  const mediaMap = new Map([
    ['vid1', { id: 'vid1', type: 'video', url: 'blob:v1', thumbUrl: 'data:image/jpeg;base64,V1' }],
    ['img1', { id: 'img1', type: 'image', url: 'blob:img1', thumbUrl: '' }],
    ['ovl1', { id: 'ovl1', type: 'image', url: 'blob:ovl', thumbUrl: 'data:image/jpeg;base64,OVL' }]
  ]);

  // Empty timeline -> null (UI renders '+' button)
  assert.equal(resolveMainTrackThumbSrc(proj, mediaMap), null);

  // Overlay-only clip is ignored by Main Track thumbnail box
  const overlayLayer = TimelineEngine.createMediaLayer(proj, mediaMap.get('ovl1'), 0, { trackRole: 'overlay' });
  TimelineEngine.addLayer(proj, overlayLayer);
  assert.equal(resolveMainTrackThumbSrc(proj, mediaMap), null);

  // Main track image with no thumbUrl falls back to image url
  const mainImg = TimelineEngine.createMediaLayer(proj, mediaMap.get('img1'), 0, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, mainImg);
  assert.equal(resolveMainTrackThumbSrc(proj, mediaMap), 'blob:img1');

  // Main track video with thumbUrl uses video thumbUrl when placed first
  const mainVid = TimelineEngine.createMediaLayer(proj, mediaMap.get('vid1'), 0, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, mainVid);
  TimelineEngine.reorderMainTrackClipByFrame(proj, mainVid.id, 0);
  assert.equal(resolveMainTrackThumbSrc(proj, mediaMap), 'data:image/jpeg;base64,V1');

  // Explicit coverDataUrl overrides clip thumbnails
  proj.coverDataUrl = 'data:image/jpeg;base64,COVER';
  assert.equal(resolveMainTrackThumbSrc(proj, mediaMap), 'data:image/jpeg;base64,COVER');

  // cloneKeyframesMap creates independent deep copy including nested bezier arrays
  const kfSrc = {
    x: [{ frame: 0, value: 10, easing: 'cubicBezier', bezier: [0.2, 0.8, 0.3, 1.0] }],
    opacity: [{ frame: 15, value: 0.5, easing: 'linear' }]
  };
  const kfClone = cloneKeyframesMap(kfSrc);
  kfClone.x[0].value = 999;
  kfClone.x[0].bezier[0] = 0.99;
  assert.equal(kfSrc.x[0].value, 10);
  assert.equal(kfSrc.x[0].bezier[0], 0.2);
});

test('RendererEngine getOrCreateTexture dirty-checks static layers and syncVideoPlayback avoids readyState 0 seek thrashing', () => {
  // 1. WebGL texture upload dirty-check
  let uploadCount = 0;
  const mockGl = {
    TEXTURE_2D: 0x0DE1,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812F,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    MAX_TEXTURE_SIZE: 0x0D33,
    createTexture: () => ({ id: 'tex_1' }),
    bindTexture: () => {},
    texParameteri: () => {},
    getParameter: () => 2048,
    texImage2D: () => { uploadCount += 1; }
  };
  const compositor = { gl: mockGl, textures: new Map(), textureMeta: new Map() };
  const texCtx = {};

  const staticCanvas = { tagName: 'CANVAS', width: 200, height: 100 };
  RendererEngine.prototype.getOrCreateTexture.call(texCtx, compositor, 'layer_static', staticCanvas, 1);
  assert.equal(uploadCount, 1);
  // Same element & token skips redundant texImage2D upload
  RendererEngine.prototype.getOrCreateTexture.call(texCtx, compositor, 'layer_static', staticCanvas, 1);
  assert.equal(uploadCount, 1);
  // Incremented token triggers fresh upload
  RendererEngine.prototype.getOrCreateTexture.call(texCtx, compositor, 'layer_static', staticCanvas, 2);
  assert.equal(uploadCount, 2);

  // VIDEO elements always upload new frame on render tick
  const mockVideoEl = { tagName: 'VIDEO', videoWidth: 640, videoHeight: 360 };
  RendererEngine.prototype.getOrCreateTexture.call(texCtx, compositor, 'vid_tex', mockVideoEl, null);
  RendererEngine.prototype.getOrCreateTexture.call(texCtx, compositor, 'vid_tex', mockVideoEl, null);
  assert.equal(uploadCount, 4);

  // 2. syncVideoPlayback at readyState === 0 stages target time without setting currentTime directly
  let playCalls = 0;
  let loadCalls = 0;
  let seekAssigns = 0;
  let currentTimeBacking = 0;
  const fakeVid = {
    readyState: 0,
    networkState: 0,
    paused: true,
    ended: false,
    seeking: false,
    muted: false,
    playbackRate: 1,
    duration: 5,
    videoWidth: 1280,
    videoHeight: 720,
    dataset: { srcUrl: 'blob:vid' },
    isConnected: true,
    _wantsPlay: false,
    _pendingPlayTargetTime: null,
    _lastSyncSeekMs: 0,
    get currentTime() { return currentTimeBacking; },
    set currentTime(v) { seekAssigns += 1; currentTimeBacking = v; },
    play: () => { playCalls += 1; return Promise.resolve(); },
    pause: () => { fakeVid.paused = true; },
    load: () => { loadCalls += 1; }
  };
  const fakeRenderer = {
    videoCache: new Map([['m1', fakeVid]]),
    _ensureHiddenVideoHost: () => null,
    getVideoElement: () => fakeVid,
    _computeVideoTargetTime: RendererEngine.prototype._computeVideoTargetTime,
    captureVideoFallbackFrame: () => {}
  };
  const proj = createEmptyProject('VidSync', { width: 1280, height: 720, fps: 30, durationSec: 5 });
  const vLayer = TimelineEngine.createMediaLayer(proj, { id: 'm1', name: 'Clip', type: 'video', width: 1280, height: 720, durationMs: 5000 }, 0, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, vLayer);
  const mMap = new Map([['m1', { id: 'm1', type: 'video', url: 'blob:vid', durationMs: 5000 }]]);

  RendererEngine.prototype.syncVideoPlayback.call(fakeRenderer, proj, 30, mMap, true, 1);
  assert.equal(fakeVid._wantsPlay, true);
  assert.ok(Math.abs(fakeVid._pendingPlayTargetTime - 1.0) < 0.01);
  assert.equal(seekAssigns, 0);
  assert.equal(loadCalls, 1);
  assert.equal(playCalls, 1);

  // Once playing smoothly with small drift (< 0.75s), do not seek-thrash
  fakeVid.readyState = 4;
  fakeVid.paused = false;
  currentTimeBacking = 1.2;
  RendererEngine.prototype.syncVideoPlayback.call(fakeRenderer, proj, 45, mMap, true, 1); // target 1.5s, drift 0.3s
  assert.equal(seekAssigns, 0);

  // Moving outside clip bounds pauses and clears _wantsPlay
  RendererEngine.prototype.syncVideoPlayback.call(fakeRenderer, proj, 149, mMap, false, 0);
  assert.equal(fakeVid._wantsPlay, false);
  assert.equal(fakeVid.paused, true);
});

test('bgRemovalEngine Color Picker trimmed-mean sampling, Auto Remove BG matte, and Chroma Key despill', () => {
  // 1. Trimmed-mean patch sampler ignores single-pixel compression/outlier spikes
  const pw = 16;
  const ph = 16;
  const sampleBuf = new Uint8ClampedArray(pw * ph * 4);
  for (let i = 0; i < pw * ph; i++) {
    sampleBuf[i * 4] = 0;
    sampleBuf[i * 4 + 1] = 209;
    sampleBuf[i * 4 + 2] = 59;
    sampleBuf[i * 4 + 3] = 255;
  }
  // Inject a bright white outlier right at the center pixel (8,8)
  const centerIdx = (8 * pw + 8) * 4;
  sampleBuf[centerIdx] = 255;
  sampleBuf[centerIdx + 1] = 255;
  sampleBuf[centerIdx + 2] = 255;

  const picked = pickChromaSampleFromRgba(sampleBuf, pw, ph, 0.5, 0.5, 2);
  assert.equal(picked.hex, '#00D13B');

  // 2. Auto Remove BG isolates centered subject from perimeter background (even with mild gradient)
  const w = 48;
  const h = 48;
  const autoBuf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const inSubject = x >= 15 && x <= 32 && y >= 12 && y <= 37;
      if (inSubject) {
        // Distinct warm skin/coral subject
        autoBuf[p] = 225;
        autoBuf[p + 1] = 110;
        autoBuf[p + 2] = 85;
      } else {
        // Cool sky/wall backdrop with slight vertical shading
        autoBuf[p] = 30;
        autoBuf[p + 1] = 145 + Math.round((y / h) * 18);
        autoBuf[p + 2] = 215;
      }
      autoBuf[p + 3] = 255;
    }
  }

  const matte = computeAutoBgMask(autoBuf, w, h, { sensitivity: 0.48, feather: 0.35, invert: false });
  assert.equal(matte.alphaMask[2 * w + 2], 0, 'Corner background should be keyed out');
  assert.ok(matte.alphaMask[24 * w + 24] >= 220, `Center subject should stay opaque, got ${matte.alphaMask[24 * w + 24]}`);

  const invertedMatte = computeAutoBgMask(autoBuf, w, h, { sensitivity: 0.48, feather: 0.35, invert: true });
  assert.equal(invertedMatte.alphaMask[2 * w + 2], 255, 'Inverted mode keeps corner background');
  assert.ok(invertedMatte.alphaMask[24 * w + 24] <= 35, 'Inverted mode removes center subject');

  const composited = new Uint8ClampedArray(autoBuf);
  applyAlphaMaskToRgba(composited, matte.alphaMask, w, h, matte.dominantBgRgb, 0.45);
  assert.equal(composited[(2 * w + 2) * 4 + 3], 0);
  assert.ok(composited[(24 * w + 24) * 4 + 3] >= 220);

  // 3. Chroma Key removes matched background, preserves foreground, and despills fringe pixels
  const cw = 8;
  const ch = 1;
  const chromaBuf = new Uint8ClampedArray(cw * ch * 4);
  // Pixel 0: pure green key (#00FF00)
  chromaBuf.set([0, 255, 0, 255], 0);
  // Pixel 1: green-spill fringe pixel near key boundary
  chromaBuf.set([105, 195, 105, 255], 4);
  // Pixel 2: pure foreground red subject
  chromaBuf.set([220, 40, 40, 255], 8);

  applyChromaKeyToRgba(chromaBuf, cw, ch, [0, 255, 0], 0.32, 0.14, 0.85);
  assert.equal(chromaBuf[3], 0, 'Exact chroma key pixel alpha becomes 0');
  assert.equal(chromaBuf[8 + 3], 255, 'Foreground red pixel remains fully opaque');
  assert.ok(chromaBuf[4 + 1] < 195, `Fringe green channel should be despilled (< 195), got ${chromaBuf[4 + 1]}`);
});

test('TrackerEngine smoothTrackedPoints & passBy 3D roadside text fade-out', () => {
  const noisyPts = [];
  for (let i = 0; i <= 20; i++) {
    const jitter = i % 2 === 0 ? 8 : -8;
    const isEndpointOrAnchor = i === 0 || i === 10 || i === 20;
    noisyPts.push({
      frame: i,
      x: i * 12 + (isEndpointOrAnchor ? 0 : jitter),
      y: 40 + (isEndpointOrAnchor ? 0 : -jitter),
      z: i * 15 + (isEndpointOrAnchor ? 0 : jitter * 0.8),
      scale: 1 + i * 0.03 + (isEndpointOrAnchor ? 0 : (i % 2 === 0 ? 0.04 : -0.04)),
      rotation: 0,
      rotX: 0,
      rotY: 0,
      score: 0.92
    });
  }

  const smoothed = smoothTrackedPoints(noisyPts, 10, 0.65);
  assert.equal(smoothed.length, noisyPts.length);
  // Anchor frame and endpoints must stay exact
  assert.equal(smoothed[0].x, noisyPts[0].x);
  assert.equal(smoothed[10].x, noisyPts[10].x);
  assert.equal(smoothed[10].y, noisyPts[10].y);
  assert.equal(smoothed[20].x, noisyPts[20].x);

  // Interior jitter deviation vs ideal trend (i * 12) should drop substantially
  const rawErr = Math.abs(noisyPts[5].x - 60);
  const smoothErr = Math.abs(smoothed[5].x - 60);
  assert.ok(smoothErr < rawErr * 0.5, `Expected jitter reduction: raw=${rawErr}, smooth=${smoothErr}`);

  // Pass-by 3D perspective text exit test
  const proj = createEmptyProject('RoadsideTrack', { width: 1280, height: 720, fps: 30, durationSec: 5 });
  const textLayer = TimelineEngine.createTextLayer(proj, 'Kafe Pinggir Jalan', 0, {
    startFrame: 0,
    endFrame: 120
  });
  const trackResult = {
    sourceLayerId: 'vid-src',
    anchorFrame: 15,
    startFrame: 15,
    endFrame: 55,
    avgConfidence: 0.91,
    points: Array.from({ length: 41 }, (_, i) => {
      const f = 15 + i;
      const sc = 1 + i * 0.02;
      return {
        frame: f,
        x: 120 + i * 7.5,
        y: 60 + i * 2.1,
        z: Number((650 * (1 - 1 / sc)).toFixed(1)),
        scale: Number(sc.toFixed(3)),
        rotation: 0,
        rotX: 0,
        rotY: 0,
        score: 0.91
      };
    })
  };

  const applied = TrackerEngine.applyTrackToLayer(textLayer, trackResult, {
    offsetX: 0,
    offsetY: 0,
    applyScale: true,
    use3DDepth: true,
    applyTilt3D: false,
    autoTrim: true,
    maxEndFrame: 90,
    exitMode: 'passBy'
  });

  assert.equal(applied, true);
  assert.equal(textLayer.startFrame, 15);
  // 40-frame track tail ~10 frames => endFrame extends past 55 up to <= 90
  assert.ok(textLayer.endFrame > 55 && textLayer.endFrame <= 90, `Unexpected endFrame ${textLayer.endFrame}`);
  // 3D depth Z keyframes created and increasing as camera approaches
  assert.ok(textLayer.keyframes.z.length >= 41);
  assert.ok(textLayer.keyframes.z[textLayer.keyframes.z.length - 1].value > textLayer.keyframes.z[0].value);
  // Smooth multi-point fade out spanning >= 12 frames down to 0
  const opKfs = textLayer.keyframes.opacity;
  assert.ok(opKfs.length === 3, `Expected 3-point smooth opacity fade, got ${opKfs.length}`);
  assert.equal(opKfs[0].value, 1);
  assert.ok(opKfs[1].value > 0.3 && opKfs[1].value < 0.7);
  assert.equal(opKfs[2].value, 0);
  assert.ok(opKfs[2].frame - opKfs[0].frame >= 12, 'Fade-out should span at least 12 frames');
  assert.equal(textLayer.pinnedSourceLayerId, 'vid-src');
});

test('Timeline left-anchored ruler beside wheel column & dynamic playhead/clip alignment across scroll and zoom', () => {
  const fps = 30;
  // Exact scenario: 2s 20f (F80) to 5s 13f (F163)
  const itemStartFrame = 2 * fps + 20; // 80
  const itemEndFrame = 5 * fps + 13;   // 163

  const viewports = [292, 360, 412, 768];
  const zooms = [0.5, 0.72, 1.5, 2.5, 6.0, 14.0];

  for (const vw of viewports) {
    const padLeft = computeCenterPadLeft(vw);
    assert.equal(padLeft, TIMELINE_LEFT_PAD);
    assert.equal(frameToTimelineX(0, 0.72, padLeft), TIMELINE_LEFT_PAD);

    for (const pxPerFrame of zooms) {
      const clipLeftContentX = frameToTimelineX(itemStartFrame, pxPerFrame, padLeft);
      const clipWidthPx = Math.max(4, (itemEndFrame - itemStartFrame) * pxPerFrame);
      const clipRightContentX = clipLeftContentX + clipWidthPx;

      for (const scrollLeft of [0, 32, 140]) {
        // Playhead tracks frame 1:1 with ruler and clips regardless of scroll offset
        for (const playheadFrame of [0, 45, itemStartFrame, 121, itemEndFrame]) {
          const playheadViewportX = frameToTimelineX(playheadFrame, pxPerFrame, padLeft) - scrollLeft;
          const expectedAtFrame = padLeft + playheadFrame * pxPerFrame - scrollLeft;
          assert.ok(Math.abs(playheadViewportX - expectedAtFrame) < 1e-6);
        }

        // Ruler tick X and clip start/end X stay 100% locked across scroll & zoom
        const rulerStartViewportX = frameToTimelineX(itemStartFrame, pxPerFrame, padLeft) - scrollLeft;
        const rulerEndViewportX = frameToTimelineX(itemEndFrame, pxPerFrame, padLeft) - scrollLeft;
        const clipStartViewportX = clipLeftContentX - scrollLeft;
        const clipEndViewportX = clipRightContentX - scrollLeft;

        assert.ok(Math.abs(clipStartViewportX - rulerStartViewportX) < 1e-6);
        assert.ok(Math.abs(clipEndViewportX - rulerEndViewportX) < 1e-6);
        assert.equal(Math.round(timelineXToFrame(clipLeftContentX, pxPerFrame, padLeft)), itemStartFrame);
        assert.equal(Math.round(timelineXToFrame(clipRightContentX, pxPerFrame, padLeft)), itemEndFrame);
      }
    }
  }

  // Verify pinch zoom smoothly transitions ruler ticks from 5s/10s overview to 1s steps (1,2,3,4,5s...)
  const overviewTicks = computeDynamicRulerTicks(0.72, fps); // 21.6 px/s
  assert.ok(overviewTicks.labelFrames >= fps * 2, `Overview should use multi-second labels, got ${overviewTicks.labelFrames}f`);
  const zoomedInTicks = computeDynamicRulerTicks(2.0, fps); // 60 px/s
  assert.equal(zoomedInTicks.labelFrames, fps, 'Zoomed in should label every 1 second (1s, 2s, 3s, 4s, 5s...)');
});

test('ProjectStorage preserves normalized track zoneOrder across serialize/deserialize', () => {
  const proj = createEmptyProject('ZoneOrderProj', { fps: 30 });
  assert.deepEqual(proj.settings.zoneOrder, ['overlay', 'main', 'audio']);

  proj.settings.zoneOrder = ['audio', 'main', 'overlay'];
  const restored = deserializeProject(serializeProject(proj));
  assert.deepEqual(restored.settings.zoneOrder, ['audio', 'main', 'overlay']);

  // Invalid / partial zoneOrder entries are sanitized cleanly
  const corrupted = JSON.parse(serializeProject(proj));
  corrupted.settings.zoneOrder = ['main', 'bogus', 'main'];
  const sanitized = deserializeProject(corrupted);
  assert.deepEqual(sanitized.settings.zoneOrder, ['main', 'overlay', 'audio']);
});

test('TimelineEngine.getPlayheadMaxFrame clamps playhead strictly to the end of the last timeline item', () => {
  const proj = createEmptyProject('PlayheadLimitProj', { fps: 30, durationSec: 10 }); // durationFrames = 300
  assert.equal(TimelineEngine.getPlayheadMaxFrame(proj), 0, 'Empty timeline should limit playhead to frame 0');

  const clipA = TimelineEngine.createMediaLayer(proj, { id: 'vid1', type: 'video', name: 'Clip A', durationMs: 3000 }, 0);
  const clipB = TimelineEngine.createMediaLayer(proj, { id: 'img1', type: 'image', name: 'Clip B', durationMs: 2500 }, 90);
  proj.layers.push(clipA, clipB);
  assert.equal(TimelineEngine.getPlayheadMaxFrame(proj), 165);

  // Even when project.durationFrames has extra trailing padding (e.g. 300), playhead max stops at 165
  assert.equal(proj.durationFrames, 300);
  const cuts = TimelineEngine.getCutPointFrames(proj);
  assert.ok(!cuts.includes(300), 'Cut points must not jump past the last item end into padded duration');
  assert.ok(cuts.includes(165));

  // Trimming last item shorter shrinks playhead max immediately
  clipB.endFrame = 132;
  assert.equal(TimelineEngine.getPlayheadMaxFrame(proj), 132);

  // Removing last item updates playhead max to remaining last item
  proj.layers = proj.layers.filter((l) => l.id !== clipB.id);
  assert.equal(TimelineEngine.getPlayheadMaxFrame(proj), 90);
});

test('Animation catalog separates Text animations from shared Video/Image per-item animations', () => {
  const proj = createEmptyProject('AnimCatalogProj', { fps: 30, width: 1080, height: 1920 });
  const videoAll = getAnimationCatalogForLayerType('video').map((p) => p.id);
  const imageAll = getAnimationCatalogForLayerType('image').map((p) => p.id);
  assert.deepEqual(videoAll, imageAll, 'Video and Image layers must share identical per-item animation presets');

  const textAll = getAnimationCatalogForLayerType('text').map((p) => p.id);
  assert.ok(textAll.includes('textPopBounce'), 'Text catalog includes textPopBounce');
  assert.ok(textAll.includes('textSlideUpFade'), 'Text catalog includes textSlideUpFade');
  assert.ok(textAll.includes('textPulseGlow'), 'Text catalog includes textPulseGlow');
  assert.ok(!textAll.includes('shake'), 'Text catalog excludes visual-only camera shake preset');
  assert.ok(!videoAll.includes('textTypeReveal'), 'Video/Image catalog excludes text-specific typewriter reveal');

  // Verify text animation presets generate valid keyframes on a text layer
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  textLayer.endFrame = 90;
  for (const presetId of ['textPopBounce', 'textSlideUpFade', 'textZoomFocus', 'textTypeReveal', 'textFadeDown', 'textZoomFadeOut', 'textPulseGlow', 'textWaveFloat', 'textWiggle']) {
    KeyframeEngine.applyPreset(textLayer, presetId, proj.width, proj.height, 24);
    const totalKfs = Object.values(textLayer.keyframes).reduce((sum, arr) => sum + arr.length, 0);
    assert.ok(totalKfs >= 2, `Preset ${presetId} should generate keyframes`);
  }
});

test('Strict click-and-hold timeline item activation requires holding before trim or drag so quick swipes scroll cleanly', () => {
  // Quick swipes or immediate drags WITHOUT holding must NEVER trigger move or trim
  assert.equal(shouldActivateClipHold({ mode: 'move', pointerType: 'touch', wasSelected: false, distPx: 5, elapsedMs: 40 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'move', pointerType: 'touch', wasSelected: true, distPx: 7, elapsedMs: 35 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'move', pointerType: 'touch', wasSelected: false, distPx: 14, elapsedMs: 45 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'move', pointerType: 'mouse', wasSelected: false, distPx: 4, elapsedMs: 20 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'left', pointerType: 'touch', distPx: 4, dx: -4, elapsedMs: 25 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'right', pointerType: 'touch', distPx: 6, dx: 6, elapsedMs: 90 }), false);

  // Moving too far before hold timer completes cancels hold activation
  assert.equal(shouldActivateClipHold({ mode: 'move', pointerType: 'touch', wasSelected: true, distPx: 15, elapsedMs: 200 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'left', pointerType: 'touch', distPx: 18, elapsedMs: 200 }), false);

  // Holding on the middle activates item move/track-reorder drag
  assert.equal(shouldActivateClipHold({ mode: 'move', pointerType: 'touch', wasSelected: true, distPx: 2, elapsedMs: 165 }), true);
  assert.equal(shouldActivateClipHold({ mode: 'move', pointerType: 'touch', wasSelected: false, distPx: 0, elapsedMs: 195 }), true);
  assert.equal(shouldActivateClipHold({ mode: 'move', pointerType: 'mouse', wasSelected: false, distPx: 2, elapsedMs: 145 }), true);

  // Holding on left/right ends requires full 400ms stationary hold (<= 8px drift) for both touch and mouse
  assert.equal(shouldActivateClipHold({ mode: 'left', pointerType: 'touch', distPx: 2, dx: -1, elapsedMs: 220 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'right', pointerType: 'mouse', distPx: 0, dx: 0, elapsedMs: 320 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'left', pointerType: 'touch', distPx: 11, dx: -11, elapsedMs: 450 }), false);
  assert.equal(shouldActivateClipHold({ mode: 'left', pointerType: 'touch', distPx: 2, dx: -1, elapsedMs: 410 }), true);
  assert.equal(shouldActivateClipHold({ mode: 'right', pointerType: 'mouse', distPx: 0, dx: 0, elapsedMs: 405 }), true);

  // Vertical edge auto-scroll math works symmetrically with horizontal edge auto-scroll
  assert.equal(computeEdgeAutoScrollDelta(200, 120, 360, 0, 26, 12), 0);
  assert.ok(computeEdgeAutoScrollDelta(128, 120, 360, 50, 26, 12) < 0);
  assert.ok(computeEdgeAutoScrollDelta(352, 120, 360, 50, 26, 12) > 0);
});

test('computeRulerWindow keeps ruler bitmap static inside buffered content window so scroll stays compositor-locked with clips', () => {
  // Standard timelines fit inside a single content-space canvas: zero redraws during scroll
  const small = computeRulerWindow({ totalWidth: 1600, viewportW: 360, scrollLeft: 420, dpr: 2, currentStart: 0, currentWidth: 1600 });
  assert.equal(small.windowStart, 0);
  assert.equal(small.windowWidth, 1600);
  assert.equal(small.needsRedraw, false);

  // Very long zoomed-in timelines use a 1920px (@dpr=2) sliding buffer window that stays locked without redrawing across normal swipes
  const initLong = computeRulerWindow({ totalWidth: 8000, viewportW: 360, scrollLeft: 1200, dpr: 2, currentStart: 0, currentWidth: 0 });
  assert.equal(initLong.windowWidth, 1920);
  assert.equal(initLong.needsRedraw, true);
  assert.ok(initLong.windowStart > 0 && initLong.windowStart < 1200);

  // Scrolling within safe buffer margins requires zero canvas redraws (compositor moves ruler & clips together)
  const midScroll = computeRulerWindow({
    totalWidth: 8000,
    viewportW: 360,
    scrollLeft: 1320,
    dpr: 2,
    currentStart: initLong.windowStart,
    currentWidth: initLong.windowWidth
  });
  assert.equal(midScroll.needsRedraw, false);
  assert.equal(midScroll.windowStart, initLong.windowStart);

  // Approaching buffer edge shifts window smoothly while maintaining exact content-coordinate alignment
  const farScroll = computeRulerWindow({
    totalWidth: 8000,
    viewportW: 360,
    scrollLeft: initLong.windowStart + initLong.windowWidth - 200,
    dpr: 2,
    currentStart: initLong.windowStart,
    currentWidth: initLong.windowWidth
  });
  assert.equal(farScroll.needsRedraw, true);
  assert.ok(farScroll.windowStart > initLong.windowStart);
});

test('Expanded In/Out/Combo animation templates generate valid keyframes and have matching CSS preview classes', () => {
  const proj = createEmptyProject('AllAnimTemplatesProj', { fps: 30, width: 1080, height: 1920 });
  const cssText = fs.readFileSync(new URL('../src/main/assets/www/css/studio.css', import.meta.url), 'utf8');

  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  textLayer.endFrame = 120;
  const videoLayer = TimelineEngine.createMediaLayer(proj, { id: 'v1', type: 'video', name: 'Clip 1', durationMs: 4000 }, 0);
  videoLayer.endFrame = 120;

  // Every catalog template must have a defined CSS preview class in studio.css and generate >=2 keyframes
  for (const item of ANIMATION_CATALOG) {
    assert.ok(item.animClass.startsWith('mf-anim-'), `Expected mf-anim-* class on ${item.id}`);
    assert.ok(cssText.includes(`.${item.animClass}`), `studio.css missing CSS rule for .${item.animClass}`);

    const target = item.target === 'text' ? textLayer : videoLayer;
    KeyframeEngine.clearPresetCategory(target, item.cat);
    KeyframeEngine.applyPreset(target, item.id, proj.width, proj.height, 24);
    const taggedCount = Object.values(target.keyframes || {})
      .flat()
      .filter((k) => k.presetTag === item.cat).length;
    assert.ok(taggedCount >= 2, `Preset ${item.id} (${item.cat}) should generate >=2 tagged keyframes, got ${taggedCount}`);
  }

  // Video and Image share exact In, Out, and Combo catalogs separately from Text
  for (const cat of ['in', 'out', 'combo']) {
    assert.deepEqual(
      getAnimationCatalogForLayerType('video', cat).map((x) => x.id),
      getAnimationCatalogForLayerType('image', cat).map((x) => x.id),
      `Video and Image ${cat} catalogs must stay identical`
    );
    assert.ok(getAnimationCatalogForLayerType('text', cat).length >= 5, `Text ${cat} catalog expanded`);
    assert.ok(getAnimationCatalogForLayerType('video', cat).length >= 9, `Video/Image ${cat} catalog expanded`);
  }
});

test('KeyframeEngine clamps short-clip In/Out preset durations cleanly without keyframe overlap and persists metadata', () => {
  const proj = createEmptyProject('ShortClipClampProj', { fps: 30, width: 1080, height: 1920 });
  const clip = TimelineEngine.createMediaLayer(proj, { id: 'img1', type: 'image', name: 'Short Img', durationMs: 1000 }, 0);
  clip.startFrame = 0;
  clip.endFrame = 30; // 1.0s total length

  // Apply 20f In then request 24f Out -> Out clamps to 10f so In (0..20) and Out (20..30) never collide
  KeyframeEngine.applyPreset(clip, 'rubberIn', proj.width, proj.height, 20);
  assert.equal(clip.presetInId, 'rubberIn');
  assert.equal(clip.presetInDurFrames, 20);

  KeyframeEngine.applyPreset(clip, 'tilt3DOut', proj.width, proj.height, 24);
  assert.equal(clip.presetOutId, 'tilt3DOut');
  assert.equal(clip.presetOutDurFrames, 10, 'Out duration should clamp cleanly to remaining 10f');

  const inFrames = Object.values(clip.keyframes).flat().filter((k) => k.presetTag === 'in').map((k) => k.frame);
  const outFrames = Object.values(clip.keyframes).flat().filter((k) => k.presetTag === 'out').map((k) => k.frame);
  assert.ok(Math.max(...inFrames) <= Math.min(...outFrames), 'In keyframes must finish at or before Out keyframes start');

  // Clearing Out cleans both presetOutId and presetOutDurFrames while keeping In intact
  KeyframeEngine.clearPresetCategory(clip, 'out');
  assert.equal(clip.presetOutId, null);
  assert.equal(clip.presetOutDurFrames, undefined);
  assert.equal(clip.presetInId, 'rubberIn');
  assert.equal(clip.presetInDurFrames, 20);

  // Batch preset applies across unlocked visual/text layers and respects clear mode
  const clip2 = TimelineEngine.createMediaLayer(proj, { id: 'img2', type: 'image', name: 'Img 2', durationMs: 3000 }, 30);
  const lockedClip = TimelineEngine.createMediaLayer(proj, { id: 'img3', type: 'image', name: 'Locked', durationMs: 3000 }, 120);
  lockedClip.locked = true;
  const applied = KeyframeEngine.applyBatchPreset([clip, clip2, lockedClip], 'fadeOut', proj.width, proj.height, 15, 'out');
  assert.equal(applied, 2);
  assert.equal(clip.presetOutId, 'fadeOut');
  assert.equal(clip2.presetOutId, 'fadeOut');
  assert.equal(lockedClip.presetOutId || null, null);
});

test('Overlay tracks sit above Main Track and Track 2 overlay item can drop cleanly onto Track 1 (topmost)', () => {
  const proj = createEmptyProject('ZoneAndReorderProj', { fps: 30, width: 1280, height: 720 });
  assert.deepEqual(proj.settings.zoneOrder, ['overlay', 'main', 'audio'], 'Default zone order places Overlay above Main Track');

  const mainClip = TimelineEngine.createMediaLayer(proj, { id: 'm_main', type: 'video', name: 'Main Clip', durationMs: 3000 }, 0, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, mainClip);

  const track1Overlay = TimelineEngine.createMediaLayer(proj, { id: 'm_ov1', type: 'image', name: 'Overlay Track 1', durationMs: 2000 }, 0, { trackRole: 'overlay' });
  const track2Overlay = TimelineEngine.createTextLayer(proj, 15);
  track2Overlay.name = 'Overlay Track 2';
  // Insert Track 1 and Track 2 overlays
  proj.layers.push(track1Overlay, track2Overlay);
  TimelineEngine.normalizeTrackZOrder(proj);

  // Overlays stay ahead of Main Track (indices 0..1 above Main Track at index 2)
  assert.equal(proj.layers[0].id, track1Overlay.id);
  assert.equal(proj.layers[1].id, track2Overlay.id);
  assert.equal(proj.layers[2].id, mainClip.id);

  // Drop Track 2 (index 1) onto Track 1 (targetLayerIndex = 0) and shift horizontally to frame 30
  const dropped = TimelineEngine.dropLayerInTimeline(proj, track2Overlay.id, {
    targetLayerIndex: 0,
    targetStartFrame: 30
  });
  assert.equal(dropped, true);
  assert.equal(proj.layers[0].id, track2Overlay.id, 'Track 2 should now be Track 1 (topmost overlay)');
  assert.equal(proj.layers[1].id, track1Overlay.id);
  assert.equal(proj.layers[2].id, mainClip.id, 'Main Track stays below Overlays');
  assert.equal(track2Overlay.startFrame, 30);
});

test('Low-end device optimizations: HistoryManager strips coverDataUrl, RendererEngine caps preview & prunes caches, AudioEngine keeps peaks', () => {
  const proj = createEmptyProject('PotatoPerfProj', { fps: 30, width: 1920, height: 1080, coverDataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(2048) });
  const hist = new HistoryManager(10);
  hist.pushSnapshot(proj);
  assert.ok(!hist.undoStack[0].includes('AAAA'), 'Undo snapshot should exclude heavy coverDataUrl string');
  proj.name = 'Modified Name';
  const undone = hist.undo(proj);
  assert.equal(undone.name, 'PotatoPerfProj');
  assert.equal(undone.coverDataUrl, proj.coverDataUrl, 'Cover should be preserved across undo');

  // Lightweight RendererEngine preview cap + decoder budget + cache pruning check
  const fakeCanvas = {
    width: 0,
    height: 0,
    style: {},
    getContext: (type) => (type === '2d' ? { clearRect: () => {} } : null),
    getBoundingClientRect: () => ({ width: 360, height: 202 })
  };
  const renderer = new RendererEngine(fakeCanvas, fakeCanvas);
  const previewDims = renderer.getPreviewCanvasSize(proj);
  assert.ok(Math.max(previewDims.width, previewDims.height) <= 854, 'Preview canvas side capped for smooth low-end GPU');
  assert.equal(Math.round((previewDims.width / previewDims.height) * 100), Math.round((16 / 9) * 100), 'Aspect ratio preserved');

  // Verify pruneUnusedCaches clears stale image, previewImage, and video fallback entries
  renderer.imageCache.set('dead_media', { dataset: {} });
  renderer.previewImageCache.set('dead_media', { url: 'x', canvas: {} });
  renderer.videoLastFrameCache.set('dead_media', { canvas: {}, width: 100, height: 100 });
  renderer.pruneUnusedCaches(proj);
  assert.equal(renderer.imageCache.has('dead_media'), false);
  assert.equal(renderer.previewImageCache.has('dead_media'), false);
  assert.equal(renderer.videoLastFrameCache.has('dead_media'), false);

  // AudioEngine pruneUnusedCaches frees stale PCM buffers while keeping lightweight peaks
  const audio = new AudioEngine();
  audio.buffers.set('dead_aud', { duration: 5 });
  audio.reversedBuffers.set('dead_aud', { duration: 5 });
  audio.peaks.set('dead_aud', [0.2, 0.8]);
  audio.pruneUnusedCaches(proj);
  assert.equal(audio.buffers.has('dead_aud'), false);
  assert.equal(audio.reversedBuffers.has('dead_aud'), false);
  assert.equal(audio.peaks.has('dead_aud'), true);
});

// Helper: draws repetitive vertical white fence slats + optional yellow landmark + optional occluder
function renderFenceSceneRgba(w, h, { slatShiftX = 0, yellowSlatIdx = 2, occludeRect = null } = {}) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // Dark textured background behind fence
      rgba[i] = 35; rgba[i + 1] = 48; rgba[i + 2] = 40; rgba[i + 3] = 255;
    }
  }
  const spacing = 26;
  for (let s = 0; s < 5; s++) {
    const cx = Math.round(20 + s * spacing + slatShiftX);
    for (let y = 18; y <= 82; y++) {
      for (let dx = -5; dx <= 5; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= w) continue;
        const i = (y * w + px) * 4;
        const isBevel = Math.abs(dx) === 5;
        let r = isBevel ? 200 : 238;
        let g = isBevel ? 202 : 240;
        let b = isBevel ? 205 : 244;
        // Small distinctive yellow paint mark ONLY on yellowSlatIdx (luminance similar to white!)
        if (s === yellowSlatIdx && Math.abs(dx) <= 3 && y >= 45 && y <= 55) {
          r = 250; g = 218; b = 22;
        }
        rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
      }
    }
  }
  if (occludeRect) {
    for (let y = occludeRect.y0; y <= occludeRect.y1; y++) {
      if (y < 0 || y >= h) continue;
      for (let x = occludeRect.x0; x <= occludeRect.x1; x++) {
        if (x < 0 || x >= w) continue;
        const i = (y * w + x) * 4;
        rgba[i] = 34; rgba[i + 1] = 36; rgba[i + 2] = 42; rgba[i + 3] = 255;
      }
    }
  }
  return { rgba, gray: extractGrayscale(rgba, w, h) };
}

test('HSV Color-Lock locks onto yellow-marked white fence slat among identical white neighbors and handles isoluminant marks', async () => {
  const w = 160;
  const h = 100;
  const f0 = renderFenceSceneRgba(w, h, { slatShiftX: 0, yellowSlatIdx: 2 });
  const targetX0 = 20 + 2 * 26; // slat 2 = x: 72
  const targetY0 = 50;

  const sig = extractColorSignature(f0.rgba, w, h, targetX0, targetY0, 9);
  assert.equal(sig.valid, true, 'Should detect yellow paint mark on white fence');
  assert.ok(sig.hue >= 35 && sig.hue <= 65, `Expected yellow hue ~50deg, got ${sig.hue}`);

  // Frame 1 shifts whole fence by +2px, AND we intentionally bias prediction halfway toward white neighbor slat 3 (+14px)
  const f1 = renderFenceSceneRgba(w, h, { slatShiftX: 2, yellowSlatIdx: 2 });
  const tpl = extractTemplatePatch(f0.gray, w, h, targetX0, targetY0, 9);
  const biasedPredX = targetX0 + 14; // nearer to wrong white slat (98) than yellow slat (74)!

  const lockedMatch = matchTemplateCoarseToFine(
    tpl, f1.gray, w, h, biasedPredX, targetY0, 20, false,
    { rgba: f1.rgba, chromaProfile: sig, colorWeight: 0.55 }
  );
  assert.ok(Math.abs(lockedMatch.x - (targetX0 + 2)) <= 1.6, `Color-Lock must select yellow slat (~74), got ${lockedMatch.x}`);
  assert.ok(lockedMatch.colorScore >= 0.7, `Expected strong color score, got ${lockedMatch.colorScore}`);
  assert.ok(evalColorAffinityAt(sig, f1.rgba, w, h, targetX0 + 2 + 26, targetY0, 9) < 0.15, 'Plain white neighbor slat has near-zero yellow affinity');

  // Isoluminant mark check: flat gray background + colored circle with IDENTICAL luminance (stdNorm < 5)
  const isoW = 80, isoH = 60;
  const isoTrack = new TrackerEngine(null);
  const resIso = await isoTrack.trackFrameSequence({
    width: isoW,
    height: isoH,
    startFrame: 0,
    minFrame: 0,
    maxFrame: 3,
    direction: 'forward',
    targetX: 0,
    targetY: 0,
    patchRadius: 6,
    searchRadius: 14,
    trackScale: false,
    trackTilt3D: false,
    colorLock: 'on',
    captureFrame: async (f) => {
      const rgba = new Uint8ClampedArray(isoW * isoH * 4);
      const cx = 40 + f * 3;
      const cy = 30;
      for (let y = 0; y < isoH; y++) {
        for (let x = 0; x < isoW; x++) {
          const i = (y * isoW + x) * 4;
          const inside = Math.hypot(x - cx, y - cy) <= 5;
          // Luma ~= 140 everywhere, but cyan vs gray chromatic difference
          rgba[i] = inside ? 50 : 140;
          rgba[i + 1] = inside ? 190 : 140;
          rgba[i + 2] = inside ? 190 : 140;
          rgba[i + 3] = 255;
        }
      }
      return { rgba, gray: extractGrayscale(rgba, isoW, isoH) };
    }
  });
  assert.equal(resIso.points.length, 4);
  assert.equal(resIso.colorLockUsed, true);
  assert.ok(resIso.points[3].x >= 7, `Isoluminant target tracked to x~9, got ${resIso.points[3].x}`);
});

test('Occlusion Coast Mode predicts smoothly when walker blocks fence and re-acquires cleanly after uncovered', async () => {
  const w = 160;
  const h = 100;
  const tracker = new TrackerEngine(null);

  // Yellow slat (index 1) starts at x = 20 + 26 = 46 (proj x = -34) and moves +3px/frame across frames 0..10
  // Frames 4, 5, 6 are completely occluded by a foreground walker block covering x: 15..145, y: 10..90
  const res = await tracker.trackFrameSequence({
    sourceLayerId: 'vid_walk',
    width: w,
    height: h,
    projWidth: w,
    projHeight: h,
    analysisScale: 1,
    startFrame: 0,
    minFrame: 0,
    maxFrame: 10,
    direction: 'forward',
    targetX: 20 + 1 * 26 - w / 2, // slat 1 = x:46 -> proj -34
    targetY: 0,
    patchRadius: 8,
    searchRadius: 20,
    trackScale: false,
    trackTilt3D: false,
    colorLock: 'auto',
    minConfidence: 0.55,
    maxCoastFrames: 6,
    captureFrame: async (f) => {
      const shift = f * 3;
      const isOccluded = f >= 4 && f <= 6;
      return renderFenceSceneRgba(w, h, {
        slatShiftX: shift, // slat 1 starts at x=46 (f=0), reaches x=76 (f=10)
        yellowSlatIdx: 1,
        occludeRect: isOccluded ? { x0: 15, x1: 145, y0: 10, y1: 90 } : null
      });
    }
  });

  assert.equal(res.points.length, 11, 'All 11 frames tracked + coasted without aborting mid-occlusion');
  assert.equal(res.coastedFrames, 3, 'Frames 4..6 should register as coasted');
  assert.equal(res.points[4].coasting, true);
  assert.equal(res.points[5].coasting, true);
  assert.equal(res.points[6].coasting, true);
  assert.equal(res.points[7].coasting, false, 'Frame 7 should re-acquire lock immediately after walker clears');
  assert.ok(res.points[10].score >= 0.72, `Re-acquired confidence should remain high, got ${res.points[10].score}`);
  const expectedFinalProjX = (46 + 10 * 3) - w / 2; // 76 - 80 = -4
  assert.ok(Math.abs(res.points[10].x - expectedFinalProjX) <= 2.5, `Expected final projX ~${expectedFinalProjX}, got ${res.points[10].x}`);
});

test('Roadside walking Pass-By Fade with True 3D Depth (Z) grows depth, fades out cleanly, and keeps text decoupled', () => {
  const proj = createEmptyProject('RoadsidePassByProj', { fps: 30, width: 1280, height: 720 });
  const vid = TimelineEngine.createMediaLayer(proj, { id: 'm_walk', type: 'video', name: 'Walk.mp4', durationMs: 4000 }, 0, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, vid);

  const track = {
    sourceLayerId: vid.id,
    anchorFrame: 0,
    startFrame: 0,
    endFrame: 45,
    avgConfidence: 0.91,
    colorLockUsed: true,
    colorSignature: { hex: '#FACC15', hue: 50, sat: 0.9 },
    coastedFrames: 0,
    points: Array.from({ length: 46 }, (_, f) => {
      const sc = 1 + f * 0.012;
      return {
        frame: f,
        x: 120 + f * 6.5,
        y: 30 + f * 1.4,
        z: 620 * (1 - 1 / sc),
        scale: sc,
        rotation: 0,
        rotX: 0,
        rotY: -8,
        score: 0.91
      };
    })
  };
  vid.trackData = track;

  const txt = TimelineEngine.createTextLayer(proj, 0);
  txt.textProps.text = 'PAGAR KUNING';
  TimelineEngine.addLayer(proj, txt);

  const ok = TrackerEngine.applyTrackToLayer(txt, track, {
    use3DDepth: true,
    applyTilt3D: true,
    applyScale: true,
    exitMode: 'passBy',
    maxEndFrame: vid.endFrame
  });
  assert.equal(ok, true);
  assert.equal(txt.pinnedSourceLayerId, vid.id);
  assert.ok(txt.keyframes.z.length >= 46, '3D depth Z keyframes populated');
  assert.ok(KeyframeEngine.getValueAtFrame(txt, 'z', 45, 0) > KeyframeEngine.getValueAtFrame(txt, 'z', 0, 0), 'Depth Z moves closer to camera as walker approaches');
  assert.ok(txt.endFrame > 45 && txt.endFrame <= vid.endFrame, 'Pass-by tail extends past tracked exit');
  assert.equal(KeyframeEngine.getValueAtFrame(txt, 'opacity', txt.endFrame, 1), 0, 'Text smoothly fades to 0 as it passes camera');

  // Decoupled anchor: changing text string leaves 3D track keyframes untouched
  const zBefore = txt.keyframes.z.length;
  txt.textProps.text = 'BELOK KANAN';
  assert.equal(txt.keyframes.z.length, zBefore);
});

test('Blender 3D Viewport Scene Orbit View stays isolated from Active Render Camera & Export framing', () => {
  const proj = createEmptyProject('SceneView3DProj', { fps: 30, width: 1280, height: 720 });
  proj.camera.enabled = true;
  KeyframeEngine.commitStaged3DCameraPose(proj.camera, 0, { x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0, zoom: 1.0 }, 'smooth');
  KeyframeEngine.commitStaged3DCameraPose(proj.camera, 30, { x: 120, y: -20, z: 180, rotX: -5, rotY: 18, rotZ: 0, zoom: 1.25 }, 'smooth');

  const fakeCanvas = {
    width: 640,
    height: 360,
    style: {},
    getContext: (t) => (t === '2d' ? { clearRect: () => {}, save: () => {}, restore: () => {} } : null),
    getBoundingClientRect: () => ({ width: 640, height: 360 })
  };
  const renderer = new RendererEngine(fakeCanvas, fakeCanvas);
  const sceneCam = { x: -80, y: 60, z: -320, rotX: -24, rotY: 42, rotZ: 0, zoom: 0.78 };
  renderer.setViewport3DState({
    enabled: true,
    tool: 'move',
    viewMode: 'scene',
    axisLock: 'z',
    sceneCam
  });

  // Preview (allowPending=true) in Scene Orbit Mode renders from sceneCam
  const previewCam = renderer.resolveEffectiveCamera(proj, 15, false, true);
  assert.equal(previewCam.rotY, 42);
  assert.equal(previewCam.z, -320);

  // Export (allowPending=false) MUST still render from Active Render Camera keyframes!
  const exportCam = renderer.resolveEffectiveCamera(proj, 30, false, false);
  assert.equal(exportCam.rotY, 18);
  assert.equal(exportCam.z, 180);
  assert.equal(exportCam.zoom, 1.25);
});

test('Roadside text pinning preserves custom offsetX & offsetY beside tracked color mark with perspective scaling', () => {
  const proj = createEmptyProject('OffsetPinProj', { fps: 30, width: 1280, height: 720 });
  const vid = TimelineEngine.createMediaLayer(proj, { id: 'm_road', type: 'video', name: 'Street.mp4', durationMs: 3000 }, 0, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, vid);

  const track = {
    sourceLayerId: vid.id,
    anchorFrame: 0,
    startFrame: 0,
    endFrame: 20,
    avgConfidence: 0.9,
    points: [
      { frame: 0, x: 100, y: 20, z: 0, scale: 1.0, rotation: 0, rotX: 0, rotY: 0, score: 0.92 },
      { frame: 20, x: 220, y: 40, z: 180, scale: 1.4, rotation: 0, rotX: 0, rotY: -6, score: 0.89 }
    ]
  };

  const txt = TimelineEngine.createTextLayer(proj, 0);
  txt.textProps.text = 'SAMPING PAGAR';
  TimelineEngine.addLayer(proj, txt);

  const ok = TrackerEngine.applyTrackToLayer(txt, track, {
    offsetX: -80,
    offsetY: -50,
    applyScale: true,
    use3DDepth: true,
    exitMode: 'passBy',
    maxEndFrame: vid.endFrame
  });
  assert.equal(ok, true);
  assert.equal(KeyframeEngine.getValueAtFrame(txt, 'x', 0, 0), 20);
  assert.equal(KeyframeEngine.getValueAtFrame(txt, 'y', 0, 0), -30);
  // At frame 20 (scale = 1.4) with True 3D Depth, world X = (pt.x + offsetX * sc) / sc so WebGL projects to pt.x + offsetX * sc
  assert.equal(KeyframeEngine.getValueAtFrame(txt, 'x', 20, 0), Number(((220 + -80 * 1.4) / 1.4).toFixed(1)));
  assert.equal(KeyframeEngine.getValueAtFrame(txt, 'y', 20, 0), Number(((40 + -50 * 1.4) / 1.4).toFixed(1)));

  // Also verify 2D scaled fallback (use3DDepth: false) applies offsetX * scale directly
  const txt2d = TimelineEngine.createTextLayer(proj, 0);
  TimelineEngine.addLayer(proj, txt2d);
  TrackerEngine.applyTrackToLayer(txt2d, track, {
    offsetX: -80,
    offsetY: -50,
    applyScale: true,
    use3DDepth: false,
    exitMode: 'none'
  });
  assert.equal(KeyframeEngine.getValueAtFrame(txt2d, 'x', 20, 0), Number((220 + -80 * 1.4).toFixed(1)));
  assert.equal(KeyframeEngine.getValueAtFrame(txt2d, 'y', 20, 0), Number((40 + -50 * 1.4).toFixed(1)));
});

test('TimelineView resolvePlayheadScrollLeft preserves right-panned scroll after zoom & re-render', () => {
  // Simulates zooming in and panning right (scrollLeft = 480) while playhead is at frame 0 (targetX = 0):
  // re-rendering timeline tracks or clips (autoScroll: false) MUST NOT snap scrollLeft back to 0.
  assert.equal(
    resolvePlayheadScrollLeft({
      targetX: 0,
      currentScrollLeft: 480,
      viewportWidth: 360,
      maxScroll: 1200,
      autoScroll: false,
      manualPanActive: false,
      forceAutoScroll: false,
      frame: 0
    }),
    null
  );

  // During active manual touch/scroll pan inertia, automatic playback follow yields unless explicitly forced
  assert.equal(
    resolvePlayheadScrollLeft({
      targetX: 900,
      currentScrollLeft: 480,
      viewportWidth: 360,
      maxScroll: 1200,
      autoScroll: true,
      manualPanActive: true,
      forceAutoScroll: false,
      frame: 120
    }),
    null
  );

  // Forced seek/autoScroll when playhead passes right viewport edge advances scroll cleanly
  const advanceScroll = resolvePlayheadScrollLeft({
    targetX: 900,
    currentScrollLeft: 480,
    viewportWidth: 360,
    maxScroll: 1200,
    autoScroll: true,
    manualPanActive: false,
    forceAutoScroll: false,
    frame: 120
  });
  assert.equal(advanceScroll, 900 - Math.round(360 * 0.25));

  // Explicit reset/seek back to frame 0 (forceAutoScroll: true) brings playhead back into view
  assert.equal(
    resolvePlayheadScrollLeft({
      targetX: 0,
      currentScrollLeft: 480,
      viewportWidth: 360,
      maxScroll: 1200,
      autoScroll: true,
      manualPanActive: true,
      forceAutoScroll: true,
      frame: 0
    }),
    0
  );
});

test('Adjustment effect layers preserve Main Track Z-order, playhead bounds, and render safely across all effect presets', () => {
  const proj = createEmptyProject('EffectPlayProj', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const mainVid = TimelineEngine.createMediaLayer(
    proj,
    { id: 'vid_main', name: 'Main.mp4', type: 'video', width: 1080, height: 1920, durationMs: 4000 },
    0,
    { trackRole: 'main' }
  );
  TimelineEngine.addToMainTrack(proj, mainVid);

  const adj = TimelineEngine.createAdjustmentLayer(proj, 15, {
    durationFrames: 75,
    name: 'Flash Effect',
    adjustmentKind: 'effect'
  });
  adj.vfx = { type: 'flashPulse', intensity: 0.75, speed: 1.0, active: true };
  TimelineEngine.addLayer(proj, adj);
  TimelineEngine.normalizeTrackZOrder(proj);

  // Adjustment effect sits above Main Track without mutating or shortening video bounds
  const adjIdx = proj.layers.findIndex((l) => l.id === adj.id);
  const vidIdx = proj.layers.findIndex((l) => l.id === mainVid.id);
  assert.ok(adjIdx >= 0 && vidIdx > adjIdx);
  assert.equal(mainVid.startFrame, 0);
  assert.equal(mainVid.endFrame, 120);
  assert.equal(TimelineEngine.getPlayheadMaxFrame(proj), 120);

  // Exercise Canvas2D fallback across every VIDEO_EFFECT_PRESETS entry (including shakeCam, flashPulse, strobeBlack, zoomBlur)
  const makeMock2dCtx = (canvas) => ({
    canvas,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    filter: 'none',
    save: () => {},
    restore: () => {},
    setTransform: () => {},
    scale: () => {},
    translate: () => {},
    rotate: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {},
    rect: () => {},
    clip: () => {},
    fill: () => {},
    stroke: () => {},
    clearRect: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    fillText: () => {},
    drawImage: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} })
  });
  const makeMockCanvas = (w = 320, h = 568) => {
    const c = { width: w, height: h, style: {}, getBoundingClientRect: () => ({ width: w, height: h }) };
    const ctx = makeMock2dCtx(c);
    c.getContext = (t) => (t === '2d' ? ctx : null);
    return c;
  };

  const prevDocument = globalThis.document;
  globalThis.document = { createElement: () => makeMockCanvas() };
  try {
    const mainCanvas = makeMockCanvas();
    const renderer = new RendererEngine(mainCanvas, makeMockCanvas());
    renderer._adj2dCanvas = makeMockCanvas();

    const mediaMap = new Map();
    const shapeLayer = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
    shapeLayer.endFrame = 120;
    TimelineEngine.addLayer(proj, shapeLayer);
    TimelineEngine.normalizeTrackZOrder(proj);

    for (const preset of VIDEO_EFFECT_PRESETS) {
      adj.vfx = { type: preset.id, intensity: 0.7, speed: 1.2, active: true };
      assert.doesNotThrow(() => {
        renderer.renderCanvas2DFallback(mainCanvas.getContext('2d'), proj, 30, mediaMap, 320, 568, false, true);
      }, `Expected Canvas2D effect fallback not to throw for preset "${preset.id}"`);
    }
  } finally {
    globalThis.document = prevDocument;
  }
});

test('Ease curve math and template SVG thumbnails stay finite across presets and invalid inputs', () => {
  assert.equal(evalCubicBezier(0.5, Number.NaN, Number.POSITIVE_INFINITY, 0.58, 1) >= 0, true);
  assert.equal(Number.isFinite(applyEasing(0.5, 'cubicBezier', [0, 0, 0, 1])), true);
  assert.equal(Number.isFinite(applyEasing(Number.NaN, 'easeOutBack', [0.34, 1.45, 0.64, 1])), true);
  assert.equal(Number.isFinite(applyEasing(0.4, 'anticipate', [0.36, -0.35, 0.65, 1])), true);

  const panelsStub = {
    getBezierForEasingMode: PanelsUI.prototype.getBezierForEasingMode,
    buildEaseCurveThumbSvg: PanelsUI.prototype.buildEaseCurveThumbSvg
  };
  assert.deepEqual(panelsStub.getBezierForEasingMode('cubicBezier', [0, 0, 0, 1]), [0, 0, 0, 1]);

  for (const mode of ['linear', 'easeIn', 'easeOut', 'easeInOut', 'spring']) {
    const svg = panelsStub.buildEaseCurveThumbSvg(mode, panelsStub.getBezierForEasingMode(mode));
    assert.ok(svg.includes('<svg') && svg.includes('<path d="M '), `Expected SVG thumbnail for ${mode}`);
    assert.ok(!svg.includes('NaN'), `SVG thumbnail for ${mode} must not contain NaN`);
  }
  for (const bp of CUBIC_BEZIER_PRESETS) {
    const svg = panelsStub.buildEaseCurveThumbSvg('cubicBezier', bp.bezier);
    assert.ok(svg.includes('class="mf-ease-thumb-svg"') && svg.includes(' C '), `Expected Bezier curve path for ${bp.id}`);
    assert.ok(!svg.includes('NaN'), `SVG thumbnail for ${bp.id} must not contain NaN`);
  }
});

test('KeyframeEngine preset curve helpers target item animation keyframes regardless of playhead position', () => {
  const proj = createEmptyProject('EaseItemProj', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const vid = TimelineEngine.createMediaLayer(
    proj,
    { id: 'vid_1', name: 'Clip.mp4', type: 'video', width: 1080, height: 1920, durationMs: 4000 },
    0,
    { trackRole: 'main' }
  );
  TimelineEngine.addToMainTrack(proj, vid);

  // fadeIn animates opacity only (not x), so primary prop should resolve to opacity
  KeyframeEngine.applyPreset(vid, 'fadeIn', proj.width, proj.height, 24);
  assert.equal(KeyframeEngine.getPrimaryPresetProp(vid, 'in'), 'opacity');

  const updated = KeyframeEngine.setPresetCategoryCurve(vid, 'in', 'cubicBezier', [0.34, 1.45, 0.64, 1]);
  assert.ok(updated >= 2);
  const curve = KeyframeEngine.getPresetCategoryCurve(vid, 'in', 'x');
  assert.equal(curve.prop, 'opacity');
  assert.equal(curve.easing, 'cubicBezier');
  assert.deepEqual(curve.bezier, [0.34, 1.45, 0.64, 1]);

  // Mid-segment and end-frame segment lookup should still resolve start keyframe cleanly
  const segStartMid = KeyframeEngine.getSegmentStartKeyframeAtOrBefore(vid, 'opacity', 10);
  const segStartEnd = KeyframeEngine.getSegmentStartKeyframeAtOrBefore(vid, 'opacity', 24);
  assert.equal(segStartMid.frame, 0);
  assert.equal(segStartEnd.frame, 0);
});

test('RendererEngine clears stale video preview seek locks and sanitizes non-finite transforms on playback start', () => {
  const makeMock2dCtx = (canvas) => ({ canvas, save() {}, restore() {}, clearRect() {}, fillRect() {} });
  const makeMockCanvas = (w = 320, h = 568) => {
    const c = { width: w, height: h, style: {}, getBoundingClientRect: () => ({ width: w, height: h }) };
    const ctx = makeMock2dCtx(c);
    c.getContext = (t) => (t === '2d' ? ctx : null);
    return c;
  };
  const renderer = new RendererEngine(makeMockCanvas(), makeMockCanvas());
  const proj = createEmptyProject('VidRecoverProj', { width: 1080, height: 1920, fps: 30, durationSec: 5 });
  const vidLayer = TimelineEngine.createMediaLayer(
    proj,
    { id: 'vid_r', name: 'Clip.mp4', type: 'video', width: 1080, height: 1920, durationMs: 4000 },
    0,
    { trackRole: 'main' }
  );
  vidLayer.transform.scaleX = Number.NaN;
  vidLayer.transform.opacity = Number.NaN;
  TimelineEngine.addToMainTrack(proj, vidLayer);

  const safeTf = renderer.resolveEffectiveTransform(proj, vidLayer, 10, new Map(), 1080, 1920);
  assert.equal(Number.isFinite(safeTf.scaleX), true);
  assert.equal(Number.isFinite(safeTf.opacity), true);

  let playCalls = 0;
  const mockVid = {
    currentTime: 0.1,
    duration: 4.0,
    readyState: 2,
    networkState: 1,
    paused: true,
    seeking: true,
    ended: false,
    playbackRate: 1,
    muted: false,
    isConnected: true,
    dataset: { srcUrl: 'mock://clip.mp4' },
    _pendingSeekTime: 1.5,
    _pendingPlayTargetTime: 1.5,
    _playInFlight: true,
    _playInFlightSinceMs: 123,
    _stallCount: 3,
    _forceScratchCopy: true,
    _armVfc: () => {},
    play: () => {
      playCalls++;
      mockVid.paused = false;
      return Promise.resolve();
    },
    pause: () => {
      mockVid.paused = true;
    }
  };
  renderer.videoCache.set('vid_r', mockVid);
  renderer.resetVideoPlayTransientState();
  assert.equal(mockVid._pendingSeekTime, null);
  assert.equal(mockVid._playInFlight, false);
  assert.equal(mockVid._stallCount, 0);

  const mediaMap = new Map([['vid_r', { id: 'vid_r', type: 'video', url: 'mock://clip.mp4', element: mockVid, durationMs: 4000 }]]);
  renderer.syncVideoPlayback(proj, 15, mediaMap, true, 1);
  assert.equal(playCalls, 1);
  assert.equal(mockVid._wantsPlay, true);
  assert.equal(mockVid._pendingSeekTime, null);
});

test('editor.html and app.js remove canvas FPS/ratio & grid HUD and consolidate tools, Settings, and Export in header hamburger dropdown', () => {
  const html = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  assert.equal(html.includes('id="hudResFps"'), false);
  assert.equal(html.includes('id="btnToggleGrid"'), false);
  assert.equal(html.includes('mf-preview-hud-top'), false);

  assert.equal(appJs.includes('hudResFps'), false);
  assert.equal(appJs.includes('btnToggleGrid'), false);

  const headerStart = html.indexOf('<header class="mf-toolbar');
  const headerEnd = html.indexOf('</header>', headerStart);
  assert.ok(headerStart !== -1 && headerEnd > headerStart, 'Expected <header class="mf-toolbar"> block');
  const toolbarBlock = html.slice(headerStart, headerEnd);

  const idxHam = toolbarBlock.indexOf('id="btnToolbarHamburger"');
  const idxSpec = toolbarBlock.indexOf('id="btnQuickExportSpec"');
  const idxTrack = toolbarBlock.indexOf('id="btnOpenTrackerQuick"');
  const idx2d = toolbarBlock.indexOf('id="btnPreviewMode2D"');
  const idx3d = toolbarBlock.indexOf('id="btnResetCameraQuick"');
  const idxSettings = toolbarBlock.indexOf('id="btnProjectSettings"');
  const idxExport = toolbarBlock.indexOf('id="btnOpenExport"');

  assert.ok(idxHam > -1, 'Expected single header hamburger button #btnToolbarHamburger');
  assert.ok(idxSpec > idxHam && idxTrack > idxSpec && idx2d > idxTrack && idx3d > idx2d, 'Expected spec, Track, and 2D/3D inside hamburger menu');
  assert.ok(idxSettings > idx3d && idxExport > idxSettings, 'Expected Settings and Export consolidated inside hamburger menu');
});

test('RendererEngine mid-timeline resilience: seeking/error video fallback, safe texture upload, and memory pressure budget', () => {
  const makeMock2dCtx = (canvas) => ({ canvas, save() {}, restore() {}, clearRect() {}, fillRect() {} });
  const makeMockCanvas = (w = 320, h = 568) => {
    const c = { width: w, height: h, style: {}, getBoundingClientRect: () => ({ width: w, height: h }) };
    const ctx = makeMock2dCtx(c);
    c.getContext = (t) => (t === '2d' ? ctx : null);
    return c;
  };
  const renderer = new RendererEngine(makeMockCanvas(), makeMockCanvas());
  const proj = createEmptyProject('MidTimelineResilience', { width: 1080, height: 1920, fps: 30, durationSec: 6 });
  const vidLayer = TimelineEngine.createMediaLayer(
    proj,
    { id: 'vid_mid', name: 'Mid.mp4', type: 'video', width: 1080, height: 1920, durationMs: 4000 },
    0,
    { trackRole: 'main' }
  );
  TimelineEngine.addToMainTrack(proj, vidLayer);

  const cachedCanvas = makeMockCanvas(360, 640);
  cachedCanvas._mfVersion = 7;
  renderer.videoLastFrameCache.set('vid_mid', { canvas: cachedCanvas, width: 1080, height: 1920 });

  const mockVid = {
    tagName: 'VIDEO',
    currentTime: 1.2,
    duration: 4.0,
    readyState: 3,
    networkState: 1,
    paused: false,
    seeking: true,
    ended: false,
    videoWidth: 1080,
    videoHeight: 1920,
    isConnected: true,
    dataset: { srcUrl: 'mock://mid.mp4' },
    _hasMediaError: false,
    _armVfc: () => {},
    play: () => Promise.resolve(),
    pause: () => {}
  };
  renderer.videoCache.set('vid_mid', mockVid);
  const mediaMap = new Map([['vid_mid', { id: 'vid_mid', type: 'video', url: 'mock://mid.mp4', durationMs: 4000 }]]);

  // While seeking, prefer cached last frame rather than blank or partially decoded video
  const seekingDrawable = renderer.resolveLayerDrawable(vidLayer, 36, 30, mediaMap);
  assert.equal(seekingDrawable?.el, cachedCanvas);

  // When not seeking and healthy, return live video element
  mockVid.seeking = false;
  const liveDrawable = renderer.resolveLayerDrawable(vidLayer, 36, 30, mediaMap);
  assert.equal(liveDrawable?.el, mockVid);

  // When video has an error flag, fall back to last frame cache instead of drawing dead video
  mockVid._hasMediaError = true;
  const erroredDrawable = renderer.resolveLayerDrawable(vidLayer, 36, 30, mediaMap);
  assert.equal(erroredDrawable?.el, cachedCanvas);

  // Memory pressure level 60 should keep at least 2 decoders and retain videoLastFrameCache
  renderer.handleMemoryPressure(60, proj, 36);
  assert.ok(renderer.maxVideoDecoders >= 2);
  assert.equal(renderer.videoLastFrameCache.has('vid_mid'), true);

  // resetVideoPlayTransientState restores decoder budget >= 3 and clears _hasMediaError
  renderer.resetVideoPlayTransientState();
  assert.ok(renderer.maxVideoDecoders >= 3);
  assert.equal(mockVid._hasMediaError, false);

  // getOrCreateTexture should safely handle 0x0 sources and failing drawImage/texImage2D uploads without throwing
  const texUploads = [];
  const fakeGl = {
    TEXTURE0: 0,
    TEXTURE_2D: 1,
    TEXTURE_MIN_FILTER: 2,
    TEXTURE_MAG_FILTER: 3,
    TEXTURE_WRAP_S: 4,
    TEXTURE_WRAP_T: 5,
    LINEAR: 6,
    CLAMP_TO_EDGE: 7,
    RGBA: 8,
    UNSIGNED_BYTE: 9,
    MAX_TEXTURE_SIZE: 10,
    activeTexture() {},
    createTexture() { return { id: 'tex1' }; },
    bindTexture() {},
    texParameteri() {},
    getParameter() { return 2048; },
    texImage2D(...args) {
      texUploads.push(args);
      if (args.length === 6 && args[5]?.tagName === 'VIDEO') {
        throw new Error('simulated WebGL video upload failure');
      }
    }
  };
  const compositor = { gl: fakeGl, textures: new Map(), textureMeta: new Map() };
  const zeroTex = renderer.getOrCreateTexture(compositor, 'zero_key', { videoWidth: 0, videoHeight: 0 });
  assert.ok(zeroTex, 'Expected valid placeholder texture for 0x0 source');
  const errTex = renderer.getOrCreateTexture(compositor, 'err_key', mockVid);
  assert.ok(errTex, 'Expected getOrCreateTexture not to throw on failing upload');
});

test('Editor Settings & Android NativeGpuPreviewView support Native GPU vs WebView mode switching', () => {
  const editorHtml = fs.readFileSync(new URL('../src/main/assets/www/editor.html', import.meta.url), 'utf8');
  const studioCss = fs.readFileSync(new URL('../src/main/assets/www/css/studio.css', import.meta.url), 'utf8');
  const appSrc = fs.readFileSync(new URL('../src/main/assets/www/js/app.js', import.meta.url), 'utf8');
  const mainAct = fs.readFileSync(new URL('../src/main/java/com/example/MainActivity.kt', import.meta.url), 'utf8');
  const nativeView = fs.readFileSync(new URL('../src/main/java/com/example/NativeGpuPreviewView.kt', import.meta.url), 'utf8');

  assert.ok(editorHtml.includes('id="selSettingPlayerEngine"'));
  assert.ok(editorHtml.includes('id="chkSettingGpuAccel"'));
  assert.ok(studioCss.includes('html.mf-native-gpu-active'));
  assert.ok(appSrc.includes('applyPlayerEngineConfig('));
  assert.ok(appSrc.includes('syncNativePreviewViewport('));

  assert.ok(mainAct.includes('fun setNativePreviewConfig('));
  assert.ok(mainAct.includes('fun updateNativePreviewViewport('));
  assert.ok(mainAct.includes('fun renderNativePreviewScene('));
  assert.ok(mainAct.includes('fun getNativePlayerCapabilities('));

  assert.ok(nativeView.includes('GL_TEXTURE_EXTERNAL_OES'));
  assert.ok(nativeView.includes('MediaCodec'));
  assert.ok(nativeView.includes('startCodecWithFallback'));
  assert.ok(nativeView.includes('GL_RENDERER'));
});

test('RendererEngine.buildNativeGpuScene offloads contiguous bottom media + masks/blur/grain + prewarm and stops at Text overlay', () => {
  const makeMockCanvas = (w = 320, h = 568) => {
    const c = { width: w, height: h, style: {}, getBoundingClientRect: () => ({ width: w, height: h }) };
    c.getContext = (t) => (t === '2d' ? { canvas: c, save() {}, restore() {}, clearRect() {}, fillRect() {} } : null);
    return c;
  };
  const renderer = new RendererEngine(makeMockCanvas(), makeMockCanvas());
  renderer.setGpuPreference(true, 'auto');
  assert.equal(renderer.maxPreviewSide, 960);

  const proj = createEmptyProject('NativeOffloadProj', { width: 1080, height: 1920, fps: 30, durationSec: 8 });
  const v1 = TimelineEngine.createMediaLayer(proj, { id: 'm_v1', name: 'Clip1.mp4', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 0, { trackRole: 'main' });
  v1.fx.blur = 1.5;
  v1.fx.sharpen = 0.3;
  v1.fx.grain = 0.2;
  v1.mask = { type: 'circle', offsetX: 0, offsetY: 0, scaleX: 0.8, scaleY: 0.8, rotation: 15, feather: 0.05, invert: false };
  const v2 = TimelineEngine.createMediaLayer(proj, { id: 'm_v2', name: 'Clip2.mp4', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 30, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, v1);
  TimelineEngine.addToMainTrack(proj, v2);
  v1.startFrame = 0; v1.endFrame = 44;
  v2.startFrame = 45; v2.endFrame = 120;

  const txtOverlay = TimelineEngine.createTextLayer(proj, 0);
  txtOverlay.startFrame = 0;
  txtOverlay.endFrame = 120;
  TimelineEngine.addLayer(proj, txtOverlay);
  TimelineEngine.normalizeTrackZOrder(proj);

  const mediaMap = new Map([
    ['m_v1', { id: 'm_v1', type: 'video', fileName: 'clip1.mp4', url: 'https://appassets.androidplatform.net/media/clip1.mp4', width: 1080, height: 1920, durationMs: 3000 }],
    ['m_v2', { id: 'm_v2', type: 'video', fileName: 'clip2.mp4', url: 'https://appassets.androidplatform.net/media/clip2.mp4', width: 1080, height: 1920, durationMs: 3000 }]
  ]);

  const offload = renderer.buildNativeGpuScene(proj, 15, mediaMap, true, true, true);
  assert.equal(offload.offloadBackground, true);
  assert.equal(offload.offloadedIds.has(v1.id), true, 'Masked/blurred bottom video layer should offload to native GPU');
  assert.equal(offload.offloadedIds.has(txtOverlay.id), false, 'Top text overlay must stay in WebGL pass');
  assert.equal(offload.scenePayload.layers.length, 1);
  assert.equal(offload.scenePayload.layers[0].fileName, 'clip1.mp4');
  assert.equal(offload.scenePayload.layers[0].maskType, 2);
  assert.equal(offload.scenePayload.layers[0].blur, 1.5);
  assert.equal(offload.scenePayload.layers[0].sharpen, 0.3);
  assert.equal(offload.scenePayload.layers[0].grain, 0.2);
  assert.equal(offload.scenePayload.prewarm.length, 1, 'Upcoming clip should be included in prewarm list');
  assert.equal(offload.scenePayload.prewarm[0].fileName, 'clip2.mp4');

  // When offloaded, syncVideoPlayback skips WebView <video> decoding for v1 to prevent double-decoding
  let createdVids = 0;
  renderer.getVideoElement = () => { createdVids++; return null; };
  renderer.setNativeOffloadState(true, offload.offloadedIds);
  renderer.syncVideoPlayback(proj, 15, mediaMap, true, 1);
  assert.equal(createdVids, 0, 'WebView must not allocate duplicate <video> decoder for native-offloaded clip');
});

test('70 distinct bundled TTF fonts match css/fonts.css and assets/fonts/*.ttf, plus 6 new Ease Curve presets (>= 11)', () => {
  assert.equal(FONT_PRESETS.length, 70, 'Expected exact 70 distinct font presets');
  const uniqueIds = new Set(FONT_PRESETS.map((f) => f.id));
  const uniqueFamilies = new Set(FONT_PRESETS.map((f) => f.family));
  assert.equal(uniqueIds.size, 70, 'All 70 font preset IDs must be unique');
  assert.equal(uniqueFamilies.size, 70, 'All 70 font families must be unique');

  const fontsCss = fs.readFileSync('app/src/main/assets/www/css/fonts.css', 'utf8');
  for (const font of FONT_PRESETS) {
    const ttfPath = `app/src/main/assets/www/assets/fonts/${font.id}.ttf`;
    assert.equal(fs.existsSync(ttfPath), true, `Missing TTF file: ${ttfPath}`);
    assert.ok(fontsCss.includes(`${font.id}.ttf`), `Missing @font-face entry in fonts.css for ${font.id}`);
    assert.ok(fontsCss.includes(font.family), `Missing font-family "${font.family}" in fonts.css`);
  }

  // 12 visually unique cubic-bezier curve presets (paired with 6 core modes -> 18 items in 2-col collage)
  assert.equal(CUBIC_BEZIER_PRESETS.length, 12, `Expected 12 unique curve presets, got ${CUBIC_BEZIER_PRESETS.length}`);
  const uniqueBezierSigs = new Set(CUBIC_BEZIER_PRESETS.map((p) => p.bezier.join(',')));
  assert.equal(uniqueBezierSigs.size, 12, 'Every CUBIC_BEZIER_PRESETS entry must have a distinct bezier curve');
  for (const expectedId of ['linear','easeOutExpo','easeInExpo','easeInOutSine','easeInOutExpo','slowMid','backOut','backIn','backInOut','rubberPeak','earlyKick','lateSnap']) {
    assert.ok(
      CUBIC_BEZIER_PRESETS.some((p) => p.id === expectedId),
      `Missing curve preset "${expectedId}"`
    );
  }
});

test('TaskQueueManager executes heavy jobs sequentially and reports % progress cleanly', async () => {
  const snapshots = [];
  const tq = new TaskQueueManager((snap) => snapshots.push({ ...snap }));
  const order = [];

  const p1 = tq.enqueue('Job Satu', async (report) => {
    report(25, 'Langkah A');
    await new Promise((r) => setTimeout(r, 15));
    report(90, 'Langkah B');
    order.push('job1');
    return 'res1';
  }, 'Mulai 1');

  const p2 = tq.enqueue('Job Dua', async (report) => {
    report(50, 'Proses 2');
    order.push('job2');
    return 'res2';
  }, 'Menunggu');

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1, 'res1');
  assert.equal(r2, 'res2');
  assert.deepEqual(order, ['job1', 'job2']);
  assert.equal(snapshots.some((s) => s.active && s.progress === 25 && s.label === 'Job Satu'), true);
  assert.equal(snapshots.some((s) => s.active && s.progress === 50 && s.label === 'Job Dua'), true);
  assert.equal(tq.getSnapshot().active, false);
  assert.equal(tq.getSnapshot().pendingCount, 0);
});

test('TimelineEngine auto-matches project aspect ratio to first timeline visual media unless user locked ratio', () => {
  const proj = createEmptyProject('AutoRatioProj', { width: 1920, height: 1080, fps: 30, durationSec: 10 });
  assert.equal(TimelineEngine.shouldAutoMatchFirstMedia(proj), true);

  // Portrait Reels 9:16 first video switches project from 1920x1080 -> 1080x1920
  assert.equal(TimelineEngine.applyAutoRatioFromMedia(proj, 1080, 1920), true);
  assert.equal(proj.width, 1080);
  assert.equal(proj.height, 1920);
  assert.equal(proj.settings.autoMatchedRatioLabel, '9:16');

  // Non-standard portrait ratio (e.g., 720x1200 -> 0.6) produces even dimensions
  const customDims = TimelineEngine.computeMatchedCanvasDimensions(720, 1200);
  assert.equal(customDims.width % 2, 0);
  assert.equal(customDims.height % 2, 0);
  assert.ok(customDims.height > customDims.width);

  // Adding a first video means subsequent media should NOT auto-override ratio
  const firstVid = TimelineEngine.createMediaLayer(proj, { id: 'v1', name: 'Reel.mp4', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 0, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, firstVid);
  assert.equal(TimelineEngine.shouldAutoMatchFirstMedia(proj), false);

  // Explicit user ratio lock also prevents automatic changes
  const proj2 = createEmptyProject('LockedProj', { width: 1080, height: 1080, fps: 30, durationSec: 10 });
  proj2.settings.ratioLockedByUser = true;
  assert.equal(TimelineEngine.shouldAutoMatchFirstMedia(proj2), false);
  assert.equal(TimelineEngine.applyAutoRatioFromMedia(proj2, 1920, 1080), false);
  assert.equal(proj2.width, 1080);
  assert.equal(proj2.height, 1080);
});

test('ExportEngine scales bitrate smoothly for 24/30/60/90/120 FPS and preserves horizontal scroll via scrollPreserver', () => {
  const engine = new ExportEngine(null, null);
  const b30 = engine.getBitrateMbps('high', '1080p', 30);
  const b60 = engine.getBitrateMbps('high', '1080p', 60);
  const b90 = engine.getBitrateMbps('high', '1080p', 90);
  const b120 = engine.getBitrateMbps('high', '1080p', 120);
  assert.ok(b60 > b30 && b90 > b60 && b120 > b90, `Expected monotonic FPS bitrate scaling: ${b30}, ${b60}, ${b90}, ${b120}`);

  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  assert.ok(editorHtml.includes('data-fps-idx="3">90</button>'));
  assert.ok(editorHtml.includes('data-fps-idx="4">120</button>'));
  assert.ok(editorHtml.includes('id="settingsPaneMonitor"'));
  assert.ok(editorHtml.includes('id="taskQueueHud"'));

  const stripBefore = { dataset: { scrollKey: 'test_multi_tab' }, id: '', className: 'mf-hscroll-tabs', scrollLeft: 245, scrollTop: 0 };
  const rootBefore = { querySelectorAll: () => [stripBefore] };
  const snap = captureHorizontalScrollState(rootBefore);

  const stripAfter = { dataset: { scrollKey: 'test_multi_tab' }, id: '', className: 'mf-hscroll-tabs', scrollLeft: 0, scrollTop: 0 };
  const rootAfter = { querySelectorAll: () => [stripAfter] };
  restoreHorizontalScrollState(rootAfter, snap);
  assert.equal(stripAfter.scrollLeft, 245);
});

test('Font list renders every font name in its own typeface with lazy loading spinner, plus loading spinners on all heavy operations', () => {
  const panels = new PanelsUI({
    customFonts: [{ id: 'calibri', name: 'Calibri' }],
    _loadedFontKeys: new Set(['Bebas Neue|400|normal'])
  });

  // Generic system CSS families stay unquoted while custom/bundled fonts are quoted
  assert.equal(panels._fontFamilyCss('serif'), 'serif');
  assert.equal(panels._fontFamilyCss('sans-serif'), 'sans-serif');
  assert.equal(panels._fontFamilyCss('Calibri'), "'Calibri',sans-serif");
  assert.equal(panels._fontFamilyCss('Bebas Neue'), "'Bebas Neue',sans-serif");

  // Unified catalog merges Custom + 50 Bundled + 4 System fonts (1 + 50 + 4 = 55)
  const catalog = panels._getUnifiedFontCatalog();
  assert.ok(catalog.length >= 55, `Expected >= 55 fonts in unified catalog, got ${catalog.length}`);
  assert.equal(catalog[0].label, 'Calibri');
  assert.equal(catalog[0].category, 'Custom');

  // Font list renders every font name in its own typeface without showing noisy font-loading spinners or toast popups
  const calibriCard = panels._renderFontCardHtml(catalog[0], 'Inter');
  assert.ok(calibriCard.includes('class="mf-font-card-name" style="font-family:\'Calibri\',sans-serif;'), 'Font name itself must render with its own font-family');
  assert.ok(calibriCard.includes('>Calibri</span>'), 'Font name text must be displayed directly');
  assert.ok(calibriCard.includes('mf-font-card-spinner spinner-border spinner-border-sm text-info d-none'));

  // Cached font also hides its card spinner and gets ready state
  const bebasEntry = catalog.find((f) => f.family === 'Bebas Neue');
  const bebasCard = panels._renderFontCardHtml(bebasEntry, 'Bebas Neue');
  assert.ok(bebasCard.includes('is-font-ready'));
  assert.ok(bebasCard.includes('mf-font-card-spinner spinner-border spinner-border-sm text-info d-none'));

  // Verify filter loading bar remains active while font picker loading bar & toast are suppressed
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  assert.ok(!panelsSrc.includes('showToast(`Font:'), 'Font selection must not emit Font loading toast');
  assert.ok(studioCss.includes('#fontPickerLoadingBar') && studioCss.includes('display: none !important'));

  assert.ok(panelsSrc.includes('id="fontPickerLoadingBar"'));
  assert.ok(panelsSrc.includes('id="filterThumbLoadingBar"'));
  assert.ok(panelsSrc.includes('IntersectionObserver'));
  assert.ok(panelsSrc.includes('document.fonts.load'));
  assert.ok(studioCss.includes('.mf-font-card-spinner'));
  assert.ok(studioCss.includes('.mf-font-loading-bar'));

  for (const jobLabel of [
    'Menyiapkan Aset Proyek',
    'Memisahkan Audio Klip',
    'Membekukan Frame (Freeze)',
    'Menerapkan Template Auto-Edit',
    'Membuat Subtitle Batch',
    'Menyiapkan Cutout Brush',
    'Membersihkan Cache & Media',
    'Membersihkan Cache Sementara',
    'Membuka Proyek',
    'Memasang Font Baru',
    'Mengekspor Proyek JSON',
    'Menyimpan Cutout PNG',
    'Menyimpan Gambar Kanvas'
  ]) {
    assert.ok(appSrc.includes(jobLabel), `Expected heavy task "${jobLabel}" in app.js to use taskQueue`);
  }
  assert.ok(panelsSrc.includes('Menghapus Background Otomatis'));
  assert.ok(panelsSrc.includes('Analisis Ulang Background'));
});

test('Text Animation: transparent preview chips, 1 Kalimat/text unit selection, explicit Out, and Animation naming', () => {
  const proj = createEmptyProject('TextAnimTest', { width: 1280, height: 720, fps: 30, durationSec: 4 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  textLayer.endFrame = 120;
  assert.equal(textLayer.textAnimUnit, 'sentence');

  // Apply In preset & verify complementary Out preset pairing
  KeyframeEngine.applyPreset(textLayer, 'textSlideLeftIn', proj.width, proj.height, 24);
  assert.equal(textLayer.presetInId, 'textSlideLeftIn');
  const pairedOut = KeyframeEngine.getComplementaryOutPreset(textLayer.presetInId, textLayer.type);
  assert.equal(pairedOut, 'textSlideLeftOut');
  KeyframeEngine.applyPreset(textLayer, pairedOut, proj.width, proj.height, 24);
  assert.equal(textLayer.presetOutId, 'textSlideLeftOut');
  assert.equal(textLayer.presetInId, 'textSlideLeftIn');

  // Switch to per-character mode and verify staggered deltas
  textLayer.textAnimUnit = 'char';
  const midRest = KeyframeEngine.getTextCharAnimationState(textLayer, 60, 6);
  assert.ok(midRest && midRest.active && !midRest.isAnimating, 'Mid-clip resting frame should not require per-frame char rasterization');

  // Frame 6 is inside In [0..24]: first letter should be closer to resting than last letter
  const inAnim = KeyframeEngine.getTextCharAnimationState(textLayer, 6, 6);
  assert.ok(inAnim && inAnim.isAnimating);
  const firstIn = inAnim.getCharDelta(0);
  const lastIn = inAnim.getCharDelta(5);
  assert.ok(firstIn.opMul >= lastIn.opMul, `First glyph opacity (${firstIn.opMul}) should lead last glyph (${lastIn.opMul})`);
  assert.ok(Math.abs(firstIn.dx) <= Math.abs(lastIn.dx) + 1e-3, `First glyph dx (${firstIn.dx}) should arrive ahead of last glyph (${lastIn.dx})`);

  // Frame 120 (endFrame) completes Out -> all glyphs fade to 0
  const outEnd = KeyframeEngine.getTextCharAnimationState(textLayer, 120, 6);
  assert.ok(outEnd && outEnd.isAnimating);
  assert.equal(outEnd.getCharDelta(0).opMul, 0);
  assert.equal(outEnd.getCharDelta(5).opMul, 0);

  // Outer quad transform excludes preset keyframes when char animation is active, keeping manual transform intact
  textLayer.transform.x = 42;
  const quadTf = KeyframeEngine.getTransformAtFrame(textLayer, 0, { excludePresetTags: ['in', 'out', 'combo'] });
  assert.equal(quadTf.x, 42);
  assert.equal(quadTf.opacity, 1);

  // Verify UI wording & CSS styling across app.js, panels.js, editor.html, studio.css
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');

  assert.ok(!appSrc.includes("'Anim Teks'") && !appSrc.includes("'Anim Item'") && !appSrc.includes("'Animasi'"));
  assert.ok(appSrc.includes("'Animation'"));
  assert.ok(editorHtml.includes('>Animation</h6>'));
  assert.ok(panelsSrc.includes('selTextAnimUnit') && panelsSrc.includes('layer.textAnimUnit = nextUnit'));
  assert.ok(panelsSrc.includes('data-anim-tab="out"') && panelsSrc.includes('KeyframeEngine.applyPreset(layer, pid'));
  assert.ok(!panelsSrc.includes('mf-anim-chip mf-anim-text-chip'));
  assert.ok(studioCss.includes('.mf-anim-text-chip') && studioCss.includes('background: transparent !important'));
  assert.ok(studioCss.includes('color: #ffffff !important'));
  assert.ok(!panelsSrc.includes('mf-anim-text-chip ${animItem.animClass}" style="color:${animItem.color}'));
});

test('Transport bar: Split + Del Left/Right dropdown left of Play, Select All Left/Right + Magnet/Link/Fullview right of Play, removed from bottom panel', () => {
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  // Top toolbar no longer contains Undo/Redo
  const headerBlock = editorHtml.slice(editorHtml.indexOf('<header'), editorHtml.indexOf('</header>'));
  assert.ok(!headerBlock.includes('id="btnUndo"') && !headerBlock.includes('id="btnRedo"'));

  // Transport bar layout & button placement
  const transportBlock = editorHtml.slice(
    editorHtml.indexOf('class="mf-transport-bar'),
    editorHtml.indexOf('<!-- MULTI-LAYER TIMELINE -->')
  );
  const leftBlock = transportBlock.slice(
    transportBlock.indexOf('mf-transport-left'),
    transportBlock.indexOf('mf-transport-center')
  );
  const centerBlock = transportBlock.slice(
    transportBlock.indexOf('mf-transport-center'),
    transportBlock.indexOf('mf-transport-right')
  );
  const rightBlock = transportBlock.slice(transportBlock.indexOf('mf-transport-right'));

  assert.ok(
    leftBlock.includes('id="btnQuickKeyframe"') &&
    leftBlock.includes('id="btnUndo"') &&
    leftBlock.includes('id="btnRedo"') &&
    leftBlock.includes('id="btnSplitClip"') &&
    leftBlock.includes('id="btnDelSideDropdown"') &&
    leftBlock.includes('id="btnDelLeft"') &&
    leftBlock.includes('id="btnDelRight"')
  );
  assert.ok(centerBlock.includes('id="btnPlayPause"') && centerBlock.includes('id="lblTimecode"'));
  assert.ok(centerBlock.indexOf('id="btnPlayPause"') < centerBlock.indexOf('id="lblTimecode"'));

  assert.ok(
    rightBlock.includes('id="btnPlayMoreDropdown"') &&
    rightBlock.includes('id="btnSelectSideDropdown"') &&
    rightBlock.includes('id="btnSelectAllLeft"') &&
    rightBlock.includes('id="btnSelectAllRight"') &&
    rightBlock.includes('id="btnToggleSnap"') &&
    rightBlock.includes('id="btnToggleRipple"') &&
    rightBlock.includes('id="btnZoomFit"')
  );
  assert.ok(
    rightBlock.indexOf('id="btnPlayMoreDropdown"') < rightBlock.indexOf('id="btnSelectSideDropdown"') &&
    rightBlock.indexOf('id="btnSelectSideDropdown"') < rightBlock.indexOf('id="btnToggleSnap"') &&
    rightBlock.indexOf('id="btnSelectAllLeft"') < rightBlock.indexOf('id="btnSelectAllRight"')
  );
  assert.equal((rightBlock.match(/class="[^"]*\bmf-icon-btn\b/g) || []).length, 5);

  assert.ok(!transportBlock.includes('id="btnStepBack"') && !transportBlock.includes('id="btnStepForward"'));
  assert.ok(!transportBlock.includes('id="btnPrevKeyframe"') && !transportBlock.includes('id="btnNextKeyframe"'));

  assert.ok(studioCss.includes('grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)'));
  assert.ok(studioCss.includes('flex-direction: column'));
  assert.ok(!studioCss.includes('.mf-transport-bar::-webkit-scrollbar'));

  // Bottom contextual panel no longer contains Split, Del Left, or Del Right
  const bottomNavBlock = appSrc.slice(appSrc.indexOf('renderBottomToolbar('), appSrc.indexOf('openStabilizerUI('));
  assert.ok(!bottomNavBlock.includes('commonSplit'));
  assert.ok(!bottomNavBlock.includes('commonDelLeft'));
  assert.ok(!bottomNavBlock.includes('commonDelRight'));
  assert.ok(!bottomNavBlock.includes("'Del Left'") && !bottomNavBlock.includes("'Del Right'"));
});

test('Auto-fit first media canvas dimensions + full canvas layer fit and Select All Left/Right of Playhead', () => {
  const proj = createEmptyProject('FitTest', { width: 1920, height: 1080, fps: 30, durationSec: 10 });
  assert.equal(TimelineEngine.shouldAutoMatchFirstMedia(proj), true);

  // Small portrait media (720x1280 -> 9:16) auto-fits canvas AND scales layer to fill 1080x1920
  TimelineEngine.applyAutoRatioFromMedia(proj, 720, 1280);
  assert.equal(proj.width, 1080);
  assert.equal(proj.height, 1920);
  const v720 = TimelineEngine.createMediaLayer(proj, { id: 'm1', name: 'Port.mp4', type: 'video', width: 720, height: 1280, durationMs: 3000 }, 0, { trackRole: 'main', fillCanvas: true });
  TimelineEngine.addToMainTrack(proj, v720);
  assert.equal(v720.width, 1080);
  assert.equal(v720.height, 1920);

  // Non-standard portrait photo (1080x1400) preserves exact aspect ratio without snapping to 4:5
  const customFit = TimelineEngine.computeMatchedCanvasDimensions(1080, 1400);
  assert.equal(customFit.matchedPreset, 'custom');
  assert.ok(Math.abs((customFit.width / customFit.height) - (1080 / 1400)) < 0.004);

  // Select All Left & Right of playhead
  const selProj = createEmptyProject('SelectSides', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const c1 = TimelineEngine.createMediaLayer(selProj, { id: 'v1', name: 'C1', type: 'video', width: 1080, height: 1920, durationMs: 2000 }, 0, { trackRole: 'main' });
  c1.endFrame = 60;
  const c2 = TimelineEngine.createMediaLayer(selProj, { id: 'v2', name: 'C2', type: 'video', width: 1080, height: 1920, durationMs: 2000 }, 60, { trackRole: 'main' });
  c2.endFrame = 120;
  const txt = TimelineEngine.createTextLayer(selProj, 70);
  txt.endFrame = 130;
  TimelineEngine.addLayer(selProj, c1);
  TimelineEngine.addLayer(selProj, c2);
  TimelineEngine.addLayer(selProj, txt);

  assert.deepEqual(TimelineEngine.selectLayersByPlayheadSide(selProj, 'left', 0).map((l) => l.id), []);
  assert.equal(TimelineEngine.selectLayersByPlayheadSide(selProj, 'right', 0).length, 3);
  assert.deepEqual(TimelineEngine.selectLayersByPlayheadSide(selProj, 'left', 60).map((l) => l.id), [c1.id]);
  assert.deepEqual(new Set(TimelineEngine.selectLayersByPlayheadSide(selProj, 'right', 60).map((l) => l.id)), new Set([c2.id, txt.id]));
});

test('Telemetry monitor: P0 honest diagnostics (5 categories, N/A accuracy, report export & null-safe partials)', () => {
  const store = new TelemetryLogStore(12);
  const sampleMetrics = {
    deviceModel: 'Google sdk_gphone64_arm64 (API 35)',
    gpuIsIdle: true,
    gpuFrameMs: 0,
    gpuLastActiveMs: 7.36,
    gpuFps: 0,
    gpuRendererName: 'Android Emulator OpenGL ES Translator (ANGLE)',
    hwDecoders: 3,
    activeDecoders: 0,
    maxDecoders: 4,
    uploadedTextures: 0,
    shadersCompiled: 0,
    usingNativeGpu: true,
    cpuPct: 2.1,
    cpuAppPct: 2.1,
    cpuSysPct: 72.4,
    activeThreads: 24,
    ramPct: 33.3,
    ramDetail: 'Used: 1307 / 3921 MB (Free 2614 MB)',
    appPssMb: 112.5,
    nativeHeapAllocMb: 28.4,
    textureCacheMb: 14.25,
    memoryPressure: 'Normal',
    batteryTempC: 34.5,
    thermalLabel: 'Nominal',
    thermalSupported: true,
    thermalHeadroom: 0.22,
    isThrottling: false,
    throttlingReason: 'None',
    audio: {
      playbackStatus: 'Idle',
      ctxState: 'running',
      activeTracks: 0,
      pcmTracks: 0,
      streamTracks: 0,
      bufferState: 'Idle',
      driftMs: null,
      dropoutCount: 0,
      sampleRate: 48000,
      outputLatencyMs: 24
    }
  };
  const appState = {
    layerCount: 0,
    mediaCount: 0,
    isPlaying: false,
    is3D: false,
    activeTaskTitles: [],
    cacheItemsCount: 0,
    playerEngineMode: 'native_gpu'
  };

  buildTelemetrySnapshotLogs(store, sampleMetrics, appState);
  buildTelemetrySnapshotLogs(store, sampleMetrics, appState);

  const gpuLogs = store.getEntries('gpu');
  const cpuLogs = store.getEntries('cpu');
  const ramLogs = store.getEntries('ram');
  const audioLogs = store.getEntries('audio');
  const thermalLogs = store.getEntries('thermal');
  assert.equal(gpuLogs.length, 1);
  assert.equal(gpuLogs[0].count, 2);
  assert.ok(gpuLogs[0].text.includes('Idle') && gpuLogs[0].text.includes('GPU Util N/A'));
  assert.ok(cpuLogs[0].text.includes('CPU App: 2.1%') && cpuLogs[0].text.includes('CPU OS (/proc/stat): 72.4%'));
  assert.ok(ramLogs[0].text.includes('PSS 112.5 MB') && ramLogs[0].text.includes('Native Heap 28.4 MB') && ramLogs[0].text.includes('Tex Cache 14.25 MB'));
  assert.ok(audioLogs[0].text.includes('Status: Idle') && audioLogs[0].text.includes('Drift: N/A'));
  assert.ok(thermalLogs[0].text.includes('OS Thermal: Nominal') && thermalLogs[0].text.includes('Baterai 34.5°C'));

  // Partial metrics with missing/undefined optional fields must never throw toFixed errors
  const partialStore = new TelemetryLogStore(6);
  assert.doesNotThrow(() => buildTelemetrySnapshotLogs(partialStore, { usingNativeGpu: false, gpuIsIdle: false }, appState));
  assert.doesNotThrow(() => buildDiagnosticReportText({ usingNativeGpu: false }, appState, [], []));

  const gpuDiag = buildTelemetryDiagnosis('gpu', sampleMetrics, appState);
  const cpuDiag = buildTelemetryDiagnosis('cpu', sampleMetrics, appState);
  const ramDiag = buildTelemetryDiagnosis('ram', sampleMetrics, appState);
  const audioDiag = buildTelemetryDiagnosis('audio', sampleMetrics, appState);
  const thermalDiag = buildTelemetryDiagnosis('thermal', sampleMetrics, appState);
  assert.ok(gpuDiag.tips.some((t) => t.includes('Emulator/ANGLE')) && gpuDiag.tips.some((t) => t.includes('Idle')));
  assert.ok(cpuDiag.tips.some((t) => t.includes('2.1%') && t.includes('72.4%')));
  assert.ok(ramDiag.tips.some((t) => t.includes('App PSS: 112.5 MB') && t.includes('Memory Pressure: Normal')));
  assert.ok(audioDiag.tips.some((t) => t.includes('HTTP 206 Stream')));
  assert.ok(thermalDiag.tips.some((t) => t.includes('Suhu Baterai: 34.5°C')));

  const reportTxt = buildDiagnosticReportText(sampleMetrics, appState, [{ cpu: 2, ram: 33, budget: 0, fps: 0, temp: 34.5 }], []);
  assert.ok(reportTxt.includes('DIAGNOSTIC REPORT (P0)'));
  assert.ok(reportTxt.includes('GPU Utilization (%) : N/A'));
  assert.ok(reportTxt.includes('[AUDIO DIAGNOSTICS]') && reportTxt.includes('[THERMAL DIAGNOSTICS]'));

  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const nativeGpuKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');

  assert.ok(editorHtml.includes('data-telemetry-card="gpu"'));
  assert.ok(editorHtml.includes('data-telemetry-card="cpu"'));
  assert.ok(editorHtml.includes('data-telemetry-card="ram"'));
  assert.ok(editorHtml.includes('data-telemetry-card="audio"'));
  assert.ok(editorHtml.includes('data-telemetry-card="thermal"'));
  assert.ok(editorHtml.includes('id="btnCopyDebugLogs"') && editorHtml.includes('id="btnExportDiagnosticReport"'));
  assert.ok(editorHtml.includes('id="telemetryDetailPanel"'));
  assert.ok(editorHtml.includes('Log Kategori Realtime'));
  assert.ok(editorHtml.includes('Analisis &amp; Rekomendasi'));

  assert.ok(appSrc.includes('selectTelemetryCard(') && appSrc.includes('renderTelemetryDetailPanel('));
  assert.ok(appSrc.includes('copyDebugLogsReport(') && appSrc.includes('exportDiagnosticReport('));
  assert.ok(nativeGpuKt.includes('ensureOesProgram') && nativeGpuKt.includes('ensureTex2dProgram'));
  assert.ok(nativeGpuKt.includes('ensureCodecCountsCached') && nativeGpuKt.includes('lastRenderedSceneJson'));
  assert.ok(mainKt.includes('put("activeThreads"') && mainKt.includes('exportDiagnosticReportFile'));
});

test('56+ Editable Text Templates catalog schema, animations, and legacy alias resolution', () => {
  const expectedLabels = [
    'Clean Title', 'Bold Headline', 'Minimal Caption', 'Lower Third', 'Name Tag',
    'Subtitle Bar', 'Karaoke Highlight', 'Typewriter Title', 'Cinematic Serif', 'Luxury Gold',
    'Neon Sign', 'Retro VHS', 'Glitch Headline', 'News Bulletin', 'Documentary Label',
    'Travel Postcard', 'Vlog Diary', 'Food Review', 'Product Spotlight', 'Sale Banner',
    'Real Estate Listing', 'Podcast Guest', 'Gaming Stream', 'Sports Score', 'Quote Card',
    'Motivational', 'Chapter Marker', 'Section Divider', 'Bullet List', 'Step Tutorial',
    'Question Hook', 'Call To Action', 'Subscribe Button', 'Social Handle', 'Location Pin',
    'Date Stamp', 'Price Tag', 'Before After', 'Comparison Split', 'Speech Bubble',
    'Handwritten Note', 'Marker Highlight', 'Chalkboard', 'Paper Cut', 'Y2K Chrome',
    'Pixel Arcade', 'Luxury Editorial', 'Wedding Script', 'Kids Playful', 'Minimal Monochrome',
    'Vertical Story', 'End Screen', 'Film Credits', 'Podcast Quote', 'Map Route Label',
    'Breaking Update'
  ];

  assert.ok(TEXT_TEMPLATES.length >= 56, `Expected >= 56 templates, got ${TEXT_TEMPLATES.length}`);
  const labels = new Set(TEXT_TEMPLATES.map((t) => t.label));
  for (const name of expectedLabels) {
    assert.ok(labels.has(name), `Missing required text template: ${name}`);
  }
  assert.equal(new Set(TEXT_TEMPLATES.map((t) => t.id)).size, TEXT_TEMPLATES.length);

  const animById = new Map(ANIMATION_CATALOG.map((a) => [a.id, a]));
  for (const tpl of TEXT_TEMPLATES) {
    const tp = tpl.textProps;
    assert.ok(tp && typeof tp === 'object');
    assert.ok(typeof tp.fontFamily === 'string' && tp.fontFamily.length > 0);
    assert.ok(typeof tp.fontFallback === 'string' && tp.fontFallback.length > 0);
    assert.ok(Number.isFinite(tp.fontSize) && tp.fontSize >= 18);
    assert.ok(typeof tp.fontWeight === 'string' && tp.fontWeight.length > 0);
    assert.ok(typeof tp.color === 'string' && tp.color.startsWith('#'));
    assert.ok(typeof tp.strokeColor === 'string');
    assert.ok(Number.isFinite(tp.strokeWidth));
    assert.ok(typeof tp.shadowColor === 'string');
    assert.ok(Number.isFinite(tp.shadowBlur));
    assert.equal(typeof tp.bgEnabled, 'boolean');
    assert.ok(['left', 'center', 'right'].includes(tp.align));
    assert.ok(tp.margin && Number.isFinite(tp.margin.top) && Number.isFinite(tp.margin.right) && Number.isFinite(tp.margin.bottom) && Number.isFinite(tp.margin.left));
    assert.ok(Number.isFinite(tp.lineHeight) && tp.lineHeight >= 0.8);
    assert.ok(tpl.animations && (tpl.animations.in || tpl.animations.out || tpl.animations.combo));

    for (const slot of ['in', 'out', 'combo']) {
      const a = tpl.animations[slot];
      if (a?.presetId) {
        assert.ok(animById.has(a.presetId), `Unknown text template anim ${a.presetId} in ${tpl.id}`);
      }
    }
    for (const sp of (tpl.shapes || [])) {
      assert.ok(sp.animations?.in?.presetId && sp.animations?.out?.presetId, `Shape ${sp.id} in ${tpl.id} must have in & out animations`);
      const inMeta = animById.get(sp.animations.in.presetId);
      const outMeta = animById.get(sp.animations.out.presetId);
      assert.ok(inMeta && inMeta.target !== 'text', `Shape In anim must be non-text in ${tpl.id}`);
      assert.ok(outMeta && outMeta.target !== 'text', `Shape Out anim must be non-text in ${tpl.id}`);
    }
  }

  assert.ok(TEXT_TEMPLATE_CATEGORIES.some((c) => c.id === 'favorites'));
  assert.ok(TEXT_TEMPLATE_CATEGORIES.some((c) => c.id === 'withShapes'));
  assert.equal(resolveTextTemplate('minimalSub').id, 'minimalCaption');
  assert.equal(resolveTextTemplate('vlogTag').id, 'vlogDiary');
  assert.equal(resolveTextTemplate('neonTitle').id, 'neonSign');
  assert.equal(resolveTextTemplate('breakingNews').id, 'newsBulletin');
});

test('TimelineEngine insertTextTemplate & applyTextTemplate spawn and replace animated companion shapes behind text', () => {
  const proj = createEmptyProject('TplTest', { width: 1080, height: 1920, fps: 30, durationSec: 12 });
  const res = TimelineEngine.insertTextTemplate(proj, 'lowerThird', 30);

  assert.ok(res.textLayer && res.textLayer.type === 'text');
  assert.equal(res.textLayer.textTemplateId, 'lowerThird');
  assert.equal(res.textLayer.startFrame, 30);
  assert.ok(res.shapeLayers.length >= 2, 'Lower Third should spawn background card & accent bar shapes');

  const textIdx = proj.layers.indexOf(res.textLayer);
  for (const sh of res.shapeLayers) {
    assert.equal(sh.type, 'shape');
    assert.equal(sh.companionOfLayerId, res.textLayer.id);
    assert.equal(sh.startFrame, res.textLayer.startFrame);
    assert.equal(sh.endFrame, res.textLayer.endFrame);
    assert.ok(sh.presetInId && sh.presetOutId, 'Companion shape must receive both In & Out preset keyframes');
    assert.ok(proj.layers.indexOf(sh) > textIdx, 'Companion shape must be stacked behind its text layer');
  }

  // Edit user's text, then switch template -> custom text & new shapes stay synced, old shapes removed
  res.textLayer.textProps.text = 'BUDI SANTOSO\nLead Motion Designer';
  const switched = TimelineEngine.applyTextTemplate(proj, res.textLayer, 'saleBanner');
  assert.equal(res.textLayer.textTemplateId, 'saleBanner');
  assert.equal(res.textLayer.textProps.text, 'BUDI SANTOSO\nLead Motion Designer');
  assert.ok(switched.shapeLayers.length >= 1);
  const oldOrphans = proj.layers.filter((l) => l.companionOfLayerId === res.textLayer.id);
  assert.equal(oldOrphans.length, switched.shapeLayers.length);
  assert.ok(proj.layers.indexOf(oldOrphans[0]) > proj.layers.indexOf(res.textLayer));
});

test('Unified 3:4 portrait card UI across all categories (CSS & PanelsUI catalog metadata)', () => {
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');

  assert.ok(css.includes('aspect-ratio: 3 / 4;'));
  assert.ok(css.includes('object-fit: cover;'));
  assert.ok(css.includes('.mf-tile-skeleton'));
  assert.ok(css.includes('.mf-tile-pro-badge'));
  assert.ok(css.includes('.mf-tile-fav-btn'));
  assert.ok(css.includes('.mf-tile-cat'));
  assert.ok(css.includes('.mf-tile-selected-pill'));
  assert.ok(css.includes('-webkit-line-clamp: 2;'));

  assert.ok(panelsSrc.includes('_renderCardMetaHtml('));
  assert.ok(panelsSrc.includes('_renderTileOverlaysHtml('));
  assert.ok(panelsSrc.includes('_renderTextTemplateGridSection('));
  assert.ok(panelsSrc.includes('_renderTextTemplateThumbDataUrl('));
  assert.ok(!panelsSrc.includes('<button type="button" class="mf-preview-tile'), 'All tile cards should use div[role=button] so fav/add buttons never nest inside <button>');

  assert.ok(FILTER_PRESETS.some((f) => f.isPro) && FILTER_PRESETS.every((f) => f.categoryLabel));
  assert.ok(VIDEO_EFFECT_PRESETS.some((e) => e.isPro) && VIDEO_EFFECT_PRESETS.every((e) => e.categoryLabel));
  assert.ok(TRANSITION_PRESETS.some((t) => t.isPro) && TRANSITION_PRESETS.every((t) => t.categoryLabel));
  assert.ok(MASK_PRESETS.some((m) => m.isPro) && MASK_PRESETS.every((m) => m.categoryLabel));
  assert.ok(STICKER_PACK.some((s) => s.isPro) && STICKER_PACK.every((s) => s.categoryLabel));

  // PanelsUI favorite persistence & filtering work cleanly without DOM
  const ui = new PanelsUI({ project: createEmptyProject('P') });
  assert.equal(ui._isFavoriteItem('textTemplate', 'lowerThird'), false);
  ui._toggleFavoriteItem('textTemplate', 'lowerThird');
  assert.equal(ui._isFavoriteItem('textTemplate', 'lowerThird'), true);
  ui.activeTextTplCat = 'favorites';
  const favList = ui._getFilteredTextTemplates();
  assert.equal(favList.length, 1);
  assert.equal(favList[0].id, 'lowerThird');
});

test('Playback stops at timeline end without looping back to frame 0', () => {
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const loopMatch = appSrc.match(/if\s*\(\s*this\.currentFrame\s*>=\s*loopMaxF\s*\)\s*\{([\s\S]*?)\}\s*else\s*if\s*\(\s*this\.currentFrame\s*<=\s*0\s*\)/);
  assert.ok(loopMatch, 'Expected forward end check inside play() tick');
  assert.ok(loopMatch[1].includes('this.currentFrame = loopMaxF;'), 'Must clamp to loopMaxF at timeline end');
  assert.ok(loopMatch[1].includes('this.pause();'), 'Must stop/pause playback at timeline end instead of looping');
  assert.ok(!loopMatch[1].includes('startPlayback(this.project, 0'), 'Must NOT restart audio playback from frame 0 on reaching end');
});

test('Keyframes stay hidden by default: track sub-lanes do not auto-expand and item diamonds show only on selected clip', () => {
  const proj = createEmptyProject('KfHide', { width: 1080, height: 1920, fps: 30, durationSec: 6 });
  const layer = TimelineEngine.createTextLayer(proj, 'Halo', 0);
  proj.layers.push(layer);
  const camLayer = TimelineEngine.getOrCreateCameraLayer(proj);
  assert.equal(camLayer.kfExpanded, false, 'Camera layer keyframe sub-lanes must default to hidden');

  const count = KeyframeEngine.applyBatchPreset([layer], 'fadeIn', proj.width, proj.height, 24, 'in');
  assert.equal(count, 1);
  assert.equal(Boolean(layer.kfExpanded), false, 'applyBatchPreset must NOT auto-expand track keyframe sub-lanes');

  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const cssSrc = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');

  assert.ok(!/layer\.activePresetId\s*=\s*pid;\s*\n\s*layer\.kfExpanded\s*=\s*true/.test(panelsSrc), 'Applying animation preset in panel must keep keyframe sub-lanes hidden by default');
  assert.ok(!/in3D\s*&&\s*autoRec\)\s*layer\.kfExpanded\s*=\s*true/.test(appSrc), 'Auto-rec keyframe insertion must not auto-expand track keyframe sub-lanes');

  const kfDiamondBlock = cssSrc.match(/^\.mf-kf-diamond\s*\{[\s\S]*?\}/m);
  assert.ok(kfDiamondBlock && /display\s*:\s*none\s*;/.test(kfDiamondBlock[0]), 'Item keyframe diamonds must be hidden by default');
  assert.ok(cssSrc.includes('.mf-clip.selected .mf-kf-diamond'), 'Item keyframe diamonds must reveal when clip is selected');
});

test('Fullview portrait/landscape mode exposes clean preview with only Play/Pause, 00:00:00:00, and Exit', () => {
  const html = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const nativeGpuKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');

  assert.ok(html.includes('id="fullviewOverlayBar"'));
  assert.ok(html.includes('id="btnFullviewPlayPause"'));
  assert.ok(html.includes('id="lblFullviewTime"'));
  assert.ok(html.includes('>00:00:00:00<'));
  assert.ok(html.includes('id="btnExitFullview"'));
  assert.ok(!html.includes('lblFullviewModeTag'), 'Extra Portrait/Landscape mode tag badge should not clutter Fullview bar');

  assert.ok(css.includes('body.mf-fullview-active .mf-timeline-wrapper'));
  assert.ok(css.includes('display: none !important;'));
  assert.ok(css.includes('html.mf-native-gpu-active .mf-preview-section.is-fullview'));
  assert.ok(css.includes('.mf-preview-section.is-fullview .mf-overlay-canvas'));

  assert.ok(appSrc.includes('this.resolveFullviewOrientation()'));
  assert.ok(appSrc.includes('ResizeObserver'));
  assert.ok(mainKt.includes('ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE'));
  assert.ok(mainKt.includes('ActivityInfo.SCREEN_ORIENTATION_PORTRAIT'));
  assert.ok(nativeGpuKt.includes('applyViewportRectOnUiThread'));
  assert.ok(nativeGpuKt.includes('parentLayoutChangeListener'));
});

test('KeyframeEngine.resolveTextStyleAtFrame supports Appearance, Typography, and isolated Text vs Outline Effects', () => {
  const proj = createEmptyProject('TextKfInspector', { width: 1080, height: 1920, fps: 30, durationSec: 5 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0, 'HELLO WORLD');
  textLayer.endFrame = 120;
  TimelineEngine.addLayer(proj, textLayer);

  // Keyframe isolated fill vs outline appearance and color interpolation
  KeyframeEngine.setKeyframe(textLayer, 'textFillOpacity', 0, 1.0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'textFillOpacity', 60, 0.2, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'strokeOpacity', 0, 0.0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'strokeOpacity', 60, 1.0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'strokeColor', 0, '#ff0000', 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'strokeColor', 60, '#0000ff', 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'strokeWidth', 0, 0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'strokeWidth', 60, 10, 'linear');

  // Typography keyframes
  KeyframeEngine.setKeyframe(textLayer, 'fontSize', 0, 60, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fontSize', 60, 120, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fontWeight', 0, 400, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fontWeight', 60, 900, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'letterSpacing', 0, 0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'letterSpacing', 60, 20, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'wordSpacing', 0, 0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'wordSpacing', 60, 30, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'lineHeight', 0, 1.0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'lineHeight', 60, 2.0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'baselineShift', 0, -10, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'baselineShift', 60, 30, 'linear');

  // Scoped Effects (outline-only Wave & RGB Split vs text-only Glow)
  KeyframeEngine.setKeyframe(textLayer, 'fxTextGlow', 0, 0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxTextGlow', 60, 80, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxStrokeWave', 0, 0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxStrokeWave', 60, 60, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxStrokeRgbSplit', 0, 0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxStrokeRgbSplit', 60, 50, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxTextDisplacement', 0, 0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxTextDisplacement', 60, 40, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxStrokeMotionBlur', 0, 0, 'linear');
  KeyframeEngine.setKeyframe(textLayer, 'fxStrokeMotionBlur', 60, 70, 'linear');

  const mid = KeyframeEngine.resolveTextStyleAtFrame(textLayer, 30);
  assert.ok(Math.abs(mid.textFillOpacity - 0.6) < 0.01);
  assert.ok(Math.abs(mid.strokeOpacity - 0.5) < 0.01);
  assert.equal(mid.strokeColor, '#800080');
  assert.ok(Math.abs(mid.strokeWidth - 5) < 0.01);
  assert.ok(Math.abs(mid.fontSize - 90) < 0.01);
  assert.equal(mid.fontWeight, 650);
  assert.ok(Math.abs(mid.letterSpacing - 10) < 0.01);
  assert.ok(Math.abs(mid.wordSpacing - 15) < 0.01);
  assert.ok(Math.abs(mid.lineHeight - 1.5) < 0.01);
  assert.ok(Math.abs(mid.baselineShift - 10) < 0.01);

  // Scoped isolation checks
  assert.ok(Math.abs(mid.fxTextGlow - 40) < 0.01);
  assert.equal(mid.fxStrokeGlow, 0);
  assert.ok(Math.abs(mid.fxStrokeWave - 30) < 0.01);
  assert.equal(mid.fxTextWave, 0);
  assert.ok(Math.abs(mid.fxStrokeRgbSplit - 25) < 0.01);
  assert.equal(mid.fxTextRgbSplit, 0);
  assert.ok(Math.abs(mid.fxTextDisplacement - 20) < 0.01);
  assert.equal(mid.fxStrokeDisplacement, 0);
  assert.ok(Math.abs(mid.fxStrokeMotionBlur - 35) < 0.01);
  assert.equal(mid.fxTextMotionBlur, 0);

  // Visible lanes expose conditional Text Appearance/Typography/FX lanes once keyed
  const laneKeys = KeyframeEngine.getVisibleKeyframeLanes(textLayer).map((g) => g.key);
  assert.ok(laneKeys.includes('textAppearance'));
  assert.ok(laneKeys.includes('textTypography'));
  assert.ok(laneKeys.includes('textEffects'));
});

test('computePreviewCenterSnap & computePrecisionScrubStepDelta provide exact snapping and decimal finger precision', () => {
  // Horizontal + vertical snap when within threshold
  const snapBoth = computePreviewCenterSnap({ rawX: 7, rawY: -9, thresholdX: 12, thresholdY: 12 });
  assert.equal(snapBoth.x, 0);
  assert.equal(snapBoth.y, 0);
  assert.equal(snapBoth.snapX, true);
  assert.equal(snapBoth.snapY, true);

  // Only X snaps when Y is outside threshold
  const snapOnlyX = computePreviewCenterSnap({ rawX: -5, rawY: 42, thresholdX: 12, thresholdY: 12 });
  assert.equal(snapOnlyX.x, 0);
  assert.equal(snapOnlyX.y, 42);
  assert.equal(snapOnlyX.snapX, true);
  assert.equal(snapOnlyX.snapY, false);

  // Respects axis locks
  const lockXRes = computePreviewCenterSnap({ rawX: 4, rawY: 4, thresholdX: 12, thresholdY: 12, lockX: true });
  assert.equal(lockXRes.snapX, false);
  assert.equal(lockXRes.x, 4);
  assert.equal(lockXRes.snapY, true);
  assert.equal(lockXRes.y, 0);

  // Slow finger move yields < 0.1 per 1px so 0.3 -> 0.4 transitions smoothly without skipping digits
  let val = 0.3;
  const fineStepRes = computePrecisionScrubStepDelta({
    dx: 1,
    absOffsetY: 0,
    min: 0,
    max: 100,
    trackWidth: 300,
    fineStep: 0.1,
    scrubSpan: 35
  });
  assert.ok(fineStepRes.delta > 0 && fineStepRes.delta < 0.06, `Expected ultra-fine <0.06 delta per 1px, got ${fineStepRes.delta}`);
  for (let i = 0; i < 4; i++) val += fineStepRes.delta;
  const rounded = Math.round(val * 10) / 10;
  assert.equal(rounded, 0.4, 'Four gentle 1px finger ticks transition cleanly from 0.3 to 0.4');

  // Vertical pull-away engages 0.15x Micro gear
  const microRes = computePrecisionScrubStepDelta({
    dx: 4,
    absOffsetY: 75,
    min: 0,
    max: 100,
    trackWidth: 300,
    fineStep: 0.1,
    scrubSpan: 35
  });
  assert.equal(microRes.gear, 0.15);
  assert.equal(microRes.gearLabel, 'Micro 0.15x');
});

test('Sett button placement, revised 5-tab Inspector (0+ KF), palette drawer, chip settings tabs, and preview border wiring', () => {
  const html = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const nativeKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');

  assert.ok(html.includes('id="sheetTextKeyframe"'));
  assert.ok(html.includes('>Edit Text</h6>'));
  assert.ok(html.includes('Selected Text'));

  // Edit Text button (id btnTextSett) opens Text Keyframe Inspector without requiring keyframes or glow class
  const idxSett = appSrc.indexOf('settNavBtn');
  assert.ok(idxSett > 0, 'Text inspector nav button must exist for text layers');
  assert.ok(appSrc.includes("'Edit Text'") && !appSrc.includes("'Edit'"), 'Text inspector button must be labeled Edit Text without root Edit button');
  assert.ok(!appSrc.includes('mf-nav-sett-active') && !css.includes('mf-nav-sett-active'), 'Sett active highlight class must be removed');
  assert.ok(!panelsSrc.includes('if (allKfFrames.length < 1)'), 'Edit Text must not require minimum 1 keyframe');
  assert.ok(appSrc.includes("'btnTextSett'"));
  assert.ok(appSrc.includes('computePreviewCenterSnap'));
  assert.ok(appSrc.includes('setPreviewSnapGuides'));

  // Revised 5-tab Inspector: Typography, Appearance, Template, Transform, Effect
  for (const label of [
    'Typography', 'Appearance', 'Template', 'Transform', 'Effect',
    'tkfTextInput', 'tkfBtnBold', 'tkfBtnItalic', 'tkfBtnUnderline',
    'tkfAlignGroup', 'data-tkf-align="justify"', 'tkfOutlineToggle', 'fontPickerGrid',
    'Pilih Warna (50 Warna)', 'data-grad-target', 'textFillOpacity', 'Gradient 2',
    'Position X', 'Anchor Y', 'glowIntensity', 'Word Spacing', 'Baseline Shift', 'Wave Distortion'
  ]) {
    assert.ok(panelsSrc.includes(label), `panels.js must include ${label}`);
  }
  assert.ok(!panelsSrc.includes('data-tkf-color='), 'Sett Appearance must use the palette drawer instead of legacy inputs');
  assert.ok(panelsSrc.includes('data-text-kf-scope="text"') && panelsSrc.includes('data-text-kf-scope="outline"') && panelsSrc.includes('data-text-kf-scope="both"'));

  // Preview Quality tabs (Asli / Bagus / Rendah) + chip icon + readable tab styling + video border
  assert.ok(html.includes('bi-cpu-fill') && html.includes('data-preview-quality-opt="original"') && html.includes('data-preview-quality-opt="good"') && html.includes('data-preview-quality-opt="low"'));
  assert.ok(css.includes('.mf-settings-tab-btn') && css.includes('0.76rem'));
  assert.ok(css.includes('.mf-overlay-canvas') && css.includes('border: 1.5px solid'));
  assert.ok(nativeKt.includes('fun setNativePreviewQuality(quality: String)'));

  // Center guide line renderer hooks
  assert.ok(rendererSrc.includes('drawPreviewSnapGuides'));
  assert.ok(rendererSrc.includes('_applyCanvasPassEffects'));
});

test('Preview quality presets, HSV conversion round-trip, and outline/gradient resolution', () => {
  assert.equal(normalizePreviewQuality('Asli'), 'original');
  assert.equal(normalizePreviewQuality('Bagus'), 'good');
  assert.equal(normalizePreviewQuality('Rendah'), 'low');
  assert.equal(normalizePreviewQuality('invalid', 'good'), 'good');

  for (const sampleHex of ['#ff0000', '#a4ff12', '#7c4dff', '#ffffff', '#000000']) {
    const hsv = hexToHsv(sampleHex);
    const rebuilt = hsvToHex(hsv.h, hsv.s, hsv.v);
    assert.equal(rebuilt, sampleHex, `Expected HSV round-trip for ${sampleHex}`);
  }

  const mkCanvas = () => ({ width: 1080, height: 1920, style: {}, getContext: () => ({ clearRect() {}, save() {}, restore() {}, setTransform() {} }) });
  const r = new RendererEngine(mkCanvas(), mkCanvas());
  r.setGpuPreference(true, 'auto', 'low');
  assert.equal(r.previewQuality, 'low');
  assert.equal(r.maxPreviewSide, 480);
  assert.equal(r.skipHeavyCpuEffectsOnPreview, true);

  r.setGpuPreference(true, 'auto', 'original');
  assert.equal(r.previewQuality, 'original');
  assert.equal(r.maxPreviewSide, 1280);
  assert.equal(r.maxPreviewImageSide, 1920);
  assert.equal(r.skipHeavyCpuEffectsOnPreview, false);

  const proj = createEmptyProject('OutlineTest', { width: 1080, height: 1920, fps: 30, durationSec: 4 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  assert.equal(textLayer.textProps.outlineEnabled, false);
  const styleOff = KeyframeEngine.resolveTextStyleAtFrame(textLayer, 0);
  assert.equal(styleOff.outlineEnabled, false);
  assert.equal(styleOff.strokeWidth, 0);

  textLayer.textProps.outlineEnabled = true;
  textLayer.textProps.strokeWidth = 6;
  textLayer.textProps.strokeGradientEnabled = true;
  textLayer.textProps.strokeGradientColor2 = '#a3ff12';
  const styleOn = KeyframeEngine.resolveTextStyleAtFrame(textLayer, 0);
  assert.equal(styleOn.outlineEnabled, true);
  assert.equal(styleOn.strokeWidth, 6);
  assert.equal(styleOn.strokeGradientEnabled, true);
  assert.equal(styleOn.strokeGradientColor2, '#a3ff12');
});

test('Bug-fix regressions: GOP catch-up seek, exporter cleanup, A/V floor stepping, layout relayout, curved gradient/underline, gradient composite swatch, and outline keyframe toggle', () => {
  const nativeGpuKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const exporterKt = fs.readFileSync('app/src/main/java/com/example/NativeMp4Exporter.kt', 'utf8');
  const exportJs = fs.readFileSync('app/src/main/assets/www/js/export/exportEngine.js', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const dialogsSrc = fs.readFileSync('app/src/main/assets/www/js/home/components/dialogs/Dialogs.js', 'utf8');

  // 1. Long GOP catch-up seek must not require currentPtsUs < 0L once forward decode starts
  assert.ok(nativeGpuKt.includes('currentPtsUs < seekInFlightTargetUs - 18_000L'));

  // 2. NativeMp4Exporter begin() cleanup on error + isolated codec release
  assert.ok(exporterKt.includes('try { tempFile.delete() } catch (_: Exception) {}'));
  assert.ok(exporterKt.includes('try { videoEncoder?.stop() } catch (_: Exception) {}\n        try { videoEncoder?.release() }'));

  // 3. ExportEngine cancels native export on mid-stream error
  assert.ok(exportJs.includes('window.AndroidBridge.cancelVideoExport?.()'));

  // 4. Playback stepping uses floor quantization from monotonic clock to prevent A/V drift, caption fallback is minimalCaption, and JSON export revokes blob URL
  assert.ok(appSrc.includes('Math.floor(targetFloat + 0.08)'));
  assert.ok(!appSrc.includes('Math.round(elapsed / projectFrameMs)'));
  assert.ok(appSrc.includes("|| 'minimalCaption'"));
  assert.ok(appSrc.includes('URL.revokeObjectURL(url)'));
  assert.ok(appSrc.includes('_savedStrokeWidthKf'));

  // 5. RendererEngine layout relayout & curved arc gradient/underline
  const mockCtx = {
    clearRect() {}, save() {}, restore() {}, setTransform() {},
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillText() {}, strokeText() {},
    translate() {}, rotate() {}, scale() {},
    measureText: () => ({ width: 20 }),
    createLinearGradient: () => ({ addColorStop() {} })
  };
  const fakeStage = { clientWidth: 0, clientHeight: 0, getBoundingClientRect: () => ({ width: 0, height: 0 }) };
  const fakeCanvas = { width: 100, height: 100, style: {}, parentElement: fakeStage, getBoundingClientRect: () => ({ width: 360, height: 202 }), getContext: () => mockCtx };
  const fakeOverlay = { width: 0, height: 0, style: {}, getContext: () => mockCtx };
  const r = new RendererEngine(fakeCanvas, fakeOverlay);
  r.syncCanvasDimensions({ width: 1080, height: 1920 });
  assert.equal(r._previewLayoutDirty, true, 'Layout must stay dirty until stage measures > 16px');
  fakeStage.clientWidth = 540;
  fakeStage.clientHeight = 960;
  r.syncCanvasDimensions({ width: 1080, height: 1920 });
  assert.equal(r._previewLayoutDirty, false, 'Layout clears dirty flag once stage measures valid size');
  assert.ok(rendererSrc.includes('createGlyphLocalGradient('));

  // 6. Panels gradient composite swatch updater & Dialogs cover scrubber cleanup
  assert.ok(panelsSrc.includes('const swatchBg = gradEnabled') && panelsSrc.includes('background:${swatchBg}'));
  assert.ok(dialogsSrc.includes("modalLkCoverPicker')?.addEventListener('hidden.bs.modal'"));
});

test('Preview optimization: lossless opaque occlusion culling, multi-layer timeline budget, and playback motion-blur scaling', () => {
  const proj = createEmptyProject('OcclusionBench', { width: 1080, height: 1920, fps: 30, durationSec: 6 });
  proj.backgroundMode = 'blur';
  const mediaMap = new Map([
    ['v_top', { id: 'v_top', type: 'video', fileName: 'top.mp4', width: 1080, height: 1920, durationMs: 5000 }],
    ['v_mid', { id: 'v_mid', type: 'video', fileName: 'mid.mp4', width: 1080, height: 1920, durationMs: 5000 }],
    ['v_bot', { id: 'v_bot', type: 'video', fileName: 'bot.mp4', width: 1080, height: 1920, durationMs: 5000 }],
    ['img_jpg', { id: 'img_jpg', type: 'image', fileName: 'photo.jpg', mimeType: 'image/jpeg', width: 1080, height: 1920 }],
    ['img_png', { id: 'img_png', type: 'image', fileName: 'overlay.png', mimeType: 'image/png', width: 1080, height: 1920 }]
  ]);

  const topText = TimelineEngine.createTextLayer(proj, 'Judul Atas', 0, { startFrame: 0, endFrame: 120 });
  const midVideo = TimelineEngine.createMediaLayer(proj, mediaMap.get('v_top'), 0, { startFrame: 0, endFrame: 120 });
  const hiddenVideo1 = TimelineEngine.createMediaLayer(proj, mediaMap.get('v_mid'), 0, { startFrame: 0, endFrame: 120 });
  const hiddenVideo2 = TimelineEngine.createMediaLayer(proj, mediaMap.get('v_bot'), 0, { startFrame: 0, endFrame: 120 });
  proj.layers = [topText, midVideo, hiddenVideo1, hiddenVideo2];

  // Opaque full-viewport video at index 1 keeps text above it and culls both hidden videos beneath it
  const plan = computeVisibleLayerPlan(proj, 15, { mediaMap, isFlat2D: true, allowPending: true });
  assert.equal(plan.occludedByTop, true);
  assert.equal(plan.culledCount, 2);
  assert.deepEqual(plan.visibleIndices, [0, 1]);

  // Transparent or non-JPEG PNG image on top does NOT cull underlying layer (and opaque video underneath culls deeper layer)
  const pngLayer = TimelineEngine.createMediaLayer(proj, mediaMap.get('img_png'), 0, { startFrame: 0, endFrame: 120 });
  proj.layers = [pngLayer, hiddenVideo1];
  const pngSinglePlan = computeVisibleLayerPlan(proj, 15, { mediaMap, isFlat2D: true, allowPending: true });
  assert.equal(pngSinglePlan.visibleIndices.length, 2);
  assert.equal(pngSinglePlan.culledCount, 0);

  proj.layers = [pngLayer, hiddenVideo1, hiddenVideo2];
  const pngPlan = computeVisibleLayerPlan(proj, 15, { mediaMap, isFlat2D: true, allowPending: true });
  assert.equal(pngPlan.occludedByTop, true);
  assert.equal(pngPlan.culledCount, 1);
  assert.deepEqual(pngPlan.visibleIndices, [0, 1]);

  // Confirmed JPEG image covering full viewport DOES cull underlying layers, unless rotated arbitrarily or semi-transparent
  const jpgLayer = TimelineEngine.createMediaLayer(proj, mediaMap.get('img_jpg'), 0, { startFrame: 0, endFrame: 120 });
  const semiBottom = TimelineEngine.createMediaLayer(proj, mediaMap.get('v_mid'), 0, { startFrame: 0, endFrame: 120 });
  semiBottom.transform.opacity = 0.8;
  proj.layers = [jpgLayer, semiBottom];
  const jpgCoverPlan = computeVisibleLayerPlan(proj, 15, { mediaMap, isFlat2D: true });
  assert.equal(jpgCoverPlan.occludedByTop, true);
  assert.deepEqual(jpgCoverPlan.visibleIndices, [0]);

  jpgLayer.transform.rotation = 15;
  const jpgRotPlan = computeVisibleLayerPlan(proj, 15, { mediaMap, isFlat2D: true });
  assert.equal(jpgRotPlan.occludedByTop, false);
  assert.deepEqual(jpgRotPlan.visibleIndices, [0, 1]);

  jpgLayer.transform.rotation = 90;
  jpgLayer.transform.scaleX = 2.0; // swapped 90deg covers 1080x1920
  jpgLayer.transform.scaleY = 2.0;
  const jpg90Plan = computeVisibleLayerPlan(proj, 15, { mediaMap, isFlat2D: true });
  assert.equal(jpg90Plan.occludedByTop, true);
  assert.deepEqual(jpg90Plan.visibleIndices, [0]);

  // 3D mode disables flat occlusion culling safely
  assert.equal(computeVisibleLayerPlan(proj, 15, { mediaMap, isFlat2D: false }).occludedByTop, false);

  // buildNativeGpuScene with 12 layers skips occluded videos & bgBlur video + scales motionBlur subPasses by previewQuality
  const mockCtx = {
    clearRect() {}, save() {}, restore() {}, setTransform() {},
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillText() {}, strokeText() {},
    translate() {}, rotate() {}, scale() {},
    measureText: () => ({ width: 40 }),
    createLinearGradient: () => ({ addColorStop() {} })
  };
  const mkCanvas = () => ({ width: 540, height: 960, style: {}, getContext: () => mockCtx, toDataURL: () => 'data:image/png;base64,AA==' });
  const renderer = new RendererEngine(mkCanvas(), mkCanvas());
  const stacked = [];
  for (let i = 0; i < 10; i++) {
    stacked.push(TimelineEngine.createMediaLayer(proj, mediaMap.get(i % 2 === 0 ? 'v_mid' : 'v_bot'), 0, { startFrame: 0, endFrame: 120 }));
  }
  const topFullVid = TimelineEngine.createMediaLayer(proj, mediaMap.get('v_top'), 0, { startFrame: 0, endFrame: 120 });
  proj.layers = [topFullVid, ...stacked];

  const sceneRes = renderer.buildNativeGpuScene(proj, 20, mediaMap, true, true, true, { fullNative: true, uploadedTokens: new Map() });
  assert.equal(sceneRes.scenePayload.layers.length, 1, 'Occluded 10 lower videos should be culled from native scene');
  assert.equal(sceneRes.scenePayload.layers[0].id, topFullVid.id);
  assert.equal(sceneRes.scenePayload.bgLayer, undefined, 'Occluded scene skips redundant blur background layer');

  // Motion blur sub-passes budget: paused = 6, playing good = 3, playing low = disabled
  const movingOverlay = TimelineEngine.createMediaLayer(proj, mediaMap.get('img_png'), 0, { startFrame: 0, endFrame: 120 });
  movingOverlay.motionBlur = { enabled: true, strength: 0.8 };
  KeyframeEngine.setKeyframe(movingOverlay, 'x', 0, -200, 'linear');
  KeyframeEngine.setKeyframe(movingOverlay, 'x', 30, 200, 'linear');
  proj.layers = [movingOverlay, topFullVid];

  renderer.setGpuPreference(true, 'auto', 'good');
  const pausedScene = renderer.buildNativeGpuScene(proj, 15, mediaMap, false, true, true, { fullNative: true, uploadedTokens: new Map() });
  assert.equal(pausedScene.scenePayload.layers[1].subPasses.length, 6);

  const playGoodScene = renderer.buildNativeGpuScene(proj, 15, mediaMap, true, true, true, { fullNative: true, uploadedTokens: new Map() });
  assert.equal(playGoodScene.scenePayload.layers[1].subPasses.length, 3);

  renderer.setGpuPreference(true, 'auto', 'low');
  const playLowScene = renderer.buildNativeGpuScene(proj, 15, mediaMap, true, true, true, { fullNative: true, uploadedTokens: new Map() });
  assert.equal(playLowScene.scenePayload.layers[1].subPasses, undefined);
});

test('Native Choreographer VSYNC coalescing, single viewport sync, cached HUD, and composited playhead wiring', () => {
  const nativeGpuKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const timelineSrc = fs.readFileSync('app/src/main/assets/www/js/ui/timelineView.js', 'utf8');
  const cssSrc = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');

  assert.ok(nativeGpuKt.includes('import android.view.Choreographer'));
  assert.ok(nativeGpuKt.includes('vsyncFrameCallback'));
  assert.ok(nativeGpuKt.includes('vsyncScheduled.compareAndSet(false, true)'));
  assert.ok(!nativeGpuKt.includes('val adjIndices = ArrayList<Int>()'));
  assert.ok(nativeGpuKt.includes('!sizePotentiallyStale && lastNormX == normX && lastNormY == normY && lastNormW == normW && lastNormH == normH && lastNormVisible == visible'));

  const renderStart = appSrc.indexOf('  renderPreview() {');
  const renderEnd = appSrc.indexOf('  stopTemplateLivePreview(', renderStart);
  const renderPreviewSlice = appSrc.slice(renderStart, renderEnd);
  const syncCalls = renderPreviewSlice.match(/this\.syncNativePreviewViewport\(\)/g) || [];
  assert.equal(syncCalls.length, 1, 'renderPreview must call syncNativePreviewViewport only once');
  assert.ok(appSrc.includes('this._hudCache || (this._hudCache = {})'));

  assert.ok(timelineSrc.includes('translate3d(${phX}px, 0, 0)'));
  assert.ok(timelineSrc.includes('this._cachedScrollVw'));
  assert.ok(cssSrc.includes('will-change: transform;'));
});

test('Zero-alloc Mat4 *Into/*InPlace match allocating Mat4 helpers exactly', () => {
  const approxEq = (a, b) => {
    assert.equal(a.length, b.length);
    for (let i = 0; i < a.length; i++) {
      assert.ok(Math.abs(a[i] - b[i]) < 1e-5, `Mismatch at [${i}]: ${a[i]} vs ${b[i]}`);
    }
  };

  const refOrtho = Mat4.ortho(-640, 640, -360, 360, -5000, 5000);
  const dstOrtho = new Float32Array(16);
  Mat4.orthoInto(dstOrtho, -640, 640, -360, 360, -5000, 5000);
  approxEq(dstOrtho, refOrtho);

  const refPersp = Mat4.perspective((45 * Math.PI) / 180, 16 / 9, 10, 15000);
  const dstPersp = new Float32Array(16);
  Mat4.perspectiveInto(dstPersp, (45 * Math.PI) / 180, 16 / 9, 10, 15000);
  approxEq(dstPersp, refPersp);

  let refModel = Mat4.identity();
  refModel = Mat4.translate(refModel, 120, -45, 30);
  refModel = Mat4.rotateZ(refModel, 0.35);
  refModel = Mat4.rotateX(refModel, -0.22);
  refModel = Mat4.rotateY(refModel, 0.48);
  refModel = Mat4.scale(refModel, 1.5, -0.85, 1);
  refModel = Mat4.translate(refModel, -20, 15, 0);
  const refMvp = Mat4.multiply(refPersp, Mat4.multiply(refOrtho, refModel));

  const dstModel = Mat4.identity();
  Mat4.translateInPlace(dstModel, 120, -45, 30);
  Mat4.rotateZInPlace(dstModel, 0.35);
  Mat4.rotateXInPlace(dstModel, -0.22);
  Mat4.rotateYInPlace(dstModel, 0.48);
  Mat4.scaleInPlace(dstModel, 1.5, -0.85, 1);
  Mat4.translateInPlace(dstModel, -20, 15, 0);
  const vm = new Float32Array(16);
  const dstMvp = new Float32Array(16);
  Mat4.multiplyInto(vm, refOrtho, dstModel);
  Mat4.multiplyInto(dstMvp, refPersp, vm);
  approxEq(dstMvp, refMvp);
});

test('RendererEngine uses texSubImage2D on matching video frames, honors VFC frame skip, and optimizes live WebGL compositor', () => {
  let texImageCalls = 0;
  let texSubImageCalls = 0;
  const mockGl = {
    TEXTURE_2D: 0x0DE1,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812F,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    MAX_TEXTURE_SIZE: 0x0D33,
    createTexture: () => ({ id: 't_sub' }),
    bindTexture: () => {},
    texParameteri: () => {},
    getParameter: () => 2048,
    texImage2D: () => { texImageCalls += 1; },
    texSubImage2D: () => { texSubImageCalls += 1; }
  };
  const compositor = { gl: mockGl, textures: new Map(), textureMeta: new Map(), texSizes: new Map() };
  const ctx = {};
  const vidEl = {
    tagName: 'VIDEO',
    videoWidth: 1280,
    videoHeight: 720,
    paused: false,
    seeking: false,
    readyState: 4,
    currentTime: 1.0,
    _vfcSupported: true,
    _vfcCount: 1
  };

  // First upload allocates texture storage with texImage2D
  RendererEngine.prototype.getOrCreateTexture.call(ctx, compositor, 'v1', vidEl, null);
  assert.equal(texImageCalls, 1);
  assert.equal(texSubImageCalls, 0);

  // Same vfcCount & currentTime skips upload completely
  RendererEngine.prototype.getOrCreateTexture.call(ctx, compositor, 'v1', vidEl, null);
  assert.equal(texImageCalls, 1);
  assert.equal(texSubImageCalls, 0);

  // Next video frame (vfcCount advances) uses zero-alloc texSubImage2D
  vidEl._vfcCount = 2;
  vidEl.currentTime = 1.033;
  RendererEngine.prototype.getOrCreateTexture.call(ctx, compositor, 'v1', vidEl, null);
  assert.equal(texImageCalls, 1);
  assert.equal(texSubImageCalls, 1);

  // Resolution change triggers fresh texImage2D reallocation
  vidEl.videoWidth = 640;
  vidEl.videoHeight = 360;
  vidEl._vfcCount = 3;
  vidEl.currentTime = 1.066;
  RendererEngine.prototype.getOrCreateTexture.call(ctx, compositor, 'v1', vidEl, null);
  assert.equal(texImageCalls, 2);
  assert.equal(texSubImageCalls, 1);

  // Adaptive playback resolution scaling activates only during active playback
  const mkCanvas = () => ({ width: 1080, height: 1920, style: {}, getContext: () => ({ clearRect() {}, save() {}, restore() {}, setTransform() {} }) });
  const r = new RendererEngine(mkCanvas(), mkCanvas());
  r.setGpuPreference(true, 'auto', 'good');
  const pausedSize = r.getPreviewCanvasSize({ width: 1080, height: 1920 });
  r.isPlaybackActive = true;
  r._adaptivePlayScale = 0.75;
  const playDownscaled = r.getPreviewCanvasSize({ width: 1080, height: 1920 });
  assert.ok(playDownscaled.height < pausedSize.height, 'Adaptive scale should downscale during heavy playback');
  r.isPlaybackActive = false;
  assert.deepEqual(r.getPreviewCanvasSize({ width: 1080, height: 1920 }), pausedSize);

  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  assert.ok(rendererSrc.includes('preserveDrawingBuffer: Boolean(antialias)'));
  assert.ok(rendererSrc.includes('!this.glPreview?.attrs?.preserveDrawingBuffer && this._lastRenderArgs'));
});

test('Bottom icons dark/light contrast, touch-action:none clip/trim lock, and continuous ruler ticks', () => {
  const cssSrc = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const timelineSrc = fs.readFileSync('app/src/main/assets/www/js/ui/timelineView.js', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  assert.ok(cssSrc.includes('#mfBottomNav .mf-nav-btn i'), 'Bottom nav dark mode icon rule must exist');
  assert.ok(cssSrc.includes('color: #ffffff !important;'), 'Dark mode bottom icons must be pure white');
  assert.ok(cssSrc.includes('html.mf-theme-light #mfBottomNav .mf-nav-btn'), 'Light mode bottom icon rule must exist');
  assert.ok(cssSrc.includes('color: #0b2545 !important;'), 'Light mode bottom icons must be dark deep blue');

  const clipBlock = cssSrc.match(/^\.mf-clip\s*\{[\s\S]*?\}/m);
  assert.ok(clipBlock && clipBlock[0].includes('touch-action: none;'), '.mf-clip must latch touch-action: none');
  const trimBlock = cssSrc.match(/^\.mf-trim-handle\s*\{[\s\S]*?\}/m);
  assert.ok(trimBlock && trimBlock[0].includes('touch-action: none;'), '.mf-trim-handle must latch touch-action: none');

  assert.ok(timelineSrc.includes('captureEl.setPointerCapture(e.pointerId)'), 'Clip drag/trim must capture pointer immediately on pointerdown');
  assert.ok(timelineSrc.includes('rawStartFrame'), 'Ruler must render ticks continuously from x = 0 beside wheel column');
  assert.ok(!timelineSrc.includes('rgba(4, 7, 13, 0.45)'), 'Ruler must not paint a dark void left of frame 0');
  assert.ok(!appSrc.includes('const tick = async (now)'), 'Forward playback tick should avoid per-frame async Promise overhead');
});

test('Background video proxy auto-threshold switching, export full-res isolation, and native HW codec wiring', async () => {
  const proj = createEmptyProject('ProxyThresholdTest', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const hdMedia = {
    id: 'vid_hd1',
    name: 'Scene1.mp4',
    type: 'video',
    fileName: 'vid_hd1.mp4',
    url: 'https://appassets.androidplatform.net/media/vid_hd1.mp4',
    proxyFileName: 'proxy_vid_hd1.mp4',
    proxyUrl: 'https://appassets.androidplatform.net/media/proxy_vid_hd1.mp4',
    proxyWidth: 270,
    proxyHeight: 480,
    proxyStatus: 'ready',
    width: 1080,
    height: 1920,
    durationMs: 4000
  };
  const v1 = TimelineEngine.createMediaLayer(proj, hdMedia, 0, { trackRole: 'main' });
  v1.startFrame = 0;
  v1.endFrame = 120;
  const t1 = TimelineEngine.createTextLayer(proj, 'Intro', 10);
  t1.startFrame = 10;
  t1.endFrame = 90;
  TimelineEngine.addToMainTrack(proj, v1);
  TimelineEngine.addLayer(proj, t1);

  // 2 concurrent items (< DEFAULT_PROXY_CONCURRENT_THRESHOLD = 3) -> stays on original HD source
  assert.equal(DEFAULT_PROXY_CONCURRENT_THRESHOLD, 3);
  assert.equal(countConcurrentTimelineItems(proj, 30), 2);
  assert.equal(computePeakConcurrentTimelineItems(proj), 2);
  let dec = evaluateProxyDecision(proj, 30, { proxyMode: 'auto' });
  assert.equal(dec.useProxy, false);
  assert.equal(dec.reason, 'auto_below_threshold');
  assert.equal(resolvePlaybackMediaSource(hdMedia, dec.useProxy).fileName, 'vid_hd1.mp4');

  // Adjacent non-overlapping clip does not falsely raise concurrency above 2
  const v2 = TimelineEngine.createMediaLayer(proj, { ...hdMedia, id: 'vid_hd2', fileName: 'vid_hd2.mp4' }, 121);
  v2.startFrame = 121;
  v2.endFrame = 200;
  TimelineEngine.addLayer(proj, v2);
  assert.equal(computePeakConcurrentTimelineItems(proj), 2);

  // Adding a 3rd overlapping item reaches threshold (>= 3) -> auto-switches preview to proxy
  const s3 = TimelineEngine.createShapeLayer(proj, 'rectangle', 20);
  s3.startFrame = 20;
  s3.endFrame = 80;
  TimelineEngine.addLayer(proj, s3);
  assert.equal(countConcurrentTimelineItems(proj, 30), 3);
  assert.equal(computePeakConcurrentTimelineItems(proj), 3);

  dec = evaluateProxyDecision(proj, 30, { proxyMode: 'auto' });
  assert.equal(dec.useProxy, true);
  assert.equal(dec.reason, 'auto_threshold');
  const proxySrc = resolvePlaybackMediaSource(hdMedia, dec.useProxy);
  assert.equal(proxySrc.isProxy, true);
  assert.equal(proxySrc.fileName, 'proxy_vid_hd1.mp4');
  assert.equal(proxySrc.url, 'https://appassets.androidplatform.net/media/proxy_vid_hd1.mp4');

  // Modes & strict Export isolation: export NEVER uses low-res proxy
  assert.equal(evaluateProxyDecision(proj, 30, { proxyMode: 'auto', isExport: true }).useProxy, false);
  assert.equal(evaluateProxyDecision(proj, 30, { proxyMode: 'half', isExport: true }).useProxy, false);
  assert.equal(evaluateProxyDecision(proj, 30, { proxyMode: 'half', isExport: false }).useProxy, true);
  assert.equal(evaluateProxyDecision(proj, 30, { proxyMode: 'full', isExport: false }).useProxy, false);

  // RendererEngine.setGpuPreference preserves proxyMode even when previewQuality is supplied,
  // and buildNativeGpuScene swaps fileName to proxyFileName while preserving logical texW x texH
  const mkCanvas = () => ({ width: 1080, height: 1920, style: {}, getContext: () => ({ clearRect() {}, save() {}, restore() {}, setTransform() {} }) });
  const r = new RendererEngine(mkCanvas(), mkCanvas());
  r.getOrRasterizeVectorLayer = () => ({ width: 200, height: 100, toDataURL: () => 'data:image/png;base64,AAA' });
  r.setGpuPreference(true, 'auto', 'good');
  assert.equal(r.proxyMode, 'auto');

  const mMap = new Map([['vid_hd1', hdMedia]]);
  const nativeScene = r.buildNativeGpuScene(proj, 30, mMap, true, true, true, { fullNative: true });
  assert.equal(nativeScene.scenePayload.proxyActive, true);
  assert.equal(nativeScene.scenePayload.concurrentItems, 3);
  const vidNativeLayer = nativeScene.scenePayload.layers.find((l) => l.id === v1.id);
  assert.ok(vidNativeLayer);
  assert.equal(vidNativeLayer.fileName, 'proxy_vid_hd1.mp4');
  assert.equal(vidNativeLayer.isProxy, true);
  assert.equal(vidNativeLayer.texW, 1080);
  assert.equal(vidNativeLayer.texH, 1920);

  // When allowPending = false (export path), buildNativeGpuScene uses full original fileName
  const exportScene = r.buildNativeGpuScene(proj, 30, mMap, false, true, false, { fullNative: true });
  const expLayer = exportScene.scenePayload.layers.find((l) => l.id === v1.id);
  assert.equal(exportScene.scenePayload.proxyActive, false);
  assert.equal(expLayer.fileName, 'vid_hd1.mp4');
  assert.equal(expLayer.isProxy, false);

  // Kotlin VideoProxyWorker, NativeGpuPreviewView, MediaStorageHelper, MainActivity, & ProjectStorage wiring
  const workerKt = fs.readFileSync('app/src/main/java/com/example/VideoProxyWorker.kt', 'utf8');
  const nativeGpuKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const storageKt = fs.readFileSync('app/src/main/java/com/example/MediaStorageHelper.kt', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const projStoreJs = fs.readFileSync('app/src/main/assets/www/js/storage/projectStorage.js', 'utf8');

  assert.ok(workerKt.includes('class VideoProxyWorker'));
  assert.ok(workerKt.includes('isHighDefinitionVideo'));
  assert.ok(workerKt.includes('KEY_LOW_LATENCY'));
  assert.ok(nativeGpuKt.includes('FEATURE_LowLatency'));
  assert.ok(nativeGpuKt.includes('existing.sourceKey == resolvedKey'));
  assert.ok(nativeGpuKt.includes('hwActiveDecoders'));
  assert.ok(nativeGpuKt.includes('activeProxyStreams'));
  assert.ok(storageKt.includes('proxy_${id}.mp4'));
  assert.ok(mainKt.includes('enqueueVideoProxies'));
  assert.ok(mainKt.includes('setPreviewPlaybackActive'));
  assert.ok(projStoreJs.includes('item.proxyFileName'));
});

test('Keyflow-style Auto Multi-Point X 3D Scene Tracker: detects 1..12+ X points/frame, solves wall perspective, and auto-keyframes pass-by disappearance', async () => {
  // Synthetic 240x160 car-driving-forward scene with landmarks along left wall, right wall, road & horizon
  const w = 240;
  const h = 160;
  const cx = w / 2;
  const cy = h / 2 - 8;

  // World-space style landmark seeds radiating outward as car drives forward
  const baseLandmarks = [
    { ox: -52, oy: -28, r: 5 },
    { ox: -72, oy: 10, r: 6 },
    { ox: -38, oy: 36, r: 5 },
    { ox: 48, oy: -24, r: 5 },
    { ox: 70, oy: 12, r: 6 },
    { ox: 36, oy: 34, r: 5 },
    { ox: -18, oy: -38, r: 4 },
    { ox: 18, oy: -36, r: 4 },
    { ox: -16, oy: 42, r: 5 },
    { ox: 20, oy: 44, r: 5 },
    { ox: -84, oy: -8, r: 6 },
    { ox: 84, oy: -6, r: 6 }
  ];

  const synthFrame = (f) => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    // Subtle dark gradient road/walls background
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        rgba[i] = 26;
        rgba[i + 1] = 30;
        rgba[i + 2] = 38;
        rgba[i + 3] = 255;
      }
    }
    const radialScale = Math.pow(1.032, f);
    for (let li = 0; li < baseLandmarks.length; li++) {
      const lm = baseLandmarks[li];
      const lx = cx + lm.ox * radialScale;
      const ly = cy + lm.oy * radialScale;
      const rad = Math.max(3, lm.r * Math.min(1.8, radialScale));
      for (let dy = -Math.ceil(rad); dy <= Math.ceil(rad); dy++) {
        for (let dx = -Math.ceil(rad); dx <= Math.ceil(rad); dx++) {
          const px = Math.round(lx + dx);
          const py = Math.round(ly + dy);
          if (px < 0 || px >= w || py < 0 || py >= h) continue;
          // Draw crisp high-contrast corner/square landmark
          if (Math.abs(dx) <= rad * 0.7 && Math.abs(dy) <= rad * 0.7) {
            const idx = (py * w + px) * 4;
            const isInner = Math.abs(dx) <= rad * 0.3 && Math.abs(dy) <= rad * 0.3;
            rgba[idx] = isInner ? 255 : 220;
            rgba[idx + 1] = isInner ? 210 : 120;
            rgba[idx + 2] = isInner ? 40 : 60;
          }
        }
      }
    }
    return { rgba, gray: extractGrayscale(rgba, w, h) };
  };

  // Verify feature detector discovers 6..14 distributed points in a single frame
  const f0 = synthFrame(0);
  const feats = detectSceneFeatures(f0.gray, f0.rgba, w, h, [], { maxPoints: 14 });
  assert.ok(feats.length >= 6 && feats.length <= 14, `Expected 6..14 features, got ${feats.length}`);

  // Run full Multi-Point Auto 3D Scene Tracker across 18 frames
  const tracker = new TrackerEngine(null);
  let lastProgressEvt = null;
  const sceneRes = await tracker.trackSceneSequence({
    sourceLayerId: 'vid_car',
    width: w,
    height: h,
    projWidth: 1080,
    projHeight: 1920,
    analysisScale: w / 1080,
    startFrame: 0,
    endFrame: 18,
    sampleStep: 2,
    targetPointsPerFrame: 12,
    minTrackFrames: 3,
    captureFrame: async (f) => synthFrame(f),
    onFrameAnalyzed: (ev) => { lastProgressEvt = ev; }
  });

  assert.ok(lastProgressEvt && lastProgressEvt.pct >= 90);
  assert.ok(sceneRes.tracks.length >= 6, `Expected >= 6 persistent X tracks, got ${sceneRes.tracks.length}`);

  // Verify at middle frame (e.g. F8), multiple X points (up to 10+) exist simultaneously on that 1 frame
  const activeAtF8 = sceneRes.tracks.filter((t) => 8 >= t.startFrame && 8 <= t.endFrame && t.points.some((p) => p.frame === 8));
  assert.ok(activeAtF8.length >= 5, `Expected multiple (>=5) X points on frame 8, got ${activeAtF8.length}`);

  // Pick a left roadside wall X track (negative x & expanding leftward)
  let leftTrack = sceneRes.tracks.find((t) => t.surfaceHint === 'leftWall');
  if (!leftTrack) {
    // Verify surface solver on synthetic left roadside track explicitly
    const synthLeft = {
      id: 'trk_x_left',
      label: 'X99',
      startFrame: 0,
      endFrame: 20,
      points: Array.from({ length: 21 }, (_, f) => ({
        frame: f,
        x: -220 - f * 9,
        y: 10 + f * 1.2,
        z: f * 8,
        scale: 1 + f * 0.025,
        rotation: 0,
        rotX: 0,
        rotY: 0,
        score: 0.94
      }))
    };
    const solved = solveSurfaceOrientationForTrack(synthLeft, [synthLeft], 1080, 1920, { x: 0, y: -60 });
    assert.equal(solved.surfaceHint, 'leftWall');
    assert.ok(solved.suggestedOrientation.rotY > 25, 'Left wall X tilts inward with positive rotY');
    leftTrack = { ...synthLeft, ...solved };
  }

  // Pin a Text layer to the wall X marker and verify automatic per-frame 3D wall keyframes + pass-by exit fade
  const proj = createEmptyProject('KeyflowXTest', { fps: 30, width: 1080, height: 1920 });
  const vid = TimelineEngine.createMediaLayer(proj, { id: 'm_car', type: 'video', name: 'CarDrive.mp4', durationMs: 3000 }, 0, { trackRole: 'main' });
  TimelineEngine.addToMainTrack(proj, vid);
  vid.sceneTrackData = sceneRes;

  const wallTxt = TimelineEngine.createTextLayer(proj, leftTrack.startFrame);
  wallTxt.textProps.text = 'TEMBOK JALAN';
  TimelineEngine.addLayer(proj, wallTxt);

  const ok = TrackerEngine.applySceneTrackToLayer(wallTxt, sceneRes, leftTrack, {
    surfaceMode: 'auto',
    exitMode: 'passBy',
    maxEndFrame: vid.endFrame
  });
  assert.equal(ok, true);
  assert.equal(wallTxt.pinnedSceneTrackId, leftTrack.id);
  assert.ok(wallTxt.keyframes.x.length >= leftTrack.points.length);
  assert.ok(wallTxt.keyframes.rotY.length >= leftTrack.points.length);
  assert.ok(wallTxt.keyframes.z.length >= leftTrack.points.length);
  assert.equal(KeyframeEngine.getValueAtFrame(wallTxt, 'opacity', wallTxt.endFrame, 1), 0, 'Pinned wall text smoothly disappears as it passes camera');

  // Verify surface preset override updates perspective tilt cleanly without re-tracking
  const rightOrient = resolveSurfaceOrientation('rightWall', leftTrack);
  assert.ok(rightOrient.rotY < -40);

  // Verify UI, HUD, and canvas X hit-test wiring
  const html = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const rendererJs = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');

  assert.ok(html.includes('id="sceneTrackLoadingOverlay"'));
  assert.ok(html.includes('id="sceneTrackerQuickHud"'));
  assert.ok(appJs.includes('runAutoSceneTrack('));
  assert.ok(appJs.includes("startsWith('scene_x:')"));
  assert.ok(panelsJs.includes('btnStartAutoSceneTrack'));
  assert.ok(panelsJs.includes('trkSceneSurfaceMode'));
  assert.ok(rendererJs.includes('_drawSceneXMarker'));
  assert.ok(rendererJs.includes('_drawPerspectivePlanePreview'));
});

test('Stabilizer upgrade rejects foreground outliers via 9-zone RANSAC, toggles rollingShutterFix, prefers proxy, and omits competitor branding', async () => {
  const w = 192;
  const h = 108;
  const blobs = [];
  for (let gy = 18; gy <= 90; gy += 18) {
    for (let gx = 24; gx <= 168; gx += 24) {
      blobs.push({ x: gx, y: gy, r: 95, a: ((gx + gy) % 36 === 0) ? 90 : -85 });
    }
  }
  const makeScene = (camDx, camDy, fgCenterX = null) => {
    const buf = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sx = x - camDx;
        let sy = y - camDy;
        let val = 128 + (sx - 96) * 0.2 + (sy - 54) * 0.15;
        for (const b of blobs) {
          const dx = sx - b.x;
          const dy = sy - b.y;
          val += b.a * Math.exp(-(dx * dx + dy * dy) / b.r);
        }
        // Moving foreground blocker in center zone only
        if (fgCenterX !== null && Math.abs(x - fgCenterX) < 18 && Math.abs(y - 54) < 16) {
          val = ((x - fgCenterX) + (y - 54)) % 2 === 0 ? 235 : 20;
        }
        buf[y * w + x] = Math.max(0, Math.min(255, val));
      }
    }
    return buf;
  };

  const prev = makeScene(0, 0, 96);
  // True background camera motion is (+3.5, -2.5), while foreground center jumps +14px right
  const cur = makeScene(3.5, -2.5, 110);
  const est = estimateInterFrameMotion(prev, cur, w, h, 14);
  assert.ok(Math.abs(est.dx - 3.5) < 0.75, `RANSAC should follow camera background dx≈3.5, got ${est.dx}`);
  assert.ok(Math.abs(est.dy - (-2.5)) < 0.75, `RANSAC should follow camera background dy≈-2.5, got ${est.dy}`);
  assert.ok(est.inlierCount >= 6, `Expected strong background consensus, got ${est.inlierCount}`);

  // Rolling shutter toggle recomputes shearX cleanly without re-decoding
  const rawMotions = [
    { srcFrame: 0, dx: 0, dy: 0, dRot: 0, shearX: 0 },
    { srcFrame: 1, dx: 12, dy: -6, dRot: 0.008, shearX: 0.012 },
    { srcFrame: 2, dx: -11, dy: 5, dRot: -0.007, shearX: -0.011 },
    { srcFrame: 3, dx: 10, dy: -4, dRot: 0.006, shearX: 0.009 }
  ];
  const rsOn = StabilizerEngine.recomputePreset({
    srcW: 1280, srcH: 720, rawMotions, enabled: true
  }, 'recommended', { rollingShutterFix: true });
  assert.ok(rsOn.frames.some((f) => Math.abs(f.shearX) > 1e-4));
  const rsOff = StabilizerEngine.recomputePreset(rsOn, 'recommended', { rollingShutterFix: false });
  assert.ok(rsOff.frames.every((f) => f.shearX === 0));

  // Proxy-first decoding verification with mock DOM & renderer
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 192,
      height: 108,
      getContext: () => ({
        drawImage: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(192 * 108 * 4) })
      })
    })
  };
  try {
    let requestedUrl = null;
    const mockRenderer = {
      getVideoElement: (item, preferredUrl) => {
        requestedUrl = preferredUrl;
        return {
          duration: 1.0,
          currentTime: 0,
          readyState: 4,
          addEventListener: (_ev, cb) => setTimeout(cb, 0),
          removeEventListener: () => {}
        };
      },
      resolveLayerDrawable: () => ({ w: 1920, h: 1080 })
    };
    const eng = new StabilizerEngine(mockRenderer);
    const proj = { fps: 30, width: 1920, height: 1080, layers: [] };
    const vidLayer = {
      id: 'v1', type: 'video', mediaId: 'm1',
      startFrame: 0, endFrame: 6, mediaOffsetFrames: 0, speed: 1, speedCurve: 'none'
    };
    const mediaMap = new Map([['m1', {
      id: 'm1', type: 'video', url: 'orig.mp4',
      proxyStatus: 'ready', proxyUrl: 'proxy_640.mp4', width: 1920, height: 1080
    }]]);
    const res = await eng.analyzeAndStabilize({ project: proj, videoLayer: vidLayer, mediaMap });
    assert.equal(requestedUrl, 'proxy_640.mp4');
    assert.equal(res.usedProxyAnalysis, true);
  } finally {
    globalThis.document = prevDoc;
  }

  // Strict naming verification: zero occurrences of competitor brand name in stabilizer modules & UI
  const stabSrc = fs.readFileSync('app/src/main/assets/www/js/engine/stabilizerEngine.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const ktSrc = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const stabCard = panelsSrc.slice(panelsSrc.indexOf('id="videoStabilizerCard"'), panelsSrc.indexOf('renderLayerMotionBlurCardHtml', panelsSrc.indexOf('id="videoStabilizerCard"')));
  const stabAppSection = appSrc.slice(appSrc.indexOf('openStabilizerUI('), appSrc.indexOf('ensureTrackerSourceSelected('));

  assert.equal(/capcut/i.test(stabSrc), false, 'stabilizerEngine.js must not mention capcut');
  assert.equal(/capcut/i.test(stabCard), false, 'Stabilizer UI card must not mention capcut');
  assert.equal(/capcut/i.test(stabAppSection), false, 'Stabilizer app methods must not mention capcut');
  assert.ok(rendererSrc.includes('uStabWarp') && rendererSrc.includes('stabShearX'));
  assert.ok(ktSrc.includes('uStabWarp') && ktSrc.includes('stabShearX'));
});

test('AndroidBridge native MediaCodec analysis wiring works for Stabilizer and Auto Scene Tracking with zero brand leakage', async () => {
  const prevWin = globalThis.window;
  const nativeAnalyzerKt = fs.readFileSync('app/src/main/java/com/example/NativeVideoAnalyzer.kt', 'utf8');
  const nativeVisionKt = fs.readFileSync('app/src/main/java/com/example/NativeVisionAlgorithms.kt', 'utf8');
  const mainActKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');

  assert.equal(/capcut/i.test(nativeAnalyzerKt), false, 'NativeVideoAnalyzer.kt must not mention capcut');
  assert.equal(/capcut/i.test(nativeVisionKt), false, 'NativeVisionAlgorithms.kt must not mention capcut');
  assert.ok(mainActKt.includes('startNativeStabilizerAnalysis') && mainActKt.includes('startNativeSceneTrackAnalysis'));

  const capturedCalls = [];
  const winStub = {
    AndroidBridge: {
      startNativeStabilizerAnalysis: (jsonStr) => {
        const req = JSON.parse(jsonStr);
        capturedCalls.push({ kind: 'stabilizer', req });
        setTimeout(() => {
          winStub.__mfNative.onAnalysisProgress(req.jobId, { pct: 50, cur: 3, total: 6, usedProxy: true });
          winStub.__mfNative.onAnalysisComplete(req.jobId, {
            usedProxy: true,
            motions: req.sampleFrames.map((sf, i) => ({
              srcFrame: sf,
              dx: i === 0 ? 0 : (i % 2 ? 10 : -9),
              dy: i === 0 ? 0 : (i % 2 ? -4 : 4),
              dRot: i === 0 ? 0 : 0.005,
              shearX: i === 0 ? 0 : 0.004
            }))
          });
        }, 0);
        return true;
      },
      startNativeSceneTrackAnalysis: (jsonStr) => {
        const req = JSON.parse(jsonStr);
        capturedCalls.push({ kind: 'scene', req });
        setTimeout(() => {
          winStub.__mfNative.onAnalysisProgress(req.jobId, {
            pct: 50, frame: req.startFrame, endFrame: req.endFrame,
            activeCount: 2, totalTracks: 2, etaMs: 200, usedProxy: true,
            previewPoints: [{ id: 'trk_x_1', label: 'X1', x: -120, y: 20, score: 0.95, colorHex: '#FF9800' }]
          });
          winStub.__mfNative.onAnalysisComplete(req.jobId, {
            usedProxy: true,
            tracks: [
              {
                id: 'trk_x_1',
                label: 'X1',
                colorHex: '#FF9800',
                exitedEdge: true,
                points: [
                  { frame: 0, x: -120, y: 10, z: 0, scale: 1.0, score: 0.96, coasting: false },
                  { frame: 2, x: -185, y: 18, z: 120, scale: 1.15, score: 0.93, coasting: false },
                  { frame: 4, x: -260, y: 28, z: 260, scale: 1.32, score: 0.90, coasting: false }
                ]
              }
            ]
          });
        }, 0);
        return true;
      },
      cancelNativeAnalysis: () => {}
    }
  };
  globalThis.window = winStub;
  try {
    const mockRenderer = {
      resolveLayerDrawable: () => ({ w: 1920, h: 1080 }),
      getVideoElement: () => { throw new Error('JS video decode should not be called when native succeeds'); }
    };
    const proj = { fps: 30, width: 1920, height: 1080, layers: [] };
    const vidLayer = {
      id: 'v1', type: 'video', mediaId: 'm1',
      startFrame: 0, endFrame: 6, mediaOffsetFrames: 0, speed: 1, speedCurve: 'none',
      width: 1920, height: 1080
    };
    const mediaMap = new Map([['m1', {
      id: 'm1', type: 'video', fileName: 'vid1.mp4', proxyFileName: 'proxy_m1.mp4',
      proxyStatus: 'ready', proxyUrl: 'proxy_m1.mp4', width: 1920, height: 1080
    }]]);

    const stabEng = new StabilizerEngine(mockRenderer);
    const stabRes = await stabEng.analyzeAndStabilize({ project: proj, videoLayer: vidLayer, mediaMap });
    assert.equal(stabRes.nativeAnalyzed, true);
    assert.equal(stabRes.usedProxyAnalysis, true);
    assert.ok(stabRes.frames.length > 0);

    const trkEng = new TrackerEngine(mockRenderer);
    const sceneRes = await trkEng.trackSceneLayer({ project: proj, videoLayer: vidLayer, mediaMap });
    assert.equal(sceneRes.nativeAnalyzed, true);
    assert.equal(sceneRes.usedProxyAnalysis, true);
    assert.equal(sceneRes.tracks.length, 1);
    assert.ok(sceneRes.tracks[0].suggestedOrientation);
    assert.equal(capturedCalls.length, 2);
  } finally {
    globalThis.window = prevWin;
  }
});

test('TrackerEngine and StabilizerEngine guard job IDs, honor flipX/flipY & crop fallback, and respect cancel on late complete', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  try {
    // 1. flipX/flipY projection sign accuracy + late onComplete after cancel
    let sentSceneReq = null;
    let lateComplete = null;
    const winStub = {
      AndroidBridge: {
        startNativeSceneTrackAnalysis: (jsonStr) => {
          sentSceneReq = JSON.parse(jsonStr);
          lateComplete = (payload) => winStub.__mfNative.onAnalysisComplete(sentSceneReq.jobId, payload);
          return true;
        },
        cancelNativeAnalysis: () => {}
      }
    };
    globalThis.window = winStub;

    const mockRenderer = {
      resolveLayerDrawable: () => ({ w: 1920, h: 1080 }),
      getVideoElement: () => null
    };
    const proj = { fps: 30, width: 1920, height: 1080, layers: [] };
    const mediaMap = new Map([['m1', { id: 'm1', type: 'video', fileName: 'clip.mp4', width: 1920, height: 1080 }]]);

    // Test flipX = true updates projScaleX negative and projOffsetX flipped
    const trkEng = new TrackerEngine(mockRenderer);
    const flippedLayer = {
      id: 'v_flip', type: 'video', mediaId: 'm1',
      startFrame: 0, endFrame: 10, mediaOffsetFrames: 0,
      width: 1920, height: 1080, flipX: true, flipY: false,
      x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, anchorX: 0, anchorY: 0,
      keyframes: {}
    };
    const p1 = trkEng.trackSceneLayer({ project: proj, videoLayer: flippedLayer, mediaMap });
    assert.ok(sentSceneReq, 'Native scene track bridge should be called for flipped video');
    assert.ok(sentSceneReq.projScaleX < 0, 'flipX should produce negative projScaleX');
    assert.ok(sentSceneReq.projOffsetX > 0, 'flipX should produce positive projOffsetX (+half width)');

    // Cancel before native completes; late onComplete must still resolve empty cancelled result
    trkEng.cancel();
    lateComplete({
      usedProxy: false,
      tracks: [{
        id: 'trk_late', label: 'X1', colorHex: '#FF9800', exitedEdge: false,
        points: [{ frame: 0, x: 0, y: 0, z: 0, scale: 1, score: 0.9, coasting: false }, { frame: 5, x: 10, y: 0, z: 0, scale: 1, score: 0.9, coasting: false }]
      }]
    });
    const cancelledRes = await p1;
    assert.equal(cancelledRes.tracks.length, 0, 'Cancelled track must not commit tracks on late native callback');

    // 2. Non-zero 3D depth/animated keyframes must bypass direct Y-plane native bridge
    sentSceneReq = null;
    const zTiltedLayer = { ...flippedLayer, flipX: false, transform: { z: 120 } };
    const skipZ = await trkEng._tryTrackSceneNative({
      project: proj, videoLayer: zTiltedLayer, mediaMap,
      startF: 0, endF: 5, effStep: 1, targetPointsPerFrame: 8, maxTotalTracks: 20, minTrackFrames: 2
    });
    assert.equal(skipZ, null, 'Video layer with non-zero z depth should fall back to rendered capture');

    const animZLayer = { ...flippedLayer, flipX: false, keyframes: { z: [{ frame: 0, value: 0 }, { frame: 5, value: 20 }] } };
    const skipAnimZ = await trkEng._tryTrackSceneNative({
      project: proj, videoLayer: animZLayer, mediaMap,
      startF: 0, endF: 5, effStep: 1, targetPointsPerFrame: 8, maxTotalTracks: 20, minTrackFrames: 2
    });
    assert.equal(skipAnimZ, null, 'Video layer with animated z keyframes should fall back to rendered capture');

    // 3. Stale job completion in StabilizerEngine must not wipe out a newer active jobId
    let stabCallbacks = [];
    winStub.AndroidBridge.startNativeStabilizerAnalysis = (jsonStr) => {
      const req = JSON.parse(jsonStr);
      stabCallbacks.push(req.jobId);
      return true;
    };
    const stabEng = new StabilizerEngine(mockRenderer);
    const pStabA = stabEng._tryAnalyzeNative({
      mediaItem: { id: 'm1', fileName: 'clip.mp4' },
      fps: 30, srcW: 1920, srcH: 1080, aw: 192, sampleFrames: [0, 2, 4], level: 'recommended', rollingShutterFix: true
    });
    const jobA = stabCallbacks[0];
    const pStabB = stabEng._tryAnalyzeNative({
      mediaItem: { id: 'm1', fileName: 'clip.mp4' },
      fps: 30, srcW: 1920, srcH: 1080, aw: 192, sampleFrames: [0, 2, 4], level: 'recommended', rollingShutterFix: true
    });
    const jobB = stabCallbacks[1];
    assert.equal(stabEng._activeNativeJobId, jobB);
    winStub.__mfNative.onAnalysisError(jobA, 'stale error');
    await pStabA;
    assert.equal(stabEng._activeNativeJobId, jobB, 'Stale jobA finishing must not clear newer jobB active ID');
    winStub.__mfNative.onAnalysisComplete(jobB, { motions: [{ srcFrame: 0, dx: 0, dy: 0, dRot: 0 }, { srcFrame: 2, dx: 1, dy: 0, dRot: 0 }] });
    await pStabB;
    assert.equal(stabEng._activeNativeJobId, null);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('Anti-hang guards, unified native Import, independent panels, 3D Sett thumb-only sliders, temperature & All Logs, and (0,0) text pivot', async () => {
  const { ProjectStorage } = await import('../src/main/assets/www/js/storage/projectStorage.js');
  const html = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');

  // 1. ProjectStorage memory fallback & timeout safety without hanging when IndexedDB is unavailable
  const memMedia = { id: 'm_test_1', projectId: 'p1', name: 'clip.mp4', type: 'video', url: 'https://appassets.androidplatform.net/media/clip.mp4' };
  await ProjectStorage.saveMediaItem(memMedia);
  const loadedMedia = await ProjectStorage.listMediaItems('p1');
  assert.equal(loadedMedia.length, 1);
  assert.equal(loadedMedia[0].name, 'clip.mp4');

  // 2. TaskQueueManager rejects stalled tasks instead of hanging at 22%
  const qm = new TaskQueueManager();
  await assert.rejects(
    () => qm.enqueue('Stuck', () => new Promise(() => {}), 'testing', 40),
    /timed out/i
  );
  assert.equal(qm.getSnapshot().active, false);

  // 3. Unified native Import + cancellation/error callbacks in Kotlin
  assert.ok(html.includes('id="btnImportMedia"'));
  assert.ok(!html.includes('id="btnImportVisual"') && !html.includes('id="btnImportAudio"'));
  assert.ok(mainKt.includes('fun pickAnyMedia('));
  assert.ok(mainKt.includes('onMediaImportCancelled()') && mainKt.includes('onMediaImportError('));
  assert.ok(mainKt.includes('storageHelper.referenceUri('), 'Import must reference original media via SAF without duplicating');
  assert.ok(mainKt.includes('window.__mfNative.onMediaItemReady'), 'Zero-duplication import must emit onMediaItemReady directly');

  // 4. Removed sheetInspector / sheetEdit, separated panels, and Stickers without Text Templates tab
  assert.ok(!html.includes('id="sheetInspector"') && !html.includes('id="sheetEdit"'));
  for (const id of ['sheetTextTemplates', 'sheetBubble', 'sheetTtsCaps', 'sheetClipTools', 'sheetShapeStyle']) {
    assert.ok(html.includes(`id="${id}"`), `editor.html must have independent sheet #${id}`);
  }
  assert.ok(!panelsSrc.includes('renderInspector(') && !panelsSrc.includes('renderEditPanel('));
  assert.ok(!panelsSrc.includes('activeStickerSubTab'), 'Stickers panel must not merge Text Templates tab');

  // 5. Sett 3D sliders (scaleZ/rotX/rotY), native .form-range snap-free binding, HSV .form-range, and inline (i) tooltips
  const proj = createEmptyProject('Sett3DTest', { width: 1080, height: 1920, fps: 30, durationSec: 3 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  assert.equal(KeyframeEngine.getDefaultPropValue(textLayer, 'scaleZ'), 1);
  assert.equal(KeyframeEngine.getTransformAtFrame(textLayer, 0).scaleZ, 1);
  assert.ok(panelsSrc.includes("id: 'scaleZ'") && panelsSrc.includes("label: 'Tilt X'") && panelsSrc.includes("label: 'Tilt Y'") && panelsSrc.includes("label: 'Tilt Z'"));
  assert.ok(panelsSrc.includes('mf-sett-range') && panelsSrc.includes('data-tkf-range') && panelsSrc.includes('data-color-drawer-tab'));
  assert.ok(!panelsSrc.includes('enforceThumbOnlyRange') && panelsSrc.includes('mf-slider-info-btn'));
  assert.ok(css.includes('touch-action: pan-x') && css.includes('.mf-slider-tooltip-popover') && css.includes('.mf-sett-range.form-range'));
  assert.ok(css.includes('overflow-x: hidden') && css.includes('.mf-temp-sensors-grid') && css.includes('.mf-all-logs-list'));

  // 6. Settings Temperature Detectors & All Logs tab
  assert.ok(html.includes('id="btnSettingsTabLogs"') && html.includes('id="settingsPaneLogs"') && html.includes('id="monitorTempContainer"'));
  assert.ok(appSrc.includes('renderAllLogsPane') && appSrc.includes('collectMergedRuntimeLogs'));
  assert.ok(mainKt.includes('NativeRuntimeLogStore') && mainKt.includes('temperatures'));

  // 7. Exact (0, 0) center pivot for text glyphs & Canvas2D 3D tilt support
  assert.ok(rendererSrc.includes('visualMidOffset') && rendererSrc.includes('actualBoundingBoxAscent'));
  assert.ok(rendererSrc.includes('scaleZMul') && rendererSrc.includes('ctx.transform('));
});

test('Import 22% hang root-cause fixes: Long.MAX_VALUE overflow guard, async non-blocking waveform bridge, proxy cooldown & sheet cleanup', async () => {
  const audioProcKt = fs.readFileSync('app/src/main/java/com/example/NativeAudioProcessor.kt', 'utf8');
  const proxyWorkerKt = fs.readFileSync('app/src/main/java/com/example/VideoProxyWorker.kt', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const homeSrc = fs.readFileSync('app/src/main/assets/www/js/home/homeModule.js', 'utf8');

  // 1. NativeAudioProcessor must never overflow Long.MAX_VALUE + 250_000L and must guard codec stall
  assert.ok(!audioProcKt.includes('pts > endUs + 250_000L'), 'Must guard Long.MAX_VALUE overflow in streamDecodePcmChunks');
  assert.ok(audioProcKt.includes('safeEndPlusMarginUs'));
  assert.ok(audioProcKt.includes('idleCycles >= 160') && audioProcKt.includes('deadlineMs'));

  // 2. MainActivity provides async waveform extraction, pause-safe evalJs flush, and proxy import cooldown
  assert.ok(mainKt.includes('fun extractAudioWaveformAsync('));
  assert.ok(mainKt.includes('flushPendingJsScripts'));
  assert.ok(proxyWorkerKt.includes('fun deferForImport(') && proxyWorkerKt.includes('lastProgressMs'));

  // 3. AudioEngine.loadNativeWaveformPeaks uses async bridge non-blockingly and resolves via onWaveformPeaksReady
  const prevWin = globalThis.window;
  try {
    let calledAsync = null;
    let calledSync = false;
    const eng = new AudioEngine();
    globalThis.window = {
      AndroidBridge: {
        extractAudioWaveformAsync: (reqId, fileName, mediaId, bins) => {
          calledAsync = { reqId, fileName, mediaId, bins };
          queueMicrotask(() => {
            eng.resolveNativeWaveformRequest(reqId, { ok: true, peaks: [0.2, 0.8, 0.5] });
          });
        },
        extractAudioWaveformNative: () => {
          calledSync = true;
          return '{"ok":false}';
        }
      }
    };
    const peaks = await eng.loadNativeWaveformPeaks({ id: 'm_wave_1', fileName: 'clip.mp4' }, 120);
    assert.deepEqual(peaks, [0.2, 0.8, 0.5]);
    assert.ok(calledAsync && calledAsync.mediaId === 'm_wave_1');
    assert.equal(calledSync, false, 'Must prefer async bridge over blocking synchronous JNI call');
  } finally {
    globalThis.window = prevWin;
  }

  // 4. app.js & homeModule.js include UI yields, backdrop cleanup, and native cancel/error handlers
  assert.ok(appSrc.includes('onWaveformPeaksReady') && appSrc.includes('_yieldUiFrame'));
  assert.ok(appSrc.includes('offcanvas-backdrop'));
  assert.ok(homeSrc.includes('onMediaImportCancelled') && homeSrc.includes('onMediaImportError'));
});

test('Chunked import, strict 100% export, native preview and browser fallback, 3D 2-finger pan lock, unified sliders & trim press-and-hold', () => {
  const mediaHelperKt = fs.readFileSync('app/src/main/java/com/example/MediaStorageHelper.kt', 'utf8');
  const directGlKt = fs.readFileSync('app/src/main/java/com/example/DirectGlExportEngine.kt', 'utf8');
  const mp4ExporterKt = fs.readFileSync('app/src/main/java/com/example/NativeMp4Exporter.kt', 'utf8');
  const nativePreviewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const exportJs = fs.readFileSync('app/src/main/assets/www/js/export/exportEngine.js', 'utf8');
  const homeJs = fs.readFileSync('app/src/main/assets/www/js/home/homeModule.js', 'utf8');
  const telemetryJs = fs.readFileSync('app/src/main/assets/www/js/utils/telemetryMonitor.js', 'utf8');
  const timelineJs = fs.readFileSync('app/src/main/assets/www/js/ui/timelineView.js', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const chunkedJs = fs.readFileSync('app/src/main/assets/www/js/utils/chunkedFileReader.js', 'utf8');

  // 1. Zero-duplication SAF media import + JS 256KB slice fallback utility
  assert.ok(mediaHelperKt.includes('fun referenceUri(') && mediaHelperKt.includes('fun openResolvedMedia('));
  assert.ok(mainKt.includes('onMediaImportProgress'));
  assert.ok(homeJs.includes('onMediaImportProgress'));
  assert.ok(chunkedJs.includes('DEFAULT_CHUNK_BYTES') && chunkedJs.includes('fileOrBlob.slice'));
  assert.ok(appJs.includes('onMediaImportProgress') && appJs.includes('readFileAsObjectUrlChunked'));

  // 2. Export reaches strict 100% cleanly before completion UI
  assert.ok(appJs.includes('onExportProgress') && appJs.includes("textContent = '100%'"));
  assert.ok(exportJs.includes('_exportProgressHandler') && exportJs.includes('onProgress(100'));
  assert.ok(mainKt.includes('onExportProgress') && mp4ExporterKt.includes('onProgress') && mp4ExporterKt.includes('copyFileChunkedWithProgress'));
  assert.ok(directGlKt.includes('renderSceneAndSwap'));

  // 3. 4 preview engine modes (native_gpu, webview, dynamic, alternating) + GPU utilization boost
  assert.ok(editorHtml.includes('value="native_gpu" selected') && editorHtml.includes('chkSettingGpuAccel'));
  assert.ok(appJs.includes('_resolveEffectiveEngineState') && appJs.includes('useNative: false, bridgeAvailable: false') && appJs.includes('useNative: true, bridgeAvailable: true'));
  assert.ok(telemetryJs.includes('usingNativeGpu'));
  assert.ok(nativePreviewKt.includes('GLES') && nativePreviewKt.includes('NativeGpuPreviewView'));

  // 4. 3D 2-finger pan keeps orbit locked out until all fingers lift
  assert.ok(appJs.includes("mode: 'wait_all_lift'") && appJs.includes('if (pointers.size !== 1) return;'));

  // 5. Timeline trim handle requires press-and-hold (no instant drag trim)
  assert.ok(timelineJs.includes('TRIM_HOLD_DELAY_MS') && !timelineJs.includes('distPx >= 5'));

  // 6. Unified .form-range sliders + (i) info tooltip popover across HTML, panels, and app
  assert.ok(editorHtml.includes('mf-slider-info-btn'));
  assert.ok(panelsJs.includes('mf-slider-info-btn') && panelsJs.includes('_sliderInfoBtnHtml'));
  assert.ok(appJs.includes('_initSliderInfoPopoverHandler') && appJs.includes('mfSliderInfoPopover'));
});

test('Library-first import & canvas preview, Performance Mode cards, unlimited 360+ orbit, Environment 3D particles & 2-col Ease Collage', () => {
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const rendererJs = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const nativePreviewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const directGlKt = fs.readFileSync('app/src/main/java/com/example/DirectGlExportEngine.kt', 'utf8');

  // 1. Library-first import & un-added Media Library canvas preview
  assert.ok(editorHtml.includes('id="mediaPreviewOverlay"') && editorHtml.includes('id="mediaPreviewVideo"') && editorHtml.includes('id="btnMediaPrevAdd"'));
  assert.ok(appJs.includes('previewMediaLibraryItem(') && appJs.includes('closeMediaPreview('));
  assert.ok(appJs.includes("triggerDeviceAnyMediaPick(intent = 'library')"));
  assert.ok(appJs.includes("this.triggerDeviceVisualPick('library')"));
  assert.ok(panelsJs.includes('previewMediaLibraryItem'));

  // 2. Ease Curve 2-column collage + 18 balanced modes/presets
  assert.ok(studioCss.includes('.mf-ease-template-strip') && studioCss.includes('grid-template-columns: repeat(2, minmax(0, 1fr))'));
  assert.ok(panelsJs.includes("{ id: 'hold', lbl: 'Hold' }"));

  // 3. Performance Mode cards & optimized Native GPU decoder/GL pipeline
  assert.ok(editorHtml.includes('id="btnPerfNativeGpu"') && !editorHtml.includes('id="btnPerfWebview"'));
  assert.ok(appJs.includes('_syncPerfModeCardsUI') && appJs.includes('data-perf-mode-opt'));
  assert.ok(nativePreviewKt.includes('fwdSeekThresholdUs = if (playing && !rev) 3_000_000L else 450_000L'));
  assert.ok(nativePreviewKt.includes('NativePlaybackHelpers.evaluateVideoFrameAction('));
  assert.ok(!nativePreviewKt.includes('GLES20.glFinish()'));

  // 4. Unlimited 360+ orbit & unbounded 3D space
  assert.ok(!appJs.includes('clamp(Math.round((gesture.origCam.rotY || 0) + dx * 0.38), -175, 175)'));
  assert.ok(rendererJs.includes('Math.pow(2, loPow)') && rendererJs.includes('projectClippedSegment('));
  const proj = createEmptyProject('Orbit360Proj');
  KeyframeEngine.applyCameraPreset(proj.camera, 'orbit360', 0, 30);
  const camKfsY = proj.camera.keyframes.rotY;
  assert.ok(camKfsY.some((k) => k.value === 360), 'orbit360 camera preset rotates full 360 degrees');

  // 5. Environment 3D particle layer with infinite disappear/respawn lifecycle + native GL batching
  const envProj = createEmptyProject('EnvProj', { durationSec: 40 });
  const snowLayer = TimelineEngine.createEnvironmentLayer(envProj, 'snow', 0);
  assert.equal(snowLayer.type, 'environment');
  assert.equal(snowLayer.envProps.presetId, 'snow');
  assert.equal(snowLayer.envProps.shape, 'snow');
  const p0 = TimelineEngine.evaluateEnvironmentParticles(snowLayer, 0, 1080, 1920);
  const pLater = TimelineEngine.evaluateEnvironmentParticles(snowLayer, 15, 1080, 1920);
  const pFar = TimelineEngine.evaluateEnvironmentParticles(snowLayer, 35, 1080, 1920);
  assert.ok(p0.length >= 20 && pLater.length >= 20 && pFar.length >= 20, 'Environment particles keep respawning continuously across long timelines');
  assert.notEqual(p0[0].y, pFar[0].y, 'Particles move across frames');
  assert.ok(editorHtml.includes('id="btn3DAddEnv"') && editorHtml.includes('id="sheetEnvironment"'));
  assert.ok(nativePreviewKt.includes('drawParticleBatch') && directGlKt.includes('drawParticleBatch'));
});

test('Environment 3D non-selectable canvas lock, Clouds/Moon/Sun/Dust presets, and Directed vs Free motion kinematics', () => {
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const rendererJs = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');

  // 1. Environment layers cannot be selected/boxed/dragged on canvas
  assert.ok(rendererJs.includes("l.type === 'environment') continue;"));
  assert.ok(appJs.includes("layer?.type === 'environment' && !isCamRig") && appJs.includes("layer.type !== 'environment'"));

  // 2. Clouds, Moon, Sun, and Dust presets exist and celestial count=1 is preserved
  const envProj = createEmptyProject('SkyEnvProj', { durationSec: 20 });
  const clouds = TimelineEngine.createEnvironmentLayer(envProj, 'clouds', 0);
  const moon = TimelineEngine.createEnvironmentLayer(envProj, 'moon', 0);
  const sun = TimelineEngine.createEnvironmentLayer(envProj, 'sun', 0);
  const dust = TimelineEngine.createEnvironmentLayer(envProj, 'dust', 0);
  assert.equal(clouds.envProps.shape, 'cloud');
  assert.equal(moon.envProps.shape, 'moon');
  assert.equal(sun.envProps.shape, 'sun');
  assert.equal(dust.envProps.motionMode, 'free');

  const moonParts = TimelineEngine.evaluateEnvironmentParticles(moon, 2, 1280, 720);
  const sunParts = TimelineEngine.evaluateEnvironmentParticles(sun, 4, 1280, 720);
  assert.equal(moonParts.length, 1, 'Moon preset renders exactly 1 3D celestial body');
  assert.equal(sunParts.length, 1, 'Sun preset renders exactly 1 3D celestial body');
  assert.ok(moonParts[0].size >= 180 && sunParts[0].size >= 210);

  // 3. Directed vs Free motion mode produce distinct particle distributions
  const dirSnow = TimelineEngine.createEnvironmentLayer(envProj, 'snow', 0, { envProps: { motionMode: 'directed', turbulence: 0, wind: 0, gravity: 0, dirAzimuth: 90, dirElevation: 0, speed: 200 } });
  const freeSnow = TimelineEngine.createEnvironmentLayer(envProj, 'snow', 0, { envProps: { motionMode: 'free', turbulence: 0, wind: 0, gravity: 0, dirAzimuth: 90, dirElevation: 0, speed: 200, seed: dirSnow.envProps.seed } });
  const d0 = TimelineEngine.evaluateEnvironmentParticles(dirSnow, 0, 1280, 720);
  const d1 = TimelineEngine.evaluateEnvironmentParticles(dirSnow, 0.5, 1280, 720);
  const f0 = TimelineEngine.evaluateEnvironmentParticles(freeSnow, 0, 1280, 720);
  const f1 = TimelineEngine.evaluateEnvironmentParticles(freeSnow, 0.5, 1280, 720);
  const directedSameCycle = d1.filter((p, idx) => p.cycle === d0[idx].cycle);
  const directedDxSign = directedSameCycle.filter((p) => p.x > d0[p.id].x).length;
  const freeSameCycle = f1.filter((p, idx) => p.cycle === f0[idx].cycle);
  const freeDxPos = freeSameCycle.filter((p) => p.x > f0[p.id].x).length;
  assert.ok(directedSameCycle.length > 0 && directedDxSign === directedSameCycle.length, 'Directed mode moves uniformly toward azimuth');
  assert.ok(freeDxPos > 0 && freeDxPos < freeSameCycle.length, 'Free mode disperses particles in multiple random directions');

  // 4. Renderer sprites and UI motionMode controls exist
  assert.ok(rendererJs.includes("shape === 'cloud'") && rendererJs.includes("shape === 'moon'") && rendererJs.includes("shape === 'sun'"));
  assert.ok(panelsJs.includes('data-env-motion="directed"') && panelsJs.includes('data-env-motion="free"'));
  assert.ok(panelsJs.includes('min="1" max="220"'));

  // 5. Environment contextual bottom toolbar keeps ONLY Atur Environment & Delete (no Preset/Partikel, Animation, Track 3D, or Duplicate)
  const envBranchMatch = appJs.match(/else if \(layer\.type === 'environment'\) \{[\s\S]*?\n\s*\}/);
  assert.ok(envBranchMatch, 'Environment contextual toolbar branch exists');
  const envBranch = envBranchMatch[0];
  assert.ok(envBranch.includes('Atur Environment') && envBranch.includes("openSheet('sheetEnvironment')"));
  assert.ok(envBranch.includes('commonDel'));
  assert.ok(!envBranch.includes('commonDup'), 'Duplicate button removed for environment layers');
  assert.ok(!envBranch.includes('Preset/Partikel'), 'Preset/Partikel redundant button removed');
  assert.ok(!envBranch.includes('commonAnim'), 'Animation button removed for environment layers');
  assert.ok(!envBranch.includes('openTrackerUI'), 'Track 3D button removed for environment layers');

  // 6. openSheet cancels pending hideOpenSheets cleanup timer and avoids mid-hiding Offcanvas desync
  assert.ok(appJs.includes('clearTimeout(this._sheetCleanupTimer)') && appJs.includes("document.querySelectorAll('.offcanvas[data-force-closing=\"1\"]')"));
  const addEnvMatch = appJs.match(/addEnvironmentLayerAndOpen\(presetId = 'spheres'\) \{[\s\S]*?\n\s*\}/);
  assert.ok(addEnvMatch && !addEnvMatch[0].includes('hideOpenSheets()'), 'addEnvironmentLayerAndOpen opens sheetEnvironment directly without hideOpenSheets race');
});

test('Environment 3D Random Coloring: palette variation, deterministic colorSeed, GL tint serialization, and UI toggles', () => {
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const rendererJs = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const nativePreviewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const directGlKt = fs.readFileSync('app/src/main/java/com/example/DirectGlExportEngine.kt', 'utf8');

  assert.ok(ENVIRONMENT_RANDOM_PALETTE.length >= 12, 'Curated random palette provides rich distinct hues');

  const proj = createEmptyProject('RandEnvProj', { fps: 30, durationSec: 15, width: 1280, height: 720 });
  const dualLayer = TimelineEngine.createEnvironmentLayer(proj, 'spheres', 0);
  assert.equal(dualLayer.envProps.colorMode, 'dual');
  const dualParts = TimelineEngine.evaluateEnvironmentParticles(dualLayer, 1.5, 1280, 720);
  assert.equal(dualParts[0].colorHex, null);
  assert.equal(dualParts[0].colorRgb, null);

  const randLayer = TimelineEngine.createEnvironmentLayer(proj, 'spheres', 0, {
    envProps: { count: 48, colorMode: 'random', randomColors: true, colorSeed: 424242, seed: 10101 }
  });
  const randA = TimelineEngine.evaluateEnvironmentParticles(randLayer, 1.5, 1280, 720);
  const randB = TimelineEngine.evaluateEnvironmentParticles(randLayer, 1.5, 1280, 720);
  assert.equal(randA.length, 48);
  assert.deepEqual(
    randA.map((p) => p.colorHex),
    randB.map((p) => p.colorHex),
    'Random coloring is deterministic for a given colorSeed & time'
  );
  const distinctHexes = new Set(randA.map((p) => p.colorHex).filter(Boolean));
  assert.ok(distinctHexes.size >= 8, `Expected many varied sphere colors, got ${distinctHexes.size}`);
  for (const p of randA) {
    assert.ok(Array.isArray(p.colorRgb) && p.colorRgb.length === 3);
    assert.ok(p.colorRgb.every((c) => Number.isFinite(c) && c >= 0 && c <= 1));
  }

  // Changing colorSeed shuffles particle colors without resetting particle positions
  const shuffledLayer = TimelineEngine.createEnvironmentLayer(proj, 'spheres', 0, {
    envProps: { count: 48, colorMode: 'random', randomColors: true, colorSeed: 989898, seed: 10101 }
  });
  const randShuffled = TimelineEngine.evaluateEnvironmentParticles(shuffledLayer, 1.5, 1280, 720);
  assert.equal(randShuffled[0].x, randA[0].x, 'Shuffling colors preserves particle positions');
  assert.ok(
    randShuffled.some((p, idx) => p.colorHex !== randA[idx].colorHex),
    'New colorSeed produces new random sphere color assignments'
  );

  // Renderer WebGL + Canvas2D + Native GL + Direct GL Export all handle per-particle color tint
  assert.ok(rendererJs.includes("ep.randomColors === true || ep.colorMode === 'random'"));
  assert.ok(rendererJs.includes('gl.uniform4f(uColorTint, pt.colorRgb[0], pt.colorRgb[1], pt.colorRgb[2], 0.90)'));
  assert.ok(rendererJs.includes('this.getEnvironmentSpriteCanvas(ep, pt.colorHex)'));
  assert.ok(nativePreviewKt.includes('po.optJSONArray("tint")') && nativePreviewKt.includes('GLES20.glUniform4f(u.uColorTint, p.tintR, p.tintG, p.tintB, p.tintA)'));
  assert.ok(directGlKt.includes('po.optJSONArray("tint")') && directGlKt.includes('GLES20.glUniform4f(u.uColorTint, p.tintR, p.tintG, p.tintB, p.tintA)'));

  // Panels UI provides Pewarnaan toggle & shuffle button
  assert.ok(panelsJs.includes('data-env-color-mode="dual"') && panelsJs.includes('data-env-color-mode="random"'));
  assert.ok(panelsJs.includes('id="btnEnvShuffleColors"'));
});

test('Environment 3D Bug Fixes: split/trim mediaOffset, camera zoom & round orbit spheres, celestial continuity, duplicate offset, cache pruning, context menu', () => {
  const rendererJs = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  const mkCanvas = () => ({
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ({ clearRect: () => {} }),
    getBoundingClientRect: () => ({ width: 360, height: 202 })
  });
  const renderer = new RendererEngine(mkCanvas(), mkCanvas());

  // 1. Split & Trim continuity: _buildEnvParticleMvps honors mediaOffsetFrames & layer.speed
  const proj = createEmptyProject('EnvSplitProj', { fps: 30, durationSec: 20, width: 1280, height: 720 });
  const env = TimelineEngine.createEnvironmentLayer(proj, 'spheres', 0, {
    startFrame: 0,
    endFrame: 300,
    envProps: { count: 16, speed: 140, seed: 5555, colorMode: 'random', randomColors: true, colorSeed: 7777 }
  });
  TimelineEngine.addLayer(proj, env);
  const origIdent = Mat4.identity();
  const projMat = Mat4.perspective((45 * Math.PI) / 180, 1280 / 720, 10, 50000);
  const trIdentity = { dx: 0, dy: 0, rotDelta: 0, scaleMul: 1, alphaMul: 1 };
  const tfZero = { x: 0, y: 0, z: 0, rotation: 0, rotX: 0, rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1, opacity: 1 };

  const viewCam = Mat4.translate(Mat4.identity(), 0, 0, -869);
  const beforeSplit = renderer._buildEnvParticleMvps(env, 90, 30, proj, viewCam, projMat, false, null, tfZero, trIdentity);
  const rightHalf = TimelineEngine.splitClipAtFrame(proj, env.id, 90);
  assert.ok(rightHalf && rightHalf.mediaOffsetFrames === 90, 'Split sets mediaOffsetFrames on right environment clip');
  const atSplitStart = renderer._buildEnvParticleMvps(rightHalf, 90, 30, proj, viewCam, projMat, false, null, tfZero, trIdentity);
  assert.equal(atSplitStart.length, beforeSplit.length);
  assert.ok(Math.abs(atSplitStart[0].mvp[12] - beforeSplit[0].mvp[12]) < 1e-3, 'Right split half matches exact particle pose at split frame');
  assert.ok(Array.isArray(atSplitStart[0].colorRgb), 'MVP output carries per-particle colorRgb for WebGL tint');

  // 2. Spheres remain round (1:1 aspect) from any 3D orbit angle AND scale with camera zoom & layer scale
  const viewZoom2x = Mat4.rotateX(Mat4.rotateY(Mat4.scale(Mat4.translate(Mat4.identity(), 0, 0, -869), 2, 2, 1), 1.15), -0.75);
  const viewZoom1x = Mat4.rotateX(Mat4.rotateY(Mat4.scale(Mat4.translate(Mat4.identity(), 0, 0, -869), 1, 1, 1), 1.15), -0.75);
  const singleSphere = TimelineEngine.createEnvironmentLayer(proj, 'spheres', 0, {
    envProps: { count: 1, sizeMin: 50, sizeMax: 50, speed: 0, gravity: 0, wind: 0, turbulence: 0, spreadX: 200, spreadY: 200, spreadZ: 200, seed: 222 }
  });
  const mvp1x = renderer._buildEnvParticleMvps(singleSphere, 10, 30, proj, viewZoom1x, projMat, false, null, tfZero, trIdentity);
  const mvp2x = renderer._buildEnvParticleMvps(singleSphere, 10, 30, proj, viewZoom2x, projMat, false, null, tfZero, trIdentity);
  assert.equal(mvp1x.length, 1);
  assert.equal(mvp2x.length, 1);
  // Check projected screen width == screen height for sphere from orbited camera angle
  const c1 = renderer.projectMatPoint(mvp1x[0].mvp, 0, 0, 0, 1280, 720);
  const r1 = renderer.projectMatPoint(mvp1x[0].mvp, 0.5, 0, 0, 1280, 720);
  const b1 = renderer.projectMatPoint(mvp1x[0].mvp, 0, 0.5, 0, 1280, 720);
  const w1 = Math.hypot(r1.x - c1.x, r1.y - c1.y);
  const h1 = Math.hypot(b1.x - c1.x, b1.y - c1.y);
  assert.ok(Math.abs(w1 - h1) < 0.5, `Sphere remains 1:1 round when orbited (${w1.toFixed(2)} vs ${h1.toFixed(2)})`);
  const c2 = renderer.projectMatPoint(mvp2x[0].mvp, 0, 0, 0, 1280, 720);
  const r2 = renderer.projectMatPoint(mvp2x[0].mvp, 0.5, 0, 0, 1280, 720);
  const w2 = Math.hypot(r2.x - c2.x, r2.y - c2.y);
  assert.ok(Math.abs(w2 / w1 - 2.0) < 0.15, `Camera zoom 2x scales sphere billboard proportionally (${(w2 / w1).toFixed(2)}x)`);

  // Non-uniform layer scale still keeps spheres circular
  const nonUniformTf = { ...tfZero, scaleX: 2, scaleY: 0.5 };
  const mvpNonUnif = renderer._buildEnvParticleMvps(singleSphere, 10, 30, proj, viewZoom1x, projMat, false, null, nonUniformTf, trIdentity);
  const cn = renderer.projectMatPoint(mvpNonUnif[0].mvp, 0, 0, 0, 1280, 720);
  const rn = renderer.projectMatPoint(mvpNonUnif[0].mvp, 0.5, 0, 0, 1280, 720);
  const bn = renderer.projectMatPoint(mvpNonUnif[0].mvp, 0, 0.5, 0, 1280, 720);
  assert.ok(Math.abs(Math.hypot(rn.x - cn.x, rn.y - cn.y) - Math.hypot(bn.x - cn.x, bn.y - cn.y)) < 0.5);

  // 3. Celestial presets (Moon/Sun) stay illuminated across long playback without fading out & teleporting
  const moonLayer = TimelineEngine.createEnvironmentLayer(proj, 'moon', 0);
  const sunLayer = TimelineEngine.createEnvironmentLayer(proj, 'sun', 0);
  for (const t of [0, 5, 14, 17, 25, 45]) {
    const mp = TimelineEngine.evaluateEnvironmentParticles(moonLayer, t, 1280, 720);
    const sp = TimelineEngine.evaluateEnvironmentParticles(sunLayer, t, 1280, 720);
    assert.ok(mp[0].alpha > 0.9 && mp[0].cycle === 0, `Moon remains continuously illuminated at t=${t}s`);
    assert.ok(sp[0].alpha > 0.9 && sp[0].cycle === 0, `Sun remains continuously illuminated at t=${t}s`);
  }

  // 4. Duplicate & Paste do not shift locked environment layers off (0, 0)
  const dupEnv = TimelineEngine.duplicateLayer(proj, env.id);
  assert.equal(dupEnv.transform.x, 0);
  assert.equal(dupEnv.transform.y, 0);
  const clipCopy = TimelineEngine.cloneLayersForClipboard(proj, [env.id]);
  const pasted = TimelineEngine.pasteLayersAtFrame(proj, clipCopy, 30);
  assert.equal(pasted[0].transform.x, 0);
  assert.equal(pasted[0].transform.y, 0);

  // 5. Texture key stability (__env) & cache pruning + context menu + engine state fixes
  assert.ok(rendererJs.includes('`${layer.id}__env`'), 'Environment uses stable ${layer.id}__env texture key');
  assert.ok(rendererJs.includes("texKey.endsWith('__env')"), 'Renderer pruneUnusedCaches preserves __env textures');
  assert.ok(rendererJs.includes("const envBlendMap = { add: 'lighter', screen: 'screen', multiply: 'multiply' }"));
  assert.ok(appJs.includes('`${l.id}__env`'), 'App pruneAllUnusedCaches preserves __env native textures');
  assert.ok(rendererJs.includes('l.visible === false') && appJs.includes("l.type === 'environment'"));
  const ctxMatch = appJs.match(/openClipContextMenu\(layerId[\s\S]*?const isEnv = layer\.type === 'environment';[\s\S]*?\n\s*for \(const item of items\)/);
  assert.ok(ctxMatch && ctxMatch[0].includes("label: 'Atur Environment'"), 'Context menu shows Atur Environment for environment layers');
});

test('Environment 3D Sliders: unified Adjust & Cutout .form-range style with inline info (i) tooltips and live preview/commit', () => {
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');

  // 1. All 11 Environment sliders use .form-range + _sliderHeadHtml + .mf-slider-info-btn
  const envSectionMatch = panelsJs.match(/renderEnvironmentPanel\(opts = \{\}\) \{[\s\S]*?\n  esc\(str\) \{/);
  assert.ok(envSectionMatch, 'renderEnvironmentPanel method found');
  const envSection = envSectionMatch[0];
  assert.ok(envSection.includes('class="form-range"'), 'Environment panel uses standard Adjust & Cutout .form-range sliders');
  assert.ok(!envSection.includes('_envThumbTrackHtml'), 'Legacy thick custom track markup removed');

  const envIds = [
    'rngEnvCount', 'rngEnvSpeed', 'rngEnvAz', 'rngEnvEl',
    'rngEnvGrav', 'rngEnvWind', 'rngEnvTurb', 'rngEnvSpread',
    'rngEnvSizeMin', 'rngEnvSizeMax', 'rngEnvOp'
  ];
  for (const id of envIds) {
    assert.ok(envSection.includes(`id="${id}"`), `Missing input ${id}`);
  }
  const headMatches = envSection.match(/this\._sliderHeadHtml\(/g) || [];
  assert.ok(headMatches.length >= 11, `Expected >=11 _sliderHeadHtml calls with info tooltips, found ${headMatches.length}`);

  // CSS defines compact lightweight .form-range styling matching Adjust & Cutout
  assert.ok(css.includes('.mf-capcut-slider::-webkit-slider-thumb') && css.includes('.mf-capcut-slider::-moz-range-thumb'));

  // 2. Pure math helper preserved for backwards compatibility
  assert.equal(PanelsUI.computeEnvSliderDragValue(64, 0, 120, 1, 220, 1), 64);
  assert.equal(PanelsUI.computeEnvSliderDragValue(0, 60, 120, -180, 180, 2), 180);
  assert.equal(PanelsUI.computeEnvSliderDragValue(200, 100, 120, 1, 220, 1), 220);

  // 3. Interactive DOM simulation verifying input live-previews without committing and change commits once
  class MockNode {
    constructor(tag = 'div', id = '') {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.dataset = {};
      this.style = {};
      this.attrs = {};
      this.children = [];
      this.listeners = new Map();
      this._classSet = new Set();
      this.classList = {
        add: (...cls) => cls.forEach((c) => this._classSet.add(c)),
        remove: (...cls) => cls.forEach((c) => this._classSet.delete(c)),
        contains: (c) => this._classSet.has(c)
      };
      this.textContent = '';
      this.value = '';
      this.min = '';
      this.max = '';
      this.step = '';
      this._rect = { left: 0, width: 120, top: 0, height: 22 };
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
      else if (k === 'min') this.min = String(v);
      else if (k === 'max') this.max = String(v);
      else if (k === 'step') this.step = String(v);
      else if (k === 'value') this.value = String(v);
      else if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = String(v);
      }
    }
    getAttribute(k) { return this.attrs[k] ?? null; }
    getBoundingClientRect() { return this._rect; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this.listeners.get(type)?.delete(fn);
    }
    dispatch(type, ev = {}) {
      const e = { preventDefault() {}, stopPropagation() {}, target: this, ...ev };
      if (typeof this[`on${type}`] === 'function') this[`on${type}`](e);
      for (const fn of [...(this.listeners.get(type) || [])]) fn(e);
    }
    _findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const ch of this.children) ch._findAll(pred, out);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel) {
      if (sel.startsWith('#')) {
        const targetId = sel.slice(1);
        return this._findAll((n) => n.id === targetId);
      }
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        return this._findAll((n) => n._classSet.has(cls));
      }
      if (sel.startsWith('[') && sel.endsWith(']')) {
        const eq = sel.indexOf('=');
        const attr = eq > 0 ? sel.slice(1, eq) : sel.slice(1, -1);
        const val = eq > 0 ? sel.slice(eq + 1, -1).replace(/^"|"$/g, '') : null;
        return this._findAll((n) => (eq > 0 ? n.attrs[attr] === val : attr in n.attrs));
      }
      return [];
    }
    set innerHTML(html) {
      this.children = [];
      const stack = [this];
      const tagRe = /<\/([a-z0-9-]+)>|<([a-z0-9-]+)([^>]*?)(\/?)>/gi;
      let m;
      while ((m = tagRe.exec(html)) !== null) {
        if (m[1]) {
          if (stack.length > 1) stack.pop();
          continue;
        }
        const tag = m[2];
        const rawAttrs = m[3] || '';
        const selfClose = Boolean(m[4]) || tag === 'input';
        const node = new MockNode(tag);
        const attrRe = /([a-zA-Z0-9:-]+)\s*=\s*"([^"]*)"/g;
        let am;
        while ((am = attrRe.exec(rawAttrs)) !== null) {
          if (am[1] === 'class') {
            am[2].split(/\s+/).filter(Boolean).forEach((c) => node.classList.add(c));
          } else {
            node.setAttribute(am[1], am[2]);
          }
        }
        stack[stack.length - 1].children.push(node);
        if (!selfClose) stack.push(node);
      }
    }
  }

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const bodyNode = new MockNode('div', 'environmentBody');
  try {
    globalThis.document = {
      getElementById: (id) => (id === 'environmentBody' ? bodyNode : null)
    };
    globalThis.window = new MockNode('window');

    const proj = createEmptyProject('SliderFormRangeTest', { width: 1280, height: 720, fps: 60, durationSec: 10 });
    const envLayer = TimelineEngine.createEnvironmentLayer(proj, 'spheres', 0, {
      envProps: { count: 50, sizeMin: 12, sizeMax: 42 }
    });
    TimelineEngine.addLayer(proj, envLayer);

    let liveRenderCalls = 0;
    let commitMutateCalls = 0;
    const mockApp = {
      project: proj,
      getSelectedLayer: () => envLayer,
      mutateProject: (fn) => { commitMutateCalls += 1; fn(); },
      renderPreview: () => { liveRenderCalls += 1; }
    };
    const panels = new PanelsUI(mockApp);
    panels.isSheetOpen = (id) => id === 'sheetEnvironment';
    panels.renderEnvironmentPanel({ force: true });

    for (const id of envIds) {
      const inp = bodyNode.querySelector(`#${id}`);
      assert.ok(inp && inp.classList.contains('form-range'), `${id} rendered as standard .form-range`);
    }
    assert.ok(bodyNode.querySelectorAll('.mf-slider-info-btn').length >= 11, 'Each slider has info tooltip button');

    const countInput = bodyNode.querySelector('#rngEnvCount');
    const countLbl = bodyNode.querySelector('#lblEnvCount');
    countInput.dispatch('pointerdown', { pointerId: 1 });
    countInput.value = '105';
    countInput.dispatch('input', {});
    assert.equal(envLayer.envProps.count, 105);
    assert.equal(countLbl.textContent, '105');
    assert.equal(liveRenderCalls, 1);
    assert.equal(commitMutateCalls, 0);

    countInput.dispatch('change', {});
    assert.equal(commitMutateCalls, 1, 'Change commits once to project history');

    // SizeMin upward adjusts SizeMax & SizeMax downward clamps at SizeMin
    const sizeMinInput = bodyNode.querySelector('#rngEnvSizeMin');
    const sizeMaxInput = bodyNode.querySelector('#rngEnvSizeMax');
    const sizeMaxLbl = bodyNode.querySelector('#lblEnvSizeMax');

    sizeMinInput.value = '102';
    sizeMinInput.dispatch('input', {});
    assert.equal(envLayer.envProps.sizeMin, 102);
    assert.equal(envLayer.envProps.sizeMax, 102);
    assert.equal(sizeMaxInput.value, '102');
    assert.equal(sizeMaxLbl.textContent, '102px');
    sizeMinInput.dispatch('change', {});

    sizeMaxInput.value = '40';
    sizeMaxInput.dispatch('input', {});
    assert.equal(envLayer.envProps.sizeMax, 102);
    assert.equal(sizeMaxInput.value, '102');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('Timeline zoom-out unlocks 1m and 1h ruler scales when items reach >= 1 minute or >= 1 hour', () => {
  const fps = 30;

  // 1. Short project (< 1 minute): keeps default 0.15 px/frame floor
  const shortProj = createEmptyProject('ShortProj', { fps, durationSec: 15 });
  const shortClip = TimelineEngine.createShapeLayer(shortProj, 'rectangle', 0);
  shortClip.endFrame = fps * 20;
  TimelineEngine.addLayer(shortProj, shortClip);
  const shortMinPx = computeMinPxPerFrame(shortProj, 360);
  assert.equal(shortMinPx, 0.15);

  // 2. Project with item reaching >= 1 minute (60s): unlocks zoom-out down to 1m ruler labels
  const minProj = createEmptyProject('MinProj', { fps, durationSec: 65 });
  const minClip = TimelineEngine.createShapeLayer(minProj, 'rectangle', 0);
  minClip.endFrame = fps * 60; // 1 minute = 1800 frames
  TimelineEngine.addLayer(minProj, minClip);
  const minFloorPx = computeMinPxPerFrame(minProj, 360);
  assert.ok(minFloorPx < 0.05, `Expected minute-capable floor px/frame, got ${minFloorPx}`);
  const minSpec = computeDynamicRulerTicks(minFloorPx, fps);
  assert.equal(minSpec.labelFrames, fps * 60, 'At max zoom-out for 1m item, ruler labels step at 1m (60s)');
  assert.equal(formatRulerLabel(0, fps), '0s');
  assert.equal(formatRulerLabel(minSpec.labelFrames, fps), '1m');
  assert.equal(formatRulerLabel(minSpec.labelFrames * 2, fps), '2m');

  // Longer multi-minute clip (20 minutes) fits comfortably and scales to multi-minute steps
  minClip.endFrame = fps * 1200;
  const min20FloorPx = computeMinPxPerFrame(minProj, 360);
  const min20Spec = computeDynamicRulerTicks(min20FloorPx, fps);
  assert.ok(min20Spec.labelFrames >= fps * 120 && min20Spec.labelFrames < fps * 3600);

  // 3. Project with item reaching >= 1 hour (3600s): unlocks zoom-out down to 1h ruler labels
  const hrProj = createEmptyProject('HourProj', { fps, durationSec: 3600 });
  const hrClip = TimelineEngine.createShapeLayer(hrProj, 'rectangle', 0);
  hrClip.endFrame = fps * 3600; // 1 hour = 108,000 frames
  TimelineEngine.addLayer(hrProj, hrClip);
  const hrFloorPx = computeMinPxPerFrame(hrProj, 360);
  assert.ok(hrFloorPx <= 0.0006, `Expected hour-capable floor px/frame, got ${hrFloorPx}`);
  const hrSpec = computeDynamicRulerTicks(hrFloorPx, fps);
  assert.equal(hrSpec.labelFrames, fps * 3600, 'At max zoom-out for 1h item, ruler labels step at 1h (3600s)');
  assert.equal(formatRulerLabel(fps * 3600, fps), '1h');
  assert.equal(formatRulerLabel(fps * 5400, fps), '1h30m');
  assert.equal(formatRulerLabel(fps * 7200, fps), '2h');
  assert.equal(formatRulerLabel(fps * 3665, fps), '1h01m05s');

  // 4. Coordinate conversions remain accurate at minute & hour zoom levels (no 0.15 floor distortion)
  const hrX = frameToTimelineX(fps * 3600, hrFloorPx, 12);
  assert.ok(Math.abs(timelineXToFrame(hrX, hrFloorPx, 12) - fps * 3600) < 1e-3);
  const minX = frameToTimelineX(fps * 60, minFloorPx, 12);
  assert.ok(Math.abs(timelineXToFrame(minX, minFloorPx, 12) - fps * 60) < 1e-3);
});

test('Cover thumbnail picker modal has 2 mode tabs (Adjust & Cutout .form-range scrubber + info tooltip above confirm button + Device Upload) and accurate frame scrubbing math', () => {
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const cssSrc = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');

  // 1. Verify 2 mode tabs & panel structure in #modalCoverPicker
  const modalSlice = editorHtml.slice(
    editorHtml.indexOf('id="modalCoverPicker"'),
    editorHtml.indexOf('TOAST CONTAINER')
  );
  assert.ok(modalSlice.includes('id="btnCoverTabFrame"') && modalSlice.includes('data-cover-tab="frame"'));
  assert.ok(modalSlice.includes('id="btnCoverTabUpload"') && modalSlice.includes('data-cover-tab="upload"'));
  assert.ok(modalSlice.includes('id="coverTabPaneFrame"') && modalSlice.includes('id="coverTabPaneUpload"'));

  // Preview canvas appears ABOVE the unified .form-range scrubber + info tooltip inside Tab 1
  const framePane = modalSlice.slice(modalSlice.indexOf('id="coverTabPaneFrame"'), modalSlice.indexOf('id="coverTabPaneUpload"'));
  const canvasIdx = framePane.indexOf('id="cnvCoverVideoFrame"');
  const rngIdx = framePane.indexOf('id="rngCoverVideoTime"');
  const infoIdx = framePane.indexOf('mf-slider-info-btn');
  const useFrameBtnIdx = framePane.indexOf('id="btnCoverUseVideoFrame"');
  assert.ok(canvasIdx > 0 && rngIdx > canvasIdx && infoIdx > canvasIdx && useFrameBtnIdx > rngIdx,
    'Preview canvas must sit above #rngCoverVideoTime .form-range slider and confirm button in Frame tab');
  assert.ok(framePane.includes('class="form-range"'));

  // Tab 2 keeps upload button and project preview stage
  const uploadPane = modalSlice.slice(modalSlice.indexOf('id="coverTabPaneUpload"'));
  assert.ok(uploadPane.includes('id="btnCoverUploadImage"') && uploadPane.includes('id="imgCoverModalPreview"'));

  // Styles define 2-tab layout
  assert.ok(cssSrc.includes('.mf-cover-mode-tabs') && cssSrc.includes('.mf-cover-frame-pill'));

  // 2. Verify app.js wires both tabs, rngCoverVideoTime input/change, timeline fallback, and AndroidBridge media intents
  assert.ok(appSrc.includes('setCoverModalTab(') && appSrc.includes('_syncCoverSliderUi('));
  assert.ok(appSrc.includes("url: '__timeline__'") && appSrc.includes('_loadTimelineIntoCoverScrubber'));
  assert.ok(appSrc.includes("getElementById('rngCoverVideoTime')?.addEventListener('input'") && appSrc.includes("this.importIntent = 'project_cover'"));
  assert.ok(appSrc.includes("this.importIntent = 'project_cover_video'"));

  // 3. Verify cover frame readout & thumb-drag math helpers
  const st0 = computeCoverFrameState(0, 10, 30);
  assert.equal(st0.frameIndex, 0);
  assert.equal(st0.totalFrames, 300);
  assert.equal(st0.timeLabel, 'F0 · 0.0s / 10.0s');

  const stMid = computeCoverFrameState(2.5, 10, 30);
  assert.equal(stMid.frameIndex, 75);
  assert.equal(stMid.pct, 25);
  assert.equal(stMid.badgeLabel, 'Frame 75 · 2.5s');

  const draggedRight = computeCoverSliderThumbDragValue(2.5, 60, 240, 0, 10, 1 / 30);
  assert.ok(draggedRight > 4.9 && draggedRight < 5.1, `Dragging 25% of 240px across 10s should advance ~2.5s, got ${draggedRight}`);
  assert.equal(computeCoverSliderThumbDragValue(0.2, -100, 200, 0, 10, 1 / 30), 0);
  assert.equal(computeCoverSliderThumbDragValue(9.5, 100, 200, 0, 10, 1 / 30), 10);
});

test('Media Import aligns in #mediaFilterBar above Bersihkan, Sett renamed to Edit Text, and panels include synced Undo/Redo buttons', () => {
  const html = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');

  const mediaSheetStart = html.indexOf('id="sheetMedia"');
  const mediaFilterStart = html.indexOf('id="mediaFilterBar"', mediaSheetStart);
  const mediaEmptyStart = html.indexOf('id="mediaLibraryEmpty"', mediaFilterStart);
  const mediaHeaderSlice = html.slice(mediaSheetStart, mediaFilterStart);
  const mediaFilterSlice = html.slice(mediaFilterStart, mediaEmptyStart);

  assert.ok(!mediaHeaderSlice.includes('id="btnImportMedia"'), '#btnImportMedia must be moved out of #sheetMedia header');
  assert.ok(mediaFilterSlice.includes('data-media-cat="audio"'), '#mediaFilterBar must include Audio filter tab');
  const importIdx = mediaFilterSlice.indexOf('id="btnImportMedia"');
  const cleanupIdx = mediaFilterSlice.indexOf('id="btnCleanupStorage"');
  assert.ok(importIdx > 0 && cleanupIdx > importIdx, '#btnImportMedia must be inside #mediaFilterBar directly above #btnCleanupStorage');
  assert.ok(mediaFilterSlice.includes('mf-media-actions-stack'), 'Right-aligned media action stack class must be applied');
  assert.ok(css.includes('.mf-media-actions-stack') && css.includes('.mf-media-top-btn'));

  // Edit Text label and input immediate undo tracking
  assert.ok(appSrc.includes("'Edit Text'") && !appSrc.includes("'Sett'"));
  assert.ok(panelsSrc.includes('if (!pushedUndo)') && panelsSrc.includes('this.app.pushUndo?.()'));

  // Panel Undo / Redo buttons in sheets and HistoryManager sync
  const tkfStart = html.indexOf('id="sheetTextKeyframe"');
  const tkfBody = html.indexOf('id="textKeyframeBody"', tkfStart);
  const tkfHeaderSlice = html.slice(tkfStart, tkfBody);
  assert.ok(tkfHeaderSlice.includes('data-sheet-undo') && tkfHeaderSlice.includes('data-sheet-redo'), '#sheetTextKeyframe header must include Undo and Redo buttons');
  assert.ok(css.includes('.mf-sheet-hist-btn'));
  assert.ok(appSrc.includes("querySelectorAll('[data-sheet-undo]')") && appSrc.includes("querySelectorAll('[data-sheet-redo]')"));
});

test('Restored hero gradient, borderless Edit Text panel with Animation Text shortcut, renamed Animation Text sheet, and hidden text animation keyframes on timeline', () => {
  const html = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const homeCss = fs.readFileSync('app/src/main/assets/www/css/lukris-home.css', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');

  // 1. Hero card gradient restored
  const heroBlock = homeCss.match(/\.lk-hero-card\s*\{[\s\S]*?\}/)?.[0] || '';
  assert.ok(heroBlock.includes('radial-gradient') && heroBlock.includes('linear-gradient'), '.lk-hero-card must restore gradient background');
  const heroLightBlock = homeCss.match(/html\.lk-theme-light\s+\.lk-hero-card\s*\{[\s\S]*?\}/)?.[0] || '';
  assert.ok(heroLightBlock.includes('linear-gradient'), 'Light theme .lk-hero-card must also have clean gradient');

  // 2. Edit Text panel title, borderless cards, Animation Text shortcut + right arrow
  const tkfStart = html.indexOf('id="sheetTextKeyframe"');
  const tkfBody = html.indexOf('id="textKeyframeBody"', tkfStart);
  const tkfHeader = html.slice(tkfStart, tkfBody);
  assert.ok(tkfHeader.includes('>Edit Text</h6>') && !tkfHeader.includes('Text Keyframe Inspector'));
  assert.ok(panelsSrc.includes('id="btnTextAnimShortcut"') && panelsSrc.includes('Animation Text') && panelsSrc.includes('bi-chevron-right'));
  assert.ok(!panelsSrc.includes('id="btnTextKfCurves"'));
  assert.ok(css.includes('.mf-text-anim-shortcut'));

  // 3. Animation Text sheet title
  const kfStart = html.indexOf('id="sheetKeyframes"');
  const kfBody = html.indexOf('id="keyframesBody"', kfStart);
  const kfHeader = html.slice(kfStart, kfBody);
  assert.ok(kfHeader.includes('>Animation</h6>') && !kfHeader.includes('Animation &amp; Keyframes'));
  assert.ok(!panelsSrc.includes('Animation &amp; Keyframes'));

  // 4. Text animation preset keyframes are hidden on timeline & badge queries, while manual keyframes stay visible
  const proj = createEmptyProject('HideTextAnimKf', { width: 1080, height: 1920, fps: 30, durationSec: 4 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  textLayer.endFrame = 120;
  TimelineEngine.addLayer(proj, textLayer);

  KeyframeEngine.applyPreset(textLayer, 'fadeIn', proj.width, proj.height, 24);
  const timelineOpts = KeyframeEngine.getTimelineKeyframeFilterOpts(textLayer);
  assert.deepEqual(timelineOpts, { excludePresetTags: ['in', 'out', 'combo'] });
  assert.equal(KeyframeEngine.getAllKeyframeFrames(textLayer, timelineOpts).length, 0, 'Text animation preset keyframes must be hidden from timeline');
  assert.ok(KeyframeEngine.getAllKeyframeFrames(textLayer).length >= 2, 'Engine still preserves preset keyframes for rendering');

  const badgesAfterPreset = getClipStatusBadges(textLayer);
  assert.ok(badgesAfterPreset.some((b) => b.kind === 'anim'), 'Text clip should show anim badge');
  assert.ok(!badgesAfterPreset.some((b) => b.kind === 'keyframe'), 'Text clip must not show keyframe diamond badge for animation presets');

  // Adding a manual keyframe (no presetTag) DOES appear on timeline
  KeyframeEngine.setKeyframe(textLayer, 'scaleX', 45, 1.4, 'easeOut');
  assert.deepEqual(KeyframeEngine.getAllKeyframeFrames(textLayer, timelineOpts), [45]);
  assert.ok(getClipStatusBadges(textLayer).some((b) => b.kind === 'keyframe'));
});

test('UI refinements: Templates removed from bottom toolbar, Transition gated on >=2 visual items, unit-free precision steppers, white/silver/blue export sliders, and Motion Blur setting', () => {
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');

  // 1. Templates removed from root bottom toolbar
  const rootToolbarMatch = appSrc.match(/const rootItems = \[[\s\S]*?\];/);
  assert.ok(rootToolbarMatch, 'renderBottomToolbar rootItems section should exist');
  assert.equal(rootToolbarMatch[0].includes("'Templates'"), false);
  assert.equal(rootToolbarMatch[0].includes("'sheetTemplates'"), false);

  // 2. Transitions gated on >= 2 visual media layers (video/image)
  assert.ok(appSrc.includes('canUseTransitions()'));
  assert.ok(appSrc.includes("l.type === 'video' || l.type === 'image'"));
  assert.ok(appSrc.includes('if (!this.canUseTransitions())'));
  assert.ok(panelsSrc.includes('this.app?.canUseTransitions?.()'));

  // 3. Precision slider steppers omit unit suffixes (e.g. px, x), while regular #lblEnvSizeMax stays untouched
  const stepperSlice = panelsSrc.match(/renderSliderCardsHtml[\s\S]*?data-tkf-step="1"/)?.[0] || '';
  assert.ok(stepperSlice.length > 0);
  assert.equal(stepperSlice.includes('${spec.unit}'), false);

  // 4. Export setup sliders use unified lightweight Adjust & Cutout .form-range style + info tooltip
  for (const id of ['rngExportRes', 'rngExportFps', 'rngExportQuality']) {
    const tag = editorHtml.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0] || '';
    assert.ok(tag.includes('form-range') && tag.includes('mf-export-range'), `${id} should use unified .form-range`);
  }
  assert.ok(css.includes('.mf-capcut-slider::-webkit-slider-thumb') && css.includes('.mf-capcut-slider,'));
  assert.ok(!appSrc.includes('paintSlider('), 'Legacy paintSlider removed in favor of lightweight Adjust & Cutout .form-range');

  // 5. Default FPS is 60 & Motion blur ON by default in Project Settings + projectStorage + rendererEngine
  assert.ok(editorHtml.includes('id="chkSettingMotionBlur"'));
  const defaultProj = createEmptyProject('MBTest', { width: 1080, height: 1920 });
  assert.equal(defaultProj.fps, 60);
  assert.equal(defaultProj.settings.motionBlur, true);
  assert.equal(defaultProj.camera.motionBlur, true);
  assert.ok(appSrc.includes("getElementById('chkSettingMotionBlur')"));
  assert.ok(rendererSrc.includes('project.settings?.motionBlur'));
});

test('Export timing & premium UI, high-RAM hardware pools, and resilient video tracking recovery', () => {
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const manifestXml = fs.readFileSync('app/src/main/AndroidManifest.xml', 'utf8');
  const exporterKt = fs.readFileSync('app/src/main/java/com/example/NativeMp4Exporter.kt', 'utf8');
  const previewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const analyzerKt = fs.readFileSync('app/src/main/java/com/example/NativeVideoAnalyzer.kt', 'utf8');
  const trackerSrc = fs.readFileSync('app/src/main/assets/www/js/engine/trackerEngine.js', 'utf8');

  // 1. ExportEngine ignores camera/hidden layers when trimming trailing empty frames (prevents 4s -> 12s+ bloat)
  const proj = createEmptyProject('TrimCamTest', { width: 1080, height: 1920, fps: 30, durationSec: 13 });
  const vid = TimelineEngine.createMediaLayer(proj, { id: 'v1', name: 'Clip', type: 'video', width: 1080, height: 1920, durationMs: 4000 }, 0);
  vid.startFrame = 0;
  vid.endFrame = 120; // 4s clip
  const cam = TimelineEngine.createCameraLayer(proj, 0);
  cam.endFrame = 390; // 13s default camera track
  const hiddenClip = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  hiddenClip.visible = false;
  hiddenClip.endFrame = 390;
  TimelineEngine.addLayer(proj, vid);
  TimelineEngine.addLayer(proj, cam);
  TimelineEngine.addLayer(proj, hiddenClip);

  const exporter = new ExportEngine(null, null);
  assert.equal(exporter.getEffectiveDurationFrames(proj, true), 120, 'Export duration must match 4s clip, not 13s camera/hidden track');

  // 2. NativeMp4Exporter normalizes PTS monotonically via expectedPtsUsQueue and prefers HW encoder
  assert.ok(exporterKt.includes('expectedPtsUsQueue'));
  assert.ok(exporterKt.includes('lastMuxedVideoPtsUs'));
  assert.ok(exporterKt.includes('VideoProxyWorker.findBestCodecName(MediaFormat.MIMETYPE_VIDEO_AVC, isEncoder = true, wantHardware = true)'));

  // 3. Premium export progress card in editor.html + CSS + app.js live ETA
  assert.ok(editorHtml.includes('mf-export-prog-card'));
  assert.ok(editorHtml.includes('id="lblExportSpecPill"') && editorHtml.includes('id="lblExportEta"'));
  assert.ok(css.includes('.mf-export-prog-card') && css.includes('.mf-export-progress-bar-sleek'));
  assert.ok(appSrc.includes('lblExportSpecPill') && appSrc.includes('lblExportEta'));

  // 4. High-performance memory/GPU/decoder headroom & resilient video tracking recovery
  assert.ok(manifestXml.includes('android:largeHeap="true"'));
  assert.ok(previewKt.includes('deviceRamMbAndLowMem'));
  assert.ok(previewKt.includes('fun isAlive(): Boolean'));
  assert.ok(previewKt.includes('videoSlots.remove(slotKey, this)'));
  assert.ok(analyzerKt.includes('buildOffsetLut'));
  assert.ok(analyzerKt.includes('wantHardware = false'));
  assert.ok(analyzerKt.includes('emptyPolls > 400'));
  assert.ok(trackerSrc.includes('span <= 450 ? 1 : span <= 900 ? 2 : 3'));
  assert.ok(appSrc.includes('restoreVideoAfterTrack'));
});

test('Default 60 FPS, Motion Blur ON, Duration input removed, and Empty Timeline Export reports 0.0s / ~0 KB', () => {
  const indexHtml = fs.readFileSync('app/src/main/assets/www/index.html', 'utf8');
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const dialogsJs = fs.readFileSync('app/src/main/assets/www/js/home/components/dialogs/Dialogs.js', 'utf8');
  const homeCoreJs = fs.readFileSync('app/src/main/assets/www/js/home/coreEngine.js', 'utf8');
  const homeModJs = fs.readFileSync('app/src/main/assets/www/js/home/homeModule.js', 'utf8');
  const projMgrJs = fs.readFileSync('app/src/main/assets/www/js/home/projectManager.js', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  // 1. Default FPS = 60, Motion Blur = ON, Duration inputs removed
  const emptyProj = createEmptyProject('Default60MbTest');
  assert.equal(emptyProj.fps, 60);
  assert.equal(emptyProj.camera.motionBlur, true);
  assert.equal(emptyProj.settings.motionBlur, true);

  assert.ok(indexHtml.includes('<option value="60" selected>60 FPS</option>'));
  assert.ok(!indexHtml.includes('id="inpLkNewDur"'), '#inpLkNewDur removed from Home New Project modal');
  assert.ok(!dialogsJs.includes('id="inpLkNewDur"'), '#inpLkNewDur removed from Dialogs.js');
  assert.ok(homeCoreJs.includes('defaultFps: 60'));
  assert.ok(projMgrJs.includes('Number(proj.fps) || 60'));

  assert.ok(editorHtml.includes('<option value="60" selected>60 FPS (Default)</option>'));
  assert.ok(!editorHtml.includes('id="inpProjectDuration"'), '#inpProjectDuration removed from editor Settings modal');
  assert.ok(!appJs.includes('inpProjectDuration'), 'app.js no longer binds removed #inpProjectDuration');
  assert.ok(editorHtml.includes('id="chkSettingMotionBlur" checked'), 'Motion blur checkbox enabled by default');
  assert.ok(homeModJs.includes('fps || 60') || projMgrJs.includes('Number(proj.fps) || 60'));

  // 2. Empty timeline (including default Camera track) exports 0 frames and ~0 KB estimate
  const camOnlyProj = createEmptyProject('EmptyCamOnly');
  const camLayer = TimelineEngine.createCameraLayer(camOnlyProj, 0);
  camLayer.endFrame = 600;
  TimelineEngine.addLayer(camOnlyProj, camLayer);

  const exporter = new ExportEngine(null, null);
  assert.equal(exporter.getEffectiveDurationFrames(camOnlyProj, true), 0);
  assert.equal(exporter.getEffectiveDurationFrames(camOnlyProj, false), 0);
  assert.equal(exporter.estimateFileSizeMb(camOnlyProj, '1080p', 'medium', true, true, 60), 0);

  assert.ok(appJs.includes("? '~0 KB'"), 'Empty timeline export preview reports ~0 KB');
  assert.ok(appJs.includes('Timeline masih kosong'), 'Starting export on empty timeline is guarded cleanly');
});

test('Chunked incremental file reader processes media & text blocks with live progress callbacks', async () => {
  assert.equal(DEFAULT_CHUNK_BYTES, 256 * 1024);

  // Build synthetic UTF-8 text Blob to force >= 3 incremental chunks
  const payloadText = 'LUKRIS_CHUNK_ROW_0123456789ABCDEF\n'.repeat(21000);
  const blob = new Blob([payloadText], { type: 'text/plain' });

  const progressEvents = [];
  let yieldedTicks = 0;
  const resultText = await readFileAsTextChunked(blob, {
    chunkBytes: 128 * 1024,
    yieldFn: async () => { yieldedTicks += 1; },
    onProgress: (frac, loaded, total) => progressEvents.push({ frac, loaded, total })
  });

  assert.equal(resultText, payloadText);
  assert.ok(progressEvents.length >= 4, `Expected multiple incremental chunk callbacks, got ${progressEvents.length}`);
  assert.ok(yieldedTicks >= 3, `Expected cooperative main-thread yields, got ${yieldedTicks}`);
  assert.equal(progressEvents[progressEvents.length - 1].loaded, blob.size);

  // Also verify readBlobInChunks / readFileAsArrayBufferChunked preserves binary bytes across odd chunk boundaries
  const bytes = new Uint8Array(100_003);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 73) & 0xff;
  const binBlob = new Blob([bytes]);
  const readBack = new Uint8Array(await readFileAsArrayBufferChunked(binBlob, {
    chunkBytes: 16384,
    yieldFn: async () => {}
  }));
  assert.equal(readBack.length, bytes.length);
  for (let i = 0; i < bytes.length; i += 97) {
    assert.equal(readBack[i], bytes[i]);
  }
});

test('Async Native MP4 Export finalization emits 91..99% & waits for completion before hitting 100%', () => {
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const directGlKt = fs.readFileSync('app/src/main/java/com/example/DirectGlExportEngine.kt', 'utf8');
  const mp4ExporterKt = fs.readFileSync('app/src/main/java/com/example/NativeMp4Exporter.kt', 'utf8');
  const exportJs = fs.readFileSync('app/src/main/assets/www/js/export/exportEngine.js', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  // 1. Kotlin MainActivity exposes non-blocking finishVideoExportAsync(jobId)
  assert.ok(mainKt.includes('fun finishVideoExportAsync(jobId: String)'));
  assert.ok(mainKt.includes('onExportComplete') && mainKt.includes('onExportError'));

  // 2. NativeMp4Exporter emits smooth finalization progress 91 -> 99% & yields during chunk copy
  assert.ok(mp4ExporterKt.includes('onProgress?.invoke(91,'));
  assert.ok(mp4ExporterKt.includes('onProgress?.invoke(93,'));
  assert.ok(mp4ExporterKt.includes('onProgress?.invoke(95,'));
  assert.ok(mp4ExporterKt.includes('onProgress?.invoke(99,'));
  assert.ok(mp4ExporterKt.includes('Thread.yield()'));

  // 3. DirectGlExportEngine batches multiple MediaCodec input buffers per step
  assert.ok(directGlKt.includes('while (!inputEos && queued < 4)'));

  // 4. exportEngine.js awaits _finishNativeExport() before emitting 100%, with real animation-frame yields
  assert.ok(exportJs.includes('async _finishNativeExport(onProgress)'));
  assert.ok(exportJs.includes('finishVideoExportAsync'));
  assert.ok(appJs.includes('_exportJobs') && appJs.includes('onExportComplete'));
  assert.ok(exportJs.includes('requestAnimationFrame'));
});

test('Tracker Mode 1 (scene) & Mode 2 (manual): forward-backward & anchor drift guard lock onto moving object and ignore distractions', async () => {
  const w = 80;
  const h = 80;
  const projW = 800;
  const projH = 800;
  const analysisScale = w / projW;

  const makeFrame = (tx, ty, { distractor = null, occludeTarget = false } = {}) => {
    const gray = new Float32Array(w * h);
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let v = 30 + Math.sin(x * 0.08) * 6 + Math.cos(y * 0.08) * 6;
        let r = v;
        let g = v;
        let b = v;

        const drawMarker = (mx, my, isDistractor = false) => {
          const dx = x - mx;
          const dy = y - my;
          if (Math.abs(dx) <= 6 && Math.abs(dy) <= 6) {
            if (isDistractor) {
              // Distinct high-contrast cool blue horizontal stripe landmark (different structure & chroma from warm checkerboard target)
              const stripe = ((Math.floor(dy + 6) >> 1) & 1) === 0;
              v = stripe ? 200 : 50;
              r = 40;
              g = 110;
              b = v;
            } else {
              const checker = (((Math.floor(dx + 6) >> 1) + (Math.floor(dy + 6) >> 1)) & 1) === 0;
              v = checker ? 225 : 45;
              if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2) v = 250;
              r = Math.min(255, v + 25);
              g = Math.max(0, v - 15);
              b = Math.max(0, v - 25);
            }
          }
        };

        if (!occludeTarget) drawMarker(tx, ty, false);
        if (distractor) drawMarker(distractor.x, distractor.y, true);

        const idx = y * w + x;
        gray[idx] = v;
        const p4 = idx * 4;
        rgba[p4] = r;
        rgba[p4 + 1] = g;
        rgba[p4 + 2] = b;
        rgba[p4 + 3] = 255;
      }
    }
    return { gray, rgba };
  };

  // Mode 2 (Manual point tracking): target moves linearly (30, 30) -> (42, 36); frame 3 occludes target with a distant false distractor
  const manualFrames = new Map([
    [0, makeFrame(30, 30)],
    [1, makeFrame(33, 31)],
    [2, makeFrame(36, 33)],
    [3, makeFrame(39, 34, { occludeTarget: true, distractor: { x: 54, y: 46 } })],
    [4, makeFrame(42, 36)]
  ]);

  const tracker = new TrackerEngine();
  const manualRes = await tracker.trackFrameSequence({
    startFrame: 0,
    minFrame: 0,
    maxFrame: 4,
    direction: 'forward',
    width: w,
    height: h,
    projWidth: projW,
    projHeight: projH,
    analysisScale,
    targetX: 30 / analysisScale - projW / 2,
    targetY: 30 / analysisScale - projH / 2,
    patchRadius: 6,
    searchRadius: 24,
    minConfidence: 0.45,
    maxCoastFrames: 2,
    trackScale: false,
    trackTilt3D: false,
    yieldEvery: 0,
    captureFrame: async (f) => manualFrames.get(f)
  });

  assert.equal(manualRes.points.length, 5, 'Manual tracker completes all 5 frames including coast recovery');
  const f3Pt = manualRes.points.find((p) => p.frame === 3);
  const f4Pt = manualRes.points.find((p) => p.frame === 4);
  assert.ok(f3Pt.coasting === true, 'Occluded frame 3 coasts cleanly without snapping onto false distractor');
  assert.ok(Math.abs(f3Pt.x - (-10)) < 40, `Coasted frame 3 stays near centered trajectory (-10), got ${f3Pt.x}`);
  assert.ok(f4Pt.coasting === false && Math.abs(f4Pt.x - 20) < 25 && Math.abs(f4Pt.y - (-40)) < 25,
    `Frame 4 re-acquires moving target near (20, -40), got (${f4Pt.x}, ${f4Pt.y})`);

  // Mode 1 (Scene multi-point X tracking): 2 distinct textured scene markers drift smoothly across 5 frames
  const sceneFrames = new Map();
  for (let f = 0; f <= 4; f++) {
    sceneFrames.set(f, makeFrame(24 + f * 3, 26 + f * 2, { distractor: { x: 56 + f * 2, y: 54 - f * 2 } }));
  }
  const sceneRes = await tracker.trackSceneSequence({
    startFrame: 0,
    endFrame: 4,
    sampleStep: 1,
    width: w,
    height: h,
    projWidth: projW,
    projHeight: projH,
    analysisScale,
    targetPointsPerFrame: 6,
    maxTotalTracks: 12,
    minTrackFrames: 3,
    captureFrame: async (f) => sceneFrames.get(f)
  });

  assert.ok(Array.isArray(sceneRes.tracks) && sceneRes.tracks.length >= 2, `Expected >=2 tracked X markers, got ${sceneRes.tracks?.length}`);
  const trackedLengthy = sceneRes.tracks.filter((t) => t.points.length >= 4);
  assert.ok(trackedLengthy.length >= 2, 'Both textured landmarks stay locked across >=4 frames without template drift');

  // Verify Kotlin NativeVisionAlgorithms SceneTrackRunner also includes anchorTpl + backward KLT check
  const visionKt = fs.readFileSync('app/src/main/java/com/example/NativeVisionAlgorithms.kt', 'utf8');
  assert.ok(visionKt.includes('val anchorTpl: TemplatePatch'));
  assert.ok(visionKt.includes('val backGuess = trackKltPyramidPoint('));
});

test('3D Viewport toolbox (#hud3DViewport) appears above video player canvas (#previewStage) in a single non-wrapping row', () => {
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  const secStart = editorHtml.indexOf('<section class="mf-preview-section');
  const secEnd = editorHtml.indexOf('</section>', secStart);
  assert.ok(secStart !== -1 && secEnd > secStart);
  const previewSec = editorHtml.slice(secStart, secEnd);

  assert.ok(previewSec.includes('flex-column'), '.mf-preview-section stacks toolbox above #previewStage');
  const hudIdx = previewSec.indexOf('id="hud3DViewport"');
  const stageIdx = previewSec.indexOf('id="previewStage"');
  assert.ok(hudIdx > -1 && stageIdx > hudIdx, '#hud3DViewport must appear above #previewStage in DOM');

  const hudTag = previewSec.slice(hudIdx - 10, previewSec.indexOf('>', hudIdx) + 1);
  assert.ok(hudTag.includes('flex-nowrap') && !hudTag.includes('bottom-0') && !hudTag.includes('position-absolute'),
    '#hud3DViewport uses a single non-wrapping row above canvas rather than overlaying bottom-0');

  assert.ok(css.includes('flex-wrap: nowrap;') && css.includes('overflow-x: auto;') && css.includes('white-space: nowrap;'));
  assert.ok(appJs.includes('if (wasVisible !== on)'), 'syncViewport3DUI resizes preview canvas when 3D toolbox toggles');
});

test('Unbounded 3D zoom, worldSx/worldSy layer drag scaling, spherical XYZ gimbal rings & SO(3) camera rotation, and Neon Lime palette', () => {
  const mk2dCtx = () => ({
    clearRect() {}, save() {}, restore() {}, setTransform() {},
    beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, closePath() {},
    stroke() {}, fill() {}, fillRect() {}, strokeRect() {},
    fillText() {}, strokeText() {}, setLineDash() {},
    translate() {}, rotate() {}, scale() {},
    measureText: () => ({ width: 32 }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} })
  });
  const mkCanvas = (w = 720, h = 1280) => ({
    width: w,
    height: h,
    style: {},
    getContext: () => mk2dCtx(),
    toDataURL: () => 'data:image/png;base64,AA=='
  });

  const renderer = new RendererEngine(mkCanvas(), mkCanvas());
  const proj = createEmptyProject('Unbounded3DTest', { width: 1080, height: 1920, fps: 30, durationSec: 4 });
  proj.camera.enabled = true;
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  TimelineEngine.addLayer(proj, textLayer);

  // 1. Unbounded zoom extremes (0.00001x to 250x) produce finite projection matrices and proportional worldSx/worldSy
  renderer.setViewport3DState({ enabled: true, viewMode: 'camera', tool: 'move', axisLock: 'free' });

  proj.camera.zoom = 1e-5;
  const farMats = renderer.computeCameraMatrices(proj, 0, false, true);
  assert.ok(farMats.cam.zoom === 1e-5, 'Ultra-far zoom (1e-5) must not clamp up to 0.002 or 0.01');
  const farPt = renderer.projectMatPoint(farMats.pvMat, 0, 0, 0, 720, 1280);
  assert.ok(farPt && Number.isFinite(farPt.x) && Number.isFinite(farPt.y), 'Origin remains projectable at 1e-5x zoom');

  proj.camera.zoom = 250;
  const closeMats = renderer.computeCameraMatrices(proj, 0, false, true);
  assert.equal(closeMats.cam.zoom, 250, 'Ultra-close zoom (250x) must not clamp down to 50 or 64');
  renderer.drawOverlay(proj, 0, textLayer.id);
  const closeBox = renderer.lastOverlayBox;
  assert.ok(closeBox && closeBox.worldSx > closeBox.sx * 100, `worldSx (${closeBox?.worldSx}) scales proportionally with 250x camera zoom`);

  proj.camera.zoom = 0.05;
  renderer.drawOverlay(proj, 0, textLayer.id);
  const outBox = renderer.lastOverlayBox;
  assert.ok(outBox && outBox.worldSx < outBox.sx * 0.1, `worldSx (${outBox?.worldSx}) scales proportionally when zoomed out to 0.05x`);

  // 2. Bottom-left 3D Spherical XYZ Gimbal draws 3 colored rings (X=#FF5252, Y=#69F0AE, Z=#4F8BFF) and hit-tests rings vs axis badges
  proj.camera.zoom = 1;
  proj.camera.rotX = 0;
  proj.camera.rotY = 0;
  proj.camera.rotZ = 0;
  renderer.drawOverlay(proj, 0, textLayer.id);
  const th = renderer.lastTriadHandles;
  assert.ok(th && Array.isArray(th.rings) && th.rings.length === 3, 'Spherical gimbal exposes X, Y, Z rings');
  assert.deepEqual(th.rings.map((r) => [r.axis, r.color]), [
    ['x', '#FF5252'],
    ['y', '#69F0AE'],
    ['z', '#4F8BFF']
  ]);
  // Z ring sample point at 45 deg hits triad_ring_z cleanly
  const zRing = th.rings.find((r) => r.axis === 'z');
  const zDiagPt = zRing.points[Math.floor(zRing.points.length / 8)];
  assert.equal(renderer.hitTestOverlay(zDiagPt.x, zDiagPt.y), 'triad_ring_z', 'Spherical Z ring point hit-tests as triad_ring_z');
  const zBadge = th.axes.find((a) => a.label === 'Z');
  assert.equal(renderer.hitTestOverlay(zBadge.x, zBadge.y), 'triad_axis_z', 'Inner Z badge prioritizes axis snap/orbit');
  assert.equal(renderer.hitTestOverlay(th.cx - 14, th.cy + 14), 'triad_orbit', 'Sphere interior hits triad_orbit');

  // 3. Verify app.js & rendererEngine.js remove old caps, fix py - bcy, use SO(3) gimbal math, and have zero cyan palette
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const tokensCss = fs.readFileSync('app/src/main/assets/www/css/lukris-tokens.css', 'utf8');
  const keyframeSrc = fs.readFileSync('app/src/main/assets/www/js/engine/keyframeEngine.js', 'utf8');
  const timelineSrc = fs.readFileSync('app/src/main/assets/www/js/engine/timelineEngine.js', 'utf8');
  const trackerSrc = fs.readFileSync('app/src/main/assets/www/js/engine/trackerEngine.js', 'utf8');
  const colorMatchSrc = fs.readFileSync('app/src/main/assets/www/js/engine/colorMatchEngine.js', 'utf8');
  const catalogSrc = fs.readFileSync('app/src/main/assets/www/js/engine/capcutCatalog.js', 'utf8');

  assert.ok(!appSrc.includes('Math.hypot(px - bcx, py - bcx)'), 'Scale pointerdown bug py - bcx must stay fixed to py - bcy');
  assert.ok(appSrc.includes('startDist: Math.max(10, Math.hypot(px - bcx, py - bcy))'));
  assert.ok(!appSrc.includes('Math.max(0.02, Math.min(50, curGoal.zoom))'));
  assert.ok(!appSrc.includes('Math.max(0.01, Math.min(64, origCam.zoom'));
  assert.ok(appSrc.includes('_decomposeCamRotMat(') && appSrc.includes('setCameraProps(') && appSrc.includes('setLayerTransformProps('));
  assert.ok(appSrc.includes('box?.worldSx ?? box?.sx'));
  assert.ok(!rendererSrc.includes('Math.max(0.002, cam.zoom'));

  // Default Saat Ini (Neon Lime) + 9-palette CSS tokens enforcement across UI/engine files (Z-axis stays royal blue #4F8BFF)
  assert.ok(tokensCss.includes('--lk-accent: #a3ff12;') && tokensCss.includes('--bs-info: var(--lk-accent);'));
  assert.ok(tokensCss.includes('html[data-lk-accent="cyan_classic"]') && tokensCss.includes('--lk-accent: #00e5ff;'));
  assert.ok(studioCss.includes('var(--mf-accent') && studioCss.includes('var(--mf-accent-rgb'));
  assert.ok(studioCss.includes('#btn3DAxisLock[data-axis-lock="z"]') && studioCss.includes('#4F8BFF'));
  // User-selectable paint and particle colors belong to the artwork, not editor chrome.
  const panelChrome = panelsSrc.replace(/const TEXT_COLOR_PALETTE_50 = \[[\s\S]*?\];/, '');
  const keyframeChrome = keyframeSrc.replace(/palette: \[[^\]]*\]/g, '');
  for (const [name, src] of [
    ['studio.css', studioCss],
    ['app.js', appSrc],
    ['panels.js', panelChrome],
    ['rendererEngine.js', rendererSrc],
    ['keyframeEngine.js', keyframeChrome],
    ['timelineEngine.js', timelineSrc],
    ['trackerEngine.js', trackerSrc],
    ['colorMatchEngine.js', colorMatchSrc],
    ['capcutCatalog.js', catalogSrc.replace(/(?:color|accent|bg|fg): '[^']*'/gi, '')]
  ]) {
    assert.ok(
      !/(#00e5ff|#00f0ff|#00d4ff|#22d3ee|#06b6d4|#38bdf8|#67e8f9|#0891b2|#5eead4|#14b8a6|#2dd4bf|#64d2ff)/i.test(src),
      `Zero hardcoded cyan/teal hex strings allowed in ${name}`
    );
  }
});

test('Toolbar hamburger menu uses deterministic non-Bootstrap toggle and places Motion Blur toggle beside Settings', () => {
  const htmlSrc = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');

  // 1. Hamburger button must NOT use Bootstrap data-bs-toggle="dropdown" (prevents 2nd-click open-and-close race)
  const hamburgerBtnMatch = htmlSrc.match(/<button[^>]*id="btnToolbarHamburger"[^>]*>/);
  assert.ok(hamburgerBtnMatch, 'btnToolbarHamburger markup must exist');
  assert.ok(!hamburgerBtnMatch[0].includes('data-bs-toggle="dropdown"'), 'btnToolbarHamburger must not use Bootstrap dropdown data-api');
  assert.ok(hamburgerBtnMatch[0].includes('aria-controls="menuToolbarHamburger"'));
  assert.ok(htmlSrc.includes('id="menuToolbarHamburger"'));
  assert.ok(!appSrc.includes("bootstrap.Dropdown.getInstance(ddBtn)"));
  assert.ok(appSrc.includes('setToolbarHamburgerOpen'));

  // 2. Motion Blur toggle sits beside Settings in the hamburger dropdown actions row
  const rowIdx = htmlSrc.indexOf('mf-hamburger-actions-row');
  const exportBtnIdx = htmlSrc.indexOf('id="btnOpenExport"');
  assert.ok(rowIdx > 0 && exportBtnIdx > rowIdx, 'Actions row appears right above Export');
  const rowSnippet = htmlSrc.slice(rowIdx, exportBtnIdx);
  assert.ok(rowSnippet.includes('id="btnProjectSettings"'), 'Settings button inside actions row');
  assert.ok(rowSnippet.includes('id="btnToggleMotionBlur"'), 'Motion Blur toggle inside actions row');
  assert.ok(rowSnippet.includes('id="badgeMotionBlurState"'), 'Motion Blur ON/OFF badge inside toggle');

  // 3. Motion Blur CSS uses unified theme accent CSS variables without cyan
  assert.ok(studioCss.includes('.mf-hamburger-actions-row') && studioCss.includes('.mf-hamburger-mb-btn.is-active'));
  assert.ok(studioCss.includes('rgba(var(--mf-accent-rgb), 0.12)'));
  assert.ok(!/(#00e5ff|#00f0ff|#00d4ff|#22d3ee|#06b6d4|#38bdf8)/i.test(studioCss));

  // 4. app.js and panels.js keep Motion Blur state synced across hamburger toggle, Settings modal, and 3D camera panel
  assert.ok(appSrc.includes('isProjectMotionBlurEnabled()'));
  assert.ok(appSrc.includes('syncMotionBlurUI()'));
  assert.ok(appSrc.includes('setProjectMotionBlur('));
  assert.ok(panelsSrc.includes('this.app.setProjectMotionBlur'));
});

test('Play-right dropdown supports Pilih Beberapa + Selesai, Copy Style (Text/Gambar/Video/Shape), Duplikat, and Hapus', () => {
  const htmlSrc = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const tvSrc = fs.readFileSync('app/src/main/assets/www/js/ui/timelineView.js', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');

  // 1. Markup verification: Clip actions dropdown sits to the left of btnSelectAllLeft + btnSelectAllRight (which precede magnet btnToggleSnap)
  const rightStart = htmlSrc.indexOf('mf-transport-right');
  const rightEnd = htmlSrc.indexOf('<!-- MULTI-LAYER TIMELINE -->');
  const rightHtml = htmlSrc.slice(rightStart, rightEnd);
  const moreIdx = rightHtml.indexOf('id="btnPlayMoreDropdown"');
  const menuIdx = rightHtml.indexOf('id="menuPlayActions"');
  const selLeftIdx = rightHtml.indexOf('id="btnSelectAllLeft"');
  const selRightIdx = rightHtml.indexOf('id="btnSelectAllRight"');
  const magnetIdx = rightHtml.indexOf('id="btnToggleSnap"');
  assert.ok(
    moreIdx > 0 && menuIdx > moreIdx && selLeftIdx > menuIdx && selRightIdx > selLeftIdx && magnetIdx > selRightIdx,
    'btnPlayMoreDropdown & menuPlayActions must sit to the left of btnSelectAllLeft/btnSelectAllRight before magnet btnToggleSnap'
  );
  const moreBtnTag = rightHtml.slice(moreIdx - 20, rightHtml.indexOf('>', moreIdx) + 1);
  assert.ok(!moreBtnTag.includes('data-bs-toggle="dropdown"'), 'Play dropdown must use deterministic toggle');

  const menuSnippet = rightHtml.slice(menuIdx, selLeftIdx);
  assert.ok(menuSnippet.includes('id="btnPlayMultiSelect"') && menuSnippet.includes('Pilih Beberapa'));
  assert.ok(menuSnippet.includes('id="btnPlayMultiDone"') && menuSnippet.includes('Selesai'));
  assert.ok(menuSnippet.includes('id="btnPlayCopyStyle"'));
  assert.ok(appSrc.includes('startCopyStylePickMode()') && appSrc.includes('handlePickCopyStyleTarget(targetLayerId)'));
  assert.ok(appSrc.includes('copyStyleGroupsList'));
  assert.ok(appSrc.includes('this.pasteStyleToSelected()'));
  assert.ok(menuSnippet.includes('id="btnPlayDuplicateClip"') && menuSnippet.includes('Duplikat'));
  assert.ok(menuSnippet.includes('id="btnPlayDeleteClip"') && menuSnippet.includes('Hapus'));
  assert.ok(htmlSrc.includes('id="multiSelectFloatingBar"') && htmlSrc.includes('id="btnMultiSelectBarDone"'));

  // 2. JS state wiring: multiSelectMode tap-toggle in TimelineView & app.js + multi-delete
  assert.ok(tvSrc.includes('this.multiSelectMode = false;') && tvSrc.includes('this.multiSelectMode'));
  assert.ok(appSrc.includes('setMultiSelectMode(') && appSrc.includes('copyStyleByType(') && appSrc.includes('syncPlayMoreActionsUI()'));
  assert.ok(appSrc.includes('const multiIds = this.getValidSelectedLayerIds();'));

  // 3. CSS Neon Lime check (no cyan)
  assert.ok(studioCss.includes('.mf-play-more-btn') && studioCss.includes('.mf-multi-select-bar'));
  assert.ok(!/(#00e5ff|#00f0ff|#00d4ff|#22d3ee|#06b6d4|#38bdf8)/i.test(studioCss));

  // 4. Functional Copy Style for Text and Shape preserves text content and shapeType
  const proj = createEmptyProject('CopyStyleTest', { width: 1280, height: 720, fps: 30, durationSec: 5 });
  const t1 = TimelineEngine.createTextLayer(proj, 0);
  t1.textProps.text = 'Judul Sumber';
  t1.textProps.fontSize = 96;
  t1.textProps.color = '#A3FF12';
  t1.textProps.strokeWidth = 6;
  t1.filterId = 'cinema';
  t1.transform.opacity = 0.85;

  const t2 = TimelineEngine.createTextLayer(proj, 15);
  t2.textProps.text = 'Teks Target';
  t2.textProps.fontSize = 48;
  t2.textProps.color = '#FFFFFF';

  const copiedText = TimelineEngine.copyAttributesFromLayer(t1);
  assert.equal(copiedText.sourceType, 'text');
  assert.equal(TimelineEngine.pasteAttributesToLayer(t2, copiedText), true);
  assert.equal(t2.textProps.text, 'Teks Target', 'Pasting text style preserves target text words');
  assert.equal(t2.textProps.fontSize, 96);
  assert.equal(t2.textProps.color, '#A3FF12');
  assert.equal(t2.textProps.strokeWidth, 6);
  assert.equal(t2.filterId, 'cinema');
  assert.equal(t2.transform.opacity, 0.85);

  const s1 = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  s1.shapeProps.fillColor = '#FF5E7E';
  s1.shapeProps.strokeColor = '#A3FF12';
  s1.shapeProps.strokeWidth = 9;
  const s2 = TimelineEngine.createShapeLayer(proj, 'circle', 20);
  s2.shapeProps.fillColor = '#111111';

  const copiedShape = TimelineEngine.copyAttributesFromLayer(s1);
  assert.equal(copiedShape.sourceType, 'shape');
  assert.equal(TimelineEngine.pasteAttributesToLayer(s2, copiedShape), true);
  assert.equal(s2.shapeProps.shapeType, 'circle', 'Pasting shape style preserves target shapeType');
  assert.equal(s2.shapeProps.fillColor, '#FF5E7E');
  assert.equal(s2.shapeProps.strokeWidth, 9);
});

test('Editor Settings supports all 9 studio theme palettes with persistence and CSS token sync', async () => {
  const { THEME_PALETTES, getThemePaletteColors, serializeProject, deserializeProject } = await (async () => {
    const tp = await import('../src/main/assets/www/js/utils/themePalettes.js');
    const ps = await import('../src/main/assets/www/js/storage/projectStorage.js');
    return { ...tp, ...ps };
  })();

  const expectedPalettes = [
    'lime',
    'purple_night',
    'crimson_edge',
    'indigo_shadow',
    'magenta_dream',
    'royal_shadow',
    'cyan_classic',
    'emerald_black',
    'sunlit_iron'
  ];
  assert.deepEqual(THEME_PALETTES.map((p) => p.id), expectedPalettes);
  assert.equal(getThemePaletteColors('cyan_classic', 'dark').accent, '#00e5ff');
  assert.equal(getThemePaletteColors('emerald_black', 'dark').bg, '#040907');

  const proj = createEmptyProject('ThemePaletteProj', { themePalette: 'purple_night' });
  assert.equal(proj.settings.themePalette, 'purple_night');
  const roundTripped = deserializeProject(serializeProject(proj));
  assert.equal(roundTripped.settings.themePalette, 'purple_night');

  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const tokensCss = fs.readFileSync('app/src/main/assets/www/css/lukris-tokens.css', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  assert.ok(editorHtml.includes('id="themePaletteGrid"') && editorHtml.includes('id="selProjectThemePalette"'));
  assert.ok(editorHtml.includes('id="lblProjectAccentName"') && editorHtml.includes('mf_theme_palette'));
  for (const id of expectedPalettes) {
    assert.ok(editorHtml.includes(`data-theme-palette-opt="${id}"`), `Editor swatch missing for ${id}`);
    if (id !== 'lime') {
      assert.ok(tokensCss.includes(`html[data-lk-accent="${id}"]`), `Dark CSS token missing for ${id}`);
      assert.ok(tokensCss.includes(`html.mf-theme-light[data-lk-accent="${id}"]`), `Light Editor CSS token missing for ${id}`);
    }
  }
  assert.ok(studioCss.includes('.mf-theme-palette-grid') && studioCss.includes('.mf-theme-swatch-card.active'));
  assert.ok(appSrc.includes('applyThemePalette(') && appSrc.includes('_getStoredThemePalette('));
  assert.ok(appSrc.includes('pendingPaletteBeforeSettings') && appSrc.includes('getActiveDocumentAccentColors()'));
});

test('Transport multi-select dropdown stays above timeline overlays and ignores ghost click/stray pointerdown bounce', () => {
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  const transportBlock = studioCss.slice(
    studioCss.indexOf('.mf-transport-bar {'),
    studioCss.indexOf('.mf-transport-group {')
  );
  const multiBarBlock = studioCss.slice(
    studioCss.indexOf('.mf-multi-select-bar {'),
    studioCss.indexOf('.mf-multi-select-count {')
  );
  const transportZ = Number(transportBlock.match(/z-index:\s*(\d+)/)?.[1] || 0);
  const multiBarZ = Number(multiBarBlock.match(/z-index:\s*(\d+)/)?.[1] || 0);
  assert.ok(transportZ > multiBarZ && transportZ >= 35, `Expected .mf-transport-bar z-index (${transportZ}) > .mf-multi-select-bar (${multiBarZ})`);
  assert.ok(studioCss.includes('inset: -4px -1px;'), 'Play more button hit-box must not bleed across neighboring transport buttons');

  assert.ok(appSrc.includes('mfPlayActionsBound') && appSrc.includes('mfPlayMenuBound'));
  assert.ok(appSrc.includes('lastPlayActionsOpenedAt') && appSrc.includes('e.composedPath'));

  // Simulate DOM toggle & outside pointerdown guard logic
  let nowMs = 1000;
  let lastOpenedAt = 0;
  let open = false;
  const setOpen = (next) => {
    open = Boolean(next);
    if (open) lastOpenedAt = nowMs;
  };
  const onBtnClick = () => {
    if (open && (nowMs - lastOpenedAt) < 160) return;
    setOpen(!open);
  };
  const onOutsidePointerDown = (inside) => {
    if (!open) return;
    if ((nowMs - lastOpenedAt) < 160) return;
    if (inside) return;
    setOpen(false);
  };

  // Single click opens menu
  onBtnClick();
  assert.equal(open, true);
  // Stray immediate duplicate click / pointerdown within 160ms must NOT immediately close it
  nowMs += 40;
  onBtnClick();
  assert.equal(open, true);
  onOutsidePointerDown(false);
  assert.equal(open, true);
  // Clicking inside menu after delay keeps it open; clicking outside after delay closes it
  nowMs += 200;
  onOutsidePointerDown(true);
  assert.equal(open, true);
  onOutsidePointerDown(false);
  assert.equal(open, false);
});

test('All newly created layers default to exact World Center (0, 0, 0) with scaleZ=1 and extrudeDepth=0', () => {
  const proj = createEmptyProject('OriginDefaultProj', { width: 1080, height: 1920, fps: 30 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  const shapeLayer = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  const imgLayer = TimelineEngine.createMediaLayer(proj, { id: 'img1', type: 'image', name: 'pic.png', width: 600, height: 400 }, 0);

  for (const l of [textLayer, shapeLayer, imgLayer]) {
    assert.equal(l.transform.x, 0);
    assert.equal(l.transform.y, 0);
    assert.equal(l.transform.z, 0);
    assert.equal(l.transform.scaleZ, 1);
    assert.equal(l.transform.extrudeDepth, 0);
    assert.equal(l.extrudeColor, '');
  }
});

test('Scene Orbit starts behind Render Cam, draws 3D box+prism & crisp Red/Blue floor axes & Origin (0,0,0), and hides all studio guides during playback', () => {
  const proj = createEmptyProject('SceneRigTest', { width: 1080, height: 1920, fps: 30 });
  proj.camera.enabled = true;
  proj.camera.x = 45;
  proj.camera.y = -30;
  proj.camera.z = 160;
  const txt = TimelineEngine.createTextLayer(proj, 0);
  txt.transform.z = 1600; // Beyond camDist so it pierces through Render Cam
  TimelineEngine.addLayer(proj, txt);

  const calls = { strokes: [], fills: [], texts: [], clears: 0 };
  const fakeOctx = {
    save: () => {},
    restore: () => {},
    clearRect: () => { calls.clears++; },
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    strokeRect: () => {},
    fillRect: () => {},
    rect: () => {},
    stroke: () => { calls.strokes.push(fakeOctx.strokeStyle); },
    fill: () => { calls.fills.push(fakeOctx.fillStyle); },
    fillText: (t) => { calls.texts.push(String(t)); },
    measureText: (t) => ({ width: String(t).length * 6 }),
    setLineDash: () => {},
    createRadialGradient: () => ({ addColorStop: () => {} }),
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    strokeStyle: '',
    fillStyle: ''
  };
  const fakeCanvas = {
    width: 540,
    height: 960,
    clientWidth: 540,
    clientHeight: 960,
    style: {},
    getContext: (t) => (t === '2d' ? fakeOctx : null),
    getBoundingClientRect: () => ({ width: 540, height: 960 })
  };

  const renderer = new RendererEngine(fakeCanvas, fakeCanvas);
  const sceneCam = { x: 0, y: 0, z: 520, rotX: -18, rotY: 28, rotZ: 0, zoom: 0.74 };
  renderer.setViewport3DState({
    enabled: true,
    tool: 'move',
    viewMode: 'scene',
    axisLock: 'free',
    sceneCam
  });

  // 1) Editing mode (paused): must render Red X & Blue Z floor axes and 3D Render Cam + selection box; Origin/Render Cam badges stay hidden until clicked
  renderer.isPlaybackActive = false;
  renderer.drawOverlay(proj, 5, txt.id, false);
  assert.ok(calls.strokes.some((s) => String(s).includes('255, 82, 82')), 'Red X floor axis must be drawn while editing');
  assert.ok(calls.strokes.some((s) => String(s).includes('79, 139, 255')), 'Blue Z floor axis must be drawn while editing');
  assert.ok(!calls.texts.some((t) => t.includes('Origin (0,0,0)')), 'Origin (0,0,0) stays hidden until clicked');
  assert.ok(!calls.texts.some((t) => t.includes('RENDER CAM (')), 'Render Cam XYZ label stays hidden until clicked');
  assert.ok(calls.fills.some((f) => String(f).includes('30, 41, 59')), 'True 3D Render Cam solid rear housing faces rendered');
  assert.ok(calls.fills.some((f) => String(f).includes('#EF4444')), '3D Render Cam rear REC indicator visible from behind');
  assert.ok(renderer.renderedLayerQuads.some((q) => q.layerId === txt.id), 'Z-piercing layer remains projected & selectable in Scene View');
  renderer.toggle3DOriginBadge(true);
  renderer.toggle3DRenderCamBadge(true);
  calls.texts.length = 0;
  renderer.drawOverlay(proj, 5, txt.id, false);
  assert.ok(calls.texts.some((t) => t.includes('Origin (0,0,0)')), 'Origin (0,0,0) shown after clicking Origin handle');
  assert.ok(calls.texts.some((t) => t.includes('RENDER CAM (X:45, Y:-30, Z:160)')), 'Render Cam full XYZ badge shown after clicking Render Cam');
  renderer.hide3DOriginAndCamBadges();

  // 2) Playback mode: ALL floor grid lines, Red/Blue axes, Origin, Render Cam rig, and gizmos MUST disappear
  calls.strokes.length = 0;
  calls.fills.length = 0;
  calls.texts.length = 0;
  renderer.isPlaybackActive = true;
  renderer.drawOverlay(proj, 5, txt.id, false);
  assert.equal(calls.strokes.length, 0, 'Preview Player playback must hide floor grid, axes, Render Cam, and selection strokes');
  assert.equal(calls.fills.length, 0, 'Preview Player playback must hide triad sphere and gizmo fills');
  assert.equal(calls.texts.length, 0, 'Preview Player playback must hide all overlay badges');

  // 3) Near-plane polygon clipping keeps layer selectable even when crossing Camera View Z == camDist
  renderer.isPlaybackActive = false;
  renderer.setViewport3DState({ enabled: true, tool: 'move', viewMode: 'camera', axisLock: 'free', sceneCam });
  proj.camera.x = 0; proj.camera.y = 0; proj.camera.z = 0;
  const camDist = (1920 / 2) / Math.tan((45 * Math.PI) / 360);
  txt.transform.z = camDist - 20;
  txt.transform.rotY = 35; // One corner behind eye, other corners in front
  renderer.drawOverlay(proj, 5, txt.id, false);
  assert.ok(renderer.lastOverlayBox && renderer.lastOverlayBox.corners.length >= 3, 'Partially clipped pass-through layer retains overlay & gizmo');
});

test('3D Extrude (extrudeDepth) keyframes, WebGL depth shaders, UI controls, and Native GPU bridge are wired cleanly', () => {
  const proj = createEmptyProject('Extrude3DProj', { width: 1080, height: 1920, fps: 30 });
  const rect = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
  rect.extrudeColor = '#1E293B';
  TimelineEngine.addLayer(proj, rect);
  KeyframeEngine.setKeyframe(rect, 'extrudeDepth', 0, 12);
  KeyframeEngine.setKeyframe(rect, 'extrudeDepth', 30, 84);

  const mid = KeyframeEngine.getTransformAtFrame(rect, 15);
  assert.equal(Math.round(mid.extrudeDepth), 48, 'extrudeDepth interpolates linearly between keyframes');

  const fakeCanvas = {
    width: 540,
    height: 960,
    style: {},
    getContext: () => null,
    getBoundingClientRect: () => ({ width: 540, height: 960 })
  };
  const renderer = new RendererEngine(fakeCanvas, fakeCanvas);
  assert.equal(renderer.hasAny3DContentAtFrame(proj, 15, true), true, 'Extruded layer triggers 3D perspective pipeline');
  const nativeBypass = renderer.buildNativeGpuScene(proj, 15, new Map(), false, false, true, { fullNative: true });
  assert.equal(nativeBypass.scenePayload, null, 'Extruded 3D shapes bypass 2D Native GPU offload so WebGL draws true 3D depth');
  assert.equal(nativeBypass.fullNative, false);

  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');

  assert.ok(rendererSrc.includes('depth: true') && rendererSrc.includes('DEPTH_BUFFER_BIT'), 'WebGL context enables hardware depth buffer');
  assert.ok(rendererSrc.includes('_buildUnitCuboidVertexArray') && rendererSrc.includes('_getExtrudedShapeMesh'), 'True 3D cuboid & prism mesh builders present');
  assert.ok(rendererSrc.includes('uExtrudeMode') && rendererSrc.includes('discard;'), 'Extrude shader discards transparent border texels to keep depth occlusion crisp');
  assert.ok(appSrc.includes('useNative: true, bridgeAvailable: true') && appSrc.includes("axis === 'behind'"), 'Native preview uses bridge capabilities and supports Behind Cam');
  assert.ok(!appSrc.includes('Math.max(1e-4, Math.abs(camDist'), 'Z-wall 1e-4 singularity removed from 3D dolly/pan');
  assert.ok(panelsSrc.includes('renderLayer3DExtrudeCardHtml') && panelsSrc.includes('btnCamBehindView'), 'Panels expose 3D Extrude card and Behind Cam button');
});

test('Moved 3D Render Cam & Scene View persist across timeline playback, Origin/Render Cam badges auto-fade after 2s idle, and double-tapping triad sphere resets orientation', () => {
  const proj = createEmptyProject('PersistAndFade3D', { width: 1080, height: 1920, fps: 30, durationSec: 4 });
  const calls = { strokes: [], texts: [], alphas: [] };
  const fakeOctx = {
    save: () => {},
    restore: () => {},
    clearRect: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    strokeRect: () => {},
    fillRect: () => {},
    rect: () => {},
    stroke: () => { calls.strokes.push(fakeOctx.strokeStyle); },
    fill: () => {},
    fillText: (t) => {
      calls.texts.push(String(t));
      calls.alphas.push(fakeOctx.globalAlpha);
    },
    measureText: (t) => ({ width: String(t).length * 6 }),
    setLineDash: () => {},
    createRadialGradient: () => ({ addColorStop: () => {} }),
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    strokeStyle: '',
    fillStyle: ''
  };
  const fakeCanvas = {
    width: 540,
    height: 960,
    clientWidth: 540,
    clientHeight: 960,
    style: {},
    getContext: (t) => (t === '2d' ? fakeOctx : null),
    getBoundingClientRect: () => ({ width: 540, height: 960 })
  };

  const renderer = new RendererEngine(fakeCanvas, fakeCanvas);
  let clockMs = 10000;
  renderer._badge3DNowMs = clockMs;

  // 1) Moved Camera Render View pose (without keyframes) stays sticky across all frames during playback
  const movedCam = { x: 185, y: -90, z: 420, rotX: -12, rotY: 34, rotZ: 8, zoom: 1.35 };
  renderer.setViewport3DState({
    enabled: true,
    tool: 'camera',
    viewMode: 'camera',
    axisLock: 'free',
    sceneCam: { x: 0, y: 0, z: 520, rotX: -18, rotY: 28, rotZ: 0, zoom: 0.74 }
  });
  renderer.setPending3DPose(null, { frame: 0, props: movedCam });

  renderer.isPlaybackActive = true;
  for (const f of [0, 1, 15, 45, 90]) {
    const c = renderer.resolveEffectiveCamera(proj, f, false, true);
    assert.equal(c.x, 185, `Frame ${f} keeps moved Render Cam x=185 during playback`);
    assert.equal(c.y, -90, `Frame ${f} keeps moved Render Cam y=-90 during playback`);
    assert.equal(c.z, 420, `Frame ${f} keeps moved Render Cam z=420 during playback`);
    assert.equal(c.rotY, 34, `Frame ${f} keeps moved Render Cam rotY=34 during playback`);
    assert.equal(c.zoom, 1.35, `Frame ${f} keeps moved Render Cam zoom=1.35 during playback`);
  }

  // Scene Orbit View also keeps moved sceneCam across playback frames
  const movedSceneCam = { x: -210, y: 80, z: 900, rotX: -32, rotY: 115, rotZ: 5, zoom: 0.52 };
  renderer.setViewport3DState({
    enabled: true,
    tool: 'move',
    viewMode: 'scene',
    axisLock: 'free',
    sceneCam: movedSceneCam
  });
  for (const f of [0, 20, 60]) {
    const sc = renderer.resolveEffectiveCamera(proj, f, false, true);
    assert.equal(sc.rotY, 115, `Scene View frame ${f} keeps orbited sceneCam rotY=115 during playback`);
    assert.equal(sc.z, 900, `Scene View frame ${f} keeps moved sceneCam z=900 during playback`);
  }

  // 2) Origin (0,0,0) & RENDER CAM (X,Y,Z) remain hidden on open/zoom/pan/orbit and toggle visible only on click
  renderer.isPlaybackActive = false;
  renderer.hide3DOriginAndCamBadges();
  assert.equal(renderer._originBadgeVisible, false);
  assert.equal(renderer._renderCamBadgeVisible, false);
  assert.equal(renderer.get3DBadgeAlpha(), 0, 'Badge alpha starts at 0 before click');

  calls.texts.length = 0;
  calls.strokes.length = 0;
  renderer.drawOverlay(proj, 0, null, false);
  assert.ok(!calls.texts.some((t) => t.includes('Origin (0,0,0)')), 'Origin (0,0,0) hidden prior to click');
  assert.ok(!calls.texts.some((t) => t.includes('RENDER CAM (')), 'RENDER CAM (X,Y,Z) hidden prior to click');
  assert.ok(calls.strokes.some((s) => String(s).includes('255, 82, 82')), 'Red X floor axis stays visible');
  assert.ok(calls.strokes.some((s) => String(s).includes('79, 139, 255')), 'Blue Z floor axis stays visible');

  // Hit-test targets exist for Origin sphere and 3D Render Cam rig
  assert.ok(renderer.lastOriginHit, 'Origin click hit target recorded');
  assert.ok(renderer.lastRenderCamHit, 'Render Cam click hit target recorded');
  const rcHitX = (renderer.lastRenderCamHit.minX + renderer.lastRenderCamHit.maxX) * 0.5;
  const rcHitY = (renderer.lastRenderCamHit.minY + renderer.lastRenderCamHit.maxY) * 0.5;
  assert.equal(renderer.hitTestOverlay(rcHitX, rcHitY), 'render_cam_hit');
  assert.equal(renderer.hitTestOverlay(renderer.lastOriginHit.x, renderer.lastOriginHit.y), 'origin_badge_hit');

  // Clicking toggles each label independently
  assert.equal(renderer.toggle3DOriginBadge(), true);
  assert.equal(renderer.get3DBadgeAlpha(), 1);
  calls.texts.length = 0;
  renderer.drawOverlay(proj, 0, null, false);
  assert.ok(calls.texts.some((t) => t.includes('Origin (0,0,0)')), 'Origin (0,0,0) appears when Origin is clicked');
  assert.ok(!calls.texts.some((t) => t.includes('RENDER CAM (')), 'RENDER CAM stays hidden until clicked directly');

  assert.equal(renderer.toggle3DRenderCamBadge(), true);
  calls.texts.length = 0;
  renderer.drawOverlay(proj, 0, null, false);
  assert.ok(calls.texts.some((t) => t.includes('RENDER CAM (X:185, Y:-90, Z:420)')), 'RENDER CAM (X,Y,Z) appears when Render Cam is clicked');

  // Zoom/pan/orbit hides clicked labels cleanly while leaving floor axes visible
  assert.equal(renderer.hide3DOriginAndCamBadges(), true);
  assert.equal(renderer.get3DBadgeAlpha(), 0, 'Badges hide cleanly after zoom/pan/orbit');
  calls.texts.length = 0;
  calls.strokes.length = 0;
  renderer.drawOverlay(proj, 0, null, false);
  assert.ok(!calls.texts.some((t) => t.includes('Origin (0,0,0)')), 'Origin hidden after zoom/pan');
  assert.ok(!calls.texts.some((t) => t.includes('RENDER CAM (')), 'RENDER CAM hidden after zoom/pan');
  assert.ok(calls.strokes.some((s) => String(s).includes('255, 82, 82')), 'Red X axis remains steady');
  assert.ok(calls.strokes.some((s) => String(s).includes('79, 139, 255')), 'Blue Z axis remains steady');

  // 3) Verify app.js wires keepCamera on play()/mutateProject()/seek and double-tap triad reset
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  assert.ok(appSrc.includes('this.clearPending3DPose(false, { keepCamera: true })'), 'play() must keep moved 3D camera pose');
  assert.ok(appSrc.includes('resetTriadSphereOrientation()') && appSrc.includes('isDoubleTap'), 'Bottom-left triad sphere supports double-tap reset');
});

test('P0 RMX3710 fix: TimelineView._buildClipElement handles omitted audioEngine/mediaMap without hasBuffer TypeError, applyThemePalette passes audioEngine+mediaMap, and mediaMap lookups are null-safe', () => {
  const mkMockEl = (tag) => ({
    tagName: String(tag || 'div').toUpperCase(),
    className: '',
    style: {},
    dataset: {},
    children: [],
    listeners: {},
    textContent: '',
    innerHTML: '',
    title: '',
    type: '',
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener(ev, fn) {
      this.listeners[ev] = fn;
    },
    setAttribute() {}
  });
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => mkMockEl(tag)
  };
  try {
    const fakeTv = Object.create(TimelineView.prototype);
    fakeTv.pxPerFrame = 2;
    fakeTv.selectedLayerIds = new Set();
    fakeTv._filmstripEntries = [];
    fakeTv._waveEntries = [];
    fakeTv._zoomRefs = { clips: [] };
    fakeTv.cb = {};
    fakeTv._getPadLeft = () => 16;
    fakeTv._ensureFilmstripTile = () => null;
    fakeTv._paintFilmstripEntry = () => {};
    fakeTv._paintWaveEntry = () => {};
    fakeTv.bindDiamondGesture = () => {};

    const proj = createEmptyProject('RMX3710HasBufferTest', { width: 1080, height: 1920, fps: 60 });
    const vidLayer = TimelineEngine.createMediaLayer(
      proj,
      { id: 'vid_1080', type: 'video', name: 'Sample1080.mp4', width: 1080, height: 1920, durationMs: 4000 },
      0
    );
    const audLayer = TimelineEngine.createMediaLayer(
      proj,
      { id: 'aud_1', type: 'audio', name: 'Bgm.mp3', durationMs: 4000 },
      0
    );
    TimelineEngine.addLayer(proj, vidLayer);
    TimelineEngine.addLayer(proj, audLayer);

    // 1. Omitted audioEngine & mediaMap = null (previously crashed at timelineView.js:1824)
    const builtNullMap = fakeTv._buildClipElement(proj, vidLayer, true, undefined, null);
    assert.ok(builtNullMap?.clip?.className?.includes('mf-clip-video'));

    // 2. Omitted audioEngine with populated mediaMap (previously crashed at timelineView.js:1806 & 1824)
    const mediaMap = new Map([
      ['vid_1080', { id: 'vid_1080', type: 'video', width: 1080, height: 1920, durationMs: 4000 }],
      ['aud_1', { id: 'aud_1', type: 'audio', durationMs: 4000 }]
    ]);
    const builtVidWithMap = fakeTv._buildClipElement(proj, vidLayer, true, undefined, mediaMap);
    const builtAudWithMap = fakeTv._buildClipElement(proj, audLayer, false, undefined, mediaMap);
    assert.ok(builtVidWithMap?.clip?.className?.includes('mf-clip-video'));
    assert.ok(builtAudWithMap?.clip?.className?.includes('mf-clip-audio'));
  } finally {
    globalThis.document = prevDoc;
  }

  // 3. applyThemePalette passes this.audioEngine & this.mediaMap to timelineView.render
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const applyStart = appSrc.indexOf('applyThemePalette(paletteId');
  assert.ok(applyStart > -1);
  const applyPaletteBlock = appSrc.slice(applyStart, appSrc.indexOf('setSaveState(', applyStart));
  assert.ok(applyPaletteBlock.includes('this.timelineView?.render?.(this.project, this.currentFrame, this.selectedLayerId, this.audioEngine, this.mediaMap)'));

  // 4. Null-safe mediaMap?.get?.() guards & consistent 60 FPS fallback in homeModule
  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const audioSrc = fs.readFileSync('app/src/main/assets/www/js/engine/audioEngine.js', 'utf8');
  const homeModSrc = fs.readFileSync('app/src/main/assets/www/js/home/homeModule.js', 'utf8');
  assert.equal(/mediaMap\.get\(/.test(rendererSrc), false, 'rendererEngine.js must use null-safe mediaMap?.get?.()');
  assert.equal(/mediaMap\.get\(/.test(audioSrc), false, 'audioEngine.js must use null-safe mediaMap?.get?.()');
  assert.equal(homeModSrc.includes('defaultFps || 30'), false, 'homeModule.js must default to 60 FPS');
  assert.equal(/\bfps:\s*30\b/.test(homeModSrc), false, 'homeModule.js must not hardcode fps: 30');
});

test('CapCraft optimization: buildNativeTimeDelta packs steady-state frames & invalidates cleanly on keyframes/prewarm', () => {
  const proj = createEmptyProject('CapCraftDeltaTest', { width: 1080, height: 1920, fps: 60 });
  proj.backgroundMode = 'color';
  const mediaItem1 = { id: 'm_vid1', type: 'video', fileName: 'clip1.mp4', width: 1920, height: 1080, durationMs: 5000 };
  const mediaItem2 = { id: 'm_vid2', type: 'video', fileName: 'clip2.mp4', width: 1920, height: 1080, durationMs: 5000 };
  const l1 = TimelineEngine.createMediaLayer(proj, mediaItem1, 0);
  l1.startFrame = 0;
  l1.endFrame = 200;
  const l2 = TimelineEngine.createMediaLayer(proj, mediaItem2, 200);
  l2.startFrame = 200;
  l2.endFrame = 400;
  TimelineEngine.addLayer(proj, l1);
  TimelineEngine.addLayer(proj, l2);

  const mediaMap = new Map([
    [mediaItem1.id, mediaItem1],
    [mediaItem2.id, mediaItem2]
  ]);

  const fakeRenderer = Object.create(RendererEngine.prototype);
  fakeRenderer.viewport3D = { enabled: false };
  fakeRenderer.proxyMode = 'auto';
  fakeRenderer.proxyConcurrentThreshold = 2;
  fakeRenderer.previewQuality = 'good';
  fakeRenderer.isPlaybackActive = true;
  fakeRenderer.evaluateProjectProxy = () => ({ useProxy: false, concurrentItems: 1, threshold: 2 });
  fakeRenderer.resolveEffectiveTransform = (l) => ({
    x: l.transform.x, y: l.transform.y, z: 0,
    scaleX: l.transform.scaleX, scaleY: l.transform.scaleY, scaleZ: 1,
    rotation: 0, rotX: 0, rotY: 0, anchorX: 0, anchorY: 0, opacity: 1, extrudeDepth: 0
  });
  fakeRenderer.computeTransitionState = () => ({ alphaMul: 1, dx: 0, dy: 0, scaleMul: 1, rotDelta: 0, brightDelta: 0, blurDelta: 0, wipeType: 0, wipeProgress: 1 });
  fakeRenderer.hasLayerMotionVelocity = () => false;

  // Frame 0 triggers full offload snapshot (next clip l2 at frame 200, lookahead=90 -> prewarm trigger at 110)
  const full = fakeRenderer.buildNativeGpuScene(proj, 0, mediaMap, true, true, true, { fullNative: true, uploadedTokens: new Map() });
  assert.equal(full.offloadBackground, true);
  assert.equal(full.fullNative, true);

  // Frame 30 -> eligible for zero-JSON packed delta
  const delta30 = fakeRenderer.buildNativeTimeDelta(proj, 30, mediaMap, true, true);
  assert.ok(delta30, 'Steady static playback should produce compact delta');
  assert.equal(delta30.packedTimes, `${l1.id}=500`);

  // Frame 120 crosses lookahead window for clip 2 (200 - 90 = 110) -> must return null so prewarm runs
  const delta120 = fakeRenderer.buildNativeTimeDelta(proj, 120, mediaMap, true, true);
  assert.equal(delta120, null, 'Approaching prewarm clip boundary must return null for full scene prewarm');

  // If layer has keyframe animation, buildNativeGpuScene marks scene ineligible for time-only delta
  l1.keyframes = { x: [{ frame: 0, value: 0 }, { frame: 60, value: 200 }] };
  fakeRenderer.buildNativeGpuScene(proj, 10, mediaMap, true, true, true, { fullNative: true, uploadedTokens: new Map() });
  assert.equal(fakeRenderer.buildNativeTimeDelta(proj, 20, mediaMap, true, true), null);

  // Overlay clears once during playback and skips duplicate clearRect on subsequent frames
  let clears = 0;
  fakeRenderer.overlay = { width: 320, height: 180 };
  fakeRenderer.octx = { clearRect: () => { clears++; } };
  fakeRenderer._overlayWasDirty = true;
  fakeRenderer.isPlaybackActive = true;
  fakeRenderer.drawOverlay(proj, 20, l1.id);
  fakeRenderer.drawOverlay(proj, 21, l1.id);
  assert.equal(clears, 1);
});

test('Native Baked Playback: buildNativeBakedChunk matches buildNativeGpuScene for 3D camera + keyframes + transitions', () => {
  const proj = createEmptyProject('Baked3DTest', { width: 1080, height: 1920, fps: 60 });
  proj.backgroundMode = 'color';
  proj.camera = {
    enabled: true,
    motionBlur: false,
    motionBlurSamples: 4,
    x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0, zoom: 1,
    keyframes: {
      x: [{ frame: 0, value: 0, easing: 'linear' }, { frame: 30, value: 300, easing: 'linear' }],
      rotY: [{ frame: 0, value: 0, easing: 'linear' }, { frame: 30, value: 24, easing: 'linear' }]
    }
  };
  proj.settings.motionBlur = false;

  const mediaItem = { id: 'm_3d', type: 'video', fileName: 'clip3d.mp4', width: 1920, height: 1080, durationMs: 4000 };
  const l1 = TimelineEngine.createMediaLayer(proj, mediaItem, 0);
  l1.startFrame = 0;
  l1.endFrame = 30;
  l1.keyframes = {
    z: [{ frame: 0, value: 0, easing: 'linear' }, { frame: 30, value: 180, easing: 'linear' }],
    rotX: [{ frame: 0, value: 0, easing: 'linear' }, { frame: 30, value: 30, easing: 'linear' }],
    opacity: [{ frame: 0, value: 0.4, easing: 'linear' }, { frame: 30, value: 1.0, easing: 'linear' }]
  };
  l1.transitions = { inType: 'fade', inFrames: 10, outType: 'none', outFrames: 10 };

  // Second clip appears at frame 20 -> chunk starting at 0 must stop at frame 19!
  const l2 = TimelineEngine.createMediaLayer(proj, mediaItem, 20);
  l2.startFrame = 20;
  l2.endFrame = 40;
  TimelineEngine.addLayer(proj, l1);
  TimelineEngine.addLayer(proj, l2);

  const mediaMap = new Map([[mediaItem.id, mediaItem]]);
  const fakeCanvas = {
    width: 540,
    height: 960,
    style: {},
    getContext: () => null,
    getBoundingClientRect: () => ({ width: 540, height: 960 })
  };
  const realRenderer = new RendererEngine(fakeCanvas, fakeCanvas);
  realRenderer.previewQuality = 'good';
  realRenderer.evaluateProjectProxy = () => ({ useProxy: false, concurrentItems: 1, threshold: 3 });

  // Export mode must NOT bake
  assert.equal(
    realRenderer.buildNativeBakedChunk(proj, 0, mediaMap, false, { fullNative: true, isDirectExport: true }),
    null
  );

  const baked = realRenderer.buildNativeBakedChunk(proj, 0, mediaMap, false, { fullNative: true, maxFrame: 40 });
  assert.ok(baked, '3D camera + keyframes + transition segment should produce baked chunk');
  assert.equal(baked.startFrame, 0);
  assert.equal(baked.endFrame, 19, 'Chunk must stop cleanly before l2 enters at frame 20');
  assert.equal(baked.frameCount, 20);
  assert.equal(realRenderer.canStepNativeBakedFrame(proj, 15, false), true);
  assert.equal(realRenderer.canStepNativeBakedFrame(proj, 20, false), false);

  // Decode packed float32 Base64 and verify exact parity with buildNativeGpuScene at frame 15
  const raw = Buffer.from(baked.packedBase64, 'base64');
  const floats = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const STRIDE = 26;
  const f15Base = 15 * STRIDE;

  const scene15 = realRenderer.buildNativeGpuScene(proj, 15, mediaMap, true, false, true, { fullNative: true, uploadedTokens: new Map() });
  const nl15 = scene15.scenePayload.layers[0];
  for (let m = 0; m < 16; m++) {
    assert.ok(Math.abs(floats[f15Base + m] - nl15.mvp[m]) < 1e-4, `MVP[${m}] mismatch at frame 15`);
  }
  assert.ok(Math.abs(floats[f15Base + 16] - nl15.alpha) < 1e-4, 'Alpha mismatch at frame 15');
  assert.equal(Math.round(floats[f15Base + 17]), nl15.timeMs, 'timeMs mismatch at frame 15');

  // If layer has extrudeDepth > 0.5 at frame 5, chunk must stop before frame 5
  l1.keyframes.extrudeDepth = [{ frame: 0, value: 0, easing: 'hold' }, { frame: 6, value: 12, easing: 'hold' }];
  const bakedEx = realRenderer.buildNativeBakedChunk(proj, 0, mediaMap, false, { fullNative: true, maxFrame: 40 });
  assert.ok(bakedEx && bakedEx.endFrame < 6, 'Baked chunk must stop cleanly before extrudeDepth > 0.5 frame');

  realRenderer.invalidateNativeBakedChunk();
  assert.equal(realRenderer.canStepNativeBakedFrame(proj, 2, false), false);
});

test('TimelineEngine preserves timeline FPS on import and supports explicit retiming, rescales layers/keyframes, and respects user FPS lock', () => {
  // 1. normalizeVideoFps snaps broadcast fractional rates accurately
  assert.equal(TimelineEngine.normalizeVideoFps(23.976), 24);
  assert.equal(TimelineEngine.normalizeVideoFps(29.97), 30);
  assert.equal(TimelineEngine.normalizeVideoFps(59.94), 60);
  assert.equal(TimelineEngine.normalizeVideoFps(119.88), 120);
  assert.equal(TimelineEngine.normalizeVideoFps(0), 0);
  assert.equal(TimelineEngine.normalizeVideoFps(NaN), 0);

  // 2. Default 60 FPS project with pre-existing non-video layers (e.g. text + marker) adapts to first 120 FPS video
  const proj = createEmptyProject('AutoFps120Test', { width: 1080, height: 1920, fps: 60, durationSec: 10 });
  const textLayer = TimelineEngine.createTextLayer(proj, 'Title', 0);
  textLayer.startFrame = 30; // 0.5s at 60fps
  textLayer.endFrame = 150;  // 2.5s at 60fps (2.0s duration)
  KeyframeEngine.setKeyframe(textLayer, 'x', 60, 120, 'linear');
  TimelineEngine.addLayer(proj, textLayer);
  proj.markers.push({ id: 'm1', frame: 60, label: 'M1' });

  assert.equal(TimelineEngine.shouldAutoMatchFirstVideoFps(proj), false);
  assert.equal(TimelineEngine.applyAutoFpsFromVideo(proj, 119.88).changed, false);
  assert.equal(textLayer.startFrame, 30);
  const fpsRes = TimelineEngine.applyAutoFpsFromVideo(proj, 119.88, true);
  assert.equal(fpsRes.changed, true);
  assert.equal(fpsRes.prevFps, 60);
  assert.equal(fpsRes.fps, 120);
  assert.equal(proj.fps, 120);
  assert.equal(proj.exportPrefs.fps, 60, 'Export FPS is independent of timeline FPS');
  assert.equal(proj.settings.autoMatchedFps, undefined);
  assert.equal(textLayer.startFrame, 60);  // 0.5s at 120fps
  assert.equal(textLayer.endFrame, 300);   // 2.5s at 120fps
  assert.equal(textLayer.keyframes.x[0].frame, 120);
  assert.equal(proj.markers[0].frame, 120);

  // Video layer created after matching uses 120 FPS duration
  const firstVid = { id: 'v120', type: 'video', name: 'Fast120.mp4', width: 1920, height: 1080, durationMs: 3000, fps: 119.88 };
  const vidLayer = TimelineEngine.createMediaLayer(proj, firstVid, 0, { trackRole: 'main', fillCanvas: true });
  TimelineEngine.addToMainTrack(proj, vidLayer);
  assert.equal(vidLayer.endFrame, 360);

  // 3. Second video does NOT trigger auto-FPS override
  assert.equal(TimelineEngine.shouldAutoMatchFirstVideoFps(proj), false);

  // 4. Downscaling 60 -> 30 FPS works cleanly and preserves user exportFps lock if set
  const proj30 = createEmptyProject('AutoFps30Test', { width: 1920, height: 1080, fps: 60, durationSec: 10 });
  proj30.settings.exportFpsLockedByUser = true;
  proj30.exportPrefs.fps = 60;
  const res30 = TimelineEngine.applyAutoFpsFromVideo(proj30, 29.97, true);
  assert.equal(res30.changed, true);
  assert.equal(proj30.fps, 30);
  assert.equal(proj30.exportPrefs.fps, 60, 'User-locked export FPS must not be overwritten');

  // 5. User-locked project FPS is respected
  proj30.settings.fpsLockedByUser = true;
  assert.equal(TimelineEngine.shouldAutoMatchFirstVideoFps(proj30), false);
  const lockedRes = TimelineEngine.applyAutoFpsFromVideo(proj30, 120);
  assert.equal(lockedRes.changed, false);
  assert.equal(proj30.fps, 30);
});

test('AudioEngine routes Android video/large audio tracks to NativeAudioPreviewPlayer bridge and merges diagnostics', async () => {
  const prevWin = globalThis.window;
  let startedSpec = null;
  const syncCalls = [];
  let stopCount = 0;

  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0.25;
      this.sampleRate = 48000;
      this.outputLatency = 0.032;
    }
    resume() { return Promise.resolve(); }
  }

  globalThis.window = {
    AudioContext: FakeAudioContext,
    AndroidBridge: {
      extractAudioWaveformNative: () => '{}',
      startNativeAudioPreview: (specJson) => { startedSpec = JSON.parse(specJson); },
      syncNativeAudioPreview: (frame, updatesJson) => {
        syncCalls.push({ frame, updates: JSON.parse(updatesJson) });
      },
      stopNativeAudioPreview: () => { stopCount++; },
      getNativeAudioMetricsJson: () => JSON.stringify({
        activeTracks: 1,
        playingTracks: 1,
        bufferState: 'Native AudioTrack (1 aktif)',
        sampleRate: 48000,
        driftMs: 14,
        dropouts: 0,
        lastError: ''
      })
    }
  };

  try {
    const ae = new AudioEngine();
    const proj = createEmptyProject('NativeAudioTest', { width: 1920, height: 1080, fps: 30, durationSec: 10 });
    const vidMedia = {
      id: 'm_vid_aud',
      type: 'video',
      name: 'Sample1080.mp4',
      fileName: 'media_sample.mp4',
      url: 'https://appassets.androidplatform.net/media/media_sample.mp4',
      width: 1920,
      height: 1080,
      durationMs: 6000,
      sizeBytes: 12 * 1024 * 1024,
      hasAudio: true
    };
    const silentMedia = {
      id: 'm_vid_silent',
      type: 'video',
      name: 'Silent.mp4',
      fileName: 'silent.mp4',
      url: 'https://appassets.androidplatform.net/media/silent.mp4',
      width: 1920,
      height: 1080,
      durationMs: 4000,
      sizeBytes: 4 * 1024 * 1024,
      hasAudio: false
    };
    const l1 = TimelineEngine.createMediaLayer(proj, vidMedia, 0, { trackRole: 'main', fillCanvas: true });
    l1.startFrame = 0;
    l1.endFrame = 180;
    l1.speed = 1.25;
    l1.audioProps.volume = 0.85;
    const lSilent = TimelineEngine.createMediaLayer(proj, silentMedia, 0, { trackRole: 'overlay' });
    TimelineEngine.addLayer(proj, l1);
    TimelineEngine.addLayer(proj, lSilent);

    const mediaMap = new Map([
      [vidMedia.id, vidMedia],
      [silentMedia.id, silentMedia]
    ]);

    await ae.startPlayback(proj, 30, mediaMap);
    assert.ok(startedSpec, 'Should call AndroidBridge.startNativeAudioPreview for Android video audio');
    assert.equal(startedSpec.fps, 30);
    assert.equal(startedSpec.currentFrame, 30);
    assert.equal(startedSpec.tracks.length, 1, 'Silent video (hasAudio=false) must be skipped');
    assert.equal(startedSpec.tracks[0].layerId, l1.id);
    assert.equal(startedSpec.tracks[0].fileName, 'media_sample.mp4');
    assert.ok(Math.abs(startedSpec.tracks[0].targetSrcSec - 1.25) < 0.01);
    assert.equal(startedSpec.tracks[0].speed, 1.25);
    assert.ok(Math.abs(startedSpec.tracks[0].volume - 0.85) < 0.01);

    const diag = ae.getDiagnostics(true);
    assert.equal(diag.playbackStatus, 'Playing');
    assert.equal(diag.nativeTracks, 1);
    assert.equal(diag.streamTracks, 0);
    assert.equal(diag.sampleRate, 48000);
    assert.equal(diag.driftMs, 14);
    assert.ok(diag.bufferState.includes('Native AudioTrack'));

    ae._lastStreamSyncMs = 0;
    ae.syncPlayback(proj, 60, mediaMap);
    assert.equal(syncCalls.length, 1);
    assert.equal(syncCalls[0].frame, 60);
    assert.equal(syncCalls[0].updates[0].active, true);

    ae.stopAll();
    assert.ok(stopCount >= 1);
    assert.equal(ae.nativeTracks.length, 0);
  } finally {
    globalThis.window = prevWin;
  }
});

test('Fullview icon-only exit, 2s auto-hide, seek slider, landscape resize sync, empty timeline tap seek, 3D optical zoom/depth, and smooth char text atlas', () => {
  const htmlSrc = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const timelineSrc = fs.readFileSync('app/src/main/assets/www/js/ui/timelineView.js', 'utf8');
  const kfSrc = fs.readFileSync('app/src/main/assets/www/js/engine/keyframeEngine.js', 'utf8');
  const rendererSrc = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const mainActKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const nativeGpuKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');

  // 1) Fullview HTML & JS controls + landscape orientation resize wiring
  const exitBtnMatch = htmlSrc.match(/<button id="btnExitFullview"[\s\S]*?<\/button>/);
  assert.ok(exitBtnMatch, 'btnExitFullview present');
  assert.ok(!exitBtnMatch[0].includes('Keluar<'), 'Exit fullview button shows icon only without Keluar text');
  assert.ok(htmlSrc.includes('id="rangeFullviewSeek"'), 'Fullview seek slider present');
  assert.ok(appSrc.includes('_scheduleFullviewControlsAutoHide') && appSrc.includes('}, 2000)'), 'Fullview bar auto-hides after 2000ms idle');
  assert.ok(appSrc.includes('onViewportResized') && appSrc.includes('visualViewport'), 'App resizes stage cleanly on viewport/orientation change');
  assert.ok(mainActKt.includes('override fun onConfigurationChanged(newConfig: Configuration)') && mainActKt.includes('onViewportResized'), 'MainActivity notifies WebView on rotation');
  assert.ok(nativeGpuKt.includes('override fun onSurfaceTextureSizeChanged') && nativeGpuKt.includes('sizePotentiallyStale'), 'NativeGpuPreviewView updates GL surface size safely on rotation');

  // 2) Clicking empty timeline space moves playhead immediately
  assert.ok(timelineSrc.includes('Math.hypot(e.clientX - bgDownX, e.clientY - bgDownY) <= 8') && timelineSrc.includes('seekFromPointer(e.clientX, false)'), 'Empty timeline tap seeks playhead');

  // 3) 3D optical zoom & hardware depth opaque occlusion (Native GL + WebGL)
  assert.ok(kfSrc.includes('GsapMotionEngine.evaluateTextCharState(') && rendererSrc.includes('_buildCharTextNativeAtlas'), 'GSAP text timing and native glyph atlas are wired');
  assert.ok(rendererSrc.includes('projMat[0] *= effZoom;') && rendererSrc.includes('uDepthDiscard'), '3D camera uses optical FOV zoom without distorting Render Cam and keeps uDepthDiscard');
  assert.ok(nativeGpuKt.includes('useDepth') && nativeGpuKt.includes('GLES20.glEnable(GLES20.GL_DEPTH_TEST)'), 'Native GL renderer enables depth testing in 3D scenes');

  const proj = createEmptyProject('Char3DTest', { width: 1080, height: 1920, fps: 30, durationSec: 4 });
  proj.camera.enabled = true;
  proj.camera.zoom = 1.6;
  const mediaItem = { id: 'm1', name: 'bg.mp4', type: 'video', width: 1000, height: 1000, fileName: 'bg.mp4', durationSec: 4 };
  const img = TimelineEngine.createMediaLayer(proj, mediaItem, 0);
  img.transform.z = 120;
  const txt = TimelineEngine.createTextLayer(proj, 0);
  txt.textProps.text = 'HALO DUNIA';
  txt.textAnimUnit = 'char';
  txt.transform.z = -120;
  KeyframeEngine.setKeyframe(txt, 'y', 0, 120, 'easeOut', [0.42, 0, 0.58, 1], { presetTag: 'in' });
  KeyframeEngine.setKeyframe(txt, 'y', 30, 0, 'easeOut', [0.42, 0, 0.58, 1], { presetTag: 'in' });
  KeyframeEngine.setKeyframe(txt, 'opacity', 0, 0, 'easeOut', [0.42, 0, 0.58, 1], { presetTag: 'in' });
  KeyframeEngine.setKeyframe(txt, 'opacity', 30, 1, 'easeOut', [0.42, 0, 0.58, 1], { presetTag: 'in' });
  TimelineEngine.addLayer(proj, txt);
  TimelineEngine.addLayer(proj, img);

  const mediaMap = new Map([['m1', mediaItem]]);
  const fake2d = {
    font: '',
    textBaseline: 'middle',
    textAlign: 'center',
    fillStyle: '#fff',
    strokeStyle: '#000',
    lineWidth: 1,
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    globalAlpha: 1,
    save: () => {},
    restore: () => {},
    clearRect: () => {},
    fillRect: () => {},
    fillText: () => {},
    strokeText: () => {},
    drawImage: () => {},
    translate: () => {},
    scale: () => {},
    measureText: (t) => ({ width: String(t || '').length * 24 || 16, actualBoundingBoxAscent: 24, actualBoundingBoxDescent: 8 })
  };
  const fakeCanvas = {
    width: 540,
    height: 960,
    style: {},
    getContext: (kind) => (kind === '2d' ? fake2d : null),
    getBoundingClientRect: () => ({ width: 540, height: 960 })
  };
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => fake2d })
  };
  try {
    const renderer = new RendererEngine(fakeCanvas, fakeCanvas);
    renderer.setViewport3DState({ enabled: true, tool: 'move', viewMode: 'scene', axisLock: 'free', sceneCam: { x: 0, y: 0, z: 520, rotX: -15, rotY: 25, rotZ: 0, zoom: 1.5 } });

    // Optical zoom scales projMat[0]/[5] without collapsing Render Cam Z depth
    const mats = renderer.computeCameraMatrices(proj, 10, false, true);
    assert.ok(mats.projMat[0] > 0 && mats.projMat[5] > 0);
    // Depth-ordered native scene in 3D Scene View
    const scene = renderer.buildNativeGpuScene(proj, 10, mediaMap, false, false, true, { fullNative: true, uploadedTokens: new Map() });
    assert.ok(scene && scene.scenePayload, 'Scene View remains active in Native GPU');
    assert.equal(scene.scenePayload.useDepth, true, '3D scene enables hardware depth occlusion');
    const layers = scene.scenePayload.layers;
    assert.equal(layers[0].id, img.id, 'Opaque media layer is rendered before translucent text layer for crisp depth occlusion');
    const charLayer = layers.find((l) => l.id === txt.id);
    assert.ok(charLayer && Array.isArray(charLayer.particles) && charLayer.particles.length > 0, 'Per-char text builds Native GPU glyph atlas particles');
    assert.equal(charLayer.particles[0].uvRect.length, 4);
    assert.equal(charLayer.particles[0].mvp.length, 16);

    // KeyframeEngine per-char state cache reuses LUT cleanly
    const animA = KeyframeEngine.getTextCharAnimationState(txt, 10, 9);
    const animB = KeyframeEngine.getTextCharAnimationState(txt, 10, 9);
    assert.ok(animA.active && animA.isAnimating);
    assert.equal(animA.getCharDelta(0).opMul, animB.getCharDelta(0).opMul);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('3D Scene View rigid Render Cam, world-anchored floor axes, expanded Environment spread, and smooth incremental gestures', () => {
  const proj = createEmptyProject('Scene3DRigidTest', { width: 1080, height: 1920, fps: 30, durationSec: 5 });
  proj.camera.enabled = true;
  proj.camera.x = 0;
  proj.camera.y = 0;
  proj.camera.z = 0;

  const mediaItem = { id: 'm1', name: 'clip.mp4', type: 'video', width: 1080, height: 1920, fileName: 'clip.mp4', durationSec: 5 };
  const layer = TimelineEngine.createMediaLayer(proj, mediaItem, 0);
  TimelineEngine.addLayer(proj, layer);
  const mediaMap = new Map([['m1', mediaItem]]);

  const draws = { strokes: [], fills: [], lineSegments: [] };
  let curMove = null;
  const fakeOctx = {
    save: () => {},
    restore: () => {},
    clearRect: () => {},
    beginPath: () => { curMove = null; },
    closePath: () => {},
    moveTo: (x, y) => { curMove = { x, y }; },
    lineTo: (x, y) => {
      if (curMove) {
        draws.lineSegments.push({ x0: curMove.x, y0: curMove.y, x1: x, y1: y, stroke: fakeOctx.strokeStyle });
      }
      curMove = { x, y };
    },
    arc: () => {},
    ellipse: () => {},
    strokeRect: () => {},
    fillRect: () => {},
    rect: () => {},
    stroke: () => { draws.strokes.push(fakeOctx.strokeStyle); },
    fill: () => { draws.fills.push(fakeOctx.fillStyle); },
    fillText: () => {},
    measureText: (t) => ({ width: String(t).length * 6 }),
    setLineDash: () => {},
    createRadialGradient: () => ({ addColorStop: () => {} }),
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    strokeStyle: '',
    fillStyle: ''
  };
  const fakeCanvas = {
    width: 540,
    height: 960,
    style: {},
    getContext: (kind) => (kind === '2d' ? fakeOctx : null),
    getBoundingClientRect: () => ({ width: 540, height: 960 })
  };

  const renderer = new RendererEngine(fakeCanvas, fakeCanvas);

  // 1) Scene View keeps undistorted 45-degree perspective projMat[0]/[5] across zooms & uses eyeDist = camDist / zoom
  renderer.setViewport3DState({
    enabled: true,
    tool: 'move',
    viewMode: 'scene',
    axisLock: 'free',
    sceneCam: { x: 0, y: 0, z: 520, rotX: -18, rotY: 28, rotZ: 0, zoom: 0.35 }
  });
  const mZoomOut = renderer.computeCameraMatrices(proj, 0, false, true);
  renderer.viewport3D.sceneCam.zoom = 2.4;
  const mZoomIn = renderer.computeCameraMatrices(proj, 0, false, true);
  assert.ok(Math.abs(mZoomOut.projMat[0] - mZoomIn.projMat[0]) < 1e-5, 'Scene View projMat[0] stays undistorted 45° FOV across zoom');
  assert.ok(Math.abs(mZoomOut.projMat[5] - mZoomIn.projMat[5]) < 1e-5, 'Scene View projMat[5] stays undistorted 45° FOV across zoom');
  assert.ok(Math.abs(mZoomOut.eyeDist - mZoomOut.camDist / 0.35) < 1e-2, 'Scene View dollies eye distance cleanly when zooming out');
  assert.ok(Math.abs(mZoomIn.eyeDist - mZoomIn.camDist / 2.4) < 1e-2, 'Scene View dollies eye distance cleanly when zooming in');

  // Native GPU scene uses the exact same undistorted Scene View projection
  const nativeScene = renderer.buildNativeGpuScene(proj, 0, mediaMap, false, false, true, { fullNative: true, uploadedTokens: new Map() });
  const expectedMvp = Mat4.multiply(mZoomIn.pvMat, Mat4.scale(Mat4.identity(), layer.width, layer.height, 1));
  assert.ok(
    Math.abs(nativeScene.scenePayload.layers[0].mvp[0] - expectedMvp[0]) < 1e-2 &&
    Math.abs(nativeScene.scenePayload.layers[0].mvp[14] - expectedMvp[14]) < 1e-2,
    'Native GPU Scene View MVP matches undistorted computeCameraMatrices'
  );

  // Camera View keeps optical FOV zoom (projMat[0] *= zoom) for WYSIWYG parity
  renderer.setViewport3DState({
    enabled: true,
    tool: 'camera',
    viewMode: 'camera',
    axisLock: 'free',
    sceneCam: { x: 0, y: 0, z: 520, rotX: -18, rotY: 28, rotZ: 0, zoom: 0.35 }
  });
  proj.camera.zoom = 2.0;
  const mCamView = renderer.computeCameraMatrices(proj, 0, false, true);
  assert.ok(Math.abs(mCamView.projMat[0] / mZoomIn.projMat[0] - 2.0) < 1e-4, 'Camera View preserves optical FOV zoom');
  proj.camera.zoom = 1.0;

  // 2) Backface-culled 3D Render Cam & world-anchored Red/Blue floor axes across front/back orbit + pan
  renderer.setViewport3DState({
    enabled: true,
    tool: 'move',
    viewMode: 'scene',
    axisLock: 'free',
    sceneCam: { x: 180, y: 0, z: 600, rotX: -15, rotY: 25, rotZ: 0, zoom: 0.74 }
  });
  draws.fills.length = 0;
  draws.lineSegments.length = 0;
  renderer.drawOverlay(proj, 0, null, false);
  assert.ok(draws.fills.some((f) => String(f).includes('30, 41, 59')), 'Rear Render Cam body face visible when looking from behind Render Cam');
  assert.ok(draws.fills.some((f) => String(f).includes('#EF4444')), 'Rear REC light visible from behind Render Cam');
  assert.ok(!draws.fills.some((f) => String(f).includes('56, 189, 248')), 'Front lens glass ring culled when viewing from behind');

  // Verify world-anchored Red X (y=floorY, z=0) & Blue Z (x=0, y=floorY) pass through projected (0, floorY, 0) even when panned far away
  const floorY = -proj.height * 0.45;
  const pFloorOrigin = renderer.projectMatPoint(
    renderer.computeCameraMatrices(proj, 0, false, true).pvMat,
    0, floorY, 0, fakeCanvas.width, fakeCanvas.height
  );
  const redSegs = draws.lineSegments.filter((s) => String(s.stroke).includes('255, 82, 82'));
  const blueSegs = draws.lineSegments.filter((s) => String(s.stroke).includes('79, 139, 255'));
  assert.equal(redSegs.length, 1, 'Red X floor axis draws as a single unbroken 4D-clipped line');
  assert.equal(blueSegs.length, 1, 'Blue Z floor axis draws as a single unbroken 4D-clipped line');
  const distPointToSeg = (px, py, s) => {
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    return Math.abs(dy * px - dx * py + s.x1 * s.y0 - s.y1 * s.x0) / Math.max(1e-6, Math.hypot(dx, dy));
  };
  assert.ok(distPointToSeg(pFloorOrigin.x, pFloorOrigin.y, redSegs[0]) < 1.5, 'Red X floor axis stays strictly anchored at world Z=0');
  assert.ok(distPointToSeg(pFloorOrigin.x, pFloorOrigin.y, blueSegs[0]) < 1.5, 'Blue Z floor axis stays strictly anchored at world X=0');

  // Orbit around to FRONT of Render Cam -> front lens visible & rear LCD/REC back-face culled
  renderer.viewport3D.sceneCam = { x: 0, y: 0, z: -2600, rotX: 12, rotY: 180, rotZ: 0, zoom: 0.74 };
  draws.fills.length = 0;
  renderer.drawOverlay(proj, 0, null, false);
  assert.ok(draws.fills.some((f) => String(f).includes('15, 23, 42')), 'Front lens glass visible when orbiting in front of Render Cam');
  assert.ok(!draws.fills.some((f) => String(f).includes('#EF4444')), 'Rear REC light culled when looking from front of Render Cam');

  // 3) Environment 3D spread covers >= 1/2 of the 3D world while preserving celestial count === 1
  const defSpread = computeDefaultEnvSpread(1080, 1920, false);
  assert.ok(defSpread.spreadX >= 6800 && defSpread.spreadZ >= 7200, 'Default environment spread covers broad 3D world volume');
  const snowEnv = TimelineEngine.createEnvironmentLayer(proj, 'snow', 0);
  const moonEnv = TimelineEngine.createEnvironmentLayer(proj, 'moon', 0);
  assert.ok(snowEnv.envProps.spreadX >= 6800 && snowEnv.envProps.spreadZ >= 7200);
  assert.equal(moonEnv.envProps.count, 1, 'Celestial preset keeps count=1');

  // 4) Panels & smooth gesture math wiring checks
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const appSrc = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  assert.ok(panelsSrc.includes('computeDefaultEnvSpread') && panelsSrc.includes('min="30" max="300"'));
  assert.ok(appSrc.includes('prevMidX') && appSrc.includes('prevMidY') && appSrc.includes('orbitAnchorX'));
  assert.ok(!appSrc.includes('const depthRatio = Math.max(0.28'), 'Broken camDist-origCam.z pan factor removed');
});

test('Scene View Environment particles, 3D Camera playback optimization, non-black filmstrips, native point tracking, and A/V sync clock', () => {
  // 1) Scene View Environment particles stay visible inside Scene View with broad 3D spread
  const proj = createEmptyProject('All5FixesTest', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  proj.camera.enabled = true;
  const env = TimelineEngine.createEnvironmentLayer(proj, 'spheres', 0);
  TimelineEngine.addLayer(proj, env);
  const mkCanvas = () => ({ width: 540, height: 960, style: {}, getContext: () => ({ clearRect() {}, save() {}, restore() {}, setTransform() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 20 }), setLineDash() {}, createRadialGradient: () => ({ addColorStop() {} }) }), getBoundingClientRect: () => ({ width: 540, height: 960 }) });
  const r = new RendererEngine(mkCanvas(), mkCanvas());
  r.setViewport3DState({ enabled: true, tool: 'move', viewMode: 'scene', axisLock: 'free', sceneCam: { x: 0, y: 0, z: 520, rotX: -15, rotY: 25, rotZ: 0, zoom: 0.74 } });
  const { viewMat, projMat, camDist, nearPlane } = r.computeCameraMatrices(proj, 15, false, true);
  const parts = r._buildEnvParticleMvps(env, 15, 30, proj, viewMat, projMat, false, null, env.transform, { dx: 0, dy: 0, rotDelta: 0, scaleMul: 1 }, { isSceneView: true, camDist, nearPlane });
  assert.ok(parts.length > 0, 'Environment particles render non-empty MVPs in 3D Scene View');

  // 2) AudioEngine.getAudiblePlaybackFrame computes timeline frame accurately from Native clock + WebAudio clock
  const ae = new AudioEngine();
  const vidLayer = TimelineEngine.createMediaLayer(proj, { id: 'mv_1', name: '100mb.mp4', type: 'video', width: 1080, height: 1920, durationMs: 6000 }, 30);
  vidLayer.startFrame = 30;
  vidLayer.endFrame = 210;
  vidLayer.mediaOffsetFrames = 15; // 0.5s source offset
  vidLayer.speed = 2.0;
  TimelineEngine.addLayer(proj, vidLayer);

  const prevWin = globalThis.window;
  try {
    ae.nativeTracks = [{ layerId: vidLayer.id }];
    globalThis.window = {
      AndroidBridge: {
        // 1.5s source elapsed => 1.0s past 0.5s offset => at 2x speed, 0.5s timeline = 15 frames past startFrame 30 => frame 45
        getNativeAudioClockJson: () => JSON.stringify({ playing: true, tracks: [{ layerId: vidLayer.id, srcSec: 1.5, speed: 2.0 }] })
      }
    };
    const fNative = ae.getAudiblePlaybackFrame(proj, 40);
    assert.ok(fNative !== null && Math.abs(fNative - 45) < 0.01, `Expected native clock frame 45, got ${fNative}`);
  } finally {
    globalThis.window = prevWin;
  }

  // WebAudio clock fallback
  ae.nativeTracks = [];
  ae.ctx = { state: 'running', currentTime: 10.55, outputLatency: 0.05 };
  ae.activeSources = [{ layerId: vidLayer.id, startFrame: 30, endFrame: 210, ctxStartAt: 10.0 }];
  const fWeb = ae.getAudiblePlaybackFrame(proj, 42);
  assert.ok(fWeb !== null && Math.abs(fWeb - 45) < 0.05, `Expected WebAudio clock frame 45, got ${fWeb}`);

  // 3) Source wiring checks across Kotlin & JS modules
  const nativePreviewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const storageKt = fs.readFileSync('app/src/main/java/com/example/MediaStorageHelper.kt', 'utf8');
  const visionKt = fs.readFileSync('app/src/main/java/com/example/NativeVisionAlgorithms.kt', 'utf8');
  const analyzerKt = fs.readFileSync('app/src/main/java/com/example/NativeVideoAnalyzer.kt', 'utf8');
  const audioKt = fs.readFileSync('app/src/main/java/com/example/NativeAudioPreviewPlayer.kt', 'utf8');
  const trackerJs = fs.readFileSync('app/src/main/assets/www/js/engine/trackerEngine.js', 'utf8');
  const timelineViewJs = fs.readFileSync('app/src/main/assets/www/js/ui/timelineView.js', 'utf8');
  const rendererJs = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  assert.ok(nativePreviewKt.includes('getTextureEpoch') && mainKt.includes('getNativeTextureEpoch'));
  assert.ok(rendererJs.includes("viewMode === 'scene'") && rendererJs.includes('offloadBackground'));
  assert.ok(storageKt.includes('extractRepresentativeVideoFrame') && storageKt.includes('extractVideoFilmstrip'));
  assert.ok(mainKt.includes('extractVideoFilmstripAsync') && timelineViewJs.includes('requestVideoFilmstrip'));
  assert.ok(visionKt.includes('trackPointOverFrames') && analyzerKt.includes('startPointTrackJob'));
  assert.ok(mainKt.includes('startNativePointTrackAnalysis') && trackerJs.includes('_tryTrackPointNative'));
  assert.ok(audioKt.includes('getClockJson') && mainKt.includes('getNativeAudioClockJson'));
  assert.ok(appJs.includes('getAudiblePlaybackFrame') && appJs.includes('getNativeTextureEpoch'));
});

test('Microsoft Word 4-button text alignment (left/center/right/justify) UI and justify canvas layout', () => {
  const panelsSrc = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const css = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');

  assert.ok(!panelsSrc.includes('id="tkfAlignSelect"'), 'Legacy 3-option select dropdown should be replaced');
  for (const mode of ['left', 'center', 'right', 'justify']) {
    assert.ok(panelsSrc.includes(`data-tkf-align="${mode}"`), `Missing MS Word align button for ${mode}`);
  }
  assert.ok(css.includes('.mf-word-align-group') && css.includes('.mf-word-align-btn.active'));

  const mkCanvas = () => ({
    width: 1080,
    height: 1920,
    style: {},
    getContext: () => ({
      font: '700 40px sans-serif',
      textAlign: 'left',
      textBaseline: 'middle',
      measureText: (txt) => ({ width: String(txt || '').length * 10 }),
      clearRect() {},
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      fillText() {},
      strokeText() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      fill() {}
    })
  });
  const renderer = new RendererEngine(mkCanvas(), mkCanvas());
  const mockCtx = {
    textAlign: 'left',
    drawn: [],
    measureText: (s) => ({ width: String(s || '').length * 10 }),
    fillText(ch, x) { this.drawn.push({ ch, x }); },
    strokeText() {}
  };
  const lines = ['SATU DUA TIGA', 'AKHIR'];
  // 'SATU DUA TIGA' has natural width 13 * 10 = 130px and 2 spaces.
  // In a justifyW = 230px box, extraWordGap should be (230 - 130) / 2 = 50px per space.
  const jLine0 = renderer._getJustifyLineInfo(mockCtx, lines, 0, 230, 0, 0);
  assert.equal(jLine0.isJustified, true);
  assert.equal(jLine0.extraWordGap, 50);

  const jLine1 = renderer._getJustifyLineInfo(mockCtx, lines, 1, 230, 0, 0);
  assert.equal(jLine1.isJustified, false);
  assert.equal(jLine1.extraWordGap, 0);

  renderer._drawLineWithSpacing(mockCtx, jLine0.line, 0, 0, 'justify', 0, false, 0, jLine0.extraWordGap);
  const firstChar = mockCtx.drawn[0];
  const lastChar = mockCtx.drawn[mockCtx.drawn.length - 1];
  assert.equal(firstChar.x, 0, 'First glyph must align flush left');
  assert.equal(lastChar.x + 10, 230, 'Last glyph right edge must align flush with justifyW');
});

test('Environment 3D continuous density/spread, zero-pop smoothstep boundaries, 2x2 snow atlas, and native particle delta', () => {
  const proj = createEmptyProject('SnowEnvQualityTest', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const snow = TimelineEngine.createEnvironmentLayer(proj, 'snow', 0);
  snow.envProps.count = 60;
  snow.envProps.density = 1.0;
  TimelineEngine.addLayer(proj, snow);

  // 1) Raising Kerapatan scales active population continuously without shrinking spatial bounds or teleporting existing particles
  const pBase = TimelineEngine.evaluateEnvironmentParticles(snow, 0.25, 1080, 1920);
  const snowDense = structuredClone(snow);
  snowDense.envProps.density = 2.0;
  const pDense = TimelineEngine.evaluateEnvironmentParticles(snowDense, 0.25, 1080, 1920);
  assert.equal(pDense.length, pBase.length * 2, 'Raising Kerapatan 2x doubles active particle count instead of compressing box');
  assert.equal(pDense[0].x, pBase[0].x, 'Existing particle 0 X coordinate must not teleport when density rises');
  assert.equal(pDense[0].z, pBase[0].z, 'Existing particle 0 Z coordinate must not teleport when density rises');

  // Expanding Luas Area 3D expands spatial span AND grows active particle count proportionally to maintain uniform density
  const snowWide = structuredClone(snow);
  snowWide.envProps.spreadX *= 2;
  snowWide.envProps.spreadY *= 2;
  snowWide.envProps.spreadZ *= 2;
  const pWide = TimelineEngine.evaluateEnvironmentParticles(snowWide, 0.25, 1080, 1920);
  assert.ok(pWide.length > pBase.length * 2, 'Expanding 3D world volume expands active particle population continuously');
  const maxAbsXBase = Math.max(...pBase.map((pt) => Math.abs(pt.x)));
  const maxAbsXWide = Math.max(...pWide.map((pt) => Math.abs(pt.x)));
  assert.ok(maxAbsXWide > maxAbsXBase * 1.5, 'Spatial distribution expands across enlarged 3D area');

  // 2) Zero-pop cubic smoothstep fades near-boundary particles down below legacy 0.18 floor cleanly
  const snowEdge = structuredClone(snow);
  snowEdge.envProps.count = 180;
  snowEdge.envProps.speed = 240;
  const pEdge = TimelineEngine.evaluateEnvironmentParticles(snowEdge, 1.4, 1080, 1920);
  const edgeFadeMins = pEdge.map((pt) => pt.alpha).filter((a) => a > 0 && a < 0.16);
  assert.ok(edgeFadeMins.length > 0, 'Wrap-boundary particles smoothly decay below legacy 0.18 floor to prevent popping');

  // 3) 2x2 volumetric snow atlas & _buildEnvParticleMvps emit all 4 uvRect quadrants and foreshortening
  const mkCtx2d = () => ({
    clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
    fillRect() {}, strokeRect() {}, clip() {}, roundRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} })
  });
  const mkCanvas = (w = 256, h = 256) => ({
    width: w,
    height: h,
    style: {},
    getContext: () => mkCtx2d(),
    getBoundingClientRect: () => ({ width: 540, height: 960 })
  });
  const prevDoc = globalThis.document;
  try {
    globalThis.document = { createElement: () => mkCanvas(256, 256) };
    const r = new RendererEngine(mkCanvas(540, 960), mkCanvas(540, 960));
    const sprite = r.getEnvironmentSpriteCanvas(snow.envProps);
    assert.ok(sprite && sprite.width === 256 && sprite.height === 256, 'Snow uses 256x256 2x2 padded atlas');

    // Camera enabled (3D) + Scene View smoothstep near-plane fade
    proj.camera.enabled = true;
    const { viewMat, projMat, camDist, nearPlane } = r.computeCameraMatrices(proj, 10, false, true);
    const mvps = r._buildEnvParticleMvps(
      snow, 10, 30, proj, viewMat, projMat, false, null, snow.transform,
      { dx: 0, dy: 0, rotDelta: 0, scaleMul: 1 },
      { isSceneView: true, camDist, nearPlane }
    );
    const uvCells = new Set(mvps.map((m) => (m.uvRect ? `${m.uvRect[0]},${m.uvRect[1]}` : 'none')));
    assert.equal(uvCells.size, 4, 'All 4 snow atlas quadrants are emitted');

    // Native Scene + Hybrid Static Binary Particle Delta path after 3D -> 2D exit
    r.setViewport3DState({ enabled: false, viewMode: 'camera', axisLock: 'free', tool: 'move', sceneCam: null });
    proj.camera.enabled = false;
    const uploaded = new Map([[`${snow.id}__env`, `snow_${snow.envProps.color || ''}_${snow.envProps.color2 || ''}_0_v2`]]);
    const sceneRes = r.buildNativeGpuScene(proj, 0, new Map(), true, true, true, {
      fullNative: true,
      uploadedTokens: uploaded
    });
    assert.ok(sceneRes.fullNative && sceneRes.scenePayload.layers.length === 1);
    assert.ok(r.isNativeStaticSceneActive() && r._nativeStaticScene?.hasEnv === true, 'Environment layer enables binary particle delta mode');
    assert.equal(r.buildNativeTimeDelta(proj, 1, new Map(), true, true), null, 'Time-only delta is bypassed when env particle delta is needed');
    const pDelta = r.buildNativeParticleTimeDelta(proj, 1, new Map(), true, true);
    assert.ok(pDelta && pDelta.batchHeaderJson && pDelta.packedFloatsBase64.length > 16, 'Builds packed binary particle delta payload');
  } finally {
    globalThis.document = prevDoc;
  }

  // 4) Native VSync deadlock guard & startup clock anchor wiring checks
  const nativePreviewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  assert.ok(nativePreviewKt.includes('vsyncScheduledUptimeMs') && nativePreviewKt.includes('updateParticleBatchesAndTimes'));
  assert.ok(mainKt.includes('fun updateNativeParticleFrame'));
  assert.ok(appJs.includes('updateNativeParticleFrame') && appJs.includes('const readyMs = performance.now();'));
});

test('Environment 3D continuous density/spread, zero-pop smoothstep boundaries, 2x2 snow atlas, and native particle delta', () => {
  const proj = createEmptyProject('SnowEnvQualityTest', { width: 1080, height: 1920, fps: 30, durationSec: 10 });
  const snow = TimelineEngine.createEnvironmentLayer(proj, 'snow', 0);
  snow.envProps.count = 60;
  snow.envProps.density = 1.0;
  TimelineEngine.addLayer(proj, snow);

  // 1) Raising Kerapatan scales active population continuously without shrinking spatial bounds or teleporting existing particles
  const pBase = TimelineEngine.evaluateEnvironmentParticles(snow, 0.25, 1080, 1920);
  const snowDense = structuredClone(snow);
  snowDense.envProps.density = 2.0;
  const pDense = TimelineEngine.evaluateEnvironmentParticles(snowDense, 0.25, 1080, 1920);
  assert.equal(pDense.length, pBase.length * 2, 'Raising Kerapatan 2x doubles active particle count instead of compressing box');
  assert.equal(pDense[0].x, pBase[0].x, 'Existing particle 0 X coordinate must not teleport when density rises');
  assert.equal(pDense[0].z, pBase[0].z, 'Existing particle 0 Z coordinate must not teleport when density rises');

  // Expanding Luas Area 3D expands spatial span AND grows active particle count proportionally to maintain uniform density
  const snowWide = structuredClone(snow);
  snowWide.envProps.spreadX *= 2;
  snowWide.envProps.spreadY *= 2;
  snowWide.envProps.spreadZ *= 2;
  const pWide = TimelineEngine.evaluateEnvironmentParticles(snowWide, 0.25, 1080, 1920);
  assert.ok(pWide.length > pBase.length * 2, 'Expanding 3D world volume expands active particle population continuously');
  const maxAbsXBase = Math.max(...pBase.map((pt) => Math.abs(pt.x)));
  const maxAbsXWide = Math.max(...pWide.map((pt) => Math.abs(pt.x)));
  assert.ok(maxAbsXWide > maxAbsXBase * 1.5, 'Spatial distribution expands across enlarged 3D area');

  // 2) Zero-pop cubic smoothstep fades near-boundary particles down below legacy 0.18 floor cleanly
  const snowEdge = structuredClone(snow);
  snowEdge.envProps.count = 180;
  snowEdge.envProps.speed = 240;
  const pEdge = TimelineEngine.evaluateEnvironmentParticles(snowEdge, 1.4, 1080, 1920);
  const edgeFadeMins = pEdge.map((pt) => pt.alpha).filter((a) => a > 0 && a < 0.16);
  assert.ok(edgeFadeMins.length > 0, 'Wrap-boundary particles smoothly decay below legacy 0.18 floor to prevent popping');

  // 3) 2x2 volumetric snow atlas & _buildEnvParticleMvps emit all 4 uvRect quadrants and foreshortening
  const mkCtx2d = () => ({
    clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
    fillRect() {}, strokeRect() {}, clip() {}, roundRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} })
  });
  const mkCanvas = (w = 256, h = 256) => ({
    width: w,
    height: h,
    style: {},
    getContext: () => mkCtx2d(),
    getBoundingClientRect: () => ({ width: 540, height: 960 })
  });
  const prevDoc = globalThis.document;
  try {
    globalThis.document = { createElement: () => mkCanvas(256, 256) };
    const r = new RendererEngine(mkCanvas(540, 960), mkCanvas(540, 960));
    const sprite = r.getEnvironmentSpriteCanvas(snow.envProps);
    assert.ok(sprite && sprite.width === 256 && sprite.height === 256, 'Snow uses 256x256 2x2 padded atlas');

    // Camera enabled (3D) + Scene View smoothstep near-plane fade
    proj.camera.enabled = true;
    const { viewMat, projMat, camDist, nearPlane } = r.computeCameraMatrices(proj, 10, false, true);
    const mvps = r._buildEnvParticleMvps(
      snow, 10, 30, proj, viewMat, projMat, false, null, snow.transform,
      { dx: 0, dy: 0, rotDelta: 0, scaleMul: 1 },
      { isSceneView: true, camDist, nearPlane }
    );
    const uvCells = new Set(mvps.map((m) => (m.uvRect ? `${m.uvRect[0]},${m.uvRect[1]}` : 'none')));
    assert.equal(uvCells.size, 4, 'All 4 snow atlas quadrants are emitted');

    // Native Scene + Hybrid Static Binary Particle Delta path after 3D -> 2D exit
    r.setViewport3DState({ enabled: false, viewMode: 'camera', axisLock: 'free', tool: 'move', sceneCam: null });
    proj.camera.enabled = false;
    const uploaded = new Map([[`${snow.id}__env`, `snow_${snow.envProps.color || ''}_${snow.envProps.color2 || ''}_0_v2`]]);
    const sceneRes = r.buildNativeGpuScene(proj, 0, new Map(), true, true, true, {
      fullNative: true,
      uploadedTokens: uploaded
    });
    assert.ok(sceneRes.fullNative && sceneRes.scenePayload.layers.length === 1);
    assert.ok(r.isNativeStaticSceneActive() && r._nativeStaticScene?.hasEnv === true, 'Environment layer enables binary particle delta mode');
    assert.equal(r.buildNativeTimeDelta(proj, 1, new Map(), true, true), null, 'Time-only delta is bypassed when env particle delta is needed');
    const pDelta = r.buildNativeParticleTimeDelta(proj, 1, new Map(), true, true);
    assert.ok(pDelta && pDelta.batchHeaderJson && pDelta.packedFloatsBase64.length > 16, 'Builds packed binary particle delta payload');
  } finally {
    globalThis.document = prevDoc;
  }

  // 4) Native VSync deadlock guard & startup clock anchor wiring checks
  const nativePreviewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const mainKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  assert.ok(nativePreviewKt.includes('vsyncScheduledUptimeMs') && nativePreviewKt.includes('updateParticleBatchesAndTimes'));
  assert.ok(mainKt.includes('fun updateNativeParticleFrame'));
  assert.ok(appJs.includes('updateNativeParticleFrame') && appJs.includes('const readyMs = performance.now();'));
});

test('GSAP Motion Engine & Three.js 3D World offline bundles, deterministic layer/sticker/shape/text animations, and 3D camera matrices', () => {
  // 1) Offline vendor assets & editor wiring
  for (const relPath of [
    'app/src/main/assets/www/vendor/gsap/gsap-core.js',
    'app/src/main/assets/www/vendor/gsap/CustomEase.js',
    'app/src/main/assets/www/vendor/gsap/utils/paths.js',
    'app/src/main/assets/www/js/engine/gsapEngine.js',
    'app/src/main/assets/www/vendor/three/three.core.js',
    'app/src/main/assets/www/vendor/three/three.module.js'
  ]) {
    assert.ok(fs.existsSync(relPath), `Missing bundled offline library file: ${relPath}`);
  }
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  assert.ok(editorHtml.includes('./js/engine/gsapEngine.js'));
  assert.ok(fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8').includes("from './engine/threeWorldEngine.js'"));

  // 2) GSAP curves & CustomEase deterministic scrubbing across Text, Image, Video, Shape, and Sticker layers
  assert.equal(typeof GsapMotionEngine.gsap?.timeline, 'function');
  assert.equal(GsapMotionEngine.evalEase('linear', 0.5), 0.5);
  const bezMid = GsapMotionEngine.evalEase('cubicBezier', 0.5, [0.34, 1.48, 0.62, 1.0]);
  assert.ok(Number.isFinite(bezMid) && bezMid > 0.5, 'CustomEase cubicBezier overshoot curve evaluates cleanly');

  const proj = createEmptyProject('GsapThreeIntegration', { width: 1080, height: 1920, fps: 30, durationSec: 4 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  textLayer.endFrame = 120;
  textLayer.textAnimUnit = 'char';
  KeyframeEngine.applyPreset(textLayer, 'textPopBounce', proj.width, proj.height, 24);
  KeyframeEngine.applyPreset(textLayer, 'textFadeDown', proj.width, proj.height, 24);

  const shapeLayer = TimelineEngine.createShapeLayer(proj, 'rect', 0);
  shapeLayer.endFrame = 90;
  KeyframeEngine.applyPreset(shapeLayer, 'bounceIn', proj.width, proj.height, 24);

  const stickerItem = { id: 'stk_1', name: 'Stiker Api', type: 'image', width: 512, height: 512 };
  const stickerLayer = TimelineEngine.createMediaLayer(proj, stickerItem, 0);
  stickerLayer.isSticker = true;
  stickerLayer.endFrame = 90;
  KeyframeEngine.applyPreset(stickerLayer, 'popUp', proj.width, proj.height, 24);

  const vidItem = { id: 'vid_1', name: 'clip.mp4', type: 'video', width: 1080, height: 1920, durationMs: 3000 };
  const vidLayer = TimelineEngine.createMediaLayer(proj, vidItem, 0);
  vidLayer.endFrame = 90;
  KeyframeEngine.applyPreset(vidLayer, 'slideInLeft', proj.width, proj.height, 20);

  // Seek backward and forward deterministically via GSAP paused timelines
  const sMid = KeyframeEngine.getTransformAtFrame(shapeLayer, 12);
  const sEnd = KeyframeEngine.getTransformAtFrame(shapeLayer, 24);
  const sMidAgain = KeyframeEngine.getTransformAtFrame(shapeLayer, 12);
  assert.ok(Math.abs(sMid.scaleX - sMidAgain.scaleX) < 1e-6, 'GSAP shape timeline seek is deterministic');
  assert.ok(Math.abs(sEnd.scaleX - 1) < 1e-4, 'GSAP shape bounceIn settles at scale 1');

  const stMid = KeyframeEngine.getTransformAtFrame(stickerLayer, 12);
  assert.ok(stMid.scaleX > 0.2, 'GSAP sticker animation progresses smoothly');
  const vStart = KeyframeEngine.getTransformAtFrame(vidLayer, 0);
  const vEnd = KeyframeEngine.getTransformAtFrame(vidLayer, 20);
  assert.ok(vStart.x < vEnd.x && Math.abs(vEnd.x) < 1e-4, 'GSAP video slideInLeft arrives smoothly');

  const chIn = KeyframeEngine.getTextCharAnimationState(textLayer, 8, 8);
  assert.ok(chIn && chIn.isAnimating);
  const ch0 = chIn.getCharDelta(0);
  const ch7 = chIn.getCharDelta(7);
  assert.ok(ch0.opMul >= ch7.opMul - 1e-3, 'GSAP per-char stagger leads with first character');

  // 3) Three.js 3D World projection & Render Cam matrix math
  const world = new ThreeWorldEngine();
  assert.ok(world.THREE && Number(world.THREE.REVISION) >= 180, 'Three.js r180+ loaded cleanly');
  const sceneMats = world.computeCameraMatrices(
    proj,
    { enabled: true, x: 120, y: -40, z: 480, rotX: -15, rotY: 28, rotZ: 0, zoom: 0.74 },
    false,
    true
  );
  assert.equal(sceneMats.projMat.length, 16);
  assert.equal(sceneMats.viewMat.length, 16);
  assert.equal(sceneMats.pvMat.length, 16);
  assert.ok(sceneMats.pvMat.every((v) => Number.isFinite(v)), 'Three.js pvMat has finite entries');

  const rcMat = world.buildRenderCamWorldMatrix({ x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0, zoom: 1 });
  assert.equal(rcMat.length, 16);
  assert.equal(rcMat[15], 1);
  const pOrigin = SharedThreeWorld.projectWorldPoint(sceneMats.pvMat, 0, 0, 0, 540, 960);
  assert.ok(pOrigin && Number.isFinite(pOrigin.x) && Number.isFinite(pOrigin.y), 'Three.js world projection projects origin cleanly');
});

test('GSAP Beat Sync, Multi-Unit Text (word/line/wave), Multi-Stage Sequences, and Editor UI Motion', () => {
  const proj = createEmptyProject('GsapAdvancedTest', { width: 1080, height: 1920, fps: 30, durationSec: 5 });
  proj.beatMarkers = [0, 15, 30, 45, 60];

  // 1) Beat Sync evaluation across modes + RendererEngine.computeTransitionState integration (without layer.transitions)
  const beatLayer = TimelineEngine.createShapeLayer(proj, 'circle', 0);
  beatLayer.endFrame = 120;
  beatLayer.transitions = null;
  beatLayer.beatSync = { enabled: true, mode: 'pulse', intensity: 1.0, decayFrames: 10, triggerEvery: 1 };

  const pulseAtBeat = GsapMotionEngine.evaluateBeatSyncAtFrame(beatLayer, 15, proj.beatMarkers, proj.fps);
  const pulseDecayed = GsapMotionEngine.evaluateBeatSyncAtFrame(beatLayer, 28, proj.beatMarkers, proj.fps);
  assert.equal(pulseAtBeat.active, true);
  assert.ok(pulseAtBeat.scaleMul > 1.1, 'Beat Sync pulse kicks scale on exact beat frame');
  assert.equal(pulseDecayed.active, false, 'Beat Sync pulse decays completely after decayFrames');

  beatLayer.beatSync = { enabled: true, mode: 'swing', intensity: 0.9, decayFrames: 10, triggerEvery: 2 };
  const swingBeat0 = GsapMotionEngine.evaluateBeatSyncAtFrame(beatLayer, 0, proj.beatMarkers, proj.fps);
  const swingSkipped = GsapMotionEngine.evaluateBeatSyncAtFrame(beatLayer, 15, proj.beatMarkers, proj.fps);
  const swingBeat2 = GsapMotionEngine.evaluateBeatSyncAtFrame(beatLayer, 30, proj.beatMarkers, proj.fps);
  assert.equal(swingBeat0.active, true);
  assert.equal(swingSkipped.active, false, 'triggerEvery=2 skips odd beat indices');
  assert.equal(swingBeat2.active, true);
  assert.ok(swingBeat0.rotDelta * swingBeat2.rotDelta < 0, 'Beat Sync swing alternates direction across triggered beats');

  beatLayer.beatSync = { enabled: true, mode: 'combo', intensity: 0.85, decayFrames: 12, triggerEvery: 1 };
  const trState = RendererEngine.prototype.computeTransitionState.call(
    { _activeProjectRef: proj },
    beatLayer,
    30,
    proj.width,
    proj.height,
    proj
  );
  assert.ok(trState.scaleMul > 1.05 && trState.dy < 0 && trState.brightDelta > 0, 'computeTransitionState applies Beat Sync even when layer.transitions is null');

  // 2) Text Multi-Unit Layout & Staggered / Wave Evaluation ('word', 'line', 'wave')
  const unitLayout = RendererEngine.prototype._extractTextUnitLayout(['Halo Dunia', 'GSAP Keren']);
  assert.equal(unitLayout.charCount, 18);
  assert.equal(unitLayout.wordCount, 4);
  assert.equal(unitLayout.lineCount, 2);
  assert.deepEqual(unitLayout.glyphToWord.slice(0, 6), [0, 0, 0, 0, 1, 1]);
  assert.equal(unitLayout.glyphToLine[0], 0);
  assert.equal(unitLayout.glyphToLine[unitLayout.glyphToLine.length - 1], 1);

  const wordText = TimelineEngine.createTextLayer(proj, 0);
  wordText.endFrame = 120;
  wordText.textProps.text = 'Halo Dunia\nGSAP Keren';
  wordText.textAnimUnit = 'word';
  KeyframeEngine.applyPreset(wordText, 'textSlideUpFade', proj.width, proj.height, 24);
  const wordState = KeyframeEngine.getTextCharAnimationState(wordText, 6, unitLayout, proj.fps);
  assert.ok(wordState && wordState.isAnimating);
  const w0c0 = wordState.getCharDelta(0);
  const w0c1 = wordState.getCharDelta(1);
  const w3c0 = wordState.getCharDelta(14);
  assert.ok(Math.abs(w0c0.dy - w0c1.dy) < 1e-6 && Math.abs(w0c0.opMul - w0c1.opMul) < 1e-6, 'Characters in same word share identical GSAP stagger delta');
  assert.ok(Math.abs(w0c0.dy - w3c0.dy) > 0.5 || w0c0.opMul > w3c0.opMul, 'Different words stagger cleanly across timeline');

  wordText.textAnimUnit = 'line';
  const lineState = KeyframeEngine.getTextCharAnimationState(wordText, 8, unitLayout, proj.fps);
  assert.ok(lineState && lineState.isAnimating);
  const line0A = lineState.getCharDelta(0);
  const line0B = lineState.getCharDelta(7);
  const line1A = lineState.getCharDelta(10);
  assert.ok(Math.abs(line0A.dy - line0B.dy) < 1e-6, 'Characters on same line move together under line mode');
  assert.ok(line0A.dy !== line1A.dy || line0A.opMul !== line1A.opMul, 'Line 1 lags behind Line 0 under line mode');

  const waveText = TimelineEngine.createTextLayer(proj, 0);
  waveText.endFrame = 120;
  waveText.textAnimUnit = 'wave';
  // Deliberately leave keyframes empty to ensure wave mode animates standalone
  const waveAt10 = KeyframeEngine.getTextCharAnimationState(waveText, 10, unitLayout, proj.fps);
  const waveAt16 = KeyframeEngine.getTextCharAnimationState(waveText, 16, unitLayout, proj.fps);
  assert.ok(waveAt10 && waveAt10.isAnimating, 'Wave mode is active even without preset keyframes');
  const g0 = waveAt10.getCharDelta(0);
  const g3 = waveAt10.getCharDelta(3);
  const g0Later = waveAt16.getCharDelta(0);
  assert.ok(Math.abs(g0.dy - g3.dy) > 0.5, 'Wave mode produces distinct glyph phases');
  assert.ok(Math.abs(g0.dy - g0Later.dy) > 0.5, 'Wave mode progresses smoothly over frames');

  // 3) Multi-Stage Sequence Presets (Text & Visual layers)
  const seqVisual = TimelineEngine.createShapeLayer(proj, 'rect', 0);
  seqVisual.endFrame = 120;
  KeyframeEngine.applyPreset(seqVisual, 'seqDramaticStage', proj.width, proj.height, 30);
  KeyframeEngine.applyPreset(seqVisual, 'seqWhipBounceOut', proj.width, proj.height, 24);
  assert.ok((seqVisual.keyframes.scaleX || []).length >= 5, 'Multi-stage seqDramaticStage + seqWhipBounceOut populates multi-step keyframes');
  const vStart = KeyframeEngine.getTransformAtFrame(seqVisual, 0);
  const vPeak = KeyframeEngine.getTransformAtFrame(seqVisual, 15);
  const vSettle = KeyframeEngine.getTransformAtFrame(seqVisual, 30);
  assert.ok(vStart.opacity < 0.1 && vPeak.scaleX > 1.0 && Math.abs(vSettle.scaleX - 1) < 0.01, 'seqDramaticStage runs entrance overshoot then settles cleanly');

  const seqHero = TimelineEngine.createShapeLayer(proj, 'star', 0);
  seqHero.endFrame = 90;
  KeyframeEngine.applyPreset(seqHero, 'seqHeroShowcase', proj.width, proj.height, 45);
  assert.ok((seqHero.keyframes.rotY || []).length >= 4 && (seqHero.keyframes.scaleX || []).length >= 4, 'seqHeroShowcase drives multi-step 3D tilt and scale');

  const seqText = TimelineEngine.createTextLayer(proj, 0);
  seqText.endFrame = 120;
  KeyframeEngine.applyPreset(seqText, 'textSeqHeadlineDrop', proj.width, proj.height, 24);
  assert.ok((seqText.keyframes.y || []).length >= 4 && (seqText.keyframes.scaleY || []).length >= 4, 'textSeqHeadlineDrop produces drop + squash + settle multi-stage keyframes');

  // 4) Safe UI animation helpers (no-op safely in Node.js without document) & UI wiring verification
  assert.doesNotThrow(() => {
    GsapMotionEngine.animateUiSheetOpen(null);
    GsapMotionEngine.animateUiToolbarSwap(null);
    GsapMotionEngine.animateUiModalShow(null);
    GsapMotionEngine.animateUiToast(null);
    GsapMotionEngine.pulseUiControl(null);
  });

  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  assert.ok(
    panelsJs.includes('selTextAnimUnit') &&
    panelsJs.includes("id: 'word'") &&
    panelsJs.includes("id: 'line'") &&
    panelsJs.includes("id: 'wave'")
  );
  assert.ok(panelsJs.includes('chkBeatSyncEnabled') && panelsJs.includes('data-beatsync-every') && panelsJs.includes('beatSyncModes'));
  assert.ok(appJs.includes('animateUiSheetOpen') && appJs.includes('animateUiToolbarSwap') && appJs.includes('animateUiModalShow') && appJs.includes('pushMfRuntimeLog('));
});

test('GPU Native GLES Chroma Key supports Tolerance, Intensity, Edge Softness, Spill Suppression, un-keyed Eyedropper, and realtime uniform bridge', () => {
  // 1) CPU/2D parity: Intensity blends matte (0 -> intact, 1 -> full key), Edge Softness feathers border, Spill Suppression cleans fringe
  const cw = 6;
  const ch = 6;
  const makeGrid = () => {
    const buf = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const p = (y * cw + x) * 4;
        if (x < 2) buf.set([0, 255, 0, 255], p);         // pure green background
        else if (x === 2) buf.set([120, 200, 120, 255], p); // semi-opaque green fringe edge above sim=0.35
        else buf.set([220, 45, 45, 255], p);              // foreground subject
      }
    }
    return buf;
  };

  // Intensity = 0 -> preserves original background alpha completely
  const zeroIntBuf = makeGrid();
  applyChromaKeyToRgba(zeroIntBuf, cw, ch, [0, 255, 0], 0.35, 0.14, 0.75, 0.0);
  assert.equal(zeroIntBuf[3], 255, 'Intensity = 0 keeps pure key pixel opaque');

  // Intensity = 0.5 -> half suppression on key pixel
  const halfIntBuf = makeGrid();
  applyChromaKeyToRgba(halfIntBuf, cw, ch, [0, 255, 0], 0.35, 0.14, 0.75, 0.5);
  assert.ok(halfIntBuf[3] >= 120 && halfIntBuf[3] <= 135, `Intensity = 0.5 halves matte alpha, got ${halfIntBuf[3]}`);

  // Intensity = 1.0 + Edge Softness + Spill Suppression
  const fullIntBuf = makeGrid();
  applyChromaKeyToRgba(fullIntBuf, cw, ch, [0, 255, 0], 0.35, 0.28, 0.90, 1.0);
  assert.equal(fullIntBuf[3], 0, 'Intensity = 1.0 removes exact key background completely');
  const fgIdx = (2 * cw + 4) * 4;
  assert.equal(fullIntBuf[fgIdx + 3], 255, 'Foreground subject stays fully opaque');
  const fringeIdx = (2 * cw + 2) * 4;
  assert.ok(fullIntBuf[fringeIdx + 3] > 0 && fullIntBuf[fringeIdx + 3] < 255, `Fringe edge has feathered partial alpha, got ${fullIntBuf[fringeIdx + 3]}`);
  assert.ok(fullIntBuf[fringeIdx + 1] < 200, `Spill Suppression reduces fringe green channel, got ${fullIntBuf[fringeIdx + 1]}`);

  // 2) TimelineEngine & buildNativeGpuScene propagate chromaIntensity cleanly
  const proj = createEmptyProject('ChromaGlesProj', { width: 1080, height: 1920, fps: 30, durationSec: 4 });
  const clip = TimelineEngine.createMediaLayer(proj, { id: 'vid_chroma', name: 'GS.mp4', type: 'video', width: 1080, height: 1920, durationMs: 4000 }, 0, { trackRole: 'main' });
  assert.equal(clip.fx.chromaIntensity, 1.0);
  clip.fx.removeBgMode = 'chroma';
  clip.fx.chromaEnabled = true;
  clip.fx.chromaColor = '#00D13B';
  clip.fx.chromaSimilarity = 0.42;
  clip.fx.chromaIntensity = 0.78;
  clip.fx.chromaSmoothness = 0.22;
  clip.fx.chromaSpill = 0.68;
  TimelineEngine.addToMainTrack(proj, clip);

  const makeMockCanvas = (w = 320, h = 568) => {
    const c = { width: w, height: h, style: {}, getBoundingClientRect: () => ({ width: w, height: h }) };
    c.getContext = (t) => (t === '2d' ? { canvas: c, save() {}, restore() {}, clearRect() {}, fillRect() {} } : null);
    return c;
  };
  const renderer = new RendererEngine(makeMockCanvas(), makeMockCanvas());
  const mediaMap = new Map([
    ['vid_chroma', { id: 'vid_chroma', type: 'video', fileName: 'gs.mp4', width: 1080, height: 1920, durationMs: 4000 }]
  ]);
  const sceneRes = renderer.buildNativeGpuScene(proj, 15, mediaMap, false, true, true, { fullNative: true, uploadedTokens: new Map() });
  const nativeLayer = sceneRes.scenePayload.layers[0];
  assert.equal(nativeLayer.chromaOn, true);
  assert.equal(nativeLayer.chromaSim, 0.42);
  assert.equal(nativeLayer.chromaInt, 0.78);
  assert.equal(nativeLayer.chromaSmooth, 0.22);
  assert.equal(nativeLayer.chromaSpill, 0.68);

  // 3) Verify Native GLES Preview, Export, AndroidBridge, WebGL Shader, and Editor UI contracts
  const nativePreviewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const exportKt = fs.readFileSync('app/src/main/java/com/example/DirectGlExportEngine.kt', 'utf8');
  const mainActKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const rendererJs = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');

  assert.ok(nativePreviewKt.includes('uChromaInt') && nativePreviewKt.includes('fun updateChromaParams(') && nativePreviewKt.includes('sampleColorHexOnGlThread('));
  assert.ok(exportKt.includes('uChromaInt') && exportKt.includes('chromaInt'));
  assert.ok(mainActKt.includes('fun sampleNativePreviewLayerColor(') && mainActKt.includes('fun updateNativeChromaParams('));
  assert.ok(rendererJs.includes('uChromaInt') && rendererJs.includes('sampleNativePreviewLayerColor'));
  assert.ok(panelsJs.includes('buildChromaKeyCardHtml') && panelsJs.includes('fxChromaInt') && panelsJs.includes('Tolerance') && panelsJs.includes('Edge Softness') && panelsJs.includes('Spill Suppression'));
  assert.ok(appJs.includes('pushRealtimeChromaUniforms') && appJs.includes('updateNativeChromaParams'));
});

test('Three.js 3D Expansion: PBR Text/Shapes, 3D Studio Lights, World Skybox/Fog/Floor & Camera Particles, and GLB/GLTF Import', async () => {
  // 1) GLB v2 binary parser + GLTF Three.js mesh builder
  const gltfDoc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'TriNode', mesh: 0 }],
    meshes: [{
      primitives: [{
        attributes: { POSITION: 0 },
        indices: 1,
        material: 0
      }]
    }],
    materials: [{
      name: 'GoldMat',
      pbrMetallicRoughness: {
        baseColorFactor: [1, 0.85, 0.25, 1],
        metallicFactor: 0.92,
        roughnessFactor: 0.18
      }
    }],
    buffers: [{ byteLength: 48 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 12 }
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, byteOffset: 0, componentType: 5123, count: 3, type: 'SCALAR' }
    ]
  };
  const binBytes = new Uint8Array(48);
  const binView = new DataView(binBytes.buffer);
  // 3 vertices (9 floats)
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => binView.setFloat32(i * 4, v, true));
  // 3 uint16 indices
  [0, 1, 2].forEach((idx, i) => binView.setUint16(36 + i * 2, idx, true));

  const jsonBytesRaw = new TextEncoder().encode(JSON.stringify(gltfDoc));
  const jsonPaddedLen = Math.ceil(jsonBytesRaw.length / 4) * 4;
  const binPaddedLen = Math.ceil(binBytes.length / 4) * 4;
  const totalGlbLen = 12 + 8 + jsonPaddedLen + 8 + binPaddedLen;
  const glbBuf = new ArrayBuffer(totalGlbLen);
  const glbView = new DataView(glbBuf);
  const glbOut = new Uint8Array(glbBuf);
  glbView.setUint32(0, 0x46546c67, true); // 'glTF'
  glbView.setUint32(4, 2, true);
  glbView.setUint32(8, totalGlbLen, true);
  // JSON chunk
  glbView.setUint32(12, jsonPaddedLen, true);
  glbView.setUint32(16, 0x4e4f534a, true); // 'JSON'
  glbOut.set(jsonBytesRaw, 20);
  for (let i = jsonBytesRaw.length; i < jsonPaddedLen; i++) glbOut[20 + i] = 0x20;
  // BIN chunk
  const binHeaderOff = 20 + jsonPaddedLen;
  glbView.setUint32(binHeaderOff, binPaddedLen, true);
  glbView.setUint32(binHeaderOff + 4, 0x004e4942, true); // 'BIN\0'
  glbOut.set(binBytes, binHeaderOff + 8);

  const parsedGlb = parseGlbBuffer(glbBuf);
  assert.equal(parsedGlb.gltf.asset.version, '2.0');
  assert.ok(parsedGlb.binChunk instanceof ArrayBuffer);
  assert.equal(parsedGlb.gltf.materials[0].name, 'GoldMat');

  const builtModel = await buildThreeFromGltfJson(parsedGlb.gltf, [parsedGlb.binChunk]);
  assert.ok(builtModel.scene, 'GLTF builder produces root Three.js Group');
  assert.equal(builtModel.animations.length, 0);
  assert.ok(builtModel.stats.meshCount >= 1 && builtModel.stats.vertexCount >= 3, 'GLTF mesh & vertices extracted');

  // Also test plain UTF-8 GLTF fallback in parseGlbBuffer
  const rawGltfBytes = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0' }, nodes: [{ name: 'Root' }] }));
  const parsedJsonGltf = parseGlbBuffer(rawGltfBytes.buffer);
  assert.equal(parsedJsonGltf.gltf.nodes[0].name, 'Root');
  assert.equal(parsedJsonGltf.binChunk, null);

  // 2) Marching-Squares binary mask contour extraction (outer square + hole)
  const mw = 24;
  const mh = 24;
  const alphaMask = new Uint8Array(mw * mh);
  for (let y = 3; y < 21; y++) {
    for (let x = 3; x < 21; x++) {
      const inHole = x >= 9 && x <= 14 && y >= 9 && y <= 14;
      alphaMask[y * mw + x] = inHole ? 0 : 255;
    }
  }
  const contours = extractContoursFromBinaryMask(alphaMask, mw, mh, 96);
  assert.ok(contours.length >= 1, 'Extracts at least outer contour from binary alpha mask');
  assert.ok(contours[0].outer && contours[0].outer.length >= 3, 'Outer contour has valid vertices');
  assert.ok(contours[0].holes.length >= 1, 'Captures nested cutout hole inside solid contour');

  // 3) TimelineEngine & ProjectStorage: 3D Primitives, PBR Material, Light3D, Model3D, World3D & followCamera Particles
  assert.ok(MATERIAL_3D_PRESETS.gold && MATERIAL_3D_PRESETS.glass && MATERIAL_3D_PRESETS.neon);
  assert.ok(LIGHT_3D_PRESETS.spot && LIGHT_3D_PRESETS.point && LIGHT_3D_PRESETS.directional);
  assert.ok(SHAPE_3D_PRIMITIVES.has('cube') && SHAPE_3D_PRIMITIVES.has('sphere') && SHAPE_3D_PRIMITIVES.has('torus'));
  assert.ok(SKYBOX_PRESETS.some((p) => p.id === 'studio_soft') && SKYBOX_PRESETS.some((p) => p.id === 'sunset_horizon') && SKYBOX_PRESETS.some((p) => p.id === 'cyber_neon'));

  const proj = createEmptyProject('Three3DExpansionTest', { width: 1080, height: 1920, fps: 30, durationSec: 6 });
  assert.deepEqual(proj.world3d, DEFAULT_WORLD_3D, 'New project initializes default world3d config');
  proj.world3d = normalizeWorld3D({
    skybox: 'neon_grid',
    skyboxIntensity: 1.35,
    fogEnabled: true,
    fogMode: 'exp2',
    fogDensity: 0.0024,
    floorEnabled: true,
    floorMirror: 0.65,
    floorRoughness: 0.15,
    shadowsEnabled: true
  });

  // 3D Primitive shape auto-enables PBR material3d
  const cubeLayer = TimelineEngine.createShapeLayer(proj, 'cube', 0);
  cubeLayer.material3d.preset = 'gold';
  cubeLayer.material3d.metalness = 0.94;
  cubeLayer.material3d.roughness = 0.16;
  TimelineEngine.addLayer(proj, cubeLayer);
  assert.equal(cubeLayer.material3d.enabled, true, '3D primitive auto-enables material3d PBR');

  // Extruded solid 3D text
  const text3d = TimelineEngine.createTextLayer(proj, 0);
  text3d.textProps.text = 'LUKRIS 3D';
  text3d.transform.extrudeDepth = 44;
  text3d.material3d.enabled = true;
  text3d.material3d.preset = 'glass';
  TimelineEngine.addLayer(proj, text3d);

  // Studio 3D Light with keyframeable properties
  const spotLight = TimelineEngine.createLight3DLayer(proj, 'spot', 0);
  TimelineEngine.addLayer(proj, spotLight);
  assert.equal(spotLight.type, 'light3d');
  assert.ok(LIGHT_LANE_GROUPS.some((g) => g.props.includes('lightColor')));
  KeyframeEngine.setKeyframe(spotLight, 'lightColor', 0, '#ffffff');
  KeyframeEngine.setKeyframe(spotLight, 'lightColor', 60, '#ff3366');
  KeyframeEngine.setKeyframe(spotLight, 'lightIntensity', 0, 1.0);
  KeyframeEngine.setKeyframe(spotLight, 'lightIntensity', 60, 3.0);
  KeyframeEngine.setKeyframe(spotLight, 'targetX', 0, -100);
  KeyframeEngine.setKeyframe(spotLight, 'targetX', 60, 100);

  const midLight = KeyframeEngine.resolveLightAtFrame(spotLight, 30);
  assert.ok(Math.abs(midLight.intensity - 2.0) < 0.05, `Light intensity interpolates cleanly (${midLight.intensity})`);
  assert.ok(Math.abs(midLight.targetX) < 1, `Light targetX interpolates cleanly (${midLight.targetX})`);
  assert.notEqual(midLight.color.toLowerCase(), '#ffffff', 'Light color interpolates cleanly between keyframes');

  // Imported GLB/GLTF model3d layer + animTime keyframe
  const modelMedia = {
    id: 'm_glb_1',
    type: 'model3d',
    name: 'Robot.glb',
    fileName: 'robot.glb',
    url: 'https://appassets.androidplatform.net/media/robot.glb',
    width: 400,
    height: 400,
    durationMs: 5000
  };
  const modelLayer = TimelineEngine.createModel3DLayer(proj, modelMedia, 0);
  TimelineEngine.addLayer(proj, modelLayer);
  assert.equal(modelLayer.type, 'model3d');
  KeyframeEngine.setKeyframe(modelLayer, 'animTime', 0, 0);
  KeyframeEngine.setKeyframe(modelLayer, 'animTime', 60, 3.0);
  assert.ok(Math.abs(KeyframeEngine.getValueAtFrame(modelLayer, 'animTime', 30, 0) - 1.5) < 0.05);

  // Camera-following 3D particles offset by camPose
  const envFollow = TimelineEngine.createEnvironmentLayer(proj, 'snow', 0);
  envFollow.envProps.followCamera = true;
  envFollow.envProps.is3d = true;
  TimelineEngine.addLayer(proj, envFollow);
  const particlesOrigin = TimelineEngine.evaluateEnvironmentParticles(envFollow, 1.0, proj.width, proj.height, { x: 0, y: 0, z: 0 });
  const particlesMoved = TimelineEngine.evaluateEnvironmentParticles(envFollow, 1.0, proj.width, proj.height, { x: 5000, y: -2500, z: 4000 });
  assert.ok(particlesOrigin.length > 0 && particlesMoved.length === particlesOrigin.length);
  const avgOriginX = particlesOrigin.reduce((s, p) => s + p.x, 0) / particlesOrigin.length;
  const avgMovedX = particlesMoved.reduce((s, p) => s + p.x, 0) / particlesMoved.length;
  const avgMovedZ = particlesMoved.reduce((s, p) => s + p.z, 0) / particlesMoved.length;
  assert.ok(Math.abs(avgMovedX - 5000) < 600 && Math.abs(avgOriginX) < 600, `followCamera centers particle volume around camera X (avgMovedX=${avgMovedX.toFixed(1)})`);
  assert.ok(Math.abs(avgMovedZ - 4000) < 600, `followCamera centers particle volume around camera Z (avgMovedZ=${avgMovedZ.toFixed(1)})`);

  // Serialization roundtrip preserves world3d, material3d, lightProps, modelProps, and followCamera
  const rawJson = serializeProject(proj);
  const restored = deserializeProject(rawJson);
  assert.equal(restored.world3d.skybox, 'neon_grid');
  assert.equal(restored.world3d.fogMode, 'exp2');
  assert.equal(restored.world3d.floorEnabled, true);
  assert.equal(restored.layers.find((l) => l.id === cubeLayer.id).material3d.preset, 'gold');
  assert.equal(restored.layers.find((l) => l.id === spotLight.id).type, 'light3d');
  assert.equal(restored.layers.find((l) => l.id === modelLayer.id).type, 'model3d');
  assert.equal(restored.layers.find((l) => l.id === envFollow.id).envProps.followCamera, true);

  // 4) RendererEngine & ExportEngine routing guards
  const fakeCanvas = {
    width: 540,
    height: 960,
    style: {},
    getBoundingClientRect: () => ({ width: 540, height: 960 }),
    getContext: () => null
  };
  const renderer = new RendererEngine(fakeCanvas, fakeCanvas);
  assert.equal(renderer.hasThreeWorldContent(proj, 30, true), true);
  assert.equal(renderer.projectHasThreeWorldOrExtrude(proj), true);
  const gpuRes = renderer.buildNativeGpuScene(proj, 30, new Map([['m_glb_1', modelMedia]]), false, true, true, { fullNative: true });
  assert.equal(gpuRes.scenePayload, null, 'Three.js 3D world features bypass 2D Native GPU so Three.js PBR renders cleanly');
  assert.equal(gpuRes.fullNative, false);

  const expEngine = new ExportEngine(renderer);
  assert.equal(typeof expEngine.exportProject, 'function');

  // 5) Full wiring checks across HTML, UI, CSS, and Android Kotlin bridges
  const editorHtml = fs.readFileSync('app/src/main/assets/www/editor.html', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const timelineViewJs = fs.readFileSync('app/src/main/assets/www/js/ui/timelineView.js', 'utf8');
  const studioCss = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const exportJs = fs.readFileSync('app/src/main/assets/www/js/export/exportEngine.js', 'utf8');
  const mainActKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const mediaHelperKt = fs.readFileSync('app/src/main/java/com/example/MediaStorageHelper.kt', 'utf8');

  assert.ok(editorHtml.includes('id="inpModel3DFile"') && editorHtml.includes('id="sheetLight3D"') && editorHtml.includes('id="sheetModel3D"'));
  assert.ok(editorHtml.includes('id="btnAddLight3DLayer"') && editorHtml.includes('id="btnAddModel3DLayer"') && editorHtml.includes('id="btnAddShapeCube"'));
  assert.ok(panelsJs.includes('renderLight3DPanel') && panelsJs.includes('renderModel3DPanel') && panelsJs.includes('_renderGlobalWorld3DCardHtml') && panelsJs.includes('chkEnvFollowCam'));
  assert.ok(appJs.includes('pickAndImportModel3D') && appJs.includes('addLight3DLayerAndOpen') && appJs.includes("intent === 'model3d_add'"));
  assert.ok(timelineViewJs.includes('light3d') && timelineViewJs.includes('model3d'));
  assert.ok(studioCss.includes('.mf-clip-light3d') && studioCss.includes('.mf-clip-model3d'));
  assert.ok(exportJs.includes('projectHasThreeWorldOrExtrude'));
  assert.ok(mainActKt.includes('pickModel3DLauncher') && mainActKt.includes('fun pickModel3D()'));
  assert.ok(mediaHelperKt.includes('mediaCategory == "model3d"') && mediaHelperKt.includes('"glb"') && mediaHelperKt.includes('"gltf"'));
});

test('Canvas hitTestOverlay & hitTestAnyLayer make dragging overlapping items responsive and reliable', () => {
  const makeMockCanvas = (w = 540, h = 960) => ({
    width: w,
    height: h,
    style: {},
    getBoundingClientRect: () => ({ width: w, height: h }),
    getContext: () => null
  });
  const renderer = new RendererEngine(makeMockCanvas(), makeMockCanvas());
  renderer.viewport3D = { enabled: false };

  // Center drag zone takes priority over corner scale handles on compact boxes
  renderer.lastOverlayBox = {
    layerId: 'txt_1',
    cx: 200,
    cy: 300,
    bw: 48,
    bh: 36,
    rad: 0,
    corners: [
      { x: 176, y: 282 },
      { x: 224, y: 282 },
      { x: 224, y: 318 },
      { x: 176, y: 318 }
    ]
  };
  assert.equal(renderer.hitTestOverlay(200, 300), 'move');
  assert.equal(renderer.hitTestOverlay(176, 282), 'scale');
  // Slightly outside edge within 14px padding still hits 'move'
  assert.equal(renderer.hitTestOverlay(234, 300), 'move');

  // Topmost quad wins in hitTestAnyLayer (front-to-back scan)
  renderer.renderedLayerQuads = [
    {
      layerId: 'bg_layer',
      corners: [{ x: 50, y: 50 }, { x: 400, y: 50 }, { x: 400, y: 400 }, { x: 50, y: 400 }]
    },
    {
      layerId: 'fg_sticker',
      corners: [{ x: 150, y: 150 }, { x: 260, y: 150 }, { x: 260, y: 260 }, { x: 150, y: 260 }]
    }
  ];
  assert.equal(renderer.hitTestAnyLayer(200, 200), 'fg_sticker');
  assert.equal(renderer.hitTestAnyLayer(80, 80), 'bg_layer');
  assert.equal(renderer.hitTestAnyLayer(268, 200), 'fg_sticker', '14px tolerance catches edge grab on foreground item');
});

test('Edit Text Appearance tab, proportional text resize, and split-pass glow wiring behave cleanly', () => {
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');
  const rendererJs = fs.readFileSync('app/src/main/assets/www/js/engine/rendererEngine.js', 'utf8');

  // Corner scale preserves exact precision (.toFixed(4)) and Appearance tab color swatches are enabled
  assert.ok(appJs.includes('origTf.scaleX * ratio).toFixed(4)'), 'Proportional corner drag keeps 4-decimal scale precision');
  assert.ok(appJs.includes('origTf.scaleY * ratio).toFixed(4)'), 'Proportional corner drag keeps 4-decimal scaleY precision');
  assert.ok(appJs.includes('layer.textProps._rev = (Number(layer.textProps._rev) || 0) + 1'), 'setTextInspectorProp bumps _rev for raster cache refresh');
  assert.ok(!panelsJs.includes('data-txt-palette-swatch') || !/data-txt-palette-swatch[^>]*disabled/.test(panelsJs), 'Appearance palette swatches must not be disabled');
  assert.ok(panelsJs.includes('this._isScrubbingTextKf = false;'), 'Tab switch clears text scrub lock');
  assert.ok(rendererJs.includes('ts.glowEnabled && ts.glowIntensity') && rendererJs.includes('needsSplitPasses'), 'Split pass checks text glow/fill/stroke cleanly');
});

test('Per-project clean media list and exact cross-project shared proxy reuse wiring', () => {
  const p1 = createEmptyProject('Project A');
  const p2 = createEmptyProject('Project B');
  assert.deepEqual(p1.mediaRefs, []);
  assert.deepEqual(p2.mediaRefs, []);

  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const mediaHelperKt = fs.readFileSync('app/src/main/java/com/example/MediaStorageHelper.kt', 'utf8');
  const mainActKt = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');

  assert.ok(appJs.includes('findReusableCatalogMedia('), 'JS catalog checks exact duplicate media reuse');
  assert.ok(mainActKt.includes('videoProxyWorker.reuseExistingProxy('), 'Native MainActivity reuses exact existing proxy when metadata matches');
  assert.ok(mediaHelperKt.includes('fun findExactReusableProxy('), 'Native MediaStorageHelper matches exact proxy across projects');
});

test('Image & Video Color Grading and Transform tabs are wired in PanelsUI and app toolbar', () => {
  const appJs = fs.readFileSync('app/src/main/assets/www/js/app.js', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');

  assert.ok(panelsJs.includes('data-clip-tool-tab="grading"'));
  assert.ok(panelsJs.includes('data-clip-tool-tab="transform"'));
  assert.ok(panelsJs.includes('_getClipTransformSpecs(') && panelsJs.includes('_buildClipTransformTabHtml('));
  assert.ok(appJs.includes('resetSelectedTransform(') && appJs.includes('fitSelectedToCanvas('));
  assert.ok(appJs.includes('allowDirect3D'));
});

test('30 new In/Out/Loop particle & 3D animations work across Text, Image, Video, Shape, and Sticker layers', () => {
  const newInIds = [
    'sparkBurstIn', 'stardustRiseIn', 'flipCardX3DIn', 'doorSwing3DIn', 'vortexSpiralIn',
    'glitchFlickerIn', 'elasticDropIn', 'depthZoom3DIn', 'cometTrailIn', 'rollTumble3DIn'
  ];
  const newOutIds = [
    'shatterParticleOut', 'emberDissolveOut', 'flipCardX3DOut', 'doorSwing3DOut', 'vortexSuckOut',
    'glitchVanishOut', 'blackHolePullOut', 'depthFlyAway3DOut', 'meteorDropOut', 'rollTumble3DOut'
  ];
  const newLoopIds = [
    'particleOrbitLoop', 'sparkleAuraLoop', 'confettiRainLoop', 'turntable3DLoop', 'gyroCube3DLoop',
    'levitateOrbit3DLoop', 'shockwavePulseLoop', 'neonStrobeLoop', 'fireflySwarmLoop', 'pendulum3DLoop'
  ];
  const allNew = [...newInIds, ...newOutIds, ...newLoopIds];
  assert.equal(allNew.length, 30);

  const cssText = fs.readFileSync('app/src/main/assets/www/css/studio.css', 'utf8');
  const proj = createEmptyProject('New30AnimsProj', { fps: 30, width: 1080, height: 1920 });
  const textLayer = TimelineEngine.createTextLayer(proj, 0);
  textLayer.endFrame = 120;
  const shapeLayer = TimelineEngine.createShapeLayer(proj, 'star', 0);
  shapeLayer.endFrame = 120;
  const videoLayer = TimelineEngine.createMediaLayer(proj, { id: 'v30', type: 'video', name: 'V.mp4', durationMs: 4000 }, 0);
  videoLayer.endFrame = 120;

  for (const id of allNew) {
    const catItem = ANIMATION_CATALOG.find((x) => x.id === id);
    const presetItem = ANIMATION_PRESETS.find((x) => x.id === id);
    assert.ok(catItem, `ANIMATION_CATALOG contains ${id}`);
    assert.equal(catItem.target, 'all', `${id} targets all item types (text/image/video/shape/sticker)`);
    assert.ok(presetItem, `ANIMATION_PRESETS contains ${id}`);
    assert.ok(cssText.includes(`.${catItem.animClass}`), `studio.css has preview rule .${catItem.animClass}`);

    for (const layerType of ['text', 'video', 'image', 'shape', 'sticker']) {
      const list = getAnimationCatalogForLayerType(layerType, catItem.cat).map((x) => x.id);
      assert.ok(list.includes(id), `${id} should appear in ${layerType} ${catItem.cat} catalog`);
    }

    // Apply on both text and video/shape layers
    for (const lyr of [textLayer, shapeLayer, videoLayer]) {
      KeyframeEngine.clearPresetCategory(lyr, catItem.cat);
      KeyframeEngine.applyPreset(lyr, id, proj.width, proj.height, 24);
      const tagged = Object.values(lyr.keyframes || {}).flat().filter((k) => k.presetTag === catItem.cat);
      assert.ok(tagged.length >= 2, `applyPreset(${id}) generates >=2 keyframes on ${lyr.type}`);
    }
  }

  // Verify turntable3DLoop supports smooth multi-cycle rotY rotation across frames
  KeyframeEngine.clearPresetCategory(shapeLayer, 'combo');
  KeyframeEngine.applyPreset(shapeLayer, 'turntable3DLoop', proj.width, proj.height, 24);
  const ry0 = KeyframeEngine.getValueAtFrame(shapeLayer, 'rotY', 0, 0);
  const ryMid = KeyframeEngine.getValueAtFrame(shapeLayer, 'rotY', 45, 0);
  assert.ok(ryMid > ry0 + 360, `turntable3DLoop continues smooth multi-cycle rotY rotation (ry0=${ry0}, ryMid=${ryMid})`);

  // Verify particle animations emit finite, positioned particles during active window
  for (const [id, spec] of Object.entries(PARTICLE_ANIMATION_SPECS)) {
    const lyr = TimelineEngine.createShapeLayer(proj, 'rectangle', 0);
    lyr.endFrame = 120;
    KeyframeEngine.applyPreset(lyr, id, proj.width, proj.height, 24);
    assert.equal(KeyframeEngine.hasParticleAnimation(lyr), true);
    const evalFrame = spec.cat === 'out' ? 110 : spec.cat === 'in' ? 10 : 50;
    const pts = KeyframeEngine.evaluateAnimationParticles(lyr, evalFrame, proj.width, proj.height, 30, 320, 180);
    assert.ok(pts.length > 0, `Particle preset ${id} emits particles at frame ${evalFrame}`);
    for (const p of pts) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) && Number.isFinite(p.size) && Number.isFinite(p.alpha));
      assert.ok(p.alpha >= 0 && p.alpha <= 1);
    }
  }
});

test('Text fontWeight, font spec cache normalization, and animation scale preserve formatting', () => {
  assert.equal(parseNumericFontWeight('normal'), 400);
  assert.equal(parseNumericFontWeight('bold'), 700);
  assert.equal(parseNumericFontWeight('500'), 500);
  assert.equal(parseNumericFontWeight(undefined, 700), 700);

  const proj = createEmptyProject('TextConsistency', { fps: 30, width: 1080, height: 1920 });
  const layer = TimelineEngine.createTextLayer(proj, 0);
  layer.endFrame = 120;
  layer.textProps.fontFamily = 'Poppins';
  layer.textProps.fontWeight = 'normal';
  layer.textProps.italic = true;
  layer.textProps.fontSize = 84;
  layer.transform.scaleX = 1.65;
  layer.transform.scaleY = 1.65;

  const styleNormal = KeyframeEngine.resolveTextStyleAtFrame(layer, 15);
  assert.equal(styleNormal.fontWeight, 400, 'normal fontWeight must stay 400 instead of being coerced to 700');
  assert.equal(styleNormal.fontSize, 84);

  layer.textProps.fontWeight = 'bold';
  const styleBold = KeyframeEngine.resolveTextStyleAtFrame(layer, 15);
  assert.equal(styleBold.fontWeight, 700);

  const renderer = new RendererEngine(
    { width: 540, height: 960, style: {}, getBoundingClientRect: () => ({ width: 540, height: 960 }), getContext: () => null },
    { width: 540, height: 960, style: {}, getBoundingClientRect: () => ({ width: 540, height: 960 }), getContext: () => null }
  );
  assert.equal(
    renderer._buildCanvasFontString({ fontFamily: 'Poppins', fontSize: 84, fontWeight: 'normal', italic: true }),
    renderer._buildCanvasFontString({ fontFamily: 'Poppins', fontSize: 84, fontWeight: 400, italic: true }),
    'Static normal and keyframed 400 produce identical Canvas font specs'
  );
  assert.equal(
    renderer._buildCanvasFontString({ fontFamily: 'Poppins', fontSize: 84, fontWeight: 'bold', italic: false }),
    renderer._buildCanvasFontString({ fontFamily: 'Poppins', fontSize: 84, fontWeight: 700, italic: false })
  );

  // Presets that animate scale must respect the layer's baseScaleX/baseScaleY rather than snapping back to 1.0
  layer.textProps.fontWeight = 'normal';
  const scalePresets = [
    { id: 'textPopBounce', probeOffset: 10 },
    { id: 'spinOut', probeOffset: 96 },
    { id: 'shrinkBounceOut', probeOffset: 96 },
    { id: 'textShrinkSpinOut', probeOffset: 96 },
    { id: 'vortexSuckOut', probeOffset: 96 },
    { id: 'blackHolePullOut', probeOffset: 96 }
  ];
  for (const { id, probeOffset } of scalePresets) {
    for (const cat of ['in', 'combo', 'out']) {
      KeyframeEngine.clearPresetCategory(layer, cat);
    }
    layer.transform.scaleX = 1.65;
    layer.transform.scaleY = 1.65;
    KeyframeEngine.applyPreset(layer, id, proj.width, proj.height, 24);
    const sx = KeyframeEngine.getValueAtFrame(layer, 'scaleX', probeOffset, 1.65);
    const settleFrame = id === 'textPopBounce' ? 40 : 0;
    const settleSx = KeyframeEngine.getValueAtFrame(layer, 'scaleX', settleFrame, 1.65);
    assert.ok(Math.abs(settleSx - 1.65) < 0.05, `${id} preserves baseScaleX (got ${settleSx} at f=${settleFrame})`);
    assert.ok(Number.isFinite(sx) && sx >= 0, `${id} scale stays valid at probeOffset`);
  }
});

test('ProjectManager.reconcileExternalSync preserves mirror projects before SAF grant and restores Documents/Lukris projects', async () => {
  const pm = new ProjectManager();
  const baseProj = createEmptyProject('Reinstalled Doc Project', { fps: 60, width: 1080, height: 1920 });
  baseProj.id = 'proj_reinstall_1';
  baseProj.updatedAt = 2000;
  baseProj.externalFolderUri = 'Documents/Lukris';
  pm.projects = [pm._toMeta(baseProj)];

  // 1) Scoped Storage before SAF grant: folderPresent=true, hasReadableListing=false, projects=[]
  const preGrantRes = await pm.reconcileExternalSync({
    folderPresent: true,
    hasFolderAccess: false,
    hasReadableListing: false,
    needsFolderGrant: true,
    folderLabel: 'Documents/Lukris',
    source: 'documents_lukris_empty',
    externalIds: [],
    projects: []
  });
  assert.equal(preGrantRes.removedCount, 0, 'Must NOT prune existing projects before user grants SAF folder read access');
  assert.equal(preGrantRes.needsFolderGrant, true);
  assert.equal(pm.projects.length, 1);

  // 2) After SAF grant returns projects from Documents/Lukris: restores new projects and keeps newest
  const extProj2 = createEmptyProject('Month Later Doc', { fps: 60, width: 1080, height: 1920 });
  extProj2.id = 'proj_reinstall_2';
  extProj2.updatedAt = 5000;
  const postGrantRes = await pm.reconcileExternalSync({
    folderPresent: true,
    hasFolderAccess: true,
    hasReadableListing: true,
    needsFolderGrant: false,
    folderLabel: 'Documents/Lukris',
    source: 'documents_lukris_saf',
    externalIds: ['proj_reinstall_2'],
    projects: [extProj2]
  });
  assert.equal(postGrantRes.restoredCount, 1);
  assert.equal(postGrantRes.removedCount, 1, 'Once hasReadableListing=true, entries deleted from Documents/Lukris are pruned');
  assert.equal(pm.projects.length, 1);
  assert.equal(pm.projects[0].id, 'proj_reinstall_2');
});

test('Native Remove BG: ONNX (RVM/U2Netp/ISNet) + ML Kit Subject Segmentation + OpenCV fallback, GLES parity, and UI model manager', () => {
  // 1. TimelineEngine defaults and cutout copy/paste include autoBgModel
  const proj = createEmptyProject('RemoveBgOnnxProj', { width: 1080, height: 1920, fps: 30, durationSec: 6 });
  const v1 = TimelineEngine.createMediaLayer(proj, { id: 'm_bg1', name: 'Subj1.mp4', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 0, { trackRole: 'main' });
  const v2 = TimelineEngine.createMediaLayer(proj, { id: 'm_bg2', name: 'Subj2.mp4', type: 'video', width: 1080, height: 1920, durationMs: 3000 }, 90, { trackRole: 'main' });
  assert.equal(v1.fx.autoBgModel, 'auto');
  v1.fx.removeBgMode = 'auto';
  v1.fx.autoBgModel = 'rvm_mobilenetv3';
  v1.fx.autoBgSensitivity = 0.62;
  v1.fx.autoBgFeather = 0.25;
  v1.fx.chromaSpill = 0.7;
  TimelineEngine.applyCopyStyleGroups(v1, v2, ['mask_cutout']);
  assert.equal(v2.fx.removeBgMode, 'auto');
  assert.equal(v2.fx.autoBgModel, 'rvm_mobilenetv3');
  assert.equal(v2.fx.autoBgSensitivity, 0.62);

  // 2. RendererEngine.buildNativeGpuScene emits aiSegThreshold & aiSegModel
  const makeMockCanvas = (w = 320, h = 568) => {
    const c = { width: w, height: h, style: {}, getBoundingClientRect: () => ({ width: w, height: h }) };
    c.getContext = (t) => (t === '2d' ? { canvas: c, save() {}, restore() {}, clearRect() {}, fillRect() {} } : null);
    return c;
  };
  const renderer = new RendererEngine(makeMockCanvas(), makeMockCanvas());
  renderer.setGpuPreference(true, 'auto');
  TimelineEngine.addToMainTrack(proj, v1);
  const mediaMap = new Map([
    ['m_bg1', { id: 'm_bg1', type: 'video', fileName: 'subj1.mp4', url: 'https://appassets.androidplatform.net/media/subj1.mp4', width: 1080, height: 1920, durationMs: 3000 }]
  ]);
  const offload = renderer.buildNativeGpuScene(proj, 15, mediaMap, false, true, true, { fullNative: true });
  assert.equal(offload.scenePayload.layers.length, 1);
  assert.equal(offload.scenePayload.layers[0].aiSegOn, true);
  assert.equal(offload.scenePayload.layers[0].aiSegModel, 'rvm_mobilenetv3');
  assert.ok(Math.abs(offload.scenePayload.layers[0].aiSegThreshold - 0.62) < 1e-4);

  // 3. Kotlin/Gradle/Shader/UI source contracts (selfie segmenter completely replaced)
  const toml = fs.readFileSync('gradle/libs.versions.toml', 'utf8');
  const appGradle = fs.readFileSync('app/build.gradle.kts', 'utf8');
  const manifest = fs.readFileSync('app/src/main/AndroidManifest.xml', 'utf8');
  const nativeAi = fs.readFileSync('app/src/main/java/com/example/NativeAiProcessor.kt', 'utf8');
  const onnxEngine = fs.readFileSync('app/src/main/java/com/example/OnnxBgRemovalEngine.kt', 'utf8');
  const previewKt = fs.readFileSync('app/src/main/java/com/example/NativeGpuPreviewView.kt', 'utf8');
  const exportKt = fs.readFileSync('app/src/main/java/com/example/DirectGlExportEngine.kt', 'utf8');
  const mainAct = fs.readFileSync('app/src/main/java/com/example/MainActivity.kt', 'utf8');
  const panelsJs = fs.readFileSync('app/src/main/assets/www/js/ui/panels.js', 'utf8');

  assert.equal(toml.includes('segmentation-selfie'), false, 'Old SelfieSegmenter must be removed from version catalog');
  assert.equal(appGradle.includes('segmentation.selfie'), false, 'Old SelfieSegmenter must be removed from app Gradle');
  assert.ok(toml.includes('onnxruntime-android') && toml.includes('play-services-mlkit-subject-segmentation'));
  assert.ok(manifest.includes('subject_segment'));

  assert.equal(nativeAi.includes('SelfieSegmenter'), false, 'Old SelfieSegmenter must be removed from NativeAiProcessor.kt');
  assert.ok(nativeAi.includes('SubjectSegmentation') && nativeAi.includes('OnnxBgRemovalEngine'));
  assert.ok(nativeAi.includes('OpenCvVisionEngine.segmentForegroundMask'));
  assert.ok(nativeAi.includes('fun precomputeVideoMasksAsync('));

  assert.ok(onnxEngine.includes('rvm_mobilenetv3_fp32.onnx'));
  assert.ok(onnxEngine.includes('u2netp.onnx'));
  assert.ok(onnxEngine.includes('isnet-general-use.onnx'));

  assert.ok(previewKt.includes('uniform float uAiMaskThreshold;') && previewKt.includes('layer.aiSegModel'));
  assert.ok(exportKt.includes('uniform float uAiMaskThreshold;') && exportKt.includes('l.aiSegModel'));
  assert.ok(mainAct.includes('fun downloadAiBgModelAsync(') && mainAct.includes('fun precomputeVideoAiMasksAsync('));
  assert.ok(panelsJs.includes('id="fxAutoBgModel"') && panelsJs.includes('data-ai-dl-model=') && panelsJs.includes('id="btnAutoBgPrebake"'));
});
