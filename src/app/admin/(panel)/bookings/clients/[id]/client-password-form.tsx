"use client";

import { useActionState } from "react";
import { setClientPassword, type ClientPasswordState } from "@/modules/clients/actions";

const initial: ClientPasswordState = {};

export function ClientPasswordForm({ clientId }: { clientId: number }) {
  const [state, action, pending] = useActionState(setClientPassword, initial);
  return (
    <form action={action} className="flex flex-wrap items-start gap-3">
      <input type="hidden" name="clientId" value={clientId} />
      <label htmlFor="client-password" className="sr-only">New password</label>
      <input id="client-password" name="password" type="text" minLength={6} maxLength={128} autoComplete="off" required className="block w-64 rounded-lg border-0 bg-white px-3 py-2 text-sm text-gray-950 shadow-sm ring-1 ring-inset ring-gray-950/10 focus:ring-2 focus:ring-primary-600" placeholder="At least 6 characters" />
      <button disabled={pending} className="rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Save password"}</button>
      {state.error && <p role="alert" className="w-full text-sm text-red-600">{state.error}</p>}
      {state.saved && <p role="status" className="w-full text-sm text-green-700">Password saved. Tell the client their phone number and this password.</p>}
    </form>
  );
}
