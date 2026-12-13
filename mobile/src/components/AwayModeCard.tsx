import React, { useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { Palmtree } from "lucide-react-native";
import { api, errorMessage } from "../api/client";
import { useAuth } from "../api/AuthContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";
import { useToast } from "./Toast";
import Tap from "./Tap";

const LENGTHS = [
  { days: 3, label: "3 days" },
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
  { days: 30, label: "1 month" },
];

// Away mode: on a break? Listings stay up, buyers see when you're back.
export default function AwayModeCard() {
  const { user, updateUser } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles();
  const toast = useToast();
  const [note, setNote] = useState(user?.awayNote ?? "");
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const until = user.awayUntil && new Date(user.awayUntil) > new Date() ? new Date(user.awayUntil) : null;

  const save = async (awayUntil: Date | null) => {
    setBusy(true);
    try {
      const u = await api.updateProfile(user.id, { awayUntil: awayUntil?.toISOString() ?? null, awayNote: awayUntil ? note.trim() || null : null });
      await updateUser({ awayUntil: u.awayUntil ?? null, awayNote: u.awayNote ?? null });
      toast.success(awayUntil ? "You're away. Buyers will see when you're back." : "Welcome back. Away mode is off.");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save that. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}>
          <Palmtree size={18} color={colors.gold} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Away mode</Text>
          <Text style={styles.sub}>
            {until ? `On until ${until.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.` : "Going on a break? Your items stay up and buyers see when you're back."}
          </Text>
        </View>
      </View>
      {until ? (
        <Tap style={styles.offBtn} onPress={() => save(null)} disabled={busy} scaleTo={0.97}>
          <Text style={styles.offText}>I'm back, turn it off</Text>
        </Tap>
      ) : (
        <>
          <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder="Note for buyers (optional)" placeholderTextColor={colors.textMuted} maxLength={140} />
          <View style={styles.row}>
            {LENGTHS.map((l) => (
              <Tap key={l.days} style={styles.chip} onPress={() => save(new Date(Date.now() + l.days * 86_400_000))} disabled={busy} scaleTo={0.95} accessibilityLabel={`Away for ${l.label}`}>
                <Text style={styles.chipText}>{l.label}</Text>
              </Tap>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md + 2, gap: spacing.sm + 4, ...cardShadow },
  head: { flexDirection: "row", gap: spacing.sm + 4, alignItems: "flex-start" },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: `${colors.gold}1A`, alignItems: "center", justifyContent: "center" },
  title: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  sub: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: fontSize.sm * 1.4 },
  input: { height: 46, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm + 4, fontSize: fontSize.sm, color: colors.text, backgroundColor: colors.background, outlineStyle: "none" as any },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { height: 38, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  chipText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  offBtn: { height: 44, borderRadius: radius.pill, backgroundColor: colors.text, alignItems: "center", justifyContent: "center" },
  offText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.background },
}));
