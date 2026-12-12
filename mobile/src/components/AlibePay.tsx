import React from "react";
import { View, Text } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { ShieldCheck, ChevronRight, Lock, PackageCheck, BadgeCheck } from "lucide-react-native";
import Tap from "./Tap";
import { useSite } from "../api/SiteContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";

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
      <View style={{ width: tile, height: tile, borderRadius: tile * 0.32, backgroundColor: inverse ? "#fff" : green, alignItems: "center", justifyContent: "center" }}>
        <ShieldCheck size={size * 0.82} color={inverse ? green : "#fff"} strokeWidth={2.4} />
      </View>
      <Text style={[styles.markText, { fontSize: size, color: inverse ? "#fff" : undefined }]}>
        Alibe <Text style={{ color: inverse ? "#fff" : green }}>Pay</Text>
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

// "New: Alibe Pay" on Home for the first weeks after launch (the server
// decides how long, see backend/src/alibePay.ts). Opens the Alibe Pay page.
export function AlibePayLaunchPromo({ style }: { style?: object }) {
  const styles = useStyles();
  const navigation = useNavigation<any>();
  const { alibePay } = useSite();
  if (!alibePay?.promo) return null;
  return (
    <Tap style={[styles.promo, style]} onPress={() => navigation.navigate("AlibePay")} scaleTo={0.985} accessibilityLabel="New: Alibe Pay. Find out how it protects you">
      <View style={styles.promoGlow} />
      <View style={styles.promoTop}>
        <AlibePayMark size={17} inverse />
        <View style={styles.newPill}>
          <Text style={styles.newPillText}>NEW</Text>
        </View>
      </View>
      <Text style={styles.promoTitle}>Pay safely. Get the item, or get your money back.</Text>
      <View style={styles.promoPoints}>
        {[
          { Icon: Lock, text: "Alibe holds your money" },
          { Icon: PackageCheck, text: "The seller is paid once you have it" },
          { Icon: BadgeCheck, text: "Refund if it's cancelled" },
        ].map(({ Icon, text }) => (
          <View key={text} style={styles.promoPoint}>
            <Icon size={14} color="#fff" />
            <Text style={styles.promoPointText}>{text}</Text>
          </View>
        ))}
      </View>
      <View style={styles.promoCta}>
        <Text style={styles.promoCtaText}>How it works</Text>
        <ChevronRight size={16} color="#fff" />
      </View>
    </Tap>
  );
}

const useStyles = makeStyles((colors) => ({
  mark: { flexDirection: "row", alignItems: "center", gap: 7 },
  markText: { fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.2 },
  badge: { flexDirection: "row", alignItems: "center", gap: 3, alignSelf: "flex-start", marginTop: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: `${colors.success}16` },
  badgeText: { fontSize: fontSize.micro, fontWeight: fontWeight.extrabold, color: colors.success },
  promo: { borderRadius: radius.lg, padding: spacing.md + 4, gap: spacing.sm + 2, backgroundColor: colors.success, overflow: "hidden", ...cardShadow },
  promoGlow: { position: "absolute", right: -70, top: -70, width: 220, height: 220, borderRadius: 110, backgroundColor: "rgba(255,255,255,0.12)" },
  promoTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  newPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.22)" },
  newPillText: { fontSize: fontSize.micro, fontWeight: fontWeight.extrabold, color: "#fff", letterSpacing: 1 },
  promoTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: "#fff", lineHeight: 24 },
  promoPoints: { gap: 6 },
  promoPoint: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  promoPointText: { fontSize: fontSize.sm, color: "rgba(255,255,255,0.95)", fontWeight: fontWeight.medium },
  promoCta: { flexDirection: "row", alignItems: "center", gap: 2, alignSelf: "flex-start", marginTop: 2, paddingHorizontal: spacing.md, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.2)" },
  promoCtaText: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: "#fff" },
}));
