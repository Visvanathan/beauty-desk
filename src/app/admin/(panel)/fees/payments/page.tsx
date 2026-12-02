import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownTrayIcon, BanknotesIcon, PrinterIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { whenLabel } from "@/modules/crm/rules";
import { PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { paymentFilters, paymentWhere } from "@/modules/fees/queries";
import { Badge, ButtonLink, Input, PageHeader, Select, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { TablePagination } from "@/components/admin/list-toolbar";
import { feesNav } from "../nav";

export const metadata: Metadata = { title: "Payments" };

/** Every payment with its receipt, filtered by dates, mode and search; totals per mode; CSV export. */
export default async function PaymentsPage({ searchParams }: PageProps<"/admin/fees/payments">) {
  const me = await requireStaff("fees.view");
  const sp = await searchParams;
  const tz = (await getSettings()).timezone;
  const f = paymentFilters(sp, tz);
  const where = paymentWhere(me, f, tz);
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = 50;
  const [rows, total, byMode] = await Promise.all([
    db.payment.findMany({
      where,
      orderBy: { receivedAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
      include: { receipt: { select: { id: true, number: true, voidedAt: true } }, student: { select: { id: true, name: true, admissionNo: true } } },
    }),
    db.payment.count({ where }),
    db.payment.groupBy({ by: ["mode"], where: { ...where, voidedAt: null }, _sum: { amount: true } }),
  ]);
  const staffIds = [...new Set(rows.map((r) => r.receivedById).filter((x): x is number => !!x))];
  const names = new Map((staffIds.length ? await db.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : []).map((s) => [s.id, s.name]));
  const sum = byMode.reduce((a, m) => a + toNumber(m._sum.amount), 0);
  const qs = (p: Record<string, string | undefined>) =>
    new URLSearchParams(Object.entries({ from: f.from, to: f.to, mode: f.mode || undefined, q: f.q || undefined, voided: f.voided ? "1" : undefined, ...p }).filter((e): e is [string, string] => !!e[1])).toString();
  const now = new Date();

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Fees", href: "/admin/fees/collect" }, { label: "Payments" }]}
        title="Payments"
        description="Money received, with receipts. Void a receipt from the student's Fees tab."
        actions={can(me, "reports.view") || can(me, "fees.delete") ? <ButtonLink href={`/admin/fees/payments/export?${qs({})}`} variant="secondary" icon={ArrowDownTrayIcon}>Export CSV</ButtonLink> : undefined}
      />
      <ClusterLayout items={await feesNav(me)}>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-950/5">
            <p className="text-xs text-gray-500">Total</p>
            <p className="mt-1 text-xl font-semibold text-gray-950">{formatINR(sum)}</p>
          </div>
          {byMode.map((m) => (
            <div key={m.mode} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-950/5">
              <p className="text-xs text-gray-500">{PAYMENT_MODES[m.mode as PaymentModeKey]}</p>
              <p className="mt-1 text-xl font-semibold text-gray-950">{formatINR(m._sum.amount)}</p>
            </div>
          ))}
        </div>
        <Table
          head={["Received", "Student", "Amount", "Mode", "Receipt", "By"]}
          empty={rows.length ? undefined : "No payments in this period"}
          emptyIcon={BanknotesIcon}
          toolbar={
            <form className="flex flex-wrap items-center gap-2">
              <Input type="date" name="from" defaultValue={f.from} aria-label="From" className="w-40" />
              <Input type="date" name="to" defaultValue={f.to} aria-label="To" className="w-40" />
              <Select name="mode" defaultValue={f.mode} aria-label="Mode" className="w-44">
                <option value="">All modes</option>
                {Object.entries(PAYMENT_MODES).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
              <Input name="q" defaultValue={f.q} placeholder="Student, receipt no. or reference" aria-label="Search" className="w-64" />
              <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" name="voided" value="1" defaultChecked={f.voided} className="accent-primary-600" /> Show void</label>
              <button className="rounded-lg px-3 py-2 text-sm font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Apply</button>
            </form>
          }
          footer={total > perPage ? <TablePagination page={page} perPage={perPage} total={total} href={(p) => `/admin/fees/payments?${qs({ page: String(p.page) })}`} /> : undefined}
        >
          {rows.map((r) => (
            <tr key={r.id} className={r.voidedAt ? "opacity-60" : "hover:bg-gray-50"}>
              <td className="text-gray-600">{whenLabel(r.receivedAt, now, tz)}</td>
              <td>
                <Link href={`/admin/students/${r.student.id}?tab=fees`} className="font-medium hover:text-primary-600">{r.student.name}</Link>
                <p className="text-xs text-gray-500">{r.student.admissionNo}</p>
              </td>
              <td className="font-semibold">{formatINR(r.amount)}</td>
              <td className="text-gray-600">{PAYMENT_MODES[r.mode as PaymentModeKey]}{r.reference && <p className="text-xs text-gray-400">{r.reference}</p>}</td>
              <td>
                {r.receipt && (
                  <Link href={`/admin/print/receipt/${r.receipt.id}`} target="_blank" className="inline-flex items-center gap-1 text-gray-700 hover:text-primary-600">
                    <PrinterIcon className="size-4" /> {r.receipt.number}
                  </Link>
                )}
                {r.voidedAt && <Badge tone="red">Void</Badge>}
              </td>
              <td className="text-gray-600">{r.receivedById ? names.get(r.receivedById) : r.mode === "RAZORPAY" ? "Online" : "—"}</td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
