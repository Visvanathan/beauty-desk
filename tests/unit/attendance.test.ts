import { describe, expect, it } from "vitest";
import {
  absentStreak,
  arrivalStatus,
  attendanceSummary,
  changeProblem,
  checkInStep,
  closeDue,
  closingMarks,
  distanceMetres,
  inClassWindow,
  lateMinutes,
  leaveCovers,
  leaveProblem,
  registerState,
  scanProblem,
  type RegisterConfig,
  type ScanInput,
} from "@/modules/attendance/rules";

const at = (time: string) => new Date(`2026-12-05T${time}:00.000Z`);
const session = {
  status: "SCHEDULED",
  startAt: at("10:00"),
  endAt: at("11:00"),
  registerOpenedAt: null,
  registerClosedAt: null,
};
const cfg: RegisterConfig = { autoOpen: false, openBeforeMinutes: 15, autoCloseMinutes: 30 };
const autoCfg: RegisterConfig = { ...cfg, autoOpen: true };

describe("register state", () => {
  it("reports cancelled and closed before anything else", () => {
    expect(registerState({ ...session, status: "CANCELLED" }, cfg, at("10:10"))).toBe("cancelled");
    expect(registerState({ ...session, registerClosedAt: at("10:30") }, cfg, at("10:10"))).toBe("closed");
  });

  it("is open once the trainer starts it", () => {
    expect(registerState({ ...session, registerOpenedAt: at("09:00") }, cfg, at("10:10"))).toBe("open");
  });

  it("only opens by itself inside the auto-open window", () => {
    expect(registerState(session, cfg, at("10:10"))).toBe("not_open");
    expect(registerState(session, autoCfg, at("09:44"))).toBe("not_open");
    expect(registerState(session, autoCfg, at("09:45"))).toBe("open");
    expect(registerState(session, autoCfg, at("11:30"))).toBe("open");
    expect(registerState(session, autoCfg, at("11:31"))).toBe("not_open");
  });
});

describe("closing due registers", () => {
  it("only closes a register that was opened or auto-opened", () => {
    expect(closeDue(session, cfg, at("12:00"))).toBe(false);
    expect(closeDue({ ...session, status: "CANCELLED" }, autoCfg, at("12:00"))).toBe(false);
    expect(closeDue({ ...session, registerClosedAt: at("11:05") }, autoCfg, at("12:00"))).toBe(false);
  });

  it("waits for the auto-close gap after the end", () => {
    const opened = { ...session, registerOpenedAt: at("10:00") };
    expect(closeDue(opened, cfg, at("11:29"))).toBe(false);
    expect(closeDue(opened, cfg, at("11:30"))).toBe(true);
  });
});

describe("class window and arrival", () => {
  it("accepts scans from just before the start until the end", () => {
    expect(inClassWindow(session, 15, at("09:44"))).toBe(false);
    expect(inClassWindow(session, 15, at("09:45"))).toBe(true);
    expect(inClassWindow(session, 15, at("11:00"))).toBe(true);
    expect(inClassWindow(session, 15, at("11:01"))).toBe(false);
  });

  it("is late only after the grace minutes", () => {
    expect(arrivalStatus(at("10:10"), session.startAt, 10)).toBe("PRESENT");
    expect(arrivalStatus(at("10:11"), session.startAt, 10)).toBe("LATE");
    expect(arrivalStatus(at("09:55"), session.startAt, 0)).toBe("PRESENT");
  });
});

describe("closing marks", () => {
  it("marks everyone unmarked absent, or on leave when leave covers the day", () => {
    expect(closingMarks([1, 2, 3, 4], new Set([2]), new Set([3]))).toEqual([
      { enrolmentId: 1, status: "ABSENT" },
      { enrolmentId: 3, status: "LEAVE" },
      { enrolmentId: 4, status: "ABSENT" },
    ]);
  });

  it("does nothing when everyone has a mark", () => {
    expect(closingMarks([1], new Set([1]), new Set())).toEqual([]);
  });
});

describe("changing a mark", () => {
  it("is free while the register is not closed", () => {
    expect(changeProblem({ state: "open", canOverride: false, reason: null })).toBeNull();
    expect(changeProblem({ state: "not_open", canOverride: false, reason: null })).toBeNull();
  });

  it("refuses a cancelled class", () => {
    expect(changeProblem({ state: "cancelled", canOverride: true, reason: "fix" })).toMatch(/cancelled/i);
  });

  it("needs the override and a reason once closed", () => {
    expect(changeProblem({ state: "closed", canOverride: false, reason: "fix" })).toMatch(/closed/i);
    expect(changeProblem({ state: "closed", canOverride: true, reason: null })).toMatch(/reason/i);
    expect(changeProblem({ state: "closed", canOverride: true, reason: "  " })).toMatch(/reason/i);
    expect(changeProblem({ state: "closed", canOverride: true, reason: "Doctor's note" })).toBeNull();
  });
});

describe("scan checks", () => {
  const base: ScanInput = {
    state: "open",
    enrolled: true,
    alreadyMarked: false,
    deviceUsed: false,
    location: null,
  };

  it("passes a clean scan", () => {
    expect(scanProblem(base)).toBeNull();
  });

  it("checks the register before the student", () => {
    expect(scanProblem({ ...base, state: "cancelled", enrolled: false })).toBe("cancelled");
    expect(scanProblem({ ...base, state: "closed", enrolled: false })).toBe("closed");
    expect(scanProblem({ ...base, state: "not_open", enrolled: false })).toBe("not_open");
  });

  it("checks belonging, duplicates and the phone", () => {
    expect(scanProblem({ ...base, enrolled: false })).toBe("not_in_batch");
    expect(scanProblem({ ...base, alreadyMarked: true })).toBe("already");
    expect(scanProblem({ ...base, deviceUsed: true })).toBe("device_used");
  });

  it("asks for location and rejects a scan from too far away", () => {
    const location = { required: true as const, distance: null, radius: 100 };
    expect(scanProblem({ ...base, location })).toBe("need_location");
    expect(scanProblem({ ...base, location: { ...location, distance: 120 } })).toBe("too_far");
    expect(scanProblem({ ...base, location: { ...location, distance: 40 } })).toBeNull();
  });
});

describe("distance", () => {
  it("measures straight-line metres on the earth", () => {
    // 0.001° of latitude is about 111 m anywhere
    expect(distanceMetres({ lat: 0, lng: 0 }, { lat: 0.001, lng: 0 })).toBe(111);
    expect(distanceMetres({ lat: 13.0827, lng: 80.2707 }, { lat: 13.0827, lng: 80.2707 })).toBe(0);
  });
});

describe("attendance summary", () => {
  const row = (status: "PRESENT" | "LATE" | "ABSENT" | "LEAVE" | "EXCUSED", sessionStatus = "DONE", sessionDate = "2026-12-01") => ({ status, sessionStatus, sessionDate });

  it("counts present and late over the classes held", () => {
    const s = attendanceSummary([row("PRESENT"), row("LATE"), row("ABSENT")], { leaveExcused: false });
    expect(s).toMatchObject({ present: 1, late: 1, absent: 1, counted: 3, percent: 66.7 });
  });

  it("counts leave as absent unless the academy excuses it", () => {
    expect(attendanceSummary([row("PRESENT"), row("LEAVE")], { leaveExcused: false })).toMatchObject({ counted: 2, percent: 50 });
    expect(attendanceSummary([row("PRESENT"), row("LEAVE")], { leaveExcused: true })).toMatchObject({ counted: 1, percent: 100 });
  });

  it("ignores cancelled classes and marks from before the student joined", () => {
    const s = attendanceSummary([row("PRESENT", "CANCELLED"), row("ABSENT", "DONE", "2026-01-01"), row("PRESENT", "DONE", "2026-12-01")], { leaveExcused: false, joinedOn: "2026-06-01" });
    expect(s).toMatchObject({ present: 1, absent: 0, counted: 1, percent: 100 });
  });

  it("has no percentage before a class counts", () => {
    expect(attendanceSummary([], { leaveExcused: false }).percent).toBeNull();
  });
});

describe("absence run", () => {
  it("counts absent marks in a row, skipping leave and excused", () => {
    expect(absentStreak(["ABSENT", "ABSENT", "LEAVE", "ABSENT", "PRESENT"])).toBe(3);
    expect(absentStreak(["ABSENT", "EXCUSED", "LATE"])).toBe(1);
    expect(absentStreak(["PRESENT", "ABSENT"])).toBe(0);
  });
});

describe("leave requests", () => {
  const today = "2026-12-10";

  it("accepts a sensible request", () => {
    expect(leaveProblem({ from: "2026-12-10", to: "2026-12-12", today, reason: "Fever" })).toBeNull();
    expect(leaveProblem({ from: "2026-12-03", to: "2026-12-03", today, reason: "Check-up" })).toBeNull();
  });

  it("checks the dates", () => {
    expect(leaveProblem({ from: "2026-12-10", to: "2026-12-09", today, reason: "Fever" })).toMatch(/before/i);
    expect(leaveProblem({ from: "2026-12-10", to: "2026-12-10", today, reason: "" })).toMatch(/reason/i);
  });

  it("limits the length and how far back leave can start", () => {
    expect(leaveProblem({ from: "2026-12-10", to: "2027-02-10", today, reason: "Recovery" })).toMatch(/60 days/i);
    expect(leaveProblem({ from: "2026-12-02", to: "2026-12-03", today, reason: "Fever" })).toMatch(/7 days/i);
  });

  it("only approved leave covers a class", () => {
    expect(leaveCovers({ from: "2026-12-10", to: "2026-12-12", enrolmentId: null, status: "APPROVED" }, "2026-12-11", 7)).toBe(true);
    expect(leaveCovers({ from: "2026-12-10", to: "2026-12-12", enrolmentId: 7, status: "APPROVED" }, "2026-12-11", 8)).toBe(false);
    expect(leaveCovers({ from: "2026-12-10", to: "2026-12-12", enrolmentId: null, status: "PENDING" }, "2026-12-11", 7)).toBe(false);
    expect(leaveCovers({ from: "2026-12-10", to: "2026-12-12", enrolmentId: null, status: "APPROVED" }, "2026-12-13", 7)).toBe(false);
  });
});

describe("staff check-in", () => {
  it("checks in, then out after five minutes, then just shows the day", () => {
    const now = at("10:00");
    expect(checkInStep(null, now)).toBe("in");
    expect(checkInStep({ checkInAt: at("09:58"), checkOutAt: null }, now)).toBe("too_soon");
    expect(checkInStep({ checkInAt: at("09:50"), checkOutAt: null }, now)).toBe("out");
    expect(checkInStep({ checkInAt: at("09:00"), checkOutAt: at("17:00") }, now)).toBe("done");
  });

  it("counts minutes late against the shift, after the grace", () => {
    expect(lateMinutes("10:15", "10:00", 10)).toBe(15);
    expect(lateMinutes("10:10", "10:00", 10)).toBe(0);
    expect(lateMinutes("09:50", "10:00", 0)).toBe(0);
    expect(lateMinutes("bad", "10:00", 0)).toBe(0);
  });
});
