import React, { useCallback, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { Text } from "../i18n/Text";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Users, UserPlus, Activity, BadgeCheck, Store, Crown, Package, ShoppingBag, AlertTriangle, Search, TrendingUp, TrendingDown, Wallet, Flag, Clock } from "lucide-react-native";
import { api, AdminDashboard } from "../api/client";
import Tap from "../components/Tap";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";

const n = (v: number) => v.toLocaleString("en-US");
const mvr = (v: number) => `MVR ${v >= 100_000 ? `${(v / 1000).toFixed(v >= 1_000_000 ? 0 : 1)}k` : n(v)}`;
// Change against the 30 days before, as a whole percentage (null: nothing to compare).
const change = (now: number, before: number) => (before >= 10 ? Math.round(((now - before) / before) * 100) : null);

type SeriesKey = "signups" | "listings" | "orders";
const SERIES: Array<{ key: SeriesKey; label: string }> = [
  { key: "signups", label: "Sign-ups" },
  { key: "listings", label: "New listings" },
  { key: "orders", label: "Orders" },
];

// Admin > Overview: the whole site at a glance (backend: GET /admin/dashboard).
export default function Dashboard() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [failed, setFailed] = useState(false);
  const [series, setSeries] = useState<SeriesKey>("signups");
  const [hover, setHover] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      api.adminDashboard().then((d) => (setData(d), setFailed(false))).catch(() => setFailed(true));
    }, [])
  );

  if (failed && !data) return <Text style={styles.muted}>Couldn't load the numbers. Pull to refresh or try again shortly.</Text>;
  if (!data) return <ActivityIndicator color={colors.primaryText} style={{ margin: spacing.xl }} />;

  const growth = change(data.users.month, data.users.prevMonth);
  const salesGrowth = change(data.orders.salesMonth, data.orders.salesPrevMonth);
  const points = data.daily[series];
  const max = Math.max(1, ...points.map((p) => p.n));
  const total30 = points.reduce((t, p) => t + p.n, 0);
  const shown = hover !== null ? points[hover] : null;

  return (
    <View style={{ gap: spacing.md }}>
      {/* Hero: people */}
      <View style={styles.hero}>
        <View style={styles.heroGlow} />
        <View style={styles.heroGlow2} />
        <View style={{ flex: 1, minWidth: 220, gap: 4 }}>
          <View style={styles.heroLabelRow}>
            <Users size={16} color="rgba(255,255,255,0.85)" />
            <Text style={styles.heroLabel}>PEOPLE ON ALIBE</Text>
          </View>
          <Text style={styles.heroNumber}>{n(data.users.total)}</Text>
          <View style={styles.heroRow}>
            <View style={styles.heroChip}>
              <UserPlus size={13} color="#fff" />
              <Text style={styles.heroChipText}>+{n(data.users.today)} today</Text>
            </View>
            <View style={styles.heroChip}>
              <Text style={styles.heroChipText}>+{n(data.users.week)} this week</Text>
            </View>
            {growth !== null && (
              <View style={styles.heroChip}>
                {growth >= 0 ? <TrendingUp size={13} color="#fff" /> : <TrendingDown size={13} color="#fff" />}
                <Text style={styles.heroChipText}>
                  {growth >= 0 ? "+" : ""}
                  {growth}% vs last month
                </Text>
              </View>
            )}
          </View>
        </View>
        <View style={styles.heroSide}>
          {[
            { label: "Active today", v: data.users.active.day },
            { label: "Active this week", v: data.users.active.week },
            { label: "Active this month", v: data.users.active.month },
          ].map((x) => (
            <View key={x.label} style={styles.heroStat}>
              <Text style={styles.heroStatNum}>{n(x.v)}</Text>
              <Text style={styles.heroStatLabel}>{x.label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Key tiles */}
      <View style={styles.tiles}>
        <Tile Icon={Package} tint={colors.primary} label="Live listings" value={n(data.listings.active)} foot={`+${n(data.listings.week)} this week`} />
        <Tile Icon={ShoppingBag} tint={colors.success} label="Sales (30 days)" value={mvr(data.orders.salesMonth)} foot={`${n(data.orders.deliveredMonth)} delivered${salesGrowth !== null ? ` · ${salesGrowth >= 0 ? "+" : ""}${salesGrowth}%` : ""}`} />
        <Tile Icon={Wallet} tint={colors.gold} label="Alibe earned (30 days)" value={mvr(data.money.plansMonth + data.money.alibePayFeesMonth)} foot={`Plans & boosts ${mvr(data.money.plansMonth)} · Alibe Pay fees ${mvr(data.money.alibePayFeesMonth)}`} />
        <Tile Icon={Search} tint="#7B5CF5" label="Searches (7 days)" value={n(data.searchesWeek)} foot={data.topSearches[0] ? `Top: “${data.topSearches[0].term}”` : "No searches yet"} />
      </View>

      {/* Chart */}
      <View style={styles.card}>
        <View style={styles.chartHead}>
          <View style={{ flex: 1, minWidth: 160 }}>
            <Text style={styles.cardTitle}>Last 30 days</Text>
            <Text style={styles.muted}>{shown ? `${new Date(shown.day + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${n(shown.n)}` : `${n(total30)} in total`}</Text>
          </View>
          <View style={styles.segment}>
            {SERIES.map((s) => (
              <Tap key={s.key} style={[styles.segBtn, series === s.key && styles.segOn]} onPress={() => setSeries(s.key)} scaleTo={0.95}>
                <Text style={[styles.segText, series === s.key && styles.segTextOn]}>{s.label}</Text>
              </Tap>
            ))}
          </View>
        </View>
        <View style={styles.chart}>
          {[1, 0.5].map((f) => (
            <View key={f} style={[styles.gridLine, { bottom: `${f * 100}%` }]}>
              <Text style={styles.gridLabel}>{n(Math.round(max * f))}</Text>
            </View>
          ))}
          <View style={styles.bars}>
            {points.map((p, i) => (
              <Tap key={p.day} style={styles.barSlot} onPress={() => setHover(hover === i ? null : i)} scaleTo={1} accessibilityLabel={`${p.day}: ${p.n}`}>
                <View
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  style={[styles.bar, { height: `${Math.max(2, (p.n / max) * 100)}%`, opacity: hover === null || hover === i ? 1 : 0.4 }, i === points.length - 1 && { backgroundColor: colors.success }]}
                />
              </Tap>
            ))}
          </View>
        </View>
        <View style={styles.axis}>
          <Text style={styles.axisText}>{new Date(points[0].day + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })}</Text>
          <Text style={styles.axisText}>Today</Text>
        </View>
      </View>

      {/* Breakdown cards */}
      <View style={styles.tiles}>
        <View style={[styles.card, styles.flexCard]}>
          <Text style={styles.cardTitle}>Sellers</Text>
          <Row Icon={BadgeCheck} label="Verified people" value={n(data.users.verified)} color={colors.primaryText} />
          <Row Icon={Store} label="Approved stores" value={n(data.sellers.stores)} color={colors.success} />
          <Row Icon={Crown} label="Premium plans" value={n(data.sellers.premium)} color={colors.gold} />
          <Row Icon={Store} label="Store plans" value={n(data.sellers.storePlans)} color="#7B5CF5" />
          <Row Icon={Users} label="Banned" value={n(data.users.banned)} color={colors.danger} />
        </View>
        <View style={[styles.card, styles.flexCard]}>
          <Text style={styles.cardTitle}>Orders</Text>
          <Bars
            rows={[
              { label: "In progress", v: data.orders.open, color: colors.primaryText },
              { label: "Delivered", v: data.orders.delivered, color: colors.success },
              { label: "Disputed", v: data.orders.disputed, color: colors.gold },
              { label: "Cancelled", v: data.orders.cancelled, color: colors.textMuted },
            ]}
          />
          {data.money.alibePayCount > 0 && <Text style={styles.muted}>Alibe Pay: {mvr(data.money.alibePayMonth)} across {n(data.money.alibePayCount)} payments (30 days)</Text>}
        </View>
        <View style={[styles.card, styles.flexCard]}>
          <Text style={styles.cardTitle}>Listings</Text>
          <Bars
            rows={[
              { label: "Live", v: data.listings.active, color: colors.primaryText },
              { label: "Reserved", v: data.listings.reserved, color: "#7B5CF5" },
              { label: "Sold", v: data.listings.sold, color: colors.success },
              { label: "Waiting for review", v: data.listings.pending, color: colors.gold },
              { label: "Rejected", v: data.listings.rejected, color: colors.danger },
            ]}
          />
        </View>
      </View>

      <View style={styles.tiles}>
        <View style={[styles.card, styles.flexCard]}>
          <Text style={styles.cardTitle}>What people search for (7 days)</Text>
          {data.topSearches.length ? (
            <View style={styles.chips}>
              {data.topSearches.map((t, i) => (
                <View key={t.term} style={[styles.chip, i === 0 && { backgroundColor: colors.primaryFill }]}>
                  <Text style={[styles.chipText, i === 0 && { color: "#fff" }]}>{t.term}</Text>
                  <Text style={[styles.chipCount, i === 0 && { color: "rgba(255,255,255,0.8)" }]}>{n(t.n)}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.muted}>No searches yet.</Text>
          )}
        </View>
        <View style={[styles.card, styles.flexCard]}>
          <Text style={styles.cardTitle}>Biggest categories</Text>
          <Bars rows={data.topCategories.map((c) => ({ label: c.name, v: c.n, color: colors.primaryText }))} />
        </View>
      </View>

      {(data.openReports > 0 || data.listings.pending > 0 || data.orders.disputed > 0) && (
        <View style={styles.alerts}>
          {data.openReports > 0 && <Alert Icon={Flag} text={`${n(data.openReports)} open report${data.openReports === 1 ? "" : "s"}`} onPress={() => navigation.navigate("Reports")} />}
          {data.listings.pending > 0 && <Alert Icon={Clock} text={`${n(data.listings.pending)} post${data.listings.pending === 1 ? "" : "s"} waiting for review`} onPress={() => navigation.navigate("Posts")} />}
          {data.orders.disputed > 0 && <Alert Icon={AlertTriangle} text={`${n(data.orders.disputed)} disputed order${data.orders.disputed === 1 ? "" : "s"}`} onPress={() => navigation.navigate("Disputes")} />}
        </View>
      )}
    </View>
  );
}

function Tile({ Icon, tint, label, value, foot }: { Icon: typeof Users; tint: string; label: string; value: string; foot: string }) {
  const styles = useStyles();
  return (
    <View style={[styles.card, styles.tile]}>
      <View style={[styles.tileIcon, { backgroundColor: `${tint}1A` }]}>
        <Icon size={18} color={tint} />
      </View>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.tileFoot} numberOfLines={2}>
        {foot}
      </Text>
    </View>
  );
}

function Row({ Icon, label, value, color }: { Icon: typeof Users; label: string; value: string; color: string }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <View style={[styles.rowDot, { backgroundColor: `${color}1A` }]}>
        <Icon size={14} color={color} />
      </View>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

function Bars({ rows }: { rows: Array<{ label: string; v: number; color: string }> }) {
  const styles = useStyles();
  const max = Math.max(1, ...rows.map((r) => r.v));
  if (!rows.length) return <Text style={styles.muted}>Nothing yet.</Text>;
  return (
    <View style={{ gap: spacing.sm }}>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: 4 }}>
          <View style={styles.barLabelRow}>
            <Text style={styles.rowLabel} numberOfLines={1}>
              {r.label}
            </Text>
            <Text style={styles.rowValue}>{n(r.v)}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${(r.v / max) * 100}%`, backgroundColor: r.color }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Alert({ Icon, text, onPress }: { Icon: typeof Users; text: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Tap style={styles.alert} onPress={onPress} scaleTo={0.97}>
      <Icon size={16} color={colors.gold} />
      <Text style={styles.alertText}>{text}</Text>
      <Activity size={14} color={colors.textMuted} />
    </Tap>
  );
}

const useStyles = makeStyles((colors) => ({
  muted: { fontSize: fontSize.sm, color: colors.textMuted },
  hero: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.primaryFill, overflow: "hidden", ...cardShadow },
  heroGlow: { position: "absolute", right: -60, top: -90, width: 260, height: 260, borderRadius: 130, backgroundColor: "rgba(255,255,255,0.12)" },
  heroGlow2: { position: "absolute", left: "35%", bottom: -120, width: 220, height: 220, borderRadius: 110, backgroundColor: "rgba(255,255,255,0.07)" },
  heroLabelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  heroLabel: { fontSize: fontSize.micro, fontWeight: fontWeight.extrabold, color: "rgba(255,255,255,0.85)", letterSpacing: 1.2 },
  heroNumber: { fontSize: 52, fontWeight: fontWeight.extrabold, color: "#fff", letterSpacing: -2, lineHeight: 58 },
  heroRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  heroChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.18)" },
  heroChipText: { fontSize: fontSize.caption, fontWeight: fontWeight.bold, color: "#fff" },
  heroSide: { flexDirection: "row", gap: spacing.sm, alignSelf: "flex-end", flexWrap: "wrap" },
  heroStat: { minWidth: 104, padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: "rgba(0,0,0,0.14)" },
  heroStatNum: { fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: "#fff" },
  heroStatLabel: { fontSize: fontSize.caption, color: "rgba(255,255,255,0.8)", marginTop: 2 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md + 4, gap: spacing.sm, ...cardShadow },
  flexCard: { flexGrow: 1, flexBasis: 280 },
  tile: { flexGrow: 1, flexBasis: 200, gap: 4 },
  tileIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  tileLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted },
  tileValue: { fontSize: 28, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.8 },
  tileFoot: { fontSize: fontSize.caption, color: colors.textMuted },
  cardTitle: { fontSize: fontSize.md, fontWeight: fontWeight.extrabold, color: colors.text },
  chartHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  segment: { flexDirection: "row", padding: 3, borderRadius: radius.pill, backgroundColor: colors.background },
  segBtn: { paddingHorizontal: spacing.sm + 4, paddingVertical: 6, borderRadius: radius.pill },
  segOn: { backgroundColor: colors.card, ...cardShadow },
  segText: { fontSize: fontSize.caption, fontWeight: fontWeight.semibold, color: colors.textMuted },
  segTextOn: { color: colors.text, fontWeight: fontWeight.bold },
  chart: { height: 170, marginTop: spacing.sm, paddingLeft: 34, justifyContent: "flex-end" },
  gridLine: { position: "absolute", left: 34, right: 0, borderTopWidth: 1, borderTopColor: colors.border, borderStyle: "dashed" },
  gridLabel: { position: "absolute", left: -34, top: -8, width: 30, textAlign: "right", fontSize: 10, color: colors.textMuted },
  bars: { flexDirection: "row", alignItems: "flex-end", height: "100%", gap: 3 },
  barSlot: { flex: 1, height: "100%", justifyContent: "flex-end" },
  bar: { width: "100%", borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.primary },
  axis: { flexDirection: "row", justifyContent: "space-between", paddingLeft: 34 },
  axisText: { fontSize: 10, color: colors.textMuted },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 2 },
  rowDot: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  rowLabel: { flex: 1, fontSize: fontSize.sm, color: colors.text },
  rowValue: { fontSize: fontSize.sm, fontWeight: fontWeight.extrabold, color: colors.text },
  barLabelRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.background, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4, minWidth: 3 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.background },
  chipText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text },
  chipCount: { fontSize: fontSize.caption, fontWeight: fontWeight.bold, color: colors.textMuted },
  alerts: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  alert: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, borderRadius: radius.pill, backgroundColor: `${colors.gold}16`, borderWidth: 1, borderColor: `${colors.gold}55` },
  alertText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
}));
