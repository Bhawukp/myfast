# MyFAST

> Continuing development? Read [MYFAST.md](./MYFAST.md) (plan + agent handoff) first.

Free 24/7 TV channels in the browser, built from open-licence films, with on-device AI subtitles and dubbing (coming in later phases).
Runs on free tiers only: Next.js on Vercel Hobby, Cloudflare Workers, Shaka Player and on-device inference.

## Status: all eight phases built

### Phase 8: Creator Studio (`/studio`)
Creators open their own video in the browser, add things to it, and save an MP4. Nothing is uploaded.
- **Ad breaks:** a sponsor card from three designs, or their own clip. The Studio scans the video for scene changes and
  pauses and suggests natural places for a break. An optional "Sponsored" label and a disclosure reminder are built in.
- **Messages:** name tag, call to action, QR code, product with price. Drag them on the timeline or use the arrow keys.
- **Subtitles and dub:** LiveDub listens to English speech and writes editable subtitles in ten languages; a recorded dub
  works in English, Spanish, French and Portuguese (Supertonic TTS 2, OpenRAIL-M licence).
- **Export:** wide, tall or square at 720p (H.264 + AAC). WebCodecs through Mediabunny, in a worker, streamed to disk with
  a fallback to memory. About 4x real time on a slow laptop. Tall crops follow the action, scene by scene.

### Phase 7: LiveDub browser extension (`extension/`, page at `/livedub`)
Subtitles or a spoken dub for videos on **any** website, for Chrome, Edge and Brave 116+. Whisper and translation run in an
offscreen document on the viewer's GPU or CPU. Build it with `npm run extension`, then load `extension/dist` unpacked. The zip
is attached to the GitHub releases. Not for Firefox (no tab capture or offscreen documents) or copy-protected video.

### Phase 6: social, TV-grade polish

- **Watch together:** every viewer of a channel link is on the same second of one shared clock, so sharing the link
  *is* the watch party (no host, no room, no server). **Reactions** float over the picture (kept on your screen).
- **On-screen remote:** number pad, OK, CH ▲/▼, mute, info and guide, for touch screens and TV browsers. It sends the
  same keys a physical remote does, so it runs through the exact keyboard/D-pad code paths.
- **Stream quality (`/qoe`):** every tune-in records startup, rebuffers, ABR switches, average bitrate, dropped frames
  and errors on the device; the dashboard shows median/p90 startup, rebuffer ratio, switches per hour, a startup chart
  and a session table with **Diagnose in StreamDoctor**. Segment requests carry **CMCD**.
- **Installable and offline:** a service worker (network-first for pages, never touching live playlists, media,
  beacons or models) keeps the guide working offline; it's arithmetic on the shared clock.
- **Accessibility pass:** guide cells that ended or are clipped are drawn but inert (fixes the touch-target overlap with
  the sticky channel column; Lighthouse a11y 100 on every page), caption size S/M/L, forced-colors support for captions
  and ad markers, contrast fixes.

## Phase 5 (AI programme guide and channel builder)

- **Ask (`/ask`):** type what you feel like ("something short and funny with no dialogue", "weird but not scary",
  "a beautiful film the kids can watch"). MyFAST shows what it understood as chips, ranks the library with the reasons
  each film matches, its content notes and when it airs next, and lists near misses with why they missed.
- **Describe a channel and it goes live:** "make me a sci-fi night channel" builds a named, tinted channel from the
  matches (shortest first) and puts it on air with one click, as a shareable channel link (no server, no account).
- **Understood on the device:** a deterministic parser always works; where Chrome's built-in Prompt API (Gemini Nano)
  is already installed, its answer (constrained to a JSON schema) is merged in. Nothing typed is sent anywhere.
- **Guide notes** (`src/content/titleNotes.js`): synopses, moods, dialogue level, audience and content warnings,
  written with AI at build time and committed (no run-time model costs). Shown in Ask and the guide's details.

## Phase 4 (LiveDub: on-device AI subtitles and dubbing)

- **LiveDub** (CC button in the player on any built-in channel): English subtitles, translated subtitles (Hindi,
  Spanish, French, German; plus Bengali, Tamil, Marathi, Japanese and Portuguese where Chrome's built-in translator
  exists) or a spoken **dub** with the film's sound ducked underneath. All on the viewer's device: Whisper (transformers.js)
  in a Web Worker on **WebGPU**, falling back to WebAssembly on 4-core/4 GB devices; Chrome's on-device Translator API,
  falling back to Opus-MT models; `speechSynthesis` for the dub. Nothing is uploaded.
- **Reads ahead instead of lagging behind.** The live audio playlist lists every segment with its wall-clock time, so
  LiveDub decodes the programme audio the picture is about to show (skipping ads and idents via the shared schedule),
  transcribes it in 8-second windows scheduled one measured processing time ahead, and has the cue ready in time.
- **Live HUD:** model, GPU/CPU path, translation engine, ms per window, speed vs real time, seconds ready ahead, words/s.
- Honest limits in the UI: small devices are told why it's off; the first use downloads the model (~40–80 MB, cached).

## Phase 3 (ads, done the way the industry does it)

- **Ad breaks are stitched into every live stream (SSAI).** Each programme slot airs as pieces: an opening ad pod, the
  channel ident, the film cut on 4-second segment boundaries, and mid-programme breaks every few minutes with "back in a
  moment" bumpers. Spots rotate deterministically, so every viewer sees the same spot in the same break.
- **Breaks are cued like broadcast:** a real SCTE-35 `splice_insert` (`SCTE35-OUT`/`SCTE35-IN` in `EXT-X-DATERANGE`, plus
  `EXT-X-CUE-OUT`/`CUE-IN`) in HLS, `urn:scte:scte35:2014:xml+bin` events in DASH, and one daterange per spot.
- **Ad UX:** "Ad 1 of 2 · 0:23", the advertiser's link, break markers on the progress bar, no Restart or seeking mid-break.
- **Beacons:** impression, start, quartiles and complete fire to `/api/beacon` as each spot plays.
- **Ad Lab (`/ads`):** the same breaks delivered three ways (stitched, HLS Interstitials, client-side via Google IMA and
  a public sample VAST tag), measured live: startup, seams, stalls, switch time, ad-server requests and a beacon log.
- **House ads and on-air graphics** are rendered by `npm run media:ads` (headless Chrome draws each frame with the app's
  design system, ffmpeg encodes) and packaged like any title. Promos carry the film's CC BY credit on screen.
- Extra live URLs: `/live/<channel>/interstitial.m3u8` (breaks as HLS Interstitials) and `/live/<channel>/pod-<n>.json`.

## Phase 2 (real live streams)

**Every built-in channel is a true live stream.** All 9 films are re-encoded into one house format (CMAF, 720p
H.264 + AAC, 4-second segments) and hosted on GitHub Pages. Next.js route handlers stitch them into live
playlists on every request (`src/lib/live/playlist.js`, pure and unit-tested):

| URL | What it is |
| --- | --- |
| `/live/<channel>/master.m3u8` | HLS multivariant playlist (720p + audio group) |
| `/live/<channel>/v720.m3u8`, `audio.m3u8` | HLS media playlists: 30-min sliding DVR window, `MEDIA-SEQUENCE` counted from the channel epoch, `DISCONTINUITY` + `EXT-X-MAP` + `PROGRAM-DATE-TIME` + `DATERANGE` (title) at every programme |
| `/live/<channel>/manifest.mpd` | Dynamic multi-period DASH: one `Period` per programme, absolute `BaseURL`, `timeShiftBufferDepth=PT30M` |

Only the small playlists come from Vercel (cached 2 s at the edge); segments stream straight from Pages. The
streams open in any player: copy the URLs from *Stats for nerds* (press `I`) into VLC, Safari or a TV app.
In the app, programmes change without a reload; the title and lower third follow the picture (from the
playhead's wall-clock time), **Restart** jumps to the start of the programme inside the DVR window, and
**Go live** returns to the live edge. `?fmt=dash` plays the DASH version. Channels you make stay in
Phase 1's virtual-linear mode (their sources aren't in the house format).

### Phase 1 (virtual linear TV + your own channels)

**Live TV on a shared clock.** Each channel loops its playlist from a fixed UTC `epoch`, so "what's on now" is pure
arithmetic (`src/lib/schedule.js`): no server, no database, and every viewer worldwide sees the same moment. The device
clock is corrected against the server's `Date` header (`src/lib/clock.js`).
- Join in progress at the live position; programmes advance on their own; **LIVE** badge, or **Go live** when you've
  paused or rewound.
- Instant zap: the channels either side are preloaded (Shaka `preload()`: manifest + init segment) once playback starts.
- The server renders the right channel *and* programme on the first byte (`?ch=` deep link or last-channel cookie).
- All 9 films are on air. Most stream straight from Blender Studio's own PeerTube (CORS-enabled), at no hosting cost.

**TV Guide** (`/guide`): eight hours across all channels (and your own), a now line, D-pad navigation, details per
programme, and **Add to calendar** (`.ics` with a 5-minute reminder, generated in the browser).

**Make a channel** (`/create`): paste links to MP4 / HLS / DASH files you host. Each link is checked in the browser
(`src/lib/probe.js`): length, CORS, DRM, live streams and mixed content, with plain-English fixes. Dropbox / Drive /
GitHub share links are rewritten (`src/lib/sources.js`); YouTube and similar are refused with an explanation. Reorder by
dragging or with arrow keys, rename, pick a colour, confirm rights, **Go live**.
- **The whole channel lives in the link** (`/c#1.<deflate-raw + base64url>`, `src/lib/userChannels.js`), validated
  field by field on decode. Saved channels appear in your lineup and guide; friends can save or remix them.
- Embed anywhere: `/embed#<payload>` or `/embed?ch=<id>` (the only route that allows framing).

**Production**: security headers and CSP (`next.config.mjs`), robots, sitemap, Open Graph image, web manifest,
designed 404 and error pages, `NEXT_PUBLIC_SITE_URL` for canonical URLs.

Tests: 74 unit tests (`npm test`) and 52 Playwright tests against real Chrome (`npm run test:e2e`).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on :3000 |
| `npm run build` / `npm start` | Production build / server |
| `npm run lint` | ESLint (next/core-web-vitals) |
| `npm test` | Unit tests (`node --test`) |
| `npm run test:e2e` | Playwright against real Google Chrome (bundled Chromium lacks H.264/AAC) |
| `npm run probe` | Checks every ready stream: HTTP status, CORS and real duration vs `runtimeSec` |
| `npm run media:package -- <file> <id> [--seconds N]` | Packages a source video to `media/<id>/` (CMAF, HLS + DASH) |
| `npm run media:ads` | Renders and packages the house ads, channel idents and break bumpers (needs the source films in `media/.src/`) |
| `npm run extension` | Builds the LiveDub browser extension into `extension/dist` and a zip |
| `npm run media:serve` | Serves `media/` on :4100 with CORS, like the production host (e2e tests need it) |
| `bash scripts/make-stills.sh` | Extracts key-art stills from the films into `src/assets/stills/` |

## Packaging a title

Requires `ffmpeg` (`brew install ffmpeg`) and the [Shaka Packager](https://github.com/shaka-project/shaka-packager/releases)
binary on `PATH`, at `~/.local/bin/packager`, or set via `PACKAGER=/path/to/packager`.

```bash
npm run media:package -- ~/Downloads/wing-it.mp4 wing-it   # → media/wing-it/
node scripts/build-media-index.mjs                          # → src/content/media-index.json + media-durations.json
npm run media:serve
# open http://localhost:3000/?src=http://localhost:4100/wing-it/manifest.mpd
```

House format (identical for every title so programmes stitch cleanly): letterboxed 16:9 at 24 fps, one
1280×720 H.264 High rung (`avc1.64001f`, CRF 23 capped at 1.1 Mb/s), AAC 96 kb/s stereo in its own track,
keyframes and segments every 4 s. One rung keeps all 9 films at ~650 MB, under the 1 GB GitHub Pages limit.
**After packaging, always rebuild the media index**: the schedule takes each title's runtime from it, and the
live generator reads every segment's exact duration from it.

To play everything from the local media server instead of Pages, set
`NEXT_PUBLIC_MEDIA_BASE_URL=http://localhost:4100` (the e2e suite does this, and also needs `media/test-card`, see
`MYFAST.md`).

### Publishing the media (GitHub Pages)

The packaged films live in the public repo `Bhawukp/myfast-media` (Pages from `main`, root, with `.nojekyll`).
Pages sends `Access-Control-Allow-Origin: *`, which browsers need. To republish after re-packaging, copy
`media/<id>/` folders (not `.src`, `.work` or `test-card`) into a clone of that repo, commit and push.
`npm run probe` checks that every title's Pages stream answers with CORS and the right duration.

`?src=` plays any http(s) HLS/DASH URL in the Watch view, which is handy for checking packaged output.

## Deploying (Vercel, free Hobby plan)

1. Push the repo to GitHub and import it in Vercel (framework preset: Next.js; no build settings to change).
2. Optional: set `NEXT_PUBLIC_SITE_URL` to your domain (see `.env.example`). Without it, Vercel's production URL is used.
   Optional: `NEXT_PUBLIC_MEDIA_BASE_URL` if the packaged media lives somewhere other than `https://bhawukp.github.io/myfast-media`.
3. Deploy. Nothing else is needed: no database, no storage, no API keys. Films stream from GitHub Pages; the
   live playlists are tiny route-handler responses (`/live/…`) cached for 2 s at Vercel's edge.

Self-hosting works too: `npm run build && npm start` on Node 20.9+.

## Content rules

- Only Creative Commons or verified public-domain titles. Every title needs `licence`, `attribution` and `sourceUrl`.
- A channel may only schedule titles with `status: "ready"` and needs a UTC `epoch` (enforced by `validateChannels`).
- `runtimeSec` must match the **first** stream to within a second, because the schedule depends on it; `npm run probe` checks.

## Design notes

Tokens live in `src/styles/tokens.css`. Graphite surfaces and hairlines, warm paper-white type, SMPTE bars as channel tints
(`data-tint="yellow|cyan|green|magenta|red|blue"`), and tally red reserved for the on-air signal. `--accent` follows the channel
on air. Motion uses only `transform`/`opacity`, respects `prefers-reduced-motion`, and heavy effects are skipped when
`lib/boot.js` marks the device `data-power="low"`. Display type is Archivo at
condensed width (`font-variation-settings: "wdth" 72`). Timecodes and labels use IBM Plex Mono.

## Licence

Code: MIT. Films: their respective Creative Commons licences; see `/library` for full credits.
