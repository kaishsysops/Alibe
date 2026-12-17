import webpush from "web-push";
import { prisma } from "./db.js";

// A browser's push subscription is kept in User.pushTokens next to Expo
// tokens, as "webpush:" + its JSON ({ endpoint, keys: { p256dh, auth } }).
export const WEB_PUSH_PREFIX = "webpush:";

// Web push (the home-screen web app, browsers) is on only when deploy.sh has
// made a VAPID key pair; without one the app simply doesn't offer it.
export const webPushPublicKey = process.env.VAPID_PUBLIC_KEY || null;
const webPushReady = !!(webPushPublicKey && process.env.VAPID_PRIVATE_KEY);
if (webPushReady) {
  const site = process.env.WEB_ORIGIN?.split(",")[0]?.trim();
  webpush.setVapidDetails(site?.startsWith("https://") ? site : "mailto:no-reply@alibe.online", webPushPublicKey!, process.env.VAPID_PRIVATE_KEY!);
}

const isExpoToken = (t: string) => t.startsWith("ExponentPushToken") || t.startsWith("ExpoPushToken");

// Expo tokens Expo says are dead (app uninstalled, signed out elsewhere).
async function sendExpo(tokens: string[], title: string, body: string, data: Record<string, string>): Promise<string[]> {
  if (!tokens.length) return [];
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(tokens.map((to) => ({ to, title, body, data, sound: "default", channelId: "messages" }))),
  });
  const json: any = await res.json().catch(() => null);
  return (json?.data ?? []).map((r: any, i: number) => (r?.details?.error === "DeviceNotRegistered" ? tokens[i] : null)).filter(Boolean);
}

// Browser subscriptions the push service says are gone (404/410: unsubscribed,
// app removed from the home screen, or unreadable).
async function sendWeb(tokens: string[], title: string, body: string, data: Record<string, string>): Promise<string[]> {
  if (!tokens.length || !webPushReady) return [];
  const payload = JSON.stringify({ title, body, data });
  const results = await Promise.all(
    tokens.map(async (token) => {
      let subscription: webpush.PushSubscription;
      try {
        subscription = JSON.parse(token.slice(WEB_PUSH_PREFIX.length));
      } catch {
        return token;
      }
      try {
        await webpush.sendNotification(subscription, payload, { TTL: 60 * 60 * 24, urgency: "high" });
        return null;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) return token;
        console.error("[push] web", e?.statusCode ?? e);
        return null;
      }
    })
  );
  return results.filter((t): t is string => !!t);
}

// Sends a push notification to every device and browser the user is signed in
// on. Fire-and-forget: a failed push must never fail the request that
// triggered it.
export function notifyUser(userId: string, title: string, body: string, data: Record<string, string>) {
  void (async () => {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { pushTokens: true } });
    const all = user?.pushTokens ?? [];
    const expo = all.filter(isExpoToken);
    const web = all.filter((t) => t.startsWith(WEB_PUSH_PREFIX));
    if (!expo.length && !web.length) return;
    const dead = (await Promise.all([sendExpo(expo, title, body, data), sendWeb(web, title, body, data)])).flat();
    for (const token of dead) {
      await prisma.$executeRaw`UPDATE "User" SET "pushTokens" = array_remove("pushTokens", ${token}) WHERE id = ${userId}`;
    }
  })().catch((e) => console.error("[push]", e));
}
