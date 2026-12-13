/** Parses an ISO-8601 duration such as "PT1H2M3.5S" (as used by DASH) into seconds. */
export function parseIsoDuration(value) {
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value?.trim() ?? "");
  if (!m || value.trim() === "P" || value.trim().endsWith("T")) return null;
  const [, d = 0, h = 0, min = 0, s = 0] = m;
  return Number(d) * 86400 + Number(h) * 3600 + Number(min) * 60 + Number(s);
}

/** Reads mediaPresentationDuration from a DASH MPD. Null for live/dynamic MPDs. */
export function dashDuration(mpd) {
  const attr = /mediaPresentationDuration\s*=\s*"([^"]+)"/.exec(mpd);
  return attr ? parseIsoDuration(attr[1]) : null;
}

export function isHlsMaster(playlist) {
  return /#EXT-X-STREAM-INF/.test(playlist);
}

/** URI of the first variant in an HLS master playlist, resolved against the master URL. */
export function firstVariantUrl(master, masterUrl) {
  const lines = master.split(/\r?\n/);
  const i = lines.findIndex((l) => l.startsWith("#EXT-X-STREAM-INF"));
  if (i === -1) return null;
  const uri = lines.slice(i + 1).find((l) => l.trim() && !l.startsWith("#"));
  return uri ? new URL(uri.trim(), masterUrl).href : null;
}

/** Sums #EXTINF durations of an HLS media playlist. Null if it is live (no ENDLIST). */
export function hlsMediaDuration(playlist) {
  if (!/#EXT-X-ENDLIST/.test(playlist)) return null;
  let total = 0;
  for (const m of playlist.matchAll(/#EXTINF:\s*([\d.]+)/g)) total += Number(m[1]);
  return total;
}

export function formatRuntime(sec) {
  if (sec == null) return "—";
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
