import { test } from "node:test";
import assert from "node:assert/strict";
import { icsEvent } from "../src/lib/ics.js";

test("builds a valid event with escaped text and a reminder", () => {
  const ics = icsEvent({
    uid: "open-cinema:3:1",
    startMs: Date.UTC(2026, 11, 24, 18, 30),
    endMs: Date.UTC(2026, 11, 24, 18, 42, 14),
    title: "Tears of Steel, on 101; Open Cinema",
    url: "https://myfast.example/?ch=open-cinema",
    nowMs: Date.UTC(2026, 11, 23),
  });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261224T183000Z\r\n/);
  assert.match(ics, /DTEND:20261224T184214Z\r\n/);
  assert.match(ics, /SUMMARY:Tears of Steel\\, on 101\\; Open Cinema\r\n/);
  assert.match(ics, /TRIGGER:-PT5M/);
  assert.ok(ics.split("\r\n").every((line) => line.length <= 75));
});
