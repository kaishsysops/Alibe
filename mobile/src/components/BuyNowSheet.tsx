import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Hand, Ship, Truck, Check } from "lucide-react-native";
import { Text } from "../i18n/Text";
import { DeliveryOption, Listing } from "../api/client";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, controlHeight } from "../theme/theme";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { Sheet } from "./Sheet";
import QuantityStepper from "./QuantityStepper";
import { ListingImage } from "./ListingCard";
import Tap from "./Tap";

const mvr = (n: number) => `MVR ${n.toLocaleString("en-US")}`;
const ICON = { PICKUP: Hand, FERRY: Ship, COURIER: Truck } as const;

// Buy now: how many, pickup or delivery (with its fee), the total and how
// paying works, on one sheet. The total here is what the order will be for.
export function BuyNowSheet({
  visible,
  onClose,
  listing,
  onBuy,
}: {
  visible: boolean;
  onClose: () => void;
  listing: Listing;
  onBuy: (quantity: number, delivery: DeliveryOption) => Promise<void>;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const options: DeliveryOption[] = listing.deliveryOptions?.length ? listing.deliveryOptions : ["PICKUP"];
  const [delivery, setDelivery] = useState<DeliveryOption>(options[0]);
  const [quantity, setQuantity] = useState(1);
  useEffect(() => {
    if (!visible) return;
    setDelivery(options[0]);
    setQuantity(1);
  }, [visible]);

  const stock = Math.max(1, listing.quantity ?? 1);
  const fee = listing.deliveryFee;
  const deliveryCost = delivery === "PICKUP" ? 0 : (fee ?? 0);
  const total = listing.price * quantity + deliveryCost;
  const seller = listing.seller.name.split(" ")[0];
  const [buy, busy] = useSingleFlight(() => onBuy(quantity, delivery));

  const optionLabel = (o: DeliveryOption) => (o === "PICKUP" ? `Pick up in ${listing.island.name}` : o === "FERRY" ? "Send by ferry" : "Send by courier");
  const optionCost = (o: DeliveryOption) => (o === "PICKUP" ? "Free" : fee == null ? "Agree in chat" : fee === 0 ? "Free" : mvr(fee));

  return (
    <Sheet visible={visible} onClose={onClose} title="Buy now">
      <View style={styles.body}>
        <View style={styles.item}>
          <ListingImage uri={listing.images[0]} style={styles.thumb} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.itemTitle} numberOfLines={2}>
              {listing.title}
            </Text>
            <Text style={styles.itemPrice}>{mvr(listing.price)}</Text>
          </View>
          {stock > 1 && <QuantityStepper value={quantity} onChange={setQuantity} min={1} max={stock} label="How many" />}
        </View>

        <Text style={styles.label}>How you'll get it</Text>
        <View style={{ gap: spacing.sm }}>
          {options.map((o) => {
            const Icon = ICON[o];
            const on = delivery === o;
            return (
              <Tap key={o} style={[styles.option, on && styles.optionOn]} onPress={() => setDelivery(o)} scaleTo={0.98} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <Icon size={18} color={on ? colors.primaryText : colors.textMuted} />
                <Text style={[styles.optionText, on && { color: colors.text }]}>{optionLabel(o)}</Text>
                <Text style={styles.optionCost}>{optionCost(o)}</Text>
                <View style={[styles.radio, on && { borderColor: colors.primaryFill, backgroundColor: colors.primaryFill }]}>{on && <Check size={12} color="#fff" strokeWidth={3} />}</View>
              </Tap>
            );
          })}
        </View>
        {delivery !== "PICKUP" && fee == null && <Text style={styles.helper}>{seller} hasn't set a delivery cost. Agree it in the chat; it isn't in this total.</Text>}

        <View style={styles.summary}>
          <Row label={quantity > 1 ? `Item × ${quantity}` : "Item"} value={mvr(listing.price * quantity)} />
          {delivery !== "PICKUP" && <Row label="Delivery" value={fee == null ? "In chat" : deliveryCost ? mvr(deliveryCost) : "Free"} />}
          <View style={styles.divider} />
          <Row label="Total" value={mvr(total)} strong />
        </View>

        <Text style={styles.helper}>
          {listing.acceptsCard
            ? `Next, pay with Alibe Pay. Alibe holds it and ${seller} is paid only once you have the item. Pay within 2 days to keep it.`
            : `You'll pay ${seller} directly: cash when it's in your hands, or by bank transfer.`}
        </Text>

        <Tap style={styles.primary} onPress={() => buy()} disabled={busy} accessibilityLabel={`Buy for ${mvr(total)}`}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Buy for {mvr(total)}</Text>}
        </Tap>
      </View>
    </Sheet>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, strong && styles.rowStrong]}>{label}</Text>
      <Text style={[styles.rowValue, strong && styles.rowStrong]}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.sm },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  thumb: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.border },
  itemTitle: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text },
  itemPrice: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2, fontVariant: ["tabular-nums"] },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text, marginTop: spacing.md },
  option: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, minHeight: 52, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  optionOn: { borderColor: colors.primaryFill, backgroundColor: colors.primaryTint },
  optionText: { flex: 1, fontSize: fontSize.base, color: colors.textMuted, fontWeight: fontWeight.semibold },
  optionCost: { fontSize: fontSize.sm, color: colors.textMuted, fontVariant: ["tabular-nums"] },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  helper: { fontSize: fontSize.caption, color: colors.textMuted, lineHeight: 17 },
  summary: { marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.background, gap: spacing.xs + 2 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  rowLabel: { fontSize: fontSize.base, color: colors.textMuted },
  rowValue: { fontSize: fontSize.base, color: colors.text, fontVariant: ["tabular-nums"] },
  rowStrong: { color: colors.text, fontWeight: fontWeight.extrabold, fontSize: fontSize.md },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  primary: { height: controlHeight.primary, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  primaryText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.lg },
}));
