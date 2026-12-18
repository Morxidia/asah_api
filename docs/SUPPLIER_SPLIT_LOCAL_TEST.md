# Riwayat uji pemisahan supplier

> Hasil di bawah adalah desain sementara sebelum revisi TokoAI. Kontrak dan bukti terbaru: [STORE_AI_SYNC_LOCAL.md](STORE_AI_SYNC_LOCAL.md).

# Hasil uji lokal pemisahan kandidat supplier publik

## Verifikasi Docker lokal setelah perapian kontrak

- Container API lokal diperbarui dari patch pemisahan; perubahan chat stok aman/bahaya dari worktree forecast dipertahankan pada build integrasi.
- GET `/api/toko`: 200, 19 toko (3 operasional + 16 demo DS), setiap objek tepat `{ id, nama, alamat, linkToko }`. Kolom AI tidak dikirim, termasuk yang bernilai null.
- Tes kontrak GET/POST/PUT dengan database mock lulus di Docker. Tes ini tidak menambah transaksi/data toko ke database lokal.
- GET `/api/toko/kandidat-publik`: 404. Kandidat hanya di `/api/ai/kandidat-supplier`.
- Endpoint AI: static key benar memberi 200/25 kandidat; tanpa key, key salah, dan JWT saja memberi 401. JOG-03 tetap `rating=null`, `produkBukti=["kambing hidup"]`.
- Semua relasi toko dalam GET `/api/barang` menunjuk ke ID pada daftar FE.
- Typecheck dan diff check lulus. Pengujian browser penuh serta harness adapter lama tetap menjadi pemeriksaan terpisah.

Diuji pada replika PostgreSQL lokal 18 Desember 2026. Backup sebelum migrasi tersimpan di workspace `.sultaf-vps-local/backups/before_public_supplier_split_20261218.sql`. Tidak ada perubahan VPS atau GitHub.

- Migrasi aditif menyalin 25 kandidat dan 59 anotasi. Importer baru dijalankan kembali dan melaporkan 25 kandidat, 14 rating bersumber, 59 anotasi. Nilai rating kosong tetap `null`.
- `GET /api/toko` tanpa autentikasi memberi 401. Dengan JWT uji memberi 200, 19 toko operasional dan 0 kandidat publik.
- `GET /api/ai/kandidat-supplier` tanpa key, dengan JWT saja, dan dengan key salah masing-masing memberi 401. Dengan key uji memberi 200 dan 25 kandidat.
- Detail `JOG-03` memberi `produkBukti=["kambing hidup"]` dan `rating=null`.
- `npm run typecheck` lulus setelah Prisma Client digenerate.
- `npm run test:adapter` belum lulus. Harness pada `main` mencari `routes/chatRequests.mjs` yang tidak disalin ke direktori tes. Perlu diperbaiki sebelum PR ditandai siap merge.

Audit referensi lama pada replika menemukan 3 relasi `BahanToko`, 4 `PesananItem`, dan 18 `ChatCartItem` ke baris `Toko` publik. Baris itu tetap dipertahankan sebagai riwayat selama migrasi pertama. API operasional memfilter kandidat publik. Penghapusan baris lama memerlukan migrasi lanjutan setelah riwayat dipetakan.

Perubahan FE tidak diperlukan untuk membaca `/api/toko`; bentuk respons tetap array toko. AE saat ini menerima kandidat melalui payload dari API ke endpoint grounding. Endpoint static-key baru menyediakan jalur baca terpisah untuk integrasi AE langsung berikutnya. Repositori DS tidak diubah karena PR DS sebelumnya ditutup dan payload yang diperlukan sudah tersedia di API/AE.
