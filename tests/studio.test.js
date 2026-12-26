import assert from "node:assert/strict";
import { test } from "node:test";
import * as P from "../src/lib/studio/project.js";

const card = (id, at, durationSec = 5) => ({ id, at, kind: "card", durationSec, sponsored: true });

test("timeline: breaks push the video later, in order, and nothing is lost or repeated", () => {
  const tl = P.buildTimeline([card("b", 20), card("a", 10, 4), card("c", 20, 3)], 30);
  assert.deepEqual(
    tl.pieces.map((p) => [p.kind, p.item?.id ?? p.from ?? null, p.start, p.durationSec]),
    [["source", 0, 0, 10], ["break", "a", 10, 4], ["source", 10, 14, 10], ["break", "b", 24, 5], ["break", "c", 29, 3], ["source", 20, 32, 10], ["end", null, 42, 2]],
  );
  assert.equal(tl.durationSec, 44);
  const source = tl.pieces.filter((p) => p.kind === "source").reduce((n, p) => n + p.durationSec, 0);
  assert.equal(source, 30);
});

test("breaks at the very start and end (or beyond it) are kept", () => {
  const tl = P.buildTimeline([card("x", 0), card("y", 99)], 10, { endCard: false });
  assert.deepEqual(tl.pieces.map((p) => p.kind), ["break", "source", "break"]);
});

test("locate and outputTimeOf agree in both directions", () => {
  const tl = P.buildTimeline([card("a", 10, 4)], 30);
  assert.equal(P.locate(tl, 9.5).sourceSec, 9.5);
  assert.equal(P.locate(tl, 12).sourceSec, null);
  assert.equal(P.locate(tl, 12).piece.item.id, "a");
  assert.equal(P.locate(tl, 14).sourceSec, 10);
  assert.equal(P.locate(tl, 999).piece.kind, "end");
  for (const s of [0, 3, 9.9, 10, 25]) assert.ok(Math.abs(P.locate(tl, P.outputTimeOf(tl, s)).sourceSec - s) < 1e-6, `${s}`);
});

test("scene cuts stand out from steady motion; silences adapt to loudness", () => {
  const times = Array.from({ length: 80 }, (_, i) => i / 4);
  const diffs = times.map((t) => (t === 5 || t === 12.5 ? 0.5 : 0.03 + 0.01 * Math.sin(t)));
  assert.deepEqual(P.findCuts(diffs, times), [5, 12.5]);
  assert.deepEqual(P.findCuts(times.map(() => 0.3), times), [], "constant shaking isn't a cut");
  const levels = Float32Array.from({ length: 200 }, (_, i) => (i >= 50 && i < 60 ? 0.001 : i === 120 ? 0 : 0.2));
  assert.deepEqual(P.findSilences(levels, 0.05), [{ from: 2.5, to: 3 }]);
});

test("ad slots: a cut in a pause beats either alone; edges are avoided; there's always an answer", () => {
  const s = P.suggestSlots({ durationSec: 120, cuts: [2, 40, 62], silences: [{ from: 61.8, to: 62.4 }, { from: 55, to: 55.4 }], count: 1 });
  assert.deepEqual(s, [{ at: 62, why: "a scene change in a pause" }]);
  const two = P.suggestSlots({ durationSec: 300, cuts: [100, 101, 205], silences: [] });
  assert.equal(two.length, 2);
  assert.ok(two[1].at - two[0].at > 40);
  assert.deepEqual(P.suggestSlots({ durationSec: 60 }), [{ at: 30, why: "an even split" }]);
  assert.deepEqual(P.suggestSlots({ durationSec: 5 }), []);
});

test("speech windows cover the audio once and cut in quiet spots", () => {
  const rate = 1000;
  const mono = Float32Array.from({ length: 60 * rate }, (_, i) => (i > 22 * rate && i < 23 * rate ? 0 : 0.5));
  const w = P.speechWindows(mono, rate);
  assert.equal(w[0].from, 0);
  assert.equal(w.at(-1).to, mono.length);
  w.slice(1).forEach((x, i) => assert.equal(x.from, w[i].to));
  assert.ok(w[0].to > 22 * rate && w[0].to < 23 * rate);
  assert.ok(w.every((x) => x.to - x.from <= 26 * rate));
});

test("captions split into readable lines, keep every word and share the time", () => {
  const text = "This is the first sentence of a rather long line. And here comes another one, which goes on for quite a while before it stops.";
  const parts = P.splitCue({ start: 10, end: 18, text });
  assert.ok(parts.length >= 2 && parts.every((p) => p.text.length <= 64));
  assert.equal(parts.map((p) => p.text).join(" "), text);
  assert.equal(parts[0].start, 10);
  assert.ok(Math.abs(parts.at(-1).end - 18) < 0.01);
  const tail = P.splitCue({ start: 0, end: 4, text: "¿Tienes tu robótica y yo sólo quiero ser impresionante en el espacio?" });
  assert.equal(tail.length, 1, "no lonely last word");
  assert.match(P.toVtt(parts), /^WEBVTT\n\n1\n00:00:10\.000 --> 00:00:/);
});

test("audio: clips land on the right sample, resample, duck and never click at edges", () => {
  const out = [new Float32Array(4800), new Float32Array(4800)];
  P.mixClip(out, 1, { start: 1.05, rate: 24000, channels: [new Float32Array(600).fill(0.5)] });
  assert.equal(out[0][2399], 0);
  assert.ok(Math.abs(out[0][2400] - 0.5) < 1e-6 && out[1][3500] > 0.49);
  assert.equal(out[0][3601], 0);
  // Two adjacent chunks of one clip join without a gap or an overlap.
  const joined = [new Float32Array(4410), new Float32Array(4410)];
  const ramp = Float32Array.from({ length: 4410 }, (_, i) => i / 4410);
  const a = [new Float32Array(2400), new Float32Array(2400)];
  const b = [new Float32Array(2400), new Float32Array(2400)];
  P.mixClip(a, 0, { start: 0, rate: 44100, channels: [ramp] });
  P.mixClip(b, 0.05, { start: 0, rate: 44100, channels: [ramp] });
  assert.ok(Math.abs(b[0][0] - a[0][2399] - 1 / 4800) < 1e-3, "continuous across chunks");
  assert.equal(joined[0][0], 0);
  const dubs = [{ start: 5, end: 7 }];
  assert.equal(P.duckGain(dubs, 1), 1);
  assert.equal(P.duckGain(dubs, 6), 0.2);
  assert.ok(P.duckGain(dubs, 4.93) > 0.2 && P.duckGain(dubs, 4.93) < 1);
  assert.equal(P.edgeGain(0, 10), 0);
  assert.equal(P.edgeGain(5, 10), 1);
});

test("post caption discloses paid promotions", () => {
  const brand = { ...P.DEFAULT_BRAND, name: "Chai Tapes", handle: "@chaitapes" };
  assert.match(P.postCaption({ title: "Trip", brand, sponsored: true, language: "Hindi" }), /Trip\nFollow for more @chaitapes\nIncludes a paid promotion\.\n\n#ad #ChaiTapes #HindiSubtitles #MadeWithMyFAST/);
  assert.doesNotMatch(P.postCaption({ title: "Trip", brand, sponsored: false }), /#ad/);
});

test("smart crop follows each scene's movement and stays in frame", () => {
  const path = P.focusPath([{ t: 1, x: 0.2, w: 1 }, { t: 2, x: 0.3, w: 1 }, { t: 6, x: 0.99, w: 2 }], [5]);
  assert.deepEqual(path, [{ from: 0, x: 0.25 }, { from: 5, x: 0.85 }]);
  assert.equal(P.focusAt(path, 3), 0.25);
  assert.equal(P.focusAt(path, 9), 0.85);
  assert.equal(P.focusAt(null, 9), 0.5);
});
