import React, { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LocateFixed } from "lucide-react-native";
import { Text, TextInput } from "../i18n/Text";
import { api, errorMessage } from "../api/client";
import { BackButton } from "../components/ScreenHeader";
import Tap from "../components/Tap";
import { useToast } from "../components/Toast";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { useKeyboardVisible } from "../hooks/useKeyboardVisible";
import RideAlongMap from "../components/rideAlong/RideAlongMap";
import { MapPoint } from "../components/rideAlong/mapProps";
import { currentPosition } from "../components/rideAlong/sharing";
import { haptics } from "../utils/haptics";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, controlHeight, fonts } from "../theme/theme";

// The buyer's drop pin: move the map under the pin to where the order should
// come, add a note (gate, floor, landmark), save. The seller sees it only
// while they're delivering this order, or for a day after it's delivered.
const inMaldives = (p: MapPoint) => p.lat >= -1.5 && p.lat <= 8.5 && p.lng >= 72 && p.lng <= 74.5;

export default function DropPinScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const toast = useToast();
  const id: string = route.params?.id;
  const typing = useKeyboardVisible();

  const [start, setStart] = useState<MapPoint | null | undefined>(undefined);
  const [center, setCenter] = useState<MapPoint | null>(null);
  const [note, setNote] = useState("");
  const [locating, setLocating] = useState(false);
  const [mapKey, setMapKey] = useState(0);
  const [mapError, setMapError] = useState(false);

  // Open on the pin they already dropped, if any.
  useEffect(() => {
    api
      .rideAlong(id)
      .then((v) => {
        setStart(v.drop ? { lat: v.drop.lat, lng: v.drop.lng } : null);
        setNote(v.drop?.note ?? "");
      })
      .catch(() => setStart(null));
  }, [id]);

  const locate = async () => {
    setLocating(true);
    const here = await currentPosition().catch(() => null);
    setLocating(false);
    if (!here) return toast.error("Couldn't find your location. Move the map to the spot instead.");
    if (!inMaldives(here)) return toast.info("You seem to be outside the Maldives. Move the map to the spot instead.");
    setStart(here);
    setMapKey((k) => k + 1);
  };

  const [save, saving] = useSingleFlight(async () => {
    if (!center) return;
    if (!inMaldives(center)) return toast.error("Put the pin somewhere in the Maldives.");
    try {
      await api.rideAlongSetDrop(id, { lat: center.lat, lng: center.lng, note: note.trim() || undefined });
      haptics.success();
      toast.success("Drop pin saved.");
      navigation.goBack();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save the pin. Please try again."));
    }
  });

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ flex: 1 }}>
        {start !== undefined && !mapError ? (
          <RideAlongMap key={mapKey} mode="pick" start={start} onCenter={setCenter} onError={() => setMapError(true)} style={{ flex: 1 }} />
        ) : (
          <View style={[{ flex: 1 }, styles.center]}>
            {mapError ? <Text style={styles.fallback}>The map couldn't load. Check your connection and try again.</Text> : <ActivityIndicator color={colors.primary} />}
          </View>
        )}
        <View style={[styles.topRow, { top: insets.top + spacing.xs }]} pointerEvents="box-none">
          <BackButton variant="floating" />
          <Tap style={styles.locate} onPress={locate} disabled={locating} scaleTo={0.92} accessibilityLabel="Use my location">
            {locating ? <ActivityIndicator color={colors.text} /> : <LocateFixed size={20} color={colors.text} />}
            <Text style={styles.locateText}>Use my location</Text>
          </Tap>
        </View>
      </View>

      <View style={[styles.sheet, { paddingBottom: (typing ? 0 : insets.bottom) + spacing.md }]}>
        {!typing && (
          <>
            <Text style={styles.title}>Where should it go?</Text>
            <Text style={styles.sub}>Move the map so the pin sits on the spot. Your seller sees it only while they deliver this order.</Text>
          </>
        )}
        <Text style={styles.label}>
          Note for the seller <Text style={styles.optional}>(optional)</Text>
        </Text>
        <TextInput
          style={styles.input}
          value={note}
          onChangeText={(t) => setNote(t.slice(0, 200))}
          placeholder="Blue gate, 3rd floor, next to the mosque"
          placeholderTextColor={colors.textMuted}
          returnKeyType="done"
          maxLength={200}
        />
        <Tap style={[styles.save, (!center || saving) && { opacity: 0.5 }]} onPress={save} disabled={!center || saving} scaleTo={0.97}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save drop pin</Text>}
        </Tap>
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: "center", justifyContent: "center", padding: spacing.xl },
  fallback: { color: colors.textMuted, fontSize: fontSize.base, textAlign: "center" },
  topRow: { position: "absolute", left: spacing.md, right: spacing.md, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  locate: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.card, ...cardShadow },
  locateText: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text },
  sheet: { paddingTop: spacing.lg, paddingHorizontal: spacing.md + 4, backgroundColor: colors.card, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, ...cardShadow },
  title: { fontFamily: fonts.display, fontSize: fontSize.xl, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.2 },
  sub: { fontSize: fontSize.base, color: colors.textMuted, lineHeight: fontSize.base * 1.4, marginTop: 4 },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text, marginTop: spacing.md, marginBottom: 6 },
  optional: { color: colors.textMuted, fontWeight: fontWeight.regular },
  input: { height: controlHeight.input, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: spacing.md, fontSize: fontSize.md, color: colors.text },
  save: { height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center", marginTop: spacing.md },
  saveText: { color: "#fff", fontSize: fontSize.lg, fontWeight: fontWeight.bold },
}));
