import type { Metadata } from "next";
import Link from "next/link";
import { BanknotesIcon, ClipboardDocumentCheckIcon, PlayCircleIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { COURSE_MODES } from "@/modules/courses/slug";
import { Badge, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { StatRow } from "@/components/admin/stat-tile";
import { learningNav } from "./nav";

export const metadata: Metadata = { title: "Online learning" };

/** Online learning → courses with their content, students and sales (docs/modules/02-online-learning.md § 13). */
export default async function LearningPage() {
  await requireStaff("learning.view");
  const settings = await getSettings();
  const monthStart = new Date(`${todayIso(settings.timezone).slice(0, 8)}01T00:00:00Z`);
  const [courses, month, toGrade, learners] = await Promise.all([
    db.course.findMany({
      where: { status: { not: "ARCHIVED" }, OR: [{ mode: { in: ["ONLINE", "HYBRID"] } }, { onlineForOffline: true }, { sections: { some: {} } }] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, mode: true, status: true, accessDays: true, fee: true, registrationFee: true,
        sections: { select: { _count: { select: { lessons: true } } } },
        _count: { select: { enrolments: { where: { mode: { in: ["ONLINE", "HYBRID"] }, status: { in: ["ACTIVE", "COMPLETED"] } } }, orders: { where: { status: "PAID" } }, reviews: { where: { status: "APPROVED" } } } },
      },
    }),
    db.onlineOrder.aggregate({ where: { status: "PAID", paidAt: { gte: monthStart } }, _sum: { total: true }, _count: true }),
    db.assignmentSubmission.count({ where: { status: "SUBMITTED" } }),
    db.enrolment.count({ where: { mode: { in: ["ONLINE", "HYBRID"] }, status: "ACTIVE", accessRevokedAt: null } }),
  ]);

  return (
    <>
      <PageHeader title="Online learning" description="Recorded lessons, quizzes, practical assignments and online sales." />
      <ClusterLayout items={await learningNav()}>
        <StatRow
          tiles={[
            { label: "Online sales this month", value: formatINR(month._sum.total ?? 0), icon: BanknotesIcon, sub: `${month._count} orders`, url: "/admin/learning/orders" },
            { label: "Active online learners", value: String(learners), icon: UserGroupIcon, url: "/admin/learning/students" },
            { label: "Assignments to grade", value: String(toGrade), icon: ClipboardDocumentCheckIcon, url: "/admin/learning/assignments", color: toGrade ? "amber" : "teal" },
          ]}
        />
        <Table
          head={["Course", "Content", "Access", "Price online", "Learners", "Sales", ""]}
          empty={courses.length ? undefined : "No online courses"}
          emptyText="Set a course's mode to Online or Hybrid (Courses → Details), or tick “Online lessons for classroom students” on its content page."
          emptyIcon={PlayCircleIcon}
        >
          {courses.map((c) => {
            const lessons = c.sections.reduce((n, s) => n + s._count.lessons, 0);
            return (
              <tr key={c.id}>
                <td>
                  <Link href={`/admin/learning/courses/${c.id}`} className="font-medium hover:text-primary-600">{c.name}</Link>
                  <p className="mt-1 flex gap-1"><Badge tone="brand">{COURSE_MODES[c.mode]}</Badge>{c.status !== "PUBLISHED" && <Badge tone="amber">{c.status.toLowerCase()}</Badge>}</p>
                </td>
                <td className="text-gray-600">{c.sections.length} sections · {lessons} lessons</td>
                <td className="text-gray-600">{c.accessDays ? `${c.accessDays} days` : "Lifetime"}</td>
                <td>{c.mode === "OFFLINE" ? <span className="text-gray-400">Not sold online</span> : formatINR(toNumber(c.fee) + toNumber(c.registrationFee))}</td>
                <td>{c._count.enrolments}</td>
                <td>{c._count.orders}</td>
                <td><Link href={`/admin/learning/courses/${c.id}`} className="text-sm font-semibold text-primary-600 hover:underline">Content</Link></td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
