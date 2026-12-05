import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownTrayIcon, BanknotesIcon, CheckIcon, PaperClipIcon, PencilSquareIcon, PlusIcon, ReceiptPercentIcon, TrashIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate, todayIso } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { confirmExpense, deleteExpense, saveExpense } from "@/modules/expenses/actions";
import { materialiseRecurring, PAID_VIA, type PaidVia } from "@/modules/expenses/service";
import { insightScope } from "@/modules/insights/service";
import { periodRange } from "@/modules/insights/rules";
import { Badge, ButtonLink, Card, PageHeader, Select, Table } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { StatRow } from "@/components/admin/stat-tile";
import { PeriodFilter, periodParams, periodQuery } from "@/components/admin/period-filter";
import { ActionButton } from "../learning/forms";
import { EXPENSES_NAV } from "./nav";
import { ExpenseFields } from "./fields";

export const metadata: Metadata = { title: "Expenses" };

const SOURCE: Record<string, string> = { RECURRING: "recurring", PAYOUT: "payout" };

/** Expenses (docs/modules/05-founder-dashboard.md § 7): entries for a period, and recurring ones waiting to be confirmed. */
export default async function ExpensesPage({ searchParams }: PageProps<"/admin/expenses">) {
  const me = await requireStaff("expenses.view");
  const sp = await searchParams;
  const f = periodParams(sp);
  const settings = await getSettings();
  const tz = settings.timezone;
  await materialiseRecurring(tz);
  const today = todayIso(tz);
  const period = periodRange(f.key, new Date(), tz, f.custom);
  const { branches, branchId } = await insightScope(me, f.branch);
  const scope = branchScope(me);
  const categoryId = Number(sp.category) || null;
  const edit = can(me, "expenses.edit");
  const remove = can(me, "expenses.delete");
  const branchWhere = branchId ? { branchId } : scope ? { branchId: { in: scope } } : {};
  const [rows, waiting, categories] = await Promise.all([
    db.expense.findMany({
      where: { ...branchWhere, status: "CONFIRMED", date: { gte: new Date(`${period.fromIso}T00:00:00Z`), lte: new Date(`${period.toIso}T00:00:00Z`) }, ...(categoryId && { categoryId }) },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: 500,
      include: { category: { select: { name: true } }, branch: { select: { name: true } } },
    }),
    db.expense.findMany({ where: { ...branchWhere, status: "TO_CONFIRM" }, orderBy: { date: "asc" }, include: { category: { select: { name: true } }, branch: { select: { name: true } } } }),
    db.expenseCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, isActive: true } }),
  ]);
  const active = categories.filter((c) => c.isActive);
  const total = rows.reduce((n, r) => n + toNumber(r.amount), 0);
  const gst = rows.reduce((n, r) => n + toNumber(r.gst), 0);
  const byCategory = [...rows.reduce((m, r) => m.set(r.category.name, (m.get(r.category.name) ?? 0) + toNumber(r.amount)), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const day = (d: Date) => formatDay(isoDate(d), { year: true });
  const fieldProps = { today, categories: active, branches, allowAll: !scope };
  const qs = periodQuery(period, branchId, categoryId ? { category: String(categoryId) } : {});

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Expenses" }]}
        title="Expenses"
        description={`Money paid out from ${formatDay(period.fromIso, { year: true })} to ${formatDay(period.toIso, { year: true })}. Approved trainer payouts are added here by themselves.`}
        actions={
          <div className="flex gap-2">
            <ButtonLink href={`/admin/expenses/export?${qs}`} variant="secondary" icon={ArrowDownTrayIcon}>Export CSV</ButtonLink>
            {edit && (
              <ActionModal label="Add expense" icon={<PlusIcon className="size-5" />} variant="solid" title="Add an expense" submitLabel="Add" action={saveExpense.bind(null, null)} slideOver>
                <ExpenseFields {...fieldProps} />
              </ActionModal>
            )}
          </div>
        }
      />
      <ClusterLayout items={EXPENSES_NAV}>
        {waiting.length > 0 && (
          <Card title={`To confirm (${waiting.length})`} description="Recurring expenses whose date has come. Confirm once paid, or edit the amount first. Delete skips that month." bodyClassName="p-0">
            <Table head={["Date", "Category", "Paid to", "Amount", ""]}>
              {waiting.map((e) => (
                <tr key={e.id}>
                  <td>{day(e.date)}</td>
                  <td>{e.category.name}{e.branch && <p className="text-xs text-gray-500">{e.branch.name}</p>}</td>
                  <td className="text-gray-600">{e.paidTo ?? "—"}</td>
                  <td className="font-medium">{formatINR(e.amount)}</td>
                  <td className="text-right">
                    {edit && (
                      <div className="flex items-center justify-end gap-1">
                        <ActionButton action={confirmExpense.bind(null, e.id)} variant="secondary"><CheckIcon className="size-4" /> Paid</ActionButton>
                        <ActionModal label="Edit and confirm" iconOnly icon={<PencilSquareIcon className="size-5" />} title="Confirm expense" submitLabel="Confirm" action={saveExpense.bind(null, e.id)} slideOver>
                          <ExpenseFields e={e} {...fieldProps} />
                        </ActionModal>
                        {remove && <ActionModal label="Skip this month" iconOnly icon={<TrashIcon className="size-5" />} title="Skip this month?" description="Nothing is counted for this month. Next month's entry still comes." submitLabel="Skip" submitVariant="danger" action={deleteExpense.bind(null, e.id)} />}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        )}

        <PeriodFilter period={period} branches={branches} branchId={branchId} hidden={categoryId ? { category: String(categoryId) } : {}} />

        <StatRow
          tiles={[
            { label: "Spent", value: formatINR(total), icon: BanknotesIcon, color: "rose", sub: `${rows.length} entr${rows.length === 1 ? "y" : "ies"}` },
            { label: "GST paid in it", value: formatINR(gst), icon: ReceiptPercentIcon, color: "amber", sub: "Input GST, for the accountant" },
          ]}
        />

        {byCategory.length > 0 && (
          <Card title="By category">
            <ul className="space-y-2 text-sm">
              {byCategory.map(([name, amount]) => (
                <li key={name}>
                  <div className="flex justify-between"><span>{name}</span><span className="tabular-nums text-gray-600">{formatINR(amount)} · {Math.round((amount / total) * 100)}%</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-gray-100"><div className="h-1.5 rounded-full bg-rose-400" style={{ width: `${(amount / byCategory[0][1]) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Table
          head={["Date", "Category", "Paid to", "Amount", "GST", "Paid by", ""]}
          empty={rows.length ? undefined : "No expenses in this period"}
          toolbar={
            <form className="flex items-center gap-2 text-sm">
              <input type="hidden" name="period" value={period.key} />
              {period.key === "custom" && <><input type="hidden" name="from" value={period.fromIso} /><input type="hidden" name="to" value={period.toIso} /></>}
              {branchId && <input type="hidden" name="branch" value={branchId} />}
              <Select name="category" defaultValue={categoryId ?? ""} aria-label="Category" className="w-auto">
                <option value="">All categories</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <button type="submit" className="rounded-lg bg-white px-3 py-2 font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Filter</button>
            </form>
          }
        >
          {rows.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap">{day(e.date)}</td>
              <td>
                {e.category.name} {SOURCE[e.source] && <Badge>{SOURCE[e.source]}</Badge>}
                {e.branch && branches.length > 1 && <p className="text-xs text-gray-500">{e.branch.name}</p>}
              </td>
              <td className="text-gray-600">
                {e.paidTo ?? "—"}
                {e.billNo && <p className="text-xs text-gray-500">Bill {e.billNo}</p>}
              </td>
              <td className="font-medium tabular-nums">{formatINR(e.amount)}</td>
              <td className="tabular-nums text-gray-600">{toNumber(e.gst) ? formatINR(e.gst) : "—"}</td>
              <td className="text-gray-600">{e.paidVia ? PAID_VIA[e.paidVia as PaidVia] : "—"}</td>
              <td className="text-right">
                <div className="flex items-center justify-end gap-1">
                  {e.file && <Link href={`/admin/expenses/${e.id}/bill`} target="_blank" title="Open the bill" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"><PaperClipIcon className="size-5" /></Link>}
                  {edit && e.source !== "PAYOUT" && (
                    <ActionModal label="Edit" iconOnly icon={<PencilSquareIcon className="size-5" />} title="Edit expense" submitLabel="Save" action={saveExpense.bind(null, e.id)} slideOver>
                      <ExpenseFields e={e} {...fieldProps} />
                    </ActionModal>
                  )}
                  {remove && e.source !== "PAYOUT" && <ActionModal label="Delete" iconOnly icon={<TrashIcon className="size-5" />} title="Delete this expense?" description={e.recurringId ? "It is a recurring entry: this month is skipped." : "This can't be undone."} submitLabel="Delete" submitVariant="danger" action={deleteExpense.bind(null, e.id)} />}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
