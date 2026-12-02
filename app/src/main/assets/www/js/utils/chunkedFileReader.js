/**
 * Chunked file reading helpers so large media/text/audio files are read in
 * small incremental blocks (default 256 KB) with event-loop yields between
 * blocks, keeping the WebView UI responsive without stalling on single-shot loads.
 */

export const DEFAULT_CHUNK_BYTES = 256 * 1024;

function yieldToMainThread() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function readBlobInChunks(fileOrBlob, options = {}) {
  const chunkSize = Math.max(32 * 1024, Math.min(2 * 1024 * 1024, Number(options.chunkBytes) || DEFAULT_CHUNK_BYTES));
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const doYield = typeof options.yieldFn === 'function' ? options.yieldFn : yieldToMainThread;
  const totalBytes = Math.max(0, Number(fileOrBlob?.size) || 0);
  if (!fileOrBlob || totalBytes === 0) {
    if (onProgress) onProgress(1, 0, 0);
    return [];
  }

  const chunks = [];
  let loadedBytes = 0;

  if (typeof fileOrBlob.stream === 'function' && totalBytes > chunkSize) {
    const reader = fileOrBlob.stream().getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          // Break unusually large stream buffers into smaller slices with yields
          let pos = 0;
          while (pos < value.byteLength) {
            const end = Math.min(pos + chunkSize, value.byteLength);
            const sub = pos === 0 && end === value.byteLength
              ? value
              : value.slice(pos, end);
            chunks.push(sub);
            loadedBytes += sub.byteLength;
            pos = end;
            if (onProgress) {
              onProgress(Math.min(1, loadedBytes / totalBytes), loadedBytes, totalBytes);
            }
            if (pos < value.byteLength) {
              await doYield();
            }
          }
          await doYield();
        }
      }
    } finally {
      try { reader.releaseLock(); } catch {}
    }
    if (onProgress) onProgress(1, loadedBytes, totalBytes);
    return chunks;
  }

  // Fallback for Blob/File without ReadableStream or small files: File.slice loop
  let offset = 0;
  while (offset < totalBytes) {
    const end = Math.min(offset + chunkSize, totalBytes);
    const slice = fileOrBlob.slice(offset, end);
    const buf = await slice.arrayBuffer();
    chunks.push(new Uint8Array(buf));
    offset = end;
    loadedBytes = offset;
    if (onProgress) {
      onProgress(Math.min(1, loadedBytes / totalBytes), loadedBytes, totalBytes);
    }
    if (offset < totalBytes) {
      await doYield();
    }
  }
  return chunks;
}

export async function readFileAsArrayBufferChunked(fileOrBlob, options = {}) {
  const chunks = await readBlobInChunks(fileOrBlob, options);
  let totalLen = 0;
  for (let i = 0; i < chunks.length; i++) totalLen += chunks[i].byteLength;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], pos);
    pos += chunks[i].byteLength;
  }
  return out.buffer;
}

export async function readFileAsTextChunked(fileOrBlob, options = {}) {
  const encoding = options.encoding || 'utf-8';
  const chunks = await readBlobInChunks(fileOrBlob, options);
  const decoder = new TextDecoder(encoding);
  let text = '';
  for (let i = 0; i < chunks.length; i++) {
    text += decoder.decode(chunks[i], { stream: i < chunks.length - 1 });
    if (i > 0 && i % 4 === 0) {
      await yieldToMainThread();
    }
  }
  text += decoder.decode();
  return text;
}

export async function readFileAsObjectUrlChunked(fileOrBlob, options = {}) {
  const mimeType = fileOrBlob?.type || options.mimeType || 'application/octet-stream';
  const chunks = await readBlobInChunks(fileOrBlob, options);
  const assembled = new Blob(chunks, { type: mimeType });
  return URL.createObjectURL(assembled);
}

export async function fetchArrayBufferChunked(url, options = {}) {
  const chunkSize = Math.max(32 * 1024, Math.min(2 * 1024 * 1024, Number(options.chunkBytes) || DEFAULT_CHUNK_BYTES));
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} reading ${url}`);
  }
  const contentLength = Number(resp.headers?.get?.('content-length')) || 0;
  if (!resp.body || typeof resp.body.getReader !== 'function') {
    const buf = await resp.arrayBuffer();
    if (onProgress) onProgress(1, buf.byteLength, buf.byteLength);
    return buf;
  }
  const reader = resp.body.getReader();
  const chunks = [];
  let loaded = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        let pos = 0;
        while (pos < value.byteLength) {
          const end = Math.min(pos + chunkSize, value.byteLength);
          const part = pos === 0 && end === value.byteLength
            ? value
            : value.slice(pos, end);
          chunks.push(part);
          loaded += part.byteLength;
          pos = end;
          if (onProgress) {
            const frac = contentLength > 0
              ? Math.min(0.99, loaded / contentLength)
              : loaded / (loaded + chunkSize * 4);
            onProgress(frac, loaded, contentLength || loaded);
          }
          if (pos < value.byteLength) {
            await yieldToMainThread();
          }
        }
        await yieldToMainThread();
      }
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  const out = new Uint8Array(loaded);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  if (onProgress) onProgress(1, loaded, contentLength || loaded);
  return out.buffer;
}
