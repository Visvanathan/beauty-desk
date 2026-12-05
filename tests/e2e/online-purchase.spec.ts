import { expect, test } from "@playwright/test";
import { freshPhone } from "./helpers";

test("online course bought with a 100% coupon opens its first lesson in the portal", async ({ page }) => {
  await page.goto("/checkout/makeup-basics-online");
  await page.locator("input[name=name]").fill(`E2E Learner ${Date.now()}`);
  await page.locator("input[name=phone]").fill(freshPhone());
  await page.locator("select[name=state]").selectOption("Tamil Nadu");

  await page.locator("input[name=coupon]").fill("DEMO100");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText(/Coupon applied/)).toBeVisible();

  await page.getByRole("button", { name: /^Pay / }).click();
  await expect(page).toHaveURL(/\/checkout\/done\//);
  await page.getByRole("link", { name: "Start learning" }).click();

  await expect(page).toHaveURL(/\/portal\/learn\/\d+/);
  await page.getByText("Welcome and how this course works").first().click();
  await expect(page.getByText(/Each section has short lessons/)).toBeVisible();
});
