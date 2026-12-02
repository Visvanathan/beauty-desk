import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "General settings" };

export default function GeneralSettingsPage() {
  return <SettingsPageView id="general" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }]} />;
}
