import * as z from "zod";
import { db } from "@/lib/db";
import { addDays, isIsoDate, todayIso, zonedToUtc } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { bookAppointment } from "@/modules/parlour/actions";
import { act, appRoute, body, formOf } from "@/modules/mobile/api";
import { appointmentInclude, appointmentRow } from "@/modules/mobile/present";

/**
 * Appointments on a day (?date=, default today). Stylist-type roles ("own records only") see only
 * their own; others also get the website requests waiting to be confirmed.
 */
export const GET = appRoute("parlour.view", async ({ me, url }) => {
  const tz = (await getSettings()).timezone;
  const asked = url.searchParams.get("date") ?? "";
  const day = isIsoDate(asked) ? asked : todayIso(tz);
  const [appointments, requests] = await Promise.all([
    db.parlourAppointment.findMany({
      where: { startsAt: { gte: zonedToUtc(day, "00:00", tz), lt: zonedToUtc(addDays(day, 1), "00:00", tz) }, status: { not: "REQUESTED" }, ...(me.role.ownRecordsOnly && { stylistId: me.id }) },
      include: appointmentInclude,
      orderBy: { startsAt: "asc" },
    }),
    me.role.ownRecordsOnly ? [] : db.parlourAppointment.findMany({ where: { status: "REQUESTED" }, include: appointmentInclude, orderBy: { startsAt: "asc" } }),
  ]);
  return { date: day, appointments: appointments.map(appointmentRow), requests: requests.map(appointmentRow) };
});

/** Book an appointment (clash check as on the dashboard). A new phone adds the client with the name given. */
export const POST = appRoute("parlour.edit", async ({ request }) => {
  const b = await body(
    request,
    z.object({
      date: z.string().max(10),
      time: z.string().max(5),
      service_id: z.number().int().positive(),
      staff_id: z.number().int().positive().nullish(),
      phone: z.string().max(30),
      name: z.string().max(120).optional(),
      notes: z.string().max(500).optional(),
    }),
  );
  return act(() => bookAppointment(undefined, formOf({ date: b.date, time: b.time, serviceId: b.service_id, stylistId: b.staff_id, phone: b.phone, name: b.name, notes: b.notes })));
});
