import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { expectPlaying } from "./helpers.js";

test("security headers: pages can't be framed, /embed can", async ({ request }) => {
  const home = await request.get("/");
  expect(home.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(home.headers()["x-content-type-options"]).toBe("nosniff");
  expect(home.headers()["x-powered-by"]).toBeUndefined();

  const embed = await request.get("/embed");
  expect(embed.headers()["content-security-policy"]).toContain("frame-ancestors *");
  expect(embed.headers()["x-frame-options"]).toBeUndefined();
});

test("embed plays a built-in channel inside an iframe on another origin", async ({ page }) => {
  // A third-party page on another origin (the local media server), like a creator's own website.
  mkdirSync("media/.e2e", { recursive: true });
  writeFileSync("media/.e2e/host.html", `<!doctype html><iframe src="http://localhost:3124/embed?ch=night-shift" width="800" height="450" allow="autoplay"></iframe>`);
  await page.goto("http://127.0.0.1:4100/.e2e/host.html");
  const frame = page.frameLocator("iframe");
  await expect(frame.getByRole("link", { name: /Watch on MyFAST/ })).toBeVisible();
  await expect.poll(() => frame.locator("video").evaluate((v) => v.currentTime), { timeout: 30_000 }).toBeGreaterThan(0.5);
});

test("robots, sitemap, manifest and share image are served", async ({ request }) => {
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /embed");
  expect(await (await request.get("/sitemap.xml")).text()).toContain("/guide");
  expect((await request.get("/manifest.webmanifest")).ok()).toBe(true);
  const og = await request.get("/opengraph-image");
  expect(og.headers()["content-type"]).toBe("image/png");
});

test("unknown pages show a designed 404", async ({ page }) => {
  const res = await page.goto("/does-not-exist");
  expect(res.status()).toBe(404);
  await expect(page.getByRole("heading", { name: /nothing on this channel/ })).toBeVisible();
  await page.getByRole("link", { name: "Back to live TV" }).click();
  await expectPlaying(page);
});
