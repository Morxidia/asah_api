CREATE TABLE "KandidatSupplierPublik" (
  "id" SERIAL NOT NULL,
  "publicId" TEXT NOT NULL,
  "nama" TEXT NOT NULL,
  "alamat" TEXT,
  "linkToko" TEXT,
  "profilPublik" JSONB,
  "ratingPublik" DECIMAL(3,2),
  "jumlahPenilaian" INTEGER,
  "urlRating" TEXT,
  "tanggalAkses" TIMESTAMP(3),
  "statusVerifikasi" TEXT NOT NULL DEFAULT 'PUBLIC_CANDIDATE',
  "nlpRingkasan" JSONB,
  "llmRingkasan" JSONB,
  CONSTRAINT "KandidatSupplierPublik_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "KandidatSupplierPublik_publicId_key" ON "KandidatSupplierPublik"("publicId");

CREATE TABLE "KandidatSupplierReview" (
  "id" TEXT NOT NULL,
  "kandidatId" INTEGER NOT NULL,
  "sourceUrl" TEXT NOT NULL,
  "sourceReviewRef" TEXT NOT NULL,
  "textKind" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "sourceDate" TIMESTAMP(3),
  "accessedAt" TIMESTAMP(3) NOT NULL,
  "annotatedAspect" TEXT NOT NULL,
  "annotatedSentiment" TEXT NOT NULL,
  "nlpPrediction" JSONB NOT NULL,
  CONSTRAINT "KandidatSupplierReview_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "KandidatSupplierReview_kandidatId_idx" ON "KandidatSupplierReview"("kandidatId");
ALTER TABLE "KandidatSupplierReview" ADD CONSTRAINT "KandidatSupplierReview_kandidatId_fkey"
  FOREIGN KEY ("kandidatId") REFERENCES "KandidatSupplierPublik"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Additive backfill. Historical Toko rows remain until references are audited.
INSERT INTO "KandidatSupplierPublik" ("publicId", "nama", "alamat", "linkToko", "profilPublik",
  "ratingPublik", "jumlahPenilaian", "urlRating", "tanggalAkses", "statusVerifikasi", "nlpRingkasan", "llmRingkasan")
SELECT "publicId", "nama", "alamat", "linkToko", "profilPublik", "ratingPublik", "jumlahPenilaian",
  "urlRating", "tanggalAkses", "statusVerifikasi", "nlpRingkasan", "llmRingkasan"
FROM "Toko" WHERE "publicId" IS NOT NULL
ON CONFLICT ("publicId") DO NOTHING;

INSERT INTO "KandidatSupplierReview" ("id", "kandidatId", "sourceUrl", "sourceReviewRef", "text",
  "textKind", "sourceDate", "accessedAt", "annotatedAspect", "annotatedSentiment", "nlpPrediction")
SELECT r."id", c."id", r."sourceUrl", r."sourceReviewRef", r."text", r."textKind",
  r."sourceDate", r."accessedAt", r."annotatedAspect", r."annotatedSentiment", r."nlpPrediction"
FROM "SupplierReview" r JOIN "Toko" t ON t."id" = r."tokoId"
JOIN "KandidatSupplierPublik" c ON c."publicId" = t."publicId"
ON CONFLICT ("id") DO NOTHING;
