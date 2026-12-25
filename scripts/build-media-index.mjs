#!/usr/bin/env node
/**
 * Reads every packaged title's static MPD (media/<id>/manifest.mpd) and writes:
 *   src/content/media-index.json      per title, per track: timescale, bandwidth, codecs and the exact
 *                                     segment durations (run-length encoded). Server-only: the live
 *                                     playlist generator (src/lib/live/) stitches programmes from it.
 *   src/content/media-durations.json  { id: durationSec } only, small enough for the client bundle.
 *                                     library.js takes runtimeSec from it, so the schedule matches the media.
 *
 *   node scripts/build-media-index.mjs [mediaDir]
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMpd } from "../src/lib/live/mediaIndex.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const mediaDir = process.argv[2] ?? join(root, "media");
const titles = {};
for (const id of readdirSync(mediaDir).sort()) {
  const mpd = join(mediaDir, id, "manifest.mpd");
  if (id.startsWith(".") || !existsSync(mpd)) continue;
  titles[id] = parseMpd(readFileSync(mpd, "utf8"));
  console.log(`${id.padEnd(20)} ${titles[id].durationSec.toFixed(3)} s`);
}
writeFileSync(join(root, "src/content/media-index.json"), `${JSON.stringify({ titles })}\n`);
const durations = Object.fromEntries(Object.entries(titles).map(([id, t]) => [id, t.durationSec]));
writeFileSync(join(root, "src/content/media-durations.json"), `${JSON.stringify(durations, null, 2)}\n`);
console.log(`wrote ${Object.keys(titles).length} titles`);
