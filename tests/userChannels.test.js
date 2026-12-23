import { test } from "node:test";
import assert from "node:assert/strict";
import { callSignFor, decodeUserChannel, detectProtocol, encodeUserChannel, userChannelId, userChannelNumber, validateUserChannel } from "../src/lib/userChannels.js";

const channel = () => ({
  name: "  Friday   Shorts ",
  tint: "magenta",
  epochMs: Date.UTC(2026, 11, 20, 18),
  items: [
    { url: "https://cdn.example.com/a.mp4", title: "Opening", durationSec: 61.234, protocol: "mp4" },
    { url: "https://cdn.example.com/live/master.m3u8", title: "", durationSec: 300 },
  ],
});

test("round-trips through a compact, URL-safe payload", async () => {
  const payload = await encodeUserChannel(channel());
  assert.match(payload, /^1\.[A-Za-z0-9_-]+$/);
  const back = await decodeUserChannel(`#${payload}`);
  assert.equal(back.name, "Friday Shorts");
  assert.equal(back.items[0].durationSec, 61.23);
  assert.deepEqual(back.items[1], { url: "https://cdn.example.com/live/master.m3u8", title: "Video 2", durationSec: 300, protocol: "hls" });
});

test("rejects unsafe or broken input with readable messages", () => {
  const bad = (patch, re) => assert.throws(() => validateUserChannel({ ...channel(), ...patch }), re);
  bad({ name: "   " }, /name/);
  bad({ items: [] }, /at least one/);
  bad({ items: [{ url: "javascript:alert(1)", durationSec: 5 }] }, /http\(s\) link/);
  bad({ items: [{ url: "https://x.test/a.mp4", durationSec: 0 }] }, /invalid length/);
  bad({ epochMs: 12 }, /start time/);
  bad({ items: Array.from({ length: 51 }, () => ({ url: "https://x.test/a.mp4", durationSec: 5 })) }, /up to 50/);
});

test("strips control characters and falls back to a safe tint", () => {
  const v = validateUserChannel({ ...channel(), name: "My\u0000\nChannel", tint: "url(evil)" });
  assert.equal(v.name, "My Channel");
  assert.equal(v.tint, "cyan");
});

test("damaged or foreign links fail clearly", async () => {
  await assert.rejects(decodeUserChannel("hello"), /doesn't look like/);
  await assert.rejects(decodeUserChannel("1.@@@"), /damaged/);
});

test("ids and numbers are stable per payload", async () => {
  const p = await encodeUserChannel(channel());
  assert.equal(userChannelId(p), userChannelId(p));
  const n = userChannelNumber(userChannelId(p));
  assert.ok(n >= 900 && n <= 998);
});

test("call signs and protocol detection", () => {
  assert.equal(callSignFor("Friday Shorts"), "FS");
  assert.equal(callSignFor("cooking"), "COO");
  assert.equal(detectProtocol("https://a.test/x/manifest.mpd?t=1"), "dash");
  assert.equal(detectProtocol("https://a.test/file"), "mp4");
});
