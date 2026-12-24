-- Ride Along: the buyer's optional drop pin, live sharing on a delivery, and
-- the seller's latest position (one row per order, no history).
ALTER TABLE "Order" ADD COLUMN "dropLat" DOUBLE PRECISION;
ALTER TABLE "Order" ADD COLUMN "dropLng" DOUBLE PRECISION;
ALTER TABLE "Order" ADD COLUMN "dropNote" TEXT;
ALTER TABLE "Order" ADD COLUMN "liveStartedAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "liveEndedAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "liveNearAt" TIMESTAMP(3);

CREATE TABLE "LivePosition" (
    "orderId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LivePosition_pkey" PRIMARY KEY ("orderId")
);

ALTER TABLE "LivePosition" ADD CONSTRAINT "LivePosition_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
