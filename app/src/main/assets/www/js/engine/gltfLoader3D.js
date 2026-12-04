import * as THREE from '../../vendor/three/three.module.js';

const COMPONENT_TYPE_INFO = {
  5120: { ArrayCtor: Int8Array, size: 1, normDiv: 127 },
  5121: { ArrayCtor: Uint8Array, size: 1, normDiv: 255 },
  5122: { ArrayCtor: Int16Array, size: 2, normDiv: 32767 },
  5123: { ArrayCtor: Uint16Array, size: 2, normDiv: 65535 },
  5125: { ArrayCtor: Uint32Array, size: 4, normDiv: 4294967295 },
  5126: { ArrayCtor: Float32Array, size: 4, normDiv: 1 }
};

const TYPE_NUM_COMPONENTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16
};

const INTERPOLATION_MAP = {
  LINEAR: THREE.InterpolateLinear,
  STEP: THREE.InterpolateDiscrete,
  CUBICSPLINE: THREE.InterpolateLinear
};

function decodeBase64ToUint8Array(base64Str) {
  if (typeof atob === 'function') {
    const bin = atob(base64Str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64Str, 'base64'));
  }
  throw new Error('Base64 decoder unavailable');
}

function decodeDataUri(uri) {
  const m = String(uri || '').match(/^data:([^;,]*)(;base64)?,(.*)$/i);
  if (!m) return null;
  const mime = m[1] || 'application/octet-stream';
  const isB64 = Boolean(m[2]);
  const raw = m[3] || '';
  if (isB64) {
    return { mime, bytes: decodeBase64ToUint8Array(raw) };
  }
  const text = decodeURIComponent(raw);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return { mime, bytes };
}

/**
 * Parses a GLB v2 binary buffer into `{ gltf, binChunk }`.
 * Also handles raw UTF-8 JSON `.gltf` buffers seamlessly.
 */
export function parseGlbBuffer(arrayBuffer) {
  if (!(arrayBuffer instanceof ArrayBuffer)) {
    throw new Error('Expected ArrayBuffer for GLB/GLTF input');
  }
  if (arrayBuffer.byteLength < 12) {
    throw new Error('Buffer too small to be valid GLB or GLTF');
  }
  const view = new DataView(arrayBuffer);
  const magic = view.getUint32(0, true);
  // 0x46546C67 = 'glTF' little-endian
  if (magic !== 0x46546c67) {
    // Check if plain UTF-8 GLTF JSON
    const text = new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer)).trim();
    if (text.startsWith('{')) {
      const gltf = JSON.parse(text);
      return { gltf, binChunk: null };
    }
    throw new Error(`Invalid GLB magic header: 0x${magic.toString(16)}`);
  }

  const version = view.getUint32(4, true);
  if (version !== 2) {
    throw new Error(`Unsupported glTF binary version: ${version}`);
  }
  const totalLen = Math.min(arrayBuffer.byteLength, view.getUint32(8, true));

  let offset = 12;
  let gltf = null;
  let binChunk = null;

  while (offset + 8 <= totalLen) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    const chunkEnd = Math.min(totalLen, chunkStart + chunkLen);
    if (chunkType === 0x4e4f534a) {
      // 'JSON'
      const jsonBytes = new Uint8Array(arrayBuffer, chunkStart, chunkEnd - chunkStart);
      const jsonStr = new TextDecoder('utf-8').decode(jsonBytes);
      gltf = JSON.parse(jsonStr);
    } else if (chunkType === 0x004e4942 && !binChunk) {
      // 'BIN\0'
      binChunk = arrayBuffer.slice(chunkStart, chunkEnd);
    }
    offset = chunkStart + chunkLen;
  }

  if (!gltf || typeof gltf !== 'object') {
    throw new Error('GLB missing JSON chunk');
  }
  return { gltf, binChunk };
}

async function resolveGltfBuffers(gltf, binChunk, baseUrl = '') {
  const defs = Array.isArray(gltf?.buffers) ? gltf.buffers : [];
  const out = [];
  for (let i = 0; i < defs.length; i++) {
    const def = defs[i] || {};
    if (!def.uri && i === 0 && binChunk instanceof ArrayBuffer) {
      out.push(binChunk);
      continue;
    }
    if (typeof def.uri === 'string') {
      if (def.uri.startsWith('data:')) {
        const decoded = decodeDataUri(def.uri);
        out.push(decoded ? decoded.bytes.buffer : new ArrayBuffer(0));
        continue;
      }
      if (typeof fetch === 'function' && baseUrl) {
        try {
          const resolvedUrl = new URL(def.uri, baseUrl).href;
          const resp = await fetch(resolvedUrl);
          if (resp.ok) {
            out.push(await resp.arrayBuffer());
            continue;
          }
        } catch {}
      }
    }
    out.push(new ArrayBuffer(Number(def.byteLength) || 0));
  }
  return out;
}

function readAccessorArray(gltf, binBuffers, accessorIndex, forceFloat = false) {
  const accessor = gltf?.accessors?.[accessorIndex];
  if (!accessor) return null;

  const numComp = TYPE_NUM_COMPONENTS[accessor.type] || 1;
  const count = Math.max(0, Number(accessor.count) || 0);
  const compInfo = COMPONENT_TYPE_INFO[accessor.componentType];
  if (!compInfo) return null;

  const totalOut = count * numComp;
  const normalized = Boolean(accessor.normalized);
  const useFloat = forceFloat || normalized || accessor.componentType === 5126;
  const OutCtor = useFloat ? Float32Array : compInfo.ArrayCtor;
  const out = new OutCtor(totalOut);

  if (accessor.bufferView !== undefined && accessor.bufferView !== null) {
    const bv = gltf.bufferViews?.[accessor.bufferView];
    if (bv) {
      const buf = binBuffers[bv.buffer ?? 0];
      if (buf && buf.byteLength > 0) {
        const bvOffset = Number(bv.byteOffset) || 0;
        const accOffset = Number(accessor.byteOffset) || 0;
        const elemByteSize = compInfo.size * numComp;
        const stride = Number(bv.byteStride) > 0 ? Number(bv.byteStride) : elemByteSize;
        const dv = new DataView(buf);

        for (let i = 0; i < count; i++) {
          const rowStart = bvOffset + accOffset + i * stride;
          for (let c = 0; c < numComp; c++) {
            const p = rowStart + c * compInfo.size;
            if (p + compInfo.size > buf.byteLength) break;
            let val = 0;
            switch (accessor.componentType) {
              case 5120: val = dv.getInt8(p); break;
              case 5121: val = dv.getUint8(p); break;
              case 5122: val = dv.getInt16(p, true); break;
              case 5123: val = dv.getUint16(p, true); break;
              case 5125: val = dv.getUint32(p, true); break;
              case 5126: val = dv.getFloat32(p, true); break;
            }
            if (normalized && accessor.componentType !== 5126) {
              val = Math.max(-1, val / compInfo.normDiv);
            }
            out[i * numComp + c] = val;
          }
        }
      }
    }
  }

  // Sparse overrides
  if (accessor.sparse && accessor.sparse.count > 0) {
    const sparse = accessor.sparse;
    const sCount = sparse.count;
    const idxBv = gltf.bufferViews?.[sparse.indices?.bufferView];
    const valBv = gltf.bufferViews?.[sparse.values?.bufferView];
    const idxComp = COMPONENT_TYPE_INFO[sparse.indices?.componentType || 5123];
    if (idxBv && valBv && idxComp) {
      const idxBuf = binBuffers[idxBv.buffer ?? 0];
      const valBuf = binBuffers[valBv.buffer ?? 0];
      if (idxBuf && valBuf) {
        const idxDv = new DataView(idxBuf);
        const valDv = new DataView(valBuf);
        const idxBase = (Number(idxBv.byteOffset) || 0) + (Number(sparse.indices.byteOffset) || 0);
        const valBase = (Number(valBv.byteOffset) || 0) + (Number(sparse.values.byteOffset) || 0);
        for (let si = 0; si < sCount; si++) {
          const ip = idxBase + si * idxComp.size;
          const targetIdx = sparse.indices.componentType === 5125
            ? idxDv.getUint32(ip, true)
            : sparse.indices.componentType === 5121
              ? idxDv.getUint8(ip)
              : idxDv.getUint16(ip, true);
          if (targetIdx >= count) continue;
          for (let c = 0; c < numComp; c++) {
            const vp = valBase + (si * numComp + c) * compInfo.size;
            let v = 0;
            switch (accessor.componentType) {
              case 5120: v = valDv.getInt8(vp); break;
              case 5121: v = valDv.getUint8(vp); break;
              case 5122: v = valDv.getInt16(vp, true); break;
              case 5123: v = valDv.getUint16(vp, true); break;
              case 5125: v = valDv.getUint32(vp, true); break;
              case 5126: v = valDv.getFloat32(vp, true); break;
            }
            if (normalized && accessor.componentType !== 5126) {
              v = Math.max(-1, v / compInfo.normDiv);
            }
            out[targetIdx * numComp + c] = v;
          }
        }
      }
    }
  }

  return { data: out, numComp, count, componentType: accessor.componentType, normalized };
}

async function decodeGltfTextures(gltf, binBuffers, baseUrl = '') {
  const images = Array.isArray(gltf?.images) ? gltf.images : [];
  const decodedImages = new Array(images.length).fill(null);

  if (typeof document !== 'undefined' || typeof createImageBitmap === 'function') {
    await Promise.all(images.map(async (imgDef, idx) => {
      if (!imgDef) return;
      let blob = null;
      if (imgDef.bufferView !== undefined && imgDef.bufferView !== null) {
        const bv = gltf.bufferViews?.[imgDef.bufferView];
        const buf = bv ? binBuffers[bv.buffer ?? 0] : null;
        if (bv && buf) {
          const start = Number(bv.byteOffset) || 0;
          const len = Number(bv.byteLength) || 0;
          const slice = new Uint8Array(buf, start, Math.min(len, buf.byteLength - start));
          if (typeof Blob !== 'undefined') {
            blob = new Blob([slice], { type: imgDef.mimeType || 'image/png' });
          }
        }
      } else if (typeof imgDef.uri === 'string') {
        if (imgDef.uri.startsWith('data:')) {
          const decoded = decodeDataUri(imgDef.uri);
          if (decoded && typeof Blob !== 'undefined') {
            blob = new Blob([decoded.bytes], { type: imgDef.mimeType || decoded.mime || 'image/png' });
          }
        } else if (typeof fetch === 'function' && baseUrl) {
          try {
            const res = await fetch(new URL(imgDef.uri, baseUrl).href);
            if (res.ok) blob = await res.blob();
          } catch {}
        }
      }
      if (!blob) return;

      try {
        if (typeof createImageBitmap === 'function') {
          decodedImages[idx] = await createImageBitmap(blob);
          return;
        }
      } catch {}

      if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
        await new Promise((resolve) => {
          const objUrl = URL.createObjectURL(blob);
          const im = new Image();
          im.onload = () => {
            decodedImages[idx] = im;
            URL.revokeObjectURL(objUrl);
            resolve();
          };
          im.onerror = () => {
            URL.revokeObjectURL(objUrl);
            resolve();
          };
          im.src = objUrl;
        });
      }
    }));
  }

  const textures = Array.isArray(gltf?.textures) ? gltf.textures : [];
  return textures.map((texDef) => {
    const img = texDef?.source !== undefined ? decodedImages[texDef.source] : null;
    if (!img) return null;
    const tex = new THREE.Texture(img);
    tex.flipY = false; // glTF UV convention
    const sampler = texDef?.sampler !== undefined ? gltf.samplers?.[texDef.sampler] : null;
    if (sampler) {
      const wrapMap = {
        33071: THREE.ClampToEdgeWrapping,
        33648: THREE.MirroredRepeatWrapping,
        10497: THREE.RepeatWrapping
      };
      tex.wrapS = wrapMap[sampler.wrapS] || THREE.RepeatWrapping;
      tex.wrapT = wrapMap[sampler.wrapT] || THREE.RepeatWrapping;
    } else {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    tex.needsUpdate = true;
    return tex;
  });
}

function cloneTextureWithColorSpace(tex, colorSpace) {
  if (!tex) return null;
  if (tex.colorSpace === colorSpace) return tex;
  const copy = tex.clone();
  copy.colorSpace = colorSpace;
  copy.needsUpdate = true;
  return copy;
}

function buildGltfMaterial(matDef, textures) {
  if (!matDef) {
    return new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.45,
      metalness: 0.15
    });
  }
  const pbr = matDef.pbrMetallicRoughness || {};
  const baseCol = Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor : [1, 1, 1, 1];
  const color = new THREE.Color(baseCol[0] ?? 1, baseCol[1] ?? 1, baseCol[2] ?? 1);
  const opacity = baseCol[3] ?? 1;
  const alphaMode = matDef.alphaMode || 'OPAQUE';
  const transparent = alphaMode === 'BLEND' || opacity < 0.99;
  const side = matDef.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
  const isUnlit = Boolean(matDef.extensions?.KHR_materials_unlit);

  const mapTex = pbr.baseColorTexture?.index !== undefined
    ? cloneTextureWithColorSpace(textures[pbr.baseColorTexture.index], THREE.SRGBColorSpace)
    : null;

  if (isUnlit) {
    return new THREE.MeshBasicMaterial({
      color,
      map: mapTex,
      transparent,
      opacity,
      alphaTest: alphaMode === 'MASK' ? (matDef.alphaCutoff ?? 0.5) : 0,
      side
    });
  }

  const mrTex = pbr.metallicRoughnessTexture?.index !== undefined
    ? cloneTextureWithColorSpace(textures[pbr.metallicRoughnessTexture.index], THREE.NoColorSpace)
    : null;
  const normalTex = matDef.normalTexture?.index !== undefined
    ? cloneTextureWithColorSpace(textures[matDef.normalTexture.index], THREE.NoColorSpace)
    : null;
  const emissiveTex = matDef.emissiveTexture?.index !== undefined
    ? cloneTextureWithColorSpace(textures[matDef.emissiveTexture.index], THREE.SRGBColorSpace)
    : null;
  const aoTex = matDef.occlusionTexture?.index !== undefined
    ? cloneTextureWithColorSpace(textures[matDef.occlusionTexture.index], THREE.NoColorSpace)
    : null;

  const em = Array.isArray(matDef.emissiveFactor) ? matDef.emissiveFactor : [0, 0, 0];
  const mat = new THREE.MeshStandardMaterial({
    color,
    metalness: pbr.metallicFactor ?? 1.0,
    roughness: pbr.roughnessFactor ?? 1.0,
    map: mapTex,
    metalnessMap: mrTex,
    roughnessMap: mrTex,
    normalMap: normalTex,
    emissive: new THREE.Color(em[0] || 0, em[1] || 0, em[2] || 0),
    emissiveMap: emissiveTex,
    aoMap: aoTex,
    transparent,
    opacity,
    alphaTest: alphaMode === 'MASK' ? (matDef.alphaCutoff ?? 0.5) : 0,
    side
  });
  if (normalTex && matDef.normalTexture?.scale !== undefined) {
    mat.normalScale.set(matDef.normalTexture.scale, matDef.normalTexture.scale);
  }
  return mat;
}

/**
 * Builds a complete Three.js hierarchy + Skeletons + AnimationClips from parsed GLTF JSON + binary buffers.
 */
export async function buildThreeFromGltfJson(gltf, binBuffers = [], options = {}) {
  const textures = options.skipTextures ? [] : await decodeGltfTextures(gltf, binBuffers, options.baseUrl || '');
  const materials = (Array.isArray(gltf?.materials) ? gltf.materials : []).map((m) => buildGltfMaterial(m, textures));
  const defaultMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.15 });

  let meshCount = 0;
  let vertexCount = 0;
  let hasSkinning = false;

  const nodes = Array.isArray(gltf?.nodes) ? gltf.nodes : [];
  const threeNodes = nodes.map((nd, idx) => {
    let obj = null;
    const isJoint = Array.isArray(gltf?.skins) && gltf.skins.some((s) => Array.isArray(s.joints) && s.joints.includes(idx));
    if (isJoint && nd.mesh === undefined) {
      obj = new THREE.Bone();
    } else if (nd.mesh !== undefined && gltf.meshes?.[nd.mesh]) {
      const meshDef = gltf.meshes[nd.mesh];
      const prims = Array.isArray(meshDef.primitives) ? meshDef.primitives : [];
      const builtPrims = [];

      for (const prim of prims) {
        const mode = prim.mode ?? 4;
        if (mode !== 4) continue; // Only TRIANGLES
        const attrs = prim.attributes || {};
        if (attrs.POSITION === undefined) continue;

        const geom = new THREE.BufferGeometry();
        const pos = readAccessorArray(gltf, binBuffers, attrs.POSITION, true);
        if (!pos || pos.count === 0) continue;
        geom.setAttribute('position', new THREE.BufferAttribute(pos.data, 3));
        vertexCount += pos.count;

        if (attrs.NORMAL !== undefined) {
          const norm = readAccessorArray(gltf, binBuffers, attrs.NORMAL, true);
          if (norm) geom.setAttribute('normal', new THREE.BufferAttribute(norm.data, 3));
        }
        if (attrs.TEXCOORD_0 !== undefined) {
          const uv = readAccessorArray(gltf, binBuffers, attrs.TEXCOORD_0, true);
          if (uv) geom.setAttribute('uv', new THREE.BufferAttribute(uv.data, 2));
        }
        if (attrs.COLOR_0 !== undefined) {
          const col = readAccessorArray(gltf, binBuffers, attrs.COLOR_0, true);
          if (col) geom.setAttribute('color', new THREE.BufferAttribute(col.data, col.numComp));
        }
        if (attrs.JOINTS_0 !== undefined) {
          const joints = readAccessorArray(gltf, binBuffers, attrs.JOINTS_0, false);
          if (joints) geom.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(joints.data), 4));
        }
        if (attrs.WEIGHTS_0 !== undefined) {
          const weights = readAccessorArray(gltf, binBuffers, attrs.WEIGHTS_0, true);
          if (weights) geom.setAttribute('skinWeight', new THREE.BufferAttribute(weights.data, 4));
        }
        if (prim.indices !== undefined) {
          const idxAcc = readAccessorArray(gltf, binBuffers, prim.indices, false);
          if (idxAcc) {
            const idxArr = idxAcc.data instanceof Uint32Array || idxAcc.data instanceof Uint16Array
              ? idxAcc.data
              : new Uint32Array(idxAcc.data);
            geom.setIndex(new THREE.BufferAttribute(idxArr, 1));
          }
        }
        if (!geom.attributes.normal) {
          geom.computeVertexNormals();
        }
        geom.computeBoundingSphere();
        geom.computeBoundingBox();

        const mat = prim.material !== undefined && materials[prim.material]
          ? materials[prim.material]
          : defaultMat;
        if (geom.attributes.color && !mat.vertexColors) {
          mat.vertexColors = true;
          mat.needsUpdate = true;
        }
        const isSkinned = nd.skin !== undefined && geom.attributes.skinIndex && geom.attributes.skinWeight;
        const m = isSkinned ? new THREE.SkinnedMesh(geom, mat) : new THREE.Mesh(geom, mat);
        m.castShadow = true;
        m.receiveShadow = true;
        if (isSkinned) {
          hasSkinning = true;
          m.userData._gltfSkinIndex = nd.skin;
        }
        meshCount++;
        builtPrims.push(m);
      }

      if (builtPrims.length === 1 && !isJoint) {
        obj = builtPrims[0];
      } else {
        obj = isJoint ? new THREE.Bone() : new THREE.Group();
        for (const bp of builtPrims) obj.add(bp);
      }
    } else {
      obj = new THREE.Group();
    }

    obj.name = nd.name || `node_${idx}`;
    obj.userData._gltfNodeIndex = idx;

    if (Array.isArray(nd.matrix) && nd.matrix.length === 16) {
      const m = new THREE.Matrix4().fromArray(nd.matrix);
      m.decompose(obj.position, obj.quaternion, obj.scale);
    } else {
      if (Array.isArray(nd.translation) && nd.translation.length >= 3) {
        obj.position.set(nd.translation[0], nd.translation[1], nd.translation[2]);
      }
      if (Array.isArray(nd.rotation) && nd.rotation.length >= 4) {
        obj.quaternion.set(nd.rotation[0], nd.rotation[1], nd.rotation[2], nd.rotation[3]);
      }
      if (Array.isArray(nd.scale) && nd.scale.length >= 3) {
        obj.scale.set(nd.scale[0], nd.scale[1], nd.scale[2]);
      }
    }
    return obj;
  });

  // Wire parent-child hierarchy
  const hasParent = new Array(nodes.length).fill(false);
  for (let i = 0; i < nodes.length; i++) {
    const children = Array.isArray(nodes[i]?.children) ? nodes[i].children : [];
    for (const ci of children) {
      if (threeNodes[ci] && ci !== i) {
        threeNodes[i].add(threeNodes[ci]);
        hasParent[ci] = true;
      }
    }
  }

  // Build scene wrapper
  const modelContent = new THREE.Group();
  modelContent.name = 'gltf_content';
  const sceneIdx = gltf.scene ?? 0;
  const sceneDef = gltf.scenes?.[sceneIdx];
  const rootIndices = Array.isArray(sceneDef?.nodes)
    ? sceneDef.nodes
    : threeNodes.map((_, idx) => (!hasParent[idx] ? idx : -1)).filter((x) => x >= 0);

  for (const ri of rootIndices) {
    if (threeNodes[ri]) modelContent.add(threeNodes[ri]);
  }

  // Bind SkinnedMeshes to Skeletons
  if (Array.isArray(gltf?.skins) && gltf.skins.length > 0) {
    const skeletons = gltf.skins.map((skinDef) => {
      const bones = (skinDef.joints || []).map((jIdx) => threeNodes[jIdx]).filter(Boolean);
      const invMats = [];
      if (skinDef.inverseBindMatrices !== undefined) {
        const ibmAcc = readAccessorArray(gltf, binBuffers, skinDef.inverseBindMatrices, true);
        if (ibmAcc) {
          for (let bi = 0; bi < bones.length; bi++) {
            const mat = new THREE.Matrix4();
            if ((bi + 1) * 16 <= ibmAcc.data.length) {
              mat.fromArray(ibmAcc.data, bi * 16);
            }
            invMats.push(mat);
          }
        }
      }
      return new THREE.Skeleton(bones, invMats);
    });

    modelContent.updateMatrixWorld(true);
    modelContent.traverse((obj) => {
      if (obj.isSkinnedMesh && obj.userData._gltfSkinIndex !== undefined) {
        const sk = skeletons[obj.userData._gltfSkinIndex];
        if (sk) {
          obj.bind(sk, new THREE.Matrix4());
        }
      }
    });
  }

  // Build AnimationClips
  const animations = [];
  if (Array.isArray(gltf?.animations)) {
    for (let ai = 0; ai < gltf.animations.length; ai++) {
      const animDef = gltf.animations[ai];
      const tracks = [];
      const samplers = animDef.samplers || [];
      for (const ch of (animDef.channels || [])) {
        const sampler = samplers[ch.sampler];
        const targetNodeIdx = ch.target?.node;
        const targetPath = ch.target?.path;
        if (!sampler || targetNodeIdx === undefined || !threeNodes[targetNodeIdx]) continue;
        const targetNode = threeNodes[targetNodeIdx];
        const inputAcc = readAccessorArray(gltf, binBuffers, sampler.input, true);
        const outputAcc = readAccessorArray(gltf, binBuffers, sampler.output, true);
        if (!inputAcc || !outputAcc || inputAcc.count === 0) continue;

        const times = inputAcc.data;
        let values = outputAcc.data;
        const interp = INTERPOLATION_MAP[sampler.interpolation] || THREE.InterpolateLinear;
        // For CUBICSPLINE, sample only the value segment (offset +stride)
        if (sampler.interpolation === 'CUBICSPLINE') {
          const strideComp = outputAcc.numComp;
          const packed = new Float32Array(times.length * strideComp);
          for (let ti = 0; ti < times.length; ti++) {
            const srcBase = (ti * 3 + 1) * strideComp;
            for (let c = 0; c < strideComp; c++) {
              packed[ti * strideComp + c] = values[srcBase + c] ?? 0;
            }
          }
          values = packed;
        }

        const nodeUuid = targetNode.uuid;
        if (targetPath === 'translation') {
          tracks.push(new THREE.VectorKeyframeTrack(`${nodeUuid}.position`, times, values, interp));
        } else if (targetPath === 'rotation') {
          tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeUuid}.quaternion`, times, values, interp));
        } else if (targetPath === 'scale') {
          tracks.push(new THREE.VectorKeyframeTrack(`${nodeUuid}.scale`, times, values, interp));
        }
      }
      if (tracks.length > 0) {
        animations.push(new THREE.AnimationClip(animDef.name || `Clip ${ai + 1}`, -1, tracks));
      }
    }
  }

  // Auto-normalize model bounds so any imported GLB fits the studio stage cleanly
  const root = new THREE.Group();
  root.name = 'gltf_root';
  root.add(modelContent);
  modelContent.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(modelContent);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  let normScale = 1;
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const targetSize = Math.max(40, Number(options.targetSize) || 340);
    normScale = targetSize / maxDim;
    modelContent.scale.multiplyScalar(normScale);
    modelContent.position.set(
      -center.x * normScale,
      -center.y * normScale,
      -center.z * normScale
    );
  }

  const dispose = () => {
    root.traverse((obj) => {
      try { obj.geometry?.dispose?.(); } catch {}
      try {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
        else obj.material?.dispose?.();
      } catch {}
    });
    for (const tex of textures) {
      try { tex?.dispose?.(); } catch {}
    }
  };

  return {
    scene: root,
    animations,
    stats: {
      meshCount,
      vertexCount,
      materialCount: materials.length,
      hasSkinning,
      normScale,
      bounds: { x: size.x * normScale, y: size.y * normScale, z: size.z * normScale },
      animClips: animations.map((c, idx) => ({ index: idx, name: c.name, duration: Number(c.duration.toFixed(3)) }))
    },
    dispose
  };
}

const _modelBinaryCache = new Map();

/**
 * Fetches (and caches raw parsed chunks) and instantiates an independent Three.js model instance per caller.
 */
export async function loadGltfModelFromUrl(url, options = {}) {
  if (!url) throw new Error('Model URL is empty');
  let cached = _modelBinaryCache.get(url);
  if (!cached) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} loading model`);
    const arrayBuffer = await resp.arrayBuffer();
    const { gltf, binChunk } = parseGlbBuffer(arrayBuffer);
    const binBuffers = await resolveGltfBuffers(gltf, binChunk, url);
    cached = { gltf, binBuffers, baseUrl: url };
    _modelBinaryCache.set(url, cached);
    if (_modelBinaryCache.size > 16) {
      const oldest = _modelBinaryCache.keys().next().value;
      _modelBinaryCache.delete(oldest);
    }
  }
  return buildThreeFromGltfJson(cached.gltf, cached.binBuffers, {
    ...options,
    baseUrl: cached.baseUrl
  });
}

export function clearGltfModelCache(url = null) {
  if (url) _modelBinaryCache.delete(url);
  else _modelBinaryCache.clear();
}
