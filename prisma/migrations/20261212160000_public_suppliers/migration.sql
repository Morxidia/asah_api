BEGIN;
-- AlterTable
ALTER TABLE "Toko" ADD COLUMN     "jumlahPenilaian" INTEGER,
ADD COLUMN     "llmRingkasan" JSONB,
ADD COLUMN     "nlpRingkasan" JSONB,
ADD COLUMN     "profilPublik" JSONB,
ADD COLUMN     "publicId" TEXT,
ADD COLUMN     "ratingPublik" DECIMAL(3,2),
ADD COLUMN     "statusVerifikasi" TEXT NOT NULL DEFAULT 'OPERATIONAL',
ADD COLUMN     "tanggalAkses" TIMESTAMP(3),
ADD COLUMN     "urlRating" TEXT;

-- CreateTable
CREATE TABLE "SupplierReview" (
    "id" TEXT NOT NULL,
    "tokoId" INTEGER NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "sourceReviewRef" TEXT NOT NULL,
    "textKind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sourceDate" TIMESTAMP(3),
    "accessedAt" TIMESTAMP(3) NOT NULL,
    "annotatedAspect" TEXT NOT NULL,
    "annotatedSentiment" TEXT NOT NULL,
    "nlpPrediction" JSONB NOT NULL,

    CONSTRAINT "SupplierReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplierReview_tokoId_idx" ON "SupplierReview"("tokoId");

-- CreateIndex
CREATE UNIQUE INDEX "Toko_publicId_key" ON "Toko"("publicId");

-- AddForeignKey
ALTER TABLE "SupplierReview" ADD CONSTRAINT "SupplierReview_tokoId_fkey" FOREIGN KEY ("tokoId") REFERENCES "Toko"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
