"use client";

import { useActionState, useState, useTransition } from "react";
import { Alert, Button, Checkbox, Field, Input, Select } from "@/components/ui";
import { FormStatus } from "@/components/form-status";
import { createKiosk, setKioskActive } from "@/modules/attendance/actions";
import type { FormState } from "@/modules/team/schemas";

type Branch = { id: number; name: string };

/** Settings → Kiosks: turn this browser into a shared kiosk for a branch. */
export function CreateKioskForm({ branches }: { branches: Branch[] }) {
  const [state, action, pending] = useActionState(createKiosk, undefined);
  if (!branches.length) return <Alert tone="amber">Add an active branch before making a kiosk.</Alert>;
  return (
    <form action={action} className="space-y-5">
      <FormStatus state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" htmlFor="kiosk-name" required help="Shown on the kiosk screen, e.g. Reception.">
          <Input id="kiosk-name" name="name" maxLength={80} placeholder="Reception" required />
        </Field>
        <Field label="Branch" htmlFor="kiosk-branch" required>
          <Select id="kiosk-branch" name="branchId" required>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-gray-950">What can this kiosk do?</legend>
        <Checkbox name="modes" value="ATTENDANCE" label="Student attendance" help="Students scan their ID card to mark the class running now." defaultChecked />
        <Checkbox name="modes" value="STAFF" label="Staff check-in" help="Shows the rotating QR that staff scan to check in and out." />
      </fieldset>
      <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 pt-5">
        <Button type="submit" disabled={pending}>{pending ? "Making kiosk…" : "Make this browser a kiosk"}</Button>
        <p className="text-sm text-gray-500">The browser will switch to the kiosk screen and sign you out here. Sign in again to undo it.</p>
      </div>
    </form>
  );
}

/** Switch one kiosk off (it stops working at once) or on again. */
export function KioskPowerButton({ id, active }: { id: number; active: boolean }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>(undefined);
  return (
    <div className="space-y-2">
      {state?.error && <Alert>{state.error}</Alert>}
      <Button
        type="button"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setState(await setKioskActive(id, !active));
          })
        }
      >
        {pending ? "Saving…" : active ? "Switch off" : "Switch on"}
      </Button>
    </div>
  );
}
