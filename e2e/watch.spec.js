import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";

async function expectPlaying(page) {
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v) => v.currentTime), { timeout: 30_000 }).toBeGreaterThan(1);
  await expect(page.getByLabel("Stream quality")).toContainText(/\d+p/, { timeout: 10_000 });
}

test("first channel tunes and plays", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sintel");
  await expectPlaying(page);
  await expect(page.getByRole("button", { name: "Sound off" })).toBeVisible();
});

test("arrow keys flip channels and wrap around", async ({ page }) => {
  await page.goto("/");
  await expectPlaying(page);

  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: /102 Toon Loop/ })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Big Buck Bunny");
  await expectPlaying(page);

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tears of Steel");
});

test("library lists every title with credits", async ({ page }) => {
  await page.goto("/library");
  await expect(page.locator("tbody tr")).toHaveCount(9);
  await expect(page.getByRole("region", { name: "Credits" }).getByRole("listitem")).toHaveCount(9);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
});

test("plays a title packaged by scripts/package-title.sh via ?src=", async ({ page }) => {
  test.skip(!existsSync("media/test-card/manifest.mpd"), "run: npm run media:package -- <file> test-card");
  for (const file of ["manifest.mpd", "master.m3u8"]) {
    await page.goto(`/?src=${encodeURIComponent(`http://localhost:4100/test-card/${file}`)}`);
    await expect(page.getByRole("button", { name: /Custom source/ })).toHaveAttribute("aria-current", "true");
    await expectPlaying(page);
  }
});

test("a broken stream shows a readable error", async ({ page }) => {
  await page.goto(`/?src=${encodeURIComponent("http://localhost:4100/missing/manifest.mpd")}`);
  const alert = page.getByRole("alert").filter({ hasText: "Signal lost" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("Network");
});
