import { expect, test } from "@playwright/test";
import { freshPhone, staffSignIn } from "./helpers";

test("walk-in admission with the first payment ends on a printable receipt", async ({ page }) => {
  await staffSignIn(page);
  await page.goto("/admin/admissions/new");

  const name = `E2E Student ${Date.now()}`;
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Phone (WhatsApp)").fill(freshPhone());

  // the first course that has an open batch
  const courses = page.locator("#courseId option:not([value=''])");
  const count = await courses.count();
  for (let i = 0; i < count; i++) {
    await page.locator("#courseId").selectOption(await courses.nth(i).getAttribute("value"));
    if (await page.locator("#batchId").isEnabled()) break;
  }
  await expect(page.locator("#batchId")).toBeEnabled();
  await page.locator("#batchId").selectOption({ index: 1 });

  await page.getByLabel("The student has read and agrees to the terms and refund policy").check();
  await page.getByLabel("Signed on the printed form instead").check();
  await page.getByLabel("Take the first payment now").check();
  await expect(page.locator("#payAmount")).not.toHaveValue("");
  await page.locator("#payMode").selectOption("CASH");

  await page.getByRole("button", { name: "Admit student" }).click();
  await expect(page).toHaveURL(/\/admin\/students\/\d+\?admitted=\d+.*receipt=\d+/);
  await expect(page.getByRole("heading", { name })).toBeVisible();

  const receipt = page.waitForEvent("popup");
  await page.getByRole("link", { name: "print the receipt" }).click();
  const print = await receipt;
  await expect(print.getByText("FEE RECEIPT")).toBeVisible();
  await expect(print.getByText(/Receipt \S+\/R\/\d{2}-\d{2}\/\d+/)).toBeVisible();
});
