import React, { useEffect, useRef } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Store as StoreIcon, Watch, Headphones, Shirt, Users } from "lucide-react-native";
import { Text } from "../i18n/Text";
import Doodles from "./Doodles";
import { Reveal } from "./Motion";
import { SellerBadgeIcon } from "./Badges";
import { mediaUrl } from "../api/client";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts, cardShadow } from "../theme/theme";
import { useReducedMotion } from "../hooks/useReducedMotion";

// A small picture of a store page on Alibe: cover band, logo, name with the
// Store badge, its link, three products and a Follow button. On Home it's a
// generic shop; on the store application it fills in with the business's own
// name and logo as they type, so they see what they're getting. It floats
// gently (off with Reduce Motion).
export const storeSlug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "your-shop";

const PRODUCTS = [
  { Icon: Headphones, price: "1,450" },
  { Icon: Watch, price: "890" },
  { Icon: Shirt, price: "320" },
];

export default function StorefrontPreview({ name, logoUri, width = 300, float = true }: { name?: string; logoUri?: string | null; width?: number; float?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!float || reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(y, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(y, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== "web" }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [float, reduceMotion, y]);

  const shown = name?.trim() || "Your shop";
  const initials = shown
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <Animated.View
      style={[styles.card, { width, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }] }]}
      accessibilityLabel={`Preview of ${shown} on Alibe`}
    >
      <LinearGradient colors={[colors.primaryFill, colors.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cover}>
        <Doodles color="#fff" opacity={0.16} cell={44} seed={shown.length + 3} />
      </LinearGradient>
      <View style={styles.body}>
        <View style={styles.logo}>
          {logoUri ? (
            <Image source={{ uri: mediaUrl(logoUri) }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
          ) : initials ? (
            <Text style={styles.initials}>{initials}</Text>
          ) : (
            <StoreIcon size={22} color={colors.primaryText} />
          )}
        </View>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {shown}
          </Text>
          <SellerBadgeIcon badge="STORE" size={15} />
        </View>
        <Text style={styles.link} numberOfLines={1}>
          alibe.online/store/{storeSlug(shown)}
        </Text>
        <View style={styles.metaRow}>
          <View style={styles.follow}>
            <Users size={12} color="#fff" />
            <Text style={styles.followText}>Follow</Text>
          </View>
          <Text style={styles.meta}>Delivers to every atoll</Text>
        </View>
        <View style={styles.grid}>
          {PRODUCTS.map(({ Icon, price }, i) => (
            <Reveal key={price} delay={200 + i * 110} style={{ flex: 1 }}>
              <View style={styles.tile}>
                <View style={styles.tileWell}>
                  <Icon size={20} color={colors.primaryText} strokeWidth={1.8} />
                </View>
                <Text style={styles.tilePrice}>MVR {price}</Text>
              </View>
            </Reveal>
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { borderRadius: radius.lg + 2, backgroundColor: colors.card, overflow: "hidden", borderWidth: 1, borderColor: colors.border, ...cardShadow },
  cover: { height: 62, overflow: "hidden" },
  body: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  logo: {
    width: 54,
    height: 54,
    borderRadius: 16,
    marginTop: -28,
    backgroundColor: colors.primaryTint,
    borderWidth: 3,
    borderColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  initials: { fontFamily: fonts.display, fontSize: 20, fontWeight: fontWeight.extrabold, color: colors.primaryText },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: spacing.xs + 2 },
  name: { flexShrink: 1, fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.3 },
  link: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
  follow: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: colors.primaryFill },
  followText: { color: "#fff", fontSize: fontSize.caption, fontWeight: fontWeight.bold },
  meta: { fontSize: fontSize.caption, color: colors.textMuted, flexShrink: 1 },
  grid: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm + 2 },
  tile: { gap: 4 },
  tileWell: { aspectRatio: 1, borderRadius: radius.md, backgroundColor: colors.photoWell, alignItems: "center", justifyContent: "center" },
  tilePrice: { fontSize: fontSize.caption, fontWeight: fontWeight.extrabold, color: colors.text, fontVariant: ["tabular-nums"] },
}));
