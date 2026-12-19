# Rekomendasi supplier untuk AE

`GET /api/ai/toko/rekomendasi?bahanId=12&limit=3` memakai header
`X-API-Key` dengan nilai `AI_SUPPLIER_API_KEY` di server. `limit` opsional,
default 3, maksimal 10. Endpoint profil AI lama tetap tersedia.

Respons memuat `material` dengan ID, nama, dan satuan master, `items` dengan
supplier yang memenuhi syarat, serta `dataLabel`. Setiap item berisi
`supplierId`, `name`, `verification`, `price`, `rating`, `ratingCount`,
`ratingSource`, dan `accessedAt`. Harga mengikuti harga tercatat pada relasi
bahan dan toko. Harga dan rating yang belum tersedia dikirim sebagai `null`.

- `200` dengan daftar kosong jika belum ada supplier yang memenuhi syarat.
- `400` untuk parameter tidak valid, `404` jika bahan aktif tidak ditemukan.
- `401` jika key salah atau kosong, `503` jika key server belum dikonfigurasi.

Supplier operasional harus aktif dan berstatus verifikasi `OPERATIONAL`,
dengan relasi ke ID bahan aktif. `PUBLIC_CANDIDATE` tetap tersedia di
direktori AI. `DS_DEMO` hanya dipertimbangkan saat mode latihan lokal aktif
dan diberi label simulasi. Urutan mengikuti jenis supplier, rating bersumber,
jumlah penilaian, harga tercatat, lalu nama. Chatbot memakai aturan yang sama
dan memeriksa ulang kelayakan sebelum menerapkan rekomendasi ke keranjang.

Endpoint baca ini memakai skema yang sudah tersedia. Deploy memerlukan key
khusus AI yang dikelola di environment server. Kontrak frontend
`/api/toko` dan `/api/barang` mengikuti versi tim FS.

Adapter chat memakai payload yang kompatibel dengan FastAPI yang berjalan saat ini.
Aktifkan `GENAI_INTERPRET_CONTEXT_V2=1` pada Express setelah FastAPI menerima
`conversation_turns`, `cart_context`, `pending_materials`, dan `reply_language`.
