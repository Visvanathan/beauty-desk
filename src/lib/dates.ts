/**
 * Dates for an academy in one time zone (Settings → timezone, default Asia/Kolkata).
 * Calendar dates ("2026-12-05") are stored in @db.Date columns as UTC midnight;
 * moments (class start) are stored in UTC and shown in the academy's zone.
 */

export const DEFAULT_TZ = "Asia/Kolkata";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const isIsoDate = (v: string) => ISO_DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export const isTime = (v: string) => TIME.test(v);

/** "2026-12-05" → Date at UTC midnight (for @db.Date columns). */
export function dateOnly(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/** Date (UTC midnight from a @db.Date column) → "2026-12-05". */
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Add whole days to a "YYYY-MM-DD" date. */
export function addDays(iso: string, days: number): string {
  const d = dateOnly(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

/** 0 = Sunday … 6 = Saturday, for a "YYYY-MM-DD" date. */
export function weekdayOf(iso: string): number {
  return dateOnly(iso).getUTCDay();
}

/** Minutes since midnight for "HH:MM". */
export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Offset of `tz` from UTC at this moment, in milliseconds (IST = +19 800 000). */
function tzOffset(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - at.getTime();
}

/** A wall-clock date and time in the academy's zone → the UTC moment. */
export function zonedToUtc(isoDay: string, time: string, tz = DEFAULT_TZ): Date {
  const [y, mo, d] = isoDay.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let utc = guess - tzOffset(new Date(guess), tz);
  // once more, in case the offset changed between the guess and the answer (summer time zones)
  utc = guess - tzOffset(new Date(utc), tz);
  return new Date(utc);
}

/** The academy's calendar date of a moment, "YYYY-MM-DD". */
export function zonedIsoDate(at: Date, tz = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** The academy's wall-clock time of a moment, "HH:MM". */
export function zonedTime(at: Date, tz = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}

/** Today in the academy's zone, "YYYY-MM-DD". */
export const todayIso = (tz = DEFAULT_TZ) => zonedIsoDate(new Date(), tz);

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** "Sat 5 Dec 2026" for a @db.Date value or "YYYY-MM-DD". */
export function formatDay(d: Date | string, opts: { year?: boolean; weekday?: boolean } = {}): string {
  const date = typeof d === "string" ? dateOnly(d) : d;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(opts.year !== false && { year: "numeric" }),
    ...(opts.weekday !== false && { weekday: "short" }),
  }).format(date);
}

/** "10:00 am" from "10:00" or a moment. */
export function formatTime(t: string | Date, tz = DEFAULT_TZ): string {
  const hhmm = typeof t === "string" ? t : zonedTime(t, tz);
  const [h, m] = hhmm.split(":").map(Number);
  const ampm = h < 12 ? "am" : "pm";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${ampm}`;
}
