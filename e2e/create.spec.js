import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { encodeUserChannel } from "../src/lib/userChannels.js";
import { expectPlaying, heading } from "./helpers.js";

const MEDIA = "http://localhost:4100/test-card";
test.skip(!existsSync("media/test-card/manifest.mpd"), "run: npm run media:package -- <file> test-card");

test("make a channel from pasted links: checks each link, explains problems, goes live and shares", async ({ page, context }) => {
  // The longest journey in the suite (create, share, guide, then a second browser); give it room under load.
  test.setTimeout(120_000);
  await page.goto("/create");
  await page.getByLabel("Channel name").fill("Test Cards");
  await page.getByLabel("Video links").fill(`${MEDIA}/manifest.mpd\n${MEDIA}/master.m3u8\nhttps://www.youtube.com/watch?v=abc`);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  const items = page.getByRole("list", { name: "Running order" }).getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("0:30");
  await expect(items.nth(1)).toContainText("0:30");
  await expect(items.nth(2)).toContainText(/YouTube links are web pages/);

  const goLive = page.getByRole("button", { name: "Go live" });
  await expect(goLive).toBeDisabled();
  await expect(page.getByRole("status").filter({ hasText: /marked in red/ })).toBeVisible();

  await items.nth(2).getByRole("button", { name: /^Remove/ }).click();
  await page.getByRole("checkbox").check();
  await expect(goLive).toBeEnabled();
  await goLive.click();

  await expect(page).toHaveURL(/\/c\?new=1#1\./, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Test Cards is live" })).toBeVisible();
  await expectPlaying(page);
  const link = await page.getByLabel("Channel link").inputValue();
  expect(link).toMatch(/\/c#1\.[\w-]+$/);
  await expect(page.getByLabel("Embed code")).toHaveValue(/<iframe src="http:\/\/localhost:3124\/embed#1\./);

  // It's saved to "Your channels" on the home screen and in the guide.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your channels" })).toBeVisible();
  await page.goto("/guide");
  await expect(page.getByRole("region", { name: /Test Cards$/ })).toBeVisible();

  // A friend opening the link (no saved state) sees the channel live and can save it.
  const friend = await context.browser().newContext();
  const fp = await friend.newPage();
  await fp.goto(link);
  await expect(fp.getByRole("button", { name: "Save to my channels" })).toBeVisible();
  await expectPlaying(fp);
  await friend.close();
});

test("a channel moves on to the next video when one ends", async ({ page }) => {
  const payload = await encodeUserChannel({
    name: "Back to back",
    tint: "green",
    // The first 30-second card has ~14 seconds left when the page opens (room for a slow first paint).
    epochMs: Date.now() - 16_000,
    items: [
      { url: `${MEDIA}/master.m3u8`, title: "First card", durationSec: 30, protocol: "hls" },
      { url: `${MEDIA}/manifest.mpd`, title: "Second card", durationSec: 30, protocol: "dash" },
    ],
  });
  await page.goto(`/c#${payload}`);
  await expect(heading(page)).toHaveText("First card");
  await expectPlaying(page);
  await expect(heading(page)).toHaveText("Second card", { timeout: 25_000 });
  await expectPlaying(page);
});

test("a damaged channel link explains itself", async ({ page }) => {
  await page.goto("/c#1.not-a-real-channel");
  await expect(page.getByRole("heading", { name: /doesn’t work/ })).toBeVisible();
  await expect(page.getByText(/damaged/)).toBeVisible();
});

test("the draft survives a reload", async ({ page }) => {
  await page.goto("/create");
  await page.getByLabel("Channel name").fill("Half finished");
  await page.getByLabel("Video links").fill(`${MEDIA}/master.m3u8`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("list", { name: "Running order" }).getByRole("listitem")).toHaveCount(1);
  await page.reload();
  await expect(page.getByLabel("Channel name")).toHaveValue("Half finished");
  await expect(page.getByRole("list", { name: "Running order" }).getByRole("listitem")).toContainText("0:30");
});
