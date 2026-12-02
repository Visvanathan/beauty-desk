import type { Metadata } from "next";
import Link from "next/link";
import { SunIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { dateOnly, formatDay, todayIso } from "@/lib/dates";
import { getSetting } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { Badge, Card, PageHeader, Table, cx } from "@/components/ui";
import { ClusterLayout, BATCHES_NAV } from "@/components/admin/cluster-nav";
import { AddHoliday, DeleteHoliday } from "./holiday-forms";

export const metadata: Metadata = { title: "Holidays" };

export default async function HolidaysPage({ searchParams }: PageProps<"/admin/batches/holidays">) {
  const me = await requireStaff("batches.view");
  const past = (await searchParams).show === "past";
  const today = dateOnly(todayIso(await getSetting("timezone")));
  const [holidays, branches] = await Promise.all([
    db.holiday.findMany({
      where: past ? { date: { lt: today } } : { date: { gte: today } },
      orderBy: { date: past ? "desc" : "asc" },
      include: { branch: { select: { name: true } } },
    }),
    db.branch.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
  ]);
  const canEdit = can(me, "batches.edit");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Batches", href: "/admin/batches" }, { label: "Holidays" }]} title="Holidays" description="Days the academy is closed. Timetables skip them automatically." />
      <ClusterLayout items={BATCHES_NAV}>
        <div className="space-y-6">
          {canEdit && (
            <Card icon={SunIcon} title="Add a holiday">
              <AddHoliday branches={branches.length > 1 ? branches : []} />
            </Card>
          )}
          <Table
            head={["Date", "Holiday", "Branch", ""]}
            empty={holidays.length ? undefined : past ? "No past holidays" : "No upcoming holidays"}
            emptyIcon={SunIcon}
            toolbar={
              <div className="flex gap-2 text-sm">
                <Link href="/admin/batches/holidays" className={cx("rounded-lg px-3 py-1.5", !past ? "bg-gray-100 font-semibold" : "text-gray-500 hover:text-gray-700")}>Upcoming</Link>
                <Link href="/admin/batches/holidays?show=past" className={cx("rounded-lg px-3 py-1.5", past ? "bg-gray-100 font-semibold" : "text-gray-500 hover:text-gray-700")}>Past</Link>
              </div>
            }
          >
            {holidays.map((h) => (
              <tr key={h.id} className="hover:bg-gray-50">
                <td className="tabular-nums">{formatDay(h.date)}</td>
                <td className="font-medium">{h.name}</td>
                <td>{h.branch ? h.branch.name : <Badge tone="gray">All branches</Badge>}</td>
                <td className="text-right">{canEdit && <DeleteHoliday id={h.id} name={h.name} />}</td>
              </tr>
            ))}
          </Table>
        </div>
      </ClusterLayout>
    </>
  );
}
