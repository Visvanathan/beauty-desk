import type { Metadata } from "next";
import { requireStaff } from "@/modules/team/access";
import { PageHeader } from "@/components/ui";
import { BranchForm } from "../branch-form";

export const metadata: Metadata = { title: "Add branch" };

export default async function NewBranchPage() {
  await requireStaff("settings.edit");
  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Branches", href: "/admin/settings/branches" }, { label: "Add" }]} title="Add branch" />
      <BranchForm />
    </>
  );
}
