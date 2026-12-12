import React from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { CreditCard, Lock, PackageCheck, Banknote, RotateCcw, Scale, Copy, TrendingUp, HandCoins, Clock, ChevronRight } from "lucide-react-native";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import { FadeIn } from "../components/Motion";
import Tap from "../components/Tap";
import { AlibePayMark } from "../components/AlibePay";
import { useAuth } from "../api/AuthContext";
import { useAlibePayVisible, useSite } from "../api/SiteContext";
import { useResponsive } from "../hooks/useResponsive";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, controlHeight, contentWidth } from "../theme/theme";

// alibe.online/alibe-pay: what Alibe Pay is, for buyers and for sellers.
// Linked from the Alibe Pay mark everywhere, the launch promo and Help.
// Before launch (backend/src/alibePay.ts) people see "coming soon"; staff
// see the real page.
const STEPS = [
  { Icon: CreditCard, title: "Pay with Alibe Pay", text: "Pay by card on your order. The money goes to Alibe, not to the seller." },
  { Icon: Lock, title: "Alibe holds it", text: "Your money stays safe with us while the seller sends the item." },
  { Icon: PackageCheck, title: "Get your item", text: "Once it's in your hands, give the seller your 4-digit handover code." },
  { Icon: Banknote, title: "The seller is paid", text: "Only then does Alibe pay the seller. Nobody gets paid for an item you never received." },
];

const PROTECTION = [
  { Icon: RotateCcw, title: "Cancelled? Full refund", text: "If the seller cancels or the order falls through, Alibe refunds your card." },
  { Icon: Scale, title: "A problem? We step in", text: "Not delivered or not as described: report it on the order. Our team looks at both sides, and if it goes your way, you get your money back." },
  { Icon: Copy, title: "Paid twice by mistake?", text: "The extra payment is refunded. You'll never pay for the same order twice." },
];

const FAQ = [
  { q: "Does Alibe Pay cost buyers anything?", a: "No. You pay the item's price, nothing more." },
  { q: "Which items have it?", a: "Items from sellers who've switched it on show the green Alibe Pay badge. You can still pay any seller directly if you both prefer." },
  { q: "How long until a refund arrives?", a: "Alibe sends it as soon as the order is cancelled or settled. Banks can take a few days to show it on your card." },
  { q: "Is my card safe?", a: "You pay on BML's secure card page. Alibe never sees or stores your card number." },
];

export default function AlibePayScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { alibePay } = useSite();
  const visible = useAlibePayVisible(user);
  const { isDesktopWeb, gutter } = useResponsive();
  const who = alibePay?.verifiedSellers ? "Verified sellers, Premium sellers and stores" : "Premium sellers and stores";

  const header = isDesktopWeb ? <WebNavBar /> : <ScreenHeader title="Alibe Pay" />;
  const scrollProps = {
    showsVerticalScrollIndicator: false,
    contentContainerStyle: [styles.content, { paddingHorizontal: gutter, paddingBottom: insets.bottom + spacing.xl }, isDesktopWeb && styles.desktop],
  };

  if (!visible) {
    return (
      <View style={styles.container}>
        {header}
        <ScrollView {...scrollProps}>
          <View style={styles.hero}>
            <AlibePayMark size={22} inverse />
            <Text style={styles.heroTitle}>Coming soon</Text>
            <Text style={styles.heroText}>A safer way to pay on Alibe: your money is held until you have the item. We'll let you know when it's here.</Text>
          </View>
          <Tap style={styles.button} onPress={() => navigation.navigate("Tabs")} scaleTo={0.97}>
            <Text style={styles.buttonText}>Back to Alibe</Text>
          </Tap>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {header}
      <ScrollView {...scrollProps}>
        <FadeIn>
          <View style={styles.hero}>
            <View style={styles.heroGlow} />
            <AlibePayMark size={22} inverse />
            <Text style={styles.heroTitle}>Get the item, or get your money back</Text>
            <Text style={styles.heroText}>With Alibe Pay, Alibe holds your money until the item is in your hands. Then the seller is paid.</Text>
            {!alibePay?.launched && (
              <View style={styles.staffNote}>
                <Text style={styles.staffNoteText}>Staff preview: Alibe Pay isn't launched yet, so only staff see this.</Text>
              </View>
            )}
          </View>
        </FadeIn>

        <FadeIn delay={60}>
          <Text style={styles.sectionTitle}>How it works</Text>
          <View style={styles.steps}>
            {STEPS.map(({ Icon, title, text }, i) => (
              <View key={title} style={styles.step}>
                <View style={styles.stepRail}>
                  <View style={styles.stepIcon}>
                    <Icon size={20} color="#fff" />
                  </View>
                  {i < STEPS.length - 1 && <View style={styles.stepLine} />}
                </View>
                <View style={styles.stepBody}>
                  <Text style={styles.stepNum}>STEP {i + 1}</Text>
                  <Text style={styles.itemTitle}>{title}</Text>
                  <Text style={styles.itemText}>{text}</Text>
                </View>
              </View>
            ))}
          </View>
        </FadeIn>

        <FadeIn delay={120}>
          <Text style={styles.sectionTitle}>Buyer protection</Text>
          {PROTECTION.map(({ Icon, title, text }) => (
            <View key={title} style={styles.item}>
              <View style={styles.itemIcon}>
                <Icon size={20} color={colors.success} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>{title}</Text>
                <Text style={styles.itemText}>{text}</Text>
              </View>
            </View>
          ))}
        </FadeIn>

        <FadeIn delay={180}>
          <View style={styles.sellers}>
            <Text style={styles.sellersKicker}>FOR SELLERS</Text>
            <Text style={styles.sellersTitle}>Sell to buyers who'd never pay a stranger up front</Text>
            {[
              { Icon: TrendingUp, text: "Buyers trust you more, so items sell faster" },
              { Icon: HandCoins, text: "No chasing payments: the money is already there" },
              { Icon: Clock, text: "Paid the moment the buyer confirms delivery" },
            ].map(({ Icon, text }) => (
              <View key={text} style={styles.sellerPoint}>
                <Icon size={16} color={colors.success} />
                <Text style={styles.sellerPointText}>{text}</Text>
              </View>
            ))}
            <Text style={styles.sellersWho}>{who} can switch it on in Seller account. Alibe's fee, by the item's price, comes out of each payout.</Text>
            <Tap style={styles.sellersButton} onPress={() => navigation.navigate(user ? "SellerAccount" : "Tabs")} scaleTo={0.97} accessibilityLabel="Set up Alibe Pay">
              <Text style={styles.sellersButtonText}>Set up Alibe Pay</Text>
              <ChevronRight size={16} color="#fff" />
            </Tap>
          </View>
        </FadeIn>

        <FadeIn delay={220}>
          <Text style={styles.sectionTitle}>Questions</Text>
          {FAQ.map(({ q, a }) => (
            <View key={q} style={styles.faq}>
              <Text style={styles.itemTitle}>{q}</Text>
              <Text style={styles.itemText}>{a}</Text>
            </View>
          ))}
        </FadeIn>

        <Tap style={styles.button} onPress={() => navigation.navigate("Tabs")} scaleTo={0.97}>
          <Text style={styles.buttonText}>Start shopping</Text>
        </Tap>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.sm, gap: spacing.md },
  desktop: { maxWidth: contentWidth.form, width: "100%", alignSelf: "center", paddingTop: spacing.lg },
  hero: { alignItems: "center", padding: spacing.lg, paddingVertical: spacing.xl, borderRadius: radius.lg, backgroundColor: colors.success, overflow: "hidden", gap: spacing.sm },
  heroGlow: { position: "absolute", right: -80, top: -80, width: 240, height: 240, borderRadius: 120, backgroundColor: "rgba(255,255,255,0.12)" },
  heroTitle: { fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: "#fff", marginTop: spacing.sm, textAlign: "center" },
  heroText: { fontSize: fontSize.md, color: "rgba(255,255,255,0.92)", textAlign: "center", lineHeight: fontSize.md * 1.45, maxWidth: 420 },
  staffNote: { marginTop: spacing.sm, paddingHorizontal: spacing.sm + 4, paddingVertical: 6, borderRadius: radius.md, backgroundColor: "rgba(0,0,0,0.18)" },
  staffNoteText: { fontSize: fontSize.caption, color: "#fff", fontWeight: fontWeight.semibold, textAlign: "center" },
  sectionTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text, marginTop: spacing.sm, marginBottom: spacing.sm },
  steps: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  step: { flexDirection: "row", gap: spacing.md },
  stepRail: { alignItems: "center" },
  stepIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.success, alignItems: "center", justifyContent: "center" },
  stepLine: { flex: 1, width: 2, minHeight: 16, backgroundColor: `${colors.success}40`, marginVertical: 4 },
  stepBody: { flex: 1, paddingBottom: spacing.md },
  stepNum: { fontSize: fontSize.micro, fontWeight: fontWeight.extrabold, color: colors.success, letterSpacing: 1 },
  item: { flexDirection: "row", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, marginBottom: spacing.sm, ...cardShadow },
  itemIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: `${colors.success}16`, alignItems: "center", justifyContent: "center" },
  itemTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  itemText: { fontSize: fontSize.base, color: colors.textMuted, marginTop: 2, lineHeight: fontSize.base * 1.45 },
  sellers: { padding: spacing.md + 4, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: `${colors.success}55`, gap: spacing.sm, ...cardShadow },
  sellersKicker: { fontSize: fontSize.micro, fontWeight: fontWeight.extrabold, color: colors.success, letterSpacing: 1 },
  sellersTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text, lineHeight: 24 },
  sellerPoint: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sellerPointText: { flex: 1, fontSize: fontSize.sm, color: colors.text, fontWeight: fontWeight.medium },
  sellersWho: { fontSize: fontSize.caption, color: colors.textMuted, lineHeight: 17, marginTop: 2 },
  sellersButton: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: spacing.md, height: 42, borderRadius: 21, backgroundColor: colors.success, marginTop: spacing.xs },
  sellersButtonText: { color: "#fff", fontSize: fontSize.sm, fontWeight: fontWeight.extrabold },
  faq: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, marginBottom: spacing.sm, ...cardShadow },
  button: { height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  buttonText: { color: "#fff", fontSize: fontSize.lg, fontWeight: fontWeight.bold },
}));
