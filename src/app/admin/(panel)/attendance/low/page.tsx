import type { Metadata } from "next";
import Link from "next/link";
import { ChartBarIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { isLow, type AttendanceSummary } from "@/modules/attendance/rules";
import { summaries } from "@/modules/attendance/service";
import { Badge, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { attendanceNav } from "../nav";

export const metadata: Metadata = { title: "Low attendance" };

/**
 * Students below the attendance threshold (Settings → Attendance), worst first. The same check runs
 * when a register closes, to bell the counsellor and message the student once per drop.
 */
export default async function LowAttendancePage() {
  const me = await requireStaff("attendance.view");
  const settings = await getSettings();
  const scope = branchScope(me);
  const threshold = Number(settings.attendance_low_percent) || 0;

  const enrolments = await db.enrolment.findMany({
    where: { status: "ACTIVE", ...(scope && { student: { branchId: { in: scope } } }) },
    orderBy: { student: { name: "asc" } },
    take: 500,
    select: {
      id: true,
      student: { select: { id: true, name: true, admissionNo: true, branch: { select: { name: true } } } },
      course: { select: { name: true } },
      batch: { select: { name: true } },
    },
  });
  const sums = await summaries(enrolments.map((e) => e.id), settings);

  // same rule as the check on closing a register: below the threshold and at least three classes counted
  const low: { e: (typeof enrolments)[number]; sum: AttendanceSummary }[] = [];
  for (const e of enrolments) {
    const sum = sums.get(e.id);
    if (sum && isLow(sum.percent, threshold) && sum.counted >= 3) low.push({ e, sum });
  }
  low.sort((a, b) => (a.sum.percent ?? 100) - (b.sum.percent ?? 100));

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Attendance", href: "/admin/attendance" }, { label: "Low attendance" }]}
        title="Low attendance"
        description={threshold > 0 ? `Active students below ${threshold}% across their courses.` : "Set a threshold in Settings → Attendance to see this list."}
      />
      <ClusterLayout items={await attendanceNav(me)}>
        <Table
          head={["Student", "Course", "Batch", "Attendance", "Classes", "Absent"]}
          empty={low.length ? undefined : "No one is below the threshold"}
          emptyText={low.length ? undefined : threshold > 0 ? "Every active student is at or above it." : "The threshold is not set."}
          emptyIcon={ChartBarIcon}
        >
          {low.map(({ e, sum }) => (
            <tr key={e.id} className="hover:bg-gray-50">
              <td>
                <Link href={`/admin/students/${e.student.id}?tab=attendance`} className="font-medium hover:text-primary-600">{e.student.name}</Link>
                <p className="text-xs text-gray-500">{e.student.admissionNo} · {e.student.branch.name}</p>
              </td>
              <td className="text-gray-600">{e.course.name}</td>
              <td className="text-gray-600">{e.batch?.name ?? "—"}</td>
              <td><Badge tone={(sum.percent ?? 0) < threshold / 2 ? "red" : "amber"}>{sum.percent ?? 0}%</Badge></td>
              <td className="tabular-nums text-gray-600">{sum.present + sum.late} of {sum.counted}</td>
              <td className="tabular-nums text-gray-600">{sum.absent}{sum.leave && !settings.attendance_leave_excused ? ` (+${sum.leave} leave)` : ""}</td>
            </tr>
          ))}
        </Table>
        {enrolments.length === 500 && <p className="text-sm text-gray-500">Showing the first 500 active enrolments. Narrow this down by branch if the list is long.</p>}
      </ClusterLayout>
    </>
  );
}
