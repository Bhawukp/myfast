"use client";

import { formatClock, formatIn, useNow } from "@/lib/clock.js";
import { builtinLineup } from "@/lib/lineup.js";
import { airingAt, nextAiring } from "@/lib/schedule.js";
import styles from "./library.module.css";

/** The soonest airing of a title across all channels. Client-only: it depends on the clock and time zone. */
export function NextAiring({ titleId }) {
  const nowMs = useNow(30_000);
  if (nowMs == null) return <span className={styles.nextAiring}>&nbsp;</span>;
  let best = null;
  for (const channel of builtinLineup) {
    if (!channel.items.some((i) => i.titleId === titleId)) continue;
    let a = airingAt(channel, nowMs);
    for (let n = 0; n < channel.items.length + 1 && a.item.titleId !== titleId; n++) a = nextAiring(channel, a);
    if (a.item.titleId === titleId && (!best || a.startMs < best.airing.startMs)) best = { channel, airing: a };
  }
  if (!best) return null;
  const live = best.airing.startMs <= nowMs;
  return (
    <span className={styles.nextAiring} data-live={live || undefined}>
      {live ? `On now · ${best.channel.number} ${best.channel.name}` : `Next on ${best.channel.number} at ${formatClock(best.airing.startMs)} · ${formatIn(best.airing.startMs - nowMs)}`}
    </span>
  );
}
