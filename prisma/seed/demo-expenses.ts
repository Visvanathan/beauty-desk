/**
 * Expenses (Phase 12): rent, salaries and software as recurring expenses, with the past months
 * confirmed, and a few months of everyday expenses (ads, consumables, electricity, repairs).
 * The current month's recurring entries are left for the Expenses page to make "to confirm".
 * Skipped when any expense already exists.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { todayIso } from "../../src/lib/dates";
import { addMonths, recurringDate } from "../../src/modules/insights/rules";

const TZ = "Asia/Kolkata";

const RECURRING = [
  { category: "Rent", amount: 45000, day: 5, paidTo: "Landlord" },
  { category: "Salaries", amount: 62000, day: 1, paidTo: "Front desk and counsellors" },
  { category: "Internet and software", amount: 2499, day: 10, paidTo: "Broadband and software" },
];

const EVERYDAY = [
  { category: "Marketing and ads", amount: [8000, 15000], paidTo: "Meta ads", gst: 18, via: "CARD" },
  { category: "Marketing and ads", amount: [3000, 6000], paidTo: "Google ads", gst: 18, via: "CARD" },
  { category: "Consumables", amount: [4000, 9000], paidTo: "Beauty supplies store", gst: 18, via: "UPI" },
  { category: "Utilities", amount: [6000, 9500], paidTo: "Electricity board", gst: 0, via: "BANK" },
  { category: "Repairs", amount: [1500, 4000], paidTo: "AC service", gst: 18, via: "CASH" },
  { category: "Travel", amount: [800, 2500], paidTo: "Cab and courier", gst: 0, via: "CASH" },
];

export async function seedDemoExpenses(db: PrismaClient) {
  if (await db.expense.count()) return;
  const categories = new Map((await db.expenseCategory.findMany({ select: { id: true, name: true } })).map((c) => [c.name, c.id]));
  if (!categories.size) return;
  const branch = await db.branch.findFirst({ orderBy: { id: "asc" }, select: { id: true } });
  const today = todayIso(TZ);
  const thisMonth = today.slice(0, 7);
  const first = addMonths(thisMonth, -5);
  let made = 0;

  for (const r of RECURRING) {
    const rec = await db.recurringExpense.create({
      data: { categoryId: categories.get(r.category)!, branchId: branch?.id ?? null, amount: r.amount, dayOfMonth: r.day, paidTo: r.paidTo, startMonth: first },
    });
    for (let m = first; m < thisMonth; m = addMonths(m, 1)) {
      await db.expense.create({
        data: { date: new Date(`${recurringDate(m, r.day)}T00:00:00Z`), branchId: rec.branchId, categoryId: rec.categoryId, amount: r.amount, paidTo: r.paidTo, paidVia: "BANK", source: "RECURRING", recurringId: rec.id, month: m },
      });
      made++;
    }
  }

  // a fixed pseudo-random spread so the demo looks the same each time
  let seed = 7;
  const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let m = first; m <= thisMonth; m = addMonths(m, 1)) {
    for (const e of EVERYDAY) {
      const day = 3 + Math.floor(rand() * 24);
      const date = `${m}-${String(day).padStart(2, "0")}`;
      if (date > today) continue;
      const amount = Math.round((e.amount[0] + rand() * (e.amount[1] - e.amount[0])) / 10) * 10;
      const gst = e.gst ? Math.round((amount - (amount * 100) / (100 + e.gst)) * 100) / 100 : 0;
      await db.expense.create({
        data: { date: new Date(`${date}T00:00:00Z`), branchId: branch?.id ?? null, categoryId: categories.get(e.category)!, amount, gst, paidTo: e.paidTo, paidVia: e.via, billNo: e.gst ? `INV-${m.replace("-", "")}${day}` : null },
      });
      made++;
    }
  }
  console.log(`• ${made} demo expenses and ${RECURRING.length} recurring expenses`);
}
