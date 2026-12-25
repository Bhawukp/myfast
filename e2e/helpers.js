import { expect } from "@playwright/test";
import { onNow } from "./schedule.js";

export const heading = (page) => page.getByRole("heading", { level: 1 });

export async function expectPlaying(page) {
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v) => (v.paused ? -1 : v.currentTime)), { timeout: 30_000 }).toBeGreaterThan(0.5);
}

/**
 * The title on now. Live channels show what the picture shows, which runs up to ~20 s behind the
 * schedule (live delay), and a programme may change during the check, so accept either side of a boundary.
 */
export async function expectOnNow(page, channelId) {
  const titles = [...new Set([-25_000, 0, 8_000].map((d) => onNow(channelId, Date.now() + d).title))];
  await expect(heading(page)).toHaveText(new RegExp(`^(${titles.map(escape).join("|")})$`));
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Activates a player control the way a keyboard or TV-remote user does: focusing it reveals the auto-hiding
 * control bar (hidden controls ignore the pointer), then Enter presses it. Deterministic under CPU load,
 * unlike a mouse hover that can time out before the click lands.
 */
export async function clickControl(page, locator) {
  await locator.focus();
  await page.keyboard.press("Enter");
}

/** Opens a guide cell's details. On a loaded machine the first click can land before hydration, so retry. */
export async function openGuideDetails(page) {
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await page.locator('[data-state="next"]').first().click();
    await expect(dialog).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  return dialog;
}
