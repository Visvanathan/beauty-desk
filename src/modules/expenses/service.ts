import "server-only";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { recurringDate, recurringMonthsDue } from "@/modules/insights/rules";

export const PAID_VIA = { CASH: "Cash", BANK: "Bank transfer", UPI: "UPI", CARD: "Card" } as const;
export type PaidVia = keyof typeof PAID_VIA;

/** Private folder for bill photos and PDFs (served only to staff by /admin/expenses/[id]/bill). */
export const BILL_FOLDER = "private/expenses";

/**
 * Makes the "to confirm" entries recurring expenses owe by today. Called when the Expenses page
 * or dashboard opens, so the app needs no scheduled task; the unique (recurringId, month) key
 * means two people opening the page at once cannot make an entry twice.
 */
export async function materialiseRecurring(tz: string): Promise<number> {
  const today = todayIso(tz);
  const list = await db.recurringExpense.findMany({ where: { isActive: true }, include: { expenses: { select: { month: true } } } });
  let made = 0;
  for (const r of list) {
    const months = recurringMonthsDue(r, today, r.expenses.flatMap((e) => (e.month ? [e.month] : [])));
    if (!months.length) continue;
    const res = await db.expense.createMany({
      data: months.map((month) => ({
        date: new Date(`${recurringDate(month, r.dayOfMonth)}T00:00:00Z`),
        branchId: r.branchId,
        categoryId: r.categoryId,
        amount: r.amount,
        paidTo: r.paidTo,
        notes: r.notes,
        source: "RECURRING" as const,
        status: "TO_CONFIRM" as const,
        recurringId: r.id,
        month,
      })),
      skipDuplicates: true,
    });
    made += res.count;
  }
  return made;
}

/** The category approved trainer payouts are written to (made if someone deleted it from the database). */
export async function payoutCategoryId(): Promise<number> {
  const found = await db.expenseCategory.findFirst({ where: { isSystem: true }, orderBy: { id: "asc" }, select: { id: true } });
  if (found) return found.id;
  const made = await db.expenseCategory.upsert({ where: { name: "Trainer payouts" }, update: { isSystem: true }, create: { name: "Trainer payouts", isSystem: true } });
  return made.id;
}
