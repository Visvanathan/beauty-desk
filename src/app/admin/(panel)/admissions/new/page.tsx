import type { Metadata } from "next";
import { notFound } from "next/navigation";
import * as z from "zod";
import { db } from "@/lib/db";
import { isoDate } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { assignableStaff, leadWhere } from "@/modules/crm/service";
import { formatPhone } from "@/modules/crm/rules";
import { PlanPartSchema } from "@/modules/courses/fee-plans";
import { documentChecklist } from "@/modules/students/rules";
import { DESK_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { Alert, PageHeader } from "@/components/ui";
import { AdmissionForm, type AdmissionPrefill } from "../admission-form";

export const metadata: Metadata = { title: "New admission" };

/** The admission form. From an enquiry (?lead=12, "Convert to admission") it is filled in from the lead. */
export default async function NewAdmissionPage({ searchParams }: PageProps<"/admin/admissions/new">) {
  const me = await requireStaff("admissions.edit");
  const sp = await searchParams;
  const leadId = Number(sp.lead) || null;
  const settings = await getSettings();
  const scope = branchScope(me);

  const lead = leadId
    ? await db.lead.findFirst({ where: { id: leadId, type: "ACADEMY", ...leadWhere(me) }, include: { source: true, stage: true, courses: { select: { courseId: true } }, student: { select: { id: true, name: true, admissionNo: true } } } })
    : null;
  if (leadId && !lead) notFound();

  const [courses, batches, plans, staff, branches] = await Promise.all([
    db.course.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.batch.findMany({
      where: { status: { in: ["PLANNED", "OPEN", "RUNNING"] }, ...(scope && { branchId: { in: scope } }) },
      orderBy: { startDate: "asc" },
      include: { branch: { select: { name: true } }, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } },
    }),
    db.feePlanTemplate.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    assignableStaff(),
    db.branch.findMany({ where: { isActive: true, hasAcademy: true, ...(scope && { id: { in: scope } }) }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);

  const prefill: AdmissionPrefill = lead
    ? {
        leadId: lead.id,
        name: lead.name,
        phone: formatPhone(lead.phone),
        altPhone: formatPhone(lead.altPhone),
        email: lead.email ?? "",
        city: lead.city ?? "",
        heardFrom: [lead.source.name, lead.subSource].filter(Boolean).join(": "),
        courseId: lead.courses.find((c) => courses.some((x) => x.id === c.courseId))?.courseId,
        counsellorId: lead.ownerId,
      }
    : {};

  return (
    <>
      <PageHeader
        breadcrumbs={lead ? [{ label: "Enquiries", href: "/admin/enquiries" }, { label: lead.name, href: `/admin/enquiries/${lead.id}` }, { label: "Admission" }] : [{ label: "Admissions", href: "/admin/admissions" }, { label: "New" }]}
        title={lead ? `Admit ${lead.name}` : "New admission"}
        description={lead ? "Filled in from the enquiry. On save the enquiry becomes Admitted and the counsellor gets the credit." : "A walk-in admission. If this phone has an enquiry, it is marked Admitted too."}
      />
      {lead?.student && (
        <div className="mb-6">
          <Alert tone="amber">This enquiry is already linked to {lead.student.name} ({lead.student.admissionNo}). Saving adds another course for the same student.</Alert>
        </div>
      )}
      <AdmissionForm
        prefill={prefill}
        courses={courses.map((c) => ({ id: c.id, name: c.name, fee: toNumber(c.fee), kitFee: toNumber(c.kitFee), registrationFee: toNumber(c.registrationFee), gstRate: toNumber(c.gstRate), gstInclusive: c.gstInclusive, mode: c.mode }))}
        batches={batches.map((b) => ({ id: b.id, name: b.name, courseId: b.courseId, startDate: isoDate(b.startDate), seatsLeft: b.capacity - b._count.enrolments, branch: b.branch.name }))}
        plans={plans.map((x) => {
          const parts = z.array(PlanPartSchema).safeParse(x.parts);
          return { id: x.id, name: x.name, courseId: x.courseId, kind: x.kind, parts: parts.success ? parts.data : [], fullPaymentDiscount: toNumber(x.fullPaymentDiscount) };
        })}
        counsellors={staff.map((s) => ({ id: s.id, name: s.name }))}
        branches={settings.feature_multi_branch ? branches : []}
        maxDiscountPercent={me.role.maxDiscountPercent}
        isOwner={me.role.isOwner}
        documents={documentChecklist(settings.admission_documents)}
        terms={settings.admission_terms}
        termsVersion={settings.admission_terms_version}
        paymentModes={(settings.payment_modes.length ? settings.payment_modes : DESK_MODES).filter((m): m is PaymentModeKey => (DESK_MODES as string[]).includes(m))}
        discountReasons={settings.discount_reasons.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)}
      />
    </>
  );
}
