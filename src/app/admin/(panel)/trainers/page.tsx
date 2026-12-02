import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PresentationChartLineIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { PAY_TYPES } from "@/modules/batches/trainer-labels";
import { Badge, Button, Card, PageHeader, Select, Table } from "@/components/ui";

export const metadata: Metadata = { title: "Trainers" };

/** From now to a week from now. */
function nextSevenDays() {
  const now = new Date();
  return { gte: now, lt: new Date(now.getTime() + 7 * 86_400_000) };
}

export default async function TrainersPage({ searchParams }: PageProps<"/admin/trainers">) {
  const me = await requireStaff("batches.view");
  const add = Number((await searchParams).add);
  if (Number.isInteger(add) && add > 0) redirect(`/admin/trainers/${add}`);
  if (me.role.ownRecordsOnly && !can(me, "batches.edit")) redirect(`/admin/trainers/${me.id}`);

  const [trainers, withoutProfile] = await Promise.all([
    db.trainer.findMany({
      orderBy: { staff: { name: "asc" } },
      include: {
        staff: { select: { id: true, name: true, email: true, phone: true, isActive: true, role: { select: { name: true } } } },
        _count: { select: { courses: true } },
        batches: { where: { batch: { status: { in: ["OPEN", "RUNNING"] } } }, select: { batchId: true } },
        sessions: { where: { status: "SCHEDULED", startAt: nextSevenDays() }, select: { id: true } },
      },
    }),
    db.staff.findMany({ where: { trainer: null, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } }),
  ]);
  const canEdit = can(me, "batches.edit");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Trainers" }]} title="Trainers" description="Staff who teach. A trainer profile adds what they teach, how they're paid and what shows on the website." />
      <div className="space-y-6">
        {canEdit && withoutProfile.length > 0 && (
          <Card icon={PresentationChartLineIcon} title="Make a staff member a trainer" description="Anyone on the team can teach. New people are added in Team first.">
            <form className="flex flex-wrap items-center gap-3">
              <Select name="add" aria-label="Staff member" className="w-72" required defaultValue="">
                <option value="" disabled>Choose a staff member…</option>
                {withoutProfile.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.role.name})</option>
                ))}
              </Select>
              <Button type="submit">Add trainer profile</Button>
            </form>
          </Card>
        )}
        <Table head={["Trainer", "Specialisations", "Courses", "Active batches", "Classes this week", "Pay", "Status"]} empty={trainers.length ? undefined : "No trainers yet"} emptyIcon={PresentationChartLineIcon}>
          {trainers.map((t) => (
            <tr key={t.id} className="transition hover:bg-gray-50">
              <td>
                <Link href={`/admin/trainers/${t.staff.id}`} className="font-medium hover:text-primary-600">{t.staff.name}</Link>
                <p className="text-xs text-gray-500">{t.staff.role.name}{t.experienceYears ? ` · ${t.experienceYears} yrs` : ""}</p>
              </td>
              <td className="max-w-64 truncate text-gray-600">{t.specialisations ?? "—"}</td>
              <td className="text-gray-600">{t._count.courses}</td>
              <td className="text-gray-600">{t.batches.length}</td>
              <td className="text-gray-600">{t.sessions.length}</td>
              <td className="text-gray-600">{PAY_TYPES[t.payType].format(t.payAmount)}</td>
              <td>{t.isActive && t.staff.isActive ? <Badge tone="green">Teaching</Badge> : <Badge tone="gray">Not teaching</Badge>}</td>
            </tr>
          ))}
        </Table>
      </div>
    </>
  );
}
