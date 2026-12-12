-- How each order is paid, and the buyer's / seller's confirmation.
ALTER TABLE "Order" ADD COLUMN "payWith" TEXT;
ALTER TABLE "Order" ADD COLUMN "buyerPaidAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "sellerReceivedAt" TIMESTAMP(3);
