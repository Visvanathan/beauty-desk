"use client";

import { useState, useTransition } from "react";
import type { FormState } from "@/modules/team/schemas";
import { Alert, Button } from "./ui";

/** Asks for confirmation, then runs a delete Server Action and shows its error, if any. */
export function DeleteButton({
  action,
  confirmText,
  label = "Delete",
}: {
  action: () => Promise<FormState>;
  confirmText: string;
  label?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();

  return (
    <div className="space-y-2">
      {error && <Alert>{error}</Alert>}
      <Button
        type="button"
        variant="danger"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(confirmText)) return;
          start(async () => {
            const result = await action();
            setError(result?.error);
          });
        }}
      >
        {pending ? "Deleting…" : label}
      </Button>
    </div>
  );
}
