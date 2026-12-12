-- Instant payouts on delivery, the automatic payout sender, and money owed back.
ALTER TYPE "CardPaymentStatus" ADD VALUE 'PAYOUT_SENDING';

ALTER TABLE "CardPayment" ADD COLUMN "deducted" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CardPayment" ADD COLUMN "payoutRef" TEXT;
ALTER TABLE "CardPayment" ADD COLUMN "payoutAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CardPayment" ADD COLUMN "payoutError" TEXT;
ALTER TABLE "CardPayment" ADD COLUMN "paidOutAt" TIMESTAMP(3);
ALTER TABLE "CardPayment" ADD COLUMN "clawedBackAt" TIMESTAMP(3);

ALTER TABLE "PayoutAccount" ADD COLUMN "owed" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "PayoutAdjustment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "cardPaymentId" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayoutAdjustment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PayoutAdjustment_userId_createdAt_idx" ON "PayoutAdjustment"("userId", "createdAt");
ALTER TABLE "PayoutAdjustment" ADD CONSTRAINT "PayoutAdjustment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "PayoutAccount"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
