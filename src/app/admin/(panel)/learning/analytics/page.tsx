import type { Metadata } from "next";
import Link from "next/link";
import { ChartBarIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { requireStaff } from "@/modules/team/access";
import { round2 } from "@/modules/fees/rules";
import type { OrderItem } from "@/modules/learning/checkout";
import { completionFunnel, dropOff, formatDuration } from "@/modules/learning/rules";
import { PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../nav";

export const metadata: Metadata = { title: "Learning analytics" };

const PERIODS = [
  { key: "30", label: "30 days", days: 30 },
  { key: "90", label: "90 days", days: 90 },
  { key: "365", label: "12 months", days: 365 },
  { key: "all", label: "All time", days: 0 },
] as const;

/**
 * Online learning analytics (docs/modules/02-online-learning.md § 11, § 13): sales by course
 * (bundles shared by each course's part of the price), and per course the completion funnel, the
 * lesson where most students stop, average watch % and time watched.
 */
export default async function LearningAnalyticsPage({ searchParams }: PageProps<"/admin/learning/analytics">) {
  await requireStaff("learning.view");
  const sp = await searchParams;
  const period = PERIODS.find((p) => p.key === sp.period) ?? PERIODS[0];
  const now = new Date();
  const since = period.days ? new Date(now.getTime() - period.days * 86_400_000) : null;

  // ── Sales ──
  const [orders, refunds] = await Promise.all([
    db.onlineOrder.findMany({ where: { status: { in: ["PAID", "REFUNDED"] }, ...(since && { paidAt: { gte: since } }) }, select: { status: true, total: true, courseId: true, items: true, bundleId: true } }),
    db.onlineOrder.aggregate({ where: { status: "REFUNDED", ...(since && { refundedAt: { gte: since } }) }, _sum: { total: true }, _count: true }),
  ]);
  const paidOrders = orders.filter((o) => o.status === "PAID");
  const revenue = round2(paidOrders.reduce((a, o) => a + toNumber(o.total), 0));
  const sales = new Map<number, { orders: number; revenue: number; viaBundle: number }>();
  for (const o of paidOrders) {
    const items = Array.isArray(o.items) && o.items.length ? (o.items as OrderItem[]) : [{ courseId: o.courseId, fee: toNumber(o.total), registrationFee: 0, discount: 0 } as OrderItem];
    const net = items.map((i) => Math.max(0, i.fee + i.registrationFee - i.discount));
    const sum = net.reduce((a, b) => a + b, 0);
    items.forEach((i, k) => {
      const row = sales.get(i.courseId) ?? { orders: 0, revenue: 0, viaBundle: 0 };
      row.orders += 1;
      if (o.bundleId) row.viaBundle += 1;
      row.revenue = round2(row.revenue + (sum > 0 ? (toNumber(o.total) * net[k]) / sum : 0));
      sales.set(i.courseId, row);
    });
  }

  // ── Completion per course ──
  const courses = await db.course.findMany({ where: { sections: { some: {} } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const names = new Map(courses.map((c) => [c.id, c.name]));
  const enrolments = await db.enrolment.findMany({
    where: { courseId: { in: courses.map((c) => c.id) }, status: { notIn: ["PENDING", "TRANSFERRED"] }, OR: [{ mode: { in: ["ONLINE", "HYBRID"] } }, { course: { onlineForOffline: true } }], ...(since && { createdAt: { gte: since } }) },
    select: { id: true, courseId: true },
  });
  const lessons = await db.lesson.findMany({
    where: { section: { courseId: { in: courses.map((c) => c.id) } } },
    orderBy: [{ section: { sortOrder: "asc" } }, { sectionId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, title: true, kind: true, isRequired: true, section: { select: { courseId: true } } },
  });
  const progress = enrolments.length
    ? await db.lessonProgress.findMany({ where: { enrolmentId: { in: enrolments.map((e) => e.id) } }, select: { enrolmentId: true, lessonId: true, completedAt: true, watchedPercent: true, watchedSec: true } })
    : [];
  const lessonTitle = new Map(lessons.map((l) => [l.id, l.title]));
  const videoLessons = new Set(lessons.filter((l) => l.kind === "VIDEO").map((l) => l.id));
  const doneBy = new Map<number, Set<number>>();
  const watchBy = new Map<number, number>();
  const videoPct = new Map<number, number[]>();
  const enrolmentCourse = new Map(enrolments.map((e) => [e.id, e.courseId]));
  for (const p of progress) {
    if (p.completedAt) doneBy.set(p.enrolmentId, (doneBy.get(p.enrolmentId) ?? new Set()).add(p.lessonId));
    const c = enrolmentCourse.get(p.enrolmentId)!;
    watchBy.set(c, (watchBy.get(c) ?? 0) + (p.watchedSec ?? 0));
    if (videoLessons.has(p.lessonId)) videoPct.set(c, [...(videoPct.get(c) ?? []), p.watchedPercent]);
  }

  const perCourse = courses.map((c) => {
    const required = lessons.filter((l) => l.section.courseId === c.id && l.isRequired).map((l) => l.id);
    const mine = enrolments.filter((e) => e.courseId === c.id);
    const sets = mine.map((e) => doneBy.get(e.id) ?? new Set<number>());
    const percents = sets.map((s) => (required.length ? Math.floor((required.filter((id) => s.has(id)).length / required.length) * 100) : 0));
    const vp = videoPct.get(c.id) ?? [];
    return {
      id: c.id,
      name: c.name,
      funnel: completionFunnel(percents),
      average: percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : 0,
      watchPercent: vp.length ? Math.round(vp.reduce((a, b) => a + b, 0) / vp.length) : null,
      watchSec: watchBy.get(c.id) ?? 0,
      stops: dropOff(required, sets.filter((s) => required.some((id) => !s.has(id)))).slice(0, 3),
    };
  });
  const selected = perCourse.find((c) => c.id === Number(sp.course)) ?? perCourse.find((c) => c.funnel[0].count > 0) ?? perCourse[0];
  const href = (q: Record<string, string>) => `/admin/learning/analytics?${new URLSearchParams({ period: period.key, ...(selected && { course: String(selected.id) }), ...q })}`;

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Analytics" }]} title="Learning analytics" description="Sales, completion and where students stop. Enrolments counted from the start of the period." />
      <ClusterLayout items={await learningNav()}>
        <nav className="flex flex-wrap gap-2 text-sm">
          {PERIODS.map((p) => (
            <Link key={p.key} href={href({ period: p.key })} className={`rounded-full px-3 py-1 ${p.key === period.key ? "bg-primary-50 font-semibold text-primary-700" : "text-gray-600 hover:bg-gray-100"}`}>{p.label}</Link>
          ))}
        </nav>

        <div className="grid gap-4 sm:grid-cols-4">
          {[
            { label: "Paid orders", value: String(paidOrders.length) },
            { label: "Revenue", value: formatINR(revenue) },
            { label: "Average order", value: paidOrders.length ? formatINR(round2(revenue / paidOrders.length)) : "—" },
            { label: "Refunded", value: `${refunds._count} · ${formatINR(refunds._sum.total ?? 0)}` },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{k.label}</p>
              <p className="mt-1 text-xl font-semibold text-gray-950">{k.value}</p>
            </div>
          ))}
        </div>

        <Table head={["Course", "Sold", "Of which in bundles", "Revenue"]} empty={sales.size ? undefined : "No sales in this period"} emptyIcon={ChartBarIcon}>
          {[...sales.entries()].sort((a, b) => b[1].revenue - a[1].revenue).map(([courseId, s]) => (
            <tr key={courseId}>
              <td className="font-medium">{names.get(courseId) ?? `Course #${courseId}`}</td>
              <td>{s.orders}</td>
              <td className="text-gray-600">{s.viaBundle || "—"}</td>
              <td className="font-semibold">{formatINR(s.revenue)}</td>
            </tr>
          ))}
        </Table>

        <Table head={["Course", "Enrolled", "Finished", "Average progress", "Video watched", "Time watched", "Most stop at"]} empty={perCourse.length ? undefined : "No courses with online lessons"} emptyIcon={ChartBarIcon}>
          {perCourse.map((c) => (
            <tr key={c.id} className={selected?.id === c.id ? "bg-primary-50/40" : ""}>
              <td><Link href={href({ course: String(c.id) })} className="font-medium hover:text-primary-600">{c.name}</Link></td>
              <td>{c.funnel[0].count}</td>
              <td>{c.funnel[5].count}</td>
              <td>{c.funnel[0].count ? `${c.average}%` : "—"}</td>
              <td>{c.watchPercent !== null ? `${c.watchPercent}%` : "—"}</td>
              <td className="text-gray-600">{formatDuration(c.watchSec) || "—"}</td>
              <td className="max-w-56 truncate text-gray-600">{c.stops[0] ? `${lessonTitle.get(c.stops[0].lessonId)} (${c.stops[0].students})` : "—"}</td>
            </tr>
          ))}
        </Table>

        {selected && selected.funnel[0].count > 0 && (
          <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
            <h2 className="font-semibold text-gray-950">{selected.name}: completion funnel</h2>
            <div className="mt-4 space-y-2">
              {selected.funnel.map((s) => {
                const pct = Math.round((s.count / selected.funnel[0].count) * 100);
                return (
                  <div key={s.label} className="grid grid-cols-[90px_1fr_80px] items-center gap-3 text-sm">
                    <span className="text-gray-600">{s.label}</span>
                    <div className="h-5 overflow-hidden rounded bg-gray-100"><div className="h-full rounded bg-primary-600" style={{ width: `${pct}%` }} /></div>
                    <span className="text-right tabular-nums text-gray-700">{s.count} · {pct}%</span>
                  </div>
                );
              })}
            </div>
            {selected.stops.length > 0 && (
              <>
                <h3 className="mt-6 text-sm font-semibold text-gray-950">Where unfinished students are stuck</h3>
                <ol className="mt-2 space-y-1 text-sm text-gray-700">
                  {selected.stops.map((s) => <li key={s.lessonId}>{lessonTitle.get(s.lessonId)} <span className="text-gray-500">· {s.students} student{s.students === 1 ? "" : "s"}</span></li>)}
                </ol>
              </>
            )}
          </section>
        )}
      </ClusterLayout>
    </>
  );
}
