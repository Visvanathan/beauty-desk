import { describe, expect, it } from "vitest";
import { partDueDate } from "@/modules/admissions/rules";
import { qrCode } from "@/modules/students/codes";
import {
  documentChecklist,
  enrolmentStatusChange,
  idCardValidUntil,
  idProofLast4,
  maskedIdProof,
  missingDocuments,
  phoneEnding,
  qrKindOf,
  signatureBytes,
  sortTimeline,
  statusChangeProblem,
  transferProblem,
  welcomeCheck,
} from "@/modules/students/rules";

const TODAY = "2026-12-05";
const NOW = new Date("2026-12-05T06:00:00Z");

describe("student status", () => {
  it("puts a student on hold only with a future return date and a reason", () => {
    expect(statusChangeProblem({ from: "ACTIVE", to: "ON_HOLD", holdUntil: null, reason: "Wedding", today: TODAY })).toMatch(/return date/);
    expect(statusChangeProblem({ from: "ACTIVE", to: "ON_HOLD", holdUntil: TODAY, reason: "Wedding", today: TODAY })).toMatch(/after today/);
    expect(statusChangeProblem({ from: "ACTIVE", to: "ON_HOLD", holdUntil: "2027-01-10", reason: " ", today: TODAY })).toMatch(/reason/);
    expect(statusChangeProblem({ from: "ACTIVE", to: "ON_HOLD", holdUntil: "2027-01-10", reason: "Wedding", today: TODAY })).toBeNull();
  });

  it("needs a reason to drop, and allows only the moves in the flow", () => {
    expect(statusChangeProblem({ from: "ACTIVE", to: "DROPPED", today: TODAY })).toMatch(/reason/);
    expect(statusChangeProblem({ from: "ACTIVE", to: "DROPPED", reason: "Moved city", today: TODAY })).toBeNull();
    expect(statusChangeProblem({ from: "ON_HOLD", to: "ACTIVE", today: TODAY })).toBeNull();
    expect(statusChangeProblem({ from: "COMPLETED", to: "ALUMNI", today: TODAY })).toBeNull();
    expect(statusChangeProblem({ from: "ACTIVE", to: "ALUMNI", today: TODAY })).toMatch(/can't be moved/);
    expect(statusChangeProblem({ from: "DROPPED", to: "ON_HOLD", reason: "x", holdUntil: "2027-01-01", today: TODAY })).toMatch(/can't be moved/);
    expect(statusChangeProblem({ from: "ACTIVE", to: "ACTIVE", today: TODAY })).toMatch(/already/);
  });

  it("moves the enrolments with the student: hold pauses, drop releases, coming back resumes", () => {
    expect(enrolmentStatusChange("ON_HOLD")).toEqual({ from: ["ACTIVE"], to: "ON_HOLD" });
    expect(enrolmentStatusChange("ACTIVE")).toEqual({ from: ["ON_HOLD"], to: "ACTIVE" });
    expect(enrolmentStatusChange("DROPPED")).toEqual({ from: ["PENDING", "ACTIVE", "ON_HOLD"], to: "DROPPED" });
    expect(enrolmentStatusChange("COMPLETED")).toEqual({ from: ["ACTIVE"], to: "COMPLETED" });
    expect(enrolmentStatusChange("ALUMNI")).toBeNull();
  });
});

describe("batch transfer", () => {
  const enrolment = { courseId: 3, batchId: 10, status: "ACTIVE" };
  const target = { id: 11, courseId: 3, status: "OPEN", capacity: 12, enrolled: 5 };

  it("moves to an open batch of the same course with a free seat", () => {
    expect(transferProblem({ enrolment, target })).toBeNull();
    expect(transferProblem({ enrolment: { ...enrolment, status: "ON_HOLD" }, target })).toBeNull();
    expect(transferProblem({ enrolment: { ...enrolment, batchId: null }, target })).toBeNull();
  });

  it("refuses another course, the same batch, a closed or full batch, or a finished course", () => {
    expect(transferProblem({ enrolment, target: { ...target, courseId: 4 } })).toMatch(/same course/);
    expect(transferProblem({ enrolment, target: { ...target, id: 10 } })).toMatch(/already/);
    expect(transferProblem({ enrolment, target: { ...target, status: "COMPLETED" } })).toMatch(/closed/);
    expect(transferProblem({ enrolment, target: { ...target, enrolled: 12 } })).toMatch(/full/);
    expect(transferProblem({ enrolment: { ...enrolment, status: "DROPPED" }, target })).toMatch(/active, on-hold or waiting/);
    expect(transferProblem({ enrolment, target: null })).toMatch(/Choose/);
  });
});

describe("ID proof", () => {
  it("keeps only the last 4 characters", () => {
    expect(idProofLast4("1234 5678 9012")).toBe("9012");
    expect(idProofLast4("abcde1234f")).toBe("234F");
    expect(idProofLast4("12-3")).toBeNull();
    expect(idProofLast4(null)).toBeNull();
  });

  it("shows Aadhaar the official masked way", () => {
    expect(maskedIdProof("AADHAAR", "9012")).toBe("Aadhaar XXXX XXXX 9012");
    expect(maskedIdProof("PAN", "234F")).toBe("PAN ••••234F");
    expect(maskedIdProof("PAN", null)).toBeNull();
  });
});

describe("documents", () => {
  it("reads the checklist one per line, without blanks or repeats", () => {
    expect(documentChecklist("Photo\n\n  ID proof \nphoto\r\nMarksheet")).toEqual(["Photo", "ID proof", "Marksheet"]);
    expect(documentChecklist("")).toEqual([]);
    expect(documentChecklist(Array.from({ length: 20 }, (_, i) => `Doc ${i}`).join("\n"))).toHaveLength(12);
  });

  it("counts a document as missing until its file arrives", () => {
    const docs = [
      { kind: "Photo", status: "VERIFIED" },
      { kind: "id proof", status: "UPLOADED" },
      { kind: "Marksheet", status: "TO_COLLECT" },
    ];
    expect(missingDocuments(["Photo", "ID proof", "Marksheet", "Address proof"], docs)).toEqual(["Marksheet", "Address proof"]);
  });
});

describe("signature", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 1)]);
  it("accepts a drawn PNG and refuses anything else", () => {
    expect(signatureBytes(`data:image/png;base64,${png.toString("base64")}`)?.length).toBe(408);
    expect(signatureBytes(`data:image/jpeg;base64,${png.toString("base64")}`)).toBeNull();
    expect(signatureBytes(`data:image/png;base64,${Buffer.alloc(400, 1).toString("base64")}`)).toBeNull();
    expect(signatureBytes(`data:image/png;base64,${png.subarray(0, 50).toString("base64")}`)).toBeNull();
    expect(signatureBytes(`data:image/png;base64,${png.toString("base64")}`, 100)).toBeNull();
    expect(signatureBytes("")).toBeNull();
  });
});

describe("QR codes", () => {
  it("makes the same code from the same nonce, different per kind and secret", () => {
    const a = qrCode("W", "nonce-1", "secret");
    expect(a).toMatch(/^W[A-Za-z0-9_-]{22}$/);
    expect(qrCode("W", "nonce-1", "secret")).toBe(a);
    expect(qrCode("I", "nonce-1", "secret").slice(1)).not.toBe(a.slice(1));
    expect(qrCode("W", "nonce-1", "other")).not.toBe(a);
    expect(qrCode("W", "nonce-2", "secret")).not.toBe(a);
  });

  it("needs the secret", () => {
    expect(() => qrCode("W", "n", "")).toThrow(/AUTH_SECRET/);
  });

  it("tells the kind from the first letter", () => {
    expect(qrKindOf(qrCode("W", "x", "s"))).toBe("W");
    expect(qrKindOf(qrCode("I", "x", "s"))).toBe("I");
    expect(qrKindOf("L" + "a".repeat(22))).toBeNull();
    expect(qrKindOf("W" + "a".repeat(10))).toBeNull();
    expect(qrKindOf("W" + "a".repeat(21) + "/")).toBeNull();
  });
});

describe("welcome code", () => {
  const ok = { usedAt: null, revokedAt: null, expiresAt: new Date("2026-12-10T00:00:00Z"), otpTries: 0 };
  it("works once, until it expires, is replaced or has 5 wrong codes", () => {
    expect(welcomeCheck(ok, NOW)).toBe("ok");
    expect(welcomeCheck(null, NOW)).toBe("missing");
    expect(welcomeCheck({ ...ok, revokedAt: NOW }, NOW)).toBe("revoked");
    expect(welcomeCheck({ ...ok, usedAt: NOW }, NOW)).toBe("used");
    expect(welcomeCheck({ ...ok, expiresAt: NOW }, NOW)).toBe("expired");
    expect(welcomeCheck({ ...ok, otpTries: 5 }, NOW)).toBe("locked");
    expect(welcomeCheck({ ...ok, otpTries: 4 }, NOW)).toBe("ok");
  });

  it("asks the student to confirm the last 4 digits of the phone", () => {
    expect(phoneEnding("+919840012345")).toBe("2345");
  });
});

describe("ID card validity", () => {
  it("lasts until the latest course end", () => {
    expect(idCardValidUntil(TODAY, 12, ["2027-03-31", null, "2027-06-30"])).toBe("2027-06-30");
  });
  it("otherwise lasts the set months, landing on a real day", () => {
    expect(idCardValidUntil(TODAY, 12, [null])).toBe("2027-12-05");
    expect(idCardValidUntil("2027-01-31", 1, [])).toBe("2027-02-28");
    expect(idCardValidUntil(TODAY, 12, ["2026-11-30"])).toBe("2027-12-05");
    expect(idCardValidUntil(TODAY, 0, [])).toBe("2027-01-05");
  });
});

describe("fee due dates on the slip", () => {
  it("works out each part's day", () => {
    expect(partDueDate({ due: "ADMISSION", days: 0 }, TODAY, null)).toBe(TODAY);
    expect(partDueDate({ due: "AFTER_ADMISSION", days: 30 }, TODAY, null)).toBe("2027-01-04");
    expect(partDueDate({ due: "AFTER_START", days: 30 }, TODAY, "2027-01-10")).toBe("2027-02-09");
    expect(partDueDate({ due: "AFTER_START", days: 30 }, TODAY, null)).toBeNull();
  });
});

describe("timeline", () => {
  it("shows the newest first and keeps the order of items at the same moment", () => {
    const t = (iso: string, title: string) => ({ at: new Date(iso), kind: "x", title });
    expect(sortTimeline([t("2026-12-01T10:00:00Z", "a"), t("2026-12-03T10:00:00Z", "b"), t("2026-12-01T10:00:00Z", "c")]).map((x) => x.title)).toEqual(["b", "a", "c"]);
  });
});
