import { builtinById, builtinLineup } from "../src/lib/lineup.js";
import { airingAt } from "../src/lib/schedule.js";

/** The app's own lineup (programme slots include ad breaks and idents), so tests agree with the player. */
export const lineup = builtinLineup;
export const byId = builtinById;

/** What's on `channelId` right now, and how far into its slot we are. */
export function onNow(channelId, atMs = Date.now()) {
  const a = airingAt(byId[channelId], atMs);
  return { title: a.item.title, protocol: a.item.protocol, offsetSec: (atMs - a.startMs) / 1000, remainingSec: (a.endMs - atMs) / 1000 };
}
