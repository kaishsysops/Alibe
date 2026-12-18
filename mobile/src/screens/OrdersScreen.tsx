import React, { useCallback, useRef, useState } from "react";
import { View, SectionList, RefreshControl } from "react-native";
import { Text } from "../i18n/Text";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { ChevronRight, Package } from "lucide-react-native";
import { api, isNetworkError, Order, OrderStatus } from "../api/client";
import { useAuth } from "../api/AuthContext";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import EmptyState from "../components/EmptyState";
import { ListingImage } from "../components/ListingCard";
import { RowSkeleton } from "../components/Skeleton";
import { useToast } from "../components/Toast";
import Tap from "../components/Tap";
import { FadeIn } from "../components/Motion";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { Colors, spacing, radius, fontSize, fontWeight, cardShadow, contentWidth, fonts } from "../theme/theme";
import { useResponsive } from "../hooks/useResponsive";
import { timeAgo } from "../utils/time";
import FirstTimeTip from "../components/FirstTimeTip";
import { rtlFlip } from "../utils/rtl";

export function orderStatusMeta(status: OrderStatus, role: "BUYER" | "SELLER", colors: Colors) {
  switch (status) {
    case "AWAITING_DISPATCH":
      return { label: role === "SELLER" ? "Send it now" : "Being prepared", color: role === "SELLER" ? colors.primaryText : colors.goldText, needsAction: role === "SELLER" };
    case "DISPATCHED":
      return { label: role === "SELLER" ? "Enter buyer's code" : "On its way", color: colors.primaryText, needsAction: role === "SELLER" };
    case "DELIVERED":
      return { label: "Delivered", color: colors.success, needsAction: false };
    case "DISPUTED":
      return { label: "Problem reported", color: colors.danger, needsAction: false };
    default:
      return { label: "Cancelled", color: colors.textMuted, needsAction: false };
  }
}

export default function OrdersScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { isDesktopWeb, gutter } = useResponsive();
  const [tab, setTab] = useState<"BUYING" | "SELLING">(route.params?.tab ?? "BUYING");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // Opened without a tab: land on the side that has orders, so a seller
  // with one sale doesn't meet an empty "Buying" list first.
  const pickedTab = useRef(!!route.params?.tab);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const next = await api.orders(user.id);
      setOrders(next);
      setLoadFailed(false);
      if (!pickedTab.current) {
        pickedTab.current = true;
        if (!next.some((o) => o.role === "BUYER") && next.some((o) => o.role === "SELLER")) setTab("SELLING");
      }
    } catch (e) {
      setLoadFailed(true);
      if (!isNetworkError(e)) toast.error("Couldn't load your orders.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, toast]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const visible = orders.filter((o) => (tab === "SELLING" ? o.role === "SELLER" : o.role === "BUYER"));
  // Grouped so finished orders are easy to find: anything waiting on you
  // first, then completed (with totals), then cancelled.
  const inProgress = visible
    .filter((o) => o.status === "AWAITING_DISPATCH" || o.status === "DISPATCHED" || o.status === "DISPUTED")
    .sort((a, b) => Number(orderStatusMeta(b.status, b.role, colors).needsAction) - Number(orderStatusMeta(a.status, a.role, colors).needsAction));
  const completed = visible.filter((o) => o.status === "DELIVERED");
  const cancelled = visible.filter((o) => o.status === "CANCELLED");
  const completedTotal = completed.reduce((sum, o) => sum + o.amount, 0);
  const sections = [
    { key: "progress", title: "In progress", note: "", data: inProgress },
    {
      key: "completed",
      title: "Completed",
      note: completed.length ? `${completed.length} ${tab === "SELLING" ? "sold" : "bought"} · MVR ${completedTotal.toLocaleString("en-US")}` : "",
      data: completed,
    },
    { key: "cancelled", title: "Cancelled", note: "", data: cancelled },
  ].filter((sec) => sec.data.length > 0);
  const actionCount = (role: "BUYER" | "SELLER") => orders.filter((o) => o.role === role && orderStatusMeta(o.status, role, colors).needsAction).length;

  const tabs = (
    <View style={[styles.tabWrap, { marginHorizontal: isDesktopWeb ? 0 : gutter }]}>
      {(["BUYING", "SELLING"] as const).map((t) => {
        const active = tab === t;
        const count = actionCount(t === "BUYING" ? "BUYER" : "SELLER");
        return (
          <Tap key={t} style={[styles.tab, active && styles.tabActive]} onPress={() => setTab(t)} scaleTo={0.97} accessibilityRole="tab" accessibilityState={{ selected: active }}>
            <Text style={[styles.tabText, active && styles.tabTextActive]}>{t === "BUYING" ? "Buying" : "Selling"}</Text>
            {count > 0 && (
              <View style={styles.tabCount}>
                <Text style={styles.tabCountText}>{count}</Text>
              </View>
            )}
          </Tap>
        );
      })}
    </View>
  );

  const list = loading ? (
    <View style={{ paddingHorizontal: gutter }}>
      <RowSkeleton count={4} />
    </View>
  ) : (
    <SectionList showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      sections={sections}
      keyExtractor={(o) => o.id}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingHorizontal: isDesktopWeb ? 0 : gutter, paddingBottom: spacing.xl, flexGrow: 1 }}
      ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      renderSectionHeader={({ section }) => (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          {!!section.note && <Text style={styles.sectionNote}>{section.note}</Text>}
        </View>
      )}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
      ListEmptyComponent={
        loadFailed ? (
          <EmptyState
            icon={Package}
            tone="error"
            title="Can't load your orders"
            message="Check your connection. Your orders are safe and will show up once you're back."
            actionLabel="Try again"
            onAction={() => {
              setLoading(true);
              load();
            }}
          />
        ) : (
        <EmptyState
          icon={Package}
          mascot="bag"
          title={tab === "BUYING" ? "No orders yet" : "No sales yet"}
          message={tab === "BUYING" ? "Tap Buy now on an item, or have a seller accept your offer. The order and its delivery show up here." : "When someone taps Buy now or you accept an offer, the sale and its delivery show up here."}
          actionLabel={tab === "BUYING" ? "Browse listings" : "My listings"}
          onAction={() => (tab === "BUYING" ? navigation.navigate("Tabs", { screen: "SearchTab" }) : navigation.navigate("MyListings"))}
        />
        )
      }
      renderItem={({ item, index }) => {
        const meta = orderStatusMeta(item.status, item.role, colors);
        const other = item.role === "SELLER" ? item.buyer : item.seller;
        return (
          <FadeIn delay={Math.min(index, 8) * 50}>
          <Tap style={[styles.row, meta.needsAction && styles.rowAction]} onPress={() => navigation.navigate("OrderDetail", { id: item.id })} scaleTo={0.98}>
            <ListingImage uri={item.listing.images[0]} style={styles.thumb} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>
                {item.listing.title}
                {(item.items?.length ?? 0) > 1 && <Text style={styles.meta}>{`  +${item.items!.length - 1} more`}</Text>}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                MVR {item.amount.toLocaleString("en-US")} {item.role === "SELLER" ? "to" : "from"} {other.name}
              </Text>
              <View style={styles.statusRow}>
                <View style={[styles.status, { backgroundColor: `${meta.color}1A` }]}>
                  <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                </View>
                {(item.status === "AWAITING_DISPATCH" || item.status === "DISPATCHED") && <Steps step={item.status === "AWAITING_DISPATCH" ? 1 : 2} color={meta.color} />}
                <Text style={styles.time} numberOfLines={1}>
                  {item.status === "DELIVERED" && item.deliveredAt
                    ? `on ${new Date(item.deliveredAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                    : timeAgo(item.createdAt)}
                </Text>
              </View>
            </View>
            {meta.needsAction ? (
              <View style={styles.actionPill}>
                <Text style={styles.actionPillText}>Open</Text>
              </View>
            ) : (
              <ChevronRight size={18} color={colors.textMuted} style={rtlFlip} />
            )}
          </Tap>
          </FadeIn>
        );
      }}
    />
  );

  if (isDesktopWeb) {
    return (
      <View style={styles.container}>
        <WebNavBar />
        <View style={styles.desktopColumn}>
          <Text style={styles.header}>Orders</Text>
          <FirstTimeTip id="orders" title="How orders work" text="The seller sends the item. The buyer gives their handover code once it's in their hands. Problem? Open the order." topic="orders" style={{ marginBottom: spacing.sm }} />
          {tabs}
          {list}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.container}>
      <ScreenHeader title="Orders" />
      <FirstTimeTip id="orders" title="How orders work" text="The seller sends the item. The buyer gives their handover code once it's in their hands. Problem? Open the order." topic="orders" style={{ marginHorizontal: gutter, marginBottom: spacing.sm }} />
      {tabs}
      {list}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  desktopColumn: { maxWidth: contentWidth.list, width: "100%", alignSelf: "center", flex: 1, paddingTop: spacing.lg, paddingHorizontal: spacing.lg },
  header: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, marginBottom: spacing.md },
  tabWrap: { flexDirection: "row", padding: 4, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.sm },
  tab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 38, borderRadius: radius.pill },
  tabActive: { backgroundColor: colors.text },
  tabText: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.textMuted },
  tabTextActive: { color: colors.inverseText },
  actionPill: { paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: colors.primaryFill, justifyContent: "center" },
  actionPillText: { color: "#fff", fontSize: fontSize.caption, fontWeight: fontWeight.extrabold },
  steps: { flexDirection: "row", alignItems: "center", gap: 3 },
  stepDot: { width: 14, height: 4, borderRadius: 2 },
  tabCount: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center" },
  tabCountText: { color: "#fff", fontSize: fontSize.micro, fontWeight: fontWeight.extrabold },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, padding: spacing.sm + 4, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  rowAction: { borderWidth: 1.5, borderColor: colors.primaryLight },
  thumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.skeleton },
  title: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  meta: { fontSize: fontSize.sm, color: colors.text, marginTop: 2 },
  time: { fontSize: fontSize.caption, color: colors.textMuted },
  sectionHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: spacing.md, marginBottom: spacing.sm },
  sectionTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  sectionNote: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted },
  statusRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 6 },
  status: { paddingHorizontal: spacing.sm + 2, height: 26, borderRadius: radius.pill, justifyContent: "center" },
  statusText: { fontSize: fontSize.caption, fontWeight: fontWeight.bold },
}));

// Ordered > sent > delivered, as three short bars.
function Steps({ step, color }: { step: number; color: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.steps} accessibilityLabel={`Step ${step} of 3`}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.stepDot, { backgroundColor: i < step ? color : colors.border }]} />
      ))}
    </View>
  );
}
