import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { api, ApiError, setAuthToken, hasAuthToken } from "../../api/client";
import { readToken } from "../../api/tokenStore";

// Ride Along on the seller's phone: sends the phone's position for one order
// every few seconds until the delivery ends.
//  - With "Always" location access it keeps going with the screen locked (a
//    background task; iPhone shows the blue location pill, Android a
//    "Sharing your location" notification).
//  - With "While using" only, it shares while Alibe is open and keeps the
//    screen awake, and the app says so.
// The server tells the phone to stop (409) once the order is delivered,
// cancelled, stopped or timed out, and this stops by itself.

export const RIDE_ALONG_TASK = "alibe-ride-along";
const ORDER_KEY = "alibe.rideAlong.order";
const KEEP_AWAKE_TAG = "ride-along";
const INTERVAL_MS = 5000;

let watcher: Location.LocationSubscription | null = null;
let lastSent = 0;

// At most one position every 5 seconds. A newer position that arrives
// sooner isn't dropped: it's sent when the 5 seconds are up, so the buyer
// always ends on where the seller really is.
let waiting: ReturnType<typeof setTimeout> | null = null;
let latest: { orderId: string; loc: Location.LocationObject } | null = null;

async function send(orderId: string, loc: Location.LocationObject) {
  latest = { orderId, loc };
  const wait = INTERVAL_MS - (Date.now() - lastSent);
  if (wait > 0) {
    if (!waiting) waiting = setTimeout(() => {
      waiting = null;
      if (latest) send(latest.orderId, latest.loc);
    }, wait);
    return;
  }
  latest = null;
  lastSent = Date.now();
  // After iOS relaunches the app in the background the sign-in isn't loaded yet.
  if (!hasAuthToken()) {
    const token = await readToken().catch(() => null);
    if (!token) return;
    setAuthToken(token);
  }
  try {
    await api.rideAlongPosition(orderId, {
      lat: loc.coords.latitude,
      lng: loc.coords.longitude,
      accuracy: loc.coords.accuracy ?? null,
      heading: loc.coords.heading != null && loc.coords.heading >= 0 ? loc.coords.heading : null,
    });
  } catch (e) {
    // Delivered, stopped or timed out: nothing more to send.
    if (e instanceof ApiError && (e.status === 409 || e.status === 403 || e.status === 404)) await stopSharingHere();
  }
}

// Runs in the background with the screen locked. Defined when the app loads
// (App.tsx imports this file), as the task system requires.
TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(RIDE_ALONG_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const orderId = await AsyncStorage.getItem(ORDER_KEY);
  if (!orderId) return;
  await send(orderId, data.locations[data.locations.length - 1]);
});

export type ShareMode = "background" | "foreground";

// Asks for location access and starts sending. Throws "denied" if the seller
// says no to location entirely.
export async function startSharingHere(orderId: string): Promise<ShareMode> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) throw new Error("denied");
  await stopSharingHere();
  await AsyncStorage.setItem(ORDER_KEY, orderId);
  lastSent = 0;
  // Send one position straight away so the buyer sees the dot at once.
  Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
    .then((loc) => send(orderId, loc))
    .catch(() => {});

  const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
  if (bg?.granted) {
    await Location.startLocationUpdatesAsync(RIDE_ALONG_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: INTERVAL_MS,
      distanceInterval: 8,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.OtherNavigation,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: "Sharing your location with your buyer",
        notificationBody: "Ride Along stops when the order is delivered.",
        notificationColor: "#FF6A00",
        killServiceOnDestroy: false,
      },
    });
    return "background";
  }
  watcher = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: INTERVAL_MS, distanceInterval: 8 }, (loc) => send(orderId, loc));
  await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
  return "foreground";
}

export async function stopSharingHere() {
  watcher?.remove();
  watcher = null;
  clearTimeout(waiting ?? undefined);
  waiting = null;
  latest = null;
  Promise.resolve(deactivateKeepAwake(KEEP_AWAKE_TAG)).catch(() => {});
  await AsyncStorage.removeItem(ORDER_KEY).catch(() => {});
  if (await Location.hasStartedLocationUpdatesAsync(RIDE_ALONG_TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(RIDE_ALONG_TASK).catch(() => {});
  }
}

// Whether this phone is the one sharing for this order (after the app restarts).
export async function sharingHereFor(orderId: string): Promise<ShareMode | null> {
  if ((await AsyncStorage.getItem(ORDER_KEY).catch(() => null)) !== orderId) return null;
  if (await Location.hasStartedLocationUpdatesAsync(RIDE_ALONG_TASK).catch(() => false)) return "background";
  return watcher ? "foreground" : null;
}

// Restarts a foreground share after the app was closed and opened again.
export async function resumeSharingHere(orderId: string): Promise<ShareMode | null> {
  const mode = await sharingHereFor(orderId);
  if (mode) return mode;
  if ((await AsyncStorage.getItem(ORDER_KEY).catch(() => null)) !== orderId) return null;
  const fg = await Location.getForegroundPermissionsAsync();
  if (!fg.granted) return null;
  watcher = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: INTERVAL_MS, distanceInterval: 8 }, (loc) => send(orderId, loc));
  await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
  return "foreground";
}

// The phone's own position once (for "Use my location" on the drop pin).
export async function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return null;
  const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null);
  return loc ? { lat: loc.coords.latitude, lng: loc.coords.longitude } : null;
}
