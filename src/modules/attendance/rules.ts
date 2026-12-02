/**
 * Attendance business rules as plain functions (docs/modules/01-academy-management.md § 7).
 * No database here, so Vitest can test them: tests/unit/attendance.test.ts.
 */
import type { BadgeTone } from "@/components/ui";

export type MarkStatus = "PRESENT" | "LATE" | "ABSENT" | "LEAVE" | "EXCUSED";
export type MarkMethod = "MANUAL" | "ONLINE_LIVE" | "AUTO";

export const MARK_STATUS: Record<MarkStatus, { label: string; short: string; tone: BadgeTone }> = {
  PRESENT: { label: "Present", short: "P", tone: "green" },
  LATE: { label: "Late", short: "L", tone: "amber" },
  ABSENT: { label: "Absent", short: "A", tone: "red" },
  LEAVE: { label: "Leave", short: "LV", tone: "blue" },
  EXCUSED: { label: "Excused", short: "E", tone: "gray" },
};

export const MARK_METHOD: Record<MarkMethod, string> = {
  MANUAL: "Register",
  ONLINE_LIVE: "Joined online",
  AUTO: "When closed",
};

export const isMarkStatus = (v: unknown): v is MarkStatus => typeof v === "string" && v in MARK_STATUS;

// ───────────── Register ─────────────

export type RegisterConfig = { autoOpen: boolean; openBeforeMinutes: number; autoCloseMinutes: number };
export type RegisterState = "cancelled" | "not_open" | "open" | "closed";

type SessionTimes = { status: string; startAt: Date; endAt: Date; registerOpenedAt: Date | null; registerClosedAt: Date | null };

/**
 * Is the register taking marks? Opened by the trainer (any time on the day), or by itself from
 * `openBeforeMinutes` before the start when auto-open is on, until it is closed. With auto-open the
 * register stops taking marks once the auto-close time has passed, even if the schedule hasn't run.
 */
export function registerState(s: SessionTimes, cfg: RegisterConfig, now: Date): RegisterState {
  if (s.status === "CANCELLED") return "cancelled";
  if (s.registerClosedAt) return "closed";
  if (s.registerOpenedAt) return "open";
  if (cfg.autoOpen) {
    const from = s.startAt.getTime() - cfg.openBeforeMinutes * 60_000;
    const until = s.endAt.getTime() + cfg.autoCloseMinutes * 60_000;
    if (now.getTime() >= from && now.getTime() <= until) return "open";
  }
  return "not_open";
}

/** Should the schedule close this register now? Open (or auto-open) registers close `autoCloseMinutes` after the end. */
export function closeDue(s: SessionTimes, cfg: RegisterConfig, now: Date): boolean {
  if (s.status === "CANCELLED" || s.registerClosedAt) return false;
  if (!s.registerOpenedAt && !cfg.autoOpen) return false;
  return now.getTime() >= s.endAt.getTime() + cfg.autoCloseMinutes * 60_000;
}

/** Is the class running now: from `openBeforeMinutes` before the start until the end. */
export function inClassWindow(s: { startAt: Date; endAt: Date }, openBeforeMinutes: number, now: Date): boolean {
  return now.getTime() >= s.startAt.getTime() - openBeforeMinutes * 60_000 && now.getTime() <= s.endAt.getTime();
}

/** Present, or late when marked more than `graceMinutes` after the start. */
export function arrivalStatus(at: Date, startAt: Date, graceMinutes: number): "PRESENT" | "LATE" {
  return at.getTime() > startAt.getTime() + graceMinutes * 60_000 ? "LATE" : "PRESENT";
}

/**
 * Marks to write when a register closes: everyone enrolled who has no mark yet is absent, or on
 * leave when an approved leave covers the day.
 */
export function closingMarks(enrolmentIds: number[], marked: Set<number>, onLeave: Set<number>): { enrolmentId: number; status: "ABSENT" | "LEAVE" }[] {
  return enrolmentIds.filter((id) => !marked.has(id)).map((id) => ({ enrolmentId: id, status: onLeave.has(id) ? "LEAVE" : "ABSENT" }));
}

/** Changing a mark: open registers are free to change; closed ones need `attendance.delete` (override) and a reason. */
export function changeProblem(input: { state: RegisterState; canOverride: boolean; reason: string | null }): string | null {
  if (input.state === "cancelled") return "This class was cancelled.";
  if (input.state !== "closed") return null;
  if (!input.canOverride) return "This register is closed. Ask someone who can change closed registers.";
  if (!input.reason || input.reason.trim().length < 3) return "Give a reason for changing a closed register.";
  return null;
}

// ───────────── Attendance % ─────────────

export type MarkRow = { status: MarkStatus; sessionStatus: string; sessionDate: string };

export type AttendanceSummary = {
  present: number;
  late: number;
  absent: number;
  leave: number;
  excused: number;
  /** classes that count towards the % */
  counted: number;
  /** null when no class has counted yet */
  percent: number | null;
};

/**
 * Attendance % = (present + late) ÷ (classes held since the student joined − excused). Every closed
 * register writes a mark for each enrolled student, so marks are the classes held. Cancelled classes
 * and marks from before `joinedOn` (e.g. a batch transfer's old batch) are left out. Leave counts as
 * absent unless `leaveExcused`.
 */
export function attendanceSummary(marks: MarkRow[], opts: { leaveExcused: boolean; joinedOn?: string | null }): AttendanceSummary {
  const s = { present: 0, late: 0, absent: 0, leave: 0, excused: 0 };
  for (const m of marks) {
    if (m.sessionStatus === "CANCELLED") continue;
    if (opts.joinedOn && m.sessionDate < opts.joinedOn) continue;
    if (m.status === "PRESENT") s.present++;
    else if (m.status === "LATE") s.late++;
    else if (m.status === "ABSENT") s.absent++;
    else if (m.status === "LEAVE") s.leave++;
    else s.excused++;
  }
  const counted = s.present + s.late + s.absent + (opts.leaveExcused ? 0 : s.leave);
  return { ...s, counted, percent: counted ? Math.round(((s.present + s.late) / counted) * 1000) / 10 : null };
}

/** Is this % low? No classes counted yet is never low. */
export const isLow = (percent: number | null, threshold: number) => percent !== null && threshold > 0 && percent < threshold;

/**
 * Absences in a row, newest first. Leave and excused marks are skipped (they neither break nor add
 * to the run); present or late ends it.
 */
export function absentStreak(newestFirst: MarkStatus[]): number {
  let n = 0;
  for (const s of newestFirst) {
    if (s === "ABSENT") n++;
    else if (s === "PRESENT" || s === "LATE") break;
  }
  return n;
}

// ───────────── Leave ─────────────

export const LEAVE_RULES = { maxDays: 60, backDays: 7 } as const;

/** What's wrong with a leave request, or null. Dates are "YYYY-MM-DD"; a sick note may come up to 7 days late. */
export function leaveProblem(input: { from: string; to: string; today: string; reason: string }): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.from) || !/^\d{4}-\d{2}-\d{2}$/.test(input.to)) return "Choose the dates.";
  if (input.to < input.from) return "The last day is before the first day.";
  const days = (Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > LEAVE_RULES.maxDays) return `Leave can be at most ${LEAVE_RULES.maxDays} days. Ask the desk about a hold instead.`;
  const earliest = new Date(Date.parse(`${input.today}T00:00:00Z`) - LEAVE_RULES.backDays * 86_400_000).toISOString().slice(0, 10);
  if (input.from < earliest) return `Leave can start at most ${LEAVE_RULES.backDays} days ago.`;
  if (input.reason.trim().length < 3) return "Write the reason.";
  return null;
}

/** Does this leave cover the class? `enrolmentId` null = all the student's courses. */
export function leaveCovers(leave: { from: string; to: string; enrolmentId: number | null; status: string }, day: string, enrolmentId: number): boolean {
  return leave.status === "APPROVED" && day >= leave.from && day <= leave.to && (leave.enrolmentId === null || leave.enrolmentId === enrolmentId);
}

/** Smoothly roll a class into a "closed" state when the schedule runs. */
export const leaveConverts = (status: MarkStatus) => status === "ABSENT";
