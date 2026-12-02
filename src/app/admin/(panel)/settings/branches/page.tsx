import type { Metadata } from "next";
import Link from "next/link";
import { BuildingStorefrontIcon, MapPinIcon, PlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { Badge, ButtonLink, EmptyState, PageHeader, Table } from "@/components/ui";
import { ClusterLayout, SETTINGS_NAV } from "@/components/admin/cluster-nav";

export const metadata: Metadata = { title: "Branches" };

export default async function BranchesPage() {
  const me = await requireStaff("settings.view");
  const branches = await db.branch.findMany({
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { _count: { select: { staff: true } } },
  });
  const canEdit = can(me, "settings.edit");

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Branches" }]}
        title="Branches"
        description="Each branch has its own address, staff, classrooms, stock and number series. A branch can run the academy, the parlour, or both."
        actions={canEdit && <ButtonLink href="/admin/settings/branches/new" icon={PlusIcon}>Add branch</ButtonLink>}
      />
      <ClusterLayout items={SETTINGS_NAV}>
        {branches.length === 0 ? (
          <EmptyState icon={BuildingStorefrontIcon} title="No branches yet" text="Add the academy's first branch." />
        ) : (
          <Table head={["Branch", "Code", "Runs", "Staff", "Location check", "Status"]}>
            {branches.map((b) => (
              <tr key={b.id} className="transition hover:bg-gray-50">
                <td>
                  {canEdit ? (
                    <Link href={`/admin/settings/branches/${b.id}`} className="font-medium hover:text-primary-600">{b.name}</Link>
                  ) : (
                    <span className="font-medium">{b.name}</span>
                  )}
                  {b.address && <p className="max-w-xs truncate text-xs text-gray-500">{b.address}</p>}
                </td>
                <td><code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs">{b.code}</code></td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {b.hasAcademy && <Badge tone="brand">Academy</Badge>}
                    {b.hasParlour && <Badge tone="gray">Parlour</Badge>}
                  </div>
                </td>
                <td className="text-gray-500">{b._count.staff}</td>
                <td className="text-gray-500">
                  {b.lat !== null && b.attendanceRadiusM ? (
                    <span className="inline-flex items-center gap-1"><MapPinIcon className="size-4" /> {b.attendanceRadiusM} m</span>
                  ) : (
                    "Off"
                  )}
                </td>
                <td>{b.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="red">Closed</Badge>}</td>
              </tr>
            ))}
          </Table>
        )}
      </ClusterLayout>
    </>
  );
}
