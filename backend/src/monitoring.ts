// Monitor states from Uptime Kuma (docker-compose.monitor.yml), for the admin
// site's Status page. Kuma runs apart from Alibe; this only reads its private
// status page over the alibe-monitor Docker network, so if Kuma is away the
// admin page says so and nothing else in Alibe notices.
const KUMA_URL = process.env.KUMA_URL || "http://alibe-kuma:3001";
const SLUG = process.env.KUMA_STATUS_SLUG || "alibe";

export type MonitorState = "up" | "down" | "pending" | "maintenance" | "unknown";
export type Monitor = {
  id: number;
  name: string;
  state: MonitorState;
  checkedAt: string | null;
  message: string;
  responseMs: number | null;
  uptime24h: number | null; // 0..1
  // Oldest first, up to 30 recent checks.
  recent: MonitorState[];
};
export type MonitoringReport = { reachable: boolean; siteUrl: string; monitors: Monitor[] };

const STATES: Record<number, MonitorState> = { 0: "down", 1: "up", 2: "pending", 3: "maintenance" };
type Beat = { status: number; time: string; msg?: string; ping?: number | null };

async function getJson(path: string) {
  const r = await fetch(`${KUMA_URL}${path}`, { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`Kuma answered ${r.status}`);
  return r.json() as Promise<any>;
}

let cache: { at: number; body: MonitoringReport } | null = null;

export async function monitoringReport(): Promise<MonitoringReport> {
  const root = (process.env.WEB_ORIGIN || "https://alibe.online").replace(/^https?:\/\/(www\.|beta\.)?/, "");
  const siteUrl = process.env.STATUS_SITE_URL || `https://status.${root}`;
  if (cache && Date.now() - cache.at < 15_000) return cache.body;
  try {
    const [page, beats] = await Promise.all([getJson(`/api/status-page/${SLUG}`), getJson(`/api/status-page/heartbeat/${SLUG}`)]);
    const monitors: Monitor[] = (page.publicGroupList ?? [])
      .flatMap((g: any) => g.monitorList ?? [])
      .map((m: any) => {
        const list: Beat[] = beats.heartbeatList?.[m.id] ?? [];
        const last = list[list.length - 1];
        const uptime = beats.uptimeList?.[`${m.id}_24`];
        return {
          id: m.id,
          name: m.name,
          state: last ? STATES[last.status] ?? "unknown" : "unknown",
          // Kuma gives UTC without a zone.
          checkedAt: last ? new Date(last.time.replace(" ", "T") + "Z").toISOString() : null,
          message: last?.msg ?? "",
          responseMs: last?.ping ?? null,
          uptime24h: typeof uptime === "number" ? uptime : null,
          recent: list.slice(-30).map((b) => STATES[b.status] ?? "unknown"),
        };
      });
    const body = { reachable: true, siteUrl, monitors };
    cache = { at: Date.now(), body };
    return body;
  } catch {
    return { reachable: false, siteUrl, monitors: [] };
  }
}
