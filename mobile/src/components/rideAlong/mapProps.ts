// Shared by RideAlongMap.tsx (phone apps: a WebView) and RideAlongMap.web.tsx
// (website: a same-site iframe). Both show public/ride-along/map.html, which
// only draws what it's handed: no order data or sign-in ever reaches it
// except these points.
export type MapPoint = { lat: number; lng: number };
export type RiderPoint = MapPoint & { heading?: number | null; stale?: boolean };

export type RideAlongMapProps = {
  // "watch": the rider and the drop pin; "pick": the person moves the map
  // under a fixed pin to choose where to deliver.
  mode: "watch" | "pick";
  rider?: RiderPoint | null;
  drop?: MapPoint | null;
  // Where the map opens (pick mode, or before the first position).
  start?: MapPoint | null;
  // Height of anything the app lays over the bottom of the map, so the map
  // keeps the rider and pin clear of it.
  bottomInset?: number;
  // Bump to bring the rider and pin back into view after the person panned.
  recenterKey?: number;
  // Pick mode: the map's centre each time it stops moving.
  onCenter?: (p: MapPoint) => void;
  onReady?: () => void;
  onError?: () => void;
  // The person panned the map themselves (show a re-centre button).
  onMoved?: () => void;
  interactive?: boolean;
  style?: any;
};

export type MapMessage = { type: "ready" | "error" | "moved" } | { type: "center"; lat: number; lng: number };

export function mapQuery(p: RideAlongMapProps, dark: boolean) {
  const q = new URLSearchParams();
  if (dark) q.set("theme", "dark");
  if (p.mode === "pick") q.set("mode", "pick");
  if (p.start) {
    q.set("lat", String(p.start.lat));
    q.set("lng", String(p.start.lng));
  }
  if (p.bottomInset) q.set("pad", String(Math.round(p.bottomInset)));
  return q.toString();
}

// Only well-formed numbers cross into the page.
export function mapState(p: RideAlongMapProps) {
  const pt = (v?: MapPoint | null) => (v && Number.isFinite(v.lat) && Number.isFinite(v.lng) ? { lat: v.lat, lng: v.lng } : null);
  const rider = pt(p.rider);
  return {
    rider: rider ? { ...rider, heading: typeof p.rider?.heading === "number" ? p.rider.heading : null, stale: !!p.rider?.stale } : null,
    drop: pt(p.drop),
  };
}

export function parseMessage(raw: unknown): MapMessage | null {
  try {
    const m = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!m || typeof m !== "object") return null;
    const t = (m as any).type;
    if (t === "ready" || t === "error" || t === "moved") return { type: t };
    if (t === "center" && Number.isFinite((m as any).lat) && Number.isFinite((m as any).lng)) return { type: "center", lat: (m as any).lat, lng: (m as any).lng };
  } catch {}
  return null;
}
