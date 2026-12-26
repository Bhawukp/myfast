import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES, parsePlaylist } from "../src/lib/livedub/engine.js";

const PLAYLIST = `#EXTM3U
#EXT-X-VERSION:7
#EXT-X-TARGETDURATION:4
#EXT-X-MEDIA-SEQUENCE:10
#EXT-X-MAP:URI="https://media.example/film/audio/init.mp4"
#EXT-X-PROGRAM-DATE-TIME:2026-12-25T10:00:00.000Z
#EXTINF:4.01067,
https://media.example/film/audio/5.m4s
#EXTINF:3.98933,
https://media.example/film/audio/6.m4s
#EXT-X-DISCONTINUITY
#EXT-X-MAP:URI="https://media.example/ad/audio/init.mp4"
#EXT-X-DATERANGE:ID="x",CLASS="com.myfast.ad",START-DATE="2026-12-25T10:00:08.000Z",DURATION=15.000
#EXT-X-PROGRAM-DATE-TIME:2026-12-25T10:00:08.000Z
#EXTINF:4.00000,
https://media.example/ad/audio/1.m4s
`;

test("parsePlaylist maps every segment to its init segment and wall-clock time", () => {
  const segs = parsePlaylist(PLAYLIST, "https://app.example/live/ch/audio.m3u8");
  assert.equal(segs.length, 3);
  const t0 = Date.parse("2026-12-25T10:00:00.000Z");
  assert.deepEqual(
    segs.map((s) => [s.url.split("/").slice(-3).join("/"), s.init.split("/").slice(-3).join("/"), Math.round(s.startMs - t0), Math.round(s.durMs)]),
    [
      ["film/audio/5.m4s", "film/audio/init.mp4", 0, 4011],
      ["film/audio/6.m4s", "film/audio/init.mp4", 4011, 3989],
      ["ad/audio/1.m4s", "ad/audio/init.mp4", 8000, 4000],
    ],
  );
});

test("relative segment URLs resolve against the playlist", () => {
  const segs = parsePlaylist('#EXT-X-MAP:URI="i.mp4"\n#EXT-X-PROGRAM-DATE-TIME:2026-01-01T00:00:00Z\n#EXTINF:4,\n1.m4s\n', "https://h.example/a/b.m3u8");
  assert.equal(segs[0].url, "https://h.example/a/1.m4s");
  assert.equal(segs[0].init, "https://h.example/a/i.mp4");
});

test("languages: on-device fallback models cover the core set; the rest need Chrome's translator", () => {
  const core = LANGUAGES.filter((l) => !l.builtinOnly).map((l) => l.code);
  assert.deepEqual(core, ["en", "hi", "es", "fr", "de"]);
  assert.ok(LANGUAGES.every((l) => l.label && l.native));
});
