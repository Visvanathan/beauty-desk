import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClipboardDocumentCheckIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate } from "@/lib/dates";
import { can, requireStaff } from "@/modules/team/access";
import { gradeSubmission } from "@/modules/learning/admin-actions";
import { parseAssignment } from "@/modules/learning/rules";
import { Badge, Card, Field, PageHeader, Select, Textarea } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../../nav";
import { InlineForm } from "../../forms";
import { MarkupEditor } from "./markup-editor";

export const metadata: Metadata = { title: "Grade assignment" };

/** One submission: the brief, the student's photos / video, earlier attempts, and the grading form. */
export default async function GradePage({ params }: PageProps<"/admin/learning/assignments/[id]">) {
  const me = await requireStaff("learning.view");
  const id = Number((await params).id);
  const sub = Number.isInteger(id)
    ? await db.assignmentSubmission.findUnique({
        where: { id },
        include: { lesson: { include: { section: { select: { course: { select: { name: true } } } } } }, enrolment: { select: { id: true, student: { select: { name: true, admissionNo: true, photoConsent: true } } } } },
      })
    : null;
  if (!sub) notFound();
  const a = parseAssignment(sub.lesson.assignment);
  const files = (Array.isArray(sub.files) ? sub.files : []) as { name: string; type: string }[];
  const earlier = await db.assignmentSubmission.findMany({ where: { lessonId: sub.lessonId, enrolmentId: sub.enrolmentId, attempt: { lt: sub.attempt } }, orderBy: { attempt: "desc" }, select: { attempt: true, status: true, feedback: true, createdAt: true } });
  const scores = (sub.scores ?? {}) as Record<string, number>;
  const markups = (sub.markups ?? {}) as Record<string, unknown>;
  const edit = can(me, "learning.edit");

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Assignments", href: "/admin/learning/assignments" }, { label: sub.enrolment.student.name }]}
        title={sub.lesson.title}
        description={`${sub.enrolment.student.name} (${sub.enrolment.student.admissionNo}) · ${sub.lesson.section.course.name} · attempt ${sub.attempt}`}
      />
      <ClusterLayout items={await learningNav()}>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-6">
            <Card icon={PhotoIcon} title="Submitted work" description={`Sent ${formatDay(isoDate(sub.createdAt), { year: true })}${sub.galleryOk && sub.enrolment.student.photoConsent ? " · may be shown in the gallery" : ""}`}>
              {sub.note && <p className="mb-4 whitespace-pre-line rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{sub.note}</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                {files.map((f, i) =>
                  f.type === "video" ? (
                    <video key={i} src={`/api/learning/submission-file/${sub.id}/${i}`} controls className="w-full rounded-lg bg-black" />
                  ) : (
                    <div key={i}>
                      <a href={`/api/learning/submission-file/${sub.id}/${i}`} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={markups[String(i)] ? `/api/learning/submission-file/${sub.id}/${i}?markup=1` : `/api/learning/submission-file/${sub.id}/${i}`} alt={f.name} className="aspect-square w-full rounded-lg object-cover ring-1 ring-gray-950/10" />
                      </a>
                      {edit ? (
                        <MarkupEditor submissionId={sub.id} index={i} src={`/api/learning/submission-file/${sub.id}/${i}`} hasMarkup={Boolean(markups[String(i)])} />
                      ) : markups[String(i)] ? (
                        <p className="mt-1.5 text-xs text-gray-500">Marked up by the trainer</p>
                      ) : null}
                    </div>
                  ),
                )}
              </div>
            </Card>
            <Card icon={ClipboardDocumentCheckIcon} title="Brief">
              <p className="whitespace-pre-line text-sm text-gray-700">{a.brief || "No brief written."}</p>
              {a.checklist.length > 0 && <ul className="mt-3 list-disc pl-5 text-sm text-gray-600">{a.checklist.map((c) => <li key={c}>{c}</li>)}</ul>}
            </Card>
            {earlier.length > 0 && (
              <Card title="Earlier attempts">
                <ul className="space-y-3 text-sm">
                  {earlier.map((e) => <li key={e.attempt}><b>Attempt {e.attempt}</b> · {formatDay(isoDate(e.createdAt))} · <Badge tone={e.status === "REDO" ? "amber" : "green"}>{e.status.toLowerCase()}</Badge>{e.feedback && <p className="mt-1 text-gray-600">{e.feedback}</p>}</li>)}
                </ul>
              </Card>
            )}
          </div>

          <Card title={sub.status === "SUBMITTED" ? "Grade" : `Graded: ${sub.status === "APPROVED" ? "approved" : "redo"}`} className="h-fit">
            <InlineForm action={gradeSubmission.bind(null, sub.id)} submitLabel="Save grade" disabled={!edit}>
              {a.rubric.map((c) => (
                <Field key={c} label={c}>
                  <Select name={`score:${c}`} defaultValue={String(scores[c] ?? 3)}>
                    {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}
                  </Select>
                </Field>
              ))}
              <Field label="Feedback for the student"><Textarea name="feedback" rows={5} defaultValue={sub.feedback ?? ""} /></Field>
              <Field label="Result">
                <Select name="status" defaultValue={sub.status === "SUBMITTED" ? "" : sub.status} required>
                  <option value="" disabled>Choose…</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REDO">Redo: the student submits again</option>
                </Select>
              </Field>
            </InlineForm>
          </Card>
        </div>
      </ClusterLayout>
    </>
  );
}
