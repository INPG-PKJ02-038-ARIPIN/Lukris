# Panduan Lengkap Fitur, Sub-Fitur Terkecil, Cara Pakai, & Status Tes / Bug — **Lukris Studio**

> **Cakupan Dokumen:** Seluruh fitur, panel, bottom sheet, tab, sub-tab, modal, HUD, kontrol terkecil (slider, toggle, tombol, dropdown, shortcut), cara pakai, serta status verifikasi tes & bug/limitasi nyata berdasarkan pembacaan langsung kode sumber dan hasil pengujian aktual di workspace.  
> **Tanggal Verifikasi:** 10 Desember 2026  
> **Status Kode:** Tidak ada perubahan kode aplikasi pada pembuatan dokumen ini; dokumen ini bersifat deskriptif & audit fungsional.

---

## Ringkasan Eksekutif Status Pengujian (Terverifikasi)

Sebelum masuk ke rincian per fitur, berikut hasil uji otomatis yang dijalankan langsung pada codebase saat ini:

| Suite Pengujian | Perintah Uji | Hasil Aktual | Kesimpulan Teknis |
|---|---|---|---|
| **Unit & Integration JS (`lukrisHome.test.mjs`)** | `node --test app/tests/lukrisHome.test.mjs` | **26 tes: 19 Lulus, 7 Gagal** | Sebagian kegagalan berasal dari assertion test lama yang belum diperbarui pasca-refactor (mis. jumlah palet tema menjadi 9, penghapusan engine switcher `webview`, perubahan wording UI). |
| **Pixabay Library JS (`pixabayLibrary.test.mjs`)** | `node --test app/tests/pixabayLibrary.test.mjs` | **3 tes: 3 Lulus, 0 Gagal** | Filter orientasi, pemisahan state Image/Video, dan tata letak UI Pixabay lulus 100%. |
| **Engine & Editor JS (`motionflow.test.mjs`)** | `node --test app/tests/motionflow.test.mjs` | **145 tes: 123 Lulus, 22 Gagal** | Mayoritas kegagalan berasal dari pengecekan string/file lama (mis. mencari `vendor/gsap/gsap.min.js` padahal `gsapEngine.js` memakai ESM `gsap-core.js` + `CustomEase.js`; DOM mock `document.createElement` pada tes 3D canvas; jumlah `ANIMATABLE_PROPS` yang bertambah karena fitur 3D). |
| **Total Node Test Runner** | `node --test app/tests/*.test.mjs` | **174 tes: 145 Lulus (83,3%), 29 Gagal** | Logika inti timeline, keyframe, easing, stabilizer, tracker, LUT, audio, Pixabay berjalan; 29 gagal perlu triase (rincian di Bagian E). |
| **Android Unit & Robolectric (`testDebugUnitTest`)** | `./gradlew :app:testDebugUnitTest` | **29 tes: 27 Lulus, 2 Gagal** | `ExampleUnitTest` & `TextureDecodeQueueTest` lulus penuh; 2 kelas Robolectric (`ExampleRobolectricTest`, `PixabayLibraryManagerTest`) gagal di environment offline karena `MavenArtifactFetcher` tidak dapat mengunduh runtime JAR Robolectric. Terdapat 1 warning kompilasi ringan di `TextureDecodeQueueTest.kt:442` (`Unnecessary non-null assertion !!`). |

---

# BAGIAN 1 — HOME / DASHBOARD (`index.html`)

## 1.1 Navigasi Utama (Sidebar Desktop, Mobile Drawer, & Mobile Bottom Nav)
- **Posisi:** Sisi kiri (`#lkSidebar`) pada layar lebar, drawer (`#lkMobileDrawer`) via `#btnMobileMenu`, dan bar bawah (`#lkMobileBottomNav`) di layar ponsel.
- **Fungsi:** Mengatur perpindahan halaman Home tanpa memuat engine video/GLES berat (`homeModule.js` terisolasi dari engine editor).
- **Sub-Fitur Terkecil:**
  1. `Home` (`data-nav="home"`): Ringkasan cepat, Quick Start, proyek terbaru (maks 8 kartu), ringkasan Library, Templates, dan AI Tools.
  2. `Projects` (`data-nav="projects"` + badge jumlah aktif): Daftar seluruh proyek aktif beserta filter dan pencarian.
  3. `Templates` (`data-nav="templates"`): Katalog template auto-edit siap pakai.
  4. `My Assets` (`data-nav="library"`): Penjelajah 8 kategori aset studio secara lazy-load.
  5. `AI Tools` (`data-nav="ai-tools"`): Katalog alat pintar/otomasi.
  6. `UI New` (`data-nav="ui-new"`): Halaman eksperimental *Physical UI* berbasis WebGPU (`PhysicalUiPage.js`).
  7. `Favorites` (`data-nav="favorites"`): Proyek yang ditandai bintang/favorit.
  8. `Trash` (`data-nav="trash"`): Proyek terhapus sementara dengan opsi Restore & Empty Trash.
  9. **Footer Sidebar:** `Profile` (`open-profile`), `Hak Cipta & Credit` (`data-nav="credits"`), `Settings` (`open-settings`), `Help & Support` (`open-help`), dan tombol collapse sidebar (`#btnToggleSidebarCollapse`, tersimpan ke `compactSidebar`).
- **Cara Pakai:** Ketuk menu mana saja; di ponsel tekan ikon garis tiga di kiri atas untuk membuka drawer, atau gunakan tombol bawah. Tekan Back Android akan kembali ke tab `Home` terlebih dahulu sebelum keluar aplikasi.
- **Status Tes & Bug:** Lulus isolasi modul & navigasi (`CreditsPage`, `PhysicalUiPage` lifecycle cleanup). Tidak ada bug navigasi; pada mode layar sangat sempit di desktop kecil, tooltip collapsed sidebar bergantung pada `title` HTML standar.

## 1.2 Top Header, Search Overlay, & Notifikasi (`TopHeader.js`)
- **Fungsi:** Akses cepat pencarian proyek, status notifikasi sesi, dan menu profil.
- **Sub-Fitur Terkecil:**
  1. `#btnMobileMenu`: Membuka drawer navigasi ponsel.
  2. `#btnToggleSearchOverlay` (Pintasan keyboard `/` atau `Ctrl+K` / `Cmd+K`): Membuka `#lkSearchOverlay` + fokus otomatis ke `#inpHeaderSearch`.
  3. `#inpHeaderSearch` + `#btnClearHeaderSearch`: Pencarian proyek real-time ter-debounce 150ms secara *in-place* (tanpa me-render ulang seluruh halaman).
  4. Dropdown Notifikasi + `#btnMarkAllNotifsRead`: Menandai semua notifikasi terbaca.
  5. Menu Avatar Profil: Pintasan ke Settings Account & Info Profil.
- **Cara Pakai:** Ketuk ikon kaca pembesar atau tekan `/`, ketik nama proyek; tekan `Esc` atau klik luar kotak untuk menutup overlay.
- **Status Tes & Bug:** Lulus tes (`TopHeader` mencegah clipping avatar). Pencarian khusus memfilter daftar proyek (`home`, `projects`, `favorites`, `trash`), bukan memfilter item di halaman `Library` atau `Templates`.

## 1.3 Manajemen Proyek, Import, & Sinkronisasi Folder `Documents/Lukris`
- **Posisi:** Halaman `Home`, `Projects`, `Favorites`, `Trash`, plus modal `#modalLkNewProject`, `#modalLkRename`, `#modalLkConfirmDelete`, `#modalLkFolder`, `#modalLkCoverPicker`.
- **Fungsi:** CRUD proyek lengkap (IndexedDB `MotionFlowDB` + sinkronisasi otomatis ke folder eksternal `Documents/Lukris` via Android SAF agar proyek bertahan saat uninstall/reinstall).
- **Sub-Fitur Terkecil:**
  1. **Quick Create & Media Import:**
     - `New Project` (`open-new-project`) / `Quick Video` (`quick-video`): Langsung membuat proyek Video (`1920x1080`, default 60 FPS) dan membuka `editor.html`.
     - `Quick Image` (`quick-image`, `1080x1350` 6s) & `Quick Canvas` (`quick-canvas`, `1920x1080` 15s).
     - `Import Media` (`quick-import`): Membuka Android Photo Picker / file picker; otomatis mendeteksi resolusi (ditrim genap maks 2560px) dan **Auto-FPS** video pertama (fallback 60 FPS), membuat proyek, lalu masuk Editor dengan parameter `&importMedia=1`.
     - `Import Project (.json)` (`import-project`): Mengimpor snapshot proyek JSON via `AndroidBridge.importProjectJson()` atau input file `#inpLkImportProjectJson`.
  2. **Kontrol Daftar Proyek (`ProjectList.js`):**
     - Toggle View: `Grid` (2 kolom ringkas di mobile) vs `List` (`data-view-mode`).
     - Sort Dropdown (`#selProjectSort`): Urut berdasarkan `updatedAt`, nama, dll.
     - Filter Tipe (`data-proj-filter`): `All`, `Video`, `Image`, `Canvas`.
     - Filter Favorit (`toggle-fav-filter`) & Reset Filter (`reset-project-filters`).
     - Empty Trash (`empty-trash`) dengan dialog konfirmasi ganda.
  3. **Menu Titik Tiga (`...`) Setiap Kartu Proyek:**
     - `Open`: Membuka editor (`editor.html?projectId=...`).
     - `Thumbnail / Cover`: Membuka `#modalLkCoverPicker` (pilih frame video dari perangkat lewat scrubber canvas `#cnvCoverVideoFrame`, upload gambar JPG/PNG/WEBP di-encode maks 512px JPEG 85%, atau reset ke logo Lukris).
     - `Rename`: Ubah nama proyek (`#modalLkRename`).
     - `Duplicate`: Duplikat proyek + metadata.
     - `Favorite / Unfavorite`: Toggle tanda bintang.
     - `Folder / Info`: Menampilkan jalur penyimpanan & tombol copy path.
     - `Move to Trash` / `Restore` / `Delete Permanently`.
  4. **Sinkronisasi `Documents/Lukris` (`#lkAutoFolderRecoveryModal` & banner):**
     - Otomatis mendeteksi folder `Documents/Lukris` bila aplikasi baru dipasang ulang, menawarkan dialog *"Pulihkan Project Lama"* 1 klik izin SAF (`requestLukrisFolderAccess`), dan tombol pindai ulang (`rescan-lukris-folder`).
- **Cara Pakai:** Ketuk ikon `+` atau `Import Media` untuk langsung mulai mengedit; ketuk `...` pada kartu proyek untuk mengganti cover atau menghapus.
- **Status Tes & Bug:**
  - Tes CRUD ProjectManager, Import JSON, dan deteksi media hilang lulus.
  - **Catatan Tes Gagal (#12, #21, #22):** `lukrisHome.test.mjs` gagal di #12 & #21 karena `homeModule` mengalami refactor alur direct-open (`createAndOpenProjectDirect`) dan dialog pemulihan folder `Documents/Lukris` otomatis, sementara assertion tes masih mengecek teks/tombol versi lama.
  - **Limitasi Teknis:** File proyek `.json` tersinkron ke `Documents/Lukris`, namun **media besar** (video/audio asli) tetap dirujuk via URI SAF perangkat (zero-duplication); jika pengguna memindahkan/menghapus file video asli di Galeri, proyek tetap terbuka tetapi muncul peringatan `Media Hilang` dan perlu tombol `Temukan File`.

## 1.4 Halaman `My Assets` (Library), `Templates`, `AI Tools`, `UI New`, & `Credits`
1. **My Assets / Library (`LibraryPage.js`, `AssetMetadataManager`):**
   - **8 Kategori Lazy-Load:** `Fonts` (4 sistem + font `.ttf` impor), `Text Animations` (35), `Video Effects` (16), `Transitions` (17), `Stickers` (12 ringkasan katalog), `Shapes` (4 primitif dasar), `Music` (menghitung audio impor di IndexedDB), `Sound Effects` (16).
   - **Cara Pakai:** Klik salah satu kartu kategori untuk memuat pratinjau item secara dinamis (`capcutCatalog.js`), lalu klik `Use` untuk membuat proyek baru dan masuk ke Editor.
   - **Status/Bug:** Berjalan ringan. *Catatan minor:* Kategori `Shapes` di `AssetMetadataManager` baru menampilkan 4 bentuk 2D dasar (belum mencantumkan 5 bentuk 3D primitif yang ada di Editor).

2. **Templates (`TemplatesPage.js`):**
   - **3 Preset Terverifikasi:** `Flash Beat Reels` (`9:16`, 15s, kategori Social Reels), `3D Photo Carousel` (`16:9`, 12s, kategori 3D Motion), `Vlog Travel Cut` (`16:9`, 24s, kategori Vlog & Travel).
   - **Cara Pakai:** Filter berdasarkan kategori (`All`, `Social Reels`, `3D Motion`, `Vlog & Travel`), klik `Use Template` -> otomatis membuat proyek baru & masuk Editor dengan parameter `&template=...` yang mengeksekusi `applyAutoEditTemplate`.
   - **Status/Bug:** Lulus, fungsional penuh.

3. **AI Tools (`AiToolsGrid` / `AiToolsPage.js` + `Dialogs.openAiTool`):**
   - **6 Kartu Alat:** `AI Background Remover`, `Auto Captions`, `Text to Speech`, `AI Image Generator`, `AI Video Generator`, `Voice Enhancement`.
   - **Cara Pakai:** Klik kartu alat di Home/AI Tools -> muncul modal deskripsi & tombol `Open in Studio`. Khusus `Text to Speech` tersedia kotak skrip + pilihan gaya (`Studio Natural`, `Deep Cinema`, `Warm Calm`, `Energetic Reel`) + tombol `Synthesize Audio` (memanggil native `AndroidBridge.synthesizeTts`).
   - **TEMUAN BUG / KETERBATASAN NYATA (VERIFIED di `Dialogs.js:600-634` & `app.js:581-587`):**
     - **Bug #1 — `AI Image Generator` & `AI Video Generator` adalah UI Placeholder (Dead-End Prompt):** Di modal `#modalLkAiTool`, muncul kolom textarea *"Creative Prompt"* (`#txtLkAiPrompt`), tetapi nilai teks prompt tersebut **tidak dibaca atau dikirim ke model AI / API gambar/video mana pun**. Menekan `Open in Studio` hanya membuat proyek kosong dan membuka sheet `Effects` (`sheetEffects`) biasa!
     - **Bug #2 — Routing `Voice Enhancement`:** Di `app.js:585`, parameter `?aiTool=voice_enhance` diarahkan ke `sheetAudioTools` tab `'voiceover'` (layar rekam mikrofon), bukan ke panel pembersih noise / EQ (yang sebenarnya berada di `sheetClipTools` -> tab `clean`/`dsp` ketika klip audio/video dipilih).

4. **UI New / Physical UI (`PhysicalUiPage.js` & `vendor/physical-ui/`):**
   - **Fungsi:** Showcase eksperimental antarmuka WebGPU shader fisik (terdapat file `.wgsl`: `field.wgsl`, `occlusion.wgsl`, `shade.wgsl` di `physical-ui/`).
   - **Status Tes:** Tes #26 (`lukrisHome.test.mjs`) **LULUS** (verifikasi integrasi sidebar & lifecycle cleanup saat berpindah halaman/keluar page). *Catatan:* Membutuhkan WebView/perangkat dengan dukungan WebGPU agar efek shader tampil penuh.

5. **Credits (`CreditsPage.js`):**
   - Menampilkan informasi hak cipta Lukris, lisensi open-source (OpenCV, ONNX Runtime / RVM / U-2-Netp / IS-Net, Three.js, GSAP, Noto Animated Emoji, Openverse, Pixabay, Google Fonts, dll.). Lulus tes.

## 1.5 Home Settings (`#modalLkSettings` — 7 Tab)
1. **General:** Default Resolution, Default FPS (30/60/90/120), Auto-Save interval, tombol Clear Asset Cache (`#btnGeneralClearCache`).
2. **Appearance:** Mode **Dark / Light** (`data-set-theme`) + **9 Palet Tema Studio** (`lime`/Neon Lime, `purple_night`, `crimson_edge`, `indigo_shadow`, `magenta_dream`, `royal_shadow`, `cyan_classic`, `emerald_black`, `sunlit_iron`/Forged Iron) + toggle `Compact Sidebar`. *(Catatan Tes #18 gagal karena test lama hanya mengharapkan 8 palet, sedangkan sekarang ada 9 dengan tambahan `sunlit_iron`!)*
3. **Performance:** Kontrol hardware acceleration / lazy thumbnails & preview quality. *(Catatan Tes #13 gagal karena pilihan engine `webview` telah dihapus dan dikonsolidasikan menjadi `native_gpu` sebagai standar tunggal).*
4. **Storage:** Statistik penyimpanan native (`getStorageStatsJson`), status koneksi folder `Documents/Lukris` (`#btnSettingsConnectLukrisFolder`, `#btnSettingsRescanLukrisFolder`), dan tombol bersihkan media tak terpakai (`#btnSettingsCleanupMedia`).
5. **Cache Management:** Membersihkan file temp & preview cache secara aman tanpa menghapus media proyek (`ProjectStorage.clearSafeTempCache()`). Lulus tes.
6. **Download Manager:** Antrean/daftar paket aset & font offline yang terpasang (`data-dl-toggle`).
7. **Account:** Edit Display Name (`#inpSettingsProfileName`), Role/Studio Title (`#inpSettingsProfileRole`), dan avatar inisial/warna.

---

# BAGIAN 2 — WORKSPACE EDITOR (`editor.html`)

## 2.1 Top Toolbar & Menu Hamburger
- **Sisi Kiri:**
  - `Home` (`#btnHome`): Simpan perubahan & kembali ke `index.html`.
  - Badge Autosave: Menampilkan status penyimpanan proyek (`Saved` / menyimpan).
  - Quick Rename Pill: Ketuk nama proyek di atas untuk mengganti nama langsung di editor.
- **Sisi Tengah/Kanan:**
  - `Spec Output`: Menampilkan ringkasan resolusi & FPS aktif.
  - Tombol Cepat `Track` (`#btnTopTrack`), `Export` (`#btnTopExport`).
  - **Hamburger Menu (Non-Bootstrap deterministic toggle):**
    - `Spec Output` & `Track`.
    - `Mode Preview 2D / 3D`: Beralih antara Viewport 2D/Kamera vs Mode 3D Scene Orbit.
    - `Kualitas Preview`: `Asli` (100% scale), `Bagus` (72% scale, hemat ~45%), `Rendah` (ringan ~75%).
    - `Settings`: Membuka `#modalSettings`.
    - `Motion Blur`: Switch cepat aktif/nonaktif motion blur proyek.
    - `Export`: Membuka `#modalExport`.
- **Status Tes & Bug:** Tes #115 (`motionflow.test.mjs`) gagal pada pencocokan string markup menu hamburger setelah perubahan struktur tombol, namun fungsi toggle & motion blur berjalan di `app.js`.

## 2.2 Preview Stage & HUD Mengambang (Canvas Area)
1. **Canvas Utama & Native GPU Preview (`NativeGpuPreviewView.kt` + WebGL/Three.js overlay):**
   - Mendukung gestur sentuh langsung di kanvas: drag pindah layer (X/Y), cubit 2 jari untuk skala (`worldSx`/`worldSy`), putar 2 jari, dan klik layer di kanvas untuk memilihnya.
2. **Task Queue HUD:** Indikator progres tugas latar belakang (ekstrak audio, pre-bake Remove BG, proxy video, stabilisasi OpenCV, auto-beats).
3. **Missing Media Banner:** Muncul otomatis jika ada file sumber yang hilang/dicabut izinnya -> tombol `Temukan File` memicu `#modalRelocateMediaResult`.
4. **Media Preview Overlay:** Muncul saat mengetuk thumbnail di `sheetMedia`, lengkap dengan seekbar, tombol Play/Pause, dan tombol `Tambah ke Timeline`.
5. **3D Viewport Toolbox HUD (`#hud3DViewport`):**
   - Mode Gizmo: `Move`, `Rotate`, `Scale`, `Cam Orbit`.
   - Axis Lock: `Free`, `X`, `Y`, `Z` (juga mengunci pan 2 jari di ruang 3D).
   - View Toggle: `Camera View` vs `Scene Orbit` (orbit bebas dengan sumbu lantai Merah/Biru & Origin `(0,0,0)` serta ikon kamera/frustum saat tidak playback).
   - Tombol Aksi 3D: `Belakang Cam` (snap pandangan ke belakang Render Cam), `Snap Cam` (samakan Render Cam ke sudut Scene View sekarang), `Auto-Rec` (otomatis rekam keyframe saat kamera digeser), `◆ Keyframe Cam`, `Smooth Path`, `+ Environment`, `Zoom Out / In` (zoom unbounded), `Reset Cam`, dan pintasan buka Inspector Kamera.
6. **Chroma Picker HUD (`#chromaPickerHud`):**
   - Muncul saat mode *Color Picker* Chroma Key diaktifkan; pengguna menggeser penanda bidik (*eyedropper crosshair*) langsung di atas video/gambar untuk menyampling warna rata-rata 5×5 pixel (*trimmed-mean* anti-noise kompresi) lewat `pickChromaSampleFromRgba`.
7. **Scene Tracking Loading & Quick HUD:**
   - Menampilkan reticle tanda **X** pada setiap titik fitur OpenCV di atas frame video, garis sudut **4-Titik Planar**, status progres tracking, serta tombol cepat `+ Teks`, `Panel`, `Tutup`.
8. **Fullview Overlay Bar & Split Resizer:**
   - Mode layar penuh dengan kontrol seekbar, Play/Pause, exit fullview ikon tunggal (auto-hide 2 detik).
   - **Split Resizer:** Garis pemisah horizontal yang dapat diseret naik/turun untuk mengatur proporsi tinggi area Preview vs area Timeline.

## 2.3 Transport Bar, Multi-Select, Copy Style, & Timeline Area
1. **Transport Kiri:**
   - `◆ Keyframe`: Tambah/hapus keyframe pada playhead untuk layer terpilih.
   - `Undo` / `Redo`: Riwayat perubahan proyek (`mutateProject`).
   - `Split Clip`: Memotong klip tepat di posisi playhead (mempertahankan `mediaOffset` & menyalin keyframe relevan).
   - `Del Left` / `Del Right`: Memangkas bagian kiri atau kanan klip terhadap playhead.
2. **Transport Tengah:** `Play / Pause` & Timecode presisi (`MM:SS:FF` sesuai FPS proyek: 24/30/60/90/120).
3. **Transport Kanan (`...` Menu & Kontrol Timeline):**
   - `Pilih Beberapa` (+ tombol `Selesai` saat aktif): Memilih multi-klip sekaligus untuk digeser, dihapus, atau digrupkan.
   - `Grup / Ungrup`: Menggabungkan beberapa layer menjadi 1 grup (syarat untuk simpan Preset Campuran).
   - `Copy Style`: Membuka `#modalCopyStyle` untuk menyalin gaya selektif dari klip sumber ke klip target sejenis (Text, Gambar, Video, Shape).
   - `Duplikat` & `Hapus`: Gandakan (dengan offset rapi) atau hapus layer terpilih.
   - `Select Left` / `Select Right`: Pilih semua klip di kiri/kanan playhead.
   - `Snap` (Magnet): Menempelkan ujung klip ke ujung klip lain, playhead, marker, atau beat marker saat digeser/trim.
   - `Ripple`: Mode Main Track magnetik (otomatis menutup celah kosong saat klip dihapus/digeser).
   - `Fullview`: Masuk mode pratinjau layar penuh.
4. **Timeline Track & Lane:**
   - Ruler waktu + Beat Markers (titik hentakan lagu) + Playhead merah/aksen + ketuk area kosong timeline untuk *seek* langsung.
   - Track Headers (ikon tipe track, lock/mute/solo sesuai tipe).
   - Video Track mendukung tombol langsung **Pisah Audio** untuk klip video bersuara.
   - Keyframe Bar: Menampilkan berlian keyframe pada track aktif (catatan: keyframe internal template animasi teks sengaja disembunyikan agar timeline tetap bersih).

## 2.4 Contextual Bottom Toolbar (11 Mode Kontekstual)
Toolbar gulir horizontal (`#mfBottomNav`) otomatis berubah sesuai layer yang sedang dipilih:
1. **Root (Tidak ada layer dipilih):** Media, Stok, Audio, Text, Stickers, Shapes/Add Layer, Effects, Filters, Ratio/Canvas, Templates, 3D Cam, Track.
2. **Video:** Split, Clip Tools (Speed/Stabilize/Audio/Transform), Adjust/Remove BG, Filters, Effects, Mask/Crop, Animation/Keyframe, Transitions, Track, Copy Style, Audio Extract, Delete.
3. **Image:** Clip Tools, Adjust/Remove BG, Filters, Effects, Mask/Crop, Animation/Keyframe, Transitions, Track, Copy Style, Delete.
4. **Text:** Edit Text (`sheetTextKeyframe`), Text Templates, Bubble, TTS/Caps, Animation Text (`sheetKeyframes`), Presets, Style/Copy, Effects, Mask, Track, Delete.
5. **Shape (2D & 3D Primitives):** Style (`sheetShapeStyle`), Animation, Transform/Clip Tools, Adjust, Effects, Mask, Track, Delete.
6. **Audio:** Volume/Fade/Speed/VoiceFX/Clean/DSP/Beat (`sheetClipTools`), Split, Keyframe, Duplicate, Delete.
7. **Adjustment FX:** Adjust/HSL, Filters, Effects, Mask, Keyframe, Split, Delete.
8. **Environment 3D:** Panel Environment (`sheetEnvironment`), Keyframe, Delete.
9. **Light 3D:** Panel Lampu 3D (`sheetLight3D`), 3D Cam, Keyframe, Delete.
10. **Model 3D (.glb/.gltf):** Panel Model 3D (`sheetModel3D`), Transform/Clip Tools, Animation, Effects, Light 3D, 3D Cam, Delete.
11. **Group:** Ungrup, Simpan Preset (`sheetPresets`), Transform, Keyframe, Duplicate, Delete.

---

# BAGIAN 3 — RINCIAN MENDALAM SETIAP BOTTOM SHEET & SUB-SUB-SUB KONTROL

## 3.1 `sheetMedia` — Pustaka Media Proyek
- **Fungsi:** Mengelola seluruh media (Video, Foto, GIF, Audio, Model 3D) milik proyek saat ini dengan sistem progres impor nyata & deteksi proxy/file hilang.
- **Cara Pakai:** Ketuk thumbnail untuk pratinjau cepat di stage; ketuk `+ Tambah` (atau `Replace` / `Overlay` sesuai mode) untuk memasukkan ke timeline.
- **Sub-Fitur Terkecil:**
  1. Header: Undo/Redo sheet (`[data-sheet-undo]`, `[data-sheet-redo]`).
  2. Filter Kategori: `All`, `Video`, `Photo`, `Audio`, `Model 3D` (`#mediaFilterBar`) + penghitung `#lblMediaCount`.
  3. Tombol Aksi: `Stok` (buka Pixabay), `Import` (buka Photo Picker/File Picker), `Bersihkan` (hapus media tak terpakai & flush cache RAM) + statistik `#lblStorageStats`.
  4. Kartu Item Media: Badge tipe & durasi, badge `PROXY` / `PROXY GAGAL`, overlay progres impor bertahap (`Importing...`, `Menyalin...`, `Antrean proxy...`, `Membuat proxy...`, `Gagal` beserta alasan error eksplisit), banner & tombol `Temukan File` jika `mediaMissing`.
- **Status Tes & Bug:** Tes Pixabay & error reporting proxy lulus (`pixabayLibrary.test.mjs`). Tes #25 di `lukrisHome.test.mjs` gagal karena penyesuaian assertion string progres stage terbaru.

## 3.2 `sheetStockMedia` — Stok Media Online (Pixabay)
- **Fungsi:** Mencari, memfilter orientasi, mengunduh ke penyimpanan offline aplikasi, dan menyisipkan foto & video bebas royalti dari Pixabay (`PixabayLibraryManager.kt` + `pixabayLibrary.js`).
- **Cara Pakai:** Ketik kata kunci (atau pilih tag cepat), atur dropdown orientasi di sebelah kanan tombol Cari, ketuk gambar/video untuk popup preview ~80% layar (`#modalPixabayPreview`), lalu tekan `Unduh` atau `Tambah`.
- **Sub-Fitur Terkecil:**
  1. Tab Utama: `Gambar`, `Video`, `Terdownload`.
  2. Bar Pencarian + Dropdown Orientasi (`Semua`, `Landscape`, `Portrait`, `Square`) — filter ketat client & server.
  3. Konfigurasi API Key (`PIXABAY_API_KEY` via `.env` / Secrets atau input modal jika belum terkonfigurasi).
  4. Popup Preview (`#modalPixabayPreview`): Badge tipe & orientasi, stage `<img>`/`<video controls autoplay loop>`, metadata resolusi/durasi/user, tombol `Close`, `Unduh`, `Tambah`.
- **Status Tes & Bug:** **3/3 Tes JS Pixabay LULUS.** `PixabayLibraryManagerTest.kt` gagal dijalankan di CI sandbox offline hanya karena unduhan JAR Robolectric terblokir jaringan; kompilasi Kotlin bersih. *Syarat pemakaian:* Memerlukan koneksi internet & `PIXABAY_API_KEY` yang valid agar API mengembalikan hasil.

## 3.3 `sheetAudioTools` — Hub Audio, Musik, SFX, & Voiceover
- **Fungsi:** Menyediakan seluruh sumber suara proyek — musik online gratis (Openverse), efek suara online & bawaan offline, perekam suara langsung, ekstrak audio video, dan deteksi ketukan otomatis.
- **Cara Pakai:** Pilih salah satu dari 4 tab utama (`Musik`, `Effect`, `Rekam`, `Upload dari Device`), pratinjau dengan tombol speaker, lalu tekan `+` atau `Download` untuk menaruh di track audio.
- **Sub-Fitur Terkecil per Tab:**
  1. **Tab `Musik`:**
     - Sub-tab `Musik Online`: Kolom cari, 7 Mood Chips (`Ambient`, `Cinematic`, `Lo-Fi`, `Electronic`, `Acoustic`, `Piano`, `Beat`), filter lisensi `CC0`, tombol `Muat Lebih Banyak`, fallback retry jika offline.
     - Sub-tab `Terdownload`: Sub-filter `Musik` vs `Effect` offline (URL `appassets` lokal tanpa jaringan).
  2. **Tab `Effect`:**
     - Sub-tab `Effect Online` (Openverse): Kolom cari, 7 Tag Chips (`Whoosh`, `Impact`, `Rain`, `UI Click`, `Explosion`, `Nature`, `Bell`), filter `CC0`, pintasan jumlah terunduh.
     - Sub-tab `SFX Bawaan (Offline)`: 16 file WAV bawaan dengan filter kategori (`All`, `Transition`, `UI / Pop`, `Impact`, `Retro`), marquee judul, tombol Play & `+`.
  3. **Tab `Rekam` (Voiceover):**
     - Tombol bulat besar REC/STOP (`#btnVoToggle`), timer `REC 00:xx`, perekam PCM **44.1kHz WAV Mono** langsung masuk timeline di posisi playhead (meminta izin runtime `RECORD_AUDIO`).
  4. **Tab `Upload dari Device`:**
     - `Upload dari Device` (MP3, WAV, M4A).
     - `Extract Audio`: Memisahkan track audio klip video terpilih ke lane audio tersendiri.
     - `Auto Beats` + Slider `Beat Sensitivity` (20%–95%) + `Clear` beat markers.
- **Status Tes & Bug:** Lulus tes (`Downloaded audio items with appassets URLs bypass network fetch`). Membutuhkan izin `RECORD_AUDIO` untuk Voiceover dan internet untuk pencarian Openverse pertama kali.

## 3.4 `sheetStickers` — Stiker Animasi, GIF, Statis, & Gambar Tangan
- **Fungsi:** Menambahkan stiker ke overlay timeline dari pustaka Google Noto Animated Emoji (WebP animasi), Openverse GIF, stiker vektor statis bawaan, serta akses ke kanvas gambar manual.
- **Cara Pakai:** Pilih tab sumber stiker, cari atau pilih kategori, ketuk tile untuk pratinjau animasi langsung (4 kolom per baris), tekan `+` untuk menyisipkan di playhead.
- **Sub-Fitur Terkecil:**
  1. Mode `Noto Emoji` (animasi WebP lokal/API `StickerLibraryManager.kt`, kategori otomatis diformat).
  2. Mode `GIF` (Openverse GIF pencarian + cache).
  3. Mode `Statis` (`STICKER_PACK` bawaan + pencarian + filter kategori + favorit bintang).
  4. Tombol pintar ke `Draw / Doodle` (`#modalDraw`) & `Cutout`.
- **Status Tes & Bug:** Lulus tes di `lukrisHome.test.mjs` (#24 Animated Stickers & WebP/GIF decode).

## 3.5 `sheetAddLayer` — Tambah Layer & Objek 2D/3D
- **Fungsi:** Pintu cepat menambah seluruh elemen grafis & dunia 3D ke timeline.
- **Sub-Fitur Terkecil (14 Tombol Grid):**
  - `Text`, `Rectangle`, `Circle`, `Ellipse`, `Line`, `Group`, `Adjustment FX`, `Environment 3D`, `Lampu 3D`, `Model .GLB`, `Kubus 3D`, `Bola 3D`, `Silinder 3D`, `Torus 3D`.
- **Cara Pakai:** Ketuk salah satu item untuk membuat layer di posisi playhead; khusus primitif 3D & lampu/model 3D otomatis mengaktifkan mode `Viewport 3D`.
- **Status Tes & Bug:** Stabil dan teruji.

## 3.6 `sheetKeyframes` — Animation & Beat Sync (GSAP Motion Engine)
- **Fungsi:** Mengatur animasi masuk/loop/keluar otomatis berbasis preset GSAP, animasi teks per unit, durasi preset, keyframe manual, dan sinkronisasi denyut irama musik (*Beat Sync*).
- **Cara Pakai:** Pilih layer, buka `Animation`, pilih tab `In` / `Loop` (`Combo`) / `Out`, pilih unit teks jika layer berupa Teks, ketuk kartu preset animasi, atau aktifkan *Beat Sync* bila proyek memiliki beat markers.
- **Sub-Fitur Terkecil:**
  1. **Tab Animasi:** `In` (Masuk), `Combo / Loop`, `Out` (Keluar).
  2. **Unit Animasi Teks (khusus layer Text):** `1 Kalimat`, `Per Huruf`, `Per Kata`, `Per Baris`, `Gelombang` (menggunakan `gsapEngine.js` split unit & LUT per-karakter).
  3. **Pintasan & Aksi Massal:** `Transisi Antar Klip` (lompat ke `sheetTransitions`), `Ke Semua` (terapkan ke semua klip sejenis).
  4. **Kontrol Durasi Sticky:** Slider durasi preset, kotak input angka presisi, dan tombol `-0.1s` / `+0.1s`.
  5. **Kartu Beat Sync:** Switch On/Off, 6 mode gerak (`Pulse`, `Pantul Y`, `Ayun`, `Kilau`, `Zoom`, `Combo`), slider `Intensity`, slider `Decay`, pilihan `Trigger Every` (1, 2, atau 4 beat).
  6. **Bagian Keyframe Manual:** Dropdown pemilih properti animasi (`x`, `y`, `z`, `scale`, `scaleX`, `scaleY`, `rotation`, `rotX`, `rotY`, `opacity`, `extrudeDepth`, `volume`, warna, dll.), tombol `+ / - Keyframe`, navigasi KF Sebelumnya/Berikutnya, salin/tempel KF, opsi Multi-KF batch & Ease Curve mini.
- **Status Tes & Bug:**
  - Fungsi animasi GSAP, Beat Sync, dan keyframe bekerja di runtime.
  - **Tes Gagal (#26, #70, #128, #134, #135 di `motionflow.test.mjs`):** Disebabkan oleh tes string lama (mencari `gsap.min.js` bukannya `gsap-core.js`, mengharapkan hanya 2 animatable props default bukannya skema 3D penuh, dan label lama *"1 Kalimat/1 Huruf"* sebelum ditambah *"Per Kata / Per Baris / Gelombang"*).

## 3.7 `sheetEaseCurve` — Editor Kurva Kecepatan Keyframe
- **Fungsi:** Mengatur percepatan dan perlambatan interpolasi antar keyframe menggunakan kurva Cubic Bezier maupun preset matematika.
- **Cara Pakai:** Pilih layer yang memiliki minimal 2 keyframe, buka `Ease Curva`, pilih segmen atau `Semua`, klik salah satu template kurva atau seret dua titik kontrol di grafik SVG.
- **Sub-Fitur Terkecil:**
  1. Selector Scope: `Semua Segmen` vs per segmen (`F0 → F30`) + tombol `Lompat KF`.
  2. Koleksi Collage Preset Kurva (2 kolom): `Linear`, `Ease In`, `Ease Out`, `Ease In Out`, `Smooth`, `Spring / Back`, `Anticipate`, `Hold`, plus preset kustom tambahan dan tombol `Simpan Custom` / `Reset`.
  3. **Grafik Bezier Interaktif SVG + Bola Animasi Live:** Drag handle `P1` dan `P2` langsung dengan jari; animasi bola pantul di samping menunjukkan kecepatan gerak real-time.
  4. **4 Input Angka Presisi:** `x1`, `y1`, `x2`, `y2` (mendukung *overshoot* nilai Y `-0.5` s.d. `1.5`).
- **Status Tes & Bug:** Tes #65 (`motionflow.test.mjs`) gagal karena mencari string preset `"smooth"` dengan format struktur array versi lama, padahal `getBezierForEasingMode` dan preset kurva sudah di-refactor.

## 3.8 `sheetTextKeyframe` — Edit Teks Lengkap (5 Tab + Sub-Drawer Warna + MS Word Align)
- **Fungsi:** Editor tipografi 2D & teks 3D ekstrusi lengkap untuk layer `text`.
- **Sub-Fitur Terkecil per Tab (5 Tab Utama):**
  1. **Tab 1: `Typography`:**
     - Input textarea teks multi-baris live.
     - Tombol `Animation Text` (pintasan langsung ke `sheetKeyframes`).
     - Formatting baris cepat: **Bold (`B`)**, **Italic (`I`)**, **Underline (`U`)**, **Quick Color Drawer Toggle**, **Case Transform (`Aa` Title / `AA` UPPER / `aa` lower)**, **4 Tombol Align Model Microsoft Word** (`Align Left` rata kiri ikon garis rata kiri, `Center` rata tengah, `Right` rata kanan, `Justify` rata kiri-kanan), dan Toggle `Outline`.
     - **Quick Color Drawer (`_textColorDrawerOpen`):** Sub-tab `Isi Teks` / `Outline` / `Bayangan` / `Glow`, Palet 50 Warna (`TEXT_COLOR_PALETTE_50`), Color Picker custom, kartu Gradasi Teks (2–stop gradient editor + sudut arah), Slider Ukuran, Ketebalan Outline, dan Opacity.
     - **Katalog Font Bundled & Kustom:** Pencarian nama font, **13 Filter Kategori Font**, tombol **`+.TTF`** (impor file `.ttf`/`.otf` lokal ke IndexedDB), grid preview huruf asli tiap font (lazy observer), kontrol `Size`, `Letter Spacing`, `Line Height`, `Fallback Font`, serta **Margin Teks (`Top`, `Right`, `Bottom`, `Left`)**.
  2. **Tab 2: `Appearance`:**
     - **Scope Bar:** Terapkan perubahan ke `Teks` saja, `Outline` saja, atau `Keduanya`.
     - **Warna & Gradasi:** 50 warna + Gradient Stops Editor (`_textGradStopByTarget`) + arah sudut.
     - **Shadow (`CAPCUT_SHADOW_PRESETS`):** Preset `Soft`, `Drop`, `Tegas`, `Panjang` + Slider `Opacity`, `Blur`, `Distance`, `Angle`, Color Picker.
     - **Glow (`TEXT_GLOW_PRESETS`):** Preset `Soft Halo`, `Neon`, `Hyper Glow` + Slider `Intensity`, `Radius`, Color Picker.
     - **Teks 3D Nyata Berpencahayaan (Three.js Extrusion):** Switch `Aktifkan Teks 3D`, Slider `Kedalaman Extrude` (+ tombol ◆ Keyframe `extrudeDepth`), Preset Material PBR (`Metal`, `Kaca / Glass`, `Matte`, `Plastik Gloss`, `Emas`, `Neon Emissive`), Slider `Metalness`, `Roughness`, `Bevel`, `Emissive Glow`, `Cast Shadow`, `Receive Shadow`.
  3. **Tab 3: `Template`:** Katalog template teks bergaya lengkap + pencarian + filter kategori (langsung terapkan atau sisipkan + spawn shape animasi bawaan template).
  4. **Tab 4: `Transform`:** Kontrol angka & slider `Pos X/Y/Z`, `Scale`, `Rotation`, `Tilt X/Y`, `Opacity`, tombol keyframe per properti.
  5. **Tab 5: `Effect`:** Akses cepat teks FX, lengkung (`Curve`), outline/glow & preset efek teks.
- **Cara Pakai:** Ketuk layer teks -> pilih `Edit Text` -> ubah teks, pilih tombol align ala Microsoft Word di bawah textarea, lalu geser tab `Appearance` untuk memberi gradasi atau mengaktifkan Teks 3D solid dengan material Metal/Glass/Matte.
- **Status Tes & Bug:**
  - Fitur Align 4 tombol (model Microsoft Word) dan Teks 3D Extrude berfungsi.
  - **Catatan Tes Gagal (#82, #84, #106, #121 di `motionflow.test.mjs`):** Assertion tes lama masih mencari string label UI lama (`"Pilih Warna (Hue)"` yang kini diganti `Quick Color Drawer` 50 warna, serta logika bypass Native GPU saat objek 3D ekstrusi aktif yang kini ditangani `SharedThreeWorld`).

## 3.9 `sheetTextTemplates`, `sheetBubble`, `sheetTtsCaps`, & `sheetPresets`
1. **`sheetTextTemplates`:** Katalog template teks penuh + kolom cari + kategori + tombol pintas `Draw`. Jika ada layer teks terpilih -> menimpa gaya (*apply*), jika tidak -> menyisipkan teks baru (*insert*).
2. **`sheetBubble`:** Switch `Text Bubble / Label Pill`, Background Color Picker, slider `Bg Opacity` (10%–100%), `Radius` (0–48), `Pad` (4–48), `Border Width` (0–16), `Border Color`.
3. **`sheetTtsCaps`:**
   - **Text-to-Speech:** Pilih gaya suara (`Natural Voice`, `Deep Narrator`, `Energetic High`, `Fast Commentary`, `Calm Story`) -> `Generate Voice` (memanggil native Android TTS -> menghasilkan WAV clip langsung ke timeline di playhead).
   - **Batch Captions Shortcut:** Membuka `#modalCaptions`.
4. **`sheetPresets` (Preset Saya):**
   - **Simpan Preset:** Menyimpan 1 layer terpilih ATAU **Grup** multi-layer (beserta seluruh keyframe, gaya, teks, efek, audio, dan media) ke penyimpanan lokal dengan nama kustom. Jika user memilih banyak item belum digrup, muncul tombol 1-klik `Jadikan Grup`.
   - **Pakai Ulang & Kelola:** Pencarian + 7 filter kategori (`Semua`, `Teks`, `Campuran`, `Media`, `Shape`, `Stiker`, `Audio`), tombol `Sisipkan` (tambah ke timeline di playhead), tombol `Gaya` (khusus preset teks tunggal untuk menempelkan gaya saja ke teks terpilih), `Rename`, dan `Hapus` (konfirmasi 2-tap).
- **Status Tes & Bug:** Seluruh sheet ini berjalan normal tanpa bug kritis tercatat.

## 3.10 `sheetClipTools` — Kontrol Klip Video, Gambar, & Audio
### A. Saat Layer **Audio** Dipilih (7 Tab Horizontal):
1. **`Volume`:** Slider Volume (`0%`–`200%`) + `Apply to All Audio` + Keyframe volume.
2. **`Fade`:** Slider `Fade In (s)` & `Fade Out (s)`.
3. **`Voice FX`:** Preset karakter suara DSP (`Normal`, `Chipmunk`, `Deep Bass`, `Robot`, `Telephone`, `Echo Hall`, dll.).
4. **`Speed`:** Slider kecepatan (`0.25x`–`4.0x`), switch **`Preserve Pitch (WSOLA)`** agar nada suara tidak cempreng/melambat saat speed diubah, dan switch **`Reverse Clip`**.
5. **`Clean`:** Noise Reduction / Voice Cleaner & De-reverb.
6. **`DSP`:** Pitch Shift (semitone), Parametric EQ (Bass / Mid / Treble), Compressor / Loudness.
7. **`Beat`:** Deteksi Auto Beat + slider `Beat Sensitivity` + hapus marker.

### B. Saat Layer **Video / Image** Dipilih (3 Tab):
1. **Tab `Klip & Audio` (atau `Info & 3D` untuk Gambar):**
   - **Video Stabilizer (OpenCV + Fallback Kotlin — khusus Video):**
     - 3 Preset sekali klik (`Minimum Cut` crop ~5%, `Recommended` seimbang ~11%, `Most Stable` gimbal lock ~16%).
     - Slider `Strength` (kekuatan kompensasi guncangan), Slider `Smoothing` (radius penghalusan trajectory kamera), Switch `Auto Crop` (zoom otomatis agar tepi hitam rotasi/translasi tidak terlihat), Switch `Rolling Shutter Fix` (koreksi distorsi miring 8-band scanline).
     - Tombol `Analisis & Stabilkan` (berjalan di resolusi **proxy**, menyimpan `rawMotions` & matriks koreksi di layer sehingga bisa diubah preset/strength-nya seketika tanpa analisis ulang & sinkron preview-export GLES), tombol `Batal`, `Toggle Aktif/Nonaktif`, dan `Hapus Stabilizer`.
   - **Speed Curve Editor (khusus Video):**
     - Preset kecepatan kurva (`Normal`, `Montage`, `Hero`, `Bullet`, `Jump Cut`, `Flash In`, `Flash Out`), grafik kurva titik kontrol speed yang bisa diketuk/edit per titik (`selectedSpeedPtIdx`), `Preserve Pitch`, `Reverse`.
   - **Kartu 3D Extrude & PBR** + **Kartu Motion Blur Per-Layer**.
2. **Tab `Color Grading`:** Sub-tab `Adjust/HSL`, `Filters`, `Chroma`, `Effects` terintegrasi.
3. **Tab `Transform`:**
   - Tombol Cepat: `Fit Canvas`, `Flip H`, `Flip V`, `-90°`, `+90°`, Lock `Rasio W/H`, `Reset`.
   - Input & Slider Presisi + Keyframe: `Pos X`, `Pos Y`, `Pos Z`, `Scale X`, `Scale Y` (+ uniform lock), `Scale Z`, `Rotation`, `Tilt X`, `Tilt Y`, `Opacity`, `Anchor X`, `Anchor Y`.
- **Status Tes & Bug:**
  - OpenCV Video Stabilizer (`OpenCvVisionEngine.kt` + `NativeVideoAnalyzer.kt` + `NativeGpuPreviewView.kt` + `DirectGlExportEngine.kt`), WSOLA Audio DSP, dan Transform 3D bekerja dan lulus unit test stabilizer/engine terkait.
  - **Catatan Limitasi Nyata:** Analisis OpenCV bergantung pada ketersediaan native library `.so` OpenCV untuk ABI perangkat/JVM; jika dijalankan di JVM test biasa tanpa `.so`, sistem otomatis turun ke `NativeVisionAlgorithms` Kotlin fallback (tetap berfungsi, sedikit lebih lambat dari native C++).

## 3.11 `sheetShapeStyle` — Bentuk 2D & Primitif 3D PBR
- **Fungsi:** Mengubah geometri, dimensi, warna, dan material 3D layer `shape`.
- **Sub-Fitur Terkecil:**
  - Dropdown `Shape Type` (9 pilihan): 4 bentuk 2D (`Rectangle`, `Circle`, `Ellipse`, `Line`) & 5 primitif 3D (`Kubus 3D`, `Bola 3D`, `Silinder 3D`, `Kerucut 3D`, `Torus 3D`).
  - Input Angka: `Width` (10–2000), `Height` (4–2000), `Fill Color`, `Stroke Color`, `Stroke Width` (0–40), `Corner Radius` (0–200).
  - `3D Extrude & Material PBR Card`: Ketebalan ekstrusi (`extrudeDepth` keyframeable) + pilihan tekstur (`Metal`, `Glass`, `Matte`, `Plastic`, `Gold`, `Neon`), `Metalness`, `Roughness`, `Bevel`, `Emissive`, `Cast Shadow`, `Receive Shadow`.
  - `Motion Blur Card`: Toggle & shutter angle per layer.
- **Status Tes & Bug:** Berfungsi penuh di Three.js compositor; primitif 3D otomatis menyalakan `viewport3D`.

## 3.12 `sheetAdjust` — Color Grading, HSL, & Remove Background (Video & Gambar)
> **Jawaban atas pertanyaan "Bisa remove bg video dan gambar?": YA, KEDUANYA BISA.** Lukris mendukung penghapusan latar belakang baik untuk **Foto/Gambar** maupun **Video** lewat 3 jalur: (1) AI Matting On-Device (`Auto`), (2) GPU GLES Chroma Key (`Color Picker`), dan (3) Penghapusan Manual (`Brush Cutout`).

### Sub-Tab 1: `Adjust / HSL`
1. **Aksi Cepat:** `Copy Style`, `Paste Style`, `Apply to All`, `Reset`.
2. **Auto Color Match (Video & Image):** Tombol `Match Timeline` (mencocokkan kecerahan, kontras, & white balance klip terhadap palet rata-rata klip timeline lain), tampilan swatch `Timeline Avg ← Clip Raw`, Switch On/Off, Slider `Match Strength` (0–100%).
3. **Blend Mode & Reverse:** Dropdown (`Normal`, `Add`, `Screen`, `Multiply`) + Switch `Reverse Clip` (untuk video).
4. **HSL Selective Color (8 Channel Warna):** Pilih dot warna (Merah, Oranye, Kuning, Hijau, Cyan, Biru, Ungu, Magenta) -> 3 Slider (`Hue`, `Sat`, `Lum` rentang -100 s.d. +100).
5. **14 Slider Grading GPU + Motion Blur Card:**
   - `Brightness` (-0.8 s.d. +0.8), `Contrast` (0.2 s.d. 2.2), `Saturation` (0 s.d. 2.2), `Exposure` (-1 s.d. +1), `Highlights` (-0.6 s.d. +0.6), `Shadows` (-0.6 s.d. +0.6), `Temp` (-0.8 s.d. +0.8), `Tint` (-0.8 s.d. +0.8), `Fade` (0–80%), `Sharpen` (0–1), `AI Super Res` (0–100%), `GPU Blur` (0–10), `Vignette` (0–100%), `Film Grain` (0–100%).

### Sub-Tab 2: `Remove BG` (Video & Gambar)
1. **3 Mode Utama (`[data-rbg-mode]`):** `Off` | `Auto` | `Color Picker`.
2. **Jika Mode `Auto` (AI Segmentation On-Device — `OnnxBgRemovalEngine.kt` + ML Kit + OpenCV):**
   - **6 Pilihan Model AI Matting (`#fxAutoBgModel`):**
     1. `Auto Pintar (Rekomendasi)`: Otomatis memilih RVM untuk video jika terunduh, U2Netp/ISNet/ML Kit sesuai media.
     2. `RVM Video (rvm_mobilenetv3_fp32.onnx, ~14.3 MB)`: *Robust Video Matting* dengan state temporal rekuren `r1..r4` khusus **video manusia anti-flicker**.
     3. `U-2-Netp Lite (u2netp.onnx, ~4.7 MB)`: Ringan & cepat untuk **foto, produk, dan objek umum** (320×320).
     4. `IS-Net HD (isnet-general-use.onnx, ~176 MB)`: Presisi tinggi **rambut, bulu & objek detail** (1024×1024).
     5. `Subject ML Kit (Bawaan)`: Segmentasi subjek bawaan Google ML Kit (tanpa download manual ONNX).
     6. `OpenCV Offline (Fallback)`: Algoritma `Imgproc.grabCut` + morfologi *close* + Gaussian blur pada resolusi 192px (sepenuhnya offline tanpa model ONNX).
   - **Manajer Model Lokal (`_buildAiBgModelManagerHtml`):** Tombol Download, Progres bar unduhan ke `filesDir/ai_models` (hanya bobot `.onnx` murni), status terpasang (ukuran MB), dan tombol Hapus model untuk hemat storage.
   - **Pre-bake Video (`#btnAutoBgPrebake` + progress bar):** Menghitung masker alpha seluruh frame video di muka & menyimpannya sebagai cache matte agar playback preview maupun export MP4 sangat mulus tanpa patah-patah.
   - **Re-analyze (`#btnAutoBgRefresh`):** Analisis ulang frame saat ini.
   - **Slider Penyempurnaan Matte:** `Threshold` (8%–92%), `Feather` (0%–95%), `Despill` (0%–100%), Switch `Invert Foreground / Background`.
3. **Jika Mode `Color Picker` (GPU GLES Chroma Key Real-time):**
   - Tombol `Pick Color from Preview` (membuka HUD Bidik `#chromaPickerHud`), 5 Swatch cepat (`#00D13B`, `#0055FF`, `#00C2FF`, `#0A0A0A`, `#F5F5F5`) + Color Picker, Slider `Tolerance / Similarity`, `Intensity`, `Edge Softness / Smoothness`, `Spill Suppression`.
4. **Custom Cutout & Alpha Stroke (Bawah Panel):**
   - Tombol `Brush Cutout` (membuka `#modalDraw` dalam mode hapus/restore alpha manual khusus Video & Gambar).
   - Slider `Subject Outline` (0–100) + `Stroke Color` untuk memberi garis tepi stiker mengelilingi subjek terpotong.
- **Status Tes & Bug / Limitasi:**
  - *Model ONNX (`RVM`, `U-2-Netp`, `IS-Net`)* tidak dibundel di dalam APK awal agar ukuran APK tetap kecil -> **harus diunduh sekali** lewat Manajer Model di dalam panel (memerlukan internet saat download pertama). Jika offline tanpa download, app otomatis fallback ke **ML Kit / OpenCV GrabCut**, yang akurasinya untuk rambut/objek rumit lebih rendah dibanding IS-Net/RVM.
  - Untuk klip video berdurasi panjang dengan mode `Auto`, disarankan klik **`Pre-bake Video`** sebelum playback cepat/export agar tidak terjadi bottleneck inferensi per-frame di CPU/GPU mobile.

## 3.13 `sheetFilters`, `sheetEffects`, `sheetMask`, & `sheetRatio`
1. **`sheetFilters`:** Preset filter warna bergaya (thumbnail landscape live shader) + **3D LUT (`.cube`) GPU Color Grading** (preset LUT bawaan + tombol `Import .cube` file kustom + slider `LUT Intensity` 0–100%). Jika tidak ada klip terpilih, memilih filter/LUT otomatis membuat **Adjustment FX Layer** baru di timeline!
2. **`sheetEffects`:** Katalog VFX shader GPU (`VIDEO_EFFECT_PRESETS`: glitch, blur, chromatic, bloom, VHS, dll.) dengan dukungan **Multi-Layer Stacked VFX** (hingga 16 pass FBO ping-pong di Native GPU), filter kategori, tombol favorit, slider `Intensity` & `Speed`.
3. **`sheetMask` (Mask, Crop, PIP, & Transisi Cepat):**
   - **Shortcut Transisi Antar Klip:** Jika klip menempel dengan klip lain, langsung muncul grid preview & pemilih transisi.
   - **Crop Frame Bounds:** 4 slider `Left`, `Right`, `Top`, `Bottom` (0%–45%) + `Reset Crop`.
   - **PIP & Split Screen Layouts:** Tombol preset tata letak Picture-in-Picture & Split Screen.
   - **Mask Shape:** Grid preset bentuk (`None`, `Circle`, `Rectangle`, `Heart`, `Star`, `Linear Split`, `Filmstrip`, dll.), Switch `Invert`, Slider `Rotate` (-180°–180°), `Feather` (0–0.25), `Width` (10%–120%), `Height` (10%–120%), `Center X` & `Center Y` (-0.5–0.5).
4. **`sheetRatio` (Aspect Ratio & Canvas):**
   - **7 Rasio Kanvas:** `9:16` (1080×1920), `16:9` (1920×1080), `1:1` (1080×1080), `4:5` (1080×1350), `3:4` (1080×1440), `4:3` (1440×1080), `2.35:1` (1920×816).
   - **Canvas Background:** 3 mode (`Color` 6 swatch + picker, `Gradient` 6 gradien preset, `Blur BG` slider level 1–5).
   - **Auto Reframe:** Tombol `Smart Fit` (otomatis mengisi bingkai) & `Dynamic Track` (menggeser framing mengikuti pergerakan subjek).
- **Status Tes & Bug:** Seluruh modul LUT, Mask, Crop, & Multi-VFX lulus unit test engine (`lutParser`, `timelineEngine`, `rendererEngine`).

## 3.14 Ekosistem 3D Studio Lengkap (`sheetCamera`, `sheetEnvironment`, `sheetLight3D`, `sheetModel3D`)
1. **`sheetCamera` (Kamera 3D & Rig):**
   - Switch `WebGL 3D Camera`, `Auto-Rec Motion`, `Motion Blur`.
   - Mode Viewport: `Camera View` vs `Scene Orbit`, tombol `Belakang Cam`, `Snap Render Cam ke View`, `Axis Lock` (`Free`/`X`/`Y`/`Z`).
   - Input presisi: `Cam X/Y/Z`, `Rot X/Y/Z (°)`, `Zoom` (unbounded > 0).
   - Keyframe rig kamera: `Key @ F..` / `Hapus Key`, `Smooth Path`, `Reset`, dan **Camera Motion Keyframe Presets** (`CAMERA_MOTION_PRESETS`).
2. **`sheetEnvironment` (Partikel 3D & Dunia 3D Global):**
   - **9 Preset Partikel/Celestial (`ENVIRONMENT_PRESETS`):** Salju, Hujan, Debu/Bokeh, Kilau Cahaya, Bintang, Awan, Bulan, Matahari, Bola 3D.
   - **Kontrol Partikel:** Tombol `Tambah Baru`, `Acak Posisi`, Pola gerak `Terarah (Arah & Gravitasi)` vs `Bebas`, Pewarnaan `2 Warna Pilihan` (Color 1 & 2) vs `Warna Acak` (`Acak Warna`), **12 Slider** (`Jumlah Aktif` 1–220, `Kecepatan` 0–900, `Arah Horizontal` -180°–180°, `Arah Vertikal` -90°–90°, `Gravitasi` -350–500, `Angin Samping` -300–300, `Turbulensi` 0–180, `Luas Area 3D` 30–300%, `Kerapatan` 25–300%, `Ukuran Min` 4–360px, `Ukuran Max` 6–420px, `Opasitas` 10–100%), Switch `Additive Glow` & Switch `Ikuti Ruang Kamera 3D`.
   - **Kartu Dunia 3D Global (Skybox, Fog, Floor):**
     - **Skybox (7 Preset `SKYBOX_PRESETS`):** Tanpa Langit, Studio Soft, Senja, Cosmos, Cyber Grid, Aurora, Langit Siang.
     - **Ambient Light:** Warna & Intensitas cahaya lingkungan.
     - **Depth Fog:** Mode `Off` / `Linear` / `Exp2`, Color Picker kabut, `Near` & `Far` / `Density`.
     - **Lantai Reflektif:** Switch Lantai 3D + Kekuatan Refleksi/Roughness + Switch `Grid Studio`.
3. **`sheetLight3D` (Pencahayaan Studio 3D):**
   - **3 Tipe Lampu:** `Spotlight` (lampu sorot dengan sudut kerucut & target), `Point Light` (lampu titik segala arah), `Directional Sun` (cahaya matahari sejajar).
   - **Kontrol Keyframeable (masing-masing punya tombol berlian ◆):** `Warna`, `Intensitas` (0–5.0), `Sudut Sorot` (5°–85°, Spot), `Softness / Penumbra` (0–100%, Spot), `Jarak Jangkauan` (200–9000 px, Spot/Point), `Posisi X/Y/Z`, `Target Arah Sorot X/Y/Z` (Spot/Directional).
   - Switch `Cast Shadow` & tombol `+ Lampu Baru`.
4. **`sheetModel3D` (Import Model `.glb` / `.gltf`):**
   - Tombol `Import File Model 3D (.glb/.gltf)` via picker tanpa menggandakan file asli (`gltfLoader3D.js`).
   - Info Statistik: Jumlah mesh, jumlah vertex, dan jumlah klip animasi tertanam.
   - Kontrol: Slider `Skala Model 3D` (0.1x–5.0x), override `Material / Tekstur Model` (`Asli Model` atau preset PBR `Metal`/`Glass`/`Matte`/dll.), Switch `Cast Shadow` & `Receive Shadow`.
   - **Animasi Kerangka (Skeletal/GLTF — muncul jika model punya animasi):** Pilih klip animasi, Switch `Loop`, Slider `Speed` (0–3x), Slider `Waktu Animasi Keyframe` + tombol ◆ `Keyframe` (`animTime`).
- **Status Tes & Bug:**
  - `SharedThreeWorld` (`threeWorldEngine.js` + `gltfLoader3D.js`) dan bundling lokal `vendor/three/three.module.js` berfungsi penuh.
  - **Catatan Tes Gagal (#114, #120, #121 di `motionflow.test.mjs`):** Tes 114 & 120 error `Cannot read properties of undefined (reading 'createElement')` karena tes Node.js tidak mem-mock objek `document` sebelum memanggil utilitas DOM Three.js, bukan bug di aplikasi Android/WebView-nya.

## 3.15 `sheetTracker` — Auto Motion Tracking (OpenCV Multi-Point & Planar 4-Titik)
- **Fungsi:** Melacak pergerakan fitur objek di video dan menempelkan layer teks, stiker, gambar, atau bentuk mengikuti posisi, rotasi, skala, hingga distorsi perspektif 4 sudutnya.
- **Sub-Fitur Terkecil (3 Tab Mode):**
  1. **Tab `Titik X` (OpenCV Multi-Point Feature Tracking):**
     - Deteksi otomatis titik fitur berkontras (*Shi-Tomasi `goodFeaturesToTrack`*) dengan penanda silang **X** di preview kanvas.
     - Pilih 1 atau banyak titik **X** sekaligus (atau tambah titik manual di kanvas).
     - Arah pelacakan: `Maju` (*Forward*), `Mundur` (*Backward*), atau `Dua Arah` (*Bidirectional* dengan pemeriksaan konsistensi Forward-Backward Lucas-Kanade).
     - Menginterpolasi translasi, rotasi, skala, serta opsi permukaan perspektif dari kumpulan titik X; data hasil tersimpan di cache layer agar tidak dianalisis ulang saat playback/export.
  2. **Tab `Planar 4-Titik` (OpenCV Homography + GLES Perspective Pin):**
     - Pengguna memposisikan 4 sudut area planar (TL, TR, BR, BL) pada bidang objek (mis. layar HP, papan reklame, tembok miring).
     - Backend `OpenCvVisionEngine.kt` melacak awan fitur padat di dalam area + `RANSAC findHomography` + `Core.perspectiveTransform` -> menempelkan teks/stiker/gambar dengan **distorsi perspektif nyata** di Native GLES Preview & Direct GL Export!
  3. **Tab `Manual (+)` (Color-Lock, 3D Tilt, True Depth Z):**
     - Pelacakan patch presisi dengan tanda `+`, tanda tangan warna HSV (`extractColorSignature` agar tidak meleset di pola berulang seperti pagar/garis), estimasi kemiringan 3D & kedalaman Z.
- **Cara Pakai:** Pilih layer yang ingin ditempel (atau pilih video target), buka `Track`, pilih mode (`Titik X` / `Planar 4-Titik` / `Manual`), arahkan titik di preview, tekan `Mulai Track`, lalu pilih layer target yang akan ditempelkan ke hasil tracking.
- **Status Tes & Bug:** `trackerEngine.js` + `OpenCvVisionEngine.kt` + `NativeGpuPreviewView.kt` terintegrasi penuh (analisis di resolusi proxy, render via GLES 4-corner homography / transform). Tidak ada regresi pada suite stabilizer/tracker.

---

# BAGIAN 4 — MODAL EDITOR LANJUTAN

## 4.1 `#modalCaptions` — Batch Captions, Dikte Suara, VAD, & `.SRT`
- **Fungsi:** Membuat subtitle massal berurutan pada layer teks secara otomatis atau dari naskah/file.
- **Sub-Fitur Terkecil:**
  1. `Dikte Suara` (`#btnLiveSpeechCaption`): Memanggil Android `SpeechRecognizer` real-time + indikator RMS mikrofon (`#lblSpeechRms`) yang mengetikkan ucapan langsung ke kotak naskah.
  2. `Deteksi VAD` (`#btnVadAutoCaptions`): Menganalisis segmen suara (*Voice Activity Detection*) dari audio timeline untuk memecah slot waktu dialog otomatis.
  3. `Auto Beat` (`#btnAutoBeatCaptions`): Menyelaraskan baris lirik/teks mengikuti beat marker musik.
  4. `Load .SRT` (`#inpSrtFile`): Impor file `.srt`, `.vtt`, atau `.txt`.
  5. Konfigurasi: `Sec / Plain Line` (0.5–10 detik) + 6 `Caption Style` (`Minimal Caption`, `Subtitle Bar`, `Karaoke Highlight`, `Vlog Diary`, `Neon Sign`, `News Bulletin`).
- **Status Tes & Bug:** Membutuhkan izin `RECORD_AUDIO` untuk `Dikte Suara`; pada beberapa perangkat tanpa layanan Google Speech offline, `SpeechRecognizer` membutuhkan koneksi internet.

## 4.2 `#modalDraw` — Doodle Draw & Cutout Brush
- **Fungsi:** Berfungsi ganda: (1) menggambar bebas (*Doodle*) menjadi layer overlay PNG transparan, dan (2) mengedit alpha *Cutout Brush* untuk menghapus/mengembalikan bagian background gambar/frame secara manual.
- **Sub-Fitur Terkecil:** 5 Warna Kuas Cepat (`#A3FF12`, `#FFFFFF`, `#FFEB3B`, `#FF4081`, `#69F0AE`) + Color Picker, Slider `Size` (2–52px), Toggle `Eraser / Cut Alpha` (atau *Restore* saat mode Cutout), `Undo Stroke`, `Reset`, Kanvas gambar responsif `#drawPadCanvas`.

## 4.3 `#modalSettings` — Pengaturan Editor, Telemetry Realtime, & All Logs (4 Tab)
1. **Tab `Proyek`:** Edit `Project Name`, `Aspect / Resolution` (9 preset), `Master Timeline FPS` (30/60/90/120), `Canvas Background` color picker, Switch `Magnetic Main Track (Ripple)`, `Auto-Match Color Palette on New Media`, `Motion Blur`, Toggle `Dark / Light`, dan **9 Kartu Palet Tema Studio** (sinkron dengan Home).
2. **Tab `Kualitas Preview`:** 3 Kartu Kualitas (`Asli` 100%, `Bagus` 72%, `Rendah`), status **Native GPU GLES Active** (MediaCodec Hardware + OpenGL ES 2.0), Switch `Prioritaskan GPU Hardware`, Dropdown `Proxy Video HD Otomatis` (`Auto ≥3 Item` / `Selalu Proxy` / `Matikan Asli`), tombol `Clear Cache`.
3. **Tab `GPU · CPU · RAM` (Diagnostik Realtime P0):**
   - Header: Model Perangkat + Status Thermal badge (`Thermal: N/A` jika OS tidak mendukung).
   - Action Bar: `Copy Debug Logs` & `Export Diagnostic Report`.
   - **5 Kartu Metrik Interaktif (bisa diketuk untuk membuka Log Kategori & Saran Optimasi):**
     1. *Video & GPU:* FPS, Drop frames, GPU Renderer & Util, Process/Render ms, Decode ms, Sumber Codec/Res/FPS, Decoder HW/SW/Aktif, Proxy Status, Frame Budget.
     2. *CPU Utilization:* % CPU, Jumlah Core, sumber pembacaan OS (`/proc/stat` atau Process CPU; menampilkan `N/A` jika dibatasi SELinux Android).
     3. *RAM & Memory Pressure:* Total/Free RAM, App PSS & Java Heap, Native Heap, Texture Cache + tombol cepat `Bersihkan Cache`.
     4. *Audio Preview & Sync:* Buffer State, A/V Drift & Dropout, Track Aktif (PCM / 206), Sample Rate / Latency.
     5. *Thermal & Throttling:* Suhu Baterai, OS Thermal Status, Thermal Headroom, Throttling Status, Daftar sensor suhu sysfs.
   - **Grafik Realtime Multi-Series (`#cnvMonitorSparkline`):** Sparkline 5 garis (FPS, Frame, CPU, RAM, Temp) + Daftar `Riwayat Error & Warning`.
4. **Tab `All Logs`:** Agregasi log native & JS dengan filter 11 kategori (`Semua Log`, `Notifikasi`, `Import Media`, `Lifecycle`, `Task Queue`, `Storage / IDB`, `GPU / Preview`, `Video Proxy`, `Audio / Speech`, `WebView Console`, `Error & Warn`) + tombol `Refresh` & `Clear`.
- **Status Tes & Bug:** Tes #117 (`motionflow.test.mjs`) gagal karena mengharapkan 8 palet tema (padahal sudah ditambah `sunlit_iron` menjadi 9).

## 4.4 `#modalExport` — Export Video MP4 (Native Direct GLES / Fallback WebGL)
- **Sub-Fitur Terkecil:**
  - Hero Cover Thumbnail + tombol `Ubah` (buka Cover Picker), Input Nama File (`LUKRIS_Export.mp4`), Estimasi dimensi/FPS/durasi & ukuran file MP4 (`~MB`).
  - **3 Slider Terpadu dengan Ticks:**
    1. `Resolution`: `480p`, `720p`, `1080p`, `2K/4K`.
    2. `Frame Rate`: `24`, `30`, `60`, `90`, `120 FPS`.
    3. `Code Rate (Bitrate)`: `Low`, `Rec.`, `High` (18 Mbps), `Ultra`.
  - Switch `Audio Track (AAC Stereo)` & `Smart Trim Empty Tail`.
  - Pemilih Lokasi Folder Export (`Movies/LUKRIS STUDIO` default atau folder SAF pilihan via `Pilih Folder...` / `Reset`).
  - Pane Progres: Thumbnail berdenyut, %, spec pill, ETA waktu tersisa, progress bar, tombol `Cancel Export`.
  - Pane Selesai (`Ready to Share`): Tombol `Play Video`, `Save As...`, `Share`.
- **Status Tes & Bug:** Export 120 FPS, estimasi size, Direct GLES sync teruji; *catatan performa:* ekspor 2K/4K 120 FPS atau klip dengan *Auto Remove BG* tanpa `Pre-bake Video` sangat bergantung pada kemampuan hardware encoder & termal perangkat.

## 4.5 Modal Utilitas Lain (`#modalCoverPicker`, `#modalRelocateMediaResult`, `#modalCopyStyle`, `#modalPixabayPreview`)
- **`#modalCoverPicker`:** 2 Tab (`Frame Video` dengan canvas scrubber presisi per-frame dari video timeline/file perangkat + tombol `Pakai Frame Ini`, dan `Upload Perangkat`), plus tombol `Reset Default`.
- **`#modalRelocateMediaResult`:** Menampilkan perbandingan kartu *File Asli di Project* vs *File yang Dipilih*, badge tingkat kecocokan nama/ukuran/durasi, alasan perbedaan, tombol `Pilih File Lain` & `Hubungkan Kembali` (tanpa menggandakan file ke internal).
- **`#modalCopyStyle`:** Bar rute `Sumber → Tujuan`, Switch `Pilih Semua Grup Style`, checklist grup properti gaya yang bisa dicentang/lepas secara selektif (Transform, Adjust/HSL, Filter, Effects, Mask/Crop, Typography/Appearance, dll.), tombol `Terapkan Style`.
- **`#modalPixabayPreview`:** Sudah dirinci pada bagian `sheetStockMedia` (3.2).

---

# BAGIAN 5 — DAFTAR RINGKAS BUG NYATA, KETERBATASAN, & ANALISIS 31 TES GAGAL

Agar tidak ada kebingungan antara **bug asli di aplikasi**, **keterbatasan wajar fitur**, dan **test usang yang gagal saat dijalankan**, berikut klasifikasi pastinya:

### A. Bug / Celah Fungsional Nyata yang Ditemukan di Aplikasi
1. **`AI Image Generator` & `AI Video Generator` di Home (`Dialogs.js:600-634`, `app.js:581-587`):**
   - **Gejala:** Kartu di halaman Home / `AI Tools` menampilkan input *Creative Prompt*, tetapi setelah menekan `Open in Studio`, prompt tidak disimpan maupun diproses oleh mesin AI generatif gambar/video mana pun; pengguna hanya diarahkan ke `sheetEffects` biasa pada proyek kosong.
   - **Dampak:** Fitur AI Image & Video Generator di Home belum terhubung ke backend generatif.
2. **Routing `Voice Enhancement` dari Home (`app.js:585`):**
   - **Gejala:** Menekan `Open in Studio` pada alat `Voice Enhancement` mengirim `?aiTool=voice_enhance`, yang membuka tab `Rekam Voiceover` di `sheetAudioTools`, padahal fitur pembersih noise & EQ vokal berada di `sheetClipTools` (membutuhkan klip audio/video terpilih).
3. **Warning Kode Kotlin Minor (`TextureDecodeQueueTest.kt:442`):**
   - **Gejala:** Compiler Kotlin mencatat warning `Unnecessary non-null assertion (!!) on a non-null receiver`. Tidak memengaruhi runtime aplikasi utama, hanya kebersihan kode test.

### B. Keterbatasan Teknis & Ketergantungan Fitur (Bukan Crash, Namun Perlu Diketahui)
1. **Remove BG Otomatis (`Auto`):** Model ONNX (`RVM Video` ~14.3 MB, `U-2-Netp Lite` ~4.7 MB, `IS-Net HD` ~176 MB) **tidak dibundel** dalam installer awal; pengguna wajib mengunduhnya 1 kali dari menu `Model AI Matting`. Tanpa unduhan/internet, sistem memakai **ML Kit Subject** atau **OpenCV GrabCut 192px** (kualitas potongan tepi rambut lebih kasar). Untuk video panjang, wajib jalankan **`Pre-bake Video`** agar playback tetap mulus.
2. **Media Asli vs Relocate (`mediaMissing`):** Karena aplikasi menerapkan kebijakan *zero-duplication* (menyimpan referensi URI SAF, bukan mengopi file video raksasa ke folder privat), memindahkan/menghapus file sumber di Galeri akan memicu status *Media Hilang* yang perlu ditautkan ulang lewat `Temukan File`.
3. **Stok Media Pixabay:** Memerlukan koneksi internet & `PIXABAY_API_KEY` aktif pada build/environment.
4. **Hardware Telemetry OS (`CPU %` & `Thermal`):** Pada perangkat Android terbaru dengan pembatasan akses `/proc/stat` atau vendor tanpa PowerManager thermal API, panel Diagnostik secara jujur menampilkan `N/A` / `Unsupported` (sesuai desain transparansi data nyata, bukan bug).

### C. Klasifikasi 31 Kegagalan Tes Saat Ini (29 Node JS + 2 Gradle Robolectric)
1. **2 Tes Gradle Gagal (`ExampleRobolectricTest`, `PixabayLibraryManagerTest`):**
   - **Penyebab:** Sandbox container build bersifat **offline**, sehingga `MavenArtifactFetcher.java:129` melempar `IOException` saat Robolectric mencoba mengunduh JAR Android runtime dari Maven Central. Kode Kotlin-nya sendiri lolos kompilasi tanpa error.
2. **7 Tes Gagal di `app/tests/lukrisHome.test.mjs` (#8, #12, #13, #18, #21, #22, #25):**
   - **Penyebab:** *Assertion test usang* akibat evolusi fitur yang sah — antara lain: jumlah tema bertambah dari **8 → 9** (`sunlit_iron`), mode `webview` player dihapus dan disatukan ke `native_gpu`, `New Project` dibuat langsung buka editor (`createAndOpenProjectDirect`), serta perubahan teks banner & stage progres proxy.
3. **22 Tes Gagal di `app/tests/motionflow.test.mjs` (#25, #26, #65, #70, #82, #84, #95, #97, #98, #101, #106, #108, #114, #115, #116, #117, #120, #121, #126, #128, #134, #135):**
   - **Penyebab Mayoritas (#134, #117, #70, #82, #65, #26, #135, #115, #116, #121, #128, dll.):** Tes regresi lama berbasis pencarian string teks/markup persis pada HTML/JS (`vendor/gsap/gsap.min.js` padahal kode produksi beralih ke ESM `vendor/gsap/gsap-core.js`, `Pilih Warna (Hue)` diganti `Quick Color Drawer`, animasi teks ditambah unit `Per Kata`/`Per Baris`/`Gelombang`, daftar palet tema menjadi 9, dll.).
   - **Penyebab Environment Tes (#114, #120):** Memanggil helper render kanvas 3D di Node.js tanpa mock `global.document` sehingga melempar `TypeError: Cannot read properties of undefined (reading 'createElement')`.
   - **Kesimpulan Pengujian:** Tidak ditemukan crash logika inti pada engine renderer, timeline, stabilizer, tracking, audio DSP, maupun Pixabay — namun file test suite (`lukrisHome.test.mjs` dan `motionflow.test.mjs`) perlu disinkronkan ulang agar sesuai dengan UI & arsitektur versi terbaru.
