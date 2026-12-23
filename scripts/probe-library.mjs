#!/usr/bin/env node
// Checks every "ready" stream in the library: reachable, CORS-enabled for browsers, and its real duration.
// Usage: npm run probe            (exit code 1 if any stream fails)
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { library } from "../src/content/library.js";
import { dashDuration, firstVariantUrl, formatRuntime, hlsMediaDuration, isHlsMaster } from "../src/lib/manifest.js";

const ORIGIN = "https://myfast.local";

async function get(url) {
  const res = await fetch(url, { headers: { Origin: ORIGIN }, signal: AbortSignal.timeout(15_000) });
  const cors = res.headers.get("access-control-allow-origin");
  return { ok: res.ok, status: res.status, corsOk: cors === "*" || cors === ORIGIN, body: res.ok ? await res.text() : "" };
}

const run = promisify(execFile);

/** MP4 duration via ffprobe (reads only the moov box over HTTP ranges). Null if ffprobe is missing. */
async function mp4Duration(url) {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", url], { timeout: 60_000 });
    return Number(stdout.trim()) || null;
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

async function probe(stream) {
  if (stream.protocol === "mp4") {
    const res = await fetch(stream.url, { headers: { Origin: ORIGIN, Range: "bytes=0-1" }, signal: AbortSignal.timeout(15_000) });
    const cors = res.headers.get("access-control-allow-origin");
    await res.body?.cancel();
    if (!res.ok) return { ...stream, error: `HTTP ${res.status}` };
    if (cors !== "*" && cors !== ORIGIN) return { ...stream, error: "missing CORS header" };
    return { ...stream, durationSec: await mp4Duration(stream.url) };
  }
  const top = await get(stream.url);
  if (!top.ok) return { ...stream, error: `HTTP ${top.status}` };
  if (!top.corsOk) return { ...stream, error: "missing CORS header" };

  if (stream.protocol === "dash") return { ...stream, durationSec: dashDuration(top.body) };

  if (!isHlsMaster(top.body)) return { ...stream, durationSec: hlsMediaDuration(top.body) };
  const variantUrl = firstVariantUrl(top.body, stream.url);
  const variant = await get(variantUrl);
  if (!variant.ok) return { ...stream, error: `variant HTTP ${variant.status}` };
  if (!variant.corsOk) return { ...stream, error: "variant missing CORS header" };
  return { ...stream, durationSec: hlsMediaDuration(variant.body) };
}

const rows = [];
for (const title of library.filter((t) => t.status === "ready")) {
  for (const stream of title.streams) {
    try {
      rows.push({ title, ...(await probe(stream)) });
    } catch (err) {
      rows.push({ title, ...stream, error: err.name === "TimeoutError" ? "timeout" : err.message });
    }
  }
}

let failed = 0;
for (const r of rows) {
  const drift = r.durationSec != null && r.title.runtimeSec != null ? Math.abs(r.durationSec - r.title.runtimeSec) : 0;
  const primary = r.title.streams[0].url === r.url;
  const status = r.error ? `FAIL  ${r.error}` : primary && drift > 1 ? `WARN  runtimeSec ${r.title.runtimeSec} vs ${r.durationSec.toFixed(2)}` : "OK";
  if (r.error) failed++;
  console.log(`${status.padEnd(36)} ${r.protocol.toUpperCase().padEnd(5)} ${(r.durationSec?.toFixed(2) ?? "—").padStart(8)}s  ${r.title.title}  ·  ${r.host}`);
}
console.log(`\n${rows.length - failed}/${rows.length} streams playable from a browser.`);
process.exit(failed ? 1 : 0);
