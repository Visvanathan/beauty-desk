"use client";

import { useActionState, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, ListBulletIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { saveSyllabus } from "@/modules/courses/actions";
import { Button, Card, Input, cx } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

type Topic = { id?: number; key: string; title: string; hours: number };
type Module = { id?: number; key: string; title: string; topics: Topic[] };

let seq = 0;
const key = () => `n${++seq}`;

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

const iconBtn = "rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent";

export function SyllabusEditor({
  courseId,
  initial,
  totalHours,
  readOnly,
}: {
  courseId: number;
  initial: { id: number; title: string; topics: { id: number; title: string; hours: number }[] }[];
  totalHours: number | null;
  readOnly?: boolean;
}) {
  const [state, action, pending] = useActionState(saveSyllabus.bind(null, courseId), undefined);
  const [modules, setModules] = useState<Module[]>(() =>
    initial.map((m) => ({ ...m, key: `m${m.id}`, topics: m.topics.map((t) => ({ ...t, key: `t${t.id}` })) })),
  );
  const planned = modules.reduce((sum, m) => sum + m.topics.reduce((s, t) => s + (t.hours || 0), 0), 0);

  const setModule = (i: number, patch: Partial<Module>) => setModules((ms) => ms.map((m, x) => (x === i ? { ...m, ...patch } : m)));
  const setTopic = (mi: number, ti: number, patch: Partial<Topic>) =>
    setModules((ms) => ms.map((m, x) => (x === mi ? { ...m, topics: m.topics.map((t, y) => (y === ti ? { ...t, ...patch } : t)) } : m)));

  const payload = JSON.stringify(
    modules.map((m) => ({ ...(m.id && { id: m.id }), title: m.title, topics: m.topics.map((t) => ({ ...(t.id && { id: t.id }), title: t.title, hours: Number(t.hours) || 0 })) })),
  );

  return (
    <form action={action} className="space-y-6">
      <FormStatus state={state} />
      <input type="hidden" name="syllabus" value={payload} />
      <Card
        icon={ListBulletIcon}
        title="Syllabus"
        description="Modules and the topics inside them. Classes are given topics in this order, and assessments and online lessons follow it later."
        actions={
          <span className={cx("rounded-md px-2 py-1 text-xs font-semibold", totalHours && Math.abs(planned - totalHours) > 0.01 ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-600")}>
            {planned} h planned{totalHours ? ` of ${totalHours} h` : ""}
          </span>
        }
      >
        {modules.length === 0 && <p className="mb-4 text-sm text-gray-500">No modules yet. Add the first one, for example “Skin preparation”.</p>}
        <ol className="space-y-4">
          {modules.map((m, mi) => (
            <li key={m.key} className="rounded-xl ring-1 ring-gray-950/10">
              <div className="flex items-center gap-2 border-b border-gray-950/5 bg-gray-50 px-3 py-2">
                <span className="w-16 shrink-0 text-xs font-semibold text-gray-500">Module {mi + 1}</span>
                <Input value={m.title} onChange={(ev) => setModule(mi, { title: ev.target.value })} placeholder="Module title" aria-label={`Module ${mi + 1} title`} disabled={readOnly} required />
                {!readOnly && (
                  <div className="flex shrink-0">
                    <button type="button" className={iconBtn} onClick={() => setModules((ms) => move(ms, mi, -1))} disabled={mi === 0} aria-label="Move module up"><ArrowUpIcon className="size-4" /></button>
                    <button type="button" className={iconBtn} onClick={() => setModules((ms) => move(ms, mi, 1))} disabled={mi === modules.length - 1} aria-label="Move module down"><ArrowDownIcon className="size-4" /></button>
                    <button
                      type="button"
                      className={cx(iconBtn, "hover:text-red-600")}
                      onClick={() => (m.topics.length === 0 || window.confirm(`Remove “${m.title || `Module ${mi + 1}`}” and its ${m.topics.length} topic(s)?`)) && setModules((ms) => ms.filter((_, x) => x !== mi))}
                      aria-label="Remove module"
                    >
                      <TrashIcon className="size-4" />
                    </button>
                  </div>
                )}
              </div>
              <ul className="divide-y divide-gray-950/5">
                {m.topics.map((t, ti) => (
                  <li key={t.key} className="flex items-center gap-2 px-3 py-2">
                    <span className="w-16 shrink-0 text-right text-xs text-gray-400">{mi + 1}.{ti + 1}</span>
                    <Input value={t.title} onChange={(ev) => setTopic(mi, ti, { title: ev.target.value })} placeholder="Topic" aria-label={`Topic ${mi + 1}.${ti + 1}`} disabled={readOnly} required />
                    <label className="flex shrink-0 items-center gap-1 text-xs text-gray-500">
                      <Input type="number" min={0} step="0.5" value={t.hours} onChange={(ev) => setTopic(mi, ti, { hours: Number(ev.target.value) })} className="w-20" aria-label="Planned hours" disabled={readOnly} />
                      h
                    </label>
                    {!readOnly && (
                      <div className="flex shrink-0">
                        <button type="button" className={iconBtn} onClick={() => setModule(mi, { topics: move(m.topics, ti, -1) })} disabled={ti === 0} aria-label="Move topic up"><ArrowUpIcon className="size-4" /></button>
                        <button type="button" className={iconBtn} onClick={() => setModule(mi, { topics: move(m.topics, ti, 1) })} disabled={ti === m.topics.length - 1} aria-label="Move topic down"><ArrowDownIcon className="size-4" /></button>
                        <button type="button" className={cx(iconBtn, "hover:text-red-600")} onClick={() => setModule(mi, { topics: m.topics.filter((_, y) => y !== ti) })} aria-label="Remove topic"><TrashIcon className="size-4" /></button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {!readOnly && (
                <div className="px-3 py-2">
                  <button type="button" onClick={() => setModule(mi, { topics: [...m.topics, { key: key(), title: "", hours: 2 }] })} className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline">
                    <PlusIcon className="size-4" /> Add topic
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
        {!readOnly && (
          <Button type="button" variant="secondary" icon={PlusIcon} className="mt-4" onClick={() => setModules((ms) => [...ms, { key: key(), title: "", topics: [{ key: key(), title: "", hours: 2 }] }])}>
            Add module
          </Button>
        )}
      </Card>
      {!readOnly && <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save syllabus"}</Button>}
    </form>
  );
}
