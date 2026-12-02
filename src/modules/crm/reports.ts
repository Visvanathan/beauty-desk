import "server-only";
import { db } from "@/lib/db";
import { zonedIsoDate } from "@/lib/dates";
import type { StaffWithRole } from "@/modules/team/access";
import type { LeadType, Prisma } from "@/generated/prisma/client";
import { breakdown, funnel, median, reachedStep, trendBuckets, type DateRange } from "./report-math";
import { conversionRate } from "./rules";
import { getStages, leadWhere } from "./service";

/** Most leads one report reads; enough for years of a single academy. */
const LIMIT = 50_000;

/**
 * The enquiry reports (docs/modules/03-enquiries-crm.md § 11) for leads that came in during the
 * period, in the staff member's scope (counsellors see their own). Outcomes are as of today: a lead
 * from last month admitted this week counts as admitted.
 */
export async function enquiryReport(me: StaffWithRole, pipeline: LeadType, range: DateRange, tz: string) {
  const where: Prisma.LeadWhereInput = { AND: [leadWhere(me), { type: pipeline, createdAt: { gte: range.from, lt: range.to } }] };
  const now = new Date();
  const [{ stages, won, lost }, leads, sources, staff, posters, courses] = await Promise.all([
    getStages(pipeline),
    db.lead.findMany({
      where,
      take: LIMIT,
      select: {
        id: true,
        stageId: true,
        sourceId: true,
        ownerId: true,
        posterId: true,
        createdAt: true,
        firstContactedAt: true,
        lostReason: true,
        eventType: true,
        courses: { select: { courseId: true } },
      },
    }),
    db.leadSource.findMany({ select: { id: true, name: true } }),
    db.staff.findMany({ select: { id: true, name: true } }),
    db.enquiryPoster.findMany({ select: { id: true, name: true } }),
    db.course.findMany({ select: { id: true, name: true } }),
  ]);
  const name = <T extends { id: number; name: string }>(list: T[], id: number | null, none: string) => (id ? (list.find((x) => x.id === id)?.name ?? `#${id}`) : none);
  const outcome = (l: { stageId: number }) => (l.stageId === won?.id ? "won" : l.stageId === lost?.id ? "lost" : "open") as "won" | "lost" | "open";

  // how far each lost lead got: the stage of its last move into Lost
  const lostIds = leads.filter((l) => l.stageId === lost?.id).map((l) => l.id);
  const lostMoves = lostIds.length
    ? await db.leadActivity.findMany({ where: { leadId: { in: lostIds }, kind: { in: ["STAGE", "VISIT"] } }, orderBy: { createdAt: "desc" }, select: { leadId: true, meta: true } })
    : [];
  const lostFrom = new Map<number, number | null>();
  for (const a of lostMoves) {
    if (lostFrom.has(a.leadId)) continue;
    const meta = (a.meta ?? {}) as { from?: string; to?: string };
    if (meta.to === lost?.name) lostFrom.set(a.leadId, stages.find((s) => s.name === meta.from)?.id ?? null);
  }
  const steps = leads.map((l) => reachedStep(stages, { stageId: l.stageId, lostFromStageId: lostFrom.get(l.id) ?? null }));

  // counsellors: calls made in the period, admissions in the period, follow-ups overdue right now
  const ownerIds = [...new Set(leads.map((l) => l.ownerId).filter((x): x is number => !!x))];
  const [calls, admissions, overdue] = await Promise.all([
    db.leadActivity.groupBy({ by: ["staffId"], where: { kind: "CALL", createdAt: { gte: range.from, lt: range.to }, lead: { AND: [leadWhere(me), { type: pipeline }] } }, _count: { _all: true } }),
    pipeline === "ACADEMY"
      ? db.admission.groupBy({ by: ["counsellorId"], where: { createdAt: { gte: range.from, lt: range.to }, ...(me.role.ownRecordsOnly && { counsellorId: me.id }) }, _count: { _all: true } })
      : Promise.resolve([]),
    db.lead.groupBy({ by: ["ownerId"], where: { AND: [leadWhere(me), { type: pipeline, stage: { isWon: false, isLost: false }, nextFollowUpAt: { lt: now } }] }, _count: { _all: true } }),
  ]);
  const responseMinutes = (ls: typeof leads) => ls.filter((l) => l.firstContactedAt).map((l) => (l.firstContactedAt!.getTime() - l.createdAt.getTime()) / 60_000);

  const counsellors = [...new Set([...ownerIds, ...calls.map((c) => c.staffId).filter((x): x is number => !!x), ...admissions.map((a) => a.counsellorId).filter((x): x is number => !!x)])]
    .map((id) => {
      const mine = leads.filter((l) => l.ownerId === id);
      const wonCount = mine.filter((l) => outcome(l) === "won").length;
      return {
        id,
        name: name(staff, id, "—"),
        leads: mine.length,
        calls: calls.find((c) => c.staffId === id)?._count._all ?? 0,
        won: wonCount,
        rate: conversionRate(wonCount, mine.length),
        admissions: admissions.find((a) => a.counsellorId === id)?._count._all ?? 0,
        responseMedian: median(responseMinutes(mine)),
        overdueNow: overdue.find((o) => o.ownerId === id)?._count._all ?? 0,
      };
    })
    .sort((a, b) => b.won - a.won || b.leads - a.leads);

  // leads per day (or week) for the trend
  const perDay = new Map<string, number>();
  for (const l of leads) {
    const d = zonedIsoDate(l.createdAt, tz);
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  const trend = trendBuckets(range).map((b) => ({ ...b, count: b.days.reduce((n, d) => n + (perDay.get(d) ?? 0), 0) }));

  const lostReasons = breakdown(leads.filter((l) => outcome(l) === "lost"), (l) => [{ key: l.lostReason ?? "", label: l.lostReason ?? "No reason" }], () => "lost").map((r) => ({ label: r.label, count: r.leads }));
  const wonCount = leads.filter((l) => outcome(l) === "won").length;

  return {
    total: leads.length,
    truncated: leads.length >= LIMIT,
    won: wonCount,
    lost: leads.filter((l) => outcome(l) === "lost").length,
    open: leads.filter((l) => outcome(l) === "open").length,
    rate: conversionRate(wonCount, leads.length),
    responseMedian: median(responseMinutes(leads)),
    notContacted: leads.filter((l) => !l.firstContactedAt && outcome(l) === "open").length,
    wonName: won?.name ?? "Won",
    trend,
    funnel: funnel(stages, steps),
    bySource: breakdown(leads, (l) => [{ key: String(l.sourceId), label: name(sources, l.sourceId, "—") }], outcome),
    byCourse:
      pipeline === "ACADEMY"
        ? breakdown(leads, (l) => (l.courses.length ? l.courses.map((c) => ({ key: String(c.courseId), label: name(courses, c.courseId, "—") })) : [{ key: "none", label: "Not chosen" }]), outcome)
        : breakdown(leads, (l) => [{ key: l.eventType ?? "", label: l.eventType ?? "Not given" }], outcome),
    byPoster: breakdown(leads.filter((l) => l.posterId), (l) => [{ key: String(l.posterId), label: name(posters, l.posterId, "—") }], outcome),
    counsellors,
    lostReasons,
  };
}
