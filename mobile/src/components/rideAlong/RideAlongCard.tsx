import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Platform, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { MapPin, Navigation, Radio, ChevronRight, Crown } from "lucide-react-native";
import { Text } from "../../i18n/Text";
import { api, errorMessage, Order, RideAlong } from "../../api/client";
import Tap from "../Tap";
import { useToast } from "../Toast";
import { useAppAlert } from "../AppAlertProvider";
import { useSingleFlight } from "../../hooks/useSingleFlight";
import { haptics } from "../../utils/haptics";
import { directionsUrl } from "../../utils/storeLinks";
import { makeStyles, useTheme } from "../../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, controlHeight } from "../../theme/theme";
import RideAlongMap from "./RideAlongMap";
import { resumeSharingHere, ShareMode, sharingHereFor, startSharingHere, stopSharingHere } from "./sharing";
import { LiveDot, etaLine, sinceLine } from "./parts";

// Ride Along on the order page. Optional on both sides:
//  - The seller (Premium or Store plan) taps Start when they set off; their
//    phone shares its location until the order is delivered, they stop, or
//    three hours pass.
//  - The buyer can drop a pin for where to bring it, any time, and watches
//    the seller come to them while they share.
// Only shown for deliveries still on their way (not pickup or ferry).
export default function RideAlongCard({ order }: { order: Order }) {
  const seller = order.role === "SELLER";
  const [view, setView] = useState<RideAlong | null>(null);
  const navigation = useNavigation<any>();

  const load = useCallback(async () => {
    try {
      setView(await api.rideAlong(order.id));
    } catch {
      // Keep what's on screen; the next tick tries again.
    }
  }, [order.id]);

  // Every 5 seconds while a buyer is watching a live share, else every 20.
  const live = !!view?.active;
  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(() => {
        if (AppState.currentState === "active") load();
      }, !seller && live ? 5000 : 20000);
      return () => clearInterval(t);
    }, [load, seller, live])
  );
  // The order moving on (delivered, cancelled) ends sharing: pick that up.
  useEffect(() => {
    load();
  }, [order.status, load]);

  if (!view || !view.eligible) return null;
  return seller ? (
    <SellerCard order={order} view={view} onChange={setView} onOpenMap={() => navigation.navigate("RideAlong", { id: order.id })} />
  ) : (
    <BuyerCard order={order} view={view} onChange={setView} onOpenMap={() => navigation.navigate("RideAlong", { id: order.id })} />
  );
}

// ---- Buyer ------------------------------------------------------------------

function BuyerCard({ order, view, onChange, onOpenMap }: { order: Order; view: RideAlong; onChange: (v: RideAlong) => void; onOpenMap: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const toast = useToast();
  const showAlert = useAppAlert();
  const name = order.seller.name;
  const p = view.position;

  const [removeDrop] = useSingleFlight(async () => {
    try {
      onChange(await api.rideAlongClearDrop(order.id));
      toast.success("Drop pin removed.");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't remove the pin. Please try again."));
    }
  });

  if (view.active) {
    return (
      <View style={styles.card}>
        <Tap onPress={onOpenMap} scaleTo={0.985} accessibilityLabel={`${name} is on the way. Open the live map`}>
          <RideAlongMap mode="watch" rider={p ? { lat: p.lat, lng: p.lng, heading: p.heading, stale: p.stale } : null} drop={view.drop} interactive={false} style={styles.preview} />
          <View style={styles.liveHead}>
            <LiveDot stale={!p || p.stale} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>
                {name} is on the way
              </Text>
              <Text style={styles.sub} numberOfLines={2}>
                {etaLine(view, name)}
              </Text>
            </View>
            <ChevronRight size={20} color={colors.textMuted} />
          </View>
        </Tap>
        <Tap style={styles.primary} onPress={onOpenMap} scaleTo={0.97}>
          <Text style={styles.primaryText}>Open live map</Text>
        </Tap>
      </View>
    );
  }

  // Not live yet: the optional drop pin.
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: colors.primaryTint }]}>
          <MapPin size={20} color={colors.primaryText} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>{view.drop ? "Your drop pin" : "Show where to bring it"}</Text>
          <Text style={styles.sub}>
            {view.drop
              ? view.drop.note || `${name} sees it while they're delivering to you.`
              : `Optional. Drop a pin and ${name} sees it while they deliver. If they turn on Ride Along, you'll watch them come to you.`}
          </Text>
        </View>
      </View>
      {view.drop ? (
        <View style={styles.row}>
          <Tap style={[styles.secondary, { flex: 1 }]} onPress={() => navigation.navigate("DropPin", { id: order.id })} scaleTo={0.97}>
            <Text style={styles.secondaryText}>Change</Text>
          </Tap>
          <Tap
            style={[styles.secondary, { flex: 1 }]}
            scaleTo={0.97}
            onPress={() =>
              showAlert({
                title: "Remove your drop pin?",
                message: `${name} won't see where to bring it.`,
                kind: "warning",
                buttons: [
                  { text: "Keep it", style: "cancel" },
                  { text: "Remove", style: "destructive", onPress: removeDrop },
                ],
              })
            }
          >
            <Text style={[styles.secondaryText, { color: colors.textMuted }]}>Remove</Text>
          </Tap>
        </View>
      ) : (
        <Tap style={styles.secondaryWide} onPress={() => navigation.navigate("DropPin", { id: order.id })} scaleTo={0.97}>
          <MapPin size={18} color={colors.primaryText} />
          <Text style={styles.secondaryText}>Drop a pin</Text>
        </Tap>
      )}
    </View>
  );
}

// ---- Seller -----------------------------------------------------------------

function SellerCard({ order, view, onChange, onOpenMap }: { order: Order; view: RideAlong; onChange: (v: RideAlong) => void; onOpenMap: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const toast = useToast();
  const showAlert = useAppAlert();
  const buyer = order.buyer.name;
  const [mode, setMode] = useState<ShareMode | null>(null);
  const [, tick] = useState(0);
  const checked = useRef(false);

  // Is this device the one sharing? After the app was closed, a share that
  // was running here picks up again; if it's live but not from here (another
  // phone, or the app was removed from memory on the web), say so.
  useEffect(() => {
    if (!view.active) {
      setMode(null);
      if (checked.current) stopSharingHere().catch(() => {});
      checked.current = true;
      return;
    }
    checked.current = true;
    (async () => setMode((await sharingHereFor(order.id)) ?? (await resumeSharingHere(order.id))))();
  }, [view.active, order.id]);

  // "Updated 6s ago" stays current.
  useEffect(() => {
    if (!view.active) return;
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [view.active]);

  const [start, starting] = useSingleFlight(async () => {
    try {
      const next = await api.rideAlongStart(order.id);
      try {
        setMode(await startSharingHere(order.id));
      } catch (e) {
        // No location: turn the share back off so the buyer isn't told
        // someone is coming whom they can't see.
        onChange(await api.rideAlongStop(order.id).catch(() => next));
        haptics.error();
        showAlert({
          title: "Location is off for Alibe",
          message:
            Platform.OS === "web"
              ? "Allow location for this site in your browser settings, then try again."
              : "Allow location for Alibe in your phone's Settings, then try again. Choose Always so it keeps sharing with the screen off.",
          kind: "warning",
          buttons: [
            { text: "Not now", style: "cancel" },
            ...(Platform.OS === "web" ? [] : [{ text: "Open Settings", onPress: () => Linking.openSettings().catch(() => {}) }]),
          ],
        });
        return;
      }
      onChange(next);
      haptics.success();
      toast.success(`${buyer} can see you coming.`);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't start Ride Along. Please try again."));
    }
  });

  const [stop, stopping] = useSingleFlight(async () => {
    await stopSharingHere().catch(() => {});
    setMode(null);
    try {
      onChange(await api.rideAlongStop(order.id));
      toast.success("Stopped sharing your location.");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't stop. Please try again."));
    }
  });

  // Not on Premium or a Store plan.
  if (!view.canShare) {
    return (
      <View style={styles.card}>
        <View style={styles.head}>
          <View style={[styles.icon, { backgroundColor: `${colors.goldText}1F` }]}>
            <Crown size={20} color={colors.goldText} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title}>Let {buyer} watch it arrive</Text>
            <Text style={styles.sub}>With Ride Along, buyers see you on a map as you deliver, with a time to arrival. It comes with Premium and Store plans.</Text>
          </View>
        </View>
        <Tap style={styles.secondaryWide} onPress={() => navigation.navigate("SellerAccount")} scaleTo={0.97}>
          <Text style={styles.secondaryText}>See plans</Text>
        </Tap>
      </View>
    );
  }

  const drop = view.drop;
  const openDirections = () => drop && Linking.openURL(directionsUrl(drop)).catch(() => toast.error("Couldn't open Maps."));

  if (view.active) {
    const sentAgo = view.lastSentAt ? sinceLine(view.lastSentAt) : null;
    const elsewhere = !mode;
    return (
      <View style={styles.card}>
        <View style={styles.head}>
          <LiveDot stale={elsewhere || !view.lastSentAt} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title}>Sharing with {buyer}</Text>
            <Text style={styles.sub}>
              {elsewhere
                ? "Your location isn't being sent from this device. Start again here to keep sharing."
                : mode === "foreground"
                  ? `Keep Alibe open while you deliver. ${sentAgo ? `Updated ${sentAgo}.` : "Finding you..."}`
                  : `It keeps going with your screen off and stops when it's delivered. ${sentAgo ? `Updated ${sentAgo}.` : "Finding you..."}`}
            </Text>
          </View>
        </View>
        {drop && (
          <Tap style={styles.dropRow} onPress={onOpenMap} scaleTo={0.985} accessibilityLabel="See the drop pin on the map">
            <MapPin size={18} color={colors.primaryText} />
            <Text style={styles.dropText} numberOfLines={2}>
              {drop.note ? `Drop pin: ${drop.note}` : `${buyer} dropped a pin`}
            </Text>
            <ChevronRight size={18} color={colors.textMuted} />
          </Tap>
        )}
        <View style={styles.row}>
          {elsewhere ? (
            <Tap style={[styles.primary, styles.flexBtn]} onPress={start} disabled={starting} scaleTo={0.97}>
              {starting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Share from here</Text>}
            </Tap>
          ) : drop ? (
            <Tap style={[styles.primary, styles.flexBtn]} onPress={openDirections} scaleTo={0.97}>
              <Navigation size={18} color="#fff" />
              <Text style={styles.primaryText}>Directions</Text>
            </Tap>
          ) : null}
          <Tap
            style={[styles.secondary, styles.flexBtn, { marginTop: spacing.md }]}
            disabled={stopping}
            scaleTo={0.97}
            onPress={() =>
              showAlert({
                title: "Stop sharing your location?",
                message: `${buyer} won't see where you are any more.`,
                kind: "info",
                buttons: [
                  { text: "Keep sharing", style: "cancel" },
                  { text: "Stop", style: "destructive", onPress: stop },
                ],
              })
            }
          >
            <Text style={[styles.secondaryText, { color: colors.textMuted }]}>Stop sharing</Text>
          </Tap>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: colors.primaryTint }]}>
          <Radio size={20} color={colors.primaryText} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>Ride Along</Text>
          <Text style={styles.sub}>
            Setting off? Share your location and {buyer} watches you come to them, with a time to arrival. It stops by itself when the order is delivered.
          </Text>
        </View>
      </View>
      {drop && (
        <Tap style={styles.dropRow} onPress={openDirections} scaleTo={0.985} accessibilityLabel="Directions to the drop pin">
          <MapPin size={18} color={colors.primaryText} />
          <Text style={styles.dropText} numberOfLines={2}>
            {drop.note ? `Drop pin: ${drop.note}` : `${buyer} dropped a pin`}
          </Text>
          <Navigation size={16} color={colors.primaryText} />
        </Tap>
      )}
      <Tap style={styles.primary} onPress={start} disabled={starting} scaleTo={0.97}>
        {starting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Start Ride Along</Text>}
      </Tap>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { padding: spacing.md + 4, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  preview: { height: 168, borderRadius: radius.md, marginBottom: spacing.md },
  head: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm + 4 },
  liveHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text, lineHeight: fontSize.lg * 1.3 },
  sub: { fontSize: fontSize.base, color: colors.textMuted, lineHeight: fontSize.base * 1.45, marginTop: 2 },
  row: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  flexBtn: { flexGrow: 1, flexBasis: 140 },
  primary: {
    flexDirection: "row",
    gap: spacing.sm,
    height: controlHeight.secondary,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryFill,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.md,
  },
  primaryText: { color: "#fff", fontSize: fontSize.md, fontWeight: fontWeight.bold },
  secondary: { height: controlHeight.secondary, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", marginTop: spacing.md },
  secondaryWide: {
    flexDirection: "row",
    gap: spacing.sm,
    height: controlHeight.secondary,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryTint,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.md,
  },
  secondaryText: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.primaryText },
  dropRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md, padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: colors.background },
  dropText: { flex: 1, fontSize: fontSize.base, color: colors.text, fontWeight: fontWeight.medium },
}));
