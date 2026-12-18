# Hasil uji lokal pemisahan kandidat supplier publik

Diuji pada replika PostgreSQL lokal 18 Desember 2026. Backup sebelum migrasi tersimpan di workspace `.sultaf-vps-local/backups/before_public_supplier_split_20261218.sql`. Tidak ada perubahan VPS atau GitHub.

- Migrasi aditif menyalin 25 kandidat dan 59 anotasi. Importer baru dijalankan kembali dan melaporkan 25 kandidat, 14 rating bersumber, 59 anotasi. Nilai rating kosong tetap `null`.
- `GET /api/toko` tanpa autentikasi memberi 401. Dengan JWT uji memberi 200, 19 toko operasional dan 0 kandidat publik.
- `GET /api/ai/kandidat-supplier` tanpa key, dengan JWT saja, dan dengan key salah masing-masing memberi 401. Dengan key uji memberi 200 dan 25 kandidat.
- Detail `JOG-03` memberi `produkBukti=["kambing hidup"]` dan `rating=null`.
- `npm run typecheck` lulus setelah Prisma Client digenerate.
- `npm run test:adapter` belum lulus. Harness pada `main` mencari `routes/chatRequests.mjs` yang tidak disalin ke direktori tes. Perlu diperbaiki sebelum PR ditandai siap merge.

Audit referensi lama pada replika menemukan 3 relasi `BahanToko`, 4 `PesananItem`, dan 18 `ChatCartItem` ke baris `Toko` publik. Baris itu tetap dipertahankan sebagai riwayat selama migrasi pertama. API operasional memfilter kandidat publik. Penghapusan baris lama memerlukan migrasi lanjutan setelah riwayat dipetakan.

Perubahan FE tidak diperlukan untuk membaca `/api/toko`; bentuk respons tetap array toko. AE saat ini menerima kandidat melalui payload dari API ke endpoint grounding. Endpoint static-key baru menyediakan jalur baca terpisah untuk integrasi AE langsung berikutnya. Repositori DS tidak diubah karena PR DS sebelumnya ditutup dan payload yang diperlukan sudah tersedia di API/AE.
