"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { destroySession, readSession } from "@/lib/auth/session";
import { dateOnly, todayIso } from "@/lib/dates";
import { isFile, PRIVATE_DOCUMENT_TYPES, saveUpload, UploadError } from "@/lib/storage";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff, type StaffWithRole } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { batchWhere } from "@/modules/batches/service";
import { privateFolder } from "@/modules/students/service";
import { isBlockedStatus } from "@/modules/students/rules";
import { arrivalStatus, changeProblem, inClassWindow, isMarkStatus, leaveProblem, parseLocation, registerState } from "./rules";
import { checkInByCode, markByCardAtKiosk, markByCardForSession, markByClassCode, type CardResult, type CheckInResult, type ScanResult } from "./flows";
import { closeRegister, createMark, currentKiosk, decideLeave, graceMinutes, KIOSK_COOKIE, makeKiosk, openRegister, registerConfig, setMark } from "./service";

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max) || null;

/** A class session this staff member may run (their branches; trainers: their own batches). */
async function findSession(me: StaffWithRole, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  return db.classSession.findFirst({ where: { id, batch: batchWhere(me) } });
}

const refreshSession = (id: number) => {
  revalidatePath(`/admin/attendance/session/${id}`);
  revalidatePath("/admin/attendance");
};

// ───────────── Phones (public pages under /q) ─────────────

export async function scanClassCode(code: string, lat?: number | null, lng?: number | null): Promise<ScanResult> {
  return markByClassCode(String(code).slice(0, 80), parseLocation(lat, lng));
}

export async function scanStaffCode(code: string, lat?: number | null, lng?: number | null): Promise<CheckInResult> {
  return checkInByCode(String(code).slice(0, 80), parseLocation(lat, lng));
}

// ───────────── Register screen ─────────────

export async function startAttendance(sessionId: number): Promise<FormState> {
  const me = await requireStaff("attendance.edit");
  const s = await findSession(me, sessionId);
  if (!s) return { error: "Class not found." };
  if (s.status === "CANCELLED") return { error: "This class was cancelled." };
  if (s.registerClosedAt) return { error: "This register is already closed." };
  await openRegister(s.id, me.id);
  refreshSession(s.id);
  return { ok: "Attendance started. Put the class QR on the screen." };
}

export async function closeAttendance(sessionId: number): Promise<FormState> {
  const me = await requireStaff("attendance.edit");
  const s = await findSession(me, sessionId);
  if (!s) return { error: "Class not found." };
  const settings = await getSettings();
  const r = await closeRegister(s.id, me.id, settings.timezone);
  refreshSession(s.id);
  if (!r.closed) return { error: "This register is already closed." };
  return { ok: r.absentIds.length ? `Register closed. ${r.absentIds.length} marked absent.` : "Register closed. Everyone was marked." };
}

/** Trainer or desk scans an ID card (camera or a USB scanner typing into the box). */
export async function scanCardForSession(sessionId: number, value: string): Promise<CardResult> {
  const me = await requireStaff("attendance.edit");
  const s = await findSession(me, sessionId);
  if (!s) return { ok: false, message: "Class not found." };
  const r = await markByCardForSession(String(value).slice(0, 200), s.id, me.id);
  if (r.ok) refreshSession(s.id);
  return r;
}

/** One row of the register: set present / late / absent / leave / excused. Closed registers need the override and a reason. */
export async function saveMark(sessionId: number, enrolmentId: number, _prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("attendance.edit");
  const s = await findSession(me, sessionId);
  if (!s) return { error: "Class not found." };
  const status = String(fd.get("status") ?? "");
  if (!isMarkStatus(status)) return { error: "Choose a mark." };
  const enrolment = await db.enrolment.findFirst({ where: { id: enrolmentId, batchId: s.batchId }, select: { id: true } });
  if (!enrolment) return { error: "This student isn't in the batch." };
  const settings = await getSettings();
  const reason = text(fd, "reason", 300);
  const problem = changeProblem({ state: registerState(s, registerConfig(settings), new Date()), canOverride: can(me, "attendance.delete"), reason });
  if (problem) return { error: problem };
  const r = await setMark({ sessionId: s.id, enrolmentId, status, staffId: me.id, reason: s.registerClosedAt ? reason : null });
  refreshSession(s.id);
  return { ok: r === "same" ? "No change." : "Saved." };
}

/** Mark everyone not yet marked as present in one go (manual register when phones are down). */
export async function markRestPresent(sessionId: number): Promise<FormState> {
  const me = await requireStaff("attendance.edit");
  const s = await findSession(me, sessionId);
  if (!s) return { error: "Class not found." };
  const settings = await getSettings();
  const state = registerState(s, registerConfig(settings), new Date());
  if (state === "not_open") await openRegister(s.id, me.id);
  else if (state !== "open") return { error: state === "closed" ? "This register is closed." : "This class was cancelled." };
  const enrolments = await db.enrolment.findMany({ where: { batchId: s.batchId, status: "ACTIVE", OR: [{ startDate: null }, { startDate: { lte: s.date } }], attendance: { none: { classSessionId: s.id } } }, select: { id: true } });
  for (const e of enrolments) await createMark({ sessionId: s.id, enrolmentId: e.id, status: "PRESENT", method: "MANUAL", markedById: me.id });
  if (enrolments.length) await audit({ action: "attendance.marked_rest", staffId: me.id, entity: "class_session", entityId: s.id, changes: { present: enrolments.length } });
  refreshSession(s.id);
  return { ok: enrolments.length ? `${enrolments.length} marked present.` : "Everyone already has a mark." };
}

// ───────────── Leave ─────────────

export async function decideLeaveRequest(id: number, approve: boolean, _prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("attendance.edit");
  const scope = branchScope(me);
  const leave = await db.leaveRequest.findFirst({ where: { id, ...(scope && { student: { branchId: { in: scope } } }) } });
  if (!leave) return { error: "Leave request not found." };
  const settings = await getSettings();
  const r = await decideLeave(id, approve, me.id, text(fd, "note", 300), settings.timezone);
  if (!r.ok) return { error: "This request was already decided." };
  revalidatePath("/admin/attendance", "layout");
  revalidatePath(`/admin/students/${leave.studentId}`);
  return { ok: approve ? `Leave approved${r.converted ? `; ${r.converted} absent mark${r.converted === 1 ? "" : "s"} changed to leave` : ""}.` : "Leave declined." };
}

/** Desk records leave for a student (asked in person or by phone): approved at once. */
export async function addLeaveForStudent(studentId: number, _prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("attendance.edit");
  const scope = branchScope(me);
  const student = await db.student.findFirst({ where: { id: studentId, ...(scope && { branchId: { in: scope } }) } });
  if (!student) return { error: "Student not found." };
  const settings = await getSettings();
  const from = String(fd.get("from") ?? "");
  const to = String(fd.get("to") ?? "") || from;
  const reason = text(fd, "reason", 500) ?? "";
  const problem = leaveProblem({ from, to, today: todayIso(settings.timezone), reason });
  if (problem) return { error: problem };
  const leave = await db.leaveRequest.create({ data: { studentId, fromDate: dateOnly(from), toDate: dateOnly(to), reason, createdById: me.id } });
  await decideLeave(leave.id, true, me.id, "Recorded at the desk", settings.timezone);
  revalidatePath(`/admin/students/${studentId}`);
  revalidatePath("/admin/attendance", "layout");
  return { ok: "Leave recorded." };
}

// ───────────── Kiosks (Settings → Kiosks) ─────────────

export async function createKiosk(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("settings.edit");
  const name = text(fd, "name", 80);
  const branchId = Number(fd.get("branchId"));
  const modes = fd.getAll("modes").map(String).filter((m) => m === "ATTENDANCE" || m === "STAFF");
  if (!name) return { error: "Name this kiosk, e.g. Reception." };
  if (!modes.length) return { error: "Choose at least one mode." };
  const scope = branchScope(me);
  const branch = await db.branch.findFirst({ where: { id: branchId, isActive: true, ...(scope && { id: { in: scope } }) } });
  if (!branch) return { error: "Choose a branch." };
  await makeKiosk({ name, branchId, modes, staffId: me.id });
  // this browser is now a kiosk, not a signed-in staff device: leaving the admin session open
  // would hand the whole panel to anyone who walks up to it
  await destroySession("STAFF");
  redirect("/kiosk");
}

export async function setKioskActive(id: number, active: boolean): Promise<FormState> {
  const me = await requireStaff("settings.edit");
  const r = await db.kioskDevice.updateMany({ where: { id }, data: { isActive: active } });
  if (!r.count) return { error: "Kiosk not found." };
  await audit({ action: active ? "kiosk.on" : "kiosk.off", staffId: me.id, entity: "kiosk", entityId: id });
  revalidatePath("/admin/settings/kiosks");
  return { ok: active ? "Kiosk switched on." : "Kiosk switched off. It stops working at once." };
}

export async function deleteKiosk(id: number): Promise<FormState> {
  const me = await requireStaff("settings.edit");
  const r = await db.kioskDevice.deleteMany({ where: { id } });
  if (!r.count) return { error: "Kiosk not found." };
  await audit({ action: "kiosk.deleted", staffId: me.id, entity: "kiosk", entityId: id });
  revalidatePath("/admin/settings/kiosks");
  return { ok: "Kiosk removed." };
}

/** Stop this browser being a kiosk (clears its cookie; the row stays until removed in Settings). */
export async function leaveKioskMode(): Promise<void> {
  (await cookies()).delete(KIOSK_COOKIE);
  redirect("/admin/settings/kiosks");
}

export async function kioskScanCard(value: string): Promise<CardResult> {
  const kiosk = await currentKiosk();
  if (!kiosk || !kiosk.modes.includes("ATTENDANCE")) return { ok: false, message: "This kiosk is switched off. Please see the desk." };
  return markByCardAtKiosk(String(value).slice(0, 200), kiosk);
}

// ───────────── Student portal ─────────────

async function portalStudent() {
  const session = await readSession("STUDENT");
  if (!session?.studentId || session.kioskId) return null;
  const s = await db.student.findUnique({ where: { id: session.studentId }, select: { id: true, status: true, archivedAt: true } });
  return s && !s.archivedAt && !isBlockedStatus(s.status) ? s : null;
}

export async function requestLeave(_prev: FormState, fd: FormData): Promise<FormState> {
  const student = await portalStudent();
  if (!student) redirect("/login");
  const settings = await getSettings();
  const from = String(fd.get("from") ?? "");
  const to = String(fd.get("to") ?? "") || from;
  const reason = text(fd, "reason", 500) ?? "";
  const problem = leaveProblem({ from, to, today: todayIso(settings.timezone), reason });
  if (problem) return { error: problem };
  const enrolmentId = Number(fd.get("enrolmentId")) || null;
  if (enrolmentId && !(await db.enrolment.findFirst({ where: { id: enrolmentId, studentId: student.id } }))) return { error: "Choose one of your courses." };
  const open = await db.leaveRequest.count({ where: { studentId: student.id, status: "PENDING" } });
  if (open >= 5) return { error: "You already have 5 requests waiting. Ask the desk." };
  let file: string | null = null;
  const upload = fd.get("file");
  if (isFile(upload)) {
    try {
      file = await saveUpload(upload, `${privateFolder(student.id)}/leave`, { types: PRIVATE_DOCUMENT_TYPES, maxMb: 5 });
    } catch (e) {
      return { error: e instanceof UploadError ? e.message : "Couldn't save the file." };
    }
  }
  const leave = await db.leaveRequest.create({ data: { studentId: student.id, enrolmentId, fromDate: dateOnly(from), toDate: dateOnly(to), reason, file } });
  await audit({ action: "leave.requested", studentId: student.id, entity: "leave_request", entityId: leave.id });
  revalidatePath("/portal/attendance");
  return { ok: "Sent. The academy will reply here." };
}

export async function cancelLeave(id: number): Promise<void> {
  const student = await portalStudent();
  if (!student) redirect("/login");
  await db.leaveRequest.deleteMany({ where: { id, studentId: student.id, status: "PENDING" } });
  revalidatePath("/portal/attendance");
}

/** Online live class: Join marks attendance (ONLINE_LIVE) within the class time, then opens the live link. */
export async function joinLiveClass(sessionId: number): Promise<void> {
  const student = await portalStudent();
  if (!student) redirect("/login");
  const cls = await db.classSession.findUnique({ where: { id: sessionId }, include: { batch: { select: { liveLink: true } } } });
  if (!cls?.batch.liveLink) redirect("/portal/attendance");
  const enrolment = await db.enrolment.findFirst({ where: { studentId: student.id, batchId: cls.batchId, status: "ACTIVE", mode: { in: ["ONLINE", "HYBRID"] } }, select: { id: true } });
  if (!enrolment) redirect("/portal/attendance");
  const settings = await getSettings();
  const now = new Date();
  if (cls.status !== "CANCELLED" && !cls.registerClosedAt && inClassWindow(cls, registerConfig(settings).openBeforeMinutes, now)) {
    const r = await createMark({ sessionId: cls.id, enrolmentId: enrolment.id, status: arrivalStatus(now, cls.startAt, graceMinutes(settings)), method: "ONLINE_LIVE" });
    if (r.ok) await audit({ action: "attendance.joined_live", studentId: student.id, entity: "attendance", entityId: r.id });
  }
  redirect(cls.batch.liveLink);
}

