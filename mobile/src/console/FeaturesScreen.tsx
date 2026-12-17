import React, { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import Switch from "../components/Switch";
import { Text } from "../i18n/Text";
import { Languages, LucideIcon } from "lucide-react-native";
import { api, errorMessage, Features } from "../api/client";
import { useToast } from "../components/Toast";
import StaffOnly from "../components/StaffOnly";
import { RowSkeleton } from "../components/Skeleton";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";
import { useConsolePage } from "./layout";

// Admin > Features: switches for whole features (backend/src/features.ts).
// Each is off until switched on here, and the app picks it up within a minute.
const FEATURES: Array<{ key: keyof Features; Icon: LucideIcon; title: string; on: string; off: string }> = [
  {
    key: "dhivehi",
    Icon: Languages,
    title: "Dhivehi language",
    on: "People can switch the app to Dhivehi (English | ދިވެހި) on the welcome screen, in Profile and in Appearance.",
    off: "Everyone sees English. People who chose Dhivehi get it back when this is switched on again.",
  },
];

function FeaturesInner() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const page = useConsolePage();
  const [f, setF] = useState<Features | null>(null);

  useEffect(() => {
    api.adminFeatures().then(setF).catch((e) => toast.error(errorMessage(e)));
  }, [toast]);

  const flip = (key: keyof Features, value: boolean) => {
    if (!f) return;
    const before = f;
    const next = { ...f, [key]: value };
    setF(next);
    api
      .saveAdminFeatures(next)
      .then((saved) => {
        setF(saved);
        toast.success(value ? "Switched on. People see it within a minute." : "Switched off.");
      })
      .catch((e) => {
        setF(before);
        toast.error(errorMessage(e));
      });
  };

  return (
    <ScrollView contentContainerStyle={[{ padding: spacing.md, gap: spacing.sm }, page]}>
      {!f ? (
        <RowSkeleton count={2} />
      ) : (
        FEATURES.map(({ key, Icon, title, on, off }) => (
          <View key={key} style={styles.row}>
            <View style={styles.icon}>
              <Icon size={20} color={colors.primaryText} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.text}>{f[key] ? on : off}</Text>
            </View>
            <Switch value={f[key]} onValueChange={(v) => flip(key, v)} trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#fff" accessibilityLabel={title} />
          </View>
        ))
      )}
    </ScrollView>
  );
}

export default function FeaturesScreen() {
  return (
    <StaffOnly title="Features">
      <FeaturesInner />
    </StaffOnly>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
  title: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  text: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.45 },
}));
