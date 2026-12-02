# Audit Teknis Arsitektur — Lukris Studio (MotionFlow)

**Tanggal Audit Awal:** 2026-12-01  
**Perangkat Uji Utama:** `realme RMX3710` | Android API 35 | Mali-G52 MC2 | 8-Core | 6 GB RAM  
**Sumber Acuan:** `AUDIT_TEKNIS_LUKRIS_STUDIO.txt` (root workspace)

---

## 1. Pemetaan Status Sistem (4 Kategori Ketat)

### 1.1 Sudah Diimplementasikan di Source Code
- **Hybrid UI & Bridge:** `MainActivity.kt` (`WebView` + `NativeGpuPreviewView` `TextureView` dalam `FrameLayout`, `MotionFlowBridge @JavascriptInterface`, asset loader `appassets.androidplatform.net`, `MediaStorageHelper` HTTP Range 206).
- **Native GPU Compositor & Video Decoder:** `NativeGpuPreviewView.kt` (EGL/GLES 2.0, `MediaCodec` -> `SurfaceTexture` OES pool maks 8, batas 4 decoder video aktif, `imageCache` LRU 24 MB, FBO offscreen `fxFboA/B` dan `sceneFboA/B`).
- **4 Mode Render Engine di Settings:** `native_gpu`, `webview`, `dynamic`, `alternating` (`app.js`).
- **Background Proxy Transcoder:** `VideoProxyWorker.kt` (Surface-to-Surface H.264 `MediaCodec` -> `proxy_<id>.mp4` `<= 640x480 @ 30fps` 1.2 Mbps, auto-pause saat playback/export/impor/analisis).
- **Direct Hardware Export:** `DirectGlExportEngine.kt` + `NativeMp4Exporter.kt` + `NativeAudioProcessor.kt` (Direct GLES ke Surface encoder H.264 + AAC + audio DSP mixer, dengan fallback WebGL).
- **Storage & Telemetry:** `MediaStorageHelper.kt` (`files/media`, `files/exports`, `clearTempCache`, `cleanupUnusedFiles`), `projectStorage.js` (`IndexedDB MotionFlowDB`), `telemetryMonitor.js` + `MainActivity.getSystemTelemetryJson()`.

### 1.2 Alur yang Terverifikasi Melalui Source Code
- Saat gejala macet terjadi, Settings memilih mode **WebView Rendering**, sehingga `NativeGpuPreviewView` di-pause dan decode/render berjalan via `<video>` HTML5 + WebGL2 di Chromium WebView.
- Ambang Proxy `"Auto"` sebelumnya terlalu tinggi: `evaluateProxyDecision()` (`rendererEngine.js`) memakai `DEFAULT_PROXY_CONCURRENT_THRESHOLD = 3`, sehingga 1–2 klip 1080p/2K/4K/HEVC tidak pernah memicu proxy pada mode Auto.
- Default project baru terlalu berat: `createEmptyProject()` (`projectStorage.js`) memakai default `fps = 60` (budget `16.6 ms/frame`) dan `motionBlur = true`.
- **Jalur Audio Preview:** Elemen `<video>` WebView selalu `vid.muted = true`. Sebelum P0, `AudioEngine.loadBuffer()` mengembalikan `null` untuk video dan file audio `> 24 MB` di Android agar JS heap tidak penuh, sehingga audio tersebut bisu saat preview *(sudah diberi jalur streaming sementara di P0)*.
- **Overhead Bridge Saat Mode Native GPU Aktif:** Master clock tetap di WebView `requestAnimationFrame` (`app.js`). Setiap frame playing tetap membangun `buildNativeGpuScene()` -> `JSON.stringify` -> `AndroidBridge.renderNativePreviewScene()`, mengunggah tekstur 2D lewat dataUrl Base64, dan tetap memanggil `renderer.renderFrame()` untuk overlay canvas. *(Target perbaikan P1)*.
- **Lifecycle & Cache Parsial:** `MainActivity.onPause()` hanya mem-pause WebView; decoder native baru dilepas di `onStop()`; `MediaStorageHelper` belum memiliki kuota cache global LRU 1 GB *(Target P2/P3)*.

### 1.3 Terbukti Melalui Pengujian Sebelumnya
- Gejala reproduksi: Video HD macet/patah-patah saat mode WebView Renderer/WebGL2 aktif di `RMX3710`.
- Tampilan HUD Telemetry & Thermal terkonfirmasi tampil di emulator (API 35).
- Benchmark metrik aktual antar-mode (`WebView` vs `Native GPU` vs `Proxy` vs `Export`) di `RMX3710` **belum terukur** (lihat `04_CHECKLIST_PENGUJIAN_RMX3710.md`).

### 1.4 Terindikasi Memerlukan Perbaikan / Optimasi
- Diagnostik jujur & perbaikan audio preview dasar (**Selesai di P0**).
- Pemindahan master clock playback & audio engine ke Native (**P1**).
- Adaptive Level 1–5 + Device Capability Profiler + Cache LRU 1 GB (**P2**).
- Pemisahan shader fast-path vs efek penuh + Lifecycle hardening (**P3**).
- Unified GLES Render Core untuk 100% Preview ↔ Export Parity (**P4**).

---

## 2. Daftar Akar Masalah (`[M1]` – `[M16]`)

### Playback Engine & Bridge
- **`[M1]` Master Clock di WebView RAF (`app.js`):** Pada mode WebView terjadi perebutan CPU/GPU di Chromium; pada mode Native GPU masih ada `JSON.stringify` + `JSONObject` parse per frame. *(Rencana: P1)*
- **`[M2]` Upload Tekstur Non-Video via Base64 PNG (`app.js`):** Teks/shape/sticker dirasterisasi di Canvas 2D JS lalu dikirim sebagai Base64 ke Native Bitmap. *(Rencana: P3)*
- **`[M3]` Seek & Flush Decoder Terlalu Agresif (`NativeGpuPreviewView.kt`):** `needSeek` memicu `codec.flush()` + `SEEK_TO_PREVIOUS_SYNC` yang pada GOP panjang menyebabkan stutter/frame beku. *(Rencana: P1)*
- **`[M4]` Fallback Diam-Diam ke Software Decoder (`NativeGpuPreviewView.kt`):** Tidak mengecek batas `CodecCapabilities` sebelum `configure()`, dan fallback ke `OMX.google`/`c2.android` tidak memicu auto-proxy. *(Rencana: P2)*

### Audio Engine & A/V Sync
- **`[M5]` Konflik `loadBuffer()` pada Klip Video & File Audio `> 24 MB`:** Mengembalikan `null` sehingga audio tidak terputar di preview. *(P0: sudah ditangani sementara lewat pool `<audio>` HTTP 206 Range; P1: Native Audio Engine)*
- **`[M6]` Tidak Ada Master Audio Clock Native:** `AudioContext` terpisah dari clock `MediaCodec` native. *(P0: ditambah pengukuran drift & dropout + resync `>260 ms`; P1: pindah total ke Native Audio Engine)*

### Proxy Engine, Resolusi & Codec
- **`[M7]` Ambang Proxy Auto Hanya Menghitung Jumlah Layer (`>= 3`):** 1–2 klip 1080p60/2K/4K/HEVC tidak memakai proxy di mode Auto. *(Rencana: P2)*
- **`[M8]` Default Project Baru 60 FPS + Motion Blur Aktif (`projectStorage.js`):** Budget frame hanya 16.6 ms sejak awal project dibuat. *(Rencana: P2)*
- **`[M9]` Belum Ada Degradasi Bertingkat Level 1 → Level 5:** Penurunan skala dinamis (100% → 72% → 48% → 36%), auto-proxy, prioritas decoder, dan thermal pacing. *(Rencana: P2)*

### Rendering, Memory, Cache & Lifecycle
- **`[M10]` Fragment Shader Monolitik (`NativeGpuPreviewView.kt`):** Satu shader besar menangani seluruh efek pada klip polos, kurang efisien untuk GPU tile-based (Mali-G52). *(Rencana: P3)*
- **`[M11]` Batas Decoder Statis & Tanpa Eviction Saat Export:** `maxActiveVideoDecoders = 4` di preview dan `videoDecoders` HashMap tanpa eviction di `DirectGlExportEngine.kt`. *(Rencana: P2/P4)*
- **`[M12]` Cache Penyimpanan Tanpa Kuota LRU Global 1 GB (`MediaStorageHelper.kt`).** *(Rencana: P2)*
- **`[M13]` Lifecycle `onPause` & `onTrimMemory` Belum Tuntas (`MainActivity.kt`):** *(P0: sudah menambahkan pelacakan `lastTrimMemoryLevel` untuk diagnostik memory pressure; pemangkasan cache agresif & stop playback di `onPause` dijadwalkan di P3)*.

### Telemetry & Export Parity
- **`[M14]` Angka Fallback yang Berisiko Dianggap Hardware Utilization:** `gpuLoadPct` dan fallback `cpuPct` dari frame budget. *(Selesai diperbaiki di P0)*
- **`[M15]` Metrik Diagnostik Penting Belum Tersedia:** Dropped frames, Decode ms, Codec/Res/FPS, Native/Java Heap, Texture Cache, Memory Pressure, Audio Drift/Dropout, Thermal Throttling, Export Report. *(Selesai ditambahkan di P0)*
- **`[M16]` Export & Preview Belum Berbagi Satu Core GLES Tunggal (`DirectGlExportEngine.kt` vs `NativeGpuPreviewView.kt`).** *(Rencana: P4)*

---

## 3. Diagram Arsitektur Aktual (Pasca P0) vs Arsitektur Target (Pasca P1–P4)

### Kondisi Saat Ini (Pasca P0)
- **WebView (`app.js`, `rendererEngine.js`, `audioEngine.js`):** Masih memegang Master Clock `requestAnimationFrame()`, UI Editor, serta preview audio hybrid (`AudioContext` untuk audio `<= 24 MB` + `<audio>` HTTP 206 streaming pool untuk audio video & file `> 24 MB`).
- **Telemetry & Diagnostik (Baru di P0):** `MainActivity` + `NativeGpuPreviewView` + `rendererEngine` + `audioEngine` mengirim metrik nyata ke `telemetryMonitor.js` dan Dashboard Monitor `#settingsPaneMonitor`.
- **Kotlin Native:** `NativeGpuPreviewView` (EGL/GLES 2.0 + 4x `MediaCodec` + OES), `VideoProxyWorker`, `DirectGlExportEngine`.

### Target Arsitektur Akhir (Setelah P1–P4)
- **WebView:** Fokus murni sebagai UI Editor/Timeline/Inspector + Diagnostics Viewer; hanya mengirim diff/event edit (bukan JSON per frame) dan menerima throttled playhead/telemetry (`~15–30 Hz`).
- **Kotlin Native Engine Coordinator:**
  - `Native Master Clock & Timeline Evaluator` ↔ tersinkron dengan `Native Audio Engine` (Oboe / `AudioTrack`).
  - `Adaptive Device Controller` (Profiler + Level 1–5 + Thermal Manager).
  - `Smart Priority Decoder Pool` → `Unified GLES Render Core` (dipakai bersama Preview & Export).
  - `Adaptive Proxy Engine` + `Adaptive Cache & Lifecycle Manager` (kuota 1 GB LRU).
