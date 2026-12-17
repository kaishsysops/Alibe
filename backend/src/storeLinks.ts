// Store map pins and social links: whatever the owner pastes (a handle, an
// @handle or a full link) is kept in one clean form.

// The Maldives, with a margin: pins elsewhere are a mistake.
export const inMaldives = (lat: number, lng: number) => lat > -1.5 && lat < 8.5 && lng > 71.5 && lng < 74.5;

// Coordinates from a Google Maps (or Apple Maps) link, or typed "4.17, 73.51".
// A place's own pin (!3d..!4d..) beats the map's centre (@lat,lng).
export function coordsFromText(text: string): { lat: number; lng: number } | null {
  let t = text;
  try {
    t = decodeURIComponent(text);
  } catch {}
  const num = "(-?\\d{1,2}(?:\\.\\d+)?)";
  const patterns = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`@${num},${num}`),
    new RegExp(`[?&](?:q|ll|query|destination|daddr|center|sll)=(?:loc:)?${num}\\s*,\\s*${num}`),
    new RegExp(`/(?:place|search|dir)/${num},\\s*\\+?${num}`),
    new RegExp(`^\\s*${num}\\s*,\\s*${num}\\s*$`),
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
    }
  }
  return null;
}

// Short share links (maps.app.goo.gl/...) only hold coordinates after their
// redirects; follow them, but only to Google, and only a few hops.
const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "g.co"]);
const isGoogle = (host: string) => SHORT_HOSTS.has(host) || /(^|\.)google\.[a-z.]+$/.test(host);

export async function coordsFromLink(input: string): Promise<{ lat: number; lng: number } | null> {
  const direct = coordsFromText(input);
  if (direct) return direct;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== "https:" || !isGoogle(url.hostname)) return null;
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (!res) return null;
    const next = res.headers.get("location");
    if (!next) {
      // Some pages put the place link in the page instead of a redirect.
      const body = res.status === 200 ? (await res.text()).slice(0, 200_000) : "";
      return coordsFromText(body.match(/https:\/\/www\.google\.[a-z.]+\/maps\/[^"'\s<>]+/)?.[0] ?? "");
    }
    url = new URL(next, url);
    const found = coordsFromText(url.toString());
    if (found) return found;
  }
  return null;
}

// "@redwave.mv", "instagram.com/redwave.mv/", "redwave.mv" -> "redwave.mv".
function handleFrom(value: string, hosts: RegExp, pattern: RegExp): string | null {
  let v = value.trim();
  const url = v.match(new RegExp(`^(?:https?://)?(?:www\\.|m\\.)?(?:${hosts.source})/(.*)$`, "i"));
  if (url) v = url[1].split(/[/?#]/)[0];
  v = v.replace(/^@/, "");
  return pattern.test(v) ? v : null;
}
export const instagramHandle = (v: string) => handleFrom(v, /instagram\.com|instagr\.am/, /^[A-Za-z0-9._]{1,30}$/);
export const tiktokHandle = (v: string) => handleFrom(v.replace(/(tiktok\.com\/)@/i, "$1"), /tiktok\.com/, /^[A-Za-z0-9._]{2,24}$/);

// A page name ("redwave.mv") or what follows facebook.com/ in a link,
// including profile.php?id=... pages.
export function facebookPath(value: string): string | null {
  const v = value.trim();
  const url = v.match(/^(?:https?:\/\/)?(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.com)\/(.+)$/i);
  if (url) {
    const path = url[1].replace(/[#].*$/, "").replace(/\/+$/, "");
    const id = path.match(/^profile\.php\?(?:.*&)?id=(\d{5,20})/);
    if (id) return `profile.php?id=${id[1]}`;
    const name = path.split(/[/?]/)[0];
    return /^[A-Za-z0-9.\-]{2,80}$/.test(name) ? name : null;
  }
  const name = v.replace(/^@/, "");
  return /^[A-Za-z0-9.\-]{2,80}$/.test(name) ? name : null;
}

// A public https website ("redwave.mv" becomes "https://redwave.mv").
export function websiteUrl(value: string): string | null {
  const v = value.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".") || /^(localhost|\d+\.\d+\.\d+\.\d+)$/.test(url.hostname)) return null;
    url.protocol = "https:";
    const s = url.toString().replace(/\/$/, "");
    return s.length <= 200 ? s : null;
  } catch {
    return null;
  }
}
