# Changelog Sesi & Perbaikan UI / Non-Roadmap

File ini mencatat seluruh perubahan tambahan di luar roadmap utama P0–P4 (misal: perbaikan UI, bugfix cepat, atau penyesuaian layout) sesuai aturan `00_SOP_KOLABORASI_TIM.md`.

---

## Update Sesi — 2026-12-02 14:44 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- **Perbaikan Audio Video Preview yang Hening pada `realme RMX3710` (`NativeAudioPreviewPlayer`):**
  - Menindaklanjuti laporan uji `realme RMX3710` (`video udah jalan, cuma audio tidak ada`, `Active Tracks: 0 (PCM=0, Stream206=0)`): pada Android, `AudioEngine` sebelumnya melempar audio video dan file audio `> 24 MB` ke tag `<audio>` HTTP 206 WebView, yang rentan gagal di kontainer MP4 (`MEDIA_ERR_SRC_NOT_SUPPORTED code=4`), duplikasi listener `loadedmetadata`/`canplay`, dan pooling elemen rusak.
  - Membuat pemutar audio preview native berlatensi rendah `NativeAudioPreviewPlayer.kt` (`MediaExtractor` + `MediaCodec` → `AudioTrack` `MODE_STREAM`) yang membaca langsung file media di penyimpanan internal, menangani downmix multi-channel, format `PCM_16BIT`/`PCM_FLOAT`, trimming pre-roll pasca-`SEEK_TO_PREVIOUS_SYNC`, kontrol volume & kecepatan real-time, deteksi + auto-resync drift A/V (`> 180 ms` setelah startup grace `400 ms`), serta caching video tanpa audio track (`hasAudio = false`).
  - Memperkeras fallback `<audio>` HTTP 206 di `audioEngine.js` (eviksi elemen error dari pool, guard `_listenersAttached`, pelaporan error ke runtime log) dan menggabungkan metrik native ke `AudioEngine.getDiagnostics()` & `telemetryMonitor.js`.
- **Auto-Match FPS Timeline Mengikuti Video Pertama yang Masuk Timeline:**
  - `MediaStorageHelper.kt` mengekstrak `fps` video (via `MediaExtractor KEY_FRAME_RATE`, fallback `MediaMetadataRetriever`, atau median selisih timestamp frame) serta `hasAudio` saat impor dan menormalkan rate standar (`normalizeVideoFps`, mis. `23.976→24`, `29.97→30`, `59.94→60`, `119.88→120`).
  - `TimelineEngine` (`normalizeVideoFps`, `shouldAutoMatchFirstVideoFps`, `rescaleProjectFps`, `applyAutoFpsFromVideo`) dan `app.js` / `homeModule.js` kini otomatis menyesuaikan `project.fps` (dan `exportPrefs.fps` jika belum dikunci user) ke FPS video pertama sebelum klip dibuat, sekaligus menskalakan ulang klip/keyframe/marker yang sudah ada dan tetap menghormati pengaturan manual (`fpsLockedByUser` / `exportFpsLockedByUser`).

### 2. File yang Diubah / Ditambah
- `app/src/main/java/com/example/NativeAudioPreviewPlayer.kt` *(baru)* — Player audio preview native berbasis `MediaExtractor` + `MediaCodec` + `AudioTrack` beserta metrik drift/buffer.
- `app/src/main/java/com/example/MediaStorageHelper.kt` — Penambahan `normalizeVideoFps()`, `probeVideoFpsAndAudio()`, serta output field `"fps"` & `"hasAudio"` di hasil `importUri()`.
- `app/src/main/java/com/example/MainActivity.kt` — Inisialisasi/lifecycle `nativeAudioPlayer` dan `@JavascriptInterface` (`startNativeAudioPreview`, `syncNativeAudioPreview`, `stopNativeAudioPreview`, `getNativeAudioMetricsJson`).
- `app/src/main/assets/www/js/engine/audioEngine.js` — Routing trek audio Android non-reversed ke `AndroidBridge.startNativeAudioPreview`/`syncNativeAudioPreview`/`stopNativeAudioPreview`, perbaikan listener/pool fallback `<audio>`, dan penggabungan metrik native di `getDiagnostics()`.
- `app/src/main/assets/www/js/engine/timelineEngine.js` — Penambahan `normalizeVideoFps()`, `shouldAutoMatchFirstVideoFps()`, `rescaleProjectFps()`, dan `applyAutoFpsFromVideo()`.
- `app/src/main/assets/www/js/app.js` — Pemanggilan auto-FPS sebelum pembuatan layer (`addMediaToTimeline`, `onMediaImported`, `replaceSelectedWithMedia`), opsi FPS kustom & `rescaleProjectFps` + `fpsLockedByUser` di `btnProjectSettings`/`btnApplySettings`, flag `exportFpsLockedByUser`, serta tampilan jumlah `Native` di telemetry audio.
- `app/src/main/assets/www/js/home/homeModule.js` — Deteksi FPS video terimpor saat membuat proyek dari Home (tetap mempertahankan fallback `defaultFps || 60`).
- `app/src/main/assets/www/js/utils/telemetryMonitor.js` — Penambahan hitungan `Native=${a.nativeTracks ?? 0}` pada teks laporan diagnostik & ringkasan audio.
- `app/src/test/java/com/example/ExampleUnitTest.kt`, `app/tests/motionflow.test.mjs`, `app/tests/lukrisHome.test.mjs` — Penambahan unit test `mediaStorageHelper_normalizeVideoFps_snapsStandardRatesAndRejectsInvalid`, auto-FPS `TimelineEngine`, dan routing `AudioEngine` ke native preview bridge.
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md` — Pencatatan perubahan dan hasil verifikasi terbaru.

### 3. Hasil Verifikasi Build & Pengujian
- `node --check` (`audioEngine.js`, `timelineEngine.js`, `app.js`, `homeModule.js`, `telemetryMonitor.js`): **SUKSES** (exit `0`).
- JS Test Suite (`node --test app/tests/motionflow.test.mjs app/tests/lukrisHome.test.mjs`): **149/149 LULUS** (0 gagal).
- Kotlin JVM Unit Test Terpilih (`gradle :app:testDebugUnitTest --tests "com.example.ExampleUnitTest.nativePlaybackHelpers*" --tests "com.example.ExampleUnitTest.mediaStorageHelper*" --tests "com.example.ExampleUnitTest.addition_isCorrect"`): **BUILD SUCCESSFUL**.
- Build Gradle (`compile_applet`): **SUKSES** (`Build succeeded - the applet is compiled`).
- Uji Perangkat Nyata (`realme RMX3710`): **BELUM DIUJI ULANG** (wajib diuji user untuk memastikan audio video terdengar normal serta FPS proyek menyesuaikan FPS video pertama pada 30/60/120 FPS).

---

## Update Sesi — 2026-12-02 06:10 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Mengimplementasikan arsitektur **Pre-sampled / Baked Frame Table + Native 3D Matrix** (atas persetujuan langsung user) untuk mempercepat playback **Video + Kamera 3D + Keyframe + Transisi + Adjustment** di mode Native GPU tanpa menulis ulang 2.100 baris rumus preset/easing `KeyframeEngine` ke Kotlin dan tanpa mengubah pipeline Export / Pause / Scrubbing.
- Saat playback forward Native Full-Offload memasuki segmen ber-keyframe, 3D, atau transisi, JS (`RendererEngine.buildNativeBakedChunk`) mengompilasi segmen aktif berjangka maks ~3 detik (`30–180` frame, otomatis berhenti sebelum clip masuk/keluar, batas prewarm, `extrudeDepth > 0.5`, atau fitur dinamis) menjadi buffer padat `Float32` Base64 (`26` float/layer/frame: `mvp[16]`, `alpha`, `timeMs`, `timeSec`, `brightness`, `blur`, `wipeType`, `wipeProgress`, `contrast`, `saturation`, `mbStrength`) dan mengirimkannya **sekali** lewat bridge.
- Selama frame di dalam jendela chunk tersebut, `app.js` hanya memanggil `AndroidBridge.stepNativeBakedFrame(frame, true)` (zero JSON per frame), sedangkan Kotlin (`NativeGpuPreviewView` + `NativePlaybackHelpers`) melakukan lookup/interpolasi linear antar frame serta membangun sub-pass motion blur (`camMotionBlur` 2-pass dan `layerMb` 3/6-pass) langsung di native tanpa JSON serialization per frame.

### 2. File yang Diubah
- `app/src/main/java/com/example/NativePlaybackHelpers.kt` — Menambahkan konstanta `BAKED_STRIDE = 26`, data class `BakedLayerHeader`/`BakedPlaybackChunk`/`BakedLayerSample`/`BakedSubPass`, `decodeLittleEndianFloat32()`, `sampleBakedLayer()`, `hasBakedMotionVelocity()`, `mvpAlmostEqual()`, serta `buildBakedSubPassSpecs()`.
- `app/src/main/java/com/example/NativeGpuPreviewView.kt` — Menambahkan `prePassLayers` pada `SceneSpec` untuk komposit motion-blur kamera multi-layer di `drawGlFrame()`, state `bakedChunk` (otomatis di-clear saat `renderScene()`), serta `setBakedPlaybackChunk()` dan `stepBakedFrame()`.
- `app/src/main/java/com/example/MainActivity.kt` — Menambahkan `@JavascriptInterface fun setNativeBakedPlaybackChunk(...)` dan `stepNativeBakedFrame(...)`.
- `app/src/main/assets/www/js/engine/rendererEngine.js` — Menambahkan `isNativeStaticSceneActive()`, `invalidateNativeBakedChunk()`, `canStepNativeBakedFrame()`, `_float32ToBase64()`, `buildNativeBakedChunk()` beserta guardrail penuh (`isDirectExport`, `viewport3D.viewMode === 'scene'`, `extrudeDepth > 0.5`, GIF/environment/textAnim/charPreset/stabilizer/`texDimsById`), serta memperbaiki deteksi `orig.transitions` (`inType`/`outType`) pada static scene check.
- `app/src/main/assets/www/js/app.js` — Menambahkan fast-path `stepNativeBakedFrame()` dan pengiriman awal `setNativeBakedPlaybackChunk()` pada `renderPreview()`, serta invalidasi otomatis pada `onTimelineMutated()`, `pause()`, switch engine, dan saat pause/reverse shuttle.
- `app/src/test/java/com/example/ExampleUnitTest.kt` — Menambahkan unit test JVM `nativePlaybackHelpers_bakedChunkDecodeInterpolateAndMotionBlur`.
- `app/tests/motionflow.test.mjs` — Menambahkan unit test `Native Baked Playback: buildNativeBakedChunk matches buildNativeGpuScene for 3D camera + keyframes + transitions`.
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md` — Pencatatan perubahan dan hasil verifikasi terbaru.

### 3. Hasil Verifikasi Build & Pengujian
- `node --check` (`app.js`, `rendererEngine.js`): **SUKSES** (exit `0`).
- JS Test Suite (`node --test app/tests/motionflow.test.mjs app/tests/lukrisHome.test.mjs`): **146/146 LULUS** (termasuk test baru Native Baked Playback 3D/keyframe/transisi).
- Kotlin JVM Unit Test Terpilih (`gradle :app:testDebugUnitTest --tests "com.example.ExampleUnitTest.nativePlaybackHelpers*" --tests "com.example.ExampleUnitTest.addition_isCorrect"`): **BUILD SUCCESSFUL**.
- Build Gradle (`compile_applet`): **SUKSES**.
- Uji Perangkat Nyata (`realme RMX3710`): **BELUM DIUJI ULANG** (wajib diverifikasi user pada device fisik untuk playback 2D + 3D + keyframe).

---

## Update Sesi — 2026-12-02 04:48 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Mengaudit dan membandingkan arsitektur Timeline Player & Playback Engine Lukris Studio terhadap pendekatan konseptual CapCraft / Concat (tanpa meng-clone atau menyalin source code eksternal).
- Mengimplementasikan optimasi terarah pada playback engine Lukris sambil mempertahankan arsitektur inti (`WebView` UI/timeline, Kotlin Host, compositor Native GLES, `MediaCodec` decoder utama, format project, seluruh fitur editing, dan pipeline export), tanpa dual clock atau redesign UI.
- Mengevaluasi opsi FFmpeg sebagai decoder modular alternatif (`NativePlaybackHelpers.evaluateModularDecoderChoice()`), menyimpulkan `MediaCodec` HW zero-copy OES tetap optimal dan belum perlu membundel FFmpeg (25–60 MB bloat APK) untuk codec standar mobile (`H.264/HEVC/VP8/VP9/AV1`).

### 2. File yang Diubah / Ditambah
- `app/src/main/java/com/example/NativePlaybackHelpers.kt` *(baru)* — Helper pure-Kotlin untuk evaluasi pre-roll seek (`evaluateVideoFrameAction` agar `seekInFlightTargetUs` tidak di-reset pada keyframe pertama dan toleransi jitter adaptif mencegah drop palsu seperti angka `41 Dropped Frames` pada baseline RMX3710), parser zero-JSON `parsePackedTimeUpdates()`, klasifikasi `isPlainShaderPass()`, serta abstraksi kebijakan `evaluateModularDecoderChoice()`.
- `app/src/main/java/com/example/NativeGpuPreviewView.kt` — Menambahkan `glChoreographer` khusus thread GLES (`MF-NativeGpuGL`), gerbang "draw each frame once" (`sceneContentDirty` + status `OesSlot.framePendingUpdate`), menghapus `GLES20.glFlush()` redundan sebelum `eglSwapBuffers`, menambahkan shader fast-path (`oesFastProgram` & `tex2dFastProgram`) untuk layer tanpa VFX/LUT/mask/adjustments (`isPlainPass()`), memperlebar lookahead buffer decoder (`framePeriodUs * 1.5`), menangani `INFO_OUTPUT_FORMAT_CHANGED`, validasi `isSizeSupported()`, dan API zero-JSON `updateLayerTimes()`.
- `app/src/main/java/com/example/MainActivity.kt` — Menambahkan `@JavascriptInterface fun updateNativePreviewTimes(playing, packedTimes)`.
- `app/src/main/assets/www/js/engine/rendererEngine.js` — Menambahkan `buildNativeTimeDelta()` & `invalidateNativeStaticScene()` untuk mengirim delta waktu ringan tanpa `Mat4` / `JSON.stringify` saat scene statis (otomatis fallback ke full scene bila mendekati batas prewarm klip berikutnya, ada keyframe, transisi, VFX, atau 3D), serta early-out pada `drawOverlay()` selama playback agar canvas overlay 2D tidak di-clear/gambar ulang tiap frame.
- `app/src/main/assets/www/js/app.js` — Mengubah loop clock tunggal `play()` ke monotonic anchoring (`_playAnchorPerfMs` / `_playAnchorFrame` + toleransi fase VSync `0.08` frame), menggunakan jalur `updateNativePreviewTimes` bila memenuhi syarat, melewati `syncVideoPlayback()` WebView saat full Native offload aktif, dan mem-throttle update DOM playhead/HUD (~28 ms) selama playback Native.
- `app/src/main/assets/www/js/engine/audioEngine.js` — Early-out `syncPlayback()` saat tidak ada source/stream aktif, menambahkan masa tenggang startup `350 ms` sebelum menghitung dropout drift HTTP 206, dan mengetatkan ambang resync stream dari `260 ms` -> `140 ms`.
- `app/src/test/java/com/example/ExampleUnitTest.kt` — Menambahkan unit test JVM untuk `NativePlaybackHelpers` (`nativePlaybackHelpers_seekPrerollDoesNotCountDroppedFramesOnFirstKeyframe`, `nativePlaybackHelpers_packedTimesAndShaderFastPathAndDecoderPolicy`).
- `app/tests/motionflow.test.mjs` — Menambahkan test regresi `CapCraft optimization: buildNativeTimeDelta packs steady-state frames & invalidates cleanly on keyframes/prewarm` dan menyelaraskan 2 assertion string lama yang mengacu kode clock/drop pra-perbaikan.
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md` — Pencatatan perubahan dan hasil verifikasi build/test.

### 3. Hasil Verifikasi Build & Pengujian
- `node --check` (`app.js`, `rendererEngine.js`, `audioEngine.js`): **SUKSES** (exit `0`).
- JS Test Suite (`node --test app/tests/motionflow.test.mjs app/tests/lukrisHome.test.mjs`): **145/145 LULUS** (`motionflow.test.mjs` termasuk test baru `buildNativeTimeDelta` & `drawOverlay`, ditambah `lukrisHome.test.mjs`).
- Kotlin JVM Unit Test Terpilih (`gradle :app:testDebugUnitTest --tests "com.example.ExampleUnitTest.nativePlaybackHelpers*" ...`): **SUKSES** (0 gagal). *(Catatan jujur: test pre-existing `ExampleRobolectricTest` gagal di lingkungan offline karena fetch Maven, dan `videoProxyWorker_analysisAndPlaybackPauseStatesAreIndependent` gagal di pure-JVM karena `JSONObject` Android stub tidak tersedia di non-Robolectric JVM).*
- Build Gradle (`compile_applet`): **SUKSES** (`Build succeeded - the applet is compiled`).
- Uji Perangkat Nyata (`realme RMX3710`): **BELUM DIUJI ULANG** (metrik aktual pasca-optimasi FPS/Dropped Frames/CPU/AV drift wajib diverifikasi di perangkat fisik).

### 4. Catatan & Langkah Berikutnya untuk Rekan Tim
- **GERBANG P0 → P1 TETAP BERLAKU:** Uji ulang playback `1080p 30 FPS` pada mode `Native GPU` di `realme RMX3710` menggunakan checklist `04_CHECKLIST_PENGUJIAN_RMX3710.md` dan verifikasi penurunan `Dropped Frames` (dari baseline `41`), konsumsi CPU (dari `27.9%`), serta stabilitas A/V sync.

---

## Update Sesi — 2026-12-01 19:52 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Melakukan investigasi **READ-ONLY** terhadap kegagalan uji perangkat fisik `realme RMX3710` (Android API 35) pada Fase P0: preview mode `native_gpu` tampil blank saat playback video `1920x1080 H.264 30 FPS` (`BWI A.475.mp4`) dan audio gagal dengan status `Idle (No Audio Track)` serta `MediaElement audio error code=4`.
- Menyajikan seluruh laporan investigasi dalam satu blok tunggal yang siap disalin sekaligus oleh user, serta merekam laporan dan percakapan ke folder `maintenance/` sesuai aturan SOP (`00_SOP_KOLABORASI_TIM.md` & `README.md`).

### 2. File yang Diubah / Ditambah / Dihapus
- **Kode aplikasi (`app/src/...`):** **TIDAK ADA FILE YANG DIUBAH** (investigasi 100% read-only menunggu persetujuan user).
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md`, `maintenance/04_CHECKLIST_PENGUJIAN_RMX3710.md`, `maintenance/log_kegiatan/2026-12-01/LOG_KEGIATAN_2026-12-01.md` — Pencatatan hasil investigasi RMX3710, status checklist uji device (tetap belum lulus), dan log verbatim sesuai SOP.

### 3. Detail Temuan Teknis Utama (Bukti Kode Aktual)
- **Video (`native_gpu` blank meskipun decoder aktif):** `VideoDecoderSlot` (`c2.mtk.avc.decoder`) terbukti benar-benar mendekode dan merilis frame ke `SurfaceTexture` (`NativeGpuPreviewView.kt:545-560`, dibuktikan oleh `Decode Time: 5.52 ms` & `Dropped Frames: 41`). `Texture Cache: 0 MB (0 tex)` bukan kegagalan upload video karena `oesPool` (`GL_TEXTURE_EXTERNAL_OES`) memang tidak dihitung di `getRuntimeMetrics()` (`1342-1352, 1380`). Kegagalan tampilan mengerucut pada 3 titik kode: (1) `WebView` memakai `View.LAYER_TYPE_HARDWARE` dengan latar awal `#0B0E14` tepat di atas `TextureView` (`MainActivity.kt:484-497, 1489`), (2) kompilasi/link shader GLES di `NativeGpuPreviewView.kt:2046-2053, 2647-2681` membuang error log dan `drawSingleLayer()` silent-return di baris `3064` sementara `drawGlFrame()` tetap memanggil `eglSwapBuffers` dan mencatat `30.3 FPS`, serta (3) race/early-return pada `syncNativePreviewViewport()` (`app.js:1098`) setelah `syncCanvasDimensions()` mereset `_previewLayoutDirty = false` (`rendererEngine.js:2930`).
- **Audio (`Idle (No Audio Track)` / `MediaElement error code=4`):** `MediaStorageHelper.importUri()` (`MediaStorageHelper.kt:132-172, 248-261`) tidak memeriksa keberadaan/codec audio track (`hasAudio` tetap `undefined`). `AudioEngine.loadBuffer()` (`audioEngine.js:154-159`) mengembalikan `null` untuk semua klip `video` di Android sehingga masuk ke fallback `<audio>` HTTP 206 (`audioEngine.js:883-956`, `MediaStorageHelper.kt:575-648`), lalu `<audio>` gagal memutar stream/codec pada `BWI A.475.mp4` dengan `MEDIA_ERR_SRC_NOT_SUPPORTED (code=4)`.

### 4. Hasil Verifikasi Build & Pengujian
- Build Gradle (`compile_applet`): **TIDAK DIJALANKAN** (sesi investigasi read-only tanpa perubahan kode; build APK terakhir masih dari sesi `2026-12-01 19:26`).
- Validasi JS (`node --check`): **TIDAK RELEVAN** (tidak ada perubahan kode).
- Uji Perangkat Nyata (`RMX3710`): **GAGAL PADA PENGUJIAN USER** (video 1080p blank di `native_gpu`, audio `Idle (No Audio Track)`, `MediaElement error code=4` pada `BWI A.475.mp4`).

### 5. Catatan & Langkah Berikutnya untuk Rekan Tim
- **GERBANG P0 → P1 TETAP TERKUNCI:** Dilarang memulai **FASE P1** atau mengubah arsitektur Native GPU/Export sebelum user menyetujui rencana perbaikan minimal P0 dan memvalidasi ulang hasilnya di `realme RMX3710`.

---

## Update Sesi — 2026-12-01 19:26 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Mengganti logo aplikasi (`lukris-logo.png`, `ic_lukris_fg.png`), warna latar ikon adaptif (`ic_launcher_background.xml` -> `#000000`), dan seluruh ikon peluncur (`mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png` & `ic_launcher_round.png` bermask lingkaran) menggunakan aset baru `public/assets/aistudio/Ikon_L_Neon_Lime_Futuristis_fb052ef7.png` tanpa menyentuh Fase P1.
- Menghapus file logo sebelumnya di workspace (`public/assets/aistudio/57f7dea17ce6bd4f34377e7bc22aa0b65de4f709a780048a4f4060d669fc2857_5c8e232b.png` dan `app/src/main/res/drawable/ic_motionflow_fg.png`).

### 2. File yang Diubah & Dihapus
- `app/src/main/res/drawable/ic_lukris_fg.png` — Diganti dengan versi `512x512` ber-sudut transparan dari ikon L neon lime baru.
- `app/src/main/res/drawable/ic_launcher_background.xml` — Diubah dari `#0B0A12` menjadi `#000000` agar menyatu dengan kanvas logo baru.
- `app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png` & `ic_launcher_round.png` — Digenerate ulang dari ikon L neon lime baru across 5 densitas (`48px` s/d `192px`).
- `app/src/main/assets/www/assets/lukris-logo.png` — Diganti dengan versi `256x256` ber-sudut transparan untuk UI menu utama, favicon, dan editor.
- `public/assets/aistudio/57f7dea17ce6bd4f34377e7bc22aa0b65de4f709a780048a4f4060d669fc2857_5c8e232b.png` *(dihapus)* — Logo ungu L sebelumnya di workspace.
- `app/src/main/res/drawable/ic_motionflow_fg.png` *(dihapus)* — Ikon lama MotionFlow yang sudah tidak digunakan.
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md`, `maintenance/log_kegiatan/2026-12-01/LOG_KEGIATAN_2026-12-01.md` — Pencatatan perubahan & status test/build terbaru.

### 3. Hasil Verifikasi Build & Pengujian
- Unit Test Suite (`node --test app/tests/lukrisHome.test.mjs` **21/21 LULUS**, `node --test app/tests/motionflow.test.mjs` **123/123 LULUS**, total **144/144 LULUS**): **SUKSES**.
- Build Gradle (`compile_applet` & `gradle :app:assembleDebug`): **SUKSES** (`app/build/outputs/apk/debug/app-debug.apk`).
- Uji Perangkat Nyata (`RMX3710`): **BELUM DIUJI ULANG**.

---

## Update Sesi — 2026-12-01 19:22 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Menambahkan sistem pencadangan & sinkronisasi folder proyek di penyimpanan HP (`ProjectFolderSyncHelper.kt` & `MainActivity.kt`) tanpa izin storage terlarang (zero-permission `MediaStore.Downloads` auto-mirror ke `Download/LUKRIS Studio/{projects,media,fonts}`, direct scan fallback, serta `ActivityResultContracts.OpenDocumentTree()` via `DocumentsContract` menuju `Documents/LUKRIS Studio`), plus `android:hasFragileUserData="true"` pada `AndroidManifest.xml`.
- Menghubungkan pipeline simpan/hapus proyek (`projectStorage.js` & `projectManager.js`) untuk menulis `.mfproj.json` beserta manifest media/font ke folder penyimpanan HP, memulihkan proyek + media + font secara otomatis setelah APK dihapus/diinstal ulang (maupun lewat tombol **Hubungkan Folder** pada Android 11–15 Scoped Storage), dan menyinkronkan penghapusan jika file proyek dihapus dari penyimpanan HP (termasuk saat `onResume` / `pageshow`).
- Menambahkan kontrol **Hubungkan Folder / Sinkronkan / Ganti Folder** di halaman utama (`HomePage.js`, `lukris-home.css`) dan tab Penyimpanan di Pengaturan (`Dialogs.js`, `homeModule.js`), serta memperketat gerbang wajib **P0 → P1** (**tidak memulai FASE P1** sebelum uji fisik `realme RMX3710` disetujui).

### 2. File yang Diubah & Dibuat
- `app/src/main/AndroidManifest.xml` — Menambahkan `android:hasFragileUserData="true"` pada `<application>` (tanpa menambah permission storage berbahaya).
- `app/src/main/java/com/example/ProjectFolderSyncHelper.kt` *(baru)* — Helper SAF `OpenDocumentTree` + `MediaStore.Downloads` auto-mirror (`projects/`, `media/`, `fonts/`), deduplikasi file rename, skip copy ukuran sama, delete `.mfproj.json`, dan pemulihan media/font kembali ke `filesDir`.
- `app/src/main/java/com/example/MainActivity.kt` — Inisialisasi `ProjectFolderSyncHelper`, launcher `pickProjectSyncFolderLauncher`, trigger `onAppResumed()`, dan bridge method (`getProjectFolderStatus`, `pickProjectStorageFolder`, `clearProjectStorageFolder`, `syncProjectToExternal`, `deleteExternalProject`, `requestExternalProjectSync`).
- `app/src/main/assets/www/js/storage/projectStorage.js` — Membersihkan field transien manifest di `deserializeProject()`, menyimpan `externalFolderUri`, menambah `buildExternalSyncPayload()`, `saveProjectLocalOnly()`, `deleteProjectLocalOnly()`, serta sinkronisasi simpan/hapus ke `AndroidBridge`.
- `app/src/main/assets/www/js/home/projectManager.js` — Menambahkan `reconcileExternalSync()` & `pushProjectsToExternal()`, menjaga `externalFolderUri`, dan memperbaiki `deletePermanently()`/`emptyTrash()` agar selalu membersihkan proyek di `ProjectStorage` + folder eksternal meski `indexedDB` tidak tersedia.
- `app/src/main/assets/www/js/home/pages/HomePage.js` & `app/src/main/assets/www/css/lukris-home.css` — Menambahkan banner sinkronisasi folder `#lkFolderSyncBanner` di seksi `Pilih Project`.
- `app/src/main/assets/www/js/home/components/dialogs/Dialogs.js` & `app/src/main/assets/www/js/home/homeModule.js` — Menambahkan tombol sinkronisasi & hubungkan folder di Settings -> Storage serta handler event native `onProjectFolderConnected` / `onExternalProjectsSynced`.
- `app/tests/lukrisHome.test.mjs` — Menambahkan unit test `External project folder sync restores projects/media/fonts after reinstall and respects external deletions`.
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md`, `maintenance/log_kegiatan/2026-12-01/LOG_KEGIATAN_2026-12-01.md` — Pencatatan perubahan & status test/build terbaru.

### 3. Hasil Verifikasi Build & Pengujian
- `node --check` (`projectStorage.js`, `projectManager.js`, `HomePage.js`, `Dialogs.js`, `homeModule.js`): **SUKSES** (exit `0`).
- Unit Test Suite (`node --test app/tests/lukrisHome.test.mjs` **21/21 LULUS**, `node --test app/tests/motionflow.test.mjs` **123/123 LULUS**, total **144/144 LULUS**): **SUKSES**.
- Build Gradle (`compile_applet` & `gradle :app:assembleDebug`): **SUKSES** (`app/build/outputs/apk/debug/app-debug.apk`).
- Uji Perangkat Nyata (`RMX3710`): **BELUM DIUJI ULANG**.

---

## Update Sesi — 2026-12-01 19:10 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Menambahkan tombol **Import Project** di menu utama (`HeroSection.js` di sebelah **Buat Project Baru** dan `ProjectsPage.js` di sebelah **New Project**) beserta alur impor file project `.mfproj.json`/`.json` melalui `AndroidBridge.importProjectJson()`, callback `window.__mfNative.onProjectJsonImported`, dan fallback file input `#inpLkImportProjectJson` tanpa memutus isolasi modul Home.
- Menghapus teks subjudul `"What would you like to create today?"` di bawah `"Welcome back!"` pada `TopHeader.js` serta menambahkan constraint `w-100 min-w-0` dan `flex-shrink: 0` pada header & CSS responsif (`lukris-home.css`) agar tombol profil (`#btnUserAvatar`) tidak terpotong di layar sempit.
- Mempertahankan gerbang wajib **P0 → P1** (**tidak memulai FASE P1** sebelum pengujian perangkat fisik `realme RMX3710` selesai dan disetujui).

### 2. File yang Diubah
- `app/src/main/assets/www/js/home/components/header/TopHeader.js` — Menghapus `<p class="lk-subtitle ...">What would you like to create today?</p>` dan memperketat class `w-100 min-w-0` pada `.lk-header-inner`, `.lk-header-left-stack`, dan `.lk-header-title-row`.
- `app/src/main/assets/www/css/lukris-home.css` — Menambahkan pembatasan lebar `max-width: 100%; min-width: 0;` pada header serta media query `@media (max-width: 575.98px)` untuk menjaga tombol profil tidak terpotong.
- `app/src/main/assets/www/js/home/components/dashboard/HeroSection.js` — Menambahkan tombol `#btnHeroImportProject` (`data-action="import-project"`).
- `app/src/main/assets/www/js/home/pages/ProjectsPage.js` — Menambahkan tombol `#btnProjectsImportProject` (`data-action="import-project"`).
- `app/src/main/assets/www/index.html` — Menambahkan hidden input `#inpLkImportProjectJson`.
- `app/src/main/assets/www/js/home/projectManager.js` — Menambahkan `importProjectFromJson(jsonText)` menggunakan `deserializeProject()` dan penyimpanan `ProjectStorage` + metadata lokal.
- `app/src/main/assets/www/js/home/homeModule.js` — Menghubungkan aksi `import-project`, `triggerProjectImport()`, listener `#inpLkImportProjectJson`, dan callback `window.__mfNative.onProjectJsonImported`.
- `app/tests/lukrisHome.test.mjs` — Menambahkan 2 test baru untuk verifikasi penghapusan teks di bawah `Welcome back!` + non-clipping avatar serta tombol & alur `Import Project` di Home.
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md`, `maintenance/log_kegiatan/2026-12-01/LOG_KEGIATAN_2026-12-01.md` — Pencatatan perubahan & status test/build terbaru.

### 3. Hasil Verifikasi Build & Pengujian
- `node --check` (`TopHeader.js`, `HeroSection.js`, `ProjectsPage.js`, `projectManager.js`, `homeModule.js`): **SUKSES** (exit `0`).
- Unit Test Suite (`node --test app/tests/lukrisHome.test.mjs` **20/20 LULUS**, `node --test app/tests/motionflow.test.mjs` **123/123 LULUS**, total **143/143 LULUS**): **SUKSES**.
- Build Gradle (`compile_applet` & `gradle :app:assembleDebug`): **SUKSES** (`app/build/outputs/apk/debug/app-debug.apk`).
- Uji Perangkat Nyata (`RMX3710`): **BELUM DIUJI ULANG**.

---

## Update Sesi — 2026-12-01 17:10 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Membaca seluruh dokumen `maintenance/` dan mematuhi gerbang wajib **P0 → P1** (**tidak memulai FASE P1** sebelum uji perangkat fisik `RMX3710` lulus dan disetujui user).
- Menerapkan perbaikan minimal untuk blocker uji `realme RMX3710` yang sebelumnya diinvestigasi pada `LOG_KEGIATAN_2026-12-01.md` Entri #2 (`Uncaught TypeError: Cannot read properties of undefined (reading 'hasBuffer')` di `timelineView.js:1824` dan kegagalan playback video 1080px).
- Menambahkan null-guard `mediaMap?.get?.(...)` pada seluruh lookup terkait di `rendererEngine.js` dan `audioEngine.js`, serta menyelaraskan fallback `60 FPS` pada beberapa jalur pembuatan proyek di `homeModule.js`.

### 2. File yang Diubah
- `app/src/main/assets/www/js/app.js` — Melengkapi argumen `this.audioEngine, this.mediaMap` saat memanggil `this.timelineView?.render?.(...)` di `applyThemePalette()` (baris `1354`).
- `app/src/main/assets/www/js/ui/timelineView.js` — Menambahkan defensive optional chaining pada `audioEngine?.` (`hasBuffer?.`, `getPeaks?.`, `failedIds?.has?.`, `loadBuffer?.`) dan pengecekan aman `typeof mediaMap?.get === 'function'` di `_buildClipElement()` (baris `1789–1827`).
- `app/src/main/assets/www/js/engine/rendererEngine.js` — Mengganti seluruh pemanggilan langsung `mediaMap.get(...)` menjadi `mediaMap?.get?.(...)`.
- `app/src/main/assets/www/js/engine/audioEngine.js` — Mengganti seluruh pemanggilan langsung `mediaMap.get(...)` menjadi `mediaMap?.get?.(...)`.
- `app/src/main/assets/www/js/home/homeModule.js` — Menyelaraskan fallback `defaultFps || 30` / `fps: 30` menjadi `60` FPS agar konsisten dengan default 60 FPS di `projectStorage.js`.
- `app/tests/motionflow.test.mjs` — Menambahkan test regresi `P0 RMX3710 fix: TimelineView._buildClipElement handles omitted audioEngine/mediaMap without hasBuffer TypeError...` (mengimpor `TimelineView` dan menguji `_buildClipElement` pada klip video 1080p & audio).
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md`, `maintenance/log_kegiatan/2026-12-01/LOG_KEGIATAN_2026-12-01.md` — Pencatatan perubahan, status build/test, dan log verbatim.

### 3. Hasil Verifikasi Build & Pengujian
- `node --check` (`app.js`, `timelineView.js`, `rendererEngine.js`, `audioEngine.js`, `homeModule.js`): **SUKSES** (exit `0`).
- Unit Test Suite (`node --test app/tests/motionflow.test.mjs` **123/123 LULUS**, `node --test app/tests/lukrisHome.test.mjs` **18/18 LULUS**, total **141/141 LULUS**): **SUKSES**.
- Build Gradle (`compile_applet`): **SUKSES** (`Build succeeded - the applet is compiled`).
- Uji Perangkat Nyata (`RMX3710`): **BELUM DIUJI ULANG** (menunggu user menjalankan `TEST-01` s/d `TEST-06` setelah perbaikan blocker ini).

### 4. Catatan & Langkah Berikutnya untuk Rekan Tim
- **GERBANG P0 → P1 TETAP AKTIF:** Jangan memulai **FASE P1** sebelum user selesai menguji ulang skenario `TEST-01` s/d `TEST-06` di `realme RMX3710` (termasuk playback video 1080px & penggantian palet tema) dan memberi persetujuan resmi.

---

## Update Sesi — 2026-12-01 05:30 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Membuka navigasi **3D Scene Orbit** secara penuh 360° tanpa penghalang agar sudut pandang dapat terbang bebas ke belakang **Render Cam**, termasuk posisi default di belakang Render Cam dan tombol cepat **Belakang Cam**.
- Mengganti visual Render Cam datar di Scene Orbit menjadi **model 3D solid asli** (bodi boks dengan panel belakang + lampu indikator `REC` merah, kerucut/prisma lensa 4 sisi, dan frustum terklip near-plane) beserta pembacaan koordinat lengkap **`(X, Y, Z)`**.
- Mendukung objek (`Text`, `Shape`, `Image`, `Video`) agar **dapat menembus bidang Render Cam** (`z >= camDist`) dengan clipping poligon & gizmo sumbu `Z` yang tetap dapat dipilih, serta memastikan default spawn seluruh layer baru berada di pusat dunia **`(0, 0, 0)`** dengan penanda `Origin (0,0,0)`.
- Menghilangkan kedipan grid lantai 3D (blending dua oktaf), menjaga sumbu merah (`X`) dan biru (`Z`) selalu jelas saat editing, dan **menyembunyikan seluruh grid lantai, sumbu merah/biru, Render Cam, origin, triad, serta gizmo saat Preview Player aktif (`isPlaybackActive`)**.
- Mengimplementasikan **3D Extrude nyata** (`extrudeDepth` keyframeable + `extrudeColor` opsional) via WebGL hardware depth buffer (`depth: true`, `DEPTH_TEST`), mesh kuboid/prisma 3D untuk Shape/Media/Video, volumetric Z-slice + alpha-discard untuk Teks/Alpha, serta kartu pengaturan di panel `Shape Style`, `Clip Tools`, dan `Edit Text → Transform`.

### 2. File yang Diubah
- `app/src/main/assets/www/js/engine/timelineEngine.js` — Inisialisasi eksplisit `x: 0, y: 0, z: 0, scaleZ: 1, extrudeDepth: 0` dan `extrudeColor` di `createBaseLayer()`.
- `app/src/main/assets/www/js/engine/keyframeEngine.js` — Registrasi & interpolasi properti animasi `extrudeDepth` (`3D Extrude / Tebal`).
- `app/src/main/assets/www/js/engine/rendererEngine.js` — Depth buffer WebGL (`depth: true`, `DEPTH_BUFFER_BIT`), shader normal/lighting 3D & extrude (`uExtrudeMode`, `discard` transparan), builder mesh kuboid/prisma (`_buildUnitCuboidVertexArray`, `_getExtrudedShapeMesh`), bypass Native GPU saat Scene View/Extrude aktif, fallback 2D tembus kamera, clipper poligon `_projectClippedPolygon`, lantai anti-kedip + sumbu merah/biru permanen + Origin `(0,0,0)`, model 3D Render Cam lengkap, serta penyembunyian overlay studio saat `isPlaybackActive`.
- `app/src/main/assets/www/js/app.js` — Posisi awal `sceneCam` di belakang Render Cam, penghapusan wall/stall `1e-4` pada `depthScale`, directional dolly `wheel` sepanjang pandangan kamera, preset `behind` (`Belakang Cam`), readout HUD `(X, Y, Z)`, `setLayerExtrudeDepth()`, dan bypass Native GPU saat `Scene Orbit` / `extrudeDepth > 0.5`.
- `app/src/main/assets/www/js/ui/panels.js` — Kartu **3D Extrude / Ketebalan 3D** pada Shape, Image, Video, spec `extrudeDepth` di `Edit Text → Transform`, dan tombol **Belakang Cam** + readout `(X, Y, Z)` di Camera Panel.
- `app/tests/motionflow.test.mjs` — Penambahan 3 test suite 3D (default `(0,0,0)`, Scene Orbit belakang Render Cam & hide-on-playback, `extrudeDepth` & WebGL depth bypass) serta sinkronisasi assertion grid lantai anti-kedip.
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/README.md`, `maintenance/log_kegiatan/2026-12-01/LOG_KEGIATAN_2026-12-01.md` — Pencatatan sesi & hasil verifikasi build/test terbaru.

### 3. Catatan Pengamanan Maintenance
- **TIDAK MENYENTUH FASE P1** dan **TIDAK MENGUBAH** `timelineView.js:1824` / `applyThemePalette()` (`app.js:1343`) yang masih menunggu persetujuan eksplisit user.
- Seluruh checklist uji perangkat fisik tetap tidak diubah statusnya (tetap belum diuji di HP).

### 4. Hasil Verifikasi Build & Pengujian
- `node --check` (`timelineEngine.js`, `keyframeEngine.js`, `rendererEngine.js`, `panels.js`, `app.js`): **SUKSES** (exit `0`).
- `node --test app/tests/motionflow.test.mjs`: **139/139 LULUS** (0 gagal).
- `node --test app/tests/lukrisHome.test.mjs`: **18/18 LULUS** (0 gagal).
- Build Gradle (`compile_applet`): **SUKSES** (`Build succeeded - the applet is compiled`).
- Uji Perangkat Nyata (`RMX3710`): **BELUM DIUJI**.

---

## Update Sesi — 2026-12-01 02:54 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Menjalankan audit sinkronisasi codebase terhadap SOP `maintenance/` dan gerbang **P0 → P1** (tanpa memulai implementasi P1).
- Memperbaiki inkonsistensi warna seri FPS pada sparkline monitor P0 (`#38bdf8` → `#60a5fa`) agar mematuhi aturan zero cyan/teal default.
- Memperkeras guard `null`/`undefined`/non-finite pada `telemetryMonitor.js` (`buildTelemetrySnapshotLogs`, `buildTelemetryDiagnosis`, dan `buildDiagnosticReportText`) agar pemanggilan dengan snapshot parsial tidak memicu error `.toFixed()`.
- Menyelaraskan unit test `app/tests/motionflow.test.mjs` terhadap tata letak terbaru transport bar (`#btnSelectSideDropdown` + grid `minmax(0, 1fr) auto minmax(0, 1fr)`) dan format diagnostik jujur Fase P0 (`N/A`/`Unsupported`, 5 kategori + export report).

### 2. File yang Diubah
- `app/src/main/assets/www/js/app.js` — Mengganti warna seri sparkline `fpsNorm` di `drawMonitorSparkline()` dari `#38bdf8` menjadi `#60a5fa`.
- `app/src/main/assets/www/editor.html` — Menyelaraskan warna indikator legenda `● FPS` di `#settingsPaneMonitor` menjadi `#60a5fa`.
- `app/src/main/assets/www/js/utils/telemetryMonitor.js` — Menambahkan helper `toFiniteNumOrNull()` dan menerapkannya ke seluruh metrik angka pada `buildTelemetrySnapshotLogs()`, `buildTelemetryDiagnosis()`, dan `buildDiagnosticReportText()`.
- `app/tests/motionflow.test.mjs` — Memperbarui assertion Transport Bar (`btnSelectSideDropdown`, 5 tombol kanan simetris) dan Telemetry Monitor P0 (5 kategori, akurasi `N/A`, `buildDiagnosticReportText`, dan guard metrik parsial).
- `maintenance/CHANGELOG_HARIAN.md`, `maintenance/03_PROGRESS_FASE_P0.md`, `maintenance/02_ROADMAP_P0_P4.md`, `maintenance/README.md` — Sinkronisasi status build & unit test terbaru.

### 3. Detail Perubahan Teknis
- Pada `telemetryMonitor.js`, pengecekan sebelumnya (`!== null`) tetap lolos saat properti telemetry bernilai `undefined` (misalnya saat objek metrik parsial/browser-only) sehingga berisiko crash saat memanggil `.toFixed()`. Kini seluruh metrik numerik (`gpuFps`, `processMs`, `renderMs`, `decodeMs`, `frameBudgetPct`, `cpuAppPct`, `cpuSysPct`, `ramPct`, `appPssMb`, `nativeHeapAllocMb`, `textureCacheMb`, `batteryTempC`, `thermalHeadroom`, `driftMs`) divalidasi dengan `toFiniteNumOrNull()`.
- Memverifikasi integrasi fitur 8 tema warna studio (`Saat Ini` / Neon Lime, `Purple Night`, `Crimson Edge`, `Indigo Shadow`, `Magenta Dream`, `Royal Shadow`, `Cyan Classic`, `Emerald Black`) dan posisi `#btnPlayMoreDropdown` di `.mf-transport-right` bersama `#btnSelectSideDropdown`.

### 4. Hasil Verifikasi Build & Pengujian
- `node --check` (`app.js`, `telemetryMonitor.js`, `themePalettes.js`): **SUKSES** (exit `0`).
- `node --test app/tests/motionflow.test.mjs`: **136/136 LULUS** (0 gagal).
- `node --test app/tests/lukrisHome.test.mjs`: **18/18 LULUS** (0 gagal).
- Build Gradle (`compile_applet`): **SUKSES** (diverifikasi pada akhir sesi).
- Uji Perangkat Nyata (`RMX3710`): **BELUM DIUJI** (`TEST-01` s/d `TEST-06` menunggu eksekusi di perangkat fisik oleh user).

### 5. Catatan & Langkah Berikutnya untuk Rekan Tim
- **GERBANG P0 → P1 MASIH AKTIF:** Jangan mengerjakan FASE P1 (`NativeMasterClock`, `Zero-JSON Bridge`, `Oboe/AudioTrack`) sebelum user selesai menjalankan checklist `04_CHECKLIST_PENGUJIAN_RMX3710.md` pada perangkat fisik dan memberikan persetujuan eksplisit.

---

## Update Sesi — 2026-12-01 02:26 (AI Studio)

### 1. Ringkasan Tugas yang Dikerjakan
- Menggabungkan 2 tombol di sebelah kiri tombol magnet (`#btnSelectAllLeft` dan `#btnSelectAllRight`) menjadi 1 tombol dropdown agar identik dengan dropdown `Del Left / Del Right`.
- Memastikan tombol Play/Pause (`#btnPlayPause`) dan blok tengah transport bar (`.mf-transport-center`) selalu berada persis di tengah-tengah layar.

### 2. File yang Diubah
- `app/src/main/assets/www/editor.html` — Mengganti `#btnSelectAllLeft` dan `#btnSelectAllRight` menjadi dropdown `#btnSelectSideDropdown` (`.mf-del-side-dropdown.mf-select-side-dropdown`) dengan menu `Select Left` (`#btnSelectAllLeft`) dan `Select Right` (`#btnSelectAllRight`).
- `app/src/main/assets/www/css/studio.css` — Mengubah `grid-template-columns` pada `.mf-transport-bar` (baik rule default maupun `@media (max-width: 440px)`) menjadi `minmax(0, 1fr) auto minmax(0, 1fr)` (sebelumnya `minmax(0, 1fr) auto auto` di layar kecil yang membuat tombol Play tergeser dari tengah) serta menambahkan `margin: 0 auto` pada `.mf-play-btn`.

### 3. Detail Perubahan Teknis
- Dropdown baru menggunakan class Bootstrap + custom class yang sama dengan `Del Left / Del Right` (`mf-del-side-dropdown`, `mf-del-dropdown-btn`, `mf-del-side-menu`) ditambah `dropdown-menu-end` agar menu tidak terpotong di tepi kanan layar ponsel.
- ID `#btnSelectAllLeft` dan `#btnSelectAllRight` tetap dipertahankan di dalam item dropdown sehingga event handler di `app.js` (`selectAllLayersByPlayheadSide('left' / 'right')`) tetap bekerja tanpa perubahan JS.
- Jumlah tombol di sisi kiri dan sisi kanan transport bar kini simetris (masing-masing 5 item) dengan kolom grid `minmax(0, 1fr) auto minmax(0, 1fr)`.

### 4. Hasil Verifikasi Build & Pengujian
- Build Gradle (`compile_applet`): **SUKSES** (`Build succeeded - the applet is compiled`).
- Uji Perangkat Nyata (`RMX3710`): **BELUM DIUJI** (posisi tengah tombol Play dan buka-tutup dropdown Select Left/Right perlu dicek visual di HP).

### 5. Catatan & Langkah Berikutnya untuk Rekan Tim
- Status roadmap utama masih berada di **Gerbang P0 → P1** (menunggu uji perangkat P0 dan persetujuan user sebelum memulai P1).
