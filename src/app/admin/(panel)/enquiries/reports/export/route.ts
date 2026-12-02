import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { zonedIsoDate, zonedTime } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { audit } from "@/modules/audit/log";
import { pipelineFromParam } from "@/modules/crm/labels";
import { reportRange } from "@/modules/crm/report-math";
import { leadWhere } from "@/modules/crm/service";
import { toCsv } from "@/modules/crm/csv";

/** The leads of a report period as CSV, in the staff member's scope. */
export async function GET(req: NextRequest) {
  const me = await requireStaff("enquiries.view");
  const p = req.nextUrl.searchParams;
  const settings = await getSettings();
  const tz = settings.timezone;
  const pipeline = settings.feature_parlour ? pipelineFromParam(p.get("pipeline")) : "ACADEMY";
  const range = reportRange(p.get("range") ?? "30d", new Date(), tz, { from: p.get("from") ?? undefined, to: p.get("to") ?? undefined });
  const leads = await db.lead.findMany({
    where: { AND: [leadWhere(me), { type: pipeline, createdAt: { gte: range.from, lt: range.to } }] },
    orderBy: { createdAt: "asc" },
    take: 50_000,
    include: { stage: { select: { name: true } }, source: { select: { name: true } }, owner: { select: { name: true } }, poster: { select: { name: true } }, courses: { include: { course: { select: { name: true } } } } },
  });
  const at = (d: Date | null) => (d ? `${zonedIsoDate(d, tz)} ${zonedTime(d, tz)}` : "");
  const rows: unknown[][] = [
    ["Enquired", "Name", "Phone", "Email", "City", pipeline === "PARLOUR" ? "Occasion" : "Courses", pipeline === "PARLOUR" ? "Event date" : "Timing", "Source", "Campaign / poster", "Stage", "Lost reason", "Counsellor", "First contact", "Next follow-up", "Tags"],
    ...leads.map((l) => [
      at(l.createdAt),
      l.name,
      l.phone,
      l.email,
      l.city,
      pipeline === "PARLOUR" ? l.eventType : l.courses.map((c) => c.course.name).join("; "),
      pipeline === "PARLOUR" ? (l.eventDate ? l.eventDate.toISOString().slice(0, 10) : "") : l.preferredTiming,
      l.source.name,
      l.poster?.name ?? l.subSource,
      l.stage.name,
      l.lostReason,
      l.owner?.name,
      at(l.firstContactedAt),
      at(l.nextFollowUpAt),
      l.tags.join("; "),
    ]),
  ];
  await audit({ staffId: me.id, action: "lead.exported", entity: "lead", changes: { pipeline, from: range.fromIso, to: range.toIso, rows: leads.length } });
  // a byte-order mark so Excel reads Tamil and other non-English names correctly
  return new Response(`﻿${toCsv(rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="enquiries-${range.fromIso}-to-${range.toIso}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
