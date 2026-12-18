# Integrasi lokal perubahan FS dan pemisahan toko AI

Basis GitHub API: `4bd85c5`; FE: `d5b7b79`. API main digabungkan ke branch lokal `local/sync-store-ai` bersama patch sebelumnya. Konflik snapshot SQL diselesaikan mengikuti perubahan PostgreSQL tim; snapshot baru dihasilkan dari Prisma. Perubahan harga BahanToko, Restock.pesananId, RestockItem.tokoId dan enum draft/ordered/completed dipertahankan.

## Kontrak baru

- Toko: `id`, `nama` unik, `jenis`, `telp`, `status` boolean, `created_at`.
- TokoAI: FK unik `tokoId`, profil publik/alamat/link, publicId, rating dan jumlah penilaian, sumber/tanggal/verifikasi, nlpRingkasan dan llmRingkasan.
- UlasanToko: FK `tokoAiId`, ID anotasi string, teks/jenis teks/sumber/tanggal, rating ulasan nullable, label manual dan hasilNlp.
- GET /api/toko tetap array enam field; GET/POST/PUT tidak mengirim atribut AI. Daftar memuat toko aktif maupun nonaktif untuk pengelolaan. Semua pemilih/transaksi menggunakan status=true.
- GET /api/ai/toko (limit/offset), /api/ai/toko/:tokoId, /api/ai/toko/publik/:publicId mengirim detail AI. Hanya X-API-Key=AI_SUPPLIER_API_KEY; JWT FE ditolak.
- Data scraper diimpor melalui src/importPublicSuppliers.mjs ke profil/ulasan terhubung; nama/ID transaksi tidak diganti. Kandidat baru dibuat nonaktif agar perlu aktivasi Manajemen sebelum transaksi.

## Migrasi dan data lokal

Backup lokal dibuat sebelum migrasi: `.sultaf-vps-local/backups/before_toko_ai_20261218_220733.sql`. Migrasi baru `20261219010000_toko_ai_relation` dijalankan setelah seluruh migrasi teman FS. Pada replika, dua tabel kandidat sudah dibuat manual sebelumnya; bentuk kolom/FK serta kelengkapan 25 profil/59 anotasi diperiksa, baru migrasi lama ditandai applied. Jangan melakukan baseline ini di database lain tanpa pemeriksaan yang sama.

Hasil: 44 baris Toko (19 aktif, 25 kandidat nonaktif), 44 TokoAI, 59 UlasanToko. ID toko dan referensi transaksi lama dipertahankan. Kolom AI lama benar-benar dipindah dari Toko; tabel SupplierReview dan kandidat sementara dihapus setelah backfill. Tidak ada pengiriman Telegram pada tes ini. Rollback memerlukan restore backup dan image lama; jangan rollback kode saja setelah skema berubah.

## Verifikasi

- Typecheck API dan build FE dengan Node 26 lulus.
- Importer diuji dua kali terhadap payload sumber yang sama: tidak mengubah ID/status toko dan tetap 44 profil/59 anotasi.
- test:supplier-contract: GET/POST/PUT hanya enam field, route publik lama tidak tersedia.
- test:adapter diperbarui dari harness handleChat pra-Express menjadi tes modul adapter saat ini: konteks, isolasi user, penerimaan saran supplier, respons invalid, retry, bukti NLP, penolakan ID rekaan, fallback offline dan filter supplier aktif.
- test-store-ai-local.mjs: skema/jumlah/relasi, auth/key, role CRUD, status boolean ketat, partial update, 409 nama duplikat, blok supplier nonaktif, endpoint harga/pesanan/penerimaan dan konteks stok aman → bahaya. Toko uji dibersihkan setelah tes.
- Playwright ke localhost:5201 pada 390x844: Manajemen membuka form jenis/telp/status; Koki hanya melihat daftar tanpa tombol tambah. Keduanya tanpa pageerror.

Perubahan kontrak ini harus dibawa bersama patch FE. FE lama yang masih mengirim alamat/linkToko belum kompatibel untuk create karena jenis wajib. Jangan deploy API sendiri. Repo AE/DS tidak perlu mengganti pembacaan tabel secara langsung: API tetap menyuplai payload grounding; endpoint AI baru tersedia untuk konsumsi server berikutnya. Fetch repo AE/DS dilakukan untuk inventaris update; perubahan lokal keduanya dipertahankan dan tidak di-reset.

Implementasi dan migrasi diuji di laptop. Rilis melalui PR API dan FE yang saling bergantung; pengujian lokal ini tidak melakukan merge atau deploy VPS. Skema lengkap dan panduan migrasi: [STORE_AI_SCHEMA.md](STORE_AI_SCHEMA.md).
