import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, formatTime, zonedIsoDate, zonedTime } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { APPOINTMENT_STATUS, billNumber, PAY_MODES, type PayMode } from "@/modules/parlour/rules";
import { Badge, Card, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { parlourNav } from "../../nav";
import { ClientPasswordForm } from "./client-password-form";

export const metadata: Metadata = { title: "Client" };

/** One client: contact, totals, packages / membership / vouchers bought, and their appointments and bills. */
export default async function ClientPage({ params }: PageProps<"/admin/parlour/clients/[id]">) {
  const me = await requireStaff("parlour.view");
  if (me.role.ownRecordsOnly) forbidden();
  const id = Number((await params).id);
  const client = Number.isInteger(id)
    ? await db.client.findUnique({
        where: { id },
        include: {
          appointments: { orderBy: { startsAt: "desc" }, take: 50, include: { service: true, stylist: { select: { name: true } } } },
          bills: { orderBy: { createdAt: "desc" }, take: 50, include: { lines: true } },
          plans: { orderBy: { endsAt: "desc" }, take: 20 },
          vouchers: { orderBy: { createdAt: "desc" }, take: 20 },
        },
      })
    : null;
  if (!client) notFound();
  const { timezone } = await getSettings();
  const spent = client.bills.reduce((a, b) => a + toNumber(b.total), 0);
  const now = new Date();
  const day = (d: Date) => formatDay(zonedIsoDate(d, timezone), { year: true });
  const when = (d: Date) => `${formatDay(zonedIsoDate(d, timezone), { year: true })}, ${formatTime(zonedTime(d, timezone))}`;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Appointments", href: "/admin/parlour" }, { label: "Clients", href: "/admin/parlour/clients" }, { label: client.name }]}
        title={client.name}
        description={`${formatPhone(client.phone)}${client.email ? ` · ${client.email}` : ""} · ${client.bills.length} visits · ${formatINR(spent)} spent`}
      />
      <ClusterLayout items={parlourNav(me)}>
        {(client.plans.length > 0 || client.vouchers.length > 0) && (
          <Card title="Packages, membership and vouchers" bodyClassName="p-0">
            <Table head={["", "Details", "Valid till", ""]}>
              {client.plans.map((p) => (
                <tr key={`p${p.id}`}>
                  <td className="font-medium text-gray-950">{p.name}</td>
                  <td className="text-gray-600">{p.kind === "PACKAGE" ? `${(p.sessions ?? 0) - p.sessionsUsed} of ${p.sessions} sessions left` : `${p.discountPercent}% off services`}</td>
                  <td className="text-gray-600">{day(p.endsAt)}</td>
                  <td>{p.endsAt <= now ? <Badge>ended</Badge> : p.kind === "PACKAGE" && p.sessionsUsed >= (p.sessions ?? 0) ? <Badge>used up</Badge> : <Badge tone="green">active</Badge>}</td>
                </tr>
              ))}
              {client.vouchers.map((v) => (
                <tr key={`v${v.id}`}>
                  <td className="font-medium text-gray-950">Gift voucher <span className="font-mono">{v.code}</span></td>
                  <td className="text-gray-600">{formatINR(v.balance)} left of {formatINR(v.amount)}</td>
                  <td className="text-gray-600">{day(v.expiresAt)}</td>
                  <td>{v.expiresAt <= now ? <Badge>ended</Badge> : toNumber(v.balance) <= 0 ? <Badge>used up</Badge> : <Badge tone="green">active</Badge>}</td>
                </tr>
              ))}
            </Table>
          </Card>
        )}
        <Card title="Appointments" bodyClassName="p-0">
          <Table head={["When", "Service", "Staff", "Status"]} empty={client.appointments.length ? undefined : "No appointments"}>
            {client.appointments.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap">{when(a.startsAt)}</td>
                <td>{a.service.name}</td>
                <td className="text-gray-600">{a.stylist?.name ?? "Any"}</td>
                <td><Badge tone={APPOINTMENT_STATUS[a.status].tone}>{APPOINTMENT_STATUS[a.status].label}</Badge></td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Bills" bodyClassName="p-0">
          <Table head={["Bill", "Date", "Services", "Paid by", "Total"]} empty={client.bills.length ? undefined : "No bills"}>
            {client.bills.map((b) => (
              <tr key={b.id}>
                <td><Link href={`/admin/print/parlour-bill/${b.id}`} target="_blank" className="font-medium text-primary-600">{billNumber(b.id)}</Link></td>
                <td className="whitespace-nowrap text-gray-600">{when(b.createdAt)}</td>
                <td className="max-w-64 truncate text-gray-600">{b.lines.map((l) => (l.qty > 1 ? `${l.name} ×${l.qty}` : l.name)).join(", ")}</td>
                <td>{PAY_MODES[b.mode as PayMode] ?? b.mode}</td>
                <td className="font-medium text-gray-950">{formatINR(b.total)}</td>
              </tr>
            ))}
          </Table>
        </Card>
        {can(me, "parlour.edit") && (
          <Card title="Client login" description={client.passwordHash ? "This client can log in at /login → Client with their phone number and password. Saving a new password signs them out everywhere." : "No password yet. Set one so the client can log in at /login → Client with their phone number and see their appointments and bills."}>
            <ClientPasswordForm clientId={client.id} />
          </Card>
        )}
      </ClusterLayout>
    </>
  );
}
