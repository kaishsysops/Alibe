import crypto from "node:crypto";
import { z } from "zod";
import { Prisma, Order } from "@prisma/client";
import { accessFor, can } from "../roles.js";
import { prisma } from "../db.js";
import { safeRouter, sendValidationError } from "../http.js";
import { publicUser, listingInclude, serializeListing } from "../serializers.js";
import { notifyUser } from "../push.js";
import { isBlockedBetween } from "./conversations.js";
import { chatLimitReached } from "../moderation.js";
import { endRideAlong } from "./rideAlong.js";
import { CardError, cardOnCancelled, cardOnDelivered, cardView, settleOrderCardPayment, startOrderCardPayment, transferAccount } from "../orderCard.js";

export const ordersRouter = safeRouter();

export const DELIVERIES_TO_VERIFY = 5;

const formatMvr = (n: number) => `MVR ${n.toLocaleString("en-US")}`;
const newHandoverCode = () => String(crypto.randomInt(1000, 10000));

type Tx = Prisma.TransactionClient;

// Not enough left to sell (createOrder).
export class StockError extends Error {}

const LIVE_ORDER = ["AWAITING_DISPATCH", "DISPATCHED"] as const;

// Creates the order for a sale and takes it from the listing's stock. Used
// when a seller accepts an offer and when they sell directly to a buyer from
// a chat. One live order per chat; the listing is reserved once nothing is
// left. The listing row is locked so two sales can't take the last one.
export async function createOrder(
  tx: Tx,
  input: { listingId: string; conversationId: string; buyerId: string; sellerId: string; amount: number; offerId?: string; quantity?: number }
) {
  const quantity = Math.max(1, input.quantity ?? 1);
  const mine = await tx.order.findFirst({ where: { listingId: input.listingId, conversationId: input.conversationId, status: { in: [...LIVE_ORDER] } } });
  if (mine) return { order: mine, created: false, left: -1 };
  await tx.$queryRaw`SELECT id FROM "Listing" WHERE id = ${input.listingId} FOR UPDATE`;
  const listing = await tx.listing.findUniqueOrThrow({ where: { id: input.listingId }, select: { quantity: true, status: true } });
  if (listing.status !== "ACTIVE" || listing.quantity < quantity) {
    throw new StockError(listing.status === "ACTIVE" && listing.quantity > 0 ? `Only ${listing.quantity} left.` : "This item is already reserved or sold.");
  }
  const left = listing.quantity - quantity;
  const order = await tx.order.create({ data: { ...input, quantity, handoverCode: newHandoverCode() } });
  await tx.listing.update({ where: { id: input.listingId }, data: { quantity: left, ...(left === 0 ? { status: "RESERVED" } : {}) } });
  return { order, created: true, left };
}

// What an order took from stock: its items for a multi-item order, otherwise
// its one listing.
async function orderLines(tx: Tx, order: { id: string; listingId: string; quantity: number }) {
  const items = await tx.orderItem.findMany({ where: { orderId: order.id }, select: { listingId: true, quantity: true } });
  return items.length ? items : [{ listingId: order.listingId, quantity: order.quantity }];
}

// Orders still on their way that hold some of this listing (as their main
// item or as one line of a multi-item order).
const liveOrdersFor = (listingId: string): Prisma.OrderWhereInput => ({
  status: { in: [...LIVE_ORDER] },
  OR: [{ listingId }, { items: { some: { listingId } } }],
});

// After a delivery: count the sale; a listing is sold out once nothing is
// left and no other order is still on its way.
export async function afterDelivery(tx: Tx, order: { id: string; listingId: string; quantity: number }) {
  for (const line of await orderLines(tx, order)) {
    const l = await tx.listing.update({ where: { id: line.listingId }, data: { soldCount: { increment: line.quantity } }, select: { quantity: true } });
    const live = await tx.order.count({ where: liveOrdersFor(line.listingId) });
    if (l.quantity === 0 && live === 0) await tx.listing.update({ where: { id: line.listingId }, data: { status: "SOLD" } });
  }
}

// A cancelled order puts its stock back, and a reserved listing is for sale again.
export async function restock(tx: Tx, order: { id: string; listingId: string; quantity: number }) {
  for (const line of await orderLines(tx, order)) {
    const l = await tx.listing.update({ where: { id: line.listingId }, data: { quantity: { increment: line.quantity } }, select: { status: true } });
    if (l.status === "RESERVED") await tx.listing.update({ where: { id: line.listingId }, data: { status: "ACTIVE" } });
  }
}

const orderInclude = {
  listing: { include: listingInclude },
  buyer: true,
  seller: true,
  cardPayments: { orderBy: { createdAt: "desc" } },
  items: { include: { listing: { select: { id: true, title: true, images: true } } } },
} as const;
type FullOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

// The handover code is the buyer's proof of delivery, so only the buyer ever
// receives it.
async function serializeOrder(o: FullOrder, viewerId: string) {
  // Ride Along's pin and position come from /orders/:id/ride-along, which
  // decides who may see them; the order itself only says whether it's on.
  const { cardPayments: _payments, items, dropLat, dropLng, dropNote: _dropNote, liveNearAt: _near, liveEndedAt, liveStartedAt, ...rest } = o;
  return {
    ...rest,
    rideAlong: { active: !!liveStartedAt && !liveEndedAt, hasDrop: dropLat != null && dropLng != null },
    // Multi-item orders: every item, with what it cost each.
    items: items.map((i) => ({ listingId: i.listingId, title: i.listing.title, image: i.listing.images[0] ?? null, price: i.price, quantity: i.quantity })),
    handoverCode: viewerId === o.buyerId ? o.handoverCode : null,
    listing: serializeListing(o.listing),
    buyer: publicUser(o.buyer),
    seller: publicUser(o.seller),
    // How the seller usually wants to be paid (suggested until the buyer picks).
    paymentMethod: o.seller.paymentMethod,
    // Bank transfer: where to send it. Only the buyer of a live order sees it.
    sellerBank: viewerId === o.buyerId && o.payWith === "BANK_TRANSFER" && (o.status === "AWAITING_DISPATCH" || o.status === "DISPATCHED") ? await transferAccount(o.sellerId, o.listing.storeId) : null,
    role: viewerId === o.sellerId ? "SELLER" : "BUYER",
    // Card payment (Premium sellers and stores): whether the buyer can pay by
    // card, and where a card payment stands (src/orderCard.ts).
    card: await cardView(o, viewerId),
  };
}

// `note`: an order update the app draws as a centred note ("Sold to you for
// MVR 500..."), marked by a "system:" clientId. First-person lines posted for
// someone ("I'll pay MVR 500 by bank transfer.") stay as that person's bubble.
async function systemMessage(tx: Tx, order: Order, senderId: string, text: string, note = true) {
  await tx.message.create({ data: { conversationId: order.conversationId, senderId, text, ...(note ? { clientId: `system:${crypto.randomUUID()}` } : {}) } });
  await tx.conversation.update({ where: { id: order.conversationId }, data: { updatedAt: new Date() } });
}

export async function deliveredCount(sellerId: string) {
  return prisma.order.count({ where: { sellerId, status: "DELIVERED" } });
}

ordersRouter.get("/mine/:userId", async (req, res) => {
  const { userId } = req.params;
  const role = req.query.role === "SELLING" ? "SELLING" : req.query.role === "BUYING" ? "BUYING" : undefined;
  const orders = await prisma.order.findMany({
    where: role === "SELLING" ? { sellerId: userId } : role === "BUYING" ? { buyerId: userId } : { OR: [{ buyerId: userId }, { sellerId: userId }] },
    include: orderInclude,
    orderBy: { updatedAt: "desc" },
  });
  res.json(await Promise.all(orders.map((o) => serializeOrder(o, userId))));
});

// A seller's sales at a glance: delivered this month and last (Maldives
// time), and what's waiting to be sent.
ordersRouter.get("/mine/:userId/summary", async (req, res) => {
  const sellerId = req.params.userId;
  const mv = new Date(Date.now() + 5 * 3600_000);
  const monthStart = new Date(Date.UTC(mv.getUTCFullYear(), mv.getUTCMonth(), 1) - 5 * 3600_000);
  const lastStart = new Date(Date.UTC(mv.getUTCFullYear(), mv.getUTCMonth() - 1, 1) - 5 * 3600_000);
  const [month, last, toSend] = await Promise.all([
    prisma.order.aggregate({ where: { sellerId, status: "DELIVERED", deliveredAt: { gte: monthStart } }, _sum: { amount: true, quantity: true }, _count: true }),
    prisma.order.aggregate({ where: { sellerId, status: "DELIVERED", deliveredAt: { gte: lastStart, lt: monthStart } }, _sum: { amount: true } }),
    prisma.order.count({ where: { sellerId, status: "AWAITING_DISPATCH" } }),
  ]);
  res.json({ month: { sold: month._sum.quantity ?? 0, orders: month._count, amount: month._sum.amount ?? 0 }, lastMonthAmount: last._sum.amount ?? 0, toSend });
});

ordersRouter.get("/:id", async (req, res) => {
  const userId = String(req.query.userId ?? "");
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: orderInclude });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  if (userId !== order.buyerId && userId !== order.sellerId) return res.status(403).json({ error: "You're not part of this order." });
  res.json(await serializeOrder(order, userId));
});

// Seller sells directly to the buyer in a chat (no offer), at the asking
// price unless they enter another amount.
const directSchema = z.object({ conversationId: z.string(), sellerId: z.string(), amount: z.number().int().nonnegative().optional(), quantity: z.number().int().min(1).max(999).optional() });

ordersRouter.post("/", async (req, res) => {
  const parsed = directSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const conversation = await prisma.conversation.findUnique({ where: { id: parsed.data.conversationId }, include: { listing: true } });
  if (!conversation) return res.status(404).json({ error: "This conversation no longer exists." });
  if (conversation.sellerId !== parsed.data.sellerId) return res.status(403).json({ error: "Only the seller can start an order." });
  if (conversation.listing.status !== "ACTIVE") {
    const existing = await prisma.order.findFirst({ where: { listingId: conversation.listingId, conversationId: conversation.id, status: { not: "CANCELLED" } }, include: orderInclude });
    // Double tap: the order this seller just created comes back unchanged.
    if (existing) return res.status(200).json(await serializeOrder(existing, parsed.data.sellerId));
    return res.status(409).json({ error: "This item is already reserved or sold." });
  }
  const quantity = parsed.data.quantity ?? 1;
  const amount = parsed.data.amount ?? conversation.listing.price * quantity;
  let order: Order;
  try {
    ({ order } = await prisma.$transaction(async (tx) => {
      const result = await createOrder(tx, { listingId: conversation.listingId, conversationId: conversation.id, buyerId: conversation.buyerId, sellerId: conversation.sellerId, amount, quantity });
      if (result.created) await systemMessage(tx, result.order, conversation.sellerId, `Sold to you${quantity > 1 ? ` (${quantity} of them)` : ""} for ${formatMvr(amount)}. The seller will arrange delivery.`);
      return result;
    }));
  } catch (e) {
    if (e instanceof StockError) return res.status(409).json({ error: e.message });
    throw e;
  }
  notifyUser(order.buyerId, "Your order is confirmed", `${conversation.listing.title} for ${formatMvr(amount)}`, { type: "order", orderId: order.id, conversationId: order.conversationId });
  const full = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  res.status(201).json(await serializeOrder(full, parsed.data.sellerId));
});

// Buy now: the buyer orders at the listed price without waiting for the
// seller to send an order from the chat. The chat is opened (or reused) so
// both sides can sort out delivery, and the same stock-safe createOrder runs.
// Guards: not your own item, not someone you've blocked, not while the seller
// is away, and at most MAX_OPEN_UNPAID orders nobody has paid for yet, so
// one account can't reserve a pile of items it never pays for.
const MAX_OPEN_UNPAID = 3;
// A card payment that's been started or has gone through: the buyer can no
// longer cancel on their own.
const PAID_CARD = ["PENDING", "HELD", "PAYOUT_DUE", "PAYOUT_SENDING", "PAID_OUT"] as const;
const buyNowSchema = z.object({
  listingId: z.string(),
  buyerId: z.string(),
  quantity: z.number().int().min(1).max(999).optional(),
  // Pickup, or one of the ways the seller delivers (listing.deliveryOptions).
  delivery: z.enum(["PICKUP", "FERRY", "COURIER"]).optional(),
});

// Unpaid Buy now orders: nobody has paid, no card payment has gone through,
// and the buyer hasn't settled on cash (cash is paid at the handover).
const unpaidBuyNow = (extra: Prisma.OrderWhereInput = {}): Prisma.OrderWhereInput => ({
  viaBuyNow: true,
  status: "AWAITING_DISPATCH",
  buyerPaidAt: null,
  OR: [{ payWith: null }, { payWith: { not: "CASH" } }],
  cardPayments: { none: { status: { in: ["HELD", "PAYOUT_DUE", "PAYOUT_SENDING", "PAID_OUT"] } } },
  ...extra,
});

ordersRouter.post("/buy-now", async (req, res) => {
  const parsed = buyNowSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { listingId, buyerId } = parsed.data;
  const quantity = parsed.data.quantity ?? 1;
  const delivery = parsed.data.delivery ?? "PICKUP";
  const listing = await prisma.listing.findUnique({ where: { id: listingId }, include: { seller: true } });
  if (!listing || listing.hiddenAt) return res.status(404).json({ error: "This listing is no longer available." });
  if (listing.sellerId === buyerId) return res.status(400).json({ error: "You can't buy your own item." });
  if (await isBlockedBetween(buyerId, listing.sellerId)) return res.status(403).json({ error: "You can't buy from this seller." });
  if (listing.seller.awayUntil && listing.seller.awayUntil > new Date()) {
    const until = listing.seller.awayUntil.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return res.status(409).json({ error: `${listing.seller.name} is away until ${until}. Message them, or try again then.` });
  }

  const where = { listingId_buyerId: { listingId, buyerId } };
  const existingChat = await prisma.conversation.findUnique({ where, select: { id: true } });
  // Pressed twice, or already bought: hand back the live order for this chat.
  if (existingChat) {
    const live = await prisma.order.findFirst({ where: { conversationId: existingChat.id, status: { in: [...LIVE_ORDER] } }, include: orderInclude });
    if (live) return res.status(200).json(await serializeOrder(live, buyerId));
  }
  if (listing.status !== "ACTIVE") return res.status(409).json({ error: "This item is already reserved or sold." });
  if (!listing.deliveryOptions.includes(delivery)) {
    return res.status(400).json({ error: delivery === "PICKUP" ? "This seller only delivers. Pick a delivery option." : "This seller doesn't deliver that way." });
  }
  if (!existingChat && (await chatLimitReached(buyerId))) {
    return res.status(429).json({ error: "New accounts can start 20 chats a day. Please try again tomorrow." });
  }
  const unpaid = await prisma.order.count({ where: unpaidBuyNow({ buyerId }) });
  if (unpaid >= MAX_OPEN_UNPAID) {
    return res.status(429).json({ error: `You have ${unpaid} orders waiting for payment. Pay for or cancel one of those first.` });
  }

  // Delivery: the seller's fee when they've set one (null: not set, so it's
  // agreed in the chat and not part of the total).
  const deliveryFee = delivery === "PICKUP" ? 0 : (listing.deliveryFee ?? 0);
  const amount = listing.price * quantity + deliveryFee;
  const how =
    delivery === "PICKUP"
      ? "Picking it up."
      : `Delivery by ${delivery === "FERRY" ? "ferry" : "courier"}${deliveryFee ? ` (${formatMvr(deliveryFee)} included)` : listing.deliveryFee === null ? ", cost to agree here" : ", free"}.`;
  let order: Order;
  try {
    ({ order } = await prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.upsert({ where, update: {}, create: { listingId, buyerId, sellerId: listing.sellerId } });
      const result = await createOrder(tx, { listingId, conversationId: conversation.id, buyerId, sellerId: listing.sellerId, amount, quantity });
      if (result.created) {
        await tx.order.update({ where: { id: result.order.id }, data: { viaBuyNow: true, requestedDelivery: delivery, deliveryFee } });
        await systemMessage(tx, result.order, buyerId, `Bought with Buy now${quantity > 1 ? ` (${quantity} of them)` : ""} for ${formatMvr(amount)}. ${how}`);
      }
      return result;
    }));
  } catch (e) {
    if (e instanceof StockError) return res.status(409).json({ error: e.message });
    throw e;
  }
  notifyUser(listing.sellerId, "New order with Buy now", `${listing.title} for ${formatMvr(amount)}. ${delivery === "PICKUP" ? "They'll pick it up." : "Send it once they've paid."}`, { type: "order", orderId: order.id, conversationId: order.conversationId });
  const full = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  res.status(201).json(await serializeOrder(full, buyerId));
});

// Buy several items from one seller as one order: one delivery fee (the
// highest of the items' fees, since it's one parcel), one payment and one
// handover code. Same guards as Buy now. The chat is the one for the first
// item; every item's stock is taken in the same transaction, so either the
// whole order goes through or none of it does.
const bundleSchema = z.object({
  buyerId: z.string(),
  items: z
    .array(z.object({ listingId: z.string(), quantity: z.number().int().min(1).max(999).optional() }))
    .min(2)
    .max(20),
  delivery: z.enum(["PICKUP", "FERRY", "COURIER"]).optional(),
});

ordersRouter.post("/bundle", async (req, res) => {
  const parsed = bundleSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { buyerId } = parsed.data;
  const delivery = parsed.data.delivery ?? "PICKUP";
  // The same listing twice counts once, with the quantities added up.
  const wanted = new Map<string, number>();
  for (const i of parsed.data.items) wanted.set(i.listingId, (wanted.get(i.listingId) ?? 0) + (i.quantity ?? 1));
  if (wanted.size < 2) return res.status(400).json({ error: "Pick at least two different items." });
  const ids = [...wanted.keys()];
  const listings = await prisma.listing.findMany({ where: { id: { in: ids } }, include: { seller: true } });
  if (listings.length !== ids.length || listings.some((l) => l.hiddenAt)) return res.status(404).json({ error: "One of these items is no longer available." });
  // Keep the buyer's order (the first item leads the chat and the order).
  listings.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const first = listings[0];
  const sellerId = first.sellerId;
  if (listings.some((l) => l.sellerId !== sellerId)) return res.status(400).json({ error: "Everything in one order has to come from the same seller." });
  if (sellerId === buyerId) return res.status(400).json({ error: "You can't buy your own items." });
  if (await isBlockedBetween(buyerId, sellerId)) return res.status(403).json({ error: "You can't buy from this seller." });
  if (first.seller.awayUntil && first.seller.awayUntil > new Date()) {
    const until = first.seller.awayUntil.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return res.status(409).json({ error: `${first.seller.name} is away until ${until}. Message them, or try again then.` });
  }

  const where = { listingId_buyerId: { listingId: first.id, buyerId } };
  const existingChat = await prisma.conversation.findUnique({ where, select: { id: true } });
  // Pressed twice: hand back the live order for this chat.
  if (existingChat) {
    const live = await prisma.order.findFirst({ where: { conversationId: existingChat.id, status: { in: [...LIVE_ORDER] } }, include: orderInclude });
    if (live) return res.status(200).json(await serializeOrder(live, buyerId));
  }
  const gone = listings.find((l) => l.status !== "ACTIVE");
  if (gone) return res.status(409).json({ error: `${gone.title} is already reserved or sold.` });
  const cant = listings.find((l) => !l.deliveryOptions.includes(delivery));
  if (cant) {
    return res.status(400).json({ error: delivery === "PICKUP" ? `${cant.title} is delivery only. Pick a delivery option.` : `${cant.title} can't be sent that way. Pick another.` });
  }
  if (!existingChat && (await chatLimitReached(buyerId))) {
    return res.status(429).json({ error: "New accounts can start 20 chats a day. Please try again tomorrow." });
  }
  const unpaid = await prisma.order.count({ where: unpaidBuyNow({ buyerId }) });
  if (unpaid >= MAX_OPEN_UNPAID) {
    return res.status(429).json({ error: `You have ${unpaid} orders waiting for payment. Pay for or cancel one of those first.` });
  }

  // One parcel, one fee: the highest fee any of the items asks for. If none
  // has a fee set, it's agreed in the chat (not part of the total).
  const fees = listings.map((l) => l.deliveryFee).filter((f): f is number => f !== null);
  const deliveryFee = delivery === "PICKUP" || !fees.length ? 0 : Math.max(...fees);
  const itemsTotal = listings.reduce((sum, l) => sum + l.price * wanted.get(l.id)!, 0);
  const amount = itemsTotal + deliveryFee;
  const count = [...wanted.values()].reduce((a, b) => a + b, 0);
  const how =
    delivery === "PICKUP"
      ? "Picking them up."
      : `Delivery by ${delivery === "FERRY" ? "ferry" : "courier"}, as one parcel${deliveryFee ? ` (${formatMvr(deliveryFee)} included)` : !fees.length ? ", cost to agree here" : ", free"}.`;
  const list = listings.map((l) => `${l.title}${wanted.get(l.id)! > 1 ? ` × ${wanted.get(l.id)}` : ""}`).join(", ");

  let order: Order;
  try {
    order = await prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.upsert({ where, update: {}, create: { listingId: first.id, buyerId, sellerId } });
      // Lock every listing (in a fixed order, so two buyers can't deadlock),
      // then check and take the stock.
      for (const id of [...ids].sort()) await tx.$queryRaw`SELECT id FROM "Listing" WHERE id = ${id} FOR UPDATE`;
      const fresh = await tx.listing.findMany({ where: { id: { in: ids } }, select: { id: true, title: true, quantity: true, status: true } });
      for (const l of fresh) {
        const q = wanted.get(l.id)!;
        if (l.status !== "ACTIVE" || l.quantity < q) {
          throw new StockError(l.status === "ACTIVE" && l.quantity > 0 ? `Only ${l.quantity} of ${l.title} left.` : `${l.title} is already reserved or sold.`);
        }
      }
      const created = await tx.order.create({
        data: {
          listingId: first.id,
          conversationId: conversation.id,
          buyerId,
          sellerId,
          amount,
          quantity: count,
          handoverCode: newHandoverCode(),
          viaBuyNow: true,
          requestedDelivery: delivery,
          deliveryFee,
          items: { create: listings.map((l) => ({ listingId: l.id, quantity: wanted.get(l.id)!, price: l.price })) },
        },
      });
      for (const l of fresh) {
        const left = l.quantity - wanted.get(l.id)!;
        await tx.listing.update({ where: { id: l.id }, data: { quantity: left, ...(left === 0 ? { status: "RESERVED" } : {}) } });
      }
      await systemMessage(tx, created, buyerId, `Bought ${count} items in one order for ${formatMvr(amount)}: ${list}. ${how}`);
      return created;
    });
  } catch (e) {
    if (e instanceof StockError) return res.status(409).json({ error: e.message });
    throw e;
  }
  notifyUser(sellerId, `New order: ${count} items`, `${list} for ${formatMvr(amount)}. ${delivery === "PICKUP" ? "They'll pick them up." : "Send them together once they've paid."}`, { type: "order", orderId: order.id, conversationId: order.conversationId });
  const full = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  res.status(201).json(await serializeOrder(full, buyerId));
});

// Reminder job (reminders.ts): an unpaid Buy now is nudged after a day and
// cancelled after two, so the seller's item goes back on sale. A card
// checkout opened in the last hour is left alone: it may still go through.
export async function chaseUnpaidBuyNow() {
  const now = Date.now();
  const HOUR = 3_600_000;
  const recentCheckout = { cardPayments: { none: { status: "PENDING" as const, createdAt: { gt: new Date(now - HOUR) } } } };
  const toNudge = await prisma.order.findMany({
    where: unpaidBuyNow({ buyerNudgedAt: null, createdAt: { lte: new Date(now - 24 * HOUR) } }),
    include: { listing: { select: { title: true } }, seller: { select: { name: true } } },
    take: 100,
  });
  for (const o of toNudge) {
    const won = await prisma.order.updateMany({ where: { id: o.id, buyerNudgedAt: null }, data: { buyerNudgedAt: new Date() } });
    if (!won.count) continue;
    notifyUser(o.buyerId, `Pay for ${o.listing.title}`, `${formatMvr(o.amount)}. If it isn't paid by tomorrow, the order is cancelled and ${o.seller.name} can sell it again.`, { type: "order", orderId: o.id, conversationId: o.conversationId });
  }
  const toCancel = await prisma.order.findMany({
    where: { AND: [unpaidBuyNow({ createdAt: { lte: new Date(now - 48 * HOUR) } }), recentCheckout] },
    include: { listing: { select: { title: true } } },
    take: 100,
  });
  for (const o of toCancel) {
    const done = await prisma.$transaction(async (tx) => {
      const c = await tx.order.updateMany({ where: { id: o.id, status: "AWAITING_DISPATCH", buyerPaidAt: null }, data: { status: "CANCELLED" } });
      if (!c.count) return false;
      await restock(tx, o);
      // A card checkout still open stays PENDING: if it goes through later,
      // settleOrderCardPayment sees the cancelled order and marks a refund.
      await systemMessage(tx, o, o.buyerId, "Cancelled: not paid within two days. The item is for sale again.");
      return true;
    });
    if (!done) continue;
    const data = { type: "order", orderId: o.id, conversationId: o.conversationId };
    notifyUser(o.buyerId, "Order cancelled", `${o.listing.title} wasn't paid for within two days.`, data);
    notifyUser(o.sellerId, "Unpaid order cancelled", `${o.listing.title} is for sale again.`, data);
  }
}

// The seller ships the item. Ferry shipments must name the boat and its
// departure; courier shipments name the courier.
const dispatchSchema = z
  .object({
    userId: z.string(),
    method: z.enum(["PICKUP", "FERRY", "COURIER"]),
    boatName: z.string().trim().max(80).optional(),
    boatDeparture: z.coerce.date().optional(),
    cargoReference: z.string().trim().max(40).optional(),
    courierName: z.string().trim().max(80).optional(),
    pickupNote: z.string().trim().max(200).optional(),
    // Ferry: photo of the cargo receipt (an /uploads path), shown to the buyer.
    cargoReceiptUrl: z.string().regex(/^\/uploads\/[\w.-]+$/).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.method === "FERRY" && !d.boatName) ctx.addIssue({ code: "custom", message: "Enter the boat's name so the buyer knows which ferry to meet." });
    if (d.method === "FERRY" && !d.boatDeparture) ctx.addIssue({ code: "custom", message: "Enter when the boat departs." });
    if (d.method === "FERRY" && !d.cargoReceiptUrl) ctx.addIssue({ code: "custom", message: "Add a photo of the cargo receipt, so the buyer can see it was sent." });
    if (d.method === "COURIER" && !d.courierName) ctx.addIssue({ code: "custom", message: "Enter the courier or driver's name." });
  });

ordersRouter.post("/:id/dispatch", async (req, res) => {
  const parsed = dispatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Please fill in the delivery details." });
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { listing: true } });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  if (order.sellerId !== parsed.data.userId) return res.status(403).json({ error: "Only the seller can send the item." });

  const { userId, method, ...details } = parsed.data;
  const updated = await prisma.$transaction(async (tx) => {
    // Validation gate: dispatch happens once, from "awaiting dispatch" only.
    const changed = await tx.order.updateMany({
      where: { id: order.id, status: "AWAITING_DISPATCH" },
      data: { status: "DISPATCHED", deliveryMethod: method, dispatchedAt: new Date(), ...details },
    });
    if (!changed.count) return false;
    const text =
      method === "FERRY"
        ? `Sent by ferry on ${details.boatName}, departing ${details.boatDeparture!.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Indian/Maldives" })}${details.cargoReference ? ` (cargo ref ${details.cargoReference})` : ""}. The cargo receipt photo is on the order. Confirm in the app once you have it.`
        : method === "COURIER"
        ? `Out for delivery with ${details.courierName}. Confirm in the app once you have it.`
        : `Ready for pickup${details.pickupNote ? `: ${details.pickupNote}` : ""}. Show your handover code when you collect it.`;
    await systemMessage(tx, order, userId, text);
    return true;
  });
  const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  if (!updated) {
    if (current.status === "DISPATCHED") return res.json(await serializeOrder(current, userId));
    return res.status(409).json({ error: "This order can't be sent any more." });
  }
  notifyUser(
    order.buyerId,
    method === "FERRY" ? "Your item is on the ferry" : method === "COURIER" ? "Your item is on its way" : "Your item is ready for pickup",
    order.listing.title,
    { type: "order", orderId: order.id, conversationId: order.conversationId }
  );
  res.json(await serializeOrder(current, userId));
});

// Delivery verification. The buyer holds the code and only releases it once
// the item is in their hands; the seller completes the delivery by entering
// it. The party who benefits from "delivered" (the seller) can never finish
// it alone, and there's no tap-to-confirm shortcut.
const MAX_CODE_ATTEMPTS = 5;
const confirmSchema = z.object({ userId: z.string(), code: z.string().trim() });

ordersRouter.post("/:id/confirm", async (req, res) => {
  const parsed = confirmSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter the buyer's 4-digit handover code." });
  const { userId, code } = parsed.data;
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { listing: true } });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  if (userId !== order.sellerId) return res.status(403).json({ error: "The seller confirms delivery by entering the buyer's code." });
  if (order.status === "DELIVERED") {
    const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
    return res.json({ order: await serializeOrder(current, userId), becameVerified: false });
  }
  if (order.status !== "DISPATCHED") {
    return res.status(409).json({ error: order.status === "AWAITING_DISPATCH" ? "Mark the item as sent or ready for pickup first." : "This order can't be confirmed any more." });
  }
  // Brute-force guard: 10,000 possible codes, so lock after a few misses.
  // Each try spends an attempt before the comparison (one atomic update), so
  // guesses sent in parallel can't get more than MAX_CODE_ATTEMPTS between them.
  const spent = await prisma.order.updateMany({ where: { id: order.id, codeAttempts: { lt: MAX_CODE_ATTEMPTS } }, data: { codeAttempts: { increment: 1 } } });
  if (!spent.count) {
    return res.status(423).json({ error: "Too many wrong codes. Ask the buyer to create a new code in their order." });
  }
  if (code !== order.handoverCode) {
    const updated = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { codeAttempts: true } });
    const left = MAX_CODE_ATTEMPTS - updated.codeAttempts;
    return res.status(400).json({
      error: left > 0 ? `That code doesn't match. ${left} attempt${left === 1 ? "" : "s"} left.` : "That code doesn't match, and the code is now locked. Ask the buyer to create a new one.",
    });
  }

  const delivered = await prisma.$transaction(async (tx) => {
    const changed = await tx.order.updateMany({
      where: { id: order.id, status: "DISPATCHED", handoverCode: code },
      data: { status: "DELIVERED", deliveredAt: new Date(), verifiedBy: "HANDOVER_CODE" },
    });
    if (!changed.count) return false;
    await afterDelivery(tx, order);
    await cardOnDelivered(tx, order.id);
    await systemMessage(tx, order, userId, "Delivered and verified with the buyer's handover code.");
    return true;
  });

  if (delivered) await endRideAlong(order.id);
  const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  if (!delivered) return res.json({ order: await serializeOrder(current, userId), becameVerified: false });

  // "Verified" now means an approved ID check (seller applications), so
  // deliveries no longer earn it; the count still shows on profiles.
  const count = await deliveredCount(order.sellerId);
  const becameVerified = false;
  notifyUser(order.buyerId, "Delivery complete", `${order.listing.title} is marked as delivered.`, { type: "order", orderId: order.id, conversationId: order.conversationId });
  res.json({ order: await serializeOrder(current, userId), becameVerified, delivered: count });
});

// Buyer replaces their code (after a lockout, or if they think it leaked).
ordersRouter.post("/:id/new-code", async (req, res) => {
  const userId = String(req.body?.userId ?? "");
  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  if (order.buyerId !== userId) return res.status(403).json({ error: "Only the buyer can change the handover code." });
  if (!["AWAITING_DISPATCH", "DISPATCHED"].includes(order.status)) return res.status(409).json({ error: "This order is already closed." });
  await prisma.order.update({ where: { id: order.id }, data: { handoverCode: newHandoverCode(), codeAttempts: 0 } });
  const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  res.json(await serializeOrder(current, userId));
});

// Remote deliveries (ferry/courier): once the buyer has the item, they can
// post their code into the chat for the seller. The buyer still decides when.
ordersRouter.post("/:id/share-code", async (req, res) => {
  const userId = String(req.body?.userId ?? "");
  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  if (order.buyerId !== userId) return res.status(403).json({ error: "Only the buyer can share the handover code." });
  if (order.status !== "DISPATCHED") return res.status(409).json({ error: "You can share the code once the seller has sent the item." });
  await prisma.$transaction(async (tx) => systemMessage(tx, order, userId, `I've received the item. My handover code is ${order.handoverCode}.`, false));
  notifyUser(order.sellerId, "The buyer received the item", "Open the order and enter their handover code to finish the delivery.", { type: "order", orderId: order.id, conversationId: order.conversationId });
  res.status(204).send();
});

const problemSchema = z.object({ userId: z.string(), details: z.string().trim().min(5).max(500) });

ordersRouter.post("/:id/problem", async (req, res) => {
  const parsed = problemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Tell us briefly what went wrong (at least a few words)." });
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { listing: true } });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  if (order.buyerId !== parsed.data.userId) return res.status(403).json({ error: "Only the buyer can report a delivery problem." });
  const changed = await prisma.$transaction(async (tx) => {
    const c = await tx.order.updateMany({ where: { id: order.id, status: { in: ["AWAITING_DISPATCH", "DISPATCHED"] } }, data: { status: "DISPUTED", problem: parsed.data.details } });
    if (c.count) await systemMessage(tx, order, order.buyerId, `Reported a problem with this delivery: ${parsed.data.details}`);
    return c.count > 0;
  });
  const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  if (!changed && current.status !== "DISPUTED") return res.status(409).json({ error: "This order is already closed." });
  if (changed) notifyUser(order.sellerId, "A buyer reported a delivery problem", order.listing.title, { type: "order", orderId: order.id, conversationId: order.conversationId });
  res.json(await serializeOrder(current, parsed.data.userId));
});

const cancelSchema = z.object({ userId: z.string() });

ordersRouter.post("/:id/cancel", async (req, res) => {
  const parsed = cancelSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { listing: true } });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  // The buyer can back out of an order nobody has paid for yet (a Buy now
  // they changed their mind on). Once any card payment has started, or
  // they've said they paid, only the seller (or a dispute) can cancel.
  const byBuyer = order.buyerId === parsed.data.userId;
  if (!byBuyer && order.sellerId !== parsed.data.userId) return res.status(403).json({ error: "Only the buyer or seller can cancel this order." });
  if (byBuyer) {
    const started = await prisma.cardPayment.count({ where: { orderId: order.id, status: { in: [...PAID_CARD] } } });
    if (order.buyerPaidAt || started) return res.status(409).json({ error: "You've started paying for this order, so ask the seller to cancel it." });
  }
  const changed = await prisma.$transaction(async (tx) => {
    const c = await tx.order.updateMany({ where: { id: order.id, status: "AWAITING_DISPATCH" }, data: { status: "CANCELLED" } });
    if (!c.count) return false;
    await restock(tx, order);
    const refund = await cardOnCancelled(tx, order.id, "The seller cancelled the order.");
    await systemMessage(
      tx,
      order,
      parsed.data.userId,
      byBuyer ? "The buyer cancelled this order before paying. The item is available again." : `Cancelled this order. The item is available again.${refund ? " Alibe will refund the buyer's card payment." : ""}`
    );
    return refund ? "REFUND" : true;
  });
  if (changed) await endRideAlong(order.id);
  const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  if (!changed && current.status !== "CANCELLED") return res.status(409).json({ error: "Orders can only be cancelled before the item is sent." });
  if (changed && byBuyer) notifyUser(order.sellerId, "Buyer cancelled their order", `${order.listing.title} is for sale again.`, { type: "order", orderId: order.id, conversationId: order.conversationId });
  else if (changed) notifyUser(order.buyerId, "Order cancelled", changed === "REFUND" ? `${order.listing.title}: Alibe will refund your card payment.` : order.listing.title, { type: "order", orderId: order.id, conversationId: order.conversationId });
  res.json(await serializeOrder(current, parsed.data.userId));
});

// ---- how the buyer pays: Alibe Pay, bank transfer or cash ------------------------

const OPEN = ["AWAITING_DISPATCH", "DISPATCHED"] as const;
const payWithSchema = z.object({ method: z.enum(["ALIBE_PAY", "BANK_TRANSFER", "CASH"]) });
const PAY_LABEL = { ALIBE_PAY: "Alibe Pay", BANK_TRANSFER: "bank transfer", CASH: "cash" } as const;

// The buyer picks how they'll pay (they can change it until they've paid).
ordersRouter.post("/:id/pay-with", async (req, res) => {
  const parsed = payWithSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: orderInclude });
  if (!order || order.buyerId !== req.userId) return res.status(404).json({ error: "We couldn't find that order." });
  if (!OPEN.includes(order.status as (typeof OPEN)[number])) return res.status(409).json({ error: "This order is already finished." });
  if (order.buyerPaidAt || order.sellerReceivedAt || order.cardPayments.some((p) => ["HELD", "PAYOUT_DUE", "PAYOUT_SENDING", "PAID_OUT"].includes(p.status))) {
    return res.status(409).json({ error: "You've already paid for this order." });
  }
  const method = parsed.data.method;
  if (method === "ALIBE_PAY" && !(await cardView(order, req.userId!)).available) return res.status(409).json({ error: "Alibe Pay isn't available for this order." });
  if (order.payWith !== method) {
    await prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id: order.id }, data: { payWith: method } });
      await systemMessage(tx, order, order.buyerId, `I'll pay ${formatMvr(order.amount)} by ${PAY_LABEL[method]}.`, false);
    });
    notifyUser(order.sellerId, "How the buyer will pay", `${order.listing.title}: by ${PAY_LABEL[method]}.`, { type: "order", orderId: order.id, conversationId: order.conversationId });
  }
  const full = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  res.json(await serializeOrder(full, req.userId!));
});

// Bank transfer or cash: the buyer says they've paid.
ordersRouter.post("/:id/paid", async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { listing: true } });
  if (!order || order.buyerId !== req.userId) return res.status(404).json({ error: "We couldn't find that order." });
  if (order.payWith !== "BANK_TRANSFER" && order.payWith !== "CASH") return res.status(409).json({ error: "Choose bank transfer or cash first." });
  const { count } = await prisma.order.updateMany({ where: { id: order.id, buyerPaidAt: null, status: { in: [...OPEN] } }, data: { buyerPaidAt: new Date() } });
  if (count) {
    await prisma.$transaction((tx) => systemMessage(tx, order, order.buyerId, order.payWith === "CASH" ? `Paid ${formatMvr(order.amount)} in cash.` : `Sent ${formatMvr(order.amount)} by bank transfer. Please check it arrived.`, false));
    notifyUser(order.sellerId, order.payWith === "CASH" ? "The buyer says they paid in cash" : "The buyer sent a bank transfer", `${order.listing.title}: ${formatMvr(order.amount)}. Confirm once you have it.`, { type: "order", orderId: order.id, conversationId: order.conversationId });
  }
  const full = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  res.json(await serializeOrder(full, req.userId!));
});

// The seller confirms the money arrived (bank transfer or cash).
ordersRouter.post("/:id/received", async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { listing: true } });
  if (!order || order.sellerId !== req.userId) return res.status(404).json({ error: "We couldn't find that order." });
  if (order.payWith === "ALIBE_PAY") return res.status(409).json({ error: "Alibe Pay is confirmed automatically." });
  if (order.status === "CANCELLED") return res.status(409).json({ error: "This order was cancelled." });
  const { count } = await prisma.order.updateMany({ where: { id: order.id, sellerReceivedAt: null }, data: { sellerReceivedAt: new Date(), payWith: order.payWith ?? "CASH" } });
  if (count) {
    await prisma.$transaction((tx) => systemMessage(tx, order, order.sellerId, `Got your payment of ${formatMvr(order.amount)}. Thanks!`, false));
    notifyUser(order.buyerId, "Payment received", `${order.listing.title}: the seller confirmed your payment.`, { type: "order", orderId: order.id, conversationId: order.conversationId });
  }
  const full = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  res.json(await serializeOrder(full, req.userId!));
});

// ---- card payments (Premium sellers and stores; src/orderCard.ts) -------------

// The buyer starts paying by card: returns the card payment page to open.
ordersRouter.post("/:id/pay-card", async (req, res) => {
  if (!req.userId) return res.status(401).json({ error: "Please sign in again." });
  try {
    res.json(await startOrderCardPayment(req.params.id, req.userId));
  } catch (e) {
    if (e instanceof CardError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

// Back from the card page: check with BML and return the order as it is now.
ordersRouter.post("/:id/check-card", async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { cardPayments: { where: { status: "PENDING" } } } });
  if (!order || order.buyerId !== req.userId) return res.status(404).json({ error: "We couldn't find that order." });
  try {
    for (const p of order.cardPayments) await settleOrderCardPayment(p.id);
  } catch (e) {
    console.error("[card] check", e);
    return res.status(502).json({ error: "We couldn't check the card payment yet. Pull down to refresh in a minute." });
  }
  const full = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  res.json(await serializeOrder(full, req.userId!));
});

// ---- disputes: both sides add evidence, staff decide ------------------------


// The dispute so far, for the buyer, the seller and staff.
ordersRouter.get("/:id/dispute", async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    include: { evidence: { include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } } },
  });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  const party = req.userId === order.buyerId || req.userId === order.sellerId;
  // Support and moderators can read disputes; only admins settle them.
  if (!party && !can(await accessFor(req), ["SUPPORT", "MODERATOR"])) return res.status(403).json({ error: "You can't see this dispute." });
  res.json({
    status: order.status,
    problem: order.problem,
    outcome: order.disputeOutcome,
    note: order.disputeNote,
    resolvedAt: order.disputeResolvedAt,
    evidence: order.evidence.map((e) => ({ id: e.id, text: e.text, photoUrl: e.photoUrl, createdAt: e.createdAt, by: e.user, role: e.userId === order.buyerId ? "BUYER" : e.userId === order.sellerId ? "SELLER" : "STAFF" })),
  });
});

const evidenceSchema = z.object({ userId: z.string(), text: z.string().trim().min(3).max(1000), photoUrl: z.string().regex(/^\/uploads\/[\w.-]+$/).optional() });

ordersRouter.post("/:id/evidence", async (req, res) => {
  const parsed = evidenceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please describe what happened (at least a few words)." });
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { listing: { select: { title: true } } } });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  const { userId, text, photoUrl } = parsed.data;
  if (userId !== order.buyerId && userId !== order.sellerId) return res.status(403).json({ error: "Only the buyer and seller can add evidence." });
  if (order.status !== "DISPUTED") return res.status(409).json({ error: "This order isn't in dispute." });
  if ((await prisma.disputeEvidence.count({ where: { orderId: order.id, userId } })) >= 20) return res.status(429).json({ error: "That's plenty of evidence. Staff will be in touch." });
  await prisma.disputeEvidence.create({ data: { orderId: order.id, userId, text, photoUrl } });
  const other = userId === order.buyerId ? order.sellerId : order.buyerId;
  notifyUser(other, "New evidence in a dispute", order.listing.title, { type: "order", orderId: order.id, conversationId: order.conversationId });
  res.status(201).json({ ok: true });
});

// Staff only (checked here: this router isn't behind the admin gate).
const resolveSchema = z.object({ outcome: z.enum(["DELIVERED", "CANCELLED"]), note: z.string().trim().min(3).max(500) });

ordersRouter.post("/:id/resolve", async (req, res) => {
  if (!(await accessFor(req)).admin) return res.status(403).json({ error: "Only admins can settle a dispute." });
  const parsed = resolveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose an outcome and add a short note for both sides." });
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { listing: { select: { title: true } } } });
  if (!order) return res.status(404).json({ error: "This order no longer exists." });
  const { outcome, note } = parsed.data;
  const now = new Date();
  const done = await prisma.$transaction(async (tx) => {
    const c = await tx.order.updateMany({
      where: { id: order.id, status: "DISPUTED" },
      data: { status: outcome, disputeOutcome: outcome, disputeNote: note, disputeResolvedAt: now, ...(outcome === "DELIVERED" ? { deliveredAt: now, verifiedBy: "STAFF" } : {}) },
    });
    if (!c.count) return false;
    let refund = false;
    if (outcome === "DELIVERED") {
      await afterDelivery(tx, order);
      await cardOnDelivered(tx, order.id);
    }
    else refund = await cardOnCancelled(tx, order.id, "Staff settled the dispute for the buyer.");
    const text =
      outcome === "DELIVERED"
        ? `Alibe staff closed the dispute: the sale stands. ${note}`
        : refund
        ? `Alibe staff closed the dispute: the order is cancelled and Alibe will refund the card payment. ${note}`
        : `Alibe staff closed the dispute: the order is cancelled and the buyer should get their money back. ${note}`;
    await systemMessage(tx, order, order.sellerId, text);
    return true;
  });
  if (!done) return res.status(409).json({ error: "This dispute is already settled." });
  await endRideAlong(order.id);
  for (const who of [order.buyerId, order.sellerId]) notifyUser(who, "Your dispute was settled", order.listing.title, { type: "order", orderId: order.id, conversationId: order.conversationId });
  res.status(204).send();
});
