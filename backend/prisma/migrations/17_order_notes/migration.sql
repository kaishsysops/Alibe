-- Order updates Alibe posted in chats before they were marked: give them a
-- "system:" clientId so the app draws them as order notes, not as a message
-- the seller or buyer typed. First-person lines ("I'll pay...") are left alone.
UPDATE "Message"
SET "clientId" = 'system:' || "id"
WHERE "clientId" IS NULL
  AND (
    "text" LIKE 'Sold to you%'
    OR "text" LIKE 'Sent by ferry on %'
    OR "text" LIKE 'Out for delivery with %'
    OR "text" LIKE 'Ready for pickup%'
    OR "text" LIKE 'Delivered and verified with the buyer''s handover code.%'
    OR "text" LIKE 'Reported a problem with this delivery:%'
    OR "text" LIKE 'Cancelled this order. The item is available again.%'
    OR ("text" LIKE 'Paid MVR %' AND "text" LIKE '% in cash.')
    OR "text" LIKE 'Alibe staff closed the dispute:%'
  );
