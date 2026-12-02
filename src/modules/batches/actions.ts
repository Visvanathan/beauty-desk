"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { dateOnly, isIsoDate, isTime, minutesOf, zonedToUtc } from "@/lib/dates";
import { getSetting } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { deleteUpload, IMAGE_TYPES, isFile, saveUpload, UploadError } from "@/lib/storage";
import { slotProblems, suggestBatchName } from "./timetable";
import { batchWhere, syncSessions } from "./service";

const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;
const isoDay = (msg: string) => z.string().trim().refine(isIsoDate, msg);
const optionalId = z
  .string()
  .optional()
  .transform((v) => (v ? Number(v) : null))
  .refine((v) => v === null || (Number.isInteger(v) && v > 0), "Choose from the list");

// ───────────── Batches ─────────────

const SlotSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startTime: z.string().refine(isTime, "Use HH:MM"),
  endTime: z.string().refine(isTime, "Use HH:MM"),
});

const BatchSchema = z.object({
  courseId: z.coerce.number().int().positive("Choose a course"),
  branchId: z.coerce.number().int().positive("Choose a branch"),
  classroomId: optionalId,
  name: z.string().trim().max(160).optional(),
  startDate: isoDay("Choose the start date"),
  endDate: z.string().trim().optional().transform((v) => v || null).refine((v) => v === null || isIsoDate(v), "Choose a date or leave blank"),
  capacity: z.coerce.number().int().min(1, "At least 1").max(500),
  status: z.enum(["PLANNED", "OPEN", "RUNNING", "COMPLETED", "CANCELLED"]),
  liveLink: z.string().trim().max(255).optional().transform((v) => v || null).refine((v) => !v || /^https?:\/\//.test(v), "Start with https://"),
  notes: z.string().trim().max(500).optional().transform((v) => v || null),
  leadTrainerId: optionalId,
});

export async function saveBatch(batchId: number | null, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("batches.edit");
  const parsed = BatchSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  if (d.endDate && d.endDate < d.startDate) return { errors: { endDate: ["The end must be on or after the start"] } };

  let slots: z.infer<typeof SlotSchema>[];
  try {
    slots = z.array(SlotSchema).max(14).parse(JSON.parse(String(formData.get("slots") ?? "[]")));
  } catch {
    return { errors: { slots: ["Check the class times"] } };
  }
  const problems = slotProblems(slots);
  if (problems.length) return { errors: { slots: problems } };

  const [course, branch, room] = await Promise.all([
    db.course.findUnique({ where: { id: d.courseId }, select: { name: true } }),
    db.branch.findUnique({ where: { id: d.branchId }, select: { id: true } }),
    d.classroomId ? db.classroom.findUnique({ where: { id: d.classroomId }, select: { branchId: true } }) : null,
  ]);
  if (!course) return { errors: { courseId: ["Choose a course"] } };
  if (!branch) return { errors: { branchId: ["Choose a branch"] } };
  if (room && room.branchId !== d.branchId) return { errors: { classroomId: ["This room is in another branch"] } };

  const existing = batchId ? await db.batch.findFirst({ where: { id: batchId, ...batchWhere(me) }, include: { slots: true } }) : null;
  if (batchId && !existing) return { error: "Batch not found." };

  const assistantIds = formData.getAll("assistantIds").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n !== d.leadTrainerId);
  const trainers = [
    ...(d.leadTrainerId ? [{ trainerId: d.leadTrainerId, role: "LEAD" as const }] : []),
    ...[...new Set(assistantIds)].map((trainerId) => ({ trainerId, role: "ASSISTANT" as const })),
  ];

  const values = {
    courseId: d.courseId,
    branchId: d.branchId,
    classroomId: d.classroomId,
    name: d.name || suggestBatchName(course.name, d.startDate, slots.map((s) => s.weekday)),
    startDate: dateOnly(d.startDate),
    endDate: d.endDate ? dateOnly(d.endDate) : null,
    capacity: d.capacity,
    status: d.status,
    liveLink: d.liveLink,
    notes: d.notes,
  };

  let id: number;
  if (existing) {
    // keep slot ids that didn't change, so their classes stay linked
    const same = (a: { weekday: number; startTime: string; endTime: string }, b: typeof a) => a.weekday === b.weekday && a.startTime === b.startTime && a.endTime === b.endTime;
    const keep = existing.slots.filter((old) => slots.some((s) => same(s, old)));
    const add = slots.filter((s) => !existing.slots.some((old) => same(s, old)));
    await db.$transaction([
      db.batch.update({ where: { id: existing.id }, data: { ...values, trainers: { deleteMany: {}, create: trainers } } }),
      db.batchSlot.deleteMany({ where: { batchId: existing.id, id: { notIn: keep.map((k) => k.id) } } }),
      db.batchSlot.createMany({ data: add.map((s) => ({ ...s, batchId: existing.id })) }),
    ]);
    id = existing.id;
  } else {
    const created = await db.batch.create({ data: { ...values, trainers: { create: trainers }, slots: { create: slots } } });
    id = created.id;
  }

  const sync = await syncSessions(id);
  await audit({ staffId: me.id, action: existing ? "batch.updated" : "batch.created", entity: "batch", entityId: id, changes: { name: values.name, status: d.status, ...sync } });
  revalidatePath("/admin/batches", "layout");
  revalidatePath("/admin/timetable");
  if (!existing) redirect(`/admin/batches/${id}?created=1`);
  return { ok: `Batch saved. Classes: ${sync.created} added${sync.removed ? `, ${sync.removed} removed` : ""}.` };
}

// ───────────── One class ─────────────

async function loadSession(sessionId: number) {
  const me = await requireStaff("batches.edit");
  const session = await db.classSession.findFirst({ where: { id: sessionId, batch: batchWhere(me) }, include: { batch: { select: { id: true, name: true } } } });
  return { me, session };
}

const RescheduleSchema = z.object({
  date: isoDay("Choose a date"),
  startTime: z.string().refine(isTime, "Use HH:MM"),
  endTime: z.string().refine(isTime, "Use HH:MM"),
  trainerId: optionalId,
  classroomId: optionalId,
  reason: z.string().trim().max(300).optional().transform((v) => v || null),
});

export async function rescheduleSession(sessionId: number, _s: FormState, formData: FormData): Promise<FormState> {
  const { me, session } = await loadSession(sessionId);
  if (!session) return { error: "Class not found." };
  if (session.status !== "SCHEDULED") return { error: "Only upcoming classes can be moved." };
  const parsed = RescheduleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  if (minutesOf(d.endTime) <= minutesOf(d.startTime)) return { errors: { endTime: ["The end must be after the start"] } };

  const tz = await getSetting("timezone");
  await db.classSession.update({
    where: { id: session.id },
    data: {
      date: dateOnly(d.date),
      startAt: zonedToUtc(d.date, d.startTime, tz),
      endAt: zonedToUtc(d.date, d.endTime, tz),
      trainerId: d.trainerId,
      classroomId: d.classroomId,
      rescheduled: true,
      originalStartAt: session.originalStartAt ?? session.startAt,
      cancelReason: d.reason,
    },
  });
  await audit({ staffId: me.id, action: "class.rescheduled", entity: "class_session", entityId: session.id, changes: { from: session.startAt, to: `${d.date} ${d.startTime}`, reason: d.reason } });
  revalidatePath(`/admin/batches/${session.batch.id}`);
  revalidatePath("/admin/timetable");
  return { ok: "Class moved. Students will be told once WhatsApp messages are switched on." };
}

export async function cancelSession(sessionId: number, _s: FormState, formData: FormData): Promise<FormState> {
  const { me, session } = await loadSession(sessionId);
  if (!session) return { error: "Class not found." };
  if (session.status !== "SCHEDULED") return { error: "Only upcoming classes can be cancelled." };
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (!reason) return { errors: { reason: ["Say why, so students and trainers know"] } };

  await db.classSession.update({ where: { id: session.id }, data: { status: "CANCELLED", cancelReason: reason } });
  await audit({ staffId: me.id, action: "class.cancelled", entity: "class_session", entityId: session.id, changes: { reason } });
  revalidatePath(`/admin/batches/${session.batch.id}`);
  revalidatePath("/admin/timetable");
  return { ok: "Class cancelled." };
}

export async function restoreSession(sessionId: number): Promise<FormState> {
  const { me, session } = await loadSession(sessionId);
  if (!session) return { error: "Class not found." };
  if (session.status !== "CANCELLED") return { error: "This class isn't cancelled." };
  await db.classSession.update({ where: { id: session.id }, data: { status: "SCHEDULED", cancelReason: null } });
  await audit({ staffId: me.id, action: "class.restored", entity: "class_session", entityId: session.id });
  revalidatePath(`/admin/batches/${session.batch.id}`);
  revalidatePath("/admin/timetable");
  return { ok: "Class is back on." };
}

export async function addExtraSession(batchId: number, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("batches.edit");
  const batch = await db.batch.findFirst({ where: { id: batchId, ...batchWhere(me) }, include: { trainers: { where: { role: "LEAD" }, take: 1 } } });
  if (!batch) return { error: "Batch not found." };
  const parsed = RescheduleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  if (minutesOf(d.endTime) <= minutesOf(d.startTime)) return { errors: { endTime: ["The end must be after the start"] } };

  const tz = await getSetting("timezone");
  const created = await db.classSession.create({
    data: {
      batchId,
      date: dateOnly(d.date),
      startAt: zonedToUtc(d.date, d.startTime, tz),
      endAt: zonedToUtc(d.date, d.endTime, tz),
      trainerId: d.trainerId ?? batch.trainers[0]?.trainerId ?? null,
      classroomId: d.classroomId ?? batch.classroomId,
      isExtra: true,
      topicCovered: d.reason,
    },
  });
  await audit({ staffId: me.id, action: "class.extra", entity: "class_session", entityId: created.id, changes: { batch: batch.name, date: d.date } });
  revalidatePath(`/admin/batches/${batchId}`);
  revalidatePath("/admin/timetable");
  return { ok: "Extra class added." };
}

// ───────────── Classrooms and holidays ─────────────

const ClassroomSchema = z.object({
  branchId: z.coerce.number().int().positive("Choose a branch"),
  name: z.string().trim().min(1, "Enter a name").max(80),
  seats: z.coerce.number().int().min(1).max(500),
  notes: z.string().trim().max(300).optional().transform((v) => v || null),
  isActive: z.preprocess((v) => v === "on", z.boolean()),
});

export async function saveClassroom(classroomId: number | null, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("batches.edit");
  const parsed = ClassroomSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  if (classroomId) await db.classroom.update({ where: { id: classroomId }, data: parsed.data });
  else await db.classroom.create({ data: parsed.data });
  await audit({ staffId: me.id, action: classroomId ? "classroom.updated" : "classroom.created", entity: "classroom", entityId: classroomId, changes: parsed.data });
  revalidatePath("/admin/batches", "layout");
  return { ok: classroomId ? "Room saved." : `Room “${parsed.data.name}” added.` };
}

const HolidaySchema = z.object({
  date: isoDay("Choose a date"),
  name: z.string().trim().min(2, "Enter a name").max(120),
  branchId: optionalId,
});

export async function saveHoliday(_s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("batches.edit");
  const parsed = HolidaySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const h = await db.holiday.create({ data: { ...parsed.data, date: dateOnly(parsed.data.date) } });

  // classes already planned on that day: cancel the plain ones, so the timetable stays true
  const day = dateOnly(parsed.data.date);
  const { count } = await db.classSession.updateMany({
    where: { date: day, status: "SCHEDULED", rescheduled: false, isExtra: false, ...(parsed.data.branchId && { batch: { branchId: parsed.data.branchId } }) },
    data: { status: "CANCELLED", cancelReason: `Holiday: ${parsed.data.name}` },
  });
  await audit({ staffId: me.id, action: "holiday.created", entity: "holiday", entityId: h.id, changes: { ...parsed.data, classesCancelled: count } });
  revalidatePath("/admin/batches", "layout");
  revalidatePath("/admin/timetable");
  return { ok: count ? `Holiday added. ${count} class(es) on that day were cancelled.` : "Holiday added." };
}

export async function deleteHoliday(holidayId: number): Promise<FormState> {
  const me = await requireStaff("batches.edit");
  await db.holiday.delete({ where: { id: holidayId } });
  await audit({ staffId: me.id, action: "holiday.deleted", entity: "holiday", entityId: holidayId });
  revalidatePath("/admin/batches/holidays");
  return { ok: "Holiday removed. Cancelled classes stay cancelled; restore them from each batch if needed." };
}

// ───────────── Trainers ─────────────

const TrainerSchema = z.object({
  bio: z.string().trim().max(5000).optional().transform((v) => v || null),
  specialisations: z.string().trim().max(300).optional().transform((v) => v || null),
  experienceYears: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 60) {
      ctx.addIssue({ code: "custom", message: "Whole years, 0 to 60" });
      return z.NEVER;
    }
    return n;
  }),
  instagram: z.string().trim().max(120).optional().transform((v) => (v ? v.replace(/^@/, "") : null)),
  showOnSite: z.preprocess((v) => v === "on", z.boolean()),
  payType: z.enum(["SALARY", "PER_SESSION", "PER_HOUR", "PER_BATCH", "PERCENT"]),
  payAmount: z.coerce.number().min(0).max(9_999_999),
  isActive: z.preprocess((v) => v === "on", z.boolean()),
});

export async function saveTrainer(staffId: number, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("batches.edit");
  const parsed = TrainerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  if (parsed.data.payType === "PERCENT" && parsed.data.payAmount > 100) return { errors: { payAmount: ["A percentage, 0 to 100"] } };

  const staff = await db.staff.findUnique({ where: { id: staffId }, include: { trainer: true } });
  if (!staff) return { error: "Staff member not found." };
  const courseIds = [...new Set(formData.getAll("courseIds").map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const courses = { create: courseIds.map((courseId) => ({ courseId })) };

  // the photo lives on the staff record (one face per person) and is public: it is shown on the website
  let photo: string | null | undefined;
  const file = formData.get("photo");
  if (isFile(file)) {
    try {
      photo = await saveUpload(file, "trainers", { types: IMAGE_TYPES, maxMb: 5 });
    } catch (e) {
      if (e instanceof UploadError) return { errors: { photo: [e.message] } };
      throw e;
    }
  } else if (formData.get("removePhoto") === "on") {
    photo = null;
  }

  // signature printed on certificates (on the trainer profile)
  let signature: string | null | undefined;
  const sigFile = formData.get("signature");
  if (isFile(sigFile)) {
    try {
      signature = await saveUpload(sigFile, "signatures", { types: IMAGE_TYPES, maxMb: 2 });
    } catch (e) {
      if (photo) await deleteUpload(photo);
      if (e instanceof UploadError) return { errors: { signature: [e.message] } };
      throw e;
    }
  } else if (formData.get("removeSignature") === "on") {
    signature = null;
  }
  const sig = signature !== undefined ? { signature } : {};

  const trainer = staff.trainer
    ? await db.trainer.update({ where: { id: staff.trainer.id }, data: { ...parsed.data, ...sig, courses: { deleteMany: {}, ...courses } } })
    : await db.trainer.create({ data: { ...parsed.data, ...sig, staffId, courses } });
  if (signature !== undefined && staff.trainer?.signature && staff.trainer.signature !== signature) await deleteUpload(staff.trainer.signature);
  if (photo !== undefined) {
    await db.staff.update({ where: { id: staffId }, data: { photo } });
    if (staff.photo && staff.photo !== photo) await deleteUpload(staff.photo);
  }
  await audit({ staffId: me.id, action: staff.trainer ? "trainer.updated" : "trainer.created", entity: "trainer", entityId: trainer.id, changes: { staff: staff.name, courses: courseIds.length, ...(photo !== undefined && { photo: photo ? "changed" : "removed" }) } });
  revalidatePath("/trainers");
  revalidatePath("/admin/trainers", "layout");
  if (!staff.trainer) redirect(`/admin/trainers/${staffId}?created=1`);
  return { ok: "Trainer profile saved." };
}
