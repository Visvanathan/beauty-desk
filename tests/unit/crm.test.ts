import { describe, expect, it } from "vitest";
import {
  conversionRate,
  followUpBucket,
  followUpProblem,
  formatPhone,
  isResponseLate,
  isStale,
  normalisePhone,
  parseLines,
  pickRoundRobin,
  planReturn,
  quickPickAt,
  stageChangeProblem,
  whenLabel,
} from "@/modules/crm/rules";

const TZ = "Asia/Kolkata";
const NEW = { id: 1, name: "New", isWon: false, isLost: false, asksVisit: false };
const VISIT = { id: 4, name: "Visit / demo booked", isWon: false, isLost: false, asksVisit: true };
const WON = { id: 7, name: "Admitted", isWon: true, isLost: false, asksVisit: false };
const LOST = { id: 8, name: "Lost", isWon: false, isLost: true, asksVisit: false };
// 2026-12-05 11:00 IST
const NOW = new Date("2026-12-05T05:30:00Z");

describe("phone numbers", () => {
  it("gives every Indian way of writing a number the same key", () => {
    for (const v of ["98400 12345", "+91-9840012345", "09840012345", "919840012345", "+91 98400-12345", "0091 98400 12345", "(984) 001-2345"]) {
      expect(normalisePhone(v)).toBe("+919840012345");
    }
  });

  it("keeps other countries and rejects what can't be a phone", () => {
    expect(normalisePhone("+971 50 123 4567")).toBe("+971501234567");
    expect(normalisePhone("12345")).toBeNull();
    expect(normalisePhone("+91 12345 67890")).toBeNull(); // Indian numbers don't start with 0 or 1
    expect(normalisePhone("")).toBeNull();
    expect(normalisePhone(null)).toBeNull();
  });

  it("formats Indian numbers for reading", () => {
    expect(formatPhone("+919840012345")).toBe("98400 12345");
    expect(formatPhone("+971501234567")).toBe("+971501234567");
  });
});

describe("stage rules", () => {
  it("sets Admitted only through an admission", () => {
    expect(stageChangeProblem({ from: NEW, to: WON, nextFollowUpAt: NOW })).toMatch(/admission/);
    expect(stageChangeProblem({ from: NEW, to: WON, byAdmission: true })).toBeNull();
    expect(stageChangeProblem({ from: WON, to: NEW, nextFollowUpAt: NOW })).toMatch(/already admitted/);
  });

  it("needs a reason for Lost, but no follow-up", () => {
    expect(stageChangeProblem({ from: NEW, to: LOST })).toMatch(/why/i);
    expect(stageChangeProblem({ from: NEW, to: LOST, lostReason: "  " })).toMatch(/why/i);
    expect(stageChangeProblem({ from: NEW, to: LOST, lostReason: "Fees too high" })).toBeNull();
  });

  it("needs the visit time for visit stages", () => {
    expect(stageChangeProblem({ from: NEW, to: VISIT, nextFollowUpAt: NOW })).toMatch(/visit/i);
    expect(stageChangeProblem({ from: NEW, to: VISIT, visitAt: NOW, nextFollowUpAt: NOW })).toBeNull();
  });

  it("needs a next follow-up on every open lead", () => {
    expect(followUpProblem(NEW, null)).toMatch(/follow-up/);
    expect(followUpProblem(NEW, NOW)).toBeNull();
    expect(followUpProblem(LOST, null)).toBeNull();
    expect(followUpProblem(WON, null)).toBeNull();
    expect(stageChangeProblem({ from: LOST, to: NEW })).toMatch(/follow-up/);
  });
});

describe("duplicate enquiries", () => {
  const base = { email: null, city: "Adyar", altPhone: null, branchId: null, preferredTiming: null, nextFollowUpAt: new Date("2026-12-09T04:30:00Z"), courseIds: [3] };

  it("joins the open lead, fills blanks, adds courses and brings the follow-up forward", () => {
    const plan = planReturn({ ...base, stage: NEW }, { phone: "+919840012345", email: "a@example.com", city: "Velachery", courseIds: [3, 5] }, 1, NOW);
    expect(plan.result).toBe("joined");
    expect(plan.data).toMatchObject({ email: "a@example.com", nextFollowUpAt: NOW });
    expect(plan.data).not.toHaveProperty("city"); // already known, not overwritten
    expect(plan.data).not.toHaveProperty("stageId");
    expect(plan.addCourseIds).toEqual([5]);
  });

  it("keeps an earlier follow-up", () => {
    const earlier = new Date("2026-12-04T04:30:00Z");
    const plan = planReturn({ ...base, nextFollowUpAt: earlier, stage: NEW }, { phone: "+919840012345" }, 1, NOW);
    expect(plan.data).not.toHaveProperty("nextFollowUpAt");
  });

  it("reopens a lost lead at the first stage", () => {
    const plan = planReturn({ ...base, nextFollowUpAt: null, stage: LOST }, { phone: "+919840012345" }, 1, NOW);
    expect(plan.result).toBe("reopened");
    expect(plan.data).toMatchObject({ stageId: 1, lostReason: null, nextFollowUpAt: NOW });
  });

  it("leaves an admitted lead alone", () => {
    const plan = planReturn({ ...base, stage: WON }, { phone: "+919840012345", email: "x@example.com" }, 1, NOW);
    expect(plan.result).toBe("admitted");
    expect(plan.data).toEqual({});
  });
});

describe("round robin", () => {
  const c = (id: number, extra: Partial<{ isActive: boolean; leadsPausedUntil: Date | null }> = {}) => ({ id, isActive: true, leadsPausedUntil: null, ...extra });

  it("goes to the next counsellor after the last one, and wraps around", () => {
    const list = [c(5), c(2), c(9)];
    expect(pickRoundRobin(list, null, NOW)).toBe(2);
    expect(pickRoundRobin(list, 2, NOW)).toBe(5);
    expect(pickRoundRobin(list, 5, NOW)).toBe(9);
    expect(pickRoundRobin(list, 9, NOW)).toBe(2);
  });

  it("skips inactive counsellors and those on leave", () => {
    const list = [c(2), c(5, { isActive: false }), c(9, { leadsPausedUntil: new Date("2026-12-06T00:00:00Z") }), c(11, { leadsPausedUntil: new Date("2026-12-01T00:00:00Z") })];
    expect(pickRoundRobin(list, 2, NOW)).toBe(11);
    expect(pickRoundRobin(list, 11, NOW)).toBe(2);
  });

  it("gives nobody when everyone is away", () => {
    expect(pickRoundRobin([c(2, { isActive: false })], null, NOW)).toBeNull();
    expect(pickRoundRobin([], 3, NOW)).toBeNull();
  });
});

describe("follow-ups", () => {
  it("sorts into overdue, today and upcoming by the academy's calendar day", () => {
    expect(followUpBucket(new Date("2026-12-04T13:00:00Z"), NOW, TZ)).toBe("overdue"); // 6:30 pm yesterday
    expect(followUpBucket(new Date("2026-12-04T19:00:00Z"), NOW, TZ)).toBe("today"); // 00:30 am today in IST
    expect(followUpBucket(new Date("2026-12-05T04:00:00Z"), NOW, TZ)).toBe("today"); // earlier today: late, not overdue
    expect(followUpBucket(new Date("2026-12-05T18:31:00Z"), NOW, TZ)).toBe("upcoming"); // 00:01 am tomorrow
  });

  it("works out the quick picks", () => {
    expect(quickPickAt("later", NOW, TZ).toISOString()).toBe("2026-12-05T07:30:00.000Z");
    expect(quickPickAt("tomorrow", NOW, TZ).toISOString()).toBe("2026-12-06T04:30:00.000Z");
    expect(quickPickAt("3days", NOW, TZ).toISOString()).toBe("2026-12-08T04:30:00.000Z");
    expect(quickPickAt("week", NOW, TZ).toISOString()).toBe("2026-12-12T04:30:00.000Z");
  });

  it("labels times relative to today", () => {
    expect(whenLabel(new Date("2026-12-05T11:00:00Z"), NOW, TZ)).toBe("Today 4:30 pm");
    expect(whenLabel(new Date("2026-12-06T04:30:00Z"), NOW, TZ)).toBe("Tomorrow 10:00 am");
    expect(whenLabel(new Date("2026-12-04T04:30:00Z"), NOW, TZ)).toBe("Yesterday 10:00 am");
    expect(whenLabel(new Date("2026-12-10T04:30:00Z"), NOW, TZ)).toBe("Thu, 10 Dec 10:00 am");
  });

  it("flags stale leads and late first calls, unless switched off", () => {
    expect(isStale(new Date("2026-11-27T05:30:00Z"), 7, NOW)).toBe(true);
    expect(isStale(new Date("2026-11-29T05:30:00Z"), 7, NOW)).toBe(false);
    expect(isStale(new Date("2026-01-01T00:00:00Z"), 0, NOW)).toBe(false);
    const lead = { createdAt: new Date("2026-12-05T04:30:00Z"), firstContactedAt: null };
    expect(isResponseLate(lead, 30, NOW)).toBe(true);
    expect(isResponseLate(lead, 90, NOW)).toBe(false);
    expect(isResponseLate({ ...lead, firstContactedAt: NOW }, 30, NOW)).toBe(false);
    expect(isResponseLate(lead, 0, NOW)).toBe(false);
  });
});

describe("settings and reports", () => {
  it("reads one lost reason per line", () => {
    expect(parseLines("Fees too high\r\n\n  Timing \nFees too high\n")).toEqual(["Fees too high", "Timing"]);
    expect(parseLines(null)).toEqual([]);
  });

  it("works out conversion to one decimal", () => {
    expect(conversionRate(16, 120)).toBe(13.3);
    expect(conversionRate(0, 0)).toBe(0);
    expect(conversionRate(3, 3)).toBe(100);
  });
});
