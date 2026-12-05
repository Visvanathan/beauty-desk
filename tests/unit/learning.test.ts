import { describe, expect, it } from "vitest";
import {
  accessEnd,
  accessState,
  attemptProblem,
  averageRating,
  canReview,
  checkoutTotal,
  countingAttempt,
  couponDiscount,
  couponProblem,
  courseProgress,
  drawQuestions,
  extendAccess,
  lessonLocks,
  liveJoinOpen,
  overTime,
  parseQuiz,
  playbackAllowed,
  questionCorrect,
  refundAllowed,
  rubricScore,
  scoreQuiz,
  sessionsToEnd,
  showAnswersNow,
  unlockAt,
  unusualUse,
  videoComplete,
  watchedPercent,
  type CouponRule,
  type OutlineSection,
} from "@/modules/learning/rules";
import { eligibility, parseRules, shouldAutoIssue, type AssessmentStatus } from "@/modules/certificates/rules";
import { checkStreamSignature, localStreamUrl, bunnyStatus } from "@/modules/video/provider";
import { checkoutToken, checkoutTokenOk, itemSnapshot, itemTotals, purchaseItems } from "@/modules/learning/checkout";
import { announcementFor, bundleSaving, completionFunnel, dropOff, feesPauseAccess, giftProblem, invoiceNumber, splitByWeight, timestamp } from "@/modules/learning/rules";

const DAY = 86_400_000;
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("access", () => {
  const base = { status: "ACTIVE", mode: "ONLINE" as const, accessEndsAt: null, accessRevokedAt: null, onlineForOffline: false };
  const now = at("2026-12-02");
  it("is active for lifetime access", () => expect(accessState(base, now)).toBe("active"));
  it("expires at the end date", () => {
    expect(accessState({ ...base, accessEndsAt: at("2026-12-03") }, now)).toBe("active");
    expect(accessState({ ...base, accessEndsAt: at("2026-12-02") }, now)).toBe("expired");
  });
  it("is removed while revoked, even before the end", () => expect(accessState({ ...base, accessRevokedAt: at("2026-12-01"), accessEndsAt: at("2027-01-01") }, now)).toBe("revoked"));
  it("needs an active or completed enrolment", () => {
    expect(accessState({ ...base, status: "COMPLETED" }, now)).toBe("active");
    expect(accessState({ ...base, status: "DROPPED" }, now)).toBe("inactive");
    expect(accessState({ ...base, status: "ON_HOLD" }, now)).toBe("inactive");
  });
  it("offline students only when the course gives online lessons to them", () => {
    expect(accessState({ ...base, mode: "OFFLINE" }, now)).toBe("not_online");
    expect(accessState({ ...base, mode: "OFFLINE", onlineForOffline: true }, now)).toBe("active");
  });
  it("access end: lifetime or N days from purchase", () => {
    expect(accessEnd(now, null)).toBeNull();
    expect(accessEnd(now, 0)).toBeNull();
    expect(accessEnd(now, 90)?.toISOString().slice(0, 10)).toBe("2027-03-02");
  });
  it("extends from the later of now and the current end; lifetime stays lifetime", () => {
    expect(extendAccess(at("2026-11-01"), 30, now)?.toISOString().slice(0, 10)).toBe("2027-01-01");
    expect(extendAccess(at("2027-01-01"), 30, now)?.toISOString().slice(0, 10)).toBe("2027-01-31");
    expect(extendAccess(null, 30, now)).toBeNull();
  });
});

describe("drip and lessons in order", () => {
  const start = at("2026-12-01");
  const sections: OutlineSection[] = [
    { id: 1, unlockDays: null, unlockOn: null, lessons: [{ id: 11, isRequired: true, isPreview: false, unlockDays: null, unlockOn: null }, { id: 12, isRequired: true, isPreview: false, unlockDays: 3, unlockOn: null }] },
    { id: 2, unlockDays: 7, unlockOn: null, lessons: [{ id: 21, isRequired: true, isPreview: false, unlockDays: null, unlockOn: null }] },
    { id: 3, unlockDays: null, unlockOn: at("2026-12-20"), lessons: [{ id: 31, isRequired: false, isPreview: false, unlockDays: 1, unlockOn: null }] },
  ];
  it("unlock date: N days after enrolment, a date, or the later of both", () => {
    expect(unlockAt({ unlockDays: null, unlockOn: null }, start)).toBeNull();
    expect(unlockAt({ unlockDays: 3, unlockOn: null }, start)?.toISOString().slice(0, 10)).toBe("2026-12-04");
    expect(unlockAt({ unlockDays: 3, unlockOn: at("2026-12-10") }, start)?.toISOString().slice(0, 10)).toBe("2026-12-10");
  });
  it("locks lessons whose own or section date is in the future", () => {
    const locks = lessonLocks(sections, start, new Set(), false, at("2026-12-05"));
    expect(locks.get(11)?.locked).toBe(false);
    expect(locks.get(12)?.locked).toBe(false);
    expect(locks.get(21)).toMatchObject({ locked: true, reason: "drip" });
    expect(locks.get(21)?.unlocksAt?.toISOString().slice(0, 10)).toBe("2026-12-08");
    expect(locks.get(31)?.unlocksAt?.toISOString().slice(0, 10)).toBe("2026-12-20");
  });
  it("lessons in order: locked until the one before is complete", () => {
    const now = at("2026-12-30");
    const none = lessonLocks(sections, start, new Set(), true, now);
    expect(none.get(11)?.locked).toBe(false);
    expect(none.get(12)).toMatchObject({ locked: true, reason: "order" });
    const some = lessonLocks(sections, start, new Set([11, 12]), true, now);
    expect(some.get(21)?.locked).toBe(false);
    expect(some.get(31)).toMatchObject({ locked: true, reason: "order" });
  });
  it("skipping ahead is allowed by default", () => expect(lessonLocks(sections, start, new Set(), false, at("2026-12-30")).get(31)?.locked).toBe(false));
});

describe("progress", () => {
  it("watched % never goes down and caps at 100", () => {
    expect(watchedPercent(0, 30, 120)).toBe(25);
    expect(watchedPercent(60, 30, 120)).toBe(60);
    expect(watchedPercent(10, 500, 120)).toBe(100);
    expect(watchedPercent(40, 30, 0)).toBe(40);
  });
  it("a video is complete at 90%", () => {
    expect(videoComplete(89)).toBe(false);
    expect(videoComplete(90)).toBe(true);
  });
  it("counts required lessons only, and drops when lessons are added", () => {
    const lessons = [{ id: 1, isRequired: true }, { id: 2, isRequired: true }, { id: 3, isRequired: false }];
    expect(courseProgress(lessons, new Set([1, 3]))).toEqual({ done: 1, total: 2, percent: 50 });
    expect(courseProgress([...lessons, { id: 4, isRequired: true }], new Set([1, 3]))).toEqual({ done: 1, total: 3, percent: 33 });
    expect(courseProgress([], new Set()).percent).toBe(0);
  });
});

describe("quizzes", () => {
  it("multiple choice needs exactly the right options: one wrong or missing scores nothing", () => {
    expect(questionCorrect([0, 2], [2, 0])).toBe(true);
    expect(questionCorrect([0, 2], [0])).toBe(false);
    expect(questionCorrect([0, 2], [0, 1, 2])).toBe(false);
    expect(questionCorrect([1], undefined)).toBe(false);
  });
  it("scores and passes", () => {
    const qs = [{ id: 1, correct: [0] }, { id: 2, correct: [1, 2] }, { id: 3, correct: [0] }, { id: 4, correct: [1] }];
    const r = scoreQuiz(qs, { "1": [0], "2": [1], "3": [0], "4": [1] }, 75);
    expect(r).toEqual({ right: 3, total: 4, percent: 75, passed: true });
    expect(scoreQuiz(qs, {}, 50).passed).toBe(false);
    // a quiz with no questions never passes
    expect(scoreQuiz([], {}, 0).passed).toBe(false);
  });
  it("best vs last attempt", () => {
    const attempts = [
      { score: 80, submittedAt: at("2026-12-01") },
      { score: 40, submittedAt: at("2026-12-02") },
      { score: 90, submittedAt: null },
    ];
    expect(countingAttempt(attempts, "BEST")?.score).toBe(80);
    expect(countingAttempt(attempts, "LAST")?.score).toBe(40);
    expect(countingAttempt([], "BEST")).toBeNull();
  });
  it("attempts limit", () => {
    expect(attemptProblem({ attempts: 3 }, 2, false)).toBeNull();
    expect(attemptProblem({ attempts: 3 }, 3, false)).toMatch(/all 3 attempts/);
    expect(attemptProblem({ attempts: 0 }, 99, false)).toBeNull();
  });
  it("time limit allows a minute of grace", () => {
    const started = at("2026-12-02");
    expect(overTime(started, 10, new Date(started.getTime() + 10.5 * 60_000))).toBe(false);
    expect(overTime(started, 10, new Date(started.getTime() + 11.5 * 60_000))).toBe(true);
    expect(overTime(started, 0, new Date(started.getTime() + DAY))).toBe(false);
  });
  it("draws N at random from the bank, or the chosen list", () => {
    const bank = [1, 2, 3, 4, 5, 6];
    const drawn = drawQuestions({ ...parseQuiz({ randomCount: 3 }) }, bank, 42);
    expect(drawn).toHaveLength(3);
    expect(new Set(drawn).size).toBe(3);
    expect(drawn.every((id) => bank.includes(id))).toBe(true);
    expect(drawQuestions(parseQuiz({ randomCount: 3 }), bank, 42)).toEqual(drawn);
    expect(drawQuestions(parseQuiz({ questionIds: [5, 9, 2], shuffle: false }), bank, 1)).toEqual([5, 2]);
  });
  it("shows answers by setting", () => {
    expect(showAnswersNow("after_submit", false)).toBe(true);
    expect(showAnswersNow("after_pass", false)).toBe(false);
    expect(showAnswersNow("after_pass", true)).toBe(true);
    expect(showAnswersNow("never", true)).toBe(false);
  });
  it("parses settings with safe defaults", () => {
    expect(parseQuiz(null)).toMatchObject({ passPercent: 60, attempts: 3, countMode: "BEST", showAnswers: "after_submit" });
    expect(parseQuiz({ passPercent: 500, attempts: -1, countMode: "LAST" })).toMatchObject({ passPercent: 100, attempts: 0, countMode: "LAST" });
  });
});

describe("assignments", () => {
  it("rubric scores 0–5 each, scaled to the max score", () => {
    expect(rubricScore({ Technique: 5, Finish: 5 }, ["Technique", "Finish"], 10)).toBe(10);
    expect(rubricScore({ Technique: 3, Finish: 4 }, ["Technique", "Finish"], 10)).toBe(7);
    expect(rubricScore({ Technique: 9 }, ["Technique"], 20)).toBe(20);
    expect(rubricScore({}, [], 10)).toBe(0);
  });
});

describe("coupons and checkout", () => {
  const coupon: CouponRule = { kind: "PERCENT", value: 20, maxDiscount: null, minAmount: 0, courseIds: [], firstPurchaseOnly: false, startsAt: null, endsAt: null, usageLimit: null, perPhoneLimit: 1, usedCount: 0, isActive: true };
  const input = { courseId: 1, amount: 10_000, usesByPhone: 0, hasPurchased: false, now: at("2026-12-02") };
  it("checks every rule", () => {
    expect(couponProblem(coupon, input)).toBeNull();
    expect(couponProblem({ ...coupon, isActive: false }, input)).toMatch(/no longer/);
    expect(couponProblem({ ...coupon, startsAt: at("2026-12-10") }, input)).toMatch(/not active yet|isn't active yet/);
    expect(couponProblem({ ...coupon, endsAt: at("2026-12-01") }, input)).toMatch(/expired/);
    expect(couponProblem({ ...coupon, courseIds: [2] }, input)).toMatch(/this course/);
    expect(couponProblem({ ...coupon, usageLimit: 5, usedCount: 5 }, input)).toMatch(/fully used/);
    expect(couponProblem(coupon, { ...input, usesByPhone: 1 })).toMatch(/already used/);
    expect(couponProblem({ ...coupon, firstPurchaseOnly: true }, { ...input, hasPurchased: true })).toMatch(/first purchase/);
    expect(couponProblem({ ...coupon, minAmount: 20_000 }, input)).toMatch(/at least/);
  });
  it("discount: percent with a cap, or an amount, never more than the price", () => {
    expect(couponDiscount(coupon, 10_000)).toBe(2000);
    expect(couponDiscount({ ...coupon, maxDiscount: 1500 }, 10_000)).toBe(1500);
    expect(couponDiscount({ kind: "AMOUNT", value: 500, maxDiscount: null }, 10_000)).toBe(500);
    expect(couponDiscount({ kind: "AMOUNT", value: 50_000, maxDiscount: null }, 10_000)).toBe(10_000);
  });
  it("GST inclusive: the tax is inside the price, split CGST + SGST in state", () => {
    const t = checkoutTotal({ price: 11_800, discount: 0, gstRate: 18, gstInclusive: true, interState: false });
    expect(t).toMatchObject({ taxable: 10_000, gst: 1800, cgst: 900, sgst: 900, igst: 0, total: 11_800 });
  });
  it("GST added on top, IGST for another state, after the coupon", () => {
    const t = checkoutTotal({ price: 10_000, discount: 2000, gstRate: 18, gstInclusive: false, interState: true });
    expect(t).toMatchObject({ subtotal: 10_000, discount: 2000, taxable: 8000, gst: 1440, igst: 1440, cgst: 0, total: 9440 });
  });
  it("no GST", () => expect(checkoutTotal({ price: 4999, discount: 0, gstRate: 0, gstInclusive: true, interState: false }).total).toBe(4999));
  it("the enrolment's fee terms total the same as the checkout", () => {
    const course = { id: 1, name: "Bridal", fee: 9000, registrationFee: 1000, kitFee: 2500, gstRate: 18, gstInclusive: false };
    const [item] = purchaseItems({ kind: "course", course }, 2000);
    const snap = itemSnapshot(item, "SAVE20");
    const t = checkoutTotal({ price: 10_000, discount: 2000, gstRate: 18, gstInclusive: false, interState: false });
    expect(snap.total).toBe(t.total);
    expect(snap.kitFee).toBe(0);
    expect(snap.discountReason).toBe("Coupon SAVE20");
    expect(snap.parts).toHaveLength(1);
  });
});

describe("refunds", () => {
  const paidAt = at("2026-12-01");
  it("allowed within the window and under the watched %", () => {
    expect(refundAllowed({ paidAt, now: at("2026-12-05"), windowDays: 7, watchedPercent: 10, maxWatchedPercent: 20 }).ok).toBe(true);
    expect(refundAllowed({ paidAt, now: at("2026-12-10"), windowDays: 7, watchedPercent: 10, maxWatchedPercent: 20 }).reason).toMatch(/7 days/);
    expect(refundAllowed({ paidAt, now: at("2026-12-02"), windowDays: 7, watchedPercent: 30, maxWatchedPercent: 20 }).reason).toMatch(/30%/);
    expect(refundAllowed({ paidAt, now: at("2026-12-02"), windowDays: 0, watchedPercent: 0, maxWatchedPercent: 20 }).ok).toBe(false);
  });
});

describe("devices and playback", () => {
  const now = at("2026-12-02");
  const s = (id: number, minsAgo: number) => ({ id, lastSeenAt: new Date(now.getTime() - minsAgo * 60_000) });
  it("signs out the least recently used so the new sign-in fits the limit", () => {
    expect(sessionsToEnd([s(1, 5), s(2, 60), s(3, 1)], 2)).toEqual([1, 2]);
    expect(sessionsToEnd([s(1, 5)], 2)).toEqual([]);
    expect(sessionsToEnd([s(1, 5), s(2, 9)], 0)).toEqual([]);
  });
  it("one video at a time: another device's fresh claim pauses this one", () => {
    expect(playbackAllowed({ sessionId: null, at: null }, 5, now)).toBe(true);
    expect(playbackAllowed({ sessionId: 5, at: now }, 5, now)).toBe(true);
    expect(playbackAllowed({ sessionId: 7, at: new Date(now.getTime() - 10_000) }, 5, now)).toBe(false);
    expect(playbackAllowed({ sessionId: 7, at: new Date(now.getTime() - 60_000) }, 5, now)).toBe(true);
  });
  it("unusual use", () => {
    expect(unusualUse(6, 6)).toBe(true);
    expect(unusualUse(5, 6)).toBe(false);
    expect(unusualUse(50, 0)).toBe(false);
  });
});

describe("online certificates", () => {
  const passed: AssessmentStatus = { done: 0, total: 0, failed: [], pending: [], percent: null, passed: true };
  it("online enrolments skip classroom attendance and assessments, and need all lessons", () => {
    const r = eligibility({ rules: parseRules(null), mode: "ONLINE", enrolmentStatus: "ACTIVE", attendancePercent: null, assessments: { ...passed, passed: false, total: 1, pending: ["Final"] }, feeBalance: 0, lessonsPercent: 100 });
    expect(r.eligible).toBe(true);
    expect(r.checks.map((c) => c.key)).toEqual(["status", "fees", "lessons"]);
    expect(eligibility({ rules: parseRules(null), mode: "ONLINE", enrolmentStatus: "ACTIVE", attendancePercent: null, assessments: passed, feeBalance: 0, lessonsPercent: 80 }).eligible).toBe(false);
  });
  it("issued automatically once only, when all rules are met", () => {
    expect(shouldAutoIssue({ mode: "ONLINE", eligible: true, certificatesEver: 0, lessonsPercent: 100 })).toBe(true);
    expect(shouldAutoIssue({ mode: "ONLINE", eligible: true, certificatesEver: 1, lessonsPercent: 100 })).toBe(false);
    expect(shouldAutoIssue({ mode: "ONLINE", eligible: false, certificatesEver: 0, lessonsPercent: 100 })).toBe(false);
    expect(shouldAutoIssue({ mode: "ONLINE", eligible: true, certificatesEver: 0, lessonsPercent: null })).toBe(false);
    expect(shouldAutoIssue({ mode: "OFFLINE", eligible: true, certificatesEver: 0, lessonsPercent: 100 })).toBe(false);
  });
});

describe("signed links", () => {
  it("stream URLs are tied to who asked and expire", () => {
    const now = Date.parse("2026-12-02T10:00:00Z");
    const url = new URL(localStreamUrl(12, "s34", now), "http://x");
    const [exp, who, sig] = ["exp", "who", "sig"].map((k) => url.searchParams.get(k)!);
    expect(checkStreamSignature(12, exp, who, sig, now)).toBe(true);
    expect(checkStreamSignature(13, exp, who, sig, now)).toBe(false);
    expect(checkStreamSignature(12, exp, "s35", sig, now)).toBe(false);
    expect(checkStreamSignature(12, exp, who, sig, now + 16 * 60_000)).toBe(false);
  });
  it("checkout cookie matches only its order", () => {
    const t = checkoutToken("OLabc123");
    expect(checkoutTokenOk(t, "OLabc123")).toBe(true);
    expect(checkoutTokenOk(t, "OLother")).toBe(false);
    expect(checkoutTokenOk(undefined, "OLabc123")).toBe(false);
  });
  it("maps Bunny's encoding status", () => {
    expect(bunnyStatus(4)).toBe("READY");
    expect(bunnyStatus(3)).toBe("PROCESSING");
    expect(bunnyStatus(5)).toBe("FAILED");
    expect(bunnyStatus(0)).toBe("UPLOADING");
  });
});

describe("reviews and live", () => {
  it("asks for a review after half the course", () => {
    expect(canReview(49)).toBe(false);
    expect(canReview(50)).toBe(true);
  });
  it("averages to one decimal", () => {
    expect(averageRating([5, 4, 4])).toBe(4.3);
    expect(averageRating([])).toBeNull();
  });
  it("Join opens 10 minutes before", () => {
    const start = Date.parse("2026-12-02T10:00:00Z");
    expect(liveJoinOpen(new Date(start), new Date(start - 11 * 60_000))).toBe(false);
    expect(liveJoinOpen(new Date(start), new Date(start - 9 * 60_000))).toBe(true);
    expect(liveJoinOpen(new Date(start), new Date(start + 4 * 3_600_000))).toBe(false);
  });
});

describe("bundles", () => {
  const c = (id: number, fee: number) => ({ id, name: `C${id}`, fee, registrationFee: 0, kitFee: 0, gstRate: 18, gstInclusive: false });
  const bundle = { id: 1, name: "Pro pack", slug: "pro", price: 10_000, gstRate: 18, gstInclusive: true, courseIds: [1, 2, 3] };
  it("splits an amount by weight to the paisa", () => {
    expect(splitByWeight(100, [1, 1, 1])).toEqual([33.33, 33.33, 33.34]);
    expect(splitByWeight(1000, [3000, 1000])).toEqual([750, 250]);
    expect(splitByWeight(90, [0, 0])).toEqual([45, 45]);
    expect(splitByWeight(5, [])).toEqual([]);
  });
  it("shares the bundle price by each course's price, at the bundle's GST", () => {
    const items = purchaseItems({ kind: "bundle", bundle, courses: [c(1, 6000), c(2, 3000), c(3, 3000)] });
    expect(items.map((i) => i.fee)).toEqual([5000, 2500, 2500]);
    expect(items.every((i) => i.gstInclusive && i.gstRate === 18)).toBe(true);
  });
  it("shares a coupon the same way, and the lines add up to the total", () => {
    const items = purchaseItems({ kind: "bundle", bundle, courses: [c(1, 6000), c(2, 3000), c(3, 3000)] }, 1000);
    expect(items.map((i) => i.discount)).toEqual([500, 250, 250]);
    const { lines, total } = itemTotals(items, false);
    expect(total.total).toBe(9000);
    expect(lines.reduce((a, l) => a + l.total, 0)).toBeCloseTo(9000, 2);
    const snaps = items.map((i) => itemSnapshot(i, "X", "Pro pack"));
    expect(snaps.reduce((a, s) => a + s.total, 0)).toBeCloseTo(9000, 2);
    expect(snaps[0].plan).toBe("Online bundle: Pro pack");
  });
  it("shows the saving only when there is one", () => {
    expect(bundleSaving(12_000, 9000)).toEqual({ amount: 3000, percent: 25 });
    expect(bundleSaving(9000, 9000)).toBeNull();
  });
});

describe("gifts, invoices, notes", () => {
  it("a gift needs a different learner phone", () => {
    expect(giftProblem("+919000000001", null)).toMatch(/learner/);
    expect(giftProblem("+919000000001", "+919000000001")).toMatch(/own number/);
    expect(giftProblem("+919000000001", "+919000000002")).toBeNull();
  });
  it("numbers invoices per branch and year", () => expect(invoiceNumber("main", "26-27", 7)).toBe("MAIN/INV/26-27/00007"));
  it("formats note timestamps", () => {
    expect(timestamp(5)).toBe("0:05");
    expect(timestamp(725)).toBe("12:05");
    expect(timestamp(3729)).toBe("1:02:09");
  });
});

describe("paused for overdue fees", () => {
  const base = { mode: "HYBRID", oldestUnpaidDue: "2026-11-20", today: "2026-12-02", pauseDays: 7 };
  it("pauses past the days, never for online buyers or when off", () => {
    expect(feesPauseAccess(base)).toBe(true);
    expect(feesPauseAccess({ ...base, pauseDays: 12 })).toBe(false);
    expect(feesPauseAccess({ ...base, pauseDays: 0 })).toBe(false);
    expect(feesPauseAccess({ ...base, mode: "ONLINE" })).toBe(false);
    expect(feesPauseAccess({ ...base, oldestUnpaidDue: null })).toBe(false);
  });
  it("shows as paused for classroom students only", () => {
    const e = { status: "ACTIVE", accessEndsAt: null, accessRevokedAt: null, onlineForOffline: true, feesOverdue: true };
    expect(accessState({ ...e, mode: "HYBRID" }, at("2026-12-02"))).toBe("paused");
    expect(accessState({ ...e, mode: "ONLINE" }, at("2026-12-02"))).toBe("active");
  });
});

describe("announcements", () => {
  const now = at("2026-12-02");
  const a = { publishedAt: at("2026-12-01"), endsAt: null, courseId: null, batchId: null };
  const mine = { courseIds: [3], batchIds: [9] };
  it("shows published ones to the right students", () => {
    expect(announcementFor(a, mine, now)).toBe(true);
    expect(announcementFor({ ...a, publishedAt: null }, mine, now)).toBe(false);
    expect(announcementFor({ ...a, endsAt: at("2026-12-02") }, mine, now)).toBe(false);
    expect(announcementFor({ ...a, courseId: 3 }, mine, now)).toBe(true);
    expect(announcementFor({ ...a, courseId: 4 }, mine, now)).toBe(false);
    expect(announcementFor({ ...a, batchId: 8, courseId: 3 }, mine, now)).toBe(false);
  });
});

describe("analytics", () => {
  it("counts the completion funnel", () => {
    expect(completionFunnel([0, 10, 30, 60, 100]).map((s) => s.count)).toEqual([5, 4, 3, 2, 1, 1]);
  });
  it("finds where students stop", () => {
    const order = [1, 2, 3];
    const r = dropOff(order, [new Set([1]), new Set([1]), new Set<number>(), new Set([1, 2, 3])]);
    expect(r).toEqual([{ lessonId: 2, students: 2 }, { lessonId: 1, students: 1 }]);
  });
});
