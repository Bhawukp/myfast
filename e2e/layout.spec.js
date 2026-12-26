import { expect, test } from "@playwright/test";

const PAGES = ["/", "/guide", "/library", "/ask?q=robots", "/create", "/studio", "/livedub", "/ads", "/qoe"];

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("no page scrolls sideways", async ({ page }) => {
    test.setTimeout(90_000);
    // A recorded session, so the stream quality page shows its table and chart.
    await page.goto("/");
    await expect.poll(() => page.locator("video").evaluate((v) => v.currentTime), { timeout: 30_000 }).toBeGreaterThan(0);
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
      const { content, screen } = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth }));
      expect(content, path).toBeLessThanOrEqual(screen);
    }
  });

  test("the tab bar reaches every page, through More for the rest", async ({ page }) => {
    await page.goto("/guide");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Guide" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("button", { name: "More" }).click();
    await nav.getByRole("link", { name: /^Studio/ }).last().click();
    await expect(page).toHaveURL(/\/studio$/);
    await expect(page.locator("#nav-more")).toBeHidden();
  });
});

test("desktop: the More menu opens and leads to the extension page", async ({ page }) => {
  await page.goto("/library");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("button", { name: "More" }).click();
  await nav.getByRole("link", { name: /LiveDub extension/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Subtitles for any video on the web");
});
