# Panduan Kontribusi — LUKRIS Studio

Terima kasih telah tertarik berkontribusi pada **LUKRIS Studio**! Ikuti panduan singkat berikut agar proses review berjalan cepat dan rapi.

## Alur Kerja (Workflow)

1. **Fork & Clone** repository ini.
2. Buat branch baru dari `main` dengan penamaan yang jelas:
   - Fitur baru: `feat/nama-fitur`
   - Perbaikan bug: `fix/deskripsi-singkat`
   - Optimasi performa: `perf/area-optimasi`
   - Dokumentasi: `docs/topik`
3. Lakukan perubahan secara modular, terfokus, dan hindari perubahan di luar cakupan tugas.
4. Uji perubahan Anda sebelum membuka Pull Request.

## Konvensi Commit

Gunakan format [Conventional Commits](https://www.conventionalcommits.org/):

```text
feat(tracker): add backward optical flow pass
fix(gsap): prevent shared mutable state in text char evaluation
perf(gpu): skip redundant ContentResolver IPC on GL thread
docs(readme): update architecture diagram
```

## Standar Kode & Keamanan

- **Android / Kotlin**: Ikuti gaya idiomatik Kotlin, gunakan Coroutines/Flow untuk proses asinkron, dan hindari operasi I/O blocking di main thread maupun GL thread.
- **Engine JavaScript**: Gunakan ES Modules standar, jaga evaluasi frame tetap deterministik (maju, mundur, acak), dan hindari cache tanpa batas ukuran.
- **Rahasia & Key**: Jangan pernah menaruh API key, password, atau keystore pribadi ke dalam source code. Gunakan `.env` (mengacu pada `.env.example`).
- **Build Config**: Jangan memodifikasi `debug.keystore` atau `signingConfigs` bawaan tanpa alasan jelas.

## Checklist Sebelum Pull Request

- [ ] Perubahan JS lolos `node --check` tanpa syntax error.
- [ ] Build Android (`gradle :app:assembleDebug`) berhasil tanpa error.
- [ ] Perubahan pada animasi/keyframe diuji untuk seek maju, mundur, dan acak.
- [ ] Tidak ada file sementara, log debug berlebihan, atau aset duplikat yang ikut ter-commit.
- [ ] Deskripsi PR menjelaskan *apa* yang diubah, *mengapa*, dan *bagaimana* cara mengujinya.
