/**
 * Assessments and certificates (Phase 8): a default certificate template, two assessments per course
 * (a theory test and a practical scored on a rubric), marks for students in running and completed
 * batches, and a few issued certificates. Each part is skipped when it already exists.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { hashToken, newToken } from "../../src/lib/auth/tokens";
import { isoDate, todayIso } from "../../src/lib/dates";
import { fyLabel } from "../../src/modules/fees/rules";
import { certificateCode } from "../../src/modules/certificates/codes";
import { certificateCounterKey, certificateDuration, certificateNumber, DEFAULT_FIELDS, rubricMax } from "../../src/modules/certificates/rules";

const TZ = "Asia/Kolkata";
const RUBRIC = ["Skin prep & base", "Blending", "Eye makeup", "Finishing", "Hygiene", "Time"];

/** Repeatable "random" marks so the demo looks the same on every seed. */
const pseudo = (n: number) => {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};

export async function seedDemoCertificates(db: PrismaClient) {
  if (!(await db.certificateTemplate.count())) {
    await db.certificateTemplate.create({ data: { name: "Classic", orientation: "LANDSCAPE", fields: DEFAULT_FIELDS, isDefault: true } });
    console.log("• Certificate template “Classic” created (Certificates → Templates: add your background).");
  }

  const courses = await db.course.findMany({ where: { assessmentPlans: { none: {} } }, select: { id: true } });
  for (const c of courses) {
    await db.assessmentPlan.createMany({
      data: [
        { courseId: c.id, name: "Theory test", kind: "THEORY", maxMarks: 50, passMarks: 20, weight: 1, sortOrder: 0 },
        { courseId: c.id, name: "Final practical", kind: "PRACTICAL", maxMarks: 60, passMarks: 30, weight: 2, rubric: RUBRIC, sortOrder: 1 },
      ],
    });
  }
  if (courses.length) console.log(`• Assessments added to ${courses.length} course(s).`);

  if (await db.assessmentResult.count()) return;
  const marker = await db.staff.findFirst({ orderBy: { id: "asc" }, select: { id: true } });
  const enrolments = await db.enrolment.findMany({
    where: { status: { in: ["ACTIVE", "COMPLETED"] }, batch: { status: { in: ["RUNNING", "COMPLETED"] } } },
    include: { course: { include: { assessmentPlans: { orderBy: { sortOrder: "asc" } } } }, batch: true },
  });
  let results = 0;
  for (const e of enrolments) {
    const done = e.batch!.status === "COMPLETED";
    for (const p of e.course.assessmentPlans) {
      // running batches have only the theory test so far
      if (!done && p.kind === "PRACTICAL") continue;
      const r = pseudo(e.id * 10 + p.id);
      if (p.kind === "PRACTICAL") {
        const each = rubricMax(p.maxMarks, RUBRIC.length);
        const scores = Object.fromEntries(RUBRIC.map((c, i) => [c, Math.round(each * (0.55 + 0.45 * pseudo(e.id + i * 7 + p.id)) * 2) / 2]));
        const marks = Object.values(scores).reduce((a, b) => a + b, 0);
        await db.assessmentResult.create({ data: { planId: p.id, enrolmentId: e.id, marks, rubricScores: scores, remarks: r > 0.7 ? "Clean blending, good colour choice." : r < 0.25 ? "Work on base matching under daylight." : null, assessedById: marker?.id ?? null } });
      } else {
        const marks = r < 0.08 ? null : Math.round(p.maxMarks * (0.35 + 0.6 * r));
        await db.assessmentResult.create({ data: { planId: p.id, enrolmentId: e.id, marks, assessedById: marker?.id ?? null } });
      }
      results++;
    }
  }
  if (results) console.log(`• ${results} assessment results entered.`);

  // a few certificates for the first completed batch's students
  if (await db.certificate.count()) return;
  const finished = enrolments.filter((e) => e.batch!.status === "COMPLETED").slice(0, 4);
  const fy = fyLabel(todayIso(TZ));
  for (const e of finished) {
    const full = await db.enrolment.findUniqueOrThrow({
      where: { id: e.id },
      include: { student: { include: { branch: true } }, batch: { include: { trainers: { where: { role: "LEAD" }, include: { trainer: { include: { staff: true } } } } } } },
    });
    const key = certificateCounterKey(full.student.branchId, fy);
    const counter = await db.counter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } });
    const nonce = newToken(16);
    const lead = full.batch?.trainers[0]?.trainer;
    await db.certificate.create({
      data: {
        number: certificateNumber(full.student.branch.code, e.course.code, fy, counter.value),
        enrolmentId: e.id,
        studentId: e.studentId,
        branchId: full.student.branchId,
        snapshot: {
          studentName: full.student.name,
          course: e.course.name,
          duration: certificateDuration(e.course.durationValue, e.course.durationUnit),
          startDate: full.batch ? isoDate(full.batch.startDate) : null,
          endDate: full.batch?.endDate ? isoDate(full.batch.endDate) : null,
          trainerName: lead?.staff.name ?? null,
          trainerSignature: lead?.signature ?? null,
          photo: null,
        },
        grade: "A",
        nonce,
        codeHash: hashToken(certificateCode(nonce)),
        issuedById: marker?.id ?? null,
      },
    });
  }
  if (finished.length) console.log(`• ${finished.length} demo certificates issued.`);
}
