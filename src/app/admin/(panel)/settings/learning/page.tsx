import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Online learning settings" };

export default function LearningSettingsPage() {
  return <SettingsPageView id="learning" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Online learning" }]} />;
}
