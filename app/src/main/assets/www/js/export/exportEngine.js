import { KeyframeEngine } from '../engine/keyframeEngine.js';
import { LutManager } from '../engine/lutParser.js';

export class ExportEngine {
  constructor(renderer, audioEngine) {
    this.renderer = renderer;
    this.audioEngine = audioEngine;
    this.cancelled = false;
    this.lastResult = null;
  }

  isNativeAvailable() {
    return Boolean(window.AndroidBridge && typeof window.AndroidBridge.startVideoExport === 'function');
  }

  isDirectGlNativeAvailable() {
    return Boolean(
      window.AndroidBridge &&
      typeof window.AndroidBridge.startDirectExportSession === 'function' &&
      typeof window.AndroidBridge.pushExportSceneFrame === 'function'
    );
  }

  getCapabilities() {
    if (this.isNativeAvailable()) {
      try {
        return JSON.parse(window.AndroidBridge.getExportCapabilities());
      } catch {}
    }
    return { supports4K: false, maxWidth: 1920, maxHeight: 1080 };
  }

  computeOutputDimensions(project, preset) {
    const pw = Math.max(2, Number(project.width) || 1280);
    const ph = Math.max(2, Number(project.height) || 720);
    let shortSide = 720;
    if (preset === '480p') shortSide = 480;
    if (preset === '1080p') shortSide = 1080;
    if (preset === '4k') shortSide = 2160;

    const toEven = (n) => Math.max(2, Math.round(n / 2) * 2);
    if (pw === ph) return { width: toEven(shortSide), height: toEven(shortSide) };
    if (ph > pw) {
      return {
        width: toEven(shortSide),
        height: toEven(shortSide * (ph / pw))
      };
    }
    return {
      width: toEven(shortSide * (pw / ph)),
      height: toEven(shortSide)
    };
  }

  getBitrateMbps(quality, resPreset, fps = 60) {
    const resScale = resPreset === '4k' ? 1.8 : resPreset === '480p' ? 0.55 : resPreset === '720p' ? 0.75 : 1.0;
    const base = quality === 'ultra' ? 20 : quality === 'high' ? 12 : quality === 'medium' ? 7 : 4;
    const safeFps = Math.max(12, Math.min(120, Number(fps) || 60));
    const fpsScale = safeFps >= 100 ? 1.9 : safeFps >= 85 ? 1.7 : safeFps >= 50 ? 1.45 : safeFps >= 45 ? 1.3 : safeFps <= 24 ? 0.9 : 1.0;
    return Math.max(2, Math.min(60, Math.round(base * resScale * fpsScale)));
  }

  getEffectiveDurationFrames(project, trimTrailingEmpty = true) {
    const layers = Array.isArray(project?.layers) ? project.layers : [];
    const contentLayers = layers.filter((l) => l && l.visible !== false && l.type !== 'camera');
    if (contentLayers.length === 0) {
      return 0;
    }
    const maxEnd = Math.max(0, ...contentLayers.map((l) => Number(l.endFrame) || 0));
    if (maxEnd <= 0) return 0;
    const rawDur = Math.max(0, Number(project?.durationFrames) || 0);
    if (!trimTrailingEmpty) {
      return Math.max(rawDur, maxEnd);
    }
    return rawDur > 0 ? Math.min(rawDur, maxEnd) : maxEnd;
  }

  estimateFileSizeMb(project, resPreset, quality, includeAudio = true, trimTrailingEmpty = true, fps = 60) {
    const effFrames = this.getEffectiveDurationFrames(project, trimTrailingEmpty);
    if (effFrames <= 0) return 0;
    const sec = Math.max(0.1, effFrames / Math.max(1, project.fps || 60));
    const vMbps = this.getBitrateMbps(quality, resPreset, fps);
    const aMbps = includeAudio ? 0.192 : 0;
    return Number((((vMbps + aMbps) * sec) / 8).toFixed(2));
  }

  cancel() {
    this.cancelled = true;
    if (this.isNativeAvailable()) {
      window.AndroidBridge.cancelVideoExport();
    }
  }

  async _yieldUiFrame() {
    if (typeof requestAnimationFrame === 'function') {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (!done) {
            done = true;
            resolve();
          }
        };
        requestAnimationFrame(() => setTimeout(finish, 0));
        setTimeout(finish, 24);
      });
    } else {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  async _finishNativeExport(onProgress) {
    const hasAsyncBridge = typeof window !== 'undefined' &&
      window.AndroidBridge &&
      typeof window.AndroidBridge.finishVideoExportAsync === 'function' &&
      window.__mfNative;

    if (hasAsyncBridge) {
      const jobId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      return await new Promise((resolve, reject) => {
        if (!window.__mfNative._exportJobs) window.__mfNative._exportJobs = new Map();
        const cleanup = () => {
          window.__mfNative._exportJobs?.delete?.(jobId);
        };
        window.__mfNative._exportJobs.set(jobId, {
          onComplete: (resultJson) => {
            cleanup();
            try {
              const parsed = typeof resultJson === 'string' ? JSON.parse(resultJson) : resultJson;
              if (parsed?.ok && parsed.result) resolve(parsed.result);
              else if (parsed && parsed.fileName) resolve(parsed);
              else reject(new Error(parsed?.error || 'Muxer finalize failed'));
            } catch (e) {
              reject(e);
            }
          },
          onError: (errMsg) => {
            cleanup();
            reject(new Error(String(errMsg || 'Muxer finalize failed')));
          }
        });
        try {
          window.AndroidBridge.finishVideoExportAsync(jobId);
        } catch (err) {
          cleanup();
          reject(err);
        }
      });
    }

    onProgress(94, 'Menutup container MP4...');
    await this._yieldUiFrame();
    const fin = JSON.parse(window.AndroidBridge.finishVideoExport());
    if (!fin.ok) throw new Error(fin.error || 'Muxer finalize failed');
    return fin.result;
  }

  async exportProject({
    project,
    mediaMap,
    resPreset,
    fps,
    quality,
    includeAudio,
    trimTrailingEmpty = true,
    fileName,
    customUri = '',
    fileHandle = null,
    onProgress
  }) {
    this.cancelled = false;
    const safeFps = Math.max(12, Math.min(120, Math.round(Number(fps) || 60)));
    const { width, height } = this.computeOutputDimensions(project, resPreset);
    const bitrateMbps = this.getBitrateMbps(quality, resPreset, safeFps);
    const useLosslessFrames = quality === 'ultra';
    const effProjectFrames = this.getEffectiveDurationFrames(project, trimTrailingEmpty);
    if (effProjectFrames <= 0) {
      throw new Error('Timeline masih kosong. Tambahkan video, foto, teks, atau objek sebelum export.');
    }
    const projFps = Math.max(1, Number(project.fps) || 60);
    const totalExportFrames = Math.max(
      1,
      Math.round((effProjectFrames / projFps) * safeFps)
    );
    const baseName = (fileName || `${project.name || 'LUKRIS STUDIO'}.mp4`).replace(/[\\/:*?"<>|]/g, '_');
    const safeName = /\.mp4$/i.test(baseName) ? baseName : `${baseName}.mp4`;

    const hasNativeHooks = typeof window !== 'undefined' && window.__mfNative;
    const prevProgressHandler = hasNativeHooks ? window.__mfNative._exportProgressHandler : null;
    if (hasNativeHooks) {
      window.__mfNative._exportProgressHandler = (pct, detail) => {
        const clamped = Math.max(0, Math.min(99, Math.round(Number(pct) || 0)));
        onProgress(clamped, String(detail || 'Memproses export...'));
      };
    }

    try {
      // Preferred Zero-Copy Direct Native GLES Surface + Streaming Native Audio DSP Export (bypass when Three.js World/PBR/GLTF features are active)
      if (!this.renderer?.projectHasThreeWorldOrExtrude?.(project) && this.isDirectGlNativeAvailable()) {
        const mixSpec = includeAudio ? this.audioEngine.buildNativeMixSpec(project, mediaMap, effProjectFrames) : null;
        const useNativeAudio = Boolean(mixSpec && window.AndroidBridge?.mixExportAudioNative);
        let fallbackPcmBase64 = null;
        if (includeAudio && !useNativeAudio) {
          onProgress(2, 'Mixing audio tracks (AAC)...');
          await this._yieldUiFrame();
          fallbackPcmBase64 = await this.audioEngine.renderMixedPcm16Base64(project, mediaMap, effProjectFrames);
        }
        const hasAudioStream = useNativeAudio || Boolean(fallbackPcmBase64);

        const directInit = JSON.parse(
          window.AndroidBridge.startDirectExportSession(
            JSON.stringify({
              width,
              height,
              fps: safeFps,
              bitrateMbps,
              totalFrames: totalExportFrames,
              includeAudio: hasAudioStream,
              fileName: safeName,
              customUri: customUri || ''
            })
          )
        );

        if (directInit.ok) {
          LutManager.resetExportSessionCache();
          const uploadedTokens = new Map();
          try {
            if (useNativeAudio) {
              onProgress(4, 'Mixing audio DSP (WSOLA / Pitch / EQ / LUFS)...');
              await this._yieldUiFrame();
              const mixRes = JSON.parse(window.AndroidBridge.mixExportAudioNative(JSON.stringify(mixSpec)));
              if (!mixRes.ok) throw new Error(mixRes.error || 'Native audio mix failed');
              onProgress(9, 'Audio stream siap');
            } else if (fallbackPcmBase64) {
              onProgress(5, 'Encoding AAC audio stream...');
              await this._yieldUiFrame();
              const aRes = JSON.parse(window.AndroidBridge.pushExportAudioPcm(fallbackPcmBase64));
              if (!aRes.ok) throw new Error(aRes.error || 'Audio encode failed');
              onProgress(9, 'Audio stream siap');
            } else {
              onProgress(10, 'Memulai Direct GPU Export...');
            }
            await this._yieldUiFrame();

            const hasCam3d = Boolean(project.camera?.enabled);
            let lastProgressUiMs = 0;
            let lastYieldMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
            for (let i = 0; i < totalExportFrames; i++) {
              if (this.cancelled) {
                throw new Error('Export cancelled by user');
              }
              const projectFrame = (i / safeFps) * projFps;
              const isFlat2D = !hasCam3d && !this.renderer.hasAny3DContentAtFrame(project, projectFrame, false);
              const offload = this.renderer.buildNativeGpuScene(
                project,
                projectFrame,
                mediaMap,
                false,
                isFlat2D,
                false,
                { fullNative: true, isDirectExport: true, uploadedTokens }
              );
              if (!offload.scenePayload) {
                throw new Error('Failed to serialize scene frame for Direct GL Export');
              }
              if (Array.isArray(offload.textureUploads)) {
                for (const up of offload.textureUploads) {
                  if (up?.texKey && up?.dataUrl) {
                    window.AndroidBridge.uploadDirectExportTexture(up.texKey, String(up.token || '1'), up.dataUrl);
                    uploadedTokens.set(up.texKey, String(up.token || '1'));
                  }
                }
              }
              if (Array.isArray(offload.lutUploads)) {
                for (const lu of offload.lutUploads) {
                  if (lu?.lutKey) {
                    LutManager.ensureUploadedToDirectExport(lu.lutKey, lu.customCubeText || '');
                  }
                }
              }

              const pushRes = JSON.parse(
                window.AndroidBridge.pushExportSceneFrame(i, JSON.stringify(offload.scenePayload))
              );
              if (!pushRes.ok) throw new Error(pushRes.error || `Direct GL frame ${i} error`);

              const nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
              const shouldUpdate = i === 0 || i === totalExportFrames - 1 || nowMs - lastProgressUiMs >= 45;
              if (shouldUpdate) {
                lastProgressUiMs = nowMs;
                const pct = Math.min(90, Math.round(10 + ((i + 1) / totalExportFrames) * 80));
                onProgress(pct, `Frame ${i + 1} / ${totalExportFrames} · ${width}×${height} · ${safeFps}fps`);
              }
              if (nowMs - lastYieldMs >= 32 || i === totalExportFrames - 1) {
                lastYieldMs = nowMs;
                await this._yieldUiFrame();
              }
            }

            onProgress(91, 'Menyelesaikan encoder & muxer MP4...');
            await this._yieldUiFrame();
            const result = await this._finishNativeExport(onProgress);
            this.lastResult = result;
            onProgress(100, 'Export selesai (100%)');
            return result;
          } catch (err) {
            try { window.AndroidBridge.cancelVideoExport?.(); } catch {}
            throw err;
          }
        }
      }

      const offscreen = document.createElement('canvas');
      offscreen.width = width;
      offscreen.height = height;

      if (this.isNativeAvailable()) {
        let pcmBase64 = null;
        if (includeAudio) {
          onProgress(2, 'Mixing audio tracks (AAC)...');
          await this._yieldUiFrame();
          pcmBase64 = await this.audioEngine.renderMixedPcm16Base64(project, mediaMap, effProjectFrames);
        }

        const initRes = JSON.parse(
          window.AndroidBridge.startVideoExport(
            JSON.stringify({
              width,
              height,
              fps: safeFps,
              bitrateMbps,
              totalFrames: totalExportFrames,
              includeAudio: Boolean(pcmBase64),
              fileName: safeName,
              customUri: customUri || ''
            })
          )
        );
        if (!initRes.ok) throw new Error(initRes.error || 'Failed to start native MediaCodec');

        try {
          if (pcmBase64) {
            onProgress(5, 'Encoding AAC audio stream...');
            await this._yieldUiFrame();
            const aRes = JSON.parse(window.AndroidBridge.pushExportAudioPcm(pcmBase64));
            if (!aRes.ok) throw new Error(aRes.error || 'Audio encode failed');
            onProgress(9, 'Audio stream siap');
          } else {
            onProgress(10, 'Memulai encode video...');
          }
          await this._yieldUiFrame();

          for (let i = 0; i < totalExportFrames; i++) {
            if (this.cancelled) {
              throw new Error('Export cancelled by user');
            }
            const projectFrame = (i / safeFps) * projFps;
            await this.renderer.seekVideosForFrame(project, projectFrame, mediaMap, true);
            this.renderer.renderFrame(project, projectFrame, mediaMap, null, offscreen, width, height);

            const frameDataUrl = useLosslessFrames
              ? offscreen.toDataURL('image/png')
              : offscreen.toDataURL('image/jpeg', quality === 'high' ? 0.96 : 0.92);
            const pushRes = JSON.parse(window.AndroidBridge.pushExportFrame(i, frameDataUrl));
            if (!pushRes.ok) throw new Error(pushRes.error || `Frame ${i} encode error`);

            const pct = Math.min(90, Math.round(10 + ((i + 1) / totalExportFrames) * 80));
            onProgress(pct, `Encoding frame ${i + 1} / ${totalExportFrames} (${width}×${height} · ${safeFps}fps)`);

            if (i % 2 === 0 || i === totalExportFrames - 1) {
              await this._yieldUiFrame();
            }
          }

          onProgress(91, 'Menyelesaikan encoder & muxer MP4...');
          await this._yieldUiFrame();
          const result = await this._finishNativeExport(onProgress);
          this.lastResult = result;
          onProgress(100, 'Export selesai (100%)');
          return result;
        } catch (err) {
          try { window.AndroidBridge.cancelVideoExport?.(); } catch {}
          throw err;
        }
      }

      // Browser fallback (WebM via MediaRecorder if tested outside Android WebView)
      const fallbackRes = await this.exportWebFallback({
        project,
        mediaMap,
        offscreen,
        width,
        height,
        fps: safeFps,
        totalExportFrames,
        fileName: safeName,
        fileHandle,
        onProgress
      });
      onProgress(100, 'Export selesai (100%)');
      return fallbackRes;
    } finally {
      if (hasNativeHooks) {
        window.__mfNative._exportProgressHandler = prevProgressHandler || null;
      }
    }
  }

  async exportWebFallback({ project, mediaMap, offscreen, width, height, fps, totalExportFrames, fileName, fileHandle = null, onProgress }) {
    const stream = offscreen.captureStream(fps);
    const mimeType = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.('video/webm')
      ? 'video/webm'
      : undefined;
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    const donePromise = new Promise((resolve) => {
      recorder.onstop = async () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const outName = (fileName || 'LUKRIS_STUDIO_Export').replace(/\.mp4$/i, '.webm');
        let savedCustom = false;
        if (fileHandle && typeof fileHandle.createWritable === 'function') {
          try {
            const writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();
            savedCustom = true;
          } catch {}
        }
        let url = '';
        if (!savedCustom) {
          url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = outName;
          a.click();
          setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 4000);
        }
        resolve({
          fileName: fileHandle?.name || outName,
          sizeBytes: blob.size,
          internalPath: '',
          contentUri: url,
          isCustomLocation: savedCustom
        });
      };
    });

    recorder.start();
    const frameIntervalMs = 1000 / fps;
    for (let i = 0; i < totalExportFrames; i++) {
      if (this.cancelled) {
        recorder.stop();
        throw new Error('Cancelled');
      }
      const projectFrame = (i / fps) * (project.fps || 30);
      await this.renderer.seekVideosForFrame(project, projectFrame, mediaMap, true);
      this.renderer.renderFrame(project, projectFrame, mediaMap, null, offscreen, width, height);
      const pct = Math.round(((i + 1) / totalExportFrames) * 100);
      onProgress(pct, `Rendering frame ${i + 1} / ${totalExportFrames}`);
      await new Promise((r) => setTimeout(r, frameIntervalMs));
    }
    recorder.stop();
    const res = await donePromise;
    this.lastResult = res;
    return res;
  }
}
