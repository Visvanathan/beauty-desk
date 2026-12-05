import Link from "next/link";
import {
  ArrowTrendingUpIcon,
  BanknotesIcon,
  CalendarDaysIcon,
  ChatBubbleLeftRightIcon,
  CheckBadgeIcon,
  ClockIcon,
  ComputerDesktopIcon,
  FunnelIcon,
  ReceiptPercentIcon,
  ScissorsIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import { formatDay } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { formatPhone, phoneDigits } from "@/modules/crm/rules";
import { academyCounts, expensesIn, moneyIn, STREAMS, topOverdue, unpaidInstalments, upcomingBatches, type Scope, type Stream } from "@/modules/insights/service";
import { AGEING_BUCKETS, ageingTotals, bucketIndex, chartBuckets, percentChange, percentOf, previousPeriod, profit, type Period } from "@/modules/insights/rules";
import { Card, cx } from "@/components/ui";
import { StatTile, type StatTileProps } from "@/components/admin/stat-tile";
import { PeriodFilter, periodQuery } from "@/components/admin/period-filter";

const STREAM_COLOURS: Record<Stream, string> = { fees: "bg-primary-500", online: "bg-violet-400", bookings: "bg-amber-400" };

/** "▲ 12% vs ₹40,000" against the previous period, or just the previous figure when there is no % to show. */
function vs(current: number, previous: number, money = false) {
  const pct = percentChange(current, previous);
  const prev = money ? formatINR(previous) : previous.toLocaleString("en-IN");
  return pct === null ? `Previous period: ${prev}` : `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% vs ${prev}`;
}

/**
 * The founder's view (docs/modules/05-founder-dashboard.md § 2): the period's numbers against the
 * previous period, the revenue chart, pending fees by age, batches about to start and who owes most.
 */
export async function FounderDashboard({
  period,
  scope,
  branches,
  branchId,
  tz,
  today,
  academyName,
  features,
}: {
  period: Period;
  scope: Scope;
  branches: { id: number; name: string }[];
  branchId: number | null;
  tz: string;
  today: string;
  academyName: string;
  features: { academy: boolean; online: boolean; bookings: boolean };
}) {
  const prev = previousPeriod(period, tz);
  const [money, moneyPrev, spent, spentPrev, counts, countsPrev, dues, batches] = await Promise.all([
    moneyIn(period, scope, tz),
    moneyIn(prev, scope, tz),
    expensesIn(period, scope),
    expensesIn(prev, scope),
    academyCounts(period, scope),
    academyCounts(prev, scope),
    features.academy ? unpaidInstalments(scope, today) : [],
    features.academy ? upcomingBatches(scope, today) : [],
  ]);
  const streamSum = (rows: typeof money, k?: Stream) => rows.filter((r) => !k || r.stream === k).reduce((n, r) => n + r.amount, 0);
  const out = spent.reduce((n, e) => n + e.amount, 0);
  const outPrev = spentPrev.reduce((n, e) => n + e.amount, 0);
  const got = streamSum(money);
  const gotPrev = streamSum(moneyPrev);
  const overdueRows = dues.filter((d) => d.due < today);
  const pending = dues.reduce((n, d) => n + d.balance, 0);
  const overdue = overdueRows.reduce((n, d) => n + d.balance, 0);
  const ageing = ageingTotals(overdueRows);
  const owing = topOverdue(dues, today);
  const conversion = percentOf(counts.won, counts.enquiries);
  const conversionPrev = percentOf(countsPrev.won, countsPrev.enquiries);
  const qs = periodQuery(period, branchId);
  const streams = (Object.keys(STREAMS) as Stream[]).filter((k) => (k === "fees" ? features.academy : k === "online" ? features.online : scope.bookings && features.bookings));

  const tiles: StatTileProps[] = [
    ...(features.academy
      ? [
          { label: "Enquiries", value: counts.enquiries.toLocaleString("en-IN"), icon: FunnelIcon, color: "sky" as const, sub: vs(counts.enquiries, countsPrev.enquiries), url: "/admin/enquiries/reports" },
          { label: "Admissions", value: counts.admissions.toLocaleString("en-IN"), icon: UserPlusIcon, color: "teal" as const, sub: vs(counts.admissions, countsPrev.admissions), url: "/admin/admissions" },
          { label: "Conversion", value: `${conversion}%`, icon: CheckBadgeIcon, color: "emerald" as const, sub: `Enquiries of the period now admitted · was ${conversionPrev}%` },
        ]
      : []),
    ...streams.map((k) => ({
      label: k === "fees" ? "Fees collected" : k === "online" ? "Online sales" : "Bookings sales",
      value: formatINR(streamSum(money, k)),
      icon: k === "fees" ? BanknotesIcon : k === "online" ? ComputerDesktopIcon : ScissorsIcon,
      color: (k === "fees" ? "teal" : k === "online" ? "violet" : "amber") as StatTileProps["color"],
      sub: vs(streamSum(money, k), streamSum(moneyPrev, k), true),
      url: `/admin/reports/revenue?${qs}`,
    })),
    ...(features.academy
      ? [{ label: "Pending fees", value: formatINR(pending), icon: ClockIcon, color: "rose" as const, sub: overdue ? `${formatINR(overdue)} overdue` : "Nothing overdue", pulse: overdue > 0, url: "/admin/reports/dues" }]
      : []),
    { label: "Expenses", value: formatINR(out), icon: ReceiptPercentIcon, color: "rose", sub: vs(out, outPrev, true), url: `/admin/expenses?${qs}` },
    { label: "Profit", value: formatINR(profit(got, out)), icon: ArrowTrendingUpIcon, color: profit(got, out) >= 0 ? "emerald" : "rose", sub: vs(profit(got, out), profit(gotPrev, outPrev), true), url: `/admin/reports/profit?${qs}` },
  ];

  const buckets = chartBuckets(period.fromIso, period.toIso);
  const chart = buckets.map((b) => ({ ...b, values: streams.map(() => 0) }));
  for (const r of money) {
    const i = bucketIndex(buckets, r.day);
    const s = streams.indexOf(r.stream);
    if (i >= 0 && s >= 0) chart[i].values[s] += r.amount;
  }
  const maxBar = Math.max(1, ...chart.map((c) => c.values.reduce((a, v) => a + Math.max(0, v), 0)));
  const maxAge = Math.max(1, ...ageing);

  return (
    <section className="mt-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-950">Business at a glance</h2>
          <p className="text-sm text-gray-500">
            {formatDay(period.fromIso, { year: true })} to {formatDay(period.toIso, { year: true })}, compared with {formatDay(prev.fromIso, { year: true })} to {formatDay(prev.toIso, { year: true })}.
          </p>
        </div>
        <PeriodFilter period={period} branches={branches} branchId={branchId} />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
        {tiles.map((t) => <StatTile key={t.label} {...t} size="sm" />)}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Money collected" description={`${buckets[0].from === buckets[0].to ? "Per day" : buckets[0].key.length === 7 ? "Per month" : "Per week"}, after refunds.`} className="xl:col-span-2">
          {got === 0 ? (
            <p className="text-sm text-gray-500">Nothing collected in this period.</p>
          ) : (
            <>
              <div className="flex h-48 items-end gap-1" role="img" aria-label="Money collected over the period">
                {chart.map((c) => {
                  const total = c.values.reduce((a, v) => a + v, 0);
                  return (
                    <div key={c.key} className="group flex h-full flex-1 flex-col justify-end" title={`${c.label}: ${formatINR(total)}`}>
                      {c.values.map((v, i) => (v > 0 ? <div key={i} className={cx(STREAM_COLOURS[streams[i]], "first:rounded-t opacity-90 group-hover:opacity-100")} style={{ height: `${(v / maxBar) * 100}%` }} /> : null)).reverse()}
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-between text-xs text-gray-400">
                <span>{chart[0].label}</span>
                <span>{chart[chart.length - 1].label}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-600">
                {streams.map((k) => (
                  <span key={k} className="flex items-center gap-1.5"><span className={cx("size-2.5 rounded-sm", STREAM_COLOURS[k])} />{STREAMS[k]} {formatINR(streamSum(money, k))}</span>
                ))}
              </div>
            </>
          )}
        </Card>

        {features.academy && (
          <Card title="Overdue fees by age" description={`${formatINR(overdue)} overdue in all.`}>
            <ul className="space-y-3 text-sm">
              {AGEING_BUCKETS.map((b, i) => (
                <li key={b}>
                  <div className="flex justify-between"><span className="text-gray-700">{b}</span><span className="tabular-nums text-gray-600">{formatINR(ageing[i])}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-gray-100"><div className={cx("h-2 rounded-full", i === 0 ? "bg-amber-300" : i === 1 ? "bg-amber-500" : i === 2 ? "bg-rose-400" : "bg-rose-600")} style={{ width: `${(ageing[i] / maxAge) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
            <Link href="/admin/reports/dues" className="mt-4 inline-block text-sm font-medium text-primary-600 hover:text-primary-700">Pending fees report →</Link>
          </Card>
        )}
      </div>

      {features.academy && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card title="Batches starting in the next 30 days" bodyClassName="p-0">
            {batches.length === 0 ? (
              <p className="px-6 py-5 text-sm text-gray-500">No batches starting soon.</p>
            ) : (
              <ul className="divide-y divide-gray-950/5 text-sm">
                {batches.map((b) => {
                  const fill = percentOf(b.filled, b.capacity);
                  return (
                    <li key={b.id} className="flex items-center gap-4 px-6 py-3">
                      <CalendarDaysIcon className="size-5 shrink-0 text-gray-400" />
                      <div className="min-w-0 flex-1">
                        <Link href={`/admin/batches/${b.id}`} className="block truncate font-medium text-gray-950 hover:text-primary-600">{b.name}</Link>
                        <p className="text-xs text-gray-500">{b.course} · starts {formatDay(b.start)}</p>
                      </div>
                      <div className="w-28 text-right">
                        <p className={cx("text-xs tabular-nums", fill < 50 ? "text-rose-600" : "text-gray-600")}>{b.filled} / {b.capacity} seats</p>
                        <div className="mt-1 h-1.5 rounded-full bg-gray-100"><div className={cx("h-1.5 rounded-full", fill < 50 ? "bg-rose-400" : "bg-primary-500")} style={{ width: `${Math.min(100, fill)}%` }} /></div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title="Most overdue" bodyClassName="p-0">
            {owing.length === 0 ? (
              <p className="px-6 py-5 text-sm text-gray-500">No overdue fees.</p>
            ) : (
              <ul className="divide-y divide-gray-950/5 text-sm">
                {owing.map((s) => {
                  const msg = `Hi ${s.name.split(" ")[0]}, a gentle reminder from ${academyName}: ${formatINR(s.balance)} of your fee is overdue. Please pay at the desk or reply for a payment link. Thank you!`;
                  return (
                    <li key={s.studentId} className="flex items-center gap-4 px-6 py-3">
                      <div className="min-w-0 flex-1">
                        <Link href={`/admin/students/${s.studentId}?tab=fees`} className="block truncate font-medium text-gray-950 hover:text-primary-600">{s.name}</Link>
                        <p className="text-xs text-gray-500">{s.course} · {formatPhone(s.phone)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium tabular-nums text-rose-700">{formatINR(s.balance)}</p>
                        <p className="text-xs text-gray-500">{s.days} day{s.days === 1 ? "" : "s"} late</p>
                      </div>
                      <a href={`https://wa.me/${phoneDigits(s.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" title="Remind on WhatsApp" aria-label={`Remind ${s.name} on WhatsApp`} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-green-600">
                        <ChatBubbleLeftRightIcon className="size-5" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}
