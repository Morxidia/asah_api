ALTER TABLE "Restock" ADD COLUMN IF NOT EXISTS "pesananId" INTEGER;
ALTER TABLE "RestockItem" ADD COLUMN IF NOT EXISTS "tokoId" INTEGER;

DO $$ BEGIN
  ALTER TABLE "Restock"
    ADD CONSTRAINT "Restock_pesananId_fkey"
    FOREIGN KEY ("pesananId") REFERENCES "PesananBelanja"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "RestockItem"
    ADD CONSTRAINT "RestockItem_tokoId_fkey"
    FOREIGN KEY ("tokoId") REFERENCES "Toko"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
