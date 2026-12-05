/** The website booking calendar's days and times. Pure, so the form and the save action agree. */

export type BookingCalendar = {
  /** the salon's today and time now, "YYYY-MM-DD" / "HH:MM" */
  today: string;
  now: string;
  /** first and last start time, "HH:MM" */
  open: string;
  last: string;
  /** minutes between times */
  step: number;
  /** weekdays closed, 0 = Sunday */
  closed: number[];
  daysAhead: number;
};

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Start times on a day; today's past times (and the next half hour) are left out. */
export function slotsFor(day: string, c: BookingCalendar): string[] {
  const out: string[] = [];
  const step = Math.max(5, c.step);
  const from = day === c.today ? toMin(c.now) + 30 : -1;
  for (let m = toMin(c.open); m <= toMin(c.last); m += step) if (m >= from) out.push(toTime(m));
  return out;
}

/** Can a client pick this day? Not past, not too far ahead, not a closed weekday, and some time left. */
export function dayOpen(day: string, c: BookingCalendar): boolean {
  if (day < c.today || day > shift(c.today, c.daysAhead)) return false;
  if (c.closed.includes(new Date(`${day}T00:00:00Z`).getUTCDay())) return false;
  return slotsFor(day, c).length > 0;
}

export const lastBookableDay = (c: BookingCalendar) => shift(c.today, c.daysAhead);
