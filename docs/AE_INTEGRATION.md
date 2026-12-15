# Integrasi AE dan supplier publik

Adapter ini menyambungkan chat API ke layanan FastAPI AE. Perubahan dasarnya telah dipasang di VPS pada 12 Desember 2026. Versi repository juga mempertahankan perubahan alur pesanan dari branch main terbaru. Tinjau perubahan tersebut sebelum rilis ulang dari GitHub.

## Menjalankan

Gunakan Node.js yang mendukung TypeScript native seperti image Node 26 pada Dockerfile. Isi DATABASE_URL, JWT_SECRET, API_KEY dan variabel GENAI pada environment server.

```bash
npm ci
npm run typecheck
npm run test:adapter
npx prisma migrate deploy
npm start
```

GENAI_SERVICE_URL pada VPS saat ini adalah http://127.0.0.1:8000 karena container API memakai host networking. GENAI_SERVICE_TOKEN harus cocok dengan konfigurasi AE. Konfigurasi Compose memasang volume untuk .local_data/chat-context.

## Kontrak chat

POST /api/chat menerima JWT pengguna melalui Authorization Bearer. KOKI dan MANAJEMEN boleh mengakses chat. LOGISTIK mendapat 403. Field pesan wajib berupa string maksimal 1.000 karakter. conversationId opsional, maksimal 80 karakter huruf, angka, underscore atau tanda hubung.

```json
{
  "pesan": "Rekomendasi supplier daging ayam di Jogja beserta ratingnya",
  "conversationId": "belanja-ayam-001"
}
```

Respons mempunyai jawaban, action, conversationId, requestId dan dataLabel. Field draft, outcome dan cart tersedia sesuai aksi. Request ID juga ada pada header X-Request-ID dan diteruskan ke AE untuk pencocokan log.

API menyimpan enam pesan pengguna terakhir per userId dan conversationId dalam file persisten. Saat conversationId kosong, percakapan memakai default yang terpisah per pengguna. Gunakan ID baru untuk percakapan baru. Riwayat penuh dan deployment multi-instance membutuhkan penyimpanan bersama.

## Prediksi stok untuk Manajemen

`GET /api/v1/inventory/forecast` memakai autentikasi backend dan hanya mengizinkan peran Manajemen. Query opsional mencakup `search` (maksimal 100 karakter), `page` (1–10000), dan `demo` (boolean). Respons berisi `items`, `total`, `horizonDays`, `forecastStatus`, dan `demoEnabled`.

Stok dan batas minimum aktual dibaca dari PostgreSQL. Mode standar mengembalikan `insufficient_history` dan `projection: null` karena forecast berbasis histori aktual belum tersedia di integrasi ini. Mode demo memerlukan `SULTAF_STOCK_FORECAST_DEMO=1`. Backend memanggil FastAPI `POST /api/v1/stock/forecast` dan hanya menerima `synthetic_demo`. Jika AE gagal, `forecastStatus` menjadi `unavailable`. Simulasi hanya berjalan atas permintaan eksplisit dari halaman atau chat. Kuantitas keranjang harus disebutkan pengguna.

`SULTAF_TELEGRAM_PREVIEW_ONLY=1` mengaktifkan pratinjau tanpa pengiriman pada lingkungan uji.

## Supplier dan migrasi

Migrasi 20261212160000_public_suppliers menambah metadata sumber, rating dan ringkasan NLP/LLM di Toko, serta membuat tabel SupplierReview. Produksi sudah menerapkan migrasi dan mengimpor data.

Dataset memuat 25 kandidat publik, 14 rating bersumber dan 59 anotasi parafrasa dari 52 ulasan. Kandidat ditandai PUBLIC_CANDIDATE. Rating merupakan snapshot dengan URL dan tanggal akses. Rating kosong tetap null. Catatan negatif manusia disimpan terpisah dari prediksi NLP eksperimen.

Impor data ke database baru setelah migrasi.

```bash
node src/importPublicSuppliers.mjs data_science/supplier_jogja/import_payload.json
```

Importer memakai upsert dan transaksi. Impor ulang mempertahankan jumlah profil dan anotasi. Payload menyertakan hasil prediksi NLP serta pilihan bukti LLM dari sumber yang dicatat. Lihat [dataset dan provenance](../data_science/supplier_jogja/README.md).

API melakukan retrieval kandidat berdasarkan bukti produk, lalu memanggil POST /api/v1/supplier/grounded. Endpoint AE itu wajib tersedia pada image AE yang dipakai. LLM memilih ID kandidat. API memvalidasi ID dan menampilkan fakta dari DB. Jika pemilihan LLM gagal, daftar kandidat bersumber tetap tersedia.

## Pengujian dan batas fitur

### Integrasi lokal 15 Desember 2026

Versi lokal berbasis Express/Joi `4c7ddf5` sudah menambahkan keranjang per pengguna/percakapan dan pengajuan Koki. Sebelum memakai versi ini pada database baru, terapkan migrasi `20261213160000_chat_cart` dan `20261215060000_chat_purchase_request`. Keduanya belum dipasang ke VPS melalui pekerjaan integrasi ini.

Koki mengirim `Kirim ke manajemen` untuk menyimpan snapshot keranjang berstatus PENDING. Manajemen membaca `Lihat pengajuan koki` atau `Lihat pengajuan ID`, lalu `Setujui pengajuan ID` atau `Tolak pengajuan ID`. Hanya Manajemen dapat mengubah keputusan; persetujuan menghasilkan pratinjau beserta kode konfirmasi Telegram. Pengiriman baru terjadi setelah konfirmasi valid oleh Manajemen. Pengajuan chat belum dihubungkan ke tab Pesanan FS.

Uji Docker lokal mencakup draft resep 17 bahan, pengajuan yang tidak terduplikasi, penolakan persetujuan oleh Koki, ACC/tolak Manajemen, kode konfirmasi salah, konteks multi-bahan melalui DeepSeek, supplier yang kedaluwarsa setelah keranjang diubah, isolasi pengguna, 20 pertanyaan luar domain dan sentimen terhadap artefak. Uji browser terbaru memakai sesi JWT akun latihan dan berhenti pada pratinjau; tidak mengirim pesan ke grup. Login password masih membutuhkan UAT pengguna.

Validasi query Joi pada endpoint forecast mengembalikan HTTP 400 untuk `page=-1`; akses tanpa token 401 dan role Koki 403. Jangan menyamakan kode validasi gateway ini dengan 422 pada FastAPI.

UAT lanjutan atas permintaan pengguna lulus 13 pemeriksaan melalui login password asli akun latihan Koki/Manajemen. Pengajuan #13 berakhir SENT setelah satu konfirmasi Telegram ke SultafGrup, replay kode tidak mengirim lagi; pengajuan #14 berakhir REJECTED. Snapshot pengajuan tetap 17 bahan meskipun keranjang asal diubah menjadi 16. Stok, jumlah StockMovement dan PesananBelanja tetap sama. Pengguna memberikan salinan pesan Telegram yang sesuai. Bukti lintas repo: `Asah_AE/docs/local-uat-delivery.json`. Pengiriman ini berasal dari Docker lokal dan tidak mengubah VPS.

Tes adapter mencakup stok, konteks, isolasi pengguna, stok nol, sumber rating, catatan negatif, draft, ID fiktif, input invalid dan outage. Pengujian awal VPS juga mencakup akses role, stok aktual, draft DeepSeek dan rekomendasi supplier.

Login password dan widget browser masih memerlukan UAT. Chat menghasilkan draft, sementara penyimpanan pesanan dan pengiriman Telegram memerlukan alur konfirmasi terintegrasi. Aksi incoming membaca barang masuk. Pencatatan pembelian dari pesan chat masih perlu implementasi.

Forecast masih memakai histori simulasi. Resep demo tetap berlabel simulasi. Harga, ketersediaan dan relasi pasok kandidat publik memerlukan konfirmasi operasional.

Dokumentasi lintas tim beserta bukti dan backup ada di [handoff AE](https://github.com/oktavianprstyd/Asah_AE/blob/main/docs/FULL_STACK_HANDOFF.md).

## Data DS mengikuti kontrak database FS

Impor lokal mempertahankan nama tabel/kolom FS. Tidak ada migration DS tambahan. Kode/alias DS dipetakan ke ID database melalui metadata demo dalam Pengaturan; stok dan satuan lama dipertahankan. Semua 17 bahan draft Kebuli kini terhubung ke master tanpa penanda cek Master Bahan pada draft baru. [Mapping dan cara impor](DS_IMPORT_LOCAL.md).
