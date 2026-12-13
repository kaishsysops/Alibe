import React from "react";
import { View, Platform, Share } from "react-native";
import { Text } from "../i18n/Text";
import { Receipt, Printer, Share2 } from "lucide-react-native";
import { Order } from "../api/client";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow } from "../theme/theme";
import Tap from "./Tap";

const mvr = (n: number) => `MVR ${n.toLocaleString("en-US")}`;
const PAID: Record<string, string> = { ALIBE_PAY: "Alibe Pay (card)", BANK_TRANSFER: "Bank transfer", CASH: "Cash" };
const SENT: Record<string, string> = { PICKUP: "Pickup", FERRY: "Ferry", COURIER: "Courier" };

// A receipt for a delivered order: for the buyer's records and a store's
// books. Prints (or saves as PDF) on the web, shares as text on phones.
export default function OrderReceipt({ order }: { order: Order }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const qty = order.quantity ?? 1;
  const number = order.id.slice(-8).toUpperCase();
  const date = new Date(order.deliveredAt ?? order.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const seller = order.listing.seller.store?.name ?? order.seller.name;
  const rows: Array<[string, string]> = [
    ["Order", `#${number}`],
    ["Date", date],
    ["Item", qty > 1 ? `${order.listing.title} × ${qty}` : order.listing.title],
    ["Sold by", seller],
    ["Bought by", order.buyer.name],
    ...(order.deliveryMethod ? ([["Delivery", SENT[order.deliveryMethod] ?? order.deliveryMethod]] as Array<[string, string]>) : []),
    ...(order.payWith ? ([["Paid by", PAID[order.payWith] ?? order.payWith]] as Array<[string, string]>) : []),
  ];

  const share = () => {
    const text = ["Alibe receipt", ...rows.map(([k, v]) => `${k}: ${v}`), `Total: ${mvr(order.amount)}`].join("\n");
    if (Platform.OS === "web") (globalThis as any).print?.();
    else void Share.share({ message: text });
  };

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Receipt size={18} color={colors.text} />
        <Text style={styles.title}>Receipt</Text>
        <Tap style={styles.action} onPress={share} scaleTo={0.95} accessibilityLabel={Platform.OS === "web" ? "Print or save the receipt" : "Share the receipt"}>
          {Platform.OS === "web" ? <Printer size={15} color={colors.text} /> : <Share2 size={15} color={colors.text} />}
          <Text style={styles.actionText}>{Platform.OS === "web" ? "Print" : "Share"}</Text>
        </Tap>
      </View>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.row}>
          <Text style={styles.key}>{k}</Text>
          <Text style={styles.value} numberOfLines={2}>
            {v}
          </Text>
        </View>
      ))}
      <View style={[styles.row, styles.total]}>
        <Text style={styles.totalKey}>Total</Text>
        <Text style={styles.totalValue}>{mvr(order.amount)}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md + 2, gap: spacing.sm, ...cardShadow },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: 4 },
  title: { flex: 1, fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text },
  action: { flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: spacing.sm + 4, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  actionText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  row: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
  key: { fontSize: fontSize.sm, color: colors.textMuted },
  value: { flex: 1, textAlign: "right", fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text },
  total: { marginTop: 4, paddingTop: spacing.sm + 2, borderTopWidth: 1, borderTopColor: colors.border },
  totalKey: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  totalValue: { fontSize: fontSize.base, fontWeight: fontWeight.extrabold, color: colors.text },
}));
