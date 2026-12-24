import { notifyFollowers } from "./follows.js";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { buyerCanPayByCard, sellerCardState } from "../orderCard.js";
import { safeRouter, sendValidationError } from "../http.js";
import { listingInclude, serializeListing, serializeListings, ratingsFor } from "../serializers.js";
import { listingFiltersSchema, listingWhere, hiddenSellerIds } from "../filters.js";
import { listingBlock, prohibitedReason } from "../moderation.js";
import { notifyUser } from "../push.js";
import { mixedIbayListings } from "./ibay.js";
import { boostedListingIds } from "./purchases.js";
import { cached, invalidate } from "../cache.js";
import { categoryIndex, cleanAttributes, descendants, effectiveAttributes } from "../categories.js";
import { checkListingPhotosLater } from "../photoHash.js";
import { postHoldReason } from "../postRisk.js";
import { premiumSellerIds, sellerBadges, standing } from "../sellers.js";

const DEFAULT_LIMIT = 40;
const MAX_LIMIT = 60;
const MAX_PAGE = 50;

export const listingsRouter = safeRouter();

const listQuerySchema = listingFiltersSchema.extend({
  sort: z.enum(["newest", "price_asc", "price_desc"]).optional(),
  viewerId: z.string().optional(),
  // Public "this seller's items" filter (seller profiles). Not `sellerId`:
  // that name means "the caller" to the auth layer.
  seller: z.string().optional(),
  // Home and search ask for iBay items mixed in with Alibe's own.
  mix: z.literal("1").optional(),
  // Paging. Lists are never sent whole: a big marketplace would mean
  // megabytes per screen. X-Has-More says whether another page exists.
  page: z.coerce.number().int().min(0).max(MAX_PAGE).default(0),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
  // Specific listings by id (recently viewed), in the order given.
  ids: z.string().max(2000).optional(),
  // count=1 adds X-Total: how many match (onboarding's "N for sale near you").
  count: z.literal("1").optional(),
});

// Alibe and iBay take turns, so neither crowds the other out; a price sort
// orders them together.
function mergeFeeds<T extends { price: number }>(own: T[], ibay: T[], sort?: string) {
  if (sort === "price_asc") return [...own, ...ibay].sort((a, b) => a.price - b.price);
  if (sort === "price_desc") return [...own, ...ibay].sort((a, b) => b.price - a.price);
  const mixed: T[] = [];
  for (let i = 0; i < Math.max(own.length, ibay.length); i++) {
    if (own[i]) mixed.push(own[i]);
    if (ibay[i]) mixed.push(ibay[i]);
  }
  return mixed;
}

const SORTS: Record<string, Prisma.ListingOrderByWithRelationInput[]> = {
  // id breaks ties so pages never repeat or skip an item.
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  price_asc: [{ price: "asc" }, { id: "asc" }],
  price_desc: [{ price: "desc" }, { id: "desc" }],
};

// Feed items leave out the description (often the biggest field): lists only
// draw cards, and the listing page loads the full listing itself.

// Short-lived shared copies of things every feed request needs.
// Ids of listings with an active boost (purchases without a listing ignored).
// What leads newest-first feeds:
//   featured  items with a boost running (paid or a free Premium boost): these,
//             and only these, carry the "Featured" label
//   lead      featured, plus each Premium seller's 3 newest items from the
//             last 7 days (moved up, but not labelled, so one seller's boost
//             never makes all their items look boosted)
const PREMIUM_LEAD_PER_SELLER = 3;
const boostedIds = () =>
  cached("boosted", 30_000, async () => {
    const featured = new Set([...(await boostedListingIds())].filter((id): id is string => !!id));
    const premium = await premiumSellerIds();
    const recent = premium.length
      ? await prisma.listing.findMany({
          where: { sellerId: { in: premium }, status: "ACTIVE", hiddenAt: null, createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
          select: { id: true, sellerId: true },
          orderBy: { createdAt: "desc" },
          take: 300,
        })
      : [];
    const perSeller = new Map<string, number>();
    const premiumPicks = recent.filter((l) => {
      const n = perSeller.get(l.sellerId) ?? 0;
      perSeller.set(l.sellerId, n + 1);
      return n < PREMIUM_LEAD_PER_SELLER;
    });
    return { featured, lead: new Set([...featured, ...premiumPicks.map((l) => l.id)]) };
  });
const ibayFor = (filters: object, sort?: string) => cached(`ibay:${JSON.stringify(filters)}:${sort ?? ""}`, 60_000, () => mixedIbayListings(filters, sort));

listingsRouter.get("/", async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { sort, viewerId, seller, mix, page, limit, ids, count, ...filters } = parsed.data;
  const hidden = await hiddenSellerIds(viewerId);

  if (ids) {
    const wanted = ids.split(",").filter(Boolean).slice(0, 50);
    const rows = await prisma.listing.findMany({ where: { id: { in: wanted }, hiddenAt: null, sellerId: hidden.length ? { notIn: hidden } : undefined }, include: listingInclude });
    const byId = new Map((await serializeListings(rows)).map((l) => [l.id, l]));
    res.setHeader("X-Has-More", "0");
    return res.json(wanted.map((id) => byId.get(id)).filter(Boolean));
  }

  const where = await listingWhere(filters, hidden);
  const scoped: Prisma.ListingWhereInput = seller ? { AND: [where, { sellerId: seller }] } : where;
  if (count) res.setHeader("X-Total", String(await prisma.listing.count({ where: scoped })));
  const order = sort ?? "newest";
  const withIbay = !!mix && !seller && !!req.userId;
  // A price sort mixed with iBay has to merge both lists before cutting a page,
  // so it reads every row up to the end of this page (capped by MAX_PAGE).
  const mergeByPrice = withIbay && order !== "newest";
  const { featured, lead: leading } = await boostedIds();
  // Boosted items lead page one of a newest-first feed. A price sort stays
  // strictly by price, and a seller's own page isn't a place to compete.
  const lead = order === "newest" && !seller && leading.size;
  const pinned = lead && page === 0 ? await prisma.listing.findMany({ where: { AND: [scoped, { id: { in: [...leading] } }] }, include: listingInclude, orderBy: SORTS.newest }) : [];
  // Featured (boosted) first among the pinned, then Premium's new items.
  pinned.sort((a, b) => Number(featured.has(b.id)) - Number(featured.has(a.id)));
  const rows = await prisma.listing.findMany({
    where: lead ? { AND: [scoped, { id: { notIn: [...leading] } }] } : scoped,
    include: listingInclude,
    orderBy: SORTS[order],
    skip: mergeByPrice ? 0 : page * limit,
    take: mergeByPrice ? (page + 1) * limit + 1 : limit + 1,
  });
  let hasMore = rows.length > (mergeByPrice ? (page + 1) * limit : limit);
  const ownRows = mergeByPrice ? rows.slice(0, (page + 1) * limit) : rows.slice(0, limit);
  const own = (await serializeListings([...pinned, ...ownRows])).map((l) => ({ ...l, description: undefined, boosted: featured.has(l.id) }));

  if (!withIbay) {
    res.setHeader("X-Has-More", hasMore ? "1" : "0");
    return res.json(own);
  }
  const ibay = await ibayFor(filters, sort);
  let items: unknown[];
  if (mergeByPrice) {
    const merged = mergeFeeds<{ price: number }>(own, ibay, sort);
    hasMore = hasMore || merged.length > (page + 1) * limit;
    items = merged.slice(page * limit, (page + 1) * limit);
  } else {
    // Each page interleaves this page of Alibe items with the same window of iBay's.
    const window = ibay.slice(page * limit, (page + 1) * limit);
    hasMore = hasMore || ibay.length > (page + 1) * limit;
    items = mergeFeeds<{ price: number }>(own, window, sort);
  }
  res.setHeader("X-Has-More", hasMore ? "1" : "0");
  res.json(items);
});

// Everything Home needs in one small response: the newest items and a row per
// category (12 each, iBay mixed in for signed-in people). Built once and shared
// for 30 seconds; only blocked sellers are filtered per person.
const HOME_RAIL = 12;
const HOME_LATEST = 24;

async function buildHome(signedIn: boolean) {
  // One row per top-level category, holding everything under it.
  const [index, { featured, lead: leading }] = await Promise.all([categoryIndex(), boostedIds()]);
  const categories = (index.children.get(null) ?? []).filter((c) => !c.hidden);
  const active = { status: "ACTIVE" as const, hiddenAt: null };
  const leadBoosted = <T extends { id: string }>(list: T[]) => [...list.filter((l) => featured.has(l.id)), ...list.filter((l) => !featured.has(l.id) && leading.has(l.id)), ...list.filter((l) => !leading.has(l.id))];
  const [latestRows, ...railRows] = await Promise.all([
    prisma.listing.findMany({ where: active, include: listingInclude, orderBy: SORTS.newest, take: HOME_LATEST }),
    ...categories.map((c) => prisma.listing.findMany({ where: { ...active, categoryId: { in: descendants(index, c.slug).map((d) => d.id) } }, include: listingInclude, orderBy: SORTS.newest, take: HOME_RAIL })),
  ]);
  const serialize = async (rows: typeof latestRows) => leadBoosted((await serializeListings(rows)).map((l) => ({ ...l, description: undefined, boosted: featured.has(l.id) })));
  const ibay = signedIn ? await ibayFor({}, undefined) : [];
  const ibayBy = (slug: string) => {
    const slugs = new Set(descendants(index, slug).map((d) => d.slug));
    return ibay.filter((i) => slugs.has(i.category.slug));
  };
  const rails = (
    await Promise.all(
      categories.map(async (c, i) => ({ category: c, items: mergeFeeds<{ price: number }>(await serialize(railRows[i]), ibayBy(c.slug)).slice(0, HOME_RAIL) }))
    )
  )
    .filter((r) => r.items.length)
    .sort((a, b) => b.items.length - a.items.length);
  const latest = mergeFeeds<{ price: number }>(await serialize(latestRows), ibay).slice(0, HOME_LATEST);
  return { latest, rails };
}

listingsRouter.get("/home", async (req, res) => {
  const home = await cached(`home:${req.userId ? "in" : "out"}`, 30_000, () => buildHome(!!req.userId));
  const hidden = new Set(await hiddenSellerIds(req.userId));
  if (!hidden.size) return res.json(home);
  const visible = <T extends { seller: { id: string } }>(list: T[]) => list.filter((l) => !hidden.has(l.seller.id));
  res.json({ latest: visible(home.latest as any[]), rails: home.rails.map((r) => ({ ...r, items: visible(r.items as any[]) })).filter((r) => r.items.length) });
});

listingsRouter.get("/:id", async (req, res) => {
  const listing = await prisma.listing.findUnique({ where: { id: req.params.id }, include: listingInclude });
  if (!listing) return res.status(404).json({ error: "This listing is no longer available." });
  // Hidden listings stay visible to their seller, who can still manage them.
  if (listing.hiddenAt && listing.sellerId !== req.userId) return res.status(404).json({ error: "This listing is no longer available." });
  // Pending and rejected posts are only visible to their seller.
  if ((listing.status === "PENDING" || listing.status === "REJECTED") && listing.sellerId !== req.userId) return res.status(404).json({ error: "This listing is no longer available." });
  const [ratings, badges] = await Promise.all([ratingsFor([listing.sellerId]), sellerBadges([listing.sellerId])]);
  // Count views by other people (shown to Premium sellers).
  if (req.userId !== listing.sellerId) prisma.listing.updateMany({ where: { id: listing.id }, data: { views: { increment: 1 } } }).catch(() => {});
  // Card payments (Premium sellers and stores): buyers see they can pay by card.
  const card = await sellerCardState(listing.sellerId);
  res.json({ ...serializeListing(listing, ratings, badges, { owner: req.userId === listing.sellerId }), acceptsCard: card.accepts && (await buyerCanPayByCard(req.userId)) });
});

// Premium: move a live listing back to the top of "newest", once a day per item.
const BUMP_EVERY_MS = 24 * 3600_000;
listingsRouter.post("/:id/bump", async (req, res) => {
  const listing = await prisma.listing.findUnique({ where: { id: req.params.id }, select: { id: true, sellerId: true, status: true, hiddenAt: true, bumpedAt: true } });
  if (!listing || listing.sellerId !== req.userId) return res.status(404).json({ error: "We couldn't find that listing." });
  const st = await standing(listing.sellerId);
  if (!st?.premium) return res.status(403).json({ error: "Bumping to the top is a Premium feature.", code: "PREMIUM_ONLY" });
  if (listing.status !== "ACTIVE" || listing.hiddenAt) return res.status(400).json({ error: "Only items that are for sale can be bumped." });
  if (listing.bumpedAt && Date.now() - listing.bumpedAt.getTime() < BUMP_EVERY_MS) {
    const hours = Math.ceil((BUMP_EVERY_MS - (Date.now() - listing.bumpedAt.getTime())) / 3600_000);
    return res.status(429).json({ error: `You can bump this again in ${hours} ${hours === 1 ? "hour" : "hours"}.` });
  }
  const now = new Date();
  await prisma.listing.update({ where: { id: listing.id }, data: { createdAt: now, bumpedAt: now } });
  ["home:", "categories"].forEach(invalidate);
  res.json({ bumpedAt: now });
});

const prohibitedMessage = (what: string) => `Alibe can't list ${what}. Please remove it to continue.`;

// A price drop only counts if the price wasn't pushed up first to fake one.
const RAISE_COOLDOWN_MS = 7 * 86_400_000;
const ALERT_EVERY_MS = 86_400_000;

function priceChange(old: { price: number; previousPrice: number | null; priceDroppedAt: Date | null; priceRaisedAt: Date | null }, price: number | undefined, now: Date) {
  if (price === undefined || price === old.price) return { fields: {}, alert: false };
  if (price > old.price) return { fields: { previousPrice: null, priceDroppedAt: null, priceRaisedAt: now }, alert: false };
  if (old.priceRaisedAt && now.getTime() - old.priceRaisedAt.getTime() < RAISE_COOLDOWN_MS) return { fields: {}, alert: false };
  return {
    fields: { previousPrice: Math.max(old.previousPrice ?? 0, old.price), priceDroppedAt: now },
    alert: !old.priceDroppedAt || now.getTime() - old.priceDroppedAt.getTime() >= ALERT_EVERY_MS,
  };
}

const deliveryField = z.array(z.enum(["PICKUP", "FERRY", "COURIER"])).min(1, "delivery");

const createListingSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(1).max(2000),
  price: z.number().int().nonnegative(),
  // How many the seller has (an order takes from it).
  quantity: z.number().int().min(1).max(999).optional(),
  acceptsOffers: z.boolean().optional(),
  deliveryFee: z.number().int().min(0).max(100_000).nullable().optional(),
  condition: z.enum(["NEW", "LIKE_NEW", "GOOD", "FAIR"]),
  categoryId: z.string(),
  islandId: z.string(),
  sellerId: z.string(),
  // Only files uploaded to this server (never outside links, which would skip
  // the photo checks and could track viewers). 12 is the most any plan allows.
  // Listings made from the iBay catalogue (routes/ibay.ts) keep iBay's photos.
  images: z
    .array(z.string().regex(/^(\/uploads\/[\w-]+\.(jpg|jpeg|png|webp|heic|gif|mp4|mov|webm)|https:\/\/img\d\.ibay\.com\.mv\/[^\s"'<>]{1,300})$/i, "Photos must be uploaded to Alibe."))
    .max(12)
    .default([]),
  deliveryOptions: deliveryField.default(["PICKUP"]),
  deliveryNote: z.string().trim().max(200).nullable().optional(),
  clientRequestId: z.string().max(64).optional(),
  // Store owners: post under the store (true) or as themselves (false).
  asStore: z.boolean().optional(),
  // Answers to the category's questions; anything it doesn't ask is dropped.
  attributes: z.record(z.string().max(40), z.union([z.string().max(60), z.number()])).optional(),
});

// Photos per listing: 12 with Premium, 6 otherwise.
export const photoLimit = (premium: boolean) => (premium ? 12 : 6);

// The seller's store, if it's approved (listings can be posted under it).
const approvedStoreId = async (sellerId: string) => (await prisma.store.findFirst({ where: { userId: sellerId, status: "APPROVED" }, select: { id: true } }))?.id ?? null;

// Only answers the listing's category asks for, cleaned up.
async function listingAttributes(categoryId: string, raw: unknown) {
  const index = await categoryIndex();
  if (!index.byId.has(categoryId)) return null;
  return cleanAttributes(effectiveAttributes(index, categoryId), raw);
}

listingsRouter.post("/", async (req, res) => {
  const parsed = createListingSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { clientRequestId } = parsed.data;
  const banned = prohibitedReason(`${parsed.data.title} ${parsed.data.description}`);
  if (banned) return res.status(400).json({ error: prohibitedMessage(banned) });

  // Idempotent publish: a retried/double-tapped request with the same key
  // returns the listing that was already created instead of a duplicate.
  if (clientRequestId) {
    const existing = await prisma.listing.findUnique({ where: { clientRequestId }, include: listingInclude });
    if (existing) {
      // Only a true repeat (same seller, same item) gets the earlier listing
      // back. A different item under an old key means the app reused it (an
      // older app kept it after publishing): ask for a fresh key instead of
      // answering with the seller's previous listing.
      if (existing.sellerId === parsed.data.sellerId && existing.title === parsed.data.title) {
        return res.status(200).json(serializeListing(existing, undefined, undefined, { owner: true }));
      }
      return res.status(409).json({ error: "Please try publishing again.", code: "REQUEST_REUSED" });
    }
  }
  const block = await listingBlock(parsed.data.sellerId);
  if (block) return res.status(block.status).json({ error: block.error, code: block.code });
  // Posting rules (src/sellers.ts, src/postRisk.ts): posts go live at once
  // unless a risk check holds one for review (never for verified sellers and
  // approved stores); 30 new posts a month without Premium or a Store plan.
  const st = await standing(parsed.data.sellerId);
  if (!st) return res.status(404).json({ error: "Your account couldn't be found. Please sign in again." });
  if (parsed.data.images.length > photoLimit(st.premium)) return res.status(400).json({ error: `Up to ${photoLimit(st.premium)} photos per item${st.premium ? "" : " (12 with Premium)"}.` });
  if (st.monthlyLimit !== null && st.postedThisMonth >= st.monthlyLimit) {
    return res.status(429).json({
      error: `You've posted ${st.monthlyLimit} items this month, the most without Premium. Premium (or a Store plan) has no limit, or post again on the 1st.`,
      code: "MONTHLY_LIMIT",
    });
  }
  try {
    const attributes = await listingAttributes(parsed.data.categoryId, parsed.data.attributes);
    if (!attributes) return res.status(400).json({ error: "Please pick a category." });
    const holdReason = st.approved ? null : await postHoldReason(parsed.data.sellerId, parsed.data);
    const { asStore, ...fields } = parsed.data;
    const storeId = asStore ? await approvedStoreId(fields.sellerId) : null;
    if (asStore && !storeId) return res.status(400).json({ error: "Your store isn't approved yet, so post this as yourself for now." });
    const listing = await prisma.listing.create({ data: { ...fields, attributes, storeId, status: holdReason ? "PENDING" : "ACTIVE", holdReason }, include: listingInclude });
    checkListingPhotosLater(listing.id);
    if (listing.status === "ACTIVE") void notifyFollowers(listing).catch((e) => console.error("[follow] notify", e));
    res.status(201).json((await serializeListings([listing], { owner: true }))[0]);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && clientRequestId) {
      const existing = await prisma.listing.findUniqueOrThrow({ where: { clientRequestId }, include: listingInclude });
      return res.status(200).json(serializeListing(existing, undefined, undefined, { owner: true }));
    }
    throw e;
  }
});

const statusQuerySchema = z.object({ status: z.enum(["ACTIVE", "RESERVED", "SOLD", "DRAFT", "PENDING", "REJECTED"]).optional() });

listingsRouter.get("/mine/:sellerId", async (req, res) => {
  const parsed = statusQuerySchema.safeParse(req.query);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  // Includes drafts and posts under review, so it's the owner's alone.
  if (req.params.sellerId !== req.userId) return res.status(403).json({ error: "You can only see your own listings here." });
  const [listings, st] = await Promise.all([
    prisma.listing.findMany({ where: { sellerId: req.params.sellerId, status: parsed.data.status ?? undefined }, include: listingInclude, orderBy: { createdAt: "desc" } }),
    standing(req.params.sellerId),
  ]);
  const items = await serializeListings(listings, { owner: true });
  // Premium: views and saves on each item (others see them locked).
  if (!st?.premium) return res.json(items.map((l) => ({ ...l, stats: null })));
  const saves = await prisma.favorite.groupBy({ by: ["listingId"], where: { listingId: { in: listings.map((l) => l.id) } }, _count: { _all: true } });
  const savesBy = new Map(saves.map((s) => [s.listingId, s._count._all]));
  const viewsBy = new Map(listings.map((l) => [l.id, l.views]));
  res.json(items.map((l) => ({ ...l, stats: { views: viewsBy.get(l.id) ?? 0, saves: savesBy.get(l.id) ?? 0 } })));
});

// Edits require the caller to name the seller; without real auth this is
// the guard that stops one account editing another's listing.
const updateListingSchema = createListingSchema
  .omit({ clientRequestId: true, sellerId: true })
  .partial()
  .extend({
    sellerId: z.string(),
    status: z.enum(["ACTIVE", "RESERVED", "SOLD", "DRAFT"]).optional(),
    // 0 = out of stock (on edit).
    quantity: z.number().int().min(0).max(999).optional(),
  });

listingsRouter.patch("/:id", async (req, res) => {
  const parsed = updateListingSchema.safeParse(req.body);
  if (!parsed.success) {
    if (parsed.error.issues[0]?.message === "delivery") return res.status(400).json({ error: "Pick at least one way buyers can get the item." });
    return sendValidationError(res, parsed.error);
  }
  const { sellerId, asStore, ...data } = parsed.data;
  const existing = await prisma.listing.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "This listing is no longer available." });
  if (existing.sellerId !== sellerId) return res.status(403).json({ error: "You can only edit your own listings." });
  const banned = prohibitedReason(`${data.title ?? ""} ${data.description ?? ""}`);
  if (banned) return res.status(400).json({ error: prohibitedMessage(banned) });
  const { fields, alert } = priceChange(existing, data.price, new Date());
  // A new category re-checks the answers against its own questions.
  const categoryId = data.categoryId ?? existing.categoryId;
  const attributes = data.attributes !== undefined || data.categoryId ? await listingAttributes(categoryId, data.attributes ?? existing.attributes) : undefined;
  if (attributes === null) return res.status(400).json({ error: "Please pick a category." });
  // Review rules for sellers who aren't approved: a waiting or turned-down
  // post goes (back) to the queue when edited; a live post is checked again
  // and held only if the edit trips a risk check. Nobody publishes their own
  // pending or rejected post.
  const st = await standing(existing.sellerId);
  const reviewable = existing.status === "PENDING" || existing.status === "REJECTED";
  const contentChanged = ["title", "description", "images", "price", "categoryId"].some((k) => (data as Record<string, unknown>)[k] !== undefined);
  let review: { status?: "PENDING" | "ACTIVE"; rejectReason?: null; holdReason?: string | null } = {};
  if (st && !st.approved && existing.status !== "SOLD") {
    if (reviewable) {
      review = { status: "PENDING", rejectReason: null, holdReason: existing.status === "REJECTED" ? "Edited after being turned down" : existing.holdReason };
    } else if (contentChanged) {
      const holdReason = await postHoldReason(existing.sellerId, {
        title: data.title ?? existing.title,
        description: data.description ?? existing.description,
        price: data.price ?? existing.price,
        categoryId: data.categoryId ?? existing.categoryId,
      });
      if (holdReason) review = { status: "PENDING", holdReason };
    }
  } else if (st?.approved && reviewable && contentChanged) review = { status: "ACTIVE", rejectReason: null, holdReason: null };
  if (reviewable && data.status === "ACTIVE" && review.status !== "ACTIVE") delete data.status;
  if (data.images && data.images.length > photoLimit(!!st?.premium)) return res.status(400).json({ error: `Up to ${photoLimit(!!st?.premium)} photos per item${st?.premium ? "" : " (12 with Premium)"}.` });
  // Moving it between the store and the person.
  let storeMove: { storeId?: string | null } = {};
  if (asStore !== undefined) {
    const storeId = asStore ? await approvedStoreId(existing.sellerId) : null;
    if (asStore && !storeId) return res.status(400).json({ error: "Your store isn't approved yet, so this stays under your name." });
    storeMove = { storeId };
  }
  // Stock and status stay in step: restocking a sold-out item puts it back
  // on sale, marking it sold empties the stock, relisting needs at least one.
  if (data.status === "SOLD") data.quantity = 0;
  else if (data.status === "ACTIVE" && (data.quantity ?? existing.quantity) === 0) data.quantity = 1;
  else if (data.status === undefined && data.quantity !== undefined) {
    if (data.quantity > 0 && (existing.status === "SOLD" || existing.status === "RESERVED")) data.status = "ACTIVE";
    if (data.quantity === 0 && existing.status === "ACTIVE") data.status = "SOLD";
  }
  const listing = await prisma.listing.update({ where: { id: req.params.id }, data: { ...data, ...fields, attributes, ...review, ...storeMove }, include: listingInclude });
  if (alert && listing.status === "ACTIVE" && !listing.hiddenAt) {
    const savers = await prisma.favorite.findMany({ where: { listingId: listing.id }, select: { userId: true } });
    for (const { userId } of savers) {
      notifyUser(userId, "Price drop on something you saved", `${listing.title} is now MVR ${listing.price.toLocaleString()}.`, { type: "price_drop", listingId: listing.id });
    }
  }
  if (data.images) checkListingPhotosLater(listing.id);
  // Back in stock: people who saved it while it was sold out hear about it.
  if ((existing.status === "SOLD" || existing.status === "RESERVED") && existing.quantity === 0 && listing.status === "ACTIVE" && listing.quantity > 0 && !listing.hiddenAt) {
    const savers = await prisma.favorite.findMany({ where: { listingId: listing.id }, select: { userId: true } });
    for (const { userId } of savers) notifyUser(userId, "Back in stock", `${listing.title} is available again.`, { type: "listing", listingId: listing.id });
  }
  res.json((await serializeListings([listing], { owner: true }))[0]);
});

listingsRouter.delete("/:id", async (req, res) => {
  const sellerId = String(req.query.sellerId ?? "");
  const existing = await prisma.listing.findUnique({ where: { id: req.params.id } });
  // Already gone (e.g. a second tap on Delete): treat as success.
  if (!existing) return res.status(204).send();
  if (existing.sellerId !== sellerId) return res.status(403).json({ error: "You can only delete your own listings." });

  const conversationIds = (await prisma.conversation.findMany({ where: { listingId: existing.id }, select: { id: true } })).map((c) => c.id);
  await prisma.$transaction([
    prisma.message.deleteMany({ where: { conversationId: { in: conversationIds } } }),
    prisma.order.deleteMany({ where: { listingId: existing.id } }),
    prisma.offer.deleteMany({ where: { listingId: existing.id } }),
    prisma.conversation.deleteMany({ where: { id: { in: conversationIds } } }),
    prisma.favorite.deleteMany({ where: { listingId: existing.id } }),
    prisma.review.deleteMany({ where: { listingId: existing.id } }),
    prisma.report.deleteMany({ where: { listingId: existing.id } }),
    prisma.listing.delete({ where: { id: existing.id } }),
  ]);
  res.status(204).send();
});
