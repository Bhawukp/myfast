import { dashDuration, firstVariantUrl, hlsMediaDuration, isHlsMaster } from "@/lib/manifest.js";

/**
 * Checks a user's video link from the browser, the same way the player will load it, and explains
 * problems in plain English.
 *
 * @typedef {{ level: "error" | "warn", text: string }} Problem
 * @typedef {{ durationSec: number | null, width: number | null, height: number | null, cors: boolean | null, problems: Problem[] }} ProbeResult
 */

const CORS_HELP = "The host must send the header Access-Control-Allow-Origin: * (most CDNs and object stores have a setting for it).";
const DRM_KEYFORMAT = /KEYFORMAT="(com\.widevine|com\.microsoft\.playready|com\.apple\.streamingkeydelivery)/i;

async function fetchText(url, signal) {
  let res;
  try {
    res = await fetch(url, { signal, cache: "no-store" });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new Problem(`Couldn't read this stream. The link may be wrong, or the server doesn't let other websites play it. ${CORS_HELP}`);
  }
  if (!res.ok) throw new Problem(`The server answered “${res.status}${res.statusText ? ` ${res.statusText}` : ""}”. Check the link is public.`);
  return res.text();
}

class Problem extends Error {}

async function probeManifest(url, protocol, signal) {
  const text = await fetchText(url, signal);
  if (protocol === "dash") {
    if (!/<MPD[\s>]/.test(text)) throw new Problem("This link doesn't point to a DASH manifest (.mpd).");
    if (/type\s*=\s*"dynamic"/.test(text)) throw new Problem("This is a live stream. Channels can only schedule videos with a fixed length.");
    if (/<ContentProtection/i.test(text)) throw new Problem("This stream is DRM-protected, so it can't be played on MyFAST.");
    return { durationSec: dashDuration(text) };
  }
  if (!text.startsWith("#EXTM3U")) throw new Problem("This link doesn't point to an HLS playlist (.m3u8).");
  let media = text;
  if (isHlsMaster(text)) {
    if (DRM_KEYFORMAT.test(text) || /#EXT-X-SESSION-KEY/.test(text)) throw new Problem("This stream is DRM-protected, so it can't be played on MyFAST.");
    media = await fetchText(firstVariantUrl(text, url), signal);
  }
  if (/METHOD=SAMPLE-AES/.test(media) || DRM_KEYFORMAT.test(media)) throw new Problem("This stream is DRM-protected, so it can't be played on MyFAST.");
  const durationSec = hlsMediaDuration(media);
  if (durationSec == null) throw new Problem("This is a live stream. Channels can only schedule videos with a fixed length.");
  return { durationSec };
}

function probeFile(url, signal) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    const timer = setTimeout(() => finish(new Problem("The video didn't respond within 20 seconds. The host may be slow or blocking playback.")), 20_000);
    const finish = (result) => {
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      signal.removeEventListener("abort", onAbort);
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const onAbort = () => finish(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort);
    video.onloadedmetadata = () =>
      finish({ durationSec: Number.isFinite(video.duration) ? video.duration : null, width: video.videoWidth || null, height: video.videoHeight || null });
    video.onerror = () =>
      finish(new Problem("This link isn't a video this browser can play, or the server refused. MP4 files with H.264 video and AAC audio work everywhere."));
    video.src = url;
  });
}

/** Whether scripts may read the file (needed later for live AI subtitles), using a 1-byte range request. */
async function hasCors(url, signal) {
  try {
    const res = await fetch(url, { signal, headers: { Range: "bytes=0-0" }, cache: "no-store" });
    res.body?.cancel().catch(() => {});
    return res.ok;
  } catch (err) {
    if (err.name === "AbortError") throw err;
    return false;
  }
}

/** @returns {Promise<ProbeResult>} */
export async function probeSource({ url, protocol }, signal) {
  const problems = [];
  if (typeof location !== "undefined" && location.protocol === "https:" && url.startsWith("http:")) {
    return { durationSec: null, width: null, height: null, cors: null, problems: [{ level: "error", text: "Browsers block http links on secure (https) pages. Use the https version of this link." }] };
  }
  try {
    if (protocol === "mp4") {
      const meta = await probeFile(url, signal);
      if (meta.durationSec == null) throw new Problem("This looks like a live or endless stream. Channels need videos with a fixed length.");
      if (!meta.width) problems.push({ level: "warn", text: "No picture found: this file seems to be audio only." });
      const cors = await hasCors(url, signal);
      if (!cors) problems.push({ level: "warn", text: `Plays fine, but the server doesn't let scripts read it, so live AI subtitles won't work for this video. ${CORS_HELP}` });
      return { ...meta, cors, problems };
    }
    const { durationSec } = await probeManifest(url, protocol, signal);
    if (!durationSec) throw new Problem("Couldn't work out how long this stream is.");
    return { durationSec, width: null, height: null, cors: true, problems };
  } catch (err) {
    if (err.name === "AbortError") throw err;
    return { durationSec: null, width: null, height: null, cors: null, problems: [{ level: "error", text: err instanceof Problem ? err.message : "Something went wrong while checking this link." }] };
  }
}
