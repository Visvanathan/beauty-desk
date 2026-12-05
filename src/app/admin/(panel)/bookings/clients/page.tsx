import type { Metadata } from "next";
import Link from "next/link";
import { UsersIcon } from "@heroicons/react/24/outline";
import { forbidden } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, zonedIsoDate } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { like } from "@/lib/search";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { TablePagination, TableSearch } from "@/components/admin/list-toolbar";
import { parlourNav } from "../nav";

export const metadata: Metadata = { title: "Clients" };

/** Every client, with visits (bills), total spent and last visit. Clients are added by booking or billing. */
export default async function ClientsPage({ searchParams }: PageProps<"/admin/bookings/clients">) {
  const me = await requireStaff("parlour.view");
  if (me.role.ownRecordsOnly) forbidden();
  const { timezone } = await getSettings();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = [10, 25, 50].includes(Number(sp.perPage)) ? Number(sp.perPage) : 25;
  const digits = q.replace(/\D/g, "");
  const where = q ? { OR: [{ name: like(q) }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] } : {};

  const [clients, total] = await Promise.all([
    db.client.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * perPage, take: perPage }),
    db.client.count({ where }),
  ]);
  const stats = await db.parlourBill.groupBy({ by: ["clientId"], where: { clientId: { in: clients.map((c) => c.id) } }, _count: true, _sum: { total: true }, _max: { createdAt: true } });
  const byClient = new Map(stats.map((s) => [s.clientId, s]));
  const href = (p: { page?: number; perPage?: number }) => `/admin/bookings/clients?${new URLSearchParams({ ...(q && { q }), page: String(p.page ?? page), perPage: String(p.perPage ?? perPage) })}`;

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Bookings", href: "/admin/bookings" }, { label: "Clients" }]} title="Clients" description="Added automatically when you book an appointment or make a bill." />
      <ClusterLayout items={parlourNav(me)}>
        <Table
          head={["Client", "Phone", "Visits", "Spent", "Last visit"]}
          empty={clients.length ? undefined : q ? "No client matches" : "No clients yet"}
          emptyIcon={UsersIcon}
          toolbar={<TableSearch q={q} placeholder="Name or phone" />}
          footer={total > perPage ? <TablePagination page={page} perPage={perPage} total={total} href={href} /> : undefined}
        >
          {clients.map((c) => {
            const s = byClient.get(c.id);
            return (
              <tr key={c.id}>
                <td><Link href={`/admin/bookings/clients/${c.id}`} className="font-medium text-primary-600">{c.name}</Link></td>
                <td className="text-gray-600">{formatPhone(c.phone)}</td>
                <td>{s?._count ?? 0}</td>
                <td>{formatINR(toNumber(s?._sum.total))}</td>
                <td className="text-gray-600">{s?._max.createdAt ? formatDay(zonedIsoDate(s._max.createdAt, timezone), { year: true }) : "—"}</td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
