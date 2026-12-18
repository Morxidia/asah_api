UPDATE "RestockItem" ri
SET "tokoId" = r."tokoId"
FROM "Restock" r
WHERE ri."restockId" = r.id
  AND ri."tokoId" IS NULL;

ALTER TABLE "Restock" DROP CONSTRAINT IF EXISTS "Restock_tokoId_fkey";
ALTER TABLE "Restock" DROP COLUMN IF EXISTS "tokoId";
