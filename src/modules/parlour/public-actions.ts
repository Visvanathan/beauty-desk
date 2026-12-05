"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { isIsoDate, isTime, todayIso, zonedTime, zonedToUtc } from "@/lib/dates";
import { dayOpen, slotsFor, type BookingCalendar } from "./booking-slots";
import { readSession, requestIp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/modules/settings/service";
import { normalisePhone } from "@/modules/crm/rules";

export type BookingState = { sent?: boolean; error?: string } | undefined;

/**
 * The website "Book" form. The request goes straight into Bookings as a Requested appointment
 * (a guest becomes a client by phone); staff confirm or decline it there.
 */
export async function requestBooking(_s: BookingState, fd: FormData): Promise<BookingState> {
  if (String(fd.get("company") ?? "").trim()) return { sent: true }; // bots fill the hidden field
  const settings = await getSettings();
  if (!settings.feature_parlour) return { error: "Online booking is switched off. Please call us." };
  const ip = (await requestIp()) ?? "unknown";
  if (!(await rateLimit(`booking:ip:${ip}`, 5, 600)).ok) return { error: "Too many requests. Please try again in a few minutes, or call us." };

  // a signed-in regular client books as themselves
  const session = await readSession("CLIENT");
  const signedIn = session?.clientId ? await db.client.findUnique({ where: { id: session.clientId }, select: { id: true } }) : null;
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  const phone = normalisePhone(String(fd.get("phone") ?? ""));
  if (!signedIn) {
    if (name.length < 2) return { error: "Please enter your name." };
    if (!phone) return { error: "Please check the mobile number." };
  }

  const service = await db.parlourService.findFirst({ where: { id: Number(fd.get("serviceId")), isActive: true }, select: { id: true, durationMin: true } });
  if (!service) return { error: "Please pick a service." };
  const date = String(fd.get("date") ?? "");
  const time = String(fd.get("time") ?? "");
  if (!isIsoDate(date)) return { error: "Please pick a date." };
  const calendar: BookingCalendar = {
    today: todayIso(settings.timezone),
    now: zonedTime(new Date(), settings.timezone),
    open: settings.book_open_time,
    last: settings.book_last_time,
    step: Number(settings.book_slot_minutes) || 30,
    closed: settings.book_closed_days.map(Number),
    daysAhead: Math.max(1, settings.book_days_ahead || 60),
  };
  if (!dayOpen(date, calendar)) return { error: "That day isn't open for booking. Please pick another." };
  if (!isTime(time) || !slotsFor(date, calendar).includes(time)) return { error: "Please pick one of the times shown." };
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 450);

  try {
    const client = signedIn ?? (await db.client.findUnique({ where: { phone: phone! }, select: { id: true } })) ?? (await db.client.create({ data: { phone: phone!, name }, select: { id: true } }));
    const startsAt = zonedToUtc(date, time, settings.timezone);
    await db.parlourAppointment.create({
      data: {
        clientId: client.id,
        serviceId: service.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + service.durationMin * 60_000),
        status: "REQUESTED",
        notes: [signedIn ? "Website (regular client)" : "Website", notes].filter(Boolean).join(": "),
      },
    });
  } catch (e) {
    console.error("[booking] could not save", e);
    return { error: "Sorry, something went wrong. Please call or WhatsApp us." };
  }
  revalidatePath("/admin/bookings");
  return { sent: true };
}
