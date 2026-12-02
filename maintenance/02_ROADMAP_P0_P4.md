# Roadmap Pengembangan Terprioritas (P0 – P4)

Dokumen ini menjadi tracker resmi progres maintenance Lukris Studio.  
Tanda `[x]` berarti **kode sudah diimplementasikan & lolos kompilasi/syntax check**.  
Tanda `[~]` berarti **kode selesai, namun masih menunggu uji runtime di perangkat fisik**.  
Tanda `[ ]` berarti **belum dikerjakan**.

---

## FASE P0 — Diagnostik Jujur, Baseline Audio & Dashboard Monitor
**Status Fase:** **KODE SELESAI & COMPILED — MENUNGGU PENGUJIAN PERANGKAT (`RMX3710`) & APPROVAL USER**

- [x] **Telemetry Accuracy:** Hapus angka fallback/estimasi palsu GPU % dan CPU %; tampilkan `N/A` atau `Unsupported` bila OS/hardware tidak mendukung.
- [x] **Video Diagnostics:** Actual FPS, Dropped Frames, Frame Process Time (ms), Render Time (ms), Decode Time (ms / `N/A` di WebView), Codec/Resolusi/FPS sumber, status HW/SW decoder & nama codec aktif, jumlah decoder aktif, status & resolusi Proxy.
- [x] **Memory Diagnostics:** Total & Available RAM, App PSS, Java Heap, Native Heap (Allocated & Size), Texture Cache (MB & count), OS Memory Pressure (`Normal` / `Moderate` / `High` / `Critical` via `lastTrimMemoryLevel`).
- [x] **Audio Diagnostics & Perbaikan Preview (Non-Native Rewrite):**
  - [x] Perbaiki preview audio bawaan video, file audio `> 24 MB`, dan multi-track melalui `<audio>` streaming HTTP `206 Partial Content` tanpa memenuhi JS heap.
  - [x] Tambahkan diagnostik Audio: Playback Status, Buffer State, A/V Drift (`ms`), Dropout Count, serta auto-resync jika drift `> 260 ms`.
- [x] **Thermal Diagnostics:** Suhu baterai (`°C`), Android Thermal Status (`PowerManager` API 29+ atau `Unsupported`), Thermal Headroom (API 30+ atau `N/A`), dan status throttling nyata (`isThrottling` hanya true jika `SEVERE`+ atau `headroom >= 1.0`).
- [x] **Diagnostic Dashboard UI:** Grafik realtime 5-seri (`FPS`, `Frame Budget`, `CPU`, `RAM`, `Suhu`), riwayat Error & Warning, rekomendasi aktual, tombol **Copy Debug Logs**, dan **Export Diagnostic Report** (`.txt` via SAF/Blob).
- [x] **Verifikasi Build, Sintaks & Unit Test:** `compile_applet` sukses, `node --check` lulus (exit 0), serta unit test `motionflow.test.mjs` (136/136) dan `lukrisHome.test.mjs` (18/18) lulus 100%.
- [~] **Verifikasi Runtime Perangkat Fisik (`TEST-01` s/d `TEST-06`):** Menunggu user menjalankan APK di `realme RMX3710` (**BELUM DIUJI**).

> **GERBANG WAJIB (GATE):** Jangan memulai **FASE P1** sebelum hasil FASE P0 diuji oleh user dan mendapat persetujuan resmi.

---

## FASE P1 — Native Master Clock, Zero-JSON Bridge & Native Audio Engine
**Status Fase:** **BELUM DIMULAI**

- [ ] Pindahkan playback master clock & evaluasi timeline frame dari JS RAF ke Kotlin Native; sinkronisasi scene dari WebView berbasis dirty event/diff saat editing (bukan `JSON.stringify` per frame).
- [ ] Bangun Native Multi-Track Audio Engine (Oboe / `AudioTrack` + `MediaCodec` AAC/PCM streaming) yang membaca file langsung tanpa membebani JS heap, menjadi acuan sinkronisasi A/V presisi saat play, seek, pause/resume, dan split (termasuk dukungan audio reverse).
- [ ] Optimalkan `VideoDecoderSlot`: bedakan mode *continuous playback* vs *scrubbing seek*, kurangi `codec.flush()` agresif pada drift kecil, dan tambahkan pre-roll klip berikutnya.

---

## FASE P2 — Device Profiler, Sistem Adaptif Level 1–5 & Cache Manager (1 GB LRU)
**Status Fase:** **BELUM DIMULAI**

- [ ] Buat Device Capability Profiler (deteksi HW codec, H.264/HEVC/10-bit, resolusi maksimal, serta batas instance HW decoder paralel lintas tier perangkat).
- [ ] Implementasikan Adaptive Engine Level 1 → Level 5:
  - [ ] Level 1: HW decoder + resolusi preview sesuai kapabilitas perangkat.
  - [ ] Level 2: Frame drop terdeteksi → turun skala dinamis `100% → 72% → 48% → 36%`.
  - [ ] Level 3: Masih drop / codec berat → auto-generate & aktifkan Proxy (aspek rasio & timing presisi; tetap hormati mode `Auto` / `Always` / `Disable Proxy`).
  - [ ] Level 4: Batas instance HW decoder tercapai → prioritaskan klip aktif di playhead.
  - [ ] Level 5: Thermal meningkat / beban berat → adaptive frame pacing & thermal throttling bertahap tanpa mengubah project.
- [ ] Implementasikan Adaptive Cache Manager di `MediaStorageHelper.kt`: kuota default 1 GB (configurable), LRU cleanup untuk cache tak terpakai, perlindungan penuh file asli & proxy project aktif, UI info ukuran cache + tombol bersihkan manual.
- [ ] Evaluasi ulang default project baru di `projectStorage.js` (`createEmptyProject`) agar ramah mid-range/low-end secara default.

---

## FASE P3 — Multi-Layer Compositor, Cache Overlay & Lifecycle Hardening
**Status Fase:** **BELUM DIMULAI**

- [ ] Pisahkan fragment shader fast-path (video/gambar polos 2D) vs shader efek penuh (LUT/HSL/Blur/Chroma/Mask/VFX) di `NativeGpuPreviewView.kt`.
- [ ] Cache tekstur teks/shape/sticker statis langsung di GPU dan kurangi round-trip Base64 per frame.
- [ ] Sempurnakan Lifecycle: `onPause()` hentikan playback & simpan posisi resume tanpa reload WebView; `onTrimMemory()` pangkas `imageCache`, `uploadedTextures`, dan FBO offscreen secara bertahap; hentikan background task saat editor idle.

---

## FASE P4 — Export Hardening & 100% Preview ↔ Export Parity
**Status Fase:** **BELUM DIMULAI**

- [ ] Ekstrak Unified GLES Render Core agar `NativeGpuPreviewView` dan `DirectGlExportEngine` berbagi matriks transformasi, color grading, LUT, blend, mask, dan shader yang persis sama (1:1 parity).
- [ ] Tambahkan LRU decoder eviction pada `DirectGlExportEngine.kt` untuk timeline panjang dengan banyak klip.
- [ ] Validasi `TEST-06`: export selalu memakai file asli & hardware `MediaCodec` encoder, 0 memory leak pada 3x export beruntun, dan hasil MP4 identik dengan preview.
