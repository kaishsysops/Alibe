import type { User } from "@prisma/client";
import { prisma } from "./db.js";
import { sellerBadges } from "./sellers.js";
import { alibePayBadges } from "./orderCard.js";

// The seller/buyer shape every public endpoint returns. Contact channels are
// only exposed when the user has switched them on in their profile.
export function publicUser(u: User) {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    avatarColor: u.avatarColor,
    avatarUrl: u.avatarUrl,
    createdAt: u.createdAt,
    verified: u.verificationStatus === "VERIFIED",
    phone: u.showPhone ? u.phone : null,
    whatsapp: u.whatsappEnabled ? u.whatsappNumber || u.phone : null,
    viber: u.viberEnabled ? u.viberNumber || u.phone : null,
    // Away mode, only while it's in the future.
    away: u.awayUntil && u.awayUntil > new Date() ? { until: u.awayUntil, note: u.awayNote } : null,
  };
}

export type SellerRating = { average: number; count: number };

export async function ratingsFor(sellerIds: string[]): Promise<Map<string, SellerRating>> {
  const unique = [...new Set(sellerIds)];
  if (!unique.length) return new Map();
  const rows = await prisma.review.groupBy({
    by: ["sellerId"],
    where: { sellerId: { in: unique } },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return new Map(rows.map((r) => [r.sellerId, { average: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count.rating }]));
}

type Badges = Awaited<ReturnType<typeof sellerBadges>>;

// A listing posted under a store shows the store and its badge; one posted as
// the person shows them (blue tick if verified, crown if Premium).
// Moderation notes and the publish key are for the seller and staff only.
const PRIVATE_LISTING_FIELDS = ["clientRequestId", "holdReason", "rejectReason", "reviewedAt"] as const;

export function serializeListing<T extends { seller: User; storeId?: string | null }>(listing: T, ratings?: Map<string, SellerRating>, badges?: Badges, opts?: { owner?: boolean }) {
  const b = badges?.get(listing.seller.id);
  const asStore = !!b?.store && !!listing.storeId && listing.storeId === b.store.id;
  const badge = b?.premium ? "PREMIUM" : asStore ? "STORE" : b?.verified ? "VERIFIED" : null;
  const store = asStore && b?.store ? { name: b.store.name, slug: b.store.slug, logoUrl: b.store.logoUrl } : null;
  // View counts are the seller's own (Premium stats), never shown to others.
  const { views: _views, ...rest } = listing as T & { views?: number };
  if (!opts?.owner) for (const k of PRIVATE_LISTING_FIELDS) delete (rest as Record<string, unknown>)[k];
  return {
    ...rest,
    seller: { ...publicUser(listing.seller), rating: ratings?.get(listing.seller.id) ?? { average: 0, count: 0 }, badge, store },
  };
}

// Serialises a batch of listings with one query each for seller ratings and
// badges (Verified / Store / Premium).
// Also marks listings whose seller takes Alibe Pay (once it's launched).
export async function serializeListings<T extends { seller: User }>(listings: T[], opts?: { owner?: boolean }) {
  const ids = listings.map((l) => l.seller.id);
  const [ratings, badges, alibePay] = await Promise.all([ratingsFor(ids), sellerBadges(ids), alibePayBadges(ids)]);
  return listings.map((l) => ({ ...serializeListing(l, ratings, badges, opts), alibePay: alibePay.has(l.seller.id) }));
}

export function serializeConversation<T extends { seller: User; buyer: User }>(c: T) {
  return { ...c, seller: publicUser(c.seller), buyer: publicUser(c.buyer) };
}

export const listingInclude = {
  // Feeds send many listings: just what cards and breadcrumbs need.
  category: { select: { id: true, name: true, slug: true, icon: true, parentId: true } },
  island: { include: { atoll: true } },
  seller: true,
} as const;
