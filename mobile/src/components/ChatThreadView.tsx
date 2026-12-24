import AwayNotice from "./AwayNotice";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, FlatList, Platform, AppState, Image, ActivityIndicator } from "react-native";
import { Text, TextInput } from "../i18n/Text";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { Send, Clock, AlertCircle, ChevronRight, MessageCircle, ImagePlus, Play, Tag, Star, Ban, CheckCheck, Package, ShieldAlert, X } from "lucide-react-native";
import { api, Conversation, Message, Offer, Thread, newClientId, errorMessage, isNetworkError, mediaUrl, onConnectionChange, uploadMedia } from "../api/client";
import { useAuth, DRAFT_PREFIX } from "../api/AuthContext";
import { useNotifications } from "../api/NotificationsContext";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { spacing, radius, fontSize, fontWeight, fonts } from "../theme/theme";
import { usePersistentState } from "../hooks/usePersistentState";
import { useSingleFlight } from "../hooks/useSingleFlight";
import { clockTime, dayLabel } from "../utils/time";
import { ListingImage } from "./ListingCard";
import { ContactIconButtons } from "./ContactButtons";
import { Skeleton, SkeletonGroup } from "./Skeleton";
import { OfferSheet, ReviewSheet } from "./TrustSheets";
import MediaViewer from "./MediaViewer";
import { Sheet } from "./Sheet";
import QuantityStepper from "./QuantityStepper";
import EmptyState from "./EmptyState";
import { useToast } from "./Toast";
import Tap from "./Tap";
import { useAppAlert } from "./AppAlertProvider";
import { FadeIn, Nudge } from "./Motion";
import SafetyWarning, { shouldShowWarning } from "./SafetyWarning";
import TrustBadge from "./TrustBadge";
import { useKeyboardVisible } from "../hooks/useKeyboardVisible";
import { appIsVisible } from "../utils/visibility";
import { useSite } from "../api/SiteContext";
import { payoutNote, payoutShort } from "../utils/fees";
import { rtlFlip } from "../utils/rtl";
import { useChatSeasonEffect } from "./Seasonal";

// An open chat checks for new messages every 4 seconds while it's on screen.
const POLL_INTERVAL_MS = 4000;
const QUICK_REPLIES_BUYER = ["Is this still available?", "What's your best price?", "Can you send more photos?", "Can you deliver to my island?", "Can I see it today?"];
const QUICK_REPLIES_SELLER = ["Yes, it's available.", "Price is firm, sorry.", "When can you pick it up?"];

type Media = { localUri: string; mime: string; type: "IMAGE" | "VIDEO" };
type Pending = { clientId: string; text: string; createdAt: string; status: "sending" | "failed"; media?: Media; progress?: number; uploaded?: { url: string; type: "IMAGE" | "VIDEO" } };
type Row = {
  key: string;
  text: string;
  createdAt: string;
  mine: boolean;
  status?: Pending["status"];
  progress?: number;
  clientId?: string;
  media?: { uri: string; type: "IMAGE" | "VIDEO" };
  offer?: Offer;
  flag?: Message["flag"];
  divider?: boolean;
  // Order updates Alibe posts in the chat ("Sold to you for MVR 500...").
  system?: boolean;
};

function MaybeSlideIn({ animate, style, children }: { animate: boolean; style: any; children: React.ReactNode }) {
  return animate ? (
    <FadeIn distance={12} style={style}>
      {children}
    </FadeIn>
  ) : (
    <View style={style}>{children}</View>
  );
}

export function useOtherParty(c: Conversation | null, userId?: string) {
  if (!c) return null;
  return c.buyerId === userId ? c.seller : c.buyer;
}

function ThreadSkeleton() {
  return (
    <SkeletonGroup>
      <View style={{ padding: spacing.md, gap: spacing.md }}>
        <Skeleton width="100%" height={64} rounded={radius.md} />
        {[0.55, 0.4, 0.65, 0.35, 0.5].map((w, i) => (
          <View key={i} style={{ alignItems: i % 2 ? "flex-end" : "flex-start" }}>
            <Skeleton width={`${w * 100}%`} height={40} rounded={radius.lg} />
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

const OFFER_STATUS_LABEL: Record<Offer["status"], string> = {
  PENDING: "Waiting for a reply",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  COUNTERED: "Replaced by a newer offer",
  WITHDRAWN: "Withdrawn",
};

export default function ChatThreadView({
  conversationId,
  onLoaded,
  showContactButtons = true,
}: {
  conversationId: string;
  onLoaded?: (c: Conversation) => void;
  showContactButtons?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const typing = useKeyboardVisible();
  const isFocused = useIsFocused();
  const toast = useToast();
  const showAlert = useAppAlert();
  const { user } = useAuth();
  const notifications = useNotifications();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [otherLastReadAt, setOtherLastReadAt] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [order, setOrder] = useState<Thread["order"]>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [offerSheet, setOfferSheet] = useState(false);
  const [reviewSheet, setReviewSheet] = useState(false);
  const [viewer, setViewer] = useState<{ uri: string; type: "IMAGE" | "VIDEO" } | null>(null);
  // "Happy New Year" in a chat sets off fireworks while the season is on.
  const seasonEffect = useChatSeasonEffect(messages[messages.length - 1]?.text, messages[messages.length - 1]?.id);
  // Where "New messages" goes: the read position when the chat was opened.
  const readMarker = useRef<string | null | undefined>(undefined);
  // Messages newer than this slide in; history already there when the chat
  // opened doesn't animate.
  const openedAt = useRef(Date.now());
  // Composer text survives leaving the chat and coming back.
  const [draft, setDraft] = usePersistentState(`${DRAFT_PREFIX}chat.${conversationId}`, { text: "" });
  // Buyers see, once per chat until they close it: never pay everything up front.
  // (Hooks stay above the loading return below, or the screen crashes.)
  const [payTipClosed, setPayTipClosed] = usePersistentState(`payTip.closed.${conversationId}`, false);

  useEffect(() => {
    setConversation(null);
    setMessages([]);
    setOffers([]);
    setPending([]);
    setLoaded(false);
    setFailed(false);
    readMarker.current = undefined;
    openedAt.current = Date.now();
    api
      .conversation(conversationId)
      .then((c) => {
        setConversation(c);
        onLoaded?.(c);
        const mine = c.buyerId === user?.id ? "buyer" : "seller";
        readMarker.current = (c as any)[`${mine}LastReadAt`] ?? null;
      })
      .catch(() => setFailed(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // While this chat is on screen, its messages don't raise banners or pushes.
  useEffect(() => {
    if (!isFocused) return;
    notifications.setActiveConversation(conversationId);
    return () => notifications.setActiveConversation(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, conversationId]);

  const loadThread = useCallback(async () => {
    if (!user) return;
    try {
      const t = await api.thread(conversationId, user.id);
      setMessages(t.messages);
      setOffers(t.offers);
      setOtherLastReadAt(t.otherLastReadAt);
      setBlocked(t.blocked);
      setOrder(t.order);
      notifications.refresh();
    } catch {
      // keep what we have; next poll retries
    } finally {
      setLoaded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, user]);

  useEffect(() => {
    if (!isFocused) return;
    loadThread();
    const interval = setInterval(() => appIsVisible() && loadThread(), POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isFocused, loadThread]);

  const deliver = useCallback(
    async (p: Pending) => {
      if (!user) return;
      const patch = (changes: Partial<Pending>) => setPending((prev) => prev.map((x) => (x.clientId === p.clientId ? { ...x, ...changes } : x)));
      patch({ status: "sending" });
      try {
        let uploaded = p.uploaded;
        if (p.media && !uploaded) {
          uploaded = await uploadMedia(p.media.localUri, p.media.mime, (f) => patch({ progress: f }));
          patch({ uploaded });
        }
        // Same clientId on retry, so the backend never stores a message twice.
        const saved = await api.sendMessage(conversationId, user.id, p.text, p.clientId, uploaded);
        setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
        setPending((prev) => prev.filter((x) => x.clientId !== p.clientId));
      } catch (e) {
        patch({ status: "failed" });
        // No signal: the bubble says "Not sent" and it goes out by itself
        // once the connection is back, so no toast on top.
        if (!isNetworkError(e)) toast.error(errorMessage(e, "Message not sent. Tap it to try again."));
      }
    },
    [conversationId, user, toast]
  );

  // Back online: send what didn't go out, oldest first. The same clientId
  // means nothing is stored twice.
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  useEffect(
    () =>
      onConnectionChange(async (online) => {
        if (!online) return;
        for (const p of pendingRef.current.filter((x) => x.status === "failed")) await deliver(p);
      }),
    [deliver]
  );

  const queue = (text: string, media?: Media) => {
    if (!user || (!text && !media)) return;
    // Optimistic: the bubble appears immediately with a "sending" clock.
    const p: Pending = { clientId: newClientId(), text, createdAt: new Date().toISOString(), status: "sending", media };
    setPending((prev) => [...prev, p]);
    deliver(p);
  };

  const send = (textOverride?: string) => {
    const text = (textOverride ?? draft.text).trim();
    if (!text) return;
    if (!textOverride) setDraft({ text: "" });
    queue(text);
  };

  const attach = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return toast.error("Allow photo access in Settings to send photos and videos.");
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.7,
      videoMaxDuration: 60,
      allowsMultipleSelection: true,
      selectionLimit: 5,
    });
    if (result.canceled) return;
    for (const a of result.assets) {
      const isVideo = a.type === "video" || (a.mimeType ?? "").startsWith("video/");
      if (a.fileSize && a.fileSize > 50 * 1024 * 1024) {
        toast.error("That file is over 50 MB. Try a shorter video.");
        continue;
      }
      queue("", { localUri: a.uri, mime: a.mimeType ?? (isVideo ? "video/mp4" : "image/jpeg"), type: isVideo ? "VIDEO" : "IMAGE" });
    }
  };

  // Seller sells straight to this buyer at the asking price (no offer needed).
  // With several in stock, they pick how many in a sheet first.
  const [sellSheet, setSellSheet] = useState(false);
  // What the seller keeps if the buyer pays by Alibe Pay, so the fee is clear
  // before they agree a sale, not only after the buyer has paid.
  const { alibePay } = useSite();
  const cardSale = !!conversation?.listing.acceptsCard && conversation?.sellerId === user?.id;
  const keepNote = (amount: number) => (cardSale ? payoutNote(amount, alibePay?.feeTiers, alibePay?.feeMinimum ?? 0) : null);
  const [sellCount, setSellCount] = useState(1);
  const [sell] = useSingleFlight(async () => {
    if (!user || !conversation) return;
    setSellSheet(false);
    try {
      const created = await api.sellToBuyer(conversation.id, user.id, undefined, sellCount);
      navigation.navigate("OrderDetail", { id: created.id });
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't start the sale. Please try again."));
    } finally {
      loadThread();
    }
  });
  const confirmSell = () => {
    if (!conversation) return;
    if ((conversation.listing.quantity ?? 1) > 1) {
      setSellCount(1);
      return setSellSheet(true);
    }
    const buyerName = conversation.buyer.name;
    showAlert({
      title: `Sell to ${buyerName}?`,
      message: `${conversation.listing.title} for MVR ${conversation.listing.price.toLocaleString("en-US")}. It will be reserved for ${buyerName} and you'll arrange delivery. Agreed a different price? Use "Send a price" instead.${(() => {
        const note = keepNote(conversation.listing.price);
        return note ? `\n\n${note}` : "";
      })()}`,
      kind: "info",
      buttons: [
        { text: "Not yet", style: "cancel" },
        { text: "Yes, sell it", onPress: sell },
      ],
    });
  };

  const [respond] = useSingleFlight(async (offer: Offer, action: "ACCEPT" | "DECLINE" | "WITHDRAW") => {
    if (!user) return;
    // Optimistic status flip; the server only lets a pending offer change once.
    const next = action === "ACCEPT" ? "ACCEPTED" : action === "DECLINE" ? "DECLINED" : "WITHDRAWN";
    setOffers((prev) => prev.map((o) => (o.id === offer.id ? { ...o, status: next } : o)));
    try {
      const r = await api.respondToOffer(offer.id, user.id, action);
      if (action === "ACCEPT" && r.orderId) {
        // Take the seller straight to the next step: sending the item.
        navigation.navigate("OrderDetail", { id: r.orderId });
      }
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't update the offer."));
    } finally {
      loadThread();
    }
  });

  const sendOffer = async (amount: number) => {
    if (!user) return;
    try {
      await api.makeOffer(conversationId, user.id, amount, newClientId());
      setOfferSheet(false);
      loadThread();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't send the offer."));
    }
  };

  const offersById = useMemo(() => new Map(offers.map((o) => [o.id, o])), [offers]);

  const rows: Row[] = useMemo(() => {
    const confirmed = new Set(messages.map((m) => m.clientId).filter(Boolean));
    const list: Row[] = [];
    let dividerPlaced = false;
    for (const m of messages) {
      const mine = m.senderId === user?.id;
      if (!dividerPlaced && !mine && readMarker.current !== undefined && (!readMarker.current || m.createdAt > readMarker.current) && messages.some((x) => x.senderId === user?.id)) {
        list.push({ key: "divider", text: "", createdAt: m.createdAt, mine: false, divider: true });
        dividerPlaced = true;
      }
      list.push({
        key: m.id,
        text: m.text,
        createdAt: m.createdAt,
        mine,
        media: m.mediaUrl && m.mediaType ? { uri: mediaUrl(m.mediaUrl)!, type: m.mediaType } : undefined,
        offer: m.offerId ? offersById.get(m.offerId) : undefined,
        flag: m.flag,
        system: !!m.clientId?.startsWith("system:"),
      });
    }
    for (const p of pending) {
      if (confirmed.has(p.clientId)) continue;
      list.push({
        key: p.clientId,
        text: p.text,
        createdAt: p.createdAt,
        mine: true,
        status: p.status,
        progress: p.progress,
        clientId: p.clientId,
        media: p.media ? { uri: p.media.localUri, type: p.media.type } : undefined,
      });
    }
    return list.reverse(); // inverted list: newest first
  }, [messages, pending, offersById, user?.id]);

  const other = useOtherParty(conversation, user?.id);
  const isBuyer = conversation?.buyerId === user?.id;
  const lastMine = rows.find((r) => r.mine && !r.status);

  if (failed) {
    return <EmptyState icon={MessageCircle} tone="error" title="Chat unavailable" message="This conversation couldn't be loaded. It may have been removed." />;
  }
  if (!conversation || !loaded) return <ThreadSkeleton />;

  const listing = conversation.listing;
  const pendingOffer = offers.find((o) => o.status === "PENDING");
  // Fixed-price items: buyers can't haggle (the seller can still send a price).
  const canOffer = listing.status === "ACTIVE" && !blocked && (!isBuyer || listing.acceptsOffers !== false);
  // Rating only makes sense once the buyer actually has the item.
  const canRate = isBuyer && order?.status === "DELIVERED";
  // Plain-language pointer to the order and whose turn it is.
  const orderNeedsMe = !!order && !isBuyer && (order.status === "AWAITING_DISPATCH" || order.status === "DISPATCHED");
  const orderBarLabel = !order
    ? ""
    : order.status === "AWAITING_DISPATCH"
    ? isBuyer ? "Order confirmed · Your code" : "Next step: send the item"
    : order.status === "DISPATCHED"
    ? isBuyer ? "On its way · Your code" : "Next step: enter the buyer's code"
    : order.status === "DELIVERED"
    ? "Delivered · View order"
    : "Problem reported · View order";

  const renderOffer = (offer: Offer, mine: boolean) => {
    const actionable = offer.status === "PENDING";
    return (
      <View style={[styles.offerCard, mine ? styles.offerMine : styles.offerTheirs]}>
        <View style={styles.offerHead}>
          <Tag size={14} color={colors.primaryText} />
          <Text style={styles.offerLabel}>{offer.fromId === conversation.sellerId ? "Counter-offer" : "Offer"}</Text>
        </View>
        <Text style={styles.offerAmount}>MVR {offer.amount.toLocaleString("en-US")}</Text>
        <Text style={[styles.offerStatus, offer.status === "ACCEPTED" && { color: colors.success }]}>{OFFER_STATUS_LABEL[offer.status]}</Text>
        {actionable && !mine && cardSale && !!payoutShort(offer.amount, alibePay?.feeTiers, alibePay?.feeMinimum ?? 0) && (
          <Text style={styles.offerKeep}>{payoutShort(offer.amount, alibePay?.feeTiers, alibePay?.feeMinimum ?? 0)}</Text>
        )}
        {actionable && !mine && (
          <View style={styles.offerActions}>
            <Tap style={[styles.offerButton, styles.offerAccept]} onPress={() => respond(offer, "ACCEPT")}>
              <Text style={styles.offerAcceptText}>Accept</Text>
            </Tap>
            <Tap style={styles.offerButton} onPress={() => setOfferSheet(true)}>
              <Text style={styles.offerButtonText}>Counter</Text>
            </Tap>
            <Tap style={styles.offerButton} onPress={() => respond(offer, "DECLINE")}>
              <Text style={styles.offerButtonText}>Decline</Text>
            </Tap>
          </View>
        )}
        {actionable && mine && (
          <Tap style={[styles.offerButton, { alignSelf: "flex-start", marginTop: spacing.sm }]} onPress={() => respond(offer, "WITHDRAW")}>
            <Text style={styles.offerButtonText}>Withdraw</Text>
          </Tap>
        )}
      </View>
    );
  };

  // Fixed-price items skip the haggling question; pickup-only items skip delivery.
  const quickReplies = isBuyer
    ? QUICK_REPLIES_BUYER.filter((q) => !(q.includes("best price") && listing.acceptsOffers === false) && !(q.includes("deliver") && !listing.deliveryOptions?.some((d) => d !== "PICKUP")))
    : QUICK_REPLIES_SELLER;
  // While typing, the messages get the room: the extras above them step
  // aside until the keyboard closes (the item stays, as does an order bar
  // that needs this person to act).
  const showPayTip = isBuyer && !payTipClosed && order?.status !== "DELIVERED" && !typing;

  return (
    <View style={{ flex: 1 }}>
      {isBuyer && other && !typing && <AwayNotice seller={other} style={{ marginHorizontal: spacing.md, marginTop: spacing.sm }} />}
      <Tap style={styles.listingBanner} onPress={() => navigation.navigate("ProductDetail", { id: listing.id })} scaleTo={0.98}>
        <ListingImage uri={listing.images[0]} style={styles.listingThumb} width={200} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.listingTitle} numberOfLines={1}>
            {listing.title}
          </Text>
          <Text style={styles.listingPrice}>
            MVR {listing.price.toLocaleString("en-US")}
            {listing.status === "RESERVED" ? "  ·  Reserved" : listing.status === "SOLD" ? "  ·  Sold" : ""}
          </Text>
        </View>
        {showContactButtons && other && isBuyer ? <ContactIconButtons contact={other} listingTitle={listing.title} size={36} /> : <ChevronRight size={18} color={colors.textMuted} style={rtlFlip} />}
      </Tap>

      {/* Who you're talking to, in one line: the other person's trust level. */}
      {other && !typing && (
        <View style={styles.trustRow}>
          <TrustBadge userId={other.id} />
        </View>
      )}

      {order && order.status !== "CANCELLED" && (!typing || orderNeedsMe) && (
        <FadeIn key={order.status} distance={-8}>
        <Tap style={[styles.orderBar, orderNeedsMe && styles.orderBarAction]} onPress={() => navigation.navigate("OrderDetail", { id: order.id })} scaleTo={0.98}>
          <Package size={20} color={orderNeedsMe ? "#fff" : colors.primaryText} />
          <Text style={[styles.orderBarText, orderNeedsMe && { color: "#fff" }]} numberOfLines={1}>
            {orderBarLabel}
          </Text>
          {orderNeedsMe ? (
            <Nudge>
              <ChevronRight size={18} color="#fff" style={rtlFlip} />
            </Nudge>
          ) : (
            <ChevronRight size={18} color={colors.primaryText} style={rtlFlip} />
          )}
        </Tap>
        </FadeIn>
      )}

      {(canOffer || canRate) && !typing && (
        <View style={styles.actionStrip}>
          {canOffer && !isBuyer && !order && (
            <Tap style={[styles.stripButton, styles.stripPrimary]} onPress={confirmSell} scaleTo={0.94}>
              <Package size={14} color="#fff" />
              <Text style={[styles.stripText, { color: "#fff" }]}>Sell to {other?.name.split(" ")[0]}</Text>
            </Tap>
          )}
          {canOffer && (
            <Tap style={styles.stripButton} onPress={() => setOfferSheet(true)} scaleTo={0.94}>
              <Tag size={14} color={colors.primaryText} />
              <Text style={styles.stripText}>{pendingOffer ? "New offer" : isBuyer ? "Make an offer" : "Send a price"}</Text>
            </Tap>
          )}
          {canRate && (
            <Tap style={styles.stripButton} onPress={() => setReviewSheet(true)} scaleTo={0.94}>
              <Star size={14} color={colors.primaryText} />
              <Text style={styles.stripText}>Rate seller</Text>
            </Tap>
          )}
        </View>
      )}

      {showPayTip && (
        <View style={styles.payTip} accessibilityRole="alert">
          <ShieldAlert size={18} color={colors.goldText} />
          <Text style={styles.payTipText}>
            {/* Each piece is its own Text so the Dhivehi lookup (whole strings) finds it. */}
            <Text style={{ fontWeight: fontWeight.extrabold }}>
              {listing.acceptsCard ? "Pay with Alibe Pay." : "Pay only when you have the item,"}
            </Text>
            <Text>{listing.acceptsCard ? " The seller is paid only after you have the item." : " on pickup or when it arrives."}</Text>
          </Text>
          <Tap onPress={() => setPayTipClosed(true)} hitSlop={10} scaleTo={0.85} accessibilityLabel="Close tip">
            <X size={16} color={colors.textMuted} />
          </Tap>
        </View>
      )}

      <FlatList showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
        inverted
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={[styles.listContent, !rows.length && { flexGrow: 1, justifyContent: "flex-end" }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        ListEmptyComponent={
          // Inverted list: flip the empty state back upright.
          <View style={[styles.emptyWrap, { transform: [{ scaleY: -1 }] }]}>
            <Text style={styles.emptyTitle}>Start the conversation</Text>
            <Text style={styles.emptyText}>{isBuyer ? `Say hi to ${other?.name ?? "the seller"}.` : "Reply to your buyer."}</Text>
            <View style={styles.quickRow}>
              {quickReplies.map((q) => (
                <Tap key={q} style={styles.quickChip} onPress={() => send(q)} scaleTo={0.94}>
                  <Text style={styles.quickText}>{q}</Text>
                </Tap>
              ))}
            </View>
          </View>
        }
        renderItem={({ item, index }) => {
          if (item.divider) {
            return (
              <View style={styles.newDivider}>
                <View style={styles.newLine} />
                <Text style={styles.newText}>New messages</Text>
                <View style={styles.newLine} />
              </View>
            );
          }
          if (item.system) {
            return (
              <View style={styles.systemNote} accessibilityRole="text">
                <Package size={14} color={colors.textMuted} />
                <Text style={styles.systemNoteText}>{item.text}</Text>
              </View>
            );
          }
          const older = rows.slice(index + 1).find((r) => !r.divider);
          const showDay = !older || dayLabel(older.createdAt) !== dayLabel(item.createdAt);
          const retry = () => {
            const p = pending.find((x) => x.clientId === item.clientId);
            if (p) deliver(p);
          };
          let content: React.ReactNode;
          if (item.offer) {
            content = renderOffer(item.offer, item.mine);
          } else if (item.media) {
            content = (
              <Tap onPress={() => (item.status === "failed" ? retry() : !item.status && setViewer(item.media!))} scaleTo={0.97} style={styles.mediaBubble}>
                <Image source={{ uri: item.media.uri }} style={styles.mediaImage} />
                {item.media.type === "VIDEO" && (
                  <View style={styles.playOverlay} pointerEvents="none">
                    <View style={styles.playButton}>
                      <Play size={20} color="#fff" fill="#fff" />
                    </View>
                  </View>
                )}
                {item.status === "sending" && (
                  <View style={styles.uploadOverlay} pointerEvents="none">
                    <ActivityIndicator color="#fff" />
                    <Text style={styles.uploadText}>{item.progress ? `${Math.round(item.progress * 100)}%` : "Sending"}</Text>
                  </View>
                )}
                {item.status === "failed" && (
                  <View style={[styles.uploadOverlay, { backgroundColor: "rgba(229,72,77,0.7)" }]} pointerEvents="none">
                    <AlertCircle size={20} color="#fff" />
                    <Text style={styles.uploadText}>Tap to retry</Text>
                  </View>
                )}
              </Tap>
            );
          } else {
            const bubble = (
              <View style={[styles.bubble, item.mine ? styles.bubbleMine : styles.bubbleTheirs, item.status === "failed" && styles.bubbleFailed]}>
                <Text style={[styles.bubbleText, item.mine && styles.bubbleTextMine]}>{item.text}</Text>
                <View style={styles.bubbleMeta}>
                  {item.status === "sending" && <Clock size={11} color="rgba(255,255,255,0.8)" />}
                  {item.status === "failed" && <AlertCircle size={12} color="#fff" />}
                  <Text style={[styles.time, item.mine && styles.timeMine]}>{item.status === "failed" ? "Not sent. Tap to retry" : clockTime(item.createdAt)}</Text>
                </View>
              </View>
            );
            content = item.status === "failed" ? <Tap onPress={retry} accessibilityLabel="Not sent. Tap to retry" accessibilityRole="button">{bubble}</Tap> : bubble;
          }
          const seen = item.mine && item.key === lastMine?.key && otherLastReadAt && otherLastReadAt >= item.createdAt;
          return (
            <View>
              {showDay && <Text style={styles.dayLabel}>{dayLabel(item.createdAt)}</Text>}
              <View style={[styles.bubbleRow, item.mine && styles.bubbleRowMine]}>
                <MaybeSlideIn
                  // Incoming new messages, and my own as soon as I hit send. (My
                  // confirmed copy replaces the pending one silently.)
                  animate={item.mine ? !!item.status : new Date(item.createdAt).getTime() > openedAt.current}
                  style={{ maxWidth: "80%", alignItems: item.mine ? "flex-end" : "flex-start" }}
                >
                  {content}
                  {shouldShowWarning(item.flag, item.mine) &&
                    (item.flag === "HANDOVER_CODE" ? (
                      <SafetyWarning flag="HANDOVER_CODE" actionLabel="Make a new code" onAction={() => order && navigation.navigate("OrderDetail", { id: order.id })} />
                    ) : (
                      <SafetyWarning flag={item.flag!} actionLabel="How to stay safe" onAction={() => navigation.navigate("Safety")} />
                    ))}
                </MaybeSlideIn>
              </View>
              {seen && (
                <View style={styles.seenRow}>
                  <CheckCheck size={13} color={colors.primaryText} />
                  <Text style={styles.seenText}>Seen</Text>
                </View>
              )}
            </View>
          );
        }}
      />

      {blocked ? (
        <View style={styles.blockedBar}>
          <Ban size={16} color={colors.textMuted} />
          <Text style={styles.blockedText}>You can't reply in this chat.</Text>
        </View>
      ) : (
        <View style={styles.inputRow}>
          <Tap style={styles.attachButton} onPress={attach} scaleTo={0.85} accessibilityLabel="Send a photo or video">
            <ImagePlus size={20} color={colors.primaryText} />
          </Tap>
          <TextInput
            style={styles.input}
            placeholder="Write a message"
            placeholderTextColor={colors.textMuted}
            value={draft.text}
            onChangeText={(text) => setDraft({ text })}
            multiline
            maxLength={2000}
            accessibilityLabel="Message"
            // Web: Enter sends, Shift+Enter adds a new line.
            onKeyPress={(e: any) => {
              if (Platform.OS === "web" && e.nativeEvent.key === "Enter" && !e.nativeEvent.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <Tap style={[styles.sendButton, !draft.text.trim() && styles.sendButtonDisabled]} onPress={() => send()} disabled={!draft.text.trim()} scaleTo={0.85} accessibilityLabel="Send message">
            <Send size={18} color="#fff" />
          </Tap>
        </View>
      )}

      <Sheet visible={sellSheet} onClose={() => setSellSheet(false)} title={`Sell to ${other?.name ?? "this buyer"}`}>
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.md }}>
          <Text style={styles.sellSheetText}>How many is {other?.name ?? "the buyer"} getting? You have {listing.quantity ?? 1}.</Text>
          <QuantityStepper value={sellCount} onChange={setSellCount} max={listing.quantity ?? 1} label="How many to sell" />
          <Text style={styles.sellSheetTotal}>Total MVR {(listing.price * sellCount).toLocaleString("en-US")}</Text>
          {!!keepNote(listing.price * sellCount) && <Text style={styles.keepNote}>{keepNote(listing.price * sellCount)}</Text>}
          <Tap style={styles.sellSheetBtn} onPress={sell} scaleTo={0.98}>
            <Text style={styles.sellSheetBtnText}>Sell {sellCount}</Text>
          </Tap>
        </View>
      </Sheet>
      <OfferSheet visible={offerSheet} onClose={() => setOfferSheet(false)} listingPrice={listing.price} title={isBuyer ? "Make an offer" : "Send a price"} onSubmit={sendOffer} note={isBuyer ? undefined : keepNote} />
      {other && <ReviewSheet visible={reviewSheet} onClose={() => setReviewSheet(false)} listingId={listing.id} sellerName={other.name} />}
      <MediaViewer uri={viewer?.uri ?? null} type={viewer?.type ?? "IMAGE"} onClose={() => setViewer(null)} />
      {seasonEffect}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  sellSheetText: { fontSize: fontSize.base, color: colors.text, lineHeight: fontSize.base * 1.45 },
  sellSheetTotal: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text },
  keepNote: { fontSize: fontSize.sm, color: colors.textMuted, lineHeight: fontSize.sm * 1.45 },
  offerKeep: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2 },
  sellSheetBtn: { height: 52, borderRadius: radius.pill, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  sellSheetBtnText: { color: "#fff", fontSize: fontSize.base, fontWeight: fontWeight.bold },
  payTip: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginHorizontal: spacing.md, marginTop: spacing.sm, padding: spacing.sm + 4, borderRadius: radius.md, backgroundColor: `${colors.gold}1F` },
  payTipText: { flex: 1, fontSize: fontSize.sm, lineHeight: 19, color: colors.text },
  listingBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  listingThumb: { width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.skeleton },
  listingTitle: { fontSize: fontSize.base, color: colors.text, fontWeight: fontWeight.semibold },
  listingPrice: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text, marginTop: 1 },
  trustRow: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  orderBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, marginHorizontal: spacing.md, marginTop: spacing.sm, paddingHorizontal: spacing.md, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primaryTint },
  orderBarAction: { backgroundColor: colors.primaryFill },
  orderBarText: { flex: 1, fontSize: fontSize.base, fontWeight: fontWeight.bold, color: colors.primaryText },
  actionStrip: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.background },
  stripPrimary: { backgroundColor: colors.primaryFill },
  stripButton: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.sm + 4, height: 34, borderRadius: radius.pill, backgroundColor: colors.primaryTint },
  stripText: { color: colors.primaryText, fontWeight: fontWeight.bold, fontSize: fontSize.sm },
  listContent: { paddingHorizontal: spacing.md, paddingVertical: spacing.md, gap: 6 },
  dayLabel: { alignSelf: "center", fontSize: fontSize.caption, color: colors.textMuted, fontWeight: fontWeight.semibold, marginVertical: spacing.sm },
  systemNote: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: spacing.xs + 2, maxWidth: "85%", marginVertical: spacing.sm, paddingHorizontal: spacing.sm + 4, paddingVertical: spacing.xs + 2, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  systemNoteText: { flexShrink: 1, fontSize: fontSize.caption, color: colors.textMuted, textAlign: "center" },
  newDivider: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginVertical: spacing.sm },
  newLine: { flex: 1, height: 1, backgroundColor: colors.danger, opacity: 0.4 },
  newText: { fontSize: fontSize.caption, color: colors.danger, fontWeight: fontWeight.bold },
  bubbleRow: { flexDirection: "row", justifyContent: "flex-start" },
  bubbleRowMine: { justifyContent: "flex-end" },
  bubble: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 6, borderRadius: 20 },
  bubbleTheirs: { backgroundColor: colors.card, borderBottomLeftRadius: 6 },
  bubbleMine: { backgroundColor: colors.primaryFill, borderBottomRightRadius: 6 },
  bubbleFailed: { backgroundColor: colors.danger },
  bubbleText: { fontSize: fontSize.md, color: colors.text, lineHeight: fontSize.md * 1.35 },
  bubbleTextMine: { color: "#fff" },
  bubbleMeta: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 4, marginTop: 2 },
  time: { fontSize: fontSize.micro, color: colors.textMuted },
  timeMine: { color: "rgba(255,255,255,0.85)" },
  seenRow: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 3, marginTop: 2 },
  seenText: { fontSize: fontSize.caption, color: colors.textMuted },
  mediaBubble: { borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.skeleton },
  mediaImage: { width: 220, height: 220 },
  playOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.25)" },
  playButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  uploadOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.45)" },
  uploadText: { color: "#fff", fontWeight: fontWeight.bold, fontSize: fontSize.sm },
  offerCard: { borderRadius: radius.md, padding: spacing.md, minWidth: 220, borderWidth: 1 },
  offerMine: { backgroundColor: colors.primaryTint, borderColor: colors.primaryLight },
  offerTheirs: { backgroundColor: colors.card, borderColor: colors.border },
  offerHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  offerLabel: { fontSize: fontSize.caption, fontWeight: fontWeight.bold, color: colors.primaryText },
  offerAmount: { fontFamily: fonts.display, fontSize: fontSize.xxl, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: 2 },
  offerStatus: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: 2 },
  offerActions: { flexDirection: "row", gap: spacing.xs + 2, marginTop: spacing.sm + 2 },
  offerButton: { paddingHorizontal: spacing.sm + 4, height: 34, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: "center", backgroundColor: colors.card },
  offerButtonText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: colors.text },
  offerAccept: { backgroundColor: colors.success, borderColor: colors.success },
  offerAcceptText: { fontSize: fontSize.sm, fontWeight: fontWeight.bold, color: "#fff" },
  emptyWrap: { alignItems: "center", paddingVertical: spacing.xl },
  emptyTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text },
  emptyText: { fontSize: fontSize.base, color: colors.textMuted, marginTop: 4 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: spacing.sm, marginTop: spacing.md },
  quickChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.primaryTint },
  quickText: { color: colors.primaryText, fontWeight: fontWeight.semibold, fontSize: fontSize.sm },
  blockedBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card },
  blockedText: { color: colors.textMuted, fontSize: fontSize.sm, fontWeight: fontWeight.medium },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
  },
  attachButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryTint },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: fontSize.md,
    color: colors.text,
    backgroundColor: colors.background,
    outlineStyle: "none" as any,
  },
  sendButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryFill, alignItems: "center", justifyContent: "center" },
  sendButtonDisabled: { opacity: 0.4 },
}));
