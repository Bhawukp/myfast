/**
 * Channel lineup. Tints come from the SMPTE colour-bar palette (see styles/tokens.css),
 * so every channel has a broadcast-native identity colour.
 *
 * @typedef {"yellow" | "cyan" | "green" | "magenta" | "red" | "blue"} Tint
 * @typedef {{ breakEverySec: number, podSec: number } | null} AdPolicy
 * @typedef {{
 *   id: string, number: number, name: string, callSign: string, tint: Tint,
 *   tagline: string, playlist: string[], adPolicy: AdPolicy
 * }} Channel
 */

/** @type {Channel[]} */
export const channels = [
  {
    id: "open-cinema",
    number: 101,
    name: "Open Cinema",
    callSign: "OPN",
    tint: "yellow",
    tagline: "Feature-length open movies, back to back.",
    playlist: ["sintel", "tears-of-steel", "big-buck-bunny"],
    adPolicy: { breakEverySec: 600, podSec: 30 },
  },
  {
    id: "toon-loop",
    number: 102,
    name: "Toon Loop",
    callSign: "TNL",
    tint: "cyan",
    tagline: "Short animation for short attention spans.",
    playlist: ["big-buck-bunny", "sintel"],
    adPolicy: { breakEverySec: 420, podSec: 15 },
  },
  {
    id: "night-shift",
    number: 103,
    name: "Night Shift",
    callSign: "NSH",
    tint: "magenta",
    tagline: "Sci-fi after dark. No ads.",
    playlist: ["tears-of-steel"],
    adPolicy: null,
  },
];
