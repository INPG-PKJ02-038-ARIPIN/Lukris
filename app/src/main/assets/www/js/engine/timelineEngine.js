import { deepClone, uid } from '../utils/math.js';
import { resolveTextTemplate } from './capcutCatalog.js';
import { KeyframeEngine } from './keyframeEngine.js';
import { WasmBridge } from './wasmBridge.js';

export const SPEED_CURVE_PRESETS = {
  none: { label: 'Normal (Constant)', pts: [[0, 1], [1, 1]] },
  montage: { label: 'Montage', pts: [[0, 0.5], [0.25, 2.2], [0.6, 0.55], [0.85, 2.4], [1, 1.0]] },
  hero: { label: 'Hero Time', pts: [[0, 1.8], [0.35, 0.35], [0.65, 0.35], [1, 1.8]] },
  bullet: { label: 'Bullet Slow', pts: [[0, 2.5], [0.3, 0.3], [0.7, 0.3], [1, 2.5]] },
  jumpCut: { label: 'Jump Cut', pts: [[0, 0.7], [0.45, 2.8], [0.55, 2.8], [1, 0.7]] },
  flashIn: { label: 'Flash In', pts: [[0, 2.8], [0.35, 1.0], [1, 1.0]] },
  flashOut: { label: 'Flash Out', pts: [[0, 1.0], [0.65, 1.0], [1, 2.8]] }
};

export const MATERIAL_3D_PRESETS = {
  matte: { id: 'matte', label: 'Matte', metalness: 0.06, roughness: 0.85, emissiveIntensity: 0, opacity: 1 },
  metal: { id: 'metal', label: 'Metal', metalness: 0.92, roughness: 0.22, emissiveIntensity: 0, opacity: 1 },
  gold: { id: 'gold', label: 'Emas', metalness: 0.96, roughness: 0.18, emissiveIntensity: 0.05, tintColor: '#FBBF24', opacity: 1 },
  glass: { id: 'glass', label: 'Kaca', metalness: 0.10, roughness: 0.06, emissiveIntensity: 0, opacity: 0.62 },
  glossy: { id: 'glossy', label: 'Glossy', metalness: 0.28, roughness: 0.12, emissiveIntensity: 0, opacity: 1 },
  neon: { id: 'neon', label: 'Neon', metalness: 0.15, roughness: 0.28, emissiveIntensity: 1.35, opacity: 1 }
};

export const DEFAULT_MATERIAL_3D = {
  enabled: false,
  preset: 'matte',
  metalness: 0.06,
  roughness: 0.85,
  bevel: 1.5,
  emissiveIntensity: 0,
  tintColor: '',
  castShadow: true,
  receiveShadow: true
};

export const LIGHT_3D_PRESETS = {
  spot: { id: 'spot', label: 'Spotlight', color: '#FFFFFF', intensity: 1.85, angle: 38, penumbra: 0.45, distance: 3400, castShadow: true },
  point: { id: 'point', label: 'Point Light', color: '#FFE4B5', intensity: 1.7, angle: 60, penumbra: 0.5, distance: 2800, castShadow: true },
  directional: { id: 'directional', label: 'Sun / Dir', color: '#FFFBEB', intensity: 1.45, angle: 45, penumbra: 0.3, distance: 5200, castShadow: true }
};

export const SHAPE_3D_PRIMITIVES = new Set(['cube', 'sphere', 'cylinder', 'cone', 'torus']);

export function createBaseLayer(type, name, project, overrides = {}) {
  const fps = project.fps || 30;
  const defaultLen = Math.min(project.durationFrames, fps * 4);
  return {
    id: uid('layer'),
    type,
    name,
    adjustmentKind: overrides.adjustmentKind || null, // 'filter' | 'effect' | 'adjust' | null
    trackRole: overrides.trackRole ?? null, // 'main' | 'overlay' | null
    colorMatch: overrides.colorMatch || null,
    parentId: overrides.parentId || null,
    groupId: overrides.groupId || null,
    startFrame: overrides.startFrame ?? 0,
    endFrame: overrides.endFrame ?? defaultLen,
    mediaOffsetFrames: 0,
    speed: 1.0,
    speedCurve: overrides.speedCurve || 'none',
    customSpeedCurve: Array.isArray(overrides.customSpeedCurve) ? deepClone(overrides.customSpeedCurve) : null,
    visible: true,
    locked: false,
    trackCompact: Boolean(overrides.trackCompact),
    transform: {
      x: 0,
      y: 0,
      z: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      rotation: 0,
      rotX: 0,
      rotY: 0,
      extrudeDepth: 0,
      opacity: 1,
      anchorX: 0,
      anchorY: 0,
      ...(overrides.transform || {})
    },
    extrudeColor: overrides.extrudeColor || '',
    keyframes: {},
    mediaId: overrides.mediaId || null,
    width: overrides.width || 400,
    height: overrides.height || 300,
    blendMode: overrides.blendMode || 'normal',
    reversed: Boolean(overrides.reversed),
    flipX: Boolean(overrides.flipX),
    flipY: Boolean(overrides.flipY),
    filterId: overrides.filterId || 'normal',
    filterIntensity: overrides.filterIntensity ?? 1.0,
    crop: {
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      ...(overrides.crop || {})
    },
    vfx: {
      type: 'none',
      intensity: 0.65,
      speed: 1.0,
      ...(overrides.vfx || {})
    },
    vfxStack: Array.isArray(overrides.vfxStack)
      ? deepClone(overrides.vfxStack)
      : (overrides.vfx && overrides.vfx.type && overrides.vfx.type !== 'none'
          ? [{
              id: uid('vfx'),
              type: overrides.vfx.type,
              intensity: overrides.vfx.intensity ?? 0.65,
              speed: overrides.vfx.speed ?? 1.0,
              enabled: true
            }]
          : []),
    fx: {
      brightness: 0,
      contrast: 1,
      saturation: 1,
      temperature: 0,
      tint: 0,
      exposure: 0,
      highlights: 0,
      shadows: 0,
      fade: 0,
      sharpen: 0,
      superResolution: 0,
      blur: 0,
      vignette: 0,
      grain: 0,
      lutKey: 'none',
      lutIntensity: 1.0,
      lutCubeText: '',
      outlineWidth: 0,
      outlineColor: '#FFFFFF',
      hsl: Array.from({ length: 8 }, () => [0, 0, 0]),
      chromaEnabled: false,
      chromaColor: '#00FF00',
      chromaSimilarity: 0.35,
      chromaIntensity: 1.0,
      chromaSmoothness: 0.12,
      chromaSpill: 0.5,
      removeBgMode: overrides.fx?.chromaEnabled ? 'chroma' : 'none',
      autoBgModel: overrides.fx?.autoBgModel || 'auto',
      autoBgSensitivity: 0.48,
      autoBgFeather: 0.35,
      autoBgInvert: false,
      ...(overrides.fx || {})
    },
    mask: {
      type: 'none',
      scaleX: 0.85,
      scaleY: 0.85,
      offsetX: 0,
      offsetY: 0,
      rotation: 0,
      feather: 0.05,
      invert: false,
      ...(overrides.mask || {})
    },
    transitions: {
      inType: 'none',
      inFrames: 15,
      outType: 'none',
      outFrames: 15,
      ...(overrides.transitions || {})
    },
    motionBlur: {
      enabled: Boolean(overrides.motionBlur?.enabled),
      strength: Number.isFinite(Number(overrides.motionBlur?.strength))
        ? Math.max(0.1, Math.min(1.5, Number(overrides.motionBlur.strength)))
        : 0.7
    },
    textAnimUnit: overrides.textAnimUnit ?? (type === 'text' ? 'sentence' : null),
    beatSync: overrides.beatSync ? deepClone(overrides.beatSync) : null,
    textTemplateId: overrides.textTemplateId || null,
    companionOfLayerId: overrides.companionOfLayerId || null,
    templateShapeId: overrides.templateShapeId || null,
    textProps: overrides.textProps || null,
    shapeProps: overrides.shapeProps || null,
    audioProps: overrides.audioProps || null,
    trackData: overrides.trackData || null,
    pinnedSourceLayerId: overrides.pinnedSourceLayerId || null,
    envProps: overrides.envProps || null,
    material3d: {
      ...DEFAULT_MATERIAL_3D,
      ...(overrides.material3d || {})
    },
    lightProps: overrides.lightProps ? deepClone(overrides.lightProps) : null,
    modelProps: overrides.modelProps ? deepClone(overrides.modelProps) : null
  };
}

const hexToNormRgb = (hex) => {
  const clean = String(hex || '#FFFFFF').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, 'F').slice(0, 6);
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const ENVIRONMENT_RANDOM_PALETTE = [
  '#A3FF12', '#FF5E7E', '#A855F7', '#22C55E',
  '#FACC15', '#F97316', '#EC4899', '#BEFF52',
  '#6366F1', '#84CC16', '#FB7185', '#4F8BFF',
  '#F59E0B', '#34D399', '#C084FC', '#60A5FA'
].map((hex) => ({ hex, rgb: hexToNormRgb(hex) }));

export function computeDefaultEnvSpread(projW = 1280, projH = 720, isCelestial = false) {
  const pw = Math.max(320, Number(projW) || 1280);
  const ph = Math.max(320, Number(projH) || 720);
  const maxDim = Math.max(pw, ph);
  if (isCelestial) {
    return {
      spreadX: Math.max(2400, Math.round(pw * 2.0)),
      spreadY: Math.max(1800, Math.round(ph * 1.8)),
      spreadZ: Math.max(2600, Math.round(maxDim * 2.0))
    };
  }
  return {
    spreadX: Math.max(6800, Math.round(pw * 3.6)),
    spreadY: Math.max(4400, Math.round(ph * 2.4)),
    spreadZ: Math.max(7200, Math.round(maxDim * 3.8))
  };
}

export const ENVIRONMENT_PRESETS = [
  {
    id: 'spheres',
    label: 'Bulatan 3D',
    icon: 'bi-circle-fill',
    shape: 'sphere',
    motionMode: 'free',
    count: 64,
    dirAzimuth: 18,
    dirElevation: -15,
    speed: 95,
    gravity: 22,
    wind: 25,
    turbulence: 48,
    sizeMin: 16,
    sizeMax: 52,
    color: '#D4FF7A',
    color2: '#A3FF12',
    opacity: 0.88,
    glow: 0.35,
    additive: false
  },
  {
    id: 'snow',
    label: 'Salju',
    icon: 'bi-snow2',
    shape: 'snow',
    motionMode: 'directed',
    count: 110,
    dirAzimuth: 12,
    dirElevation: 78,
    speed: 170,
    gravity: 65,
    wind: 55,
    turbulence: 72,
    sizeMin: 8,
    sizeMax: 28,
    color: '#F8FAFC',
    color2: '#E2E8F0',
    opacity: 0.92,
    glow: 0.25,
    additive: false
  },
  {
    id: 'rain',
    label: 'Hujan',
    icon: 'bi-cloud-rain-heavy',
    shape: 'rain',
    motionMode: 'directed',
    count: 135,
    dirAzimuth: 10,
    dirElevation: 82,
    speed: 620,
    gravity: 340,
    wind: 60,
    turbulence: 18,
    sizeMin: 14,
    sizeMax: 34,
    color: '#E0F2FE',
    color2: '#60A5FA',
    opacity: 0.78,
    glow: 0.2,
    additive: false
  },
  {
    id: 'light',
    label: 'Cahaya Bokeh',
    icon: 'bi-brightness-high',
    shape: 'glow',
    motionMode: 'free',
    count: 58,
    dirAzimuth: 0,
    dirElevation: -65,
    speed: 85,
    gravity: -25,
    wind: 28,
    turbulence: 58,
    sizeMin: 24,
    sizeMax: 84,
    color: '#FDE68A',
    color2: '#A3FF12',
    opacity: 0.82,
    glow: 0.9,
    additive: true
  },
  {
    id: 'stars',
    label: 'Bintang',
    icon: 'bi-stars',
    shape: 'star',
    motionMode: 'free',
    count: 90,
    dirAzimuth: 0,
    dirElevation: 0,
    speed: 45,
    gravity: 0,
    wind: 12,
    turbulence: 34,
    sizeMin: 10,
    sizeMax: 34,
    color: '#FFFBEB',
    color2: '#93C5FD',
    opacity: 0.95,
    glow: 0.75,
    additive: true
  },
  {
    id: 'dust',
    label: 'Debu 3D',
    icon: 'bi-wind',
    shape: 'glow',
    motionMode: 'free',
    count: 95,
    dirAzimuth: 15,
    dirElevation: 5,
    speed: 55,
    gravity: 4,
    wind: 22,
    turbulence: 85,
    sizeMin: 4,
    sizeMax: 14,
    color: '#E2E8F0',
    color2: '#94A3B8',
    opacity: 0.65,
    glow: 0.45,
    additive: true
  },
  {
    id: 'embers',
    label: 'Bara Api',
    icon: 'bi-fire',
    shape: 'glow',
    motionMode: 'directed',
    count: 86,
    dirAzimuth: -8,
    dirElevation: -80,
    speed: 210,
    gravity: -120,
    wind: 44,
    turbulence: 90,
    sizeMin: 10,
    sizeMax: 32,
    color: '#FDBA74',
    color2: '#EF4444',
    opacity: 0.92,
    glow: 0.88,
    additive: true
  },
  {
    id: 'clouds',
    label: 'Awan 3D',
    icon: 'bi-clouds-fill',
    shape: 'cloud',
    motionMode: 'directed',
    count: 22,
    dirAzimuth: 90,
    dirElevation: 0,
    speed: 48,
    gravity: 0,
    wind: 18,
    turbulence: 16,
    sizeMin: 160,
    sizeMax: 340,
    color: '#FFFFFF',
    color2: '#CBD5E1',
    opacity: 0.88,
    glow: 0.15,
    additive: false
  },
  {
    id: 'moon',
    label: 'Bulan 3D',
    icon: 'bi-moon-stars-fill',
    shape: 'moon',
    motionMode: 'directed',
    count: 1,
    dirAzimuth: 65,
    dirElevation: -18,
    speed: 24,
    gravity: 0,
    wind: 0,
    turbulence: 4,
    sizeMin: 180,
    sizeMax: 240,
    color: '#F8FAFC',
    color2: '#94A3B8',
    opacity: 0.98,
    glow: 0.72,
    additive: false
  },
  {
    id: 'sun',
    label: 'Matahari 3D',
    icon: 'bi-sun-fill',
    shape: 'sun',
    motionMode: 'directed',
    count: 1,
    dirAzimuth: 70,
    dirElevation: -20,
    speed: 26,
    gravity: 0,
    wind: 0,
    turbulence: 6,
    sizeMin: 210,
    sizeMax: 270,
    color: '#FEF08A',
    color2: '#F97316',
    opacity: 1.0,
    glow: 0.95,
    additive: true
  }
];

export const TimelineEngine = {
  createTextLayer(project, startFrame = 0) {
    const len = Math.min(project.durationFrames - startFrame, project.fps * 4);
    return createBaseLayer('text', 'Title Text', project, {
      startFrame,
      endFrame: startFrame + Math.max(15, len),
      width: 600,
      height: 140,
      textProps: {
        text: 'LUKRIS STUDIO',
        fontFamily: 'sans-serif',
        fontFallback: 'system-ui, -apple-system, sans-serif',
        fontSize: 72,
        fontWeight: '800',
        italic: false,
        underline: false,
        textCase: 'normal',
        letterSpacing: 0,
        wordSpacing: 0,
        lineHeight: 1.18,
        baselineShift: 0,
        curve: 0,
        color: '#FFFFFF',
        textFillOpacity: 1,
        gradientEnabled: false,
        gradientColor2: '#A3FF12',
        gradientAngle: 135,
        align: 'center',
        margin: { top: 8, right: 18, bottom: 8, left: 18 },
        outlineEnabled: false,
        strokeColor: '#A3FF12',
        strokeWidth: 0,
        lastStrokeWidth: 4,
        strokeOpacity: 1,
        strokeGradientEnabled: false,
        strokeGradientColor2: '#7C4DFF',
        strokeGradientAngle: 135,
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowOpacity: 0.65,
        shadowBlur: 12,
        shadowDistance: 4,
        shadowAngle: 90,
        shadowOffsetX: 0,
        shadowOffsetY: 4,
        glowEnabled: false,
        glowColor: '#A3FF12',
        glowIntensity: 0,
        lastGlowIntensity: 65,
        glowRadius: 24,
        bgEnabled: false,
        bgColor: '#0B0E14',
        bgOpacity: 0.78,
        bgRadius: 16,
        bgPadding: 20,
        bgStrokeColor: '#A3FF12',
        bgStrokeWidth: 0,
        highlightColor: null
      }
    });
  },

  createShapeLayer(project, shapeType = 'rectangle', startFrame = 0, overrides = {}) {
    const fps = project.fps || 30;
    const len = Math.min((project.durationFrames || fps * 4) - startFrame, fps * 4);
    const labelMap = {
      rectangle: 'Rectangle',
      circle: 'Circle',
      ellipse: 'Ellipse',
      line: 'Line',
      cube: 'Kubus 3D',
      sphere: 'Bola 3D',
      cylinder: 'Silinder 3D',
      cone: 'Kerucut 3D',
      torus: 'Donat 3D'
    };
    const isPrimitive3D = SHAPE_3D_PRIMITIVES.has(shapeType);
    const {
      shapeProps: shapePropsOverride,
      transform: transformOverride,
      material3d: material3dOverride,
      endFrame: endFrameOverride,
      name: nameOverride,
      width: widthOverride,
      height: heightOverride,
      ...restOverrides
    } = overrides || {};
    const baseTransform = isPrimitive3D
      ? { extrudeDepth: shapeType === 'cube' ? 220 : 180, ...(transformOverride || {}) }
      : transformOverride;
    const baseMat3D = isPrimitive3D
      ? { ...MATERIAL_3D_PRESETS.metal, enabled: true, preset: 'metal', bevel: 2, castShadow: true, receiveShadow: true, ...(material3dOverride || {}) }
      : material3dOverride;
    return createBaseLayer('shape', nameOverride || labelMap[shapeType] || 'Shape', project, {
      startFrame,
      endFrame: endFrameOverride ?? (startFrame + Math.max(15, len)),
      width: widthOverride ?? (shapeType === 'ellipse' ? 320 : (isPrimitive3D ? 220 : 240)),
      height: heightOverride ?? (shapeType === 'line' ? 12 : shapeType === 'ellipse' ? 180 : (isPrimitive3D ? 220 : 240)),
      transform: baseTransform,
      material3d: baseMat3D,
      ...restOverrides,
      shapeProps: {
        shapeType,
        fillColor: isPrimitive3D ? '#60A5FA' : '#7C4DFF',
        strokeColor: '#A3FF12',
        strokeWidth: shapeType === 'line' ? 8 : (isPrimitive3D ? 0 : 3),
        cornerRadius: shapeType === 'rectangle' ? 20 : 0,
        ...(shapePropsOverride || {})
      }
    });
  },

  createLight3DLayer(project, lightType = 'spot', startFrame = 0, overrides = {}) {
    const fps = Math.max(1, project?.fps || 30);
    const len = Math.max(fps * 4, Math.min((project?.durationFrames || fps * 6) - startFrame, fps * 6));
    const preset = LIGHT_3D_PRESETS[lightType] || LIGHT_3D_PRESETS.spot;
    const safeStart = Math.max(0, Math.round(startFrame || 0));
    const lp = {
      lightType: preset.id,
      color: preset.color,
      intensity: preset.intensity,
      angle: preset.angle,
      penumbra: preset.penumbra,
      distance: preset.distance,
      castShadow: preset.castShadow,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      ...(overrides.lightProps || {})
    };
    return createBaseLayer('light3d', overrides.name || `Light · ${preset.label}`, project, {
      trackRole: 'overlay',
      startFrame: safeStart,
      endFrame: overrides.endFrame ?? (safeStart + Math.max(15, len)),
      width: 110,
      height: 110,
      transform: {
        x: 240,
        y: -260,
        z: 420,
        ...(overrides.transform || {})
      },
      ...overrides,
      lightProps: lp
    });
  },

  createModel3DLayer(project, mediaItem, startFrame = 0, overrides = {}) {
    const fps = Math.max(1, project?.fps || 30);
    const len = Math.max(fps * 4, Math.min((project?.durationFrames || fps * 6) - startFrame, fps * 6));
    const safeStart = Math.max(0, Math.round(startFrame || 0));
    const mp = {
      animClipIndex: 0,
      animSpeed: 1.0,
      animLoop: true,
      modelScale: 1.0,
      materialPreset: 'original',
      castShadow: true,
      receiveShadow: true,
      ...(overrides.modelProps || {})
    };
    return createBaseLayer('model3d', overrides.name || mediaItem?.name || 'Model 3D', project, {
      trackRole: 'overlay',
      startFrame: safeStart,
      endFrame: overrides.endFrame ?? (safeStart + Math.max(15, len)),
      mediaId: mediaItem?.id || overrides.mediaId || null,
      width: overrides.width || 340,
      height: overrides.height || 340,
      transform: {
        x: 0,
        y: 0,
        z: 0,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        ...(overrides.transform || {})
      },
      ...overrides,
      modelProps: mp
    });
  },

  createGroupLayer(project, startFrame = 0) {
    const len = Math.min(project.durationFrames - startFrame, project.fps * 5);
    return createBaseLayer('group', 'Motion Group', project, {
      startFrame,
      endFrame: startFrame + Math.max(30, len),
      width: 300,
      height: 300
    });
  },

  createEnvironmentLayer(project, presetId = 'spheres', startFrame = 0, overrides = {}) {
    const fps = Math.max(1, project?.fps || 30);
    const len = Math.max(fps * 4, Math.min((project?.durationFrames || fps * 6) - startFrame, fps * 6));
    const preset = ENVIRONMENT_PRESETS.find((p) => p.id === presetId) || ENVIRONMENT_PRESETS[0];
    const pw = Math.max(320, Number(project?.width) || 1280);
    const ph = Math.max(320, Number(project?.height) || 720);
    const isCelestial = preset.shape === 'sun' || preset.shape === 'moon';
    const defaultSpread = computeDefaultEnvSpread(pw, ph, isCelestial);
    const envProps = {
      presetId: preset.id,
      shape: preset.shape,
      motionMode: preset.motionMode || 'directed',
      count: isCelestial ? preset.count : Math.min(220, Math.round(preset.count * 1.6)),
      dirAzimuth: preset.dirAzimuth,
      dirElevation: preset.dirElevation,
      speed: preset.speed,
      gravity: preset.gravity,
      wind: preset.wind,
      turbulence: preset.turbulence,
      sizeMin: preset.sizeMin,
      sizeMax: preset.sizeMax,
      density: 1.0,
      spreadX: defaultSpread.spreadX,
      spreadY: defaultSpread.spreadY,
      spreadZ: defaultSpread.spreadZ,
      color: preset.color,
      color2: preset.color2,
      colorMode: preset.colorMode || 'dual',
      opacity: preset.opacity,
      glow: preset.glow,
      additive: Boolean(preset.additive),
      followCamera: Boolean(overrides.envProps?.followCamera),
      seed: Math.floor(Math.random() * 900000) + 1000,
      colorSeed: Math.floor(Math.random() * 900000) + 1000,
      ...(overrides.envProps || {})
    };
    return createBaseLayer('environment', overrides.name || `Env · ${preset.label}`, project, {
      trackRole: 'overlay',
      startFrame: Math.max(0, Math.round(startFrame || 0)),
      endFrame: overrides.endFrame ?? (Math.max(0, Math.round(startFrame || 0)) + Math.max(15, len)),
      width: pw,
      height: ph,
      blendMode: envProps.additive ? 'add' : 'normal',
      ...overrides,
      envProps
    });
  },

  evaluateEnvironmentParticles(layer, timeSec = 0, projW = 1280, projH = 720, camPose = null) {
    const ep = layer?.envProps || {};
    const followCam = Boolean(ep.followCamera) && Boolean(camPose);
    const camCX = followCam ? (Number(camPose.x) || 0) : 0;
    const camCY = followCam ? (Number(camPose.y) || 0) : 0;
    const camCZ = followCam ? (Number(camPose.z) || 0) : 0;
    const count = Math.max(1, Math.min(220, Math.round(Number(ep.count) || 64)));
    const seed = Math.round(Number(ep.seed) || 1337);
    const shapeHint = ep.shape || 'sphere';
    const isCelestial = shapeHint === 'sun' || shapeHint === 'moon';
    const isCloud = shapeHint === 'cloud';
    const defaultSpread = computeDefaultEnvSpread(projW, projH, isCelestial);
    const spreadX = Math.max(200, Number(ep.spreadX) || defaultSpread.spreadX);
    const spreadY = Math.max(200, Number(ep.spreadY) || defaultSpread.spreadY);
    const spreadZ = Math.max(200, Number(ep.spreadZ) || defaultSpread.spreadZ);
    const density = Math.max(0.25, Math.min(3.0, Number(ep.density) || 1.0));
    const sizeMin = Math.max(3, Number(ep.sizeMin) || 12);
    const sizeMax = Math.max(sizeMin, Number(ep.sizeMax) || 44);
    const az = ((Number(ep.dirAzimuth) || 0) * Math.PI) / 180;
    const el = ((Number(ep.dirElevation) || 0) * Math.PI) / 180;
    const speed = Math.max(0, Number(ep.speed) ?? 120);
    const gravity = Number(ep.gravity) || 0;
    const wind = Number(ep.wind) || 0;
    const turb = Math.max(0, Number(ep.turbulence) || 0);
    const baseOpacity = Math.max(0.05, Math.min(1, Number(ep.opacity) ?? 0.85));
    const shape = shapeHint;
    const motionMode = ep.motionMode === 'free' ? 'free' : 'directed';
    const colorMode = ep.randomColors === true ? 'random' : (ep.colorMode === 'random' ? 'random' : 'dual');
    const colorSeed = Math.round(Number(ep.colorSeed) || seed);
    const isContinuousCelestial = isCelestial && speed < 45 && Math.abs(gravity) < 5 && Math.abs(wind) < 5;

    const dirX = Math.cos(el) * Math.sin(az);
    const dirY = Math.sin(el);
    const dirZ = Math.cos(el) * Math.cos(az);
    const tNow = Math.max(0, Number(timeSec) || 0);

    const hash01 = (a, b, c) => {
      let x = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0;
      x = Math.imul(x ^ (x >>> 13), 1274126177);
      x = x ^ (x >>> 16);
      return (x >>> 0) / 4294967296;
    };

    const halton = (index, base) => {
      let f = 1;
      let r = 0;
      let k = index;
      while (k > 0) {
        f /= base;
        r += f * (k % base);
        k = Math.floor(k / base);
      }
      return r;
    };

    const smoothstep01 = (v) => {
      const c = Math.max(0, Math.min(1, v));
      return c * c * (3 - 2 * c);
    };

    const wrapUnit = (u) => ((((u % 1) + 1) % 1) - 0.5);
    const wrapSigned = (v, span) => ((((v + span * 0.5) % span) + span) % span) - span * 0.5;

    // Keep spatial bounds governed solely by Luas Area 3D (spreadX/Y/Z); never shrink box when density rises
    const effSpreadX = Math.max(140, spreadX);
    const effSpreadY = Math.max(140, isCloud ? spreadY * 0.55 : spreadY);
    const effSpreadZ = Math.max(140, spreadZ);
    const yCloudOffset = isCloud ? -(spreadY * 0.12) : 0;

    const baseEffY = Math.max(140, isCloud ? defaultSpread.spreadY * 0.55 : defaultSpread.spreadY);
    const baseVol = Math.max(1, defaultSpread.spreadX * baseEffY * defaultSpread.spreadZ);
    const effVol = Math.max(1, effSpreadX * effSpreadY * effSpreadZ);
    const volRatio = effVol / baseVol;

    // Continuously scale active particle count with both Kerapatan (density) and Luas Area 3D volume
    const targetFloatCount = isCelestial
      ? count
      : Math.max(1, Math.min(340, count * density * Math.pow(volRatio, 0.48)));
    const actualCount = Math.max(1, Math.ceil(targetFloatCount));
    const tailFrac = (!isCelestial && targetFloatCount > 1)
      ? (targetFloatCount - Math.floor(targetFloatCount))
      : 0;
    const tailAlpha = tailFrac > 0.0001 ? tailFrac : 1;

    const haltonShift = Math.abs(seed) % 37;
    const particles = new Array(actualCount);
    for (let i = 0; i < actualCount; i++) {
      let pDirX = dirX;
      let pDirY = dirY;
      let pDirZ = dirZ;
      if (motionMode === 'free') {
        const fAz = hash01(seed, i, 10) * Math.PI * 2;
        const fEl = (hash01(seed, i, 11) - 0.5) * Math.PI;
        pDirX = Math.cos(fEl) * Math.sin(fAz);
        pDirY = Math.sin(fEl);
        pDirZ = Math.cos(fEl) * Math.cos(fAz);
      }

      const speedScale = 0.65 + hash01(seed, i, 6) * 0.7;
      const phaseW = hash01(seed, i, 7) * Math.PI * 2;
      const freeBoost = motionMode === 'free' ? 1.35 : 1.0;
      const curlAmp = turb * freeBoost;
      let curlX = 0;
      let curlY = 0;
      let curlZ = 0;
      if (curlAmp > 0.001) {
        curlX = (Math.sin(tNow * (motionMode === 'free' ? 1.65 : 2.1) + phaseW + i * 0.37) * 0.72 +
          Math.cos(tNow * 3.15 + phaseW * 1.9 + i * 0.83) * 0.28) * curlAmp;
        curlY = (Math.cos(tNow * (motionMode === 'free' ? 1.35 : 1.7) + phaseW * 1.3 + i * 0.29) * 0.72 +
          Math.sin(tNow * 2.45 + phaseW * 2.1 + i * 0.61) * 0.28) * (curlAmp * 0.45);
        curlZ = (Math.sin(tNow * (motionMode === 'free' ? 1.25 : 1.5) + phaseW * 0.8 + i * 0.53) * 0.72 +
          Math.cos(tNow * 2.75 + phaseW * 1.4 + i * 0.47) * 0.28) * curlAmp;
      }

      let px;
      let py;
      let pz;
      let cycle = 0;
      let alpha = baseOpacity;
      let vyNow = pDirY * speed * speedScale;
      let vxNow = pDirX * speed * speedScale + wind;

      if (isCelestial) {
        const life = 14.0 + hash01(seed, i, 1) * 4.0;
        const phaseOffset = hash01(seed, i, 2) * 3.0;
        const rawT = tNow + phaseOffset;
        cycle = isContinuousCelestial ? 0 : Math.floor(rawT / life);
        const u = isContinuousCelestial ? ((rawT % life) / life) : ((rawT - cycle * life) / life);
        const elapsed = isContinuousCelestial ? tNow : u * life;
        const rx = hash01(seed + cycle * 31, i, 3) - 0.5;
        const rz = hash01(seed + cycle * 43, i, 5) - 0.5;
        const sideSign = rx >= 0 ? 1 : -1;
        const x0 = sideSign * Math.max(projW * 0.36, Math.abs(rx) * spreadX * 0.72);
        const y0 = -Math.min(spreadY * 0.28, Math.max(220, projH * 0.44)) * (0.75 + 0.45 * hash01(seed + cycle * 13, i, 12));
        const z0 = -Math.min(spreadZ * 0.32, Math.max(380, Math.max(projW, projH) * 0.55)) + rz * spreadZ * 0.22;
        const driftX = isContinuousCelestial ? Math.sin(tNow * Math.max(0.08, speed * 0.008) + phaseW) * (speed * 2.4) * pDirX : vxNow * elapsed;
        const driftY = isContinuousCelestial ? Math.sin(tNow * Math.max(0.08, speed * 0.008) + phaseW * 0.7) * (speed * 1.8) * pDirY : (vyNow * elapsed + 0.5 * gravity * elapsed * elapsed);
        const driftZ = isContinuousCelestial ? Math.cos(tNow * Math.max(0.07, speed * 0.006) + phaseW) * (speed * 2.0) * pDirZ : (pDirZ * speed * speedScale) * elapsed;
        px = x0 + driftX + curlX;
        py = y0 + driftY + curlY;
        pz = z0 + driftZ + curlZ;
        const fadeIn = isContinuousCelestial ? 1 : smoothstep01(u / 0.12);
        const fadeOut = isContinuousCelestial ? 1 : (1 - smoothstep01((u - 0.85) / 0.15));
        alpha = Math.max(0, Math.min(1, baseOpacity * fadeIn * fadeOut));
      } else {
        // Low-discrepancy 3D Halton sampling guarantees uniform fill & zero teleport when sliders move
        const hx = halton(i + 1 + haltonShift, 2);
        const hy = halton(i + 1 + haltonShift, 3);
        const hz = halton(i + 1 + haltonShift, 5);
        const jx = (hash01(seed, i, 3) - 0.5) * 0.28;
        const jy = (hash01(seed, i, 4) - 0.5) * 0.28;
        const jz = (hash01(seed, i, 5) - 0.5) * 0.28;
        const x0 = wrapUnit(hx + jx) * effSpreadX;
        const y0 = wrapUnit(hy + jy) * effSpreadY;
        const z0 = wrapUnit(hz + jz) * effSpreadZ;

        vyNow = pDirY * speed * speedScale + gravity * 0.65;
        const vzNow = pDirZ * speed * speedScale;
        const rawX = x0 + vxNow * tNow + curlX;
        const rawY = y0 + vyNow * tNow + curlY;
        const rawZ = z0 + vzNow * tNow + curlZ;
        const wxCycle = Math.floor(((rawX - camCX) + effSpreadX * 0.5) / effSpreadX);
        const wyCycle = Math.floor(((rawY - camCY) + effSpreadY * 0.5) / effSpreadY);
        const wzCycle = Math.floor(((rawZ - camCZ) + effSpreadZ * 0.5) / effSpreadZ);
        cycle = ((wxCycle * 73856093) ^ (wyCycle * 19349663) ^ (wzCycle * 83492791)) | 0;
        const relX = wrapSigned(rawX - camCX, effSpreadX);
        const wrappedY = wrapSigned(rawY - camCY, effSpreadY);
        const relZ = wrapSigned(rawZ - camCZ, effSpreadZ);
        px = camCX + relX;
        py = camCY + wrappedY + yCloudOffset;
        pz = camCZ + relZ;

        // Zero-pop cubic Hermite fade on all active wrap axes down to exact 0.0
        const edgeDistX = effSpreadX * 0.5 - Math.abs(relX);
        const edgeDistY = effSpreadY * 0.5 - Math.abs(wrappedY);
        const edgeDistZ = effSpreadZ * 0.5 - Math.abs(relZ);
        const marginX = Math.max(24, effSpreadX * 0.16);
        const marginY = Math.max(24, effSpreadY * 0.16);
        const marginZ = Math.max(24, effSpreadZ * 0.18);
        const fadeX = (Math.abs(vxNow) > 0.5 || curlAmp > 0.5) ? smoothstep01(edgeDistX / marginX) : 1;
        const fadeY = (Math.abs(vyNow) > 0.5 || curlAmp > 0.5) ? smoothstep01(edgeDistY / marginY) : 1;
        const fadeZ = (Math.abs(vzNow) > 0.5 || curlAmp > 0.5) ? smoothstep01(edgeDistZ / marginZ) : 1;
        const edgeFade = fadeX * fadeY * fadeZ;
        const twinkle = shape === 'star' ? (0.55 + 0.45 * Math.sin(tNow * 5.2 + phaseW * 2)) : 1;
        const tailMul = (i === actualCount - 1) ? tailAlpha : 1;
        alpha = Math.max(0, Math.min(1, baseOpacity * edgeFade * twinkle * tailMul));
      }

      const size = sizeMin + hash01(seed, i, 8) * (sizeMax - sizeMin);
      const colorMix = hash01(seed, i, 9) > 0.45;
      const isSnow = shape === 'snow';
      const variantRoll = hash01(seed, i, 15);
      const spriteCell = isSnow
        ? (variantRoll < 0.45 ? 0 : variantRoll < 0.70 ? 1 : variantRoll < 0.90 ? 2 : 3)
        : 0;
      const tumblePitch = isSnow
        ? (hash01(seed, i, 16) * Math.PI * 2 + tNow * (0.9 + hash01(seed, i, 17) * 1.4))
        : 0;
      const tiltAngle = shape === 'rain'
        ? Math.atan2(vyNow, vxNow || 0.001) - Math.PI / 2
        : (isSnow
            ? (hash01(seed, i, 19) * Math.PI * 2 + Math.sin(tNow * 0.8 + phaseW) * 0.45 + tNow * (hash01(seed, i, 20) - 0.5) * 1.1)
            : 0);
      let colorHex = null;
      let colorRgb = null;
      if (colorMode === 'random') {
        const palEntry = ENVIRONMENT_RANDOM_PALETTE[
          Math.floor(hash01(colorSeed, i, 14) * ENVIRONMENT_RANDOM_PALETTE.length) % ENVIRONMENT_RANDOM_PALETTE.length
        ];
        colorHex = palEntry.hex;
        colorRgb = palEntry.rgb;
      }

      particles[i] = {
        id: i,
        cycle,
        x: px,
        y: py,
        z: pz,
        size,
        alpha,
        tiltAngle,
        spriteCell,
        tumblePitch,
        useAltColor: colorMix,
        colorHex,
        colorRgb
      };
    }
    return particles;
  },

  createAdjustmentLayer(project, startFrame = 0, options = {}) {
    const fps = project.fps || 30;
    const avail = Math.max(30, (project.durationFrames || fps * 4) - startFrame);
    const requestedLen = Number(options.durationFrames);
    const len = Number.isFinite(requestedLen) && requestedLen >= 15
      ? Math.round(requestedLen)
      : Math.min(avail, fps * 4);
    const safeStart = Math.max(0, Math.round(startFrame || 0));
    const adjKind = options.adjustmentKind || (options.vfx || options.vfxStack ? 'effect' : options.filterId ? 'filter' : 'adjust');
    const defaultName = adjKind === 'filter'
      ? 'Filter'
      : adjKind === 'effect'
        ? 'Effect FX'
        : 'Adjustment FX';
    const layer = createBaseLayer('adjustment', options.name || defaultName, project, {
      adjustmentKind: adjKind,
      trackRole: 'overlay',
      startFrame: safeStart,
      endFrame: safeStart + Math.max(15, len),
      width: project.width || 1280,
      height: project.height || 720,
      filterId: options.filterId || 'normal',
      filterIntensity: options.filterIntensity ?? 1.0,
      fx: options.fx || undefined,
      vfx: options.vfx || undefined,
      vfxStack: options.vfxStack || undefined
    });
    if (options.vfxStack && options.vfxStack.length > 0) {
      layer._vfxStackExplicit = true;
      this.normalizeLayerVfxStack(layer);
    }
    return layer;
  },

  createMediaLayer(project, mediaItem, startFrame = 0, overrides = {}) {
    if (mediaItem?.type === 'model3d') {
      return this.createModel3DLayer(project, mediaItem, startFrame, overrides);
    }
    const fps = project.fps || 30;
    const rawDurFrames = Math.max(15, Math.round(((mediaItem.durationMs || 4000) / 1000) * fps));
    const endFrame = startFrame + rawDurFrames;

    // Fit cleanly into canvas while preserving aspect ratio (Main/first visual fills canvas; Overlay uses 85% margin)
    const cw = project.width || 1280;
    const ch = project.height || 720;
    const mw = mediaItem.width || 640;
    const mh = mediaItem.height || 360;
    const role = mediaItem.type === 'audio'
      ? null
      : (overrides.trackRole === 'main' ? 'main' : (overrides.trackRole ?? null));
    const isOverlayPiP = role === 'overlay' && !overrides.fillCanvas;
    const maxW = isOverlayPiP ? cw * 0.85 : cw;
    const maxH = isOverlayPiP ? ch * 0.85 : ch;
    const fitScale = mediaItem.type === 'audio'
      ? 1
      : isOverlayPiP
        ? Math.min(maxW / mw, maxH / mh, 1)
        : Math.min(maxW / mw, maxH / mh);

    return createBaseLayer(mediaItem.type, mediaItem.name || 'Media Clip', project, {
      trackRole: role,
      startFrame,
      endFrame: Math.max(startFrame + 15, endFrame),
      mediaId: mediaItem.id,
      width: Math.round(mw * fitScale),
      height: Math.round(mh * fitScale),
      audioProps: mediaItem.type === 'audio' || mediaItem.type === 'video'
        ? {
            volume: 1.0,
            fadeInFrames: 0,
            fadeOutFrames: 0,
            muted: false,
            voiceEffect: 'none',
            reduceNoise: false,
            normalize: false
          }
        : null
    });
  },

  CAMERA_PROPS: ['x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'zoom'],

  getCameraLayer(project) {
    return project?.layers?.find((l) => l && l.type === 'camera') || null;
  },

  createCameraLayer(project, options = {}) {
    const fps = Math.max(1, project?.fps || 30);
    const maxCamKf = Math.max(0, ...KeyframeEngine.getAllCameraKeyframeFrames(project?.camera));
    let contentEnd = 0;
    if (Array.isArray(project?.layers)) {
      for (const l of project.layers) {
        if (!l || l.type === 'camera') continue;
        const ef = Math.max(0, Math.round(Number(l.endFrame) || 0));
        if (ef > contentEnd) contentEnd = ef;
      }
    }
    const endF = Math.max(maxCamKf, contentEnd || (project?.durationFrames || fps * 4));
    return createBaseLayer('camera', options.name || '3D Camera Rec', project, {
      trackRole: 'overlay',
      startFrame: options.startFrame ?? 0,
      endFrame: options.endFrame ?? endF,
      ...options
    });
  },

  syncCameraToLayer(project, camLayer = null) {
    const layer = camLayer || this.getCameraLayer(project);
    if (!layer || !project?.camera) return null;
    if (!layer.keyframes) layer.keyframes = {};
    let maxFrame = 0;
    for (const prop of this.CAMERA_PROPS) {
      const list = project.camera.keyframes?.[prop];
      if (Array.isArray(list) && list.length > 0) {
        layer.keyframes[prop] = deepClone(list).sort((a, b) => a.frame - b.frame);
        maxFrame = Math.max(maxFrame, layer.keyframes[prop][layer.keyframes[prop].length - 1].frame);
      } else {
        layer.keyframes[prop] = [];
      }
    }
    if (maxFrame > (layer.endFrame || 0)) {
      layer.endFrame = maxFrame;
      this.ensureProjectDuration(project, maxFrame);
    }
    return layer;
  },

  syncLayerToCamera(project, camLayer = null) {
    const layer = camLayer || this.getCameraLayer(project);
    if (!layer || !project?.camera) return false;
    if (!project.camera.keyframes) {
      project.camera.keyframes = { x: [], y: [], z: [], rotX: [], rotY: [], rotZ: [], zoom: [] };
    }
    let hasAny = false;
    for (const prop of this.CAMERA_PROPS) {
      const list = layer.keyframes?.[prop];
      if (Array.isArray(list) && list.length > 0) {
        project.camera.keyframes[prop] = deepClone(list).sort((a, b) => a.frame - b.frame);
        hasAny = true;
      } else {
        project.camera.keyframes[prop] = [];
      }
    }
    if (hasAny) project.camera.enabled = true;
    return true;
  },

  getOrCreateCameraLayer(project, options = {}) {
    if (!project) return null;
    let camLayer = this.getCameraLayer(project);
    if (!camLayer) {
      camLayer = this.createCameraLayer(project, options);
      camLayer.kfExpanded = options.kfExpanded !== undefined ? Boolean(options.kfExpanded) : false;
      project.layers.unshift(camLayer);
      this.normalizeTrackZOrder(project);
    } else if (options.kfExpanded !== undefined) {
      camLayer.kfExpanded = Boolean(options.kfExpanded);
    }
    this.syncCameraToLayer(project, camLayer);
    return camLayer;
  },

  computeMatchedCanvasDimensions(mediaW, mediaH) {
    const w = Number(mediaW) || 0;
    const h = Number(mediaH) || 0;
    if (w <= 0 || h <= 0) return { width: 1920, height: 1080, matchedPreset: '16:9' };
    const ratio = w / h;
    const standardPresets = [
      { width: 1080, height: 1920, ratio: 9 / 16, label: '9:16' },
      { width: 1920, height: 1080, ratio: 16 / 9, label: '16:9' },
      { width: 1080, height: 1080, ratio: 1, label: '1:1' },
      { width: 1080, height: 1350, ratio: 4 / 5, label: '4:5' },
      { width: 1080, height: 1440, ratio: 3 / 4, label: '3:4' },
      { width: 1440, height: 1080, ratio: 4 / 3, label: '4:3' },
      { width: 1920, height: 816, ratio: 1920 / 816, label: '2.35:1' }
    ];
    for (const p of standardPresets) {
      if (Math.abs(ratio - p.ratio) / p.ratio <= 0.012) {
        return { width: p.width, height: p.height, matchedPreset: p.label };
      }
    }
    const toEven = (n) => Math.max(240, Math.round(n / 2) * 2);
    if (h > w) {
      const ch = Math.min(2560, toEven(1080 / ratio));
      const cw = toEven(ch * ratio);
      return { width: cw, height: ch, matchedPreset: 'custom' };
    }
    const cw = Math.min(2560, toEven(1080 * ratio));
    const ch = toEven(cw / ratio);
    return { width: cw, height: ch, matchedPreset: 'custom' };
  },

  selectLayersByPlayheadSide(project, side, playheadFrame = 0) {
    if (!project || !Array.isArray(project.layers)) return [];
    const f = Math.max(0, Math.round(Number(playheadFrame) || 0));
    const isLeft = side === 'left';
    return project.layers.filter((l) => {
      if (!l || l.type === 'camera') return false;
      const s = Number(l.startFrame) || 0;
      const e = Number(l.endFrame) || 0;
      return isLeft ? (f > 0 && s < f) : (e > f || s >= f);
    });
  },

  shouldAutoMatchFirstMedia(project, existingLayersSnapshot = null) {
    if (!project) return false;
    if (project.settings?.ratioLockedByUser === true) return false;
    const layers = Array.isArray(existingLayersSnapshot) ? existingLayersSnapshot : (project.layers || []);
    return !layers.some((l) => l && (l.type === 'video' || l.type === 'image'));
  },

  applyAutoRatioFromMedia(project, mediaW, mediaH, force = false) {
    if (!project) return false;
    if (!force && project.settings?.ratioLockedByUser === true) return false;
    const w = Number(mediaW) || 0;
    const h = Number(mediaH) || 0;
    if (w <= 0 || h <= 0) return false;
    const dims = this.computeMatchedCanvasDimensions(w, h);
    const changed = project.width !== dims.width || project.height !== dims.height;
    project.width = dims.width;
    project.height = dims.height;
    if (!project.settings) project.settings = {};
    project.settings.autoMatchedRatioLabel = dims.matchedPreset;
    return changed;
  },

  normalizeVideoFps(rawFps) {
    const num = Number(rawFps);
    if (!Number.isFinite(num) || num <= 0.5) return 0;
    const clamped = Math.max(1, Math.min(240, num));
    const standardRates = [12, 15, 24, 25, 30, 48, 50, 60, 72, 90, 120, 144, 240];
    for (const s of standardRates) {
      if (Math.abs(clamped - s) <= 0.45) return s;
    }
    return Math.round(clamped);
  },

  shouldAutoMatchFirstVideoFps() {
    // Master Timeline FPS (30/60/90/120) stands alone and must not be altered based on video count.
    return false;
  },

  rescaleProjectFps(project, nextFps) {
    if (!project) return false;
    const targetFps = Math.max(1, Math.min(240, Math.round(Number(nextFps) || 60)));
    const oldFps = Math.max(1, Number(project.fps) || 60);
    if (oldFps === targetFps) {
      project.fps = targetFps;
      return false;
    }

    const scale = targetFps / oldFps;
    const scaleFrame = (f) => Math.max(0, Math.round((Number(f) || 0) * scale));
    const scaleKeyframeMap = (kfMap) => {
      if (!kfMap || typeof kfMap !== 'object') return;
      for (const prop of Object.keys(kfMap)) {
        const list = kfMap[prop];
        if (!Array.isArray(list) || list.length === 0) continue;
        const scaled = list
          .map((kf) => (kf ? { ...kf, frame: scaleFrame(kf.frame) } : kf))
          .filter(Boolean)
          .sort((a, b) => a.frame - b.frame);
        const deduped = [];
        for (const kf of scaled) {
          if (deduped.length > 0 && deduped[deduped.length - 1].frame === kf.frame) {
            deduped[deduped.length - 1] = kf;
          } else {
            deduped.push(kf);
          }
        }
        kfMap[prop] = deduped;
      }
    };

    if (Number.isFinite(Number(project.durationFrames))) {
      project.durationFrames = Math.max(Math.max(15, targetFps), scaleFrame(project.durationFrames));
    }

    if (Array.isArray(project.layers)) {
      for (const l of project.layers) {
        if (!l) continue;
        const oldStart = Number(l.startFrame) || 0;
        const oldEnd = Number(l.endFrame) || oldStart;
        const newStart = scaleFrame(oldStart);
        const newLen = Math.max(1, Math.round(Math.max(1, oldEnd - oldStart) * scale));
        l.startFrame = newStart;
        l.endFrame = newStart + newLen;
        if (Number.isFinite(Number(l.mediaOffsetFrames))) {
          l.mediaOffsetFrames = scaleFrame(l.mediaOffsetFrames);
        }
        if (l.transitions) {
          if (Number.isFinite(Number(l.transitions.inFrames))) {
            l.transitions.inFrames = Math.max(0, Math.round(Number(l.transitions.inFrames) * scale));
          }
          if (Number.isFinite(Number(l.transitions.outFrames))) {
            l.transitions.outFrames = Math.max(0, Math.round(Number(l.transitions.outFrames) * scale));
          }
        }
        if (l.audioProps) {
          if (Number.isFinite(Number(l.audioProps.fadeInFrames))) {
            l.audioProps.fadeInFrames = Math.max(0, Math.round(Number(l.audioProps.fadeInFrames) * scale));
          }
          if (Number.isFinite(Number(l.audioProps.fadeOutFrames))) {
            l.audioProps.fadeOutFrames = Math.max(0, Math.round(Number(l.audioProps.fadeOutFrames) * scale));
          }
        }
        scaleKeyframeMap(l.keyframes);
      }
    }

    if (project.camera?.keyframes) {
      scaleKeyframeMap(project.camera.keyframes);
    }

    if (Array.isArray(project.markers)) {
      project.markers = project.markers.map((m) =>
        typeof m === 'number' ? scaleFrame(m) : (m && typeof m === 'object' ? { ...m, frame: scaleFrame(m.frame) } : m)
      );
    }
    if (Array.isArray(project.beatMarkers)) {
      project.beatMarkers = project.beatMarkers.map((m) => scaleFrame(m));
    }

    project.fps = targetFps;
    return true;
  },

  applyAutoFpsFromVideo(project, mediaFps, force = false) {
    if (!project) return { changed: false, prevFps: 60, fps: 60 };
    const prevFps = Math.max(1, Number(project.fps) || 60);
    if (!force) {
      // Every video preserves its own Source FPS; Master Timeline FPS remains independent.
      return { changed: false, prevFps, fps: prevFps };
    }
    const targetFps = this.normalizeVideoFps(mediaFps);
    if (targetFps <= 0) {
      return { changed: false, prevFps, fps: prevFps };
    }
    const changed = this.rescaleProjectFps(project, targetFps);
    return { changed, prevFps, fps: targetFps };
  },

  intervalsOverlap(aStart, aEnd, bStart, bEnd) {
    return aStart < bEnd && aEnd > bStart;
  },

  getOverlayLaneTypeKey(layer) {
    if (!layer) return 'single:unknown';
    const isSticker = layer.type === 'image' && (
      Boolean(layer.isSticker) ||
      Boolean(layer.stickerSource) ||
      String(layer.name || '').toLowerCase().includes('stiker')
    );
    if (isSticker) return 'sticker';
    if (layer.type === 'text' || layer.type === 'shape' || layer.type === 'image' || layer.type === 'video' || layer.type === 'adjustment') {
      return layer.type;
    }
    return `single:${layer.id}`;
  },

  isMergeableOverlayLayer(layer) {
    if (!layer || layer.trackRole === 'main' || layer.type === 'audio') return false;
    return !this.getOverlayLaneTypeKey(layer).startsWith('single:');
  },

  buildOverlayRows(project) {
    if (!project || !Array.isArray(project.layers)) return [];
    const rows = [];
    const rowById = new Map();
    for (let idx = 0; idx < project.layers.length; idx++) {
      const l = project.layers[idx];
      if (!l || l.trackRole === 'main' || l.type === 'audio') continue;
      const typeKey = this.getOverlayLaneTypeKey(l);
      const mergeable = !typeKey.startsWith('single:');
      if (!mergeable) {
        const soloId = `srow_${l.id}`;
        l.overlayRowId = soloId;
        const row = { rowId: soloId, typeKey, layers: [l], topLayerIndex: idx, mergeable: false };
        rows.push(row);
        rowById.set(soloId, row);
        continue;
      }
      let targetRowId = l.overlayRowId || uid('orow');
      let existingRow = rowById.get(targetRowId) || null;
      if (!existingRow) {
        l.overlayRowId = targetRowId;
        const row = { rowId: targetRowId, typeKey, layers: [l], topLayerIndex: idx, mergeable: true };
        rows.push(row);
        rowById.set(targetRowId, row);
      } else if (
        existingRow.typeKey !== typeKey ||
        existingRow.layers.some((sib) => this.intervalsOverlap(l.startFrame, l.endFrame, sib.startFrame, sib.endFrame))
      ) {
        targetRowId = uid('orow');
        l.overlayRowId = targetRowId;
        const row = { rowId: targetRowId, typeKey, layers: [l], topLayerIndex: idx, mergeable: true };
        rows.push(row);
        rowById.set(targetRowId, row);
      } else {
        existingRow.layers.push(l);
      }
    }
    for (const r of rows) {
      if (r.layers.length > 1) {
        r.layers.sort((a, b) => (a.startFrame - b.startFrame) || (a.endFrame - b.endFrame));
      }
    }
    return rows;
  },

  findCompatibleFreeOverlayRowId(project, layer, startFrame, endFrame, excludeLayerId = null) {
    if (!this.isMergeableOverlayLayer(layer)) return null;
    const typeKey = this.getOverlayLaneTypeKey(layer);
    const rows = this.buildOverlayRows(project);
    for (const r of rows) {
      if (!r.mergeable || r.typeKey !== typeKey) continue;
      const hasOverlap = r.layers.some((sib) =>
        sib.id !== excludeLayerId && this.intervalsOverlap(startFrame, endFrame, sib.startFrame, sib.endFrame)
      );
      if (!hasOverlap) return r.rowId;
    }
    return null;
  },

  getOverlayRowSiblings(project, layer, rowIdOverride = null) {
    if (!project || !Array.isArray(project.layers) || !layer) return [];
    if (!this.isMergeableOverlayLayer(layer)) return [];
    const targetRowId = rowIdOverride || layer.overlayRowId;
    if (!targetRowId) return [];
    const typeKey = this.getOverlayLaneTypeKey(layer);
    return project.layers
      .filter((l) =>
        l &&
        l.id !== layer.id &&
        l.trackRole !== 'main' &&
        l.type !== 'audio' &&
        l.overlayRowId === targetRowId &&
        this.getOverlayLaneTypeKey(l) === typeKey
      )
      .sort((a, b) => (a.startFrame - b.startFrame) || (a.endFrame - b.endFrame));
  },

  resolveNonOverlappingRowStart(project, movingLayerId, len, desiredStart, rowIdOverride = null) {
    const safeLen = Math.max(5, Math.round(len || 5));
    const raw = Math.max(0, Math.round(desiredStart || 0));
    const movingLayer = project?.layers?.find((l) => l.id === movingLayerId);
    if (!movingLayer) return raw;
    const others = this.getOverlayRowSiblings(project, movingLayer, rowIdOverride);
    if (others.length === 0) return raw;

    const slots = [];
    let cursor = 0;
    for (const c of others) {
      if (c.startFrame - cursor >= safeLen) {
        slots.push([cursor, c.startFrame - safeLen]);
      }
      cursor = Math.max(cursor, c.endFrame);
    }
    slots.push([cursor, Infinity]);

    let bestStart = cursor;
    let bestDist = Infinity;
    for (const [minS, maxS] of slots) {
      const clamped = Math.max(minS, Math.min(maxS, raw));
      const dist = Math.abs(clamped - raw);
      if (dist < bestDist) {
        bestDist = dist;
        bestStart = clamped;
      }
    }
    return bestStart;
  },

  detachLayerToNewOverlayRow(project, layerId) {
    const layer = project?.layers?.find((l) => l.id === layerId);
    if (!layer || layer.trackRole === 'main' || layer.type === 'audio') return false;
    const sibs = this.getOverlayRowSiblings(project, layer);
    if (sibs.length === 0) return false;
    layer.overlayRowId = uid('orow');
    return true;
  },

  addLayer(project, layer, options = {}) {
    if (layer && layer.trackRole !== 'main' && layer.type !== 'audio') {
      if (this.isMergeableOverlayLayer(layer)) {
        if (!layer.overlayRowId || options.forceNewRow) {
          layer.overlayRowId = options.forceNewRow
            ? uid('orow')
            : (this.findCompatibleFreeOverlayRowId(project, layer, layer.startFrame, layer.endFrame, layer.id) || uid('orow'));
        }
      } else {
        layer.overlayRowId = `srow_${layer.id}`;
      }
    }
    project.layers.unshift(layer);
    this.ensureProjectDuration(project, layer.endFrame);
    return layer;
  },

  deleteLayer(project, layerId) {
    const idx = project.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return false;
    const removed = project.layers[idx];
    // Ungroup any children, tracking pins, and template companion links first
    project.layers.forEach((l) => {
      if (l.parentId === layerId) l.parentId = null;
      if (l.pinnedSourceLayerId === layerId) l.pinnedSourceLayerId = null;
      if (l.companionOfLayerId === layerId) l.companionOfLayerId = null;
    });
    project.layers.splice(idx, 1);
    if (removed?.type === 'camera' && project.camera) {
      project.camera.keyframes = { x: [], y: [], z: [], rotX: [], rotY: [], rotZ: [], zoom: [] };
    }
    return true;
  },

  duplicateLayer(project, layerId) {
    const idx = project.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return null;
    const copy = deepClone(project.layers[idx]);
    copy.id = uid('layer');
    copy.name = `${copy.name} Copy`;
    if (copy.trackRole !== 'main' && copy.type !== 'audio') {
      copy.overlayRowId = this.isMergeableOverlayLayer(copy) ? uid('orow') : `srow_${copy.id}`;
    }
    if (copy.type !== 'adjustment' && copy.type !== 'audio' && copy.type !== 'camera' && copy.type !== 'environment') {
      copy.transform.x += 24;
      copy.transform.y += 24;
    }
    project.layers.splice(idx, 0, copy);
    return copy;
  },

  reorderLayer(project, layerId, direction) {
    const idx = project.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return false;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= project.layers.length) return false;
    const [item] = project.layers.splice(idx, 1);
    project.layers.splice(targetIdx, 0, item);
    return true;
  },

  moveLayerToIndex(project, layerId, targetIdx) {
    const idx = project.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return false;
    const clamped = Math.max(0, Math.min(project.layers.length - 1, targetIdx));
    if (idx === clamped) return false;
    const [item] = project.layers.splice(idx, 1);
    project.layers.splice(clamped, 0, item);
    return true;
  },

  assignToGroup(project, layerId, groupId) {
    const layer = project.layers.find((l) => l.id === layerId);
    if (!layer || layer.id === groupId) return false;
    if (layer.type === 'group') return false;
    layer.parentId = groupId || null;
    return true;
  },

  groupSelectedLayers(project, layerIds) {
    const valid = project.layers.filter((l) => layerIds.includes(l.id) && l.type !== 'group');
    if (valid.length === 0) return null;
    const minStart = Math.min(...valid.map((l) => l.startFrame));
    const maxEnd = Math.max(...valid.map((l) => l.endFrame));
    const group = this.createGroupLayer(project, minStart);
    group.endFrame = maxEnd;
    project.layers.unshift(group);
    valid.forEach((l) => { l.parentId = group.id; });
    return group;
  },

  ungroupChildren(project, groupId) {
    project.layers.forEach((l) => {
      if (l.parentId === groupId) l.parentId = null;
    });
  },

  _cleanupOrphanTimelineGroups(project) {
    if (!Array.isArray(project?.layers)) return;
    const counts = new Map();
    for (const l of project.layers) {
      if (l?.groupId) {
        counts.set(l.groupId, (counts.get(l.groupId) || 0) + 1);
      }
    }
    for (const l of project.layers) {
      if (l?.groupId && (counts.get(l.groupId) || 0) < 2) {
        l.groupId = null;
      }
    }
  },

  groupTimelineLayers(project, layerIds) {
    if (!project || !Array.isArray(project.layers) || !Array.isArray(layerIds)) return null;
    const idSet = new Set(layerIds);
    const valid = project.layers.filter((l) => idSet.has(l.id) && l.type !== 'group');
    if (valid.length < 2) return null;
    const groupId = uid('tgrp');
    for (const l of valid) {
      l.groupId = groupId;
    }
    this._cleanupOrphanTimelineGroups(project);
    return {
      groupId,
      count: valid.length,
      layerIds: valid.map((l) => l.id)
    };
  },

  ungroupTimelineLayers(project, layerIds) {
    if (!project || !Array.isArray(project.layers) || !Array.isArray(layerIds)) return 0;
    const idSet = new Set(layerIds);
    const touchedGroups = new Set();
    let count = 0;
    for (const l of project.layers) {
      if (idSet.has(l.id) && l.groupId) {
        touchedGroups.add(l.groupId);
        l.groupId = null;
        count++;
      }
    }
    if (touchedGroups.size > 0) {
      this._cleanupOrphanTimelineGroups(project);
    }
    return count;
  },

  getTimelineGroupSiblings(project, layerIds) {
    if (!project || !Array.isArray(project.layers)) return [];
    const ids = Array.isArray(layerIds) ? layerIds : [...(layerIds || [])];
    const idSet = new Set(ids);
    const groupIds = new Set();
    for (const l of project.layers) {
      if (idSet.has(l.id) && l.groupId) {
        groupIds.add(l.groupId);
      }
    }
    return project.layers.filter((l) => idSet.has(l.id) || (l.groupId && groupIds.has(l.groupId)));
  },

  detachAudioFromVideo(project, videoLayerId) {
    const vidLayer = project.layers.find((l) => l.id === videoLayerId);
    if (!vidLayer || vidLayer.type !== 'video' || !vidLayer.mediaId) return null;
    const ap = vidLayer.audioProps || {};
    const audioLayer = createBaseLayer('audio', `${vidLayer.name} (Audio)`, project, {
      trackRole: null,
      startFrame: vidLayer.startFrame,
      endFrame: vidLayer.endFrame,
      mediaId: vidLayer.mediaId,
      speedCurve: vidLayer.speedCurve || 'none',
      customSpeedCurve: Array.isArray(vidLayer.customSpeedCurve) ? deepClone(vidLayer.customSpeedCurve) : null,
      reversed: Boolean(vidLayer.reversed),
      audioProps: {
        volume: ap.volume ?? 1.0,
        fadeInFrames: ap.fadeInFrames ?? 0,
        fadeOutFrames: ap.fadeOutFrames ?? 0,
        muted: false,
        voiceEffect: ap.voiceEffect || 'none',
        reduceNoise: Boolean(ap.reduceNoise),
        normalize: Boolean(ap.normalize)
      }
    });
    audioLayer.mediaOffsetFrames = vidLayer.mediaOffsetFrames || 0;
    audioLayer.speed = vidLayer.speed || 1;
    audioLayer.detachedFromLayerId = vidLayer.id;
    if (Array.isArray(vidLayer.keyframes?.volume) && vidLayer.keyframes.volume.length > 0) {
      audioLayer.keyframes.volume = deepClone(vidLayer.keyframes.volume);
    }
    if (!vidLayer.audioProps) {
      vidLayer.audioProps = {
        volume: 1,
        fadeInFrames: 0,
        fadeOutFrames: 0,
        muted: true,
        voiceEffect: 'none',
        reduceNoise: false,
        normalize: false
      };
    }
    vidLayer.audioProps.muted = true;
    vidLayer.audioDetached = true;
    project.layers.push(audioLayer);
    this.normalizeTrackZOrder(project);
    return audioLayer;
  },

  splitClipAtFrame(project, layerId, frame) {
    const idx = project.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return null;
    const orig = project.layers[idx];
    const f = Math.round(frame);
    if (f <= orig.startFrame + 2 || f >= orig.endFrame - 2) return null;

    const origStart = orig.startFrame;
    const origEnd = orig.endFrame;
    const origOffset = orig.mediaOffsetFrames || 0;
    const spd = orig.speed || 1;
    const reversed = Boolean(orig.reversed);

    const wasmOffsets = WasmBridge.splitOffsets(origStart, origEnd, f, origOffset, spd, reversed);
    const leftOffset = wasmOffsets
      ? wasmOffsets.leftOffset
      : reversed
        ? origOffset + Math.round((origEnd - f) * spd)
        : origOffset;
    const rightOffset = wasmOffsets
      ? wasmOffsets.rightOffset
      : reversed
        ? origOffset
        : origOffset + Math.round((f - origStart) * spd);

    if (orig.trackRole !== 'main' && orig.type !== 'audio' && !orig.overlayRowId) {
      orig.overlayRowId = this.isMergeableOverlayLayer(orig) ? uid('orow') : `srow_${orig.id}`;
    }

    const right = deepClone(orig);
    right.id = uid('layer');
    right.name = `${orig.name} (2)`;
    right.startFrame = f;
    right.mediaOffsetFrames = rightOffset;
    if (orig.trackRole !== 'main' && orig.type !== 'audio') {
      right.overlayRowId = orig.overlayRowId;
    }
    orig.mediaOffsetFrames = leftOffset;

    // Reset inner seam transitions on split (keep outer In on left half, outer Out on right half)
    if (!orig.transitions) orig.transitions = { inType: 'none', inFrames: 15, outType: 'none', outFrames: 15 };
    if (!right.transitions) right.transitions = { inType: 'none', inFrames: 15, outType: 'none', outFrames: 15 };
    orig.transitions.outType = 'none';
    right.transitions.inType = 'none';

    // Partition keyframes cleanly while preserving default values, easing curves, and continuity at the split frame
    KeyframeEngine.partitionKeyframesAtSplit(orig, right, f);
    orig.endFrame = f;
    project.layers.splice(idx, 0, right);
    return right;
  },

  moveClip(project, layerId, newStartFrame, snapEnabled = true, playheadFrame = 0, threshold = 4) {
    const layer = project.layers.find((l) => l.id === layerId);
    if (!layer || layer.locked) return { startFrame: 0, endFrame: 0, snapInfo: { snapped: false, guideFrame: null, kind: null, label: null } };
    const oldStart = layer.startFrame;
    const len = layer.endFrame - oldStart;
    const rawStart = Math.max(0, Math.round(newStartFrame));

    let snapInfo = this.snapFrameWithMeta(project, layerId, rawStart, len, playheadFrame, threshold, snapEnabled);
    let targetStart = snapInfo.startFrame;
    if (layer.trackRole === 'main' && project.settings?.rippleMode === false) {
      targetStart = this.resolveNonOverlappingMainStart(project, layerId, len, targetStart);
    } else if (this.isMergeableOverlayLayer(layer) && layer.overlayRowId) {
      targetStart = this.resolveNonOverlappingRowStart(project, layerId, len, targetStart, layer.overlayRowId);
      const siblings = this.getOverlayRowSiblings(project, layer);
      const targetEnd = targetStart + len;
      if (siblings.some((s) => s.endFrame === targetStart)) {
        snapInfo = { ...snapInfo, snapped: true, guideFrame: targetStart, kind: 'row-sibling', label: 'Sejajar Horizontal' };
      } else if (siblings.some((s) => s.startFrame === targetEnd)) {
        snapInfo = { ...snapInfo, snapped: true, guideFrame: targetEnd, kind: 'row-sibling', label: 'Sejajar Horizontal' };
      }
    }
    const delta = targetStart - oldStart;
    layer.startFrame = targetStart;
    layer.endFrame = targetStart + len;
    if (delta !== 0 && layer.keyframes) {
      for (const prop of Object.keys(layer.keyframes)) {
        const list = layer.keyframes[prop];
        if (!Array.isArray(list)) continue;
        for (const kf of list) {
          kf.frame = Math.max(0, kf.frame + delta);
        }
      }
    }
    this.ensureProjectDuration(project, layer.endFrame);
    return { startFrame: layer.startFrame, endFrame: layer.endFrame, snapInfo };
  },

  trimClip(project, layerId, edge, newFrame, snapEnabled = true, playheadFrame = 0, threshold = 4) {
    const layer = project.layers.find((l) => l.id === layerId);
    if (!layer || layer.locked) return { startFrame: 0, endFrame: 0, snapInfo: { snapped: false, guideFrame: null, kind: null, label: null } };
    const isRight = edge === 'right';
    const minLen = 5;
    let rawTarget = Math.max(0, Math.round(newFrame));

    let sibMinStart = 0;
    let sibMaxEnd = Infinity;
    if (this.isMergeableOverlayLayer(layer) && layer.overlayRowId) {
      const siblings = this.getOverlayRowSiblings(project, layer);
      const leftSib = [...siblings].reverse().find((s) => s.endFrame <= layer.startFrame);
      const rightSib = siblings.find((s) => s.startFrame >= layer.endFrame);
      if (leftSib) sibMinStart = Math.max(0, leftSib.endFrame);
      if (rightSib) sibMaxEnd = Math.max(layer.startFrame + minLen, rightSib.startFrame);
    }

    const bounds = isRight
      ? { minFrame: layer.startFrame + minLen, ...(Number.isFinite(sibMaxEnd) ? { maxFrame: sibMaxEnd } : {}) }
      : { minFrame: sibMinStart, maxFrame: layer.endFrame - minLen };
    if (bounds.minFrame !== undefined) rawTarget = Math.max(bounds.minFrame, rawTarget);
    if (bounds.maxFrame !== undefined) rawTarget = Math.min(bounds.maxFrame, rawTarget);

    const edgeSnap = this.snapEdgeFrameWithMeta(project, layerId, rawTarget, playheadFrame, snapEnabled, threshold, bounds);
    let snappedTarget = edgeSnap.frame;
    if (bounds.minFrame !== undefined) snappedTarget = Math.max(bounds.minFrame, snappedTarget);
    if (bounds.maxFrame !== undefined) snappedTarget = Math.min(bounds.maxFrame, snappedTarget);

    const wasmRes = WasmBridge.trimBounds(
      isRight,
      layer.startFrame,
      layer.endFrame,
      layer.mediaOffsetFrames || 0,
      snappedTarget,
      layer.speed || 1,
      false,
      playheadFrame
    );
    if (wasmRes) {
      let nextStart = wasmRes.startFrame;
      let nextEnd = wasmRes.endFrame;
      let nextOffset = wasmRes.mediaOffsetFrames;
      if (!isRight && nextStart < sibMinStart) {
        const clampDiff = sibMinStart - nextStart;
        nextStart = Math.min(nextEnd - minLen, sibMinStart);
        nextOffset = Math.max(0, nextOffset + Math.round(clampDiff * (layer.speed || 1)));
      }
      if (isRight && Number.isFinite(sibMaxEnd) && nextEnd > sibMaxEnd) {
        nextEnd = Math.max(nextStart + minLen, sibMaxEnd);
      }
      layer.startFrame = nextStart;
      layer.endFrame = nextEnd;
      layer.mediaOffsetFrames = nextOffset;
      if (isRight) this.ensureProjectDuration(project, layer.endFrame);
      return { startFrame: layer.startFrame, endFrame: layer.endFrame, snapInfo: edgeSnap };
    }

    if (!isRight) {
      const maxStart = layer.endFrame - minLen;
      const clamped = Math.max(sibMinStart, Math.min(snappedTarget, maxStart));
      const diff = clamped - layer.startFrame;
      layer.startFrame = clamped;
      layer.mediaOffsetFrames = Math.max(0, (layer.mediaOffsetFrames || 0) + Math.round(diff * (layer.speed || 1)));
    } else {
      layer.endFrame = Math.min(sibMaxEnd, Math.max(layer.startFrame + minLen, snappedTarget));
      this.ensureProjectDuration(project, layer.endFrame);
    }
    return { startFrame: layer.startFrame, endFrame: layer.endFrame, snapInfo: edgeSnap };
  },

  setClipSpeed(project, layerId, newSpeed) {
    const layer = project.layers.find((l) => l.id === layerId);
    if (!layer) return;
    const clampedSpeed = Math.max(0.25, Math.min(4.0, Number(newSpeed) || 1));
    const oldSpeed = layer.speed || 1;
    const ratio = oldSpeed / clampedSpeed;
    const oldLen = Math.max(5, layer.endFrame - layer.startFrame);
    const newLen = Math.max(5, Math.round(oldLen * ratio));
    layer.speed = clampedSpeed;
    layer.endFrame = layer.startFrame + newLen;
    if (layer.keyframes && Math.abs(ratio - 1) > 1e-4) {
      for (const prop of Object.keys(layer.keyframes)) {
        const list = layer.keyframes[prop];
        if (!Array.isArray(list)) continue;
        for (const kf of list) {
          kf.frame = Math.max(0, Math.round(layer.startFrame + (kf.frame - layer.startFrame) * ratio));
        }
        list.sort((a, b) => a.frame - b.frame);
      }
    }
    this.ensureProjectDuration(project, layer.endFrame);
  },

  collectSnapPoints(project, excludeLayerId = null, playheadFrame = 0) {
    const points = [];
    const safePlayhead = Math.max(0, Math.round(Number(playheadFrame) || 0));
    const excludedLayer = Array.isArray(project?.layers)
      ? project.layers.find((l) => l && l.id === excludeLayerId)
      : null;
    const excludedRowId = (excludedLayer && this.isMergeableOverlayLayer(excludedLayer)) ? excludedLayer.overlayRowId : null;
    const excludedTypeKey = excludedRowId ? this.getOverlayLaneTypeKey(excludedLayer) : null;

    if (Array.isArray(project?.layers)) {
      for (const l of project.layers) {
        if (!l || l.id === excludeLayerId) continue;
        const sf = Math.max(0, Math.round(Number(l.startFrame) || 0));
        const ef = Math.max(0, Math.round(Number(l.endFrame) || 0));
        const isSameRowSib = Boolean(
          excludedRowId &&
          l.overlayRowId === excludedRowId &&
          l.trackRole !== 'main' &&
          l.type !== 'audio' &&
          this.getOverlayLaneTypeKey(l) === excludedTypeKey
        );
        if (isSameRowSib) {
          points.push({ frame: sf, kind: 'row-sibling', label: 'Sejajar Horizontal', priority: 0 });
          points.push({ frame: ef, kind: 'row-sibling', label: 'Sejajar Horizontal', priority: 0 });
        } else {
          points.push({ frame: sf, kind: 'clip', label: 'Clip', priority: 1 });
          points.push({ frame: ef, kind: 'clip', label: 'Clip', priority: 1 });
        }
      }
    }

    points.push({ frame: safePlayhead, kind: 'playhead', label: 'Playhead', priority: 0 });

    if (Array.isArray(project?.markers)) {
      for (const m of project.markers) {
        const f = typeof m === 'number' ? m : Number(m?.frame);
        if (!Number.isFinite(f)) continue;
        const lbl = typeof m === 'object' && m?.label ? String(m.label) : 'Marker';
        points.push({ frame: Math.max(0, Math.round(f)), kind: 'marker', label: lbl, priority: 2 });
      }
    }

    if (Array.isArray(project?.beatMarkers)) {
      for (const bf of project.beatMarkers) {
        const f = Number(bf);
        if (!Number.isFinite(f)) continue;
        points.push({ frame: Math.max(0, Math.round(f)), kind: 'beat', label: 'Beat', priority: 3 });
      }
    }

    points.push({ frame: 0, kind: 'zero', label: '0s', priority: 4 });
    return points;
  },

  snapEdgeFrameWithMeta(project, excludeLayerId, candidateFrame, playheadFrame = 0, snapEnabled = true, threshold = 4, bounds = null) {
    const raw = Math.round(Number(candidateFrame) || 0);
    if (!snapEnabled) {
      return { frame: raw, snapped: false, guideFrame: null, kind: null, label: null };
    }
    const maxDist = Math.max(1, Math.round(Number(threshold) || 4));
    const points = this.collectSnapPoints(project, excludeLayerId, playheadFrame);
    let best = null;
    for (const sp of points) {
      if (bounds?.minFrame !== undefined && sp.frame < bounds.minFrame) continue;
      if (bounds?.maxFrame !== undefined && sp.frame > bounds.maxFrame) continue;
      const dist = Math.abs(raw - sp.frame);
      if (dist > maxDist) continue;
      if (
        !best ||
        dist < best.dist ||
        (dist === best.dist && sp.priority < best.priority)
      ) {
        best = { ...sp, dist };
      }
    }
    if (!best) {
      return { frame: raw, snapped: false, guideFrame: null, kind: null, label: null };
    }
    return { frame: best.frame, snapped: true, guideFrame: best.frame, kind: best.kind, label: best.label };
  },

  snapFrameWithMeta(project, movingLayerId, candidateStart, clipLen, playheadFrame = 0, threshold = 4, snapEnabled = true) {
    const baseStart = Math.max(0, Math.round(Number(candidateStart) || 0));
    const len = Math.max(1, Math.round(Number(clipLen) || 0));
    if (!snapEnabled) {
      return { startFrame: baseStart, snapped: false, guideFrame: null, edge: null, kind: null, label: null };
    }
    const maxDist = Math.max(1, Math.round(Number(threshold) || 4));
    const points = this.collectSnapPoints(project, movingLayerId, playheadFrame);
    const candidateEnd = baseStart + len;

    let best = null;
    for (const sp of points) {
      const distStart = Math.abs(baseStart - sp.frame);
      if (distStart <= maxDist) {
        const score = { dist: distStart, edgeRank: 0, priority: sp.priority, startFrame: Math.max(0, sp.frame), guideFrame: sp.frame, edge: 'start', kind: sp.kind, label: sp.label };
        if (
          !best ||
          score.dist < best.dist ||
          (score.dist === best.dist && (score.priority < best.priority || (score.priority === best.priority && score.edgeRank < best.edgeRank)))
        ) {
          best = score;
        }
      }

      if (sp.frame - len >= 0) {
        const distEnd = Math.abs(candidateEnd - sp.frame);
        if (distEnd <= maxDist) {
          const score = { dist: distEnd, edgeRank: 1, priority: sp.priority, startFrame: sp.frame - len, guideFrame: sp.frame, edge: 'end', kind: sp.kind, label: sp.label };
          if (
            !best ||
            score.dist < best.dist ||
            (score.dist === best.dist && (score.priority < best.priority || (score.priority === best.priority && score.edgeRank < best.edgeRank)))
          ) {
            best = score;
          }
        }
      }
    }

    if (!best) {
      return { startFrame: baseStart, snapped: false, guideFrame: null, edge: null, kind: null, label: null };
    }
    return {
      startFrame: best.startFrame,
      snapped: true,
      guideFrame: best.guideFrame,
      edge: best.edge,
      kind: best.kind,
      label: best.label
    };
  },

  snapFrame(project, movingLayerId, candidateStart, clipLen, playheadFrame, threshold = 4) {
    return this.snapFrameWithMeta(project, movingLayerId, candidateStart, clipLen, playheadFrame, threshold, true).startFrame;
  },

  ensureProjectDuration(project, endFrame) {
    if (endFrame > project.durationFrames) {
      project.durationFrames = endFrame + (project.fps || 30) * 2;
    }
  },

  evaluateCurveArrayFactor(pts, normT) {
    if (!Array.isArray(pts) || pts.length === 0) return 1.0;
    const t = Math.max(0, Math.min(1, Number(normT) || 0));
    const normPts = pts
      .map((p) => Array.isArray(p)
        ? [Math.max(0, Math.min(1, Number(p[0]) || 0)), Math.max(0.15, Math.min(5.0, Number(p[1]) || 1))]
        : [Math.max(0, Math.min(1, Number(p?.t) || 0)), Math.max(0.15, Math.min(5.0, Number(p?.v) || 1))])
      .sort((a, b) => a[0] - b[0]);
    if (normPts.length === 1) return normPts[0][1];
    if (t <= normPts[0][0]) return normPts[0][1];
    if (t >= normPts[normPts.length - 1][0]) return normPts[normPts.length - 1][1];

    for (let i = 0; i < normPts.length - 1; i++) {
      const [t0, v0] = normPts[i];
      const [t1, v1] = normPts[i + 1];
      if (t >= t0 && t <= t1) {
        const h = Math.max(1e-4, t1 - t0);
        const u = (t - t0) / h;
        if (normPts.length === 2) {
          return v0 + (v1 - v0) * u;
        }
        // Smooth Catmull-Rom / cubic Hermite interpolation clamped gently inside [0.15, 5.0]
        const pPrev = normPts[Math.max(0, i - 1)];
        const pNext = normPts[Math.min(normPts.length - 1, i + 2)];
        const m0 = i === 0 ? (v1 - v0) / h : (v1 - pPrev[1]) / Math.max(1e-4, t1 - pPrev[0]);
        const m1 = i === normPts.length - 2 ? (v1 - v0) / h : (pNext[1] - v0) / Math.max(1e-4, pNext[0] - t0);
        const u2 = u * u;
        const u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1;
        const h10 = u3 - 2 * u2 + u;
        const h01 = -2 * u3 + 3 * u2;
        const h11 = u3 - u2;
        const val = h00 * v0 + h10 * h * m0 + h01 * v1 + h11 * h * m1;
        const minNeighbor = Math.min(v0, v1) * 0.85;
        const maxNeighbor = Math.max(v0, v1) * 1.15;
        return Math.max(0.15, Math.min(5.0, Math.max(minNeighbor, Math.min(maxNeighbor, val))));
      }
    }
    return normPts[normPts.length - 1][1] ?? 1.0;
  },

  getLayerSpeedCurvePoints(layer) {
    if (Array.isArray(layer?.customSpeedCurve) && layer.customSpeedCurve.length >= 2) {
      return layer.customSpeedCurve
        .map((p) => Array.isArray(p)
          ? [Math.max(0, Math.min(1, Number(p[0]) || 0)), Math.max(0.15, Math.min(5.0, Number(p[1]) || 1))]
          : [Math.max(0, Math.min(1, Number(p?.t) || 0)), Math.max(0.15, Math.min(5.0, Number(p?.v) || 1))])
        .sort((a, b) => a[0] - b[0]);
    }
    const curve = SPEED_CURVE_PRESETS[layer?.speedCurve || 'none'];
    if (curve && Array.isArray(curve.pts)) {
      return curve.pts.map(([t, v]) => [t, v]);
    }
    return [[0, 1], [1, 1]];
  },

  evaluateLayerSpeedFactor(layer, normT) {
    if (!layer) return 1.0;
    const hasCustom = Array.isArray(layer.customSpeedCurve) && layer.customSpeedCurve.length >= 2;
    if (!hasCustom && (!layer.speedCurve || layer.speedCurve === 'none')) return 1.0;
    return this.evaluateCurveArrayFactor(this.getLayerSpeedCurvePoints(layer), normT);
  },

  evaluateSpeedCurveFactor(curveIdOrPts, normT) {
    if (Array.isArray(curveIdOrPts)) {
      return this.evaluateCurveArrayFactor(curveIdOrPts, normT);
    }
    const curve = SPEED_CURVE_PRESETS[curveIdOrPts];
    if (!curve || curveIdOrPts === 'none') return 1.0;
    return this.evaluateCurveArrayFactor(curve.pts, normT);
  },

  integrateSpeedCurveSourceFrames(layer, localTimelineFrames) {
    const dur = Math.max(1, layer.endFrame - layer.startFrame);
    const clampedLocal = Math.max(0, Math.min(dur, localTimelineFrames));
    const baseSpeed = Math.max(0.25, Math.min(4.0, layer.speed || 1));
    const hasCustom = Array.isArray(layer?.customSpeedCurve) && layer.customSpeedCurve.length >= 2;
    if (!hasCustom && (!layer.speedCurve || layer.speedCurve === 'none')) {
      return clampedLocal * baseSpeed;
    }
    const pts = this.getLayerSpeedCurvePoints(layer);
    const steps = Math.max(8, Math.min(64, Math.ceil(clampedLocal)));
    const dt = clampedLocal / steps;
    let sum = 0;
    for (let i = 0; i < steps; i++) {
      const midT = ((i + 0.5) * dt) / dur;
      sum += this.evaluateCurveArrayFactor(pts, midT) * baseSpeed * dt;
    }
    return sum;
  },

  rippleDeleteLayer(project, layerId) {
    const idx = project.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return false;
    const target = project.layers[idx];
    const delStart = target.startFrame;
    const delEnd = target.endFrame;
    const gapLen = Math.max(0, delEnd - delStart);

    this.deleteLayer(project, layerId);
    if (gapLen > 0) {
      for (const l of project.layers) {
        if (l.startFrame >= delEnd) {
          l.startFrame = Math.max(delStart, l.startFrame - gapLen);
          l.endFrame = Math.max(l.startFrame + 5, l.endFrame - gapLen);
          if (l.keyframes) {
            for (const prop of Object.keys(l.keyframes)) {
              const list = l.keyframes[prop];
              if (!Array.isArray(list)) continue;
              for (const kf of list) {
                kf.frame = Math.max(0, kf.frame - gapLen);
              }
            }
          }
        }
      }
    }
    return true;
  },

  replaceLayerMedia(project, layerId, mediaItem) {
    const layer = project.layers.find((l) => l.id === layerId);
    if (!layer || !mediaItem) return false;
    layer.mediaId = mediaItem.id;
    layer.name = mediaItem.name || layer.name;
    layer.mediaOffsetFrames = 0;
    layer.trackData = null;
    layer.stabilizer = null;
    if (mediaItem.type === 'video' || mediaItem.type === 'image') {
      if (layer.type === 'video' || layer.type === 'image') {
        layer.type = mediaItem.type;
      }
      if (mediaItem.type === 'image') {
        layer.reversed = false;
      }
      const cw = project.width || 1280;
      const ch = project.height || 720;
      const mw = mediaItem.width || 640;
      const mh = mediaItem.height || 360;
      const isMain = layer.trackRole === 'main';
      const maxW = isMain ? cw : cw * 0.85;
      const maxH = isMain ? ch : ch * 0.85;
      const fitScale = isMain ? Math.min(maxW / mw, maxH / mh) : Math.min(maxW / mw, maxH / mh, 1);
      layer.width = Math.round(mw * fitScale);
      layer.height = Math.round(mh * fitScale);
      if (mediaItem.type === 'video' && !layer.audioProps) {
        layer.audioProps = {
          volume: 1.0,
          fadeInFrames: 0,
          fadeOutFrames: 0,
          muted: false,
          voiceEffect: 'none',
          reduceNoise: false,
          normalize: false
        };
      }
    }
    return true;
  },

  insertFreezeFrame(project, sourceLayerId, atFrame, frozenMediaItem, durationFrames = null) {
    const src = project.layers.find((l) => l.id === sourceLayerId);
    if (!src || !frozenMediaItem) return null;
    const fps = project.fps || 30;
    const freezeLen = Math.max(15, Math.round(durationFrames || fps * 3));
    const f = Math.max(src.startFrame, Math.min(src.endFrame, Math.round(atFrame)));

    let insertAt = f;
    let rightSeg = null;
    if (f > src.startFrame + 2 && f < src.endFrame - 2) {
      rightSeg = this.splitClipAtFrame(project, src.id, f);
    } else if (f >= src.endFrame - 2) {
      insertAt = src.endFrame;
    } else {
      insertAt = src.startFrame;
    }

    // Shift right segment and any layers starting at or after insertAt so frozen frame plays in place
    for (const l of project.layers) {
      if (l.id === src.id) continue;
      if (l === rightSeg || l.startFrame >= insertAt) {
        l.startFrame += freezeLen;
        l.endFrame += freezeLen;
        if (l.keyframes) {
          for (const prop of Object.keys(l.keyframes)) {
            const list = l.keyframes[prop];
            if (!Array.isArray(list)) continue;
            for (const kf of list) kf.frame += freezeLen;
          }
        }
        this.ensureProjectDuration(project, l.endFrame);
      }
    }

    const tf = KeyframeEngine.getTransformAtFrame(src, f);
    const freezeLayer = createBaseLayer('image', `${src.name} (Freeze)`, project, {
      startFrame: insertAt,
      endFrame: insertAt + freezeLen,
      mediaId: frozenMediaItem.id,
      width: src.width,
      height: src.height,
      blendMode: src.blendMode,
      fx: deepClone(src.fx),
      mask: deepClone(src.mask),
      transform: { ...tf }
    });
    freezeLayer.isFreezeFrame = true;
    const srcIdx = project.layers.findIndex((l) => l.id === src.id);
    project.layers.splice(Math.max(0, srcIdx), 0, freezeLayer);
    this.ensureProjectDuration(project, freezeLayer.endFrame);
    return freezeLayer;
  },

  toggleTimelineMarker(project, frame, label = '') {
    if (!Array.isArray(project.markers)) project.markers = [];
    const f = Math.max(0, Math.round(frame));
    const existingIdx = project.markers.findIndex((m) => {
      const mf = typeof m === 'number' ? m : Number(m?.frame);
      return Number.isFinite(mf) && Math.abs(mf - f) <= 2;
    });
    if (existingIdx >= 0) {
      project.markers.splice(existingIdx, 1);
      return false;
    }
    project.markers.push({
      id: uid('mkr'),
      frame: f,
      label: label ? String(label) : `M${project.markers.length + 1}`,
      color: '#34d399'
    });
    project.markers.sort((a, b) => (typeof a === 'number' ? a : a.frame) - (typeof b === 'number' ? b : b.frame));
    return true;
  },

  toggleBeatMarker(project, frame) {
    if (!Array.isArray(project.beatMarkers)) project.beatMarkers = [];
    const f = Math.max(0, Math.round(frame));
    const existingIdx = project.beatMarkers.findIndex((m) => Math.abs(m - f) <= 2);
    if (existingIdx >= 0) {
      project.beatMarkers.splice(existingIdx, 1);
      return false;
    }
    project.beatMarkers.push(f);
    project.beatMarkers.sort((a, b) => a - b);
    return true;
  },

  applyFilterWithIntensity(layer, filterId, filterFx, intensity = 1) {
    if (!layer || !filterFx) return;
    const t = Math.max(0, Math.min(1, Number(intensity)));
    layer.filterId = filterId;
    layer.filterIntensity = t;
    if (!layer.fx) layer.fx = {};
    const baseFx = {
      brightness: 0, contrast: 1, saturation: 1, temperature: 0,
      tint: 0, exposure: 0, highlights: 0, shadows: 0, fade: 0, vignette: 0
    };
    for (const k of Object.keys(baseFx)) {
      const target = filterFx[k] ?? baseFx[k];
      layer.fx[k] = Number((baseFx[k] + (target - baseFx[k]) * t).toFixed(3));
    }
  },

  getActiveVfxList(layer) {
    if (!layer) return [];
    const stack = Array.isArray(layer.vfxStack) ? layer.vfxStack : [];
    if (stack.length > 0) {
      // Preserve direct mutations to layer.vfx when only 1 stack item exists
      if (stack.length === 1 && !layer._vfxStackExplicit && layer.vfx) {
        if (!layer.vfx.type || layer.vfx.type === 'none') {
          return [];
        }
        if (stack[0].type !== layer.vfx.type) {
          return [{
            id: stack[0].id || 'primary',
            type: layer.vfx.type,
            intensity: layer.vfx.intensity ?? 0.65,
            speed: layer.vfx.speed ?? 1.0,
            enabled: true
          }];
        }
      }
      const enabled = stack.filter((v) => v && v.enabled !== false && v.type && v.type !== 'none');
      if (enabled.length > 0) return enabled;
    }
    if (layer.vfx && layer.vfx.type && layer.vfx.type !== 'none') {
      return [{
        id: 'primary',
        type: layer.vfx.type,
        intensity: layer.vfx.intensity ?? 0.65,
        speed: layer.vfx.speed ?? 1.0,
        enabled: true
      }];
    }
    return [];
  },

  normalizeLayerVfxStack(layer) {
    if (!layer) return [];
    if (!Array.isArray(layer.vfxStack)) layer.vfxStack = [];
    if (layer.vfxStack.length === 0 && layer.vfx && layer.vfx.type && layer.vfx.type !== 'none') {
      layer.vfxStack.push({
        id: uid('vfx'),
        type: layer.vfx.type,
        intensity: layer.vfx.intensity ?? 0.65,
        speed: layer.vfx.speed ?? 1.0,
        enabled: true
      });
    }
    layer.vfxStack = layer.vfxStack
      .filter((v) => v && v.type && v.type !== 'none')
      .map((v) => ({
        id: v.id || uid('vfx'),
        type: v.type,
        intensity: Math.max(0.05, Math.min(1.5, Number(v.intensity ?? 0.65))),
        speed: Math.max(0.2, Math.min(3.0, Number(v.speed ?? 1.0))),
        enabled: v.enabled !== false
      }));
    const firstActive = layer.vfxStack.find((v) => v.enabled !== false);
    if (!layer.vfx) layer.vfx = { type: 'none', intensity: 0.65, speed: 1.0 };
    if (firstActive) {
      layer.vfx.type = firstActive.type;
      layer.vfx.intensity = firstActive.intensity;
      layer.vfx.speed = firstActive.speed;
    } else {
      layer.vfx.type = 'none';
    }
    return layer.vfxStack;
  },

  setPrimaryLayerVfx(layer, typeId, intensity = null, speed = null) {
    if (!layer) return [];
    layer._vfxStackExplicit = true;
    this.normalizeLayerVfxStack(layer);
    if (!typeId || typeId === 'none') {
      layer.vfxStack = [];
      layer.vfx = { type: 'none', intensity: 0.65, speed: 1.0 };
      return [];
    }
    const existing = layer.vfxStack[0];
    if (existing) {
      existing.type = typeId;
      existing.enabled = true;
      if (intensity !== null) existing.intensity = Number(intensity);
      if (speed !== null) existing.speed = Number(speed);
    } else {
      layer.vfxStack.push({
        id: uid('vfx'),
        type: typeId,
        intensity: intensity ?? layer.vfx?.intensity ?? 0.65,
        speed: speed ?? layer.vfx?.speed ?? 1.0,
        enabled: true
      });
    }
    return this.normalizeLayerVfxStack(layer);
  },

  addLayerVfx(layer, typeId, intensity = 0.65, speed = 1.0) {
    if (!layer || !typeId || typeId === 'none') return null;
    layer._vfxStackExplicit = true;
    this.normalizeLayerVfxStack(layer);
    const entry = {
      id: uid('vfx'),
      type: typeId,
      intensity: Math.max(0.05, Math.min(1.5, Number(intensity) || 0.65)),
      speed: Math.max(0.2, Math.min(3.0, Number(speed) || 1.0)),
      enabled: true
    };
    layer.vfxStack.push(entry);
    this.normalizeLayerVfxStack(layer);
    return entry;
  },

  removeLayerVfx(layer, vfxId) {
    if (!layer) return false;
    layer._vfxStackExplicit = true;
    this.normalizeLayerVfxStack(layer);
    const prevLen = layer.vfxStack.length;
    layer.vfxStack = layer.vfxStack.filter((v) => v.id !== vfxId);
    this.normalizeLayerVfxStack(layer);
    return layer.vfxStack.length !== prevLen;
  },

  toggleLayerVfx(layer, vfxId) {
    if (!layer) return false;
    layer._vfxStackExplicit = true;
    this.normalizeLayerVfxStack(layer);
    const item = layer.vfxStack.find((v) => v.id === vfxId);
    if (!item) return false;
    item.enabled = item.enabled === false;
    this.normalizeLayerVfxStack(layer);
    return true;
  },

  updateLayerVfx(layer, vfxId, patch = {}) {
    if (!layer) return false;
    layer._vfxStackExplicit = true;
    this.normalizeLayerVfxStack(layer);
    const item = layer.vfxStack.find((v) => v.id === vfxId);
    if (!item) return false;
    if (patch.intensity !== undefined) item.intensity = Math.max(0.05, Math.min(1.5, Number(patch.intensity)));
    if (patch.speed !== undefined) item.speed = Math.max(0.2, Math.min(3.0, Number(patch.speed)));
    if (patch.enabled !== undefined) item.enabled = Boolean(patch.enabled);
    if (patch.type !== undefined) item.type = patch.type;
    this.normalizeLayerVfxStack(layer);
    return true;
  },

  countActiveEffects(layer) {
    if (!layer) return 0;
    let count = this.getActiveVfxList(layer).length;
    if (layer.filterId && layer.filterId !== 'normal') count++;
    const fx = layer.fx || {};
    const hasAdj =
      Math.abs(fx.brightness || 0) > 0.01 ||
      Math.abs((fx.contrast ?? 1) - 1) > 0.01 ||
      Math.abs((fx.saturation ?? 1) - 1) > 0.01 ||
      Math.abs(fx.temperature || 0) > 0.01 ||
      Math.abs(fx.tint || 0) > 0.01 ||
      Math.abs(fx.exposure || 0) > 0.01 ||
      Math.abs(fx.blur || 0) > 0.05 ||
      Math.abs(fx.vignette || 0) > 0.01 ||
      Math.abs(fx.grain || 0) > 0.01 ||
      Math.abs(fx.sharpen || 0) > 0.01 ||
      Math.abs(fx.superResolution || 0) > 0.01;
    if (hasAdj && (!layer.filterId || layer.filterId === 'normal')) count++;
    if (fx.lutKey && fx.lutKey !== 'none') count++;
    if (layer.mask?.type && layer.mask.type !== 'none') count++;
    if (fx.chromaEnabled || fx.removeBgMode === 'auto' || fx.removeBgMode === 'chroma') count++;
    if (layer.colorMatch?.enabled) count++;
    return count;
  },

  setMarkerColor(project, markerId, color) {
    if (!Array.isArray(project?.markers)) return false;
    const m = project.markers.find((item) => item && typeof item === 'object' && item.id === markerId);
    if (!m) return false;
    m.color = String(color || '#34d399');
    return true;
  },

  removeMarkerById(project, markerId) {
    if (!Array.isArray(project?.markers)) return false;
    const prev = project.markers.length;
    project.markers = project.markers.filter((item, idx) => {
      const id = typeof item === 'object' ? item?.id : `mkr_${idx}`;
      return id !== markerId;
    });
    return project.markers.length !== prev;
  },

  getCutPointFrames(project) {
    const set = new Set([0]);
    if (!project) return [0];
    const maxEnd = this.getPlayheadMaxFrame(project);
    if (Array.isArray(project.layers)) {
      for (const l of project.layers) {
        if (Number.isFinite(l.startFrame)) set.add(Math.max(0, Math.round(l.startFrame)));
        if (Number.isFinite(l.endFrame)) set.add(Math.max(0, Math.round(l.endFrame)));
      }
    }
    if (Array.isArray(project.markers)) {
      for (const m of project.markers) {
        const f = typeof m === 'number' ? m : Number(m?.frame);
        if (Number.isFinite(f)) {
          const rf = Math.max(0, Math.round(f));
          if (maxEnd <= 0 || rf <= maxEnd) set.add(rf);
        }
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  },

  cloneLayersForClipboard(project, layerIds) {
    if (!project || !Array.isArray(layerIds) || layerIds.length === 0) return [];
    const idSet = new Set(layerIds);
    return project.layers
      .filter((l) => idSet.has(l.id))
      .map((l) => deepClone(l));
  },

  pasteLayersAtFrame(project, clipboardLayers, targetFrame = 0) {
    if (!project || !Array.isArray(clipboardLayers) || clipboardLayers.length === 0) return [];
    const minStart = Math.min(...clipboardLayers.map((l) => Number(l.startFrame) || 0));
    const anchor = Math.max(0, Math.round(targetFrame));
    const idMap = new Map();
    const pasted = clipboardLayers.map((orig) => {
      const copy = deepClone(orig);
      const oldId = copy.id;
      copy.id = uid('layer');
      idMap.set(oldId, copy.id);
      copy.name = `${copy.name} Copy`;
      if (copy.trackRole === 'main') {
        copy.trackRole = 'overlay';
      }
      const offset = (Number(copy.startFrame) || 0) - minStart;
      const len = Math.max(5, (Number(copy.endFrame) || 0) - (Number(copy.startFrame) || 0));
      const nextStart = anchor + offset;
      const delta = nextStart - (Number(copy.startFrame) || 0);
      copy.startFrame = nextStart;
      copy.endFrame = nextStart + len;
      if (delta !== 0) {
        this.shiftLayerKeyframes(copy, delta);
      }
      if (copy.type !== 'adjustment' && copy.type !== 'audio' && copy.type !== 'camera' && copy.type !== 'environment') {
        copy.transform.x = (copy.transform?.x || 0) + 18;
        copy.transform.y = (copy.transform?.y || 0) + 18;
      }
      return copy;
    });
    for (const copy of pasted) {
      if (copy.parentId && idMap.has(copy.parentId)) {
        copy.parentId = idMap.get(copy.parentId);
      } else if (copy.parentId && !project.layers.some((l) => l.id === copy.parentId)) {
        copy.parentId = null;
      }
      project.layers.unshift(copy);
      this.ensureProjectDuration(project, copy.endFrame);
    }
    this.normalizeTrackZOrder(project);
    return pasted;
  },

  applyAutoReframe(project, layer, mode = 'smart') {
    if (!project || !layer || layer.type === 'audio' || layer.type === 'group' || layer.type === 'adjustment') {
      return false;
    }
    const projW = Math.max(1, project.width || 1080);
    const projH = Math.max(1, project.height || 1920);
    const clipW = Math.max(1, layer.width || projW);
    const clipH = Math.max(1, layer.height || projH);

    // Cover ratio guarantees frame fills the target aspect without black bars
    const coverScale = Math.max(projW / clipW, projH / clipH);
    const safeScale = Number((coverScale * (mode === 'dynamic' ? 1.12 : 1.03)).toFixed(3));
    const maxPanX = Math.max(0, (clipW * safeScale - projW) * 0.48);
    const maxPanY = Math.max(0, (clipH * safeScale - projH) * 0.48);

    layer.transform.scaleX = safeScale;
    layer.transform.scaleY = safeScale;
    layer.transform.anchorX = 0;
    layer.transform.anchorY = 0;

    if (layer.trackData && Array.isArray(layer.trackData.points) && layer.trackData.points.length >= 2) {
      const pts = layer.trackData.points;
      const step = Math.max(1, Math.floor(pts.length / 8));
      layer.keyframes.x = [];
      layer.keyframes.y = [];
      layer.keyframes.scaleX = [];
      layer.keyframes.scaleY = [];
      for (let i = 0; i < pts.length; i += step) {
        const pt = pts[i];
        const px = Math.max(-maxPanX, Math.min(maxPanX, -(Number(pt.x) || 0) * 0.75));
        const py = Math.max(-maxPanY, Math.min(maxPanY, -(Number(pt.y) || 0) * 0.75));
        KeyframeEngine.setKeyframe(layer, 'x', pt.frame, Number(px.toFixed(1)), 'smooth');
        KeyframeEngine.setKeyframe(layer, 'y', pt.frame, Number(py.toFixed(1)), 'smooth');
        KeyframeEngine.setKeyframe(layer, 'scaleX', pt.frame, safeScale, 'linear');
        KeyframeEngine.setKeyframe(layer, 'scaleY', pt.frame, safeScale, 'linear');
      }
    } else if (mode === 'dynamic' && maxPanX > 12) {
      const s = layer.startFrame;
      const e = layer.endFrame;
      const m = Math.round((s + e) * 0.5);
      KeyframeEngine.setKeyframe(layer, 'x', s, Number((-maxPanX * 0.65).toFixed(1)), 'smooth');
      KeyframeEngine.setKeyframe(layer, 'x', m, 0, 'smooth');
      KeyframeEngine.setKeyframe(layer, 'x', e, Number((maxPanX * 0.65).toFixed(1)), 'smooth');
      KeyframeEngine.setKeyframe(layer, 'y', s, 0, 'linear');
      KeyframeEngine.setKeyframe(layer, 'scaleX', s, safeScale, 'linear');
      KeyframeEngine.setKeyframe(layer, 'scaleY', s, safeScale, 'linear');
    } else {
      layer.transform.x = 0;
      layer.transform.y = 0;
      if (layer.keyframes) {
        delete layer.keyframes.x;
        delete layer.keyframes.y;
      }
    }
    return true;
  },

  copyAttributesFromLayer(layer) {
    if (!layer) return null;
    this.normalizeLayerVfxStack(layer);
    let textStyle = null;
    if (layer.type === 'text' && layer.textProps) {
      textStyle = deepClone(layer.textProps);
      delete textStyle.text;
    }
    let shapeStyle = null;
    if (layer.type === 'shape' && layer.shapeProps) {
      shapeStyle = {
        fillColor: layer.shapeProps.fillColor,
        strokeColor: layer.shapeProps.strokeColor,
        strokeWidth: layer.shapeProps.strokeWidth,
        cornerRadius: layer.shapeProps.cornerRadius
      };
    }
    return {
      sourceType: layer.type || 'video',
      sourceName: layer.name || '',
      filterId: layer.filterId || 'normal',
      filterIntensity: layer.filterIntensity ?? 1,
      blendMode: layer.blendMode || 'normal',
      opacity: Number.isFinite(Number(layer.transform?.opacity)) ? Number(layer.transform.opacity) : 1,
      motionBlur: deepClone(layer.motionBlur || { enabled: false, strength: 0.7 }),
      fx: deepClone(layer.fx || {}),
      vfx: deepClone(layer.vfx || { type: 'none', intensity: 0.65, speed: 1 }),
      vfxStack: deepClone(layer.vfxStack || []),
      mask: deepClone(layer.mask || { type: 'none', scaleX: 0.85, scaleY: 0.85, offsetX: 0, offsetY: 0, rotation: 0, feather: 0.05, invert: false }),
      transitions: deepClone(layer.transitions || { inType: 'none', inFrames: 15, outType: 'none', outFrames: 15 }),
      textStyle,
      shapeStyle
    };
  },

  pasteAttributesToLayer(layer, attrs) {
    if (!layer || !attrs || layer.type === 'audio' || layer.type === 'group') return false;
    layer.filterId = attrs.filterId || 'normal';
    layer.filterIntensity = attrs.filterIntensity ?? 1;
    layer.blendMode = attrs.blendMode || 'normal';
    if (Number.isFinite(Number(attrs.opacity)) && layer.transform) {
      layer.transform.opacity = Math.max(0, Math.min(1, Number(attrs.opacity)));
    }
    if (attrs.motionBlur) {
      layer.motionBlur = {
        enabled: Boolean(attrs.motionBlur.enabled),
        strength: Number.isFinite(Number(attrs.motionBlur.strength))
          ? Math.max(0.1, Math.min(1.5, Number(attrs.motionBlur.strength)))
          : 0.7
      };
    }
    layer.fx = deepClone(attrs.fx || {});
    layer.vfx = deepClone(attrs.vfx || { type: 'none', intensity: 0.65, speed: 1 });
    layer.vfxStack = deepClone(attrs.vfxStack || []);
    layer._vfxStackExplicit = Boolean(attrs.vfxStack && attrs.vfxStack.length);
    this.normalizeLayerVfxStack(layer);
    layer.mask = deepClone(attrs.mask || layer.mask);
    layer.transitions = deepClone(attrs.transitions || layer.transitions);
    if (layer.type === 'text' && attrs.textStyle && layer.textProps) {
      const preservedText = layer.textProps.text;
      layer.textProps = { ...layer.textProps, ...deepClone(attrs.textStyle), text: preservedText };
    }
    if (layer.type === 'shape' && attrs.shapeStyle && layer.shapeProps) {
      const preservedShapeType = layer.shapeProps.shapeType;
      layer.shapeProps = { ...layer.shapeProps, ...deepClone(attrs.shapeStyle), shapeType: preservedShapeType };
    }
    return true;
  },

  getCopyStyleGroups(sourceLayer, targetLayer) {
    if (!sourceLayer || !targetLayer) return [];
    const isVisual = (l) => l && l.type !== 'audio' && l.type !== 'group' && l.type !== 'camera';
    const isMedia = (l) => l && (l.type === 'video' || l.type === 'image');
    const hasAudio = (l) => l && (l.type === 'video' || l.type === 'audio');
    const bothVisual = isVisual(sourceLayer) && isVisual(targetLayer);
    const groups = [];

    if (bothVisual) {
      groups.push({
        id: 'transform',
        title: 'Transformasi & Tata Letak',
        desc: 'Posisi, Skala, Rotasi, Opasitas, Flip, Crop & Blending',
        icon: 'bi-arrows-move',
        defaultChecked: true
      });
    }

    if (sourceLayer.type === 'text' && targetLayer.type === 'text') {
      groups.push(
        {
          id: 'text_typo',
          title: 'Tipografi & Format Teks',
          desc: 'Font, Ukuran, Tebal/Miring/Garis Bawah, Rata Teks & Spasi',
          icon: 'bi-fonts',
          defaultChecked: true
        },
        {
          id: 'text_style',
          title: 'Warna, Outline, Shadow & Glow Teks',
          desc: 'Warna/Gradien, Outline, Shadow, Efek Bercahaya & Background',
          icon: 'bi-palette2',
          defaultChecked: true
        }
      );
    }

    if (sourceLayer.type === 'shape' && targetLayer.type === 'shape') {
      groups.push({
        id: 'shape_style',
        title: 'Warna & Gaya Shape',
        desc: 'Warna Isi, Warna & Ketebalan Garis Tepi, Sudut Lengkung',
        icon: 'bi-shapes',
        defaultChecked: true
      });
    }

    if (bothVisual) {
      groups.push(
        {
          id: 'color_filter',
          title: 'Filter & Penyesuaian Warna',
          desc: 'Filter Preset, Kecerahan, Kontras, Saturasi, HSL, LUT & Color Match',
          icon: 'bi-sliders2',
          defaultChecked: true
        },
        {
          id: 'mask_cutout',
          title: 'Mask & Cutout',
          desc: 'Bentuk Mask, Feather, Chroma Key & Hapus Latar Belakang',
          icon: 'bi-mask',
          defaultChecked: true
        },
        {
          id: 'vfx_anim',
          title: 'Efek VFX, Transisi & Animasi',
          desc: 'Efek VFX, Animasi Masuk/Keluar/Kombo, Transisi & Motion Blur',
          icon: 'bi-stars',
          defaultChecked: true
        }
      );
    }

    if ((hasAudio(sourceLayer) && hasAudio(targetLayer)) || (isMedia(sourceLayer) && isMedia(targetLayer))) {
      const bothAudio = hasAudio(sourceLayer) && hasAudio(targetLayer);
      groups.push({
        id: 'audio_speed',
        title: bothAudio ? 'Audio & Kecepatan' : 'Kecepatan Klip',
        desc: bothAudio ? 'Volume, Mute, Fade In/Out Audio & Speed Curve' : 'Kecepatan Putar & Speed Curve',
        icon: bothAudio ? 'bi-volume-up' : 'bi-speedometer2',
        defaultChecked: true
      });
    }

    return groups;
  },

  applyCopyStyleGroups(sourceLayer, targetLayer, groupIds = []) {
    if (!sourceLayer || !targetLayer || sourceLayer.id === targetLayer.id) return [];
    const selected = new Set(Array.isArray(groupIds) ? groupIds : []);
    if (selected.size === 0) return [];
    const applied = [];

    if (selected.has('transform') && sourceLayer.type !== 'audio' && targetLayer.type !== 'audio') {
      if (sourceLayer.transform && targetLayer.transform) {
        targetLayer.transform = {
          ...targetLayer.transform,
          ...deepClone(sourceLayer.transform)
        };
      }
      targetLayer.flipX = Boolean(sourceLayer.flipX);
      targetLayer.flipY = Boolean(sourceLayer.flipY);
      targetLayer.blendMode = sourceLayer.blendMode || 'normal';
      if (sourceLayer.crop && (targetLayer.type === 'video' || targetLayer.type === 'image')) {
        targetLayer.crop = deepClone(sourceLayer.crop);
      }
      applied.push('transform');
    }

    if (selected.has('text_typo') && sourceLayer.type === 'text' && targetLayer.type === 'text' && sourceLayer.textProps && targetLayer.textProps) {
      const typoKeys = [
        'fontFamily', 'fontFallback', 'fontSize', 'fontWeight',
        'italic', 'underline', 'textCase', 'align',
        'letterSpacing', 'wordSpacing', 'lineHeight', 'baselineShift', 'curve'
      ];
      for (const k of typoKeys) {
        if (sourceLayer.textProps[k] !== undefined) {
          targetLayer.textProps[k] = deepClone(sourceLayer.textProps[k]);
        }
      }
      if (sourceLayer.textProps.margin) {
        targetLayer.textProps.margin = deepClone(sourceLayer.textProps.margin);
      }
      applied.push('text_typo');
    }

    if (selected.has('text_style') && sourceLayer.type === 'text' && targetLayer.type === 'text' && sourceLayer.textProps && targetLayer.textProps) {
      const styleKeys = [
        'color', 'textFillOpacity', 'gradientEnabled', 'gradientColor2', 'gradientAngle',
        'outlineEnabled', 'strokeColor', 'strokeWidth', 'lastStrokeWidth', 'strokeOpacity',
        'strokeGradientEnabled', 'strokeGradientColor2', 'strokeGradientAngle',
        'shadowEnabled', 'shadowColor', 'shadowOpacity', 'shadowBlur', 'shadowDistance',
        'shadowAngle', 'shadowOffsetX', 'shadowOffsetY',
        'glowEnabled', 'glowColor', 'glowIntensity', 'lastGlowIntensity', 'glowRadius',
        'bgEnabled', 'bgColor', 'bgOpacity', 'bgRadius', 'bgPadding', 'bgStrokeColor', 'bgStrokeWidth',
        'highlightColor'
      ];
      for (const k of styleKeys) {
        if (sourceLayer.textProps[k] !== undefined) {
          targetLayer.textProps[k] = deepClone(sourceLayer.textProps[k]);
        }
      }
      if (sourceLayer.extrudeColor !== undefined) {
        targetLayer.extrudeColor = sourceLayer.extrudeColor;
      }
      applied.push('text_style');
    }

    if (selected.has('shape_style') && sourceLayer.type === 'shape' && targetLayer.type === 'shape' && sourceLayer.shapeProps && targetLayer.shapeProps) {
      const shapeKeys = ['fillColor', 'strokeColor', 'strokeWidth', 'cornerRadius'];
      for (const k of shapeKeys) {
        if (sourceLayer.shapeProps[k] !== undefined) {
          targetLayer.shapeProps[k] = deepClone(sourceLayer.shapeProps[k]);
        }
      }
      applied.push('shape_style');
    }

    if (selected.has('color_filter') && sourceLayer.type !== 'audio' && targetLayer.type !== 'audio') {
      targetLayer.filterId = sourceLayer.filterId || 'normal';
      targetLayer.filterIntensity = sourceLayer.filterIntensity ?? 1;
      targetLayer.colorMatch = sourceLayer.colorMatch ? deepClone(sourceLayer.colorMatch) : null;
      const srcFx = sourceLayer.fx || {};
      if (!targetLayer.fx) targetLayer.fx = {};
      const colorFxKeys = [
        'brightness', 'contrast', 'saturation', 'temperature', 'tint', 'exposure',
        'highlights', 'shadows', 'fade', 'sharpen', 'superResolution', 'blur',
        'vignette', 'grain', 'lutKey', 'lutIntensity', 'lutCubeText', 'hsl',
        'outlineWidth', 'outlineColor'
      ];
      for (const k of colorFxKeys) {
        if (srcFx[k] !== undefined) {
          targetLayer.fx[k] = deepClone(srcFx[k]);
        }
      }
      applied.push('color_filter');
    }

    if (selected.has('mask_cutout') && sourceLayer.type !== 'audio' && targetLayer.type !== 'audio') {
      if (sourceLayer.mask) {
        targetLayer.mask = deepClone(sourceLayer.mask);
      }
      const srcFx = sourceLayer.fx || {};
      if (!targetLayer.fx) targetLayer.fx = {};
      const cutoutFxKeys = [
        'chromaEnabled', 'chromaColor', 'chromaSimilarity', 'chromaIntensity', 'chromaSmoothness', 'chromaSpill',
        'removeBgMode', 'autoBgModel', 'autoBgSensitivity', 'autoBgFeather', 'autoBgInvert'
      ];
      for (const k of cutoutFxKeys) {
        if (srcFx[k] !== undefined) {
          targetLayer.fx[k] = deepClone(srcFx[k]);
        }
      }
      applied.push('mask_cutout');
    }

    if (selected.has('vfx_anim') && sourceLayer.type !== 'audio' && targetLayer.type !== 'audio') {
      this.normalizeLayerVfxStack(sourceLayer);
      targetLayer.vfx = deepClone(sourceLayer.vfx || { type: 'none', intensity: 0.65, speed: 1 });
      targetLayer.vfxStack = deepClone(sourceLayer.vfxStack || []);
      targetLayer._vfxStackExplicit = Boolean(sourceLayer.vfxStack && sourceLayer.vfxStack.length);
      this.normalizeLayerVfxStack(targetLayer);
      if (sourceLayer.transitions) {
        targetLayer.transitions = deepClone(sourceLayer.transitions);
      }
      targetLayer.presetInId = sourceLayer.presetInId || null;
      targetLayer.presetInDurFrames = sourceLayer.presetInDurFrames ?? 24;
      targetLayer.presetOutId = sourceLayer.presetOutId || null;
      targetLayer.presetOutDurFrames = sourceLayer.presetOutDurFrames ?? 24;
      targetLayer.presetComboId = sourceLayer.presetComboId || null;
      targetLayer.presetComboDurFrames = sourceLayer.presetComboDurFrames ?? 30;
      if (sourceLayer.type === 'text' && targetLayer.type === 'text' && sourceLayer.textAnimUnit !== undefined) {
        targetLayer.textAnimUnit = sourceLayer.textAnimUnit;
      }
      if (sourceLayer.motionBlur) {
        targetLayer.motionBlur = {
          enabled: Boolean(sourceLayer.motionBlur.enabled),
          strength: Number.isFinite(Number(sourceLayer.motionBlur.strength))
            ? Math.max(0.1, Math.min(1.5, Number(sourceLayer.motionBlur.strength)))
            : 0.7
        };
      }
      applied.push('vfx_anim');
    }

    if (selected.has('audio_speed')) {
      const hasAudio = (l) => l && (l.type === 'video' || l.type === 'audio');
      const isSpeedable = (l) => l && (l.type === 'video' || l.type === 'audio' || l.type === 'image');
      if (hasAudio(sourceLayer) && hasAudio(targetLayer) && sourceLayer.audioProps) {
        targetLayer.audioProps = {
          ...(targetLayer.audioProps || {}),
          ...deepClone(sourceLayer.audioProps)
        };
      }
      if (isSpeedable(sourceLayer) && isSpeedable(targetLayer)) {
        targetLayer.speed = sourceLayer.speed ?? 1.0;
        targetLayer.speedCurve = sourceLayer.speedCurve || 'none';
        targetLayer.customSpeedCurve = Array.isArray(sourceLayer.customSpeedCurve)
          ? deepClone(sourceLayer.customSpeedCurve)
          : null;
      }
      applied.push('audio_speed');
    }

    return applied;
  },

  applyFilterAndAdjustToAll(project, sourceLayer) {
    if (!project || !sourceLayer) return 0;
    this.normalizeLayerVfxStack(sourceLayer);
    let count = 0;
    for (const l of project.layers) {
      if (l.id === sourceLayer.id || l.type === 'audio' || l.type === 'group' || l.type === 'adjustment') continue;
      l.filterId = sourceLayer.filterId || 'normal';
      l.filterIntensity = sourceLayer.filterIntensity ?? 1;
      l.fx = deepClone(sourceLayer.fx || {});
      l.vfx = deepClone(sourceLayer.vfx || l.vfx);
      l.vfxStack = deepClone(sourceLayer.vfxStack || []);
      l._vfxStackExplicit = Boolean(sourceLayer.vfxStack && sourceLayer.vfxStack.length);
      this.normalizeLayerVfxStack(l);
      count++;
    }
    return count;
  },

  autoEditArrangeClips(project, mediaItems, templateId) {
    const visuals = (mediaItems || []).filter((m) => m.type === 'video' || m.type === 'image');
    if (visuals.length === 0) return 0;
    const fps = Math.max(1, project.fps || 30);
    const created = [];
    let cursor = 0;
    const clipSec = templateId === 'flashBeat' ? 1.4 : templateId === 'carousel3D' ? 2.5 : 2.8;
    const clipFrames = Math.max(20, Math.round(clipSec * fps));
    const beats = [];

    const maxClips = Math.min(8, visuals.length);
    for (let i = 0; i < maxClips; i++) {
      const m = visuals[i];
      const layer = this.createMediaLayer(project, m, cursor);
      layer.endFrame = cursor + clipFrames;
      if (templateId === 'flashBeat') {
        layer.vfx = { type: i % 2 === 0 ? 'flashPulse' : 'zoomBlur', intensity: 0.72, speed: 1.2 };
        layer.transitions = { inType: 'zoomIn', inFrames: 8, outType: 'crossfade', outFrames: 6 };
        layer.speedCurve = 'montage';
        KeyframeEngine.applyPreset(layer, 'zoomIn', project.width, project.height, 14);
      } else if (templateId === 'carousel3D') {
        layer.filterId = 'cinema';
        layer.transitions = { inType: 'crossfade', inFrames: 15, outType: 'crossfade', outFrames: 15 };
        KeyframeEngine.applyPreset(layer, 'float3D', project.width, project.height, 24);
      } else {
        layer.filterId = 'warm';
        layer.transitions = { inType: i % 2 === 0 ? 'wipeRight' : 'slideLeft', inFrames: 12, outType: 'crossfade', outFrames: 10 };
        layer.speedCurve = 'hero';
      }
      beats.push(cursor);
      created.push(layer);
      cursor += clipFrames;
    }

    if (templateId === 'carousel3D') {
      KeyframeEngine.applyCameraPreset(project.camera, 'orbit360', cursor);
    } else if (templateId === 'flashBeat') {
      KeyframeEngine.applyCameraPreset(project.camera, 'dollyIn', cursor);
    } else {
      KeyframeEngine.applyCameraPreset(project.camera, 'kenBurns', cursor);
    }

    // Assign all generated clips onto Main Track sequentially
    created.forEach((l) => { l.trackRole = 'main'; });
    project.layers = [...created.reverse(), ...project.layers.filter((l) => l.type === 'audio')];
    this.normalizeTrackZOrder(project);
    project.beatMarkers = [...new Set([...(project.beatMarkers || []), ...beats])].sort((a, b) => a - b);
    this.ensureProjectDuration(project, cursor + fps);
    return created.length;
  },

  isMainTrackLayer(layer) {
    return Boolean(layer && layer.trackRole === 'main');
  },

  getMainTrackClips(project) {
    if (!project || !Array.isArray(project.layers)) return [];
    return project.layers
      .filter((l) => l.trackRole === 'main')
      .sort((a, b) => (a.startFrame - b.startFrame) || (a.endFrame - b.endFrame));
  },

  getMainTrackEndFrame(project) {
    const mainClips = this.getMainTrackClips(project);
    if (mainClips.length === 0) return 0;
    return Math.max(0, ...mainClips.map((c) => Number(c.endFrame) || 0));
  },

  shiftLayerKeyframes(layer, deltaFrames) {
    if (!layer || !deltaFrames || !layer.keyframes) return;
    for (const prop of Object.keys(layer.keyframes)) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list)) continue;
      for (const kf of list) {
        kf.frame = Math.max(0, Math.round(kf.frame + deltaFrames));
      }
      list.sort((a, b) => a.frame - b.frame);
    }
  },

  /**
   * Ensures 3-zone structure & Z-order:
   * - Top (overlays): non-audio layers (text, shape, adjustment, overlay image/video, group)
   * - Middle (mainTrack): ONLY video & image with trackRole === 'main'
   * - Bottom (audios): ONLY audio layers
   */
  normalizeTrackZOrder(project) {
    if (!project || !Array.isArray(project.layers)) return;
    const overlays = [];
    const mainTrack = [];
    const audios = [];
    for (const l of project.layers) {
      if (!l) continue;
      if (l.type === 'audio') {
        l.trackRole = null;
        audios.push(l);
      } else if (l.trackRole === 'main' && (l.type === 'video' || l.type === 'image')) {
        mainTrack.push(l);
      } else {
        if (l.trackRole === 'main') l.trackRole = 'overlay';
        overlays.push(l);
      }
    }
    mainTrack.sort((a, b) => (b.startFrame - a.startFrame) || (b.endFrame - a.endFrame));
    project.layers = [...overlays, ...mainTrack, ...audios];
  },

  /**
   * Packs Main Track clips contiguously starting from anchorFrame (default 0).
   * If orderedIds is provided, clips are arranged in that exact sequence.
   */
  reflowMainTrack(project, anchorFrame = 0, orderedIds = null) {
    if (!project || !Array.isArray(project.layers)) return [];
    const currentClips = this.getMainTrackClips(project);
    if (currentClips.length === 0) return [];

    let sequence = currentClips;
    if (Array.isArray(orderedIds) && orderedIds.length > 0) {
      const byId = new Map(currentClips.map((c) => [c.id, c]));
      const reordered = [];
      for (const id of orderedIds) {
        const c = byId.get(id);
        if (c) {
          reordered.push(c);
          byId.delete(id);
        }
      }
      for (const rem of byId.values()) reordered.push(rem);
      sequence = reordered;
    }

    const oldNeighbors = new Map();
    for (let i = 0; i < currentClips.length; i++) {
      oldNeighbors.set(currentClips[i].id, {
        prevId: i > 0 ? currentClips[i - 1].id : null,
        nextId: i < currentClips.length - 1 ? currentClips[i + 1].id : null
      });
    }

    let cursor = Math.max(0, Math.round(anchorFrame));
    for (let i = 0; i < sequence.length; i++) {
      const clip = sequence[i];
      const len = Math.max(5, (clip.endFrame || 0) - (clip.startFrame || 0));
      const delta = cursor - clip.startFrame;
      clip.startFrame = cursor;
      clip.endFrame = cursor + len;
      if (delta !== 0) {
        this.shiftLayerKeyframes(clip, delta);
      }
      // If neighbor sequence changed due to reorder, clear broken edge transitions
      if (Array.isArray(orderedIds)) {
        const prevOld = oldNeighbors.get(clip.id);
        const newPrevId = i > 0 ? sequence[i - 1].id : null;
        const newNextId = i < sequence.length - 1 ? sequence[i + 1].id : null;
        if (clip.transitions) {
          if (prevOld && prevOld.prevId !== newPrevId && clip.transitions.inType !== 'none') {
            clip.transitions.inType = 'none';
          }
          if (prevOld && prevOld.nextId !== newNextId && clip.transitions.outType !== 'none') {
            clip.transitions.outType = 'none';
          }
        }
      }
      cursor += len;
    }

    this.normalizeTrackZOrder(project);
    this.ensureProjectDuration(project, cursor);
    return sequence;
  },

  addToMainTrack(project, layer, options = {}) {
    if (!project || !layer) return null;
    // Strict Main Track rule: ONLY video and image items allowed on Main Track
    if (layer.type !== 'video' && layer.type !== 'image') {
      layer.trackRole = layer.type === 'audio' ? null : 'overlay';
      this.addLayer(project, layer);
      this.normalizeTrackZOrder(project);
      return layer;
    }
    layer.trackRole = 'main';
    const len = Math.max(15, (layer.endFrame || 0) - (layer.startFrame || 0));
    const currentEnd = this.getMainTrackEndFrame(project);
    const startF = options.insertFrame !== undefined && options.insertFrame !== null
      ? Math.max(0, Math.round(options.insertFrame))
      : currentEnd;

    layer.startFrame = startF;
    layer.endFrame = startF + len;
    project.layers.push(layer);

    if (options.insertFrame !== undefined && options.insertFrame !== null && project.settings?.rippleMode !== false) {
      const ordered = this.getMainTrackClips(project);
      const existingOthers = ordered.filter((c) => c.id !== layer.id);
      const insertIdx = existingOthers.findIndex((c) => (c.startFrame + c.endFrame) * 0.5 >= startF);
      const nextSeq = insertIdx >= 0
        ? [...existingOthers.slice(0, insertIdx), layer, ...existingOthers.slice(insertIdx)]
        : [...existingOthers, layer];
      this.reflowMainTrack(project, 0, nextSeq.map((c) => c.id));
    } else if (project.settings?.rippleMode !== false) {
      this.reflowMainTrack(project, 0);
    } else {
      this.normalizeTrackZOrder(project);
      this.ensureProjectDuration(project, layer.endFrame);
    }
    return layer;
  },

  deleteMainOrLayer(project, layerId) {
    const target = project?.layers?.find((l) => l.id === layerId);
    if (!target) return false;
    const wasMain = target.trackRole === 'main';
    const deleted = this.deleteLayer(project, layerId);
    if (!deleted) return false;
    if (wasMain && project.settings?.rippleMode !== false) {
      this.reflowMainTrack(project, 0);
    }
    return true;
  },

  resolveNonOverlappingMainStart(project, movingLayerId, len, desiredStart) {
    const safeLen = Math.max(5, Math.round(len || 5));
    const raw = Math.max(0, Math.round(desiredStart || 0));
    const others = this.getMainTrackClips(project).filter((c) => c.id !== movingLayerId);
    if (others.length === 0) return raw;

    const slots = [];
    let cursor = 0;
    for (const c of others) {
      if (c.startFrame - cursor >= safeLen) {
        slots.push([cursor, c.startFrame - safeLen]);
      }
      cursor = Math.max(cursor, c.endFrame);
    }
    slots.push([cursor, Infinity]);

    let bestStart = cursor;
    let bestDist = Infinity;
    for (const [minS, maxS] of slots) {
      const clamped = Math.max(minS, Math.min(maxS, raw));
      const dist = Math.abs(clamped - raw);
      if (dist < bestDist) {
        bestDist = dist;
        bestStart = clamped;
      }
    }
    return bestStart;
  },

  trimMainOrClip(project, layerId, edge, newFrame, snapEnabled = true, playheadFrame = 0, threshold = 4) {
    const layer = project?.layers?.find((l) => l.id === layerId);
    if (!layer || layer.locked) return { startFrame: 0, endFrame: 0, snapInfo: { snapped: false, guideFrame: null, kind: null, label: null } };
    if (layer.trackRole !== 'main') {
      return this.trimClip(project, layerId, edge, newFrame, snapEnabled, playheadFrame, threshold);
    }
    if (project.settings?.rippleMode === false) {
      const others = this.getMainTrackClips(project).filter((c) => c.id !== layerId);
      const prevClip = [...others].reverse().find((c) => c.endFrame <= layer.startFrame);
      const nextClip = others.find((c) => c.startFrame >= layer.endFrame);
      const res = this.trimClip(project, layerId, edge, newFrame, snapEnabled, playheadFrame, threshold);
      const minLen = 5;
      if (edge === 'left' && prevClip && layer.startFrame < prevClip.endFrame) {
        const clampedStart = Math.min(layer.endFrame - minLen, prevClip.endFrame);
        const diff = clampedStart - layer.startFrame;
        layer.startFrame = clampedStart;
        layer.mediaOffsetFrames = Math.max(0, (layer.mediaOffsetFrames || 0) + Math.round(diff * (layer.speed || 1)));
      }
      if (edge === 'right' && nextClip && layer.endFrame > nextClip.startFrame) {
        layer.endFrame = Math.max(layer.startFrame + minLen, nextClip.startFrame);
      }
      return { startFrame: layer.startFrame, endFrame: layer.endFrame, snapInfo: res.snapInfo };
    }

    const mainSeq = this.getMainTrackClips(project);
    const idx = mainSeq.findIndex((c) => c.id === layerId);
    const oldStart = layer.startFrame;
    const oldEnd = layer.endFrame;
    const minLen = 5;

    if (edge === 'right') {
      const rawEnd = Math.max(oldStart + minLen, Math.round(newFrame));
      const snapInfo = this.snapEdgeFrameWithMeta(project, layerId, rawEnd, playheadFrame, snapEnabled, threshold, { minFrame: oldStart + minLen });
      layer.endFrame = Math.max(oldStart + minLen, snapInfo.frame);
      const delta = layer.endFrame - oldEnd;
      if (delta !== 0 && idx >= 0) {
        for (let i = idx + 1; i < mainSeq.length; i++) {
          const sib = mainSeq[i];
          sib.startFrame = Math.max(0, sib.startFrame + delta);
          sib.endFrame = Math.max(sib.startFrame + minLen, sib.endFrame + delta);
          this.shiftLayerKeyframes(sib, delta);
        }
      }
      this.ensureProjectDuration(project, this.getMainTrackEndFrame(project));
      return { startFrame: layer.startFrame, endFrame: layer.endFrame, snapInfo };
    } else {
      const maxStart = oldEnd - minLen;
      let f = Math.min(maxStart, Math.round(newFrame));
      let snapInfo = { frame: f, snapped: false, guideFrame: null, kind: null, label: null };
      if (snapEnabled && f >= -threshold) {
        const edgeRes = this.snapEdgeFrameWithMeta(project, layerId, f, playheadFrame, true, threshold, { minFrame: 0, maxFrame: maxStart });
        if (edgeRes.snapped) {
          f = edgeRes.frame;
          snapInfo = edgeRes;
        }
      }
      const trimDelta = f - oldStart;
      layer.startFrame = f;
      layer.mediaOffsetFrames = Math.max(0, (layer.mediaOffsetFrames || 0) + Math.round(trimDelta * (layer.speed || 1)));
      // Re-pack Main Track flush so trimming/extending head keeps Main Track contiguous from 0
      this.reflowMainTrack(project, 0, mainSeq.map((c) => c.id));
      return { startFrame: layer.startFrame, endFrame: layer.endFrame, snapInfo };
    }
  },

  reorderMainTrackClip(project, layerId, targetSlotIdx) {
    const seq = this.getMainTrackClips(project);
    const curIdx = seq.findIndex((c) => c.id === layerId);
    if (curIdx < 0) return false;
    const clamped = Math.max(0, Math.min(seq.length - 1, Math.round(targetSlotIdx)));
    if (clamped === curIdx) return false;
    const next = [...seq];
    const [moved] = next.splice(curIdx, 1);
    next.splice(clamped, 0, moved);
    this.reflowMainTrack(project, 0, next.map((c) => c.id));
    return true;
  },

  moveMainTrackClipStep(project, layerId, delta) {
    const seq = this.getMainTrackClips(project);
    const curIdx = seq.findIndex((c) => c.id === layerId);
    if (curIdx < 0) return false;
    return this.reorderMainTrackClip(project, layerId, curIdx + delta);
  },

  computeMainTrackTargetSlot(project, movingLayerId, dragCenterFrame) {
    const others = this.getMainTrackClips(project).filter((c) => c.id !== movingLayerId);
    for (let i = 0; i < others.length; i++) {
      const mid = (others[i].startFrame + others[i].endFrame) * 0.5;
      if (dragCenterFrame < mid) return i;
    }
    return others.length;
  },

  reorderMainTrackClipByFrame(project, layerId, dragCenterFrame) {
    const seq = this.getMainTrackClips(project);
    if (seq.length <= 1 || !seq.some((c) => c.id === layerId)) return false;
    const targetSlot = this.computeMainTrackTargetSlot(project, layerId, dragCenterFrame);
    return this.reorderMainTrackClip(project, layerId, targetSlot);
  },

  switchLayerTrackRole(project, layerId, targetRole, playheadFrame = 0) {
    const layer = project?.layers?.find((l) => l.id === layerId);
    if (!layer) return false;
    if (layer.type !== 'video' && layer.type !== 'image') return false;
    const nextRole = targetRole === 'main' ? 'main' : 'overlay';
    if (layer.trackRole === nextRole) return false;

    if (nextRole === 'overlay') {
      layer.trackRole = 'overlay';
      if (project.settings?.rippleMode !== false) {
        this.reflowMainTrack(project, 0);
      } else {
        this.normalizeTrackZOrder(project);
      }
      return true;
    }

    // Moving overlay -> main track
    const len = Math.max(5, (layer.endFrame || 0) - (layer.startFrame || 0));
    layer.trackRole = 'main';
    const mainOthers = this.getMainTrackClips(project).filter((c) => c.id !== layer.id);
    if (project.settings?.rippleMode !== false) {
      const appendStart = mainOthers.length > 0 ? Math.max(...mainOthers.map((c) => c.endFrame)) : 0;
      const oldStart = layer.startFrame;
      layer.startFrame = appendStart;
      layer.endFrame = appendStart + len;
      this.shiftLayerKeyframes(layer, appendStart - oldStart);
      this.reflowMainTrack(project, 0);
    } else {
      const targetStart = Math.max(0, Math.round(playheadFrame));
      const oldStart = layer.startFrame;
      layer.startFrame = targetStart;
      layer.endFrame = targetStart + len;
      this.shiftLayerKeyframes(layer, targetStart - oldStart);
      this.normalizeTrackZOrder(project);
      this.ensureProjectDuration(project, layer.endFrame);
    }
    return true;
  },

  /**
   * CapCut-style Delete Left / Delete Right at playhead:
   * - When playhead is inside the clip: trims/removes the left or right portion of the clip cleanly
   *   (updating mediaOffsetFrames, partitioning keyframes, and rippling Main Track if magnetic).
   * - When playhead is at/on a split seam or edge: deletes the adjacent left/right split piece on that track.
   */
  trimDeleteSideAtPlayhead(project, layerId, side, playheadFrame = 0) {
    if (!project || !Array.isArray(project.layers)) return null;
    const isLeft = side === 'left';
    const f = Math.max(0, Math.round(playheadFrame));
    let layer = project.layers.find((l) => l.id === layerId) || null;
    if (!layer) {
      const mainSeq = this.getMainTrackClips(project);
      layer = mainSeq.find((c) => f >= c.startFrame && f <= c.endFrame) || null;
    }
    if (!layer || layer.locked) return null;

    const minLen = 5;
    const wasMain = layer.trackRole === 'main';
    const rippleOn = project.settings?.rippleMode !== false;

    // Case 1: Playhead is strictly inside the target clip (at least minLen remains on kept side)
    if (isLeft && f > layer.startFrame + 1 && f <= layer.endFrame - minLen) {
      const origStart = layer.startFrame;
      const origEnd = layer.endFrame;
      const origOffset = layer.mediaOffsetFrames || 0;
      const spd = layer.speed || 1;
      const reversed = Boolean(layer.reversed);

      const wasmOffsets = WasmBridge.splitOffsets(origStart, origEnd, f, origOffset, spd, reversed);
      const rightOffset = wasmOffsets
        ? wasmOffsets.rightOffset
        : reversed
          ? origOffset
          : origOffset + Math.round((f - origStart) * spd);

      KeyframeEngine.trimKeyframesAtBoundary(layer, 'right', f);
      layer.startFrame = f;
      layer.mediaOffsetFrames = Math.max(0, rightOffset);
      if (layer.transitions) layer.transitions.inType = 'none';

      if (wasMain && rippleOn) {
        this.reflowMainTrack(project, 0);
      }
      return {
        action: 'trimmed_left',
        selectedId: layer.id,
        playheadFrame: wasMain && rippleOn ? layer.startFrame : f
      };
    }

    if (!isLeft && f >= layer.startFrame + minLen && f < layer.endFrame - 1) {
      const origStart = layer.startFrame;
      const origEnd = layer.endFrame;
      const origOffset = layer.mediaOffsetFrames || 0;
      const spd = layer.speed || 1;
      const reversed = Boolean(layer.reversed);

      if (reversed) {
        const wasmOffsets = WasmBridge.splitOffsets(origStart, origEnd, f, origOffset, spd, true);
        layer.mediaOffsetFrames = Math.max(
          0,
          wasmOffsets ? wasmOffsets.leftOffset : origOffset + Math.round((origEnd - f) * spd)
        );
      }

      KeyframeEngine.trimKeyframesAtBoundary(layer, 'left', f);
      layer.endFrame = f;
      if (layer.transitions) layer.transitions.outType = 'none';

      if (wasMain && rippleOn) {
        this.reflowMainTrack(project, 0);
      }
      return {
        action: 'trimmed_right',
        selectedId: layer.id,
        playheadFrame: Math.min(f, layer.endFrame)
      };
    }

    // Case 2: Playhead sits on/near a split seam — remove the adjacent split clip on the requested side
    const pool = wasMain
      ? this.getMainTrackClips(project)
      : project.layers
          .filter((l) => l.trackRole !== 'main' && l.type === layer.type && !l.locked)
          .sort((a, b) => (a.startFrame - b.startFrame) || (a.endFrame - b.endFrame));

    let victim = null;
    if (isLeft) {
      if (layer.endFrame <= f + 2) {
        victim = layer;
      } else {
        const leftCands = pool
          .filter((c) => c.id !== layer.id && c.endFrame <= f + 2 && !c.locked)
          .sort((a, b) => (a.endFrame - b.endFrame) || (a.startFrame - b.startFrame));
        if (leftCands.length > 0) {
          victim = leftCands[leftCands.length - 1];
        }
      }
    } else {
      if (layer.startFrame >= f - 2) {
        victim = layer;
      } else {
        const rightCands = pool
          .filter((c) => c.id !== layer.id && c.startFrame >= f - 2 && !c.locked)
          .sort((a, b) => (a.startFrame - b.startFrame) || (a.endFrame - b.endFrame));
        if (rightCands.length > 0) {
          victim = rightCands[0];
        }
      }
    }
    if (!victim) return null;

    const victimStart = victim.startFrame;
    const victimWasMain = victim.trackRole === 'main';
    const survivorHint = pool.find((c) => c.id !== victim.id && (isLeft ? c.startFrame >= victim.endFrame - 2 : c.endFrame <= victim.startFrame + 2))
      || pool.find((c) => c.id !== victim.id)
      || null;

    this.deleteMainOrLayer(project, victim.id);
    const nextSelectedId = (layer.id !== victim.id && project.layers.some((l) => l.id === layer.id))
      ? layer.id
      : (survivorHint && project.layers.some((l) => l.id === survivorHint.id) ? survivorHint.id : (project.layers[0]?.id || null));

    return {
      action: isLeft ? 'deleted_left' : 'deleted_right',
      selectedId: nextSelectedId,
      playheadFrame: victimWasMain && rippleOn ? victimStart : f
    };
  },

  /**
   * 2D Drag & Drop placement inside the timeline:
   * - Drop visual overlay clip onto Main Track at dragCenterFrame slot
   * - Drop Main Track clip into Overlay track at targetStartFrame
   * - Reorder Overlay / Text / Shape / Audio lane vertically while updating time position
   */
  dropLayerInTimeline(project, layerId, {
    targetRole = null,
    targetLayerIndex = null,
    targetOverlayRowId = null,
    targetOverlayType = null,
    targetStartFrame = null,
    dragCenterFrame = null
  } = {}) {
    const layer = project?.layers?.find((l) => l.id === layerId);
    if (!layer || layer.locked) return false;

    const oldStart = layer.startFrame;
    const len = Math.max(5, (layer.endFrame || 0) - oldStart);
    let changed = false;

    if (targetRole === 'main') {
      if (layer.type !== 'video' && layer.type !== 'image') return false;
      layer.trackRole = 'main';
      layer.overlayRowId = null;
      if (!project.layers.some((l) => l.id === layer.id)) {
        project.layers.push(layer);
      }
      const centerF = Number.isFinite(dragCenterFrame) ? dragCenterFrame : (oldStart + len * 0.5);
      const slot = this.computeMainTrackTargetSlot(project, layer.id, centerF);
      const others = this.getMainTrackClips(project).filter((c) => c.id !== layer.id);
      const clampedSlot = Math.max(0, Math.min(others.length, slot));
      const nextSeq = [...others.slice(0, clampedSlot), layer, ...others.slice(clampedSlot)];
      if (project.settings?.rippleMode !== false) {
        this.reflowMainTrack(project, 0, nextSeq.map((c) => c.id));
      } else {
        const nextS = this.resolveNonOverlappingMainStart(project, layer.id, len, targetStartFrame ?? oldStart);
        layer.startFrame = nextS;
        layer.endFrame = nextS + len;
        this.shiftLayerKeyframes(layer, nextS - oldStart);
        this.normalizeTrackZOrder(project);
        this.ensureProjectDuration(project, layer.endFrame);
      }
      return true;
    }

    const canMergeRow = Boolean(
      targetOverlayRowId &&
      targetOverlayType &&
      this.getOverlayLaneTypeKey(layer) === targetOverlayType &&
      !String(targetOverlayType).startsWith('single:')
    );

    if (targetRole === 'overlay' && layer.trackRole === 'main') {
      layer.trackRole = 'overlay';
      const nextRowId = canMergeRow ? targetOverlayRowId : uid('orow');
      layer.overlayRowId = nextRowId;
      const desiredS = Math.max(0, Math.round(targetStartFrame ?? oldStart));
      const nextS = canMergeRow
        ? this.resolveNonOverlappingRowStart(project, layer.id, len, desiredS, nextRowId)
        : desiredS;
      layer.startFrame = nextS;
      layer.endFrame = nextS + len;
      this.shiftLayerKeyframes(layer, nextS - oldStart);
      if (project.settings?.rippleMode !== false) {
        this.reflowMainTrack(project, 0);
      }
      if (!canMergeRow && Number.isInteger(targetLayerIndex)) {
        this.moveLayerToIndex(project, layer.id, targetLayerIndex);
      }
      this.normalizeTrackZOrder(project);
      this.ensureProjectDuration(project, layer.endFrame);
      return true;
    }

    if (canMergeRow && layer.trackRole !== 'main' && layer.type !== 'audio') {
      layer.overlayRowId = targetOverlayRowId;
      const desiredS = Math.max(0, Math.round(targetStartFrame ?? oldStart));
      const nextS = this.resolveNonOverlappingRowStart(project, layer.id, len, desiredS, targetOverlayRowId);
      layer.startFrame = nextS;
      layer.endFrame = nextS + len;
      if (nextS !== oldStart) {
        this.shiftLayerKeyframes(layer, nextS - oldStart);
      }
      this.ensureProjectDuration(project, layer.endFrame);
      return true;
    }

    if (Number.isFinite(targetStartFrame)) {
      let nextS = Math.max(0, Math.round(targetStartFrame));
      if (this.isMergeableOverlayLayer(layer) && layer.overlayRowId && !Number.isInteger(targetLayerIndex)) {
        nextS = this.resolveNonOverlappingRowStart(project, layer.id, len, nextS, layer.overlayRowId);
      }
      if (nextS !== oldStart) {
        layer.startFrame = nextS;
        layer.endFrame = nextS + len;
        this.shiftLayerKeyframes(layer, nextS - oldStart);
        this.ensureProjectDuration(project, layer.endFrame);
        changed = true;
      }
    }

    if (Number.isInteger(targetLayerIndex)) {
      const targetLayer = project.layers[targetLayerIndex];
      const sameZone = targetLayer && ((layer.type === 'audio') === (targetLayer.type === 'audio'));
      if (sameZone) {
        if (this.isMergeableOverlayLayer(layer) && this.getOverlayRowSiblings(project, layer).length > 0) {
          layer.overlayRowId = uid('orow');
          changed = true;
        }
        if (this.moveLayerToIndex(project, layer.id, targetLayerIndex)) {
          this.normalizeTrackZOrder(project);
          changed = true;
        }
      }
    }

    return changed;
  },

  findTransitionJunctions(project) {
    if (!project || !Array.isArray(project.layers)) return [];
    const groups = [this.getMainTrackClips(project)];
    const overlayRows = this.buildOverlayRows(project);
    for (const r of overlayRows) {
      if (r.layers.length >= 2) groups.push(r.layers);
    }
    const junctions = [];
    const fps = Math.max(1, project.fps || 30);

    for (const group of groups) {
      const sorted = [...group].sort((a, b) => (a.startFrame - b.startFrame) || (a.endFrame - b.endFrame));
      const usedRightIds = new Set();
      for (let i = 0; i < sorted.length - 1; i++) {
        const left = sorted[i];
        let bestRight = null;
        let bestAbsGap = Infinity;

        for (let j = i + 1; j < sorted.length; j++) {
          const cand = sorted[j];
          if (usedRightIds.has(cand.id)) continue;
          const gap = cand.startFrame - left.endFrame;
          if (gap > 2) break; // sorted ascending by startFrame
          if (gap >= -15 && cand.startFrame >= left.startFrame + 6 && cand.endFrame > left.endFrame) {
            const absGap = Math.abs(gap);
            if (absGap < bestAbsGap) {
              bestAbsGap = absGap;
              bestRight = cand;
            }
          }
        }

        if (bestRight) {
          usedRightIds.add(bestRight.id);
          const outT = left.transitions?.outType && left.transitions.outType !== 'none' ? left.transitions.outType : 'none';
          const inT = bestRight.transitions?.inType && bestRight.transitions.inType !== 'none' ? bestRight.transitions.inType : 'none';
          const activeType = outT !== 'none' ? outT : inT;
          const dur = activeType !== 'none'
            ? ((outT !== 'none' ? (left.transitions?.outFrames || 12) : 0) + (inT !== 'none' ? (bestRight.transitions?.inFrames || 12) : 0))
            : Math.round(fps * 0.8);
          junctions.push({
            id: `${left.id}__${bestRight.id}`,
            leftId: left.id,
            rightId: bestRight.id,
            left,
            right: bestRight,
            seamFrame: Math.round((left.endFrame + bestRight.startFrame) / 2),
            type: activeType,
            durationFrames: Math.max(4, Math.min(120, dur))
          });
        }
      }
    }
    return junctions.sort((a, b) => a.seamFrame - b.seamFrame);
  },

  applyTransitionBetweenClips(project, leftId, rightId, typeId, totalDurationFrames = 24) {
    if (!project || !Array.isArray(project.layers)) return false;
    const left = project.layers.find((l) => l.id === leftId);
    const right = project.layers.find((l) => l.id === rightId);
    if (!left || !right) return false;
    if (!left.transitions) left.transitions = { inType: 'none', inFrames: 15, outType: 'none', outFrames: 15 };
    if (!right.transitions) right.transitions = { inType: 'none', inFrames: 15, outType: 'none', outFrames: 15 };

    if (!typeId || typeId === 'none') {
      left.transitions.outType = 'none';
      right.transitions.inType = 'none';
      return true;
    }

    // Center-pulled symmetric duration: split half into left outFrames and half into right inFrames
    const lenL = Math.max(4, (left.endFrame || 0) - (left.startFrame || 0));
    const lenR = Math.max(4, (right.endFrame || 0) - (right.startFrame || 0));
    const maxPerSide = Math.max(2, Math.min(Math.floor(lenL * 0.45), Math.floor(lenR * 0.45)));
    const total = Math.max(4, Math.min(maxPerSide * 2, Math.min(120, Math.round(Number(totalDurationFrames) || 24))));
    const halfLeft = Math.floor(total / 2);
    const halfRight = total - halfLeft;
    left.transitions.outType = typeId;
    left.transitions.outFrames = Math.max(2, Math.min(maxPerSide, halfLeft));
    right.transitions.inType = typeId;
    right.transitions.inFrames = Math.max(2, Math.min(maxPerSide, halfRight));
    return true;
  },

  resizeTransitionJunction(project, leftId, rightId, totalDurationFrames) {
    if (!project || !Array.isArray(project.layers)) return false;
    const left = project.layers.find((l) => l.id === leftId);
    const right = project.layers.find((l) => l.id === rightId);
    if (!left || !right) return false;
    const activeType = (left.transitions?.outType && left.transitions.outType !== 'none')
      ? left.transitions.outType
      : (right.transitions?.inType && right.transitions.inType !== 'none' ? right.transitions.inType : 'crossfade');
    return this.applyTransitionBetweenClips(project, leftId, rightId, activeType, totalDurationFrames);
  },

  applyTransitionToAllJunctions(project, typeId, totalDurationFrames = 24) {
    const junctions = this.findTransitionJunctions(project);
    let count = 0;
    for (const j of junctions) {
      if (this.applyTransitionBetweenClips(project, j.leftId, j.rightId, typeId, totalDurationFrames)) {
        count++;
      }
    }
    return count;
  },

  getProjectContentEndFrame(project) {
    if (!project || !Array.isArray(project.layers) || project.layers.length === 0) {
      return project?.durationFrames || 150;
    }
    const maxEnd = Math.max(0, ...project.layers.map((l) => Number(l.endFrame) || 0));
    return maxEnd > 0 ? maxEnd : (project.durationFrames || 150);
  },

  getPlayheadMaxFrame(project) {
    if (!project || !Array.isArray(project.layers) || project.layers.length === 0) {
      return 0;
    }
    let maxEnd = 0;
    for (const l of project.layers) {
      if (!l) continue;
      const ef = Math.max(0, Math.round(Number(l.endFrame) || 0));
      if (ef > maxEnd) maxEnd = ef;
    }
    return maxEnd;
  },

  applyTextTemplate(project, layer, rawTpl, options = {}) {
    if (!project || !layer || layer.type !== 'text') {
      return { textLayer: layer || null, shapeLayers: [] };
    }
    const tpl = resolveTextTemplate(rawTpl);
    const cw = project.width || 1280;
    const ch = project.height || 720;
    const prevText = String(layer.textProps?.text || '').trim();
    const keepUserText = !options.replaceText && Boolean(prevText && prevText !== 'LUKRIS STUDIO' && prevText !== 'MOTIONFLOW');

    const tplProps = deepClone(tpl.textProps || {});
    if (!layer.textProps) layer.textProps = {};
    Object.assign(layer.textProps, tplProps, {
      text: keepUserText ? layer.textProps.text : (tplProps.text || tpl.label),
      margin: {
        top: Number(tplProps.margin?.top ?? 8),
        right: Number(tplProps.margin?.right ?? 18),
        bottom: Number(tplProps.margin?.bottom ?? 8),
        left: Number(tplProps.margin?.left ?? 18)
      }
    });

    layer.textTemplateId = tpl.id;
    layer.textAnimUnit = tpl.textAnimUnit || 'sentence';
    if (!keepUserText || layer.name === 'Title Text') {
      layer.name = tpl.label;
    }

    if (options.applyTransform !== false && tpl.defaultTransform) {
      layer.transform.x = Math.round((Number(tpl.defaultTransform.xRatio) || 0) * cw);
      layer.transform.y = Math.round((Number(tpl.defaultTransform.yRatio) || 0) * ch);
      layer.transform.scaleX = Number(tpl.defaultTransform.scaleX ?? 1);
      layer.transform.scaleY = Number(tpl.defaultTransform.scaleY ?? 1);
      layer.transform.rotation = Number(tpl.defaultTransform.rotation ?? 0);
    }

    KeyframeEngine.clearPresetCategory(layer, 'in');
    KeyframeEngine.clearPresetCategory(layer, 'out');
    KeyframeEngine.clearPresetCategory(layer, 'combo');
    layer.presetInId = null;
    layer.presetOutId = null;
    layer.presetComboId = null;
    layer.activePresetId = null;

    const anims = tpl.animations || {};
    const inPresetId = anims.in?.presetId || tpl.presetIn || null;
    const outPresetId = anims.out?.presetId || tpl.presetOut || null;
    const comboPresetId = anims.combo?.presetId || tpl.presetCombo || null;
    if (inPresetId) {
      KeyframeEngine.applyPreset(layer, inPresetId, cw, ch, options.inDurFrames || anims.in?.durFrames || 18);
    }
    if (outPresetId) {
      KeyframeEngine.applyPreset(layer, outPresetId, cw, ch, options.outDurFrames || anims.out?.durFrames || 16);
    }
    if (comboPresetId) {
      KeyframeEngine.applyPreset(layer, comboPresetId, cw, ch, options.comboDurFrames || anims.combo?.durFrames || 24);
    }
    layer.activePresetId = inPresetId || comboPresetId || outPresetId || null;

    // Remove previous companion shapes belonging to this text layer before spawning updated ones
    if (Array.isArray(project.layers)) {
      project.layers = project.layers.filter((l) => l && l.companionOfLayerId !== layer.id);
    }

    const shapeLayers = [];
    if (options.spawnShapes !== false && Array.isArray(tpl.shapes) && tpl.shapes.length > 0) {
      const sortedShapes = [...tpl.shapes].sort((a, b) => (Number(a.zOffset) || -1) - (Number(b.zOffset) || -1));
      const baseX = Number(layer.transform?.x) || 0;
      const baseY = Number(layer.transform?.y) || 0;
      for (const spec of sortedShapes) {
        const sw = spec.widthRatio
          ? Math.max(24, Math.round(cw * Number(spec.widthRatio)))
          : Math.max(4, Math.round(Number(spec.width) || 320));
        const sh = Math.max(4, Math.round(Number(spec.height) || 84));
        const sx = Math.round(baseX + (Number(spec.dx) || 0) + (Number(spec.dxRatio) || 0) * cw);
        const sy = Math.round(baseY + (Number(spec.dy) || 0) + (Number(spec.dyRatio) || 0) * ch);
        const shapeLayer = this.createShapeLayer(project, spec.shapeType || 'rectangle', layer.startFrame, {
          name: `${tpl.label} · ${spec.label || 'Shape'}`,
          endFrame: layer.endFrame,
          width: sw,
          height: sh,
          trackRole: 'overlay',
          companionOfLayerId: layer.id,
          templateShapeId: spec.id || null,
          transform: {
            x: sx,
            y: sy,
            rotation: Number(spec.rotation) || 0,
            opacity: spec.opacity ?? 1
          },
          shapeProps: {
            shapeType: spec.shapeType || 'rectangle',
            fillColor: spec.fillColor || '#0F172A',
            strokeColor: spec.strokeColor || '#A3FF12',
            strokeWidth: Number(spec.strokeWidth) || 0,
            cornerRadius: Number(spec.cornerRadius) || 0
          }
        });
        const sAnims = spec.animations || {};
        if (sAnims.in?.presetId) {
          KeyframeEngine.applyPreset(shapeLayer, sAnims.in.presetId, cw, ch, sAnims.in.durFrames || 16);
        }
        if (sAnims.out?.presetId) {
          KeyframeEngine.applyPreset(shapeLayer, sAnims.out.presetId, cw, ch, sAnims.out.durFrames || 14);
        }
        if (sAnims.combo?.presetId) {
          KeyframeEngine.applyPreset(shapeLayer, sAnims.combo.presetId, cw, ch, sAnims.combo.durFrames || 24);
        }
        shapeLayer.activePresetId = sAnims.in?.presetId || sAnims.combo?.presetId || sAnims.out?.presetId || null;

        // Place companion shape immediately AFTER textLayer so renderer draws it behind textLayer
        const textIdx = project.layers.indexOf(layer);
        if (textIdx >= 0) {
          project.layers.splice(textIdx + 1, 0, shapeLayer);
        } else {
          project.layers.push(shapeLayer);
        }
        shapeLayers.push(shapeLayer);
      }
    }

    this.normalizeTrackZOrder(project);
    this.ensureProjectDuration(project, layer.endFrame);
    return { textLayer: layer, shapeLayers };
  },

  insertTextTemplate(project, rawTpl, startFrame = 0) {
    if (!project) return { textLayer: null, shapeLayers: [] };
    const tpl = resolveTextTemplate(rawTpl);
    const fps = Math.max(1, project.fps || 30);
    const safeStart = Math.max(0, Math.round(Number(startFrame) || 0));
    const durFrames = Math.max(15, Math.round((tpl.durationSec || 4) * fps));
    const layer = this.createTextLayer(project, safeStart);
    layer.name = tpl.label;
    layer.endFrame = safeStart + durFrames;
    this.addLayer(project, layer);
    return this.applyTextTemplate(project, layer, tpl, {
      replaceText: true,
      applyTransform: true,
      spawnShapes: true
    });
  }
};
