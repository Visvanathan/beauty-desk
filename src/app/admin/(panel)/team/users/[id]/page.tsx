import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { deleteAdmin } from "@/modules/team/team-actions";
import { Card, PageHeader } from "@/components/ui";
import { DeleteButton } from "@/components/delete-button";
import { AdminForm } from "../admin-form";

export const metadata: Metadata = { title: "Edit staff member" };

export default async function EditAdminPage({ params }: PageProps<"/admin/team/users/[id]">) {
  const me = await requireStaff("team.edit");
  const id = Number((await params).id);
  const admin = Number.isInteger(id) ? await db.staff.findUnique({ where: { id }, include: { role: true, branches: true } }) : null;
  if (!admin) notFound();
  if (admin.role.isOwner && !me.role.isOwner) forbidden();

  const [roles, branches] = await Promise.all([
    db.role.findMany({ where: me.role.isOwner ? {} : { isOwner: false }, orderBy: { name: "asc" } }),
    db.branch.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
  ]);

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Team", href: "/admin/team/users" }, { label: "Staff", href: "/admin/team/users" }, { label: admin.name }, { label: "Edit" }]} title="Edit staff member" />
      <AdminForm
        admin={{ id: admin.id, name: admin.name, email: admin.email, phone: admin.phone, roleId: admin.roleId, isActive: admin.isActive, branchIds: admin.branches.map((b) => b.branchId), photo: admin.photo, showOnSite: admin.showOnSite, siteBio: admin.siteBio }}
        roles={roles}
        branches={branches}
      />
      {can(me, "team.delete") && admin.id !== me.id && (
        <Card title="Delete staff member" description="They will be signed out and can no longer sign in." className="mt-8">
          <DeleteButton action={deleteAdmin.bind(null, admin.id)} confirmText={`Delete ${admin.name}?`} label="Delete staff member" />
        </Card>
      )}
    </>
  );
}
