import { db } from "@/lib/db";
import { addDays, dateOnly, isIsoDate, todayIso, zonedToUtc } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { can } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { leadWhere } from "@/modules/crm/service";
import { registerState } from "@/modules/attendance/rules";
import { registerConfig } from "@/modules/attendance/service";
import { appRoute } from "@/modules/mobile/api";
import { appointmentInclude, appointmentRow, classInclude, classRow, leadInclude, leadRow } from "@/modules/mobile/present";

/**
 * The app's home screen for one day (?date=YYYY-MM-DD, default today): classes, my follow-ups due
 * and appointments, each only when the role has that section; plus the unread bell count.
 */
export const GET = appRoute(null, async ({ me, url }) => {
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = todayIso(tz);
  const asked = url.searchParams.get("date") ?? "";
  const day = isIsoDate(asked) ? asked : today;
  const from = zonedToUtc(day, "00:00", tz);
  const to = zonedToUtc(addDays(day, 1), "00:00", tz);
  const now = new Date();

  const classes = settings.feature_academy && can(me, "attendance.view") ? await db.classSession.findMany({ where: { date: dateOnly(day), batch: batchWhere(me) }, include: classInclude, orderBy: [{ startAt: "asc" }, { id: "asc" }] }) : null;
  const followUps = can(me, "enquiries.view")
    ? await db.lead.findMany({ where: { AND: [leadWhere(me), { ownerId: me.id, stage: { isWon: false }, nextFollowUpAt: { lt: to } }] }, include: leadInclude, orderBy: { nextFollowUpAt: "asc" }, take: 50 })
    : null;
  const bookings = settings.feature_parlour && can(me, "parlour.view");
  const [appointments, requests, unread] = await Promise.all([
    bookings ? db.parlourAppointment.findMany({ where: { startsAt: { gte: from, lt: to }, status: { not: "REQUESTED" }, ...(me.role.ownRecordsOnly && { stylistId: me.id }) }, include: appointmentInclude, orderBy: { startsAt: "asc" } }) : null,
    bookings && !me.role.ownRecordsOnly ? db.parlourAppointment.count({ where: { status: "REQUESTED" } }) : 0,
    db.staffNotification.count({ where: { staffId: me.id, readAt: null } }),
  ]);

  const cfg = registerConfig(settings);
  return {
    date: day,
    today,
    classes: classes?.map((s) => classRow(s, registerState(s, cfg, now))) ?? null,
    follow_ups: followUps?.map(leadRow) ?? null,
    appointments: appointments?.map(appointmentRow) ?? null,
    booking_requests: requests,
    unread_notifications: unread,
  };
});
