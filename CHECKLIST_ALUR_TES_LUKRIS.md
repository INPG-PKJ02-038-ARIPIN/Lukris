# Checklist Alur Tes Semua Fitur — **Lukris Studio**

> **Tujuan:** Panduan eksekusi QA (*Quality Assurance*) langkah demi langkah (*end-to-end flow*) untuk menguji setiap fitur, sub-grup, sub-sub-grup, hingga kontrol terkecil di **Lukris Studio**.  
> **Referensi Pendamping:** Lihat `/PANDUAN_DAN_STATUS_FITUR_LUKRIS.md` untuk detail teknis fungsi, cara pakai, dan status pengujian saat ini.

### Legenda Pengisian Checklist
- `[ ]` **Belum dites**
- `[x]` **Lulus** (berfungsi sesuai ekspektasi tanpa crash/glitch)
- `[!]` **Gagal / Ditemukan Bug** (catat di kolom catatan / bagian temuan)
- `[-]` **Skip / Prasyarat Tidak Tersedia** (mis. offline saat tes API Pixabay/Openverse, atau perangkat tidak mendukung WebGPU)

---

## BAGIAN 0 — PRA-SYARAT & SMOKE TEST OTOMATIS

### 0.1 Automated Unit & Integration Tests (Terminal / CI)
- [ ] Jalankan `node --test app/tests/pixabayLibrary.test.mjs` → pastikan **3/3 lulus**.
- [ ] Jalankan `node --test app/tests/lukrisHome.test.mjs` → catat hasil (baseline saat ini: **19/26 lulus**, 7 gagal akibat assertion refactor UI).
- [ ] Jalankan `node --test app/tests/motionflow.test.mjs` → catat hasil (baseline saat ini: **123/145 lulus**, 22 gagal akibat assertion lama & mock DOM).
- [ ] Jalankan `./gradlew :app:testDebugUnitTest` → pastikan `ExampleUnitTest` & `TextureDecodeQueueTest` lulus (catatan: Robolectric butuh koneksi Maven jika cache Gradle belum terisi).

### 0.2 Persiapan Perangkat Uji (Android Emulator / Device Fisik)
- [ ] Siapkan minimal 1 video portrait, 1 video landscape (ber-audio & berguncang untuk tes stabilizer), 2 foto/gambar (1 objek dengan background kontras/green screen, 1 foto manusia), 1 file musik `.mp3`/`.wav`, 1 file `.ttf`, 1 file `.cube` LUT, 1 file `.srt`, dan 1 file `.glb`/`.gltf`.
- [ ] Pastikan koneksi internet aktif saat mengetes Pixabay, Openverse, dan unduhan model ONNX; siapkan mode Airplane/Offline untuk tes fallback.

---

## BAGIAN 1 — ALUR TES HOME / DASHBOARD (`index.html`)

### 1.1 Navigasi, Drawer, & Tombol Back Android
- [ ] **Launch awal:** Buka aplikasi → pastikan mendarat di halaman `Home` (bukan langsung masuk Editor kosong dan tidak ada proyek dummy seed).
- [ ] **Sidebar & Mobile Drawer:** Ketuk ikon menu (`#btnMobileMenu`) di ponsel atau klik setiap tab di `#lkSidebar` (`Home`, `Projects`, `Templates`, `My Assets`, `AI Tools`, `UI New`, `Favorites`, `Trash`) → pastikan halaman berganti mulus.
- [ ] **Compact Sidebar (Desktop/Tablet):** Klik `#btnToggleSidebarCollapse` → sidebar menciut, tutup & buka ulang app → status tetap tersimpan.
- [ ] **Footer Sidebar:** Buka `Profile`, `Hak Cipta & Credit`, `Settings`, dan `Help & Support` → semua membuka halaman/modal yang sesuai.
- [ ] **Tombol Back Android:** Dari tab selain `Home` (mis. `Templates`) tekan tombol Back sistem → kembali ke `Home` dulu sebelum keluar aplikasi; jika ada modal/drawer terbuka → Back menutup modal/drawer dulu.

### 1.2 Top Header, Search Overlay, & Notifikasi
- [ ] **Buka Search Overlay:** Ketuk `#btnToggleSearchOverlay` (atau tekan `/` / `Ctrl+K` di keyboard) → `#lkSearchOverlay` muncul dan kursor otomatis fokus di `#inpHeaderSearch`.
- [ ] **Pencarian In-Place:** Ketik sebagian nama proyek → daftar proyek tersaring dalam ~150ms tanpa kedipan full-page reload.
- [ ] **Hapus & Tutup Search:** Klik `#btnClearHeaderSearch` → daftar kembali penuh; tekan `Esc` atau ketuk luar kotak → overlay tertutup.
- [ ] **Notifikasi & Avatar:** Buka lonceng notifikasi → klik `Mark all read` (`#btnMarkAllNotifsRead`) → badge angka nol; klik avatar profil → menu profil muncul tanpa terpotong di layar sempit.

### 1.3 CRUD Proyek, Quick Create, Import, & Cover Picker
- [ ] **Quick Video / Image / Canvas:** Klik `New Project` / `Quick Video`, `Quick Image`, dan `Quick Canvas` → masing-masing langsung membuat proyek dengan resolusi & tipe sesuai preset lalu membuka `editor.html`.
- [ ] **Quick Import Media:** Klik `Import Media` → pilih video dari galeri → cek proyek terbuat otomatis dengan rasio dan **FPS otomatis mengikuti FPS video pertama** (fallback 60 FPS) → Editor terbuka & sheet Media tampil.
- [ ] **Grid vs List, Sort, & Filter:** Pada halaman `Home`/`Projects`, uji toggle `Grid` (2 kolom) ↔ `List`, ubah `#selProjectSort`, uji filter `All` / `Video` / `Image` / `Canvas`, dan toggle `Favorites Only`.
- [ ] **Menu Titik Tiga (`...`) pada Kartu Proyek:**
  - [ ] `Open` → membuka proyek di Editor.
  - [ ] `Rename` → ubah nama via `#modalLkRename` → nama terbarui di daftar.
  - [ ] `Duplicate` → proyek terduplikasi dengan semua layer utuh.
  - [ ] `Favorite` → proyek muncul di halaman `Favorites`; klik lagi → hilang dari `Favorites`.
  - [ ] `Thumbnail / Cover` → tab `Frame Video` (geser slider frame + `Pakai Frame Ini`), tab `Upload Perangkat` (pilih JPG/PNG), & tombol `Reset Default`.
  - [ ] `Folder / Info` → modal info path tampil & tombol Copy Path menyalin teks.
  - [ ] `Move to Trash` → proyek pindah ke `Trash`; di `Trash` uji `Restore` (kembali ke `Projects`), lalu `Move to Trash` lagi → `Delete Permanently` / `Empty Trash`.
- [ ] **Import Project JSON:** Ekspor/simpan proyek ke `.json` lalu impor lewat tombol `Import Project` → proyek muncul kembali dengan timeline lengkap.

### 1.4 Sinkronisasi Folder `Documents/Lukris` & Pemulihan
- [ ] **Grant Izin Folder:** Tekan `Hubungkan Folder` (`connect-lukris-folder`) → pilih `Documents/Lukris` di Android SAF picker → toast sukses muncul & status di Settings → `Storage` berubah menjadi terhubung.
- [ ] **Re-scan Manual:** Tekan `rescan-lukris-folder` → memindai proyek eksternal tanpa menduplikasi proyek yang sudah ada.
- [ ] **Simulasi Reinstall / Restore:** Hapus data lokal / gunakan folder yang berisi `.json` proyek lama → buka app → dialog `#lkAutoFolderRecoveryModal` (*Pulihkan Project Lama*) muncul → beri izin 1x → daftar proyek lama pulih otomatis.

### 1.5 Halaman `My Assets`, `Templates`, `AI Tools`, `UI New`, & `Credits`
- [ ] **`My Assets` (8 Kategori):** Buka satu per satu (`Fonts`, `Text Animations`, `Video Effects`, `Transitions`, `Stickers`, `Shapes`, `Music`, `Sound Effects`) → pratinjau termuat lazy-load; klik `Use` pada salah satu → membuat proyek baru & masuk Editor.
- [ ] **`Templates`:** Filter kategori (`All`, `Social Reels`, `3D Motion`, `Vlog & Travel`) → pilih `Flash Beat Reels`, `3D Photo Carousel`, atau `Vlog Travel Cut` → masuk Editor & template otomatis terpasang di timeline.
- [ ] **`AI Tools`:**
  - [ ] `AI Background Remover` → klik `Open in Studio` → Editor terbuka & langsung masuk `sheetAdjust` tab `Remove BG`.
  - [ ] `Auto Captions` → klik `Open in Studio` → Editor terbuka & `#modalCaptions` tampil.
  - [ ] `Text to Speech` → isi skrip & gaya suara → `Synthesize Audio` menghasilkan audio voiceover; klik `Open in Studio` → masuk tab `Rekam` Audio Tools.
  - [ ] **[!] Known Issue Watch (`AI Image` & `AI Video`):** Catat bahwa prompt di modal saat ini tidak menghasilkan gambar/video AI dan hanya membuka `sheetEffects` biasa.
  - [ ] **[!] Known Issue Watch (`Voice Enhancement`):** Catat bahwa `Open in Studio` saat ini membuka `sheetAudioTools` tab `voiceover`, bukan tab `Clean`/`DSP` di `sheetClipTools`.
- [ ] **`UI New` (Physical UI):** Buka tab `UI New` → cek render demo WebGPU (jika didukung perangkat) → pindah ke tab `Home` lalu kembali lagi → pastikan tidak ada kebocoran memori/lag (cleanup berjalan).
- [ ] **`Credits`:** Buka halaman `Hak Cipta & Credit` → seluruh atribusi library & API tampil rapi.

### 1.6 Home Settings (`#modalLkSettings` — 7 Tab)
- [ ] **General:** Ubah Default Resolution, Default FPS (`30`/`60`/`90`/`120`), Auto-Save, & klik `Clear Asset Cache`.
- [ ] **Appearance:** Uji switch **Dark ↔ Light**, pilih kesemua **9 Palet Tema Studio** (termasuk `Neon Lime` s.d. `Forged Iron`), & toggle `Compact Sidebar`.
- [ ] **Performance:** Ubah opsi lazy thumbnails / hardware acceleration → simpan & cek persistensi setelah refresh.
- [ ] **Storage:** Cek statistik penyimpanan, status folder `Documents/Lukris`, & tekan `Cleanup Unused Media`.
- [ ] **Cache Management:** Klik `Clear Safe Cache` → cache temp terhapus **tanpa** menghapus proyek atau media aktif.
- [ ] **Download Manager:** Uji toggle daftar item offline (`data-dl-toggle`).
- [ ] **Account:** Ubah Display Name & Role → klik `Save Profile` → header & sidebar langsung menampilkan nama/inisial baru.

---

## BAGIAN 2 — ALUR TES WORKSPACE EDITOR, STAGE, & TIMELINE

### 2.1 Top Toolbar & Menu Hamburger
- [ ] **Quick Rename:** Ketuk nama proyek di top toolbar → ganti nama → autosave badge berubah menyimpan lalu tersimpan.
- [ ] **Hamburger Menu:** Ketuk ikon menu → pastikan terbuka/tertutup deterministik → uji setiap tombol: `Spec Output`, `Track`, `Mode Preview 2D / 3D`, `Kualitas Preview` (`Asli` / `Bagus` / `Rendah`), `Settings`, `Motion Blur` toggle, dan `Export`.
- [ ] **Tombol `Home`:** Kembali ke `index.html` → pastikan perubahan terakhir tetap ada saat proyek dibuka ulang.

### 2.2 Preview Stage, Gestur Kanvas, & HUD
- [ ] **Gestur 2D di Kanvas:** Drag layer untuk pindah X/Y, cubit 2 jari untuk Scale, putar 2 jari untuk Rotate, tap layer berbeda untuk ganti seleksi, tap area kosong untuk deselect.
- [ ] **Split Resizer:** Seret garis pemisah antara kanvas dan timeline ke atas & ke bawah → layout kanvas + timeline beradaptasi mulus tanpa overflow.
- [ ] **Fullview Mode:** Klik `Fullview` → cek kontrol muncul saat tap, seekbar bekerja, auto-hide dalam ~2 detik, klik tombol exit ikon tunggal untuk keluar.
- [ ] **Missing Media Flow:** Hapus/pindah sementara 1 file media asli di Galeri → buka proyek → banner *Media Hilang* muncul → klik `Temukan File` → pilih file pengganti → `#modalRelocateMediaResult` menampilkan perbandingan → klik `Hubungkan Kembali` → preview langsung normal lagi.

### 2.3 Transport Bar, Multi-Select, Copy Style, & Timeline Lanes
- [ ] **Playback & Seek:** Play/Pause, seret Playhead di ruler, dan ketuk area kosong timeline → playhead melompat & timecode `MM:SS:FF` akurat.
- [ ] **Undo & Redo:** Lakukan minimal 3 aksi edit (pindah, ubah teks, potong klip) → klik `Undo` 3x → klik `Redo` 3x → semua state kembali akurat.
- [ ] **Split & Trim:** Posisikan playhead di tengah klip video → klik `Split Clip` → klip terbelah 2 tanpa audio/frame loncat (`mediaOffset` akurat); uji `Del Left` & `Del Right`.
- [ ] **Pisah Audio:** Pilih klip video bersuara → klik tombol `Pisah Audio` (di track atau toolbar) → audio terpisah ke lane Audio di bawahnya dan audio bawaan klip video termute.
- [ ] **Snap & Ripple:** Aktifkan `Snap` → geser klip hingga menempel mulus ke ujung klip sebelah / playhead / beat marker; aktifkan `Ripple` → hapus klip di tengah Main Track → klip di kanannya otomatis bergeser merapatkan celah.
- [ ] **Menu `...` Kanan Play:**
  - [ ] `Pilih Beberapa` → pilih 2+ klip → geser/hapus massal atau klik `Grup` → klik `Selesai`.
  - [ ] `Ungrup` → pisahkan kembali grup.
  - [ ] `Copy Style` → pilih layer sumber → klik `Copy Style` → pilih layer tujuan → `#modalCopyStyle` muncul → centang/lepas grup properti → `Terapkan Style`.
  - [ ] `Duplikat` & `Hapus` → layer terduplikasi dengan offset rapi atau terhapus.
  - [ ] `Select Left` / `Select Right` → memilih semua klip di kiri/kanan playhead.

### 2.4 Contextual Bottom Toolbar (11 Mode)
- [ ] Pilih bergantian tiap kondisi berikut & pastikan tombol toolbar bawah berubah sesuai konteks:
  1. Tidak ada seleksi (Root)
  2. Video
  3. Image
  4. Text
  5. Shape (2D & 3D)
  6. Audio
  7. Adjustment FX
  8. Environment 3D
  9. Lampu 3D
  10. Model 3D (.glb/.gltf)
  11. Group

---

## BAGIAN 3 — ALUR TES BOTTOM SHEETS & SUB-SUB-SUB KONTROL

### 3.1 `sheetMedia` & `sheetStockMedia` (Pixabay)
- [ ] **`sheetMedia` Filter & Preview:** Uji 5 chip (`All`, `Video`, `Photo`, `Audio`, `Model 3D`) + `#lblMediaCount`; tap 1 item untuk preview di stage, lalu klik `Tambah`.
- [ ] **Mode `Replace` & `Overlay`:** Masuk `sheetMedia` via aksi Replace klip atau Overlay PIP → banner konteks muncul & klik item mengganti/menumpuk klip dengan benar.
- [ ] **Status Proxy & Error:** Impor video HD → amati progres `Importing...` → `Antrean proxy...` → `Membuat proxy...` → badge `PROXY`; uji tombol `Bersihkan` → media tak terpakai terhapus dari daftar.
- [ ] **`sheetStockMedia` (Pixabay):**
  - [ ] Uji tab `Gambar` & `Video` + dropdown orientasi (`Semua`, `Landscape`, `Portrait`, `Square`) di kanan tombol `Cari`.
  - [ ] Tap thumbnail → `#modalPixabayPreview` (~80% layar) tampil, media berputar/tampil jernih → uji `Unduh` (masuk tab `Terdownload`) dan `Tambah` (masuk timeline).

### 3.2 `sheetAudioTools` — Musik, Effect, Voiceover, & Beats
- [ ] **Musik Online (Openverse):** Cari kata kunci / klik salah satu dari 7 mood chips → toggle filter `CC0` → klik `Muat Lebih Banyak` → klik ikon Speaker (preview) → klik `Download` → cek muncul di sub-tab `Terdownload` → putar saat offline.
- [ ] **Effect (Online & Offline):**
  - [ ] Sub-tab `Effect Online` → uji 7 tag cepat & pencarian + unduh.
  - [ ] Sub-tab `SFX Bawaan (Offline)` → filter `All` / `Transition` / `UI / Pop` / `Impact` / `Retro` → preview & sisipkan ke timeline.
- [ ] **Rekam Voiceover:** Masuk tab `Rekam` → tekan `#btnVoToggle` → beri izin `RECORD_AUDIO` → bicara 5 detik (cek timer `REC 00:05`) → tekan Stop → klip WAV 44.1kHz otomatis masuk timeline di playhead & bersuara saat playback.
- [ ] **Upload / Extract / Auto Beats:** Masuk tab `Upload dari Device` → uji impor MP3/WAV, klik `Extract Audio` dari video, atur `Beat Sensitivity` → klik `Auto Beats` → titik beat muncul di ruler timeline → klik `Clear` untuk menghapus beat markers.

### 3.3 `sheetStickers` & `#modalDraw`
- [ ] **Noto Animated Emoji & Openverse GIF:** Buka tab masing-masing → pastikan animasi bergerak langsung di grid (4 per baris) → sisipkan ke timeline → pastikan tetap bergerak saat playback & hasil export.
- [ ] **Stiker Statis:** Cari kata kunci, filter kategori, tandai favorit (ikon bintang), sisipkan ke timeline.
- [ ] **`#modalDraw` (Doodle Mode):** Buka `Draw` → pilih 5 warna cepat & color picker → ubah `Size` → gambar coretan → klik `Undo Stroke` → gambar lagi → klik `Add Doodle to Timeline` → muncul sebagai layer overlay transparan.

### 3.4 `sheetAddLayer` & `sheetShapeStyle`
- [ ] Tambahkan 1 layer **Text**, 4 bentuk **2D** (`Rectangle`, `Circle`, `Ellipse`, `Line`), **Group**, dan **Adjustment FX**.
- [ ] Pada `sheetShapeStyle` (Shape 2D): Ubah `Width`, `Height`, `Fill Color`, `Stroke`, `Stroke W`, dan `Radius`.
- [ ] Ubah `Shape Type` menjadi bentuk **3D** (`Kubus 3D`, `Bola 3D`, `Silinder 3D`, `Kerucut 3D`, `Torus 3D`) → cek otomatis menyalakan `Viewport 3D`, ubah material PBR (`Metal`/`Glass`/`Matte`/`Gold`/`Neon`), `Metalness`, `Roughness`, `Bevel`, `Emissive`, `Cast Shadow`, `Receive Shadow`.

### 3.5 `sheetTextKeyframe` (Edit Text — 5 Tab & Align MS Word)
- [ ] **Tab `Typography`:**
  - [ ] Ketik teks multi-baris (3+ baris dengan panjang kata berbeda-beda).
  - [ ] Uji tombol `B` (Bold), `I` (Italic), `U` (Underline), & Case (`Aa` / `AA` / `aa`).
  - [ ] **Uji 4 Tombol Align Model Microsoft Word:** Klik bergantian `Left` (rata kiri), `Center` (rata tengah), `Right` (rata kanan), `Justify` (rata kiri-kanan) → pastikan teks di kanvas **dan** garis perataan di preview berubah akurat, terutama `Justify` meratakan sisi kiri-kanan baris non-terakhir.
  - [ ] Buka **Quick Color Drawer** → uji sub-tab `Isi Teks`, `Outline`, `Bayangan`, `Glow`; pilih dari 50 warna & kartu gradasi; atur slider opacity/ketebalan.
  - [ ] Uji **Katalog Font:** Filter 13 kategori, cari nama font, pilih beberapa font TTF berbeda, tekan **`+.TTF`** untuk impor file font dari HP, ubah `Size`, `Letter Spacing`, `Line Height`, `Fallback`, & **Margin (`Top`, `Right`, `Bottom`, `Left`)**.
  - [ ] Tekan pintasan `Animation Text` → harus langsung berpindah ke `sheetKeyframes`.
- [ ] **Tab `Appearance`:**
  - [ ] Uji **Scope Bar** (`Teks` / `Outline` / `Keduanya`) → pilih warna solid & gradasi 2-stop dengan slider sudut.
  - [ ] Uji **Shadow** (4 preset `Soft`/`Drop`/`Tegas`/`Panjang` + slider Opacity, Blur, Distance, Angle) & **Glow** (3 preset + Intensity, Radius).
  - [ ] **Uji Teks 3D Solid Berpencahayaan:** Aktifkan toggle Teks 3D → naikkan slider `Extrude Depth` → tambahkan keyframe ◆ pada `extrudeDepth` di 2 frame berbeda → ganti material (`Metal`, `Glass`, `Matte`) → putar kamera/lampu 3D dan pastikan teks punya ketebalan solid, bayangan, & pantulan cahaya.
- [ ] **Tab `Template`, `Transform`, & `Effect`:** Terapkan 1 template teks, geser nilai Pos/Scale/Rot di Transform, dan aktifkan efek lengkung/text FX di Effect.

### 3.6 `sheetTextTemplates`, `sheetBubble`, `sheetTtsCaps`, & `sheetPresets`
- [ ] **`sheetTextTemplates`:** Uji tanpa seleksi teks (menambah layer baru) vs saat teks terpilih (menerapkan gaya ke teks tersebut).
- [ ] **`sheetBubble`:** Aktifkan `Text Bubble / Label Pill` → ubah `Bg Color`, `Bg Opacity`, `Radius`, `Pad`, `Border W`, `Border Color`.
- [ ] **`sheetTtsCaps`:** Pilih teks → pilih gaya suara (`Natural`/`Deep`/`High`/`Fast`/`Calm`) → tekan `Generate Voice` → klip audio TTS terbuat di timeline.
- [ ] **`sheetPresets` (Preset Saya):**
  - [ ] Pilih 1 layer teks/shape → simpan sebagai preset baru → muncul di grid preset.
  - [ ] Pilih 2+ layer (mis. Teks + Stiker + Efek) → klik `Jadikan Grup` → simpan sebagai preset campuran.
  - [ ] Uji Filter Kategori (`Semua`, `Teks`, `Campuran`, dll.), Search, `Sisipkan` ke timeline baru, `Gaya` (untuk preset teks), `Rename`, dan `Hapus` (2-tap).

### 3.7 `sheetKeyframes` & `sheetEaseCurve`
- [ ] **Preset Animasi GSAP (`sheetKeyframes`):**
  - [ ] Pada layer Video/Gambar/Shape/Stiker: pasang animasi `In` + `Loop` + `Out`, ubah durasi via slider & tombol `±0.1s`, uji tombol `Ke Semua`.
  - [ ] Pada layer Text: uji ke-5 unit teks (`1 Kalimat`, `Per Huruf`, `Per Kata`, `Per Baris`, `Gelombang`) dan pastikan tidak ada lag / glitch huruf terpotong.
- [ ] **Beat Sync:** Pastikan proyek punya beat markers → aktifkan `Beat Sync` → uji ke-6 mode (`Pulse`, `Pantul Y`, `Ayun`, `Kilau`, `Zoom`, `Combo`), atur `Intensity`, `Decay`, dan `Trigger Every` (1/2/4) → putar musik & verifikasi gerakan sinkron dengan hentakan beat.
- [ ] **Keyframe Manual & `sheetEaseCurve`:**
  - [ ] Buat min. 2 keyframe (mis. `x` di F0 dan F60) → buka `Ease Curva` → pilih segmen atau `Semua` → coba preset kurva (`Smooth`, `Spring`, `Anticipate`, dll.) → seret handle P1/P2 di grafik SVG & amati bola animasi preview → simpan custom preset & uji `Lompat KF`.

### 3.8 `sheetClipTools` — Audio, Video Stabilizer, Speed Curve, & Transform
- [ ] **Audio Tools (pilih klip Audio):**
  - [ ] `Volume`: Ubah volume 0%–200% & `Apply to All Audio`.
  - [ ] `Fade`: Set `Fade In` 1.5s & `Fade Out` 1.5s → dengar transisi halus saat playback.
  - [ ] `Voice FX`: Terapkan preset (`Robot`, `Deep Bass`, dll.).
  - [ ] `Speed`: Naikkan speed ke `1.5x` dengan **`Preserve Pitch (WSOLA)` ON** vs **OFF** → pastikan nada suara tetap natural saat ON; uji **`Reverse Clip`**.
  - [ ] `Clean` & `DSP`: Aktifkan noise cleaner, ubah EQ (Bass/Mid/Treble) & Pitch Shift.
- [ ] **Video Stabilizer (pilih klip Video berguncang):**
  - [ ] Pilih preset `Recommended` → tekan `Analisis & Stabilkan` → amati progres analisis proxy frame demi frame hingga selesai.
  - [ ] Putar preview → guncangan video berkurang drastis dan tepi frame bersih (`Auto Crop` ON).
  - [ ] Tanpa analisis ulang, ubah ke `Minimum Cut` / `Most Stable`, geser `Strength` & `Smoothing`, dan toggle `Rolling Shutter Fix` / `Auto Crop` → perubahan langsung terasa seketika.
  - [ ] Uji tombol `Toggle Aktif/Nonaktif` & `Hapus Stabilizer`.
- [ ] **Speed Curve Editor (pilih klip Video):** Pilih preset kurva (mis. `Hero` / `Montage`) → ketuk titik kurva & ubah kecepatannya → cek durasi klip & sinkronisasi audio/video tetap akurat.
- [ ] **Transform:** Uji `Fit Canvas`, `Flip H`, `Flip V`, `-90°`, `+90°`, Lock `Rasio W/H`, slider `Pos X/Y/Z`, `Scale X/Y/Z`, `Rotation`, `Tilt X/Y`, `Opacity`, `Anchor X/Y`, dan tombol `Reset`.

### 3.9 `sheetAdjust`, `sheetFilters`, `sheetEffects`, `sheetMask`, & `sheetRatio`
- [ ] **Adjust / HSL:**
  - [ ] Uji `Match Timeline` (**Auto Color Match**) pada 2 klip video berbeda pencahayaan → geser `Match Strength` & toggle On/Off.
  - [ ] Ganti `Blend Mode` (`Normal`, `Add`, `Screen`, `Multiply`).
  - [ ] Pilih beberapa dot **8-channel HSL** → ubah Hue/Sat/Lum spesifik warna tertentu saja.
  - [ ] Geser semua **14 slider grading** (`Brightness` s.d. `Film Grain` termasuk `AI Super Res` & `GPU Blur`) → cek `Reset` mengembalikan semua ke default.
- [ ] **Remove Background — GAMBAR & VIDEO (`sheetAdjust` → sub-tab `Remove BG`):**
  - [ ] **Mode `Auto` pada Gambar:** Uji `ML Kit` / `OpenCV Offline`, lalu unduh `U-2-Netp Lite` (~4.7 MB) atau `IS-Net HD` (~176 MB) di Manajer Model → pilih model tersebut → klik `Re-analyze` → atur `Threshold`, `Feather`, `Despill`, & `Invert`.
  - [ ] **Mode `Auto` pada Video:** Unduh model `RVM Video` (~14.3 MB) → aktifkan pada klip video manusia → tekan **`Pre-bake Video`** hingga 100% → putar video di atas background lain dan verifikasi potongan subjek stabil anti-flicker & mulus.
  - [ ] **Manajer Model ONNX:** Uji tombol `Hapus` pada salah satu model terunduh → pastikan storage berkurang & fallback kembali berjalan aman.
  - [ ] **Mode `Color Picker` (Chroma Key GPU GLES — Video & Gambar):** Pilih video/gambar green screen → klik `Pick Color` → geser crosshair HUD di atas warna latar → atur `Tolerance`, `Intensity`, `Edge Softness`, & `Spill Suppression` → cek latar belakang hilang bersih secara real-time.
  - [ ] **Custom Cutout:** Klik `Brush Cutout` → hapus sebagian area & toggle ke Restore → klik simpan → atur slider `Subject Outline` & `Stroke Color` → garis tepi muncul mengelilingi subjek potongan.
- [ ] **Filters & 3D LUT (`.cube`):** Uji preset filter bawaan; klik `Import .cube` dan pilih file LUT kustom → atur `LUT Intensity`; uji juga saat **tidak ada layer terpilih** → harus otomatis membuat layer `Adjustment FX`.
- [ ] **Effects:** Tambahkan minimal 2 efek VFX bertumpuk sekaligus (mis. `Glow` + `Chromatic`/Vignette) → atur `Intensity` & `Speed` → pastikan render mulus (FBO ping-pong).
- [ ] **Mask, Crop, & PIP:** Uji slider `Crop` L/R/T/B & `Reset Crop`; klik preset `PIP & Split Screen`; pilih bentuk Mask (`Circle`, `Heart`, `Star`, dll.), toggle `Invert`, dan geser `Rotate`, `Feather`, `Width`, `Height`, `Center X/Y`.
- [ ] **Ratio & Canvas:** Uji ke-7 rasio (`9:16` s.d. `2.35:1`), 3 mode Canvas BG (`Color`, `Gradient`, `Blur BG` level 1–5), dan tombol `Auto Reframe` (`Smart Fit` & `Dynamic Track`).

### 3.10 Ekosistem 3D Three.js (`sheetCamera`, `#hud3DViewport`, `sheetEnvironment`, `sheetLight3D`, `sheetModel3D`)
- [ ] **3D Camera & Viewport HUD:**
  - [ ] Aktifkan `WebGL 3D Camera` → beralih ke `Scene Orbit` → putar/geser kamera bebas di viewport 3D → cek garis sumbu lantai Merah/Biru, Origin `(0,0,0)`, dan frustum Render Cam tampil saat editing dan **tersembunyi otomatis saat playback**.
  - [ ] Uji `Belakang Cam`, `Snap Render Cam ke View`, `Axis Lock` (`Free`/`X`/`Y`/`Z`), `Zoom In/Out` unbounded, `Auto-Rec Motion`, `◆ Keyframe Cam`, `Smooth Path`, dan `Camera Motion Keyframe Presets`.
- [ ] **Environment 3D & Dunia 3D Global (`sheetEnvironment`):**
  - [ ] Tambahkan preset partikel (mis. `Salju`, `Kilau Cahaya`, `Debu`) → uji mode `Terarah` vs `Bebas`, `2 Warna` vs `Warna Acak` (`Acak Warna`), geser 12 slider partikel, aktifkan `Additive Glow`, & aktifkan `Ikuti Ruang Kamera 3D`.
  - [ ] Di bagian **Dunia 3D Global:** Uji 7 `Skybox` (`Cosmos`, `Cyber Grid`, `Aurora`, `Senja`, dll.), atur `Ambient Light`, aktifkan `Depth Fog` (`Linear` & `Exp2` + Near/Far/Density/Color), aktifkan `Lantai Reflektif` + `Grid Studio` → pastikan objek 3D memantul di lantai & memudar ke kabut sesuai jarak.
- [ ] **Lampu 3D (`sheetLight3D`):**
  - [ ] Tambahkan `Spotlight`, `Point Light`, dan `Directional Sun` → ubah posisi & target arah sorot, warna, intensitas, sudut sorot, softness, jarak, dan `Cast Shadow`.
  - [ ] **Animasi Lampu via Keyframe:** Pasang minimal 2 keyframe ◆ pada posisi/warna/intensitas lampu (mis. lampu sorot menyapu dari kiri ke kanan) → putar playback & pastikan bayangan dan cahaya objek 3D bergerak ikut berubah.
- [ ] **Import Model 3D `.glb` / `.gltf` (`sheetModel3D`):**
  - [ ] Klik `Import File Model 3D` → pilih file `.glb` atau `.gltf` (yang memiliki tulang/animasi skeletal jika ada) → cek statistik mesh/vertex tampil.
  - [ ] Ubah `Skala Model 3D`, uji override `Material` (`Asli Model` vs `Metal`/`Glass`/`Matte`), toggle `Cast Shadow` & `Receive Shadow`.
  - [ ] Jika model punya animasi skeletal: pilih klip animasi di dropdown, atur `Speed`, toggle `Loop`, dan pasang keyframe `Waktu Animasi` (`animTime`) di 2 frame berbeda.

### 3.11 `sheetTracker` — Auto Motion Tracking (OpenCV)
- [ ] **Mode 1: `Titik X` (Multi-Point Feature Tracking):**
  - [ ] Pilih klip video bergerak → buka `Track` → deteksi banyak titik fitur berbentuk tanda silang **X** → pilih 1 atau lebih titik **X** di atas objek.
  - [ ] Uji arah tracking **`Maju`**, **`Mundur`**, dan **`Dua Arah`** → pastikan analisis cepat (resolusi proxy) dan hasil tracking tersimpan (tidak dihitung ulang saat playback biasa).
  - [ ] Tempelkan layer Teks / Stiker / Gambar ke hasil tracking → pastikan posisi, rotasi, & skala mengikuti titik objek.
- [ ] **Mode 2: `Planar 4-Titik` (Perspektif Permukaan):**
  - [ ] Geser ke-4 sudut bidang planar pada permukaan objek datar yang bergerak/berputar (mis. kartu, layar HP, tembok miring) → jalankan tracking.
  - [ ] Tempelkan layer Gambar / Teks / Stiker ke hasil Planar → pastikan gambar/teks menempel dengan **distorsi perspektif 4 sudut yang akurat** di Native GLES Preview!
- [ ] **Mode 3: `Manual (+)`:** Uji tracking manual berbasis Color-Lock pada objek berwarna khas di latar berpola.

---

## BAGIAN 4 — ALUR TES MODAL LANJUTAN, DIAGNOSTIK, & EXPORT SINKRON

### 4.1 `#modalCaptions` (Batch Captions, Dikte, & VAD)
- [ ] Uji `Dikte Suara` (ucapkan 2 kalimat ke mic -> muncul teks real-time).
- [ ] Uji `Deteksi VAD` pada video berdialog → segmen waktu otomatis terisi.
- [ ] Uji `Auto Beat` & `Load .SRT` (impor file `.srt`/`.vtt`), pilih `Caption Style` (mis. `Karaoke Highlight` / `Subtitle Bar`), klik `Generate Captions` → subtitle berurutan masuk ke timeline.

### 4.2 `#modalSettings` — Diagnostik & All Logs
- [ ] Tab `Proyek` & `Kualitas Preview`: Ubah FPS (mis. `60` ↔ `120`), Tema (`Dark`/`Light` & 9 Palet), Mode Proxy (`Auto`/`Selalu Proxy`/`Matikan`), lalu tekan `Clear Cache`.
- [ ] Tab `GPU · CPU · RAM`: Putar timeline lalu buka tab ini → ketuk masing-masing dari 5 kartu (`Video & GPU`, `CPU Utilization`, `RAM & Memory Pressure`, `Audio Preview & Sync`, `Thermal & Throttling`) → cek log detail, grafik sparkline 5 garis bergerak, dan uji tombol `Copy Debug Logs` & `Export Diagnostic Report`.
- [ ] Tab `All Logs`: Filter tiap kategori dari dropdown 11 kategori → tekan `Refresh` & `Clear`.

### 4.3 `#modalExport` — Export MP4 & Verifikasi Sinkronisasi Preview ↔ Export
- [ ] Atur slider `Resolution` (`720p`/`1080p`/`2K-4K`), `Frame Rate` (`30`/`60`/`120 FPS`), `Code Rate` (`Low`/`Rec.`/`High`/`Ultra`), toggle `Audio Track (AAC Stereo)` & `Smart Trim Empty Tail`.
- [ ] Ubah `Cover Thumbnail` export & lokasi folder tujuan (`Pilih Folder...` / `Reset`).
- [ ] Uji tombol `Cancel Export` saat progres masih berjalan (mis. di ~30%) → pastikan proses berhenti bersih tanpa meninggalkan file korup/hang.
- [ ] Jalankan 1 **Export Penuh (100%)** untuk proyek gabungan yang memuat **Video Stabilized + Planar Tracking + Remove BG + Teks 3D/Lampu 3D/Model GLB + Musik Audio**:
  - [ ] Tekan `Play Video` dari pane `Ready to Share` → verifikasi hasil MP4 **identik dengan preview**:
    - [ ] Framing & auto-crop Stabilizer sama persis.
    - [ ] Teks/Gambar Planar Tracking menempel di perspektif yang sama tanpa bergeser/telat.
    - [ ] Teks/Shape/Model/Lampu/Skybox/Fog 3D terekam utuh.
    - [ ] Remove BG / Chroma Key tetap transparan bersih & audio A/V sinkron tanpa drift.
  - [ ] Uji tombol `Save As...` & `Share`.

---

## BAGIAN 5 — CHECKLIST REGRESI BUG DIKETAHUI (*WATCHLIST*)

Gunakan bagian ini untuk memverifikasi perbaikan jika bug yang ditemukan sudah dikerjakan:
- [ ] **[Bug #1 — `AI Image Generator` & `AI Video Generator` di Home]:** Verifikasi apakah prompt `#txtLkAiPrompt` sudah benar-benar memicu generator AI (saat ini **BELUM**, masih dead-end membuka `sheetEffects` biasa).
- [ ] **[Bug #2 — `Voice Enhancement` Routing di Home]:** Verifikasi apakah `Open in Studio` pada `Voice Enhancement` mengarah ke kontrol pembersih noise / EQ audio, bukan tab rekam mic `voiceover`.
- [ ] **[Maintenance Suite Tes JS]:** Verifikasi pembaruan 29 assertion tes usang di `app/tests/lukrisHome.test.mjs` & `app/tests/motionflow.test.mjs` (9 palet tema, ESM `gsap-core.js`, mock DOM 3D, dan unit teks 5 mode) agar CI kembali 100% hijau.
- [ ] **[Cleanup Warning Kotlin]:** Verifikasi penghapusan `!!` yang tidak perlu di `app/src/test/java/com/example/TextureDecodeQueueTest.kt:442`.
