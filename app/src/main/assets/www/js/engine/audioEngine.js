import { KeyframeEngine } from './keyframeEngine.js';
import { TimelineEngine } from './timelineEngine.js';
import { fetchArrayBufferChunked } from '../utils/chunkedFileReader.js';

export function detectBeatsFromPcm(samples, sampleRate, fps = 30, startFrame = 0, sensitivity = 0.65, offsetSec = 0, maxDurSec = Infinity) {
  if (!samples || samples.length === 0 || !sampleRate) return [];
  const winSize = Math.max(256, Math.round(sampleRate * 0.02)); // 20ms energy window
  const startSample = Math.max(0, Math.floor(offsetSec * sampleRate));
  const endSample = isFinite(maxDurSec)
    ? Math.min(samples.length, startSample + Math.ceil(maxDurSec * sampleRate))
    : samples.length;
  if (endSample - startSample < winSize * 2) return [];

  const energies = [];
  for (let i = startSample; i + winSize <= endSample; i += winSize) {
    let sumSq = 0;
    for (let j = 0; j < winSize; j++) {
      const s = samples[i + j];
      sumSq += s * s;
    }
    energies.push(Math.sqrt(sumSq / winSize));
  }

  const radius = 12; // ~240ms local energy average
  const mult = 1.85 - Math.max(0.1, Math.min(0.95, sensitivity)) * 0.7; // lower sensitivity -> higher threshold
  const minGapWins = Math.max(1, Math.round(0.24 / 0.02)); // max ~250 BPM
  const beats = [];
  let lastBeatWin = -minGapWins;

  for (let i = 1; i < energies.length - 1; i++) {
    const cur = energies[i];
    if (cur < 0.035) continue;
    if (cur < energies[i - 1] || cur < energies[i + 1]) continue;
    if (i - lastBeatWin < minGapWins) continue;

    let localSum = 0;
    let count = 0;
    for (let k = Math.max(0, i - radius); k <= Math.min(energies.length - 1, i + radius); k++) {
      localSum += energies[k];
      count++;
    }
    const localAvg = localSum / Math.max(1, count);
    if (cur > localAvg * mult) {
      const secFromClipStart = (i * winSize) / sampleRate;
      const frame = Math.round(startFrame + secFromClipStart * fps);
      if (beats.length === 0 || frame - beats[beats.length - 1] >= 4) {
        beats.push(frame);
        lastBeatWin = i;
      }
    }
  }
  return beats;
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = new Map(); // mediaId -> AudioBuffer
    this.reversedBuffers = new Map(); // mediaId -> reversed AudioBuffer
    this.peaks = new Map();   // mediaId -> number[]
    this.failedIds = new Set(); // mediaIds with no decodable audio track
    this.pendingLoads = new Map(); // mediaId -> Promise<AudioBuffer|null>
    this.pendingNativePeaks = new Map(); // mediaId -> Promise<number[]|null>
    this.pendingNativeCallbacks = new Map(); // reqId -> { resolve, timer }
    this._nativeWaveReqSeq = 0;
    this.activeSources = [];
    this.activeStreams = [];
    this.nativeTracks = [];
    this._streamElementPool = [];
    this._playToken = 0;
    this._playStartedAtPerfMs = 0;
    this._lastStreamSyncMs = 0;
    this._lastMasterVol = 1;
    this._audioDropouts = 0;
    this._lastAudioError = '';
    this._lastMeasuredDriftMs = null;
    this.maxCachedBuffers = 10;
  }

  _touchBufferLru(mediaId) {
    if (!mediaId || !this.buffers.has(mediaId)) return;
    const val = this.buffers.get(mediaId);
    this.buffers.delete(mediaId);
    this.buffers.set(mediaId, val);
    while (this.buffers.size > this.maxCachedBuffers) {
      const oldestKey = this.buffers.keys().next().value;
      if (!oldestKey || oldestKey === mediaId) break;
      this.buffers.delete(oldestKey);
      this.reversedBuffers.delete(oldestKey);
    }
  }

  pruneUnusedCaches(project) {
    if (!project || !Array.isArray(project.layers)) return;
    const activeMediaIds = new Set();
    for (const l of project.layers) {
      if (l?.mediaId) activeMediaIds.add(l.mediaId);
    }
    for (const mid of [...this.buffers.keys()]) {
      if (!activeMediaIds.has(mid)) {
        this.buffers.delete(mid);
      }
    }
    for (const mid of [...this.reversedBuffers.keys()]) {
      if (!activeMediaIds.has(mid)) {
        this.reversedBuffers.delete(mid);
      }
    }
    for (const mid of [...this.peaks.keys()]) {
      if (!activeMediaIds.has(mid) && this.peaks.size > 24) {
        this.peaks.delete(mid);
      }
    }
  }

  getReversedBuffer(mediaId, origBuf) {
    if (!origBuf) return null;
    if (this.reversedBuffers.has(mediaId)) return this.reversedBuffers.get(mediaId);
    const numCh = origBuf.numberOfChannels;
    const len = origBuf.length;
    const rev = this.ctx && typeof this.ctx.createBuffer === 'function'
      ? this.ctx.createBuffer(numCh, len, origBuf.sampleRate)
      : new AudioBuffer({ length: len, numberOfChannels: numCh, sampleRate: origBuf.sampleRate });
    for (let ch = 0; ch < numCh; ch++) {
      const src = origBuf.getChannelData(ch);
      const dst = rev.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        dst[i] = src[len - 1 - i];
      }
    }
    this.reversedBuffers.set(mediaId, rev);
    return rev;
  }

  ensureContext() {
    if (this._idleSuspendTimer) {
      clearTimeout(this._idleSuspendTimer);
      this._idleSuspendTimer = null;
    }
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async loadBuffer(mediaItem) {
    if (!mediaItem || !mediaItem.url) return null;
    if (this.buffers.has(mediaItem.id)) {
      this._touchBufferLru(mediaItem.id);
      return this.buffers.get(mediaItem.id);
    }
    if (this.failedIds.has(mediaItem.id)) return null;
    if (this.pendingLoads.has(mediaItem.id)) return this.pendingLoads.get(mediaItem.id);

    const bridge = typeof window !== 'undefined' ? window.AndroidBridge : null;
    const isAndroidNative = Boolean(bridge?.extractAudioWaveformNative);
    // On Android, never pull huge video files or >24MB audio files into Chromium JS ArrayBuffer heap just for waveform decode.
    if (isAndroidNative && (mediaItem.type === 'video' || (Number(mediaItem.sizeBytes) || 0) > 24 * 1024 * 1024)) {
      return null;
    }

    const job = (async () => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => { try { controller.abort(); } catch {} }, 6000) : null;
      try {
        const ctx = this.ensureContext();
        const arr = await fetchArrayBufferChunked(mediaItem.url, { chunkBytes: 256 * 1024 });
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        this.buffers.set(mediaItem.id, decoded);
        this._touchBufferLru(mediaItem.id);
        this.peaks.set(mediaItem.id, this.computePeaks(decoded, 96));
        return decoded;
      } catch {
        this.failedIds.add(mediaItem.id);
        return null;
      } finally {
        if (timer) clearTimeout(timer);
        this.pendingLoads.delete(mediaItem.id);
      }
    })();

    this.pendingLoads.set(mediaItem.id, job);
    return job;
  }

  resolveNativeWaveformRequest(reqId, payload) {
    if (!reqId || !this.pendingNativeCallbacks?.has(reqId)) return;
    const entry = this.pendingNativeCallbacks.get(reqId);
    this.pendingNativeCallbacks.delete(reqId);
    if (entry?.timer) clearTimeout(entry.timer);
    let parsed = payload;
    if (typeof payload === 'string') {
      try {
        parsed = JSON.parse(payload);
      } catch {
        parsed = null;
      }
    }
    try {
      entry?.resolve?.(parsed || null);
    } catch {}
  }

  async loadNativeWaveformPeaks(mediaItem, bins = 120) {
    if (!mediaItem || !mediaItem.id) return null;
    if (this.peaks.has(mediaItem.id)) return this.peaks.get(mediaItem.id);
    if (this.failedIds.has(mediaItem.id)) return null;
    const bridge = typeof window !== 'undefined' ? window.AndroidBridge : null;
    const hasAsync = typeof bridge?.extractAudioWaveformAsync === 'function';
    const hasSync = typeof bridge?.extractAudioWaveformNative === 'function';
    if ((!hasAsync && !hasSync) || (!mediaItem.fileName && !mediaItem.id)) {
      return null;
    }
    if (this.pendingNativePeaks.has(mediaItem.id)) {
      return this.pendingNativePeaks.get(mediaItem.id);
    }
    const job = (async () => {
      try {
        let res = null;
        if (hasAsync) {
          const reqId = `wf_${mediaItem.id}_${++this._nativeWaveReqSeq}`;
          res = await new Promise((resolve) => {
            const timer = setTimeout(() => {
              this.pendingNativeCallbacks.delete(reqId);
              resolve(null);
            }, 6500);
            this.pendingNativeCallbacks.set(reqId, { resolve, timer });
            try {
              bridge.extractAudioWaveformAsync(reqId, mediaItem.fileName || '', mediaItem.id || '', bins);
            } catch {
              clearTimeout(timer);
              this.pendingNativeCallbacks.delete(reqId);
              resolve(null);
            }
          });
        } else {
          // Yield to next macrotask before legacy synchronous bridge call so UI/HUD renders smoothly
          await new Promise((resolve) => setTimeout(resolve, 0));
          const resStr = bridge.extractAudioWaveformNative(mediaItem.fileName || '', mediaItem.id || '', bins);
          res = JSON.parse(resStr || '{}');
        }
        if (res?.ok && Array.isArray(res.peaks) && res.peaks.length > 0) {
          this.peaks.set(mediaItem.id, res.peaks);
          return res.peaks;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.pendingNativePeaks.delete(mediaItem.id);
      }
    })();
    this.pendingNativePeaks.set(mediaItem.id, job);
    return job;
  }

  async detectSpeechRegionsNative(mediaItem, maxDurSec = 180) {
    const bridge = typeof window !== 'undefined' ? window.AndroidBridge : null;
    if (!bridge?.detectSpeechRegionsNative || !mediaItem) return { ok: false, segments: [] };
    try {
      const resStr = bridge.detectSpeechRegionsNative(mediaItem.fileName || '', mediaItem.id || '', maxDurSec);
      const parsed = JSON.parse(resStr || '{}');
      return {
        ok: Boolean(parsed?.ok),
        segments: Array.isArray(parsed?.segments) ? parsed.segments : []
      };
    } catch {
      return { ok: false, segments: [] };
    }
  }

  async detectBeatsForLayer(layer, mediaItem, fps = 30, sensitivity = 0.65) {
    if (!layer || !mediaItem) return [];
    const speed = Math.max(0.25, Math.min(4.0, layer.speed || 1));
    const clipDurSec = Math.max(0.1, (layer.endFrame - layer.startFrame) / fps);
    const offsetSec = (layer.mediaOffsetFrames || 0) / fps;
    const bridge = typeof window !== 'undefined' ? window.AndroidBridge : null;
    if (bridge?.detectAudioBeatsNative && (mediaItem.fileName || mediaItem.id)) {
      try {
        const maxSrcSec = offsetSec + clipDurSec * speed + 0.25;
        const resStr = bridge.detectAudioBeatsNative(
          mediaItem.fileName || '',
          mediaItem.id || '',
          sensitivity,
          Math.max(12, Math.round(fps * speed)),
          0,
          maxSrcSec
        );
        const res = JSON.parse(resStr || '{}');
        if (res?.ok && Array.isArray(res.beatFrames)) {
          const mediaOffsetInScaledFrames = Math.round(offsetSec * fps * speed);
          const mapped = [];
          for (const mf of res.beatFrames) {
            const f = Math.round((layer.startFrame || 0) + (Number(mf) - mediaOffsetInScaledFrames));
            if (f >= layer.startFrame && f <= layer.endFrame && (mapped.length === 0 || f - mapped[mapped.length - 1] >= 4)) {
              mapped.push(f);
            }
          }
          if (mapped.length > 0) return mapped;
        }
      } catch {}
    }

    const buf = await this.loadBuffer(mediaItem);
    if (!buf) return [];
    const samples = buf.getChannelData(0);
    return detectBeatsFromPcm(samples, buf.sampleRate, fps * speed, layer.startFrame, sensitivity, offsetSec, clipDurSec * speed);
  }

  getPeaks(mediaId) {
    return this.peaks.get(mediaId) || null;
  }

  hasBuffer(mediaId) {
    return this.buffers.has(mediaId);
  }

  /**
   * Dynamically samples real-time peak + RMS waveform bins for a clip's exact visible timeline slice,
   * respecting mediaOffsetFrames (left trim), speed, speedCurve, and reversed playback.
   */
  sampleWaveformBins(mediaId, layer = null, projectFps = 30, startFrac = 0, endFrac = 1, numBins = 128) {
    const safeBins = Math.max(4, Math.min(1024, Math.round(numBins || 64)));
    const sFrac = Math.max(0, Math.min(1, Number(startFrac) || 0));
    const eFrac = Math.max(sFrac + 1e-6, Math.min(1, endFrac == null ? 1 : Number(endFrac)));
    const buf = this.buffers.get(mediaId);

    if (!buf) {
      const legacy = this.peaks.get(mediaId);
      if (!legacy || legacy.length === 0) {
        return { peaks: new Float32Array(0), rms: new Float32Array(0), hasBuffer: false };
      }
      const peaks = new Float32Array(safeBins);
      const rms = new Float32Array(safeBins);
      for (let i = 0; i < safeBins; i++) {
        const frac = sFrac + ((i + 0.5) / safeBins) * (eFrac - sFrac);
        const idx = Math.min(legacy.length - 1, Math.max(0, Math.floor(frac * legacy.length)));
        const v = Math.max(0, Math.min(1, Number(legacy[idx]) || 0));
        peaks[i] = v;
        rms[i] = v * 0.7;
      }
      return { peaks, rms, hasBuffer: false };
    }

    const fps = Math.max(1, Number(projectFps) || 30);
    const totalTimelineFrames = Math.max(1, ((layer?.endFrame ?? fps) - (layer?.startFrame ?? 0)));
    const baseSpeed = Math.max(0.25, Math.min(4.0, Number(layer?.speed) || 1));
    const hasCustomCurve = Array.isArray(layer?.customSpeedCurve) && layer.customSpeedCurve.length >= 2;
    const hasCurve = hasCustomCurve || Boolean(layer?.speedCurve && layer.speedCurve !== 'none');
    const baseOffsetSec = Math.max(0, (Number(layer?.mediaOffsetFrames) || 0) / fps);
    const isReversed = Boolean(layer?.reversed);

    const clipSpanSrcSec = hasCurve
      ? TimelineEngine.integrateSpeedCurveSourceFrames(layer, totalTimelineFrames) / fps
      : (totalTimelineFrames * baseSpeed) / fps;
    const windowEnd = Math.min(buf.duration, baseOffsetSec + clipSpanSrcSec);

    const timesSec = new Float64Array(safeBins + 1);
    if (!hasCurve) {
      for (let k = 0; k <= safeBins; k++) {
        const norm = sFrac + ((eFrac - sFrac) * k) / safeBins;
        const elapsedSrcSec = (norm * totalTimelineFrames * baseSpeed) / fps;
        timesSec[k] = isReversed ? (windowEnd - elapsedSrcSec) : (baseOffsetSec + elapsedSrcSec);
      }
    } else {
      let curElapsedSec = TimelineEngine.integrateSpeedCurveSourceFrames(layer, sFrac * totalTimelineFrames) / fps;
      timesSec[0] = isReversed ? (windowEnd - curElapsedSec) : (baseOffsetSec + curElapsedSec);
      const dLocalFrames = ((eFrac - sFrac) * totalTimelineFrames) / safeBins;
      for (let k = 1; k <= safeBins; k++) {
        const midNormT = sFrac + ((k - 0.5) / safeBins) * (eFrac - sFrac);
        const factor = TimelineEngine.evaluateLayerSpeedFactor(layer, midNormT);
        curElapsedSec += (factor * baseSpeed * dLocalFrames) / fps;
        timesSec[k] = isReversed ? (windowEnd - curElapsedSec) : (baseOffsetSec + curElapsedSec);
      }
    }

    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
    const sr = Math.max(1, buf.sampleRate || 44100);
    const totalSamples = ch0.length;
    const peaks = new Float32Array(safeBins);
    const rms = new Float32Array(safeBins);

    for (let i = 0; i < safeBins; i++) {
      const tA = timesSec[i];
      const tB = timesSec[i + 1];
      const loSec = Math.min(tA, tB);
      const hiSec = Math.max(tA, tB);
      if (hiSec <= 0 || loSec >= buf.duration || totalSamples === 0) {
        peaks[i] = 0;
        rms[i] = 0;
        continue;
      }

      const s0 = Math.max(0, Math.min(totalSamples - 1, Math.floor(loSec * sr)));
      const s1 = Math.max(s0 + 1, Math.min(totalSamples, Math.ceil(hiSec * sr)));
      const span = s1 - s0;
      const stride = Math.max(1, Math.floor(span / 32));

      let maxAbs = 0;
      let sumSq = 0;
      let checked = 0;
      for (let j = s0; j < s1; j += stride) {
        const a0 = Math.abs(ch0[j]);
        const v = ch1 ? Math.max(a0, Math.abs(ch1[j])) : a0;
        if (v > maxAbs) maxAbs = v;
        sumSq += v * v;
        checked++;
      }
      peaks[i] = Math.min(1, maxAbs);
      rms[i] = checked > 0 ? Math.min(1, Math.sqrt(sumSq / checked)) : 0;
    }

    return {
      peaks,
      rms,
      hasBuffer: true,
      clipDurationSec: totalTimelineFrames / fps,
      offsetSec: baseOffsetSec
    };
  }

  computePeaks(audioBuffer, numBins = 96) {
    const ch = audioBuffer.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(ch.length / numBins));
    const peaks = [];
    for (let i = 0; i < numBins; i++) {
      const start = i * blockSize;
      const end = Math.min(ch.length, start + blockSize);
      let maxVal = 0;
      for (let j = start; j < end; j++) {
        const v = Math.abs(ch[j]);
        if (v > maxVal) maxVal = v;
      }
      peaks.push(Number(maxVal.toFixed(3)));
    }
    return peaks;
  }

  purgeMediaCache(mediaId) {
    if (!mediaId) return;
    this.buffers.delete(mediaId);
    this.reversedBuffers.delete(mediaId);
    this.peaks.delete(mediaId);
    this.failedIds.delete(mediaId);
    this.pendingLoads.delete(mediaId);
    if (Array.isArray(this._streamElementPool)) {
      this._streamElementPool = this._streamElementPool.filter((el) => {
        if (el?.dataset?.mediaId === mediaId) {
          try { el.pause(); el.removeAttribute('src'); el.load(); } catch {}
          return false;
        }
        return true;
      });
    }
  }

  _acquireStreamElement(mediaItem) {
    const urlStr = String(mediaItem?.url || '');
    if (!urlStr) return null;
    let el = this._streamElementPool.find((c) => c.dataset.inUse !== '1' && !c.error && c.dataset.srcUrl === urlStr);
    if (!el) {
      el = this._streamElementPool.find((c) => c.dataset.inUse !== '1');
      if (!el) {
        if (this._streamElementPool.length >= 12) {
          el = this._streamElementPool.shift();
        }
        if (!el) {
          el = document.createElement('audio');
          el.preload = 'auto';
          el.playsInline = true;
          el.setAttribute('playsinline', '');
          el.setAttribute('webkit-playsinline', '');
        }
      }
      if (el.dataset.srcUrl !== urlStr || el.error) {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {}
        el.src = urlStr;
        el.dataset.srcUrl = urlStr;
      }
      if (!this._streamElementPool.includes(el)) {
        this._streamElementPool.push(el);
      }
    }
    el.dataset.inUse = '1';
    el.dataset.mediaId = String(mediaItem.id || '');
    return el;
  }

  _computeStreamClipParams(project, layer, currentFrame, mediaItem) {
    const fps = Math.max(1, Number(project?.fps) || 30);
    const clipStartSec = layer.startFrame / fps;
    const clipEndSec = layer.endFrame / fps;
    const curSec = currentFrame / fps;
    const delaySec = Math.max(0, clipStartSec - curSec);
    const elapsedInClipSec = Math.max(0, curSec - clipStartSec);
    const remainingTimelineSec = clipEndSec - Math.max(curSec, clipStartSec);
    const totalTimelineFrames = Math.max(1, layer.endFrame - layer.startFrame);
    const elapsedTimelineFrames = Math.max(0, currentFrame - layer.startFrame);
    const baseSpeed = Math.max(0.25, Math.min(4.0, Number(layer.speed) || 1));
    const hasCustomCurve = Array.isArray(layer?.customSpeedCurve) && layer.customSpeedCurve.length >= 2;
    const hasCurve = hasCustomCurve || Boolean(layer?.speedCurve && layer.speedCurve !== 'none');
    const normT = Math.max(0, Math.min(1, elapsedTimelineFrames / totalTimelineFrames));
    const speedFactor = hasCurve ? TimelineEngine.evaluateLayerSpeedFactor(layer, normT) : 1;
    const rate = Math.max(0.25, Math.min(4.0, baseSpeed * speedFactor));

    const baseOffsetSec = Math.max(0, (Number(layer.mediaOffsetFrames) || 0) / fps);
    const elapsedSrcSec = hasCurve
      ? TimelineEngine.integrateSpeedCurveSourceFrames(layer, elapsedTimelineFrames) / fps
      : (elapsedTimelineFrames * baseSpeed) / fps;
    const targetSrcSec = Math.max(0, baseOffsetSec + elapsedSrcSec);

    const ap = layer.audioProps || {};
    const defaultVol = Math.max(0, Number(ap.volume ?? 1.0));
    const masterVol = Math.max(0, Math.min(1.5, Number(project?.masterVolume ?? 1.0)));
    let vol = defaultVol;
    if (Array.isArray(layer.keyframes?.volume) && layer.keyframes.volume.length > 0) {
      vol = Math.max(0, KeyframeEngine.getValueAtFrame(layer, 'volume', Math.max(layer.startFrame, currentFrame), defaultVol));
    } else if (vol > 0.0001) {
      const clipDurSec = Math.max(0.01, clipEndSec - clipStartSec);
      const fadeInSec = Math.min((ap.fadeInFrames || 0) / fps, clipDurSec * 0.5);
      const fadeOutSec = Math.min((ap.fadeOutFrames || 0) / fps, clipDurSec * 0.5);
      if (fadeInSec > 0 && elapsedInClipSec < fadeInSec) {
        vol *= Math.max(0, Math.min(1, elapsedInClipSec / fadeInSec));
      }
      if (fadeOutSec > 0 && remainingTimelineSec < fadeOutSec) {
        vol *= Math.max(0, Math.min(1, remainingTimelineSec / fadeOutSec));
      }
    }
    return {
      fps,
      delaySec,
      remainingTimelineSec,
      targetSrcSec,
      rate,
      preservePitch: ap.preservePitch !== false,
      volume: Math.max(0, Math.min(1, vol * masterVol))
    };
  }

  _startStreamingTrack(streamEntry) {
    const el = streamEntry.el;
    if (!el || streamEntry.stopped || streamEntry.ended) return;
    const beginPlay = () => {
      if (streamEntry.stopped || streamEntry.ended || streamEntry.token !== this._playToken) return;
      try {
        if (Number.isFinite(el.duration) && streamEntry.lastTargetSrcSec >= el.duration - 0.03) {
          streamEntry.ended = true;
          return;
        }
        const curDiff = Math.abs((el.currentTime || 0) - streamEntry.lastTargetSrcSec);
        if (curDiff > 0.08 && !el.seeking) {
          el.currentTime = streamEntry.lastTargetSrcSec;
        }
        el.playbackRate = streamEntry.lastRate;
        if ('preservesPitch' in el) el.preservesPitch = streamEntry.preservePitch;
        el.volume = streamEntry.lastVolume;
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch((err) => {
            if (!streamEntry.stopped && err?.name !== 'AbortError') {
              this._lastAudioError = err?.message || 'Audio stream play rejected';
              try { window?.__mfPushRuntimeLog?.('audio', 'warn', this._lastAudioError, 'AudioEngine'); } catch {}
            }
          });
        }
        streamEntry.started = true;
      } catch (err) {
        this._lastAudioError = err?.message || 'Audio stream init failed';
        try { window?.__mfPushRuntimeLog?.('audio', 'error', this._lastAudioError, 'AudioEngine'); } catch {}
      }
    };

    if (el.readyState >= 1) {
      beginPlay();
    } else if (!streamEntry._listenersAttached) {
      streamEntry._listenersAttached = true;
      const onReady = () => {
        el.removeEventListener('loadedmetadata', onReady);
        el.removeEventListener('canplay', onReady);
        beginPlay();
      };
      el.addEventListener('loadedmetadata', onReady);
      el.addEventListener('canplay', onReady);
      try { if (el.networkState === 0) el.load(); } catch {}
    }
  }

  stopAll() {
    this._playToken++;
    this._lastMeasuredDriftMs = null;
    this.nativeTracks = [];
    try {
      if (typeof window !== 'undefined') {
        window.AndroidBridge?.stopNativeAudioPreview?.();
      }
    } catch {}
    for (const item of this.activeSources) {
      try {
        item.source.stop();
        item.source.disconnect();
        item.gain.disconnect();
        if (item.osc) {
          item.osc.stop();
          item.osc.disconnect();
        }
      } catch {}
    }
    this.activeSources = [];
    for (const st of this.activeStreams) {
      st.stopped = true;
      if (st.startTimer) clearTimeout(st.startTimer);
      if (st.stopTimer) clearTimeout(st.stopTimer);
      try {
        if (st.onWaiting) st.el.removeEventListener('waiting', st.onWaiting);
        if (st.onStalled) st.el.removeEventListener('stalled', st.onStalled);
        if (st.onPlaying) st.el.removeEventListener('playing', st.onPlaying);
        if (st.onError) st.el.removeEventListener('error', st.onError);
        st.el.pause();
        st.el.dataset.inUse = '0';
      } catch {}
    }
    this.activeStreams = [];
    if (this.ctx && this.ctx.state === 'running') {
      if (this._idleSuspendTimer) clearTimeout(this._idleSuspendTimer);
      const tokenAtStop = this._playToken;
      this._idleSuspendTimer = setTimeout(() => {
        this._idleSuspendTimer = null;
        if (
          this._playToken === tokenAtStop &&
          this.activeSources.length === 0 &&
          this.activeStreams.length === 0 &&
          this.ctx &&
          this.ctx.state === 'running' &&
          typeof this.ctx.suspend === 'function'
        ) {
          Promise.resolve(this.ctx.suspend()).catch(() => {});
        }
      }, 1800);
    }
  }

  connectEffectsChain(ctx, src, layer, endGain, startTime = 0) {
    let tail = src;
    let osc = null;
    const ap = layer.audioProps || {};

    if (ap.reduceNoise) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 115;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 7200;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.ratio.value = 4;
      tail.connect(hp);
      hp.connect(lp);
      lp.connect(comp);
      tail = comp;
    }

    if (ap.normalize) {
      const normComp = ctx.createDynamicsCompressor();
      normComp.threshold.value = -18;
      normComp.ratio.value = 6;
      normComp.attack.value = 0.005;
      normComp.release.value = 0.16;
      const makeup = ctx.createGain();
      makeup.gain.value = 1.45;
      tail.connect(normComp);
      normComp.connect(makeup);
      tail = makeup;
    }

    const eq = ap.eqPreset || 'flat';
    if (eq === 'bass_boost') {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 140;
      low.gain.value = 7.5;
      tail.connect(low);
      tail = low;
    } else if (eq === 'vocal_clarity') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 110;
      const peak = ctx.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = 2600;
      peak.Q.value = 1.1;
      peak.gain.value = 5.5;
      tail.connect(hp);
      hp.connect(peak);
      tail = peak;
    } else if (eq === 'bright') {
      const hi = ctx.createBiquadFilter();
      hi.type = 'highshelf';
      hi.frequency.value = 4200;
      hi.gain.value = 6.5;
      tail.connect(hi);
      tail = hi;
    } else if (eq === 'warm') {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 220;
      low.gain.value = 4.5;
      const hi = ctx.createBiquadFilter();
      hi.type = 'highshelf';
      hi.frequency.value = 5500;
      hi.gain.value = -4.0;
      tail.connect(low);
      low.connect(hi);
      tail = hi;
    } else if (eq === 'telephone') {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1250;
      bp.Q.value = 1.6;
      tail.connect(bp);
      tail = bp;
    }

    const vfx = ap.voiceEffect || 'none';
    if (vfx === 'deep') {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 210;
      low.gain.value = 12;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1150;
      tail.connect(low);
      low.connect(lp);
      tail = lp;
    } else if (vfx === 'chipmunk') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 420;
      const peak = ctx.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = 2500;
      peak.Q.value = 1.2;
      peak.gain.value = 11;
      tail.connect(hp);
      hp.connect(peak);
      tail = peak;
    } else if (vfx === 'radio' || vfx === 'megaphone') {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = vfx === 'megaphone' ? 1850 : 1350;
      bp.Q.value = vfx === 'megaphone' ? 3.4 : 2.2;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      const drive = vfx === 'megaphone' ? 6.5 : 3.5;
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 256 - 1;
        curve[i] = Math.tanh(x * drive);
      }
      shaper.curve = curve;
      tail.connect(bp);
      bp.connect(shaper);
      tail = shaper;
    } else if (vfx === 'robot' || vfx === 'synth') {
      const modGain = ctx.createGain();
      modGain.gain.value = vfx === 'synth' ? 0.72 : 0.55;
      osc = ctx.createOscillator();
      osc.type = vfx === 'synth' ? 'sine' : 'sawtooth';
      osc.frequency.value = vfx === 'synth' ? 28 : 58;
      const oscScale = ctx.createGain();
      oscScale.gain.value = vfx === 'synth' ? 0.28 : 0.45;
      osc.connect(oscScale);
      oscScale.connect(modGain.gain);
      osc.start(startTime);
      tail.connect(modGain);
      tail = modGain;
    } else if (vfx === 'echo' || vfx === 'reverb') {
      const dry = ctx.createGain();
      dry.gain.value = vfx === 'reverb' ? 0.78 : 0.85;
      const delay1 = ctx.createDelay(1.0);
      delay1.delayTime.value = vfx === 'reverb' ? 0.065 : 0.22;
      const fb = ctx.createGain();
      fb.gain.value = vfx === 'reverb' ? 0.52 : 0.36;
      const wet = ctx.createGain();
      wet.gain.value = vfx === 'reverb' ? 0.6 : 0.55;
      tail.connect(dry);
      dry.connect(endGain);
      tail.connect(delay1);
      delay1.connect(fb);
      fb.connect(delay1);
      if (vfx === 'reverb') {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3200;
        delay1.connect(lp);
        lp.connect(wet);
      } else {
        delay1.connect(wet);
      }
      wet.connect(endGain);
      return { osc };
    }

    tail.connect(endGain);
    return { osc };
  }

  _scheduleSpeedCurve(src, layer, playFromFrame, startAtSec, fps) {
    const baseSpeed = Math.max(0.25, Math.min(4.0, layer.speed || 1));
    const hasCustom = Array.isArray(layer?.customSpeedCurve) && layer.customSpeedCurve.length >= 2;
    if (hasCustom || (layer.speedCurve && layer.speedCurve !== 'none')) {
      const durFrames = Math.max(1, layer.endFrame - layer.startFrame);
      const startNorm = Math.max(0, Math.min(1, (playFromFrame - layer.startFrame) / durFrames));
      const startRate = Math.max(0.25, Math.min(4.0, baseSpeed * TimelineEngine.evaluateLayerSpeedFactor(layer, startNorm)));
      src.playbackRate.setValueAtTime(startRate, startAtSec);
      const steps = 16;
      const remFrames = Math.max(1, layer.endFrame - playFromFrame);
      for (let s = 1; s <= steps; s++) {
        const f = playFromFrame + (remFrames * s) / steps;
        const normT = Math.max(0, Math.min(1, (f - layer.startFrame) / durFrames));
        const tSec = startAtSec + (f - playFromFrame) / fps;
        const r = Math.max(0.25, Math.min(4.0, baseSpeed * TimelineEngine.evaluateLayerSpeedFactor(layer, normT)));
        src.playbackRate.linearRampToValueAtTime(r, tSec);
      }
    } else {
      src.playbackRate.value = baseSpeed;
    }
    const ap = layer.audioProps || {};
    if (src.detune && typeof ap.pitchSemitones === 'number' && Math.abs(ap.pitchSemitones) > 0.01) {
      src.detune.setValueAtTime(ap.pitchSemitones * 100, startAtSec);
    }
    try {
      if ('preservesPitch' in src) src.preservesPitch = ap.preservePitch !== false;
    } catch {}
  }

  _scheduleGainWithKeyframes(gainParam, layer, defaultVol, clipStartFrame, playFromFrame, startAtSec, fps, fadeInSec, fadeOutSec, endAtSec, clipDurSec, elapsedInClipSec, remainingTimelineSec) {
    const volKfs = layer.keyframes?.volume;
    if (Array.isArray(volKfs) && volKfs.length > 0) {
      const startVol = Math.max(0, KeyframeEngine.getValueAtFrame(layer, 'volume', playFromFrame, defaultVol));
      gainParam.setValueAtTime(startVol, startAtSec);
      const endFrame = layer.endFrame;
      const stepFrames = Math.max(2, Math.round((endFrame - playFromFrame) / 24));
      for (let f = playFromFrame + stepFrames; f <= endFrame; f += stepFrames) {
        const tSec = startAtSec + (f - playFromFrame) / fps;
        const v = Math.max(0, KeyframeEngine.getValueAtFrame(layer, 'volume', f, defaultVol));
        gainParam.linearRampToValueAtTime(v, tSec);
      }
      const endVol = Math.max(0, KeyframeEngine.getValueAtFrame(layer, 'volume', endFrame, defaultVol));
      gainParam.linearRampToValueAtTime(endVol, endAtSec);
      return;
    }

    if (defaultVol <= 0.0001) {
      gainParam.setValueAtTime(0, startAtSec);
      return;
    }

    gainParam.setValueAtTime(defaultVol, startAtSec);
    const effFadeIn = Math.min(fadeInSec, clipDurSec * 0.5);
    const effFadeOut = Math.min(fadeOutSec, clipDurSec * 0.5);
    if (effFadeIn > 0 && elapsedInClipSec < effFadeIn) {
      const fadeStartGain = (elapsedInClipSec / effFadeIn) * defaultVol;
      gainParam.setValueAtTime(fadeStartGain, startAtSec);
      gainParam.linearRampToValueAtTime(defaultVol, startAtSec + (effFadeIn - elapsedInClipSec));
    }
    if (effFadeOut > 0 && remainingTimelineSec > 0.05) {
      if (elapsedInClipSec >= clipDurSec - effFadeOut) {
        const curVol = Math.max(0, defaultVol * (remainingTimelineSec / effFadeOut));
        gainParam.setValueAtTime(curVol, startAtSec);
        gainParam.linearRampToValueAtTime(0, endAtSec);
      } else {
        const fadeOutStart = Math.max(startAtSec + Math.max(0, effFadeIn - elapsedInClipSec), endAtSec - effFadeOut);
        gainParam.setValueAtTime(defaultVol, fadeOutStart);
        gainParam.linearRampToValueAtTime(0, endAtSec);
      }
    }
  }

  async startPlayback(project, currentFrame, mediaMap) {
    this.stopAll();
    const token = this._playToken;
    this._audioDropouts = 0;
    this._lastAudioError = '';
    this._lastMeasuredDriftMs = null;
    this._playStartedAtPerfMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._lastStreamSyncMs = 0;
    const ctx = this.ensureContext();
    const fps = project.fps || 30;
    const masterVol = Math.max(0, Math.min(1.5, Number(project?.masterVolume ?? 1.0)));

    const candidates = [];
    for (const layer of project.layers) {
      if (!layer.visible) continue;
      if (layer.type !== 'audio' && layer.type !== 'video') continue;
      if (layer.audioProps?.muted) continue;
      if (!layer.mediaId) continue;
      if (currentFrame >= layer.endFrame) continue;
      const mediaItem = mediaMap?.get?.(layer.mediaId);
      if (!mediaItem) continue;
      candidates.push({ layer, mediaItem });
    }
    if (candidates.length === 0) return;

    const bridge = typeof window !== 'undefined' ? window.AndroidBridge : null;
    const hasNativePreviewAudio = typeof bridge?.startNativeAudioPreview === 'function';
    const isAndroidNative = Boolean(bridge?.extractAudioWaveformNative);
    const immediateNativeEntries = [];
    const immediateNativeLayerIds = new Set();
    const decodeCandidates = [];

    for (const c of candidates) {
      const { layer, mediaItem } = c;
      const shouldStreamNativeImmediate = Boolean(
        hasNativePreviewAudio &&
        isAndroidNative &&
        !layer.reversed &&
        mediaItem.hasAudio !== false &&
        (mediaItem.fileName || mediaItem.id) &&
        !this.buffers.has(mediaItem.id) &&
        (mediaItem.type === 'video' || (Number(mediaItem.sizeBytes) || 0) > 24 * 1024 * 1024)
      );
      if (shouldStreamNativeImmediate) {
        const params = this._computeStreamClipParams(project, layer, currentFrame, mediaItem);
        if (params.remainingTimelineSec > 0.02) {
          immediateNativeLayerIds.add(layer.id);
          immediateNativeEntries.push({
            layerId: layer.id,
            mediaId: mediaItem.id || layer.mediaId || '',
            fileName: mediaItem.fileName || '',
            targetSrcSec: params.targetSrcSec,
            speed: params.rate,
            volume: params.volume,
            active: currentFrame >= (Number(layer.startFrame) || 0) && currentFrame < (Number(layer.endFrame) || 0),
            mediaItem
          });
        }
      } else {
        decodeCandidates.push(c);
      }
    }

    if (immediateNativeEntries.length > 0 && token === this._playToken) {
      this.nativeTracks = immediateNativeEntries;
      this._clockCache = null;
      this._clockCacheAtMs = 0;
      try {
        bridge.startNativeAudioPreview(JSON.stringify({
          fps,
          currentFrame,
          tracks: immediateNativeEntries.map(({ mediaItem: _m, ...rest }) => rest)
        }));
      } catch (err) {
        this._lastAudioError = err?.message || 'Native audio preview start failed';
        try { window?.__mfPushRuntimeLog?.('audio', 'error', this._lastAudioError, 'AudioEngine'); } catch {}
      }
    }

    if (decodeCandidates.length === 0) return;

    const decodedList = await Promise.all(decodeCandidates.map((c) => this.loadBuffer(c.mediaItem)));
    if (token !== this._playToken) return;

    // Capture AudioContext clock once after async decoding so multi-track audio stays sample-locked
    const now = ctx.currentTime;
    const nativeTrackEntries = [...immediateNativeEntries];

    for (let i = 0; i < decodeCandidates.length; i++) {
      const { layer, mediaItem } = decodeCandidates[i];
      const origBuf = decodedList[i];
      if (!origBuf) {
        if (layer.reversed || mediaItem.hasAudio === false) continue;
        const params = this._computeStreamClipParams(project, layer, currentFrame, mediaItem);
        if (params.remainingTimelineSec <= 0.02) continue;

        if (hasNativePreviewAudio && (mediaItem.fileName || mediaItem.id)) {
          nativeTrackEntries.push({
            layerId: layer.id,
            mediaId: mediaItem.id || layer.mediaId || '',
            fileName: mediaItem.fileName || '',
            targetSrcSec: params.targetSrcSec,
            speed: params.rate,
            volume: params.volume,
            active: currentFrame >= (Number(layer.startFrame) || 0) && currentFrame < (Number(layer.endFrame) || 0),
            mediaItem
          });
          continue;
        }

        // Streaming HTTP 206 fallback for non-native/web playback
        if (!mediaItem?.url) continue;
        const el = this._acquireStreamElement(mediaItem);
        if (!el) continue;

        const st = {
          token,
          layerId: layer.id,
          mediaId: mediaItem.id,
          mediaItem,
          el,
          started: false,
          ended: false,
          stopped: false,
          buffering: false,
          _listenersAttached: false,
          lastTargetSrcSec: params.targetSrcSec,
          lastRate: params.rate,
          preservePitch: params.preservePitch,
          lastVolume: params.volume,
          startTimer: null,
          stopTimer: null,
          lastResyncMs: 0,
          onWaiting: null,
          onStalled: null,
          onPlaying: null,
          onError: null
        };
        st.onWaiting = () => {
          if (st.stopped || st.token !== this._playToken) return;
          st.buffering = true;
          const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - (this._playStartedAtPerfMs || 0);
          if (elapsedMs >= 380) this._audioDropouts++;
        };
        st.onStalled = () => {
          if (st.stopped || st.token !== this._playToken) return;
          st.buffering = true;
          const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - (this._playStartedAtPerfMs || 0);
          if (elapsedMs >= 380) this._audioDropouts++;
        };
        st.onPlaying = () => {
          if (!st.stopped) st.buffering = false;
        };
        st.onError = () => {
          if (st.stopped || st.token !== this._playToken) return;
          st.buffering = false;
          st.ended = true;
          const code = el.error?.code || 0;
          this._lastAudioError = `MediaElement audio error code=${code} (${mediaItem.name || mediaItem.id})`;
          this._audioDropouts++;
          try { window?.__mfPushRuntimeLog?.('audio', 'error', this._lastAudioError, 'AudioEngine'); } catch {}
        };
        el.addEventListener('waiting', st.onWaiting);
        el.addEventListener('stalled', st.onStalled);
        el.addEventListener('playing', st.onPlaying);
        el.addEventListener('error', st.onError);

        this.activeStreams.push(st);
        if (params.delaySec > 0.015) {
          st.startTimer = setTimeout(() => {
            if (!st.stopped && st.token === this._playToken) {
              this._startStreamingTrack(st);
            }
          }, Math.round(params.delaySec * 1000));
        } else {
          this._startStreamingTrack(st);
        }
        st.stopTimer = setTimeout(() => {
          if (!st.stopped && st.token === this._playToken) {
            st.ended = true;
            try { el.pause(); } catch {}
          }
        }, Math.round((params.delaySec + params.remainingTimelineSec) * 1000));
        continue;
      }

      const buf = layer.reversed ? this.getReversedBuffer(mediaItem.id, origBuf) : origBuf;
      const vol = (layer.audioProps?.volume ?? 1.0) * masterVol;
      const fadeInSec = (layer.audioProps?.fadeInFrames || 0) / fps;
      const fadeOutSec = (layer.audioProps?.fadeOutFrames || 0) / fps;

      const clipStartSec = layer.startFrame / fps;
      const clipEndSec = layer.endFrame / fps;
      const curSec = currentFrame / fps;

      const delay = Math.max(0, clipStartSec - curSec);
      const elapsedInClipSec = Math.max(0, curSec - clipStartSec);
      const elapsedTimelineFrames = Math.max(0, currentFrame - layer.startFrame);
      const totalTimelineFrames = Math.max(1, layer.endFrame - layer.startFrame);
      const clipSpanSrcSec = TimelineEngine.integrateSpeedCurveSourceFrames(layer, totalTimelineFrames) / fps;
      const elapsedSrcSec = TimelineEngine.integrateSpeedCurveSourceFrames(layer, elapsedTimelineFrames) / fps;
      const remainingSrcSec = Math.max(0.001, clipSpanSrcSec - elapsedSrcSec);

      const baseOffsetSec = (layer.mediaOffsetFrames || 0) / fps;
      const windowEnd = Math.min(buf.duration, baseOffsetSec + clipSpanSrcSec);
      const revBaseSec = Math.max(0, buf.duration - windowEnd);
      const mediaOffsetSec = layer.reversed
        ? revBaseSec + elapsedSrcSec
        : baseOffsetSec + elapsedSrcSec;
      const remainingTimelineSec = clipEndSec - Math.max(curSec, clipStartSec);

      if (mediaOffsetSec >= buf.duration || remainingTimelineSec <= 0.02) continue;

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const gain = ctx.createGain();
      const startAt = now + delay;
      const endAt = startAt + remainingTimelineSec;
      const clipDurSec = Math.max(0.01, clipEndSec - clipStartSec);
      const playFromFrame = Math.max(layer.startFrame, currentFrame);

      this._scheduleSpeedCurve(src, layer, playFromFrame, startAt, fps);
      this._scheduleGainWithKeyframes(
        gain.gain, layer, vol, layer.startFrame, playFromFrame, startAt, fps,
        fadeInSec, fadeOutSec, endAt, clipDurSec, elapsedInClipSec, remainingTimelineSec
      );

      const { osc } = this.connectEffectsChain(ctx, src, layer, gain, startAt);
      gain.connect(ctx.destination);
      const safeSrcDur = Math.max(0.001, Math.min(buf.duration - mediaOffsetSec, remainingSrcSec));
      src.start(startAt, mediaOffsetSec, safeSrcDur);
      try {
        if (endAt > startAt) src.stop(endAt);
      } catch {}
      this.activeSources.push({
        source: src,
        gain,
        osc,
        layerId: layer.id,
        startFrame: playFromFrame,
        endFrame: layer.endFrame,
        ctxStartAt: startAt
      });
    }

    if (nativeTrackEntries.length > immediateNativeEntries.length && hasNativePreviewAudio && token === this._playToken) {
      this.nativeTracks = nativeTrackEntries;
      this._clockCache = null;
      this._clockCacheAtMs = 0;
      try {
        bridge.startNativeAudioPreview(JSON.stringify({
          fps,
          currentFrame,
          tracks: nativeTrackEntries.map(({ mediaItem: _m, ...rest }) => rest)
        }));
      } catch (err) {
        this._lastAudioError = err?.message || 'Native audio preview start failed';
        try { window?.__mfPushRuntimeLog?.('audio', 'error', this._lastAudioError, 'AudioEngine'); } catch {}
      }
    }
  }

  syncPlayback(project, currentFrame, mediaMap) {
    if (!project || !Array.isArray(project.layers)) return;
    if (this.activeSources.length === 0 && this.activeStreams.length === 0 && this.nativeTracks.length === 0) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const syncInterval = this.nativeTracks.length > 0 ? 55 : 100;
    if (nowMs - this._lastStreamSyncMs < syncInterval) return;
    this._lastStreamSyncMs = nowMs;

    const fps = Math.max(1, Number(project.fps) || 30);
    const startupGracePassed = (nowMs - (this._playStartedAtPerfMs || 0)) > 220;
    let maxDriftMs = null;

    if (this.ctx && this.activeSources.length > 0) {
      for (const s of this.activeSources) {
        if (currentFrame < s.startFrame || currentFrame >= s.endFrame) continue;
        const expectedElapsedSec = (currentFrame - s.startFrame) / fps;
        const actualElapsedSec = Math.max(0, this.ctx.currentTime - s.ctxStartAt);
        const dMs = Math.abs(actualElapsedSec - expectedElapsedSec) * 1000;
        if (Number.isFinite(dMs)) {
          maxDriftMs = maxDriftMs === null ? dMs : Math.max(maxDriftMs, dMs);
        }
      }
    }

    if (this.nativeTracks.length > 0) {
      const bridge = typeof window !== 'undefined' ? window.AndroidBridge : null;
      if (typeof bridge?.syncNativeAudioPreview === 'function') {
        const updates = [];
        for (const nt of this.nativeTracks) {
          const layer = project.layers.find((l) => l.id === nt.layerId);
          const active = Boolean(
            layer &&
            layer.visible &&
            !layer.audioProps?.muted &&
            !layer.reversed &&
            currentFrame >= (Number(layer.startFrame) || 0) &&
            currentFrame < (Number(layer.endFrame) || 0)
          );
          if (!active) {
            updates.push({ layerId: nt.layerId, active: false, targetSrcSec: 0, speed: 1, volume: 0 });
            continue;
          }
          const params = this._computeStreamClipParams(project, layer, currentFrame, nt.mediaItem);
          updates.push({
            layerId: nt.layerId,
            active: true,
            targetSrcSec: params.targetSrcSec,
            speed: params.rate,
            volume: params.volume
          });
        }
        try {
          bridge.syncNativeAudioPreview(Number(currentFrame) || 0, JSON.stringify(updates));
        } catch {}
      }
    }

    for (const st of this.activeStreams) {
      if (st.stopped || st.ended) continue;
      const layer = project.layers.find((l) => l.id === st.layerId);
      if (!layer || !layer.visible || layer.audioProps?.muted || currentFrame >= layer.endFrame) {
        st.ended = true;
        try { st.el.pause(); } catch {}
        continue;
      }
      if (currentFrame < layer.startFrame) continue;

      const params = this._computeStreamClipParams(project, layer, currentFrame, st.mediaItem);
      st.lastTargetSrcSec = params.targetSrcSec;
      st.lastRate = params.rate;
      st.lastVolume = params.volume;
      const el = st.el;

      if (!st.started) {
        this._startStreamingTrack(st);
        continue;
      }

      if (Math.abs((el.volume || 0) - params.volume) > 0.015) {
        try { el.volume = params.volume; } catch {}
      }
      if (Math.abs((el.playbackRate || 1) - params.rate) > 0.025) {
        try { el.playbackRate = params.rate; } catch {}
      }
      if (el.readyState >= 2 && !el.seeking && !el.paused && !el.ended) {
        const driftMs = Math.abs((el.currentTime || 0) - params.targetSrcSec) * 1000;
        if (Number.isFinite(driftMs)) {
          maxDriftMs = maxDriftMs === null ? driftMs : Math.max(maxDriftMs, driftMs);
          if (startupGracePassed && driftMs > 140 && (nowMs - (st.lastResyncMs || 0)) > 450) {
            st.lastResyncMs = nowMs;
            this._audioDropouts++;
            try { el.currentTime = params.targetSrcSec; } catch {}
          }
        }
      }
    }

    if (maxDriftMs !== null) {
      this._lastMeasuredDriftMs = Math.round(maxDriftMs);
    }
  }

  getAudiblePlaybackFrame(project, currentFrame) {
    if (!project || !Array.isArray(project.layers)) return null;
    const fps = Math.max(1, Number(project.fps) || 30);

    // 1. Native Android AudioTrack clock (highest priority for 100MB MP4s/audio)
    if (this.nativeTracks.length > 0 && typeof window !== 'undefined' && window.AndroidBridge?.getNativeAudioClockJson) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!this._clockCache || nowMs - this._clockCacheAtMs >= 14) {
        try {
          this._clockCache = JSON.parse(window.AndroidBridge.getNativeAudioClockJson() || '{}');
          this._clockCacheAtMs = nowMs;
        } catch {
          this._clockCache = null;
        }
      }
      const tracks = this._clockCache?.playing && Array.isArray(this._clockCache.tracks) ? this._clockCache.tracks : null;
      if (tracks && tracks.length > 0) {
        for (const nt of tracks) {
          const layer = project.layers.find((l) => l.id === nt.layerId);
          if (!layer || !layer.visible || layer.reversed || layer.audioProps?.muted) continue;
          const hasCustomCurve = Array.isArray(layer?.customSpeedCurve) && layer.customSpeedCurve.length >= 2;
          if (hasCustomCurve || (layer.speedCurve && layer.speedCurve !== 'none')) continue;
          const stF = Number(layer.startFrame) || 0;
          const enF = Number(layer.endFrame) || 0;
          if (currentFrame < stF || currentFrame >= enF) continue;
          const baseOffsetSec = Math.max(0, (Number(layer.mediaOffsetFrames) || 0) / fps);
          const speed = Math.max(0.25, Math.min(4.0, Number(layer.speed) || Number(nt.speed) || 1));
          const elapsedSrcSec = Number(nt.srcSec) - baseOffsetSec;
          if (elapsedSrcSec >= -0.05) {
            return stF + (elapsedSrcSec / speed) * fps;
          }
        }
      }
    }

    // 2. WebAudio decoded PCM buffer clock
    if (this.ctx && this.ctx.state === 'running' && this.activeSources.length > 0) {
      const outLat = Number(this.ctx.outputLatency || this.ctx.baseLatency || 0);
      for (const s of this.activeSources) {
        const layer = project.layers.find((l) => l.id === s.layerId);
        if (!layer || !layer.visible || layer.reversed || layer.audioProps?.muted) continue;
        if (currentFrame >= s.startFrame && currentFrame < s.endFrame) {
          const elapsedSec = this.ctx.currentTime - s.ctxStartAt - (Number.isFinite(outLat) ? outLat : 0);
          if (elapsedSec >= 0) {
            return s.startFrame + elapsedSec * fps;
          }
        }
      }
    }

    // 3. Streaming HTMLAudioElement fallback
    for (const st of this.activeStreams) {
      if (st.stopped || st.ended || !st.started || st.buffering) continue;
      const el = st.el;
      if (!el || el.readyState < 2 || el.paused || el.seeking) continue;
      const layer = project.layers.find((l) => l.id === st.layerId);
      if (!layer || !layer.visible || layer.reversed || layer.audioProps?.muted) continue;
      const hasCustomCurve = Array.isArray(layer?.customSpeedCurve) && layer.customSpeedCurve.length >= 2;
      if (hasCustomCurve || (layer.speedCurve && layer.speedCurve !== 'none')) continue;
      const stF = Number(layer.startFrame) || 0;
      const enF = Number(layer.endFrame) || 0;
      if (currentFrame < stF || currentFrame >= enF) continue;
      const baseOffsetSec = Math.max(0, (Number(layer.mediaOffsetFrames) || 0) / fps);
      const speed = Math.max(0.25, Math.min(4.0, Number(layer.speed) || 1));
      const elapsedSrcSec = (Number(el.currentTime) || 0) - baseOffsetSec;
      if (elapsedSrcSec >= -0.05) {
        return stF + (elapsedSrcSec / speed) * fps;
      }
    }

    return null;
  }

  getDiagnostics(isPlaying = false) {
    const pcmCount = this.activeSources.length;
    const liveStreams = this.activeStreams.filter((s) => !s.stopped && !s.ended);
    const streamCount = liveStreams.length;
    const bufferingCount = liveStreams.filter((s) => s.buffering).length;
    let nativeMetrics = null;
    try {
      const raw = typeof window !== 'undefined' ? window.AndroidBridge?.getNativeAudioMetricsJson?.() : null;
      if (raw) nativeMetrics = JSON.parse(raw);
    } catch {}
    const nativeCount = Number(nativeMetrics?.activeTracks) || 0;
    const nativePlaying = Number(nativeMetrics?.playingTracks) || 0;
    const totalTracks = pcmCount + nativeCount + streamCount;
    const ctxState = this.ctx ? this.ctx.state : 'uninitialized';

    let playbackStatus = 'Idle';
    if (isPlaying) {
      if (totalTracks === 0) playbackStatus = 'Idle (No Audio Track)';
      else if (bufferingCount > 0) playbackStatus = 'Buffering';
      else if (pcmCount > 0 && nativeCount === 0 && streamCount === 0 && ctxState === 'suspended') playbackStatus = 'Suspended';
      else playbackStatus = 'Playing';
    }

    let bufferState = 'Idle';
    if (bufferingCount > 0) {
      bufferState = `Buffering (${bufferingCount} stream)`;
    } else if (nativeCount > 0 && pcmCount > 0) {
      bufferState = `Mixed (${pcmCount} PCM + ${nativePlaying || nativeCount} Native AudioTrack)`;
    } else if (nativeCount > 0) {
      bufferState = nativeMetrics?.bufferState || `Native AudioTrack (${nativeCount} track)`;
    } else if (pcmCount > 0 && streamCount > 0) {
      bufferState = `Mixed (${pcmCount} PCM + ${streamCount} HTTP 206)`;
    } else if (streamCount > 0) {
      bufferState = `Streaming HTTP 206 (${streamCount} track)`;
    } else if (pcmCount > 0) {
      bufferState = `Buffered PCM (${pcmCount} track)`;
    } else if (this.buffers.size > 0) {
      bufferState = `Cached (${this.buffers.size} PCM)`;
    }

    const sampleRate = this.ctx?.sampleRate
      ? Number(this.ctx.sampleRate)
      : (Number.isFinite(Number(nativeMetrics?.sampleRate)) && Number(nativeMetrics?.sampleRate) > 0
          ? Number(nativeMetrics.sampleRate)
          : null);
    let outputLatencyMs = null;
    if (this.ctx) {
      const rawLat = Number(this.ctx.outputLatency || this.ctx.baseLatency || 0);
      if (Number.isFinite(rawLat) && rawLat > 0) {
        outputLatencyMs = Math.round(rawLat * 1000);
      }
    }
    const nativeDrift = (nativeMetrics?.driftMs !== null && nativeMetrics?.driftMs !== undefined && Number.isFinite(Number(nativeMetrics.driftMs)))
      ? Number(nativeMetrics.driftMs)
      : null;
    const measuredDrift = this._lastMeasuredDriftMs !== null ? this._lastMeasuredDriftMs : nativeDrift;

    return {
      playbackStatus,
      ctxState,
      activeTracks: totalTracks,
      pcmTracks: pcmCount,
      nativeTracks: nativeCount,
      streamTracks: streamCount,
      cachedBuffers: this.buffers.size,
      bufferState,
      driftMs: isPlaying && totalTracks > 0 ? measuredDrift : null,
      dropoutCount: (this._audioDropouts || 0) + (Number(nativeMetrics?.dropouts) || 0),
      sampleRate,
      outputLatencyMs,
      lastError: this._lastAudioError || String(nativeMetrics?.lastError || '')
    };
  }

  buildNativeMixSpec(project, mediaMap, durationFramesOverride = null) {
    if (!project || !Array.isArray(project.layers)) return null;
    const fps = Math.max(1, Number(project.fps) || 30);
    const totalFrames = Math.max(1, durationFramesOverride || project.durationFrames || 150);
    const totalSec = Math.max(0.2, totalFrames / fps);
    const clips = [];

    for (const layer of project.layers) {
      if (!layer || !layer.visible) continue;
      if (layer.type !== 'audio' && layer.type !== 'video') continue;
      const ap = layer.audioProps || {};
      if (ap.muted || (ap.volume ?? 1) <= 0.001) continue;
      if (!layer.mediaId) continue;
      const mediaItem = mediaMap?.get?.(layer.mediaId);
      if (!mediaItem) continue;
      const fn = String(mediaItem.fileName || '').trim();
      if (!fn && !mediaItem.id) continue;

      const startSec = Math.max(0, (Number(layer.startFrame) || 0) / fps);
      const endSec = Math.max(startSec, (Number(layer.endFrame) || 0) / fps);
      if (startSec >= totalSec || endSec <= startSec) continue;

      clips.push({
        mediaId: mediaItem.id || layer.mediaId || '',
        fileName: fn,
        startSec,
        trimStartSec: Math.max(0, (Number(layer.mediaOffsetFrames) || 0) / fps),
        durSec: Math.max(0.05, Math.min(totalSec - startSec, endSec - startSec)),
        speed: Math.max(0.25, Math.min(4.0, Number(layer.speed) || 1)),
        pitchSemitones: Number(ap.pitchSemitones) || 0,
        preservePitch: ap.preservePitch !== false,
        volume: Number(ap.volume ?? 1),
        fadeInSec: Math.max(0, (Number(ap.fadeInFrames) || 0) / fps),
        fadeOutSec: Math.max(0, (Number(ap.fadeOutFrames) || 0) / fps),
        muted: Boolean(ap.muted),
        noiseCut: Boolean(ap.reduceNoise),
        normalize: Boolean(ap.normalize),
        reverse: Boolean(layer.reversed),
        eqPreset: String(ap.eqPreset || 'flat'),
        voiceFx: String(ap.voiceEffect || 'none')
      });
    }
    if (clips.length === 0) return null;
    return {
      durationSec: totalSec,
      masterVolume: Number(project.masterVolume ?? 1),
      clips
    };
  }

  /**
   * Mixes all active audio/video audio tracks into 44.1kHz stereo Int16 PCM Base64 for native AAC MP4 export.
   */
  async renderMixedPcm16Base64(project, mediaMap, durationFramesOverride = null) {
    const fps = project.fps || 30;
    const totalFrames = Math.max(1, durationFramesOverride || project.durationFrames || 150);
    const totalSec = Math.max(0.1, totalFrames / fps);
    const sampleRate = 44100;
    const totalSamples = Math.ceil(totalSec * sampleRate);

    const audioLayers = project.layers.filter(
      (l) => l.visible && (l.type === 'audio' || l.type === 'video') && !l.audioProps?.muted && l.mediaId
    );
    if (audioLayers.length === 0) return null;

    let anyDecoded = false;
    const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

    for (const layer of audioLayers) {
      const startSec = layer.startFrame / fps;
      const endSec = layer.endFrame / fps;
      if (startSec >= totalSec || endSec <= startSec) continue;

      const mediaItem = mediaMap?.get?.(layer.mediaId);
      if (!mediaItem) continue;
      const origBuf = await this.loadBuffer(mediaItem);
      if (!origBuf) continue;
      const buf = layer.reversed ? this.getReversedBuffer(mediaItem.id, origBuf) : origBuf;
      anyDecoded = true;

      const vol = layer.audioProps?.volume ?? 1.0;
      const fadeInSec = (layer.audioProps?.fadeInFrames || 0) / fps;
      const fadeOutSec = (layer.audioProps?.fadeOutFrames || 0) / fps;
      const durSec = Math.max(0.01, endSec - startSec);
      const totalTimelineFrames = Math.max(1, layer.endFrame - layer.startFrame);
      const clipSpanSrcSec = TimelineEngine.integrateSpeedCurveSourceFrames(layer, totalTimelineFrames) / fps;
      const baseOffsetSec = (layer.mediaOffsetFrames || 0) / fps;
      const windowEnd = Math.min(buf.duration, baseOffsetSec + clipSpanSrcSec);
      const offsetSec = layer.reversed
        ? Math.max(0, buf.duration - windowEnd)
        : baseOffsetSec;

      if (offsetSec >= buf.duration) continue;

      const src = offline.createBufferSource();
      src.buffer = buf;

      const gain = offline.createGain();
      this._scheduleSpeedCurve(src, layer, layer.startFrame, startSec, fps);
      this._scheduleGainWithKeyframes(
        gain.gain, layer, vol, layer.startFrame, layer.startFrame, startSec, fps,
        fadeInSec, fadeOutSec, endSec, durSec, 0, durSec
      );

      this.connectEffectsChain(offline, src, layer, gain, startSec);
      gain.connect(offline.destination);
      const safeSrcDur = Math.max(0.001, Math.min(buf.duration - offsetSec, clipSpanSrcSec));
      src.start(startSec, offsetSec, safeSrcDur);
      try {
        const stopAt = Math.min(totalSec, endSec);
        if (stopAt > startSec) src.stop(stopAt);
      } catch {}
    }

    if (!anyDecoded) return null;

    const rendered = await offline.startRendering();
    const left = rendered.getChannelData(0);
    const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;
    const int16 = new Int16Array(rendered.length * 2);

    for (let i = 0; i < rendered.length; i++) {
      const l = Math.max(-1, Math.min(1, left[i]));
      const r = Math.max(-1, Math.min(1, right[i]));
      int16[i * 2] = l < 0 ? l * 0x8000 : l * 0x7fff;
      int16[i * 2 + 1] = r < 0 ? r * 0x8000 : r * 0x7fff;
    }

    const bytes = new Uint8Array(int16.buffer);
    let binary = '';
    const chunk = 4096;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
}
