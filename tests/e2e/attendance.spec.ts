import { expect, test } from "@playwright/test";
import { isoInIndia, staffSignIn } from "./helpers";

test("trainer register: start, mark one student, mark the rest present, close", async ({ page }) => {
  await staffSignIn(page);

  // the next class (from tomorrow) whose register hasn't been started
  let found = false;
  for (let d = 1; d <= 14 && !found; d++) {
    await page.goto(`/admin/attendance?date=${isoInIndia(d)}`);
    const start = page.getByRole("link", { name: "Start", exact: true }).first();
    if (await start.count()) {
      await start.click();
      found = true;
    }
  }
  expect(found, "a class in the next two weeks").toBe(true);
  await expect(page).toHaveURL(/\/admin\/attendance\/session\/\d+/);

  await page.getByRole("button", { name: "Start attendance" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("Attendance open")).toBeVisible();

  // one student late, then everyone else present
  await page.getByRole("button", { name: "Mark", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Mark").selectOption("LATE");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/· 1 late ·/)).toBeVisible();

  if (await page.getByRole("button", { name: "Mark the rest present" }).count()) {
    await page.getByRole("button", { name: "Mark the rest present" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Mark present" }).click();
  }

  await page.getByRole("button", { name: "Close register" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Close register" }).click();
  await expect(page.getByText("Register closed")).toBeVisible();
});
