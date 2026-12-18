CREATE TYPE "PesananStatus_new" AS ENUM ('draft', 'ordered', 'completed');

ALTER TABLE "PesananBelanja" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "PesananBelanja"
  ALTER COLUMN "status" TYPE "PesananStatus_new"
  USING (
    CASE "status"::text
      WHEN 'DRAFT' THEN 'draft'
      WHEN 'MENUNGGU' THEN 'ordered'
      WHEN 'SELESAI' THEN 'completed'
      ELSE 'draft'
    END
  )::"PesananStatus_new";

DROP TYPE "PesananStatus";
ALTER TYPE "PesananStatus_new" RENAME TO "PesananStatus";
ALTER TABLE "PesananBelanja" ALTER COLUMN "status" SET DEFAULT 'draft';
