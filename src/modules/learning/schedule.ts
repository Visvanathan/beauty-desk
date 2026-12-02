import "server-only";
import { db } from "@/lib/db";
import { formatDay, isoDate } from "@/lib/dates";
import { siteUrl } from "@/lib/site-url";
import { getSettings } from "@/modules/settings/service";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import { refreshVideo } from "@/modules/video/service";
import { cancelStaleOrders } from "./checkout";
import { autoCertificate } from "./service";
import { lessonPercents } from "./progress";
import { unusualUse } from "./rules";

const DAY = 86_400_000;

/**
 * The online learning schedule (call /api/cron/learning every 10–15 minutes):
 * cancel unpaid checkouts after an hour, poll Bunny for videos still encoding, flag accounts used
 * from many IP addresses, nudge inactive students and expiring access (once a day each), and issue
 * any online certificate that is due but was missed.
 */
export async function runLearningSchedule(now = new Date()) {
  const settings = await getSettings();
  const cancelled = await cancelStaleOrders(now);

  const processing = await db.video.findMany({ where: { provider: "bunny", status: { in: ["UPLOADING", "PROCESSING"] }, createdAt: { gt: new Date(now.getTime() - 3 * DAY) } }, select: { id: true }, take: 50 });
  for (const v of processing) await refreshVideo(v.id);

  // many different IPs signing in to one student account within a day
  let flagged = 0;
  const threshold = Math.round(Number(settings.learning_unusual_ips)) || 0;
  if (threshold > 0) {
    const rows = await db.$queryRaw<{ studentId: number; ips: bigint }[]>`
      SELECT "studentId", COUNT(DISTINCT ip) AS ips FROM audit_logs
      WHERE action = 'student.signin' AND "studentId" IS NOT NULL AND ip IS NOT NULL AND "createdAt" > ${new Date(now.getTime() - DAY)}
      GROUP BY "studentId"`;
    const ids = rows.filter((r) => unusualUse(Number(r.ips), threshold)).map((r) => r.studentId);
    if (ids.length) flagged = (await db.student.updateMany({ where: { id: { in: ids }, OR: [{ unusualUseAt: null }, { unusualUseAt: { lt: new Date(now.getTime() - DAY) } }] }, data: { unusualUseAt: now } })).count;
  }

  let nudged = 0;
  if (settings.learning_nudges) {
    const link = `${await siteUrl()}/portal/learn`;
    const inactiveDays = Math.round(Number(settings.learning_inactive_days)) || 0;
    const active = await db.enrolment.findMany({
      where: { mode: { in: ["ONLINE", "HYBRID"] }, status: "ACTIVE", accessRevokedAt: null, OR: [{ accessEndsAt: null }, { accessEndsAt: { gt: now } }], student: { whatsappConsent: true, status: "ACTIVE" } },
      select: { id: true, courseId: true, nudges: true, lastActiveAt: true, createdAt: true, accessEndsAt: true, course: { select: { name: true } }, student: { select: { name: true, phone: true } } },
      take: 500,
    });
    const percents = await lessonPercents(active.map((e) => ({ id: e.id, courseId: e.courseId })));
    for (const e of active) {
      const first = e.student.name.split(" ")[0];
      const sent: string[] = [];
      const last = e.lastActiveAt ?? e.createdAt;
      const done = (percents.get(e.id) ?? 0) >= 100;
      const inactiveKey = `inactive:${isoDate(last)}`;
      if (inactiveDays > 0 && !done && now.getTime() - last.getTime() > inactiveDays * DAY && !e.nudges.includes(inactiveKey)) {
        const r = await sendWhatsApp({ phone: e.student.phone, kind: "learning_nudge", dedupeKey: `nudge:${e.id}:${inactiveKey}`, template: { name: settings.learning_nudge_template, params: [first, e.course.name, link] } });
        if (r.status === "sent") sent.push(inactiveKey);
      }
      if (e.accessEndsAt && e.accessEndsAt.getTime() - now.getTime() < 7 * DAY && !e.nudges.includes("expiring")) {
        const r = await sendWhatsApp({ phone: e.student.phone, kind: "learning_expiry", dedupeKey: `expiry:${e.id}:${isoDate(e.accessEndsAt)}`, template: { name: settings.learning_expiry_template, params: [first, e.course.name, formatDay(isoDate(e.accessEndsAt), { year: true })] } });
        if (r.status === "sent") sent.push("expiring");
      }
      if (sent.length) {
        nudged += sent.length;
        await db.enrolment.update({ where: { id: e.id }, data: { nudges: { push: sent } } });
      }
    }
  }

  // online certificates the moment-of-completion check missed (e.g. a fee paid later)
  let certificates = 0;
  const candidates = await db.enrolment.findMany({ where: { mode: { in: ["ONLINE", "HYBRID"] }, status: { in: ["ACTIVE", "COMPLETED"] }, certificates: { none: {} }, progress: { some: { completedAt: { not: null } } } }, select: { id: true, courseId: true }, take: 300 });
  const pct = await lessonPercents(candidates);
  for (const c of candidates) {
    if ((pct.get(c.id) ?? 0) >= 100 && (await autoCertificate(c.id))) certificates++;
  }

  return { cancelledOrders: cancelled, videosChecked: processing.length, flagged, nudged, certificates };
}
