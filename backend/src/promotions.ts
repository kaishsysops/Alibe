import { z } from "zod";
import { prisma } from "./db.js";
import { cached, invalidate } from "./cache.js";

// What admins run across the site (Admin > Promotions):
//   banners       a message strip at the top of the app, for everyone, sellers or buyers
//   events        a campaign card on Home ("Eid sale") that opens a search
//   discounts     a percentage off boosts, ads and/or plans for a while
//   season        a seasonal look across the app. Comes on by itself on its
//                 dates (autoSeason); one set here overrides it for its dates
//   staffNotices  messages from admins to everyone on the staff portal
// Everything has dates; only what's running now is sent to the app.
export const PROMOTIONS_KEY = "promotions";
const CACHE = "promotions:now";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates look like 2026-03-01.");
const id = z.string().min(1).max(40);
const dates = { id, startsOn: date, endsOn: date };

import { autoSeasonOn, SEASONS } from "./seasonCalendar.js";
export { SEASONS };

export const promotionsSchema = z.object({
  banners: z
    .array(
      z.object({
        ...dates,
        message: z.string().trim().min(3).max(140),
        tone: z.enum(["INFO", "SUCCESS", "WARNING", "CELEBRATE"]).default("INFO"),
        audience: z.enum(["EVERYONE", "SELLERS", "BUYERS"]).default("EVERYONE"),
        linkLabel: z.string().trim().max(30).optional(),
        link: z.string().trim().max(300).optional(),
      })
    )
    .max(20)
    .default([]),
  events: z
    .array(
      z.object({
        ...dates,
        title: z.string().trim().min(3).max(60),
        subtitle: z.string().trim().max(140).optional(),
        image: z.string().regex(/^\/uploads\/[\w.-]+$/).optional(),
        // What "Shop now" searches for.
        searchText: z.string().trim().max(60).optional(),
        categorySlug: z.string().trim().max(60).optional(),
      })
    )
    .max(10)
    .default([]),
  discounts: z
    .array(
      z.object({
        ...dates,
        label: z.string().trim().min(2).max(40),
        percent: z.number().int().min(1).max(90),
        appliesTo: z.array(z.enum(["BOOST", "AD", "STORE_PLAN", "PREMIUM_PLAN"])).min(1),
      })
    )
    .max(10)
    .default([]),
  season: z.object({ theme: z.enum(SEASONS), greeting: z.string().trim().max(40).optional(), startsOn: date, endsOn: date }).nullable().default(null),
  // Seasons on their own dates (Ramadan, Eid, national days, New Year).
  autoSeason: z.boolean().default(true),
  staffNotices: z
    .array(z.object({ ...dates, message: z.string().trim().min(3).max(300), tone: z.enum(["INFO", "WARNING"]).default("INFO") }))
    .max(20)
    .default([]),
});
export type Promotions = z.infer<typeof promotionsSchema>;

// A save error that says which item and field, e.g. "Banner 2: the message
// needs at least 3 characters" (zod alone says only "String must contain...").
const SECTION: Record<string, string> = { banners: "Banner", events: "Event", discounts: "Discount", season: "Season", staffNotices: "Staff notice" };
const FIELD: Record<string, string> = {
  message: "the message",
  title: "the title",
  subtitle: "the subtitle",
  label: "the label",
  greeting: "the greeting",
  linkLabel: "the link text",
  link: "the link",
  searchText: "the search",
  percent: "the percentage",
  appliesTo: "what it applies to",
  startsOn: "the start date",
  endsOn: "the end date",
};
export function promotionsError(issue: z.ZodIssue | undefined) {
  if (!issue) return "Please check the details.";
  const [section, index, field] = issue.path;
  const where = SECTION[String(section)] ? `${SECTION[String(section)]}${typeof index === "number" ? ` ${index + 1}` : ""}` : "";
  const name = FIELD[String(typeof index === "number" ? field : index)] ?? "";
  let what = issue.message;
  if (issue.code === "too_small" && issue.type === "string") what = `needs at least ${issue.minimum} characters`;
  else if (issue.code === "too_big" && issue.type === "string") what = `can be at most ${issue.maximum} characters`;
  else if (issue.code === "too_small" && issue.type === "array") what = "needs at least one choice";
  else if (issue.code === "invalid_string" || (issue.path.includes("startsOn") || issue.path.includes("endsOn"))) what = "must look like 2026-03-01";
  return where ? `${where}: ${name ? `${name} ` : ""}${what}` : what;
}

const EMPTY: Promotions = { banners: [], events: [], discounts: [], season: null, autoSeason: true, staffNotices: [] };

export async function loadPromotions(): Promise<Promotions> {
  const row = await prisma.appSetting.findUnique({ where: { key: PROMOTIONS_KEY } });
  if (!row) return EMPTY;
  const parsed = promotionsSchema.safeParse(JSON.parse(row.value));
  return parsed.success ? parsed.data : EMPTY;
}

export async function savePromotions(p: Promotions) {
  const value = JSON.stringify(p);
  await prisma.appSetting.upsert({ where: { key: PROMOTIONS_KEY }, update: { value }, create: { key: PROMOTIONS_KEY, value } });
  invalidate(CACHE);
}

// Today in the Maldives (UTC+5), as YYYY-MM-DD: start and end days are inclusive.
export const todayMv = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
const running = <T extends { startsOn: string; endsOn: string }>(items: T[], today = todayMv()) => items.filter((i) => i.startsOn <= today && today <= i.endsOn);

// What's on right now (cached a minute; everyone asks for it).
export const promotionsNow = () =>
  cached(CACHE, 60_000, async () => {
    const p = await loadPromotions();
    const today = todayMv();
    return {
      banners: running(p.banners, today),
      events: running(p.events, today),
      discounts: running(p.discounts, today),
      season: p.season && p.season.startsOn <= today && today <= p.season.endsOn ? p.season : p.autoSeason ? autoNow(today) : null,
      staffNotices: running(p.staffNotices, today),
    };
  });

function autoNow(today: string) {
  const theme = autoSeasonOn(today);
  return theme ? { theme, startsOn: today, endsOn: today, auto: true as const } : null;
}

// The biggest discount running for this kind of purchase (none: 0).
export async function discountFor(kind: "BOOST" | "AD" | "STORE_PLAN" | "PREMIUM_PLAN") {
  const now = await promotionsNow();
  const best = now.discounts.filter((d) => d.appliesTo.includes(kind)).sort((a, b) => b.percent - a.percent)[0];
  return best ? { percent: best.percent, label: best.label } : null;
}

export const applyDiscount = (amount: number, percent: number) => Math.max(0, Math.round(amount * (1 - percent / 100)));
