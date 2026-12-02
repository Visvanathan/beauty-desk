import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { deleteRole } from "@/modules/team/team-actions";
import { Card, PageHeader } from "@/components/ui";
import { DeleteButton } from "@/components/delete-button";
import { RoleForm } from "../role-form";

export const metadata: Metadata = { title: "Edit role" };

export default async function EditRolePage({ params }: PageProps<"/admin/team/roles/[id]">) {
  const admin = await requireStaff("team.edit");
  const id = Number((await params).id);
  const role = Number.isInteger(id) ? await db.role.findUnique({ where: { id }, include: { staff: { select: { name: true } } } }) : null;
  if (!role || role.isOwner) notFound();

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Team", href: "/admin/team/users" }, { label: "Roles", href: "/admin/team/roles" }, { label: role.name }, { label: "Edit" }]} title="Edit Role" />
      <RoleForm role={{ id: role.id, name: role.name, permissions: (role.permissions as string[]) ?? [], maxDiscountPercent: role.maxDiscountPercent, allBranches: role.allBranches, ownRecordsOnly: role.ownRecordsOnly }} people={role.staff.map((a) => a.name)} />
      {can(admin, "team.delete") && (
        <Card title="Delete role" description="Only roles nobody uses can be deleted." className="mt-8">
          <DeleteButton action={deleteRole.bind(null, role.id)} confirmText={`Delete the role "${role.name}"?`} label="Delete role" />
        </Card>
      )}
    </>
  );
}
