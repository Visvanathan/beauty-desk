import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Enquiry settings" };

export default function EnquirySettingsPage() {
  return (
    <SettingsPageView
      id="enquiries"
      inCluster
      breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Enquiries" }]}
    />
  );
}
