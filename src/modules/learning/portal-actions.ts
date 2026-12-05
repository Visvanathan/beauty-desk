"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { IMAGE_TYPES, isFile, saveUpload, UploadError } from "@/lib/storage";
import { getSettings } from "@/modules/settings/service";
import { notify } from "@/modules/crm/service";
import { audit } from "@/modules/audit/log";
import type { FormState } from "@/modules/team/schemas";
import { LOCAL_VIDEO_TYPES } from "@/modules/video/provider";
import { completeLesson, dripStart, learnerEnrolment } from "./service";
import { completedSet, courseLessons, lessonPercents } from "./progress";
import { attemptProblem, canReview, countingAttempt, drawQuestions, lessonLocks, liveJoinOpen, overTime, parseQuiz, scoreQuiz } from "./rules";

/** The signed-in student's enrolment and an unlocked lesson of its course, or an error message. */
async function openLesson(enrolmentId: number, lessonId: number) {
  const session = await readSession("STUDENT");
  if (!session?.studentId) return { error: "Please sign in again." } as const;
  const e = await learnerEnrolment(session.studentId, enrolmentId);
  if (!e) return { error: "Course not found." } as const;
  if (e.access !== "active") return { error: "Your access to this course has ended." } as const;
  const sections = await courseLessons(e.courseId);
  const lesson = sections.flatMap((s) => s.lessons).find((l) => l.id === lessonId);
  if (!lesson) return { error: "Lesson not found." } as const;
  const done = await completedSet(e.id);
  const lock = lessonLocks(sections, dripStart(e), done, e.course.lessonsInOrder, new Date()).get(lesson.id);
  if (lock?.locked) return { error: "This lesson is still locked." } as const;
  return { session, e, lesson, done } as const;
}

const lessonPath = (enrolmentId: number, lessonId: number) => `/portal/learn/${enrolmentId}/${lessonId}`;

/** "Mark complete" on PDF, text and live lessons (videos complete themselves at 90%). */
export async function markComplete(enrolmentId: number, lessonId: number): Promise<FormState> {
  const r = await openLesson(enrolmentId, lessonId);
  if ("error" in r) return { error: r.error };
  if (r.lesson.kind === "QUIZ" || r.lesson.kind === "ASSIGNMENT") return { error: "Quizzes complete when you pass, assignments when your trainer approves." };
  await completeLesson(enrolmentId, lessonId);
  revalidatePath(lessonPath(enrolmentId, lessonId));
  return { ok: "Marked complete." };
}

/** Join a live session: opens the link and marks the lesson complete (attendance for online live classes). */
export async function joinLive(enrolmentId: number, lessonId: number): Promise<void> {
  const r = await openLesson(enrolmentId, lessonId);
  if ("error" in r || r.lesson.kind !== "LIVE" || !r.lesson.liveUrl) redirect(lessonPath(enrolmentId, lessonId));
  if (!liveJoinOpen(r.lesson.liveAt, new Date())) redirect(lessonPath(enrolmentId, lessonId));
  await completeLesson(enrolmentId, lessonId);
  await audit({ studentId: r.e.studentId, action: "learning.live_joined", entity: "lesson", entityId: lessonId });
  redirect(r.lesson.liveUrl);
}

// ───────────── Quizzes ─────────────

/** Start an attempt: draws the questions (fixed list, or N at random from the bank). */
export async function startQuiz(enrolmentId: number, lessonId: number): Promise<FormState> {
  const r = await openLesson(enrolmentId, lessonId);
  if ("error" in r) return { error: r.error };
  if (r.lesson.kind !== "QUIZ") return { error: "Not a quiz." };
  const settings = parseQuiz(r.lesson.quiz);
  const attempts = await db.quizAttempt.findMany({ where: { lessonId, enrolmentId }, select: { id: true, submittedAt: true, passed: true, startedAt: true } });
  const open = attempts.find((a) => !a.submittedAt && !overTime(a.startedAt, settings.timeLimitMin, new Date()));
  if (open) redirect(`${lessonPath(enrolmentId, lessonId)}?attempt=${open.id}`);
  const submitted = attempts.filter((a) => a.submittedAt);
  const problem = attemptProblem(settings, submitted.length, submitted.some((a) => a.passed));
  if (problem) return { error: problem };
  const bank = (await db.quizQuestion.findMany({ where: { courseId: r.e.courseId, isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true } })).map((q) => q.id);
  const questionIds = drawQuestions(settings, bank, Date.now() % 2_147_483_647);
  if (!questionIds.length) return { error: "This quiz has no questions yet. Please tell your trainer." };
  const attempt = await db.quizAttempt.create({ data: { lessonId, enrolmentId, questionIds } });
  redirect(`${lessonPath(enrolmentId, lessonId)}?attempt=${attempt.id}`);
}

export async function submitQuiz(enrolmentId: number, lessonId: number, attemptId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const r = await openLesson(enrolmentId, lessonId);
  if ("error" in r) return { error: r.error };
  const attempt = await db.quizAttempt.findFirst({ where: { id: attemptId, lessonId, enrolmentId } });
  if (!attempt) return { error: "Attempt not found." };
  if (attempt.submittedAt) redirect(`${lessonPath(enrolmentId, lessonId)}?result=${attempt.id}`);
  const settings = parseQuiz(r.lesson.quiz);
  const now = new Date();
  const questions = await db.quizQuestion.findMany({ where: { id: { in: attempt.questionIds } }, select: { id: true, correct: true } });
  // answers after the time limit don't count: the attempt is scored as it was (nothing new accepted)
  const late = overTime(attempt.startedAt, settings.timeLimitMin, now);
  const answers: Record<string, number[]> = {};
  if (!late) {
    for (const q of questions) {
      const picked = fd.getAll(`q${q.id}`).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 20);
      if (picked.length) answers[String(q.id)] = picked;
    }
  }
  const score = scoreQuiz(questions, answers, settings.passPercent);
  const done = await db.quizAttempt.updateMany({ where: { id: attempt.id, submittedAt: null }, data: { answers, score: score.percent, passed: score.passed, submittedAt: now } });
  if (done.count) {
    // the quiz lesson is complete once the counting attempt passes
    const all = await db.quizAttempt.findMany({ where: { lessonId, enrolmentId, submittedAt: { not: null } }, select: { score: true, passed: true, submittedAt: true } });
    const counting = countingAttempt(all.map((a) => ({ ...a, score: Number(a.score ?? 0) })), settings.countMode);
    if (counting?.passed) await completeLesson(enrolmentId, lessonId);
  }
  redirect(`${lessonPath(enrolmentId, lessonId)}?result=${attempt.id}`);
}

// ───────────── Assignments ─────────────

/** Submit (or resubmit after Redo) photos and / or a short video with a note. Files are private. */
export async function submitAssignment(enrolmentId: number, lessonId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const r = await openLesson(enrolmentId, lessonId);
  if ("error" in r) return { error: r.error };
  if (r.lesson.kind !== "ASSIGNMENT") return { error: "Not an assignment." };
  if (!(await rateLimit(`assignment:${r.e.studentId}`, 20, 3600)).ok) return { error: "Too many uploads. Please wait a while." };
  const last = await db.assignmentSubmission.findFirst({ where: { lessonId, enrolmentId }, orderBy: { attempt: "desc" } });
  if (last && last.status !== "REDO") return { error: last.status === "APPROVED" ? "This assignment is already approved." : "Your work is waiting for your trainer. You can submit again if they ask for a redo." };
  const files = fd.getAll("files").filter(isFile);
  if (!files.length) return { errors: { files: ["Add at least one photo or video"] } };
  if (files.length > 8) return { errors: { files: ["Up to 8 files"] } };
  const maxMb = Math.max(1, Math.round(Number((await getSettings()).learning_submission_mb)) || 25);
  const saved: { url: string; name: string; type: string }[] = [];
  try {
    for (const f of files) {
      const isVideo = f.type in LOCAL_VIDEO_TYPES;
      // videos have no byte signature check in saveUpload, so they are kept as given but private
      const url = await saveUpload(f, `private/assignments/${enrolmentId}`, { types: isVideo ? LOCAL_VIDEO_TYPES : IMAGE_TYPES, maxMb });
      saved.push({ url, name: f.name.slice(0, 120), type: isVideo ? "video" : "image" });
    }
  } catch (e) {
    if (e instanceof UploadError) return { errors: { files: [e.message] } };
    throw e;
  }
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  const sub = await db.assignmentSubmission.create({
    data: { lessonId, enrolmentId, attempt: (last?.attempt ?? 0) + 1, files: saved, note, galleryOk: fd.get("galleryOk") === "on" },
  });
  await audit({ studentId: r.e.studentId, action: "learning.assignment_submitted", entity: "assignment_submission", entityId: sub.id });
  // the course's trainers hear about it
  const trainers = await db.trainerCourse.findMany({ where: { courseId: r.e.courseId }, select: { trainer: { select: { staffId: true } } } });
  for (const t of trainers) if (t.trainer.staffId) await notify(t.trainer.staffId, { title: `Assignment to grade: ${r.lesson.title}`, body: r.e.course.name, url: "/admin/learning/assignments", icon: "learning" });
  revalidatePath(lessonPath(enrolmentId, lessonId));
  return { ok: "Submitted. Your trainer will review it soon." };
}

// ───────────── Reviews ─────────────

export async function saveReview(enrolmentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const session = await readSession("STUDENT");
  if (!session?.studentId) return { error: "Please sign in again." };
  const e = await learnerEnrolment(session.studentId, enrolmentId);
  if (!e) return { error: "Course not found." };
  const pct = (await lessonPercents([{ id: e.id, courseId: e.courseId }])).get(e.id) ?? 0;
  if (!canReview(pct)) return { error: "You can review the course once you are halfway through." };
  const rating = Math.round(Number(fd.get("rating")));
  if (!(rating >= 1 && rating <= 5)) return { errors: { rating: ["Choose 1 to 5 stars"] } };
  const body = String(fd.get("body") ?? "").trim().slice(0, 2000) || null;
  await db.review.upsert({
    where: { enrolmentId: e.id },
    create: { enrolmentId: e.id, courseId: e.courseId, studentId: e.studentId, rating, body },
    // an edited review waits for approval again
    update: { rating, body, status: "PENDING" },
  });
  revalidatePath(`/portal/learn/${e.id}`, "layout");
  return { ok: "Thank you! Your review will appear on the course page once the academy approves it." };
}

// ───────────── Notes ─────────────

const MAX_NOTES_PER_LESSON = 200;

/** A note on a lesson, at the video's current moment when one is given. */
export async function saveNote(enrolmentId: number, lessonId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const r = await openLesson(enrolmentId, lessonId);
  if ("error" in r) return { error: r.error };
  const body = String(fd.get("body") ?? "").trim().slice(0, 2000);
  if (!body) return { errors: { body: ["Write your note"] } };
  const at = Number(fd.get("atSec"));
  const atSec = r.lesson.kind === "VIDEO" && Number.isFinite(at) && at >= 0 ? Math.min(Math.floor(at), 24 * 3600) : null;
  const id = Number(fd.get("noteId"));
  if (Number.isInteger(id) && id > 0) {
    const n = await db.lessonNote.updateMany({ where: { id, enrolmentId, lessonId }, data: { body } });
    if (!n.count) return { error: "Note not found." };
  } else {
    if ((await db.lessonNote.count({ where: { enrolmentId, lessonId } })) >= MAX_NOTES_PER_LESSON) return { error: `Up to ${MAX_NOTES_PER_LESSON} notes per lesson.` };
    await db.lessonNote.create({ data: { enrolmentId, lessonId, atSec, body } });
  }
  revalidatePath(lessonPath(enrolmentId, lessonId));
  return { ok: "Saved." };
}

export async function deleteNote(enrolmentId: number, lessonId: number, noteId: number): Promise<FormState> {
  const session = await readSession("STUDENT");
  if (!session?.studentId) return { error: "Please sign in again." };
  await db.lessonNote.deleteMany({ where: { id: noteId, enrolmentId, lessonId, enrolment: { studentId: session.studentId } } });
  revalidatePath(lessonPath(enrolmentId, lessonId));
  return { ok: "Deleted." };
}
