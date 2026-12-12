import { assetPreset, writeMotion } from './lukrisAssets.js';
import { applyEasing, lerp, lerpColorHex, normalizeHexColor, parseColorHexAndAlpha, hexToRgbaCss, uid } from '../utils/math.js';
import { GsapMotionEngine } from './gsapEngine.js';

export const COLOR_KEYFRAME_PROPS = new Set([
  'color',
  'strokeColor',
  'gradientColor2',
  'strokeGradientColor2',
  'shadowColor',
  'glowColor',
  'lightColor'
]);

export function isColorKeyframeProp(prop) {
  return COLOR_KEYFRAME_PROPS.has(prop);
}

export function parseNumericFontWeight(raw, fallback = 700) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(100, Math.min(900, Math.round(raw)));
  }
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return fallback;
  if (s === 'normal') return 400;
  if (s === 'bold') return 700;
  const n = Number(s);
  if (Number.isFinite(n) && n > 0) {
    return Math.max(100, Math.min(900, Math.round(n)));
  }
  return fallback;
}

export const ANIMATABLE_PROPS = [
  { key: 'x', label: 'Position X', step: 1 },
  { key: 'y', label: 'Position Y', step: 1 },
  { key: 'z', label: 'Depth Z (3D)', step: 5 },
  { key: 'scaleX', label: 'Scale X', step: 0.05 },
  { key: 'scaleY', label: 'Scale Y', step: 0.05 },
  { key: 'scaleZ', label: 'Scale Z (3D)', step: 0.05 },
  { key: 'extrudeDepth', label: '3D Extrude / Tebal', step: 2 },
  { key: 'rotation', label: 'Rotation Z (°)', step: 1 },
  { key: 'rotX', label: '3D Tilt X (°)', step: 1 },
  { key: 'rotY', label: '3D Tilt Y (°)', step: 1 },
  { key: 'rotZ', label: 'Camera Roll Z (°)', step: 1 },
  { key: 'zoom', label: 'Camera Zoom', step: 0.05 },
  { key: 'opacity', label: 'Opacity', step: 0.05 },
  { key: 'anchorX', label: 'Anchor X', step: 1 },
  { key: 'anchorY', label: 'Anchor Y', step: 1 },
  { key: 'volume', label: 'Audio Volume', step: 0.05 },
  { key: 'intensity', label: 'Effect / Filter Intensity', step: 0.05 },
  { key: 'color', label: 'Fill Color', isColor: true },
  { key: 'gradientColor2', label: 'Fill Gradient 2', isColor: true },
  { key: 'strokeColor', label: 'Outline Color', isColor: true },
  { key: 'strokeGradientColor2', label: 'Outline Gradient 2', isColor: true },
  { key: 'shadowColor', label: 'Shadow Color', isColor: true },
  { key: 'glowColor', label: 'Glow Color', isColor: true },
  { key: 'textFillOpacity', label: 'Text Fill Opacity', step: 0.05 },
  { key: 'strokeOpacity', label: 'Outline Opacity', step: 0.05 },
  { key: 'strokeWidth', label: 'Stroke Width', step: 0.5 },
  { key: 'shadowOpacity', label: 'Shadow Opacity', step: 0.05 },
  { key: 'shadowBlur', label: 'Shadow Blur', step: 0.5 },
  { key: 'shadowDistance', label: 'Shadow Distance', step: 0.5 },
  { key: 'shadowAngle', label: 'Shadow Angle (°)', step: 5 },
  { key: 'textShadowBlur', label: 'Text Shadow Blur', step: 0.5 },
  { key: 'strokeShadowBlur', label: 'Outline Shadow Blur', step: 0.5 },
  { key: 'glowIntensity', label: 'Glow Intensity', step: 1 },
  { key: 'glowRadius', label: 'Glow Radius', step: 1 },
  { key: 'textGlow', label: 'Text Glow', step: 1 },
  { key: 'strokeGlow', label: 'Outline Glow', step: 1 },
  { key: 'blur', label: 'Blur', step: 0.2 },
  { key: 'textBlur', label: 'Text Blur', step: 0.2 },
  { key: 'strokeBlur', label: 'Outline Blur', step: 0.2 },
  { key: 'fontSize', label: 'Font Size', step: 1 },
  { key: 'fontWeight', label: 'Font Weight', step: 10 },
  { key: 'letterSpacing', label: 'Letter Spacing', step: 0.5 },
  { key: 'wordSpacing', label: 'Word Spacing', step: 0.5 },
  { key: 'lineHeight', label: 'Line Height', step: 0.05 },
  { key: 'baselineShift', label: 'Baseline Shift', step: 0.5 },
  { key: 'fxGlow', label: 'FX Glow', step: 1 },
  { key: 'fxTextGlow', label: 'FX Text Glow', step: 1 },
  { key: 'fxStrokeGlow', label: 'FX Outline Glow', step: 1 },
  { key: 'motionBlur', label: 'Motion Blur', step: 1 },
  { key: 'fxTextMotionBlur', label: 'Text Motion Blur', step: 1 },
  { key: 'fxStrokeMotionBlur', label: 'Outline Motion Blur', step: 1 },
  { key: 'fxRgbSplit', label: 'RGB Split', step: 1 },
  { key: 'fxTextRgbSplit', label: 'Text RGB Split', step: 1 },
  { key: 'fxStrokeRgbSplit', label: 'Outline RGB Split', step: 1 },
  { key: 'fxDisplacement', label: 'Displacement', step: 1 },
  { key: 'fxTextDisplacement', label: 'Text Displacement', step: 1 },
  { key: 'fxStrokeDisplacement', label: 'Outline Displacement', step: 1 },
  { key: 'fxWave', label: 'Wave Distortion', step: 1 },
  { key: 'fxTextWave', label: 'Text Wave Distortion', step: 1 },
  { key: 'fxStrokeWave', label: 'Outline Wave Distortion', step: 1 },
  { key: 'lightColor', label: 'Light Color', isColor: true },
  { key: 'lightIntensity', label: 'Light Intensity', step: 0.1 },
  { key: 'lightAngle', label: 'Spot Cone Angle (°)', step: 1 },
  { key: 'lightPenumbra', label: 'Spot Softness', step: 0.05 },
  { key: 'lightDistance', label: 'Light Range', step: 50 },
  { key: 'targetX', label: 'Light Target X', step: 5 },
  { key: 'targetY', label: 'Light Target Y', step: 5 },
  { key: 'targetZ', label: 'Light Target Z', step: 5 },
  { key: 'animTime', label: '3D Model Anim Time (s)', step: 0.05 }
];

export const KEYFRAME_LANE_GROUPS = [
  {
    key: 'position',
    label: 'Posisi',
    icon: 'bi-arrows-move',
    color: '#a3ff12',
    props: ['x', 'y', 'z'],
    defaultProps: ['x', 'y'],
    primaryProp: 'x'
  },
  {
    key: 'scale',
    label: 'Scale',
    icon: 'bi-arrows-angle-expand',
    color: '#a78bfa',
    props: ['scaleX', 'scaleY', 'scaleZ'],
    defaultProps: ['scaleX', 'scaleY'],
    primaryProp: 'scaleX'
  },
  {
    key: 'rotation',
    label: 'Rotasi',
    icon: 'bi-arrow-clockwise',
    color: '#f472b6',
    props: ['rotation', 'rotX', 'rotY'],
    defaultProps: ['rotation'],
    primaryProp: 'rotation'
  },
  {
    key: 'opacity',
    label: 'Opacity',
    icon: 'bi-brightness-half',
    color: '#34d399',
    props: ['opacity'],
    defaultProps: ['opacity'],
    primaryProp: 'opacity'
  },
  {
    key: 'volume',
    label: 'Volume',
    icon: 'bi-volume-up-fill',
    color: '#ffab40',
    props: ['volume'],
    defaultProps: ['volume'],
    primaryProp: 'volume'
  },
  {
    key: 'color',
    label: 'Warna',
    icon: 'bi-palette-fill',
    color: '#fb7185',
    props: ['color'],
    defaultProps: ['color'],
    primaryProp: 'color',
    isColor: true
  }
];

export const INTENSITY_LANE_GROUP = {
  key: 'intensity',
  label: 'Intensitas',
  icon: 'bi-sliders',
  color: '#fbbf24',
  props: ['intensity'],
  defaultProps: ['intensity'],
  primaryProp: 'intensity'
};

export const CAMERA_LANE_GROUPS = [
  {
    key: 'position',
    label: 'Posisi 3D (X/Y/Z)',
    icon: 'bi-arrows-move',
    color: '#a3ff12',
    props: ['x', 'y', 'z'],
    defaultProps: ['x', 'y', 'z'],
    primaryProp: 'x'
  },
  {
    key: 'rotation',
    label: 'Rotasi 3D',
    icon: 'bi-arrow-repeat',
    color: '#f472b6',
    props: ['rotX', 'rotY', 'rotZ'],
    defaultProps: ['rotX', 'rotY', 'rotZ'],
    primaryProp: 'rotY'
  },
  {
    key: 'zoom',
    label: 'Zoom Kamera',
    icon: 'bi-zoom-in',
    color: '#a78bfa',
    props: ['zoom'],
    defaultProps: ['zoom'],
    primaryProp: 'zoom'
  }
];

export const LIGHT_LANE_GROUPS = [
  {
    key: 'position',
    label: 'Posisi 3D (X/Y/Z)',
    icon: 'bi-arrows-move',
    color: '#a3ff12',
    props: ['x', 'y', 'z'],
    defaultProps: ['x', 'y', 'z'],
    primaryProp: 'x'
  },
  {
    key: 'lightTarget',
    label: 'Arah Sorot 3D',
    icon: 'bi-bullseye',
    color: '#4f8bff',
    props: ['targetX', 'targetY', 'targetZ'],
    defaultProps: ['targetX', 'targetY', 'targetZ'],
    primaryProp: 'targetX'
  },
  {
    key: 'lightPower',
    label: 'Cahaya 3D',
    icon: 'bi-lightbulb-fill',
    color: '#facc15',
    props: ['lightIntensity', 'lightAngle', 'lightPenumbra', 'lightDistance', 'lightColor'],
    defaultProps: ['lightIntensity', 'lightAngle', 'lightColor'],
    primaryProp: 'lightIntensity'
  }
];

export const EASING_TYPES = [
  { key: 'linear', label: 'Linear' },
  { key: 'easeIn', label: 'Ease In' },
  { key: 'easeOut', label: 'Ease Out' },
  { key: 'easeInOut', label: 'Ease In-Out' },
  { key: 'smooth', label: 'Smooth Spline' },
  { key: 'easeOutBack', label: 'Overshoot' },
  { key: 'spring', label: 'Spring Bounce' },
  { key: 'anticipate', label: 'Anticipate' },
  { key: 'hold', label: 'Hold (Tetap)' },
  { key: 'cubicBezier', label: 'Cubic Bezier' }
];

export const CUBIC_BEZIER_PRESETS = [
  { id: 'linear', label: 'Linear', bezier: [0.00, 0.00, 1.00, 1.00] },
  { id: 'easeOutExpo', label: 'Snap Out', bezier: [0.00, 1.00, 0.18, 1.00] },
  { id: 'easeInExpo', label: 'Whip In', bezier: [0.82, 0.00, 1.00, 0.00] },
  { id: 'easeInOutSine', label: 'Smooth S', bezier: [0.45, 0.00, 0.55, 1.00] },
  { id: 'easeInOutExpo', label: 'Hyper Step', bezier: [0.98, 0.00, 0.02, 1.00] },
  { id: 'slowMid', label: 'Slow Mid', bezier: [0.02, 0.96, 0.98, 0.04] },
  { id: 'backOut', label: 'Pop Over', bezier: [0.18, 1.55, 0.48, 1.00] },
  { id: 'backIn', label: 'Pull Back', bezier: [0.52, 0.00, 0.82, -0.55] },
  { id: 'backInOut', label: 'Sling Shot', bezier: [0.68, -0.60, 0.32, 1.60] },
  { id: 'rubberPeak', label: 'N-Wave', bezier: [0.04, 1.60, 0.96, -0.60] },
  { id: 'earlyKick', label: 'Early Kick', bezier: [0.05, 1.38, 0.68, 0.52] },
  { id: 'lateSnap', label: 'Late Snap', bezier: [0.32, 0.48, 0.95, -0.38] }
];

export const ANIMATION_PRESETS = [
  { id: 'textPopBounce', cat: 'in', target: 'text', label: 'Pop Teks', icon: 'bi-type' },
  { id: 'textSlideUpFade', cat: 'in', target: 'text', label: 'Muncul Bawah', icon: 'bi-arrow-up-short' },
  { id: 'textSlideLeftIn', cat: 'in', target: 'text', label: 'Masuk Kiri', icon: 'bi-arrow-right-short' },
  { id: 'textSlideRightIn', cat: 'in', target: 'text', label: 'Masuk Kanan', icon: 'bi-arrow-left-short' },
  { id: 'textZoomFocus', cat: 'in', target: 'text', label: 'Fokus Teks', icon: 'bi-zoom-in' },
  { id: 'textTypeReveal', cat: 'in', target: 'text', label: 'Kilap Masuk', icon: 'bi-stars' },
  { id: 'textDropBounce', cat: 'in', target: 'text', label: 'Jatuh Mantul', icon: 'bi-arrow-down-short' },
  { id: 'textFlipUp3D', cat: 'in', target: 'text', label: 'Lipat 3D', icon: 'bi-badge-3d' },
  { id: 'textElasticPop', cat: 'in', target: 'text', label: 'Elastis Pop', icon: 'bi-lightning-charge' },
  { id: 'textFadeDown', cat: 'out', target: 'text', label: 'Turun Pudar', icon: 'bi-arrow-down-short' },
  { id: 'textFadeUpOut', cat: 'out', target: 'text', label: 'Naik Pudar', icon: 'bi-arrow-up-short' },
  { id: 'textSlideLeftOut', cat: 'out', target: 'text', label: 'Geser Kiri', icon: 'bi-box-arrow-left' },
  { id: 'textSlideRightOut', cat: 'out', target: 'text', label: 'Geser Kanan', icon: 'bi-box-arrow-right' },
  { id: 'textZoomFadeOut', cat: 'out', target: 'text', label: 'Kecil Pudar', icon: 'bi-zoom-out' },
  { id: 'textZoomBurstOut', cat: 'out', target: 'text', label: 'Ledak Zoom', icon: 'bi-arrows-fullscreen' },
  { id: 'textFlipDown3D', cat: 'out', target: 'text', label: 'Lipat 3D Out', icon: 'bi-badge-3d' },
  { id: 'textShrinkSpinOut', cat: 'out', target: 'text', label: 'Putar Kecil', icon: 'bi-arrow-counterclockwise' },
  { id: 'textPulseGlow', cat: 'combo', target: 'text', label: 'Denyut Teks', icon: 'bi-heart-pulse' },
  { id: 'textWaveFloat', cat: 'combo', target: 'text', label: 'Ayun Teks', icon: 'bi-stopwatch' },
  { id: 'textWiggle', cat: 'combo', target: 'text', label: 'Getar Teks', icon: 'bi-vibrate' },
  { id: 'textFloatBob', cat: 'combo', target: 'text', label: 'Melayang', icon: 'bi-wind' },
  { id: 'textFlipCard3D', cat: 'combo', target: 'text', label: 'Ayun 3D', icon: 'bi-badge-3d' },
  { id: 'textSeqHeadlineDrop', cat: 'in', target: 'text', label: 'Headline Multi', icon: 'bi-layers-half', multiStage: true },
  { id: 'textSeqPopFlipOut', cat: 'out', target: 'text', label: 'Pop Lipat Out', icon: 'bi-layers-half', multiStage: true },
  { id: 'textSeqCinemaReveal', cat: 'combo', target: 'text', label: 'Sinema Multi', icon: 'bi-layers-half', multiStage: true },
  { id: 'fadeIn', cat: 'in', label: 'Fade In', icon: 'bi-brightness-high' },
  { id: 'fadeOut', cat: 'out', label: 'Fade Out', icon: 'bi-brightness-low' },
  { id: 'slideInLeft', cat: 'in', label: 'Slide In Left', icon: 'bi-box-arrow-in-right' },
  { id: 'slideInRight', cat: 'in', label: 'Slide In Right', icon: 'bi-box-arrow-in-left' },
  { id: 'slideInUp', cat: 'in', label: 'Slide Up', icon: 'bi-arrow-up-square' },
  { id: 'slideInDown', cat: 'in', label: 'Slide Down', icon: 'bi-arrow-down-square' },
  { id: 'diagSlideIn', cat: 'in', label: 'Geser Serong', icon: 'bi-arrow-up-right-square' },
  { id: 'slideOutLeft', cat: 'out', label: 'Slide Out Left', icon: 'bi-box-arrow-left' },
  { id: 'slideOutRight', cat: 'out', label: 'Slide Out Right', icon: 'bi-box-arrow-right' },
  { id: 'slideOutUp', cat: 'out', label: 'Slide Up Out', icon: 'bi-box-arrow-up' },
  { id: 'slideOutDown', cat: 'out', label: 'Drop Out', icon: 'bi-box-arrow-down' },
  { id: 'zoomIn', cat: 'in', label: 'Zoom In', icon: 'bi-zoom-in' },
  { id: 'zoomCrashIn', cat: 'in', label: 'Zoom Hantam', icon: 'bi-fullscreen-exit' },
  { id: 'zoomOut', cat: 'out', label: 'Zoom Out', icon: 'bi-zoom-out' },
  { id: 'zoomCrashOut', cat: 'out', label: 'Zoom Keluar', icon: 'bi-fullscreen' },
  { id: 'bounceIn', cat: 'in', label: 'Bounce In', icon: 'bi-activity' },
  { id: 'rubberIn', cat: 'in', label: 'Karet Kenyal', icon: 'bi-aspect-ratio' },
  { id: 'shrinkBounceOut', cat: 'out', label: 'Kecil Mantul', icon: 'bi-dash-circle' },
  { id: 'spinIn', cat: 'in', label: 'Spin In', icon: 'bi-arrow-clockwise' },
  { id: 'spinOut', cat: 'out', label: 'Spin Out', icon: 'bi-arrow-counterclockwise' },
  { id: 'tilt3DIn', cat: 'in', label: 'Flip 3D In', icon: 'bi-badge-3d' },
  { id: 'tilt3DOut', cat: 'out', label: 'Flip 3D Out', icon: 'bi-badge-3d' },
  { id: 'swingIn', cat: 'in', label: 'Ayun Masuk', icon: 'bi-stopwatch' },
  { id: 'swingOut', cat: 'out', label: 'Ayun Keluar', icon: 'bi-stopwatch' },
  { id: 'popUp', cat: 'in', label: 'Pop Up', icon: 'bi-stars' },
  { id: 'seqDramaticStage', cat: 'in', label: 'Masuk Beruntun', icon: 'bi-layers-half', multiStage: true },
  { id: 'seqSlidePopLock', cat: 'in', label: 'Geser & Kunci', icon: 'bi-layers-half', multiStage: true },
  { id: 'seqWhipBounceOut', cat: 'out', label: 'Keluar Beruntun', icon: 'bi-layers-half', multiStage: true },
  { id: 'rotate360', cat: 'combo', label: 'Rotate 360°', icon: 'bi-arrow-repeat' },
  { id: 'bounce', cat: 'combo', label: 'Bounce Pop', icon: 'bi-activity' },
  { id: 'shake', cat: 'combo', label: 'Shake', icon: 'bi-vibrate' },
  { id: 'pulseLoop', cat: 'combo', label: 'Heartbeat', icon: 'bi-heart-pulse' },
  { id: 'swing', cat: 'combo', label: 'Pendulum', icon: 'bi-stopwatch' },
  { id: 'kenBurnsZoom', cat: 'combo', label: 'Ken Burns', icon: 'bi-arrows-angle-expand' },
  { id: 'swayFloat', cat: 'combo', label: 'Goyang Halus', icon: 'bi-wind' },
  { id: 'bounceFallLoop', cat: 'combo', label: 'Lompat Beat', icon: 'bi-music-note-beamed' },
  { id: 'float3D', cat: 'combo', label: '3D Float', icon: 'bi-badge-3d' },
  { id: 'seqHeroShowcase', cat: 'combo', label: 'Showcase Multi', icon: 'bi-layers-half', multiStage: true },
  // 10 NEW IN Presets
  { id: 'sparkBurstIn', cat: 'in', label: 'Percikan Masuk', icon: 'bi-stars' },
  { id: 'stardustRiseIn', cat: 'in', label: 'Bintang Naik', icon: 'bi-magic' },
  { id: 'flipCardX3DIn', cat: 'in', label: 'Kartu 3D X In', icon: 'bi-badge-3d' },
  { id: 'doorSwing3DIn', cat: 'in', label: 'Pintu 3D In', icon: 'bi-door-open' },
  { id: 'vortexSpiralIn', cat: 'in', label: 'Pusaran 3D In', icon: 'bi-tornado' },
  { id: 'glitchFlickerIn', cat: 'in', label: 'Glitch Kilat In', icon: 'bi-lightning-charge' },
  { id: 'elasticDropIn', cat: 'in', label: 'Jatuh Membal', icon: 'bi-arrow-down-circle' },
  { id: 'depthZoom3DIn', cat: 'in', label: 'Terbang Maju 3D', icon: 'bi-badge-3d' },
  { id: 'cometTrailIn', cat: 'in', label: 'Jejak Komet In', icon: 'bi-fire' },
  { id: 'rollTumble3DIn', cat: 'in', label: 'Guling 3D In', icon: 'bi-arrow-clockwise' },
  // 10 NEW OUT Presets
  { id: 'shatterParticleOut', cat: 'out', label: 'Hancur Partikel', icon: 'bi-stars' },
  { id: 'emberDissolveOut', cat: 'out', label: 'Debu Bara Out', icon: 'bi-fire' },
  { id: 'flipCardX3DOut', cat: 'out', label: 'Kartu 3D X Out', icon: 'bi-badge-3d' },
  { id: 'doorSwing3DOut', cat: 'out', label: 'Pintu 3D Out', icon: 'bi-door-closed' },
  { id: 'vortexSuckOut', cat: 'out', label: 'Hisap Pusaran', icon: 'bi-tornado' },
  { id: 'glitchVanishOut', cat: 'out', label: 'Glitch Hilang', icon: 'bi-lightning-charge' },
  { id: 'blackHolePullOut', cat: 'out', label: 'Lubang Hitam', icon: 'bi-disc' },
  { id: 'depthFlyAway3DOut', cat: 'out', label: 'Terbang Jauh 3D', icon: 'bi-badge-3d' },
  { id: 'meteorDropOut', cat: 'out', label: 'Meteor Jatuh', icon: 'bi-meteor' },
  { id: 'rollTumble3DOut', cat: 'out', label: 'Guling 3D Out', icon: 'bi-arrow-counterclockwise' },
  // 10 NEW LOOP Presets
  { id: 'particleOrbitLoop', cat: 'combo', label: 'Orbit Partikel', icon: 'bi-globe2' },
  { id: 'sparkleAuraLoop', cat: 'combo', label: 'Aura Kilau', icon: 'bi-stars' },
  { id: 'confettiRainLoop', cat: 'combo', label: 'Hujan Konfeti', icon: 'bi-balloon' },
  { id: 'turntable3DLoop', cat: 'combo', label: 'Putar 3D Y', icon: 'bi-badge-3d' },
  { id: 'gyroCube3DLoop', cat: 'combo', label: 'Giroskop 3D', icon: 'bi-box' },
  { id: 'levitateOrbit3DLoop', cat: 'combo', label: 'Melayang 3D Pro', icon: 'bi-badge-3d' },
  { id: 'shockwavePulseLoop', cat: 'combo', label: 'Denyut Kejut', icon: 'bi-bullseye' },
  { id: 'neonStrobeLoop', cat: 'combo', label: 'Strobo Neon', icon: 'bi-lightning' },
  { id: 'fireflySwarmLoop', cat: 'combo', label: 'Kunang-Kunang', icon: 'bi-brightness-high' },
  { id: 'pendulum3DLoop', cat: 'combo', label: 'Ayun 3D', icon: 'bi-stopwatch' }
];

export const PARTICLE_ANIMATION_SPECS = {
  sparkBurstIn: { cat: 'in', mode: 'burstOut', shape: 'spark', count: 28, palette: ['#facc15', '#a3ff12', '#ffffff', '#fb923c'], glow: 0.9 },
  stardustRiseIn: { cat: 'in', mode: 'riseUp', shape: 'star', count: 24, palette: ['#38bdf8', '#e0f2fe', '#a78bfa', '#ffffff'], glow: 0.85 },
  vortexSpiralIn: { cat: 'in', mode: 'spiralIn', shape: 'spark', count: 30, palette: ['#22d3ee', '#818cf8', '#c084fc', '#ffffff'], glow: 0.9 },
  glitchFlickerIn: { cat: 'in', mode: 'glitchJitter', shape: 'shard', count: 22, palette: ['#f43f5e', '#22d3ee', '#a3ff12', '#ffffff'], glow: 0.7 },
  cometTrailIn: { cat: 'in', mode: 'trailDiagIn', shape: 'ember', count: 26, palette: ['#fb923c', '#facc15', '#fef08a', '#ffffff'], glow: 0.95 },

  shatterParticleOut: { cat: 'out', mode: 'shatter', shape: 'shard', count: 34, palette: ['#facc15', '#f472b6', '#38bdf8', '#ffffff'], glow: 0.75 },
  emberDissolveOut: { cat: 'out', mode: 'emberRise', shape: 'ember', count: 28, palette: ['#fb923c', '#f97316', '#fde047', '#f43f5e'], glow: 0.9 },
  vortexSuckOut: { cat: 'out', mode: 'spiralIn', shape: 'spark', count: 32, palette: ['#22d3ee', '#a855f7', '#38bdf8', '#ffffff'], glow: 0.9 },
  glitchVanishOut: { cat: 'out', mode: 'glitchJitter', shape: 'shard', count: 24, palette: ['#f43f5e', '#00f5d4', '#facc15', '#ffffff'], glow: 0.75 },
  blackHolePullOut: { cat: 'out', mode: 'implodeDark', shape: 'ember', count: 32, palette: ['#9333ea', '#6366f1', '#c084fc', '#e879f9'], glow: 0.85 },
  meteorDropOut: { cat: 'out', mode: 'meteorFall', shape: 'ember', count: 26, palette: ['#f97316', '#facc15', '#ef4444', '#ffffff'], glow: 0.95 },

  particleOrbitLoop: { cat: 'combo', mode: 'orbit3d', shape: 'ember', count: 22, palette: ['#38bdf8', '#a3ff12', '#818cf8', '#ffffff'], glow: 0.9 },
  sparkleAuraLoop: { cat: 'combo', mode: 'aura', shape: 'star', count: 24, palette: ['#fde047', '#ffffff', '#a3ff12', '#38bdf8'], glow: 0.9 },
  confettiRainLoop: { cat: 'combo', mode: 'confetti', shape: 'confetti', count: 28, palette: ['#f472b6', '#facc15', '#38bdf8', '#a3ff12', '#c084fc'], glow: 0.25 },
  levitateOrbit3DLoop: { cat: 'combo', mode: 'orbit3d', shape: 'star', count: 18, palette: ['#a3ff12', '#69f0ae', '#38bdf8', '#ffffff'], glow: 0.85 },
  shockwavePulseLoop: { cat: 'combo', mode: 'ringPulse', shape: 'spark', count: 26, palette: ['#fb7185', '#facc15', '#ffffff', '#38bdf8'], glow: 0.9 },
  neonStrobeLoop: { cat: 'combo', mode: 'strobeBurst', shape: 'spark', count: 20, palette: ['#00f5d4', '#a3ff12', '#f43f5e', '#ffffff'], glow: 0.95 },
  fireflySwarmLoop: { cat: 'combo', mode: 'firefly', shape: 'ember', count: 20, palette: ['#fbbf24', '#a3ff12', '#fef08a', '#34d399'], glow: 0.95 }
};

function particleSpec(id) {
  return assetPreset(id)?.particleSpec || PARTICLE_ANIMATION_SPECS[id];
}

export const KeyframeEngine = {
  ensurePropTrack(target, prop) {
    if (!target.keyframes) target.keyframes = {};
    if (!Array.isArray(target.keyframes[prop])) target.keyframes[prop] = [];
    return target.keyframes[prop];
  },

  getDefaultPropValue(layer, prop) {
    if (!layer) return isColorKeyframeProp(prop) ? '#ffffff' : 0;
    const tp = layer.textProps || {};
    if (prop === 'color') {
      if (layer.type === 'text' && tp.color) {
        return normalizeHexColor(tp.color, '#ffffff');
      }
      if (layer.type === 'shape' && layer.shapeProps?.fillColor) {
        return normalizeHexColor(layer.shapeProps.fillColor, '#7c4dff');
      }
      return normalizeHexColor(layer.fx?.tintColor || '#ffffff', '#ffffff');
    }
    if (prop === 'strokeColor') {
      if (layer.type === 'text') return normalizeHexColor(tp.strokeColor || '#a3ff12', '#a3ff12');
      if (layer.type === 'shape') return normalizeHexColor(layer.shapeProps?.strokeColor || '#a3ff12', '#a3ff12');
      return '#a3ff12';
    }
    if (prop === 'gradientColor2') return normalizeHexColor(tp.gradientColor2 || '#a3ff12', '#a3ff12');
    if (prop === 'strokeGradientColor2') return normalizeHexColor(tp.strokeGradientColor2 || '#7c4dff', '#7c4dff');
    if (prop === 'shadowColor') return parseColorHexAndAlpha(tp.shadowColor, '#000000', 0.65).hex;
    if (prop === 'glowColor') return normalizeHexColor(tp.glowColor || tp.color || '#a3ff12', '#a3ff12');
    if (prop === 'textFillOpacity') return tp.textFillOpacity ?? 1;
    if (prop === 'strokeOpacity') return tp.strokeOpacity ?? 1;
    if (prop === 'strokeWidth') return tp.strokeWidth ?? 0;
    if (prop === 'shadowOpacity') {
      return tp.shadowOpacity ?? parseColorHexAndAlpha(tp.shadowColor, '#000000', 0.65).alpha;
    }
    if (prop === 'shadowBlur') return tp.shadowBlur ?? 0;
    if (prop === 'shadowDistance') {
      if (tp.shadowDistance !== undefined) return Number(tp.shadowDistance) || 0;
      const sx = Number(tp.shadowOffsetX) || 0;
      const sy = Number(tp.shadowOffsetY) || 0;
      return Math.round(Math.hypot(sx, sy) * 10) / 10;
    }
    if (prop === 'shadowAngle') {
      if (tp.shadowAngle !== undefined) return Number(tp.shadowAngle) || 0;
      const sx = Number(tp.shadowOffsetX) || 0;
      const sy = Number(tp.shadowOffsetY ?? 4);
      if (Math.abs(sx) < 0.01 && Math.abs(sy) < 0.01) return 90;
      return Math.round((Math.atan2(sy, sx) * 180) / Math.PI);
    }
    if (prop === 'textShadowBlur') return tp.textShadowBlur ?? tp.shadowBlur ?? 0;
    if (prop === 'strokeShadowBlur') return tp.strokeShadowBlur ?? tp.shadowBlur ?? 0;
    if (prop === 'glowIntensity') return tp.glowIntensity ?? 0;
    if (prop === 'glowRadius') return tp.glowRadius ?? 24;
    if (prop === 'textGlow') return tp.textGlow ?? 0;
    if (prop === 'strokeGlow') return tp.strokeGlow ?? 0;
    if (prop === 'blur') return tp.blur ?? layer.fx?.blur ?? 0;
    if (prop === 'textBlur') return tp.textBlur ?? 0;
    if (prop === 'strokeBlur') return tp.strokeBlur ?? 0;
    if (prop === 'fontSize') return tp.fontSize ?? 72;
    if (prop === 'fontWeight') return parseNumericFontWeight(tp.fontWeight, 700);
    if (prop === 'letterSpacing') return tp.letterSpacing ?? 0;
    if (prop === 'wordSpacing') return tp.wordSpacing ?? 0;
    if (prop === 'lineHeight') return tp.lineHeight ?? 1.18;
    if (prop === 'baselineShift') return tp.baselineShift ?? 0;
    if (prop === 'fxGlow') return tp.fxGlow ?? 0;
    if (prop === 'fxTextGlow') return tp.fxTextGlow ?? 0;
    if (prop === 'fxStrokeGlow') return tp.fxStrokeGlow ?? 0;
    if (prop === 'motionBlur') {
      if (typeof tp.motionBlur === 'number') return tp.motionBlur;
      return layer.motionBlur?.enabled ? Math.round((Number(layer.motionBlur.strength) || 0.7) * 100) : 0;
    }
    if (prop === 'fxTextMotionBlur') return tp.fxTextMotionBlur ?? 0;
    if (prop === 'fxStrokeMotionBlur') return tp.fxStrokeMotionBlur ?? 0;
    if (prop === 'fxRgbSplit') return tp.fxRgbSplit ?? 0;
    if (prop === 'fxTextRgbSplit') return tp.fxTextRgbSplit ?? 0;
    if (prop === 'fxStrokeRgbSplit') return tp.fxStrokeRgbSplit ?? 0;
    if (prop === 'fxDisplacement') return tp.fxDisplacement ?? 0;
    if (prop === 'fxTextDisplacement') return tp.fxTextDisplacement ?? 0;
    if (prop === 'fxStrokeDisplacement') return tp.fxStrokeDisplacement ?? 0;
    if (prop === 'fxWave') return tp.fxWave ?? 0;
    if (prop === 'fxTextWave') return tp.fxTextWave ?? 0;
    if (prop === 'fxStrokeWave') return tp.fxStrokeWave ?? 0;
    if (prop === 'volume') return layer.audioProps?.volume ?? 1;
    if (prop === 'lightColor') return normalizeHexColor(layer.lightProps?.color || '#ffffff', '#ffffff');
    if (prop === 'lightIntensity') return layer.lightProps?.intensity ?? 1.85;
    if (prop === 'lightAngle') return layer.lightProps?.angle ?? 38;
    if (prop === 'lightPenumbra') return layer.lightProps?.penumbra ?? 0.45;
    if (prop === 'lightDistance') return layer.lightProps?.distance ?? 3400;
    if (prop === 'targetX') return layer.lightProps?.targetX ?? 0;
    if (prop === 'targetY') return layer.lightProps?.targetY ?? 0;
    if (prop === 'targetZ') return layer.lightProps?.targetZ ?? 0;
    if (prop === 'animTime') return 0;
    if (prop === 'intensity') {
      if (layer.adjustmentKind === 'effect') {
        const firstActive = Array.isArray(layer.vfxStack) ? layer.vfxStack.find((v) => v && v.enabled !== false && v.type !== 'none') : null;
        return firstActive?.intensity ?? layer.vfx?.intensity ?? 0.75;
      }
      return layer.filterIntensity ?? 1;
    }
    if (prop === 'zoom') return layer.type === 'camera' ? 1 : (layer.transform?.zoom ?? 1);
    const base = layer.transform || {};
    if (prop === 'extrudeDepth') return Math.max(0, Number(base.extrudeDepth) || 0);
    if (prop === 'scaleX' || prop === 'scaleY' || prop === 'scaleZ' || prop === 'opacity') return base[prop] ?? 1;
    return base[prop] ?? 0;
  },

  getLaneGroupByKey(laneKey, layer = null) {
    if (layer?.type === 'camera') {
      const camGroup = CAMERA_LANE_GROUPS.find((g) => g.key === laneKey);
      if (camGroup) return camGroup;
    }
    if (layer?.type === 'light3d') {
      const lGroup = LIGHT_LANE_GROUPS.find((g) => g.key === laneKey);
      if (lGroup) return lGroup;
    }
    if (laneKey === 'lightPower') return LIGHT_LANE_GROUPS[2];
    if (laneKey === 'lightTarget') return LIGHT_LANE_GROUPS[1];
    if (laneKey === 'zoom') return CAMERA_LANE_GROUPS[2];
    if (laneKey === 'intensity') return INTENSITY_LANE_GROUP;
    if (laneKey === 'textAppearance') {
      return {
        key: 'textAppearance',
        label: 'Appearance',
        icon: 'bi-droplet-half',
        color: '#a3ff12',
        props: ['textFillOpacity', 'strokeOpacity', 'color', 'gradientColor2', 'strokeColor', 'strokeGradientColor2', 'strokeWidth', 'shadowColor', 'shadowOpacity', 'shadowBlur', 'shadowDistance', 'shadowAngle', 'textShadowBlur', 'strokeShadowBlur', 'glowColor', 'glowIntensity', 'glowRadius', 'textGlow', 'strokeGlow', 'blur', 'textBlur', 'strokeBlur'],
        defaultProps: ['strokeWidth', 'shadowBlur', 'glowIntensity'],
        primaryProp: 'strokeWidth'
      };
    }
    if (laneKey === 'textTypography') {
      return {
        key: 'textTypography',
        label: 'Typography',
        icon: 'bi-fonts',
        color: '#818cf8',
        props: ['fontSize', 'fontWeight', 'letterSpacing', 'wordSpacing', 'lineHeight', 'baselineShift'],
        defaultProps: ['fontSize', 'letterSpacing'],
        primaryProp: 'fontSize'
      };
    }
    if (laneKey === 'textEffects') {
      return {
        key: 'textEffects',
        label: 'Text FX',
        icon: 'bi-stars',
        color: '#f472b6',
        props: ['fxGlow', 'fxTextGlow', 'fxStrokeGlow', 'motionBlur', 'fxTextMotionBlur', 'fxStrokeMotionBlur', 'fxRgbSplit', 'fxTextRgbSplit', 'fxStrokeRgbSplit', 'fxDisplacement', 'fxTextDisplacement', 'fxStrokeDisplacement', 'fxWave', 'fxTextWave', 'fxStrokeWave'],
        defaultProps: ['fxGlow', 'fxRgbSplit'],
        primaryProp: 'fxGlow'
      };
    }
    return KEYFRAME_LANE_GROUPS.find((g) => g.key === laneKey) || null;
  },

  getTimelineKeyframeFilterOpts(layer) {
    return layer?.type === 'text' ? { excludePresetTags: ['in', 'out', 'combo'] } : null;
  },

  getVisibleKeyframeLanes(layer, opts = null) {
    if (!layer) return [];
    if (layer.type === 'camera') {
      return CAMERA_LANE_GROUPS.map((g) => ({ ...g, props: [...g.props], defaultProps: [...g.defaultProps] }));
    }
    if (layer.type === 'light3d') {
      return LIGHT_LANE_GROUPS.map((g) => ({ ...g, props: [...g.props], defaultProps: [...g.defaultProps] }));
    }
    const exclude = Array.isArray(opts?.excludePresetTags) && opts.excludePresetTags.length > 0
      ? opts.excludePresetTags
      : null;
    const hasProps = (props) => props.some((p) => {
      const arr = layer.keyframes?.[p];
      if (!Array.isArray(arr) || arr.length === 0) return false;
      return exclude ? arr.some((k) => !exclude.includes(k.presetTag)) : true;
    });
    const base = KEYFRAME_LANE_GROUPS.filter((g) => {
      if (hasProps(g.props)) return true;
      if (layer.type === 'audio') return g.key === 'volume';
      if (layer.type === 'adjustment') return g.key === 'opacity' || g.key === 'color';
      if (g.key === 'volume') return layer.type === 'video' || Boolean(layer.audioProps);
      return true;
    });
    if (layer.type === 'text') {
      for (const extraKey of ['textAppearance', 'textTypography', 'textEffects']) {
        const g = this.getLaneGroupByKey(extraKey, layer);
        if (g && hasProps(g.props)) base.push(g);
      }
    }
    if (
      layer.type === 'adjustment' &&
      (layer.adjustmentKind === 'filter' || layer.adjustmentKind === 'effect' || hasProps(['intensity']))
    ) {
      base.push(INTENSITY_LANE_GROUP);
    } else if (layer.type !== 'adjustment' && hasProps(['intensity'])) {
      base.push(INTENSITY_LANE_GROUP);
    }
    return base;
  },

  setKeyframe(target, prop, frame, value, easing = 'easeInOut', bezier = [0.42, 0, 0.58, 1], opts = null) {
    const f = Math.round(frame);
    if (!Number.isFinite(f)) return null;
    const isCol = isColorKeyframeProp(prop);
    const storedVal = isCol
      ? normalizeHexColor(String(value || '#ffffff'), '#ffffff')
      : Number(value);
    if (!isCol && !Number.isFinite(storedVal)) return null;
    const list = this.ensurePropTrack(target, prop);
    const hasTagOpt = opts && Object.prototype.hasOwnProperty.call(opts, 'presetTag');
    const reqTag = hasTagOpt ? (opts.presetTag || null) : undefined;
    const existing = hasTagOpt
      ? list.find((k) => k.frame === f && (k.presetTag || null) === reqTag)
      : list.find((k) => k.frame === f && !k.presetTag);
    const fallbackExisting = existing || (hasTagOpt ? null : list.find((k) => k.frame === f));
    if (fallbackExisting) {
      fallbackExisting.value = storedVal;
      fallbackExisting.easing = easing;
      fallbackExisting.bezier = [...bezier];
      if (hasTagOpt) {
        if (opts.presetTag) fallbackExisting.presetTag = opts.presetTag;
        else delete fallbackExisting.presetTag;
      }
      return fallbackExisting;
    }
    const kf = {
      id: uid('kf'),
      frame: f,
      value: storedVal,
      easing,
      bezier: [...bezier]
    };
    if (opts?.presetTag) kf.presetTag = opts.presetTag;
    list.push(kf);
    const tagRank = (tag) => (tag === 'in' ? 0 : tag === 'combo' ? 1 : tag === 'out' ? 2 : 3);
    list.sort((a, b) => (a.frame - b.frame) || (tagRank(a.presetTag) - tagRank(b.presetTag)));
    return kf;
  },

  removeKeyframe(target, prop, frameOrId) {
    const list = this.ensurePropTrack(target, prop);
    const idx = list.findIndex((k) => k.id === frameOrId || k.frame === Math.round(frameOrId));
    if (idx >= 0) {
      list.splice(idx, 1);
      return true;
    }
    return false;
  },

  moveKeyframe(target, prop, kfId, newFrame) {
    const list = this.ensurePropTrack(target, prop);
    const kf = list.find((k) => k.id === kfId);
    if (!kf) return false;
    const f = Math.max(0, Math.round(newFrame));
    // Remove collision at destination frame if different keyframe
    const collisionIdx = list.findIndex((k) => k.frame === f && k.id !== kfId);
    if (collisionIdx >= 0) list.splice(collisionIdx, 1);
    kf.frame = f;
    list.sort((a, b) => a.frame - b.frame);
    return true;
  },

  getKeyframeAtFrame(target, prop, frame, opts = null) {
    const f = Math.round(frame);
    const list = target?.keyframes?.[prop];
    if (!list) return null;
    const exclude = Array.isArray(opts?.excludePresetTags) && opts.excludePresetTags.length > 0
      ? opts.excludePresetTags
      : null;
    return list.find((k) => k.frame === f && (!exclude || !exclude.includes(k.presetTag))) || null;
  },

  hasKeyframeAtFrame(target, prop, frame, opts = null) {
    return Boolean(this.getKeyframeAtFrame(target, prop, frame, opts));
  },

  hasAnyKeyframeAtFrame(layer, frame, opts = null) {
    const f = Math.round(frame);
    if (!layer?.keyframes) return false;
    const exclude = Array.isArray(opts?.excludePresetTags) && opts.excludePresetTags.length > 0
      ? opts.excludePresetTags
      : null;
    return Object.values(layer.keyframes).some((arr) => (
      Array.isArray(arr) && arr.some((k) => k.frame === f && (!exclude || !exclude.includes(k.presetTag)))
    ));
  },

  getAllKeyframeFrames(layer, opts = null) {
    const set = new Set();
    if (!layer?.keyframes) return [];
    const exclude = Array.isArray(opts?.excludePresetTags) && opts.excludePresetTags.length > 0
      ? opts.excludePresetTags
      : null;
    for (const arr of Object.values(layer.keyframes)) {
      if (!Array.isArray(arr)) continue;
      for (const k of arr) {
        if (exclude && exclude.includes(k.presetTag)) continue;
        set.add(k.frame);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  },

  getManualKeyframeFrames(layer) {
    const set = new Set();
    if (!layer?.keyframes) return [];
    for (const arr of Object.values(layer.keyframes)) {
      if (!Array.isArray(arr)) continue;
      for (const k of arr) {
        if (k.presetTag) continue;
        set.add(Math.round(k.frame));
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  },

  getManualKeyframeProps(layer) {
    const props = [];
    if (!layer?.keyframes) return props;
    for (const [propKey, arr] of Object.entries(layer.keyframes)) {
      if (!Array.isArray(arr)) continue;
      const manualCount = arr.reduce((acc, k) => acc + (k.presetTag ? 0 : 1), 0);
      if (manualCount >= 1) props.push({ key: propKey, count: manualCount });
    }
    return props;
  },

  getAllCameraKeyframeFrames(camera) {
    const set = new Set();
    if (!camera?.keyframes) return [];
    for (const arr of Object.values(camera.keyframes)) {
      if (!Array.isArray(arr)) continue;
      for (const k of arr) set.add(k.frame);
    }
    return Array.from(set).sort((a, b) => a - b);
  },

  hasAnyCameraKeyframeAtFrame(camera, frame) {
    const f = Math.round(frame);
    if (!camera?.keyframes) return false;
    return Object.values(camera.keyframes).some((arr) => Array.isArray(arr) && arr.some((k) => k.frame === f));
  },

  getPrevKeyframeFrame(targetOrFrames, currentFrame) {
    const f = Math.round(currentFrame);
    const frames = Array.isArray(targetOrFrames)
      ? [...targetOrFrames].sort((a, b) => a - b)
      : this.getAllKeyframeFrames(targetOrFrames);
    for (let i = frames.length - 1; i >= 0; i--) {
      if (frames[i] < f) return frames[i];
    }
    return null;
  },

  getNextKeyframeFrame(targetOrFrames, currentFrame) {
    const f = Math.round(currentFrame);
    const frames = Array.isArray(targetOrFrames)
      ? [...targetOrFrames].sort((a, b) => a - b)
      : this.getAllKeyframeFrames(targetOrFrames);
    for (let i = 0; i < frames.length; i++) {
      if (frames[i] > f) return frames[i];
    }
    return null;
  },

  getLaneKeyframes(layer, propKeys, opts = null) {
    if (!layer?.keyframes || !Array.isArray(propKeys)) return [];
    const exclude = Array.isArray(opts?.excludePresetTags) && opts.excludePresetTags.length > 0
      ? opts.excludePresetTags
      : null;
    const byFrame = new Map();
    for (const p of propKeys) {
      const arr = layer.keyframes[p];
      if (!Array.isArray(arr)) continue;
      for (const k of arr) {
        if (exclude && exclude.includes(k.presetTag)) continue;
        let entry = byFrame.get(k.frame);
        if (!entry) {
          entry = {
            frame: k.frame,
            easing: k.easing || 'linear',
            bezier: k.bezier ? [...k.bezier] : [0.42, 0, 0.58, 1],
            colorVal: isColorKeyframeProp(p) ? normalizeHexColor(String(k.value), '#ffffff') : null,
            presetTag: k.presetTag || null,
            props: [p],
            summary: `${p}:${isColorKeyframeProp(p) ? k.value : Number(Number(k.value).toFixed(2))}`
          };
          byFrame.set(k.frame, entry);
        } else {
          entry.props.push(p);
          entry.summary += ` ${p}:${isColorKeyframeProp(p) ? k.value : Number(Number(k.value).toFixed(2))}`;
          if (!entry.presetTag && k.presetTag) entry.presetTag = k.presetTag;
        }
      }
    }
    return Array.from(byFrame.values()).sort((a, b) => a.frame - b.frame);
  },

  movePropGroupKeyframe(layer, propKeys, oldFrame, newFrame) {
    const fOld = Math.round(oldFrame);
    const fNew = Math.max(0, Math.round(newFrame));
    if (fOld === fNew || !layer?.keyframes || !Array.isArray(propKeys)) return false;
    let moved = false;
    for (const prop of propKeys) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list)) continue;
      const kf = list.find((k) => k.frame === fOld);
      if (kf) {
        if (this.moveKeyframe(layer, prop, kf.id, fNew)) {
          moved = true;
        }
      }
    }
    return moved;
  },

  removePropGroupKeyframe(layer, propKeys, frame) {
    const f = Math.round(frame);
    if (!layer?.keyframes || !Array.isArray(propKeys)) return false;
    let removed = false;
    for (const prop of propKeys) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list)) continue;
      const idx = list.findIndex((k) => k.frame === f);
      if (idx >= 0) {
        list.splice(idx, 1);
        removed = true;
      }
    }
    return removed;
  },

  setPropGroupEasing(layer, propKeys, frame, easing, bezier = null) {
    const f = Math.round(frame);
    if (!layer?.keyframes || !Array.isArray(propKeys)) return false;
    let updated = false;
    for (const prop of propKeys) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list)) continue;
      const kf = list.find((k) => k.frame === f);
      if (kf) {
        kf.easing = easing;
        if (Array.isArray(bezier) && bezier.length === 4) {
          kf.bezier = [...bezier];
        }
        updated = true;
      }
    }
    return updated;
  },

  togglePropLaneKeyframeAtFrame(layer, laneKey, frame, easing = 'easeInOut', opts = {}) {
    const group = this.getLaneGroupByKey(laneKey, layer);
    if (!layer || !group) return { added: false, laneKey };
    const f = Math.max(layer.startFrame || 0, Math.min(layer.endFrame ?? frame, Math.round(frame)));
    const exists = group.props.some((p) => Boolean(this.getKeyframeAtFrame(layer, p, f)));
    if (exists) {
      this.removePropGroupKeyframe(layer, group.props, f);
      return { added: false, laneKey, frame: f };
    }
    const tf = this.getTransformAtFrame(layer, f);
    let targetProps = [...group.defaultProps];
    if (layer.type !== 'camera') {
      if (laneKey === 'position') {
        const has3DPos = Boolean(opts?.is3D) || Math.abs(tf.z || 0) > 1e-4 || (layer.keyframes?.z?.length || 0) > 0;
        if (has3DPos && !targetProps.includes('z')) targetProps.push('z');
      } else if (laneKey === 'rotation') {
        const has3DRot = Boolean(opts?.is3D) || Math.abs(tf.rotX || 0) > 1e-4 || Math.abs(tf.rotY || 0) > 1e-4 ||
          (layer.keyframes?.rotX?.length || 0) > 0 || (layer.keyframes?.rotY?.length || 0) > 0;
        if (has3DRot) {
          if (!targetProps.includes('rotX')) targetProps.push('rotX');
          if (!targetProps.includes('rotY')) targetProps.push('rotY');
        }
      }
    }
    for (const p of targetProps) {
      let val;
      if (isColorKeyframeProp(p)) {
        val = this.getColorAtFrame(layer, f, this.getDefaultPropValue(layer, p), p);
      } else if (
        ['volume', 'intensity', 'zoom', 'rotZ', 'lightIntensity', 'lightAngle', 'lightPenumbra', 'lightDistance', 'targetX', 'targetY', 'targetZ', 'animTime'].includes(p) ||
        layer.type === 'camera'
      ) {
        val = this.getValueAtFrame(layer, p, f, this.getDefaultPropValue(layer, p));
      } else {
        val = tf[p] ?? this.getDefaultPropValue(layer, p);
      }
      this.setKeyframe(layer, p, f, val, easing);
    }
    return { added: true, laneKey, frame: f };
  },

  getSegmentEasingAtFrame(target, prop, frame) {
    const f = Math.round(frame);
    const list = target?.keyframes?.[prop];
    if (!Array.isArray(list) || list.length === 0) {
      return { easing: 'easeInOut', bezier: [0.42, 0, 0.58, 1] };
    }
    const sorted = [...list].sort((a, b) => a.frame - b.frame);
    if (f <= sorted[0].frame) {
      return {
        easing: sorted[0].easing || 'easeInOut',
        bezier: [...(sorted[0].bezier || [0.42, 0, 0.58, 1])]
      };
    }
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (f >= a.frame && f <= b.frame) {
        return {
          easing: a.easing || 'linear',
          bezier: [...(a.bezier || [0.42, 0, 0.58, 1])]
        };
      }
    }
    const last = sorted[sorted.length - 1];
    return {
      easing: last.easing || 'easeInOut',
      bezier: [...(last.bezier || [0.42, 0, 0.58, 1])]
    };
  },

  partitionKeyframesAtSplit(orig, right, splitFrame) {
    const f = Math.round(splitFrame);
    if (!orig?.keyframes) return;
    if (!right.keyframes) right.keyframes = {};
    for (const prop of Object.keys(orig.keyframes)) {
      const list = orig.keyframes[prop];
      if (!Array.isArray(list) || list.length === 0) continue;
      const fallback = this.getDefaultPropValue(orig, prop);
      const valAtSplit = this.getValueAtFrame(orig, prop, f, fallback);
      const seg = this.getSegmentEasingAtFrame(orig, prop, f);
      const hasBoundary = list.some((k) => k.frame === f);
      const firstF = list[0]?.frame ?? f;
      const lastF = list[list.length - 1]?.frame ?? f;
      orig.keyframes[prop] = list.filter((k) => k.frame <= f).map((k) => ({ ...k, bezier: [...(k.bezier || [0.42, 0, 0.58, 1])] }));
      right.keyframes[prop] = (right.keyframes[prop] || []).filter((k) => k.frame >= f).map((k) => ({ ...k, bezier: [...(k.bezier || [0.42, 0, 0.58, 1])] }));
      if (!hasBoundary && f > firstF && f < lastF) {
        this.setKeyframe(orig, prop, f, valAtSplit, seg.easing, seg.bezier);
        this.setKeyframe(right, prop, f, valAtSplit, seg.easing, seg.bezier);
      } else if (!hasBoundary && orig.keyframes[prop].length > 0 && right.keyframes[prop].length > 0) {
        this.setKeyframe(orig, prop, f, valAtSplit, seg.easing, seg.bezier);
        this.setKeyframe(right, prop, f, valAtSplit, seg.easing, seg.bezier);
      }
    }
  },

  trimKeyframesAtBoundary(layer, keepSide, splitFrame) {
    const f = Math.round(splitFrame);
    if (!layer?.keyframes) return;
    for (const prop of Object.keys(layer.keyframes)) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list) || list.length === 0) continue;
      const fallback = this.getDefaultPropValue(layer, prop);
      const valAtSplit = this.getValueAtFrame(layer, prop, f, fallback);
      const seg = this.getSegmentEasingAtFrame(layer, prop, f);
      const hasBoundary = list.some((k) => k.frame === f);
      const hadBefore = list.some((k) => k.frame < f);
      const hadAfter = list.some((k) => k.frame > f);
      layer.keyframes[prop] = keepSide === 'right'
        ? list.filter((k) => k.frame >= f)
        : list.filter((k) => k.frame <= f);
      if (!hasBoundary && hadBefore && hadAfter) {
        this.setKeyframe(layer, prop, f, valAtSplit, seg.easing, seg.bezier);
      }
    }
  },

  getValueAtFrame(target, prop, frame, fallbackValue = 0, opts = null) {
    if (isColorKeyframeProp(prop)) {
      return this.getColorAtFrame(target, frame, typeof fallbackValue === 'string' ? fallbackValue : '#ffffff', prop);
    }
    return GsapMotionEngine.evaluateTrackAtFrame(target, prop, frame, fallbackValue, opts);
  },

  getColorAtFrame(target, frame, fallbackHex = '#ffffff', prop = 'color') {
    return GsapMotionEngine.evaluateColorAtFrame(target, frame, fallbackHex, prop);
  },

  moveAllKeyframesAtFrame(layer, oldFrame, newFrame) {
    const fOld = Math.round(oldFrame);
    const fNew = Math.max(0, Math.round(newFrame));
    if (fOld === fNew || !layer?.keyframes) return;
    for (const prop of Object.keys(layer.keyframes)) {
      const list = layer.keyframes[prop];
      if (!Array.isArray(list)) continue;
      const kf = list.find((k) => k.frame === fOld);
      if (kf) {
        this.moveKeyframe(layer, prop, kf.id, fNew);
      }
    }
  },

  getTransformAtFrame(layer, frame, opts = null) {
    const base = layer.transform || {};
    return {
      x: this.getValueAtFrame(layer, 'x', frame, base.x ?? 0, opts),
      y: this.getValueAtFrame(layer, 'y', frame, base.y ?? 0, opts),
      z: this.getValueAtFrame(layer, 'z', frame, base.z ?? 0, opts),
      scaleX: this.getValueAtFrame(layer, 'scaleX', frame, base.scaleX ?? 1, opts),
      scaleY: this.getValueAtFrame(layer, 'scaleY', frame, base.scaleY ?? 1, opts),
      scaleZ: this.getValueAtFrame(layer, 'scaleZ', frame, base.scaleZ ?? 1, opts),
      extrudeDepth: Math.max(0, this.getValueAtFrame(layer, 'extrudeDepth', frame, base.extrudeDepth ?? 0, opts)),
      rotation: this.getValueAtFrame(layer, 'rotation', frame, base.rotation ?? 0, opts),
      rotX: this.getValueAtFrame(layer, 'rotX', frame, base.rotX ?? 0, opts),
      rotY: this.getValueAtFrame(layer, 'rotY', frame, base.rotY ?? 0, opts),
      opacity: this.getValueAtFrame(layer, 'opacity', frame, base.opacity ?? 1, opts),
      anchorX: this.getValueAtFrame(layer, 'anchorX', frame, base.anchorX ?? 0, opts),
      anchorY: this.getValueAtFrame(layer, 'anchorY', frame, base.anchorY ?? 0, opts)
    };
  },

  resolveTextStyleAtFrame(layer, frame) {
    const tp = layer?.textProps || {};
    const f = Number(frame) || 0;
    const val = (prop, fb) => this.getValueAtFrame(layer, prop, f, fb);
    const hasKf = (prop) => (layer?.keyframes?.[prop]?.length || 0) > 0;
    const baseBlur = val('blur', tp.blur ?? layer?.fx?.blur ?? 0);
    const parsedLegacyShadow = parseColorHexAndAlpha(tp.shadowColor, '#000000', 0.65);
    const baseShadowColor = this.getColorAtFrame(layer, f, parsedLegacyShadow.hex, 'shadowColor');
    const baseShadowOpacity = Math.max(0, Math.min(1, val('shadowOpacity', tp.shadowOpacity ?? parsedLegacyShadow.alpha)));
    const baseShadowBlur = Math.max(0, val('shadowBlur', tp.shadowBlur ?? 0));
    const defaultDist = tp.shadowDistance !== undefined
      ? Number(tp.shadowDistance) || 0
      : Math.hypot(Number(tp.shadowOffsetX) || 0, Number(tp.shadowOffsetY) || 0);
    const defaultAngle = tp.shadowAngle !== undefined
      ? Number(tp.shadowAngle) || 0
      : ((Math.abs(Number(tp.shadowOffsetX) || 0) < 0.01 && Math.abs(Number(tp.shadowOffsetY ?? 4)) < 0.01)
          ? 90
          : (Math.atan2(Number(tp.shadowOffsetY ?? 4), Number(tp.shadowOffsetX) || 0) * 180) / Math.PI);
    const baseShadowDist = Math.max(0, val('shadowDistance', defaultDist));
    const baseShadowAngle = val('shadowAngle', defaultAngle);
    const shRad = (baseShadowAngle * Math.PI) / 180;
    const usePolarShadow = tp.shadowDistance !== undefined || tp.shadowAngle !== undefined || hasKf('shadowDistance') || hasKf('shadowAngle');
    const resolvedShOffX = usePolarShadow
      ? Math.round(Math.cos(shRad) * baseShadowDist * 100) / 100
      : Number(tp.shadowOffsetX) || 0;
    const resolvedShOffY = usePolarShadow
      ? Math.round(Math.sin(shRad) * baseShadowDist * 100) / 100
      : Number(tp.shadowOffsetY ?? 0);
    const shadowActive = tp.shadowEnabled !== undefined
      ? Boolean(tp.shadowEnabled)
      : (baseShadowBlur > 0.05 || baseShadowDist > 0.05 || Math.abs(resolvedShOffX) > 0.05 || Math.abs(resolvedShOffY) > 0.05);

    const baseGlow = Math.max(0, val('glowIntensity', tp.glowIntensity ?? 0));
    const baseTextGlow = Math.max(0, hasKf('textGlow') || (tp.textGlow || 0) > 0 ? Math.max(baseGlow, val('textGlow', tp.textGlow ?? 0)) : baseGlow);
    const baseStrokeGlow = Math.max(0, hasKf('strokeGlow') || (tp.strokeGlow || 0) > 0 ? Math.max(baseGlow, val('strokeGlow', tp.strokeGlow ?? 0)) : baseGlow);
    const glowActive = tp.glowEnabled !== undefined
      ? Boolean(tp.glowEnabled)
      : (baseGlow > 0.1 || baseTextGlow > 0.1 || baseStrokeGlow > 0.1);
    const resolvedGlowColor = this.getColorAtFrame(layer, f, tp.glowColor || tp.color || '#A3FF12', 'glowColor');
    const resolvedGlowRadius = Math.max(2, val('glowRadius', tp.glowRadius ?? 24));

    const baseFxGlow = val('fxGlow', tp.fxGlow ?? 0);
    const baseMb = val('motionBlur', this.getDefaultPropValue(layer, 'motionBlur'));
    const baseRgb = val('fxRgbSplit', tp.fxRgbSplit ?? 0);
    const baseDisp = val('fxDisplacement', tp.fxDisplacement ?? 0);
    const baseWave = val('fxWave', tp.fxWave ?? 0);

    const resolvedStrokeW = Math.max(0, val('strokeWidth', tp.strokeWidth ?? 0));
    const outlineActive = hasKf('strokeWidth')
      ? resolvedStrokeW > 0.05
      : (tp.outlineEnabled !== undefined ? Boolean(tp.outlineEnabled) : resolvedStrokeW > 0);
    const resolvedColor = this.getColorAtFrame(layer, f, tp.color || '#FFFFFF', 'color');
    return {
      // Appearance
      textFillOpacity: Math.max(0, Math.min(1, val('textFillOpacity', tp.textFillOpacity ?? 1))),
      strokeOpacity: Math.max(0, Math.min(1, val('strokeOpacity', tp.strokeOpacity ?? 1))),
      color: resolvedColor,
      gradientEnabled: Boolean(tp.gradientEnabled),
      gradientColor2: this.getColorAtFrame(layer, f, tp.gradientColor2 || '#A3FF12', 'gradientColor2'),
      gradientAngle: Number(tp.gradientAngle ?? 135),
      outlineEnabled: outlineActive,
      strokeColor: this.getColorAtFrame(layer, f, tp.strokeColor || '#A3FF12', 'strokeColor'),
      strokeGradientEnabled: Boolean(tp.strokeGradientEnabled),
      strokeGradientColor2: this.getColorAtFrame(layer, f, tp.strokeGradientColor2 || '#7C4DFF', 'strokeGradientColor2'),
      strokeGradientAngle: Number(tp.strokeGradientAngle ?? 135),
      strokeWidth: outlineActive ? resolvedStrokeW : 0,
      shadowEnabled: shadowActive,
      shadowColor: baseShadowColor,
      shadowOpacity: baseShadowOpacity,
      shadowColorRgba: hexToRgbaCss(baseShadowColor, baseShadowOpacity),
      shadowBlur: shadowActive ? baseShadowBlur : 0,
      shadowDistance: shadowActive ? baseShadowDist : 0,
      shadowAngle: baseShadowAngle,
      shadowOffsetX: shadowActive ? resolvedShOffX : 0,
      shadowOffsetY: shadowActive ? resolvedShOffY : 0,
      textShadowBlur: shadowActive ? Math.max(0, hasKf('textShadowBlur') || tp.textShadowBlur != null ? val('textShadowBlur', tp.textShadowBlur ?? baseShadowBlur) : baseShadowBlur) : 0,
      strokeShadowBlur: shadowActive ? Math.max(0, hasKf('strokeShadowBlur') || tp.strokeShadowBlur != null ? val('strokeShadowBlur', tp.strokeShadowBlur ?? baseShadowBlur) : baseShadowBlur) : 0,
      glowEnabled: glowActive,
      glowColor: resolvedGlowColor,
      glowRadius: resolvedGlowRadius,
      glowIntensity: glowActive ? baseGlow : 0,
      textGlow: glowActive ? baseTextGlow : 0,
      strokeGlow: glowActive ? baseStrokeGlow : 0,
      blur: Math.max(0, baseBlur),
      textBlur: Math.max(0, (hasKf('textBlur') || (tp.textBlur || 0) > 0) ? Math.max(baseBlur, val('textBlur', tp.textBlur ?? 0)) : baseBlur),
      strokeBlur: Math.max(0, (hasKf('strokeBlur') || (tp.strokeBlur || 0) > 0) ? Math.max(baseBlur, val('strokeBlur', tp.strokeBlur ?? 0)) : baseBlur),
      // Typography
      fontSize: Math.max(8, val('fontSize', tp.fontSize ?? 72)),
      fontWeight: Math.max(100, Math.min(900, Math.round(val('fontWeight', parseNumericFontWeight(tp.fontWeight, 700))))),
      letterSpacing: val('letterSpacing', tp.letterSpacing ?? 0),
      wordSpacing: val('wordSpacing', tp.wordSpacing ?? 0),
      lineHeight: Math.max(0.5, val('lineHeight', tp.lineHeight ?? 1.18)),
      baselineShift: val('baselineShift', tp.baselineShift ?? 0),
      // Effects (scoped)
      fxGlow: Math.max(0, baseFxGlow),
      fxTextGlow: Math.max(0, baseFxGlow, val('fxTextGlow', tp.fxTextGlow ?? 0)),
      fxStrokeGlow: Math.max(0, baseFxGlow, val('fxStrokeGlow', tp.fxStrokeGlow ?? 0)),
      motionBlur: Math.max(0, baseMb),
      fxTextMotionBlur: Math.max(0, val('fxTextMotionBlur', tp.fxTextMotionBlur ?? 0)),
      fxStrokeMotionBlur: Math.max(0, val('fxStrokeMotionBlur', tp.fxStrokeMotionBlur ?? 0)),
      fxRgbSplit: Math.max(0, baseRgb),
      fxTextRgbSplit: Math.max(0, baseRgb, val('fxTextRgbSplit', tp.fxTextRgbSplit ?? 0)),
      fxStrokeRgbSplit: Math.max(0, baseRgb, val('fxStrokeRgbSplit', tp.fxStrokeRgbSplit ?? 0)),
      fxDisplacement: Math.max(0, baseDisp),
      fxTextDisplacement: Math.max(0, baseDisp, val('fxTextDisplacement', tp.fxTextDisplacement ?? 0)),
      fxStrokeDisplacement: Math.max(0, baseDisp, val('fxStrokeDisplacement', tp.fxStrokeDisplacement ?? 0)),
      fxWave: Math.max(0, baseWave),
      fxTextWave: Math.max(0, baseWave, val('fxTextWave', tp.fxTextWave ?? 0)),
      fxStrokeWave: Math.max(0, baseWave, val('fxStrokeWave', tp.fxStrokeWave ?? 0))
    };
  },

  hasAnyPresetKeyframes(layer) {
    if (!layer?.keyframes) return false;
    for (const arr of Object.values(layer.keyframes)) {
      if (!Array.isArray(arr)) continue;
      if (arr.some((k) => k.presetTag === 'in' || k.presetTag === 'out' || k.presetTag === 'combo')) {
        return true;
      }
    }
    return false;
  },

  getComplementaryOutPreset(inPresetId, layerType = 'text') {
    const map = {
      textPopBounce: 'textZoomFadeOut',
      textSlideUpFade: 'textFadeUpOut',
      textSlideLeftIn: 'textSlideLeftOut',
      textSlideRightIn: 'textSlideRightOut',
      textZoomFocus: 'textZoomFadeOut',
      textTypeReveal: 'textFadeDown',
      textDropBounce: 'textFadeDown',
      textFlipUp3D: 'textFlipDown3D',
      textElasticPop: 'textZoomBurstOut',
      textSeqHeadlineDrop: 'textSeqPopFlipOut',
      fadeIn: 'fadeOut',
      slideInLeft: 'slideOutLeft',
      slideInRight: 'slideOutRight',
      slideInUp: 'slideOutUp',
      slideInDown: 'slideOutDown',
      diagSlideIn: 'slideOutRight',
      zoomIn: 'zoomOut',
      zoomCrashIn: 'zoomCrashOut',
      bounceIn: 'shrinkBounceOut',
      rubberIn: 'shrinkBounceOut',
      spinIn: 'spinOut',
      tilt3DIn: 'tilt3DOut',
      swingIn: 'swingOut',
      popUp: 'zoomOut',
      seqDramaticStage: 'seqWhipBounceOut',
      seqSlidePopLock: 'seqWhipBounceOut',
      sparkBurstIn: 'shatterParticleOut',
      stardustRiseIn: 'emberDissolveOut',
      flipCardX3DIn: 'flipCardX3DOut',
      doorSwing3DIn: 'doorSwing3DOut',
      vortexSpiralIn: 'vortexSuckOut',
      glitchFlickerIn: 'glitchVanishOut',
      elasticDropIn: 'meteorDropOut',
      depthZoom3DIn: 'depthFlyAway3DOut',
      cometTrailIn: 'meteorDropOut',
      rollTumble3DIn: 'rollTumble3DOut'
    };
    if (inPresetId && map[inPresetId]) {
      return map[inPresetId];
    }
    return layerType === 'text' ? 'textFadeDown' : 'fadeOut';
  },

  getTextCharAnimationState(layer, frame, layoutOrCount = 1, fps = 30) {
    return GsapMotionEngine.evaluateTextCharState(
      layer,
      frame,
      layoutOrCount,
      (l, p) => this.getDefaultPropValue(l, p),
      fps
    );
  },

  getCameraAtFrame(camera, frame) {
    return {
      x: this.getValueAtFrame(camera, 'x', frame, camera.x ?? 0),
      y: this.getValueAtFrame(camera, 'y', frame, camera.y ?? 0),
      z: this.getValueAtFrame(camera, 'z', frame, camera.z ?? 0),
      rotX: this.getValueAtFrame(camera, 'rotX', frame, camera.rotX ?? 0),
      rotY: this.getValueAtFrame(camera, 'rotY', frame, camera.rotY ?? 0),
      rotZ: this.getValueAtFrame(camera, 'rotZ', frame, camera.rotZ ?? 0),
      zoom: this.getValueAtFrame(camera, 'zoom', frame, camera.zoom ?? 1)
    };
  },

  resolveLightAtFrame(layer, frame) {
    const lp = layer?.lightProps || {};
    const f = Number(frame) || 0;
    return {
      lightType: lp.lightType || 'spot',
      color: this.getColorAtFrame(layer, f, lp.color || '#FFFFFF', 'lightColor'),
      intensity: Math.max(0, this.getValueAtFrame(layer, 'lightIntensity', f, lp.intensity ?? 1.85)),
      angle: Math.max(5, Math.min(89, this.getValueAtFrame(layer, 'lightAngle', f, lp.angle ?? 38))),
      penumbra: Math.max(0, Math.min(1, this.getValueAtFrame(layer, 'lightPenumbra', f, lp.penumbra ?? 0.45))),
      distance: Math.max(0, this.getValueAtFrame(layer, 'lightDistance', f, lp.distance ?? 3400)),
      targetX: this.getValueAtFrame(layer, 'targetX', f, lp.targetX ?? 0),
      targetY: this.getValueAtFrame(layer, 'targetY', f, lp.targetY ?? 0),
      targetZ: this.getValueAtFrame(layer, 'targetZ', f, lp.targetZ ?? 0),
      castShadow: lp.castShadow !== false
    };
  },

  getPresetCategory(presetId) {
    if (!presetId || presetId === 'none') return 'none';
    const spec = assetPreset(presetId) || ANIMATION_PRESETS.find((p) => p.id === presetId);
    return spec?.cat || 'combo';
  },

  getLoopWindow(layer) {
    if (!layer) return { start: 0, end: 24 };
    const clipStart = Math.round(layer.startFrame ?? 0);
    const clipEnd = Math.max(clipStart + 2, Math.round(layer.endFrame ?? (clipStart + 24)));
    const clipLen = clipEnd - clipStart;
    const inDur = layer.presetInId ? Math.max(0, Math.round(Number(layer.presetInDurFrames) || 0)) : 0;
    const outDur = layer.presetOutId ? Math.max(0, Math.round(Number(layer.presetOutDurFrames) || 0)) : 0;
    // Align Loop flush with In end and Out start (zero dead seam frames)
    const padIn = inDur > 0 ? Math.min(clipLen, inDur) : 0;
    const padOut = outDur > 0 ? Math.min(clipLen, outDur) : 0;
    let loopStart = clipStart + padIn;
    let loopEnd = clipEnd - padOut;
    if (loopEnd - loopStart < 3) {
      loopStart = clipStart + (inDur > 0 ? Math.min(Math.floor(clipLen * 0.32), inDur) : 0);
      loopEnd = clipEnd - (outDur > 0 ? Math.min(Math.floor(clipLen * 0.32), outDur) : 0);
    }
    if (loopEnd <= loopStart + 1) {
      loopStart = clipStart;
      loopEnd = clipEnd;
    }
    return { start: loopStart, end: loopEnd };
  },

  getClampedPresetDuration(layer, category, requestedFrames = 24) {
    if (!layer) return Math.max(3, Math.round(Number(requestedFrames) || 24));
    const clipLen = Math.max(2, Math.round((layer.endFrame ?? 0) - (layer.startFrame ?? 0)));
    const raw = Math.max(Math.min(clipLen, 3), Math.round(Number(requestedFrames) || 24));
    if (category === 'combo') {
      const win = this.getLoopWindow(layer);
      const winLen = Math.max(3, win.end - win.start);
      return Math.min(winLen, raw);
    }
    const otherPresetId = category === 'in' ? layer.presetOutId : layer.presetInId;
    if (!otherPresetId) {
      return Math.min(clipLen, raw);
    }
    let otherDur = category === 'in' ? Number(layer.presetOutDurFrames) : Number(layer.presetInDurFrames);
    if (!Number.isFinite(otherDur) || otherDur <= 0) {
      otherDur = 0;
      if (layer.keyframes) {
        if (category === 'in') {
          let minOut = layer.endFrame;
          for (const arr of Object.values(layer.keyframes)) {
            if (!Array.isArray(arr)) continue;
            for (const k of arr) {
              if (k.presetTag === 'out' && k.frame < minOut) minOut = k.frame;
            }
          }
          otherDur = Math.max(0, layer.endFrame - minOut);
        } else {
          let maxIn = layer.startFrame;
          for (const arr of Object.values(layer.keyframes)) {
            if (!Array.isArray(arr)) continue;
            for (const k of arr) {
              if (k.presetTag === 'in' && k.frame > maxIn) maxIn = k.frame;
            }
          }
          otherDur = Math.max(0, maxIn - layer.startFrame);
        }
      }
    }
    if (otherDur > 0 && raw + otherDur > clipLen) {
      const remaining = clipLen - otherDur;
      if (remaining >= 3) return Math.min(raw, remaining);
      return Math.max(2, Math.floor(clipLen / 2));
    }
    return Math.min(clipLen, raw);
  },

  clearPresetCategory(layer, category) {
    if (!layer) return 0;
    let removed = 0;
    if (layer.keyframes) {
      for (const prop of Object.keys(layer.keyframes)) {
        const arr = layer.keyframes[prop];
        if (!Array.isArray(arr)) continue;
        const next = arr.filter((k) => k.presetTag !== category);
        removed += arr.length - next.length;
        layer.keyframes[prop] = next;
      }
    }
    if (category === 'in') {
      if (layer.activePresetId === layer.presetInId) layer.activePresetId = null;
      layer.presetInId = null;
      delete layer.presetInDurFrames;
    } else if (category === 'out') {
      if (layer.activePresetId === layer.presetOutId) layer.activePresetId = null;
      layer.presetOutId = null;
      delete layer.presetOutDurFrames;
    } else if (category === 'combo') {
      if (layer.activePresetId === layer.presetComboId) layer.activePresetId = null;
      layer.presetComboId = null;
      delete layer.presetComboDurFrames;
    }
    if (!layer.activePresetId) {
      layer.activePresetId = layer.presetInId || layer.presetOutId || layer.presetComboId || null;
    }
    return removed;
  },

  getPrimaryPresetProp(layer, category) {
    if (!layer?.keyframes || !category || category === 'none') return null;
    const priority = ['x', 'y', 'scaleX', 'rotation', 'rotX', 'rotY', 'opacity', 'scaleY', 'z', 'color'];
    for (const p of priority) {
      const arr = layer.keyframes[p];
      if (Array.isArray(arr) && arr.some((k) => k.presetTag === category)) {
        return p;
      }
    }
    for (const [p, arr] of Object.entries(layer.keyframes)) {
      if (Array.isArray(arr) && arr.some((k) => k.presetTag === category)) {
        return p;
      }
    }
    return null;
  },

  getPresetCategoryCurve(layer, category, preferredProp = null) {
    if (!layer?.keyframes || !category || category === 'none') {
      return null;
    }
    const checkOrder = [];
    if (preferredProp && Array.isArray(layer.keyframes[preferredProp])) {
      checkOrder.push(preferredProp);
    }
    const primary = this.getPrimaryPresetProp(layer, category);
    if (primary && !checkOrder.includes(primary)) {
      checkOrder.push(primary);
    }
    for (const p of Object.keys(layer.keyframes)) {
      if (!checkOrder.includes(p)) checkOrder.push(p);
    }
    for (const prop of checkOrder) {
      const arr = layer.keyframes[prop];
      if (!Array.isArray(arr) || arr.length === 0) continue;
      const tagged = arr.filter((k) => k.presetTag === category);
      if (tagged.length === 0) continue;
      const nonLast = tagged.find((k) => {
        const idx = arr.indexOf(k);
        return idx >= 0 && idx < arr.length - 1;
      });
      const pick = nonLast || tagged[0];
      return {
        prop,
        easing: pick.easing || 'easeInOut',
        bezier: Array.isArray(pick.bezier) && pick.bezier.length >= 4
          ? [...pick.bezier]
          : [0.42, 0, 0.58, 1]
      };
    }
    return null;
  },

  setPresetCategoryCurve(layer, category, easing = 'easeInOut', bezier = [0.42, 0, 0.58, 1]) {
    if (!layer?.keyframes || !category || category === 'none') return 0;
    const safeBez = Array.isArray(bezier) && bezier.length >= 4
      ? bezier.slice(0, 4).map((n, i) => {
          const fallback = [0.42, 0, 0.58, 1][i];
          const v = Number(n);
          return Number.isFinite(v) ? v : fallback;
        })
      : [0.42, 0, 0.58, 1];
    let updated = 0;
    for (const arr of Object.values(layer.keyframes)) {
      if (!Array.isArray(arr) || arr.length === 0) continue;
      for (let i = 0; i < arr.length; i++) {
        const kf = arr[i];
        if (kf?.presetTag !== category) continue;
        kf.easing = easing;
        kf.bezier = [...safeBez];
        updated++;
      }
    }
    return updated;
  },

  getSegmentStartKeyframeAtOrBefore(layer, prop, frame) {
    const f = Math.round(frame);
    const list = layer?.keyframes?.[prop];
    if (!Array.isArray(list) || list.length === 0) return null;
    const sorted = [...list].sort((a, b) => a.frame - b.frame);
    const exact = sorted.find((k) => k.frame === f);
    if (exact) {
      const idx = sorted.indexOf(exact);
      // If exact is the final keyframe with no outgoing segment and there is a preceding segment, edit the incoming segment start
      if (idx === sorted.length - 1 && idx > 0) {
        return sorted[idx - 1];
      }
      return exact;
    }
    for (let i = 0; i < sorted.length - 1; i++) {
      if (f >= sorted[i].frame && f < sorted[i + 1].frame) {
        return sorted[i];
      }
    }
    if (sorted.length >= 2) {
      return f < sorted[0].frame ? sorted[0] : sorted[sorted.length - 2];
    }
    return sorted[0];
  },

  applyBatchPreset(layers, presetId, projectWidth, projectHeight, durationFrames = 24, category = null) {
    if (!Array.isArray(layers)) return 0;
    let count = 0;
    for (const l of layers) {
      if (!l || l.locked || l.type === 'audio' || l.type === 'group' || l.type === 'adjustment' || l.type === 'camera') continue;
      if (presetId === 'none' || !presetId) {
        if (category && category !== 'none') {
          this.clearPresetCategory(l, category);
          count++;
        }
      } else {
        l.activePresetId = presetId;
        this.applyPreset(l, presetId, projectWidth, projectHeight, durationFrames);
        count++;
      }
    }
    return count;
  },

  applyPreset(layer, presetId, projectWidth, projectHeight, durationFrames = 24, _internalOpts = null) {
    const cat = this.getPresetCategory(presetId);
    if (cat === 'none') return;
    this.clearPresetCategory(layer, cat);

    const dur = this.getClampedPresetDuration(layer, cat, durationFrames);
    if (cat === 'in') {
      layer.presetInId = presetId;
      layer.presetInDurFrames = dur;
    } else if (cat === 'out') {
      layer.presetOutId = presetId;
      layer.presetOutDurFrames = dur;
    } else {
      layer.presetComboId = presetId;
      layer.presetComboDurFrames = dur;
    }

    const loopWin = cat === 'combo' ? this.getLoopWindow(layer) : null;
    const start = cat === 'combo' ? loopWin.start : Math.round(layer.startFrame);
    const end = cat === 'combo'
      ? Math.min(loopWin.end, start + dur)
      : Math.min(Math.round(layer.endFrame), start + dur);
    const outStart = Math.max(Math.round(layer.startFrame), Math.round(layer.endFrame) - dur);
    const outEnd = Math.round(layer.endFrame);
    const base = layer.transform || {};
    const anchorF = cat === 'out' ? outStart : start;
    const resolveManualBase = (prop, fallback) => {
      const arr = layer.keyframes?.[prop];
      if (Array.isArray(arr) && arr.some((k) => !k?.presetTag)) {
        return this.getValueAtFrame(layer, prop, anchorF, fallback, { excludePresetTags: ['in', 'out', 'combo'] });
      }
      return base[prop] ?? fallback;
    };
    const baseOp = resolveManualBase('opacity', 1);
    const baseScaleX = resolveManualBase('scaleX', 1);
    const baseScaleY = resolveManualBase('scaleY', 1);
    const baseX = resolveManualBase('x', 0);
    const baseY = resolveManualBase('y', 0);
    const baseRot = resolveManualBase('rotation', 0);
    const baseRotX = resolveManualBase('rotX', 0);
    const baseRotY = resolveManualBase('rotY', 0);
    const baseZ = resolveManualBase('z', 0);
    const fullEnd = Math.round(layer.endFrame);
    const tagOpts = { presetTag: cat };
    const sk = (prop, f, val, easing = 'easeInOut') =>
      this.setKeyframe(layer, prop, f, val, easing, [0.42, 0, 0.58, 1], tagOpts);
    const inFadeEnd = Math.min(end, start + Math.max(3, Math.round((end - start) * 0.55)));
    const outFadeStart = Math.max(outStart, outEnd - Math.max(3, Math.round((outEnd - outStart) * 0.55)));

    const motion = assetPreset(presetId);
    if (motion) {
      writeMotion(this, layer, motion, cat === 'out' ? outStart : start,
        cat === 'out' ? outEnd : end, resolveManualBase);
    } else switch (presetId) {
      case 'fadeIn':
        sk('opacity', start, 0, 'sineInOut');
        sk('opacity', end, baseOp, 'linear');
        break;
      case 'fadeOut':
        sk('opacity', outStart, baseOp, 'sineInOut');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'slideInLeft':
        sk('x', start, baseX - projectWidth * 0.65, 'expoOut');
        sk('x', end, baseX, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'slideInRight':
        sk('x', start, baseX + projectWidth * 0.65, 'expoOut');
        sk('x', end, baseX, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'slideInUp':
        sk('y', start, baseY + projectHeight * 0.55, 'expoOut');
        sk('y', end, baseY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'slideInDown':
        sk('y', start, baseY - projectHeight * 0.55, 'expoOut');
        sk('y', end, baseY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'diagSlideIn':
        sk('x', start, baseX - projectWidth * 0.45, 'expoOut');
        sk('x', end, baseX, 'linear');
        sk('y', start, baseY + projectHeight * 0.28, 'expoOut');
        sk('y', end, baseY, 'linear');
        sk('rotation', start, baseRot - 8, 'expoOut');
        sk('rotation', end, baseRot, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'slideOutLeft':
        sk('x', outStart, baseX, 'expoIn');
        sk('x', outEnd, baseX - projectWidth * 0.65, 'linear');
        sk('opacity', outStart, baseOp, 'hold');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'slideOutRight':
        sk('x', outStart, baseX, 'expoIn');
        sk('x', outEnd, baseX + projectWidth * 0.65, 'linear');
        sk('opacity', outStart, baseOp, 'hold');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'slideOutUp':
        sk('y', outStart, baseY, 'expoIn');
        sk('y', outEnd, baseY - projectHeight * 0.55, 'linear');
        sk('opacity', outStart, baseOp, 'hold');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'slideOutDown':
        sk('y', outStart, baseY, 'expoIn');
        sk('y', outEnd, baseY + projectHeight * 0.6, 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'zoomIn':
        sk('scaleX', start, Math.max(0.08, baseScaleX * 0.22), 'expoOut');
        sk('scaleY', start, Math.max(0.08, baseScaleY * 0.22), 'expoOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'zoomCrashIn':
        sk('scaleX', start, baseScaleX * 1.85, 'expoOut');
        sk('scaleY', start, baseScaleY * 1.85, 'expoOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'zoomOut':
        sk('scaleX', outStart, baseScaleX, 'expoIn');
        sk('scaleY', outStart, baseScaleY, 'expoIn');
        sk('scaleX', outEnd, Math.max(0.05, baseScaleX * 0.14), 'linear');
        sk('scaleY', outEnd, Math.max(0.05, baseScaleY * 0.14), 'linear');
        sk('opacity', outStart, baseOp, 'hold');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'zoomCrashOut':
        sk('scaleX', outStart, baseScaleX, 'expoIn');
        sk('scaleY', outStart, baseScaleY, 'expoIn');
        sk('scaleX', outEnd, baseScaleX * 1.68, 'linear');
        sk('scaleY', outEnd, baseScaleY * 1.68, 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'spinIn':
        sk('rotation', start, baseRot - 180, 'expoOut');
        sk('rotation', end, baseRot, 'linear');
        sk('scaleX', start, Math.max(0.12, baseScaleX * 0.24), 'expoOut');
        sk('scaleY', start, Math.max(0.12, baseScaleY * 0.24), 'expoOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'spinOut':
        sk('rotation', outStart, baseRot, 'expoIn');
        sk('rotation', outEnd, baseRot + 180, 'linear');
        sk('scaleX', outStart, baseScaleX, 'expoIn');
        sk('scaleY', outStart, baseScaleY, 'expoIn');
        sk('scaleX', outEnd, Math.max(0.03, baseScaleX * 0.05), 'linear');
        sk('scaleY', outEnd, Math.max(0.03, baseScaleY * 0.05), 'linear');
        sk('opacity', outStart, baseOp, 'hold');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'tilt3DIn':
        sk('rotY', start, baseRotY - 72, 'easeOutBack');
        sk('rotY', end, baseRotY, 'linear');
        sk('scaleX', start, baseScaleX * 0.78, 'expoOut');
        sk('scaleY', start, baseScaleY * 0.78, 'expoOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'tilt3DOut':
        sk('rotY', outStart, baseRotY, 'expoIn');
        sk('rotY', outEnd, baseRotY + 75, 'linear');
        sk('scaleX', outStart, baseScaleX, 'expoIn');
        sk('scaleY', outStart, baseScaleY, 'expoIn');
        sk('scaleX', outEnd, baseScaleX * 0.75, 'linear');
        sk('scaleY', outEnd, baseScaleY * 0.75, 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'swingIn': {
        const mid = start + Math.max(2, Math.round((end - start) * 0.62));
        sk('rotation', start, baseRot - 18, 'expoOut');
        sk('rotation', mid, baseRot + 5, 'sineInOut');
        sk('rotation', end, baseRot, 'linear');
        sk('scaleX', start, baseScaleX * 0.74, 'expoOut');
        sk('scaleY', start, baseScaleY * 0.74, 'expoOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      }
      case 'swingOut':
        sk('rotation', outStart, baseRot, 'expoIn');
        sk('rotation', outEnd, baseRot + 18, 'linear');
        sk('y', outStart, baseY, 'expoIn');
        sk('y', outEnd, baseY + Math.round(projectHeight * 0.16), 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'rubberIn': {
        const m1 = start + Math.max(1, Math.round((end - start) * 0.45));
        const m2 = start + Math.max(2, Math.round((end - start) * 0.75));
        sk('scaleX', start, baseScaleX * 0.45, 'expoOut');
        sk('scaleY', start, baseScaleY * 1.42, 'expoOut');
        sk('scaleX', m1, baseScaleX * 1.20, 'sineInOut');
        sk('scaleY', m1, baseScaleY * 0.84, 'sineInOut');
        sk('scaleX', m2, baseScaleX * 0.94, 'sineInOut');
        sk('scaleY', m2, baseScaleY * 1.06, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(3, Math.round((end - start) * 0.35))), baseOp, 'linear');
        break;
      }
      case 'shrinkBounceOut': {
        const m1 = outStart + Math.max(1, Math.round((outEnd - outStart) * 0.32));
        sk('scaleX', outStart, baseScaleX, 'sineInOut');
        sk('scaleY', outStart, baseScaleY, 'sineInOut');
        sk('scaleX', m1, baseScaleX * 1.12, 'expoIn');
        sk('scaleY', m1, baseScaleY * 1.12, 'expoIn');
        sk('scaleX', outEnd, Math.max(0.04, baseScaleX * 0.08), 'linear');
        sk('scaleY', outEnd, Math.max(0.04, baseScaleY * 0.08), 'linear');
        sk('opacity', outStart, baseOp, 'hold');
        sk('opacity', m1, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      }
      case 'popUp':
      case 'bounceIn': {
        const span = Math.max(4, end - start);
        const mid1 = start + Math.max(1, Math.round(span * 0.52));
        const mid2 = Math.min(end - 1, Math.max(mid1 + 1, start + Math.round(span * 0.78)));
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(3, Math.round(span * 0.36))), baseOp, 'linear');
        sk('scaleX', start, Math.max(0.15, baseScaleX * 0.22), 'expoOut');
        sk('scaleY', start, Math.max(0.15, baseScaleY * 0.22), 'expoOut');
        sk('scaleX', mid1, baseScaleX * 1.15, 'sineInOut');
        sk('scaleY', mid1, baseScaleY * 1.15, 'sineInOut');
        sk('scaleX', mid2, baseScaleX * 0.96, 'sineInOut');
        sk('scaleY', mid2, baseScaleY * 0.96, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        break;
      }
      case 'rotate360':
        sk('rotation', start, baseRot, 'sineInOut');
        sk('rotation', end, baseRot + 360, 'linear');
        break;
      case 'bounce': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = start + Math.max(2, Math.round(span * 0.52));
        const t3 = Math.min(end - 1, Math.max(t2 + 1, start + Math.round(span * 0.78)));
        sk('scaleX', start, baseScaleX, 'sineInOut');
        sk('scaleY', start, baseScaleY, 'sineInOut');
        sk('scaleX', t1, baseScaleX * 1.12, 'sineInOut');
        sk('scaleY', t1, baseScaleY * 0.90, 'sineInOut');
        sk('scaleX', t2, baseScaleX * 0.95, 'sineInOut');
        sk('scaleY', t2, baseScaleY * 1.10, 'sineInOut');
        sk('scaleX', t3, baseScaleX * 1.04, 'sineInOut');
        sk('scaleY', t3, baseScaleY * 0.97, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('y', start, baseY, 'sineInOut');
        sk('y', t1, baseY + 5, 'sineInOut');
        sk('y', t2, baseY - 12, 'sineInOut');
        sk('y', t3, baseY + 2, 'sineInOut');
        sk('y', end, baseY, 'linear');
        break;
      }
      case 'shake': {
        const offsets = [0, -16, 16, -11, 11, -5, 0];
        const span = Math.max(6, end - start);
        let prevF = -1;
        offsets.forEach((dx, i) => {
          let f = i === offsets.length - 1
            ? end
            : Math.min(end - 1, start + Math.round((i / (offsets.length - 1)) * span));
          if (f <= prevF) f = Math.min(end, prevF + 1);
          if (f > prevF) {
            sk('x', f, baseX + dx, i === offsets.length - 1 ? 'linear' : 'sineInOut');
            prevF = f;
          }
        });
        break;
      }
      case 'pulseLoop': {
        const span = Math.max(5, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.22));
        const t2 = start + Math.max(2, Math.round(span * 0.44));
        const t3 = start + Math.max(3, Math.round(span * 0.64));
        const t4 = Math.min(end - 1, Math.max(t3 + 1, start + Math.round(span * 0.86)));
        sk('scaleX', start, baseScaleX, 'sineInOut');
        sk('scaleY', start, baseScaleY, 'sineInOut');
        sk('scaleX', t1, baseScaleX * 1.12, 'sineInOut');
        sk('scaleY', t1, baseScaleY * 1.12, 'sineInOut');
        sk('scaleX', t2, baseScaleX * 1.01, 'sineInOut');
        sk('scaleY', t2, baseScaleY * 1.01, 'sineInOut');
        sk('scaleX', t3, baseScaleX * 1.07, 'sineInOut');
        sk('scaleY', t3, baseScaleY * 1.07, 'sineInOut');
        sk('scaleX', t4, baseScaleX, 'sineInOut');
        sk('scaleY', t4, baseScaleY, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        break;
      }
      case 'swing': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('rotation', start, baseRot, 'sineInOut');
        sk('rotation', t1, baseRot + 10, 'sineInOut');
        sk('rotation', t2, baseRot - 10, 'sineInOut');
        sk('rotation', end, baseRot, 'linear');
        break;
      }
      case 'kenBurnsZoom': {
        const span = Math.max(4, end - start);
        const mid = start + Math.max(1, Math.round(span * 0.52));
        sk('scaleX', start, baseScaleX, 'sineInOut');
        sk('scaleY', start, baseScaleY, 'sineInOut');
        sk('scaleX', mid, baseScaleX * 1.15, 'sineInOut');
        sk('scaleY', mid, baseScaleY * 1.15, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('x', start, baseX, 'sineInOut');
        sk('x', mid, baseX + 18, 'sineInOut');
        sk('x', end, baseX, 'linear');
        sk('y', start, baseY, 'sineInOut');
        sk('y', mid, baseY - 10, 'sineInOut');
        sk('y', end, baseY, 'linear');
        break;
      }
      case 'swayFloat': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('x', start, baseX, 'sineInOut');
        sk('x', t1, baseX - 15, 'sineInOut');
        sk('x', t2, baseX + 15, 'sineInOut');
        sk('x', end, baseX, 'linear');
        sk('y', start, baseY, 'sineInOut');
        sk('y', t1, baseY - 5, 'sineInOut');
        sk('y', t2, baseY + 5, 'sineInOut');
        sk('y', end, baseY, 'linear');
        sk('rotation', start, baseRot, 'sineInOut');
        sk('rotation', t1, baseRot - 2.6, 'sineInOut');
        sk('rotation', t2, baseRot + 2.6, 'sineInOut');
        sk('rotation', end, baseRot, 'linear');
        break;
      }
      case 'bounceFallLoop': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.round(span * 0.25);
        const t2 = start + Math.round(span * 0.5);
        const t3 = Math.min(end - 1, Math.max(t2 + 1, start + Math.round(span * 0.75)));
        sk('y', start, baseY, 'easeOut');
        sk('y', t1, baseY - 24, 'easeIn');
        sk('y', t2, baseY, 'easeOut');
        sk('y', t3, baseY - 14, 'easeIn');
        sk('y', end, baseY, 'linear');
        sk('scaleX', start, baseScaleX, 'sineInOut');
        sk('scaleY', start, baseScaleY, 'sineInOut');
        sk('scaleX', t1, baseScaleX * 0.96, 'sineInOut');
        sk('scaleY', t1, baseScaleY * 1.05, 'sineInOut');
        sk('scaleX', t2, baseScaleX * 1.06, 'sineInOut');
        sk('scaleY', t2, baseScaleY * 0.94, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        break;
      }
      case 'float3D': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('rotY', start, baseRotY, 'sineInOut');
        sk('rotY', t1, baseRotY - 12, 'sineInOut');
        sk('rotY', t2, baseRotY + 12, 'sineInOut');
        sk('rotY', end, baseRotY, 'linear');
        sk('rotX', start, baseRotX, 'sineInOut');
        sk('rotX', t1, baseRotX + 4, 'sineInOut');
        sk('rotX', t2, baseRotX - 4, 'sineInOut');
        sk('rotX', end, baseRotX, 'linear');
        sk('y', start, baseY, 'sineInOut');
        sk('y', t1, baseY - 11, 'sineInOut');
        sk('y', t2, baseY + 11, 'sineInOut');
        sk('y', end, baseY, 'linear');
        break;
      }
      case 'textPopBounce': {
        const mid1 = start + Math.round((end - start) * 0.55);
        const mid2 = start + Math.round((end - start) * 0.8);
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(4, Math.round((end - start) * 0.35))), baseOp, 'linear');
        sk('scaleX', start, Math.max(0.05, baseScaleX * 0.25), 'easeOut');
        sk('scaleY', start, Math.max(0.05, baseScaleY * 0.25), 'easeOut');
        sk('scaleX', mid1, baseScaleX * 1.18, 'easeInOut');
        sk('scaleY', mid1, baseScaleY * 1.18, 'easeInOut');
        sk('scaleX', mid2, baseScaleX * 0.95, 'easeInOut');
        sk('scaleY', mid2, baseScaleY * 0.95, 'easeInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        break;
      }
      case 'textSlideUpFade':
        sk('y', start, baseY + Math.round(projectHeight * 0.14), 'easeOut');
        sk('y', end, baseY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(6, Math.round((end - start) * 0.65))), baseOp, 'linear');
        break;
      case 'textSlideLeftIn':
        sk('x', start, baseX - Math.round(projectWidth * 0.42), 'easeOut');
        sk('x', end, baseX, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'textSlideRightIn':
        sk('x', start, baseX + Math.round(projectWidth * 0.42), 'easeOut');
        sk('x', end, baseX, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'textDropBounce':
        sk('y', start, baseY - Math.round(projectHeight * 0.18), 'easeOutBack');
        sk('y', end, baseY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'textFlipUp3D':
        sk('rotX', start, baseRotX - 75, 'easeOutBack');
        sk('rotX', end, baseRotX, 'linear');
        sk('scaleY', start, baseScaleY * 0.65, 'easeOut');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'textElasticPop': {
        const m1 = start + Math.max(1, Math.round((end - start) * 0.5));
        const m2 = start + Math.max(2, Math.round((end - start) * 0.78));
        sk('scaleX', start, baseScaleX * 0.28, 'easeOut');
        sk('scaleY', start, baseScaleY * 0.28, 'easeOut');
        sk('scaleX', m1, baseScaleX * 1.24, 'easeInOut');
        sk('scaleY', m1, baseScaleY * 1.24, 'easeInOut');
        sk('scaleX', m2, baseScaleX * 0.92, 'easeInOut');
        sk('scaleY', m2, baseScaleY * 0.92, 'easeInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(3, Math.round((end - start) * 0.35))), baseOp, 'linear');
        break;
      }
      case 'textZoomFocus':
        sk('scaleX', start, baseScaleX * 1.45, 'easeOut');
        sk('scaleY', start, baseScaleY * 1.45, 'easeOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(6, Math.round((end - start) * 0.6))), baseOp, 'linear');
        break;
      case 'textTypeReveal':
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', end, baseOp, 'linear');
        sk('x', start, baseX - Math.round(projectWidth * 0.06), 'easeOut');
        sk('x', end, baseX, 'linear');
        break;
      case 'textFadeDown':
        sk('y', outStart, baseY, 'easeIn');
        sk('y', outEnd, baseY + Math.round(projectHeight * 0.14), 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'textFadeUpOut':
        sk('y', outStart, baseY, 'easeIn');
        sk('y', outEnd, baseY - Math.round(projectHeight * 0.14), 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'textSlideLeftOut':
        sk('x', outStart, baseX, 'easeIn');
        sk('x', outEnd, baseX - Math.round(projectWidth * 0.48), 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'textSlideRightOut':
        sk('x', outStart, baseX, 'easeIn');
        sk('x', outEnd, baseX + Math.round(projectWidth * 0.48), 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'textZoomFadeOut':
        sk('scaleX', outStart, baseScaleX, 'easeIn');
        sk('scaleY', outStart, baseScaleY, 'easeIn');
        sk('scaleX', outEnd, Math.max(0.1, baseScaleX * 0.55), 'linear');
        sk('scaleY', outEnd, Math.max(0.1, baseScaleY * 0.55), 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'textZoomBurstOut':
        sk('scaleX', outStart, baseScaleX, 'easeIn');
        sk('scaleY', outStart, baseScaleY, 'easeIn');
        sk('scaleX', outEnd, baseScaleX * 1.55, 'linear');
        sk('scaleY', outEnd, baseScaleY * 1.55, 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'textFlipDown3D':
        sk('rotX', outStart, baseRotX, 'easeIn');
        sk('rotX', outEnd, baseRotX + 78, 'linear');
        sk('scaleY', outStart, baseScaleY, 'easeIn');
        sk('scaleY', outEnd, baseScaleY * 0.6, 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'textShrinkSpinOut':
        sk('rotation', outStart, baseRot, 'easeIn');
        sk('rotation', outEnd, baseRot - 160, 'linear');
        sk('scaleX', outStart, baseScaleX, 'easeIn');
        sk('scaleY', outStart, baseScaleY, 'easeIn');
        sk('scaleX', outEnd, Math.max(0.05, baseScaleX * 0.1), 'linear');
        sk('scaleY', outEnd, Math.max(0.05, baseScaleY * 0.1), 'linear');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'textPulseGlow': {
        const span = Math.max(5, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.22));
        const t2 = start + Math.max(2, Math.round(span * 0.45));
        const t3 = start + Math.max(3, Math.round(span * 0.65));
        const t4 = Math.min(end - 1, Math.max(t3 + 1, start + Math.round(span * 0.86)));
        sk('scaleX', start, baseScaleX, 'sineInOut');
        sk('scaleY', start, baseScaleY, 'sineInOut');
        sk('scaleX', t1, baseScaleX * 1.1, 'sineInOut');
        sk('scaleY', t1, baseScaleY * 1.1, 'sineInOut');
        sk('scaleX', t2, baseScaleX * 1.01, 'sineInOut');
        sk('scaleY', t2, baseScaleY * 1.01, 'sineInOut');
        sk('scaleX', t3, baseScaleX * 1.06, 'sineInOut');
        sk('scaleY', t3, baseScaleY * 1.06, 'sineInOut');
        sk('scaleX', t4, baseScaleX, 'sineInOut');
        sk('scaleY', t4, baseScaleY, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        break;
      }
      case 'textWaveFloat': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('rotation', start, baseRot, 'sineInOut');
        sk('rotation', t1, baseRot + 6, 'sineInOut');
        sk('rotation', t2, baseRot - 6, 'sineInOut');
        sk('rotation', end, baseRot, 'linear');
        break;
      }
      case 'textFloatBob': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('y', start, baseY, 'sineInOut');
        sk('y', t1, baseY - 10, 'sineInOut');
        sk('y', t2, baseY + 10, 'sineInOut');
        sk('y', end, baseY, 'linear');
        break;
      }
      case 'textFlipCard3D': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('rotY', start, baseRotY, 'sineInOut');
        sk('rotY', t1, baseRotY - 15, 'sineInOut');
        sk('rotY', t2, baseRotY + 15, 'sineInOut');
        sk('rotY', end, baseRotY, 'linear');
        sk('y', start, baseY, 'sineInOut');
        sk('y', t1, baseY - 6, 'sineInOut');
        sk('y', t2, baseY + 6, 'sineInOut');
        sk('y', end, baseY, 'linear');
        break;
      }
      case 'textWiggle': {
        const offsets = [0, -10, 10, -8, 8, -3, 0];
        const span = Math.max(6, end - start);
        let prevF = -1;
        offsets.forEach((dx, i) => {
          let f = i === offsets.length - 1
            ? end
            : Math.min(end - 1, start + Math.round((i / (offsets.length - 1)) * span));
          if (f <= prevF) f = Math.min(end, prevF + 1);
          if (f > prevF) {
            sk('x', f, baseX + dx, i === offsets.length - 1 ? 'linear' : 'sineInOut');
            prevF = f;
          }
        });
        break;
      }
      case 'textSeqHeadlineDrop': {
        // Multi-stage In: 1) Drop + tilt, 2) Squash bounce overshoot, 3) Settle upright
        const span = Math.max(6, end - start);
        const s1 = start + Math.max(2, Math.round(span * 0.48));
        const s2 = Math.min(end - 1, Math.max(s1 + 1, start + Math.round(span * 0.78)));
        sk('y', start, baseY - Math.round(projectHeight * 0.16), 'expoOut');
        sk('y', s1, baseY + 14, 'easeInOut');
        sk('y', s2, baseY - 5, 'easeOut');
        sk('y', end, baseY, 'linear');

        sk('scaleX', start, baseScaleX * 0.78, 'easeOut');
        sk('scaleX', s1, baseScaleX * 1.14, 'easeInOut');
        sk('scaleX', s2, baseScaleX * 0.96, 'easeOutBack');
        sk('scaleX', end, baseScaleX, 'linear');

        sk('scaleY', start, baseScaleY * 1.18, 'easeOut');
        sk('scaleY', s1, baseScaleY * 0.86, 'easeInOut');
        sk('scaleY', s2, baseScaleY * 1.05, 'easeOutBack');
        sk('scaleY', end, baseScaleY, 'linear');

        sk('rotation', start, baseRot - 8, 'easeOut');
        sk('rotation', s1, baseRot + 4, 'easeInOut');
        sk('rotation', end, baseRot, 'linear');

        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(2, Math.round(span * 0.35))), baseOp, 'linear');
        break;
      }
      case 'textSeqPopFlipOut': {
        // Multi-stage Out: 1) Anticipate punch scale, 2) 3D tilt + shrink vanish
        const span = Math.max(6, outEnd - outStart);
        const s1 = outStart + Math.max(2, Math.round(span * 0.32));
        sk('scaleX', outStart, baseScaleX, 'easeOutBack');
        sk('scaleX', s1, baseScaleX * 1.16, 'anticipate');
        sk('scaleX', outEnd, Math.max(0.08, baseScaleX * 0.25), 'linear');

        sk('scaleY', outStart, baseScaleY, 'easeOutBack');
        sk('scaleY', s1, baseScaleY * 1.16, 'anticipate');
        sk('scaleY', outEnd, Math.max(0.08, baseScaleY * 0.25), 'linear');

        sk('rotX', outStart, baseRotX, 'easeInOut');
        sk('rotX', s1, baseRotX - 18, 'easeIn');
        sk('rotX', outEnd, baseRotX + 82, 'linear');

        sk('opacity', s1, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      }
      case 'textSeqCinemaReveal': {
        // Multi-stage Combo: Rise + zoom punch -> 3D showcase tilt -> smooth float settle
        const span = Math.max(8, end - start);
        const t1 = start + Math.round(span * 0.28);
        const t2 = start + Math.round(span * 0.62);
        sk('scaleX', start, baseScaleX, 'easeOutBack');
        sk('scaleX', t1, baseScaleX * 1.12, 'sineInOut');
        sk('scaleX', t2, baseScaleX * 0.96, 'easeInOut');
        sk('scaleX', end, baseScaleX, 'linear');

        sk('scaleY', start, baseScaleY, 'easeOutBack');
        sk('scaleY', t1, baseScaleY * 1.12, 'sineInOut');
        sk('scaleY', t2, baseScaleY * 0.96, 'easeInOut');
        sk('scaleY', end, baseScaleY, 'linear');

        sk('y', start, baseY, 'easeOut');
        sk('y', t1, baseY - 14, 'sineInOut');
        sk('y', t2, baseY + 8, 'easeInOut');
        sk('y', end, baseY, 'linear');

        sk('rotY', start, baseRotY, 'easeInOut');
        sk('rotY', t1, baseRotY - 14, 'sineInOut');
        sk('rotY', t2, baseRotY + 14, 'easeInOut');
        sk('rotY', end, baseRotY, 'linear');
        break;
      }
      case 'seqDramaticStage': {
        // Multi-stage In: 1) Diagonal sweep in rotated, 2) Overshoot scale + counter-tilt, 3) Lock crisp
        const span = Math.max(6, end - start);
        const s1 = start + Math.max(2, Math.round(span * 0.48));
        const s2 = Math.min(end - 1, Math.max(s1 + 1, start + Math.round(span * 0.78)));
        sk('x', start, baseX - Math.round(projectWidth * 0.36), 'expoOut');
        sk('x', s1, baseX + 18, 'easeOutBack');
        sk('x', end, baseX, 'linear');

        sk('y', start, baseY + Math.round(projectHeight * 0.22), 'expoOut');
        sk('y', s1, baseY - 12, 'easeOutBack');
        sk('y', end, baseY, 'linear');

        sk('scaleX', start, baseScaleX * 0.45, 'expoOut');
        sk('scaleX', s1, baseScaleX * 1.14, 'easeInOut');
        sk('scaleX', s2, baseScaleX * 0.97, 'easeOut');
        sk('scaleX', end, baseScaleX, 'linear');

        sk('scaleY', start, baseScaleY * 0.45, 'expoOut');
        sk('scaleY', s1, baseScaleY * 1.14, 'easeInOut');
        sk('scaleY', s2, baseScaleY * 0.97, 'easeOut');
        sk('scaleY', end, baseScaleY, 'linear');

        sk('rotation', start, baseRot - 14, 'easeOut');
        sk('rotation', s1, baseRot + 5, 'easeInOut');
        sk('rotation', end, baseRot, 'linear');

        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(2, Math.round(span * 0.38))), baseOp, 'linear');
        break;
      }
      case 'seqSlidePopLock': {
        // Multi-stage In: 1) Whip slide horizontal, 2) Elastic scale squash-pop, 3) Lock position
        const span = Math.max(6, end - start);
        const s1 = start + Math.max(2, Math.round(span * 0.45));
        const s2 = Math.min(end - 1, Math.max(s1 + 1, start + Math.round(span * 0.76)));
        sk('x', start, baseX + Math.round(projectWidth * 0.55), 'expoOut');
        sk('x', s1, baseX - 16, 'easeOutBack');
        sk('x', end, baseX, 'linear');

        sk('scaleX', start, baseScaleX * 1.2, 'easeOut');
        sk('scaleX', s1, baseScaleX * 0.88, 'easeOutBack');
        sk('scaleX', s2, baseScaleX * 1.07, 'easeOut');
        sk('scaleX', end, baseScaleX, 'linear');

        sk('scaleY', start, baseScaleY * 0.86, 'easeOut');
        sk('scaleY', s1, baseScaleY * 1.12, 'easeOutBack');
        sk('scaleY', s2, baseScaleY * 0.95, 'easeOut');
        sk('scaleY', end, baseScaleY, 'linear');

        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(2, Math.round(span * 0.32))), baseOp, 'linear');
        break;
      }
      case 'seqWhipBounceOut': {
        // Multi-stage Out: 1) Anticipate kick-back + enlarge, 2) Whip slide & shrink vanish
        const span = Math.max(6, outEnd - outStart);
        const s1 = outStart + Math.max(2, Math.round(span * 0.34));
        sk('x', outStart, baseX, 'easeOut');
        sk('x', s1, baseX - 28, 'easeIn');
        sk('x', outEnd, baseX + Math.round(projectWidth * 0.55), 'linear');

        sk('scaleX', outStart, baseScaleX, 'easeOut');
        sk('scaleX', s1, baseScaleX * 1.15, 'anticipate');
        sk('scaleX', outEnd, Math.max(0.08, baseScaleX * 0.3), 'linear');

        sk('scaleY', outStart, baseScaleY, 'easeOut');
        sk('scaleY', s1, baseScaleY * 1.15, 'anticipate');
        sk('scaleY', outEnd, Math.max(0.08, baseScaleY * 0.3), 'linear');

        sk('rotation', outStart, baseRot, 'easeOut');
        sk('rotation', s1, baseRot - 6, 'easeIn');
        sk('rotation', outEnd, baseRot + 18, 'linear');

        sk('opacity', s1, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      }
      case 'seqHeroShowcase': {
        // Multi-stage Combo: Zoom lift -> 3D card turn & tilt -> graceful settle
        const span = Math.max(8, end - start);
        const t1 = start + Math.round(span * 0.25);
        const t2 = start + Math.round(span * 0.55);
        const t3 = start + Math.round(span * 0.8);
        sk('scaleX', start, baseScaleX, 'easeOutBack');
        sk('scaleX', t1, baseScaleX * 1.12, 'sineInOut');
        sk('scaleX', t2, baseScaleX * 1.06, 'sineInOut');
        sk('scaleX', t3, baseScaleX * 0.98, 'easeInOut');
        sk('scaleX', end, baseScaleX, 'linear');

        sk('scaleY', start, baseScaleY, 'easeOutBack');
        sk('scaleY', t1, baseScaleY * 1.12, 'sineInOut');
        sk('scaleY', t2, baseScaleY * 1.06, 'sineInOut');
        sk('scaleY', t3, baseScaleY * 0.98, 'easeInOut');
        sk('scaleY', end, baseScaleY, 'linear');

        sk('y', start, baseY, 'easeOut');
        sk('y', t1, baseY - 18, 'sineInOut');
        sk('y', t2, baseY + 8, 'sineInOut');
        sk('y', end, baseY, 'linear');

        sk('rotY', start, baseRotY, 'easeInOut');
        sk('rotY', t1, baseRotY + 14, 'sineInOut');
        sk('rotY', t2, baseRotY - 14, 'sineInOut');
        sk('rotY', end, baseRotY, 'linear');

        sk('rotation', start, baseRot, 'easeInOut');
        sk('rotation', t1, baseRot - 4, 'sineInOut');
        sk('rotation', t2, baseRot + 4, 'sineInOut');
        sk('rotation', end, baseRot, 'linear');
        break;
      }

      // 10 NEW IN ANIMATIONS (Particle + 3D + Dynamic)
      case 'sparkBurstIn': {
        const span = Math.max(4, end - start);
        const m1 = start + Math.max(1, Math.round(span * 0.56));
        sk('scaleX', start, Math.max(0.14, baseScaleX * 0.2), 'easeOutBack');
        sk('scaleY', start, Math.max(0.14, baseScaleY * 0.2), 'easeOutBack');
        sk('scaleX', m1, baseScaleX * 1.18, 'sineInOut');
        sk('scaleY', m1, baseScaleY * 1.18, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      }
      case 'stardustRiseIn':
        sk('y', start, baseY + Math.round(projectHeight * 0.16), 'expoOut');
        sk('y', end, baseY, 'linear');
        sk('scaleX', start, baseScaleX * 0.84, 'easeOut');
        sk('scaleY', start, baseScaleY * 0.84, 'easeOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'flipCardX3DIn': {
        const mid = start + Math.max(1, Math.round((end - start) * 0.65));
        sk('rotX', start, baseRotX - 88, 'easeOutBack');
        sk('rotX', end, baseRotX, 'linear');
        sk('z', start, baseZ - 140, 'expoOut');
        sk('z', mid, baseZ + 38, 'sineInOut');
        sk('z', end, baseZ, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      }
      case 'doorSwing3DIn':
        sk('rotY', start, baseRotY - 84, 'easeOutBack');
        sk('rotY', end, baseRotY, 'linear');
        sk('x', start, baseX - Math.round(projectWidth * 0.08), 'expoOut');
        sk('x', end, baseX, 'linear');
        sk('z', start, baseZ + 90, 'expoOut');
        sk('z', end, baseZ, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'vortexSpiralIn':
        sk('rotation', start, baseRot - 260, 'expoOut');
        sk('rotation', end, baseRot, 'linear');
        sk('rotY', start, baseRotY + 65, 'expoOut');
        sk('rotY', end, baseRotY, 'linear');
        sk('rotX', start, baseRotX - 24, 'expoOut');
        sk('rotX', end, baseRotX, 'linear');
        sk('scaleX', start, Math.max(0.12, baseScaleX * 0.18), 'easeOutBack');
        sk('scaleY', start, Math.max(0.12, baseScaleY * 0.18), 'easeOutBack');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'glitchFlickerIn': {
        const span = Math.max(5, end - start);
        const s1 = start + Math.max(1, Math.round(span * 0.22));
        const s2 = start + Math.max(2, Math.round(span * 0.44));
        const s3 = start + Math.max(3, Math.round(span * 0.68));
        sk('x', start, baseX - 28, 'hold');
        sk('x', s1, baseX + 22, 'hold');
        sk('x', s2, baseX - 12, 'easeOut');
        sk('x', s3, baseX + 5, 'easeOut');
        sk('x', end, baseX, 'linear');
        sk('scaleX', start, baseScaleX * 1.18, 'easeOut');
        sk('scaleX', s2, baseScaleX * 0.92, 'easeOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('opacity', start, 0, 'hold');
        sk('opacity', s1, baseOp * 0.9, 'hold');
        sk('opacity', s2, baseOp * 0.35, 'easeOut');
        sk('opacity', s3, baseOp, 'linear');
        break;
      }
      case 'elasticDropIn': {
        const span = Math.max(5, end - start);
        const s1 = start + Math.max(1, Math.round(span * 0.50));
        const s2 = Math.min(end - 1, Math.max(s1 + 1, start + Math.round(span * 0.76)));
        sk('y', start, baseY - Math.round(projectHeight * 0.26), 'expoOut');
        sk('y', s1, baseY + 14, 'sineInOut');
        sk('y', s2, baseY - 6, 'sineInOut');
        sk('y', end, baseY, 'linear');
        sk('scaleX', start, baseScaleX * 0.82, 'easeOut');
        sk('scaleX', s1, baseScaleX * 1.22, 'sineInOut');
        sk('scaleX', s2, baseScaleX * 0.94, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', start, baseScaleY * 1.24, 'easeOut');
        sk('scaleY', s1, baseScaleY * 0.80, 'sineInOut');
        sk('scaleY', s2, baseScaleY * 1.07, 'sineInOut');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', Math.min(end, start + Math.max(3, Math.round(span * 0.35))), baseOp, 'linear');
        break;
      }
      case 'depthZoom3DIn':
        sk('z', start, baseZ - 760, 'expoOut');
        sk('z', end, baseZ, 'linear');
        sk('rotX', start, baseRotX + 26, 'expoOut');
        sk('rotX', end, baseRotX, 'linear');
        sk('scaleX', start, baseScaleX * 0.45, 'expoOut');
        sk('scaleY', start, baseScaleY * 0.45, 'expoOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'cometTrailIn':
        sk('x', start, baseX - Math.round(projectWidth * 0.48), 'expoOut');
        sk('x', end, baseX, 'linear');
        sk('y', start, baseY - Math.round(projectHeight * 0.28), 'expoOut');
        sk('y', end, baseY, 'linear');
        sk('rotation', start, baseRot - 18, 'expoOut');
        sk('rotation', end, baseRot, 'linear');
        sk('scaleX', start, baseScaleX * 0.62, 'expoOut');
        sk('scaleY', start, baseScaleY * 0.62, 'expoOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;
      case 'rollTumble3DIn':
        sk('x', start, baseX - Math.round(projectWidth * 0.45), 'expoOut');
        sk('x', end, baseX, 'linear');
        sk('rotation', start, baseRot - 220, 'expoOut');
        sk('rotation', end, baseRot, 'linear');
        sk('rotY', start, baseRotY - 60, 'expoOut');
        sk('rotY', end, baseRotY, 'linear');
        sk('rotX', start, baseRotX + 22, 'expoOut');
        sk('rotX', end, baseRotX, 'linear');
        sk('opacity', start, 0, 'easeOut');
        sk('opacity', inFadeEnd, baseOp, 'linear');
        break;

      // 10 NEW OUT ANIMATIONS (Particle + 3D + Dynamic)
      case 'shatterParticleOut': {
        const span = Math.max(4, outEnd - outStart);
        const m1 = outStart + Math.max(1, Math.round(span * 0.30));
        sk('scaleX', outStart, baseScaleX, 'easeOut');
        sk('scaleX', m1, baseScaleX * 1.15, 'anticipate');
        sk('scaleX', outEnd, Math.max(0.08, baseScaleX * 0.22), 'linear');
        sk('scaleY', outStart, baseScaleY, 'easeOut');
        sk('scaleY', m1, baseScaleY * 1.15, 'anticipate');
        sk('scaleY', outEnd, Math.max(0.08, baseScaleY * 0.22), 'linear');
        sk('rotation', outStart, baseRot, 'easeIn');
        sk('rotation', outEnd, baseRot + 16, 'linear');
        sk('opacity', outStart, baseOp, 'hold');
        sk('opacity', m1, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      }
      case 'emberDissolveOut':
        sk('y', outStart, baseY, 'easeIn');
        sk('y', outEnd, baseY - Math.round(projectHeight * 0.16), 'linear');
        sk('scaleX', outStart, baseScaleX, 'easeIn');
        sk('scaleY', outStart, baseScaleY, 'easeIn');
        sk('scaleX', outEnd, baseScaleX * 0.82, 'linear');
        sk('scaleY', outEnd, baseScaleY * 0.82, 'linear');
        sk('opacity', outStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'flipCardX3DOut':
        sk('rotX', outStart, baseRotX, 'expoIn');
        sk('rotX', outEnd, baseRotX + 88, 'linear');
        sk('z', outStart, baseZ, 'expoIn');
        sk('z', outEnd, baseZ - 140, 'linear');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'doorSwing3DOut':
        sk('rotY', outStart, baseRotY, 'expoIn');
        sk('rotY', outEnd, baseRotY + 84, 'linear');
        sk('x', outStart, baseX, 'expoIn');
        sk('x', outEnd, baseX + Math.round(projectWidth * 0.08), 'linear');
        sk('z', outStart, baseZ, 'expoIn');
        sk('z', outEnd, baseZ + 90, 'linear');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'vortexSuckOut':
        sk('rotation', outStart, baseRot, 'expoIn');
        sk('rotation', outEnd, baseRot + 260, 'linear');
        sk('rotY', outStart, baseRotY, 'expoIn');
        sk('rotY', outEnd, baseRotY - 65, 'linear');
        sk('scaleX', outStart, baseScaleX, 'expoIn');
        sk('scaleY', outStart, baseScaleY, 'expoIn');
        sk('scaleX', outEnd, Math.max(0.03, baseScaleX * 0.06), 'linear');
        sk('scaleY', outEnd, Math.max(0.03, baseScaleY * 0.06), 'linear');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'glitchVanishOut': {
        const span = Math.max(5, outEnd - outStart);
        const s1 = outStart + Math.max(1, Math.round(span * 0.30));
        const s2 = outStart + Math.max(2, Math.round(span * 0.58));
        const s3 = Math.min(outEnd - 1, Math.max(s2 + 1, outStart + Math.round(span * 0.80)));
        sk('x', outStart, baseX, 'hold');
        sk('x', s1, baseX + 24, 'hold');
        sk('x', s2, baseX - 28, 'easeIn');
        sk('x', outEnd, baseX + 16, 'linear');
        sk('scaleX', outStart, baseScaleX, 'easeIn');
        sk('scaleX', s2, baseScaleX * 1.18, 'easeIn');
        sk('scaleX', outEnd, Math.max(0.1, baseScaleX * 0.25), 'linear');
        sk('scaleY', outStart, baseScaleY, 'easeIn');
        sk('scaleY', outEnd, Math.max(0.08, baseScaleY * 0.22), 'linear');
        sk('opacity', outStart, baseOp, 'hold');
        sk('opacity', s1, baseOp * 0.8, 'hold');
        sk('opacity', s3, baseOp * 0.45, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      }
      case 'blackHolePullOut':
        sk('z', outStart, baseZ, 'expoIn');
        sk('z', outEnd, baseZ - 480, 'linear');
        sk('rotation', outStart, baseRot, 'expoIn');
        sk('rotation', outEnd, baseRot - 280, 'linear');
        sk('scaleX', outStart, baseScaleX, 'expoIn');
        sk('scaleY', outStart, baseScaleY, 'expoIn');
        sk('scaleX', outEnd, Math.max(0.03, baseScaleX * 0.05), 'linear');
        sk('scaleY', outEnd, Math.max(0.03, baseScaleY * 0.05), 'linear');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'depthFlyAway3DOut':
        sk('z', outStart, baseZ, 'expoIn');
        sk('z', outEnd, baseZ - 760, 'linear');
        sk('rotX', outStart, baseRotX, 'expoIn');
        sk('rotX', outEnd, baseRotX - 26, 'linear');
        sk('scaleX', outStart, baseScaleX, 'expoIn');
        sk('scaleY', outStart, baseScaleY, 'expoIn');
        sk('scaleX', outEnd, baseScaleX * 0.42, 'linear');
        sk('scaleY', outEnd, baseScaleY * 0.42, 'linear');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'meteorDropOut':
        sk('x', outStart, baseX, 'expoIn');
        sk('x', outEnd, baseX + Math.round(projectWidth * 0.36), 'linear');
        sk('y', outStart, baseY, 'expoIn');
        sk('y', outEnd, baseY + Math.round(projectHeight * 0.42), 'linear');
        sk('rotation', outStart, baseRot, 'expoIn');
        sk('rotation', outEnd, baseRot + 18, 'linear');
        sk('scaleX', outStart, baseScaleX, 'expoIn');
        sk('scaleY', outStart, baseScaleY, 'expoIn');
        sk('scaleX', outEnd, baseScaleX * 0.55, 'linear');
        sk('scaleY', outEnd, baseScaleY * 0.55, 'linear');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;
      case 'rollTumble3DOut':
        sk('x', outStart, baseX, 'expoIn');
        sk('x', outEnd, baseX + Math.round(projectWidth * 0.45), 'linear');
        sk('rotation', outStart, baseRot, 'expoIn');
        sk('rotation', outEnd, baseRot + 220, 'linear');
        sk('rotY', outStart, baseRotY, 'expoIn');
        sk('rotY', outEnd, baseRotY + 60, 'linear');
        sk('rotX', outStart, baseRotX, 'expoIn');
        sk('rotX', outEnd, baseRotX - 22, 'linear');
        sk('opacity', outFadeStart, baseOp, 'easeIn');
        sk('opacity', outEnd, 0, 'linear');
        break;

      // 10 NEW LOOP (COMBO) ANIMATIONS (Particle + 3D + Dynamic)
      case 'particleOrbitLoop': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('y', start, baseY, 'sineInOut');
        sk('y', t1, baseY - 9, 'sineInOut');
        sk('y', t2, baseY + 9, 'sineInOut');
        sk('y', end, baseY, 'linear');
        sk('rotY', start, baseRotY, 'sineInOut');
        sk('rotY', t1, baseRotY - 12, 'sineInOut');
        sk('rotY', t2, baseRotY + 12, 'sineInOut');
        sk('rotY', end, baseRotY, 'linear');
        break;
      }
      case 'sparkleAuraLoop': {
        const span = Math.max(4, end - start);
        const mid = start + Math.max(1, Math.round(span * 0.5));
        sk('scaleX', start, baseScaleX, 'sineInOut');
        sk('scaleY', start, baseScaleY, 'sineInOut');
        sk('scaleX', mid, baseScaleX * 1.07, 'sineInOut');
        sk('scaleY', mid, baseScaleY * 1.07, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        break;
      }
      case 'confettiRainLoop': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('rotation', start, baseRot, 'sineInOut');
        sk('rotation', t1, baseRot - 4.5, 'sineInOut');
        sk('rotation', t2, baseRot + 4.5, 'sineInOut');
        sk('rotation', end, baseRot, 'linear');
        sk('y', start, baseY, 'sineInOut');
        sk('y', t1, baseY - 7, 'sineInOut');
        sk('y', t2, baseY + 7, 'sineInOut');
        sk('y', end, baseY, 'linear');
        break;
      }
      case 'turntable3DLoop':
        sk('rotY', start, baseRotY, 'linear');
        sk('rotY', end, baseRotY + 360, 'linear');
        break;
      case 'gyroCube3DLoop': {
        const span = Math.max(6, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.33));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.67)));
        sk('rotX', start, baseRotX, 'sineInOut');
        sk('rotX', t1, baseRotX + 20, 'sineInOut');
        sk('rotX', t2, baseRotX - 18, 'sineInOut');
        sk('rotX', end, baseRotX, 'linear');
        sk('rotY', start, baseRotY, 'sineInOut');
        sk('rotY', t1, baseRotY - 22, 'sineInOut');
        sk('rotY', t2, baseRotY + 22, 'sineInOut');
        sk('rotY', end, baseRotY, 'linear');
        sk('z', start, baseZ, 'sineInOut');
        sk('z', t1, baseZ + 38, 'sineInOut');
        sk('z', t2, baseZ - 26, 'sineInOut');
        sk('z', end, baseZ, 'linear');
        break;
      }
      case 'levitateOrbit3DLoop': {
        const span = Math.max(4, end - start);
        const mid = start + Math.max(1, Math.round(span * 0.5));
        sk('y', start, baseY, 'sineInOut');
        sk('y', mid, baseY - 16, 'sineInOut');
        sk('y', end, baseY, 'linear');
        sk('z', start, baseZ, 'sineInOut');
        sk('z', mid, baseZ + 55, 'sineInOut');
        sk('z', end, baseZ, 'linear');
        sk('rotX', start, baseRotX, 'sineInOut');
        sk('rotX', mid, baseRotX + 8, 'sineInOut');
        sk('rotX', end, baseRotX, 'linear');
        sk('rotY', start, baseRotY, 'sineInOut');
        sk('rotY', mid, baseRotY - 10, 'sineInOut');
        sk('rotY', end, baseRotY, 'linear');
        break;
      }
      case 'shockwavePulseLoop': {
        const span = Math.max(5, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.24));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.58)));
        sk('scaleX', start, baseScaleX, 'expoOut');
        sk('scaleY', start, baseScaleY, 'expoOut');
        sk('scaleX', t1, baseScaleX * 1.16, 'sineInOut');
        sk('scaleY', t1, baseScaleY * 1.16, 'sineInOut');
        sk('scaleX', t2, baseScaleX * 0.98, 'sineInOut');
        sk('scaleY', t2, baseScaleY * 0.98, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        break;
      }
      case 'neonStrobeLoop': {
        const span = Math.max(5, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = start + Math.max(2, Math.round(span * 0.50));
        const t3 = Math.min(end - 1, Math.max(t2 + 1, start + Math.round(span * 0.75)));
        sk('opacity', start, baseOp, 'sineInOut');
        sk('opacity', t1, Math.max(0.2, baseOp * 0.72), 'sineInOut');
        sk('opacity', t2, baseOp, 'sineInOut');
        sk('opacity', t3, Math.max(0.2, baseOp * 0.76), 'sineInOut');
        sk('opacity', end, baseOp, 'linear');
        sk('scaleX', start, baseScaleX, 'sineInOut');
        sk('scaleY', start, baseScaleY, 'sineInOut');
        sk('scaleX', t1, baseScaleX * 1.07, 'sineInOut');
        sk('scaleY', t1, baseScaleY * 1.07, 'sineInOut');
        sk('scaleX', t2, baseScaleX, 'sineInOut');
        sk('scaleY', t2, baseScaleY, 'sineInOut');
        sk('scaleX', t3, baseScaleX * 1.05, 'sineInOut');
        sk('scaleY', t3, baseScaleY * 1.05, 'sineInOut');
        sk('scaleX', end, baseScaleX, 'linear');
        sk('scaleY', end, baseScaleY, 'linear');
        break;
      }
      case 'fireflySwarmLoop': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.35));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.7)));
        sk('x', start, baseX, 'sineInOut');
        sk('x', t1, baseX - 10, 'sineInOut');
        sk('x', t2, baseX + 10, 'sineInOut');
        sk('x', end, baseX, 'linear');
        sk('y', start, baseY, 'sineInOut');
        sk('y', t1, baseY - 8, 'sineInOut');
        sk('y', t2, baseY + 6, 'sineInOut');
        sk('y', end, baseY, 'linear');
        break;
      }
      case 'pendulum3DLoop': {
        const span = Math.max(4, end - start);
        const t1 = start + Math.max(1, Math.round(span * 0.25));
        const t2 = Math.min(end - 1, Math.max(t1 + 1, start + Math.round(span * 0.75)));
        sk('rotY', start, baseRotY, 'sineInOut');
        sk('rotY', t1, baseRotY - 24, 'sineInOut');
        sk('rotY', t2, baseRotY + 24, 'sineInOut');
        sk('rotY', end, baseRotY, 'linear');
        sk('rotation', start, baseRot, 'sineInOut');
        sk('rotation', t1, baseRot - 8, 'sineInOut');
        sk('rotation', t2, baseRot + 8, 'sineInOut');
        sk('rotation', end, baseRot, 'linear');
        sk('z', start, baseZ, 'sineInOut');
        sk('z', t1, baseZ + 28, 'sineInOut');
        sk('z', t2, baseZ + 28, 'sineInOut');
        sk('z', end, baseZ, 'linear');
        break;
      }
    }
    // Fit an integer number of Loop ('combo') cycles cleanly across [loopWin.start .. loopWin.end]
    // so every loop ends cleanly at rest pose right before Out (zero cutoff or seam jump).
    if (cat === 'combo' && loopWin && layer.keyframes) {
      const cycleLen = Math.max(4, end - start);
      const totalSpan = loopWin.end - loopWin.start;
      if (totalSpan > 0 && (totalSpan !== cycleLen || end !== loopWin.end)) {
        const numCycles = totalSpan > cycleLen
          ? Math.max(1, Math.min(24, Math.round(totalSpan / cycleLen)))
          : 1;
        const propSeeds = new Map();
        for (const prop of Object.keys(layer.keyframes)) {
          const arr = layer.keyframes[prop];
          if (!Array.isArray(arr)) continue;
          const seed = arr
            .filter((k) => k?.presetTag === 'combo' && k.frame >= start && k.frame <= end)
            .sort((a, b) => a.frame - b.frame)
            .map((k) => ({
              relU: (k.frame - start) / Math.max(1, end - start),
              value: k.value,
              easing: k.easing || 'sineInOut',
              bezier: Array.isArray(k.bezier) ? [...k.bezier] : [0.42, 0, 0.58, 1]
            }));
          if (seed.length >= 2) {
            propSeeds.set(prop, seed);
            layer.keyframes[prop] = arr.filter((k) => k?.presetTag !== 'combo');
          }
        }
        for (const [prop, seed] of propSeeds.entries()) {
          const isRotateCont = (presetId === 'rotate360' && prop === 'rotation') || (presetId === 'turntable3DLoop' && prop === 'rotY');
          let lastWrittenF = loopWin.start - 1;
          for (let c = 0; c < numCycles; c++) {
            const cStart = c === 0
              ? loopWin.start
              : Math.round(loopWin.start + (c / numCycles) * totalSpan);
            const cEnd = c === numCycles - 1
              ? loopWin.end
              : Math.max(cStart + 1, Math.round(loopWin.start + ((c + 1) / numCycles) * totalSpan));
            const cSpan = Math.max(1, cEnd - cStart);
            for (let si = 0; si < seed.length; si++) {
              const s = seed[si];
              if (c > 0 && si === 0) continue; // share previous cycle end boundary
              const isCycleLast = si === seed.length - 1;
              let targetF = isCycleLast ? cEnd : (si === 0 ? cStart : Math.round(cStart + s.relU * cSpan));
              if (!isCycleLast) {
                if (targetF <= lastWrittenF) targetF = lastWrittenF + 1;
                if (targetF >= cEnd) continue;
              } else {
                targetF = Math.max(cEnd, lastWrittenF + 1);
                if (targetF > loopWin.end) continue;
              }
              if (targetF < loopWin.start || targetF > loopWin.end) continue;
              const nextVal = isRotateCont ? (s.value + c * 360) : s.value;
              const isOverallLast = c === numCycles - 1 && isCycleLast;
              const segEase = (isCycleLast && !isOverallLast)
                ? (seed[0]?.easing || 'sineInOut')
                : s.easing;
              this.setKeyframe(layer, prop, targetF, nextVal, segEase, s.bezier, tagOpts);
              lastWrittenF = targetF;
            }
          }
        }
      }
    }

    if (!motion) GsapMotionEngine.enhancePresetKeyframesWithGsap(layer, cat, presetId);

    // If In or Out changed while a Loop animation exists, re-seat Loop strictly in the middle window
    if ((cat === 'in' || cat === 'out') && layer.presetComboId && !_internalOpts?.skipLoopReseat) {
      const savedLoopId = layer.presetComboId;
      const savedLoopDur = Number(layer.presetComboDurFrames) || 24;
      this.applyPreset(layer, savedLoopId, projectWidth, projectHeight, savedLoopDur, { skipLoopReseat: true });
    }
  },

  applyCameraPreset(camera, presetId, totalFrames = 150) {
    if (!camera) return;
    const end = Math.max(30, Math.round(totalFrames));
    const mid = Math.round(end * 0.5);
    camera.enabled = true;
    camera.keyframes = { x: [], y: [], z: [], rotX: [], rotY: [], rotZ: [], zoom: [] };
    switch (presetId) {
      case 'dollyIn':
        this.setKeyframe(camera, 'z', 0, 0, 'easeInOut');
        this.setKeyframe(camera, 'z', end, -260, 'easeOut');
        this.setKeyframe(camera, 'zoom', 0, 1.0, 'easeInOut');
        this.setKeyframe(camera, 'zoom', end, 1.28, 'easeOut');
        break;
      case 'kenBurns':
        this.setKeyframe(camera, 'x', 0, -90, 'easeInOut');
        this.setKeyframe(camera, 'x', end, 90, 'easeInOut');
        this.setKeyframe(camera, 'y', 0, 35, 'easeInOut');
        this.setKeyframe(camera, 'y', end, -35, 'easeInOut');
        this.setKeyframe(camera, 'zoom', 0, 1.05, 'easeInOut');
        this.setKeyframe(camera, 'zoom', end, 1.25, 'easeInOut');
        break;
      case 'orbit360':
        this.setKeyframe(camera, 'rotY', 0, 0, 'linear');
        this.setKeyframe(camera, 'rotY', mid, 180, 'linear');
        this.setKeyframe(camera, 'rotY', end, 360, 'linear');
        this.setKeyframe(camera, 'rotX', 0, 8, 'smooth');
        this.setKeyframe(camera, 'rotX', mid, -6, 'smooth');
        this.setKeyframe(camera, 'rotX', end, 8, 'smooth');
        this.setKeyframe(camera, 'z', 0, -140, 'smooth');
        this.setKeyframe(camera, 'z', end, -140, 'smooth');
        break;
      case 'handheld': {
        const steps = 6;
        const offsetsX = [0, 16, -14, 18, -10, 8, 0];
        const offsetsY = [0, -10, 14, -8, 12, -6, 0];
        const rolls = [0, 1.8, -1.5, 1.2, -1.4, 0.8, 0];
        for (let i = 0; i <= steps; i++) {
          const f = Math.round((end * i) / steps);
          this.setKeyframe(camera, 'x', f, offsetsX[i], 'smooth');
          this.setKeyframe(camera, 'y', f, offsetsY[i], 'smooth');
          this.setKeyframe(camera, 'rotZ', f, rolls[i], 'smooth');
        }
        break;
      }
      case 'flip3D':
        this.setKeyframe(camera, 'rotY', 0, 0, 'smooth');
        this.setKeyframe(camera, 'rotY', Math.round(end * 0.35), 36, 'smooth');
        this.setKeyframe(camera, 'rotY', Math.round(end * 0.7), -36, 'smooth');
        this.setKeyframe(camera, 'rotY', end, 0, 'easeOut');
        this.setKeyframe(camera, 'zoom', 0, 1, 'smooth');
        this.setKeyframe(camera, 'zoom', mid, 0.85, 'smooth');
        this.setKeyframe(camera, 'zoom', end, 1, 'easeOut');
        break;
    }
  },

  smoothCameraKeyframes(camera, blendFactor = 0.35) {
    if (!camera?.keyframes) return 0;
    let touched = 0;
    const w = Math.max(0, Math.min(0.6, blendFactor));
    for (const prop of ['x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'zoom']) {
      const list = camera.keyframes[prop];
      if (!Array.isArray(list) || list.length === 0) continue;
      list.sort((a, b) => a.frame - b.frame);
      const nextVals = list.map((k, idx) => {
        if (idx === 0 || idx === list.length - 1 || list.length < 3) return k.value;
        const avg = (list[idx - 1].value + 2 * k.value + list[idx + 1].value) * 0.25;
        return Number((k.value + (avg - k.value) * w).toFixed(prop === 'zoom' ? 3 : 2));
      });
      list.forEach((k, idx) => {
        k.value = nextVals[idx];
        k.easing = 'smooth';
        touched++;
      });
    }
    return touched;
  },

  /**
   * Commits a staged 3D Layer pose explicitly after the user moves in 3D and clicks Add Keyframe.
   * Implements CapCut's Rule of Two: if a 3D/position/rotation prop has no keyframes yet and
   * frame > layer.startFrame, anchors the previous saved value at layer.startFrame first.
   */
  commitStaged3DLayerPose(layer, frame, stagedProps, easing = 'easeInOut') {
    if (!layer || !stagedProps) return 0;
    const f = Math.max(layer.startFrame || 0, Math.min(layer.endFrame ?? frame, Math.round(frame)));
    const anchorF = Math.max(0, Math.round(layer.startFrame || 0));
    const props = ['x', 'y', 'z', 'scaleX', 'scaleY', 'rotation', 'rotX', 'rotY'];
    const priorTf = this.getTransformAtFrame(layer, f);
    let committed = 0;

    for (const prop of props) {
      if (!Object.prototype.hasOwnProperty.call(stagedProps, prop)) continue;
      const nextVal = Number(stagedProps[prop]);
      if (!Number.isFinite(nextVal)) continue;
      const prevVal = Number(priorTf[prop] ?? this.getDefaultPropValue(layer, prop));
      const trackLen = layer.keyframes?.[prop]?.length || 0;
      const is3DAxis = prop === 'z' || prop === 'rotX' || prop === 'rotY';
      const changed = Math.abs(nextVal - prevVal) > 1e-4;
      if (!changed && trackLen === 0 && !is3DAxis) continue;
      if (trackLen === 0 && f > anchorF && changed) {
        const baseStartVal = Number(layer.transform?.[prop] ?? this.getDefaultPropValue(layer, prop));
        this.setKeyframe(layer, prop, anchorF, baseStartVal, easing);
      } else if (trackLen === 0 && f === anchorF && layer.transform) {
        layer.transform[prop] = nextVal;
      }
      this.setKeyframe(layer, prop, f, nextVal, easing);
      committed++;
    }
    return committed;
  },

  /**
   * Commits a staged 3D Camera pose explicitly after the user moves the 3D camera and clicks Add Keyframe.
   * Anchors F0 with the previous camera value if no keyframes exist yet and frame > 0.
   */
  commitStaged3DCameraPose(camera, frame, stagedCam, easing = 'smooth') {
    if (!camera || !stagedCam) return 0;
    const f = Math.max(0, Math.round(frame));
    camera.enabled = true;
    const priorCam = this.getCameraAtFrame(camera, f);
    const props = ['x', 'y', 'z', 'rotX', 'rotY', 'rotZ', 'zoom'];
    let committed = 0;

    for (const prop of props) {
      if (!Object.prototype.hasOwnProperty.call(stagedCam, prop)) continue;
      const nextVal = Number(stagedCam[prop]);
      if (!Number.isFinite(nextVal)) continue;
      const prevVal = Number(priorCam[prop] ?? (prop === 'zoom' ? 1 : 0));
      const trackLen = camera.keyframes?.[prop]?.length || 0;
      const changed = Math.abs(nextVal - prevVal) > 1e-4;
      if (trackLen === 0 && f > 0 && changed) {
        const baseVal = Number(camera[prop] ?? (prop === 'zoom' ? 1 : 0));
        this.setKeyframe(camera, prop, 0, baseVal, easing);
      } else if (trackLen === 0 && f === 0) {
        camera[prop] = nextVal;
      }
      this.setKeyframe(camera, prop, f, nextVal, easing);
      committed++;
    }
    return committed;
  },

  /**
   * Batch-shifts multiple selected keyframes by deltaFrames cleanly (avoiding frame collisions inside the batch).
   * items: Array<{ layerId, laneKey?, props?, frame }>
   */
  moveSelectedKeyframes(project, items, deltaFrames) {
    const df = Math.round(Number(deltaFrames) || 0);
    if (!project?.layers || !Array.isArray(items) || items.length === 0 || df === 0) return 0;
    const minFrame = Math.min(...items.map((it) => Math.round(Number(it.frame) || 0)));
    const safeDelta = Math.max(-minFrame, df);
    if (safeDelta === 0) return 0;

    const extracted = [];
    for (const it of items) {
      const layer = project.layers.find((l) => l.id === it.layerId);
      if (!layer?.keyframes) continue;
      const group = it.props?.length ? { props: it.props } : this.getLaneGroupByKey(it.laneKey, layer);
      const props = group?.props || [];
      const f = Math.round(it.frame);
      for (const prop of props) {
        const list = layer.keyframes[prop];
        if (!Array.isArray(list)) continue;
        const idx = list.findIndex((k) => k.frame === f);
        if (idx >= 0) {
          const [kf] = list.splice(idx, 1);
          extracted.push({ layer, prop, kf, newFrame: Math.max(0, f + safeDelta) });
        }
      }
    }

    for (const ex of extracted) {
      const list = this.ensurePropTrack(ex.layer, ex.prop);
      const colIdx = list.findIndex((k) => k.frame === ex.newFrame);
      if (colIdx >= 0) list.splice(colIdx, 1);
      ex.kf.frame = ex.newFrame;
      list.push(ex.kf);
      list.sort((a, b) => a.frame - b.frame);
    }
    return extracted.length;
  },

  setSelectedKeyframesEasing(project, items, easing, bezier = null) {
    if (!project?.layers || !Array.isArray(items) || items.length === 0) return 0;
    let updated = 0;
    for (const it of items) {
      const layer = project.layers.find((l) => l.id === it.layerId);
      if (!layer) continue;
      const group = it.props?.length ? { props: it.props } : this.getLaneGroupByKey(it.laneKey, layer);
      if (!group) continue;
      if (this.setPropGroupEasing(layer, group.props, it.frame, easing, bezier)) {
        updated++;
      }
    }
    return updated;
  },

  removeSelectedKeyframes(project, items) {
    if (!project?.layers || !Array.isArray(items) || items.length === 0) return 0;
    let removed = 0;
    for (const it of items) {
      const layer = project.layers.find((l) => l.id === it.layerId);
      if (!layer) continue;
      const group = it.props?.length ? { props: it.props } : this.getLaneGroupByKey(it.laneKey, layer);
      if (!group) continue;
      if (this.removePropGroupKeyframe(layer, group.props, it.frame)) {
        removed++;
      }
    }
    return removed;
  },

  cloneKeyframesForClipboard(project, items) {
    if (!project?.layers || !Array.isArray(items) || items.length === 0) return null;
    const minFrame = Math.min(...items.map((it) => Math.round(Number(it.frame) || 0)));
    const copied = [];
    for (const it of items) {
      const layer = project.layers.find((l) => l.id === it.layerId);
      if (!layer?.keyframes) continue;
      const group = it.props?.length ? { props: it.props, key: it.laneKey } : this.getLaneGroupByKey(it.laneKey, layer);
      if (!group) continue;
      const f = Math.round(it.frame);
      for (const prop of group.props) {
        const kf = this.getKeyframeAtFrame(layer, prop, f);
        if (!kf) continue;
        copied.push({
          layerId: layer.id,
          laneKey: it.laneKey || group.key,
          prop,
          offset: f - minFrame,
          value: kf.value,
          easing: kf.easing || 'easeInOut',
          bezier: [...(kf.bezier || [0.42, 0, 0.58, 1])]
        });
      }
    }
    return copied.length > 0 ? { minFrame, items: copied } : null;
  },

  pasteKeyframesAtFrame(project, clipboard, targetFrame, fallbackLayerId = null) {
    if (!project?.layers || !clipboard?.items?.length) return [];
    const baseFrame = Math.max(0, Math.round(targetFrame));
    const pastedRefs = [];
    const seenKeys = new Set();
    for (const item of clipboard.items) {
      const layer = project.layers.find((l) => l.id === item.layerId)
        || (fallbackLayerId ? project.layers.find((l) => l.id === fallbackLayerId) : null);
      if (!layer) continue;
      const f = Math.max(0, baseFrame + Math.round(item.offset || 0));
      this.setKeyframe(layer, item.prop, f, item.value, item.easing, item.bezier);
      const refKey = `${layer.id}|${item.laneKey}|${f}`;
      if (!seenKeys.has(refKey)) {
        seenKeys.add(refKey);
        pastedRefs.push({ layerId: layer.id, laneKey: item.laneKey, frame: f });
      }
    }
    return pastedRefs;
  },

  hasParticleAnimation(layer) {
    if (!layer) return false;
    return Boolean(
      (layer.presetInId && particleSpec(layer.presetInId)) ||
      (layer.presetOutId && particleSpec(layer.presetOutId)) ||
      (layer.presetComboId && particleSpec(layer.presetComboId))
    );
  },

  /**
   * Evaluates deterministic per-frame particles for particle-enabled In/Out/Loop animations.
   * Coordinates returned are in local pixels relative to the layer center (X right, Y down, Z toward viewer).
   */
  evaluateAnimationParticles(layer, frame, projectWidth = 1280, projectHeight = 720, fps = 30, layerW = 320, layerH = 240) {
    if (!layer || !this.hasParticleAnimation(layer)) return [];
    const f = Number(frame);
    const clipStart = Math.round(layer.startFrame ?? 0);
    const clipEnd = Math.max(clipStart + 2, Math.round(layer.endFrame ?? (clipStart + 24)));
    if (!Number.isFinite(f) || f < clipStart || f > clipEnd) return [];

    const safeFps = Math.max(1, Number(fps) || 30);
    const spanW = Math.max(80, Math.min(Math.max(projectWidth, 1280) * 1.15, Number(layerW) || 320));
    const spanH = Math.max(60, Math.min(Math.max(projectHeight, 720) * 1.15, Number(layerH) || 240));
    const radiusBase = Math.max(64, Math.hypot(spanW, spanH) * 0.48);

    const hash01 = (seed) => {
      let x = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
      x ^= x >>> 13;
      x = Math.imul(x, 0xc2b2ae35);
      x ^= x >>> 16;
      return (x >>> 0) / 4294967295;
    };
    const hexToRgb = (hex) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
      if (!m) return [1, 1, 1];
      const n = parseInt(m[1], 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    };

    const emitForPreset = (presetId, cat, u, elapsedSec, outList) => {
      const spec = particleSpec(presetId);
      if (!spec) return;
      const count = Math.min(160, spec.count || 24);
      const pal = spec.palette || ['#ffffff'];
      const aliases = {
        sandAssemble: 'spiralIn', atomAssemble: 'spiralIn', emberAssemble: 'implodeDark',
        sandDissolve: 'shatter', atomScatter: 'burstOut', emberDissolve: 'emberRise',
        atomOrbitForm: 'orbit3d', orbitTwinkle: 'orbit3d', sandWindLoop: 'firefly',
        shatterOut: 'shatter', riseDrift: 'riseUp', fountain: 'riseUp',
      };
      const mode = aliases[spec.mode] || spec.mode;
      const shape = spec.shape || 'spark';
      const glow = spec.glow ?? 0.85;
      const seedBase = String(layer.id || 'l').split('').reduce((acc, ch) => ((acc * 31 + ch.charCodeAt(0)) | 0), 17);

      for (let i = 0; i < count; i++) {
        const s0 = seedBase + i * 131 + (cat === 'in' ? 11 : (cat === 'out' ? 29 : 53));
        const r1 = hash01(s0);
        const r2 = hash01(s0 + 1);
        const r3 = hash01(s0 + 2);
        const r4 = hash01(s0 + 3);
        const colorHex = pal[i % pal.length];
        const colorRgb = hexToRgb(colorHex);

        let x = 0;
        let y = 0;
        let z = 0;
        let size = 10 + r3 * 16;
        let alpha = 0;
        let tilt = r4 * Math.PI * 2;

        if (mode === 'burstOut' || mode === 'shatter') {
          const ang = r1 * Math.PI * 2;
          const speed = 0.55 + r2 * 0.95;
          const easeU = mode === 'burstOut' ? (1 - Math.pow(1 - u, 2.2)) : Math.pow(u, 0.85);
          const dist = (mode === 'burstOut' ? 0.12 : 0.08) * radiusBase + easeU * radiusBase * 1.15 * speed;
          x = Math.cos(ang) * dist;
          y = Math.sin(ang) * dist + (mode === 'shatter' ? easeU * easeU * radiusBase * 0.35 : 0);
          z = (r3 - 0.5) * 140 * easeU;
          size = (mode === 'shatter' ? 11 + r3 * 14 : 8 + r3 * 15) * (1.15 - easeU * 0.45);
          alpha = Math.sin(Math.min(1, u) * Math.PI) * (0.72 + 0.28 * r4);
          tilt += easeU * (r1 > 0.5 ? 4.2 : -4.2);
        } else if (mode === 'riseUp' || mode === 'emberRise') {
          const life = (u * 1.35 + r1 * 0.45) % 1;
          const visFade = u < 0.15 ? (u / 0.15) : (u > 0.8 ? Math.max(0, (1 - u) / 0.2) : 1);
          x = (r2 - 0.5) * spanW * 1.1 + Math.sin(elapsedSec * 3.1 + i) * 16;
          y = spanH * 0.48 - life * spanH * 1.25;
          z = (r3 - 0.5) * 120;
          size = (7 + r4 * 12) * (1 - life * 0.35);
          alpha = Math.sin(life * Math.PI) * visFade * (0.65 + 0.35 * r3);
        } else if (mode === 'spiralIn') {
          const prog = cat === 'out' ? u : (1 - u);
          const baseAng = r1 * Math.PI * 2 + prog * 7.5;
          const dist = Math.max(4, prog * radiusBase * (0.65 + r2 * 0.7));
          x = Math.cos(baseAng) * dist;
          y = Math.sin(baseAng) * dist;
          z = (r3 - 0.5) * 160 * prog;
          size = 8 + r4 * 14 * (0.4 + prog * 0.7);
          alpha = Math.sin(Math.min(1, u) * Math.PI) * (0.75 + 0.25 * r2);
          tilt = baseAng;
        } else if (mode === 'glitchJitter') {
          const step = Math.floor(u * 14 + i);
          const jx = (hash01(s0 + step * 7) - 0.5) * spanW * 1.25;
          const jy = (hash01(s0 + step * 11) - 0.5) * spanH * 1.1;
          x = jx;
          y = jy;
          z = (r3 - 0.5) * 60;
          size = 9 + r4 * 16;
          const blink = hash01(s0 + step * 17) > 0.28 ? 1 : 0.2;
          alpha = blink * Math.sin(Math.min(1, u) * Math.PI) * 0.9;
          tilt = (i % 2 === 0) ? 0 : Math.PI * 0.5;
        } else if (mode === 'trailDiagIn' || mode === 'meteorFall') {
          const dirX = mode === 'trailDiagIn' ? -1 : 1;
          const dirY = mode === 'trailDiagIn' ? -1 : 1;
          const spread = (r1 - 0.5) * 0.65;
          const lag = r2 * 0.55;
          const tShift = Math.max(0, Math.min(1, u - lag * 0.35));
          const progress = mode === 'trailDiagIn' ? (1 - tShift) : tShift;
          x = dirX * progress * Math.max(spanW, projectWidth * 0.36) + spread * 75;
          y = dirY * progress * Math.max(spanH, projectHeight * 0.28) - spread * 55;
          z = (r3 - 0.5) * 90;
          size = (9 + r4 * 14) * (1 - r2 * 0.45);
          alpha = Math.sin(Math.min(1, u) * Math.PI) * (0.7 + 0.3 * r3);
        } else if (mode === 'implodeDark') {
          const inv = 1 - u;
          const ang = r1 * Math.PI * 2 - u * 8.5;
          const dist = Math.max(2, inv * radiusBase * (0.55 + r2 * 0.75));
          x = Math.cos(ang) * dist;
          y = Math.sin(ang) * dist;
          z = -u * 380 + (r3 - 0.5) * 90;
          size = (9 + r4 * 15) * (0.35 + inv * 0.75);
          alpha = Math.sin(Math.min(1, u) * Math.PI) * 0.88;
        } else if (mode === 'orbit3d') {
          const speed = 1.6 + r2 * 1.4;
          const ang = r1 * Math.PI * 2 + elapsedSec * speed;
          const rx = radiusBase * (0.68 + r3 * 0.32);
          const ry = spanH * (0.28 + r4 * 0.22);
          x = Math.cos(ang) * rx;
          y = Math.sin(ang * 0.9) * ry + Math.sin(elapsedSec * 2 + i) * 14;
          z = Math.sin(ang) * rx * 0.55;
          const depthRatio = Math.max(0.45, Math.min(1.25, 0.85 + z / Math.max(120, rx)));
          size = (8 + r3 * 12) * depthRatio;
          alpha = (0.45 + 0.55 * ((z / Math.max(120, rx)) * 0.5 + 0.5)) * (0.75 + 0.25 * Math.sin(elapsedSec * 4 + i));
        } else if (mode === 'aura') {
          const ang = r1 * Math.PI * 2 + elapsedSec * 0.45;
          const rad = radiusBase * (0.58 + r2 * 0.46);
          x = Math.cos(ang) * rad;
          y = Math.sin(ang) * rad * 0.82;
          z = (r3 - 0.5) * 90;
          const twinkle = 0.5 + 0.5 * Math.sin(elapsedSec * (3.2 + r4 * 4.5) + r1 * 12);
          size = (8 + r3 * 13) * (0.65 + twinkle * 0.55);
          alpha = 0.25 + twinkle * 0.72;
          tilt += elapsedSec * (r2 > 0.5 ? 1.4 : -1.4);
        } else if (mode === 'confetti') {
          const fall = ((elapsedSec * (0.42 + r2 * 0.45) + r1) % 1);
          x = (r3 - 0.5) * spanW * 1.4 + Math.sin(elapsedSec * 3.2 + i * 1.7) * 24;
          y = -spanH * 0.72 + fall * spanH * 1.44;
          z = (r4 - 0.5) * 110;
          size = 10 + r2 * 9;
          alpha = Math.sin(fall * Math.PI) * 0.92;
          tilt = elapsedSec * (3.5 + r1 * 4) * (i % 2 === 0 ? 1 : -1);
        } else if (mode === 'ringPulse') {
          const wave = (u + r1 * 0.12) % 1;
          const ang = (i / count) * Math.PI * 2 + r2 * 0.22;
          const dist = radiusBase * (0.28 + wave * 0.92);
          x = Math.cos(ang) * dist;
          y = Math.sin(ang) * dist;
          z = (r3 - 0.5) * 40;
          size = (8 + r4 * 10) * (1.15 - wave * 0.45);
          alpha = (1 - wave) * 0.88;
          tilt = ang;
        } else if (mode === 'strobeBurst') {
          const flash = Math.pow(0.5 + 0.5 * Math.sin(elapsedSec * 9.5 + i * 0.4), 2);
          const ang = r1 * Math.PI * 2 + elapsedSec * 1.5;
          const dist = radiusBase * (0.52 + r2 * 0.52);
          x = Math.cos(ang) * dist;
          y = Math.sin(ang) * dist;
          z = (r3 - 0.5) * 80;
          size = (9 + r4 * 12) * (0.7 + flash * 0.6);
          alpha = 0.18 + flash * 0.8;
        } else if (mode === 'firefly') {
          x = (r1 - 0.5) * spanW * 1.3 + Math.sin(elapsedSec * (1.2 + r2) + i * 2.1) * spanW * 0.22;
          y = (r3 - 0.5) * spanH * 1.2 + Math.cos(elapsedSec * (1.4 + r4) + i * 1.7) * spanH * 0.22;
          z = Math.sin(elapsedSec * 1.1 + i) * 85;
          const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * (2.6 + r2 * 3) + r1 * 10);
          size = (9 + r4 * 12) * (0.75 + pulse * 0.45);
          alpha = 0.25 + pulse * 0.72;
        }

        if (alpha > 0.01 && size > 0.5) {
          outList.push({
            presetId,
            shape,
            glow,
            additive: mode !== 'confetti',
            x,
            y,
            z,
            size,
            alpha: Math.max(0, Math.min(1, alpha)),
            tiltAngle: tilt,
            colorHex,
            colorRgb
          });
        }
      }
    };

    const out = [];
    if (layer.presetInId && particleSpec(layer.presetInId)) {
      const inDur = Math.max(3, Math.round(Number(layer.presetInDurFrames) || 24));
      const inEnd = Math.min(clipEnd, clipStart + inDur);
      if (f >= clipStart && f <= inEnd) {
        const u = Math.max(0, Math.min(1, (f - clipStart) / Math.max(1, inEnd - clipStart)));
        emitForPreset(layer.presetInId, 'in', u, (f - clipStart) / safeFps, out);
      }
    }
    if (layer.presetOutId && particleSpec(layer.presetOutId)) {
      const outDur = Math.max(3, Math.round(Number(layer.presetOutDurFrames) || 24));
      const outStart = Math.max(clipStart, clipEnd - outDur);
      if (f >= outStart && f <= clipEnd) {
        const u = Math.max(0, Math.min(1, (f - outStart) / Math.max(1, clipEnd - outStart)));
        emitForPreset(layer.presetOutId, 'out', u, (f - outStart) / safeFps, out);
      }
    }
    if (layer.presetComboId && particleSpec(layer.presetComboId)) {
      const win = this.getLoopWindow(layer);
      if (f >= win.start && f <= win.end) {
        const cycleF = Math.max(6, Math.round(Number(layer.presetComboDurFrames) || 24));
        const u = ((f - win.start) % cycleF) / cycleF;
        emitForPreset(layer.presetComboId, 'combo', u, (f - win.start) / safeFps, out);
      }
    }
    return out;
  }
};
