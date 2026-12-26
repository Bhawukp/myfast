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

test("Segmenter cuts at pauses, caps long speech and drops silence", async () => {
  const { Segmenter, SAMPLE_RATE } = await import("../src/lib/livedub/core.js");
  const tone = (sec, amp) => Float32Array.from({ length: Math.round(sec * SAMPLE_RATE) }, (_, i) => amp * Math.sin(i / 5));
  const run = (parts) => {
    const out = [];
    const seg = new Segmenter({ onWindow: (w) => out.push(w) });
    let at = 1000;
    for (const p of parts) {
      seg.push(p, at);
      at += (p.length / SAMPLE_RATE) * 1000;
    }
    return out;
  };
  const cut = run([tone(3, 0.2), tone(0.6, 0), tone(3, 0.2), tone(0.6, 0)]);
  assert.equal(cut.length, 2);
  assert.equal(cut[0].startMs, 1000);
  assert.ok(Math.abs(cut[0].audio.length / SAMPLE_RATE - 3.27) < 0.1);
  assert.ok(Math.abs(cut[1].startMs - (1000 + cut[0].audio.length / 16)) < 1, "windows are contiguous");
  assert.equal(run([tone(15, 0.2)]).length, 2, "7 s cap");
  assert.equal(run([tone(20, 0)]).length, 0, "silence never reaches the model");
});

test("mono 16 kHz conversion, speech rate and hallucination filter", async () => {
  const { isBelievable, speechRate, toMono16k } = await import("../src/lib/livedub/core.js");
  const out = toMono16k([new Float32Array(48000).fill(0.5), new Float32Array(48000).fill(-0.1)], 48000);
  assert.equal(out.length, 16000);
  assert.ok(Math.abs(out[8000] - 0.2) < 1e-6);
  assert.equal(speechRate("one two", 4000), 1);
  assert.equal(speechRate("a b c d e f g h i j k l m n o p", 2000), 1.6);
  assert.equal(isBelievable("you you you you you you you"), false);
  assert.equal(isBelievable("... ♪"), false);
  assert.equal(isBelievable("मुझे माफ करना"), true);
  assert.equal(isBelievable("The rocket is ready to launch, captain."), true);
});

test("tidy cuts the runs small translation models get stuck in, and leaves normal text alone", async () => {
  const { tidy } = await import("../src/lib/livedub/core.js");
  assert.equal(tidy("Eres un idiota, Tom..............."), "Eres un idiota, Tom…");
  assert.equal(tidy("pasiones...????????!!?!!"), "pasiones.");
  assert.equal(tidy("es...dododododododododo"), "es...do");
  assert.equal(tidy("no no no no no no quiero"), "no quiero");
  for (const ok of ["No, no, no... ¡para!", "¿Qué?!", "मुझे माफ करना।", "Mississippi banana", "1000000 rupees", "That is that."]) assert.equal(tidy(ok), ok);
});
