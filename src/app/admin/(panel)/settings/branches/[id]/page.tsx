import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import { PageHeader } from "@/components/ui";
import { BranchForm } from "../branch-form";

export const metadata: Metadata = { title: "Edit branch" };

export default async function EditBranchPage({ params }: PageProps<"/admin/settings/branches/[id]">) {
  await requireStaff("settings.edit");
  const id = Number((await params).id);
  const b = Number.isInteger(id) ? await db.branch.findUnique({ where: { id } }) : null;
  if (!b) notFound();

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Branches", href: "/admin/settings/branches" }, { label: b.name }]} title={`Edit ${b.name}`} />
      <BranchForm
        branch={{
          id: b.id,
          name: b.name,
          code: b.code,
          address: b.address,
          phone: b.phone,
          whatsapp: b.whatsapp,
          email: b.email,
          gstin: b.gstin,
          lat: b.lat?.toString() ?? null,
          lng: b.lng?.toString() ?? null,
          attendanceRadiusM: b.attendanceRadiusM,
          hasAcademy: b.hasAcademy,
          hasParlour: b.hasParlour,
          isActive: b.isActive,
          sortOrder: b.sortOrder,
        }}
      />
    </>
  );
}
