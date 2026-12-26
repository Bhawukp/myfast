import { expect, test } from "@playwright/test";

/** Opens the sample clip and waits for the editor and its scan. */
async function openSample(page) {
  await page.goto("/studio");
  await page.getByRole("button", { name: /40-second film clip/ }).click();
  await expect(page.getByRole("textbox", { name: "Video title" })).toHaveValue("Tears of Steel clip", { timeout: 30_000 });
  await expect(page.getByText(/Finding scene changes/)).toBeHidden({ timeout: 60_000 });
}

test("add a break at a suggested spot and a message, export a tall MP4 of the right length", async ({ page }) => {
  test.setTimeout(150_000);
  await openSample(page);
  const panel = page.getByRole("tabpanel");
  await page.getByRole("radio", { name: "Tall" }).check();

  await panel.getByRole("listitem").first().getByRole("button").click();
  await panel.getByLabel("Headline").fill("Chai that travels");
  await panel.getByRole("radio", { name: "Split" }).check();
  const flag = page.getByRole("button", { name: /Ad card break at/ });
  await expect(flag).toBeVisible();
  const before = await flag.getAttribute("aria-label");
  await flag.focus();
  await page.keyboard.press("ArrowRight");
  await expect(flag).not.toHaveAttribute("aria-label", before);

  await page.getByRole("tab", { name: "Messages" }).click();
  await panel.getByRole("button", { name: /Call to action/ }).click();
  await panel.getByLabel("Text", { exact: true }).fill("Follow for part two");
  await expect(page.getByRole("button", { name: /Message “Follow for part two”/ })).toBeVisible();

  await page.getByRole("tab", { name: "Export" }).click();
  const make = panel.getByRole("button", { name: "Make my video" });
  await expect(make).toBeDisabled();
  await panel.getByRole("checkbox", { name: /I own this video/ }).check();
  await make.click();
  await expect(panel.getByRole("heading", { name: "Your video is ready" })).toBeVisible({ timeout: 110_000 });

  // 40 s of film + a 5 s card + the 2 s closing card.
  const video = panel.locator("video");
  await expect.poll(() => video.evaluate((v) => v.readyState)).toBeGreaterThan(0);
  const made = await video.evaluate((v) => ({ w: v.videoWidth, h: v.videoHeight, s: v.duration }));
  expect(made).toMatchObject({ w: 720, h: 1280 });
  expect(Math.abs(made.s - 47)).toBeLessThan(0.3);
  await expect(panel.getByLabel("Caption for your post")).toHaveValue(/#ad/);
  const download = page.waitForEvent("download");
  await panel.getByRole("link", { name: "Download MP4" }).click();
  expect((await download).suggestedFilename()).toBe("tears-of-steel-clip-9x16.mp4");
});

test("an export can be cancelled, and the brand kit is remembered", async ({ page }) => {
  test.setTimeout(100_000);
  await openSample(page);
  const panel = page.getByRole("tabpanel");
  await page.getByRole("tab", { name: "Brand" }).click();
  await panel.getByLabel("Handle").fill("@chaitapes");
  await page.getByRole("tab", { name: "Export" }).click();
  await panel.getByRole("checkbox", { name: /I own this video/ }).check();
  await panel.getByRole("button", { name: "Make my video" }).click();
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByRole("button", { name: "Make my video" })).toBeVisible({ timeout: 20_000 });
  await openSample(page);
  await page.getByRole("tab", { name: "Brand" }).click();
  await expect(panel.getByLabel("Handle")).toHaveValue("@chaitapes");
});

test("a file that isn't a video is refused in plain words", async ({ page }) => {
  await page.goto("/studio");
  await page.locator('input[type="file"]').setInputFiles({ name: "notes.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video at all") });
  await expect(page.getByText(/isn't a video this browser can read/)).toBeVisible({ timeout: 20_000 });
});
