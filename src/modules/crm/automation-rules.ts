/**
 * Rules for the enquiry automations (docs/modules/03-enquiries-crm.md § 9). Plain functions, unit tested.
 * Every automation is optional and off until switched on in Settings → Enquiries.
 */
import { addDays, zonedIsoDate, zonedTime } from "@/lib/dates";

type Outcome = "CONNECTED" | "NO_ANSWER" | "BUSY" | "SWITCHED_OFF" | "WRONG_NUMBER";

/**
 * Calls in a row that didn't reach the person (no answer, busy, switched off), newest first.
 * A connected call or a wrong number ends the run.
 */
export function unreachedStreak(callsNewestFirst: { outcome: Outcome | null }[]): number {
  let n = 0;
  for (const c of callsNewestFirst) {
    if (c.outcome === "NO_ANSWER" || c.outcome === "BUSY" || c.outcome === "SWITCHED_OFF") n++;
    else break;
  }
  return n;
}

/** The "we tried calling you" message goes once per run of missed calls: when the run reaches the limit. */
export const sendsMissedCallMessage = (streak: number, limit: number) => limit > 0 && streak === limit;

/** Visit reminders go the day before the visit, from the given hour in the academy's time zone. */
export function visitReminderDue(visitAt: Date, now: Date, tz: string, fromHour = 9): boolean {
  const tomorrow = addDays(zonedIsoDate(now, tz), 1);
  return zonedIsoDate(visitAt, tz) === tomorrow && Number(zonedTime(now, tz).slice(0, 2)) >= fromHour;
}

/** Has the hour of the morning digest come today (academy time)? */
export const hourReached = (now: Date, tz: string, hour: number) => Number(zonedTime(now, tz).slice(0, 2)) >= hour;

export const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || "there";

/** Fill {name}, {academy}, {course}… in a saved text. Unknown words are left as they are. */
export function fillVars(text: string, vars: Record<string, string | null | undefined>): string {
  return text.replace(/\{(\w+)\}/g, (all, key: string) => (vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : all));
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/**
 * The course menu sent as a WhatsApp list message. WhatsApp allows 10 rows, 24-character titles and
 * 72-character descriptions; with more than 10 courses the last row is "Something else".
 */
export function courseMenu(courses: { id: number; name: string; summary?: string | null }[], body: string, academy: string) {
  const rows = courses.length > 10 ? [...courses.slice(0, 9).map(row), other()] : courses.map(row);
  return {
    type: "list" as const,
    header: { type: "text" as const, text: clip(academy, 60) },
    body: { text: clip(body, 1024) },
    footer: { text: "A counsellor will call you" },
    action: { button: "See courses", sections: [{ title: "Courses", rows: rows.length ? rows : [other()] }] },
  };
  function row(c: { id: number; name: string; summary?: string | null }) {
    return { id: `course:${c.id}`, title: clip(c.name, 24), ...(c.summary ? { description: clip(c.summary, 72) } : {}) };
  }
  function other() {
    return { id: "course:other", title: "Something else", description: "Tell us what you'd like to learn" };
  }
}

/** "course:12" from a list reply → 12; "course:other" or anything else → null. */
export function courseFromReply(id: string | null | undefined): number | null {
  const m = /^course:(\d+)$/.exec(id ?? "");
  return m ? Number(m[1]) : null;
}

/** Template variables, in the order the template's {{1}}, {{2}}… expect them (shown in Settings). */
export const TEMPLATE_PARAMS = {
  form_thanks: ["first name", "course (or “our courses”)", "academy name"],
  visit_reminder: ["first name", "visit day and time", "branch address"],
  no_answer: ["first name", "counsellor's first name", "academy name"],
  otp: ["the code"],
} as const;
