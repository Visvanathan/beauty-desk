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

test("staff app: the profile QR code pairs a phone once", async ({ page, request }) => {
  await staffSignIn(page);
  await page.goto("/admin/profile");
  await page.getByRole("button", { name: "Show QR code" }).click();
  await expect(page.getByAltText("QR code to sign in to the staff app")).toHaveAttribute("src", /^data:image\/png/);
  await expect(page.getByText(/Expires in [12]:\d\d/)).toBeVisible();

  // the same code the QR holds, as the app would post it
  const code = (await page.locator("p.font-mono").textContent())!.trim();
  const first = await request.post("/api/app/pair", { data: { code, device: "Test phone" } });
  expect(first.status()).toBe(200);
  expect((await first.json()).token).toBeTruthy();
  const again = await request.post("/api/app/pair", { data: { code } });
  expect(again.status()).toBe(422);
});
