"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { destroyAllSessions } from "@/lib/auth/session";
import { formatDay, isIsoDate, isoDate, zonedToUtc } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { siteUrl } from "@/lib/site-url";
import { IMAGE_TYPES, isFile, saveUpload, UploadError } from "@/lib/storage";
import { can, requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { getSettings } from "@/modules/settings/service";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import { FeeError, recordRefund } from "@/modules/fees/service";
import { startUpload, markUploaded, deleteVideo } from "@/modules/video/service";
import { VideoError } from "@/modules/video/provider";
import { razorpayConfigured, RazorpayError, refundPayment } from "@/modules/payments/razorpay";
import { slugify } from "@/modules/courses/slug";
import { completeLesson } from "./service";
import { lessonPercents } from "./progress";
import { extendAccess, LESSON_KINDS, parseAssignment, refundAllowed, rubricScore, type LessonKindKey } from "./rules";

const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;
const str = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
const optInt = (fd: FormData, k: string, min = 0, max = 100_000) => {
  const v = String(fd.get(k) ?? "").trim();
  if (!v) return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
const optDate = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v && isIsoDate(v) ? new Date(`${v}T00:00:00Z`) : null;
};
const lines = (v: string) => v.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 20);

const refreshCourse = (courseId: number) => {
  revalidatePath(`/admin/learning/courses/${courseId}`, "layout");
  revalidatePath("/admin/learning");
};

// ───────────── Course access settings ─────────────

export async function saveCourseOnline(courseId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const mrpText = str(fd, "mrp", 12);
  const mrp = mrpText ? Number(mrpText.replace(/[,₹\s]/g, "")) : null;
  if (mrp !== null && !(mrp >= 0)) return { errors: { mrp: ["Enter the price in rupees, or leave blank"] } };
  const intro = str(fd, "introVideoUrl", 255) || null;
  if (intro && !/^https:\/\//.test(intro)) return { errors: { introVideoUrl: ["Paste an https:// embed link"] } };
  const data = {
    accessDays: fd.get("lifetime") === "on" ? null : optInt(fd, "accessDays", 1, 3650),
    lessonsInOrder: fd.get("lessonsInOrder") === "on",
    onlineForOffline: fd.get("onlineForOffline") === "on",
    mrp,
    introVideoUrl: intro,
  };
  if (fd.get("lifetime") !== "on" && !data.accessDays) return { errors: { accessDays: ["Enter the days of access, or tick Lifetime"] } };
  await db.course.update({ where: { id: courseId }, data });
  await audit({ staffId: me.id, action: "learning.course_settings", entity: "course", entityId: courseId, changes: data });
  refreshCourse(courseId);
  return { ok: "Saved." };
}

// ───────────── Sections ─────────────

export async function saveSection(courseId: number, sectionId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  await requireStaff("learning.edit");
  const title = str(fd, "title", 160);
  if (title.length < 2) return { errors: { title: ["Give the section a name"] } };
  const data = { title, unlockDays: optInt(fd, "unlockDays", 0, 3650) || null, unlockOn: optDate(fd, "unlockOn") };
  if (sectionId) {
    await db.contentSection.updateMany({ where: { id: sectionId, courseId }, data });
  } else {
    const last = await db.contentSection.aggregate({ where: { courseId }, _max: { sortOrder: true } });
    await db.contentSection.create({ data: { ...data, courseId, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  }
  refreshCourse(courseId);
  return { ok: sectionId ? "Section saved." : "Section added." };
}

export async function deleteSection(sectionId: number): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const s = await db.contentSection.findUnique({ where: { id: sectionId }, include: { _count: { select: { lessons: true } } } });
  if (!s) return { error: "Section not found." };
  if (s._count.lessons) return { error: "Move or delete its lessons first." };
  await db.contentSection.delete({ where: { id: s.id } });
  await audit({ staffId: me.id, action: "learning.section_deleted", entity: "course", entityId: s.courseId, changes: { title: s.title } });
  refreshCourse(s.courseId);
  return { ok: "Section deleted." };
}

/** Move a section or lesson one place up or down (swaps sort orders with its neighbour). */
export async function move(kind: "section" | "lesson", id: number, by: -1 | 1): Promise<void> {
  await requireStaff("learning.edit");
  if (kind === "section") {
    const s = await db.contentSection.findUnique({ where: { id } });
    if (!s) return;
    const list = await db.contentSection.findMany({ where: { courseId: s.courseId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true } });
    const i = list.findIndex((x) => x.id === id);
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await db.$transaction(list.map((x, n) => db.contentSection.update({ where: { id: x.id }, data: { sortOrder: n + 1 } })));
    refreshCourse(s.courseId);
    return;
  }
  const l = await db.lesson.findUnique({ where: { id }, include: { section: { select: { courseId: true } } } });
  if (!l) return;
  const list = await db.lesson.findMany({ where: { sectionId: l.sectionId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true } });
  const i = list.findIndex((x) => x.id === id);
  const j = i + by;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await db.$transaction(list.map((x, n) => db.lesson.update({ where: { id: x.id }, data: { sortOrder: n + 1 } })));
  refreshCourse(l.section.courseId);
}

// ───────────── Lessons ─────────────

export async function createLesson(sectionId: number, _s: FormState, fd: FormData): Promise<FormState> {
  await requireStaff("learning.edit");
  const section = await db.contentSection.findUnique({ where: { id: sectionId } });
  if (!section) return { error: "Section not found." };
  const kind = String(fd.get("kind") ?? "VIDEO") as LessonKindKey;
  if (!(kind in LESSON_KINDS)) return { errors: { kind: ["Choose the kind of lesson"] } };
  const title = str(fd, "title", 160);
  if (title.length < 2) return { errors: { title: ["Give the lesson a title"] } };
  const last = await db.lesson.aggregate({ where: { sectionId }, _max: { sortOrder: true } });
  const lesson = await db.lesson.create({
    data: {
      sectionId,
      kind,
      title,
      sortOrder: (last._max.sortOrder ?? 0) + 1,
      ...(kind === "QUIZ" && { quiz: { questionIds: [], randomCount: 5, passPercent: 60, timeLimitMin: 0, attempts: 3, shuffle: true, showAnswers: "after_submit", countMode: "BEST" } }),
      ...(kind === "ASSIGNMENT" && { assignment: { brief: "", checklist: [], rubric: ["Technique", "Finish", "Hygiene"], maxScore: 10, dueDays: 7 } }),
    },
  });
  refreshCourse(section.courseId);
  redirect(`/admin/learning/courses/${section.courseId}/lessons/${lesson.id}`);
}

const LessonSchema = z.object({
  title: z.string().trim().min(2, "Give the lesson a title").max(160),
  description: z.string().trim().max(5000).optional().transform((v) => v || null),
  body: z.string().trim().max(50_000).optional().transform((v) => v || null),
  durationMin: z.string().trim().optional().transform((v) => (v ? Math.max(0, Math.round(Number(v) * 60)) : 0)),
  liveUrl: z.string().trim().max(500).optional().transform((v) => v || null).refine((v) => !v || /^https:\/\//.test(v), "Paste the https:// meeting link"),
  liveAt: z.string().trim().optional(),
});

export async function saveLesson(lessonId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const lesson = await db.lesson.findUnique({ where: { id: lessonId }, include: { section: { select: { courseId: true } } } });
  if (!lesson) return { error: "Lesson not found." };
  const parsed = LessonSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const settings = await getSettings();
  const data: Record<string, unknown> = {
    title: d.title,
    description: d.description,
    isPreview: fd.get("isPreview") === "on",
    isRequired: fd.get("isRequired") === "on",
    unlockDays: optInt(fd, "unlockDays", 0, 3650) || null,
    unlockOn: optDate(fd, "unlockOn"),
  };
  if (lesson.kind !== "VIDEO") data.durationSec = d.durationMin;
  if (lesson.kind === "TEXT" || lesson.kind === "LIVE") data.body = d.body;
  if (lesson.kind === "LIVE") {
    data.liveUrl = d.liveUrl;
    // typed in the academy's time zone
    data.liveAt = d.liveAt && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.liveAt) ? zonedToUtc(d.liveAt.slice(0, 10), d.liveAt.slice(11), settings.timezone) : null;
  }
  if (lesson.kind === "PDF") {
    data.allowDownload = fd.get("allowDownload") === "on";
    const file = fd.get("file");
    if (isFile(file)) {
      try {
        data.file = await saveUpload(file, `private/learning/${lesson.section.courseId}`, { types: { "application/pdf": "pdf" }, maxMb: 25 });
        data.fileName = file.name.slice(0, 200);
      } catch (e) {
        if (e instanceof UploadError) return { errors: { file: [e.message] } };
        throw e;
      }
    }
  }
  if (lesson.kind === "QUIZ") {
    const ids = fd.getAll("questionIds").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    data.quiz = {
      questionIds: ids,
      randomCount: optInt(fd, "randomCount", 0, 200) ?? 0,
      passPercent: optInt(fd, "passPercent", 0, 100) ?? 60,
      timeLimitMin: optInt(fd, "timeLimitMin", 0, 600) ?? 0,
      attempts: optInt(fd, "attempts", 0, 50) ?? 0,
      shuffle: fd.get("shuffle") === "on",
      showAnswers: ["after_submit", "after_pass", "never"].includes(String(fd.get("showAnswers"))) ? String(fd.get("showAnswers")) : "after_submit",
      countMode: fd.get("countMode") === "LAST" ? "LAST" : "BEST",
    };
    if (!ids.length && !(data.quiz as { randomCount: number }).randomCount) return { error: "Tick the questions for this quiz, or set a number to draw at random from the bank." };
  }
  if (lesson.kind === "ASSIGNMENT") {
    data.assignment = {
      brief: str(fd, "brief", 5000),
      checklist: lines(String(fd.get("checklist") ?? "")),
      rubric: lines(String(fd.get("rubric") ?? "")),
      maxScore: optInt(fd, "maxScore", 1, 1000) ?? 10,
      dueDays: optInt(fd, "dueDays", 0, 365) ?? 0,
    };
  }
  await db.lesson.update({ where: { id: lesson.id }, data });
  await audit({ staffId: me.id, action: "learning.lesson_saved", entity: "lesson", entityId: lesson.id, changes: { title: d.title } });
  refreshCourse(lesson.section.courseId);
  return { ok: "Lesson saved." };
}

export async function deleteLesson(lessonId: number): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const lesson = await db.lesson.findUnique({ where: { id: lessonId }, include: { section: { select: { courseId: true } }, _count: { select: { submissions: true, attempts: true } } } });
  if (!lesson) return { error: "Lesson not found." };
  if (lesson._count.submissions || lesson._count.attempts) return { error: "Students have already submitted work for this lesson. Untick “Required” instead, so it stays on record." };
  await db.lesson.delete({ where: { id: lesson.id } });
  if (lesson.videoId) await deleteVideo(lesson.videoId);
  await audit({ staffId: me.id, action: "learning.lesson_deleted", entity: "course", entityId: lesson.section.courseId, changes: { title: lesson.title } });
  refreshCourse(lesson.section.courseId);
  redirect(`/admin/learning/courses/${lesson.section.courseId}`);
}

// ───────────── Videos ─────────────

export type UploadStart = { error?: string; videoId?: number; provider?: "local" | "bunny"; tus?: { endpoint: string; headers: Record<string, string> } | null };

/** Called by the upload widget: makes the video (local file or Bunny video) the browser then uploads to. */
export async function startVideoUpload(lessonId: number, input: { name: string; size: number; type: string; durationSec: number }): Promise<UploadStart> {
  const me = await requireStaff("learning.edit");
  const lesson = await db.lesson.findUnique({ where: { id: lessonId }, select: { id: true, title: true, kind: true } });
  if (!lesson || lesson.kind !== "VIDEO") return { error: "Lesson not found." };
  try {
    const r = await startUpload({ title: lesson.title || input.name, sizeBytes: Math.round(input.size), type: input.type, durationSec: Math.max(0, Math.round(input.durationSec) || 0), staffId: me.id });
    return { videoId: r.videoId, provider: r.provider, tus: r.tus };
  } catch (e) {
    if (e instanceof VideoError) return { error: e.message };
    throw e;
  }
}

/** The upload finished: the lesson uses the new video, and the old one is deleted. */
export async function finishVideoUpload(lessonId: number, videoId: number): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const lesson = await db.lesson.findUnique({ where: { id: lessonId }, include: { section: { select: { courseId: true } } } });
  const video = await db.video.findUnique({ where: { id: videoId } });
  if (!lesson || !video) return { error: "Not found." };
  if (video.provider === "bunny") await markUploaded(video.id);
  else if (video.status !== "READY") return { error: "The upload didn't finish. Try again." };
  const old = lesson.videoId;
  await db.lesson.update({ where: { id: lesson.id }, data: { videoId: video.id, durationSec: video.durationSec } });
  if (old && old !== video.id) await deleteVideo(old);
  await audit({ staffId: me.id, action: "learning.video_uploaded", entity: "lesson", entityId: lesson.id, changes: { videoId: video.id, provider: video.provider } });
  refreshCourse(lesson.section.courseId);
  return { ok: video.provider === "bunny" ? "Uploaded. Bunny is encoding the video; it plays once ready." : "Video uploaded." };
}

// ───────────── Question bank ─────────────

export async function saveQuestion(courseId: number, questionId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  await requireStaff("learning.edit");
  const kind = String(fd.get("kind") ?? "SINGLE");
  if (!["SINGLE", "MULTIPLE", "TRUE_FALSE", "IMAGE"].includes(kind)) return { errors: { kind: ["Choose the type"] } };
  const text = str(fd, "text", 1000);
  if (text.length < 3) return { errors: { text: ["Type the question"] } };
  const options: { text: string; image: string | null }[] = [];
  const correct: number[] = [];
  if (kind === "TRUE_FALSE") {
    options.push({ text: "True", image: null }, { text: "False", image: null });
    correct.push(fd.get("tf") === "false" ? 1 : 0);
  } else {
    for (let i = 0; i < 6; i++) {
      const t = str(fd, `opt${i}`, 300);
      const file = fd.get(`img${i}`);
      let image = str(fd, `keepimg${i}`, 255) || null;
      if (kind === "IMAGE" && isFile(file)) {
        try {
          image = await saveUpload(file, "learning/questions", { types: IMAGE_TYPES, maxMb: 3 });
        } catch (e) {
          if (e instanceof UploadError) return { errors: { [`opt${i}`]: [e.message] } };
          throw e;
        }
      }
      if (!t && !image) continue;
      if (fd.get(`ok${i}`) === "on") correct.push(options.length);
      options.push({ text: t, image: kind === "IMAGE" ? image : null });
    }
    if (options.length < 2) return { error: "Give at least two options." };
    if (!correct.length) return { error: "Tick the right answer." };
    if (kind !== "MULTIPLE" && correct.length > 1) return { error: "Single choice has one right answer. Choose “Multiple choice” for more." };
  }
  let image: string | null | undefined;
  const qFile = fd.get("image");
  if (isFile(qFile)) {
    try {
      image = await saveUpload(qFile, "learning/questions", { types: IMAGE_TYPES, maxMb: 3 });
    } catch (e) {
      if (e instanceof UploadError) return { errors: { image: [e.message] } };
      throw e;
    }
  }
  const data = { kind: kind as "SINGLE", text, options, correct, explanation: str(fd, "explanation", 1000) || null, ...(image !== undefined && { image }) };
  if (questionId) await db.quizQuestion.updateMany({ where: { id: questionId, courseId }, data });
  else await db.quizQuestion.create({ data: { ...data, courseId } });
  revalidatePath(`/admin/learning/courses/${courseId}/questions`);
  return { ok: questionId ? "Question saved." : "Question added." };
}

export async function toggleQuestion(questionId: number): Promise<FormState> {
  await requireStaff("learning.edit");
  const q = await db.quizQuestion.findUnique({ where: { id: questionId } });
  if (!q) return { error: "Not found." };
  await db.quizQuestion.update({ where: { id: q.id }, data: { isActive: !q.isActive } });
  revalidatePath(`/admin/learning/courses/${q.courseId}/questions`);
  return { ok: q.isActive ? "Question retired: it won't be drawn for new attempts." : "Question back in the bank." };
}

// ───────────── Assignments ─────────────

/**
 * The trainer's marked-up copy of a submitted photo (drawn on in the browser, saved as a JPEG).
 * Kept beside the original, private, and shown to the student with the feedback.
 */
export async function saveMarkup(submissionId: number, index: number, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const sub = await db.assignmentSubmission.findUnique({ where: { id: submissionId }, select: { id: true, enrolmentId: true, files: true, markups: true } });
  if (!sub) return { error: "Submission not found." };
  const files = (Array.isArray(sub.files) ? sub.files : []) as { name?: string; type?: string }[];
  if (!files[index] || files[index].type === "video") return { error: "Only photos can be marked up." };
  const file = fd.get("file");
  if (!isFile(file)) return { error: "Nothing to save." };
  let url: string;
  try {
    url = await saveUpload(file, `private/assignments/${sub.enrolmentId}`, { types: { "image/jpeg": "jpg", "image/png": "png" }, maxMb: 10 });
  } catch (e) {
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }
  const markups = { ...((sub.markups ?? {}) as Record<string, { url: string; name: string }>), [String(index)]: { url, name: `marked-up-${files[index].name ?? `photo-${index + 1}`}`.replace(/\.[a-z0-9]+$/i, "") + ".jpg" } };
  await db.assignmentSubmission.update({ where: { id: sub.id }, data: { markups } });
  await audit({ staffId: me.id, action: "learning.submission_marked_up", entity: "assignment_submission", entityId: sub.id, changes: { index } });
  revalidatePath(`/admin/learning/assignments/${sub.id}`);
  return { ok: "Mark-up saved. The student sees it with your feedback." };
}

export async function gradeSubmission(submissionId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const sub = await db.assignmentSubmission.findUnique({ where: { id: submissionId }, include: { lesson: true, enrolment: { include: { student: true } } } });
  if (!sub) return { error: "Submission not found." };
  const status = fd.get("status") === "REDO" ? "REDO" : fd.get("status") === "APPROVED" ? "APPROVED" : null;
  if (!status) return { errors: { status: ["Choose Approved or Redo"] } };
  const feedback = str(fd, "feedback", 2000);
  if (status === "REDO" && feedback.length < 5) return { errors: { feedback: ["Tell the student what to redo"] } };
  const a = parseAssignment(sub.lesson.assignment);
  const scores: Record<string, number> = {};
  for (const c of a.rubric) scores[c] = Math.min(5, Math.max(0, Math.round(Number(fd.get(`score:${c}`)) || 0)));
  const score = a.rubric.length ? rubricScore(scores, a.rubric, a.maxScore) : null;
  await db.assignmentSubmission.update({ where: { id: sub.id }, data: { status, scores, score, feedback: feedback || null, gradedById: me.id, gradedAt: new Date() } });
  if (status === "APPROVED") await completeLesson(sub.enrolmentId, sub.lessonId);
  await audit({ staffId: me.id, action: "learning.assignment_graded", entity: "assignment_submission", entityId: sub.id, changes: { status, score } });
  const settings = await getSettings();
  if (settings.learning_graded_whatsapp && sub.enrolment.student.whatsappConsent) {
    await sendWhatsApp({
      phone: sub.enrolment.student.phone,
      kind: "assignment_graded",
      dedupeKey: `graded:${sub.id}:${status}`,
      template: { name: settings.learning_graded_template, params: [sub.enrolment.student.name.split(" ")[0], sub.lesson.title, status === "APPROVED" ? "Approved" : "Redo", `${await siteUrl()}/portal/learn/${sub.enrolmentId}/${sub.lessonId}`] },
    });
  }
  revalidatePath("/admin/learning/assignments", "layout");
  return { ok: status === "APPROVED" ? "Approved." : "Sent back for a redo." };
}

// ───────────── Reviews ─────────────

export async function moderateReview(reviewId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const status = String(fd.get("status") ?? "");
  if (!["APPROVED", "HIDDEN", "PENDING"].includes(status)) return { error: "Choose what to do." };
  const reply = str(fd, "reply", 2000) || null;
  const r = await db.review.update({ where: { id: reviewId }, data: { status: status as "APPROVED", reply, repliedAt: reply ? new Date() : null }, include: { course: { select: { slug: true } } } });
  await audit({ staffId: me.id, action: "learning.review_moderated", entity: "review", entityId: r.id, changes: { status } });
  revalidatePath("/admin/learning/reviews");
  revalidatePath(`/courses/${r.course.slug}`);
  return { ok: status === "APPROVED" ? "Review shown on the course page." : status === "HIDDEN" ? "Review hidden." : "Saved." };
}

// ───────────── Coupons ─────────────

const CouponSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/, "3–40 letters, digits, - or _"),
  kind: z.enum(["PERCENT", "AMOUNT"]),
  value: z.coerce.number().positive("Enter the discount"),
  maxDiscount: z.string().trim().optional().transform((v) => (v ? Number(v) : null)),
  minAmount: z.string().trim().optional().transform((v) => (v ? Number(v) : 0)),
  usageLimit: z.string().trim().optional().transform((v) => (v ? Math.round(Number(v)) : null)),
  perPhoneLimit: z.string().trim().optional().transform((v) => (v ? Math.round(Number(v)) : 1)),
  startsAt: z.string().optional().transform((v) => (v && isIsoDate(v) ? new Date(`${v}T00:00:00Z`) : null)),
  endsAt: z.string().optional().transform((v) => (v && isIsoDate(v) ? new Date(`${v}T23:59:59Z`) : null)),
});

export async function saveCoupon(couponId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const parsed = CouponSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  if (d.kind === "PERCENT" && d.value > 100) return { errors: { value: ["At most 100%"] } };
  const data = { ...d, courseIds: fd.getAll("courseIds").map(Number).filter((n) => Number.isInteger(n) && n > 0), firstPurchaseOnly: fd.get("firstPurchaseOnly") === "on", isActive: fd.get("isActive") !== "off" };
  const clash = await db.coupon.findFirst({ where: { code: d.code, ...(couponId && { NOT: { id: couponId } }) }, select: { id: true } });
  if (clash) return { errors: { code: ["This code is already used"] } };
  const c = couponId ? await db.coupon.update({ where: { id: couponId }, data }) : await db.coupon.create({ data });
  await audit({ staffId: me.id, action: couponId ? "learning.coupon_updated" : "learning.coupon_created", entity: "coupon", entityId: c.id, changes: { code: c.code } });
  revalidatePath("/admin/learning/coupons");
  return { ok: couponId ? "Coupon saved." : "Coupon created." };
}

export async function toggleCoupon(couponId: number): Promise<FormState> {
  await requireStaff("learning.edit");
  const c = await db.coupon.findUnique({ where: { id: couponId } });
  if (!c) return { error: "Not found." };
  await db.coupon.update({ where: { id: c.id }, data: { isActive: !c.isActive } });
  revalidatePath("/admin/learning/coupons");
  return { ok: c.isActive ? "Coupon switched off." : "Coupon switched on." };
}

// ───────────── Bundles ─────────────

const BundleSchema = z.object({
  name: z.string().trim().min(3, "Name the bundle").max(160),
  slug: z.string().trim().max(180).optional(),
  description: z.string().trim().max(2000).optional().transform((v) => v || null),
  image: z.string().trim().max(255).optional().transform((v) => v || null),
  price: z.coerce.number().min(1, "Enter the bundle price").max(1_000_000),
  mrp: z.string().trim().optional().transform((v) => (v ? Number(v) : null)),
  gstRate: z.coerce.number().min(0).max(28),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional().default(0),
});

/** Several online courses sold together at one price (docs § 3 Bundles). */
export async function saveBundle(bundleId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const parsed = BundleSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const ids = [...new Set(fd.getAll("courseIds").map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const courses = await db.course.count({ where: { id: { in: ids }, mode: { in: ["ONLINE", "HYBRID"] } } });
  if (ids.length < 2 || courses !== ids.length) return { errors: { courseIds: ["Tick at least two online courses"] } };
  if (d.image && !/^(https:\/\/|\/)/.test(d.image)) return { errors: { image: ["A link starting with https:// or /"] } };
  const slug = slugify(d.slug || d.name).slice(0, 180);
  if (!slug) return { errors: { slug: ["Enter a web address"] } };
  const clash = await db.bundle.findFirst({ where: { slug, ...(bundleId && { NOT: { id: bundleId } }) }, select: { id: true } });
  if (clash) return { errors: { slug: ["Another bundle uses this web address"] } };
  const data = { ...d, slug, courseIds: ids, gstInclusive: fd.get("gstInclusive") === "on", isActive: fd.get("isActive") === "on" };
  const b = bundleId ? await db.bundle.update({ where: { id: bundleId }, data }) : await db.bundle.create({ data });
  await audit({ staffId: me.id, action: bundleId ? "learning.bundle_updated" : "learning.bundle_created", entity: "bundle", entityId: b.id, changes: { name: b.name, price: d.price, courseIds: ids } });
  revalidatePath("/admin/learning/bundles");
  revalidatePath("/courses", "layout");
  return { ok: bundleId ? "Bundle saved." : "Bundle created." };
}

export async function toggleBundle(bundleId: number): Promise<FormState> {
  await requireStaff("learning.edit");
  const b = await db.bundle.findUnique({ where: { id: bundleId } });
  if (!b) return { error: "Not found." };
  await db.bundle.update({ where: { id: b.id }, data: { isActive: !b.isActive } });
  revalidatePath("/admin/learning/bundles");
  revalidatePath("/courses", "layout");
  return { ok: b.isActive ? "Bundle taken off sale." : "Bundle on sale." };
}

// ───────────── Announcements ─────────────

const AnnouncementSchema = z.object({
  title: z.string().trim().min(3, "Give it a title").max(160),
  body: z.string().trim().min(3, "Write the announcement").max(4000),
  audience: z.string().regex(/^(all|course:\d+|batch:\d+)$/, "Choose who sees it"),
  endsAt: z.string().optional().transform((v) => (v && isIsoDate(v) ? new Date(`${v}T23:59:59Z`) : null)),
});

/** A notice in the student portal for everyone, one course or one batch (docs § 5 Home). */
export async function saveAnnouncement(id: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const parsed = AnnouncementSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const [kind, ref] = d.audience.split(":");
  const publish = fd.get("publish") === "on";
  const existing = id ? await db.announcement.findUnique({ where: { id }, select: { publishedAt: true } }) : null;
  const data = {
    title: d.title,
    body: d.body,
    endsAt: d.endsAt,
    courseId: kind === "course" ? Number(ref) : null,
    batchId: kind === "batch" ? Number(ref) : null,
    publishedAt: publish ? (existing?.publishedAt ?? new Date()) : null,
  };
  const a = id ? await db.announcement.update({ where: { id }, data }) : await db.announcement.create({ data: { ...data, createdById: me.id } });
  await audit({ staffId: me.id, action: id ? "learning.announcement_updated" : "learning.announcement_created", entity: "announcement", entityId: a.id, changes: { title: a.title, audience: d.audience, published: publish } });
  revalidatePath("/admin/learning/announcements");
  revalidatePath("/portal", "layout");
  return { ok: publish ? "Published in the student portal." : "Saved as a draft." };
}

export async function deleteAnnouncement(id: number): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  await db.announcement.deleteMany({ where: { id } });
  await audit({ staffId: me.id, action: "learning.announcement_deleted", entity: "announcement", entityId: id });
  revalidatePath("/admin/learning/announcements");
  revalidatePath("/portal", "layout");
  return { ok: "Deleted." };
}

// ───────────── Orders and refunds ─────────────

/**
 * Refund an online purchase (docs § 3): within the window and under the watched % (Owners may
 * override with a reason). Records the refund note, removes access and marks the order refunded.
 * With "through Razorpay" ticked the money goes back by the refund API first; otherwise it is
 * refunded in the Razorpay dashboard and recorded here.
 */
export async function refundOrder(orderId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("fees.delete");
  const order = await db.onlineOrder.findUnique({ where: { id: orderId } });
  if (!order || order.status !== "PAID" || !order.studentId || !order.enrolmentId || !order.paidAt) return { error: "Only paid orders can be refunded." };
  const enrolmentIds = order.enrolmentIds.length ? order.enrolmentIds : [order.enrolmentId];
  const settings = await getSettings();
  const enrolments = await db.enrolment.findMany({ where: { id: { in: enrolmentIds } }, select: { id: true, courseId: true } });
  // a bundle counts the course the student has gone furthest in
  const pct = Math.max(0, ...[...(await lessonPercents(enrolments)).values()].map((v) => v ?? 0));
  const check = refundAllowed({ paidAt: order.paidAt, now: new Date(), windowDays: Math.round(Number(settings.learning_refund_days)) || 0, watchedPercent: pct, maxWatchedPercent: Math.round(Number(settings.learning_refund_max_percent)) || 0 });
  const reason = str(fd, "reason", 300);
  if (reason.length < 5) return { errors: { reason: ["Give a reason"] } };
  if (!check.ok && !me.role.isOwner) return { error: `${check.reason} Only an Owner can refund outside the policy.` };
  const amount = toNumber(order.total);

  // the money back through Razorpay first, so access is never removed without the refund going through
  let razorpayRefundId: string | null = null;
  if (amount > 0 && fd.get("viaRazorpay") === "on") {
    if (!order.paymentId || !razorpayConfigured()) return { error: "This order has no Razorpay payment to refund. Untick the Razorpay option and refund it another way." };
    try {
      razorpayRefundId = (await refundPayment(order.paymentId, amount, { order: order.reference, reason: reason.slice(0, 200) })).id;
    } catch (e) {
      if (e instanceof RazorpayError) return { error: `Razorpay: ${e.message}` };
      throw e;
    }
  }
  const reference = razorpayRefundId ?? (str(fd, "reference", 120) || order.paymentId);
  try {
    const refund = await db.$transaction(async (tx) => {
      const r = amount > 0 ? await recordRefund(tx, { studentId: order.studentId!, enrolmentId: order.enrolmentId, amount, mode: "RAZORPAY", reference, razorpayRefundId, reason: check.ok ? reason : `${reason} (outside policy: ${check.reason})`, fromCredit: false, staffId: me.id }) : null;
      const now = new Date();
      await tx.enrolment.updateMany({ where: { id: { in: enrolmentIds } }, data: { status: "DROPPED", accessRevokedAt: now } });
      await tx.feePlan.updateMany({ where: { enrolmentId: { in: enrolmentIds } }, data: { status: "CLOSED" } });
      await tx.onlineOrder.update({ where: { id: order.id }, data: { status: "REFUNDED", refundedAt: now } });
      return r;
    });
    await audit({ staffId: me.id, action: "learning.order_refunded", entity: "online_order", entityId: order.id, changes: { reference: order.reference, amount, ...(refund && { refund: refund.number }), ...(razorpayRefundId && { razorpayRefundId }), ...(!check.ok && { override: check.reason }) } });
  } catch (e) {
    if (razorpayRefundId) console.error("[learning] Razorpay refunded but recording failed", order.reference, razorpayRefundId, e);
    if (e instanceof FeeError) return { error: razorpayRefundId ? `Razorpay refunded the money (${razorpayRefundId}) but recording it failed: ${e.message}` : e.message };
    throw e;
  }
  revalidatePath("/admin/learning/orders");
  revalidatePath("/admin/fees", "layout");
  return { ok: razorpayRefundId ? `Refunded through Razorpay (${razorpayRefundId}) and access removed.` : "Refund recorded and access removed. Refund the money in the Razorpay dashboard if you haven't." };
}

// ───────────── Student access ─────────────

async function findEnrolment(enrolmentId: number) {
  return db.enrolment.findUnique({ where: { id: enrolmentId }, select: { id: true, studentId: true, accessEndsAt: true, accessRevokedAt: true } });
}

export async function extendEnrolment(enrolmentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const e = await findEnrolment(enrolmentId);
  if (!e) return { error: "Not found." };
  const days = optInt(fd, "days", 1, 3650);
  if (!days && fd.get("lifetime") !== "on") return { errors: { days: ["Enter the days to add"] } };
  const accessEndsAt = fd.get("lifetime") === "on" ? null : extendAccess(e.accessEndsAt ?? new Date(), days!, new Date());
  await db.enrolment.update({ where: { id: e.id }, data: { accessEndsAt, nudges: { set: [] } } });
  await audit({ staffId: me.id, action: "learning.access_extended", entity: "enrolment", entityId: e.id, changes: { accessEndsAt: accessEndsAt?.toISOString() ?? "lifetime" } });
  revalidatePath("/admin/learning/students");
  return { ok: accessEndsAt ? `Access until ${formatDay(isoDate(accessEndsAt), { year: true })}.` : "Lifetime access." };
}

export async function setAccess(enrolmentId: number, revoke: boolean): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  const e = await findEnrolment(enrolmentId);
  if (!e) return { error: "Not found." };
  await db.enrolment.update({ where: { id: e.id }, data: { accessRevokedAt: revoke ? new Date() : null } });
  await audit({ staffId: me.id, action: revoke ? "learning.access_revoked" : "learning.access_restored", entity: "enrolment", entityId: e.id });
  revalidatePath("/admin/learning/students");
  return { ok: revoke ? "Access removed." : "Access restored." };
}

/** Sign the student out everywhere (they sign in again on the devices they use) and clear the shared-account flag. */
export async function resetDevices(studentId: number): Promise<FormState> {
  const me = await requireStaff("learning.edit");
  if (!can(me, "students.edit") && !can(me, "learning.edit")) return { error: "Not allowed." };
  await destroyAllSessions("STUDENT", studentId);
  await db.student.update({ where: { id: studentId }, data: { unusualUseAt: null, playingSessionId: null, playingAt: null } });
  await audit({ staffId: me.id, action: "learning.devices_reset", entity: "student", entityId: studentId });
  revalidatePath("/admin/learning/students");
  return { ok: "Signed out of every device." };
}
