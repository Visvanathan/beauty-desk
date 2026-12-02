import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Certificate settings" };

export default function CertificateSettingsPage() {
  return <SettingsPageView id="certificates" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Certificates" }]} />;
}
