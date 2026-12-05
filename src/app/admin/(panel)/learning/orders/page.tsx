import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptPercentIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { formatPhone, whenLabel } from "@/modules/crm/rules";
import { refundOrder } from "@/modules/learning/admin-actions";
import { lessonPercents } from "@/modules/learning/progress";
import { refundAllowed } from "@/modules/learning/rules";
import { razorpayConfigured } from "@/modules/payments/razorpay";
import { Badge, Checkbox, Field, Input, PageHeader, Table } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { TablePagination } from "@/components/admin/list-toolbar";
import { learningNav } from "../nav";

export const metadata: Metadata = { title: "Online sales" };

const TONE = { PENDING: "amber", PAID: "green", CANCELLED: "gray", REFUNDED: "red" } as const;

/** Online orders (docs/modules/02-online-learning.md § 3, § 13): status, invoice (receipt), refunds. */
export default async function OrdersPage({ searchParams }: PageProps<"/admin/learning/orders">) {
  const me = await requireStaff("learning.view");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const perPage = 50;
  const status = ["PENDING", "PAID", "CANCELLED", "REFUNDED"].includes(String(sp.status)) ? (String(sp.status) as "PAID") : undefined;
  const where = status ? { status } : {};
  const settings = await getSettings();
  const [rows, total, sums] = await Promise.all([
    db.onlineOrder.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * perPage, take: perPage, include: { course: { select: { name: true } }, bundle: { select: { name: true } }, coupon: { select: { code: true } }, invoice: { select: { id: true, number: true } } } }),
    db.onlineOrder.count({ where }),
    db.onlineOrder.aggregate({ where: { status: "PAID" }, _sum: { total: true, discount: true }, _count: true }),
  ]);
  const receipts = new Map((await db.receipt.findMany({ where: { id: { in: rows.map((r) => r.receiptId).filter((x): x is number => !!x) } }, select: { id: true, number: true } })).map((r) => [r.id, r.number]));
  const paid = rows.filter((r) => r.status === "PAID" && r.enrolmentId);
  const paidEnrolments = await db.enrolment.findMany({ where: { id: { in: paid.flatMap((r) => (r.enrolmentIds.length ? r.enrolmentIds : [r.enrolmentId!])) } }, select: { id: true, courseId: true } });
  const percents = await lessonPercents(paidEnrolments);
  // a bundle shows the course the student has gone furthest in
  const orderPercent = (o: (typeof rows)[number]) => Math.max(0, ...(o.enrolmentIds.length ? o.enrolmentIds : o.enrolmentId ? [o.enrolmentId] : []).map((id) => percents.get(id) ?? 0));
  const viaRazorpay = razorpayConfigured();
  const now = new Date();
  const canRefund = can(me, "fees.delete");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Sales" }]} title="Online sales" description={`${sums._count} paid orders · ${formatINR(sums._sum.total ?? 0)} · ${formatINR(sums._sum.discount ?? 0)} in coupons. Each paid order has a tax invoice (INV) and a receipt.`} />
      <ClusterLayout items={await learningNav()}>
        <nav className="flex flex-wrap gap-2 text-sm">
          {[undefined, "PAID", "PENDING", "CANCELLED", "REFUNDED"].map((s) => (
            <Link key={s ?? "all"} href={s ? `/admin/learning/orders?status=${s}` : "/admin/learning/orders"} className={`rounded-full px-3 py-1 ${status === s ? "bg-primary-50 font-semibold text-primary-700" : "text-gray-600 hover:bg-gray-100"}`}>{s ? s.charAt(0) + s.slice(1).toLowerCase() : "All"}</Link>
          ))}
        </nav>
        <Table
          head={["Order", "Buyer", "Course", "Total", "Status", ""]}
          empty={rows.length ? undefined : "No orders yet"}
          emptyIcon={ReceiptPercentIcon}
          footer={total > perPage ? <TablePagination page={page} perPage={perPage} total={total} href={(p) => `/admin/learning/orders?page=${p.page}${status ? `&status=${status}` : ""}`} /> : undefined}
        >
          {rows.map((o) => {
            const pct = orderPercent(o);
            const policy = o.paidAt ? refundAllowed({ paidAt: o.paidAt, now, windowDays: Number(settings.learning_refund_days) || 0, watchedPercent: pct, maxWatchedPercent: Number(settings.learning_refund_max_percent) || 0 }) : null;
            return (
              <tr key={o.id}>
                <td>
                  <p className="font-mono text-xs">{o.reference}</p>
                  <p className="text-xs text-gray-500">{whenLabel(o.paidAt ?? o.createdAt, now, settings.timezone)}</p>
                </td>
                <td>
                  {o.studentId ? <Link href={`/admin/students/${o.studentId}`} className="font-medium hover:text-primary-600">{o.name}</Link> : <p className="font-medium">{o.name}</p>}
                  <p className="text-xs text-gray-500">{formatPhone(o.phone)}</p>
                  {o.giftFromName && <p className="text-xs text-gray-500">Gift from {o.giftFromName} · {formatPhone(o.giftFromPhone ?? "")}</p>}
                </td>
                <td className="text-gray-600">
                  {o.bundle ? <>{o.bundle.name} <span className="text-xs text-gray-400">(bundle)</span></> : o.course.name}
                  {o.status === "PAID" && <p className="text-xs text-gray-400">{pct}% complete</p>}
                </td>
                <td>
                  <p className="font-semibold">{formatINR(o.total)}</p>
                  {toNumber(o.discount) > 0 && <p className="text-xs text-gray-500">−{formatINR(o.discount)}{o.coupon ? ` (${o.coupon.code})` : ""}</p>}
                </td>
                <td>
                  <Badge tone={TONE[o.status]}>{o.status.toLowerCase()}</Badge>
                  {o.invoice && <p className="mt-1 text-xs"><Link href={`/admin/print/invoice/${o.invoice.id}`} target="_blank" className="text-primary-600 hover:underline">{o.invoice.number}</Link></p>}
                  {o.receiptId && <p className="text-xs"><Link href={`/admin/print/receipt/${o.receiptId}`} target="_blank" className="text-gray-500 hover:underline">{receipts.get(o.receiptId)}</Link></p>}
                </td>
                <td className="text-right">
                  {o.status === "PAID" && canRefund && (
                    <ActionModal
                      label="Refund"
                      title={`Refund ${formatINR(o.total)}?`}
                      description={`${policy?.ok ? "Within the refund policy." : `Outside the policy: ${policy?.reason} Only an Owner can go ahead.`} Access to ${o.bundle ? "every course of the bundle" : "the course"} is removed.`}
                      submitLabel="Record refund"
                      submitVariant="danger"
                      action={refundOrder.bind(null, o.id)}
                    >
                      <Field label="Reason"><Input name="reason" required /></Field>
                      {viaRazorpay && o.paymentId && <Checkbox name="viaRazorpay" label="Refund the money through Razorpay now" defaultChecked />}
                      <Field label="Refund reference (optional)" help={viaRazorpay && o.paymentId ? "Only when you untick Razorpay and refund another way." : "Refund the money in the Razorpay dashboard, then paste its refund id here."}><Input name="reference" /></Field>
                    </ActionModal>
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
