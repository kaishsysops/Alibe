import FollowButton from "../components/FollowButton";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, RefreshControl, ScrollView, Linking } from "react-native";
import { TextInput } from "../i18n/Text";
import ListingCard from "../components/ListingCard";
import { openState } from "../utils/storeHours";
import { Text } from "../i18n/Text";
import { Image } from "expo-image";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Store as StoreIcon, Share2, Calendar, MapPin, Pencil, Package, Search, X, Navigation, Globe } from "lucide-react-native";
import { useToast } from "../components/Toast";
import { FacebookIcon, InstagramIcon, TikTokIcon } from "../components/BrandIcons";
import { directionsUrl, socialLabel, socialUrl, SocialKey } from "../utils/storeLinks";
import { api, errorMessage, isNetworkError, mediaUrl, thumbUrl, StorePage } from "../api/client";
import { RailSkeleton, Skeleton, SkeletonGroup } from "../components/Skeleton";
import { useAuth } from "../api/AuthContext";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import ProductGrid from "../components/ProductGrid";
import EmptyState from "../components/EmptyState";
import { SellerBadgePill, RatingSummary } from "../components/Badges";
import { ContactCard, hasContactOptions } from "../components/ContactButtons";
import Tap from "../components/Tap";
import ShareSheet from "../components/ShareSheet";
import { storePayload } from "../utils/share";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, fonts } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";

const fill = { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };

// alibe.online/store/:slug: an approved store with a live Store plan. It
// reads like the shop's own page: banner, logo and name, what it's about,
// the store's own numbers (never the owner's), then everything for sale.
const SOCIAL_ICONS: Record<SocialKey, React.ComponentType<{ size?: number; color?: string }>> = { instagram: InstagramIcon, tiktok: TikTokIcon, facebook: FacebookIcon, website: Globe };
const SOCIAL_NAMES: Record<SocialKey, string> = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", website: "Website" };

export default function StoreScreen() {
  const toast = useToast();
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const { isDesktopWeb, gutter } = useResponsive();
  const [page, setPage] = useState<StorePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  // No connection is not "this store isn't open": offer to try again.
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const slug: string = route.params?.slug;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPage(await api.storePage(slug));
      setError(null);
      setOffline(false);
    } catch (e) {
      setOffline(isNetworkError(e));
      setError(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }, [slug]);
  useEffect(() => {
    load();
  }, [load]);

  const mine = !!page && user?.id === page.owner.id;
  const since = page ? new Date(page.store.since).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "";
  const contact = page?.store.contact;
  // Phones fold a long About to three lines; wide screens have room for it all.
  const hours = openState(page?.store.hours);
  const socials = (["instagram", "tiktok", "facebook", "website"] as SocialKey[]).flatMap((k) => (page?.store.social?.[k] ? [[k, page.store.social[k]!] as [SocialKey, string]] : []));
  // The owner's picks lead; the grid below holds everything else.
  const pinned = useMemo(() => (page ? page.pinnedIds.map((id) => page.listings.find((l) => l.id === id)).filter((l): l is NonNullable<typeof l> => !!l) : []), [page]);
  // Categories in this store, most items first (chips only when there's a choice).
  const categories = useMemo(() => {
    const counts = new Map<string, { name: string; n: number }>();
    for (const l of page?.listings ?? []) {
      const c = l.category;
      if (!c) continue;
      counts.set(c.id, { name: c.name, n: (counts.get(c.id)?.n ?? 0) + 1 });
    }
    return [...counts.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [page]);
  const filtering = !!query.trim() || !!category;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (page?.listings ?? []).filter(
      (l) => (filtering || !page!.pinnedIds.includes(l.id)) && (!category || l.category?.id === category) && (!q || l.title.toLowerCase().includes(q) || l.description?.toLowerCase().includes(q))
    );
  }, [page, query, category, filtering]);
  const longAbout = !isDesktopWeb && (page?.store.about?.length ?? 0) > 160;

  const header = page ? (
    <View style={[styles.header, { paddingHorizontal: gutter }]}>
      <View style={[styles.banner, isDesktopWeb && styles.bannerWide]}>
        {page.store.bannerUrl ? (
          <Image source={{ uri: mediaUrl(page.store.bannerUrl) }} style={fill} contentFit="cover" />
        ) : (
          <View style={[fill, { backgroundColor: colors.primaryTint }]}>
          </View>
        )}
      </View>

      <View style={[styles.identity, isDesktopWeb && styles.identityWide]}>
        <View style={styles.logo}>
          {page.store.logoUrl ? <Image source={{ uri: thumbUrl(page.store.logoUrl, 200) }} style={fill} contentFit="cover" /> : <StoreIcon size={32} color={colors.primaryText} />}
        </View>
        <View style={[styles.identityText, isDesktopWeb && { paddingTop: 52 }]}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{page.store.name}</Text>
            <SellerBadgePill badge={page.owner.badge ?? "STORE"} verified={page.owner.verified} />
          </View>
          <View style={styles.metaRow}>
            <RatingSummary rating={page.owner.rating} />
            <View style={styles.metaItem}>
              <Package size={13} color={colors.textMuted} />
              <Text style={styles.meta}>
                {page.listingCount} {page.listingCount === 1 ? "item" : "items"}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Calendar size={13} color={colors.textMuted} />
              <Text style={styles.meta}>Since {since}</Text>
            </View>
          </View>
          {!!page.store.address &&
            (page.store.location ? (
              <Tap style={styles.metaItem} onPress={openDirections} scaleTo={0.97} accessibilityLabel={`Directions to ${page.store.address}`}>
                <MapPin size={13} color={colors.primaryText} />
                <Text style={[styles.meta, styles.metaLink]}>{page.store.address}</Text>
              </Tap>
            ) : (
              <View style={styles.metaItem}>
                <MapPin size={13} color={colors.textMuted} />
                <Text style={styles.meta}>{page.store.address}</Text>
              </View>
            ))}
          {!!hours && (
            <View style={styles.metaItem}>
              <View style={[styles.openDot, { backgroundColor: hours.open ? colors.success : colors.textMuted }]} />
              <Text style={[styles.meta, hours.open && { color: colors.success, fontWeight: fontWeight.bold }]}>{hours.label}</Text>
            </View>
          )}
        </View>
        {isDesktopWeb && <View style={styles.actionsWide}>{actions()}</View>}
      </View>

      {/* Phones: actions, then what the store is about, then how to reach it.
          Wide screens: about and contact side by side. */}
      {!isDesktopWeb && <View style={styles.actions}>{actions()}</View>}
      <View style={isDesktopWeb ? styles.infoWide : styles.info}>
      {!!page.store.about && (
        <View style={[styles.about, isDesktopWeb && { flex: 1 }]}>
          <Text style={styles.aboutText} numberOfLines={aboutOpen || !longAbout ? undefined : 3}>
            {page.store.about}
          </Text>
          {longAbout && (
            <Tap onPress={() => setAboutOpen((v) => !v)} scaleTo={0.96} accessibilityLabel={aboutOpen ? "Show less" : "Read more about the store"}>
              <Text style={styles.more}>{aboutOpen ? "Show less" : "Read more"}</Text>
            </Tap>
          )}
        </View>
      )}

      {!mine && contact && hasContactOptions(contact) ? (
        <View style={isDesktopWeb ? styles.contactWide : undefined}>
          <ContactCard contact={contact} heading="Contact the store" greeting={`Hi ${page.store.name}! I found your store on Alibe.`} />
        </View>
      ) : null}
      </View>
      {socials.length > 0 && (
        <View style={styles.socialRow}>
          {socials.map(([key, value]) => {
            const Icon = SOCIAL_ICONS[key];
            return (
              <Tap key={key} style={styles.socialChip} onPress={() => Linking.openURL(socialUrl(key, value)).catch(() => {})} scaleTo={0.96} accessibilityRole="link" accessibilityLabel={`${SOCIAL_NAMES[key]}: ${socialLabel(key, value)}`}>
                <Icon size={16} color={key === "tiktok" || key === "website" ? colors.text : undefined} />
                <Text style={styles.socialText} numberOfLines={1}>
                  {socialLabel(key, value)}
                </Text>
              </Tap>
            );
          })}
        </View>
      )}
      {mine && contact && !hasContactOptions(contact) && (
        <Tap style={styles.ownerNote} onPress={() => navigation.navigate("EditStore")} scaleTo={0.98}>
          <Text style={styles.ownerNoteText}>Add the store's phone or WhatsApp so customers can reach you without seeing your personal profile.</Text>
          <Text style={styles.more}>Add numbers</Text>
        </Tap>
      )}

      {pinned.length > 0 && !filtering && (
        <View style={{ gap: spacing.sm }}>
          <Text style={styles.section}>Store picks</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={!isDesktopWeb ? { marginHorizontal: -gutter } : undefined} contentContainerStyle={{ gap: spacing.md, paddingHorizontal: isDesktopWeb ? 0 : gutter }}>
            {pinned.map((l) => (
              <ListingCard key={l.id} listing={l} width={isDesktopWeb ? 220 : 168} onPress={() => navigation.push("ProductDetail", { id: l.id })} />
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.sectionRow}>
        <Text style={styles.section}>{filtering ? "Results" : pinned.length ? "Everything else" : "Everything for sale"}</Text>
        <Text style={styles.sectionCount}>{filtering ? shown.length : page.listingCount}</Text>
      </View>
      {page.listings.length > 6 && (
        <View style={[styles.searchBox, isDesktopWeb && { maxWidth: 420 }]}>
          <Search size={17} color={colors.textMuted} />
          <TextInput style={styles.searchInput} value={query} onChangeText={setQuery} placeholder={`Search ${page.store.name}`} placeholderTextColor={colors.textMuted} returnKeyType="search" accessibilityLabel={`Search ${page.store.name}`} />
          {!!query && (
            <Tap onPress={() => setQuery("")} scaleTo={0.9} accessibilityLabel="Clear search">
              <X size={16} color={colors.textMuted} />
            </Tap>
          )}
        </View>
      )}
      {categories.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={!isDesktopWeb ? { marginHorizontal: -gutter } : undefined} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: isDesktopWeb ? 0 : gutter }}>
          {[[null, { name: "All", n: page.listings.length }] as const, ...categories].map(([id, c]) => {
            const on = category === id;
            return (
              <Tap key={id ?? "all"} style={[styles.chip, on && styles.chipOn]} onPress={() => setCategory(id)} scaleTo={0.95} accessibilityState={{ selected: on }}>
                <Text style={[styles.chipText, on && styles.chipTextOn]}>
                  {c.name} <Text style={styles.chipCount}>{c.n}</Text>
                </Text>
              </Tap>
            );
          })}
        </ScrollView>
      )}
    </View>
  ) : null;

  function openDirections() {
    if (page?.store.location) Linking.openURL(directionsUrl(page.store.location)).catch(() => toast.error("Couldn't open maps. Please try again."));
  }

  function actions() {
    if (!page) return null;
    return (
      <>
        {mine ? (
          <Tap style={styles.edit} onPress={() => navigation.navigate("EditStore")} scaleTo={0.97}>
            <Pencil size={16} color={colors.primaryText} />
            <Text style={styles.editText}>Edit store</Text>
          </Tap>
        ) : (
          <View style={{ flex: isDesktopWeb ? undefined : 1 }}>
            <FollowButton sellerId={page.owner.id} name={page.store.name} />
          </View>
        )}
        {!!page.store.location && (
          <Tap style={styles.directions} onPress={openDirections} scaleTo={0.97} accessibilityLabel="Directions to the store">
            <Navigation size={16} color={colors.text} />
            <Text style={styles.directionsText}>Directions</Text>
          </Tap>
        )}
        <Tap style={styles.secondary} onPress={() => setShareOpen(true)} scaleTo={0.95} accessibilityLabel="Share this store">
          <Share2 size={18} color={colors.text} />
        </Tap>
      </>
    );
  }

  return (
    <View style={styles.container}>
      {isDesktopWeb ? <WebNavBar /> : <ScreenHeader title={page?.store.name ?? "Store"} />}
      {!page && !error ? (
        <View style={{ padding: gutter, gap: spacing.md }}>
          <SkeletonGroup>
            <Skeleton height={140} rounded={radius.lg} />
            <Skeleton height={20} width="55%" />
            <Skeleton height={14} width="80%" />
          </SkeletonGroup>
          <RailSkeleton horizontalPadding={0} />
        </View>
      ) : error && offline && !page ? (
        <EmptyState tone="error" title="Can't load this store" message="Check your connection and try again." actionLabel="Try again" onAction={load} />
      ) : error ? (
        <EmptyState mascot="sleep" icon={StoreIcon} title="This store isn't open" message={error} />
      ) : (
        <ProductGrid
          data={shown}
          onPressItem={(l) => navigation.push("ProductDetail", { id: l.id })}
          ListHeaderComponent={header}
          horizontalPadding={gutter}
          ListEmptyComponent={filtering ? <EmptyState mascot="search" icon={Search} title="Nothing matches" message="Try another word or category." actionLabel="Show everything" onAction={() => (setQuery(""), setCategory(null))} /> : pinned.length ? undefined : <EmptyState mascot="bag" icon={StoreIcon} title="Nothing for sale right now" message={mine ? "Post an item as your store and it shows up here." : "Check back soon, or follow the store to hear about new items."} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => (setRefreshing(true), load())} tintColor={colors.primary} />}
        />
      )}
      <ShareSheet visible={shareOpen} onClose={() => setShareOpen(false)} payload={page ? storePayload({ name: page.store.name, slug }) : null} title="Share this store" />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: { paddingBottom: spacing.sm, gap: spacing.md },
  banner: { aspectRatio: 3, borderRadius: radius.lg, overflow: "hidden", marginTop: spacing.sm, backgroundColor: colors.primaryTint },
  bannerWide: { aspectRatio: undefined, height: 220 },
  identity: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, marginTop: -60, paddingHorizontal: spacing.sm },
  identityWide: { marginTop: -64, paddingHorizontal: spacing.lg },
  logo: { width: 96, height: 96, borderRadius: 26, backgroundColor: colors.card, borderWidth: 4, borderColor: colors.background, alignItems: "center", justifyContent: "center", overflow: "hidden", ...cardShadow },
  identityText: { flex: 1, minWidth: 0, gap: 6, paddingTop: 64 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  name: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, flexShrink: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", columnGap: spacing.md, rowGap: 4, flexWrap: "wrap" },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  meta: { fontSize: fontSize.sm, color: colors.textMuted },
  about: { gap: 4, paddingHorizontal: spacing.xs, maxWidth: 680 },
  info: { gap: spacing.md },
  infoWide: { flexDirection: "row", alignItems: "flex-start", gap: spacing.xl, paddingHorizontal: spacing.md },
  contactWide: { width: 380 },
  aboutText: { fontSize: fontSize.base, color: colors.text, lineHeight: 21 },
  more: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primaryText },
  actions: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  actionsWide: { flexDirection: "row", gap: spacing.sm, alignItems: "center", paddingTop: 72 },
  edit: { flex: 1, flexDirection: "row", gap: spacing.sm, height: 44, paddingHorizontal: spacing.md + 4, borderRadius: radius.pill, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
  editText: { color: colors.primaryText, fontWeight: fontWeight.bold, fontSize: fontSize.base },
  secondary: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  ownerNote: { gap: 4, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.primaryTint },
  ownerNoteText: { fontSize: fontSize.sm, color: colors.text, lineHeight: 19 },
  sectionRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm, marginTop: spacing.sm },
  section: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  metaLink: { color: colors.primaryText, fontWeight: fontWeight.semibold, textDecorationLine: "underline" },
  directions: { flexDirection: "row", gap: 6, height: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  directionsText: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.base },
  socialRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  socialChip: { flexDirection: "row", alignItems: "center", gap: 7, height: 38, maxWidth: 260, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  socialText: { flexShrink: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text },
  openDot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 2.5 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 46, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, height: "100%", fontSize: fontSize.base, color: colors.text, outlineStyle: "none" as any },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: "center", backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  chipTextOn: { color: colors.inverseText },
  chipCount: { fontWeight: fontWeight.semibold, opacity: 0.6 },
  sectionCount: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textMuted },
}));
