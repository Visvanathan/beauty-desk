import { describe, expect, it } from "vitest";
import { overlaps, planClasses, slotProblems, suggestBatchName } from "@/modules/batches/timetable";
import { addDays, formatTime, weekdayOf, zonedIsoDate, zonedTime, zonedToUtc } from "@/lib/dates";
import { describePlan, planProblems, splitAmount } from "@/modules/courses/fee-plans";
import { formatINR, gstBreakup } from "@/lib/money";

// 2026-12-05 is a Saturday
const SAT = { id: 1, weekday: 6, startTime: "10:00", endTime: "14:00" };
const SUN = { id: 2, weekday: 0, startTime: "10:00", endTime: "14:00" };

describe("dates", () => {
  it("knows weekdays and adds days across months", () => {
    expect(weekdayOf("2026-12-05")).toBe(6);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("turns IST wall-clock time into UTC and back", () => {
    const at = zonedToUtc("2026-12-05", "10:00", "Asia/Kolkata");
    expect(at.toISOString()).toBe("2026-12-05T04:30:00.000Z");
    expect(zonedTime(at, "Asia/Kolkata")).toBe("10:00");
    expect(zonedIsoDate(zonedToUtc("2026-12-05", "00:30", "Asia/Kolkata"), "Asia/Kolkata")).toBe("2026-12-05");
    expect(formatTime("14:05")).toBe("2:05 pm");
    expect(formatTime("00:00")).toBe("12:00 am");
  });
});

describe("planClasses", () => {
  it("makes weekend classes up to the end date, skipping holidays", () => {
    const { classes, endDate } = planClasses({
      startDate: "2026-12-05",
      endDate: "2026-12-20",
      slots: [SAT, SUN],
      holidays: new Set(["2026-12-13"]),
    });
    expect(classes.map((c) => c.date)).toEqual(["2026-12-05", "2026-12-06", "2026-12-12", "2026-12-19", "2026-12-20"]);
    expect(endDate).toBe("2026-12-20");
  });

  it("without an end date, stops once the course hours are covered and works out the end date", () => {
    // 4 hours a class, 20 hours → 5 classes
    const { classes, endDate } = planClasses({ startDate: "2026-12-05", slots: [SAT, SUN], totalHours: 20 });
    expect(classes).toHaveLength(5);
    expect(endDate).toBe("2026-12-19");
  });

  it("starts on the start date even mid-week, and orders classes on the same day", () => {
    const early = { id: 3, weekday: 6, startTime: "08:00", endTime: "09:00" };
    const { classes } = planClasses({ startDate: "2026-12-04", endDate: "2026-12-05", slots: [SAT, early] });
    expect(classes.map((c) => `${c.date} ${c.startTime}`)).toEqual(["2026-12-05 08:00", "2026-12-05 10:00"]);
  });

  it("with no slots, plans nothing", () => {
    expect(planClasses({ startDate: "2026-12-05", slots: [] }).classes).toEqual([]);
  });
});

describe("slot checks and clashes", () => {
  it("refuses end before start and overlapping times on the same day", () => {
    expect(slotProblems([{ weekday: 1, startTime: "10:00", endTime: "09:00" }])).toHaveLength(1);
    expect(slotProblems([{ weekday: 1, startTime: "10:00", endTime: "12:00" }, { weekday: 1, startTime: "11:00", endTime: "13:00" }])).toHaveLength(1);
    expect(slotProblems([{ weekday: 1, startTime: "10:00", endTime: "12:00" }, { weekday: 1, startTime: "12:00", endTime: "13:00" }])).toEqual([]);
    expect(slotProblems([])).toHaveLength(1);
  });

  it("finds overlapping classes but not back-to-back ones", () => {
    const a = { startAt: new Date("2026-12-05T04:30:00Z"), endAt: new Date("2026-12-05T08:30:00Z") };
    expect(overlaps(a, { startAt: new Date("2026-12-05T08:00:00Z"), endAt: new Date("2026-12-05T09:00:00Z") })).toBe(true);
    expect(overlaps(a, { startAt: new Date("2026-12-05T08:30:00Z"), endAt: new Date("2026-12-05T09:00:00Z") })).toBe(false);
  });

  it("suggests batch names", () => {
    expect(suggestBatchName("Bridal Makeup", "2027-01-09", [6, 0])).toBe("Bridal Makeup · Jan 2027 · Weekend");
    expect(suggestBatchName("Nail Art", "2027-01-11", [1, 3, 5])).toBe("Nail Art · Jan 2027 · Weekday");
  });
});

describe("fee plans and money", () => {
  const plan = [
    { label: "At admission", percent: 40, due: "ADMISSION" as const, days: 0 },
    { label: "2nd", percent: 30, due: "AFTER_START" as const, days: 30 },
    { label: "3rd", percent: 30, due: "AFTER_START" as const, days: 60 },
  ];

  it("needs parts adding up to 100%", () => {
    expect(planProblems(plan)).toEqual([]);
    expect(planProblems(plan.slice(0, 2))[0]).toContain("70%");
  });

  it("splits amounts so they always add up exactly", () => {
    expect(splitAmount(45000, plan)).toEqual([18000, 13500, 13500]);
    const thirds = splitAmount(10000, [{ percent: 33.33 }, { percent: 33.33 }, { percent: 33.34 }]);
    expect(thirds.reduce((a, b) => a + b, 0)).toBe(10000);
  });

  it("describes plans and formats rupees", () => {
    expect(describePlan(plan)).toBe("40% at admission · 30% 30 days after start · 30% 60 days after start");
    expect(formatINR(125000)).toBe("₹1,25,000");
  });

  it("works out GST inclusive and added", () => {
    expect(gstBreakup(11800, 18, true)).toEqual({ taxable: 10000, gst: 1800, total: 11800 });
    expect(gstBreakup(10000, 18, false)).toEqual({ taxable: 10000, gst: 1800, total: 11800 });
    expect(gstBreakup(5000, 0, true)).toEqual({ taxable: 5000, gst: 0, total: 5000 });
  });
});
