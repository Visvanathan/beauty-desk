import type { Metadata } from "next";
import { CalendarDaysIcon, PencilSquareIcon, PlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { saveRecurring, toggleRecurring } from "@/modules/expenses/actions";
import { insightScope } from "@/modules/insights/service";
import { monthLabel } from "@/modules/insights/rules";
import { Badge, Field, Input, PageHeader, Select, Table } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { ActionButton } from "../../learning/forms";
import { EXPENSES_NAV } from "../nav";
import { BranchSelect, type Option } from "../fields";

export const metadata: Metadata = { title: "Recurring expenses" };

type Row = Awaited<ReturnType<typeof db.recurringExpense.findMany>>[number];

/** Rent, salaries, software: set once; an entry to confirm appears on the Expenses page each month from its day. */
export default async function RecurringPage() {
  const me = await requireStaff("expenses.view");
  const edit = can(me, "expenses.edit");
  const { timezone } = await getSettings();
  const { branches } = await insightScope(me, null);
  const scope = branchScope(me);
  const [rows, categories] = await Promise.all([
    db.recurringExpense.findMany({
      where: scope ? { branchId: { in: scope } } : {},
      orderBy: [{ isActive: "desc" }, { dayOfMonth: "asc" }],
      include: { category: { select: { name: true } }, branch: { select: { name: true } } },
    }),
    db.expenseCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const thisMonth = todayIso(timezone).slice(0, 7);
  const monthly = rows.filter((r) => r.isActive).reduce((n, r) => n + toNumber(r.amount), 0);
  const fields = (r?: Row) => <RecurringFields r={r} categories={categories} branches={branches} allowAll={!scope} thisMonth={thisMonth} />;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Expenses", href: "/admin/expenses" }, { label: "Recurring" }]}
        title="Recurring expenses"
        description={`Set once. Each month, from its day, an entry appears on the Expenses page to confirm. Active ones add up to ${formatINR(monthly)} a month.`}
        actions={edit && <ActionModal label="Add recurring" icon={<PlusIcon className="size-5" />} variant="solid" title="Add a recurring expense" submitLabel="Add" action={saveRecurring.bind(null, null)}>{fields()}</ActionModal>}
      />
      <ClusterLayout items={EXPENSES_NAV}>
        <Table head={["Category", "Paid to", "Amount", "Every month on", "Since", "", ""]} empty={rows.length ? undefined : "No recurring expenses yet"} emptyText="Add rent, salaries and software subscriptions once." emptyIcon={CalendarDaysIcon}>
          {rows.map((r) => (
            <tr key={r.id} className={r.isActive ? "" : "opacity-60"}>
              <td>{r.category.name}{r.branch && branches.length > 1 && <p className="text-xs text-gray-500">{r.branch.name}</p>}</td>
              <td className="text-gray-600">{r.paidTo ?? "—"}</td>
              <td className="font-medium">{formatINR(r.amount)}</td>
              <td className="text-gray-600">Day {r.dayOfMonth}</td>
              <td className="text-gray-600">{monthLabel(r.startMonth)}</td>
              <td>{r.isActive ? <Badge tone="green">active</Badge> : <Badge>stopped</Badge>}</td>
              <td className="text-right">
                {edit && (
                  <div className="flex items-center justify-end gap-1">
                    <ActionModal label="Edit" iconOnly icon={<PencilSquareIcon className="size-5" />} title="Edit recurring expense" description="Entries already made keep their amount." submitLabel="Save" action={saveRecurring.bind(null, r.id)}>{fields(r)}</ActionModal>
                    <ActionButton action={toggleRecurring.bind(null, r.id)} variant="link">{r.isActive ? "Stop" : "Start again"}</ActionButton>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}

function RecurringFields({ r, categories, branches, allowAll, thisMonth }: { r?: Row; categories: Option[]; branches: Option[]; allowAll: boolean; thisMonth: string }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          <Select name="categoryId" defaultValue={r?.categoryId ?? ""} required>
            <option value="">Pick one</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Amount (₹)"><Input name="amount" type="number" step="0.01" min={0.01} defaultValue={r ? toNumber(r.amount) : ""} required /></Field>
        <Field label="Day of the month" help="1 to 28"><Input name="dayOfMonth" type="number" min={1} max={28} defaultValue={r?.dayOfMonth ?? 1} required /></Field>
        <Field label="First month" help="Earlier months are filled in, up to 12 back"><Input name="startMonth" type="month" defaultValue={r?.startMonth ?? thisMonth} required /></Field>
        <Field label="Paid to"><Input name="paidTo" maxLength={120} defaultValue={r?.paidTo ?? ""} placeholder="e.g. landlord" /></Field>
        <BranchSelect branches={branches} value={r?.branchId} allowAll={allowAll} />
      </div>
      <Field label="Notes"><Input name="notes" maxLength={300} defaultValue={r?.notes ?? ""} /></Field>
    </div>
  );
}
