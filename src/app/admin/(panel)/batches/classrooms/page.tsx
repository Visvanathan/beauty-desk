import type { Metadata } from "next";
import { HomeModernIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { Card, PageHeader } from "@/components/ui";
import { ClusterLayout, BATCHES_NAV } from "@/components/admin/cluster-nav";
import { AddClassroom, ClassroomRow } from "./classroom-forms";

export const metadata: Metadata = { title: "Classrooms" };

export default async function ClassroomsPage() {
  const me = await requireStaff("batches.view");
  const scope = branchScope(me);
  const branches = await db.branch.findMany({
    where: { isActive: true, hasAcademy: true, ...(scope && { id: { in: scope } }) },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { classrooms: { orderBy: { name: "asc" }, include: { _count: { select: { batches: true } } } } },
  });
  const canEdit = can(me, "batches.edit");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Batches", href: "/admin/batches" }, { label: "Classrooms" }]} title="Classrooms" description="Rooms and studios at each branch. Two classes in the same room at the same time are flagged as a clash." />
      <ClusterLayout items={BATCHES_NAV}>
        <div className="space-y-6">
          {canEdit && (
            <Card icon={HomeModernIcon} title="Add a room">
              <AddClassroom branches={branches.map((b) => ({ id: b.id, name: b.name }))} />
            </Card>
          )}
          {branches.map((b) => (
            <Card key={b.id} title={b.name} description={`${b.classrooms.length} room${b.classrooms.length === 1 ? "" : "s"}`} bodyClassName="p-0">
              {b.classrooms.length === 0 ? (
                <p className="px-6 py-6 text-sm text-gray-500">No rooms yet.</p>
              ) : (
                <ul className="divide-y divide-gray-950/5">
                  {b.classrooms.map((r) => (
                    <ClassroomRow key={r.id} readOnly={!canEdit} room={{ id: r.id, branchId: r.branchId, name: r.name, seats: r.seats, notes: r.notes, isActive: r.isActive, batches: r._count.batches }} />
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      </ClusterLayout>
    </>
  );
}
