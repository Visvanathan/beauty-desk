/**
 * Demo courses, trainers, rooms, holidays and batches (Phase 3). Dummy data for a general beauty academy.
 * Skipped when courses already exist.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/lib/auth/tokens";
import { DEMO_PASSWORD } from "../../src/lib/demo-accounts";
import { dateOnly, todayIso, zonedToUtc } from "../../src/lib/dates";
import { planClasses } from "../../src/modules/batches/timetable";
import { slugify } from "../../src/modules/courses/slug";
import { STARTER_PLANS } from "../../src/modules/courses/fee-plans";

const TZ = "Asia/Kolkata";

type DemoCourse = {
  name: string;
  code: string;
  category: string;
  mode: "OFFLINE" | "ONLINE" | "HYBRID";
  level: "BEGINNER" | "ADVANCED" | "PROFESSIONAL" | "MASTERCLASS";
  duration: [number, "DAYS" | "WEEKS" | "MONTHS"];
  hours: number;
  fee: number;
  kitFee: number;
  summary: string;
  highlights: string[];
  syllabus: [string, [string, number][]][];
  featured?: boolean;
};

const CATEGORIES = ["Makeup", "Hair", "Nails", "Skin", "Draping & styling"];

const COURSES: DemoCourse[] = [
  {
    name: "Professional Bridal Makeup",
    code: "BMK",
    category: "Makeup",
    mode: "OFFLINE",
    level: "PROFESSIONAL",
    duration: [3, "MONTHS"],
    hours: 96,
    fee: 45000,
    kitFee: 12000,
    featured: true,
    summary: "Become a bridal makeup artist: South Indian, North Indian and reception looks, practised on real models.",
    highlights: ["Practice on real models every week", "Professional kit included", "Portfolio shoot at the end", "Certificate on completion"],
    syllabus: [
      ["Skin preparation", [["Skin types and consultation", 4], ["Cleansing, toning, priming", 4], ["Colour correction", 4]]],
      ["Base and complexion", [["Foundation matching", 4], ["Concealing and contouring", 8], ["Setting and baking", 4]]],
      ["Eyes and brows", [["Brow shaping and filling", 4], ["Cut crease and halo eyes", 8], ["Lashes and liner styles", 4]]],
      ["Bridal looks", [["South Indian bridal", 12], ["North Indian bridal", 12], ["Reception and engagement", 8]]],
      ["Business", [["Pricing and client handling", 4], ["Portfolio and Instagram", 8], ["Final assessment", 8]]],
    ],
  },
  {
    name: "HD & Airbrush Makeup",
    code: "HDA",
    category: "Makeup",
    mode: "OFFLINE",
    level: "ADVANCED",
    duration: [1, "MONTHS"],
    hours: 32,
    fee: 28000,
    kitFee: 0,
    summary: "Camera-ready HD and airbrush techniques for artists who already know the basics.",
    highlights: ["Airbrush machine practice", "HD photography tests", "Small batches"],
    syllabus: [
      ["HD makeup", [["HD products and skin", 4], ["HD base", 6], ["HD bridal look", 6]]],
      ["Airbrush", [["Machine care and set-up", 4], ["Airbrush base", 6], ["Airbrush full look", 6]]],
    ],
  },
  {
    name: "Self Makeup Workshop",
    code: "SMW",
    category: "Makeup",
    mode: "OFFLINE",
    level: "BEGINNER",
    duration: [4, "WEEKS"],
    hours: 12,
    fee: 6500,
    kitFee: 0,
    summary: "Everyday, office and party makeup for yourself, in four Saturday sessions.",
    highlights: ["Bring your own kit", "Personal product advice"],
    syllabus: [["Self makeup", [["Day look", 3], ["Office look", 3], ["Party look", 3], ["Eyes for your shape", 3]]]],
  },
  {
    name: "Hair Styling Essentials",
    code: "HSE",
    category: "Hair",
    mode: "OFFLINE",
    level: "BEGINNER",
    duration: [2, "MONTHS"],
    hours: 48,
    fee: 22000,
    kitFee: 5000,
    summary: "Blow-dries, curls, braids and bridal buns for salon and bridal work.",
    highlights: ["Mannequin and model practice", "Bridal hairstyles", "Tools kit option"],
    syllabus: [
      ["Basics", [["Hair types and tools", 4], ["Blow-dry and straightening", 6], ["Curls and waves", 6]]],
      ["Braids", [["Classic braids", 6], ["Fishtail and Dutch", 6]]],
      ["Bridal hair", [["Buns and updos", 8], ["Flower setting and accessories", 6], ["Assessment", 6]]],
    ],
  },
  {
    name: "Nail Art & Extensions",
    code: "NAE",
    category: "Nails",
    mode: "OFFLINE",
    level: "BEGINNER",
    duration: [6, "WEEKS"],
    hours: 36,
    fee: 18000,
    kitFee: 6000,
    summary: "Gel polish, extensions and nail art, ready for salon work.",
    highlights: ["Gel, acrylic and poly-gel", "Hygiene and safety", "Salon business tips"],
    syllabus: [
      ["Nail care", [["Nail anatomy and hygiene", 3], ["Manicure and pedicure", 6]]],
      ["Gel and extensions", [["Gel polish", 6], ["Acrylic extensions", 6], ["Poly-gel", 6]]],
      ["Nail art", [["Hand-painted designs", 6], ["Chrome, foil and stones", 3]]],
    ],
  },
  {
    name: "Skin Care & Facials",
    code: "SCF",
    category: "Skin",
    mode: "HYBRID",
    level: "BEGINNER",
    duration: [1, "MONTHS"],
    hours: 30,
    fee: 15000,
    kitFee: 0,
    summary: "Facials, clean-ups and skin analysis, with recorded lessons to revise at home.",
    highlights: ["Recorded theory lessons", "Practical facials in class"],
    syllabus: [
      ["Skin science", [["Skin layers and types", 4], ["Skin analysis", 4]]],
      ["Treatments", [["Clean-up", 6], ["Classic facial", 8], ["Anti-tan and glow facials", 8]]],
    ],
  },
  {
    name: "Saree Draping Masterclass",
    code: "SDM",
    category: "Draping & styling",
    mode: "OFFLINE",
    level: "MASTERCLASS",
    duration: [2, "WEEKS"],
    hours: 12,
    fee: 7500,
    kitFee: 0,
    summary: "Twelve draping styles, including pre-pleating and box folding for brides.",
    highlights: ["Pre-pleating and box folding", "12 regional styles"],
    syllabus: [["Draping", [["Pre-pleating", 3], ["Nivi and Bengali", 3], ["Madisar and Coorgi", 3], ["Lehenga style", 3]]]],
  },
  {
    name: "Makeup Basics Online",
    code: "MBO",
    category: "Makeup",
    mode: "ONLINE",
    level: "BEGINNER",
    duration: [30, "DAYS"],
    hours: 10,
    fee: 2999,
    kitFee: 0,
    summary: "Learn everyday makeup at your own pace with short recorded lessons.",
    highlights: ["Watch on your phone", "Lifetime access"],
    syllabus: [["Online lessons", [["Products and tools", 2], ["Base", 3], ["Eyes and lips", 3], ["Final look", 2]]]],
  },
];

const TRAINERS = [
  { email: "trainer@example.com", specialisations: "Bridal, HD makeup, airbrush", years: 9, courses: ["BMK", "HDA", "SMW", "MBO"], payType: "PER_SESSION" as const, pay: 1500 },
  { email: "lakshmi.trainer@example.com", name: "Lakshmi Hair Trainer", specialisations: "Bridal hair, braids, draping", years: 12, courses: ["HSE", "SDM"], payType: "SALARY" as const, pay: 32000 },
  { email: "fathima.trainer@example.com", name: "Fathima Nail Trainer", specialisations: "Gel, extensions, nail art, skin care", years: 6, courses: ["NAE", "SCF"], payType: "PER_HOUR" as const, pay: 600 },
];

/** weekday 0 = Sunday … 6 = Saturday */
const BATCHES = [
  { course: "SMW", start: "2026-09-05", slots: [[6, "10:00", "13:00"]], status: "COMPLETED", room: "Studio 1", trainer: "trainer@example.com", capacity: 15 },
  { course: "BMK", start: "2026-10-03", slots: [[6, "10:00", "14:00"], [0, "10:00", "14:00"]], status: "RUNNING", room: "Studio 1", trainer: "trainer@example.com", capacity: 12 },
  { course: "HSE", start: "2026-11-02", slots: [[1, "11:00", "13:00"], [3, "11:00", "13:00"], [5, "11:00", "13:00"]], status: "RUNNING", room: "Hair Lab", trainer: "lakshmi.trainer@example.com", capacity: 10 },
  // deliberately overlaps the hair batch on Wednesdays (same trainer and room), to show the clash warning
  { course: "SDM", start: "2026-12-02", slots: [[3, "12:00", "14:00"], [5, "15:00", "17:00"]], status: "OPEN", room: "Hair Lab", trainer: "lakshmi.trainer@example.com", capacity: 12 },
  { course: "NAE", start: "2026-12-08", slots: [[2, "15:00", "18:00"], [4, "15:00", "18:00"]], status: "OPEN", room: "Studio 2", trainer: "fathima.trainer@example.com", capacity: 8 },
  { course: "HDA", start: "2027-01-09", slots: [[6, "14:30", "18:30"], [0, "14:30", "18:30"]], status: "PLANNED", room: "Studio 1", trainer: "trainer@example.com", capacity: 10 },
] as const;

const HOLIDAYS: [string, string][] = [
  ["2026-12-25", "Christmas"],
  ["2027-01-01", "New Year's Day"],
  ["2027-01-14", "Pongal"],
  ["2027-01-26", "Republic Day"],
];

export async function seedDemoAcademy(db: PrismaClient) {
  if ((await db.course.count()) > 0) {
    console.log("• Courses already exist, keeping them (demo academy skipped).");
    return;
  }
  const branch = await db.branch.findFirstOrThrow({ orderBy: { id: "asc" } });

  // categories and courses
  const categoryIds = new Map<string, number>();
  for (const [i, name] of CATEGORIES.entries()) {
    const c = await db.courseCategory.create({ data: { name, slug: slugify(name), sortOrder: i } });
    categoryIds.set(name, c.id);
  }
  const courseIds = new Map<string, { id: number; hours: number; name: string }>();
  for (const [i, c] of COURSES.entries()) {
    const course = await db.course.create({
      data: {
        name: c.name,
        slug: slugify(c.name),
        code: c.code,
        categoryId: categoryIds.get(c.category)!,
        mode: c.mode,
        level: c.level,
        durationValue: c.duration[0],
        durationUnit: c.duration[1],
        totalHours: c.hours,
        summary: c.summary,
        highlights: c.highlights,
        fee: c.fee,
        kitFee: c.kitFee,
        registrationFee: c.mode === "ONLINE" ? 0 : 500,
        gstRate: 18,
        gstInclusive: true,
        status: "PUBLISHED",
        featured: c.featured ?? false,
        sortOrder: i,
        certificateRules: { minAttendance: 75, assessmentsPassed: true, feesPaid: true, lessonsCompleted: c.mode !== "OFFLINE" },
        branches: { create: { branchId: branch.id } },
        feePlans: {
          create: (c.fee >= 10000 ? STARTER_PLANS : STARTER_PLANS.slice(0, 1)).map((p, n) => ({
            name: p.name,
            kind: p.kind,
            parts: p.parts,
            sortOrder: n,
            fullPaymentDiscount: p.kind === "FULL" && c.fee >= 10000 ? Math.round(c.fee * 0.05) : 0,
          })),
        },
        modules: {
          create: c.syllabus.map(([title, topics], m) => ({
            title,
            sortOrder: m,
            topics: { create: topics.map(([t, h], n) => ({ title: t, plannedHours: h, sortOrder: n })) },
          })),
        },
      },
    });
    courseIds.set(c.code, { id: course.id, hours: c.hours, name: c.name });
  }

  // rooms
  const rooms = new Map<string, number>();
  for (const [name, seats, notes] of [
    ["Studio 1", 14, "Ring lights, 14 mirrors"],
    ["Studio 2", 10, "Nail tables, UV lamps"],
    ["Hair Lab", 10, "Wash basin, mannequins"],
  ] as const) {
    const r = await db.classroom.create({ data: { branchId: branch.id, name, seats, notes } });
    rooms.set(name, r.id);
  }

  // trainers (the demo Trainer login, plus two trainer staff)
  const trainerRole = await db.role.findUniqueOrThrow({ where: { name: "Trainer" } });
  const hash = await hashPassword(DEMO_PASSWORD);
  const trainerIds = new Map<string, number>();
  for (const t of TRAINERS) {
    const staff =
      (await db.staff.findUnique({ where: { email: t.email } })) ??
      (await db.staff.create({ data: { name: t.name!, email: t.email, passwordHash: hash, roleId: trainerRole.id, branches: { create: { branchId: branch.id } } } }));
    const trainer = await db.trainer.create({
      data: {
        staffId: staff.id,
        specialisations: t.specialisations,
        experienceYears: t.years,
        payType: t.payType,
        payAmount: t.pay,
        bio: `${staff.name.split(" ")[0]} has trained more than ${t.years * 40} students in ${t.specialisations.toLowerCase()}.`,
        courses: { create: t.courses.map((code) => ({ courseId: courseIds.get(code)!.id })) },
      },
    });
    trainerIds.set(t.email, trainer.id);
  }

  // holidays
  await db.holiday.createMany({ data: HOLIDAYS.map(([d, name]) => ({ date: dateOnly(d), name })) });
  const holidaySet = new Set(HOLIDAYS.map(([d]) => d));
  const today = todayIso(TZ);

  // batches and their classes
  for (const b of BATCHES) {
    const course = courseIds.get(b.course)!;
    const weekdays = b.slots.map((s) => s[0]);
    const pattern = weekdays.every((d) => d === 0 || d === 6) ? "Weekend" : "Weekday";
    const month = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(dateOnly(b.start));
    const trainerId = trainerIds.get(b.trainer)!;
    const batch = await db.batch.create({
      data: {
        courseId: course.id,
        branchId: branch.id,
        classroomId: rooms.get(b.room)!,
        name: `${course.name} · ${month} · ${pattern}`,
        startDate: dateOnly(b.start),
        capacity: b.capacity,
        status: b.status,
        trainers: { create: { trainerId, role: "LEAD" } },
        slots: { create: b.slots.map(([weekday, startTime, endTime]) => ({ weekday, startTime, endTime })) },
      },
      include: { slots: true },
    });
    const topics = (
      await db.syllabusTopic.findMany({ where: { module: { courseId: course.id } }, orderBy: [{ module: { sortOrder: "asc" } }, { sortOrder: "asc" }], select: { id: true } })
    ).map((t) => t.id);
    const { classes } = planClasses({ startDate: b.start, slots: batch.slots, holidays: holidaySet, totalHours: course.hours });
    await db.classSession.createMany({
      data: classes.map((c, i) => ({
        batchId: batch.id,
        slotId: c.slotId,
        slotDate: dateOnly(c.date),
        date: dateOnly(c.date),
        startAt: zonedToUtc(c.date, c.startTime, TZ),
        endAt: zonedToUtc(c.date, c.endTime, TZ),
        classroomId: batch.classroomId,
        trainerId,
        topicId: topics[i] ?? null,
        status: c.date < today ? "DONE" : "SCHEDULED",
        topicCovered: c.date < today ? "As planned" : null,
      })),
    });
  }

  console.log(`• Demo academy: ${COURSES.length} courses, ${TRAINERS.length} trainers, 3 rooms, ${HOLIDAYS.length} holidays, ${BATCHES.length} batches with their classes.`);
}
