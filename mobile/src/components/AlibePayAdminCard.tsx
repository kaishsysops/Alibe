import React, { useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import Switch from "./Switch";
import { Text } from "../i18n/Text";
import { Rocket, BadgeCheck } from "lucide-react-native";
import { api, AlibePaySettings, errorMessage } from "../api/client";
import { useToast } from "./Toast";
import { useAppAlert } from "./AppAlertProvider";
import { AlibePayMark } from "./AlibePay";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";

// Admin > Payments > Bank & cards: launching Alibe Pay to everyone. Until it's
// launched only staff see it (backend/src/alibePay.ts). Launching starts a
// 30-day "new" campaign on the home page.
export default function AlibePayAdminCard({ cardMode }: { cardMode?: "live" | "simulated" | "off" }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const showAlert = useAppAlert();
  const [data, setData] = useState<AlibePaySettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.adminAlibePay().then(setData).catch(() => {});
  }, []);
  if (!data) return null;

  const save = async (next: AlibePaySettings, done: string) => {
    setBusy(true);
    try {
      setData(await api.saveAdminAlibePay({ launched: next.launched, verifiedSellers: next.verifiedSellers }));
      toast.success(done);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const setLaunched = (on: boolean) =>
    showAlert({
      title: on ? "Launch Alibe Pay?" : "Take Alibe Pay down?",
      message: on
        ? `Everyone will see Alibe Pay: badges on items, the "new" banner on the home page for 30 days, and the option to pay by card.${cardMode !== "live" ? " Card payments aren't live with BML yet, so buyers won't be able to pay until they are." : ""}`
        : "Only staff will see it again. Orders already paid carry on as normal.",
      kind: on ? "info" : "warning",
      buttons: [
        { text: "Cancel", style: "cancel" },
        { text: on ? "Launch" : "Take down", style: on ? "default" : "destructive", onPress: () => save({ ...data, launched: on }, on ? "Alibe Pay is live for everyone." : "Alibe Pay is hidden again.") },
      ],
    });

  return (
    <View style={[styles.card, data.launched && { borderColor: `${colors.success}66` }]}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <AlibePayMark size={18} />
        </View>
        <View style={[styles.pill, { backgroundColor: data.launched ? `${colors.success}1A` : `${colors.textMuted}1A` }]}>
          <Text style={[styles.pillText, { color: data.launched ? colors.success : colors.textMuted }]}>{data.launched ? "Launched" : "Not launched"}</Text>
        </View>
      </View>
      <Text style={styles.help}>
        {data.launched
          ? `Live for everyone${data.launchedAt ? ` since ${new Date(data.launchedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : ""}.`
          : "Not launched yet. While test mode is on, any account can try it with pretend money. Launch when you're ready."}
      </Text>
      <View style={styles.row}>
        <Rocket size={18} color={colors.textMuted} />
        <Text style={styles.rowText}>Launched for everyone</Text>
        {busy ? <ActivityIndicator color={colors.primaryText} /> : <Switch value={data.launched} onValueChange={setLaunched} trackColor={{ true: colors.success, false: colors.border }} />}
      </View>
      <View style={styles.row}>
        <BadgeCheck size={18} color={colors.textMuted} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowText}>Offer to verified sellers too</Text>
          <Text style={styles.sub}>Off: only Premium sellers and stores can take Alibe Pay.</Text>
        </View>
        <Switch value={data.verifiedSellers} disabled={busy} onValueChange={(v) => save({ ...data, verifiedSellers: v }, v ? "Verified sellers can now take Alibe Pay." : "Only Premium sellers and stores now.")} trackColor={{ true: colors.success, false: colors.border }} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.border, gap: spacing.sm, ...cardShadow },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  pill: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  pillText: { fontSize: fontSize.caption, fontWeight: fontWeight.bold },
  help: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.45 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  rowText: { flex: 1, fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text },
  sub: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 1 },
}));
