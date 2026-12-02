"use client";

import { useActionState, useState } from "react";
import {
  ArrowTrendingUpIcon,
  ArrowUturnLeftIcon,
  CheckBadgeIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  LinkIcon,
  NoSymbolIcon,
  ReceiptRefundIcon,
  XCircleIcon,
} from "@heroicons/react/24/outline";
import { ActionModal, showToast } from "@/components/admin/action-modal";
import { AffixInput, Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { formatINR } from "@/lib/money";
import {
  cancelDraftAdmission,
  cancelPaymentLinkAction,
  closeCashDay,
  collectPayment,
  confirmCashDay,
  createPaymentLinkAction,
  decideDiscount,
  refundAction,
  upgradeCourse,
  voidReceiptAction,
  waiveLateFee,
} from "@/modules/fees/actions";
import { needsReference, PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";

export type OpenInstalmentOption = { id: number; label: string; course: string; due: string; balance: number; overdue: boolean };

/** Take a payment: amount, mode, reference, date and (optionally) which instalments it pays. */
export function PaymentForm({
  studentId,
  instalments,
  modes,
  credit,
  suggested,
  today,
  back,
}: {
  studentId: number;
  instalments: OpenInstalmentOption[];
  modes: PaymentModeKey[];
  credit: number;
  suggested: number;
  today: string;
  back: "collect" | "profile";
}) {
  const [state, run, pending] = useActionState(collectPayment.bind(null, studentId), undefined);
  const [mode, setMode] = useState<PaymentModeKey>(modes[0] ?? "CASH");
  const [amount, setAmount] = useState(suggested ? String(suggested) : "");
  const [picked, setPicked] = useState<number[]>([]);
  const e = state?.errors;
  const total = instalments.reduce((a, i) => a + i.balance, 0);
  const pickedSum = instalments.filter((i) => picked.includes(i.id)).reduce((a, i) => a + i.balance, 0);
  const allModes: PaymentModeKey[] = credit > 0 ? [...modes, "CREDIT"] : modes;

  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="back" value={back} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount received" htmlFor="amount" required error={e?.amount}>
          <AffixInput prefix="₹" id="amount" name="amount" inputMode="decimal" required value={amount} onChange={(ev) => setAmount(ev.target.value.replace(/[^\d.]/g, ""))} />
        </Field>
        <Field label="Mode" htmlFor="mode" required error={e?.mode}>
          <Select id="mode" name="mode" value={mode} onChange={(ev) => setMode(ev.target.value as PaymentModeKey)}>
            {allModes.map((m) => (
              <option key={m} value={m}>{m === "CREDIT" ? `${PAYMENT_MODES.CREDIT} (${formatINR(credit)})` : PAYMENT_MODES[m]}</option>
            ))}
          </Select>
        </Field>
        {mode !== "CASH" && mode !== "CREDIT" && (
          <Field label={mode === "CHEQUE" ? "Cheque number" : "Reference"} htmlFor="reference" required={needsReference(mode)} error={e?.reference} help={mode === "UPI" ? "The UPI transaction id from the student's app." : undefined}>
            <Input id="reference" name="reference" required={needsReference(mode)} maxLength={120} autoComplete="off" />
          </Field>
        )}
        <Field label="Received on" htmlFor="receivedOn" error={e?.receivedOn}>
          <Input id="receivedOn" name="receivedOn" type="date" max={today} defaultValue={today} />
        </Field>
      </div>
      {instalments.length > 1 && (
        <fieldset className="rounded-lg bg-gray-50 p-3">
          <legend className="sr-only">Apply to</legend>
          <p className="mb-2 text-sm font-medium text-gray-950">Apply to <span className="font-normal text-gray-500">(none ticked = oldest first)</span></p>
          <ul className="space-y-2">
            {instalments.map((i) => (
              <li key={i.id}>
                <label className="flex cursor-pointer items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="instalment"
                    value={i.id}
                    className="size-4 accent-primary-600"
                    checked={picked.includes(i.id)}
                    onChange={(ev) => setPicked((p) => (ev.target.checked ? [...p, i.id] : p.filter((x) => x !== i.id)))}
                  />
                  <span className="flex-1">
                    {i.label} <span className="text-gray-500">· {i.course} · due {i.due}</span>
                    {i.overdue && <span className="ml-1 text-xs font-semibold text-red-600">overdue</span>}
                  </span>
                  <span className="font-medium">{formatINR(i.balance)}</span>
                </label>
              </li>
            ))}
          </ul>
          {picked.length > 0 && (
            <button type="button" className="mt-2 text-xs font-semibold text-primary-600 hover:underline" onClick={() => setAmount(String(pickedSum))}>
              Use the ticked total ({formatINR(pickedSum)})
            </button>
          )}
        </fieldset>
      )}
      <Field label="Note (optional)" htmlFor="note">
        <Input id="note" name="note" maxLength={300} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="solid" disabled={pending}>{pending ? "Saving…" : "Take payment and make receipt"}</Button>
        <span className="text-sm text-gray-500">
          Due: {formatINR(total)}
          {Number(amount) > total && total >= 0 && <span className="ml-2 text-amber-700">{formatINR(Number(amount) - total)} over: kept as credit</span>}
        </span>
      </div>
    </form>
  );
}

export function VoidReceiptAction({ receiptId, number }: { receiptId: number; number: string }) {
  return (
    <ActionModal
      label="Void receipt"
      icon={<NoSymbolIcon />}
      iconOnly
      title={`Void receipt ${number}?`}
      description="The number stays, marked VOID. The payment is taken off the fees, and a new payment needs a new receipt."
      submitLabel="Void"
      submitVariant="danger"
      action={voidReceiptAction.bind(null, receiptId)}
    >
      <Field label="Reason" htmlFor="reason" required>
        <Textarea id="reason" name="reason" rows={2} required placeholder="e.g. Wrong amount typed" />
      </Field>
    </ActionModal>
  );
}

export function WaiveLateFeeAction({ instalmentId, amount }: { instalmentId: number; amount: number }) {
  return (
    <ActionModal label="Waive late fee" icon={<XCircleIcon />} iconOnly title={`Waive the late fee of ${formatINR(amount)}?`} submitLabel="Waive" action={waiveLateFee.bind(null, instalmentId)}>
      <Field label="Reason" htmlFor="reason" required>
        <Input id="reason" name="reason" required maxLength={200} placeholder="e.g. Paid by cheque on time" />
      </Field>
    </ActionModal>
  );
}

export function RefundAction({
  studentId,
  refundable,
  credit,
  enrolments,
  policy,
}: {
  studentId: number;
  refundable: number;
  credit: number;
  enrolments: { id: number; name: string }[];
  policy: string;
}) {
  const [fromCredit, setFromCredit] = useState(false);
  return (
    <ActionModal
      label="Refund"
      icon={<ReceiptRefundIcon />}
      title="Record a refund"
      description={`Up to ${formatINR(fromCredit ? credit : refundable)} can be refunded${fromCredit ? " from the credit balance" : ""}. Pay the money back first (in Razorpay, for an online payment), then record it here.`}
      submitLabel="Record refund"
      submitVariant="danger"
      action={refundAction.bind(null, studentId)}
      disabledText={refundable <= 0 && credit <= 0 ? "Nothing to refund: no fees paid and no credit." : undefined}
      slideOver
    >
      <div className="space-y-4">
        {policy && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-600/20">
            <p className="font-semibold">Refund policy</p>
            <p className="mt-1 whitespace-pre-line">{policy}</p>
          </div>
        )}
        {credit > 0 && <Checkbox name="fromCredit" label={`From the credit balance (${formatINR(credit)})`} help="An overpayment the student wants back." checked={fromCredit} onChange={(ev) => setFromCredit(ev.target.checked)} />}
        <Field label="Amount" htmlFor="refund-amount" required>
          <AffixInput prefix="₹" id="refund-amount" name="amount" inputMode="decimal" required />
        </Field>
        <Field label="Paid back by" htmlFor="refund-mode" required>
          <Select id="refund-mode" name="mode" defaultValue="BANK">
            {(["CASH", "UPI", "BANK", "CHEQUE", "RAZORPAY"] as const).map((m) => (
              <option key={m} value={m}>{PAYMENT_MODES[m]}</option>
            ))}
          </Select>
        </Field>
        <Field label="Reference" htmlFor="refund-reference">
          <Input id="refund-reference" name="reference" maxLength={120} placeholder="Bank / UPI / Razorpay refund id" />
        </Field>
        {enrolments.length > 0 && (
          <Field label="For the course" htmlFor="refund-enrolment">
            <Select id="refund-enrolment" name="enrolmentId" defaultValue="">
              <option value="">Not one course</option>
              {enrolments.map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Reason" htmlFor="refund-reason" required>
          <Textarea id="refund-reason" name="reason" rows={2} required placeholder="e.g. Dropped before the first class" />
        </Field>
      </div>
    </ActionModal>
  );
}

export function PaymentLinkAction({ studentId, instalments, suggested, configured }: { studentId: number; instalments: OpenInstalmentOption[]; suggested: number; configured: boolean }) {
  return (
    <ActionModal
      label="Payment link"
      icon={<LinkIcon />}
      title="Make a Razorpay payment link"
      description="The student pays online; the payment and receipt are recorded by themselves."
      submitLabel="Make link"
      action={createPaymentLinkAction.bind(null, studentId)}
      disabledText={!configured ? "Online payments aren't set up. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env." : !instalments.length ? "Nothing is due." : undefined}
    >
      <div className="space-y-4">
        <Field label="Amount" htmlFor="link-amount" required>
          <AffixInput prefix="₹" id="link-amount" name="amount" inputMode="decimal" required defaultValue={suggested || undefined} />
        </Field>
        {instalments.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-gray-950">Pays first (optional)</legend>
            {instalments.map((i) => (
              <label key={i.id} className="flex items-center gap-3 text-sm">
                <input type="checkbox" name="instalment" value={i.id} className="size-4 accent-primary-600" />
                <span className="flex-1">{i.label} · due {i.due}</span>
                <span>{formatINR(i.balance)}</span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
    </ActionModal>
  );
}

export function CopyLinkButton({ url }: { url: string }) {
  return (
    <button
      type="button"
      title="Copy link"
      aria-label="Copy link"
      className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
      onClick={() => navigator.clipboard.writeText(url).then(() => showToast("Link copied."))}
    >
      <ClipboardDocumentIcon className="size-5" />
    </button>
  );
}

export function CancelLinkAction({ linkId }: { linkId: number }) {
  return <ActionModal label="Cancel link" icon={<XCircleIcon />} iconOnly title="Cancel this payment link?" description="The student can no longer pay with it." submitLabel="Cancel link" submitVariant="danger" action={cancelPaymentLinkAction.bind(null, linkId)} />;
}

export function DecideDiscountAction({ approvalId, asked, student }: { approvalId: number; asked: number; student: string }) {
  return (
    <ActionModal
      label="Decide"
      icon={<CheckBadgeIcon />}
      title={`Discount for ${student}`}
      description={`Asked: ${formatINR(asked)}. Give that, less, or 0 for none. The admission is confirmed with what you give.`}
      submitLabel="Confirm"
      action={decideDiscount.bind(null, approvalId)}
    >
      <div className="space-y-4">
        <Field label="Discount to give" htmlFor="give" required>
          <AffixInput prefix="₹" id="give" name="amount" inputMode="decimal" required defaultValue={asked} />
        </Field>
        <Field label="Note (optional)" htmlFor="decide-note">
          <Input id="decide-note" name="note" maxLength={300} />
        </Field>
      </div>
    </ActionModal>
  );
}

export function CancelDraftAction({ admissionId }: { admissionId: number }) {
  return (
    <ActionModal
      label="Cancel admission"
      icon={<ArrowUturnLeftIcon />}
      variant="secondary"
      title="Cancel this admission?"
      description="It is waiting for a discount approval. The request is closed and the course is removed. A new student with no other course is marked dropped."
      submitLabel="Cancel admission"
      submitVariant="danger"
      action={cancelDraftAdmission.bind(null, admissionId)}
    />
  );
}

export function CloseDayForm({ branches, today, expected, closedCount }: { branches: { id: number; name: string }[]; today: string; expected: number; closedCount: number | null }) {
  const [state, run, pending] = useActionState(async (prev: Awaited<ReturnType<typeof closeCashDay>>, fd: FormData) => {
    const r = await closeCashDay(prev, fd);
    if (r?.ok) showToast(r.ok);
    return r;
  }, undefined);
  const e = state?.errors;
  return (
    <form action={run} className="space-y-4">
      {state?.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="date" value={today} />
      {branches.length > 1 ? (
        <Field label="Branch" htmlFor="branchId" error={e?.branchId}>
          <Select id="branchId" name="branchId">
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
      ) : (
        <input type="hidden" name="branchId" value={branches[0]?.id ?? ""} />
      )}
      <p className="text-sm text-gray-600">Cash you took today: <span className="font-semibold text-gray-950">{formatINR(expected)}</span></p>
      <Field label="Cash counted" htmlFor="counted" required error={e?.counted}>
        <AffixInput prefix="₹" id="counted" name="counted" inputMode="decimal" required defaultValue={closedCount ?? undefined} />
      </Field>
      <Field label="Note" htmlFor="close-note" error={e?.note} help="Needed when the count doesn't match.">
        <Input id="close-note" name="note" maxLength={300} />
      </Field>
      <Button type="submit" variant="solid" icon={CheckIcon} disabled={pending}>{pending ? "Saving…" : closedCount !== null ? "Update the count" : "Close the day"}</Button>
    </form>
  );
}

export function ConfirmDayAction({ closeId }: { closeId: number }) {
  return <ActionModal label="Confirm" icon={<CheckBadgeIcon />} title="Confirm this count?" description="You checked the cash handed over." submitLabel="Confirm" action={confirmCashDay.bind(null, closeId)} />;
}

export function UpgradeAction({
  enrolmentId,
  currentTotal,
  courses,
  batches,
  today,
}: {
  enrolmentId: number;
  currentTotal: number;
  courses: { id: number; name: string; total: number }[];
  batches: { id: number; name: string; courseId: number; seatsLeft: number }[];
  today: string;
}) {
  const bigger = courses.filter((c) => c.total > currentTotal);
  const [courseId, setCourseId] = useState<number | "">(bigger[0]?.id ?? "");
  const course = bigger.find((c) => c.id === courseId);
  return (
    <ActionModal
      label="Upgrade"
      icon={<ArrowTrendingUpIcon />}
      title="Upgrade to a bigger course"
      description="The fee difference is added to the fees as a new instalment. Payments so far stay."
      submitLabel="Upgrade"
      action={upgradeCourse.bind(null, enrolmentId)}
      disabledText={bigger.length ? undefined : "No course costs more than this one."}
    >
      <div className="space-y-4">
        <Field label="New course" htmlFor="up-course" required>
          <Select id="up-course" name="courseId" value={courseId} onChange={(ev) => setCourseId(Number(ev.target.value))}>
            {bigger.map((c) => (
              <option key={c.id} value={c.id}>{c.name} · {formatINR(c.total)}</option>
            ))}
          </Select>
        </Field>
        {course && <p className="text-sm text-gray-600">Difference: <span className="font-semibold text-gray-950">{formatINR(course.total - currentTotal)}</span> (the current discount is kept)</p>}
        <Field label="Batch" htmlFor="up-batch">
          <Select id="up-batch" name="batchId" defaultValue="">
            <option value="">No batch yet</option>
            {batches.filter((b) => b.courseId === courseId).map((b) => (
              <option key={b.id} value={b.id} disabled={b.seatsLeft <= 0}>{b.name} · {b.seatsLeft > 0 ? `${b.seatsLeft} seats left` : "full"}</option>
            ))}
          </Select>
        </Field>
        <Field label="Difference due on" htmlFor="up-due">
          <Input id="up-due" name="dueDate" type="date" defaultValue={today} />
        </Field>
        <Field label="Reason (optional)" htmlFor="up-reason">
          <Input id="up-reason" name="reason" maxLength={300} />
        </Field>
      </div>
    </ActionModal>
  );
}
