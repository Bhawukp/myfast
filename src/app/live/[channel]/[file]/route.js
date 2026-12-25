import { connection } from "next/server";
import mediaIndex from "@/content/media-index.json";
import { builtinById } from "@/lib/lineup.js";
import { dashManifest, hlsMaster, hlsMedia, isStitchable } from "@/lib/live/playlist.js";
import { MEDIA_BASE_URL } from "@/lib/media.js";

/**
 * Live manifests for the built-in channels, generated per request from the schedule and the media index:
 *   /live/<channel>/master.m3u8 · v720.m3u8 · audio.m3u8 · manifest.mpd
 * Only small text is served from here; segments stream straight from the media host. A 2-second shared
 * cache means a CDN collapses everyone's polling into one render per channel per 2 s.
 */
const TYPES = { m3u8: "application/vnd.apple.mpegurl", mpd: "application/dash+xml" };
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, max-age=1, s-maxage=2, stale-while-revalidate=2",
  "X-Content-Type-Options": "nosniff",
};

const titles = mediaIndex.titles;

export async function GET(_request, { params }) {
  await connection();
  const { channel: id, file } = await params;
  const channel = Object.hasOwn(builtinById, id) ? builtinById[id] : null;
  if (!channel || !isStitchable(channel, titles)) return notFound("Unknown channel");

  const nowMs = Date.now();
  const opts = { nowMs, baseUrl: MEDIA_BASE_URL };
  let body;
  if (file === "master.m3u8") body = hlsMaster(channel, titles);
  else if (/^(v720|audio)\.m3u8$/.test(file)) body = hlsMedia(channel, titles, file.slice(0, -5), opts);
  else if (file === "manifest.mpd") body = dashManifest(channel, titles, opts);
  else return notFound("Unknown file");

  const type = TYPES[file.split(".").pop()];
  return new Response(body, { headers: { ...HEADERS, "Content-Type": type } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...HEADERS, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
}

function notFound(message) {
  return new Response(`${message}\n`, { status: 404, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
}
