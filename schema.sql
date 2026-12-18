-- PostgreSQL reference schema generated from prisma/schema.prisma. Apply versioned migrations to an existing database.
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Kategori" AS ENUM ('PENTING', 'ON_DEMAND');

-- CreateEnum
CREATE TYPE "Ketahanan" AS ENUM ('AWET', 'SEGAR');

-- CreateEnum
CREATE TYPE "MoveType" AS ENUM ('IN', 'OUT', 'RETURN', 'WASTE', 'ADJUST');

-- CreateEnum
CREATE TYPE "PengambilanStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('KOKI', 'LOGISTIK', 'MANAJEMEN');

-- CreateEnum
CREATE TYPE "SisaStatus" AS ENUM ('AKTIF', 'HABIS', 'TERLAMBAT', 'WASTE', 'DIPERPANJANG');

-- CreateEnum
CREATE TYPE "PesananStatus" AS ENUM ('draft', 'ordered', 'completed');

-- CreateTable
CREATE TABLE "BahanBaku" (
    "id" SERIAL NOT NULL,
    "nama" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "kategori" "Kategori" NOT NULL DEFAULT 'PENTING',
    "ketahanan" "Ketahanan" NOT NULL DEFAULT 'AWET',
    "satuan" TEXT NOT NULL,
    "stokMinimum" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "stokTotal" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "maksHariSisa" INTEGER,
    "rawanOpname" BOOLEAN NOT NULL DEFAULT false,
    "aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "BahanBaku_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BahanToko" (
    "id" SERIAL NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "tokoId" INTEGER NOT NULL,
    "harga" DECIMAL(14,2),

    CONSTRAINT "BahanToko_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChecklistItem" (
    "id" SERIAL NOT NULL,
    "teks" TEXT NOT NULL,
    "selesai" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotifikasiLog" (
    "id" SERIAL NOT NULL,
    "bahanId" INTEGER,
    "jenis" TEXT NOT NULL,
    "kunci" TEXT NOT NULL,
    "pesan" TEXT NOT NULL,
    "dikirimAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotifikasiLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Opname" (
    "id" SERIAL NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "jumlahFisik" DECIMAL(12,3) NOT NULL,
    "jumlahSistem" DECIMAL(12,3) NOT NULL,
    "selisih" DECIMAL(12,3) NOT NULL,

    CONSTRAINT "Opname_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pengambilan" (
    "id" SERIAL NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dariSisa" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "dariStokBiasa" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "jumlahSisa" DECIMAL(12,3),
    "status" "PengambilanStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "tanggalAsal" TIMESTAMP(3),
    "indukSisaId" INTEGER,
    "batchAsalLama" INTEGER,
    "batchAsalBaru" INTEGER,

    CONSTRAINT "Pengambilan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pengaturan" (
    "kunci" TEXT NOT NULL,
    "nilai" TEXT NOT NULL,

    CONSTRAINT "Pengaturan_pkey" PRIMARY KEY ("kunci")
);

-- CreateTable
CREATE TABLE "PesananBelanja" (
    "id" SERIAL NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER NOT NULL,
    "teks" TEXT NOT NULL,
    "status" "PesananStatus" NOT NULL DEFAULT 'draft',

    CONSTRAINT "PesananBelanja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PesananItem" (
    "id" SERIAL NOT NULL,
    "pesananId" INTEGER NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "tokoId" INTEGER NOT NULL,
    "jumlah" DECIMAL(12,3) NOT NULL,
    "isChecked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PesananItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Restock" (
    "id" SERIAL NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER NOT NULL,
    "pesananId" INTEGER,

    CONSTRAINT "Restock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RestockItem" (
    "id" SERIAL NOT NULL,
    "restockId" INTEGER NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "tokoId" INTEGER,
    "jumlah" DECIMAL(12,3) NOT NULL,
    "jumlahTersisa" DECIMAL(12,3) NOT NULL,
    "harga" DECIMAL(14,2),
    "expiredAt" TIMESTAMP(3),

    CONSTRAINT "RestockItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SisaStok" (
    "id" SERIAL NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "pengambilanId" INTEGER,
    "indukId" INTEGER,
    "batchAsalId" INTEGER,
    "jumlah" DECIMAL(12,3) NOT NULL,
    "tanggalAsal" TIMESTAMP(3) NOT NULL,
    "batasPakai" TIMESTAMP(3),
    "status" "SisaStatus" NOT NULL DEFAULT 'AKTIF',
    "kodeStiker" TEXT NOT NULL,
    "diputuskanOleh" INTEGER,
    "catatanKeputusan" TEXT,
    "diputuskanAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SisaStok_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" SERIAL NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "tipe" "MoveType" NOT NULL,
    "jumlah" DECIMAL(12,3) NOT NULL,
    "catatan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Toko" (
    "id" SERIAL NOT NULL,
    "nama" TEXT NOT NULL,
    "jenis" TEXT NOT NULL DEFAULT 'SUPPLIER',
    "telp" TEXT NOT NULL DEFAULT '',
    "status" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Toko_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TokoAI" (
    "id" SERIAL NOT NULL,
    "tokoId" INTEGER NOT NULL,
    "publicId" TEXT,
    "alamat" TEXT,
    "linkToko" TEXT,
    "profilPublik" JSONB,
    "ratingPublik" DECIMAL(3,2),
    "jumlahPenilaian" INTEGER,
    "urlRating" TEXT,
    "tanggalAkses" TIMESTAMP(3),
    "statusVerifikasi" TEXT NOT NULL DEFAULT 'belum_terverifikasi',
    "nlpRingkasan" JSONB,
    "llmRingkasan" JSONB,

    CONSTRAINT "TokoAI_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UlasanToko" (
    "id" TEXT NOT NULL,
    "tokoAiId" INTEGER NOT NULL,
    "sourceReviewRef" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "textKind" TEXT NOT NULL,
    "teks" TEXT NOT NULL,
    "ratingUlasan" DECIMAL(3,2),
    "tanggalUlasan" TIMESTAMP(3),
    "tanggalAkses" TIMESTAMP(3) NOT NULL,
    "annotatedAspect" TEXT,
    "annotatedSentiment" TEXT,
    "hasilNlp" JSONB,

    CONSTRAINT "UlasanToko_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "nama" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "gagalN" INTEGER NOT NULL DEFAULT 0,
    "terkunciSampai" TIMESTAMP(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatCart" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "conversationId" VARCHAR(80) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "telegramTicket" TEXT,
    "telegramCode" TEXT,
    "telegramExpiresAt" TIMESTAMP(3),

    CONSTRAINT "ChatCart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatCartItem" (
    "id" SERIAL NOT NULL,
    "cartId" INTEGER NOT NULL,
    "materialId" INTEGER,
    "materialName" VARCHAR(150) NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "supplierId" INTEGER,
    "supplierName" VARCHAR(150),
    "supplierPublic" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ChatCartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatPurchaseRequest" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "conversationId" VARCHAR(80) NOT NULL,
    "cartVersion" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedBy" INTEGER,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatPurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BahanToko_bahanId_tokoId_key" ON "BahanToko"("bahanId", "tokoId");

-- CreateIndex
CREATE UNIQUE INDEX "ChecklistItem_teks_key" ON "ChecklistItem"("teks");

-- CreateIndex
CREATE UNIQUE INDEX "NotifikasiLog_kunci_key" ON "NotifikasiLog"("kunci");

-- CreateIndex
CREATE INDEX "Pengambilan_status_tanggal_idx" ON "Pengambilan"("status", "tanggal");

-- CreateIndex
CREATE INDEX "RestockItem_bahanId_expiredAt_idx" ON "RestockItem"("bahanId", "expiredAt");

-- CreateIndex
CREATE UNIQUE INDEX "SisaStok_kodeStiker_key" ON "SisaStok"("kodeStiker");

-- CreateIndex
CREATE INDEX "SisaStok_bahanId_status_tanggalAsal_idx" ON "SisaStok"("bahanId", "status", "tanggalAsal");

-- CreateIndex
CREATE INDEX "StockMovement_bahanId_createdAt_idx" ON "StockMovement"("bahanId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Toko_nama_key" ON "Toko"("nama");

-- CreateIndex
CREATE UNIQUE INDEX "TokoAI_tokoId_key" ON "TokoAI"("tokoId");

-- CreateIndex
CREATE UNIQUE INDEX "TokoAI_publicId_key" ON "TokoAI"("publicId");

-- CreateIndex
CREATE INDEX "UlasanToko_tokoAiId_idx" ON "UlasanToko"("tokoAiId");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "ChatCart_userId_conversationId_key" ON "ChatCart"("userId", "conversationId");

-- CreateIndex
CREATE INDEX "ChatCartItem_cartId_idx" ON "ChatCartItem"("cartId");

-- CreateIndex
CREATE INDEX "ChatPurchaseRequest_status_createdAt_idx" ON "ChatPurchaseRequest"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ChatPurchaseRequest_userId_conversationId_cartVersion_key" ON "ChatPurchaseRequest"("userId", "conversationId", "cartVersion");

-- AddForeignKey
ALTER TABLE "BahanToko" ADD CONSTRAINT "BahanToko_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BahanToko" ADD CONSTRAINT "BahanToko_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES "Toko"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opname" ADD CONSTRAINT "Opname_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opname" ADD CONSTRAINT "Opname_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pengambilan" ADD CONSTRAINT "Pengambilan_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pengambilan" ADD CONSTRAINT "Pengambilan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PesananBelanja" ADD CONSTRAINT "PesananBelanja_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PesananItem" ADD CONSTRAINT "PesananItem_pesananId_fkey" FOREIGN KEY ("pesananId") REFERENCES "PesananBelanja"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PesananItem" ADD CONSTRAINT "PesananItem_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PesananItem" ADD CONSTRAINT "PesananItem_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES "Toko"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Restock" ADD CONSTRAINT "Restock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Restock" ADD CONSTRAINT "Restock_pesananId_fkey" FOREIGN KEY ("pesananId") REFERENCES "PesananBelanja"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestockItem" ADD CONSTRAINT "RestockItem_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestockItem" ADD CONSTRAINT "RestockItem_restockId_fkey" FOREIGN KEY ("restockId") REFERENCES "Restock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestockItem" ADD CONSTRAINT "RestockItem_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES "Toko"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SisaStok" ADD CONSTRAINT "SisaStok_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SisaStok" ADD CONSTRAINT "SisaStok_diputuskanOleh_fkey" FOREIGN KEY ("diputuskanOleh") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SisaStok" ADD CONSTRAINT "SisaStok_indukId_fkey" FOREIGN KEY ("indukId") REFERENCES "SisaStok"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SisaStok" ADD CONSTRAINT "SisaStok_pengambilanId_fkey" FOREIGN KEY ("pengambilanId") REFERENCES "Pengambilan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TokoAI" ADD CONSTRAINT "TokoAI_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES "Toko"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UlasanToko" ADD CONSTRAINT "UlasanToko_tokoAiId_fkey" FOREIGN KEY ("tokoAiId") REFERENCES "TokoAI"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatCart" ADD CONSTRAINT "ChatCart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatCartItem" ADD CONSTRAINT "ChatCartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "ChatCart"("id") ON DELETE CASCADE ON UPDATE CASCADE;
