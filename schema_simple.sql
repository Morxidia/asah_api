-- Sultaf Inventory — Clean Human-Readable PostgreSQL Schema
-- Simplified from schema_actual.sql (+ latest BahanToko.harga & Restock.pesananId migrations)

-- ==================== ENUMS ====================

CREATE TYPE "Role"              AS ENUM ('KOKI', 'LOGISTIK', 'MANAJEMEN');
CREATE TYPE "Kategori"          AS ENUM ('PENTING', 'ON_DEMAND');
CREATE TYPE "Ketahanan"         AS ENUM ('AWET', 'SEGAR');
CREATE TYPE "PesananStatus"     AS ENUM ('DRAFT', 'MENUNGGU', 'SELESAI', 'DIBATALKAN');
CREATE TYPE "PengambilanStatus" AS ENUM ('OPEN', 'CLOSED');
CREATE TYPE "SisaStatus"        AS ENUM ('AKTIF', 'HABIS', 'TERLAMBAT', 'WASTE', 'DIPERPANJANG');
CREATE TYPE "MoveType"          AS ENUM ('IN', 'OUT', 'RETURN', 'WASTE', 'ADJUST');

-- ==================== USERS ====================

CREATE TABLE "User" (
  id              SERIAL PRIMARY KEY,
  nama            TEXT NOT NULL,
  username        TEXT NOT NULL UNIQUE,
  "passwordHash"  TEXT NOT NULL,
  role            "Role" NOT NULL,
  aktif           BOOLEAN NOT NULL DEFAULT true,
  "gagalN"        INTEGER NOT NULL DEFAULT 0,
  "terkunciSampai" TIMESTAMP(3)
);

-- ==================== MASTER INVENTORY & SUPPLIERS ====================

CREATE TABLE "BahanBaku" (
  id              SERIAL PRIMARY KEY,
  nama            TEXT NOT NULL,
  jenis           TEXT NOT NULL,
  kategori        "Kategori" NOT NULL DEFAULT 'PENTING',
  ketahanan       "Ketahanan" NOT NULL DEFAULT 'AWET',
  satuan          TEXT NOT NULL,
  "stokMinimum"   NUMERIC(12,3) NOT NULL DEFAULT 0,
  "stokTotal"     NUMERIC(12,3) NOT NULL DEFAULT 0,
  "maksHariSisa"  INTEGER,
  "rawanOpname"   BOOLEAN NOT NULL DEFAULT false,
  aktif           BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE "Toko" (
  id                 SERIAL PRIMARY KEY,
  nama               TEXT NOT NULL,
  alamat             TEXT,
  "linkToko"         TEXT,
  -- Public directory / AI chat fields (publicId IS NULL for operational stores)
  "publicId"         TEXT UNIQUE,
  "statusVerifikasi" TEXT NOT NULL DEFAULT 'OPERATIONAL',
  "ratingPublik"     NUMERIC(3,2),
  "jumlahPenilaian"  INTEGER,
  "urlRating"        TEXT,
  "tanggalAkses"     TIMESTAMP(3),
  "profilPublik"     JSONB,
  "nlpRingkasan"     JSONB,
  "llmRingkasan"     JSONB
);

CREATE TABLE "BahanToko" (
  id        SERIAL PRIMARY KEY,
  "bahanId" INTEGER NOT NULL REFERENCES "BahanBaku"(id),
  "tokoId"  INTEGER NOT NULL REFERENCES "Toko"(id),
  harga     NUMERIC(14,2), -- latest restock price
  UNIQUE ("bahanId", "tokoId")
);

CREATE TABLE "SupplierReview" (
  id                   TEXT PRIMARY KEY,
  "tokoId"             INTEGER NOT NULL REFERENCES "Toko"(id),
  "sourceUrl"          TEXT NOT NULL,
  "sourceReviewRef"    TEXT NOT NULL,
  "textKind"           TEXT NOT NULL,
  text                 TEXT NOT NULL,
  "sourceDate"         TIMESTAMP(3),
  "accessedAt"         TIMESTAMP(3) NOT NULL,
  "annotatedAspect"    TEXT NOT NULL,
  "annotatedSentiment" TEXT NOT NULL,
  "nlpPrediction"      JSONB NOT NULL
);

-- ==================== PURCHASING & RESTOCK ====================

CREATE TABLE "PesananBelanja" (
  id       SERIAL PRIMARY KEY,
  tanggal  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId" INTEGER NOT NULL REFERENCES "User"(id),
  teks     TEXT NOT NULL,
  status   "PesananStatus" NOT NULL DEFAULT 'MENUNGGU'
);

CREATE TABLE "PesananItem" (
  id          SERIAL PRIMARY KEY,
  "pesananId" INTEGER NOT NULL REFERENCES "PesananBelanja"(id),
  "bahanId"   INTEGER NOT NULL REFERENCES "BahanBaku"(id),
  "tokoId"    INTEGER NOT NULL REFERENCES "Toko"(id),
  jumlah      NUMERIC(12,3) NOT NULL,
  "isChecked" BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE "Restock" (
  id          SERIAL PRIMARY KEY,
  tanggal     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tokoId"    INTEGER NOT NULL REFERENCES "Toko"(id),
  "userId"    INTEGER NOT NULL REFERENCES "User"(id),
  "pesananId" INTEGER REFERENCES "PesananBelanja"(id)
);

CREATE TABLE "RestockItem" (
  id              SERIAL PRIMARY KEY,
  "restockId"     INTEGER NOT NULL REFERENCES "Restock"(id),
  "bahanId"       INTEGER NOT NULL REFERENCES "BahanBaku"(id),
  "tokoId"        INTEGER REFERENCES "Toko"(id),
  jumlah          NUMERIC(12,3) NOT NULL,
  "jumlahTersisa" NUMERIC(12,3) NOT NULL,
  harga           NUMERIC(14,2),
  "expiredAt"     TIMESTAMP(3)
);

-- ==================== KITCHEN USAGE & STOCK LEDGER ====================

CREATE TABLE "Pengambilan" (
  id              SERIAL PRIMARY KEY,
  "bahanId"       INTEGER NOT NULL REFERENCES "BahanBaku"(id),
  "userId"        INTEGER NOT NULL REFERENCES "User"(id),
  tanggal         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dariSisa"      NUMERIC(12,3) NOT NULL DEFAULT 0,
  "dariStokBiasa" NUMERIC(12,3) NOT NULL DEFAULT 0,
  "jumlahSisa"    NUMERIC(12,3),
  status          "PengambilanStatus" NOT NULL DEFAULT 'OPEN',
  "closedAt"      TIMESTAMP(3),
  "tanggalAsal"   TIMESTAMP(3),
  "indukSisaId"   INTEGER,
  "batchAsalLama" INTEGER,
  "batchAsalBaru" INTEGER
);

CREATE TABLE "SisaStok" (
  id                 SERIAL PRIMARY KEY,
  "bahanId"          INTEGER NOT NULL REFERENCES "BahanBaku"(id),
  "pengambilanId"    INTEGER REFERENCES "Pengambilan"(id),
  "indukId"          INTEGER REFERENCES "SisaStok"(id),
  "batchAsalId"      INTEGER,
  jumlah             NUMERIC(12,3) NOT NULL,
  "tanggalAsal"      TIMESTAMP(3) NOT NULL,
  "batasPakai"       TIMESTAMP(3),
  status             "SisaStatus" NOT NULL DEFAULT 'AKTIF',
  "kodeStiker"       TEXT NOT NULL UNIQUE,
  "diputuskanOleh"   INTEGER REFERENCES "User"(id),
  "catatanKeputusan" TEXT,
  "diputuskanAt"     TIMESTAMP(3),
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "StockMovement" (
  id          SERIAL PRIMARY KEY,
  "bahanId"   INTEGER NOT NULL REFERENCES "BahanBaku"(id),
  "userId"    INTEGER NOT NULL REFERENCES "User"(id),
  tipe        "MoveType" NOT NULL,
  jumlah      NUMERIC(12,3) NOT NULL,
  catatan     TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Opname" (
  id             SERIAL PRIMARY KEY,
  "bahanId"      INTEGER NOT NULL REFERENCES "BahanBaku"(id),
  "userId"       INTEGER NOT NULL REFERENCES "User"(id),
  tanggal        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "jumlahFisik"  NUMERIC(12,3) NOT NULL,
  "jumlahSistem" NUMERIC(12,3) NOT NULL,
  selisih        NUMERIC(12,3) NOT NULL
);

-- ==================== CHECKLIST, CHAT & SYSTEM ====================

CREATE TABLE "ChecklistItem" (
  id          SERIAL PRIMARY KEY,
  teks        TEXT NOT NULL UNIQUE,
  selesai     BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "ChatCart" (
  id                SERIAL PRIMARY KEY,
  "userId"          INTEGER NOT NULL REFERENCES "User"(id),
  "conversationId"  VARCHAR(80) NOT NULL,
  version           INTEGER NOT NULL DEFAULT 0,
  "telegramTicket"  TEXT,
  "telegramCode"    TEXT,
  "telegramExpiresAt" TIMESTAMP(3),
  UNIQUE ("userId", "conversationId")
);

CREATE TABLE "ChatCartItem" (
  id               SERIAL PRIMARY KEY,
  "cartId"         INTEGER NOT NULL REFERENCES "ChatCart"(id) ON DELETE CASCADE,
  "materialId"     INTEGER,
  "materialName"   VARCHAR(150) NOT NULL,
  quantity         NUMERIC(12,3) NOT NULL,
  unit             VARCHAR(40) NOT NULL,
  "supplierId"     INTEGER,
  "supplierName"   VARCHAR(150),
  "supplierPublic" BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE "ChatPurchaseRequest" (
  id               SERIAL PRIMARY KEY,
  "userId"         INTEGER NOT NULL REFERENCES "User"(id),
  "conversationId" VARCHAR(80) NOT NULL,
  "cartVersion"    INTEGER NOT NULL,
  snapshot         JSONB NOT NULL,
  status           TEXT NOT NULL DEFAULT 'PENDING',
  "reviewedBy"     INTEGER,
  "reviewedAt"     TIMESTAMP(3),
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "NotifikasiLog" (
  id          SERIAL PRIMARY KEY,
  "bahanId"   INTEGER,
  jenis       TEXT NOT NULL,
  kunci       TEXT NOT NULL UNIQUE,
  pesan       TEXT NOT NULL,
  "dikirimAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Pengaturan" (
  kunci TEXT PRIMARY KEY,
  nilai TEXT NOT NULL
);
