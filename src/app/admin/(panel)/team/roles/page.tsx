import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "@heroicons/react/20/solid";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { ALL_PERMISSIONS } from "@/modules/team/permissions";
import { ClusterLayout, TEAM_NAV } from "@/components/admin/cluster-nav";
import { Badge, ButtonLink, PageHeader, Table } from "@/components/ui";

export const metadata: Metadata = { title: "Roles" };

export default async function RolesPage() {
  const admin = await requireStaff("team.view");
  const roles = await db.role.findMany({ orderBy: [{ isOwner: "desc" }, { name: "asc" }], include: { _count: { select: { staff: true } } } });
  const canEdit = can(admin, "team.edit");

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Team", href: "/admin/team/users" }, { label: "Roles", href: "/admin/team/roles" }, { label: "List" }]}
        title="Roles"
        description="A role decides what each admin can see and change."
        actions={canEdit && <ButtonLink href="/admin/team/roles/new" icon={PlusIcon}>New role</ButtonLink>}
      />
      <ClusterLayout items={TEAM_NAV}>
        <Table head={["Role", "Access", "People"]}>
          {roles.map((role) => {
            const count = Array.isArray(role.permissions) ? role.permissions.length : 0;
            const pct = Math.round((count / ALL_PERMISSIONS.length) * 100);
            return (
              <tr key={role.id} className="transition hover:bg-gray-50">
                <td>
                  {!role.isOwner && canEdit ? (
                    <Link href={`/admin/team/roles/${role.id}`} className="font-medium hover:text-primary-600">{role.name}</Link>
                  ) : (
                    <span className="font-medium">{role.name}</span>
                  )}
                </td>
                <td>
                  {role.isOwner ? (
                    <Badge tone="brand">Everything</Badge>
                  ) : (
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 w-32 overflow-hidden rounded-full bg-gray-100">
                        <div className="h-full rounded-full bg-primary-500" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-gray-500">{count} of {ALL_PERMISSIONS.length}</span>
                    </div>
                  )}
                </td>
                <td className="text-gray-500">{role._count.staff}</td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
