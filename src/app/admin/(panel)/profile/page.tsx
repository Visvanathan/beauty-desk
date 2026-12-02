import type { Metadata } from "next";
import { requireStaff } from "@/modules/team/access";
import { PageHeader } from "@/components/ui";
import { PasswordForm, ProfileForm } from "./forms";
import { DevicesList } from "@/components/account/devices-list";
import { getSettings } from "@/modules/settings/service";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const [admin, settings] = await Promise.all([requireStaff(), getSettings()]);
  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Account" }]} title="Profile" description={`Signed in as ${admin.role.name}.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileForm name={admin.name} phone={admin.phone} email={admin.email} />
        <PasswordForm />
      </div>
      <div className="mt-6">
        <DevicesList kind="STAFF" userId={admin.id} currentSessionId={admin.sessionId} timezone={settings.timezone} tone="admin" />
      </div>
    </>
  );
}
