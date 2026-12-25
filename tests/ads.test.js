import assert from "node:assert/strict";
import { test } from "node:test";
import { contentSecAt, pieceAt, podAround, podFor, slotPieces } from "../src/lib/live/pieces.js";
import { dashManifest, hlsMedia, podAssetList, windowSegments } from "../src/lib/live/playlist.js";
import { crc32mpeg, spliceInsert, toBase64, toHex } from "../src/lib/live/scte35.js";

const durations = { film: 130, ad1: 15, ad2: 15, ad3: 15, ident: 5, out: 3, in: 3 };
const policy = { breakEverySec: 60, podSec: 30 };
const branding = { ident: "ident", breakOut: "out", breakIn: "in" };
const slot = (o = {}) =>
  slotPieces({ channelId: "ch", index: 0, titleId: "film", runtimeSec: 130, policy, inventory: ["ad1", "ad2", "ad3"], branding, durations, ...o });

test("a slot airs: opening pod, ident, then the film cut on segment boundaries with bumpered breaks", () => {
  const { pieces, slotSec } = slot();
  assert.deepEqual(
    pieces.map((p) => `${p.kind}:${p.mediaId}`),
    ["ad:ad2", "ad:ad3", "ident:ident", "programme:film", "bumper:out", "ad:ad1", "ad:ad2", "bumper:in", "programme:film"],
  );
  // 130 s film, break every 60 s: cut at 60 s (segment 15); 120 s would leave 10 s (< 60) so it's skipped.
  const parts = pieces.filter((p) => p.kind === "programme");
  assert.deepEqual(parts.map((p) => [p.seg, p.durationSec, p.contentFromSec]), [[[0, 15], 60, 0], [[15, null], 70, 60]]);
  assert.equal(slotSec, 30 + 5 + 60 + 3 + 30 + 3 + 70);
  // Starts are cumulative and the pod knows its size.
  pieces.reduce((t, p) => (assert.equal(p.startSec, t), t + p.durationSec), 0);
  assert.deepEqual(pieces[5].ad, { id: "ad1", index: 1, count: 2, breakIndex: 1, podSec: 30 });
});

test("no policy or no packaged spots: the slot is the ident and the film", () => {
  assert.deepEqual(slot({ policy: null }).pieces.map((p) => p.kind), ["ident", "programme"]);
  assert.deepEqual(slot({ inventory: ["missing"] }).pieces.map((p) => p.kind), ["ident", "programme"]);
  assert.deepEqual(slot({ policy: null, branding: {} }).pieces.map((p) => p.kind), ["programme"]);
});

test("pods rotate deterministically and fill to the pod length", () => {
  assert.deepEqual(podFor(["a", "b", "c"], { a: 15, b: 15, c: 15 }, 30, 4), ["b", "c"]);
  assert.deepEqual(podFor(["a", "b"], { a: 15, b: 15 }, 15, 0), ["a"]);
  assert.deepEqual(podFor(["a"], { a: 15 }, 60, 0), ["a"], "never repeats a spot in one pod");
  assert.deepEqual(podFor([], {}, 30, 0), []);
  assert.deepEqual(slot().pieces, slot().pieces, "same input, same pieces");
});

test("pieceAt / podAround / contentSecAt find what's on air", () => {
  const { pieces, slotSec } = slot();
  const airing = { startMs: 1_000_000, item: { pieces, durationSec: slotSec } };
  const at = (sec) => airing.startMs + sec * 1000;
  assert.equal(pieceAt(airing, at(0)).piece.mediaId, "ad2");
  const second = pieceAt(airing, at(20));
  assert.equal(second.piece.ad.index, 2);
  assert.equal(podAround(airing, second.index, second.intoSec).remainingSec, 10);
  assert.equal(contentSecAt(airing, at(20)), null);
  assert.equal(contentSecAt(airing, at(35 + 12)), 12);
  assert.equal(contentSecAt(airing, at(slotSec - 1)), 129);
  assert.equal(pieceAt(airing, at(slotSec)), null);
});

test("SCTE-35 splice_insert: valid section, CRC, out with duration and in", () => {
  const out = spliceInsert({ eventId: 42, out: true, durationSec: 30, availNum: 1 });
  assert.equal(out[0], 0xfc);
  const sectionLength = ((out[1] & 0x0f) << 8) | out[2];
  assert.equal(sectionLength, out.length - 3);
  assert.equal(crc32mpeg(out), 0, "CRC over section + CRC is zero for CRC-32/MPEG-2");
  assert.equal(out[13], 0x05, "splice_command_type splice_insert");
  assert.deepEqual([...out.slice(14, 18)], [0, 0, 0, 42], "event id");
  assert.equal(out[19] & 0x80, 0x80, "out_of_network");
  assert.equal(out[19] & 0x20, 0x20, "duration_flag");
  const ticks = (out[20] & 1) * 2 ** 32 + ((out[21] << 24) >>> 0) + (out[22] << 16) + (out[23] << 8) + out[24];
  assert.equal(ticks, 30 * 90000);
  const back = spliceInsert({ eventId: 42, out: false });
  assert.equal(crc32mpeg(back), 0);
  assert.equal(back[19] & 0xa0, 0, "in: not out of network, no duration");
  assert.match(toHex(out), /^0xFC30[0-9A-F]+$/);
  assert.equal(Buffer.from(toBase64(out), "base64").length, out.length);
  // Known-good CRC check value for "123456789".
  assert.equal(crc32mpeg(new TextEncoder().encode("123456789")), 0x0376e6e7);
});

// --- Stitching with breaks --------------------------------------------------------------------------
const track = (kind, seconds, timescale) => {
  const full = Math.floor(seconds / 4);
  const rest = seconds - full * 4;
  const segments = [[4 * timescale, full], ...(rest ? [[rest * timescale, 1]] : [])];
  return kind === "video"
    ? { kind, timescale, bandwidth: 1_000_000, codecs: "avc1.64001f", width: 1280, height: 720, segments }
    : { kind, timescale, bandwidth: 96_000, codecs: "mp4a.40.2", channels: 2, segments };
};
const media = (seconds) => ({ durationSec: seconds, tracks: { v720: track("video", seconds, 1000), audio: track("audio", seconds, 48000) } });
const titles = { film: media(130), ad1: media(15), ad2: media(15), ad3: media(15), ident: media(5), out: media(3), in: media(3) };
const EPOCH = Date.parse("2026-01-01T00:00:00Z");
const { pieces, slotSec } = slot();
const channel = { id: "ch", epochMs: EPOCH, items: [{ key: "film", titleId: "film", title: "Film", durationSec: slotSec, pieces }] };
const base = "https://media.example/m";
const at = (sec) => EPOCH + sec * 1000;

test("HLS: every piece is a discontinuity; breaks carry SCTE-35, CUE-OUT/IN and per-spot dateranges", () => {
  const text = hlsMedia(channel, titles, "v720", { nowMs: at(slotSec - 1), baseUrl: base, dvrSec: 1800 });
  const lines = text.split("\n");
  assert.equal(lines.filter((l) => l === "#EXT-X-DISCONTINUITY").length, pieces.length - 1);
  assert.equal(lines.filter((l) => l.startsWith("#EXT-X-MAP")).length, pieces.length);
  assert.equal(lines.filter((l) => l.startsWith("#EXT-X-CUE-OUT:DURATION=30.000")).length, 2);
  assert.equal(lines.filter((l) => l === "#EXT-X-CUE-IN").length, 2);
  const outs = lines.filter((l) => l.includes("SCTE35-OUT=0xFC"));
  const ins = lines.filter((l) => l.includes("SCTE35-IN=0xFC"));
  assert.equal(outs.length, 2);
  assert.equal(ins.length, 2);
  // The closing tag reuses the opening tag's ID and START-DATE.
  const id = (l) => /ID="([^"]+)"/.exec(l)[1];
  const start = (l) => /START-DATE="([^"]+)"/.exec(l)[1];
  assert.deepEqual(outs.map(id), ins.map(id));
  assert.deepEqual(outs.map(start), ins.map(start));
  const spots = lines.filter((l) => l.includes('CLASS="com.myfast.ad"'));
  assert.equal(spots.length, 4);
  assert.match(spots[0], /X-AD-ID="ad2",X-AD-INDEX=1,X-AD-COUNT=2/);
  // The second programme part resumes the film at segment 16 (index 15), after the break.
  const filmUris = lines.filter((l) => l.startsWith(`${base}/film/v720/`));
  assert.ok(filmUris.includes(`${base}/film/v720/15.m4s`) && filmUris.includes(`${base}/film/v720/16.m4s`));
  assert.equal(new Set(filmUris).size, filmUris.length, "no film segment airs twice");
  assert.ok(!text.includes("com.apple.hls.interstitial"));
});

test("HLS: sequence numbers stay absolute and continuous across pieces and loops", () => {
  const seqAt = (sec, dvr) => Number(/#EXT-X-MEDIA-SEQUENCE:(\d+)/.exec(hlsMedia(channel, titles, "v720", { nowMs: at(sec), baseUrl: base, dvrSec: dvr }))[1]);
  const perLoop = windowSegments(channel, titles, "v720", at(slotSec), 1e6).reduce((n, g) => n + g.segs.length, 0);
  // Pods: 4 + 4 segments, ident 2, part 1 15, bumper 1, pod 8, bumper 1, part 2 18.
  assert.equal(perLoop, 8 + 2 + 15 + 1 + 8 + 1 + 18);
  // With a 20 s window the head never jumps back or skips more than the short tail segments allow.
  let last = seqAt(40, 20);
  for (let t = 44; t < slotSec * 2; t += 4) {
    const s = seqAt(t, 20);
    assert.ok(s >= last && s <= last + 2, `t=${t}: ${last} → ${s}`);
    last = s;
  }
  assert.equal(seqAt(slotSec + 21, 20) - seqAt(21, 20), perLoop);
});

test("HLS Interstitials flavour announces each break with an asset list of the same spots", () => {
  const text = hlsMedia(channel, titles, "v720", {
    nowMs: at(slotSec - 1),
    baseUrl: base,
    dvrSec: 1800,
    assetListUrl: (n) => `https://app.example/live/ch/pod-${n}.json`,
  });
  const tags = text.split("\n").filter((l) => l.includes('CLASS="com.apple.hls.interstitial"'));
  assert.equal(tags.length, 2);
  assert.match(tags[0], /X-ASSET-LIST="https:\/\/app.example\/live\/ch\/pod-0.json",X-RESUME-OFFSET=30.000,X-RESTRICT="SKIP,JUMP"/);
  const list = podAssetList(channel, 0, base);
  assert.deepEqual(list, { ASSETS: [{ URI: `${base}/ad2/master.m3u8`, DURATION: 15 }, { URI: `${base}/ad3/master.m3u8`, DURATION: 15 }] });
  const mid = /pod-(\d+)\.json/.exec(tags[1])[1];
  assert.equal(podAssetList(channel, Number(mid), base).ASSETS.length, 2);
  assert.equal(podAssetList(channel, 1, base), null, "the second spot doesn't open a break");
  assert.equal(podAssetList(channel, 2, base), null, "the ident isn't a break");
  assert.deepEqual(podAssetList(channel, pieces.length, base), list, "next loop, same break");
});

test("DASH: one Period per piece, SCTE-35 binary event at each break, offset for the resumed film", () => {
  const mpd = dashManifest(channel, titles, { nowMs: at(slotSec - 1), baseUrl: base, dvrSec: 1800 });
  assert.equal((mpd.match(/<Period /g) ?? []).length, pieces.length);
  const scte = [...mpd.matchAll(/<Binary>([^<]+)<\/Binary>/g)].map((m) => Buffer.from(m[1], "base64"));
  assert.equal(scte.length, 2);
  for (const b of scte) assert.equal(crc32mpeg(b), 0);
  // Part two of the film starts at media time 60 s (segment 16).
  assert.match(mpd, /presentationTimeOffset="60000" startNumber="16"/);
});

test("HLS: summed EXTINFs land exactly on every piece's PROGRAM-DATE-TIME, even when AAC audio overshoots", () => {
  // Like real AAC: a 15 s spot carries 15.0187 s of audio, a film part's audio runs a few ms long.
  const aac = (seconds) => {
    const t = media(seconds);
    const runs = t.tracks.audio.segments.map(([d, n]) => [d, n]);
    runs[runs.length - 1] = [runs.at(-1)[0] + 900, runs.at(-1)[1]]; // +18.75 ms at 48 kHz
    return { ...t, tracks: { ...t.tracks, audio: { ...t.tracks.audio, segments: runs } } };
  };
  const drifting = Object.fromEntries(Object.keys(titles).map((id) => [id, aac(titles[id].durationSec)]));
  const ch = { ...channel, id: "drift" };
  const text = hlsMedia(ch, drifting, "audio", { nowMs: at(slotSec * 3 - 1), baseUrl: base, dvrSec: 1800 });
  let first = null;
  let sum = 0;
  let checked = 0;
  for (const line of text.split("\n")) {
    if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:")) {
      const t = Date.parse(line.slice(25));
      first ??= t;
      assert.ok(Math.abs(first + sum * 1000 - t) < 1, `drift ${(first + sum * 1000 - t).toFixed(1)} ms at ${line}`);
      checked++;
    }
    if (line.startsWith("#EXTINF:")) sum += Number(line.slice(8, -1));
  }
  assert.ok(checked > 20, `checked ${checked} pieces`);
});
