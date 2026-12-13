import { test } from "node:test";
import assert from "node:assert/strict";
import { dashDuration, firstVariantUrl, formatRuntime, hlsMediaDuration, isHlsMaster, parseIsoDuration } from "../src/lib/manifest.js";

test("parseIsoDuration handles DASH-style durations", () => {
  assert.equal(parseIsoDuration("PT0H14M48.0S"), 888);
  assert.equal(parseIsoDuration("PT1H"), 3600);
  assert.equal(parseIsoDuration("PT634.566S"), 634.566);
  assert.equal(parseIsoDuration("P1DT1S"), 86401);
  assert.equal(parseIsoDuration("PT"), null);
  assert.equal(parseIsoDuration("garbage"), null);
});

test("dashDuration reads static MPDs and returns null for live ones", () => {
  assert.equal(dashDuration('<MPD type="static" mediaPresentationDuration="PT9M56S">'), 596);
  assert.equal(dashDuration('<MPD type="dynamic" minimumUpdatePeriod="PT2S">'), null);
});

const master = ["#EXTM3U", '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360', "", "low/index.m3u8", "#EXT-X-STREAM-INF:BANDWIDTH=2000000", "hi/index.m3u8"].join("\n");

test("finds and resolves the first HLS variant", () => {
  assert.ok(isHlsMaster(master));
  assert.equal(firstVariantUrl(master, "https://cdn.test/v/master.m3u8"), "https://cdn.test/v/low/index.m3u8");
  assert.equal(firstVariantUrl("#EXTM3U\n#EXTINF:4,\na.ts", "https://cdn.test/"), null);
});

test("hlsMediaDuration sums segments for VOD and rejects live playlists", () => {
  const vod = "#EXTM3U\n#EXTINF:4.0,\na.ts\n#EXTINF:3.5,\nb.ts\n#EXT-X-ENDLIST";
  assert.equal(hlsMediaDuration(vod), 7.5);
  assert.equal(hlsMediaDuration(vod.replace("#EXT-X-ENDLIST", "")), null);
});

test("formatRuntime", () => {
  assert.equal(formatRuntime(596), "9:56");
  assert.equal(formatRuntime(3725), "1:02:05");
  assert.equal(formatRuntime(null), "—");
});
