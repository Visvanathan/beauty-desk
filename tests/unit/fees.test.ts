import { describe, expect, it } from "vitest";
import { feeSnapshot } from "@/modules/admissions/rules";
import { receiptCode, isReceiptCode } from "@/modules/fees/codes";
import {
  ageing,
  allocatePayment,
  buildInstalments,
  canApproveDiscount,
  cashDifference,
  daysOverdue,
  discountNeedsApproval,
  discountPercent,
  dueBucket,
  feeState,
  feeSummary,
  fyLabel,
  instalmentBalance,
  instalmentDueDate,
  instalmentStatus,
  isInterState,
  lateFeeFor,
  paymentProblem,
  receiptGst,
  receiptNumber,
  refundNumber,
  refundProblem,
  reminderOffsets,
  reminderToSend,
  repriceSnapshot,
  upgradeProblem,
  voidCreditProblem,
  type LateFeeRule,
} from "@/modules/fees/rules";

const course = { fee: 45000, kitFee: 12000, registrationFee: 1000, gstRate: 0, gstInclusive: true };
const threeParts = {
  name: "3 instalments",
  kind: "INSTALMENTS",
  fullPaymentDiscount: 0,
  parts: [
    { label: "At admission", percent: 40, due: "ADMISSION" as const, days: 0 },
    { label: "2nd", percent: 30, due: "AFTER_START" as const, days: 30 },
    { label: "3rd", percent: 30, due: "AFTER_ADMISSION" as const, days: 60 },
  ],
};

describe("fee plan building", () => {
  it("makes instalments that add up exactly to the total, with due dates from the rule", () => {
    const s = feeSnapshot({ course, plan: threeParts, kitMode: "INCLUDED", discount: 5000, discountReason: "Early bird" });
    expect(s.total).toBe(53000);
    const parts = buildInstalments(s, "2026-12-05", "2027-01-04");
    expect(parts.map((p) => p.amount)).toEqual([21200, 15900, 15900]);
    expect(parts.reduce((a, p) => a + p.amount, 0)).toBe(53000);
    expect(parts.map((p) => p.dueDate)).toEqual(["2026-12-05", "2027-02-03", "2027-02-03"]);
    expect(parts.map((p) => p.sequence)).toEqual([1, 2, 3]);
  });

  it("puts the rounding difference on the last part", () => {
    const s = feeSnapshot({ course: { ...course, fee: 10000, kitFee: 0, registrationFee: 1 }, plan: { ...threeParts, parts: [{ label: "a", percent: 33.33, due: "ADMISSION", days: 0 }, { label: "b", percent: 33.33, due: "ADMISSION", days: 0 }, { label: "c", percent: 33.34, due: "ADMISSION", days: 0 }] }, kitMode: "OWN", discount: 0 });
    const parts = buildInstalments(s, "2026-12-05", null);
    expect(parts.reduce((a, p) => a + p.amount, 0)).toBe(10001);
  });

  it("counts 'after start' from the admission day until the start date is known", () => {
    expect(instalmentDueDate("AFTER_START", 30, "2026-12-05", null)).toBe("2027-01-04");
    expect(instalmentDueDate("AFTER_START", 30, "2026-12-05", "2027-01-10")).toBe("2027-02-09");
    expect(instalmentDueDate("ADMISSION", 30, "2026-12-05", "2027-01-10")).toBe("2026-12-05");
  });

  it("handles GST added on top and GST included", () => {
    const added = feeSnapshot({ course: { ...course, gstRate: 18, gstInclusive: false }, plan: null, kitMode: "OWN", discount: 0 });
    expect(added.total).toBe(54280);
    expect(added.gst).toBe(8280);
    const inside = feeSnapshot({ course: { ...course, fee: 10800, gstRate: 18, gstInclusive: true }, plan: null, kitMode: "OWN", discount: 0 });
    expect(inside.total).toBe(11800);
    expect(inside.taxable).toBe(10000);
  });

  it("reprices with a smaller approved discount and keeps the parts adding up", () => {
    const s = feeSnapshot({ course, plan: threeParts, kitMode: "INCLUDED", discount: 9000, discountReason: "Owner's friend" });
    const r = repriceSnapshot(s, 3000);
    expect(r.total).toBe(55000);
    expect(r.discount).toBe(3000);
    expect(r.parts.reduce((a, p) => a + p.amount, 0)).toBe(55000);
    const none = repriceSnapshot(s, 0);
    expect(none.total).toBe(58000);
    expect(none.discountReason).toBeNull();
  });
});

describe("instalment money", () => {
  const i = { amount: 10000, paidAmount: 0, lateFee: 0, lateFeeWaived: false };
  it("works out balance and status, with the late fee unless waived", () => {
    expect(instalmentStatus(i)).toBe("DUE");
    expect(instalmentStatus({ ...i, paidAmount: 4000 })).toBe("PART_PAID");
    expect(instalmentStatus({ ...i, paidAmount: 10000 })).toBe("PAID");
    expect(instalmentBalance({ ...i, paidAmount: 10000, lateFee: 200 })).toBe(200);
    expect(instalmentStatus({ ...i, paidAmount: 10000, lateFee: 200 })).toBe("PART_PAID");
    expect(instalmentStatus({ ...i, paidAmount: 10000, lateFee: 200, lateFeeWaived: true })).toBe("PAID");
    expect(instalmentStatus({ ...i, status: "CANCELLED" })).toBe("CANCELLED");
  });
});

describe("payment allocation", () => {
  const open = [
    { id: 3, dueDate: "2027-02-01", sequence: 2, planId: 1, balance: 15000 },
    { id: 2, dueDate: "2026-12-05", sequence: 1, planId: 1, balance: 20000 },
    { id: 9, dueDate: "2026-12-05", sequence: 1, planId: 2, balance: 5000 },
  ];
  it("pays the oldest unpaid instalment first", () => {
    expect(allocatePayment(22000, open)).toEqual({ allocations: [{ instalmentId: 2, amount: 20000 }, { instalmentId: 9, amount: 2000 }], leftover: 0 });
  });
  it("pays the ones chosen by hand first", () => {
    expect(allocatePayment(16000, open, [3]).allocations).toEqual([{ instalmentId: 3, amount: 15000 }, { instalmentId: 2, amount: 1000 }]);
  });
  it("keeps an overpayment as credit and handles partial payments", () => {
    expect(allocatePayment(41000, open).leftover).toBe(1000);
    expect(allocatePayment(500.5, open)).toEqual({ allocations: [{ instalmentId: 2, amount: 500.5 }], leftover: 0 });
    expect(allocatePayment(100, [])).toEqual({ allocations: [], leftover: 100 });
  });
});

describe("payment checks", () => {
  const base = { dues: 10000, credit: 0, receivedIso: "2026-12-05", today: "2026-12-05" };
  it("needs an amount, a reference for UPI / bank / cheque, and no future date", () => {
    expect(paymentProblem({ ...base, amount: 0, mode: "CASH" })).toMatch(/amount/);
    expect(paymentProblem({ ...base, amount: 100, mode: "UPI" })).toMatch(/reference/);
    expect(paymentProblem({ ...base, amount: 100, mode: "CHEQUE", reference: " " })).toMatch(/cheque/);
    expect(paymentProblem({ ...base, amount: 100, mode: "UPI", reference: "T123" })).toBeNull();
    expect(paymentProblem({ ...base, amount: 100, mode: "CASH", receivedIso: "2026-12-06" })).toMatch(/future/);
  });
  it("lets credit pay only fees due, up to the credit balance", () => {
    expect(paymentProblem({ ...base, amount: 500, mode: "CREDIT", credit: 400 })).toMatch(/credit balance/);
    expect(paymentProblem({ ...base, amount: 500, mode: "CREDIT", credit: 900, dues: 300 })).toMatch(/due/);
    expect(paymentProblem({ ...base, amount: 300, mode: "CREDIT", credit: 900, dues: 300 })).toBeNull();
  });
});

describe("number series", () => {
  it("rolls the financial year over on 1 April", () => {
    expect(fyLabel("2026-12-01")).toBe("26-27");
    expect(fyLabel("2027-03-31")).toBe("26-27");
    expect(fyLabel("2027-04-01")).toBe("27-28");
    expect(fyLabel("2099-06-01")).toBe("99-00");
  });
  it("formats receipts and refund notes per branch", () => {
    expect(receiptNumber("chn", "26-27", 318)).toBe("CHN/R/26-27/00318");
    expect(refundNumber("MAIN", "26-27", 3)).toBe("MAIN/RF/26-27/00003");
  });
});

describe("GST on receipts", () => {
  it("splits CGST + SGST in the academy's state and IGST outside", () => {
    expect(receiptGst([{ amount: 11800, rate: 18 }], false)).toEqual({ taxable: 10000, cgst: 900, sgst: 900, igst: 0 });
    expect(receiptGst([{ amount: 11800, rate: 18 }], true)).toEqual({ taxable: 10000, cgst: 0, sgst: 0, igst: 1800 });
    expect(receiptGst([{ amount: 5000, rate: 0 }, { amount: 1000, rate: 0 }], false)).toEqual({ taxable: 6000, cgst: 0, sgst: 0, igst: 0 });
  });
  it("decides inter-state only when both states are known and differ", () => {
    expect(isInterState("Tamil Nadu", "tamil nadu")).toBe(false);
    expect(isInterState("Tamil Nadu", "Kerala")).toBe(true);
    expect(isInterState("Tamil Nadu", null)).toBe(false);
    expect(isInterState("", "Kerala")).toBe(false);
  });
});

describe("discount approval", () => {
  it("needs approval above the role's limit, never for Owners", () => {
    expect(discountPercent(3000, 30000)).toBe(10);
    expect(discountNeedsApproval(3000, 30000, 10, false)).toBe(false);
    expect(discountNeedsApproval(3001, 30000, 10, false)).toBe(true);
    expect(discountNeedsApproval(9000, 30000, 10, true)).toBe(false);
    expect(discountNeedsApproval(0, 30000, 0, false)).toBe(false);
  });
  it("lets a role approve only what its own limit covers", () => {
    expect(canApproveDiscount({ isOwner: false, maxDiscountPercent: 25 }, 20)).toBe(true);
    expect(canApproveDiscount({ isOwner: false, maxDiscountPercent: 25 }, 30)).toBe(false);
    expect(canApproveDiscount({ isOwner: true, maxDiscountPercent: 0 }, 90)).toBe(true);
  });
});

describe("late fee", () => {
  const inst = { dueDate: "2026-12-01", status: "DUE", lateFee: 0, lateFeeWaived: false, amount: 10000, paidAmount: 0 };
  const once: LateFeeRule = { kind: "once", amount: 200, afterDays: 5, cap: 0 };
  const perDay: LateFeeRule = { kind: "per_day", amount: 50, afterDays: 3, cap: 500 };
  it("adds a fixed amount once after the grace days", () => {
    expect(lateFeeFor(once, inst, "2026-12-06", false)).toBe(0);
    expect(lateFeeFor(once, inst, "2026-12-07", false)).toBe(200);
    expect(lateFeeFor(once, { ...inst, lateFee: 200 }, "2027-01-30", false)).toBe(200);
  });
  it("adds per day up to the cap", () => {
    expect(lateFeeFor(perDay, inst, "2026-12-05", false)).toBe(50);
    expect(lateFeeFor(perDay, inst, "2026-12-10", false)).toBe(300);
    expect(lateFeeFor(perDay, inst, "2027-02-01", false)).toBe(500);
  });
  it("adds nothing when waived, on hold, cancelled, principal paid, or no rule", () => {
    expect(lateFeeFor(perDay, { ...inst, lateFeeWaived: true }, "2026-12-20", false)).toBe(0);
    expect(lateFeeFor(perDay, inst, "2026-12-20", true)).toBe(0);
    expect(lateFeeFor(perDay, { ...inst, status: "CANCELLED" }, "2026-12-20", false)).toBe(0);
    expect(lateFeeFor(perDay, { ...inst, paidAmount: 10000, lateFee: 100 }, "2026-12-20", false)).toBe(100);
    expect(lateFeeFor({ kind: "none", amount: 100, afterDays: 0, cap: 0 }, inst, "2026-12-20", false)).toBe(0);
  });
});

describe("dues and reminders", () => {
  it("buckets dues and ages them", () => {
    expect(dueBucket("2026-12-01", "2026-12-05")).toBe("overdue");
    expect(dueBucket("2026-12-05", "2026-12-05")).toBe("today");
    expect(dueBucket("2026-12-12", "2026-12-05")).toBe("week");
    expect(dueBucket("2026-12-13", "2026-12-05")).toBe("later");
    expect(daysOverdue("2026-11-05", "2026-12-05")).toBe(30);
    expect(ageing(30)).toBe("8–30 days");
    expect(ageing(61)).toBe("60+ days");
  });
  it("reads the reminder days and sends each once, the latest reached", () => {
    expect(reminderOffsets("-3, 0, 3, 7, 15, x, 500")).toEqual([-3, 0, 3, 7, 15]);
    const o = [-3, 0, 3, 7, 15];
    expect(reminderToSend("2026-12-10", "2026-12-06", o, [])).toBeNull();
    expect(reminderToSend("2026-12-10", "2026-12-07", o, [])).toBe(-3);
    expect(reminderToSend("2026-12-10", "2026-12-07", o, [-3])).toBeNull();
    // missed a few days: only the latest one goes
    expect(reminderToSend("2026-12-10", "2026-12-18", o, [-3])).toBe(7);
    expect(reminderToSend("2026-12-10", "2027-02-10", o, [])).toBeNull();
  });
});

describe("summary, refunds, voids, cash, upgrade", () => {
  it("sums fees and leaves cancelled instalments out of what is owed", () => {
    const s = feeSummary(
      [
        { amount: 20000, paidAmount: 20000, lateFee: 0, lateFeeWaived: false, status: "PAID", dueDate: "2026-11-01" },
        { amount: 15000, paidAmount: 5000, lateFee: 200, lateFeeWaived: false, status: "PART_PAID", dueDate: "2026-12-01" },
        { amount: 15000, paidAmount: 0, lateFee: 0, lateFeeWaived: false, status: "DUE", dueDate: "2027-01-01" },
        { amount: 9000, paidAmount: 0, lateFee: 0, lateFeeWaived: false, status: "CANCELLED", dueDate: "2026-10-01" },
      ],
      "2026-12-05",
    );
    expect(s).toEqual({ total: 50200, paid: 25000, balance: 25200, overdue: 10200, dueNow: 10200, nextDue: "2026-12-01" });
    expect(feeState(s)).toBe("overdue");
    expect(feeState({ total: 100, balance: 0, overdue: 0 })).toBe("paid");
  });
  it("checks refunds against fees paid or the credit", () => {
    expect(refundProblem({ amount: 100, reason: "", refundable: 500, fromCredit: false, credit: 0 })).toMatch(/reason/);
    expect(refundProblem({ amount: 600, reason: "Dropped", refundable: 500, fromCredit: false, credit: 0 })).toMatch(/500/);
    expect(refundProblem({ amount: 600, reason: "Overpaid", refundable: 0, fromCredit: true, credit: 600 })).toBeNull();
  });
  it("won't void a payment whose credit is already used", () => {
    expect(voidCreditProblem(0, 1000)).toMatch(/already been used/);
    expect(voidCreditProblem(1000, 1000)).toBeNull();
    expect(voidCreditProblem(0, -500)).toBeNull();
  });
  it("works out the cash difference", () => {
    expect(cashDifference(5000, 4900)).toBe(-100);
    expect(cashDifference(5000, 5000)).toBe(0);
  });
  it("only upgrades to a course that costs more", () => {
    expect(upgradeProblem({ enrolmentStatus: "ACTIVE", fromCourseId: 1, toCourseId: 2, difference: 5000 })).toBeNull();
    expect(upgradeProblem({ enrolmentStatus: "ACTIVE", fromCourseId: 1, toCourseId: 2, difference: 0 })).toMatch(/bigger/);
    expect(upgradeProblem({ enrolmentStatus: "ACTIVE", fromCourseId: 1, toCourseId: 1, difference: 5000 })).toMatch(/different/);
    expect(upgradeProblem({ enrolmentStatus: "DROPPED", fromCourseId: 1, toCourseId: 2, difference: 5000 })).toMatch(/active/);
  });
});

describe("receipt verify code", () => {
  it("is stable for a nonce, depends on the secret, and has the R prefix", () => {
    const a = receiptCode("abc", "s1");
    expect(a).toBe(receiptCode("abc", "s1"));
    expect(a).not.toBe(receiptCode("abc", "s2"));
    expect(isReceiptCode(a)).toBe(true);
    expect(isReceiptCode("I" + a.slice(1))).toBe(false);
  });
});
