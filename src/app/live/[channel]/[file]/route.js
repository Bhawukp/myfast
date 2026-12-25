import { connection } from "next/server";
import mediaIndex from "@/content/media-index.json";
import { builtinById } from "@/lib/lineup.js";
import { dashManifest, hlsMaster, hlsMedia, isStitchable, podAssetList } from "@/lib/live/playlist.js";
import { MEDIA_BASE_URL } from "@/lib/media.js";

/**
 * Live manifests for the built-in channels, generated per request from the schedule and the media index:
 *   /live/<channel>/master.m3u8 · v720.m3u8 · audio.m3u8 · manifest.mpd   ad breaks stitched in (SSAI)
 *   /live/<channel>/interstitial.m3u8 · v720-i.m3u8 · audio-i.m3u8         + breaks as HLS Interstitials
 *   /live/<channel>/pod-<ordinal>.json                                     an Interstitial's asset list
 * Only small text is served from here; segments stream straight from the media host. A 2-second shared
 * cache means a CDN collapses everyone's polling into one render per channel per 2 s.
 */
const TYPES = { m3u8: "application/vnd.apple.mpegurl", mpd: "application/dash+xml", json: "application/json" };
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, max-age=1, s-maxage=2, stale-while-revalidate=2",
  "X-Content-Type-Options": "nosniff",
};

const titles = mediaIndex.titles;

export async function GET(request, { params }) {
  await connection();
  const { channel: id, file } = await params;
  const channel = Object.hasOwn(builtinById, id) ? builtinById[id] : null;
  if (!channel || !isStitchable(channel, titles)) return notFound("Unknown channel");

  const nowMs = Date.now();
  const opts = { nowMs, baseUrl: MEDIA_BASE_URL };
  const media = /^(v720|audio)(-i)?\.m3u8$/.exec(file);
  const pod = /^pod-(\d{1,12})\.json$/.exec(file);
  let body;
  if (file === "master.m3u8") body = hlsMaster(channel, titles);
  else if (file === "interstitial.m3u8") body = hlsMaster(channel, titles, { suffix: "-i" });
  else if (media) {
    const origin = new URL(request.url).origin;
    const assetListUrl = media[2] ? (ordinal) => `${origin}/live/${channel.id}/pod-${ordinal}.json` : null;
    body = hlsMedia(channel, titles, media[1], { ...opts, assetListUrl });
  } else if (file === "manifest.mpd") body = dashManifest(channel, titles, opts);
  else if (pod) {
    const list = podAssetList(channel, Number(pod[1]), MEDIA_BASE_URL);
    if (!list) return notFound("No ad break starts there");
    body = JSON.stringify(list);
  } else return notFound("Unknown file");

  const type = TYPES[file.split(".").pop()];
  return new Response(body, { headers: { ...HEADERS, "Content-Type": type } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...HEADERS, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
}

function notFound(message) {
  return new Response(`${message}\n`, { status: 404, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
}
