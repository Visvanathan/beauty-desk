import { describe, expect, it } from "vitest";
import {
  addMonths,
  ageingIndex,
  ageingTotals,
  billTakings,
  bucketIndex,
  chartBuckets,
  collected,
  courseCosts,
  margin,
  fyStart,
  monthsIn,
  percentChange,
  periodRange,
  previousPeriod,
  profit,
  recurringDate,
  recurringMonthsDue,
  trainerPay,
} from "@/modules/insights/rules";

const TZ = "Asia/Kolkata";
// 10:00 in India on the given day
const at = (iso: string) => new Date(`${iso}T04:30:00Z`);

describe("periods", () => {
  it("this month runs from the 1st to today, in the academy's time zone", () => {
    const p = periodRange("month", at("2026-12-05"), TZ);
    expect([p.fromIso, p.toIso]).toEqual(["2026-12-01", "2026-12-05"]);
    expect(p.from.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(p.to.toISOString()).toBe("2026-12-05T18:30:00.000Z");
  });

  it("just after midnight in India is already the next day", () => {
    const p = periodRange("today", new Date("2026-11-30T19:00:00Z"), TZ);
    expect(p.fromIso).toBe("2026-12-01");
  });

  it("this week starts on Monday", () => {
    const p = periodRange("week", at("2026-12-05"), TZ); // a Saturday
    expect([p.fromIso, p.toIso]).toEqual(["2026-11-30", "2026-12-05"]);
  });

  it("last month covers the whole month, across a year boundary", () => {
    const p = periodRange("last_month", at("2027-01-10"), TZ);
    expect([p.fromIso, p.toIso]).toEqual(["2026-12-01", "2026-12-31"]);
  });

  it("the financial year starts on 1 April", () => {
    expect(fyStart("2027-03-31")).toBe("2026-04-01");
    expect(fyStart("2027-04-01")).toBe("2027-04-01");
    expect(periodRange("fy", at("2027-02-14"), TZ).fromIso).toBe("2026-04-01");
  });

  it("custom needs two dates, swaps reversed ones and falls back to this month", () => {
    expect(periodRange("custom", at("2026-12-05"), TZ, { from: "2026-10-20", to: "2026-10-01" })).toMatchObject({ fromIso: "2026-10-01", toIso: "2026-10-20" });
    expect(periodRange("custom", at("2026-12-05"), TZ, { from: "2026-10-01" })).toMatchObject({ key: "month", fromIso: "2026-12-01" });
    expect(periodRange("nonsense", at("2026-12-05"), TZ).key).toBe("month");
  });
});

describe("previous period", () => {
  const prev = (key: string, today: string, custom?: { from: string; to: string }) => {
    const p = previousPeriod(periodRange(key, at(today), TZ, custom), TZ);
    return [p.fromIso, p.toIso];
  };

  it("month to date compares with last month to the same day, clamped to its length", () => {
    expect(prev("month", "2026-12-05")).toEqual(["2026-11-01", "2026-11-05"]);
    expect(prev("month", "2027-03-31")).toEqual(["2027-02-01", "2027-02-28"]);
    expect(prev("month", "2027-01-15")).toEqual(["2026-12-01", "2026-12-15"]);
  });

  it("last month compares with the month before", () => {
    expect(prev("last_month", "2027-03-10")).toEqual(["2027-01-01", "2027-01-31"]);
  });

  it("financial year to date compares with last year to the same date", () => {
    expect(prev("fy", "2027-02-14")).toEqual(["2025-04-01", "2026-02-14"]);
  });

  it("today, week and custom step back by their own length", () => {
    expect(prev("today", "2027-01-01")).toEqual(["2026-12-31", "2026-12-31"]);
    expect(prev("week", "2026-12-05")).toEqual(["2026-11-24", "2026-11-29"]);
    expect(prev("custom", "2026-12-05", { from: "2026-03-30", to: "2026-04-02" })).toEqual(["2026-03-26", "2026-03-29"]);
  });
});

describe("months and chart buckets", () => {
  it("adds months across years", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-04", -12)).toBe("2025-04");
  });

  it("lists the months of a period", () => {
    expect(monthsIn("2026-11-15", "2027-02-01")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });

  it("uses days, then weeks, then months", () => {
    expect(chartBuckets("2026-12-01", "2026-12-05")).toHaveLength(5);
    const weeks = chartBuckets("2026-10-01", "2026-12-05");
    expect(weeks[0]).toMatchObject({ from: "2026-10-01", to: "2026-10-07" });
    expect(weeks.at(-1)?.to).toBe("2026-12-05");
    const months = chartBuckets("2026-04-01", "2027-02-14");
    expect(months).toHaveLength(11);
    expect(months.at(-1)).toMatchObject({ from: "2027-02-01", to: "2027-02-14" });
    expect(bucketIndex(months, "2026-06-30")).toBe(2);
    expect(bucketIndex(months, "2027-03-01")).toBe(-1);
  });
});

describe("definitions", () => {
  it("collected leaves out voided payments and takes off refunds", () => {
    expect(collected([{ amount: 5000 }, { amount: 2000, voided: true }, { amount: 1500.5 }], [1000])).toBe(5500.5);
    expect(collected([], [300])).toBe(-300);
  });

  it("a bill paid partly by voucher counts only the rest", () => {
    expect(billTakings({ total: 2400, voucherUsed: 1000 })).toBe(1400);
  });

  it("profit is collected minus expenses", () => {
    expect(profit(150000, 162500.25)).toBe(-12500.25);
  });

  it("percent change has nothing to compare with when the previous period was zero", () => {
    expect(percentChange(120, 100)).toBe(20);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(10, 0)).toBeNull();
  });
});

describe("ageing", () => {
  it("puts boundary days in the lower bucket", () => {
    expect([0, 1, 30, 31, 60, 61, 90, 91, 400].map(ageingIndex)).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it("sums balances per bucket", () => {
    expect(ageingTotals([{ balance: 1000, days: 5 }, { balance: 250.5, days: 30 }, { balance: 4000, days: 95 }])).toEqual([1250.5, 0, 0, 4000]);
  });
});

describe("trainer pay", () => {
  const month = { sessions: 12, hours: 30.5, batches: 2, fees: 84000 };
  it("works out each pay type", () => {
    expect(trainerPay("SALARY", 25000, month)).toEqual({ quantity: 1, amount: 25000 });
    expect(trainerPay("PER_SESSION", 800, month)).toEqual({ quantity: 12, amount: 9600 });
    expect(trainerPay("PER_HOUR", 400, month)).toEqual({ quantity: 30.5, amount: 12200 });
    expect(trainerPay("PER_BATCH", 15000, month)).toEqual({ quantity: 2, amount: 30000 });
    expect(trainerPay("PERCENT", 12.5, month)).toEqual({ quantity: 84000, amount: 10500 });
  });
});

describe("recurring expenses", () => {
  const rent = { startMonth: "2026-10", dayOfMonth: 5 };

  it("makes this month's entry once its day has come", () => {
    expect(recurringMonthsDue(rent, "2026-12-04", ["2026-10", "2026-11"])).toEqual([]);
    expect(recurringMonthsDue(rent, "2026-12-05", ["2026-10", "2026-11"])).toEqual(["2026-12"]);
  });

  it("never repeats a month it already has, and fills months nobody opened the page in", () => {
    expect(recurringMonthsDue(rent, "2026-12-20", ["2026-11"])).toEqual(["2026-10", "2026-12"]);
    expect(recurringMonthsDue(rent, "2026-12-20", ["2026-10", "2026-11", "2026-12"])).toEqual([]);
  });

  it("does not start before its first month, nor go back more than 12 months", () => {
    expect(recurringMonthsDue({ startMonth: "2027-01", dayOfMonth: 1 }, "2026-12-20", [])).toEqual([]);
    expect(recurringMonthsDue({ startMonth: "2020-01", dayOfMonth: 1 }, "2026-12-20", [])).toHaveLength(12);
  });

  it("works across the year boundary", () => {
    expect(recurringMonthsDue({ startMonth: "2026-12", dayOfMonth: 28 }, "2027-01-10", [])).toEqual(["2026-12"]);
    expect(recurringDate("2027-02", 28)).toBe("2027-02-28");
  });
});

describe("course margin", () => {
  it("costs each course by its trainers' pay rules", () => {
    const costs = courseCosts({
      trainers: [
        { id: 1, payType: "PER_SESSION", rate: 1000 },
        { id: 2, payType: "PER_HOUR", rate: 500 },
        { id: 3, payType: "SALARY", rate: 30000 },
        { id: 4, payType: "PER_BATCH", rate: 20000 },
        { id: 5, payType: "PERCENT", rate: 10 },
      ],
      sessions: [
        { trainerId: 1, courseId: 10, hours: 3, month: "2026-11" },
        { trainerId: 1, courseId: 10, hours: 3, month: "2026-11" },
        { trainerId: 2, courseId: 20, hours: 2.5, month: "2026-11" },
        // the salaried trainer taught 30 hours: 20 on course 10, 10 on course 20
        { trainerId: 3, courseId: 10, hours: 20, month: "2026-11" },
        { trainerId: 3, courseId: 20, hours: 10, month: "2026-11" },
      ],
      batchesEnded: [{ trainerId: 4, courseId: 20 }, { trainerId: 1, courseId: 10 }],
      fees: [{ trainerId: 5, courseId: 30, amount: 45000 }, { trainerId: 1, courseId: 10, amount: 99999 }],
    });
    expect(costs.get(10)).toBe(2000 + 20000);
    expect(costs.get(20)).toBe(1250 + 10000 + 20000);
    expect(costs.get(30)).toBe(4500);
  });

  it("shares each month's salary by that month's hours, and adds nothing for months with no classes", () => {
    const salaried = [{ id: 3, payType: "SALARY" as const, rate: 30000 }];
    const costs = courseCosts({
      trainers: salaried,
      sessions: [
        { trainerId: 3, courseId: 10, hours: 4, month: "2026-10" },
        { trainerId: 3, courseId: 10, hours: 2, month: "2026-11" },
        { trainerId: 3, courseId: 20, hours: 6, month: "2026-11" },
      ],
      batchesEnded: [],
      fees: [],
    });
    expect(costs.get(10)).toBe(30000 + 7500);
    expect(costs.get(20)).toBe(22500);
    expect(courseCosts({ trainers: salaried, sessions: [], batchesEnded: [], fees: [] }).size).toBe(0);
  });

  it("margin % is 0 with no revenue", () => {
    expect(margin(100000, 35000)).toEqual({ margin: 65000, percent: 65 });
    expect(margin(0, 5000)).toEqual({ margin: -5000, percent: 0 });
  });
});
