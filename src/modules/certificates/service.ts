import "server-only";
import { db } from "@/lib/db";
import { newToken, hashToken } from "@/lib/auth/tokens";
import { isoDate, todayIso, zonedIsoDate } from "@/lib/dates";
import { esc, sendMail } from "@/lib/mail";
import { toNumber } from "@/lib/money";
import { siteUrl } from "@/lib/site-url";
import { getSettings } from "@/modules/settings/service";
import type { Settings } from "@/modules/settings/defaults";
import { sendWhatsApp } from "@/modules/whatsapp/send";
import { summaries } from "@/modules/attendance/service";
import { feeSummary, fyLabel } from "@/modules/fees/rules";
import { lessonPercents } from "@/modules/learning/progress";
import type { Prisma } from "@/generated/prisma/client";
import { certificateCode } from "./codes";
import {
  assessmentStatus,
  certificateCounterKey,
  certificateDuration,
  certificateNumber,
  cleanFields,
  eligibility,
  gradeFor,
  parseGradeBands,
  parseRules,
  type AssessmentStatus,
  type Check,
  type FieldKey,
  type TemplateField,
} from "./rules";

type Tx = Prisma.TransactionClient;

/** A problem the staff member should read. Thrown inside transactions, caught by the action. */
export class CertificateError extends Error {}

export type EnrolmentCheck = {
  enrolmentId: number;
  eligible: boolean;
  checks: Check[];
  assessments: AssessmentStatus;
  attendancePercent: number | null;
  feeBalance: number;
  grade: string | null;
};

/**
 * Eligibility for a set of enrolments (the batch's eligible list, the student's Certificates tab, issue).
 * Reads attendance, assessment results and the fee plan; the rules themselves are in rules.ts.
 */
export async function checkEnrolments(enrolmentIds: number[], settings: Settings): Promise<Map<number, EnrolmentCheck>> {
  const out = new Map<number, EnrolmentCheck>();
  if (!enrolmentIds.length) return out;
  const enrolments = await db.enrolment.findMany({
    where: { id: { in: enrolmentIds } },
    select: {
      id: true,
      status: true,
      mode: true,
      courseId: true,
      course: { select: { certificateRules: true, assessmentPlans: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, maxMarks: true, passMarks: true, weight: true } } } },
      results: { select: { planId: true, marks: true } },
      feePlan: { select: { status: true, instalments: { select: { amount: true, paidAmount: true, lateFee: true, lateFeeWaived: true, status: true, dueDate: true } } } },
    },
  });
  const attendance = await summaries(enrolmentIds, settings);
  const lessons = await lessonPercents(enrolments.filter((e) => e.mode !== "OFFLINE").map((e) => ({ id: e.id, courseId: e.courseId })));
  const bands = parseGradeBands(settings.grade_bands);
  const today = todayIso(settings.timezone);
  for (const e of enrolments) {
    const plans = e.course.assessmentPlans.map((p) => ({ ...p, weight: toNumber(p.weight) }));
    const a = assessmentStatus(plans, e.results.map((r) => ({ planId: r.planId, marks: r.marks === null ? null : toNumber(r.marks) })));
    const fees =
      e.feePlan && e.feePlan.status === "ACTIVE"
        ? feeSummary(
            e.feePlan.instalments.map((i) => ({ amount: toNumber(i.amount), paidAmount: toNumber(i.paidAmount), lateFee: toNumber(i.lateFee), lateFeeWaived: i.lateFeeWaived, status: i.status, dueDate: isoDate(i.dueDate) })),
            today,
          ).balance
        : 0;
    const pct = attendance.get(e.id)?.percent ?? null;
    const r = eligibility({
      rules: parseRules(e.course.certificateRules),
      mode: e.mode,
      enrolmentStatus: e.status,
      attendancePercent: pct,
      assessments: a,
      feeBalance: fees,
      lessonsPercent: lessons.get(e.id) ?? null,
    });
    out.set(e.id, { enrolmentId: e.id, ...r, assessments: a, attendancePercent: pct, feeBalance: fees, grade: a.total ? gradeFor(a.percent, bands) : null });
  }
  return out;
}

/** The template a course prints on: its own, else the default, else the newest. */
export async function templateFor(courseId: number) {
  const course = await db.course.findUnique({ where: { id: courseId }, select: { certificateTemplate: true } });
  return course?.certificateTemplate ?? (await db.certificateTemplate.findFirst({ orderBy: [{ isDefault: "desc" }, { id: "desc" }] }));
}

export type CertificateSnapshot = {
  studentName: string;
  course: string;
  duration: string;
  startDate: string | null;
  endDate: string | null;
  trainerName: string | null;
  trainerSignature: string | null;
  photo: string | null;
};

/**
 * Issue one certificate inside a transaction: numbered from the branch's series for the financial
 * year, with the student, course and trainer frozen so later edits don't change a printed certificate.
 */
export async function issueCertificate(
  tx: Tx,
  input: { enrolmentId: number; staffId: number | null; grade: string | null; percent: number | null; overrideReason: string | null; replacesId?: number | null; tz: string },
) {
  const e = await tx.enrolment.findUniqueOrThrow({
    where: { id: input.enrolmentId },
    include: {
      student: { include: { branch: true } },
      course: true,
      batch: { include: { trainers: { where: { role: "LEAD" }, take: 1, include: { trainer: { include: { staff: { select: { name: true } } } } } } } },
    },
  });
  // one live certificate per enrolment; the row lock stops two clicks issuing twice
  await tx.$queryRaw`SELECT id FROM enrolments WHERE id = ${e.id} FOR UPDATE`;
  const live = await tx.certificate.findFirst({ where: { enrolmentId: e.id, revokedAt: null }, select: { id: true } });
  if (live && live.id !== input.replacesId) throw new CertificateError("This enrolment already has a certificate.");

  const template = await templateFor(e.courseId);
  const fy = fyLabel(todayIso(input.tz));
  const key = certificateCounterKey(e.student.branchId, fy);
  const counter = await tx.counter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } });
  const lead = e.batch?.trainers[0]?.trainer;
  const start = e.batch?.startDate ?? e.startDate;
  const snapshot: CertificateSnapshot = {
    studentName: e.student.name,
    course: e.course.name,
    duration: certificateDuration(e.course.durationValue, e.course.durationUnit),
    startDate: start ? isoDate(start) : null,
    endDate: e.batch?.endDate ? isoDate(e.batch.endDate) : null,
    trainerName: lead?.staff.name ?? null,
    trainerSignature: lead?.signature ?? null,
    photo: e.student.photoConsent ? e.student.photo : null,
  };
  const nonce = newToken(16);
  return tx.certificate.create({
    data: {
      number: certificateNumber(e.student.branch.code, e.course.code, fy, counter.value),
      enrolmentId: e.id,
      studentId: e.studentId,
      branchId: e.student.branchId,
      templateId: template?.id ?? null,
      snapshot,
      grade: input.grade,
      percent: input.percent,
      nonce,
      codeHash: hashToken(certificateCode(nonce)),
      issuedById: input.staffId,
      overrideReason: input.overrideReason,
      replacesId: input.replacesId ?? null,
    },
  });
}

export async function certificateUrl(nonce: string) {
  return `${await siteUrl()}/verify/${certificateCode(nonce)}`;
}

/** After issue: email and / or WhatsApp the link (Settings → Certificates). Never throws. */
export async function sendCertificate(certificateId: number) {
  try {
    const settings = await getSettings();
    const c = await db.certificate.findUnique({ where: { id: certificateId }, include: { student: true } });
    if (!c || c.revokedAt) return;
    const snap = c.snapshot as CertificateSnapshot;
    const url = await certificateUrl(c.nonce);
    const first = c.student.name.split(" ")[0];
    let sent = false;
    if (settings.certificate_email && c.student.email) {
      const lines = [`Hi ${first},`, "", `Congratulations! Your certificate for ${snap.course} is ready. Certificate number ${c.number}.`, "", "View and download it: LINK", "", settings.academy_name];
      sent = (await sendMail({
        to: c.student.email,
        subject: `Your certificate · ${snap.course}`,
        text: lines.join("\n").replace("LINK", url),
        html: lines.map((l) => (l ? `<p>${l === "View and download it: LINK" ? `<a href="${esc(url)}">View and download your certificate</a>` : esc(l)}</p>` : "")).join(""),
        fromName: settings.academy_name,
      })) || sent;
    }
    if (settings.certificate_whatsapp && c.student.whatsappConsent) {
      const res = await sendWhatsApp({
        phone: c.student.phone,
        kind: "certificate",
        dedupeKey: `certificate:${c.id}`,
        template: { name: settings.certificate_template, params: [first, snap.course, c.number, url] },
      });
      sent = sent || res.status === "sent";
    }
    if (sent) await db.certificate.update({ where: { id: c.id }, data: { sentAt: new Date() } });
  } catch (e) {
    console.error("[certificates] could not send", certificateId, e);
  }
}

/** What each template field prints for one certificate. */
export async function certificateValues(
  c: { number: string; grade: string | null; issuedAt: Date; nonce: string; snapshot: unknown },
  settings: Settings,
  founderSignature: string | null,
): Promise<Record<FieldKey, string>> {
  const s = c.snapshot as CertificateSnapshot;
  const url = await certificateUrl(c.nonce);
  const long = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const dates = s.startDate ? `${long(s.startDate)}${s.endDate ? ` – ${long(s.endDate)}` : ""}` : "";
  return {
    student_name: s.studentName,
    course: s.course,
    duration: s.duration,
    dates,
    grade: c.grade ? `Grade ${c.grade}` : "",
    number: `Certificate no. ${c.number}`,
    issue_date: `Issued ${long(zonedIsoDate(c.issuedAt, settings.timezone))}`,
    trainer_name: s.trainerName ?? "",
    founder_name: settings.owner_name || settings.academy_name,
    verify: `Verify: ${url.replace(/^https?:\/\//, "")}`,
    trainer_signature: s.trainerSignature ?? "",
    founder_signature: founderSignature ?? "",
    student_photo: s.photo ?? "",
  };
}

export const templateFields = (json: unknown): TemplateField[] => cleanFields(json);
