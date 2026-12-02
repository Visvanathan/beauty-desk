import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Settings } from "./defaults";

export type ThemeColors = { primary: string; secondary: string; accent: string; ink: string; surface: string; card: string; muted: string; line: string };

const HEX = /^#[0-9a-fA-F]{6}$/;
// Neutral last resort if theme.css cannot be read (it is the real source of the colours).
const NEUTRAL: ThemeColors = { primary: "#111827", secondary: "#111827", accent: "#6b7280", ink: "#111827", surface: "#f5f7fa", card: "#ffffff", muted: "#6b7280", line: "#e5e7eb" };

let fromCss: ThemeColors | null = null;

/** The colour scheme from src/app/theme.css, for places that cannot use CSS: PDFs, emails, payment pop-ups. */
function themeFile(): ThemeColors {
  if (fromCss) return fromCss;
  const found: Partial<ThemeColors> = {};
  try {
    const css = fs.readFileSync(path.join(process.cwd(), "src/app/theme.css"), "utf8");
    for (const m of css.matchAll(/--color-(primary|secondary|accent|ink|surface|card|muted|line):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
      found[m[1] as keyof ThemeColors] ??= m[2];
    }
  } catch {
    // keep the neutral fallback
  }
  fromCss = { ...NEUTRAL, ...found };
  return fromCss;
}

/** Theme colours with the academy's overrides from Admin → Settings applied. */
export function themeColors(s?: Partial<Pick<Settings, "brand_color" | "secondary_color" | "accent_color">>): ThemeColors {
  const base = themeFile();
  const pick = (v: string | undefined, fallback: string) => (v && HEX.test(v) ? v : fallback);
  return {
    primary: pick(s?.brand_color, base.primary),
    secondary: pick(s?.secondary_color, base.secondary),
    accent: pick(s?.accent_color, base.accent),
    ink: base.ink,
    surface: base.surface,
    card: base.card,
    muted: base.muted,
    line: base.line,
  };
}
