/**
 * Founder dashboard and report maths (docs/modules/05-founder-dashboard.md § 12 Definitions).
 * Plain functions with no database, unit tested in tests/unit/insights.test.ts.
 */
import { addDays, isIsoDate, zonedIsoDate, zonedToUtc } from "@/lib/dates";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ───────────── Periods ─────────────

export const PERIODS = {
  today: "Today",
  week: "This week",
  month: "This month",
  last_month: "Last month",
  fy: "This financial year",
  custom: "Custom",
} as const;
export type PeriodKey = keyof typeof PERIODS;

export type Period = {
  key: PeriodKey;
  fromIso: string;
  toIso: string;
  /** UTC moments: the start of the first day and the start of the day after the last, in the academy's time zone */
  from: Date;
  to: Date;
};

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const lastDayOfMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
/** "2026-03" + 1 → "2026-04"; works across years both ways. */
export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
/** Same day number in another month, clamped to its last day (31 Mar → 28/29 Feb). */
function sameDayIn(ym: string, day: number): string {
  return `${ym}-${String(Math.min(day, lastDayOfMonth(ym))).padStart(2, "0")}`;
}

/** First day of the Indian financial year (1 April) that the day falls in. */
export function fyStart(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return `${m >= 4 ? y : y - 1}-04-01`;
}

function toPeriod(key: PeriodKey, fromIso: string, toIso: string, tz: string): Period {
  return { key, fromIso, toIso, from: zonedToUtc(fromIso, "00:00", tz), to: zonedToUtc(addDays(toIso, 1), "00:00", tz) };
}

/** The chosen period. Weeks start on Monday. A custom range needs both dates; reversed dates are swapped. */
export function periodRange(key: string, now: Date, tz: string, custom?: { from?: string | null; to?: string | null }): Period {
  const today = zonedIsoDate(now, tz);
  let k = (key in PERIODS ? key : "month") as PeriodKey;
  if (k === "custom") {
    const a = custom?.from ?? "";
    const b = custom?.to ?? "";
    if (isIsoDate(a) && isIsoDate(b)) return a <= b ? toPeriod(k, a, b, tz) : toPeriod(k, b, a, tz);
    k = "month";
  }
  if (k === "today") return toPeriod(k, today, today, tz);
  if (k === "week") {
    const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
    return toPeriod(k, addDays(today, -dow), today, tz);
  }
  if (k === "last_month") {
    const ym = addMonths(today.slice(0, 7), -1);
    return toPeriod(k, `${ym}-01`, sameDayIn(ym, 31), tz);
  }
  if (k === "fy") return toPeriod(k, fyStart(today), today, tz);
  return toPeriod("month", `${today.slice(0, 7)}-01`, today, tz);
}

/**
 * The period to compare with: the same stretch one step back. This month to date → last month to
 * the same day; last month → the month before; this financial year to date → last year to the same
 * date; today → yesterday; this week → last week to the same weekday; custom → as many days just before.
 */
export function previousPeriod(p: Period, tz: string): Period {
  const shiftMonths = (n: number) => {
    const from = sameDayIn(addMonths(p.fromIso.slice(0, 7), -n), Number(p.fromIso.slice(8)));
    const to = sameDayIn(addMonths(p.toIso.slice(0, 7), -n), Number(p.toIso.slice(8)));
    return toPeriod(p.key, from, to, tz);
  };
  if (p.key === "month") return shiftMonths(1);
  if (p.key === "last_month") {
    const ym = addMonths(p.fromIso.slice(0, 7), -1);
    return toPeriod(p.key, `${ym}-01`, sameDayIn(ym, 31), tz);
  }
  if (p.key === "fy") return shiftMonths(12);
  const len = daysBetween(p.fromIso, p.toIso) + 1;
  return toPeriod(p.key, addDays(p.fromIso, -len), addDays(p.fromIso, -1), tz);
}

/** Months (YYYY-MM) from the first to the last day of a period, for month-by-month tables. */
export function monthsIn(fromIso: string, toIso: string): string[] {
  const out: string[] = [];
  for (let m = fromIso.slice(0, 7); m <= toIso.slice(0, 7) && out.length < 60; m = addMonths(m, 1)) out.push(m);
  return out;
}

/** "2026-04" → "Apr 2026" */
export function monthLabel(ym: string): string {
  return new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** Chart buckets for a period: days up to 31 days, weeks up to ~4 months, then months. */
export function chartBuckets(fromIso: string, toIso: string): { key: string; label: string; from: string; to: string }[] {
  const len = daysBetween(fromIso, toIso) + 1;
  const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  if (len <= 31) return Array.from({ length: len }, (_, i) => addDays(fromIso, i)).map((d) => ({ key: d, label: dayLabel(d), from: d, to: d }));
  if (len <= 124) {
    const out = [];
    for (let d = fromIso; d <= toIso; d = addDays(d, 7)) {
      const end = addDays(d, 6) < toIso ? addDays(d, 6) : toIso;
      out.push({ key: d, label: dayLabel(d), from: d, to: end });
    }
    return out;
  }
  return monthsIn(fromIso, toIso).map((m) => ({
    key: m,
    label: monthLabel(m),
    from: m === fromIso.slice(0, 7) ? fromIso : `${m}-01`,
    to: m === toIso.slice(0, 7) ? toIso : sameDayIn(m, 31),
  }));
}

/** Which bucket a day falls in (index), or -1. Buckets are in order and do not overlap. */
export function bucketIndex(buckets: { from: string; to: string }[], iso: string): number {
  return buckets.findIndex((b) => iso >= b.from && iso <= b.to);
}

// ───────────── Numbers ─────────────

/** Change against the previous period, in %; null when there was nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

/** a ÷ b as a whole percent (0 when b is 0). */
export const percentOf = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export type MoneyIn = { amount: number; voided?: boolean };

/** Collected = payments received minus refunds paid; voided receipts never count. */
export function collected(payments: MoneyIn[], refunds: number[]): number {
  const got = payments.filter((p) => !p.voided).reduce((s, p) => s + p.amount, 0);
  return round2(got - refunds.reduce((s, r) => s + r, 0));
}

/** What a parlour bill brought in: its total less the part paid with a gift voucher (the voucher was counted when it was sold). */
export const billTakings = (b: { total: number; voucherUsed: number }) => round2(b.total - b.voucherUsed);

/** Profit (cash basis) = collected − expenses paid. */
export const profit = (collectedTotal: number, expensesTotal: number) => round2(collectedTotal - expensesTotal);

// ───────────── Pending fees ─────────────

export const AGEING_BUCKETS = ["0–30 days", "31–60 days", "61–90 days", "90+ days"] as const;

/** Ageing bucket (index into AGEING_BUCKETS) of an overdue amount by days past its due date. 0 days overdue is "0–30". */
export function ageingIndex(days: number): number {
  if (days <= 30) return 0;
  if (days <= 60) return 1;
  if (days <= 90) return 2;
  return 3;
}

/** Sums of overdue balances by ageing bucket. */
export function ageingTotals(items: { balance: number; days: number }[]): number[] {
  const out = [0, 0, 0, 0];
  for (const i of items) out[ageingIndex(i.days)] = round2(out[ageingIndex(i.days)] + i.balance);
  return out;
}

// ───────────── Trainer payouts ─────────────

export type PayType = "SALARY" | "PER_SESSION" | "PER_HOUR" | "PER_BATCH" | "PERCENT";
export type TrainerMonth = { sessions: number; hours: number; batches: number; fees: number };

/**
 * A trainer's pay for a month from their pay type:
 * salary = the rate; per class = rate × classes held; per hour = rate × hours held;
 * per batch = rate × their batches that ended in the month; % = rate % of fees collected
 * that month from students in the batches they lead.
 */
export function trainerPay(type: PayType, rate: number, m: TrainerMonth): { quantity: number; amount: number } {
  switch (type) {
    case "SALARY":
      return { quantity: 1, amount: round2(rate) };
    case "PER_SESSION":
      return { quantity: m.sessions, amount: round2(rate * m.sessions) };
    case "PER_HOUR":
      return { quantity: round2(m.hours), amount: round2(rate * m.hours) };
    case "PER_BATCH":
      return { quantity: m.batches, amount: round2(rate * m.batches) };
    case "PERCENT":
      return { quantity: round2(m.fees), amount: round2((m.fees * rate) / 100) };
  }
}

// ───────────── Recurring expenses ─────────────

/**
 * The months a recurring expense should have an entry for by today: each month from its first
 * month whose day has come, at most the last 12, less the months it already has. Run whenever
 * the Expenses page opens, so no scheduled task is needed and nothing is made twice.
 */
export function recurringMonthsDue(r: { startMonth: string; dayOfMonth: number }, today: string, existing: string[]): string[] {
  const thisMonth = today.slice(0, 7);
  const last = Number(today.slice(8)) >= r.dayOfMonth ? thisMonth : addMonths(thisMonth, -1);
  const earliest = addMonths(thisMonth, -11);
  const first = r.startMonth > earliest ? r.startMonth : earliest;
  const have = new Set(existing);
  const out: string[] = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) if (!have.has(m)) out.push(m);
  return out;
}

/** The date of a recurring entry in its month (the day is 1–28, so it always exists). */
export const recurringDate = (month: string, day: number) => `${month}-${String(Math.min(Math.max(day, 1), 28)).padStart(2, "0")}`;

// ───────────── Course margin ─────────────

export type CostTrainer = { id: number; payType: PayType; rate: number };
export type CostInput = {
  trainers: CostTrainer[];
  /** classes held in the period: who taught, for which course, how long, in which month (YYYY-MM) */
  sessions: { trainerId: number; courseId: number; hours: number; month: string }[];
  /** batches that ended in the period, with their lead trainers */
  batchesEnded: { trainerId: number; courseId: number }[];
  /** fees collected in the period from students in the batches each trainer leads */
  fees: { trainerId: number; courseId: number; amount: number }[];
};

/**
 * Direct cost (trainer pay) per course for a period, by each trainer's pay rule: per class and per
 * hour follow the classes held; each month's salary is shared over courses by the hours taught that
 * month; per batch counts batches ended; % of fees follows the fees collected. A month with no classes adds nothing.
 */
export function courseCosts(input: CostInput): Map<number, number> {
  const out = new Map<number, number>();
  const add = (courseId: number, amount: number) => out.set(courseId, round2((out.get(courseId) ?? 0) + amount));
  const hoursOf = new Map<string, number>();
  const key = (s: { trainerId: number; month: string }) => `${s.trainerId}:${s.month}`;
  for (const s of input.sessions) hoursOf.set(key(s), (hoursOf.get(key(s)) ?? 0) + s.hours);
  const byId = new Map(input.trainers.map((t) => [t.id, t]));
  for (const s of input.sessions) {
    const t = byId.get(s.trainerId);
    if (!t) continue;
    if (t.payType === "PER_SESSION") add(s.courseId, t.rate);
    else if (t.payType === "PER_HOUR") add(s.courseId, t.rate * s.hours);
    else if (t.payType === "SALARY") {
      const total = hoursOf.get(key(s)) ?? 0;
      if (total > 0) add(s.courseId, (t.rate * s.hours) / total);
    }
  }
  for (const b of input.batchesEnded) {
    const t = byId.get(b.trainerId);
    if (t?.payType === "PER_BATCH") add(b.courseId, t.rate);
  }
  for (const f of input.fees) {
    const t = byId.get(f.trainerId);
    if (t?.payType === "PERCENT") add(f.courseId, (f.amount * t.rate) / 100);
  }
  return out;
}

/** Margin and margin % (0% when there was no revenue). */
export function margin(revenue: number, cost: number): { margin: number; percent: number } {
  const m = round2(revenue - cost);
  return { margin: m, percent: revenue > 0 ? Math.round((m / revenue) * 100) : 0 };
}
