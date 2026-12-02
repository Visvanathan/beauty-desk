import { describe, expect, it } from "vitest";
import { certificateCode, isCertificateCode } from "@/modules/certificates/codes";
import {
  assessmentStatus,
  certificateNumber,
  cleanFields,
  eligibility,
  gradeFor,
  issueProblem,
  marksProblem,
  parseGradeBands,
  parseRules,
  rubricMax,
  rubricTotal,
  type AssessmentStatus,
} from "@/modules/certificates/rules";

const passed: AssessmentStatus = { done: 2, total: 2, failed: [], pending: [], percent: 82, passed: true };
const base = { rules: parseRules(null), mode: "OFFLINE" as const, enrolmentStatus: "ACTIVE", attendancePercent: 90, assessments: passed, feeBalance: 0, lessonsPercent: null };

describe("certificate rules", () => {
  it("fills defaults and clamps", () => {
    expect(parseRules(null)).toEqual({ minAttendance: 75, assessmentsPassed: true, feesPaid: true, lessonsCompleted: true });
    expect(parseRules({ minAttendance: 150, feesPaid: false })).toMatchObject({ minAttendance: 100, feesPaid: false });
  });
});

describe("grades", () => {
  const bands = parseGradeBands("A+ 90\nPass 50\nA 75\nB 60\nnonsense");
  it("reads and sorts bands, skipping bad lines", () => {
    expect(bands.map((b) => b.name)).toEqual(["A+", "A", "B", "Pass"]);
  });
  it("picks the band", () => {
    expect(gradeFor(90, bands)).toBe("A+");
    expect(gradeFor(74.9, bands)).toBe("B");
    expect(gradeFor(50, bands)).toBe("Pass");
    expect(gradeFor(49.9, bands)).toBeNull();
    expect(gradeFor(null, bands)).toBeNull();
  });
});

describe("assessment scoring", () => {
  const plans = [
    { id: 1, name: "Theory", maxMarks: 50, passMarks: 20, weight: 1 },
    { id: 2, name: "Practical", maxMarks: 100, passMarks: 50, weight: 3 },
  ];
  it("weights each assessment's %", () => {
    // theory 40/50 = 80% × 1, practical 70/100 = 70% × 3 → (80 + 210) / 4 = 72.5
    const a = assessmentStatus(plans, [{ planId: 1, marks: 40 }, { planId: 2, marks: 70 }]);
    expect(a).toMatchObject({ percent: 72.5, passed: true, done: 2, failed: [], pending: [] });
  });
  it("absent fails and counts as 0; missing is pending", () => {
    const a = assessmentStatus(plans, [{ planId: 1, marks: null }]);
    expect(a.failed).toEqual(["Theory"]);
    expect(a.pending).toEqual(["Practical"]);
    expect(a.percent).toBe(0);
    expect(a.passed).toBe(false);
  });
  it("below the pass mark fails", () => {
    expect(assessmentStatus(plans, [{ planId: 1, marks: 19 }, { planId: 2, marks: 90 }]).failed).toEqual(["Theory"]);
  });
  it("no assessments counts as passed with no %", () => {
    expect(assessmentStatus([], [])).toMatchObject({ passed: true, percent: null, total: 0 });
  });
  it("weight 0 is left out of the %", () => {
    const a = assessmentStatus([{ ...plans[0], weight: 0 }, plans[1]], [{ planId: 1, marks: 10 }, { planId: 2, marks: 60 }]);
    expect(a.percent).toBe(60);
  });
  it("rubric totals and shares", () => {
    expect(rubricMax(100, 6)).toBe(16.67);
    expect(rubricTotal({ Base: 8, Blending: 7.5, Junk: 99 }, ["Base", "Blending", "Finish"])).toBe(15.5);
  });
  it("checks typed marks", () => {
    expect(marksProblem(null, 50)).toBeNull();
    expect(marksProblem(-1, 50)).toMatch(/negative/);
    expect(marksProblem(51, 50)).toBe("At most 50");
    expect(marksProblem(50, 50)).toBeNull();
  });
});

describe("eligibility", () => {
  it("passes when every rule is met", () => {
    const r = eligibility(base);
    expect(r.eligible).toBe(true);
    expect(r.checks.map((c) => c.key)).toEqual(["status", "attendance", "assessments", "fees"]);
  });
  it("attendance below the minimum, or none yet", () => {
    expect(eligibility({ ...base, attendancePercent: 74.9 }).eligible).toBe(false);
    expect(eligibility({ ...base, attendancePercent: null }).checks.find((c) => c.key === "attendance")?.detail).toBe("No classes marked yet");
  });
  it("fees due", () => {
    const r = eligibility({ ...base, feeBalance: 1500 });
    expect(r.eligible).toBe(false);
    expect(r.checks.find((c) => c.key === "fees")?.detail).toContain("1,500");
  });
  it("failed assessments name them", () => {
    const r = eligibility({ ...base, assessments: { ...passed, passed: false, failed: ["Final look"], pending: ["Theory"] } });
    expect(r.checks.find((c) => c.key === "assessments")?.detail).toBe("Not passed: Final look · No marks yet: Theory");
  });
  it("rules switched off are left out", () => {
    const r = eligibility({ ...base, rules: { minAttendance: 0, assessmentsPassed: false, feesPaid: false, lessonsCompleted: false }, attendancePercent: 10, feeBalance: 999 });
    expect(r.eligible).toBe(true);
    expect(r.checks.map((c) => c.key)).toEqual(["status"]);
  });
  it("dropped enrolments are not eligible", () => {
    expect(eligibility({ ...base, enrolmentStatus: "DROPPED" }).eligible).toBe(false);
  });
  it("online lessons only for online / hybrid with content", () => {
    expect(eligibility({ ...base, mode: "HYBRID", lessonsPercent: 80 }).eligible).toBe(false);
    expect(eligibility({ ...base, mode: "OFFLINE", lessonsPercent: 80 }).eligible).toBe(true);
    expect(eligibility({ ...base, mode: "ONLINE", lessonsPercent: null }).eligible).toBe(true);
  });
});

describe("issue and override", () => {
  it("eligible students can be issued", () => {
    expect(issueProblem({ eligible: true, canOverride: false, reason: null, hasActive: false })).toBeNull();
  });
  it("not eligible needs the override and a reason", () => {
    expect(issueProblem({ eligible: false, canOverride: false, reason: "Paid in cash today", hasActive: false })).toMatch(/Owner or Manager/);
    expect(issueProblem({ eligible: false, canOverride: true, reason: "ok", hasActive: false })).toMatch(/Write why/);
    expect(issueProblem({ eligible: false, canOverride: true, reason: "Fees settled offline", hasActive: false })).toBeNull();
  });
  it("one live certificate per enrolment", () => {
    expect(issueProblem({ eligible: true, canOverride: true, reason: null, hasActive: true })).toMatch(/already/);
  });
});

describe("numbers and codes", () => {
  it("formats the number", () => {
    expect(certificateNumber("main", "bmk", "26-27", 12)).toBe("MAIN/BMK/26-27/00012");
  });
  it("makes stable verify codes", () => {
    const code = certificateCode("abc", "secret");
    expect(isCertificateCode(code)).toBe(true);
    expect(certificateCode("abc", "secret")).toBe(code);
    expect(certificateCode("abd", "secret")).not.toBe(code);
    expect(isCertificateCode("R" + code.slice(1))).toBe(false);
  });
});

describe("template fields", () => {
  it("drops unknown and duplicate keys and clamps numbers", () => {
    const f = cleanFields([{ key: "student_name", x: 150, y: -3, size: 99, color: "red" }, { key: "student_name" }, { key: "hack" }, "x"]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ key: "student_name", x: 100, y: 0, size: 12, color: "#1f2937", align: "center", font: "serif" });
  });
});
