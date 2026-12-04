/**
 * Animated WebP + GIF87a/89a frame-by-frame decoder.
 * Uses hardware-backed WebCodecs ImageDecoder when available (supporting Noto animated WebP & Openverse GIFs),
 * with pure-JS GIF LZW fallback and static bitmap fallback.
 * Stamps `_mfVersion` on each frame canvas so Native GPU Preview & GL Export only upload when frames advance.
 */

export function detectAnimatedImageMime(bytes, url = '') {
  if (bytes && bytes.length >= 12) {
    // RIFF....WEBP
    if (
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    // GIF87a / GIF89a
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return 'image/gif';
    }
    // PNG / APNG
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png';
    }
  }
  const clean = String(url || '').split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.png')) return 'image/png';
  return '';
}

async function decodeViaImageDecoder(buf, mime, verPrefix) {
  if (typeof ImageDecoder !== 'function' || !mime) return null;
  const supported = await ImageDecoder.isTypeSupported(mime).catch(() => false);
  if (!supported) return null;

  const decoder = new ImageDecoder({ data: buf, type: mime });
  try {
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const rawCount = Math.max(1, Number(track?.frameCount) || 1);
    const frameCount = Math.min(240, rawCount);
    const maxSide = frameCount > 75 ? 320 : 480;

    const frames = [];
    let targetW = 0;
    let targetH = 0;
    let totalMs = 0;

    for (let i = 0; i < frameCount; i++) {
      const res = await decoder.decode({ frameIndex: i });
      const vf = res?.image;
      if (!vf) continue;
      try {
        const srcW = Math.max(2, Number(vf.displayWidth || vf.codedWidth) || 512);
        const srcH = Math.max(2, Number(vf.displayHeight || vf.codedHeight) || 512);
        if (targetW === 0 || targetH === 0) {
          const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
          targetW = Math.max(2, Math.round(srcW * scale));
          targetH = Math.max(2, Math.round(srcH * scale));
        }
        const frameCanvas = document.createElement('canvas');
        frameCanvas.width = targetW;
        frameCanvas.height = targetH;
        const fctx = frameCanvas.getContext('2d');
        fctx.clearRect(0, 0, targetW, targetH);
        fctx.drawImage(vf, 0, 0, targetW, targetH);
        frameCanvas._mfVersion = `${verPrefix}_f${i}`;

        const rawDurUs = Number(vf.duration) || 0;
        const delayMs = rawDurUs > 0 ? Math.max(20, Math.round(rawDurUs / 1000)) : 40;
        frames.push({
          canvas: frameCanvas,
          startMs: totalMs,
          endMs: totalMs + delayMs
        });
        totalMs += delayMs;
      } finally {
        try { vf.close(); } catch {}
      }
    }

    if (frames.length === 0) return null;
    return {
      width: targetW,
      height: targetH,
      frames,
      totalMs: Math.max(40, totalMs)
    };
  } finally {
    try { decoder.close(); } catch {}
  }
}

export async function decodeAnimatedGif(url, options = {}) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const buf = new Uint8Array(await resp.arrayBuffer());
  const headerMime = String(resp.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
  const mime = detectAnimatedImageMime(buf, url) || headerMime;
  const verPrefix = String(options.cacheKey || Date.now().toString(36)).replace(/[^a-zA-Z0-9_-]/g, '').slice(-24) || 'stk';

  // Prefer hardware/native Chromium ImageDecoder for Animated WebP, GIF & APNG
  if (mime === 'image/webp' || mime === 'image/gif' || mime === 'image/png') {
    try {
      const nativeDecoded = await decodeViaImageDecoder(buf, mime, verPrefix);
      if (nativeDecoded && nativeDecoded.frames?.length > 0) {
        return nativeDecoded;
      }
    } catch {
      // Fall through to pure-JS GIF parser or static fallback
    }
  }

  const sig = String.fromCharCode(...buf.subarray(0, 6));
  if (!sig.startsWith('GIF')) {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(new Blob([buf], { type: mime || 'image/webp' }));
      try {
        const w = Math.max(2, Math.min(512, bmp.width || 512));
        const h = Math.max(2, Math.min(512, bmp.height || 512));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(bmp, 0, 0, w, h);
        c._mfVersion = `${verPrefix}_f0`;
        return {
          width: w,
          height: h,
          frames: [{ canvas: c, startMs: 0, endMs: 100 }],
          totalMs: 100
        };
      } finally {
        try { bmp.close(); } catch {}
      }
    }
    throw new Error('Unsupported animated image format');
  }

  let pos = 6;
  const readByte = () => (pos < buf.length ? buf[pos++] : 0);
  const readU16 = () => {
    const lo = pos < buf.length ? buf[pos++] : 0;
    const hi = pos < buf.length ? buf[pos++] : 0;
    return lo | (hi << 8);
  };
  const readSubBlocks = () => {
    const chunks = [];
    let total = 0;
    while (pos < buf.length) {
      const len = readByte();
      if (len === 0) break;
      const end = Math.min(buf.length, pos + len);
      const slice = buf.subarray(pos, end);
      chunks.push(slice);
      total += slice.length;
      pos = end;
    }
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  };

  const width = readU16();
  const height = readU16();
  const packed = readByte();
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = 1 << ((packed & 0x07) + 1);
  readByte(); // bg index
  readByte(); // aspect

  let gct = null;
  if (hasGct) {
    gct = buf.subarray(pos, pos + gctSize * 3);
    pos += gctSize * 3;
  }

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d', { willReadFrequently: true });

  const frames = [];
  let delayMs = 100;
  let transparentIndex = -1;
  let disposal = 0;
  let totalMs = 0;

  while (pos < buf.length) {
    const block = readByte();
    if (block === 0x3b) break; // Trailer
    if (block === 0x21) {
      const label = readByte();
      if (label === 0xf9) {
        readByte(); // block size (4)
        const gcePacked = readByte();
        disposal = (gcePacked >> 2) & 0x07;
        const hasTrans = (gcePacked & 0x01) !== 0;
        delayMs = Math.max(20, readU16() * 10);
        const tIdx = readByte();
        transparentIndex = hasTrans ? tIdx : -1;
        readByte(); // terminator
      } else {
        readSubBlocks();
      }
    } else if (block === 0x2c) {
      const left = readU16();
      const top = readU16();
      const fw = readU16();
      const fh = readU16();
      const imgPacked = readByte();
      const hasLct = (imgPacked & 0x80) !== 0;
      const interlaced = (imgPacked & 0x40) !== 0;
      const lctSize = 1 << ((imgPacked & 0x07) + 1);

      let colorTable = gct;
      if (hasLct) {
        colorTable = buf.subarray(pos, pos + lctSize * 3);
        pos += lctSize * 3;
      }

      const minCodeSize = readByte();
      const compressed = readSubBlocks();
      const indices = lzwDecode(minCodeSize, compressed, fw * fh);

      let prevBackup = null;
      if (disposal === 3) {
        prevBackup = compCtx.getImageData(0, 0, width, height);
      }

      const imgData = compCtx.createImageData(fw, fh);
      const data = imgData.data;

      const rowOrder = interlaced ? buildInterlaceRows(fh) : null;
      const ctLen = colorTable ? colorTable.length : 0;
      for (let y = 0; y < fh; y++) {
        const destY = rowOrder ? rowOrder[y] : y;
        if (destY >= fh) continue;
        for (let x = 0; x < fw; x++) {
          const idx = indices[y * fw + x];
          if (idx === transparentIndex) continue;
          const p = (destY * fw + x) * 4;
          const cOff = idx * 3;
          if (colorTable && cOff + 2 < ctLen) {
            data[p] = colorTable[cOff];
            data[p + 1] = colorTable[cOff + 1];
            data[p + 2] = colorTable[cOff + 2];
          } else {
            data[p] = idx;
            data[p + 1] = idx;
            data[p + 2] = idx;
          }
          data[p + 3] = 255;
        }
      }

      // Draw patch onto composite canvas
      const patchCanvas = document.createElement('canvas');
      patchCanvas.width = fw;
      patchCanvas.height = fh;
      patchCanvas.getContext('2d').putImageData(imgData, 0, 0);
      compCtx.drawImage(patchCanvas, left, top);

      // Snapshot composited frame
      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = width;
      frameCanvas.height = height;
      frameCanvas.getContext('2d').drawImage(compCanvas, 0, 0);
      frameCanvas._mfVersion = `${verPrefix}_f${frames.length}`;

      frames.push({
        canvas: frameCanvas,
        startMs: totalMs,
        endMs: totalMs + delayMs
      });
      totalMs += delayMs;

      if (disposal === 2) {
        compCtx.clearRect(left, top, fw, fh);
      } else if (disposal === 3 && prevBackup) {
        compCtx.putImageData(prevBackup, 0, 0);
      }

      disposal = 0;
      transparentIndex = -1;
      delayMs = 100;
    } else {
      break;
    }
  }

  return { width, height, frames, totalMs: Math.max(100, totalMs) };
}

function buildInterlaceRows(height) {
  const rows = [];
  const passes = [[0, 8], [4, 8], [2, 4], [1, 2]];
  for (const [start, step] of passes) {
    for (let y = start; y < height; y += step) rows.push(y);
  }
  return rows;
}

function lzwDecode(minCodeSize, data, pixelCount) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);
  const out = new Uint8Array(pixelCount);

  const reset = () => {
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
    for (let i = 0; i < clearCode; i++) {
      prefix[i] = -1;
      suffix[i] = i;
    }
  };
  reset();

  let bitPos = 0;
  const readCode = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const byteIdx = bitPos >> 3;
      if (byteIdx >= data.length) return eoiCode;
      const bit = (data[byteIdx] >> (bitPos & 7)) & 1;
      code |= bit << i;
      bitPos++;
    }
    return code;
  };

  let outPos = 0;
  let oldCode = -1;
  let firstChar = 0;

  while (outPos < pixelCount) {
    const code = readCode();
    if (code === eoiCode) break;
    if (code === clearCode) {
      reset();
      oldCode = -1;
      continue;
    }

    let inCode = code;
    let sp = 0;
    if (code >= nextCode) {
      stack[sp++] = firstChar;
      inCode = oldCode;
    }
    while (inCode >= clearCode && sp < 4095) {
      stack[sp++] = suffix[inCode];
      inCode = prefix[inCode];
    }
    firstChar = suffix[inCode];
    stack[sp++] = firstChar;

    for (let i = sp - 1; i >= 0 && outPos < pixelCount; i--) {
      out[outPos++] = stack[i];
    }

    if (oldCode !== -1 && nextCode < 4096) {
      prefix[nextCode] = oldCode;
      suffix[nextCode] = firstChar;
      nextCode++;
      if (nextCode === (1 << codeSize) && codeSize < 12) {
        codeSize++;
      }
    }
    oldCode = code;
  }
  return out;
}
