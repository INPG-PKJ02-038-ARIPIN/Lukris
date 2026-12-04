import * as THREE from '../../vendor/three/three.module.js';

const DEG2RAD = Math.PI / 180;
const MIN_UNBOUNDED_ZOOM = 1e-4;

// Pooled scratch objects for zero-GC matrix computation in 60fps loops
const _perspCam = new THREE.PerspectiveCamera(45, 1, 10, 180000);
const _orthoCam = new THREE.OrthographicCamera(-640, 640, 360, -360, -5000, 5000);
const _tmpMatA = new THREE.Matrix4();
const _tmpMatB = new THREE.Matrix4();
const _tmpVec3 = new THREE.Vector3();
const _tmpVec4 = new THREE.Vector4();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

function canUseDomWebGL() {
  return typeof document !== 'undefined' && typeof WebGLRenderingContext !== 'undefined';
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

    this._envPointsGroup = null;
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

    // Build View Matrix via Three.js Matrix4 matching exact LUKRIS eye-order:
    // T(0, 0, -eyeDist) * Scale?(z,z,1) * Rz(-rotZ) * Rx(rotX) * Ry(rotY) * T(-x, +y, -z)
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

      // Studio lighting so the solid 3D Render Camera & gizmos look crisp and dimensional
      const ambient = new THREE.AmbientLight(0xdbeafe, 0.9);
      scene.add(ambient);
      const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
      keyLight.position.set(1.2, 2.0, 1.8).normalize();
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0xfbbf24, 0.55);
      rimLight.position.set(-1.5, 0.6, -1.2).normalize();
      scene.add(rimLight);

      // Pooled dynamic two-octave world-anchored floor grid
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
      scene.add(gridLine);
      this._gridGeom = gridGeom;
      this._gridLine = gridLine;

      // Dedicated Fixed World Red X & Blue Z Floor Axes (world Z=0 & X=0)
      const axesGeom = new THREE.BufferGeometry();
      const axesPosAttr = new THREE.BufferAttribute(this._axesPosArr, 3);
      axesPosAttr.setUsage(THREE.DynamicDrawUsage);
      const axesColors = new Float32Array([
        1.0, 0.32, 0.32, 1.0, 0.32, 0.32, // Red X
        0.31, 0.545, 1.0, 0.31, 0.545, 1.0 // Blue Z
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
      scene.add(axesLine);
      this._axesGeom = axesGeom;
      this._axesLine = axesLine;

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

    // 1. Solid Cinema Body Housing
    const bodyGeom = new THREE.BoxGeometry(bw * 2, bh * 2, bodyDepth);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x243044,
      roughness: 0.45,
      metalness: 0.35
    });
    const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
    bodyMesh.position.set(0, 0, bodyCenterZ);
    group.add(bodyMesh);

    const bodyEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeom),
      new THREE.LineBasicMaterial({ color: 0xffc107, transparent: true, opacity: 0.92 })
    );
    bodyEdges.position.copy(bodyMesh.position);
    group.add(bodyEdges);

    // 2. Rear LCD Screen + Red REC Tally Light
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

    // 3. Gold/Amber 3D EVF Viewfinder Prism on roof
    const evfGeom = new THREE.BoxGeometry(u * 0.42, u * 0.24, u * 0.44);
    const evfMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.32,
      metalness: 0.25
    });
    const evfMesh = new THREE.Mesh(evfGeom, evfMat);
    evfMesh.position.set(0, bh + u * 0.12, zFront + u * 0.30);
    group.add(evfMesh);

    const evfEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(evfGeom),
      new THREE.LineBasicMaterial({ color: 0xffeda0, transparent: true, opacity: 0.95 })
    );
    evfEdges.position.copy(evfMesh.position);
    group.add(evfEdges);

    // 4. Tapered 4-Sided Matte Box Hood (Custom Indexed/Triangle BufferGeometry)
    const hoodVerts = new Float32Array([
      // Top
      -lw, lh, zFront,  lw, lh, zFront,  pw, ph, zPrism,
      -lw, lh, zFront,  pw, ph, zPrism,  -pw, ph, zPrism,
      // Right
      lw, lh, zFront,  lw, -lh, zFront,  pw, -ph, zPrism,
      lw, lh, zFront,  pw, -ph, zPrism,  pw, ph, zPrism,
      // Bottom
      lw, -lh, zFront,  -lw, -lh, zFront,  -pw, -ph, zPrism,
      lw, -lh, zFront,  -pw, -ph, zPrism,  pw, -ph, zPrism,
      // Left
      -lw, -lh, zFront,  -lw, lh, zFront,  -pw, ph, zPrism,
      -lw, -lh, zFront,  -pw, ph, zPrism,  -pw, -ph, zPrism
    ]);
    const hoodGeom = new THREE.BufferGeometry();
    hoodGeom.setAttribute('position', new THREE.BufferAttribute(hoodVerts, 3));
    hoodGeom.computeVertexNormals();
    const hoodMesh = new THREE.Mesh(
      hoodGeom,
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.4,
        metalness: 0.45,
        side: THREE.DoubleSide
      })
    );
    group.add(hoodMesh);

    const hoodEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(hoodGeom, 25),
      new THREE.LineBasicMaterial({ color: 0xffc107, transparent: true, opacity: 0.88 })
    );
    group.add(hoodEdges);

    // 5. Coated Optical Front Glass Disc (facing -Z forward)
    const glassGeom = new THREE.CircleGeometry(pw * 0.44, 24);
    const glassMesh = new THREE.Mesh(
      glassGeom,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide
      })
    );
    glassMesh.position.set(0, 0, zPrism - 0.8);
    group.add(glassMesh);

    // 6. Forward Sight Frustum Wireframe (8 segments: 4 front rectangle + 4 hood-to-frustum rays)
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

  /**
   * Renders world-anchored grid, Red X / Blue Z floor axes, and hardware depth-buffered 3D Render Camera rig
   * directly into the Three.js WebGL context and composites onto the overlay 2D canvas.
   * Returns true if Three.js rendered the frame, false if unavailable (so caller uses fallback).
   */
  renderSceneWorldToOverlay(octx, project, mats, renderCamPose, ow, oh, isSceneView) {
    if (!this.hasWebGL() || !this.renderer || !this.scene || !octx || ow <= 0 || oh <= 0) {
      return false;
    }

    if (this.canvas.width !== ow || this.canvas.height !== oh) {
      this.renderer.setSize(ow, oh, false);
    }

    // Sync Three.js camera projection & inverse-world directly from authoritative mats
    this.camera.projectionMatrix.fromArray(mats.projMat);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.camera.matrixWorldInverse.fromArray(mats.viewMat);
    this.camera.matrixWorld.copy(this.camera.matrixWorldInverse).invert();

    // Update world-anchored two-octave floor grid (without redrawing on world X=0 / Z=0)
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
    const floorY = -project.height * 0.45;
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

    // Fixed World Red X Axis (at world Z = 0) & Blue Z Axis (at world X = 0)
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

    // Render Camera Solid 3D Rig (visible only in Scene View)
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

    this.renderer.render(this.scene, this.camera);
    octx.drawImage(this.canvas, 0, 0, ow, oh);
    return true;
  }

  dispose() {
    try {
      this._gridGeom?.dispose?.();
      this._axesGeom?.dispose?.();
      this._renderCamFrustumGeom?.dispose?.();
      this.renderer?.dispose?.();
    } catch {}
    this.renderer = null;
    this.scene = null;
    this._initialized = false;
    this._webglAvailable = null;
  }
}

export const SharedThreeWorld = new ThreeWorldEngine();
