# SOP Kolaborasi Tim & Aturan Wajib Dokumentasi AI Studio

Dokumen ini **WAJIB** dibaca oleh setiap anggota tim (**Teman A, Teman B, Teman C, dst.**) dan setiap sesi **AI Studio** sebelum membaca kode atau mengubah fitur apa pun.

Tujuannya adalah agar **siapa pun yang membuka proyek ini di akun AI Studio berbeda langsung paham posisi terakhir pekerjaan**, dan **setiap hasil kerja baru terdokumentasi rapi** untuk anggota berikutnya.

---

## 1. Langkah Wajib Saat Memulai Sesi Baru (Untuk Teman A / B / C & AI Studio)

Setiap kali membuka proyek di akun AI Studio baru, ikuti urutan ini **sebelum menyentuh kode**:

1. **Baca `maintenance/README.md`** — Lihat status fase terbaru (P0/P1/P2/P3/P4) dan file progress paling akhir.
2. **Baca `maintenance/02_ROADMAP_P0_P4.md`** — Pastikan item mana yang sudah `[x]`, mana yang masih `[~]` (menunggu uji device), dan mana yang masih `[ ]`.
3. **Baca File Progress Terakhir** (contoh saat ini: `maintenance/03_PROGRESS_FASE_P0.md`) — Pahami file apa saja yang terakhir diubah, fungsi yang ditambahkan, risiko terbuka, dan apa tugas berikutnya.
4. **Cek Aturan Gerbang (Gate):** Jangan melompat ke fase berikutnya (misal P1) jika di dokumentasi tertulis fase sebelumnya masih menunggu verifikasi perangkat/persetujuan user, kecuali user/pemilik proyek memberi instruksi eksplisit.

> **Tips Prompt Awal di AI Studio untuk Teman A/B/C:**  
> *"Baca seluruh folder `maintenance/` terlebih dahulu (mulai dari `00_SOP_KOLABORASI_TIM.md`, `README.md`, `02_ROADMAP_P0_P4.md`, dan file progress terakhir) untuk memahami konteks dan posisi terakhir proyek. Setelah selesai mengerjakan tugas hari ini, kamu WAJIB mendokumentasikan semua perubahan ke folder `maintenance/` sesuai SOP."*

---

## 2. Aturan Wajib Setelah Menyelesaikan Perubahan Kode

Setiap kali seorang anggota tim (atau AI Studio di akun mana pun) **mengubah kode, memperbaiki bug, menambah fitur, atau melakukan pengujian di HP**:

**DILARANG mengakhiri sesi/tugas sebelum memperbarui dokumentasi di `maintenance/`:**

1. **Update File Progress Fase Aktif** (atau buat file baru bila masuk fase/sesi baru, misalnya `05_PROGRESS_FASE_P1.md`, `06_PROGRESS_FASE_P2.md`, atau `CHANGELOG_HARIAN.md`):
   - Tanggal & waktu pengerjaan + siapa yang mengerjakan (misal: `Teman B / AI Studio`).
   - Tujuan / task yang dikerjakan.
   - **Daftar eksak seluruh file yang diubah / ditambah / dihapus.**
   - Ringkasan teknis per file (nama class/method/UI/elemen yang berubah).
   - **Status Build & Syntax Check** (`compile_applet`, `node --check`, dll — tulis jujur jika ada warning/error).
   - **Status Pengujian Nyata di Perangkat** (bedakan jelas mana yang baru lolos build vs mana yang sudah dites langsung di HP seperti `RMX3710`).
   - **Masalah tersisa, risiko, dan instruksi jelas untuk rekan berikutnya.**
2. **Update `maintenance/02_ROADMAP_P0_P4.md`:**
   - Ubah `[ ]` atau `[~]` menjadi `[x]` hanya untuk bagian yang benar-benar selesai dan terverifikasi.
3. **Update `maintenance/README.md`:**
   - Perbarui baris **"Terakhir Diperbarui"**, **"Status Saat Ini"**, tabel status fase, serta daftar indeks file bila ada file dokumentasi baru di `maintenance/`.
4. **Update `maintenance/04_CHECKLIST_PENGUJIAN_RMX3710.md` (Jika Melakukan Uji Device):**
   - Centang skenario `TEST-01` s/d `TEST-06` yang sudah dites dan isi angka metrik hasil uji nyata (FPS, RAM, suhu, audio drift, dll).
5. **Rekam Verbatim di `maintenance/log_kegiatan/<YYYY-MM-DD>/` (WAJIB UNTUK SEMUA SESI MAINTENANCE):**
   - Buat folder berdasarkan tanggal hari itu (format `YYYY-MM-DD`, contoh: `maintenance/log_kegiatan/2026-12-01/`) jika belum ada.
   - Catat seluruh isi pesan/instruksi user **DAN** seluruh balasan/hasil kerja agent terkait pembahasan `maintenance/` secara **PERSIS APA ADANYA (VERBATIM)** — **dilarang keras menyingkat, merangkum, mengubah kalimat, memperbaiki ejaan, atau menghilangkan bagian mana pun**.

---

## 3. Template Standar Laporan Perubahan (Copy-Paste Saat Update Dokumentasi)

Gunakan template di bawah ini setiap kali menambahkan catatan perubahan baru di folder `maintenance/`:

```markdown
## Update Sesi — [YYYY-MM-DD HH:MM] oleh [Nama/Akun: Teman A / B / C]

### 1. Ringkasan Tugas yang Dikerjakan
- ...

### 2. File yang Diubah / Ditambah / Dihapus
- `path/ke/file1.kt` — (penjelasan singkat)
- `path/ke/file2.js` — (penjelasan singkat)

### 3. Detail Perubahan Teknis
- ...

### 4. Hasil Verifikasi Build & Pengujian
- Build Gradle (`compile_applet`): [SUKSES / GAGAL — detail]
- Validasi JS (`node --check`): [SUKSES / GAGAL / TIDAK RELEVAN]
- Uji Perangkat Nyata (`RMX3710` / lainnya): [BELUM DIUJI / SUDAH DIUJI — ringkasan hasil]

### 5. Catatan & Langkah Berikutnya untuk Rekan Tim
- Yang belum selesai / perlu dilanjutkan: ...
- Risiko yang harus diwaspadai: ...
```

---

## 4. Aturan Kejujuran Teknis Antar Tim
- **Jangan pernah menandai `[x]` untuk pengujian perangkat fisik jika belum dites di HP nyata.**
- **Jangan menghapus histori progress fase sebelumnya**; tambahkan catatan baru atau buat file progress fase berikutnya agar jejak perubahan tetap bisa dilacak oleh semua anggota tim (`Teman A`, `Teman B`, `Teman C`).

---

## 5. Aturan Wajib Log Kegiatan & Percakapan Verbatim (`maintenance/log_kegiatan/`)

Peraturan ini **WAJIB** dipatuhi oleh pemilik proyek, rekan tim (**Teman A, Teman B, Teman C, dst.**), serta setiap **AI Studio Agent** di akun mana pun setiap kali membahas, menginvestigasi, menguji, atau mengerjakan sesuatu yang berkaitan dengan folder `maintenance/`:

1. **Struktur Folder per Tanggal:**
   - Semua catatan diletakkan di dalam `maintenance/log_kegiatan/<YYYY-MM-DD>/` (satu folder untuk satu hari tanggal pengerjaan, misalnya `maintenance/log_kegiatan/2026-12-01/`).
   - File utama di dalamnya menggunakan format `LOG_KEGIATAN_<YYYY-MM-DD>.md` (atau file bernomor urut jika dipisah per topik pada hari yang sama).
2. **Rekam Teks Persis (100% Verbatim):**
   - Setiap pesan/laporan/instruksi yang dikirim oleh **User** dan setiap balasan/laporan/kegiatan yang diberikan oleh **Agent/AI** **HARUS direkam persis sekali teksnya**.
   - **DILARANG:** menyingkat (`...`), merangkum/memparafrasekan isi percakapan, mengedit kata/typo user, atau membuang bagian teks mana pun.
   - **WAJIB:** sertakan juga daftar file/kegiatan teknis yang disentuh pada giliran tersebut agar rekan tim dapat melacak apa yang terjadi di balik setiap respons.
3. **Append-Only (Jangan Hapus Catatan Lama):**
   - Setiap giliran percakapan atau kegiatan baru **ditambahkan di bagian bawah** dengan penanda urutan/waktu yang jelas. Jangan menimpa atau menghapus log giliran sebelumnya.
4. **Kejujuran Jika Terjadi Compaction:**
   - Jika percakapan sebelumnya sempat terkompresi oleh sistem sebelum dicatat, tandai secara jujur bagian mana yang tidak tersedia verbatim penuh — jangan pernah mengarang ulang teks verbatim yang hilang.

### Template Entri di `LOG_KEGIATAN_<YYYY-MM-DD>.md`

```markdown
## Entri #[N] — [YYYY-MM-DD HH:MM] ([Nama/Akun/Agent])

### Pesan / Input User (Verbatim)
````text
[tempel teks user 100% persis apa adanya]
````

### Kegiatan Teknis yang Dilakukan Agent
- [daftar inspeksi / perintah / file yang dibaca atau diubah]

### Balasan / Output Agent (Verbatim)
````text
[tempel teks balasan agent 100% persis apa adanya]
````
```

