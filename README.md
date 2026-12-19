# Sultaf Inventory API

REST API for kitchen inventory, suppliers, purchasing, stock usage, and checklists. Built with Express 5, Joi, Prisma, and PostgreSQL (Node.js native TypeScript).

## Quick Database Init

1. Create PostgreSQL user & database on your host:
   ```bash
   sudo -u postgres psql -c "CREATE USER sultaf WITH PASSWORD 'your_db_password';"
   sudo -u postgres psql -c "CREATE DATABASE sultaf_db OWNER sultaf;"
   ```
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `JWT_SECRET`, `API_KEY`, and `API_KEY_USER_ID=1`.
3. Apply migrations and create your first `MANAJEMEN` user:
   ```bash
   docker compose up -d --build
   docker compose exec api npx prisma migrate deploy
   ```
   *(If upgrading an existing DB without Prisma migration history, run `ALTER TABLE "BahanBaku" ADD COLUMN IF NOT EXISTS "aktif" BOOLEAN NOT NULL DEFAULT true;` via `psql`.)*

## Docker

### With Docker Compose (connects to host PostgreSQL on port `3010`)
```bash
docker compose up -d --build
```
Uses `network_mode: host` and `env_file: .env` so `127.0.0.1:5432` in `.env` reaches the host PostgreSQL directly.

### Standalone Container
Build the image:
```bash
docker build -t sultaf-api .
```

Run the container (pass your PostgreSQL `DATABASE_URL`, `JWT_SECRET`, and `PORT=3010`):
```bash
docker run --rm -p 3010:3010 \
  -e PORT=3010 \
  -e DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE" \
  -e JWT_SECRET="replace_with_a_random_secret" \
  -e API_KEY="replace_with_a_random_api_key" \
  -e API_KEY_USER_ID=1 \
  sultaf-api
```

Or using your `.env` file (ensure `PORT=3010` is set in `.env`):
```bash
docker run --rm -p 3010:3010 --env-file .env sultaf-api
```

Run database migrations inside the container if needed:
```bash
docker run --rm --env-file .env sultaf-api npx prisma migrate deploy
```

---

## Authentication

All `/api/*` endpoints except `GET /api/health` and `POST /api/auth/login` accept **either** a Bearer JWT or a static API key:

### 1. Bearer JWT (Frontend / Users)
Log in via `POST /api/auth/login` to get an 8-hour JWT, then send:
```http
Authorization: Bearer <token>
```

### 2. Static API Key (Backend-to-Backend)
Set `API_KEY` and `API_KEY_USER_ID` (defaults to `1`, must be an active `User` in the DB) in `.env`, then send:
```http
X-API-Key: <API_KEY>
```
Generate a key with:
```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```
Example:
```bash
curl -H "X-API-Key: <API_KEY>" http://localhost:3010/api/auth/me
```

Roles: `KOKI`, `LOGISTIK`, `MANAJEMEN`.

### `GET /api/health` (Public)
Returns `{ "ok": true }`.

### `POST /api/auth/login` (Public)
```json
{
  "username": "admin",
  "password": "secret"
}
```
Returns `{ "token": "...", "user": { "id": 1, "nama": "...", "username": "...", "role": "MANAJEMEN" } }`. Locks account for 15 minutes after 5 failed attempts.

### `GET /api/auth/me` (All roles)
Returns `{ "user": { "id", "nama", "username", "role" } }`.

---

## Endpoints

### Master Bahan (`/api/barang`)

| Method | Path | Roles | Body / Notes |
|--------|------|-------|--------------|
| `GET` | `/api/barang` | All | List active items (`aktif = true`) without supplier list (`id, nama, jenis, stock, min_stok, satuan`) |
| `GET` | `/api/barang/:id` | All | Get detail of one active item with linked suppliers and latest `harga` |
| `GET` | `/api/barang/:id/toko/:tokoId/harga` | All | Get latest stored `harga` from `BahanToko` for an active item at a specific supplier (`null` if unset) |
| `POST` | `/api/barang` | `MANAJEMEN` | `{ nama, jenis, stock (>=0), min_stok (>0), satuan, toko_ids: number[] }` |
| `PUT` | `/api/barang/:id/toko` | `MANAJEMEN` | `{ toko_ids: number[] }` — replaces supplier list for active item |
| `DELETE` | `/api/barang/:id` | `MANAJEMEN` | Soft-deletes item (`aktif = false`); keeps historical records intact |

### Supplier (`/api/toko`)

| Method | Path | Roles | Body / Notes |
|--------|------|-------|--------------|
| `GET` | `/api/toko` | All | List operational suppliers (`publicId IS NULL`; returns `id, nama, alamat, linkToko`) |
| `POST` | `/api/toko` | `MANAJEMEN` | `{ nama, jenis, telp?, status?: boolean }` |
| `PUT` | `/api/toko/:id` | `MANAJEMEN` | `{ nama, jenis, telp?, status?: boolean }` |
| `POST` | `/api/toko/:id/barang` | `MANAJEMEN` | `{ id_barang: number }` — link item to supplier |
| `DELETE` | `/api/toko/:id/barang/:barangId` | `MANAJEMEN` | Unlink item from supplier |

### Pesanan Belanja (`/api/pesanan`)

| Method | Path | Roles | Body / Notes |
|--------|------|-------|--------------|
| `GET` | `/api/pesanan` | All | List purchase orders |
| `GET` | `/api/pesanan/:id` | All | Get detail of one purchase order |
| `POST` | `/api/pesanan` | `KOKI`, `MANAJEMEN` | `{ id_toko?, tanggal? ("YYYY-MM-DD"), catatan?, items: [...] }`. Always starts as `draft` |
| `POST` | `/api/pesanan/auto-low-stock` | `KOKI`, `MANAJEMEN` | Auto-creates `draft` order for items where `stokTotal <= stokMinimum` |
| `PATCH` | `/api/pesanan/:id/items/:barangId/check` | `LOGISTIK` | Toggles `is_checked` on an order item |
| `PATCH` | `/api/pesanan/:id/status` | Role-based | `{ status: "ordered" \| "completed" }`: `MANAJEMEN` (`draft` → `ordered`), `LOGISTIK` (`ordered` → `completed`) |
| `DELETE` | `/api/pesanan/:id` | `KOKI`, `MANAJEMEN` | `KOKI` can delete `draft` only; `MANAJEMEN` can delete `draft` or `ordered` |

### Barang Masuk (`/api/barang-masuk`)

| Method | Path | Roles | Body / Notes |
|--------|------|-------|--------------|
| `GET` | `/api/barang-masuk` | `LOGISTIK`, `MANAJEMEN` | List restock receipts (`id`, `id_pesanan`, `tanggal`, `total_biaya`, `items`) |
| `POST` | `/api/barang-masuk` | `LOGISTIK`, `MANAJEMEN` | `{ id_pesanan?, id_toko?, tanggal? ("YYYY-MM-DD"), catatan?, items: [{ id_barang, id_toko?, jumlah (>0), harga_dibayar? }] }`. Creates 1 `Restock` + many `RestockItem`s, updates `BahanToko.harga`, increments `stokTotal`, logs `IN`, and marks `id_pesanan` `completed` |

### Checklist (`/api/checklist`)

| Method | Path | Roles | Body / Notes |
|--------|------|-------|--------------|
| `GET` | `/api/checklist` | `LOGISTIK`, `MANAJEMEN` | List checklist items |
| `POST` | `/api/checklist` | `LOGISTIK` | `{ teks: string }` |
| `PATCH` | `/api/checklist/:id/toggle` | `LOGISTIK` | Toggles `selesai` |

### Stok Harian (`/api/barang-digunakan`)

| Method | Path | Roles | Body / Notes |
|--------|------|-------|--------------|
| `GET` | `/api/barang-digunakan` | `KOKI`, `MANAJEMEN` | List kitchen usage records |
| `POST` | `/api/barang-digunakan` | `KOKI`, `MANAJEMEN` | `{ tanggal? ("YYYY-MM-DD"), catatan?, items: [{ id_barang, jumlah (>0) }] }`. Decrements `stokTotal` and records `OUT` movement |

### Chat (`/api/chat`)

| Method | Path | Roles | Body / Notes |
|--------|------|-------|--------------|
| `POST` | `/api/chat` | `KOKI`, `MANAJEMEN` | `{ pesan (1–1000 chars), conversationId? }` — AI/AE procurement & DB assistant (`503` if AE unavailable) |

---

## Errors

Errors return JSON `{ "error": "..." }` with standard HTTP status codes (`400`, `401`, `403`, `404`, `409`, `413`, `423`, `500`).

## Integrasi AE dan supplier publik

Chat sudah memiliki adapter AE, konteks per pengguna, rekomendasi supplier bersumber dan migrasi metadata ulasan. Baca [panduan integrasi](docs/AE_INTEGRATION.md) sebelum rilis ulang. Panduan mencakup environment, kontrak chat, migrasi, impor data dan tes.

## Supplier publik untuk AI


## Toko FE dan profil AI

`GET /api/toko` mengirim array `{ id, nama, jenis, telp, status, created_at, alamat }`. `POST /api/toko` mewajibkan `nama` dan memakai `SUPPLIER` jika `jenis` tidak dikirim. Default `telp` adalah string kosong dan default `status` adalah `true`. `PUT` menerima perubahan parsial. Jika dikirim, `status` harus boolean. Nama duplikat memberi 409, input invalid 400, akses tanpa login 401, dan mutasi non-Manajemen 403. Lihat [kontrak toko](docs/STORE_AI_SCHEMA.md) untuk format request dan respons.

GET /api/ai/toko?limit=25&offset=0 mengirim `{items,limit,offset}`; limit 1-100. GET /api/ai/toko/:tokoId dan GET /api/ai/toko/publik/:publicId mengirim satu profil beserta rating, NLP/LLM dan ulasan (404 jika tidak ada). Header X-API-Key harus cocok dengan AI_SUPPLIER_API_KEY; tanpa/salah key atau JWT saja memberi 401, key server belum dikonfigurasi 503. Credential ini tidak disimpan di FE. Endpoint /api/ai/kandidat-supplier lama digantikan endpoint baru.

Lihat DATABASE.md, docs/STORE_AI_SYNC_LOCAL.md dan postman_collection.json. `npm run test:supplier-contract` dan `npm run test:adapter` menggunakan mock. `test-store-ai-local.mjs` hanya boleh dijalankan pada Docker database sultaf_replica; tes membuat toko sementara lalu membersihkannya. Tidak mengirim Telegram.
