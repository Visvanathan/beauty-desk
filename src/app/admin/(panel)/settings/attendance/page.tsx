import type { Metadata } from "next";
import { SettingsPageView } from "../settings-page";

export const metadata: Metadata = { title: "Attendance settings" };

export default function AttendanceSettingsPage() {
  return <SettingsPageView id="attendance" inCluster breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Attendance" }]} />;
}
