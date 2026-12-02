"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { isIsoDate, todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { audit } from "@/modules/audit/log";
import { PlanPartSchema } from "@/modules/courses/fee-plans";
import { leadWhere, getStages, notify } from "@/modules/crm/service";
import { normalisePhone, stageChangeProblem } from "@/modules/crm/rules";
import { IMAGE_TYPES, isFile, PRIVATE_DOCUMENT_TYPES, saveBytes, saveUpload } from "@/lib/storage";
import { documentChecklist, ID_PROOF_TYPES, idProofLast4, signatureBytes } from "@/modules/students/rules";
import { issueIdCard, issueWelcomeCode, privateFolder } from "@/modules/students/service";
import { createFeePlan, FeeError, recordPayment, sendReceipt } from "@/modules/fees/service";
import { discountNeedsApproval, discountPercent, paymentProblem, PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import type { PaymentMode } from "@/generated/prisma/enums";
import { admissionCounterKey, admissionNumber, batchHasRoom, discountProblem, feeBase, feeSnapshot, financialYear, KIT_MODES, type KitModeKey } from "./rules";

const blank = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const optionalId = z.string().optional().transform((v) => (v && /^\d+$/.test(v) ? Number(v) : null));
const optionalPhone = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || null)
  .refine((v) => !v || normalisePhone(v) !== null, "Enter a valid phone number, or leave blank");

const AdmissionSchema = z.object({
  leadId: optionalId,
  name: z.string().trim().min(2, "Enter the full name").max(120),
  phone: z.string().trim().min(1, "Enter the phone number").refine((v) => normalisePhone(v) !== null, "Enter a valid phone number"),
  altPhone: optionalPhone,
  email: z.string().trim().max(191).optional().transform((v) => v || null).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email"),
  dob: z.string().optional().transform((v) => (v && isIsoDate(v) ? v : null)),
  gender: z.enum(["", "FEMALE", "MALE", "OTHER"]).optional().transform((v) => v || null),
  address: blank(500),
  city: blank(80),
  state: blank(80),
  pincode: blank(10),
  education: blank(120),
  occupation: blank(120),
  experience: blank(300),
  goals: blank(300),
  guardianName: blank(120),
  guardianRelation: blank(40),
  guardianPhone: optionalPhone,
  branchId: optionalId,
  courseId: z.string().regex(/^\d+$/, "Choose the course").transform(Number),
  batchId: optionalId,
  startDate: z.string().optional().transform((v) => (v && isIsoDate(v) ? v : null)),
  mode: z.enum(["OFFLINE", "ONLINE", "HYBRID"]).default("OFFLINE"),
  feePlanId: optionalId,
  kitMode: z.enum(Object.keys(KIT_MODES) as [KitModeKey, ...KitModeKey[]]).default("INCLUDED"),
  discount: z.string().trim().optional().transform((v) => (v ? Number(v) : 0)).refine((v) => Number.isFinite(v) && v >= 0, "Enter the discount in rupees"),
  discountReason: blank(200),
  heardFrom: blank(120),
  counsellorId: optionalId,
  notes: blank(2000),
  idProofType: z.enum(["", ...(Object.keys(ID_PROOF_TYPES) as [string, ...string[]])]).optional().transform((v) => v || null),
  idProofNumber: z.string().trim().max(40).optional().transform((v) => v || null),
});

/** A file the form may carry: right type and size, else the message. */
function fileProblem(file: File, types: Record<string, string>, maxMb: number): string | null {
  if (!types[file.type]) return `“${file.name}” isn't a photo or PDF.`;
  if (file.size > maxMb * 1024 * 1024) return `“${file.name}” is larger than ${maxMb} MB.`;
  return null;
}

const fieldErrors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[]>;

/**
 * Admit a student (docs/modules/01-academy-management.md § 5). From an enquiry ("Convert to
 * admission") or a walk-in. A phone that already belongs to a student adds a second course to that
 * student. The enquiry with this phone becomes Admitted, links to the student, and its counsellor
 * gets the credit. Payments and the receipt come with Phase 6.
 */
export async function admitStudent(_s: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff("admissions.edit");
  const parsed = AdmissionSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), error: "Check the highlighted fields." };
  const d = parsed.data;
  const phone = normalisePhone(d.phone)!;
  const settings = await getSettings();

  // ID proof: only the last 4 are kept
  const idLast4 = d.idProofNumber ? idProofLast4(d.idProofNumber) : null;
  if (d.idProofNumber && !idLast4) return { errors: { idProofNumber: ["Enter the full ID number (only the last 4 are kept)"] } };
  if (d.idProofNumber && !d.idProofType) return { errors: { idProofType: ["Choose the ID type"] } };

  // documents on the checklist, and the photo: checked now, saved once the student exists
  const checklist = documentChecklist(settings.admission_documents);
  const docFiles: { kind: string; file: File }[] = [];
  for (const [i, kind] of checklist.entries()) {
    const f = fd.get(`doc_${i}`);
    if (!isFile(f)) continue;
    const problem = fileProblem(f, PRIVATE_DOCUMENT_TYPES, 8);
    if (problem) return { errors: { [`doc_${i}`]: [problem] }, error: "Check the documents." };
    docFiles.push({ kind, file: f });
  }
  const photoFile = fd.get("photo");
  if (isFile(photoFile)) {
    const problem = fileProblem(photoFile, IMAGE_TYPES, 5);
    if (problem) return { errors: { photo: [problem] } };
  }

  // consent: the terms are agreed, and signed on screen or on the printed form
  if (fd.get("termsAccepted") !== "on") return { errors: { termsAccepted: ["The student must agree to the terms and refund policy"] } };
  const onPaper = fd.get("signedOnPaper") === "on";
  const signature = onPaper ? null : signatureBytes(String(fd.get("signature") ?? ""));
  if (!onPaper && !signature) return { errors: { signature: ["Ask the student to sign in the box, or tick “Signed on the printed form”"] } };

  const [course, batch, plan] = await Promise.all([
    db.course.findFirst({ where: { id: d.courseId, status: { not: "ARCHIVED" } } }),
    d.batchId ? db.batch.findUnique({ where: { id: d.batchId }, include: { branch: true, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } }) : null,
    d.feePlanId ? db.feePlanTemplate.findFirst({ where: { id: d.feePlanId, courseId: d.courseId, isActive: true } }) : null,
  ]);
  if (!course) return { errors: { courseId: ["Choose the course"] } };
  if (d.batchId) {
    if (!batch || batch.courseId !== course.id) return { errors: { batchId: ["This batch is for another course"] } };
    if (batch.status === "COMPLETED" || batch.status === "CANCELLED") return { errors: { batchId: ["This batch is closed"] } };
    if (!batchHasRoom(batch.capacity, batch._count.enrolments)) return { errors: { batchId: [`This batch is full (${batch.capacity} seats). Choose another or raise its seats.`] } };
  }
  if (d.feePlanId && !plan) return { errors: { feePlanId: ["Choose a fee plan of this course"] } };

  // the enquiry: the one being converted, or else any course enquiry from this phone
  const lead = d.leadId
    ? await db.lead.findFirst({ where: { id: d.leadId, type: "ACADEMY", ...leadWhere(me) }, include: { stage: true, source: true } })
    : await db.lead.findFirst({ where: { phone, type: "ACADEMY" }, include: { stage: true, source: true } });
  if (d.leadId && !lead) return { error: "Enquiry not found." };

  // branch: the batch's, else the one chosen, else the staff member's first, else the first branch
  const scope = branchScope(me);
  const branchId = batch?.branchId ?? d.branchId ?? me.branches[0]?.branchId ?? (await db.branch.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }))?.id;
  if (!branchId) return { error: "Add a branch first (Settings → Branches)." };
  if (scope && !scope.includes(branchId)) return { errors: { branchId: ["You can only admit to your own branch"] } };
  const branch = await db.branch.findUniqueOrThrow({ where: { id: branchId } });

  const parts = plan ? z.array(PlanPartSchema).safeParse(plan.parts) : null;
  const planInput = plan ? { name: plan.name, kind: plan.kind, parts: parts?.success ? parts.data : [], fullPaymentDiscount: plan.fullPaymentDiscount } : null;
  const base = feeBase({ course, plan: planInput, kitMode: d.kitMode });
  // a reason and no more than the fee; above the role's limit the admission waits for a manager's approval
  const discountIssue = discountProblem(d.discount, base, 100, d.discountReason, true);
  if (discountIssue) return { errors: { [d.discountReason ? "discount" : "discountReason"]: [discountIssue] } };
  const needsApproval = discountNeedsApproval(d.discount, base, me.role.maxDiscountPercent, me.role.isOwner);
  const fees = feeSnapshot({ course, plan: planInput, kitMode: d.kitMode, discount: d.discount, discountReason: d.discountReason });

  // first payment (optional; not while the discount waits for approval)
  const tzNow = settings.timezone;
  const payNow = !needsApproval && fd.get("payNow") === "on";
  const payMode = String(fd.get("payMode") ?? "") as PaymentModeKey;
  const payAmount = Math.round(Number(String(fd.get("payAmount") ?? "").replace(/[,₹\s]/g, "")) * 100) / 100;
  const payReference = String(fd.get("payReference") ?? "").trim().slice(0, 120) || null;
  if (payNow) {
    const modes = new Set<string>(settings.payment_modes);
    if (!(payMode in PAYMENT_MODES) || !modes.has(payMode)) return { errors: { payMode: ["Choose how the student paid"] }, error: "Check the first payment." };
    const problem = paymentProblem({ amount: payAmount, mode: payMode, reference: payReference, dues: fees.total, credit: 0, receivedIso: todayIso(tzNow), today: todayIso(tzNow) });
    if (problem) return { errors: { payAmount: [problem] }, error: "Check the first payment." };
  }

  const counsellorId = d.counsellorId ?? lead?.ownerId ?? null;
  const tz = settings.timezone;
  const existing = await db.student.findUnique({ where: { phone }, include: { enrolments: { where: { courseId: course.id, status: { in: ["ACTIVE", "ON_HOLD", "PENDING"] } } } } });
  if (existing?.enrolments.length) return { errors: { courseId: [`${existing.name} is already enrolled in ${course.name} (${existing.admissionNo}).`] } };

  const { won } = await getStages("ACADEMY");
  if (lead && !lead.stage.isWon) {
    const problem = won ? stageChangeProblem({ from: lead.stage, to: won, byAdmission: true }) : "No Admitted stage. Check Settings → Pipeline.";
    if (problem) return { error: problem };
  }

  const personal = {
    name: d.name,
    altPhone: d.altPhone ? normalisePhone(d.altPhone) : null,
    email: d.email,
    dob: d.dob ? new Date(`${d.dob}T00:00:00Z`) : null,
    gender: d.gender,
    address: d.address,
    city: d.city,
    state: d.state,
    pincode: d.pincode,
    education: d.education,
    occupation: d.occupation,
    experience: d.experience,
    goals: d.goals,
    guardianName: d.guardianName,
    guardianRelation: d.guardianRelation,
    guardianPhone: d.guardianPhone ? normalisePhone(d.guardianPhone) : null,
    photoConsent: fd.get("photoConsent") === "on",
    whatsappConsent: fd.get("whatsappConsent") === "on",
    idProofType: d.idProofType,
    idProofLast4: idLast4,
  };

  const result = await db.$transaction(async (tx) => {
    let student = existing;
    if (!student) {
      const fy = financialYear(todayIso(tz));
      const counter = await tx.counter.upsert({ where: { key: admissionCounterKey(branch.id, fy) }, create: { key: admissionCounterKey(branch.id, fy), value: 1 }, update: { value: { increment: 1 } } });
      student = await tx.student.create({
        data: { ...personal, admissionNo: admissionNumber(branch.code, fy, counter.value), phone, type: d.mode, branchId: branch.id, sourceLeadId: lead?.id ?? null, notes: d.notes },
        include: { enrolments: true },
      });
    } else {
      // a returning student: fill in what was blank, keep what's there
      const fill = Object.fromEntries(Object.entries(personal).filter(([k, v]) => v !== null && v !== false && (existing as Record<string, unknown>)[k] == null));
      await tx.student.update({ where: { id: student.id }, data: { ...fill, status: "ACTIVE" } });
    }
    const startDate = d.startDate ? new Date(`${d.startDate}T00:00:00Z`) : (batch?.startDate ?? null);
    const enrolment = await tx.enrolment.create({
      data: { studentId: student.id, courseId: course.id, batchId: batch?.id ?? null, mode: d.mode, startDate, feeSnapshot: fees, kitMode: d.kitMode, status: needsApproval ? "PENDING" : "ACTIVE" },
    });
    const admission = await tx.admission.create({
      data: {
        studentId: student.id,
        enrolmentId: enrolment.id,
        leadId: lead?.id ?? null,
        counsellorId,
        status: needsApproval ? "DRAFT" : "CONFIRMED",
        heardFrom: d.heardFrom ?? lead?.source.name ?? null,
        consentMethod: onPaper ? "paper" : "screen",
        termsVersion: settings.admission_terms_version || null,
        consentAt: new Date(),
        createdById: me.id,
      },
    });
    // the fee plan with its instalments; a discount above the limit waits for approval
    const plan = await createFeePlan(tx, {
      enrolmentId: enrolment.id,
      snapshot: fees,
      admittedIso: todayIso(tz),
      startIso: startDate ? startDate.toISOString().slice(0, 10) : null,
      status: needsApproval ? "PENDING_APPROVAL" : "ACTIVE",
    });
    if (needsApproval) {
      await tx.discountApproval.create({
        data: { admissionId: admission.id, feePlanId: plan.id, requestedById: me.id, amount: fees.discount, percent: discountPercent(fees.discount, base), reason: (d.discountReason ?? "").slice(0, 200) },
      });
    }
    // the checklist: every document has a row, "to collect" until its file arrives
    for (const kind of checklist) {
      await tx.studentDocument.upsert({ where: { studentId_kind: { studentId: student.id, kind } }, create: { studentId: student.id, kind }, update: {} });
    }
    // welcome QR for a new account, and an ID card when there's none in use
    const opened = await tx.welcomeCode.count({ where: { studentId: student.id, usedAt: { not: null } } });
    if (!opened && !student.passwordHash) await issueWelcomeCode(tx, student.id, me.id);
    if (!(await tx.idCard.count({ where: { studentId: student.id, revokedAt: null } }))) await issueIdCard(tx, student.id, me.id);
    if (lead) {
      const now = new Date();
      await tx.lead.update({
        where: { id: lead.id },
        data: {
          studentId: student.id,
          lastActivityAt: now,
          ...(won && !lead.stage.isWon && { stageId: won.id, stageChangedAt: now, nextFollowUpAt: null, lostReason: null, lostNote: null }),
          ...(!lead.firstContactedAt && { firstContactedAt: now }),
          activities: {
            create: {
              kind: "STAGE",
              staffId: me.id,
              body: `Admitted to ${course.name}${batch ? ` (${batch.name})` : ""}. Admission no. ${student.admissionNo}.`,
              meta: { from: lead.stage.name, to: won?.name ?? lead.stage.name, admissionId: admission.id },
            },
          },
        },
      });
    }
    // the first payment and its receipt, in the same transaction: no admission without its money or the other way round
    const paid = payNow
      ? await recordPayment(tx, { studentId: student.id, amount: payAmount, mode: payMode as PaymentMode, reference: payReference, receivedById: me.id })
      : null;
    return { student, admission, paid };
  }, { timeout: 20_000 }).catch((e) => {
    if (e instanceof FeeError) return { error: e.message } as const;
    throw e;
  });
  if ("error" in result) return { error: result.error };

  // files go in the student's private folder once the student exists
  const studentId = result.student.id;
  const folder = privateFolder(studentId);
  for (const { kind, file } of docFiles) {
    const url = await saveUpload(file, folder, { types: PRIVATE_DOCUMENT_TYPES, maxMb: 8 });
    await db.studentDocument.update({ where: { studentId_kind: { studentId, kind } }, data: { file: url, fileName: file.name.slice(0, 200), status: "UPLOADED", uploadedById: me.id } });
  }
  if (isFile(photoFile)) {
    const url = await saveUpload(photoFile, folder, { types: IMAGE_TYPES, maxMb: 5 });
    await db.student.update({ where: { id: studentId }, data: { photo: url } });
  }
  if (signature) {
    const url = await saveBytes(signature, folder, "png");
    await db.admission.update({ where: { id: result.admission.id }, data: { consentSignature: url } });
  }

  await audit({
    staffId: me.id,
    action: "admission.created",
    entity: "admission",
    entityId: result.admission.id,
    changes: { student: result.student.admissionNo, course: course.name, total: fees.total, discount: fees.discount, ...(needsApproval && { status: "waiting for discount approval" }) },
  });
  if (result.paid) {
    await audit({ staffId: me.id, action: "fee.payment", entity: "student", entityId: result.student.id, changes: { receipt: result.paid.receipt.number, amount: payAmount, mode: payMode, ...(payReference && { reference: payReference }) } });
    await sendReceipt(result.paid.receipt.id);
  }
  if (needsApproval) {
    // everyone whose limit covers this discount (Owners always)
    const percent = discountPercent(fees.discount, base);
    const approvers = await db.staff.findMany({
      where: { isActive: true, id: { not: me.id }, role: { OR: [{ isOwner: true }, { maxDiscountPercent: { gte: Math.ceil(percent) } }] } },
      select: { id: true },
      take: 20,
    });
    for (const a of approvers) {
      await notify(a.id, { title: `Discount to approve: ${d.name}`, body: `${course.name}: ₹${fees.discount.toLocaleString("en-IN")} (${percent}%) · ${d.discountReason ?? ""}`, url: "/admin/fees/approvals", icon: "fee" });
    }
  } else if (counsellorId && counsellorId !== me.id) {
    await notify(counsellorId, { title: `Admitted: ${d.name}`, body: `${course.name}. The admission counts for you.`, url: `/admin/students/${result.student.id}`, icon: "admission" });
  }
  revalidatePath("/admin/admissions");
  revalidatePath("/admin/students");
  revalidatePath("/admin/fees", "layout");
  revalidatePath("/admin/enquiries", "layout");
  redirect(`/admin/students/${result.student.id}?admitted=${result.admission.id}${needsApproval ? "&approval=1" : ""}${result.paid ? `&receipt=${result.paid.receipt.id}` : ""}`);
}
