"use client";

import { useActionState } from "react";
import { saveMarks } from "@/modules/certificates/actions";
import { Button, Input, cx } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

export type GridRow = {
  enrolmentId: number;
  name: string;
  admissionNo: string;
  marks: number | null;
  absent: boolean;
  rubricScores: Record<string, number>;
  remarks: string;
};

/** One assessment's marks for a whole batch, phone friendly: a card per student on small screens. */
export function MarksGrid({
  batchId,
  planId,
  kind,
  maxMarks,
  passMarks,
  rubric,
  rubricEach,
  rows,
  readOnly,
}: {
  batchId: number;
  planId: number;
  kind: "THEORY" | "PRACTICAL";
  maxMarks: number;
  passMarks: number;
  rubric: string[];
  rubricEach: number;
  rows: GridRow[];
  readOnly: boolean;
}) {
  const [state, action, pending] = useActionState(saveMarks.bind(null, batchId, planId), undefined);
  const practical = kind === "PRACTICAL" && rubric.length > 0;

  return (
    <form action={action} className="space-y-4">
      <FormStatus state={state} />
      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-950/5">
        <ul className="divide-y divide-gray-950/5">
          {rows.map((r) => {
            const err = state?.errors?.[`row-${r.enrolmentId}`]?.[0];
            const failed = !r.absent && r.marks !== null && r.marks < passMarks;
            return (
              <li key={r.enrolmentId} className={cx("p-4", err && "bg-red-50")}>
                <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
                  <div className="w-48 shrink-0">
                    <p className="font-medium text-gray-900">{r.name}</p>
                    <p className="text-xs text-gray-500">{r.admissionNo}</p>
                    {r.marks !== null && !r.absent && (
                      <p className={cx("mt-1 text-xs font-semibold", failed ? "text-red-600" : "text-green-700")}>
                        {r.marks} / {maxMarks} · {failed ? "below pass" : "passed"}
                      </p>
                    )}
                    {r.absent && <p className="mt-1 text-xs font-semibold text-amber-700">Absent</p>}
                  </div>
                  <div className="flex flex-1 flex-wrap items-end gap-3">
                    {practical ? (
                      rubric.map((c, i) => (
                        <label key={c} className="w-24 text-xs font-medium text-gray-600">
                          {c}
                          <Input name={`rubric-${r.enrolmentId}-${i}`} type="number" inputMode="decimal" min={0} max={rubricEach} step="0.5" defaultValue={r.rubricScores[c] ?? ""} placeholder={`/ ${rubricEach}`} disabled={readOnly} className="mt-1" />
                        </label>
                      ))
                    ) : (
                      <label className="w-28 text-xs font-medium text-gray-600">
                        Marks
                        <Input name={`marks-${r.enrolmentId}`} type="number" inputMode="decimal" min={0} max={maxMarks} step="0.5" defaultValue={r.absent ? "" : (r.marks ?? "")} placeholder={`/ ${maxMarks}`} disabled={readOnly} className="mt-1" />
                      </label>
                    )}
                    <label className="min-w-48 flex-1 text-xs font-medium text-gray-600">
                      Remarks
                      <Input name={`remarks-${r.enrolmentId}`} defaultValue={r.remarks} maxLength={500} disabled={readOnly} className="mt-1" />
                    </label>
                    <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
                      <input type="checkbox" name={`absent-${r.enrolmentId}`} defaultChecked={r.absent} disabled={readOnly} className="size-4 rounded border-gray-300 text-primary-600" />
                      Absent
                    </label>
                  </div>
                </div>
                {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
              </li>
            );
          })}
        </ul>
      </div>
      {!readOnly && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save marks"}</Button>
          <p className="text-sm text-gray-500">Leave a row empty to skip it. Clearing a saved row removes its result.</p>
        </div>
      )}
    </form>
  );
}
