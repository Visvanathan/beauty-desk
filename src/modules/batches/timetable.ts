/**
 * Timetable rules as plain functions (no database), so they can be unit tested.
 * docs/modules/01-academy-management.md § 4.
 */
import { addDays, minutesOf, weekdayOf } from "@/lib/dates";

export type Slot = { id: number; weekday: number; startTime: string; endTime: string };
export type PlannedClass = { slotId: number; date: string; startTime: string; endTime: string };

/** Safety limit so a batch with no end date and no hours can't make classes forever. */
export const MAX_SESSIONS = 400;
/** Without an end date or course hours, classes are planned this far ahead. */
export const DEFAULT_HORIZON_DAYS = 90;

/** Problems with a set of weekly class times, or [] when fine. */
export function slotProblems(slots: Omit<Slot, "id">[]): string[] {
  const problems: string[] = [];
  if (!slots.length) problems.push("Add at least one class time.");
  slots.forEach((s, i) => {
    if (minutesOf(s.endTime) <= minutesOf(s.startTime)) problems.push(`Class time ${i + 1}: the end must be after the start.`);
  });
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i];
      const b = slots[j];
      if (a.weekday === b.weekday && minutesOf(a.startTime) < minutesOf(b.endTime) && minutesOf(b.startTime) < minutesOf(a.endTime)) {
        problems.push(`Class times ${i + 1} and ${j + 1} overlap.`);
      }
    }
  }
  return problems;
}

/**
 * Every class from the weekly timetable, in date order.
 * Stops at the end date; or, without one, once the course hours are covered; or after
 * DEFAULT_HORIZON_DAYS when neither is known. Holidays ("YYYY-MM-DD") are skipped.
 */
export function planClasses({
  startDate,
  endDate,
  slots,
  holidays = new Set<string>(),
  totalHours,
}: {
  startDate: string;
  endDate?: string | null;
  slots: Slot[];
  holidays?: Set<string>;
  totalHours?: number | null;
}): { classes: PlannedClass[]; endDate: string | null } {
  if (!slots.length) return { classes: [], endDate: endDate ?? null };
  const ordered = [...slots].sort((a, b) => a.weekday - b.weekday || minutesOf(a.startTime) - minutesOf(b.startTime));
  const limit = endDate ?? (totalHours ? null : addDays(startDate, DEFAULT_HORIZON_DAYS));
  const classes: PlannedClass[] = [];
  let minutes = 0;

  for (let day = startDate; classes.length < MAX_SESSIONS; day = addDays(day, 1)) {
    if (limit && day > limit) break;
    if (!limit && totalHours && minutes >= totalHours * 60) break;
    if (holidays.has(day)) continue;
    const weekday = weekdayOf(day);
    for (const s of ordered) {
      if (s.weekday !== weekday) continue;
      classes.push({ slotId: s.id, date: day, startTime: s.startTime, endTime: s.endTime });
      minutes += minutesOf(s.endTime) - minutesOf(s.startTime);
      if (!limit && totalHours && minutes >= totalHours * 60) break;
    }
  }

  return { classes, endDate: endDate ?? classes.at(-1)?.date ?? null };
}

/** Do two time ranges overlap? (Touching ends, 10–12 and 12–2, don't.) */
export function overlaps(a: { startAt: Date; endAt: Date }, b: { startAt: Date; endAt: Date }): boolean {
  return a.startAt < b.endAt && b.startAt < a.endAt;
}

/** Suggested batch name: "Bridal Makeup · Jan 2027 · Weekend". */
export function suggestBatchName(courseName: string, startDate: string, weekdays: number[]): string {
  const month = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${startDate}T00:00:00Z`));
  const days = new Set(weekdays);
  const pattern =
    days.size && [...days].every((d) => d === 0 || d === 6) ? "Weekend" : days.size && [...days].every((d) => d >= 1 && d <= 5) ? "Weekday" : days.size ? "Mixed days" : "";
  return [courseName, month, pattern].filter(Boolean).join(" · ");
}
