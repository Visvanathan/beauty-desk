/**
 * Fee plan templates as plain data and rules (docs/modules/01-academy-management.md § 8).
 * The amounts for one student are worked out at admission (Phase 5) from these parts.
 */
import * as z from "zod";

export const DUE_RULES = {
  ADMISSION: "At admission",
  AFTER_START: "Days after the batch starts",
  AFTER_ADMISSION: "Days after admission",
} as const;
export type DueRule = keyof typeof DUE_RULES;

export const PlanPartSchema = z.object({
  label: z.string().trim().min(1, "Name each part").max(60),
  percent: z.number().positive("More than 0%").max(100),
  due: z.enum(["ADMISSION", "AFTER_START", "AFTER_ADMISSION"]),
  days: z.number().int().min(0).max(730).default(0),
});
export type PlanPart = z.infer<typeof PlanPartSchema>;

export const FEE_PLAN_KINDS = { FULL: "Full payment", INSTALMENTS: "Instalments", MONTHLY: "Monthly" } as const;

/** Problems with a plan's parts, or [] when fine. Percentages must add up to exactly 100. */
export function planProblems(parts: PlanPart[]): string[] {
  const problems: string[] = [];
  if (!parts.length) problems.push("Add at least one part.");
  const total = Math.round(parts.reduce((sum, p) => sum + p.percent, 0) * 100) / 100;
  if (parts.length && total !== 100) problems.push(`The parts add up to ${total}%. They must add up to 100%.`);
  return problems;
}

/** "40% at admission · 30% 30 days after start · 30% 60 days after start" */
export function describePlan(parts: PlanPart[]): string {
  return parts
    .map((p) => `${p.percent}% ${p.due === "ADMISSION" ? "at admission" : `${p.days} days after ${p.due === "AFTER_START" ? "start" : "admission"}`}`)
    .join(" · ");
}

/**
 * Split an amount into the plan's parts in rupees. Rounded to whole rupees; any rounding
 * difference goes to the last part, so the parts always add up to the total exactly.
 */
export function splitAmount(total: number, parts: Pick<PlanPart, "percent">[]): number[] {
  if (!parts.length) return [];
  const amounts = parts.map((p) => Math.round((total * p.percent) / 100));
  const diff = Math.round((total - amounts.reduce((a, b) => a + b, 0)) * 100) / 100;
  amounts[amounts.length - 1] = Math.round((amounts[amounts.length - 1] + diff) * 100) / 100;
  return amounts;
}

/** Ready-made templates offered when a course has none yet. */
export const STARTER_PLANS: { name: string; kind: keyof typeof FEE_PLAN_KINDS; parts: PlanPart[] }[] = [
  { name: "Full payment", kind: "FULL", parts: [{ label: "Full fee", percent: 100, due: "ADMISSION", days: 0 }] },
  {
    name: "3 instalments",
    kind: "INSTALMENTS",
    parts: [
      { label: "At admission", percent: 40, due: "ADMISSION", days: 0 },
      { label: "2nd instalment", percent: 30, due: "AFTER_START", days: 30 },
      { label: "3rd instalment", percent: 30, due: "AFTER_START", days: 60 },
    ],
  },
];
