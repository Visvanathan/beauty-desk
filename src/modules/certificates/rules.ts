/**
 * Assessments and certificates: pure rules (docs/modules/01-academy-management.md § 9–10).
 * No database here, so everything is unit tested in tests/unit/certificates.test.ts.
 */

const round1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ───────────── Certificate rules (per course) ─────────────

export type CertificateRules = { minAttendance: number; assessmentsPassed: boolean; feesPaid: boolean; lessonsCompleted: boolean };

export const DEFAULT_RULES: CertificateRules = { minAttendance: 75, assessmentsPassed: true, feesPaid: true, lessonsCompleted: true };

/** The course's stored rules with the defaults filled in. */
export function parseRules(json: unknown): CertificateRules {
  const r = (json && typeof json === "object" ? json : {}) as Partial<Record<keyof CertificateRules, unknown>>;
  const min = Number(r.minAttendance);
  return {
    minAttendance: Number.isFinite(min) ? Math.min(100, Math.max(0, min)) : DEFAULT_RULES.minAttendance,
    assessmentsPassed: typeof r.assessmentsPassed === "boolean" ? r.assessmentsPassed : DEFAULT_RULES.assessmentsPassed,
    feesPaid: typeof r.feesPaid === "boolean" ? r.feesPaid : DEFAULT_RULES.feesPaid,
    lessonsCompleted: typeof r.lessonsCompleted === "boolean" ? r.lessonsCompleted : DEFAULT_RULES.lessonsCompleted,
  };
}

// ───────────── Grades ─────────────

export type GradeBand = { name: string; min: number };

/**
 * Grade bands from Settings, one per line: "A+ 90" (name, then the lowest %). Sorted highest first.
 * Lines that can't be read are skipped.
 */
export function parseGradeBands(text: string): GradeBand[] {
  return String(text ?? "")
    .split("\n")
    .map((l) => l.trim().match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*%?$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ name: m[1].trim().slice(0, 20), min: Math.min(100, Number(m[2])) }))
    .sort((a, b) => b.min - a.min);
}

/** The band a % falls in, or null below the lowest band (not passed). */
export function gradeFor(percent: number | null, bands: GradeBand[]): string | null {
  if (percent === null) return null;
  return bands.find((b) => percent >= b.min)?.name ?? null;
}

// ───────────── Assessment scoring ─────────────

export type PlanInput = { id: number; name: string; maxMarks: number; passMarks: number; weight: number };
/** marks null = absent on the day (counts as 0 and fails) */
export type ResultInput = { planId: number; marks: number | null };

/** Total marks from rubric scores, each criterion out of maxMarks ÷ criteria. */
export function rubricTotal(scores: Record<string, number>, criteria: string[]): number {
  return round2(criteria.reduce((sum, c) => sum + (Number.isFinite(scores[c]) ? scores[c] : 0), 0));
}

/** Each criterion's maximum in a rubric of `count` criteria. */
export const rubricMax = (maxMarks: number, count: number) => (count > 0 ? round2(maxMarks / count) : maxMarks);

export type AssessmentStatus = {
  /** assessments with a result */
  done: number;
  total: number;
  /** names of assessments failed (below the pass mark, or absent) */
  failed: string[];
  /** names of assessments with no result yet */
  pending: string[];
  /** weighted % over the assessments done (null when none) */
  percent: number | null;
  /** every assessment has a result and none failed */
  passed: boolean;
};

/**
 * Weighted % = Σ(marks ÷ max × weight) ÷ Σ(weight), over the assessments that have a result.
 * A course with no assessments counts as passed with no %.
 */
export function assessmentStatus(plans: PlanInput[], results: ResultInput[]): AssessmentStatus {
  const by = new Map(results.map((r) => [r.planId, r]));
  const failed: string[] = [];
  const pending: string[] = [];
  let weighted = 0;
  let weights = 0;
  for (const p of plans) {
    const r = by.get(p.id);
    if (!r) {
      pending.push(p.name);
      continue;
    }
    const marks = r.marks ?? 0;
    if (r.marks === null || marks < p.passMarks) failed.push(p.name);
    const w = p.weight > 0 ? p.weight : 0;
    if (p.maxMarks > 0 && w > 0) {
      weighted += (Math.min(marks, p.maxMarks) / p.maxMarks) * w;
      weights += w;
    }
  }
  const done = plans.length - pending.length;
  return {
    done,
    total: plans.length,
    failed,
    pending,
    percent: weights > 0 ? round1((weighted / weights) * 100) : null,
    passed: pending.length === 0 && failed.length === 0,
  };
}

/** A problem with a mark typed into the grid, or null. */
export function marksProblem(marks: number | null, maxMarks: number): string | null {
  if (marks === null) return null;
  if (!Number.isFinite(marks) || marks < 0) return "Marks can't be negative";
  if (marks > maxMarks) return `At most ${maxMarks}`;
  return null;
}

// ───────────── Eligibility ─────────────

export type RuleKey = "attendance" | "assessments" | "fees" | "lessons" | "status";
export type Check = { key: RuleKey; label: string; ok: boolean; detail: string };

export type EligibilityInput = {
  rules: CertificateRules;
  /** the enrolment's mode: online lessons apply to ONLINE and HYBRID */
  mode: "OFFLINE" | "ONLINE" | "HYBRID";
  enrolmentStatus: string;
  attendancePercent: number | null;
  assessments: AssessmentStatus;
  feeBalance: number;
  /** % of required online lessons completed; null when the course has no online content yet */
  lessonsPercent: number | null;
};

const ENDED = new Set(["DROPPED", "TRANSFERRED", "PENDING"]);

/**
 * Every ticked rule as a check with a tick or what is missing (the student's Certificates tab and the
 * batch's eligible list). Rules that are switched off are left out.
 */
export function eligibility(i: EligibilityInput): { eligible: boolean; checks: Check[] } {
  const checks: Check[] = [];
  checks.push({
    key: "status",
    label: "Enrolment",
    ok: !ENDED.has(i.enrolmentStatus),
    detail: ENDED.has(i.enrolmentStatus) ? `The enrolment is ${i.enrolmentStatus.toLowerCase()}` : "Active or completed",
  });
  // online-only enrolments have no classes or classroom assessments: lessons, quizzes and assignments count instead
  const online = i.mode === "ONLINE";
  if (i.rules.minAttendance > 0 && !online) {
    const pct = i.attendancePercent;
    checks.push({
      key: "attendance",
      label: `Attendance at least ${i.rules.minAttendance}%`,
      ok: pct !== null && pct >= i.rules.minAttendance,
      detail: pct === null ? "No classes marked yet" : `${pct}%`,
    });
  }
  if (i.rules.assessmentsPassed && !online) {
    const a = i.assessments;
    checks.push({
      key: "assessments",
      label: "All assessments passed",
      ok: a.passed,
      detail:
        a.total === 0
          ? "No assessments in this course"
          : a.passed
            ? `${a.total} of ${a.total} passed${a.percent !== null ? ` · ${a.percent}%` : ""}`
            : [a.failed.length ? `Not passed: ${a.failed.join(", ")}` : "", a.pending.length ? `No marks yet: ${a.pending.join(", ")}` : ""].filter(Boolean).join(" · "),
    });
  }
  if (i.rules.feesPaid) {
    checks.push({
      key: "fees",
      label: "Fees fully paid",
      ok: i.feeBalance <= 0,
      detail: i.feeBalance <= 0 ? "Paid" : `₹${i.feeBalance.toLocaleString("en-IN")} still due`,
    });
  }
  if (i.rules.lessonsCompleted && i.mode !== "OFFLINE" && i.lessonsPercent !== null) {
    checks.push({
      key: "lessons",
      label: "Online lessons completed",
      ok: i.lessonsPercent >= 100,
      detail: `${i.lessonsPercent}% of required lessons`,
    });
  }
  return { eligible: checks.every((c) => c.ok), checks };
}

/**
 * Online certificates are issued by themselves the moment the last rule is met, once only: an
 * enrolment that ever had a certificate (even a revoked one) is left to staff.
 */
export const shouldAutoIssue = (input: { mode: string; eligible: boolean; certificatesEver: number; lessonsPercent: number | null }) =>
  input.mode !== "OFFLINE" && input.eligible && input.certificatesEver === 0 && input.lessonsPercent !== null && input.lessonsPercent >= 100;

/**
 * Can this staff member issue? Eligible students: anyone with certificates.edit. Not eligible: only
 * an override (Owner / Manager = certificates.delete) with a reason of at least 5 characters.
 */
export function issueProblem(input: { eligible: boolean; canOverride: boolean; reason: string | null; hasActive: boolean }): string | null {
  if (input.hasActive) return "This enrolment already has a certificate. Revoke it first, or reissue it.";
  if (input.eligible) return null;
  if (!input.canOverride) return "This student doesn't meet every rule yet. An Owner or Manager can issue it with a reason.";
  if (!input.reason || input.reason.trim().length < 5) return "Write why the certificate is issued although a rule isn't met.";
  return null;
}

// ───────────── Numbers ─────────────

/** MAIN/BMK/26-27/00012: branch, course code, financial year, sequence per branch and year. */
export const certificateNumber = (branchCode: string, courseCode: string, fy: string, seq: number) =>
  `${branchCode.toUpperCase()}/${courseCode.toUpperCase()}/${fy}/${String(seq).padStart(5, "0")}`;
export const certificateCounterKey = (branchId: number, fy: string) => `certificate:${branchId}:${fy}`;

// ───────────── Templates ─────────────

export const FIELD_KEYS = {
  student_name: { label: "Student name", kind: "text", sample: "Priya Ramesh" },
  course: { label: "Course", kind: "text", sample: "Professional Bridal Makeup" },
  duration: { label: "Duration", kind: "text", sample: "3 months" },
  dates: { label: "Course dates", kind: "text", sample: "1 Sep 2026 – 30 Nov 2026" },
  grade: { label: "Grade", kind: "text", sample: "Grade A" },
  number: { label: "Certificate number", kind: "text", sample: "MAIN/BMK/26-27/00012" },
  issue_date: { label: "Issue date", kind: "text", sample: "2 Dec 2026" },
  trainer_name: { label: "Trainer name", kind: "text", sample: "Kavya Iyer" },
  founder_name: { label: "Founder name", kind: "text", sample: "Founder" },
  verify: { label: "Verification link", kind: "text", sample: "Verify at academy.example/verify/C…" },
  trainer_signature: { label: "Trainer signature", kind: "image", sample: "" },
  founder_signature: { label: "Founder signature", kind: "image", sample: "" },
  student_photo: { label: "Student photo", kind: "image", sample: "" },
} as const;

export type FieldKey = keyof typeof FIELD_KEYS;
export type TemplateField = {
  key: FieldKey;
  /** centre point, in % of the page width / height */
  x: number;
  y: number;
  /** text size in % of the page width (2.4 ≈ 20pt on A4 landscape) */
  size: number;
  /** image width in % of the page width */
  width: number;
  color: string;
  align: "left" | "center" | "right";
  font: "serif" | "sans" | "script";
  bold: boolean;
};

export const isFieldKey = (k: unknown): k is FieldKey => typeof k === "string" && k in FIELD_KEYS;

const clamp = (n: unknown, lo: number, hi: number, dflt: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
};

/** Clean a template's field list from the designer (unknown keys and duplicates dropped, numbers clamped). */
export function cleanFields(raw: unknown): TemplateField[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TemplateField[] = [];
  for (const f of raw.slice(0, 30)) {
    if (!f || typeof f !== "object") continue;
    const o = f as Record<string, unknown>;
    if (!isFieldKey(o.key) || seen.has(o.key)) continue;
    seen.add(o.key);
    out.push({
      key: o.key,
      x: round1(clamp(o.x, 0, 100, 50)),
      y: round1(clamp(o.y, 0, 100, 50)),
      size: round2(clamp(o.size, 0.5, 12, 2)),
      width: round1(clamp(o.width, 3, 60, 15)),
      color: typeof o.color === "string" && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color : "#1f2937",
      align: o.align === "left" || o.align === "right" ? o.align : "center",
      font: o.font === "sans" || o.font === "script" ? o.font : "serif",
      bold: o.bold === true,
    });
  }
  return out;
}

/** A sensible starting layout for a new landscape template. */
export const DEFAULT_FIELDS: TemplateField[] = [
  { key: "student_name", x: 50, y: 42, size: 4.2, width: 15, color: "#1f2937", align: "center", font: "script", bold: false },
  { key: "course", x: 50, y: 55, size: 2.2, width: 15, color: "#374151", align: "center", font: "serif", bold: true },
  { key: "dates", x: 50, y: 61, size: 1.3, width: 15, color: "#6b7280", align: "center", font: "sans", bold: false },
  { key: "grade", x: 50, y: 67, size: 1.5, width: 15, color: "#374151", align: "center", font: "serif", bold: true },
  { key: "trainer_signature", x: 25, y: 78, size: 1, width: 14, color: "#1f2937", align: "center", font: "sans", bold: false },
  { key: "trainer_name", x: 25, y: 86, size: 1.2, width: 15, color: "#374151", align: "center", font: "sans", bold: true },
  { key: "founder_signature", x: 75, y: 78, size: 1, width: 14, color: "#1f2937", align: "center", font: "sans", bold: false },
  { key: "founder_name", x: 75, y: 86, size: 1.2, width: 15, color: "#374151", align: "center", font: "sans", bold: true },
  { key: "number", x: 12, y: 95, size: 0.9, width: 15, color: "#6b7280", align: "left", font: "sans", bold: false },
  { key: "issue_date", x: 50, y: 95, size: 0.9, width: 15, color: "#6b7280", align: "center", font: "sans", bold: false },
  { key: "verify", x: 88, y: 95, size: 0.9, width: 15, color: "#6b7280", align: "right", font: "sans", bold: false },
];

export const certificateDuration = (value: number, unit: string) => `${value} ${unit.toLowerCase().replace(/s$/, "")}${value === 1 ? "" : "s"}`;
