import { db } from "@/lib/db";
import { currentStaff, readSession } from "@/lib/auth/session";
import { can } from "@/modules/team/access";
import { privateFileResponse } from "@/modules/students/service";
import { dripStart, learnerEnrolment } from "@/modules/learning/service";
import { completedSet, courseLessons } from "@/modules/learning/progress";
import { lessonLocks } from "@/modules/learning/rules";

/**
 * A PDF lesson's file: for staff with Online learning access, for anyone on a free preview lesson,
 * or for a student with access whose lesson is unlocked (?e=enrolmentId). ?download=1 only when
 * the lesson allows downloads.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/learning/lesson-file/[id]">) {
  const id = Number((await ctx.params).id);
  const url = new URL(req.url);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const lesson = await db.lesson.findUnique({ where: { id }, select: { id: true, file: true, fileName: true, allowDownload: true, isPreview: true, section: { select: { courseId: true } } } });
  if (!lesson?.file) return new Response("Not found", { status: 404 });
  const disposition = url.searchParams.get("download") === "1" && lesson.allowDownload ? "attachment" : "inline";

  const staff = await currentStaff();
  if ((staff && can(staff, "learning.view")) || lesson.isPreview) return privateFileResponse(lesson.file, lesson.fileName, disposition);

  const session = await readSession("STUDENT");
  const e = session?.studentId ? await learnerEnrolment(session.studentId, Number(url.searchParams.get("e"))) : null;
  if (!e || e.access !== "active" || e.courseId !== lesson.section.courseId) return new Response("Not found", { status: 404 });
  const locks = lessonLocks(await courseLessons(e.courseId), dripStart(e), await completedSet(e.id), e.course.lessonsInOrder, new Date());
  if (locks.get(lesson.id)?.locked) return new Response("Locked", { status: 403 });
  return privateFileResponse(lesson.file, lesson.fileName, disposition);
}
