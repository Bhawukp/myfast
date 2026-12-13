# MyFAST

Free 24/7 TV channels in the browser, built from open-licence films, with on-device AI subtitles and dubbing (coming in later phases).
Runs on free tiers only: Next.js on Vercel Hobby, Cloudflare Workers, Shaka Player and on-device inference.

## Status: Phase 0 (foundations)

- Next.js 16 app with a broadcast-style design system (SMPTE colour-bar identity, Archivo + IBM Plex Mono).
- **Watch:** Shaka Player with muted autoplay, colour-bar tuning card, lower third, live rendition/bitrate readout,
  readable error states, and keyboard control (↑/↓ channel, K play/pause, M mute, F full screen).
- **Library:** 9 Creative Commons titles with licence, attribution and packaging status; full credits.
- **Content model:** `src/content/library.js` (titles) and `src/content/channels.js` (lineup), validated by `src/lib/channels.js`.
- **Packaging pipeline:** ffmpeg + Shaka Packager → one set of CMAF segments behind both HLS and DASH manifests.

Three titles currently play from public, CORS-enabled test CDNs (Mux, Akamai, Shaka demo assets). Self-hosting our own
packaged titles comes in Phase 1.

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
| `npm run media:serve` | Serves `media/` on :4100 with CORS, like the production host |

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

## Content rules

- Only Creative Commons or verified public-domain titles. Every title needs `licence`, `attribution` and `sourceUrl`.
- A channel may only schedule titles with `status: "ready"` (enforced by `validateChannels` and a unit test).
- `runtimeSec` must match the stream; `npm run probe` warns on drift.

## Design notes

Tokens live in `src/styles/tokens.css`. Graphite surfaces and hairlines, warm paper-white type, SMPTE bars as channel tints
(`data-tint="yellow|cyan|green|magenta|red|blue"`), and tally red reserved for the on-air signal. Display type is Archivo at
condensed width (`font-variation-settings: "wdth" 72`). Timecodes and labels use IBM Plex Mono.

## Licence

Code: MIT. Films: their respective Creative Commons licences; see `/library` for full credits.
