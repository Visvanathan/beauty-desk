import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CameraIcon, ClipboardDocumentCheckIcon, TrashIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { assessmentStatus, gradeFor, parseGradeBands, rubricMax } from "@/modules/certificates/rules";
import { addResultPhotos, removeResultPhoto } from "@/modules/certificates/actions";
import { Badge, ButtonLink, Card, EmptyState, Field, PageHeader, Table, cx } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { MarksGrid } from "./marks-grid";

export const metadata: Metadata = { title: "Assessments" };

/**
 * A batch's assessments (docs/modules/01-academy-management.md § 10): pick an assessment, enter every
 * student's marks on one grid, add before / after photos, and see the weighted total and grade.
 */
export default async function BatchAssessmentsPage({ params, searchParams }: PageProps<"/admin/batches/[id]/assessments">) {
  const me = await requireStaff("certificates.view");
  const id = Number((await params).id);
  const sp = await searchParams;
  const batch = Number.isInteger(id)
    ? await db.batch.findFirst({
        where: { id, ...batchWhere(me) },
        include: { course: { select: { id: true, name: true, assessmentPlans: { orderBy: { sortOrder: "asc" } } } } },
      })
    : null;
  if (!batch) notFound();
  const plans = batch.course.assessmentPlans;
  const enrolments = await db.enrolment.findMany({
    where: { batchId: batch.id, status: { in: ["ACTIVE", "COMPLETED", "ON_HOLD"] } },
    orderBy: { student: { name: "asc" } },
    select: { id: true, student: { select: { id: true, name: true, admissionNo: true } }, results: { where: { planId: { in: plans.map((p) => p.id) } } } },
  });
  const settings = await getSettings();
  const bands = parseGradeBands(settings.grade_bands);
  const canEdit = can(me, "certificates.edit");
  const planId = Number(sp.plan);
  const plan = plans.find((p) => p.id === planId) ?? null;
  const planInputs = plans.map((p) => ({ id: p.id, name: p.name, maxMarks: p.maxMarks, passMarks: p.passMarks, weight: toNumber(p.weight) }));

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Batches", href: "/admin/batches" }, { label: batch.name, href: `/admin/batches/${batch.id}` }, { label: "Assessments" }]}
        title="Assessments"
        description={`${batch.course.name} · ${enrolments.length} student${enrolments.length === 1 ? "" : "s"}`}
        actions={can(me, "certificates.view") && <ButtonLink href={`/admin/certificates?batch=${batch.id}`} variant="secondary">Certificates</ButtonLink>}
      />

      {plans.length === 0 ? (
        <Card>
          <EmptyState icon={ClipboardDocumentCheckIcon} title="This course has no assessments" text="Add them in the course editor (Courses → the course → Assessments), then enter marks here." />
          {can(me, "courses.edit") && <div className="mt-4 text-center"><ButtonLink href={`/admin/courses/${batch.course.id}?tab=assessments`}>Add assessments</ButtonLink></div>}
        </Card>
      ) : (
        <div className="space-y-6">
          <nav className="flex flex-wrap gap-2" aria-label="Assessments">
            <Link href={`/admin/batches/${batch.id}/assessments`} className={cx("rounded-full px-3 py-1.5 text-sm font-semibold ring-1", !plan ? "bg-primary-600 text-white ring-primary-600" : "text-gray-600 ring-gray-950/10 hover:bg-gray-50")}>Summary</Link>
            {plans.map((p) => {
              const done = enrolments.filter((e) => e.results.some((r) => r.planId === p.id)).length;
              return (
                <Link key={p.id} href={`/admin/batches/${batch.id}/assessments?plan=${p.id}`} className={cx("rounded-full px-3 py-1.5 text-sm font-semibold ring-1", plan?.id === p.id ? "bg-primary-600 text-white ring-primary-600" : "text-gray-600 ring-gray-950/10 hover:bg-gray-50")}>
                  {p.name} <span className="ml-1 font-normal opacity-75">{done}/{enrolments.length}</span>
                </Link>
              );
            })}
          </nav>

          {!plan && (
            <Table head={["Student", ...plans.map((p) => p.name), "Weighted", "Grade"]} empty={enrolments.length ? undefined : "No students in this batch"}>
              {enrolments.map((e) => {
                const a = assessmentStatus(planInputs, e.results.map((r) => ({ planId: r.planId, marks: r.marks === null ? null : toNumber(r.marks) })));
                const grade = a.pending.length ? null : gradeFor(a.percent, bands);
                return (
                  <tr key={e.id} className="hover:bg-gray-50">
                    <td>
                      <Link href={`/admin/students/${e.student.id}?tab=certificates`} className="font-medium hover:text-primary-600">{e.student.name}</Link>
                      <p className="text-xs text-gray-500">{e.student.admissionNo}</p>
                    </td>
                    {plans.map((p) => {
                      const r = e.results.find((x) => x.planId === p.id);
                      const m = r?.marks === null || r?.marks === undefined ? null : toNumber(r.marks);
                      return (
                        <td key={p.id} className={cx("tabular-nums", r && (m === null || m < p.passMarks) && "text-red-600")}>
                          {!r ? <span className="text-gray-300">—</span> : m === null ? "Absent" : `${m}/${p.maxMarks}`}
                        </td>
                      );
                    })}
                    <td className="tabular-nums font-semibold">{a.percent === null ? "—" : `${a.percent}%`}</td>
                    <td>{a.pending.length ? <span className="text-xs text-gray-400">{a.pending.length} to mark</span> : grade ? <Badge tone="green">{grade}</Badge> : <Badge tone="red">Not passed</Badge>}</td>
                  </tr>
                );
              })}
            </Table>
          )}

          {plan && (
            <>
              <p className="text-sm text-gray-600">
                <Badge tone={plan.kind === "PRACTICAL" ? "brand" : "gray"}>{plan.kind === "PRACTICAL" ? "Practical" : "Theory"}</Badge>{" "}
                Out of {plan.maxMarks}, pass at {plan.passMarks}, weight {toNumber(plan.weight)}.
              </p>
              <MarksGrid
                key={plan.id}
                batchId={batch.id}
                planId={plan.id}
                kind={plan.kind}
                maxMarks={plan.maxMarks}
                passMarks={plan.passMarks}
                rubric={Array.isArray(plan.rubric) ? (plan.rubric as string[]) : []}
                rubricEach={rubricMax(plan.maxMarks, Array.isArray(plan.rubric) ? plan.rubric.length : 0)}
                readOnly={!canEdit}
                rows={enrolments.map((e) => {
                  const r = e.results.find((x) => x.planId === plan.id);
                  return {
                    enrolmentId: e.id,
                    name: e.student.name,
                    admissionNo: e.student.admissionNo,
                    marks: r?.marks === null || r?.marks === undefined ? null : toNumber(r.marks),
                    absent: !!r && r.marks === null,
                    rubricScores: (r?.rubricScores ?? {}) as Record<string, number>,
                    remarks: r?.remarks ?? "",
                  };
                })}
              />

              <Card icon={CameraIcon} title="Photos of the work" description="Before / after photos for each student's result. Used for marketing only when the student gave photo consent.">
                <ul className="divide-y divide-gray-950/5">
                  {enrolments.map((e) => {
                    const r = e.results.find((x) => x.planId === plan.id);
                    return (
                      <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                        <span className="w-48 shrink-0 text-sm font-medium">{e.student.name}</span>
                        <div className="flex flex-1 flex-wrap gap-2">
                          {r?.photos.map((url) => (
                            <span key={url} className="group relative">
                              <a href={url} target="_blank" rel="noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={url} alt={`Work by ${e.student.name}`} className="size-16 rounded-lg object-cover ring-1 ring-gray-950/10" />
                              </a>
                              {canEdit && (
                                <span className="absolute -right-2 -top-2 hidden rounded-full bg-white shadow group-hover:block">
                                  <ActionModal label="Remove photo" icon={<TrashIcon />} iconOnly title="Remove this photo?" submitLabel="Remove" submitVariant="danger" action={removeResultPhoto.bind(null, batch.id, r.id, url)} />
                                </span>
                              )}
                            </span>
                          ))}
                          {!r?.photos.length && <span className="text-sm text-gray-400">{r ? "No photos" : "Enter marks first"}</span>}
                        </div>
                        {canEdit && r && (
                          <ActionModal label="Add photos" icon={<CameraIcon />} title={`Photos: ${e.student.name}`} submitLabel="Upload" action={addResultPhotos.bind(null, batch.id, r.id)}>
                            <Field label="Photos" htmlFor={`ph-${r.id}`} help="JPG, PNG or WebP, up to 5 MB each, 8 per assessment.">
                              <input id={`ph-${r.id}`} name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" capture="environment" className="block w-full text-sm" />
                            </Field>
                          </ActionModal>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </>
          )}
        </div>
      )}
    </>
  );
}
