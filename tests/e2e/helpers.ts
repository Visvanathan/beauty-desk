import { expect, type Page } from "@playwright/test";
import { OWNER } from "./env";

/** Sign in to the staff dashboard (the Owner made by the seed, unless another account is given). */
export async function staffSignIn(page: Page, who = OWNER) {
  await page.goto("/admin/login");
  await page.getByLabel("Email address").fill(who.email);
  await page.locator("#password").fill(who.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin(?!\/login)/);
}

/** A phone number no demo record uses: 9 then nine digits from the clock. */
export const freshPhone = () => `9${String(Date.now()).slice(-9)}`;

/** YYYY-MM-DD in India, `days` from today. */
export function isoInIndia(days = 0) {
  return new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/** "Monday, 7 December", as the booking calendar labels its days. */
export const dayTitle = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
