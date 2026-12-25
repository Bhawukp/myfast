/**
 * House ad inventory and channel branding (idents and break bumpers).
 *
 * MyFAST runs no ad network: every spot is a "house ad" (a promo for one of our channels, cut from a
 * CC-BY film with its credit on screen, or a public-service message about the app). They are rendered
 * by scripts/make-ads.mjs into the house format and stitched into the live streams like real spots,
 * so the plumbing is exactly what a FAST channel uses with paid inventory.
 *
 * A clip only goes on air once it is packaged (listed in media-durations.json), so a fresh checkout
 * without the media simply has no breaks.
 *
 * @typedef {{
 *   id: string, kind: "promo" | "psa", advertiser: string, headline: string, line: string,
 *   clickThrough: string, cta: string, promotes?: { channelId: string, titleId: string },
 *   source?: { titleId: string, fromSec: number }
 * }} Ad
 */

/** @type {Ad[]} */
export const ads = [
  {
    id: "ad-sprite-fright",
    kind: "promo",
    advertiser: "Toon Loop",
    headline: "Sprite Fright",
    line: "Every day on Toon Loop · 102",
    cta: "Watch Toon Loop",
    clickThrough: "/?ch=toon-loop",
    promotes: { channelId: "toon-loop", titleId: "sprite-fright" },
    source: { titleId: "sprite-fright", fromSec: 128 },
  },
  {
    id: "ad-tears-of-steel",
    kind: "promo",
    advertiser: "Night Shift",
    headline: "Tears of Steel",
    line: "Tonight on Night Shift · 103",
    cta: "Watch Night Shift",
    clickThrough: "/?ch=night-shift",
    promotes: { channelId: "night-shift", titleId: "tears-of-steel" },
    source: { titleId: "tears-of-steel", fromSec: 318 },
  },
  {
    id: "ad-sintel",
    kind: "promo",
    advertiser: "Open Cinema",
    headline: "Sintel",
    line: "On Open Cinema · 101",
    cta: "Watch Open Cinema",
    clickThrough: "/?ch=open-cinema",
    promotes: { channelId: "open-cinema", titleId: "sintel" },
    source: { titleId: "sintel", fromSec: 105 },
  },
  {
    id: "ad-charge",
    kind: "promo",
    advertiser: "Short Cuts",
    headline: "Charge",
    line: "Bite-size films on Short Cuts · 104",
    cta: "Watch Short Cuts",
    clickThrough: "/?ch=short-cuts",
    promotes: { channelId: "short-cuts", titleId: "charge" },
    source: { titleId: "charge", fromSec: 62 },
  },
  {
    id: "ad-make-a-channel",
    kind: "psa",
    advertiser: "MyFAST",
    headline: "Your own TV channel",
    line: "Paste your video links. Live for everyone in 30 seconds. Free.",
    cta: "Make a channel",
    clickThrough: "/create",
  },
  {
    id: "ad-livedub",
    kind: "psa",
    advertiser: "MyFAST LiveDub",
    headline: "Subtitles in any language",
    line: "Made by AI on your own device. Nothing is uploaded.",
    cta: "Try LiveDub",
    clickThrough: "/?livedub=1",
  },
];

export const adById = Object.fromEntries(ads.map((a) => [a.id, a]));

/** Branding clips per channel: an ident between programmes, bumpers either side of a mid-programme break. */
export const identId = (channelId) => `ident-${channelId}`;
export const breakOutId = (channelId) => `break-out-${channelId}`;
export const breakInId = (channelId) => `break-in-${channelId}`;

/** e2e only: an 8-second colour-bar spot, packaged locally and never published. */
export const TEST_AD = {
  id: "test-ad",
  kind: "psa",
  advertiser: "Engineering",
  headline: "Test spot",
  line: "Colour bars and tone.",
  cta: "Learn more",
  clickThrough: "/library",
};
