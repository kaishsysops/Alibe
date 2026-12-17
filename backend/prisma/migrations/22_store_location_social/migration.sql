-- A store's map pin and social links.
ALTER TABLE "Store" ADD COLUMN "latitude" DOUBLE PRECISION;
ALTER TABLE "Store" ADD COLUMN "longitude" DOUBLE PRECISION;
ALTER TABLE "Store" ADD COLUMN "instagram" TEXT;
ALTER TABLE "Store" ADD COLUMN "tiktok" TEXT;
ALTER TABLE "Store" ADD COLUMN "facebook" TEXT;
ALTER TABLE "Store" ADD COLUMN "website" TEXT;
