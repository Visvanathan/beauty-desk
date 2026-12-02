import "server-only";
import { db } from "@/lib/db";
import { courseProgress } from "./rules";

/** Every lesson of a course in course order, with what the locks and progress need. */
export async function courseLessons(courseId: number) {
  const sections = await db.contentSection.findMany({
    where: { courseId },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { lessons: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { video: { select: { id: true, status: true, provider: true, providerId: true, durationSec: true, thumbnail: true } } } } },
  });
  return sections;
}

/** Lesson ids this enrolment has completed. */
export async function completedSet(enrolmentId: number): Promise<Set<number>> {
  const rows = await db.lessonProgress.findMany({ where: { enrolmentId, completedAt: { not: null } }, select: { lessonId: true } });
  return new Set(rows.map((r) => r.lessonId));
}

/**
 * % of required lessons completed per enrolment (certificate rule, portal, admin). null when the
 * course has no required online lessons yet, so the rule is left out rather than failed.
 */
export async function lessonPercents(enrolments: { id: number; courseId: number }[]): Promise<Map<number, number | null>> {
  const out = new Map<number, number | null>();
  if (!enrolments.length) return out;
  const courseIds = [...new Set(enrolments.map((e) => e.courseId))];
  const lessons = await db.lesson.findMany({ where: { section: { courseId: { in: courseIds } } }, select: { id: true, isRequired: true, section: { select: { courseId: true } } } });
  const byCourse = new Map<number, { id: number; isRequired: boolean }[]>();
  for (const l of lessons) byCourse.set(l.section.courseId, [...(byCourse.get(l.section.courseId) ?? []), { id: l.id, isRequired: l.isRequired }]);
  const done = await db.lessonProgress.findMany({ where: { enrolmentId: { in: enrolments.map((e) => e.id) }, completedAt: { not: null } }, select: { enrolmentId: true, lessonId: true } });
  const doneBy = new Map<number, Set<number>>();
  for (const d of done) doneBy.set(d.enrolmentId, (doneBy.get(d.enrolmentId) ?? new Set()).add(d.lessonId));
  for (const e of enrolments) {
    const list = byCourse.get(e.courseId) ?? [];
    const p = courseProgress(list, doneBy.get(e.id) ?? new Set());
    out.set(e.id, p.total ? p.percent : null);
  }
  return out;
}
