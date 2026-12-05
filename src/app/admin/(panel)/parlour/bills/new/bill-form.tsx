"use client";

import { useActionState, useState } from "react";
import { TrashIcon } from "@heroicons/react/24/outline";
import { createBill } from "@/modules/parlour/actions";
import { billTotals, PAY_MODES, type BillLine } from "@/modules/parlour/rules";
import { formatINR } from "@/lib/money";
import { FormStatus } from "@/components/form-status";
import { Button, Field, Input, Select } from "@/components/ui";

type Props = {
  services: { id: number; name: string; price: number }[];
  appointment: { id: number; client: string; line: BillLine } | null;
  maxDiscountPercent: number;
};

/** Add services, a discount and the payment mode; saving opens the printable bill. */
export function BillForm({ services, appointment, maxDiscountPercent }: Props) {
  const [state, run, pending] = useActionState(createBill, undefined);
  const [lines, setLines] = useState<BillLine[]>(appointment ? [appointment.line] : []);
  const [discount, setDiscount] = useState(0);
  const t = billTotals(lines, discount);
  const set = (i: number, patch: Partial<BillLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <form action={run} className="space-y-6">
      <FormStatus state={state} />
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      {appointment ? (
        <>
          <input type="hidden" name="appointmentId" value={appointment.id} />
          <p className="text-sm"><span className="text-gray-500">Client </span><span className="font-medium text-gray-950">{appointment.client}</span></p>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client phone"><Input name="phone" type="tel" required placeholder="98765 43210" /></Field>
          <Field label="Name" help="Only needed for a new client"><Input name="name" /></Field>
        </div>
      )}

      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="flex-1 text-sm font-medium text-gray-950">{l.name}</span>
            <Input type="number" min={1} max={99} value={l.qty} onChange={(e) => set(i, { qty: Math.max(1, Math.round(Number(e.target.value)) || 1) })} className="w-16" aria-label="Quantity" />
            <Input type="number" min={0} step="0.01" value={l.price} onChange={(e) => set(i, { price: Math.max(0, Number(e.target.value) || 0) })} className="w-28" aria-label="Price" />
            <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="rounded p-1 text-gray-400 hover:text-red-600" aria-label="Remove"><TrashIcon className="size-5" /></button>
          </div>
        ))}
        <Select
          value=""
          onChange={(e) => {
            const s = services.find((x) => x.id === Number(e.target.value));
            if (s) setLines((ls) => [...ls, { name: s.name, price: s.price, qty: 1 }]);
          }}
        >
          <option value="">+ Add a service</option>
          {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {formatINR(s.price)}</option>)}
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
      </div>

      <dl className="space-y-1 border-t border-gray-200 pt-4 text-sm">
        <div className="flex justify-between"><dt className="text-gray-500">Subtotal</dt><dd>{formatINR(t.subtotal)}</dd></div>
        {t.discount > 0 && <div className="flex justify-between"><dt className="text-gray-500">Discount</dt><dd>− {formatINR(t.discount)}</dd></div>}
        <div className="flex justify-between text-base font-bold text-gray-950"><dt>Total</dt><dd>{formatINR(t.total)}</dd></div>
      </dl>

      <Button type="submit" disabled={pending || !lines.length}>{pending ? "Saving…" : "Save and print"}</Button>
    </form>
  );
}
