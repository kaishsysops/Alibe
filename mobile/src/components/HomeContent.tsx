import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { ArrowUpRight, ArrowRight, BadgeCheck, Infinity as InfinityIcon, Link2, Ship, Truck, Handshake, TrendingDown, Sunrise, PackageCheck, Sparkles, ThumbsUp, Wrench, Gift, LucideIcon } from "lucide-react-native";
import { Text } from "../i18n/Text";
import Tap from "./Tap";
import { Reveal, CountUp, Pop } from "./Motion";
import { useSeasonLook } from "./Seasonal";
import Doodles from "./Doodles";
import Mascot, { MascotPose } from "./Mascot";
import MaldivesMap from "./MaldivesMap";
import StorefrontPreview from "./StorefrontPreview";
import { PAY_INK, PAY_MINT, PayDoodles } from "./AlibePay";
import { api, Atoll, Category } from "../api/client";
import { categoryLook } from "../theme/categoryIcons";
import type { CategoryTree } from "../utils/categoryTree";
import { useAuth } from "../api/AuthContext";
import { useAlibePayVisible } from "../api/SiteContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts, conditionColors, readableOn } from "../theme/theme";
import { rtlFlip } from "../utils/rtl";
import { openSignIn } from "../hooks/useSignInGate";

// Content between Home's item rails, so it reads like a magazine and not
// only a grid: price bands, places, and short guides told by the mascot.

function Section({ title, subtitle, pad, children }: { title: string; subtitle?: string; pad: number; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <View style={{ paddingHorizontal: pad, marginBottom: spacing.sm + 2 }}>
        <Text style={styles.title}>{title}</Text>
        {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      {children}
    </View>
  );
}

// A row of cards: scrolls sideways on phones; on desktop (`grid`), a grid
// that fits the column and shows every card, since a mouse can't easily
// scroll sideways and the last card would sit cut off at the edge.
const GAP = spacing.sm + 4;
export function CardRow<T>({ items, grid, pad, cardWidth, minWidth = 150, render }: { items: T[]; grid?: boolean; pad: number; cardWidth: number; minWidth?: number; render: (item: T, i: number, width: number) => React.ReactNode }) {
  const [w, setW] = useState(0);
  if (!grid) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: pad, gap: GAP }}>
        {items.map((item, i) => render(item, i, cardWidth))}
      </ScrollView>
    );
  }
  // As many columns as fit at the minimum width; a row never ends with one
  // card on its own (six cards: 6, or 3 + 3).
  let cols = Math.max(1, Math.min(items.length, Math.floor((w + GAP) / (minWidth + GAP))));
  if (cols < items.length) cols = Math.ceil(items.length / Math.ceil(items.length / cols));
  const width = cols ? Math.floor((w - GAP * (cols - 1)) / cols) : cardWidth;
  return (
    <View style={{ marginHorizontal: pad, flexDirection: "row", flexWrap: "wrap", gap: GAP }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && items.map((item, i) => render(item, i, width))}
    </View>
  );
}

// "Great finds under": four bold blocks, each a price cap for search. During
// Eid and New Year it becomes "Gifts under", led by the season's colour.
const BANDS = [250, 500, 1000, 5000];
export function PriceBands({ pad, onOpen, cardWidth = 150, grid }: { pad: number; onOpen: (maxPrice: number) => void; cardWidth?: number; grid?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const season = useSeasonLook();
  const gifting = season && (season.theme === "EID" || season.theme === "NEW_YEAR");
  // Each block in a different weight of the person's own colour, plus gold
  // and ink, so the row has rhythm but still feels like their app.
  const looks = [
    { bg: season ? season.fill : colors.primaryFill, ink: "#FFFFFF", doodle: "#FFFFFF" },
    { bg: colors.gold, ink: colors.onGold, doodle: colors.onGold },
    { bg: colors.text, ink: colors.inverseText, doodle: colors.inverseText },
    { bg: colors.primaryTint, ink: colors.primaryText, doodle: colors.primaryText },
  ];
  return (
    <Section
      title={gifting ? `${season!.name} gifts under` : "Great finds under"}
      subtitle={gifting ? "Something for everyone, at every budget." : "Good things don't have to cost much."}
      pad={pad}
    >
      <CardRow
        items={BANDS}
        grid={grid}
        pad={pad}
        cardWidth={cardWidth}
        render={(n, i, width) => {
          const look = looks[i % looks.length];
          return (
            <Reveal key={n} from="right" delay={i * 70}>
            <Tap style={[styles.band, { width, backgroundColor: look.bg }]} onPress={() => onOpen(n)} scaleTo={0.96} accessibilityRole="link" accessibilityLabel={`Things under MVR ${n.toLocaleString("en-US")}`}>
              <Doodles color={look.doodle} opacity={0.12} cell={48} seed={30 + i} icons={i === 0 && season ? season.motifs : undefined} sparks={!(i === 0 && season)} twinkle={i === 0 && !!season} />
              <Text style={[styles.bandKicker, { color: look.ink }]}>Under</Text>
              <CountUp to={n} style={[styles.bandPrice, { color: look.ink }]} duration={700 + i * 150} />
              <View style={styles.bandFoot}>
                <Text style={[styles.bandCurrency, { color: look.ink }]}>MVR</Text>
                <View style={[styles.bandArrow, { borderColor: look.ink }]}>
                  <ArrowUpRight size={15} color={look.ink} strokeWidth={2.6} style={rtlFlip} />
                </View>
              </View>
            </Tap>
            </Reveal>
          );
        }}
      />
    </Section>
  );
}

// One bold block in the "Great finds under" family: a short kicker, a big
// word, a line under it, and an icon that floats in the corner.
type Block = { key: string; kicker: string; big: string; line: string; Icon: LucideIcon; bg: string; ink: string; onPress: () => void };
function BoldBlocks({ blocks, width: cardWidth, pad, seed, grid }: { blocks: Block[]; width: number; pad: number; seed: number; grid?: boolean }) {
  const styles = useStyles();
  return (
    <CardRow
      items={blocks}
      grid={grid}
      pad={pad}
      cardWidth={cardWidth}
      minWidth={200}
      render={(b, i, width) => {
        const long = blocks.some((x) => x.big.length > 7) && width < 200;
        return (
        <Reveal key={b.key} from="right" delay={i * 70}>
          <Tap style={[styles.band, styles.block, { width, backgroundColor: b.bg }]} onPress={b.onPress} scaleTo={0.96} accessibilityRole="link" accessibilityLabel={`${b.big}. ${b.line}`}>
            <Doodles color={b.ink} opacity={0.1} cell={50} seed={seed + i} />
            <View style={styles.blockIcon} pointerEvents="none">
              <Pop delay={200 + i * 90} from={0.3}>
                <b.Icon size={34} color={b.ink} strokeWidth={2.2} />
              </Pop>
            </View>
            <Text style={[styles.bandKicker, { color: b.ink }]}>{b.kicker}</Text>
            <View style={{ gap: 2 }}>
              {/* A row with a long word ("Like new") steps down a size together, so
                  it fits and the row stays even; adjustsFontSizeToFit doesn't
                  work on the web. */}
              <Text style={[styles.blockBig, long && styles.blockBigLong, { color: b.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {b.big}
              </Text>
              <View style={styles.bandFoot}>
                <Text style={[styles.blockLine, { color: b.ink }]} numberOfLines={2}>
                  {b.line}
                </Text>
                <View style={[styles.bandArrow, { borderColor: b.ink }]}>
                  <ArrowUpRight size={15} color={b.ink} strokeWidth={2.6} style={rtlFlip} />
                </View>
              </View>
            </View>
          </Tap>
        </Reveal>
        );
      }}
    />
  );
}

// "Shop by condition": one block per condition, each in its own colour (the
// same colours as the condition labels on items).
export type HomeFilter = { condition?: string; postedWithin?: string; reduced?: boolean; freeDelivery?: boolean; delivery?: string; sort?: string };
export function ConditionBlocks({ pad, onOpen, cardWidth = 160, grid }: { pad: number; onOpen: (f: HomeFilter) => void; cardWidth?: number; grid?: boolean }) {
  const fill = (c: string) => readableOn(conditionColors[c], "#FFFFFF");
  const blocks: Block[] = [
    { key: "NEW", kicker: "Brand", big: "New", line: "Still in the box", Icon: PackageCheck },
    { key: "LIKE_NEW", kicker: "Barely used", big: "Like new", line: "Hard to tell apart", Icon: Sparkles },
    { key: "GOOD", kicker: "Works great", big: "Good", line: "A little wear, a lot less", Icon: ThumbsUp },
    { key: "FAIR", kicker: "Fixer-uppers", big: "Fair", line: "Lowest prices", Icon: Wrench },
  ].map((b) => ({ ...b, bg: fill(b.key), ink: "#FFFFFF", onPress: () => onOpen({ condition: b.key }) }));
  return (
    <Section title="Shop by condition" subtitle="From still-in-the-box to fixer-upper." pad={pad}>
      <BoldBlocks blocks={blocks} width={cardWidth} pad={pad} seed={60} grid={grid} />
    </Section>
  );
}

// "Ways to shop": just posted, price dropped, and the three ways things get
// from seller to buyer.
export function WaysToShop({ pad, onOpen, cardWidth = 160, grid }: { pad: number; onOpen: (f: HomeFilter) => void; cardWidth?: number; grid?: boolean }) {
  const { colors } = useTheme();
  const looks = [
    { bg: colors.text, ink: colors.inverseText },
    { bg: colors.primaryFill, ink: "#FFFFFF" },
    { bg: colors.scheme === "dark" ? "#0F2230" : "#E3F1F6", ink: colors.scheme === "dark" ? "#8FD3EA" : "#0B5A74" },
    { bg: colors.gold, ink: colors.onGold },
    { bg: colors.primaryTint, ink: colors.primaryText },
    { bg: colors.scheme === "dark" ? "#12291F" : "#E2F5EA", ink: colors.scheme === "dark" ? "#7FDCA8" : "#14683D" },
  ];
  const blocks: Block[] = [
    { key: "today", kicker: "Just posted", big: "Today", line: "Listed in the last 24 hours", Icon: Sunrise, f: { postedWithin: "1" } },
    { key: "drop", kicker: "Price dropped", big: "Cheaper", line: "Sellers lowered the price", Icon: TrendingDown, f: { reduced: true } },
    { key: "free", kicker: "Sent for", big: "Free", line: "Free delivery by ferry or courier", Icon: Gift, f: { freeDelivery: true } },
    { key: "ferry", kicker: "Sent by", big: "Ferry", line: "Shop from any island", Icon: Ship, f: { delivery: "FERRY" } },
    { key: "courier", kicker: "Brought by", big: "Courier", line: "Delivered to your door", Icon: Truck, f: { delivery: "COURIER" } },
    { key: "pickup", kicker: "Meet up for", big: "Pickup", line: "See it before you pay", Icon: Handshake, f: { delivery: "PICKUP" } },
  ].map(({ f, ...b }, i) => ({ ...b, ...looks[i % looks.length], onPress: () => onOpen(f) }));
  return (
    <Section title="Ways to shop" subtitle="Fresh, cheaper, or brought to you." pad={pad}>
      <BoldBlocks blocks={blocks} width={cardWidth} pad={pad} seed={80} grid={grid} />
    </Section>
  );
}

// "Popular right now": the subcategories with the most for sale, each a bold
// block in its branch's colour with the real count counting up.
export function PopularCategories({ pad, categories, tree, onOpen, cardWidth = 160, grid }: { pad: number; categories: Category[]; tree: CategoryTree; onOpen: (c: Category) => void; cardWidth?: number; grid?: boolean }) {
  const styles = useStyles();
  const top = categories
    .filter((c) => c.parentId && (c.listingCount ?? 0) >= 3)
    .sort((a, b) => (b.listingCount ?? 0) - (a.listingCount ?? 0))
    .slice(0, 6);
  if (top.length < 3) return null;
  return (
    <Section title="Popular right now" subtitle="Where the most is for sale this week." pad={pad}>
      <CardRow
        items={top}
        grid={grid}
        pad={pad}
        cardWidth={cardWidth}
        render={(c, i, width) => {
          const look = categoryLook(c, tree);
          const bg = readableOn(look.color, "#FFFFFF");
          return (
            <Reveal key={c.id} from="right" delay={i * 70}>
              <Tap style={[styles.band, styles.block, { width, backgroundColor: bg }]} onPress={() => onOpen(c)} scaleTo={0.96} accessibilityRole="link" accessibilityLabel={`${c.name}, ${c.listingCount} for sale`}>
                <Doodles color="#FFFFFF" opacity={0.1} cell={50} seed={100 + i} />
                <View style={styles.blockIcon} pointerEvents="none">
                  <Pop delay={200 + i * 90} from={0.3}>
                    <look.Icon size={34} color="#FFFFFF" strokeWidth={2.2} />
                  </Pop>
                </View>
                <Text style={[styles.bandKicker, { color: "#FFFFFF" }]}>{i === 0 ? "Most listed" : `No. ${i + 1}`}</Text>
                <View style={{ gap: 2 }}>
                  <CountUp to={c.listingCount ?? 0} style={[styles.blockBig, { color: "#FFFFFF", fontVariant: ["tabular-nums"] }]} duration={700 + i * 120} />
                  <View style={styles.bandFoot}>
                    <Text style={[styles.blockLine, { color: "#FFFFFF" }]} numberOfLines={2}>
                      {c.name}
                    </Text>
                    <View style={[styles.bandArrow, { borderColor: "#FFFFFF" }]}>
                      <ArrowUpRight size={15} color="#FFFFFF" strokeWidth={2.6} style={rtlFlip} />
                    </View>
                  </View>
                </View>
              </Tap>
            </Reveal>
          );
        }}
      />
    </Section>
  );
}

// "Shop by island": a few well-known places, each with its atoll lit up on
// a small map of the Maldives. Opens search filtered to that atoll.
const PLACES: { code: string; place: string }[] = [
  { code: "KAA", place: "Malé & around" },
  { code: "ADD", place: "Addu City" },
  { code: "GN", place: "Fuvahmulah" },
  { code: "HDH", place: "Kulhudhuffushi" },
  { code: "LAA", place: "Laamu" },
  { code: "BAA", place: "Baa" },
];
export function ShopByIsland({ pad, onOpen, cardWidth = 132, grid }: { pad: number; onOpen: (atoll: Atoll) => void; cardWidth?: number; grid?: boolean }) {
  const styles = useStyles();
  const [atolls, setAtolls] = useState<Atoll[]>([]);
  useEffect(() => {
    api.atolls().then(setAtolls).catch(() => {});
  }, []);
  const codes = useMemo(() => atolls.map((a) => a.code), [atolls]);
  const cards = PLACES.map((p) => ({ ...p, atoll: atolls.find((a) => a.code === p.code) })).filter((p) => !!p.atoll);
  if (!cards.length) return null;
  return (
    <Section title="Shop by island" subtitle="From Haa Alifu to Addu." pad={pad}>
      <CardRow
        items={cards}
        grid={grid}
        pad={pad}
        cardWidth={cardWidth}
        minWidth={130}
        render={({ code, place, atoll }, i, width) => {
          const mapH = Math.round(width * 1.05);
          return (
          <Reveal key={code} from="right" delay={i * 70}>
          <Tap style={[styles.island, { width }]} onPress={() => onOpen(atoll!)} scaleTo={0.96} accessibilityRole="link" accessibilityLabel={`Shop in ${place}`}>
            <View style={[styles.islandMap, { height: mapH }]} pointerEvents="none">
              <MaldivesMap width={width - 16} height={mapH - 8} codes={codes} selected={code} thumbnail />
            </View>
            <Text style={styles.islandPlace} numberOfLines={1}>
              {place}
            </Text>
            <Text style={styles.islandAtoll} numberOfLines={1}>
              {atoll!.name}
            </Text>
          </Tap>
          </Reveal>
          );
        }}
      />
    </Section>
  );
}

// "Alibe guides": the how-tos, each told by the mascot in a fitting pose.
type Guide = { key: string; title: string; text: string; pose: MascotPose; to: [string, object?]; pay?: boolean };
export function Guides({ pad, cardWidth = 270 }: { pad: number; cardWidth?: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const payVisible = useAlibePayVisible(user);
  const guides: Guide[] = [
    { key: "sell", title: "Sell in five minutes", text: "Snap it, price it, post it. Buyers message you straight away.", pose: "phone", to: ["Help", { topic: "selling" }] },
    payVisible
      ? { key: "pay", title: "Pay the safe way", text: "Alibe Pay holds the money until the item is in your hands.", pose: "bag", to: ["AlibePay"], pay: true }
      : { key: "pay", title: "Pay the safe way", text: "Pay when it's in your hands, and give your code only then.", pose: "bag", to: ["Help", { topic: "buying" }] },
    { key: "ship", title: "Send it to any island", text: "Ferry or courier, and how the handover code finishes it.", pose: "delivery", to: ["Help", { topic: "orders" }] },
    { key: "safe", title: "Spot a scam", text: "The signs to walk away from, and what to do next.", pose: "oops", to: ["Safety"] },
    { key: "hi", title: "Meet the mascot", text: "Every pose it strikes, and a secret or two.", pose: "wave", to: ["Mascot"] },
  ];
  return (
    <Section title="Alibe guides" subtitle="Quick reads for buying and selling well." pad={pad}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: pad, gap: spacing.sm + 4 }}>
        {guides.map((g, gi) => {
          const dark = !!g.pay;
          return (
            <Reveal key={g.key} from="right" delay={gi * 80}>
            <Tap
              style={[styles.guide, { width: cardWidth, backgroundColor: dark ? PAY_INK[1] : colors.card }]}
              onPress={() => navigation.navigate(g.to[0], g.to[1])}
              scaleTo={0.97}
              accessibilityRole="link"
              accessibilityLabel={`${g.title}. ${g.text}`}
            >
              {dark ? <PayDoodles opacity={0.08} /> : <Doodles color={colors.primaryText} opacity={0.06} cell={56} seed={g.key.length * 7} />}
              <View style={{ flex: 1, gap: 4, paddingRight: spacing.xs }}>
                <Text style={[styles.guideTitle, dark && { color: "#fff" }]} numberOfLines={2}>
                  {g.title}
                </Text>
                <Text style={[styles.guideText, dark && { color: "rgba(255,255,255,0.8)" }]} numberOfLines={3}>
                  {g.text}
                </Text>
                <Text style={[styles.guideLink, dark && { color: PAY_MINT }]}>Read</Text>
              </View>
              <Mascot pose={g.pose} size={86} color={dark ? PAY_MINT : undefined} />
            </Tap>
            </Reveal>
          );
        })}
      </ScrollView>
    </Section>
  );
}

// "Run a shop?": the pitch for businesses, with a small store page floating
// beside it. Hidden from anyone who already sells as a store. Every perk named
// here is real (store page and link, Store badge, no post limit).
export function ShopPitch({ pad, wide = false }: { pad: number; wide?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  if (user?.sellerKind === "STORE") return null;
  const open = () => (user ? navigation.navigate("StoreApply") : openSignIn());
  const perks = [
    { Icon: Link2, text: "Your own page and link" },
    { Icon: BadgeCheck, text: "The Store badge on every post" },
    { Icon: InfinityIcon, text: "No limit on posts" },
  ];
  return (
    <Reveal style={{ marginHorizontal: pad, marginVertical: spacing.md }}>
      <View style={[styles.shop, wide && styles.shopWide]}>
        <Doodles color={colors.primaryText} opacity={0.07} cell={60} seed={21} />
        <View style={[styles.shopCopy, wide && { flex: 1 }]}>
          <Text style={[styles.shopTitle, wide && { fontSize: 34, lineHeight: 37 }]}>Run a shop?{"\n"}Open it on Alibe.</Text>
          <Text style={styles.shopText}>Buyers on every island, a page that's yours, and one link to share everywhere.</Text>
          <View style={{ gap: 6, marginTop: spacing.xs }}>
            {perks.map(({ Icon, text }, i) => (
              <Reveal key={text} delay={120 + i * 90}>
                <View style={styles.shopPerk}>
                  <Icon size={15} color={colors.primaryText} />
                  <Text style={styles.shopPerkText}>{text}</Text>
                </View>
              </Reveal>
            ))}
          </View>
          <Tap style={styles.shopCta} onPress={open} scaleTo={0.97} accessibilityLabel="Open your shop on Alibe">
            <Text style={styles.shopCtaText}>Open your shop</Text>
            <ArrowRight size={17} color="#fff" style={rtlFlip} />
          </Tap>
          <Text style={styles.shopFine}>Applying is free. You pay only once you're approved.</Text>
        </View>
        <View style={[styles.shopArt, wide && { width: 330 }]}>
          <StorefrontPreview width={wide ? 290 : 260} />
        </View>
      </View>
    </Reveal>
  );
}

const useStyles = makeStyles((colors) => ({
  shop: { borderRadius: radius.lg + 4, backgroundColor: colors.scheme === "dark" ? colors.card : colors.primaryTint, padding: spacing.lg, gap: spacing.lg, overflow: "hidden" },
  shopWide: { flexDirection: "row", alignItems: "center", padding: spacing.xl },
  shopCopy: { gap: spacing.xs + 2 },
  shopTitle: { fontFamily: fonts.display, fontSize: 28, lineHeight: 31, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.7 },
  shopText: { fontSize: fontSize.base, color: colors.textMuted, lineHeight: 21, maxWidth: 420 },
  shopPerk: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  shopPerkText: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text },
  shopCta: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", height: 46, paddingHorizontal: spacing.lg, borderRadius: 23, backgroundColor: colors.primaryFill, marginTop: spacing.sm + 2 },
  shopCtaText: { color: "#fff", fontSize: fontSize.md, fontWeight: fontWeight.extrabold },
  shopFine: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2 },
  shopArt: { alignItems: "center", justifyContent: "center", paddingVertical: spacing.xs },
  section: { marginTop: spacing.md, marginBottom: spacing.md },
  title: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  subtitle: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2 },
  band: { height: 150, borderRadius: radius.lg, overflow: "hidden", padding: spacing.md, justifyContent: "space-between" },
  bandKicker: { fontSize: fontSize.sm, fontWeight: fontWeight.bold },
  bandPrice: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, fontWeight: fontWeight.extrabold, letterSpacing: -1.2, fontVariant: ["tabular-nums"] },
  bandFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  bandCurrency: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, letterSpacing: 0.5 },
  block: { height: 168 },
  blockIcon: { position: "absolute", top: spacing.md, right: spacing.md },
  blockBig: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36, fontWeight: fontWeight.extrabold, letterSpacing: -1 },
  blockBigLong: { fontSize: 25, lineHeight: 30, letterSpacing: -0.6 },
  blockLine: { flex: 1, fontSize: fontSize.caption, fontWeight: fontWeight.semibold, lineHeight: fontSize.caption * 1.3, marginRight: spacing.xs },
  bandArrow: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  island: { borderRadius: radius.lg, backgroundColor: colors.card, padding: spacing.sm, paddingBottom: spacing.sm + 4 },
  islandMap: { borderRadius: radius.md, backgroundColor: colors.scheme === "dark" ? "#0F2230" : "#E8F3F7", alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: spacing.sm },
  islandPlace: { fontFamily: fonts.display, fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: colors.text },
  islandAtoll: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 1 },
  guide: { minHeight: 140, borderRadius: radius.lg, overflow: "hidden", padding: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.xs },
  guideTitle: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text, lineHeight: fontSize.lg * 1.15 },
  guideText: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.4 },
  guideLink: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: colors.primaryText, marginTop: 4 },
}));
