"use client";

import { useActionState, useState } from "react";
import { studentLogin, type StudentLoginState } from "@/modules/students/login-actions";
import { sendLoginCode, verifyLoginCode, type CodeState } from "@/modules/students/welcome-actions";

const field = "w-full rounded-xl border border-line bg-white px-4 py-3 outline-none focus:border-primary";
const button = "w-full rounded-full bg-primary px-5 py-3.5 text-sm font-semibold text-white disabled:opacity-60";
const label = "mb-2 block text-sm font-medium text-secondary";

/** Student sign-in: phone number + a code (default, when codes are set up), or student ID + password. */
export function StudentLoginForm({ otp }: { otp: boolean }) {
  const [mode, setMode] = useState<"phone" | "password">(otp ? "phone" : "password");
  return (
    <div className="mt-7">
      {otp && (
        <div className="mb-6 grid grid-cols-2 rounded-full bg-accent p-1 text-sm font-semibold" role="tablist">
          {(["phone", "password"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={mode === m ? "rounded-full bg-card py-2 text-secondary shadow-sm" : "py-2 text-muted"}>
              {m === "phone" ? "Phone number" : "Student ID"}
            </button>
          ))}
        </div>
      )}
      {mode === "phone" ? <PhoneForm /> : <PasswordForm />}
    </div>
  );
}

function PhoneForm() {
  const [sent, send, sending] = useActionState<CodeState, FormData>(sendLoginCode, {});
  const [checked, check, checking] = useActionState<CodeState, FormData>(verifyLoginCode, {});
  const phone = checked.phone ?? sent.phone ?? "";
  if (!sent.sent && !checked.sent) {
    return (
      <form action={send} className="space-y-5">
        <div>
          <label className={label} htmlFor="phone">Phone number</label>
          <input id="phone" name="phone" type="tel" autoComplete="tel" required defaultValue={phone} className={field} placeholder="The number you gave at admission" />
        </div>
        {sent.error && <p role="alert" className="text-sm text-red-700">{sent.error}</p>}
        <button disabled={sending} className={button}>{sending ? "Sending…" : "Send me a code"}</button>
        <p className="text-center text-xs leading-5 text-muted">We send a 6-digit code on WhatsApp or SMS.</p>
      </form>
    );
  }
  return (
    <div className="space-y-4">
      <form action={check} className="space-y-5">
        <input type="hidden" name="phone" value={phone} />
        <p className="text-sm leading-6 text-muted">If {phone} belongs to a student, a code is on its way.</p>
        <div>
          <label className={label} htmlFor="otp">Code</label>
          <input id="otp" name="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className={`${field} text-center text-2xl tracking-[.4em]`} placeholder="••••••" />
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

function PasswordForm() {
  const [state, action, pending] = useActionState<StudentLoginState, FormData>(studentLogin, {});
  return (
    <form action={action} className="space-y-5">
      <div>
        <label className={label} htmlFor="admissionNo">Student ID</label>
        <input id="admissionNo" name="admissionNo" autoComplete="username" required defaultValue={state.admissionNo} className={field} placeholder="Your admission number" />
      </div>
      <div>
        <label className={label} htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={field} placeholder="Your password" />
      </div>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className={button}>{pending ? "Signing in…" : "Sign in"}</button>
      <p className="text-center text-xs leading-5 text-muted">Use the student ID and password provided by your academy. Contact them if you need your password set or reset.</p>
    </form>
  );
}
