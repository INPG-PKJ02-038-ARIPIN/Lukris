<div align="center">

<a id="readme-top"></a>

<img src="./docs/assets/banner.svg" alt="LUKRIS Studio" width="100%" />

<br/>
<br/>

**Video editor dan motion graphics untuk Android.**  
Arsitektur hibrida berbasis OpenGL ES, MediaCodec, OpenCV, Three.js, dan GSAP.

<br/>

[![Platform](https://img.shields.io/badge/Platform-Android%207.0%2B%20%28API%2024--36%29-10b981?style=for-the-badge&labelColor=161c28)](#instalasi-dan-build)
[![Kotlin](https://img.shields.io/badge/Kotlin-Jetpack%20Compose-7F52FF?style=for-the-badge&labelColor=161c28)](#tech-stack)
[![OpenGL ES](https://img.shields.io/badge/GPU-OpenGL%20ES%20%2B%20MediaCodec-e5c17d?style=for-the-badge&labelColor=161c28)](#arsitektur)
[![OpenCV](https://img.shields.io/badge/Vision-OpenCV%20Android-5C3EE8?style=for-the-badge&labelColor=161c28)](#fitur)
[![Three.js](https://img.shields.io/badge/3D%20World-Three.js-334155?style=for-the-badge&labelColor=161c28)](#fitur)
[![Rust WASM](https://img.shields.io/badge/Core-Rust%20%2F%20WASM-DEA584?style=for-the-badge&labelColor=161c28)](#struktur-proyek)

<br/>

[Fitur](#fitur) ·
[Arsitektur](#arsitektur) ·
[Tech Stack](#tech-stack) ·
[Struktur Proyek](#struktur-proyek) ·
[Build](#instalasi-dan-build) ·
[Pengujian](#pengujian) ·
[Changelog](./CHANGELOG.md) ·
[Kontribusi](./CONTRIBUTING.md)

</div>

---

## Ringkasan

**LUKRIS Studio** menggabungkan rendering GPU native (`OpenGL ES` dan `MediaCodec`) dengan antarmuka editor berbasis ES Modules di dalam WebView Android. Seluruh evaluasi keyframe, warna, animasi teks, dan *beat sync* dikompilasi ke segmen numerik `O(log K)` agar hasil preview dan export MP4 tetap konsisten pada 24, 25, 30, 50, maupun 60 FPS.

Untuk menjaga performa di perangkat kelas menengah, aplikasi menggunakan pool decoder HW/SW dengan auto-fallback saat stall, workflow video proxy (`VideoProxyWorker`), serta filter ABI (`arm64-v8a`, `armeabi-v7a`, `x86_64`) untuk menekan ukuran APK.

---

## Fitur

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Timeline &amp; Native GPU</h3>
      <ul>
        <li>Multi-layer timeline untuk video, gambar, teks, shape, stiker, dan audio.</li>
        <li>Preview real-time lewat <code>NativeGpuPreviewView</code> (OpenGL ES + <code>MediaCodec</code>).</li>
        <li>Pool decoder HW/SW dengan eviksi otomatis dan fallback ke SW saat stall.</li>
        <li>Export MP4 langsung dari GPU (<code>DirectGlExportEngine</code> &amp; <code>NativeMp4Exporter</code>).</li>
        <li>Generator video proxy untuk klip resolusi tinggi.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Keyframe &amp; Motion Engine</h3>
      <ul>
        <li>Evaluasi track deterministik dengan kurva Cubic Bezier (<code>CustomEase</code>).</li>
        <li>Preset animasi <strong>In</strong> (awal), <strong>Loop</strong> (tengah), dan <strong>Out</strong> (akhir) dengan penanda pada klip timeline.</li>
        <li>Animasi teks per karakter, kata, baris, dan mode gelombang (<em>wave</em>).</li>
        <li>Cache LRU terbatas dengan pembersihan otomatis saat <code>onTrimMemory</code> atau ganti proyek.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>OpenCV Stabilizer &amp; Tracking</h3>
      <ul>
        <li><strong>Video Stabilizer</strong> dengan analisis trajektori kamera, kontrol <em>strength</em>, <em>smoothing</em>, dan <em>auto-crop</em>.</li>
        <li><strong>Auto Motion Tracking</strong> dengan deteksi titik fitur (<code>X</code>), multi-point tracking, serta pelacakan maju/mundur.</li>
        <li><strong>Planar Tracking</strong> untuk menempelkan teks, stiker, atau gambar mengikuti posisi, rotasi, skala, dan perspektif objek.</li>
        <li>Analisis dijalankan pada resolusi proxy dan hasilnya disimpan agar playback tetap ringan.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>3D World (Three.js)</h3>
      <ul>
        <li>Kompositing layer 2D, video, dan teks ke dalam ruang 3D.</li>
        <li>Material PBR solid dengan depth-occluder quad.</li>
        <li>Kontrol kamera pan, orbit, dan zoom dengan peredam <em>exponential smoothing</em>.</li>
        <li>Dukungan model <code>glTF</code> melalui <code>gltfLoader3D.js</code>.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Audio &amp; Beat Sync</h3>
      <ul>
        <li>Panel audio terpisah per fungsi: <strong>Volume</strong>, <strong>Fade</strong>, <strong>Voice FX</strong>, <strong>Speed</strong>, <strong>Clean</strong>, <strong>Pitch/EQ</strong>, dan <strong>Beat</strong>.</li>
        <li>Sinkronisasi visual ke ketukan musik (<code>pulse</code>, <code>zoomKick</code>, <code>bounceY</code>, <code>swing</code>, <code>flash</code>, <code>combo</code>).</li>
        <li>Pemrosesan audio native melalui <code>NativeAudioProcessor</code> dan <code>NativeAudioPreviewPlayer</code>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>AI, Warna &amp; Diagnostik</h3>
      <ul>
        <li>Hapus latar belakang on-device menggunakan <strong>ML Kit Selfie Segmentation</strong>.</li>
        <li>Color grading, parser LUT (<code>lutParser.js</code>), dan <em>color matching</em> (<code>colorMatchEngine.js</code>).</li>
        <li>Panel diagnostik untuk memantau FPS, waktu decode, CPU, RAM/PSS, suhu baterai, dan log WebView.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Arsitektur

```mermaid
flowchart TB
    subgraph UI["WebView Studio Layer (HTML / CSS / ES Modules)"]
        APP["app.js<br/>State & Lifecycle"]
        TL["timelineEngine.js<br/>Multi-Layer Tracks"]
        KF["keyframeEngine.js &amp; gsapEngine.js<br/>Compiled O(log K) + LRU Cache"]
        REN["rendererEngine.js<br/>2D Canvas &amp; Compositor"]
        W3D["threeWorldEngine.js<br/>Three.js 3D Scene"]
        EXP["exportEngine.js<br/>Frame Mapping &amp; Progress"]
    end

    subgraph WASM["Rust / WASM"]
        RUST["rust-engine<br/>wasmBridge.js"]
    end

    subgraph NATIVE["Android Native Layer (Kotlin + Jetpack Compose)"]
        ACT["MainActivity.kt<br/>Compose Host &amp; AndroidBridge"]
        GPU["NativeGpuPreviewView.kt<br/>OpenGL ES + MediaCodec Pool"]
        DGL["DirectGlExportEngine.kt<br/>NativeMp4Exporter.kt"]
        OCV["OpenCvVisionEngine.kt<br/>Stabilizer &amp; Planar Tracker"]
        AI["NativeAiProcessor.kt<br/>ML Kit Selfie Segmentation"]
        AUD["NativeAudioProcessor.kt<br/>NativeAudioPreviewPlayer.kt"]
        PRX["VideoProxyWorker.kt &amp;<br/>MediaStorageHelper.kt"]
    end

    APP --> TL & KF & REN & W3D & EXP
    REN <--> W3D
    REN --> KF
    REN <--> RUST
    APP <-->|JS Bridge| ACT
    EXP -->|Frame / Scene Sync| DGL
    ACT --> GPU & DGL & OCV & AI & AUD & PRX
```

---

## Tech Stack

| Lapisan | Teknologi | Kegunaan |
| :--- | :--- | :--- |
| Host Android | Kotlin, Jetpack Compose, Material 3, Coroutines | Lifecycle aplikasi, edge-to-edge host, bridge JS-Native |
| Video & GPU | OpenGL ES, `MediaCodec`, `MediaMuxer` | Preview GPU, decoder pool, export MP4 native |
| Computer Vision | OpenCV Android SDK (`opencv-android`) | Stabilisasi kamera, optical flow, planar homography |
| On-Device AI | Google ML Kit Selfie Segmentation | Penghapusan background lokal |
| Motion & 3D | GSAP (`gsap-core` + `CustomEase`), Three.js | Kurva easing Bezier, animasi teks, ruang 3D |
| Akselerasi Core | Rust (`rust-engine`) + WebAssembly | Komputasi intensif lintas modul |
| Antarmuka Studio | Vanilla ES Modules, Bootstrap 5, Custom CSS Tokens | UI editor ringan tanpa bundler tambahan |
| Build & Test | Gradle Kotlin DSL, Secrets Plugin, JUnit/Robolectric, Node.js | Build multi-ABI, manajemen `.env`, unit test |

---

## Struktur Proyek

<details>
<summary>Lihat daftar file dan direktori</summary>

```text
LUKRIS/
├── app/
│   ├── build.gradle.kts                  # Konfigurasi Android (minSdk 24, targetSdk 36, ABI filters)
│   └── src/main/
│       ├── java/com/example/
│       │   ├── MainActivity.kt           # Entry point Compose & JS Bridge
│       │   ├── NativeGpuPreviewView.kt   # Renderer OpenGL ES & pool MediaCodec
│       │   ├── DirectGlExportEngine.kt   # Pipeline export MP4 langsung dari GPU
│       │   ├── NativeMp4Exporter.kt      # Muxer & encoder MP4 native
│       │   ├── OpenCvVisionEngine.kt     # Video stabilizer & auto/planar tracking
│       │   ├── NativeVisionAlgorithms.kt # Algoritma visi komputer
│       │   ├── NativeVideoAnalyzer.kt    # Analisis frame & metadata video
│       │   ├── NativeAiProcessor.kt      # ML Kit background removal
│       │   ├── NativeAudioProcessor.kt   # DSP audio native
│       │   ├── NativeAudioPreviewPlayer.kt
│       │   ├── VideoProxyWorker.kt       # Generator video proxy
│       │   ├── MediaStorageHelper.kt     # Cache & resolusi URI media
│       │   ├── ProjectFolderSyncHelper.kt
│       │   ├── AudioLibraryManager.kt
│       │   └── StickerLibraryManager.kt
│       └── assets/www/
│           ├── index.html                # Beranda & manajemen proyek
│           ├── editor.html               # Workspace video editor
│           ├── css/                      # lukris-tokens.css, studio.css, lukris-home.css
│           ├── vendor/                   # gsap, three, bootstrap, fonts
│           └── js/
│               ├── app.js                # Orkestrator utama editor
│               ├── engine/
│               │   ├── gsapEngine.js     # Compiled keyframe tracks, LRU cache, CustomEase
│               │   ├── keyframeEngine.js # Evaluasi properti, teks, warna, beat sync
│               │   ├── rendererEngine.js # Compositor 2D & raster cache
│               │   ├── timelineEngine.js # Manajemen layer, trim, split, snap
│               │   ├── threeWorldEngine.js
│               │   ├── gltfLoader3D.js
│               │   ├── stabilizerEngine.js
│               │   ├── trackerEngine.js
│               │   ├── audioEngine.js
│               │   ├── bgRemovalEngine.js
│               │   ├── colorMatchEngine.js
│               │   ├── lutParser.js
│               │   └── wasmBridge.js
│               └── export/
│                   └── exportEngine.js   # Sinkronisasi export & fallback web
├── rust-engine/                          # Modul Rust / WASM
├── docs/assets/                          # Aset SVG dokumentasi
├── .github/                              # Template Issue & Pull Request
├── CHANGELOG.md
├── CONTRIBUTING.md
└── build.gradle.kts / settings.gradle.kts
```

</details>

---

## Instalasi dan Build

### Prasyarat
- JDK 11+ (disarankan JDK 17)
- Android SDK (`compileSdk 36`, `minSdk 24`, `targetSdk 36`)
- Gradle / Android Studio
- Node.js 18+ *(opsional, untuk cek sintaks & unit test modul JS)*

### Langkah Build

```bash
git clone https://github.com/INPG-PKJ02-038-ARIPIN/Lukris.git
cd Lukris
cp .env.example .env
gradle :app:assembleDebug
```

Catatan:
- ABI default yang disertakan: `arm64-v8a`, `armeabi-v7a`, dan `x86_64` dengan `jniLibs.useLegacyPackaging = true`.
- Simpan API key di `.env` (berdasarkan `.env.example`) atau panel Secrets, jangan ditulis langsung di source code atau Gradle.

---

## Pengujian

```bash
# Cek sintaks engine JavaScript
for f in gsapEngine.js keyframeEngine.js rendererEngine.js timelineEngine.js threeWorldEngine.js; do
  node --check "app/src/main/assets/www/js/engine/$f"
done
node --check app/src/main/assets/www/js/app.js
node --check app/src/main/assets/www/js/export/exportEngine.js

# Unit test Android (JVM / Robolectric)
gradle :app:testDebugUnitTest
```

---

## Kontribusi

Baca [CONTRIBUTING.md](./CONTRIBUTING.md) sebelum membuka Pull Request, atau gunakan form yang tersedia pada tab **Issues** untuk laporan bug dan usulan fitur.

---

<div align="right">
  <sub><a href="#readme-top">Kembali ke atas</a></sub>
</div>
