import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircleIcon, DocumentCheckIcon, XCircleIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, zonedIsoDate } from "@/lib/dates";
import { readSession } from "@/lib/auth/session";
import { toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { isBlockedStatus } from "@/modules/students/rules";
import { studentLogout } from "@/modules/students/login-actions";
import { certificateCode } from "@/modules/certificates/codes";
import { checkEnrolments } from "@/modules/certificates/service";
import { PORTAL_NAV, PortalShell } from "../portal-shell";

export const metadata: Metadata = { title: "My certificates", robots: { index: false, follow: false } };

/**
 * The student's marks and certificates (docs/modules/01-academy-management.md § 9–10): each course's
 * assessments with marks, remarks and photos, what is still needed for the certificate, and the
 * certificate itself to view and download.
 */
export default async function PortalCertificatesPage() {
  const session = await readSession("STUDENT");
  if (!session?.studentId) redirect("/login");
  const student = await db.student.findUnique({ where: { id: session.studentId }, select: { id: true, status: true } });
  if (!student || isBlockedStatus(student.status)) redirect("/login");
  const settings = await getSettings();
  const enrolments = await db.enrolment.findMany({
    where: { studentId: student.id, status: { notIn: ["PENDING", "TRANSFERRED"] } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      course: { select: { name: true, assessmentPlans: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, maxMarks: true, passMarks: true } } } },
      results: { select: { planId: true, marks: true, remarks: true, photos: true } },
      certificates: { where: { revokedAt: null }, select: { id: true, number: true, nonce: true, grade: true, issuedAt: true } },
    },
  });
  const checks = await checkEnrolments(enrolments.map((e) => e.id), settings);

  return (
    <PortalShell settings={settings} caption="Student portal" logout={studentLogout} nav={PORTAL_NAV} active="/portal/certificates">
      <h1 className="font-serif text-5xl font-semibold text-secondary">Marks & certificates</h1>
      <p className="mt-2 text-[15px] text-muted">Your assessment marks, your trainer&apos;s remarks and your certificates.</p>

      {enrolments.length === 0 && <p className="mt-8 rounded-3xl border border-line bg-card px-6 py-5 text-sm text-muted">No courses yet.</p>}

      {enrolments.map((e) => {
        const cert = e.certificates[0];
        const check = checks.get(e.id);
        return (
          <section key={e.id} className="mt-10">
            <h2 className="text-lg font-semibold text-secondary">{e.course.name}</h2>

            {cert ? (
              <div className="mt-4 flex flex-wrap items-center gap-5 rounded-3xl bg-secondary p-7 text-on-dark">
                <DocumentCheckIcon className="size-12 shrink-0 text-white" />
                <div className="min-w-0 flex-1">
                  <p className="font-serif text-2xl font-semibold text-white">Your certificate is ready</p>
                  <p className="mt-1 text-sm text-on-dark-muted">
                    {cert.number}{cert.grade ? ` · Grade ${cert.grade}` : ""} · issued {formatDay(zonedIsoDate(cert.issuedAt, settings.timezone), { year: true })}
                  </p>
                </div>
                <Link href={`/verify/${certificateCode(cert.nonce)}?view=1`} className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-secondary hover:bg-accent">View &amp; download</Link>
              </div>
            ) : (
              check && (
                <div className="mt-4 rounded-3xl border border-line bg-card p-7">
                  <p className="font-semibold text-secondary">{check.eligible ? "You've met every requirement. The academy will issue your certificate soon." : "For your certificate"}</p>
                  <ul className="mt-3 space-y-2">
                    {check.checks.filter((x) => x.key !== "status").map((x) => (
                      <li key={x.key} className="flex items-start gap-2 text-sm">
                        {x.ok ? <CheckCircleIcon className="size-5 shrink-0 text-success" /> : <XCircleIcon className="size-5 shrink-0 text-muted" />}
                        <span className="text-secondary">{x.label} <span className="text-muted">· {x.detail}</span></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            )}

            {e.course.assessmentPlans.length > 0 && (
              <ul className="mt-4 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-card">
                {e.course.assessmentPlans.map((p) => {
                  const r = e.results.find((x) => x.planId === p.id);
                  const m = r?.marks === null || r?.marks === undefined ? null : toNumber(r.marks);
                  return (
                    <li key={p.id} className="px-6 py-4">
                      <div className="flex flex-wrap items-center gap-4">
                        <p className="min-w-0 flex-1 font-medium text-secondary">{p.name}</p>
                        <p className={`text-sm font-semibold ${r && (m === null || m < p.passMarks) ? "text-danger" : "text-secondary"}`}>{!r ? <span className="font-normal text-muted">Not marked yet</span> : m === null ? "Absent" : `${m} / ${p.maxMarks}`}</p>
                      </div>
                      {r?.remarks && <p className="mt-1 text-sm text-muted">“{r.remarks}”</p>}
                      {!!r?.photos.length && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {r.photos.map((u) => (
                            <a key={u} href={u} target="_blank" rel="noreferrer">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={u} alt={`Your work for ${p.name}`} className="size-20 rounded-xl object-cover" />
                            </a>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </PortalShell>
  );
}
