import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { expectPlaying, heading } from "./helpers.js";

// Channel 998 (e2e build only) airs Test Card A as a 46-second slot: an 8-second spot, 12 s of card,
// a mid-programme break with the same spot, then the last 18 s.
test.skip(!existsSync("media/test-ad/manifest.mpd"), "run: npm run media:ads -- test-ad");

test("stitched playlists mark breaks with SCTE-35, cue tags and per-spot dateranges", async ({ request }) => {
  const media = await (await request.get("/live/test-ads/v720.m3u8")).text();
  expect(media).toMatch(/#EXT-X-CUE-OUT:DURATION=8\.000/);
  expect(media).toMatch(/SCTE35-OUT=0xFC30[0-9A-F]+/);
  expect(media).toMatch(/SCTE35-IN=0xFC30[0-9A-F]+/);
  expect(media).toMatch(/CLASS="com\.myfast\.ad".*X-AD-ID="test-ad",X-AD-INDEX=1,X-AD-COUNT=1/);
  expect(media).not.toContain("com.apple.hls.interstitial");

  const mpd = await (await request.get("/live/test-ads/manifest.mpd")).text();
  expect(mpd).toContain('schemeIdUri="urn:scte:scte35:2014:xml+bin"');

  const inter = await (await request.get("/live/test-ads/v720-i.m3u8")).text();
  const list = /X-ASSET-LIST="([^"]+)"/.exec(inter)?.[1];
  expect(list).toMatch(/\/live\/test-ads\/pod-\d+\.json$/);
  const pod = await request.get(new URL(list).pathname);
  expect(pod.headers()["content-type"]).toContain("application/json");
  expect(await pod.json()).toEqual({ ASSETS: [{ URI: "http://localhost:4100/test-ad/master.m3u8", DURATION: 8 }] });
  expect((await request.get("/live/test-ads/pod-1.json")).status()).toBe(404);
});

test("a break shows 'Ad 1 of 1' with a countdown and link, fires beacons, holds Restart, then the show returns", async ({ page }) => {
  const beacons = [];
  page.on("request", (r) => r.url().endsWith("/api/beacon") && beacons.push(r.method()));
  await page.goto("/?ch=test-ads");
  await expectPlaying(page);
  const badge = page.getByText(/^1 of 1 · \d:\d\d$/);
  // Start checking early in a spot (5+ s left), so the break can't end mid-assertion on a slow machine.
  await expect(page.getByText(/^1 of 1 · 0:0[5-9]$/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("link", { name: /Learn more/ })).toHaveAttribute("href", "/library");
  await expect(page.getByRole("button", { name: "Restart" })).toHaveCount(0);
  await expect(page.locator('[class*="progressBreak"]')).toHaveCount(2);
  await expect.poll(() => beacons.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(4);
  // The spot ends and the programme comes back, in the same stream.
  await expect(badge).toBeHidden({ timeout: 15_000 });
  await expect(heading(page)).toHaveText("Test Card A");
  await expectPlaying(page);
});

test("the beacon endpoint accepts VAST events and rejects junk", async ({ request }) => {
  expect((await request.post("/api/beacon", { data: { adId: "test-ad", event: "midpoint", channelId: "test-ads" } })).status()).toBe(204);
  expect((await request.post("/api/beacon", { data: { adId: "x", event: "hack" } })).status()).toBe(400);
  expect((await request.post("/api/beacon", { data: "{" })).status()).toBe(400);
});

test("Ad Lab: the stitched panel plays the lab channel and reports its numbers", async ({ page }) => {
  await page.goto("/ads");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Three ways to put an ad in a stream");
  await page.getByRole("button", { name: "Start SSAI" }).click();
  const panel = page.getByRole("region", { name: "Stitched into the stream" });
  await expect(panel.getByText(/^\d\.\d\d s$/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("table")).toContainText("Can't tell ads from the show");
});
