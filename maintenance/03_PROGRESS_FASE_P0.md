# Detail Progress Implementasi — FASE P0

**Status:** Implementasi selesai dan berhasil dikompilasi (`compile_applet` + `node --check`). Menunggu pengujian perangkat fisik (`RMX3710`) dan persetujuan user sebelum melanjutkan ke P1.

---

## 1. Daftar File yang Diubah pada Fase P0

1. `app/src/main/java/com/example/NativeGpuPreviewView.kt`
2. `app/src/main/java/com/example/MainActivity.kt`
3. `app/src/main/assets/www/js/engine/rendererEngine.js`
4. `app/src/main/assets/www/js/engine/audioEngine.js`
5. `app/src/main/assets/www/js/utils/telemetryMonitor.js`
6. `app/src/main/assets/www/editor.html`
7. `app/src/main/assets/www/css/studio.css`
8. `app/src/main/assets/www/js/app.js`

---

## 2. Rincian Perubahan Per File

### 2.1 `app/src/main/java/com/example/NativeGpuPreviewView.kt`
- **Memory & Texture Cache Tracking:** Menambahkan field `byteCount` pada `ImageTexEntry`, `UploadedTexEntry`, `LutTexEntry`, dan `AiMaskTexEntry`, serta perhitungan total byte FBO (`fxFboA/B`, `sceneFboA/B`) di `getRuntimeMetrics()` untuk melaporkan `textureCacheMb` dan `bitmapCacheMb`.
- **Video Decoder Diagnostics:** Pada `VideoDecoderSlot`, menambahkan ekstraksi metadata track sumber (`sourceCodecLabel`, `sourceWidth`, `sourceHeight`, `sourceFps`), Exponential Moving Average waktu decode (`avgDecodeMs`), penghitung `droppedFrames` / `totalDroppedFrames`, serta flag `isProxyStream`.
- **Frame Timing Breakdown:** Memecah timing `drawGlFrame()` menjadi `lastFrameProcessMs` (`processMs`), `lastFrameGpuDrawMs` (`renderMs`), dan `lastFrameRenderMs`.
- **Output `getRuntimeMetrics()`:** Kini mengekspos `processMs`, `renderMs`, `decodeMs` (`null` bila tidak ada decoder aktif), `droppedFrames`, `activeCodecNames`, `sourceCodec`, `sourceRes`, `sourceFps`, `proxyRes`, `textureCacheMb`, dan `bitmapCacheMb`.

### 2.2 `app/src/main/java/com/example/MainActivity.kt`
- **Memory & Pressure Diagnostics:** Menambahkan pelacakan `lastTrimMemoryLevel` & `lastTrimMemoryAtMs` pada `onTrimMemory()`. Di `getSystemTelemetryJson()`, menambahkan `ramThresholdMb`, `nativePssMb`, `nativeHeapAllocatedMb` (`Debug.getNativeHeapAllocatedSize()`), `nativeHeapSizeMb`, `lastTrimLevel`, dan label `memoryPressure` (`Normal`, `Moderate`, `High`, `Critical`).
- **Telemetry Accuracy & Thermal:** Menetapkan `gpuUtilSupported = false` secara eksplisit (tidak mengarang angka GPU %). Memisahkan `thermalSupported`, `headroomSupported`, `isThrottling`, dan `throttlingReason` (`thermalCode = -1`, `thermalLabel = "Unsupported"` pada perangkat di bawah API 29; `isThrottling` hanya `true` jika `THERMAL_STATUS_SEVERE` ke atas atau `headroom >= 1.0`).
- **Diagnostic Export Bridge:** Menambahkan `createDiagnosticReportLauncher` (`ActivityResultContracts.CreateDocument("text/plain")`) serta metode `@JavascriptInterface`:
  - `copyTextToClipboard(text)`
  - `exportDiagnosticReportFile(suggestedName, content)` (mengirim callback hasil ke `window.__mfNative.onDiagnosticReportExported`).

### 2.3 `app/src/main/assets/www/js/engine/rendererEngine.js`
- **Timing & Dropped Frames WebView:** Menambahkan pelacakan `lastProcessDurationMs`, `lastDrawDurationMs`, dan `droppedFrames` di `renderFrame()` (termasuk deteksi frame interval `dt > targetBudgetMs * 1.85` saat playback aktif dan pembacaan `getVideoPlaybackQuality()?.droppedVideoFrames`).
- **Snapshot Diagnostik WebView:** Menambahkan `getDiagnosticsSnapshot(project, frame, mediaMap)` untuk menghasilkan `processMs`, `renderMs`, `totalMs`, `fps`, `droppedFrames`, `activeDecoders`, `activeProxyStreams`, `proxyActive`, `sourceRes`, `proxyRes`, `sourceFps`, `sourceCodec: null`, `textureCount`, dan `textureCacheMb` (`glPreview.textureMeta` + `frameScratchMap` + `imageCache`).

### 2.4 `app/src/main/assets/www/js/engine/audioEngine.js`
- **Fix Preview Audio Video & File > 24 MB (Tanpa P1 Native Audio Rewrite):**
  - Menambahkan pool elemen `<audio>` (`activeStreams`, `_streamElementPool`, `_acquireStreamElement`, `_computeStreamClipParams`, `_startStreamingTrack`) yang memanfaatkan endpoint lokal `MediaStorageHelper.serveFileWithRange` (HTTP `206 Partial Content`).
  - Jalur streaming ini otomatis aktif saat `loadBuffer(mediaItem)` mengembalikan `null` (audio bawaan klip video maupun file audio `> 24 MB` di Android), sementara klip audio `<= 24 MB` yang sudah ter-decode tetap memakai WebAudio `AudioBuffer` dan jalur export tetap tidak berubah.
- **Sync & Audio Diagnostics:**
  - Menambahkan `syncPlayback(project, currentFrame, mediaMap)` untuk memperbarui volume keyframe/fade/playbackRate secara live, mengukur drift (`ms`), serta melakukan auto-resync dan mencatat `_audioDropouts` bila drift melebihi `260 ms`.
  - Menambahkan `getDiagnostics(isPlaying)` yang melaporkan `playbackStatus`, `ctxState`, `activeTracks`, `pcmTracks`, `streamTracks`, `bufferState`, `driftMs`, `dropoutCount`, `sampleRate`, `outputLatencyMs`, dan `lastError`.
  - Memperbarui `purgeMediaCache()` dan `stopAll()` agar elemen `<audio>` pool dan event listener-nya dibersihkan dengan aman.

### 2.5 `app/src/main/assets/www/js/utils/telemetryMonitor.js`
- Memperluas `TelemetryLogStore` ke 5 kategori (`gpu`, `cpu`, `ram`, `audio`, `thermal`).
- Menghapus seluruh inferensi/estimasi palsu di `buildTelemetrySnapshotLogs()` dan `buildTelemetryDiagnosis()`, menggantinya dengan status jujur `N/A` atau `Unsupported`.
- Menambahkan `buildDiagnosticReportText(m, appState, history, mergedLogs)` untuk memformat laporan diagnostik teks lengkap siap salin/ekspor.

### 2.6 `app/src/main/assets/www/editor.html` & `app/src/main/assets/www/css/studio.css`
- Merombak `#settingsPaneMonitor` menjadi P0 Diagnostic Dashboard:
  - Action Bar dengan tombol `btnCopyDebugLogs` (**Copy Debug Logs**) dan `btnExportDiagnosticReport` (**Export Diagnostic Report**).
  - 5 Kartu Kategori: Video & GPU, CPU, RAM & Memory Pressure, Audio Preview (`cardMonitorAudio`), Thermal & Throttling (`cardMonitorTemp`).
  - Panel Detail/Log per kategori (`telemetryDetailPanel`), grafik realtime 5-seri (`cnvMonitorSparkline`), serta panel riwayat Error & Warning (`monitorErrorHistoryList`, `lblMonitorErrorCount`).
- Menambahkan kelas `.mf-diag-kv-grid`, `.mf-diag-kv`, dan `.mf-diag-action-btn` dengan dukungan tema gelap & terang di `studio.css`.

### 2.7 `app/src/main/assets/www/js/app.js`
- Menghubungkan `this.audioEngine?.syncPlayback?.(this.project, this.currentFrame, this.mediaMap)` pada loop forward playback `tick()`.
- Menulis ulang `collectRealtimeSystemTelemetry()` tanpa fallback CPU/GPU palsu.
- Memperbarui `selectTelemetryCard()`, `renderTelemetryDetailPanel()`, `sampleAndRenderTelemetry()`, dan `drawMonitorSparkline()` untuk mendukung 5 kategori, seluruh metrik P0 baru, dan error history.
- Menambahkan `copyDebugLogsReport()`, `exportDiagnosticReport()`, handler `window.__mfNative.onDiagnosticReportExported`, serta listener tombol `#btnCopyDebugLogs` dan `#btnExportDiagnosticReport`.

---

## 3. Keterbatasan Perangkat / OS yang Dilaporkan Secara Jujur

- **GPU Utilization (%):** OpenGL ES / WebGL Android standar tidak mengekspos utilisasi shader/core GPU ke aplikasi → tampil `N/A` (`gpuUtilSupported = false`).
- **OS CPU % (`/proc/stat`):** Diblokir oleh SELinux pada Android API 26+ → tampil `N/A (OS Restricted)` jika akses ditolak OS.
- **Decode Time & Nama Codec di Mode WebView:** Elemen `<video>` HTML5 Chromium tidak mengekspos waktu decode per frame maupun nama codec decoder HW/SW → tampil `N/A`.
- **Thermal Status / Headroom / Suhu CPU-GPU:** Memerlukan Android API 29+ (`PowerManager.currentThermalStatus`), API 30+ (`getThermalHeadroom`), atau izin sysfs vendor OEM; jika tidak tersedia akan tampil `Unsupported` / `N/A`.

---

## 4. Verifikasi yang Sudah Dilakukan vs yang Belum

- **Sudah Dijalankan:**
  - `compile_applet` (Gradle Android build): **SUKSES** (`Build succeeded - the applet is compiled`).
  - `node --check` pada `audioEngine.js`, `rendererEngine.js`, `telemetryMonitor.js`, `themePalettes.js`, `app.js`: **SUKSES** (exit code `0`, tidak ada syntax error).
  - Unit Test Suite (`node --test app/tests/motionflow.test.mjs` — **136/136 LULUS**, `node --test app/tests/lukrisHome.test.mjs` — **18/18 LULUS**): **SUKSES** (termasuk verifikasi 5 kategori telemetry jujur P0, `toFiniteNumOrNull` guard pada metrik parsial, dan `buildDiagnosticReportText`).
- **Belum Dijalankan:**
  - Seluruh pengujian runtime pada perangkat fisik (`realme RMX3710`) sesuai skenario `TEST-01` s/d `TEST-06` belum dijalankan karena lingkungan cloud tidak memiliki akses ADB/perangkat fisik (**BELUM DIUJI**).

---

## 5. Risiko Transisi P0 → P1 yang Perlu Diperhatikan Saat Uji

- Preview audio klip video & audio `> 24 MB` pada P0 menggunakan pool `<audio>` HTML5 (HTTP 206 Range). Karena masih berjalan di WebView (belum memakai Native Master Clock P1):
  - Klip video yang di-**reverse** (`layer.reversed`) sengaja tetap dibisukan pada preview `<audio>` karena Chromium tidak mendukung pemutaran `<audio>` mundur (`playbackRate < 0`).
  - Seek/scrub cepat beruntun berpotensi menimbulkan drift sesaat hingga disinkronkan ulang di threshold `> 260 ms` (tercatat pada metric `Dropout Count`).
  - Semua keterbatasan sinkronisasi ini akan digantikan secara permanen oleh **Native Audio Engine (Oboe / `AudioTrack`)** pada **FASE P1** setelah P0 disetujui.
