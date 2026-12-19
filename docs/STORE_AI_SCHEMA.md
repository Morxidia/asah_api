# Skema Toko, profil AI, dan ulasan

Kontrak ini mengganti atribut alamat/link pada API toko dengan jenis, telepon, status dan waktu pembuatan. Pasangkan perubahan API dengan PR frontend sebelum rilis. Semua tipe berikut adalah PostgreSQL; Prisma dan migrasi berversi menjadi sumber implementasi.

```mermaid
erDiagram
    Toko ||--o| TokoAI : "profil AI"
    TokoAI ||--o{ UlasanToko : "bukti ulasan"
    Toko ||--o{ BahanToko : "pemasok bahan"
    Toko ||--o{ PesananItem : "riwayat pesanan"
    Toko ||--o{ RestockItem : "riwayat penerimaan"
```

## Toko — endpoint frontend

| Kolom | Tipe | Ketentuan |
| --- | --- | --- |
| id | integer | PK, autoincrement; ID lama dipertahankan |
| nama | text | wajib, unik |
| jenis | text | disimpan sebagai teks; default `SUPPLIER` di database dan ketika tidak dikirim pada POST |
| telp | text | wajib, default string kosong |
| status | boolean | default true; false berarti nonaktif |
| created_at | timestamp(3) | default CURRENT_TIMESTAMP |

GET `/api/toko` mengembalikan keenam field di atas dan `alamat` opsional dari profil toko. Daftar memuat toko nonaktif untuk pengelolaan. Pilihan bahan/transaksi serta rekomendasi supplier yang bisa dipilih ke keranjang memakai status=true. Hasil direktori publik tidak langsung berarti toko aktif.

POST `/api/toko` cukup mengirim `{ "nama": "Supplier contoh" }`. Jika tidak dikirim, `jenis` menjadi `SUPPLIER`, `telp` menjadi string kosong, dan `status` menjadi `true`. Jenis yang dikirim secara eksplisit tetap dipakai setelah validasi. Field lama `alamat` dan `linkToko` tidak disimpan oleh POST ini. Kirim kontak sebagai `telp` sesuai kontrak.
PUT `/api/toko/:id`: minimal satu dari nama/jenis/telp/status; update parsial tidak menghapus kolom lain. `status` harus boolean, bukan 0/1 atau string. Mutasi memerlukan role MANAJEMEN. Nama duplikat menghasilkan 409.

## TokoAI — metadata dan hasil model

| Kolom | Tipe | Ketentuan |
| --- | --- | --- |
| id | integer | PK, autoincrement |
| tokoId | integer | wajib, unik, FK Toko.id; RESTRICT delete, CASCADE update |
| publicId | text | nullable, unik; contoh JOG-03 |
| alamat, linkToko | text | nullable; alamat dan URL bukti profil |
| profilPublik | jsonb | nullable; snapshot sumber beratribusi |
| ratingPublik | numeric(3,2) | nullable, 0–5; kosong tidak diubah menjadi nol |
| jumlahPenilaian | integer | nullable; jumlah yang disebut sumber |
| urlRating | text | nullable; sumber angka rating |
| tanggalAkses | timestamp(3) | nullable; tanggal pengambilan sumber |
| statusVerifikasi | text | default belum_terverifikasi; metadata verifikasi, berbeda dari status aktif |
| nlpRingkasan | jsonb | nullable; agregasi hasil sentimen/aspek per toko |
| llmRingkasan | jsonb | nullable; penjelasan kelebihan/kekurangan berdasarkan bukti |

Rating angka dapat menjadi sinyal rekomendasi; NLP menganalisis teks ulasan. Rating agregat toko tidak otomatis menjadi label sentimen setiap ulasan. `TokoAI` tidak menggandakan nama toko: nama dibaca dari relasi `tokoId`.

## UlasanToko — bukti dan hasil NLP per ulasan

| Kolom | Tipe | Ketentuan |
| --- | --- | --- |
| id | text | PK; ID anotasi lama seperti JRV-001 dipertahankan |
| tokoAiId | integer | wajib, FK TokoAI.id; berindeks; RESTRICT delete, CASCADE update |
| sourceReviewRef | text | nullable; referensi dari sumber |
| sourceUrl | text | wajib; asal bukti |
| textKind | text | wajib; membedakan teks asli/parafrasa manual |
| teks | text | wajib; teks yang dianalisis |
| ratingUlasan | numeric(3,2) | nullable, 0–5; hanya diisi jika tersedia untuk ulasan itu |
| tanggalUlasan | timestamp(3) | nullable |
| tanggalAkses | timestamp(3) | wajib |
| annotatedAspect, annotatedSentiment | text | nullable; label anotasi manual |
| hasilNlp | jsonb | nullable; prediksi sentimen/aspek |

Dataset lokal saat pengujian berisi 59 anotasi/parafrasa manual; tidak diklaim sebagai 59 kutipan pelanggan asli. Model tidak dilatih ulang oleh migrasi ini.

## Endpoint server AI

| Request | Respons |
| --- | --- |
| GET /api/ai/toko?limit=25&offset=0 | `{items, limit, offset}`; limit 1–100, offset >= 0 |
| GET /api/ai/toko/:tokoId | profil dan ulasan untuk ID Toko |
| GET /api/ai/toko/publik/:publicId | profil dan ulasan untuk ID publik |

Gunakan X-API-Key sesuai AI_SUPPLIER_API_KEY. JWT FE saja, key salah, dan tanpa key menghasilkan 401. Key server belum dikonfigurasi menghasilkan 503. Paginasi invalid 400; profil yang tidak ada 404. Credential ini hanya disimpan di server API/AE/dashboard, bukan bundle frontend. Route sementara /api/ai/kandidat-supplier digantikan /api/ai/toko.

## Migrasi dan backup

1. Koordinasikan jendela rilis API+FE dan hentikan penulisan sementara. Backup PostgreSQL serta simpan versi image API/FE lama. Contoh memakai variabel shell yang sudah berisi URL koneksi dengan aman:

   ```bash
   pg_dump "$DATABASE_URL" --format=custom --file=before-toko-ai.dump
   pg_restore --list before-toko-ai.dump
   ```

   Untuk PostgreSQL client, hapus query Prisma `?schema=public` dari URL koneksi jika ada. Uji restore backup ke database terpisah sebelum rilis.

2. Dari image API baru, jalankan `npx prisma migrate deploy`. Migrasi awal tabel kandidat dan migrasi FS untuk harga/Restock/status pesanan tetap disertakan dalam history. Jangan mengeksekusi snapshot schema.sql pada database yang sudah terisi.
3. Migrasi `20261219010000_toko_ai_relation` berjalan dalam transaksi. Ia berhenti bila nama toko duplikat. Data Toko lama dipindah ke TokoAI, data ulasan dipindah ke UlasanToko, kemudian kolom/tabel AI lama dihapus. ID dan FK Toko tidak berubah. Profil publik lama tetap mempunyai Toko dengan status=false. Telepon numerik lama disalin; URL tetap berada di profil AI. created_at untuk toko lama adalah waktu migrasi karena kolom sebelumnya tidak tersedia.
4. Pastikan tabel/kolom dan jumlah data sebelum/sesudah sesuai snapshot database sasaran. Angka lokal 44/44/59 adalah bukti tes, bukan target wajib database produksi. Tidak ada seed simulasi yang otomatis dijalankan oleh migrasi.
5. Jalankan API/FE baru bersama, periksa login/role, daftar toko, pemilih aktif, pesanan/penerimaan, dan endpoint AI dengan key server. Gunakan koleksi Postman terbaru. Endpoint FE memakai kontrak ringkas di atas, tanpa objek profil/rating/NLP/LLM.

Jika gagal, rollback transaksi sebelum commit mempertahankan skema lama. Sesudah migrasi committed, kembali ke image lama membutuhkan restore backup database; rollback kode saja tidak cukup. Koordinasikan penulisan setelah rilis agar restore tidak membuang transaksi baru.

Pada replika lokal, tabel kandidat sempat dibuat manual. Struktur/FK dan kelengkapan datanya dicek sebelum migration resolve --applied untuk migrasi lama. Ini pengecualian replika yang sudah diperiksa; jangan menyalin langkah resolve ke VPS tanpa pemeriksaan kesetaraan skema/data.

## Bukti implementasi

- [Skema Prisma](../prisma/schema.prisma), [snapshot PostgreSQL](../schema.sql), [migrasi baru](../prisma/migrations/20261219010000_toko_ai_relation/migration.sql).
- [Hasil integrasi lokal](STORE_AI_SYNC_LOCAL.md), [kontrak Postman](../postman_collection.json).
- Typecheck API, test:adapter, test:supplier-contract dan test:local-store-ai lulus dalam Docker. Tes integrasi terakhir dibatasi database `sultaf_replica` dan membersihkan toko sementara.
- Build FE Node 26 dan browser mobile Manajemen/Koki 390x844 lulus; tidak ada pengiriman Telegram dalam pengujian ini.
