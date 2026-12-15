import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Hand, Ship, Truck, Check, Package } from "lucide-react-native";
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
// `more`: the seller's other items. Ticking some makes it one order for all
// of them, sent as one parcel: one delivery fee (the highest of theirs),
// one payment, one handover. Items that can't go the chosen way are hidden.
export function BuyNowSheet({
  visible,
  onClose,
  listing,
  more = [],
  onBuy,
}: {
  visible: boolean;
  onClose: () => void;
  listing: Listing;
  more?: Listing[];
  onBuy: (quantity: number, delivery: DeliveryOption, extra: Listing[]) => Promise<void>;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const options: DeliveryOption[] = listing.deliveryOptions?.length ? listing.deliveryOptions : ["PICKUP"];
  const [delivery, setDelivery] = useState<DeliveryOption>(options[0]);
  const [quantity, setQuantity] = useState(1);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    if (!visible) return;
    setDelivery(options[0]);
    setQuantity(1);
    setPicked([]);
  }, [visible]);

  // The seller's other items that can go the same way as this one.
  const addable = more.filter((l) => l.id !== listing.id && (l.deliveryOptions?.length ? l.deliveryOptions : ["PICKUP"]).includes(delivery)).slice(0, 12);
  const extra = addable.filter((l) => picked.includes(l.id));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const stock = Math.max(1, listing.quantity ?? 1);
  const all = [listing, ...extra];
  const fees = all.map((l) => l.deliveryFee).filter((f): f is number => f != null);
  const fee = extra.length ? (fees.length ? Math.max(...fees) : null) : listing.deliveryFee;
  const deliveryCost = delivery === "PICKUP" ? 0 : (fee ?? 0);
  const itemsCost = listing.price * quantity + extra.reduce((s, l) => s + l.price, 0);
  const total = itemsCost + deliveryCost;
  // What one parcel saves against buying each separately.
  const saved = delivery === "PICKUP" || !extra.length ? 0 : all.reduce((s, l) => s + (l.deliveryFee ?? 0), 0) - deliveryCost;
  const count = quantity + extra.length;
  const seller = listing.seller.name.split(" ")[0];
  const [buy, busy] = useSingleFlight(() => onBuy(quantity, delivery, extra));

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

        {addable.length > 0 && (
          <>
            <View style={styles.moreHead}>
              <Text style={styles.label}>Add more from {seller}</Text>
              <Text style={styles.moreHint}>{delivery === "PICKUP" ? "Collect it all at once" : "One parcel, one delivery fee"}</Text>
            </View>
            <View style={{ gap: spacing.xs + 2 }}>
              {addable.map((l) => {
                const on = picked.includes(l.id);
                return (
                  <Tap key={l.id} style={[styles.more, on && styles.optionOn]} onPress={() => toggle(l.id)} scaleTo={0.98} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${l.title}, ${mvr(l.price)}`}>
                    <ListingImage uri={l.images[0]} style={styles.moreThumb} />
                    <Text style={[styles.moreTitle, on && { color: colors.text }]} numberOfLines={1}>
                      {l.title}
                    </Text>
                    <Text style={styles.optionCost}>{mvr(l.price)}</Text>
                    <View style={[styles.check, on && { borderColor: colors.primaryFill, backgroundColor: colors.primaryFill }]}>{on && <Check size={12} color="#fff" strokeWidth={3} />}</View>
                  </Tap>
                );
              })}
            </View>
          </>
        )}

        <View style={styles.summary}>
          {extra.length ? (
            <Row label={`${count} items`} value={mvr(itemsCost)} />
          ) : (
            <Row label={quantity > 1 ? `Item × ${quantity}` : "Item"} value={mvr(listing.price * quantity)} />
          )}
          {delivery !== "PICKUP" && <Row label={extra.length ? "Delivery, one parcel" : "Delivery"} value={fee == null ? "In chat" : deliveryCost ? mvr(deliveryCost) : "Free"} />}
          {saved > 0 && (
            <View style={styles.savedRow}>
              <Package size={14} color={colors.success} />
              <Text style={styles.saved}>You save {mvr(saved)} on delivery</Text>
            </View>
          )}
          <View style={styles.divider} />
          <Row label="Total" value={mvr(total)} strong />
        </View>

        <Text style={styles.helper}>
          {listing.acceptsCard
            ? `Next, pay with Alibe Pay. Alibe holds it and ${seller} is paid only once you have the item. Pay within 2 days to keep it.`
            : `You'll pay ${seller} directly: cash when it's in your hands, or by bank transfer.`}
        </Text>

        <Tap style={styles.primary} onPress={() => buy()} disabled={busy} accessibilityLabel={extra.length ? `Buy ${count} items for ${mvr(total)}` : `Buy for ${mvr(total)}`}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{extra.length ? `Buy ${count} items for ${mvr(total)}` : `Buy for ${mvr(total)}`}</Text>}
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
  moreHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: spacing.sm, flexWrap: "wrap" },
  moreHint: { fontSize: fontSize.caption, color: colors.textMuted },
  more: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, minHeight: 52, paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  moreThumb: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.photoWell },
  moreTitle: { flex: 1, fontSize: fontSize.base, color: colors.textMuted, fontWeight: fontWeight.semibold },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  savedRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  saved: { fontSize: fontSize.sm, color: colors.success, fontWeight: fontWeight.semibold },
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
