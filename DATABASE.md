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
    KandidatSupplierPublik ||--o{ KandidatSupplierReview : has_evidence

    PesananBelanja ||--o{ PesananItem : contains
    BahanBaku ||--o{ PesananItem : ordered_in
    Toko ||--o{ PesananItem : ordered_from

    Restock ||--o{ RestockItem : contains
    Toko ||--o{ Restock : from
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
- **`Toko`:** `id`, `nama`, `alamat`, `linkToko`.
- **`BahanToko`:** Many-to-many join between `BahanBaku` and `Toko` with `@@unique([bahanId, tokoId])`.
- **Behaviour:**
  - Creating an item (`POST /api/barang`) runs in a transaction: creates `BahanBaku` with initial `stokTotal` and links `toko_ids` in `BahanToko`.
  - `DELETE /api/barang/:id` soft-deletes by setting `aktif = false` (preserving historical `RestockItem`, `StockMovement`, `Pengambilan`, and `PesananItem` foreign keys).
  - Active reads/mutations (`GET /api/barang`, `PUT /api/barang/:id/toko`, `POST /api/toko/:id/barang`, `POST /api/pesanan/auto-low-stock`, `POST /api/barang-digunakan`, `POST /api/chat`) filter `aktif: true`. Historical `GET /api/pesanan` still resolves inactive ingredient names.
  - `PUT /api/barang/:id/toko` replaces all `BahanToko` rows for that item in a transaction.
  - `POST /api/toko/:id/barang` links a single item (`skipDuplicates: true`).

### 3. Purchasing Flow (`PesananBelanja`, `PesananItem`)
- **`PesananBelanja`:** `id`, `tanggal`, `userId`, `teks`, `status` (`DRAFT` | `MENUNGGU` | `SELESAI` | `DIBATALKAN`).
- **`PesananItem`:** `id`, `pesananId`, `bahanId`, `tokoId`, `jumlah` (`Decimal(12,3)`), `isChecked` (default `false`).
- **Behaviour:**
  - `POST /api/pesanan` merges duplicate `id_barang` entries in the request, then creates `PesananBelanja` (`DRAFT`) + `PesananItem` rows in a transaction.
  - `POST /api/pesanan/auto-low-stock` finds active `BahanBaku` (`aktif = true`) where `stokTotal <= stokMinimum` and creates a `DRAFT` order with `jumlah = max(ceil(stokMinimum - stokTotal), 1)`.
  - `PATCH /api/pesanan/:id/items/:barangId/check` toggles `isChecked` (`LOGISTIK` only).
  - `PATCH /api/pesanan/:id/status` enforces workflow transitions: `MANAJEMEN` (`DRAFT` → `MENUNGGU`/`DIBATALKAN`, `MENUNGGU` → `DIBATALKAN`), `KOKI` (`DRAFT` → `DIBATALKAN` only), `LOGISTIK` (`MENUNGGU` → `SELESAI` only).
  - `DELETE /api/pesanan/:id` hard-deletes `PesananItem` first, then `PesananBelanja`, in a transaction (`KOKI` only on `DRAFT`; `MANAJEMEN` on `DRAFT` or `MENUNGGU`).
  - `GET /api/pesanan` & `GET /api/pesanan/:id` map `DRAFT` → `"draft"`, `MENUNGGU` → `"ordered"`, `SELESAI` → `"completed"`, `DIBATALKAN` → `"cancelled"`.

```mermaid
flowchart LR
    K["KOKI: POST /api/pesanan"] --> D["DRAFT (draft)"]
    M0["MANAJEMEN: POST /api/pesanan"] --> O["MENUNGGU (ordered)"]
    D -->|"MANAJEMEN: PATCH /status → ordered"| O
    D -->|"KOKI / MANAJEMEN: PATCH /status → cancelled"| C["DIBATALKAN (cancelled)"]
    D -->|"KOKI / MANAJEMEN: DELETE /api/pesanan/:id"| DEL["Hard-deleted"]
    O -->|"MANAJEMEN: PATCH /status → cancelled"| C
    O -->|"MANAJEMEN: DELETE /api/pesanan/:id"| DEL
    O -->|"LOGISTIK: PATCH /items/:barangId/check"| O
    O -->|"LOGISTIK: PATCH /status → completed"| S["SELESAI (completed)"]
    O -->|"LOGISTIK / MANAJEMEN: POST /api/barang-masuk (id_pesanan)"| S
```

### 4. Receiving / Restock Flow (`Restock`, `RestockItem`)
- **`Restock`:** `id`, `tanggal`, `tokoId`, `userId`.
- **`RestockItem`:** `id`, `restockId`, `bahanId`, `jumlah`, `jumlahTersisa`, `harga` (`Decimal(14,2)`), `expiredAt` (indexed on `[bahanId, expiredAt]`).
- **Behaviour (`POST /api/barang-masuk` inside a single transaction):**
  1. If `id_pesanan` is provided, updates that `PesananBelanja` from `MENUNGGU` → `SELESAI` (fails with `400` if not found or already `SELESAI`).
  2. Groups items by `tokoId` and creates one `Restock` + `RestockItem` batch per supplier (`jumlahTersisa` initialized to `jumlah`).
  3. Increments `BahanBaku.stokTotal` by `jumlah`.
  4. Appends a `StockMovement` row with `tipe: 'IN'`.
- **Price lookup (`GET /api/barang/:id/toko/:tokoId/harga`):** Queries the latest `RestockItem` with non-null `harga` for `(bahanId, tokoId)` (`null` if never restocked).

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

## Kandidat supplier publik untuk AI

Sumber utama skema yang berjalan adalah `prisma/schema.prisma` dan migrasi Prisma. `Toko` menyimpan supplier operasional untuk stok, barang masuk, pesanan, dan endpoint FE `/api/toko`. `KandidatSupplierPublik` menyimpan profil direktori `JOG-xx`, produk yang dibuktikan sumber, rating nullable, URL/tanggal akses, serta ringkasan NLP/LLM. `KandidatSupplierReview` menyimpan anotasi yang berelasi melalui `kandidatId`. Anotasi parafrasa tidak boleh diklaim sebagai kutipan ulasan asli.

Migrasi `20261218190000_separate_public_suppliers` menambah kedua tabel dan menyalin kandidat lama secara idempoten. Importer `src/importPublicSuppliers.mjs` berikutnya menulis ke tabel AI. API `/api/ai/kandidat-supplier` membaca kandidat dengan static API key khusus. API `/api/toko` hanya mengembalikan toko operasional (`publicId IS NULL`). Endpoint FE yang menerima ID toko menolak ID kandidat lama.

Baris kandidat lama di `Toko` dipertahankan sementara untuk referensi historis. Pada database latihan lokal terdapat 3 relasi `BahanToko`, 4 `PesananItem`, dan 18 `ChatCartItem` yang menunjuk baris tersebut. Pembersihan memerlukan migrasi lanjutan yang menjaga riwayat pesanan dan snapshot keranjang. Jangan hapus baris itu hanya karena endpoint FE sudah difilter.

`schema.sql` dan `schema.postgres.sql` adalah rancangan legacy SQLite, bukan skema produksi. Kedua file perlu ditinjau bersama FS sebelum dihapus atau diganti.
