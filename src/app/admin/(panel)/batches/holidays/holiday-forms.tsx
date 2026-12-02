"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { deleteHoliday, saveHoliday } from "@/modules/batches/actions";
import { Alert, Button, Field, Input, Select } from "@/components/ui";

export function AddHoliday({ branches }: { branches: { id: number; name: string }[] }) {
  const [state, action, pending] = useActionState(saveHoliday, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  const e = state?.errors;
  return (
    <form ref={ref} action={action} className="space-y-3">
      {state?.ok && <Alert tone="green">{state.ok}</Alert>}
      <div className="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)_12rem_auto] sm:items-end">
        <Field label="Date" htmlFor="h-date" error={e?.date}>
          <Input id="h-date" name="date" type="date" required />
        </Field>
        <Field label="Name" htmlFor="h-name" error={e?.name}>
          <Input id="h-name" name="name" required placeholder="e.g. Pongal" />
        </Field>
        <Field label="Branch" htmlFor="h-branch" error={e?.branchId}>
          <Select id="h-branch" name="branchId" defaultValue="">
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
        <Button type="submit" icon={PlusIcon} disabled={pending}>{pending ? "Adding…" : "Add holiday"}</Button>
      </div>
      <p className="text-xs text-gray-500">Classes already planned on that day are cancelled. New timetables skip it.</p>
    </form>
  );
}

export function DeleteHoliday({ id, name }: { id: number; name: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string>();
  return (
    <span className="inline-flex items-center gap-2">
      {msg && <span className="text-xs text-gray-500">{msg}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          window.confirm(`Remove the holiday “${name}”?`) &&
          start(async () => {
            const r = await deleteHoliday(id);
            setMsg(r?.error ?? r?.ok);
          })
        }
        className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-red-600"
        aria-label={`Remove ${name}`}
      >
        <TrashIcon className="size-5" />
      </button>
    </span>
  );
}
