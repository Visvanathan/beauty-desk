import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import { PageHeader } from "@/components/ui";
import { AdminForm } from "../admin-form";

export const metadata: Metadata = { title: "Add staff member" };

export default async function NewAdminPage() {
  const me = await requireStaff("team.edit");
  // Only Owners may hand out the Owner role.
  const [roles, branches] = await Promise.all([
    db.role.findMany({ where: me.role.isOwner ? {} : { isOwner: false }, orderBy: { name: "asc" } }),
    db.branch.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
  ]);
  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Team", href: "/admin/team/users" }, { label: "Staff", href: "/admin/team/users" }, { label: "Create" }]} title="Add staff member" />
      <AdminForm roles={roles} branches={branches} />
    </>
  );
}
