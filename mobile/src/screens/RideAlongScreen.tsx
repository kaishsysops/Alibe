import React, { useCallback, useState } from "react";
import { AppState, Linking, View } from "react-native";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LocateFixed, MessageCircle, Navigation, MapPin } from "lucide-react-native";
import { Text } from "../i18n/Text";
import { api, Order, RideAlong } from "../api/client";
import { useAuth } from "../api/AuthContext";
import { BackButton } from "../components/ScreenHeader";
import Tap from "../components/Tap";
import EmptyState from "../components/EmptyState";
import RideAlongMap from "../components/rideAlong/RideAlongMap";
import { LiveDot, etaLine, sinceLine } from "../components/rideAlong/parts";
import { directionsUrl } from "../utils/storeLinks";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, controlHeight, fonts } from "../theme/theme";

// Ride Along, full screen: the map edge to edge, with one card at the bottom.
// Buyers watch the seller come to them; sellers see the buyer's drop pin and
// can open directions. Live updates every 4 seconds while it's open.
export default function RideAlongScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const id: string = route.params?.id;
  const [view, setView] = useState<RideAlong | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [failed, setFailed] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [moved, setMoved] = useState(false);
  const [recenter, setRecenter] = useState(0);
  const [cardH, setCardH] = useState(200);

  const load = useCallback(async () => {
    if (!user || !id) return;
    try {
      const [v, o] = await Promise.all([api.rideAlong(id), order ? Promise.resolve(order) : api.order(id, user.id)]);
      setView(v);
      setOrder(o);
      setFailed(false);
    } catch {
      setFailed((f) => f || !view);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, id, order]);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(() => AppState.currentState === "active" && load(), 4000);
      return () => clearInterval(t);
    }, [load])
  );

  const seller = order?.role === "SELLER";
  const other = order ? (seller ? order.buyer : order.seller) : null;
  const p = view?.position;

  if (failed || (view && !view.eligible)) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.topRow}>
          <BackButton />
        </View>
        <EmptyState
          icon={MapPin}
          title={view && !view.eligible ? "This delivery has finished" : "Couldn't load the map"}
          message={view && !view.eligible ? "Ride Along ends when the order is delivered or cancelled." : "Check your connection and try again."}
          actionLabel={view && !view.eligible ? "Back to the order" : "Try again"}
          onAction={view && !view.eligible ? () => navigation.goBack() : load}
        />
      </View>
    );
  }

  const title = !view
    ? " "
    : seller
      ? view.active
        ? `Sharing with ${other?.name ?? "your buyer"}`
        : view.drop
          ? `${other?.name ?? "Your buyer"}'s drop pin`
          : "No drop pin yet"
      : view.active
        ? `${view.sellerName} is on the way`
        : "Not sharing right now";
  const line = !view
    ? " "
    : seller
      ? view.drop?.note || (view.drop ? "Open directions to go straight there." : "Your buyer hasn't dropped a pin. Message them to ask where to bring it.")
      : view.active
        ? etaLine(view, view.sellerName)
        : `${view.sellerName} isn't sharing their location. You'll get a notification when they start.`;

  return (
    <View style={styles.container}>
      {!mapError ? (
        <RideAlongMap
          mode="watch"
          rider={!seller && p ? { lat: p.lat, lng: p.lng, heading: p.heading, stale: p.stale } : null}
          drop={view?.drop ?? null}
          start={view?.drop ?? null}
          bottomInset={cardH}
          recenterKey={recenter}
          onMoved={() => setMoved(true)}
          onError={() => setMapError(true)}
          style={styles.map}
        />
      ) : (
        <View style={[styles.map, styles.mapFallback]}>
          <Text style={styles.fallbackText}>The map couldn't load. The time to arrival below still updates.</Text>
        </View>
      )}

      <View style={[styles.topRow, { top: insets.top + spacing.xs }]} pointerEvents="box-none">
        <BackButton variant="floating" />
      </View>

      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]} onLayout={(e) => setCardH(e.nativeEvent.layout.height)}>
        {moved && (view?.drop || p) && (
          <Tap
            style={styles.recenter}
            onPress={() => {
              setMoved(false);
              setRecenter((n) => n + 1);
            }}
            scaleTo={0.9}
            accessibilityLabel="Show the whole route again"
          >
            <LocateFixed size={20} color={colors.text} />
          </Tap>
        )}
        <View style={styles.sheetHead}>
          {view?.active ? <LiveDot stale={seller ? !view.lastSentAt : !p || p.stale} /> : <View style={styles.pinIcon}><MapPin size={20} color={colors.primaryText} /></View>}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.line}>{line}</Text>
            {seller && view?.active && view.lastSentAt && <Text style={styles.meta}>Your location was sent {sinceLine(view.lastSentAt)}</Text>}
          </View>
        </View>
        <View style={styles.actions}>
          {seller && view?.drop && (
            <Tap style={[styles.button, styles.buttonPrimary]} onPress={() => Linking.openURL(directionsUrl(view.drop!)).catch(() => {})} scaleTo={0.97}>
              <Navigation size={18} color="#fff" />
              <Text style={styles.buttonPrimaryText}>Directions</Text>
            </Tap>
          )}
          {order && (
            <Tap style={[styles.button, styles.buttonQuiet]} onPress={() => navigation.navigate("ChatThread", { id: order.conversationId })} scaleTo={0.97}>
              <MessageCircle size={18} color={colors.primaryText} />
              <Text style={styles.buttonQuietText}>Message {other?.name.split(" ")[0]}</Text>
            </Tap>
          )}
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  map: { ...{ position: "absolute" as const, left: 0, right: 0, top: 0, bottom: 0 } },
  mapFallback: { alignItems: "center", justifyContent: "center", padding: spacing.xl },
  fallbackText: { color: colors.textMuted, fontSize: fontSize.base, textAlign: "center" },
  topRow: { position: "absolute", left: spacing.md, right: spacing.md, flexDirection: "row" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.md + 4,
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    ...cardShadow,
  },
  recenter: {
    position: "absolute",
    right: spacing.md,
    top: -60,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    ...cardShadow,
  },
  sheetHead: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm + 4 },
  pinIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.2 },
  line: { fontSize: fontSize.md, color: colors.textMuted, lineHeight: fontSize.md * 1.4, marginTop: 4 },
  meta: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 6 },
  actions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg, flexWrap: "wrap" },
  button: { flexGrow: 1, flexBasis: 140, flexDirection: "row", gap: spacing.sm, height: controlHeight.secondary, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  buttonPrimary: { backgroundColor: colors.primaryFill },
  buttonPrimaryText: { color: "#fff", fontSize: fontSize.md, fontWeight: fontWeight.bold },
  buttonQuiet: { backgroundColor: colors.primaryTint },
  buttonQuietText: { color: colors.primaryText, fontSize: fontSize.md, fontWeight: fontWeight.bold },
}));
