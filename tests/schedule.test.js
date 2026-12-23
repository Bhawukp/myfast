import { test } from "node:test";
import assert from "node:assert/strict";
import { airingAt, airingsBetween, loopLengthSec, nextAiring, offsetInto } from "../src/lib/schedule.js";

const EPOCH = Date.UTC(2026, 0, 1);
const ch = { id: "c", epochMs: EPOCH, items: [{ key: "a", durationSec: 60 }, { key: "b", durationSec: 30.5 }, { key: "c", durationSec: 9.5 }] };
const at = (sec) => EPOCH + sec * 1000;

test("loop length is the sum of items", () => {
  assert.equal(loopLengthSec(ch), 100);
});

test("finds the airing and offset at any moment, including later loops", () => {
  const a = airingAt(ch, at(75));
  assert.equal(a.item.key, "b");
  assert.equal(a.startMs, at(60));
  assert.equal(offsetInto(a, at(75)), 15);

  const later = airingAt(ch, at(100 * 7 + 95));
  assert.deepEqual([later.item.key, later.cycle, later.key], ["c", 7, "c:7:2"]);
  assert.equal(later.startMs, at(790.5));
});

test("item boundaries belong to the starting item", () => {
  assert.equal(airingAt(ch, at(60)).item.key, "b");
  assert.equal(airingAt(ch, at(59.999)).item.key, "a");
  assert.equal(airingAt(ch, at(100)).item.key, "a");
});

test("works before the epoch (negative cycles) so clocks set in the past still agree", () => {
  const a = airingAt(ch, at(-5));
  assert.deepEqual([a.item.key, a.cycle], ["c", -1]);
  assert.equal(a.endMs, EPOCH);
});

test("next airing wraps into the next loop", () => {
  const last = airingAt(ch, at(95));
  const next = nextAiring(ch, last);
  assert.deepEqual([next.item.key, next.cycle, next.startMs], ["a", 1, at(100)]);
  assert.equal(next.startMs, last.endMs);
});

test("airingsBetween covers a window without gaps", () => {
  const list = airingsBetween(ch, at(50), at(250));
  assert.deepEqual(
    list.map((a) => a.item.key),
    ["a", "b", "c", "a", "b", "c", "a"],
  );
  for (let i = 1; i < list.length; i++) assert.equal(list[i].startMs, list[i - 1].endMs);
});

test("an empty channel has no airing", () => {
  assert.equal(airingAt({ id: "x", epochMs: EPOCH, items: [] }, at(1)), null);
});

test("offsetInto clamps to the item", () => {
  const a = airingAt(ch, at(10));
  assert.equal(offsetInto(a, at(-100)), 0);
  assert.equal(offsetInto(a, at(1000)), 60);
});
