import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TrashIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { templateFields } from "@/modules/certificates/service";
import { deleteTemplate } from "@/modules/certificates/actions";
import { Alert, PageHeader } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { TemplateDesigner } from "../template-designer";

export const metadata: Metadata = { title: "Certificate template" };

export default async function TemplatePage({ params, searchParams }: PageProps<"/admin/certificates/templates/[id]">) {
  const me = await requireStaff("certificates.view");
  const id = Number((await params).id);
  const t = Number.isInteger(id) ? await db.certificateTemplate.findUnique({ where: { id }, include: { _count: { select: { certificates: true } } } }) : null;
  if (!t) notFound();
  const created = (await searchParams).created === "1";
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Certificates", href: "/admin/certificates" }, { label: "Templates", href: "/admin/certificates/templates" }, { label: t.name }]}
        title={t.name}
        description={`${t._count.certificates} certificate${t._count.certificates === 1 ? "" : "s"} issued on this template`}
        actions={
          can(me, "certificates.delete") &&
          !t._count.certificates && <ActionModal label="Delete" icon={<TrashIcon />} title={`Delete “${t.name}”?`} description="Courses using it fall back to the default template." submitLabel="Delete" submitVariant="danger" action={deleteTemplate.bind(null, t.id)} />
        }
      />
      {created && <div className="mb-6"><Alert tone="green">Template created. Choose it for a course in the course editor → Assessments, or tick “Default template”.</Alert></div>}
      {t._count.certificates > 0 && <div className="mb-6"><Alert tone="amber">Certificates already issued print on this template, so changes show on them too when they are printed again.</Alert></div>}
      <TemplateDesigner
        readOnly={!can(me, "certificates.edit")}
        template={{ id: t.id, name: t.name, orientation: t.orientation, background: t.background, founderSignature: t.founderSignature, isDefault: t.isDefault, fields: templateFields(t.fields) }}
      />
    </>
  );
}
