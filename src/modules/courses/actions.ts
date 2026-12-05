"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { PlanPartSchema, planProblems } from "./fee-plans";
import { slugify } from "./slug";
import { deleteUpload, IMAGE_TYPES, isFile, saveUpload, UploadError } from "@/lib/storage";

const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;
const money = (label: string) => z.coerce.number({ error: `Enter the ${label}` }).min(0, "0 or more").max(9_999_999, "Too large");

// ───────────── Categories ─────────────

const CategorySchema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(80),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.preprocess((v) => v === "on", z.boolean()),
});

export async function saveCategory(categoryId: number | null, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("courses.edit");
  const parsed = CategorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const slug = slugify(parsed.data.name);
  const clash = await db.courseCategory.findFirst({ where: { slug, NOT: categoryId ? { id: categoryId } : undefined } });
  if (clash) return { errors: { name: ["A category with this name already exists"] } };

  if (categoryId) {
    await db.courseCategory.update({ where: { id: categoryId }, data: { ...parsed.data, slug } });
  } else {
    await db.courseCategory.create({ data: { ...parsed.data, slug } });
  }
  await audit({ staffId: me.id, action: categoryId ? "category.updated" : "category.created", entity: "course_category", entityId: categoryId, changes: parsed.data });
  revalidatePath("/admin/courses", "layout");
  return { ok: categoryId ? "Category saved." : `Category “${parsed.data.name}” added.` };
}

export async function deleteCategory(categoryId: number): Promise<FormState> {
  const me = await requireStaff("courses.delete");
  const used = await db.course.count({ where: { categoryId } });
  if (used) return { error: `Move its ${used} course(s) to another category first.` };
  await db.courseCategory.delete({ where: { id: categoryId } });
  await audit({ staffId: me.id, action: "category.deleted", entity: "course_category", entityId: categoryId });
  revalidatePath("/admin/courses", "layout");
  return { ok: "Category deleted." };
}

// ───────────── Course details ─────────────

const CourseSchema = z.object({
  name: z.string().trim().min(3, "Enter the course name").max(160),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/, "2 to 10 letters or digits, e.g. BMK"),
  categoryId: z.coerce.number().int().positive("Choose a category"),
  mode: z.enum(["OFFLINE", "ONLINE", "HYBRID"]),
  level: z.enum(["BEGINNER", "ADVANCED", "PROFESSIONAL", "MASTERCLASS"]),
  durationValue: z.coerce.number().int().min(1, "At least 1").max(365),
  durationUnit: z.enum(["DAYS", "WEEKS", "MONTHS"]),
  totalHours: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 5000) {
      ctx.addIssue({ code: "custom", message: "Whole hours, 1 to 5000" });
      return z.NEVER;
    }
    return n;
  }),
  summary: z.string().trim().max(300).optional().transform((v) => v || null),
  description: z.string().trim().max(20000).optional().transform((v) => v || null),
  highlights: z.string().optional().transform((v) => (v ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 20)),
  image: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null)
    .refine((v) => !v || /^(https?:\/\/|\/)/.test(v), "Start with https:// or /"),
  fee: money("course fee"),
  kitFee: money("kit fee").default(0),
  registrationFee: money("registration fee").default(0),
  gstRate: z.coerce.number().min(0).max(28, "At most 28%"),
  gstInclusive: z.preprocess((v) => v === "on", z.boolean()),
  status: z.enum(["DRAFT", "PUBLISHED", "HIDDEN", "ARCHIVED"]),
  featured: z.preprocess((v) => v === "on", z.boolean()),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  // certificate rules
  minAttendance: z.coerce.number().int().min(0).max(100).default(75),
  assessmentsPassed: z.preprocess((v) => v === "on", z.boolean()),
  feesPaid: z.preprocess((v) => v === "on", z.boolean()),
  lessonsCompleted: z.preprocess((v) => v === "on", z.boolean()),
});

export async function saveCourse(courseId: number | null, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("courses.edit");
  const parsed = CourseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const { minAttendance, assessmentsPassed, feesPaid, lessonsCompleted, ...d } = parsed.data;

  const existing = courseId ? await db.course.findUnique({ where: { id: courseId } }) : null;
  if (courseId && !existing) return { error: "Course not found." };

  const clash = await db.course.findFirst({ where: { code: d.code, NOT: courseId ? { id: courseId } : undefined }, select: { name: true } });
  if (clash) return { errors: { code: [`“${clash.name}” already uses this code`] } };

  // unique slug from the name
  const base = slugify(d.name) || "course";
  let slug = existing && slugify(existing.name) === base ? existing.slug : base;
  for (let n = 2; await db.course.findFirst({ where: { slug, NOT: courseId ? { id: courseId } : undefined } }); n++) slug = `${base}-${n}`;

  const branchIds = [...new Set(formData.getAll("branchIds").map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!branchIds.length) return { errors: { branchIds: ["Choose at least one branch"] } };

  // cover image: an uploaded file wins, then "remove", then the link box
  const file = formData.get("imageFile");
  if (isFile(file)) {
    try {
      d.image = await saveUpload(file, "courses", { types: IMAGE_TYPES, maxMb: 5 });
    } catch (e) {
      if (e instanceof UploadError) return { errors: { imageFile: [e.message] } };
      throw e;
    }
  } else if (formData.get("removeImageFile") === "on") {
    d.image = null;
  }

  const data = {
    ...d,
    slug,
    highlights: d.highlights,
    certificateRules: { minAttendance, assessmentsPassed, feesPaid, lessonsCompleted },
    branches: { ...(existing && { deleteMany: {} }), create: branchIds.map((branchId) => ({ branchId })) },
  };

  let id = courseId;
  if (existing) {
    await db.course.update({ where: { id: existing.id }, data });
  } else {
    const created = await db.course.create({ data });
    id = created.id;
  }
  if (existing?.image && existing.image !== d.image) await deleteUpload(existing.image);
  await audit({ staffId: me.id, action: existing ? "course.updated" : "course.created", entity: "course", entityId: id, changes: { name: d.name, fee: d.fee, status: d.status } });
  revalidatePath("/admin/courses", "layout");
  if (!existing) redirect(`/admin/courses/${id}?tab=syllabus&new=1`);
  return { ok: "Course saved." };
}

// ───────────── Syllabus ─────────────

const SyllabusSchema = z
  .array(
    z.object({
      id: z.number().int().positive().optional(),
      title: z.string().trim().min(1, "Every module needs a title").max(160),
      topics: z
        .array(
          z.object({
            id: z.number().int().positive().optional(),
            title: z.string().trim().min(1, "Every topic needs a title").max(200),
            hours: z.number().min(0).max(500).default(0),
          }),
        )
        .max(100),
    }),
  )
  .max(50);

export async function saveSyllabus(courseId: number, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("courses.edit");
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("syllabus") ?? "[]"));
  } catch {
    return { error: "The syllabus could not be read. Reload the page and try again." };
  }
  const parsed = SyllabusSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the syllabus." };

  const course = await db.course.findUnique({ where: { id: courseId }, include: { modules: { include: { topics: true } } } });
  if (!course) return { error: "Course not found." };
  const ownModuleIds = new Set(course.modules.map((m) => m.id));
  const ownTopicIds = new Set(course.modules.flatMap((m) => m.topics.map((t) => t.id)));

  await db.$transaction(async (tx) => {
    const keptModules: number[] = [];
    const keptTopics: number[] = [];
    for (const [mi, m] of parsed.data.entries()) {
      const moduleId =
        m.id && ownModuleIds.has(m.id)
          ? (await tx.syllabusModule.update({ where: { id: m.id }, data: { title: m.title, sortOrder: mi } })).id
          : (await tx.syllabusModule.create({ data: { courseId, title: m.title, sortOrder: mi } })).id;
      keptModules.push(moduleId);
      for (const [ti, t] of m.topics.entries()) {
        const data = { moduleId, title: t.title, plannedHours: t.hours, sortOrder: ti };
        const topicId = t.id && ownTopicIds.has(t.id) ? (await tx.syllabusTopic.update({ where: { id: t.id }, data })).id : (await tx.syllabusTopic.create({ data })).id;
        keptTopics.push(topicId);
      }
    }
    await tx.syllabusTopic.deleteMany({ where: { module: { courseId }, id: { notIn: keptTopics } } });
    await tx.syllabusModule.deleteMany({ where: { courseId, id: { notIn: keptModules } } });
  });

  const hours = parsed.data.reduce((sum, m) => sum + m.topics.reduce((s, t) => s + t.hours, 0), 0);
  await audit({ staffId: me.id, action: "course.syllabus", entity: "course", entityId: courseId, changes: { modules: parsed.data.length, hours } });
  revalidatePath(`/admin/courses/${courseId}`);
  return { ok: `Syllabus saved: ${parsed.data.length} module(s), ${hours} planned hours.` };
}

// ───────────── Fee plans ─────────────

const PlansSchema = z
  .array(
    z.object({
      id: z.number().int().positive().optional(),
      name: z.string().trim().min(1, "Name every plan").max(80),
      kind: z.enum(["FULL", "INSTALMENTS", "MONTHLY"]),
      fullPaymentDiscount: z.number().min(0).max(9_999_999).default(0),
      isActive: z.boolean().default(true),
      parts: z.array(PlanPartSchema).min(1).max(24),
    }),
  )
  .max(10);

export async function saveFeePlans(courseId: number, _s: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff("courses.edit");
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("plans") ?? "[]"));
  } catch {
    return { error: "The fee plans could not be read. Reload the page and try again." };
  }
  const parsed = PlansSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fee plans." };
  for (const p of parsed.data) {
    const problems = planProblems(p.parts);
    if (problems.length) return { error: `${p.name}: ${problems[0]}` };
  }
  if (!parsed.data.some((p) => p.isActive)) return { error: "Keep at least one plan switched on, so students can be admitted." };

  const own = new Set((await db.feePlanTemplate.findMany({ where: { courseId }, select: { id: true } })).map((p) => p.id));
  await db.$transaction(async (tx) => {
    const kept: number[] = [];
    for (const [i, p] of parsed.data.entries()) {
      const data = { courseId, name: p.name, kind: p.kind, parts: p.parts, fullPaymentDiscount: p.fullPaymentDiscount, isActive: p.isActive, sortOrder: i };
      const id = p.id && own.has(p.id) ? (await tx.feePlanTemplate.update({ where: { id: p.id }, data })).id : (await tx.feePlanTemplate.create({ data })).id;
      kept.push(id);
    }
    await tx.feePlanTemplate.deleteMany({ where: { courseId, id: { notIn: kept } } });
  });

  await audit({ staffId: me.id, action: "course.fee_plans", entity: "course", entityId: courseId, changes: { plans: parsed.data.map((p) => p.name) } });
  revalidatePath(`/admin/courses/${courseId}`);
  return { ok: `${parsed.data.length} fee plan(s) saved.` };
}
