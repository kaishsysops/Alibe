import { z } from "zod";
import { prisma } from "../db.js";
import { safeRouter } from "../http.js";
import { notifyUser } from "../push.js";
import { plansFor } from "../sellers.js";

// Ride Along: a Premium seller or store shares their live location while they
// bring an order, and the buyer watches it come on a map. Both sides choose:
// the seller turns it on per delivery, the buyer may add a drop pin (where to
// bring it) or not.
//
// Privacy rules, enforced here:
//  - Only this order's seller can share, only while the order is still on its
//    way, and only on a delivery (not pickup or ferry).
//  - Only this order's buyer sees the position. Only the latest one is kept
//    (LivePosition), overwritten on each update and deleted when sharing ends.
//  - Sharing ends by itself: delivered, cancelled, the seller stops it, or
//    MAX_LIVE_MS after it started.
//  - The buyer's drop pin is shown to this order's seller only, while the
//    order is on its way and for DROP_VISIBLE_MS after it's delivered.

export const rideAlongRouter = safeRouter();

const MAX_LIVE_MS = 3 * 3600_000;
const DROP_VISIBLE_MS = 24 * 3600_000;
// Positions older than this show as "last seen" rather than live.
const STALE_MS = 90_000;
// Updates closer together than this are accepted but not written.
const MIN_UPDATE_MS = 2_000;
// The buyer hears "almost there" once, inside this distance of the drop pin.
const NEAR_M = 400;
// Typical speed across Malé, Hulhumalé and Addu by scooter, in metres a minute.
const METRES_PER_MIN = 300;
// The Maldives with a margin: positions outside it are refused.
const BOUNDS = { minLat: -1.5, maxLat: 8.5, minLng: 72, maxLng: 74.5 };

const LIVE_STATUSES = ["AWAITING_DISPATCH", "DISPATCHED"];

type OrderRow = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;
const loadOrder = (id: string) =>
  prisma.order.findUnique({
    where: { id },
    select: {
      id: true,
      buyerId: true,
      sellerId: true,
      status: true,
      conversationId: true,
      deliveryMethod: true,
      requestedDelivery: true,
      deliveredAt: true,
      dropLat: true,
      dropLng: true,
      dropNote: true,
      liveStartedAt: true,
      liveEndedAt: true,
      liveNearAt: true,
      livePosition: true,
      listing: { select: { title: true } },
      seller: { select: { name: true } },
    },
  });

const isLive = (o: Pick<OrderRow, "liveStartedAt" | "liveEndedAt">) => !!o.liveStartedAt && !o.liveEndedAt;
const expired = (o: Pick<OrderRow, "liveStartedAt">) => !!o.liveStartedAt && Date.now() - o.liveStartedAt.getTime() > MAX_LIVE_MS;
// Pickup and ferry orders have nothing to follow on a map.
const isDelivery = (o: Pick<OrderRow, "deliveryMethod" | "requestedDelivery">) => {
  const method = o.deliveryMethod ?? o.requestedDelivery;
  return method !== "PICKUP" && method !== "FERRY";
};

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Stops sharing on an order and deletes its position. Safe to call on any
// order (delivered, cancelled, disputes); does nothing when it isn't sharing.
export async function endRideAlong(orderId: string) {
  await prisma.$transaction([
    prisma.order.updateMany({ where: { id: orderId, liveStartedAt: { not: null }, liveEndedAt: null }, data: { liveEndedAt: new Date() } }),
    prisma.livePosition.deleteMany({ where: { orderId } }),
  ]);
}

async function canShare(sellerId: string) {
  const plans = (await plansFor([sellerId])).get(sellerId);
  return !!(plans?.premium || plans?.store);
}

// What each side sees.
async function view(o: OrderRow, viewerId: string) {
  const isSeller = viewerId === o.sellerId;
  const live = isLive(o) && !expired(o);
  const pos = live ? o.livePosition : null;
  const drop = o.dropLat != null && o.dropLng != null ? { lat: o.dropLat, lng: o.dropLng, note: o.dropNote ?? "" } : null;
  const dropForSeller =
    drop && (LIVE_STATUSES.includes(o.status) || (o.status === "DELIVERED" && o.deliveredAt && Date.now() - o.deliveredAt.getTime() < DROP_VISIBLE_MS));
  const distance = pos && drop ? Math.round(distanceM(pos, drop)) : null;
  return {
    // Whether the order can be followed at all (a delivery still on its way).
    eligible: LIVE_STATUSES.includes(o.status) && isDelivery(o),
    // Seller only: whether their plan includes Ride Along.
    canShare: isSeller ? await canShare(o.sellerId) : undefined,
    active: live,
    startedAt: live ? o.liveStartedAt : null,
    position:
      !isSeller && pos
        ? { lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, heading: pos.heading, updatedAt: pos.updatedAt, stale: Date.now() - pos.updatedAt.getTime() > STALE_MS }
        : null,
    // Seller: when their last position arrived (to show sharing is working).
    lastSentAt: isSeller && pos ? pos.updatedAt : null,
    drop: isSeller ? (dropForSeller ? drop : null) : drop,
    distanceM: distance,
    etaMinutes: distance != null ? Math.max(1, Math.round(distance / METRES_PER_MIN)) : null,
    sellerName: o.seller.name,
  };
}

// Loads the order and checks the caller is part of it. Ends sharing that has
// run past its limit or outlived the order.
async function forCaller(req: any, res: any) {
  const userId: string | undefined = req.userId;
  if (!userId) {
    res.status(401).json({ error: "Please sign in." });
    return null;
  }
  const o = await loadOrder(req.params.id);
  if (!o) {
    res.status(404).json({ error: "This order no longer exists." });
    return null;
  }
  if (userId !== o.buyerId && userId !== o.sellerId) {
    res.status(403).json({ error: "You're not part of this order." });
    return null;
  }
  if (isLive(o) && (expired(o) || !LIVE_STATUSES.includes(o.status))) {
    await endRideAlong(o.id);
    return { userId, o: (await loadOrder(o.id))! };
  }
  return { userId, o };
}

rideAlongRouter.get("/:id/ride-along", async (req, res) => {
  const found = await forCaller(req, res);
  if (!found) return;
  res.json(await view(found.o, found.userId));
});

const pinSchema = z.object({
  lat: z.number().finite().min(BOUNDS.minLat).max(BOUNDS.maxLat),
  lng: z.number().finite().min(BOUNDS.minLng).max(BOUNDS.maxLng),
  note: z.string().trim().max(200).optional(),
});

// Buyer: set or move the drop pin.
rideAlongRouter.put("/:id/ride-along/drop", async (req, res) => {
  const found = await forCaller(req, res);
  if (!found) return;
  const { userId, o } = found;
  if (userId !== o.buyerId) return res.status(403).json({ error: "Only the buyer sets where to bring the order." });
  if (!LIVE_STATUSES.includes(o.status)) return res.status(409).json({ error: "This order isn't on its way any more." });
  const parsed = pinSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Put the pin somewhere in the Maldives." });
  await prisma.order.update({ where: { id: o.id }, data: { dropLat: parsed.data.lat, dropLng: parsed.data.lng, dropNote: parsed.data.note || null } });
  res.json(await view((await loadOrder(o.id))!, userId));
});

// Buyer: remove the drop pin.
rideAlongRouter.delete("/:id/ride-along/drop", async (req, res) => {
  const found = await forCaller(req, res);
  if (!found) return;
  const { userId, o } = found;
  if (userId !== o.buyerId) return res.status(403).json({ error: "Only the buyer can remove the drop pin." });
  await prisma.order.update({ where: { id: o.id }, data: { dropLat: null, dropLng: null, dropNote: null } });
  res.json(await view((await loadOrder(o.id))!, userId));
});

// Seller: start sharing.
rideAlongRouter.post("/:id/ride-along/start", async (req, res) => {
  const found = await forCaller(req, res);
  if (!found) return;
  const { userId, o } = found;
  if (userId !== o.sellerId) return res.status(403).json({ error: "Only the seller shares their location." });
  if (!LIVE_STATUSES.includes(o.status)) return res.status(409).json({ error: "This order isn't on its way any more." });
  if (!isDelivery(o)) return res.status(409).json({ error: "Ride Along is for deliveries, not pickup or ferry orders." });
  if (!(await canShare(userId))) return res.status(402).json({ error: "Ride Along comes with Premium and Store plans." });
  if (!isLive(o)) {
    await prisma.$transaction([
      prisma.livePosition.deleteMany({ where: { orderId: o.id } }),
      prisma.order.update({ where: { id: o.id }, data: { liveStartedAt: new Date(), liveEndedAt: null, liveNearAt: null } }),
    ]);
    notifyUser(o.buyerId, "On the way to you", `${o.seller.name} is bringing ${o.listing.title}. Watch it live.`, { type: "order", orderId: o.id, conversationId: o.conversationId });
  }
  res.json(await view((await loadOrder(o.id))!, userId));
});

const positionSchema = z.object({
  lat: z.number().finite(),
  lng: z.number().finite(),
  accuracy: z.number().finite().min(0).max(10_000).nullish(),
  heading: z.number().finite().min(-1).max(360).nullish(),
});

// Seller's phone: the latest position, every few seconds while sharing.
rideAlongRouter.post("/:id/ride-along/position", async (req, res) => {
  const found = await forCaller(req, res);
  if (!found) return;
  const { userId, o } = found;
  if (userId !== o.sellerId) return res.status(403).json({ error: "Only the seller shares their location." });
  // Tells the phone to stop sending (delivered, stopped, timed out).
  if (!isLive(o)) return res.status(409).json({ error: "Sharing has ended.", ended: true });
  const parsed = positionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "That location couldn't be read." });
  const p = parsed.data;
  if (p.lat < BOUNDS.minLat || p.lat > BOUNDS.maxLat || p.lng < BOUNDS.minLng || p.lng > BOUNDS.maxLng) {
    return res.status(422).json({ error: "Ride Along only works inside the Maldives." });
  }
  const last = o.livePosition?.updatedAt.getTime() ?? 0;
  if (Date.now() - last < MIN_UPDATE_MS) return res.json({ ok: true });
  const data = { lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? null, heading: p.heading != null && p.heading >= 0 ? p.heading : null };
  await prisma.livePosition.upsert({ where: { orderId: o.id }, create: { orderId: o.id, ...data }, update: data });

  // "Almost there", once.
  if (o.dropLat != null && o.dropLng != null && !o.liveNearAt && distanceM(p, { lat: o.dropLat, lng: o.dropLng }) < NEAR_M) {
    const marked = await prisma.order.updateMany({ where: { id: o.id, liveNearAt: null }, data: { liveNearAt: new Date() } });
    if (marked.count) notifyUser(o.buyerId, "Almost there", `${o.seller.name} is a few minutes away with ${o.listing.title}.`, { type: "order", orderId: o.id, conversationId: o.conversationId });
  }
  res.json({ ok: true });
});

// Seller: stop sharing.
rideAlongRouter.post("/:id/ride-along/stop", async (req, res) => {
  const found = await forCaller(req, res);
  if (!found) return;
  const { userId, o } = found;
  if (userId !== o.sellerId) return res.status(403).json({ error: "Only the seller can stop sharing." });
  await endRideAlong(o.id);
  res.json(await view((await loadOrder(o.id))!, userId));
});

// Ends sharing nobody stopped: past its time limit, or on an order that is no
// longer on its way. Runs every few minutes.
export async function sweepRideAlong() {
  const cutoff = new Date(Date.now() - MAX_LIVE_MS);
  const stuck = await prisma.order.findMany({
    where: { liveStartedAt: { not: null }, liveEndedAt: null, OR: [{ liveStartedAt: { lt: cutoff } }, { status: { notIn: ["AWAITING_DISPATCH", "DISPATCHED"] } }] },
    select: { id: true },
    take: 200,
  });
  for (const { id } of stuck) await endRideAlong(id);
}
