import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { clickControl, expectPlaying, heading } from "./helpers.js";

// Channel 999 (enabled only in the e2e build) airs two 30-second test-card programmes on a loop,
// so a live programme boundary comes every 30 s.
test.skip(!existsSync("media/test-card/manifest.mpd"), "run: npm run media:package -- <file> test-card");

const BASE = "http://localhost:3124";

test("live routes serve playlists with the right headers; unknown channels 404", async ({ request }) => {
  const master = await request.get("/live/test-card/master.m3u8");
  expect(master.status()).toBe(200);
  expect(master.headers()["content-type"]).toBe("application/vnd.apple.mpegurl");
  expect(master.headers()["access-control-allow-origin"]).toBe("*");
  expect(master.headers()["cache-control"]).toContain("s-maxage=2");
  expect(await master.text()).toContain('#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio"');

  const media = await (await request.get("/live/test-card/v720.m3u8")).text();
  expect(media).toMatch(/#EXT-X-MEDIA-SEQUENCE:\d+/);
  expect(media).toContain("#EXT-X-DISCONTINUITY\n");
  expect(media).toContain("#EXT-X-PROGRAM-DATE-TIME:");
  expect(media).not.toContain("#EXT-X-ENDLIST");

  const mpd = await request.get("/live/test-card/manifest.mpd");
  expect(mpd.headers()["content-type"]).toBe("application/dash+xml");
  expect((await mpd.text()).match(/<Period /g).length).toBeGreaterThan(1);

  expect((await request.get("/live/nope/master.m3u8")).status()).toBe(404);
  expect((await request.get("/live/test-card/secret.txt")).status()).toBe(404);
});

test("ffprobe opens the live HLS stream like any other player", async () => {
  let ffprobe = null;
  try {
    execFileSync("ffprobe", ["-version"], { stdio: "ignore" });
    ffprobe = "ffprobe";
  } catch {
    test.skip(true, "ffprobe not on PATH");
  }
  const out = execFileSync(ffprobe, ["-v", "error", "-show_entries", "stream=codec_name,width", "-of", "csv=p=0", `${BASE}/live/test-card/master.m3u8`], {
    encoding: "utf8",
    timeout: 45_000,
  });
  expect(out).toContain("h264");
  expect(out).toContain("aac");
});

for (const fmt of ["hls", "dash"]) {
  test(`${fmt.toUpperCase()}: plays live and crosses a programme boundary without reloading`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`/?ch=test-card${fmt === "dash" ? "&fmt=dash" : ""}`);
    await expectPlaying(page);
    await expect(page.getByTitle("You're watching live")).toBeVisible();
    await page.evaluate(() => (window.__sameDocument = true));
    const first = await heading(page).textContent();
    expect(first).toMatch(/^Test Card [AB]$/);
    const other = first.endsWith("A") ? "Test Card B" : "Test Card A";
    await expect(heading(page)).toHaveText(other, { timeout: 45_000 });
    await expectPlaying(page);
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    // Still decoding new frames after the boundary.
    const t0 = await page.locator("video").evaluate((v) => v.currentTime);
    await expect.poll(() => page.locator("video").evaluate((v) => v.currentTime)).toBeGreaterThan(t0 + 1);
  });
}

test("Restart goes back to the programme start; Go live returns", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/?ch=test-card");
  await expectPlaying(page);
  const restart = page.getByRole("button", { name: "Restart" });
  const playhead = page.locator("[data-playhead]");
  // Wait until the picture is ≥ 16 s into a 30-second programme, so restarting puts us clearly behind live.
  const intoProgramme = async () => ((Number(await playhead.getAttribute("data-playhead")) - Date.parse("2026-01-01T00:00:00Z")) / 1000) % 30;
  await expect.poll(intoProgramme, { timeout: 45_000, intervals: [250] }).toBeGreaterThan(16);
  await expect(restart).toBeVisible();
  const before = Number(await playhead.getAttribute("data-playhead"));
  await clickControl(page, restart);
  await expect.poll(async () => before - Number(await playhead.getAttribute("data-playhead"))).toBeGreaterThan(12_000);
  expect(await intoProgramme()).toBeLessThan(6);
  const goLive = page.getByRole("button", { name: /Go live/ });
  await expect(goLive).toBeVisible();
  await clickControl(page, goLive);
  await expect(page.getByTitle("You're watching live")).toBeVisible();
});

test("stats panel offers the live URLs for other players", async ({ page }) => {
  await page.goto("/?ch=test-card");
  await expectPlaying(page);
  await page.keyboard.press("i");
  const panel = page.getByRole("complementary", { name: "Stats for nerds" });
  await expect(panel).toContainText(`${BASE}/live/test-card/master.m3u8`);
  await expect(panel).toContainText(`${BASE}/live/test-card/manifest.mpd`);
});
