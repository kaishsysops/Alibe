-- A store's own bank account for transfers, opening hours and pinned items.
ALTER TABLE "Store" ADD COLUMN "bankName" TEXT;
ALTER TABLE "Store" ADD COLUMN "bankAccountName" TEXT;
ALTER TABLE "Store" ADD COLUMN "bankAccountNumber" TEXT;
ALTER TABLE "Store" ADD COLUMN "bankChangedAt" TIMESTAMP(3);
ALTER TABLE "Store" ADD COLUMN "hours" JSONB;
ALTER TABLE "Store" ADD COLUMN "pinnedListingIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
