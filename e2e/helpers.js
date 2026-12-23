import { expect } from "@playwright/test";
import { onNow } from "./schedule.js";

export const heading = (page) => page.getByRole("heading", { level: 1 });

export async function expectPlaying(page) {
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v) => (v.paused ? -1 : v.currentTime)), { timeout: 30_000 }).toBeGreaterThan(0.5);
}

/**
 * The title on now. If a programme is about to change, the app may already have moved on, so accept
 * either side of the boundary.
 */
export async function expectOnNow(page, channelId) {
  const now = onNow(channelId);
  const later = onNow(channelId, Date.now() + 8000);
  await expect(heading(page)).toHaveText(now.remainingSec < 8 ? new RegExp(`^(${escape(now.title)}|${escape(later.title)})$`) : now.title);
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
