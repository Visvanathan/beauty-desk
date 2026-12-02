import "server-only";
import { db } from "@/lib/db";
import { readSession, requestIp } from "@/lib/auth/session";
import { hashToken } from "@/lib/auth/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { dateOnly, formatTime, zonedIsoDate, zonedTime } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { audit } from "@/modules/audit/log";
import { isBlockedStatus } from "@/modules/students/rules";
import { checkSignedCode } from "./codes";
import {
  arrivalStatus,
  checkInStep,
  distanceMetres,
  inClassWindow,
  lateMinutes,
  MARK_STATUS,
  registerState,
  SCAN_MESSAGES,
  scanProblem,
  type MarkStatus,
} from "./rules";
import { branchFence, createMark, deviceId, graceMinutes, openRegister, registerConfig } from "./service";

type Loc = { lat: number; lng: number } | null;

export type ScanResult =
  | { ok: true; status: MarkStatus; title: string; detail: string }
  | { ok: false; message: string; signIn?: boolean; needLocation?: boolean };

const fail = (message: string, extra: Partial<Extract<ScanResult, { ok: false }>> = {}): ScanResult => ({ ok: false, message, ...extra });

/** A student's phone scanned the class QR (docs/QR-LOGIN.md § 8.3). Called from a Server Action (it sets the bd_dev cookie). */
export async function markByClassCode(code: string, location: Loc): Promise<ScanResult> {
  if (!(await rateLimit(`class-scan:${(await requestIp()) ?? "local"}`, 60, 60)).ok) return fail("Too many scans. Wait a minute and try again.");
  const now = new Date();
  const check = checkSignedCode(code, now);
  if (!check.ok || check.kind !== "C") return fail(SCAN_MESSAGES[check.ok ? "invalid" : check.reason]);

  const session = await readSession("STUDENT");
  if (!session?.studentId) return fail("Sign in on this phone first, then scan the screen again.", { signIn: true });
  if (session.kioskId || session.method === "KIOSK_PIN") return fail(SCAN_MESSAGES.kiosk_session);
  const student = await db.student.findUnique({ where: { id: session.studentId }, select: { id: true, name: true, status: true, archivedAt: true } });
  if (!student || student.archivedAt || isBlockedStatus(student.status)) return fail("Your student account is paused. Please contact the academy.");

  const settings = await getSettings();
  const tz = settings.timezone;
  const cls = await db.classSession.findUnique({
    where: { id: check.id },
    include: { batch: { select: { id: true, name: true, course: { select: { name: true } }, branch: { select: { lat: true, lng: true, attendanceRadiusM: true } } } } },
  });
  if (!cls) return fail(SCAN_MESSAGES.invalid);
  const state = registerState(cls, registerConfig(settings), now);
  const enrolment = await db.enrolment.findFirst({ where: { studentId: student.id, batchId: cls.batchId, status: "ACTIVE" }, select: { id: true } });
  const existing = enrolment ? await db.attendance.findUnique({ where: { classSessionId_enrolmentId: { classSessionId: cls.id, enrolmentId: enrolment.id } } }) : null;
  const device = await deviceId();
  const deviceUsed = enrolment ? !!(await db.attendance.findFirst({ where: { classSessionId: cls.id, deviceId: device, NOT: { enrolmentId: enrolment.id } }, select: { id: true } })) : false;
  const fence = branchFence(settings, cls.batch.branch);
  const problem = scanProblem({
    state,
    enrolled: !!enrolment,
    alreadyMarked: !!existing,
    deviceUsed,
    location: fence ? { required: true, distance: location ? distanceMetres(location, fence) : null, radius: fence.radius } : null,
  });
  if (problem === "already" && existing) return fail(`Already marked ${MARK_STATUS[existing.status].label.toLowerCase()} at ${formatTime(existing.markedAt, tz)}.`);
  if (problem) return fail(SCAN_MESSAGES[problem], { needLocation: problem === "need_location" });

  const status = arrivalStatus(now, cls.startAt, graceMinutes(settings));
  const made = await createMark({ sessionId: cls.id, enrolmentId: enrolment!.id, status, method: "CLASS_QR", deviceId: device, location: fence ? location : null });
  if (!made.ok) return fail(SCAN_MESSAGES[made.reason]);
  await audit({ action: "attendance.scanned", studentId: student.id, entity: "attendance", entityId: made.id, changes: { session: cls.id, status } });
  return { ok: true, status, title: `${MARK_STATUS[status].label} · ${student.name.split(" ")[0]}`, detail: `${cls.batch.course.name}, ${cls.batch.name} · ${formatTime(now, tz)}` };
}

/** The ID card code inside a scanned value: the whole /q/I… link (a USB scanner types it) or the bare code. */
export function cardCodeIn(value: string): string | null {
  const m = /(?:\/q\/)?(I[A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/.exec(value.trim());
  return m ? m[1] : null;
}

export type CardResult =
  | { ok: true; status: MarkStatus; name: string; studentId: number; hasPhoto: boolean; detail: string }
  | { ok: false; message: string; name?: string; studentId?: number; hasPhoto?: boolean };

async function cardStudent(value: string) {
  const code = cardCodeIn(value);
  if (!code) return null;
  const card = await db.idCard.findUnique({ where: { codeHash: hashToken(code) }, include: { student: { select: { id: true, name: true, status: true, archivedAt: true, photo: true, branchId: true } } } });
  if (!card || card.revokedAt) return null;
  return card.student;
}

/**
 * Trainer or desk scans an ID card on the register screen. Starts attendance if it wasn't started.
 * `allowedBranches` null = every branch.
 */
export async function markByCardForSession(value: string, sessionId: number, staffId: number): Promise<CardResult> {
  const student = await cardStudent(value);
  if (!student) return { ok: false, message: "Card not valid: replaced, or not one of ours." };
  const who = { name: student.name, studentId: student.id, hasPhoto: !!student.photo };
  if (student.archivedAt || isBlockedStatus(student.status)) return { ok: false, message: `${student.name}'s account is paused.`, ...who };
  const settings = await getSettings();
  const tz = settings.timezone;
  const now = new Date();
  const cls = await db.classSession.findUnique({ where: { id: sessionId } });
  if (!cls) return { ok: false, message: "Class not found." };
  let state = registerState(cls, registerConfig(settings), now);
  if (state === "not_open") {
    await openRegister(sessionId, staffId);
    state = "open";
  }
  if (state !== "open") return { ok: false, message: state === "closed" ? "The register is closed. Change marks in the list below." : "This class was cancelled.", ...who };
  const enrolment = await db.enrolment.findFirst({ where: { studentId: student.id, batchId: cls.batchId, status: "ACTIVE" }, select: { id: true } });
  if (!enrolment) return { ok: false, message: `${student.name} isn't in this batch.`, ...who };
  const status = arrivalStatus(now, cls.startAt, graceMinutes(settings));
  const made = await createMark({ sessionId, enrolmentId: enrolment.id, status, method: "ID_CARD", markedById: staffId });
  if (!made.ok) {
    const m = await db.attendance.findUnique({ where: { classSessionId_enrolmentId: { classSessionId: sessionId, enrolmentId: enrolment.id } } });
    return { ok: false, message: `Already marked${m ? ` at ${formatTime(m.markedAt, tz)}` : ""}.`, ...who };
  }
  return { ok: true, status, ...who, detail: formatTime(now, tz) };
}

/** A kiosk scans an ID card: the student's class running now (or about to start) at this branch (docs/QR-LOGIN.md § 7.3). */
export async function markByCardAtKiosk(value: string, kiosk: { id: number; branchId: number }): Promise<CardResult> {
  if (!(await rateLimit(`kiosk-scan:${kiosk.id}`, 120, 60)).ok) return { ok: false, message: "Too many scans. Wait a moment." };
  const student = await cardStudent(value);
  if (!student) return { ok: false, message: "Card not valid. Please see the desk." };
  const who = { name: student.name, studentId: student.id, hasPhoto: !!student.photo };
  if (student.archivedAt || isBlockedStatus(student.status)) return { ok: false, message: "Your account is paused. Please see the desk.", ...who };
  const settings = await getSettings();
  const tz = settings.timezone;
  const cfg = registerConfig(settings);
  const now = new Date();
  const today = zonedIsoDate(now, tz);
  const sessions = await db.classSession.findMany({
    where: {
      date: { gte: new Date(dateOnly(today).getTime() - 86_400_000), lte: new Date(dateOnly(today).getTime() + 86_400_000) },
      status: { not: "CANCELLED" },
      registerClosedAt: null,
      batch: { branchId: kiosk.branchId, enrolments: { some: { studentId: student.id, status: "ACTIVE" } } },
    },
    orderBy: { startAt: "asc" },
    include: { batch: { select: { name: true, course: { select: { name: true } } } } },
  });
  const cls = sessions.filter((s) => inClassWindow(s, cfg.openBeforeMinutes, now)).sort((a, b) => Math.abs(a.startAt.getTime() - now.getTime()) - Math.abs(b.startAt.getTime() - now.getTime()))[0];
  if (!cls) return { ok: false, message: "No class for you right now.", ...who };
  const enrolment = await db.enrolment.findFirst({ where: { studentId: student.id, batchId: cls.batchId, status: "ACTIVE" }, select: { id: true } });
  if (!enrolment) return { ok: false, message: "No class for you right now.", ...who };
  const status = arrivalStatus(now, cls.startAt, graceMinutes(settings));
  const made = await createMark({ sessionId: cls.id, enrolmentId: enrolment.id, status, method: "KIOSK", kioskId: kiosk.id });
  if (!made.ok) {
    const m = await db.attendance.findUnique({ where: { classSessionId_enrolmentId: { classSessionId: cls.id, enrolmentId: enrolment.id } } });
    return { ok: false, message: `Already marked${m ? ` at ${formatTime(m.markedAt, tz)}` : ""}.`, ...who };
  }
  return { ok: true, status, ...who, detail: `${cls.batch.course.name} · ${formatTime(cls.startAt, tz)}` };
}

// ───────────── Staff check-in (docs/QR-LOGIN.md § 9) ─────────────

export type CheckInResult = { ok: true; title: string; detail: string } | { ok: false; message: string; signIn?: boolean; needLocation?: boolean };

/** A staff phone scanned the check-in QR (kiosk: rotating; poster: permanent, location required). */
export async function checkInByCode(code: string, location: Loc): Promise<CheckInResult> {
  if (!(await rateLimit(`staff-scan:${(await requestIp()) ?? "local"}`, 30, 60)).ok) return { ok: false, message: "Too many scans. Wait a minute and try again." };
  const now = new Date();
  const check = checkSignedCode(code, now);
  if (!check.ok || check.kind !== "S") return { ok: false, message: check.ok || check.reason === "invalid" ? "This isn't a staff check-in code." : "This code has changed. Scan the screen again." };
  const session = await readSession("STAFF");
  const staff = session?.staffId ? await db.staff.findUnique({ where: { id: session.staffId }, include: { role: true, branches: { select: { branchId: true } } } }) : null;
  if (!staff?.isActive) return { ok: false, message: "Sign in to the admin panel on this phone first, then scan again.", signIn: true };
  const branch = await db.branch.findUnique({ where: { id: check.id }, select: { id: true, name: true, isActive: true, lat: true, lng: true, attendanceRadiusM: true } });
  if (!branch?.isActive) return { ok: false, message: "This branch isn't active." };
  const allBranches = staff.role.isOwner || staff.role.allBranches;
  if (!allBranches && !staff.branches.some((b) => b.branchId === branch.id)) return { ok: false, message: `You're not on the staff list of ${branch.name}.` };

  if (check.poster) {
    // a printed code can be photographed, so it always needs the phone at the branch
    if (branch.lat === null || branch.lng === null || !branch.attendanceRadiusM) return { ok: false, message: "This poster needs the branch's map pin and distance in Settings → Branches." };
    if (!location) return { ok: false, message: "Allow location on this phone to check in.", needLocation: true };
    if (distanceMetres(location, { lat: toNumber(branch.lat), lng: toNumber(branch.lng) }) > branch.attendanceRadiusM) return { ok: false, message: "You need to be at the branch to check in." };
  }

  const settings = await getSettings();
  const tz = settings.timezone;
  const day = dateOnly(zonedIsoDate(now, tz));
  const today = await db.staffCheckIn.findUnique({ where: { staffId_date: { staffId: staff.id, date: day } } });
  const step = checkInStep(today, now);
  const method = check.poster ? "POSTER" : "KIOSK";
  if (step === "in") {
    const late = lateMinutes(zonedTime(now, tz), String(settings.staff_shift_start), Number(settings.staff_late_grace_minutes) || 0);
    try {
      await db.staffCheckIn.create({ data: { staffId: staff.id, branchId: branch.id, date: day, checkInAt: now, method, lateMinutes: late } });
    } catch {
      return { ok: false, message: "Already checked in. Scan again later to check out." };
    }
    await audit({ action: "staff.checked_in", staffId: staff.id, entity: "branch", entityId: branch.id, changes: { method, late } });
    return { ok: true, title: `Checked in · ${staff.name.split(" ")[0]}`, detail: `${branch.name} · ${formatTime(now, tz)}${late ? ` · ${late} min late` : ""}` };
  }
  if (step === "too_soon") return { ok: false, message: `You checked in at ${formatTime(today!.checkInAt, tz)}. Scan again when you leave.` };
  if (step === "done") return { ok: false, message: `You checked out at ${formatTime(today!.checkOutAt!, tz)} today.` };
  const won = await db.staffCheckIn.updateMany({ where: { id: today!.id, checkOutAt: null }, data: { checkOutAt: now } });
  if (!won.count) return { ok: false, message: "Already checked out." };
  await audit({ action: "staff.checked_out", staffId: staff.id, entity: "branch", entityId: branch.id, changes: { method } });
  return { ok: true, title: `Checked out · ${staff.name.split(" ")[0]}`, detail: `${branch.name} · ${formatTime(today!.checkInAt, tz)}–${formatTime(now, tz)}` };
}
