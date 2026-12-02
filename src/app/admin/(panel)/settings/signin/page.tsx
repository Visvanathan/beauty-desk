import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Sign-in & QR settings" };

export default function SignInSettingsPage() {
  return <SettingsPageView id="signin" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Sign-in & QR" }]} />;
}
