import { expect, test } from "@playwright/test";
import { expectOnNow, openGuideDetails } from "./helpers.js";
import { onNow } from "./schedule.js";

test("guide shows every channel with what's on now, matching the player", async ({ page }) => {
  await page.goto("/guide");
  const rows = page.getByRole("region", { name: /^\d{3} / });
  // The four built-in channels plus the e2e build's test channel.
  await expect(rows).toHaveCount(5);
  await expect(page.locator('[data-state="live"]')).toHaveCount(5);
  const first = onNow("open-cinema");
  test.skip(first.remainingSec < 10, "programme boundary; retry");
  await expect(page.getByRole("region", { name: "101 Open Cinema" }).locator('[data-state="live"]')).toHaveAccessibleName(new RegExp(`^${first.title} On now`));
});

test("an upcoming programme opens details with a calendar reminder; Go to tunes the channel", async ({ page }) => {
  await page.goto("/guide");
  const dialog = await openGuideDetails(page);
  await expect(dialog).toContainText(/starts (in|now)/);

  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Add to calendar" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.ics$/);

  await dialog.getByRole("link", { name: /^Go to 101/ }).click();
  await expect(page).toHaveURL(/\?ch=open-cinema/);
  await expectOnNow(page, "open-cinema");
});

test("Escape closes the details", async ({ page }) => {
  await page.goto("/guide");
  await openGuideDetails(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});
