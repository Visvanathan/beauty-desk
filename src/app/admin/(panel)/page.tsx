import type { Metadata } from "next";
import { BuildingStorefrontIcon, CheckCircleIcon, ClockIcon, FunnelIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { addDays, todayIso, zonedToUtc } from "@/lib/dates";
import { can } from "@/modules/team/access";
import { leadWhere } from "@/modules/crm/service";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import { getSettings } from "@/modules/settings/service";
import { Card, PageHeader } from "@/components/ui";
import { StatRow } from "@/components/admin/stat-tile";

export const metadata: Metadata = { title: "Dashboard" };

/**
 * Holding page. The real dashboard (docs/modules/05-founder-dashboard.md) is built after the
 * working areas, so its numbers are real (README → Build plan, Phase 12).
 */
export default async function DashboardPage() {
  const [staff, settings] = await Promise.all([requireStaff(), getSettings()]);
  const tz = settings.timezone;
  const startOfToday = zonedToUtc(todayIso(tz), "00:00", tz);
  const endOfToday = zonedToUtc(addDays(todayIso(tz), 1), "00:00", tz);
  const leads = can(staff, "enquiries.view") ? leadWhere(staff) : null;
  const [staffCount, branchCount, newToday, dueToday] = await Promise.all([
    db.staff.count({ where: { isActive: true } }),
    db.branch.count({ where: { isActive: true } }),
    leads ? db.lead.count({ where: { AND: [leads, { createdAt: { gte: startOfToday } }] } }) : 0,
    leads ? db.lead.count({ where: { ownerId: staff.id, stage: { isWon: false }, nextFollowUpAt: { lt: endOfToday } } }) : 0,
  ]);

  return (
    <>
      <PageHeader title={`Welcome, ${staff.name.split(" ")[0]}`} description={`${settings.academy_name} · ${staff.role.name}`} />
      <StatRow
        tiles={[
          ...(leads
            ? [
                { label: "My follow-ups due", icon: ClockIcon, color: "rose" as const, value: dueToday, sub: "Overdue and today", url: "/admin/enquiries/follow-ups" },
                { label: "New enquiries", icon: FunnelIcon, color: "amber" as const, value: newToday, sub: "Today", url: "/admin/enquiries" },
              ]
            : []),
          { label: "Active staff", icon: UserGroupIcon, color: "teal", value: staffCount, sub: "Can sign in", url: "/admin/team/users" },
          { label: "Branches", icon: BuildingStorefrontIcon, color: "indigo", value: branchCount, sub: "Active", url: "/admin/settings/branches" },
        ]}
      />
      <Card icon={CheckCircleIcon} title="Being built" description="Areas marked “Soon” in the menu open as each build phase is finished. The dashboard fills with admissions, fees and parlour numbers once those areas exist." className="mt-6">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
          <li className="text-gray-950">Foundation: staff, roles, branches, settings <span className="text-emerald-600">✓ done</span></li>
          <li>QR login for staff, students and clients (moved to the end)</li>
          <li className="text-gray-950">Courses, batches and timetable <span className="text-emerald-600">✓ done</span></li>
          <li className="text-gray-950">Enquiries <span className="text-emerald-600">✓ done</span></li>
          <li>Admissions and students</li>
          <li>Fees and payments</li>
          <li>Attendance</li>
          <li>Assessments and certificates</li>
          <li>Online learning</li>
          <li>Inventory</li>
          <li>Instagram and WhatsApp</li>
          <li>Founder dashboard and reports</li>
          <li>Parlour</li>
          <li>Mobile app and AI assistant</li>
          <li>Tests and going live</li>
        </ol>
      </Card>
    </>
  );
}
