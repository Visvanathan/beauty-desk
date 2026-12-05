"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { db } from "@/lib/db";
import { addDays, isIsoDate, todayIso } from "@/lib/dates";
import { deleteUpload, isFile, PRIVATE_DOCUMENT_TYPES, saveUpload, UploadError } from "@/lib/storage";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { trainerMonths } from "@/modules/insights/service";
import { addMonths, trainerPay, type PayType } from "@/modules/insights/rules";
import { BILL_FOLDER, PAID_VIA, payoutCategoryId } from "./service";

const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;
const blank = (v: unknown) => (v === "" || v === undefined || v === null ? null : v);
const optText = (max: number) => z.preprocess((v) => (typeof v === "string" ? v.trim() || null : null), z.string().max(max).nullable());
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function refresh() {
  revalidatePath("/admin/expenses", "layout");
  revalidatePath("/admin/reports", "layout");
  revalidatePath("/admin");
}

/** A branch id the staff member may use, null for "whole academy" (only for all-branch roles), or an error. */
async function branchFrom(fd: FormData, me: Awaited<ReturnType<typeof requireStaff>>): Promise<number | null | { error: string }> {
  const id = Number(fd.get("branchId")) || null;
  const scope = branchScope(me);
  if (!id) return scope ? { error: "Pick a branch" } : null;
  if (scope && !scope.includes(id)) return { error: "Pick one of your branches" };
  return (await db.branch.findUnique({ where: { id }, select: { id: true } }))?.id ?? { error: "Pick a branch" };
}

// ───────────── Expenses ─────────────

const ExpenseSchema = z
  .object({
    date: z.string().refine(isIsoDate, "Enter the date"),
    categoryId: z.coerce.number().int().positive("Pick a category"),
    amount: z.coerce.number().positive("Enter the amount").max(100_000_000),
    gst: z.preprocess(blank, z.coerce.number().min(0).max(100_000_000).nullable()),
    paidVia: z.preprocess(blank, z.enum(Object.keys(PAID_VIA) as [keyof typeof PAID_VIA]).nullable()),
    paidTo: optText(120),
    billNo: optText(60),
    notes: optText(500),
  })
  .refine((e) => (e.gst ?? 0) < e.amount, { path: ["gst"], message: "GST is part of the amount, so it must be less" });

export async function saveExpense(expenseId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("expenses.edit");
  const parsed = ExpenseSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const { timezone } = await getSettings();
  if (parsed.data.date > addDays(todayIso(timezone), 0)) return { errors: { date: ["An expense can't be in the future"] } };
  const branchId = await branchFrom(fd, me);
  if (branchId && typeof branchId === "object") return { errors: { branchId: [branchId.error] } };
  const category = await db.expenseCategory.findUnique({ where: { id: parsed.data.categoryId }, select: { id: true } });
  if (!category) return { errors: { categoryId: ["Pick a category"] } };
  const old = expenseId ? await db.expense.findUnique({ where: { id: expenseId } }) : null;
  if (expenseId && !old) return { error: "That expense was deleted." };
  if (old?.source === "PAYOUT") return { error: "A trainer payout is changed from Expenses → Trainer payouts." };
  const scope = branchScope(me);
  if (old && scope && (!old.branchId || !scope.includes(old.branchId))) return { error: "That expense belongs to another branch." };

  let file: string | null | undefined;
  const upload = fd.get("file");
  if (isFile(upload)) {
    try {
      file = await saveUpload(upload, BILL_FOLDER, { types: PRIVATE_DOCUMENT_TYPES, maxMb: 8 });
    } catch (e) {
      if (e instanceof UploadError) return { errors: { file: [e.message] } };
      throw e;
    }
  } else if (fd.get("removeFile") === "on") file = null;

  const data = { ...parsed.data, date: new Date(`${parsed.data.date}T00:00:00Z`), gst: parsed.data.gst ?? 0, branchId, status: "CONFIRMED" as const, ...(file !== undefined && { file }) };
  const e = old ? await db.expense.update({ where: { id: old.id }, data }) : await db.expense.create({ data: { ...data, createdById: me.id } });
  if (file !== undefined && old?.file && old.file !== file) await deleteUpload(old.file);
  await audit({ staffId: me.id, action: old ? (old.status === "TO_CONFIRM" ? "expense.confirmed" : "expense.updated") : "expense.created", entity: "expense", entityId: e.id, changes: { ...parsed.data, branchId } });
  refresh();
  return { ok: old ? (old.status === "TO_CONFIRM" ? "Confirmed." : "Saved.") : "Expense added." };
}

/** Confirms a recurring entry as it stands. */
export async function confirmExpense(expenseId: number): Promise<FormState> {
  const me = await requireStaff("expenses.edit");
  const e = await db.expense.findUnique({ where: { id: expenseId } });
  const scope = branchScope(me);
  if (!e || (scope && (!e.branchId || !scope.includes(e.branchId)))) return { error: "Not found." };
  await db.expense.update({ where: { id: e.id }, data: { status: "CONFIRMED" } });
  await audit({ staffId: me.id, action: "expense.confirmed", entity: "expense", entityId: e.id });
  refresh();
  return { ok: "Confirmed." };
}

export async function deleteExpense(expenseId: number): Promise<FormState> {
  const me = await requireStaff("expenses.delete");
  const e = await db.expense.findUnique({ where: { id: expenseId } });
  const scope = branchScope(me);
  if (!e || (scope && (!e.branchId || !scope.includes(e.branchId)))) return { error: "Not found." };
  if (e.source === "PAYOUT") return { error: "Undo the payout from Expenses → Trainer payouts." };
  if (e.recurringId && e.month) {
    // keep a marker so the month isn't made again: a skipped recurring entry is a ₹0 confirmed one
    await db.expense.update({ where: { id: e.id }, data: { amount: 0, gst: 0, status: "CONFIRMED", notes: "Skipped this month", file: null } });
  } else await db.expense.delete({ where: { id: e.id } });
  await deleteUpload(e.file);
  await audit({ staffId: me.id, action: "expense.deleted", entity: "expense", entityId: e.id, changes: { amount: e.amount.toString(), date: e.date.toISOString().slice(0, 10) } });
  refresh();
  return { ok: e.recurringId ? "Skipped for this month." : "Deleted." };
}

// ───────────── Categories ─────────────

export async function saveCategory(categoryId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("expenses.edit");
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  if (name.length < 2) return { errors: { name: ["Name the category"] } };
  const clash = await db.expenseCategory.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(categoryId && { id: { not: categoryId } }) } });
  if (clash) return { errors: { name: ["There is already a category with this name"] } };
  const c = categoryId ? await db.expenseCategory.update({ where: { id: categoryId }, data: { name } }) : await db.expenseCategory.create({ data: { name, sortOrder: 100 } });
  await audit({ staffId: me.id, action: categoryId ? "expense_category.updated" : "expense_category.created", entity: "expense_category", entityId: c.id, changes: { name } });
  refresh();
  return { ok: categoryId ? "Saved." : "Category added." };
}

export async function toggleCategory(categoryId: number): Promise<FormState> {
  await requireStaff("expenses.edit");
  const c = await db.expenseCategory.findUnique({ where: { id: categoryId } });
  if (!c) return { error: "Not found." };
  if (c.isSystem && c.isActive) return { error: "Trainer payouts are written to this category, so it stays." };
  await db.expenseCategory.update({ where: { id: c.id }, data: { isActive: !c.isActive } });
  refresh();
  return { ok: c.isActive ? "Hidden from new expenses." : "Shown again." };
}

// ───────────── Recurring ─────────────

const RecurringSchema = z.object({
  categoryId: z.coerce.number().int().positive("Pick a category"),
  amount: z.coerce.number().positive("Enter the amount").max(100_000_000),
  dayOfMonth: z.coerce.number().int().min(1, "1 to 28").max(28, "1 to 28 (so every month has it)"),
  startMonth: z.string().regex(MONTH, "Pick the first month"),
  paidTo: optText(120),
  notes: optText(300),
});

export async function saveRecurring(recurringId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("expenses.edit");
  const parsed = RecurringSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const branchId = await branchFrom(fd, me);
  if (branchId && typeof branchId === "object") return { errors: { branchId: [branchId.error] } };
  const { timezone } = await getSettings();
  if (!recurringId && parsed.data.startMonth < addMonths(todayIso(timezone).slice(0, 7), -11)) return { errors: { startMonth: ["At most 12 months back"] } };
  const r = recurringId
    ? await db.recurringExpense.update({ where: { id: recurringId }, data: { ...parsed.data, branchId } })
    : await db.recurringExpense.create({ data: { ...parsed.data, branchId } });
  await audit({ staffId: me.id, action: recurringId ? "recurring_expense.updated" : "recurring_expense.created", entity: "recurring_expense", entityId: r.id, changes: { ...parsed.data, branchId } });
  refresh();
  return { ok: recurringId ? "Saved. Entries already made keep their amount." : "Added. Its entries appear on the Expenses page from their date, to confirm." };
}

export async function toggleRecurring(recurringId: number): Promise<FormState> {
  const me = await requireStaff("expenses.edit");
  const r = await db.recurringExpense.findUnique({ where: { id: recurringId } });
  if (!r) return { error: "Not found." };
  await db.recurringExpense.update({ where: { id: r.id }, data: { isActive: !r.isActive } });
  await audit({ staffId: me.id, action: r.isActive ? "recurring_expense.stopped" : "recurring_expense.restarted", entity: "recurring_expense", entityId: r.id });
  refresh();
  return { ok: r.isActive ? "Stopped. No new entries will be made." : "Started again." };
}

// ───────────── Trainer payouts ─────────────

/**
 * Approves a trainer's pay for a month: saves the payout and writes the expense in the
 * "Trainer payouts" category. The amount can be changed from the worked-out figure with a note.
 */
export async function approvePayout(trainerId: number, month: string, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("expenses.edit");
  if (!MONTH.test(month)) return { error: "Pick a month." };
  const { timezone } = await getSettings();
  const today = todayIso(timezone);
  if (month > today.slice(0, 7)) return { error: "That month hasn't started." };
  const row = (await trainerMonths(month, timezone, new Date())).find((r) => r.trainer.id === trainerId);
  if (!row) return { error: "Trainer not found." };
  if (row.payout) return { error: "Already approved for this month." };
  const worked = trainerPay(row.trainer.payType as PayType, Number(row.trainer.payAmount), row.month);
  const typed = String(fd.get("amount") ?? "").trim();
  const amount = typed === "" ? worked.amount : Math.round(Number(typed) * 100) / 100;
  if (!(amount >= 0 && amount <= 10_000_000)) return { errors: { amount: ["Enter the amount"] } };
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || null;
  if (Math.abs(amount - worked.amount) > 0.009 && !note) return { errors: { note: ["Say why the amount differs from the worked-out pay"] } };
  const paidVia = String(fd.get("paidVia") ?? "");
  const lastDay = addDays(`${addMonths(month, 1)}-01`, -1);
  const categoryId = await payoutCategoryId();
  try {
    await db.$transaction(async (tx) => {
      const payout = await tx.trainerPayout.create({
        data: { trainerId, month, payType: row.trainer.payType, rate: row.trainer.payAmount, quantity: worked.quantity, amount, note, approvedById: me.id },
      });
      if (amount > 0) {
        await tx.expense.create({
          data: {
            date: new Date(`${lastDay < today ? lastDay : today}T00:00:00Z`),
            categoryId,
            amount,
            paidTo: row.trainer.staff.name,
            paidVia: paidVia in PAID_VIA ? paidVia : null,
            notes: note ?? `Trainer pay for ${month}`,
            source: "PAYOUT",
            payoutId: payout.id,
            createdById: me.id,
          },
        });
      }
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { error: "Already approved for this month." };
    throw e;
  }
  await audit({ staffId: me.id, action: "trainer_payout.approved", entity: "trainer", entityId: trainerId, changes: { month, amount, worked: worked.amount, note } });
  refresh();
  return { ok: "Approved and added to expenses." };
}

/** Undoes an approved payout and its expense, so it can be worked out again. */
export async function undoPayout(payoutId: number): Promise<FormState> {
  const me = await requireStaff("expenses.delete");
  const p = await db.trainerPayout.findUnique({ where: { id: payoutId }, include: { expense: { select: { id: true } } } });
  if (!p) return { error: "Not found." };
  await db.$transaction([...(p.expense ? [db.expense.delete({ where: { id: p.expense.id } })] : []), db.trainerPayout.delete({ where: { id: p.id } })]);
  await audit({ staffId: me.id, action: "trainer_payout.undone", entity: "trainer", entityId: p.trainerId, changes: { month: p.month, amount: p.amount.toString() } });
  refresh();
  return { ok: "Payout undone." };
}
