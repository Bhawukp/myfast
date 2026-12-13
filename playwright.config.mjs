import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: 0,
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
    { command: "npx next start -p 3124", url: "http://localhost:3124", reuseExistingServer: true, timeout: 60_000 },
    { command: "node scripts/serve-media.mjs --port 4100", port: 4100, reuseExistingServer: true },
  ],
});
