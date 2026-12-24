import { restock } from "./orders.js";
import QRCode from "qrcode";
import { seasonCalendar } from "../seasonCalendar.js";
import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { safeRouter, normalizeEmail } from "../http.js";
import { createStaffInvite } from "../staffInvites.js";
import { notifyUser } from "../push.js";
import { SHOWCASE_KEY, isShowcaseOn } from "./ibay.js";
import { features, featuresSchema, saveFeatures } from "../features.js";
import { homeLayout, homeLayoutSchema, saveHomeLayout, DEFAULT_HOME_LAYOUT } from "../homeLayout.js";
import { MONEY_KEY, moneySettings } from "../money.js";
import { alibePaySchema, alibePaySettings, saveAlibePay } from "../alibePay.js";
import { ratingsFor } from "../serializers.js";
import { signedSlipUrl } from "./slips.js";
import { invalidate } from "../cache.js";
import { Prisma } from "@prisma/client";
import { categoryIndex, clearCategoryCaches, descendants } from "../categories.js";
import { adminGate, Access } from "../roles.js";
import { activatePurchase } from "../purchaseActivation.js";
import { graceCutoff, plansFor } from "../sellers.js";
import { loadPromotions, promotionsError, promotionsSchema, savePromotions, todayMv } from "../promotions.js";
import { bmlStatus, setSimulation } from "../bml.js";
import { cardOnCancelled } from "../orderCard.js";
import { monitoringReport } from "../monitoring.js";
import { autoPayoutBlock, payoutAmount, staffPaidOut, takeBackPayout, tryAutoPayout } from "../payouts.js";

// Feeds are cached for up to a minute; staff changes show at once on the
// server that handled them (other replicas catch up within the minute).
const clearFeedCaches = () => ["categories", "home:", "ibay:", "boosted"].forEach(invalidate);

// The report queue: what people have flagged, and what staff did about it.
export const adminRouter = safeRouter();

// Admins only, except the few routes shared with portal roles (src/roles.ts).
adminRouter.use(adminGate);

// ---- dashboard: the Overview's numbers (admins only) ---------------------------
// Totals, growth and money at a glance, plus 30 days of daily counts in
// Maldives time. Cached briefly: it's a handful of counts over big tables.
let dashboardCache: { at: number; body: unknown } | null = null;
adminRouter.get("/dashboard", async (_req, res) => {
  if (dashboardCache && Date.now() - dashboardCache.at < 60_000) return res.json(dashboardCache.body);
  const now = Date.now();
  const ago = (days: number) => new Date(now - days * 86_400_000);
  const people = { isSystem: false };
  const [
    users, users1, users7, users30, usersPrev30, verified, banned, active1, active7, active30,
    stores, premium, storePlans,
    listingsByStatus, listings7,
    ordersByStatus, delivered30, deliveredPrev30,
    cardPaid30, plans30, searches7, openReports, topSearches, topCategories,
  ] = await Promise.all([
    prisma.user.count({ where: people }),
    prisma.user.count({ where: { ...people, createdAt: { gte: ago(1) } } }),
    prisma.user.count({ where: { ...people, createdAt: { gte: ago(7) } } }),
    prisma.user.count({ where: { ...people, createdAt: { gte: ago(30) } } }),
    prisma.user.count({ where: { ...people, createdAt: { gte: ago(60), lt: ago(30) } } }),
    prisma.user.count({ where: { ...people, verificationStatus: "VERIFIED" } }),
    prisma.user.count({ where: { ...people, bannedAt: { not: null } } }),
    prisma.session.groupBy({ by: ["userId"], where: { lastUsedAt: { gte: ago(1) } } }).then((r) => r.length),
    prisma.session.groupBy({ by: ["userId"], where: { lastUsedAt: { gte: ago(7) } } }).then((r) => r.length),
    prisma.session.groupBy({ by: ["userId"], where: { lastUsedAt: { gte: ago(30) } } }).then((r) => r.length),
    prisma.store.count({ where: { status: "APPROVED" } }),
    prisma.purchase.count({ where: { kind: "PREMIUM_PLAN", status: "ACTIVE", endsAt: { gt: new Date() } } }),
    prisma.purchase.count({ where: { kind: "STORE_PLAN", status: "ACTIVE", endsAt: { gt: new Date() } } }),
    prisma.listing.groupBy({ by: ["status"], _count: true }),
    prisma.listing.count({ where: { createdAt: { gte: ago(7) } } }),
    prisma.order.groupBy({ by: ["status"], _count: true }),
    prisma.order.aggregate({ where: { status: "DELIVERED", updatedAt: { gte: ago(30) } }, _sum: { amount: true }, _count: true }),
    prisma.order.aggregate({ where: { status: "DELIVERED", updatedAt: { gte: ago(60), lt: ago(30) } }, _sum: { amount: true } }),
    prisma.cardPayment.aggregate({ where: { test: false, status: { in: ["HELD", "PAYOUT_DUE", "PAYOUT_SENDING", "PAID_OUT"] }, paidAt: { gte: ago(30) } }, _sum: { amount: true, fee: true }, _count: true }),
    prisma.purchase.aggregate({ where: { status: "ACTIVE", kind: { in: ["BOOST", "AD", "STORE_PLAN", "PREMIUM_PLAN"] }, updatedAt: { gte: ago(30) } }, _sum: { amount: true }, _count: true }),
    prisma.searchEvent.count({ where: { createdAt: { gte: ago(7) } } }),
    prisma.report.count({ where: { resolvedAt: null } }),
    prisma.searchEvent.groupBy({ by: ["term"], where: { createdAt: { gte: ago(7) } }, _count: { term: true }, orderBy: { _count: { term: "desc" } }, take: 8 }),
    prisma.listing.groupBy({ by: ["categoryId"], where: { status: "ACTIVE" }, _count: true, orderBy: { _count: { categoryId: "desc" } }, take: 6 }),
  ]);
  const catNames = new Map((await prisma.category.findMany({ where: { id: { in: topCategories.map((c) => c.categoryId) } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  // Daily counts for the last 30 days (Maldives time), zero-filled.
  const series = async (table: "User" | "Listing" | "Order") => {
    const extra = table === "User" ? Prisma.sql`AND "isSystem" = false` : Prisma.empty;
    const rows = await prisma.$queryRaw<Array<{ day: string; n: number }>>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Indian/Maldives', 'YYYY-MM-DD') AS day, count(*)::int AS n
      FROM ${Prisma.raw(`"${table}"`)} WHERE "createdAt" >= ${ago(30)} ${extra} GROUP BY 1`;
    const by = new Map(rows.map((r) => [r.day, r.n]));
    return Array.from({ length: 30 }, (_, i) => {
      const day = new Date(now - (29 - i) * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Indian/Maldives" });
      return { day, n: by.get(day) ?? 0 };
    });
  };
  const [signups, newListings, newOrders] = await Promise.all([series("User"), series("Listing"), series("Order")]);
  const count = <T extends { _count: number }>(rows: Array<T & { status: string }>, status: string) => rows.find((r) => r.status === status)?._count ?? 0;
  const body = {
    users: { total: users, today: users1, week: users7, month: users30, prevMonth: usersPrev30, verified, banned, active: { day: active1, week: active7, month: active30 } },
    sellers: { stores, premium, storePlans },
    listings: {
      active: count(listingsByStatus, "ACTIVE"), pending: count(listingsByStatus, "PENDING"), sold: count(listingsByStatus, "SOLD"),
      reserved: count(listingsByStatus, "RESERVED"), rejected: count(listingsByStatus, "REJECTED"), week: listings7,
    },
    orders: {
      open: count(ordersByStatus, "AWAITING_DISPATCH") + count(ordersByStatus, "DISPATCHED"), disputed: count(ordersByStatus, "DISPUTED"),
      delivered: count(ordersByStatus, "DELIVERED"), cancelled: count(ordersByStatus, "CANCELLED"),
      deliveredMonth: delivered30._count, salesMonth: delivered30._sum.amount ?? 0, salesPrevMonth: deliveredPrev30._sum.amount ?? 0,
    },
    money: { alibePayMonth: cardPaid30._sum.amount ?? 0, alibePayFeesMonth: cardPaid30._sum.fee ?? 0, alibePayCount: cardPaid30._count, plansMonth: plans30._sum.amount ?? 0, plansCount: plans30._count },
    searchesWeek: searches7,
    openReports,
    topSearches: topSearches.map((t) => ({ term: t.term, n: t._count.term })),
    topCategories: topCategories.map((c) => ({ name: catNames.get(c.categoryId) ?? "Other", n: c._count })),
    daily: { signups, listings: newListings, orders: newOrders },
  };
  dashboardCache = { at: Date.now(), body };
  res.json(body);
});

// Open reports grouped by what they're about, most-reported first.
adminRouter.get("/reports", async (_req, res) => {
  const reports = await prisma.report.findMany({
    where: { resolvedAt: null },
    include: {
      listing: { select: { id: true, title: true, images: true, price: true, hiddenAt: true, seller: { select: { id: true, name: true, createdAt: true } } } },
      reportedUser: { select: { id: true, name: true, createdAt: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  const groups = new Map<string, any>();
  for (const r of reports) {
    const key = r.listingId ? `listing:${r.listingId}` : `user:${r.reportedUserId}`;
    if (!groups.has(key)) {
      groups.set(key, { key, listing: r.listing, user: r.listing ? r.listing.seller : r.reportedUser, reports: [], latestAt: r.createdAt });
    }
    groups.get(key).reports.push({ id: r.id, reason: r.reason, details: r.details, createdAt: r.createdAt });
  }
  res.json([...groups.values()].sort((a, b) => b.reports.length - a.reports.length));
});

// The private iBay catalogue, newest first.
const IBAY_PAGE_SIZE = 40;

adminRouter.get("/ibay", async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const page = Math.max(0, Number(req.query.page) || 0);
  const where = q ? { title: { contains: q, mode: "insensitive" as const } } : {};
  const [items, total] = await Promise.all([
    prisma.ibayItem.findMany({ where, orderBy: { firstSeenAt: "desc" }, skip: page * IBAY_PAGE_SIZE, take: IBAY_PAGE_SIZE }),
    prisma.ibayItem.count({ where }),
  ]);
  res.json({ items, total, hasMore: (page + 1) * IBAY_PAGE_SIZE < total, showcaseOn: await isShowcaseOn() });
});

// Feature switches (src/features.ts).
// What Uptime Kuma sees (src/monitoring.ts), for the Status page. Admins only.
adminRouter.get("/monitoring", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(await monitoringReport());
});

adminRouter.get("/features", async (_req, res) => {
  res.json(await features());
});

adminRouter.put("/features", async (req, res) => {
  const parsed = featuresSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please try that again." });
  res.json(await saveFeatures(parsed.data));
});

// The order of Home's sections (src/homeLayout.ts).
adminRouter.get("/home-layout", async (_req, res) => {
  res.json({ layout: await homeLayout(), recommended: DEFAULT_HOME_LAYOUT });
});

adminRouter.put("/home-layout", async (req, res) => {
  const parsed = homeLayoutSchema.safeParse(req.body?.layout);
  if (!parsed.success) return res.status(400).json({ error: "Please try that again." });
  res.json({ layout: await saveHomeLayout(parsed.data), recommended: DEFAULT_HOME_LAYOUT });
});

const showcaseSchema = z.object({ on: z.boolean() });

// The one switch for showing iBay items to everyone in the app.
adminRouter.post("/ibay/showcase", async (req, res) => {
  const parsed = showcaseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please try that again." });
  const value = parsed.data.on ? "on" : "off";
  await prisma.appSetting.upsert({ where: { key: SHOWCASE_KEY }, update: { value }, create: { key: SHOWCASE_KEY, value } });
  clearFeedCaches();
  res.json({ showcaseOn: parsed.data.on });
});

adminRouter.post("/ibay/:id/hide", async (req, res) => {
  const parsed = z.object({ hidden: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please try that again." });
  const { count } = await prisma.ibayItem.updateMany({ where: { id: req.params.id }, data: { hiddenAt: parsed.data.hidden ? new Date() : null } });
  if (!count) return res.status(404).json({ error: "We couldn't find that item." });
  if (!parsed.data.hidden) await prisma.ibayReport.deleteMany({ where: { itemId: req.params.id } });
  clearFeedCaches();
  res.status(204).send();
});

// ---- Money ----------------------------------------------------------------------

const money = z.coerce.number().int().min(0).max(1_000_000);
const planPrices = z.object({ "3": money, "7": money, "30": money });
const settingsSchema = z.object({
  bankName: z.string().trim().max(60),
  accountName: z.string().trim().max(80),
  accountNumber: z.string().trim().max(40),
  feePercent: z.coerce.number().int().min(0).max(100),
  feeMinimum: money,
  boostPrices: planPrices,
  adPrices: planPrices,
  sellerPlans: z.object({ storeMonthly: money, storeYearly: money, premiumMonthly: money, premiumYearly: money }),
  premiumFreeBoosts: z.coerce.number().int().min(0).max(31),
  cardFeePercent: z.coerce.number().min(0).max(20).default(3),
  cardHoldDays: z.coerce.number().int().min(0).max(30).default(0),
  // Bands by item price; exactly one open-ended band (upTo: null), at the end.
  cardFeeTiers: z
    .array(z.object({ upTo: money.nullable(), percent: z.coerce.number().min(0).max(30) }))
    .min(1)
    .max(8)
    .refine((t) => t.filter((x) => x.upTo === null).length === 1 && t[t.length - 1].upTo === null, "The last fee band must cover everything above.")
    .refine((t) => t.slice(0, -1).every((x, i, a) => i === 0 || (x.upTo ?? 0) > (a[i - 1].upTo ?? 0)), "Fee bands must go up in price.")
    .optional(),
  cardFeeMinimum: money.optional(),
  autoPayouts: z.boolean().optional(),
  autoPayoutMax: money.optional(),
  autoPayoutDailyCap: money.optional(),
});

adminRouter.get("/money", async (_req, res) => {
  const purchases = await prisma.purchase.findMany({
    where: { OR: [{ status: { in: ["REQUESTED", "AWAITING_PAYMENT", "SUBMITTED"] } }, { status: "ACTIVE", OR: [{ kind: "BUY_FOR_YOU" }, { endsAt: { gt: new Date() } }] }] },
    include: { user: { select: { id: true, name: true, phone: true, email: true } } },
    orderBy: { updatedAt: "desc" },
  });
  // Slips are private: staff get links that work for an hour.
  // Card sales needing staff: refunds, and payouts not sent automatically.
  const cardSalesWaiting = await prisma.cardPayment.count({ where: { OR: [{ status: "REFUND_DUE" }, { status: { in: ["PAYOUT_DUE", "PAYOUT_SENDING"] } }] } });
  res.json({ settings: await moneySettings(), purchases: purchases.map((p) => ({ ...p, slipUrl: signedSlipUrl(p.slipUrl) })), cardPayments: await bmlStatus(), cardSalesWaiting });
});

adminRouter.put("/money/settings", async (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues.find((i) => i.code === "custom")?.message ?? "Please check the amounts and try again." });
  // Keep anything not sent (older apps) as it was.
  const value = JSON.stringify({ ...(await moneySettings()), ...Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined)) });
  await prisma.appSetting.upsert({ where: { key: MONEY_KEY }, update: { value }, create: { key: MONEY_KEY, value } });
  res.json(parsed.data);
});

// ---- Alibe Pay: launch switch and who can offer it (src/alibePay.ts) ----------

adminRouter.get("/alibe-pay", async (_req, res) => {
  res.json(await alibePaySettings());
});

adminRouter.put("/alibe-pay", async (req, res) => {
  const parsed = alibePaySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please check the Alibe Pay settings." });
  const saved = await saveAlibePay(parsed.data);
  ["home:", "boosted"].forEach(invalidate);
  res.json(saved);
});

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("QUOTE"), amount: money.refine((a) => a > 0) }),
  z.object({ action: z.literal("APPROVE") }),
  z.object({ action: z.literal("COMPLETE") }),
  z.object({ action: z.literal("REJECT"), note: z.string().trim().min(3).max(200) }),
]);

const DAY_MS = 86_400_000;

// Every step only applies from the status before it, so a double tap does nothing.
adminRouter.post("/purchases/:id", async (req, res) => {
  const parsed = actionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please check the details and try again." });
  const body = parsed.data;
  const purchase = await prisma.purchase.findUnique({ where: { id: req.params.id } });
  if (!purchase) return res.status(404).json({ error: "We couldn't find that purchase." });
  const now = new Date();
  const move = (from: Array<typeof purchase.status>, data: Parameters<typeof prisma.purchase.updateMany>[0]["data"]) =>
    prisma.purchase.updateMany({ where: { id: purchase.id, status: { in: from } }, data });
  const label = purchase.itemTitle ?? purchase.adTitle ?? "your purchase";
  let changed = 0;
  let message: [string, string] | null = null;

  if (body.action === "QUOTE") {
    if (purchase.kind !== "BUY_FOR_YOU") return res.status(400).json({ error: "Only buy-for-you requests need a total." });
    changed = (await move(["REQUESTED"], { status: "AWAITING_PAYMENT", amount: body.amount })).count;
    message = ["It's available", `${label}: pay MVR ${body.amount.toLocaleString()} and we'll get it for you.`];
  } else if (body.action === "APPROVE") {
    // Same as a confirmed card payment (src/purchaseActivation.ts), which
    // also tells the customer.
    changed = (await activatePurchase(purchase.id, ["SUBMITTED"])) ? 1 : 0;
  } else if (body.action === "COMPLETE") {
    changed = (await move(["ACTIVE"], { status: "COMPLETED" })).count;
    message = ["All done", `${label} is complete. Thanks for using Alibe.`];
  } else {
    changed = (await move(["REQUESTED", "AWAITING_PAYMENT", "SUBMITTED", "ACTIVE"], { status: "REJECTED", note: body.note })).count;
    message = ["Update on your purchase", `${label}: ${body.note}`];
  }
  if (!changed) return res.status(409).json({ error: "This purchase has already moved on. Please refresh." });
  if (message) notifyUser(purchase.userId, message[0], message[1], { type: "purchase", purchaseId: purchase.id });
  res.status(204).send();
});

const resolveSchema = z
  .object({
    listingId: z.string().optional(),
    reportedUserId: z.string().optional(),
    action: z.enum(["DISMISS", "REMOVE_LISTING", "BAN"]),
  })
  .refine((r) => !!r.listingId !== !!r.reportedUserId, { message: "target" })
  .refine((r) => r.action !== "REMOVE_LISTING" || !!r.listingId, { message: "target" });

adminRouter.post("/reports/resolve", async (req, res) => {
  const parsed = resolveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please choose what to do with this report." });
  const { listingId, reportedUserId, action } = parsed.data;
  const now = new Date();
  const listing = listingId ? await prisma.listing.findUnique({ where: { id: listingId }, select: { id: true, title: true, sellerId: true } }) : null;
  if (listingId && !listing) return res.status(404).json({ error: "This listing is no longer available." });
  const targetReports = listingId ? { listingId } : { reportedUserId };

  // Moderators handle reports; closing an account is for admins.
  if (action === "BAN" && !(res.locals.access as Access | undefined)?.admin) {
    return res.status(403).json({ error: "Only admins can ban accounts. Remove the listing, or ask an admin." });
  }

  if (action === "DISMISS") {
    await prisma.$transaction([
      prisma.report.updateMany({ where: { ...targetReports, resolvedAt: null }, data: { resolvedAt: now } }),
      // Back on sale if the reports had auto-hidden it.
      ...(listingId ? [prisma.listing.update({ where: { id: listingId }, data: { hiddenAt: null } })] : []),
    ]);
    return res.status(204).send();
  }

  if (action === "REMOVE_LISTING") {
    await prisma.$transaction([
      prisma.report.updateMany({ where: { listingId, resolvedAt: null }, data: { resolvedAt: now } }),
      prisma.listing.update({ where: { id: listingId! }, data: { hiddenAt: now } }),
    ]);
    notifyUser(listing!.sellerId, "Your listing was removed", `"${listing!.title}" broke Alibe's rules.`, { type: "listing_removed" });
    return res.status(204).send();
  }

  const userId = listing ? listing.sellerId : reportedUserId!;
  const error = await banUser(userId);
  if (error) return res.status(error.status).json({ error: error.message });
  res.status(204).send();
});

// Closes an account: listings come down, sessions end, unsent orders are
// cancelled and the phone/email can't sign up again. Returns an error to send,
// or null on success.
async function banUser(userId: string): Promise<{ status: number; message: string } | null> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.isSystem) return { status: 404, message: "We couldn't find that account." };
  if (user.isAdmin) return { status: 400, message: "Staff accounts can't be banned here." };
  if (user.bannedAt) return null;
  const now = new Date();
  const contacts = [user.phone, user.email].filter((c): c is string => !!c);
  // Orders not sent yet can't happen now. One already on its way stays open so
  // the buyer can still confirm it or report a problem.
  const stranded = await prisma.order.findMany({
    where: { status: "AWAITING_DISPATCH", OR: [{ sellerId: userId }, { buyerId: userId }] },
    select: { id: true, sellerId: true, buyerId: true, listingId: true, quantity: true },
  });
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { bannedAt: now } }),
    prisma.bannedContact.createMany({ data: contacts.map((value) => ({ value })), skipDuplicates: true }),
    prisma.session.deleteMany({ where: { userId } }),
    prisma.listing.updateMany({ where: { sellerId: userId, hiddenAt: null }, data: { hiddenAt: now } }),
    prisma.order.updateMany({ where: { id: { in: stranded.map((o) => o.id) } }, data: { status: "CANCELLED" } }),
    prisma.report.updateMany({ where: { resolvedAt: null, OR: [{ reportedUserId: userId }, { listing: { sellerId: userId } }] }, data: { resolvedAt: now } }),
  ]);
  // A banned buyer's orders give the stock back to their sellers.
  for (const o of stranded) if (o.sellerId !== userId) await prisma.$transaction((tx) => restock(tx, o)).catch(() => {});
  // Card payments on those orders go back to the buyer.
  const refunded = new Set<string>();
  for (const o of stranded) if (await prisma.$transaction((tx) => cardOnCancelled(tx, o.id, "The order was cancelled: the other account was closed."))) refunded.add(o.id);
  for (const o of stranded) {
    const other = o.sellerId === userId ? o.buyerId : o.sellerId;
    const text = refunded.has(o.id) && other === o.buyerId ? "The seller's account was closed for breaking Alibe's rules. Alibe will refund your card payment." : "The other person's account was closed for breaking Alibe's rules. Please don't send them any money.";
    notifyUser(other, "Your order was cancelled", text, { type: "order", orderId: o.id });
  }
  return null;
}

// Reopens a banned account. Only listings that came down with the ban go back
// up; ones removed earlier for breaking the rules stay down.
async function unbanUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.bannedAt) return;
  const contacts = [user.phone, user.email].filter((c): c is string => !!c);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { bannedAt: null } }),
    prisma.bannedContact.deleteMany({ where: { value: { in: contacts } } }),
    prisma.listing.updateMany({ where: { sellerId: userId, hiddenAt: user.bannedAt }, data: { hiddenAt: null } }),
  ]);
}

// Every account that has ever listed something, for the staff Sellers screen.
const SELLERS_PAGE_SIZE = 40;

adminRouter.get("/sellers", async (req, res) => {
  const q = String(req.query.q ?? "").trim().replace(/^@/, "").slice(0, 60);
  const page = Math.max(0, Number(req.query.page) || 0);
  const banned = req.query.banned === "1";
  const match = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          { username: { contains: q, mode: "insensitive" as const } },
          { email: { contains: q, mode: "insensitive" as const } },
          { phone: { contains: q.replace(/[\s-]/g, "") } },
        ],
      }
    : {};
  // Everyone who has listed; a search finds anyone (an admin may want to give
  // a free plan to someone who hasn't posted yet).
  const where = { isSystem: false, ...(q ? {} : { listings: { some: {} } }), ...(banned ? { bannedAt: { not: null } } : {}), ...match };
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      include: {
        store: { select: { status: true } },
        _count: {
          select: {
            listings: true,
            reportsAgainst: { where: { resolvedAt: null } },
          },
        },
      },
      orderBy: [{ listings: { _count: "desc" } }, { createdAt: "desc" }],
      skip: page * SELLERS_PAGE_SIZE,
      take: SELLERS_PAGE_SIZE,
    }),
    prisma.user.count({ where }),
  ]);
  const ids = users.map((u) => u.id);
  const [active, ratings, plans, free] = await Promise.all([
    prisma.listing.groupBy({ by: ["sellerId"], where: { sellerId: { in: ids }, status: "ACTIVE", hiddenAt: null }, _count: { _all: true } }),
    ratingsFor(ids),
    plansFor(ids),
    prisma.purchase.findMany({ where: { userId: { in: ids }, ...FREE_PLAN, status: "ACTIVE", endsAt: { gt: new Date() } }, select: { userId: true, kind: true } }),
  ]);
  const activeBy = new Map(active.map((a) => [a.sellerId, a._count._all]));
  res.json({
    total,
    hasMore: (page + 1) * SELLERS_PAGE_SIZE < total,
    sellers: users.map((u) => ({
      id: u.id,
      name: u.name,
      username: u.username,
      phone: u.phone,
      email: u.email,
      avatarColor: u.avatarColor,
      avatarUrl: u.avatarUrl,
      verified: u.verificationStatus === "VERIFIED",
      isAdmin: u.isAdmin,
      createdAt: u.createdAt,
      bannedAt: u.bannedAt,
      totalListings: u._count.listings,
      activeListings: activeBy.get(u.id) ?? 0,
      openReports: u._count.reportsAgainst,
      rating: ratings.get(u.id) ?? { average: 0, count: 0 },
      // Plans running now (end dates), whether one is a free one from Alibe,
      // and which can be given: Premium needs an ID check or approved store,
      // a Store plan an approved store.
      premiumUntil: plans.get(u.id)?.premium ?? null,
      storeUntil: plans.get(u.id)?.store ?? null,
      freePremium: free.some((f) => f.userId === u.id && f.kind === "PREMIUM_PLAN"),
      freeStore: free.some((f) => f.userId === u.id && f.kind === "STORE_PLAN"),
      canPremium: u.verificationStatus === "VERIFIED" || u.store?.status === "APPROVED",
      canStore: u.store?.status === "APPROVED",
    })),
  });
});

adminRouter.post("/users/:id/ban", async (req, res) => {
  const error = await banUser(req.params.id);
  if (error) return res.status(error.status).json({ error: error.message });
  res.status(204).send();
});

// Free Premium or Store, handed out by an admin: a plan like a paid one (so
// the badge, top placement, Alibe Pay and expiry all just work) that cost
// nothing. Added after any plan already running, so no paid days are lost.
// "No end date" is 100 years. Ending it cancels only the free ones.
const FREE_PLAN = { amount: 0, reference: { startsWith: "FREE-" } };
const freePlanSchema = z.object({ plan: z.enum(["PREMIUM", "STORE"]), days: z.union([z.literal(30), z.literal(90), z.literal(365), z.literal(0)]) });

adminRouter.post("/users/:id/free-plan", async (req, res) => {
  const parsed = freePlanSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Pick a plan and how long." });
  const { plan, days } = parsed.data;
  const kind = plan === "PREMIUM" ? "PREMIUM_PLAN" : "STORE_PLAN";
  const [user, admin] = await Promise.all([
    prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, name: true, bannedAt: true, verificationStatus: true, store: { select: { status: true } } } }),
    prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true } }),
  ]);
  if (!user) return res.status(404).json({ error: "We couldn't find that person." });
  if (user.bannedAt) return res.status(400).json({ error: "They're banned. Unban them first." });
  if (plan === "STORE" && user.store?.status !== "APPROVED")
    return res.status(400).json({ error: "They need an approved store first. Approve their store application, then give the plan." });
  if (plan === "PREMIUM" && user.verificationStatus !== "VERIFIED" && user.store?.status !== "APPROVED")
    return res.status(400).json({ error: "Premium needs a checked ID or an approved store first. Approve their ID check, then give it." });
  const now = new Date();
  const current = await prisma.purchase.findFirst({ where: { userId: user.id, kind, status: "ACTIVE", endsAt: { gt: now } }, orderBy: { endsAt: "desc" } });
  const start = current?.endsAt && current.endsAt > now ? current.endsAt : now;
  const length = days || 36500;
  const tag = Math.random().toString(36).slice(2, 10).toUpperCase();
  await prisma.purchase.create({
    data: {
      kind,
      status: "ACTIVE",
      userId: user.id,
      amount: 0,
      reference: `FREE-${tag}`,
      clientRequestId: `free-${user.id}-${Date.now()}-${tag}`,
      days: length,
      startsAt: start,
      endsAt: new Date(start.getTime() + length * 86_400_000),
      note: `Free from Alibe, given by ${admin?.name ?? "an admin"}`,
      // No "renew soon" nudges for something they didn't pay for.
      renewalReminded: true,
      reminderStage: 4,
    },
  });
  ["home:", "boosted", "premium-sellers"].forEach(invalidate);
  const name = plan === "PREMIUM" ? "Premium" : "Store";
  const how = days === 0 ? "" : days === 365 ? " for a year" : ` for ${days} days`;
  notifyUser(user.id, `Free ${name} from Alibe`, `You've got ${name}${how}, on us. Enjoy!`, { type: "plan" });
  res.status(201).json({ ok: true });
});

adminRouter.delete("/users/:id/free-plan", async (req, res) => {
  const plan = req.query.plan === "STORE" ? "STORE_PLAN" : req.query.plan === "PREMIUM" ? "PREMIUM_PLAN" : null;
  if (!plan) return res.status(400).json({ error: "Which plan?" });
  const ended = await prisma.purchase.updateMany({ where: { userId: req.params.id, kind: plan, ...FREE_PLAN, status: "ACTIVE" }, data: { status: "CANCELLED", endsAt: graceCutoff() } });
  ["home:", "boosted", "premium-sellers"].forEach(invalidate);
  res.json({ ended: ended.count });
});

adminRouter.post("/users/:id/unban", async (req, res) => {
  await unbanUser(req.params.id);
  res.status(204).send();
});

// Open disputes, oldest first, with each side's evidence count.
adminRouter.get("/disputes", async (_req, res) => {
  const orders = await prisma.order.findMany({
    where: { status: "DISPUTED" },
    include: {
      listing: { select: { id: true, title: true, images: true } },
      buyer: { select: { id: true, name: true } },
      seller: { select: { id: true, name: true } },
      _count: { select: { evidence: true } },
    },
    orderBy: { updatedAt: "asc" },
  });
  res.json(orders.map((o) => ({ id: o.id, amount: o.amount, problem: o.problem, updatedAt: o.updatedAt, conversationId: o.conversationId, deliveryMethod: o.deliveryMethod, cargoReceiptUrl: o.cargoReceiptUrl, listing: o.listing, buyer: o.buyer, seller: o.seller, evidenceCount: o._count.evidence })));
});

// ---- staff and roles -----------------------------------------------------------
// Admins create staff logins (username + password) and choose their access:
// admin, or any mix of portal roles. Staff use these on admin.alibe.online /
// portal.alibe.online; nothing on the marketplace gives staff access.

const roleList = z.array(z.enum(["SELLER_APPROVER", "POST_APPROVER", "MODERATOR", "SUPPORT"])).max(4);
const staffSelect = {
  id: true,
  name: true,
  email: true,
  username: true,
  avatarColor: true,
  avatarUrl: true,
  isAdmin: true,
  staffRoles: true,
  adminCredential: { select: { lockedUntil: true } },
  staffInvites: { select: { expiresAt: true }, orderBy: { expiresAt: "desc" }, take: 1 },
} as const;
const serializeStaff = ({ adminCredential, staffInvites, ...s }: Prisma.UserGetPayload<{ select: typeof staffSelect }>) => ({
  ...s,
  hasLogin: !!adminCredential,
  locked: !!adminCredential?.lockedUntil && adminCredential.lockedUntil > new Date(),
  // A sign-in link that hasn't been used yet (and when it runs out).
  inviteExpiresAt: staffInvites[0] && staffInvites[0].expiresAt > new Date() ? staffInvites[0].expiresAt : null,
});
const usernameField = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, "Usernames are 3 to 30 letters, numbers, dots, dashes or underscores.");
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Please check the details.";

adminRouter.get("/staff", async (_req, res) => {
  const staff = await prisma.user.findMany({
    where: { isSystem: false, OR: [{ isAdmin: true }, { staffRoles: { isEmpty: false } }] },
    select: staffSelect,
    orderBy: [{ isAdmin: "desc" }, { name: "asc" }],
  });
  res.json({ staff: staff.map(serializeStaff) });
});

const staffAddSchema = z.object({
  name: z.string().trim().min(2, "Enter their name.").max(60),
  username: usernameField,
  admin: z.boolean().default(false),
  roles: roleList.default([]),
});

// A new staff login. It's its own account, separate from anyone's marketplace one.
adminRouter.post("/staff", async (req, res) => {
  const parsed = staffAddSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstIssue(parsed.error) });
  const { name, username, admin, roles } = parsed.data;
  if (!admin && !roles.length) return res.status(400).json({ error: "Choose admin or at least one role." });
  if (await prisma.user.findUnique({ where: { username } })) return res.status(409).json({ error: "That username is taken. Pick another." });
  const created = await prisma.user.create({ data: { name, username, isAdmin: admin, staffRoles: admin ? [] : roles } });
  // No password yet: they choose it through a one-time sign-in link.
  const invite = await createStaffInvite(created.id, req.userId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: created.id }, select: staffSelect });
  res.status(201).json({ member: serializeStaff(user), invite: { token: invite.token, expiresAt: invite.expiresAt, site: admin ? "admin" : "portal" } });
});

const staffEditSchema = z.object({ admin: z.boolean(), roles: roleList });

// Change someone's access. Removing admin from the last admin isn't allowed.
adminRouter.patch("/staff/:id", async (req, res) => {
  const parsed = staffEditSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please try again." });
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) return res.status(404).json({ error: "We couldn't find that account." });
  const { admin, roles } = parsed.data;
  if (!admin && !roles.length) return res.status(400).json({ error: "Choose admin or at least one role, or remove them instead." });
  if (user.isAdmin && !admin) {
    if (req.params.id === req.userId) return res.status(400).json({ error: "You can't remove your own admin access. Ask another admin." });
    const others = await prisma.user.count({ where: { isAdmin: true, isSystem: false, id: { not: user.id } } });
    if (others === 0) return res.status(400).json({ error: "Alibe needs at least one admin." });
  }
  const updated = await prisma.user.update({ where: { id: user.id }, data: { isAdmin: admin, staffRoles: admin ? [] : roles }, select: staffSelect });
  res.json(serializeStaff(updated));
});

const inviteSchema = z.object({ username: usernameField.optional() });

// A new one-time sign-in link: for someone who hasn't set a password yet, or
// who forgot theirs (their current password keeps working until it's used).
adminRouter.post("/staff/:id/invite", async (req, res) => {
  const parsed = inviteSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: firstIssue(parsed.error) });
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user || (!user.isAdmin && !user.staffRoles.length)) return res.status(404).json({ error: "That person isn't staff." });
  if (user.bannedAt) return res.status(400).json({ error: "That account is banned." });
  let username = user.username;
  if (!username) {
    username = parsed.data.username ?? null;
    if (!username) return res.status(400).json({ error: "Choose a username for them." });
    if (await prisma.user.findUnique({ where: { username } })) return res.status(409).json({ error: "That username is taken. Pick another." });
    await prisma.user.update({ where: { id: user.id }, data: { username } });
  }
  const invite = await createStaffInvite(user.id, req.userId);
  res.json({ token: invite.token, expiresAt: invite.expiresAt, site: user.isAdmin ? "admin" : "portal", username });
});

// Takes away all staff access: admin, roles, the login and its sessions.
adminRouter.delete("/staff/:id", async (req, res) => {
  if (req.params.id === req.userId) return res.status(400).json({ error: "You can't remove yourself. Ask another admin." });
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user || (!user.isAdmin && !user.staffRoles.length)) return res.status(404).json({ error: "That person isn't staff." });
  if (user.isAdmin && (await prisma.user.count({ where: { isAdmin: true, isSystem: false, id: { not: user.id } } })) === 0) {
    return res.status(400).json({ error: "Alibe needs at least one admin." });
  }
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { isAdmin: false, staffRoles: [] } }),
    prisma.adminCredential.deleteMany({ where: { userId: user.id } }),
    prisma.staffInvite.deleteMany({ where: { userId: user.id } }),
    prisma.session.deleteMany({ where: { userId: user.id, staff: true } }),
  ]);
  res.json({ ok: true });
});

// Card payments test mode (no API key needed): 24 hours at a time.
adminRouter.post("/card-test-mode", async (req, res) => {
  await setSimulation(req.body?.on === true);
  res.json(await bmlStatus());
});

// ---- card sales: payouts to sellers and refunds to buyers (src/orderCard.ts) ----
// Admins only. Money from card-paid orders sits in Alibe's BML account; staff
// send it on by bank transfer and record the transfer's reference here.

adminRouter.get("/card-sales", async (_req, res) => {
  const payments = await prisma.cardPayment.findMany({
    where: { OR: [{ status: { in: ["HELD", "PAYOUT_DUE", "PAYOUT_SENDING", "REFUND_DUE"] } }, { status: { in: ["PAID_OUT", "REFUNDED"] }, settledAt: { gt: new Date(Date.now() - 30 * 86_400_000) } }] },
    include: { order: { select: { id: true, status: true, listing: { select: { title: true } } } } },
    orderBy: { updatedAt: "desc" },
    take: 300,
  });
  const ids = [...new Set(payments.flatMap((p) => [p.buyerId, p.sellerId]))];
  const [people, accounts] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, phone: true, email: true } }),
    prisma.payoutAccount.findMany({ where: { userId: { in: [...new Set(payments.map((p) => p.sellerId))] } } }),
  ]);
  const person = new Map(people.map((u) => [u.id, u]));
  const account = new Map(accounts.map((a) => [a.userId, a]));
  const RECENT_CHANGE_MS = 7 * 86_400_000;
  // Why each due payout isn't going automatically (shown to staff).
  const blocks = new Map(await Promise.all(payments.filter((p) => p.status === "PAYOUT_DUE").map(async (p) => [p.id, await autoPayoutBlock(p.id)] as const)));
  res.json(
    payments.map((p) => {
      const acc = account.get(p.sellerId);
      return {
        id: p.id,
        status: p.status,
        amount: p.amount,
        fee: p.fee,
        // What to send: after Alibe's fee and anything the seller owed.
        payout: payoutAmount(p),
        deducted: p.deducted,
        payoutRef: p.payoutRef,
        payoutError: p.payoutError,
        settledBy: p.settledBy === "auto" ? "auto" : p.settledBy ? "staff" : null,
        clawedBackAt: p.clawedBackAt,
        autoBlock: blocks.get(p.id) ?? null,
        sellerOwes: acc?.owed ?? 0,
        reference: p.reference,
        test: p.test,
        paidAt: p.paidAt,
        payoutDueAt: p.payoutDueAt,
        refundReason: p.refundReason,
        settledAt: p.settledAt,
        settleNote: p.settleNote,
        order: { id: p.order.id, status: p.order.status, title: p.order.listing.title },
        buyer: person.get(p.buyerId) ?? null,
        seller: person.get(p.sellerId) ?? null,
        // Where to send the payout. A recent change is flagged: check with the
        // seller (by phone) before paying to a new account.
        payoutAccount: acc ? { bankName: acc.bankName, accountName: acc.accountName, accountNumber: acc.accountNumber, changedAt: acc.detailsChangedAt, changedRecently: Date.now() - acc.detailsChangedAt.getTime() < RECENT_CHANGE_MS } : null,
      };
    })
  );
});

const settleSchema = z.object({ note: z.string().trim().min(3).max(200) });

// Staff sent the seller their money from Alibe's bank, or refunded the buyer.
// A payout stuck in "sending" (the automatic sender failed mid-way) can be
// marked paid once staff have checked the bank.
adminRouter.post("/card-sales/:id/:action(paid-out|refunded)", async (req, res) => {
  const parsed = settleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Add the bank transfer reference (or a short note)." });
  const payment = await prisma.cardPayment.findUnique({ where: { id: req.params.id }, include: { order: { select: { conversationId: true, listing: { select: { title: true } } } } } });
  if (!payment) return res.status(404).json({ error: "We couldn't find that card payment." });
  if (req.params.action === "paid-out") {
    if (!(await staffPaidOut(payment.id, req.userId!, parsed.data.note))) return res.status(409).json({ error: "This sale isn't waiting for a payout." });
    return res.status(204).send();
  }
  const { count } = await prisma.cardPayment.updateMany({
    where: { id: payment.id, status: "REFUND_DUE" },
    data: { status: "REFUNDED", settledAt: new Date(), settledBy: req.userId, settleNote: parsed.data.note },
  });
  if (!count) return res.status(409).json({ error: "This payment isn't waiting for a refund." });
  const data = { type: "order", orderId: payment.orderId, conversationId: payment.order.conversationId };
  notifyUser(payment.buyerId, "Card payment refunded", `MVR ${payment.amount.toLocaleString("en-US")} for ${payment.order.listing.title} has been refunded to your card. Banks can take a few days to show it.`, data);
  res.status(204).send();
});

// Send one payout now through the automatic sender (it still checks it's safe).
adminRouter.post("/card-sales/:id/send", async (req, res) => {
  const block = await autoPayoutBlock(req.params.id);
  if (block) return res.status(409).json({ error: block });
  const result = await tryAutoPayout(req.params.id);
  if (result !== "sent") return res.status(409).json({ error: "It couldn't be sent. Check the bank, then mark it paid by hand." });
  res.status(204).send();
});

// Money taken back after a payout: a chargeback (the bank already took it from
// Alibe) or a refund decided after the seller was paid (Alibe refunds the
// buyer). The seller owes what they got; it comes out of their next payouts
// and their Alibe Pay is paused until then.
const takeBackSchema = z.object({ reason: z.string().trim().min(3).max(200), refundBuyer: z.boolean() });
adminRouter.post("/card-sales/:id/take-back", async (req, res) => {
  const parsed = takeBackSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Say why it's being taken back." });
  const done = await takeBackPayout(req.params.id, req.userId!, parsed.data.reason, parsed.data.refundBuyer);
  if (!done) return res.status(409).json({ error: "Only a payout that was already sent can be taken back, once." });
  notifyUser(done.sellerId, "Money taken back from a sale", `MVR ${done.owe.toLocaleString("en-US")} (${parsed.data.reason}) will come out of your next Alibe Pay payouts. Alibe Pay is paused until it's settled.`, { type: "order", orderId: done.orderId });
  res.status(204).send();
});

// ---- promotions: banners, events, discounts, season, staff notices ----------

// Test on phone: the link Expo Go opens for the latest build on the live site
// (Dockerfile.web makes it on every deploy), and its QR code. The link holds
// a secret, so only admins see it.
adminRouter.get("/test-on-phone", async (_req, res) => {
  const token = process.env.EXPO_TEST_TOKEN;
  const site = process.env.WEB_ORIGIN?.split(",")[0]?.trim();
  if (!token || !site) return res.json({ ready: false });
  const host = site.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const link = `exps://${host}/expo-test/${token}/manifest`;
  const qrSvg = await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  res.json({ ready: true, link, qrSvg, version: process.env.APP_VERSION ?? null });
});

adminRouter.get("/promotions", async (_req, res) => {
  const today = todayMv();
  // The automatic seasons coming up, so admins can see (and override) them.
  res.json({ promotions: await loadPromotions(), today, seasonCalendar: seasonCalendar(today, 380) });
});

adminRouter.put("/promotions", async (req, res) => {
  const parsed = promotionsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: promotionsError(parsed.error.issues[0]) });
  const bad = [...parsed.data.banners, ...parsed.data.events, ...parsed.data.discounts, ...parsed.data.staffNotices, ...(parsed.data.season ? [parsed.data.season] : [])].find((x) => x.endsOn < x.startsOn);
  if (bad) return res.status(400).json({ error: "An end date is before its start date." });
  await savePromotions(parsed.data);
  ["home:", "categories"].forEach(invalidate);
  res.json({ promotions: parsed.data });
});

// ---- categories ---------------------------------------------------------------
// Staff own the tree after the first seed (src/categoryTree.ts is only the
// starting set). Depth is unlimited; order is whatever staff set.

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "category";

async function uniqueSlug(name: string) {
  const base = slugify(name);
  for (let i = 0; ; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    if (!(await prisma.category.findUnique({ where: { slug } }))) return slug;
  }
}

// Staff see hidden ones too, with how many items sit directly in each.
adminRouter.get("/categories", async (_req, res) => {
  const [rows, counts] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.listing.groupBy({ by: ["categoryId"], where: { status: "ACTIVE", hiddenAt: null }, _count: { _all: true } }),
  ]);
  const countBy = new Map(counts.map((c) => [c.categoryId, c._count._all]));
  res.json(rows.map((c) => ({ ...c, ownCount: countBy.get(c.id) ?? 0 })));
});

const categoryNameField = z.string().trim().min(2, "name").max(60);
const keywordsField = z.array(z.string().trim().toLowerCase().min(2).max(40)).max(60);

adminRouter.post("/categories", async (req, res) => {
  const parsed = z.object({ name: categoryNameField, parentId: z.string().nullable() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Give the category a name (2 to 60 letters)." });
  const { name, parentId } = parsed.data;
  if (parentId && !(await prisma.category.findUnique({ where: { id: parentId } }))) return res.status(404).json({ error: "That category no longer exists." });
  const last = await prisma.category.findFirst({ where: { parentId }, orderBy: { sortOrder: "desc" } });
  const created = await prisma.category.create({ data: { name, parentId, slug: await uniqueSlug(name), sortOrder: (last?.sortOrder ?? -1) + 1 } });
  clearCategoryCaches();
  res.status(201).json(created);
});

adminRouter.patch("/categories/:id", async (req, res) => {
  const parsed = z
    .object({ name: categoryNameField.optional(), keywords: keywordsField.optional(), hidden: z.boolean().optional(), icon: z.string().max(40).nullable().optional(), parentId: z.string().nullable().optional() })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please check the name and search words." });
  const category = await prisma.category.findUnique({ where: { id: req.params.id } });
  if (!category) return res.status(404).json({ error: "That category no longer exists." });
  const data: Prisma.CategoryUncheckedUpdateInput = { ...parsed.data };
  if (parsed.data.parentId !== undefined && parsed.data.parentId !== category.parentId) {
    // Moving under itself or one of its own subcategories would make a loop.
    const index = await categoryIndex();
    if (parsed.data.parentId && descendants(index, category.slug).some((c) => c.id === parsed.data.parentId)) {
      return res.status(400).json({ error: "A category can't go inside one of its own subcategories." });
    }
    const last = await prisma.category.findFirst({ where: { parentId: parsed.data.parentId }, orderBy: { sortOrder: "desc" } });
    data.sortOrder = (last?.sortOrder ?? -1) + 1;
  }
  const updated = await prisma.category.update({ where: { id: category.id }, data });
  clearCategoryCaches();
  res.json(updated);
});

// Swaps with the neighbour above or below, after making the order 0..n-1.
adminRouter.post("/categories/:id/move", async (req, res) => {
  const direction = req.body?.direction === "up" ? -1 : 1;
  const category = await prisma.category.findUnique({ where: { id: req.params.id } });
  if (!category) return res.status(404).json({ error: "That category no longer exists." });
  const siblings = await prisma.category.findMany({ where: { parentId: category.parentId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const i = siblings.findIndex((s) => s.id === category.id);
  const j = i + direction;
  if (j < 0 || j >= siblings.length) return res.json({ ok: true });
  [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
  await prisma.$transaction(siblings.map((s, order) => prisma.category.update({ where: { id: s.id }, data: { sortOrder: order } })));
  clearCategoryCaches();
  res.json({ ok: true });
});

// Only categories without subcategories. Their items move up to the parent,
// so nothing disappears; a top category with items can't be deleted (hide it).
adminRouter.delete("/categories/:id", async (req, res) => {
  const category = await prisma.category.findUnique({ where: { id: req.params.id }, include: { _count: { select: { children: true, listings: true } } } });
  if (!category) return res.json({ ok: true });
  if (category._count.children) return res.status(400).json({ error: "Delete or move its subcategories first." });
  const parent = category.parentId ? await prisma.category.findUnique({ where: { id: category.parentId } }) : null;
  if (!parent && category._count.listings) return res.status(400).json({ error: "This top category still has listings. Hide it instead." });
  await prisma.$transaction([
    ...(parent
      ? [
          prisma.listing.updateMany({ where: { categoryId: category.id }, data: { categoryId: parent.id } }),
          prisma.ibayItem.updateMany({ where: { alibeCategory: category.slug }, data: { alibeCategory: parent.slug } }),
        ]
      : []),
    prisma.category.delete({ where: { id: category.id } }),
  ]);
  clearCategoryCaches();
  res.json({ ok: true, movedTo: parent?.name ?? null });
});
