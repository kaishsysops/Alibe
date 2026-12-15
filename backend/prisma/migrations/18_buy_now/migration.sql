-- Buy now: orders the buyer places themselves at the listed price, with
-- their pickup or delivery choice and the delivery fee (part of "amount").
ALTER TABLE "Order"
  ADD COLUMN "viaBuyNow" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "requestedDelivery" "DeliveryOption",
  ADD COLUMN "deliveryFee" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "buyerNudgedAt" TIMESTAMP(3);

-- Unpaid Buy now orders are found by the reminder job every 10 minutes.
CREATE INDEX "Order_viaBuyNow_status_createdAt_idx" ON "Order"("viaBuyNow", "status", "createdAt");
