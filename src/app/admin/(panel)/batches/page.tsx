import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDaysIcon, PlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { WEEKDAYS_SHORT, formatDay, formatTime, zonedIsoDate } from "@/lib/dates";
import { like } from "@/lib/search";
import { getSetting } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { Badge, ButtonLink, PageHeader, Table, cx } from "@/components/ui";
import { ClusterLayout, BATCHES_NAV } from "@/components/admin/cluster-nav";
import { TableSearch } from "@/components/admin/list-toolbar";
import type { Prisma } from "@/generated/prisma/client";
import { BATCH_STATUS } from "@/modules/batches/labels";

export const metadata: Metadata = { title: "Batches" };


const TABS = [
  { id: "current", label: "Current", where: { status: { in: ["PLANNED", "OPEN", "RUNNING"] } } },
  { id: "completed", label: "Completed", where: { status: "COMPLETED" } },
  { id: "cancelled", label: "Cancelled", where: { status: "CANCELLED" } },
  { id: "all", label: "All", where: {} },
] as const satisfies readonly { id: string; label: string; where: Prisma.BatchWhereInput }[];

export default async function BatchesPage({ searchParams }: PageProps<"/admin/batches">) {
  const me = await requireStaff("batches.view");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const tab = TABS.find((t) => t.id === sp.tab) ?? TABS[0];
  const tz = await getSetting("timezone");
  const scope = batchWhere(me);

  const where: Prisma.BatchWhereInput = { ...scope, ...tab.where, ...(q && { OR: [{ name: like(q) }, { course: { name: like(q) } }] }) };
  const [batches, counts] = await Promise.all([
    db.batch.findMany({
      where,
      orderBy: [{ startDate: "desc" }],
      include: {
        course: { select: { name: true } },
        branch: { select: { name: true } },
        classroom: { select: { name: true } },
        slots: { orderBy: [{ weekday: "asc" }, { startTime: "asc" }] },
        trainers: { where: { role: "LEAD" }, include: { trainer: { include: { staff: { select: { name: true } } } } } },
        sessions: { where: { status: "SCHEDULED", startAt: { gte: new Date() } }, orderBy: { startAt: "asc" }, take: 1, select: { startAt: true } },
        _count: { select: { sessions: { where: { status: { not: "CANCELLED" } } } } },
      },
    }),
    Promise.all(TABS.map((t) => db.batch.count({ where: { ...scope, ...t.where } }))),
  ]);
  const canEdit = can(me, "batches.edit");

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Batches" }]}
        title="Batches"
        description={me.role.ownRecordsOnly ? "The batches you teach." : "Groups of students taking a course together, with their timetable."}
        actions={canEdit && <ButtonLink href="/admin/batches/new" icon={PlusIcon}>New batch</ButtonLink>}
      />
      <ClusterLayout items={BATCHES_NAV}>
        <nav className="mb-4 flex gap-1 border-b border-gray-200">
          {TABS.map((t, i) => (
            <Link
              key={t.id}
              href={`/admin/batches${t.id === "current" ? "" : `?tab=${t.id}`}`}
              className={cx("-mb-px border-b-2 px-4 py-2.5 text-sm font-medium", tab.id === t.id ? "border-primary-600 text-primary-600" : "border-transparent text-gray-500 hover:text-gray-700")}
            >
              {t.label} <span className="ml-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">{counts[i]}</span>
            </Link>
          ))}
        </nav>
        <Table
          head={["Batch", "Timetable", "Dates", "Lead trainer", "Next class", "Classes", "Status"]}
          empty={batches.length ? undefined : q ? "No batches match" : "No batches here"}
          emptyIcon={CalendarDaysIcon}
          toolbar={<TableSearch q={q} keep={{ tab: tab.id === "current" ? undefined : tab.id }} placeholder="Search batch or course" />}
        >
          {batches.map((b) => (
            <tr key={b.id} className="transition hover:bg-gray-50">
              <td>
                <Link href={`/admin/batches/${b.id}`} className="font-medium hover:text-primary-600">{b.name}</Link>
                <p className="text-xs text-gray-500">
                  {b.course.name} · {b.branch.name}
                  {b.classroom ? ` · ${b.classroom.name}` : ""}
                </p>
              </td>
              <td className="text-xs text-gray-600">
                {b.slots.map((s) => (
                  <div key={s.id}>
                    {WEEKDAYS_SHORT[s.weekday]} {formatTime(s.startTime)}–{formatTime(s.endTime)}
                  </div>
                ))}
              </td>
              <td className="text-xs text-gray-600">
                {formatDay(b.startDate, { weekday: false })}
                <br />
                {b.endDate ? `to ${formatDay(b.endDate, { weekday: false })}` : <span className="text-gray-400">end by hours</span>}
              </td>
              <td className="text-gray-600">{b.trainers[0]?.trainer.staff.name ?? <span className="text-amber-600">Not set</span>}</td>
              <td className="text-xs text-gray-600">
                {b.sessions[0] ? (
                  <>
                    {formatDay(zonedIsoDate(b.sessions[0].startAt, tz), { year: false })}
                    <br />
                    {formatTime(b.sessions[0].startAt, tz)}
                  </>
                ) : (
                  "—"
                )}
              </td>
              <td className="text-gray-600">{b._count.sessions}</td>
              <td><Badge tone={BATCH_STATUS[b.status].tone}>{BATCH_STATUS[b.status].label}</Badge></td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
