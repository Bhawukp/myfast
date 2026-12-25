/**
 * Where the packaged house-format media lives (CMAF segments, one folder per title). In production that's
 * the GitHub Pages repo; e2e tests and local work point it at `npm run media:serve` (http://localhost:4100).
 * NEXT_PUBLIC_ so the same value is inlined for the browser (library streams) and the server (live playlists).
 */
export const MEDIA_BASE_URL = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL || "https://bhawukp.github.io/myfast-media").replace(/\/$/, "");

/** Same-origin paths of a built-in channel's live stream (served by app/live/[channel]/[file]/route.js). */
export const livePaths = (channelId) => ({
  hls: `/live/${channelId}/master.m3u8`,
  dash: `/live/${channelId}/manifest.mpd`,
});

/**
 * A test-only channel of 30-second test-card programmes, so e2e can cross programme boundaries quickly.
 * Only exists when NEXT_PUBLIC_TEST_CHANNEL=1 at build time (the Playwright web server sets it).
 */
export const TEST_CHANNEL_ENABLED = process.env.NEXT_PUBLIC_TEST_CHANNEL === "1";
