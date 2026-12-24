import OrderReceipt from "../components/OrderReceipt";
import FormScroll from "../components/FormScroll";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Linking, Platform, RefreshControl, ScrollView, View } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Banknote,
  Check,
  CheckCircle2,
  Handshake,
  KeyRound,
  Landmark,
  MessageCircle,
  Package,
  Ship,
  Truck,
  AlertTriangle,
  XCircle,
  ImagePlus,
  CreditCard,
  ShieldCheck,
  RotateCcw,
  Wallet,
  Clock,
  Copy,
} from "lucide-react-native";
import { api, DeliveryOption, DispatchDetails, errorMessage, Listing, mediaUrl, newClientId, Order, PayWith, uploadMedia } from "../api/client";
import HomeRail from "../components/HomeRail";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import DisputePanel from "../components/DisputePanel";
import RideAlongCard from "../components/rideAlong/RideAlongCard";
import { ContactIconButtons } from "../components/ContactButtons";
import { useAuth, DRAFT_PREFIX } from "../api/AuthContext";
import PaymentLogos from "../components/PaymentLogos";
import ScreenHeader from "../components/ScreenHeader";
import WebNavBar from "../components/WebNavBar";
import EmptyState from "../components/EmptyState";
import { ListingImage } from "../components/ListingCard";
import { Skeleton, SkeletonGroup } from "../components/Skeleton";
import { useToast } from "../components/Toast";
import { useAppAlert } from "../components/AppAlertProvider";
import { Sheet } from "../components/Sheet";
import { ReviewSheet } from "../components/TrustSheets";
import Tap from "../components/Tap";
import { useConfetti } from "../components/Confetti";
import { AlibePayMark } from "../components/AlibePay";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { usePersistentState } from "../hooks/usePersistentState";
import { useResponsive } from "../hooks/useResponsive";
import { animateLayout, FadeIn, FillLine, Pop, useShake } from "../components/Motion";
import Mascot from "../components/Mascot";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, cardShadow, controlHeight, contentWidth, fonts } from "../theme/theme";
import MediaViewer from "../components/MediaViewer";

const CODE_LENGTH = 4;
const MAX_CODE_ATTEMPTS = 5;

const METHODS: Array<{ value: DeliveryOption; label: string; hint: string; Icon: typeof Ship }> = [
  { value: "PICKUP", label: "Meet in person", hint: "The buyer collects it from you", Icon: Handshake },
  { value: "FERRY", label: "Send by ferry", hint: "Put it on a boat to their island", Icon: Ship },
  { value: "COURIER", label: "Courier or driver", hint: "Someone delivers it for you", Icon: Truck },
];

// Next few days as Maldives-time calendar dates, for the ferry departure.
function upcomingDays(count = 4) {
  const mvNow = new Date(Date.now() + 5 * 3600 * 1000);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(mvNow.getUTCFullYear(), mvNow.getUTCMonth(), mvNow.getUTCDate() + i));
    const label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });
    const iso = d.toISOString().slice(0, 10);
    return { label, iso };
  });
}

// "2:30" + PM on a given day -> ISO timestamp in Maldives time, or null.
function departureIso(dayIso: string, time: string, pm: boolean) {
  const m = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 1 || h > 12 || min > 59) return null;
  if (pm && h !== 12) h += 12;
  if (!pm && h === 12) h = 0;
  return `${dayIso}T${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}:00+05:00`;
}

const formatMvr = (n: number) => `MVR ${n.toLocaleString("en-US")}`;
const DELIVERY_LABEL: Record<DeliveryOption, string> = { PICKUP: "Pickup", FERRY: "By ferry", COURIER: "By courier" };
const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Indian/Maldives" });

export default function OrderDetailScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { isDesktopWeb, gutter } = useResponsive();
  const orderId: string = route.params?.id;

  const [order, setOrder] = useState<Order | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [problemOpen, setProblemOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  // Moving to a new step (sent, delivered...) animates the layout change.
  const updateOrder = useCallback((next: Order) => {
    setOrder((prev) => {
      if (prev && prev.status !== next.status) animateLayout();
      return next;
    });
  }, []);

  const load = useCallback(async () => {
    if (!user || !orderId) return;
    try {
      updateOrder(await api.order(orderId, user.id));
      setFailed(false);
    } catch {
      setOrder((prev) => {
        if (!prev) setFailed(true);
        return prev;
      });
    } finally {
      setRefreshing(false);
    }
  }, [user, orderId, updateOrder]);

  // Back from the card payment page (?paid=...): ask the server to check it.
  const toast = useToast();
  const paidParam: string | undefined = route.params?.paid;
  useEffect(() => {
    if (!paidParam || !user || !orderId) return;
    api
      .checkOrderCard(orderId)
      .then((o) => {
        updateOrder(o);
        const st = o.card?.status;
        if (st === "HELD" || st === "PAYOUT_DUE" || st === "PAYOUT_SENDING" || st === "PAID_OUT") toast.success("Paid with Alibe Pay. Alibe holds the money until you have the item.");
        else if (st === "REFUND_DUE") toast.info("This payment wasn't needed, so Alibe will refund it.");
        else toast.info("We haven't had the card payment confirmed yet. If you paid, it'll show here shortly.");
      })
      .catch((e) => toast.error(errorMessage(e)));
    navigation.setParams({ paid: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidParam, user, orderId]);

  // Refresh on focus and every 15s while open, so each side sees the other's
  // step (sent, code shared, delivered) without pulling.
  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, 15000);
      return () => clearInterval(t);
    }, [load])
  );

  if (failed) {
    return (
      <View style={styles.container}>
        {isDesktopWeb ? <WebNavBar /> : <ScreenHeader title="Order" />}
        <EmptyState icon={Package} tone="error" title="Order unavailable" message="We couldn't load this order. Check your connection and try again." actionLabel="Try again" onAction={load} />
      </View>
    );
  }

  const isSeller = order?.role === "SELLER";
  const other = order ? (isSeller ? order.buyer : order.seller) : null;
  const showPayment = !!order && (order.status === "AWAITING_DISPATCH" || order.status === "DISPATCHED" || !!order.card?.status);
  const paymentFirst = !isSeller || (!!order?.buyerPaidAt && !order?.sellerReceivedAt);

  const body = !order ? (
    <OrderSkeleton />
  ) : (
    <>
      <FadeIn>
      <Tap
        style={styles.itemCard}
        onPress={() => navigation.push("ProductDetail", { id: order.listingId })}
        disabled={!!order.items?.length}
        scaleTo={0.98}
        accessibilityLabel={order.items?.length ? undefined : `${order.listing.title}. Open the listing`}
      >
        <ListingImage uri={order.listing.images[0]} style={styles.itemThumb} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.itemTitle} numberOfLines={2}>
            {order.items?.length ? `${order.quantity} items, one order` : order.listing.title}
          </Text>
          <Text style={styles.itemPrice}>
            {formatMvr(order.amount)}
            {!order.items?.length && (order.quantity ?? 1) > 1 && <Text style={styles.itemQty}>{`  for ${order.quantity}`}</Text>}
          </Text>
          <Text style={styles.itemMeta} numberOfLines={1}>
            {isSeller ? `Sold to ${order.buyer.name}` : `From ${order.seller.name}`}
          </Text>
        </View>
      </Tap>
      {/* The facts people quote to each other and to support. After delivery the receipt carries them. */}
      {order.status !== "DELIVERED" && (
        <Text style={styles.orderFacts} selectable>
          {[`Order #${order.id.slice(-8).toUpperCase()}`, new Date(order.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), order.deliveryMethod ? DELIVERY_LABEL[order.deliveryMethod] : null]
            .filter(Boolean)
            .join("  ·  ")}
        </Text>
      )}
      {!!order.items?.length && (
        <View style={styles.lines}>
          {order.items.map((i) => (
            <Tap key={i.listingId} style={styles.line} onPress={() => navigation.push("ProductDetail", { id: i.listingId })} scaleTo={0.98} accessibilityLabel={`${i.title}, ${formatMvr(i.price * i.quantity)}`}>
              <ListingImage uri={i.image ?? undefined} style={styles.lineThumb} />
              <Text style={styles.lineTitle} numberOfLines={1}>
                {i.title}
                {i.quantity > 1 && <Text style={styles.itemQty}>{`  × ${i.quantity}`}</Text>}
              </Text>
              <Text style={styles.linePrice}>{formatMvr(i.price * i.quantity)}</Text>
            </Tap>
          ))}
          {!!order.deliveryFee && (
            <View style={styles.line}>
              <Text style={[styles.lineTitle, { paddingStart: 2 }]}>Delivery, one parcel</Text>
              <Text style={styles.linePrice}>{formatMvr(order.deliveryFee)}</Text>
            </View>
          )}
        </View>
      )}

      </FadeIn>

      <FadeIn delay={70}>
        <Steps order={order} />
      </FadeIn>

      {order.viaBuyNow && order.status === "AWAITING_DISPATCH" && (
        <FadeIn delay={90}>
          <BuyNowNote order={order} />
        </FadeIn>
      )}

      {/* How it's paid (and whether a card payment is held) before what to do
          next. Sellers see their own next step first, unless the buyer says
          they've paid and is waiting for the seller to confirm it. */}
      {showPayment && paymentFirst && (
        <FadeIn delay={105}>
          <PaymentCard order={order} onChange={updateOrder} />
        </FadeIn>
      )}

      {order.status === "DELIVERED" && (
        <FadeIn delay={120}>
          <OrderReceipt order={order} />
        </FadeIn>
      )}

      <FadeIn key={order.status} delay={140} style={{ gap: spacing.md }}>
        <NextStep order={order} onChange={updateOrder} onReport={() => setProblemOpen(true)} onReview={() => setReviewOpen(true)} />
      </FadeIn>

      {/* Ride Along: live location for deliveries (optional on both sides). */}
      {(order.status === "AWAITING_DISPATCH" || order.status === "DISPATCHED") && (
        <FadeIn delay={155}>
          <RideAlongCard order={order} />
        </FadeIn>
      )}

      {showPayment && !paymentFirst && (
        <FadeIn delay={170}>
          <PaymentCard order={order} onChange={updateOrder} />
        </FadeIn>
      )}

      {order.status === "DELIVERED" && order.role === "BUYER" && (
        <FadeIn delay={200}>
          <AfterDelivery order={order} />
        </FadeIn>
      )}

      {(order.status === "DISPUTED" || !!order.disputeOutcome) && (
        <FadeIn delay={180}>
          <DisputePanel orderId={order.id} />
        </FadeIn>
      )}


      <FadeIn delay={260}>
      <Tap style={styles.chatButton} onPress={() => navigation.navigate("ChatThread", { id: order.conversationId })} scaleTo={0.97}>
        <MessageCircle size={20} color={colors.primaryText} />
        <Text style={styles.chatButtonText}>Message {other?.name}</Text>
      </Tap>
      </FadeIn>

      {order.status === "AWAITING_DISPATCH" && isSeller && <CancelLink order={order} onChange={updateOrder} />}
      {/* A buyer can back out before paying (the server checks the same). */}
      {order.status === "AWAITING_DISPATCH" && !isSeller && !order.buyerPaidAt && (!order.card?.status || order.card.status === "FAILED") && (
        <CancelLink order={order} onChange={updateOrder} buyer />
      )}
      {(order.status === "AWAITING_DISPATCH" || order.status === "DISPATCHED") && !isSeller && (
        <Tap style={styles.textLink} onPress={() => setProblemOpen(true)} scaleTo={0.96}>
          <Text style={styles.textLinkText}>Something wrong? Report a problem</Text>
        </Tap>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      {isDesktopWeb ? <WebNavBar /> : <ScreenHeader title={isSeller ? "Your sale" : "Your order"} />}
      <FormScroll showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: gutter, paddingBottom: insets.bottom + spacing.xl },
          isDesktopWeb && styles.desktopColumn,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {body}
      </FormScroll>
      {order && <ProblemSheet visible={problemOpen} onClose={() => setProblemOpen(false)} order={order} onChange={updateOrder} />}
      {order && <ReviewSheet visible={reviewOpen} onClose={() => setReviewOpen(false)} listingId={order.listingId} sellerName={order.seller.name} />}
    </View>
  );

}

function CancelLink({ order, onChange, buyer }: { order: Order; onChange: (o: Order) => void; buyer?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const showAlert = useAppAlert();
  const [cancel] = useSingleFlight(async () => {
    if (!user) return;
    const before = order;
    onChange({ ...order, status: "CANCELLED" });
    try {
      onChange(await api.cancelOrder(order.id, user.id));
      toast.success(buyer ? "Order cancelled." : "Order cancelled. Your item is for sale again.");
    } catch (e) {
      onChange(before);
      toast.error(errorMessage(e, "Couldn't cancel the order. Please try again."));
    }
  });
  return (
    <Tap
      style={styles.textLink}
      scaleTo={0.96}
      onPress={() =>
        showAlert({
          title: "Cancel this order?",
          message: buyer ? `${order.seller.name} will be told, and the item goes back on sale.` : `${order.buyer.name} will be told, and your item goes back on sale.`,
          kind: "warning",
          buttons: [
            { text: "Keep order", style: "cancel" },
            { text: "Cancel order", style: "destructive", onPress: cancel },
          ],
        })
      }
    >
      <Text style={[styles.textLinkText, { color: colors.danger }]}>{buyer ? "Changed your mind? Cancel order" : "Can't sell it any more? Cancel order"}</Text>
    </Tap>
  );
}

// Three-step progress bar: confirmed -> sent -> delivered.
function Steps({ order }: { order: Order }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const seller = order.role === "SELLER";
  const labels = seller ? ["Sold", "Sent", "Delivered"] : ["Confirmed", "On the way", "Received"];
  const reached = order.status === "AWAITING_DISPATCH" ? 1 : order.status === "DISPATCHED" ? 2 : order.status === "DELIVERED" ? 3 : 0;
  if (order.status === "CANCELLED" || order.status === "DISPUTED") return null;
  return (
    <View style={styles.steps}>
      {labels.map((label, i) => {
        const done = i < reached;
        const current = i === reached - 1 && order.status !== "DELIVERED";
        return (
          <React.Fragment key={label}>
            {i > 0 && <FillLine filled={i < reached} color={colors.success} track={colors.border} style={styles.stepLine} />}
            <View style={styles.step}>
              <View style={[styles.stepDot, done && { backgroundColor: colors.success, borderColor: colors.success }, current && { borderColor: colors.success }]}>
                {done ? (
                  <Pop delay={120 + i * 140}>
                    <Check size={14} color="#fff" strokeWidth={3} />
                  </Pop>
                ) : (
                  <Text style={styles.stepNum}>{i + 1}</Text>
                )}
              </View>
              <Text style={[styles.stepLabel, done && { color: colors.text, fontWeight: fontWeight.semibold }]} numberOfLines={1}>
                {label}
              </Text>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

// The single "what do I do now" card, different for each side and status.
function NextStep({ order, onChange, onReport, onReview }: { order: Order; onChange: (o: Order) => void; onReport: () => void; onReview: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const seller = order.role === "SELLER";

  if (order.status === "AWAITING_DISPATCH") {
    return seller ? (
      <SendItemCard order={order} onChange={onChange} />
    ) : (
      <>
        <Card icon={Package} title={`${order.seller.name} is getting your ${order.items?.length ? "items" : "item"} ready`} text={`We'll tell you as soon as it's on the way. If ${order.seller.name} is slow, we'll remind them for you.`} />
        <CodeCard order={order} onChange={onChange} />
      </>
    );
  }
  if (order.status === "DISPATCHED") {
    return seller ? <EnterCodeCard order={order} onChange={onChange} /> : <BuyerOnTheWay order={order} onChange={onChange} />;
  }
  if (order.status === "DELIVERED") {
    return (
      <View style={[styles.card, styles.celebrate]}>
        {/* The seller just finished a sale; the buyer has their item in hand. */}
        <Mascot pose={seller ? "celebrate" : "bag"} size={112} />
        <Pop delay={250} from={0.85}>
          <Text style={styles.celebrateTitle}>All done!</Text>
        </Pop>
        <Text style={[styles.cardText, { textAlign: "center" }]}>
          {seller ? `${order.buyer.name} has the item. This sale is complete.` : `Enjoy your item. How was ${order.seller.name}?`}
        </Text>
        {!seller && (
          <View style={{ alignSelf: "stretch" }}>
            <BigButton label="Rate the seller" onPress={onReview} />
          </View>
        )}
      </View>
    );
  }
  if (order.status === "DISPUTED") {
    return (
      <Card
        icon={AlertTriangle}
        color={colors.danger}
        title="A problem was reported"
        text={`${order.problem ?? "The buyer reported a problem."}\n\nPlease sort it out together in the chat.`}
      />
    );
  }
  return <Card icon={XCircle} color={colors.textMuted} title="This order was cancelled" text={seller ? "The item is for sale again." : "Nothing more to do here."} />;
}

// After a delivery, the buyer's way back: buy the same thing again if it's
// still for sale, and more from a seller they now know delivers.
function AfterDelivery({ order }: { order: Order }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const [more, setMore] = useState<Listing[]>([]);
  useEffect(() => {
    let live = true;
    api
      .sellerListings(order.sellerId)
      .then((p) => live && setMore(p.items.filter((l) => l.id !== order.listingId && l.status === "ACTIVE").slice(0, 12)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [order.sellerId, order.listingId]);
  const again = order.listing.status === "ACTIVE" && (order.listing.quantity ?? 1) > 0;
  const first = order.seller.name.split(" ")[0];
  return (
    <View style={{ gap: spacing.sm }}>
      {again && (
        <Tap style={styles.againButton} onPress={() => navigation.push("ProductDetail", { id: order.listingId })} scaleTo={0.97}>
          <RotateCcw size={18} color={colors.primaryText} />
          <Text style={styles.againText}>Buy this again</Text>
        </Tap>
      )}
      {more.length > 0 && (
        <HomeRail
          title={`More from ${first}`}
          data={more}
          onPressItem={(l) => navigation.push("ProductDetail", { id: l.id })}
          onSeeAll={() => navigation.navigate("SellerProfile", { id: order.sellerId })}
          horizontalPadding={0}
        />
      )}
    </View>
  );
}

// Buy now: what the buyer picked and what happens next, in plain words, so
// neither side has to work it out from the chat.
function BuyNowNote({ order }: { order: Order }) {
  const seller = order.role === "SELLER";
  const how =
    order.requestedDelivery === "FERRY" ? "Delivery by ferry" : order.requestedDelivery === "COURIER" ? "Delivery by courier" : `Pickup in ${order.listing.island.name}`;
  const fee = order.deliveryFee ? ` (MVR ${order.deliveryFee.toLocaleString("en-US")} delivery included)` : "";
  const cardPaid = !!order.card?.status && !["PENDING", "FAILED"].includes(order.card.status);
  const paid = !!order.buyerPaidAt || cardPaid;
  const cash = order.payWith === "CASH";
  const next = seller
    ? paid
      ? "They've paid. Send it, or arrange the pickup."
      : cash
        ? "They'll pay cash at the handover. Agree a time in the chat."
        : "Wait for their payment before you send it. If they don't pay within 2 days, the order is cancelled and the item goes back on sale."
    : paid
      ? `Paid. ${order.seller.name} will get it ready.`
      : cash
        ? "You'll pay cash at the handover."
        : "Choose how to pay below. Unpaid orders are cancelled after 2 days.";
  return (
    <Card
      icon={order.requestedDelivery === "FERRY" ? Ship : order.requestedDelivery === "COURIER" ? Truck : Handshake}
      title={seller ? `${order.buyer.name.split(" ")[0]} bought this with Buy now` : how}
      text={seller ? `${how}${fee}. ${next}` : `${fee ? `${fee.trim().replace(/^\(|\)$/g, "")}. ` : ""}${next}`}
    />
  );
}

function Card({ icon: Icon, color, title, text, children }: { icon: typeof Ship; color?: string; title: string; text?: string; children?: React.ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const c = color ?? colors.primaryText;
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={[styles.cardIcon, { backgroundColor: `${c}1A` }]}>
          <Icon size={22} color={c} />
        </View>
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {!!text && <Text style={styles.cardText}>{text}</Text>}
      {children}
    </View>
  );
}

// `quiet`: a tonal button for an action that's available but not the next
// step yet (e.g. confirming money the buyer hasn't said they've sent).
function BigButton({ label, onPress, busy, disabled, tone }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean; tone?: "primary" | "success" | "quiet" }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const quiet = tone === "quiet";
  return (
    <Tap
      style={[styles.bigButton, { backgroundColor: tone === "success" ? colors.success : quiet ? colors.primaryTint : colors.primaryFill }, (disabled || busy) && { opacity: 0.5 }]}
      onPress={onPress}
      disabled={disabled || busy}
      scaleTo={0.97}
    >
      {busy ? <ActivityIndicator color={quiet ? colors.primaryText : "#fff"} /> : <Text style={[styles.bigButtonText, quiet && { color: colors.primaryText }]}>{label}</Text>}
    </Tap>
  );
}

function Field({ label, optional, ...props }: React.ComponentProps<typeof TextInput> & { label: string; optional?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={styles.fieldLabel}>
        {label}
        {optional && <Text style={styles.optional}> (optional)</Text>}
      </Text>
      <TextInput style={styles.input} placeholderTextColor={colors.textMuted} {...props} />
    </View>
  );
}

function SendItemCard({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const days = upcomingDays();
  const [form, setForm, { clear }] = usePersistentState(`${DRAFT_PREFIX}dispatch.${order.id}`, {
    method: (order.requestedDelivery ?? order.listing.deliveryOptions?.[0] ?? "PICKUP") as DeliveryOption,
    pickupNote: "",
    boatName: "",
    day: days[0].iso,
    time: "",
    pm: false,
    cargoReference: "",
    receiptUrl: "",
    courierName: "",
    greeted: false,
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const onTime = (t: string) => {
    const digits = t.replace(/\D/g, "").slice(0, 4);
    set({ time: digits.length > 2 ? `${digits.slice(0, digits.length - 2)}:${digits.slice(-2)}` : digits });
  };

  const departure = departureIso(form.day, form.time, form.pm);
  const missing =
    form.method === "FERRY"
      ? !form.boatName.trim()
        ? "Enter the boat's name"
        : !departure
        ? "Enter when the boat leaves, like 2:30"
        : !form.receiptUrl
        ? "Add a photo of the cargo receipt"
        : null
      : form.method === "COURIER" && !form.courierName.trim()
      ? "Enter the courier or driver's name"
      : null;

  // Step 1: a ready-made message so the buyer hears from the seller straight
  // away instead of waiting in silence.
  const greeting = `Hi ${order.buyer.name}! Thanks for buying ${order.listing.title}. I'll get it to you soon. Where are you, and how would you like to get it?`;
  const [greet, greetBusy] = useSingleFlight(async () => {
    if (!user) return;
    set({ greeted: true });
    try {
      await api.sendMessage(order.conversationId, user.id, greeting, newClientId());
      toast.success(`Message sent to ${order.buyer.name}.`);
    } catch (e) {
      set({ greeted: false });
      toast.error(errorMessage(e, "Couldn't send the message. Please try again."));
    }
  });

  // Ferry proof: the cargo receipt photo, uploaded as soon as it's picked.
  const [pickReceipt, uploadingReceipt] = useSingleFlight(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return toast.error("Please allow photo access to add the receipt.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.8 });
    if (result.canceled) return;
    try {
      set({ receiptUrl: (await uploadMedia(result.assets[0].uri, result.assets[0].mimeType ?? "image/jpeg")).url });
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't upload the receipt. Please try again."));
    }
  });

  const [send, busy] = useSingleFlight(async () => {
    if (!user || missing) return;
    const details: DispatchDetails =
      form.method === "FERRY"
        ? { method: "FERRY", boatName: form.boatName.trim(), boatDeparture: departure!, cargoReference: form.cargoReference.trim() || undefined, cargoReceiptUrl: form.receiptUrl }
        : form.method === "COURIER"
        ? { method: "COURIER", courierName: form.courierName.trim() }
        : { method: "PICKUP", pickupNote: form.pickupNote.trim() || undefined };
    const before = order;
    onChange({ ...order, status: "DISPATCHED", deliveryMethod: form.method, ...details, dispatchedAt: new Date().toISOString() } as Order);
    try {
      onChange(await api.dispatchOrder(order.id, user.id, details));
      clear();
      toast.success(form.method === "PICKUP" ? `${order.buyer.name} has been told it's ready.` : `${order.buyer.name} has been told it's on the way.`);
    } catch (e) {
      onChange(before);
      toast.error(errorMessage(e, "Couldn't save that. Please try again."));
    }
  });

  return (
    <Card icon={Package} title={`Send the item to ${order.buyer.name}`} text={`${order.buyer.name} is waiting. Do these two steps now.`}>
      <Text style={styles.stepHeading}>1. Tell {order.buyer.name} you're on it</Text>
      {form.greeted ? (
        <FadeIn style={styles.doneRow}>
          <CheckCircle2 size={20} color={colors.success} />
          <Text style={styles.doneText}>Message sent. Their reply will be in the chat.</Text>
        </FadeIn>
      ) : (
        <>
          <View style={styles.quote}>
            <Text style={styles.quoteText}>"{greeting}"</Text>
          </View>
          <Tap style={styles.secondaryButton} onPress={greet} disabled={greetBusy} scaleTo={0.97}>
            {greetBusy ? <ActivityIndicator color={colors.primaryText} /> : <MessageCircle size={18} color={colors.primaryText} />}
            <Text style={styles.secondaryButtonText}>Send this message</Text>
          </Tap>
        </>
      )}
      {(order.buyer.phone || order.buyer.whatsapp || order.buyer.viber) && (
        <View style={styles.callRow}>
          <Text style={styles.callText}>Or call them:</Text>
          <ContactIconButtons contact={order.buyer} size={40} />
        </View>
      )}

      <Text style={[styles.stepHeading, { marginTop: spacing.lg }]}>2. How will they get it?</Text>
      <View style={{ gap: spacing.sm }}>
        {METHODS.map(({ value, label, hint, Icon }) => {
          const active = form.method === value;
          return (
            <Tap key={value} style={[styles.method, active && styles.methodActive]} onPress={() => {
              if (form.method !== value) animateLayout();
              set({ method: value });
            }} scaleTo={0.98} accessibilityState={{ selected: active }}>
              <Icon size={24} color={active ? colors.primaryText : colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.methodLabel, active && { color: colors.primaryText }]}>{label}</Text>
                <Text style={styles.methodHint}>{hint}</Text>
              </View>
              <View style={[styles.radio, active && styles.radioActive]}>{active && (
                <Pop from={0.2}>
                  <View style={styles.radioDot} />
                </Pop>
              )}</View>
            </Tap>
          );
        })}
      </View>

      {form.method === "PICKUP" && (
        <Field label="Where and when to meet" optional value={form.pickupNote} onChangeText={(t) => set({ pickupNote: t })} placeholder="e.g. Malé ferry terminal, 5pm" maxLength={200} />
      )}

      {form.method === "FERRY" && (
        <>
          <Field label="Boat name" value={form.boatName} onChangeText={(t) => set({ boatName: t })} placeholder="e.g. Dhoni Express 2" maxLength={80} />
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>When does it leave?</Text>
          <View style={styles.chipRow}>
            {days.map((d) => (
              <Tap key={d.iso} style={[styles.chip, form.day === d.iso && styles.chipActive]} onPress={() => set({ day: d.iso })} scaleTo={0.94}>
                <Text style={[styles.chipText, form.day === d.iso && styles.chipTextActive]}>{d.label}</Text>
              </Tap>
            ))}
          </View>
          <View style={styles.timeRow}>
            <TextInput
              style={[styles.input, styles.timeInput]}
              value={form.time}
              onChangeText={onTime}
              placeholder="2:30"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              maxLength={5}
              accessibilityLabel="Departure time"
            />
            {(["AM", "PM"] as const).map((p) => {
              const active = form.pm === (p === "PM");
              return (
                <Tap key={p} style={[styles.chip, styles.ampm, active && styles.chipActive]} onPress={() => set({ pm: p === "PM" })} scaleTo={0.94}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{p}</Text>
                </Tap>
              );
            })}
          </View>
          <Field label="Cargo number" optional value={form.cargoReference} onChangeText={(t) => set({ cargoReference: t })} placeholder="From your cargo receipt" maxLength={40} />
          <Text style={styles.receiptLabel}>Photo of the cargo receipt</Text>
          {form.receiptUrl ? (
            <View style={styles.receiptRow}>
              <Image source={{ uri: mediaUrl(form.receiptUrl) }} style={styles.receiptThumb} contentFit="cover" />
              <Tap onPress={pickReceipt} scaleTo={0.95}>
                <Text style={styles.receiptChange}>Change photo</Text>
              </Tap>
            </View>
          ) : (
            <Tap style={styles.receiptButton} onPress={pickReceipt} disabled={uploadingReceipt} scaleTo={0.97}>
              {uploadingReceipt ? <ActivityIndicator color={colors.primaryText} /> : <ImagePlus size={18} color={colors.primaryText} />}
              <Text style={styles.receiptButtonText}>Add the receipt photo</Text>
            </Tap>
          )}
        </>
      )}

      {form.method === "COURIER" && (
        <Field label="Courier or driver's name" value={form.courierName} onChangeText={(t) => set({ courierName: t })} placeholder="e.g. Ahmed, Maldives Post" maxLength={80} />
      )}

      {!!missing && (form.boatName || form.time || form.courierName) ? <Text style={styles.hint}>{missing}</Text> : null}
      <BigButton label={form.method === "PICKUP" ? "It's ready to collect" : "I've sent it"} onPress={send} busy={busy} disabled={!!missing} />
    </Card>
  );
}

function DeliveryDetails({ order }: { order: Order }) {
  const [viewing, setViewing] = useState<string | null>(null);
  const styles = useStyles();
  const rows: Array<[string, string]> = [];
  if (order.deliveryMethod === "FERRY") {
    if (order.boatName) rows.push(["Boat", order.boatName]);
    if (order.boatDeparture) rows.push(["Leaves", formatWhen(order.boatDeparture)]);
    if (order.cargoReference) rows.push(["Cargo number", order.cargoReference]);
  } else if (order.deliveryMethod === "COURIER") {
    if (order.courierName) rows.push(["Courier", order.courierName]);
  } else if (order.pickupNote) {
    rows.push(["Meet", order.pickupNote]);
  }
  if (!rows.length && !order.cargoReceiptUrl) return null;
  return (
    <View style={styles.details}>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.detailRow}>
          <Text style={styles.detailKey}>{k}</Text>
          <Text style={styles.detailValue}>{v}</Text>
        </View>
      ))}
      {!!order.cargoReceiptUrl && (
        <Tap onPress={() => setViewing(mediaUrl(order.cargoReceiptUrl) ?? null)} scaleTo={0.98} accessibilityLabel="Open the cargo receipt">
          <Text style={styles.detailKey}>Cargo receipt</Text>
          <Image source={{ uri: mediaUrl(order.cargoReceiptUrl) }} style={styles.receiptPhoto} contentFit="cover" />
        </Tap>
      )}
      <MediaViewer uri={viewing} type="IMAGE" onClose={() => setViewing(null)} />
    </View>
  );
}

function BuyerOnTheWay({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const styles = useStyles();
  const showAlert = useAppAlert();
  const { user } = useAuth();
  const toast = useToast();
  const [shared, setShared] = useState(false);
  const pickup = order.deliveryMethod === "PICKUP";
  const title = order.deliveryMethod === "FERRY" ? "Your item is on the ferry" : order.deliveryMethod === "COURIER" ? "Your item is on its way" : "Your item is ready to collect";

  const [share, busy] = useSingleFlight(async () => {
    if (!user) return;
    setShared(true);
    try {
      await api.shareHandoverCode(order.id, user.id);
      toast.success(`Code sent. ${order.seller.name} will finish the delivery.`);
    } catch (e) {
      setShared(false);
      toast.error(errorMessage(e, "Couldn't send the code. Please try again."));
    }
  });

  return (
    <>
      {!pickup && (
        // On the water (or the road): the mascot brings it over.
        <View style={styles.onWay}>
          <Mascot pose="delivery" size={110} />
        </View>
      )}
      <Card icon={order.deliveryMethod === "FERRY" ? Ship : order.deliveryMethod === "COURIER" ? Truck : Handshake} title={title}>
        <DeliveryDetails order={order} />
        {!pickup && (
          <>
            <Text style={styles.cardText}>Once the item is in your hands, tap the button below. This sends your code to {order.seller.name}.</Text>
            <BigButton
              label={shared ? "Code sent" : "I've got the item"}
              tone="success"
              busy={busy}
              disabled={shared}
              onPress={() =>
                showAlert({
                  title: "Do you have the item?",
                  message: "Only say yes if the item is in your hands. This tells the seller the delivery is done.",
                  kind: "info",
                  buttons: [
                    { text: "Not yet", style: "cancel" },
                    { text: "Yes, I have it", onPress: share },
                  ],
                })
              }
            />
          </>
        )}
      </Card>
      <CodeCard order={order} onChange={onChange} />
    </>
  );
}

// The buyer's secret code, with a plain explanation of what it's for.
function CodeCard({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const locked = order.codeAttempts >= MAX_CODE_ATTEMPTS;
  const [renew, busy] = useSingleFlight(async () => {
    if (!user) return;
    try {
      onChange(await api.newHandoverCode(order.id, user.id));
      toast.success("Here's your new code.");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't make a new code."));
    }
  });
  const pickup = order.deliveryMethod === "PICKUP";
  return (
    <View style={[styles.card, styles.codeCard]}>
      <View style={styles.cardHead}>
        <View style={[styles.cardIcon, { backgroundColor: `${colors.gold}22` }]}>
          <KeyRound size={22} color={colors.gold} />
        </View>
        <Text style={styles.cardTitle}>Your secret code</Text>
      </View>
      <View style={styles.codeDigits}>
        {(order.handoverCode ?? "····").split("").map((d, i) => (
          <Pop key={`${order.handoverCode}-${i}`} delay={200 + i * 90} from={0.5}>
            <View style={styles.codeDigit}>
              <Text style={styles.codeDigitText}>{d}</Text>
            </View>
          </Pop>
        ))}
      </View>
      <Text style={styles.cardText}>
        {pickup && order.status === "DISPATCHED"
          ? `Show this to ${order.seller.name} when you collect the item.`
          : `Only give this code to ${order.seller.name} once the item is in your hands. Never share it before.`}
      </Text>
      {locked && (
        <>
          <Text style={[styles.hint, { color: colors.danger }]}>The seller typed the wrong code too many times. Make a new code and give it to them.</Text>
          <BigButton label="Make a new code" onPress={renew} busy={busy} />
        </>
      )}
      {!locked && (
        <Tap style={styles.textLink} onPress={renew} disabled={busy} scaleTo={0.96}>
          <Text style={styles.textLinkText}>{busy ? "Making a new code..." : "Shared it by mistake? Make a new code"}</Text>
        </Tap>
      )}
    </View>
  );
}

function EnterCodeCard({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const showAlert = useAppAlert();
  const [code, setCode] = useState("");
  const [focused, setFocused] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const locked = order.codeAttempts >= MAX_CODE_ATTEMPTS;
  const [shakeStyle, shake] = useShake();
  const confetti = useConfetti();

  const [confirm, busy] = useSingleFlight(async (value: string) => {
    if (!user || value.length !== CODE_LENGTH) return;
    try {
      const r = await api.confirmDelivery(order.id, user.id, value);
      onChange(r.order);
      confetti();
      if (r.becameVerified) {
        showAlert({ title: "You're now a verified seller", message: "Buyers will see a blue tick on your listings.", kind: "success" });
      } else {
        toast.success("Sold and delivered. Nicely done!");
      }
    } catch (e) {
      setCode("");
      shake();
      toast.error(errorMessage(e, "That code didn't work. Please try again."));
      // Pick up the new attempt count (and a possible lock).
      api.order(order.id, user.id).then(onChange).catch(() => {});
    }
  });

  const onCodeChange = (t: string) => {
    const digits = t.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH) confirm(digits);
  };

  const pickup = order.deliveryMethod === "PICKUP";
  return (
    <Card
      icon={KeyRound}
      title={`Ask ${order.buyer.name} for their code`}
      text={
        pickup
          ? `When ${order.buyer.name} collects the item, they'll show you a 4-digit code. Type it here to finish.`
          : `When ${order.buyer.name} gets the item, they'll send you a 4-digit code in the chat. Type it here to finish.`
      }
    >
      <DeliveryDetails order={order} />
      {locked ? (
        <Text style={[styles.hint, { color: colors.danger }]}>Too many wrong codes. Ask {order.buyer.name} to make a new code in their app.</Text>
      ) : (
        <>
          <Animated.View style={shakeStyle}>
          <Tap style={styles.codeDigits} onPress={() => input.current?.focus()} scaleTo={0.99} accessibilityLabel="Enter the buyer's code">
            {Array.from({ length: CODE_LENGTH }).map((_, i) => (
              <View key={i} style={[styles.codeDigit, styles.codeEntry, focused && i === code.length && { borderColor: colors.primary }]}>
                {code[i] ? (
                  <Pop key={`${i}-${code[i]}`} from={0.5}>
                    <Text style={styles.codeDigitText}>{code[i]}</Text>
                  </Pop>
                ) : null}
              </View>
            ))}
          </Tap>
          </Animated.View>
          <TextInput
            ref={input}
            value={code}
            onChangeText={onCodeChange}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            keyboardType="number-pad"
            maxLength={CODE_LENGTH}
            style={styles.hiddenInput}
            textContentType="oneTimeCode"
          />
          <BigButton label="Finish delivery" tone="success" onPress={() => (code.length === CODE_LENGTH ? confirm(code) : input.current?.focus())} busy={busy} />
        </>
      )}
    </Card>
  );
}

const PAID_STATES = ["HELD", "PAYOUT_DUE", "PAYOUT_SENDING", "PAID_OUT"];
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

// How this order gets paid: directly to the seller (cash or transfer), or with
// Alibe Pay (card through Alibe), which holds the money until the buyer's
// handover code confirms delivery, then pays the seller at once.
function PaymentCard({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const toast = useToast();
  const showAlert = useAppAlert();
  const [paying, setPaying] = useState(false);
  const seller = order.role === "SELLER";
  const card = order.card;
  const test = card?.test ? " (test payment, no real money)" : "";

  // Paid with Alibe Pay: who holds it, and when the seller gets it.
  if (card?.status && PAID_STATES.includes(card.status)) {
    const text = seller
      ? card.status === "PAID_OUT"
        ? `Paid with Alibe Pay. Alibe has sent you ${formatMvr(card.payout ?? 0)}${test}.`
        : card.status === "PAYOUT_DUE" || card.status === "PAYOUT_SENDING"
        ? `Paid with Alibe Pay. ${formatMvr(card.payout ?? 0)} (after Alibe's ${formatMvr(card.fee ?? 0)} fee) is on its way to your bank account${test}.`
        : `${order.buyer.name} paid ${formatMvr(card.amount)} with Alibe Pay${test}. Send the item as usual: as soon as they give you their handover code, Alibe pays you ${formatMvr(card.payout ?? 0)} (after the ${formatMvr(card.fee ?? 0)} fee).`
      : card.status === "HELD"
      ? `You paid ${formatMvr(card.amount)} with Alibe Pay${test}. Alibe holds it and only pays ${order.seller.name} once you give them your handover code. Don't pay them again.`
      : `You paid ${formatMvr(card.amount)} with Alibe Pay${test}. All done.`;
    return (
      <View style={{ gap: spacing.sm }}>
        <View style={[styles.payment, { backgroundColor: `${colors.success}14` }]}>
          <ShieldCheck size={20} color={colors.success} />
          <Text style={styles.paymentText}>{text}</Text>
        </View>
        {card.extraRefund && (
          <View style={styles.payment}>
            <RotateCcw size={20} color={colors.textMuted} />
            <Text style={styles.paymentText}>You paid twice by mistake. Alibe will refund the extra payment to your card.</Text>
          </View>
        )}
      </View>
    );
  }
  // Paid by card, then cancelled: the buyer gets it back.
  if (card?.status === "REFUND_DUE" || card?.status === "REFUNDED") {
    const done = card.status === "REFUNDED";
    const text = seller
      ? `The buyer's Alibe Pay payment of ${formatMvr(card.amount)} ${done ? "was refunded" : "is being refunded by Alibe"}.`
      : done
      ? `Your card payment of ${formatMvr(card.amount)} was refunded. Banks can take a few days to show it.`
      : `Alibe will refund your card payment of ${formatMvr(card.amount)}${card.refundReason ? ` (${card.refundReason.replace(/\.$/, "").toLowerCase()})` : ""}.`;
    return (
      <View style={styles.payment}>
        <RotateCcw size={20} color={colors.textMuted} />
        <Text style={styles.paymentText}>{text}</Text>
      </View>
    );
  }
  if (order.status !== "AWAITING_DISPATCH" && order.status !== "DISPATCHED") return null;

  const payByCard = async () => {
    setPaying(true);
    try {
      const { url } = await api.payOrderByCard(order.id);
      // Test mode's checkout is a page of this app; BML's is outside it.
      const local = url.match(/\/pay\/bml\/([\w-]+)$/);
      if (local) navigation.navigate("TestCheckout", { id: local[1] });
      else if (Platform.OS === "web" && typeof window !== "undefined") window.location.href = url;
      else await Linking.openURL(url);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPaying(false);
    }
  };
  const run = async (fn: () => Promise<Order>, done?: string) => {
    setPaying(true);
    try {
      onChange(await fn());
      if (done) toast.success(done);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPaying(false);
    }
  };
  const confirmReceived = () =>
    showAlert({
      title: `Got ${formatMvr(order.amount)}?`,
      message:
        chosen === "BANK_TRANSFER" || (!chosen && order.paymentMethod === "BANK_TRANSFER")
          ? "Only confirm once the money shows in your bank account, not from a screenshot."
          : "Only confirm once the money is in your hands. The buyer is told straight away.",
      buttons: [
        { text: "Not yet", style: "cancel" },
        { text: "Yes, I have it", onPress: () => run(() => api.orderReceived(order.id), "Marked as paid. The buyer has been told.") },
      ],
    });
  const copy = async (v: string) => {
    await Clipboard.setStringAsync(v);
    toast.success("Copied");
  };

  const alibePay = !!card?.available;
  // Chosen by the buyer, else the seller's usual way.
  const chosen = order.payWith ?? null;
  const suggested = order.paymentMethod ?? null;
  const received = !!order.sellerReceivedAt;
  const paidSaid = !!order.buyerPaidAt;

  // ---- seller's side ----
  if (seller) {
    const how = chosen === "BANK_TRANSFER" ? "bank transfer" : chosen === "CASH" ? "cash" : chosen === "ALIBE_PAY" ? "Alibe Pay" : null;
    return (
      <View style={[styles.card, { gap: spacing.sm }]}>
        <View style={styles.payHead}>
          {received ? <CheckCircle2 size={20} color={colors.success} /> : <Wallet size={20} color={colors.primaryText} />}
          <Text style={styles.payTitle}>{received ? "Payment received" : "Payment"}</Text>
        </View>
        <Text style={styles.payBody}>
          {received
            ? `You confirmed ${formatMvr(order.amount)}${how ? ` by ${how}` : ""}.`
            : paidSaid
            ? `${order.buyer.name} says they've paid ${formatMvr(order.amount)} by ${how}. Check it's arrived, then confirm.`
            : how
            ? `${order.buyer.name} will pay ${formatMvr(order.amount)} by ${how}.`
            : `${order.buyer.name} hasn't chosen how to pay ${formatMvr(order.amount)} yet.`}
        </Text>
        {chosen === "BANK_TRANSFER" && !received && !card?.hasBankDetails && (
          <Tap style={styles.payHint} onPress={() => navigation.navigate("SellerAccount")} scaleTo={0.98}>
            <Landmark size={16} color={colors.goldText} />
            <Text style={styles.payHintText}>Add your bank account in Seller account so buyers see where to send it. Until then, send it in the chat.</Text>
          </Tap>
        )}
        {/* Confirming is final for the buyer, so it always asks first. Before
            the buyer says they've paid it's only a small link, for money
            that changed hands outside the app. */}
        {!received && chosen !== "ALIBE_PAY" && paidSaid && <BigButton label="Yes, I've got the money" onPress={confirmReceived} busy={paying} />}
        {!received && chosen !== "ALIBE_PAY" && !paidSaid && (
          <Tap style={[styles.textLink, { alignSelf: "flex-start", paddingHorizontal: 0 }]} onPress={confirmReceived} disabled={paying} scaleTo={0.96}>
            <Text style={styles.textLinkText}>Already been paid? Mark it as paid</Text>
          </Tap>
        )}
      </View>
    );
  }

  // ---- buyer's side: paid by transfer or cash ----
  if (received || paidSaid) {
    return (
      <View style={[styles.payment, received && { backgroundColor: `${colors.success}14` }]}>
        {received ? <CheckCircle2 size={20} color={colors.success} /> : <Clock size={20} color={colors.primaryText} />}
        <Text style={styles.paymentText}>
          {received
            ? `${order.seller.name} confirmed your payment of ${formatMvr(order.amount)}.`
            : `You said you paid ${formatMvr(order.amount)} by ${chosen === "CASH" ? "cash" : "bank transfer"}. Waiting for ${order.seller.name} to confirm.`}
        </Text>
      </View>
    );
  }

  const options: Array<{ key: PayWith; title: string; text: string; Icon: typeof Wallet; recommended?: boolean }> = [
    ...(alibePay ? [{ key: "ALIBE_PAY" as const, title: "Alibe Pay", text: "Pay by card. Alibe holds it until you have the item.", Icon: ShieldCheck, recommended: true }] : []),
    { key: "BANK_TRANSFER", title: "Bank transfer", text: "Send it to the seller's bank account.", Icon: Landmark },
    { key: "CASH", title: "Cash", text: "Pay the seller in person.", Icon: Banknote },
  ];
  const current = chosen ?? (alibePay ? null : suggested === "BANK_TRANSFER" ? null : null);

  return (
    <View style={[styles.card, { gap: spacing.sm }]}>
      <View style={styles.payHead}>
        <Wallet size={20} color={colors.primaryText} />
        <Text style={[styles.payTitle, { flex: 1 }]}>How will you pay?</Text>
        <Text style={styles.payAmount}>{formatMvr(order.amount)}</Text>
      </View>
      {suggested && !chosen && <Text style={styles.payOr}>{order.seller.name} usually takes {suggested === "BANK_TRANSFER" ? "bank transfer" : "cash"}.</Text>}
      <View style={{ gap: spacing.sm }}>
        {options.map((o) => {
          const on = current === o.key;
          const tint = o.key === "ALIBE_PAY" ? colors.success : colors.primaryText;
          return (
            <Tap key={o.key} style={[styles.payOption, on && { borderColor: tint, backgroundColor: `${tint}0D` }]} onPress={() => run(() => api.orderPayWith(order.id, o.key))} disabled={paying} scaleTo={0.98} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <View style={[styles.payOptIcon, { backgroundColor: `${tint}1A` }]}>
                <o.Icon size={18} color={tint} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  {o.key === "ALIBE_PAY" ? <AlibePayMark size={14} /> : <Text style={styles.payOptTitle}>{o.title}</Text>}
                  {o.recommended && (
                    <View style={[styles.payTag, { backgroundColor: `${colors.success}1A` }]}>
                      <Text style={[styles.payTagText, { color: colors.success }]}>SAFEST</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.payOptText}>{o.text}</Text>
                {o.key === "ALIBE_PAY" && (
                  <View style={{ marginTop: 6 }}>
                    <PaymentLogos height={20} gap={5} />
                  </View>
                )}
              </View>
              <View style={[styles.radio, on && { borderColor: tint }]}>{on && <View style={[styles.radioDot, { backgroundColor: tint }]} />}</View>
            </Tap>
          );
        })}
      </View>

      {current === "ALIBE_PAY" && (
        <>
          <Text style={styles.payBody}>
            Alibe holds your money and only pays {order.seller.name} after you give them your handover code. Cancelled? You get it back.{" "}
            <Text style={{ color: colors.success, fontWeight: fontWeight.bold }} onPress={() => navigation.navigate("AlibePay")}>
              How it works
            </Text>
          </Text>
          <BigButton label={`Pay ${formatMvr(order.amount)} with Alibe Pay${card?.test ? " (test)" : ""}`} onPress={payByCard} busy={paying} />
        </>
      )}

      {current === "BANK_TRANSFER" && (
        <>
          {order.sellerBank ? (
            <View style={styles.bankBox}>
              {[
                ["Bank", order.sellerBank.bankName],
                ["Account name", order.sellerBank.accountName],
                ["Account number", order.sellerBank.accountNumber],
                ["Amount", formatMvr(order.amount)],
              ].map(([k, v]) => (
                <View key={k} style={styles.bankRow}>
                  <Text style={styles.bankKey}>{k}</Text>
                  <Text style={styles.bankVal} selectable>
                    {v}
                  </Text>
                  {(k === "Account number" || k === "Amount") && (
                    <Tap onPress={() => copy(k === "Amount" ? String(order.amount) : v)} hitSlop={8} scaleTo={0.9} accessibilityLabel={`Copy ${k.toLowerCase()}`}>
                      <Copy size={15} color={colors.primaryText} />
                    </Tap>
                  )}
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.payBody}>{order.seller.name} hasn't added bank details yet. Ask for them in the chat.</Text>
          )}
          <View style={styles.payHint}>
            <ShieldCheck size={16} color={colors.gold} />
            <Text style={styles.payHintText}>Only send money when you trust the seller, or once the item is in your hands. Check the account name matches.</Text>
          </View>
          <BigButton label="I've sent the transfer" onPress={() => run(() => api.orderPaid(order.id), "Thanks. The seller will confirm it arrived.")} busy={paying} />
        </>
      )}

      {current === "CASH" && (
        <>
          <Text style={styles.payBody}>Pay {order.seller.name} {formatMvr(order.amount)} in cash when you get the item. Count it together, then give them your handover code.</Text>
          <BigButton label="I've paid in cash" onPress={() => run(() => api.orderPaid(order.id), "Thanks. The seller will confirm.")} busy={paying} />
        </>
      )}
    </View>
  );
}

function ProblemSheet({ visible, onClose, order, onChange }: { visible: boolean; onClose: () => void; order: Order; onChange: (o: Order) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const [text, setText] = usePersistentState(`${DRAFT_PREFIX}problem.${order.id}`, { value: "" });
  const ok = text.value.trim().length >= 5;
  const [submit, busy] = useSingleFlight(async () => {
    if (!user || !ok) return;
    try {
      onChange(await api.reportOrderProblem(order.id, user.id, text.value.trim()));
      setText({ value: "" });
      onClose();
      toast.success(`Thanks. ${order.seller.name} has been told.`);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't send that. Please try again."));
    }
  });
  return (
    <Sheet visible={visible} onClose={onClose} title="What went wrong?">
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={text.value}
          onChangeText={(v) => setText({ value: v })}
          placeholder="e.g. The item never arrived, or it's broken"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={500}
          autoFocus
        />
        <BigButton label="Send report" onPress={submit} busy={busy} disabled={!ok} />
      </View>
    </Sheet>
  );
}

function OrderSkeleton() {
  return (
    <SkeletonGroup>
      <View style={{ flexDirection: "row", gap: spacing.md, alignItems: "center" }}>
        <Skeleton width={72} height={72} rounded={radius.md} />
        <View style={{ flex: 1, gap: spacing.sm }}>
          <Skeleton width="70%" height={16} />
          <Skeleton width="40%" height={14} />
        </View>
      </View>
      <Skeleton width="100%" height={56} rounded={radius.md} style={{ marginTop: spacing.lg }} />
      <Skeleton width="100%" height={220} rounded={radius.lg} style={{ marginTop: spacing.md }} />
    </SkeletonGroup>
  );
}

const useStyles = makeStyles((colors) => ({
  onWay: { alignItems: "center", paddingTop: spacing.md, paddingBottom: spacing.xs, borderRadius: radius.lg, backgroundColor: colors.primaryTint, overflow: "hidden" },
  againButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, height: 50, borderRadius: radius.pill, backgroundColor: colors.primaryTint },
  againText: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.primaryText },
  receiptLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text, marginTop: spacing.sm },
  receiptButton: { flexDirection: "row", alignItems: "center", gap: spacing.sm, alignSelf: "flex-start", paddingHorizontal: spacing.md, height: 42, borderRadius: radius.pill, backgroundColor: colors.primaryTint, marginTop: 6 },
  receiptButtonText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primaryText },
  receiptRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: 6 },
  receiptThumb: { width: 72, height: 72, borderRadius: radius.md },
  receiptChange: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.primaryText },
  receiptPhoto: { width: "100%", height: 160, borderRadius: radius.md, marginTop: 6 },
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.sm, gap: spacing.md },
  desktopColumn: { maxWidth: contentWidth.form, width: "100%", alignSelf: "center", paddingTop: spacing.lg },

  itemCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  itemThumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.skeleton },
  itemTitle: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  lines: { marginTop: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.card, gap: 2, ...cardShadow },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, minHeight: 48, paddingHorizontal: spacing.xs },
  lineThumb: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.photoWell },
  lineTitle: { flex: 1, fontSize: fontSize.base, color: colors.text, fontWeight: fontWeight.semibold },
  linePrice: { fontSize: fontSize.sm, color: colors.textMuted, fontVariant: ["tabular-nums"] },
  itemQty: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textMuted },
  itemPrice: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: 2 },
  itemMeta: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2 },
  orderFacts: { fontSize: fontSize.sm, color: colors.textMuted, textAlign: "center", marginTop: spacing.sm, fontVariant: ["tabular-nums"] },

  steps: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: spacing.xs },
  step: { alignItems: "center", width: 76, zIndex: 1 },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  stepNum: { fontSize: fontSize.caption, fontWeight: fontWeight.bold, color: colors.textMuted },
  stepLabel: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 6, textAlign: "center" },
  stepLine: { flex: 1, height: 2, marginTop: 13, marginHorizontal: -22, borderRadius: 1 },

  card: { padding: spacing.md + 4, borderRadius: radius.lg, backgroundColor: colors.card, ...cardShadow },
  celebrate: { alignItems: "center", paddingTop: spacing.lg + 4 },
  celebrateTitle: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: spacing.md + 4, textAlign: "center" },
  codeCard: { borderWidth: 1, borderColor: `${colors.gold}55` },
  cardHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4 },
  cardIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  cardTitle: { flex: 1, fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text, lineHeight: fontSize.lg * 1.3 },
  cardText: { fontSize: fontSize.md, color: colors.textMuted, lineHeight: fontSize.md * 1.45, marginTop: spacing.sm + 4 },

  bigButton: { height: controlHeight.primary, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", marginTop: spacing.lg },
  bigButtonText: { color: "#fff", fontSize: fontSize.lg, fontWeight: fontWeight.bold },

  method: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border },
  methodActive: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  methodLabel: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text },
  methodHint: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  radioActive: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primaryFill },

  stepHeading: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.text, marginTop: spacing.md + 4, marginBottom: spacing.sm + 2 },
  quote: { padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: colors.background },
  quoteText: { fontSize: fontSize.base, color: colors.text, lineHeight: fontSize.base * 1.45, fontStyle: "italic" },
  secondaryButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, height: controlHeight.secondary, borderRadius: radius.pill, backgroundColor: colors.primaryTint, marginTop: spacing.sm + 4 },
  secondaryButtonText: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.primaryText },
  doneRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs },
  doneText: { flex: 1, fontSize: fontSize.base, color: colors.text },
  callRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, marginTop: spacing.sm + 4 },
  callText: { fontSize: fontSize.base, color: colors.textMuted },
  fieldLabel: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text, marginBottom: spacing.sm },
  optional: { fontWeight: fontWeight.regular, color: colors.textMuted },
  input: { height: controlHeight.input, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: spacing.md, fontSize: fontSize.md, color: colors.text, outlineStyle: "none" as any },
  textArea: { height: 120, paddingTop: spacing.sm + 4, textAlignVertical: "top" },
  hint: { fontSize: fontSize.sm, color: colors.textMuted, marginTop: spacing.sm + 4, lineHeight: fontSize.sm * 1.4 },

  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { paddingHorizontal: spacing.md, height: 44, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  chipText: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text },
  chipTextActive: { color: colors.primaryText },
  timeRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm + 4, alignItems: "center" },
  timeInput: { width: 110, fontSize: fontSize.lg, fontWeight: fontWeight.bold, textAlign: "center" },
  ampm: { width: 64 },

  details: { marginTop: spacing.md, borderRadius: radius.md, backgroundColor: colors.background, padding: spacing.md, gap: spacing.sm },
  detailRow: { flexDirection: "row", gap: spacing.md },
  detailKey: { width: 104, fontSize: fontSize.base, color: colors.textMuted },
  detailValue: { flex: 1, fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text },

  codeDigits: { flexDirection: "row", justifyContent: "center", gap: spacing.sm + 4, marginTop: spacing.md + 4 },
  codeDigit: { width: 58, height: 68, borderRadius: radius.md, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  codeEntry: { borderWidth: 2, borderColor: colors.border },
  codeDigitText: { fontFamily: fonts.display, fontSize: 32, fontWeight: fontWeight.extrabold, color: colors.text, letterSpacing: 1 },
  hiddenInput: { position: "absolute", width: 1, height: 1, opacity: 0 },

  payment: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.primaryTint },
  paymentText: { flex: 1, fontSize: fontSize.base, color: colors.text, lineHeight: fontSize.base * 1.4 },
  payBody: { fontSize: fontSize.base, color: colors.text, lineHeight: fontSize.base * 1.4 },
  payTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text },
  payHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  payAmount: { fontFamily: fonts.display, fontSize: fontSize.lg, fontWeight: fontWeight.extrabold, color: colors.text },
  payOption: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, padding: spacing.sm + 4, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card },
  payOptIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  payOptTitle: { fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  payOptText: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2 },
  payTag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill },
  payTagText: { fontSize: fontSize.micro, fontWeight: fontWeight.extrabold, letterSpacing: 0.5 },
  bankBox: { borderRadius: radius.md, backgroundColor: colors.background, padding: spacing.sm + 4, gap: 8 },
  bankRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  bankKey: { width: 118, fontSize: fontSize.sm, color: colors.textMuted },
  bankVal: { flex: 1, fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.text },
  payHint: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.sm + 2, borderRadius: radius.md, backgroundColor: `${colors.gold}14` },
  payHintText: { flex: 1, fontSize: fontSize.sm, color: colors.text, lineHeight: fontSize.sm * 1.4 },
  payOr: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.4, textAlign: "center" },

  chatButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, height: controlHeight.secondary, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.primary },
  chatButtonText: { fontSize: fontSize.md, fontWeight: fontWeight.bold, color: colors.primaryText },
  textLink: { alignSelf: "center", paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  textLinkText: { fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.textMuted, textDecorationLine: "underline" },
}));
