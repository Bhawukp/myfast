# MyFAST: project plan and agent handoff

> **For the next agent: read the [Handoff](#handoff-start-here) section first.** The full product plan follows it.
> Owner: Bhawuk Pahuja (@Bhawukp). Last updated 26 Dec 2026: Phases 0–8 done.

---

## Handoff: start here

### Ground rules the owner set
- **Budget is ₹0 / $0.** Free tiers, open-licensed content, on-device AI only. No paid APIs, no card-required services.
- **World-class UI, no "AI slop" or vibe-coded look.** Broadcast control-room identity (see *Design system* below). Every new
  screen must match it, work on phone / tablet / desktop / TV (D-pad), and keep Lighthouse ≥ 90 perf, 100 a11y/BP/SEO.
- **Work phase by phase.** Finish a phase, verify it (lint, unit, e2e in real Chrome, Lighthouse, screenshots), commit,
  then **report to the owner and wait** for them to test before starting the next phase.
- **Production ready.** The owner deploys it themselves on **Vercel (Hobby)**. Keep `README.md` deploy steps current.
- **No LinkedIn posts until the whole project is done.** Record a short screen capture at the end of each phase for the launch montage.
- Commits end with `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>` (keep or swap for your own trailer).

### Repo facts
- Next.js **16.4.6** (App Router, `cacheComponents`, `partialPrefetching`), React 19.3, plain JS + `jsconfig.json` (`@/` → `src/`),
  CSS Modules, no UI libraries. **This Next version differs from training data:** read `node_modules/next/dist/docs/` before
  using an API (see `AGENTS.md`).
- Player: `shaka-player` 5.3.x (dynamic import in `src/components/Player.js`).
- Commands: `npm run dev | build | start | lint | test` (node:test, `tests/`) · `npm run test:e2e` (Playwright on **real Google
  Chrome**, `channel: "chrome"`; bundled Chromium has no H.264/AAC) · `npm run probe` (checks every stream: HTTP, CORS, exact duration)
  · `npm run media:package` · `npm run media:serve` (CORS media server on :4100; the e2e suite starts it itself).
- Local tools needed: `ffmpeg` and Shaka Packager v3.9.3 (`packager`/`packager.exe` on PATH or `~/.local/bin/`,
  from github.com/shaka-project/shaka-packager/releases), `gh` for the media repo. The owner now works on **Windows**
  (Git Bash for scripts; the checkout uses CRLF, so edit files with an editor, not `python … write()`): ffmpeg via
  `winget install Gyan.FFmpeg`, gh via `winget install GitHub.cli`.
- e2e needs **all titles packaged locally** in `media/` (the e2e build plays from `npm run media:serve`) plus `media/test-card`:
  `ffmpeg -f lavfi -i testsrc2=size=1280x720:rate=24 -f lavfi -i sine=frequency=440 -t 30 -c:v libx264 -pix_fmt yuv420p -c:a aac tc.mp4 && npm run media:package -- tc.mp4 test-card`,
  then `node scripts/build-media-index.mjs`. Playwright builds its own copy into `.next-e2e` with
  `NEXT_PUBLIC_MEDIA_BASE_URL=http://localhost:4100` and `NEXT_PUBLIC_TEST_CHANNEL=1` (adds channel 999, two 30-s test cards).
- `media/` is git-ignored (packaged output; `media/.src/` keeps the downloaded sources).
- Lighthouse on this Windows laptop is CPU-bound (benchmarkIndex ≈ 750): Watch/Guide/Library perf score 59–85 for
  **both** Phase 1 and Phase 2 builds (±13 run-to-run). Compare builds on the same machine, not against old numbers.

### Where things live
| Area | Files |
|---|---|
| Content | `src/content/library.js` (9 CC films, licences, streams, exact `runtimeSec`), `channels.js` (4 channels, UTC `epoch`), `stills.js` + `src/assets/stills/` |
| Scheduling | `src/lib/schedule.js` (pure, deterministic), `lineup.js` (built-in + user channels → one shape), `useAiring.js`, `clock.js` (server-corrected clock) |
| Player / Watch | `src/components/Player.js` (Shaka, overlay chrome, stats, preload, LIVE/Go live), `Watch.js` (lineup, OSD, digits, favourites, up next) |
| Pages | `src/app/(site)/` → `page.js` (Watch, server-resolved channel), `guide/`, `library/`, `create/` (BYOV), `c/` (shared channel) · `src/app/embed/` |
| BYOV | `src/lib/userChannels.js` (channel ⇄ link payload, validation), `sources.js` (link normalising), `probe.js` (in-browser link checks) |
| Prod | `next.config.mjs` (CSP + security headers; only `/embed` frameable), `robots.js`, `sitemap.js`, `opengraph-image.js`, `not-found.js`, `error.js`, `.env.example` |
| Live | `src/lib/live/playlist.js` (HLS/DASH generator), `mediaIndex.js` (MPD parser), `src/app/live/[channel]/[file]/route.js`, `src/lib/media.js` (media base URL, live paths), `scripts/build-media-index.mjs` |
| Tests | `tests/*.test.js` (74 unit) · `e2e/*.spec.js` (52 Playwright; `e2e/schedule.js` uses the app's own lineup so assertions are time-independent) |

### Status
- ✅ Phase 0 (foundations) · ✅ UI pass · ✅ Phase 1 (live linear TV, guide, BYOV creator, embeds, prod hardening). Owner tested Phase 1: works.
- ✅ **Phase 2 (real live streams)**, 25 Dec 2026.
- ✅ **Phase 3 (ads)**, 25 Dec 2026. Owner asked (25 Dec) to go straight through to Phase 6 and test everything at the end,
  pushing after each phase. Decisions: Phase 6 = **reactions only, no chat, no realtime backend**; **no build-time Whisper
  captions** (Phase 4 is live on-device AI only); **skip the portfolio entry** (owner adds it; leave paste-ready text here).
- ✅ **Phase 4 (LiveDub)**, 26 Dec 2026.
- ✅ **Phase 5 (AI guide + channel builder)**, 26 Dec 2026.
- ✅ **Phase 6 (social, TV polish, launch prep)**, 26 Dec 2026. Owner tested: most things in place.
- ✅ **Phase 7 (LiveDub extension)**, ✅ **Phase 8 (Creator Studio)** and a UI pass, 26 Dec 2026.
- **Deployment:** GitHub shows no Vercel deployment for this repo, so pushing does not deploy it. Import it once at vercel.com.

### Owner decisions for the next phases (25 Dec 2026)
- **Work one phase at a time and stop**; the owner watches token usage. Keep sessions lean.
- **Phase 3 ads:** take UI/UX and "ad generator" ideas from JS Mastery's projects
  (https://www.youtube.com/@javascriptmastery/videos). Approved extra: **channel idents & bumpers** ("You're watching
  Toon Loop" / "Up next") made with ffmpeg from the stills and spliced in like house ads.
- Declined extras: DVR thumbnails, phone-as-remote, WebMCP.
- **Phase 6 realtime backend** (watch-together chat): ask the owner when Phase 6 starts (Cloudflare DO free tier was the plan).
- Guide a11y: `target-size` flags cells partly under the sticky channel column (Lighthouse a11y 96 on /guide, also in
  Phase 1). Fix in Phase 6's accessibility pass by moving the channel column out of the scroll area.

### Phase 8: what was built
- `src/lib/studio/project.js` (pure: timeline, slot suggestions, scene cuts, captions, audio mixing), `render.js` (one canvas
  renderer for preview **and** export), `preview.js`, `studio.worker.js` (Mediabunny: analyse + export). UI in `app/(site)/studio/`.
- Everything is anchored in source time; breaks push the rest later. Export is 720p by owner decision (small files).
- Exports go to OPFS and restart in memory if the disk quota runs out (seen for real once the AI models were cached).
- Differences from the plan: no ffmpeg.wasm (30 MB, GPL x264); browsers without an H.264 encoder get HEVC/VP9/AV1 in MP4,
  and AAC comes from Mediabunny's WASM encoder. No pause/resume of an export. No waveform zoom. An exported video can't
  become a channel in one click, because channels need a hosted link.
- Dub: `speechSynthesis` can't be recorded, so it uses Supertonic TTS 2 (260 MB, no Hindi or German voice).

### Phase 7: what was built
- `src/lib/livedub/core.js` is the shared engine (languages, tier, `Translation`, `Recognizer`, `Segmenter`, `tidy`), used by the
  app, `extension/` and the Studio. `scripts/build-extension.mjs` bundles with esbuild and ships ONNX Runtime's wasm.
- Two ways in: toolbar/shortcut uses `tabCapture`; the button on the video uses `captureStream()` (re-attached after seeks
  and loops, because browsers end the captured track then). Captions sit in a popover, above full-screen video.
- Measured on this laptop's GPU: Whisper base at 3x real time, captions about 2.5 s behind speech.
- **Hindi quality:** the fallback model (Opus-MT en-hi) is weak. Chrome's own translator is far better; its language pack is
  requested on the click that turns LiveDub on.
- Fixed for the app too: translating several lines in one batch made the model ramble ("Tom........"); it now goes line by line.
- Test note: Google Chrome ignores `--load-extension`, so `e2e/extension.spec.js` needs `npx playwright install chromium`.
- Publishing to Edge Add-ons (free) or the Chrome Web Store ($5) needs the owner's account.

### UI pass (26 Dec 2026)
- Phone: bottom tab bar + More; the full-screen button had been pushed off-screen by Restart and LiveDub (fixed); LiveDub opens as
  a sheet; no page scrolls sideways (`e2e/layout.spec.js`). Desktop: More menu, wider layout on big monitors.

### Phase 6: what was built
- Reactions (`src/components/Together.js`, local only by owner decision) + Watch together (copies/shares the channel
  link; the shared clock is the sync).
- On-screen remote (`OnScreenRemote.js`, native `popover`): dispatches real key events from `<body>`.
- QoE: `src/lib/qoe.js` (sessions in localStorage, max 40), Player hooks (startup, rebuffer after first frame, ABR
  switches after the initial pick, bitrate, dropped frames, errors), `cmcd: { enabled: true }` in Shaka, `/qoe` page.
  StreamDoctor (https://streamdoctor-wheat.vercel.app) has no deep-link param, so the button copies the URL and opens
  it. **Follow-up for StreamDoctor:** accept `?url=` to deep-link.
- `public/sw.js` + `ServiceWorker.js` (production only): offline guide, installable PWA.
- A11y: ended/clipped guide cells inert (Lighthouse guide a11y 96 → 100), caption size, forced-colors, Ad Lab contrast.
- Lighthouse (mobile, this laptop, perf is CPU-bound): Watch 62/100/100/100, Guide 78/100/100/100, Library
  91/100/100/100, Ask 89/100/100/100, Ad Lab 92/100*/100/100 (*after the contrast fix), QoE 90/100/100/100.
- **Not done, honestly:** LG webOS / Samsung Tizen emulator runs (SDKs not installed here) and the legacy-TV build
  (es2021 vs full Shaka bundle decision still open); Watch-page perf (load Shaka after idle) is the next perf lever.

### Portfolio entry (paste into the portfolio's `src/content/projects.js`)
> **MyFAST**: free 24/7 TV channels in the browser. A deterministic scheduler and per-request manifest stitching turn
> open-licence films into real live HLS/DASH streams with a 30-minute DVR; ad breaks are server-side inserted with
> real SCTE-35 cues, measured with VAST beacons and compared live against HLS Interstitials and Google IMA client-side
> ads. LiveDub transcribes and translates programme audio *ahead of the playhead* with Whisper on WebGPU, entirely
> on the viewer's device, and can dub it with speech synthesis. Plain-language search and "describe a channel" run
> on-device too. Next.js 16 · Shaka Player · Shaka Packager/ffmpeg · transformers.js · Vercel + GitHub Pages · ₹0.
> Tags: Streaming, Video engineering, On-device AI, Next.js. Links: live site, GitHub (Bhawukp/myfast), media repo.

### Phase 5: what was built
- `src/content/titleNotes.js`: build-time AI notes (synopsis, moods, topics, dialogue, audience, warnings), committed.
- `src/lib/ask.js`: deterministic parser → AskQuery; `rank()` with reasons, hard constraints (length, dialogue, kids,
  avoided moods) and near misses; asked-for moods are required unless nothing fits; `buildChannel()` → user channel.
- `src/lib/askModel.js`: Chrome Prompt API (`LanguageModel`) only if already `available`, JSON-schema constrained,
  6 s timeout, merged with the parser so neither drops a constraint.
- `/ask` page; guide details show synopsis + content notes. Chapter markers were **not** done: no reliable scene data
  without a build-time model pass; left as an open item. WebMCP declined by the owner.

### Phase 4: what was built
- `src/lib/livedub/engine.js` (main thread): polls `/live/<ch>/audio.m3u8`, maps segments to wall-clock time, skips
  non-programme pieces, decodes init+segments with `OfflineAudioContext(…, 16000).decodeAudioData` (resamples), groups
  8 s windows (each segment once), schedules only windows that will still be ahead after a measured processing time.
  Translation: Chrome `Translator` when available (a downloading pack takes over later), else Opus-MT in the worker.
  Dub: `speechSynthesis`, rate fitted to the cue slot (≤1.6×), `video.volume` ducked to 25 %.
- `src/lib/livedub/livedub.worker.js`: transformers.js 4.3 pipelines. WebGPU: `onnx-community/whisper-base`
  (fp32 encoder, q4 decoder); CPU: `Xenova/whisper-tiny.en` q8. Filters Whisper's music/silence noise.
- UI: `src/components/LiveDub.js` (hook, CC button in the player bar, panel + HUD); captions drawn by the Player
  (`captionAt`) inside the frame so they work in full screen. `?livedub=1` opens the panel (the LiveDub house ad).
- CSP: `script-src` adds `'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net` (ONNX Runtime's wasm).
- Measured in headless Chrome (software WebGPU, slowest case): ~4.1 s per 8 s window (1.9× real time), cues ready
  ~1 s ahead of the picture; a real Hindi caption rendered. Real GPUs are far faster.
- Not done (by design/decision): build-time Whisper captions (owner declined); the generic capture path
  (MediaElementAudioSource → AudioWorklet) is left for the Phase 7 extension, which can't read playlists ahead.

### Phase 3: what was built
- `src/lib/live/pieces.js`: programme slot → pieces (opening pod, ident, film parts cut on 4 s boundaries, bumpered
  mid-breaks; min 60 s tail). Pure and shared by server and client. Item `durationSec` is now the **slot**; `runtimeSec`
  is the film. Pods rotate with a running cursor so consecutive breaks differ.
- `src/lib/live/scte35.js`: splice_insert encoder with CRC-32/MPEG-2 (tests check CRC and fields).
- `playlist.js` stitches pieces; **each piece's last EXTINF is fitted so EXTINFs sum exactly to the slot**. Without it,
  AAC overshoot (15 s spot = 15.019 s audio) accumulates and Shaka stalls after ~30 spots (found via the Ad Lab).
  `package-title.sh` now pads audio to the picture length (Wing It was 3.4 s short; re-packaged and re-published).
- Ad inventory `src/content/ads.js`; clips rendered by `scripts/make-ads.mjs`; 17 clips on Pages (~10 MB).
- Hidden channel **Ad Lab (100)** in `hiddenChannels` (breaks every 60 s): streams, never in the guide or zapping.
- e2e: channel 998 "Test Ads" (8 s spot + mid-break at 12 s); `e2e/ads.spec.js`.
- CSP: only `/ads` may load the IMA SDK (and frame it over http for localhost).
- JS Mastery reference: used for the "ad generator" idea (render ads from a template with the app's design system);
  the browser-based ad editor belongs to Phase 8 Creator Studio.

### Phase 2: what was built
- One rung only (owner's call, to keep files small): `v720` 1280×720 CRF 23 max 1.1 Mb/s + AAC 96k. 9 films = **630 MB**
  on GitHub Pages (`Bhawukp/myfast-media`, CORS `*`, verified). `npm run probe`: 19/19 streams OK, runtimes exact.
- `scripts/build-media-index.mjs` → `src/content/media-index.json` (server-only, every segment duration) +
  `media-durations.json` (client; `library.js` takes `runtimeSec` from it and lists the Pages HLS first).
- `src/lib/live/playlist.js` (pure): `hlsMaster`, `hlsMedia`, `dashManifest`, `windowSegments`, `isStitchable`.
  `src/app/live/[channel]/[file]/route.js` serves them (CORS `*`, `s-maxage=2`).
- Watch/embeds: built-in channels with `live: true` (lineup.js) load `/live/<id>/master.m3u8` once (`?fmt=dash` for
  DASH); the programme on screen = `airingAt(channel, playhead wall-clock)`. Player: LIVE badge from `seekRange()`,
  Go live = `goToLive()`, **Restart** (programme start inside the DVR window), live URLs + Copy in Stats for nerds.
  `data-playhead` on the player frame exposes the picture's wall-clock time (used by e2e).
- Tests: 41 unit, 32 e2e (Chrome, 2 workers; stable over consecutive runs). The live spec crosses a programme
  boundary on HLS and DASH without a reload, ffprobes the live HLS, and checks Restart / Go live and headers.
- Phase 3 hook: each programme already carries `#EXT-X-DATERANGE` (CLASS `com.myfast.programme`) and a DASH
  `EventStream`; ad breaks go in the same places, and `channels.js` `adPolicy` says where.

### Phase 2: decisions that were made beforehand (kept for reference)
1. **Why re-package:** public sources are heterogeneous (TS vs fMP4, muxed vs demuxed audio, MP4-only), so they can't be
   stitched into one live stream reliably. All 9 films get re-encoded into one **house broadcast format** →
   `scripts/package-title.sh` (rewritten 25 Dec; trial-tested): letterboxed 16:9 @ 24 fps, `v720` 1280×720 (CRF 23, max 1.1 Mb/s)
   + `v360` 640×360 (CRF 25, max 450 kb/s), both `avc1.64001f`; audio AAC 96k stereo in its own track; keyframes and segments
   every 4 s; CMAF with HLS VOD playlists + static MPD (SegmentTimeline, `$Number$`).
   Trial: 120 s of Spring → 16 MB in 15 s ⇒ **all 9 films ≈ 700 MB, ~12 min encode.**
2. **Hosting: GitHub Pages** (owner's choice): a new public repo **`Bhawukp/myfast-media`**, Pages from `main` root, add
   `.nojekyll`. Pages sends `Access-Control-Allow-Origin: *`. Limits: site ≤ 1 GB, ~100 GB/month bandwidth. Segment URLs will
   be `https://bhawukp.github.io/myfast-media/<title-id>/<v720|v360|audio>/<n>.m4s`. (`gh` is authenticated as Bhawukp on the old laptop; check on the new one.)
3. **Live playlists come from Next.js route handlers on Vercel** (not a separate Cloudflare Worker), so there's one deploy.
   They only emit small text playlists; segments stream straight from Pages. Keep the generator **pure** (`src/lib/live/`)
   so it could also run in a Worker later.

### Phase 2 sources (Blender Studio's official PeerTube, all 24 fps, CORS-enabled)
```json
{
 "elephants-dream":   "https://video.blender.org/object-storage/web_videos/cccc3e60-0291-4ecc-aa56-39b2e2c7d0d5-720.mp4",
 "big-buck-bunny":    "https://video.blender.org/object-storage/web_videos/bf1f3fb5-b119-4f9f-9930-8e20e892b898-720.mp4",
 "sintel":            "https://video.blender.org/object-storage/web_videos/0eb052d0-fd51-43e6-aa33-ecdbf77a5d40-720.mp4",
 "tears-of-steel":    "https://video.blender.org/object-storage/web_videos/8533ea43-4271-4a57-9694-e9d0b35e1aa1-720.mp4",
 "cosmos-laundromat": "https://video.blender.org/object-storage/web_videos/f507dfdc-e73e-45a4-9778-d758cbe1ce96-720.mp4",
 "spring":            "https://video.blender.org/object-storage/web_videos/3d95fb3d-c866-42c8-9db1-fe82f48ccb95-720.mp4",
 "sprite-fright":     "https://video.blender.org/object-storage/web_videos/a69d68a5-a0e0-4a80-9d66-49f093c97aaf-720.mp4",
 "charge":            "https://video.blender.org/object-storage/web_videos/70528f27-fd51-479f-8146-abb5a7a81fff-720.mp4",
 "wing-it":           "https://video.blender.org/object-storage/web_videos/9178581e-4d24-4a67-adf2-a30eadfaf32f-1080.mp4"
}
```
Durations differ slightly from the current `runtimeSec` values (e.g. Big Buck Bunny here is the 596.57 s official cut, not
the 634.58 s Mux stream). **After packaging, `runtimeSec` must equal the packaged duration** (the schedule depends on it).

### Phase 2: the original step list (all done; see "what was built" for deviations)
1. **Package all 9** (e.g. 3 in parallel) with the URLs above → `media/<id>/`. Check `du -sh media` < ~900 MB.
2. **Build a media index**: a script (e.g. `scripts/build-media-index.mjs`) that reads each `media/<id>/manifest.mpd` and
   writes `src/content/media-index.json`: per title `{ durationSec, timescale per track, segment durations (from SegmentTimeline), base URL }`.
   Make `library.js` take `runtimeSec` from it, and add the packaged HLS master on Pages as `streams[0]` (keep the PeerTube MP4 as a fallback).
3. **Publish**: create `Bhawukp/myfast-media` (public), copy `media/*` (not `.work`, not `test-card`) + `.nojekyll`, push,
   enable Pages (`gh api -X POST repos/Bhawukp/myfast-media/pages -f source[branch]=main -f source[path]=/`), and verify
   a segment URL returns 200 with CORS. Update `npm run probe` to check the Pages URLs.
4. **Pure live generator** in `src/lib/live/` (heavy unit tests; reuse `schedule.js` for item boundaries):
   - HLS master per channel: variants `v720`/`v360` (CODECS `avc1.64001f,mp4a.40.2`, RESOLUTION, BANDWIDTH from index) + `AUDIO` group.
   - HLS media playlist per track: sliding **30-min DVR window**, `#EXT-X-VERSION:7`, `TARGETDURATION:4`,
     `MEDIA-SEQUENCE` = segments since channel epoch (`cycle*segsPerLoop + itemOffset + i`), `DISCONTINUITY-SEQUENCE` =
     programme boundaries since epoch, `#EXT-X-DISCONTINUITY` + `#EXT-X-MAP` (absolute init URL) at each programme start,
     `#EXT-X-PROGRAM-DATE-TIME` on each programme start, `#EXT-X-DATERANGE` with the programme title (Phase 3 will add ad
     cues here), absolute segment URLs on Pages, only segments whose end ≤ now.
   - DASH: `type="dynamic"`, `availabilityStartTime` = channel epoch, `timeShiftBufferDepth=PT30M`, `minimumUpdatePeriod=PT4S`,
     `suggestedPresentationDelay`, one **Period per programme** in the window (`start` = offset from epoch, absolute
     `BaseURL`, SegmentTimeline truncated at now).
5. **Route handlers**: `src/app/live/[channel]/[file]/route.js` → `master.m3u8`, `v720.m3u8`, `v360.m3u8`, `audio.m3u8`,
   `manifest.mpd`. Read the Next 16 route-handler + caching docs first (request-time data needs `connection()`).
   Headers: correct content-type, `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=1, s-maxage=2`.
   Exclude `/live` from the page CSP rules if needed.
6. **Player / Watch integration** for built-in channels: play `/live/<id>/master.m3u8` (or the MPD) instead of per-programme
   loads, so programmes change **without a reload**. LIVE badge from the distance to `player.seekRange().end`; Go live =
   `player.goToLive()`. Derive the programme on screen from `player.getPlayheadTimeAsDate()` + `schedule.js` (lower third
   and details still update). Add **"Restart programme"** (seek to the programme start inside the DVR window). User/BYOV
   channels keep the Phase 1 virtual-linear mode (their sources aren't conditioned).
7. **"Use in any player"**: show copyable HLS/DASH URLs (stats panel or details) so the stream opens in VLC, Safari or TV apps.
8. **Tests**: unit tests for the generator (sequence numbers stable across requests, discontinuity counts, window edges,
   loop wrap, DST-free UTC math). e2e: Shaka plays live HLS **and** DASH and crosses a programme boundary (add a test-only
   channel made of `test-card` items, enabled by an env var only in the Playwright `webServer`), `ffprobe` can open the live HLS,
   Go live / Restart work. Re-run Lighthouse.
9. Update README (+ deploy notes: Pages media repo), commit, report to the owner, wait.

### Open items
- **JS Mastery "ad generator"**: the owner pointed at the channel (link above) rather than one video; browse their
  project list for the ad-generator build and borrow UI/UX ideas for Phases 3/8.
- Older Smart-TV browsers (pre-2023 Chromium) need a legacy build: Phase 6. Note `shaka-player.compiled-es2021.js` is
  15% smaller but drops webOS 5/6-era Chromium; decide together with the legacy build.
- Watch-page TBT is dominated by evaluating Shaka (~0.9 MB). If perf needs work, load Shaka after first paint/idle.
- End-of-phase screen capture for the launch montage was **not** recorded for Phase 2 (owner can capture the deployed site).

### Design system (keep it)
Tokens in `src/styles/tokens.css`: graphite surfaces + hairlines, paper-white ink, SMPTE colour bars as channel tints
(`data-tint`), tally red only for on-air signals, `--accent` follows the channel on air (animated via `@property`).
Archivo (condensed `wdth` 62–75, uppercase) for display, IBM Plex Mono for labels/timecodes. Motion: transform/opacity
only, `prefers-reduced-motion` respected, heavy effects off on `data-power="low"`. Every interactive element gets `data-nav`
for D-pad spatial navigation (`src/components/SpatialNav.js`).

---

## Full product plan (MyFAST — phased)

> Your own 24/7 TV channels in the browser, with a live program guide, real ad breaks
> and **AI subtitles + dubbing in any language that run on the viewer's device**.
> Budget: **₹0 / $0**. Everything runs on free tiers, open-licensed content and on-device AI.

---

## 1. Product in one line
Pick a channel, and it's already "live" for everyone, just like real TV. Flip channels with a
remote or the keyboard, browse the guide, sit through real ad breaks, and turn on
**"Hindi subtitles"** or **"Dub in Spanish"** for something that was never subtitled.

## 2. The $0 stack

| Need | Free choice | Notes |
|---|---|---|
| App | Next.js (JS + jsconfig, ESLint, Playwright), same as StreamDoctor/portfolio | Reuse your conventions |
| Hosting | Vercel Hobby | Free for non-commercial/portfolio use |
| Edge logic (live manifests, ads) | Cloudflare Workers free tier (100k req/day) | You already have `worker/` + wrangler in StreamDoctor |
| Player | Shaka Player (Apache-2.0) | Your core strength |
| Content | Blender open movies (CC-BY), Internet Archive public-domain films, NASA footage, public test streams (Shaka demo assets, Mux test streams, Apple bipbop) | **No YouTube/Netflix restreaming**: licence and ToS risk |
| Packaging | ffmpeg + Shaka Packager locally | Free; HLS + DASH, CMAF |
| Media storage | Hugging Face Datasets (free, CDN-backed) or GitHub Pages for small assets | Must send CORS headers; verify in Phase 0 |
| Speech-to-text | Whisper (tiny/base) via transformers.js on **WebGPU** | Runs on the viewer's device: free and private |
| Translation | Chrome built-in Translator + Language Detector APIs; fallback: NLLB via transformers.js | On-device |
| TTS (dubbing) | Web Speech `speechSynthesis`; upgrade: Kokoro TTS via transformers.js | On-device |
| Guide text / summaries | Chrome built-in Summarizer/Prompt APIs where available; fallback: build-time generation with **Ollama** locally | Pre-generated text is committed as JSON |
| Ads | Your own "house ads" (promos cut from CC content) + IAB/Google IMA **sample VAST tags** | No ad network needed |
| Realtime (watch-together chat) | Cloudflare Durable Objects (free tier) or just clock-sync with no server | Optional |
| QoE | CMCD + in-app dashboard; optional Cloudflare D1 free tier | |

**Rule:** if a feature needs a paid API, it either runs on-device or gets pre-computed at build time on your laptop.

## 2b. Who it's for (end users)

| User | Pain today | What they get |
|---|---|---|
| Creators, colleges, churches, event organisers, indie filmmakers | 24/7 channel tools (Amagi, Wurl…) are paid and enterprise-only | Paste their own video links → a free live channel with a guide and a shareable link |
| Regional-language viewers (India) | Open/educational video rarely has Hindi or other regional subtitles | One-click live subtitles or a dub, with no upload |
| Deaf / hard-of-hearing viewers | Many videos have no captions | Automatic on-device captions |
| Communities and friends | Watch parties need sync | The channel is already in sync for everyone |
| Streaming devs and students | FAST/SSAI is opaque | A working, open-source reference |
| Small creators, local businesses, NGOs | Adding a sponsor slot, CTA or translated captions means learning an editor, and most tools upload your video to their servers | Creator Studio: pick time slots, drop in ads and messages, export a watermarked MP4, all on-device |

The curated open-licence channels are the **demo**. **Bring Your Own Videos** (Phase 1) and the
**LiveDub extension** (Phase 7) are what make it a product people come back to.

---

## 3. Phases

Each phase ends with something **shippable and postable**. Post about every phase as you finish it.
A one-shot launch post is the pattern that didn't work for StreamDoctor.

### Phase 0: Foundations (≈ week 1) · ✅ DONE (13 Dec 2026)
> Delivered: Next.js app + broadcast design system, Shaka Watch view, Library + credits, 9 CC titles (3 playable
> via public CORS test CDNs), channel schema + validator, CMAF HLS/DASH packaging pipeline (ffmpeg + Shaka Packager),
> local CORS media server, stream probe, 10 unit + 5 e2e tests. **Carried to Phase 1:** self-hosting packaged titles
> (Hugging Face) and the first Vercel deploy.

- Repo, Next.js app, lint, Playwright smoke test, Vercel deploy.
- **Content library:** 15–25 licence-clean titles with a `licence` + `attribution` field each.
- Package 3–4 titles into HLS + DASH (CMAF) at a sensible ladder; host them; **verify CORS**
  (required later for capturing audio for AI captions).
- Channel config schema: `channels.json` → `{ id, name, logo, theme, playlist[], adPolicy }`.
- **Exit:** deployed page plays one packaged title via Shaka.

### UI pass (between Phases 0 and 1) · ✅ DONE (13 Dec 2026)
> TV-native player (overlay controls, zap static, channel number display, typing a number to tune, stats for nerds, PiP), channel-coloured UI,
> ambient light, phone swipe and pinned player, TV D-pad and 10-foot mode, remembered channel/sound/favourites, welcome back,
> installable app, Library redesign. Lighthouse mobile: Watch 95/100/100, Library 94/100/100. Phase 1 note: the server already
> picks the channel (cookie / ?ch=), so the clock-based scheduler can compute "what's on now" on the server too.

### Phase 1: Virtual linear TV (≈ weeks 1–3) · ✅ DONE (23 Dec 2026)
> Delivered: shared-clock scheduler, join-in-progress, auto-advance, Live/Go live, neighbour preloading, TV Guide with
> add-to-calendar, channel creator with in-browser probing, channel-in-the-link sharing, save/remix, embeds, production
> hardening (CSP, SEO, error pages). All 9 films on air from Blender's own PeerTube, so no hosting is needed.
> Open question for Phase 3/8: the JS Mastery ad-generator reference (link needed from the user).
- **Deterministic scheduler:** `now % totalLoopDuration` → which programme is on and at what offset.
  No server, and every viewer worldwide sees the same moment, like real TV.
- Join-in-progress (start mid-programme), auto-advance to the next item.
- Channel up/down with **instant zap** (preload the next channel's manifest, measure zap time).
- Now/Next banner, channel logo bug, clock.
- **EPG grid** (time × channel) with D-pad spatial navigation (reuse/extract your Spatial Nav Kit).
- **Bring Your Own Videos (BYOV) channel creator:**
  - Paste links to videos the user already hosts (MP4, HLS or DASH): their own site, Hugging Face,
    Internet Archive, Google Drive public links, etc. **No uploads, so no storage cost for you.**
  - Probe each link in the browser (load metadata → duration, resolution, audio tracks); flag
    broken links, missing CORS and DRM with plain-English fixes (reuse StreamDoctor's rules).
  - Drag to reorder, set channel name/logo/start time, optional ad-break positions.
  - **The whole channel is encoded in the URL** (compressed JSON in the hash), so it needs no
    database or accounts, and **sharing the link = sharing the live channel**. Saved locally in `localStorage`.
  - Embed snippet (`<iframe>`) so creators can put their channel on their own site.
  - Rights notice: users confirm they own or may stream the content; nothing is rehosted.
  - Limits: MP4 sources stay in virtual-linear mode; HLS/DASH sources also get Phase 2's real
    live manifest. AI captions need CORS on the media (the probe tells users how to fix it).
- **Exit:** "I built a TV network that costs ₹0, and you can make your own channel in 30 seconds."
  30-sec screen recording: paste links → share link → it's live on a phone and a TV.

### Phase 2: Real live streams at the edge (≈ weeks 3–5) · *the deep-tech phase* · ✅ DONE (25 Dec 2026)
> Delivered: house-format re-packaging (720p CMAF) of all 9 films on GitHub Pages, a pure live HLS/DASH generator
> served from Next.js route handlers on Vercel (not a Worker: one deploy), 30-min DVR with Restart and Go live,
> seamless programme changes in one stream, streams that open in VLC/Safari/ffprobe, 41 unit + 32 e2e tests.
- Cloudflare Worker turns VOD segment lists into a **true live HLS playlist**:
  sliding window, `EXT-X-MEDIA-SEQUENCE`, `EXT-X-DISCONTINUITY` between programmes,
  `EXT-X-PROGRAM-DATE-TIME`.
- DASH equivalent with **multi-period** manifests.
- **DVR / start-over / timeshift** window ("restart this show").
- Works in *any* player, including Safari native HLS and Smart TV browsers.
- **Exit:** "How FAST channels actually work: I built manifest stitching on a free Worker."

### Phase 3: Ads, done the way the industry does it (≈ weeks 5–7) · ✅ DONE (25 Dec 2026)
- **SSAI:** splice ad pods into the live manifest at breaks; mark them with
  `EXT-X-DATERANGE` / SCTE-35-style cues.
- Client ad UX: "Ad 1 of 2 · 0:12", no seeking during ads, ad-break markers on the seek bar.
- **Ad beacons:** impression/quartile tracking events logged and visualised.
- **CSAI comparison mode:** the same break via IMA SDK + sample VAST, with a side-by-side
  "SSAI vs CSAI" panel (stalls, timing, ad-blocker resilience).
- **HLS Interstitials** support (Shaka) as the modern approach.
- **Exit:** "SSAI vs CSAI, visualised."

### Phase 4: LiveDub, on-device AI subtitles and dubbing (≈ weeks 7–10) · *main viral demo* · ✅ DONE (26 Dec 2026)
- Capture programme audio: `MediaElementAudioSourceNode` → `AudioWorklet` → 16 kHz mono chunks.
- **Whisper on WebGPU** in a Web Worker → timed cues → injected as a live text track into Shaka.
- **Translate** cues on-device (Translator API → NLLB fallback) → any-language subtitles.
- **Dub mode:** TTS speaks translated cues while original audio is **ducked** (Web Audio gain).
- **Pre-computed fallback:** whisper.cpp + translation at build time → WebVTT tracks, so
  low-end TVs/phones still get subtitles.
- **Device-tier gating** (reuse your portfolio's device-tier logic): live AI only on capable devices.
- Live HUD: model, latency per cue, words/sec, GPU/CPU path.
- Known limits, shown honestly in the UI: DRM-protected media can't be captured (by design),
  and cross-origin media needs CORS.
- **Exit:** split-screen video of an English film with live Hindi subtitles and then a Spanish dub,
  "running entirely in my browser, ₹0."

### Phase 5: AI programme guide and channel builder (≈ weeks 10–11) · ✅ DONE (26 Dec 2026)
- Auto-generated synopses, genres, content warnings and chapter markers (build-time Ollama,
  or on-device Summarizer API where available).
- **Natural-language search:** "something short and funny with no dialogue."
- **AI channel builder:** "make me a 90s-sci-fi night channel" → generates a schedule from the
  library → instantly live via Phases 1–2.
- Optional: expose channel tools via **WebMCP** so browser agents can "put on the space channel."
- **Exit:** "Describe a channel and it goes live."

### Phase 6: Social, TV-grade polish and launch (≈ weeks 11–13) · ✅ DONE (26 Dec 2026, see "what was built" for scope)
- **Watch together:** a shared clock means everyone is already in sync. Add emoji reactions/chat
  via Durable Objects free tier.
- PWA install, offline guide, remote-control on-screen UI.
- Test on **LG webOS + Samsung Tizen emulators** (free SDKs), with 60 fps navigation budget.
- QoE dashboard (CMCD: startup time, rebuffers, bitrate switches) plus a
  **"Diagnose this channel in StreamDoctor"** link to cross-promote your existing project.
- Accessibility pass (captions styling, focus rings, screen reader for the guide).
- Add the project to the portfolio (`src/content/projects.js`) with commentary entries.
- **Exit:** final launch video + write-up of the whole architecture.

### Phase 7: LiveDub browser extension (≈ weeks 13–15) · *widest-reach feature* · ✅ DONE (26 Dec 2026)
- Extract the Phase 4 engine into a shared package (`livedub-core`) used by both the app and the extension.
- Manifest V3 extension: detects `<video>` on any page and adds a small "LiveDub" button.
- Audio via `chrome.tabCapture` (works regardless of page CORS); Whisper + translation run in an
  **offscreen document** (has WebGPU/DOM, unlike the service worker).
- Subtitles drawn in a Shadow-DOM overlay synced to the video; dub mode ducks tab audio.
- Settings: language, model size, subtitle style; everything stays on-device (privacy as a feature).
- Out of scope and stated plainly: DRM-protected services (Netflix, Prime, etc.).
- **$0 distribution:** GitHub release (load unpacked), **Firefox Add-ons** and **Edge Add-ons**
  (free to publish). The Chrome Web Store charges a one-time $5 developer fee, so skip it or
  add it later if you choose.
- **Exit:** "Any video on the web, subtitled in your language, without leaving your laptop."

### Phase 8: Creator Studio, ads and messages baked into your video (≈ weeks 15–18) · ✅ DONE (26 Dec 2026)
Creators add **their own** sponsor clips, promos or social messages at the times they choose,
then download a watermarked MP4 to share anywhere. The same "ad break" model as Phase 3, but
baked into a file instead of stitched into a live stream.

**What creators can insert**
- **Ad/sponsor clips** (their own video or image) as full breaks at chosen timestamps, with optional "Sponsored" label.
- **Overlays during playback:** lower-thirds, CTA cards ("Follow @handle", "Use code DIWALI20"),
  QR codes, product image + price, end screen.
- **LiveDub output (from Phase 4):** burned-in subtitles in any language and/or a dubbed audio track.
- **Templates:** save a brand kit (logo, colours, font, recurring CTA) in `localStorage`, reusable across videos.

**Editor UX**
- Timeline with the video's waveform and thumbnails (reuse trickplay/thumbnail know-how).
- Drag ad/message blocks onto the timeline; snap to scene cuts (detected on-device from frame differences).
- "Suggest ad slots" helper: finds natural pauses (silence + scene cut) so ads don't interrupt mid-sentence.
- Live preview using the same Shaka/overlay renderer as the channels.

**Export pipeline (100 % in-browser, ₹0)**
- Demux → decode → composite → encode → mux using **WebCodecs** + a JS muxer library
  (e.g. Mediabunny), running in a **Web Worker** with `OffscreenCanvas`.
- Audio: mix original + ad audio + dub with ducking via `OfflineAudioContext`.
- Watermark: small, semi-transparent "Made with MyFAST" mark + short end card (the growth loop).
- Presets: 16:9 (YouTube), 9:16 (Reels/Shorts, with smart crop/blur-fill), 1:1; H.264 + AAC MP4 for social compatibility.
- Streams to disk via **OPFS / File System Access**, so long videos don't exhaust RAM.
- Fallback: **ffmpeg.wasm** for browsers without the needed WebCodecs encoders (slower, shorter clips only).
- Progress, ETA, cancel/resume; length/resolution caps on low-end devices (device-tier logic).

**Sharing**
- Mobile: **Web Share API (files)** → native share sheet (WhatsApp, Instagram, etc.).
- Desktop: download + copy-ready caption with hashtags. No direct platform posting (that needs paid/approved APIs).
- Optional: one click turns the exported video into a BYOV channel item (Phase 1).

**Guardrails**
- Creators confirm they own or may use the video and the ad material; nothing is uploaded or stored by us.
- Disclosure reminder for paid promotions (e.g. ASCI influencer guidelines in India) and an auto "Sponsored" tag option.
- We do **not** sell or serve third-party ads into creators' videos (needs an ad network, payments and contracts, so it doesn't fit ₹0).

- **Exit:** "Add a sponsor slot, a CTA and Hindi subtitles to your video in 60 seconds.
  Nothing leaves your phone." Before/after split-screen.

---

## 4. Resume bullets this produces
- Built a zero-cost FAST platform with edge-generated live HLS/DASH, DVR and SSAI ad insertion on Cloudflare Workers.
- Shipped on-device AI subtitles, translation and dubbing (Whisper on WebGPU) into a Shaka Player pipeline.
- Engineered a 60 fps D-pad TV interface and EPG validated on webOS/Tizen emulators.
- AI channel builder: natural-language → live, scheduled channel.
- Zero-backend channel creator: whole channel encoded in a shareable URL, so it needs no database or accounts.
- Shipped LiveDub as a privacy-first browser extension (tabCapture + offscreen WebGPU inference).
- Built an in-browser video editor/exporter (WebCodecs + OffscreenCanvas + OfflineAudioContext) that inserts ads, overlays and dubbed captions with zero server cost.

### Numbers to measure and put on the resume
Channel zap time (ms) · subtitle latency per cue (s) · fps on webOS/Tizen emulators ·
startup time · rebuffer ratio · infra cost (₹0/month) · test count/coverage · real channels created by users ·
export speed (× real-time) for a 1080p clip · videos exported.

### Recruiter weight
| Audience | Weight | Why |
|---|---|---|
| Streaming companies (JioHotstar, Amazon, Netflix, Roku, Samsung TV Plus, Amagi, Mux, Bitmovin, Cloudflare) | Very high | Live manifests, SSAI, EPG and TV UX are their daily work |
| Frontend / AI product roles | High | On-device AI, WebGPU, edge workers, extensions, real-time UI |
| Generalist first screen | Medium | Depends on the live link, a 30-s video and the numbers above |

## 5. Risks and mitigations
| Risk | Mitigation |
|---|---|
| Whisper too heavy on weak devices | tiny model, device-tier gating, pre-computed VTT fallback |
| Built-in Chrome AI APIs unavailable in some browsers | transformers.js fallbacks; build-time generation |
| Free-tier limits (Workers 100k req/day) | cache manifests at edge; segments served directly from storage, not via Worker |
| Content licensing | only CC/public-domain titles, attribution in the UI and credits page |
| Scope creep | Phases 1 and 4 alone are a strong project; everything else is bonus |
| BYOV links without CORS or behind DRM | Probe and explain the fix in plain English; playback may still work, AI captions won't |
| Users adding content they don't own | Rights confirmation, nothing rehosted, report link, no public directory of user channels |
| Very long channel URLs | Compress (deflate + base64url); cap playlist length |
| Browser export is slow or crashes on phones | WebCodecs hardware encode, stream to OPFS, length caps by device tier, ffmpeg.wasm fallback |
| AAC/H.264 encoder support varies by browser | Feature-detect with `isConfigSupported`; fall back to ffmpeg.wasm for audio/video |
| Watermark feels spammy and hurts adoption | Small corner mark + 2-s end card only; never over faces or captions |
| Overlaps with CapCut/Canva | Differentiate on privacy (no upload), ad-slot suggestions, and built-in translated captions/dubs |
| Total scope (8 phases ≈ 18 weeks) | Core story = Phases 1 + 4 + 8; others are depth add-ons |

## 6. LinkedIn strategy (fixing the StreamDoctor lesson)
- **No posts during the build.** One launch post when the whole project is complete (decided 13 Dec 2026).
- Meanwhile, record a short screen capture at the end of every phase, so the launch has a ready-made
  "how it was built" montage and before/after clips.
- Launch post: lead with a **20–30 s video**, not a feature list. Hook in line one, tech details in comments.
- Frame for a broad audience ("₹0 TV network", "AI dubbing in my browser"), not for spec experts.
- Follow up with 2–3 deep-dive posts (SSAI, LiveDub, Creator Studio) in the weeks after launch.
- End each post with a question so people comment, which increases reach.
