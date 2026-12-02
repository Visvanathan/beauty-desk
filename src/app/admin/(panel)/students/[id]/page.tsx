import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BanknotesIcon, CheckCircleIcon, XCircleIcon, ChatBubbleLeftRightIcon, DocumentTextIcon, PhoneIcon, PlusIcon, PrinterIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate, todayIso, zonedIsoDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { formatPhone, phoneDigits, whenLabel } from "@/modules/crm/rules";
import { stageTone } from "@/modules/crm/labels";
import { KIT_MODES, STUDENT_STATUSES, type FeeSnapshot } from "@/modules/admissions/rules";
import { currentIdCard } from "@/modules/students/service";
import {
  DOCUMENT_STATUSES,
  documentChecklist,
  maskedIdProof,
  missingDocuments,
  sortTimeline,
  TIMELINE_ACTIONS,
  type TimelineItem,
} from "@/modules/students/rules";
import { Alert, Badge, ButtonLink, Card, cx, Field, PageHeader, Table, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { CertificateActions } from "@/components/certificates/certificate-actions";
import { checkEnrolments } from "@/modules/certificates/service";
import { issueOne } from "@/modules/certificates/actions";
import { StudentPasswordForm } from "./student-password-form";
import { FeesPanel, openInstalmentOptions } from "@/components/fees/fees-panel";
import { PaymentLinkAction, RefundAction, UpgradeAction } from "@/components/fees/fee-actions";
import { feeSummaries, refundable, studentFees } from "@/modules/fees/service";
import { instalmentBalance } from "@/modules/fees/rules";
import { razorpayConfigured } from "@/modules/payments/razorpay";
import { feeSnapshot as priceCourse } from "@/modules/admissions/rules";
import { toNumber } from "@/lib/money";
import {
  DocumentStatusActions,
  IdentityAction,
  ReissueIdCardAction,
  SignOutEverywhereAction,
  StatusAction,
  TransferAction,
  UploadDocumentAction,
} from "./student-actions";

export const metadata: Metadata = { title: "Student" };

const TABS = { overview: "Overview", fees: "Fees", certificates: "Certificates", documents: "Documents", timeline: "Timeline", access: "Portal & ID card" } as const;
type Tab = keyof typeof TABS;

/** Student profile (docs/modules/01-academy-management.md § 6): courses, documents, timeline, portal access and ID card. */
export default async function StudentPage({ params, searchParams }: PageProps<"/admin/students/[id]">) {
  const me = await requireStaff("students.view");
  const id = Number((await params).id);
  const sp = await searchParams;
  const tabParam: Tab = typeof sp.tab === "string" && sp.tab in TABS ? (sp.tab as Tab) : "overview";
  const seesFees = can(me, "fees.view");
  const seesCertificates = can(me, "certificates.view");
  const tab: Tab = (tabParam === "fees" && !seesFees) || (tabParam === "certificates" && !seesCertificates) ? "overview" : tabParam;
  const scope = branchScope(me);
  const s = Number.isInteger(id)
    ? await db.student.findFirst({
        where: { id, ...(scope && { branchId: { in: scope } }) },
        include: {
          branch: { select: { name: true } },
          enrolments: {
            orderBy: { createdAt: "desc" },
            include: {
              course: { select: { name: true } },
              batch: { select: { id: true, name: true, endDate: true } },
              admission: { include: { counsellor: { select: { name: true } } } },
              feePlan: { include: { instalments: true } },
            },
          },
          leads: { include: { stage: true, source: { select: { name: true } } } },
          documents: { orderBy: { createdAt: "asc" } },
        },
      })
    : null;
  if (!s) notFound();
  const settings = await getSettings();
  const now = new Date();
  const tz = settings.timezone;
  const editable = can(me, "students.edit");
  const academyLead = s.leads.find((l) => l.type === "ACADEMY");
  const checklist = documentChecklist(settings.admission_documents);
  const missing = missingDocuments(checklist, s.documents);
  const status = STUDENT_STATUSES[s.status];
  const admittedId = Number(sp.admitted) || null;
  const card = await currentIdCard(s.id);
  const fees = seesFees ? (await feeSummaries([s.id], tz)).get(s.id) : undefined;
  const receiptId = Number(sp.receipt) || null;
  const waitingApproval = sp.approval === "1";

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Students", href: "/admin/students" }, { label: s.name }]}
        title={s.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge tone={status.tone}>{status.label}</Badge>
            <span className="font-medium">{s.admissionNo}</span>
            <span className="text-gray-400">·</span>
            <a href={`tel:${s.phone}`} className="hover:text-primary-600">{formatPhone(s.phone)}</a>
            <span className="text-gray-400">·</span>
            <span>{s.branch.name}</span>
            {s.tags.map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
          </span>
        }
        actions={
          <>
            <ButtonLink href={`tel:${s.phone}`} variant="secondary" icon={PhoneIcon}>Call</ButtonLink>
            <ButtonLink href={`https://wa.me/${phoneDigits(s.phone)}`} target="_blank" variant="secondary" icon={ChatBubbleLeftRightIcon}>WhatsApp</ButtonLink>
            {editable && <StatusAction studentId={s.id} status={s.status} today={todayIso(tz)} />}
            {can(me, "admissions.edit") && (
              <ButtonLink href={academyLead ? `/admin/admissions/new?lead=${academyLead.id}` : "/admin/admissions/new"} icon={PlusIcon}>Add a course</ButtonLink>
            )}
          </>
        }
      />

      {admittedId && (
        <div className="mb-6">
          <Alert tone="green">
            Admitted. Admission no. {s.admissionNo}.{" "}
            <Link href={`/admin/print/admission/${admittedId}`} target="_blank" className="font-semibold underline">Print the admission slip</Link> and the{" "}
            <Link href={`/admin/print/id-card/${s.id}`} target="_blank" className="font-semibold underline">ID card</Link>.
            {receiptId && <> First payment received: <Link href={`/admin/print/receipt/${receiptId}`} target="_blank" className="font-semibold underline">print the receipt</Link>.</>}
            {waitingApproval && <> The discount is above your limit, so the admission waits for a manager&apos;s approval (Fees → Discount approvals). Take the first payment after it is approved.</>}
          </Alert>
        </div>
      )}
      {s.status === "ON_HOLD" && (
        <div className="mb-6">
          <Alert tone="amber">On hold{s.holdUntil ? ` until ${formatDay(isoDate(s.holdUntil), { year: true })}` : ""}{s.statusReason ? `: ${s.statusReason}` : "."}</Alert>
        </div>
      )}
      {s.status === "DROPPED" && (
        <div className="mb-6">
          <Alert>Dropped{s.statusChangedAt ? ` ${whenLabel(s.statusChangedAt, now, tz)}` : ""}{s.statusReason ? `: ${s.statusReason}` : "."}</Alert>
        </div>
      )}

      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-gray-200" aria-label="Student sections">
        {(Object.keys(TABS) as Tab[]).filter((t) => (t !== "fees" || seesFees) && (t !== "certificates" || seesCertificates)).map((t) => (
          <Link
            key={t}
            href={t === "overview" ? `/admin/students/${s.id}` : `/admin/students/${s.id}?tab=${t}`}
            aria-current={tab === t ? "page" : undefined}
            className={cx("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", tab === t ? "border-primary-600 text-primary-700" : "border-transparent text-gray-500 hover:text-gray-800")}
          >
            {TABS[t]}
            {t === "fees" && fees && fees.overdue > 0 && <span className="ml-1.5 rounded-full bg-red-100 px-1.5 text-xs text-red-700">due</span>}
            {t === "documents" && missing.length > 0 && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{missing.length}</span>}
          </Link>
        ))}
      </nav>

      {tab === "overview" && <Overview />}
      {tab === "fees" && <Fees />}
      {tab === "certificates" && <Certificates />}
      {tab === "documents" && <Documents />}
      {tab === "timeline" && <Timeline />}
      {tab === "access" && <Access />}
    </>
  );

  async function Overview() {
    const courseIds = [...new Set(s!.enrolments.filter((e) => e.status === "ACTIVE" || e.status === "ON_HOLD").map((e) => e.courseId))];
    const batches = editable && courseIds.length
      ? await db.batch.findMany({
          where: { courseId: { in: courseIds }, status: { in: ["PLANNED", "OPEN", "RUNNING"] }, ...(scope && { branchId: { in: scope } }) },
          orderBy: { startDate: "asc" },
          include: { _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } },
        })
      : [];
    const canUpgrade = can(me, "fees.edit");
    const [upgradeCourses, upgradeBatches] = canUpgrade && editable
      ? await Promise.all([
          db.course.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" } }),
          db.batch.findMany({ where: { status: { in: ["PLANNED", "OPEN", "RUNNING"] }, ...(scope && { branchId: { in: scope } }) }, orderBy: { startDate: "asc" }, include: { _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } }),
        ])
      : [[], []];
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {s!.enrolments.map((e) => {
            const f = e.feeSnapshot as unknown as FeeSnapshot;
            const others = batches.filter((b) => b.courseId === e.courseId && b.id !== e.batchId).map((b) => ({ id: b.id, name: b.name, seatsLeft: b.capacity - b._count.enrolments }));
            const canMove = editable && (e.status === "ACTIVE" || e.status === "ON_HOLD");
            return (
              <Card
                key={e.id}
                title={e.course.name}
                description={[e.batch?.name ?? "No batch yet", e.startDate && `starts ${formatDay(isoDate(e.startDate), { year: true })}`, KIT_MODES[e.kitMode]].filter(Boolean).join(" · ")}
                actions={
                  <div className="flex items-center gap-2">
                    {e.status !== "ACTIVE" && <Badge tone={e.status === "DROPPED" ? "red" : e.status === "COMPLETED" ? "blue" : "amber"}>{e.status.replace("_", " ").toLowerCase()}</Badge>}
                    {canMove && <TransferAction enrolmentId={e.id} batches={others} />}
                    {canMove && canUpgrade && e.feePlan && e.status !== "PENDING" && (
                      <UpgradeAction
                        enrolmentId={e.id}
                        currentTotal={toNumber(e.feePlan.total)}
                        courses={upgradeCourses.filter((c) => c.id !== e.courseId).map((c) => ({ id: c.id, name: c.name, total: priceCourse({ course: c, plan: null, kitMode: e.kitMode, discount: f.discount }).total }))}
                        batches={upgradeBatches.map((b) => ({ id: b.id, name: b.name, courseId: b.courseId, seatsLeft: b.capacity - b._count.enrolments }))}
                        today={todayIso(tz)}
                      />
                    )}
                    {e.admission && <ButtonLink href={`/admin/print/admission/${e.admission.id}`} target="_blank" variant="secondary" icon={PrinterIcon}>Slip</ButtonLink>}
                  </div>
                }
              >
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <div className="flex justify-between"><dt className="text-gray-500">Fee plan</dt><dd>{f.plan}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-500">Total</dt><dd className="font-semibold">{formatINR(f.total)}</dd></div>
                  {f.discount > 0 && (
                    <div className="flex justify-between"><dt className="text-gray-500">Discount</dt><dd>{formatINR(f.discount)}{f.discountReason ? ` (${f.discountReason})` : ""}</dd></div>
                  )}
                  {f.gst > 0 && <div className="flex justify-between"><dt className="text-gray-500">GST</dt><dd>{formatINR(f.gst)}</dd></div>}
                  <div className="flex justify-between"><dt className="text-gray-500">Counsellor</dt><dd>{e.admission?.counsellor?.name ?? "—"}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-500">Admitted</dt><dd>{e.admission ? whenLabel(e.admission.createdAt, now, tz) : "—"}</dd></div>
                </dl>
                {seesFees && e.feePlan && (() => {
                  const live = e.feePlan.status === "ACTIVE" ? e.feePlan.instalments.filter((i) => i.status !== "CANCELLED") : [];
                  const paid = live.reduce((a, i) => a + toNumber(i.paidAmount), 0);
                  const balance = live.reduce((a, i) => a + instalmentBalance({ amount: toNumber(i.amount), paidAmount: toNumber(i.paidAmount), lateFee: toNumber(i.lateFee), lateFeeWaived: i.lateFeeWaived }), 0);
                  return (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm">
                      {e.feePlan.status === "PENDING_APPROVAL" ? (
                        <span className="text-amber-700">Waiting for the discount approval. No seat or payment until then.</span>
                      ) : (
                        <span className="text-gray-600">Paid <span className="font-semibold text-gray-950">{formatINR(paid)}</span> · Balance <span className={balance > 0 ? "font-semibold text-gray-950" : "font-semibold text-green-700"}>{balance > 0 ? formatINR(balance) : "nil"}</span></span>
                      )}
                      <Link href={`/admin/students/${s!.id}?tab=fees`} className="font-semibold text-primary-600 hover:underline">Fees</Link>
                    </div>
                  );
                })()}
              </Card>
            );
          })}
          {!s!.enrolments.length && <Card><p className="text-sm text-gray-500">No courses yet.</p></Card>}
        </div>
        <div className="space-y-6">
          <Card title="Details">
            {s!.photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/admin/students/${s!.id}/file?photo`} alt={`Photo of ${s!.name}`} className="mb-4 size-24 rounded-lg object-cover ring-1 ring-gray-950/10" />
            )}
            <dl className="space-y-3 text-sm">
              {[
                ["Second phone", formatPhone(s!.altPhone)],
                ["Email", s!.email],
                ["Date of birth", s!.dob ? formatDay(isoDate(s!.dob), { year: true }) : null],
                ["City", [s!.city, s!.state, s!.pincode].filter(Boolean).join(", ")],
                ["Address", s!.address],
                ["ID proof", maskedIdProof(s!.idProofType, s!.idProofLast4)],
                ["Education", s!.education],
                ["Occupation", s!.occupation],
                ["Goal", s!.goals],
                ["Guardian", s!.guardianName ? `${s!.guardianName}${s!.guardianRelation ? ` (${s!.guardianRelation})` : ""} ${formatPhone(s!.guardianPhone)}` : null],
                ["WhatsApp messages", s!.whatsappConsent ? "Yes" : "No"],
                ["Photo consent", s!.photoConsent ? "Yes" : "No"],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k as string} className="flex justify-between gap-4"><dt className="text-gray-500">{k}</dt><dd className="text-right">{v}</dd></div>
                ))}
            </dl>
          </Card>
          {missing.length > 0 && (
            <Card title="Documents to collect">
              <p className="text-sm text-gray-600">{missing.join(", ")}</p>
              <Link href={`/admin/students/${s!.id}?tab=documents`} className="mt-3 inline-block text-sm font-semibold text-primary-600 hover:underline">Open documents</Link>
            </Card>
          )}
          {s!.leads.length > 0 && (
            <Card title="Enquiries">
              <ul className="space-y-2 text-sm">
                {s!.leads.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3">
                    <Link href={`/admin/enquiries/${l.id}`} className="hover:text-primary-600">{l.source.name} · {whenLabel(l.createdAt, now, tz)}</Link>
                    <Badge tone={stageTone(l.stage.color)}>{l.stage.name}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    );
  }

  async function Fees() {
    const [{ summary, credit }, options, avail] = await Promise.all([studentFees(s!.id, tz), openInstalmentOptions(s!.id, todayIso(tz)), refundable(db, s!.id)]);
    const canCollect = can(me, "fees.edit");
    const canRefund = can(me, "fees.delete");
    const suggested = summary.dueNow > 0 ? summary.dueNow : (options[0]?.balance ?? 0);
    const receipt = receiptId ? await db.receipt.findFirst({ where: { id: receiptId, studentId: s!.id } }) : null;
    return (
      <div className="space-y-6">
        {receipt && (
          <Alert tone="green">
            Payment saved. Receipt <span className="font-semibold">{receipt.number}</span> for {formatINR(receipt.amount)}.{" "}
            <Link href={`/admin/print/receipt/${receipt.id}`} target="_blank" className="font-semibold underline">Print the receipt</Link>
          </Alert>
        )}
        <Card
          title="Fees"
          description={summary.nextDue ? `Next due ${formatDay(summary.nextDue, { year: true })}` : summary.total > 0 ? "Fully paid." : undefined}
          actions={
            <div className="flex flex-wrap gap-2">
              {canCollect && <ButtonLink href={`/admin/fees/collect?student=${s!.id}`} icon={BanknotesIcon}>Take payment</ButtonLink>}
              {canCollect && <PaymentLinkAction studentId={s!.id} instalments={options} suggested={suggested} configured={razorpayConfigured()} />}
              {canRefund && (
                <RefundAction
                  studentId={s!.id}
                  refundable={avail.fees}
                  credit={credit}
                  enrolments={s!.enrolments.map((e) => ({ id: e.id, name: e.course.name }))}
                  policy={settings.refund_policy}
                />
              )}
            </div>
          }
        >
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
            {[
              ["Total", formatINR(summary.total)],
              ["Paid", formatINR(summary.paid)],
              ["Balance", formatINR(summary.balance)],
              ["Overdue", formatINR(summary.overdue)],
              ["Credit", formatINR(credit)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-gray-50 px-3 py-2">
                <dt className="text-xs text-gray-500">{k}</dt>
                <dd className={k === "Overdue" && summary.overdue > 0 ? "font-semibold text-red-600" : "font-semibold text-gray-950"}>{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <FeesPanel studentId={s!.id} studentName={s!.name} phone={s!.phone} tz={tz} canVoid={canRefund} canEdit={canCollect} />
      </div>
    );
  }

  async function Certificates() {
    const enrolments = s!.enrolments.filter((e) => e.status !== "PENDING");
    const [checks, certs] = await Promise.all([
      checkEnrolments(enrolments.map((e) => e.id), settings),
      db.certificate.findMany({ where: { studentId: s!.id }, orderBy: { issuedAt: "desc" }, include: { replaces: { select: { number: true } } } }),
    ]);
    const canIssue = can(me, "certificates.edit");
    const canOverride = can(me, "certificates.delete");
    return (
      <div className="space-y-6">
        {enrolments.map((e) => {
          const c = checks.get(e.id);
          const live = certs.find((x) => x.enrolmentId === e.id && !x.revokedAt);
          if (!c) return null;
          return (
            <Card
              key={e.id}
              title={e.course.name}
              description={e.batch ? e.batch.name : undefined}
              actions={
                <div className="flex flex-wrap gap-2">
                  {e.batch && <ButtonLink href={`/admin/batches/${e.batch.id}/assessments`} variant="secondary">Marks</ButtonLink>}
                  {canIssue && !live && (c.eligible || canOverride) && (
                    <ActionModal
                      label={c.eligible ? "Issue certificate" : "Issue anyway"}
                      variant={c.eligible ? "primary" : "secondary"}
                      title={`Certificate: ${e.course.name}`}
                      description={c.eligible ? "Issue the certificate now. The student is sent the link." : "Not every rule is met. Your reason is kept in the log."}
                      submitLabel="Issue"
                      action={issueOne.bind(null, e.id)}
                    >
                      {!c.eligible && (
                        <Field label="Reason" htmlFor={`reason-${e.id}`}>
                          <Textarea id={`reason-${e.id}`} name="reason" rows={2} required minLength={5} />
                        </Field>
                      )}
                    </ActionModal>
                  )}
                </div>
              }
            >
              <ul className="space-y-2">
                {c.checks.map((x) => (
                  <li key={x.key} className="flex items-start gap-2 text-sm">
                    {x.ok ? <CheckCircleIcon className="size-5 shrink-0 text-green-600" aria-label="Met" /> : <XCircleIcon className="size-5 shrink-0 text-red-500" aria-label="Missing" />}
                    <span>{x.label} <span className="text-gray-500">· {x.detail}</span></span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-gray-600">
                {c.assessments.total ? <>Weighted score <b>{c.assessments.percent ?? "—"}{c.assessments.percent !== null ? "%" : ""}</b>{c.grade && !c.assessments.pending.length ? <> · grade <b>{c.grade}</b></> : null}</> : "No assessments in this course."}
              </p>
            </Card>
          );
        })}
        <Table head={["Number", "Course", "Grade", "Issued", "Status", ""]} empty={certs.length ? undefined : "No certificates yet"}>
          {certs.map((c) => (
            <tr key={c.id} className="hover:bg-gray-50">
              <td>
                <span className="font-medium tabular-nums">{c.number}</span>
                {c.replaces && <p className="text-xs text-gray-500">Replaces {c.replaces.number}</p>}
              </td>
              <td className="text-gray-600">{(c.snapshot as { course: string }).course}</td>
              <td>{c.grade ?? "—"}</td>
              <td className="text-gray-600">{formatDay(zonedIsoDate(c.issuedAt, tz), { year: true })}</td>
              <td>
                {c.revokedAt ? <span title={c.revokeReason ?? undefined}><Badge tone="red">Revoked</Badge></span> : <Badge tone="green">Valid</Badge>}
                {c.handedOverAt && <p className="text-xs text-gray-500">Handed to {c.handedOverTo}</p>}
              </td>
              <td className="text-right"><CertificateActions c={c} canEdit={canIssue} canRevoke={canOverride} /></td>
            </tr>
          ))}
        </Table>
      </div>
    );
  }

  async function Documents() {
    const kinds = [...checklist, ...s!.documents.map((d) => d.kind).filter((k) => !checklist.some((c) => c.toLowerCase() === k.toLowerCase()))];
    const byKind = new Map(s!.documents.map((d) => [d.kind.toLowerCase(), d]));
    const admissions = s!.enrolments.map((e) => e.admission).filter((a) => a !== null);
    const verifierIds = [...new Set(s!.documents.map((d) => d.verifiedById).filter((x): x is number => !!x))];
    const verifiers = new Map((verifierIds.length ? await db.staff.findMany({ where: { id: { in: verifierIds } }, select: { id: true, name: true } }) : []).map((x) => [x.id, x.name]));
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card title="Documents" description="Private: only staff who can see this student can open them." actions={editable && <UploadDocumentAction studentId={s!.id} label="Add other" />} bodyClassName="p-0">
          <ul className="divide-y divide-gray-950/5">
            {kinds.map((kind) => {
              const d = byKind.get(kind.toLowerCase());
              const st = DOCUMENT_STATUSES[d?.status ?? "TO_COLLECT"];
              return (
                <li key={kind} className="flex flex-wrap items-center gap-3 px-6 py-3">
                  <DocumentTextIcon className="size-5 shrink-0 text-gray-400" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-950">{kind}</p>
                    {d?.file && (
                      <p className="truncate text-xs text-gray-500">
                        <a href={`/admin/students/${s!.id}/file?doc=${d.id}`} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline">{d.fileName ?? "Open file"}</a>
                        {d.status === "VERIFIED" && d.verifiedAt && ` · verified by ${verifiers.get(d.verifiedById ?? 0) ?? "staff"} ${whenLabel(d.verifiedAt, now, tz)}`}
                      </p>
                    )}
                  </div>
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {editable && (
                    <div className="flex gap-1">
                      <UploadDocumentAction studentId={s!.id} kind={kind} label={d?.file ? "Replace" : "Upload"} />
                      {d && <DocumentStatusActions documentId={d.id} kind={kind} status={d.status} />}
                    </div>
                  )}
                </li>
              );
            })}
            {!kinds.length && <li className="px-6 py-4 text-sm text-gray-500">No documents. Set the checklist in Settings → Admissions.</li>}
          </ul>
        </Card>
        <div className="space-y-6">
          <Card title="Photo and ID proof" actions={editable && <IdentityAction studentId={s!.id} idProofType={s!.idProofType} />}>
            <div className="flex items-center gap-4">
              {s!.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/admin/students/${s!.id}/file?photo`} alt={`Photo of ${s!.name}`} className="size-20 rounded-lg object-cover ring-1 ring-gray-950/10" />
              ) : (
                <div className="grid size-20 place-items-center rounded-lg bg-gray-100 text-xs text-gray-400">No photo</div>
              )}
              <p className="text-sm text-gray-700">{maskedIdProof(s!.idProofType, s!.idProofLast4) ?? "No ID proof on record"}</p>
            </div>
          </Card>
          <Card title="Consent">
            {admissions.length ? (
              <ul className="space-y-4 text-sm">
                {admissions.map((a) => (
                  <li key={a.id} className="space-y-1">
                    <p className="font-medium text-gray-950">Admission {whenLabel(a.createdAt, now, tz)}</p>
                    <p className="text-gray-600">
                      {a.consentAt ? `Agreed to the terms${a.termsVersion ? ` (version ${a.termsVersion})` : ""}, ${a.consentMethod === "paper" ? "signed on the printed form" : "signed on screen"}.` : "No consent recorded (admitted before consent was asked)."}
                    </p>
                    {a.consentSignature && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/admin/students/${s!.id}/file?signature=${a.id}`} alt="Student's signature" className="h-16 rounded bg-white ring-1 ring-gray-950/10" />
                    )}
                  </li>
                ))}
                <li className="text-gray-600">WhatsApp messages: {s!.whatsappConsent ? "yes" : "no"} · Photos for marketing: {s!.photoConsent ? "yes" : "no"}</li>
              </ul>
            ) : (
              <p className="text-sm text-gray-500">No admissions.</p>
            )}
          </Card>
        </div>
      </div>
    );
  }

  async function Timeline() {
    const admissionIds = s!.enrolments.flatMap((e) => (e.admission ? [e.admission.id] : []));
    const leadIds = s!.leads.map((l) => l.id);
    const [logs, activities] = await Promise.all([
      db.auditLog.findMany({
        where: { OR: [{ entity: "student", entityId: s!.id }, { studentId: s!.id }, ...(admissionIds.length ? [{ entity: "admission", entityId: { in: admissionIds } }] : [])] },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      leadIds.length ? db.leadActivity.findMany({ where: { leadId: { in: leadIds } }, orderBy: { createdAt: "desc" }, take: 100, include: { staff: { select: { name: true } } } }) : [],
    ]);
    const staffIds = [...new Set(logs.map((l) => l.staffId).filter((x): x is number => !!x))];
    const names = new Map((staffIds.length ? await db.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : []).map((x) => [x.id, x.name]));
    const items: TimelineItem[] = [
      ...s!.leads.map((l) => ({ at: l.createdAt, kind: "enquiry", title: `Enquired (${l.source.name})` })),
      ...activities.map((a) => ({ at: a.createdAt, kind: "enquiry", title: `Enquiry: ${a.kind.toLowerCase().replace("_", " ")}`, body: a.body, by: a.staff?.name })),
      ...logs.map((l) => ({ at: l.createdAt, kind: l.action, title: TIMELINE_ACTIONS[l.action] ?? l.action, body: describeChanges(l.changes), by: l.staffId ? names.get(l.staffId) : l.studentId ? s!.name : null })),
    ];
    const sorted = sortTimeline(items);
    return (
      <Card bodyClassName="p-0">
        <ol className="divide-y divide-gray-950/5">
          {sorted.map((x, i) => (
            <li key={i} className="flex gap-4 px-6 py-3">
              <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", x.kind === "enquiry" ? "bg-gray-300" : x.kind.startsWith("admission") ? "bg-green-500" : "bg-primary-500")} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-gray-950">{x.title}</p>
                {x.body && <p className="mt-0.5 whitespace-pre-line text-sm text-gray-600">{x.body}</p>}
                <p className="mt-0.5 text-xs text-gray-500">{[whenLabel(x.at, now, tz), x.by].filter(Boolean).join(" · ")}</p>
              </div>
            </li>
          ))}
          {!sorted.length && <li className="px-6 py-4 text-sm text-gray-500">Nothing yet.</li>}
        </ol>
      </Card>
    );
  }

  async function Access() {
    const sessions = await db.session.findMany({ where: { studentId: s!.id, kind: "STUDENT", expiresAt: { gt: now } }, orderBy: { lastSeenAt: "desc" } });
    return (
      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="ID card"
          description="A printed card with the student's name, admission number and course details."
          actions={editable && <ReissueIdCardAction studentId={s!.id} first={!card} />}
        >
          {card ? (
            <div className="space-y-3 text-sm text-gray-600">
              <p>Issued {whenLabel(card.row.createdAt, now, tz)}{card.row.validUntil ? `, valid until ${formatDay(isoDate(card.row.validUntil), { year: true })}` : ""}.</p>
              <ButtonLink href={`/admin/print/id-card/${s!.id}`} target="_blank" variant="secondary" icon={PrinterIcon}>Print ID card</ButtonLink>
            </div>
          ) : (
            <p className="text-sm text-gray-500">No ID card yet.</p>
          )}
        </Card>

        <Card title="Signed-in devices" actions={editable && sessions.length > 0 && <SignOutEverywhereAction studentId={s!.id} />}>
          {sessions.length ? (
            <ul className="divide-y divide-gray-950/5 text-sm">
              {sessions.map((x) => (
                <li key={x.id} className="flex justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <span>{x.deviceLabel ?? "Browser"} <span className="text-gray-500">· {x.method.toLowerCase().replace("_", " ")}</span></span>
                  <span className="text-gray-500">{whenLabel(x.lastSeenAt, now, tz)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-500">Not signed in anywhere.</p>
          )}
        </Card>

        {editable && (
          <Card title="Portal password" description="Optional. Students normally sign in with their phone number and a code. Only set a password the student has received privately.">
            <StudentPasswordForm studentId={s!.id} />
          </Card>
        )}
      </div>
    );
  }
}

/** Audit changes as a short line: "status: ACTIVE → ON_HOLD · reason: …". */
function describeChanges(changes: unknown): string | null {
  if (!changes || typeof changes !== "object") return null;
  const parts = Object.entries(changes as Record<string, unknown>)
    .filter(([k]) => k !== "enrolmentId")
    .map(([k, v]) => {
      const label = k.replace(/([A-Z])/g, " $1").toLowerCase();
      if (Array.isArray(v) && v.length === 2) return `${label}: ${fmt(v[0])} → ${fmt(v[1])}`;
      return `${label}: ${fmt(v)}`;
    });
  return parts.length ? parts.join(" · ") : null;
}

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number") return v.toLocaleString("en-IN");
  if (typeof v === "string") return v.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  return JSON.stringify(v);
}
