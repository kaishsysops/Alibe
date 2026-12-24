import { useNavigation } from "@react-navigation/native";
import React, { useEffect, useRef, useState } from "react";
import { View, Animated, Easing, Platform } from "react-native";
import { Image } from "expo-image";
import { Text } from "../i18n/Text";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Heart, CheckCircle2, RotateCcw, Camera, MapPin, Pencil } from "lucide-react-native";
import { api, Listing, mediaUrl, thumbUrl } from "../api/client";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts } from "../theme/theme";
import { useFavorites } from "../api/FavoritesContext";
import { useAuth } from "../api/AuthContext";
import Tap from "./Tap";
import { AlibePayBadge } from "./AlibePay";
import PhotoBadge from "./PhotoBadge";
import { SellerBadgeIcon } from "./Badges";

// Photo with a graceful fallback: listings created on another device can
// carry image URIs this device can't load (e.g. a simulator file:// path).
// `width` picks the size of the copy fetched (cards: 400, big tiles: 800).
export function ListingImage({ uri, style, width = 400 }: { uri?: string; style: any; width?: 200 | 400 | 800 }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  if (!uri || failed) {
    return (
      <View style={[style, styles.imageFallback]}>
        <Camera size={22} color={colors.primaryText} strokeWidth={1.75} style={{ opacity: 0.55 }} />
      </View>
    );
  }
  return <Image source={{ uri: thumbUrl(uri, width) }} style={style} contentFit="cover" onError={() => setFailed(true)} transition={140} recyclingKey={uri} cachePolicy="memory-disk" />;
}

function FavoriteHeart({ listingId }: { listingId: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { isFavorite, toggleFavorite } = useFavorites();
  const favorited = isFavorite(listingId);
  const pop = useRef(new Animated.Value(1)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReducedMotion();

  const onPress = () => {
    // The heart "pops" to confirm the (optimistic) save before the network replies.
    pop.setValue(0.6);
    Animated.spring(pop, { toValue: 1, friction: 3, tension: 220, useNativeDriver: Platform.OS !== "web" }).start();
    // Saving (not unsaving) also throws a little ring of hearts.
    if (!favorited && !reduceMotion) {
      burst.setValue(0);
      Animated.timing(burst, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" }).start();
    }
    toggleFavorite(listingId);
  };

  return (
    <Tap nested style={styles.favoriteButton} onPress={onPress} hitSlop={8} scaleTo={0.85} accessibilityLabel={favorited ? "Remove from saved" : "Save listing"}>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        return (
          <Animated.View
            key={i}
            pointerEvents="none"
            style={{
              position: "absolute",
              opacity: burst.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(a) * 22] }) },
                { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(a) * 22] }) },
                { scale: burst.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.2, 1, 0.5] }) },
              ],
            }}
          >
            <Heart size={7} color={colors.accent} fill={colors.accent} />
          </Animated.View>
        );
      })}
      <Animated.View style={{ transform: [{ scale: pop }] }}>
        <Heart size={16} color={favorited ? colors.accent : colors.text} fill={favorited ? colors.accent : "transparent"} strokeWidth={2.2} />
      </Animated.View>
    </Tap>
  );
}

export default function ListingCard({
  listing,
  onPress,
  width,
  sellerView,
  onToggleSold,
  onEdit,
}: {
  listing: Listing;
  onPress: () => void;
  width?: number;
  // Seller-facing card (used in My Listings): swaps the favorite heart for a
  // one-tap sold/active toggle so sellers don't have to open the listing.
  sellerView?: boolean;
  onToggleSold?: () => void;
  onEdit?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const isOwn = user?.id === listing.seller.id;
  const ibayItemId = listing.ibayItemId;

  return (
    <Tap
      style={[styles.card, width ? { width } : styles.cardDefaultWidth]}
      onPress={ibayItemId ? () => navigation.navigate("IbayItem", { id: ibayItemId }) : onPress}
      scaleTo={0.97}
      // Start loading the item as the finger lands (or the pointer hovers),
      // so it's ready when the screen opens.
      onPressIn={ibayItemId ? undefined : () => api.prefetchListing(listing.id)}
      {...(Platform.OS === "web" && !ibayItemId ? ({ onHoverIn: () => api.prefetchListing(listing.id) } as object) : {})}
      accessibilityLabel={ibayItemId ? `${listing.title}, from iBay` : undefined}
    >
      <View style={styles.imageWrap}>
        <ListingImage uri={listing.images[0]} style={styles.image} />
        {(listing.status === "SOLD" || listing.status === "RESERVED") && (
          <View style={styles.soldOverlay} pointerEvents="none">
            <Text style={styles.soldOverlayText}>{listing.status === "SOLD" ? "SOLD" : "RESERVED"}</Text>
          </View>
        )}
        {(listing.status === "PENDING" || listing.status === "REJECTED") && (
          <View style={[styles.reviewTag, { backgroundColor: listing.status === "PENDING" ? colors.primaryFill : colors.danger }]} pointerEvents="none">
            <Text style={styles.reviewTagText}>{listing.status === "PENDING" ? "In review" : "Not approved"}</Text>
          </View>
        )}
        {sellerView ? (
          <>
            <Tap nested style={styles.statusButton} onPress={onToggleSold} hitSlop={8} scaleTo={0.85} accessibilityLabel={listing.status === "ACTIVE" ? "Mark as sold" : "Mark as available"}>
              {listing.status === "ACTIVE" ? <CheckCircle2 size={15} color="#fff" /> : <RotateCcw size={15} color="#fff" />}
            </Tap>
            {onEdit && (
              <Tap nested style={[styles.favoriteButton, { right: undefined, left: spacing.sm }]} onPress={onEdit} hitSlop={8} scaleTo={0.85} accessibilityLabel="Edit listing">
                <Pencil size={14} color={colors.text} />
              </Tap>
            )}
          </>
        ) : (
          user && !isOwn && !ibayItemId && <FavoriteHeart listingId={listing.id} />
        )}
        {(!!ibayItemId || !!listing.boosted) && (
          <PhotoBadge label={listing.boosted ? "Featured" : "From iBay"} color={listing.boosted ? colors.gold : undefined} />
        )}
      </View>
      <View style={styles.body}>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{ibayItemId && !listing.price ? "Ask the seller" : `MVR ${listing.price.toLocaleString("en-US")}`}</Text>
          {!!listing.previousPrice && <Text style={styles.wasPrice}>{listing.previousPrice.toLocaleString("en-US")}</Text>}
          {!sellerView && !!listing.seller.badge && (
            <View style={{ marginLeft: "auto" }}>
              <SellerBadgeIcon badge={listing.seller.badge} verified={listing.seller.verified} size={15} />
            </View>
          )}
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {listing.title}
        </Text>
        {!!listing.island?.name && (
          <View style={styles.locationRow}>
            <MapPin size={11} color={colors.textMuted} />
            <Text style={styles.location} numberOfLines={1}>
              {listing.island.name}
            </Text>
          </View>
        )}
        {!!listing.alibePay && !sellerView && <AlibePayBadge />}
      </View>
    </Tap>
  );
}

const useStyles = makeStyles((colors) => ({
  reviewTag: { position: "absolute", left: spacing.sm, bottom: spacing.sm, paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: "center" },
  reviewTagText: { color: "#fff", fontSize: fontSize.micro, fontWeight: fontWeight.extrabold },
  card: { marginBottom: spacing.md },
  cardDefaultWidth: { width: "48%" },
  imageWrap: { position: "relative", borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.skeleton },
  image: { width: "100%", aspectRatio: 1, backgroundColor: colors.skeleton },
  // No photo: a warm tint with a camera, not a grey "broken image" box.
  imageFallback: { alignItems: "center", justifyContent: "center", backgroundColor: colors.photoWell },
  soldOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(20,20,20,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  soldOverlayText: { color: "#fff", fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, letterSpacing: 1 },
  statusButton: {
    position: "absolute",
    right: spacing.sm,
    top: spacing.sm,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primaryFill,
    alignItems: "center",
    justifyContent: "center",
  },
  favoriteButton: {
    position: "absolute",
    right: spacing.sm,
    top: spacing.sm,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.floating,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { paddingTop: spacing.sm, gap: 2 },
  priceRow: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 6 },
  price: { fontFamily: fonts.display, fontWeight: fontWeight.extrabold, color: colors.text, fontSize: fontSize.md },
  wasPrice: { color: colors.textMuted, fontSize: fontSize.caption, textDecorationLine: "line-through" },
  title: { color: colors.text, fontSize: fontSize.sm, lineHeight: fontSize.sm * 1.35 },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2 },
  location: { fontSize: fontSize.caption, color: colors.textMuted, flexShrink: 1 },
}));
