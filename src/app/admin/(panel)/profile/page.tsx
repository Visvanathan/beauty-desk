import type { Metadata } from "next";
import { requireStaff } from "@/modules/team/access";
import { PageHeader } from "@/components/ui";
import { PasswordForm, ProfileForm } from "./forms";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const admin = await requireStaff();
  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Account" }]} title="Profile" description={`Signed in as ${admin.role.name}.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileForm name={admin.name} phone={admin.phone} email={admin.email} />
        <PasswordForm />
      </div>
    </>
  );
}
