import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  MOVES,
  QR_LOGIN,
  consumeProblem,
  effectiveStatus,
  ipAllowed,
  isLoginCode,
  logCode,
  makeMatchNumber,
  matchChoices,
  moveProblem,
  parseIpList,
  scannedExpiry,
  shortName,
  statusAnswer,
  type PhoneSession,
  type QrStatus,
} from "@/modules/qr/login-rules";

const NOW = new Date("2026-12-05T06:00:00Z");
const later = (s: number) => new Date(NOW.getTime() + s * 1000);
const row = (status: QrStatus, over: Partial<{ expiresAt: Date; audience: "STAFF" | "STUDENT" | "CLIENT"; scannedSessionId: number | null }> = {}) => ({
  status,
  expiresAt: later(60),
  audience: "STAFF" as const,
  scannedSessionId: null as number | null,
  ...over,
});
const phone = (over: Partial<PhoneSession> = {}): PhoneSession => ({ id: 7, kind: "STAFF", trusted: true, userId: 3, ...over });
const bytes = (id: number) => createHmac("sha256", "unit-test-secret").update(`qr-match:${id}`).digest();

describe("QR sign-in codes", () => {
  it("accepts only L + 22 base64url characters", () => {
    expect(isLoginCode("L" + "a".repeat(22))).toBe(true);
    expect(isLoginCode("L" + "a_-9Z".repeat(4) + "ab")).toBe(true);
    expect(isLoginCode("W" + "a".repeat(22))).toBe(false);
    expect(isLoginCode("L" + "a".repeat(21))).toBe(false);
    expect(isLoginCode("L" + "a".repeat(21) + "!")).toBe(false);
  });

  it("logs only the first 6 characters", () => {
    expect(logCode("LabcdefghijKLMNOPQRSTUV")).toBe("Labcde…");
  });
});

describe("state machine", () => {
  it("defines one path: PENDING → SCANNED → APPROVED → CONSUMED, or SCANNED → DENIED", () => {
    expect(MOVES.scan).toEqual({ from: "PENDING", to: "SCANNED" });
    expect(MOVES.approve).toEqual({ from: "SCANNED", to: "APPROVED" });
    expect(MOVES.deny).toEqual({ from: "SCANNED", to: "DENIED" });
    expect(MOVES.consume).toEqual({ from: "APPROVED", to: "CONSUMED" });
  });

  it("reads live statuses past their expiry as EXPIRED, finished ones unchanged", () => {
    for (const s of ["PENDING", "SCANNED", "APPROVED"] as const) {
      expect(effectiveStatus({ status: s, expiresAt: later(-1) }, NOW)).toBe("EXPIRED");
      expect(effectiveStatus({ status: s, expiresAt: later(1) }, NOW)).toBe(s);
    }
    expect(effectiveStatus({ status: "CONSUMED", expiresAt: later(-1) }, NOW)).toBe("CONSUMED");
    expect(effectiveStatus({ status: "DENIED", expiresAt: later(-1) }, NOW)).toBe("DENIED");
  });

  it("extends to two minutes from the scan, never shortening", () => {
    expect(scannedExpiry(later(30), NOW)).toEqual(later(QR_LOGIN.scannedSeconds));
    expect(scannedExpiry(later(500), NOW)).toEqual(later(500));
  });
});

describe("scan", () => {
  it("lets a trusted phone of the right kind scan a pending code", () => {
    expect(moveProblem("scan", row("PENDING"), phone(), NOW)).toBeNull();
  });

  it("refuses missing and expired codes", () => {
    expect(moveProblem("scan", null, phone(), NOW)).toBe("expired");
    expect(moveProblem("scan", row("PENDING", { expiresAt: later(-1) }), phone(), NOW)).toBe("expired");
  });

  it("keeps students and staff apart, both ways", () => {
    expect(moveProblem("scan", row("PENDING", { audience: "STAFF" }), phone({ kind: "STUDENT" }), NOW)).toBe("wrong_kind");
    expect(moveProblem("scan", row("PENDING", { audience: "STUDENT" }), phone({ kind: "STAFF" }), NOW)).toBe("wrong_kind");
    expect(moveProblem("scan", row("PENDING", { audience: "CLIENT" }), phone({ kind: "STUDENT" }), NOW)).toBe("wrong_kind");
    expect(moveProblem("scan", row("PENDING", { audience: "CLIENT" }), phone({ kind: "CLIENT" }), NOW)).toBeNull();
  });

  it("refuses untrusted sessions (themselves signed in by QR or at a kiosk)", () => {
    expect(moveProblem("scan", row("PENDING"), phone({ trusted: false }), NOW)).toBe("untrusted");
  });

  it("lets only the first phone win; the same phone may reopen the link", () => {
    expect(moveProblem("scan", row("SCANNED", { scannedSessionId: 7 }), phone(), NOW)).toBeNull();
    expect(moveProblem("scan", row("SCANNED", { scannedSessionId: 8 }), phone(), NOW)).toBe("taken");
    expect(moveProblem("scan", row("APPROVED", { scannedSessionId: 8 }), phone(), NOW)).toBe("taken");
    expect(moveProblem("scan", row("APPROVED", { scannedSessionId: 7 }), phone(), NOW)).toBe("used");
    expect(moveProblem("scan", row("CONSUMED", { scannedSessionId: 7 }), phone(), NOW)).toBe("used");
    expect(moveProblem("scan", row("DENIED", { scannedSessionId: 7 }), phone(), NOW)).toBe("used");
  });
});

describe("approve and deny", () => {
  it("lets the phone that scanned decide", () => {
    expect(moveProblem("approve", row("SCANNED", { scannedSessionId: 7 }), phone(), NOW)).toBeNull();
    expect(moveProblem("deny", row("SCANNED", { scannedSessionId: 7 }), phone(), NOW)).toBeNull();
  });

  it("refuses a different phone, even of the same user", () => {
    expect(moveProblem("approve", row("SCANNED", { scannedSessionId: 9 }), phone(), NOW)).toBe("not_yours");
  });

  it("refuses a double approve, an approve before scan and an approve after expiry", () => {
    expect(moveProblem("approve", row("APPROVED", { scannedSessionId: 7 }), phone(), NOW)).toBe("used");
    expect(moveProblem("approve", row("PENDING"), phone(), NOW)).toBe("expired");
    expect(moveProblem("approve", row("SCANNED", { scannedSessionId: 7, expiresAt: later(-1) }), phone(), NOW)).toBe("expired");
  });

  it("refuses an untrusted session or the wrong kind even after scanning", () => {
    expect(moveProblem("approve", row("SCANNED", { scannedSessionId: 7 }), phone({ trusted: false }), NOW)).toBe("untrusted");
    expect(moveProblem("approve", row("SCANNED", { scannedSessionId: 7, audience: "STUDENT" }), phone(), NOW)).toBe("wrong_kind");
  });
});

describe("consume (the computer collects its session)", () => {
  const approved = { status: "APPROVED" as const, expiresAt: later(60), browserSecretHash: "aaa" };

  it("needs the browser secret the request was made with", () => {
    expect(consumeProblem(approved, "aaa", NOW)).toBeNull();
    expect(consumeProblem(approved, "bbb", NOW)).toBe("not_this_browser");
    expect(consumeProblem(approved, null, NOW)).toBe("not_this_browser");
  });

  it("is refused before approval, twice, after a deny and after expiry", () => {
    expect(consumeProblem({ ...approved, status: "SCANNED" }, "aaa", NOW)).toBe("waiting");
    expect(consumeProblem({ ...approved, status: "PENDING" }, "aaa", NOW)).toBe("waiting");
    expect(consumeProblem({ ...approved, status: "CONSUMED" }, "aaa", NOW)).toBe("used");
    expect(consumeProblem({ ...approved, status: "DENIED" }, "aaa", NOW)).toBe("used");
    expect(consumeProblem({ ...approved, expiresAt: later(-1) }, "aaa", NOW)).toBe("expired");
    expect(consumeProblem(null, "aaa", NOW)).toBe("expired");
  });
});

describe("number match", () => {
  it("makes 2-digit numbers", () => {
    expect(makeMatchNumber(() => 0)).toBe(10);
    expect(makeMatchNumber(() => 0.9999)).toBe(99);
  });

  it("offers three different, well-spread numbers including the right one, the same each time", () => {
    for (let id = 1; id < 300; id++) {
      const n = 10 + (id % 90);
      const choices = matchChoices(n, bytes(id));
      expect(choices).toHaveLength(3);
      expect(new Set(choices).size).toBe(3);
      expect(choices).toContain(n);
      for (const c of choices) expect(c >= 10 && c <= 99).toBe(true);
      expect(matchChoices(n, bytes(id))).toEqual(choices);
    }
  });

  it("doesn't always put the right number in the same place", () => {
    const places = new Set(Array.from({ length: 60 }, (_, id) => matchChoices(50, bytes(id)).indexOf(50)));
    expect(places.size).toBe(3);
  });
});

describe("staff network allow-list", () => {
  it("allows everything when empty", () => {
    expect(ipAllowed("8.8.8.8", [])).toBe(true);
    expect(ipAllowed(null, [])).toBe(true);
  });

  it("matches exact IPs, IPv4-mapped IPv6 and CIDR ranges", () => {
    const list = parseIpList("49.204.10.12, 192.168.1.0/24\n2001:db8::1");
    expect(list).toEqual(["49.204.10.12", "192.168.1.0/24", "2001:db8::1"]);
    expect(ipAllowed("49.204.10.12", list)).toBe(true);
    expect(ipAllowed("::ffff:49.204.10.12", list)).toBe(true);
    expect(ipAllowed("192.168.1.200", list)).toBe(true);
    expect(ipAllowed("192.168.2.1", list)).toBe(false);
    expect(ipAllowed("2001:db8::1", list)).toBe(true);
    expect(ipAllowed(null, list)).toBe(false);
    expect(ipAllowed("10.1.2.3", ["0.0.0.0/0"])).toBe(true);
  });
});

describe("what the computer is told", () => {
  const base = { id: 4, expiresAt: later(60), audience: "STAFF" as const, scannedByName: "Priya S.", matchNumber: 42 };

  it("gives only the status while pending", () => {
    expect(statusAnswer({ ...base, status: "PENDING" }, NOW)).toEqual({ id: 4, status: "PENDING" });
  });

  it("gives the name and, for staff while scanned, the number", () => {
    expect(statusAnswer({ ...base, status: "SCANNED" }, NOW)).toEqual({ id: 4, status: "SCANNED", scannedByName: "Priya S.", matchNumber: 42 });
    expect(statusAnswer({ ...base, status: "APPROVED" }, NOW)).toEqual({ id: 4, status: "APPROVED", scannedByName: "Priya S." });
    expect(statusAnswer({ ...base, audience: "STUDENT", matchNumber: null, status: "SCANNED" }, NOW)).toEqual({ id: 4, status: "SCANNED", scannedByName: "Priya S." });
  });

  it("reports expiry", () => {
    expect(statusAnswer({ ...base, status: "SCANNED", expiresAt: later(-1) }, NOW).status).toBe("EXPIRED");
  });

  it("shortens names", () => {
    expect(shortName("Priya Sharma")).toBe("Priya S.");
    expect(shortName("  anitha  k  raj ")).toBe("anitha R.");
    expect(shortName("Meena")).toBe("Meena");
  });
});
