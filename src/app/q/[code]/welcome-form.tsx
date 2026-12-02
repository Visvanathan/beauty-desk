"use client";

import { useActionState } from "react";
import { confirmWelcome, sendWelcomeCode, type CodeState } from "@/modules/students/welcome-actions";

const input = "w-full rounded-xl border border-line bg-white px-4 py-3 text-center text-2xl tracking-[.4em] outline-none focus:border-primary";
const button = "w-full rounded-full bg-primary px-5 py-3.5 text-sm font-semibold text-white disabled:opacity-60";

/** Welcome QR on the student's phone: send a code, then type it. */
export function WelcomeForm({ code, ending }: { code: string; ending: string }) {
  const [sent, send, sending] = useActionState<CodeState, FormData>(sendWelcomeCode.bind(null, code), {});
  const [checked, check, checking] = useActionState<CodeState, FormData>(confirmWelcome.bind(null, code), {});
  const error = checked.error ?? sent.error;

  if (!sent.sent && !checked.sent) {
    return (
      <form action={send} className="mt-7 space-y-4">
        <p className="text-sm leading-6 text-muted">We&apos;ll send a 6-digit code to your phone number ending <strong className="text-secondary">{ending}</strong>.</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={sending} className={button}>{sending ? "Sending…" : "Send code"}</button>
        <p className="text-xs leading-5 text-muted">Not your number? Ask the academy desk to correct it and give you a new welcome QR.</p>
      </form>
    );
  }
  return (
    <div className="mt-7 space-y-4">
      <form action={check} className="space-y-4">
        <label htmlFor="otp" className="block text-sm font-medium text-secondary">Code sent to the phone ending {ending}</label>
        <input id="otp" name="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className={input} placeholder="••••••" />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={checking} className={button}>{checking ? "Checking…" : "Open my account"}</button>
      </form>
      <form action={send}>
        <button disabled={sending} className="w-full text-sm font-semibold text-primary disabled:opacity-60">{sending ? "Sending…" : "Send the code again"}</button>
      </form>
    </div>
  );
}
