"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { destroyAllSessions } from "@/lib/auth/session";
import { addDays, isIsoDate, isoDate, todayIso, zonedIsoDate, zonedToUtc } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff, type StaffWithRole } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { notify } from "@/modules/crm/service";
import { batchHasRoom, feeSnapshot, type FeeSnapshot } from "@/modules/admissions/rules";
import { cancelPaymentLink } from "@/modules/payments/razorpay";
import type { PaymentMode } from "@/generated/prisma/enums";
import {
  canApproveDiscount,
  cashDifference,
  discountPercent,
  DESK_MODES,
  instalmentBalance,
  instalmentStatus,
  paymentProblem,
  refundProblem,
  repriceSnapshot,
  round2,
  upgradeProblem,
  PAYMENT_MODES,
  type PaymentModeKey,
} from "./rules";
import { closePlansForDrop, creditBalance, FeeError, openInstalments, paymentLinkFor, recordPayment, recordRefund, refundable, repricePlan, sendReceipt, voidReceipt } from "./service";

/** The student, if this staff member's branches include them. */
async function findStudent(me: StaffWithRole, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const scope = branchScope(me);
  return db.student.findFirst({ where: { id, ...(scope && { branchId: { in: scope } }) } });
}

const refreshStudent = (id: number) => {
  revalidatePath(`/admin/students/${id}`);
  revalidatePath("/admin/students");
  revalidatePath("/admin/fees", "layout");
};

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max) || null;
const amountOf = (fd: FormData, key = "amount") => {
  const raw = String(fd.get(key) ?? "").replace(/[,₹\s]/g, "");
  return raw ? round2(Number(raw)) : NaN;
};

const money = (i: { amount: unknown; paidAmount: unknown; lateFee: unknown; lateFeeWaived: boolean }) => ({
  amount: toNumber(i.amount as never),
  paidAmount: toNumber(i.paidAmount as never),
  lateFee: toNumber(i.lateFee as never),
  lateFeeWaived: i.lateFeeWaived,
});

// ───────────── Collect ─────────────

/**
 * Take a payment at the desk (collect screen or the student's Fees tab). Goes to the page given in
 * `back` with the new receipt, ready to print.
 */
export async function collectPayment(studentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.edit");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = todayIso(tz);
  const mode = String(fd.get("mode") ?? "") as PaymentModeKey;
  const allowed = new Set<string>([...(settings.payment_modes ?? DESK_MODES), "CREDIT"]);
  if (!(mode in PAYMENT_MODES) || mode === "RAZORPAY" || !allowed.has(mode)) return { errors: { mode: ["Choose how the student paid"] } };
  const amount = amountOf(fd);
  const reference = text(fd, "reference", 120);
  const receivedOn = String(fd.get("receivedOn") ?? "") || today;
  if (!isIsoDate(receivedOn)) return { errors: { receivedOn: ["Choose the date"] } };
  if (receivedOn < addDays(today, -365)) return { errors: { receivedOn: ["That date is more than a year ago"] } };

  const open = await openInstalments(db, student.id);
  const dues = round2(open.reduce((a, i) => a + instalmentBalance(money(i)), 0));
  const credit = await creditBalance(db, student.id);
  const problem = paymentProblem({ amount, mode, reference, dues, credit, receivedIso: receivedOn, today });
  if (problem) return { error: problem };
  const chosen = fd.getAll("instalment").map(Number).filter((n) => open.some((i) => i.id === n));

  let result;
  try {
    result = await db.$transaction((tx) =>
      recordPayment(tx, {
        studentId: student.id,
        amount,
        mode: mode as PaymentMode,
        reference,
        note: text(fd, "note", 300),
        receivedById: me.id,
        receivedAt: receivedOn === today ? new Date() : zonedToUtc(receivedOn, "12:00", tz),
        chosen,
      }),
    );
  } catch (e) {
    if (e instanceof FeeError) return { error: e.message };
    throw e;
  }
  await audit({
    staffId: me.id,
    action: "fee.payment",
    entity: "student",
    entityId: student.id,
    changes: { receipt: result.receipt.number, amount, mode, ...(reference && { reference }), ...(result.leftover > 0 && { credit: result.leftover }) },
  });
  await sendReceipt(result.receipt.id);
  refreshStudent(student.id);
  const back = String(fd.get("back") ?? "");
  redirect(back === "profile" ? `/admin/students/${student.id}?tab=fees&receipt=${result.receipt.id}` : `/admin/fees/collect?student=${student.id}&receipt=${result.receipt.id}`);
}

// ───────────── Void, waive, refund ─────────────

export async function voidReceiptAction(receiptId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.delete");
  const reason = text(fd, "reason", 300);
  if (!reason) return { errors: { reason: ["Give the reason"] } };
  const receipt = await db.receipt.findUnique({ where: { id: receiptId } });
  if (!receipt || !(await findStudent(me, receipt.studentId))) return { error: "Receipt not found." };
  try {
    await db.$transaction((tx) => voidReceipt(tx, receipt.id, reason, me.id));
  } catch (e) {
    if (e instanceof FeeError) return { error: e.message };
    throw e;
  }
  await audit({ staffId: me.id, action: "fee.void", entity: "student", entityId: receipt.studentId, changes: { receipt: receipt.number, amount: toNumber(receipt.amount), reason } });
  refreshStudent(receipt.studentId);
  return { ok: `Receipt ${receipt.number} is void.` };
}

export async function waiveLateFee(instalmentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.delete");
  const reason = text(fd, "reason", 200);
  if (!reason) return { errors: { reason: ["Give the reason"] } };
  const i = await db.feeInstalment.findUnique({ where: { id: instalmentId }, include: { feePlan: { select: { enrolment: { select: { studentId: true } } } } } });
  const studentId = i?.feePlan.enrolment.studentId ?? 0;
  if (!i || !(await findStudent(me, studentId))) return { error: "Instalment not found." };
  if (i.lateFeeWaived || toNumber(i.lateFee) <= 0) return { error: "There is no late fee to waive." };
  const m = { ...money(i), lateFeeWaived: true };
  await db.feeInstalment.update({ where: { id: i.id }, data: { lateFeeWaived: true, waiveReason: reason, status: instalmentStatus({ ...m, status: i.status }) } });
  await audit({ staffId: me.id, action: "fee.latefee.waived", entity: "student", entityId: studentId, changes: { instalment: i.label, lateFee: toNumber(i.lateFee), reason } });
  refreshStudent(studentId);
  return { ok: "Late fee waived." };
}

export async function refundAction(studentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.delete");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  const amount = amountOf(fd);
  const reason = text(fd, "reason", 300);
  const mode = String(fd.get("mode") ?? "") as PaymentModeKey;
  if (!(mode in PAYMENT_MODES) || mode === "CREDIT") return { errors: { mode: ["Choose how the money goes back"] } };
  const fromCredit = fd.get("fromCredit") === "on";
  const enrolmentId = Number(fd.get("enrolmentId")) || null;
  if (enrolmentId && !(await db.enrolment.findFirst({ where: { id: enrolmentId, studentId: student.id } }))) return { errors: { enrolmentId: ["Choose one of the student's courses"] } };
  const avail = await refundable(db, student.id);
  const problem = refundProblem({ amount, reason, refundable: avail.fees, fromCredit, credit: avail.credit });
  if (problem) return { error: problem };
  let refund;
  try {
    refund = await db.$transaction(async (tx) => {
      // checked again under the lock, in case two people refund at once
      const again = await refundable(tx, student.id);
      const p = refundProblem({ amount, reason, refundable: again.fees, fromCredit, credit: again.credit });
      if (p) throw new FeeError(p);
      return recordRefund(tx, { studentId: student.id, enrolmentId, amount, mode: mode as PaymentMode, reference: text(fd, "reference", 120), reason: reason!, fromCredit, staffId: me.id });
    });
  } catch (e) {
    if (e instanceof FeeError) return { error: e.message };
    throw e;
  }
  await audit({ staffId: me.id, action: "fee.refund", entity: "student", entityId: student.id, changes: { refund: refund.number, amount, mode, reason, ...(fromCredit && { fromCredit: true }) } });
  refreshStudent(student.id);
  return { ok: `Refund ${refund.number} recorded. Print the refund note from the list.` };
}

// ───────────── Payment links ─────────────

export async function createPaymentLinkAction(studentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.edit");
  const student = await findStudent(me, studentId);
  if (!student) return { error: "Student not found." };
  const open = await openInstalments(db, student.id);
  const chosen = fd.getAll("instalment").map(Number).filter((n) => open.some((i) => i.id === n));
  const amount = amountOf(fd);
  const dues = round2(open.reduce((a, i) => a + instalmentBalance(money(i)), 0));
  if (!Number.isFinite(amount) || amount <= 0) return { errors: { amount: ["Enter the amount"] } };
  if (amount > dues + 1e-9) return { errors: { amount: [`The fees due are ${formatINR(dues)}.`] } };
  try {
    const link = await paymentLinkFor({ studentId: student.id, amount, instalmentIds: chosen, createdById: me.id, description: "Course fees" });
    await audit({ staffId: me.id, action: "fee.link", entity: "student", entityId: student.id, changes: { amount, link: link.shortUrl } });
  } catch (e) {
    if (e instanceof FeeError) return { error: e.message };
    throw e;
  }
  refreshStudent(student.id);
  return { ok: "Payment link ready. Send it from the list." };
}

export async function cancelPaymentLinkAction(linkId: number): Promise<FormState> {
  const me = await requireStaff("fees.edit");
  const link = await db.paymentLink.findUnique({ where: { id: linkId } });
  if (!link || !(await findStudent(me, link.studentId))) return { error: "Link not found." };
  if (link.status !== "CREATED") return { error: "This link is no longer open." };
  if (link.razorpayLinkId) await cancelPaymentLink(link.razorpayLinkId);
  await db.paymentLink.update({ where: { id: link.id }, data: { status: "CANCELLED" } });
  refreshStudent(link.studentId);
  return { ok: "Link cancelled." };
}

// ───────────── Discount approvals ─────────────

/**
 * Decide a discount above the counsellor's limit (docs § 8 Discounts). The approver can give the
 * amount asked or less (0 = no discount); either way the admission is confirmed with that discount.
 */
export async function decideDiscount(approvalId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.view");
  const approval = await db.discountApproval.findUnique({
    where: { id: approvalId },
    include: { admission: { include: { enrolment: { include: { batch: { include: { _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } }, course: { select: { name: true } } } }, student: true } }, feePlan: true },
  });
  if (!approval || !(await findStudent(me, approval.admission.studentId))) return { error: "Request not found." };
  if (approval.status !== "PENDING") return { error: "This request was already decided." };
  const asked = toNumber(approval.amount);
  const give = amountOf(fd);
  if (!Number.isFinite(give) || give < 0) return { errors: { amount: ["Enter the discount to give (0 for none)"] } };
  if (give > asked) return { errors: { amount: [`The request was for ${formatINR(asked)}. You can give that or less.`] } };
  const snapshot = approval.admission.enrolment.feeSnapshot as unknown as FeeSnapshot;
  const base = round2(snapshot.courseFee + snapshot.kitFee + snapshot.registrationFee - snapshot.planDiscount);
  const percent = discountPercent(give, base);
  if (!canApproveDiscount(me.role, percent)) return { error: `Your role can approve up to ${me.role.maxDiscountPercent}%. Ask the Owner.` };
  const e = approval.admission.enrolment;
  if (e.batch && !batchHasRoom(e.batch.capacity, e.batch._count.enrolments)) return { error: `${e.batch.name} is full now. Move the student to another batch first (Change batch on their profile).` };
  const note = text(fd, "note", 300);
  const priced = repriceSnapshot(snapshot, give);
  const settings = await getSettings();
  const admittedIso = zonedIsoDate(approval.admission.createdAt, settings.timezone);

  try {
    await db.$transaction(async (tx) => {
      await tx.discountApproval.update({ where: { id: approval.id }, data: { status: give > 0 ? "APPROVED" : "DECLINED", approvedAmount: give, decidedById: me.id, decidedAt: new Date(), note } });
      await tx.enrolment.update({ where: { id: e.id }, data: { status: "ACTIVE", feeSnapshot: priced } });
      await repricePlan(tx, approval.feePlanId, priced, admittedIso, e.startDate ? isoDate(e.startDate) : null, { status: "ACTIVE", ...(give > 0 && { discountApprovedById: me.id }) });
      await tx.admission.update({ where: { id: approval.admissionId }, data: { status: "CONFIRMED" } });
    });
  } catch (err) {
    if (err instanceof FeeError) return { error: err.message };
    throw err;
  }
  await audit({ staffId: me.id, action: "fee.discount.decided", entity: "admission", entityId: approval.admissionId, changes: { asked, given: give, ...(note && { note }) } });
  const student = approval.admission.student;
  if (approval.requestedById && approval.requestedById !== me.id) {
    await notify(approval.requestedById, {
      title: give === asked ? `Discount approved: ${student.name}` : give > 0 ? `Discount of ${formatINR(give)} approved: ${student.name}` : `Discount not approved: ${student.name}`,
      body: `${e.course.name}. The admission is confirmed${give < asked ? ` at ${formatINR(priced.total)}` : ""}. Take the first payment.`,
      url: `/admin/students/${student.id}?tab=fees`,
      icon: "fee",
    });
  }
  revalidatePath("/admin/admissions");
  refreshStudent(student.id);
  return { ok: give > 0 ? "Approved. The admission is confirmed." : "Discount refused. The admission is confirmed without it." };
}

/** Cancel an admission still waiting for its discount approval. */
export async function cancelDraftAdmission(admissionId: number): Promise<FormState> {
  const me = await requireStaff("admissions.edit");
  const a = await db.admission.findUnique({ where: { id: admissionId }, include: { enrolment: true } });
  if (!a || !(await findStudent(me, a.studentId))) return { error: "Admission not found." };
  if (a.status !== "DRAFT") return { error: "Only an admission waiting for approval can be cancelled here." };
  let dropped = false;
  await db.$transaction(async (tx) => {
    await tx.admission.update({ where: { id: a.id }, data: { status: "CANCELLED" } });
    await tx.enrolment.update({ where: { id: a.enrolmentId }, data: { status: "DROPPED" } });
    await tx.discountApproval.updateMany({ where: { admissionId: a.id, status: "PENDING" }, data: { status: "DECLINED", decidedById: me.id, decidedAt: new Date(), note: "Admission cancelled" } });
    await closePlansForDrop(tx, a.studentId);
    const others = await tx.enrolment.count({ where: { studentId: a.studentId, status: { in: ["ACTIVE", "ON_HOLD", "PENDING", "COMPLETED"] } } });
    if (!others) {
      dropped = true;
      await tx.student.update({ where: { id: a.studentId }, data: { status: "DROPPED", statusReason: "Admission cancelled", statusChangedAt: new Date() } });
      await tx.welcomeCode.updateMany({ where: { studentId: a.studentId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    }
  });
  if (dropped) await destroyAllSessions("STUDENT", a.studentId);
  await audit({ staffId: me.id, action: "admission.cancelled", entity: "admission", entityId: a.id });
  revalidatePath("/admin/admissions");
  refreshStudent(a.studentId);
  return { ok: "Admission cancelled." };
}

// ───────────── Cash book ─────────────

/** Cash this staff member took in a branch on a day (not voided). */
async function cashTaken(staffId: number, branchId: number, day: string, tz: string) {
  const from = zonedToUtc(day, "00:00", tz);
  const to = new Date(from.getTime() + 86_400_000);
  const agg = await db.payment.aggregate({ where: { receivedById: staffId, branchId, mode: "CASH", voidedAt: null, receivedAt: { gte: from, lt: to } }, _sum: { amount: true } });
  return toNumber(agg._sum.amount);
}

/** The desk counts its cash at the end of the day; the difference against the payments is logged. */
export async function closeCashDay(_s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.edit");
  const tz = (await getSettings()).timezone;
  const day = String(fd.get("date") ?? "");
  if (!isIsoDate(day) || day > todayIso(tz)) return { errors: { date: ["Choose the day"] } };
  const branchId = Number(fd.get("branchId"));
  const scope = branchScope(me);
  if (!Number.isSafeInteger(branchId) || (scope && !scope.includes(branchId))) return { errors: { branchId: ["Choose your branch"] } };
  const counted = amountOf(fd, "counted");
  if (!Number.isFinite(counted) || counted < 0) return { errors: { counted: ["Enter the cash counted"] } };
  const existing = await db.cashDayClose.findUnique({ where: { branchId_staffId_date: { branchId, staffId: me.id, date: new Date(`${day}T00:00:00Z`) } } });
  if (existing?.confirmedAt) return { error: "This day is already confirmed by the accountant." };
  const expected = await cashTaken(me.id, branchId, day, tz);
  const difference = cashDifference(expected, counted);
  const note = text(fd, "note", 300);
  if (difference !== 0 && !note) return { errors: { note: [`The count is ${difference > 0 ? "over" : "short"} by ${formatINR(Math.abs(difference))}. Say why.`] } };
  await db.cashDayClose.upsert({
    where: { branchId_staffId_date: { branchId, staffId: me.id, date: new Date(`${day}T00:00:00Z`) } },
    create: { branchId, staffId: me.id, date: new Date(`${day}T00:00:00Z`), expected, counted, difference, note },
    update: { expected, counted, difference, note },
  });
  await audit({ staffId: me.id, action: "fee.dayclose", entity: "branch", entityId: branchId, changes: { day, expected, counted, difference, ...(note && { note }) } });
  revalidatePath("/admin/fees/cash-book");
  return { ok: difference === 0 ? "Day closed. The cash matches." : `Day closed with a difference of ${formatINR(difference)}.` };
}

export async function confirmCashDay(closeId: number): Promise<FormState> {
  const me = await requireStaff("fees.delete");
  const close = await db.cashDayClose.findUnique({ where: { id: closeId } });
  const scope = branchScope(me);
  if (!close || (scope && !scope.includes(close.branchId))) return { error: "Not found." };
  if (close.confirmedAt) return { error: "Already confirmed." };
  if (close.staffId === me.id && !me.role.isOwner) return { error: "Someone else confirms your own count." };
  await db.cashDayClose.update({ where: { id: close.id }, data: { confirmedById: me.id, confirmedAt: new Date() } });
  await audit({ staffId: me.id, action: "fee.dayclose.confirmed", entity: "branch", entityId: close.branchId, changes: { day: isoDate(close.date), staffId: close.staffId, difference: toNumber(close.difference) } });
  revalidatePath("/admin/fees/cash-book");
  return { ok: "Confirmed." };
}

// ───────────── Upgrade ─────────────

/**
 * Move an enrolment to a bigger course (docs § 4 Upgrade). The fee difference becomes a new
 * instalment on the same plan; payments so far stay.
 */
export async function upgradeCourse(enrolmentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.edit");
  if (!can(me, "students.edit")) return { error: "You need permission to edit students." };
  const e = await db.enrolment.findUnique({ where: { id: enrolmentId }, include: { course: true, feePlan: { include: { instalments: { select: { sequence: true } } } } } });
  if (!e || !e.feePlan || !(await findStudent(me, e.studentId))) return { error: "Course not found." };
  const courseId = Number(fd.get("courseId"));
  const course = Number.isSafeInteger(courseId) ? await db.course.findFirst({ where: { id: courseId, status: { not: "ARCHIVED" } } }) : null;
  if (!course) return { errors: { courseId: ["Choose the new course"] } };
  const batchId = Number(fd.get("batchId")) || null;
  const batch = batchId ? await db.batch.findUnique({ where: { id: batchId }, include: { _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } }) : null;
  if (batchId && (!batch || batch.courseId !== course.id)) return { errors: { batchId: ["Choose a batch of the new course"] } };
  if (batch && (batch.status === "COMPLETED" || batch.status === "CANCELLED")) return { errors: { batchId: ["That batch is closed"] } };
  if (batch && !batchHasRoom(batch.capacity, batch._count.enrolments)) return { errors: { batchId: [`That batch is full (${batch.capacity} seats)`] } };
  const scope = branchScope(me);
  if (batch && scope && !scope.includes(batch.branchId)) return { errors: { batchId: ["Choose a batch of your branch"] } };
  if (await db.enrolment.findFirst({ where: { studentId: e.studentId, courseId: course.id, status: { in: ["ACTIVE", "ON_HOLD", "PENDING"] } } })) return { errors: { courseId: ["The student already takes this course"] } };

  const tz = (await getSettings()).timezone;
  const dueOn = String(fd.get("dueDate") ?? "") || todayIso(tz);
  if (!isIsoDate(dueOn)) return { errors: { dueDate: ["Choose when the difference is due"] } };
  const old = e.feeSnapshot as unknown as FeeSnapshot;
  const fresh = feeSnapshot({ course, plan: null, kitMode: e.kitMode, discount: old.discount, discountReason: old.discountReason });
  const difference = round2(fresh.total - toNumber(e.feePlan.total));
  const problem = upgradeProblem({ enrolmentStatus: e.status, fromCourseId: e.courseId, toCourseId: course.id, difference });
  if (problem) return { error: problem };
  const reason = text(fd, "reason", 300);
  const label = `Upgrade to ${course.name}`.slice(0, 80);
  const snapshot: FeeSnapshot = { ...fresh, plan: `${old.plan} + upgrade`.slice(0, 80), kind: old.kind, parts: [...old.parts, { label, percent: 0, due: "DATE", days: 0, amount: difference }] };

  await db.$transaction(async (tx) => {
    const notStarted = !e.startDate || e.startDate > new Date();
    await tx.enrolment.update({
      where: { id: e.id },
      data: { courseId: course.id, mode: course.mode, feeSnapshot: snapshot, batchId: batch?.id ?? null,...(batch && notStarted && { startDate: batch.startDate }) },
    });
    await tx.feePlan.update({
      where: { id: e.feePlan!.id },
      data: { templateName: snapshot.plan, courseFee: fresh.courseFee, kitFee: fresh.kitFee, registrationFee: fresh.registrationFee, taxableAmount: fresh.taxable, gstAmount: fresh.gst, gstRate: fresh.gstRate, gstInclusive: fresh.gstInclusive, total: fresh.total },
    });
    await tx.feeInstalment.create({
      data: { feePlanId: e.feePlan!.id, sequence: Math.max(0, ...e.feePlan!.instalments.map((i) => i.sequence)) + 1, label, dueRule: "DATE", dueDate: new Date(`${dueOn}T00:00:00Z`), amount: difference },
    });
    await tx.enrolmentChange.create({ data: { enrolmentId: e.id, kind: "UPGRADE", fromCourseId: e.courseId, toCourseId: course.id, fromBatchId: e.batchId, toBatchId: batch?.id ?? null, feeDifference: difference, reason, staffId: me.id } });
    if (batch) {
      const student = await tx.student.findUniqueOrThrow({ where: { id: e.studentId } });
      if (student.branchId !== batch.branchId) await tx.student.update({ where: { id: student.id }, data: { branchId: batch.branchId } });
    }
  });
  await audit({ staffId: me.id, action: "student.upgrade", entity: "student", entityId: e.studentId, changes: { course: [e.course.name, course.name], feeDifference: difference, ...(reason && { reason }) } });
  refreshStudent(e.studentId);
  if (batch) revalidatePath(`/admin/batches/${batch.id}`);
  return { ok: `Upgraded to ${course.name}. ${formatINR(difference)} added to the fees.` };
}
