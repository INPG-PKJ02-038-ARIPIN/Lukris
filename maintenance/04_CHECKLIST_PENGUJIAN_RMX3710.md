# Checklist Pengujian Perangkat Nyata (`realme RMX3710`) — Validasi P0

Gunakan checklist ini untuk menguji build APK **FASE P0** langsung di perangkat target (`realme RMX3710`, Android API 35, Mali-G52 MC2, 6 GB RAM) atau perangkat Android lain. Setelah selesai, gunakan tombol **Export Diagnostic Report** di tab `Settings -> Monitor` untuk menyimpan hasil `.txt`.

---

## Cara Mengambil Diagnostic Report dari Aplikasi
1. Buka editor dan jalankan skenario uji di bawah ini.
2. Masuk ke **Settings → Monitor**.
3. Pastikan kartu **Video & GPU**, **CPU**, **RAM & Memory Pressure**, **Audio Preview**, dan **Thermal & Throttling** menampilkan angka nyata atau `N/A` / `Unsupported` (tidak ada angka GPU % palsu).
4. Tekan **Copy Debug Logs** atau **Export Diagnostic Report** untuk menyimpan file `.txt` melalui Android file picker.

---

## Skenario Uji Wajib (`TEST-01` s/d `TEST-06`)

### `[ ] TEST-01` | Engine Matrix (1 Klip Polos)
- **Bahan Uji:** 1 klip 1080p 30fps H.264, 1080p 60fps H.264, 1080p HEVC, dan 2K/4K (bila ada).
- **Mode Render:** Uji bergantian `WebView`, `Native GPU`, `Dynamic`, `Alternating`.
- **Metrik yang Dicatat:**
  - Actual FPS & Dropped Frames: `_____`
  - Frame Process ms / Render ms / Decode ms: `_____`
  - Codec HW/SW & Active Decoders: `_____`
  - CPU App %, RAM PSS / Native Heap, Suhu Baterai, Thermal Status: `_____`

### `[ ] TEST-02` | Proxy Auto vs Always Proxy vs Disable Proxy
- **Bahan Uji:** Klip berat yang sama (1080p60 / 2K / 4K) di 3 mode proxy.
- **Yang Diperiksa:**
  - Waktu pembuatan proxy (`VideoProxyWorker`) & apakah terpakai ulang tanpa transcode ulang saat buka project lagi.
  - Kesesuaian aspect ratio, orientasi, dan timing terhadap klip asli.
  - Status `Proxy Active` + `Proxy Res` di kartu Video & GPU Monitor.

### `[ ] TEST-03` | Seek, Scrub, Pause/Resume, Split & Background Resume
- **Aksi Uji:** Scrub timeline cepat, seek jauh, split berulang, lalu tekan Home (`onPause`) → buka app lain → kembali ke Lukris Studio (`onResume`).
- **Yang Diperiksa:**
  - Kecepatan frame muncul setelah seek/scrub, ada/tidaknya frame hitam atau hang.
  - WebView tidak melakukan reload halaman saat kembali dari background.
  - Playback dapat dilanjutkan normal setelah `onResume`.

### `[ ] TEST-04` | Audio Preview & A/V Sync Multi-Track (Fokus Utama Perbaikan Audio P0)
- **Bahan Uji:**
  1. Klip video dengan audio bawaan (`mediaItem.type === 'video'`).
  2. File audio eksternal berukuran `> 24 MB`.
  3. File audio `<= 24 MB` / voiceover (gabungan multi-track).
- **Yang Diperiksa:**
  - Apakah audio video bawaan dan file `> 24 MB` kini terdengar penuh (tidak bisu).
  - Nilai di kartu **Audio Preview**: `Playback Status`, `Buffer State`, `Active Tracks (PCM vs Stream)`, `A/V Drift (ms)`, dan `Dropout Count`.
  - Sinkronisasi suara setelah pause/resume, seek, dan split.

### `[ ] TEST-05` | Multi-Layer, Efek, Teks & Mode 3D (Baseline Sebelum P2)
- **Aksi Uji:** Uji bertahap: `1 Video` → `+Teks Animasi` → `+GIF/Sticker` → `+2-3 PIP` → `+LUT/Blur/Chroma Key` → `+Mode 3D`.
- **Yang Diperiksa:**
  - Catat pada layer/efek ke berapa FPS mulai drop dan thermal meningkat.
  - Cek apakah Memory Pressure (`Normal` → `Moderate`/`High`) dan `Texture Cache MB` meningkat wajar atau terjadi lonjakan drastis.

### `[ ] TEST-06` | Export Benchmark & Visual Parity (Preview vs Hasil MP4)
- **Aksi Uji:** Export `1080p 30fps`, `1080p 60fps`, dan `2K` (memuat teks, keyframe, transisi, LUT/filter, efek, multi-track audio) sebanyak 3x berturut-turut.
- **Yang Diperiksa:**
  - Durasi export, kenaikan suhu baterai, dan selisih RAM PSS / Native Heap sebelum vs sesudah 3x export.
  - Kecocokan warna, posisi, rotasi, animasi, serta A/V sync antara preview dan hasil MP4 akhir.

---

## Catatan Hasil Uji Perangkat Nyata Terbaru (`RMX3710` — 2026-12-01)
- **Status Uji:** **GAGAL (Dalam Investigasi P0 — Belum Ada Kode yang Diubah)**
- **Perangkat & File Uji:** `realme RMX3710` (Android API 35) | `BWI A.475.mp4` (`H.264, 1920x1080, 30 FPS`, mode `native_gpu`).
- **Telemetry Tercatat:** `Playing=true`, `Actual FPS: 30.3`, `Dropped Frames: 41`, `Decode Time: 5.52 ms`, `Frame Process: 1.04 ms`, `Frame Render: 3.70 ms`, `Active Decoder: 1/5 (HW c2.mtk.avc.decoder)`, `Texture Cache: 0 MB (0 textures)`, `Proxy: Off (Original, Queue 1)`, Audio `Idle (No Audio Track)`, `Active Tracks: 0`, `Last Audio Error: MediaElement error code=4`.
- **Gejala:** Video preview blank saat Play; audio tidak aktif. Menunggu persetujuan user untuk perbaikan minimal P0 sebelum uji ulang `TEST-01` s/d `TEST-06`.

---

## Keputusan Lanjut ke FASE P1
- [ ] User sudah menguji hasil P0 di perangkat nyata (`RMX3710` atau perangkat uji).
- [ ] User menyetujui hasil P0 dan memberi instruksi untuk memulai **FASE P1** (Native Master Clock, Zero-JSON Bridge, Native Audio Engine).
