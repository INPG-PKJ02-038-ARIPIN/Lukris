# Changelog

Semua perubahan penting pada **LUKRIS Studio** didokumentasikan pada file ini.

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/).

## [Unreleased]

### Added
- Tampilan repository profesional: banner & divider SVG kustom (`docs/assets/`), `README.md` terstruktur dengan diagram arsitektur Mermaid, `CONTRIBUTING.md`, `CHANGELOG.md`, serta template GitHub Issue & Pull Request.
- Helper `GsapMotionEngine.pruneCachesForProject()` dan `GsapMotionEngine.getCacheStats()` untuk pembersihan cache terukur dan inspeksi diagnostik.
- Video Stabilizer & Auto Motion Tracking berbasis OpenCV (deteksi titik fitur `X`, multi-point tracking maju/mundur, dan planar tracking untuk teks/stiker/gambar pada resolusi proxy).
- Tombol ikon pencarian overlay (`#btnToggleSearchOverlay` & `#lkSearchOverlay`) dengan tombol clear (`X`) pada halaman utama.

### Changed
- Panel pengaturan item audio dipisah menjadi panel masing-masing (**Volume**, **Fade**, **Voice FX**, **Speed**, **Clean**, **Pitch/EQ**, **Beat**).
- Animasi **Combo** diganti nama menjadi **Loop** dengan penempatan serta penanda **In** (awal), **Loop** (tengah), dan **Out** (akhir) di klip timeline, plus ukuran kartu animasi lebih ringkas.
- Tab filter halaman Media dibatasi lebarnya dan mendukung scroll horizontal agar tombol Import selalu terlihat.
- Semua slider menggunakan interaksi *thumb-only drag* agar klik tidak sengaja pada garis slider tidak menggeser nilai.
- `gsap.ticker.lagSmoothing(0)` diubah ke `lagSmoothing(500, 33)` agar transisi kamera 3D (`tweenProps`) tetap halus saat terjadi frame drop.
- Filter ABI NDK (`arm64-v8a`, `armeabi-v7a`, `x86_64`) dan `jniLibs.useLegacyPackaging = true` untuk menurunkan ukuran APK secara signifikan (236 MB → 76 MB).

### Fixed
- **GSAP Engine**:
  - Memperbaiki cache `_layerTlCache` & `_charTlCache` dari FIFO menjadi true LRU.
  - Membatasi ukuran `_customEaseCache` (`128`) & `_easeFnCache` (`160`) dengan penamaan monotonik `lukrisBez_*` untuk mencegah tabrakan nama pasca-eviksi.
  - Menyertakan `presetTag` pada `buildKeyframeSignature()` serta `k.value` & `k.presetTag` pada `charEaseSig` di `rendererEngine.js`.
  - Menghilangkan *shared mutable state* (`_active`/`_localT`) pada `evaluateTextCharState()` agar panggilan antar-frame berselang tetap deterministik.
  - Memperbaiki `evaluateColorAtFrame()` untuk keyframe tidak urut, duplikat frame sama, dan fallback HEX tidak valid.
  - Menghubungkan cleanup cache GSAP ke `pruneAllUnusedCaches()` dan `handleMemoryTrim()` di `app.js`.
- **Playback & 3D World**:
  - Menghilangkan stall IPC `ContentResolver` di GL thread melalui `MediaStorageHelper.peekResolvedMediaKey()`.
  - Memperbaiki pemutaran klip video kedua di timeline (proactive HW decoder eviction + auto-fallback SW decoder saat stall).
  - Memastikan objek timeline di mode 3D World tidak transparan (depth-occluder quad & material PBR solid) serta memperhalus gestur kamera 3D.
  - Mengembalikan tampilan player seperti proyek baru saat timeline kosong setelah keluar dari mode 3D.
- **Asset Cleanup**: Menghapus duplikasi `vendor/gsap/gsap.min.js`, duplikasi helper `clamp`, dan menghentikan animasi CSS idle pada tile yang tidak aktif.
