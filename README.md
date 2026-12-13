# MyFAST

Free 24/7 TV channels in the browser, built from open-licence films, with on-device AI subtitles and dubbing (coming in later phases).
Runs on free tiers only: Next.js on Vercel Hobby, Cloudflare Workers, Shaka Player and on-device inference.

## Status: Phase 0 (foundations) + UI pass

**Watch**
- Shaka Player with overlay controls that hide after 2.8 s idle: channel up/down, volume, picture-in-picture, full screen,
  and a "Stats for nerds" panel (resolution, codecs, bitrate, bandwidth estimate, buffer sparkline, dropped frames, zap time).
- TV behaviour: a burst of static on every zap, an on-screen channel number, number keys to tune directly (`1 0 3`),
  lower thirds, and CH+/CH− and media keys from TV remotes.
- The whole UI takes on the colour of the channel on air (`--accent`, animated with `@property`).
- Ambient light sampled from the video behind the player (24×14 canvas via `requestVideoFrameCallback`, off on phones/TVs/low-power).
- The server renders the right channel on the first byte: `?ch=` deep links, otherwise the last channel from a cookie.

**Every device**
- Phones: the player pins to the top while the lineup scrolls; swipe left/right on the picture to change channel;
  tap to show or hide controls; landscape fills the screen.
- TVs (webOS, Tizen, Android TV, or `?tv`): 1.5× 10-foot scaling, the player is focused on load, D-pad spatial navigation
  between every `[data-nav]` element, and Back returns to the player.
- Keyboard: shortcuts are listed in the lineup panel.

**Coming back**
- Remembers your last channel, sound on/off and volume; "welcome back" toast; starred favourites with a filter;
  installable as an app (web manifest + icons).

**Library**: featured hero, a filterable catalogue with key art (typographic covers for titles not yet packaged),
scroll-driven reveal animations and full CC credits.

**Pipeline**: a content model with a validator, a CMAF HLS + DASH packaging script, a local CORS media server, a stream probe
and a key-art extractor (`scripts/make-stills.sh`).

Lighthouse (mobile, throttled): Watch 95 / 100 / 100, Library 94 / 100 / 100 (performance / accessibility / best practices).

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

## Content rules

- Only Creative Commons or verified public-domain titles. Every title needs `licence`, `attribution` and `sourceUrl`.
- A channel may only schedule titles with `status: "ready"` (enforced by `validateChannels` and a unit test).
- `runtimeSec` must match the stream; `npm run probe` warns on drift.

## Design notes

Tokens live in `src/styles/tokens.css`. Graphite surfaces and hairlines, warm paper-white type, SMPTE bars as channel tints
(`data-tint="yellow|cyan|green|magenta|red|blue"`), and tally red reserved for the on-air signal. `--accent` follows the channel
on air. Motion uses only `transform`/`opacity`, respects `prefers-reduced-motion`, and heavy effects are skipped when
`lib/boot.js` marks the device `data-power="low"`. Display type is Archivo at
condensed width (`font-variation-settings: "wdth" 72`). Timecodes and labels use IBM Plex Mono.

## Licence

Code: MIT. Films: their respective Creative Commons licences; see `/library` for full credits.
