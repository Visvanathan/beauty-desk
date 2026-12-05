"use client";

import { useActionState, useState } from "react";
import { LockClosedIcon } from "@heroicons/react/24/outline";
import type { CheckoutState } from "@/modules/learning/checkout-actions";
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

type Props = {
  action: (s: CheckoutState, fd: FormData) => Promise<CheckoutState>;
  needsCode: boolean;
  total: string;
  /** a free course: no coupon, no gift, "Enrol free" */
  free?: boolean;
  prefill: { name: string; phone: string; email: string; state: string };
};

/** Who are you → (a gift: who it's for) → coupon → phone code (when asked) → pay on Razorpay's page. */
export function CheckoutForm({ action: run, needsCode, total, free = false, prefill }: Props) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(run, { values: prefill });
  const v: Record<string, string> = { coupon: "", gift: "", learnerName: "", learnerPhone: "", learnerEmail: "", giftMessage: "", ...prefill, ...state.values };
  const [intent, setIntent] = useState("pay");
  const [gift, setGift] = useState(v.gift === "on");
  const codeStep = needsCode && state.codeSent;
  const payLabel = free ? "Enrol free" : state.coupon?.ok ? `Pay ${state.coupon.total}` : `Pay ${total}`;

  return (
    <form action={action} className="space-y-5" onSubmit={(e) => setIntent(((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? "pay")}>
      {state.error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">{state.error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-sm font-semibold text-secondary">{gift ? "Your name" : "Full name"}</span>
          <input name="name" defaultValue={v.name} autoComplete="name" required className={`${field} mt-1.5`} />
          <Err list={state.errors?.name} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-secondary">{gift ? "Your mobile number" : "Mobile number"}</span>
          <input name="phone" defaultValue={v.phone} inputMode="tel" autoComplete="tel" required readOnly={Boolean(codeStep)} className={`${field} mt-1.5`} />
          <Err list={state.errors?.phone} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-secondary">{gift ? "Your email" : "Email"} <span className="font-normal text-muted">(optional)</span></span>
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

      {!free && (
        <label className="flex items-start gap-3 rounded-2xl border border-line p-4">
          <input type="checkbox" name="gift" checked={gift} onChange={(e) => setGift(e.target.checked)} className="mt-1 size-4 accent-[var(--color-primary)]" />
          <span>
            <span className="block text-sm font-semibold text-secondary">This is a gift, or I&apos;m paying for someone else</span>
            <span className="block text-xs text-muted">The course goes to their phone number; they sign in with it.</span>
          </span>
        </label>
      )}

      {gift && (
        <div className="grid gap-4 rounded-2xl bg-accent/40 p-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="text-sm font-semibold text-secondary">Learner&apos;s full name</span>
            <input name="learnerName" defaultValue={v.learnerName} required className={`${field} mt-1.5`} />
            <Err list={state.errors?.learnerName} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold text-secondary">Learner&apos;s mobile number</span>
            <input name="learnerPhone" defaultValue={v.learnerPhone} inputMode="tel" required className={`${field} mt-1.5`} />
            <Err list={state.errors?.learnerPhone} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold text-secondary">Learner&apos;s email <span className="font-normal text-muted">(optional)</span></span>
            <input name="learnerEmail" type="email" defaultValue={v.learnerEmail} className={`${field} mt-1.5`} />
            <Err list={state.errors?.learnerEmail} />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-sm font-semibold text-secondary">A message for them <span className="font-normal text-muted">(optional)</span></span>
            <input name="giftMessage" defaultValue={v.giftMessage} maxLength={300} className={`${field} mt-1.5`} />
          </label>
        </div>
      )}

      {!free && (
      <div>
        <span className="text-sm font-semibold text-secondary">Coupon code</span>
        <div className="mt-1.5 flex gap-2">
          <input name="coupon" defaultValue={v.coupon} className={`${field} uppercase`} placeholder="Optional" />
          <button name="intent" value="apply" formNoValidate disabled={pending} className="shrink-0 rounded-xl border border-line-strong/60 px-4 text-sm font-semibold text-secondary hover:border-primary hover:text-primary disabled:opacity-60">Apply</button>
        </div>
        {state.coupon?.message && <p className={`mt-1.5 text-sm ${state.coupon.ok ? "text-green-700" : "text-red-700"}`}>{state.coupon.message}</p>}
      </div>
      )}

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
          {!free && <LockClosedIcon className="size-4" />} {pending && intent === "pay" ? (free ? "Enrolling…" : "Opening payment…") : payLabel}
        </button>
      )}
      <p className="text-center text-xs leading-5 text-muted">{free ? "Your lessons open in the student portal straight away." : "Pay securely with UPI, cards, net banking or wallets on Razorpay. Your invoice and portal access arrive as soon as the payment goes through."}</p>
    </form>
  );
}
