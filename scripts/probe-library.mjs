#!/usr/bin/env node
// Checks every "ready" stream in the library: reachable, CORS-enabled for browsers, and its real duration.
// Usage: npm run probe            (exit code 1 if any stream fails)
import { library } from "../src/content/library.js";
import { dashDuration, firstVariantUrl, formatRuntime, hlsMediaDuration, isHlsMaster } from "../src/lib/manifest.js";

const ORIGIN = "https://myfast.local";

async function get(url) {
  const res = await fetch(url, { headers: { Origin: ORIGIN }, signal: AbortSignal.timeout(15_000) });
  const cors = res.headers.get("access-control-allow-origin");
  return { ok: res.ok, status: res.status, corsOk: cors === "*" || cors === ORIGIN, body: res.ok ? await res.text() : "" };
}

async function probe(stream) {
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
  const status = r.error ? `FAIL  ${r.error}` : drift > 5 ? `WARN  runtimeSec ${r.title.runtimeSec} vs ${Math.round(r.durationSec)}` : "OK";
  if (r.error) failed++;
  console.log(`${status.padEnd(36)} ${r.protocol.toUpperCase().padEnd(5)} ${formatRuntime(r.durationSec).padStart(8)}  ${r.title.title}  ·  ${r.host}`);
}
console.log(`\n${rows.length - failed}/${rows.length} streams playable from a browser.`);
process.exit(failed ? 1 : 0);
