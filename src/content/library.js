/**
 * Licence-clean content library.
 *
 * status:
 *  - "ready"            playable now from a public, CORS-enabled stream
 *  - "needs-packaging"  licence verified, source must be packaged with scripts/package-title.sh
 *
 * Streams are listed in order of preference; the scheduler uses the first one, so runtimeSec must
 * match it exactly (seconds, fractions allowed). `npm run probe` checks both.
 * Most films stream from Blender's own PeerTube (video.blender.org), which sends CORS headers.
 *
 * @typedef {"hls" | "dash" | "mp4"} Protocol
 * @typedef {{ protocol: Protocol, url: string, host: string }} Stream
 * @typedef {{
 *   id: string, title: string, year: number, director: string, studio: string,
 *   runtimeSec: number | null, logline: string, genres: string[],
 *   licence: keyof typeof LICENCES, attribution: string, sourceUrl: string,
 *   status: "ready" | "needs-packaging", streams: Stream[]
 * }} Title
 */

import { MEDIA_BASE_URL } from "../lib/media.js";
import packaged from "./media-durations.json" with { type: "json" };

export const LICENCES = {
  "CC-BY-2.5": { label: "CC BY 2.5", url: "https://creativecommons.org/licenses/by/2.5/" },
  "CC-BY-3.0": { label: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/" },
  "CC-BY-4.0": { label: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
};

const blender = (slug) => `https://studio.blender.org/films/${slug}/`;

/** @type {Title[]} */
const catalogue = [
  {
    id: "big-buck-bunny",
    title: "Big Buck Bunny",
    year: 2008,
    director: "Sacha Goedegebure",
    studio: "Blender Institute",
    runtimeSec: 634.58,
    logline: "A gentle giant rabbit takes slapstick revenge on three bullying rodents.",
    genres: ["Comedy", "Animation"],
    licence: "CC-BY-3.0",
    attribution: "© copyright 2008, Blender Foundation / www.bigbuckbunny.org",
    sourceUrl: blender("big-buck-bunny"),
    status: "ready",
    streams: [
      // Akamai's bbb_30fps DASH is not used: it has frame counters burned into the picture.
      { protocol: "hls", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", host: "Mux test streams" },
    ],
  },
  {
    id: "sintel",
    title: "Sintel",
    year: 2010,
    director: "Colin Levy",
    studio: "Blender Institute",
    runtimeSec: 888.05,
    logline: "A lone girl crosses a hostile land searching for the baby dragon she raised.",
    genres: ["Fantasy", "Animation"],
    licence: "CC-BY-3.0",
    attribution: "© copyright Blender Foundation | durian.blender.org",
    sourceUrl: blender("sintel"),
    status: "ready",
    streams: [{ protocol: "dash", url: "https://storage.googleapis.com/shaka-demo-assets/sintel/dash.mpd", host: "Shaka demo assets" }],
  },
  {
    id: "tears-of-steel",
    title: "Tears of Steel",
    year: 2012,
    director: "Ian Hubert",
    studio: "Blender Institute",
    runtimeSec: 734.17,
    logline: "In a ruined Amsterdam, scientists replay a painful breakup to stop a robot invasion.",
    genres: ["Sci-fi", "Live action"],
    licence: "CC-BY-3.0",
    attribution: "(CC) Blender Foundation | mango.blender.org",
    sourceUrl: blender("tears-of-steel"),
    status: "ready",
    streams: [
      { protocol: "dash", url: "https://storage.googleapis.com/shaka-demo-assets/tos-ttml/dash.mpd", host: "Shaka demo assets" },
      { protocol: "hls", url: "https://test-streams.mux.dev/tos_ismc/main.m3u8", host: "Mux test streams" },
    ],
  },
  {
    id: "elephants-dream",
    title: "Elephants Dream",
    year: 2006,
    director: "Bassam Kurdali",
    studio: "Orange Open Movie Project",
    runtimeSec: 654.36,
    logline: "Two men wander a vast, living machine that only one of them believes in.",
    genres: ["Surreal", "Animation"],
    licence: "CC-BY-2.5",
    attribution: "(c) copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org",
    sourceUrl: blender("elephants-dream"),
    status: "ready",
    streams: [
      { protocol: "mp4", url: "https://video.blender.org/object-storage/web_videos/cccc3e60-0291-4ecc-aa56-39b2e2c7d0d5-720.mp4", host: "Blender Studio (PeerTube)" },
    ]
  },
  {
    id: "cosmos-laundromat",
    title: "Cosmos Laundromat",
    year: 2015,
    director: "Mathieu Auvray",
    studio: "Blender Institute",
    runtimeSec: 730.62,
    logline: "A suicidal sheep meets a salesman who offers him a lifetime of second chances.",
    genres: ["Comedy", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | gooseberry.blender.org",
    sourceUrl: blender("cosmos-laundromat"),
    status: "ready",
    streams: [
      { protocol: "mp4", url: "https://video.blender.org/object-storage/web_videos/f507dfdc-e73e-45a4-9778-d758cbe1ce96-720.mp4", host: "Blender Studio (PeerTube)" },
    ]
  },
  {
    id: "spring",
    title: "Spring",
    year: 2019,
    director: "Andy Goralczyk",
    studio: "Blender Animation Studio",
    runtimeSec: 464.17,
    logline: "A shepherd girl and her dog face ancient spirits to bring back the spring.",
    genres: ["Fantasy", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | cloud.blender.org/spring",
    sourceUrl: blender("spring"),
    status: "ready",
    streams: [
      { protocol: "mp4", url: "https://video.blender.org/object-storage/web_videos/3d95fb3d-c866-42c8-9db1-fe82f48ccb95-720.mp4", host: "Blender Studio (PeerTube)" },
    ]
  },
  {
    id: "sprite-fright",
    title: "Sprite Fright",
    year: 2021,
    director: "Matthew Luhn, Hjalti Hjalmarsson",
    studio: "Blender Studio",
    runtimeSec: 629.89,
    logline: "Rowdy teenagers on a forest trip meet very small, very protective locals.",
    genres: ["Horror comedy", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | studio.blender.org",
    sourceUrl: blender("sprite-fright"),
    status: "ready",
    streams: [
      { protocol: "mp4", url: "https://video.blender.org/object-storage/web_videos/a69d68a5-a0e0-4a80-9d66-49f093c97aaf-720.mp4", host: "Blender Studio (PeerTube)" },
    ]
  },
  {
    id: "charge",
    title: "Charge",
    year: 2022,
    director: "Hjalti Hjalmarsson",
    studio: "Blender Studio",
    runtimeSec: 262.71,
    logline: "An old man breaks into a battery factory and meets its security droid.",
    genres: ["Action", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | studio.blender.org",
    sourceUrl: blender("charge"),
    status: "ready",
    streams: [
      { protocol: "hls", url: "https://video.blender.org/object-storage/streaming_playlists/hls/04da454b-9893-4184-98f3-248d00625efe/0fe74282-868e-4952-af13-944d9ae6c17b-master.m3u8", host: "Blender Studio (PeerTube)" },
    ]
  },
  {
    id: "wing-it",
    title: "Wing It!",
    year: 2023,
    director: "Rik Schutte",
    studio: "Blender Studio",
    runtimeSec: 237.92,
    logline: "A cat and a dog build a rocket out of farm junk. What could go wrong?",
    genres: ["Comedy", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | studio.blender.org",
    sourceUrl: blender("wing-it"),
    status: "ready",
    streams: [
      { protocol: "hls", url: "https://video.blender.org/object-storage/streaming_playlists/hls/bd0084a5-1d26-4816-ab5e-1bad9e2fb990/5e6c13a0-3c5b-4b0d-8fa3-128f8cccca5d-master.m3u8", host: "Blender Studio (PeerTube)" },
    ]
  },
];

/**
 * Titles packaged into the house format (scripts/package-title.sh → build-media-index.mjs) stream first
 * from the media host, and their runtime is the packaged duration, so the schedule matches the segments
 * exactly. The original public streams stay listed as fallbacks.
 */
const packagedStream = (id) => ({ protocol: "hls", url: `${MEDIA_BASE_URL}/${id}/master.m3u8`, host: `MyFAST media (${new URL(MEDIA_BASE_URL).host})` });

export const library = catalogue.map((t) =>
  Object.hasOwn(packaged, t.id) ? { ...t, runtimeSec: packaged[t.id], streams: [packagedStream(t.id), ...t.streams] } : t,
);

export const titleById = Object.fromEntries(library.map((t) => [t.id, t]));
