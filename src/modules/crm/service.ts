import "server-only";
import { db } from "@/lib/db";
import { getSetting, getSettings } from "@/modules/settings/service";
import { branchScope, type StaffWithRole } from "@/modules/team/access";
import { Prisma, type LeadSourceKind, type LeadType } from "@/generated/prisma/client";
import { SOURCE_KINDS } from "./labels";
import { normalisePhone, parseLines, pickRoundRobin, planReturn } from "./rules";

/** Which leads this staff member may see: their branches (plus leads with no branch), and only their own if the role says so. */
export function leadWhere(staff: StaffWithRole): Prisma.LeadWhereInput {
  const branches = branchScope(staff);
  return {
    ...(branches && { OR: [{ branchId: null }, { branchId: { in: branches } }] }),
    ...(staff.role.ownRecordsOnly && { ownerId: staff.id }),
  };
}

/** May this staff member give leads to other people? Counsellor-type roles only see and keep their own. */
export const canAssign = (staff: StaffWithRole) => !staff.role.ownRecordsOnly;

/** One pipeline's stages in board order, with its first open, won and lost stage. */
export async function getStages(pipeline: LeadType = "ACADEMY") {
  const stages = await db.leadStage.findMany({ where: { pipeline }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  const open = stages.filter((s) => !s.isWon && !s.isLost);
  return { stages, first: open[0] ?? stages[0], won: stages.find((s) => s.isWon), lost: stages.find((s) => s.isLost), open };
}

export async function lostReasons(): Promise<string[]> {
  return parseLines(await getSetting("enquiry_lost_reasons"));
}

/** The active source for an automatic capture (website, poster…), made on first use if the academy deleted it. */
export async function sourceForKind(kind: LeadSourceKind) {
  const found = await db.leadSource.findFirst({ where: { kind, isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  if (found) return found;
  const name = SOURCE_KINDS[kind];
  return db.leadSource.upsert({ where: { name }, update: { isActive: true }, create: { name, kind, sortOrder: 99 } });
}

/**
 * Counsellors: active staff whose role edits enquiries and sees only its own records
 * (the built-in Counsellor role). With a branch, only those who work at it.
 */
export async function counsellors(branchId?: number | null) {
  const staff = await db.staff.findMany({
    where: { isActive: true, role: { isOwner: false, ownRecordsOnly: true }, ...(branchId && { branches: { some: { branchId } } }) },
    select: { id: true, name: true, isActive: true, leadsPausedUntil: true, role: { select: { permissions: true } } },
    orderBy: { id: "asc" },
  });
  return staff.filter((s) => Array.isArray(s.role.permissions) && (s.role.permissions as string[]).includes("enquiries.edit"));
}

/** Staff a lead can be given to: everyone active who can edit enquiries. */
export async function assignableStaff() {
  const staff = await db.staff.findMany({
    where: { isActive: true },
    select: { id: true, name: true, role: { select: { isOwner: true, permissions: true, name: true } } },
    orderBy: { name: "asc" },
  });
  return staff
    .filter((s) => s.role.isOwner || (Array.isArray(s.role.permissions) && (s.role.permissions as string[]).includes("enquiries.edit")))
    .map((s) => ({ id: s.id, name: s.name, role: s.role.name }));
}

/** Who gets a new lead under Settings → Enquiries → assignment. Null = nobody (manual). */
export async function autoAssignee(branchId: number | null): Promise<number | null> {
  const rule = await getSetting("enquiry_assignment");
  if (rule === "manual") return null;
  const byBranch = rule === "branch" && branchId;
  const list = await counsellors(byBranch ? branchId : null);
  const key = byBranch ? `crm:round_robin:${branchId}` : "crm:round_robin";
  // the counter row is locked inside the transaction, so two enquiries at once don't both go to the same person
  return db.$transaction(async (tx) => {
    await tx.counter.upsert({ where: { key }, update: {}, create: { key, value: 0 } });
    const [row] = await tx.$queryRaw<{ value: number }[]>`SELECT value FROM counters WHERE key = ${key} FOR UPDATE`;
    const next = pickRoundRobin(list, row?.value || null, new Date());
    if (next) await tx.counter.update({ where: { key }, data: { value: next } });
    return next;
  });
}

export async function notify(staffId: number | null | undefined, n: { title: string; body?: string; url?: string; icon?: string }) {
  if (!staffId) return;
  await db.staffNotification.create({ data: { staffId, title: n.title.slice(0, 191), body: n.body?.slice(0, 500), url: n.url, icon: n.icon ?? "enquiry" } }).catch(() => {});
}

export type CaptureInput = {
  type?: LeadType;
  name: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  courseIds?: number[];
  branchId?: number | null;
  preferredTiming?: string | null;
  message?: string | null;
  sourceId: number;
  subSource?: string | null;
  posterId?: number | null;
  utm?: Record<string, string> | null;
  landingPage?: string | null;
  referrerName?: string | null;
  /** the public form confirmed the phone with a one-time code */
  phoneVerified?: boolean;
  /** bridal and event enquiries */
  eventDate?: Date | null;
  eventType?: string | null;
  eventPlace?: string | null;
  /** set by quick add: the owner (null = by the assignment rule) */
  ownerId?: number | null;
  /** the staff member adding it by hand */
  staffId?: number | null;
  /** "Website form", "QR poster: College fest", "Quick add" */
  via: string;
};

export type CaptureResult = { leadId: number; result: "created" | "joined" | "reopened" | "admitted" };

/**
 * Every enquiry comes in here: website form, poster form, quick add (and later WhatsApp, Instagram,
 * lead ads). A phone that already has a lead joins it (docs § 2 Duplicate check); otherwise a lead is
 * made at the first stage, given to a counsellor and due for a call now.
 */
export async function captureLead(input: CaptureInput, attempt = 0): Promise<CaptureResult> {
  const phone = normalisePhone(input.phone);
  if (!phone) throw new Error("Invalid phone number");
  const type = input.type ?? "ACADEMY";
  const now = new Date();
  const { first } = await getStages(type);
  if (!first) throw new Error("No lead stages. Add them in Settings → Enquiries.");
  const courseIds = [...new Set(input.courseIds ?? [])];

  const existing = await db.lead.findUnique({
    where: { type_phone: { type, phone } },
    include: { stage: true, courses: { select: { courseId: true } } },
  });

  if (existing) {
    const plan = planReturn({ ...existing, courseIds: existing.courses.map((c) => c.courseId) }, { ...input, phone, courseIds }, first.id, now);
    const what = plan.result === "reopened" ? "Enquired again and reopened" : plan.result === "admitted" ? "Enquired again (already admitted)" : "Enquired again";
    const extra = {
      ...(input.phoneVerified && !existing.phoneVerifiedAt && { phoneVerifiedAt: now }),
      ...(!existing.eventDate && input.eventDate && { eventDate: input.eventDate }),
      ...(!existing.eventType && input.eventType && { eventType: input.eventType }),
      ...(!existing.eventPlace && input.eventPlace && { eventPlace: input.eventPlace }),
    };
    await db.$transaction([
      db.lead.update({ where: { id: existing.id }, data: { ...plan.data, ...extra } }),
      db.leadCourse.createMany({ data: plan.addCourseIds.map((courseId) => ({ leadId: existing.id, courseId })), skipDuplicates: true }),
      db.leadActivity.create({
        data: { leadId: existing.id, kind: "SYSTEM", body: [`${what} via ${input.via}.`, input.message?.trim()].filter(Boolean).join("\n"), staffId: input.staffId ?? null, meta: { returned: true } },
      }),
    ]);
    if (existing.ownerId && existing.ownerId !== input.staffId) {
      await notify(existing.ownerId, { title: `${existing.name} enquired again`, body: `${what} via ${input.via}.`, url: `/admin/enquiries/${existing.id}` });
    }
    return { leadId: existing.id, result: plan.result };
  }

  const ownerId = input.ownerId !== undefined && input.ownerId !== null ? input.ownerId : await autoAssignee(input.branchId ?? null);
  try {
    const lead = await db.lead.create({
      data: {
        type,
        name: input.name.trim().slice(0, 120),
        phone,
        email: input.email || null,
        city: input.city || null,
        branchId: input.branchId ?? null,
        preferredTiming: input.preferredTiming || null,
        message: input.message?.trim() || null,
        sourceId: input.sourceId,
        subSource: input.subSource || null,
        posterId: input.posterId ?? null,
        utm: input.utm && Object.keys(input.utm).length ? input.utm : undefined,
        landingPage: input.landingPage || null,
        referrerName: input.referrerName || null,
        phoneVerifiedAt: input.phoneVerified ? now : null,
        eventDate: input.eventDate ?? null,
        eventType: input.eventType || null,
        eventPlace: input.eventPlace || null,
        stageId: first.id,
        ownerId,
        nextFollowUpAt: now,
        createdById: input.staffId ?? null,
        courses: { create: courseIds.map((courseId) => ({ courseId })) },
        activities: {
          create: [
            { kind: "SYSTEM", body: `New enquiry via ${input.via}.`, staffId: input.staffId ?? null },
            ...(input.message?.trim() ? [{ kind: "MESSAGE" as const, body: input.message.trim() }] : []),
          ],
        },
      },
    });
    if (ownerId && ownerId !== input.staffId) {
      const settings = await getSettings();
      await notify(ownerId, { title: `New enquiry: ${lead.name}`, body: `Via ${input.via}. Call within ${settings.enquiry_response_minutes || 30} minutes.`, url: `/admin/enquiries/${lead.id}` });
    }
    return { leadId: lead.id, result: "created" };
  } catch (e) {
    // the same phone arrived twice at once: the second one joins the first
    if (attempt === 0 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return captureLead(input, 1);
    throw e;
  }
}

/** Record that someone worked on the lead (resets the stale timer). */
export function touchLead(leadId: number, extra: Prisma.LeadUpdateInput = {}) {
  return db.lead.update({ where: { id: leadId }, data: { lastActivityAt: new Date(), ...extra } });
}
