import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import * as Notifications from "./expoNotifications";
import { api, Notifications as NotificationsData } from "./client";
import { useAuth } from "./AuthContext";
import { useToast } from "../components/Toast";
import { navigationRef } from "../navigation/navigationRef";
import { ensureNotificationPermission, registerForPush, setActivePushConversation, setAppBadge, showLocalNotification } from "./push";
import { appIsVisible } from "../utils/visibility";
import { listenForNotificationOpens, registerWebPush, WEB_PUSH_GRANTED_EVENT } from "./webPush";

type NotificationsState = {
  data: NotificationsData;
  refresh: () => Promise<void>;
  // The chat currently on screen: its new messages don't trigger alerts.
  setActiveConversation: (id: string | null) => void;
};

const EMPTY: NotificationsData = { unreadChats: 0, total: 0, items: [] };
// Polled by every signed-in app, so it's the biggest steady load on the
// server: every 15 seconds while visible, never while hidden. Opening the app
// (or the tab) refreshes at once, and push notifications cover the gaps.
const POLL_MS = 15000;
const NotificationsContext = createContext<NotificationsState | undefined>(undefined);

const openChat = (conversationId: string) => {
  if (navigationRef.isReady()) (navigationRef as any).navigate("ChatThread", { id: conversationId });
};

const openOrder = (orderId: string) => {
  if (navigationRef.isReady()) (navigationRef as any).navigate("OrderDetail", { id: orderId });
};

const openListing = (id: string) => {
  if (navigationRef.isReady()) (navigationRef as any).navigate("ProductDetail", { id });
};

// Tapping a system notification (phone or web push) opens what it's about.
function openFromNotification(data: Record<string, unknown>) {
  const { orderId, conversationId, listingId, type, focus } = data;
  // Seller decisions and plan reminders open the seller account,
  // scrolled to the plan when there's one to choose.
  if (type === "purchase") {
    if (navigationRef.isReady()) (navigationRef as any).navigate("Purchases");
  } else if (type === "seller") {
    if (navigationRef.isReady()) (navigationRef as any).navigate("SellerAccount", typeof focus === "string" ? { focus } : undefined);
  } else if (type === "mylistings") {
    if (navigationRef.isReady()) (navigationRef as any).navigate("MyListings");
  } else if (typeof listingId === "string") openListing(listingId);
  else if (typeof orderId === "string") openOrder(orderId);
  else if (typeof conversationId === "string") openChat(conversationId);
}

// A tap that started the app can arrive before navigation is ready.
function openWhenReady(data: Record<string, unknown>, tries = 0) {
  if (navigationRef.isReady()) openFromNotification(data);
  else if (tries < 40) setTimeout(() => openWhenReady(data, tries + 1), 250);
}

// Desktop web: browser notification when the Alibe tab is in the background.
function webNotify(title: string, body: string) {
  if (Platform.OS !== "web" || typeof window === "undefined" || !("Notification" in window)) return;
  const N = (window as any).Notification;
  if (N.permission === "granted" && document.hidden) {
    const n = new N(title, { body, tag: "alibe-message" });
    n.onclick = () => window.focus();
  }
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<NotificationsData>(EMPTY);
  const seen = useRef<Set<string> | null>(null);
  const activeConversation = useRef<string | null>(null);
  const hasRemotePush = useRef(false);

  const refresh = useCallback(async () => {
    if (!user) return setData(EMPTY);
    try {
      const next = await api.notifications(user.id);
      setData(next);
      setAppBadge(next.unreadChats);

      // Messages and incoming offers each have a stable id; anything not seen
      // on the previous poll is new and gets announced.
      const alertable = next.items.filter((i): i is Extract<typeof i, { type: "message" | "offer" | "order" | "price_drop" }> => i.type === "message" || i.type === "offer" || i.type === "order" || i.type === "price_drop");
      if (seen.current) {
        for (const item of alertable) {
          if (seen.current.has(item.id)) continue;
          if (item.type !== "price_drop" && item.conversationId === activeConversation.current) continue;
          const title =
            item.type === "price_drop"
              ? `Price drop: ${item.listingTitle}`
              : item.type === "message"
              ? item.fromName
              : item.type === "offer"
              ? `${item.fromName} made an offer`
              : item.role === "SELLER"
              ? `Send ${item.listingTitle} to ${item.fromName}`
              : `${item.listingTitle} is on its way`;
          const body =
            item.type === "price_drop"
              ? `Now MVR ${item.price.toLocaleString("en-US")}, was MVR ${item.previousPrice.toLocaleString("en-US")}.`
              : item.type === "message"
              ? item.preview
              : item.type === "offer"
              ? `MVR ${item.amount.toLocaleString("en-US")} for ${item.listingTitle}`
              : item.role === "SELLER"
              ? "You're responsible for delivery. Open the order to send it."
              : "Confirm in the app once you have it.";
          if (AppState.currentState === "active") {
            toast.info(`${title}: ${body}`, {
              label: "Open",
              onPress: () => (item.type === "price_drop" ? openListing(item.listingId) : item.type === "order" ? openOrder(item.orderId) : openChat(item.conversationId)),
            });
          } else if (!hasRemotePush.current) {
            // No server push configured: raise a local system notification instead.
            showLocalNotification(title, body, item.type === "price_drop" ? { type: "price_drop", listingId: item.listingId } : { conversationId: item.conversationId });
          }
          if (!hasRemotePush.current) webNotify(title, body);
        }
      }
      seen.current = new Set(alertable.map((i) => i.id));
    } catch {
      // Best-effort: retried on the next poll.
    }
  }, [user, toast]);

  useEffect(() => {
    seen.current = null;
    setData(EMPTY);
    if (!user) return;
    refresh();
    // A little randomness per device so thousands of phones don't all ask at
    // the same instant (e.g. right after a deploy reloads everyone together).
    const interval = setInterval(() => appIsVisible() && refresh(), POLL_MS + Math.floor(Math.random() * 4000));
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());

    let pushToken: string | null = null;
    let stopWeb = () => {};
    if (Platform.OS === "web") {
      // Web push once notifications are allowed. Asking needs a tap on iPhone
      // (onboarding, or the Notifications screen), which fires this event.
      const signUp = () => registerWebPush(user.id).then((ok) => (hasRemotePush.current = ok));
      signUp();
      window.addEventListener(WEB_PUSH_GRANTED_EVENT, signUp);
      const stopOpens = listenForNotificationOpens(openWhenReady);
      stopWeb = () => {
        window.removeEventListener(WEB_PUSH_GRANTED_EVENT, signUp);
        stopOpens();
      };
    } else {
      registerForPush(user.id).then((token) => {
        pushToken = token;
        hasRemotePush.current = !!token;
        if (!token) ensureNotificationPermission();
      });
    }
    // Tapping a system notification opens that conversation.
    const tapSub =
      Platform.OS !== "web"
        ? Notifications.addNotificationResponseReceivedListener((r) => openFromNotification(r.notification.request.content.data ?? {}))
        : null;

    return () => {
      clearInterval(interval);
      sub.remove();
      tapSub?.remove();
      stopWeb();
    };
  }, [user, refresh]);

  // Web: "(3) Alibe" in the browser tab while there are unread chats.
  useEffect(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") document.title = data.unreadChats ? `(${data.unreadChats}) Alibe` : "Alibe";
  }, [data.unreadChats]);

  const setActiveConversation = useCallback((id: string | null) => {
    activeConversation.current = id;
    setActivePushConversation(id);
  }, []);

  return <NotificationsContext.Provider value={{ data, refresh, setActiveConversation }}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationsProvider");
  return ctx;
}
