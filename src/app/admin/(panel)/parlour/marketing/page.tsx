import type { Metadata } from "next";
import Link from "next/link";
import { ChatBubbleOvalLeftEllipsisIcon, UsersIcon } from "@heroicons/react/24/outline";
import { forbidden } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { formatPhone, phoneDigits } from "@/modules/crm/rules";
import { personalise } from "@/modules/parlour/rules";
import { Button, Card, Field, PageHeader, Select, Table, Textarea } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { parlourNav } from "../nav";

export const metadata: Metadata = { title: "Marketing" };

const GROUPS = {
  lapsed: "Haven't come back in a while",
  membership: "Membership ends in the next 30 days",
  package: "Have package sessions left",
  all: "All clients who have visited",
} as const;
type Group = keyof typeof GROUPS;
const DAYS = [30, 60, 90, 180];
const LIMIT = 200;

type Row = { id: number; name: string; phone: string; note: string };

/**
 * Pick a group of clients and a message; each row opens WhatsApp with the message ready to send.
 * Nothing is sent automatically, so no WhatsApp templates or API are needed.
 */
export default async function ParlourMarketingPage({ searchParams }: PageProps<"/admin/parlour/marketing">) {
  const me = await requireStaff("parlour.view");
  if (me.role.ownRecordsOnly) forbidden();
  const settings = await getSettings();
  const sp = await searchParams;
  const group: Group = typeof sp.group === "string" && sp.group in GROUPS ? (sp.group as Group) : "lapsed";
  const days = DAYS.includes(Number(sp.days)) ? Number(sp.days) : 60;
  const message = (typeof sp.message === "string" && sp.message.trim() ? sp.message : settings.parlour_marketing_message).slice(0, 1000);
  const day = (d: Date) => formatDay(zonedIsoDate(d, settings.timezone), { year: true });
  const now = new Date();

  let rows: Row[] = [];
  if (group === "lapsed" || group === "all") {
    const visits = await db.parlourBill.groupBy({
      by: ["clientId"],
      _max: { createdAt: true },
      ...(group === "lapsed" && { having: { createdAt: { _max: { lt: new Date(now.getTime() - days * 86_400_000) } } } }),
      orderBy: { _max: { createdAt: "desc" } },
      take: LIMIT,
    });
    const clients = await db.client.findMany({ where: { id: { in: visits.map((v) => v.clientId) } }, select: { id: true, name: true, phone: true } });
    const byId = new Map(clients.map((c) => [c.id, c]));
    rows = visits.flatMap((v) => {
      const c = byId.get(v.clientId);
      return c ? [{ ...c, note: `Last visit ${day(v._max.createdAt!)}` }] : [];
    });
  } else {
    const plans = await db.clientPlan.findMany({
      where:
        group === "membership"
          ? { kind: "MEMBERSHIP", endsAt: { gt: now, lte: new Date(now.getTime() + 30 * 86_400_000) } }
          : { kind: "PACKAGE", endsAt: { gt: now }, sessionsUsed: { lt: db.clientPlan.fields.sessions } },
      orderBy: { endsAt: "asc" },
      take: LIMIT,
      include: { client: { select: { id: true, name: true, phone: true } } },
    });
    rows = plans.map((p) => ({
      ...p.client,
      note: group === "membership" ? `${p.name} ends ${day(p.endsAt)}` : `${p.name}: ${(p.sessions ?? 0) - p.sessionsUsed} left, till ${day(p.endsAt)}`,
    }));
  }

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Appointments", href: "/admin/parlour" }, { label: "Marketing" }]}
        title="Client marketing"
        description="Pick who to message and write the offer. Tap the WhatsApp button on each row; WhatsApp opens with the message ready, and you press send."
      />
      <ClusterLayout items={parlourNav(me)}>
        <Card>
          <form className="grid gap-4 sm:grid-cols-3">
            <Field label="Who">
              <Select name="group" defaultValue={group}>
                {Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Not seen for" help="Only for “Haven't come back”">
              <Select name="days" defaultValue={days}>
                {DAYS.map((d) => <option key={d} value={d}>{d} days or more</option>)}
              </Select>
            </Field>
            <div className="sm:col-span-3">
              <Field label="Message" help="{name} becomes the client's first name. The default is in Settings → Appointments.">
                <Textarea name="message" rows={3} defaultValue={message} maxLength={1000} />
              </Field>
            </div>
            <div><Button type="submit">Show clients</Button></div>
          </form>
        </Card>

        <Table head={["Client", "Phone", "", ""]} empty={rows.length ? undefined : "No clients in this group"} emptyIcon={UsersIcon}>
          {rows.map((r) => (
            <tr key={`${r.id}-${r.note}`}>
              <td><Link href={`/admin/parlour/clients/${r.id}`} className="font-medium text-primary-600">{r.name}</Link></td>
              <td className="text-gray-600">{formatPhone(r.phone)}</td>
              <td className="text-gray-600">{r.note}</td>
              <td className="text-right">
                <a href={`https://wa.me/${phoneDigits(r.phone)}?text=${encodeURIComponent(personalise(message, r.name))}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-green-700 ring-1 ring-gray-950/10 hover:bg-green-50">
                  <ChatBubbleOvalLeftEllipsisIcon className="size-5" /> WhatsApp
                </a>
              </td>
            </tr>
          ))}
        </Table>
        {rows.length === LIMIT && <p className="text-sm text-gray-500">Showing the first {LIMIT}.</p>}
      </ClusterLayout>
    </>
  );
}
