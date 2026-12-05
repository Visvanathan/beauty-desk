import "server-only";
import { addDays } from "@/lib/dates";
import { PAYMENT_MODES } from "@/modules/fees/rules";
import { PAID_VIA } from "@/modules/expenses/service";
import { academyCounts, coursePerformance, expensesIn, gstIn, moneyIn, STREAMS, unpaidInstalments, type Scope, type Stream } from "./service";
import { AGEING_BUCKETS, ageingTotals, addMonths, margin, monthLabel, monthsIn, percentOf, profit, type Period } from "./rules";

/**
 * The reports (docs/modules/05-founder-dashboard.md § 9) as plain tables, so the page and the
 * CSV export show exactly the same numbers.
 */

export type ColumnKind = "text" | "money" | "count" | "percent";
export type ReportTable = {
  title: string;
  description?: string;
  columns: { label: string; kind: ColumnKind }[];
  rows: (string | number)[][];
  /** a totals row, added up from the rows (text and percent columns are given) */
  totals?: (string | number)[];
};

export const REPORTS = {
  revenue: { label: "Revenue", help: "Money collected by stream, payment mode and month" },
  profit: { label: "Expenses and profit", help: "Collected minus expenses, by month, category and branch" },
  courses: { label: "Course performance", help: "Admissions, revenue, trainer cost and margin per course" },
  dues: { label: "Pending fees", help: "Ageing, upcoming dues and the 3-month forecast" },
  gst: { label: "GST summary", help: "GST collected and GST paid on expenses, for the accountant" },
} as const;
export type ReportKey = keyof typeof REPORTS;
export const isReportKey = (k: unknown): k is ReportKey => typeof k === "string" && k in REPORTS;

const col = (label: string, kind: ColumnKind = "text") => ({ label, kind });
const sum = (rows: (string | number)[][], i: number) => rows.reduce((n, r) => n + (typeof r[i] === "number" ? (r[i] as number) : 0), 0);
const modeLabel = (m: string) => PAYMENT_MODES[m as keyof typeof PAYMENT_MODES] ?? PAID_VIA[m as keyof typeof PAID_VIA] ?? m;

export async function buildReport(key: ReportKey, p: Period, s: Scope, ctx: { tz: string; today: string; branches: { id: number; name: string }[] }): Promise<ReportTable[]> {
  const streams = (Object.keys(STREAMS) as Stream[]).filter((k) => k !== "bookings" || s.bookings);

  if (key === "revenue") {
    const money = await moneyIn(p, s, ctx.tz);
    const total = money.reduce((n, r) => n + r.amount, 0);
    const byStream = streams.map((k) => {
      const v = money.filter((r) => r.stream === k).reduce((n, r) => n + r.amount, 0);
      return [STREAMS[k], v, percentOf(v, total)];
    });
    const modes = [...new Set(money.map((r) => r.mode))];
    const byMode = modes.map((m) => [modeLabel(m), money.filter((r) => r.mode === m).reduce((n, r) => n + r.amount, 0)]).sort((a, b) => (b[1] as number) - (a[1] as number));
    const refunds = money.filter((r) => r.amount < 0);
    const months = monthsIn(p.fromIso, p.toIso).map((m) => {
      const inMonth = money.filter((r) => r.day.startsWith(m));
      const cells = streams.map((k) => inMonth.filter((r) => r.stream === k).reduce((n, r) => n + r.amount, 0));
      return [monthLabel(m), ...cells, cells.reduce((a, b) => a + b, 0)];
    });
    return [
      {
        title: "By stream",
        description: `Collected = payments received less refunds paid; voided receipts left out.${s.bookings ? " Bookings count bill totals less the part paid by gift voucher." : " Bookings bills have no branch, so they show only for all branches."}`,
        columns: [col("Stream"), col("Collected", "money"), col("Share", "percent")],
        rows: byStream,
        totals: ["Total", total, 100],
      },
      { title: "By payment mode", columns: [col("Mode"), col("Amount", "money")], rows: byMode, totals: ["Total", total] },
      { title: "Month by month", columns: [col("Month"), ...streams.map((k) => col(STREAMS[k], "money")), col("Total", "money")], rows: months, totals: ["Total", ...streams.map((_, i) => sum(months, i + 1)), total] },
      { title: "Refunds in the period", columns: [col("Refunds"), col("Amount", "money")], rows: [["Refunds paid", -refunds.reduce((n, r) => n + r.amount, 0)], ["Number of refunds", refunds.length]] },
    ];
  }

  if (key === "profit") {
    const [money, spent] = await Promise.all([moneyIn(p, s, ctx.tz), expensesIn(p, s)]);
    const months = monthsIn(p.fromIso, p.toIso).map((m) => {
      const got = money.filter((r) => r.day.startsWith(m)).reduce((n, r) => n + r.amount, 0);
      const out = spent.filter((e) => e.day.startsWith(m)).reduce((n, e) => n + e.amount, 0);
      return [monthLabel(m), got, out, profit(got, out)];
    });
    const totalOut = spent.reduce((n, e) => n + e.amount, 0);
    const cats = [...spent.reduce((m, e) => m.set(e.category, [(m.get(e.category)?.[0] ?? 0) + e.amount, (m.get(e.category)?.[1] ?? 0) + e.gst]), new Map<string, [number, number]>())]
      .sort((a, b) => b[1][0] - a[1][0])
      .map(([name, [amount, gst]]) => [name, amount, gst, percentOf(amount, totalOut)]);
    const tables: ReportTable[] = [
      {
        title: "Month by month",
        description: "Cash basis: money collected less expenses paid. A management view, not accounting.",
        columns: [col("Month"), col("Collected", "money"), col("Expenses", "money"), col("Profit", "money")],
        rows: months,
        totals: ["Total", sum(months, 1), sum(months, 2), sum(months, 3)],
      },
      { title: "Expenses by category", columns: [col("Category"), col("Amount", "money"), col("GST in it", "money"), col("Share", "percent")], rows: cats, totals: ["Total", totalOut, sum(cats, 2), 100] },
    ];
    if (!s.branchIds && ctx.branches.length > 1) {
      // payments know their branch; refunds and bills are matched the same way in moneyIn's branch filter
      const byBranch = await Promise.all(
        ctx.branches.map(async (b) => {
          const one: Scope = { branchIds: [b.id], bookings: false };
          const [m, e] = await Promise.all([moneyIn(p, one, ctx.tz), expensesIn(p, one)]);
          const got = m.reduce((n, r) => n + r.amount, 0);
          const out = e.reduce((n, x) => n + x.amount, 0);
          return [b.name, got, out, profit(got, out)];
        }),
      );
      const bookings = money.filter((r) => r.stream === "bookings").reduce((n, r) => n + r.amount, 0);
      const academyWide = spent.filter((e) => !e.branch).reduce((n, e) => n + e.amount, 0);
      if (bookings || academyWide) byBranch.push(["Not tied to a branch (bookings, academy-wide costs)", bookings, academyWide, profit(bookings, academyWide)]);
      tables.push({ title: "By branch", columns: [col("Branch"), col("Collected", "money"), col("Expenses", "money"), col("Profit", "money")], rows: byBranch, totals: ["Total", sum(byBranch, 1), sum(byBranch, 2), sum(byBranch, 3)] });
    }
    return tables;
  }

  if (key === "courses") {
    const [list, counts] = await Promise.all([coursePerformance(p, s, new Date(), ctx.tz), academyCounts(p, s)]);
    const rows = list
      .filter((c) => c.admissions || c.revenue || c.cost || c.openBatches)
      .sort((a, b) => b.revenue - a.revenue)
      .map((c) => {
        const m = margin(c.revenue, c.cost);
        return [c.name, c.admissions, Math.round(c.averageFee), c.discount, c.revenue, c.cost, m.margin, m.percent, c.openBatches, c.capacity ? `${c.filled} / ${c.capacity} (${percentOf(c.filled, c.capacity)}%)` : "—"];
      });
    return [
      {
        title: "Courses",
        description: `Revenue = course fees collected in the period. Trainer cost follows each trainer's pay: per class or hour for classes held, each month's salary shared by the hours taught that month, per batch for batches ended, % of fees collected. ${counts.enquiries} enquiries and ${counts.admissions} admissions in the period.`,
        columns: [col("Course"), col("Admissions", "count"), col("Average fee", "money"), col("Discounts", "money"), col("Revenue", "money"), col("Trainer cost", "money"), col("Margin", "money"), col("Margin %", "percent"), col("Open batches", "count"), col("Seats filled")],
        rows,
        totals: ["Total", sum(rows, 1), "", sum(rows, 3), sum(rows, 4), sum(rows, 5), sum(rows, 6), margin(sum(rows, 4), sum(rows, 5)).percent, sum(rows, 8), ""],
      },
    ];
  }

  if (key === "dues") {
    const all = await unpaidInstalments(s, ctx.today, addDays(ctx.today, 92));
    const overdue = all.filter((r) => r.due < ctx.today);
    const buckets = ageingTotals(overdue);
    const within = (days: number) => all.filter((r) => r.due >= ctx.today && r.due <= addDays(ctx.today, days)).reduce((n, r) => n + r.balance, 0);
    const forecast = [0, 1, 2].map((i) => {
      const m = addMonths(ctx.today.slice(0, 7), i);
      const due = all.filter((r) => r.due >= ctx.today && r.due.startsWith(m)).reduce((n, r) => n + r.balance, 0);
      return [monthLabel(m), due];
    });
    const students = [...overdue.reduce((m, r) => {
      const cur = m.get(r.studentId) ?? [r.name, r.phone, r.course, 0, 0];
      cur[3] = (cur[3] as number) + r.balance;
      cur[4] = Math.max(cur[4] as number, r.days);
      return m.set(r.studentId, cur);
    }, new Map<number, (string | number)[]>()).values()].sort((a, b) => (b[3] as number) - (a[3] as number));
    return [
      { title: "Ageing of overdue fees", description: "Unpaid instalments past their due date, by days overdue. Pending fees are not limited by the period.", columns: [col("Overdue by"), col("Amount", "money")], rows: AGEING_BUCKETS.map((b, i) => [b, buckets[i]]), totals: ["Total overdue", buckets.reduce((a, b) => a + b, 0)] },
      { title: "Coming due", columns: [col("When"), col("Amount", "money")], rows: [["Due today", within(0)], ["Next 7 days", within(7)], ["Next 30 days", within(30)]] },
      { title: "Forecast", description: "Instalments falling due from today, by month (what is still unpaid).", columns: [col("Month"), col("Due", "money")], rows: forecast, totals: ["Total", sum(forecast, 1)] },
      { title: "Students with overdue fees", columns: [col("Student"), col("Phone"), col("Course"), col("Overdue", "money"), col("Days overdue", "count")], rows: students, totals: ["Total", "", "", sum(students, 3), ""] },
    ];
  }

  // gst
  const [g, spent] = await Promise.all([gstIn(p, s), expensesIn(p, s)]);
  const line = (label: string, x: { taxable: number; cgst: number; sgst: number; igst: number }) => [label, x.taxable, x.cgst, x.sgst, x.igst, x.cgst + x.sgst + x.igst];
  const rows = [line("Fee receipts and online sales", g.receipts), ...(s.bookings ? [line("Bookings bills", g.bookings)] : [])];
  const input = spent.reduce((n, e) => n + e.gst, 0);
  return [
    {
      title: "GST collected (output)",
      description: "From receipts not voided and bookings bills made in the period. Bookings bills are split equally into CGST and SGST.",
      columns: [col("From"), col("Taxable", "money"), col("CGST", "money"), col("SGST", "money"), col("IGST", "money"), col("Total GST", "money")],
      rows,
      totals: ["Total", sum(rows, 1), sum(rows, 2), sum(rows, 3), sum(rows, 4), sum(rows, 5)],
    },
    { title: "GST paid on expenses (input)", description: "The GST typed on each confirmed expense.", columns: [col(""), col("Amount", "money")], rows: [["GST on expenses", input], ["Collected less paid", sum(rows, 5) - input]] },
  ];
}
