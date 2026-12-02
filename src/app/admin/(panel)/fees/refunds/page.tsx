import type { Metadata } from "next";
import Link from "next/link";
import { PrinterIcon, ReceiptRefundIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { whenLabel } from "@/modules/crm/rules";
import { PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { TablePagination } from "@/components/admin/list-toolbar";
import { feesNav } from "../nav";

export const metadata: Metadata = { title: "Refunds" };

/** Refunds with their numbers and notes. New refunds are made from the student's Fees tab. */
export default async function RefundsPage({ searchParams }: PageProps<"/admin/fees/refunds">) {
  const me = await requireStaff("fees.view");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = 50;
  const scope = branchScope(me);
  const where = scope ? { branchId: { in: scope } } : {};
  const [rows, total, tz] = await Promise.all([
    db.refund.findMany({ where, orderBy: { paidAt: "desc" }, skip: (page - 1) * perPage, take: perPage, include: { student: { select: { id: true, name: true, admissionNo: true } }, enrolment: { select: { course: { select: { name: true } } } } } }),
    db.refund.count({ where }),
    getSettings().then((s) => s.timezone),
  ]);
  const ids = [...new Set(rows.map((r) => r.approvedById).filter((x): x is number => !!x))];
  const names = new Map((ids.length ? await db.staff.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map((s) => [s.id, s.name]));
  const now = new Date();

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Fees", href: "/admin/fees/collect" }, { label: "Refunds" }]} title="Refunds" description="Money paid back. Record a refund from the student's Fees tab (needs the accounts permission)." />
      <ClusterLayout items={await feesNav(me)}>
        <Table
          head={["Number", "Student", "Amount", "Paid back by", "Reason", "By", ""]}
          empty={rows.length ? undefined : "No refunds"}
          emptyIcon={ReceiptRefundIcon}
          footer={total > perPage ? <TablePagination page={page} perPage={perPage} total={total} href={(p) => `/admin/fees/refunds?page=${p.page}`} /> : undefined}
        >
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <p className="font-medium">{r.number}</p>
                <p className="text-xs text-gray-500">{whenLabel(r.paidAt, now, tz)}</p>
              </td>
              <td>
                <Link href={`/admin/students/${r.student.id}?tab=fees`} className="font-medium hover:text-primary-600">{r.student.name}</Link>
                <p className="text-xs text-gray-500">{r.student.admissionNo}{r.enrolment ? ` · ${r.enrolment.course.name}` : ""}</p>
              </td>
              <td className="font-semibold">{formatINR(r.amount)}</td>
              <td className="text-gray-600">{PAYMENT_MODES[r.mode as PaymentModeKey]}{r.fromCredit ? " · from credit" : ""}{r.reference && <p className="text-xs text-gray-400">{r.reference}</p>}</td>
              <td className="max-w-64 truncate text-gray-600" title={r.reason}>{r.reason}</td>
              <td className="text-gray-600">{r.approvedById ? names.get(r.approvedById) : "—"}</td>
              <td>
                <Link href={`/admin/print/refund/${r.id}`} target="_blank" title="Print refund note" aria-label="Print refund note" className="inline-flex rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"><PrinterIcon className="size-5" /></Link>
              </td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
