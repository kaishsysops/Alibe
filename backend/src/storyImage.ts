import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { UPLOAD_DIR } from "./routes/uploads.js";

// A 1080x1920 picture of a listing for WhatsApp Status and Instagram Stories,
// which is where most selling in the Maldives already happens. The photo on
// top, then price, title and island on a white card, and where to find it.
// Text is drawn with Inter (installed in the backend image: font-inter).

const W = 1080;
const H = 1920;
const PHOTO_H = 1180;
const PAD = 80;
const LOGO = path.resolve("assets/icon-192.png");

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

// Word-wraps to at most `lines` lines of about `max` characters (Inter at this
// size fits roughly that many across the card), with an ellipsis if cut.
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

export async function renderStory(o: { title: string; price: number; image?: string; place?: string; condition?: string; alibePay: boolean; sold: boolean }) {
  const titleLines = wrap(o.title, 28, 2);
  const meta = [o.place, o.condition].filter(Boolean).join("  ·  ");
  const priceY = PHOTO_H + 150;
  const titleY = priceY + 96;
  const metaY = titleY + (titleLines.length - 1) * 66 + 70;
  const pillY = metaY + 56;

  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="${PHOTO_H - 60}" width="${W}" height="${H - PHOTO_H + 160}" rx="56" fill="#FFFFFF"/>
  ${o.sold ? `<rect x="${PAD}" y="${PAD}" width="190" height="72" rx="36" fill="#1A1A1A"/><text x="${PAD + 95}" y="${PAD + 48}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="34" fill="#FFFFFF">SOLD</text>` : ""}
  <text x="${PAD}" y="${priceY}" font-family="Inter" font-weight="800" font-size="104" letter-spacing="-3" fill="#1A1A1A">MVR ${o.price.toLocaleString("en-US")}</text>
  ${titleLines.map((l, i) => `<text x="${PAD}" y="${titleY + i * 66}" font-family="Inter" font-weight="600" font-size="54" letter-spacing="-1" fill="#1A1A1A">${xml(l)}</text>`).join("\n  ")}
  ${meta ? `<text x="${PAD}" y="${metaY}" font-family="Inter" font-weight="500" font-size="38" fill="#5E5E5B">${xml(meta)}</text>` : ""}
  ${
    o.alibePay
      ? `<rect x="${PAD}" y="${pillY}" width="640" height="76" rx="38" fill="#E7F4EC"/>
  <text x="${PAD + 36}" y="${pillY + 50}" font-family="Inter" font-weight="800" font-size="33" fill="#178A4A">Alibe Pay<tspan font-weight="500" fill="#1F5F3A">  ·  get it or your money back</tspan></text>`
      : ""
  }
  <line x1="${PAD}" y1="${H - 230}" x2="${W - PAD}" y2="${H - 230}" stroke="#E7E5E0" stroke-width="2"/>
  <text x="${PAD + 120}" y="${H - 148}" font-family="Inter" font-weight="800" font-size="42" fill="#1A1A1A">Find it on Alibe</text>
  <text x="${PAD + 120}" y="${H - 98}" font-family="Inter" font-weight="500" font-size="34" fill="#5E5E5B">alibe.online</text>
</svg>`;

  const photo = await photoBuffer(o.image);
  const layers: sharp.OverlayOptions[] = [];
  if (photo) {
    const img = await sharp(photo).rotate().resize(W, PHOTO_H, { fit: "cover" }).toBuffer().catch(() => null);
    if (img) layers.push({ input: img, top: 0, left: 0 });
  }
  layers.push({ input: Buffer.from(svg), top: 0, left: 0 });
  const mask = Buffer.from('<svg width="96" height="96"><rect width="96" height="96" rx="24" fill="#fff"/></svg>');
  const logo = await sharp(LOGO).resize(96, 96).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer().catch(() => null);
  if (logo) layers.push({ input: logo, top: H - 196, left: PAD });

  return sharp({ create: { width: W, height: H, channels: 3, background: "#ECEBE7" } }).composite(layers).png({ compressionLevel: 8 }).toBuffer();
}
