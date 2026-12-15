-- CreateTable
CREATE TABLE "ChatCart" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "conversationId" VARCHAR(80) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "telegramTicket" TEXT,
    "telegramCode" TEXT,
    "telegramExpiresAt" TIMESTAMP(3),

    CONSTRAINT "ChatCart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatCartItem" (
    "id" SERIAL NOT NULL,
    "cartId" INTEGER NOT NULL,
    "materialId" INTEGER,
    "materialName" VARCHAR(150) NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "supplierId" INTEGER,
    "supplierName" VARCHAR(150),
    "supplierPublic" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ChatCartItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChatCart_userId_conversationId_key" ON "ChatCart"("userId", "conversationId");

-- CreateIndex
CREATE INDEX "ChatCartItem_cartId_idx" ON "ChatCartItem"("cartId");

-- AddForeignKey
ALTER TABLE "ChatCart" ADD CONSTRAINT "ChatCart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatCartItem" ADD CONSTRAINT "ChatCartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "ChatCart"("id") ON DELETE CASCADE ON UPDATE CASCADE;
