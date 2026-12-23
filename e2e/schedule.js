import { channels } from "../src/content/channels.js";
import { titleById } from "../src/content/library.js";
import { airingAt } from "../src/lib/schedule.js";

/** The same lineup the app schedules, built without the "@/" alias so Playwright can import it. */
export const lineup = channels.map((c) => ({
  id: c.id,
  number: c.number,
  name: c.name,
  epochMs: Date.parse(c.epoch),
  items: c.playlist.map((id) => ({ key: id, durationSec: titleById[id].runtimeSec, title: titleById[id].title, protocol: titleById[id].streams[0].protocol })),
}));

export const byId = Object.fromEntries(lineup.map((c) => [c.id, c]));

/** What's on `channelId` right now, and how far into it we are. */
export function onNow(channelId, atMs = Date.now()) {
  const a = airingAt(byId[channelId], atMs);
  return { title: a.item.title, protocol: a.item.protocol, offsetSec: (atMs - a.startMs) / 1000, remainingSec: (a.endMs - atMs) / 1000 };
}
