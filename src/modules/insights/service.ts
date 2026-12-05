import "server-only";
import { db } from "@/lib/db";
import { addDays, isoDate, zonedIsoDate, zonedToUtc } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { branchScope, type StaffWithRole } from "@/modules/team/access";
import { daysOverdue, instalmentBalance } from "@/modules/fees/rules";
import type { Prisma } from "@/generated/prisma/client";
import { billTakings, courseCosts, type Period, type PayType } from "./rules";

/**
 * Reads for the founder dashboard and reports (docs/modules/05-founder-dashboard.md).
 * Every figure follows § 12 Definitions; the maths is in ./rules.
 */

export const STREAMS = { fees: "Course fees", online: "Online sales", bookings: "Bookings" } as const;
export type Stream = keyof typeof STREAMS;

/** Which branches a view covers. Bookings bills have no branch, so they count only in an all-branch view. */
export type Scope = { branchIds: number[] | null; bookings: boolean };

/** The scope for a staff member and the branch they picked (ignored when outside their branches). */
export async function insightScope(me: StaffWithRole, branchParam: unknown) {
  const allowed = branchScope(me);
  const branches = await db.branch.findMany({ where: { isActive: true, ...(allowed && { id: { in: allowed } }) }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });
  const picked = branches.find((b) => b.id === Number(branchParam))?.id ?? null;
  const scope: Scope = { branchIds: picked ? [picked] : allowed, bookings: !picked && !allowed };
  return { scope, branches, branchId: picked };
}

const inBranch = (s: Scope) => (s.branchIds ? { branchId: { in: s.branchIds } } : {});
const dateFilter = (p: Period) => ({ gte: new Date(`${p.fromIso}T00:00:00Z`), lte: new Date(`${p.toIso}T00:00:00Z`) });

export type MoneyRow = { day: string; stream: Stream; mode: string; amount: number };

/**
 * Money in for a period, one row per payment, refund (negative) or bill, by the academy's day.
 * Online sales are the payments made by an online order; refunds on an online order's enrolment count against online.
 */
export async function moneyIn(p: Period, s: Scope, tz: string): Promise<MoneyRow[]> {
  const [payments, refunds, bills] = await Promise.all([
    db.payment.findMany({ where: { ...inBranch(s), voidedAt: null, mode: { not: "CREDIT" }, receivedAt: { gte: p.from, lt: p.to } }, select: { amount: true, mode: true, receivedAt: true, receipt: { select: { id: true } } } }),
    db.refund.findMany({ where: { ...inBranch(s), fromCredit: false, paidAt: { gte: p.from, lt: p.to } }, select: { amount: true, mode: true, paidAt: true, enrolment: { select: { order: { select: { id: true } } } } } }),
    s.bookings ? db.parlourBill.findMany({ where: { createdAt: { gte: p.from, lt: p.to } }, select: { total: true, voucherUsed: true, mode: true, createdAt: true } }) : [],
  ]);
  const receiptIds = payments.flatMap((x) => (x.receipt ? [x.receipt.id] : []));
  const online = new Set(
    receiptIds.length ? (await db.onlineOrder.findMany({ where: { receiptId: { in: receiptIds } }, select: { receiptId: true } })).map((o) => o.receiptId) : [],
  );
  return [
    ...payments.map((x) => ({ day: zonedIsoDate(x.receivedAt, tz), stream: (x.receipt && online.has(x.receipt.id) ? "online" : "fees") as Stream, mode: x.mode, amount: toNumber(x.amount) })),
    ...refunds.map((r) => ({ day: zonedIsoDate(r.paidAt, tz), stream: (r.enrolment?.order ? "online" : "fees") as Stream, mode: r.mode, amount: -toNumber(r.amount) })),
    ...bills.map((b) => ({ day: zonedIsoDate(b.createdAt, tz), stream: "bookings" as Stream, mode: b.mode, amount: billTakings({ total: toNumber(b.total), voucherUsed: toNumber(b.voucherUsed) }) })),
  ];
}

export type ExpenseRow = { day: string; categoryId: number; category: string; branch: string | null; amount: number; gst: number };

/** Confirmed expenses in a period. In a one-branch view, academy-wide expenses (no branch) are left out. */
export async function expensesIn(p: Period, s: Scope): Promise<ExpenseRow[]> {
  const rows = await db.expense.findMany({
    where: { status: "CONFIRMED", date: dateFilter(p), ...(s.branchIds && { branchId: { in: s.branchIds } }) },
    select: { date: true, amount: true, gst: true, categoryId: true, category: { select: { name: true } }, branch: { select: { name: true } } },
  });
  return rows.map((e) => ({ day: isoDate(e.date), categoryId: e.categoryId, category: e.category.name, branch: e.branch?.name ?? null, amount: toNumber(e.amount), gst: toNumber(e.gst) }));
}

/** Enquiries, admissions and cohort conversion for a period (course enquiries only). */
export async function academyCounts(p: Period, s: Scope) {
  const leadWhere: Prisma.LeadWhereInput = { type: "ACADEMY", createdAt: { gte: p.from, lt: p.to }, ...inBranch(s) };
  const [enquiries, won, admissions, online] = await Promise.all([
    db.lead.count({ where: leadWhere }),
    db.lead.count({ where: { ...leadWhere, stage: { isWon: true } } }),
    db.admission.count({ where: { status: "CONFIRMED", createdAt: { gte: p.from, lt: p.to }, ...(s.branchIds && { student: { branchId: { in: s.branchIds } } }) } }),
    db.onlineOrder.findMany({ where: { status: { in: ["PAID", "REFUNDED"] }, paidAt: { gte: p.from, lt: p.to }, ...(s.branchIds && { course: { branches: { some: { branchId: { in: s.branchIds } } } } }) }, select: { enrolmentIds: true } }),
  ]);
  return { enquiries, won, admissions: admissions + online.reduce((n, o) => n + Math.max(1, o.enrolmentIds.length), 0) };
}

export type DueRow = { studentId: number; name: string; phone: string; course: string; balance: number; due: string; days: number };

/** Unpaid instalments due on or before a day (default: today), one row each. */
export async function unpaidInstalments(s: Scope, today: string, until = today): Promise<DueRow[]> {
  const rows = await db.feeInstalment.findMany({
    where: {
      status: { in: ["DUE", "PART_PAID"] },
      dueDate: { lte: new Date(`${until}T00:00:00Z`) },
      feePlan: { status: "ACTIVE", enrolment: { student: { archivedAt: null, ...inBranch(s) } } },
    },
    select: { amount: true, paidAmount: true, lateFee: true, lateFeeWaived: true, dueDate: true, feePlan: { select: { enrolment: { select: { course: { select: { name: true } }, student: { select: { id: true, name: true, phone: true } } } } } } },
  });
  return rows
    .map((r) => {
      const due = isoDate(r.dueDate);
      const st = r.feePlan.enrolment.student;
      return {
        studentId: st.id,
        name: st.name,
        phone: st.phone,
        course: r.feePlan.enrolment.course.name,
        balance: instalmentBalance({ amount: toNumber(r.amount), paidAmount: toNumber(r.paidAmount), lateFee: toNumber(r.lateFee), lateFeeWaived: r.lateFeeWaived }),
        due,
        days: daysOverdue(due, today),
      };
    })
    .filter((r) => r.balance > 0);
}

/** Overdue balances added up per student, biggest first. */
export function topOverdue(rows: DueRow[], today: string, limit = 5) {
  const by = new Map<number, { studentId: number; name: string; phone: string; course: string; balance: number; days: number }>();
  for (const r of rows.filter((x) => x.due < today)) {
    const cur = by.get(r.studentId) ?? { ...r, balance: 0, days: 0 };
    cur.balance += r.balance;
    cur.days = Math.max(cur.days, r.days);
    by.set(r.studentId, cur);
  }
  return [...by.values()].sort((a, b) => b.balance - a.balance).slice(0, limit);
}

/** Batches starting in the next 30 days, with seats filled. */
export async function upcomingBatches(s: Scope, today: string) {
  const rows = await db.batch.findMany({
    where: { status: { in: ["PLANNED", "OPEN"] }, startDate: { gte: new Date(`${today}T00:00:00Z`), lte: new Date(`${addDays(today, 30)}T00:00:00Z`) }, ...inBranch(s) },
    orderBy: { startDate: "asc" },
    take: 8,
    select: { id: true, name: true, startDate: true, capacity: true, course: { select: { name: true } }, _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } } } } } },
  });
  return rows.map((b) => ({ id: b.id, name: b.name, course: b.course.name, start: isoDate(b.startDate), capacity: b.capacity, filled: b._count.enrolments }));
}

/** GST on receipts (course fees and online sales) and on bookings bills in a period. Voided receipts are left out. */
export async function gstIn(p: Period, s: Scope) {
  const [r, b] = await Promise.all([
    db.receipt.aggregate({ where: { ...inBranch(s), voidedAt: null, createdAt: { gte: p.from, lt: p.to } }, _sum: { taxable: true, cgst: true, sgst: true, igst: true } }),
    s.bookings ? db.parlourBill.aggregate({ where: { createdAt: { gte: p.from, lt: p.to }, gst: { gt: 0 } }, _sum: { gst: true, total: true } }) : null,
  ]);
  const bookingsGst = toNumber(b?._sum.gst);
  return {
    receipts: { taxable: toNumber(r._sum.taxable), cgst: toNumber(r._sum.cgst), sgst: toNumber(r._sum.sgst), igst: toNumber(r._sum.igst) },
    // bookings bills are local sales: GST split equally into CGST and SGST
    bookings: { taxable: toNumber(b?._sum.total) - bookingsGst, cgst: bookingsGst / 2, sgst: bookingsGst / 2, igst: 0 },
  };
}

/** Course performance for a period: admissions, revenue, trainer cost and fill (docs § 6). */
export async function coursePerformance(p: Period, s: Scope, now: Date, tz: string) {
  const studentScope = s.branchIds ? { student: { branchId: { in: s.branchIds } } } : {};
  const [courses, admissions, allocations, sessions, ended, trainers, batches] = await Promise.all([
    db.course.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, mode: true } }),
    db.enrolment.findMany({
      where: { ...studentScope, status: { not: "PENDING" }, OR: [{ admission: { status: "CONFIRMED", createdAt: { gte: p.from, lt: p.to } } }, { order: { paidAt: { gte: p.from, lt: p.to } } }] },
      select: { courseId: true, feePlan: { select: { total: true, discountAmount: true } } },
    }),
    db.paymentAllocation.findMany({
      where: { payment: { voidedAt: null, receivedAt: { gte: p.from, lt: p.to }, ...inBranch(s) } },
      select: { amount: true, instalment: { select: { feePlan: { select: { enrolment: { select: { courseId: true, batch: { select: { trainers: { where: { role: "LEAD" }, select: { trainerId: true } } } } } } } } } } },
    }),
    db.classSession.findMany({
      where: { status: { not: "CANCELLED" }, trainerId: { not: null }, endAt: { lte: now }, startAt: { gte: p.from, lt: p.to }, batch: inBranch(s) },
      select: { trainerId: true, startAt: true, endAt: true, batch: { select: { courseId: true } } },
    }),
    db.batch.findMany({ where: { endDate: dateFilter(p), status: { not: "CANCELLED" }, ...inBranch(s) }, select: { courseId: true, trainers: { where: { role: "LEAD" }, select: { trainerId: true } } } }),
    db.trainer.findMany({ select: { id: true, payType: true, payAmount: true } }),
    db.batch.findMany({
      where: { status: { in: ["OPEN", "RUNNING"] }, ...inBranch(s) },
      select: { courseId: true, capacity: true, _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } } } } } },
    }),
  ]);
  const costs = courseCosts({
    trainers: trainers.map((t) => ({ id: t.id, payType: t.payType as PayType, rate: toNumber(t.payAmount) })),
    sessions: sessions.map((x) => ({ trainerId: x.trainerId!, courseId: x.batch.courseId, hours: (x.endAt.getTime() - x.startAt.getTime()) / 3_600_000, month: zonedIsoDate(x.startAt, tz).slice(0, 7) })),
    batchesEnded: ended.flatMap((b) => b.trainers.map((t) => ({ trainerId: t.trainerId, courseId: b.courseId }))),
    fees: allocations.flatMap((a) => {
      const e = a.instalment.feePlan.enrolment;
      return (e.batch?.trainers ?? []).map((t) => ({ trainerId: t.trainerId, courseId: e.courseId, amount: toNumber(a.amount) }));
    }),
  });
  return courses.map((c) => {
    const adm = admissions.filter((a) => a.courseId === c.id);
    const billed = adm.reduce((n, a) => n + toNumber(a.feePlan?.total), 0);
    const discount = adm.reduce((n, a) => n + toNumber(a.feePlan?.discountAmount), 0);
    const revenue = allocations.filter((a) => a.instalment.feePlan.enrolment.courseId === c.id).reduce((n, a) => n + toNumber(a.amount), 0);
    const open = batches.filter((b) => b.courseId === c.id);
    const capacity = open.reduce((n, b) => n + b.capacity, 0);
    const filled = open.reduce((n, b) => n + b._count.enrolments, 0);
    return { id: c.id, name: c.name, mode: c.mode, admissions: adm.length, averageFee: adm.length ? billed / adm.length : 0, discount, revenue, cost: costs.get(c.id) ?? 0, openBatches: open.length, capacity, filled };
  });
}

/** What each active trainer earned in a month (YYYY-MM), by their pay type. */
export async function trainerMonths(month: string, tz: string, now: Date) {
  const fromIso = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const nextIso = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`;
  const from = zonedToUtc(fromIso, "00:00", tz);
  const to = zonedToUtc(nextIso, "00:00", tz);
  const lastIso = addDays(nextIso, -1);
  const [trainers, sessions, ended, fees, payouts] = await Promise.all([
    db.trainer.findMany({ where: { isActive: true, staff: { isActive: true } }, orderBy: { staff: { name: "asc" } }, select: { id: true, staffId: true, payType: true, payAmount: true, staff: { select: { name: true } } } }),
    db.classSession.findMany({ where: { status: { not: "CANCELLED" }, trainerId: { not: null }, endAt: { lte: now }, startAt: { gte: from, lt: to } }, select: { trainerId: true, startAt: true, endAt: true } }),
    db.batchTrainer.findMany({ where: { role: "LEAD", batch: { status: { not: "CANCELLED" }, endDate: { gte: new Date(`${fromIso}T00:00:00Z`), lte: new Date(`${lastIso}T00:00:00Z`) } } }, select: { trainerId: true } }),
    db.paymentAllocation.findMany({
      where: { payment: { voidedAt: null, receivedAt: { gte: from, lt: to } } },
      select: { amount: true, instalment: { select: { feePlan: { select: { enrolment: { select: { batch: { select: { trainers: { where: { role: "LEAD" }, select: { trainerId: true } } } } } } } } } } },
    }),
    db.trainerPayout.findMany({ where: { month }, include: { expense: { select: { id: true } } } }),
  ]);
  return trainers.map((t) => {
    const own = sessions.filter((x) => x.trainerId === t.id);
    return {
      trainer: t,
      month: {
        sessions: own.length,
        hours: own.reduce((n, x) => n + (x.endAt.getTime() - x.startAt.getTime()) / 3_600_000, 0),
        batches: ended.filter((b) => b.trainerId === t.id).length,
        fees: fees.filter((f) => f.instalment.feePlan.enrolment.batch?.trainers.some((x) => x.trainerId === t.id)).reduce((n, f) => n + toNumber(f.amount), 0),
      },
      payout: payouts.find((p) => p.trainerId === t.id) ?? null,
    };
  });
}
