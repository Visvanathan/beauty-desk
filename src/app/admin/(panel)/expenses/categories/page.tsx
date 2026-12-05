import type { Metadata } from "next";
import { PencilSquareIcon, PlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { saveCategory, toggleCategory } from "@/modules/expenses/actions";
import { Badge, Field, Input, PageHeader, Table } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { ActionButton } from "../../learning/forms";
import { EXPENSES_NAV } from "../nav";

export const metadata: Metadata = { title: "Expense categories" };

export default async function CategoriesPage() {
  const me = await requireStaff("expenses.view");
  const edit = can(me, "expenses.edit");
  const rows = await db.expenseCategory.findMany({ orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { expenses: true } } } });

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Expenses", href: "/admin/expenses" }, { label: "Categories" }]}
        title="Expense categories"
        description="Used on the Expenses page and in the profit report. A category in use can be hidden but not deleted."
        actions={edit && (
          <ActionModal label="Add category" icon={<PlusIcon className="size-5" />} variant="solid" title="Add a category" submitLabel="Add" action={saveCategory.bind(null, null)}>
            <Field label="Name"><Input name="name" maxLength={80} required /></Field>
          </ActionModal>
        )}
      />
      <ClusterLayout items={EXPENSES_NAV}>
        <Table head={["Category", "Entries", "", ""]}>
          {rows.map((c) => (
            <tr key={c.id} className={c.isActive ? "" : "opacity-60"}>
              <td className="font-medium text-gray-950">{c.name} {c.isSystem && <Badge tone="blue">payouts go here</Badge>}</td>
              <td className="text-gray-600">{c._count.expenses}</td>
              <td>{c.isActive ? null : <Badge>hidden</Badge>}</td>
              <td className="text-right">
                {edit && (
                  <div className="flex items-center justify-end gap-1">
                    <ActionModal label="Rename" iconOnly icon={<PencilSquareIcon className="size-5" />} title="Rename category" submitLabel="Save" action={saveCategory.bind(null, c.id)}>
                      <Field label="Name"><Input name="name" maxLength={80} defaultValue={c.name} required /></Field>
                    </ActionModal>
                    {!(c.isSystem && c.isActive) && <ActionButton action={toggleCategory.bind(null, c.id)} variant="link">{c.isActive ? "Hide" : "Show"}</ActionButton>}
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
