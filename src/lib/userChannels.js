/**
 * User-made channels ("Bring Your Own Videos"). The whole channel lives in the share link:
 * JSON → deflate-raw → base64url, behind a version prefix. No server, no database, no accounts.
 * Everything decoded here is untrusted input and is validated field by field.
 *
 * Kept free of "@/" imports so tests and scripts can load it directly with Node.
 */

export const USER_TINTS = ["yellow", "cyan", "green", "magenta", "red", "blue"];
export const LIMITS = { name: 40, title: 80, url: 2048, items: 50, maxDurationSec: 6 * 3600 };
const PREFIX = "1.";

/**
 * @typedef {"hls" | "dash" | "mp4"} Protocol
 * @typedef {{ url: string, title: string, durationSec: number, protocol: Protocol }} UserItem
 * @typedef {{ name: string, tint: string, epochMs: number, items: UserItem[] }} UserChannel
 */

export function detectProtocol(url) {
  const path = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return "";
    }
  })();
  if (path.endsWith(".m3u8")) return "hls";
  if (path.endsWith(".mpd")) return "dash";
  return "mp4";
}

const isHttpUrl = (value) => {
  if (typeof value !== "string" || value.length > LIMITS.url) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};

const cleanText = (value, max) =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";

/**
 * Validates and normalises a channel. Throws an Error with a readable message when invalid.
 * @returns {UserChannel}
 */
export function validateUserChannel(input) {
  if (!input || typeof input !== "object") throw new Error("Channel data is missing.");
  const name = cleanText(input.name, LIMITS.name);
  if (!name) throw new Error("Give your channel a name.");
  const tint = USER_TINTS.includes(input.tint) ? input.tint : "cyan";
  const epochMs = Number(input.epochMs);
  if (!Number.isFinite(epochMs) || epochMs < Date.UTC(2020, 0, 1) || epochMs > Date.UTC(2100, 0, 1)) throw new Error("The channel start time is invalid.");
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error("Add at least one video.");
  if (input.items.length > LIMITS.items) throw new Error(`A channel can hold up to ${LIMITS.items} videos.`);

  const items = input.items.map((raw, i) => {
    const at = `Video ${i + 1}`;
    if (!raw || typeof raw !== "object") throw new Error(`${at} is invalid.`);
    if (!isHttpUrl(raw.url)) throw new Error(`${at} needs an http(s) link.`);
    const durationSec = Math.round(Number(raw.durationSec) * 100) / 100;
    if (!(durationSec >= 1 && durationSec <= LIMITS.maxDurationSec)) throw new Error(`${at} has an invalid length.`);
    const protocol = ["hls", "dash", "mp4"].includes(raw.protocol) ? raw.protocol : detectProtocol(raw.url);
    return { url: raw.url, title: cleanText(raw.title, LIMITS.title) || `Video ${i + 1}`, durationSec, protocol };
  });
  return { name, tint, epochMs: Math.round(epochMs), items };
}

const toCompact = (c) => ({ v: 1, n: c.name, t: c.tint, e: c.epochMs, i: c.items.map((x) => ({ u: x.url, d: x.durationSec, t: x.title, p: x.protocol })) });
const fromCompact = (o) => {
  if (!o || o.v !== 1) throw new Error("This channel link was made by a newer version of MyFAST.");
  return {
    name: o.n,
    tint: o.t,
    epochMs: o.e,
    items: Array.isArray(o.i) ? o.i.map((x) => ({ url: x?.u, durationSec: x?.d, title: x?.t, protocol: x?.p })) : [],
  };
};

function toBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** @param {UserChannel} channel */
export async function encodeUserChannel(channel) {
  const valid = validateUserChannel(channel);
  const json = new TextEncoder().encode(JSON.stringify(toCompact(valid)));
  return PREFIX + toBase64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

/** @returns {Promise<UserChannel>} */
export async function decodeUserChannel(payload) {
  const text = String(payload ?? "").replace(/^#/, "").trim();
  if (!text.startsWith(PREFIX)) throw new Error("This doesn't look like a MyFAST channel link.");
  if (text.length > 64_000) throw new Error("This channel link is too long.");
  let compact;
  try {
    const json = await pipe(fromBase64Url(text.slice(PREFIX.length)), new DecompressionStream("deflate-raw"));
    compact = JSON.parse(new TextDecoder().decode(json));
  } catch {
    throw new Error("This channel link is damaged. Ask for a fresh link.");
  }
  return validateUserChannel(fromCompact(compact));
}

/** Stable short id for a payload (FNV-1a), so the same link always maps to the same channel. */
export function userChannelId(payload) {
  let h = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `u-${h.toString(36)}`;
}

/** Channel numbers 900–998 for user channels, stable per link. */
export function userChannelNumber(id) {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return 900 + (n % 99);
}

export function callSignFor(name) {
  const letters = name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  const sign = letters.length > 1 ? letters.map((w) => w[0]).join("") : (letters[0] ?? "USR");
  return sign.slice(0, 3).padEnd(2, "X");
}
