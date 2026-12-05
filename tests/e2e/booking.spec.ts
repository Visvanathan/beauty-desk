import { expect, test } from "@playwright/test";
import { dayTitle, freshPhone, isoInIndia, staffSignIn } from "./helpers";

test("website booking request is confirmed by staff and billed", async ({ page }) => {
  const name = `E2E Client ${Date.now()}`;
  await page.goto("/book");
  await page.locator("select[name=serviceId]").selectOption({ index: 1 });
  await page.locator("input[name=name]").fill(name);
  await page.locator("input[name=phone]").fill(freshPhone());

  // the first open day from tomorrow, moving to the next month when needed
  let date = "";
  for (let d = 1; d <= 21 && !date; d++) {
    const iso = isoInIndia(d);
    const day = page.getByRole("button", { name: dayTitle(iso), exact: true });
    if (!(await day.count())) await page.getByRole("button", { name: "Next month" }).click();
    if (await day.isEnabled()) {
      await day.click();
      date = iso;
    }
  }
  expect(date, "an open booking day in the next three weeks").not.toBe("");
  await page.locator("button[aria-pressed]").filter({ hasText: /\d:\d\d (AM|PM)/ }).first().click();
  await page.getByRole("button", { name: "Request this appointment" }).click();
  await expect(page.getByRole("heading", { name: "Request sent" })).toBeVisible();

  // staff confirm it
  await staffSignIn(page);
  await page.goto("/admin/bookings");
  const request = page.getByRole("row").filter({ hasText: name });
  await request.getByRole("button", { name: "Confirm" }).click();
  await expect(request).toHaveCount(0);

  // and bill it on its day
  await page.goto(`/admin/bookings?date=${date}`);
  const row = page.getByRole("row").filter({ hasText: name });
  await row.getByRole("link", { name: "Bill" }).click();
  await expect(page).toHaveURL(/\/admin\/bookings\/bills\/new\?appointment=\d+/);
  await page.getByRole("button", { name: "Save and print" }).click();
  await expect(page).toHaveURL(/\/admin\/print\/parlour-bill\/\d+/);
  await expect(page.getByText(/Bill P-\d+/)).toBeVisible();

  await page.goto(`/admin/bookings?date=${date}`);
  await expect(page.getByRole("row").filter({ hasText: name }).getByRole("link", { name: /P-\d+/ })).toBeVisible();
});
