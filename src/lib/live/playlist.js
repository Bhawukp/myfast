/**
 * Live manifest stitching: turns a channel's looping schedule of packaged house-format media into a true
 * live stream (HLS media playlists + a multi-period dynamic DASH MPD). Pure functions of (channel, media
 * index, time), so every request, server and region produces the same playlist for the same moment,
 * and the code runs unchanged in a route handler or a Worker.
 *
 * Each programme slot airs as *pieces* (lib/live/pieces.js): ad spots, the channel ident, programme
 * parts and break bumpers. Every piece is its own discontinuity; ad breaks carry SCTE-35 cues.
 *
 * Numbering is absolute from the channel epoch, which keeps it stable across requests:
 *  - media sequence of a segment = cycle × segmentsPerLoop + segments before its piece + its index in the piece
 *  - discontinuity sequence: every piece with ordinal ≥ 1 (ordinal = cycle × piecesPerLoop + pieces
 *    before it) starts with one EXT-X-DISCONTINUITY.
 * All maths is UTC milliseconds: no time zones, no DST.
 *
 * @typedef {{ kind: "video"|"audio", timescale: number, bandwidth: number, codecs: string,
 *   segments: [number, number][], width?: number, height?: number, channels?: number }} IndexTrack
 * @typedef {{ durationSec: number, tracks: Record<string, IndexTrack> }} IndexTitle
 * @typedef {{ id: string, epochMs: number, items: { key: string, titleId: string, durationSec: number, title: string,
 *   pieces: import("./pieces.js").Piece[] }[] }} LiveSource
 */
import { airingsBetween } from "../schedule.js";
import { SEGMENT_SEC } from "./pieces.js";
import { spliceInsert, toBase64, toHex } from "./scte35.js";

export { SEGMENT_SEC };
export const TRACKS = ["v720", "audio"];
export const DVR_SEC = 30 * 60;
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

/** The [from, to) segment range of a piece in one track. */
const rangeOf = (piece, all) => [piece.seg[0], piece.seg[1] ?? all.length];

/** Per loop: piece ordinals and, per track, where each piece's segments begin. */
function planFor(channel, titles) {
  let plan = plans.get(channel);
  if (plan) return plan;
  const pieceOffsets = [];
  let pieces = 0;
  for (const item of channel.items) {
    pieceOffsets.push(pieces);
    pieces += item.pieces.length;
  }
  plan = { pieceOffsets, piecesPerLoop: pieces };
  for (const name of TRACKS) {
    const offsets = [];
    let total = 0;
    for (const item of channel.items) {
      offsets.push(
        item.pieces.map((piece) => {
          const at = total;
          const [from, to] = rangeOf(piece, segmentsOf(trackOf(titles, piece.mediaId, name)));
          total += to - from;
          return at;
        }),
      );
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

const mediaIds = (channel) => [...new Set(channel.items.flatMap((it) => it.pieces.map((p) => p.mediaId)))];

/** Can this channel be stitched? Every piece must be packaged with all house tracks. */
export function isStitchable(channel, titles) {
  return (
    channel.items.length > 0 &&
    channel.items.every((it) => Array.isArray(it.pieces) && it.pieces.length > 0) &&
    mediaIds(channel).every((id) => TRACKS.every((name) => titles[id]?.tracks?.[name]))
  );
}

const iso = (ms) => new Date(ms).toISOString();
const urlFor = (baseUrl, titleId, path) => `${baseUrl.replace(/\/$/, "")}/${titleId}/${path}`;

/**
 * Every segment of `name` inside the DVR window that has fully elapsed by `nowMs`, grouped by piece.
 * @returns {{ airing: object, piece: object, pieceIndex: number, ordinal: number, startMs: number, mediaId: string,
 *   track: IndexTrack, first: number, startsHere: boolean, seq: number, segs: {t:number,d:number,i:number,startMs:number}[] }[]}
 */
export function windowSegments(channel, titles, name, nowMs, dvrSec = DVR_SEC) {
  const windowStart = Math.max(nowMs - dvrSec * 1000, channel.epochMs);
  const plan = planFor(channel, titles);
  const out = [];
  for (const airing of airingsBetween(channel, windowStart, nowMs)) {
    airing.item.pieces.forEach((piece, pieceIndex) => {
      const startMs = airing.startMs + piece.startSec * 1000;
      if (startMs >= nowMs || startMs + piece.durationSec * 1000 <= windowStart) return;
      const track = trackOf(titles, piece.mediaId, name);
      const all = segmentsOf(track);
      const [from, to] = rangeOf(piece, all);
      const base = all[from].t;
      const segs = [];
      for (let i = from; i < to; i++) {
        const segStart = startMs + ((all[i].t - base) / track.timescale) * 1000;
        if (segStart + (all[i].d / track.timescale) * 1000 > nowMs) break;
        if (segStart >= windowStart) segs.push({ ...all[i], i, startMs: segStart });
      }
      if (!segs.length) return;
      const ordinal = airing.cycle * plan.piecesPerLoop + plan.pieceOffsets[airing.index] + pieceIndex;
      const seq = airing.cycle * plan[name].perLoop + plan[name].offsets[airing.index][pieceIndex] + (segs[0].i - from);
      out.push({ airing, piece, pieceIndex, ordinal, startMs, mediaId: piece.mediaId, track, base, last: to - 1, first: segs[0].i, startsHere: segs[0].i === from, seq, segs });
    });
  }
  return out;
}

/**
 * A segment's EXTINF. Players lay live HLS out by adding up EXTINFs, not by each discontinuity's
 * PROGRAM-DATE-TIME, so every piece's durations must add up to exactly its slot. AAC audio never does
 * (1024-sample frames: a 15 s spot carries 15.019 s of audio), and the error would pile up spot after
 * spot until audio and video drift apart and playback stalls. The last segment of each piece therefore
 * absorbs the difference: the extra milliseconds of audio are overwritten by the next piece.
 */
function extinf(g, s) {
  const d = s.d / g.track.timescale;
  if (s.i !== g.last) return d;
  const fit = g.piece.durationSec - (s.t - g.base) / g.track.timescale;
  return fit > 0 ? fit : d;
}

/** The SCTE-35 splice_insert that opens the ad break starting at this piece. */
const cueOut = (g) => spliceInsert({ eventId: g.ordinal, out: true, durationSec: g.piece.ad.podSec, availNum: g.piece.ad.breakIndex + 1 });
const cueIn = (g) => spliceInsert({ eventId: g.ordinal, out: false });

/** HLS multivariant playlist: the 720p variant with its audio rendition group. `suffix` picks a playlist flavour. */
export function hlsMaster(channel, titles, { suffix = "" } = {}) {
  const peak = (name) => Math.max(...mediaIds(channel).map((id) => trackOf(titles, id, name).bandwidth));
  const sample = (name) => trackOf(titles, channel.items[0].titleId, name);
  const audio = sample("audio");
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Original",DEFAULT=YES,AUTOSELECT=YES,CHANNELS="${audio.channels ?? 2}",URI="audio${suffix}.m3u8"`,
  ];
  for (const name of ["v720"]) {
    const v = sample(name);
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${peak(name) + peak("audio")},CODECS="${v.codecs},${audio.codecs}",RESOLUTION=${v.width}x${v.height},FRAME-RATE=24.000,AUDIO="audio"`,
      `${name}${suffix}.m3u8`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/**
 * HLS media playlist for one track: sliding DVR window, discontinuity per piece, absolute URLs.
 * Ad breaks are marked three ways so any player or ad server can find them: SCTE-35 in an
 * EXT-X-DATERANGE (SCTE35-OUT), the de-facto EXT-X-CUE-OUT/CUE-IN pair, and one DATERANGE per spot
 * (CLASS "com.myfast.ad") for beaconing. With `assetListUrl`, each break is also announced as an HLS
 * Interstitial whose asset list holds the same spots: players that support interstitials play them as
 * separate assets and resume after the break; others simply play the stitched spots.
 */
export function hlsMedia(channel, titles, name, { nowMs, baseUrl, dvrSec = DVR_SEC, assetListUrl = null }) {
  const groups = windowSegments(channel, titles, name, nowMs, dvrSec);
  let target = SEGMENT_SEC;
  for (const id of mediaIds(channel)) {
    const track = trackOf(titles, id, name);
    for (const [d] of track.segments) target = Math.max(target, Math.round(d / track.timescale));
  }

  const head = groups[0];
  // Tags still in the playlist are not counted; a piece's tag is listed only if its first segment is.
  const discontinuitySequence = head ? (head.startsHere ? Math.max(0, head.ordinal - 1) : head.ordinal) : 0;

  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    `#EXT-X-TARGETDURATION:${target}`,
    `#EXT-X-MEDIA-SEQUENCE:${head ? head.seq : 0}`,
    `#EXT-X-DISCONTINUITY-SEQUENCE:${discontinuitySequence}`,
  ];
  groups.forEach((g, gi) => {
    const { airing, piece, segs, track, mediaId } = g;
    const pieces = airing.item.pieces;
    if (g.startsHere && g.ordinal > 0) lines.push("#EXT-X-DISCONTINUITY");
    if (g.startsHere || gi === 0) {
      lines.push(`#EXT-X-MAP:URI="${urlFor(baseUrl, mediaId, `${name}/init.mp4`)}"`);
      if (gi === 0 || g.pieceIndex === 0) {
        lines.push(
          `#EXT-X-DATERANGE:ID="${channel.id}-p${airing.cycle}-${airing.index}",CLASS="com.myfast.programme",START-DATE="${iso(airing.startMs)}",DURATION=${airing.item.durationSec.toFixed(3)},X-TITLE="${quote(airing.item.title)}",X-TITLE-ID="${airing.item.titleId}"`,
        );
      }
      const prev = pieces[g.pieceIndex - 1];
      if (g.startsHere && piece.kind !== "ad" && prev?.kind === "ad") {
        // Close the break: same ID and START-DATE as its opening cue, plus the SCTE-35 return.
        let first = g.pieceIndex - 1;
        while (first > 0 && pieces[first - 1].kind === "ad") first--;
        const out = { ...g, ordinal: g.ordinal - (g.pieceIndex - first) };
        const podStart = airing.startMs + pieces[first].startSec * 1000;
        lines.push("#EXT-X-CUE-IN");
        lines.push(
          `#EXT-X-DATERANGE:ID="${channel.id}-brk-${out.ordinal}",START-DATE="${iso(podStart)}",DURATION=${pieces[first].ad.podSec.toFixed(3)},SCTE35-IN=${toHex(cueIn(out))}`,
        );
      }
      if (piece.kind === "ad") {
        const { ad } = piece;
        if (g.startsHere && ad.index === 1) {
          lines.push(`#EXT-X-CUE-OUT:DURATION=${ad.podSec.toFixed(3)}`);
          lines.push(
            `#EXT-X-DATERANGE:ID="${channel.id}-brk-${g.ordinal}",START-DATE="${iso(g.startMs)}",PLANNED-DURATION=${ad.podSec.toFixed(3)},SCTE35-OUT=${toHex(cueOut(g))}`,
          );
          if (assetListUrl) {
            lines.push(
              `#EXT-X-DATERANGE:ID="${channel.id}-int-${g.ordinal}",CLASS="com.apple.hls.interstitial",START-DATE="${iso(g.startMs)}",DURATION=${ad.podSec.toFixed(3)},X-ASSET-LIST="${assetListUrl(g.ordinal)}",X-RESUME-OFFSET=${ad.podSec.toFixed(3)},X-RESTRICT="SKIP,JUMP"`,
            );
          }
        }
        lines.push(
          `#EXT-X-DATERANGE:ID="${channel.id}-ad-${g.ordinal}",CLASS="com.myfast.ad",START-DATE="${iso(g.startMs)}",DURATION=${piece.durationSec.toFixed(3)},X-AD-ID="${ad.id}",X-AD-INDEX=${ad.index},X-AD-COUNT=${ad.count}`,
        );
      }
    }
    segs.forEach((s, si) => {
      if (si === 0) lines.push(`#EXT-X-PROGRAM-DATE-TIME:${iso(s.startMs)}`);
      lines.push(`#EXTINF:${extinf(g, s).toFixed(5)},`, urlFor(baseUrl, mediaId, `${name}/${s.i + 1}.m4s`));
    });
  });
  return `${lines.join("\n")}\n`;
}

/**
 * The spots of the ad break that opens at piece `ordinal`, as an HLS Interstitials asset list
 * ({ ASSETS: [{ URI, DURATION }] }), or null if no break starts there.
 */
export function podAssetList(channel, ordinal, mediaBaseUrl) {
  const plan = plans.get(channel) ?? null;
  const perLoop = plan?.piecesPerLoop ?? channel.items.reduce((n, it) => n + it.pieces.length, 0);
  if (!Number.isInteger(ordinal) || ordinal < 0 || perLoop <= 0) return null;
  let rest = ordinal % perLoop;
  for (const item of channel.items) {
    if (rest < item.pieces.length) {
      const pieces = item.pieces;
      if (pieces[rest].kind !== "ad" || pieces[rest].ad.index !== 1) return null;
      const assets = [];
      for (let i = rest; i < pieces.length && pieces[i].kind === "ad"; i++) {
        assets.push({ URI: urlFor(mediaBaseUrl, pieces[i].mediaId, "master.m3u8"), DURATION: pieces[i].durationSec });
      }
      return { ASSETS: assets };
    }
    rest -= item.pieces.length;
  }
  return null;
}

const quote = (s) => String(s).replace(/["\r\n]/g, "'");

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

/** Dynamic multi-period DASH MPD: one Period per piece in the DVR window, absolute BaseURL, SCTE-35 at breaks. */
export function dashManifest(channel, titles, { nowMs, baseUrl, dvrSec = DVR_SEC }) {
  const byTrack = Object.fromEntries(TRACKS.map((name) => [name, windowSegments(channel, titles, name, nowMs, dvrSec)]));
  const periods = [];
  for (const g of byTrack.v720) {
    const audio = byTrack.audio.find((x) => x.ordinal === g.ordinal);
    if (!audio) continue;
    const rep = (name, x) => {
      const t = x.track;
      const attrs =
        t.kind === "video"
          ? `id="${name}" codecs="${t.codecs}" bandwidth="${t.bandwidth}" width="${t.width}" height="${t.height}" sar="1:1"`
          : `id="${name}" codecs="${t.codecs}" bandwidth="${t.bandwidth}" audioSamplingRate="${t.timescale}"`;
      const channels =
        t.kind === "audio" ? `<AudioChannelConfiguration schemeIdUri="urn:mpeg:dash:23003:3:audio_channel_configuration:2011" value="${t.channels ?? 2}"/>` : "";
      // A programme part that starts mid-film: its period begins at that segment's media time.
      const pto = segmentsOf(t)[x.piece.seg[0]].t;
      return `<Representation ${attrs}>${channels}<SegmentTemplate timescale="${t.timescale}" presentationTimeOffset="${pto}" startNumber="${x.first + 1}" initialization="${name}/init.mp4" media="${name}/$Number$.m4s"><SegmentTimeline>${timelineXml(x.segs)}</SegmentTimeline></SegmentTemplate></Representation>`;
    };
    const { piece, airing } = g;
    let events = "";
    if (piece.kind === "programme") {
      events = `<EventStream schemeIdUri="urn:myfast:programme" timescale="1000"><Event id="${g.ordinal}" presentationTime="0" duration="${Math.round(piece.durationSec * 1000)}">${escapeXml(airing.item.title)}</Event></EventStream>`;
    } else if (piece.kind === "ad") {
      const { ad } = piece;
      if (ad.index === 1) {
        events += `<EventStream schemeIdUri="urn:scte:scte35:2014:xml+bin" timescale="90000"><Event id="${g.ordinal}" presentationTime="0" duration="${Math.round(ad.podSec * 90000)}"><Signal xmlns="http://www.scte.org/schemas/35/2016"><Binary>${toBase64(cueOut(g))}</Binary></Signal></Event></EventStream>`;
      }
      events += `<EventStream schemeIdUri="urn:myfast:ad" timescale="1000"><Event id="${g.ordinal}" presentationTime="0" duration="${Math.round(piece.durationSec * 1000)}">${escapeXml(`${ad.id} ${ad.index}/${ad.count}`)}</Event></EventStream>`;
    }
    periods.push(
      `<Period id="${g.ordinal}" start="${dur((g.startMs - channel.epochMs) / 1000)}">` +
        `<BaseURL>${urlFor(baseUrl, g.mediaId, "")}</BaseURL>` +
        events +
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
