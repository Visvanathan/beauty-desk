import type { Metadata } from "next";
import Link from "next/link";
import { CheckBadgeIcon, XCircleIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/auth/tokens";
import { formatDay, zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { isCertificateCode } from "@/modules/certificates/codes";
import { certificateValues, templateFields, type CertificateSnapshot } from "@/modules/certificates/service";
import { DEFAULT_FIELDS } from "@/modules/certificates/rules";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { CertificatePrint } from "@/components/certificates/certificate-print";

export const metadata: Metadata = { title: "Certificate", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Public certificate check (/verify/<code>, printed on every certificate and sent to the student).
 * Shows whether it is genuine, revoked or replaced. A valid one can be opened and printed (?view=1):
 * that is how the student downloads it.
 */
export default async function VerifyCertificatePage({ params, searchParams }: PageProps<"/verify/[code]">) {
  const code = (await params).code;
  const view = (await searchParams).view === "1";
  const settings = await getSettings();
  const c = isCertificateCode(code)
    ? await db.certificate.findUnique({ where: { codeHash: hashToken(code) }, include: { template: true, replacedBy: { select: { number: true } } } })
    : null;
  const tz = settings.timezone;

  if (c && !c.revokedAt && view) {
    const values = await certificateValues(c, settings, c.template?.founderSignature ?? null);
    return (
      <CertificatePrint
        toolbar={
          <>
            <Link href={`/verify/${code}`} className="rounded-md px-2 py-1 hover:bg-white/10">← Back</Link>
            <span className="font-semibold">Certificate {c.number}</span>
            <span className="text-gray-400">Press Ctrl + P and choose Save as PDF to download it.</span>
          </>
        }
        background={c.template?.background ?? null}
        orientation={c.template?.orientation ?? "LANDSCAPE"}
        fields={c.template ? templateFields(c.template.fields) : DEFAULT_FIELDS}
        values={values}
      />
    );
  }
  const snap = c?.snapshot as CertificateSnapshot | undefined;

  return (
    <main className="min-h-screen bg-surface px-5 py-8 text-ink">
      <BrandStyle settings={settings} />
      <div className="mx-auto max-w-md">
        <Link href="/">
          <Wordmark name={settings.academy_name} logo={settings.logo} caption="" />
        </Link>
        <section className="mt-8 rounded-3xl border border-line bg-card p-7 shadow-soft">
          {!c || !snap ? (
            <>
              <XCircleIcon className="size-10 text-red-600" aria-hidden />
              <h1 className="mt-3 text-2xl font-semibold text-secondary">Certificate not found</h1>
              <p className="mt-3 text-sm leading-6 text-muted">This link isn&apos;t a certificate from {settings.academy_name}. Check the link, or ask the academy.</p>
            </>
          ) : (
            <>
              {c.revokedAt ? <XCircleIcon className="size-10 text-red-600" aria-hidden /> : <CheckBadgeIcon className="size-10 text-green-600" aria-hidden />}
              <h1 className="mt-3 text-2xl font-semibold text-secondary">{c.revokedAt ? (c.replacedBy ? "This certificate was replaced" : "This certificate was revoked") : "Genuine certificate"}</h1>
              {c.revokedAt && (
                <p className="mt-2 text-sm text-muted">
                  {c.replacedBy ? `It was replaced by certificate ${c.replacedBy.number} on ` : "It is no longer valid since "}
                  {formatDay(zonedIsoDate(c.revokedAt, tz), { year: true })}.
                </p>
              )}
              <dl className="mt-6 space-y-3 text-sm">
                {[
                  ["Certificate", c.number],
                  ["Awarded to", snap.studentName],
                  ["Course", snap.course],
                  ...(c.grade ? [["Grade", c.grade]] : []),
                  ["Issued", formatDay(zonedIsoDate(c.issuedAt, tz), { year: true })],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 border-b border-line pb-3 last:border-0">
                    <dt className="text-muted">{k}</dt>
                    <dd className="text-right font-semibold text-secondary">{v}</dd>
                  </div>
                ))}
              </dl>
              {!c.revokedAt && (
                <Link href={`/verify/${code}?view=1`} className="mt-6 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700">View &amp; download</Link>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
