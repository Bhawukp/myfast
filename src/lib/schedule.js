/**
 * Deterministic linear scheduling. A channel loops its items forever from `epochMs`, so
 * "what's on at time t" is pure arithmetic: no server, no database, and every viewer agrees.
 *
 * @typedef {{ key: string, durationSec: number }} ScheduleItem
 * @typedef {{ id: string, epochMs: number, items: ScheduleItem[] }} Schedulable
 * @typedef {{
 *   key: string, channelId: string, index: number, cycle: number, item: ScheduleItem,
 *   startMs: number, endMs: number
 * }} Airing
 */

const cache = new WeakMap();

/** Cumulative start offsets (ms) of each item within one loop, plus the loop length. */
function timeline(channel) {
  let t = cache.get(channel);
  if (t) return t;
  const starts = [];
  let total = 0;
  for (const item of channel.items) {
    starts.push(total);
    total += Math.max(0, item.durationSec) * 1000;
  }
  t = { starts, loopMs: total };
  cache.set(channel, t);
  return t;
}

export function loopLengthSec(channel) {
  return timeline(channel).loopMs / 1000;
}

function makeAiring(channel, cycle, index) {
  const { starts, loopMs } = timeline(channel);
  const startMs = channel.epochMs + cycle * loopMs + starts[index];
  const item = channel.items[index];
  return {
    key: `${channel.id}:${cycle}:${index}`,
    channelId: channel.id,
    index,
    cycle,
    item,
    startMs,
    endMs: startMs + item.durationSec * 1000,
  };
}

/** The airing on `channel` at `atMs`. Returns null for an empty or zero-length channel. */
export function airingAt(channel, atMs) {
  const { starts, loopMs } = timeline(channel);
  if (!channel.items.length || loopMs <= 0) return null;
  const elapsed = atMs - channel.epochMs;
  const cycle = Math.floor(elapsed / loopMs);
  const inLoop = elapsed - cycle * loopMs;
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= inLoop) lo = mid;
    else hi = mid - 1;
  }
  return makeAiring(channel, cycle, lo);
}

/** The airing that follows `airing` (wrapping into the next loop). Items are always > 0 s long. */
export function nextAiring(channel, airing) {
  const last = airing.index === channel.items.length - 1;
  return makeAiring(channel, last ? airing.cycle + 1 : airing.cycle, last ? 0 : airing.index + 1);
}

/** Every airing that overlaps [fromMs, toMs). Capped to avoid runaway loops on tiny items. */
export function airingsBetween(channel, fromMs, toMs, limit = 500) {
  const out = [];
  let a = airingAt(channel, fromMs);
  while (a && a.startMs < toMs && out.length < limit) {
    out.push(a);
    a = nextAiring(channel, a);
  }
  return out;
}

/** Seconds into the airing's media at `atMs`, clamped to the item's length. */
export function offsetInto(airing, atMs) {
  return Math.min(Math.max(0, (atMs - airing.startMs) / 1000), airing.item.durationSec);
}
