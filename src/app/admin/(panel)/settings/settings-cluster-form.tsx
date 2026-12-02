"use client";

import type { ComponentProps } from "react";
import { ClusterLayout, SETTINGS_NAV } from "@/components/admin/cluster-nav";
import { SettingsForm } from "./settings-form";

/** A settings form inside the Settings cluster (General, Emails…), with the sub-navigation on the left. */
export function SettingsClusterForm(props: Omit<ComponentProps<typeof SettingsForm>, "wrap">) {
  return <SettingsForm {...props} wrap={(children) => <ClusterLayout items={SETTINGS_NAV}>{children}</ClusterLayout>} />;
}
