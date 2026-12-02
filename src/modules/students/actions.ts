"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { destroyAllSessions } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/tokens";
import { isIsoDate, todayIso } from "@/lib/dates";
import { deleteUpload, IMAGE_TYPES, isFile, PRIVATE_DOCUMENT_TYPES, saveUpload, UploadError } from "@/lib/storage";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff, type StaffWithRole } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { issueIdCard, issueWelcomeCode, privateFolder } from "./service";
import { closePlansForDrop, shiftStartDueDates } from "@/modules/fees/service";
import { enrolmentStatusChange, ID_PROOF_TYPES, idProofLast4, isBlockedStatus, statusChangeProblem, transferProblem, type StudentStatusKey } from "./rules";

/** The student, if this staff member's branches include them. */
async function findStudent(me: StaffWithRole, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const scope = branchScope(me);
  return db.student.findFirst({ where: { id, ...(scope && { branchId: { in: scope } }) } });
}

const refresh = (id: number) => {
  revalidatePath(`/admin/students/${id}`);
  revalidatePath("/admin/students");
};

export type StudentPasswordState = { error?: string; saved?: boolean };

export async function setStudentPassword(_state: StudentPasswordState, formData: FormData): Promise<StudentPasswordState> {
  const staff = await requireStaff("students.edit");
  const password = String(formData.get("password") ?? "");
  if (password.length < 8 || password.length > 128) return { error: "Use a password between 8 and 128 characters." };
  const student = await findStudent(staff, Number(formData.get("studentId")));
  if (!student) return { error: "Student record not found." };
  await db.student.update({ where: { id: student.id }, data: { passwordHash: await hashPassword(password) } });
  // a new password signs the student out everywhere
  await destroyAllSessions("STUDENT", student.id);
  await audit({ staffId: staff.id, action: "student.password.reset", entity: "student", entityId: student.id });
  refresh(student.id);
  return { saved: true };
}

/** Active → on hold (return date) → active; completed; dropped (reason, seat released); alumni. § 6 Status. */
export async function changeStudentStatus(studentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("students.edit");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  const to = String(fd.get("status") ?? "") as StudentStatusKey;
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300) || null;
  const holdUntil = String(fd.get("holdUntil") ?? "");
  const today = todayIso((await getSettings()).timezone);
  const problem = statusChangeProblem({ from: student.status, to, reason, holdUntil: isIsoDate(holdUntil) ? holdUntil : null, today });
  if (problem) return { error: problem };

  const move = enrolmentStatusChange(to);
  await db.$transaction(async (tx) => {
    await tx.student.update({
      where: { id: student.id },
      data: { status: to, statusReason: to === "ACTIVE" ? null : reason, holdUntil: to === "ON_HOLD" ? new Date(`${holdUntil}T00:00:00Z`) : null, statusChangedAt: new Date() },
    });
    if (move) await tx.enrolment.updateMany({ where: { studentId: student.id, status: { in: move.from } }, data: { status: move.to } });
    // fees follow: dropping closes the plans (unpaid instalments cancelled; a dropped course comes back only by a new admission)
    if (to === "DROPPED") await closePlansForDrop(tx, student.id);
    if (isBlockedStatus(to)) await tx.welcomeCode.updateMany({ where: { studentId: student.id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  });
  if (isBlockedStatus(to)) await destroyAllSessions("STUDENT", student.id);
  await audit({ staffId: me.id, action: "student.status", entity: "student", entityId: student.id, changes: { status: [student.status, to], ...(reason && { reason }), ...(to === "ON_HOLD" && { holdUntil }) } });
  refresh(student.id);
  return { ok: "Status changed." };
}

/** Move one course to another batch of the same course. § 4 Changing students between batches. */
export async function transferBatch(enrolmentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("students.edit");
  const enrolment = await db.enrolment.findUnique({ where: { id: enrolmentId }, include: { batch: true } });
  if (!enrolment || !(await findStudent(me, enrolment.studentId))) return { error: "Course not found." };
  const targetId = Number(fd.get("batchId"));
  const target = Number.isSafeInteger(targetId)
    ? await db.batch.findUnique({ where: { id: targetId }, include: { _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } })
    : null;
  const scope = branchScope(me);
  if (target && scope && !scope.includes(target.branchId)) return { error: "You can only move students to batches of your branch." };
  const problem = transferProblem({ enrolment, target: target && { id: target.id, courseId: target.courseId, status: target.status, capacity: target.capacity, enrolled: target._count.enrolments } });
  if (problem || !target) return { error: problem ?? "Choose the new batch." };
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300) || null;

  await db.$transaction(async (tx) => {
    // not started yet: the course now starts with the new batch; already started: the start date stays
    const notStarted = !enrolment.startDate || enrolment.startDate > new Date();
    await tx.enrolment.update({ where: { id: enrolment.id }, data: { batchId: target.id, ...(notStarted && { startDate: target.startDate }) } });
    // instalments due N days after the start move with the new start date
    if (notStarted) await shiftStartDueDates(tx, enrolment.id, target.startDate.toISOString().slice(0, 10));
    await tx.enrolmentChange.create({ data: { enrolmentId: enrolment.id, kind: "TRANSFER", fromBatchId: enrolment.batchId, toBatchId: target.id, reason, staffId: me.id } });
    // a student who changes branch with the batch belongs to the new branch
    if (enrolment.batch && target.branchId !== enrolment.batch.branchId) await tx.student.update({ where: { id: enrolment.studentId }, data: { branchId: target.branchId } });
  });
  await audit({
    staffId: me.id,
    action: "student.transfer",
    entity: "student",
    entityId: enrolment.studentId,
    changes: { enrolmentId: enrolment.id, batch: [enrolment.batch?.name ?? null, target.name], ...(reason && { reason }) },
  });
  refresh(enrolment.studentId);
  revalidatePath(`/admin/batches/${target.id}`);
  if (enrolment.batchId) revalidatePath(`/admin/batches/${enrolment.batchId}`);
  return { ok: `Moved to ${target.name}.` };
}

/** Upload or replace one document on the checklist (or an extra one). */
export async function uploadDocument(studentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("students.edit");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  const kind = String(fd.get("kind") ?? "").trim().slice(0, 80);
  const file = fd.get("file");
  if (!kind) return { errors: { kind: ["Name the document"] } };
  if (!isFile(file)) return { errors: { file: ["Choose the file"] } };
  let url: string;
  try {
    url = await saveUpload(file, privateFolder(student.id), { types: PRIVATE_DOCUMENT_TYPES, maxMb: 8 });
  } catch (e) {
    if (e instanceof UploadError) return { errors: { file: [e.message] } };
    throw e;
  }
  const old = await db.studentDocument.findUnique({ where: { studentId_kind: { studentId: student.id, kind } } });
  await db.studentDocument.upsert({
    where: { studentId_kind: { studentId: student.id, kind } },
    create: { studentId: student.id, kind, file: url, fileName: file.name.slice(0, 200), status: "UPLOADED", uploadedById: me.id },
    update: { file: url, fileName: file.name.slice(0, 200), status: "UPLOADED", uploadedById: me.id, verifiedById: null, verifiedAt: null },
  });
  if (old?.file) await deleteUpload(old.file);
  await audit({ staffId: me.id, action: "student.document", entity: "student", entityId: student.id, changes: { kind, status: "UPLOADED" } });
  refresh(student.id);
  return { ok: `${kind} uploaded.` };
}

/** Verify an uploaded document, or put it back to "to collect" (the file is removed). */
export async function setDocumentStatus(documentId: number, status: "VERIFIED" | "TO_COLLECT"): Promise<FormState> {
  const me = await requireStaff("students.edit");
  const doc = await db.studentDocument.findUnique({ where: { id: documentId } });
  if (!doc || !(await findStudent(me, doc.studentId))) return { error: "Document not found." };
  if (status === "VERIFIED" && !doc.file) return { error: "Upload the file first." };
  await db.studentDocument.update({
    where: { id: doc.id },
    data: status === "VERIFIED" ? { status, verifiedById: me.id, verifiedAt: new Date() } : { status, file: null, fileName: null, verifiedById: null, verifiedAt: null },
  });
  if (status === "TO_COLLECT") await deleteUpload(doc.file);
  await audit({ staffId: me.id, action: "student.document", entity: "student", entityId: doc.studentId, changes: { kind: doc.kind, status } });
  refresh(doc.studentId);
  return { ok: status === "VERIFIED" ? `${doc.kind} verified.` : `${doc.kind} marked to collect.` };
}

/** ID proof (only the last 4 are kept) and the student's photo. */
export async function updateIdentity(studentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("students.edit");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  const type = String(fd.get("idProofType") ?? "");
  const number = String(fd.get("idProofNumber") ?? "").trim();
  if (type && !(type in ID_PROOF_TYPES)) return { errors: { idProofType: ["Choose the ID type"] } };
  const last4 = number ? idProofLast4(number) : undefined;
  if (number && !last4) return { errors: { idProofNumber: ["Enter the full ID number (only the last 4 are kept)"] } };

  let photo: string | undefined;
  const file = fd.get("photo");
  if (isFile(file)) {
    try {
      photo = await saveUpload(file, privateFolder(student.id), { types: IMAGE_TYPES, maxMb: 5 });
    } catch (e) {
      if (e instanceof UploadError) return { errors: { photo: [e.message] } };
      throw e;
    }
  }
  await db.student.update({
    where: { id: student.id },
    data: { idProofType: type || null, ...(last4 !== undefined && { idProofLast4: last4 }), ...(!type && { idProofLast4: null }), ...(photo && { photo }) },
  });
  if (photo && student.photo) await deleteUpload(student.photo);
  await audit({ staffId: me.id, action: "student.updated", entity: "student", entityId: student.id, changes: { ...(type !== (student.idProofType ?? "") && { idProofType: [student.idProofType, type || null] }), ...(last4 && { idProofLast4: "changed" }), ...(photo && { photo: "changed" }) } });
  refresh(student.id);
  return { ok: "Saved." };
}

/** A new welcome QR (the old one stops working). Also used when the phone number on record was fixed. */
export async function reissueWelcome(studentId: number): Promise<FormState> {
  const me = await requireStaff("students.edit");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  if (isBlockedStatus(student.status)) return { error: "Make the student active first." };
  await issueWelcomeCode(db, student.id, me.id);
  await audit({ staffId: me.id, action: "student.welcome.issued", entity: "student", entityId: student.id });
  refresh(student.id);
  return { ok: "New welcome QR made. The old one no longer works." };
}

/** A new ID card (lost card): the old card's QR stops working at once. */
export async function reissueIdCard(studentId: number): Promise<FormState> {
  const me = await requireStaff("students.edit");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  const card = await issueIdCard(db, student.id, me.id);
  await audit({ staffId: me.id, action: "student.idcard.issued", entity: "student", entityId: student.id, changes: { validUntil: card.validUntil?.toISOString().slice(0, 10) } });
  refresh(student.id);
  return { ok: "New ID card ready to print. The old card no longer works." };
}

/** Sign the student out on every device. */
export async function signOutStudentEverywhere(studentId: number): Promise<FormState> {
  const me = await requireStaff("students.edit");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  await destroyAllSessions("STUDENT", student.id);
  await audit({ staffId: me.id, action: "student.updated", entity: "student", entityId: student.id, changes: { sessions: "signed out everywhere" } });
  refresh(student.id);
  return { ok: "Signed out on every device." };
}
