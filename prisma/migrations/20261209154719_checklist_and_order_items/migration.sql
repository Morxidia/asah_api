-- AlterTable
ALTER TABLE "PesananItem" ADD COLUMN     "isChecked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ChecklistItem" (
    "id" SERIAL NOT NULL,
    "teks" TEXT NOT NULL,
    "selesai" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChecklistItem_teks_key" ON "ChecklistItem"("teks");

-- AddForeignKey
ALTER TABLE "PesananItem" ADD CONSTRAINT "PesananItem_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanBaku"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PesananItem" ADD CONSTRAINT "PesananItem_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES "Toko"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
