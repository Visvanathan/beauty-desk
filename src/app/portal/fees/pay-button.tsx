"use client";

import { useActionState } from "react";
import { payNow } from "@/modules/fees/portal-actions";

/** Pay now for one instalment ("due" = everything due today or earlier). Opens Razorpay's page. */
export function PayButton({ instalment, label, primary }: { instalment: string; label: string; primary?: boolean }) {
  const [state, run, pending] = useActionState(payNow, undefined);
  return (
    <form action={run} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="instalment" value={instalment} />
      <button
        disabled={pending}
        className={primary ? "rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60" : "rounded-full border border-primary px-4 py-1.5 text-xs font-semibold text-primary disabled:opacity-60"}
      >
        {pending ? "Opening…" : label}
      </button>
      {state?.error && <span className="text-xs text-red-700">{state.error}</span>}
    </form>
  );
}
