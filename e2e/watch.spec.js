import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";

const heading = (page) => page.getByRole("heading", { level: 1 });

async function expectPlaying(page) {
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v) => v.currentTime), { timeout: 30_000 }).toBeGreaterThan(1);
}

test("first visit tunes the first channel, muted, with a sound prompt", async ({ page }) => {
  await page.goto("/");
  await expect(heading(page)).toHaveText("Sintel");
  await expectPlaying(page);
  await expect(page.getByRole("button", { name: "Tap for sound" })).toBeVisible();
});

test("arrow keys flip channels and wrap around", async ({ page }) => {
  await page.goto("/");
  await expectPlaying(page);

  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: /^102 Toon Loop/ })).toHaveAttribute("aria-current", "true");
  await expect(heading(page)).toHaveText("Big Buck Bunny");
  await expectPlaying(page);

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(heading(page)).toHaveText("Tears of Steel");
});

test("typing a channel number tunes it; an unknown number says so", async ({ page }) => {
  await page.goto("/");
  await expectPlaying(page);
  await page.keyboard.type("103");
  await expect(heading(page)).toHaveText("Tears of Steel");

  await page.keyboard.type("105");
  await expect(page.getByRole("status").filter({ hasText: "No channel" })).toBeVisible();
  await expect(heading(page)).toHaveText("Tears of Steel");
});

test("remembers the last channel and welcomes the viewer back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^103 Night Shift/ }).click();
  await expect(page).toHaveURL(/\?ch=night-shift/);

  await page.goto("/");
  await expect(heading(page)).toHaveText("Tears of Steel");
  await expect(page.getByRole("status").filter({ hasText: "Welcome back" })).toContainText("103 Night Shift");
});

test("?ch= deep-links to a channel", async ({ page }) => {
  await page.goto("/?ch=toon-loop");
  await expect(heading(page)).toHaveText("Big Buck Bunny");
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
  await expect(heading(page)).toHaveText("Big Buck Bunny");
});

test("stats for nerds shows live stream details", async ({ page }) => {
  await page.goto("/");
  await expectPlaying(page);
  await page.keyboard.press("i");
  const panel = page.getByRole("complementary", { name: "Stats for nerds" });
  await expect(panel).toContainText(/\d+×\d+/);
  await expect(panel).toContainText(/Zap time\s*\d+ ms/);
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

test("library filters titles and links straight to the channel", async ({ page }) => {
  await page.goto("/library");
  const tiles = page.locator("main li[data-status]");
  await expect(tiles).toHaveCount(9);

  await page.getByRole("button", { name: /^Coming soon/ }).click();
  await expect(tiles.locator("visible=true")).toHaveCount(6);
  await page.getByRole("button", { name: /^On air/ }).click();
  await expect(tiles.locator("visible=true")).toHaveCount(3);

  await page.getByRole("link", { name: /^Tears of Steel: watch now/ }).click();
  await expect(heading(page)).toHaveText("Tears of Steel");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("swiping the player changes channel", async ({ page }) => {
    await page.goto("/");
    await expect(heading(page)).toHaveText("Sintel");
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
    await expect(heading(page)).toHaveText("Big Buck Bunny");
  });
});
