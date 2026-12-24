import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import { Text } from "../i18n/Text";
import { useLinkTo, useNavigation } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { Moon, MoonStar, Star, Flag, Info, CheckCircle2, AlertTriangle, Sparkles, Sparkle, Gift, Waves, X, ArrowRight, LucideIcon } from "lucide-react-native";
import { Banner, mediaUrl, SeasonTheme } from "../api/client";
import { useSite } from "../api/SiteContext";
import Tap from "./Tap";
import Doodles from "./Doodles";
import { Pop, Reveal, Nudge } from "./Motion";
import { useConfetti } from "./Confetti";
import Fireworks, { FireworkIcon, Harbour } from "./Fireworks";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { haptics } from "../utils/haptics";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, fonts, mix, readableOn, readableOnAll } from "../theme/theme";
import { rtlFlip } from "../utils/rtl";
import type { ArtName } from "./season/art";
import LottieArt from "./season/LottieArt";
import SeasonLights from "./season/SeasonLights";

type Look = {
  Icon: LucideIcon;
  /** The season's colour, for icons and large marks. */
  color: string;
  /** A second colour for the stripe on cards (Independence: the flag's green). */
  second: string;
  /** Draw the icon filled (a solid crescent or star reads better than an outline). */
  filled: boolean;
  /** Little shapes scattered behind Home's greeting while the season is on. */
  motifs: LucideIcon[];
  greeting: string;
  name: string;
  /** Fireworks over the top of Home, in these colours (light page, dark page). */
  bursts?: { light: string[]; dark: string[] };
  /** The greeting chip drawn solid in these colours instead of a soft tint. */
  chip?: { bg: string; ink: string };
  /** What the mascot wears on Home while the season is on. */
  party?: { hat: string; stripe: string; spark: string };
  /** Words in a chat message that set off the season's effect. */
  words?: RegExp;
  /** The season's animation (public/seasons), in these colours (null: its own). */
  art: { name: ArtName; palette?: string[] };
  /** The one-off celebration: in chat, and when the season's mark is tapped. */
  burst: { name: ArtName; palette: string[] };
  /** Bulb colours for the string of lights along the top of screens. */
  lights: string[];
};

const FLAG = ["#D21034", "#007E3A", "#F4F1EE"];
const EID_WORDS = /eid mubarak|eid mubaarak|ޢީދު މުބާރަކް|ޢީދު/i;

// Seasonal looks admins switch on by date (Admin > Promotions > Season).
export const SEASON_LOOK: Record<SeasonTheme, Look> = {
  RAMADAN: {
    Icon: Moon, color: "#C9A227", second: "#1F3A5F", filled: true, motifs: [Moon, Star, Sparkle], greeting: "Ramadan Mubarak", name: "Ramadan",
    words: /ramadan (kareem|mubarak)|ramazan|ރަމަޟާން/i,
    art: { name: "crescent" }, burst: { name: "sparkles", palette: ["#E2B93B", "#F6D77A", "#C9A227"] }, lights: ["#F2C14E", "#F6D77A", "#E2B93B"],
  },
  EID: {
    Icon: Star, color: "#2E9D6E", second: "#C9A227", filled: true, motifs: [Star, Moon, Gift, Sparkle], greeting: "Eid Mubarak", name: "Eid al-Fitr",
    words: EID_WORDS,
    art: { name: "lantern" }, burst: { name: "confetti", palette: ["#2E9D6E", "#C9A227", "#5CC89A", "#F2C14E"] }, lights: ["#2E9D6E", "#F2C14E", "#5CC89A"],
  },
  EID_ADHA: {
    Icon: MoonStar, color: "#2B8A7E", second: "#C9A227", filled: false, motifs: [MoonStar, Star, Gift, Sparkle], greeting: "Eid Mubarak", name: "Eid al-Adha",
    words: EID_WORDS,
    art: { name: "sheep" }, burst: { name: "confetti", palette: ["#2B8A7E", "#C9A227", "#6CC3B5", "#F2C14E"] }, lights: ["#2B8A7E", "#F2C14E", "#6CC3B5"],
  },
  MAWLID: {
    Icon: Sparkles, color: "#3A7D44", second: "#C9A227", filled: false, motifs: [Sparkles, Moon, Star], greeting: "Mawlid Mubarak", name: "Mawlid",
    words: /mawlid|mawlood|milad|މައުލޫދު/i,
    art: { name: "incense" }, burst: { name: "sparkles", palette: ["#3A7D44", "#C9A227", "#8BC34A"] }, lights: ["#3A7D44", "#F2C14E", "#8BC34A"],
  },
  INDEPENDENCE: {
    Icon: Flag, color: "#D21034", second: "#007E3A", filled: false, motifs: [Flag, Moon, Waves, Star], greeting: "Happy Independence Day", name: "Independence Day",
    words: /independence day|happy independence|މިނިވަން/i,
    art: { name: "flag" }, burst: { name: "fireworks", palette: FLAG }, lights: FLAG,
  },
  VICTORY: {
    Icon: Flag, color: "#D21034", second: "#007E3A", filled: false, motifs: [Flag, Star, Waves], greeting: "Happy Victory Day", name: "Victory Day",
    words: /victory day|ނަޞްރު/i,
    art: { name: "flag" }, burst: { name: "fireworks", palette: FLAG }, lights: FLAG,
  },
  REPUBLIC: {
    Icon: Flag, color: "#007E3A", second: "#D21034", filled: false, motifs: [Flag, Star, Moon], greeting: "Happy Republic Day", name: "Republic Day",
    words: /republic day|ޖުމްހޫރީ/i,
    art: { name: "flag" }, burst: { name: "fireworks", palette: FLAG }, lights: FLAG,
  },
  // Midnight over the harbour: fireworks in gold, coral and lagoon blue.
  NEW_YEAR: {
    Icon: FireworkIcon,
    color: "#1D2B64",
    second: "#F2B84B",
    filled: false,
    motifs: [FireworkIcon, Sparkle, MoonStar, Star],
    greeting: "Happy New Year",
    name: "New Year",
    bursts: { light: ["#E89B00", "#F0563A", "#1F86D1", "#E0457B"], dark: ["#F2C14E", "#FF8A6B", "#6CC4FF", "#FF8FB8"] },
    chip: { bg: "#1D2B64", ink: "#F2C14E" },
    party: { hat: "#1D2B64", stripe: "#F2C14E", spark: "#F2A93B" },
    words: /happy new year|happy 20\d\d|new year|aa aharu|އާ އަހަރ/i,
    art: { name: "fireworks", palette: ["#F2C14E", "#FF8A6B", "#6CC4FF", "#FF8FB8"] },
    burst: { name: "fireworks", palette: ["#F2C14E", "#FF8A6B", "#6CC4FF", "#FF8FB8"] },
    lights: ["#F2C14E", "#FF8A6B", "#6CC4FF", "#FF8FB8"],
  },
};

// The season's colours worked out for the current theme, so its text passes
// contrast on the page, on cards and on its own tint (raw Ramadan gold is
// about 2.3:1 on white; it needs darkening to be read).
export function useSeasonLook() {
  const { season } = useSite();
  const { colors } = useTheme();
  if (!season) return null;
  const look = SEASON_LOOK[season.theme];
  const dark = colors.scheme === "dark";
  const tint = dark ? mix(look.color, colors.card, 0.84) : mix(look.color, "#FFFFFF", 0.88);
  return {
    ...look,
    theme: season.theme,
    greetingText: season.greeting || (season.theme === "NEW_YEAR" ? `Happy ${newYear()}` : look.greeting),
    tint,
    border: dark ? mix(look.color, colors.card, 0.6) : mix(look.color, "#FFFFFF", 0.6),
    // Text and small icons in the season colour.
    ink: readableOnAll(look.color, [colors.background, colors.card, tint]),
    // The season colour under white text (event cards).
    fill: readableOn(look.color, "#FFFFFF"),
  };
}

// The year being welcomed: next year in the last months of the year, this
// year in January.
function newYear() {
  const d = new Date();
  return d.getMonth() >= 9 ? d.getFullYear() + 1 : d.getFullYear();
}

const nativeDriver = Platform.OS !== "web";

// A slow, small rock back and forth (the crescent swaying, the flag in a breeze),
// with a quick wiggle on demand. Still under Reduce Motion.
function useSway(degrees: number, period: number) {
  const reduceMotion = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  const kick = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: period, easing: Easing.inOut(Easing.sin), useNativeDriver: nativeDriver }),
        Animated.timing(v, { toValue: -1, duration: period * 2, easing: Easing.inOut(Easing.sin), useNativeDriver: nativeDriver }),
        Animated.timing(v, { toValue: 0, duration: period, easing: Easing.inOut(Easing.sin), useNativeDriver: nativeDriver }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion]);
  const wiggle = () => {
    if (reduceMotion) return;
    kick.setValue(0);
    Animated.sequence([1, -1, 0.6, -0.6, 0].map((toValue) => Animated.timing(kick, { toValue, duration: 90, useNativeDriver: nativeDriver }))).start();
  };
  const style = {
    transform: [
      { rotate: Animated.add(v.interpolate({ inputRange: [-1, 1], outputRange: [-degrees, degrees] }), kick.interpolate({ inputRange: [-1, 1], outputRange: [-22, 22] })).interpolate({ inputRange: [-60, 60], outputRange: ["-60deg", "60deg"] }) },
      { scale: kick.interpolate({ inputRange: [-1, 0, 1], outputRange: [1.18, 1, 1.18] }) },
    ],
  };
  return [style, wiggle] as const;
}

// A small seasonal mark that sits next to the Alibe logo (nothing when no season is on).
// With `celebrate`, tapping it wiggles the mark and showers the season's colours.
export function SeasonalMark({ size = 16, celebrate = false }: { size?: number; celebrate?: boolean }) {
  const look = useSeasonLook();
  const confetti = useConfetti();
  const [sway, wiggle] = useSway(9, 1400);
  if (!look) return null;
  const box = size + 10;
  const face = (
    <View style={{ width: box, height: box, borderRadius: box / 2, backgroundColor: look.tint, borderWidth: 1, borderColor: look.border, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={sway}>
        <look.Icon size={size} color={look.ink} fill={look.filled ? look.ink : "transparent"} />
      </Animated.View>
    </View>
  );
  return (
    <Pop delay={250}>
      {celebrate ? (
        <Tap
          onPress={() => {
            wiggle();
            confetti([look.color, look.second, look.ink, look.tint]);
          }}
          scaleTo={0.85}
          hitSlop={8}
          accessibilityLabel={`${look.greetingText}! Tap to celebrate`}
        >
          {face}
        </Tap>
      ) : (
        <View accessible accessibilityLabel={look.name}>
          {face}
        </View>
      )}
    </Pop>
  );
}

// "Ramadan Mubarak" style greeting chip (Home, above the big hello).
export function SeasonalGreeting({ style }: { style?: object }) {
  const styles = useStyles();
  const look = useSeasonLook();
  const [sway, wiggle] = useSway(6, 1700);
  // A hello wiggle once the chip has popped in.
  useEffect(() => {
    if (!look) return;
    const t = setTimeout(wiggle, 900);
    return () => clearTimeout(t);
  }, [!!look]);
  if (!look) return null;
  return (
    <Pop from={0.7} delay={120} style={[{ alignSelf: "flex-start", maxWidth: "100%" }, style]}>
      <Tap
        style={[styles.greeting, look.chip ? { backgroundColor: look.chip.bg, borderColor: look.chip.bg } : { backgroundColor: look.tint, borderColor: look.border }]}
        onPress={() => {
          haptics.select();
          wiggle();
        }}
        scaleTo={0.95}
        accessibilityLabel={look.greetingText}
      >
        <Animated.View style={sway}>
          <look.Icon size={14} color={look.chip?.ink ?? look.ink} fill={look.filled ? look.ink : "transparent"} />
        </Animated.View>
        <Text style={[styles.greetingText, { color: look.chip?.ink ?? look.ink }]} numberOfLines={1}>
          {look.greetingText}
        </Text>
      </Tap>
    </Pop>
  );
}

// The season's shapes scattered faintly behind a surface (Home's greeting),
// a third of them slowly twinkling.
// Returns `fallback` (or nothing) when no season is on.
export function SeasonalSky({ seed = 5, cell = 70, fallback = null }: { seed?: number; cell?: number; fallback?: React.ReactNode }) {
  const look = useSeasonLook();
  const { colors } = useTheme();
  if (!look) return <>{fallback}</>;
  const dark = colors.scheme === "dark";
  return (
    <>
      {look.bursts ? (
        <Fireworks colors={dark ? look.bursts.dark : look.bursts.light} seed={seed} count={3} opacity={dark ? 0.85 : 0.75} maxSize={150} from={0.55} to={1} />
      ) : (
        <Doodles color={look.ink} icons={look.motifs} sparks={false} twinkle opacity={dark ? 0.16 : 0.12} cell={cell} seed={seed} />
      )}
    </>
  );
}

const TONE = { INFO: Info, SUCCESS: CheckCircle2, WARNING: AlertTriangle, CELEBRATE: Sparkles } as const;

// Admin banners for this part of the app: Home shows everyone + buyers,
// seller screens show everyone + sellers. Each can be closed (remembered).
export function SiteBanners({ place, style }: { place: "home" | "seller"; style?: object }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { banners } = useSite();
  const linkTo = useLinkTo();
  const [closed, setClosed] = useState<string[] | null>(null);
  useEffect(() => {
    AsyncStorage.getItem("alibe.closedBanners")
      .then((v) => setClosed(v ? JSON.parse(v) : []))
      .catch(() => setClosed([]));
  }, []);
  if (!closed) return null;
  const shown = banners.filter((b) => !closed.includes(b.id) && (b.audience === "EVERYONE" || (place === "home" ? b.audience === "BUYERS" : b.audience === "SELLERS")));
  if (!shown.length) return null;
  const close = (b: Banner) => {
    const next = [...closed, b.id].slice(-50);
    setClosed(next);
    AsyncStorage.setItem("alibe.closedBanners", JSON.stringify(next)).catch(() => {});
  };
  const tint = (t: Banner["tone"]) => (t === "SUCCESS" ? colors.success : t === "WARNING" ? colors.gold : t === "CELEBRATE" ? colors.primary : colors.verified);
  const open = (link: string) => {
    if (link.startsWith("/")) linkTo(link);
    else if (typeof window !== "undefined") window.open(link, "_blank", "noopener");
  };
  return (
    <View style={[{ gap: spacing.sm }, style]}>
      {shown.map((b) => {
        const Icon = TONE[b.tone];
        const c = tint(b.tone);
        return (
          <View key={b.id} style={[styles.banner, { backgroundColor: `${c}14`, borderColor: `${c}44` }]} accessibilityRole="alert">
            <Icon size={18} color={c} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.bannerText}>{b.message}</Text>
              {!!b.link && (
                <Tap onPress={() => open(b.link!)} scaleTo={0.97} style={styles.bannerLink}>
                  <Text style={[styles.bannerLinkText, { color: c }]}>{b.linkLabel || "Learn more"}</Text>
                  <ArrowRight size={13} color={c} style={rtlFlip} />
                </Tap>
              )}
            </View>
            <Tap onPress={() => close(b)} hitSlop={10} scaleTo={0.9} accessibilityLabel="Close">
              <X size={16} color={colors.textMuted} />
            </Tap>
          </View>
        );
      })}
    </View>
  );
}

// Running events as cards on Home ("Eid sale: shop now").
export function EventCards({ style }: { style?: object }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { events } = useSite();
  const look = useSeasonLook();
  const navigation = useNavigation<any>();
  if (!events.length) return null;
  // White text sits on this, so it uses the contrast-safe fill, not the raw colour.
  const accent = look ? look.fill : colors.primaryFill;
  return (
    <View style={[{ gap: spacing.sm + 4 }, style]}>
      {events.map((e, i) => (
        <Reveal key={e.id} delay={i * 90}>
        <Tap
          style={[styles.event, { backgroundColor: accent }]}
          onPress={() => navigation.navigate("Tabs", { screen: "SearchTab", params: { ...(e.searchText ? { q: e.searchText } : {}), ...(e.categorySlug ? { categorySlug: e.categorySlug } : {}) } })}
          scaleTo={0.98}
          accessibilityLabel={`${e.title}. Shop now`}
        >
          {e.image ? (
            <>
              <Image source={{ uri: mediaUrl(e.image) }} style={styles.eventImage} contentFit="cover" />
              <View style={styles.eventShade} />
            </>
          ) : (
            look && (
              <>
                {look.bursts ? (
                  <>
                    <Fireworks colors={look.bursts.dark} seed={e.id.length} count={3} opacity={0.9} maxSize={110} from={0.5} to={1} />
                    <Harbour colors={look.bursts.dark} />
                  </>
                ) : (
                  <Doodles color="#FFFFFF" icons={look.motifs} sparks={false} twinkle opacity={0.16} cell={62} seed={e.id.length + 3} />
                )}
              </>
            )
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.eventTitle}>{e.title}</Text>
            {!!e.subtitle && <Text style={styles.eventSub}>{e.subtitle}</Text>}
            <Text style={styles.eventWhen}>Until {new Date(`${e.endsOn}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</Text>
          </View>
          <View style={styles.eventCta}>
            <Text style={[styles.eventCtaText, { color: accent }]}>Shop now</Text>
            <Nudge distance={3}>
              <ArrowRight size={16} color={accent} style={rtlFlip} />
            </Nudge>
          </View>
        </Tap>
        </Reveal>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  greeting: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 30, borderRadius: 15, borderWidth: 1 },
  greetingText: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold },
  banner: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm + 2, padding: spacing.sm + 4, borderRadius: radius.lg, borderWidth: 1 },
  bannerText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text, lineHeight: 19 },
  bannerLink: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" },
  bannerLinkText: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold },
  event: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md + 4, borderRadius: radius.lg, overflow: "hidden", minHeight: 110, ...cardShadow },
  eventImage: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  eventShade: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.38)" },
  eventWhen: { marginTop: 2, fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: "rgba(255,255,255,0.92)" },
  eventTitle: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: "#fff" },
  eventSub: { fontSize: fontSize.sm, color: "rgba(255,255,255,0.92)", lineHeight: 19 },
  eventCta: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, height: 40, borderRadius: 20, backgroundColor: "#fff" },
  eventCtaText: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold },
}));

// The season's lights strung along the top of a surface (screen headers,
// the website's top bar, Home). Nothing when no season is on.
export function SeasonGarland({ style }: { style?: object }) {
  const look = useSeasonLook();
  const { colors } = useTheme();
  if (!look) return null;
  return <SeasonLights colors={look.lights} wire={colors.scheme === "dark" ? "rgba(255,255,255,0.28)" : "rgba(60,50,40,0.32)"} style={style} />;
}

// The season's animation (the crescent, a lantern, the flag...), for Home.
export function SeasonArt({ size = 84, style }: { size?: number; style?: object }) {
  const look = useSeasonLook();
  if (!look) return null;
  return <LottieArt name={look.art.name} palette={look.art.palette} style={[{ width: size, height: size }, style]} />;
}

// The season's celebration over the whole screen, played once.
export function SeasonBurst({ onDone }: { onDone: () => void }) {
  const look = useSeasonLook();
  useEffect(() => {
    const t = setTimeout(onDone, 4500); // in case the animation never reports its end
    return () => clearTimeout(t);
  }, []);
  if (!look) return null;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="none">
      <LottieArt name={look.burst.name} palette={look.burst.palette} loop={false} fit="cover" onFinish={onDone} style={{ flex: 1 }} />
    </View>
  );
}

// The season's celebration across the whole chat when someone sends the
// season's words ("Eid Mubarak", "Happy New Year"), the way messaging apps
// do. Watches the newest message; returns the overlay to render last.
export function useChatSeasonEffect(lastText: string | undefined, lastId: string | undefined) {
  const look = useSeasonLook();
  const reduceMotion = useReducedMotion();
  const [on, setOn] = useState(false);
  const seen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!lastId) return;
    const first = seen.current === undefined;
    if (seen.current === lastId) return;
    seen.current = lastId;
    // Only for a message that arrives while the chat is open, not old ones.
    if (first || reduceMotion || !look?.words || !lastText || !look.words.test(lastText)) return;
    setOn(true);
    haptics.success();
  }, [lastId]);
  if (!on || !look) return null;
  return <SeasonBurst onDone={() => setOn(false)} />;
}
