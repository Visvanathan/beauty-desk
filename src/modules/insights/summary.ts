import "server-only";
import { todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import type { StaffWithRole } from "@/modules/team/access";
import { academyCounts, expensesIn, insightScope, moneyIn, STREAMS, topOverdue, unpaidInstalments, type Stream } from "./service";
import { percentOf, PERIODS, periodRange, profit } from "./rules";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * The founder dashboard's headline numbers for one period, as plain data (staff app dashboard and
 * the AI assistant). Callers check "Dashboard money" first; the staff member's branches apply.
 */
export async function businessSummary(me: StaffWithRole, periodKey: string, custom?: { from?: string | null; to?: string | null }) {
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = todayIso(tz);
  const period = periodRange(periodKey, new Date(), tz, custom);
  const { scope } = await insightScope(me, null);
  const [counts, money, spent, dues] = await Promise.all([
    academyCounts(period, scope),
    moneyIn(period, scope, tz),
    expensesIn(period, scope),
    settings.feature_academy ? unpaidInstalments(scope, today) : [],
  ]);
  const byStream = Object.fromEntries((Object.keys(STREAMS) as Stream[]).map((k) => [k, 0])) as Record<Stream, number>;
  for (const r of money) byStream[r.stream] += r.amount;
  const collected = round2(money.reduce((n, r) => n + r.amount, 0));
  const expenses = round2(spent.reduce((n, e) => n + e.amount, 0));
  const overdue = dues.filter((d) => d.due < today);
  return {
    period: { key: period.key, label: PERIODS[period.key], from: period.fromIso, to: period.toIso },
    enquiries: counts.enquiries,
    admissions: counts.admissions,
    conversion_percent: percentOf(counts.won, counts.enquiries),
    collected,
    collected_by_stream: Object.fromEntries(Object.entries(byStream).map(([k, v]) => [k, round2(v)])),
    expenses,
    profit: profit(collected, expenses),
    fees_overdue: round2(overdue.reduce((n, d) => n + d.balance, 0)),
    fees_due_today: round2(dues.filter((d) => d.due === today).reduce((n, d) => n + d.balance, 0)),
    most_overdue: topOverdue(dues, today, 5),
  };
}
