import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Fee settings" };

export default function FeeSettingsPage() {
  return <SettingsPageView id="fees" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Fees" }]} />;
}
