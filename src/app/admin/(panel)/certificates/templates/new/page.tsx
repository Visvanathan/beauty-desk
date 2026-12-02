import type { Metadata } from "next";
import { requireStaff } from "@/modules/team/access";
import { PageHeader } from "@/components/ui";
import { TemplateDesigner } from "../template-designer";

export const metadata: Metadata = { title: "New certificate template" };

export default async function NewTemplatePage() {
  await requireStaff("certificates.edit");
  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Certificates", href: "/admin/certificates" }, { label: "Templates", href: "/admin/certificates/templates" }, { label: "New" }]} title="New template" />
      <TemplateDesigner />
    </>
  );
}
