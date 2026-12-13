/**
 * Licence-clean content library.
 *
 * status:
 *  - "ready"            playable now from a public, CORS-enabled stream
 *  - "needs-packaging"  licence verified, source must be packaged with scripts/package-title.sh
 *
 * runtimeSec for ready titles comes from `npm run probe` (manifest duration), not guesswork.
 *
 * @typedef {"hls" | "dash"} Protocol
 * @typedef {{ protocol: Protocol, url: string, host: string }} Stream
 * @typedef {{
 *   id: string, title: string, year: number, director: string, studio: string,
 *   runtimeSec: number | null, logline: string, genres: string[],
 *   licence: keyof typeof LICENCES, attribution: string, sourceUrl: string,
 *   status: "ready" | "needs-packaging", streams: Stream[]
 * }} Title
 */

export const LICENCES = {
  "CC-BY-2.5": { label: "CC BY 2.5", url: "https://creativecommons.org/licenses/by/2.5/" },
  "CC-BY-3.0": { label: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/" },
  "CC-BY-4.0": { label: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
};

const blender = (slug) => `https://studio.blender.org/films/${slug}/`;

/** @type {Title[]} */
export const library = [
  {
    id: "big-buck-bunny",
    title: "Big Buck Bunny",
    year: 2008,
    director: "Sacha Goedegebure",
    studio: "Blender Institute",
    runtimeSec: 635,
    logline: "A gentle giant rabbit takes slapstick revenge on three bullying rodents.",
    genres: ["Comedy", "Animation"],
    licence: "CC-BY-3.0",
    attribution: "© copyright 2008, Blender Foundation / www.bigbuckbunny.org",
    sourceUrl: blender("big-buck-bunny"),
    status: "ready",
    streams: [
      { protocol: "hls", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", host: "Mux test streams" },
      { protocol: "dash", url: "https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd", host: "Akamai DASH test" },
    ],
  },
  {
    id: "sintel",
    title: "Sintel",
    year: 2010,
    director: "Colin Levy",
    studio: "Blender Institute",
    runtimeSec: 888,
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
    runtimeSec: 734,
    logline: "In a ruined Amsterdam, scientists replay a painful breakup to stop a robot invasion.",
    genres: ["Sci-fi", "Live action"],
    licence: "CC-BY-3.0",
    attribution: "(CC) Blender Foundation | mango.blender.org",
    sourceUrl: blender("tears-of-steel"),
    status: "ready",
    streams: [
      { protocol: "hls", url: "https://test-streams.mux.dev/tos_ismc/main.m3u8", host: "Mux test streams" },
      { protocol: "dash", url: "https://storage.googleapis.com/shaka-demo-assets/tos-ttml/dash.mpd", host: "Shaka demo assets" },
    ],
  },
  {
    id: "elephants-dream",
    title: "Elephants Dream",
    year: 2006,
    director: "Bassam Kurdali",
    studio: "Orange Open Movie Project",
    runtimeSec: null,
    logline: "Two men wander a vast, living machine that only one of them believes in.",
    genres: ["Surreal", "Animation"],
    licence: "CC-BY-2.5",
    attribution: "(c) copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org",
    sourceUrl: blender("elephants-dream"),
    status: "needs-packaging",
    streams: [],
  },
  {
    id: "cosmos-laundromat",
    title: "Cosmos Laundromat",
    year: 2015,
    director: "Mathieu Auvray",
    studio: "Blender Institute",
    runtimeSec: null,
    logline: "A suicidal sheep meets a salesman who offers him a lifetime of second chances.",
    genres: ["Comedy", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | gooseberry.blender.org",
    sourceUrl: blender("cosmos-laundromat"),
    status: "needs-packaging",
    streams: [],
  },
  {
    id: "spring",
    title: "Spring",
    year: 2019,
    director: "Andy Goralczyk",
    studio: "Blender Animation Studio",
    runtimeSec: null,
    logline: "A shepherd girl and her dog face ancient spirits to bring back the spring.",
    genres: ["Fantasy", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | cloud.blender.org/spring",
    sourceUrl: blender("spring"),
    status: "needs-packaging",
    streams: [],
  },
  {
    id: "sprite-fright",
    title: "Sprite Fright",
    year: 2021,
    director: "Matthew Luhn, Hjalti Hjalmarsson",
    studio: "Blender Studio",
    runtimeSec: null,
    logline: "Rowdy teenagers on a forest trip meet very small, very protective locals.",
    genres: ["Horror comedy", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | studio.blender.org",
    sourceUrl: blender("sprite-fright"),
    status: "needs-packaging",
    streams: [],
  },
  {
    id: "charge",
    title: "Charge",
    year: 2022,
    director: "Hjalti Hjalmarsson",
    studio: "Blender Studio",
    runtimeSec: null,
    logline: "An old man breaks into a battery factory and meets its security droid.",
    genres: ["Action", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | studio.blender.org",
    sourceUrl: blender("charge"),
    status: "needs-packaging",
    streams: [],
  },
  {
    id: "wing-it",
    title: "Wing It!",
    year: 2023,
    director: "Rik Schutte",
    studio: "Blender Studio",
    runtimeSec: null,
    logline: "A cat and a dog build a rocket out of farm junk. What could go wrong?",
    genres: ["Comedy", "Animation"],
    licence: "CC-BY-4.0",
    attribution: "(CC) Blender Foundation | studio.blender.org",
    sourceUrl: blender("wing-it"),
    status: "needs-packaging",
    streams: [],
  },
];

export const titleById = Object.fromEntries(library.map((t) => [t.id, t]));
