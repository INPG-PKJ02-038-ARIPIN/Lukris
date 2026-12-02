# Lukris Studio (MotionFlow) — Dokumentasi Maintenance & Handover

**Terakhir Diperbarui:** 2026-12-02  
**Status Saat Ini:** **NATIVE AUDIO PREVIEW (`AudioTrack`) + AUTO-MATCH FPS VIDEO PERTAMA TERPASANG — LULUS COMPILE & UNIT TEST LOKAL (149 JS + Kotlin JVM), MENUNGGU VERIFIKASI PERANGKAT FISIK `RMX3710`**

Folder `maintenance/` ini dibuat agar rekan tim (**Teman A, Teman B, Teman C, dst.**) maupun sesi AI Studio di akun mana pun langsung memahami konteks masalah, arsitektur, status pengerjaan terkini, serta aturan kolaborasi.

> **WAJIB BACA & WAJIB UPDATE:**  
> 1. **Sebelum mulai bekerja:** Baca `00_SOP_KOLABORASI_TIM.md`, file `README.md` ini, `02_ROADMAP_P0_P4.md`, dan file progress terakhir (`03_PROGRESS_FASE_P0.md`).  
> 2. **Setelah menyelesaikan pekerjaan:** Setiap anggota tim / AI Studio **WAJIB** mendokumentasikan semua file yang diubah, detail perubahan, hasil build/tes device, dan catatan langkah berikutnya ke folder `maintenance/` (update `README.md`, `02_ROADMAP_P0_P4.md`, dan file progress fase/changelog) agar rekan berikutnya tetap sinkron.

---

## 1. Gambaran Singkat Aplikasi & Masalah Utama

- **Nama Aplikasi:** Lukris Studio (MotionFlow) — Editor Video Android Hybrid.
- **Arsitektur Hybrid Saat Ini:**
  - **UI & Timeline Layer:** HTML / CSS / JavaScript di dalam Android `WebView` (`app/src/main/assets/www/`).
  - **Native Layer:** Kotlin (`MainActivity.kt`), compositor OpenGL ES 2.0 + `MediaCodec` (`NativeGpuPreviewView.kt`), proxy worker (`VideoProxyWorker.kt`), dan hardware export (`DirectGlExportEngine.kt`, `NativeMp4Exporter.kt`, `NativeAudioProcessor.kt`).
- **Perangkat Uji Utama:** `realme RMX3710` | Android API 35 | Mali-G52 MC2 | 8-Core | 6 GB RAM.
- **Latar Belakang Maintenance:**
  1. Video HD (1080p/2K/4K/HEVC) macet/patah-patah saat playback di mode WebView Renderer / WebGL2, dan jalur proxy otomatis tidak aktif pada 1–2 klip karena threshold lama terlalu tinggi (`>= 3` layer).
  2. Audio bawaan video & file audio `> 24 MB` tidak terdengar di preview Android karena keterbatasan `loadBuffer()` WebAudio.
  3. Panel Monitor/Telemetry sebelumnya mencampur metrik frame-budget sebagai fallback angka CPU/GPU sehingga sulit membedakan performa nyata vs estimasi.

---

## 2. Status Roadmap Saat Ini (P0 – P4)

| Fase | Fokus Utama | Status | Catatan |
| :--- | :--- | :--- | :--- |
| **Audit Awal** | Audit arsitektur menyeluruh & wawancara teknis | **SELESAI** | Lihat `01_AUDIT_TEKNIS_ARSITEKTUR.md` |
| **FASE P0** | Telemetry jujur (`N/A`/`Unsupported`), Diagnostik Video/RAM/Audio/Thermal lengkap, Fix sementara audio preview (HTTP 206 streaming), Dashboard Monitor + Export Report | **INVESTIGASI TEMUAN `RMX3710`** *(Perlu Fix P0)* | Uji fisik `RMX3710` (`BWI A.475.mp4`, `native_gpu`) menunjukkan video preview blank & audio `MediaElement error code=4`. Laporan investigasi read-only telah dicatat; menunggu persetujuan perbaikan sebelum uji ulang & lanjut P1. |
| **FASE P1** | Native Master Clock, Zero-JSON Bridge, Native Multi-Track Audio Engine (Oboe / `AudioTrack`), optimasi `VideoDecoderSlot` | **BELUM DIMULAI** | Dilarang dikerjakan sebelum P0 diperiksa & disetujui |
| **FASE P2** | Device Capability Profiler, Adaptive Engine Level 1–5, Adaptive Cache Manager (1 GB LRU) | **BELUM DIMULAI** | Bergantung pada baseline P0 & arsitektur P1 |
| **FASE P3** | Pemisahan shader fast-path vs efek penuh, cache tekstur overlay GPU, Lifecycle hardening (`onPause`/`onTrimMemory`) | **BELUM DIMULAI** | - |
| **FASE P4** | Unified GLES Render Core (1:1 Parity Preview ↔ Export) & Export LRU decoder eviction | **BELUM DIMULAI** | - |

---

## 3. Aturan Kerja & Prinsip Desain (WAJIB DIPATUHI)

1. **SOP Dokumentasi Berantai (`00_SOP_KOLABORASI_TIM.md`):** Siapa pun yang melanjutkan pekerjaan (Teman A, B, C, atau AI Studio) **harus mencatat ulang apa yang ia ubah, status build, dan status uji device** di folder `maintenance/` sebelum mengakhiri sesi.
2. **Jangan Memulai P1 Sebelum P0 Disetujui:** P0 saat ini sudah menyelesaikan perbaikan blocker `timelineView.js:1824` (`hasBuffer` `TypeError`), `applyThemePalette` (`app.js:1354`), tombol **Import Project** & perbaikan header menu utama, sistem pencadangan/sinkronisasi folder proyek otomatis (`ProjectFolderSyncHelper`), serta pembaruan logo & ikon peluncur L neon lime, dan lulus kompilasi Gradle (`compile_applet`), validasi sintaks JS (`node --check`), serta seluruh unit test (`144/144`). Namun uji fisik terbaru di **`realme RMX3710`** menemukan masalah P0 baru (**preview `native_gpu` blank** dan **audio `MediaElement error code=4`** pada `BWI A.475.mp4`). Investigasi read-only telah selesai dan **menunggu persetujuan user sebelum perbaikan P0 diterapkan**.
3. **Kejujuran Telemetry 100%:** Jangan pernah menampilkan angka estimasi/fallback seolah-olah merupakan utilisasi GPU/CPU hardware aktual. Jika OS/hardware tidak menyediakan API, wajib tampilkan `N/A` atau `Unsupported`.
4. **Kualitas Asli Saat Export:** Sistem proxy/downscale preview **tidak boleh** mengubah file media asli maupun menurunkan kualitas export akhir.
5. **Kompatibilitas Project & UI:** Jangan merusak format JSON project, sistem timeline, keyframe, transformasi 3D, efek, maupun pipeline export yang sudah berjalan.
6. **Kejujuran Pengujian:** Dalam lingkungan cloud build (tanpa ADB/emulator fisik), hanya hasil kompilasi & syntax check yang bisa diverifikasi; pengujian runtime device harus ditandai **BELUM DIUJI** sampai benar-benar dijalankan di HP.
7. **Rekam Verbatim di `maintenance/log_kegiatan/<YYYY-MM-DD>/` (WAJIB):** Setiap percakapan dan kegiatan yang membahas `maintenance/` — baik input User maupun balasan/hasil kerja Agent — **harus selalu direkam 100% persis teksnya (tanpa disingkat, diubah, atau dikurangi)** ke dalam folder tanggal hari berjalan di `maintenance/log_kegiatan/`.

---

## 4. Daftar Dokumen di Folder `maintenance/`

1. **`00_SOP_KOLABORASI_TIM.md`** — Panduan wajib untuk Teman A/B/C & AI Studio (urutan baca saat mulai, kewajiban update log setelah edit kode, aturan log verbatim `log_kegiatan/`, dan template laporan standar).
2. **`README.md`** *(file ini)* — Peta jalan ringkas, status fase terkini, dan panduan handover untuk tim.
3. **`01_AUDIT_TEKNIS_ARSITEKTUR.md`** — Pemetaan kondisi sistem (4 kategori ketat), akar masalah `[M1]`–`[M16]`, diagram arsitektur aktual vs arsitektur target.
4. **`02_ROADMAP_P0_P4.md`** — Rincian rencana kerja bertahap dari P0 hingga P4 beserta status checklist masing-masing item.
5. **`03_PROGRESS_FASE_P0.md`** — Log detail implementasi Fase P0: daftar 8 file yang diubah, perubahan per file, limitasi OS/perangkat, hasil build, dan risiko yang perlu diawasi.
6. **`04_CHECKLIST_PENGUJIAN_RMX3710.md`** — Panduan dan tabel pencatatan uji perangkat nyata (`TEST-01` s/d `TEST-06`) untuk memvalidasi hasil P0 sebelum masuk ke P1.
7. **`CHANGELOG_HARIAN.md`** — Catatan perubahan sesi tambahan (UI/bugfix cepat di luar fase roadmap P0–P4).
8. **`log_kegiatan/<YYYY-MM-DD>/`** — Arsip verbatim lengkap seluruh percakapan dan kegiatan pembahasan `maintenance/` per tanggal.
