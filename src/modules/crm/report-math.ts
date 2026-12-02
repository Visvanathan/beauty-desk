/**
 * Enquiry report maths (docs/modules/03-enquiries-crm.md § 11). Plain functions, unit tested.
 */
import { addDays, isIsoDate, zonedIsoDate, zonedToUtc } from "@/lib/dates";
import { conversionRate } from "./rules";

// ───────────── Date ranges ─────────────

export const RANGE_PRESETS = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  month: "This month",
  last_month: "Last month",
  quarter: "Last 3 months",
  year: "Last 12 months",
  custom: "Custom",
} as const;
export type RangePreset = keyof typeof RANGE_PRESETS;

export type DateRange = { from: Date; to: Date; fromIso: string; toIso: string; preset: RangePreset };

/**
 * A report period as UTC moments: from the start of the first day to the start of the day after
 * the last, in the academy's time zone. Custom ranges need both dates; a reversed range is swapped.
 */
export function reportRange(preset: string, now: Date, tz: string, custom?: { from?: string; to?: string }): DateRange {
  const today = zonedIsoDate(now, tz);
  const monthStart = `${today.slice(0, 8)}01`;
  let p = (preset in RANGE_PRESETS ? preset : "30d") as RangePreset;
  let fromIso: string;
  let toIso = today;
  if (p === "custom" && custom?.from && custom?.to && isIsoDate(custom.from) && isIsoDate(custom.to)) {
    [fromIso, toIso] = custom.from <= custom.to ? [custom.from, custom.to] : [custom.to, custom.from];
  } else {
    if (p === "custom") p = "30d";
    if (p === "7d") fromIso = addDays(today, -6);
    else if (p === "month") fromIso = monthStart;
    else if (p === "last_month") {
      toIso = addDays(monthStart, -1);
      fromIso = `${toIso.slice(0, 8)}01`;
    } else if (p === "quarter") fromIso = addDays(today, -89);
    else if (p === "year") fromIso = addDays(today, -364);
    else fromIso = addDays(today, -29);
  }
  return { from: zonedToUtc(fromIso, "00:00", tz), to: zonedToUtc(addDays(toIso, 1), "00:00", tz), fromIso, toIso, preset: p };
}

/** Day keys from the first to the last day of the range, for the trend chart. Weeks when the range is long. */
export function trendBuckets(range: Pick<DateRange, "fromIso" | "toIso">): { key: string; label: string; days: string[] }[] {
  const days: string[] = [];
  for (let d = range.fromIso; d <= range.toIso && days.length < 400; d = addDays(d, 1)) days.push(d);
  const label = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  if (days.length <= 31) return days.map((d) => ({ key: d, label: label(d), days: [d] }));
  const weeks: { key: string; label: string; days: string[] }[] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push({ key: days[i], label: label(days[i]), days: days.slice(i, i + 7) });
  return weeks;
}

// ───────────── Funnel ─────────────

export type FunnelStage = { id: number; name: string; sortOrder: number; isWon: boolean; isLost: boolean };

/**
 * How far a lead got, as a step number: open stages are steps 0…n-1 in board order, won is step n.
 * A lost lead counts as far as the stage it was lost from (or step 0 when that isn't known).
 */
export function reachedStep(stages: FunnelStage[], lead: { stageId: number; lostFromStageId?: number | null }): number {
  const open = stages.filter((s) => !s.isWon && !s.isLost).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const current = stages.find((s) => s.id === lead.stageId);
  if (!current) return 0;
  if (current.isWon) return open.length;
  const at = current.isLost ? lead.lostFromStageId : current.id;
  return Math.max(0, open.findIndex((s) => s.id === at));
}

/**
 * The funnel: for each open stage and the won stage, how many leads reached at least that far,
 * as a count and as a percent of all leads in the period.
 */
export function funnel(stages: FunnelStage[], steps: number[]): { id: number; name: string; reached: number; percent: number; isWon: boolean }[] {
  const open = stages.filter((s) => !s.isWon && !s.isLost).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const won = stages.find((s) => s.isWon);
  const list = [...open, ...(won ? [won] : [])];
  return list.map((s, i) => {
    const reached = steps.filter((n) => n >= i).length;
    return { id: s.id, name: s.name, reached, percent: conversionRate(reached, steps.length), isWon: s.isWon };
  });
}

// ───────────── Tables ─────────────

export type BreakdownRow = { key: string; label: string; leads: number; won: number; lost: number; rate: number };

/**
 * Leads grouped by one key (source, counsellor, course, poster…) with won, lost and conversion
 * rate, biggest first. A lead with several keys (several courses) counts once under each.
 */
export function breakdown<T>(items: T[], keysOf: (item: T) => { key: string; label: string }[], outcome: (item: T) => "won" | "lost" | "open"): BreakdownRow[] {
  const rows = new Map<string, BreakdownRow>();
  for (const item of items) {
    const o = outcome(item);
    for (const { key, label } of keysOf(item)) {
      const row = rows.get(key) ?? { key, label, leads: 0, won: 0, lost: 0, rate: 0 };
      row.leads++;
      if (o === "won") row.won++;
      if (o === "lost") row.lost++;
      rows.set(key, row);
    }
  }
  return [...rows.values()].map((r) => ({ ...r, rate: conversionRate(r.won, r.leads) })).sort((a, b) => b.leads - a.leads || a.label.localeCompare(b.label));
}

/** Middle value (0 for none), for response times. */
export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** 45 → "45 min", 200 → "3 h 20 min", 3000 → "2 d 2 h". */
export function formatMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
  const h = Math.round((m % 1440) / 60);
  return `${Math.floor(m / 1440)} d${h ? ` ${h} h` : ""}`;
}
