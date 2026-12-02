import "server-only";
import { db } from "@/lib/db";
import { addDays, zonedIsoDate, zonedTime, zonedToUtc } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { deleteOldOtps } from "@/modules/otp/service";
import { Prisma } from "@/generated/prisma/client";
import { notify } from "./service";

/** Has the hour of the morning list come today (academy time)? */
export const hourReached = (now: Date, tz: string, hour: number) => Number(zonedTime(now, tz).slice(0, 2)) >= hour;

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
 * The enquiry schedule, run every 15 minutes by /api/cron/crm (README → Schedule): the counsellors'
 * morning list and old-code clean-up. Safe to run more often or from two servers: the list goes once a day.
 */
export async function runCrmSchedule(now = new Date()) {
  const [digests, otps] = await Promise.all([morningDigest(now), deleteOldOtps(now)]);
  return { digests, oldCodesDeleted: otps.count };
}
