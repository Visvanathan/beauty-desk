import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowDownTrayIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ClipboardDocumentCheckIcon,
  DocumentTextIcon,
  LockClosedIcon,
  PencilSquareIcon,
  PlayCircleIcon,
  QuestionMarkCircleIcon,
  VideoCameraIcon,
} from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, formatTime, isoDate, zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { studentLogout } from "@/modules/students/login-actions";
import { dripStart, learnerEnrolment, playbackFor, requireLearner } from "@/modules/learning/service";
import { completedSet, courseLessons } from "@/modules/learning/progress";
import { joinLive } from "@/modules/learning/portal-actions";
import {
  canReview,
  countingAttempt,
  courseProgress,
  formatDuration,
  lessonLocks,
  liveJoinOpen,
  overTime,
  parseAssignment,
  parseQuiz,
  questionCorrect,
  showAnswersNow,
  type LessonKindKey,
} from "@/modules/learning/rules";
import { PortalShell, PORTAL_NAV } from "../../../portal-shell";
import { VideoPlayer } from "../../video-player";
import { AssignmentForm, CompleteButton, QuizForm, ReviewForm, StartQuizButton } from "../../lesson-forms";
import { LessonNotes } from "../../lesson-notes";

export const metadata: Metadata = { title: "Lesson", robots: { index: false, follow: false } };

const ICONS: Record<LessonKindKey, typeof PlayCircleIcon> = {
  VIDEO: PlayCircleIcon,
  PDF: DocumentTextIcon,
  TEXT: PencilSquareIcon,
  QUIZ: QuestionMarkCircleIcon,
  ASSIGNMENT: ClipboardDocumentCheckIcon,
  LIVE: VideoCameraIcon,
};

/** The course player (docs/modules/02-online-learning.md § 4–8): lesson list with locks and ticks, and the lesson. */
export default async function LessonPage({ params, searchParams }: PageProps<"/portal/learn/[enrolment]/[lesson]">) {
  const p = await params;
  const sp = await searchParams;
  const enrolmentId = Number(p.enrolment);
  const lessonId = Number(p.lesson);
  const { student, session } = await requireLearner(`/portal/learn/${enrolmentId}/${lessonId}`);
  const e = Number.isInteger(enrolmentId) ? await learnerEnrolment(student.id, enrolmentId) : null;
  if (!e) notFound();
  if (e.access !== "active") redirect("/portal/learn");
  const [sections, done, settings] = await Promise.all([courseLessons(e.courseId), completedSet(e.id), getSettings()]);
  const lessons = sections.flatMap((s) => s.lessons);
  const lesson = lessons.find((l) => l.id === lessonId);
  if (!lesson) notFound();
  const now = new Date();
  const locks = lessonLocks(sections, dripStart(e), done, e.course.lessonsInOrder, now);
  const lock = locks.get(lesson.id);
  const index = lessons.indexOf(lesson);
  const prev = lessons[index - 1];
  const next = lessons[index + 1];
  const progress = courseProgress(lessons, done);
  const progressRow = await db.lessonProgress.findUnique({ where: { enrolmentId_lessonId: { enrolmentId: e.id, lessonId: lesson.id } } });
  const isDone = done.has(lesson.id);
  const watermark = `${student.name} · ${student.phone.slice(-4)}`;
  const review = canReview(progress.percent) ? await db.review.findUnique({ where: { enrolmentId: e.id }, select: { rating: true, body: true, status: true } }) : null;
  const notes = lock?.locked ? [] : await db.lessonNote.findMany({ where: { enrolmentId: e.id, lessonId: lesson.id }, orderBy: [{ atSec: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], select: { id: true, atSec: true, body: true } });
  const Kind = ICONS[lesson.kind];

  return (
    <PortalShell settings={settings} caption="Student portal" logout={studentLogout} nav={PORTAL_NAV} active="/portal/learn">
      <Link href="/portal/learn" className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary"><ArrowLeftIcon className="size-4" /> My courses</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-serif text-3xl font-semibold text-secondary sm:text-4xl">{e.course.name}</h1>
        <p className="text-sm text-muted">{progress.done} of {progress.total} lessons · {progress.percent}%</p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-card"><div className="h-full bg-primary" style={{ width: `${progress.percent}%` }} /></div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <article className="min-w-0">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-primary"><Kind className="size-4" /> {lesson.kind === "ASSIGNMENT" ? "Practical assignment" : lesson.kind === "LIVE" ? "Live session" : lesson.kind.toLowerCase()}</p>
          <h2 className="mt-2 text-2xl font-semibold text-secondary">{lesson.title}</h2>

          <div className="mt-6">
            {lock?.locked ? (
              <div className="rounded-3xl border border-line bg-card p-10 text-center">
                <LockClosedIcon className="mx-auto size-10 text-muted" />
                <p className="mt-4 font-semibold text-secondary">{lock.reason === "drip" && lock.unlocksAt ? `Unlocks on ${formatDay(zonedIsoDate(lock.unlocksAt, settings.timezone), { year: true, weekday: true })}` : "Finish the lesson before this one to unlock it."}</p>
              </div>
            ) : (
              <LessonBody
                lesson={lesson}
                enrolmentId={e.id}
                sessionId={session.id}
                isDone={isDone}
                startAt={progressRow?.lastPositionSec ?? 0}
                watermark={watermark}
                tz={settings.timezone}
                sp={sp}
                maxMb={Math.round(Number(settings.learning_submission_mb)) || 25}
                photoConsent={student.photoConsent}
              />
            )}
          </div>

          {lesson.description && lesson.kind !== "TEXT" && <div className="mt-6 whitespace-pre-line text-[15px] leading-7 text-muted">{lesson.description}</div>}

          {!lock?.locked && lesson.kind !== "QUIZ" && (
            <div className="mt-8"><LessonNotes enrolmentId={e.id} lessonId={lesson.id} notes={notes} video={lesson.kind === "VIDEO"} /></div>
          )}

          <nav className="mt-10 flex justify-between gap-4 border-t border-line pt-6 text-sm font-semibold">
            {prev ? <Link href={`/portal/learn/${e.id}/${prev.id}`} className="inline-flex items-center gap-2 text-muted hover:text-primary"><ArrowLeftIcon className="size-4" /> Previous</Link> : <span />}
            {next && <Link href={`/portal/learn/${e.id}/${next.id}`} className="inline-flex items-center gap-2 rounded-full bg-secondary px-5 py-2.5 text-white">Next lesson <ArrowRightIcon className="size-4" /></Link>}
          </nav>

          {canReview(progress.percent) && (
            <section className="mt-10 rounded-3xl border border-line bg-card p-6">
              <h3 className="font-semibold text-secondary">{review ? "Your review" : "How is the course going?"}</h3>
              <p className="mt-1 text-sm text-muted">{review?.status === "PENDING" ? "Waiting for the academy to approve it." : review?.status === "APPROVED" ? "Shown on the course page. Thank you!" : "Rate the course to help others choose."}</p>
              <div className="mt-4"><ReviewForm enrolmentId={e.id} initial={review ? { rating: review.rating, body: review.body ?? "" } : null} /></div>
            </section>
          )}
        </article>

        <aside className="h-fit overflow-hidden rounded-3xl border border-line bg-card lg:sticky lg:top-24">
          {sections.map((s) => {
            const sp2 = courseProgress(s.lessons, done);
            return (
              <details key={s.id} open={s.lessons.some((l) => l.id === lesson.id) || sections.length <= 3} className="border-b border-line last:border-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
                  <span className="font-semibold text-secondary">{s.title}</span>
                  <span className="shrink-0 text-xs text-muted">{sp2.done}/{sp2.total}</span>
                </summary>
                <ol className="pb-2">
                  {s.lessons.map((l) => {
                    const lk = locks.get(l.id);
                    const Icon = done.has(l.id) ? CheckCircleIcon : lk?.locked ? LockClosedIcon : ICONS[l.kind];
                    const dur = formatDuration(l.video?.durationSec || l.durationSec);
                    return (
                      <li key={l.id}>
                        <Link
                          href={`/portal/learn/${e.id}/${l.id}`}
                          aria-current={l.id === lesson.id ? "page" : undefined}
                          className={`flex items-start gap-3 px-5 py-2.5 text-sm ${l.id === lesson.id ? "bg-accent/60 font-semibold text-secondary" : "text-muted hover:bg-surface"}`}
                        >
                          <Icon className={`mt-0.5 size-4 shrink-0 ${done.has(l.id) ? "text-green-600" : ""}`} />
                          <span className="flex-1">{l.title}</span>
                          {dur && <span className="shrink-0 text-xs tabular-nums">{dur}</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </details>
            );
          })}
        </aside>
      </div>
    </PortalShell>
  );
}

type LessonRow = Awaited<ReturnType<typeof courseLessons>>[number]["lessons"][number];

async function LessonBody({
  lesson,
  enrolmentId,
  sessionId,
  isDone,
  startAt,
  watermark,
  tz,
  sp,
  maxMb,
  photoConsent,
}: {
  lesson: LessonRow;
  enrolmentId: number;
  sessionId: number;
  isDone: boolean;
  startAt: number;
  watermark: string;
  tz: string;
  sp: Record<string, string | string[] | undefined>;
  maxMb: number;
  photoConsent: boolean;
}) {
  switch (lesson.kind) {
    case "VIDEO": {
      const playback = playbackFor(lesson.video, `s${sessionId}`, startAt);
      return playback ? (
        <VideoPlayer enrolmentId={enrolmentId} lessonId={lesson.id} playback={playback} startAt={startAt} watermark={watermark} />
      ) : (
        <p className="rounded-2xl bg-card p-8 text-center text-sm text-muted">This video is being prepared. Please check back soon.</p>
      );
    }
    case "PDF":
      return (
        <div className="space-y-4">
          {lesson.file ? (
            <>
              <iframe src={`/api/learning/lesson-file/${lesson.id}?e=${enrolmentId}#toolbar=0`} title={lesson.title} className="h-[70vh] w-full rounded-2xl border border-line bg-white" />
              {lesson.allowDownload && <a href={`/api/learning/lesson-file/${lesson.id}?e=${enrolmentId}&download=1`} className="inline-flex items-center gap-2 text-sm font-semibold text-primary"><ArrowDownTrayIcon className="size-4" /> Download</a>}
            </>
          ) : (
            <p className="text-sm text-muted">No file yet.</p>
          )}
          <CompleteButton enrolmentId={enrolmentId} lessonId={lesson.id} done={isDone} />
        </div>
      );
    case "TEXT":
      return (
        <div className="space-y-6">
          <div className="whitespace-pre-line rounded-2xl border border-line bg-card p-6 text-[15px] leading-8 text-ink">{lesson.body || lesson.description}</div>
          <CompleteButton enrolmentId={enrolmentId} lessonId={lesson.id} done={isDone} />
        </div>
      );
    case "LIVE": {
      const open = liveJoinOpen(lesson.liveAt, new Date());
      return (
        <div className="space-y-4 rounded-2xl border border-line bg-card p-6">
          {lesson.liveAt && <p className="text-lg font-semibold text-secondary">{formatDay(zonedIsoDate(lesson.liveAt, tz), { weekday: true, year: true })} at {formatTime(lesson.liveAt, tz)}</p>}
          {lesson.body && <p className="whitespace-pre-line text-sm leading-6 text-muted">{lesson.body}</p>}
          {lesson.liveUrl ? (
            open ? (
              <form action={joinLive.bind(null, enrolmentId, lesson.id)}><button className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white">Join the live class</button></form>
            ) : (
              <p className="text-sm text-muted">The Join button opens 10 minutes before the start.</p>
            )
          ) : (
            <p className="text-sm text-muted">The joining link will appear here.</p>
          )}
          {isDone && <p className="inline-flex items-center gap-2 text-sm font-semibold text-green-700"><CheckCircleIcon className="size-5" /> Attended</p>}
        </div>
      );
    }
    case "QUIZ":
      return <QuizBody lesson={lesson} enrolmentId={enrolmentId} sp={sp} isDone={isDone} />;
    case "ASSIGNMENT":
      return <AssignmentBody lesson={lesson} enrolmentId={enrolmentId} maxMb={maxMb} photoConsent={photoConsent} />;
  }
}

async function QuizBody({ lesson, enrolmentId, sp, isDone }: { lesson: LessonRow; enrolmentId: number; sp: Record<string, string | string[] | undefined>; isDone: boolean }) {
  const settings = parseQuiz(lesson.quiz);
  const attempts = await db.quizAttempt.findMany({ where: { lessonId: lesson.id, enrolmentId }, orderBy: { startedAt: "desc" } });
  const now = new Date();
  const attemptId = Number(sp.attempt);
  const resultId = Number(sp.result);
  const live = attempts.find((a) => a.id === attemptId && !a.submittedAt && !overTime(a.startedAt, settings.timeLimitMin, now));

  if (live) {
    const qs = await db.quizQuestion.findMany({ where: { id: { in: live.questionIds } } });
    const byId = new Map(qs.map((q) => [q.id, q]));
    const questions = live.questionIds.map((id) => byId.get(id)).filter((q): q is NonNullable<typeof q> => !!q).map((q) => ({ id: q.id, kind: q.kind, text: q.text, image: q.image, options: Array.isArray(q.options) ? (q.options as { text: string; image: string | null }[]) : [] }));
    const secondsLeft = settings.timeLimitMin ? Math.max(0, settings.timeLimitMin * 60 - Math.floor((now.getTime() - live.startedAt.getTime()) / 1000)) : null;
    return <QuizForm enrolmentId={enrolmentId} lessonId={lesson.id} attemptId={live.id} questions={questions} secondsLeft={secondsLeft} />;
  }

  const submitted = attempts.filter((a) => a.submittedAt);
  const counting = countingAttempt(submitted.map((a) => ({ ...a, score: Number(a.score ?? 0) })), settings.countMode);
  const result = submitted.find((a) => a.id === resultId);
  const left = settings.attempts ? Math.max(0, settings.attempts - submitted.length) : null;
  let review: React.ReactNode = null;
  if (result && showAnswersNow(settings.showAnswers, result.passed)) {
    const qs = await db.quizQuestion.findMany({ where: { id: { in: result.questionIds } } });
    const byId = new Map(qs.map((q) => [q.id, q]));
    const answers = (result.answers ?? {}) as Record<string, number[]>;
    review = (
      <ol className="mt-6 space-y-3">
        {result.questionIds.map((id, i) => {
          const q = byId.get(id);
          if (!q) return null;
          const opts = Array.isArray(q.options) ? (q.options as { text: string }[]) : [];
          const ok = questionCorrect(q.correct, answers[String(id)]);
          return (
            <li key={id} className={`rounded-2xl border p-4 text-sm ${ok ? "border-green-200 bg-green-50/50" : "border-red-200 bg-red-50/50"}`}>
              <p className="font-semibold text-secondary">{i + 1}. {q.text}</p>
              <p className="mt-1 text-muted">Right answer: {q.correct.map((c) => opts[c]?.text).filter(Boolean).join(", ")}</p>
              {q.explanation && <p className="mt-1 text-muted">{q.explanation}</p>}
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-card p-6">
      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
        <li>Pass mark {settings.passPercent}%</li>
        {settings.timeLimitMin > 0 && <li>{settings.timeLimitMin} minutes</li>}
        <li>{settings.attempts ? `${settings.attempts} attempts` : "Unlimited attempts"}</li>
        <li>{settings.countMode === "BEST" ? "Best attempt counts" : "Last attempt counts"}</li>
      </ul>
      {result && (
        <p className={`mt-5 text-lg font-semibold ${result.passed ? "text-green-700" : "text-red-700"}`}>
          {result.passed ? "Passed" : "Not passed"} · {Number(result.score ?? 0)}%
        </p>
      )}
      {counting && !result && <p className="mt-5 text-sm text-secondary">Your score: <b>{counting.score}%</b> {counting.passed ? "· passed" : ""}</p>}
      {isDone ? (
        <p className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-green-700"><CheckCircleIcon className="size-5" /> Quiz passed</p>
      ) : left === 0 ? (
        <p className="mt-5 text-sm text-muted">You have used all your attempts. Ask your trainer if you need another.</p>
      ) : (
        <div className="mt-5"><StartQuizButton enrolmentId={enrolmentId} lessonId={lesson.id} label={submitted.length ? "Try again" : "Start the quiz"} /></div>
      )}
      {left !== null && left > 0 && !isDone && <p className="mt-2 text-xs text-muted">{left} attempt{left === 1 ? "" : "s"} left</p>}
      {review}
    </div>
  );
}

async function AssignmentBody({ lesson, enrolmentId, maxMb, photoConsent }: { lesson: LessonRow; enrolmentId: number; maxMb: number; photoConsent: boolean }) {
  const a = parseAssignment(lesson.assignment);
  const subs = await db.assignmentSubmission.findMany({ where: { lessonId: lesson.id, enrolmentId }, orderBy: { attempt: "desc" } });
  const last = subs[0];
  const canSubmit = !last || last.status === "REDO";
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line bg-card p-6">
        {a.brief && <p className="whitespace-pre-line text-[15px] leading-7 text-ink">{a.brief}</p>}
        {a.checklist.length > 0 && (
          <>
            <p className="mt-5 text-sm font-semibold text-secondary">Show in your photos / video</p>
            <ul className="mt-2 space-y-1 text-sm text-muted">{a.checklist.map((c) => <li key={c} className="flex gap-2"><CheckCircleIcon className="size-5 shrink-0 text-primary" />{c}</li>)}</ul>
          </>
        )}
        {a.rubric.length > 0 && <p className="mt-5 text-xs text-muted">Scored on: {a.rubric.join(" · ")}</p>}
        {a.dueDays > 0 && <p className="mt-1 text-xs text-muted">Please submit within {a.dueDays} days.</p>}
      </div>

      {subs.map((s) => (
        <div key={s.id} className="rounded-2xl border border-line bg-card p-5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-secondary">Submission {s.attempt} · {formatDay(isoDate(s.createdAt))}</p>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${s.status === "APPROVED" ? "bg-green-50 text-green-700" : s.status === "REDO" ? "bg-amber-50 text-amber-800" : "bg-surface text-muted"}`}>
              {s.status === "APPROVED" ? "Approved" : s.status === "REDO" ? "Redo requested" : "Waiting for review"}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(Array.isArray(s.files) ? (s.files as { name: string; type: string }[]) : []).map((f, i) => (
              <a key={i} href={`/api/learning/submission-file/${s.id}/${i}`} target="_blank" rel="noreferrer" className="rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-primary">{f.name}</a>
            ))}
          </div>
          {s.feedback && <p className="mt-3 whitespace-pre-line rounded-xl bg-surface p-3 text-muted"><b className="text-secondary">Trainer:</b> {s.feedback}</p>}
          {Object.keys((s.markups ?? {}) as object).length > 0 && (
            <div className="mt-3">
              <p className="text-xs font-semibold text-secondary">Your trainer marked up your photos</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.keys(s.markups as object).map((i) => (
                  <a key={i} href={`/api/learning/submission-file/${s.id}/${i}?markup=1`} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/learning/submission-file/${s.id}/${i}?markup=1`} alt={`Marked-up photo ${Number(i) + 1}`} className="size-24 rounded-xl object-cover ring-1 ring-line" />
                  </a>
                ))}
              </div>
            </div>
          )}
          {s.score !== null && <p className="mt-2 text-xs text-muted">Score {Number(s.score)} / {a.maxScore}</p>}
        </div>
      ))}

      {canSubmit && <AssignmentForm enrolmentId={enrolmentId} lessonId={lesson.id} maxMb={maxMb} photoConsent={photoConsent} />}
    </div>
  );
}
