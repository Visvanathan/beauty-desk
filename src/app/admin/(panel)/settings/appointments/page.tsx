import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Appointment settings" };

export default function AppointmentSettingsPage() {
  return <SettingsPageView id="appointments" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Appointments" }]} />;
}
