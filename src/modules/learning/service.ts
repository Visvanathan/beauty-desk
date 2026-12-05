import "server-only";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { isBlockedStatus } from "@/modules/students/rules";
import { checkEnrolments, issueCertificate, sendCertificate, CertificateError } from "@/modules/certificates/service";
import { shouldAutoIssue } from "@/modules/certificates/rules";
import { bunnyConfigured, bunnyEmbedUrl, localStreamUrl } from "@/modules/video/provider";
import { audit } from "@/modules/audit/log";
import { isoDate, todayIso } from "@/lib/dates";
import { accessState, announcementFor, feesPauseAccess, unusualUse, type AccessState } from "./rules";
import { lessonPercents } from "./progress";

/**
 * Called after each student sign-in: flags the account when it was signed in to from many IP addresses
 * within a day (Settings → Online learning). Shown on the student for staff to check. Never throws.
 */
export async function flagUnusualUse(studentId: number, now = new Date()) {
  try {
    const threshold = Math.round(Number((await getSettings()).learning_unusual_ips)) || 0;
    if (threshold <= 0) return;
    const since = new Date(now.getTime() - 86_400_000);
    const ips = await db.auditLog.findMany({ where: { studentId, action: "student.signin", ip: { not: null }, createdAt: { gt: since } }, distinct: ["ip"], select: { ip: true } });
    if (!unusualUse(ips.length, threshold)) return;
    await db.student.updateMany({ where: { id: studentId, OR: [{ unusualUseAt: null }, { unusualUseAt: { lt: since } }] }, data: { unusualUseAt: now } });
  } catch (e) {
    console.error("[learning] unusual use check", e);
  }
}

/** The signed-in student and their session, or a redirect to the portal sign-in. */
export async function requireLearner(next = "/portal/learn") {
  const session = await readSession("STUDENT");
  if (!session?.studentId) redirect(`/login?next=${encodeURIComponent(next)}`);
  const student = await db.student.findUnique({ where: { id: session.studentId }, select: { id: true, name: true, phone: true, email: true, status: true, archivedAt: true, photoConsent: true } });
  if (!student || student.archivedAt || isBlockedStatus(student.status)) redirect("/login");
  return { student, session };
}

const ENROLMENT_SELECT = {
  id: true,
  studentId: true,
  courseId: true,
  mode: true,
  status: true,
  startDate: true,
  createdAt: true,
  accessEndsAt: true,
  accessRevokedAt: true,
  lastLessonId: true,
  course: { select: { id: true, name: true, slug: true, image: true, lessonsInOrder: true, onlineForOffline: true, accessDays: true } },
} as const;

/**
 * Enrolments whose online lessons are paused because a fee is overdue (Settings → Online learning →
 * pause after N days; off by default). Online buyers paid up front and are never paused.
 */
export async function pausedForFees(rows: { id: number; mode: string }[]): Promise<Set<number>> {
  const settings = await getSettings();
  const pauseDays = Math.round(Number(settings.learning_pause_overdue_days)) || 0;
  const candidates = rows.filter((r) => r.mode !== "ONLINE");
  if (pauseDays <= 0 || !candidates.length) return new Set();
  const today = todayIso(settings.timezone);
  const open = await db.feeInstalment.findMany({
    where: { status: { in: ["DUE", "PART_PAID"] }, dueDate: { lt: new Date(`${today}T00:00:00Z`) }, feePlan: { status: "ACTIVE", enrolmentId: { in: candidates.map((r) => r.id) } } },
    select: { dueDate: true, feePlan: { select: { enrolmentId: true } } },
    orderBy: { dueDate: "asc" },
  });
  const oldest = new Map<number, string>();
  for (const i of open) if (!oldest.has(i.feePlan.enrolmentId)) oldest.set(i.feePlan.enrolmentId, isoDate(i.dueDate));
  return new Set(candidates.filter((r) => feesPauseAccess({ mode: r.mode, oldestUnpaidDue: oldest.get(r.id) ?? null, today, pauseDays })).map((r) => r.id));
}

/** One of the student's enrolments with its access state, or null when it isn't theirs. */
export async function learnerEnrolment(studentId: number, enrolmentId: number) {
  const e = await db.enrolment.findFirst({ where: { id: enrolmentId, studentId }, select: ENROLMENT_SELECT });
  if (!e) return null;
  const paused = await pausedForFees([e]);
  return { ...e, access: accessState({ ...e, onlineForOffline: e.course.onlineForOffline, feesOverdue: paused.has(e.id) }, new Date()) as AccessState };
}

/** Every enrolment of the student that has (or had) online lessons. */
export async function learnerEnrolments(studentId: number) {
  const rows = await db.enrolment.findMany({
    where: { studentId, status: { notIn: ["PENDING", "TRANSFERRED"] }, OR: [{ mode: { in: ["ONLINE", "HYBRID"] } }, { course: { onlineForOffline: true } }], course: { sections: { some: {} } } },
    orderBy: [{ lastActiveAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    select: ENROLMENT_SELECT,
  });
  const now = new Date();
  const [percents, paused] = await Promise.all([lessonPercents(rows.map((r) => ({ id: r.id, courseId: r.courseId }))), pausedForFees(rows)]);
  return rows.map((e) => ({ ...e, access: accessState({ ...e, onlineForOffline: e.course.onlineForOffline, feesOverdue: paused.has(e.id) }, now), percent: percents.get(e.id) ?? 0 }));
}

/** Announcements for this student now: everyone's, their courses' and their batches' (newest first). */
export async function studentAnnouncements(studentId: number, take = 5) {
  const now = new Date();
  const mine = await db.enrolment.findMany({ where: { studentId, status: { in: ["ACTIVE", "COMPLETED", "ON_HOLD"] } }, select: { courseId: true, batchId: true } });
  const ids = { courseIds: [...new Set(mine.map((e) => e.courseId))], batchIds: [...new Set(mine.map((e) => e.batchId).filter((b): b is number => !!b))] };
  const rows = await db.announcement.findMany({
    where: {
      publishedAt: { lte: now },
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      AND: [{ OR: [{ courseId: null, batchId: null }, { courseId: { in: ids.courseIds }, batchId: null }, { batchId: { in: ids.batchIds } }] }],
    },
    orderBy: { publishedAt: "desc" },
    take: take * 2,
    select: { id: true, title: true, body: true, publishedAt: true, endsAt: true, courseId: true, batchId: true, course: { select: { name: true } } },
  });
  return rows.filter((a) => announcementFor(a, ids, now)).slice(0, take);
}

/** The online course to pick up: the most recently used one with access that isn't finished, and its next lesson. */
export async function continueLearning(studentId: number) {
  const rows = await learnerEnrolments(studentId);
  const e = rows.find((r) => r.access === "active" && r.percent < 100);
  if (!e) return null;
  const last = e.lastLessonId ? await db.lesson.findUnique({ where: { id: e.lastLessonId }, select: { title: true } }) : null;
  return { enrolmentId: e.id, course: e.course.name, image: e.course.image, percent: e.percent, lastLesson: last?.title ?? null, others: rows.filter((r) => r.access === "active").length - 1 };
}

/** The moment drip dates count from: the enrolment's start date, else when it was made. */
export const dripStart = (e: { startDate: Date | null; createdAt: Date }) => e.startDate ?? e.createdAt;

/**
 * Mark a lesson complete (video at 90%, Complete tapped, quiz passed, assignment approved), then
 * see whether an online certificate is now due. Returns true when it wasn't complete before.
 */
export async function completeLesson(enrolmentId: number, lessonId: number): Promise<boolean> {
  const now = new Date();
  const existing = await db.lessonProgress.findUnique({ where: { enrolmentId_lessonId: { enrolmentId, lessonId } }, select: { completedAt: true } });
  if (existing?.completedAt) return false;
  await db.lessonProgress.upsert({
    where: { enrolmentId_lessonId: { enrolmentId, lessonId } },
    create: { enrolmentId, lessonId, completedAt: now, watchedPercent: 100 },
    update: { completedAt: now },
  });
  await db.enrolment.update({ where: { id: enrolmentId }, data: { lastLessonId: lessonId, lastActiveAt: now } });
  await autoCertificate(enrolmentId);
  return true;
}

/**
 * Online certificates (docs § 9): issued by themselves the moment the last rule is met, once only.
 * Never throws: a failure is logged and staff can still issue from the admin.
 */
export async function autoCertificate(enrolmentId: number): Promise<number | null> {
  try {
    const settings = await getSettings();
    const e = await db.enrolment.findUnique({ where: { id: enrolmentId }, select: { id: true, mode: true, studentId: true, courseId: true, _count: { select: { certificates: true } } } });
    if (!e || e.mode === "OFFLINE") return null;
    const check = (await checkEnrolments([e.id], settings)).get(e.id);
    const lessons = (await lessonPercents([{ id: e.id, courseId: e.courseId }])).get(e.id) ?? null;
    if (!check || !shouldAutoIssue({ mode: e.mode, eligible: check.eligible, certificatesEver: e._count.certificates, lessonsPercent: lessons })) return null;
    const cert = await db.$transaction((tx) => issueCertificate(tx, { enrolmentId: e.id, staffId: null, grade: check.grade, percent: check.assessments.percent, overrideReason: null, tz: settings.timezone }));
    await audit({ studentId: e.studentId, action: "certificate.auto_issued", entity: "certificate", entityId: cert.id, changes: { number: cert.number, enrolmentId: e.id } });
    await sendCertificate(cert.id);
    return cert.id;
  } catch (err) {
    if (!(err instanceof CertificateError)) console.error("[learning] auto certificate failed", enrolmentId, err);
    return null;
  }
}

export type Playback = { kind: "file" | "embed"; url: string } | null;

/** A short-lived playback URL for a lesson's video, for the person asking ("s12" student session, "t3" staff session, "p" preview). */
export function playbackFor(video: { id: number; provider: string; providerId: string | null; status: string } | null, who: string, startSec = 0): Playback {
  if (!video || video.status !== "READY" || !video.providerId) return null;
  if (video.provider === "bunny") return bunnyConfigured() ? { kind: "embed", url: bunnyEmbedUrl(video.providerId, startSec) } : null;
  return { kind: "file", url: localStreamUrl(video.id, who) };
}
