"use client";

import { useActionState } from "react";
import { sendClientCode, verifyClientCode, type ClientCodeState } from "@/modules/clients/login-actions";

const field = "w-full rounded-xl border border-line-strong/60 bg-white px-4 py-3.5 text-[15px] outline-none transition placeholder:text-muted/70 focus:border-primary focus:ring-4 focus:ring-primary/10";
const button = "w-full rounded-full bg-primary px-5 py-4 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700 disabled:opacity-60";
const label = "mb-2 block text-sm font-medium text-secondary";

/** Parlour client sign-in: phone number + a code. */
export function ClientLoginForm({ otp }: { otp: boolean }) {
  if (!otp) return <p className="mt-7 text-sm leading-6 text-muted">Client sign-in isn&apos;t available yet. Please call or WhatsApp us to book.</p>;
  return (
    <div className="mt-7">
      <PhoneForm />
    </div>
  );
}

function PhoneForm() {
  const [sent, send, sending] = useActionState<ClientCodeState, FormData>(sendClientCode, {});
  const [checked, check, checking] = useActionState<ClientCodeState, FormData>(verifyClientCode, {});
  const phone = checked.phone ?? sent.phone ?? "";
  if (!sent.sent && !checked.sent) {
    return (
      <form action={send} className="space-y-5">
        <div>
          <label className={label} htmlFor="client-phone">Phone number</label>
          <input id="client-phone" name="phone" type="tel" autoComplete="tel" required defaultValue={phone} className={field} placeholder="Your mobile number" />
        </div>
        {sent.error && <p role="alert" className="text-sm text-red-700">{sent.error}</p>}
        <button disabled={sending} className={button}>{sending ? "Sending…" : "Send me a code"}</button>
        <p className="text-center text-xs leading-5 text-muted">We send a 6-digit code on WhatsApp or SMS. New here? The code opens your account.</p>
      </form>
    );
  }
  return (
    <div className="space-y-4">
      <form action={check} className="space-y-5">
        <input type="hidden" name="phone" value={phone} />
        <p className="text-sm leading-6 text-muted">A code is on its way to {phone}.</p>
        <div>
          <label className={label} htmlFor="client-otp">Code</label>
          <input id="client-otp" name="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className={`${field} text-center text-2xl tracking-[.4em]`} placeholder="••••••" />
        </div>
        <div>
          <label className={label} htmlFor="client-name">Your name <span className="font-normal text-muted">(only if you&apos;re new)</span></label>
          <input id="client-name" name="name" autoComplete="name" maxLength={120} className={field} />
        </div>
        {(checked.error ?? sent.error) && <p role="alert" className="text-sm text-red-700">{checked.error ?? sent.error}</p>}
        <button disabled={checking} className={button}>{checking ? "Checking…" : "Sign in"}</button>
      </form>
      <form action={send}>
        <input type="hidden" name="phone" value={phone} />
        <button disabled={sending} className="w-full text-sm font-semibold text-primary disabled:opacity-60">{sending ? "Sending…" : "Send the code again"}</button>
      </form>
    </div>
  );
}
