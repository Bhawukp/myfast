/**
 * Channel lineup. Tints come from the SMPTE colour-bar palette (see styles/tokens.css),
 * so every channel has a broadcast-native identity colour.
 *
 * Each channel loops its playlist forever from `epoch` (UTC). The schedule is pure arithmetic on the
 * clock (lib/schedule.js), so every viewer everywhere sees the same programme at the same moment.
 *
 * @typedef {"yellow" | "cyan" | "green" | "magenta" | "red" | "blue"} Tint
 * @typedef {{ breakEverySec: number, podSec: number, inventory?: string[] } | null} AdPolicy
 * @typedef {{
 *   id: string, number: number, name: string, callSign: string, tint: Tint, epoch: string,
 *   tagline: string, playlist: string[], adPolicy: AdPolicy, hidden?: boolean
 * }} Channel
 * `hidden` channels stream live (/live/<id>/…) but stay out of the guide and channel zapping.
 */

/** @type {Channel[]} */
export const channels = [
  {
    id: "open-cinema",
    number: 101,
    name: "Open Cinema",
    callSign: "OPN",
    tint: "yellow",
    epoch: "2026-01-01T00:00:00Z",
    tagline: "The great open movies, back to back.",
    playlist: ["sintel", "tears-of-steel", "cosmos-laundromat", "elephants-dream"],
    adPolicy: { breakEverySec: 600, podSec: 30 },
  },
  {
    id: "toon-loop",
    number: 102,
    name: "Toon Loop",
    callSign: "TNL",
    tint: "cyan",
    epoch: "2026-01-01T00:07:00Z",
    tagline: "Bright, funny animation for all ages.",
    playlist: ["big-buck-bunny", "wing-it", "spring", "sprite-fright"],
    adPolicy: { breakEverySec: 420, podSec: 15 },
  },
  {
    id: "night-shift",
    number: 103,
    name: "Night Shift",
    callSign: "NSH",
    tint: "magenta",
    epoch: "2026-01-01T00:03:00Z",
    tagline: "Sci-fi and strange worlds after dark. No ads.",
    playlist: ["tears-of-steel", "charge", "elephants-dream", "cosmos-laundromat"],
    adPolicy: null,
  },
  {
    id: "short-cuts",
    number: 104,
    name: "Short Cuts",
    callSign: "SHC",
    tint: "green",
    epoch: "2026-01-01T00:01:00Z",
    tagline: "Bite-size films under ten minutes.",
    playlist: ["wing-it", "charge", "spring", "big-buck-bunny"],
    adPolicy: { breakEverySec: 300, podSec: 15 },
  },
];

/** Channels that stream but are never listed: the Ad Lab compares ad delivery methods on one of these. */
/** @type {Channel[]} */
export const hiddenChannels = [
  {
    id: "ad-lab",
    number: 100,
    name: "Ad Lab",
    callSign: "LAB",
    tint: "red",
    epoch: "2026-01-01T00:00:00Z",
    tagline: "A break every minute, for comparing ad delivery methods.",
    playlist: ["wing-it", "charge", "spring"],
    adPolicy: { breakEverySec: 60, podSec: 15 },
    hidden: true,
  },
];
