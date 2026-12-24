// Which seasonal look is on, by date, when admins haven't set one.
// Islamic dates use the Umm al-Qura calendar, which can be a day off from the
// moon sighting announced in the Maldives; admins can set the dates by hand
// in Admin > Promotions > Season when that happens.

export const SEASONS = ["RAMADAN", "EID", "EID_ADHA", "MAWLID", "INDEPENDENCE", "VICTORY", "REPUBLIC", "NEW_YEAR"] as const;
export type SeasonTheme = (typeof SEASONS)[number];

const hijriFormat = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });

// The Islamic day and month of a calendar date (YYYY-MM-DD).
export function hijriOf(iso: string) {
  const parts = hijriFormat.formatToParts(new Date(`${iso}T12:00:00Z`));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { day: get("day"), month: get("month") };
}

export function autoSeasonOn(iso: string): SeasonTheme | null {
  const { day, month } = hijriOf(iso);
  if (month === 9) return "RAMADAN";
  if (month === 10 && day <= 3) return "EID";
  if (month === 12 && day >= 10 && day <= 13) return "EID_ADHA";
  if (month === 3 && day === 12) return "MAWLID";
  const md = iso.slice(5);
  if (md >= "07-25" && md <= "07-27") return "INDEPENDENCE";
  if (md === "11-03") return "VICTORY";
  if (md === "11-11") return "REPUBLIC";
  if (md === "12-31" || md === "01-01") return "NEW_YEAR";
  return null;
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// Every automatic season from `from` for the next `days` days, as date ranges
// (for the admin page: "Next: Eid al-Adha, 26 to 29 May").
export function seasonCalendar(from: string, days = 400) {
  const out: { theme: SeasonTheme; startsOn: string; endsOn: string }[] = [];
  // Start a few days back so a season already running shows its real start.
  for (let i = -40; i < days; i++) {
    const d = addDays(from, i);
    const t = autoSeasonOn(d);
    const last = out[out.length - 1];
    if (t && last && last.theme === t && last.endsOn === addDays(d, -1)) last.endsOn = d;
    else if (t) out.push({ theme: t, startsOn: d, endsOn: d });
  }
  return out.filter((s) => s.endsOn >= from);
}
