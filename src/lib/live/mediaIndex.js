/**
 * Parses a Shaka Packager static MPD into the media-index shape used by the live generator.
 * Pure (no I/O) so it can run in Node, a route handler or a Worker.
 */
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

/** One Representation → { timescale, segments: [[d, count], ...] } from its SegmentTimeline. */
function parseTrack(rep, kind) {
  const open = rep.match(/<Representation\b[^>]*>/)[0];
  const tmpl = rep.match(/<SegmentTemplate\b[^>]*>/)[0];
  const media = attr(tmpl, "media");
  const name = media.split("/")[0];
  if (attr(tmpl, "startNumber") !== "1") throw new Error(`${name}: startNumber must be 1`);
  const segments = [];
  let expected = 0;
  for (const [s] of rep.matchAll(/<S\b[^>]*\/>/g)) {
    const t = attr(s, "t");
    const d = Number(attr(s, "d"));
    const r = Number(attr(s, "r") ?? 0);
    if (t != null && Number(t) !== expected) throw new Error(`${name}: gap in SegmentTimeline at t=${t}`);
    const last = segments.at(-1);
    if (last && last[0] === d) last[1] += r + 1;
    else segments.push([d, r + 1]);
    expected += d * (r + 1);
  }
  const track = {
    kind,
    timescale: Number(attr(tmpl, "timescale")),
    bandwidth: Number(attr(open, "bandwidth")),
    codecs: attr(open, "codecs"),
    segments,
  };
  if (kind === "video") Object.assign(track, { width: Number(attr(open, "width")), height: Number(attr(open, "height")) });
  else track.channels = Number(rep.match(/<AudioChannelConfiguration\b[^>]*value="(\d+)"/)?.[1] ?? 2);
  return [name, track];
}

export function parseMpd(xml) {
  const tracks = {};
  for (const [set] of xml.matchAll(/<AdaptationSet\b[\s\S]*?<\/AdaptationSet>/g)) {
    const kind = attr(set.match(/<AdaptationSet\b[^>]*>/)[0], "contentType");
    for (const [rep] of set.matchAll(/<Representation\b[\s\S]*?<\/Representation>/g)) {
      const [name, track] = parseTrack(rep, kind);
      tracks[name] = track;
    }
  }
  if (!tracks.v720 || !tracks.audio) throw new Error(`expected v720 and audio tracks, got ${Object.keys(tracks)}`);
  const total = (t) => t.segments.reduce((sum, [d, n]) => sum + d * n, 0) / t.timescale;
  // The schedule runs on the picture: audio may differ by a few ms (AAC frames are 1024 samples).
  return { durationSec: Math.round(total(tracks.v720) * 1000) / 1000, tracks };
}

