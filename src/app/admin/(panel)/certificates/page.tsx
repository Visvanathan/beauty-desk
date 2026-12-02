import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircleIcon, DocumentCheckIcon, XCircleIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { BATCH_STATUS } from "@/modules/batches/labels";
import { checkEnrolments } from "@/modules/certificates/service";
import { issueBatch, issueOne } from "@/modules/certificates/actions";
import { Alert, Badge, Field, PageHeader, Table, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { CERTIFICATES_NAV } from "./nav";

export const metadata: Metadata = { title: "Certificates" };

/**
 * Certificates → Eligible (docs/modules/01-academy-management.md § 9): pick a batch, see each student's
 * rules with a tick or what is missing, issue one or every eligible student at once.
 */
export default async function CertificatesPage({ searchParams }: PageProps<"/admin/certificates">) {
  const me = await requireStaff("certificates.view");
  const sp = await searchParams;
  const batchId = Number(sp.batch) || null;
  const batches = await db.batch.findMany({
    where: { ...batchWhere(me), status: { in: ["RUNNING", "COMPLETED"] } },
    orderBy: [{ status: "desc" }, { endDate: "desc" }],
    select: {
      id: true,
      name: true,
      status: true,
      endDate: true,
      course: { select: { name: true } },
      _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "COMPLETED"] } } } } },
    },
  });
  const issuedBy = new Map<number, number>();
  for (const c of await db.certificate.findMany({ where: { revokedAt: null, enrolment: { batchId: { in: batches.map((b) => b.id) } } }, select: { enrolment: { select: { batchId: true } } } })) {
    const b = c.enrolment.batchId!;
    issuedBy.set(b, (issuedBy.get(b) ?? 0) + 1);
  }
  const batch = batchId ? await db.batch.findFirst({ where: { id: batchId, ...batchWhere(me) }, select: { id: true, name: true, course: { select: { id: true, name: true } } } }) : null;

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Certificates" }]} title={batch ? batch.name : "Certificates"} description={batch ? batch.course.name : "Pick a batch to see who can get a certificate."} />
      <ClusterLayout items={CERTIFICATES_NAV}>{batch ? <BatchList /> : <Batches />}</ClusterLayout>
    </>
  );

  function Batches() {
    return (
      <Table head={["Batch", "Status", "Ends", "Students", "Issued", ""]} empty={batches.length ? undefined : "No running or completed batches"} emptyText="Certificates are issued from a batch once it is running." emptyIcon={DocumentCheckIcon}>
        {batches.map((b) => (
          <tr key={b.id} className="hover:bg-gray-50">
            <td>
              <Link href={`/admin/certificates?batch=${b.id}`} className="font-medium hover:text-primary-600">{b.name}</Link>
              <p className="text-xs text-gray-500">{b.course.name}</p>
            </td>
            <td><Badge tone={BATCH_STATUS[b.status].tone}>{BATCH_STATUS[b.status].label}</Badge></td>
            <td className="text-gray-600">{b.endDate ? formatDay(isoDate(b.endDate), { year: true }) : "—"}</td>
            <td className="tabular-nums">{b._count.enrolments}</td>
            <td className="tabular-nums">{issuedBy.get(b.id) ?? 0}</td>
            <td className="text-right"><Link href={`/admin/certificates?batch=${b.id}`} className="text-sm font-semibold text-primary-600 hover:underline">Open</Link></td>
          </tr>
        ))}
      </Table>
    );
  }

  async function BatchList() {
    const settings = await getSettings();
    const enrolments = await db.enrolment.findMany({
      where: { batchId: batch!.id, status: { in: ["ACTIVE", "COMPLETED", "ON_HOLD"] } },
      orderBy: { student: { name: "asc" } },
      select: { id: true, student: { select: { id: true, name: true, admissionNo: true } }, certificates: { where: { revokedAt: null }, select: { id: true, number: true } } },
    });
    const checks = await checkEnrolments(enrolments.map((e) => e.id), settings);
    const canIssue = can(me, "certificates.edit");
    const canOverride = can(me, "certificates.delete");
    const ready = enrolments.filter((e) => !e.certificates.length && checks.get(e.id)?.eligible).length;
    const issued = enrolments.filter((e) => e.certificates.length).length;

    return (
      <>
        {ready > 0 && <Alert tone="green">{ready} student{ready === 1 ? " is" : "s are"} eligible and waiting for a certificate.</Alert>}
        <Table
          head={["Student", "Rules", "Grade", "Certificate", ""]}
          empty={enrolments.length ? undefined : "No students in this batch"}
          toolbar={
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-600"><b>{issued}</b> issued · <b>{ready}</b> ready · <b>{enrolments.length - issued - ready}</b> not eligible yet</p>
              <div className="flex gap-2">
                <Link href={`/admin/batches/${batch!.id}/assessments`} className="rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ring-gray-950/10 hover:bg-gray-50">Marks</Link>
                {canIssue && ready > 0 && (
                  <ActionModal label={`Issue ${ready} certificate${ready === 1 ? "" : "s"}`} icon={<DocumentCheckIcon />} variant="primary" title="Issue certificates?" description={`Every eligible student without a certificate gets one now, numbered from the series, and is sent the link. Students who aren't eligible are skipped.`} submitLabel="Issue" action={issueBatch.bind(null, batch!.id)} />
                )}
              </div>
            </div>
          }
        >
          {enrolments.map((e) => {
            const c = checks.get(e.id)!;
            const cert = e.certificates[0];
            return (
              <tr key={e.id} className="align-top hover:bg-gray-50">
                <td>
                  <Link href={`/admin/students/${e.student.id}?tab=certificates`} className="font-medium hover:text-primary-600">{e.student.name}</Link>
                  <p className="text-xs text-gray-500">{e.student.admissionNo}</p>
                </td>
                <td className="whitespace-normal">
                  <ul className="space-y-1">
                    {c.checks.filter((x) => x.key !== "status" || !x.ok).map((x) => (
                      <li key={x.key} className="flex items-start gap-1.5 text-xs">
                        {x.ok ? <CheckCircleIcon className="size-4 shrink-0 text-green-600" aria-label="Met" /> : <XCircleIcon className="size-4 shrink-0 text-red-500" aria-label="Missing" />}
                        <span className={x.ok ? "text-gray-600" : "text-gray-900"}>{x.label}: <span className="text-gray-500">{x.detail}</span></span>
                      </li>
                    ))}
                  </ul>
                </td>
                <td>{c.grade ? <Badge tone="green">{c.grade}</Badge> : <span className="text-gray-400">—</span>}</td>
                <td>{cert ? <Link href={`/admin/print/certificate/${cert.id}`} target="_blank" className="font-medium text-primary-600 hover:underline">{cert.number}</Link> : c.eligible ? <Badge tone="green">Ready</Badge> : <Badge tone="amber">Not yet</Badge>}</td>
                <td className="text-right">
                  {canIssue && !cert && (c.eligible || canOverride) && (
                    <ActionModal
                      label={c.eligible ? "Issue" : "Issue anyway"}
                      variant={c.eligible ? "secondary" : "ghost"}
                      title={`Certificate for ${e.student.name}`}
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
                </td>
              </tr>
            );
          })}
        </Table>
      </>
    );
  }
}
