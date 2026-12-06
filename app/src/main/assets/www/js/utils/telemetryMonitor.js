/**
 * Utility untuk mencatat log aktivitas realtime Video/GPU, CPU, RAM, Audio, dan Thermal
 * dalam Bahasa Indonesia secara akurat berbasis data hardware/OS aktual tanpa estimasi palsu.
 */

export function formatLogClock(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export class TelemetryLogStore {
  constructor(maxPerCategory = 36) {
    this.maxPerCategory = Math.max(10, Number(maxPerCategory) || 36);
    this.logs = {
      gpu: [],
      cpu: [],
      ram: [],
      audio: [],
      thermal: []
    };
    this._lastSigByCategory = {
      gpu: '',
      cpu: '',
      ram: '',
      audio: '',
      thermal: ''
    };
  }

  record(category, message, level = 'info', dedupeKey = '', now = new Date()) {
    const cat = this.logs[category] ? category : 'cpu';
    const list = this.logs[cat];
    const text = String(message || '').trim();
    if (!text) return null;

    const sig = dedupeKey || `${level}|${text}`;
    const timeStr = formatLogClock(now);
    const last = list.length > 0 ? list[0] : null;
    if (last && last.sig === sig) {
      last.time = timeStr;
      last.text = text;
      last.count = (last.count || 1) + 1;
      return last;
    }

    const entry = {
      id: `${cat}_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
      time: timeStr,
      level, // 'info' | 'ok' | 'warn' | 'danger'
      text,
      sig,
      count: 1
    };
    list.unshift(entry);
    if (list.length > this.maxPerCategory) {
      list.length = this.maxPerCategory;
    }
    this._lastSigByCategory[cat] = sig;
    return entry;
  }

  getEntries(category) {
    const cat = this.logs[category] ? category : 'cpu';
    return this.logs[cat].slice();
  }

  clear(category = null) {
    if (category && this.logs[category]) {
      this.logs[category] = [];
      this._lastSigByCategory[category] = '';
      return;
    }
    Object.keys(this.logs).forEach((k) => {
      this.logs[k] = [];
      this._lastSigByCategory[k] = '';
    });
  }
}

const toFiniteNumOrNull = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);

export function buildTelemetrySnapshotLogs(logStore, m, appState = {}) {
  if (!logStore || !m) return;
  const layerCount = Math.max(0, Number(appState.layerCount ?? 0));
  const mediaCount = Math.max(0, Number(appState.mediaCount ?? 0));
  const isPlaying = Boolean(appState.isPlaying);
  const is3D = Boolean(appState.is3D);
  const activeTaskTitles = Array.isArray(appState.activeTaskTitles) ? appState.activeTaskTitles : [];
  const cacheItemsCount = Math.max(0, Number(appState.cacheItemsCount ?? 0));

  // 1. Video & GPU Live Status Log (frame timing + decoder + proxy — never faked as HW GPU %)
  const engineName = 'Native GPU (OpenGL ES)';
  const rendererShort = String(m.gpuRendererName || 'N/A').slice(0, 64);
  const lastActiveMs = toFiniteNumOrNull(m.gpuLastActiveMs);
  if (m.gpuIsIdle && !isPlaying) {
    const lastMsTxt = lastActiveMs !== null && lastActiveMs > 0 ? ` · frame terakhir ${lastActiveMs.toFixed(2)} ms` : '';
    logStore.record(
      'gpu',
      `Renderer Idle (0 ms aktif, 0 FPS, GPU Util N/A) — ${engineName}, ${layerCount} layer, drop ${m.droppedFrames ?? 0}${lastMsTxt}`,
      'ok',
      `gpu_idle_${engineName}_${layerCount}_${m.droppedFrames ?? 0}`
    );
  } else {
    const gpuLvl = (m.frameBudgetPct || 0) > 85 ? 'danger' : (m.frameBudgetPct || 0) > 55 ? 'warn' : 'info';
    const decodeMs = toFiniteNumOrNull(m.decodeMs);
    const decodeTxt = decodeMs !== null ? `${decodeMs.toFixed(2)} ms` : 'N/A';
    const gpuFps = toFiniteNumOrNull(m.gpuFps) ?? 0;
    const processMs = toFiniteNumOrNull(m.processMs) ?? 0;
    const renderMs = toFiniteNumOrNull(m.renderMs) ?? 0;
    logStore.record(
      'gpu',
      `${gpuFps.toFixed(1)} FPS · Proc ${processMs.toFixed(2)} ms · Render ${renderMs.toFixed(2)} ms · Decode ${decodeTxt} · Drop ${m.droppedFrames ?? 0} · Decoder ${m.activeDecoders || 0}/${m.maxDecoders || 0} [${rendererShort}]`,
      gpuLvl,
      `gpu_active_${isPlaying ? 'play' : 'edit'}_${layerCount}_${m.activeDecoders || 0}_${is3D ? '3d' : '2d'}_${m.droppedFrames ?? 0}`
    );
  }

  // 2. CPU Live Status Log (only genuine OS / Process metrics)
  const appCpu = toFiniteNumOrNull(m.cpuAppPct);
  const sysCpu = toFiniteNumOrNull(m.cpuSysPct);
  const taskDesc = activeTaskTitles.length > 0
    ? `Tugas aktif: ${activeTaskTitles.join(', ')}`
    : (isPlaying ? 'Playback timeline aktif' : 'Editor diam');
  const cpuValForLvl = appCpu !== null ? appCpu : (sysCpu !== null ? sysCpu : 0);
  const cpuLvl = cpuValForLvl > 65 ? 'danger' : (cpuValForLvl > 35 || (sysCpu !== null && sysCpu > 75)) ? 'warn' : 'ok';
  const cpuParts = [];
  cpuParts.push(`CPU App: ${appCpu !== null ? `${appCpu.toFixed(1)}%` : 'N/A'}`);
  cpuParts.push(`CPU OS (/proc/stat): ${sysCpu !== null ? `${sysCpu.toFixed(1)}%` : 'N/A (OS Restricted)'}`);
  if (m.activeThreads > 0) cpuParts.push(`${m.activeThreads} thread JVM`);
  cpuParts.push(taskDesc);
  logStore.record(
    'cpu',
    cpuParts.join(' · '),
    cpuLvl,
    `cpu_tick_${isPlaying ? 'play' : 'idle'}_${activeTaskTitles.join(',')}_${cpuLvl}`
  );

  // 3. RAM & Memory Pressure Log
  const ramPctNum = toFiniteNumOrNull(m.ramPct);
  const appPssMb = toFiniteNumOrNull(m.appPssMb);
  const nativeHeapAllocMb = toFiniteNumOrNull(m.nativeHeapAllocMb);
  const textureCacheMb = toFiniteNumOrNull(m.textureCacheMb);
  const ramLvl = m.memoryPressure === 'Critical' || (ramPctNum !== null && ramPctNum >= 85)
    ? 'danger'
    : (m.memoryPressure === 'High' || m.memoryPressure === 'Moderate' || (ramPctNum !== null && ramPctNum >= 70))
      ? 'warn'
      : 'ok';
  const pssTxt = appPssMb !== null ? `PSS ${appPssMb.toFixed(1)} MB` : 'PSS N/A';
  const nativeHeapTxt = nativeHeapAllocMb !== null ? `Native Heap ${nativeHeapAllocMb.toFixed(1)} MB` : 'Native Heap N/A';
  const texTxt = textureCacheMb !== null ? `Tex Cache ${textureCacheMb.toFixed(2)} MB` : 'Tex Cache N/A';
  logStore.record(
    'ram',
    `RAM ${ramPctNum !== null ? `${ramPctNum.toFixed(1)}%` : 'N/A'} (${m.ramDetail || 'N/A'}) · ${pssTxt} · ${nativeHeapTxt} · ${texTxt} · Pressure: ${m.memoryPressure || 'N/A'} · ${mediaCount} media, ${cacheItemsCount} cache`,
    ramLvl,
    `ram_tick_${mediaCount}_${m.memoryPressure || 'na'}_${ramLvl}`
  );

  // 4. Audio Status Log
  if (m.audio) {
    const a = m.audio;
    const driftMs = toFiniteNumOrNull(a.driftMs);
    const aLvl = (a.dropoutCount || 0) > 0 || a.playbackStatus === 'Buffering' || a.playbackStatus === 'Suspended' ? 'warn' : 'ok';
    const driftTxt = driftMs !== null ? `${driftMs} ms` : 'N/A';
    logStore.record(
      'audio',
      `Status: ${a.playbackStatus || 'Idle'} · Track aktif: ${a.activeTracks ?? 0} (PCM ${a.pcmTracks ?? 0}, Stream ${a.streamTracks ?? 0}) · Buffer: ${a.bufferState || 'Idle'} · Drift: ${driftTxt} · Dropout: ${a.dropoutCount ?? 0}`,
      aLvl,
      `audio_${a.playbackStatus || 'Idle'}_${a.activeTracks ?? 0}_${a.dropoutCount ?? 0}`
    );
  }

  // 5. Thermal Status Log
  const batteryTempC = toFiniteNumOrNull(m.batteryTempC);
  const thermalHeadroom = toFiniteNumOrNull(m.thermalHeadroom);
  const thermalLabel = m.thermalLabel || 'Unsupported';
  const battTxt = batteryTempC !== null ? `Baterai ${batteryTempC.toFixed(1)}°C` : 'Baterai N/A';
  const hrTxt = thermalHeadroom !== null ? `Headroom ${Math.round(thermalHeadroom * 100)}%` : 'Headroom N/A';
  const thrTxt = m.isThrottling === true ? 'THROTTLING AKTIF' : m.isThrottling === false ? 'Tidak Throttle' : 'Throttle Unsupported';
  const tLvl = m.isThrottling === true ? 'danger' : ((m.thermalCode ?? -1) >= 2 || (batteryTempC !== null && batteryTempC >= 40)) ? 'warn' : 'ok';
  logStore.record(
    'thermal',
    `OS Thermal: ${thermalLabel} · ${battTxt} · ${hrTxt} · ${thrTxt}`,
    tLvl,
    `therm_${thermalLabel}_${m.isThrottling}_${Math.round(batteryTempC || 0)}`
  );
}

export function buildTelemetryDiagnosis(category, m, appState = {}) {
  const cat = ['gpu', 'cpu', 'ram', 'audio', 'thermal'].includes(category) ? category : 'gpu';
  const layerCount = Math.max(0, Number(appState.layerCount ?? 0));
  const mediaCount = Math.max(0, Number(appState.mediaCount ?? 0));
  const isPlaying = Boolean(appState.isPlaying);
  const is3D = Boolean(appState.is3D);
  const isEmulator = /emulator|translator|angle|swiftshader|goldfish|ranchu|sdk_gphone/i.test(
    `${m?.gpuRendererName || ''} ${m?.deviceModel || ''}`
  );

  if (cat === 'gpu') {
    const tips = [];
    tips.push('Catatan akurasi: OpenGL ES & WebGL tidak mengekspos persentase utilisasi hardware GPU (%). Bar "Frame Budget" menampilkan rasio waktu render frame terhadap target budget FPS.');
    if (isEmulator) {
      tips.push('Perangkat terdeteksi menggunakan GPU Emulator/ANGLE. Overhead translasi awal ~5–8 ms per frame adalah normal di emulator.');
    }
    if (m?.gpuIsIdle && !isPlaying) {
      tips.push('Preview dalam kondisi Idle (0 FPS aktif, tidak menggambar ulang berulang).');
    } else if ((m?.gpuFrameMs || 0) > 28) {
      tips.push('Total frame time mendekati atau melewati budget FPS. Kurangi layer efek Blur/VFX/Chroma atau turunkan FPS / kualitas preview.');
    }
    if ((m?.droppedFrames || 0) > 0) {
      tips.push(`Terdeteksi ${m.droppedFrames} dropped frames. Aktifkan Proxy Video HD atau mode Native GPU jika playback video HD tersendat.`);
    }
    if (is3D) {
      tips.push('Mode Preview 3D sedang aktif; kembalikan ke 2D saat menyusun klip dasar untuk mengurangi pass rendering.');
    }
    if (m?.usingNativeGpu) {
      tips.push(`Native GPU GLES aktif (${m?.hwDecoders || 0} HW video codec di perangkat). Codec aktif: ${m?.activeCodecNames || 'Idle'}.`);
    } else {
      tips.push('Native GPU GLES menanti Surface siap.');
    }
    if (layerCount === 0) {
      tips.push('Belum ada klip di timeline.');
    }
    const gpuFps = toFiniteNumOrNull(m?.gpuFps) ?? 0;
    const gpuFrameMs = toFiniteNumOrNull(m?.gpuFrameMs) ?? 0;
    return {
      title: 'Diagnostik Video & GPU',
      subtitle: m?.gpuIsIdle
        ? 'Idle (0 FPS aktif · GPU Util N/A)'
        : `${gpuFps.toFixed(1)} FPS · Frame ${gpuFrameMs.toFixed(2)} ms · Drop ${m?.droppedFrames ?? 0}`,
      tips
    };
  }

  if (cat === 'cpu') {
    const appCpu = toFiniteNumOrNull(m?.cpuAppPct);
    const sysCpu = toFiniteNumOrNull(m?.cpuSysPct);
    const tips = [];

    if (appCpu === null && sysCpu === null) {
      tips.push('API CPU tidak tersedia pada environment browser ini (ditampilkan N/A tanpa angka perkiraan).');
    } else if (appCpu !== null && sysCpu !== null && sysCpu > 45 && appCpu < 15) {
      tips.push(`CPU proses Lukris ringan (${appCpu.toFixed(1)}%). Beban sistem ${sysCpu.toFixed(1)}% berasal dari proses OS lain.`);
    } else if (appCpu !== null && appCpu > 40) {
      tips.push(`CPU proses aplikasi mencapai ${appCpu.toFixed(1)}%. Jeda playback saat mengedit detail keyframe atau turunkan kualitas preview.`);
    } else {
      tips.push('Beban CPU proses aplikasi berada dalam rentang normal.');
    }
    if (sysCpu === null && (m?.cores || 0) > 0) {
      tips.push('CPU Total Sistem (/proc/stat) berstatus N/A karena pembatasan SELinux Android modern (API 26+); angka CPU App berasal dari Process.getElapsedCpuTime().');
    }
    if (layerCount > 8) {
      tips.push(`Timeline memiliki ${layerCount} layer; sembunyikan/bisukan layer yang tidak perlu untuk mengurangi beban sinkronisasi.`);
    }
    return {
      title: 'Diagnostik CPU',
      subtitle: appCpu !== null
        ? `App CPU: ${appCpu.toFixed(1)}% · OS CPU: ${sysCpu !== null ? `${sysCpu.toFixed(1)}%` : 'N/A'}`
        : 'CPU: N/A (Unsupported)',
      tips
    };
  }

  if (cat === 'audio') {
    const a = m?.audio || {};
    const driftMs = toFiniteNumOrNull(a.driftMs);
    const tips = [];
    tips.push(`Status: ${a.playbackStatus || 'Idle'} · Buffer: ${a.bufferState || 'Idle'} · Track aktif: ${a.activeTracks ?? 0} (Native ${a.nativeTracks ?? 0}, PCM ${a.pcmTracks ?? 0}, HTTP 206 Stream ${a.streamTracks ?? 0}).`);
    if (driftMs !== null) {
      tips.push(`Drift A/V terukur: ${driftMs} ms (${driftMs > 180 ? 'Tinggi — dilakukan resync otomatis' : 'Dalam toleransi preview JS'}).`);
    } else {
      tips.push('Drift A/V hanya diukur saat playback audio aktif (N/A saat idle).');
    }
    if ((a.dropoutCount || 0) > 0) {
      tips.push(`Tercatat ${a.dropoutCount} kejadian buffering/stall/resync pada sesi ini.`);
    }
    if (a.lastError) {
      tips.push(`Error audio terakhir: ${a.lastError}`);
    }
    return {
      title: 'Diagnostik Audio Preview',
      subtitle: `Status: ${a.playbackStatus || 'Idle'} · Drift: ${driftMs !== null ? `${driftMs} ms` : 'N/A'}`,
      tips
    };
  }

  if (cat === 'thermal') {
    const tips = [];
    const thermalHeadroom = toFiniteNumOrNull(m?.thermalHeadroom);
    const batteryTempC = toFiniteNumOrNull(m?.batteryTempC);
    tips.push(`Android Thermal Status: ${m?.thermalLabel || 'Unsupported'} · Thermal Headroom: ${thermalHeadroom !== null ? `${Math.round(thermalHeadroom * 100)}%` : 'N/A'}.`);
    tips.push(`Suhu Baterai: ${batteryTempC !== null ? `${batteryTempC.toFixed(1)}°C` : 'N/A'} · Indikasi Throttle: ${m?.throttlingReason || 'Unsupported'}.`);
    if (m?.isThrottling === true) {
      tips.push('Peringatan: Perangkat melaporkan kondisi throttling termal! Kurangi resolusi preview atau beri jeda pendinginan.');
    } else if (batteryTempC !== null && batteryTempC >= 41) {
      tips.push('Suhu baterai mulai hangat (≥41°C). Pertimbangkan mode preview Rendah atau aktifkan Proxy.');
    }
    return {
      title: 'Diagnostik Thermal Perangkat',
      subtitle: `${m?.thermalLabel || 'Unsupported'}${batteryTempC !== null ? ` · Baterai ${batteryTempC.toFixed(1)}°C` : ''}`,
      tips
    };
  }

  // RAM
  const tips = [];
  const pss = toFiniteNumOrNull(m?.appPssMb);
  const ramPct = toFiniteNumOrNull(m?.ramPct);
  const nativeHeapAllocMb = toFiniteNumOrNull(m?.nativeHeapAllocMb);
  const textureCacheMb = toFiniteNumOrNull(m?.textureCacheMb);
  if (m?.memoryPressure === 'Critical' || m?.memoryPressure === 'High' || (ramPct !== null && ramPct >= 80)) {
    tips.push(`Tekanan memori tinggi (${m?.memoryPressure || 'High'}). Gunakan "Bersihkan Cache" untuk melepas buffer thumbnail/tekstur tidak aktif.`);
  } else {
    tips.push(`Memory Pressure: ${m?.memoryPressure || 'N/A'} · App PSS: ${pss !== null ? `${pss.toFixed(1)} MB` : 'N/A'} · Native Heap: ${nativeHeapAllocMb !== null ? `${nativeHeapAllocMb.toFixed(1)} MB` : 'N/A'}.`);
  }
  if (textureCacheMb !== null) {
    tips.push(`Texture Cache terpantau: ${textureCacheMb.toFixed(2)} MB (${m?.uploadedTextures ?? 0} tekstur GL).`);
  }
  if (mediaCount > 8) {
    tips.push(`Library memiliki ${mediaCount} media; hapus media tak terpakai jika RAM perangkat mulai penuh.`);
  }

  return {
    title: 'Diagnostik Memori & Cache',
    subtitle: `${m?.ramDetail || 'N/A'} · Pressure: ${m?.memoryPressure || 'N/A'}`,
    tips
  };
}

export class AppRuntimeLogStore {
  constructor(maxEntries = 220) {
    this.maxEntries = Math.max(40, Number(maxEntries) || 220);
    this.entries = [];
  }

  record(category, message, level = 'info', source = 'JS') {
    const text = String(message || '').trim();
    if (!text) return null;
    const now = new Date();
    const ts = now.getTime();
    const clock = formatLogClock(now);
    const cat = String(category || 'SYSTEM').toUpperCase();
    const lvl = String(level || 'info').toLowerCase();
    const src = String(source || 'JS');
    const last = this.entries[0];
    if (last && last.cat === cat && last.msg === text && last.source === src && (ts - last.ts) < 2500) {
      last.ts = ts;
      last.clock = clock;
      last.count = (last.count || 1) + 1;
      return last;
    }
    const item = {
      id: `js_${ts}_${Math.random().toString(36).slice(2, 6)}`,
      ts,
      clock,
      cat,
      level: lvl,
      source: src,
      msg: text,
      count: 1
    };
    this.entries.unshift(item);
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }
    return item;
  }

  clear() {
    this.entries = [];
  }

  getCombinedLogs(nativeJson = '[]', filterCat = 'ALL') {
    let nativeEntries = [];
    try {
      const parsed = typeof nativeJson === 'string' ? JSON.parse(nativeJson || '[]') : nativeJson;
      if (Array.isArray(parsed)) nativeEntries = parsed;
    } catch {}

    const combined = [
      ...this.entries,
      ...nativeEntries.map((n, i) => ({
        id: `nat_${n.ts || 0}_${i}`,
        ts: Number(n.ts) || 0,
        clock: String(n.clock || '--:--:--'),
        cat: String(n.cat || 'NATIVE').toUpperCase(),
        level: String(n.level || 'info').toLowerCase(),
        source: String(n.source || 'Native'),
        msg: String(n.msg || ''),
        count: 1
      }))
    ];

    combined.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const catFilter = String(filterCat || 'ALL').toUpperCase();
    if (catFilter === 'ALL') return combined;
    return combined.filter((e) => {
      if (catFilter === 'ERROR') return e.level === 'error' || e.level === 'danger' || e.level === 'warn';
      if (catFilter === 'MEDIA') return e.cat === 'MEDIA' || e.cat === 'IMPORT' || e.cat === 'EXPORT' || e.cat === 'PROXY' || e.cat === 'AUDIO';
      if (catFilter === 'GPU') return e.cat === 'GPU' || e.cat === 'RENDER' || e.cat === 'THERMAL';
      return e.cat === catFilter;
    });
  }
}

export function buildTemperatureSummary(nativeData) {
  const sensors = Array.isArray(nativeData?.temperatures) ? nativeData.temperatures : [];
  const toNum = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);
  const batteryTempC = toNum(nativeData?.batteryTempC);
  const cpuTempC = toNum(nativeData?.cpuTempC);
  const gpuTempC = toNum(nativeData?.gpuTempC);
  const maxSensorTempC = toNum(nativeData?.maxSensorTempC);
  const thermalHeadroom = toNum(nativeData?.thermalHeadroom);
  const available = Boolean(
    nativeData?.tempAvailable ||
    sensors.length > 0 ||
    batteryTempC !== null ||
    cpuTempC !== null ||
    gpuTempC !== null ||
    thermalHeadroom !== null
  );
  return {
    available,
    batteryTempC,
    cpuTempC,
    gpuTempC,
    maxSensorTempC,
    thermalHeadroom,
    sensors
  };
}

export function buildDiagnosticReportText(m, appState = {}, history = [], mergedLogs = []) {
  const fmtVal = (v, unit = '') => (v === null || v === undefined || v === '' ? 'N/A' : `${v}${unit}`);
  const fmtFixed = (v, digits, unit = '') => {
    const n = toFiniteNumOrNull(v);
    return n !== null ? `${n.toFixed(digits)}${unit}` : 'N/A';
  };
  const frameBudgetNum = toFiniteNumOrNull(m?.frameBudgetPct);
  const thermalHeadroomNum = toFiniteNumOrNull(m?.thermalHeadroom);
  const sourceFpsNum = toFiniteNumOrNull(m?.sourceFps);
  const driftNum = toFiniteNumOrNull(m?.audio?.driftMs);
  const lines = [];
  lines.push('============================================================');
  lines.push('LUKRIS STUDIO (MOTIONFLOW) - DIAGNOSTIC REPORT (P0)');
  lines.push(`Generated At   : ${new Date().toISOString()}`);
  lines.push(`Device         : ${m?.deviceModel || 'Unknown'}`);
  lines.push(`Engine Mode    : Native GPU GLES (MediaCodec + OpenGL ES)`);
  lines.push(`Project        : ${appState?.projectName || 'Untitled'} (${appState?.resolution || 'N/A'} @ ${appState?.targetFps || 'N/A'} FPS)`);
  lines.push(`Timeline       : ${appState?.layerCount ?? 0} layers · ${appState?.mediaCount ?? 0} media · Playing=${Boolean(appState?.isPlaying)}`);
  lines.push('------------------------------------------------------------');
  lines.push('[VIDEO & GPU DIAGNOSTICS]');
  lines.push(`Renderer            : ${fmtVal(m?.gpuRendererName)}`);
  lines.push(`GPU Utilization (%) : N/A (Hardware counter unsupported on GLES/WebGL)`);
  lines.push(`Actual FPS          : ${m?.gpuIsIdle ? '0.0 (Idle)' : fmtFixed(m?.gpuFps, 1)}`);
  lines.push(`Dropped Frames      : ${fmtVal(m?.droppedFrames)}`);
  lines.push(`Frame Process Time  : ${fmtFixed(m?.processMs, 2, ' ms')}`);
  lines.push(`Frame Render Time   : ${fmtFixed(m?.renderMs, 2, ' ms')}`);
  lines.push(`Total Frame Time    : ${fmtFixed(m?.gpuFrameMs, 2, ' ms')} (Budget: ${frameBudgetNum !== null ? `${Math.round(frameBudgetNum)}%` : 'N/A'})`);
  lines.push(`Decode Time         : ${fmtFixed(m?.decodeMs, 2, ' ms')}`);
  lines.push(`Source Codec/Res/FPS: ${fmtVal(m?.sourceCodec)} · ${fmtVal(m?.sourceRes)} · ${sourceFpsNum !== null ? `${sourceFpsNum} FPS` : 'N/A'}`);
  lines.push(`Active Decoders     : ${m?.activeDecoders ?? 0}/${m?.maxDecoders ?? 0} (HW=${m?.hwActiveDecoders ?? 0}, SW=${m?.swActiveDecoders ?? 0}) ${m?.activeCodecNames || ''}`);
  lines.push(`Proxy Status        : ${m?.proxyActive ? 'Active' : 'Off (Original)'} · Proxy Res: ${fmtVal(m?.proxyRes)} · Ready: ${m?.proxyReadyCount ?? 0}, Queue: ${m?.proxyQueuedCount ?? 0}`);
  lines.push(`Compositor / GL     : Layer=${fmtVal(m?.compositorLastVideoLayerId)} · Tex=${m?.compositorLastTexId ?? 0}(${fmtVal(m?.compositorLastTexTarget)}) · Shader=${fmtVal(m?.compositorLastShaderMode)} · Visible=${Boolean(m?.compositorVideoLayerVisible)} · Draws=${m?.videoDrawCallCount ?? 0} · PassOK=${m?.lastRenderPassOk !== false} · GLerr=${fmtVal(m?.lastGlError)} (${m?.glDrawErrorCount ?? 0})`);
  if (Array.isArray(m?.videoSlotsInfo) && m.videoSlotsInfo.length > 0) {
    m.videoSlotsInfo.forEach((s, idx) => {
      lines.push(`  [Slot #${idx + 1}] dec=${fmtVal(s.decoderId)} state=${fmtVal(s.decoderState)} layer=${fmtVal(s.timelineLayerId)} media=${fmtVal(s.mediaId)} codec=${fmtVal(s.activeCodecName)}(hw=${Boolean(s.isHardware)}) track=${s.extractorTrackIndex ?? -1} inQ=${s.inputQueuedCount ?? 0} outRcv=${s.outputReceivedCount ?? 0} outRen=${s.renderedOutputCount ?? 0} pts=${s.lastOutputPtsUs ?? -1}us sz=${s.lastOutputSize ?? 0} | oes=${s.oesSlotId ?? -1} tex=${s.texId ?? 0} cb=${s.frameAvailableCount ?? 0} upd=${s.updateTexImageCount ?? 0} matOK=${Boolean(s.texMatrixValid)} err=${fmtVal(s.lastUpdateTexImageError)} | proxy=${Boolean(s.isProxy)} frameReady=${Boolean(s.decodedFrameReady)} src=${fmtVal(s.sourceUri)}`);
    });
  }
  lines.push('------------------------------------------------------------');
  lines.push('[CPU DIAGNOSTICS]');
  lines.push(`App Process CPU     : ${fmtFixed(m?.cpuAppPct, 1, '%')}`);
  lines.push(`OS System CPU       : ${toFiniteNumOrNull(m?.cpuSysPct) !== null ? fmtFixed(m?.cpuSysPct, 1, '%') : 'N/A (OS Restricted)'}`);
  lines.push(`Cores / Threads     : ${fmtVal(m?.cores)} cores / ${fmtVal(m?.activeThreads)} threads`);
  lines.push('------------------------------------------------------------');
  lines.push('[MEMORY DIAGNOSTICS]');
  lines.push(`Device RAM          : ${fmtVal(m?.ramDetail)} (${fmtFixed(m?.ramPct, 1, '%')})`);
  lines.push(`App PSS             : ${fmtFixed(m?.appPssMb, 1, ' MB')}`);
  lines.push(`Java / JVM Heap     : ${toFiniteNumOrNull(m?.jvmHeapUsedMb) !== null ? `${fmtFixed(m?.jvmHeapUsedMb, 1)} / ${fmtVal(m?.jvmHeapMaxMb)} MB` : 'N/A'}`);
  lines.push(`Native Heap         : ${toFiniteNumOrNull(m?.nativeHeapAllocMb) !== null ? `${fmtFixed(m?.nativeHeapAllocMb, 1)} / ${fmtVal(m?.nativeHeapSizeMb)} MB (Native PSS ${fmtVal(m?.nativePssMb, ' MB')})` : 'N/A'}`);
  lines.push(`Texture Cache       : ${fmtFixed(m?.textureCacheMb, 2, ' MB')} (${m?.uploadedTextures ?? 0} tex)`);
  lines.push(`Memory Pressure     : ${fmtVal(m?.memoryPressure)} (trimLevel=${fmtVal(m?.lastTrimLevel)})`);
  lines.push('------------------------------------------------------------');
  lines.push('[AUDIO DIAGNOSTICS]');
  lines.push(`Playback Status     : ${fmtVal(m?.audio?.playbackStatus)} (AudioContext=${fmtVal(m?.audio?.ctxState)})`);
  lines.push(`Active Tracks       : ${m?.audio?.activeTracks ?? 0} (Native=${m?.audio?.nativeTracks ?? 0}, PCM=${m?.audio?.pcmTracks ?? 0}, Stream206=${m?.audio?.streamTracks ?? 0})`);
  lines.push(`Buffer State        : ${fmtVal(m?.audio?.bufferState)}`);
  lines.push(`A/V Drift           : ${driftNum !== null ? `${driftNum} ms` : 'N/A'}`);
  lines.push(`Dropouts / Stalls   : ${m?.audio?.dropoutCount ?? 0}`);
  lines.push(`SampleRate / Latency: ${fmtVal(m?.audio?.sampleRate, ' Hz')} / ${fmtVal(m?.audio?.outputLatencyMs, ' ms')}`);
  if (m?.audio?.lastError) lines.push(`Last Audio Error    : ${m.audio.lastError}`);
  lines.push('------------------------------------------------------------');
  lines.push('[THERMAL DIAGNOSTICS]');
  lines.push(`Battery Temperature : ${fmtFixed(m?.batteryTempC, 1, '°C')}`);
  lines.push(`Android Thermal     : ${fmtVal(m?.thermalLabel)} (Supported=${Boolean(m?.thermalSupported)})`);
  lines.push(`Thermal Headroom    : ${thermalHeadroomNum !== null ? `${Math.round(thermalHeadroomNum * 100)}%` : 'N/A'}`);
  lines.push(`Throttling          : ${m?.isThrottling === true ? 'YES' : m?.isThrottling === false ? 'NO' : 'Unsupported'} (${fmtVal(m?.throttlingReason)})`);
  if (Array.isArray(m?.temperatures) && m.temperatures.length > 0) {
    lines.push(`Sensors (${m.temperatures.length})        : ${m.temperatures.map((s) => `${s.label}=${s.tempC}°C [${s.source}]`).join('; ')}`);
  }
  lines.push('------------------------------------------------------------');
  lines.push(`[RECENT REALTIME SAMPLES (${Array.isArray(history) ? history.length : 0})]`);
  (history || []).slice(-12).forEach((pt, idx) => {
    lines.push(`#${idx + 1} CPU=${pt.cpu ?? 'N/A'}% RAM=${pt.ram ?? 'N/A'}% FrameBudget=${pt.budget ?? 0}% FPS=${pt.fps ?? 0} Temp=${pt.temp ?? 'N/A'}°C`);
  });
  lines.push('------------------------------------------------------------');
  const errLogs = (mergedLogs || []).filter((l) => l && (l.level === 'error' || l.level === 'danger' || l.level === 'warn'));
  lines.push(`[ERROR & WARNING HISTORY (${errLogs.length})]`);
  if (errLogs.length === 0) {
    lines.push('(No errors or warnings recorded)');
  } else {
    errLogs.slice(0, 30).forEach((l) => {
      lines.push(`[${l.time || '--:--:--'}] [${String(l.level || 'warn').toUpperCase()}] [${l.category || 'SYS'}] (${l.source || ''}) ${l.message}`);
    });
  }
  lines.push('------------------------------------------------------------');
  lines.push(`[RECENT RUNTIME LOGS (${Math.min(50, (mergedLogs || []).length)}/${(mergedLogs || []).length})]`);
  (mergedLogs || []).slice(0, 50).forEach((l) => {
    lines.push(`[${l.time || '--:--:--'}] [${String(l.level || 'info').toUpperCase()}] [${l.category || 'SYS'}] (${l.source || ''}) ${l.message}`);
  });
  lines.push('============================================================');
  return lines.join('\n');
}


