/**
 * Enquiry business rules (docs/modules/03-enquiries-crm.md § 13). Plain functions with no database,
 * so the unit tests can cover them: phone keys, duplicates, round robin, stage rules, follow-ups.
 */
import { addDays, formatDay, formatTime, zonedIsoDate, zonedToUtc } from "@/lib/dates";

// ───────────── Phone ─────────────

/**
 * The phone number as the lead's key: "+91" and ten digits for India, "+<country><number>" otherwise.
 * "98400 12345", "+91-9840012345", "09840012345" and "919840012345" all give "+919840012345".
 * Returns null when it can't be a phone number.
 */
export function normalisePhone(input: string | null | undefined, countryCode = "91"): string | null {
  if (!input) return null;
  const raw = input.trim();
  let digits = raw.replace(/\D/g, "");
  const international = raw.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);

  if (!international) {
    digits = digits.replace(/^0+/, "");
    if (digits.length === 10) digits = countryCode + digits;
  }
  if (digits.startsWith("91")) {
    const local = digits.slice(2);
    return local.length === 10 && /^[2-9]/.test(local) ? `+91${local}` : null;
  }
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

/** "+919840012345" → "98400 12345" for India, the number as stored otherwise. */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `${m[1]} ${m[2]}` : phone;
}

/** Digits for wa.me and tel: links. */
export const phoneDigits = (phone: string) => phone.replace(/\D/g, "");

// ───────────── Stages ─────────────

export type StageRule = { id: number; name: string; isWon: boolean; isLost: boolean; asksVisit: boolean };

export const isOpenStage = (s: Pick<StageRule, "isWon" | "isLost">) => !s.isWon && !s.isLost;

/**
 * Why this stage change isn't allowed, or null when it is.
 * Admitted only via an admission; Lost needs a reason; visit stages need the visit time;
 * an open lead always needs its next follow-up.
 */
export function stageChangeProblem(input: {
  from?: Pick<StageRule, "isWon"> | null;
  to: StageRule;
  byAdmission?: boolean;
  /** the bridal pipeline: Done is set by hand (no parlour bookings yet) */
  wonByHand?: boolean;
  lostReason?: string | null;
  visitAt?: Date | null;
  nextFollowUpAt?: Date | null;
}): string | null {
  const { from, to } = input;
  const allowed = input.byAdmission || input.wonByHand;
  if (to.isWon && !allowed) return `“${to.name}” is set by an admission, not by hand.`;
  if (from?.isWon && !allowed) return "This lead is already admitted.";
  if (to.isLost && !input.lostReason?.trim()) return "Choose why the lead was lost.";
  if (to.asksVisit && !input.visitAt) return "Choose the visit date and time.";
  return followUpProblem(to, input.nextFollowUpAt);
}

/** Every open lead has a next follow-up. */
export function followUpProblem(stage: Pick<StageRule, "isWon" | "isLost">, nextFollowUpAt: Date | null | undefined): string | null {
  return isOpenStage(stage) && !nextFollowUpAt ? "Set the next follow-up date and time." : null;
}

// ───────────── Duplicates ─────────────

type LeadSnapshot = {
  stage: Pick<StageRule, "isWon" | "isLost">;
  email: string | null;
  city: string | null;
  altPhone: string | null;
  branchId: number | null;
  preferredTiming: string | null;
  nextFollowUpAt: Date | null;
  courseIds: number[];
};

type Incoming = {
  phone: string;
  email?: string | null;
  city?: string | null;
  branchId?: number | null;
  preferredTiming?: string | null;
  courseIds?: number[];
};

/**
 * A new enquiry from a phone that already has a lead joins that lead instead of making a new one.
 * Blank fields are filled in, new courses are added, and the follow-up is brought forward to now.
 * A lost lead is reopened at the first stage. An admitted lead is left alone (re-enquiry by a
 * student becomes a new opportunity in Phase 5).
 */
export function planReturn(existing: LeadSnapshot, incoming: Incoming, firstStageId: number, now: Date) {
  if (existing.stage.isWon) return { result: "admitted" as const, data: {}, addCourseIds: [] as number[] };
  const reopen = existing.stage.isLost;
  const data: Record<string, unknown> = {
    ...(!existing.email && incoming.email && { email: incoming.email }),
    ...(!existing.city && incoming.city && { city: incoming.city }),
    ...(!existing.branchId && incoming.branchId && { branchId: incoming.branchId }),
    ...(!existing.preferredTiming && incoming.preferredTiming && { preferredTiming: incoming.preferredTiming }),
    ...((reopen || !existing.nextFollowUpAt || existing.nextFollowUpAt > now) && { nextFollowUpAt: now }),
    ...(reopen && { stageId: firstStageId, stageChangedAt: now, lostReason: null, lostNote: null }),
    lastActivityAt: now,
  };
  const addCourseIds = (incoming.courseIds ?? []).filter((id) => !existing.courseIds.includes(id));
  return { result: reopen ? ("reopened" as const) : ("joined" as const), data, addCourseIds };
}

// ───────────── Assignment ─────────────

export type Counsellor = { id: number; isActive: boolean; leadsPausedUntil: Date | null };

/**
 * Round robin: the next active counsellor after the one who got the last lead, by id.
 * Counsellors who are away (leadsPausedUntil in the future) or inactive are skipped.
 */
export function pickRoundRobin(counsellors: Counsellor[], lastId: number | null, now: Date): number | null {
  const ready = counsellors
    .filter((c) => c.isActive && (!c.leadsPausedUntil || c.leadsPausedUntil <= now))
    .map((c) => c.id)
    .sort((a, b) => a - b);
  if (!ready.length) return null;
  return ready.find((id) => lastId === null || id > lastId) ?? ready[0];
}

// ───────────── Follow-ups ─────────────

export type FollowUpBucket = "overdue" | "today" | "upcoming";

/** Overdue = an earlier day; today = any time today (late when the time has passed); upcoming = later. */
export function followUpBucket(at: Date, now: Date, tz: string): FollowUpBucket {
  const day = zonedIsoDate(at, tz);
  const today = zonedIsoDate(now, tz);
  return day < today ? "overdue" : day === today ? "today" : "upcoming";
}

export const QUICK_PICKS = { later: "In 2 hours", tomorrow: "Tomorrow", "3days": "In 3 days", week: "Next week" } as const;
export type QuickPick = keyof typeof QUICK_PICKS;

/** Quick follow-up times: 2 hours from now, or 10:00 am tomorrow / in 3 days / in a week. */
export function quickPickAt(pick: QuickPick, now: Date, tz: string): Date {
  if (pick === "later") return new Date(now.getTime() + 2 * 3600_000);
  const days = pick === "tomorrow" ? 1 : pick === "3days" ? 3 : 7;
  return zonedToUtc(addDays(zonedIsoDate(now, tz), days), "10:00", tz);
}

/** "Today 4:30 pm", "Tomorrow 10:00 am", "Yesterday 11:00 am", "Sat 5 Dec 10:00 am". */
export function whenLabel(at: Date, now: Date, tz: string): string {
  const day = zonedIsoDate(at, tz);
  const today = zonedIsoDate(now, tz);
  const time = formatTime(at, tz);
  if (day === today) return `Today ${time}`;
  if (day === addDays(today, 1)) return `Tomorrow ${time}`;
  if (day === addDays(today, -1)) return `Yesterday ${time}`;
  return `${formatDay(day, { year: day.slice(0, 4) !== today.slice(0, 4) })} ${time}`;
}

/** No activity for `days` days (0 = never stale). */
export function isStale(lastActivityAt: Date, days: number, now: Date): boolean {
  return days > 0 && now.getTime() - lastActivityAt.getTime() > days * 86_400_000;
}

/** Not contacted yet and older than the first-response time (0 = off). */
export function isResponseLate(lead: { createdAt: Date; firstContactedAt: Date | null }, minutes: number, now: Date): boolean {
  return minutes > 0 && !lead.firstContactedAt && now.getTime() - lead.createdAt.getTime() > minutes * 60_000;
}

// ───────────── Settings helpers ─────────────

/** Lost reasons from the settings text, one per line, without blanks or repeats. */
export function parseLines(text: string | null | undefined): string[] {
  return [...new Set((text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean))];
}

/** Conversion rate in whole percent, 0 when there are no leads. */
export function conversionRate(won: number, total: number): number {
  return total > 0 ? Math.round((won / total) * 1000) / 10 : 0;
}
