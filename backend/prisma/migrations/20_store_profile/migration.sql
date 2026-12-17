-- A store's own profile: banner, about, address and its own contact numbers.
ALTER TABLE "Store" ADD COLUMN "bannerUrl" TEXT;
ALTER TABLE "Store" ADD COLUMN "about" TEXT;
ALTER TABLE "Store" ADD COLUMN "address" TEXT;
ALTER TABLE "Store" ADD COLUMN "phone" TEXT;
ALTER TABLE "Store" ADD COLUMN "whatsapp" TEXT;
ALTER TABLE "Store" ADD COLUMN "viber" TEXT;
