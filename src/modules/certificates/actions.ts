"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { deleteUpload, IMAGE_TYPES, isFile, saveUpload, UploadError } from "@/lib/storage";
import { toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff, type StaffWithRole } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { batchWhere } from "@/modules/batches/service";
import { cleanFields, issueProblem, marksProblem, rubricMax, rubricTotal } from "./rules";
import { CertificateError, checkEnrolments, issueCertificate, sendCertificate } from "./service";

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max) || null;

// ───────────── Assessment plans (course editor) ─────────────

const PlansSchema = z
  .array(
    z.object({
      id: z.number().int().positive().optional(),
      name: z.string().trim().min(1, "Name every assessment").max(120),
      kind: z.enum(["THEORY", "PRACTICAL"]),
      moduleId: z.number().int().positive().nullable().default(null),
      maxMarks: z.number().int().min(1, "Max marks: at least 1").max(1000),
      passMarks: z.number().int().min(0).max(1000),
      weight: z.number().min(0).max(100),
      rubric: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
    }),
  )
  .max(30);

export async function saveAssessmentPlans(courseId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("courses.edit");
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("plans") ?? "[]"));
  } catch {
    return { error: "The assessments could not be read. Reload the page and try again." };
  }
  const parsed = PlansSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the assessments." };
  for (const p of parsed.data) {
    if (p.passMarks > p.maxMarks) return { error: `${p.name}: the pass mark is above the max marks.` };
    if (p.kind === "PRACTICAL" && p.rubric.length === 0) return { error: `${p.name}: a practical needs at least one rubric item, e.g. Blending.` };
  }
  const course = await db.course.findUnique({ where: { id: courseId }, select: { id: true, modules: { select: { id: true } }, assessmentPlans: { select: { id: true, _count: { select: { results: true } } } } } });
  if (!course) return { error: "Course not found." };
  const own = new Map(course.assessmentPlans.map((p) => [p.id, p._count.results]));
  const modules = new Set(course.modules.map((m) => m.id));
  const kept = new Set(parsed.data.map((p) => p.id).filter(Boolean));
  const dropped = [...own].filter(([id, n]) => !kept.has(id) && n > 0);
  if (dropped.length) return { error: "An assessment that already has marks can't be removed. Set its weight to 0 instead." };

  await db.$transaction(async (tx) => {
    const ids: number[] = [];
    for (const [i, p] of parsed.data.entries()) {
      const data = {
        courseId,
        name: p.name,
        kind: p.kind,
        moduleId: p.moduleId && modules.has(p.moduleId) ? p.moduleId : null,
        maxMarks: p.maxMarks,
        passMarks: p.passMarks,
        weight: p.weight,
        rubric: p.kind === "PRACTICAL" ? p.rubric : [],
        sortOrder: i,
      };
      ids.push(p.id && own.has(p.id) ? (await tx.assessmentPlan.update({ where: { id: p.id }, data })).id : (await tx.assessmentPlan.create({ data })).id);
    }
    await tx.assessmentPlan.deleteMany({ where: { courseId, id: { notIn: ids } } });
  });
  await audit({ staffId: me.id, action: "course.assessments", entity: "course", entityId: courseId, changes: { assessments: parsed.data.map((p) => p.name) } });
  revalidatePath(`/admin/courses/${courseId}`);
  return { ok: `${parsed.data.length} assessment(s) saved.` };
}

/** Which template a course prints on (course editor → Assessments & certificate). */
export async function saveCourseTemplate(courseId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("courses.edit");
  const id = Number(fd.get("templateId")) || null;
  if (id && !(await db.certificateTemplate.findUnique({ where: { id }, select: { id: true } }))) return { error: "Template not found." };
  await db.course.update({ where: { id: courseId }, data: { certificateTemplateId: id } });
  await audit({ staffId: me.id, action: "course.certificate_template", entity: "course", entityId: courseId, changes: { templateId: id } });
  revalidatePath(`/admin/courses/${courseId}`);
  return { ok: "Certificate template saved." };
}

// ───────────── Marks (batch grid) ─────────────

async function findBatch(me: StaffWithRole, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  return db.batch.findFirst({ where: { id, ...batchWhere(me) }, select: { id: true, courseId: true } });
}

/**
 * Save one assessment's marks for the whole batch. Each row: marks (or rubric scores for a practical),
 * "absent" and remarks. Empty rows are left alone; clearing a row deletes its result.
 */
export async function saveMarks(batchId: number, planId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const batch = await findBatch(me, batchId);
  if (!batch) return { error: "Batch not found." };
  const plan = await db.assessmentPlan.findFirst({ where: { id: planId, courseId: batch.courseId } });
  if (!plan) return { error: "Assessment not found." };
  const rubric = Array.isArray(plan.rubric) ? (plan.rubric as string[]) : [];
  const enrolments = await db.enrolment.findMany({ where: { batchId: batch.id, status: { in: ["ACTIVE", "COMPLETED", "ON_HOLD"] } }, select: { id: true, student: { select: { name: true } } } });
  const existing = new Map((await db.assessmentResult.findMany({ where: { planId, enrolmentId: { in: enrolments.map((e) => e.id) } } })).map((r) => [r.enrolmentId, r]));

  type Row = { enrolmentId: number; marks: number | null; rubricScores: Record<string, number> | null; remarks: string | null } | { enrolmentId: number; clear: true };
  const rows: Row[] = [];
  const errors: Record<string, string[]> = {};
  for (const e of enrolments) {
    const absent = fd.get(`absent-${e.id}`) === "on";
    const remarks = text(fd, `remarks-${e.id}`, 500);
    let marks: number | null = null;
    let scores: Record<string, number> | null = null;
    let typed = false;
    if (plan.kind === "PRACTICAL" && rubric.length) {
      const each = rubricMax(plan.maxMarks, rubric.length);
      scores = {};
      for (const [i, c] of rubric.entries()) {
        const v = String(fd.get(`rubric-${e.id}-${i}`) ?? "").trim();
        if (!v) continue;
        typed = true;
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > each) {
          errors[`row-${e.id}`] = [`${e.student.name}: ${c} must be 0 to ${each}`];
          break;
        }
        scores[c] = n;
      }
      if (typed) marks = rubricTotal(scores, rubric);
    } else {
      const v = String(fd.get(`marks-${e.id}`) ?? "").trim();
      if (v) {
        typed = true;
        marks = Number(v);
        const problem = marksProblem(marks, plan.maxMarks);
        if (problem) errors[`row-${e.id}`] = [`${e.student.name}: ${problem}`];
      }
    }
    if (absent) rows.push({ enrolmentId: e.id, marks: null, rubricScores: null, remarks });
    else if (typed) rows.push({ enrolmentId: e.id, marks, rubricScores: scores, remarks });
    else if (existing.has(e.id)) rows.push({ enrolmentId: e.id, clear: true });
  }
  if (Object.keys(errors).length) return { error: Object.values(errors)[0][0], errors };

  let saved = 0;
  await db.$transaction(async (tx) => {
    for (const r of rows) {
      if ("clear" in r) {
        await tx.assessmentResult.delete({ where: { planId_enrolmentId: { planId, enrolmentId: r.enrolmentId } } });
        continue;
      }
      const data = { marks: r.marks, rubricScores: r.rubricScores ?? undefined, remarks: r.remarks, assessedById: me.id, assessedAt: new Date() };
      const before = existing.get(r.enrolmentId);
      if (before && toNumber(before.marks) === (r.marks ?? 0) && (before.marks === null) === (r.marks === null) && before.remarks === r.remarks && JSON.stringify(before.rubricScores ?? null) === JSON.stringify(r.rubricScores)) continue;
      await tx.assessmentResult.upsert({ where: { planId_enrolmentId: { planId, enrolmentId: r.enrolmentId } }, create: { planId, enrolmentId: r.enrolmentId, ...data }, update: data });
      saved++;
    }
  });
  await audit({ staffId: me.id, action: "assessment.marks", entity: "assessment_plan", entityId: planId, changes: { batchId, saved } });
  revalidatePath(`/admin/batches/${batchId}/assessments`);
  return { ok: saved ? `Marks saved for ${saved} student${saved === 1 ? "" : "s"}.` : "No changes." };
}

/** Add before / after photos of a student's work to their result (the result must exist: enter marks first). */
export async function addResultPhotos(batchId: number, resultId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const batch = await findBatch(me, batchId);
  if (!batch) return { error: "Batch not found." };
  const result = await db.assessmentResult.findFirst({ where: { id: resultId, enrolment: { batchId: batch.id } } });
  if (!result) return { error: "Enter this student's marks first." };
  const files = fd.getAll("photos").filter(isFile);
  if (!files.length) return { error: "Choose at least one photo." };
  if (result.photos.length + files.length > 8) return { error: "At most 8 photos per assessment." };
  const urls: string[] = [];
  try {
    for (const f of files) urls.push(await saveUpload(f, "assessments", { types: IMAGE_TYPES, maxMb: 5 }));
  } catch (e) {
    for (const u of urls) await deleteUpload(u);
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }
  await db.assessmentResult.update({ where: { id: result.id }, data: { photos: [...result.photos, ...urls] } });
  revalidatePath(`/admin/batches/${batchId}/assessments`);
  return { ok: `${urls.length} photo${urls.length === 1 ? "" : "s"} added.` };
}

export async function removeResultPhoto(batchId: number, resultId: number, url: string): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const batch = await findBatch(me, batchId);
  if (!batch) return { error: "Batch not found." };
  const result = await db.assessmentResult.findFirst({ where: { id: resultId, enrolment: { batchId: batch.id } } });
  if (!result || !result.photos.includes(url)) return { error: "Photo not found." };
  await db.assessmentResult.update({ where: { id: result.id }, data: { photos: result.photos.filter((p) => p !== url) } });
  await deleteUpload(url);
  revalidatePath(`/admin/batches/${batchId}/assessments`);
  return { ok: "Photo removed." };
}

// ───────────── Templates ─────────────

export async function saveTemplate(templateId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const name = text(fd, "name", 120);
  if (!name) return { errors: { name: ["Enter a name"] } };
  const orientation = fd.get("orientation") === "PORTRAIT" ? "PORTRAIT" : "LANDSCAPE";
  let fields;
  try {
    fields = cleanFields(JSON.parse(String(fd.get("fields") ?? "[]")));
  } catch {
    return { error: "The layout could not be read. Reload the page and try again." };
  }
  if (!fields.some((f) => f.key === "student_name")) return { error: "Place the student's name on the certificate." };
  const existing = templateId ? await db.certificateTemplate.findUnique({ where: { id: templateId } }) : null;
  if (templateId && !existing) return { error: "Template not found." };

  const files: Record<"background" | "founderSignature", string | null | undefined> = { background: undefined, founderSignature: undefined };
  const saved: string[] = [];
  try {
    for (const key of ["background", "founderSignature"] as const) {
      const f = fd.get(key);
      if (isFile(f)) {
        files[key] = await saveUpload(f, "certificates", { types: IMAGE_TYPES, maxMb: 8 });
        saved.push(files[key]!);
      } else if (fd.get(`remove-${key}`) === "on") files[key] = null;
    }
  } catch (e) {
    for (const u of saved) await deleteUpload(u);
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }

  const isDefault = fd.get("isDefault") === "on" || !(await db.certificateTemplate.count());
  const data = {
    name,
    orientation,
    fields,
    isDefault,
    ...(files.background !== undefined && { background: files.background }),
    ...(files.founderSignature !== undefined && { founderSignature: files.founderSignature }),
  } as const;
  const t = await db.$transaction(async (tx) => {
    if (isDefault) await tx.certificateTemplate.updateMany({ where: { isDefault: true, ...(existing && { NOT: { id: existing.id } }) }, data: { isDefault: false } });
    return existing ? tx.certificateTemplate.update({ where: { id: existing.id }, data }) : tx.certificateTemplate.create({ data });
  });
  // old files replaced or removed (issued certificates keep printing from the template, so only after the save)
  if (existing) for (const key of ["background", "founderSignature"] as const) if (files[key] !== undefined && existing[key] && existing[key] !== files[key]) await deleteUpload(existing[key]);
  await audit({ staffId: me.id, action: existing ? "certificate_template.updated" : "certificate_template.created", entity: "certificate_template", entityId: t.id, changes: { name, fields: fields.length } });
  revalidatePath("/admin/certificates", "layout");
  if (!existing) redirect(`/admin/certificates/templates/${t.id}?created=1`);
  return { ok: "Template saved." };
}

export async function deleteTemplate(templateId: number): Promise<FormState> {
  const me = await requireStaff("certificates.delete");
  const t = await db.certificateTemplate.findUnique({ where: { id: templateId }, include: { _count: { select: { certificates: true, courses: true } } } });
  if (!t) return { error: "Template not found." };
  if (t._count.certificates) return { error: `${t._count.certificates} issued certificate(s) print on this template, so it can't be deleted. Rename it instead.` };
  await db.certificateTemplate.delete({ where: { id: t.id } });
  await deleteUpload(t.background);
  await deleteUpload(t.founderSignature);
  await audit({ staffId: me.id, action: "certificate_template.deleted", entity: "certificate_template", entityId: t.id, changes: { name: t.name } });
  revalidatePath("/admin/certificates", "layout");
  redirect("/admin/certificates/templates");
}

// ───────────── Issue, revoke, reissue ─────────────

/** An enrolment this staff member may issue for (their branches). */
async function findEnrolment(me: StaffWithRole, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const scope = branchScope(me);
  return db.enrolment.findFirst({ where: { id, ...(scope && { student: { branchId: { in: scope } } }) }, select: { id: true, studentId: true, batchId: true } });
}

const refresh = (studentId?: number, batchId?: number | null) => {
  revalidatePath("/admin/certificates", "layout");
  if (studentId) revalidatePath(`/admin/students/${studentId}`);
  if (batchId) revalidatePath(`/admin/batches/${batchId}`);
  revalidatePath("/portal/certificates");
};

export async function issueOne(enrolmentId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const e = await findEnrolment(me, enrolmentId);
  if (!e) return { error: "Enrolment not found." };
  const settings = await getSettings();
  const check = (await checkEnrolments([e.id], settings)).get(e.id);
  if (!check) return { error: "Enrolment not found." };
  const reason = text(fd, "reason", 300);
  const hasActive = !!(await db.certificate.findFirst({ where: { enrolmentId: e.id, revokedAt: null }, select: { id: true } }));
  const problem = issueProblem({ eligible: check.eligible, canOverride: can(me, "certificates.delete"), reason, hasActive });
  if (problem) return { error: problem };
  let id: number;
  try {
    const c = await db.$transaction((tx) =>
      issueCertificate(tx, { enrolmentId: e.id, staffId: me.id, grade: check.grade, percent: check.assessments.percent, overrideReason: check.eligible ? null : reason, tz: settings.timezone }),
    );
    id = c.id;
    await audit({ staffId: me.id, action: "certificate.issued", entity: "certificate", entityId: c.id, changes: { number: c.number, enrolmentId: e.id, ...(c.overrideReason && { override: c.overrideReason, missing: check.checks.filter((x) => !x.ok).map((x) => x.label) }) } });
  } catch (err) {
    if (err instanceof CertificateError) return { error: err.message };
    throw err;
  }
  await sendCertificate(id);
  refresh(e.studentId, e.batchId);
  return { ok: "Certificate issued." };
}

/** Bulk issue for a batch: only eligible students without a live certificate; the rest are listed with reasons on the page. */
export async function issueBatch(batchId: number): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const batch = await findBatch(me, batchId);
  if (!batch) return { error: "Batch not found." };
  const settings = await getSettings();
  const enrolments = await db.enrolment.findMany({ where: { batchId: batch.id, status: { in: ["ACTIVE", "COMPLETED"] }, certificates: { none: { revokedAt: null } } }, select: { id: true, studentId: true } });
  const checks = await checkEnrolments(enrolments.map((e) => e.id), settings);
  const ready = enrolments.filter((e) => checks.get(e.id)?.eligible);
  if (!ready.length) return { error: "No student is eligible yet. The list shows what each one is missing." };
  const issued: number[] = [];
  for (const e of ready) {
    const c = checks.get(e.id)!;
    try {
      const cert = await db.$transaction((tx) => issueCertificate(tx, { enrolmentId: e.id, staffId: me.id, grade: c.grade, percent: c.assessments.percent, overrideReason: null, tz: settings.timezone }));
      issued.push(cert.id);
    } catch (err) {
      if (!(err instanceof CertificateError)) throw err;
    }
  }
  await audit({ staffId: me.id, action: "certificate.bulk_issued", entity: "batch", entityId: batch.id, changes: { issued: issued.length, skipped: enrolments.length - issued.length } });
  for (const id of issued) await sendCertificate(id);
  refresh(undefined, batch.id);
  const skipped = enrolments.length - issued.length;
  return { ok: `${issued.length} certificate${issued.length === 1 ? "" : "s"} issued.${skipped ? ` ${skipped} not eligible yet.` : ""}` };
}

async function findCertificate(me: StaffWithRole, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const scope = branchScope(me);
  return db.certificate.findFirst({ where: { id, ...(scope && { branchId: { in: scope } }) }, include: { enrolment: { select: { batchId: true } } } });
}

export async function revokeCertificate(certificateId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("certificates.delete");
  const c = await findCertificate(me, certificateId);
  if (!c) return { error: "Certificate not found." };
  if (c.revokedAt) return { error: "This certificate is already revoked." };
  const reason = text(fd, "reason", 300);
  if (!reason || reason.length < 5) return { errors: { reason: ["Write why it is revoked"] } };
  await db.certificate.update({ where: { id: c.id }, data: { revokedAt: new Date(), revokeReason: reason, revokedById: me.id } });
  await audit({ staffId: me.id, action: "certificate.revoked", entity: "certificate", entityId: c.id, changes: { number: c.number, reason } });
  refresh(c.studentId, c.enrolment.batchId);
  return { ok: `Certificate ${c.number} revoked. Its verify page now says so.` };
}

/** Reissue (a correction, a lost copy): revokes this one and issues a new number linked to it. */
export async function reissueCertificate(certificateId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("certificates.delete");
  const c = await findCertificate(me, certificateId);
  if (!c) return { error: "Certificate not found." };
  if (c.revokedAt) return { error: "This certificate was revoked. Issue a new one from the student's Certificates tab." };
  const reason = text(fd, "reason", 300);
  if (!reason || reason.length < 5) return { errors: { reason: ["Write why it is reissued"] } };
  const settings = await getSettings();
  const check = (await checkEnrolments([c.enrolmentId], settings)).get(c.enrolmentId);
  let id: number;
  try {
    const next = await db.$transaction(async (tx) => {
      await tx.certificate.update({ where: { id: c.id }, data: { revokedAt: new Date(), revokeReason: `Reissued: ${reason}`, revokedById: me.id } });
      return issueCertificate(tx, {
        enrolmentId: c.enrolmentId,
        staffId: me.id,
        grade: check?.grade ?? c.grade,
        percent: check?.assessments.percent ?? (c.percent === null ? null : toNumber(c.percent)),
        overrideReason: c.overrideReason,
        replacesId: c.id,
        tz: settings.timezone,
      });
    });
    id = next.id;
    await audit({ staffId: me.id, action: "certificate.reissued", entity: "certificate", entityId: next.id, changes: { from: c.number, to: next.number, reason } });
  } catch (err) {
    if (err instanceof CertificateError) return { error: err.message };
    throw err;
  }
  await sendCertificate(id);
  refresh(c.studentId, c.enrolment.batchId);
  return { ok: "New certificate issued. The old number now shows as replaced." };
}

export async function markPrinted(certificateId: number): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const c = await findCertificate(me, certificateId);
  if (!c) return { error: "Certificate not found." };
  await db.certificate.update({ where: { id: c.id }, data: { printedAt: c.printedAt ? null : new Date() } });
  refresh(c.studentId);
  return { ok: c.printedAt ? "Marked as not printed." : "Marked as printed." };
}

export async function handOver(certificateId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const c = await findCertificate(me, certificateId);
  if (!c) return { error: "Certificate not found." };
  const to = text(fd, "to", 120);
  if (!to) return { errors: { to: ["Who collected it?"] } };
  await db.certificate.update({ where: { id: c.id }, data: { handedOverAt: new Date(), handedOverTo: to, printedAt: c.printedAt ?? new Date() } });
  await audit({ staffId: me.id, action: "certificate.handed_over", entity: "certificate", entityId: c.id, changes: { to } });
  refresh(c.studentId);
  return { ok: "Hand-over recorded." };
}

export async function resendCertificate(certificateId: number): Promise<FormState> {
  const me = await requireStaff("certificates.edit");
  const c = await findCertificate(me, certificateId);
  if (!c || c.revokedAt) return { error: "Certificate not found." };
  await db.certificate.update({ where: { id: c.id }, data: { sentAt: null } });
  await sendCertificate(c.id);
  const after = await db.certificate.findUnique({ where: { id: c.id }, select: { sentAt: true } });
  refresh(c.studentId);
  return after?.sentAt ? { ok: "Sent to the student." } : { error: "Nothing was sent. Check the student's email and WhatsApp consent, and Settings → Certificates." };
}
