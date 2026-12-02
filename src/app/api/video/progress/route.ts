import { db } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { learnerEnrolment, completeLesson } from "@/modules/learning/service";
import { MAX_BEACON_SECONDS, playbackAllowed, videoComplete, watchedPercent } from "@/modules/learning/rules";

/**
 * Player beacons every 15 seconds (docs/modules/02-online-learning.md § 6): position, duration and
 * whether the video is playing. Saves the watched %, resume position and watch time, completes the
 * lesson at 90%, and enforces one video at a time per student: a device whose claim was taken over
 * by another device that started a video gets { pause: true }.
 */
export async function POST(req: Request) {
  const session = await readSession("STUDENT");
  if (!session?.studentId) return Response.json({ error: "Signed out" }, { status: 401 });
  let body: { enrolmentId?: unknown; lessonId?: unknown; position?: unknown; duration?: unknown; playing?: unknown; started?: unknown; delta?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }
  const enrolmentId = Number(body.enrolmentId);
  const lessonId = Number(body.lessonId);
  if (!Number.isInteger(enrolmentId) || !Number.isInteger(lessonId)) return Response.json({ error: "Bad request" }, { status: 400 });
  const e = await learnerEnrolment(session.studentId, enrolmentId);
  if (!e || e.access !== "active") return Response.json({ error: "No access" }, { status: 403 });
  const lesson = await db.lesson.findFirst({ where: { id: lessonId, section: { courseId: e.courseId } }, select: { id: true, durationSec: true, video: { select: { durationSec: true } } } });
  if (!lesson) return Response.json({ error: "Not found" }, { status: 404 });

  const now = new Date();
  // one video at a time: pressing play claims it, later beacons from the same device keep it
  let pause = false;
  if (body.playing === true) {
    const student = await db.student.findUniqueOrThrow({ where: { id: session.studentId }, select: { playingSessionId: true, playingAt: true } });
    if (body.started === true || playbackAllowed({ sessionId: student.playingSessionId, at: student.playingAt }, session.id, now)) {
      await db.student.update({ where: { id: session.studentId }, data: { playingSessionId: session.id, playingAt: now } });
    } else {
      pause = true;
    }
  }

  const duration = Math.max(0, Math.round(Number(body.duration) || lesson.video?.durationSec || lesson.durationSec || 0));
  const position = Math.max(0, Math.min(duration || Number.MAX_SAFE_INTEGER, Math.round(Number(body.position) || 0)));
  const delta = pause ? 0 : Math.max(0, Math.min(MAX_BEACON_SECONDS, Math.round(Number(body.delta) || 0)));
  const prev = await db.lessonProgress.findUnique({ where: { enrolmentId_lessonId: { enrolmentId, lessonId } } });
  const percent = watchedPercent(prev?.watchedPercent ?? 0, position, duration);
  await db.lessonProgress.upsert({
    where: { enrolmentId_lessonId: { enrolmentId, lessonId } },
    create: { enrolmentId, lessonId, watchedPercent: percent, lastPositionSec: position, watchedSec: delta },
    update: { watchedPercent: percent, lastPositionSec: position, watchedSec: { increment: delta } },
  });
  if (Date.now() - (prev?.updatedAt.getTime() ?? 0) > 60_000) await db.enrolment.update({ where: { id: enrolmentId }, data: { lastLessonId: lessonId, lastActiveAt: now } });
  const completedNow = !prev?.completedAt && videoComplete(percent) ? await completeLesson(enrolmentId, lessonId) : false;
  return Response.json({ ok: true, percent, completed: Boolean(prev?.completedAt) || completedNow, pause });
}
