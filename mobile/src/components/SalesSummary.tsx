import React, { useCallback, useState } from "react";
import { View } from "react-native";
import { Text } from "../i18n/Text";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { TrendingUp, TrendingDown, PackageCheck } from "lucide-react-native";
import { api } from "../api/client";
import { useAuth } from "../api/AuthContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, fonts } from "../theme/theme";
import Tap from "./Tap";

type Summary = Awaited<ReturnType<typeof api.salesSummary>>;

// "This month: MVR 12,400 from 5 sold" at the top of My listings, with a
// nudge when orders are waiting to be sent. Hidden until there's a sale.
export default function SalesSummary() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles();
  const navigation = useNavigation<any>();
  const [s, setS] = useState<Summary | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (user) api.salesSummary(user.id).then(setS).catch(() => {});
    }, [user?.id])
  );
  if (!s || (s.month.amount === 0 && s.lastMonthAmount === 0 && s.toSend === 0)) return null;
  // No sales yet: just the job at hand, not a discouraging "MVR 0".
  if (s.month.amount === 0 && s.lastMonthAmount === 0) {
    return (
      <Tap style={styles.card} onPress={() => navigation.navigate("Orders", { tab: "SELLING" })} scaleTo={0.98} accessibilityRole="button">
        <PackageCheck size={20} color={colors.primaryText} />
        <Text style={[styles.subText, { flex: 1, color: colors.text, fontSize: fontSize.base, fontWeight: fontWeight.bold }]}>
          {s.toSend} order{s.toSend === 1 ? "" : "s"} to send
        </Text>
        <Text style={[styles.subText, { color: colors.primaryText, fontWeight: fontWeight.bold }]}>Open</Text>
      </Tap>
    );
  }
  const up = s.month.amount >= s.lastMonthAmount;
  const Trend = up ? TrendingUp : TrendingDown;
  const monthName = new Date().toLocaleDateString("en-GB", { month: "long" });
  return (
    <View style={styles.card}>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>Sales in {monthName}</Text>
        <Text style={styles.amount}>MVR {s.month.amount.toLocaleString("en-US")}</Text>
        <View style={styles.sub}>
          <Trend size={14} color={up ? colors.success : colors.textMuted} />
          <Text style={styles.subText}>
            {s.month.sold} sold · last month MVR {s.lastMonthAmount.toLocaleString("en-US")}
          </Text>
        </View>
      </View>
      {s.toSend > 0 && (
        <Tap style={styles.toSend} onPress={() => navigation.navigate("Orders", { tab: "SELLING" })} scaleTo={0.95} accessibilityLabel={`${s.toSend} orders to send`}>
          <PackageCheck size={16} color="#fff" />
          <Text style={styles.toSendText}>{s.toSend} to send</Text>
        </Tap>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md + 2, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  label: { fontSize: fontSize.sm, color: colors.textMuted, fontWeight: fontWeight.semibold },
  amount: { fontFamily: fonts.display, fontSize: 26, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: -0.5, marginTop: 2 },
  sub: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  subText: { fontSize: fontSize.sm, color: colors.textMuted },
  toSend: { flexDirection: "row", alignItems: "center", gap: 6, height: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.primaryFill },
  toSendText: { color: "#fff", fontSize: fontSize.sm, fontWeight: fontWeight.bold },
}));
