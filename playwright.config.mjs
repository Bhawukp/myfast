import { defineConfig } from "@playwright/test";

// The e2e build plays media from the local media server and adds the 30-second test-card channel (999).
const env = { NEXT_PUBLIC_MEDIA_BASE_URL: "http://localhost:4100", NEXT_PUBLIC_TEST_CHANNEL: "1" };

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: 0,
  // Each worker is a Chrome decoding live video; more than two starve a laptop and make timings flaky.
  workers: 2,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3124",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    // Real Chrome: Playwright's bundled Chromium has no H.264/AAC decoders.
    channel: "chrome",
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  webServer: [
    // NEXT_PUBLIC_ values are inlined at build time, so the e2e run builds its own copy into .next-e2e.
    {
      command: "npx next build && npx next start -p 3124",
      url: "http://localhost:3124",
      reuseExistingServer: true,
      timeout: 300_000,
      env: { ...env, NEXT_DIST_DIR: ".next-e2e" },
    },
    { command: "node scripts/serve-media.mjs --port 4100", port: 4100, reuseExistingServer: true },
  ],
});
