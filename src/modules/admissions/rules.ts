/**
 * Admission rules (docs/modules/01-academy-management.md § 5). Plain functions, unit tested.
 * Fee plans with instalments, receipts and payments arrive in Phase 6; an admission freezes the
 * fee terms now so Phase 6 can build the instalments from them.
 */
import { gstBreakup, toNumber } from "@/lib/money";
import { splitAmount, type PlanPart } from "@/modules/courses/fee-plans";

/** Indian financial year (April to March) as two digits: 2026-12-01 → "26", 2027-02-10 → "26", 2027-04-01 → "27". */
export function financialYear(isoDay: string): string {
  const [y, m] = isoDay.split("-").map(Number);
  return String(m >= 4 ? y : y - 1).slice(-2);
}

/** Series per branch and financial year: MAIN-260042. */
export const admissionNumber = (branchCode: string, fy: string, seq: number) => `${branchCode.toUpperCase()}-${fy}${String(seq).padStart(4, "0")}`;

export const admissionCounterKey = (branchId: number, fy: string) => `admission:${branchId}:${fy}`;

export const KIT_MODES = {
  INCLUDED: "Included in the fee",
  SEPARATE: "Buys it separately",
  OWN: "Brings their own kit",
} as const;
export type KitModeKey = keyof typeof KIT_MODES;

type Money = number | string | { toString(): string } | null | undefined;

export type FeeInput = {
  course: { fee: Money; kitFee: Money; registrationFee: Money; gstRate: Money; gstInclusive: boolean };
  plan?: { name: string; kind: string; parts: PlanPart[]; fullPaymentDiscount: Money } | null;
  kitMode: KitModeKey;
  discount: number;
  discountReason?: string | null;
};

export type FeeSnapshot = {
  plan: string;
  kind: string;
  courseFee: number;
  kitFee: number;
  registrationFee: number;
  planDiscount: number;
  discount: number;
  discountReason: string | null;
  gstRate: number;
  gstInclusive: boolean;
  taxable: number;
  gst: number;
  total: number;
  parts: { label: string; percent: number; due: string; days: number; amount: number }[];
};

/** The amount before the counsellor's discount: course fee, kit fee when included, registration fee, less the plan's full-payment discount. */
export function feeBase(input: Pick<FeeInput, "course" | "plan" | "kitMode">): number {
  const c = input.course;
  const kit = input.kitMode === "INCLUDED" ? toNumber(c.kitFee) : 0;
  return Math.max(0, toNumber(c.fee) + kit + toNumber(c.registrationFee) - toNumber(input.plan?.fullPaymentDiscount));
}

/** The fee terms frozen at admission: amounts, GST and how the total splits over the plan's parts. */
export function feeSnapshot(input: FeeInput): FeeSnapshot {
  const c = input.course;
  const base = feeBase(input);
  const discount = Math.min(Math.max(0, toNumber(input.discount)), base);
  const gstRate = toNumber(c.gstRate);
  const { taxable, gst, total } = gstBreakup(Math.round((base - discount) * 100) / 100, gstRate, c.gstInclusive);
  const parts = input.plan?.parts?.length ? input.plan.parts : [{ label: "Full fee", percent: 100, due: "ADMISSION" as const, days: 0 }];
  const amounts = splitAmount(total, parts);
  return {
    plan: input.plan?.name ?? "Full payment",
    kind: input.plan?.kind ?? "FULL",
    courseFee: toNumber(c.fee),
    kitFee: input.kitMode === "INCLUDED" ? toNumber(c.kitFee) : 0,
    registrationFee: toNumber(c.registrationFee),
    planDiscount: toNumber(input.plan?.fullPaymentDiscount),
    discount,
    discountReason: input.discountReason?.trim() || null,
    gstRate,
    gstInclusive: c.gstInclusive,
    taxable,
    gst,
    total,
    parts: parts.map((p, i) => ({ label: p.label, percent: p.percent, due: p.due, days: p.days, amount: amounts[i] })),
  };
}

/**
 * Why this discount can't be given, or null. A discount needs a reason, can't exceed the fee,
 * and can't be more than the role's limit (approvals above the limit come with Phase 6).
 */
export function discountProblem(discount: number, base: number, maxPercent: number, reason: string | null | undefined, isOwner = false): string | null {
  if (!discount) return null;
  if (discount < 0) return "Enter the discount in rupees";
  if (discount > base) return "The discount is more than the fee";
  if (!reason?.trim()) return "Give a reason for the discount";
  if (isOwner) return null;
  const percent = base > 0 ? (discount / base) * 100 : 100;
  return percent > maxPercent + 1e-9
    ? `Your role can give up to ${maxPercent}% (₹${Math.floor((base * maxPercent) / 100).toLocaleString("en-IN")}). Ask a manager for more.`
    : null;
}

/** A batch has room when its active enrolments are fewer than its seats. */
export const batchHasRoom = (capacity: number, enrolled: number) => enrolled < capacity;

export const STUDENT_STATUSES = {
  ACTIVE: { label: "Active", tone: "green" },
  ON_HOLD: { label: "On hold", tone: "amber" },
  COMPLETED: { label: "Completed", tone: "blue" },
  DROPPED: { label: "Dropped", tone: "red" },
  ALUMNI: { label: "Alumni", tone: "violet" },
} as const;

/** When a part of the fee is due, as an ISO day: at admission, N days after admission, or N days after the course starts (null until the start date is known). */
export function partDueDate(part: { due: string; days: number }, admittedIso: string, startIso: string | null): string | null {
  const add = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  if (part.due === "ADMISSION") return admittedIso;
  if (part.due === "AFTER_ADMISSION") return add(admittedIso, part.days);
  return startIso ? add(startIso, part.days) : null;
}
