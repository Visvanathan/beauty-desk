import { BRIDAL_PIPELINE_ON } from "@/modules/crm/labels";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { assignableStaff, canAssign } from "@/modules/crm/service";
import { PageHeader } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { enquiriesNav } from "../nav";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import enquiries" };

/** CSV import (docs/modules/03-enquiries-crm.md § 3): event lists, old spreadsheets, lead lists from partners. Managers only. */
export default async function ImportPage() {
  const me = await requireStaff("enquiries.edit");
  if (!canAssign(me)) forbidden();
  const [settings, sources, staff] = await Promise.all([
    getSettings(),
    db.leadSource.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    assignableStaff(),
  ]);
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Enquiries", href: "/admin/enquiries" }, { label: "Import" }]}
        title="Import enquiries"
        description="Add leads from a spreadsheet: a college fest list, an old Excel sheet, leads from a partner. Numbers that already have a lead are never added twice."
      />
      <ClusterLayout items={enquiriesNav(me)}>
        <ImportForm sources={sources} staff={staff.map((s) => ({ id: s.id, name: s.name }))} bridalOn={BRIDAL_PIPELINE_ON && settings.feature_parlour} today={todayIso(settings.timezone)} />
      </ClusterLayout>
    </>
  );
}
