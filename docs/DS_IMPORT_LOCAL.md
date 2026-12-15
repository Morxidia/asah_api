# Impor DS ke struktur database FS — uji lokal

## Keputusan kontrak

Nama tabel dan kolom database FS tetap menjadi acuan. File sumber DS tidak perlu diubah; importer memetakan isinya ke `BahanBaku`, `Toko`, `BahanToko`, dan metadata konfigurasi yang sudah tersedia. Perubahan ini tidak menambahkan migration/schema DS.

| Sumber DS | Target database FS |
| --- | --- |
| id_bahan | referensi kode DS → BahanBaku.id, tersimpan dalam metadata |
| nama_bahan | BahanBaku.nama untuk bahan baru; nama bahan lama dipertahankan |
| kategori | BahanBaku.jenis; tidak mengganti enum kategori operasional PENTING/ON_DEMAND |
| satuan_baku | BahanBaku.satuan hanya untuk bahan baru; satuan bahan lama tetap |
| id_toko | referensi kode DS → Toko.id |
| nama_toko / alamat / link_maps | Toko.nama / alamat / linkToko |
| pasangan bahan-toko tersedia dan harga terbaru valid | BahanToko.bahanId / tokoId |
| alias, resep, komposisi, harga, sumber | Pengaturan.kunci=local.ds.reference.v1, nilai JSON berlabel synthetic_demo |

Kode DS bukan primary key pengganti. Gram pada satuan resep tidak diperlakukan sebagai kilogram stok. Nilai kosong konversi roti pita R009/B056 tetap null dengan flag konversi_tidak_sah. Harga lama dan observasi tidak tersedia tidak dipromosikan menjadi hubungan pasok terkini.

## Dataset dan perubahan data

Dataset terdiri dari 61 bahan, 20 resep, 211 komposisi, 16 toko, 436 penawaran. Ada 61 bahan DS yang dipetakan ke master operasional; total master lokal 63 karena dua bahan lama tetap dipertahankan terpisah. Impor pertama menambah 49 bahan dan 16 toko serta 362 relasi. Stok, nama, ID dan satuan dari 14 bahan lama tetap sama.

Saldo awal untuk 49 bahan baru adalah simulasi lokal buatan, bukan stok DS/mitra. Generator memakai rata-rata komposisi per porsi × asumsi 40 porsi per hari, persediaan 3–6 hari dan minimum satu hari; bahan hitungan dibulatkan ke atas. Ada satu StockMovement IN berlabel simulasi per bahan baru. Seeder ulang tidak menambah stok atau histori lagi.

Metadata menyimpan checksum sumber dan pemetaan dengan nama internal seperti bahanId/tokoId. Ini referensi demo dalam tabel Pengaturan yang sudah ada, bukan skema relational produksi baru. Source resep/harga tetap dapat diaudit pada CSV DS. Persetujuan lama tetap snapshot; tidak ditulis ulang. Keranjang yang masih aktif boleh dicocokkan ke master, dengan versi keranjang dinaikkan dan tiket lama dibatalkan.

## Menjalankan ulang lokal

Backup PostgreSQL terlebih dahulu. Pastikan target Docker `sultaf-vps-local-pg` / database `sultaf_replica`. Importer menolak host/database lain dan memerlukan `SULTAF_LOCAL_DEMO_DATA=1`.

Salin payload dari workspace `.sultaf-vps-local/ds-reference-seed.json` ke `/tmp/ds-reference-seed.json` dalam container API, lalu jalankan `node src/seedDsReference.mjs /tmp/ds-reference-seed.json`. Payload dibentuk dari lima CSV di handoff/paket_ai_engineer repo DS. File environment/backup tidak masuk Git.

## Verifikasi

Delapan pemeriksaan integrasi lokal lulus: cakupan/checksum DS, mapping/alias/satuan/konversi kosong, ID/nama/stok lama tetap sama, definisi tabel/kolom identik dengan backup sebelum perubahan DS, idempotensi seeder, 17 bahan draft Kebuli terhubung tanpa cek Master Bahan, alias kayumanis/cengkih, serta draft tidak memutasi inventaris.

Backup sebelum impor dan sebelum penyesuaian kembali ke skema FS tersedia pada workspace lokal. Tabel referensi DS yang sempat dibuat dalam eksperimen lokal sudah dilepas, termasuk dua kolom tambahan, dan migration eksperimen yang belum dirilis dibatalkan hanya pada replika lokal. Dua migration keranjang/pengajuan yang sebelumnya sudah direncanakan tetap menjadi perubahan tersendiri untuk review; pekerjaan data DS ini tidak menambah migration baru.

VPS dan GitHub tidak diubah. Tidak ada pesan Telegram tambahan dikirim pada pengujian data ini.
