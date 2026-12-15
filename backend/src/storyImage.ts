import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { UPLOAD_DIR } from "./routes/uploads.js";

// 1080x1920 pictures of a listing for WhatsApp Status and Instagram Stories,
// which is where most selling in the Maldives already happens. Four looks the
// seller picks from in the share sheet:
//   classic: the photo on top, a white card with price, title and details
//   bold:    Alibe orange, the photo framed, big white price
//   night:   the photo fills the picture, price and title over a dark fade
//   tag:     warm paper, up to three photos, and a price tag
// Text is drawn with Inter (installed in the backend image: font-inter).

export const STORY_STYLES = ["classic", "bold", "night", "tag"] as const;
export type StoryStyle = (typeof STORY_STYLES)[number];

export type StoryInput = {
  title: string;
  price: number;
  images: string[];
  place?: string;
  condition?: string;
  seller?: string;
  // "Delivers by ferry" / "Pickup only"...
  delivery?: string;
  alibePay: boolean;
  sold: boolean;
};

const W = 1080;
const H = 1920;
const PAD = 80;
const LOGO = path.resolve("assets/icon-192.png");
const INK = "#1A1A1A";
const MUTED = "#5E5E5B";
const ORANGE = "#D95300"; // Sunset deepened so white type reads on it

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const mvr = (n: number) => `MVR ${n.toLocaleString("en-US")}`;
const font = (weight: number, size: number, fill: string, extra = "") => `font-family="Inter" font-weight="${weight}" font-size="${size}" fill="${fill}" ${extra}`;

// Word-wraps to at most `lines` lines of about `max` characters (Inter at the
// given size fits roughly that many across), with an ellipsis if cut.
function wrap(text: string, max: number, lines: number) {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur ? cur.length + 1 : 0) + w.length <= max) cur = cur ? `${cur} ${w}` : w;
    else {
      if (cur) out.push(cur);
      cur = w.length > max ? `${w.slice(0, max - 1)}…` : w;
    }
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    const kept = out.slice(0, lines);
    kept[lines - 1] = `${kept[lines - 1].replace(/[\s,.;:-]+$/, "").slice(0, max - 1)}…`;
    return kept;
  }
  return out;
}

async function photoBuffer(image: string | undefined): Promise<Buffer | null> {
  if (!image) return null;
  try {
    if (image.startsWith("/uploads/")) {
      const file = path.resolve(UPLOAD_DIR, image.slice("/uploads/".length));
      if (!file.startsWith(UPLOAD_DIR + path.sep)) return null;
      return await fs.readFile(file);
    }
    if (/^https:\/\//.test(image)) {
      const r = await fetch(image, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      return buf.length < 15 * 1024 * 1024 ? buf : null;
    }
  } catch {
    /* fall through to the plain background */
  }
  return null;
}

// A photo cut to w x h with rounded corners (r = 0: square).
async function photo(buf: Buffer | null, w: number, h: number, r = 0): Promise<Buffer | null> {
  if (!buf) return null;
  try {
    const img = sharp(buf).rotate().resize(w, h, { fit: "cover" });
    if (!r) return await img.png().toBuffer();
    const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" fill="#fff"/></svg>`);
    return await img.composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  } catch {
    return null;
  }
}

async function logo(size: number) {
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size / 4}" fill="#fff"/></svg>`);
  return sharp(LOGO).resize(size, size).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer().catch(() => null);
}

// "Find it on Alibe / alibe.online" with the app icon, at the bottom.
function footer(y: number, ink: string, muted: string, rule?: string) {
  return `${rule ? `<line x1="${PAD}" y1="${y - 82}" x2="${W - PAD}" y2="${y - 82}" stroke="${rule}" stroke-width="2"/>` : ""}
  <text x="${PAD + 120}" y="${y}" ${font(800, 42, ink)}>Find it on Alibe</text>
  <text x="${PAD + 120}" y="${y + 50}" ${font(500, 34, muted)}>alibe.online</text>`;
}

const soldBadge = (x: number, y: number) =>
  `<rect x="${x}" y="${y}" width="190" height="72" rx="36" fill="${INK}"/><text x="${x + 95}" y="${y + 48}" text-anchor="middle" ${font(800, 34, "#FFFFFF")}>SOLD</text>`;

const details = (o: StoryInput) => [o.place, o.condition, o.delivery].filter(Boolean).join("  ·  ");

async function classic(o: StoryInput, photos: (Buffer | null)[]) {
  const PHOTO_H = 1120;
  const titleLines = wrap(o.title, 28, 2);
  const priceY = PHOTO_H + 140;
  const titleY = priceY + 92;
  const metaY = titleY + (titleLines.length - 1) * 64 + 66;
  const sellerY = metaY + 52;
  const pillY = sellerY + 40;
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="${PHOTO_H - 60}" width="${W}" height="${H - PHOTO_H + 160}" rx="56" fill="#FFFFFF"/>
  ${o.sold ? soldBadge(PAD, PAD) : ""}
  <text x="${PAD}" y="${priceY}" ${font(800, 104, INK, 'letter-spacing="-3"')}>${mvr(o.price)}</text>
  ${titleLines.map((l, i) => `<text x="${PAD}" y="${titleY + i * 64}" ${font(600, 52, INK, 'letter-spacing="-1"')}>${xml(l)}</text>`).join("\n  ")}
  <text x="${PAD}" y="${metaY}" ${font(500, 36, MUTED)}>${xml(details(o))}</text>
  ${o.seller ? `<text x="${PAD}" y="${sellerY}" ${font(500, 36, MUTED)}>Sold by <tspan font-weight="700" fill="${INK}">${xml(o.seller)}</tspan></text>` : ""}
  ${
    o.alibePay
      ? `<rect x="${PAD}" y="${pillY}" width="640" height="76" rx="38" fill="#E7F4EC"/>
  <text x="${PAD + 36}" y="${pillY + 50}" ${font(800, 33, "#178A4A")}>Alibe Pay<tspan font-weight="500" fill="#1F5F3A">  ·  get it or your money back</tspan></text>`
      : ""
  }
  ${footer(H - 148, INK, MUTED, "#E7E5E0")}
</svg>`;
  const layers: sharp.OverlayOptions[] = [];
  const main = await photo(photos[0], W, PHOTO_H);
  if (main) layers.push({ input: main, top: 0, left: 0 });
  layers.push({ input: Buffer.from(svg), top: 0, left: 0 });
  return { background: "#ECEBE7", layers, logoAt: { top: H - 196, left: PAD } };
}

async function bold(o: StoryInput, photos: (Buffer | null)[]) {
  const FRAME = W - PAD * 2;
  const FRAME_H = 980;
  const top = 200;
  const titleLines = wrap(o.title, 26, 2);
  const priceY = top + FRAME_H + 150;
  const titleY = priceY + 90;
  const metaY = titleY + (titleLines.length - 1) * 62 + 64;
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <text x="${PAD}" y="${top - 70}" ${font(800, 44, "#FFFFFF")}>${o.sold ? "Sold on Alibe" : o.alibePay ? "For sale  ·  Alibe Pay" : "For sale on Alibe"}</text>
  <rect x="${PAD - 6}" y="${top - 6}" width="${FRAME + 12}" height="${FRAME_H + 12}" rx="50" fill="#FFFFFF" fill-opacity="0.22"/>
  ${photos[0] ? "" : `<rect x="${PAD}" y="${top}" width="${FRAME}" height="${FRAME_H}" rx="44" fill="#FFFFFF" fill-opacity="0.16"/>`}
  ${o.sold ? soldBadge(PAD + 30, top + 30) : ""}
  <text x="${PAD}" y="${priceY}" ${font(900, 124, "#FFFFFF", 'letter-spacing="-4"')}>${mvr(o.price)}</text>
  ${titleLines.map((l, i) => `<text x="${PAD}" y="${titleY + i * 62}" ${font(700, 52, "#FFFFFF", 'letter-spacing="-1"')}>${xml(l)}</text>`).join("\n  ")}
  <text x="${PAD}" y="${metaY}" ${font(500, 36, "#FFE6D2")}>${xml(details(o))}</text>
  <rect x="${PAD}" y="${H - 250}" width="${FRAME}" height="150" rx="75" fill="#FFFFFF"/>
  <text x="${PAD + 150}" y="${H - 186}" ${font(800, 42, INK)}>Find it on Alibe</text>
  <text x="${PAD + 150}" y="${H - 138}" ${font(500, 32, MUTED)}>alibe.online${o.seller ? `  ·  ${xml(o.seller)}` : ""}</text>
</svg>`;
  const layers: sharp.OverlayOptions[] = [];
  const main = await photo(photos[0], FRAME, FRAME_H, 44);
  if (main) layers.push({ input: main, top, left: PAD });
  layers.push({ input: Buffer.from(svg), top: 0, left: 0 });
  return { background: ORANGE, layers, logoAt: { top: H - 223, left: PAD + 28 } };
}

async function night(o: StoryInput, photos: (Buffer | null)[]) {
  const titleLines = wrap(o.title, 26, 3);
  const footY = H - 148;
  const metaY = footY - 150;
  const titleBottom = metaY - 70;
  const titleY = titleBottom - (titleLines.length - 1) * 66;
  const priceY = titleY - 96;
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0B0B0D" stop-opacity="0"/>
    <stop offset="0.45" stop-color="#0B0B0D" stop-opacity="0.72"/>
    <stop offset="1" stop-color="#0B0B0D" stop-opacity="0.96"/>
  </linearGradient>
  <linearGradient id="top" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0B0B0D" stop-opacity="0.55"/><stop offset="1" stop-color="#0B0B0D" stop-opacity="0"/>
  </linearGradient></defs>
  <rect x="0" y="0" width="${W}" height="320" fill="url(#top)"/>
  <rect x="0" y="${priceY - 420}" width="${W}" height="${H - priceY + 420}" fill="url(#fade)"/>
  ${o.sold ? soldBadge(PAD, PAD) : o.alibePay ? `<rect x="${PAD}" y="${PAD}" width="300" height="72" rx="36" fill="#178A4A"/><text x="${PAD + 150}" y="${PAD + 48}" text-anchor="middle" ${font(800, 32, "#FFFFFF")}>Alibe Pay</text>` : ""}
  <text x="${PAD}" y="${priceY}" ${font(800, 112, "#FFFFFF", 'letter-spacing="-3"')}>${mvr(o.price)}</text>
  ${titleLines.map((l, i) => `<text x="${PAD}" y="${titleY + i * 66}" ${font(600, 54, "#FFFFFF", 'letter-spacing="-1"')}>${xml(l)}</text>`).join("\n  ")}
  <text x="${PAD}" y="${metaY}" ${font(500, 36, "#C9C7C2")}>${xml(details(o))}</text>
  ${o.seller ? `<text x="${PAD}" y="${metaY + 52}" ${font(500, 36, "#C9C7C2")}>Sold by <tspan font-weight="700" fill="#FFFFFF">${xml(o.seller)}</tspan></text>` : ""}
  ${footer(footY + 40, "#FFFFFF", "#C9C7C2")}
</svg>`;
  const layers: sharp.OverlayOptions[] = [];
  const main = await photo(photos[0], W, H);
  if (main) layers.push({ input: main, top: 0, left: 0 });
  layers.push({ input: Buffer.from(svg), top: 0, left: 0 });
  return { background: "#1B1B1E", layers, logoAt: { top: footY - 8, left: PAD } };
}

async function tag(o: StoryInput, photos: (Buffer | null)[]) {
  const GAP = 20;
  const top = 120;
  const fullW = W - PAD * 2;
  const has = photos.filter(Boolean) as Buffer[];
  const layers: sharp.OverlayOptions[] = [];
  const BIG_H = has.length >= 2 ? 760 : 1040;
  const big = await photo(has[0] ?? null, fullW, BIG_H, 36);
  if (big) layers.push({ input: big, top, left: PAD });
  let below = top + BIG_H;
  if (has.length >= 2) {
    const n = Math.min(2, has.length - 1);
    const w = n === 2 ? (fullW - GAP) / 2 : fullW;
    for (let i = 0; i < n; i++) {
      const small = await photo(has[i + 1], Math.round(w), 300, 28);
      if (small) layers.push({ input: small, top: below + GAP, left: Math.round(PAD + i * (w + GAP)) });
    }
    below += GAP + 300;
  }
  // The tag: an orange label with a punched hole, hanging slightly over the
  // photos so it reads as attached to the item.
  const tagY = below - 70;
  const tagW = Math.min(fullW - 40, 140 + mvr(o.price).length * 62);
  const titleLines = wrap(o.title, 30, 2);
  const titleY = tagY + 230 + 70;
  const metaY = titleY + (titleLines.length - 1) * 62 + 64;
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  ${o.sold ? soldBadge(PAD + 30, top + 30) : ""}
  <path d="M ${PAD + 20} ${tagY + 60} L ${PAD + 80} ${tagY} L ${PAD + 20 + tagW} ${tagY} Q ${PAD + 40 + tagW} ${tagY} ${PAD + 40 + tagW} ${tagY + 20} L ${PAD + 40 + tagW} ${tagY + 160} Q ${PAD + 40 + tagW} ${tagY + 180} ${PAD + 20 + tagW} ${tagY + 180} L ${PAD + 80} ${tagY + 180} L ${PAD + 20} ${tagY + 120} Z" fill="${ORANGE}"/>
  <circle cx="${PAD + 70}" cy="${tagY + 90}" r="16" fill="#F6EFE4"/>
  <text x="${PAD + 115}" y="${tagY + 122}" ${font(900, 96, "#FFFFFF", 'letter-spacing="-3"')}>${mvr(o.price)}</text>
  ${titleLines.map((l, i) => `<text x="${PAD}" y="${titleY + i * 62}" ${font(700, 50, INK, 'letter-spacing="-1"')}>${xml(l)}</text>`).join("\n  ")}
  <text x="${PAD}" y="${metaY}" ${font(500, 36, MUTED)}>${xml(details(o))}</text>
  ${o.seller ? `<text x="${PAD}" y="${metaY + 52}" ${font(500, 36, MUTED)}>Sold by <tspan font-weight="700" fill="${INK}">${xml(o.seller)}</tspan>${o.alibePay ? `<tspan fill="#178A4A" font-weight="700">  ·  Alibe Pay</tspan>` : ""}</text>` : ""}
  ${footer(H - 148, INK, MUTED, "#E4DACB")}
</svg>`;
  layers.push({ input: Buffer.from(svg), top: 0, left: 0 });
  return { background: "#F6EFE4", layers, logoAt: { top: H - 196, left: PAD } };
}

const LOOKS = { classic, bold, night, tag } as const;

// `width`: a smaller copy for the share sheet's previews (same picture).
export async function renderStory(o: StoryInput, style: StoryStyle = "classic", width = W) {
  const bufs = await Promise.all(o.images.slice(0, style === "tag" ? 3 : 1).map(photoBuffer));
  const look = await LOOKS[style](o, bufs);
  const layers = [...look.layers];
  const mark = await logo(96);
  if (mark) layers.push({ input: mark, ...look.logoAt });
  const out = sharp({ create: { width: W, height: H, channels: 3, background: look.background } }).composite(layers).png({ compressionLevel: 8 });
  if (width >= W) return out.toBuffer();
  return sharp(await out.toBuffer()).resize(width).jpeg({ quality: 82 }).toBuffer();
}
