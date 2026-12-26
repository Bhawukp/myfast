import { expect, test } from "@playwright/test";
import { clickControl, expectPlaying } from "./helpers.js";

// The model download (~40–80 MB from Hugging Face) is exercised manually, not in CI; this checks the UI contract.
test("LiveDub opens from the player with languages, modes and an honest download notice", async ({ page }) => {
  await page.goto("/?ch=night-shift");
  await expectPlaying(page);
  await clickControl(page, page.getByRole("button", { name: /LiveDub/ }));
  const panel = page.getByRole("region", { name: "LiveDub" });
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("Language")).toContainText("Hindi · हिन्दी");
  await expect(panel.getByRole("radio", { name: "Dub (spoken)" })).toBeVisible();
  await expect(panel).toContainText(/downloads a speech model once/);
  await expect(panel).toContainText(/nothing is uploaded/);
  await panel.getByRole("button", { name: "Close LiveDub" }).click();
  await expect(panel).toBeHidden();
});

test("the LiveDub ad's link opens the panel", async ({ page }) => {
  await page.goto("/?livedub=1");
  await expect(page.getByRole("region", { name: "LiveDub" })).toBeVisible({ timeout: 15_000 });
});
