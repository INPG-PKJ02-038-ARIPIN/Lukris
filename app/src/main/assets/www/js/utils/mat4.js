export const Mat4 = {
  identity() {
    return new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  },

  multiply(a, b) {
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      const b0 = b[col * 4];
      const b1 = b[col * 4 + 1];
      const b2 = b[col * 4 + 2];
      const b3 = b[col * 4 + 3];
      out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  },

  perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, (2 * far * near) * nf, 0
    ]);
  },

  ortho(left, right, bottom, top, near, far) {
    const lr = 1 / (left - right);
    const bt = 1 / (bottom - top);
    const nf = 1 / (near - far);
    return new Float32Array([
      -2 * lr, 0, 0, 0,
      0, -2 * bt, 0, 0,
      0, 0, 2 * nf, 0,
      (left + right) * lr, (top + bottom) * bt, (far + near) * nf, 1
    ]);
  },

  translate(m, x, y, z) {
    const t = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      x, y, z, 1
    ]);
    return this.multiply(m, t);
  },

  scale(m, sx, sy, sz = 1) {
    const s = new Float32Array([
      sx, 0, 0, 0,
      0, sy, 0, 0,
      0, 0, sz, 0,
      0, 0, 0, 1
    ]);
    return this.multiply(m, s);
  },

  rotateX(m, rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const r = new Float32Array([
      1, 0, 0, 0,
      0, c, s, 0,
      0, -s, c, 0,
      0, 0, 0, 1
    ]);
    return this.multiply(m, r);
  },

  rotateY(m, rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const r = new Float32Array([
      c, 0, -s, 0,
      0, 1, 0, 0,
      s, 0, c, 0,
      0, 0, 0, 1
    ]);
    return this.multiply(m, r);
  },

  rotateZ(m, rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const r = new Float32Array([
      c, s, 0, 0,
      -s, c, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
    return this.multiply(m, r);
  },

  identityInto(out) {
    out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = 1; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = 1; out[11] = 0;
    out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
    return out;
  },

  copyInto(out, src) {
    out.set(src);
    return out;
  },

  multiplyInto(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    let b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
    out[0] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;

    b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
    out[4] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[5] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[6] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[7] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;

    b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
    out[8]  = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[9]  = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[10] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[11] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;

    b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
    out[12] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[13] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[14] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[15] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
    return out;
  },

  perspectiveInto(out, fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
    out[12] = 0; out[13] = 0; out[14] = (2 * far * near) * nf; out[15] = 0;
    return out;
  },

  orthoInto(out, left, right, bottom, top, near, far) {
    const lr = 1 / (left - right);
    const bt = 1 / (bottom - top);
    const nf = 1 / (near - far);
    out[0] = -2 * lr; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = -2 * bt; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = 2 * nf; out[11] = 0;
    out[12] = (left + right) * lr;
    out[13] = (top + bottom) * bt;
    out[14] = (far + near) * nf;
    out[15] = 1;
    return out;
  },

  translateInPlace(m, x, y, z) {
    if (x === 0 && y === 0 && z === 0) return m;
    m[12] += m[0] * x + m[4] * y + m[8]  * z;
    m[13] += m[1] * x + m[5] * y + m[9]  * z;
    m[14] += m[2] * x + m[6] * y + m[10] * z;
    m[15] += m[3] * x + m[7] * y + m[11] * z;
    return m;
  },

  scaleInPlace(m, sx, sy, sz = 1) {
    if (sx !== 1) {
      m[0] *= sx; m[1] *= sx; m[2] *= sx; m[3] *= sx;
    }
    if (sy !== 1) {
      m[4] *= sy; m[5] *= sy; m[6] *= sy; m[7] *= sy;
    }
    if (sz !== 1) {
      m[8] *= sz; m[9] *= sz; m[10] *= sz; m[11] *= sz;
    }
    return m;
  },

  rotateXInPlace(m, rad) {
    if (rad === 0) return m;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7];
    const m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
    m[4]  = m4 * c + m8  * s;
    m[5]  = m5 * c + m9  * s;
    m[6]  = m6 * c + m10 * s;
    m[7]  = m7 * c + m11 * s;
    m[8]  = m8  * c - m4 * s;
    m[9]  = m9  * c - m5 * s;
    m[10] = m10 * c - m6 * s;
    m[11] = m11 * c - m7 * s;
    return m;
  },

  rotateYInPlace(m, rad) {
    if (rad === 0) return m;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
    const m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
    m[0]  = m0 * c - m8  * s;
    m[1]  = m1 * c - m9  * s;
    m[2]  = m2 * c - m10 * s;
    m[3]  = m3 * c - m11 * s;
    m[8]  = m0 * s + m8  * c;
    m[9]  = m1 * s + m9  * c;
    m[10] = m2 * s + m10 * c;
    m[11] = m3 * s + m11 * c;
    return m;
  },

  rotateZInPlace(m, rad) {
    if (rad === 0) return m;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
    const m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7];
    m[0] = m0 * c + m4 * s;
    m[1] = m1 * c + m5 * s;
    m[2] = m2 * c + m6 * s;
    m[3] = m3 * c + m7 * s;
    m[4] = m4 * c - m0 * s;
    m[5] = m5 * c - m1 * s;
    m[6] = m6 * c - m2 * s;
    m[7] = m7 * c - m3 * s;
    return m;
  }
};
