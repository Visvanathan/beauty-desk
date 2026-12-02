/**
 * Student rules (docs/modules/01-academy-management.md § 4, § 6 and docs/QR-LOGIN.md § 5, § 10).
 * Plain functions, unit tested. No database here.
 */
// ───────────── Status ─────────────

export type StudentStatusKey = "ACTIVE" | "ON_HOLD" | "COMPLETED" | "DROPPED" | "ALUMNI";

/** Where a student can go from each status. ALUMNI = completed and certificate issued. */
export const STATUS_MOVES: Record<StudentStatusKey, StudentStatusKey[]> = {
  ACTIVE: ["ON_HOLD", "COMPLETED", "DROPPED"],
  ON_HOLD: ["ACTIVE", "DROPPED"],
  COMPLETED: ["ALUMNI", "ACTIVE"],
  DROPPED: ["ACTIVE"],
  ALUMNI: ["ACTIVE"],
};

export const STATUS_ACTION_LABELS: Record<StudentStatusKey, string> = {
  ACTIVE: "Make active again",
  ON_HOLD: "Put on hold",
  COMPLETED: "Mark completed",
  DROPPED: "Mark dropped",
  ALUMNI: "Mark alumni",
};

/** Why this status change can't be made, or null. On hold needs a return date after today; dropping needs a reason. */
export function statusChangeProblem(input: { from: StudentStatusKey; to: StudentStatusKey; reason?: string | null; holdUntil?: string | null; today: string }): string | null {
  if (input.from === input.to) return "The student already has this status.";
  if (!STATUS_MOVES[input.from].includes(input.to)) return `A student who is ${input.from.toLowerCase().replace("_", " ")} can't be moved to ${input.to.toLowerCase().replace("_", " ")}.`;
  if (input.to === "ON_HOLD") {
    if (!input.holdUntil) return "Give the return date.";
    if (input.holdUntil <= input.today) return "The return date must be after today.";
  }
  if ((input.to === "DROPPED" || input.to === "ON_HOLD") && !input.reason?.trim()) return "Give a reason.";
  return null;
}

type EnrolmentKey = "PENDING" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "DROPPED" | "TRANSFERRED";

/**
 * What happens to the student's enrolments when the overall status changes: which enrolment
 * statuses move, and to what. Dropping releases the seat; holding pauses it; coming back resumes it.
 */
export function enrolmentStatusChange(to: StudentStatusKey): { from: EnrolmentKey[]; to: EnrolmentKey } | null {
  switch (to) {
    case "ON_HOLD":
      return { from: ["ACTIVE"], to: "ON_HOLD" };
    case "ACTIVE":
      return { from: ["ON_HOLD"], to: "ACTIVE" };
    case "DROPPED":
      return { from: ["PENDING", "ACTIVE", "ON_HOLD"], to: "DROPPED" };
    case "COMPLETED":
      return { from: ["ACTIVE"], to: "COMPLETED" };
    default:
      return null;
  }
}

/** Statuses that can't use the portal or the welcome QR. */
export const isBlockedStatus = (status: string) => status === "DROPPED" || status === "ON_HOLD";

// ───────────── Batch transfer ─────────────

/** Why this enrolment can't move to that batch, or null. Same course, open batch, a free seat. */
export function transferProblem(input: {
  enrolment: { courseId: number; batchId: number | null; status: string };
  target: { id: number; courseId: number; status: string; capacity: number; enrolled: number } | null;
}): string | null {
  const { enrolment: e, target: t } = input;
  if (e.status !== "ACTIVE" && e.status !== "ON_HOLD" && e.status !== "PENDING") return "Only an active, on-hold or waiting course can change batch.";
  if (!t) return "Choose the new batch.";
  if (t.id === e.batchId) return "The student is already in this batch.";
  if (t.courseId !== e.courseId) return "A transfer is to another batch of the same course. Use a new admission for a different course.";
  if (t.status === "COMPLETED" || t.status === "CANCELLED") return "That batch is closed.";
  if (t.enrolled >= t.capacity) return `That batch is full (${t.capacity} seats).`;
  return null;
}

// ───────────── ID proof ─────────────

export const ID_PROOF_TYPES = {
  AADHAAR: "Aadhaar",
  PAN: "PAN",
  VOTER_ID: "Voter ID",
  PASSPORT: "Passport",
  DRIVING_LICENCE: "Driving licence",
} as const;
export type IdProofType = keyof typeof ID_PROOF_TYPES;

/** The only part of an ID number that is kept: its last 4 letters or digits. Null when there's not enough. */
export function idProofLast4(number: string | null | undefined): string | null {
  const clean = String(number ?? "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  return clean.length >= 4 ? clean.slice(-4) : null;
}

/** "Aadhaar XXXX XXXX 1234", "PAN ••••••123X". */
export function maskedIdProof(type: string | null | undefined, last4: string | null | undefined): string | null {
  if (!type || !last4) return null;
  const label = ID_PROOF_TYPES[type as IdProofType] ?? type;
  return type === "AADHAAR" ? `${label} XXXX XXXX ${last4}` : `${label} ••••${last4}`;
}

// ───────────── Documents ─────────────

/** The document checklist from Settings: one per line, no blanks or repeats, at most 12. */
export function documentChecklist(text: string | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const kind = line.trim().slice(0, 80);
    if (!kind || seen.has(kind.toLowerCase())) continue;
    seen.add(kind.toLowerCase());
    out.push(kind);
  }
  return out.slice(0, 12);
}

export const DOCUMENT_STATUSES = {
  TO_COLLECT: { label: "To collect", tone: "amber" },
  UPLOADED: { label: "Uploaded", tone: "blue" },
  VERIFIED: { label: "Verified", tone: "green" },
} as const;

/** Checklist items with no file yet (missing rows count as missing). */
export function missingDocuments(checklist: string[], docs: { kind: string; status: string }[]): string[] {
  const have = new Map(docs.map((d) => [d.kind.toLowerCase(), d.status]));
  return checklist.filter((k) => (have.get(k.toLowerCase()) ?? "TO_COLLECT") === "TO_COLLECT");
}

// ───────────── Signature ─────────────

/** A signature drawn on screen arrives as a PNG data URL. Returns the bytes, or null when it isn't one or is too big. */
export function signatureBytes(dataUrl: string | null | undefined, maxBytes = 300_000): Buffer | null {
  const m = /^data:image\/png;base64,([a-z0-9+/=]+)$/i.exec(String(dataUrl ?? ""));
  if (!m) return null;
  const bytes = Buffer.from(m[1], "base64");
  // PNG signature, and a drawing (an empty canvas is a few hundred bytes)
  if (bytes.length < 200 || bytes.length > maxBytes) return null;
  return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? bytes : null;
}

// ───────────── QR codes (welcome and ID card) ─────────────

export type QrKind = "W" | "I";

/** The kind of a scanned /q/<code>, or null when it isn't one we know. */
export function qrKindOf(code: string): QrKind | null {
  return /^[WI][A-Za-z0-9_-]{22}$/.test(code) ? (code[0] as QrKind) : null;
}

export const WELCOME_RULES = { days: 7, maxOtpTries: 5 } as const;

export type WelcomeCheck = "ok" | "missing" | "revoked" | "used" | "expired" | "locked";

/** Can this welcome code still open the account? */
export function welcomeCheck(row: { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date; otpTries: number } | null, now: Date): WelcomeCheck {
  if (!row) return "missing";
  if (row.revokedAt) return "revoked";
  if (row.usedAt) return "used";
  if (row.expiresAt <= now) return "expired";
  if (row.otpTries >= WELCOME_RULES.maxOtpTries) return "locked";
  return "ok";
}

export const WELCOME_MESSAGES: Record<Exclude<WelcomeCheck, "ok">, string> = {
  missing: "This code isn't valid. Ask the academy desk for a new welcome QR.",
  revoked: "A newer welcome QR was made for you. Use the latest one, or ask the desk.",
  used: "Your account is already open. Sign in with your phone number.",
  expired: "This welcome QR has expired. Ask the academy desk for a new one.",
  locked: "Too many wrong codes. Ask the academy desk for a new welcome QR.",
};

/** "+919840012345" → "2345": what the student confirms on the welcome screen. */
export const phoneEnding = (phone: string) => phone.replace(/\D/g, "").slice(-4);

/** ID card validity: the latest course end date, else the given months from today. ISO day. */
export function idCardValidUntil(todayIso: string, months: number, courseEnds: (string | null)[]): string {
  const ends = courseEnds.filter((d): d is string => !!d).sort();
  const latest = ends.at(-1);
  if (latest && latest > todayIso) return latest;
  const [y, m, d] = todayIso.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1 + Math.max(1, months), 1));
  // last valid day of that month when the day doesn't exist (31 Jan + 1 month → 28/29 Feb)
  const lastDay = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate();
  at.setUTCDate(Math.min(d, lastDay));
  return at.toISOString().slice(0, 10);
}

// ───────────── Timeline ─────────────

export type TimelineItem = { at: Date; kind: string; title: string; body?: string | null; by?: string | null };

/** Newest first; items at the same moment keep their given order. */
export function sortTimeline(items: TimelineItem[]): TimelineItem[] {
  return items.map((x, i) => [x, i] as const).sort((a, b) => b[0].at.getTime() - a[0].at.getTime() || a[1] - b[1]).map(([x]) => x);
}

/** Plain words for audit actions shown on the timeline. */
export const TIMELINE_ACTIONS: Record<string, string> = {
  "admission.created": "Admitted",
  "student.status": "Status changed",
  "student.transfer": "Moved to another batch",
  "student.updated": "Details updated",
  "student.document": "Document updated",
  "student.welcome.issued": "Welcome QR made",
  "student.welcome.used": "Opened their student account",
  "student.idcard.issued": "ID card issued",
  "student.password.reset": "Portal password set",
  "student.signin": "Signed in to the portal",
  "student.upgrade": "Upgraded to a bigger course",
  "admission.cancelled": "Admission cancelled",
  "fee.payment": "Fee paid",
  "fee.void": "Receipt voided",
  "fee.refund": "Refund",
  "fee.latefee": "Late fee added",
  "fee.latefee.waived": "Late fee waived",
  "fee.link": "Payment link made",
  "fee.discount.decided": "Discount decided",
};
