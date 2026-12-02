"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/modules/team/schemas";
import { FormStatus } from "@/components/form-status";
import { Button, type ButtonVariant } from "@/components/ui";

type Action = (state: FormState, fd: FormData) => Promise<FormState>;

/**
 * A form whose fields are rendered by the server page, with the action's message above them.
 * Field errors come back by name and are shown under the matching [data-error="name"] slot.
 */
export function InlineForm({ action, children, submitLabel = "Save", variant = "primary", className, encType, disabled }: { action: Action; children: ReactNode; submitLabel?: string; variant?: ButtonVariant; className?: string; encType?: string; disabled?: boolean }) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className={className ?? "space-y-4"} encType={encType}>
      <FormStatus state={state} />
      {state?.errors && (
        <ul className="text-sm text-red-600">
          {Object.entries(state.errors).map(([k, v]) => (v?.[0] ? <li key={k}>{v[0]}</li> : null))}
        </ul>
      )}
      {children}
      {!disabled && (
        <div>
          <Button type="submit" variant={variant} disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
        </div>
      )}
    </form>
  );
}

/** A single button that runs an action with no fields (move up, switch off…). */
export function ActionButton({ action, children, variant = "ghost", title, className }: { action: () => Promise<FormState | void>; children: ReactNode; variant?: ButtonVariant; title?: string; className?: string }) {
  const [state, run, pending] = useActionState(async () => (await action()) ?? undefined, undefined);
  return (
    <form action={run} className="inline">
      <Button type="submit" variant={variant} disabled={pending} title={title} aria-label={title} className={className}>{children}</Button>
      {state?.error && <span className="ml-2 text-xs text-red-600">{state.error}</span>}
    </form>
  );
}
