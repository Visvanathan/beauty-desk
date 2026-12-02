import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Sign-in settings" };

export default function SigninSettingsPage() {
  return <SettingsPageView id="signin" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Sign-in" }]} />;
}
