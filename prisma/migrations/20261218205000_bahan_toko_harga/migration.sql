ALTER TABLE "BahanToko" ADD COLUMN IF NOT EXISTS "harga" DECIMAL(14, 2);

UPDATE "BahanToko" bt
SET "harga" = latest."harga"
FROM (
  SELECT DISTINCT ON (ri."bahanId", r."tokoId")
    ri."bahanId",
    r."tokoId",
    ri."harga"
  FROM "RestockItem" ri
  JOIN "Restock" r ON r.id = ri."restockId"
  WHERE ri."harga" IS NOT NULL
  ORDER BY ri."bahanId", r."tokoId", ri.id DESC
) latest
WHERE bt."bahanId" = latest."bahanId"
  AND bt."tokoId" = latest."tokoId"
  AND bt."harga" IS NULL;
