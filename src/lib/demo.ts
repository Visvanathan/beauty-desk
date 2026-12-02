import "server-only";
import { DEMO_PASSWORD, DEMO_STAFF } from "./demo-accounts";

/**
 * Demo mode: DEMO_MODE=true in .env (or SEED_ON_BUILD=demo on the public demo install).
 * The sign-in page then lists every demo account with a one-click sign-in, and those accounts
 * are locked so a visitor can't change their email, password or access. Real academies leave it off.
 *
 * Because the panel shows real academy data, demo mode is refused in production unless the
 * deployment says ALLOW_DEMO=true. Without that switch a stray DEMO_MODE in a live .env can't
 * turn a real academy into a public demo.
 */
const asked = () =>
  ["true", "1", "on", "yes"].includes(process.env.DEMO_MODE?.trim().toLowerCase() ?? "") ||
  process.env.SEED_ON_BUILD?.trim().toLowerCase() === "demo";

let warned = false;

export const isDemoMode = () => {
  if (!asked()) return false;
  if (process.env.NODE_ENV !== "production") return true;
  if (["true", "1", "on", "yes"].includes(process.env.ALLOW_DEMO?.trim().toLowerCase() ?? "")) return true;
  if (!warned) {
    warned = true;
    console.warn("[demo] DEMO_MODE is set but ALLOW_DEMO is not true, so demo mode stays off in production.");
  }
  return false;
};

/**
 * The demo Owner: only DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD. Never the real ADMIN_* credentials,
 * so a demo page can't print a live Owner password.
 */
export function demoAdmin(): { email: string; password: string } | null {
  if (!isDemoMode()) return null;
  const email = (process.env.DEMO_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.DEMO_ADMIN_PASSWORD ?? "";
  return email && password ? { email, password } : null;
}

export type DemoLogin = { name: string; email: string; password: string; role: string; sees: string };

/** Every demo account for the sign-in page, Owner first. Null when demo mode is off. */
export function demoLogins(): DemoLogin[] | null {
  if (!isDemoMode()) return null;
  const owner = demoAdmin();
  return [
    ...(owner ? [{ name: "Academy Owner", email: owner.email, password: owner.password, role: "Owner", sees: "Everything, including team and settings" }] : []),
    ...DEMO_STAFF.map((s) => ({ ...s, password: DEMO_PASSWORD })),
  ];
}

/** Is this one of the shared demo logins (locked against changes)? */
export function isDemoAdmin(email: string): boolean {
  if (!isDemoMode()) return false;
  const e = email.toLowerCase();
  if (demoAdmin()?.email === e) return true;
  // the seeded Owner of the demo database, even though its password is not shown on the page
  const seeded = (process.env.ADMIN_EMAIL || "admin@example.com").trim().toLowerCase();
  if (seeded === e) return true;
  return DEMO_STAFF.some((s) => s.email === e);
}

export const DEMO_LOCKED = "This is a shared demo account, so its email, password and access can't be changed.";

/** The floating style-preview gear is a demo tool: shown on the demo install and in development only. */
export function showStylePreview(): boolean {
  return isDemoMode() || process.env.NODE_ENV === "development";
}
