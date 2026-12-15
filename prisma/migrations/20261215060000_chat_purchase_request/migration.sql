CREATE TABLE "ChatPurchaseRequest" (
"id" SERIAL PRIMARY KEY, "userId" INTEGER NOT NULL, "conversationId" VARCHAR(80) NOT NULL,
"cartVersion" INTEGER NOT NULL, "snapshot" JSONB NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
"reviewedBy" INTEGER, "reviewedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "ChatPurchaseRequest_userId_conversationId_cartVersion_key" ON "ChatPurchaseRequest"("userId","conversationId","cartVersion");
CREATE INDEX "ChatPurchaseRequest_status_createdAt_idx" ON "ChatPurchaseRequest"("status","createdAt");
