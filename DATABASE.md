# Database Design & Behaviour

PostgreSQL database managed via Prisma ([prisma/schema.prisma](prisma/schema.prisma)).

## Entity Relationship Overview

```mermaid
erDiagram
    User ||--o{ PesananBelanja : creates
    User ||--o{ Restock : records
    User ||--o{ Pengambilan : takes
    User ||--o{ StockMovement : logs
    User ||--o{ Opname : audits
    User ||--o{ SisaStok : decides

    BahanBaku ||--o{ BahanToko : supplied_by
    Toko ||--o{ BahanToko : supplies
    Toko ||--o| TokoAI : ai_profile
    TokoAI ||--o{ UlasanToko : reviews
    KandidatSupplierPublik ||--o{ KandidatSupplierReview : has_evidence

    PesananBelanja ||--o{ PesananItem : contains
    PesananBelanja ||--o{ Restock : fulfilled_by
    BahanBaku ||--o{ PesananItem : ordered_in
    Toko ||--o{ PesananItem : ordered_from

    Restock ||--o{ RestockItem : contains
    Toko ||--o{ RestockItem : supplies
    BahanBaku ||--o{ RestockItem : restocked_in

    BahanBaku ||--o{ Pengambilan : used_in
    Pengambilan ||--o{ SisaStok : produces
    BahanBaku ||--o{ SisaStok : leftover_of
    SisaStok ||--o{ SisaStok : parent_of

    BahanBaku ||--o{ StockMovement : ledger_for
    BahanBaku ||--o{ Opname : counted_in
```

---

## Core Tables & Behaviour

### 1. Users & Auth (`User`)
- **Fields:** `id`, `nama`, `username` (unique), `passwordHash` (bcrypt), `role` (`KOKI` | `LOGISTIK` | `MANAJEMEN`), `aktif` (default `true`), `gagalN`, `terkunciSampai`.
- **Behaviour:**
  - Login (`POST /api/auth/login`) requires `aktif = true`. After **5 failed password attempts**, `gagalN` resets to `0` and `terkunciSampai` is set to **15 minutes** ahead (`423` until expired). Successful login resets both.
  - Protected requests resolve to an active `User` (via JWT `userId` or `API_KEY_USER_ID`). That `id` is stored as `userId` on `PesananBelanja`, `Restock`, `Pengambilan`, and `StockMovement`.

### 2. Master Inventory & Suppliers (`BahanBaku`, `Toko`, `BahanToko`)
- **`BahanBaku`:** `id`, `nama`, `jenis`, `kategori` (`PENTING` | `ON_DEMAND`), `ketahanan` (`AWET` | `SEGAR`), `satuan`, `stokMinimum` (`Decimal(12,3)`), `stokTotal` (`Decimal(12,3)`), `maksHariSisa`, `rawanOpname`, `aktif` (`Boolean`, default `true`).
- **`Toko`:** `id`, `nama` (unique), `jenis`, `telp`, `status` (boolean), `created_at`. Alamat/link dan atribut AI berada di `TokoAI`.
- **`BahanToko`:** Many-to-many join between `BahanBaku` and `Toko` (`id`, `bahanId`, `tokoId`, `harga` `Decimal(14,2)?`) with `@@unique([bahanId, tokoId])`. Stores the latest restock unit price per `(bahanId, tokoId)`.
- **Behaviour:**
  - Creating an item (`POST /api/barang`) runs in a transaction: creates `BahanBaku` with initial `stokTotal` and links `toko_ids` in `BahanToko`.
  - `DELETE /api/barang/:id` soft-deletes by setting `aktif = false` (preserving historical `RestockItem`, `StockMovement`, `Pengambilan`, and `PesananItem` foreign keys).
  - Active reads/mutations (`GET /api/barang`, `PUT /api/barang/:id/toko`, `POST /api/toko/:id/barang`, `POST /api/pesanan/auto-low-stock`, `POST /api/barang-digunakan`, `POST /api/chat`) filter `aktif: true`. Historical `GET /api/pesanan` still resolves inactive ingredient names.
  - `PUT /api/barang/:id/toko` replaces all `BahanToko` rows for that item in a transaction.
  - `POST /api/toko/:id/barang` links a single item (`skipDuplicates: true`).

### 3. Purchasing Flow (`PesananBelanja`, `PesananItem`)
- **`PesananBelanja`:** `id`, `tanggal`, `userId`, `teks`, `status` (`draft` | `ordered` | `completed`, default `draft`).
- **`PesananItem`:** `id`, `pesananId`, `bahanId`, `tokoId`, `jumlah` (`Decimal(12,3)`), `isChecked` (default `false`).
- **Behaviour:**
  - `POST /api/pesanan` merges duplicate `id_barang` entries in the request, then creates `PesananBelanja` (`draft`) + `PesananItem` rows in a transaction.
  - `POST /api/pesanan/auto-low-stock` finds active `BahanBaku` (`aktif = true`) where `stokTotal <= stokMinimum` and creates a `draft` order with `jumlah = max(ceil(stokMinimum - stokTotal), 1)`.
  - `PATCH /api/pesanan/:id/items/:barangId/check` toggles `isChecked` (`LOGISTIK` only).
  - `PATCH /api/pesanan/:id/status` enforces workflow transitions: `MANAJEMEN` (`draft` → `ordered`), `LOGISTIK` (`ordered` → `completed`).
  - `DELETE /api/pesanan/:id` hard-deletes `PesananItem` first, then `PesananBelanja`, in a transaction (`KOKI` only on `draft`; `MANAJEMEN` on `draft` or `ordered`; `400` if `completed`).

```mermaid
flowchart LR
    P["KOKI / MANAJEMEN: POST /api/pesanan"] --> D["draft"]
    D -->|"MANAJEMEN: PATCH /status → ordered"| O["ordered"]
    D -->|"KOKI / MANAJEMEN: DELETE /api/pesanan/:id"| DEL["Hard-deleted"]
    O -->|"MANAJEMEN: DELETE /api/pesanan/:id"| DEL
    O -->|"LOGISTIK: PATCH /items/:barangId/check"| O
    O -->|"LOGISTIK: PATCH /status → completed"| S["completed"]
    O -->|"LOGISTIK / MANAJEMEN: POST /api/barang-masuk (id_pesanan)"| S
```

### 4. Receiving / Restock Flow (`Restock`, `RestockItem`)
- **`Restock`:** `id`, `tanggal`, `userId`, `pesananId` (nullable FK to `PesananBelanja`).
- **`RestockItem`:** `id`, `restockId`, `bahanId`, `tokoId` (nullable FK to `Toko`), `jumlah`, `jumlahTersisa`, `harga` (`Decimal(14,2)`), `expiredAt` (indexed on `[bahanId, expiredAt]`).
- **Behaviour (`POST /api/barang-masuk` inside a single transaction):**
  1. If `id_pesanan` is provided, updates that `PesananBelanja` from `ordered` → `completed` (fails with `400` if not found or not `ordered`).
  2. Creates **one** `Restock` header (`pesananId`, `tanggal`, `userId`) and **many** `RestockItem` rows (`bahanId`, `tokoId`, `jumlah`, `jumlahTersisa`, `harga`).
  3. Upserts `BahanToko.harga` when `harga > 0`, increments `BahanBaku.stokTotal` by `jumlah`, and appends `StockMovement` (`tipe: 'IN'`).
- **Price lookup (`GET /api/barang/:id/toko/:tokoId/harga`):** Reads `BahanToko.harga` directly (`null` if never restocked with a price).

### 5. Kitchen Usage & Stock Ledger (`Pengambilan`, `StockMovement`)
- **`Pengambilan`:** `id`, `bahanId`, `userId`, `tanggal`, `dariSisa`, `dariStokBiasa`, `jumlahSisa`, `status` (`OPEN` | `CLOSED`), `closedAt`, `tanggalAsal`, `indukSisaId`, `batchAsalLama`, `batchAsalBaru`.
- **`StockMovement`:** `id`, `bahanId`, `userId`, `tipe` (`IN` | `OUT` | `RETURN` | `WASTE` | `ADJUST`), `jumlah`, `catatan`, `createdAt` (indexed on `[bahanId, createdAt]`).
- **Behaviour (`POST /api/barang-digunakan` inside a single transaction):**
  1. Validates `BahanBaku.stokTotal >= jumlah` for every item (`400` if insufficient).
  2. Creates `Pengambilan` with `dariStokBiasa = jumlah` and `status = 'OPEN'`.
  3. Decrements `BahanBaku.stokTotal` by `jumlah`.
  4. Appends a `StockMovement` row with `tipe: 'OUT'`.

### 6. Checklist (`ChecklistItem`)
- **Fields:** `id`, `teks` (unique), `selesai` (default `false`), `createdAt`.
- **Behaviour:** `POST /api/checklist` checks for case-insensitive duplicates before inserting (`409` on conflict); `PATCH /api/checklist/:id/toggle` flips `selesai`.

---

## Quick Database Initialization

```bash
# 1. Create DB user & database on PostgreSQL host
sudo -u postgres psql -c "CREATE USER sultaf WITH PASSWORD 'your_db_password';"
sudo -u postgres psql -c "CREATE DATABASE sultaf_db OWNER sultaf;"

# 2. Set DATABASE_URL in .env, then apply all Prisma migrations
npx prisma migrate deploy
# (or inside Docker: docker compose exec api npx prisma migrate deploy)
```

---

## Schema-Only Tables (Not Yet Exposed in API Routes)

These models exist in [prisma/schema.prisma](prisma/schema.prisma) for future/extended workflows, but currently have no HTTP endpoints in `src/routes/`:
- **`SisaStok`** — Tracks leftover kitchen stock batches (`kodeStiker` unique, `status`: `AKTIF` | `HABIS` | `TERLAMBAT` | `WASTE` | `DIPERPANJANG`, self-referential `indukId`, and decision audit `diputuskanOleh`).
- **`Opname`** — Physical stock audit records (`jumlahFisik`, `jumlahSistem`, `selisih`).
- **`NotifikasiLog`** — Deduplicated notification log (`kunci` unique).
- **`Pengaturan`** — Key-value settings store (`kunci` PK, `nilai`).

## Pemisahan toko FE dan data AI (integrasi lokal)

`Toko` hanya memiliki enam kolom: `id`, `nama`, `jenis`, `telp`, `status`, `created_at`.
`status` boolean berarti aktif/nonaktif. Database dan `POST /api/toko` memakai default `SUPPLIER` untuk `jenis`. Migrasi historis memberi data lama `SUPPLIER` dan kandidat publik `KANDIDAT_PUBLIK`. Telepon lama dipindahkan dari linkToko hanya jika berupa nomor. URL tetap disimpan sebagai bukti AI.

`TokoAI` mempunyai `id`, `tokoId` (FK unik ke Toko), `publicId` (nullable unik), `alamat`, `linkToko`, `profilPublik`, `ratingPublik`, `jumlahPenilaian`, `urlRating`, `tanggalAkses`, `statusVerifikasi`, `nlpRingkasan`, `llmRingkasan`. Setiap toko memiliki nol atau satu profil. Ringkasan sentimen/aspek berasal dari teks ulasan; rating agregat hanya sinyal pendamping. Nilai rating yang tidak diketahui tetap NULL.

`UlasanToko` mempunyai `id` (String; ID anotasi lama dipertahankan), `tokoAiId` (FK), `sourceReviewRef`, `sourceUrl`, `textKind`, `teks`, `ratingUlasan`, `tanggalUlasan`, `tanggalAkses`, `annotatedAspect`, `annotatedSentiment`, `hasilNlp`. `textKind` membedakan ulasan asli dan parafrasa manual; jangan mengklaim parafrasa sebagai kutipan ulasan pelanggan.

Migrasi `20261219010000_toko_ai_relation` menjaga ID Toko dan seluruh FK transaksi. Kandidat publik tetap mempunyai baris Toko yang berstatus false, sehingga riwayat tidak putus dan tidak bisa dipakai transaksi baru sebelum diaktifkan Manajemen. Field AI dan dua tabel kandidat sementara serta SupplierReview lama dihapus setelah data disalin. Backup database wajib sebelum migrasi; rollback skema memerlukan restore backup dan image sebelumnya. Duplicate nama toko membuat migrasi berhenti untuk review manual.

GET /api/toko membaca keenam field dan alamat opsional, termasuk toko nonaktif agar Manajemen bisa mengelolanya. Transaksi dan pemilih bahan memakai status=true. GET /api/ai/toko, /api/ai/toko/:tokoId dan /api/ai/toko/publik/:publicId membaca profil beserta rating/NLP/ulasan, hanya dengan static key AI_SUPPLIER_API_KEY; JWT FE ditolak. Respons FE tidak mengikutsertakan nested profil AI.

`schema.sql` kini snapshot PostgreSQL dari Prisma. Prisma/migrations adalah sumber perubahan database. Snapshot tidak dijalankan pada database yang sudah berisi data.
