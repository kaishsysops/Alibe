import { z } from "zod";
import { prisma } from "../db.js";
import { safeRouter, sendValidationError } from "../http.js";
import { listingInclude, publicUser, serializeListings } from "../serializers.js";
import { notifyUser } from "../push.js";

// Following sellers and stores: a feed of what they post, and a heads-up
// when they post something new.
export const followsRouter = safeRouter();

// Who I follow and what they've posted lately (my Following feed).
followsRouter.get("/:userId", async (req, res) => {
  const follows = await prisma.follow.findMany({
    where: { followerId: req.params.userId, seller: { bannedAt: null } },
    include: { seller: { include: { store: { select: { name: true, slug: true, logoUrl: true, status: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const ids = follows.map((f) => f.sellerId);
  const listings = ids.length
    ? await prisma.listing.findMany({ where: { sellerId: { in: ids }, status: "ACTIVE", hiddenAt: null }, include: listingInclude, orderBy: { createdAt: "desc" }, take: 60 })
    : [];
  res.json({
    sellers: follows.map((f) => ({ ...publicUser(f.seller), store: f.seller.store?.status === "APPROVED" ? { name: f.seller.store.name, slug: f.seller.store.slug, logoUrl: f.seller.store.logoUrl } : null, followedAt: f.createdAt })),
    listings: await serializeListings(listings),
  });
});

// "followeeId", not "sellerId": sellerId names the caller (src/auth.ts).
const followSchema = z.object({ userId: z.string(), followeeId: z.string() });

followsRouter.post("/", async (req, res) => {
  const parsed = followSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { userId, followeeId: sellerId } = parsed.data;
  if (userId === sellerId) return res.status(400).json({ error: "You can't follow yourself." });
  const seller = await prisma.user.findUnique({ where: { id: sellerId }, select: { bannedAt: true } });
  if (!seller || seller.bannedAt) return res.status(404).json({ error: "This seller isn't on Alibe any more." });
  const blocked = await prisma.block.findFirst({ where: { OR: [{ blockerId: userId, blockedId: sellerId }, { blockerId: sellerId, blockedId: userId }] } });
  if (blocked) return res.status(403).json({ error: "You can't follow this seller." });
  await prisma.follow.upsert({ where: { followerId_sellerId: { followerId: userId, sellerId } }, update: {}, create: { followerId: userId, sellerId } });
  res.status(201).json({ following: true, followers: await prisma.follow.count({ where: { sellerId } }) });
});

followsRouter.delete("/:userId/:sellerId", async (req, res) => {
  await prisma.follow.deleteMany({ where: { followerId: req.params.userId, sellerId: req.params.sellerId } });
  res.json({ following: false, followers: await prisma.follow.count({ where: { sellerId: req.params.sellerId } }) });
});

// A seller posted something new: tell their followers, at most once every
// 6 hours each (a store adding 20 items is one heads-up, not 20).
const QUIET_MS = 6 * 3600_000;
export async function notifyFollowers(listing: { id: string; title: string; price: number; sellerId: string }) {
  const seller = await prisma.user.findUnique({ where: { id: listing.sellerId }, select: { name: true, store: { select: { name: true, status: true } } } });
  if (!seller) return;
  const cutoff = new Date(Date.now() - QUIET_MS);
  const due = await prisma.follow.findMany({ where: { sellerId: listing.sellerId, OR: [{ notifiedAt: null }, { notifiedAt: { lt: cutoff } }] }, select: { followerId: true }, take: 2000 });
  if (!due.length) return;
  await prisma.follow.updateMany({ where: { sellerId: listing.sellerId, followerId: { in: due.map((d) => d.followerId) } }, data: { notifiedAt: new Date() } });
  const who = seller.store?.status === "APPROVED" ? seller.store.name : seller.name;
  for (const { followerId } of due) {
    notifyUser(followerId, `New from ${who}`, `${listing.title}, MVR ${listing.price.toLocaleString("en-US")}`, { type: "listing", listingId: listing.id });
  }
}
