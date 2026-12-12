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

Respons mempunyai jawaban, action, conversationId, requestId dan dataLabel. Field draft, outcome dan forecast tersedia sesuai aksi. Request ID juga ada pada header X-Request-ID dan diteruskan ke AE untuk pencocokan log.

API menyimpan enam pesan pengguna terakhir per userId dan conversationId dalam file persisten. Saat conversationId kosong, percakapan memakai default yang terpisah per pengguna. Gunakan ID baru untuk percakapan baru. Riwayat penuh dan deployment multi-instance membutuhkan penyimpanan bersama.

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

Tes adapter mencakup stok, konteks, isolasi pengguna, stok nol, sumber rating, catatan negatif, draft, ID fiktif, input invalid dan outage. Pengujian awal VPS juga mencakup akses role, stok aktual, draft DeepSeek dan rekomendasi supplier.

Login password dan widget browser masih memerlukan UAT. Chat menghasilkan draft, sementara penyimpanan pesanan dan pengiriman Telegram memerlukan alur konfirmasi terintegrasi. Aksi incoming membaca barang masuk. Pencatatan pembelian dari pesan chat masih perlu implementasi.

Forecast masih memakai histori simulasi. Resep demo tetap berlabel simulasi. Harga, ketersediaan dan relasi pasok kandidat publik memerlukan konfirmasi operasional.

Dokumentasi lintas tim beserta bukti dan backup ada di [handoff AE](https://github.com/oktavianprstyd/Asah_AE/blob/main/docs/FULL_STACK_HANDOFF.md).
