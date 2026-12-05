"use client";

import { useActionState, useState, useTransition } from "react";
import { TrashIcon } from "@heroicons/react/24/outline";
import { checkVoucher, createBill, lookupClient, type ClientExtras } from "@/modules/parlour/actions";
import { billTotals, PAY_MODES, type BillLine, type PlanKind } from "@/modules/parlour/rules";
import { formatINR } from "@/lib/money";
import { FormStatus } from "@/components/form-status";
import { Button, Field, Input, Select } from "@/components/ui";

type Props = {
  services: { id: number; name: string; price: number }[];
  plans: { id: number; kind: PlanKind; name: string; price: number; discountPercent: number | null }[];
  appointment: { id: number; client: string; line: BillLine; extras: Omit<ClientExtras, "name"> } | null;
  maxDiscountPercent: number;
  gst: { rate: number; inclusive: boolean };
};

const fixedPrice = (l: BillLine) => l.kind === "PACKAGE" || l.kind === "MEMBERSHIP" || l.kind === "PACKAGE_USE";
const endsOn = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Services, packages, memberships and gift vouchers; the membership discount, GST and a voucher are worked out here and again on the server. */
export function BillForm({ services, plans, appointment, maxDiscountPercent, gst }: Props) {
  const [state, run, pending] = useActionState(createBill, undefined);
  const [lines, setLines] = useState<BillLine[]>(appointment ? [appointment.line] : []);
  const [discount, setDiscount] = useState(0);
  const [extras, setExtras] = useState<ClientExtras | Omit<ClientExtras, "name"> | null>(appointment?.extras ?? null);
  const [voucher, setVoucher] = useState<{ code: string; balance: number } | null>(null);
  const [voucherText, setVoucherText] = useState("");
  const [voucherError, setVoucherError] = useState("");
  const [looking, startLookup] = useTransition();

  // a membership bought on this bill counts straight away
  const memberPercent = Math.max(extras?.membership?.percent ?? 0, ...lines.filter((l) => l.kind === "MEMBERSHIP").map((l) => plans.find((p) => p.id === l.ref)?.discountPercent ?? 0));
  const t = billTotals(lines, discount, { memberPercent, gstRate: gst.rate, gstInclusive: gst.inclusive, voucherBalance: voucher?.balance });
  const set = (i: number, patch: Partial<BillLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const add = (l: BillLine) => setLines((ls) => [...ls, l]);

  /** One session from a package: replaces the paid line for the same service, if there is one. */
  function takeSession(pk: ClientExtras["packages"][number]) {
    setLines((ls) => {
      const used = ls.filter((l) => l.kind === "PACKAGE_USE" && l.ref === pk.id).reduce((a, l) => a + l.qty, 0);
      if (used >= pk.left) return ls;
      const line: BillLine = { kind: "PACKAGE_USE", ref: pk.id, name: `${pk.name} (session)`, price: 0, qty: 1 };
      const i = ls.findIndex((l) => (l.kind ?? "SERVICE") === "SERVICE" && l.ref === pk.serviceId);
      return i >= 0 ? ls.map((l, j) => (j === i ? line : l)) : [...ls, line];
    });
  }

  return (
    <form action={run} className="space-y-6">
      <FormStatus state={state} />
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <input type="hidden" name="voucher" value={voucher?.code ?? ""} />
      {appointment ? (
        <>
          <input type="hidden" name="appointmentId" value={appointment.id} />
          <p className="text-sm"><span className="text-gray-500">Client </span><span className="font-medium text-gray-950">{appointment.client}</span></p>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client phone" help={looking ? "Looking up…" : extras && "name" in extras ? `Regular client: ${extras.name}` : undefined}>
            <Input name="phone" type="tel" required placeholder="98765 43210" onBlur={(e) => { const v = e.target.value; startLookup(async () => setExtras(await lookupClient(v))); }} />
          </Field>
          <Field label="Name" help="Only needed for a new client"><Input name="name" /></Field>
        </div>
      )}

      {extras && (extras.membership || extras.packages.length > 0) && (
        <div className="space-y-2 rounded-lg bg-primary-50 p-3 text-sm">
          {extras.membership && <p><span className="font-medium text-gray-950">{extras.membership.name}</span>: {extras.membership.percent}% off services, till {endsOn(extras.membership.endsAt)}</p>}
          {extras.packages.map((pk) => (
            <div key={pk.id} className="flex flex-wrap items-center justify-between gap-2">
              <span><span className="font-medium text-gray-950">{pk.name}</span>: {pk.left} session{pk.left === 1 ? "" : "s"} left, till {endsOn(pk.endsAt)}</span>
              <Button type="button" variant="secondary" onClick={() => takeSession(pk)}>Use 1 session</Button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="flex-1 text-sm font-medium text-gray-950">{l.name}</span>
            {l.kind === "PACKAGE_USE" ? (
              <span className="text-sm text-gray-500">From package</span>
            ) : (
              <>
                {l.kind !== "VOUCHER" && !fixedPrice(l) && <Input type="number" min={1} max={99} value={l.qty} onChange={(e) => set(i, { qty: Math.max(1, Math.round(Number(e.target.value)) || 1) })} className="w-16" aria-label="Quantity" />}
                {fixedPrice(l) ? (
                  <span className="w-28 text-right text-sm">{formatINR(l.price)}</span>
                ) : (
                  <Input type="number" min={0} step="0.01" value={l.price} onChange={(e) => set(i, { price: Math.max(0, Number(e.target.value) || 0) })} className="w-28" aria-label={l.kind === "VOUCHER" ? "Voucher amount" : "Price"} />
                )}
              </>
            )}
            <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="rounded p-1 text-gray-400 hover:text-red-600" aria-label="Remove"><TrashIcon className="size-5" /></button>
          </div>
        ))}
        <Select
          value=""
          onChange={(e) => {
            const [kind, id] = e.target.value.split(":");
            if (kind === "S") {
              const s = services.find((x) => x.id === Number(id));
              if (s) add({ kind: "SERVICE", ref: s.id, name: s.name, price: s.price, qty: 1 });
            } else if (kind === "P") {
              const p = plans.find((x) => x.id === Number(id));
              if (p) add({ kind: p.kind, ref: p.id, name: p.name, price: p.price, qty: 1 });
            } else if (kind === "V") add({ kind: "VOUCHER", name: "Gift voucher", price: 1000, qty: 1 });
          }}
        >
          <option value="">+ Add a service, package, membership or gift voucher</option>
          <optgroup label="Services">{services.map((s) => <option key={s.id} value={`S:${s.id}`}>{s.name} · {formatINR(s.price)}</option>)}</optgroup>
          {plans.some((p) => p.kind === "PACKAGE") && <optgroup label="Sell a package">{plans.filter((p) => p.kind === "PACKAGE").map((p) => <option key={p.id} value={`P:${p.id}`}>{p.name} · {formatINR(p.price)}</option>)}</optgroup>}
          {plans.some((p) => p.kind === "MEMBERSHIP") && <optgroup label="Sell a membership">{plans.filter((p) => p.kind === "MEMBERSHIP").map((p) => <option key={p.id} value={`P:${p.id}`}>{p.name} · {formatINR(p.price)}</option>)}</optgroup>}
          <optgroup label="Gift voucher"><option value="V:">Sell a gift voucher (type the amount)</option></optgroup>
        </Select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Discount (₹)" help={maxDiscountPercent < 100 ? `Up to ${maxDiscountPercent}% for your role` : undefined}>
          <Input name="discount" type="number" min={0} step="0.01" value={discount || ""} onChange={(e) => setDiscount(Number(e.target.value) || 0)} />
        </Field>
        <Field label="Paid by">
          <Select name="mode" required defaultValue="CASH">
            {Object.entries(PAY_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Gift voucher code" help={voucherError || (voucher ? `${formatINR(voucher.balance)} on this voucher` : "If the client pays with a voucher")} error={voucherError ? [voucherError] : undefined}>
          <div className="flex gap-2">
            <Input value={voucherText} onChange={(e) => { setVoucherText(e.target.value); setVoucher(null); setVoucherError(""); }} placeholder="e.g. K7M2QX9A" className="uppercase" />
            <Button type="button" variant="secondary" disabled={!voucherText.trim()} onClick={async () => { const r = await checkVoucher(voucherText); if ("error" in r) setVoucherError(r.error); else setVoucher(r); }}>Check</Button>
          </div>
        </Field>
      </div>

      <dl className="space-y-1 border-t border-gray-200 pt-4 text-sm">
        <div className="flex justify-between"><dt className="text-gray-500">Subtotal</dt><dd>{formatINR(t.subtotal)}</dd></div>
        {t.memberDiscount > 0 && <div className="flex justify-between"><dt className="text-gray-500">Membership {memberPercent}% off</dt><dd>− {formatINR(t.memberDiscount)}</dd></div>}
        {t.discount > 0 && <div className="flex justify-between"><dt className="text-gray-500">Discount</dt><dd>− {formatINR(t.discount)}</dd></div>}
        {t.gst > 0 && <div className="flex justify-between"><dt className="text-gray-500">GST {gst.rate}%{gst.inclusive ? " (included)" : ""}</dt><dd>{gst.inclusive ? "" : "+ "}{formatINR(t.gst)}</dd></div>}
        <div className="flex justify-between font-semibold text-gray-950"><dt>Total</dt><dd>{formatINR(t.total)}</dd></div>
        {t.voucherUsed > 0 && <div className="flex justify-between"><dt className="text-gray-500">Gift voucher</dt><dd>− {formatINR(t.voucherUsed)}</dd></div>}
        <div className="flex justify-between text-base font-bold text-gray-950"><dt>To pay</dt><dd>{formatINR(t.toPay)}</dd></div>
      </dl>

      <Button type="submit" disabled={pending || !lines.length}>{pending ? "Saving…" : "Save and print"}</Button>
    </form>
  );
}
