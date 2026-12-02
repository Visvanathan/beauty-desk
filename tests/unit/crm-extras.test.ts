import { describe, expect, it } from "vitest";
import { applyMapping, checkRow, csvCell, guessMapping, matchByName, parseCsv, splitList, toCsv } from "@/modules/crm/csv";
import { breakdown, formatMinutes, funnel, median, reachedStep, reportRange, trendBuckets } from "@/modules/crm/report-math";
import { courseFromReply, courseMenu, fillVars, firstName, sendsMissedCallMessage, unreachedStreak, visitReminderDue } from "@/modules/crm/automation-rules";
import { stageChangeProblem } from "@/modules/crm/rules";
import { pipelineFromParam } from "@/modules/crm/labels";
import { admissionNumber, batchHasRoom, discountProblem, feeBase, feeSnapshot, financialYear } from "@/modules/admissions/rules";
import { checkCode, cleanCode, hashCode, makeCode, OTP_RULES } from "@/modules/otp/codes";

const TZ = "Asia/Kolkata";
// 2026-12-05 11:00 IST
const NOW = new Date("2026-12-05T05:30:00Z");

// ───────────── CSV import ─────────────

describe("CSV parsing", () => {
  it("reads quoted fields, commas, quotes and newlines inside quotes", () => {
    const rows = parseCsv('Name,Phone,Notes\r\n"Priya, R",98400 12345,"Said ""call after 6""\nand asked about EMI"\r\n\r\nMeena,9840012346,\n');
    expect(rows).toEqual([
      ["Name", "Phone", "Notes"],
      ["Priya, R", "98400 12345", 'Said "call after 6"\nand asked about EMI'],
      ["Meena", "9840012346", ""],
    ]);
  });

  it("reads semicolon files from Excel and ignores the byte-order mark", () => {
    expect(parseCsv("﻿Name;Phone\nUma;9840012345")).toEqual([["Name", "Phone"], ["Uma", "9840012345"]]);
  });

  it("writes cells Excel can't run as formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(toCsv([["a", null, 3]])).toBe("a,,3\r\n");
  });
});

describe("column mapping", () => {
  it("guesses fields from common header names, each field once", () => {
    expect(guessMapping(["Full Name", "Mobile No", "Alternate Number", "E-mail", "Area", "Course Interested", "Lead Source", "Remarks", "Mobile 2"])).toEqual([
      "name", "phone", "altPhone", "email", "city", "course", "source", "note", "",
    ]);
  });

  it("checks rows: a valid phone is needed, the name falls back", () => {
    const row = applyMapping(["", "098400 12345", "x@Y.com"], ["name", "phone", "email"]);
    expect(checkRow(row)).toMatchObject({ ok: true, phone: "+919840012345", name: "Imported lead", email: "x@y.com" });
    expect(checkRow({ name: "A" })).toEqual({ ok: false, error: "No phone number" });
    expect(checkRow({ phone: "12345" })).toMatchObject({ ok: false });
  });

  it("matches courses by name or code, and partly only when one fits", () => {
    const courses = [{ name: "Bridal Makeup", code: "BMK" }, { name: "HD Makeup", code: "HDM" }, { name: "Nail Art", code: "NAIL" }];
    expect(matchByName(courses, "bridal makeup")?.code).toBe("BMK");
    expect(matchByName(courses, "hdm")?.code).toBe("HDM");
    expect(matchByName(courses, "Bridal")?.code).toBe("BMK");
    expect(matchByName(courses, "Makeup")).toBeUndefined(); // two courses fit
    expect(matchByName(courses, "Nai")).toBeUndefined(); // too short to guess
    expect(splitList("a, b; c | a")).toEqual(["a", "b", "c"]);
  });
});

// ───────────── Reports ─────────────

describe("report periods", () => {
  it("works out presets in the academy's time zone", () => {
    const month = reportRange("month", NOW, TZ);
    expect([month.fromIso, month.toIso]).toEqual(["2026-12-01", "2026-12-05"]);
    expect(month.from.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(month.to.toISOString()).toBe("2026-12-05T18:30:00.000Z");
    const last = reportRange("last_month", NOW, TZ);
    expect([last.fromIso, last.toIso]).toEqual(["2026-11-01", "2026-11-30"]);
    expect(reportRange("7d", NOW, TZ).fromIso).toBe("2026-11-29");
  });

  it("swaps a reversed custom range and falls back when dates are missing", () => {
    const r = reportRange("custom", NOW, TZ, { from: "2026-11-20", to: "2026-11-10" });
    expect([r.fromIso, r.toIso, r.preset]).toEqual(["2026-11-10", "2026-11-20", "custom"]);
    expect(reportRange("custom", NOW, TZ, { from: "x" }).preset).toBe("30d");
  });

  it("uses days for a month and weeks for longer periods", () => {
    expect(trendBuckets({ fromIso: "2026-11-01", toIso: "2026-11-30" })).toHaveLength(30);
    expect(trendBuckets({ fromIso: "2026-01-01", toIso: "2026-03-31" })).toHaveLength(13);
  });
});

describe("funnel and conversion maths", () => {
  const stages = [
    { id: 1, name: "New", sortOrder: 10, isWon: false, isLost: false },
    { id: 2, name: "Contacted", sortOrder: 20, isWon: false, isLost: false },
    { id: 3, name: "Visited", sortOrder: 30, isWon: false, isLost: false },
    { id: 7, name: "Admitted", sortOrder: 70, isWon: true, isLost: false },
    { id: 8, name: "Lost", sortOrder: 80, isWon: false, isLost: true },
  ];

  it("counts how far each lead got; lost leads as far as the stage they left", () => {
    expect(reachedStep(stages, { stageId: 1 })).toBe(0);
    expect(reachedStep(stages, { stageId: 3 })).toBe(2);
    expect(reachedStep(stages, { stageId: 7 })).toBe(3);
    expect(reachedStep(stages, { stageId: 8, lostFromStageId: 2 })).toBe(1);
    expect(reachedStep(stages, { stageId: 8 })).toBe(0);
  });

  it("gives each stage the leads that reached at least that far", () => {
    const steps = [0, 1, 1, 2, 3]; // 5 leads, one admitted
    expect(funnel(stages, steps).map((f) => [f.name, f.reached, f.percent])).toEqual([
      ["New", 5, 100],
      ["Contacted", 4, 80],
      ["Visited", 2, 40],
      ["Admitted", 1, 20],
    ]);
  });

  it("groups leads with won, lost and rate; a lead with two courses counts under both", () => {
    const leads = [
      { src: "Instagram", courses: ["A"], o: "won" as const },
      { src: "Instagram", courses: ["A", "B"], o: "lost" as const },
      { src: "Website", courses: ["B"], o: "open" as const },
    ];
    expect(breakdown(leads, (l) => [{ key: l.src, label: l.src }], (l) => l.o)[0]).toEqual({ key: "Instagram", label: "Instagram", leads: 2, won: 1, lost: 1, rate: 50 });
    expect(breakdown(leads, (l) => l.courses.map((c) => ({ key: c, label: c })), (l) => l.o).map((r) => [r.key, r.leads])).toEqual([["A", 2], ["B", 2]]);
  });

  it("finds the median response time and writes durations simply", () => {
    expect(median([])).toBe(0);
    expect(median([30, 10, 20])).toBe(20);
    expect(median([10, 20, 30, 40])).toBe(25);
    expect([formatMinutes(45), formatMinutes(200), formatMinutes(3000)]).toEqual(["45 min", "3 h 20 min", "2 d 2 h"]);
  });
});

// ───────────── Automations ─────────────

describe("missed-call message", () => {
  it("counts missed calls in a row, newest first, until someone answered", () => {
    expect(unreachedStreak([{ outcome: "NO_ANSWER" }, { outcome: "BUSY" }, { outcome: "SWITCHED_OFF" }, { outcome: "CONNECTED" }, { outcome: "NO_ANSWER" }])).toBe(3);
    expect(unreachedStreak([{ outcome: "WRONG_NUMBER" }, { outcome: "NO_ANSWER" }])).toBe(0);
  });

  it("goes once per run: exactly when the run reaches the limit", () => {
    expect(sendsMissedCallMessage(2, 3)).toBe(false);
    expect(sendsMissedCallMessage(3, 3)).toBe(true);
    expect(sendsMissedCallMessage(4, 3)).toBe(false);
    expect(sendsMissedCallMessage(3, 0)).toBe(false);
  });
});

describe("visit reminders", () => {
  const tomorrow4pm = new Date("2026-12-06T10:30:00Z"); // 16:00 IST on the 6th
  it("go the day before, from the set hour", () => {
    expect(visitReminderDue(tomorrow4pm, NOW, TZ, 9)).toBe(true);
    expect(visitReminderDue(tomorrow4pm, new Date("2026-12-05T02:00:00Z"), TZ, 9)).toBe(false); // 7:30 am
    expect(visitReminderDue(new Date("2026-12-05T10:30:00Z"), NOW, TZ, 9)).toBe(false); // today
    expect(visitReminderDue(new Date("2026-12-07T10:30:00Z"), NOW, TZ, 9)).toBe(false); // in two days
  });
});

describe("WhatsApp course menu", () => {
  it("fits WhatsApp's limits: 10 rows, short titles, the last row 'Something else' when there are more", () => {
    const courses = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `Professional Makeup Artist Diploma ${i + 1}`, summary: null }));
    const menu = courseMenu(courses, "Hi!", "Demo Academy");
    const rows = menu.action.sections[0].rows;
    expect(rows).toHaveLength(10);
    expect(rows.every((r) => r.title.length <= 24)).toBe(true);
    expect(rows[9]).toMatchObject({ id: "course:other", title: "Something else" });
    expect(courseMenu([], "Hi", "A").action.sections[0].rows).toHaveLength(1);
  });

  it("reads the course back from the reply", () => {
    expect(courseFromReply("course:12")).toBe(12);
    expect(courseFromReply("course:other")).toBeNull();
    expect(courseFromReply(null)).toBeNull();
  });

  it("fills saved texts", () => {
    expect(fillVars("Hi {name}, welcome to {academy}. {unknown}", { name: "Priya", academy: "Demo" })).toBe("Hi Priya, welcome to Demo. {unknown}");
    expect(firstName("  Priya  Raj ")).toBe("Priya");
    expect(firstName(null)).toBe("there");
  });
});

// ───────────── Bridal pipeline ─────────────

describe("bridal pipeline", () => {
  const DONE = { id: 20, name: "Done", isWon: true, isLost: false, asksVisit: false };
  const TRIAL = { id: 18, name: "Trial booked", isWon: false, isLost: false, asksVisit: true };
  it("lets Done be set by hand, while Admitted still needs an admission", () => {
    expect(stageChangeProblem({ to: DONE, wonByHand: true })).toBeNull();
    expect(stageChangeProblem({ to: DONE })).toMatch(/admission/);
    expect(stageChangeProblem({ from: DONE, to: TRIAL, wonByHand: true, visitAt: NOW, nextFollowUpAt: NOW })).toBeNull();
    expect(stageChangeProblem({ to: TRIAL, wonByHand: true, nextFollowUpAt: NOW })).toMatch(/visit date/);
  });

  it("reads the pipeline from the address", () => {
    expect(pipelineFromParam("bridal")).toBe("PARLOUR");
    expect(pipelineFromParam(undefined)).toBe("ACADEMY");
    expect(pipelineFromParam("anything")).toBe("ACADEMY");
  });
});

// ───────────── Admissions ─────────────

describe("admission numbers", () => {
  it("follow the Indian financial year (April to March)", () => {
    expect(financialYear("2026-12-01")).toBe("26");
    expect(financialYear("2027-03-31")).toBe("26");
    expect(financialYear("2027-04-01")).toBe("27");
  });

  it("are the branch code, the year and a four-digit number", () => {
    expect(admissionNumber("main", "26", 42)).toBe("MAIN-260042");
    expect(admissionNumber("CHN", "27", 12345)).toBe("CHN-2712345");
  });
});

describe("fees at admission", () => {
  const course = { fee: "25000", kitFee: "5000", registrationFee: "1000", gstRate: 0, gstInclusive: true };
  const plan = {
    name: "3 instalments",
    kind: "INSTALMENTS",
    fullPaymentDiscount: 0,
    parts: [
      { label: "At admission", percent: 40, due: "ADMISSION" as const, days: 0 },
      { label: "2nd", percent: 30, due: "AFTER_START" as const, days: 30 },
      { label: "3rd", percent: 30, due: "AFTER_START" as const, days: 60 },
    ],
  };

  it("adds the kit only when it is included", () => {
    expect(feeBase({ course, plan, kitMode: "INCLUDED" })).toBe(31000);
    expect(feeBase({ course, plan, kitMode: "OWN" })).toBe(26000);
  });

  it("freezes the total and splits it over the plan's parts", () => {
    const f = feeSnapshot({ course, plan, kitMode: "INCLUDED", discount: 1000, discountReason: "Festival offer" });
    expect(f.total).toBe(30000);
    expect(f.parts.map((p) => p.amount)).toEqual([12000, 9000, 9000]);
    expect(f.discountReason).toBe("Festival offer");
  });

  it("adds GST on top when the price excludes it", () => {
    const f = feeSnapshot({ course: { ...course, gstRate: 18, gstInclusive: false }, plan: null, kitMode: "OWN", discount: 0 });
    expect([f.taxable, f.gst, f.total, f.parts.length]).toEqual([26000, 4680, 30680, 1]);
  });

  it("limits discounts by role, and always asks for a reason", () => {
    expect(discountProblem(0, 30000, 10, null)).toBeNull();
    expect(discountProblem(3000, 30000, 10, "")).toMatch(/reason/);
    expect(discountProblem(3000, 30000, 10, "Referral")).toBeNull();
    expect(discountProblem(3001, 30000, 10, "Referral")).toMatch(/up to 10%/);
    expect(discountProblem(9000, 30000, 10, "Owner's friend", true)).toBeNull();
    expect(discountProblem(40000, 30000, 100, "x", true)).toMatch(/more than the fee/);
  });

  it("knows when a batch is full", () => {
    expect(batchHasRoom(12, 11)).toBe(true);
    expect(batchHasRoom(12, 12)).toBe(false);
  });
});

// ───────────── One-time codes ─────────────

describe("one-time codes", () => {
  const phone = "+919840012345";
  const row = (over: Partial<{ codeHash: string; tries: number; expiresAt: Date; usedAt: Date | null }> = {}) => ({
    codeHash: hashCode(phone, "enquiry", "123456"),
    tries: 0,
    expiresAt: new Date(NOW.getTime() + 60_000),
    usedAt: null,
    ...over,
  });

  it("are six digits", () => {
    for (let i = 0; i < 20; i++) expect(makeCode()).toMatch(/^\d{6}$/);
    expect(cleanCode("123 456")).toBe("123456");
    expect(cleanCode("12345")).toBeNull();
  });

  it("are tied to the phone and the purpose", () => {
    expect(hashCode(phone, "enquiry", "123456")).not.toBe(hashCode("+919840012346", "enquiry", "123456"));
    expect(hashCode(phone, "enquiry", "123456")).not.toBe(hashCode(phone, "login", "123456"));
  });

  it("work once, until they expire or are guessed too often", () => {
    const right = hashCode(phone, "enquiry", "123456");
    expect(checkCode(row(), right, NOW)).toBe("ok");
    expect(checkCode(row(), hashCode(phone, "enquiry", "654321"), NOW)).toBe("wrong");
    expect(checkCode(row({ usedAt: NOW }), right, NOW)).toBe("used");
    expect(checkCode(row({ expiresAt: NOW }), right, NOW)).toBe("expired");
    expect(checkCode(row({ tries: OTP_RULES.maxTries }), right, NOW)).toBe("locked");
    expect(checkCode(null, right, NOW)).toBe("missing");
  });
});
