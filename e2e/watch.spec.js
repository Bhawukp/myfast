import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { expectOnNow, expectPlaying, heading } from "./helpers.js";
import { onNow } from "./schedule.js";

test("joins channel 101 mid-programme, in sync with the schedule, and shows it's live", async ({ page }) => {
  await page.goto("/");
  await expectOnNow(page, "open-cinema");
  await expectPlaying(page);
  const { offsetSec, remainingSec } = onNow("open-cinema");
  test.skip(remainingSec < 15, "programme boundary; retry");
  const position = await page.locator("video").evaluate((v) => v.currentTime);
  expect(Math.abs(position - offsetSec)).toBeLessThan(15);
  await expect(page.getByTitle("You're watching live")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tap for sound" })).toBeVisible();
});

test("falling behind offers Go live, which jumps back to the live point", async ({ page }) => {
  // Needs a programme we can rewind 45 s into, with enough left to finish the test.
  const id = ["night-shift", "open-cinema", "toon-loop", "short-cuts"].find((c) => onNow(c).offsetSec > 60 && onNow(c).remainingSec > 50);
  test.skip(!id, "every channel is near a programme boundary right now");
  await page.goto(`/?ch=${id}`);
  await expectPlaying(page);
  await page.locator("video").evaluate((v) => (v.currentTime -= 45));
  const goLive = page.getByRole("button", { name: /Go live/ });
  await expect(goLive).toBeVisible();
  await goLive.click();
  await expect(page.getByTitle("You're watching live")).toBeVisible();
});

test("arrow keys flip channels and wrap around", async ({ page }) => {
  await page.goto("/");
  await expectPlaying(page);
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[data-channel="toon-loop"]')).toHaveAttribute("aria-current", "true");
  await expectOnNow(page, "toon-loop");
  await expectPlaying(page);

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator('[data-channel="short-cuts"]')).toHaveAttribute("aria-current", "true");
});

test("typing a channel number tunes it; an unknown number says so", async ({ page }) => {
  await page.goto("/");
  await expectPlaying(page);
  await page.keyboard.type("103");
  await expect(page.locator('[data-channel="night-shift"]')).toHaveAttribute("aria-current", "true");

  await page.keyboard.type("105");
  await expect(page.getByRole("status").filter({ hasText: "No channel" })).toBeVisible();
  await expect(page.locator('[data-channel="night-shift"]')).toHaveAttribute("aria-current", "true");
});

test("remembers the last channel on the server render and welcomes the viewer back", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-channel="night-shift"]').click();
  await expect(page).toHaveURL(/\?ch=night-shift/);

  await page.goto("/");
  await expectOnNow(page, "night-shift");
  await expect(page.getByRole("status").filter({ hasText: "Welcome back" })).toContainText("103 Night Shift");
});

test("?ch= deep-links to a channel", async ({ page }) => {
  await page.goto("/?ch=toon-loop");
  await expectOnNow(page, "toon-loop");
});

test("up next lists the following programmes with start times", async ({ page }) => {
  await page.goto("/?ch=open-cinema");
  const upNext = page.getByRole("heading", { name: "Up next on OPN" }).locator("xpath=../..").getByRole("listitem");
  await expect(upNext).toHaveCount(3);
  await expect(upNext.first()).toContainText(/\d{2}:\d{2} · in \d+ min/);
});

test("favourites can be starred and filtered", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add Night Shift to favourites" }).click();
  await page.getByRole("button", { name: /^Favourites 1/ }).click();
  await expect(page.locator("[data-channel]")).toHaveCount(1);
  await expect(page.locator("[data-channel]")).toHaveAttribute("data-channel", "night-shift");

  await page.getByRole("button", { name: "Remove Night Shift from favourites" }).click();
  await expect(page.getByText("Star a channel to keep it here.")).toBeVisible();
});

test("D-pad moves focus by geometry; Back returns to the player", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-channel="open-cinema"]').focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[data-channel="toon-loop"]')).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Add Toon Loop to favourites" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page.locator('[data-nav="player"]')).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[data-channel="toon-loop"]')).toHaveAttribute("aria-current", "true");
});

test("stats for nerds shows live stream details", async ({ page }) => {
  await page.goto("/?ch=night-shift");
  await expectPlaying(page);
  await page.keyboard.press("i");
  const panel = page.getByRole("complementary", { name: "Stats for nerds" });
  await expect(panel).toContainText(/Zap time\s*\d+ ms/);
});

test("zapping to a neighbour uses the preloaded manifest", async ({ page }) => {
  // 102's neighbours are 101 (↑) and 103 (↓). MP4 airings can't be preloaded, so pick one on HLS/DASH.
  const key = [
    ["ArrowDown", "night-shift"],
    ["ArrowUp", "open-cinema"],
  ].find(([, id]) => onNow(id).protocol !== "mp4" && onNow(id).remainingSec > 30)?.[0];
  test.skip(!key, "both neighbours are showing MP4s right now");
  await page.goto("/?ch=toon-loop");
  await expectPlaying(page);
  await page.waitForTimeout(4000);
  await page.keyboard.press(key);
  await expectPlaying(page);
  await page.keyboard.press("i");
  await expect(page.getByRole("complementary", { name: "Stats for nerds" })).toContainText(/Zap time\s*\d+ ms · preloaded/);
});

test("plays a title packaged by scripts/package-title.sh via ?src=", async ({ page }) => {
  test.skip(!existsSync("media/test-card/manifest.mpd"), "run: npm run media:package -- <file> test-card");
  for (const file of ["manifest.mpd", "master.m3u8"]) {
    await page.goto(`/?src=${encodeURIComponent(`http://localhost:4100/test-card/${file}`)}`);
    await expect(page.locator('[data-channel="custom"]')).toHaveAttribute("aria-current", "true");
    await expectPlaying(page);
  }
});

test("a broken stream shows a readable error", async ({ page }) => {
  await page.goto(`/?src=${encodeURIComponent("http://localhost:4100/missing/manifest.mpd")}`);
  const alert = page.getByRole("alert").filter({ hasText: "Signal lost" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("Network");
});

test("library lists all nine films on air and links to their channel", async ({ page }) => {
  await page.goto("/library");
  const tiles = page.locator("main li[data-status]");
  await expect(tiles).toHaveCount(9);
  await expect(page.locator('main li[data-status="ready"]')).toHaveCount(9);
  await expect(page.getByRole("button", { name: /^Coming soon/ })).toHaveCount(0);
  await expect(page.getByText(/^(On now · |Next on )\d{3}/).first()).toBeVisible();

  await page.getByRole("link", { name: /^Charge: watch on 103/ }).click();
  await expect(page).toHaveURL(/\?ch=night-shift/);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("swiping the player changes channel", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('[data-channel="open-cinema"]')).toHaveAttribute("aria-current", "true");
    const frame = page.locator('[data-nav="player"]');
    const box = await frame.boundingBox();
    await frame.evaluate(
      (el, { x, y }) => {
        const fire = (type, clientX) =>
          el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch", isPrimary: true, clientX, clientY: y }));
        fire("pointerdown", x + 120);
        fire("pointerup", x - 20);
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    await expect(page.locator('[data-channel="toon-loop"]')).toHaveAttribute("aria-current", "true");
  });
});
