import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "../i18n/Text";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Crown, Rocket, Sparkles, ChevronRight, Infinity as InfinityIcon, BarChart3, X } from "lucide-react-native";
import { api, SellerMe } from "../api/client";
import { useAuth } from "../api/AuthContext";
import Tap from "./Tap";
import Mascot from "./Mascot";
import Doodles from "./Doodles";
import { Reveal } from "./Motion";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { makeStyles } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, fonts } from "../theme/theme";
import { rtlFlip } from "../utils/rtl";

// One fetch of the seller's standing shared by every promo on screen, kept
// for a minute.
let cached: { at: number; userId: string; me: SellerMe } | null = null;
export function useSellerStanding() {
  const { user } = useAuth();
  const [me, setMe] = useState<SellerMe | null>(cached && cached.userId === user?.id ? cached.me : null);
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      if (cached && cached.userId === user.id && Date.now() - cached.at < 60_000) return setMe(cached.me);
      api
        .sellerMe()
        .then((m) => {
          cached = { at: Date.now(), userId: user.id, me: m };
          setMe(m);
        })
        .catch(() => {});
    }, [user?.id])
  );
  return me;
}

// A slow band of light that passes over the card every few seconds, like
// light catching a metal card. Off with Reduce Motion.
function Sheen({ width = 600 }: { width?: number }) {
  const reduceMotion = useReducedMotion();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(2600),
        Animated.timing(x, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: Platform.OS !== "web" }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, x]);
  if (reduceMotion) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: "absolute", top: -60, bottom: -60, width: 90, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-160, width + 60] }) }, { rotate: "18deg" }] }}
    >
      <LinearGradient colors={["rgba(255,236,190,0)", "rgba(255,236,190,0.16)", "rgba(255,236,190,0)"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
    </Animated.View>
  );
}

const INK = ["#14110A", "#2B2312"] as const;
const GOLD = "#F2C46B";
const HIDE_KEY = "alibe.premiumBannerHiddenUntil";

// "Go Premium": shown to sellers who don't have it. `card` is the full pitch;
// `banner` is one line for list screens, and can be closed for two weeks.
// `style` is for spacing around it; nothing is drawn (and no gap left) when hidden.
export default function PremiumPromo({ variant = "card", style }: { variant?: "card" | "banner"; style?: object }) {
  const styles = useStyles();
  const navigation = useNavigation<any>();
  const me = useSellerStanding();
  const [width, setWidth] = useState(360);
  const [hidden, setHidden] = useState(variant === "banner");
  useEffect(() => {
    if (variant !== "banner") return;
    AsyncStorage.getItem(HIDE_KEY)
      .then((v) => setHidden(!!v && Number(v) > Date.now()))
      .catch(() => setHidden(false));
  }, [variant]);
  if (!me || me.premium || hidden) return null;
  const price = me.prices.premiumMonthly;
  const open = () => navigation.navigate(me.approved ? "SellerAccount" : "Verify");
  const close = () => {
    setHidden(true);
    AsyncStorage.setItem(HIDE_KEY, String(Date.now() + 14 * 86400000)).catch(() => {});
  };

  if (variant === "banner") {
    return (
      <Reveal style={style}>
        <Tap style={styles.banner} onPress={open} scaleTo={0.98} accessibilityLabel="Alibe Premium. See what you get" onLayout={(e: any) => setWidth(e.nativeEvent.layout.width)}>
          <LinearGradient colors={[...INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Sheen width={width} />
          <Mascot pose="wave" size={46} color={GOLD} crown={GOLD} />
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerStrong}>Alibe Premium</Text>
            <Text style={styles.bannerText} numberOfLines={1}>
              {me.premiumFreeBoosts} free boosts every month
            </Text>
          </View>
          <ChevronRight size={18} color={GOLD} style={rtlFlip} />
          <Tap style={styles.bannerClose} onPress={close} hitSlop={10} accessibilityLabel="Hide for now" nested>
            <X size={14} color="rgba(255,255,255,0.55)" />
          </Tap>
        </Tap>
      </Reveal>
    );
  }

  const perks = [
    { Icon: Rocket, title: `${me.premiumFreeBoosts} free boosts`, text: "Every month, 7 days each" },
    { Icon: Sparkles, title: "Near the top", text: "Your 3 newest, for a week" },
    { Icon: InfinityIcon, title: "No post limit", text: "Others stop at 30 a month" },
    { Icon: BarChart3, title: "See who's looking", text: "Views and saves per item" },
  ];
  return (
    <Reveal style={style}>
      <Tap style={styles.card} onPress={open} scaleTo={0.985} accessibilityLabel="Alibe Premium. See what you get" onLayout={(e: any) => setWidth(e.nativeEvent.layout.width)}>
        <LinearGradient colors={[...INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <Doodles color={GOLD} opacity={0.06} icons={[Crown, Rocket, Sparkles, BarChart3]} cell={58} seed={9} />
        <Sheen width={width} />
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 6 }}>
            <View style={styles.tag}>
              <Crown size={12} color="#14110A" fill="#14110A" />
              <Text style={styles.tagText}>Alibe Premium</Text>
            </View>
            <Text style={styles.title}>Sell faster.{"\n"}Stand out.</Text>
          </View>
          <Mascot pose="celebrate" size={92} color={GOLD} crown={GOLD} />
        </View>
        <View style={styles.perks}>
          {perks.map(({ Icon, title, text }, i) => (
            <Reveal key={title} delay={120 + i * 90} style={styles.perkWrap}>
              <View style={styles.perk}>
                <Icon size={16} color={GOLD} />
                <Text style={styles.perkTitle} numberOfLines={1}>
                  {title}
                </Text>
                <Text style={styles.perkText} numberOfLines={2}>
                  {text}
                </Text>
              </View>
            </Reveal>
          ))}
        </View>
        <View style={styles.foot}>
          <Text style={styles.price}>
            MVR {price.toLocaleString("en-US")}
            <Text style={styles.per}> a month</Text>
          </Text>
          <View style={styles.cta}>
            <Text style={styles.ctaText}>{me.approved ? "See Premium" : "Get verified first"}</Text>
            <ChevronRight size={16} color="#14110A" style={rtlFlip} />
          </View>
        </View>
      </Tap>
    </Reveal>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { borderRadius: radius.lg, padding: spacing.md + 4, gap: spacing.md, overflow: "hidden", borderWidth: 1, borderColor: "rgba(242,196,107,0.35)", ...cardShadow },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  tag: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: GOLD },
  tagText: { fontSize: fontSize.caption, fontWeight: fontWeight.extrabold, color: "#14110A" },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 31, fontWeight: fontWeight.extrabold, color: "#FFF8E8", letterSpacing: -0.6 },
  perks: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  perkWrap: { width: "48%", flexGrow: 1 },
  perk: { padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: "rgba(255,248,232,0.06)", borderWidth: 1, borderColor: "rgba(242,196,107,0.18)", gap: 3 },
  perkTitle: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: "#FFF8E8", marginTop: 4 },
  perkText: { fontSize: fontSize.caption, color: "rgba(255,248,232,0.65)", lineHeight: fontSize.caption * 1.35 },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, flexWrap: "wrap" },
  price: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: GOLD },
  per: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: "rgba(255,248,232,0.6)" },
  cta: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.md + 2, height: 42, borderRadius: 21, backgroundColor: GOLD },
  ctaText: { color: "#14110A", fontSize: fontSize.sm, fontWeight: fontWeight.extrabold },
  banner: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, paddingVertical: spacing.sm, paddingLeft: spacing.sm + 2, paddingRight: spacing.lg + 8, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: "rgba(242,196,107,0.35)" },
  bannerStrong: { fontFamily: fonts.display, fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: GOLD },
  bannerText: { fontSize: fontSize.sm, color: "rgba(255,248,232,0.78)", marginTop: 1 },
  bannerClose: { position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
}));
