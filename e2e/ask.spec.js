import { expect, test } from "@playwright/test";
import { expectPlaying } from "./helpers.js";

test("ask in plain words: understood chips, matches with reasons, near misses", async ({ page }) => {
  await page.goto("/ask");
  await page.getByLabel(/Describe what you want to watch/).fill("something short and funny with no dialogue");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const understood = page.getByRole("list", { name: "What MyFAST understood" });
  await expect(understood).toContainText("Under 8 min");
  await expect(understood).toContainText("No dialogue");
  await expect(page.getByRole("heading", { level: 3, name: "Wing It!" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Why it matches" }).first()).toContainText("funny");
  await page.getByText(/Close, but not quite/).click();
  await expect(page.getByText(/Big Buck Bunny/)).toBeVisible();
  await expect(page).toHaveURL(/\?q=something/);
});

test("describe a channel and it goes live", async ({ page }) => {
  await page.goto("/ask?q=make%20me%20a%20sci-fi%20night%20channel");
  const card = page.getByRole("region", { name: "Sci-Fi Night" });
  await expect(card).toContainText("Your channel is ready");
  await card.getByRole("button", { name: "Go live" }).click();
  await expect(page).toHaveURL(/\/c\?new=1#1\./, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Sci-Fi Night is live" })).toBeVisible();
  await expectPlaying(page);
});
