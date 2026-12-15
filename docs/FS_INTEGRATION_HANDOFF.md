# Handoff FS: integrasi data DS dan chatbot — 15 Desember 2026

**Status:** implementasi telah diuji di Docker lokal dan disiapkan sebagai draft PR lintas repo atas persetujuan pengguna. Belum merge atau deploy. Operasi VPS ditangani FS.

## 1. Kesepakatan struktur data

**Nama tabel dan kolom database FS menjadi acuan. Importer/adapter menyesuaikan data DS ke database tersebut.** File sumber DS tetap dipertahankan untuk audit dan kebutuhan model.

Tidak ada rename tabel/kolom operasional. Pekerjaan impor DS ini juga tidak menambahkan tabel, kolom, atau migration baru. Eksperimen tabel referensi DS yang sempat dibuat di replika lokal sudah dilepas; definisi tabel/kolom sudah dibandingkan dengan backup sebelum perubahan dan hasilnya sama.

## 2. Hasil perubahan data lokal

| Data sumber DS | Jumlah |
| --- | ---: |
| Bahan | 61 |
| Resep | 20 |
| Komposisi resep | 211 |
| Toko | 16 |
| Penawaran bahan–toko | 436 |

Hasil impor:

- Seluruh 61 bahan DS sudah memiliki pemetaan ke ID Master Bahan.
- Master lokal sekarang berisi **63 bahan**: 14 bahan lama tetap ada dan 49 bahan baru ditambahkan. Dua bahan lama dipertahankan terpisah; tidak digabung secara paksa ke varian DS.
- Ditambahkan 16 toko dan 362 relasi bahan–toko berdasarkan observasi tersedia dengan harga terbaru valid pada dataset demo.
- ID, nama, stok, batas minimum, dan satuan dari 14 bahan lama dipertahankan.
- Seeder dapat dijalankan ulang tanpa menambah bahan, toko, relasi, atau saldo awal yang sama untuk kedua kalinya.

**Data resep, harga, dan stok latihan tetap simulasi, bukan kondisi operasional Sultaf.** Saldo awal 49 bahan baru dibuat untuk demo lokal, bukan diberikan oleh DS/mitra. Pembentukannya memakai rata-rata komposisi per porsi, asumsi 40 porsi per hari, persediaan 3–6 hari, dan minimum satu hari. Setiap bahan baru mendapat satu `StockMovement` IN berlabel simulasi.

## 3. Pemetaan ke kolom database FS

| Kolom sumber DS | Penyimpanan/pemetaan pada integrasi lokal |
| --- | --- |
| `id_bahan` | Kode referensi DS → `BahanBaku.id`; tidak mengganti primary key |
| `nama_bahan` | `BahanBaku.nama` untuk bahan baru; nama bahan lama dipertahankan |
| `kategori` | `BahanBaku.jenis`; tidak mengganti enum operasional `BahanBaku.kategori` |
| `satuan_baku` | `BahanBaku.satuan` untuk bahan baru; satuan stok lama tetap dipertahankan |
| `id_toko` | Kode referensi DS → `Toko.id` |
| `nama_toko` | `Toko.nama` |
| `alamat` | `Toko.alamat` |
| `link_maps` | `Toko.linkToko` |
| Pasangan bahan–toko yang lolos filter | `BahanToko.bahanId` dan `BahanToko.tokoId` |
| Alias, spesifikasi, resep, komposisi, harga, dan sumber | Metadata JSON pada `Pengaturan.nilai`, dengan `kunci = local.ds.reference.v1` |

Metadata memakai ID operasional seperti `bahanId` dan `tokoId`, menyimpan kode DS sebagai referensi, serta menyertakan label simulasi dan checksum sumber. Penyimpanan JSON ini adalah mekanisme referensi **demo lokal** dalam tabel yang sudah tersedia; penerapannya untuk produksi perlu direview bersama FS.

Satuan resep dan satuan gudang dibedakan. Contohnya, resep `4.500 g` tidak berarti stok gudang `4.500 kg`. Impor ini tidak mengubah satuan transaksi lama. Konversi roti pita pada R009/B056 yang belum sah dari sumber DS tetap `null` dengan penanda `konversi_tidak_sah`; angkanya tidak ditebak.

Harga historis dan observasi tidak tersedia tetap memiliki status sumbernya. Keberadaan penawaran demo tidak membuktikan harga/ketersediaan toko saat ini.

## 4. Dampak pada chatbot dan kontrak FE

Masalah sebelumnya: bahan resep belum ada di master atau namanya berbeda, sehingga item diberi penanda **“cek Master Bahan”**.

Sekarang:

- Nama baku DS dan alias dicocokkan ke ID bahan operasional. Contoh alias yang diuji: `kayumanis` dan `cengkih`.
- Draft **Nasi Kebuli Kambing 30 porsi** menghasilkan 17 item; semuanya terhubung ke bahan dan toko, tanpa penanda “cek Master Bahan”.
- Keranjang aktif yang semula belum terhubung dapat dicocokkan ke master. Versi keranjang dinaikkan dan tiket pengiriman lama dibatalkan ketika keranjang diperbaiki.
- Snapshot pengajuan yang sudah dibuat tetap dipertahankan. Pesan/pengajuan historis dapat tetap memiliki penanda lama; tidak ditulis ulang agar riwayat persetujuan tetap utuh.
- Kontrak kolom barang FE yang sudah ada tetap dipakai: `id`, `nama`, `jenis`, `stock`, `min_stok`, `satuan`, dan `toko`.
- Draft dan keranjang tidak otomatis mengubah stok atau membuat transaksi pembelian.

Alur role tetap:

**Koki → draft/keranjang → ajukan ke Manajemen → ACC atau tolak → jika ACC, tinjau pratinjau → konfirmasi Manajemen → Telegram.**

Pengajuan chatbot **belum dihubungkan ke tab Pesanan FS**, sesuai penundaan fitur tersebut. Koki tidak dapat menyetujui atau mengonfirmasi pengiriman sendiri.

## 5. File API yang perlu direview FS

Basis perubahan: repo **Asah_API**, commit `4c7ddf5`, Express/Joi.

| File | Peran |
| --- | --- |
| `src/seedDsReference.mjs` | Importer lokal, pemetaan kode DS, saldo awal demo, dan metadata sumber |
| `src/routes/materialCatalog.ts` | Pencocokan nama baku/alias DS ke master operasional |
| `src/routes/chatCart.ts` | Menghubungkan bahan resep dan input pengguna ke keranjang |
| `src/routes/chatInventory.ts` | Memakai pencocokan yang sama untuk klarifikasi jumlah bahan |
| `docs/DS_IMPORT_LOCAL.md` | Detail pemetaan dan cara mengulang impor lokal |
| `docs/AE_INTEGRATION.md` | Kontrak integrasi AE, role, forecast, dan approval |

Importer dibatasi ke host Docker `sultaf-vps-local-pg`, database `sultaf_replica`, dan `SULTAF_LOCAL_DEMO_DATA=1`. Pencocokan alias dari metadata latihan juga aktif pada mode demo lokal tersebut. **Seeder ini belum disiapkan untuk dijalankan langsung di produksi.**

Payload impor dibentuk dari lima CSV paket DS: `katalog_bahan.csv`, `resep_standar.csv`, `komposisi_resep.csv`, `toko.csv`, dan `penawaran_terkini.csv`. Checksum sumber tercatat pada laporan tes.

### Bedakan dari migration chatbot sebelumnya

Pekerjaan data DS di atas tidak menambah migration. Paket chatbot sebelumnya tetap memiliki dua migration terpisah yang perlu direview FS:

- `20261213160000_chat_cart`
- `20261215060000_chat_purchase_request`

Keduanya untuk keranjang dan pengajuan persetujuan, bukan untuk mengganti nama kolom agar mengikuti DS. Jangan menganggap seluruh paket integrasi bebas migration hanya karena impor data DS tidak memerlukan migration baru.

## 6. Hasil pengujian

| Pemeriksaan | Hasil |
| --- | --- |
| Cakupan dan checksum data DS | Lulus |
| Pemetaan 61 bahan, alias, satuan, dan konversi yang belum diketahui | Lulus |
| ID/nama/stok/satuan 14 bahan lama tetap | Lulus |
| Definisi tabel/kolom dibanding backup sebelum perubahan DS | Sama, 20 tabel diperiksa |
| Seeder ulang tanpa duplikasi data/saldo awal | Lulus |
| Draft Kebuli 17 bahan terhubung, tanpa penanda master | Lulus melalui API dan browser lokal |
| Alias `kayumanis` dan `cengkih` | Lulus |
| Draft/keranjang tidak memutasi inventaris | Lulus |

Delapan pemeriksaan penyesuaian data lulus. Lima kelompok regresi backend juga lulus setelah perubahan ini: pengajuan/approval, konteks DeepSeek, rekomendasi supplier yang kedaluwarsa, 20 pertanyaan luar domain, dan sentimen sesuai artefak. Typecheck API lulus.

Pada UAT sebelumnya, 13 pemeriksaan login Koki/Manajemen dan alur pengajuan lulus: pengajuan #13 terkirim sebagai satu pesan simulasi ke **SultafGrup** setelah ACC dan konfirmasi Manajemen; pengajuan #14 ditolak. Replay kode tidak mengirim ulang. Pengujian data DS terbaru **tidak mengirim pesan Telegram tambahan**.

Bukti dalam paket review lokal:

- `evidence/ds-alignment-tests.json`
- `evidence/local-task-verification.json`
- `evidence/local-uat-delivery-20261215.json`

## 7. Yang dibutuhkan dari tim FS

1. Review pemetaan pada bagian 3: database FS tetap sumber ID, nama kolom, satuan stok, dan transaksi.
2. Review penggunaan metadata `Pengaturan` untuk demo lokal. Sepakati cara sinkronisasi referensi DS bila nanti digunakan pada deployment bersama.
3. Review kontrak FE/API dan dua migration keranjang/pengajuan sebagai pekerjaan terpisah dari impor data DS.
4. Coba alur Koki → Manajemen → pratinjau di environment integrasi tim; gunakan grup uji untuk pengiriman yang disepakati.
5. Setelah review, sepakati branch/PR, versi tiap repo, konfigurasi environment, backup, dan urutan rilis.

Pengguna telah menyetujui pembuatan draft PR GitHub untuk review tim. Perubahan VPS belum diizinkan pada pekerjaan ini; data simulasi dan saldo awal demo tidak otomatis dibawa ke database produksi.

## 8. Pembagian pekerjaan rilis melalui GitHub

Pengguna memilih alur kolaborasi melalui GitHub; operasi VPS ditangani tim FS. Perubahan disiapkan melalui branch dan draft PR, direview tim, lalu diterapkan oleh FS setelah versi rilis disepakati. Dokumen ini tidak menjadi instruksi menjalankan perubahan langsung di VPS.

Acuan database/API yang sudah diperiksa pada repo API:

- `prisma/schema.prisma`: model Prisma yang dipakai aplikasi.
- `DATABASE.md`: relasi dan perilaku transaksi database.
- `schema.sql` / `schema.postgres.sql`: snapshot SQL untuk diperiksa konteks/versinya; bukan pengganti riwayat migration Prisma.
- `docker-compose.yml`: service `api`, `network_mode: host`, konfigurasi `.env`, `PORT=3010`, dan volume persisten konteks chat.

**Port 3010 adalah port HTTP API.** Compose tersebut tidak mendefinisikan service PostgreSQL. Alamat/port database ditentukan oleh `DATABASE_URL`, sehingga tidak diasumsikan sama dengan port API.

Sebelum FS menerapkan perubahan skema atau impor pada database target, buat backup dan pastikan backup dapat dipakai untuk pemulihan. Backup replika lokal sudah dibuat sebelum pekerjaan data ini; backup lokal tersebut tidak menggantikan backup database VPS yang akan diambil FS menjelang rilis.

Urutan rilis oleh FS setelah PR disetujui: catat commit/image saat ini → backup database dan volume persisten → review migration yang relevan → build/update Compose dari commit yang disepakati → uji health dan alur Koki–Manajemen–Telegram → catat hasil serta prosedur rollback. Data demo tidak otomatis diimpor ke produksi. Tidak ada langkah operasi VPS dalam urutan ini yang sudah dijalankan oleh pekerjaan lokal.
