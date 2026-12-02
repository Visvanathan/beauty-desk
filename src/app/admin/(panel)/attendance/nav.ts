import { db } from "@/lib/db";
import type { ClusterItem } from "@/components/admin/cluster-nav";
import { branchScope, type StaffWithRole } from "@/modules/team/access";

const ATTENDANCE_NAV: ClusterItem[] = [
  { label: "Registers", href: "/admin/attendance", icon: "calendar", match: ["/admin/attendance/session"] },
  { label: "Leave requests", href: "/admin/attendance/leave", icon: "approve" },
  { label: "Low attendance", href: "/admin/attendance/low", icon: "chart" },
  { label: "Staff check-ins", href: "/admin/attendance/staff", icon: "clock" },
];

/** The Attendance sub-navigation, with the number of leave requests waiting. */
export async function attendanceNav(me: StaffWithRole): Promise<ClusterItem[]> {
  const scope = branchScope(me);
  const waiting = await db.leaveRequest.count({ where: { status: "PENDING", ...(scope && { student: { branchId: { in: scope } } }) } });
  return ATTENDANCE_NAV.map((i) => (i.href.endsWith("/leave") && waiting ? { ...i, badge: waiting } : i));
}
