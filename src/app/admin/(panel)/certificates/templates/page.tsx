import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon, SwatchIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { templateFields } from "@/modules/certificates/service";
import { FIELD_KEYS } from "@/modules/certificates/rules";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { CertificateSheet } from "@/components/certificates/certificate-sheet";
import { CERTIFICATES_NAV } from "../nav";

export const metadata: Metadata = { title: "Certificate templates" };

const SAMPLES = Object.fromEntries(Object.entries(FIELD_KEYS).map(([k, v]) => [k, v.sample]));

/** Certificates → Templates: every design with a small preview, the courses using it and its certificates. */
export default async function TemplatesPage() {
  const me = await requireStaff("certificates.view");
  const templates = await db.certificateTemplate.findMany({ orderBy: [{ isDefault: "desc" }, { name: "asc" }], include: { _count: { select: { courses: true, certificates: true } } } });
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Certificates", href: "/admin/certificates" }, { label: "Templates" }]}
        title="Templates"
        actions={can(me, "certificates.edit") && <ButtonLink href="/admin/certificates/templates/new" icon={PlusIcon}>New template</ButtonLink>}
      />
      <ClusterLayout items={CERTIFICATES_NAV}>
        {templates.length === 0 ? (
          <Card><EmptyState icon={SwatchIcon} title="No templates yet" text="Make one: upload your certificate background and place the fields on it." /></Card>
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2">
            {templates.map((t) => (
              <li key={t.id}>
                <Link href={`/admin/certificates/templates/${t.id}`} className="block overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-950/5 hover:ring-primary-500">
                  <CertificateSheet background={t.background} orientation={t.orientation} fields={templateFields(t.fields)} values={{ ...SAMPLES, founder_signature: t.founderSignature ?? "" }} className={t.orientation === "PORTRAIT" ? "mx-auto w-1/2" : ""} />
                  <div className="flex items-center justify-between gap-3 border-t border-gray-950/5 px-4 py-3">
                    <div>
                      <p className="font-semibold">{t.name}</p>
                      <p className="text-xs text-gray-500">{t._count.courses} course{t._count.courses === 1 ? "" : "s"} · {t._count.certificates} issued</p>
                    </div>
                    {t.isDefault && <Badge tone="brand">Default</Badge>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </ClusterLayout>
    </>
  );
}
