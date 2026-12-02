import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardDocumentCheckIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { whenLabel } from "@/modules/crm/rules";
import { Badge, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../nav";

export const metadata: Metadata = { title: "Assignments" };

const TABS = [
  { id: "SUBMITTED", label: "To grade" },
  { id: "REDO", label: "Redo asked" },
  { id: "APPROVED", label: "Approved" },
] as const;

/** Grading queue (docs/modules/02-online-learning.md § 8): oldest first. Trainers see the courses they teach. */
export default async function AssignmentsPage({ searchParams }: PageProps<"/admin/learning/assignments">) {
  const me = await requireStaff("learning.view");
  const sp = await searchParams;
  const status = TABS.find((t) => t.id === sp.status)?.id ?? "SUBMITTED";
  const tz = (await getSettings()).timezone;
  // trainers (own records only) see the courses they teach
  const trainer = me.role.ownRecordsOnly ? await db.trainer.findUnique({ where: { staffId: me.id }, select: { courses: { select: { courseId: true } } } }) : null;
  const courseFilter = me.role.ownRecordsOnly ? { lesson: { section: { courseId: { in: trainer?.courses.map((c) => c.courseId) ?? [] } } } } : {};
  const rows = await db.assignmentSubmission.findMany({
    where: { status, ...courseFilter },
    orderBy: { createdAt: status === "SUBMITTED" ? "asc" : "desc" },
    take: 100,
    include: { lesson: { select: { title: true, section: { select: { course: { select: { name: true } } } } } }, enrolment: { select: { student: { select: { name: true, admissionNo: true } } } } },
  });
  const now = new Date();

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Assignments" }]} title="Assignments" description="Open a submission, score the rubric, write feedback and approve or ask for a redo." />
      <ClusterLayout items={await learningNav()}>
        <nav className="flex gap-1 border-b border-gray-200" aria-label="Status">
          {TABS.map((t) => (
            <Link key={t.id} href={`/admin/learning/assignments${t.id === "SUBMITTED" ? "" : `?status=${t.id}`}`} className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${status === t.id ? "border-primary-600 text-primary-600" : "border-transparent text-gray-500 hover:text-gray-700"}`}>{t.label}</Link>
          ))}
        </nav>
        <Table head={["Student", "Assignment", "Sent", ""]} empty={rows.length ? undefined : status === "SUBMITTED" ? "Nothing to grade" : "None"} emptyIcon={ClipboardDocumentCheckIcon}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <p className="font-medium">{r.enrolment.student.name}</p>
                <p className="text-xs text-gray-500">{r.enrolment.student.admissionNo}</p>
              </td>
              <td>
                <p>{r.lesson.title}{r.attempt > 1 && <span className="ml-2"><Badge tone="amber">attempt {r.attempt}</Badge></span>}</p>
                <p className="text-xs text-gray-500">{r.lesson.section.course.name}</p>
              </td>
              <td className="text-gray-600">{whenLabel(r.createdAt, now, tz)}</td>
              <td className="text-right"><Link href={`/admin/learning/assignments/${r.id}`} className="text-sm font-semibold text-primary-600 hover:underline">{status === "SUBMITTED" ? "Grade" : "Open"}</Link></td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
