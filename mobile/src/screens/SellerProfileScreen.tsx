import FollowButton from "../components/FollowButton";
import AwayNotice from "../components/AwayNotice";
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Text } from "../i18n/Text";
import { useNavigation, useRoute } from "@react-navigation/native";
import { PackageOpen, UserX, Star } from "lucide-react-native";
import { api, Listing, PublicUser, Review } from "../api/client";
import Tap from "../components/Tap";
import { FadeIn } from "../components/Motion";
import { timeAgo } from "../utils/time";
import { useAuth } from "../api/AuthContext";
import ProductGrid from "../components/ProductGrid";
import WebNavBar from "../components/WebNavBar";
import ScreenHeader from "../components/ScreenHeader";
import EmptyState from "../components/EmptyState";
import { ContactIconButtons, hasContactOptions } from "../components/ContactButtons";
import { Skeleton, SkeletonGroup } from "../components/Skeleton";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, cardShadow, fontSize, fontWeight, fonts } from "../theme/theme";
import { useResponsive, MAX_CONTENT_WIDTH } from "../hooks/useResponsive";
import TrustBadge from "../components/TrustBadge";
import AvatarPhoto from "../components/AvatarPhoto";
import { SellerBadgePill } from "../components/Badges";
import { Store as StoreIcon } from "lucide-react-native";

export default function SellerProfileScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { isDesktopWeb, gutter, contentWidth } = useResponsive();
  const { id } = route.params;
  const [seller, setSeller] = useState<PublicUser | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [showAllReviews, setShowAllReviews] = useState(false);

  useEffect(() => {
    api.sellerReviews(id).then(setReviews).catch(() => {});
    Promise.all([api.user(id), api.sellerListings(id)])
      .then(([u, l]) => {
        setSeller(u);
        setListings(l.items);
        setHasMore(l.hasMore);
        setPage(0);
      })
      .catch(() => setMissing(true))
      .finally(() => setLoading(false));
  }, [id]);

  const loadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await api.sellerListings(id, page + 1);
      setListings((prev) => {
        const seen = new Set(prev.map((l) => l.id));
        return [...prev, ...next.items.filter((l) => !seen.has(l.id))];
      });
      setHasMore(next.hasMore);
      setPage(page + 1);
    } catch {
      // Scrolling again retries.
    } finally {
      setLoadingMore(false);
    }
  };

  const goToProduct = (l: Listing) => navigation.push("ProductDetail", { id: l.id });
  const memberSince = seller?.createdAt ? new Date(seller.createdAt).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "";
  const isMe = user?.id === id;
  const pad = isDesktopWeb ? 0 : gutter;

  const header = loading ? (
    <SkeletonGroup>
      <View style={[styles.card, { marginHorizontal: pad }]}>
        <Skeleton width={64} height={64} rounded={32} />
        <View style={{ flex: 1, gap: 8 }}>
          <Skeleton width="50%" height={18} />
          <Skeleton width="80%" height={12} />
        </View>
      </View>
    </SkeletonGroup>
  ) : seller ? (
    <View style={{ paddingHorizontal: pad }}>
      <View style={styles.card}>
        <View style={[styles.avatar, { backgroundColor: seller.avatarColor ?? colors.primary }]}>
          <Text style={styles.avatarText}>{seller.name.charAt(0).toUpperCase()}</Text>
          <AvatarPhoto uri={seller.avatarUrl} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Text style={styles.name}>{seller.name}</Text>
            <SellerBadgePill badge={seller.badge} verified={seller.verified} />
          </View>
          <Text style={styles.meta}>
            {seller.username ? `@${seller.username}  ·  ` : ""}Since {memberSince}
          </Text>
          <TrustBadge userId={seller.id} />
          {!isMe && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, marginTop: spacing.sm }}>
              <FollowButton sellerId={seller.id} name={seller.name} compact onChange={(followers) => setSeller((s) => (s ? { ...s, followers } : s))} />
              {(seller.followers ?? 0) > 0 && (
                <Text style={styles.meta}>
                  {seller.followers} follower{seller.followers === 1 ? "" : "s"}
                </Text>
              )}
            </View>
          )}
          {!!seller.bio && <Text style={styles.bio}>{seller.bio}</Text>}
          {!!seller.store && (
            <Tap style={styles.storeLink} onPress={() => navigation.navigate("Store", { slug: seller.store!.slug })} scaleTo={0.97} accessibilityLabel={`Visit ${seller.store.name}`}>
              <StoreIcon size={15} color={colors.primaryText} />
              <Text style={styles.storeLinkText}>Visit {seller.store.name}</Text>
            </Tap>
          )}
        </View>
      </View>
      {!isMe && <AwayNotice seller={seller} style={{ marginTop: spacing.md }} />}
      {!isMe && hasContactOptions(seller) && (
        <View style={styles.contactRow}>
          <Text style={styles.contactLabel}>Contact</Text>
          <ContactIconButtons contact={seller} size={44} />
        </View>
      )}
      {reviews.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>
            Reviews from buyers ({reviews.length})
          </Text>
          <View style={{ gap: spacing.sm }}>
            {(showAllReviews ? reviews : reviews.slice(0, 3)).map((r, i) => (
              <FadeIn key={r.id} delay={i * 50}>
                <View style={styles.review}>
                  <View style={styles.reviewHead}>
                    <View style={{ flexDirection: "row", gap: 2 }}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} size={14} color={colors.gold} fill={r.rating >= n ? colors.gold : "transparent"} />
                      ))}
                    </View>
                    <Text style={styles.reviewMeta}>
                      {r.reviewer.name} · {timeAgo(r.createdAt, true)}
                    </Text>
                  </View>
                  {!!r.text && <Text style={styles.reviewText}>{r.text}</Text>}
                  <Text style={styles.reviewItem} numberOfLines={1}>
                    Bought: {r.listing.title}
                  </Text>
                </View>
              </FadeIn>
            ))}
          </View>
          {reviews.length > 3 && !showAllReviews && (
            <Tap style={styles.moreReviews} onPress={() => setShowAllReviews(true)} scaleTo={0.96}>
              <Text style={styles.moreReviewsText}>Show all {reviews.length} reviews</Text>
            </Tap>
          )}
        </>
      )}
      <Text style={styles.sectionTitle}>
        {seller.activeListingsCount} listing{seller.activeListingsCount === 1 ? "" : "s"} for sale
      </Text>
    </View>
  ) : null;

  const body = missing ? (
    <EmptyState mascot="oops" icon={UserX} title="Seller not found" message="This account may have been deleted." actionLabel="Back to browsing" onAction={() => navigation.navigate("Tabs", { screen: "SearchTab" })} />
  ) : (
    <ProductGrid
      data={listings}
      loading={loading}
      onEndReached={loadMore}
      loadingMore={loadingMore}
      onPressItem={goToProduct}
      containerWidth={isDesktopWeb ? contentWidth : undefined}
      horizontalPadding={pad}
      bottomPadding={spacing.xl}
      ListHeaderComponent={header}
      ListEmptyComponent={<EmptyState mascot="bag" icon={PackageOpen} compact title="Nothing for sale right now" message="Check back later for new items from this seller." />}
    />
  );

  if (isDesktopWeb) {
    return (
      <View style={styles.container}>
        <WebNavBar />
        <View style={[styles.desktopColumn, { paddingHorizontal: gutter }]}>{body}</View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title={seller?.name} />
      {body}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  storeLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: colors.primaryTint },
  storeLinkText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primaryText },
  container: { flex: 1, backgroundColor: colors.background },
  desktopColumn: { maxWidth: MAX_CONTENT_WIDTH, width: "100%", alignSelf: "center", paddingTop: spacing.lg, flex: 1 },
  card: { flexDirection: "row", gap: spacing.md, alignItems: "center", backgroundColor: colors.card, borderRadius: radius.lg, ...cardShadow, padding: spacing.md, marginTop: spacing.sm },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.xxl },
  name: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.text },
  meta: { color: colors.textMuted, fontSize: fontSize.sm, marginTop: 2 },
  bio: { color: colors.text, fontSize: fontSize.sm, marginTop: spacing.sm, lineHeight: fontSize.sm * 1.45 },
  contactRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.sm + 4, paddingLeft: spacing.md, ...cardShadow },
  contactLabel: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text },
  review: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  reviewHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  reviewMeta: { flexShrink: 1, fontSize: fontSize.caption, color: colors.textMuted },
  reviewText: { fontSize: fontSize.base, color: colors.text, marginTop: spacing.sm, lineHeight: fontSize.base * 1.45 },
  reviewItem: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: spacing.sm },
  moreReviews: { alignSelf: "center", paddingVertical: spacing.sm, paddingHorizontal: spacing.md, marginTop: spacing.xs },
  moreReviewsText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primaryText },
  sectionTitle: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
}));
