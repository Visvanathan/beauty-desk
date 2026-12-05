"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { isIsoDate, isTime, zonedToUtc } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { getSettings } from "@/modules/settings/service";
import { normalisePhone } from "@/modules/crm/rules";
import { getStages } from "@/modules/crm/service";
import { parlourStylists } from "./service";
import { billTotals, overlaps, PAY_MODES, type BillLine } from "./rules";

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
  const s = serviceId ? await db.parlourService.update({ where: { id: serviceId }, data: parsed.data }) : await db.parlourService.create({ data: parsed.data });
  await audit({ staffId: me.id, action: serviceId ? "parlour.service_updated" : "parlour.service_created", entity: "parlour_service", entityId: s.id, changes: parsed.data });
  revalidatePath("/admin/parlour", "layout");
  return { ok: serviceId ? "Service saved." : "Service added." };
}

export async function toggleService(serviceId: number): Promise<FormState> {
  await requireStaff("parlour.edit");
  const s = await db.parlourService.findUnique({ where: { id: serviceId } });
  if (!s) return { error: "Not found." };
  await db.parlourService.update({ where: { id: s.id }, data: { isActive: !s.isActive } });
  revalidatePath("/admin/parlour", "layout");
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

// ───────────── Bills ─────────────

const LineSchema = z.array(z.object({ name: z.string().trim().min(1).max(120), price: z.number().min(0).max(1_000_000), qty: z.number().int().min(1).max(99) })).min(1).max(50);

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
  const t = billTotals(lines, Number(fd.get("discount")) || 0);
  if (t.subtotal <= 0) return { error: "The bill total is zero." };
  if (!me.role.isOwner && t.discount > (t.subtotal * me.role.maxDiscountPercent) / 100) return { error: `Your role can give at most ${me.role.maxDiscountPercent}% discount.` };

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

  const bill = await db.$transaction(async (tx) => {
    const b = await tx.parlourBill.create({
      data: { clientId, appointmentId, subtotal: t.subtotal, discount: t.discount, total: t.total, mode, createdById: me.id, lines: { create: lines } },
    });
    if (appointmentId) await tx.parlourAppointment.update({ where: { id: appointmentId }, data: { status: "DONE" } });
    return b;
  });
  await audit({ staffId: me.id, action: "parlour.bill_created", entity: "parlour_bill", entityId: bill.id, clientId, changes: { total: toNumber(bill.total), mode } });
  revalidatePath("/admin/parlour", "layout");
  redirect(`/admin/print/parlour-bill/${bill.id}`);
}
