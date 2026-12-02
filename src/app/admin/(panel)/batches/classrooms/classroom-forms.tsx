"use client";

import { useActionState, useEffect, useRef } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { saveClassroom } from "@/modules/batches/actions";
import { Alert, Button, Checkbox, Input, Select } from "@/components/ui";

type Room = { id: number; branchId: number; name: string; seats: number; notes: string | null; isActive: boolean; batches: number };

export function ClassroomRow({ room, readOnly }: { room: Room; readOnly: boolean }) {
  const [state, action, pending] = useActionState(saveClassroom.bind(null, room.id), undefined);
  return (
    <li className="px-6 py-3">
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="branchId" value={room.branchId} />
        <Input name="name" defaultValue={room.name} required aria-label="Room name" className="min-w-40 flex-1" disabled={readOnly} />
        <label className="flex items-center gap-1 text-xs text-gray-500">
          <Input name="seats" type="number" min={1} defaultValue={room.seats} aria-label="Seats" className="w-20" disabled={readOnly} /> seats
        </label>
        <Input name="notes" defaultValue={room.notes ?? ""} placeholder="Equipment, notes" aria-label="Notes" className="min-w-48 flex-1" disabled={readOnly} />
        <Checkbox name="isActive" label="In use" defaultChecked={room.isActive} disabled={readOnly} />
        <span className="w-20 text-xs text-gray-500">{room.batches} batch{room.batches === 1 ? "" : "es"}</span>
        {!readOnly && <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>}
      </form>
      {(state?.error || state?.errors) && <p className="mt-1 text-xs text-red-600">{state?.error ?? Object.values(state?.errors ?? {})[0]?.[0]}</p>}
      {state?.ok && <p className="mt-1 text-xs text-green-700">{state.ok}</p>}
    </li>
  );
}

export function AddClassroom({ branches }: { branches: { id: number; name: string }[] }) {
  const [state, action, pending] = useActionState(saveClassroom.bind(null, null), undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2">
      {state?.ok && <Alert tone="green">{state.ok}</Alert>}
      <div className="flex flex-wrap items-center gap-3">
        {branches.length > 1 ? (
          <Select name="branchId" aria-label="Branch" className="w-48">
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        ) : (
          <input type="hidden" name="branchId" value={branches[0]?.id} />
        )}
        <Input name="name" required placeholder="e.g. Studio 1, Hair Lab" aria-label="Room name" className="min-w-48 flex-1" />
        <label className="flex items-center gap-1 text-xs text-gray-500">
          <Input name="seats" type="number" min={1} defaultValue={12} aria-label="Seats" className="w-20" /> seats
        </label>
        <input type="hidden" name="isActive" value="on" />
        <Button type="submit" icon={PlusIcon} disabled={pending}>{pending ? "Adding…" : "Add room"}</Button>
      </div>
      {state?.errors && <p className="text-xs text-red-600">{Object.values(state.errors)[0]?.[0]}</p>}
    </form>
  );
}
