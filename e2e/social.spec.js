import { expect, test } from "@playwright/test";
import { expectOnNow, expectPlaying } from "./helpers.js";

test("reactions float over the picture; Watch together copies an in-sync link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?ch=toon-loop");
  await expectPlaying(page);
  await page.getByRole("region", { name: /^Player/ }).hover();
  await page.getByRole("button", { name: "React: Love" }).click();
  await expect(page.locator('[aria-hidden="true"]', { hasText: "❤️" }).first()).toBeAttached();
  await page.getByRole("button", { name: "Watch together" }).click();
  await expect(page.getByText(/Link copied/)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/\?ch=toon-loop$/);
});

test("the on-screen remote tunes by number and zaps", async ({ page }) => {
  await page.goto("/?ch=open-cinema");
  await expectPlaying(page);
  await page.getByRole("button", { name: "On-screen remote" }).click();
  const remote = page.getByRole("group", { name: "On-screen remote" });
  await expect(remote).toBeVisible();
  for (const d of ["1", "0", "3"]) await remote.getByRole("button", { name: `Digit ${d}` }).click();
  await expect(page.locator('[data-channel="night-shift"]')).toHaveAttribute("aria-current", "true", { timeout: 10_000 });
  await expectOnNow(page, "night-shift");
  await remote.getByRole("button", { name: "Channel up" }).click();
  await expect(page.locator('[data-channel="toon-loop"]')).toHaveAttribute("aria-current", "true");
});

test("every tune-in is measured; the quality page charts startup and lists sessions", async ({ page }) => {
  await page.goto("/?ch=short-cuts");
  await expectPlaying(page);
  await page.keyboard.press("ArrowDown");
  await expectPlaying(page);
  await page.waitForTimeout(2500);
  await page.goto("/qoe");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How your streams really played");
  await expect(page.getByText("Median startup")).toBeVisible();
  const rows = page.getByRole("region", { name: "Sessions" }).getByRole("row");
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole("button", { name: /Diagnose in StreamDoctor/ }).first()).toBeVisible();
});

test("segment requests carry CMCD", async ({ page }) => {
  const cmcd = [];
  page.on("request", (r) => r.url().includes(".m4s") && cmcd.push(r.url()));
  await page.goto("/?ch=night-shift");
  await expectPlaying(page);
  expect(cmcd.some((u) => /[?&]CMCD=/.test(u))).toBe(true);
});

test("the guide still works offline once visited", async ({ page, context }) => {
  await page.goto("/guide");
  await expect(page.locator('[data-state="live"]').first()).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.goto("/guide");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What’s on");
  await expect(page.locator('[data-state="live"]').first()).toBeVisible();
  await context.setOffline(false);
});
