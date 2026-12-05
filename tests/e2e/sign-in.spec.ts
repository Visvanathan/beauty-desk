import { expect, test } from "@playwright/test";
import { OWNER } from "./env";
import { staffSignIn } from "./helpers";

test("staff: a wrong password is refused, the right one opens the dashboard", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email address").fill(OWNER.email);
  await page.locator("#password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login/);

  await staffSignIn(page);
  await expect(page.getByRole("navigation").first()).toBeVisible();
});

test("the admin panel sends signed-out visitors to the sign-in page", async ({ page }) => {
  await page.goto("/admin/students");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("client: phone and password open the portal", async ({ page }) => {
  await page.goto("/login?as=client");
  await page.getByLabel("Phone number").fill("9000000101");
  await page.getByLabel("Password").fill("demo12345");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/portal/);
});
