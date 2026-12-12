-- Follow sellers and stores.
CREATE TABLE "Follow" (
  "followerId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "notifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Follow_pkey" PRIMARY KEY ("followerId", "sellerId")
);
CREATE INDEX "Follow_sellerId_idx" ON "Follow"("sellerId");
ALTER TABLE "Follow" ADD CONSTRAINT "Follow_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Follow" ADD CONSTRAINT "Follow_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Away mode.
ALTER TABLE "User" ADD COLUMN "awayUntil" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "awayNote" TEXT;
-- Fixed price (no offers) and a delivery fee per listing.
ALTER TABLE "Listing" ADD COLUMN "acceptsOffers" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Listing" ADD COLUMN "deliveryFee" INTEGER;
