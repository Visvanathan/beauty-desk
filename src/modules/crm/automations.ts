import "server-only";
import { db } from "@/lib/db";
import { addDays, formatDay, formatTime, zonedIsoDate, zonedToUtc } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import { deleteOldOtps } from "@/modules/otp/service";
import { deleteOldQrRequests } from "@/modules/qr/login";
import { Prisma } from "@/generated/prisma/client";
import { firstName, hourReached, sendsMissedCallMessage, unreachedStreak, visitReminderDue } from "./automation-rules";
import { notify } from "./service";

/**
 * Enquiry automations (docs/modules/03-enquiries-crm.md § 9). Each one is optional: it does nothing
 * unless switched on in Settings → Enquiries, and sendWhatsApp does nothing unless WhatsApp is on
 * in Settings → Features and connected in .env. None of them throws.
 */

/** After the website or poster form: thank-you template, at most once a day per lead. */
export async function afterWebsiteEnquiry(leadId: number) {
  const s = await getSettings();
  if (!s.wa_form_thanks || !s.wa_form_thanks_template) return;
  const lead = await db.lead.findUnique({ where: { id: leadId }, select: { id: true, name: true, phone: true, courses: { select: { course: { select: { name: true } } }, take: 1 } } });
  if (!lead?.phone) return;
  const course = lead.courses[0]?.course.name ?? "our courses";
  await sendWhatsApp({
    phone: lead.phone,
    leadId: lead.id,
    kind: "form_thanks",
    summary: `Thank-you message (${s.wa_form_thanks_template})`,
    dedupeKey: `thanks:${lead.id}:${zonedIsoDate(new Date(), s.timezone)}`,
    template: { name: s.wa_form_thanks_template, params: [firstName(lead.name), course, s.academy_name] },
  });
}

/** After a call is logged: "we tried calling you" once the missed calls in a row reach the limit. */
export async function afterCallLogged(leadId: number, staffName: string) {
  const s = await getSettings();
  if (!s.wa_missed_calls || !s.wa_missed_calls_template) return;
  const lead = await db.lead.findUnique({
    where: { id: leadId },
    select: { id: true, name: true, phone: true, activities: { where: { kind: "CALL" }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, outcome: true } } },
  });
  if (!lead?.phone) return;
  const streak = unreachedStreak(lead.activities);
  if (!sendsMissedCallMessage(streak, s.wa_missed_calls_after)) return;
  await sendWhatsApp({
    phone: lead.phone,
    leadId: lead.id,
    kind: "no_answer",
    summary: `“We tried calling you” after ${streak} missed calls (${s.wa_missed_calls_template})`,
    // once per run of missed calls: the run is named by its first call
    dedupeKey: `noanswer:${lead.id}:${lead.activities[streak - 1]?.id ?? 0}`,
    template: { name: s.wa_missed_calls_template, params: [firstName(lead.name), firstName(staffName), s.academy_name] },
  });
}

/** Mark today's run of a daily job as done. False when it already ran today (another server or an earlier call). */
async function claimDaily(key: string): Promise<boolean> {
  try {
    await db.counter.create({ data: { key, value: 1 } });
    return true;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
    throw e;
  }
}

/** Visit, demo and bridal-trial reminders to leads, the day before. */
async function visitReminders(now: Date) {
  const s = await getSettings();
  if (!s.wa_visit_reminder || !s.wa_visit_reminder_template || !hourReached(now, s.timezone, s.crm_digest_hour)) return 0;
  const tomorrow = addDays(zonedIsoDate(now, s.timezone), 1);
  const leads = await db.lead.findMany({
    where: {
      phone: { not: null },
      stage: { asksVisit: true },
      visitAt: { gte: zonedToUtc(tomorrow, "00:00", s.timezone), lt: zonedToUtc(addDays(tomorrow, 1), "00:00", s.timezone) },
    },
    select: { id: true, name: true, phone: true, visitAt: true, branch: { select: { address: true } } },
    take: 500,
  });
  let sent = 0;
  for (const l of leads) {
    if (!l.visitAt || !visitReminderDue(l.visitAt, now, s.timezone, s.crm_digest_hour)) continue;
    const when = `${formatDay(zonedIsoDate(l.visitAt, s.timezone), { weekday: true })}, ${formatTime(l.visitAt, s.timezone)}`;
    const r = await sendWhatsApp({
      phone: l.phone!,
      leadId: l.id,
      kind: "visit_reminder",
      summary: `Visit reminder for ${when} (${s.wa_visit_reminder_template})`,
      dedupeKey: `visit:${l.id}:${l.visitAt.toISOString()}`,
      template: { name: s.wa_visit_reminder_template, params: [firstName(l.name), when, l.branch?.address || s.address || s.academy_name] },
    });
    if (r.status === "sent") sent++;
  }
  return sent;
}

/** Morning bell notification to each counsellor: follow-ups due (overdue included) and visits today. */
async function morningDigest(now: Date) {
  const s = await getSettings();
  if (!s.crm_morning_digest || !hourReached(now, s.timezone, s.crm_digest_hour)) return 0;
  const today = zonedIsoDate(now, s.timezone);
  if (!(await claimDaily(`crm:digest:${today}`))) return 0;
  const endOfToday = zonedToUtc(addDays(today, 1), "00:00", s.timezone);
  const startOfToday = zonedToUtc(today, "00:00", s.timezone);

  const [due, visits] = await Promise.all([
    db.lead.groupBy({ by: ["ownerId"], where: { ownerId: { not: null }, stage: { isWon: false }, nextFollowUpAt: { lt: endOfToday } }, _count: { _all: true } }),
    db.lead.groupBy({ by: ["ownerId"], where: { ownerId: { not: null }, stage: { asksVisit: true }, visitAt: { gte: startOfToday, lt: endOfToday } }, _count: { _all: true } }),
  ]);
  const owners = new Map<number, { due: number; visits: number }>();
  for (const d of due) owners.set(d.ownerId!, { due: d._count._all, visits: 0 });
  for (const v of visits) owners.set(v.ownerId!, { due: owners.get(v.ownerId!)?.due ?? 0, visits: v._count._all });
  const active = new Set((await db.staff.findMany({ where: { id: { in: [...owners.keys()] }, isActive: true }, select: { id: true } })).map((x) => x.id));

  for (const [staffId, c] of owners) {
    if (!active.has(staffId)) continue;
    const parts = [c.due && `${c.due} follow-up${c.due === 1 ? "" : "s"} due`, c.visits && `${c.visits} visit${c.visits === 1 ? "" : "s"} today`].filter(Boolean);
    await notify(staffId, { title: `Today: ${parts.join(", ")}`, body: "Overdue ones are at the top of your list.", url: "/admin/enquiries/follow-ups", icon: "class" });
  }
  return owners.size;
}

/**
 * The enquiry schedule, run every 15 minutes by /api/cron/crm (README → Schedule). Safe to run more
 * often or from two servers: each reminder goes once (dedupe keys) and the digest once a day.
 */
export async function runCrmSchedule(now = new Date()) {
  const [visitRemindersSent, digests, otps, qr] = await Promise.all([visitReminders(now), morningDigest(now), deleteOldOtps(now), deleteOldQrRequests(now)]);
  return { visitRemindersSent, digests, oldCodesDeleted: otps.count, oldQrSignInsDeleted: qr.count };
}
