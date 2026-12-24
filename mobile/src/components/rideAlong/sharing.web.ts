import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { api, ApiError } from "../../api/client";

// Ride Along on the website: the browser shares while the page is open (a
// browser can't share with the screen off), and the screen is kept awake.
// The phone apps can keep going in the background (sharing.ts).

export const RIDE_ALONG_TASK = "alibe-ride-along";
const ORDER_KEY = "alibe.rideAlong.order";
const KEEP_AWAKE_TAG = "ride-along";
const INTERVAL_MS = 5000;

let watchId: number | null = null;
let lastSent = 0;

export type ShareMode = "background" | "foreground";

const geo = () => (typeof navigator !== "undefined" ? navigator.geolocation : undefined);

// At most one position every 5 seconds. A newer position that arrives
// sooner isn't dropped: it's sent when the 5 seconds are up, so the buyer
// always ends on where the seller really is.
let waiting: ReturnType<typeof setTimeout> | null = null;
let latest: { orderId: string; pos: GeolocationPosition } | null = null;

async function send(orderId: string, pos: GeolocationPosition) {
  latest = { orderId, pos };
  const wait = INTERVAL_MS - (Date.now() - lastSent);
  if (wait > 0) {
    if (!waiting) waiting = setTimeout(() => {
      waiting = null;
      if (latest) send(latest.orderId, latest.pos);
    }, wait);
    return;
  }
  latest = null;
  lastSent = Date.now();
  try {
    await api.rideAlongPosition(orderId, {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
      heading: pos.coords.heading != null && !Number.isNaN(pos.coords.heading) ? pos.coords.heading : null,
    });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 409 || e.status === 403 || e.status === 404)) await stopSharingHere();
  }
}

function watch(orderId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const g = geo();
    if (!g) return reject(new Error("unavailable"));
    let settled = false;
    watchId = g.watchPosition(
      (pos) => {
        if (!settled) {
          settled = true;
          resolve();
        }
        send(orderId, pos);
      },
      (err) => {
        if (!settled) {
          settled = true;
          if (watchId != null) g.clearWatch(watchId);
          watchId = null;
          reject(new Error(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"));
        }
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 }
    );
  });
}

export async function startSharingHere(orderId: string): Promise<ShareMode> {
  await stopSharingHere();
  lastSent = 0;
  await watch(orderId);
  try {
    localStorage.setItem(ORDER_KEY, orderId);
  } catch {}
  await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
  return "foreground";
}

export async function stopSharingHere() {
  const g = geo();
  if (g && watchId != null) g.clearWatch(watchId);
  watchId = null;
  clearTimeout(waiting ?? undefined);
  waiting = null;
  latest = null;
  Promise.resolve(deactivateKeepAwake(KEEP_AWAKE_TAG)).catch(() => {});
  try {
    localStorage.removeItem(ORDER_KEY);
  } catch {}
}

export async function sharingHereFor(orderId: string): Promise<ShareMode | null> {
  return watchId != null && localStorage.getItem(ORDER_KEY) === orderId ? "foreground" : null;
}

// After a reload: pick the share back up if this browser was the one sharing.
export async function resumeSharingHere(orderId: string): Promise<ShareMode | null> {
  if (await sharingHereFor(orderId)) return "foreground";
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(ORDER_KEY);
  } catch {}
  if (saved !== orderId) return null;
  try {
    await watch(orderId);
    await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return "foreground";
  } catch {
    return null;
  }
}

export function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    const g = geo();
    if (!g) return resolve(null);
    g.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  });
}
