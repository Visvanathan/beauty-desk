import "server-only";
import { db } from "@/lib/db";
import { branchScope, type StaffWithRole } from "@/modules/team/access";

/** Courses, branches, rooms and trainers for the batch form, limited to the staff member's branches. */
export async function batchFormOptions(staff: StaffWithRole) {
  const branches = branchScope(staff);
  const [courses, branchList, classrooms, trainers] = await Promise.all([
    db.course.findMany({
      where: { status: { not: "ARCHIVED" }, mode: { not: "ONLINE" } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, totalHours: true, mode: true },
    }),
    db.branch.findMany({
      where: { isActive: true, hasAcademy: true, ...(branches && { id: { in: branches } }) },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    }),
    db.classroom.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, branchId: true, seats: true } }),
    db.trainer.findMany({
      where: { isActive: true, staff: { isActive: true } },
      select: { id: true, staff: { select: { name: true } }, courses: { select: { courseId: true } } },
    }),
  ]);
  return {
    courses,
    branches: branchList,
    classrooms,
    trainers: trainers.map((t) => ({ id: t.id, name: t.staff.name, courseIds: t.courses.map((c) => c.courseId) })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
