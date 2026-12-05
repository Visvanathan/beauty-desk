"use client";

import { useActionState, useState } from "react";
import { clientLogin, sendClientCode, verifyClientCode, type ClientCodeState, type ClientLoginState } from "@/modules/clients/login-actions";

const field = "w-full rounded-xl border border-line-strong/60 bg-white px-4 py-3.5 text-[15px] outline-none transition placeholder:text-muted/70 focus:border-primary focus:ring-4 focus:ring-primary/10";
const button = "w-full rounded-full bg-primary px-5 py-4 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700 disabled:opacity-60";
const label = "mb-2 block text-sm font-medium text-secondary";

type Mode = "password" | "code";
const LABELS: Record<Mode, string> = { password: "Phone & password", code: "Phone code" };

/** Client sign-in: phone number + the password given at the front desk, or a phone code when SMS / WhatsApp is set up. */
export function ClientLoginForm({ otp, demo }: { otp: boolean; demo?: { phone: string; password: string } }) {
  const modes: Mode[] = otp ? ["password", "code"] : ["password"];
  const [mode, setMode] = useState<Mode>("password");
  return (
    <div className="mt-7">
      {modes.length > 1 && (
        <div className="mb-6 flex gap-6 border-b border-line text-sm font-semibold" role="tablist">
          {modes.map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={mode === m ? "-mb-px border-b-2 border-primary pb-3 text-secondary" : "-mb-px border-b-2 border-transparent pb-3 text-muted hover:text-secondary"}>
              {LABELS[m]}
            </button>
          ))}
        </div>
      )}
      {mode === "password" ? <PasswordForm demo={demo} /> : <PhoneForm />}
    </div>
  );
}

function PasswordForm({ demo }: { demo?: { phone: string; password: string } }) {
  const [state, action, pending] = useActionState<ClientLoginState, FormData>(clientLogin, {});
  return (
    <form action={action} className="space-y-5">
      {demo && (
        <p className="rounded-xl border border-line bg-card px-4 py-3 text-sm leading-6 text-muted">
          Demo client: phone <span className="font-mono font-semibold text-secondary">{demo.phone}</span>, password <span className="font-mono font-semibold text-secondary">{demo.password}</span>
        </p>
      )}
      <div>
        <label className={label} htmlFor="client-login-phone">Phone number</label>
        <input id="client-login-phone" name="phone" type="tel" autoComplete="tel" required defaultValue={state.phone ?? demo?.phone} className={field} placeholder="Your mobile number" />
      </div>
      <div>
        <label className={label} htmlFor="client-login-password">Password</label>
        <input id="client-login-password" name="password" type="password" autoComplete="current-password" required defaultValue={demo?.password} className={field} placeholder="Your password" />
      </div>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className={button}>{pending ? "Signing in…" : "Sign in"}</button>
      <p className="text-center text-xs leading-5 text-muted">Ask us at the front desk for your password on your next visit.</p>
    </form>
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
