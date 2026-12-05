"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { deleteUpload, IMAGE_TYPES, isFile, saveUpload, UploadError } from "@/lib/storage";
import { isIsoDate, isTime, zonedToUtc } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { getSettings } from "@/modules/settings/service";
import { normalisePhone } from "@/modules/crm/rules";
import { getStages } from "@/modules/crm/service";
import { parlourStylists } from "./service";
import { billTotals, LINE_KINDS, overlaps, PAY_MODES, PLAN_KINDS, validUntil, voucherCode, type BillLine } from "./rules";

const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;

/** Finds the client by phone, or adds them. */
async function clientFor(phoneText: string, nameText: string): Promise<{ id: number } | { error: Record<string, string[]> }> {
  const phone = normalisePhone(phoneText);
  if (!phone) return { error: { phone: ["Enter a 10-digit mobile number"] } };
  const found = await db.client.findUnique({ where: { phone }, select: { id: true } });
  if (found) return found;
  const name = nameText.trim().slice(0, 120);
  if (name.length < 2) return { error: { name: ["New client: enter their name"] } };
  return db.client.create({ data: { phone, name }, select: { id: true } });
}

/** The photo field ("image"): a new file → its URL, "remove" ticked → null, untouched → undefined. */
async function imageFrom(fd: FormData, folder: string): Promise<string | null | undefined | { error: string }> {
  const file = fd.get("image");
  if (isFile(file)) {
    try {
      return await saveUpload(file, folder, { types: IMAGE_TYPES, maxMb: 5 });
    } catch (e) {
      if (e instanceof UploadError) return { error: e.message };
      throw e;
    }
  }
  return fd.get("removeImage") === "on" ? null : undefined;
}

// ───────────── Services ─────────────

const ServiceSchema = z
  .object({
    name: z.string().trim().min(2, "Name the service").max(120),
    price: z.coerce.number().min(0, "Enter the regular price").max(1_000_000),
    /** blank = no offer */
    offerPrice: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().min(0).max(1_000_000).nullable()),
    durationMin: z.coerce.number().int().min(5, "At least 5 minutes").max(600),
  })
  .refine((s) => s.offerPrice === null || s.offerPrice < s.price, { path: ["offerPrice"], message: "Offer price must be below the regular price" });

export async function saveService(serviceId: number | null, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("parlour.edit");
  const parsed = ServiceSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const image = await imageFrom(fd, "services");
  if (image && typeof image === "object") return { errors: { image: [image.error] } };
  const old = serviceId ? await db.parlourService.findUnique({ where: { id: serviceId }, select: { image: true } }) : null;
  const data = { ...parsed.data, ...(image !== undefined && { image }) };
  const s = serviceId ? await db.parlourService.update({ where: { id: serviceId }, data }) : await db.parlourService.create({ data });
  if (image !== undefined && old?.image && old.image !== image) await deleteUpload(old.image);
  await audit({ staffId: me.id, action: serviceId ? "parlour.service_updated" : "parlour.service_created", entity: "parlour_service", entityId: s.id, changes: { ...parsed.data, ...(image !== undefined && { image: image ? "changed" : "removed" }) } });
  revalidatePath("/admin/parlour", "layout");
  revalidatePath("/services");
  return { ok: serviceId ? "Service saved." : "Service added." };
}

export async function toggleService(serviceId: number): Promise<FormState> {
  await requireStaff("parlour.edit");
  const s = await db.parlourService.findUnique({ where: { id: serviceId } });
  if (!s) return { error: "Not found." };
  await db.parlourService.update({ where: { id: s.id }, data: { isActive: !s.isActive } });
  revalidatePath("/admin/parlour", "layout");
  revalidatePath("/services");
  return { ok: s.isActive ? "Service switched off." : "Service switched on." };
}

// ───────────── Appointments ─────────────

export async function bookAppointment(_s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("parlour.edit");
  const date = String(fd.get("date") ?? "");
  const time = String(fd.get("time") ?? "");
  if (!isIsoDate(date)) return { errors: { date: ["Pick a date"] } };
  if (!isTime(time)) return { errors: { time: ["Pick a time"] } };
  const service = await db.parlourService.findFirst({ where: { id: Number(fd.get("serviceId")), isActive: true } });
  if (!service) return { errors: { serviceId: ["Pick a service"] } };
  const stylistId = Number(fd.get("stylistId")) || null;
  if (stylistId && !(await parlourStylists()).some((s) => s.id === stylistId)) return { errors: { stylistId: ["Pick a staff member"] } };

  const { timezone } = await getSettings();
  const startsAt = zonedToUtc(date, time, timezone);
  const endsAt = new Date(startsAt.getTime() + service.durationMin * 60_000);
  if (stylistId) {
    const sameDay = await db.parlourAppointment.findMany({
      where: { stylistId, status: "BOOKED", startsAt: { lt: endsAt }, endsAt: { gt: new Date(startsAt.getTime() - 86_400_000) } },
      select: { startsAt: true, endsAt: true },
    });
    if (sameDay.some((a) => overlaps(startsAt, endsAt, a.startsAt, a.endsAt))) return { errors: { time: ["This staff member already has a booking at this time"] } };
  }

  const client = await clientFor(String(fd.get("phone") ?? ""), String(fd.get("name") ?? ""));
  if ("error" in client) return { errors: client.error };
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 500) || null;
  const a = await db.parlourAppointment.create({ data: { clientId: client.id, serviceId: service.id, stylistId, startsAt, endsAt, notes } });
  await audit({ staffId: me.id, action: "parlour.appointment_booked", entity: "parlour_appointment", entityId: a.id, clientId: client.id });
  revalidatePath("/admin/parlour");

  // booked from an enquiry: mark it won, as an admission does for academy enquiries
  const leadId = Number(fd.get("leadId")) || null;
  if (leadId) {
    const lead = await db.lead.findFirst({ where: { id: leadId, type: "PARLOUR" }, include: { stage: true } });
    const { won } = await getStages("PARLOUR");
    if (lead) {
      const now = new Date();
      await db.lead.update({
        where: { id: lead.id },
        data: {
          lastActivityAt: now,
          ...(won && !lead.stage.isWon && { stageId: won.id, stageChangedAt: now, nextFollowUpAt: null, lostReason: null, lostNote: null }),
          ...(!lead.firstContactedAt && { firstContactedAt: now }),
          activities: { create: { kind: "STAGE", staffId: me.id, body: `Appointment booked: ${service.name} on ${date} at ${time}.`, meta: { from: lead.stage.name, to: won?.name ?? lead.stage.name, appointmentId: a.id } } },
        },
      });
      revalidatePath(`/admin/enquiries/${lead.id}`);
    }
    redirect(`/admin/parlour?date=${date}`);
  }
  return { ok: "Appointment booked." };
}

export async function setAppointmentStatus(appointmentId: number, status: "CANCELLED" | "NO_SHOW"): Promise<FormState> {
  const me = await requireStaff("parlour.edit");
  const a = await db.parlourAppointment.findUnique({ where: { id: appointmentId } });
  if (!a || a.status !== "BOOKED") return { error: "Only a booked appointment can be changed." };
  await db.parlourAppointment.update({ where: { id: a.id }, data: { status } });
  await audit({ staffId: me.id, action: status === "CANCELLED" ? "parlour.appointment_cancelled" : "parlour.appointment_no_show", entity: "parlour_appointment", entityId: a.id, clientId: a.clientId });
  revalidatePath("/admin/parlour");
  return { ok: "Saved." };
}


// ───────────── Packages and memberships ─────────────

const PlanSchema = z.object({
  name: z.string().trim().min(2, "Name it").max(120),
  price: z.coerce.number().min(1, "Enter the price").max(1_000_000),
  validDays: z.coerce.number().int().min(1, "At least 1 day").max(3650),
});

export async function savePlan(planId: number | null, kind: keyof typeof PLAN_KINDS, _s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("parlour.edit");
  const parsed = PlanSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  let extra: { serviceId: number; sessions: number } | { discountPercent: number };
  if (kind === "PACKAGE") {
    const service = await db.parlourService.findUnique({ where: { id: Number(fd.get("serviceId")) || 0 }, select: { id: true } });
    if (!service) return { errors: { serviceId: ["Pick the service"] } };
    const sessions = Math.round(Number(fd.get("sessions")));
    if (!(sessions >= 2 && sessions <= 100)) return { errors: { sessions: ["2 to 100 sessions"] } };
    extra = { serviceId: service.id, sessions };
  } else {
    const discountPercent = Math.round(Number(fd.get("discountPercent")));
    if (!(discountPercent >= 1 && discountPercent <= 90)) return { errors: { discountPercent: ["1 to 90%"] } };
    extra = { discountPercent };
  }
  const image = await imageFrom(fd, "packages");
  if (image && typeof image === "object") return { errors: { image: [image.error] } };
  const old = planId ? await db.parlourPlan.findUnique({ where: { id: planId }, select: { image: true } }) : null;
  const data = { ...parsed.data, ...extra, ...(image !== undefined && { image }) };
  const p = planId ? await db.parlourPlan.update({ where: { id: planId }, data }) : await db.parlourPlan.create({ data: { ...data, kind } });
  if (image !== undefined && old?.image && old.image !== image) await deleteUpload(old.image);
  await audit({ staffId: me.id, action: planId ? "parlour.plan_updated" : "parlour.plan_created", entity: "parlour_plan", entityId: p.id, changes: { ...parsed.data, ...extra, ...(image !== undefined && { image: image ? "changed" : "removed" }) } });
  revalidatePath("/admin/parlour", "layout");
  revalidatePath("/services");
  return { ok: planId ? "Saved." : `${PLAN_KINDS[kind]} added.` };
}

export async function togglePlan(planId: number): Promise<FormState> {
  await requireStaff("parlour.edit");
  const p = await db.parlourPlan.findUnique({ where: { id: planId } });
  if (!p) return { error: "Not found." };
  await db.parlourPlan.update({ where: { id: p.id }, data: { isActive: !p.isActive } });
  revalidatePath("/admin/parlour", "layout");
  revalidatePath("/services");
  return { ok: p.isActive ? "Stopped selling it. Clients who bought it keep it." : "On sale again." };
}

// ───────────── Bills ─────────────

export type ClientExtras = {
  name: string;
  membership: { name: string; percent: number; endsAt: string } | null;
  packages: { id: number; name: string; serviceId: number; left: number; endsAt: string }[];
};

/** The client's active membership (the best one) and packages with sessions left. */
async function extrasFor(clientId: number): Promise<Omit<ClientExtras, "name">> {
  const plans = await db.clientPlan.findMany({ where: { clientId, endsAt: { gt: new Date() } }, orderBy: { endsAt: "asc" } });
  const best = plans.filter((p) => p.kind === "MEMBERSHIP").sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0))[0];
  return {
    membership: best ? { name: best.name, percent: best.discountPercent ?? 0, endsAt: best.endsAt.toISOString() } : null,
    packages: plans
      .filter((p) => p.kind === "PACKAGE" && p.serviceId && (p.sessions ?? 0) > p.sessionsUsed)
      .map((p) => ({ id: p.id, name: p.name, serviceId: p.serviceId!, left: (p.sessions ?? 0) - p.sessionsUsed, endsAt: p.endsAt.toISOString() })),
  };
}

/** The bill screen looks the client up as soon as the phone number is typed. */
export async function lookupClient(phoneText: string): Promise<ClientExtras | null> {
  await requireStaff("parlour.edit");
  const phone = normalisePhone(phoneText);
  const client = phone ? await db.client.findUnique({ where: { phone }, select: { id: true, name: true } }) : null;
  return client ? { name: client.name, ...(await extrasFor(client.id)) } : null;
}

export async function clientExtras(clientId: number): Promise<Omit<ClientExtras, "name">> {
  await requireStaff("parlour.view");
  return extrasFor(clientId);
}

/** A gift voucher's balance, or why it can't be used. */
export async function checkVoucher(codeText: string): Promise<{ code: string; balance: number } | { error: string }> {
  await requireStaff("parlour.edit");
  const code = codeText.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const v = code ? await db.parlourVoucher.findUnique({ where: { code } }) : null;
  if (!v) return { error: "No voucher with this code." };
  if (v.expiresAt <= new Date()) return { error: "This voucher has expired." };
  if (toNumber(v.balance) <= 0) return { error: "This voucher is used up." };
  return { code: v.code, balance: toNumber(v.balance) };
}

const LineSchema = z
  .array(z.object({ name: z.string().trim().min(1).max(120), price: z.number().min(0).max(1_000_000), qty: z.number().int().min(1).max(99), kind: z.enum(LINE_KINDS).default("SERVICE"), ref: z.number().int().optional() }))
  .min(1)
  .max(50);

class BillError extends Error {}

export async function createBill(_s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("parlour.edit");
  let lines: BillLine[];
  try {
    const parsed = LineSchema.safeParse(JSON.parse(String(fd.get("lines") ?? "[]")));
    if (!parsed.success) return { error: "Add at least one service." };
    lines = parsed.data;
  } catch {
    return { error: "Add at least one service." };
  }
  const mode = String(fd.get("mode") ?? "");
  if (!(mode in PAY_MODES)) return { error: "Pick how the client paid." };

  const appointmentId = Number(fd.get("appointmentId")) || null;
  let clientId: number;
  if (appointmentId) {
    const a = await db.parlourAppointment.findUnique({ where: { id: appointmentId }, include: { bill: { select: { id: true } } } });
    if (!a || a.status !== "BOOKED" || a.bill) return { error: "This appointment is already billed or closed." };
    clientId = a.clientId;
  } else {
    const c = await clientFor(String(fd.get("phone") ?? ""), String(fd.get("name") ?? ""));
    if ("error" in c) return { error: Object.values(c.error)[0][0] };
    clientId = c.id;
  }

  // prices of plans and package sessions come from the database, never from the form
  const now = new Date();
  const extras = await extrasFor(clientId);
  const plans = await db.parlourPlan.findMany({ where: { id: { in: lines.filter((l) => l.kind === "PACKAGE" || l.kind === "MEMBERSHIP").map((l) => l.ref ?? 0) }, isActive: true } });
  const sessionsWanted = new Map<number, number>();
  for (const l of lines) {
    if (l.kind === "PACKAGE" || l.kind === "MEMBERSHIP") {
      const p = plans.find((x) => x.id === l.ref && x.kind === l.kind);
      if (!p) return { error: `${l.name} is no longer on sale.` };
      Object.assign(l, { name: p.name, price: toNumber(p.price), qty: 1 });
    } else if (l.kind === "PACKAGE_USE") {
      const pk = extras.packages.find((x) => x.id === l.ref);
      if (!pk) return { error: "That package has no sessions left or has expired." };
      sessionsWanted.set(pk.id, (sessionsWanted.get(pk.id) ?? 0) + l.qty);
      if (sessionsWanted.get(pk.id)! > pk.left) return { error: `${pk.name}: only ${pk.left} session(s) left.` };
      l.price = 0;
    } else if (l.kind === "VOUCHER") {
      if (l.price < 100) return { error: "A gift voucher is at least ₹100." };
      Object.assign(l, { name: "Gift voucher", qty: 1 });
    }
  }

  // membership % off services: the client's own, or one bought on this very bill
  const memberPercent = Math.max(extras.membership?.percent ?? 0, ...plans.filter((p) => p.kind === "MEMBERSHIP").map((p) => p.discountPercent ?? 0));
  const voucherCodeText = String(fd.get("voucher") ?? "").trim();
  const voucher = voucherCodeText ? await checkVoucher(voucherCodeText) : null;
  if (voucher && "error" in voucher) return { error: `Gift voucher: ${voucher.error}` };
  const settings = await getSettings();
  const t = billTotals(lines, Number(fd.get("discount")) || 0, { memberPercent, gstRate: settings.parlour_gst_rate, gstInclusive: settings.parlour_gst_inclusive, voucherBalance: voucher?.balance });
  if (t.subtotal <= 0 && !sessionsWanted.size) return { error: "The bill total is zero." };
  if (!me.role.isOwner && t.discount > ((t.subtotal - t.memberDiscount) * me.role.maxDiscountPercent) / 100) return { error: `Your role can give at most ${me.role.maxDiscountPercent}% discount.` };

  let billId: number;
  try {
    billId = await db.$transaction(async (tx) => {
      const v = voucher ? await tx.parlourVoucher.findUnique({ where: { code: voucher.code }, select: { id: true } }) : null;
      const b = await tx.parlourBill.create({
        data: {
          clientId, appointmentId, mode, createdById: me.id,
          subtotal: t.subtotal, memberDiscount: t.memberDiscount, discount: t.discount,
          gstRate: settings.parlour_gst_rate, gstInclusive: settings.parlour_gst_inclusive, gst: t.gst, total: t.total,
          voucherId: t.voucherUsed > 0 ? v?.id : null, voucherUsed: t.voucherUsed,
          lines: { create: lines.map((l) => ({ kind: l.kind ?? "SERVICE", name: l.name, price: l.price, qty: l.qty })) },
        },
      });
      if (appointmentId) await tx.parlourAppointment.update({ where: { id: appointmentId }, data: { status: "DONE" } });
      // checked again inside the transaction, so two bills at once can't overspend
      if (v && t.voucherUsed > 0) {
        const r = await tx.parlourVoucher.updateMany({ where: { id: v.id, balance: { gte: t.voucherUsed }, expiresAt: { gt: now } }, data: { balance: { decrement: t.voucherUsed } } });
        if (!r.count) throw new BillError("The gift voucher's balance changed. Check it again.");
      }
      for (const [id, qty] of sessionsWanted) {
        const cp = await tx.clientPlan.findUniqueOrThrow({ where: { id } });
        const r = await tx.clientPlan.updateMany({ where: { id, sessionsUsed: { lte: (cp.sessions ?? 0) - qty } }, data: { sessionsUsed: { increment: qty } } });
        if (!r.count) throw new BillError(`${cp.name}: not enough sessions left.`);
      }
      for (const l of lines) {
        const p = plans.find((x) => x.id === l.ref && (l.kind === "PACKAGE" || l.kind === "MEMBERSHIP"));
        if (p) await tx.clientPlan.create({ data: { clientId, planId: p.id, kind: p.kind, name: p.name, serviceId: p.serviceId, sessions: p.sessions, discountPercent: p.discountPercent, endsAt: validUntil(now, p.validDays), billId: b.id } });
        if (l.kind === "VOUCHER") await tx.parlourVoucher.create({ data: { code: voucherCode(randomInt), amount: l.price, balance: l.price, expiresAt: validUntil(now, settings.parlour_voucher_days || 365), clientId, billId: b.id } });
      }
      return b.id;
    });
  } catch (e) {
    if (e instanceof BillError) return { error: e.message };
    throw e;
  }
  await audit({ staffId: me.id, action: "parlour.bill_created", entity: "parlour_bill", entityId: billId, clientId, changes: { total: t.total, voucherUsed: t.voucherUsed, mode } });
  revalidatePath("/admin/parlour", "layout");
  redirect(`/admin/print/parlour-bill/${billId}`);
}
