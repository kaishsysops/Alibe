import type { StoreHours } from "../api/client";

// Opening hours are kept as "HH:MM-HH:MM" per weekday (0 = Sunday) and read
// in Maldives time (UTC+5, no daylight saving), wherever the viewer is.
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const HOURS_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const split = (range: string) => range.split("-") as [string, string];

function maldivesNow(now = new Date()) {
  const mvt = new Date(now.getTime() + (now.getTimezoneOffset() + 300) * 60000);
  return { day: mvt.getDay(), minute: mvt.getHours() * 60 + mvt.getMinutes() };
}

// "Open now · until 22:00", "Closed · opens 09:00", "Closed · opens Sat 09:00".
// Late ranges like 18:00-02:00 run past midnight.
export function openState(hours: StoreHours | null | undefined, now = new Date()): { open: boolean; label: string } | null {
  if (!hours || hours.length !== 7 || hours.every((h) => !h)) return null;
  const { day, minute } = maldivesNow(now);
  const today = hours[day];
  const yesterday = hours[(day + 6) % 7];
  if (yesterday) {
    const [s, e] = split(yesterday);
    if (minutes(e) < minutes(s) && minute < minutes(e)) return { open: true, label: `Open now · until ${e}` };
  }
  if (today) {
    const [s, e] = split(today);
    const start = minutes(s);
    const end = minutes(e) <= start ? 24 * 60 + minutes(e) : minutes(e);
    if (minute >= start && minute < end) return { open: true, label: `Open now · until ${e}` };
    if (minute < start) return { open: false, label: `Closed · opens ${s}` };
  }
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7;
    if (hours[d]) return { open: false, label: `Closed · opens ${i === 1 ? "tomorrow" : SHORT[d]} ${split(hours[d]!)[0]}` };
  }
  return null;
}
