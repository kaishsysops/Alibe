import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { moneySettings } from "./money.js";
import { notifyUser } from "./push.js";

// Paying sellers for Alibe Pay (card) sales, as soon as the buyer has the item.
//
//   delivered  ->  PAYOUT_DUE at once, minus Alibe's fee and anything the seller
//                  owes (src/orderCard.ts, releasePayout)
//   PAYOUT_DUE ->  sent automatically when it's safe (below), else staff send
//                  it from Alibe's bank and tap "Paid out" (Admin > Card sales)
//
// How money is never lost:
//   - nothing is paid before delivery, so a cancelled order is always refunded
//     from money Alibe still holds;
//   - each payout is claimed with one atomic update (PAYOUT_DUE ->
//     PAYOUT_SENDING) before anything is sent, so two servers can't both send
//     it; one that fails mid-way is never re-sent automatically (staff check
//     the bank first), so nobody is paid twice;
//   - the transfer uses the payment's own reference, so the bank can refuse a
//     repeat of it;
//   - money taken back after a payout (chargeback, refund) becomes "owed" on
//     the seller's payout account, comes out of their next payouts, and pauses
//     their Alibe Pay until it's settled;
//   - automatic payouts stop for staff when: the payout account changed in the
//     last ACCOUNT_COOLDOWN_MS (a hijacked account can't redirect money), the
//     payout is above autoPayoutMax, today's automatic total would pass
//     autoPayoutDailyCap, the seller is banned, or sending failed before.
//
// Senders:
//   test payments (BML test mode) -> a pretend transfer ("SIM-..."), no money
//     moves, so the whole flow can be tried before a bank API exists;
//   real payments -> the bank's payout API once one is connected
//     (sendBankTransfer below). Until then they wait for staff.

export const ACCOUNT_COOLDOWN_MS = 48 * 3600_000;
export const SIM_PAYOUT_PREFIX = "SIM-PAYOUT-";
const TICK_MS = 60_000;

type Transfer = { bankName: string; accountName: string; accountNumber: string; amount: number; reference: string };
type SendResult = { ok: true; ref: string } | { ok: false; error: string };

// The bank's outgoing-transfer API. Not connected yet: BML Connect only takes
// payments in. When Alibe gets a payout API, implement it here (and set
// PAYOUT_API_KEY); nothing else needs to change.
export const bankPayoutsConnected = () => !!process.env.PAYOUT_API_KEY?.trim();
async function sendBankTransfer(_t: Transfer): Promise<SendResult> {
  return { ok: false, error: "No bank payout API is connected yet." };
}

async function send(t: Transfer, test: boolean): Promise<SendResult> {
  if (test) return { ok: true, ref: `${SIM_PAYOUT_PREFIX}${crypto.randomBytes(6).toString("hex")}` };
  return sendBankTransfer(t);
}

const mvr = (n: number) => `MVR ${n.toLocaleString("en-US")}`;
export const payoutAmount = (p: { amount: number; fee: number; deducted: number }) => Math.max(0, p.amount - p.fee - p.deducted);

// Why a payout can't go automatically right now (null: it can).
export async function autoPayoutBlock(paymentId: string): Promise<string | null> {
  const m = await moneySettings();
  const p = await prisma.cardPayment.findUnique({ where: { id: paymentId } });
  if (!p || p.status !== "PAYOUT_DUE") return "Not waiting for a payout";
  if (!m.autoPayouts) return "Automatic payouts are off";
  if (!p.test && !bankPayoutsConnected()) return "No bank payout API is connected";
  if (p.payoutAttempts > 0) return "Sending failed before: check the bank, then pay by hand";
  const [account, seller] = await Promise.all([
    prisma.payoutAccount.findUnique({ where: { userId: p.sellerId } }),
    prisma.user.findUnique({ where: { id: p.sellerId }, select: { bannedAt: true } }),
  ]);
  if (!account?.accountNumber) return "The seller has no payout account";
  if (seller?.bannedAt) return "The seller is banned";
  if (Date.now() - account.detailsChangedAt.getTime() < ACCOUNT_COOLDOWN_MS) return "Payout account changed in the last 48 hours";
  const amount = payoutAmount(p);
  if (amount > m.autoPayoutMax) return `Above the automatic limit (${mvr(m.autoPayoutMax)})`;
  const since = new Date(new Date().setHours(0, 0, 0, 0));
  const today = await prisma.cardPayment.findMany({ where: { status: "PAID_OUT", settledBy: "auto", paidOutAt: { gte: since } }, select: { amount: true, fee: true, deducted: true } });
  const sentToday = today.reduce((sum, x) => sum + payoutAmount(x), 0);
  if (sentToday + amount > m.autoPayoutDailyCap) return `Today's automatic limit (${mvr(m.autoPayoutDailyCap)}) would be passed`;
  return null;
}

// Records a payout as done (automatic or by staff) and tells the seller.
async function markPaidOut(db: Prisma.TransactionClient, paymentId: string, by: string, ref: string | null, note?: string) {
  const { count } = await db.cardPayment.updateMany({
    where: { id: paymentId, status: { in: ["PAYOUT_DUE", "PAYOUT_SENDING"] } },
    data: { status: "PAID_OUT", settledAt: new Date(), paidOutAt: new Date(), settledBy: by, payoutRef: ref, settleNote: note ?? null, payoutError: null },
  });
  return count > 0;
}

async function tellSeller(paymentId: string) {
  const p = await prisma.cardPayment.findUnique({ where: { id: paymentId }, include: { order: { include: { listing: { select: { title: true } } } } } });
  if (!p) return;
  const test = p.test ? " (test, no money moved)" : "";
  notifyUser(p.sellerId, "You've been paid", `${mvr(payoutAmount(p))} for ${p.order.listing.title} is on its way to your bank account${test}.`, { type: "order", orderId: p.orderId });
}

// Staff sent it from Alibe's bank: mark it paid out.
export async function staffPaidOut(paymentId: string, staffId: string, note?: string) {
  const ok = await prisma.$transaction((db) => markPaidOut(db, paymentId, staffId, note ?? null, note));
  if (ok) await tellSeller(paymentId).catch(() => {});
  return ok;
}

// Sends one payout automatically, if it's safe. Returns what happened.
export async function tryAutoPayout(paymentId: string): Promise<"sent" | "blocked" | "failed"> {
  if (await autoPayoutBlock(paymentId)) return "blocked";
  // Claim it: only one server (and one tick) can win this.
  const { count } = await prisma.cardPayment.updateMany({ where: { id: paymentId, status: "PAYOUT_DUE", payoutAttempts: 0 }, data: { status: "PAYOUT_SENDING", payoutAttempts: { increment: 1 } } });
  if (!count) return "blocked";
  const p = await prisma.cardPayment.findUniqueOrThrow({ where: { id: paymentId } });
  const account = await prisma.payoutAccount.findUniqueOrThrow({ where: { userId: p.sellerId } });
  let result: SendResult;
  try {
    result = await send({ bankName: account.bankName, accountName: account.accountName, accountNumber: account.accountNumber, amount: payoutAmount(p), reference: p.reference }, p.test);
  } catch (e) {
    result = { ok: false, error: (e as Error).message };
  }
  if (result.ok) {
    await prisma.$transaction((db) => markPaidOut(db, paymentId, "auto", result.ok ? result.ref : null));
    await tellSeller(paymentId).catch(() => {});
    return "sent";
  }
  // Back to staff, with the reason. payoutAttempts stays at 1, so it's never
  // re-sent automatically.
  await prisma.cardPayment.update({ where: { id: paymentId }, data: { status: "PAYOUT_DUE", payoutError: result.error.slice(0, 300) } });
  return "failed";
}

// Every minute, on every server: send what's due and safe. Claims make it
// harmless that several servers run this at once.
async function tick() {
  const m = await moneySettings();
  if (!m.autoPayouts) return;
  const due = await prisma.cardPayment.findMany({ where: { status: "PAYOUT_DUE", payoutAttempts: 0, payoutDueAt: { lte: new Date() } }, select: { id: true }, orderBy: { payoutDueAt: "asc" }, take: 20 });
  for (const { id } of due) await tryAutoPayout(id).catch((e) => console.error("Auto payout failed:", (e as Error).message));
}

export function startPayoutSender() {
  setInterval(() => void tick().catch(() => {}), TICK_MS).unref();
}

// ---- money owed back -------------------------------------------------------------

// A payout was taken back (chargeback, or a refund decided after the seller
// was paid): the seller owes what they got for it, Alibe gives up its fee, so
// Alibe ends up exactly even. `refundBuyer`: Alibe still has to refund the
// buyer (a chargeback has already taken it from Alibe).
export async function takeBackPayout(paymentId: string, staffId: string, reason: string, refundBuyer: boolean) {
  return prisma.$transaction(async (db) => {
    const p = await db.cardPayment.findUnique({ where: { id: paymentId } });
    if (!p || p.status !== "PAID_OUT" || p.clawedBackAt) return null;
    const owe = p.amount - p.fee;
    await db.cardPayment.update({
      where: { id: p.id },
      data: { clawedBackAt: new Date(), refundReason: reason, ...(refundBuyer ? { status: "REFUND_DUE" } : {}) },
    });
    await db.payoutAccount.update({ where: { userId: p.sellerId }, data: { owed: { increment: owe } } });
    await db.payoutAdjustment.create({ data: { userId: p.sellerId, amount: owe, reason: `Taken back: ${reason}`, cardPaymentId: p.id, createdBy: staffId } });
    return { sellerId: p.sellerId, owe, orderId: p.orderId };
  });
}

// Inside the delivery transaction: what this payout keeps back to settle what
// the seller owes. The account row is locked so two payouts released at once
// can't both settle the same debt.
export async function settleOwedFrom(db: Prisma.TransactionClient, sellerId: string, paymentId: string, payout: number) {
  const rows = await db.$queryRaw<Array<{ owed: number }>>`SELECT "owed" FROM "PayoutAccount" WHERE "userId" = ${sellerId} FOR UPDATE`;
  const owed = rows[0]?.owed ?? 0;
  const deduct = Math.min(owed, payout);
  if (deduct <= 0) return 0;
  await db.payoutAccount.update({ where: { userId: sellerId }, data: { owed: { decrement: deduct } } });
  await db.payoutAdjustment.create({ data: { userId: sellerId, amount: -deduct, reason: "Kept from a payout", cardPaymentId: paymentId } });
  return deduct;
}
