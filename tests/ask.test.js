import assert from "node:assert/strict";
import { test } from "node:test";
import { library } from "../src/content/library.js";
import { MOODS, titleNotes } from "../src/content/titleNotes.js";
import { buildChannel, cleanQuery, nameFor, parseQuery, rank } from "../src/lib/ask.js";
import { mergeQueries } from "../src/lib/askModel.js";

const ready = library.filter((t) => t.status === "ready");
const ids = (input) => rank(ready, titleNotes, parseQuery(input)).matches.map((m) => m.title.id);

test("every film has guide notes with valid fields", () => {
  for (const t of ready) {
    const n = titleNotes[t.id];
    assert.ok(n, t.id);
    assert.ok(n.synopsis.length > 80 && n.moods.length && n.topics.length, t.id);
    assert.ok(n.moods.every((m) => MOODS.includes(m)), t.id);
    assert.ok(["none", "little", "lots"].includes(n.dialogue) && ["all", "older-kids", "teens"].includes(n.audience), t.id);
  }
});

test("'something short and funny with no dialogue' finds the wordless comedies, shortest first", () => {
  const q = parseQuery("something short and funny with no dialogue");
  assert.equal(q.maxSec, 480);
  assert.equal(q.dialogue, "none");
  assert.deepEqual(q.moods, ["funny"]);
  assert.deepEqual(ids("something short and funny with no dialogue"), ["wing-it"]);
  // Big Buck Bunny is funny and wordless but ten minutes long: it's a near miss with a reason.
  const near = rank(ready, titleNotes, q).near.find((r) => r.title.id === "big-buck-bunny");
  assert.match(near.excluded, /longer than you asked/);
});

test("kids requests exclude anything with heavier content and anything scary", () => {
  const found = ids("something for the kids");
  assert.ok(found.length >= 3);
  assert.ok(found.every((id) => titleNotes[id].audience === "all"));
  assert.ok(!ids("funny for kids").includes("sprite-fright"));
});

test("topics, synonyms and negations", () => {
  assert.equal(ids("robots")[0], "tears-of-steel");
  assert.ok(ids("sci-fi").includes("charge"));
  assert.ok(ids("a dragon adventure").includes("sintel"));
  assert.ok(!ids("weird but not scary").includes("sprite-fright"));
  assert.deepEqual(parseQuery("under 5 minutes").maxSec, 300);
  assert.equal(parseQuery("over 12 minutes").minSec, 720);
});

test("channel requests are detected and named; the channel is playable and starts now", () => {
  const input = "make me a sci-fi night channel";
  const q = parseQuery(input);
  assert.ok(q.wantsChannel);
  assert.equal(nameFor(input, q), "Sci-Fi Night");
  const { matches } = rank(ready, titleNotes, q);
  const ch = buildChannel(input, q, matches, (t) => ({ url: `https://m/${t.id}/master.m3u8`, protocol: "hls" }), 1_700_000_000_123);
  assert.equal(ch.name, "Sci-Fi Night");
  assert.equal(ch.epochMs, 1_700_000_000_000);
  assert.ok(ch.items.length >= 2 && ch.items.every((it) => it.url && it.durationSec > 0 && it.protocol === "hls"));
  assert.deepEqual(ch.items.map((it) => it.durationSec), [...ch.items.map((it) => it.durationSec)].sort((a, b) => a - b));
  assert.equal(buildChannel(input, q, [], () => ({}), 0), null);
});

test("model answers are sanitised and merged without losing parser constraints", () => {
  const model = cleanQuery({ moods: ["funny", "evil"], topics: ["Cats"], maxSec: -3, dialogue: "maybe", wantsChannel: 1, name: 5 });
  assert.deepEqual(model.moods, ["funny"]);
  assert.deepEqual(model.topics, ["cats"]);
  assert.equal(model.maxSec, undefined);
  assert.equal(model.dialogue, undefined);
  const merged = mergeQueries(parseQuery("short with no dialogue"), model);
  assert.equal(merged.maxSec, 480);
  assert.equal(merged.dialogue, "none");
  assert.equal(merged.source, "model");
  assert.equal(mergeQueries(parseQuery("x"), null).source, "parser");
});
