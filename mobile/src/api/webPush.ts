import { Platform } from "react-native";
import { api } from "./client";

// Web push for the home-screen web app (iPhone, iOS 16.4+) and browsers.
// public/sw.js shows the notifications; the server sends them alongside the
// phone app's Expo pushes (backend/src/push.ts).

const supported = () =>
  Platform.OS === "web" && typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// "webpush:" + the subscription's JSON, the form the server stores.
const asToken = (sub: PushSubscription) => {
  const json = sub.toJSON();
  return "webpush:" + JSON.stringify({ endpoint: json.endpoint, keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth } });
};

const keyBytes = (base64url: string) => {
  const b64 = (base64url + "===".slice((base64url.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

// Signs this browser up for push and tells the server. Only once permission
// is granted (asking needs a tap on iPhone; see askNotificationPermission).
// True when the server can now reach this browser.
export async function registerWebPush(userId: string): Promise<boolean> {
  if (!supported() || (window as any).Notification.permission !== "granted") return false;
  try {
    const { key } = await api.webPushKey();
    if (!key) return false;
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    let sub = await registration.pushManager.getSubscription();
    // A subscription made with an older server key can't be used: replace it.
    const current = sub?.options?.applicationServerKey;
    if (sub && current && btoa(String.fromCharCode(...new Uint8Array(current))) !== btoa(String.fromCharCode(...keyBytes(key)))) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (!sub) sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    await api.registerPushToken(userId, asToken(sub));
    return true;
  } catch {
    return false;
  }
}

// Tapping a notification: the service worker either messages the open app or
// starts it with ?open=<data>. Calls onOpen with the notification's data.
export function listenForNotificationOpens(onOpen: (data: Record<string, unknown>) => void): () => void {
  if (!supported()) return () => {};
  const fromUrl = new URL(window.location.href).searchParams.get("open");
  if (fromUrl) {
    try {
      onOpen(JSON.parse(fromUrl));
    } catch {}
    const url = new URL(window.location.href);
    url.searchParams.delete("open");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }
  const onMessage = (e: MessageEvent) => {
    if (e.data?.type === "alibe-notification-open") onOpen(e.data.data ?? {});
  };
  navigator.serviceWorker.addEventListener("message", onMessage);
  return () => navigator.serviceWorker.removeEventListener("message", onMessage);
}

// Fired when the person allows notifications, so the signed-in app can sign
// this browser up straight away.
export const WEB_PUSH_GRANTED_EVENT = "alibe:notifications-granted";
