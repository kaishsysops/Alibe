import { z } from "zod";
import { prisma } from "./db.js";
import { cached, invalidate } from "./cache.js";

// The order of Home's sections below the search bar and category tiles, and
// which are on (Admin > Home layout). "rail1".."rail6" are the category item
// rows (busiest categories first); "moreRails" is every row after the sixth.
// Public: the app reads it from /site/now. Keep in step with
// mobile/src/content/homeLayout.ts.
export const HOME_SECTIONS = [
  "announcements",
  "tip",
  "followed",
  "recent",
  "rail1",
  "ad",
  "ways",
  "rail2",
  "moments",
  "rail3",
  "priceBands",
  "rail4",
  "popular",
  "islands",
  "spotlight",
  "rail5",
  "condition",
  "sellCard",
  "rail6",
  "moreRails",
  "fresh",
  "premium",
  "shopPitch",
  "guides",
] as const;
export type HomeSectionKey = (typeof HOME_SECTIONS)[number];
export type HomeLayout = Array<{ key: HomeSectionKey; on: boolean }>;

const KEY = "homeLayout";
const CACHE = "homeLayout";

export const homeLayoutSchema = z.array(z.object({ key: z.string(), on: z.boolean() })).max(100);

export const DEFAULT_HOME_LAYOUT: HomeLayout = HOME_SECTIONS.map((key) => ({ key, on: true }));

// Drops unknown and repeated keys, and slots in any section added since the
// layout was saved, after the section it follows by default.
export function normalizeHomeLayout(input: Array<{ key: string; on: boolean }>): HomeLayout {
  const known = new Set<string>(HOME_SECTIONS);
  const out: HomeLayout = [];
  for (const i of input) if (known.has(i.key) && !out.some((o) => o.key === i.key)) out.push({ key: i.key as HomeSectionKey, on: i.on });
  HOME_SECTIONS.forEach((key, idx) => {
    if (out.some((o) => o.key === key)) return;
    const before = HOME_SECTIONS.slice(0, idx).reverse().find((k) => out.some((o) => o.key === k));
    const at = before ? out.findIndex((o) => o.key === before) + 1 : 0;
    out.splice(at, 0, { key, on: true });
  });
  return out;
}

export async function homeLayout(): Promise<HomeLayout> {
  return cached(CACHE, 60_000, async () => {
    const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
    try {
      return normalizeHomeLayout(row ? homeLayoutSchema.parse(JSON.parse(row.value)) : []);
    } catch {
      return DEFAULT_HOME_LAYOUT;
    }
  });
}

export async function saveHomeLayout(input: Array<{ key: string; on: boolean }>) {
  const value = JSON.stringify(normalizeHomeLayout(input));
  await prisma.appSetting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
  invalidate(CACHE);
  return homeLayout();
}
