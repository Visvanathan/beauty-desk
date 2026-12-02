"use client";

import { useActionState, useState } from "react";
import { LockClosedIcon } from "@heroicons/react/24/outline";
import { checkout, type CheckoutState } from "@/modules/learning/checkout-actions";
import { btn, field } from "@/components/public-site";

const STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir",
  "Ladakh", "Lakshadweep", "Puducherry",
];

function Err({ list }: { list?: string[] }) {
  return list?.[0] ? <p className="mt-1.5 text-sm text-red-700">{list[0]}</p> : null;
}

/** Who are you → coupon → phone code (when asked) → pay on Razorpay's page. */
export function CheckoutForm({ courseId, needsCode, total, prefill }: { courseId: number; needsCode: boolean; total: string; prefill: { name: string; phone: string; email: string; state: string } }) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(checkout.bind(null, courseId), { values: prefill });
  const v: Record<string, string> = { coupon: "", ...prefill, ...state.values };
  const [intent, setIntent] = useState("pay");
  const codeStep = needsCode && state.codeSent;
  const payLabel = state.coupon?.ok ? `Pay ${state.coupon.total}` : `Pay ${total}`;

  return (
    <form action={action} className="space-y-5" onSubmit={(e) => setIntent(((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? "pay")}>
      {state.error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">{state.error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-sm font-semibold text-secondary">Full name</span>
          <input name="name" defaultValue={v.name} autoComplete="name" required className={`${field} mt-1.5`} />
          <Err list={state.errors?.name} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-secondary">Mobile number</span>
          <input name="phone" defaultValue={v.phone} inputMode="tel" autoComplete="tel" required readOnly={Boolean(codeStep)} className={`${field} mt-1.5`} />
          <Err list={state.errors?.phone} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-secondary">Email <span className="font-normal text-muted">(for the invoice)</span></span>
          <input name="email" type="email" defaultValue={v.email} autoComplete="email" className={`${field} mt-1.5`} />
          <Err list={state.errors?.email} />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-semibold text-secondary">State <span className="font-normal text-muted">(for GST)</span></span>
          <select name="state" defaultValue={v.state} className={`${field} mt-1.5`}>
            <option value="">Choose your state</option>
            {STATES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>

      <div>
        <span className="text-sm font-semibold text-secondary">Coupon code</span>
        <div className="mt-1.5 flex gap-2">
          <input name="coupon" defaultValue={v.coupon} className={`${field} uppercase`} placeholder="Optional" />
          <button name="intent" value="apply" formNoValidate disabled={pending} className="shrink-0 rounded-xl border border-line-strong/60 px-4 text-sm font-semibold text-secondary hover:border-primary hover:text-primary disabled:opacity-60">Apply</button>
        </div>
        {state.coupon?.message && <p className={`mt-1.5 text-sm ${state.coupon.ok ? "text-green-700" : "text-red-700"}`}>{state.coupon.message}</p>}
      </div>

      {codeStep && (
        <label className="block rounded-2xl bg-accent/60 p-4">
          <span className="text-sm font-semibold text-secondary">Code sent to your phone</span>
          <input name="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus className={`${field} mt-1.5 tracking-[.4em]`} />
          <Err list={state.errors?.otp} />
          <button name="intent" value="code" formNoValidate className="mt-2 text-sm font-semibold text-primary hover:underline">Send a new code</button>
        </label>
      )}

      {needsCode && !codeStep ? (
        <button name="intent" value="code" disabled={pending} className={`${btn} w-full`}>{pending && intent === "code" ? "Sending…" : "Confirm my phone"}</button>
      ) : (
        <button name="intent" value="pay" disabled={pending} className={`${btn} w-full`}>
          <LockClosedIcon className="size-4" /> {pending && intent === "pay" ? "Opening payment…" : payLabel}
        </button>
      )}
      <p className="text-center text-xs leading-5 text-muted">Pay securely with UPI, cards, net banking or wallets on Razorpay. Your receipt and portal access arrive as soon as the payment goes through.</p>
    </form>
  );
}
