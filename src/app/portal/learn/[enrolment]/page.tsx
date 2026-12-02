import { notFound, redirect } from "next/navigation";
import { dripStart, learnerEnrolment, requireLearner } from "@/modules/learning/service";
import { completedSet, courseLessons } from "@/modules/learning/progress";
import { lessonLocks } from "@/modules/learning/rules";

/** Opening a course: the last lesson watched, else the first unlocked lesson not yet complete. */
export default async function OpenCoursePage({ params }: PageProps<"/portal/learn/[enrolment]">) {
  const id = Number((await params).enrolment);
  const { student } = await requireLearner(`/portal/learn/${id}`);
  const e = Number.isInteger(id) ? await learnerEnrolment(student.id, id) : null;
  if (!e) notFound();
  if (e.access !== "active") redirect("/portal/learn");
  const sections = await courseLessons(e.courseId);
  const lessons = sections.flatMap((s) => s.lessons);
  if (!lessons.length) redirect("/portal/learn");
  const done = await completedSet(e.id);
  const locks = lessonLocks(sections, dripStart(e), done, e.course.lessonsInOrder, new Date());
  const last = e.lastLessonId && lessons.find((l) => l.id === e.lastLessonId && !locks.get(l.id)?.locked);
  const next = lessons.find((l) => !done.has(l.id) && !locks.get(l.id)?.locked) ?? lessons.find((l) => !locks.get(l.id)?.locked) ?? lessons[0];
  const target = last && !done.has(last.id) ? last : next;
  redirect(`/portal/learn/${e.id}/${target.id}`);
}
