import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium, expect, test } from "@playwright/test";

// Google Chrome no longer loads unpacked extensions from the command line, so this uses Playwright's own
// Chromium (npx playwright install chromium). The speech model itself is exercised by hand, not here.
const DIST = path.resolve("extension/dist");
test.skip(({ browserName }) => browserName !== "chromium");

test("the built extension loads, offers a button on videos and a working popup", async () => {
  execFileSync(process.execPath, ["scripts/build-extension.mjs"]);
  const context = await chromium.launchPersistentContext("", { channel: "chromium", args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`] });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const id = new URL(worker.url()).host;
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://site.test/", (r) => r.fulfill({ contentType: "text/html", body: "<video style='width:640px;height:360px;background:#333'></video>" }));
    await page.goto("http://site.test/");
    const host = page.locator('html > div[popover="manual"]');
    await expect.poll(() => host.evaluateAll((els) => els.some((e) => e.matches(":popover-open")))).toBe(true);
    // Our layer covers the page but never gets in the way of it.
    expect(await page.evaluate(() => document.elementFromPoint(400, 200).tagName)).toBe("VIDEO");
    expect(errors).toEqual([]);

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await expect(popup.getByRole("heading", { name: "LiveDub" })).toBeVisible();
    await popup.getByLabel("Language").selectOption("es");
    await popup.getByRole("radio", { name: "Spoken dub" }).check();
    await popup.reload();
    await expect(popup.getByLabel("Language")).toHaveValue("es");
    await expect(popup.getByRole("radio", { name: "Spoken dub" })).toBeChecked();
  } finally {
    await context.close();
  }
});
