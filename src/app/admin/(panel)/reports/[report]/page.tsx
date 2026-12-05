import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { formatDay, todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { insightScope } from "@/modules/insights/service";
import { periodRange } from "@/modules/insights/rules";
import { buildReport, isReportKey, REPORTS } from "@/modules/insights/reports";
import { ButtonLink, PageHeader } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { PeriodFilter, periodParams, periodQuery } from "@/components/admin/period-filter";
import { ReportTableCard } from "@/components/admin/report-table";
import { PrintButton } from "./print-button";
import { reportsNav } from "../nav";

export async function generateMetadata({ params }: PageProps<"/admin/reports/[report]">): Promise<Metadata> {
  const { report } = await params;
  return { title: isReportKey(report) ? REPORTS[report].label : "Reports" };
}

/** One finance report (docs/modules/05-founder-dashboard.md § 9) with CSV export and print / save as PDF. */
export default async function ReportPage({ params, searchParams }: PageProps<"/admin/reports/[report]">) {
  const me = await requireStaff("reports.view");
  const { report } = await params;
  if (!isReportKey(report)) notFound();
  const f = periodParams(await searchParams);
  const settings = await getSettings();
  if (!settings.feature_academy && (report === "courses" || report === "dues")) notFound();
  const tz = settings.timezone;
  const period = periodRange(f.key, new Date(), tz, f.custom);
  const { scope, branches, branchId } = await insightScope(me, f.branch);
  const tables = await buildReport(report, period, scope, { tz, today: todayIso(tz), branches });
  const branchName = branches.find((b) => b.id === branchId)?.name;
  const timeless = report === "dues";

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Reports", href: "/admin/reports" }, { label: REPORTS[report].label }]}
        title={REPORTS[report].label}
        description={`${timeless ? `As of ${formatDay(todayIso(tz), { year: true })}` : `${formatDay(period.fromIso, { year: true })} to ${formatDay(period.toIso, { year: true })}`}${branchName ? ` · ${branchName}` : ""} · ${settings.academy_name}`}
        actions={
          <div className="flex gap-2 print:hidden">
            <PrintButton />
            <ButtonLink href={`/admin/reports/${report}/csv?${periodQuery(period, branchId)}`} variant="secondary" icon={ArrowDownTrayIcon}>Export CSV</ButtonLink>
          </div>
        }
      />
      <ClusterLayout items={reportsNav(me, { academy: settings.feature_academy, online: settings.feature_online_learning, bookings: settings.feature_parlour })}>
        <PeriodFilter period={period} branches={branches} branchId={branchId} dates={!timeless} />
        <div className="space-y-6">
          {tables.map((t) => <ReportTableCard key={t.title} table={t} />)}
        </div>
      </ClusterLayout>
    </>
  );
}
