"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { requestBooking } from "@/modules/parlour/public-actions";
import { Field, Input, Select, Textarea } from "@/components/ui";

export function BookingForm({ services, signedInAs, today, picked }: { services: { id: number; label: string }[]; signedInAs: string | null; today: string; picked?: number }) {
  const [state, action, pending] = useActionState(requestBooking, undefined);

  if (state?.sent) {
    return (
      <div className="py-6 text-center">
        <CheckCircleIcon className="mx-auto size-14 text-green-500" aria-hidden />
        <h2 className="mt-4 text-xl font-bold text-gray-950">Request sent</h2>
        <p className="mt-2 text-gray-600">We&apos;ll call or WhatsApp you shortly to confirm your time.</p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      {state?.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden"><input name="company" tabIndex={-1} autoComplete="off" /></div>
      {signedInAs ? (
        <p className="text-sm text-gray-600">Booking as <span className="font-semibold text-gray-950">{signedInAs}</span></p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name"><Input name="name" autoComplete="name" required /></Field>
            <Field label="Mobile number"><Input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98400 12345" required /></Field>
          </div>
          <p className="text-xs text-gray-500">Been here before? <Link href="/login?as=client" className="font-semibold text-primary-600">Log in</Link> to see your appointments and bills.</p>
        </>
      )}
      <Field label="Service">
        <Select name="serviceId" required defaultValue={picked ? String(picked) : ""}>
          <option value="" disabled>Pick a service</option>
          {services.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date"><Input name="date" type="date" min={today} required /></Field>
        <Field label="Time (preferred)"><Input name="time" type="time" step={900} /></Field>
      </div>
      <Field label="Anything else"><Textarea name="notes" rows={2} maxLength={800} /></Field>
      <button type="submit" disabled={pending} className="w-full rounded-lg bg-primary-600 px-4 py-3 text-base font-semibold text-white shadow-sm hover:bg-primary-700 disabled:opacity-70">{pending ? "Sending…" : "Request appointment"}</button>
    </form>
  );
}
