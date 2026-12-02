import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { addDays, dateOnly, formatDay, formatTime, isIsoDate, todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { Badge, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { attendanceNav } from "../nav";

export const metadata: Metadata = { title: "Staff check-ins" };

const METHOD: Record<string, string> = { KIOSK: "Kiosk QR", POSTER: "Branch poster" };

/**
 * Staff arrival and leaving from the rotating kiosk QR or the branch poster (docs/QR-LOGIN.md § 9),
 * one row per staff member per day.
 */
export default async function StaffCheckInsPage({ searchParams }: PageProps<"/admin/attendance/staff">) {
  const me = await requireStaff("attendance.view");
  const settings = await getSettings();
  const tz = settings.timezone;
  const sp = await searchParams;
  const today = todayIso(tz);
  const day = typeof sp.date === "string" && isIsoDate(sp.date) ? sp.date : today;
  const scope = branchScope(me);

  const rows = await db.staffCheckIn.findMany({
    where: { date: dateOnly(day), ...(scope && { branchId: { in: scope } }) },
    orderBy: [{ checkInAt: "asc" }, { id: "asc" }],
    include: {
      staff: { select: { id: true, name: true, email: true } },
      branch: { select: { name: true } },
    },
  });
  const late = rows.filter((r) => r.lateMinutes > 0).length;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Attendance", href: "/admin/attendance" }, { label: "Staff check-ins" }]}
        title="Staff check-ins"
        description={day === today ? `Today · ${rows.length} checked in${late ? ` · ${late} late` : ""}` : formatDay(day, { year: true })}
        actions={
          <div className="flex items-center gap-1">
            <Link href={`/admin/attendance/staff?date=${addDays(day, -1)}`} aria-label="Previous day" className="rounded-lg p-2 text-gray-500 ring-1 ring-gray-950/10 hover:bg-gray-50"><ChevronLeftIcon className="size-5" /></Link>
            <form className="flex items-center">
              <input type="date" name="date" defaultValue={day} aria-label="Day" className="rounded-lg border-0 py-1.5 text-sm shadow-sm ring-1 ring-gray-950/10" />
              <button className="ml-1 rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ring-gray-950/10 hover:bg-gray-50">Go</button>
            </form>
            <Link href={`/admin/attendance/staff?date=${addDays(day, 1)}`} aria-label="Next day" className="rounded-lg p-2 text-gray-500 ring-1 ring-gray-950/10 hover:bg-gray-50"><ChevronRightIcon className="size-5" /></Link>
            {day !== today && <Link href="/admin/attendance/staff" className="ml-2 text-sm font-semibold text-primary-600 hover:underline">Today</Link>}
          </div>
        }
      />
      <ClusterLayout items={await attendanceNav(me)}>
        <Table
          head={["Staff", "Branch", "In", "Out", "Late", "How"]}
          empty={rows.length ? undefined : "No check-ins on this day"}
          emptyText={rows.length ? undefined : "Staff scan the rotating QR on the kiosk or the branch poster."}
          emptyIcon={ClockIcon}
        >
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-gray-50">
              <td>
                <span className="font-medium">{r.staff.name}</span>
                <p className="text-xs text-gray-500">{r.staff.email}</p>
              </td>
              <td className="text-gray-600">{r.branch.name}</td>
              <td className="tabular-nums text-gray-600">{formatTime(r.checkInAt, tz)}</td>
              <td className="tabular-nums text-gray-600">{r.checkOutAt ? formatTime(r.checkOutAt, tz) : <span className="text-gray-400">—</span>}</td>
              <td>{r.lateMinutes > 0 ? <Badge tone="amber">{r.lateMinutes} min</Badge> : <Badge tone="green">On time</Badge>}</td>
              <td className="text-gray-600">{METHOD[r.method] ?? r.method}</td>
            </tr>
          ))}
        </Table>
        <p className="flex items-center gap-2 text-sm text-gray-500">
          <CalendarDaysIcon className="size-4" aria-hidden />
          Check-in opens the staff QR; a second scan five minutes later checks them out.
        </p>
      </ClusterLayout>
    </>
  );
}
