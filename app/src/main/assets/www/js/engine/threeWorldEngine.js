import * as THREE from '../../vendor/three/three.module.js';
import { loadGltfModelFromUrl } from './gltfLoader3D.js';
import { MATERIAL_3D_PRESETS, SHAPE_3D_PRIMITIVES } from './timelineEngine.js';

const DEG2RAD = Math.PI / 180;
const MIN_UNBOUNDED_ZOOM = 1e-4;

export const SKYBOX_PRESETS = [
  { id: 'none', label: 'Tanpa Langit', top: '#05070B', horizon: '#0B1220', bottom: '#05070B', stars: false, grid: false },
  { id: 'studio_soft', label: 'Studio Soft', top: '#334155', horizon: '#1e293b', bottom: '#0f172a', stars: false, grid: false },
  { id: 'sunset_horizon', label: 'Senja', top: '#1e1b4b', horizon: '#f97316', bottom: '#27141f', stars: false, grid: false },
  { id: 'night_cosmos', label: 'Cosmos', top: '#020617', horizon: '#0f172a', bottom: '#030712', stars: true, grid: false },
  { id: 'cyber_neon', label: 'Cyber Grid', top: '#090218', horizon: '#4c1d95', bottom: '#050b14', stars: true, grid: true },
  { id: 'aurora_sky', label: 'Aurora', top: '#042f2e', horizon: '#10b981', bottom: '#04121b', stars: true, aurora: true },
  { id: 'daylight_clouds', label: 'Langit Siang', top: '#0284c7', horizon: '#bae6fd', bottom: '#334155', clouds: true }
];

// Pooled scratch objects for zero-GC matrix computation in 60fps loops
const _perspCam = new THREE.PerspectiveCamera(45, 1, 10, 180000);
const _orthoCam = new THREE.OrthographicCamera(-640, 640, 360, -360, -5000, 5000);
const _tmpMatA = new THREE.Matrix4();
const _tmpMatB = new THREE.Matrix4();
const _tmpMatC = new THREE.Matrix4();
const _tmpVec3 = new THREE.Vector3();
const _tmpVec4 = new THREE.Vector4();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

function canUseDomWebGL() {
  return typeof document !== 'undefined' && typeof WebGLRenderingContext !== 'undefined';
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function signedArea(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

function simplifyClosedLoop(pts, eps = 1.1) {
  if (pts.length <= 4) return pts;
  const sqEps = eps * eps;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [s, e] = stack.pop();
    if (e - s <= 1) continue;
    const ax = pts[s].x, ay = pts[s].y;
    const bx = pts[e].x, by = pts[e].y;
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let maxD = 0;
    let maxI = -1;
    for (let i = s + 1; i < e; i++) {
      const px = pts[i].x - ax;
      const py = pts[i].y - ay;
      let d2;
      if (lenSq < 1e-6) {
        d2 = px * px + py * py;
      } else {
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
        const rx = px - t * dx;
        const ry = py - t * dy;
        d2 = rx * rx + ry * ry;
      }
      if (d2 > maxD) {
        maxD = d2;
        maxI = i;
      }
    }
    if (maxI >= 0 && maxD > sqEps) {
      keep[maxI] = 1;
      stack.push([s, maxI], [maxI, e]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

/**
 * Extracts nested outer & hole contours from an alpha mask (Uint8Array of size w*h) using Marching Squares.
 * Coordinates are returned in Three.js Shape space centered at (0, 0), scaled to pixel coordinates [-w/2..w/2, -h/2..h/2].
 */
export function extractContoursFromBinaryMask(alphaGrid, w, h, threshold = 96) {
  if (!alphaGrid || w < 2 || h < 2) return [];
  const pw = w + 2;
  const ph = h + 2;
  const bin = new Uint8Array(pw * ph);
  for (let y = 0; y < h; y++) {
    const srcOff = y * w;
    const dstOff = (y + 1) * pw + 1;
    for (let x = 0; x < w; x++) {
      if (alphaGrid[srcOff + x] >= threshold) bin[dstOff + x] = 1;
    }
  }

  // Marching squares edges indexed by quantized endpoint key
  const edgesByStart = new Map();
  const keyOf = (x, y) => `${Math.round(x * 2)}:${Math.round(y * 2)}`;
  const addEdge = (x0, y0, x1, y1) => {
    const k0 = keyOf(x0, y0);
    const k1 = keyOf(x1, y1);
    if (k0 === k1) return;
    let list = edgesByStart.get(k0);
    if (!list) {
      list = [];
      edgesByStart.set(k0, list);
    }
    list.push({ x0, y0, x1, y1, k0, k1, used: false });
  };

  for (let y = 0; y < ph - 1; y++) {
    for (let x = 0; x < pw - 1; x++) {
      const tl = bin[y * pw + x];
      const tr = bin[y * pw + (x + 1)];
      const br = bin[(y + 1) * pw + (x + 1)];
      const bl = bin[(y + 1) * pw + x];
      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (code === 0 || code === 15) continue;

      // Edge midpoints relative to unpadded image (subtract 1 from padded coords)
      const cx = x - 1;
      const cy = y - 1;
      const top = [cx + 0.5, cy];
      const right = [cx + 1, cy + 0.5];
      const bottom = [cx + 0.5, cy + 1];
      const left = [cx, cy + 0.5];

      switch (code) {
        case 1: addEdge(left[0], left[1], bottom[0], bottom[1]); break;
        case 2: addEdge(bottom[0], bottom[1], right[0], right[1]); break;
        case 3: addEdge(left[0], left[1], right[0], right[1]); break;
        case 4: addEdge(right[0], right[1], top[0], top[1]); break;
        case 5:
          addEdge(left[0], left[1], top[0], top[1]);
          addEdge(right[0], right[1], bottom[0], bottom[1]);
          break;
        case 6: addEdge(bottom[0], bottom[1], top[0], top[1]); break;
        case 7: addEdge(left[0], left[1], top[0], top[1]); break;
        case 8: addEdge(top[0], top[1], left[0], left[1]); break;
        case 9: addEdge(top[0], top[1], bottom[0], bottom[1]); break;
        case 10:
          addEdge(bottom[0], bottom[1], left[0], left[1]);
          addEdge(top[0], top[1], right[0], right[1]);
          break;
        case 11: addEdge(top[0], top[1], right[0], right[1]); break;
        case 12: addEdge(right[0], right[1], left[0], left[1]); break;
        case 13: addEdge(right[0], right[1], bottom[0], bottom[1]); break;
        case 14: addEdge(bottom[0], bottom[1], left[0], left[1]); break;
      }
    }
  }

  const loops = [];
  for (const [, edgeList] of edgesByStart) {
    for (const startEdge of edgeList) {
      if (startEdge.used) continue;
      startEdge.used = true;
      const loop = [{ x: startEdge.x0, y: startEdge.y0 }, { x: startEdge.x1, y: startEdge.y1 }];
      let curKey = startEdge.k1;
      const startKey = startEdge.k0;
      let guard = 0;
      while (curKey !== startKey && guard++ < 40000) {
        const nextList = edgesByStart.get(curKey);
        if (!nextList) break;
        const next = nextList.find((e) => !e.used);
        if (!next) break;
        next.used = true;
        loop.push({ x: next.x1, y: next.y1 });
        curKey = next.k1;
      }
      if (loop.length >= 4 && curKey === startKey) {
        loop.pop();
        const simp = simplifyClosedLoop(loop, 0.95);
        if (simp.length >= 3) {
          // Convert to centered Y-up Three.js Shape coords
          const mapped = simp.map((p) => ({
            x: p.x - w * 0.5,
            y: -(p.y - h * 0.5)
          }));
          const area = signedArea(mapped);
          if (Math.abs(area) >= 4) {
            loops.push({ pts: mapped, area, absArea: Math.abs(area), parentIdx: -1, depth: 0 });
          }
        }
      }
    }
  }

  if (loops.length === 0) return [];
  // Sort largest area first so containment parent lookup picks immediate enclosing loop
  loops.sort((a, b) => b.absArea - a.absArea);
  for (let i = 0; i < loops.length; i++) {
    const testPt = loops[i].pts[0];
    let depth = 0;
    let parentIdx = -1;
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(testPt.x, testPt.y, loops[j].pts)) {
        depth++;
        if (parentIdx < 0) parentIdx = j;
      }
    }
    loops[i].depth = depth;
    loops[i].parentIdx = parentIdx;
  }

  const outerShapes = [];
  const shapeByLoopIdx = new Map();
  for (let i = 0; i < loops.length; i++) {
    if (loops[i].depth % 2 === 0) {
      const pts = loops[i].pts;
      if (signedArea(pts) < 0) pts.reverse();
      const entry = { outer: pts, holes: [] };
      outerShapes.push(entry);
      shapeByLoopIdx.set(i, entry);
    }
  }
  for (let i = 0; i < loops.length; i++) {
    if (loops[i].depth % 2 === 1 && loops[i].parentIdx >= 0) {
      const parentShape = shapeByLoopIdx.get(loops[i].parentIdx);
      if (parentShape) {
        const pts = loops[i].pts;
        if (signedArea(pts) > 0) pts.reverse();
        parentShape.holes.push(pts);
      }
    }
  }
  return outerShapes;
}

export class ThreeWorldEngine {
  constructor() {
    this.THREE = THREE;
    this._initialized = false;
    this._webglAvailable = null;
    this.renderer = null;
    this.canvas = null;
    this.scene = null;
    this.camera = new THREE.PerspectiveCamera(45, 1, 10, 180000);
    this.camera.matrixAutoUpdate = false;

    this._renderCamGroup = null;
    this._renderCamFrustumLine = null;
    this._renderCamFrustumGeom = null;
    this._renderCamFrustumPos = null;
    this._renderCamUnitScale = 0;

    this._gridLine = null;
    this._gridGeom = null;
    this._gridPosArr = null;
    this._gridColArr = null;
    this._gridMaxLines = 360;

    this._axesLine = null;
    this._axesGeom = null;
    this._axesPosArr = new Float32Array(12);

    this._lightGizmoGroup = null;
    this._lightGizmoPool = [];

    // Dedicated PBR / Shadow / Environment / Skybox / GLTF Content Renderer
    this._contentInitialized = false;
    this.contentRenderer = null;
    this.contentCanvas = null;
    this.contentScene = null;
    this.contentCamera = new THREE.PerspectiveCamera(45, 1, 10, 180000);
    this.contentCamera.matrixAutoUpdate = false;
    this._mirrorCamera = new THREE.PerspectiveCamera(45, 1, 10, 180000);
    this._mirrorCamera.matrixAutoUpdate = false;
    this._mirrorRT = null;
    this._studioEnvMap = null;

    this._skyMesh = null;
    this._skyPresetTok = '';
    this._floorGroup = null;
    this._floorMirrorMesh = null;
    this._floorMirrorMat = null;
    this._floorShadowPlane = null;
    this._floorGridHelper = null;

    this._worldAmbientLight = null;
    this._worldDefaultKeyLight = null;
    this._worldLightsGroup = null;
    this._worldContentGroup = null;
    this._worldParticlesGroup = null;

    this._threeLightsPool = [];
    this._shapeGeoCache = new Map();
    this._textExtrudeCache = new Map();
    this._layerTexCache = new Map();
    this._layerMeshCache = new Map();
    this._modelUrlRecords = new Map();
    this._modelLayerInstances = new Map();
    this._particleSpriteCache = new Map();
    this._particleNodePool = [];
    this.onAssetLoaded = null;
  }

  /**
   * Computes camera projection, view, and projection*view column-major Float32Array(16)
   * using Three.js PerspectiveCamera / OrthographicCamera and Matrix4 composition.
   */
  computeCameraMatrices(project, cam, flat2D = false, isSceneView = false) {
    const fovDeg = 45;
    const fovRad = fovDeg * DEG2RAD;
    const pw = Math.max(1, Number(project?.width) || 1280);
    const ph = Math.max(1, Number(project?.height) || 720);
    const aspect = pw / ph;
    const camDist = (ph / 2) / Math.tan(fovRad / 2);
    const effZoom = Math.max(MIN_UNBOUNDED_ZOOM, Number(cam?.zoom) || 1);
    const eyeDist = isSceneView ? (camDist / effZoom) : camDist;
    const farPlane = Math.max(
      eyeDist * 30,
      (camDist * 80) / Math.min(1, effZoom),
      (camDist + Math.abs(cam?.z || 0)) * 20 + 60000,
      180000
    );
    const nearPlane = isSceneView
      ? Math.max(8, Math.min(camDist, eyeDist) * 0.025)
      : Math.max(12, camDist * 0.035);

    if (flat2D) {
      _orthoCam.left = -pw / 2;
      _orthoCam.right = pw / 2;
      _orthoCam.top = ph / 2;
      _orthoCam.bottom = -ph / 2;
      _orthoCam.near = -5000;
      _orthoCam.far = 5000;
      _orthoCam.updateProjectionMatrix();
    } else {
      _perspCam.fov = fovDeg;
      _perspCam.aspect = aspect;
      _perspCam.near = nearPlane;
      _perspCam.far = farPlane;
      _perspCam.updateProjectionMatrix();
    }

    const projSrc = flat2D ? _orthoCam.projectionMatrix.elements : _perspCam.projectionMatrix.elements;
    const projMat = new Float32Array(projSrc);
    if (!flat2D && cam?.enabled && !isSceneView && Math.abs(effZoom - 1) > 1e-6) {
      projMat[0] *= effZoom;
      projMat[5] *= effZoom;
    }

    _tmpMatA.identity();
    if (!flat2D) {
      _tmpMatB.makeTranslation(0, 0, -eyeDist);
      _tmpMatA.multiply(_tmpMatB);
    }
    if (cam?.enabled) {
      if (flat2D && Math.abs(effZoom - 1) > 1e-6) {
        _tmpMatB.makeScale(effZoom, effZoom, 1);
        _tmpMatA.multiply(_tmpMatB);
      }
      _tmpMatB.makeRotationAxis(_axisZ, (-(cam.rotZ || 0)) * DEG2RAD);
      _tmpMatA.multiply(_tmpMatB);
      _tmpMatB.makeRotationAxis(_axisX, (cam.rotX || 0) * DEG2RAD);
      _tmpMatA.multiply(_tmpMatB);
      _tmpMatB.makeRotationAxis(_axisY, (cam.rotY || 0) * DEG2RAD);
      _tmpMatA.multiply(_tmpMatB);
      _tmpMatB.makeTranslation(-(cam.x || 0), cam.y || 0, -(cam.z || 0));
      _tmpMatA.multiply(_tmpMatB);
    }

    const viewMat = new Float32Array(_tmpMatA.elements);
    _tmpMatB.fromArray(projMat);
    _tmpMatB.multiply(_tmpMatA);
    const pvMat = new Float32Array(_tmpMatB.elements);

    return {
      fovRad,
      camDist,
      eyeDist,
      nearPlane,
      farPlane,
      isSceneView,
      projMat,
      viewMat,
      pvMat,
      cam
    };
  }

  /**
   * Computes Render Camera's world transform Matrix4 via Three.js.
   */
  buildRenderCamWorldMatrix(rc) {
    const out = new THREE.Matrix4().identity();
    const m = new THREE.Matrix4();
    out.multiply(m.makeTranslation(rc.x || 0, -(rc.y || 0), rc.z || 0));
    out.multiply(m.makeRotationAxis(_axisY, (-(rc.rotY || 0)) * DEG2RAD));
    out.multiply(m.makeRotationAxis(_axisX, (-(rc.rotX || 0)) * DEG2RAD));
    out.multiply(m.makeRotationAxis(_axisZ, (rc.rotZ || 0) * DEG2RAD));
    return new Float32Array(out.elements);
  }

  /**
   * Builds a column-major 4x4 layer model matrix via Three.js Matrix4.
   */
  buildLayerModelMatrix(tf, parentTf = null, use3D = true, trState = null, w = 1, h = 1, extrudeDepth = 0) {
    const mat = new THREE.Matrix4().identity();
    const tmp = new THREE.Matrix4();
    const dx = trState?.dx || 0;
    const dy = trState?.dy || 0;
    const rotDelta = trState?.rotDelta || 0;
    const scaleMul = trState?.scaleMul ?? 1;

    if (parentTf) {
      mat.multiply(tmp.makeTranslation(parentTf.x || 0, -(parentTf.y || 0), use3D ? (parentTf.z || 0) : 0));
      mat.multiply(tmp.makeRotationAxis(_axisZ, (-(parentTf.rotation || 0)) * DEG2RAD));
      if (use3D) {
        mat.multiply(tmp.makeRotationAxis(_axisX, (parentTf.rotX || 0) * DEG2RAD));
        mat.multiply(tmp.makeRotationAxis(_axisY, (parentTf.rotY || 0) * DEG2RAD));
      }
      const childHasRot = Math.abs((tf.rotation || 0) + rotDelta) > 0.05 ||
        Math.abs(tf.rotX || 0) > 0.05 ||
        Math.abs(tf.rotY || 0) > 0.05;
      const pIso = ((parentTf.scaleX ?? 1) + (parentTf.scaleY ?? 1)) * 0.5;
      const effPSX = (use3D && childHasRot && Math.abs((parentTf.scaleX ?? 1) - (parentTf.scaleY ?? 1)) > 0.01) ? pIso : (parentTf.scaleX ?? 1);
      const effPSY = (use3D && childHasRot && Math.abs((parentTf.scaleX ?? 1) - (parentTf.scaleY ?? 1)) > 0.01) ? pIso : (parentTf.scaleY ?? 1);
      mat.multiply(tmp.makeScale(effPSX, effPSY, parentTf.scaleZ ?? 1));
    }

    mat.multiply(tmp.makeTranslation((tf.x || 0) + dx, -((tf.y || 0) + dy), use3D ? (tf.z || 0) : 0));
    mat.multiply(tmp.makeRotationAxis(_axisZ, (-((tf.rotation || 0) + rotDelta)) * DEG2RAD));
    if (use3D) {
      mat.multiply(tmp.makeRotationAxis(_axisX, (tf.rotX || 0) * DEG2RAD));
      mat.multiply(tmp.makeRotationAxis(_axisY, (tf.rotY || 0) * DEG2RAD));
    }
    const sz = extrudeDepth > 0.5 ? 1 : (tf.scaleZ ?? 1);
    mat.multiply(tmp.makeScale((tf.scaleX ?? 1) * scaleMul, (tf.scaleY ?? 1) * scaleMul, sz));
    mat.multiply(tmp.makeTranslation(-(tf.anchorX || 0), tf.anchorY || 0, 0));
    if (w !== 1 || h !== 1 || extrudeDepth > 0.5) {
      mat.multiply(tmp.makeScale(w, h, extrudeDepth > 0.5 ? extrudeDepth : 1));
    }
    return new Float32Array(mat.elements);
  }

  /**
   * Builds a Three.js world-space Matrix4 matching pixel-unit objects (keeps scaleZ intact).
   */
  buildObject3DMatrixInto(outMat, tf, parentTf = null, use3D = true, trState = null, flipX = false, flipY = false, unitScale = 1) {
    const tmp = _tmpMatB;
    outMat.identity();
    const dx = trState?.dx || 0;
    const dy = trState?.dy || 0;
    const rotDelta = trState?.rotDelta || 0;
    const scaleMul = trState?.scaleMul ?? 1;

    if (parentTf) {
      outMat.multiply(tmp.makeTranslation(parentTf.x || 0, -(parentTf.y || 0), use3D ? (parentTf.z || 0) : 0));
      outMat.multiply(tmp.makeRotationAxis(_axisZ, (-(parentTf.rotation || 0)) * DEG2RAD));
      if (use3D) {
        outMat.multiply(tmp.makeRotationAxis(_axisX, (parentTf.rotX || 0) * DEG2RAD));
        outMat.multiply(tmp.makeRotationAxis(_axisY, (parentTf.rotY || 0) * DEG2RAD));
      }
      outMat.multiply(tmp.makeScale(parentTf.scaleX ?? 1, parentTf.scaleY ?? 1, parentTf.scaleZ ?? 1));
    }

    outMat.multiply(tmp.makeTranslation((tf.x || 0) + dx, -((tf.y || 0) + dy), use3D ? (tf.z || 0) : 0));
    outMat.multiply(tmp.makeRotationAxis(_axisZ, (-((tf.rotation || 0) + rotDelta)) * DEG2RAD));
    if (use3D) {
      outMat.multiply(tmp.makeRotationAxis(_axisX, (tf.rotX || 0) * DEG2RAD));
      outMat.multiply(tmp.makeRotationAxis(_axisY, (tf.rotY || 0) * DEG2RAD));
    }
    const sx = (tf.scaleX ?? 1) * scaleMul * (flipX ? -1 : 1) * unitScale;
    const sy = (tf.scaleY ?? 1) * scaleMul * (flipY ? -1 : 1) * unitScale;
    const sz = (tf.scaleZ ?? 1) * unitScale;
    outMat.multiply(tmp.makeScale(sx, sy, sz));
    outMat.multiply(tmp.makeTranslation(-(tf.anchorX || 0), tf.anchorY || 0, 0));
    return outMat;
  }

  projectWorldPoint(pvMat, x, y, z, ow, oh) {
    _tmpVec4.set(x, y, z, 1);
    _tmpMatA.fromArray(pvMat);
    _tmpVec4.applyMatrix4(_tmpMatA);
    if (!Number.isFinite(_tmpVec4.w) || _tmpVec4.w <= 1e-3) return null;
    const ndcX = _tmpVec4.x / _tmpVec4.w;
    const ndcY = _tmpVec4.y / _tmpVec4.w;
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return null;
    return {
      x: (ndcX * 0.5 + 0.5) * ow,
      y: (0.5 - ndcY * 0.5) * oh,
      w: _tmpVec4.w
    };
  }

  hasWebGL() {
    if (this._webglAvailable !== null) return this._webglAvailable;
    if (!canUseDomWebGL()) {
      this._webglAvailable = false;
      return false;
    }
    return this._ensureRenderer();
  }

  _ensureRenderer() {
    if (this._initialized) return Boolean(this.renderer);
    this._initialized = true;
    if (!canUseDomWebGL()) {
      this._webglAvailable = false;
      return false;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
        stencil: false,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.sortObjects = true;

      const scene = new THREE.Scene();

      const ambient = new THREE.AmbientLight(0xdbeafe, 0.9);
      scene.add(ambient);
      const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
      keyLight.position.set(1.2, 2.0, 1.8).normalize();
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0xfbbf24, 0.55);
      rimLight.position.set(-1.5, 0.6, -1.2).normalize();
      scene.add(rimLight);

      const maxFloats = this._gridMaxLines * 2 * 3;
      this._gridPosArr = new Float32Array(maxFloats);
      this._gridColArr = new Float32Array(maxFloats);
      const gridGeom = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(this._gridPosArr, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      const colAttr = new THREE.BufferAttribute(this._gridColArr, 3);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      gridGeom.setAttribute('position', posAttr);
      gridGeom.setAttribute('color', colAttr);
      gridGeom.setDrawRange(0, 0);
      const gridMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.45,
        depthWrite: false
      });
      const gridLine = new THREE.LineSegments(gridGeom, gridMat);
      gridLine.frustumCulled = false;
      gridLine.renderOrder = 2;
      scene.add(gridLine);
      this._gridGeom = gridGeom;
      this._gridLine = gridLine;

      const occluderGroup = new THREE.Group();
      occluderGroup.renderOrder = -10;
      scene.add(occluderGroup);
      this._occluderGroup = occluderGroup;
      this._occluderGeo = new THREE.PlaneGeometry(1, 1);
      this._occluderMat = new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: true,
        depthTest: true,
        side: THREE.DoubleSide
      });
      this._occluderPool = [];

      const axesGeom = new THREE.BufferGeometry();
      const axesPosAttr = new THREE.BufferAttribute(this._axesPosArr, 3);
      axesPosAttr.setUsage(THREE.DynamicDrawUsage);
      const axesColors = new Float32Array([
        1.0, 0.32, 0.32, 1.0, 0.32, 0.32,
        0.31, 0.545, 1.0, 0.31, 0.545, 1.0
      ]);
      axesGeom.setAttribute('position', axesPosAttr);
      axesGeom.setAttribute('color', new THREE.BufferAttribute(axesColors, 3));
      const axesMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false
      });
      const axesLine = new THREE.LineSegments(axesGeom, axesMat);
      axesLine.frustumCulled = false;
      axesLine.renderOrder = 3;
      scene.add(axesLine);
      this._axesGeom = axesGeom;
      this._axesLine = axesLine;

      this._lightGizmoGroup = new THREE.Group();
      scene.add(this._lightGizmoGroup);

      this.canvas = canvas;
      this.renderer = renderer;
      this.scene = scene;
      this._webglAvailable = true;
      return true;
    } catch {
      this.renderer = null;
      this.scene = null;
      this._webglAvailable = false;
      return false;
    }
  }

  _ensureContentRenderer() {
    if (this._contentInitialized) return Boolean(this.contentRenderer);
    this._contentInitialized = true;
    if (!canUseDomWebGL()) return false;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
        stencil: false,
        preserveDrawingBuffer: true
      });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(1);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.sortObjects = true;

      const scene = new THREE.Scene();

      // Studio PMREM reflection map so metal/gold/glass PBR materials gleam cleanly
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x162033);
        const softTop = new THREE.Mesh(
          new THREE.PlaneGeometry(24, 24),
          new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
        );
        softTop.position.set(0, 14, 0);
        softTop.rotation.x = Math.PI / 2;
        envScene.add(softTop);
        const warmSide = new THREE.Mesh(
          new THREE.PlaneGeometry(16, 12),
          new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide })
        );
        warmSide.position.set(16, 4, 8);
        warmSide.lookAt(0, 0, 0);
        envScene.add(warmSide);
        const coolSide = new THREE.Mesh(
          new THREE.PlaneGeometry(16, 12),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
        );
        coolSide.position.set(-16, 5, -6);
        coolSide.lookAt(0, 0, 0);
        envScene.add(coolSide);
        const rt = pmrem.fromScene(envScene, 0.04);
        this._studioEnvMap = rt.texture;
        scene.environment = this._studioEnvMap;
        pmrem.dispose();
        softTop.geometry.dispose(); softTop.material.dispose();
        warmSide.geometry.dispose(); warmSide.material.dispose();
        coolSide.geometry.dispose(); coolSide.material.dispose();
      } catch {}

      this._worldAmbientLight = new THREE.AmbientLight(0xdbeafe, 0.72);
      scene.add(this._worldAmbientLight);

      this._worldDefaultKeyLight = new THREE.DirectionalLight(0xffffff, 1.05);
      this._worldDefaultKeyLight.position.set(420, 620, 740);
      this._worldDefaultKeyLight.castShadow = true;
      this._worldDefaultKeyLight.shadow.mapSize.set(1024, 1024);
      this._worldDefaultKeyLight.shadow.camera.left = -950;
      this._worldDefaultKeyLight.shadow.camera.right = 950;
      this._worldDefaultKeyLight.shadow.camera.top = 950;
      this._worldDefaultKeyLight.shadow.camera.bottom = -950;
      this._worldDefaultKeyLight.shadow.camera.near = 60;
      this._worldDefaultKeyLight.shadow.camera.far = 3600;
      this._worldDefaultKeyLight.shadow.bias = -0.0005;
      scene.add(this._worldDefaultKeyLight);

      this._worldLightsGroup = new THREE.Group();
      scene.add(this._worldLightsGroup);

      this._worldContentGroup = new THREE.Group();
      scene.add(this._worldContentGroup);

      this._worldParticlesGroup = new THREE.Group();
      scene.add(this._worldParticlesGroup);

      this.contentCanvas = canvas;
      this.contentRenderer = renderer;
      this.contentScene = scene;
      return true;
    } catch {
      this.contentRenderer = null;
      this.contentScene = null;
      return false;
    }
  }

  _ensureRenderCamRig(camDist) {
    if (!this.scene) return null;
    const u = Math.max(54, Math.min(180, camDist * 0.115));
    if (this._renderCamGroup && Math.abs(this._renderCamUnitScale - u) < 0.5) {
      return this._renderCamGroup;
    }
    if (this._renderCamGroup) {
      this.scene.remove(this._renderCamGroup);
      this._renderCamGroup.traverse((obj) => {
        try { obj.geometry?.dispose?.(); } catch {}
        try {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
          else obj.material?.dispose?.();
        } catch {}
      });
      this._renderCamGroup = null;
    }

    const group = new THREE.Group();
    group.matrixAutoUpdate = false;

    const bw = u * 0.64;
    const bh = u * 0.44;
    const zBack = camDist + u * 1.48;
    const zFront = camDist + u * 0.24;
    const bodyDepth = zBack - zFront;
    const bodyCenterZ = (zBack + zFront) * 0.5;
    const lw = u * 0.30;
    const lh = u * 0.22;
    const zPrism = camDist - u * 0.52;
    const pw = u * 0.82;
    const ph = u * 0.50;

    const bodyGeom = new THREE.BoxGeometry(bw * 2, bh * 2, bodyDepth);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x243044, roughness: 0.45, metalness: 0.35 });
    const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
    bodyMesh.position.set(0, 0, bodyCenterZ);
    group.add(bodyMesh);

    const bodyEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeom),
      new THREE.LineBasicMaterial({ color: 0xffc107, transparent: true, opacity: 0.92 })
    );
    bodyEdges.position.copy(bodyMesh.position);
    group.add(bodyEdges);

    const lcdGeom = new THREE.PlaneGeometry(bw * 1.04, bh * 0.94);
    const lcdMat = new THREE.MeshBasicMaterial({ color: 0x0e7490, side: THREE.FrontSide });
    const lcdMesh = new THREE.Mesh(lcdGeom, lcdMat);
    lcdMesh.position.set(-bw * 0.1, -bh * 0.05, zBack + 0.8);
    group.add(lcdMesh);

    const recGeom = new THREE.SphereGeometry(Math.max(3, u * 0.06), 10, 10);
    const recMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const recMesh = new THREE.Mesh(recGeom, recMat);
    recMesh.position.set(bw * 0.68, bh * 0.58, zBack + 1.2);
    group.add(recMesh);

    const evfGeom = new THREE.BoxGeometry(u * 0.42, u * 0.24, u * 0.44);
    const evfMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.25 });
    const evfMesh = new THREE.Mesh(evfGeom, evfMat);
    evfMesh.position.set(0, bh + u * 0.12, zFront + u * 0.30);
    group.add(evfMesh);

    const evfEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(evfGeom),
      new THREE.LineBasicMaterial({ color: 0xffeda0, transparent: true, opacity: 0.95 })
    );
    evfEdges.position.copy(evfMesh.position);
    group.add(evfEdges);

    const hoodVerts = new Float32Array([
      -lw, lh, zFront,  lw, lh, zFront,  pw, ph, zPrism,
      -lw, lh, zFront,  pw, ph, zPrism,  -pw, ph, zPrism,
      lw, lh, zFront,  lw, -lh, zFront,  pw, -ph, zPrism,
      lw, lh, zFront,  pw, -ph, zPrism,  pw, ph, zPrism,
      lw, -lh, zFront,  -lw, -lh, zFront,  -pw, -ph, zPrism,
      lw, -lh, zFront,  -pw, -ph, zPrism,  pw, -ph, zPrism,
      -lw, -lh, zFront,  -lw, lh, zFront,  -pw, ph, zPrism,
      -lw, -lh, zFront,  -pw, ph, zPrism,  -pw, -ph, zPrism
    ]);
    const hoodGeom = new THREE.BufferGeometry();
    hoodGeom.setAttribute('position', new THREE.BufferAttribute(hoodVerts, 3));
    hoodGeom.computeVertexNormals();
    const hoodMesh = new THREE.Mesh(
      hoodGeom,
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.45, side: THREE.DoubleSide })
    );
    group.add(hoodMesh);

    const hoodEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(hoodGeom, 25),
      new THREE.LineBasicMaterial({ color: 0xffc107, transparent: true, opacity: 0.88 })
    );
    group.add(hoodEdges);

    const glassGeom = new THREE.CircleGeometry(pw * 0.44, 24);
    const glassMesh = new THREE.Mesh(
      glassGeom,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    glassMesh.position.set(0, 0, zPrism - 0.8);
    group.add(glassMesh);

    const frustumPos = new Float32Array(8 * 2 * 3);
    const frustumGeom = new THREE.BufferGeometry();
    const fAttr = new THREE.BufferAttribute(frustumPos, 3);
    fAttr.setUsage(THREE.DynamicDrawUsage);
    frustumGeom.setAttribute('position', fAttr);
    const frustumLine = new THREE.LineSegments(
      frustumGeom,
      new THREE.LineBasicMaterial({ color: 0xffc107, transparent: true, opacity: 0.72 })
    );
    frustumLine.frustumCulled = false;
    group.add(frustumLine);

    this.scene.add(group);
    this._renderCamGroup = group;
    this._renderCamFrustumLine = frustumLine;
    this._renderCamFrustumGeom = frustumGeom;
    this._renderCamFrustumPos = frustumPos;
    this._renderCamUnitScale = u;
    this._renderCamRefDist = camDist;
    this._renderCamHoodCorners = [
      [-pw, ph, zPrism],
      [pw, ph, zPrism],
      [pw, -ph, zPrism],
      [-pw, -ph, zPrism]
    ];
    return group;
  }

  _syncOverlayLightGizmos(activeLights) {
    if (!this._lightGizmoGroup) return;
    const items = Array.isArray(activeLights) ? activeLights : [];
    for (let i = 0; i < this._lightGizmoPool.length; i++) {
      this._lightGizmoPool[i].group.visible = false;
    }
    for (let i = 0; i < items.length; i++) {
      const l = items[i];
      let slot = this._lightGizmoPool[i];
      if (!slot) {
        const g = new THREE.Group();
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(20, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xfacc15 })
        );
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(30, 2.5, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 })
        );
        const conePos = new Float32Array(12 * 3);
        const coneGeom = new THREE.BufferGeometry();
        const attr = new THREE.BufferAttribute(conePos, 3);
        attr.setUsage(THREE.DynamicDrawUsage);
        coneGeom.setAttribute('position', attr);
        const coneLine = new THREE.LineSegments(
          coneGeom,
          new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.78 })
        );
        coneLine.frustumCulled = false;
        g.add(bulb);
        g.add(ring);
        g.add(coneLine);
        this._lightGizmoGroup.add(g);
        slot = { group: g, bulb, ring, coneLine, coneGeom, conePos };
        this._lightGizmoPool.push(slot);
      }
      slot.group.visible = true;
      const col = new THREE.Color(l.color || '#FACC15');
      slot.bulb.material.color.copy(col);
      slot.ring.material.color.copy(col);
      slot.coneLine.material.color.copy(col);
      slot.bulb.position.set(l.x, -l.y, l.z);
      slot.ring.position.set(l.x, -l.y, l.z);

      const cp = slot.conePos;
      const tx = l.targetX || 0;
      const ty = -(l.targetY || 0);
      const tz = l.targetZ || 0;
      if (l.lightType === 'point') {
        const r = 72;
        const dirs = [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]];
        for (let d = 0; d < 6; d++) {
          cp[d * 6] = l.x; cp[d * 6 + 1] = -l.y; cp[d * 6 + 2] = l.z;
          cp[d * 6 + 3] = l.x + dirs[d][0];
          cp[d * 6 + 4] = -l.y + dirs[d][1];
          cp[d * 6 + 5] = l.z + dirs[d][2];
        }
      } else {
        const dx = tx - l.x;
        const dy = ty - (-l.y);
        const dz = tz - l.z;
        const len = Math.max(40, Math.min(340, Math.hypot(dx, dy, dz) || 180));
        const forward = _tmpVec3.set(dx, dy, dz).normalize();
        const upRef = Math.abs(forward.y) > 0.9 ? _axisX : _axisY;
        const right = new THREE.Vector3().crossVectors(forward, upRef).normalize();
        const up = new THREE.Vector3().crossVectors(right, forward).normalize();
        const spread = l.lightType === 'directional'
          ? 45
          : Math.tan(((l.angle || 38) * 0.5) * DEG2RAD) * len;
        const endC = [l.x + forward.x * len, -l.y + forward.y * len, l.z + forward.z * len];
        // Center aim ray + 4 cone edges
        cp[0] = l.x; cp[1] = -l.y; cp[2] = l.z;
        cp[3] = endC[0]; cp[4] = endC[1]; cp[5] = endC[2];
        const offsets = [
          [right.x * spread, right.y * spread, right.z * spread],
          [-right.x * spread, -right.y * spread, -right.z * spread],
          [up.x * spread, up.y * spread, up.z * spread],
          [-up.x * spread, -up.y * spread, -up.z * spread]
        ];
        for (let k = 0; k < 4; k++) {
          const base = (k + 1) * 6;
          cp[base] = l.x; cp[base + 1] = -l.y; cp[base + 2] = l.z;
          cp[base + 3] = endC[0] + offsets[k][0];
          cp[base + 4] = endC[1] + offsets[k][1];
          cp[base + 5] = endC[2] + offsets[k][2];
        }
        cp[30] = l.x; cp[31] = -l.y; cp[32] = l.z;
        cp[33] = l.x; cp[34] = -l.y; cp[35] = l.z;
      }
      slot.coneGeom.attributes.position.needsUpdate = true;
    }
  }

  /**
   * Renders world-anchored grid, Red X / Blue Z floor axes, light gizmos, and hardware depth-buffered 3D Render Camera rig
   * directly into the Three.js WebGL context and composites onto the overlay 2D canvas.
   */
  _syncOverlayOccluders(occluders) {
    const grp = this._occluderGroup;
    if (!grp || !this._occluderGeo || !this._occluderMat) return;
    const list = Array.isArray(occluders) ? occluders : [];
    const pool = this._occluderPool || (this._occluderPool = []);
    let used = 0;
    for (let i = 0; i < list.length; i++) {
      const oc = list[i];
      if (!oc || !(oc.w > 0) || !(oc.h > 0)) continue;
      let mesh = pool[used];
      if (!mesh) {
        mesh = new THREE.Mesh(this._occluderGeo, this._occluderMat);
        mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = -10;
        pool.push(mesh);
        grp.add(mesh);
      }
      this.buildObject3DMatrixInto(mesh.matrix, oc.tf, oc.parentTf, true, oc.trState, oc.flipX, oc.flipY, 1);
      mesh.matrix.scale(_tmpVec3.set(oc.w, oc.h, 1));
      mesh.matrixWorldNeedsUpdate = true;
      mesh.visible = true;
      used++;
    }
    for (let i = used; i < pool.length; i++) {
      pool[i].visible = false;
    }
  }

  renderSceneWorldToOverlay(octx, project, mats, renderCamPose, ow, oh, isSceneView, activeLights = null, occluders = null) {
    if (!this.hasWebGL() || !this.renderer || !this.scene || !octx || ow <= 0 || oh <= 0) {
      return false;
    }

    if (this.canvas.width !== ow || this.canvas.height !== oh) {
      this.renderer.setSize(ow, oh, false);
    }

    this.camera.projectionMatrix.fromArray(mats.projMat);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.camera.matrixWorldInverse.fromArray(mats.viewMat);
    this.camera.matrixWorld.copy(this.camera.matrixWorldInverse).invert();

    const { cam, camDist } = mats;
    const approxDist = Math.max(16, mats.eyeDist || (camDist / Math.max(MIN_UNBOUNDED_ZOOM, cam?.zoom || 1)));
    const logStep = Math.log2(Math.max(16, approxDist * 0.30));
    const loPow = Math.floor(logStep);
    const frac = Math.max(0, Math.min(1, logStep - loPow));
    const stepFine = Math.pow(2, loPow);
    const stepCoarse = stepFine * 2;
    const fineFade = 1 - Math.max(0, Math.min(1, (frac - 0.25) / 0.7));
    const halfCells = 12;
    const halfSpan = stepCoarse * halfCells;
    const floorY = project?.world3d?.floorEnabled
      ? Number(project.world3d.floorY ?? -project.height * 0.45)
      : -project.height * 0.45;
    const centerX = Math.round((cam?.x || 0) / stepCoarse) * stepCoarse;
    const centerZ = Math.round((cam?.z || 0) / stepCoarse) * stepCoarse;
    const minX = centerX - halfSpan;
    const maxX = centerX + halfSpan;
    const minZ = centerZ - halfSpan;
    const maxZ = centerZ + halfSpan;

    let vi = 0;
    const pos = this._gridPosArr;
    const col = this._gridColArr;
    const maxVerts = this._gridMaxLines * 2;
    const pushLine = (ax, az, bx, bz, intensity) => {
      if (vi + 2 > maxVerts) return;
      const pOff = vi * 3;
      pos[pOff] = ax; pos[pOff + 1] = floorY; pos[pOff + 2] = az;
      pos[pOff + 3] = bx; pos[pOff + 4] = floorY; pos[pOff + 5] = bz;
      const cR = 0.58 * intensity;
      const cG = 0.64 * intensity;
      const cB = 0.72 * intensity;
      col[pOff] = cR; col[pOff + 1] = cG; col[pOff + 2] = cB;
      col[pOff + 3] = cR; col[pOff + 4] = cG; col[pOff + 5] = cB;
      vi += 2;
    };

    if (fineFade > 0.04) {
      const fineCells = halfCells * 2;
      for (let i = -fineCells; i <= fineCells; i++) {
        if (i % 2 === 0) continue;
        const gx = centerX + i * stepFine;
        const gz = centerZ + i * stepFine;
        const edgeFade = Math.max(0.14, 1 - (Math.abs(i) / (fineCells + 1)) * 0.74);
        const inten = 0.34 * fineFade * edgeFade;
        if (Math.abs(gx) >= 0.5) pushLine(gx, minZ, gx, maxZ, inten);
        if (Math.abs(gz) >= 0.5) pushLine(minX, gz, maxX, gz, inten);
      }
    }
    for (let i = -halfCells; i <= halfCells; i++) {
      const gx = centerX + i * stepCoarse;
      const gz = centerZ + i * stepCoarse;
      const edgeFade = Math.max(0.20, 1 - (Math.abs(i) / (halfCells + 1)) * 0.65);
      const inten = 0.52 * edgeFade;
      if (Math.abs(gx) >= 0.5) pushLine(gx, minZ, gx, maxZ, inten);
      if (Math.abs(gz) >= 0.5) pushLine(minX, gz, maxX, gz, inten);
    }
    this._gridGeom.attributes.position.needsUpdate = true;
    this._gridGeom.attributes.color.needsUpdate = true;
    this._gridGeom.setDrawRange(0, vi);

    const axisMinX = Math.min(minX, -halfSpan);
    const axisMaxX = Math.max(maxX, halfSpan);
    const axisMinZ = Math.min(minZ, -halfSpan);
    const axisMaxZ = Math.max(maxZ, halfSpan);
    const ap = this._axesPosArr;
    ap[0] = axisMinX; ap[1] = floorY; ap[2] = 0;
    ap[3] = axisMaxX; ap[4] = floorY; ap[5] = 0;
    ap[6] = 0;        ap[7] = floorY; ap[8] = axisMinZ;
    ap[9] = 0;        ap[10] = floorY; ap[11] = axisMaxZ;
    this._axesGeom.attributes.position.needsUpdate = true;

    this._syncOverlayLightGizmos(isSceneView ? activeLights : null);

    if (isSceneView && renderCamPose) {
      const rig = this._ensureRenderCamRig(camDist);
      const rcMat = this.buildRenderCamWorldMatrix(renderCamPose);
      rig.matrix.fromArray(rcMat);
      rig.matrixWorldNeedsUpdate = true;
      rig.visible = true;

      const invZoom = 1 / Math.max(MIN_UNBOUNDED_ZOOM, renderCamPose.zoom || 1);
      const depth = camDist * 0.34;
      const hwFr = (project.width * 0.5) * (depth / camDist) * 0.85 * invZoom;
      const hhFr = (project.height * 0.5) * (depth / camDist) * 0.85 * invZoom;
      const zFr = camDist - depth;
      const fr = [
        [-hwFr, hhFr, zFr],
        [hwFr, hhFr, zFr],
        [hwFr, -hhFr, zFr],
        [-hwFr, -hhFr, zFr]
      ];
      const hood = this._renderCamHoodCorners;
      const fp = this._renderCamFrustumPos;
      let fo = 0;
      for (let i = 0; i < 4; i++) {
        const a = fr[i];
        const b = fr[(i + 1) % 4];
        fp[fo++] = a[0]; fp[fo++] = a[1]; fp[fo++] = a[2];
        fp[fo++] = b[0]; fp[fo++] = b[1]; fp[fo++] = b[2];
      }
      for (let i = 0; i < 4; i++) {
        const h = hood[i];
        const f = fr[i];
        fp[fo++] = h[0]; fp[fo++] = h[1]; fp[fo++] = h[2];
        fp[fo++] = f[0]; fp[fo++] = f[1]; fp[fo++] = f[2];
      }
      this._renderCamFrustumGeom.attributes.position.needsUpdate = true;
    } else if (this._renderCamGroup) {
      this._renderCamGroup.visible = false;
    }

    this._syncOverlayOccluders(occluders);
    this.renderer.render(this.scene, this.camera);
    octx.drawImage(this.canvas, 0, 0, ow, oh);
    return true;
  }

  // ==================== SKYBOX, DEPTH FOG & REFLECTIVE FLOOR ====================

  _buildSkyboxTexture(presetId) {
    const spec = SKYBOX_PRESETS.find((p) => p.id === presetId) || SKYBOX_PRESETS[1];
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, spec.top);
    grad.addColorStop(0.49, spec.horizon);
    grad.addColorStop(0.51, spec.horizon);
    grad.addColorStop(1, spec.bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);

    if (spec.aurora) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const ag = ctx.createLinearGradient(0, 80, c.width, 230);
      ag.addColorStop(0, 'rgba(16,185,129,0)');
      ag.addColorStop(0.35, 'rgba(52,211,153,0.45)');
      ag.addColorStop(0.65, 'rgba(167,139,250,0.4)');
      ag.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.moveTo(0, 175);
      for (let x = 0; x <= c.width; x += 32) {
        ctx.lineTo(x, 145 + Math.sin(x * 0.015) * 34 + Math.cos(x * 0.007) * 20);
      }
      ctx.lineTo(c.width, 240);
      ctx.lineTo(0, 240);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (spec.stars) {
      let seed = 4219;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 360; i++) {
        const sx = rand() * c.width;
        const sy = rand() * (c.height * 0.48);
        const sr = 0.6 + rand() * 1.6;
        ctx.fillStyle = `rgba(248,250,252,${(0.35 + rand() * 0.65).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (spec.clouds) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      let seed = 7913;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (let i = 0; i < 28; i++) {
        const cx = rand() * c.width;
        const cy = 90 + rand() * 140;
        const rx = 45 + rand() * 90;
        const ry = 14 + rand() * 20;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (spec.grid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(163,255,18,0.28)';
      ctx.lineWidth = 2;
      for (let y = 260; y <= 500; y += 22) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(c.width, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(168,85,247,0.34)';
      for (let x = 0; x <= c.width; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 256);
        ctx.lineTo(x, 512);
        ctx.stroke();
      }
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.needsUpdate = true;
    return tex;
  }

  _syncSkyboxAndFog(world3d) {
    if (!this.contentScene) return;
    const w3d = world3d || {};
    const skyId = w3d.skybox || 'none';
    if (skyId && skyId !== 'none') {
      if (!this._skyMesh) {
        const geo = new THREE.SphereGeometry(85000, 32, 20);
        const mat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
        this._skyMesh = new THREE.Mesh(geo, mat);
        this._skyMesh.renderOrder = -1000;
        this.contentScene.add(this._skyMesh);
      }
      if (this._skyPresetTok !== skyId) {
        this._skyPresetTok = skyId;
        this._skyMesh.material.map?.dispose?.();
        this._skyMesh.material.map = this._buildSkyboxTexture(skyId);
        this._skyMesh.material.needsUpdate = true;
      }
      const inten = Math.max(0.1, Math.min(2.5, Number(w3d.skyboxIntensity ?? 1.0)));
      this._skyMesh.material.color.setScalar(inten);
      _tmpVec3.setFromMatrixPosition(this.contentCamera.matrixWorld);
      this._skyMesh.position.copy(_tmpVec3);
      this._skyMesh.visible = true;
    } else if (this._skyMesh) {
      this._skyMesh.visible = false;
    }

    if (w3d.fogEnabled) {
      const fogCol = new THREE.Color(w3d.fogColor || '#0b1220');
      if (w3d.fogMode === 'exp2') {
        const dens = Math.max(0.00005, Math.min(0.02, Number(w3d.fogDensity ?? 0.00055)));
        if (!(this.contentScene.fog instanceof THREE.FogExp2)) {
          this.contentScene.fog = new THREE.FogExp2(fogCol.getHex(), dens);
        } else {
          this.contentScene.fog.color.copy(fogCol);
          this.contentScene.fog.density = dens;
        }
      } else {
        const near = Math.max(20, Number(w3d.fogNear ?? 500));
        const far = Math.max(near + 80, Number(w3d.fogFar ?? 2600));
        if (!(this.contentScene.fog instanceof THREE.Fog)) {
          this.contentScene.fog = new THREE.Fog(fogCol.getHex(), near, far);
        } else {
          this.contentScene.fog.color.copy(fogCol);
          this.contentScene.fog.near = near;
          this.contentScene.fog.far = far;
        }
      }
    } else {
      this.contentScene.fog = null;
    }
  }

  _ensureReflectiveFloor(project, world3d) {
    if (!this.contentScene) return null;
    const w3d = world3d || {};
    if (!w3d.floorEnabled) {
      if (this._floorGroup) this._floorGroup.visible = false;
      return null;
    }

    if (!this._floorGroup) {
      const grp = new THREE.Group();
      const size = 24000;
      const geo = new THREE.PlaneGeometry(size, size);
      geo.rotateX(-Math.PI / 2);

      const mirrorMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        uniforms: {
          tMirror: { value: null },
          uResolution: { value: new THREE.Vector2(512, 512) },
          uBaseColor: { value: new THREE.Color('#0f172a') },
          uMirrorAmount: { value: 0.42 },
          uRoughness: { value: 0.25 },
          uGridEnabled: { value: 1.0 },
          uCenter: { value: new THREE.Vector3(0, 0, 0) }
        },
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D tMirror;
          uniform vec2 uResolution;
          uniform vec3 uBaseColor;
          uniform float uMirrorAmount;
          uniform float uRoughness;
          uniform float uGridEnabled;
          uniform vec3 uCenter;
          varying vec3 vWorldPos;
          void main() {
            vec2 screenUV = gl_FragCoord.xy / max(uResolution, vec2(1.0));
            vec2 reflUV = vec2(clamp(1.0 - screenUV.x, 0.002, 0.998), clamp(screenUV.y, 0.002, 0.998));
            vec4 refl = texture2D(tMirror, reflUV);
            // Soft roughness scatter blur when roughness > 0.05
            if (uRoughness > 0.06) {
              vec2 off = (1.0 / max(uResolution, vec2(1.0))) * (uRoughness * 6.5);
              vec4 r1 = texture2D(tMirror, clamp(reflUV + vec2(off.x, 0.0), 0.002, 0.998));
              vec4 r2 = texture2D(tMirror, clamp(reflUV - vec2(off.x, 0.0), 0.002, 0.998));
              vec4 r3 = texture2D(tMirror, clamp(reflUV + vec2(0.0, off.y), 0.002, 0.998));
              vec4 r4 = texture2D(tMirror, clamp(reflUV - vec2(0.0, off.y), 0.002, 0.998));
              refl = mix(refl, (refl + r1 + r2 + r3 + r4) * 0.2, min(1.0, uRoughness * 1.4));
            }
            float dist = length(vWorldPos.xz - uCenter.xz);
            float radialFade = 1.0 - smoothstep(1800.0, 9500.0, dist);
            vec3 col = mix(uBaseColor, refl.rgb, clamp(uMirrorAmount * refl.a * (1.0 - uRoughness * 0.45), 0.0, 0.92));
            if (uGridEnabled > 0.5) {
              vec2 g = abs(fract(vWorldPos.xz / 180.0 - 0.5) - 0.5) / fwidth(vWorldPos.xz / 180.0);
              float line = 1.0 - min(min(g.x, g.y), 1.0);
              col += vec3(0.32, 0.45, 0.62) * line * 0.22 * radialFade;
            }
            gl_FragColor = vec4(col, radialFade * 0.94);
          }
        `
      });

      const mirrorMesh = new THREE.Mesh(geo, mirrorMat);
      mirrorMesh.renderOrder = -10;
      grp.add(mirrorMesh);

      const shadowPlane = new THREE.Mesh(
        geo,
        new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.48 })
      );
      shadowPlane.position.y = 0.6;
      shadowPlane.receiveShadow = true;
      shadowPlane.renderOrder = -9;
      grp.add(shadowPlane);

      this.contentScene.add(grp);
      this._floorGroup = grp;
      this._floorMirrorMesh = mirrorMesh;
      this._floorMirrorMat = mirrorMat;
      this._floorShadowPlane = shadowPlane;
    }

    const floorY = Number(w3d.floorY ?? (-Math.max(360, project?.height || 720) * 0.45));
    this._floorGroup.visible = true;
    this._floorGroup.position.set(0, floorY, 0);
    this._floorShadowPlane.visible = w3d.shadowsEnabled !== false;
    this._floorMirrorMat.uniforms.uBaseColor.value.set(w3d.floorColor || '#0f172a');
    this._floorMirrorMat.uniforms.uMirrorAmount.value = Math.max(0, Math.min(1, Number(w3d.floorMirror ?? 0.42)));
    this._floorMirrorMat.uniforms.uRoughness.value = Math.max(0.02, Math.min(1, Number(w3d.floorRoughness ?? 0.25)));
    this._floorMirrorMat.uniforms.uGridEnabled.value = w3d.floorGrid !== false ? 1.0 : 0.0;
    return this._floorGroup;
  }

  // ==================== STUDIO LIGHTS ====================

  _syncStudioLights(world3d, lightsData) {
    if (!this.contentScene) return;
    const w3d = world3d || {};
    const shadowsEnabled = w3d.shadowsEnabled !== false;
    this._worldAmbientLight.color.set(w3d.ambientColor || '#dbeafe');
    const hasCustomLights = Array.isArray(lightsData) && lightsData.length > 0;
    this._worldAmbientLight.intensity = Number(w3d.ambientIntensity ?? 0.72) * (hasCustomLights ? 0.65 : 1.0);
    this._worldDefaultKeyLight.visible = !hasCustomLights;
    this._worldDefaultKeyLight.castShadow = shadowsEnabled && !hasCustomLights;

    for (let i = 0; i < this._threeLightsPool.length; i++) {
      this._threeLightsPool[i].spot.visible = false;
      this._threeLightsPool[i].point.visible = false;
      this._threeLightsPool[i].dir.visible = false;
    }
    if (!hasCustomLights) return;

    for (let i = 0; i < lightsData.length; i++) {
      const ld = lightsData[i];
      let slot = this._threeLightsPool[i];
      if (!slot) {
        const spot = new THREE.SpotLight(0xffffff, 1.8, 3400, 0.5, 0.45, 0);
        spot.shadow.mapSize.set(1024, 1024);
        spot.shadow.bias = -0.0006;
        spot.shadow.camera.near = 40;
        spot.shadow.camera.far = 4200;

        const point = new THREE.PointLight(0xffffff, 1.7, 2800, 0);
        point.shadow.mapSize.set(512, 512);
        point.shadow.bias = -0.0008;

        const dir = new THREE.DirectionalLight(0xffffff, 1.45);
        dir.shadow.mapSize.set(1024, 1024);
        dir.shadow.camera.left = -1200;
        dir.shadow.camera.right = 1200;
        dir.shadow.camera.top = 1200;
        dir.shadow.camera.bottom = -1200;
        dir.shadow.camera.near = 40;
        dir.shadow.camera.far = 4800;
        dir.shadow.bias = -0.0005;

        this._worldLightsGroup.add(spot);
        this._worldLightsGroup.add(spot.target);
        this._worldLightsGroup.add(point);
        this._worldLightsGroup.add(dir);
        this._worldLightsGroup.add(dir.target);
        slot = { spot, point, dir };
        this._threeLightsPool.push(slot);
      }

      const lType = ld.lightType || 'spot';
      const castSh = shadowsEnabled && ld.castShadow !== false;
      const inten = Math.max(0, Number(ld.intensity ?? 1.85)) * 1.4;
      if (lType === 'point') {
        slot.point.visible = true;
        slot.point.color.set(ld.color || '#FFE4B5');
        slot.point.intensity = inten;
        slot.point.distance = Math.max(0, Number(ld.distance ?? 2800));
        slot.point.decay = 0;
        slot.point.position.set(ld.x, -ld.y, ld.z);
        slot.point.castShadow = castSh;
      } else if (lType === 'directional') {
        slot.dir.visible = true;
        slot.dir.color.set(ld.color || '#FFFBEB');
        slot.dir.intensity = inten;
        slot.dir.position.set(ld.x, -ld.y, ld.z);
        slot.dir.target.position.set(ld.targetX || 0, -(ld.targetY || 0), ld.targetZ || 0);
        slot.dir.target.updateMatrixWorld();
        slot.dir.castShadow = castSh;
      } else {
        slot.spot.visible = true;
        slot.spot.color.set(ld.color || '#FFFFFF');
        slot.spot.intensity = inten;
        slot.spot.angle = Math.max(4, Math.min(89, Number(ld.angle ?? 38))) * DEG2RAD;
        slot.spot.penumbra = Math.max(0, Math.min(1, Number(ld.penumbra ?? 0.45)));
        slot.spot.distance = Math.max(0, Number(ld.distance ?? 3400));
        slot.spot.decay = 0;
        slot.spot.position.set(ld.x, -ld.y, ld.z);
        slot.spot.target.position.set(ld.targetX || 0, -(ld.targetY || 0), ld.targetZ || 0);
        slot.spot.target.updateMatrixWorld();
        slot.spot.castShadow = castSh;
      }
    }
  }

  // ==================== PBR MATERIALS & 3D SOLID GEOMETRY ====================

  _buildPbrMaterial(mat3d, baseColorHex, opacity = 1, mapTex = null) {
    const m3 = mat3d || {};
    const presetKey = m3.preset || 'matte';
    const preset = MATERIAL_3D_PRESETS[presetKey] || MATERIAL_3D_PRESETS.matte;
    const metalness = m3.metalness ?? preset.metalness ?? 0.1;
    const roughness = m3.roughness ?? preset.roughness ?? 0.55;
    const emissiveInt = m3.emissiveIntensity ?? preset.emissiveIntensity ?? 0;
    const effColorHex = m3.tintColor || (presetKey === 'gold' && !m3.tintColor ? preset.tintColor : null) || baseColorHex || '#e2e8f0';
    const effOpacity = Math.max(0.05, Math.min(1, opacity * (preset.opacity ?? 1)));
    const isOpaque = effOpacity >= 0.99;
    const transparent = !isOpaque;

    if (presetKey === 'glass') {
      const mat = new THREE.MeshPhysicalMaterial({
        color: mapTex ? 0xffffff : new THREE.Color(effColorHex),
        map: mapTex || null,
        metalness,
        roughness,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        ior: 1.5,
        reflectivity: 0.95,
        envMapIntensity: 1.55,
        transparent: true,
        opacity: Math.min(0.86, effOpacity),
        side: THREE.FrontSide
      });
      return mat;
    }

    return new THREE.MeshStandardMaterial({
      color: mapTex ? 0xffffff : new THREE.Color(effColorHex),
      map: mapTex || null,
      metalness,
      roughness,
      envMapIntensity: presetKey === 'metal' || presetKey === 'gold' ? 1.45 : (presetKey === 'glossy' ? 1.25 : 0.75),
      emissive: emissiveInt > 0.01 ? new THREE.Color(effColorHex) : new THREE.Color(0x000000),
      emissiveMap: emissiveInt > 0.01 ? (mapTex || null) : null,
      emissiveIntensity: emissiveInt,
      transparent,
      depthWrite: true,
      opacity: effOpacity,
      alphaTest: mapTex ? (isOpaque ? 0.5 : 0.04) : 0
    });
  }

  _getCanvasTexture(key, canvasEl, token) {
    if (!canvasEl) return null;
    const cached = this._layerTexCache.get(key);
    if (cached && cached.token === token && cached.el === canvasEl) {
      return cached.tex;
    }
    if (cached?.tex) {
      try { cached.tex.dispose(); } catch {}
    }
    const tex = new THREE.CanvasTexture(canvasEl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this._layerTexCache.set(key, { tex, token, el: canvasEl });
    if (this._layerTexCache.size > 72) {
      const oldest = this._layerTexCache.keys().next().value;
      const old = this._layerTexCache.get(oldest);
      try { old?.tex?.dispose?.(); } catch {}
      this._layerTexCache.delete(oldest);
    }
    return tex;
  }

  _getPrimitiveGeometry(shapeType, w, h, depth, bevel = 2, cornerRadius = 0) {
    const key = `${shapeType}_${Math.round(w)}_${Math.round(h)}_${Math.round(depth)}_${Math.round(bevel * 10)}_${Math.round(cornerRadius)}`;
    const hit = this._shapeGeoCache.get(key);
    if (hit) return hit;

    let geo;
    const d = Math.max(4, depth);
    const bev = Math.max(0, Math.min(bevel, d * 0.22));
    if (shapeType === 'sphere') {
      geo = new THREE.SphereGeometry(Math.max(w, h) * 0.5, 36, 24);
    } else if (shapeType === 'cylinder') {
      geo = new THREE.CylinderGeometry(w * 0.5, w * 0.5, h, 36);
    } else if (shapeType === 'cone') {
      geo = new THREE.ConeGeometry(w * 0.5, h, 36);
    } else if (shapeType === 'torus') {
      const major = Math.max(20, Math.min(w, h) * 0.36);
      const tube = Math.max(8, Math.min(w, h) * 0.14);
      geo = new THREE.TorusGeometry(major, tube, 20, 48);
    } else if (shapeType === 'circle' || shapeType === 'ellipse') {
      const rx = w * 0.5;
      const ry = h * 0.5;
      const sh = new THREE.Shape();
      sh.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0);
      geo = new THREE.ExtrudeGeometry(sh, {
        depth: d,
        bevelEnabled: bev > 0.2,
        bevelThickness: bev,
        bevelSize: bev,
        bevelSegments: 2,
        curveSegments: 32
      });
      geo.translate(0, 0, -d * 0.5);
    } else {
      const r = shapeType === 'cube'
        ? Math.min(Math.max(2, bev), Math.min(w, h) * 0.12)
        : Math.max(0, Math.min(cornerRadius || 0, Math.min(w, h) * 0.45));
      const hw = w * 0.5;
      const hh = h * 0.5;
      const sh = new THREE.Shape();
      if (r > 0.5) {
        sh.moveTo(-hw + r, -hh);
        sh.lineTo(hw - r, -hh);
        sh.quadraticCurveTo(hw, -hh, hw, -hh + r);
        sh.lineTo(hw, hh - r);
        sh.quadraticCurveTo(hw, hh, hw - r, hh);
        sh.lineTo(-hw + r, hh);
        sh.quadraticCurveTo(-hw, hh, -hw, hh - r);
        sh.lineTo(-hw, -hh + r);
        sh.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      } else {
        sh.moveTo(-hw, -hh);
        sh.lineTo(hw, -hh);
        sh.lineTo(hw, hh);
        sh.lineTo(-hw, hh);
        sh.closePath();
      }
      geo = new THREE.ExtrudeGeometry(sh, {
        depth: d,
        bevelEnabled: bev > 0.2,
        bevelThickness: bev,
        bevelSize: bev,
        bevelSegments: 2,
        curveSegments: 16
      });
      geo.translate(0, 0, -d * 0.5);
    }

    // Normalize UVs to [0..1] planar across (w, h) for clean front texture mapping
    const posAttr = geo.attributes.position;
    const uvAttr = geo.attributes.uv;
    if (posAttr && uvAttr) {
      for (let i = 0; i < posAttr.count; i++) {
        uvAttr.setXY(i, posAttr.getX(i) / Math.max(1, w) + 0.5, posAttr.getY(i) / Math.max(1, h) + 0.5);
      }
      uvAttr.needsUpdate = true;
    }

    this._shapeGeoCache.set(key, geo);
    if (this._shapeGeoCache.size > 64) {
      const oldest = this._shapeGeoCache.keys().next().value;
      try { this._shapeGeoCache.get(oldest)?.dispose?.(); } catch {}
      this._shapeGeoCache.delete(oldest);
    }
    return geo;
  }

  _getTextExtrudedGeometry(layerId, canvasEl, token, w, h, depth, bevel = 1.5) {
    const key = `${layerId}_${token}_${Math.round(depth)}_${Math.round(bevel * 10)}`;
    const hit = this._textExtrudeCache.get(key);
    if (hit) return hit;

    let geo = null;
    try {
      const maxTrace = 240;
      const cw = Math.max(2, canvasEl.width || w);
      const ch = Math.max(2, canvasEl.height || h);
      const scale = Math.min(1, maxTrace / Math.max(cw, ch));
      const tw = Math.max(8, Math.round(cw * scale));
      const th = Math.max(8, Math.round(ch * scale));
      const tmp = document.createElement('canvas');
      tmp.width = tw;
      tmp.height = th;
      const tctx = tmp.getContext('2d', { willReadFrequently: true });
      tctx.drawImage(canvasEl, 0, 0, tw, th);
      const rgba = tctx.getImageData(0, 0, tw, th).data;
      const alphaGrid = new Uint8Array(tw * th);
      for (let i = 0; i < alphaGrid.length; i++) {
        alphaGrid[i] = rgba[i * 4 + 3];
      }
      const contours = extractContoursFromBinaryMask(alphaGrid, tw, th, 88);
      if (contours.length > 0) {
        const sx = w / tw;
        const sy = h / th;
        const threeShapes = contours.map((c) => {
          const sh = new THREE.Shape();
          c.outer.forEach((p, idx) => {
            const vx = p.x * sx;
            const vy = p.y * sy;
            if (idx === 0) sh.moveTo(vx, vy);
            else sh.lineTo(vx, vy);
          });
          sh.closePath();
          for (const hole of c.holes) {
            const path = new THREE.Path();
            hole.forEach((p, idx) => {
              const vx = p.x * sx;
              const vy = p.y * sy;
              if (idx === 0) path.moveTo(vx, vy);
              else path.lineTo(vx, vy);
            });
            path.closePath();
            sh.holes.push(path);
          }
          return sh;
        });

        const d = Math.max(4, depth);
        const bev = Math.max(0, Math.min(bevel, d * 0.25, 6));
        geo = new THREE.ExtrudeGeometry(threeShapes, {
          depth: d,
          bevelEnabled: bev > 0.2,
          bevelThickness: bev,
          bevelSize: bev,
          bevelSegments: 2,
          curveSegments: 6
        });
        geo.translate(0, 0, -d * 0.5);
        const posAttr = geo.attributes.position;
        const uvAttr = geo.attributes.uv;
        if (posAttr && uvAttr) {
          for (let i = 0; i < posAttr.count; i++) {
            uvAttr.setXY(i, posAttr.getX(i) / Math.max(1, w) + 0.5, posAttr.getY(i) / Math.max(1, h) + 0.5);
          }
          uvAttr.needsUpdate = true;
        }
      }
    } catch {}

    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, Math.max(4, depth));
    }

    this._textExtrudeCache.set(key, geo);
    if (this._textExtrudeCache.size > 48) {
      const oldest = this._textExtrudeCache.keys().next().value;
      try { this._textExtrudeCache.get(oldest)?.dispose?.(); } catch {}
      this._textExtrudeCache.delete(oldest);
    }
    return geo;
  }

  // ==================== GLTF / GLB MODEL INSTANCING ====================

  ensureModelLoaded(url) {
    if (!url) return null;
    const rec = this._modelUrlRecords.get(url);
    if (rec) return rec;
    const entry = { status: 'loading', error: null, stats: null };
    this._modelUrlRecords.set(url, entry);
    loadGltfModelFromUrl(url)
      .then((built) => {
        entry.status = 'ready';
        entry.stats = built.stats;
        // Release initial probe instance (each layer instantiates its own animation clone from binary cache)
        built.dispose?.();
        this.onAssetLoaded?.(url, built.stats);
      })
      .catch((err) => {
        entry.status = 'error';
        entry.error = err?.message || 'Failed to load model';
      });
    return entry;
  }

  getModelMetadata(url) {
    if (!url) return null;
    return this._modelUrlRecords.get(url) || null;
  }

  _getOrSpawnModelInstance(layerId, url) {
    if (!layerId || !url) return null;
    const existing = this._modelLayerInstances.get(layerId);
    if (existing && existing.url === url) {
      return existing;
    }
    if (existing?.built) {
      this._worldContentGroup?.remove(existing.built.scene);
      existing.built.dispose?.();
      this._modelLayerInstances.delete(layerId);
    }
    const rec = this.ensureModelLoaded(url);
    if (!rec || rec.status !== 'ready') return null;

    const placeholder = { url, status: 'spawning', built: null, mixer: null, action: null, clipIdx: -1 };
    this._modelLayerInstances.set(layerId, placeholder);
    loadGltfModelFromUrl(url)
      .then((built) => {
        const cur = this._modelLayerInstances.get(layerId);
        if (!cur || cur.url !== url) {
          built.dispose?.();
          return;
        }
        built.scene.matrixAutoUpdate = false;
        cur.built = built;
        cur.status = 'ready';
        cur.mixer = new THREE.AnimationMixer(built.scene);
        this.onAssetLoaded?.(url, built.stats);
      })
      .catch(() => {
        this._modelLayerInstances.delete(layerId);
      });
    return null;
  }

  // ==================== CAMERA-FOLLOWING 3D PARTICLES ====================

  _getThreeParticleSprite(shape) {
    const key = shape || 'sphere';
    const hit = this._particleSpriteCache.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._particleSpriteCache.set(key, tex);
    return tex;
  }

  _syncThreeParticles(particleBatches) {
    if (!this._worldParticlesGroup) return;
    for (let i = 0; i < this._particleNodePool.length; i++) {
      this._particleNodePool[i].points.visible = false;
    }
    const list = Array.isArray(particleBatches) ? particleBatches : [];
    for (let bi = 0; bi < list.length; bi++) {
      const batch = list[bi];
      const pts = batch.particles || [];
      if (pts.length === 0) continue;
      let node = this._particleNodePool[bi];
      if (!node) {
        const maxCount = 360;
        const pos = new Float32Array(maxCount * 3);
        const col = new Float32Array(maxCount * 3);
        const geom = new THREE.BufferGeometry();
        const pAttr = new THREE.BufferAttribute(pos, 3);
        pAttr.setUsage(THREE.DynamicDrawUsage);
        const cAttr = new THREE.BufferAttribute(col, 3);
        cAttr.setUsage(THREE.DynamicDrawUsage);
        geom.setAttribute('position', pAttr);
        geom.setAttribute('color', cAttr);
        const mat = new THREE.PointsMaterial({
          size: 32,
          sizeAttenuation: true,
          vertexColors: true,
          transparent: true,
          opacity: 0.9,
          depthWrite: false
        });
        const points = new THREE.Points(geom, mat);
        points.frustumCulled = false;
        this._worldParticlesGroup.add(points);
        node = { points, geom, mat, pos, col, maxCount };
        this._particleNodePool.push(node);
      }

      const c1 = new THREE.Color(batch.color || '#FFFFFF');
      const c2 = new THREE.Color(batch.color2 || batch.color || '#FFFFFF');
      const nCount = Math.min(node.maxCount, pts.length);
      let avgSize = 0;
      for (let i = 0; i < nCount; i++) {
        const pt = pts[i];
        node.pos[i * 3] = pt.x;
        node.pos[i * 3 + 1] = -pt.y;
        node.pos[i * 3 + 2] = pt.z;
        avgSize += pt.size || 20;
        if (pt.colorRgb) {
          node.col[i * 3] = pt.colorRgb[0] * pt.alpha;
          node.col[i * 3 + 1] = pt.colorRgb[1] * pt.alpha;
          node.col[i * 3 + 2] = pt.colorRgb[2] * pt.alpha;
        } else {
          const c = pt.useAltColor ? c2 : c1;
          node.col[i * 3] = c.r * pt.alpha;
          node.col[i * 3 + 1] = c.g * pt.alpha;
          node.col[i * 3 + 2] = c.b * pt.alpha;
        }
      }
      node.geom.attributes.position.needsUpdate = true;
      node.geom.attributes.color.needsUpdate = true;
      node.geom.setDrawRange(0, nCount);
      node.mat.size = Math.max(6, (avgSize / Math.max(1, nCount)) * 1.45);
      node.mat.map = this._getThreeParticleSprite(batch.shape);
      node.mat.blending = batch.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
      node.mat.opacity = Math.max(0.05, Math.min(1, batch.opacity ?? 0.9));
      node.mat.needsUpdate = true;
      node.points.visible = true;
    }
  }

  // ==================== CONTENT SCENE SYNC & DUAL-PASS RENDER ====================

  _syncWorldSceneItems(project, frame, mats, renderItems, lightsData, particleBatches, ow, oh) {
    if (!this._ensureContentRenderer() || !this.contentRenderer || !this.contentScene) return false;
    if (this.contentCanvas.width !== ow || this.contentCanvas.height !== oh) {
      this.contentRenderer.setSize(ow, oh, false);
    }

    this.contentCamera.projectionMatrix.fromArray(mats.projMat);
    this.contentCamera.projectionMatrixInverse.copy(this.contentCamera.projectionMatrix).invert();
    this.contentCamera.matrixWorldInverse.fromArray(mats.viewMat);
    this.contentCamera.matrixWorld.copy(this.contentCamera.matrixWorldInverse).invert();

    this._syncSkyboxAndFog(project?.world3d);
    this._syncStudioLights(project?.world3d, lightsData);

    // Detach previous frame meshes quickly (meshes stay cached across frames)
    while (this._worldContentGroup.children.length > 0) {
      this._worldContentGroup.remove(this._worldContentGroup.children[0]);
    }

    const w3d = project?.world3d || {};
    const shadowsEnabled = w3d.shadowsEnabled !== false;
    const fps = Math.max(1, Number(project?.fps) || 30);

    for (let i = 0; i < (renderItems?.length || 0); i++) {
      const it = renderItems[i];
      const layer = it.layer;
      if (!layer) continue;

      if (layer.type === 'model3d') {
        const inst = this._getOrSpawnModelInstance(layer.id, it.modelUrl);
        if (!inst?.built?.scene) continue;
        const root = inst.built.scene;
        const mp = layer.modelProps || {};
        const sc = Math.max(0.05, Number(mp.modelScale ?? 1));
        this.buildObject3DMatrixInto(root.matrix, it.tf, it.parentTf, true, it.trState, layer.flipX, layer.flipY, sc);
        root.matrixWorldNeedsUpdate = true;

        // Scrub GLTF AnimationMixer directly to timeline time (supports keyframes or clip speed)
        const clips = inst.built.animations || [];
        if (clips.length > 0 && inst.mixer) {
          const clipIdx = Math.max(0, Math.min(clips.length - 1, Math.round(Number(mp.animClipIndex) || 0)));
          if (inst.clipIdx !== clipIdx || !inst.action) {
            inst.mixer.stopAllAction();
            inst.action = inst.mixer.clipAction(clips[clipIdx]);
            inst.action.reset().play();
            inst.clipIdx = clipIdx;
          }
          const clip = clips[clipIdx];
          const dur = Math.max(0.001, clip.duration || 1);
          const rawSec = Number.isFinite(it.animTimeOverride)
            ? it.animTimeOverride
            : ((frame - (layer.startFrame || 0)) / fps) * (Number(mp.animSpeed ?? 1));
          const tSample = mp.animLoop !== false ? (((rawSec % dur) + dur) % dur) : Math.max(0, Math.min(dur - 1e-4, rawSec));
          inst.mixer.setTime(tSample);
        }

        const castSh = shadowsEnabled && mp.castShadow !== false;
        const recvSh = shadowsEnabled && mp.receiveShadow !== false;
        const presetOverride = mp.materialPreset && mp.materialPreset !== 'original' ? mp.materialPreset : null;
        root.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = castSh;
            obj.receiveShadow = recvSh;
            if (!obj.userData._origMat) obj.userData._origMat = obj.material;
            if (presetOverride) {
              if (obj.userData._overrideKey !== presetOverride) {
                const baseCol = obj.userData._origMat?.color ? `#${obj.userData._origMat.color.getHexString()}` : '#e2e8f0';
                const tex = obj.userData._origMat?.map || null;
                obj.material = this._buildPbrMaterial({ preset: presetOverride }, baseCol, it.alpha ?? 1, tex);
                obj.userData._overrideKey = presetOverride;
              }
            } else if (obj.userData._origMat && obj.material !== obj.userData._origMat) {
              obj.material = obj.userData._origMat;
              obj.userData._overrideKey = '';
            }
          }
        });
        this._worldContentGroup.add(root);
        continue;
      }

      // Lit PBR 3D Shape / Primitive / 3D Extruded Text
      const m3 = layer.material3d || {};
      const shapeType = layer.shapeProps?.shapeType || 'rectangle';
      const isPrim = layer.type === 'shape' && SHAPE_3D_PRIMITIVES.has(shapeType);
      const useLit3D = isPrim || m3.enabled;
      if (!useLit3D) continue;

      const dw = Math.max(4, it.w || layer.width || 220);
      const dh = Math.max(4, it.h || layer.height || 220);
      const depth = Math.max(6, Number(it.tf?.extrudeDepth) || (isPrim ? 180 : 28));
      const bevel = Number(m3.bevel ?? 1.8);
      const alpha = Math.max(0, Math.min(1, it.alpha ?? 1));
      const castSh = shadowsEnabled && m3.castShadow !== false;
      const recvSh = shadowsEnabled && m3.receiveShadow !== false;

      let geo;
      let frontTex = null;
      let frontHex;
      let sideHex;
      let isDualMat = true;
      if (layer.type === 'text' && it.canvasEl) {
        geo = this._getTextExtrudedGeometry(layer.id, it.canvasEl, it.token || 1, dw, dh, depth, bevel);
        frontTex = this._getCanvasTexture(`${layer.id}_pbr_front`, it.canvasEl, it.token || 1);
        frontHex = layer.textProps?.color || '#ffffff';
        sideHex = layer.extrudeColor || m3.tintColor || layer.textProps?.color || '#cbd5e1';
      } else if (isPrim) {
        geo = this._getPrimitiveGeometry(shapeType, dw, dh, depth, bevel, 0);
        frontHex = layer.shapeProps?.fillColor || '#60A5FA';
        sideHex = frontHex;
        isDualMat = false;
      } else {
        geo = this._getPrimitiveGeometry(shapeType, dw, dh, depth, bevel, layer.shapeProps?.cornerRadius || 0);
        frontHex = layer.shapeProps?.fillColor || '#7C4DFF';
        frontTex = it.canvasEl ? this._getCanvasTexture(`${layer.id}_pbr_shape`, it.canvasEl, it.token || 1) : null;
        sideHex = layer.extrudeColor || frontHex;
      }

      const presetKey = m3.preset || 'matte';
      const wantGlass = presetKey === 'glass';
      let slot = this._layerMeshCache.get(layer.id);
      if (!slot || slot.wantGlass !== wantGlass || slot.isDualMat !== isDualMat) {
        if (slot) {
          try {
            if (Array.isArray(slot.mesh.material)) slot.mesh.material.forEach((mm) => mm?.dispose?.());
            else slot.mesh.material?.dispose?.();
          } catch {}
        }
        const m0 = this._buildPbrMaterial(m3, frontHex, alpha, frontTex);
        const m1 = isDualMat ? this._buildPbrMaterial(m3, sideHex, alpha, null) : null;
        const mesh = new THREE.Mesh(geo, isDualMat ? [m0, m1] : m0);
        mesh.matrixAutoUpdate = false;
        slot = { mesh, m0, m1, wantGlass, isDualMat };
        this._layerMeshCache.set(layer.id, slot);
      }

      if (slot.mesh.geometry !== geo) {
        slot.mesh.geometry = geo;
      }

      const preset = MATERIAL_3D_PRESETS[presetKey] || MATERIAL_3D_PRESETS.matte;
      const metalness = m3.metalness ?? preset.metalness ?? 0.1;
      const roughness = m3.roughness ?? preset.roughness ?? 0.55;
      const emissiveInt = m3.emissiveIntensity ?? preset.emissiveIntensity ?? 0;
      const envInt = presetKey === 'metal' || presetKey === 'gold' ? 1.45 : (presetKey === 'glossy' ? 1.25 : 0.75);
      const effOpacity = wantGlass
        ? Math.min(0.86, Math.max(0.05, alpha * (preset.opacity ?? 0.62)))
        : Math.max(0.05, Math.min(1, alpha * (preset.opacity ?? 1)));

      const updateMat = (mat, colHex, tex) => {
        const tintHex = m3.tintColor || (presetKey === 'gold' && !m3.tintColor ? preset.tintColor : null) || colHex || '#e2e8f0';
        mat.color.set(tex ? '#ffffff' : tintHex);
        if (mat.map !== (tex || null)) {
          mat.map = tex || null;
          mat.needsUpdate = true;
        }
        mat.metalness = metalness;
        mat.roughness = roughness;
        mat.envMapIntensity = wantGlass ? 1.55 : envInt;
        mat.opacity = effOpacity;
        const isOpaqueMat = !wantGlass && effOpacity >= 0.99;
        const nextTransparent = !isOpaqueMat;
        if (mat.transparent !== nextTransparent) {
          mat.transparent = nextTransparent;
          mat.needsUpdate = true;
        }
        mat.depthWrite = !wantGlass;
        mat.alphaTest = tex ? (isOpaqueMat ? 0.5 : 0.04) : 0;
        if (!wantGlass && mat.emissive) {
          mat.emissive.set(emissiveInt > 0.01 ? tintHex : '#000000');
          if (mat.emissiveMap !== (emissiveInt > 0.01 ? (tex || null) : null)) {
            mat.emissiveMap = emissiveInt > 0.01 ? (tex || null) : null;
            mat.needsUpdate = true;
          }
          mat.emissiveIntensity = emissiveInt;
        }
      };

      updateMat(slot.m0, frontHex, frontTex);
      if (isDualMat && slot.m1) updateMat(slot.m1, sideHex, null);

      this.buildObject3DMatrixInto(slot.mesh.matrix, it.tf, it.parentTf, true, it.trState, layer.flipX, layer.flipY, 1);
      slot.mesh.matrixWorldNeedsUpdate = true;
      slot.mesh.castShadow = castSh;
      slot.mesh.receiveShadow = recvSh;
      this._worldContentGroup.add(slot.mesh);
    }

    this._syncThreeParticles(particleBatches);
    return true;
  }

  /**
   * Pass 1: Renders 3D Skybox + Reflective Floor + Mirror Reflections + Cast Shadows.
   * Returns contentCanvas when rendered, or null if neither skybox nor reflective floor is enabled.
   */
  renderWorldBackdrop(project, frame, mats, renderItems, lightsData, particleBatches, ow, oh) {
    const w3d = project?.world3d || {};
    const hasSky = Boolean(w3d.skybox && w3d.skybox !== 'none');
    const hasFloor = Boolean(w3d.floorEnabled);
    if (!hasSky && !hasFloor) return null;
    if (!this._syncWorldSceneItems(project, frame, mats, renderItems, lightsData, particleBatches, ow, oh)) {
      return null;
    }

    if (hasFloor) {
      const floorGroup = this._ensureReflectiveFloor(project, w3d);
      const floorY = Number(w3d.floorY ?? (-Math.max(360, project?.height || 720) * 0.45));
      const rw = Math.max(256, Math.min(768, Math.round(ow * 0.6)));
      const rh = Math.max(256, Math.min(768, Math.round(oh * 0.6)));
      if (!this._mirrorRT || this._mirrorRT.width !== rw || this._mirrorRT.height !== rh) {
        this._mirrorRT?.dispose?.();
        this._mirrorRT = new THREE.WebGLRenderTarget(rw, rh, {
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          format: THREE.RGBAFormat,
          depthBuffer: true
        });
      }

      // Planar mirror camera reflection preserving front-face winding: P_flipX * V * Reflect(y = floorY)
      const reflectMat = _tmpMatA.set(
        1, 0, 0, 0,
        0, -1, 0, 2 * floorY,
        0, 0, 1, 0,
        0, 0, 0, 1
      );
      this._mirrorCamera.projectionMatrix.fromArray(mats.projMat);
      this._mirrorCamera.projectionMatrix.elements[0] *= -1;
      this._mirrorCamera.projectionMatrixInverse.copy(this._mirrorCamera.projectionMatrix).invert();

      _tmpMatC.fromArray(mats.viewMat).multiply(reflectMat);
      this._mirrorCamera.matrixWorldInverse.copy(_tmpMatC);
      this._mirrorCamera.matrixWorld.copy(_tmpMatC).invert();

      floorGroup.visible = false;
      this.contentRenderer.setRenderTarget(this._mirrorRT);
      this.contentRenderer.setClearColor(0x000000, 0);
      this.contentRenderer.clear();
      this.contentRenderer.render(this.contentScene, this._mirrorCamera);
      this.contentRenderer.setRenderTarget(null);

      floorGroup.visible = true;
      this._floorMirrorMat.uniforms.tMirror.value = this._mirrorRT.texture;
      this._floorMirrorMat.uniforms.uResolution.value.set(ow, oh);
      _tmpVec3.setFromMatrixPosition(this.contentCamera.matrixWorld);
      this._floorMirrorMat.uniforms.uCenter.value.copy(_tmpVec3);
    }

    // Hide foreground 3D meshes & particles from backdrop color pass (they still cast shadows cleanly in shadowMap)
    //Wait: to cast shadows onto _floorShadowPlane while hiding direct foreground geometry, temporarily toggle colorWrite=false on content meshes!
    const toggledMeshes = [];
    this._worldContentGroup.traverse((obj) => {
      if (obj.isMesh) {
        const matsArr = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of matsArr) {
          if (m) {
            toggledMeshes.push({ m, cw: m.colorWrite });
            m.colorWrite = false;
          }
        }
      }
    });
    this._worldParticlesGroup.visible = false;

    this.contentRenderer.setClearColor(0x000000, 0);
    this.contentRenderer.clear();
    this.contentRenderer.render(this.contentScene, this.contentCamera);

    for (const item of toggledMeshes) item.m.colorWrite = item.cw;
    this._worldParticlesGroup.visible = true;
    return this.contentCanvas;
  }

  /**
   * Pass 2: Renders Lit 3D PBR Text/Shapes, 3D Primitives, GLTF/GLB Models, and Camera-Following 3D Particles
   * with full depth testing, ACES tone mapping, and Depth Fog.
   */
  renderWorldForeground(project, frame, mats, renderItems, lightsData, particleBatches, ow, oh, alreadySynced = false) {
    const hasItems = (renderItems && renderItems.length > 0) || (particleBatches && particleBatches.length > 0);
    if (!hasItems) return null;
    if (!alreadySynced) {
      if (!this._syncWorldSceneItems(project, frame, mats, renderItems, lightsData, particleBatches, ow, oh)) {
        return null;
      }
    }
    if (this._skyMesh) this._skyMesh.visible = false;
    if (this._floorGroup) this._floorGroup.visible = false;

    this.contentRenderer.setClearColor(0x000000, 0);
    this.contentRenderer.clear();
    this.contentRenderer.render(this.contentScene, this.contentCamera);
    return this.contentCanvas;
  }

  dispose() {
    try {
      this._gridGeom?.dispose?.();
      this._axesGeom?.dispose?.();
      this._renderCamFrustumGeom?.dispose?.();
      this.renderer?.dispose?.();
      this._mirrorRT?.dispose?.();
      this._studioEnvMap?.dispose?.();
      for (const [, g] of this._shapeGeoCache) g?.dispose?.();
      this._shapeGeoCache.clear();
      for (const [, g] of this._textExtrudeCache) g?.dispose?.();
      this._textExtrudeCache.clear();
      for (const [, c] of this._layerTexCache) c?.tex?.dispose?.();
      this._layerTexCache.clear();
      for (const [, s] of this._layerMeshCache) {
        try {
          if (Array.isArray(s?.mesh?.material)) s.mesh.material.forEach((m) => m?.dispose?.());
          else s?.mesh?.material?.dispose?.();
        } catch {}
      }
      this._layerMeshCache.clear();
      for (const [, inst] of this._modelLayerInstances) inst?.built?.dispose?.();
      this._modelLayerInstances.clear();
      for (const [, tex] of this._particleSpriteCache) tex?.dispose?.();
      this._particleSpriteCache.clear();
      this.contentRenderer?.dispose?.();
    } catch {}
    this.renderer = null;
    this.scene = null;
    this.contentRenderer = null;
    this.contentScene = null;
    this._initialized = false;
    this._contentInitialized = false;
    this._webglAvailable = null;
  }
}

export const SharedThreeWorld = new ThreeWorldEngine();
