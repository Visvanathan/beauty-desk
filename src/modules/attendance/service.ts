import "server-only";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { hashToken, newToken } from "@/lib/auth/tokens";
import { formatDay, isoDate, zonedIsoDate, zonedTime } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import type { Settings } from "@/modules/settings/defaults";
import { audit } from "@/modules/audit/log";
import { notify } from "@/modules/crm/service";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import {
  absentStreak,
  arrivalStatus,
  attendanceSummary,
  closeDue,
  closingMarks,
  inClassWindow,
  isLow,
  leaveCovers,
  registerState,
  type AttendanceSummary,
  type MarkMethod,
  type MarkStatus,
  type RegisterConfig,
} from "./rules";

export class AttendanceError extends Error {}

export const registerConfig = (s: Settings): RegisterConfig => ({
  autoOpen: !!s.attendance_auto_open,
  openBeforeMinutes: Math.max(0, Number(s.attendance_open_before_minutes) || 0),
  autoCloseMinutes: Math.max(0, Number(s.attendance_auto_close_minutes) || 0),
});

export const graceMinutes = (s: Settings) => Math.max(0, Number(s.attendance_grace_minutes) || 0);

const ACTIVE = ["ACTIVE"] as const;

/** Enrolments expected in this class: active in the batch, and started by the class day. */
export async function expectedEnrolments(session: { batchId: number; date: Date }) {
  return db.enrolment.findMany({
    where: { batchId: session.batchId, status: { in: [...ACTIVE] }, OR: [{ startDate: null }, { startDate: { lte: session.date } }] },
    orderBy: { student: { name: "asc" } },
    select: { id: true, studentId: true, student: { select: { id: true, name: true, admissionNo: true, photo: true, phone: true } } },
  });
}

/** Approved leave on this day, as the set of enrolment ids it covers among `enrolments`. */
export async function onLeave(day: string, enrolments: { id: number; studentId: number }[]): Promise<Set<number>> {
  if (!enrolments.length) return new Set();
  const d = new Date(`${day}T00:00:00Z`);
  const leaves = await db.leaveRequest.findMany({
    where: { status: "APPROVED", studentId: { in: [...new Set(enrolments.map((e) => e.studentId))] }, fromDate: { lte: d }, toDate: { gte: d } },
    select: { studentId: true, enrolmentId: true, fromDate: true, toDate: true, status: true },
  });
  const out = new Set<number>();
  for (const e of enrolments) {
    if (leaves.some((l) => l.studentId === e.studentId && leaveCovers({ from: isoDate(l.fromDate), to: isoDate(l.toDate), enrolmentId: l.enrolmentId, status: l.status }, day, e.id))) out.add(e.id);
  }
  return out;
}

// ───────────── Register ─────────────

/** Open the register (Start attendance). Returns false when it was already open or closed. */
export async function openRegister(sessionId: number, staffId: number | null): Promise<boolean> {
  const r = await db.classSession.updateMany({
    where: { id: sessionId, status: { not: "CANCELLED" }, registerOpenedAt: null, registerClosedAt: null },
    data: { registerOpenedAt: new Date(), registerOpenedById: staffId },
  });
  if (r.count) await audit({ action: "attendance.opened", staffId, entity: "class_session", entityId: sessionId });
  return r.count > 0;
}

/**
 * Close the register: everyone expected and not marked becomes absent, or leave when approved
 * leave covers the day. Safe to call twice (only the first close writes). Returns the new absent
 * marks so the caller can message them.
 */
export async function closeRegister(sessionId: number, staffId: number | null, tz: string): Promise<{ closed: boolean; absentIds: number[] }> {
  const session = await db.classSession.findUnique({ where: { id: sessionId }, select: { id: true, batchId: true, date: true, startAt: true, status: true } });
  if (!session || session.status === "CANCELLED") return { closed: false, absentIds: [] };
  const now = new Date();
  const won = await db.classSession.updateMany({
    where: { id: sessionId, registerClosedAt: null },
    data: { registerClosedAt: now, registerClosedById: staffId },
  });
  if (!won.count) return { closed: false, absentIds: [] };
  // a register closed without being opened (auto-open, or closed straight away) counts as opened at the start
  await db.classSession.updateMany({ where: { id: sessionId, registerOpenedAt: null }, data: { registerOpenedAt: session.startAt, registerOpenedById: staffId } });

  const day = zonedIsoDate(session.startAt, tz);
  const expected = await expectedEnrolments(session);
  const marked = new Set((await db.attendance.findMany({ where: { classSessionId: sessionId }, select: { enrolmentId: true } })).map((m) => m.enrolmentId));
  const leave = await onLeave(day, expected);
  const toWrite = closingMarks(
    expected.map((e) => e.id),
    marked,
    leave,
  );
  if (toWrite.length) {
    await db.attendance.createMany({
      data: toWrite.map((m) => ({ classSessionId: sessionId, enrolmentId: m.enrolmentId, status: m.status, method: "AUTO" as const, markedAt: now })),
      skipDuplicates: true,
    });
  }
  // the session counts as done once its register is closed after it started
  if (session.status === "SCHEDULED" && session.startAt <= now) await db.classSession.update({ where: { id: sessionId }, data: { status: "DONE" } }).catch(() => {});
  await audit({ action: "attendance.closed", staffId, entity: "class_session", entityId: sessionId, changes: { absent: toWrite.filter((m) => m.status === "ABSENT").length, leave: toWrite.filter((m) => m.status === "LEAVE").length, auto: !staffId } });
  const absentIds = (await db.attendance.findMany({ where: { classSessionId: sessionId, status: "ABSENT", method: "AUTO" }, select: { id: true } })).map((a) => a.id);
  return { closed: true, absentIds };
}

// ───────────── Marks ─────────────

export type NewMark = {
  sessionId: number;
  enrolmentId: number;
  status: MarkStatus;
  method: MarkMethod;
  markedById?: number | null;
  deviceId?: string | null;
  kioskId?: number | null;
  location?: { lat: number; lng: number } | null;
};

/** Write a first mark. Returns "already" when this student, or (for class QR) this phone, already has one in this class. */
export async function createMark(m: NewMark): Promise<{ ok: true; id: number } | { ok: false; reason: "already" | "device_used" }> {
  try {
    const row = await db.attendance.create({
      data: {
        classSessionId: m.sessionId,
        enrolmentId: m.enrolmentId,
        status: m.status,
        method: m.method,
        markedById: m.markedById ?? null,
        deviceId: m.deviceId ?? null,
        kioskId: m.kioskId ?? null,
        lat: m.location?.lat ?? null,
        lng: m.location?.lng ?? null,
      },
    });
    return { ok: true, id: row.id };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") {
      const target = JSON.stringify((e as { meta?: unknown }).meta ?? "");
      return { ok: false, reason: target.includes("deviceId") ? "device_used" : "already" };
    }
    throw e;
  }
}

/** Change or add one mark from the register screen (with a reason when the register is closed). */
export async function setMark(input: { sessionId: number; enrolmentId: number; status: MarkStatus; staffId: number; reason: string | null }): Promise<"created" | "changed" | "same"> {
  const existing = await db.attendance.findUnique({ where: { classSessionId_enrolmentId: { classSessionId: input.sessionId, enrolmentId: input.enrolmentId } } });
  if (!existing) {
    const r = await createMark({ sessionId: input.sessionId, enrolmentId: input.enrolmentId, status: input.status, method: "MANUAL", markedById: input.staffId });
    if (!r.ok) return setMark(input);
    if (input.reason) await db.attendance.update({ where: { id: r.id }, data: { changedReason: input.reason, changedById: input.staffId, changedAt: new Date() } });
    await audit({ action: "attendance.marked", staffId: input.staffId, entity: "attendance", entityId: r.id, changes: { status: input.status, reason: input.reason } });
    return "created";
  }
  if (existing.status === input.status) return "same";
  await db.attendance.update({ where: { id: existing.id }, data: { status: input.status, changedReason: input.reason, changedById: input.staffId, changedAt: new Date() } });
  await audit({ action: "attendance.changed", staffId: input.staffId, entity: "attendance", entityId: existing.id, changes: { status: [existing.status, input.status], reason: input.reason } });
  return "changed";
}

// ───────────── Cookies: the phone's device id and the kiosk ─────────────

export const DEVICE_COOKIE = "bd_dev";
export const KIOSK_COOKIE = "bd_kiosk";

/** The phone's random device id (docs/QR-LOGIN.md § 8.3, no fingerprinting). Sets it on first use; Server Actions only. */
export async function deviceId(): Promise<string> {
  const jar = await cookies();
  const have = jar.get(DEVICE_COOKIE)?.value;
  if (have && /^[A-Za-z0-9_-]{22}$/.test(have)) return have;
  const id = newToken(16);
  jar.set(DEVICE_COOKIE, id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 730 });
  return id;
}

/** The active kiosk this browser was made into, or null. */
export async function currentKiosk() {
  const token = (await cookies()).get(KIOSK_COOKIE)?.value;
  if (!token) return null;
  const kiosk = await db.kioskDevice.findUnique({ where: { tokenHash: hashToken(token) }, include: { branch: { select: { id: true, name: true, isActive: true } } } });
  if (!kiosk?.isActive || !kiosk.branch.isActive) return null;
  if (!kiosk.lastSeenAt || Date.now() - kiosk.lastSeenAt.getTime() > 60_000) await db.kioskDevice.update({ where: { id: kiosk.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  return kiosk;
}

/** Make this browser a kiosk: a long-lived httpOnly cookie tied to a new KioskDevice row. */
export async function makeKiosk(input: { name: string; branchId: number; modes: string[]; staffId: number }) {
  const token = newToken();
  const kiosk = await db.kioskDevice.create({ data: { name: input.name, branchId: input.branchId, modes: input.modes, tokenHash: hashToken(token), createdById: input.staffId } });
  (await cookies()).set(KIOSK_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 * 3 });
  await audit({ action: "kiosk.created", staffId: input.staffId, entity: "kiosk", entityId: kiosk.id, changes: { name: input.name, branchId: input.branchId, modes: input.modes } });
  return kiosk;
}

// ───────────── Summaries ─────────────

/** Attendance summary per enrolment. */
export async function summaries(enrolmentIds: number[], settings: Settings): Promise<Map<number, AttendanceSummary>> {
  const out = new Map<number, AttendanceSummary>();
  if (!enrolmentIds.length) return out;
  const tz = settings.timezone;
  const rows = await db.attendance.findMany({
    where: { enrolmentId: { in: enrolmentIds } },
    select: { enrolmentId: true, status: true, classSession: { select: { status: true, startAt: true } } },
  });
  const by = new Map<number, typeof rows>();
  for (const r of rows) by.set(r.enrolmentId, [...(by.get(r.enrolmentId) ?? []), r]);
  for (const id of enrolmentIds) {
    out.set(
      id,
      attendanceSummary(
        (by.get(id) ?? []).map((r) => ({ status: r.status, sessionStatus: r.classSession.status, sessionDate: zonedIsoDate(r.classSession.startAt, tz) })),
        { leaveExcused: !!settings.attendance_leave_excused },
      ),
    );
  }
  return out;
}

// ───────────── Leave ─────────────

/** Approve or decline a leave request. Approving turns absent marks on the covered days into leave. */
export async function decideLeave(id: number, approve: boolean, staffId: number, note: string | null, tz: string): Promise<{ ok: boolean; converted: number }> {
  const now = new Date();
  const won = await db.leaveRequest.updateMany({ where: { id, status: "PENDING" }, data: { status: approve ? "APPROVED" : "DECLINED", decidedById: staffId, decidedAt: now, decisionNote: note } });
  if (!won.count) return { ok: false, converted: 0 };
  const leave = await db.leaveRequest.findUniqueOrThrow({ where: { id } });
  let converted = 0;
  if (approve) {
    const from = isoDate(leave.fromDate);
    const to = isoDate(leave.toDate);
    // sessions in the date range (one day either side to allow for the time zone; checked exactly below)
    const marks = await db.attendance.findMany({
      where: {
        status: "ABSENT",
        enrolment: { studentId: leave.studentId, ...(leave.enrolmentId && { id: leave.enrolmentId }) },
        classSession: { date: { gte: new Date(leave.fromDate.getTime() - 86_400_000), lte: new Date(leave.toDate.getTime() + 86_400_000) } },
      },
      select: { id: true, classSession: { select: { startAt: true } } },
    });
    const ids = marks.filter((m) => {
      const d = zonedIsoDate(m.classSession.startAt, tz);
      return d >= from && d <= to;
    }).map((m) => m.id);
    if (ids.length) {
      const r = await db.attendance.updateMany({ where: { id: { in: ids }, status: "ABSENT" }, data: { status: "LEAVE", changedReason: "Leave approved", changedById: staffId, changedAt: now } });
      converted = r.count;
    }
  }
  await audit({ action: approve ? "leave.approved" : "leave.declined", staffId, studentId: null, entity: "leave_request", entityId: id, changes: { note, converted } });
  return { ok: true, converted };
}

// ───────────── Schedule (every 10 minutes, /api/cron/attendance) ─────────────

const firstName = (name: string) => name.split(" ")[0];

/** The student's counsellor: the one on their latest admission. */
async function counsellorOf(studentId: number): Promise<number | null> {
  const a = await db.admission.findFirst({ where: { studentId, counsellorId: { not: null } }, orderBy: { createdAt: "desc" }, select: { counsellorId: true } });
  return a?.counsellorId ?? null;
}

/**
 * Close registers that are due, message the absent, and check each affected student's % and
 * absence run. Safe to call more often or from two servers: closing, messages and alerts each happen once.
 */
export async function runAttendanceSchedule(now = new Date()) {
  const settings = await getSettings();
  const tz = settings.timezone;
  const cfg = registerConfig(settings);
  const out = { closed: 0, absentMessages: 0, lowAlerts: 0, streakTasks: 0 };

  // candidates: not closed, ended in the last 7 days
  const candidates = await db.classSession.findMany({
    where: { status: { not: "CANCELLED" }, registerClosedAt: null, endAt: { lte: now, gte: new Date(now.getTime() - 7 * 86_400_000) } },
    select: { id: true, status: true, startAt: true, endAt: true, registerOpenedAt: true, registerClosedAt: true },
    take: 200,
  });
  const touched = new Set<number>();
  for (const s of candidates) {
    if (!closeDue(s, cfg, now)) continue;
    const r = await closeRegister(s.id, null, tz);
    if (!r.closed) continue;
    out.closed++;
    out.absentMessages += await sendAbsentMessages(r.absentIds, settings);
    for (const e of await db.attendance.findMany({ where: { classSessionId: s.id }, select: { enrolmentId: true } })) touched.add(e.enrolmentId);
  }
  // registers closed by trainers since the last run also need their absent messages and checks
  const recent = await db.attendance.findMany({
    where: { status: "ABSENT", alertSentAt: null, classSession: { registerClosedAt: { gte: new Date(now.getTime() - 86_400_000) } } },
    select: { id: true, enrolmentId: true },
    take: 500,
  });
  if (recent.length) {
    out.absentMessages += await sendAbsentMessages(recent.map((r) => r.id), settings);
    for (const r of recent) touched.add(r.enrolmentId);
  }
  const checked = await checkEnrolments([...touched], settings);
  out.lowAlerts += checked.low;
  out.streakTasks += checked.streaks;
  return out;
}

/** WhatsApp "you missed today's class" once per absent mark (when switched on). Marks are flagged either way. */
async function sendAbsentMessages(attendanceIds: number[], settings: Settings): Promise<number> {
  if (!attendanceIds.length) return 0;
  const rows = await db.attendance.findMany({
    where: { id: { in: attendanceIds }, alertSentAt: null, status: "ABSENT" },
    select: { id: true, enrolment: { select: { course: { select: { name: true } }, student: { select: { name: true, phone: true, whatsappConsent: true, status: true } } } }, classSession: { select: { startAt: true } } },
  });
  let sent = 0;
  for (const r of rows) {
    const s = r.enrolment.student;
    if (settings.attendance_absent_alert && s.whatsappConsent && s.status === "ACTIVE") {
      const day = formatDay(zonedIsoDate(r.classSession.startAt, settings.timezone), { year: false });
      const res = await sendWhatsApp({
        phone: s.phone,
        kind: "class_absent",
        template: { name: settings.attendance_absent_template, params: [firstName(s.name), r.enrolment.course.name, day] },
        summary: `Absent message: ${r.enrolment.course.name}, ${day}`,
        dedupeKey: `absent:${r.id}`,
      });
      if (res.status === "sent") sent++;
    }
    await db.attendance.update({ where: { id: r.id }, data: { alertSentAt: new Date() } });
  }
  return sent;
}

/** Low attendance (bell to the counsellor, WhatsApp to the student when on) and the absence-run call task, once each. */
async function checkEnrolments(enrolmentIds: number[], settings: Settings): Promise<{ low: number; streaks: number }> {
  const threshold = Number(settings.attendance_low_percent) || 0;
  const streakAt = Number(settings.attendance_absent_streak) || 0;
  const res = { low: 0, streaks: 0 };
  if (!enrolmentIds.length) return res;
  const sums = await summaries(enrolmentIds, settings);
  const enrolments = await db.enrolment.findMany({
    where: { id: { in: enrolmentIds }, status: "ACTIVE" },
    select: { id: true, course: { select: { name: true } }, student: { select: { id: true, name: true, phone: true, whatsappConsent: true, sourceLeadId: true } } },
  });
  for (const e of enrolments) {
    const sum = sums.get(e.id);
    const s = e.student;
    const lowKey = `LOW:${e.id}:${threshold}`;
    if (sum && isLow(sum.percent, threshold) && sum.counted >= 3) {
      const made = await db.attendanceAlert.create({ data: { enrolmentId: e.id, kind: "LOW", dedupeKey: lowKey } }).then(() => true).catch(() => false);
      if (made) {
        res.low++;
        await notify(await counsellorOf(s.id), { title: `Low attendance: ${s.name}`, body: `${e.course.name}: ${sum.percent}% (below ${threshold}%)`, url: `/admin/students/${s.id}?tab=attendance`, icon: "attendance" });
        if (settings.attendance_low_alert && s.whatsappConsent) {
          await sendWhatsApp({ phone: s.phone, kind: "attendance_low", template: { name: settings.attendance_low_template, params: [firstName(s.name), e.course.name, `${sum.percent}%`] }, summary: `Low attendance warning: ${e.course.name} ${sum.percent}%`, dedupeKey: lowKey });
        }
      }
    } else if (sum && !isLow(sum.percent, threshold)) {
      // back above: a later drop warns again
      await db.attendanceAlert.deleteMany({ where: { dedupeKey: lowKey } });
    }

    if (streakAt > 0) {
      const last = await db.attendance.findMany({
        where: { enrolmentId: e.id, classSession: { status: { not: "CANCELLED" } } },
        orderBy: { classSession: { startAt: "desc" } },
        take: streakAt + 5,
        select: { status: true, classSessionId: true },
      });
      if (absentStreak(last.map((l) => l.status)) === streakAt) {
        const made = await db.attendanceAlert.create({ data: { enrolmentId: e.id, kind: "STREAK", dedupeKey: `STREAK:${e.id}:${last[0].classSessionId}` } }).then(() => true).catch(() => false);
        if (made) {
          res.streaks++;
          const counsellor = await counsellorOf(s.id);
          const title = `Call ${s.name}: absent ${streakAt} classes in a row (${e.course.name})`;
          if (s.sourceLeadId) {
            await db.leadTask.create({ data: { leadId: s.sourceLeadId, title: title.slice(0, 191), dueAt: new Date(), assignedToId: counsellor } }).catch(() => {});
          }
          await notify(counsellor, { title, url: `/admin/students/${s.id}?tab=attendance`, icon: "attendance" });
        }
      }
    }
  }
  return res;
}

// ───────────── Small helpers for pages ─────────────

/** "10:04" in the academy's zone. */
export const clock = (d: Date, tz: string) => zonedTime(d, tz);

/** Distance check input for a branch: null when the check is off or the branch has no pin / radius. */
export function branchFence(settings: Settings, branch: { lat: unknown; lng: unknown; attendanceRadiusM: number | null }): { lat: number; lng: number; radius: number } | null {
  if (!settings.attendance_location_check || branch.lat === null || branch.lng === null || !branch.attendanceRadiusM) return null;
  return { lat: toNumber(branch.lat as never), lng: toNumber(branch.lng as never), radius: branch.attendanceRadiusM };
}

export { inClassWindow, arrivalStatus, registerState };
