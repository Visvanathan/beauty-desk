"use client";

import { useActionState, useState } from "react";
import { BanknotesIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { saveFeePlans } from "@/modules/courses/actions";
import { DUE_RULES, FEE_PLAN_KINDS, STARTER_PLANS, describePlan, planProblems, splitAmount, type DueRule, type PlanPart } from "@/modules/courses/fee-plans";
import { formatINR } from "@/lib/money";
import { AffixInput, Button, Card, Checkbox, Field, Input, Select, cx } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

type Plan = { id?: number; key: string; name: string; kind: keyof typeof FEE_PLAN_KINDS; fullPaymentDiscount: number; isActive: boolean; parts: PlanPart[] };

let seq = 0;
const key = () => `p${++seq}`;

export function FeePlansEditor({
  courseId,
  initial,
  courseTotal,
  readOnly,
}: {
  courseId: number;
  initial: Omit<Plan, "key">[];
  /** course + kit + registration fee, for the example amounts */
  courseTotal: number;
  readOnly?: boolean;
}) {
  const [state, action, pending] = useActionState(saveFeePlans.bind(null, courseId), undefined);
  const [plans, setPlans] = useState<Plan[]>(() =>
    initial.length ? initial.map((p) => ({ ...p, key: key() })) : STARTER_PLANS.map((p) => ({ ...p, key: key(), fullPaymentDiscount: 0, isActive: true })),
  );

  const setPlan = (i: number, patch: Partial<Plan>) => setPlans((ps) => ps.map((p, x) => (x === i ? { ...p, ...patch } : p)));
  const setPart = (pi: number, i: number, patch: Partial<PlanPart>) =>
    setPlans((ps) => ps.map((p, x) => (x === pi ? { ...p, parts: p.parts.map((part, y) => (y === i ? { ...part, ...patch } : part)) } : p)));

  const payload = JSON.stringify(plans.map((p) => ({ id: p.id, name: p.name, kind: p.kind, fullPaymentDiscount: p.fullPaymentDiscount, isActive: p.isActive, parts: p.parts })));

  return (
    <form action={action} className="space-y-6">
      <FormStatus state={state} />
      {!initial.length && !readOnly && (
        <p className="rounded-lg bg-primary-50 px-4 py-3 text-sm text-primary-800">Two common plans are filled in to start with. Change them and press Save.</p>
      )}
      <input type="hidden" name="plans" value={payload} />
      {plans.map((plan, pi) => {
        const problems = planProblems(plan.parts);
        const example = splitAmount(Math.max(0, courseTotal - (plan.parts.length === 1 ? plan.fullPaymentDiscount : 0)), plan.parts);
        return (
          <Card
            key={plan.key}
            icon={BanknotesIcon}
            title={plan.name || `Plan ${pi + 1}`}
            description={describePlan(plan.parts)}
            actions={
              !readOnly && (
                <button type="button" onClick={() => setPlans((ps) => ps.filter((_, x) => x !== pi))} className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-red-600" aria-label="Remove plan">
                  <TrashIcon className="size-5" />
                </button>
              )
            }
          >
            <fieldset disabled={readOnly}>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Plan name" htmlFor={`name-${plan.key}`}>
                  <Input id={`name-${plan.key}`} value={plan.name} onChange={(ev) => setPlan(pi, { name: ev.target.value })} required />
                </Field>
                <Field label="Type" htmlFor={`kind-${plan.key}`}>
                  <Select id={`kind-${plan.key}`} value={plan.kind} onChange={(ev) => setPlan(pi, { kind: ev.target.value as Plan["kind"] })}>
                    {Object.entries(FEE_PLAN_KINDS).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Discount for paying in full" htmlFor={`disc-${plan.key}`} help="Only for single-part plans.">
                  <AffixInput id={`disc-${plan.key}`} type="number" min={0} prefix="₹" value={plan.fullPaymentDiscount} onChange={(ev) => setPlan(pi, { fullPaymentDiscount: Number(ev.target.value) || 0 })} disabled={plan.parts.length !== 1} />
                </Field>
              </div>

              <table className="mt-5 w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500">
                    <th className="pb-2 font-medium">Part</th>
                    <th className="pb-2 font-medium">Share</th>
                    <th className="pb-2 font-medium">Due</th>
                    <th className="pb-2 text-right font-medium">On {formatINR(courseTotal)}</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-950/5">
                  {plan.parts.map((part, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-2">
                        <Input value={part.label} onChange={(ev) => setPart(pi, i, { label: ev.target.value })} aria-label="Part name" required />
                      </td>
                      <td className="w-28 py-2 pr-2">
                        <AffixInput type="number" min={1} max={100} step="0.01" suffix="%" value={part.percent} onChange={(ev) => setPart(pi, i, { percent: Number(ev.target.value) || 0 })} aria-label="Percent" />
                      </td>
                      <td className="py-2 pr-2">
                        <div className="flex gap-2">
                          <Select value={part.due} onChange={(ev) => setPart(pi, i, { due: ev.target.value as DueRule })} aria-label="When due">
                            {Object.entries(DUE_RULES).map(([v, l]) => (
                              <option key={v} value={v}>{l}</option>
                            ))}
                          </Select>
                          {part.due !== "ADMISSION" && (
                            <Input type="number" min={0} max={730} value={part.days} onChange={(ev) => setPart(pi, i, { days: Number(ev.target.value) || 0 })} className="w-20" aria-label="Days" />
                          )}
                        </div>
                      </td>
                      <td className="py-2 pr-2 text-right font-medium tabular-nums">{formatINR(example[i] ?? 0)}</td>
                      <td className="w-8 py-2 text-right">
                        {plan.parts.length > 1 && (
                          <button type="button" onClick={() => setPlan(pi, { parts: plan.parts.filter((_, y) => y !== i) })} className="rounded-md p-1 text-gray-400 hover:text-red-600" aria-label="Remove part">
                            <TrashIcon className="size-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => setPlan(pi, { parts: [...plan.parts, { label: `Part ${plan.parts.length + 1}`, percent: 0, due: "AFTER_START", days: 30 * plan.parts.length }] })}
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline"
                  >
                    <PlusIcon className="size-4" /> Add part
                  </button>
                )}
                <p className={cx("text-xs font-medium", problems.length ? "text-red-600" : "text-green-700")}>{problems[0] ?? "Adds up to 100% ✓"}</p>
              </div>
              <div className="mt-4">
                <Checkbox label="Offered at admission" checked={plan.isActive} onChange={(ev) => setPlan(pi, { isActive: ev.target.checked })} />
              </div>
            </fieldset>
          </Card>
        );
      })}
      {!readOnly && (
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="secondary"
            icon={PlusIcon}
            onClick={() => setPlans((ps) => [...ps, { key: key(), name: "New plan", kind: "INSTALMENTS", fullPaymentDiscount: 0, isActive: true, parts: [{ label: "At admission", percent: 50, due: "ADMISSION", days: 0 }, { label: "Balance", percent: 50, due: "AFTER_START", days: 30 }] }])}
          >
            Add plan
          </Button>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save fee plans"}</Button>
        </div>
      )}
    </form>
  );
}
