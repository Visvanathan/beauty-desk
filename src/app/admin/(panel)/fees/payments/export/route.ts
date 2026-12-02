import type { NextRequest } from "next/server";
import { forbidden } from "next/navigation";
import { db } from "@/lib/db";
import { zonedIsoDate, zonedTime } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { audit } from "@/modules/audit/log";
import { toCsv } from "@/modules/crm/csv";
import { PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { paymentFilters, paymentWhere } from "@/modules/fees/queries";

/** The payments of the current filters as CSV (reports or accounts permission; the export is logged). */
export async function GET(req: NextRequest) {
  const me = await requireStaff("fees.view");
  if (!can(me, "reports.view") && !can(me, "fees.delete")) forbidden();
  const tz = (await getSettings()).timezone;
  const f = paymentFilters(Object.fromEntries(req.nextUrl.searchParams), tz);
  const rows = await db.payment.findMany({
    where: paymentWhere(me, f, tz),
    orderBy: { receivedAt: "asc" },
    take: 50_000,
    include: { receipt: true, student: { select: { name: true, admissionNo: true } }, branch: { select: { code: true } } },
  });
  const staffIds = [...new Set(rows.map((r) => r.receivedById).filter((x): x is number => !!x))];
  const names = new Map((staffIds.length ? await db.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : []).map((s) => [s.id, s.name]));
  const csv = toCsv([
    ["Date", "Time", "Receipt", "Branch", "Admission no.", "Student", "Amount", "Mode", "Reference", "Taxable", "CGST", "SGST", "IGST", "Received by", "Void", "Void reason"],
    ...rows.map((r) => [
      zonedIsoDate(r.receivedAt, tz),
      zonedTime(r.receivedAt, tz),
      r.receipt?.number,
      r.branch.code,
      r.student.admissionNo,
      r.student.name,
      toNumber(r.amount),
      PAYMENT_MODES[r.mode as PaymentModeKey],
      r.reference,
      r.receipt ? toNumber(r.receipt.taxable) : "",
      r.receipt ? toNumber(r.receipt.cgst) : "",
      r.receipt ? toNumber(r.receipt.sgst) : "",
      r.receipt ? toNumber(r.receipt.igst) : "",
      r.receivedById ? names.get(r.receivedById) : r.mode === "RAZORPAY" ? "Online" : "",
      r.voidedAt ? "VOID" : "",
      r.receipt?.voidReason,
    ]),
  ]);
  await audit({ staffId: me.id, action: "export.payments", changes: { from: f.from, to: f.to, rows: rows.length } });
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="payments-${f.from}-to-${f.to}.csv"`, "Cache-Control": "private, no-store" },
  });
}
