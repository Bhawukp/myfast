import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMpd } from "../src/lib/live/mediaIndex.js";
import { slotPieces } from "../src/lib/live/pieces.js";
import { dashManifest, hlsMaster, hlsMedia, isStitchable, windowSegments } from "../src/lib/live/playlist.js";

// Two titles: A is 20 s (5 × 4 s), B is 10 s (4 + 4 + 2 s). Audio uses AAC-like uneven segments.
const video = (segments, width, height, bandwidth) => ({ kind: "video", timescale: 1000, bandwidth, codecs: "avc1.64001f", width, height, segments });
const audio = (segments) => ({ kind: "audio", timescale: 48000, bandwidth: 96000, codecs: "mp4a.40.2", channels: 2, segments });
const title = (videoSegs, audioSegs) => ({
  durationSec: videoSegs.reduce((s, [d, n]) => s + d * n, 0) / 1000,
  tracks: { v720: video(videoSegs, 1280, 720, 1_100_000), audio: audio(audioSegs) },
});
const titles = {
  a: title([[4000, 5]], [[192512, 1], [191488, 1], [192512, 1], [191488, 1], [192000, 1]]),
  b: title([[4000, 2], [2000, 1]], [[192000, 2], [96000, 1]]),
};
const EPOCH = Date.parse("2026-01-01T00:00:00Z");
// A channel without ads: each slot is one programme piece.
const plain = (titleId, runtimeSec) => slotPieces({ channelId: "test", index: 0, titleId, runtimeSec, policy: null, inventory: [], durations: {} }).pieces;
const channel = {
  id: "test",
  epochMs: EPOCH,
  items: [
    { key: "a", titleId: "a", durationSec: 20, title: 'Alpha "One"', pieces: plain("a", 20) },
    { key: "b", titleId: "b", durationSec: 10, title: "Beta & <Two>", pieces: plain("b", 10) },
  ],
};
const base = "https://media.example/m";
const at = (sec) => EPOCH + sec * 1000;
const tags = (text, tag) => text.split("\n").filter((l) => l.startsWith(tag));
const num = (text, tag) => Number(tags(text, tag)[0].split(":")[1]);
const uris = (text) => text.split("\n").filter((l) => l.startsWith("http"));

test("master lists the 720p variant with the audio group and peak bandwidth", () => {
  const m = hlsMaster(channel, titles);
  assert.match(m, /#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio".*URI="audio.m3u8"/);
  assert.match(m, /BANDWIDTH=1196000,CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=1280x720/);
  assert.match(m, /RESOLUTION=1280x720.*\nv720\.m3u8\n$/);
  assert.equal(m.match(/#EXT-X-STREAM-INF/g).length, 1);
});

test("only segments that have fully elapsed are listed", () => {
  const p = hlsMedia(channel, titles, "v720", { nowMs: at(9), baseUrl: base });
  assert.deepEqual(uris(p), [`${base}/a/v720/1.m4s`, `${base}/a/v720/2.m4s`]);
  assert.equal(num(p, "#EXT-X-MEDIA-SEQUENCE"), 0);
  assert.equal(num(p, "#EXT-X-DISCONTINUITY-SEQUENCE"), 0);
  assert.equal(tags(p, "#EXT-X-DISCONTINUITY").filter((l) => l === "#EXT-X-DISCONTINUITY").length, 0);
  assert.match(p, /#EXT-X-MAP:URI="https:\/\/media.example\/m\/a\/v720\/init.mp4"/);
  assert.match(p, /#EXT-X-PROGRAM-DATE-TIME:2026-01-01T00:00:00.000Z/);
  assert.ok(!p.includes("#EXT-X-ENDLIST"));
});

test("a programme boundary gets a discontinuity, its own init segment and date-time", () => {
  const p = hlsMedia(channel, titles, "v720", { nowMs: at(29), baseUrl: base });
  const lines = p.split("\n");
  const i = lines.indexOf(`${base}/b/v720/1.m4s`);
  assert.ok(i > 0);
  const before = lines.slice(lines.indexOf(`${base}/a/v720/5.m4s`) + 1, i);
  assert.deepEqual(
    before.map((l) => l.split(":")[0]),
    ["#EXT-X-DISCONTINUITY", "#EXT-X-MAP", "#EXT-X-DATERANGE", "#EXT-X-PROGRAM-DATE-TIME", "#EXTINF"],
  );
  assert.match(p, /#EXT-X-PROGRAM-DATE-TIME:2026-01-01T00:00:20.000Z/);
  assert.match(p, /X-TITLE="Beta & <Two>"/);
  assert.match(p, /X-TITLE="Alpha 'One'"/);
});

test("sequence numbers are absolute and stable across requests and loops", () => {
  const dvrSec = 12; // tiny window so the head slides
  // Loop = 30 s, 8 video segments. At t = 3 loops + 18 s, window [3*30+6, 3*30+18].
  const p = hlsMedia(channel, titles, "v720", { nowMs: at(108), baseUrl: base, dvrSec });
  // a: 8–12 s and 12–16 s have aired; 16–20 s has not finished, 4–8 s is before the window.
  assert.deepEqual(uris(p), [`${base}/a/v720/3.m4s`, `${base}/a/v720/4.m4s`]);
  assert.equal(num(p, "#EXT-X-MEDIA-SEQUENCE"), 3 * 8 + 2);
  // Programmes 0..5 aired before (ordinal of this airing is 6); its tag has slid out, so all 6 count.
  assert.equal(num(p, "#EXT-X-DISCONTINUITY-SEQUENCE"), 6);

  // The same segment keeps its number in a later request.
  const later = hlsMedia(channel, titles, "v720", { nowMs: at(113), baseUrl: base, dvrSec });
  const seq = num(later, "#EXT-X-MEDIA-SEQUENCE");
  const firstLater = uris(later)[0];
  const indexInFirst = uris(p).indexOf(firstLater);
  assert.ok(indexInFirst > 0);
  assert.equal(seq, num(p, "#EXT-X-MEDIA-SEQUENCE") + indexInFirst);
});

test("discontinuity sequence counts only removed tags when a programme start heads the window", () => {
  // Programme b of loop 2 (ordinal 5) starts at 80 s. Window [80, 89] starts exactly on it.
  const p = hlsMedia(channel, titles, "v720", { nowMs: at(89), baseUrl: base, dvrSec: 9 });
  assert.equal(uris(p)[0], `${base}/b/v720/1.m4s`);
  assert.equal(p.split("\n").filter((l) => l === "#EXT-X-DISCONTINUITY").length, 1);
  assert.equal(num(p, "#EXT-X-DISCONTINUITY-SEQUENCE"), 4);
  assert.equal(num(p, "#EXT-X-MEDIA-SEQUENCE"), 2 * 8 + 5);
});

test("audio uses its own segment timeline", () => {
  const p = hlsMedia(channel, titles, "audio", { nowMs: at(12.1), baseUrl: base });
  assert.deepEqual(tags(p, "#EXTINF"), ["#EXTINF:4.01067,", "#EXTINF:3.98933,", "#EXTINF:4.01067,"]);
  assert.equal(num(p, "#EXT-X-TARGETDURATION"), 4);
});

test("window never reaches before the channel epoch", () => {
  const segs = windowSegments(channel, titles, "v720", at(5), 1800);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].segs[0].startMs, EPOCH);
});

test("DASH: dynamic, one Period per programme with absolute BaseURL and truncated timeline", () => {
  const mpd = dashManifest(channel, titles, { nowMs: at(37), baseUrl: base, dvrSec: 30 });
  assert.match(mpd, /type="dynamic"/);
  assert.match(mpd, /availabilityStartTime="2026-01-01T00:00:00.000Z"/);
  assert.match(mpd, /timeShiftBufferDepth="PT30S"/);
  const periods = [...mpd.matchAll(/<Period id="(\d+)" start="([^"]+)">/g)].map((m) => [m[1], m[2]]);
  // Window [7, 37]: a#0 from 8 s, b#1 at 20 s, a#2 at 30 s (only 30–34 has elapsed).
  assert.deepEqual(periods, [["0", "PT0S"], ["1", "PT20S"], ["2", "PT30S"]]);
  assert.match(mpd, /<BaseURL>https:\/\/media.example\/m\/b\/<\/BaseURL>/);
  // a#0 lost its first two segments to the window: startNumber 3, first t = 8000.
  assert.match(mpd, /startNumber="3" initialization="v720\/init.mp4" media="v720\/\$Number\$.m4s"><SegmentTimeline><S t="8000" d="4000" r="2"\/>/);
  assert.match(mpd, /Beta &amp; &lt;Two&gt;/);
  assert.match(mpd, /<UTCTiming /);
});

test("isStitchable needs every house track for every item", () => {
  assert.equal(isStitchable(channel, titles), true);
  assert.equal(isStitchable({ ...channel, items: [{ titleId: "missing", pieces: plain("missing", 4) }] }, titles), false);
  assert.equal(isStitchable({ ...channel, items: [] }, titles), false);
});

test("parseMpd reads Shaka Packager output into run-length timelines", () => {
  const xml = `<MPD><Period><AdaptationSet contentType="video">
  <Representation id="0" bandwidth="1000" codecs="avc1.64001f" width="1280" height="720"><SegmentTemplate timescale="12288" initialization="v720/init.mp4" media="v720/$Number$.m4s" startNumber="1"><SegmentTimeline><S t="0" d="49152" r="1"/><S t="98304" d="24576"/></SegmentTimeline></SegmentTemplate></Representation>
  </AdaptationSet><AdaptationSet contentType="audio"><Representation id="2" bandwidth="96000" codecs="mp4a.40.2"><AudioChannelConfiguration value="2"/><SegmentTemplate timescale="48000" initialization="audio/init.mp4" media="audio/$Number$.m4s" startNumber="1"><SegmentTimeline><S t="0" d="192512"/><S t="192512" d="191488"/></SegmentTimeline></SegmentTemplate></Representation></AdaptationSet></Period></MPD>`;
  const t = parseMpd(xml);
  assert.equal(t.durationSec, 10);
  assert.deepEqual(t.tracks.v720.segments, [[49152, 2], [24576, 1]]);
  assert.deepEqual(t.tracks.audio.segments, [[192512, 1], [191488, 1]]);
  assert.equal(t.tracks.v720.width, 1280);
  assert.throws(() => parseMpd(xml.replace('t="98304"', 't="1"')), /gap/);
  assert.throws(() => parseMpd(xml.replace(/<AdaptationSet contentType="audio">[\s\S]*?<\/AdaptationSet>/, "")), /audio/);
});

test("the committed media index covers every built-in channel, and runtimes match the packaged media", async () => {
  const { default: index } = await import("../src/content/media-index.json", { with: { type: "json" } });
  const { channels } = await import("../src/content/channels.js");
  const { titleById } = await import("../src/content/library.js");
  const { builtinById } = await import("../src/lib/lineup.js");
  for (const c of channels) {
    assert.ok(builtinById[c.id].live, `${c.id} is not live`);
    assert.ok(isStitchable(builtinById[c.id], index.titles), `${c.id} is not fully packaged`);
    for (const id of c.playlist) assert.equal(titleById[id].runtimeSec, index.titles[id].durationSec, `${id} runtime`);
  }
});

test("every packaged video segment lasts exactly 4 s except each title's last (pieces split on that)", async () => {
  const { default: index } = await import("../src/content/media-index.json", { with: { type: "json" } });
  for (const [id, t] of Object.entries(index.titles)) {
    const v = t.tracks.v720;
    const runs = v.segments;
    const exact = runs.slice(0, -1).every(([d]) => d === 4 * v.timescale) && runs.at(-1)[0] <= 4 * v.timescale;
    const lastRunOk = runs.length === 1 || runs.at(-1)[1] === 1 || runs.at(-1)[0] === 4 * v.timescale;
    assert.ok(exact && lastRunOk, `${id}: ${JSON.stringify(runs)}`);
  }
});
