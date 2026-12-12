-- Stock: how many of an item the seller has, and how many have sold.
ALTER TABLE "Listing" ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Listing" ADD COLUMN "soldCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1;
-- Reserved and sold items have none left to sell.
UPDATE "Listing" SET "quantity" = 0 WHERE "status" IN ('RESERVED', 'SOLD');
UPDATE "Listing" l SET "soldCount" = s.n FROM (SELECT "listingId", COUNT(*)::int AS n FROM "Order" WHERE "status" = 'DELIVERED' GROUP BY "listingId") s WHERE s."listingId" = l.id;
