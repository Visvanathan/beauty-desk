"use client";

import { useActionState, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, ClipboardDocumentCheckIcon, DocumentCheckIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { saveAssessmentPlans, saveCourseTemplate } from "@/modules/certificates/actions";
import { Button, Card, Field, Input, Select, cx } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

export type PlanRow = { id?: number; name: string; kind: "THEORY" | "PRACTICAL"; moduleId: number | null; maxMarks: number; passMarks: number; weight: number; rubric: string[]; results?: number };
type Row = PlanRow & { key: string; rubricText: string };

let seq = 0;
const key = () => `p${++seq}`;
const iconBtn = "rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent";

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Course editor → Assessments: the plan (theory / practical with a rubric, weight, pass mark) and the certificate template. */
export function AssessmentsEditor({
  courseId,
  initial,
  modules,
  templates,
  templateId,
  readOnly,
}: {
  courseId: number;
  initial: PlanRow[];
  modules: { id: number; title: string }[];
  templates: { id: number; name: string; isDefault: boolean }[];
  templateId: number | null;
  readOnly?: boolean;
}) {
  const [state, action, pending] = useActionState(saveAssessmentPlans.bind(null, courseId), undefined);
  const [tState, tAction, tPending] = useActionState(saveCourseTemplate.bind(null, courseId), undefined);
  const [rows, setRows] = useState<Row[]>(() => initial.map((p) => ({ ...p, key: `p${p.id}`, rubricText: p.rubric.join(", ") })));
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, x) => (x === i ? { ...r, ...patch } : r)));
  const totalWeight = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);

  const payload = JSON.stringify(
    rows.map((r) => ({
      ...(r.id && { id: r.id }),
      name: r.name,
      kind: r.kind,
      moduleId: r.moduleId,
      maxMarks: Number(r.maxMarks) || 0,
      passMarks: Number(r.passMarks) || 0,
      weight: Number(r.weight) || 0,
      rubric: r.rubricText.split(",").map((s) => s.trim()).filter(Boolean),
    })),
  );
  const defaultName = templates.find((t) => t.isDefault)?.name;

  return (
    <div className="space-y-6">
      <form action={action} className="space-y-6">
        <FormStatus state={state} />
        <input type="hidden" name="plans" value={payload} />
        <Card
          icon={ClipboardDocumentCheckIcon}
          title="Assessments"
          description="Theory tests are marked out of the max marks. Practicals are scored on their rubric, each item an equal share of the max. The grade comes from the weighted % (Settings → Certificates)."
          actions={<span className="rounded-md bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-600">Total weight {totalWeight}</span>}
        >
          {rows.length === 0 && <p className="mb-4 text-sm text-gray-500">No assessments yet. A course with none gives certificates on attendance and fees alone.</p>}
          <ol className="space-y-3">
            {rows.map((r, i) => (
              <li key={r.key} className="rounded-xl p-3 ring-1 ring-gray-950/10">
                <div className="grid gap-3 sm:grid-cols-12">
                  <Field label="Name" htmlFor={`n-${r.key}`} className="sm:col-span-4">
                    <Input id={`n-${r.key}`} value={r.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="e.g. Final bridal look" disabled={readOnly} required />
                  </Field>
                  <Field label="Kind" htmlFor={`k-${r.key}`} className="sm:col-span-2">
                    <Select id={`k-${r.key}`} value={r.kind} onChange={(e) => set(i, { kind: e.target.value as Row["kind"] })} disabled={readOnly}>
                      <option value="THEORY">Theory</option>
                      <option value="PRACTICAL">Practical</option>
                    </Select>
                  </Field>
                  <Field label="Module" htmlFor={`m-${r.key}`} className="sm:col-span-3">
                    <Select id={`m-${r.key}`} value={r.moduleId ?? ""} onChange={(e) => set(i, { moduleId: Number(e.target.value) || null })} disabled={readOnly}>
                      <option value="">Whole course</option>
                      {modules.map((m) => (
                        <option key={m.id} value={m.id}>{m.title}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Max" htmlFor={`x-${r.key}`} className="sm:col-span-1">
                    <Input id={`x-${r.key}`} type="number" min={1} value={r.maxMarks} onChange={(e) => set(i, { maxMarks: Number(e.target.value) })} disabled={readOnly} />
                  </Field>
                  <Field label="Pass" htmlFor={`p-${r.key}`} className="sm:col-span-1">
                    <Input id={`p-${r.key}`} type="number" min={0} value={r.passMarks} onChange={(e) => set(i, { passMarks: Number(e.target.value) })} disabled={readOnly} />
                  </Field>
                  <Field label="Weight" htmlFor={`w-${r.key}`} className="sm:col-span-1">
                    <Input id={`w-${r.key}`} type="number" min={0} step="0.5" value={r.weight} onChange={(e) => set(i, { weight: Number(e.target.value) })} disabled={readOnly} />
                  </Field>
                  {r.kind === "PRACTICAL" && (
                    <Field label="Rubric" htmlFor={`r-${r.key}`} className="sm:col-span-12" help="Comma separated, e.g. Base, Blending, Eye makeup, Finishing, Hygiene, Time">
                      <Input id={`r-${r.key}`} value={r.rubricText} onChange={(e) => set(i, { rubricText: e.target.value })} disabled={readOnly} />
                    </Field>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-gray-500">{r.results ? `${r.results} result(s) entered` : "No marks yet"}</span>
                  {!readOnly && (
                    <div className="flex">
                      <button type="button" className={iconBtn} onClick={() => setRows((rs) => move(rs, i, -1))} disabled={i === 0} aria-label="Move up"><ArrowUpIcon className="size-4" /></button>
                      <button type="button" className={iconBtn} onClick={() => setRows((rs) => move(rs, i, 1))} disabled={i === rows.length - 1} aria-label="Move down"><ArrowDownIcon className="size-4" /></button>
                      <button
                        type="button"
                        className={cx(iconBtn, "hover:text-red-600")}
                        disabled={!!r.results}
                        title={r.results ? "Has marks: set its weight to 0 instead" : undefined}
                        onClick={() => setRows((rs) => rs.filter((_, x) => x !== i))}
                        aria-label="Remove"
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {!readOnly && (
            <Button type="button" variant="secondary" icon={PlusIcon} className="mt-4" onClick={() => setRows((rs) => [...rs, { key: key(), name: "", kind: "PRACTICAL", moduleId: null, maxMarks: 100, passMarks: 50, weight: 1, rubric: [], rubricText: "Base, Blending, Finishing, Hygiene" }])}>
              Add assessment
            </Button>
          )}
        </Card>
        {!readOnly && <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save assessments"}</Button>}
      </form>

      <form action={tAction}>
        <Card icon={DocumentCheckIcon} title="Certificate template" description="The design this course's certificates print on. Templates are made in Certificates → Templates.">
          <FormStatus state={tState} />
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Template" htmlFor="templateId" className="min-w-64">
              <Select id="templateId" name="templateId" defaultValue={templateId ?? ""} disabled={readOnly}>
                <option value="">Default template{defaultName ? ` (${defaultName})` : ""}</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </Select>
            </Field>
            {!readOnly && <Button type="submit" variant="secondary" disabled={tPending}>{tPending ? "Saving…" : "Save"}</Button>}
          </div>
        </Card>
      </form>
    </div>
  );
}
