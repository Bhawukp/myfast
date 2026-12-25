# MyFAST

> Continuing development? Read [MYFAST.md](./MYFAST.md) (plan + agent handoff) first.

Free 24/7 TV channels in the browser, built from open-licence films, with on-device AI subtitles and dubbing (coming in later phases).
Runs on free tiers only: Next.js on Vercel Hobby, Cloudflare Workers, Shaka Player and on-device inference.

## Status: Phase 1 (virtual linear TV + your own channels)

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

Tests: 30 unit tests (`npm test`) and 26 Playwright tests against real Chrome (`npm run test:e2e`).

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
| `npm run media:serve` | Serves `media/` on :4100 with CORS, like the production host (e2e tests need it) |
| `bash scripts/make-stills.sh` | Extracts key-art stills from the films into `src/assets/stills/` |

## Packaging a title

Requires `ffmpeg` (`brew install ffmpeg`) and the [Shaka Packager](https://github.com/shaka-project/shaka-packager/releases)
binary on `PATH`, at `~/.local/bin/packager`, or set via `PACKAGER=/path/to/packager`.

```bash
npm run media:package -- ~/Downloads/wing-it.mp4 wing-it
npm run media:serve
# open http://localhost:3000/?src=http://localhost:4100/wing-it/manifest.mpd
```

Ladder: 1080p 5 Mbps, 720p 2.8 Mbps, 480p 1.2 Mbps, 360p 700 kbps (rungs above the source height are skipped),
H.264 High with keyframes every 4 s so all renditions are segment-aligned, plus 128 kbps stereo AAC.

`?src=` plays any http(s) HLS/DASH URL in the Watch view, which is handy for checking packaged output.

## Deploying (Vercel, free Hobby plan)

1. Push the repo to GitHub and import it in Vercel (framework preset: Next.js; no build settings to change).
2. Optional: set `NEXT_PUBLIC_SITE_URL` to your domain (see `.env.example`). Without it, Vercel's production URL is used.
3. Deploy. Nothing else is needed: no database, no storage, no API keys. Films stream from their public hosts.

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
