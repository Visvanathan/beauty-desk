import type { NextRequest } from "next/server";
import { todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { audit } from "@/modules/audit/log";
import { insightScope } from "@/modules/insights/service";
import { periodRange } from "@/modules/insights/rules";
import { buildReport, isReportKey, REPORTS } from "@/modules/insights/reports";
import { csvResponse, reportCsv } from "@/modules/insights/csv";

/** A finance report as CSV, with the same filters as the page. Exports are logged. */
export async function GET(req: NextRequest, ctx: RouteContext<"/admin/reports/[report]/csv">) {
  const me = await requireStaff("reports.view");
  const { report } = await ctx.params;
  if (!isReportKey(report)) return new Response("Not found", { status: 404 });
  const q = req.nextUrl.searchParams;
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = todayIso(tz);
  const period = periodRange(q.get("period") ?? "", new Date(), tz, { from: q.get("from"), to: q.get("to") });
  const { scope, branches, branchId } = await insightScope(me, q.get("branch"));
  const tables = await buildReport(report, period, scope, { tz, today, branches });
  const branch = branches.find((b) => b.id === branchId)?.name;
  const when = report === "dues" ? `As of ${today}` : `${period.fromIso} to ${period.toIso}`;
  await audit({ staffId: me.id, action: "report.exported", entity: "report", changes: { report, from: period.fromIso, to: period.toIso, branchId } });
  return csvResponse(reportCsv(`${settings.academy_name}: ${REPORTS[report].label}`, `${when}${branch ? ` · ${branch}` : ""}`, tables), `${report}-${report === "dues" ? today : `${period.fromIso}-to-${period.toIso}`}.csv`);
}
