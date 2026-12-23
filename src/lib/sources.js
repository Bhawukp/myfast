import { detectProtocol, LIMITS } from "./userChannels.js";

/**
 * Turns whatever a user pastes into a playable link, or explains why it can't be one.
 * Share pages from popular hosts are rewritten to their direct-file form where that's possible.
 *
 * @typedef {{ ok: true, url: string, protocol: "hls"|"dash"|"mp4", title: string, notes: string[] }
 *   | { ok: false, input: string, error: string }} Normalised
 */

const PAGE_ONLY_HOSTS = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"],
  [/(^|\.)vimeo\.com$/, "Vimeo"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.watch$/, "Facebook"],
  [/(^|\.)twitch\.tv$/, "Twitch"],
  [/(^|\.)netflix\.com$|(^|\.)primevideo\.com$|(^|\.)hotstar\.com$/, "this service"],
];

export function titleFromUrl(url) {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "");
    const name = last
      .replace(/\.(mp4|m4v|mov|webm|m3u8|mpd)$/i, "")
      .replace(/[-_.]+/g, " ")
      .trim();
    if (!name || /^(index|master|manifest|playlist|main|stream|video)$/i.test(name)) return "";
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return "";
  }
}

/** @returns {Normalised} */
export function normaliseSource(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return { ok: false, input: raw, error: "Empty line." };
  if (raw.length > LIMITS.url) return { ok: false, input: raw, error: "This link is too long." };

  let url;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, input: raw, error: "Not a web link. Links start with https://" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, input: raw, error: "Only http(s) links can be streamed." };

  const host = url.hostname.toLowerCase();
  const pageOnly = PAGE_ONLY_HOSTS.find(([re]) => re.test(host));
  if (pageOnly) {
    return {
      ok: false,
      input: raw,
      error: `${pageOnly[1]} links are web pages, not video files, and their terms don't allow restreaming. Use a direct link to a file you host.`,
    };
  }

  const notes = [];

  if (host === "www.dropbox.com" || host === "dropbox.com") {
    url.searchParams.delete("dl");
    url.searchParams.set("raw", "1");
    notes.push("Converted your Dropbox share link to a direct file link.");
  } else if (host === "drive.google.com") {
    const id = url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] ?? url.searchParams.get("id");
    if (!id) return { ok: false, input: raw, error: "Couldn't find the file id in this Google Drive link. Use the file's share link." };
    url = new URL(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`);
    notes.push("Google Drive often refuses to stream large files. If it fails, host the file somewhere else.");
  } else if (host === "github.com" && url.pathname.includes("/blob/")) {
    url = new URL(`https://raw.githubusercontent.com${url.pathname.replace("/blob/", "/")}`);
    notes.push("Converted the GitHub page link to the raw file.");
  } else if (host === "archive.org" && url.pathname.startsWith("/details/")) {
    return { ok: false, input: raw, error: "That's an Internet Archive page. Open “Download options” and copy the link to the MP4 file." };
  }

  if (url.protocol === "http:") notes.push("This link isn't secure (http). It won't play on an https page; use https if the host supports it.");

  const href = url.href;
  return { ok: true, url: href, protocol: detectProtocol(href), title: titleFromUrl(href), notes };
}

/** Splits a pasted block (newlines, spaces or commas) into candidate links. */
export function splitPasted(text) {
  return String(text ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
