import FollowButton from "../components/FollowButton";
import React, { useCallback, useEffect, useState } from "react";
import { View, ActivityIndicator, RefreshControl } from "react-native";
import { Text } from "../i18n/Text";
import { Image } from "expo-image";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Store as StoreIcon, Share2, Calendar, MapPin, Pencil, Package } from "lucide-react-native";
import { api, errorMessage, mediaUrl, thumbUrl, StorePage } from "../api/client";
import { useAuth } from "../api/AuthContext";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import ProductGrid from "../components/ProductGrid";
import EmptyState from "../components/EmptyState";
import Doodles from "../components/Doodles";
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
export default function StoreScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const { isDesktopWeb, gutter } = useResponsive();
  const [page, setPage] = useState<StorePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const slug: string = route.params?.slug;

  const load = useCallback(async () => {
    try {
      setPage(await api.storePage(slug));
      setError(null);
    } catch (e) {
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
  const longAbout = !isDesktopWeb && (page?.store.about?.length ?? 0) > 160;

  const header = page ? (
    <View style={[styles.header, { paddingHorizontal: gutter }]}>
      <View style={[styles.banner, isDesktopWeb && styles.bannerWide]}>
        {page.store.bannerUrl ? (
          <Image source={{ uri: mediaUrl(page.store.bannerUrl) }} style={fill} contentFit="cover" />
        ) : (
          <View style={[fill, { backgroundColor: colors.primaryTint }]}>
            <Doodles color={colors.primaryText} opacity={0.12} cell={60} seed={11} />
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
          {!!page.store.address && (
            <View style={styles.metaItem}>
              <MapPin size={13} color={colors.textMuted} />
              <Text style={styles.meta}>{page.store.address}</Text>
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
      {mine && contact && !hasContactOptions(contact) && (
        <Tap style={styles.ownerNote} onPress={() => navigation.navigate("EditStore")} scaleTo={0.98}>
          <Text style={styles.ownerNoteText}>Add the store's phone or WhatsApp so customers can reach you without seeing your personal profile.</Text>
          <Text style={styles.more}>Add numbers</Text>
        </Tap>
      )}

      <View style={styles.sectionRow}>
        <Text style={styles.section}>Everything for sale</Text>
        <Text style={styles.sectionCount}>{page.listingCount}</Text>
      </View>
    </View>
  ) : null;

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
        <ActivityIndicator color={colors.primaryText} style={{ marginTop: spacing.xl }} />
      ) : error ? (
        <EmptyState mascot="sleep" icon={StoreIcon} title="This store isn't open" message={error} />
      ) : (
        <ProductGrid
          data={page!.listings}
          onPressItem={(l) => navigation.push("ProductDetail", { id: l.id })}
          ListHeaderComponent={header}
          horizontalPadding={gutter}
          ListEmptyComponent={<EmptyState mascot="bag" icon={StoreIcon} title="Nothing for sale right now" message={mine ? "Post an item as your store and it shows up here." : "Check back soon, or follow the store to hear about new items."} />}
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
  sectionCount: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.textMuted },
}));
