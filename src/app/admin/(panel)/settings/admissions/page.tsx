import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Admission settings" };

export default function AdmissionSettingsPage() {
  return <SettingsPageView id="admissions" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Admissions" }]} />;
}
