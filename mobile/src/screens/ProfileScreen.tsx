import React, { useCallback, useState } from "react";
import { useLanguage } from "../i18n/LanguageContext";
import { View, ScrollView, ActivityIndicator, Linking } from "react-native";
import { Text } from "../i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Smartphone, LogOut, Archive, Heart, Phone, Mail, Palette, HelpCircle, Info, ChevronRight, Pencil, Trash2, MessageSquareText, Package, ShieldCheck, BellRing, Bell, Ban, SunMoon, Flag, Store, Megaphone, Wallet, Landmark, Users, Scale, Activity, UserCog, FolderTree, FileText, Languages, ShoppingBasket as StoreFront } from "lucide-react-native";
import { api, errorMessage } from "../api/client";
import { useAuth } from "../api/AuthContext";
import { useFavorites } from "../api/FavoritesContext";
import { useAppAlert } from "../components/AppAlertProvider";
import { useToast } from "../components/Toast";
import { Skeleton } from "../components/Skeleton";
import WebNavBar from "../components/WebNavBar";
import Tap from "../components/Tap";
import { FadeIn } from "../components/Motion";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, tabBarClearance, cardShadow, fontSize, fontWeight, controlHeight, contentWidth, fonts } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { formatPhone } from "../utils/phone";
import { WhatsAppIcon, ViberIcon } from "../components/BrandIcons";
import AvatarPhoto from "../components/AvatarPhoto";
import { useAuthMethods } from "../hooks/useAuthMethods";
import PremiumPromo from "../components/PremiumPromo";
import Constants from "expo-constants";
import { canInstallWebApp, openInstallPrompt } from "../components/InstallPrompt";
import { rtlFlip } from "../utils/rtl";

export default function ProfileScreen() {
  const { phone: phoneSignIn } = useAuthMethods();
  const styles = useStyles();
  const { colors, mode } = useTheme();
  const { lang, available: langAvailable } = useLanguage();
  const { user, signOut, deleteAccount } = useAuth();
  const { favoriteIds } = useFavorites();
  const navigation = useNavigation<any>();
  const showAlert = useAppAlert();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { isDesktopWeb, gutter } = useResponsive();
  const [counts, setCounts] = useState<{ active: number; sold: number } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      api
        .myListings(user.id)
        .then((listings) =>
          setCounts({ active: listings.filter((l) => l.status === "ACTIVE").length, sold: listings.filter((l) => l.status === "SOLD").length })
        )
        .catch(() => {});
    }, [user])
  );

  const [runDelete, deleting] = useSingleFlight(async () => {
    try {
      await deleteAccount();
      toast.success("Your account and listings have been deleted.");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't delete your account. Please try again."));
    }
  });

  const confirmSignOut = () =>
    showAlert({
      title: "Sign out?",
      message: "Your listings and chats stay safe. Sign back in with the same number anytime.",
      kind: "info",
      buttons: [{ text: "Cancel", style: "cancel" }, { text: "Sign out", onPress: signOut }],
    });

  const confirmDelete = () =>
    showAlert({
      title: "Delete your account?",
      message: "This permanently removes your profile, all your listings, saved items and chats. It can't be undone.",
      kind: "error",
      buttons: [{ text: "Keep account", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => runDelete() }],
    });

  const memberSince = user?.createdAt ? new Date(user.createdAt).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : null;
  const contactSummary = (
    <View style={styles.contactIcons}>
      <WhatsAppIcon size={16} color={user?.whatsappEnabled ? undefined : colors.border} />
      <ViberIcon size={16} color={user?.viberEnabled ? undefined : colors.border} />
    </View>
  );

  // Grouped by what people come here to do, each with a heading.
  const groups: Array<{ title: string; items: Array<{ icon: any; label: string; value?: React.ReactNode; onPress: () => void }> }> = [
    {
      title: "Buying",
      items: [
        { icon: Package, label: "My orders", onPress: () => navigation.navigate("Orders") },
        { icon: Heart, label: "Saved items", value: String(favoriteIds.size), onPress: () => navigation.navigate("Favorites") },
        { icon: BellRing, label: "Search alerts", onPress: () => navigation.navigate("SavedSearches") },
        { icon: Bell, label: "Notifications", onPress: () => navigation.navigate("Notifications") },
      ],
    },
    {
      title: "Selling",
      items: [
        { icon: Archive, label: "My listings", value: counts ? String(counts.active) : undefined, onPress: () => navigation.navigate("MyListings") },
        {
          icon: Store,
          label: "Seller account",
          value: user?.sellerKind === "STORE" ? "Store" : user?.verificationStatus === "VERIFIED" ? "Verified" : "Get verified",
          onPress: () => navigation.navigate("SellerAccount"),
        },
        ...(user?.sellerKind === "STORE"
          ? [{ icon: StoreFront, label: "Edit store", value: "Logo, banner, numbers", onPress: () => navigation.navigate("EditStore") }]
          : [{ icon: StoreFront, label: "Open a shop", value: "For businesses", onPress: () => navigation.navigate("StoreApply") }]),
        { icon: Megaphone, label: "Advertise on Alibe", onPress: () => navigation.navigate("BuyAd") },
        { icon: Wallet, label: "Boosts, ads and plans", onPress: () => navigation.navigate("Purchases") },
      ],
    },
    {
      title: "Account",
      items: [
        ...(phoneSignIn ? [{ icon: Phone, label: "Phone number", value: formatPhone(user?.phone) || "Add", onPress: () => navigation.navigate("ChangePhone") }] : []),
        { icon: Mail, label: "Email", value: user?.email || "Add", onPress: () => navigation.navigate("ChangeEmail") },
        { icon: MessageSquareText, label: "WhatsApp and Viber", value: contactSummary, onPress: () => navigation.navigate("EditProfile", { section: "contact" }) },
        ...(langAvailable ? [{ icon: Languages, label: "Language", value: lang === "dv" ? "ދިވެހި" : "English", onPress: () => navigation.navigate("Appearance") }] : []),
        { icon: Palette, label: "App colour", value: <View style={[styles.colorDot, { backgroundColor: colors.primary }]} />, onPress: () => navigation.navigate("Appearance") },
        { icon: SunMoon, label: "Light or dark", value: mode === "system" ? "Automatic" : mode === "dark" ? "Dark" : "Light", onPress: () => navigation.navigate("Appearance") },
        { icon: Ban, label: "Blocked people", onPress: () => navigation.navigate("BlockedUsers") },
      ],
    },
    {
      title: "Help",
      items: [
        // Phone browsers: put the web app on the home screen until the store apps are out.
        ...(canInstallWebApp() ? [{ icon: Smartphone, label: "Add Alibe to your home screen", onPress: openInstallPrompt }] : []),
        { icon: HelpCircle, label: "Help centre", onPress: () => navigation.navigate("Help") },
        { icon: ShieldCheck, label: "How Alibe keeps you safe", onPress: () => navigation.navigate("Safety") },
        { icon: Activity, label: "System status", onPress: () => navigation.navigate("Status") },
        { icon: FileText, label: "Privacy policy", onPress: () => navigation.navigate("Privacy") },
        { icon: FileText, label: "Terms of use", onPress: () => navigation.navigate("Terms") },
        { icon: Info, label: "About Alibe", onPress: () => toast.info(`Alibe ${Constants.expoConfig?.version ?? ""}. A marketplace for every island in the Maldives.`) },
      ],
    },
  ];

  const content = (
    <View style={{ width: "100%", maxWidth: contentWidth.form, alignSelf: "center" }}>
      <View style={styles.headerCard}>
        <View style={[styles.avatar, { backgroundColor: user?.avatarColor ?? colors.primary }]}>
          <Text style={styles.avatarText}>{(user?.name ?? "?").charAt(0).toUpperCase()}</Text>
          <AvatarPhoto uri={user?.avatarUrl} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.name} numberOfLines={1}>
            {user?.name}
          </Text>
          <Text style={styles.subline} numberOfLines={1}>
            {user?.username ? `@${user.username}  ·  ` : ""}
            {memberSince ? `Since ${memberSince}` : ""}
          </Text>
        </View>
        <Tap style={styles.editButton} onPress={() => navigation.navigate("EditProfile")} scaleTo={0.9} accessibilityLabel="Edit profile">
          <Pencil size={15} color={colors.primaryText} />
          <Text style={styles.editText}>Edit</Text>
        </Tap>
      </View>

      <View style={styles.statsRow}>
        {[
          { label: "Active", value: counts?.active },
          { label: "Sold", value: counts?.sold },
          { label: "Saved", value: favoriteIds.size },
        ].map((s, i) => (
          <View key={s.label} style={[styles.statTile, i > 0 && styles.statTileBorder]}>
            {s.value === undefined ? <Skeleton width={28} height={22} /> : <Text style={styles.statValue}>{s.value}</Text>}
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      {groups.map(({ title, items }, gi) => (
        <FadeIn key={title} delay={80 + gi * 70}>
        <Text style={styles.groupTitle}>{title}</Text>
        <View style={styles.menuCard}>
          {items.map((item, i) => (
            <React.Fragment key={item.label}>
            {/* Inset divider that starts at the label, iOS-settings style. */}
            {i > 0 && <View style={styles.menuDivider} />}
            <Tap style={styles.menuRow} onPress={item.onPress} scaleTo={0.98}>
              <View style={styles.menuIcon}>
                <item.icon size={18} color={colors.text} />
              </View>
              <Text style={styles.menuLabel}>{item.label}</Text>
              {typeof item.value === "string" ? <Text style={styles.menuValue}>{item.value}</Text> : item.value}
              <ChevronRight size={16} color={colors.textMuted} style={rtlFlip} />
            </Tap>
            </React.Fragment>
          ))}
        </View>
        {/* The Premium pitch belongs with selling, and only for people who sell. */}
        {title === "Selling" && !!counts && counts.active + counts.sold > 0 && <PremiumPromo style={{ marginTop: spacing.md }} />}
        </FadeIn>
      ))}

      <Tap style={styles.signOutButton} onPress={confirmSignOut}>
        <LogOut size={17} color={colors.text} />
        <Text style={styles.signOutText}>Sign out</Text>
      </Tap>
      <Tap style={styles.deleteButton} onPress={confirmDelete} disabled={deleting}>
        {deleting ? <ActivityIndicator color={colors.danger} /> : <Trash2 size={16} color={colors.danger} />}
        <Text style={styles.deleteText}>Delete account</Text>
      </Tap>
    </View>
  );

  if (isDesktopWeb) {
    return (
      <View style={styles.container}>
        <WebNavBar active="profile" />
        <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: spacing.xl }}>{content}</ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: spacing.md, paddingBottom: tabBarClearance }}>{content}</ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  headerCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.scheme === "dark" ? colors.card : colors.primaryTint, borderRadius: radius.lg, padding: spacing.md, ...cardShadow , overflow: "hidden"},
  avatar: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, borderColor: colors.card, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontWeight: fontWeight.extrabold, fontSize: fontSize.xxl },
  name: { fontFamily: fonts.display, fontSize: fontSize.xl + 2, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.3 },
  subline: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2 },
  editButton: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.sm + 4, height: 36, borderRadius: radius.pill, backgroundColor: colors.scheme === "dark" ? colors.primaryTint : colors.card },
  editText: { color: colors.primaryText, fontWeight: fontWeight.bold, fontSize: fontSize.sm },
  statsRow: { flexDirection: "row", backgroundColor: colors.card, borderRadius: radius.lg, ...cardShadow, marginTop: spacing.md, paddingVertical: spacing.md },
  statTile: { flex: 1, alignItems: "center", gap: 4 },
  statTileBorder: { borderLeftWidth: 1, borderLeftColor: colors.border },
  statValue: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text },
  statLabel: { fontSize: fontSize.caption, color: colors.textMuted },
  menuCard: { backgroundColor: colors.card, borderRadius: radius.lg, ...cardShadow, overflow: "hidden" },
  groupTitle: { fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm, marginLeft: spacing.xs },
  menuRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, paddingHorizontal: spacing.md, minHeight: 56 },
  menuDivider: { height: 1, backgroundColor: colors.border, marginLeft: spacing.md + 34 + spacing.sm + 4 },
  menuIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  menuLabel: { flex: 1, fontSize: fontSize.base, color: colors.text, fontWeight: fontWeight.medium },
  menuValue: { fontSize: fontSize.sm, color: colors.textMuted },
  contactIcons: { flexDirection: "row", gap: 6 },
  colorDot: { width: 18, height: 18, borderRadius: 9 },
  signOutButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.lg, height: controlHeight.secondary, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  signOutText: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.md },
  deleteButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs + 2, marginTop: spacing.sm, height: controlHeight.secondary },
  deleteText: { color: colors.danger, fontWeight: fontWeight.semibold, fontSize: fontSize.sm },
}));
