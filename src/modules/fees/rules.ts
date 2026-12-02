/**
 * Fee rules (docs/modules/01-academy-management.md § 8). Plain functions, unit tested. No database here.
 * Money is rupees as JS numbers rounded to paise.
 */
import { addDays } from "@/lib/dates";
import { gstBreakup } from "@/lib/money";
import { splitAmount } from "@/modules/courses/fee-plans";
import type { FeeSnapshot } from "@/modules/admissions/rules";

/** Round to paise. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ───────────── Labels ─────────────

export const PAYMENT_MODES = {
  CASH: "Cash",
  UPI: "UPI",
  CARD: "Card (POS)",
  BANK: "Bank transfer",
  CHEQUE: "Cheque",
  RAZORPAY: "Razorpay (online)",
  CREDIT: "From credit balance",
} as const;
export type PaymentModeKey = keyof typeof PAYMENT_MODES;

/** Modes the desk can pick by hand (Razorpay payments arrive by themselves; credit only when there is some). */
export const DESK_MODES: PaymentModeKey[] = ["CASH", "UPI", "CARD", "BANK", "CHEQUE"];

/** Modes that need a reference (UPI transaction id, cheque number, bank reference). */
export const needsReference = (mode: string) => mode === "UPI" || mode === "BANK" || mode === "CHEQUE";

export const INSTALMENT_STATUSES = {
  DUE: { label: "Due", tone: "amber" },
  PART_PAID: { label: "Part paid", tone: "blue" },
  PAID: { label: "Paid", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "gray" },
} as const;

// ───────────── Plans and instalments ─────────────

export type InstalmentDraft = { sequence: number; label: string; dueRule: string; dueDays: number; dueDate: string; amount: number };

/**
 * When a part falls due: at admission, N days after admission, or N days after the course starts.
 * Until the start date is known it counts from the admission date (fixed when the batch is set).
 */
export function instalmentDueDate(rule: string, days: number, admittedIso: string, startIso: string | null): string {
  if (rule === "AFTER_ADMISSION") return addDays(admittedIso, days);
  if (rule === "AFTER_START") return addDays(startIso ?? admittedIso, days);
  return admittedIso;
}

/** The instalments of a new fee plan, from the frozen fee terms. They always add up to the total. */
export function buildInstalments(snapshot: Pick<FeeSnapshot, "total" | "parts">, admittedIso: string, startIso: string | null): InstalmentDraft[] {
  const parts = snapshot.parts?.length ? snapshot.parts : [{ label: "Full fee", percent: 100, due: "ADMISSION", days: 0, amount: snapshot.total }];
  // amounts from the percentages again, so a plan always adds up to the total even if a part was rounded
  const amounts = splitAmount(snapshot.total, parts);
  return parts.map((p, i) => ({
    sequence: i + 1,
    label: p.label.slice(0, 80),
    dueRule: p.due,
    dueDays: p.days,
    dueDate: instalmentDueDate(p.due, p.days, admittedIso, startIso),
    amount: amounts[i],
  }));
}

/**
 * The fee terms with a different discount (a discount approval that gives less, or none).
 * The amount before the discount stays the same; GST and the parts are worked out again.
 */
export function repriceSnapshot(s: FeeSnapshot, discount: number): FeeSnapshot {
  const base = round2(s.courseFee + s.kitFee + s.registrationFee - s.planDiscount);
  const d = Math.min(Math.max(0, round2(discount)), Math.max(0, base));
  const { taxable, gst, total } = gstBreakup(round2(base - d), s.gstRate, s.gstInclusive);
  const amounts = splitAmount(total, s.parts.length ? s.parts : [{ percent: 100 }]);
  return {
    ...s,
    discount: d,
    discountReason: d > 0 ? s.discountReason : null,
    taxable,
    gst,
    total,
    parts: (s.parts.length ? s.parts : [{ label: "Full fee", percent: 100, due: "ADMISSION", days: 0, amount: total }]).map((p, i) => ({ ...p, amount: amounts[i] })),
  };
}

export type InstalmentMoney = { amount: number; paidAmount: number; lateFee: number; lateFeeWaived: boolean };

/** What the instalment costs now: its amount plus the late fee unless waived. */
export const instalmentDue = (i: InstalmentMoney) => round2(i.amount + (i.lateFeeWaived ? 0 : i.lateFee));

/** What is still to pay on it (never below 0). */
export const instalmentBalance = (i: InstalmentMoney) => Math.max(0, round2(instalmentDue(i) - i.paidAmount));

/** The status that follows from the money. A cancelled instalment stays cancelled. */
export function instalmentStatus(i: InstalmentMoney & { status?: string }): "DUE" | "PART_PAID" | "PAID" | "CANCELLED" {
  if (i.status === "CANCELLED") return "CANCELLED";
  if (instalmentBalance(i) <= 0) return "PAID";
  return i.paidAmount > 0 ? "PART_PAID" : "DUE";
}

/** Status of an instalment brought back (a dropped student made active again). */
export function reopenedStatus(i: InstalmentMoney): "DUE" | "PART_PAID" | "PAID" {
  return instalmentStatus({ ...i, status: "DUE" }) as "DUE" | "PART_PAID" | "PAID";
}

// ───────────── Allocation ─────────────

export type OpenInstalment = { id: number; dueDate: string; sequence: number; planId: number; balance: number };

/**
 * Split a payment over instalments: the ones chosen by hand first (in the order given), then the
 * oldest unpaid (earliest due date, then plan, then sequence). What is left over becomes credit.
 */
export function allocatePayment(amount: number, open: OpenInstalment[], chosen: number[] = []): { allocations: { instalmentId: number; amount: number }[]; leftover: number } {
  let left = round2(amount);
  const byId = new Map(open.map((i) => [i.id, i]));
  const order = [
    ...chosen.map((id) => byId.get(id)).filter((x): x is OpenInstalment => !!x),
    ...[...open].filter((i) => !chosen.includes(i.id)).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.planId - b.planId || a.sequence - b.sequence),
  ];
  const allocations: { instalmentId: number; amount: number }[] = [];
  for (const i of order) {
    if (left <= 0) break;
    const take = round2(Math.min(left, i.balance));
    if (take <= 0) continue;
    allocations.push({ instalmentId: i.id, amount: take });
    left = round2(left - take);
  }
  return { allocations, leftover: Math.max(0, left) };
}

/** Why this payment can't be taken, or null. */
export function paymentProblem(input: { amount: number; mode: string; reference?: string | null; dues: number; credit: number; receivedIso: string; today: string }): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return "Enter the amount received.";
  if (input.amount > 1_000_000) return "That amount is too large for one payment.";
  if (input.receivedIso > input.today) return "The payment date can't be in the future.";
  if (needsReference(input.mode) && !input.reference?.trim()) return input.mode === "CHEQUE" ? "Enter the cheque number." : "Enter the transaction reference.";
  if (input.mode === "CREDIT") {
    if (input.amount > input.credit + 1e-9) return `The credit balance is only ₹${input.credit.toLocaleString("en-IN")}.`;
    if (input.amount > input.dues + 1e-9) return "Credit can only pay fees that are due.";
  }
  return null;
}

// ───────────── Numbers ─────────────

/** Financial year label: 2026-12-01 → "26-27", 2027-03-31 → "26-27", 2027-04-01 → "27-28". */
export function fyLabel(isoDay: string): string {
  const [y, m] = isoDay.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
}

/** MAIN/R/26-27/00042 (receipts) and MAIN/RF/26-27/00003 (refund notes). */
export const receiptNumber = (branchCode: string, fy: string, seq: number) => `${branchCode.toUpperCase()}/R/${fy}/${String(seq).padStart(5, "0")}`;
export const refundNumber = (branchCode: string, fy: string, seq: number) => `${branchCode.toUpperCase()}/RF/${fy}/${String(seq).padStart(5, "0")}`;
export const receiptCounterKey = (branchId: number, fy: string) => `receipt:${branchId}:${fy}`;
export const refundCounterKey = (branchId: number, fy: string) => `refund:${branchId}:${fy}`;

// ───────────── GST on a receipt ─────────────

/** State names compared ignoring case, spaces and punctuation ("Tamil Nadu" = "tamil-nadu"). */
const stateKey = (s: string | null | undefined) => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");

/**
 * Inter-state supply (IGST) when the student's state is known and differs from the academy's.
 * Unknown on either side counts as the same state (CGST + SGST).
 */
export const isInterState = (academyState: string | null | undefined, studentState: string | null | undefined) =>
  !!stateKey(academyState) && !!stateKey(studentState) && stateKey(academyState) !== stateKey(studentState);

/**
 * The GST inside the money a receipt covers. Each part carries its plan's rate; fee amounts already
 * include GST (inclusive plans) or had it added (plus-GST plans), so the tax is always inside the amount.
 */
export function receiptGst(parts: { amount: number; rate: number }[], interState: boolean): { taxable: number; cgst: number; sgst: number; igst: number } {
  let taxable = 0;
  let gst = 0;
  for (const p of parts) {
    if (!p.rate) {
      taxable += p.amount;
      continue;
    }
    const t = round2((p.amount * 100) / (100 + p.rate));
    taxable += t;
    gst += round2(p.amount - t);
  }
  taxable = round2(taxable);
  gst = round2(gst);
  if (interState) return { taxable, cgst: 0, sgst: 0, igst: gst };
  const cgst = round2(gst / 2);
  return { taxable, cgst, sgst: round2(gst - cgst), igst: 0 };
}

// ───────────── Discount approval ─────────────

/** Discount as % of the amount before it, to 2 decimals. */
export const discountPercent = (discount: number, base: number) => (base > 0 ? round2((discount / base) * 100) : discount > 0 ? 100 : 0);

/** Above the role's limit → the admission waits for an approval (Owners never wait). */
export const discountNeedsApproval = (discount: number, base: number, maxPercent: number, isOwner: boolean) =>
  // compared unrounded: ₹3,001 on ₹30,000 is over a 10% limit even though it shows as 10%
  !isOwner && discount > 0 && (base > 0 ? (discount / base) * 100 : 100) > maxPercent + 1e-9;

/** May this staff member decide an approval for this % (Owners, or a role whose own limit covers it)? */
export const canApproveDiscount = (role: { isOwner: boolean; maxDiscountPercent: number }, percent: number) => role.isOwner || role.maxDiscountPercent + 1e-9 >= percent;

// ───────────── Late fee ─────────────

export type LateFeeRule = { kind: "none" | "once" | "per_day"; amount: number; afterDays: number; cap: number };

/**
 * The late fee an overdue instalment should carry today. "once": a fixed amount after N days.
 * "per_day": the amount for every day past the grace days, up to the cap (0 = no cap).
 * Nothing for a paid, cancelled or waived instalment, or a student on hold (the old fee is kept).
 */
export function lateFeeFor(rule: LateFeeRule, i: { dueDate: string; status: string; lateFee: number; lateFeeWaived: boolean; amount: number; paidAmount: number }, today: string, onHold: boolean): number {
  if (rule.kind === "none" || i.lateFeeWaived || i.status === "CANCELLED" || onHold) return i.lateFee;
  // principal fully paid: the late fee doesn't grow any more
  if (i.paidAmount >= i.amount) return i.lateFee;
  const daysLate = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${i.dueDate}T00:00:00Z`)) / 86_400_000);
  if (daysLate <= rule.afterDays) return i.lateFee;
  const want = rule.kind === "once" ? rule.amount : (daysLate - rule.afterDays) * rule.amount;
  const capped = rule.kind === "per_day" && rule.cap > 0 ? Math.min(want, rule.cap) : want;
  // a late fee never goes down by itself (a change of rule doesn't refund what was charged)
  return Math.max(i.lateFee, round2(capped));
}

// ───────────── Dues ─────────────

export type DueBucket = "overdue" | "today" | "week" | "later";

/** Where an unpaid instalment sits on the dues list. */
export function dueBucket(dueIso: string, today: string): DueBucket {
  if (dueIso < today) return "overdue";
  if (dueIso === today) return "today";
  return dueIso <= addDays(today, 7) ? "week" : "later";
}

/** Days past the due date (0 when not overdue). */
export const daysOverdue = (dueIso: string, today: string) => Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueIso}T00:00:00Z`)) / 86_400_000));

/** Ageing bucket for the dues list: 1–7, 8–30, 31–60, 60+ days. */
export function ageing(days: number): string {
  if (days <= 0) return "Not yet due";
  if (days <= 7) return "1–7 days";
  if (days <= 30) return "8–30 days";
  if (days <= 60) return "31–60 days";
  return "60+ days";
}

// ───────────── Reminders ─────────────

/** "-3, 0, 3, 7, 15" → [-3, 0, 3, 7, 15] (days from the due date; negative = before). */
export function reminderOffsets(text: string | null | undefined): number[] {
  const out = new Set<number>();
  for (const bit of String(text ?? "").split(/[,\s]+/)) {
    if (!/^[-+]?\d{1,3}$/.test(bit)) continue;
    const n = Number(bit);
    if (n >= -30 && n <= 90) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * The reminder to send today for an instalment, or null. The latest offset already reached and not
 * yet sent wins, so a missed day doesn't send a pile of old reminders.
 */
export function reminderToSend(dueIso: string, today: string, offsets: number[], sent: number[]): number | null {
  const daysFromDue = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueIso}T00:00:00Z`)) / 86_400_000);
  const reached = offsets.filter((o) => o <= daysFromDue);
  const latest = reached.at(-1);
  if (latest === undefined || sent.includes(latest)) return null;
  // older than a week past the latest offset: too stale to send
  return daysFromDue - latest > 7 ? null : latest;
}

// ───────────── Refunds, voids, cash ─────────────

/** Why this refund can't be made, or null. */
export function refundProblem(input: { amount: number; reason: string | null | undefined; refundable: number; fromCredit: boolean; credit: number }): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return "Enter the refund amount.";
  if (!input.reason?.trim()) return "Give the reason for the refund.";
  if (input.fromCredit) return input.amount > input.credit + 1e-9 ? `The credit balance is only ₹${input.credit.toLocaleString("en-IN")}.` : null;
  return input.amount > input.refundable + 1e-9 ? `Only ₹${input.refundable.toLocaleString("en-IN")} of fees paid can be refunded.` : null;
}

/** Credit balance after voiding a payment must not go below zero (its overpayment credit may already be used). */
export const voidCreditProblem = (balance: number, creditFromPayment: number) =>
  balance - creditFromPayment < -1e-9 ? "The credit from this payment has already been used. Void the payment that used it first." : null;

/** Counted cash minus expected cash (positive = more cash than recorded). */
export const cashDifference = (expected: number, counted: number) => round2(counted - expected);

// ───────────── Upgrade ─────────────

/** Why this upgrade can't be made, or null. Only a bigger course: the difference must be more than 0. */
export function upgradeProblem(input: { enrolmentStatus: string; fromCourseId: number; toCourseId: number; difference: number }): string | null {
  if (input.enrolmentStatus !== "ACTIVE" && input.enrolmentStatus !== "ON_HOLD") return "Only an active or on-hold course can be upgraded.";
  if (input.fromCourseId === input.toCourseId) return "Choose a different course.";
  if (input.difference <= 0) return "That course doesn't cost more. An upgrade is to a bigger course; use a new admission instead.";
  return null;
}

// ───────────── Fee summary ─────────────

export type FeeSummaryInput = { status: string; dueDate: string } & InstalmentMoney;

/** Total, paid, balance, overdue and the next due date over a set of instalments (cancelled ones left out). */
export function feeSummary(instalments: FeeSummaryInput[], today: string) {
  let total = 0;
  let paid = 0;
  let balance = 0;
  let overdue = 0;
  let dueNow = 0;
  let next: string | null = null;
  for (const i of instalments) {
    if (i.status === "CANCELLED") {
      paid += i.paidAmount;
      continue;
    }
    total += instalmentDue(i);
    paid += i.paidAmount;
    const b = instalmentBalance(i);
    balance += b;
    if (b > 0) {
      if (i.dueDate < today) overdue += b;
      if (i.dueDate <= today) dueNow += b;
      if (!next || i.dueDate < next) next = i.dueDate;
    }
  }
  return { total: round2(total), paid: round2(paid), balance: round2(balance), overdue: round2(overdue), dueNow: round2(dueNow), nextDue: next };
}

/** paid / overdue / due / none, for the students list and the profile header. */
export function feeState(s: { total: number; balance: number; overdue: number }): "paid" | "overdue" | "due" | "none" {
  if (s.total <= 0) return "none";
  if (s.balance <= 0) return "paid";
  return s.overdue > 0 ? "overdue" : "due";
}
