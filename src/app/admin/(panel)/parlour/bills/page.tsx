import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon, ReceiptPercentIcon } from "@heroicons/react/24/outline";
import { forbidden } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, formatTime, todayIso, zonedIsoDate, zonedTime, zonedToUtc } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { billNumber, PAY_MODES, type PayMode } from "@/modules/parlour/rules";
import { ButtonLink, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { parlourNav } from "../nav";

export const metadata: Metadata = { title: "Bills" };

/** The latest parlour bills, with today's takings by payment mode. */
export default async function ParlourBillsPage() {
  const me = await requireStaff("parlour.view");
  if (me.role.ownRecordsOnly) forbidden();
  const { timezone } = await getSettings();
  const today = zonedToUtc(todayIso(timezone), "00:00", timezone);
  const [bills, todays] = await Promise.all([
    db.parlourBill.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { client: true, lines: true } }),
    db.parlourBill.groupBy({ by: ["mode"], where: { createdAt: { gte: today } }, _sum: { total: true, voucherUsed: true } }),
  ]);
  // takings: what came in by cash / UPI / card, so the part paid by gift voucher is left out
  const paid = (m: (typeof todays)[number]) => toNumber(m._sum.total) - toNumber(m._sum.voucherUsed);
  const todayTotal = todays.reduce((a, m) => a + paid(m), 0);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Appointments", href: "/admin/parlour" }, { label: "Bills" }]}
        title="Bills"
        description={`Today ${formatINR(todayTotal)}${todays.length ? ` · ${todays.map((m) => `${PAY_MODES[m.mode as PayMode] ?? m.mode} ${formatINR(paid(m))}`).join(" · ")}` : ""}`}
        actions={can(me, "parlour.edit") && <ButtonLink href="/admin/parlour/bills/new" icon={PlusIcon}>Walk-in bill</ButtonLink>}
      />
      <ClusterLayout items={parlourNav(me)}>
        <Table head={["Bill", "Date", "Client", "Services", "Paid by", "Total"]} empty={bills.length ? undefined : "No bills yet"} emptyIcon={ReceiptPercentIcon}>
          {bills.map((b) => (
            <tr key={b.id}>
              <td><Link href={`/admin/print/parlour-bill/${b.id}`} target="_blank" className="font-medium text-primary-600">{billNumber(b.id)}</Link></td>
              <td className="whitespace-nowrap text-gray-600">{formatDay(zonedIsoDate(b.createdAt, timezone))}, {formatTime(zonedTime(b.createdAt, timezone))}</td>
              <td><Link href={`/admin/parlour/clients/${b.client.id}`} className="text-primary-600">{b.client.name}</Link><p className="text-xs text-gray-500">{formatPhone(b.client.phone)}</p></td>
              <td className="max-w-64 truncate text-gray-600">{b.lines.map((l) => (l.qty > 1 ? `${l.name} ×${l.qty}` : l.name)).join(", ")}</td>
              <td>{PAY_MODES[b.mode as PayMode] ?? b.mode}</td>
              <td className="font-medium text-gray-950">{formatINR(b.total)}</td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
