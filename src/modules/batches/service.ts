import "server-only";
import { db } from "@/lib/db";
import { dateOnly, isoDate, todayIso, zonedToUtc } from "@/lib/dates";
import { getSetting } from "@/modules/settings/service";
import type { StaffWithRole } from "@/modules/team/access";
import { branchScope } from "@/modules/team/access";
import type { Prisma } from "@/generated/prisma/client";
import { overlaps, planClasses } from "./timetable";

/** Which batches this staff member may see: their branches, and only their own if the role says so. */
export function batchWhere(staff: StaffWithRole): Prisma.BatchWhereInput {
  const branches = branchScope(staff);
  return {
    ...(branches && { branchId: { in: branches } }),
    ...(staff.role.ownRecordsOnly && { trainers: { some: { trainer: { staffId: staff.id } } } }),
  };
}

/**
 * Make the batch's classes from its weekly timetable (docs/modules/01-academy-management.md § 4).
 * Past classes, done or cancelled classes, rescheduled classes and extra classes are never touched.
 * Future plain classes that the timetable no longer has are removed; missing ones are added,
 * with the lead trainer, the batch's room, and syllabus topics in order.
 */
export async function syncSessions(batchId: number): Promise<{ created: number; removed: number; endDate: string | null }> {
  const batch = await db.batch.findUniqueOrThrow({
    where: { id: batchId },
    include: {
      slots: true,
      trainers: { where: { role: "LEAD" }, take: 1 },
      course: { select: { totalHours: true, modules: { orderBy: { sortOrder: "asc" }, include: { topics: { orderBy: { sortOrder: "asc" }, select: { id: true } } } } } },
    },
  });
  const tz = await getSetting("timezone");
  const today = todayIso(tz);

  const holidays = await db.holiday.findMany({
    where: { OR: [{ branchId: null }, { branchId: batch.branchId }], date: { gte: batch.startDate } },
    select: { date: true },
  });

  const { classes, endDate } = planClasses({
    startDate: isoDate(batch.startDate),
    endDate: batch.endDate ? isoDate(batch.endDate) : null,
    slots: batch.slots,
    holidays: new Set(holidays.map((h) => isoDate(h.date))),
    totalHours: batch.course.totalHours,
  });
  const wanted = new Set(classes.map((c) => `${c.slotId}|${c.date}`));

  if (batch.status === "CANCELLED") return { created: 0, removed: 0, endDate };

  const existing = await db.classSession.findMany({ where: { batchId }, select: { id: true, slotId: true, slotDate: true, date: true, status: true, rescheduled: true, isExtra: true } });
  const removable = existing.filter(
    (s) => s.status === "SCHEDULED" && !s.rescheduled && !s.isExtra && isoDate(s.date) >= today && !wanted.has(`${s.slotId}|${s.slotDate ? isoDate(s.slotDate) : ""}`),
  );
  const have = new Set(existing.filter((s) => !removable.includes(s)).map((s) => `${s.slotId}|${s.slotDate ? isoDate(s.slotDate) : ""}`));
  const toCreate = classes.filter((c) => !have.has(`${c.slotId}|${c.date}`) && (c.date >= today || existing.length === 0));

  const topics = batch.course.modules.flatMap((m) => m.topics.map((t) => t.id));
  const leadTrainerId = batch.trainers[0]?.trainerId ?? null;

  await db.$transaction([
    db.classSession.deleteMany({ where: { id: { in: removable.map((s) => s.id) } } }),
    db.classSession.createMany({
      data: toCreate.map((c) => ({
        batchId,
        slotId: c.slotId,
        slotDate: dateOnly(c.date),
        date: dateOnly(c.date),
        startAt: zonedToUtc(c.date, c.startTime, tz),
        endAt: zonedToUtc(c.date, c.endTime, tz),
        classroomId: batch.classroomId,
        trainerId: leadTrainerId,
        // the nth class of the batch gets the nth topic of the syllabus
        topicId: topics[classes.findIndex((x) => x.slotId === c.slotId && x.date === c.date)] ?? null,
        status: c.date < today ? ("DONE" as const) : ("SCHEDULED" as const),
      })),
      skipDuplicates: true,
    }),
  ]);

  return { created: toCreate.length, removed: removable.length, endDate };
}

export type Clash = { sessionId: number; date: Date; startAt: Date; reason: "trainer" | "classroom"; withBatch: string; withBatchId: number };

/** Upcoming classes of this batch that share a trainer or a room with another class at the same time. */
export async function findClashes(batchId: number): Promise<Clash[]> {
  const mine = await db.classSession.findMany({
    where: { batchId, status: "SCHEDULED", endAt: { gte: new Date() } },
    select: { id: true, date: true, startAt: true, endAt: true, trainerId: true, classroomId: true },
    orderBy: { startAt: "asc" },
  });
  if (!mine.length) return [];
  const trainerIds = [...new Set(mine.map((s) => s.trainerId).filter((x): x is number => x !== null))];
  const roomIds = [...new Set(mine.map((s) => s.classroomId).filter((x): x is number => x !== null))];
  const others = await db.classSession.findMany({
    where: {
      batchId: { not: batchId },
      status: "SCHEDULED",
      startAt: { lt: mine.at(-1)!.endAt },
      endAt: { gt: mine[0].startAt },
      OR: [{ trainerId: { in: trainerIds } }, { classroomId: { in: roomIds } }],
    },
    select: { startAt: true, endAt: true, trainerId: true, classroomId: true, batch: { select: { id: true, name: true } } },
  });

  const clashes: Clash[] = [];
  for (const s of mine) {
    for (const o of others) {
      if (!overlaps(s, o)) continue;
      const reason = s.trainerId && s.trainerId === o.trainerId ? "trainer" : s.classroomId && s.classroomId === o.classroomId ? "classroom" : null;
      if (reason) clashes.push({ sessionId: s.id, date: s.date, startAt: s.startAt, reason, withBatch: o.batch.name, withBatchId: o.batch.id });
    }
  }
  return clashes;
}
