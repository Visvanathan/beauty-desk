/**
 * Online learning (Phase 9): sections and lessons for the online and hybrid demo courses, a question
 * bank with a quiz, a practical assignment, and two coupons. No video files are seeded: upload one
 * in Online learning → the course → a video lesson. Each part is skipped when it already exists.
 *
 * DEMO100 takes 100% off, so the whole purchase → portal → lessons flow can be tried without Razorpay.
 * Also: a free mini-course (lead magnet), a bundle of the paid online courses and a welcome announcement.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";

type Lesson = { kind: "VIDEO" | "TEXT" | "QUIZ" | "ASSIGNMENT" | "LIVE"; title: string; body?: string; minutes?: number; preview?: boolean; required?: boolean };

const OUTLINE: { title: string; unlockDays?: number; lessons: Lesson[] }[] = [
  {
    title: "Getting started",
    lessons: [
      { kind: "TEXT", title: "Welcome and how this course works", preview: true, minutes: 3, body: "Welcome!\n\nEach section has short lessons. Watch them on your phone, try each step on yourself or a model, and send your practical work for feedback.\n\nYour progress is saved as you go. When every required lesson is done, your certificate is issued by itself." },
      { kind: "VIDEO", title: "Your kit: products and tools", minutes: 8 },
      { kind: "TEXT", title: "Hygiene checklist", minutes: 4, body: "1. Wash and sanitise your hands.\n2. Clean brushes after every client.\n3. Use disposable applicators for mascara and lips.\n4. Never double-dip into creams.\n5. Keep a clean towel and tissue at hand." },
    ],
  },
  {
    title: "Base and skin",
    lessons: [
      { kind: "VIDEO", title: "Skin prep for every skin type", minutes: 12 },
      { kind: "VIDEO", title: "Choosing and matching foundation", minutes: 10 },
      { kind: "QUIZ", title: "Quiz: base and skin" },
    ],
  },
  {
    title: "Eyes, lips and the final look",
    unlockDays: 3,
    lessons: [
      { kind: "VIDEO", title: "Everyday eye makeup", minutes: 14 },
      { kind: "VIDEO", title: "Lips and finishing", minutes: 9 },
      { kind: "LIVE", title: "Live Q&A with the trainer", required: false },
      { kind: "ASSIGNMENT", title: "Practical: your everyday look" },
    ],
  },
];

const QUESTIONS: { kind: "SINGLE" | "MULTIPLE" | "TRUE_FALSE"; text: string; options: string[]; correct: number[]; explanation?: string }[] = [
  { kind: "SINGLE", text: "What should you apply right after cleansing?", options: ["Foundation", "Moisturiser", "Setting powder", "Blush"], correct: [1], explanation: "Moisturiser preps the skin so the base sits evenly." },
  { kind: "SINGLE", text: "Where is the best place to test a foundation shade?", options: ["Back of the hand", "Wrist", "Jawline", "Forehead"], correct: [2] },
  { kind: "MULTIPLE", text: "Which of these are good hygiene habits?", options: ["Cleaning brushes after each client", "Double-dipping into cream", "Disposable mascara wands", "Sanitising hands"], correct: [0, 2, 3] },
  { kind: "TRUE_FALSE", text: "Primer helps makeup last longer.", options: ["True", "False"], correct: [0] },
  { kind: "SINGLE", text: "Oily skin usually suits which finish?", options: ["Dewy", "Matte", "Glitter", "Satin"], correct: [1] },
  { kind: "TRUE_FALSE", text: "Concealer should always be three shades lighter than the skin.", options: ["True", "False"], correct: [1], explanation: "One shade lighter at most, or it looks grey." },
];

export async function seedDemoLearning(db: PrismaClient) {
  const courses = await db.course.findMany({ where: { mode: { in: ["ONLINE", "HYBRID"] }, sections: { none: {} } }, select: { id: true, name: true, mode: true, fee: true } });
  for (const c of courses) {
    await db.course.update({ where: { id: c.id }, data: { accessDays: c.mode === "ONLINE" ? null : 365, mrp: Math.round(Number(c.fee) * 1.6), onlineForOffline: c.mode === "HYBRID" } });
    const bank: number[] = [];
    for (const [i, q] of QUESTIONS.entries()) {
      const row = await db.quizQuestion.create({ data: { courseId: c.id, kind: q.kind, text: q.text, options: q.options.map((text) => ({ text, image: null })), correct: q.correct, explanation: q.explanation ?? null, sortOrder: i } });
      bank.push(row.id);
    }
    for (const [si, s] of OUTLINE.entries()) {
      const section = await db.contentSection.create({ data: { courseId: c.id, title: s.title, sortOrder: si + 1, unlockDays: s.unlockDays ?? null } });
      for (const [li, l] of s.lessons.entries()) {
        await db.lesson.create({
          data: {
            sectionId: section.id,
            kind: l.kind,
            title: l.title,
            body: l.body ?? (l.kind === "LIVE" ? "Bring your questions. The recording is added afterwards as a video lesson." : null),
            durationSec: (l.minutes ?? 0) * 60,
            isPreview: Boolean(l.preview),
            isRequired: l.required ?? true,
            sortOrder: li + 1,
            ...(l.kind === "LIVE" && { liveUrl: "https://meet.google.com/", liveAt: new Date(Date.now() + 5 * 86_400_000) }),
            ...(l.kind === "QUIZ" && { quiz: { questionIds: bank, randomCount: 5, passPercent: 60, timeLimitMin: 10, attempts: 3, shuffle: true, showAnswers: "after_submit", countMode: "BEST" } }),
            ...(l.kind === "ASSIGNMENT" && {
              assignment: {
                brief: "Create an everyday makeup look on yourself or a model in natural daylight.",
                checklist: ["A before photo", "A close-up of the base", "A close-up of the eyes", "The finished look"],
                rubric: ["Skin prep and base", "Blending", "Eyes", "Finish"],
                maxScore: 20,
                dueDays: 7,
              },
            }),
          },
        });
      }
    }
    console.log(`• Online lessons for ${c.name} (${OUTLINE.reduce((n, s) => n + s.lessons.length, 0)} lessons, ${QUESTIONS.length} questions)`);
  }

  if (!(await db.coupon.count())) {
    await db.coupon.createMany({
      data: [
        { code: "WELCOME10", kind: "PERCENT", value: 10, maxDiscount: 1000, firstPurchaseOnly: true, perPhoneLimit: 1 },
        { code: "DEMO100", kind: "PERCENT", value: 100, usageLimit: 50, perPhoneLimit: 1 },
      ],
    });
    console.log("• Coupons WELCOME10 (10% first purchase) and DEMO100 (100% off, to try checkout without Razorpay)");
  }

  // a free mini-course: signing up makes an enquiry for the counsellors (docs § 2 lead magnets)
  const source = await db.course.findFirst({ where: { mode: "ONLINE", sections: { some: {} } }, select: { categoryId: true, level: true, durationUnit: true, certificateRules: true } });
  if (source && !(await db.course.findUnique({ where: { slug: "free-everyday-makeup" } }))) {
    const free = await db.course.create({
      data: {
        categoryId: source.categoryId,
        name: "Everyday Makeup in 15 Minutes (Free)",
        slug: "free-everyday-makeup",
        code: "FREE",
        mode: "ONLINE",
        level: source.level,
        durationValue: 1,
        durationUnit: source.durationUnit,
        summary: "A free mini-course: a fresh, quick everyday look with five products.",
        description: "Three short lessons to try online learning with us. Sign up with your phone number and start straight away.",
        fee: 0,
        kitFee: 0,
        registrationFee: 0,
        gstRate: 0,
        gstInclusive: true,
        certificateRules: source.certificateRules ?? undefined,
        status: "PUBLISHED",
        sortOrder: 0,
      },
    });
    const section = await db.contentSection.create({ data: { courseId: free.id, title: "Everyday makeup", sortOrder: 1 } });
    await db.lesson.createMany({
      data: [
        { sectionId: section.id, kind: "TEXT", title: "The five products you need", isPreview: true, durationSec: 180, sortOrder: 1, body: "1. A light moisturiser\n2. A skin tint or BB cream\n3. Concealer\n4. Mascara\n5. A tinted lip balm" },
        { sectionId: section.id, kind: "VIDEO", title: "The 15-minute look, step by step", durationSec: 600, sortOrder: 2 },
        { sectionId: section.id, kind: "TEXT", title: "Next steps", durationSec: 120, sortOrder: 3, body: "Enjoyed it? Our full Makeup Basics course takes you from everyday looks to party makeup, with trainer feedback on your practical work." },
      ],
    });
    console.log("• Free mini-course: /courses/free-everyday-makeup");
  }

  if (!(await db.bundle.count())) {
    const paid = await db.course.findMany({ where: { mode: { in: ["ONLINE", "HYBRID"] }, sections: { some: {} }, fee: { gt: 0 } }, orderBy: { id: "asc" }, select: { id: true, fee: true, registrationFee: true }, take: 3 });
    if (paid.length >= 2) {
      const separately = paid.reduce((a, c) => a + Number(c.fee) + Number(c.registrationFee), 0);
      await db.bundle.create({
        data: { name: "Makeup and Skin Starter Pack", slug: "makeup-skin-starter", description: "Our online makeup and skin care courses together.", courseIds: paid.map((c) => c.id), price: Math.round((separately * 0.75) / 100) * 100, gstRate: 18, gstInclusive: true },
      });
      console.log("• Bundle: /checkout/bundle/makeup-skin-starter (25% off)");
    }
  }

  if (!(await db.announcement.count())) {
    await db.announcement.create({ data: { title: "Welcome to online lessons", body: "Your recorded lessons, quizzes and practical assignments are in My courses. Add notes beside any video: they keep the moment you wrote them.", publishedAt: new Date() } });
    console.log("• Announcement for every student");
  }
}
