import { channels } from "@/content/channels.js";
import { titleById } from "@/content/library.js";
import { preferredStream } from "@/lib/channels.js";
import { callSignFor, userChannelId, userChannelNumber } from "@/lib/userChannels.js";

/**
 * One runtime shape for built-in and user channels, shared by the scheduler and the UI.
 *
 * @typedef {{
 *   key: string, durationSec: number, title: string, url: string, protocol: "hls"|"dash"|"mp4",
 *   titleId: string | null, year?: number, logline?: string
 * }} LineupItem
 * @typedef {{
 *   id: string, number: number, name: string, callSign: string, tint: string, tagline: string,
 *   epochMs: number, items: LineupItem[], kind: "builtin" | "user", payload?: string
 * }} LineupChannel
 */

/** @returns {LineupChannel} */
function fromBuiltin(def) {
  return {
    id: def.id,
    number: def.number,
    name: def.name,
    callSign: def.callSign,
    tint: def.tint,
    tagline: def.tagline,
    epochMs: Date.parse(def.epoch),
    kind: "builtin",
    items: def.playlist.map((titleId) => {
      const title = titleById[titleId];
      const stream = preferredStream(title);
      return {
        key: titleId,
        titleId,
        durationSec: title.runtimeSec,
        title: title.title,
        year: title.year,
        logline: title.logline,
        url: stream.url,
        protocol: stream.protocol,
      };
    }),
  };
}

/** Built once at module load; objects are stable so the scheduler's cache works. */
export const builtinLineup = channels.map(fromBuiltin);
export const builtinById = Object.fromEntries(builtinLineup.map((c) => [c.id, c]));

const userCache = new Map();

/**
 * @param {import("@/lib/userChannels.js").UserChannel} channel decoded and validated
 * @param {string} payload the encoded link payload it came from
 * @returns {LineupChannel}
 */
export function fromUserChannel(channel, payload) {
  const cached = userCache.get(payload);
  if (cached) return cached;
  const id = userChannelId(payload);
  const result = {
    id,
    number: userChannelNumber(id),
    name: channel.name,
    callSign: callSignFor(channel.name),
    tint: channel.tint,
    tagline: `${channel.items.length} video${channel.items.length === 1 ? "" : "s"} · made with MyFAST`,
    epochMs: channel.epochMs,
    kind: "user",
    payload,
    items: channel.items.map((item, i) => ({
      key: `${i}`,
      titleId: null,
      durationSec: item.durationSec,
      title: item.title,
      url: item.url,
      protocol: item.protocol,
    })),
  };
  userCache.set(payload, result);
  return result;
}

export const channelLabel = (c) => `${c.number} ${c.name}`;
