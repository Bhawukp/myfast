import { adById, ads, breakInId, breakOutId, identId, TEST_AD } from "../content/ads.js";
import { channels, hiddenChannels } from "../content/channels.js";
import { titleById } from "../content/library.js";
import packaged from "../content/media-durations.json" with { type: "json" };
import { preferredStream } from "./channels.js";
import { slotPieces } from "./live/pieces.js";
import { TEST_CHANNEL_ENABLED } from "./media.js";
import { callSignFor, userChannelId, userChannelNumber } from "./userChannels.js";

/**
 * One runtime shape for built-in and user channels, shared by the scheduler and the UI.
 *
 * @typedef {{
 *   key: string, durationSec: number, title: string, url: string, protocol: "hls"|"dash"|"mp4",
 *   titleId: string | null, year?: number, logline?: string, runtimeSec?: number,
 *   pieces?: import("@/lib/live/pieces.js").Piece[]
 * }} LineupItem
 * On live channels an item is a programme *slot*: `durationSec` covers the slot (opening ad pod, ident,
 * the film and its mid-programme breaks), `runtimeSec` is the film alone, and `pieces` lists what airs when.
 * @typedef {{
 *   id: string, number: number, name: string, callSign: string, tint: string, tagline: string,
 *   epochMs: number, items: LineupItem[], kind: "builtin" | "user", payload?: string, live?: boolean,
 *   hidden?: boolean, hasAds?: boolean
 * }} LineupChannel
 * `live` channels play one stitched live stream (/live/<id>/…) instead of loading programme by programme:
 * every title they schedule is packaged in the house format (media-durations.json).
 */

/** House spots a channel may run: its own list, or every spot except promos for itself. */
const inventoryFor = (def) => def.adPolicy?.inventory ?? ads.filter((a) => a.promotes?.channelId !== def.id).map((a) => a.id);

/** Expands each programme into its on-air slot (see lib/live/pieces.js). */
function withPieces(channelId, items, policy, inventory, branding) {
  return items.map((item, index) => {
    const { pieces, slotSec } = slotPieces({
      channelId, index, titleId: item.titleId, runtimeSec: item.durationSec, policy, inventory, branding, durations: packaged,
    });
    return { ...item, runtimeSec: item.durationSec, durationSec: slotSec, pieces };
  });
}

/** @returns {LineupChannel} */
function fromBuiltin(def) {
  const live = def.playlist.every((id) => Object.hasOwn(packaged, id));
  const items = def.playlist.map((titleId) => {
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
  });
  const branding = { ident: identId(def.id), breakOut: breakOutId(def.id), breakIn: breakInId(def.id) };
  const expanded = live ? withPieces(def.id, items, def.adPolicy, inventoryFor(def), branding) : items;
  return {
    id: def.id,
    number: def.number,
    name: def.name,
    callSign: def.callSign,
    tint: def.tint,
    tagline: def.tagline,
    epochMs: Date.parse(def.epoch),
    kind: "builtin",
    live,
    hidden: !!def.hidden,
    hasAds: live && expanded.some((it) => it.pieces.some((p) => p.kind === "ad")),
    items: expanded,
  };
}

/**
 * e2e only: "Test Card" airs two 30-second programmes, so a live boundary comes every half minute;
 * "Test Ads" airs one with an 8-second spot before it and a mid-programme break 12 seconds in.
 */
function testChannels() {
  const durationSec = packaged["test-card"];
  if (!durationSec) return [];
  const base = { tint: "blue", epochMs: Date.parse("2026-01-01T00:00:00Z"), kind: "builtin", live: true, hidden: false };
  const card = (part) => ({ key: `test-card-${part}`, titleId: "test-card", durationSec, title: `Test Card ${part}`, url: "", protocol: "hls" });
  const out = [];
  if (packaged[TEST_AD.id]) {
    const items = withPieces("test-ads", [card("A")], { breakEverySec: 12, podSec: 8 }, [TEST_AD.id], {});
    out.push({ ...base, id: "test-ads", number: 998, name: "Test Ads", callSign: "TAD", tagline: "Engineering test spot.", hasAds: true, items });
  }
  out.push({ ...base, id: "test-card", number: 999, name: "Test Card", callSign: "TST", tagline: "Engineering test signal.", hasAds: false, items: withPieces("test-card", [card("A"), card("B")], null, [], {}) });
  return out;
}

/** Built once at module load; objects are stable so the scheduler's cache works. */
const allBuiltin = [...[...channels, ...hiddenChannels].map(fromBuiltin), ...(TEST_CHANNEL_ENABLED ? testChannels() : [])];
/** The channels viewers zap through and see in the guide. */
export const builtinLineup = allBuiltin.filter((c) => !c.hidden);
/** Every built-in channel, hidden ones included (the live stream routes and the Ad Lab use these). */
export const builtinById = Object.fromEntries(allBuiltin.map((c) => [c.id, c]));

/** The ad (or test spot) behind a piece of an ad break. */
export const adFor = (id) => adById[id] ?? (id === TEST_AD.id ? TEST_AD : null);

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
