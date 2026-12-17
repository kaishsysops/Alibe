import React, { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { Lock, RotateCcw, Scale, Copy, ChevronDown, ArrowRight, CreditCard, ShieldCheck, Banknote } from "lucide-react-native";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import { FadeIn } from "../components/Motion";
import Tap from "../components/Tap";
import PaymentLogos from "../components/PaymentLogos";
import { AlibePayMark, PAY_INK, PAY_MINT, PaySeal, PayDoodles } from "../components/AlibePay";
import Ribbon from "../components/Ribbon";
import { useToast } from "../components/Toast";
import { useAuth } from "../api/AuthContext";
import { useAlibePayVisible, useSite } from "../api/SiteContext";
import { useResponsive } from "../hooks/useResponsive";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, fonts } from "../theme/theme";
import { feeFor } from "../utils/fees";
import { rtlFlip, ltrStyle, ltrProps } from "../utils/rtl";

// alibe.online/alibe-pay: what Alibe Pay is, for buyers and for sellers.
// Linked from the Alibe Pay mark, the home banner, items and Help. Before
// launch (backend/src/alibePay.ts) people see "coming soon"; staff see it all.
//
// Built around the two things that are actually Alibe Pay: where the money
// sits, and the 4-digit handover code that releases it.
const INK = "#0A1A13";
const mvr = (n: number) => `MVR ${n.toLocaleString("en-US")}`;

const PATH = [
  { Icon: CreditCard, who: "You", title: "Pay by card", text: "When you order, on BML's secure card page. Nothing extra on top." },
  { Icon: Lock, who: "Alibe", title: "Holds the money", text: "It waits with Alibe, not the seller, while they send the item." },
  { Icon: Banknote, who: "Seller", title: "Gets paid", text: "Only after you give them your handover code. Not a laari before." },
];

const COVER = [
  { Icon: RotateCcw, title: "The order is cancelled", text: "Every laari goes back to your card." },
  { Icon: Scale, title: "It never came, or it's not as described", text: "Report it on the order. Our team hears both sides and decides." },
  { Icon: Copy, title: "You paid twice by mistake", text: "The extra payment is refunded on its own." },
];

const FAQ = [
  { q: "Does it cost buyers anything?", a: "No. You pay the item's price and nothing more." },
  { q: "Which items have it?", a: "Items from sellers who take it show the green Alibe Pay badge. You can still pay any seller by bank transfer or cash if you both prefer." },
  { q: "How long does a refund take?", a: "Alibe sends it as soon as the order is cancelled or settled. Your bank can take a few days to show it." },
  { q: "Is my card safe?", a: "You type your card details on BML's own page. Alibe never sees or keeps your card number." },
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
  const [open, setOpen] = useState<number | null>(null);
  const who = alibePay?.verifiedSellers ? "Verified sellers, Premium sellers and stores" : "Premium sellers and stores";
  const shop = () => navigation.navigate("Tabs", { screen: "SearchTab" });
  // A little secret: poke the sample code and it answers back.
  const toast = useToast();
  const pokes = React.useRef(0);
  const pokeCode = () => {
    pokes.current += 1;
    const lines = ["That's only a sample code.", "Still a sample. Your real one is on each order.", "4827 won't pay anyone. Promise."];
    if (pokes.current === 1 || pokes.current % 3 === 0) toast.info(lines[Math.min(Math.floor(pokes.current / 3), lines.length - 1)]);
  };

  const header = isDesktopWeb ? <WebNavBar /> : <ScreenHeader title="Alibe Pay" />;
  const pad = { paddingHorizontal: gutter, paddingBottom: insets.bottom + spacing.xl * 2 };

  if (!visible) {
    return (
      <View style={styles.container}>
        {header}
        <ScrollView contentContainerStyle={[styles.content, pad]}>
          <View style={styles.hero}>
            <LinearGradient colors={[...PAY_INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <PayDoodles />
            <View style={{ padding: spacing.xl, gap: spacing.md }}>
              <AlibePayMark size={18} inverse />
              <Text style={styles.h1}>Coming soon</Text>
              <Text style={styles.heroText}>A safer way to pay on Alibe. Your money is held until the item is in your hands.</Text>
              <Tap style={styles.mintBtn} onPress={() => navigation.navigate("Tabs")} scaleTo={0.97}>
                <Text style={styles.mintBtnText}>Back to Alibe</Text>
              </Tap>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  const example = 4000;
  const { fee, percent } = alibePay?.feeTiers?.length ? feeFor(example, alibePay.feeTiers, alibePay.feeMinimum ?? 0) : { fee: 0, percent: 0 };
  const showExample = !!alibePay?.feeTiers?.length;

  return (
    <View style={styles.container}>
      {header}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, pad]}>
        {/* Hero: the promise, and the code that keeps it. */}
        <FadeIn>
          <View style={styles.hero}>
            <LinearGradient colors={[...PAY_INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <PayDoodles />
            <View style={[styles.heroInner, wide && styles.heroInnerWide]}>
              <View style={[{ gap: spacing.md }, wide && { flex: 1.2 }]}>
                <View style={styles.heroTop}>
                  <AlibePayMark size={18} inverse />
                  {!wide && <PaySeal size={92} />}
                </View>
                <Text style={[styles.h1, wide && { fontSize: 48, lineHeight: 52 }]}>{wide ? "Get the item,\nor your money back." : "Get the item, or your money back."}</Text>
                <Text style={styles.heroText}>Pay by card at no extra cost. Alibe keeps the money until the item is in your hands.</Text>
                <Tap style={[styles.mintBtn, { marginTop: spacing.xs }]} onPress={shop} scaleTo={0.97}>
                  <Text style={styles.mintBtnText}>Start shopping</Text>
                  <ArrowRight size={16} color={INK} strokeWidth={2.6} style={rtlFlip} />
                </Tap>
                {!alibePay?.launched && <Text style={styles.staffNote}>Preview: Alibe Pay isn't launched yet, so only staff see this page.</Text>}
              </View>
              <Tap style={[styles.codePanel, wide && { flex: 1, maxWidth: 380 }]} onPress={pokeCode} scaleTo={0.99} accessibilityLabel="Sample handover code 4 8 2 7">
                {wide && <View style={styles.sealOnTicket}><PaySeal size={104} /></View>}
                <View style={[styles.notch, styles.notchLeft]} />
                <View style={[styles.notch, styles.notchRight]} />
                <Text style={styles.codeLabel}>Your handover code</Text>
                <View style={styles.codeRow} {...ltrProps}>
                  {["4", "8", "2", "7"].map((d, i) => (
                    <View key={i} style={styles.codeBox}>
                      <Text style={styles.codeDigit}>{d}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.perforation} />
                <Text style={styles.codeText}>Every order has one. Give it to the seller once you have the item. That's what pays them.</Text>
              </Tap>
            </View>
          </View>
        </FadeIn>
        <Ribbon words={["Get the item", "Or your money back", "Not a laari before", "Every island"]} bg={PAY_MINT} color={INK} tilt={-2} size={15} style={{ marginHorizontal: -gutter - 8, marginTop: spacing.lg, marginBottom: spacing.sm }} />

        {/* Where the money is at each moment. */}
        <FadeIn delay={60}>
          <Text style={styles.h2}>Where your money is</Text>
          <View style={[styles.path, wide && { flexDirection: "row" }]}>
            {PATH.map(({ Icon, who: party, title, text }, i) => {
              const mid = i === 1;
              return (
                <View key={party} style={[styles.stop, wide ? { flex: 1 } : { flexDirection: "row", gap: spacing.md }]}>
                  <View style={[styles.stopHead, wide && { flexDirection: "row", alignItems: "center", alignSelf: "stretch" }, !wide && { alignItems: "center" }]}>
                    <View style={[styles.stopIcon, mid && { backgroundColor: INK }]}>
                      <Icon size={20} color={mid ? PAY_MINT : colors.success} strokeWidth={2.2} />
                    </View>
                    {i < PATH.length - 1 && <View style={wide ? styles.railH : styles.railV} />}
                  </View>
                  <View style={[{ flex: 1, gap: 2 }, wide && { paddingRight: spacing.lg, marginTop: spacing.sm }, !wide && { paddingBottom: i < PATH.length - 1 ? spacing.lg : 0 }]}>
                    <Text style={styles.stopWho}>{party}</Text>
                    <Text style={styles.stopTitle}>{title}</Text>
                    <Text style={styles.body}>{text}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </FadeIn>

        {/* Cards accepted. */}
        <FadeIn delay={100}>
          <View style={[styles.cards, wide && { flexDirection: "row", alignItems: "center" }]}>
            <View style={{ flex: wide ? 1 : undefined, gap: 4 }}>
              <Text style={[styles.h2, { marginBottom: 0 }]}>Pay with the card you already have</Text>
              <Text style={[styles.body, { maxWidth: 520 }]}>Visa, Mastercard and American Express. You pay on BML's secure card page, so Alibe never sees your card number.</Text>
            </View>
            <View style={!wide && { marginTop: spacing.md }}>
              <PaymentLogos height={wide ? 40 : 34} gap={8} />
            </View>
          </View>
        </FadeIn>

        {/* Protection: a plain list, said plainly. */}
        <FadeIn delay={140}>
          <View style={[{ gap: spacing.md }, wide && { flexDirection: "row", gap: spacing.xl }]}>
            <View style={wide && { flex: 0.8 }}>
              <Text style={[styles.h2, { marginBottom: spacing.xs }]}>If something goes wrong</Text>
              <Text style={styles.body}>The money hasn't gone anywhere yet, so putting it right is simple.</Text>
            </View>
            <View style={[styles.coverList, wide && { flex: 1.2 }]}>
              {COVER.map(({ Icon, title, text }, i) => (
                <View key={title} style={[styles.coverRow, i > 0 && styles.coverDivider]}>
                  <Icon size={20} color={colors.success} strokeWidth={2.2} style={{ marginTop: 2 }} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.stopTitle}>{title}</Text>
                    <Text style={styles.body}>{text}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </FadeIn>

        {/* Sellers: what they actually take home. */}
        <FadeIn delay={180}>
          <View style={[styles.sellers, wide && { flexDirection: "row", alignItems: "center", gap: spacing.xl }]}>
            <View style={[{ gap: spacing.sm }, wide && { flex: 1 }]}>
              <Text style={styles.forSellers}>For sellers</Text>
              <Text style={[styles.h2, { marginBottom: 0 }]}>Buyers who won't pay a stranger up front will pay you</Text>
              <Text style={styles.body}>
                The money is already with Alibe before you send anything, and it's yours the moment the buyer hands you their code. {who} can switch it on in Seller account.
              </Text>
              <Tap style={[styles.greenBtn, { marginTop: spacing.xs }]} onPress={() => navigation.navigate(user ? "SellerAccount" : "Tabs")} scaleTo={0.97}>
                <Text style={styles.greenBtnText}>Set up Alibe Pay</Text>
                <ArrowRight size={16} color="#fff" strokeWidth={2.6} style={rtlFlip} />
              </Tap>
            </View>
            {showExample && (
              <View style={[styles.receipt, wide ? { width: 320 } : { marginTop: spacing.lg }]}>
                <Text style={styles.receiptHead}>Say you sell a sofa for {mvr(example)}</Text>
                <View style={styles.receiptRow}>
                  <Text style={styles.body}>Buyer pays</Text>
                  <Text style={styles.receiptNum}>{mvr(example)}</Text>
                </View>
                <View style={styles.receiptRow}>
                  <Text style={styles.body}>Alibe's fee ({percent}%)</Text>
                  <Text style={styles.receiptNum}>- {mvr(fee)}</Text>
                </View>
                <View style={[styles.receiptRow, styles.receiptTotal]}>
                  <Text style={styles.stopTitle}>You get</Text>
                  <Text style={[styles.receiptNum, { fontSize: fontSize.lg, color: colors.success }]}>{mvr(example - fee)}</Text>
                </View>
                <Text style={styles.receiptNote}>It comes out of your payout. The buyer never pays it.</Text>
              </View>
            )}
          </View>
        </FadeIn>

        {/* Questions */}
        <FadeIn delay={220}>
          <Text style={styles.h2}>Questions people ask</Text>
          <View style={styles.faq}>
            {FAQ.map(({ q, a }, i) => (
              <Tap key={q} style={[styles.faqRow, i > 0 && styles.coverDivider]} onPress={() => setOpen(open === i ? null : i)} scaleTo={0.995} accessibilityRole="button" accessibilityState={{ expanded: open === i }}>
                <View style={styles.faqHead}>
                  <Text style={styles.faqQ}>{q}</Text>
                  <ChevronDown size={18} color={colors.textMuted} style={{ transform: [{ rotate: open === i ? "180deg" : "0deg" }] }} />
                </View>
                {open === i && <Text style={styles.body}>{a}</Text>}
              </Tap>
            ))}
          </View>
          <View style={styles.badgeLine}>
            <Text style={styles.body}>On items, look for</Text>
            <View style={styles.badgeDemo}>
              <ShieldCheck size={13} color={colors.success} strokeWidth={2.6} />
              <Text style={styles.badgeDemoText}>Alibe Pay</Text>
            </View>
          </View>
        </FadeIn>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.md, gap: spacing.xl + spacing.md, width: "100%", maxWidth: 1080, alignSelf: "center" },
  hero: { borderRadius: radius.lg, overflow: "hidden" },
  heroInner: { padding: spacing.lg, gap: spacing.xl },
  heroInnerWide: { flexDirection: "row", alignItems: "center", padding: spacing.xl + 16, gap: spacing.xl + 16 },
  h1: { fontFamily: fonts.display, fontSize: 32, lineHeight: 37, fontWeight: fontWeight.extrabold, color: "#fff", letterSpacing: -1.2 },
  heroText: { fontSize: fontSize.md, color: "rgba(255,255,255,0.78)", lineHeight: fontSize.md * 1.5, maxWidth: 440 },
  mintBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 48, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: PAY_MINT, alignSelf: "flex-start" },
  mintBtnText: { fontSize: fontSize.base, fontWeight: fontWeight.extrabold, color: INK },
  staffNote: { fontSize: fontSize.caption, color: PAY_MINT, fontWeight: fontWeight.semibold },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sealOnTicket: { position: "absolute", right: -18, top: -30, zIndex: 2 },
  notch: { position: "absolute", top: "50%", width: 22, height: 22, borderRadius: 11, backgroundColor: "#0C2419", marginTop: -11 },
  notchLeft: { left: -12 },
  notchRight: { right: -12 },
  perforation: { borderTopWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(70,224,160,0.35)", marginHorizontal: -spacing.lg + 14 },
  codePanel: { padding: spacing.lg, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", gap: spacing.md },
  codeLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: "rgba(255,255,255,0.7)" },
  codeRow: { flexDirection: "row", gap: spacing.sm, ...ltrStyle } as any,
  codeBox: { flex: 1, maxWidth: 72, aspectRatio: 0.85, borderRadius: radius.sm + 2, backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(70,224,160,0.35)", alignItems: "center", justifyContent: "center" },
  codeDigit: { fontFamily: fonts.display, fontSize: 34, fontWeight: fontWeight.extrabold, color: PAY_MINT, fontVariant: ["tabular-nums"] },
  codeText: { fontSize: fontSize.sm, color: "rgba(255,255,255,0.72)", lineHeight: fontSize.sm * 1.5 },
  h2: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.6, marginBottom: spacing.md },
  body: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.55 },
  path: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  stop: {},
  stopHead: {},
  stopIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: `${colors.success}18`, alignItems: "center", justifyContent: "center" },
  railH: { flex: 1, height: 2, backgroundColor: colors.border, marginHorizontal: spacing.sm },
  railV: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: spacing.xs },
  stopWho: { fontSize: fontSize.caption, fontWeight: fontWeight.bold, color: colors.success },
  stopTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  cards: { paddingVertical: spacing.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  coverList: { borderRadius: radius.lg, backgroundColor: colors.card, paddingHorizontal: spacing.lg, ...cardShadow },
  coverRow: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md + 2 },
  coverDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  sellers: { padding: spacing.lg + 4, borderRadius: radius.lg, backgroundColor: `${colors.success}12` },
  forSellers: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.success },
  greenBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 48, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.success, alignSelf: "flex-start" },
  greenBtnText: { fontSize: fontSize.base, fontWeight: fontWeight.extrabold, color: "#fff" },
  receipt: { padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.card, gap: spacing.sm, ...cardShadow },
  receiptHead: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text, marginBottom: 4 },
  receiptRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  receiptNum: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text, fontVariant: ["tabular-nums"] },
  receiptTotal: { borderTopWidth: 1, borderTopColor: colors.border, borderStyle: "dashed", paddingTop: spacing.sm, marginTop: 2 },
  receiptNote: { fontSize: fontSize.caption, color: colors.textMuted, lineHeight: fontSize.caption * 1.5, marginTop: 4 },
  faq: { borderRadius: radius.lg, backgroundColor: colors.card, paddingHorizontal: spacing.lg, ...cardShadow },
  faqRow: { paddingVertical: spacing.md + 2, gap: spacing.sm },
  faqHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  faqQ: { flex: 1, fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  badgeLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.lg },
  badgeDemo: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: `${colors.success}18` },
  badgeDemoText: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: colors.success },
}));
