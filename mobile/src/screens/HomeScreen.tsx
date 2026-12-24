import { openSignIn } from "../hooks/useSignInGate";
import Collections from "../components/Collections";
import { ListingImage } from "../components/ListingCard";
import { CATEGORY_PHOTOS } from "../content/photos";
import { HomeSectionKey, normalizeHomeLayout } from "../content/homeLayout";
import { useSite } from "../api/SiteContext";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, ScrollView, RefreshControl, Image, Pressable, Animated } from "react-native";
import { Text } from "../i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { WifiOff, X, PackageOpen, Bell } from "lucide-react-native";
import { api, Category, HomeFeed, Listing } from "../api/client";
import { StaticProductGrid } from "../components/ProductGrid";
import HomeRail from "../components/HomeRail";
import ContentCard from "../components/ContentCard";
import AdBanner from "../components/AdBanner";
import WebNavBar from "../components/WebNavBar";
import CategorySidebar, { SIDEBAR_WIDTH } from "../components/CategorySidebar";
import HomeSearchBar from "../components/HomeSearchBar";
import EmptyState from "../components/EmptyState";
import OrderNudge from "../components/OrderNudge";
import CategoryTile from "../components/CategoryTile";
import SubcategoryCards from "../components/SubcategoryCards";
import { buildCategoryTree } from "../utils/categoryTree";
import { CountBadge } from "../components/Badges";
import { useNotifications } from "../api/NotificationsContext";
import { getRecentlyViewed } from "../utils/recentlyViewed";
import Tap from "../components/Tap";
import { RailSkeleton, Skeleton, SkeletonGroup } from "../components/Skeleton";
import PullRefreshBadge, { usePullRefresh, invisibleRefreshProps } from "../components/PullToRefresh";
import { useAuth } from "../api/AuthContext";
import { useToast } from "../components/Toast";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, tabBarClearance, fontSize, fontWeight, fonts } from "../theme/theme";
import { categoryIcons, AllCategoriesIcon } from "../theme/categoryIcons";
import { useResponsive, MAX_CONTENT_WIDTH } from "../hooks/useResponsive";
import AvatarPhoto from "../components/AvatarPhoto";
import PremiumPromo from "../components/PremiumPromo";
import FirstTimeTip from "../components/FirstTimeTip";
import MascotPeek from "../components/MascotPeek";
import Mascot from "../components/Mascot";
import { FadeIn } from "../components/Motion";
import HomeSignoff from "../components/HomeSignoff";
import { PriceBands, ShopByIsland, Guides, ShopPitch, ConditionBlocks, WaysToShop, PopularCategories, HomeFilter } from "../components/HomeContent";
import { EventCards, SeasonalGreeting, SeasonalMark, SeasonalSky, SiteBanners, useSeasonLook } from "../components/Seasonal";
import { AlibePayLaunchPromo } from "../components/AlibePay";

const SELL_IMAGE = require("../../assets/photos/home-sell.jpg");

export default function HomeScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  // Easter egg: five quick taps on the wordmark and the mascot says hello.
  const [peek, setPeek] = useState(false);
  const wordmarkTaps = useRef<number[]>([]);
  const tapWordmark = () => {
    const now = Date.now();
    wordmarkTaps.current = [...wordmarkTaps.current.filter((t) => now - t < 2000), now];
    if (wordmarkTaps.current.length >= 5) {
      wordmarkTaps.current = [];
      setPeek(true);
    }
  };
  // New items from sellers and stores this person follows.
  const [fromFollowed, setFromFollowed] = useState<Listing[]>([]);
  const site = useSite();
  const seasonLook = useSeasonLook();
  const homeLayout = useMemo(() => normalizeHomeLayout(site.homeLayout), [site.homeLayout]);
  useFocusEffect(
    useCallback(() => {
      if (!user) return setFromFollowed([]);
      api.following(user.id).then((f) => setFromFollowed(f.listings)).catch(() => {});
    }, [user?.id])
  );
  const { isDesktopWeb, width, gutter, contentWidth } = useResponsive();
  const [categories, setCategories] = useState<Category[]>([]);
  // The whole tree too, for a category's subcategory cards.
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const tree = useMemo(() => buildCategoryTree(allCategories), [allCategories]);
  // Built by the server: newest items plus a short row per category. Home never
  // downloads the whole marketplace.
  const [latest, setLatest] = useState<Listing[]>([]);
  const [rails, setRails] = useState<HomeFeed["rails"]>([]);
  const [recentListings, setRecentListings] = useState<Listing[]>([]);
  // Desktop sidebar: one category's first page.
  const [categoryItems, setCategoryItems] = useState<Listing[]>([]);
  const [activeSlug, setActiveSlug] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { scrollY, onScroll } = usePullRefresh();
  const { data: notifications } = useNotifications();
  const [recentIds, setRecentIds] = useState<string[]>([]);

  // Recently viewed, refreshed whenever Home comes back into view.
  useFocusEffect(
    useCallback(() => {
      if (user) getRecentlyViewed(user.id).then((list) => setRecentIds(list.map((l) => l.id)));
    }, [user])
  );

  const loadAll = useCallback(async () => {
    try {
      // Loaded independently: if listings fail, the categories still show.
      const [cats, home] = await Promise.allSettled([api.categories(), api.home()]);
      // Home shows the main categories; their subcategories open from there.
      if (cats.status === "fulfilled") {
        setAllCategories(cats.value);
        setCategories(cats.value.filter((c) => !c.parentId));
      }
      if (home.status === "fulfilled") {
        setLatest(home.value.latest);
        setRails(home.value.rails);
      }
      setFailed(home.status === "rejected");
      if (cats.status === "rejected" || home.status === "rejected") {
        // Content already on screen stays; say so rather than blanking it.
        setLatest((prev) => {
          if (prev.length) toast.error("Couldn't refresh. Showing what we had.");
          return prev;
        });
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const goToProduct = (l: Listing) => navigation.navigate("ProductDetail", { id: l.id });
  const goToSearch = (params: Record<string, string | undefined>) => navigation.navigate("SearchTab", params);
  const seeAllInCategory = (c: Category) => goToSearch({ categorySlug: c.slug, categoryName: c.name });
  const openPriceBand = (n: number) => goToSearch({ maxPrice: String(n), q: "" });
  const openAtoll = (a: { id: string }) => goToSearch({ atollId: a.id, q: "" });
  // Quick-pick blocks: search with just that one filter on.
  const openQuickPick = (f: HomeFilter) => navigation.navigate("SearchTab", { ...f, q: "", categorySlug: undefined, fromHome: Date.now() });
  const openCollection = (c: { categorySlug: string; categoryName: string }) => goToSearch({ categorySlug: c.categorySlug, categoryName: c.categoryName });

  // Categories the person follows lead, in the order the server ranked them.
  const followed = user?.interests ?? [];
  const railsByCategory = followed.length ? [...rails.filter((r) => followed.includes(r.category.slug)), ...rails.filter((r) => !followed.includes(r.category.slug))] : rails;

  // Mobile category grid: 4 square tiles per row, two rows max.
  const categoryTile = Math.floor((width - gutter * 2 - spacing.sm * 3) / 4);
  // Newest photo in each category: sent with the categories, else from its row.
  const categoryPhoto = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) if (c.photo) map.set(c.slug, c.photo);
    for (const r of rails) if (!map.has(r.category.slug) && r.items[0]?.images[0]) map.set(r.category.slug, r.items[0].images[0]);
    return map;
  }, [categories, rails]);
  const hasMoreCategories = categories.length > 8;
  const gridCategories = hasMoreCategories ? categories.slice(0, 7) : categories;

  // Fetch the live listings (current price/status) and drop anything sold or removed.
  useEffect(() => {
    api.listingsByIds(recentIds.slice(0, 12)).then(setRecentListings).catch(() => {});
  }, [recentIds]);
  const recentlyViewed = recentListings.filter((l) => l.status === "ACTIVE");

  useEffect(() => {
    if (!activeSlug) return setCategoryItems([]);
    api
      .listingsPage({ categorySlug: activeSlug, mix: "1" }, 0, 60)
      .then((p) => setCategoryItems(p.items))
      .catch(() => toast.error("Couldn't load this category. Please try again."));
  }, [activeSlug, toast]);
  const filtered = categoryItems;
  const activeCategory = categories.find((c) => c.slug === activeSlug);
  const firstName = user?.name?.split(" ")[0];

  // Full-page error only when nothing at all could load (really offline).
  if (!loading && failed && !latest.length && !categories.length) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {isDesktopWeb && <WebNavBar active="home" />}
        <EmptyState
          icon={WifiOff}
          tone="error"
          title="You're offline"
          message="We couldn't load listings. Check your connection and try again."
          actionLabel="Try again"
          onAction={() => {
            setLoading(true);
            loadAll();
          }}
        />
      </View>
    );
  }

  const noListings = !loading && !latest.length && !rails.length;
  // Desktop banner: the three newest items that have a photo.
  const heroItems = latest.filter((l) => l.images?.[0]).slice(0, 3);
  const totalListings = categories.reduce((n, c) => n + (c.listingCount ?? 0), 0);
  // Categories loaded but listings didn't: say so in the listings area.
  const listingsError = (
    <EmptyState
      icon={WifiOff}
      tone="error"
      compact
      title="Couldn't load listings"
      message="The categories above still work. Try again in a moment."
      actionLabel="Try again"
      onAction={() => {
        setLoading(true);
        loadAll();
      }}
    />
  );
  const emptyMarket = (
    <EmptyState
      icon={PackageOpen}
      mascot="wave"
      title="No listings yet"
      message="Be the first to sell something on Alibe."
      actionLabel="List an item"
      onAction={() => navigation.navigate("SellTab")}
    />
  );

  // Desktop web
  // Home's sections in the order admins set (Admin > Home layout). The same
  // list drives the phone and desktop layouts; each knows its own sizes.
  const renderSections = (desktop: boolean, gridW: number) => {
    const pad = desktop ? 0 : gutter;
    const m = desktop ? {} : { marginHorizontal: gutter };
    // Desktop rows fit a whole number of cards across the column, so the last
    // one isn't cut off at the edge.
    const perRow = Math.max(2, Math.round((gridW + spacing.md) / (180 + spacing.md)));
    const railW = Math.floor((gridW - spacing.md * (perRow - 1)) / perRow);
    const rail = (r: (typeof railsByCategory)[number] | undefined) =>
      r ? (
        <HomeRail
          key={r.category.id}
          title={r.category.name}
          data={r.items}
          onPressItem={goToProduct}
          onSeeAll={() => seeAllInCategory(r.category)}
          horizontalPadding={pad}
          {...(desktop ? { cardWidth: railW } : {})}
        />
      ) : null;
    const spot = railsByCategory[3];
    const section = (key: HomeSectionKey): React.ReactNode => {
      switch (key) {
        case "announcements":
          return (
            <>
              <SiteBanners place="home" style={[m, { marginTop: spacing.md }]} />
              <EventCards style={[m, { marginTop: spacing.md }]} />
            </>
          );
        case "tip":
          return <FirstTimeTip id="home" title="New to Alibe?" text="Find something you like, message the seller, and pay when it's in your hands." topic="start" style={[m, { marginTop: spacing.md }]} />;
        case "followed":
          return fromFollowed.length > 0 ? <HomeRail title="From sellers you follow" data={fromFollowed.slice(0, 12)} onPressItem={goToProduct} horizontalPadding={pad} {...(desktop ? { cardWidth: railW } : {})} /> : null;
        case "recent":
          return recentlyViewed.length >= 2 ? <HomeRail title="Recently viewed" data={recentlyViewed.slice(0, 12)} onPressItem={goToProduct} horizontalPadding={pad} {...(desktop ? { cardWidth: railW } : {})} /> : null;
        case "rail1":
        case "rail2":
        case "rail3":
        case "rail4":
        case "rail5":
        case "rail6":
          return rail(railsByCategory[Number(key.slice(4)) - 1]);
        case "moreRails":
          return <>{railsByCategory.slice(6).map((r) => rail(r))}</>;
        case "ad":
          return <AdBanner horizontalPadding={pad} />;
        case "ways":
          return <WaysToShop pad={pad} onOpen={openQuickPick} grid={desktop} />;
        case "moments":
          return <Collections onOpen={openCollection} horizontalPadding={pad} grid={desktop} />;
        case "priceBands":
          return <PriceBands pad={pad} onOpen={openPriceBand} grid={desktop} />;
        case "islands":
          return <ShopByIsland pad={pad} onOpen={openAtoll} grid={desktop} />;
        case "spotlight":
          return spot ? (
            <ContentCard
              title={spot.category.name}
              subtitle={(() => {
                const n = spot.category.listingCount ?? spot.items.length;
                return n === 1 ? "1 listing across the islands" : `${n.toLocaleString("en-US")} listings across the islands`;
              })()}
              ctaLabel="Explore"
              image={spot.items.find((l) => l.images[0])?.images[0] ?? CATEGORY_PHOTOS[spot.category.slug]}
              onPress={() => seeAllInCategory(spot.category)}
              horizontalPadding={pad}
            />
          ) : null;
        case "popular":
          return <PopularCategories pad={pad} categories={allCategories} tree={tree} onOpen={(c) => seeAllInCategory(c)} grid={desktop} />;
        case "condition":
          return <ConditionBlocks pad={pad} onOpen={openQuickPick} grid={desktop} />;
        case "sellCard":
          return <ContentCard title="Sell it this afternoon" subtitle="Add a photo and a price. Buyers can reach you right away." ctaLabel="Start selling" image={SELL_IMAGE} onPress={() => navigation.navigate("SellTab")} horizontalPadding={pad} />;
        case "fresh":
          return (
            <>
              <Text style={[styles.sectionTitle, { paddingHorizontal: pad, marginTop: spacing.md }]}>Fresh listings</Text>
              <StaticProductGrid data={latest.slice(0, desktop ? 24 : 20)} onPressItem={goToProduct} containerWidth={gridW} horizontalPadding={pad} />
              <Tap style={[styles.moreButton, m]} onPress={() => goToSearch({})}>
                <Text style={styles.moreButtonText}>{totalListings > 0 ? `See all ${totalListings.toLocaleString("en-US")} listings` : "See all listings"}</Text>
              </Tap>
            </>
          );
        case "premium":
          return <PremiumPromo variant="banner" style={[m, { marginVertical: spacing.md }]} />;
        case "shopPitch":
          return <ShopPitch pad={pad} wide={desktop} />;
        case "guides":
          return <Guides pad={pad} {...(desktop ? { cardWidth: 320 } : {})} />;
      }
    };
    // Items come first: the Alibe Pay promo waits until after the first row
    // of items and the "New to Alibe?" tip until after the second, wherever
    // the layout puts them, so Home never opens on a stack of promos.
    const on = homeLayout.filter((s) => s.on && s.key !== "tip");
    const rails = on.filter((s) => s.key.startsWith("rail")).map((s) => s.key);
    const tipOn = homeLayout.some((s) => s.key === "tip" && s.on);
    return on.map((s) => (
      <React.Fragment key={s.key}>
        {section(s.key)}
        {s.key === rails[0] && <AlibePayLaunchPromo style={[m, { marginTop: spacing.md }]} />}
        {tipOn && s.key === (rails[1] ?? rails[0]) && section("tip")}
      </React.Fragment>
    ));
  };

  if (isDesktopWeb) {
    const gridWidth = contentWidth - SIDEBAR_WIDTH - spacing.lg;
    return (
      <View style={styles.container}>
        <WebNavBar active="home" />
        <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
          <View style={[styles.desktopColumn, { paddingHorizontal: gutter }]}>
            {firstName ? (
              // Signed in: a greeting, not a landing page. Items come first.
              <View style={styles.deskGreet}>
                <SeasonalGreeting style={{ marginBottom: spacing.xs }} />
                <Text style={styles.deskGreetTitle}>Welcome back, {firstName}.</Text>
              </View>
            ) : (
            <View style={styles.banner}>
              <SeasonalSky cell={84} seed={11} />
              <View style={styles.bannerText}>
                <SeasonalGreeting style={{ marginBottom: spacing.sm }} />
                <Text style={styles.bannerTitle}>Buy and sell across every atoll.</Text>
                <Text style={styles.bannerSubtitle}>Fresh listings from Malé to Addu, with chat, WhatsApp and Viber built in.</Text>
                {/* One clear way in; Sell is already in the top bar. */}
                <View style={styles.bannerActions}>
                  <Tap style={styles.bannerPrimary} onPress={() => goToSearch({})}>
                    <Text style={styles.bannerPrimaryText}>Browse listings</Text>
                  </Tap>
                </View>
              </View>
              {/* Real things for sale right now: one large photo and two small,
                  each with its price, each opening the item. */}
              {heroItems.length === 3 && (
                <View style={styles.mosaic}>
                  {[heroItems[0], heroItems.slice(1)].map((col, ci) => (
                    <View key={ci} style={[styles.mosaicCol, ci === 0 && { flex: 1.35 }]}>
                      {(Array.isArray(col) ? col : [col]).map((l) => (
                        <Tap key={l.id} style={styles.mosaicTile} onPress={() => goToProduct(l)} scaleTo={0.97} accessibilityLabel={`${l.title}, MVR ${l.price.toLocaleString("en-US")}`}>
                          <ListingImage uri={l.images[0]} style={styles.mosaicPhoto} width={800} />
                          <View style={styles.mosaicPrice}>
                            <Text style={styles.mosaicPriceText}>MVR {l.price.toLocaleString("en-US")}</Text>
                          </View>
                        </Tap>
                      ))}
                    </View>
                  ))}
                </View>
              )}
              {heroItems.length < 3 && (
                // Not enough photos for the mosaic yet: the mascot says hi instead.
                <View style={styles.bannerMascot}>
                  <Mascot pose={new Date().getHours() < 5 ? "sleep" : "wave"} party={seasonLook?.party} size={170} />
                </View>
              )}
            </View>
            )}
            <OrderNudge style={{ marginBottom: spacing.lg }} />

            <View style={{ flexDirection: "row" }}>
              {loading ? (
                <SkeletonGroup>
                  <View style={{ width: SIDEBAR_WIDTH, marginRight: spacing.lg, gap: spacing.sm }}>
                    {Array.from({ length: 9 }).map((_, i) => (
                      <Skeleton key={i} height={36} rounded={radius.sm} />
                    ))}
                  </View>
                </SkeletonGroup>
              ) : (
                <CategorySidebar categories={categories} active={activeSlug} onSelect={setActiveSlug} />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                {activeCategory ? (
                  <>
                    <View style={styles.filterRow}>
                      <Text style={styles.sectionTitle}>{activeCategory.name}</Text>
                      <Tap style={styles.clearFilter} onPress={() => setActiveSlug(undefined)}>
                        <X size={14} color={colors.textMuted} />
                        <Text style={styles.clearFilterText}>Clear</Text>
                      </Tap>
                    </View>
                    <View style={{ marginBottom: spacing.md }}>
                      <SubcategoryCards tree={tree} slug={activeCategory.slug} onPress={(c) => seeAllInCategory(c)} />
                    </View>
                    <StaticProductGrid data={filtered} onPressItem={goToProduct} containerWidth={gridWidth} horizontalPadding={0} />
                  </>
                ) : loading ? (
                  <>
                    <RailSkeleton horizontalPadding={0} cardWidth={180} />
                    <RailSkeleton horizontalPadding={0} cardWidth={180} />
                  </>
                ) : noListings ? (
                  failed ? listingsError : emptyMarket
                ) : (
                  <>
                    {renderSections(true, gridWidth)}
                    <HomeSignoff onSell={() => navigation.navigate("SellTab")} />
                  </>
                )}
              </View>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  // Mobile / native
  return (
    <View style={styles.container}>
      <PullRefreshBadge scrollY={scrollY} refreshing={refreshing} />
      <ScrollView showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadAll();
            }}
            {...invisibleRefreshProps}
          />
        }
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: tabBarClearance }}
      >
        <View style={[styles.hero, { paddingTop: insets.top + spacing.sm, paddingHorizontal: gutter }]}>
          <SeasonalSky seed={9} />
          <View style={styles.heroTopRow}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable onPress={tapWordmark} accessible={false}>
                <Text style={styles.wordmark}>Alibe</Text>
              </Pressable>
              <SeasonalMark size={14} celebrate />
            </View>
            <View style={styles.heroActions}>
            {!user ? (
              <Tap style={styles.signIn} onPress={openSignIn} scaleTo={0.94}>
                <Text style={styles.signInText}>Sign in</Text>
              </Tap>
            ) : (
            <>
            <Tap style={styles.bell} onPress={() => navigation.navigate("Notifications")} scaleTo={0.88} accessibilityLabel={`Notifications${notifications.total ? `, ${notifications.total} new` : ""}`}>
              <Bell size={20} color={colors.text} />
              <CountBadge count={notifications.total} style={styles.bellBadge} />
            </Tap>
            <Tap
              style={[styles.avatar, { backgroundColor: user?.avatarColor ?? colors.primary }]}
              onPress={() => navigation.navigate("ProfileTab")}
              accessibilityLabel="Your profile"
              hitSlop={4}
              scaleTo={0.9}
            >
              <Text style={styles.avatarText}>{(user?.name ?? "?").charAt(0).toUpperCase()}</Text>
              <AvatarPhoto uri={user?.avatarUrl} />
            </Tap>
            </>
            )}
            </View>
          </View>
          <FadeIn>
            <Animated.View
              style={[
                styles.greetRow,
                {
                  // Drifts up and softens as the feed scrolls over it.
                  opacity: scrollY.interpolate({ inputRange: [0, 160], outputRange: [1, 0.35], extrapolate: "clamp" }),
                  transform: [{ translateY: scrollY.interpolate({ inputRange: [-80, 0, 160], outputRange: [10, 0, -26], extrapolate: "clamp" }) }],
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <SeasonalGreeting style={{ marginBottom: spacing.sm + 2 }} />
                <Text style={styles.greetTitle}>{user ? `${daypart()},\n${firstName}.` : "Buy and sell\nacross every island."}</Text>
                <Text style={styles.greetSub}>{user ? (new Date().getHours() < 5 ? "Up late? Here's what's new." : "What are you looking for today?") : "Chat, offer and pay safely."}</Text>
              </View>
              <Animated.View
                style={[
                  styles.greetMascot,
                  {
                    transform: [
                      { rotate: scrollY.interpolate({ inputRange: [-80, 0, 160], outputRange: ["-8deg", "0deg", "10deg"], extrapolate: "clamp" }) },
                      { scale: scrollY.interpolate({ inputRange: [-80, 0], outputRange: [1.12, 1], extrapolate: "clamp" }) },
                    ],
                  },
                ]}
              >
                <Mascot pose={new Date().getHours() < 5 ? "sleep" : "wave"} party={seasonLook?.party} size={78} />
              </Animated.View>
            </Animated.View>
          </FadeIn>
          <HomeSearchBar onSubmit={(q) => goToSearch({ q })} />
          <OrderNudge style={{ marginTop: spacing.md }} />
        </View>

        {/* All categories at a glance, 4 per row, each showing a real photo
            from that category; past 8, the last tile becomes "More". */}
        <View style={[styles.categoryGrid, { paddingHorizontal: gutter }]}>
          {loading
            ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} width={categoryTile} height={categoryTile} rounded={radius.md} />)
            : [
                ...gridCategories.map((c) => ({ key: c.id, name: c.name, slug: c.slug, onPress: () => navigation.navigate("Categories", { slug: c.slug }) })),
                ...(hasMoreCategories ? [{ key: "more", name: "More", slug: "", onPress: () => navigation.navigate("Categories") }] : []),
              ].map((c) => {
                const meta = categoryIcons[c.slug];
                return (
                  <CategoryTile
                    key={c.key}
                    name={c.name}
                    image={categoryPhoto.get(c.slug)}
                    slug={c.slug}
                    Icon={meta?.Icon ?? AllCategoriesIcon}
                    color={meta?.color ?? colors.primary}
                    size={categoryTile}
                    onPress={c.onPress}
                  />
                );
              })}
        </View>

        {loading ? (
          <>
            <RailSkeleton horizontalPadding={gutter} />
            <RailSkeleton horizontalPadding={gutter} />
          </>
        ) : noListings ? (
          failed ? listingsError : emptyMarket
        ) : (
          <>
            {renderSections(false, width)}
            <HomeSignoff onSell={() => navigation.navigate("SellTab")} horizontalPadding={gutter} />
          </>
        )}
      </ScrollView>
      <MascotPeek visible={peek} onDone={() => setPeek(false)} />
    </View>
  );
}

// "Good morning" and friends, by the phone's clock.
function daypart() {
  const h = new Date().getHours();
  return h < 5 ? "Hello, night owl" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const useStyles = makeStyles((colors) => ({
  greetRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.md },
  greetTitle: { fontFamily: fonts.display, fontSize: 30, lineHeight: 33, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.8 },
  greetSub: { fontSize: fontSize.base, color: colors.textMuted, marginTop: 6 },
  greetMascot: { marginBottom: -4, marginRight: -6 },
  signIn: { height: 40, paddingHorizontal: spacing.md + 2, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  signInText: { color: "#fff", fontSize: fontSize.sm, fontWeight: fontWeight.bold },
  container: { flex: 1, backgroundColor: colors.background },
  desktopColumn: { maxWidth: MAX_CONTENT_WIDTH, width: "100%", alignSelf: "center", paddingTop: spacing.lg, paddingBottom: spacing.xl * 2 },
  banner: {
    flexDirection: "row",
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: "hidden",
    marginBottom: spacing.lg,
    minHeight: 260,
  },
  deskGreet: { paddingTop: spacing.sm, paddingBottom: spacing.lg },
  deskGreetTitle: { fontFamily: fonts.display, fontSize: 28, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.6 },
  bannerMascot: { width: "34%", alignItems: "center", justifyContent: "flex-end", paddingBottom: spacing.lg },
  bannerText: { flex: 1, padding: spacing.xl, justifyContent: "center" },
  bannerTitle: { fontFamily: fonts.display, fontSize: 36, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.8, lineHeight: 42, maxWidth: 480 },
  bannerSubtitle: { fontSize: fontSize.md, color: colors.textMuted, marginTop: spacing.sm, maxWidth: 420, lineHeight: fontSize.md * 1.45 },
  bannerActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg },
  bannerPrimary: { backgroundColor: colors.primaryFill, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 4 },
  bannerPrimaryText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.base },
  mosaic: { width: "44%", minHeight: 280, flexDirection: "row", gap: spacing.sm, padding: spacing.sm + 4, paddingLeft: 0 },
  mosaicCol: { flex: 1, gap: spacing.sm },
  mosaicTile: { flex: 1, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.background },
  mosaicPhoto: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, width: "100%", height: "100%" },
  mosaicPrice: { position: "absolute", left: spacing.sm, bottom: spacing.sm, paddingHorizontal: spacing.sm + 2, height: 28, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.94)", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.12)" } as any,
  mosaicPriceText: { fontFamily: fonts.display, fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: "#1A1A1A", fontVariant: ["tabular-nums"] },
  hero: { paddingBottom: spacing.md },
  heroActions: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  bell: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  bellBadge: { position: "absolute", top: -4, right: -4 },
  heroTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  wordmark: { fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.primary, letterSpacing: -0.5 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.base },
  greeting: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.text, marginBottom: spacing.md, letterSpacing: -0.3 },
  categoryGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingBottom: spacing.sm },
  sectionTitle: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text, marginBottom: spacing.sm + 2 },
  filterRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  clearFilter: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 6, paddingHorizontal: spacing.sm + 2, borderRadius: radius.pill, backgroundColor: colors.card },
  clearFilterText: { color: colors.textMuted, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  moreButton: { alignItems: "center", paddingVertical: spacing.md, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, marginTop: spacing.sm },
  moreButtonText: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.base },
}));
