import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { CheckIcon } from "@heroicons/react/24/outline";
import { todayIso } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { approvePayout, undoPayout } from "@/modules/expenses/actions";
import { PAID_VIA } from "@/modules/expenses/service";
import { trainerMonths } from "@/modules/insights/service";
import { addMonths, monthLabel, trainerPay, type PayType, type TrainerMonth } from "@/modules/insights/rules";
import { PAY_TYPES } from "@/modules/batches/trainer-labels";
import { Badge, Field, Input, PageHeader, Select, Table } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { ActionButton } from "../../learning/forms";
import { EXPENSES_NAV } from "../nav";

export const metadata: Metadata = { title: "Trainer payouts" };

function counted(type: PayType, m: TrainerMonth) {
  if (type === "SALARY") return "Monthly";
  if (type === "PER_SESSION") return `${m.sessions} class${m.sessions === 1 ? "" : "es"} held`;
  if (type === "PER_HOUR") return `${Math.round(m.hours * 10) / 10} hours (${m.sessions} classes)`;
  if (type === "PER_BATCH") return `${m.batches} batch${m.batches === 1 ? "" : "es"} ended`;
  return `${formatINR(m.fees)} fees collected`;
}

/** Trainer pay for a month (docs § 8), worked out from each trainer's pay type; approving adds it to expenses. */
export default async function PayoutsPage({ searchParams }: PageProps<"/admin/expenses/payouts">) {
  const me = await requireStaff("expenses.view");
  if (branchScope(me)) forbidden();
  const edit = can(me, "expenses.edit");
  const undo = can(me, "expenses.delete");
  const sp = await searchParams;
  const { timezone } = await getSettings();
  const thisMonth = todayIso(timezone).slice(0, 7);
  const asked = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) && sp.month <= thisMonth ? sp.month : addMonths(thisMonth, -1);
  const rows = await trainerMonths(asked, timezone, new Date());
  const list = rows.map((r) => ({ ...r, worked: trainerPay(r.trainer.payType as PayType, toNumber(r.trainer.payAmount), r.month) }));
  const approved = list.reduce((n, r) => n + toNumber(r.payout?.amount), 0);
  const toApprove = list.filter((r) => !r.payout).reduce((n, r) => n + r.worked.amount, 0);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Expenses", href: "/admin/expenses" }, { label: "Trainer payouts" }]}
        title={`Trainer payouts · ${monthLabel(asked)}`}
        description={`Worked out from each trainer's pay (Academy → Trainers) and the classes on the timetable that month, not cancelled. Approved ${formatINR(approved)}${toApprove ? `, ${formatINR(toApprove)} still to approve` : ""}.`}
        actions={
          <form className="flex items-center gap-2 text-sm">
            <Input type="month" name="month" defaultValue={asked} max={thisMonth} aria-label="Month" className="w-44" />
            <button type="submit" className="rounded-lg bg-white px-3 py-2 font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Show</button>
          </form>
        }
      />
      <ClusterLayout items={EXPENSES_NAV}>
        {asked === thisMonth && <p className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800 ring-1 ring-amber-600/20">This month isn’t over: classes still to come aren’t counted yet.</p>}
        <Table head={["Trainer", "Paid", "Counted", "Worked out", "Approved", ""]} empty={list.length ? undefined : "No active trainers"}>
          {list.map((r) => (
            <tr key={r.trainer.id}>
              <td className="font-medium text-gray-950"><Link href={`/admin/trainers/${r.trainer.staffId}`} className="hover:text-primary-600">{r.trainer.staff.name}</Link></td>
              <td className="text-gray-600">{PAY_TYPES[r.trainer.payType].format(r.trainer.payAmount)}</td>
              <td className="text-gray-600">{counted(r.trainer.payType as PayType, r.month)}</td>
              <td className="tabular-nums">{formatINR(r.worked.amount)}</td>
              <td>
                {r.payout ? (
                  <span className="tabular-nums">
                    <Badge tone="green">{formatINR(r.payout.amount)}</Badge>
                    {r.payout.note && <span className="block text-xs text-gray-500">{r.payout.note}</span>}
                  </span>
                ) : (
                  <span className="text-gray-400">—</span>
                )}
              </td>
              <td className="text-right">
                {r.payout
                  ? undo && <ActionButton action={undoPayout.bind(null, r.payout.id)} variant="link">Undo</ActionButton>
                  : edit && (
                      <ActionModal label="Approve" icon={<CheckIcon className="size-5" />} title={`Approve ${r.trainer.staff.name}'s pay for ${monthLabel(asked)}`} description={`Worked out: ${formatINR(r.worked.amount)} (${counted(r.trainer.payType as PayType, r.month)}). It is added to expenses under “Trainer payouts”.`} submitLabel="Approve" action={approvePayout.bind(null, r.trainer.id, asked)}>
                        <div className="space-y-4">
                          <Field label="Amount (₹)" help="Change it only with a note, e.g. a bonus or a deduction"><Input name="amount" type="number" step="0.01" min={0} defaultValue={r.worked.amount} /></Field>
                          <Field label="Note"><Input name="note" maxLength={300} /></Field>
                          <Field label="Paid by">
                            <Select name="paidVia" defaultValue="BANK">
                              {Object.entries(PAID_VIA).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                            </Select>
                          </Field>
                        </div>
                      </ActionModal>
                    )}
              </td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
