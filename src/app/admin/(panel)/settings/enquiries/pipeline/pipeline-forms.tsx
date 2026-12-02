"use client";

import { useActionState, useEffect, useRef } from "react";
import { PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { deleteSource, deleteStage, saveSource, saveStage } from "@/modules/crm/actions";
import { SOURCE_KINDS, STAGE_TONES } from "@/modules/crm/labels";
import { ActionModal } from "@/components/admin/action-modal";
import { Alert, Badge, Button, Checkbox, Input, Select, type BadgeTone } from "@/components/ui";

type Stage = { id: number; name: string; color: string; sortOrder: number; isWon: boolean; isLost: boolean; asksVisit: boolean; leads: number };
type Source = { id: number; name: string; kind: string; isActive: boolean; sortOrder: number; leads: number };

const msg = (state: Awaited<ReturnType<typeof saveStage>>) =>
  state?.error || state?.errors ? <p className="mt-1 text-xs text-red-600">{state?.error ?? Object.values(state?.errors ?? {})[0]?.[0]}</p> : state?.ok ? <p className="mt-1 text-xs text-green-700">{state.ok}</p> : null;

export function StageRow({ stage, readOnly }: { stage: Stage; readOnly: boolean }) {
  const [state, action, pending] = useActionState(saveStage.bind(null, stage.id), undefined);
  return (
    <li className="px-6 py-3">
      <div className="flex items-center gap-1">
      <form action={action} className="flex flex-1 flex-wrap items-center gap-3">
        <Input name="sortOrder" type="number" defaultValue={stage.sortOrder} aria-label="Order" className="w-16" disabled={readOnly} />
        <Input name="name" defaultValue={stage.name} required aria-label="Stage name" className="min-w-40 flex-1" disabled={readOnly} />
        <Select name="color" defaultValue={stage.color} aria-label="Colour" className="w-28" disabled={readOnly}>
          {STAGE_TONES.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
        <Badge tone={stage.color as BadgeTone}>{stage.isWon ? "Admitted" : stage.isLost ? "Lost" : "Open"}</Badge>
        {!stage.isWon && !stage.isLost ? <Checkbox name="asksVisit" label="Asks visit time" defaultChecked={stage.asksVisit} disabled={readOnly} /> : <span className="w-32 text-xs text-gray-400">{stage.isWon ? "Set by admissions" : "Asks a reason"}</span>}
        <span className="w-16 text-xs text-gray-500">{stage.leads} lead{stage.leads === 1 ? "" : "s"}</span>
        {!readOnly && <Button type="submit" variant="secondary" disabled={pending}>{pending ? "…" : "Save"}</Button>}
      </form>
        {!readOnly && !stage.isWon && !stage.isLost && (
          <ActionModal label="Delete" icon={<TrashIcon />} iconOnly title={`Delete “${stage.name}”?`} description="Only empty stages can be deleted." submitLabel="Delete" submitVariant="danger" action={async () => deleteStage(stage.id)} />
        )}
      </div>
      {msg(state)}
    </li>
  );
}

export function AddStage({ pipeline = "ACADEMY" }: { pipeline?: "ACADEMY" | "PARLOUR" }) {
  const [state, action, pending] = useActionState(saveStage.bind(null, null), undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="flex flex-wrap items-center gap-3 px-6 py-4">
      <input type="hidden" name="pipeline" value={pipeline} />
      <Input name="name" required placeholder={pipeline === "PARLOUR" ? "New stage, e.g. Makeup trial done" : "New stage, e.g. Fee details sent"} aria-label="Stage name" className="min-w-48 flex-1" />
      <Select name="color" defaultValue="gray" aria-label="Colour" className="w-28">
        {STAGE_TONES.map((t) => <option key={t} value={t}>{t}</option>)}
      </Select>
      <Button type="submit" icon={PlusIcon} disabled={pending}>Add stage</Button>
      {state?.ok && <Alert tone="green">{state.ok}</Alert>}
    </form>
  );
}

export function SourceRow({ source, readOnly }: { source: Source; readOnly: boolean }) {
  const [state, action, pending] = useActionState(saveSource.bind(null, source.id), undefined);
  return (
    <li className="px-6 py-3">
      <div className="flex items-center gap-1">
      <form action={action} className="flex flex-1 flex-wrap items-center gap-3">
        <Input name="sortOrder" type="number" defaultValue={source.sortOrder} aria-label="Order" className="w-16" disabled={readOnly} />
        <Input name="name" defaultValue={source.name} required aria-label="Source name" className="min-w-40 flex-1" disabled={readOnly} />
        <Select name="kind" defaultValue={source.kind} aria-label="Kind" className="w-56" disabled={readOnly}>
          {Object.entries(SOURCE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Checkbox name="isActive" label="In use" defaultChecked={source.isActive} disabled={readOnly} />
        <span className="w-16 text-xs text-gray-500">{source.leads} lead{source.leads === 1 ? "" : "s"}</span>
        {!readOnly && <Button type="submit" variant="secondary" disabled={pending}>{pending ? "…" : "Save"}</Button>}
      </form>
        {!readOnly && source.leads === 0 && (
          <ActionModal label="Delete" icon={<TrashIcon />} iconOnly title={`Delete “${source.name}”?`} submitLabel="Delete" submitVariant="danger" action={async () => deleteSource(source.id)} />
        )}
      </div>
      {msg(state)}
    </li>
  );
}

export function AddSource() {
  const [state, action, pending] = useActionState(saveSource.bind(null, null), undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="flex flex-wrap items-center gap-3 px-6 py-4">
      <Input name="name" required placeholder="New source, e.g. Bridal expo" aria-label="Source name" className="min-w-48 flex-1" />
      <Select name="kind" defaultValue="OTHER" aria-label="Kind" className="w-56">
        {Object.entries(SOURCE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </Select>
      <input type="hidden" name="isActive" value="on" />
      <Button type="submit" icon={PlusIcon} disabled={pending}>Add source</Button>
      {state?.errors && <p className="text-xs text-red-600">{Object.values(state.errors)[0]?.[0]}</p>}
    </form>
  );
}
