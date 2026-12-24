import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "../i18n/Text";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Crown, Rocket, ChevronRight, Infinity as InfinityIcon, BarChart3, X } from "lucide-react-native";
import { api, SellerMe } from "../api/client";
import { useAuth } from "../api/AuthContext";
import Tap from "./Tap";
import Mascot from "./Mascot";
import { Reveal } from "./Motion";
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
        <Tap style={styles.banner} onPress={open} scaleTo={0.98} accessibilityLabel="Alibe Premium. See what you get">
          <LinearGradient colors={[...INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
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

  // One plain card: what it is, what you get, what it costs. Perks are a
  // short list, not a grid of little cards.
  const perks = [
    { Icon: Rocket, text: `${me.premiumFreeBoosts} free boosts every month` },
    { Icon: InfinityIcon, text: "No monthly limit on posts" },
    { Icon: BarChart3, text: "Views and saves for each item" },
  ];
  return (
    <View style={style}>
      <Tap style={styles.card} onPress={open} scaleTo={0.985} accessibilityLabel={`Alibe Premium, MVR ${price} a month. ${me.approved ? "See Premium" : "Get verified first"}`}>
        <LinearGradient colors={[...INK]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={styles.head}>
          <Crown size={18} color={GOLD} fill={GOLD} />
          <Text style={styles.title}>Alibe Premium</Text>
          <Text style={styles.price}>
            MVR {price.toLocaleString("en-US")}
            <Text style={styles.per}> a month</Text>
          </Text>
        </View>
        <View style={styles.perks}>
          {perks.map(({ Icon, text }) => (
            <View key={text} style={styles.perk}>
              <Icon size={16} color={GOLD} />
              <Text style={styles.perkText}>{text}</Text>
            </View>
          ))}
        </View>
        <View style={styles.cta}>
          <Text style={styles.ctaText}>{me.approved ? "See Premium" : "Get verified first"}</Text>
          <ChevronRight size={16} color="#14110A" style={rtlFlip} />
        </View>
      </Tap>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { borderRadius: radius.lg, padding: spacing.md + 4, gap: spacing.md, overflow: "hidden", borderWidth: 1, borderColor: "rgba(242,196,107,0.35)", ...cardShadow },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  title: { flex: 1, fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: "#FFF8E8" },
  price: { fontFamily: fonts.display, fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: GOLD },
  per: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: "rgba(255,248,232,0.7)" },
  perks: { gap: spacing.sm },
  perk: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  perkText: { flex: 1, fontSize: fontSize.sm, color: "rgba(255,248,232,0.86)", lineHeight: fontSize.sm * 1.35 },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, height: 44, borderRadius: 22, backgroundColor: GOLD },
  ctaText: { color: "#14110A", fontSize: fontSize.sm, fontWeight: fontWeight.extrabold },
  banner: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, paddingVertical: spacing.sm, paddingLeft: spacing.sm + 2, paddingRight: spacing.lg + 8, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: "rgba(242,196,107,0.35)" },
  bannerStrong: { fontFamily: fonts.display, fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: GOLD },
  bannerText: { fontSize: fontSize.sm, color: "rgba(255,248,232,0.78)", marginTop: 1 },
  bannerClose: { position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
}));
