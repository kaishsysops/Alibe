import React from "react";
import { View, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "../i18n/Text";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";
import { ShieldCheck, Lock, PackageCheck, CreditCard, Banknote, ArrowRight } from "lucide-react-native";
import Tap from "./Tap";
import { useSite } from "../api/SiteContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";
import { rtlFlip } from "../utils/rtl";

// Alibe Pay's look, in one place: the mark, the small badge on listing cards
// and the launch promo. Its colour is the app's "safe" green.
export function useAlibePayColor() {
  return useTheme().colors.success;
}

// Shield tile + "Alibe Pay". `inverse` for use on the green itself.
export function AlibePayMark({ size = 18, inverse = false }: { size?: number; inverse?: boolean }) {
  const styles = useStyles();
  const green = useAlibePayColor();
  const tile = Math.round(size * 1.35);
  return (
    <View style={styles.mark} accessibilityLabel="Alibe Pay">
      <View style={{ width: tile, height: tile, borderRadius: tile * 0.32, backgroundColor: inverse ? PAY_MINT : green, alignItems: "center", justifyContent: "center" }}>
        <ShieldCheck size={size * 0.82} color={inverse ? "#0A1A13" : "#fff"} strokeWidth={2.4} />
      </View>
      <Text style={[styles.markText, { fontSize: size, color: inverse ? "#fff" : undefined }]}>
        Alibe <Text style={{ color: inverse ? PAY_MINT : green }}>Pay</Text>
      </Text>
    </View>
  );
}

// The chip on listing cards whose seller takes Alibe Pay.
export function AlibePayBadge() {
  const styles = useStyles();
  const green = useAlibePayColor();
  return (
    <View style={styles.badge} accessibilityLabel="Alibe Pay: your money is held until you have the item">
      <ShieldCheck size={11} color={green} strokeWidth={2.6} />
      <Text style={styles.badgeText}>Alibe Pay</Text>
    </View>
  );
}

// Alibe Pay's own surface: deep green-black with a mint accent, so it reads
// as "money, handled safely" and doesn't shout over the rest of the page.
export const PAY_INK = ["#0A1A13", "#0E2D1F"] as const;
export const PAY_MINT = "#46E0A0";

// The flow in one glance: You pay -> Alibe holds -> Seller paid.
export function AlibePayFlow({ compact = false }: { compact?: boolean }) {
  const styles = useStyles();
  const steps = [
    { Icon: CreditCard, label: "You pay" },
    { Icon: Lock, label: "Alibe holds" },
    { Icon: PackageCheck, label: "You get it" },
    { Icon: Banknote, label: "Seller paid" },
  ];
  const dot = compact ? 30 : 38;
  return (
    <View style={styles.flow} accessibilityLabel="You pay, Alibe holds it, you get the item, then the seller is paid">
      {steps.map(({ Icon, label }, i) => (
        <React.Fragment key={label}>
          <View style={styles.flowStep}>
            <View style={[styles.flowDot, { width: dot, height: dot, borderRadius: dot / 2 }, i === 1 && styles.flowDotOn]}>
              <Icon size={compact ? 14 : 17} color={i === 1 ? "#0A1A13" : PAY_MINT} strokeWidth={2.4} />
            </View>
            <Text style={[styles.flowLabel, compact && { fontSize: 10 }]} numberOfLines={1}>
              {label}
            </Text>
          </View>
          {i < steps.length - 1 && <View style={[styles.flowLine, { marginTop: dot / 2 }]} />}
        </React.Fragment>
      ))}
    </View>
  );
}

// "New: Alibe Pay" on Home for the first weeks after launch (the server
// decides how long, see backend/src/alibePay.ts). Opens the Alibe Pay page.
export function AlibePayLaunchPromo({ style }: { style?: object }) {
  const styles = useStyles();
  const navigation = useNavigation<any>();
  const { alibePay } = useSite();
  const { width } = useWindowDimensions();
  if (!alibePay?.promo) return null;
  const wide = width >= 760;
  return (
    <Tap style={[styles.promo, style]} onPress={() => navigation.navigate("AlibePay")} scaleTo={0.99} accessibilityLabel="New: Alibe Pay. Get the item, or your money back. See how it works">
      <LinearGradient colors={[...PAY_INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.promoGlow} />
      <View style={[styles.promoBody, wide && { flexDirection: "row", alignItems: "center" }]}>
        <View style={{ flex: wide ? 1 : undefined, gap: 6 }}>
          <View style={styles.promoTop}>
            <AlibePayMark size={15} inverse />
            <View style={styles.newPill}>
              <Text style={styles.newPillText}>NEW</Text>
            </View>
          </View>
          <Text style={styles.promoTitle}>Get the item, or your money back.</Text>
          <View style={styles.promoCta}>
            <Text style={styles.promoCtaText}>See how it works</Text>
            <ArrowRight size={14} color={PAY_MINT} strokeWidth={2.6} style={rtlFlip} />
          </View>
        </View>
        <View style={[wide ? { flex: 1, maxWidth: 380 } : { marginTop: spacing.sm }]}>
          <AlibePayFlow compact={!wide} />
        </View>
      </View>
    </Tap>
  );
}

const useStyles = makeStyles((colors) => ({
  mark: { flexDirection: "row", alignItems: "center", gap: 7 },
  markText: { fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.2 },
  badge: { flexDirection: "row", alignItems: "center", gap: 3, alignSelf: "flex-start", marginTop: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: `${colors.success}16` },
  badgeText: { fontSize: fontSize.micro, fontWeight: fontWeight.extrabold, color: colors.success },
  promo: { borderRadius: radius.lg, overflow: "hidden", ...cardShadow },
  promoBody: { padding: spacing.md + 4, gap: spacing.md },
  promoGlow: { position: "absolute", right: -40, top: -120, width: 320, height: 320, borderRadius: 160, backgroundColor: "rgba(70,224,160,0.10)" },
  promoTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  newPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: PAY_MINT },
  newPillText: { fontSize: 10, fontWeight: fontWeight.extrabold, color: "#0A1A13", letterSpacing: 0.8 },
  promoTitle: { fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: "#fff", letterSpacing: -0.4, marginTop: 2 },
  promoCta: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" },
  promoCtaText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: PAY_MINT },
  flow: { flexDirection: "row", alignItems: "flex-start" },
  flowStep: { alignItems: "center", gap: 6, width: 78 },
  flowDot: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(70,224,160,0.12)", borderWidth: 1, borderColor: "rgba(70,224,160,0.35)" },
  flowDotOn: { backgroundColor: PAY_MINT, borderColor: PAY_MINT },
  flowLabel: { fontSize: fontSize.caption, fontWeight: fontWeight.semibold, color: "rgba(255,255,255,0.8)", textAlign: "center" },
  flowLine: { flex: 1, height: 1.5, backgroundColor: "rgba(70,224,160,0.35)", marginHorizontal: -14 },
}));
