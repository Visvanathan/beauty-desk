import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { isoDate } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { toCsv } from "@/modules/crm/csv";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { audit } from "@/modules/audit/log";
import { insightScope } from "@/modules/insights/service";
import { periodRange } from "@/modules/insights/rules";
import { PAID_VIA, type PaidVia } from "@/modules/expenses/service";
import { csvResponse } from "@/modules/insights/csv";

/** Confirmed expenses of a period as CSV, with GST columns, for the accountant. */
export async function GET(req: NextRequest) {
  const me = await requireStaff("expenses.view");
  const q = req.nextUrl.searchParams;
  const { timezone } = await getSettings();
  const period = periodRange(q.get("period") ?? "", new Date(), timezone, { from: q.get("from"), to: q.get("to") });
  const { branchId } = await insightScope(me, q.get("branch"));
  const scope = branchScope(me);
  const categoryId = Number(q.get("category")) || null;
  const rows = await db.expense.findMany({
    where: {
      status: "CONFIRMED",
      date: { gte: new Date(`${period.fromIso}T00:00:00Z`), lte: new Date(`${period.toIso}T00:00:00Z`) },
      ...(branchId ? { branchId } : scope ? { branchId: { in: scope } } : {}),
      ...(categoryId && { categoryId }),
    },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    take: 50_000,
    include: { category: { select: { name: true } }, branch: { select: { name: true } } },
  });
  const csv = toCsv([
    ["Date", "Category", "Branch", "Paid to", "Bill number", "Amount", "GST", "Amount before GST", "Paid by", "Source", "Notes"],
    ...rows.map((e) => [
      isoDate(e.date),
      e.category.name,
      e.branch?.name ?? "Whole academy",
      e.paidTo,
      e.billNo,
      toNumber(e.amount),
      toNumber(e.gst),
      Math.round((toNumber(e.amount) - toNumber(e.gst)) * 100) / 100,
      e.paidVia ? PAID_VIA[e.paidVia as PaidVia] : "",
      e.source === "PAYOUT" ? "Trainer payout" : e.source === "RECURRING" ? "Recurring" : "",
      e.notes,
    ]),
  ]);
  await audit({ staffId: me.id, action: "expense.exported", entity: "expense", changes: { from: period.fromIso, to: period.toIso, rows: rows.length } });
  return csvResponse(csv, `expenses-${period.fromIso}-to-${period.toIso}.csv`);
}
