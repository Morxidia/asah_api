# Handoff Full Stack — Integrasi Sultaf API ↔ AE

**Status:** usulan kontrak untuk disepakati tim Full Stack dan AE. Dokumen ini mengacu pada [snapshot Asah_API yang diperiksa](https://github.com/Morxidia/Asah_API/tree/33ef3b8c6a543e9d43d134ba4f0639a926cc6193) dan [kontrak AE di repo ini](API_CONTRACT.md). Konfirmasi commit yang aktif di staging sebelum integrasi.

## 1. Pembagian tanggung jawab

| Pemilik | Tanggung jawab |
| --- | --- |
| FE | Login, widget chat, tampilan sumber, edit draft, dan konfirmasi pengguna. |
| Asah_API | JWT dan role, data PostgreSQL, riwayat percakapan, validasi draft, transaksi pesanan, serta pemanggilan AE. |
| Asah_AE | Interpretasi pesan, RAG, kalkulasi draft dari snapshot yang diterima, dan proyeksi simulasi. |
| BE | Sepakati perannya setelah dibandingkan dengan Asah_API. Bila ada rute bisnis yang sama, tunjuk satu pemilik per rute dan satu jalur penulisan pesanan. |
| DS | Rilis skema data, dataset, artefak model, versi, dan bukti evaluasi. |

Alur yang diusulkan adalah **Browser → layanan API bisnis → AE internal**. Tabel di bawah memakai **Asah_API sebagai pemilik API bisnis** sesuai snapshot yang diperiksa. Bila tim memilih BE sebagai pemilik, pindahkan tanggung jawabnya secara eksplisit dan sesuaikan letak adapter.

## 2. Kontrak browser ↔ Asah_API

- Pertahankan `POST /api/chat`, `Authorization: Bearer <JWT>`, dan request `{"pesan":"..."}` untuk widget yang sudah ada. Repo API saat ini mengembalikan `{"jawaban":"..."}` dari handler berbasis kata kunci.
- Tambahkan field opsional secara kompatibel setelah FE dan API menyepakati skema. Usulan field request adalah `conversationId`. Usulan field respons adalah `conversationId`, `outcome`, `draft`, `sources`, dan `dataLabel`. Pertahankan `jawaban` sebagai teks. Adapter API memetakan field AE seperti `data_label` ke skema FE.
- Terapkan izin di API untuk setiap permintaan. **KOKI** dan **MANAJEMEN** bisa chat. **LOGISTIK** memakai alur pesanan dan checklist sesuai izinnya. Pulihkan percakapan hanya setelah API memeriksa kepemilikan dan akses pengguna.
- API membuat ID percakapan dan menyimpan konteks per pengguna. Untuk interpretasi, kirim maksimal enam pesan pengguna sebelumnya, maksimal 500 karakter per pesan, dari percakapan yang sama. Simpan state penting seperti ID bahan, satuan, menu, dan versi draft di API. `session_id` di AE hanya menyimpan state sementara di memori.
- Buat pesanan melalui jalur konfirmasi yang terautentikasi, misalnya memakai rute pesanan yang sudah ada. API memvalidasi ulang draft dan penawaran terhadap DB sebelum transaksi. Gunakan idempotensi di API agar refresh, klik ganda, atau retry tidak membuat pesanan kedua. Telegram hanya dijalankan setelah konfirmasi terpisah dan keberhasilannya dicatat dari status pengiriman.

## 3. Kontrak Asah_API ↔ Asah_AE

Semua rute AE `/api/v1/*` menggunakan `X-Service-Token` dan JSON. Tambahkan `GENAI_SERVICE_URL` dan `GENAI_SERVICE_TOKEN` ke konfigurasi **server Asah_API** saat adapter dibuat. Token caller harus cocok dengan `GENAI_SERVICE_TOKEN` di AE. Browser tidak memegang token antar-service.

### Interpretasi

Panggil `POST /api/v1/assistant/interpret` dengan contoh di bawah. Hasilnya memuat `action`, `message`, dan `source_type` sesuai rute. Gunakan allowlist aksi di sisi API. Anggap output LLM sebagai niat pengguna dan validasi lagi setiap parameter.

```json
{
  "message": "Kalau bahan tadi habis, menu apa yang terdampak?",
  "recent_requests": ["Cek stok daging kambing"],
  "routing_mode": "actions",
  "public_supplier_directory": true
}
```

Aktifkan `public_supplier_directory` setelah adapter mendukung `source_type=supplier`. Tabel ini merangkum penanganan aksi yang perlu diimplementasikan.

| Aksi | Penanganan API |
| --- | --- |
| `stock`, `available`, `empty`, `low`, `catalog` | Baca stok, satuan, dan minimum dari PostgreSQL. Bedakan stok nol dan stok di bawah minimum. |
| `supplier`, `orders`, `incoming`, `usage` | Baca data toko terdaftar atau transaksi dari DB sesuai role. Untuk supplier, cocokkan relasi bahan–toko. |
| `menu_impact` | Cocokkan bahan ke komposisi resep yang terverifikasi. Jika komposisi operasional belum ada, nyatakan keterbatasannya. Resep RAG simulasi boleh ditampilkan dengan label simulasi. |
| `knowledge` | Panggil `POST /api/v1/assistant/knowledge` dengan `message` dan `source_type`. Teruskan `sources[]`. Untuk pemasok publik, `url` dan `rating_url` bisa tersedia. |
| `draft` | Kirim snapshot ke `POST /api/v1/procurement/generate`. Jika pesan masih tanpa bahan atau jumlah, minta rincian sebelum memanggil generate. |
| `forecast` | Panggil `POST /api/v1/stock/forecast`. Pisahkan stok aktual dari hasil proyeksi dan tampilkan `data_label=synthetic_demo` selama histori masih simulasi. Gunakan `material_names` jika nama dari katalog sudah berhasil dicocokkan. |
| `telegram` | Tampilkan pratinjau dan minta konfirmasi. Jika memakai tiket AE, validasi kepemilikannya di API sebelum `POST /api/v1/actions/execute`. Tampilkan `mocked` sebagai pratinjau dan `sent` sebagai terkirim. |
| `menu_list`, `menu_sales` | Gunakan data menu dan penjualan jika tersedia. Sampaikan data belum tersedia jika DB belum punya sumber yang relevan. |
| `greeting`, `clarify`, `out_of_scope`, `unavailable` | Kembalikan jawaban yang sesuai, termasuk opsi input manual saat layanan AI gagal. |

### Draft dan pemetaan ID

Asah_API sekarang memakai **ID integer** untuk bahan dan toko. Kontrak AE untuk `catalog[].id_bahan`, `supplier_offers[].id_bahan`, dan `supplier_offers[].id_toko` mengharuskan **UUID**. Terapkan pemetaan stabil dua arah di adapter, misalnya UUID deterministik dengan namespace tetap dan jenis entitas terpisah. Gunakan mapping yang sama di katalog, resep, penawaran, dan saat membaca balik draft. Validasi setiap UUID hasil terhadap snapshot dan DB. Bila tim memilih mengganti tipe ID pada kontrak AE, versi kontrak dan fixture harus dimigrasikan bersama.

Contoh berikut *valid secara skema* dan memakai data fixture. Pada staging, isi berdasarkan snapshot DB.

```json
{
  "message": "Tolong beli 4,5 kg daging kambing",
  "catalog": [
    {
      "id_bahan": "12b56f9e-09a6-4d62-9d7e-6a87457747eb",
      "nama_bahan": "Daging kambing",
      "satuan": "g",
      "aliases": ["daging kambing"]
    }
  ],
  "recipes": [],
  "supplier_offers": []
}
```

- `catalog` wajib berisi 1–500 bahan. Semua referensi bahan pada resep dan penawaran harus ada di katalog. Kirim penawaran hanya jika harga, satuan, dan status ketersediaannya diketahui.
- Respons generate memakai `assistant_message`, `outcome`, `draft_items[]`, dan `total_estimated_cost_idr`. API memetakan `assistant_message` ke `jawaban` untuk FE. Setelah normalisasi, **4,5 kg = 4.500 g** pada contoh ini.
- `id_toko=null` atau `estimated_cost_idr=null` berarti pilihan toko atau estimasi belum bisa dibuat. FE tampilkan status tersebut dan minta data yang dibutuhkan sebelum transaksi. ID direktori `JOG-xx` dan ID demo seperti `T01` perlu pemetaan eksplisit jika suatu profil resmi dimasukkan ke DB.
- Label UI yang perlu dipertahankan adalah `caller_context` untuk snapshot caller pada respons chat yang relevan, `public_directory` untuk profil publik, dan `synthetic_demo` untuk simulasi. Endpoint generate punya bentuk respons sendiri dan tidak membawa `data_label`. Direktori publik bisa memberi kandidat dan sumber rating. Ketersediaan, harga, serta kemampuan antar harus dikonfirmasi dari penawaran aktual.

### Error, timeout, dan log

| Kondisi | Respons yang diharapkan |
| --- | --- |
| JWT/role pengguna gagal | API mengembalikan `401` atau `403` sesuai kasus. |
| AE `401` atau token server belum dikonfigurasi | API mencatat kegagalan konfigurasi dan memberi pesan layanan tidak tersedia ke pengguna. |
| Payload pengguna tidak valid atau aksi belum dikonfirmasi | API menampilkan pesan validasi dan mempertahankan form agar bisa diperbaiki. Kesalahan payload adapter ditangani sebagai kegagalan integrasi. |
| AE sibuk, timeout, atau `unavailable` | Beri opsi input manual. Terapkan batas waktu panggilan dan hormati `Retry-After` jika ada. Retry otomatis hanya untuk baca/interpretasi yang aman. |
| `no_source` atau `needs_clarification` | Tampilkan pertanyaan lanjutan atau keterangan data belum tersedia. |

Log minimal memuat ID korelasi, aksi, latensi, status HTTP, dan `generation_mode` jika ada. Teruskan `X-Request-ID` AE bila diterima. Simpan log tanpa JWT, token layanan, atau isi percakapan sensitif.

## 4. Yang AE butuhkan dari tim Full Stack

Balikin hasilnya di PR atau issue integrasi supaya FE, API/BE, dan AE bisa merujuk ke keputusan yang sama.

### Sebelum mulai coding

- [ ] **Pembagian repo dan penanggung jawab.** Kirim link dan branch FE, BE, dan API yang akan diintegrasikan. Sebutkan service yang dipanggil FE, service yang memanggil AE, serta pemilik validasi role, riwayat chat, migrasi DB, dan transaksi pesanan.
- [ ] **Keputusan kontrak ID.** Konfirmasi apakah adapter API akan memetakan ID integer bahan dan toko ke UUID stabil, atau apakah tim mengusulkan revisi skema AE. Sertakan contoh pemetaan bahan dan toko sampai ID yang dipakai untuk menyimpan pesanan.
- [ ] **Contoh data yang sudah disamarkan.** Kirim satu snapshot katalog dengan stok, minimum, dan satuan, satu resep dengan komposisi bila tersedia, dan contoh relasi bahan–toko beserta penawaran. Tandai field yang belum tersedia, terutama harga, ketersediaan, dan resep operasional. Sertakan satu contoh draft yang diharapkan dari snapshot tersebut.
- [ ] **Kontrak widget dan konfirmasi.** Kirim bentuk request/response `POST /api/chat` yang akan dipakai, bentuk ID percakapan, dan rute yang menyimpan pesanan setelah pengguna konfirmasi. Cantumkan perubahan field yang perlu diakomodasi AE.

Kalau implementasi belum mulai, kirim **pembagian repo dan keputusan kontrak ID** dulu. Contoh payload bisa menyusul sebelum adapter ditulis.

### Setelah adapter tersedia di staging

- [ ] **Bukti integrasi.** Kirim link PR, URL staging, dan commit atau tag image FE, API/BE, dan AE yang diuji. Sertakan hasil uji browser untuk Koki dan Manajemen, penolakan chat untuk Logistik, serta verifikasi bahwa pesanan baru dibuat setelah konfirmasi dan tidak ganda saat konfirmasi diulang.
- [ ] **Blocker yang perlu ditangani AE.** Untuk tiap masalah, tulis langkah reproduksi, endpoint, request dan respons tersanitasi, HTTP status, ID korelasi bila ada, serta hasil yang diharapkan. Hilangkan JWT, token layanan, kredensial database, dan data pengguna sebelum melampirkan bukti.

## 5. Container dan urutan serah-terima

1. **API dan AE di lokal.** Sepakati skema publik dan internal, mapping ID dan field unit/offer, serta siapa pemilik transaksi. Verifikasi payload memakai [OpenAPI AE](api-contract.json) dan `/openapi.json` pada versi AE yang dipilih.
2. **Compose staging.** Tambahkan Dockerfile untuk layanan runtime dan satu file Compose yang mem-pin versi FE, API/BE, dan AE. Pada jaringan Compose, contoh URL AE adalah `http://ae:8000` jika nama service-nya `ae`. Gunakan `/api/health` untuk liveness API, `/health` untuk AE, dan uji kesiapan DB terpisah. Jalankan migrasi Prisma sebagai langkah rilis dengan `prisma migrate deploy` setelah target database dan backup diverifikasi. Simpan konfigurasi dan secret di VPS.
3. **Cutover.** Uji role dan transaksi lewat browser staging. Rekam versi image, hasil migrasi, serta cara kembali ke versi sebelumnya. Alihkan domain produksi setelah tes wajib lulus.

### Kriteria lulus sebelum deploy ke produksi

- [ ] Koki dan Manajemen bisa meminta stok dari DB. Logistik ditolak apabila langsung memanggil `POST /api/chat`.
- [ ] Dua pengguna tidak saling membaca konteks. Pertanyaan lanjutan *menu apa yang terdampak?* memakai bahan dari sesi yang sesuai.
- [ ] Menyebut porsi dengan catatan tambahan tetap memakai menu sebelumnya. Permintaan dua bahan dengan catatan nama menu tetap membuat draft dua bahan.
- [ ] Direktori publik menyertakan sumber. Kandidat dengan rating lama, stok tidak diketahui, dan penawaran aktual tampil dengan status yang benar.
- [ ] Tanpa konfirmasi, DB tidak mendapat pesanan atau perubahan stok. Ulangi satu konfirmasi dan cek jumlah pesanan tetap satu.
- [ ] Matikan AE di staging dan pastikan input manual tetap bisa dipakai. Uji Telegram dalam mode tiruan sebelum memakai grup uji sungguhan.
- [ ] Lampirkan URL staging, versi image, dan contoh request/response yang sudah disamarkan ke PR integrasi.

Bukti awal ada di [100 skenario dan laporan AE](role-scenario-report.md). Hasil lokal saat ini **65/100 skenario lulus**. Uji ulang kasus yang gagal dan jalankan alur browser setelah adapter dihubungkan.
