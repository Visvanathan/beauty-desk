import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { addDays, dateOnly, formatDay, formatTime, isIsoDate, todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { registerState } from "@/modules/attendance/rules";
import { registerConfig } from "@/modules/attendance/service";
import { Badge, cx, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { attendanceNav } from "./nav";

export const metadata: Metadata = { title: "Attendance" };

const STATE = {
  open: { label: "Open", tone: "green" },
  closed: { label: "Closed", tone: "gray" },
  not_open: { label: "Not started", tone: "amber" },
  cancelled: { label: "Cancelled", tone: "red" },
} as const;

/** Today's registers (docs/modules/01-academy-management.md § 11): every class of the day, its register and the count. */
export default async function AttendancePage({ searchParams }: PageProps<"/admin/attendance">) {
  const me = await requireStaff("attendance.view");
  const sp = await searchParams;
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = todayIso(tz);
  const day = typeof sp.date === "string" && isIsoDate(sp.date) ? sp.date : today;
  const cfg = registerConfig(settings);
  const now = new Date();

  const sessions = await db.classSession.findMany({
    where: { date: dateOnly(day), batch: batchWhere(me) },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    include: {
      batch: { select: { id: true, name: true, course: { select: { name: true } }, branch: { select: { name: true } } } },
      trainer: { select: { staff: { select: { name: true } } } },
      classroom: { select: { name: true } },
    },
  });
  const batchIds = [...new Set(sessions.map((s) => s.batchId))];
  const [enrolled, marks] = await Promise.all([
    db.enrolment.groupBy({ by: ["batchId"], where: { batchId: { in: batchIds }, status: "ACTIVE", OR: [{ startDate: null }, { startDate: { lte: dateOnly(day) } }] }, _count: { _all: true } }),
    db.attendance.groupBy({ by: ["classSessionId", "status"], where: { classSessionId: { in: sessions.map((s) => s.id) } }, _count: { _all: true } }),
  ]);
  const expected = new Map(enrolled.map((e) => [e.batchId, e._count._all]));
  const present = new Map<number, number>();
  for (const m of marks) if (m.status === "PRESENT" || m.status === "LATE") present.set(m.classSessionId, (present.get(m.classSessionId) ?? 0) + m._count._all);
  const openCount = sessions.filter((s) => registerState(s, cfg, now) === "open").length;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Attendance" }]}
        title="Attendance"
        description={day === today ? `Today's classes${openCount ? ` · ${openCount} register${openCount === 1 ? "" : "s"} open` : ""}` : formatDay(day, { year: true })}
        actions={
          <div className="flex items-center gap-1">
            <Link href={`/admin/attendance?date=${addDays(day, -1)}`} aria-label="Previous day" className="rounded-lg p-2 text-gray-500 ring-1 ring-gray-950/10 hover:bg-gray-50"><ChevronLeftIcon className="size-5" /></Link>
            <form className="flex items-center">
              <input type="date" name="date" defaultValue={day} aria-label="Day" className="rounded-lg border-0 py-1.5 text-sm shadow-sm ring-1 ring-gray-950/10" />
              <button className="ml-1 rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ring-gray-950/10 hover:bg-gray-50">Go</button>
            </form>
            <Link href={`/admin/attendance?date=${addDays(day, 1)}`} aria-label="Next day" className="rounded-lg p-2 text-gray-500 ring-1 ring-gray-950/10 hover:bg-gray-50"><ChevronRightIcon className="size-5" /></Link>
            {day !== today && <Link href="/admin/attendance" className="ml-2 text-sm font-semibold text-primary-600 hover:underline">Today</Link>}
          </div>
        }
      />
      <ClusterLayout items={await attendanceNav(me)}>
        <Table head={["Time", "Class", "Trainer", "Room", "Register", "Present", ""]} empty={sessions.length ? undefined : "No classes on this day"} emptyText={sessions.length ? undefined : "Classes come from each batch's timetable."} emptyIcon={CalendarDaysIcon}>
          {sessions.map((s) => {
            const state = registerState(s, cfg, now);
            const exp = expected.get(s.batchId) ?? 0;
            const here = present.get(s.id) ?? 0;
            const live = state === "open" && s.startAt <= now && s.endAt >= now;
            return (
              <tr key={s.id} className={cx("hover:bg-gray-50", state === "cancelled" && "text-gray-400")}>
                <td className="tabular-nums">
                  {formatTime(s.startAt, tz)}–{formatTime(s.endAt, tz)}
                  {live && <span className="ml-2 inline-block size-2 animate-pulse rounded-full bg-green-500" aria-label="Running now" />}
                </td>
                <td>
                  <Link href={`/admin/attendance/session/${s.id}`} className="font-medium hover:text-primary-600">{s.batch.name}</Link>
                  <p className="text-xs text-gray-500">{s.batch.course.name} · {s.batch.branch.name}</p>
                </td>
                <td className="text-gray-600">{s.trainer?.staff.name ?? "—"}</td>
                <td className="text-gray-600">{s.classroom?.name ?? "—"}</td>
                <td><Badge tone={STATE[state].tone}>{STATE[state].label}</Badge></td>
                <td className="tabular-nums">{state === "cancelled" ? "—" : `${here} of ${exp}`}</td>
                <td className="text-right">
                  {state !== "cancelled" && (
                    <Link href={`/admin/attendance/session/${s.id}`} className="text-sm font-semibold text-primary-600 hover:underline">
                      {state === "not_open" ? "Start" : state === "open" ? "Open register" : "View"}
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
