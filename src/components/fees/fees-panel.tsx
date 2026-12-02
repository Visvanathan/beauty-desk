import Link from "next/link";
import { ChatBubbleLeftRightIcon, PrinterIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { phoneDigits, whenLabel } from "@/modules/crm/rules";
import { openInstalments, studentFees } from "@/modules/fees/service";
import { INSTALMENT_STATUSES, instalmentBalance, PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { Badge, Card, cx } from "@/components/ui";
import { CancelLinkAction, CopyLinkButton, VoidReceiptAction, WaiveLateFeeAction } from "./fee-actions";

const PLAN_STATUS = {
  ACTIVE: { label: "Active", tone: "green" },
  PENDING_APPROVAL: { label: "Waiting for discount approval", tone: "amber" },
  CLOSED: { label: "Closed", tone: "gray" },
} as const;

/**
 * A student's fees: each course's plan with its instalments, payments with receipts, refunds and
 * payment links. Shared by the profile's Fees tab and the collect screen.
 */
export async function FeesPanel({
  studentId,
  studentName,
  phone,
  tz,
  canVoid,
  canEdit,
  showLinks = true,
}: {
  studentId: number;
  studentName: string;
  phone: string;
  tz: string;
  canVoid: boolean;
  canEdit: boolean;
  showLinks?: boolean;
}) {
  const now = new Date();
  const [{ plans, payments, refunds, credit, today }, links] = await Promise.all([
    studentFees(studentId, tz),
    showLinks ? db.paymentLink.findMany({ where: { studentId, status: { in: ["CREATED", "PAID"] } }, orderBy: { createdAt: "desc" }, take: 10 }) : [],
  ]);
  const staffIds = [...new Set(payments.map((p) => p.receivedById).filter((x): x is number => !!x))];
  const names = new Map((staffIds.length ? await db.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : []).map((s) => [s.id, s.name]));
  const first = studentName.split(" ")[0];

  return (
    <div className="space-y-6">
      {plans.map((p) => {
        const st = PLAN_STATUS[p.status];
        return (
          <Card
            key={p.id}
            title={p.enrolment.course.name}
            description={[p.templateName, p.enrolment.batch?.name, toNumber(p.discountAmount) > 0 && `discount ${formatINR(p.discountAmount)}${p.discountReason ? ` (${p.discountReason})` : ""}`, toNumber(p.gstRate) > 0 && `GST ${toNumber(p.gstRate)}% ${p.gstInclusive ? "included" : "added"}`].filter(Boolean).join(" · ")}
            actions={<div className="flex items-center gap-2">{p.status !== "ACTIVE" && <Badge tone={st.tone}>{st.label}</Badge>}<span className="text-sm font-semibold">{formatINR(p.total)}</span></div>}
            bodyClassName="p-0"
          >
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500">
                <tr>
                  <th className="px-6 py-2 font-medium">Instalment</th>
                  <th className="px-3 py-2 font-medium">Due</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 text-right font-medium">Paid</th>
                  <th className="px-3 py-2 text-right font-medium">Balance</th>
                  <th className="px-6 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-950/5">
                {p.instalments.map((i) => {
                  const m = { amount: toNumber(i.amount), paidAmount: toNumber(i.paidAmount), lateFee: toNumber(i.lateFee), lateFeeWaived: i.lateFeeWaived };
                  const balance = i.status === "CANCELLED" ? 0 : instalmentBalance(m);
                  const due = isoDate(i.dueDate);
                  const overdue = balance > 0 && due < today && p.status === "ACTIVE";
                  const s = INSTALMENT_STATUSES[i.status];
                  return (
                    <tr key={i.id}>
                      <td className="px-6 py-2.5">
                        {i.label}
                        {m.lateFee > 0 && (
                          <span className={cx("ml-2 text-xs", m.lateFeeWaived ? "text-gray-400 line-through" : "text-red-600")} title={i.waiveReason ?? undefined}>
                            + late fee {formatINR(m.lateFee)}
                          </span>
                        )}
                        {m.lateFee > 0 && !m.lateFeeWaived && canVoid && balance > 0 && <span className="ml-1 inline-block align-middle"><WaiveLateFeeAction instalmentId={i.id} amount={m.lateFee} /></span>}
                      </td>
                      <td className={cx("px-3 py-2.5", overdue && "font-semibold text-red-600")}>{formatDay(due, { year: true, weekday: false })}</td>
                      <td className="px-3 py-2.5 text-right">{formatINR(m.amount)}</td>
                      <td className="px-3 py-2.5 text-right">{m.paidAmount ? formatINR(m.paidAmount) : "—"}</td>
                      <td className="px-3 py-2.5 text-right font-medium">{balance ? formatINR(balance) : "—"}</td>
                      <td className="px-6 py-2.5"><Badge tone={overdue ? "red" : s.tone}>{overdue ? "Overdue" : s.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        );
      })}
      {!plans.length && <Card><p className="text-sm text-gray-500">No fee plans yet.</p></Card>}

      <Card title="Payments" description={credit > 0 ? `Credit balance: ${formatINR(credit)} (used for the next fees, or refunded).` : undefined} bodyClassName="p-0">
        {payments.length ? (
          <ul className="divide-y divide-gray-950/5">
            {payments.map((pay) => (
              <li key={pay.id} className={cx("flex flex-wrap items-center gap-3 px-6 py-3", pay.voidedAt && "opacity-60")}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-950">
                    {formatINR(pay.amount)} · {PAYMENT_MODES[pay.mode as PaymentModeKey]}
                    {pay.reference && <span className="font-normal text-gray-500"> · {pay.reference}</span>}
                  </p>
                  <p className="text-xs text-gray-500">
                    {[pay.receipt?.number, whenLabel(pay.receivedAt, now, tz), pay.receivedById ? names.get(pay.receivedById) : pay.mode === "RAZORPAY" ? "online" : null].filter(Boolean).join(" · ")}
                    {pay.receipt?.voidedAt && <span className="ml-1 font-semibold text-red-600">VOID: {pay.receipt.voidReason}</span>}
                  </p>
                </div>
                {pay.receipt && (
                  <div className="flex items-center gap-1">
                    <Link href={`/admin/print/receipt/${pay.receipt.id}`} target="_blank" title="Print receipt" aria-label="Print receipt" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                      <PrinterIcon className="size-5" />
                    </Link>
                    {canVoid && !pay.receipt.voidedAt && <VoidReceiptAction receiptId={pay.receipt.id} number={pay.receipt.number} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-6 py-4 text-sm text-gray-500">No payments yet.</p>
        )}
      </Card>

      {refunds.length > 0 && (
        <Card title="Refunds" bodyClassName="p-0">
          <ul className="divide-y divide-gray-950/5">
            {refunds.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-6 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-950">{formatINR(r.amount)} · {PAYMENT_MODES[r.mode as PaymentModeKey]}{r.fromCredit ? " · from credit" : ""}</p>
                  <p className="text-xs text-gray-500">{r.number} · {whenLabel(r.paidAt, now, tz)} · {r.reason}</p>
                </div>
                <Link href={`/admin/print/refund/${r.id}`} target="_blank" title="Print refund note" aria-label="Print refund note" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                  <PrinterIcon className="size-5" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {links.length > 0 && (
        <Card title="Payment links" bodyClassName="p-0">
          <ul className="divide-y divide-gray-950/5">
            {links.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-950">{formatINR(l.amount)} <Badge tone={l.status === "PAID" ? "green" : "blue"}>{l.status === "PAID" ? "Paid" : "Open"}</Badge></p>
                  <p className="truncate text-xs text-gray-500">{l.shortUrl} · {l.status === "PAID" ? `made ${whenLabel(l.createdAt, now, tz)}` : `open until ${formatDay(isoDate(l.expiresAt), { year: false })}`}</p>
                </div>
                {l.status === "CREATED" && l.shortUrl && (
                  <div className="flex items-center gap-1">
                    <CopyLinkButton url={l.shortUrl} />
                    <a
                      href={`https://wa.me/${phoneDigits(phone)}?text=${encodeURIComponent(`Hi ${first}, here is the link to pay your fees of ${formatINR(l.amount)}: ${l.shortUrl}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      title="Send on WhatsApp"
                      aria-label="Send on WhatsApp"
                      className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                    >
                      <ChatBubbleLeftRightIcon className="size-5" />
                    </a>
                    {canEdit && <CancelLinkAction linkId={l.id} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/** Open instalments as options for the payment form and the payment link. */
export async function openInstalmentOptions(studentId: number, today: string) {
  const rows = await openInstalments(db, studentId);
  return rows.map((r) => {
    const balance = instalmentBalance({ amount: toNumber(r.amount), paidAmount: toNumber(r.paidAmount), lateFee: toNumber(r.lateFee), lateFeeWaived: r.lateFeeWaived });
    const due = isoDate(r.dueDate);
    return { id: r.id, label: r.label, course: r.feePlan.enrolment.course.name, due: formatDay(due, { year: true, weekday: false }), dueIso: due, balance, overdue: due < today };
  });
}
