/**
 * Fees (Phase 6): a fee plan with instalments for every enrolment that has none, then demo payments
 * with numbered receipts. About a third paid what was due at admission, a third paid part of it and a
 * third paid nothing, so the dues list and "fees overdue" filter have something to show.
 * Payments are skipped when any already exist.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { hashToken, newToken } from "../../src/lib/auth/tokens";
import { dateOnly, isoDate, todayIso } from "../../src/lib/dates";
import type { FeeSnapshot } from "../../src/modules/admissions/rules";
import { receiptCode } from "../../src/modules/fees/codes";
import { buildInstalments, fyLabel, instalmentStatus, receiptCounterKey, receiptGst, receiptNumber, round2 } from "../../src/modules/fees/rules";

const TZ = "Asia/Kolkata";

export async function seedDemoFees(db: PrismaClient) {
  // plans for enrolments made before fees existed (or by the student seed)
  const bare = await db.enrolment.findMany({ where: { feePlan: null }, include: { admission: true } });
  for (const e of bare) {
    const s = e.feeSnapshot as unknown as FeeSnapshot;
    const admitted = isoDate(e.admission?.createdAt ?? e.createdAt);
    const drafts = buildInstalments(s, admitted, e.startDate ? isoDate(e.startDate) : null);
    const dropped = e.status === "DROPPED";
    await db.feePlan.create({
      data: {
        enrolmentId: e.id,
        templateName: s.plan,
        kind: s.kind,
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
        status: dropped ? "CLOSED" : "ACTIVE",
        instalments: { create: drafts.map((d) => ({ ...d, dueDate: dateOnly(d.dueDate), status: dropped ? "CANCELLED" : "DUE" })) },
      },
    });
  }
  if (bare.length) console.log(`• ${bare.length} fee plans made from the frozen fee terms.`);

  if ((await db.payment.count()) > 0) return;
  const desk = (await db.staff.findFirst({ where: { role: { name: "Front desk" } } })) ?? (await db.staff.findFirst({ orderBy: { id: "asc" } }));
  const plans = await db.feePlan.findMany({
    where: { status: "ACTIVE" },
    orderBy: { id: "asc" },
    include: { instalments: { orderBy: { sequence: "asc" } }, enrolment: { include: { student: { include: { branch: true } }, admission: true } } },
  });
  const fy = fyLabel(todayIso(TZ));
  let made = 0;
  for (const [n, p] of plans.entries()) {
    const kind = n % 3; // 0 paid what was due at admission, 1 paid part, 2 paid nothing
    if (kind === 2) continue;
    const first = p.instalments[0];
    if (!first) continue;
    const student = p.enrolment.student;
    const amount = kind === 0 ? Number(first.amount) : round2(Math.round(Number(first.amount) / 2 / 100) * 100);
    if (amount <= 0) continue;
    const receivedAt = p.enrolment.admission?.createdAt ?? p.enrolment.createdAt;
    const mode = n % 2 ? "UPI" : "CASH";
    const counter = await db.counter.upsert({ where: { key: receiptCounterKey(student.branchId, fy) }, create: { key: receiptCounterKey(student.branchId, fy), value: 1 }, update: { value: { increment: 1 } } });
    const paidAmount = round2(Number(first.paidAmount) + amount);
    const nonce = newToken(16);
    const balanceAfter = round2(p.instalments.reduce((a, i) => a + Number(i.amount), 0) - paidAmount);
    await db.payment.create({
      data: {
        studentId: student.id,
        branchId: student.branchId,
        amount,
        mode,
        reference: mode === "UPI" ? `UPI${400000 + n * 7919}` : null,
        receivedById: desk?.id ?? null,
        receivedAt,
        allocations: { create: { instalmentId: first.id, amount } },
        receipt: {
          create: {
            number: receiptNumber(student.branch.code, fy, counter.value),
            branchId: student.branchId,
            studentId: student.id,
            nonce,
            codeHash: hashToken(receiptCode(nonce)),
            amount,
            ...receiptGst([{ amount, rate: Number(p.gstRate) }], false),
            balanceAfter,
            nextDueDate: kind === 0 ? (p.instalments[1]?.dueDate ?? null) : first.dueDate,
            createdAt: receivedAt,
          },
        },
      },
    });
    await db.feeInstalment.update({
      where: { id: first.id },
      data: { paidAmount, status: instalmentStatus({ amount: Number(first.amount), paidAmount, lateFee: 0, lateFeeWaived: false }) },
    });
    made++;
  }
  console.log(`• ${made} demo fee payments with receipts (the rest are due or overdue).`);
}
