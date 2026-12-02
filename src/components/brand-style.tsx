import type { Settings } from "@/modules/settings/defaults";

const HEX = /^#[0-9a-fA-F]{6}$/;
const STORE_FONTS: Record<string, string> = {
  mukta: "var(--font-mukta), ui-sans-serif, system-ui, sans-serif",
  instrument: "var(--font-instrument), ui-sans-serif, system-ui, sans-serif",
  barlow: "var(--font-barlow), ui-sans-serif, system-ui, sans-serif",
};

/**
 * Colours saved in Admin → Settings → General → Brand override the theme
 * tokens (src/app/theme.css). Blank settings keep the theme's own colours.
 */
export function BrandStyle({ settings }: { settings: Pick<Settings, "brand_color" | "accent_color"> & Partial<Pick<Settings, "secondary_color" | "store_font">> }) {
  const vars = [
    ["--color-primary", settings.brand_color],
    ["--color-accent", settings.accent_color],
    ["--color-secondary", settings.secondary_color],
  ]
    .filter(([, v]) => v && HEX.test(v))
    .map(([k, v]) => `${k}:${v}`);
  const font = STORE_FONTS[settings.store_font || "mukta"] || STORE_FONTS.mukta;
  return <style>{`:root{${vars.length ? `${vars.join(";")};` : ""}--font-store:${font};--font-head:${font}}`}</style>;
}
