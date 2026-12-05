"use server";

import { db } from "@/lib/db";
import { isIsoDate, isTime } from "@/lib/dates";
import { readSession, requestIp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/modules/settings/service";
import { normalisePhone } from "@/modules/crm/rules";
import { captureLead, sourceForKind } from "@/modules/crm/service";

export type BookingState = { sent?: boolean; error?: string } | undefined;

/**
 * The website "Book" form. Every request lands in Enquiries (Appointments pipeline), marked as a
 * guest or a regular client (signed in), and staff turn it into an appointment once the time is confirmed.
 */
export async function requestBooking(_s: BookingState, fd: FormData): Promise<BookingState> {
  if (String(fd.get("company") ?? "").trim()) return { sent: true }; // bots fill the hidden field
  if (!(await getSettings()).feature_parlour) return { error: "Online booking is switched off. Please call us." };
  const ip = (await requestIp()) ?? "unknown";
  if (!(await rateLimit(`booking:ip:${ip}`, 5, 600)).ok) return { error: "Too many requests. Please try again in a few minutes, or call us." };

  // a signed-in regular client books as themselves
  const session = await readSession("CLIENT");
  const client = session?.clientId ? await db.client.findUnique({ where: { id: session.clientId }, select: { name: true, phone: true } }) : null;
  const name = client?.name ?? String(fd.get("name") ?? "").trim().slice(0, 120);
  const phone = client?.phone ?? normalisePhone(String(fd.get("phone") ?? ""));
  if (name.length < 2) return { error: "Please enter your name." };
  if (!phone) return { error: "Please check the mobile number." };

  const service = await db.parlourService.findFirst({ where: { id: Number(fd.get("serviceId")), isActive: true }, select: { name: true } });
  if (!service) return { error: "Please pick a service." };
  const date = String(fd.get("date") ?? "");
  const time = String(fd.get("time") ?? "");
  if (!isIsoDate(date)) return { error: "Please pick a date." };
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 800);

  try {
    await captureLead({
      type: "PARLOUR",
      name,
      phone,
      eventDate: new Date(`${date}T00:00:00Z`),
      preferredTiming: isTime(time) ? time : null,
      eventType: service.name.slice(0, 40),
      message: [`Service: ${service.name}`, `Preferred: ${date}${isTime(time) ? ` ${time}` : ""}`, notes].filter(Boolean).join("\n"),
      sourceId: (await sourceForKind("WEBSITE")).id,
      subSource: client ? "Regular client" : "Guest",
      landingPage: "/book",
      via: client ? "the booking form (regular client, signed in)" : "the booking form (guest)",
    });
  } catch (e) {
    console.error("[booking] could not save", e);
    return { error: "Sorry, something went wrong. Please call or WhatsApp us." };
  }
  return { sent: true };
}
