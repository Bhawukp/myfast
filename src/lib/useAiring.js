"use client";

import { useState } from "react";
import { now } from "@/lib/clock.js";
import { airingAt, nextAiring, offsetInto } from "@/lib/schedule.js";

/** Joining with less than this left would show a flash of the old programme, so start the next one instead. */
const MIN_JOIN_SEC = 3;

export function airingForTune(channel, atMs) {
  const a = airingAt(channel, atMs);
  if (a && (a.endMs - atMs) / 1000 < MIN_JOIN_SEC) return nextAiring(channel, a);
  return a;
}

/**
 * The airing being played on `channel`. It is frozen when the viewer tunes in (so pausing doesn't
 * make the programme change under them) and moves on when the programme ends.
 */
export function useAiring(channel, nowMs) {
  const [tuned, setTuned] = useState(null);
  let current = tuned;
  if (channel && nowMs != null && tuned?.channelId !== channel.id) {
    // Derived state: re-tune during render when the channel changes (no effect round-trip).
    current = { channelId: channel.id, airing: airingForTune(channel, nowMs) };
    setTuned(current);
  }
  const airing = channel && current?.channelId === channel.id ? current.airing : null;

  /** Programme finished (or the viewer asked for live past its end): jump to what's on now. */
  function advance() {
    if (!channel || !airing) return;
    let next = airingForTune(channel, now());
    if (next.startMs <= airing.startMs) next = nextAiring(channel, airing);
    setTuned({ channelId: channel.id, airing: next });
  }

  return { airing, startAt: airing && nowMs != null ? offsetInto(airing, nowMs) : null, advance };
}
