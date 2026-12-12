import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { Lock, RotateCcw, Scale, Copy, TrendingUp, HandCoins, Zap, ChevronDown, Check, ArrowRight, CreditCard, KeyRound, ShieldCheck, CircleDollarSign } from "lucide-react-native";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import { FadeIn } from "../components/Motion";
import Tap from "../components/Tap";
import { AlibePayMark, PAY_INK, PAY_MINT } from "../components/AlibePay";
import { useAuth } from "../api/AuthContext";
import { useAlibePayVisible, useSite } from "../api/SiteContext";
import { useResponsive } from "../hooks/useResponsive";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";

// alibe.online/alibe-pay: what Alibe Pay is, for buyers and for sellers.
// Linked from the Alibe Pay mark, the home banner, items and Help. Before
// launch (backend/src/alibePay.ts) people see "coming soon"; staff see it all.
const INK = "#0A1A13";

const STEPS = [
  { Icon: CreditCard, title: "Pay with Alibe Pay", text: "Pay by card on your order, on BML's secure card page." },
  { Icon: Lock, title: "Alibe holds it", text: "The money waits with Alibe, not the seller, while they send the item." },
  { Icon: KeyRound, title: "Get your item", text: "Happy with it? Give the seller your 4-digit handover code." },
  { Icon: CircleDollarSign, title: "Seller is paid", text: "That code releases the money to the seller. Nothing before." },
];

const PROTECTION = [
  { Icon: RotateCcw, title: "Cancelled? Full refund", text: "If the seller cancels or the order falls through, every rufiyaa goes back to your card." },
  { Icon: Scale, title: "A problem? We step in", text: "Not delivered, or not as described: report it on the order. Our team hears both sides and decides." },
  { Icon: Copy, title: "Paid twice? Refunded", text: "Tapped pay twice by mistake? The extra payment is refunded automatically." },
];

const FAQ = [
  { q: "Does Alibe Pay cost buyers anything?", a: "No. You pay the item's price, nothing more." },
  { q: "Which items have it?", a: "Items from sellers who take it show the green Alibe Pay badge. You can still pay any seller by bank transfer or cash if you both prefer." },
  { q: "How long does a refund take?", a: "Alibe sends it as soon as the order is cancelled or settled. Banks can take a few days to show it on your card." },
  { q: "Is my card safe?", a: "You pay on BML's secure card page. Alibe never sees or stores your card number." },
  { q: "When does the seller get paid?", a: "The moment you give them your handover code. So only share it once the item is in your hands." },
];

export default function AlibePayScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { alibePay } = useSite();
  const visible = useAlibePayVisible(user);
  const { isDesktopWeb, gutter, width } = useResponsive();
  const wide = width >= 900;
  const [open, setOpen] = useState<number | null>(0);
  const who = alibePay?.verifiedSellers ? "Verified sellers, Premium sellers and stores" : "Premium sellers and stores";
  const shop = () => navigation.navigate("Tabs", { screen: "SearchTab" });

  const header = isDesktopWeb ? <WebNavBar /> : <ScreenHeader title="Alibe Pay" />;
  const pad = { paddingHorizontal: gutter, paddingBottom: insets.bottom + spacing.xl };

  if (!visible) {
    return (
      <View style={styles.container}>
        {header}
        <ScrollView contentContainerStyle={[styles.content, pad]}>
          <View style={styles.hero}>
            <LinearGradient colors={[...PAY_INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <View style={styles.glow} />
            <View style={{ padding: spacing.xl, alignItems: "center", gap: spacing.md }}>
              <AlibePayMark size={20} inverse />
              <Text style={[styles.h1, { textAlign: "center" }]}>Coming soon</Text>
              <Text style={[styles.heroText, { textAlign: "center" }]}>A safer way to pay on Alibe: your money is held until the item is in your hands.</Text>
              <Tap style={[styles.mintBtn, { alignSelf: "center" }]} onPress={() => navigation.navigate("Tabs")} scaleTo={0.97}>
                <Text style={styles.mintBtnText}>Back to Alibe</Text>
              </Tap>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {header}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, pad]}>
        {/* Hero */}
        <FadeIn>
          <View style={styles.hero}>
            <LinearGradient colors={[...PAY_INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <View style={styles.glow} />
            <View style={[styles.heroInner, wide && { flexDirection: "row", alignItems: "center", padding: spacing.xl + 8 }]}>
              <View style={{ flex: wide ? 1.1 : undefined, gap: spacing.md }}>
                <AlibePayMark size={18} inverse />
                <Text style={[styles.h1, wide && { fontSize: 46, lineHeight: 50 }]}>Get the item,{"\n"}or your money back.</Text>
                <Text style={styles.heroText}>Pay by card. Alibe holds the money until the item is in your hands, then pays the seller.</Text>
                <View style={styles.heroBtns}>
                  <Tap style={styles.mintBtn} onPress={shop} scaleTo={0.97}>
                    <Text style={styles.mintBtnText}>Start shopping</Text>
                    <ArrowRight size={16} color={INK} strokeWidth={2.6} />
                  </Tap>
                </View>
                {!alibePay?.launched && <Text style={styles.staffNote}>Staff preview: not launched yet, so only staff see this page.</Text>}
              </View>
              <View style={[{ flex: wide ? 1 : undefined, alignItems: "center" }, !wide && { marginTop: spacing.md }]}>
                <OrderMock />
              </View>
            </View>
          </View>
        </FadeIn>

        {/* Trust strip */}
        <View style={styles.strip}>
          {[
            { Icon: CircleDollarSign, big: "MVR 0", small: "extra for buyers" },
            { Icon: ShieldCheck, big: "BML", small: "secure card page" },
            { Icon: KeyRound, big: "4 digits", small: "your code releases it" },
          ].map(({ Icon, big, small }) => (
            <View key={big} style={styles.stripItem}>
              <Icon size={18} color={colors.success} />
              <View>
                <Text style={styles.stripBig}>{big}</Text>
                <Text style={styles.stripSmall}>{small}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* How it works */}
        <FadeIn delay={60}>
          <Text style={styles.h2}>How it works</Text>
          <View style={[styles.steps, wide && { flexDirection: "row" }]}>
            {STEPS.map(({ Icon, title, text }, i) => (
              <View key={title} style={[styles.step, wide && { flex: 1 }]}>
                <View style={styles.stepTop}>
                  <View style={[styles.stepIcon, i === 1 && { backgroundColor: INK }]}>
                    <Icon size={18} color={i === 1 ? PAY_MINT : colors.success} strokeWidth={2.3} />
                  </View>
                </View>
                <Text style={styles.itemTitle}>{title}</Text>
                <Text style={styles.itemText}>{text}</Text>
              </View>
            ))}
          </View>
        </FadeIn>

        {/* Protection */}
        <FadeIn delay={120}>
          <Text style={styles.h2}>If something goes wrong, you're covered</Text>
          <View style={[styles.grid, wide && { flexDirection: "row", alignItems: "stretch" }]}>
            {(() => {
              const [lead, ...rest] = PROTECTION;
              return (
                <>
                  <View style={[styles.protectLead, wide && { flex: 1.15 }]}>
                    <View style={[styles.protectIcon, { backgroundColor: colors.success }]}>
                      <lead.Icon size={20} color="#fff" />
                    </View>
                    <Text style={[styles.itemTitle, { fontSize: fontSize.xl }]}>{lead.title}</Text>
                    <Text style={styles.itemText}>{lead.text}</Text>
                  </View>
                  <View style={[{ gap: spacing.sm }, wide && { flex: 1 }]}>
                    {rest.map(({ Icon, title, text }) => (
                      <View key={title} style={styles.protectRow}>
                        <View style={styles.protectIcon}>
                          <Icon size={18} color={colors.success} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>{title}</Text>
                          <Text style={styles.itemText}>{text}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </>
              );
            })()}
          </View>
        </FadeIn>

        {/* Sellers */}
        <FadeIn delay={160}>
          <View style={[styles.sellers, wide && { flexDirection: "row", alignItems: "center" }]}>
            <View style={{ flex: wide ? 1 : undefined, gap: spacing.sm }}>
              <Text style={styles.kicker}>FOR SELLERS</Text>
              <Text style={[styles.h2, { marginBottom: 0 }]}>Sell to buyers who'd never pay a stranger up front</Text>
              <Text style={styles.sellersWho}>{who} can switch it on in Seller account. Alibe's fee depends on the item's price and comes out of the payout.</Text>
              <Tap style={[styles.mintBtn, { marginTop: spacing.sm, backgroundColor: colors.success }]} onPress={() => navigation.navigate(user ? "SellerAccount" : "Tabs")} scaleTo={0.97}>
                <Text style={[styles.mintBtnText, { color: "#fff" }]}>Set up Alibe Pay</Text>
                <ArrowRight size={16} color="#fff" strokeWidth={2.6} />
              </Tap>
            </View>
            <View style={[{ flex: wide ? 1 : undefined, gap: spacing.sm }, !wide && { marginTop: spacing.sm }]}>
              {[
                { Icon: TrendingUp, title: "Sell faster", text: "Buyers trust you more when their money is protected." },
                { Icon: HandCoins, title: "No chasing payments", text: "The money is already with Alibe before you send." },
                { Icon: Zap, title: "Paid on delivery", text: "The moment the buyer confirms, it's on its way to you." },
              ].map(({ Icon, title, text }) => (
                <View key={title} style={styles.sellerPoint}>
                  <View style={styles.sellerIcon}>
                    <Icon size={16} color={colors.success} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sellerTitle}>{title}</Text>
                    <Text style={styles.sellerText}>{text}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </FadeIn>

        {/* FAQ */}
        <FadeIn delay={200}>
          <Text style={styles.h2}>Questions</Text>
          <View style={styles.faq}>
            {FAQ.map(({ q, a }, i) => (
              <Tap key={q} style={[styles.faqRow, i > 0 && styles.faqBorder]} onPress={() => setOpen(open === i ? null : i)} scaleTo={0.995} accessibilityRole="button" accessibilityState={{ expanded: open === i }}>
                <View style={styles.faqHead}>
                  <Text style={styles.faqQ}>{q}</Text>
                  <ChevronDown size={18} color={colors.textMuted} style={{ transform: [{ rotate: open === i ? "180deg" : "0deg" }] }} />
                </View>
                {open === i && <Text style={styles.itemText}>{a}</Text>}
              </Tap>
            ))}
          </View>
        </FadeIn>

        {/* Closing */}
        <View style={styles.closing}>
          <Text style={styles.closingTitle}>Look for the badge</Text>
          <View style={styles.badgeDemo}>
            <ShieldCheck size={13} color={colors.success} strokeWidth={2.6} />
            <Text style={styles.badgeDemoText}>Alibe Pay</Text>
          </View>
          <Text style={[styles.itemText, { textAlign: "center" }]}>Items with it can be paid safely by card, on their order page.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

// A small order card with the payment held by Alibe: the idea at a glance.
function OrderMock() {
  const styles = useStyles();
  const rows = [
    { label: "Paid by card", done: true },
    { label: "Held by Alibe", done: true, active: true },
    { label: "Item delivered", done: false },
    { label: "Seller paid", done: false },
  ];
  return (
    <View style={styles.mock}>
      <View style={styles.mockHead}>
        <View style={styles.mockThumb}>
          <CreditCard size={20} color={INK} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.mockTitle}>iPhone 14 Pro</Text>
          <Text style={styles.mockSub}>Order · Malé</Text>
        </View>
        <Text style={styles.mockPrice}>MVR 12,500</Text>
      </View>
      <View style={styles.mockSteps}>
        {rows.map((r, i) => (
          <View key={r.label} style={styles.mockRow}>
            <View style={styles.mockRail}>
              <View style={[styles.mockDot, r.done && styles.mockDotDone, r.active && styles.mockDotActive]}>
                {r.active ? <Lock size={10} color={INK} strokeWidth={3} /> : r.done ? <Check size={11} color="#fff" strokeWidth={3} /> : null}
              </View>
              {i < rows.length - 1 && <View style={[styles.mockLine, r.done && !r.active && { backgroundColor: "#22A45D" }]} />}
            </View>
            <Text style={[styles.mockLabel, !r.done && { color: "#9AA39E" }, r.active && { fontWeight: fontWeight.extrabold, color: INK }]}>{r.label}</Text>
            {r.active && (
              <View style={styles.mockPill}>
                <Text style={styles.mockPillText}>SAFE</Text>
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.md, gap: spacing.xl, width: "100%", maxWidth: 1080, alignSelf: "center" },
  hero: { borderRadius: 24, overflow: "hidden" },
  glow: { position: "absolute", right: -80, top: -160, width: 460, height: 460, borderRadius: 230, backgroundColor: "rgba(70,224,160,0.10)" },
  heroInner: { padding: spacing.lg + 4, gap: spacing.lg },
  h1: { fontSize: 34, lineHeight: 38, fontWeight: fontWeight.extrabold, color: "#fff", letterSpacing: -1.2 },
  heroText: { fontSize: fontSize.md, color: "rgba(255,255,255,0.75)", lineHeight: fontSize.md * 1.5, maxWidth: 460 },
  heroBtns: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.xs },
  mintBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 48, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: PAY_MINT, alignSelf: "flex-start" },
  mintBtnText: { fontSize: fontSize.base, fontWeight: fontWeight.extrabold, color: INK },
  ghostBtn: { height: 48, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.25)", alignItems: "center", justifyContent: "center" },
  ghostBtnText: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: "#fff" },
  staffNote: { fontSize: fontSize.caption, color: PAY_MINT, fontWeight: fontWeight.semibold },
  mock: { width: "100%", maxWidth: 340, backgroundColor: "#fff", borderRadius: 20, padding: spacing.md + 2, shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 30, shadowOffset: { width: 0, height: 16 }, elevation: 12, transform: [{ rotate: "-2deg" }] },
  mockHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingBottom: spacing.sm + 2, borderBottomWidth: 1, borderBottomColor: "#EEF1EF" },
  mockThumb: { width: 44, height: 44, borderRadius: 12, backgroundColor: "#EAF7F0", alignItems: "center", justifyContent: "center" },
  mockTitle: { fontSize: fontSize.base, fontWeight: fontWeight.extrabold, color: INK },
  mockSub: { fontSize: fontSize.caption, color: "#7C8681" },
  mockPrice: { fontSize: fontSize.base, fontWeight: fontWeight.extrabold, color: INK },
  mockSteps: { marginTop: spacing.sm + 2 },
  mockRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, minHeight: 34 },
  mockRail: { alignItems: "center", width: 20, alignSelf: "stretch" },
  mockDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: "#D5DBD8", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  mockDotDone: { backgroundColor: "#22A45D", borderColor: "#22A45D" },
  mockDotActive: { backgroundColor: PAY_MINT, borderColor: PAY_MINT },
  mockLine: { flex: 1, width: 2, backgroundColor: "#D5DBD8", marginVertical: 2 },
  mockLabel: { flex: 1, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: "#2B332F", marginTop: 1 },
  mockPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: INK },
  mockPillText: { fontSize: 10, fontWeight: fontWeight.extrabold, color: PAY_MINT, letterSpacing: 0.8 },
  strip: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: -spacing.sm },
  stripItem: { flexGrow: 1, flexBasis: 200, flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, padding: spacing.md, borderRadius: 24, backgroundColor: colors.card, ...cardShadow },
  stripBig: { fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: colors.text },
  stripSmall: { fontSize: fontSize.caption, color: colors.textMuted },
  kicker: { fontSize: fontSize.micro, fontWeight: fontWeight.extrabold, color: colors.success, letterSpacing: 1.4, marginBottom: 4 },
  h2: { fontSize: 24, lineHeight: 29, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.6, marginBottom: spacing.md },
  steps: { gap: spacing.sm },
  step: { padding: spacing.md + 2, borderRadius: 24, backgroundColor: colors.card, gap: 4, ...cardShadow },
  stepTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm },
  stepIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: `${colors.success}16`, alignItems: "center", justifyContent: "center" },
  stepNum: { fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.border },
  grid: { gap: spacing.sm },
  protectLead: { padding: spacing.lg, borderRadius: 24, backgroundColor: `${colors.success}10`, gap: spacing.sm, justifyContent: "flex-end", minHeight: 180 },
  protectRow: { flex: 1, flexDirection: "row", gap: spacing.md, padding: spacing.md + 2, borderRadius: 24, backgroundColor: colors.card, ...cardShadow },
  protect: { padding: spacing.md + 2, borderRadius: radius.lg, backgroundColor: colors.card, gap: 4, borderWidth: 1, borderColor: `${colors.success}33` },
  protectIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: `${colors.success}16`, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  itemTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  itemText: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.5 },
  sellers: { padding: spacing.lg + 4, borderRadius: 24, backgroundColor: colors.card, gap: spacing.lg, borderWidth: 1.5, borderColor: `${colors.success}40` },
  sellersWho: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.5 },
  sellerPoint: { flexDirection: "row", gap: spacing.sm + 2, paddingVertical: spacing.sm },
  sellerIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: `${colors.success}16`, alignItems: "center", justifyContent: "center" },
  sellerTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  sellerText: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 1 },
  faq: { borderRadius: 24, backgroundColor: colors.card, overflow: "hidden", ...cardShadow },
  faqRow: { padding: spacing.md + 2, gap: spacing.sm },
  faqBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  faqHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  faqQ: { flex: 1, fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  closing: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.lg },
  closingTitle: { fontSize: 24, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.6 },
  badgeDemo: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: `${colors.success}16` },
  badgeDemoText: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: colors.success },
}));
