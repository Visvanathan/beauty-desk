/**
 * Online learning rules (docs/modules/02-online-learning.md § 14). Plain functions, unit tested in
 * tests/unit/learning.test.ts. No database, no dates from the clock: callers pass "now".
 */
import { round2 } from "@/modules/fees/rules";

const DAY = 86_400_000;

// ───────────── Access ─────────────

export type AccessInput = {
  status: string;
  mode: "OFFLINE" | "ONLINE" | "HYBRID";
  accessEndsAt: Date | null;
  accessRevokedAt: Date | null;
  /** the course gives its online lessons to classroom students too */
  onlineForOffline: boolean;
  /** a classroom / hybrid student's fees are overdue past the pause setting (see feesPauseAccess) */
  feesOverdue?: boolean;
};

export type AccessState = "active" | "expired" | "revoked" | "not_online" | "inactive" | "paused";

/** Can this enrolment open the course's online lessons right now? */
export function accessState(e: AccessInput, now: Date): AccessState {
  if (e.mode === "OFFLINE" && !e.onlineForOffline) return "not_online";
  if (e.accessRevokedAt) return "revoked";
  if (!["ACTIVE", "COMPLETED"].includes(e.status)) return "inactive";
  if (e.accessEndsAt && e.accessEndsAt.getTime() <= now.getTime()) return "expired";
  if (e.feesOverdue && e.mode !== "ONLINE") return "paused";
  return "active";
}

/**
 * Pause a classroom or hybrid student's online lessons while a fee is overdue by more than
 * `pauseDays` (Settings → Online learning; 0 = never). Online buyers paid up front, so never.
 */
export function feesPauseAccess(input: { mode: string; oldestUnpaidDue: string | null; today: string; pauseDays: number }): boolean {
  if (input.pauseDays <= 0 || input.mode === "ONLINE" || !input.oldestUnpaidDue) return false;
  const late = (Date.parse(`${input.today}T00:00:00Z`) - Date.parse(`${input.oldestUnpaidDue}T00:00:00Z`)) / DAY;
  return late > input.pauseDays;
}

export const ACCESS_LABELS: Record<AccessState, string> = {
  active: "Active",
  expired: "Access ended",
  revoked: "Access removed",
  not_online: "Classroom only",
  inactive: "Not active",
  paused: "Paused: fees overdue",
};

/** When access ends for a purchase now: null = lifetime. */
export const accessEnd = (from: Date, accessDays: number | null | undefined): Date | null =>
  accessDays && accessDays > 0 ? new Date(from.getTime() + accessDays * DAY) : null;

/** Extend access by N days from the later of now and the current end. Lifetime stays lifetime. */
export function extendAccess(current: Date | null, days: number, now: Date): Date | null {
  if (current === null) return null;
  const base = Math.max(current.getTime(), now.getTime());
  return new Date(base + days * DAY);
}

// ───────────── Drip and order lock ─────────────

export type UnlockRule = { unlockDays: number | null; unlockOn: Date | null };

/** The moment a section or lesson unlocks for an enrolment that started at `start`, or null = now. */
export function unlockAt(rule: UnlockRule, start: Date): Date | null {
  const times: number[] = [];
  if (rule.unlockDays && rule.unlockDays > 0) times.push(start.getTime() + rule.unlockDays * DAY);
  if (rule.unlockOn) times.push(rule.unlockOn.getTime());
  return times.length ? new Date(Math.max(...times)) : null;
}

export type OutlineLesson = {
  id: number;
  isRequired: boolean;
  isPreview: boolean;
  unlockDays: number | null;
  unlockOn: Date | null;
};
export type OutlineSection = { id: number; unlockDays: number | null; unlockOn: Date | null; lessons: OutlineLesson[] };

export type LessonLock = { locked: boolean; reason: "drip" | "order" | null; unlocksAt: Date | null };

/**
 * Locks for every lesson, in course order. A lesson is locked while its section's or its own drip
 * date is in the future, or (lessons in order) while the lesson before it isn't complete.
 */
export function lessonLocks(sections: OutlineSection[], start: Date, completed: Set<number>, inOrder: boolean, now: Date): Map<number, LessonLock> {
  const out = new Map<number, LessonLock>();
  let previousDone = true;
  for (const s of sections) {
    const sectionAt = unlockAt(s, start);
    for (const l of s.lessons) {
      const own = unlockAt(l, start);
      const at = [sectionAt, own].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
      if (at && at.getTime() > now.getTime()) out.set(l.id, { locked: true, reason: "drip", unlocksAt: at });
      else if (inOrder && !previousDone) out.set(l.id, { locked: true, reason: "order", unlocksAt: null });
      else out.set(l.id, { locked: false, reason: null, unlocksAt: null });
      previousDone = completed.has(l.id);
    }
  }
  return out;
}

// ───────────── Progress ─────────────

/** A video counts as complete at this % watched. */
export const VIDEO_COMPLETE_PERCENT = 90;

/** Watched % from the position and duration, never down from what was already recorded. */
export function watchedPercent(previous: number, positionSec: number, durationSec: number): number {
  if (!durationSec || durationSec <= 0) return previous;
  const now = Math.min(100, Math.max(0, Math.round((positionSec / durationSec) * 100)));
  return Math.max(previous, now);
}

export const videoComplete = (percent: number) => percent >= VIDEO_COMPLETE_PERCENT;

/**
 * Course progress = required lessons completed ÷ required lessons (0–100, whole %). Lessons added
 * later lower the % until they are done; a course with no required lessons is 0 until it has some.
 */
export function courseProgress(lessons: { id: number; isRequired: boolean }[], completed: Set<number>): { done: number; total: number; percent: number } {
  const required = lessons.filter((l) => l.isRequired);
  const done = required.filter((l) => completed.has(l.id)).length;
  const total = required.length;
  return { done, total, percent: total ? Math.floor((done / total) * 100) : 0 };
}

/** Beacons may claim at most this many seconds watched per beacon (they come every 15 seconds). */
export const MAX_BEACON_SECONDS = 30;

// ───────────── One video at a time ─────────────

/** A playback claim older than this is stale: another device may start without pausing this one. */
export const PLAYBACK_STALE_SECONDS = 45;

/**
 * Should this device keep playing? Each beacon from the device that last started playback refreshes
 * the claim; a beacon from any other device while the claim is fresh is told to pause.
 */
export function playbackAllowed(claim: { sessionId: number | null; at: Date | null }, sessionId: number, now: Date): boolean {
  if (!claim.sessionId || claim.sessionId === sessionId || !claim.at) return true;
  return now.getTime() - claim.at.getTime() > PLAYBACK_STALE_SECONDS * 1000;
}

// ───────────── Device limit ─────────────

/** Sessions to end so a new sign-in fits within the limit: the least recently used first. */
export function sessionsToEnd(sessions: { id: number; lastSeenAt: Date }[], limit: number): number[] {
  if (limit <= 0) return [];
  const keep = Math.max(0, limit - 1); // room for the new one
  return [...sessions]
    .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
    .slice(keep)
    .map((s) => s.id);
}

/** Many different IP addresses in a day suggests a shared account. */
export const unusualUse = (distinctIps: number, threshold: number) => threshold > 0 && distinctIps >= threshold;

// ───────────── Quizzes ─────────────

export type QuizSettings = {
  questionIds: number[];
  /** draw this many at random from the course's bank instead (0 = use questionIds) */
  randomCount: number;
  passPercent: number;
  /** 0 = no time limit */
  timeLimitMin: number;
  /** 0 = unlimited */
  attempts: number;
  shuffle: boolean;
  showAnswers: "after_submit" | "after_pass" | "never";
  countMode: "BEST" | "LAST";
};

export const DEFAULT_QUIZ: QuizSettings = { questionIds: [], randomCount: 0, passPercent: 60, timeLimitMin: 0, attempts: 3, shuffle: true, showAnswers: "after_submit", countMode: "BEST" };

const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function parseQuiz(json: unknown): QuizSettings {
  const q = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  return {
    questionIds: Array.isArray(q.questionIds) ? q.questionIds.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [],
    randomCount: int(q.randomCount, 0, 200, 0),
    passPercent: int(q.passPercent, 0, 100, DEFAULT_QUIZ.passPercent),
    timeLimitMin: int(q.timeLimitMin, 0, 600, 0),
    attempts: int(q.attempts, 0, 50, DEFAULT_QUIZ.attempts),
    shuffle: q.shuffle === undefined ? DEFAULT_QUIZ.shuffle : Boolean(q.shuffle),
    showAnswers: q.showAnswers === "after_pass" || q.showAnswers === "never" ? q.showAnswers : "after_submit",
    countMode: q.countMode === "LAST" ? "LAST" : "BEST",
  };
}

/** Shuffle with a seeded generator so a reload shows the same order for the same attempt. */
export function seededShuffle<T>(list: T[], seed: number): T[] {
  const out = [...list];
  let x = seed || 1;
  const next = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 1_000_000) / 1_000_000;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The questions for a new attempt: the chosen list, or N drawn from the bank. */
export function drawQuestions(settings: QuizSettings, bank: number[], seed: number): number[] {
  if (settings.randomCount > 0) return seededShuffle(bank, seed).slice(0, settings.randomCount);
  const chosen = settings.questionIds.filter((id) => bank.includes(id));
  return settings.shuffle ? seededShuffle(chosen, seed) : chosen;
}

/**
 * One question is right only when exactly the correct options are picked. A multiple-choice answer
 * with one wrong pick, or one right option missing, scores nothing (no partial marks).
 */
export function questionCorrect(correct: number[], picked: number[] | undefined): boolean {
  if (!picked?.length) return false;
  const a = [...new Set(correct)].sort((x, y) => x - y);
  const b = [...new Set(picked)].sort((x, y) => x - y);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function scoreQuiz(questions: { id: number; correct: number[] }[], answers: Record<string, number[]>, passPercent: number): { right: number; total: number; percent: number; passed: boolean } {
  const total = questions.length;
  const right = questions.filter((q) => questionCorrect(q.correct, answers[String(q.id)])).length;
  const percent = total ? round2((right / total) * 100) : 0;
  return { right, total, percent, passed: total > 0 && percent >= passPercent };
}

/** The attempt that counts: the best score, or the last submitted (setting). */
export function countingAttempt<T extends { score: number; submittedAt: Date | null }>(attempts: T[], mode: "BEST" | "LAST"): T | null {
  const done = attempts.filter((a) => a.submittedAt);
  if (!done.length) return null;
  if (mode === "LAST") return [...done].sort((a, b) => b.submittedAt!.getTime() - a.submittedAt!.getTime())[0];
  return [...done].sort((a, b) => b.score - a.score || b.submittedAt!.getTime() - a.submittedAt!.getTime())[0];
}

/** Why a new attempt can't start, or null. */
export function attemptProblem(settings: Pick<QuizSettings, "attempts">, submitted: number, alreadyPassed: boolean): string | null {
  if (settings.attempts > 0 && submitted >= settings.attempts) return alreadyPassed ? "You have passed this quiz." : `You have used all ${settings.attempts} attempts. Ask your trainer if you need another.`;
  return null;
}

/** Answers arriving after the time limit (plus a minute for slow networks) don't count. */
export function overTime(startedAt: Date, timeLimitMin: number, now: Date): boolean {
  return timeLimitMin > 0 && now.getTime() - startedAt.getTime() > (timeLimitMin + 1) * 60_000;
}

export function showAnswersNow(mode: QuizSettings["showAnswers"], passed: boolean): boolean {
  return mode === "after_submit" || (mode === "after_pass" && passed);
}

// ───────────── Assignments ─────────────

export type AssignmentSettings = { brief: string; checklist: string[]; rubric: string[]; maxScore: number; dueDays: number };

export function parseAssignment(json: unknown): AssignmentSettings {
  const a = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, 20) : []);
  return { brief: String(a.brief ?? ""), checklist: list(a.checklist), rubric: list(a.rubric), maxScore: int(a.maxScore, 1, 1000, 10), dueDays: int(a.dueDays, 0, 365, 0) };
}

/** Rubric scores → total out of maxScore (each criterion an equal share, scored 0–5). */
export function rubricScore(scores: Record<string, number>, rubric: string[], maxScore: number): number {
  if (!rubric.length) return 0;
  const sum = rubric.reduce((s, c) => s + Math.min(5, Math.max(0, Number(scores[c]) || 0)), 0);
  return round2((sum / (rubric.length * 5)) * maxScore);
}

// ───────────── Coupons and checkout ─────────────

export type CouponRule = {
  kind: "PERCENT" | "AMOUNT";
  value: number;
  maxDiscount: number | null;
  minAmount: number;
  courseIds: number[];
  firstPurchaseOnly: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  perPhoneLimit: number;
  usedCount: number;
  isActive: boolean;
};

/** Why this coupon can't be used for this purchase, or null. */
export function couponProblem(c: CouponRule, input: { courseId: number; amount: number; usesByPhone: number; hasPurchased: boolean; now: Date }): string | null {
  if (!c.isActive) return "This coupon is no longer active.";
  if (c.startsAt && c.startsAt > input.now) return "This coupon isn't active yet.";
  if (c.endsAt && c.endsAt <= input.now) return "This coupon has expired.";
  if (c.courseIds.length && !c.courseIds.includes(input.courseId)) return "This coupon isn't for this course.";
  if (c.usageLimit !== null && c.usedCount >= c.usageLimit) return "This coupon has been fully used.";
  if (c.perPhoneLimit > 0 && input.usesByPhone >= c.perPhoneLimit) return "You have already used this coupon.";
  if (c.firstPurchaseOnly && input.hasPurchased) return "This coupon is for a first purchase only.";
  if (input.amount < c.minAmount) return `This coupon needs a purchase of at least ₹${c.minAmount.toLocaleString("en-IN")}.`;
  return null;
}

export function couponDiscount(c: Pick<CouponRule, "kind" | "value" | "maxDiscount">, amount: number): number {
  const raw = c.kind === "PERCENT" ? (amount * Math.min(100, Math.max(0, c.value))) / 100 : Math.max(0, c.value);
  const capped = c.kind === "PERCENT" && c.maxDiscount !== null ? Math.min(raw, c.maxDiscount) : raw;
  return round2(Math.min(amount, capped));
}

export type CheckoutTotal = { subtotal: number; discount: number; taxable: number; gst: number; cgst: number; sgst: number; igst: number; total: number };

/**
 * The amount to pay. The price is the course fee + registration fee; the coupon comes off that; GST
 * is inside the price (inclusive courses) or added on top. Inter-state buyers pay IGST, others CGST + SGST.
 */
export function checkoutTotal(input: { price: number; discount: number; gstRate: number; gstInclusive: boolean; interState: boolean }): CheckoutTotal {
  const subtotal = round2(input.price);
  const discount = round2(Math.min(subtotal, Math.max(0, input.discount)));
  const net = round2(subtotal - discount);
  let taxable = net;
  let gst = 0;
  if (input.gstRate > 0) {
    if (input.gstInclusive) {
      taxable = round2((net * 100) / (100 + input.gstRate));
      gst = round2(net - taxable);
    } else {
      gst = round2((net * input.gstRate) / 100);
    }
  }
  const total = round2(taxable + gst);
  if (input.interState) return { subtotal, discount, taxable, gst, cgst: 0, sgst: 0, igst: gst, total };
  const cgst = round2(gst / 2);
  return { subtotal, discount, taxable, gst, cgst, sgst: round2(gst - cgst), igst: 0, total };
}

/** Unpaid checkouts are cancelled after this many minutes. */
export const ORDER_TTL_MINUTES = 60;

// ───────────── Refunds ─────────────

/** Can an online purchase be refunded: within the window and watched under the limit. */
export function refundAllowed(input: { paidAt: Date; now: Date; windowDays: number; watchedPercent: number; maxWatchedPercent: number }): { ok: boolean; reason: string | null } {
  if (input.windowDays <= 0) return { ok: false, reason: "Online purchases aren't refundable (Settings → Online learning)." };
  if (input.now.getTime() - input.paidAt.getTime() > input.windowDays * DAY) return { ok: false, reason: `More than ${input.windowDays} days since purchase.` };
  if (input.watchedPercent > input.maxWatchedPercent) return { ok: false, reason: `The student has completed ${input.watchedPercent}% of the course (limit ${input.maxWatchedPercent}%).` };
  return { ok: true, reason: null };
}

// ───────────── Reviews ─────────────

/** Ask for a review after half the course, or at the end. */
export const REVIEW_AFTER_PERCENT = 50;
export const canReview = (progressPercent: number) => progressPercent >= REVIEW_AFTER_PERCENT;

export function averageRating(ratings: number[]): number | null {
  if (!ratings.length) return null;
  return Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
}

// ───────────── Live sessions ─────────────

/** The Join button is active from 10 minutes before the start until 3 hours after. */
export function liveJoinOpen(liveAt: Date | null, now: Date): boolean {
  if (!liveAt) return true;
  const t = now.getTime() - liveAt.getTime();
  return t >= -10 * 60_000 && t <= 3 * 3_600_000;
}

// ───────────── Labels ─────────────

export const LESSON_KINDS = {
  VIDEO: "Video",
  PDF: "PDF / notes",
  TEXT: "Text",
  QUIZ: "Quiz",
  ASSIGNMENT: "Practical assignment",
  LIVE: "Live session",
} as const;
export type LessonKindKey = keyof typeof LESSON_KINDS;

export const QUESTION_KINDS = { SINGLE: "Single choice", MULTIPLE: "Multiple choice", TRUE_FALSE: "True / false", IMAGE: "Image choice" } as const;

export function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// ───────────── Bundles ─────────────

/**
 * Split an amount over weights (each course's own online price), in rupees and paise, so the parts
 * add up exactly: the last part takes the rounding. Zero weights share equally.
 */
export function splitByWeight(total: number, weights: number[]): number[] {
  if (!weights.length) return [];
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0);
  const w = sum > 0 ? weights.map((x) => Math.max(0, x) / sum) : weights.map(() => 1 / weights.length);
  const parts = w.map((x) => round2(total * x));
  parts[parts.length - 1] = round2(total - parts.slice(0, -1).reduce((a, b) => a + b, 0));
  return parts;
}

/** What a bundle saves against buying each course: the amount and whole %, or null when it saves nothing. */
export function bundleSaving(separately: number, price: number): { amount: number; percent: number } | null {
  if (separately <= 0 || price >= separately) return null;
  return { amount: round2(separately - price), percent: Math.round(((separately - price) / separately) * 100) };
}

// ───────────── Invoices ─────────────

/** MAIN/INV/26-27/00007: tax invoices for online orders, per branch and financial year. */
export const invoiceNumber = (branchCode: string, fy: string, seq: number) => `${branchCode.toUpperCase()}/INV/${fy}/${String(seq).padStart(5, "0")}`;
export const invoiceCounterKey = (branchId: number, fy: string) => `invoice:${branchId}:${fy}`;

// ───────────── Gifts ─────────────

/** Why a gift can't go ahead, or null. The learner's phone must differ from the payer's. */
export function giftProblem(payerPhone: string | null, learnerPhone: string | null): string | null {
  if (!learnerPhone) return "Enter the learner's phone number.";
  if (payerPhone && payerPhone === learnerPhone) return "That's your own number. Untick \"gift\" to buy for yourself.";
  return null;
}

// ───────────── Notes ─────────────

/** "12:05" / "1:02:09" for a moment in a video. */
export function timestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

// ───────────── Announcements ─────────────

/** Is an announcement shown to a student now: published, not ended, and for everyone or one of their courses / batches. */
export function announcementFor(a: { publishedAt: Date | null; endsAt: Date | null; courseId: number | null; batchId: number | null }, mine: { courseIds: number[]; batchIds: number[] }, now: Date): boolean {
  if (!a.publishedAt || a.publishedAt.getTime() > now.getTime()) return false;
  if (a.endsAt && a.endsAt.getTime() <= now.getTime()) return false;
  if (a.batchId) return mine.batchIds.includes(a.batchId);
  if (a.courseId) return mine.courseIds.includes(a.courseId);
  return true;
}

// ───────────── Analytics ─────────────

/** How many students reached each step: enrolled, started, 25 / 50 / 75 % and finished. */
export function completionFunnel(percents: number[]): { label: string; count: number }[] {
  const at = (p: number) => percents.filter((x) => x >= p).length;
  return [
    { label: "Enrolled", count: percents.length },
    { label: "Started", count: percents.filter((x) => x > 0).length },
    { label: "25%", count: at(25) },
    { label: "50%", count: at(50) },
    { label: "75%", count: at(75) },
    { label: "Finished", count: at(100) },
  ];
}

/**
 * Where students stop: for each student who hasn't finished, the first required lesson (in course
 * order) they haven't completed. Returns lesson id → students stuck there, most first.
 */
export function dropOff(orderedLessonIds: number[], completedByStudent: Set<number>[]): { lessonId: number; students: number }[] {
  const counts = new Map<number, number>();
  for (const done of completedByStudent) {
    const stuck = orderedLessonIds.find((id) => !done.has(id));
    if (stuck !== undefined) counts.set(stuck, (counts.get(stuck) ?? 0) + 1);
  }
  return [...counts.entries()].map(([lessonId, students]) => ({ lessonId, students })).sort((a, b) => b.students - a.students || orderedLessonIds.indexOf(a.lessonId) - orderedLessonIds.indexOf(b.lessonId));
}
