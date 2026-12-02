"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import * as z from "zod";
import { db } from "@/lib/db";
import { isIsoDate, zonedToUtc } from "@/lib/dates";
import { getSetting } from "@/modules/settings/service";
import { requireStaff, type StaffWithRole } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { slugify } from "@/modules/courses/slug";
import { Prisma } from "@/generated/prisma/client";
import { CALL_OUTCOMES, PIPELINES, SOURCE_KINDS, STAGE_TONES } from "./labels";
import { QUICK_PICKS, followUpProblem, isOpenStage, normalisePhone, quickPickAt, stageChangeProblem, type QuickPick } from "./rules";
import { assignableStaff, canAssign, captureLead, getStages, leadWhere, lostReasons, notify } from "./service";
import { afterCallLogged } from "./automations";

const leadType = (v: FormDataEntryValue | null) => (v === "PARLOUR" ? ("PARLOUR" as const) : ("ACADEMY" as const));
const dateField = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return isIsoDate(s) ? new Date(`${s}T00:00:00Z`) : null;
};

const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;
const blank = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const optionalId = z
  .string()
  .optional()
  .transform((v) => (v ? Number(v) : null))
  .refine((v) => v === null || (Number.isInteger(v) && v > 0), "Choose from the list");
const ids = (fd: FormData, name: string) => [...new Set(fd.getAll(name).map(Number).filter((n) => Number.isInteger(n) && n > 0))];

/** "2026-12-05T10:30" from a datetime-local input, in the academy's zone. */
async function localMoment(value: FormDataEntryValue | null): Promise<Date | null> {
  const v = typeof value === "string" ? value.trim() : "";
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(v);
  if (!m || !isIsoDate(m[1])) return null;
  return zonedToUtc(m[1], m[2], await getSetting("timezone"));
}

/** Next follow-up from the quick picks ("tomorrow"…) or the custom date-time field. */
async function followUpFrom(fd: FormData): Promise<Date | null> {
  const pick = String(fd.get("followUpPick") ?? "");
  if (pick in QUICK_PICKS) return quickPickAt(pick as QuickPick, new Date(), await getSetting("timezone"));
  return localMoment(fd.get("nextFollowUpAt"));
}

async function loadLead(me: StaffWithRole, leadId: number) {
  return db.lead.findFirst({ where: { id: leadId, ...leadWhere(me) }, include: { stage: true } });
}

function refresh(leadId?: number) {
  revalidatePath("/admin/enquiries", "layout");
  if (leadId) revalidatePath(`/admin/enquiries/${leadId}`);
}

// ───────────── Quick add ─────────────

const QuickAddSchema = z.object({
  phone: z.string().trim().min(1, "Enter the phone number").refine((v) => normalisePhone(v) !== null, "Enter a valid phone number"),
  name: z.string().trim().min(1, "Enter the name").max(120),
  sourceId: z.coerce.number().int().positive("Choose the source"),
  courseId: optionalId,
  note: blank(2000),
});

/** Phone-first quick add (docs § 3 Manual). A phone that already has a lead opens that lead instead. */
export async function quickAddLead(_s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  const parsed = QuickAddSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const source = await db.leadSource.findUnique({ where: { id: d.sourceId } });
  if (!source) return { errors: { sourceId: ["Choose the source"] } };

  // counsellors keep what they add; others can pick an owner or leave it to the assignment rule
  const pickedOwner = Number(fd.get("ownerId")) || null;
  const ownerId = canAssign(me) ? (fd.get("ownerId") === "me" ? me.id : pickedOwner) : me.id;
  const scope = me.branches.map((b) => b.branchId);
  const type = leadType(fd.get("type"));

  const { leadId, result } = await captureLead({
    type,
    name: d.name,
    phone: d.phone,
    sourceId: source.id,
    courseIds: d.courseId && type === "ACADEMY" ? [d.courseId] : [],
    eventDate: type === "PARLOUR" ? dateField(fd.get("eventDate")) : null,
    eventType: type === "PARLOUR" ? String(fd.get("eventType") ?? "").trim().slice(0, 60) || null : null,
    message: d.note,
    ownerId,
    staffId: me.id,
    branchId: scope.length === 1 ? scope[0] : null,
    via: `${source.name} (added by ${me.name})`,
  });
  await audit({ staffId: me.id, action: result === "created" ? "lead.created" : "lead.returned", entity: "lead", entityId: leadId });
  refresh(leadId);
  redirect(`/admin/enquiries/${leadId}?added=${result}`);
}

// ───────────── Lead details ─────────────

const LeadSchema = z.object({
  name: z.string().trim().min(1, "Enter the name").max(120),
  phone: z.string().trim().min(1, "Enter the phone number"),
  altPhone: blank(30),
  email: z.string().trim().max(191).optional().transform((v) => v || null).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email"),
  city: blank(80),
  branchId: optionalId,
  sourceId: z.coerce.number().int().positive("Choose the source"),
  subSource: blank(120),
  referrerName: blank(120),
  preferredMode: z.enum(["", "OFFLINE", "ONLINE", "HYBRID"]).optional().transform((v) => v || null),
  preferredTiming: blank(40),
  budget: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Enter an amount"),
  startWhen: blank(60),
  temperature: z.enum(["", "HOT", "WARM", "COLD"]).optional().transform((v) => v || null),
  tags: z.string().trim().max(300).optional().transform((v) => [...new Set((v ?? "").split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 10)),
  // bridal and events
  eventType: blank(60),
  eventPlace: blank(200),
  peopleCount: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isInteger(v) && v > 0 && v < 10000), "Enter a number"),
  quoteAmount: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Enter an amount"),
  advanceAmount: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Enter an amount"),
});

export async function saveLead(leadId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  const lead = await loadLead(me, leadId);
  if (!lead) return { error: "Lead not found." };
  const parsed = LeadSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;

  const phone = normalisePhone(d.phone);
  if (!phone) return { errors: { phone: ["Enter a valid phone number"] } };
  const altPhone = d.altPhone ? normalisePhone(d.altPhone) : null;
  if (d.altPhone && !altPhone) return { errors: { altPhone: ["Enter a valid phone number, or leave blank"] } };
  if (phone !== lead.phone) {
    const other = await db.lead.findUnique({ where: { type_phone: { type: lead.type, phone } }, select: { id: true, name: true } });
    if (other) return { errors: { phone: [`This number belongs to ${other.name} (lead #${other.id}). Merge the two leads instead.`] } };
  }

  const nextFollowUpAt = isOpenStage(lead.stage) ? await localMoment(fd.get("nextFollowUpAt")) : lead.nextFollowUpAt;
  const problem = followUpProblem(lead.stage, nextFollowUpAt);
  if (problem) return { errors: { nextFollowUpAt: [problem] } };

  const courseIds = ids(fd, "courseIds");
  const data = {
    name: d.name,
    phone,
    altPhone,
    email: d.email,
    city: d.city,
    branchId: d.branchId,
    sourceId: d.sourceId,
    subSource: d.subSource,
    referrerName: d.referrerName,
    preferredMode: d.preferredMode,
    preferredTiming: d.preferredTiming,
    budget: d.budget,
    startWhen: d.startWhen,
    temperature: d.temperature,
    tags: d.tags,
    nextFollowUpAt,
    lastActivityAt: new Date(),
    ...(lead.type === "PARLOUR" && {
      eventDate: dateField(fd.get("eventDate")),
      eventType: d.eventType,
      eventPlace: d.eventPlace,
      peopleCount: d.peopleCount,
      quoteAmount: d.quoteAmount,
      advanceAmount: d.advanceAmount,
    }),
  };
  await db.lead.update({ where: { id: lead.id }, data: { ...data, courses: { deleteMany: {}, create: courseIds.map((courseId) => ({ courseId })) } } });
  refresh(lead.id);
  return { ok: "Lead saved." };
}

// ───────────── Stage ─────────────

/** Move a lead to another stage (lead page and board). Lost asks for a reason, visit stages for the time. */
export async function changeStage(leadId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  const lead = await loadLead(me, leadId);
  if (!lead) return { error: "Lead not found." };
  const stageId = Number(fd.get("stageId"));
  const to = await db.leadStage.findUnique({ where: { id: stageId } });
  if (!to || to.pipeline !== lead.type) return { error: "Choose a stage." };
  if (to.id === lead.stageId) return { ok: "No change." };

  const tz = await getSetting("timezone");
  const lostReason = String(fd.get("lostReason") ?? "").trim() || null;
  if (to.isLost && lostReason && !(await lostReasons()).includes(lostReason)) return { errors: { lostReason: ["Choose a reason from the list"] } };
  const retryRaw = String(fd.get("retryOn") ?? "").trim();
  const retryOn = to.isLost && isIsoDate(retryRaw) ? zonedToUtc(retryRaw, "10:00", tz) : null;
  const visitAt = to.asksVisit ? await localMoment(fd.get("visitAt")) : null;
  // a visit is also the next follow-up unless one is given
  const nextFollowUpAt = to.isLost ? retryOn : to.isWon ? null : ((await followUpFrom(fd)) ?? visitAt ?? (lead.nextFollowUpAt && !lead.stage.isLost ? lead.nextFollowUpAt : null));

  // academy leads are admitted only by an admission; bridal bookings are marked done by hand
  const problem = stageChangeProblem({ from: lead.stage, to, lostReason, visitAt, nextFollowUpAt, wonByHand: lead.type === "PARLOUR" });
  if (problem) return { error: problem };

  const now = new Date();
  const note = String(fd.get("note") ?? "").trim().slice(0, 2000) || null;
  await db.$transaction([
    db.lead.update({
      where: { id: lead.id },
      data: {
        stageId: to.id,
        stageChangedAt: now,
        lastActivityAt: now,
        nextFollowUpAt,
        ...(to.isLost ? { lostReason, lostNote: note?.slice(0, 300) ?? null } : { lostReason: null, lostNote: null }),
        ...(visitAt && { visitAt }),
        ...(!lead.firstContactedAt && { firstContactedAt: now }),
      },
    }),
    db.leadActivity.create({
      data: {
        leadId: lead.id,
        kind: to.asksVisit ? "VISIT" : "STAGE",
        staffId: me.id,
        body: note,
        meta: { from: lead.stage.name, to: to.name, ...(lostReason && { lostReason }), ...(visitAt && { visitAt: visitAt.toISOString() }), ...(retryOn && { retryOn: retryOn.toISOString() }) },
      },
    }),
  ]);
  refresh(lead.id);
  return { ok: `Moved to ${to.name}.` };
}

// ───────────── Calls, notes, tasks ─────────────

export async function logCall(leadId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  const lead = await loadLead(me, leadId);
  if (!lead) return { error: "Lead not found." };
  const outcome = String(fd.get("outcome") ?? "");
  if (!(outcome in CALL_OUTCOMES)) return { errors: { outcome: ["Choose how the call went"] } };
  const note = String(fd.get("note") ?? "").trim().slice(0, 2000) || null;
  const nextFollowUpAt = await followUpFrom(fd);
  const temperature = String(fd.get("temperature") ?? "");

  // optional stage change in the same step
  const stageId = Number(fd.get("stageId")) || lead.stageId;
  if (stageId !== lead.stageId) {
    const stageForm = new FormData();
    for (const k of ["lostReason", "retryOn", "visitAt", "followUpPick", "nextFollowUpAt"]) stageForm.set(k, String(fd.get(k) ?? ""));
    stageForm.set("stageId", String(stageId));
    const moved = await changeStage(lead.id, undefined, stageForm);
    if (!moved?.ok) return moved;
  } else {
    const problem = followUpProblem(lead.stage, nextFollowUpAt);
    if (problem) return { errors: { nextFollowUpAt: [problem] } };
  }

  const now = new Date();
  await db.$transaction([
    db.leadActivity.create({ data: { leadId: lead.id, kind: "CALL", outcome: outcome as keyof typeof CALL_OUTCOMES, body: note, staffId: me.id } }),
    db.lead.update({
      where: { id: lead.id },
      data: {
        lastActivityAt: now,
        ...(!lead.firstContactedAt && { firstContactedAt: now }),
        ...(stageId === lead.stageId && { nextFollowUpAt }),
        ...(temperature === "HOT" || temperature === "WARM" || temperature === "COLD" ? { temperature } : {}),
      },
    }),
  ]);
  if (outcome !== "CONNECTED") after(() => afterCallLogged(lead.id, me.name));
  refresh(lead.id);
  return { ok: `Call logged: ${CALL_OUTCOMES[outcome as keyof typeof CALL_OUTCOMES]}.` };
}

export async function addNote(leadId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  const lead = await loadLead(me, leadId);
  if (!lead) return { error: "Lead not found." };
  const body = String(fd.get("body") ?? "").trim();
  if (!body) return { errors: { body: ["Write the note"] } };
  await db.$transaction([
    db.leadActivity.create({ data: { leadId: lead.id, kind: "NOTE", body: body.slice(0, 5000), staffId: me.id } }),
    db.lead.update({ where: { id: lead.id }, data: { lastActivityAt: new Date() } }),
  ]);
  refresh(lead.id);
  return { ok: "Note added." };
}

export async function addTask(leadId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  const lead = await loadLead(me, leadId);
  if (!lead) return { error: "Lead not found." };
  const title = String(fd.get("title") ?? "").trim();
  if (!title) return { errors: { title: ["What needs doing?"] } };
  const dueAt = await localMoment(fd.get("dueAt"));
  if (!dueAt) return { errors: { dueAt: ["Choose when"] } };
  const assignedToId = canAssign(me) ? Number(fd.get("assignedToId")) || lead.ownerId || me.id : me.id;
  await db.leadTask.create({ data: { leadId: lead.id, title: title.slice(0, 191), dueAt, assignedToId, createdById: me.id } });
  if (assignedToId !== me.id) await notify(assignedToId, { title: `Task: ${title}`, body: `For ${lead.name}`, url: `/admin/enquiries/${lead.id}` });
  refresh(lead.id);
  return { ok: "Task added." };
}

export async function toggleTask(taskId: number): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  const task = await db.leadTask.findFirst({ where: { id: taskId, lead: leadWhere(me) } });
  if (!task) return { error: "Task not found." };
  const done = !task.doneAt;
  await db.$transaction([
    db.leadTask.update({ where: { id: task.id }, data: { doneAt: done ? new Date() : null } }),
    ...(done ? [db.leadActivity.create({ data: { leadId: task.leadId, kind: "TASK" as const, body: `Done: ${task.title}`, staffId: me.id } })] : []),
    db.lead.update({ where: { id: task.leadId }, data: { lastActivityAt: new Date() } }),
  ]);
  refresh(task.leadId);
  return { ok: done ? "Task done." : "Task reopened." };
}

// ───────────── Assignment ─────────────

/** Give one or many leads to a staff member (bulk from the list, or from the lead page). */
export async function assignLeads(_s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  if (!canAssign(me)) return { error: "Your role keeps its own leads and can't reassign them." };
  const leadIds = ids(fd, "leadIds");
  if (!leadIds.length) return { error: "Select some leads first." };
  const raw = String(fd.get("ownerId") ?? "");
  const ownerId = raw === "" ? null : Number(raw);
  if (ownerId !== null && !(await assignableStaff()).some((s) => s.id === ownerId)) return { error: "Choose someone who works on enquiries." };

  const leads = await db.lead.findMany({ where: { id: { in: leadIds }, ...leadWhere(me) }, select: { id: true, name: true, ownerId: true } });
  const owner = ownerId ? await db.staff.findUnique({ where: { id: ownerId }, select: { name: true } }) : null;
  const changing = leads.filter((l) => l.ownerId !== ownerId);
  await db.$transaction([
    db.lead.updateMany({ where: { id: { in: changing.map((l) => l.id) } }, data: { ownerId } }),
    db.leadActivity.createMany({ data: changing.map((l) => ({ leadId: l.id, kind: "SYSTEM" as const, staffId: me.id, body: owner ? `Assigned to ${owner.name}.` : "Unassigned." })) }),
  ]);
  if (ownerId && ownerId !== me.id && changing.length) {
    await notify(ownerId, {
      title: changing.length === 1 ? `Lead assigned to you: ${changing[0].name}` : `${changing.length} leads assigned to you`,
      url: changing.length === 1 ? `/admin/enquiries/${changing[0].id}` : "/admin/enquiries?owner=me",
    });
  }
  await audit({ staffId: me.id, action: "lead.assigned", entity: "lead", entityId: changing.length === 1 ? changing[0].id : null, changes: { leadIds: changing.map((l) => l.id), ownerId } });
  refresh();
  return { ok: changing.length ? `${changing.length} lead${changing.length === 1 ? "" : "s"} ${owner ? `given to ${owner.name}` : "unassigned"}.` : "Nothing to change." };
}

/** Counsellor away until a date: round robin skips them (docs § 5 "Leave days skip a counsellor"). */
export async function setCounsellorAway(staffId: number, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  if (staffId !== me.id && !canAssign(me)) return { error: "You can only change your own." };
  const until = String(fd.get("until") ?? "").trim();
  if (until && !isIsoDate(until)) return { errors: { until: ["Choose a date"] } };
  // away until the end of that day
  const leadsPausedUntil = until ? zonedToUtc(until, "23:59", await getSetting("timezone")) : null;
  await db.staff.update({ where: { id: staffId }, data: { leadsPausedUntil } });
  refresh();
  return { ok: until ? "Marked away. New leads skip them until then." : "Back on the round robin." };
}

// ───────────── Delete and merge ─────────────

export async function deleteLead(leadId: number): Promise<FormState> {
  const me = await requireStaff("enquiries.delete");
  const lead = await loadLead(me, leadId);
  if (!lead) return { error: "Lead not found." };
  if (lead.studentId || (lead.stage.isWon && lead.type === "ACADEMY")) return { error: "Admitted leads are kept with the student's record." };
  await db.lead.delete({ where: { id: lead.id } });
  await audit({ staffId: me.id, action: "lead.deleted", entity: "lead", entityId: lead.id, changes: { name: lead.name, phone: lead.phone } });
  refresh();
  redirect("/admin/enquiries");
}

/** Merge a duplicate into this lead: its courses, timeline and tasks move over, blank fields are filled, the duplicate is deleted. */
export async function mergeLead(keepId: number, dropId: number): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  if (keepId === dropId) return { error: "Choose another lead." };
  const [keep, drop] = await Promise.all([loadLead(me, keepId), db.lead.findFirst({ where: { id: dropId, ...leadWhere(me) }, include: { stage: true, courses: true } })]);
  if (!keep || !drop) return { error: "Lead not found." };
  if (keep.type !== drop.type) return { error: "One is a course enquiry and the other a bridal enquiry; they stay separate." };
  if (drop.stage.isWon || drop.studentId) return { error: "The other lead is admitted; merge it the other way round." };

  const fill = <K extends "email" | "city" | "altPhone" | "branchId" | "preferredTiming" | "startWhen" | "referrerName" | "subSource">(k: K) =>
    keep[k] == null && drop[k] != null ? { [k]: drop[k] } : {};
  const altPhone = !keep.altPhone && drop.phone && drop.phone !== keep.phone ? { altPhone: drop.phone } : fill("altPhone");
  await db.$transaction([
    db.leadActivity.updateMany({ where: { leadId: drop.id }, data: { leadId: keep.id } }),
    db.leadTask.updateMany({ where: { leadId: drop.id }, data: { leadId: keep.id } }),
    db.leadCourse.createMany({ data: drop.courses.map((c) => ({ leadId: keep.id, courseId: c.courseId })), skipDuplicates: true }),
    db.lead.delete({ where: { id: drop.id } }),
    db.lead.update({
      where: { id: keep.id },
      data: {
        ...fill("email"), ...fill("city"), ...fill("branchId"), ...fill("preferredTiming"), ...fill("startWhen"), ...fill("referrerName"), ...fill("subSource"),
        ...altPhone,
        tags: [...new Set([...keep.tags, ...drop.tags])],
        lastActivityAt: new Date(),
        activities: { create: { kind: "SYSTEM", staffId: me.id, body: `Merged with ${drop.name} (${drop.phone ?? "no phone"}, lead #${drop.id}).` } },
      },
    }),
  ]);
  await audit({ staffId: me.id, action: "lead.merged", entity: "lead", entityId: keep.id, changes: { merged: drop.id } });
  refresh(keep.id);
  return { ok: "Leads merged." };
}

// ───────────── Posters ─────────────

const PosterSchema = z.object({
  name: z.string().trim().min(1, "Name the poster").max(120),
  headline: blank(120),
  sourceId: z.coerce.number().int().positive("Choose the source"),
  subSource: blank(120),
  courseId: optionalId,
  branchId: optionalId,
  slug: z.string().trim().max(60).optional(),
});

export async function savePoster(posterId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("enquiries.edit");
  if (!canAssign(me)) return { error: "Ask a manager to set up posters." };
  const parsed = PosterSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const slug = slugify(d.slug || d.name).slice(0, 50) || "poster";
  const clash = await db.enquiryPoster.findFirst({ where: { slug, ...(posterId && { id: { not: posterId } }) }, select: { id: true } });
  if (clash) return { errors: { slug: ["Another poster uses this link. Change the link word."] } };
  const data = { name: d.name, headline: d.headline, sourceId: d.sourceId, subSource: d.subSource ?? d.name, courseId: d.courseId, branchId: d.branchId, slug, isActive: fd.get("isActive") === "on" };
  if (posterId) await db.enquiryPoster.update({ where: { id: posterId }, data });
  else await db.enquiryPoster.create({ data });
  await audit({ staffId: me.id, action: posterId ? "poster.updated" : "poster.created", entity: "poster", entityId: posterId, changes: { name: d.name, slug } });
  refresh();
  return { ok: posterId ? "Poster saved." : `Poster created. Its link is /e/${slug}.` };
}

export async function deletePoster(posterId: number): Promise<FormState> {
  const me = await requireStaff("enquiries.delete");
  const poster = await db.enquiryPoster.findUnique({ where: { id: posterId }, include: { _count: { select: { leads: true } } } });
  if (!poster) return { error: "Poster not found." };
  if (poster._count.leads) return { error: "Leads came from this poster, so it's kept for the report. Switch it off instead." };
  await db.enquiryPoster.delete({ where: { id: posterId } });
  await audit({ staffId: me.id, action: "poster.deleted", entity: "poster", entityId: posterId, changes: { name: poster.name } });
  refresh();
  return { ok: "Poster deleted." };
}

// ───────────── Settings: sources and stages ─────────────

export async function saveSource(sourceId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("settings.edit");
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const kind = String(fd.get("kind") ?? "OTHER");
  if (!name) return { errors: { name: ["Name the source"] } };
  if (!(kind in SOURCE_KINDS)) return { errors: { kind: ["Choose the kind"] } };
  const data = { name, kind: kind as keyof typeof SOURCE_KINDS, isActive: fd.get("isActive") === "on", sortOrder: Number(fd.get("sortOrder")) || 0 };
  try {
    if (sourceId) await db.leadSource.update({ where: { id: sourceId }, data });
    else await db.leadSource.create({ data });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { errors: { name: ["There is already a source with this name"] } };
    throw e;
  }
  await audit({ staffId: me.id, action: "lead_source.saved", entity: "lead_source", entityId: sourceId, changes: data });
  revalidatePath("/admin/settings/enquiries/pipeline");
  return { ok: "Source saved." };
}

export async function deleteSource(sourceId: number): Promise<FormState> {
  await requireStaff("settings.edit");
  const used = await db.leadSource.findUnique({ where: { id: sourceId }, select: { _count: { select: { leads: true, posters: true } } } });
  if (!used) return { error: "Source not found." };
  if (used._count.leads || used._count.posters) return { error: "Leads or posters use this source. Switch it off instead." };
  await db.leadSource.delete({ where: { id: sourceId } });
  revalidatePath("/admin/settings/enquiries/pipeline");
  return { ok: "Source deleted." };
}

export async function saveStage(stageId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("settings.edit");
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  const color = String(fd.get("color") ?? "gray");
  if (!name) return { errors: { name: ["Name the stage"] } };
  if (!(STAGE_TONES as string[]).includes(color)) return { errors: { color: ["Choose a colour"] } };
  const data = { name, color, sortOrder: Number(fd.get("sortOrder")) || 0, asksVisit: fd.get("asksVisit") === "on" };
  if (stageId) await db.leadStage.update({ where: { id: stageId }, data });
  else {
    // new stages go before the won and lost stages of their pipeline unless given a place
    const pipeline = leadType(fd.get("pipeline"));
    const { stages } = await getStages(pipeline);
    const before = stages.find((s) => s.isWon || s.isLost);
    await db.leadStage.create({ data: { ...data, pipeline, sortOrder: data.sortOrder || (before ? before.sortOrder - 1 : stages.length + 1) } });
  }
  await audit({ staffId: me.id, action: "lead_stage.saved", entity: "lead_stage", entityId: stageId, changes: data });
  revalidatePath("/admin/settings/enquiries/pipeline");
  revalidatePath("/admin/enquiries", "layout");
  return { ok: "Stage saved." };
}

export async function deleteStage(stageId: number): Promise<FormState> {
  await requireStaff("settings.edit");
  const stage = await db.leadStage.findUnique({ where: { id: stageId }, include: { _count: { select: { leads: true } } } });
  if (!stage) return { error: "Stage not found." };
  if (stage.isWon || stage.isLost) return { error: `The won and lost stages are needed by the system (${PIPELINES[stage.pipeline].short}). Rename them instead.` };
  if (stage._count.leads) return { error: `${stage._count.leads} leads are in this stage. Move them first.` };
  const { open } = await getStages(stage.pipeline);
  if (open.length <= 1) return { error: "Keep at least one open stage." };
  await db.leadStage.delete({ where: { id: stageId } });
  revalidatePath("/admin/settings/enquiries/pipeline");
  return { ok: "Stage deleted." };
}
