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
CREATE TYPE "PesananStatus" AS ENUM ('MENUNGGU', 'SELESAI');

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

    CONSTRAINT "BahanBaku_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BahanToko" (
    "id" SERIAL NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "tokoId" INTEGER NOT NULL,

    CONSTRAINT "BahanToko_pkey" PRIMARY KEY ("id")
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
    "status" "PesananStatus" NOT NULL DEFAULT 'MENUNGGU',

    CONSTRAINT "PesananBelanja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PesananItem" (
    "id" SERIAL NOT NULL,
    "pesananId" INTEGER NOT NULL,
    "bahanId" INTEGER NOT NULL,
    "tokoId" INTEGER NOT NULL,
    "jumlah" DECIMAL(12,3) NOT NULL,

    CONSTRAINT "PesananItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Restock" (
    "id" SERIAL NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tokoId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "Restock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RestockItem" (
    "id" SERIAL NOT NULL,
    "restockId" INTEGER NOT NULL,
    "bahanId" INTEGER NOT NULL,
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
    "alamat" TEXT,
    "linkToko" TEXT,

    CONSTRAINT "Toko_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "nama" TEXT NOT NULL,
    "username" TEXT,
    "pinHash" TEXT NOT NULL,
    "passwordHash" TEXT,
    "role" "Role" NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "gagalN" INTEGER NOT NULL DEFAULT 0,
    "terkunciSampai" TIMESTAMP(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BahanToko_bahanId_tokoId_key" ON "BahanToko"("bahanId", "tokoId");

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
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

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
ALTER TABLE "Restock" ADD CONSTRAINT "Restock_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES "Toko"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Restock" ADD CONSTRAINT "Restock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestockItem" ADD CONSTRAINT "RestockItem_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestockItem" ADD CONSTRAINT "RestockItem_restockId_fkey" FOREIGN KEY ("restockId") REFERENCES "Restock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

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
