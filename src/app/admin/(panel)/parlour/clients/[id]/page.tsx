import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, formatTime, zonedIsoDate, zonedTime } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { APPOINTMENT_STATUS, billNumber, PAY_MODES, type PayMode } from "@/modules/parlour/rules";
import { Badge, Card, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { parlourNav } from "../../nav";

export const metadata: Metadata = { title: "Client" };

/** One client: contact, totals, and their appointments and bills. */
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
        },
      })
    : null;
  if (!client) notFound();
  const { timezone } = await getSettings();
  const spent = client.bills.reduce((a, b) => a + toNumber(b.total), 0);
  const when = (d: Date) => `${formatDay(zonedIsoDate(d, timezone), { year: true })}, ${formatTime(zonedTime(d, timezone))}`;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Appointments", href: "/admin/parlour" }, { label: "Clients", href: "/admin/parlour/clients" }, { label: client.name }]}
        title={client.name}
        description={`${formatPhone(client.phone)}${client.email ? ` · ${client.email}` : ""} · ${client.bills.length} visits · ${formatINR(spent)} spent`}
      />
      <ClusterLayout items={parlourNav(me)}>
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
      </ClusterLayout>
    </>
  );
}
