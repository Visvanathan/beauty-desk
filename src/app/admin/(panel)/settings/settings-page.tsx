import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { can, requireStaff } from "@/modules/team/access";
import { findSettingPage } from "@/modules/settings/fields";
import { getSettings } from "@/modules/settings/service";
import { themeColors } from "@/modules/settings/theme-colors";
import type { Crumb } from "@/components/ui";
import { SettingsForm } from "./settings-form";
import { SettingsClusterForm } from "./settings-cluster-form";

/** Renders one settings page. Pages inside the Settings cluster get its sub-navigation. */
export async function SettingsPageView({ id, breadcrumbs, inCluster, slots }: { id: string; breadcrumbs: Crumb[]; inCluster?: boolean; slots?: Record<string, ReactNode> }) {
  const staff = await requireStaff("settings.view");
  const page = findSettingPage(id);
  if (!page) notFound();
  const theme = themeColors();
  // the colour pickers show the theme colour while a colour setting is blank
  const settings = { ...(await getSettings()), "theme:brand_color": theme.primary, "theme:accent_color": theme.accent, "theme:secondary_color": theme.secondary };
  const readOnly = !can(staff, "settings.edit");

  return inCluster ? (
    <SettingsClusterForm page={page} values={settings} readOnly={readOnly} breadcrumbs={breadcrumbs} slots={slots} />
  ) : (
    <SettingsForm page={page} values={settings} readOnly={readOnly} breadcrumbs={breadcrumbs} slots={slots} />
  );
}
