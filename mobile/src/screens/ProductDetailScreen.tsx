import { openSignIn } from "../hooks/useSignInGate";
import AwayNotice from "../components/AwayNotice";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Image, ScrollView, ActivityIndicator, NativeSyntheticEvent, NativeScrollEvent, useWindowDimensions, Animated, Platform } from "react-native";
import { Text } from "../i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Copy, MapPin, MessageCircle, ShoppingBag, Heart, CheckCircle2, RotateCcw, PackageSearch, ChevronRight, ChevronLeft, Clock, Tag, Share2, MoreHorizontal, Pencil, Truck, Ship, Hand, Flag, Ban, ShieldCheck, Rocket, CreditCard } from "lucide-react-native";
import { api, Category, errorMessage, Listing, newClientId, DeliveryOption, storyImageUrl } from "../api/client";
import { buildCategoryTree } from "../utils/categoryTree";
import { VerifiedBadge, SellerBadgeIcon } from "../components/Badges";
import { OfferSheet, useTrustActions } from "../components/TrustSheets";
import { useActionSheet } from "../components/Sheet";
import { listingPayload } from "../utils/share";
import ShareSheet from "../components/ShareSheet";
import { addRecentlyViewed } from "../utils/recentlyViewed";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, conditionColors, conditionInk, cardShadow, fontSize, fontWeight, fonts } from "../theme/theme";
import { useAuth } from "../api/AuthContext";
import { useFavorites } from "../api/FavoritesContext";
import { useToast } from "../components/Toast";
import EmptyState from "../components/EmptyState";
import HomeRail from "../components/HomeRail";
import WebNavBar from "../components/WebNavBar";
import ScreenHeader, { useGoBack } from "../components/ScreenHeader";
import { ContactIconButtons } from "../components/ContactButtons";
import { ListingImage } from "../components/ListingCard";
import { Skeleton, SkeletonGroup } from "../components/Skeleton";
import Tap from "../components/Tap";
import { useConfetti } from "../components/Confetti";
import PhotoViewer from "../components/PhotoViewer";
import { useResponsive, MAX_CONTENT_WIDTH } from "../hooks/useResponsive";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { timeAgo } from "../utils/time";
import TrustBadge from "../components/TrustBadge";
import AvatarPhoto from "../components/AvatarPhoto";
import ListingLocationCard from "../components/ListingLocationCard";
import { rtlFlip } from "../utils/rtl";
import { useAppAlert } from "../components/AppAlertProvider";
import { BuyNowSheet } from "../components/BuyNowSheet";
import { haptics } from "../utils/haptics";

const conditionLabel = (c: string) => c.replace("_", " ").toLowerCase().replace(/^\w/, (m) => m.toUpperCase());

function Gallery({ images, width, height }: { images: string[]; width: number; height: number }) {
  const styles = useStyles();
  const [index, setIndex] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index) setIndex(i);
  };
  return (
    <View style={{ width, height }}>
      <ScrollView showsVerticalScrollIndicator={false} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={32}>
        {(images.length ? images : [""]).map((uri, i) => (
          <Tap key={i} onPress={() => uri && setViewing(i)} scaleTo={0.99} accessibilityLabel="Zoom photo">
            <ListingImage uri={uri} style={{ width, height }} />
          </Tap>
        ))}
      </ScrollView>
      <PhotoViewer images={images} start={viewing} onClose={() => setViewing(null)} />
      {images.length > 1 && (
        <View style={styles.dotsRow} pointerEvents="none">
          {images.map((_, i) => (
            <View key={i} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

function DesktopGallery({ images }: { images: string[] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [index, setIndex] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const list = images.length ? images : [""];
  const step = (d: number) => setIndex((i) => (i + d + list.length) % list.length);
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={styles.desktopImageWrap}>
        <Tap onPress={() => list[index] && setViewing(index)} scaleTo={1} accessibilityLabel="Zoom photo">
          <ListingImage uri={list[index]} style={styles.desktopImage} />
        </Tap>
        <PhotoViewer images={images} start={viewing} onClose={() => setViewing(null)} />
        {list.length > 1 && (
          <>
            <Tap style={[styles.galleryArrow, { left: spacing.md }]} onPress={() => step(-1)} accessibilityLabel="Previous photo" scaleTo={0.88}>
              <ChevronLeft size={20} color={colors.text} style={rtlFlip} />
            </Tap>
            <Tap style={[styles.galleryArrow, { right: spacing.md }]} onPress={() => step(1)} accessibilityLabel="Next photo" scaleTo={0.88}>
              <ChevronRight size={20} color={colors.text} style={rtlFlip} />
            </Tap>
          </>
        )}
      </View>
      {list.length > 1 && (
        <View style={styles.thumbRow}>
          {list.map((uri, i) => (
            <Tap key={i} onPress={() => setIndex(i)} scaleTo={0.92} accessibilityLabel={`Photo ${i + 1} of ${list.length}`} accessibilityState={{ selected: i === index }}>
              <Image source={{ uri }} style={[styles.thumb, i === index && styles.thumbActive]} />
            </Tap>
          ))}
        </View>
      )}
    </View>
  );
}

function DetailSkeleton({ imageSize }: { imageSize: number }) {
  return (
    <SkeletonGroup>
      <Skeleton width="100%" height={imageSize} rounded={0} />
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Skeleton width={140} height={28} />
        <Skeleton width="80%" height={18} />
        <Skeleton width="50%" height={14} />
        <Skeleton width="100%" height={72} rounded={radius.lg} style={{ marginTop: spacing.md }} />
        <Skeleton width="100%" height={110} rounded={radius.lg} />
      </View>
    </SkeletonGroup>
  );
}

export default function ProductDetailScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { user } = useAuth();
  const { isFavorite, toggleFavorite } = useFavorites();
  const toast = useToast();
  const showAlert = useAppAlert();
  const goBack = useGoBack();
  const { isDesktopWeb, gutter } = useResponsive();
  const { id, justPosted } = route.params;
  const confetti = useConfetti();
  const [listing, setListing] = useState<Listing | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [similar, setSimilar] = useState<Listing[]>([]);
  const [fromSeller, setFromSeller] = useState<Listing[]>([]);
  const heartPop = useRef(new Animated.Value(1)).current;
  // Drives the solid header bar that fades in once the photo scrolls away.
  const scrollY = useRef(new Animated.Value(0)).current;
  const [offerOpen, setOfferOpen] = useState(false);
  // "posted": straight after the seller posted it (invite them to share it).
  const [shareOpen, setShareOpen] = useState<false | "share" | "posted">(false);
  const showSheet = useActionSheet();
  const trust = useTrustActions();
  const [categories, setCategories] = useState<Category[]>([]);
  const tree = useMemo(() => buildCategoryTree(categories), [categories]);
  useEffect(() => {
    api.categories().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    setNotFound(false);
    setListing(null);
    setSimilar([]);
    setFromSeller([]);
    api
      .listing(id)
      .then((l) => {
        setListing(l);
        if (user) addRecentlyViewed(user.id, l);
      })
      .catch(() => setNotFound(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!listing) return;
    // Similar items: the same subcategory first; with fewer than four there,
    // fill up from the branch above it (Rice cookers -> Kitchen appliances).
    const slug = listing.category.slug;
    const parentSlug = tree.pathOf(slug).slice(-2, -1)[0]?.slug;
    const notThis = (items: Listing[]) => items.filter((l) => l.id !== listing.id && l.seller.id !== listing.seller.id);
    api
      .listingsPage({ categorySlug: slug, viewerId: user?.id }, 0, 13)
      .then(async (page) => {
        let items = notThis(page.items);
        if (items.length < 4 && parentSlug) {
          const wider = await api.listingsPage({ categorySlug: parentSlug, viewerId: user?.id }, 0, 13).catch(() => null);
          if (wider) items = [...items, ...notThis(wider.items).filter((l) => !items.some((i) => i.id === l.id))];
        }
        setSimilar(items.slice(0, 12));
      })
      .catch(() => {});
    // The seller's other things for sale.
    api
      .sellerListings(listing.seller.id)
      .then((page) => setFromSeller(page.items.filter((l) => l.id !== listing.id && l.status === "ACTIVE").slice(0, 12)))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing?.id, tree]);

  const [messageSeller, startingChat] = useSingleFlight(async () => {
    if (!user) return openSignIn();
    if (!listing) return;
    try {
      const conversation = await api.startConversation(listing.id, user.id);
      if (isDesktopWeb) navigation.navigate("Tabs", { screen: "ChatsTab", params: { id: conversation.id } });
      else navigation.navigate("ChatThread", { id: conversation.id });
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't open the chat. Please try again."));
    }
  });

  // Buy now: a sheet picks how many and pickup or delivery, then the order
  // is placed at the listed price. The server opens (or reuses) the chat for
  // delivery and reserves the item; the buyer lands on the order to pay.
  const [buyOpen, setBuyOpen] = useState(false);
  // The seller's other items, offered in the sheet to add to the same order.
  const [sellerMore, setSellerMore] = useState<Listing[]>([]);
  useEffect(() => {
    if (!buyOpen || !listing) return;
    api
      .sellerListings(listing.seller.id)
      .then((page) => setSellerMore(page.items.filter((l) => l.id !== listing.id && l.status === "ACTIVE")))
      .catch(() => setSellerMore([]));
  }, [buyOpen, listing?.id]);
  const buyNow = async (quantity: number, delivery: DeliveryOption, extra: Listing[]) => {
    if (!user || !listing) return;
    try {
      const order = extra.length
        ? await api.buyBundle(user.id, [{ listingId: listing.id, quantity }, ...extra.map((l) => ({ listingId: l.id }))], delivery)
        : await api.buyNow(listing.id, user.id, quantity, delivery);
      haptics.success();
      setBuyOpen(false);
      navigation.navigate("OrderDetail", { id: order.id });
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't place the order. Please try again."));
    }
  };
  const confirmBuyNow = () => (user ? setBuyOpen(true) : openSignIn());

  const openChat = (conversationId: string) =>
    isDesktopWeb ? navigation.navigate("Tabs", { screen: "ChatsTab", params: { id: conversationId } }) : navigation.navigate("ChatThread", { id: conversationId });

  // An offer lives in the chat: start (or reuse) the conversation, post the
  // offer into it, then open the chat so the buyer sees it land.
  const sendOffer = async (amount: number) => {
    if (!user || !listing) return;
    try {
      const conversation = await api.startConversation(listing.id, user.id);
      await api.makeOffer(conversation.id, user.id, amount, newClientId());
      setOfferOpen(false);
      toast.success(`Offer of MVR ${amount.toLocaleString("en-US")} sent.`);
      openChat(conversation.id);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't send your offer."));
    }
  };

  const onShare = () => {
    if (listing) setShareOpen("share");
  };

  // Just posted: offer to share it to WhatsApp, Viber, Facebook and Instagram
  // groups, where most buying and selling in the Maldives already happens.
  useEffect(() => {
    if (!justPosted || !listing || listing.id !== id) return;
    confetti();
    setShareOpen("posted");
    navigation.setParams({ justPosted: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justPosted, listing?.id]);

  const shareSheet = (
    <ShareSheet
      visible={!!shareOpen}
      onClose={() => setShareOpen(false)}
      payload={listing ? listingPayload(listing) : null}
      title={shareOpen === "posted" ? "Your listing is live" : "Share listing"}
      subtitle={shareOpen === "posted" ? "Share it to your groups and chats. Items that get shared sell faster." : undefined}
      dismissLabel={shareOpen === "posted" ? "Not now" : "Cancel"}
      celebrate={shareOpen === "posted"}
      storyImage={listing && listing.status === "ACTIVE" ? storyImageUrl(listing.id) : undefined}
    />
  );
  const buySheet = listing && <BuyNowSheet visible={buyOpen} onClose={() => setBuyOpen(false)} listing={listing} more={sellerMore} onBuy={buyNow} />;

  const openMenu = () => {
    if (!listing) return;
    showSheet({
      actions: [
        { label: "Share listing", icon: Share2, onPress: onShare },
        ...(listing.seller.id !== user?.id
          ? [
              { label: "Report listing", icon: Flag, onPress: () => trust.report({ listingId: listing.id }) },
              { label: `Block ${listing.seller.name}`, icon: Ban, destructive: true, onPress: () => trust.block(listing.seller, () => navigation.goBack()) },
            ]
          : []),
      ],
    });
  };

  // Optimistic: the badge flips instantly; on failure it flips back with a toast.
  const [toggleStatus] = useSingleFlight(async () => {
    if (!listing) return;
    const previous = listing;
    const nextStatus = listing.status === "ACTIVE" ? "SOLD" : "ACTIVE";
    setListing({ ...listing, status: nextStatus });
    try {
      await api.updateListingStatus(listing.id, user!.id, nextStatus);
      toast.success(nextStatus === "SOLD" ? "Marked as sold." : "Listing is active again.");
    } catch (e) {
      setListing(previous);
      toast.error(errorMessage(e, "Couldn't update the listing."));
    }
  });

  if (notFound) {
    return (
      <View style={[styles.container, { paddingTop: isDesktopWeb ? 0 : insets.top }]}>
        {isDesktopWeb ? <WebNavBar /> : <ScreenHeader />}
        <EmptyState mascot="oops"
          icon={PackageSearch}
          title="Listing not found"
          message="It may have been sold or removed by the seller."
          actionLabel="Browse similar items"
          onAction={() => navigation.navigate("Tabs", { screen: "SearchTab" })}
          secondaryLabel="Go back"
          onSecondary={goBack}
        />
      </View>
    );
  }

  const isOwner = !!listing && user?.id === listing.seller.id;
  const favorited = !!listing && isFavorite(listing.id);
  const onFavorite = () => {
    if (!listing) return;
    heartPop.setValue(0.6);
    Animated.spring(heartPop, { toValue: 1, friction: 3, tension: 220, useNativeDriver: Platform.OS !== "web" }).start();
    toggleFavorite(listing.id);
  };

  const headerActions = listing && (
    <>
      <Tap style={styles.circleButton} onPress={onShare} scaleTo={0.85} accessibilityLabel="Share listing">
        <Share2 size={18} color={colors.text} />
      </Tap>
      <Tap style={styles.circleButton} onPress={openMenu} scaleTo={0.85} accessibilityLabel="More options">
        <MoreHorizontal size={20} color={colors.text} />
      </Tap>
    </>
  );

  const favoriteButton = listing && !isOwner && (
    <Tap style={styles.circleButton} onPress={onFavorite} scaleTo={0.85} accessibilityLabel={favorited ? "Remove from saved" : "Save listing"}>
      <Animated.View style={{ transform: [{ scale: heartPop }] }}>
        <Heart size={20} color={favorited ? colors.accent : colors.text} fill={favorited ? colors.accent : "transparent"} />
      </Animated.View>
    </Tap>
  );

  if (!listing) {
    return (
      <View style={styles.container}>
        {isDesktopWeb ? <WebNavBar /> : <ScreenHeader floating />}
        <DetailSkeleton imageSize={isDesktopWeb ? 420 : windowWidth} />
      </View>
    );
  }

  const location = `${listing.island?.name ?? ""}${listing.island?.atoll ? `, ${listing.island.atoll.name}` : ""}`;
  const sellerDisplay = listing.seller.username ? `@${listing.seller.username}` : "Alibe seller";
  const isSold = listing.status === "SOLD";
  const isReserved = listing.status === "RESERVED";
  const available = listing.status === "ACTIVE";

  // Category path and the item's details (brand, storage, year...), labelled by its category.
  const categoryPath = tree.pathOf(listing.category.slug);
  const specs = tree
    .attributesOf(listing.category.slug)
    .filter((def) => listing.attributes?.[def.key] !== undefined)
    .map((def) => ({ label: def.label, value: `${typeof listing.attributes![def.key] === "number" ? Number(listing.attributes![def.key]).toLocaleString("en-US") : listing.attributes![def.key]}${def.unit ? ` ${def.unit}` : ""}` }));

  const delivers = listing.deliveryOptions?.some((d) => d !== "PICKUP") ?? false;
  const deliveryFact = !listing.deliveryOptions?.length
    ? null
    : !delivers
      ? { text: "Pickup only", pickupOnly: true }
      : listing.deliveryFee === 0
        ? { text: "Free delivery", pickupOnly: false }
        : listing.deliveryFee != null
          ? { text: `Delivery MVR ${listing.deliveryFee.toLocaleString("en-US")}`, pickupOnly: false }
          : { text: "Delivers", pickupOnly: false };

  // One rule for paying safely, matched to the item, so the page never gives
  // two different pieces of advice.
  const payRule = listing.acceptsCard
    ? "Buy now and pay with Alibe Pay: the seller is paid only after you have the item."
    : "Pay only when the item is in your hands.";

  // What you need to decide: price, what it is, where and when.
  const headline = (
    <>
      <View style={styles.priceRow}>
        <Text style={styles.price}>MVR {listing.price.toLocaleString("en-US")}</Text>
        {!!listing.previousPrice && <Text style={styles.wasPrice}>was {listing.previousPrice.toLocaleString("en-US")}</Text>}
        {!available && (
          <View style={[styles.soldBadge, isReserved && { backgroundColor: colors.gold }]}>
            <Text style={[styles.soldBadgeText, isReserved && { color: colors.onGold }]}>{isReserved ? "Reserved" : "Sold"}</Text>
          </View>
        )}
      </View>
      <Text style={styles.title}>{listing.title}</Text>
      <View style={styles.metaRow}>
        <View style={[styles.tag, { backgroundColor: `${conditionColors[listing.condition]}18`, borderColor: "transparent" }]}>
          <Text style={[styles.tagText, { color: conditionInk(listing.condition, colors) }]}>{conditionLabel(listing.condition)}</Text>
        </View>
        {/* Stock: only worth saying when there's more than one, or it's nearly gone after selling some. */}
        {available && (listing.quantity ?? 1) > 1 && (
          <View style={styles.tag}>
            <Text style={styles.tagText}>
              {(listing.quantity ?? 0) <= 3 ? `Only ${listing.quantity} left` : `${listing.quantity} available`}
            </Text>
          </View>
        )}
        {listing.acceptsOffers === false && (
          <View style={styles.tag}>
            <Text style={styles.tagText}>Fixed price</Text>
          </View>
        )}
        {(listing.soldCount ?? 0) > 0 && (
          <View style={styles.tag}>
            <Text style={styles.tagText}>{listing.soldCount} sold</Text>
          </View>
        )}
        <View style={styles.metaItem}>
          <MapPin size={14} color={colors.textMuted} />
          <Text style={styles.metaText} numberOfLines={1}>
            {listing.island?.name ?? location}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <Clock size={14} color={colors.textMuted} />
          <Text style={styles.metaText}>{timeAgo(listing.createdAt, true)}</Text>
        </View>
        {/* How it gets to you: the second question after price for buyers on
            another island, so it sits with the other facts. */}
        {!!deliveryFact && (
          <View style={styles.metaItem}>
            {deliveryFact.pickupOnly ? <Hand size={14} color={colors.textMuted} /> : <Truck size={14} color={colors.textMuted} />}
            <Text style={styles.metaText}>{deliveryFact.text}</Text>
          </View>
        )}
      </View>
      {listing.acceptsCard && available && (
        <Tap style={styles.cardNote} onPress={() => navigation.navigate("AlibePay")} scaleTo={0.97} accessibilityLabel="Alibe Pay available: how it protects you">
          <ShieldCheck size={16} color={colors.success} strokeWidth={2.4} />
          <Text style={styles.cardNoteText}>
            <Text style={{ fontWeight: fontWeight.extrabold }}>Alibe Pay</Text> · get the item or your money back
          </Text>
          <ChevronRight size={15} color={colors.success} style={rtlFlip} />
        </Tap>
      )}
    </>
  );

  // Everything else, most useful first.
  const details = (
    <>
      <View style={styles.sellerCard}>
      <Tap style={styles.sellerRow} onPress={() => navigation.navigate("SellerProfile", { id: listing.seller.id })} scaleTo={0.98}>
        <View style={[styles.avatar, { backgroundColor: listing.seller.avatarColor ?? colors.primary }]}>
          <Text style={styles.avatarText}>{listing.seller.name.charAt(0).toUpperCase()}</Text>
          <AvatarPhoto uri={listing.seller.avatarUrl} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={styles.sellerName}>{isOwner ? "You" : listing.seller.name}</Text>
            <SellerBadgeIcon badge={listing.seller.badge} verified={listing.seller.verified} size={15} />
          </View>
          <TrustBadge userId={listing.seller.id} caution={isOwner ? undefined : "New accounts can be genuine, so take extra care and follow the safe way to pay below."} />
        </View>
        <ChevronRight size={18} color={colors.textMuted} style={[{ marginTop: 12 }, rtlFlip]} />
      </Tap>
      {!isOwner && available && !isDesktopWeb && (listing.seller.whatsapp || listing.seller.viber) && (
        <View style={styles.contactRow}>
          <Text style={styles.contactLabel}>Also on</Text>
          <ContactIconButtons contact={{ ...listing.seller, phone: null }} listingTitle={listing.title} size={40} />
        </View>
      )}
      {!isOwner && available && (
        <Tap
          style={styles.payRule}
          onPress={() => navigation.navigate(listing.acceptsCard ? "AlibePay" : "Safety")}
          scaleTo={0.98}
          accessibilityLabel={listing.acceptsCard ? "How Alibe Pay protects you" : "How Alibe keeps you safe"}
        >
          <ShieldCheck size={18} color={colors.success} style={{ marginTop: 1 }} />
          <Text style={styles.payRuleText}>{payRule}</Text>
          <ChevronRight size={16} color={colors.textMuted} style={[{ marginTop: 2 }, rtlFlip]} />
        </Tap>
      )}
      </View>
      {!isOwner && available && <AwayNotice seller={listing.seller} style={{ marginTop: spacing.sm }} />}


      {isOwner && available && !listing.hiddenAt && (
        <Tap style={styles.boostRow} onPress={() => navigation.navigate("Boost", { id: listing.id })} scaleTo={0.98}>
          <Rocket size={18} color={colors.primaryText} />
          <View style={{ flex: 1 }}>
            <Text style={styles.boostTitle}>Boost this item</Text>
            <Text style={styles.boostText}>Show it first, so more buyers see it.</Text>
          </View>
          <ChevronRight size={16} color={colors.textMuted} style={rtlFlip} />
        </Tap>
      )}

      {(specs.length > 0 || categoryPath.length > 0) && (
        <>
          <Text style={styles.sectionTitle}>{specs.length > 0 ? "Details" : "Category"}</Text>
          {/* Breadcrumb: every level opens its own category; long paths wrap
              instead of being cut off. */}
          {categoryPath.length > 0 && (
            <View style={styles.crumbs} accessibilityRole="header">
              {categoryPath.map((c, i) => {
                const last = i === categoryPath.length - 1;
                return (
                  <React.Fragment key={c.slug}>
                    {i > 0 && <ChevronRight size={14} color={colors.textMuted} style={[styles.crumbSep, rtlFlip]} />}
                    <Tap
                      onPress={() => navigation.navigate("Tabs", { screen: "SearchTab", params: { categorySlug: c.slug } })}
                      hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                      scaleTo={0.96}
                      accessibilityLabel={`See everything in ${c.name}`}
                    >
                      <Text style={[styles.crumb, last && styles.crumbLast]}>{c.name}</Text>
                    </Tap>
                  </React.Fragment>
                );
              })}
            </View>
          )}
          {specs.length > 0 && (
            <View style={styles.specGrid}>
              {specs.map((sp) => (
                <View key={sp.label} style={styles.specTile}>
                  <Text style={styles.specLabel}>{sp.label}</Text>
                  <Text style={styles.specValue} numberOfLines={1}>
                    {sp.value}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      <Text style={styles.sectionTitle}>About this item</Text>
      <Text style={styles.description}>{listing.description}</Text>

      {listing.island?.atoll && (
        <>
          <Text style={styles.sectionTitle}>Where it is and how to get it</Text>
          <ListingLocationCard island={listing.island} deliveryOptions={listing.deliveryOptions} />
        </>
      )}
      {listing.deliveryFee != null && delivers && (
        <Text style={styles.deliveryFee}>{listing.deliveryFee === 0 ? "Free delivery" : `Delivery MVR ${listing.deliveryFee.toLocaleString("en-US")}`}</Text>
      )}
      {!!listing.deliveryNote && <Text style={styles.deliveryNote}>{listing.deliveryNote}</Text>}
    </>
  );

  const primaryAction = isOwner ? (
    <View style={{ gap: spacing.sm }}>
    <View style={{ flexDirection: "row", gap: spacing.sm }}>
      <Tap style={[styles.primaryButton, styles.secondaryButton, { paddingHorizontal: spacing.md }]} onPress={() => navigation.navigate("EditListing", { id: listing.id })} accessibilityLabel="Edit listing">
        <Pencil size={17} color={colors.primaryText} />
        <Text style={[styles.primaryButtonText, { color: colors.primaryText }]}>Edit</Text>
      </Tap>
      <Tap style={[styles.primaryButton, { flex: 1 }, !available && styles.secondaryButton]} onPress={() => toggleStatus()}>
        {!available ? <RotateCcw size={18} color={colors.primaryText} /> : <CheckCircle2 size={18} color="#fff" />}
        <Text style={[styles.primaryButtonText, !available && { color: colors.primaryText }]}>{!available ? "Mark as available" : "Mark as sold"}</Text>
      </Tap>
    </View>
    {/* Repeat sellers: start a new post from this one (photos aside). */}
    <Tap style={styles.copyLink} onPress={() => navigation.navigate("Tabs", { screen: "SellTab", params: { copyFrom: listing.id } })} scaleTo={0.97} accessibilityRole="link">
      <Copy size={15} color={colors.textMuted} />
      <Text style={styles.copyLinkText}>Sell another like this</Text>
    </Tap>
    </View>
  ) : (
    <View style={{ flexDirection: "row", gap: spacing.sm }}>
      {available ? (
        <>
          {/* Chat stays one tap away; Offer when the seller takes offers;
              Buy now is the main action. */}
          <Tap style={[styles.primaryButton, styles.secondaryButton, styles.chatIconButton]} onPress={() => messageSeller()} disabled={startingChat} accessibilityLabel="Chat with the seller">
            {startingChat ? <ActivityIndicator color={colors.primaryText} /> : <MessageCircle size={20} color={colors.primaryText} />}
          </Tap>
          {listing.acceptsOffers !== false && (
            <Tap style={[styles.primaryButton, styles.secondaryButton, { paddingHorizontal: spacing.md }]} onPress={() => (user ? setOfferOpen(true) : openSignIn())}>
              <Tag size={17} color={colors.primaryText} />
              <Text style={[styles.primaryButtonText, { color: colors.primaryText }]}>Offer</Text>
            </Tap>
          )}
          <Tap style={[styles.primaryButton, { flex: 1 }]} onPress={confirmBuyNow}>
            <ShoppingBag size={18} color="#fff" />
            <Text style={styles.primaryButtonText} numberOfLines={1}>Buy now</Text>
          </Tap>
        </>
      ) : (
        <Tap style={[styles.primaryButton, { flex: 1 }, isSold && styles.buttonDisabled]} onPress={() => messageSeller()} disabled={startingChat || isSold}>
          {startingChat ? <ActivityIndicator color="#fff" /> : <MessageCircle size={18} color="#fff" />}
          <Text style={styles.primaryButtonText} numberOfLines={1}>{isSold ? "This item is sold" : "Chat"}</Text>
        </Tap>
      )}
    </View>
  );

  const sellerFirst = listing.seller.name.split(" ")[0];
  const sellerRail = !isOwner && fromSeller.length > 0 && (
    <HomeRail
      title={`More from ${sellerFirst}`}
      data={fromSeller}
      onPressItem={(l) => navigation.push("ProductDetail", { id: l.id })}
      onSeeAll={() => navigation.navigate("SellerProfile", { id: listing.seller.id })}
      horizontalPadding={isDesktopWeb ? 0 : gutter}
      cardWidth={isDesktopWeb ? 190 : 164}
    />
  );
  const similarRail = similar.length > 0 && (
    <HomeRail
      title="Similar items"
      data={similar}
      onPressItem={(l) => navigation.push("ProductDetail", { id: l.id })}
      onSeeAll={() => navigation.navigate("Tabs", { screen: "SearchTab", params: { categorySlug: listing.category.slug } })}
      horizontalPadding={isDesktopWeb ? 0 : gutter}
      cardWidth={isDesktopWeb ? 190 : 164}
    />
  );

  if (isDesktopWeb) {
    return (
      <View style={styles.container}>
        <WebNavBar />
        <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
          <View style={[styles.desktopColumn, { paddingHorizontal: gutter }]}>
            {/* The top bar has the Back button on desktop. */}
            <View style={[styles.desktopLayout, { marginTop: spacing.lg }]}>
              <View style={styles.desktopGallery}>
                <DesktopGallery images={listing.images} />
              </View>
              <View style={styles.desktopInfo}>
                <View style={styles.desktopInfoCard}>
                  {headline}
                  {/* The buy action gets the full width so its label never truncates;
                      save, share, more and the seller's other apps sit in one row below. */}
                  <View style={{ marginTop: spacing.md }}>{primaryAction}</View>
                  <View style={styles.desktopActions}>
                    {favoriteButton}
                    {headerActions}
                    {!isOwner && available && <ContactIconButtons contact={{ ...listing.seller, phone: null }} listingTitle={listing.title} size={44} />}
                  </View>
                  {details}
                </View>
              </View>
            </View>
            {sellerRail && <View style={{ marginTop: spacing.xl }}>{sellerRail}</View>}
            {similarRail && <View style={{ marginTop: sellerRail ? 0 : spacing.xl }}>{similarRail}</View>}
          </View>
        </ScrollView>
        <OfferSheet visible={offerOpen} onClose={() => setOfferOpen(false)} listingPrice={listing.price} title="Make an offer" onSubmit={sendOffer} />
        {shareSheet}
        {buySheet}
      </View>
    );
  }

  const imageSize = Math.min(windowWidth, 640);
  return (
    <View style={styles.container}>
      <ScreenHeader
        floating
        backdrop={scrollY.interpolate({ inputRange: [imageSize - 140, imageSize - 80], outputRange: [0, 1], extrapolate: "clamp" })}
        right={
          <>
            {headerActions}
            {favoriteButton}
          </>
        }
      />
      <Animated.ScrollView
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: spacing.xl }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: Platform.OS !== "web" })}
      >
        <View style={{ alignItems: "center", backgroundColor: colors.skeleton }}>
          <Gallery images={listing.images} width={imageSize} height={imageSize} />
        </View>
        <View style={[styles.body, { paddingHorizontal: gutter }]}>
          {headline}
          {details}
        </View>
        {sellerRail && <View style={{ marginTop: spacing.lg }}>{sellerRail}</View>}
        {similarRail && <View style={{ marginTop: sellerRail ? 0 : spacing.lg }}>{similarRail}</View>}
      </Animated.ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.sm) + spacing.xs, paddingHorizontal: gutter }]}>
        <View style={{ flex: 1 }}>{primaryAction}</View>
      </View>
      <OfferSheet visible={offerOpen} onClose={() => setOfferOpen(false)} listingPrice={listing.price} title="Make an offer" onSubmit={sendOffer} />
      {shareSheet}
      {buySheet}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  desktopColumn: { maxWidth: MAX_CONTENT_WIDTH, width: "100%", alignSelf: "center", paddingTop: spacing.md, paddingBottom: spacing.xl * 2 },
  backLink: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, paddingVertical: spacing.sm, marginBottom: spacing.sm },
  backLinkText: { color: colors.textMuted, fontWeight: fontWeight.semibold, fontSize: fontSize.base },
  desktopLayout: { flexDirection: "row", gap: spacing.xl, alignItems: "flex-start" },
  desktopImageWrap: { borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.skeleton },
  desktopImage: { width: "100%", aspectRatio: 1.15 },
  galleryArrow: { position: "absolute", top: "50%", marginTop: -20, width: 40, height: 40, borderRadius: 20, backgroundColor: colors.floating, alignItems: "center", justifyContent: "center" },
  thumbRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  thumb: { width: 76, height: 76, borderRadius: radius.sm, backgroundColor: colors.skeleton, opacity: 0.55 },
  thumbActive: { opacity: 1, borderWidth: 2, borderColor: colors.primary },
  // The photos stay in view while the (taller) details column scrolls past.
  desktopGallery: { flex: 1, minWidth: 0, ...(Platform.OS === "web" ? ({ position: "sticky", top: spacing.md, alignSelf: "flex-start" } as object) : {}) },
  desktopInfo: { width: 420 },
  crumbs: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", rowGap: 6, marginBottom: spacing.md },
  crumbSep: { marginHorizontal: 4 },
  crumb: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted },
  crumbLast: { color: colors.primaryText, fontWeight: fontWeight.bold },
  specGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  specTile: { flexBasis: "48%", flexGrow: 1, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4, ...cardShadow },
  specLabel: { fontSize: fontSize.caption, color: colors.textMuted, fontWeight: fontWeight.semibold },
  specValue: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text, marginTop: 2 },
  desktopInfoCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg, ...cardShadow },
  desktopActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, alignItems: "center", marginTop: spacing.sm },
  dotsRow: { position: "absolute", bottom: spacing.md, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.6)" },
  dotActive: { backgroundColor: "#fff", width: 18 },
  circleButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.floating,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  body: { paddingTop: spacing.lg },
  priceRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  cardNote: { flexDirection: "row", alignItems: "center", gap: spacing.sm, alignSelf: "flex-start", marginTop: spacing.sm, paddingHorizontal: spacing.sm + 4, paddingVertical: spacing.xs + 2, borderRadius: radius.pill, backgroundColor: `${colors.success}14` },
  cardNoteText: { flexShrink: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.success },
  boostRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, padding: spacing.md, marginTop: spacing.md, borderRadius: radius.lg, backgroundColor: colors.primaryTint },
  boostTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  boostText: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 1 },
  wasPrice: { fontSize: fontSize.md, color: colors.textMuted, textDecorationLine: "line-through" },
  price: { fontFamily: fonts.display, fontSize: fontSize.display, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.5 },
  soldBadge: { paddingHorizontal: spacing.sm + 2, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.danger },
  soldBadgeText: { color: "#fff", fontSize: fontSize.caption, fontWeight: fontWeight.bold },
  title: { fontSize: fontSize.xl, color: colors.text, marginTop: spacing.xs, fontWeight: fontWeight.semibold, lineHeight: fontSize.xl * 1.3 },
  metaRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.md, marginTop: spacing.sm },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { fontSize: fontSize.sm, color: colors.textMuted },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.sm + 4, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  tagText: { fontSize: fontSize.caption, fontWeight: fontWeight.bold, color: colors.text },
  sellerCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    ...cardShadow,
    padding: spacing.md,
    marginTop: spacing.lg,
  },
  contactRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md, paddingLeft: 44 + spacing.sm + 2 },
  contactLabel: { fontSize: fontSize.caption, color: colors.textMuted },
  sellerRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm + 2 },
  // The one "how to pay safely" line, as the seller card's footer.
  payRule: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginTop: spacing.md, paddingTop: spacing.sm + 4, borderTopWidth: 1, borderTopColor: colors.border },
  payRuleText: { flex: 1, fontSize: fontSize.sm, color: colors.text, lineHeight: fontSize.sm * 1.45 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.md },
  sellerName: { fontWeight: fontWeight.bold, color: colors.text, fontSize: fontSize.base },
  sellerMeta: { color: colors.textMuted, fontSize: fontSize.caption, marginTop: 1 },
  sellerLink: { color: colors.primaryText, fontWeight: fontWeight.bold, fontSize: fontSize.sm },
  sectionTitle: { fontWeight: fontWeight.bold, fontSize: fontSize.lg, marginTop: spacing.lg, marginBottom: spacing.sm, color: colors.text },
  deliveryCard: { marginTop: spacing.lg, gap: spacing.sm },
  deliveryTitle: { fontWeight: fontWeight.bold, fontSize: fontSize.lg, color: colors.text },
  deliveryRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  deliveryChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.sm + 4, height: 34, borderRadius: radius.pill, backgroundColor: colors.primaryTint },
  deliveryText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text },
  copyLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 6 },
  copyLinkText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted },
  deliveryFee: { marginTop: spacing.sm, fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.success },
  deliveryNote: { marginTop: spacing.sm, fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.45 },
  description: { color: colors.text, fontSize: fontSize.md, lineHeight: fontSize.md * 1.55 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: spacing.sm + 2,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  primaryButton: {
    flexDirection: "row",
    gap: spacing.xs + 2,
    backgroundColor: colors.primaryFill,
    borderRadius: radius.pill,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  primaryButtonText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.md },
  chatIconButton: { width: 50, paddingHorizontal: 0 },
  secondaryButton: { backgroundColor: colors.primaryTint },
  buttonDisabled: { backgroundColor: colors.textMuted },
}));
