/**
 * Enquiry pipeline (Phase 4): default stages and sources for every academy, and for the demo
 * 120 leads across every source and stage, with calls, notes, tasks and three QR posters.
 * Dummy data for a general beauty academy. Leads are skipped when some already exist.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/lib/auth/tokens";
import { DEMO_PASSWORD } from "../../src/lib/demo-accounts";
import { addDays, todayIso, zonedToUtc } from "../../src/lib/dates";
import { DEFAULT_BRIDAL_STAGES, DEFAULT_SOURCES, DEFAULT_STAGES, EVENT_TYPES } from "../../src/modules/crm/labels";
import { parseLines } from "../../src/modules/crm/rules";
import { SETTING_DEFAULTS } from "../../src/modules/settings/defaults";

const TZ = "Asia/Kolkata";

/** Stages and sources every academy starts with (npm run db:seed). */
export async function seedCrmBasics(db: PrismaClient) {
  if ((await db.leadStage.count({ where: { pipeline: "ACADEMY" } })) === 0) {
    await db.leadStage.createMany({ data: DEFAULT_STAGES.map((s, i) => ({ ...s, pipeline: "ACADEMY" as const, sortOrder: (i + 1) * 10 })) });
    console.log("• Enquiry pipeline stages created.");
  }
  if ((await db.leadStage.count({ where: { pipeline: "PARLOUR" } })) === 0) {
    await db.leadStage.createMany({ data: DEFAULT_BRIDAL_STAGES.map((s, i) => ({ ...s, pipeline: "PARLOUR" as const, sortOrder: (i + 1) * 10 })) });
    console.log("• Bridal pipeline stages created.");
  }
  if ((await db.leadSource.count()) === 0) {
    await db.leadSource.createMany({ data: DEFAULT_SOURCES.map((s, i) => ({ ...s, sortOrder: (i + 1) * 10 })) });
    console.log("• Enquiry sources created.");
  }
}

// small deterministic random, so every demo install looks the same
let seed = 20261201;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
const chance = (p: number) => rand() < p;

const FIRST = ["Aishwarya", "Bhavana", "Charulatha", "Deepika", "Divya", "Fathima", "Gayathri", "Harini", "Indhu", "Janani", "Kavitha", "Keerthana", "Lavanya", "Madhumitha", "Meera", "Nandhini", "Nivetha", "Pavithra", "Preethi", "Priyanka", "Ramya", "Revathi", "Sandhya", "Shalini", "Sneha", "Swathi", "Tamil Selvi", "Uma", "Vaishnavi", "Yamini", "Ayesha", "Sana", "Ritika", "Pooja", "Anjali", "Rahul", "Karthik", "Arjun"];
const LAST = ["R", "S", "K", "M", "Kumar", "Raj", "Prakash", "Devi", "Banu", "Sharma", "Nair", "Iyer", "Begum", "Reddy"];
const CITIES = ["Anna Nagar", "T. Nagar", "Velachery", "Tambaram", "Porur", "Adyar", "Mylapore", "Chromepet", "Ambattur", "Guindy", "Madipakkam", "Kodambakkam"];
const NOTES = [
  "Asked about weekend batches and EMI options.",
  "Wants to start after her college exams.",
  "Comparing with another academy near her house.",
  "Mother will decide, call back in the evening.",
  "Has done a basic course, wants the advanced level.",
  "Interested in bridal makeup to start her own business.",
  "Asked if the kit is included in the fee.",
  "Wants a demo class before deciding.",
  "Working professional, only Sundays possible.",
  "Asked about placement and freelancing support.",
];
const MESSAGES = ["What is the fee for the bridal course?", "Do you have weekend batches?", "Is there any offer this month?", "I want to become a makeup artist. Please call.", "Is the kit included?", "Do you give a certificate?"];

// how many leads land in each stage, by stage name
const STAGE_MIX: Record<string, number> = { New: 14, Contacted: 20, Interested: 20, "Visit / demo booked": 10, Visited: 10, Negotiating: 8, Admitted: 16, Lost: 22 };
const SOURCE_MIX: [string, number][] = [["Instagram", 28], ["WhatsApp", 20], ["Website", 18], ["QR poster", 12], ["Phone call", 10], ["Walk-in", 10], ["Referral", 8], ["Facebook", 6], ["Event / college fest", 4], ["Google Ads", 4]];

export async function seedDemoCrm(db: PrismaClient) {
  await seedCrmBasics(db);
  if ((await db.lead.count({ where: { type: "ACADEMY" } })) > 0) {
    // course leads are already there (an earlier demo seed): add only what later phases brought
    const counsellors = await db.staff.findMany({ where: { email: { in: ["counsellor@example.com", "ritu.counsellor@example.com"] } }, select: { id: true } });
    const sources = await db.leadSource.findMany();
    await seedDemoBridal(db, counsellors.map((c) => c.id), (name) => sources.find((x) => x.name === name) ?? sources[0]);
    return;
  }

  const branch = await db.branch.findFirstOrThrow({ orderBy: { id: "asc" } });
  const counsellorRole = await db.role.findUniqueOrThrow({ where: { name: "Counsellor" } });
  const second =
    (await db.staff.findUnique({ where: { email: "ritu.counsellor@example.com" } })) ??
    (await db.staff.create({
      data: { name: "Ritu Counsellor", email: "ritu.counsellor@example.com", phone: "+919000000021", passwordHash: await hashPassword(DEMO_PASSWORD), roleId: counsellorRole.id, branches: { create: { branchId: branch.id } } },
    }));
  const kavya = await db.staff.findUnique({ where: { email: "counsellor@example.com" } });
  const manager = await db.staff.findUnique({ where: { email: "manager@example.com" } });
  const counsellorIds = [kavya?.id, second.id].filter((x): x is number => !!x);

  const stages = await db.leadStage.findMany({ where: { pipeline: "ACADEMY" }, orderBy: { sortOrder: "asc" } });
  const sources = await db.leadSource.findMany();
  const source = (name: string) => sources.find((s) => s.name === name) ?? sources[0];
  const courses = await db.course.findMany({ where: { status: "PUBLISHED" }, select: { id: true, name: true } });
  const reasons = parseLines(SETTING_DEFAULTS.enquiry_lost_reasons);
  const today = todayIso(TZ);
  const at = (dayOffset: number, time: string) => zonedToUtc(addDays(today, dayOffset), time, TZ);
  const now = new Date();

  const posterSource = source("QR poster");
  const eventSource = source("Event / college fest");
  const posters = await Promise.all([
    db.enquiryPoster.create({ data: { name: "Reception standee", slug: "reception", headline: "Ask about our makeup courses", sourceId: posterSource.id, subSource: "Reception standee", scans: 64 } }),
    db.enquiryPoster.create({ data: { name: "College fest Jan 2027", slug: "college-fest", headline: "Turn your passion into a career", sourceId: eventSource.id, subSource: "College fest Jan 2027", courseId: courses[0]?.id, scans: 41 } }),
    db.enquiryPoster.create({ data: { name: "Bridal expo stall", slug: "bridal-expo", headline: "Learn bridal makeup from the pros", sourceId: posterSource.id, subSource: "Bridal expo", courseId: courses[0]?.id, scans: 23, isActive: false } }),
  ]);

  const sourceBag = SOURCE_MIX.flatMap(([name, n]) => Array<string>(n).fill(name));
  let n = 0;
  for (const stage of stages) {
    const count = STAGE_MIX[stage.name] ?? 4;
    const stageIndex = stages.indexOf(stage);
    for (let i = 0; i < count; i++) {
      n++;
      const name = `${pick(FIRST)} ${pick(LAST)}`;
      const phone = `+9198${String(40000000 + n * 7919).slice(0, 8)}`;
      const srcName = sourceBag[(n * 37) % sourceBag.length];
      const src = source(srcName);
      const poster = srcName === "QR poster" ? pick([posters[0], posters[2]]) : srcName === "Event / college fest" ? posters[1] : null;
      // new leads are recent; the further along, the older
      const ageDays = stage.name === "New" ? Math.floor(rand() * 2) : Math.floor(3 + rand() * (10 + stageIndex * 7));
      const createdAt = at(-ageDays, `${String(9 + Math.floor(rand() * 10)).padStart(2, "0")}:${pick(["05", "20", "35", "50"])}`);
      const ownerId = stage.name === "New" && chance(0.3) ? null : chance(0.12) && manager ? manager.id : counsellorIds[n % counsellorIds.length];
      const open = !stage.isWon && !stage.isLost;
      const followDay = pick([-2, -1, -1, 0, 0, 0, 0, 1, 1, 2, 3, 5]);
      const nextFollowUpAt = open ? (stage.name === "New" ? createdAt : at(followDay, pick(["10:00", "11:30", "12:00", "15:00", "16:30", "18:00"]))) : stage.isLost && chance(0.3) ? at(Math.floor(5 + rand() * 30), "10:00") : null;
      const contacted = stage.name !== "New";
      const firstContactedAt = contacted ? new Date(createdAt.getTime() + (10 + rand() * 240) * 60_000) : null;
      const lastActivityAt = contacted ? new Date(Math.min(now.getTime(), createdAt.getTime() + ageDays * 0.6 * 86_400_000)) : createdAt;
      const leadCourses = courses.length ? [...new Set([pick(courses).id, ...(chance(0.2) ? [pick(courses).id] : [])])] : [];

      const lead = await db.lead.create({
        data: {
          name,
          phone,
          email: chance(0.4) ? `${name.split(" ")[0].toLowerCase()}${n}@example.com` : null,
          city: pick(CITIES),
          sourceId: src.id,
          subSource: poster?.subSource ?? (srcName === "Google Ads" ? "Bridal course search" : srcName === "Instagram" && chance(0.4) ? "Reel: bridal transformation" : null),
          posterId: poster?.id ?? null,
          utm: srcName === "Google Ads" ? { utm_source: "google", utm_medium: "cpc", utm_campaign: "bridal-course" } : undefined,
          referrerName: srcName === "Referral" ? `${pick(FIRST)} (past student)` : null,
          branchId: branch.id,
          stageId: stage.id,
          ownerId,
          temperature: open && contacted ? pick(["HOT", "WARM", "WARM", "COLD", null] as const) : null,
          nextFollowUpAt,
          preferredTiming: chance(0.6) ? pick(["Weekday mornings", "Weekday evenings", "Weekends", "Any time"]) : null,
          preferredMode: chance(0.5) ? pick(["OFFLINE", "OFFLINE", "HYBRID", "ONLINE"] as const) : null,
          budget: chance(0.25) ? pick([15000, 25000, 40000, 60000]) : null,
          startWhen: chance(0.3) ? pick(["This month", "Next month", "After exams", "January"]) : null,
          message: ["Website", "QR poster", "Event / college fest", "Google Ads"].includes(srcName) && chance(0.6) ? pick(MESSAGES) : null,
          visitAt: stage.asksVisit ? at(pick([0, 1, 2, 3]), pick(["11:00", "15:00", "17:00"])) : stageIndex > 3 && !stage.isLost ? at(-Math.floor(1 + rand() * 5), "11:00") : null,
          lostReason: stage.isLost ? pick(reasons) : null,
          firstContactedAt,
          lastActivityAt,
          stageChangedAt: lastActivityAt,
          createdAt,
          courses: { create: leadCourses.map((courseId) => ({ courseId })) },
        },
      });

      // timeline: the enquiry, calls, stage moves and a note or two
      const acts: { kind: "SYSTEM" | "CALL" | "STAGE" | "NOTE" | "VISIT"; outcome?: "CONNECTED" | "NO_ANSWER" | "BUSY" | "SWITCHED_OFF"; body?: string | null; meta?: object; staffId?: number | null; createdAt: Date }[] = [
        { kind: "SYSTEM", body: `New enquiry via ${poster ? `QR poster “${poster.name}”` : src.name}.`, createdAt },
      ];
      if (contacted && firstContactedAt) {
        let t = firstContactedAt.getTime();
        const step = Math.max(1, (lastActivityAt.getTime() - t) / Math.max(1, Math.min(stageIndex, 6)));
        if (chance(0.35)) acts.push({ kind: "CALL", outcome: pick(["NO_ANSWER", "BUSY", "SWITCHED_OFF"] as const), staffId: ownerId, createdAt: new Date(t - 30 * 60_000) });
        acts.push({ kind: "CALL", outcome: "CONNECTED", body: pick(NOTES), staffId: ownerId, createdAt: new Date(t) });
        const path = stage.isLost ? stages.slice(1, 1 + Math.floor(rand() * 3)) : stages.slice(1, stageIndex + 1).filter((s) => !s.isLost);
        let prev = stages[0].name;
        for (const s of path) {
          t = Math.min(now.getTime(), t + step);
          acts.push({ kind: s.asksVisit ? "VISIT" : "STAGE", meta: { from: prev, to: s.name }, staffId: ownerId, createdAt: new Date(t) });
          prev = s.name;
        }
        if (stage.isLost) acts.push({ kind: "STAGE", meta: { from: prev, to: stage.name, lostReason: lead.lostReason }, staffId: ownerId, createdAt: lastActivityAt });
        if (chance(0.4)) acts.push({ kind: "NOTE", body: pick(NOTES), staffId: ownerId, createdAt: lastActivityAt });
      }
      await db.leadActivity.createMany({ data: acts.map((a) => ({ ...a, leadId: lead.id, staffId: a.staffId ?? null, meta: a.meta ?? undefined })) });

      if (open && contacted && chance(0.18)) {
        await db.leadTask.create({
          data: { leadId: lead.id, title: pick(["Send fee details on WhatsApp", "Share batch dates", "Call back guardian", "Arrange demo class", "Send brochure"]), dueAt: at(pick([-1, 0, 0, 1, 2]), "12:00"), assignedToId: ownerId, createdById: ownerId },
        });
      }
    }
  }

  // the next round-robin lead goes to whoever didn't get the last one
  await db.counter.upsert({ where: { key: "crm:round_robin" }, update: { value: counsellorIds[0] ?? 0 }, create: { key: "crm:round_robin", value: counsellorIds[0] ?? 0 } });
  await seedDemoBridal(db, counsellorIds, source);
  console.log(`• ${n} demo leads, 3 QR posters and a second counsellor (ritu.counsellor@example.com, password “${DEMO_PASSWORD}”).`);
}

/** A small bridal pipeline for the demo parlour: one or two leads in each stage. */
async function seedDemoBridal(db: PrismaClient, ownerIds: number[], source: (name: string) => { id: number }) {
  if ((await db.lead.count({ where: { type: "PARLOUR" } })) > 0) return;
  const stages = await db.leadStage.findMany({ where: { pipeline: "PARLOUR" }, orderBy: { sortOrder: "asc" } });
  const today = todayIso(TZ);
  const at = (dayOffset: number, time: string) => zonedToUtc(addDays(today, dayOffset), time, TZ);
  const PLACES = ["Sri Mahal, Anna Nagar", "At the parlour", "Hotel Grand, Guindy", "Temple hall, Mylapore", "Home visit, Tambaram"];
  let n = 0;
  for (const [i, stage] of stages.entries()) {
    for (let k = 0; k < (stage.isWon || stage.isLost ? 1 : 2); k++) {
      const name = `${pick(FIRST)} ${pick(LAST)}`;
      const eventIn = stage.isWon ? -pick([5, 12, 20]) : pick([20, 35, 60, 90]);
      const open = !stage.isWon && !stage.isLost;
      const quote = 15000 + Math.floor(rand() * 8) * 2500;
      await db.lead.create({
        data: {
          type: "PARLOUR",
          name,
          phone: `+9197${String(10000000 + n * 7919 + i * 131).slice(0, 8)}`,
          sourceId: source(pick(["Instagram", "WhatsApp", "Referral", "Walk-in"])).id,
          stageId: stage.id,
          ownerId: ownerIds.length ? ownerIds[n % ownerIds.length] : null,
          eventDate: new Date(`${addDays(today, eventIn)}T00:00:00Z`),
          eventType: pick(EVENT_TYPES.slice(0, 4)),
          eventPlace: pick(PLACES),
          peopleCount: pick([1, 1, 2, 3, 5]),
          quoteAmount: i >= 1 ? quote : null,
          advanceAmount: i >= 3 && !stage.isLost ? Math.round(quote * 0.3) : null,
          visitAt: stage.asksVisit ? at(pick([1, 2, 4]), "11:00") : null,
          nextFollowUpAt: open ? at(pick([-1, 0, 1, 3]), "11:00") : null,
          lostReason: stage.isLost ? "Fees too high" : null,
          firstContactedAt: i > 0 ? at(-10, "12:00") : null,
          createdAt: at(-pick([3, 8, 15, 25]), "10:00"),
          activities: { create: [{ kind: "SYSTEM", body: "New bridal enquiry (demo)." }] },
        },
      });
      n++;
    }
  }
  console.log(`• ${n} demo bridal enquiries.`);
}
