/**
 * Live manifest stitching: turns a channel's looping schedule of packaged VOD titles into a true live
 * stream (HLS media playlists + a multi-period dynamic DASH MPD). Pure functions of (channel, media
 * index, time), so every request, server and region produces the same playlist for the same moment,
 * and the code runs unchanged in a route handler or a Worker.
 *
 * Numbering is absolute from the channel epoch, which keeps it stable across requests:
 *  - media sequence of a segment = cycle × segmentsPerLoop + segments before its item + its index
 *  - discontinuity sequence: every programme with ordinal ≥ 1 (ordinal = cycle × items + index) starts
 *    with one EXT-X-DISCONTINUITY.
 * All maths is UTC milliseconds: no time zones, no DST.
 *
 * @typedef {{ kind: "video"|"audio", timescale: number, bandwidth: number, codecs: string,
 *   segments: [number, number][], width?: number, height?: number, channels?: number }} IndexTrack
 * @typedef {{ durationSec: number, tracks: Record<string, IndexTrack> }} IndexTitle
 * @typedef {{ id: string, epochMs: number, items: { key: string, titleId: string, durationSec: number, title: string }[] }} LiveSource
 */
import { airingsBetween } from "../schedule.js";

export const TRACKS = ["v720", "audio"];
export const DVR_SEC = 30 * 60;
export const SEGMENT_SEC = 4;
export const PRESENTATION_DELAY_SEC = 12;

const expanded = new WeakMap();

/** Segment start/duration (timescale units) for one track of one title, expanded once and cached. */
function segmentsOf(track) {
  let list = expanded.get(track);
  if (list) return list;
  list = [];
  let t = 0;
  for (const [d, n] of track.segments) {
    for (let i = 0; i < n; i++) {
      list.push({ t, d });
      t += d;
    }
  }
  expanded.set(track, list);
  return list;
}

const plans = new WeakMap();

/** Per track: how many segments a loop has and where each item's segments begin in it. */
function planFor(channel, titles) {
  let plan = plans.get(channel);
  if (plan) return plan;
  plan = {};
  for (const name of TRACKS) {
    const offsets = [];
    let total = 0;
    for (const item of channel.items) {
      offsets.push(total);
      total += segmentsOf(trackOf(titles, item.titleId, name)).length;
    }
    plan[name] = { offsets, perLoop: total };
  }
  plans.set(channel, plan);
  return plan;
}

function trackOf(titles, titleId, name) {
  const track = titles[titleId]?.tracks?.[name];
  if (!track) throw new Error(`media index has no ${name} track for "${titleId}"`);
  return track;
}

/** Can this channel be stitched? Every item must be packaged with all house tracks. */
export function isStitchable(channel, titles) {
  return channel.items.length > 0 && channel.items.every((item) => TRACKS.every((name) => titles[item.titleId]?.tracks?.[name]));
}

const ordinalOf = (channel, airing) => airing.cycle * channel.items.length + airing.index;
const iso = (ms) => new Date(ms).toISOString();
const urlFor = (baseUrl, titleId, path) => `${baseUrl.replace(/\/$/, "")}/${titleId}/${path}`;

/**
 * Every segment of `name` inside the DVR window that has fully elapsed by `nowMs`, grouped by programme.
 * @returns {{ airing: object, ordinal: number, titleId: string, track: IndexTrack, first: number, segs: {t:number,d:number,i:number,startMs:number}[] }[]}
 */
export function windowSegments(channel, titles, name, nowMs, dvrSec = DVR_SEC) {
  const windowStart = Math.max(nowMs - dvrSec * 1000, channel.epochMs);
  const out = [];
  for (const airing of airingsBetween(channel, windowStart, nowMs)) {
    const titleId = airing.item.titleId;
    const track = trackOf(titles, titleId, name);
    const segs = [];
    const all = segmentsOf(track);
    for (let i = 0; i < all.length; i++) {
      const startMs = airing.startMs + (all[i].t / track.timescale) * 1000;
      const endMs = startMs + (all[i].d / track.timescale) * 1000;
      if (endMs > nowMs) break;
      if (startMs >= windowStart) segs.push({ ...all[i], i, startMs });
    }
    if (segs.length) out.push({ airing, ordinal: ordinalOf(channel, airing), titleId, track, first: segs[0].i, segs });
  }
  return out;
}

/** HLS multivariant playlist: the 720p variant with its audio rendition group. */
export function hlsMaster(channel, titles) {
  const peak = (name) => Math.max(...channel.items.map((it) => trackOf(titles, it.titleId, name).bandwidth));
  const sample = (name) => trackOf(titles, channel.items[0].titleId, name);
  const audio = sample("audio");
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Original",DEFAULT=YES,AUTOSELECT=YES,CHANNELS="${audio.channels ?? 2}",URI="audio.m3u8"`,
  ];
  for (const name of ["v720"]) {
    const v = sample(name);
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${peak(name) + peak("audio")},CODECS="${v.codecs},${audio.codecs}",RESOLUTION=${v.width}x${v.height},FRAME-RATE=24.000,AUDIO="audio"`,
      `${name}.m3u8`,
    );
  }
  return `${lines.join("\n")}\n`;
}

const quote = (s) => String(s).replace(/["\r\n]/g, "'");

/** HLS media playlist for one track: sliding DVR window, discontinuity per programme, absolute URLs. */
export function hlsMedia(channel, titles, name, { nowMs, baseUrl, dvrSec = DVR_SEC }) {
  const plan = planFor(channel, titles)[name];
  const groups = windowSegments(channel, titles, name, nowMs, dvrSec);
  let target = SEGMENT_SEC;
  for (const id of new Set(channel.items.map((it) => it.titleId))) {
    const track = trackOf(titles, id, name);
    for (const [d] of track.segments) target = Math.max(target, Math.round(d / track.timescale));
  }

  const head = groups[0];
  const mediaSequence = head ? head.airing.cycle * plan.perLoop + plan.offsets[head.airing.index] + head.first : 0;
  // Tags still in the playlist are not counted; a programme's tag is listed only if its first segment is.
  const discontinuitySequence = head ? (head.first === 0 ? Math.max(0, head.ordinal - 1) : head.ordinal) : 0;

  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    `#EXT-X-TARGETDURATION:${target}`,
    `#EXT-X-MEDIA-SEQUENCE:${mediaSequence}`,
    `#EXT-X-DISCONTINUITY-SEQUENCE:${discontinuitySequence}`,
  ];
  groups.forEach((g, gi) => {
    const { airing, segs, track, titleId } = g;
    const startsHere = segs[0].i === 0;
    if (startsHere && g.ordinal > 0) lines.push("#EXT-X-DISCONTINUITY");
    if (startsHere || gi === 0) {
      lines.push(`#EXT-X-MAP:URI="${urlFor(baseUrl, titleId, `${name}/init.mp4`)}"`);
      lines.push(
        `#EXT-X-DATERANGE:ID="${channel.id}-${g.ordinal}",CLASS="com.myfast.programme",START-DATE="${iso(airing.startMs)}",DURATION=${airing.item.durationSec.toFixed(3)},X-TITLE="${quote(airing.item.title)}",X-TITLE-ID="${titleId}"`,
      );
    }
    segs.forEach((s, si) => {
      if (si === 0) lines.push(`#EXT-X-PROGRAM-DATE-TIME:${iso(s.startMs)}`);
      lines.push(`#EXTINF:${(s.d / track.timescale).toFixed(5)},`, urlFor(baseUrl, titleId, `${name}/${s.i + 1}.m4s`));
    });
  });
  return `${lines.join("\n")}\n`;
}

const dur = (sec) => `PT${Number(sec.toFixed(3))}S`;

function timelineXml(segs) {
  const out = [];
  for (const s of segs) {
    const last = out.at(-1);
    if (last && last.d === s.d && last.t + last.d * (last.r + 1) === s.t) last.r++;
    else out.push({ t: s.t, d: s.d, r: 0 });
  }
  return out.map((s, i) => `<S${i === 0 ? ` t="${s.t}"` : ""} d="${s.d}"${s.r ? ` r="${s.r}"` : ""}/>`).join("");
}

/** Dynamic multi-period DASH MPD: one Period per programme in the DVR window, absolute BaseURL. */
export function dashManifest(channel, titles, { nowMs, baseUrl, dvrSec = DVR_SEC }) {
  const byTrack = Object.fromEntries(TRACKS.map((name) => [name, windowSegments(channel, titles, name, nowMs, dvrSec)]));
  const periods = [];
  for (const g of byTrack.v720) {
    const find = (name) => byTrack[name].find((x) => x.ordinal === g.ordinal);
    const audio = find("audio");
    if (!audio) continue;
    const rep = (name, x) => {
      const t = x.track;
      const attrs =
        t.kind === "video"
          ? `id="${name}" codecs="${t.codecs}" bandwidth="${t.bandwidth}" width="${t.width}" height="${t.height}" sar="1:1"`
          : `id="${name}" codecs="${t.codecs}" bandwidth="${t.bandwidth}" audioSamplingRate="${t.timescale}"`;
      const channels =
        t.kind === "audio" ? `<AudioChannelConfiguration schemeIdUri="urn:mpeg:dash:23003:3:audio_channel_configuration:2011" value="${t.channels ?? 2}"/>` : "";
      return `<Representation ${attrs}>${channels}<SegmentTemplate timescale="${t.timescale}" presentationTimeOffset="0" startNumber="${x.first + 1}" initialization="${name}/init.mp4" media="${name}/$Number$.m4s"><SegmentTimeline>${timelineXml(x.segs)}</SegmentTimeline></SegmentTemplate></Representation>`;
    };
    periods.push(
      `<Period id="${g.ordinal}" start="${dur((g.airing.startMs - channel.epochMs) / 1000)}">` +
        `<BaseURL>${urlFor(baseUrl, g.titleId, "")}</BaseURL>` +
        `<EventStream schemeIdUri="urn:myfast:programme" timescale="1000"><Event id="${g.ordinal}" presentationTime="0" duration="${Math.round(g.airing.item.durationSec * 1000)}">${escapeXml(g.airing.item.title)}</Event></EventStream>` +
        `<AdaptationSet id="0" contentType="video" mimeType="video/mp4" segmentAlignment="true" startWithSAP="1" frameRate="24" maxWidth="1280" maxHeight="720" par="16:9">${rep("v720", g)}</AdaptationSet>` +
        `<AdaptationSet id="1" contentType="audio" mimeType="audio/mp4" segmentAlignment="true" startWithSAP="1" lang="und">${rep("audio", audio)}</AdaptationSet>` +
        `</Period>`,
    );
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-live:2011" type="dynamic"` +
    ` availabilityStartTime="${iso(channel.epochMs)}" publishTime="${iso(nowMs)}" minimumUpdatePeriod="PT${SEGMENT_SEC}S"` +
    ` timeShiftBufferDepth="${dur(dvrSec)}" suggestedPresentationDelay="${dur(PRESENTATION_DELAY_SEC)}" minBufferTime="PT2S" maxSegmentDuration="PT5S">\n` +
    periods.join("\n") +
    `\n<UTCTiming schemeIdUri="urn:mpeg:dash:utc:direct:2014" value="${iso(nowMs)}"/>\n</MPD>\n`
  );
}

const escapeXml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
