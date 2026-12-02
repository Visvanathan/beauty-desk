import "server-only";
import { db } from "@/lib/db";
import { newToken, hashToken } from "@/lib/auth/tokens";
import { dateOnly, isoDate, todayIso, zonedIsoDate } from "@/lib/dates";
import { esc, sendMail } from "@/lib/mail";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { siteUrl } from "@/modules/crm/poster-qr";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import { createPaymentLink, razorpayConfigured, RazorpayError } from "@/modules/payments/razorpay";
import type { FeeSnapshot } from "@/modules/admissions/rules";
import { Prisma } from "@/generated/prisma/client";
import type { PaymentMode } from "@/generated/prisma/enums";
import { receiptCode } from "./codes";
import {
  allocatePayment,
  buildInstalments,
  feeSummary,
  fyLabel,
  instalmentBalance,
  instalmentStatus,
  isInterState,
  receiptCounterKey,
  receiptGst,
  receiptNumber,
  refundCounterKey,
  refundNumber,
  reopenedStatus,
  round2,
  voidCreditProblem,
} from "./rules";

type Tx = Prisma.TransactionClient;
type Client = Tx | typeof db;

/** A problem the staff member (or student) should read. Thrown inside transactions, caught by the action. */
export class FeeError extends Error {}

const money = (i: { amount: unknown; paidAmount: unknown; lateFee: unknown; lateFeeWaived: boolean }) => ({
  amount: toNumber(i.amount as never),
  paidAmount: toNumber(i.paidAmount as never),
  lateFee: toNumber(i.lateFee as never),
  lateFeeWaived: i.lateFeeWaived,
});

/** One student's money changes one at a time (payments, voids, refunds): lock the student row. */
export async function lockStudent(tx: Tx, studentId: number) {
  await tx.$queryRaw`SELECT id FROM students WHERE id = ${studentId} FOR UPDATE`;
}

// ───────────── Plans ─────────────

function planFields(s: FeeSnapshot) {
  return {
    templateName: s.plan.slice(0, 80),
    kind: s.kind.slice(0, 20),
    courseFee: s.courseFee,
    kitFee: s.kitFee,
    registrationFee: s.registrationFee,
    planDiscount: s.planDiscount,
    discountAmount: s.discount,
    discountReason: s.discountReason,
    gstRate: s.gstRate,
    gstInclusive: s.gstInclusive,
    taxableAmount: s.taxable,
    gstAmount: s.gst,
    total: s.total,
  };
}

/** The fee plan and instalments of a new enrolment, from its frozen fee terms. */
export async function createFeePlan(tx: Tx, input: { enrolmentId: number; snapshot: FeeSnapshot; admittedIso: string; startIso: string | null; status: "ACTIVE" | "PENDING_APPROVAL" }) {
  const drafts = buildInstalments(input.snapshot, input.admittedIso, input.startIso);
  return tx.feePlan.create({
    data: {
      enrolmentId: input.enrolmentId,
      ...planFields(input.snapshot),
      status: input.status,
      instalments: { create: drafts.map((d) => ({ ...d, dueDate: dateOnly(d.dueDate) })) },
    },
  });
}

/** New fee terms on a plan with no payments yet (a discount approval): its instalments are made again. */
export async function repricePlan(tx: Tx, planId: number, snapshot: FeeSnapshot, admittedIso: string, startIso: string | null, extra: Prisma.FeePlanUpdateInput = {}) {
  const paid = await tx.feeInstalment.count({ where: { feePlanId: planId, paidAmount: { gt: 0 } } });
  if (paid) throw new FeeError("This fee plan already has payments, so its amounts can't change.");
  await tx.feeInstalment.deleteMany({ where: { feePlanId: planId } });
  const drafts = buildInstalments(snapshot, admittedIso, startIso);
  await tx.feePlan.update({
    where: { id: planId },
    data: { ...planFields(snapshot), ...extra, instalments: { create: drafts.map((d) => ({ ...d, dueDate: dateOnly(d.dueDate) })) } },
  });
}

/** The course start moved (a transfer before the course began): instalments counted from the start move with it. */
export async function shiftStartDueDates(tx: Tx, enrolmentId: number, startIso: string) {
  const plan = await tx.feePlan.findUnique({ where: { enrolmentId }, include: { instalments: { where: { dueRule: "AFTER_START", status: { in: ["DUE", "PART_PAID"] } } } } });
  for (const i of plan?.instalments ?? []) {
    const due = new Date(Date.parse(`${startIso}T00:00:00Z`) + i.dueDays * 86_400_000);
    await tx.feeInstalment.update({ where: { id: i.id }, data: { dueDate: due } });
  }
}

/** Dropping: plans close, unpaid instalments are cancelled (paid money stays recorded). Open payment links are cancelled. */
export async function closePlansForDrop(tx: Tx, studentId: number) {
  const plans = await tx.feePlan.findMany({ where: { enrolment: { studentId, status: "DROPPED" }, status: { not: "CLOSED" } }, select: { id: true } });
  const ids = plans.map((p) => p.id);
  if (!ids.length) return;
  await tx.feePlan.updateMany({ where: { id: { in: ids } }, data: { status: "CLOSED" } });
  await tx.feeInstalment.updateMany({ where: { feePlanId: { in: ids }, status: { in: ["DUE", "PART_PAID"] } }, data: { status: "CANCELLED" } });
  await tx.paymentLink.updateMany({ where: { studentId, status: "CREATED" }, data: { status: "CANCELLED" } });
}

/** Made active again after dropping: closed plans of the courses now active reopen, with their instalments. */
export async function reopenPlans(tx: Tx, studentId: number) {
  const plans = await tx.feePlan.findMany({ where: { enrolment: { studentId, status: { in: ["ACTIVE", "ON_HOLD"] } }, status: "CLOSED" }, include: { instalments: { where: { status: "CANCELLED" } } } });
  for (const p of plans) {
    await tx.feePlan.update({ where: { id: p.id }, data: { status: "ACTIVE" } });
    for (const i of p.instalments) await tx.feeInstalment.update({ where: { id: i.id }, data: { status: reopenedStatus(money(i)) } });
  }
}

// ───────────── Reading ─────────────

/** Unpaid instalments the student can pay now (plans that are active), oldest first. */
export async function openInstalments(c: Client, studentId: number) {
  return c.feeInstalment.findMany({
    where: { status: { in: ["DUE", "PART_PAID"] }, feePlan: { status: "ACTIVE", enrolment: { studentId } } },
    orderBy: [{ dueDate: "asc" }, { feePlanId: "asc" }, { sequence: "asc" }],
    include: { feePlan: { select: { id: true, gstRate: true, enrolment: { select: { course: { select: { name: true } } } } } } },
  });
}

export async function creditBalance(c: Client, studentId: number): Promise<number> {
  const agg = await c.studentCredit.aggregate({ where: { studentId }, _sum: { amount: true } });
  return toNumber(agg._sum.amount);
}

/** Fees paid that can still be refunded: money received (not from credit, not voided), less refunds and the credit still held. */
export async function refundable(c: Client, studentId: number): Promise<{ fees: number; credit: number }> {
  const [paid, refunded, credit] = await Promise.all([
    c.payment.aggregate({ where: { studentId, voidedAt: null, mode: { not: "CREDIT" } }, _sum: { amount: true } }),
    c.refund.aggregate({ where: { studentId }, _sum: { amount: true } }),
    creditBalance(c, studentId),
  ]);
  return { fees: Math.max(0, round2(toNumber(paid._sum.amount) - toNumber(refunded._sum.amount) - credit)), credit };
}

/** Everything the student's Fees tab, the collect screen and the portal show. */
export async function studentFees(studentId: number, tz: string) {
  const [plans, payments, refunds, credit] = await Promise.all([
    db.feePlan.findMany({
      where: { enrolment: { studentId } },
      orderBy: { createdAt: "desc" },
      include: {
        instalments: { orderBy: { sequence: "asc" } },
        enrolment: { select: { id: true, status: true, course: { select: { name: true } }, batch: { select: { name: true } } } },
        approvals: { where: { status: "PENDING" }, select: { id: true, amount: true } },
      },
    }),
    db.payment.findMany({ where: { studentId }, orderBy: { receivedAt: "desc" }, include: { receipt: true, allocations: { select: { instalmentId: true, amount: true } } } }),
    db.refund.findMany({ where: { studentId }, orderBy: { paidAt: "desc" } }),
    creditBalance(db, studentId),
  ]);
  const today = todayIso(tz);
  const active = plans.filter((p) => p.status === "ACTIVE");
  const summary = feeSummary(
    active.flatMap((p) => p.instalments.map((i) => ({ ...money(i), status: i.status, dueDate: isoDate(i.dueDate) }))),
    today,
  );
  return { plans, payments, refunds, credit, summary, today };
}

/** Fee balance and overdue per student (students list, overview). */
export async function feeSummaries(studentIds: number[], tz: string) {
  if (!studentIds.length) return new Map<number, ReturnType<typeof feeSummary>>();
  const rows = await db.feeInstalment.findMany({
    where: { feePlan: { status: "ACTIVE", enrolment: { studentId: { in: studentIds } } } },
    select: { amount: true, paidAmount: true, lateFee: true, lateFeeWaived: true, status: true, dueDate: true, feePlan: { select: { enrolment: { select: { studentId: true } } } } },
  });
  const today = todayIso(tz);
  const by = new Map<number, typeof rows>();
  for (const r of rows) {
    const id = r.feePlan.enrolment.studentId;
    by.set(id, [...(by.get(id) ?? []), r]);
  }
  return new Map([...by].map(([id, list]) => [id, feeSummary(list.map((i) => ({ ...money(i), status: i.status, dueDate: isoDate(i.dueDate) })), today)]));
}

// ───────────── Payments and receipts ─────────────

export type PaymentInput = {
  studentId: number;
  amount: number;
  mode: PaymentMode;
  reference?: string | null;
  note?: string | null;
  receivedById?: number | null;
  receivedAt?: Date;
  /** instalments to pay first (by hand); the rest goes oldest first */
  chosen?: number[];
  razorpayPaymentId?: string | null;
  paymentLinkId?: number | null;
};

/**
 * Take a payment (docs § 8 Payments): split it over the instalments (chosen first, then oldest),
 * keep any overpayment as credit, and make the numbered receipt with its GST break-up.
 * Run inside a transaction; the student row is locked so two desks can't allocate the same instalment.
 */
export async function recordPayment(tx: Tx, input: PaymentInput) {
  await lockStudent(tx, input.studentId);
  const settings = await getSettings();
  const tz = settings.timezone;
  const student = await tx.student.findUniqueOrThrow({ where: { id: input.studentId }, include: { branch: true } });
  const rows = await openInstalments(tx, student.id);
  const open = rows.map((r) => ({ id: r.id, dueDate: isoDate(r.dueDate), sequence: r.sequence, planId: r.feePlanId, balance: instalmentBalance(money(r)) }));
  const dues = round2(open.reduce((a, b) => a + b.balance, 0));
  const amount = round2(input.amount);
  if (input.mode === "CREDIT") {
    const credit = await creditBalance(tx, student.id);
    if (amount > credit + 1e-9) throw new FeeError(`The credit balance is only ${formatINR(credit)}.`);
    if (amount > dues + 1e-9) throw new FeeError("Credit can only pay fees that are due.");
  }
  const { allocations, leftover } = allocatePayment(amount, open, input.chosen ?? []);

  const payment = await tx.payment.create({
    data: {
      studentId: student.id,
      branchId: student.branchId,
      amount,
      mode: input.mode,
      reference: input.reference?.trim().slice(0, 120) || null,
      note: input.note?.trim().slice(0, 300) || null,
      razorpayPaymentId: input.razorpayPaymentId ?? null,
      paymentLinkId: input.paymentLinkId ?? null,
      receivedById: input.receivedById ?? null,
      receivedAt: input.receivedAt ?? new Date(),
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const a of allocations) {
    const row = byId.get(a.instalmentId)!;
    const m = money(row);
    const paidAmount = round2(m.paidAmount + a.amount);
    await tx.paymentAllocation.create({ data: { paymentId: payment.id, instalmentId: a.instalmentId, amount: a.amount } });
    await tx.feeInstalment.update({ where: { id: row.id }, data: { paidAmount, status: instalmentStatus({ ...m, paidAmount }) } });
  }
  if (leftover > 0) await tx.studentCredit.create({ data: { studentId: student.id, amount: leftover, source: "OVERPAYMENT", paymentId: payment.id, createdById: input.receivedById ?? null, note: "More than the fees due" } });
  if (input.mode === "CREDIT") await tx.studentCredit.create({ data: { studentId: student.id, amount: -amount, source: "USED", paymentId: payment.id, createdById: input.receivedById ?? null } });

  // receipt: number per branch and financial year of the day it is issued
  const fy = fyLabel(todayIso(tz));
  const counter = await tx.counter.upsert({ where: { key: receiptCounterKey(student.branchId, fy) }, create: { key: receiptCounterKey(student.branchId, fy), value: 1 }, update: { value: { increment: 1 } } });
  const gst = receiptGst(
    [...allocations.map((a) => ({ amount: a.amount, rate: toNumber(byId.get(a.instalmentId)!.feePlan.gstRate) })), ...(leftover > 0 ? [{ amount: leftover, rate: 0 }] : [])],
    isInterState(settings.gst_state, student.state),
  );
  const allocated = new Map(allocations.map((a) => [a.instalmentId, a.amount]));
  const remaining = open.map((o) => ({ ...o, balance: round2(o.balance - (allocated.get(o.id) ?? 0)) })).filter((o) => o.balance > 0);
  const nonce = newToken(16);
  const receipt = await tx.receipt.create({
    data: {
      number: receiptNumber(student.branch.code, fy, counter.value),
      branchId: student.branchId,
      studentId: student.id,
      paymentId: payment.id,
      nonce,
      codeHash: hashToken(receiptCode(nonce)),
      amount,
      ...gst,
      balanceAfter: round2(remaining.reduce((a, b) => a + b.balance, 0)),
      nextDueDate: remaining.length ? dateOnly(remaining.map((r) => r.dueDate).sort()[0]) : null,
    },
  });
  if (input.paymentLinkId) await tx.paymentLink.update({ where: { id: input.paymentLinkId }, data: { status: "PAID", paymentId: payment.id } });
  return { payment, receipt, leftover, allocated: round2(amount - leftover) };
}

/** Void a receipt (docs § 8 Receipts): the number stays, marked VOID; the payment's allocations and credit are undone. */
export async function voidReceipt(tx: Tx, receiptId: number, reason: string, staffId: number) {
  const receipt = await tx.receipt.findUnique({ where: { id: receiptId }, include: { payment: { include: { allocations: { include: { instalment: true } }, credits: true } } } });
  if (!receipt) throw new FeeError("Receipt not found.");
  await lockStudent(tx, receipt.studentId);
  if (receipt.voidedAt) throw new FeeError("This receipt is already void.");
  const fromPayment = round2(receipt.payment.credits.reduce((a, c) => a + toNumber(c.amount), 0));
  const problem = voidCreditProblem(await creditBalance(tx, receipt.studentId), fromPayment);
  if (problem) throw new FeeError(problem);
  for (const a of receipt.payment.allocations) {
    const m = money(a.instalment);
    const paidAmount = Math.max(0, round2(m.paidAmount - toNumber(a.amount)));
    await tx.feeInstalment.update({ where: { id: a.instalmentId }, data: { paidAmount, status: instalmentStatus({ ...m, paidAmount, status: a.instalment.status }) } });
  }
  await tx.studentCredit.deleteMany({ where: { paymentId: receipt.paymentId } });
  const now = new Date();
  await tx.payment.update({ where: { id: receipt.paymentId }, data: { voidedAt: now } });
  await tx.receipt.update({ where: { id: receipt.id }, data: { voidedAt: now, voidReason: reason.slice(0, 300), voidedById: staffId } });
  return receipt;
}

/** A refund with its own number. From credit: the credit balance goes down too. */
export async function recordRefund(tx: Tx, input: { studentId: number; enrolmentId: number | null; amount: number; mode: PaymentMode; reference: string | null; reason: string; fromCredit: boolean; staffId: number }) {
  await lockStudent(tx, input.studentId);
  const tz = (await getSettings()).timezone;
  const student = await tx.student.findUniqueOrThrow({ where: { id: input.studentId }, include: { branch: true } });
  const fy = fyLabel(todayIso(tz));
  const counter = await tx.counter.upsert({ where: { key: refundCounterKey(student.branchId, fy) }, create: { key: refundCounterKey(student.branchId, fy), value: 1 }, update: { value: { increment: 1 } } });
  const refund = await tx.refund.create({
    data: {
      number: refundNumber(student.branch.code, fy, counter.value),
      branchId: student.branchId,
      studentId: student.id,
      enrolmentId: input.enrolmentId,
      amount: round2(input.amount),
      mode: input.mode,
      reference: input.reference,
      reason: input.reason.slice(0, 300),
      fromCredit: input.fromCredit,
      approvedById: input.staffId,
    },
  });
  if (input.fromCredit) await tx.studentCredit.create({ data: { studentId: student.id, amount: -round2(input.amount), source: "REFUNDED", refundId: refund.id, createdById: input.staffId } });
  return refund;
}

/** The public link of a receipt (verify page). */
export async function receiptUrl(nonce: string) {
  return `${await siteUrl()}/verify/receipt/${receiptCode(nonce)}`;
}

/**
 * After a payment: email and / or WhatsApp the receipt (Settings → Fees). Never throws.
 */
export async function sendReceipt(receiptId: number) {
  try {
    const settings = await getSettings();
    const r = await db.receipt.findUnique({ where: { id: receiptId }, include: { student: true } });
    if (!r || r.voidedAt) return;
    const url = await receiptUrl(r.nonce);
    const first = r.student.name.split(" ")[0];
    let sent = false;
    if (settings.fee_receipt_email && r.student.email) {
      const lines = [`Hi ${first},`, "", `We received ${formatINR(r.amount)}. Receipt ${r.number}.`, toNumber(r.balanceAfter) > 0 ? `Balance: ${formatINR(r.balanceAfter)}${r.nextDueDate ? `, next due ${isoDate(r.nextDueDate)}` : ""}.` : "Your fees are fully paid.", "", `View the receipt: ${url}`, "", settings.academy_name];
      sent = (await sendMail({
        to: r.student.email,
        subject: `Receipt ${r.number} · ${settings.academy_name}`,
        text: lines.join("\n"),
        html: lines.map((l) => (l ? `<p>${l.startsWith("View") ? `<a href="${esc(url)}">View the receipt</a>` : esc(l)}</p>` : "")).join(""),
        fromName: settings.academy_name,
      })) || sent;
    }
    if (settings.fee_receipt_whatsapp && r.student.whatsappConsent) {
      const res = await sendWhatsApp({
        phone: r.student.phone,
        kind: "fee_receipt",
        template: { name: settings.fee_receipt_template, params: [first, formatINR(r.amount), r.number, url] },
        summary: `Receipt ${r.number} for ${formatINR(r.amount)}`,
        dedupeKey: `receipt:${r.id}`,
      });
      sent = sent || res.status === "sent";
    }
    if (sent) await db.receipt.update({ where: { id: r.id }, data: { sentAt: new Date() } });
  } catch (e) {
    console.error("[fees] could not send receipt", receiptId, e);
  }
}

// ───────────── Payment links ─────────────

/**
 * A Razorpay payment link for a student (staff's "Payment link", the portal's Pay now, reminders).
 * An open link for the same instalments and amount is reused.
 */
export async function paymentLinkFor(input: { studentId: number; amount: number; instalmentIds: number[]; createdById: number | null; description: string }) {
  if (!razorpayConfigured()) throw new FeeError("Online payments aren't set up. Add the Razorpay keys in .env.");
  const amount = round2(input.amount);
  if (amount < 1) throw new FeeError("The amount must be at least ₹1.");
  const settings = await getSettings();
  const now = new Date();
  const open = await db.paymentLink.findFirst({ where: { studentId: input.studentId, status: "CREATED", expiresAt: { gt: new Date(now.getTime() + 3_600_000) }, shortUrl: { not: null } }, orderBy: { createdAt: "desc" } });
  if (open && toNumber(open.amount) === amount && [...open.instalmentIds].sort().join() === [...input.instalmentIds].sort().join()) return open;
  const student = await db.student.findUniqueOrThrow({ where: { id: input.studentId } });
  const days = Math.min(30, Math.max(1, Number(settings.payment_link_days) || 7));
  const row = await db.paymentLink.create({
    data: { studentId: student.id, amount, instalmentIds: input.instalmentIds, reference: `BD${newToken(9)}`.slice(0, 40), expiresAt: new Date(now.getTime() + days * 86_400_000), createdById: input.createdById },
  });
  try {
    const link = await createPaymentLink({
      amount,
      reference: row.reference,
      description: `${input.description} · ${student.admissionNo}`,
      customer: { name: student.name, contact: student.phone, email: student.email },
      expiresAt: row.expiresAt,
      callbackUrl: `${await siteUrl()}/pay/return`,
      notes: { student: student.admissionNo, academy: settings.academy_name.slice(0, 200) },
    });
    return db.paymentLink.update({ where: { id: row.id }, data: { razorpayLinkId: link.id, shortUrl: link.shortUrl } });
  } catch (e) {
    await db.paymentLink.delete({ where: { id: row.id } });
    if (e instanceof RazorpayError) throw new FeeError(e.message);
    throw e;
  }
}

/**
 * Record a paid link (callback or webhook, whichever is first). The Razorpay payment id is unique,
 * so the second call finds the payment already there. Returns the receipt.
 */
export async function recordLinkPayment(razorpayLinkId: string, razorpayPaymentId: string, paidAmount?: number) {
  const existing = await db.payment.findUnique({ where: { razorpayPaymentId }, include: { receipt: true } });
  if (existing) return existing.receipt;
  const link = await db.paymentLink.findUnique({ where: { razorpayLinkId } });
  if (!link) return null;
  try {
    const result = await db.$transaction((tx) =>
      recordPayment(tx, {
        studentId: link.studentId,
        amount: paidAmount && paidAmount > 0 ? paidAmount : toNumber(link.amount),
        mode: "RAZORPAY",
        reference: razorpayPaymentId,
        razorpayPaymentId,
        paymentLinkId: link.id,
        chosen: link.instalmentIds,
        receivedById: link.createdById,
      }),
    );
    await sendReceipt(result.receipt.id);
    return result.receipt;
  } catch (e) {
    // the webhook and the callback arrived together: the other one recorded it
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return (await db.payment.findUnique({ where: { razorpayPaymentId }, include: { receipt: true } }))?.receipt ?? null;
    }
    throw e;
  }
}

/** The academy's date of a moment (for cash book days). */
export const dayOf = (at: Date, tz: string) => zonedIsoDate(at, tz);
