import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentTextIcon, PencilSquareIcon, TrashIcon, VideoCameraIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { isoDate, zonedIsoDate, zonedTime } from "@/lib/dates";
import { can, requireStaff } from "@/modules/team/access";
import { getSettings } from "@/modules/settings/service";
import { refreshVideo } from "@/modules/video/service";
import { deleteLesson, saveLesson } from "@/modules/learning/admin-actions";
import { playbackFor } from "@/modules/learning/service";
import { formatDuration, LESSON_KINDS, parseAssignment, parseQuiz, QUESTION_KINDS } from "@/modules/learning/rules";
import { Badge, Card, Checkbox, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { VideoPlayer } from "@/app/portal/learn/video-player";
import { learningNav } from "../../../../nav";
import { InlineForm } from "../../../../forms";
import { VideoUploader } from "../../../../video-uploader";

export const metadata: Metadata = { title: "Lesson" };

/** Lesson editor: common fields, then what the kind needs (video, PDF, text, quiz, assignment, live). */
export default async function LessonEditorPage({ params }: PageProps<"/admin/learning/courses/[id]/lessons/[lesson]">) {
  const me = await requireStaff("learning.view");
  const p = await params;
  const lesson = await db.lesson.findFirst({
    where: { id: Number(p.lesson) || 0, section: { courseId: Number(p.id) || 0 } },
    include: { video: true, section: { include: { course: { select: { id: true, name: true } } } } },
  });
  if (!lesson) notFound();
  const course = lesson.section.course;
  const edit = can(me, "learning.edit");
  const settings = await getSettings();
  const video = lesson.video?.provider === "bunny" && lesson.video.status !== "READY" ? await refreshVideo(lesson.video.id) : lesson.video;
  const playback = playbackFor(video, `t${me.sessionId}`);
  const quiz = parseQuiz(lesson.quiz);
  const assignment = parseAssignment(lesson.assignment);
  const questions = lesson.kind === "QUIZ" ? await db.quizQuestion.findMany({ where: { courseId: course.id, isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, text: true, kind: true } }) : [];
  const liveLocal = lesson.liveAt ? `${zonedIsoDate(lesson.liveAt, settings.timezone)}T${zonedTime(lesson.liveAt, settings.timezone)}` : "";

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: course.name, href: `/admin/learning/courses/${course.id}` }, { label: lesson.title }]}
        title={lesson.title}
        description={<span className="flex items-center gap-2 text-base"><Badge tone="brand">{LESSON_KINDS[lesson.kind]}</Badge><span className="text-gray-500">in {lesson.section.title}</span></span>}
        actions={edit && <ActionModal label="Delete" icon={<TrashIcon className="size-5" />} title="Delete this lesson?" description="Students' progress on it is deleted too. Lessons with quiz attempts or submissions can't be deleted." submitLabel="Delete" submitVariant="danger" action={deleteLesson.bind(null, lesson.id)} />}
      />
      <ClusterLayout items={await learningNav()}>
        {lesson.kind === "VIDEO" && (
          <Card icon={VideoCameraIcon} title="Video" description={video ? `${video.provider === "bunny" ? "Bunny Stream" : "Stored on this server"} · ${video.status.toLowerCase()}${video.durationSec ? ` · ${formatDuration(video.durationSec)}` : ""}` : "No video yet."}>
            <div className="space-y-4">
              {playback && <div className="max-w-2xl"><VideoPlayer enrolmentId={null} lessonId={lesson.id} playback={playback} startAt={0} watermark={`Preview · ${me.name}`} track={false} /></div>}
              {video && video.status !== "READY" && video.status !== "FAILED" && <p className="text-sm text-gray-500">The video is being processed. Reload in a minute.</p>}
              {edit && <VideoUploader lessonId={lesson.id} hasVideo={!!video} />}
            </div>
          </Card>
        )}

        <Card icon={PencilSquareIcon} title="Lesson">
          <InlineForm action={saveLesson.bind(null, lesson.id)} disabled={!edit}>
            <Field label="Title" htmlFor="title" required><Input id="title" name="title" defaultValue={lesson.title} required /></Field>

            {lesson.kind === "TEXT" ? (
              <Field label="Text" htmlFor="body" help="Plain text; blank lines start a new paragraph."><Textarea id="body" name="body" rows={14} defaultValue={lesson.body ?? ""} /></Field>
            ) : (
              <Field label="Description" htmlFor="description" help="Shown under the lesson."><Textarea id="description" name="description" rows={3} defaultValue={lesson.description ?? ""} /></Field>
            )}

            {lesson.kind === "PDF" && (
              <div className="space-y-3 rounded-xl p-4 ring-1 ring-gray-950/10">
                <p className="flex items-center gap-2 text-sm font-medium"><DocumentTextIcon className="size-5 text-gray-400" /> {lesson.file ? <Link href={`/api/learning/lesson-file/${lesson.id}`} target="_blank" className="text-primary-600 hover:underline">{lesson.fileName ?? "Current file"}</Link> : "No file yet"}</p>
                <Field label={lesson.file ? "Replace the PDF" : "PDF file"} htmlFor="file" help="Up to 25 MB. Kept private: only students with access can open it."><input id="file" name="file" type="file" accept="application/pdf" className="block text-sm" /></Field>
                <Checkbox name="allowDownload" label="Students may download it" defaultChecked={lesson.allowDownload} />
              </div>
            )}

            {lesson.kind === "LIVE" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Zoom / Google Meet link" htmlFor="liveUrl" className="sm:col-span-2"><Input id="liveUrl" name="liveUrl" defaultValue={lesson.liveUrl ?? ""} placeholder="https://meet.google.com/…" /></Field>
                <Field label="Starts at" htmlFor="liveAt" help={`Academy time (${settings.timezone}). Join opens 10 minutes before.`}><Input id="liveAt" name="liveAt" type="datetime-local" defaultValue={liveLocal} /></Field>
                <Field label="Joining notes" htmlFor="body" className="sm:col-span-2"><Textarea id="body" name="body" rows={3} defaultValue={lesson.body ?? ""} /></Field>
              </div>
            )}

            {lesson.kind === "QUIZ" && (
              <div className="space-y-4 rounded-xl p-4 ring-1 ring-gray-950/10">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Pass mark (%)"><Input name="passPercent" type="number" min={0} max={100} defaultValue={quiz.passPercent} /></Field>
                  <Field label="Time limit (minutes)" help="0 = none"><Input name="timeLimitMin" type="number" min={0} defaultValue={quiz.timeLimitMin} /></Field>
                  <Field label="Attempts allowed" help="0 = unlimited"><Input name="attempts" type="number" min={0} defaultValue={quiz.attempts} /></Field>
                  <Field label="Show answers">
                    <Select name="showAnswers" defaultValue={quiz.showAnswers}>
                      <option value="after_submit">After each attempt</option>
                      <option value="after_pass">After passing</option>
                      <option value="never">Never</option>
                    </Select>
                  </Field>
                  <Field label="Attempt that counts">
                    <Select name="countMode" defaultValue={quiz.countMode}><option value="BEST">Best</option><option value="LAST">Last</option></Select>
                  </Field>
                  <Field label="Draw at random from the bank" help="Number of questions; 0 = use the ticked list"><Input name="randomCount" type="number" min={0} defaultValue={quiz.randomCount} /></Field>
                </div>
                <Checkbox name="shuffle" label="Shuffle the questions" defaultChecked={quiz.shuffle} />
                <div>
                  <p className="text-sm font-medium">Questions <Link href={`/admin/learning/courses/${course.id}/questions`} className="ml-2 text-primary-600 hover:underline">Edit the bank</Link></p>
                  {questions.length === 0 ? (
                    <p className="mt-2 text-sm text-gray-500">The course&apos;s question bank is empty. Add questions first.</p>
                  ) : (
                    <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto rounded-lg p-2 ring-1 ring-gray-950/5">
                      {questions.map((q) => (
                        <li key={q.id}>
                          <label className="flex items-start gap-2 text-sm">
                            <input type="checkbox" name="questionIds" value={q.id} defaultChecked={quiz.questionIds.includes(q.id)} className="mt-1 accent-primary-600" />
                            <span>{q.text} <span className="text-xs text-gray-400">({QUESTION_KINDS[q.kind]})</span></span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {lesson.kind === "ASSIGNMENT" && (
              <div className="space-y-4 rounded-xl p-4 ring-1 ring-gray-950/10">
                <Field label="Brief" help="The task, e.g. “Create a soft glam look on a model”."><Textarea name="brief" rows={4} defaultValue={assignment.brief} /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Checklist: what to show" help="One per line"><Textarea name="checklist" rows={4} defaultValue={assignment.checklist.join("\n")} /></Field>
                  <Field label="Rubric: what is scored" help="One per line; each scored 0–5"><Textarea name="rubric" rows={4} defaultValue={assignment.rubric.join("\n")} /></Field>
                  <Field label="Score out of"><Input name="maxScore" type="number" min={1} defaultValue={assignment.maxScore} /></Field>
                  <Field label="Due (days after unlock)" help="0 = no due date"><Input name="dueDays" type="number" min={0} defaultValue={assignment.dueDays} /></Field>
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              {lesson.kind !== "VIDEO" && <Field label="Duration (minutes)" help="For the curriculum"><Input name="durationMin" type="number" min={0} step="0.5" defaultValue={lesson.durationSec ? Math.round(lesson.durationSec / 6) / 10 : ""} /></Field>}
              <Field label="Unlock after (days)" help="From enrolment"><Input name="unlockDays" type="number" min={0} defaultValue={lesson.unlockDays ?? ""} /></Field>
              <Field label="Or unlock on"><Input name="unlockOn" type="date" defaultValue={lesson.unlockOn ? isoDate(lesson.unlockOn) : ""} /></Field>
            </div>
            <Checkbox name="isRequired" label="Required for completion" help="Counts towards progress and the certificate." defaultChecked={lesson.isRequired} />
            {(lesson.kind === "VIDEO" || lesson.kind === "PDF" || lesson.kind === "TEXT") && <Checkbox name="isPreview" label="Free preview" help="Anyone can watch it on the course page without buying." defaultChecked={lesson.isPreview} />}
          </InlineForm>
        </Card>
      </ClusterLayout>
    </>
  );
}
