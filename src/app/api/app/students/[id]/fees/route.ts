import * as z from "zod";
import { db } from "@/lib/db";
import { toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope } from "@/modules/team/access";
import { collectPayment } from "@/modules/fees/actions";
import { creditBalance, openInstalments } from "@/modules/fees/service";
import { DESK_MODES, instalmentBalance, needsReference, PAYMENT_MODES } from "@/modules/fees/rules";
import { act, ApiError, appRoute, body, formOf, intParam } from "@/modules/mobile/api";

/** What the student owes: open instalments (oldest first), credit held, and the modes the desk may take. */
export const GET = appRoute<{ id: string }>("fees.view", async ({ me }, { id }) => {
  const scope = branchScope(me);
  const student = await db.student.findFirst({ where: { id: intParam(id), ...(scope && { branchId: { in: scope } }) }, select: { id: true, name: true } });
  if (!student) throw new ApiError(404, "Student not found.");
  const [open, credit, settings] = await Promise.all([openInstalments(db, student.id), creditBalance(db, student.id), getSettings()]);
  const instalments = open.map((i) => ({
    id: i.id,
    course: i.feePlan.enrolment.course.name,
    due_date: i.dueDate.toISOString().slice(0, 10),
    status: i.status,
    balance: instalmentBalance({ amount: toNumber(i.amount), paidAmount: toNumber(i.paidAmount), lateFee: toNumber(i.lateFee), lateFeeWaived: i.lateFeeWaived }),
  }));
  const modes = [...(settings.payment_modes ?? DESK_MODES), ...(credit > 0 ? ["CREDIT"] : [])].filter((m) => m in PAYMENT_MODES && m !== "RAZORPAY");
  return {
    student,
    dues: Math.round(instalments.reduce((a, i) => a + i.balance, 0) * 100) / 100,
    credit,
    instalments,
    modes: modes.map((m) => ({ key: m, label: PAYMENT_MODES[m as keyof typeof PAYMENT_MODES], needs_reference: needsReference(m) })),
  };
});

/**
 * Take a payment, through the dashboard's collect action (same checks, receipt, WhatsApp / email).
 * Paid to the oldest instalments first unless `instalment_ids` picks them; an overpayment is kept as credit.
 */
export const POST = appRoute<{ id: string }>("fees.edit", async ({ request }, { id }) => {
  const studentId = intParam(id);
  const b = await body(
    request,
    z.object({
      amount: z.number().positive().max(10_000_000),
      mode: z.string().max(20),
      reference: z.string().max(120).optional(),
      note: z.string().max(300).optional(),
      /** YYYY-MM-DD, default today */
      received_on: z.string().max(10).optional(),
      instalment_ids: z.array(z.number().int().positive()).max(100).optional(),
    }),
  );
  const r = await act(() =>
    collectPayment(studentId, undefined, formOf({ amount: b.amount, mode: b.mode, reference: b.reference, note: b.note, receivedOn: b.received_on, instalment: b.instalment_ids })),
  );
  const receiptId = Number(new URL(r.redirect ?? "/", "http://x").searchParams.get("receipt")) || null;
  const receipt = receiptId ? await db.receipt.findUnique({ where: { id: receiptId }, select: { id: true, number: true } }) : null;
  return { ok: true, message: receipt ? `Receipt ${receipt.number} saved.` : r.message, receipt };
});
