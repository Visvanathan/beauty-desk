"use client";

import { useState, useTransition } from "react";
import { approveQrLogin, denyQrLogin, signOutOtherDevices } from "@/modules/qr/actions";
import type { Audience } from "@/modules/qr/login-rules";

const button = "w-full rounded-full px-5 py-3.5 text-sm font-semibold disabled:opacity-60";

/** The phone's half of QR sign-in (docs/QR-LOGIN.md § 4.3): device details, number match for staff, Approve or "This wasn't me". */
export function ApproveLogin({ code, audience, choices }: { code: string; audience: Audience; choices: number[] | null }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<{ kind: "approved" | "denied" | "error"; text: string } | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [pending, start] = useTransition();

  if (result?.kind === "approved") {
    return (
      <div className="mt-6 rounded-2xl bg-green-50 p-5 text-green-800">
        <p className="text-lg font-semibold">Approved</p>
        <p className="mt-1 text-sm">{result.text}</p>
      </div>
    );
  }
  if (result?.kind === "denied") {
    return (
      <div className="mt-6 space-y-4">
        <div className="rounded-2xl bg-amber-50 p-5 text-amber-900">
          <p className="font-semibold">{result.text}</p>
          <p className="mt-1 text-sm">If you didn&apos;t start this, someone may have sent you their code. You can also sign out of every other device.</p>
        </div>
        {signedOut ? (
          <p className="text-sm font-semibold text-green-700">Signed out of all your other devices.</p>
        ) : (
          <button type="button" disabled={pending} onClick={() => start(async () => setSignedOut((await signOutOtherDevices(audience)).ok))} className={`${button} border border-line text-secondary`}>
            {pending ? "Signing out…" : "Sign out all my other devices"}
          </button>
        )}
      </div>
    );
  }

  const approve = () =>
    start(async () => {
      const r = await approveQrLogin(code, picked);
      setResult(r.ok ? { kind: "approved", text: `${r.device} is signing in now. You can put your phone away.` } : { kind: r.denied ? "denied" : "error", text: r.error });
    });
  const deny = () =>
    start(async () => {
      const r = await denyQrLogin(code);
      setResult({ kind: r.ok ? "error" : r.denied ? "denied" : "error", text: r.ok ? "" : r.error });
    });

  return (
    <div className="mt-6 space-y-4">
      {choices && (
        <fieldset>
          <legend className="text-sm font-medium text-secondary">Pick the number shown on the computer</legend>
          <div className="mt-3 grid grid-cols-3 gap-3">
            {choices.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={picked === n}
                onClick={() => setPicked(n)}
                className={`rounded-2xl border py-4 text-3xl font-bold tabular-nums ${picked === n ? "border-primary bg-primary text-white" : "border-line bg-white text-secondary"}`}
              >
                {n}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {result?.kind === "error" && (
        <p role="alert" className="text-sm text-red-700">
          {result.text}
        </p>
      )}
      <button type="button" disabled={pending || (!!choices && picked === null)} onClick={approve} className={`${button} bg-primary text-white`}>
        {pending ? "Please wait…" : "Approve"}
      </button>
      <button type="button" disabled={pending} onClick={deny} className={`${button} border border-line text-secondary`}>
        This wasn&apos;t me
      </button>
      <p className="text-xs leading-5 text-muted">Only approve if you are signing in on a computer in front of you right now. Academy staff will never ask you to scan a code.</p>
    </div>
  );
}
