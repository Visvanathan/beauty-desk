/**
 * Students (Phase 5): every demo enquiry in the Admitted stage becomes a student with a course,
 * a batch, the fee terms, the documents checklist, an ID card and a welcome QR. A few are on hold
 * or dropped so every status shows. Skipped when students already exist.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { hashToken, newToken } from "../../src/lib/auth/tokens";
import { addDays, isoDate, todayIso } from "../../src/lib/dates";
import { admissionCounterKey, admissionNumber, feeSnapshot, financialYear } from "../../src/modules/admissions/rules";
import { qrCode } from "../../src/modules/students/codes";
import { documentChecklist, idCardValidUntil } from "../../src/modules/students/rules";
import { SETTING_DEFAULTS } from "../../src/modules/settings/defaults";

const TZ = "Asia/Kolkata";

export async function seedDemoStudents(db: PrismaClient) {
  if ((await db.student.count()) > 0) return;
  const leads = await db.lead.findMany({
    where: { type: "ACADEMY", stage: { isWon: true }, studentId: null, phone: { not: null } },
    orderBy: { id: "asc" },
    include: { courses: { select: { courseId: true } }, source: { select: { name: true } } },
  });
  const courses = await db.course.findMany({ where: { status: { not: "ARCHIVED" } }, include: { batches: { where: { status: { in: ["PLANNED", "OPEN", "RUNNING"] } }, orderBy: { startDate: "asc" } } } });
  const branch = await db.branch.findFirst({ orderBy: { id: "asc" } });
  if (!leads.length || !courses.length || !branch) return;

  const today = todayIso(TZ);
  const fy = financialYear(today);
  const checklist = documentChecklist(SETTING_DEFAULTS.admission_documents);
  let seq = (await db.counter.findUnique({ where: { key: admissionCounterKey(branch.id, fy) } }))?.value ?? 0;
  let made = 0;

  for (const [i, lead] of leads.entries()) {
    const course = courses.find((c) => lead.courses.some((x) => x.courseId === c.id)) ?? courses[i % courses.length];
    const batch = course.batches[i % Math.max(1, course.batches.length)] ?? null;
    const status = i === 3 ? "ON_HOLD" : i === 7 ? "DROPPED" : "ACTIVE";
    const admittedAt = new Date(`${addDays(today, -((i * 3) % 40) - 1)}T05:30:00Z`);
    seq += 1;
    const fees = feeSnapshot({ course, plan: null, kitMode: "INCLUDED", discount: i % 4 === 0 ? 1000 : 0, discountReason: i % 4 === 0 ? "Festival offer" : null });

    const student = await db.student.create({
      data: {
        admissionNo: admissionNumber(branch.code, fy, seq),
        name: lead.name,
        phone: lead.phone!,
        email: lead.email,
        city: lead.city,
        branchId: batch?.branchId ?? branch.id,
        sourceLeadId: lead.id,
        status,
        statusReason: status === "ON_HOLD" ? "Family function, back next month" : status === "DROPPED" ? "Moved to another city" : null,
        holdUntil: status === "ON_HOLD" ? new Date(`${addDays(today, 30)}T00:00:00Z`) : null,
        statusChangedAt: status === "ACTIVE" ? null : new Date(),
        idProofType: i % 2 ? "AADHAAR" : null,
        idProofLast4: i % 2 ? String(1000 + i * 137).slice(-4) : null,
        photoConsent: i % 3 !== 0,
        whatsappConsent: true,
        createdAt: admittedAt,
      },
    });
    const enrolment = await db.enrolment.create({
      data: {
        studentId: student.id,
        courseId: course.id,
        batchId: batch?.id ?? null,
        mode: course.mode,
        startDate: batch?.startDate ?? null,
        status: status === "ON_HOLD" ? "ON_HOLD" : status === "DROPPED" ? "DROPPED" : "ACTIVE",
        feeSnapshot: fees,
        createdAt: admittedAt,
      },
    });
    await db.admission.create({
      data: {
        studentId: student.id,
        enrolmentId: enrolment.id,
        leadId: lead.id,
        counsellorId: lead.ownerId,
        heardFrom: lead.source.name,
        consentMethod: "paper",
        termsVersion: SETTING_DEFAULTS.admission_terms_version,
        consentAt: admittedAt,
        createdAt: admittedAt,
      },
    });
    await db.lead.update({ where: { id: lead.id }, data: { studentId: student.id } });
    await db.studentDocument.createMany({ data: checklist.map((kind) => ({ studentId: student.id, kind })) });

    if (status !== "DROPPED") {
      const cardNonce = newToken(16);
      const until = idCardValidUntil(today, SETTING_DEFAULTS.id_card_months, [batch?.endDate ? isoDate(batch.endDate) : null]);
      await db.idCard.create({ data: { studentId: student.id, nonce: cardNonce, codeHash: hashToken(qrCode("I", cardNonce)), validUntil: new Date(`${until}T00:00:00Z`) } });
      const welcomeNonce = newToken(16);
      await db.welcomeCode.create({
        data: { studentId: student.id, nonce: welcomeNonce, codeHash: hashToken(qrCode("W", welcomeNonce)), expiresAt: new Date(Date.now() + 7 * 86_400_000), ...(i % 2 === 0 && { usedAt: new Date() }) },
      });
    }
    made++;
  }
  await db.counter.upsert({ where: { key: admissionCounterKey(branch.id, fy) }, create: { key: admissionCounterKey(branch.id, fy), value: seq }, update: { value: seq } });
  console.log(`• ${made} demo students created from the admitted enquiries (documents to collect, ID cards and welcome QRs).`);
}
