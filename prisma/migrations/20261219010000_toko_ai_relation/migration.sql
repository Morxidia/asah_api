BEGIN;
-- Stop rather than merge distinct operational IDs sharing the same name.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Toko" GROUP BY nama HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Duplicate Toko names require manual review before migration';
  END IF;
END $$;
ALTER TABLE "Toko"
  ADD COLUMN "jenis" TEXT NOT NULL DEFAULT 'SUPPLIER',
  ADD COLUMN "telp" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "status" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX "Toko_nama_key" ON "Toko"("nama");
UPDATE "Toko" SET "status" = false, "jenis" = 'KANDIDAT_PUBLIK' WHERE "publicId" IS NOT NULL;
UPDATE "Toko" SET "telp" = "linkToko" WHERE "linkToko" ~ '^\+?[0-9 ()-]+$';
INSERT INTO "Toko" (nama,jenis,status)
SELECT nama,'KANDIDAT_PUBLIK',false FROM "KandidatSupplierPublik"
ON CONFLICT (nama) DO NOTHING;

CREATE TABLE "TokoAI" (
  id SERIAL PRIMARY KEY,
  "tokoId" INTEGER NOT NULL UNIQUE REFERENCES "Toko"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "publicId" TEXT UNIQUE,
  alamat TEXT, "linkToko" TEXT, "profilPublik" JSONB,
  "ratingPublik" DECIMAL(3,2), "jumlahPenilaian" INTEGER, "urlRating" TEXT,
  "tanggalAkses" TIMESTAMP(3),
  "statusVerifikasi" TEXT NOT NULL DEFAULT 'belum_terverifikasi',
  "nlpRingkasan" JSONB, "llmRingkasan" JSONB,
  CONSTRAINT "TokoAI_rating_check" CHECK ("ratingPublik" IS NULL OR "ratingPublik" BETWEEN 0 AND 5)
);
INSERT INTO "TokoAI" ("tokoId","publicId",alamat,"linkToko","profilPublik","ratingPublik","jumlahPenilaian","urlRating","tanggalAkses","statusVerifikasi","nlpRingkasan","llmRingkasan")
SELECT id,"publicId",alamat,"linkToko","profilPublik","ratingPublik","jumlahPenilaian","urlRating","tanggalAkses","statusVerifikasi","nlpRingkasan","llmRingkasan" FROM "Toko";
INSERT INTO "TokoAI" ("tokoId","publicId",alamat,"linkToko","profilPublik","ratingPublik","jumlahPenilaian","urlRating","tanggalAkses","statusVerifikasi","nlpRingkasan","llmRingkasan")
SELECT t.id,c."publicId",c.alamat,c."linkToko",c."profilPublik",c."ratingPublik",c."jumlahPenilaian",c."urlRating",c."tanggalAkses",c."statusVerifikasi",c."nlpRingkasan",c."llmRingkasan"
FROM "KandidatSupplierPublik" c JOIN "Toko" t ON t.nama=c.nama
ON CONFLICT ("tokoId") DO UPDATE SET
 "publicId"=EXCLUDED."publicId",alamat=EXCLUDED.alamat,"linkToko"=EXCLUDED."linkToko",
 "profilPublik"=EXCLUDED."profilPublik","ratingPublik"=EXCLUDED."ratingPublik",
 "jumlahPenilaian"=EXCLUDED."jumlahPenilaian","urlRating"=EXCLUDED."urlRating",
 "tanggalAkses"=EXCLUDED."tanggalAkses","statusVerifikasi"=EXCLUDED."statusVerifikasi",
 "nlpRingkasan"=EXCLUDED."nlpRingkasan","llmRingkasan"=EXCLUDED."llmRingkasan";

CREATE TABLE "UlasanToko" (
 id TEXT PRIMARY KEY,
 "tokoAiId" INTEGER NOT NULL REFERENCES "TokoAI"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "sourceReviewRef" TEXT, "sourceUrl" TEXT NOT NULL, "textKind" TEXT NOT NULL,
 teks TEXT NOT NULL, "ratingUlasan" DECIMAL(3,2), "tanggalUlasan" TIMESTAMP(3),
 "tanggalAkses" TIMESTAMP(3) NOT NULL, "annotatedAspect" TEXT, "annotatedSentiment" TEXT,
 "hasilNlp" JSONB,
 CONSTRAINT "UlasanToko_rating_check" CHECK ("ratingUlasan" IS NULL OR "ratingUlasan" BETWEEN 0 AND 5)
);
CREATE INDEX "UlasanToko_tokoAiId_idx" ON "UlasanToko"("tokoAiId");
INSERT INTO "UlasanToko" (id,"tokoAiId","sourceReviewRef","sourceUrl","textKind",teks,"tanggalUlasan","tanggalAkses","annotatedAspect","annotatedSentiment","hasilNlp")
SELECT r.id,a.id,r."sourceReviewRef",r."sourceUrl",r."textKind",r.text,r."sourceDate",r."accessedAt",r."annotatedAspect",r."annotatedSentiment",r."nlpPrediction"
FROM "SupplierReview" r JOIN "TokoAI" a ON a."tokoId"=r."tokoId";
INSERT INTO "UlasanToko" (id,"tokoAiId","sourceReviewRef","sourceUrl","textKind",teks,"tanggalUlasan","tanggalAkses","annotatedAspect","annotatedSentiment","hasilNlp")
SELECT r.id,a.id,r."sourceReviewRef",r."sourceUrl",r."textKind",r.text,r."sourceDate",r."accessedAt",r."annotatedAspect",r."annotatedSentiment",r."nlpPrediction"
FROM "KandidatSupplierReview" r JOIN "KandidatSupplierPublik" c ON c.id=r."kandidatId" JOIN "TokoAI" a ON a."publicId"=c."publicId"
ON CONFLICT (id) DO UPDATE SET "hasilNlp"=EXCLUDED."hasilNlp";

DROP TABLE "SupplierReview";
DROP TABLE "KandidatSupplierReview";
DROP TABLE "KandidatSupplierPublik";
ALTER TABLE "Toko" DROP COLUMN "publicId", DROP COLUMN alamat, DROP COLUMN "linkToko",
 DROP COLUMN "profilPublik", DROP COLUMN "ratingPublik", DROP COLUMN "jumlahPenilaian",
 DROP COLUMN "urlRating", DROP COLUMN "tanggalAkses", DROP COLUMN "statusVerifikasi",
 DROP COLUMN "nlpRingkasan", DROP COLUMN "llmRingkasan";
COMMIT;
