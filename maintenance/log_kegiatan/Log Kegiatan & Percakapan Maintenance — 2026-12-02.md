# LAPORAN INVESTIGASI READ-ONLY P0 — NATIVE GPU BLANK PREVIEW & AUDIO FAILURE
Perangkat Uji: realme RMX3710 (Android API 35)
File Uji: BWI A.475.mp4 (H.264, 1920x1080, 30 FPS)
Mode: native_gpu (Native GPU GLES) | Status Kode: READ-ONLY (0 file aplikasi diubah)

================================================================
1. ROOT CAUSE VIDEO BERDASARKAN BUKTI KODE
================================================================
MediaCodec (`c2.mtk.avc.decoder`) TERBUKTI benar-benar mendekode dan melepaskan frame ke `SurfaceTexture`, bukan sekadar decoder aktif kosong:
- Di `NativeGpuPreviewView.kt:545-560`, metrik `Decode Time: 5.52 ms` (`avgDecodeMs`, baris 551-552) hanya dihitung setelah `c.releaseOutputBuffer(outIdx, true)` (baris 550) berhasil dijalankan.
- Metrik `Dropped Frames: 41` (`totalDroppedFrames.incrementAndGet()`, baris 559) hanya dapat dijalankan pada cabang `else` (baris 554-561) ketika kondisi `shouldRender` (`!oesSlot.hasFrame || pts >= curTarget - 35_000L || outputEos || info.size == 0`, baris 545) bernilai `false`. Ini membuktikan `!oesSlot.hasFrame` pernah bernilai `false` (`oesSlot.hasFrame == true`), yang hanya bisa terjadi di `OesSlot.updateTexImageSafe()` baris 231 setelah `onFrameAvailable` (baris 1715-1718) berjalan di GL thread.
- `Active Decoder: 1/5` dan `usingNativeGpu = true` (`app.js:8444`) membuktikan `surfaceReady == true`, `TextureView` non-zero, serta `EGLDisplay`/`EGLContext`/`EGLSurface` (`initEglAndGl`, baris 1942-2044) berhasil dibuat.
- `Texture Cache: 0 MB, 0 textures` BUKAN indikasi kegagalan upload frame video. `getRuntimeMetrics()` (`NativeGpuPreviewView.kt:1342-1352, 1380, 1383`) hanya menjumlahkan `imageTextures`, `uploadedTextures`, `lutTextures`, `aiMaskTextures`, `fxTexA`, dan `sceneTexA` — pool decoder video `oesPool` (`GL_TEXTURE_EXTERNAL_OES`) tidak masuk hitungan cache tekstur tersebut.
- `Proxy: Off (Original) · Queue 1` disengaja oleh `VideoProxyWorker.isPaused()` (`VideoProxyWorker.kt:174-179, 209-213`) yang mem-pause transcode proxy ketika `app.js:2550` memanggil `setPreviewPlaybackActive(true)`.
- WebView fallback memang nonaktif total saat full native offload aktif karena `studio.css:3837-3840` (`html.mf-native-gpu-full .mf-preview-canvas`) menyetel `visibility: hidden` pada `#previewCanvas` dan `rendererEngine.js:4703-4710` (`renderFrame`) langsung `return` setelah `drawOverlay()`.

Dengan demikian, kegagalan tampilan (blank screen) berasal dari kegagalan komposisi/visibilitas hasil render GL ke layar pada tiga titik bukti kode berikut:
A. Komposisi Hardware Layer WebView di atas TextureView (`MainActivity.kt:484-497, 559, 1489`):
   `NativeGpuPreviewView` (`TextureView` dengan `isOpaque = true` di baris 753) ditambahkan sebagai child index `0`, tepat di bawah `WebView` (index `1`). `WebView` diinisialisasi dengan `setBackgroundColor(Color.parseColor("#0B0E14"))` (baris 496) dan `setLayerType(View.LAYER_TYPE_HARDWARE, null)` (baris 497), lalu di-toggle ke `Color.TRANSPARENT` secara runtime via `setNativePreviewConfig` (baris 1489). Pada WebView bertipe `LAYER_TYPE_HARDWARE` di atas `TextureView`, perubahan background ke `Color.TRANSPARENT` tanpa mengubah/me-invalidate layer hardware Chromium berisiko meninggalkan backing surface/clear `#0B0E14` buram yang menutup `TextureView` di belakangnya.
B. Silent Failure Shader OES / early-return `drawSingleLayer()` yang tidak terlihat di metrik FPS/Render (`NativeGpuPreviewView.kt:2046-2053, 2647-2681, 2894-2910, 3064`):
   `compileShader()` (baris 2669-2681) dan `buildShaderProgram()` (baris 2647-2667) tidak mencetak error log (`glGetShaderInfoLog` / `glGetProgramInfoLog`) ke `NativeRuntimeLogStore` bila gagal kompilasi/link di GPU Mali-G52 (misalnya batas/presisi uniform/sampler pada fragment shader OES `buildShaderProgram` baris 2124-2646 yang sangat kompleks). Jika `ensureOesProgram()` mengembalikan `false` (`oesProgram == 0`), `drawSingleLayer()` langsung `return` diam-diam di baris 3064 sebelum `glDrawArrays()` (baris 3486). Sementara itu, `drawGlFrame()` tetap membersihkan framebuffer (`glClearColor`), memanggil `EGL14.eglSwapBuffers()` (baris 2894), dan tetap melaporkan `Actual FPS: 30.3`, `Frame Process: 1.04 ms`, serta `Frame Render: 3.70 ms`. Selain itu, `shadersCompiled` yang dikirim native (`NativeGpuPreviewView.kt:1354, 1385`) dibaca `app.js:8498, 8608`, namun TIDAK dicetak di `buildDiagnosticReportText()` (`telemetryMonitor.js:441-525`).
C. Potensi Early-Return Sinkronisasi Viewport Native (`app.js:1094-1115, 1219, 2222-2224` vs `rendererEngine.js:2909-2930`):
   `_syncRuntimePreviewEngineState(true)` memanggil `syncNativePreviewViewport(true)` (baris 1219) saat `_nativeSceneOffloadActive` masih `false` (`app.js:140`), sehingga `visible` di baris 1104 bernilai `false`, menyimpan signature `"0.0000|0.0000|0.0000|0.0000|0"` (`app.js:1109-1113`), dan di native (`NativeGpuPreviewView.kt:992-999`) membuat `alpha = 0f` dan `visibility = GONE`. Kemudian di dalam `renderPreview()`, `this.renderer.renderFrame()` (baris 2218) memanggil `syncCanvasDimensions()` (`rendererEngine.js:4702`) yang mereset `this._previewLayoutDirty = false` (`rendererEngine.js:2930`) SEBELUM `syncNativePreviewViewport()` (baris 2223, dengan default `force = false`) dipanggil. Karena `_lastNativeViewportSig` sudah terisi dan `_previewLayoutDirty` sudah `false`, `syncNativePreviewViewport()` berpotensi langsung `return` di baris `app.js:1098` jika tidak ada pemanggilan paksa terpisah seperti saat `matchedRatioLabel` aktif (`app.js:6587-6591`).

================================================================
2. ROOT CAUSE AUDIO BERDASARKAN BUKTI KODE
================================================================
1. `MediaStorageHelper.importUri()` (`MediaStorageHelper.kt:132-172, 248-261`) saat mengimpor video (`BWI A.475.mp4`) hanya membaca lebar, tinggi, rotasi, dan durasi melalui `MediaMetadataRetriever`, tanpa mengecek `METADATA_KEY_HAS_AUDIO` maupun mendeteksi track audio melalui `MediaExtractor`. Field `hasAudio` tidak pernah diset pada JSON metadata hasil impor (`undefined`).
2. Di JavaScript, `AudioEngine.loadBuffer()` (`audioEngine.js:154-159`) secara sengaja langsung mengembalikan `null` untuk semua item dengan `mediaItem.type === 'video'` di Android agar tidak menarik file video ke JS heap. Akibatnya `pcmTracks` selalu `0`.
3. `AudioEngine.startPlayback()` (`audioEngine.js:883-956`) masuk ke cabang fallback `<audio>` HTTP 206 (`if (!origBuf)` baris 883) karena `mediaItem.hasAudio === false` (baris 885) tidak terpenuhi (`undefined`).
4. `_acquireStreamElement()` (`audioEngine.js:457-485`) mengarahkan `<audio>.src` ke `https://appassets.androidplatform.net/media/<fileName>`, yang dilayani oleh `MediaStorageHelper.interceptRequest()` -> `serveFileWithRange()` (`MediaStorageHelper.kt:509-516, 575-648, 680`) dengan status `200`/`206` dan Content-Type `video/mp4`.
5. Saat `<audio>` mencoba memuat/memutar URL tersebut, Chromium memicu event `error` dengan `el.error.code === 4` (`MEDIA_ERR_SRC_NOT_SUPPORTED`), yang ditangkap `st.onError` (`audioEngine.js:926-933`), menandai `st.ended = true`, dan menyimpan `MediaElement audio error code=4 (BWI A.475.mp4)`.
6. Karena `st.ended = true`, `AudioEngine.getDiagnostics(true)` (`audioEngine.js:1085-1099`) mendapati `liveStreams.length === 0` (`Active Tracks: 0`) dan mengembalikan `Playback Status: Idle (No Audio Track)`.
7. `NativeAudioProcessor.kt` (`1-38`) hanya dipakai untuk ekstraksi waveform, beat, VAD, dan DSP mixing export offline — belum ada jalur pemutaran audio preview real-time di Kotlin.
8. Penyebab `error code=4` pada `<audio>` mengarah pada dua kemungkinan yang hanya bisa dibedakan dengan inspeksi container `BWI A.475.mp4` (`MediaExtractor`): (a) file memang tidak memiliki audio track (video-only MP4/codec suara tak ada, namun tidak ditandai `hasAudio=false` saat impor), atau (b) stream audio di dalam MP4 memakai profil/codec yang ditolak oleh `<audio>` Chromium WebView (walaupun container `video/mp4` valid).

================================================================
3. FILE DAN NOMOR BARIS TERKAIT
================================================================
VIDEO & COMPOSITOR:
- `app/src/main/java/com/example/MainActivity.kt:473-560` (urutan View `gpuView` index 0 & `wv` index 1, `Color.parseColor("#0B0E14")`, `View.LAYER_TYPE_HARDWARE`)
- `app/src/main/java/com/example/MainActivity.kt:1480-1508` (`setNativePreviewConfig`, `updateNativePreviewViewport`, `renderNativePreviewScene`)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:213-239` (`OesSlot`, `updateTexImageSafe()`, `hasFrame`)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:241-591` (`VideoDecoderSlot`, `startCodecWithFallback`, `decodeLoop`, `releaseOutputBuffer` baris 550 & 554, `avgDecodeMs` baris 551-552, `droppedFrames` baris 558-559)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:752-765` (`init { isOpaque = true; visibility = View.GONE }`)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:941-1032` (`setEngineConfig`, `applyViewportRectOnUiThread`, `updateViewportRect`)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:1208-1227` (`renderScene`)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:1299-1387` (`getRuntimeMetrics`: hitung `textureCacheMb`, `uploadedTextures`, `shadersCompiled`)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:1615-1763` (`resolveMediaFile`, `syncDecoderPool`, `ensureVideoSlot`, `createOesSlotOnGlThread`, `setOnFrameAvailableListener`, `acquireOesSlot`)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:1816-2053` (`onSurfaceTextureAvailable`, `startGlThread`, `Choreographer` vsync, `initEglAndGl`, `ensureOesProgram`, `ensureTex2dProgram`)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:2124-2681` (`buildShaderProgram`, `compileShader`, silent return `0` tanpa error log)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:2761-2911` (`drawGlFrame`: `updateTexImageSafe`, `eglSwapBuffers` baris 2894, metrik FPS & process/render ms baris 2895-2910)
- `app/src/main/java/com/example/NativeGpuPreviewView.kt:2986-3081, 3339-3487` (`drawSingleLayer`: return baris 3004, 3005, 3064; `drawQuadWithUniforms`; `glDrawArrays` baris 3486)
- `app/src/main/java/com/example/VideoProxyWorker.kt:174-179, 209-213` (`setPlaybackActive` mem-pause proxy queue saat playback)
- `app/src/main/assets/www/js/app.js:140, 1094-1115, 1192-1235, 2155-2225, 2550, 6587-6591`
- `app/src/main/assets/www/js/engine/rendererEngine.js:839-915, 2909-2931, 4692-4711`
- `app/src/main/assets/www/css/studio.css:3825-3840`

AUDIO:
- `app/src/main/java/com/example/MediaStorageHelper.kt:132-172, 247-261` (impor video tanpa cek `hasAudio`/codec audio)
- `app/src/main/java/com/example/MediaStorageHelper.kt:504-516, 575-648, 680` (`interceptRequest`, `serveFileWithRange`, MIME `video/mp4`)
- `app/src/main/assets/www/js/engine/audioEngine.js:145-160` (`loadBuffer` mengembalikan `null` untuk `video` di Android)
- `app/src/main/assets/www/js/engine/audioEngine.js:457-581` (`_acquireStreamElement`, `_computeStreamClipParams`, `_startStreamingTrack`)
- `app/src/main/assets/www/js/engine/audioEngine.js:852-956` (`startPlayback`, cabang fallback `<audio>`, `st.onError` baris 926-933)
- `app/src/main/assets/www/js/engine/audioEngine.js:1085-1125` (`getDiagnostics`: `Idle (No Audio Track)` saat `totalTracks === 0`)
- `app/src/main/java/com/example/NativeAudioProcessor.kt:1-50` (khusus analisis/export offline, tidak dipakai preview playback)

METRIK DIAGNOSTIK:
- `app/src/main/assets/www/js/app.js:8402-8682` (`collectRealtimeSystemTelemetry`)
- `app/src/main/assets/www/js/utils/telemetryMonitor.js:441-525` (`buildDiagnosticReportText`)

================================================================
4. URUTAN ALIRAN DATA AKTUAL (PLAYBACK KLIP BWI A.475.mp4)
================================================================
A. Video Pipeline:
1. `app.js:2520-2643` (`play` -> `tick`) memanggil `setPreviewPlaybackActive(true)` (mem-pause `VideoProxyWorker`), `renderPreview()`, dan menyinkronkan playback video.
2. `app.js:2155-2210` memanggil `renderer.buildNativeGpuScene()`, lalu mengirim JSON scene ke `AndroidBridge.renderNativePreviewScene(payloadStr)` (`MainActivity.kt:1505` -> `NativeGpuPreviewView.renderScene()` baris 1208).
3. `sceneSyncRunnable` (`1923-1934`) di GL thread memanggil `syncDecoderPool()` (`1622`) -> `ensureVideoSlot()` (`1678`) -> `resolveMediaFile()` (`1615`, mengambil file MP4 asli di `mediaDir`) -> `acquireOesSlot()` (`1723`, membuat OES texture + `SurfaceTexture` + `Surface`).
4. `VideoDecoderSlot.start()` (`276`) menjalankan thread `MF-NatDec-...` -> `decodeLoop()` (`410`) -> `MediaExtractor` membaca H.264 1920x1080 -> `startCodecWithFallback()` (`342`) mengaktifkan `c2.mtk.avc.decoder` ke `oesSlot.surface`.
5. `decodeLoop()` memanggil `releaseOutputBuffer(outIdx, true)` (`550`), memicu `onFrameAvailable` (`1715`) -> `framePendingUpdate = true` -> `requestRenderOnGlThread()`.
6. `drawGlFrame()` (`2761`) memanggil `slot.updateTexImageSafe()` (`2786`, set `oesSlot.hasFrame = true`), membersihkan layar, memanggil `drawSingleLayer()` (`2872`), lalu `EGL14.eglSwapBuffers()` (`2894`).
7. Sementara itu di WebView, `rendererEngine.renderFrame()` (`4703-4710`) hanya menggambar `drawOverlay()`, `#previewCanvas` disembunyikan oleh CSS `mf-native-gpu-full`, dan `TextureView` berada di belakang `WebView` (`LAYER_TYPE_HARDWARE`).

B. Audio Pipeline:
1. `app.js:2559` memanggil `audioEngine.startPlayback(project, currentFrame, mediaMap)`.
2. `audioEngine.loadBuffer(mediaItem)` (`157`) melihat `mediaItem.type === 'video'` di Android lalu mengembalikan `null`.
3. `startPlayback()` (`883-956`) mengecek `mediaItem.hasAudio === false` (terlewati karena `undefined`), lalu membuat/mengambil `<audio>` via `_acquireStreamElement()` (`457`) dengan `el.src = https://appassets.androidplatform.net/media/<fileName>`.
4. Request ditangani `MediaStorageHelper.interceptRequest()` -> `serveFileWithRange()` (`575-648`) dengan MIME `video/mp4` dan HTTP `200`/`206`.
5. Chromium `<audio>` menolak media/codec dengan `error code=4`; `st.onError` (`926-933`) mengatur `st.ended = true` dan `_lastAudioError`.
6. `getDiagnostics(true)` (`1087-1099`) melaporkan `Active Tracks: 0` dan `Idle (No Audio Track)`.

================================================================
5. KONDISI YANG MENYEBABKAN FRAME TIDAK TAMPIL DI LAYAR
================================================================
Berdasarkan bukti kode, frame hasil decode gagal tampil ke pengguna apabila salah satu atau kombinasi kondisi berikut terjadi (yang semuanya lolos tanpa memicu error di metrik FPS/Decode saat ini):
1. `WebView` (`wv`, index 1) dengan `View.LAYER_TYPE_HARDWARE` dan warna awal `#0B0E14` tetap menutup/menggambar lapisan buram di atas `gpuView` (`TextureView`, index 0) meski `setBackgroundColor(Color.TRANSPARENT)` dipanggil (`MainActivity.kt:489-497, 559, 1489`).
2. `ensureOesProgram()` mengembalikan `false` (`oesProgram == 0`) sehingga `drawSingleLayer()` langsung `return` di `NativeGpuPreviewView.kt:3064` tanpa memanggil `glDrawArrays()`, sementara `drawGlFrame()` tetap melakukan `glClearColor` + `eglSwapBuffers` dan mencatat `Actual FPS: 30.3`.
3. `syncNativePreviewViewport(force=false)` (`app.js:2223`) mengalami early-return di baris `1098` karena `syncCanvasDimensions()` (`rendererEngine.js:2930`) lebih dulu mereset `_previewLayoutDirty = false` saat `_lastNativeViewportSig` masih menyimpan `"0.0000|0.0000|0.0000|0.0000|0"`, sehingga `NativeGpuPreviewView` tetap `alpha = 0f` atau berukuran/terklip tidak tampil (`NativeGpuPreviewView.kt:992-999`).

================================================================
6. SOLUSI MINIMAL YANG DIREKOMENDASIKAN (TUNGGU PERSETUJUAN USER)
================================================================
A. Tambah Instrumentasi & Perbaikan Minimal Video Preview (tanpa ubah arsitektur):
1. Pada `MainActivity.kt:497` & `1489`: gunakan `LAYER_TYPE_NONE` (atau reset layer type / paksa `invalidate()` & `setBackgroundColor(Color.TRANSPARENT)`) ketika Native Preview aktif agar `WebView` tidak menahan compositing layer `#0B0E14` buram di atas `TextureView`.
2. Pada `NativeGpuPreviewView.kt:2647-2681`: tangkap `GLES20.glGetShaderInfoLog` dan `GLES20.glGetProgramInfoLog`, log ke `NativeRuntimeLogStore.log("gpu", "error", ...)`, dan verifikasi status `shadersCompiled` + ekspos ke `buildDiagnosticReportText()` di `telemetryMonitor.js` (`Shader OES/2D`, `viewportRect`, `visibility`, `alpha`, `drawCallsCount`, `oesSlotHasFrame`).
3. Pada `app.js:1098` & `2195-2224`: jangan biarkan `_lastNativeViewportSig` berisi signature hidden awal menghalangi update ketika `_nativeSceneOffloadActive` baru berubah dari `false` ke `true` — panggil `syncNativePreviewViewport(true)` setiap kali `_nativeSceneOffloadActive` bertransisi `false -> true` atau bila signature sebelumnya memiliki `visible=0`.
4. Pada `NativeGpuPreviewView.kt:1380-1384` & `telemetryMonitor.js`: laporkan jumlah OES/Video textures aktif secara terpisah atau sertakan keterangannya agar tidak disalahartikan sebagai `0 tex`.

B. Perbaikan Minimal Audio Preview P0 (tetap di jalur P0 sebelum Native Audio Engine P1):
1. Pada `MediaStorageHelper.kt:132-172, 248-261`: deteksi jumlah dan MIME codec track audio menggunakan `MediaExtractor` saat `importUri()`, simpan `hasAudio` (`Boolean`) dan `audioCodec` ke JSON mediaItem.
2. Pada `audioEngine.js:883-956`: jika `mediaItem.hasAudio === false`, jangan membuat `<audio>` element maupun mencatat `error code=4` palsu (tampilkan status jujur bahwa klip tidak memiliki audio stream). Jika `hasAudio === true` tetapi `<audio>` tetap melempar `code=4` (codec tidak didukung Chromium `<audio>`), laporkan kode + `audioCodec` ke diagnostic log agar jelas penyebabnya.

================================================================
7. RISIKO REGRESI
================================================================
1. Mengubah `setLayerType` pada `WebView` (`MainActivity.kt:497`) dari `LAYER_TYPE_HARDWARE` ke `LAYER_TYPE_NONE` (default hardware-accelerated Android View tanpa offscreen FBO layer tambahan) berisiko sangat rendah terhadap UI WebView, namun perlu dicek agar animasi CSS / scroll timeline di RMX3710 tidak patah saat playback.
2. Memanggil `syncNativePreviewViewport(true)` saat transisi `_nativeSceneOffloadActive` hanya menyinkronkan koordinat `LayoutParams` ketika berubah; pastikan pengecekan `if (!force && sig === this._lastNativeViewportSig) return` tetap mencegah layout thrashing di UI thread.
3. Penambahan ekstraksi track audio pada `MediaStorageHelper.importUri()` menambah overhead < 5–15 ms sekali saat impor video; pastikan `MediaExtractor.release()` selalu berada di blok `finally` agar tidak bocor file descriptor.

================================================================
8. TEST CASE UNTUK VERIFIKASI DI realme RMX3710
================================================================
1. TC-RMX-01 (Isolasi Penyebab Blank Video — Verifikasi Log & Compositing):
   - Buka proyek dengan klip `BWI A.475.mp4` (1920x1080 H.264 30fps) di mode `native_gpu`.
   - Tekan Play, lalu export Diagnostic Report.
   - Harapan: Laporan menampilkan `Shaders Compiled: 2/2`, `DrawCalls > 0`, `OES HasFrame: true`, `NativeView: VISIBLE alpha=1.0 size=WxH`, dan video tampil jelas di bawah overlay kontrol WebView.
2. TC-RMX-02 (Uji Perpindahan Engine & Rasio):
   - Ganti mode `webview` <-> `native_gpu` dan import klip vertikal & horizontal (`autoMatchedRatio`).
   - Harapan: `TextureView` selalu terukur sesuai kanvas preview (tidak terjebak `0x0` atau `alpha=0`).
3. TC-RMX-03 (Verifikasi Audio `BWI A.475.mp4` & Klip Tanpa Audio vs Ber-Audio):
   - Uji 3 bahan: (a) `BWI A.475.mp4`, (b) MP4 H.264+AAC standar, (c) MP4 tanpa audio stream.
   - Harapan: MP4 tanpa audio tidak memicu `MediaElement error code=4`; `BWI A.475.mp4` terbaca akurat apakah memang tanpa track audio atau memakai codec audio tertentu, dan MP4 AAC memutar suara dengan status `Playing` (`Stream206=1`).
4. TC-RMX-04 (Non-Regresi UI & Export):
   - Pastikan overlay gizmo, teks, timeline scroll, serta hardware export (`DirectGlExportEngine`) tetap berjalan normal.

================================================================
9. BAGIAN YANG BELUM DAPAT DIPASTIKAN TANPA INSTRUMENTASI TAMBAHAN
================================================================
Tanpa log runtime tambahan dari perangkat `realme RMX3710` (atau akses ADB langsung), beberapa hal berikut belum dapat dibedakan secara final hanya dari pembacaan kode dan ringkasan metrik laporan saat ini:
1. Nilai aktual `shadersCompiled` pada runtime RMX3710 (karena `app.js:8498, 8608` mengirimnya ke UI ringkas `Shader X/2`, tetapi `telemetryMonitor.js:441-525` belum mencetaknya ke teks Diagnostic Report yang disalin).
2. Apakah `drawSingleLayer()` mencapai `glDrawArrays()` (`3486`) pada RMX3710 atau keluar di `3064` (`!ensureOesProgram()`), karena tidak ada counter `drawCalls` pada metrik diagnostik.
3. Status aktual `NativeGpuPreviewView` (`visibility`, `alpha`, `width x height`, `leftMargin/topMargin`) dan status layer `WebView` pada saat tombol Play ditekan di RMX3710.
4. Isi stream audio aktual di dalam file `BWI A.475.mp4` (apakah file tersebut memang tidak mempunyai track audio sama sekali atau mempunyai audio track dengan codec yang ditolak Chromium `<audio>` sehingga melempar `error code=4`).