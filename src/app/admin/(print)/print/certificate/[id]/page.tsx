import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { certificateValues, templateFields } from "@/modules/certificates/service";
import { DEFAULT_FIELDS } from "@/modules/certificates/rules";
import { CertificatePrint } from "@/components/certificates/certificate-print";

export const metadata: Metadata = { title: "Certificate", robots: { index: false } };

/** A certificate on A4 for printing or Save as PDF (docs/modules/01-academy-management.md § 9 Issue). */
export default async function CertificatePrintPage({ params }: PageProps<"/admin/print/certificate/[id]">) {
  const me = await requireStaff("certificates.view");
  const id = Number((await params).id);
  const scope = branchScope(me);
  const c = Number.isInteger(id) ? await db.certificate.findFirst({ where: { id, ...(scope && { branchId: { in: scope } }) }, include: { template: true } }) : null;
  if (!c) notFound();
  const settings = await getSettings();
  const values = await certificateValues(c, settings, c.template?.founderSignature ?? null);
  return (
    <CertificatePrint
      toolbar={
        <>
          <span className="font-semibold">Certificate {c.number}</span>
          {c.revokedAt && <span className="rounded bg-red-600 px-2 py-0.5 font-semibold">Revoked</span>}
          <span className="text-gray-400">Press Ctrl + P (Save as PDF), with background graphics on.</span>
        </>
      }
      background={c.template?.background ?? null}
      orientation={c.template?.orientation ?? "LANDSCAPE"}
      fields={c.template ? templateFields(c.template.fields) : DEFAULT_FIELDS}
      values={values}
      revoked={!!c.revokedAt}
    />
  );
}
