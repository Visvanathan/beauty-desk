import type { Metadata } from "next";
import { CalculatorIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { addDays, formatDay, isIsoDate, todayIso, zonedToUtc } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { Badge, Card, cx, Input, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { CloseDayForm, ConfirmDayAction } from "@/components/fees/fee-actions";
import { feesNav } from "../nav";

export const metadata: Metadata = { title: "Cash book" };

/**
 * Cash book and day close (docs § 8 Payments): cash taken per staff member per day. At the end of
 * the day the desk counts the cash; the accountant confirms. Differences are logged.
 */
export default async function CashBookPage({ searchParams }: PageProps<"/admin/fees/cash-book">) {
  const me = await requireStaff("fees.view");
  const sp = await searchParams;
  const tz = (await getSettings()).timezone;
  const today = todayIso(tz);
  const day = typeof sp.date === "string" && isIsoDate(sp.date) && sp.date <= today ? sp.date : today;
  const scope = branchScope(me);
  const from = zonedToUtc(day, "00:00", tz);
  const to = new Date(from.getTime() + 86_400_000);
  const [cash, closes, branches] = await Promise.all([
    db.payment.groupBy({ by: ["branchId", "receivedById"], where: { mode: "CASH", voidedAt: null, receivedAt: { gte: from, lt: to }, ...(scope && { branchId: { in: scope } }) }, _sum: { amount: true }, _count: true }),
    db.cashDayClose.findMany({ where: { date: new Date(`${day}T00:00:00Z`), ...(scope && { branchId: { in: scope } }) } }),
    db.branch.findMany({ where: { isActive: true, ...(scope && { id: { in: scope } }) }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);
  const staffIds = [...new Set([...cash.map((c) => c.receivedById), ...closes.flatMap((c) => [c.staffId, c.confirmedById])].filter((x): x is number => !!x))];
  const names = new Map((staffIds.length ? await db.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : []).map((s) => [s.id, s.name]));
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  // one row per branch + staff member who took cash or closed the day
  const keys = new Map<string, { branchId: number; staffId: number | null }>();
  for (const c of cash) keys.set(`${c.branchId}:${c.receivedById}`, { branchId: c.branchId, staffId: c.receivedById });
  for (const c of closes) keys.set(`${c.branchId}:${c.staffId}`, { branchId: c.branchId, staffId: c.staffId });
  const rows = [...keys.values()].map((k) => {
    const taken = cash.find((c) => c.branchId === k.branchId && c.receivedById === k.staffId);
    const close = closes.find((c) => c.branchId === k.branchId && c.staffId === k.staffId);
    return { ...k, taken: toNumber(taken?._sum.amount), count: taken?._count ?? 0, close };
  });
  const myBranches = branches.filter((b) => !me.branches.length || me.branches.some((x) => x.branchId === b.id));
  const mine = rows.filter((r) => r.staffId === me.id);
  const myClose = mine.find((r) => r.close)?.close ?? null;
  const canConfirm = can(me, "fees.delete");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Fees", href: "/admin/fees/collect" }, { label: "Cash book" }]} title="Cash book" description="Cash taken at the desk per person per day, and the day-end count." />
      <ClusterLayout items={await feesNav(me)}>
        <form className="flex items-center gap-2">
          <a href={`/admin/fees/cash-book?date=${addDays(day, -1)}`} className="rounded-lg px-3 py-2 text-sm font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">‹</a>
          <Input type="date" name="date" defaultValue={day} max={today} aria-label="Day" className="w-44" />
          <button className="rounded-lg px-3 py-2 text-sm font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Show</button>
          {day < today && <a href={`/admin/fees/cash-book?date=${addDays(day, 1)}`} className="rounded-lg px-3 py-2 text-sm font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">›</a>}
          <span className="ml-2 text-sm text-gray-600">{formatDay(day, { year: true })}</span>
        </form>

        {day === today && can(me, "fees.edit") && myBranches.length > 0 && (
          <Card icon={CalculatorIcon} title="Close your day" description={myClose?.confirmedAt ? "Confirmed by the accountant." : "Count the cash in your drawer and enter it."}>
            {myClose?.confirmedAt ? (
              <p className="text-sm text-gray-600">Counted {formatINR(myClose.counted)} against {formatINR(myClose.expected)}.</p>
            ) : (
              <CloseDayForm branches={myBranches} today={today} expected={mine.reduce((a, r) => a + r.taken, 0)} closedCount={myClose ? toNumber(myClose.counted) : null} />
            )}
          </Card>
        )}

        <Table head={["Branch", "Staff", "Cash payments", "Cash taken", "Counted", "Difference", "Status"]} empty={rows.length ? undefined : "No cash taken on this day"} emptyIcon={CalculatorIcon}>
          {rows.map((r) => {
            const diff = r.close ? toNumber(r.close.difference) : null;
            return (
              <tr key={`${r.branchId}:${r.staffId}`}>
                <td className="text-gray-600">{branchName.get(r.branchId) ?? "—"}</td>
                <td className="font-medium">{r.staffId ? names.get(r.staffId) : "—"}</td>
                <td className="text-gray-600">{r.count}</td>
                <td className="font-semibold">{formatINR(r.taken)}</td>
                <td>{r.close ? formatINR(r.close.counted) : "—"}</td>
                <td className={cx(diff !== null && diff < 0 && "font-semibold text-red-600", diff !== null && diff > 0 && "font-semibold text-amber-700")}>
                  {diff === null ? "—" : diff === 0 ? "Matches" : formatINR(diff)}
                  {r.close?.note && <p className="text-xs font-normal whitespace-normal text-gray-500">{r.close.note}</p>}
                </td>
                <td>
                  {r.close?.confirmedAt ? (
                    <Badge tone="green">Confirmed{r.close.confirmedById ? ` by ${names.get(r.close.confirmedById)?.split(" ")[0]}` : ""}</Badge>
                  ) : r.close ? (
                    canConfirm && (r.staffId !== me.id || me.role.isOwner) ? <ConfirmDayAction closeId={r.close.id} /> : <Badge tone="amber">Counted</Badge>
                  ) : (
                    <Badge>Not closed</Badge>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
