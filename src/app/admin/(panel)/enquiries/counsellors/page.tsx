import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { UserGroupIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { addDays, zonedIsoDate, zonedToUtc } from "@/lib/dates";
import { requireStaff } from "@/modules/team/access";
import { canAssign, counsellors, leadWhere } from "@/modules/crm/service";
import { getSettings } from "@/modules/settings/service";
import { conversionRate } from "@/modules/crm/rules";
import { Alert, Badge, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { enquiriesNav } from "../nav";
import { AwayForm } from "../lead-forms";

export const metadata: Metadata = { title: "Counsellors" };

const RULES: Record<string, string> = {
  round_robin: "New enquiries go round robin to the counsellors below.",
  branch: "New enquiries go round robin to the counsellors of the enquiry's branch.",
  manual: "New enquiries wait unassigned until a manager gives them out.",
};

export default async function CounsellorsPage() {
  const me = await requireStaff("enquiries.view");
  if (!canAssign(me)) forbidden();
  const settings = await getSettings();
  const tz = settings.timezone;
  const now = new Date();
  const today = zonedIsoDate(now, tz);
  const endOfToday = zonedToUtc(addDays(today, 1), "00:00", tz);
  const monthStart = zonedToUtc(`${today.slice(0, 8)}01`, "00:00", tz);
  const scope = leadWhere(me);

  const list = await counsellors();
  const ids = list.map((c) => c.id);
  const count = (where: object) => db.lead.groupBy({ by: ["ownerId"], where: { AND: [scope, { ownerId: { in: ids } }, where] }, _count: true });
  const [open, due, newThisMonth, wonThisMonth, calls, firstContacts, unassigned] = await Promise.all([
    count({ stage: { isWon: false, isLost: false } }),
    count({ stage: { isWon: false, isLost: false }, nextFollowUpAt: { lt: endOfToday } }),
    count({ createdAt: { gte: monthStart } }),
    count({ stage: { isWon: true }, stageChangedAt: { gte: monthStart } }),
    db.leadActivity.groupBy({ by: ["staffId"], where: { kind: "CALL", staffId: { in: ids }, createdAt: { gte: monthStart } }, _count: true }),
    db.lead.findMany({ where: { AND: [scope, { ownerId: { in: ids } }, { createdAt: { gte: monthStart } }, { firstContactedAt: { not: null } }] }, select: { ownerId: true, createdAt: true, firstContactedAt: true } }),
    db.lead.count({ where: { AND: [scope, { ownerId: null }, { stage: { isWon: false, isLost: false } }] } }),
  ]);
  const by = (rows: { ownerId: number | null; _count: number }[]) => new Map(rows.map((r) => [r.ownerId, r._count]));
  const [openBy, dueBy, newBy, wonBy] = [by(open), by(due), by(newThisMonth), by(wonThisMonth)];
  const callsBy = new Map(calls.map((r) => [r.staffId, r._count]));
  const responseBy = new Map<number, number[]>();
  for (const l of firstContacts) responseBy.set(l.ownerId!, [...(responseBy.get(l.ownerId!) ?? []), (l.firstContactedAt!.getTime() - l.createdAt.getTime()) / 60_000]);
  const median = (xs: number[] = []) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
  const mins = (m: number | null) => (m === null ? "—" : m < 60 ? `${Math.round(m)} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`);

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Enquiries", href: "/admin/enquiries" }, { label: "Counsellors" }]} title="Counsellors" description={RULES[settings.enquiry_assignment] ?? RULES.round_robin} />
      <ClusterLayout items={enquiriesNav(me)}>
        {unassigned > 0 && (
          <Alert tone="amber">
            {unassigned} open lead{unassigned === 1 ? " is" : "s are"} not assigned. <Link href="/admin/enquiries?owner=none" className="font-semibold underline">Assign them</Link>
          </Alert>
        )}
        <Table
          head={["Counsellor", "Open leads", "Due today", "New this month", "Calls this month", "First call (median)", "Admitted this month", "Away until"]}
          empty={list.length ? undefined : "No counsellors"}
          emptyText="Counsellors are active staff with a role that edits enquiries and sees only its own records, like the built-in Counsellor role. Add them in Team."
          emptyIcon={UserGroupIcon}
        >
          {list.map((c) => {
            const away = c.leadsPausedUntil && c.leadsPausedUntil > now;
            return (
              <tr key={c.id}>
                <td>
                  <Link href={`/admin/enquiries?owner=${c.id}`} className="font-medium hover:text-primary-600">{c.name}</Link>
                  {away && <span className="ml-2"><Badge tone="amber">Away</Badge></span>}
                </td>
                <td>{openBy.get(c.id) ?? 0}</td>
                <td className={(dueBy.get(c.id) ?? 0) > 0 ? "font-medium text-red-600" : "text-gray-600"}>{dueBy.get(c.id) ?? 0}</td>
                <td className="text-gray-600">{newBy.get(c.id) ?? 0}</td>
                <td className="text-gray-600">{callsBy.get(c.id) ?? 0}</td>
                <td className="text-gray-600">{mins(median(responseBy.get(c.id)))}</td>
                <td className="text-gray-600">
                  {wonBy.get(c.id) ?? 0}
                  {(newBy.get(c.id) ?? 0) > 0 && <span className="ml-1 text-xs text-gray-400">({conversionRate(wonBy.get(c.id) ?? 0, newBy.get(c.id) ?? 0)}%)</span>}
                </td>
                <td>
                  <AwayForm staffId={c.id} until={away ? zonedIsoDate(c.leadsPausedUntil!, tz) : ""} />
                </td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
