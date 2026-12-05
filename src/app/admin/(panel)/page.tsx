import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRightIcon,
  BanknotesIcon,
  BookOpenIcon,
  BuildingStorefrontIcon,
  ClipboardDocumentCheckIcon,
  ClockIcon,
  FunnelIcon,
  IdentificationIcon,
  UserGroupIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import { addDays, formatDay, todayIso, zonedToUtc } from "@/lib/dates";
import { can, requireStaff } from "@/modules/team/access";
import type { Permission } from "@/modules/team/permissions";
import { leadWhere } from "@/modules/crm/service";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { Card } from "@/components/ui";
import { StatRow, type StatTileProps } from "@/components/admin/stat-tile";
import { periodParams } from "@/components/admin/period-filter";
import { insightScope } from "@/modules/insights/service";
import { periodRange } from "@/modules/insights/rules";
import { FounderDashboard } from "./founder-dashboard";

export const metadata: Metadata = { title: "Dashboard" };

const ACTIONS: { label: string; text: string; href: string; icon: StatTileProps["icon"]; permission: Permission }[] = [
  { label: "New admission", text: "Enrol a student in a course", href: "/admin/admissions/new", icon: UserPlusIcon, permission: "admissions.view" },
  { label: "Collect a fee", text: "Take a payment and print a receipt", href: "/admin/fees/collect", icon: BanknotesIcon, permission: "fees.view" },
  { label: "Today's follow-ups", text: "Call back the enquiries due today", href: "/admin/enquiries/follow-ups", icon: ClockIcon, permission: "enquiries.view" },
  { label: "Attendance", text: "Open today's class registers", href: "/admin/attendance", icon: ClipboardDocumentCheckIcon, permission: "attendance.view" },
  { label: "Students", text: "Search profiles, fees and documents", href: "/admin/students", icon: IdentificationIcon, permission: "students.view" },
  { label: "Courses", text: "Edit courses shown on the website", href: "/admin/courses", icon: BookOpenIcon, permission: "courses.view" },
];

function greeting(timeZone: string) {
  const h = Number(new Date().toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/**
 * The staff home: today's numbers for the signed-in role and shortcuts to daily work. Roles that may
 * see money ("Dashboard money") get the founder dashboard (docs/modules/05-founder-dashboard.md) instead of the small tiles.
 */
export default async function DashboardPage({ searchParams }: PageProps<"/admin">) {
  const [staff, settings] = await Promise.all([requireStaff(), getSettings()]);
  const founder = can(staff, "dashboard.view");
  const tz = settings.timezone;
  const today = todayIso(tz);
  const startOfToday = zonedToUtc(today, "00:00", tz);
  const endOfToday = zonedToUtc(addDays(today, 1), "00:00", tz);
  const leads = can(staff, "enquiries.view") ? leadWhere(staff) : null;
  const academy = settings.feature_academy;
  const [staffCount, branchCount, newToday, dueToday, activeStudents, liveCourses] = await Promise.all([
    db.staff.count({ where: { isActive: true } }),
    db.branch.count({ where: { isActive: true } }),
    leads ? db.lead.count({ where: { AND: [leads, { createdAt: { gte: startOfToday } }] } }) : 0,
    leads ? db.lead.count({ where: { ownerId: staff.id, stage: { isWon: false }, nextFollowUpAt: { lt: endOfToday } } }) : 0,
    academy && can(staff, "students.view") ? db.student.count({ where: { status: "ACTIVE" } }) : null,
    academy && can(staff, "courses.view") ? db.course.count({ where: { status: "PUBLISHED" } }) : null,
  ]);

  const tiles: StatTileProps[] = [
    ...(leads
      ? [
          { label: "My follow-ups due", icon: ClockIcon, color: "rose" as const, value: dueToday, sub: "Overdue and today", url: "/admin/enquiries/follow-ups", pulse: dueToday > 0 },
          { label: "New enquiries", icon: FunnelIcon, color: "amber" as const, value: newToday, sub: "Since midnight", url: "/admin/enquiries" },
        ]
      : []),
    ...(activeStudents !== null ? [{ label: "Active students", icon: IdentificationIcon, color: "teal" as const, value: activeStudents, sub: "Currently learning", url: "/admin/students" }] : []),
    ...(liveCourses !== null ? [{ label: "Live courses", icon: BookOpenIcon, color: "violet" as const, value: liveCourses, sub: "On the website", url: "/admin/courses" }] : []),
    { label: "Active staff", icon: UserGroupIcon, color: "sky", value: staffCount, sub: "Can sign in", url: "/admin/team/users" },
    { label: "Branches", icon: BuildingStorefrontIcon, color: "indigo", value: branchCount, sub: "Open", url: "/admin/settings/branches" },
  ];
  async function founderSection() {
    const f = periodParams(await searchParams);
    const { scope, branches, branchId } = await insightScope(staff, f.branch);
    return (
      <FounderDashboard
        period={periodRange(f.key, new Date(), tz, f.custom)}
        scope={scope}
        branches={branches}
        branchId={branchId}
        tz={tz}
        today={today}
        academyName={settings.academy_name}
        features={{ academy, online: settings.feature_online_learning, bookings: settings.feature_parlour }}
      />
    );
  }
  const actions = ACTIONS.filter((a) => can(staff, a.permission) && (a.permission === "enquiries.view" || academy));

  return (
    <>
      <section className="relative mb-8 overflow-hidden rounded-2xl bg-gray-950 px-6 py-8 text-white sm:px-8">
        <div aria-hidden className="absolute -right-16 -top-20 size-64 rounded-full bg-primary-600/40 blur-2xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-white/60">{formatDay(today, { year: true })}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{greeting(tz)}, {staff.name.split(" ")[0]}</h1>
            <p className="mt-1 text-sm text-white/70">{settings.academy_name} · signed in as {staff.role.name}</p>
          </div>
          {leads && dueToday > 0 && (
            <Link href="/admin/enquiries/follow-ups" className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-gray-950 hover:bg-gray-100">
              {dueToday} follow-up{dueToday === 1 ? "" : "s"} waiting <ArrowRightIcon className="size-4" />
            </Link>
          )}
        </div>
      </section>

      {founder ? await founderSection() : <StatRow tiles={tiles} />}

      {actions.length > 0 && (
        <Card title="Quick actions" description="Shortcuts to the jobs you do every day." className="mt-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {actions.map((a) => (
              <Link key={a.href} href={a.href} className="group flex items-center gap-4 rounded-xl p-4 ring-1 ring-gray-950/5 transition hover:bg-gray-50 hover:ring-primary-600/30">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-700"><a.icon className="size-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-gray-950">{a.label}</span>
                  <span className="block truncate text-xs text-gray-500">{a.text}</span>
                </span>
                <ArrowRightIcon className="size-4 text-gray-400 transition group-hover:translate-x-0.5 group-hover:text-primary-600" />
              </Link>
            ))}
          </div>
        </Card>
      )}

      <Card title="Your website" description="What visitors see. Course pages update when you edit courses." className="mt-6">
        <div className="flex flex-wrap gap-3 text-sm">
          {[["/", "Home page"], ["/courses", "Courses"], ["/enquiry", "Enquiry form"], ["/login", "Student login"]].map(([href, label]) => (
            <a key={href} href={href} target="_blank" rel="noreferrer" className="rounded-lg px-3 py-2 font-medium text-gray-700 ring-1 ring-gray-950/10 hover:bg-gray-50">{label} ↗</a>
          ))}
        </div>
      </Card>
    </>
  );
}
