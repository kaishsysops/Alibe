-- "Still for sale?" nudges for listings untouched for a month.
ALTER TABLE "Listing" ADD COLUMN "staleNudgedAt" TIMESTAMP(3);
