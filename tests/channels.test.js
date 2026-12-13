import { test } from "node:test";
import assert from "node:assert/strict";
import { channels } from "../src/content/channels.js";
import { library, titleById } from "../src/content/library.js";
import { preferredStream, validateChannels } from "../src/lib/channels.js";

const good = () => ({
  id: "test-channel",
  number: 7,
  name: "Test",
  callSign: "TST",
  tint: "cyan",
  tagline: "",
  playlist: ["sintel"],
  adPolicy: { breakEverySec: 600, podSec: 30 },
});

test("shipped lineup is valid", () => {
  assert.deepEqual(validateChannels(channels, titleById), []);
});

test("every title has a licence, attribution and a source; ready titles have streams", () => {
  for (const t of library) {
    assert.ok(t.licence && t.attribution && t.sourceUrl, t.id);
    if (t.status === "ready") assert.ok(t.streams.length > 0 && t.runtimeSec > 0, t.id);
  }
});

test("accepts a valid channel and a channel without ads", () => {
  assert.deepEqual(validateChannels([good(), { ...good(), id: "b", number: 8, adPolicy: null }], titleById), []);
});

test("rejects duplicates, bad fields and unpackaged or unknown titles", () => {
  const problems = validateChannels(
    [
      good(),
      { ...good(), callSign: "tst", tint: "purple", playlist: ["elephants-dream", "nope"], adPolicy: { breakEverySec: 10, podSec: 0 } },
    ],
    titleById,
  );
  for (const expected of ["duplicate id", "duplicate channel number", "callSign", "tint", "not packaged", "unknown title", "breakEverySec", "podSec"]) {
    assert.ok(problems.some((p) => p.includes(expected)), `expected a problem mentioning "${expected}"`);
  }
});

test("preferredStream picks DASH, falls back to the first stream, or null", () => {
  assert.equal(preferredStream(titleById["big-buck-bunny"]).protocol, "dash");
  assert.equal(preferredStream({ streams: [{ protocol: "hls", url: "x" }] }).protocol, "hls");
  assert.equal(preferredStream(titleById["elephants-dream"]), null);
});
