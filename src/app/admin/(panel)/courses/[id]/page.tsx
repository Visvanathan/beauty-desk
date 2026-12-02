import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDaysIcon, PlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { can, requireStaff } from "@/modules/team/access";
import type { PlanPart } from "@/modules/courses/fee-plans";
import { COURSE_MODES, COURSE_STATUSES } from "@/modules/courses/slug";
import { Alert, Badge, ButtonLink, Card, PageHeader, cx } from "@/components/ui";
import { CourseForm } from "../course-form";
import { SyllabusEditor } from "../syllabus-editor";
import { FeePlansEditor } from "../fee-plans-editor";
import { AssessmentsEditor } from "../assessments-editor";

export const metadata: Metadata = { title: "Course" };

const TABS = [
  { id: "details", label: "Details" },
  { id: "syllabus", label: "Syllabus" },
  { id: "fees", label: "Fee plans" },
  { id: "assessments", label: "Assessments" },
  { id: "batches", label: "Batches" },
] as const;

export default async function CoursePage({ params, searchParams }: PageProps<"/admin/courses/[id]">) {
  const me = await requireStaff("courses.view");
  const id = Number((await params).id);
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab)?.id ?? "details";

  const course = Number.isInteger(id)
    ? await db.course.findUnique({
        where: { id },
        include: {
          branches: { select: { branchId: true } },
          modules: { orderBy: { sortOrder: "asc" }, include: { topics: { orderBy: { sortOrder: "asc" } } } },
          feePlans: { orderBy: { sortOrder: "asc" } },
          assessmentPlans: { orderBy: { sortOrder: "asc" }, include: { _count: { select: { results: true } } } },
          batches: { orderBy: { startDate: "desc" }, include: { branch: { select: { name: true } } } },
        },
      })
    : null;
  if (!course) notFound();
  const readOnly = !can(me, "courses.edit");

  const [categories, branches] = await Promise.all([
    db.courseCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.branch.findMany({ where: { isActive: true, hasAcademy: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
  ]);
  const rules = (course.certificateRules ?? {}) as Partial<{ minAttendance: number; assessmentsPassed: boolean; feesPaid: boolean; lessonsCompleted: boolean }>;
  const total = toNumber(course.fee) + toNumber(course.kitFee) + toNumber(course.registrationFee);
  const counts = { syllabus: course.modules.length, fees: course.feePlans.length, assessments: course.assessmentPlans.length, batches: course.batches.length };

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Courses", href: "/admin/courses" }, { label: course.name }]}
        title={course.name}
        description={
          <span className="flex flex-wrap items-center gap-2 text-base">
            <code className="rounded bg-gray-100 px-1.5 py-0.5 text-sm">{course.code}</code>
            <Badge tone="brand">{COURSE_MODES[course.mode]}</Badge>
            <Badge tone={course.status === "PUBLISHED" ? "green" : "amber"}>{COURSE_STATUSES[course.status]}</Badge>
          </span>
        }
        actions={can(me, "batches.edit") && course.mode !== "ONLINE" && <ButtonLink href={`/admin/batches/new?course=${course.id}`} icon={PlusIcon} variant="secondary">New batch</ButtonLink>}
      />

      {sp.new === "1" && <div className="mb-6"><Alert tone="green">Course created. Now add its syllabus, then its fee plans.</Alert></div>}

      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-gray-200" aria-label="Course sections">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/admin/courses/${course.id}${t.id === "details" ? "" : `?tab=${t.id}`}`}
            className={cx("-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium", tab === t.id ? "border-primary-600 text-primary-600" : "border-transparent text-gray-500 hover:text-gray-700")}
          >
            {t.label}
            {t.id !== "details" && (
              <span className={cx("ml-2 rounded-full px-1.5 py-0.5 text-xs", counts[t.id] ? "bg-gray-100 text-gray-600" : "bg-amber-50 text-amber-700")}>{counts[t.id]}</span>
            )}
          </Link>
        ))}
      </nav>

      {tab === "details" && (
        <CourseForm
          readOnly={readOnly}
          categories={categories}
          branches={branches}
          course={{
            id: course.id,
            name: course.name,
            code: course.code,
            categoryId: course.categoryId,
            mode: course.mode,
            level: course.level,
            durationValue: course.durationValue,
            durationUnit: course.durationUnit,
            totalHours: course.totalHours,
            summary: course.summary,
            description: course.description,
            highlights: Array.isArray(course.highlights) ? (course.highlights as string[]) : [],
            image: course.image,
            fee: toNumber(course.fee),
            kitFee: toNumber(course.kitFee),
            registrationFee: toNumber(course.registrationFee),
            gstRate: toNumber(course.gstRate),
            gstInclusive: course.gstInclusive,
            status: course.status,
            featured: course.featured,
            sortOrder: course.sortOrder,
            branchIds: course.branches.map((b) => b.branchId),
            rules: {
              minAttendance: rules.minAttendance ?? 75,
              assessmentsPassed: rules.assessmentsPassed ?? true,
              feesPaid: rules.feesPaid ?? true,
              lessonsCompleted: rules.lessonsCompleted ?? true,
            },
          }}
        />
      )}

      {tab === "syllabus" && (
        <SyllabusEditor
          courseId={course.id}
          readOnly={readOnly}
          totalHours={course.totalHours}
          initial={course.modules.map((m) => ({ id: m.id, title: m.title, topics: m.topics.map((t) => ({ id: t.id, title: t.title, hours: toNumber(t.plannedHours) })) }))}
        />
      )}

      {tab === "fees" && (
        <FeePlansEditor
          courseId={course.id}
          readOnly={readOnly}
          courseTotal={total}
          initial={course.feePlans.map((p) => ({ id: p.id, name: p.name, kind: p.kind, fullPaymentDiscount: toNumber(p.fullPaymentDiscount), isActive: p.isActive, parts: p.parts as PlanPart[] }))}
        />
      )}

      {tab === "assessments" && (
        <AssessmentsEditor
          courseId={course.id}
          readOnly={readOnly}
          modules={course.modules.map((m) => ({ id: m.id, title: m.title }))}
          templates={await db.certificateTemplate.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, isDefault: true } })}
          templateId={course.certificateTemplateId}
          initial={course.assessmentPlans.map((p) => ({
            id: p.id,
            name: p.name,
            kind: p.kind,
            moduleId: p.moduleId,
            maxMarks: p.maxMarks,
            passMarks: p.passMarks,
            weight: toNumber(p.weight),
            rubric: Array.isArray(p.rubric) ? (p.rubric as string[]) : [],
            results: p._count.results,
          }))}
        />
      )}

      {tab === "batches" && (
        <Card icon={CalendarDaysIcon} title="Batches of this course">
          {course.batches.length === 0 ? (
            <p className="text-sm text-gray-500">No batches yet.</p>
          ) : (
            <ul className="divide-y divide-gray-950/5">
              {course.batches.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <Link href={`/admin/batches/${b.id}`} className="font-medium hover:text-primary-600">{b.name}</Link>
                    <p className="text-xs text-gray-500">{b.branch.name} · starts {formatDay(b.startDate)}</p>
                  </div>
                  <Badge tone={b.status === "RUNNING" ? "green" : b.status === "OPEN" ? "blue" : "gray"}>{b.status.charAt(0) + b.status.slice(1).toLowerCase()}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
