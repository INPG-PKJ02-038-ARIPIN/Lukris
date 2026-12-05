<div align="center">

<a id="readme-top"></a>

<img src="./docs/assets/banner.svg" alt="LUKRIS Studio — Android Video Editor & Motion Graphics Studio" width="100%" />

<br/>
<br/>

**Aplikasi Video Editing & Motion Graphics Android modern dengan arsitektur hibrida:**  
*Native GPU OpenGL ES + MediaCodec + OpenCV + Three.js 3D World + Deterministic GSAP Keyframe Engine.*

<br/>

[![Platform](https://img.shields.io/badge/Platform-Android%207.0%2B%20(API%2024--36)-10b981?style=for-the-badge&logo=android&logoColor=white)](#instalasi--build)
[![Kotlin](https://img.shields.io/badge/Kotlin-Jetpack%20Compose-7F52FF?style=for-the-badge&logo=kotlin&logoColor=white)](#tech-stack)
[![OpenGL ES](https://img.shields.io/badge/GPU-OpenGL%20ES%20%2B%20MediaCodec-e5c17d?style=for-the-badge&logo=opengl&logoColor=14110b)](#arsitektur-sistem)
[![OpenCV](https://img.shields.io/badge/Vision-OpenCV%20Android-5C3EE8?style=for-the-badge&logo=opencv&logoColor=white)](#fitur-unggulan)
[![Three.js](https://img.shields.io/badge/3D%20World-Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](#fitur-unggulan)
[![Rust WASM](https://img.shields.io/badge/Core-Rust%20%2F%20WASM-DEA584?style=for-the-badge&logo=rust&logoColor=14110b)](#struktur-proyek)

<br/>

[Fitur Unggulan](#-fitur-unggulan) &nbsp;·&nbsp;
[Arsitektur](#-arsitektur-sistem) &nbsp;·&nbsp;
[Tech Stack](#-tech-stack) &nbsp;·&nbsp;
[Struktur Proyek](#-struktur-proyek) &nbsp;·&nbsp;
[Instalasi & Build](#-instalasi--build) &nbsp;·&nbsp;
[Pengujian](#-pengujian--verifikasi) &nbsp;·&nbsp;
[Changelog](./CHANGELOG.md) &nbsp;·&nbsp;
[Kontribusi](./CONTRIBUTING.md)

</div>

<br/>
<img src="./docs/assets/divider.svg" width="100%" alt="" />

## ✨ Tentang Proyek

**LUKRIS Studio** adalah editor video dan motion graphics berbasis Android yang dirancang untuk menghadirkan kontrol setara desktop di perangkat mobile — menggabungkan **akselerasi GPU native (OpenGL ES & MediaCodec)** dengan **antarmuka studio yang responsif**, **mesin keyframe deterministik**, **pelacakan gerak berbasis OpenCV**, serta **ruang kompositing 3D (Three.js)**.

- 🎯 **Deterministik Preview ↔ Export** — Evaluasi keyframe, warna, teks per-unit, dan *beat sync* menggunakan segmen numerik terkompilasi `O(log K)` sehingga hasil preview dan export MP4 tetap sinkron di 24/25/30/50/60 FPS.
- ⚡ **Optimasi Perangkat Mobile** — Dilengkapi decoder pool HW/SW dengan auto-fallback saat stall, pembuatan video proxy (`VideoProxyWorker`), dan filter ABI (`arm64-v8a`, `armeabi-v7a`, `x86_64`) untuk ukuran APK yang ramping.
- 🎨 **Desain Studio Profesional** — Tema gelap *Obsidian & Sunlit Steel* dengan dukungan palet aksen dinamis, panel kontrol modular, dan slider presisi (*thumb-only drag* untuk mencegah sentuhan tidak sengaja).

---

## 🚀 Fitur Unggulan

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎬 Timeline &amp; Native GPU Engine</h3>
      <ul>
        <li>Multi-layer timeline (Video, Gambar, Teks, Shape, Stiker, Audio).</li>
        <li>Rendering preview real-time melalui <code>NativeGpuPreviewView</code> (OpenGL ES + <code>MediaCodec</code>).</li>
        <li>Pool decoder HW/SW pintar dengan auto-eviction &amp; fallback otomatis saat stall.</li>
        <li>Direct GL Export ke MP4 (<code>DirectGlExportEngine</code> &amp; <code>NativeMp4Exporter</code>).</li>
        <li>Workflow video proxy untuk klip resolusi tinggi.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📈 Keyframe &amp; GSAP Motion Engine</h3>
      <ul>
        <li>Evaluasi deterministik berbasis segmen + <code>CustomEase</code> kurva Cubic Bezier.</li>
        <li>Animasi preset terstruktur: <strong>In</strong> (awal), <strong>Loop</strong> (tengah), dan <strong>Out</strong> (akhir) dengan penanda langsung di klip timeline.</li>
        <li>Animasi teks per <strong>karakter</strong>, <strong>kata</strong>, <strong>baris</strong>, dan efek <strong>gelombang (wave)</strong>.</li>
        <li>Cache true-LRU dengan batas memori &amp; pembersihan otomatis saat <code>onTrimMemory</code> / ganti proyek.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎯 OpenCV Stabilizer &amp; Auto Tracking</h3>
      <ul>
        <li><strong>Video Stabilizer</strong> dengan analisis trajektori kamera, pengaturan <em>strength</em>, <em>smoothing</em>, dan <em>auto-crop</em>.</li>
        <li><strong>Auto Motion Tracking</strong> dengan deteksi banyak titik fitur berbentuk silang (<code>X</code>), multi-point tracking, dan pelacakan maju/mundur.</li>
        <li><strong>Planar Tracking</strong> untuk menempelkan teks, stiker, atau gambar mengikuti posisi, rotasi, skala, dan perspektif permukaan objek.</li>
        <li>Analisis pada resolusi proxy dengan penyimpanan hasil tracking agar playback tetap ringan.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🌐 3D World Mode (Three.js)</h3>
      <ul>
        <li>Kompositing layer 2D/video/teks ke dalam ruang 3D interaktif.</li>
        <li>Material PBR non-transparan dengan depth-occluder quad yang akurat.</li>
        <li>Gestur kamera 3D halus (pan, orbit, zoom) dengan peredam <em>exponential smoothing</em> dan transisi kamera GSAP.</li>
        <li>Loader model 3D <code>glTF</code> (<code>gltfLoader3D.js</code>).</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔊 Audio Studio &amp; Beat Sync</h3>
      <ul>
        <li>Panel pengaturan audio terpisah &amp; fokus: <strong>Volume</strong>, <strong>Fade</strong>, <strong>Voice FX</strong>, <strong>Speed</strong>, <strong>Clean</strong>, <strong>Pitch/EQ</strong>, dan <strong>Beat</strong>.</li>
        <li>Deteksi &amp; sinkronisasi impulse visual ke ketukan musik (<code>pulse</code>, <code>zoomKick</code>, <code>bounceY</code>, <code>swing</code>, <code>flash</code>, <code>combo</code>).</li>
        <li>Pemrosesan audio native melalui <code>NativeAudioProcessor</code> &amp; <code>NativeAudioPreviewPlayer</code>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🪄 AI, Color Grading &amp; Diagnostik</h3>
      <ul>
        <li>Penghapusan latar belakang otomatis on-device menggunakan <strong>ML Kit Selfie Segmentation</strong>.</li>
        <li>Color grading, parser <strong>LUT</strong> (<code>lutParser.js</code>), dan <em>color matching</em> (<code>colorMatchEngine.js</code>).</li>
        <li>Laporan diagnostik real-time (FPS, decode time, CPU, RAM/PSS, thermal, dan log peringatan WebView).</li>
      </ul>
    </td>
  </tr>
</table>

<br/>
<img src="./docs/assets/divider.svg" width="100%" alt="" />

## 🏗 Arsitektur Sistem

```mermaid
flowchart TB
    subgraph UI["Studio WebView Layer (HTML5 / CSS / ES Modules)"]
        APP["app.js<br/>State & Lifecycle"]
        TL["timelineEngine.js<br/>Multi-Layer Tracks"]
        KF["keyframeEngine.js &amp; gsapEngine.js<br/>Compiled O(log K) + True LRU"]
        REN["rendererEngine.js<br/>2D Canvas &amp; Compositor"]
        W3D["threeWorldEngine.js<br/>Three.js 3D Scene"]
        EXP["exportEngine.js<br/>Frame Mapping &amp; Progress"]
    end

    subgraph WASM["Rust / WASM Engine"]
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

## 🛠 Tech Stack

| Lapisan | Teknologi | Kegunaan |
| :--- | :--- | :--- |
| **Host Android** | Kotlin, Jetpack Compose, Material 3, Coroutines | Lifecycle aplikasi, edge-to-edge host, bridge JS ↔ Native |
| **Video & GPU** | OpenGL ES, `MediaCodec`, `MediaMuxer` | Preview hardware-accelerated, decoder pool, direct MP4 export |
| **Computer Vision** | OpenCV Android SDK (`opencv-android`) | Stabilisasi kamera, optical flow multi-point, planar homography |
| **On-Device AI** | Google ML Kit Selfie Segmentation | Penghapusan background otomatis tanpa server |
| **Motion & 3D** | GSAP (`gsap-core` + `CustomEase`), Three.js | Kurva easing Bezier deterministik, animasi teks, ruang 3D |
| **Core Akselerasi** | Rust (`rust-engine`) + WebAssembly | Komputasi intensif lintas modul studio |
| **UI Studio** | Vanilla ES Modules, Bootstrap 5 + Icons, Custom Tokens | Antarmuka editor cepat tanpa overhead bundle besar |
| **Build & Test** | Gradle Kotlin DSL, Secrets Plugin, JUnit/Robolectric, Node.js | Build multi-ABI, manajemen rahasia `.env`, verifikasi unit |

---

## 📂 Struktur Proyek

<details>
<summary><strong>Klik untuk melihat pohon direktori lengkap</strong></summary>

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
│       │   ├── NativeVisionAlgorithms.kt # Helper algoritma visi komputer
│       │   ├── NativeVideoAnalyzer.kt    # Analisis frame & metadata video
│       │   ├── NativeAiProcessor.kt      # ML Kit background removal
│       │   ├── NativeAudioProcessor.kt   # DSP audio native
│       │   ├── NativeAudioPreviewPlayer.kt
│       │   ├── VideoProxyWorker.kt       # Generator video proxy resolusi ringan
│       │   ├── MediaStorageHelper.kt     # Cache & resolusi URI media tanpa stall IPC
│       │   ├── ProjectFolderSyncHelper.kt
│       │   ├── AudioLibraryManager.kt
│       │   └── StickerLibraryManager.kt
│       └── assets/www/
│           ├── index.html                # Beranda & manajemen proyek
│           ├── editor.html               # Ruang kerja video editor
│           ├── css/                      # lukris-tokens.css, studio.css, lukris-home.css
│           ├── vendor/                   # gsap, three, bootstrap, fonts
│           └── js/
│               ├── app.js                # Orkestrator utama editor
│               ├── engine/
│               │   ├── gsapEngine.js     # Compiled keyframe tracks, true LRU, CustomEase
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
├── rust-engine/                          # Modul komputasi Rust / WASM
├── docs/assets/                          # Aset visual dokumentasi (SVG)
├── .github/                              # Template Issue & Pull Request
├── CHANGELOG.md                          # Catatan rilis & perbaikan
├── CONTRIBUTING.md                       # Panduan kontribusi
└── build.gradle.kts / settings.gradle.kts
```

</details>

<br/>
<img src="./docs/assets/divider.svg" width="100%" alt="" />

## ⚙️ Instalasi & Build

### Prasyarat
- **JDK 11+** (disarankan JDK 17)
- **Android SDK** (`compileSdk 36`, `minSdk 24`, `targetSdk 36`)
- **Gradle** / Android Studio terbaru
- **Node.js 18+** *(opsional, untuk verifikasi sintaks & unit test modul JS)*

### Langkah Cepat

```bash
# 1. Clone repository
git clone https://github.com/INPG-PKJ02-038-ARIPIN/Lukris.git
cd Lukris

# 2. Siapkan variabel lingkungan (opsional jika menggunakan API key eksternal)
cp .env.example .env

# 3. Build APK Debug
gradle :app:assembleDebug
```

> **Catatan Konfigurasi:**
> - ABI yang dibundel secara default: `arm64-v8a`, `armeabi-v7a`, dan `x86_64` dengan `jniLibs.useLegacyPackaging = true` untuk menjaga ukuran APK tetap hemat.
> - Jangan menyimpan API key langsung di dalam source code atau file Gradle. Gunakan file `.env` (berdasarkan `.env.example`) atau panel **Secrets** pada lingkungan build.

---

## 🧪 Pengujian & Verifikasi

```bash
# Verifikasi sintaks seluruh engine JavaScript utama
for f in gsapEngine.js keyframeEngine.js rendererEngine.js timelineEngine.js threeWorldEngine.js; do
  node --check "app/src/main/assets/www/js/engine/$f"
done
node --check app/src/main/assets/www/js/app.js
node --check app/src/main/assets/www/js/export/exportEngine.js

# Jalankan unit test Android (JVM / Robolectric)
gradle :app:testDebugUnitTest
```

---

## 🤝 Kontribusi

Kontribusi sangat terbuka! Silakan baca [CONTRIBUTING.md](./CONTRIBUTING.md) terlebih dahulu sebelum membuat Pull Request, atau gunakan template yang tersedia di tab **Issues** untuk melaporkan bug maupun mengusulkan fitur baru.

<br/>
<img src="./docs/assets/divider.svg" width="100%" alt="" />

<div align="center">

<sub>Dibangun dengan fokus pada performa native, presisi keyframe, dan pengalaman editing yang mulus di Android.</sub>

<br/>

**[⬆ Kembali ke atas](#readme-top)**

</div>
