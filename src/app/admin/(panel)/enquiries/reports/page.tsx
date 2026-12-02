import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownTrayIcon, CheckBadgeIcon, ClockIcon, FunnelIcon, XCircleIcon } from "@heroicons/react/24/outline";
import { formatDay } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { pipelineFromParam } from "@/modules/crm/labels";
import { RANGE_PRESETS, formatMinutes, reportRange, type BreakdownRow } from "@/modules/crm/report-math";
import { enquiryReport } from "@/modules/crm/reports";
import { ButtonLink, Card, Input, PageHeader, Select, cx } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { StatRow } from "@/components/admin/stat-tile";
import { enquiriesNav } from "../nav";
import { PipelineSwitch } from "../pipeline-switch";

export const metadata: Metadata = { title: "Enquiry reports" };

function Breakdown({ title, rows, wonLabel, empty }: { title: string; rows: BreakdownRow[]; wonLabel: string; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.leads));
  return (
    <Card title={title} bodyClassName="p-0">
      {rows.length === 0 ? (
        <p className="px-6 py-5 text-sm text-gray-500">{empty}</p>
      ) : (
        <table className="min-w-full text-sm">
          <thead className="text-left text-xs text-gray-500">
            <tr>
              <th className="px-6 py-2 font-medium" />
              <th className="px-3 py-2 text-right font-medium">Leads</th>
              <th className="px-3 py-2 text-right font-medium">{wonLabel}</th>
              <th className="px-3 py-2 text-right font-medium">Lost</th>
              <th className="px-6 py-2 text-right font-medium">Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-950/5">
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="px-6 py-2">
                  <p className="text-gray-950">{r.label}</p>
                  <div className="mt-1 h-1.5 rounded-full bg-gray-100">
                    <div className="h-1.5 rounded-full bg-primary-500" style={{ width: `${(r.leads / max) * 100}%` }} />
                  </div>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.leads}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.won}</td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-500">{r.lost}</td>
                <td className="px-6 py-2 text-right font-medium tabular-nums">{r.rate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** Enquiry reports (docs § 11): where leads come from, how far they get, who converts them, why they are lost. */
export default async function ReportsPage({ searchParams }: PageProps<"/admin/enquiries/reports">) {
  const me = await requireStaff("enquiries.view");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const settings = await getSettings();
  const tz = settings.timezone;
  const pipeline = settings.feature_parlour ? pipelineFromParam(sp.pipeline) : "ACADEMY";
  const bridal = pipeline === "PARLOUR";
  const range = reportRange(str("range") || "30d", new Date(), tz, { from: str("from"), to: str("to") });
  const r = await enquiryReport(me, pipeline, range, tz);
  const maxTrend = Math.max(1, ...r.trend.map((t) => t.count));
  const qs = (extra: Record<string, string>) => new URLSearchParams({ range: range.preset, ...(range.preset === "custom" && { from: range.fromIso, to: range.toIso }), ...(bridal && { pipeline: "bridal" }), ...extra }).toString();
  const wonLabel = bridal ? r.wonName : "Admitted";

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Enquiries", href: "/admin/enquiries" }, { label: "Reports" }]}
        title="Enquiry reports"
        description={`Leads that came in from ${formatDay(range.fromIso, { year: true })} to ${formatDay(range.toIso, { year: true })}${me.role.ownRecordsOnly ? " (your leads)" : ""}, and where they are today.`}
        actions={<ButtonLink href={`/admin/enquiries/reports/export?${qs({})}`} variant="secondary" icon={ArrowDownTrayIcon}>Export CSV</ButtonLink>}
      />
      <ClusterLayout items={enquiriesNav(me)}>
        {settings.feature_parlour && <PipelineSwitch current={pipeline} href={(p) => `/admin/enquiries/reports?${new URLSearchParams({ range: range.preset, ...(p === "PARLOUR" && { pipeline: "bridal" }) })}`} />}
        <form className="flex flex-wrap items-end gap-2 text-sm">
          {bridal && <input type="hidden" name="pipeline" value="bridal" />}
          <Select name="range" defaultValue={range.preset} aria-label="Period" className="w-auto">
            {Object.entries(RANGE_PRESETS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </Select>
          <Input type="date" name="from" defaultValue={range.fromIso} aria-label="From" className="w-40" />
          <Input type="date" name="to" defaultValue={range.toIso} aria-label="To" className="w-40" />
          <button type="submit" className="rounded-lg bg-white px-3 py-2 font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Show</button>
          <span className="text-xs text-gray-500">Dates are used with “Custom”.</span>
        </form>

        <StatRow
          tiles={[
            { label: "Leads", value: r.total, icon: FunnelIcon, color: "sky", sub: `${r.open} still open` },
            { label: wonLabel, value: r.won, icon: CheckBadgeIcon, color: "emerald", sub: `${r.rate}% of leads` },
            { label: "Lost", value: r.lost, icon: XCircleIcon, color: "rose" },
            { label: "First call (median)", value: r.responseMedian ? formatMinutes(r.responseMedian) : "—", icon: ClockIcon, color: "amber", sub: r.notContacted ? `${r.notContacted} not called yet` : undefined },
          ]}
        />

        <Card title="Leads over time" description={r.trend.length > 31 ? "Per week" : "Per day"}>
          {r.total === 0 ? (
            <p className="text-sm text-gray-500">No leads in this period.</p>
          ) : (
            <div className="flex h-40 items-end gap-1" role="img" aria-label="Leads over time">
              {r.trend.map((t) => (
                <div key={t.key} className="group relative flex h-full flex-1 flex-col justify-end" title={`${t.label}: ${t.count}`}>
                  <div className="rounded-t bg-primary-500/80 group-hover:bg-primary-600" style={{ height: `${(t.count / maxTrend) * 100}%`, minHeight: t.count ? 2 : 0 }} />
                </div>
              ))}
            </div>
          )}
          {r.trend.length > 1 && (
            <div className="mt-2 flex justify-between text-xs text-gray-400">
              <span>{r.trend[0].label}</span>
              <span>{r.trend[r.trend.length - 1].label}</span>
            </div>
          )}
        </Card>

        <div className="grid gap-6 xl:grid-cols-2">
          <Card title="Funnel" description="How many leads reached each stage (a lost lead counts as far as it got).">
            <ol className="space-y-3">
              {r.funnel.map((f) => (
                <li key={f.id}>
                  <div className="flex justify-between text-sm">
                    <span className={cx(f.isWon ? "font-semibold text-gray-950" : "text-gray-700")}>{f.name}</span>
                    <span className="tabular-nums text-gray-600">
                      {f.reached} <span className="text-gray-400">· {f.percent}%</span>
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-gray-100">
                    <div className={cx("h-2 rounded-full", f.isWon ? "bg-green-500" : "bg-primary-500")} style={{ width: `${f.percent}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          <Card title="Lost reasons" bodyClassName="p-0">
            {r.lostReasons.length === 0 ? (
              <p className="px-6 py-5 text-sm text-gray-500">No lost leads in this period.</p>
            ) : (
              <ul className="divide-y divide-gray-950/5 text-sm">
                {r.lostReasons.map((x) => (
                  <li key={x.label} className="flex justify-between px-6 py-2">
                    <span>{x.label}</span>
                    <span className="tabular-nums text-gray-600">
                      {x.count} <span className="text-gray-400">· {Math.round((x.count / r.lost) * 100)}%</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Breakdown title="By source" rows={r.bySource} wonLabel={wonLabel} empty="No leads in this period." />

        <Card title="Counsellors" description={`Leads given to them in the period and what became of them; calls${bridal ? "" : " and admissions"} made in the period; follow-ups overdue now.`} bodyClassName="p-0">
          {r.counsellors.length === 0 ? (
            <p className="px-6 py-5 text-sm text-gray-500">Nobody has leads in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="text-left text-xs text-gray-500">
                  <tr>
                    <th className="px-6 py-2 font-medium">Counsellor</th>
                    <th className="px-3 py-2 text-right font-medium">Leads</th>
                    <th className="px-3 py-2 text-right font-medium">Calls</th>
                    <th className="px-3 py-2 text-right font-medium">{wonLabel}</th>
                    <th className="px-3 py-2 text-right font-medium">Rate</th>
                    {!bridal && <th className="px-3 py-2 text-right font-medium">Admissions</th>}
                    <th className="px-3 py-2 text-right font-medium">First call</th>
                    <th className="px-6 py-2 text-right font-medium">Overdue now</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-950/5">
                  {r.counsellors.map((c) => (
                    <tr key={c.id}>
                      <td className="px-6 py-2 text-gray-950">{c.name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{c.leads}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{c.calls}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{c.won}</td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">{c.rate}%</td>
                      {!bridal && <td className="px-3 py-2 text-right tabular-nums">{c.admissions}</td>}
                      <td className="px-3 py-2 text-right tabular-nums text-gray-600">{c.responseMedian ? formatMinutes(c.responseMedian) : "—"}</td>
                      <td className={cx("px-6 py-2 text-right tabular-nums", c.overdueNow ? "font-medium text-red-600" : "text-gray-500")}>
                        {c.overdueNow ? <Link href={`/admin/enquiries?flag=overdue&owner=${c.id}${bridal ? "&pipeline=bridal" : ""}`} className="hover:underline">{c.overdueNow}</Link> : 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="grid gap-6 xl:grid-cols-2">
          <Breakdown title={bridal ? "By occasion" : "By course"} rows={r.byCourse} wonLabel={wonLabel} empty="No leads in this period." />
          <Breakdown title="By QR poster" rows={r.byPoster} wonLabel={wonLabel} empty="No poster leads in this period." />
        </div>
        {r.truncated && <p className="text-xs text-amber-600">Only the first 50,000 leads of this period are counted. Choose a shorter period.</p>}
      </ClusterLayout>
    </>
  );
}
