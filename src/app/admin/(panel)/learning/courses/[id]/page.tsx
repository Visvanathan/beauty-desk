import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDownIcon, ArrowUpIcon, Cog6ToothIcon, EyeIcon, PencilSquareIcon, PlusIcon, QuestionMarkCircleIcon, RectangleStackIcon, TrashIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { isoDate } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { can, requireStaff } from "@/modules/team/access";
import { refreshVideo } from "@/modules/video/service";
import { videoProvider } from "@/modules/video/provider";
import { createLesson, deleteSection, move, saveCourseOnline, saveSection } from "@/modules/learning/admin-actions";
import { formatDuration, LESSON_KINDS } from "@/modules/learning/rules";
import { Badge, ButtonLink, Card, Checkbox, Field, Input, PageHeader, Select } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../../nav";
import { ActionButton, InlineForm } from "../../forms";

export const metadata: Metadata = { title: "Course content" };

const STATUS_TONE = { READY: "green", PROCESSING: "blue", UPLOADING: "amber", FAILED: "red" } as const;

/** Content builder (docs/modules/02-online-learning.md § 4, § 11, § 13): sections, lessons, access and drip. */
export default async function CourseContentPage({ params }: PageProps<"/admin/learning/courses/[id]">) {
  const me = await requireStaff("learning.view");
  const id = Number((await params).id);
  const course = Number.isInteger(id)
    ? await db.course.findUnique({
        where: { id },
        include: {
          sections: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { lessons: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { video: true } } } },
          _count: { select: { quizQuestions: true } },
        },
      })
    : null;
  if (!course) notFound();
  const edit = can(me, "learning.edit");
  // videos still encoding at Bunny: ask once per page view (the webhook usually gets there first)
  for (const v of course.sections.flatMap((s) => s.lessons.map((l) => l.video)).filter((v) => v && v.provider === "bunny" && (v.status === "PROCESSING" || v.status === "UPLOADING"))) await refreshVideo(v!.id);
  const lessonsTotal = course.sections.reduce((n, s) => n + s.lessons.length, 0);
  const minutes = Math.round(course.sections.flatMap((s) => s.lessons).reduce((n, l) => n + (l.video?.durationSec || l.durationSec), 0) / 60);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: course.name }]}
        title={course.name}
        description={`${course.sections.length} sections · ${lessonsTotal} lessons · ${minutes} minutes`}
        actions={
          <>
            <ButtonLink href={`/admin/learning/courses/${course.id}/questions`} variant="secondary" icon={QuestionMarkCircleIcon}>Question bank ({course._count.quizQuestions})</ButtonLink>
            <ButtonLink href={`/courses/${course.slug}`} variant="secondary" icon={EyeIcon} target="_blank">Course page</ButtonLink>
          </>
        }
      />
      <ClusterLayout items={await learningNav()}>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-6">
            {course.sections.map((s, si) => (
              <Card
                key={s.id}
                icon={RectangleStackIcon}
                title={`${si + 1}. ${s.title}`}
                description={[s.unlockDays ? `Unlocks ${s.unlockDays} days after enrolment` : null, s.unlockOn ? `Unlocks on ${isoDate(s.unlockOn)}` : null].filter(Boolean).join(" · ") || undefined}
                actions={
                  edit && (
                    <div className="flex items-center gap-1">
                      <ActionButton action={move.bind(null, "section", s.id, -1)} title="Move up"><ArrowUpIcon className="size-4" /></ActionButton>
                      <ActionButton action={move.bind(null, "section", s.id, 1)} title="Move down"><ArrowDownIcon className="size-4" /></ActionButton>
                      <ActionModal label="Edit section" iconOnly icon={<PencilSquareIcon className="size-5" />} title="Edit section" submitLabel="Save" action={saveSection.bind(null, course.id, s.id)}>
                        <SectionFields title={s.title} unlockDays={s.unlockDays} unlockOn={s.unlockOn ? isoDate(s.unlockOn) : ""} />
                      </ActionModal>
                      {s.lessons.length === 0 && <ActionModal label="Delete section" iconOnly icon={<TrashIcon className="size-5" />} title="Delete this section?" submitLabel="Delete" submitVariant="danger" action={deleteSection.bind(null, s.id)} />}
                    </div>
                  )
                }
                bodyClassName="p-0"
              >
                <ol className="divide-y divide-gray-950/5">
                  {s.lessons.map((l) => (
                    <li key={l.id} className="flex items-center gap-3 px-6 py-3">
                      <div className="min-w-0 flex-1">
                        <Link href={`/admin/learning/courses/${course.id}/lessons/${l.id}`} className="font-medium hover:text-primary-600">{l.title}</Link>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                          {LESSON_KINDS[l.kind]}
                          {formatDuration(l.video?.durationSec || l.durationSec) && <span>· {formatDuration(l.video?.durationSec || l.durationSec)}</span>}
                          {l.isPreview && <Badge tone="violet">Free preview</Badge>}
                          {!l.isRequired && <Badge>Optional</Badge>}
                          {l.kind === "VIDEO" && (l.video ? <Badge tone={STATUS_TONE[l.video.status]}>{l.video.status.toLowerCase()}</Badge> : <Badge tone="amber">no video yet</Badge>)}
                          {l.kind === "PDF" && !l.file && <Badge tone="amber">no file yet</Badge>}
                          {(l.unlockDays || l.unlockOn) && <Badge tone="blue">drip</Badge>}
                        </p>
                      </div>
                      {edit && (
                        <div className="flex items-center">
                          <ActionButton action={move.bind(null, "lesson", l.id, -1)} title="Move up"><ArrowUpIcon className="size-4" /></ActionButton>
                          <ActionButton action={move.bind(null, "lesson", l.id, 1)} title="Move down"><ArrowDownIcon className="size-4" /></ActionButton>
                        </div>
                      )}
                    </li>
                  ))}
                  {s.lessons.length === 0 && <li className="px-6 py-4 text-sm text-gray-500">No lessons yet.</li>}
                </ol>
                {edit && (
                  <div className="border-t border-gray-200 px-6 py-3">
                    <ActionModal label="Add lesson" variant="link" icon={<PlusIcon className="size-4" />} title={`New lesson in “${s.title}”`} submitLabel="Create and edit" action={createLesson.bind(null, s.id)}>
                      <Field label="Kind" htmlFor={`k${s.id}`}>
                        <Select id={`k${s.id}`} name="kind" defaultValue="VIDEO">
                          {Object.entries(LESSON_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </Select>
                      </Field>
                      <Field label="Title" htmlFor={`t${s.id}`}><Input id={`t${s.id}`} name="title" required placeholder="e.g. Prepping the skin" /></Field>
                    </ActionModal>
                  </div>
                )}
              </Card>
            ))}
            {course.sections.length === 0 && <Card><p className="text-sm text-gray-500">No content yet. Add the first section, then its lessons.</p></Card>}
            {edit && (
              <ActionModal label="Add section" icon={<PlusIcon className="size-5" />} title="New section" submitLabel="Add" action={saveSection.bind(null, course.id, null)}>
                <SectionFields title="" unlockDays={null} unlockOn="" />
              </ActionModal>
            )}
          </div>

          <Card icon={Cog6ToothIcon} title="Access and drip" className="h-fit">
            <InlineForm action={saveCourseOnline.bind(null, course.id)} disabled={!edit}>
              <Checkbox name="lifetime" label="Lifetime access" defaultChecked={!course.accessDays} disabled={!edit} />
              <Field label="Or access for (days from purchase)" htmlFor="accessDays"><Input id="accessDays" name="accessDays" type="number" min={1} defaultValue={course.accessDays ?? ""} disabled={!edit} /></Field>
              <Checkbox name="lessonsInOrder" label="Lessons in order" help="Each lesson stays locked until the one before it is complete." defaultChecked={course.lessonsInOrder} disabled={!edit} />
              <Checkbox name="onlineForOffline" label="Online lessons for classroom students" help="Offline students of this course get the lessons as revision, free." defaultChecked={course.onlineForOffline} disabled={!edit} />
              <Field label="Price before offer (₹, shown struck out)" htmlFor="mrp"><Input id="mrp" name="mrp" inputMode="decimal" defaultValue={course.mrp ? toNumber(course.mrp) : ""} disabled={!edit} /></Field>
              <Field label="Intro video embed link" htmlFor="introVideoUrl" help="YouTube / Vimeo / Bunny embed URL for the course page."><Input id="introVideoUrl" name="introVideoUrl" defaultValue={course.introVideoUrl ?? ""} disabled={!edit} /></Field>
              <p className="text-xs text-gray-500">The online price is the course fee plus registration fee (Courses → Details). Videos are stored with the <b>{videoProvider()}</b> provider (VIDEO_PROVIDER in .env).</p>
            </InlineForm>
          </Card>
        </div>
      </ClusterLayout>
    </>
  );
}

function SectionFields({ title, unlockDays, unlockOn }: { title: string; unlockDays: number | null; unlockOn: string }) {
  return (
    <div className="space-y-4">
      <Field label="Section name"><Input name="title" defaultValue={title} required placeholder="e.g. Module 1: Skin prep" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Unlock after (days)" help="From the student's enrolment. Blank = at once."><Input name="unlockDays" type="number" min={0} defaultValue={unlockDays ?? ""} /></Field>
        <Field label="Or unlock on"><Input name="unlockOn" type="date" defaultValue={unlockOn} /></Field>
      </div>
    </div>
  );
}
