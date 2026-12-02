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
import { accessState, type AccessState } from "./rules";
import { lessonPercents } from "./progress";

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

/** One of the student's enrolments with its access state, or null when it isn't theirs. */
export async function learnerEnrolment(studentId: number, enrolmentId: number) {
  const e = await db.enrolment.findFirst({ where: { id: enrolmentId, studentId }, select: ENROLMENT_SELECT });
  if (!e) return null;
  return { ...e, access: accessState({ ...e, onlineForOffline: e.course.onlineForOffline }, new Date()) as AccessState };
}

/** Every enrolment of the student that has (or had) online lessons. */
export async function learnerEnrolments(studentId: number) {
  const rows = await db.enrolment.findMany({
    where: { studentId, status: { notIn: ["PENDING", "TRANSFERRED"] }, OR: [{ mode: { in: ["ONLINE", "HYBRID"] } }, { course: { onlineForOffline: true } }], course: { sections: { some: {} } } },
    orderBy: [{ lastActiveAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    select: ENROLMENT_SELECT,
  });
  const now = new Date();
  const percents = await lessonPercents(rows.map((r) => ({ id: r.id, courseId: r.courseId })));
  return rows.map((e) => ({ ...e, access: accessState({ ...e, onlineForOffline: e.course.onlineForOffline }, now), percent: percents.get(e.id) ?? 0 }));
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
