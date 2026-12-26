/**
 * Creator Studio's model: what the creator adds to a video, and the arithmetic that turns it into an
 * output timeline. Pure and shared by the preview (main thread), the exporter (worker) and the tests, so
 * what you preview is what you get. Everything is anchored in *source* time (seconds of the original
 * video); breaks push the rest of the video later in the output.
 *
 * @typedef {{ id: string, at: number, kind: "card"|"clip", durationSec: number, sponsored: boolean, fileId?: string,
 *   template?: "bars"|"poster"|"split", tint?: string, headline?: string, line?: string, cta?: string, imageId?: string }} Break
 * @typedef {{ id: string, type: "lower"|"cta"|"qr"|"product", at: number, durationSec: number, title: string,
 *   text: string, url?: string, imageId?: string }} Overlay
 * @typedef {{ start: number, end: number, text: string }} Cue
 * @typedef {{ kind: "source"|"break"|"end", start: number, durationSec: number, from?: number, item?: Break }} Piece
 */

/** Everything exports at 720p: small files, and what social apps re-encode to anyway on phones. */
export const PRESETS = {
  "16:9": { width: 1280, height: 720, label: "Wide", hint: "YouTube, TV" },
  "9:16": { width: 720, height: 1280, label: "Tall", hint: "Reels, Shorts, Status" },
  "1:1": { width: 720, height: 720, label: "Square", hint: "Feed posts" },
};
export const TINT_HEX = { yellow: "#d8c04a", cyan: "#45b5c4", green: "#5fae63", magenta: "#b9508a", red: "#d2553c", blue: "#4f6bd6" };
export const END_CARD_SEC = 2;
export const MIN_GAP_SEC = 0.25;
export const SAMPLE_RATE = 48000;

export const DEFAULT_BRAND = { name: "", handle: "", cta: "Follow for more", tint: "cyan", font: "display", logo: null };

const round = (x) => Math.round(x * 1000) / 1000;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Lays the source and its breaks end to end, then the closing card. */
export function buildTimeline(breaks, durationSec, { endCard = true } = {}) {
  /** @type {Piece[]} */
  const pieces = [];
  let out = 0;
  let from = 0;
  const push = (p) => {
    if (p.durationSec <= 0.0005) return;
    pieces.push({ ...p, start: round(out), durationSec: round(p.durationSec) });
    out = round(out + p.durationSec);
  };
  const sorted = [...breaks].map((b, i) => ({ b, i, at: clamp(b.at, 0, durationSec) })).sort((x, y) => x.at - y.at || x.i - y.i);
  for (const { b, at } of sorted) {
    push({ kind: "source", from: round(from), durationSec: at - from });
    from = Math.max(from, at);
    push({ kind: "break", item: b, durationSec: b.durationSec });
  }
  push({ kind: "source", from: round(from), durationSec: durationSec - from });
  if (endCard) push({ kind: "end", durationSec: END_CARD_SEC });
  return { pieces, durationSec: out };
}

/** What's on screen at output time `t`. `sourceSec` is null during breaks and the closing card. */
export function locate(timeline, t) {
  const { pieces } = timeline;
  if (!pieces.length) return null;
  let lo = 0;
  let hi = pieces.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pieces[mid].start <= t + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  const piece = pieces[lo];
  const into = clamp(t - piece.start, 0, piece.durationSec);
  return { index: lo, piece, into, sourceSec: piece.kind === "source" ? piece.from + into : null };
}

/** Output time at which source second `s` plays (after any break inserted exactly there). */
export function outputTimeOf(timeline, s) {
  let best = 0;
  for (const p of timeline.pieces) if (p.kind === "source" && s >= p.from - 1e-6) best = p.start + Math.min(s - p.from, p.durationSec);
  return best;
}

export const overlaysAt = (overlays, s) => (s == null ? [] : overlays.filter((o) => s >= o.at && s < o.at + o.durationSec));
export const cueAt = (cues, s) => (s == null ? null : (cues.find((c) => s >= c.start && s < c.end) ?? null));

// --- Analysis ---------------------------------------------------------------------------------------

/** Scene cuts from frame-to-frame differences (0–1): a cut stands out from its own neighbourhood. */
export function findCuts(diffs, times, { window = 12, minGapSec = 1 } = {}) {
  const cuts = [];
  for (let i = 1; i < diffs.length; i++) {
    const near = [];
    for (let j = Math.max(1, i - window); j <= Math.min(diffs.length - 1, i + window); j++) if (j !== i) near.push(diffs[j]);
    const mean = near.reduce((a, b) => a + b, 0) / (near.length || 1);
    const sd = Math.sqrt(near.reduce((a, b) => a + (b - mean) ** 2, 0) / (near.length || 1));
    if (diffs[i] > 0.09 && diffs[i] > mean + 2.5 * sd && times[i] - (cuts.at(-1) ?? -Infinity) >= minGapSec) cuts.push(times[i]);
  }
  return cuts;
}

/** Quiet stretches from loudness levels taken every `stepSec`. The threshold adapts to the video. */
export function findSilences(levels, stepSec, { minSec = 0.3 } = {}) {
  if (!levels.length) return [];
  const sorted = Float32Array.from(levels).sort();
  const loud = sorted[Math.floor(sorted.length * 0.9)];
  const threshold = Math.max(0.004, loud * 0.12);
  const out = [];
  let from = null;
  for (let i = 0; i <= levels.length; i++) {
    const quiet = i < levels.length && levels[i] < threshold;
    if (quiet && from == null) from = i;
    if (!quiet && from != null) {
      if ((i - from) * stepSec >= minSec) out.push({ from: round(from * stepSec), to: round(i * stepSec) });
      from = null;
    }
  }
  return out;
}

/**
 * Natural places for a break: a scene cut during a pause is best, then a pause, then a cut. Slots keep
 * away from the first and last moments and from each other, and prefer an even spread.
 * @returns {{ at: number, why: string }[]}
 */
export function suggestSlots({ durationSec, cuts = [], silences = [], count }) {
  const margin = Math.min(15, Math.max(3, durationSec * 0.12));
  if (durationSec < margin * 2 + 1) return [];
  const n = count ?? clamp(Math.round(durationSec / 150), 1, 5);
  const inside = (t) => t >= margin && t <= durationSec - margin;
  const candidates = [];
  for (const c of cuts) {
    const s = silences.find((x) => c >= x.from - 0.35 && c <= x.to + 0.35);
    candidates.push({ at: c, score: s ? 3 + Math.min(1, s.to - s.from) : 1.4, why: s ? "a scene change in a pause" : "a scene change" });
  }
  for (const s of silences) candidates.push({ at: round((s.from + s.to) / 2), score: 1.8 + Math.min(1, s.to - s.from), why: "a pause" });
  const usable = candidates.filter((c) => inside(c.at));
  const gap = Math.max(4, (durationSec / (n + 1)) * 0.5);
  const picked = [];
  for (let k = 1; k <= n; k++) {
    const ideal = (durationSec * k) / (n + 1);
    const best = usable
      .filter((c) => picked.every((p) => Math.abs(p.at - c.at) >= gap))
      .map((c) => ({ c, v: c.score - (Math.abs(c.at - ideal) / durationSec) * 5 }))
      .sort((a, b) => b.v - a.v)[0];
    if (best) picked.push({ at: round(best.c.at), why: best.c.why });
    else if (!usable.length) picked.push({ at: round(ideal), why: "an even split" });
  }
  return picked.sort((a, b) => a.at - b.at);
}

/** Where the action is, per scene, for cropping wide video to tall: centre of movement, 0 (left)–1 (right). */
export function focusPath(samples, cuts) {
  const edges = [0, ...cuts, Infinity];
  const out = [];
  for (let i = 0; i < edges.length - 1; i++) {
    let sum = 0;
    let weight = 0;
    for (const s of samples) {
      if (s.t < edges[i] || s.t >= edges[i + 1]) continue;
      sum += s.x * s.w;
      weight += s.w;
    }
    out.push({ from: edges[i], x: weight > 0 ? round(clamp(sum / weight, 0.15, 0.85)) : 0.5 });
  }
  return out;
}
export const focusAt = (path, s) => (path?.findLast((p) => p.from <= (s ?? 0)) ?? { x: 0.5 }).x;

// --- Captions ----------------------------------------------------------------------------------------

/** Splits speech into windows Whisper can take (≤ maxSec), cutting at the quietest moment near the end. */
export function speechWindows(mono, rate = 16000, { maxSec = 26, searchSec = 7 } = {}) {
  const out = [];
  const max = maxSec * rate;
  const frame = Math.round(rate * 0.05);
  let from = 0;
  while (from < mono.length) {
    let to = Math.min(mono.length, from + max);
    if (to < mono.length) {
      let quietest = Infinity;
      for (let i = to - searchSec * rate; i + frame <= from + max; i += frame) {
        let sum = 0;
        for (let j = i; j < i + frame; j++) sum += mono[j] * mono[j];
        if (sum < quietest) [quietest, to] = [sum, i + (frame >> 1)];
      }
    }
    out.push({ from, to });
    from = to;
  }
  return out;
}

/** Breaks a long cue into readable captions (~2 short lines), sharing its time out by length. */
export function splitCue(cue, maxChars = 64) {
  const words = cue.text.trim().split(/\s+/);
  const parts = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    // Prefer to end on punctuation once a caption is a decent length.
    if (line && (next.length > maxChars || (line.length > maxChars * 0.55 && /[.!?…।,;:]$/.test(line)))) {
      parts.push(line);
      line = w;
    } else line = next;
  }
  // A word or two left over reads better on the end of the caption before it.
  if (line && parts.length && line.length < 14) parts[parts.length - 1] += ` ${line}`;
  else if (line) parts.push(line);
  const chars = parts.reduce((n, p) => n + p.length, 0) || 1;
  let at = cue.start;
  return parts.map((text) => {
    const len = ((cue.end - cue.start) * text.length) / chars;
    const c = { start: round(at), end: round(at + len), text };
    at += len;
    return c;
  });
}

export function toVtt(cues) {
  const ts = (s) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23);
  return `WEBVTT\n\n${cues.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text.replace(/-->/g, "→")}\n`).join("\n")}`;
}

// --- Audio -------------------------------------------------------------------------------------------

const FADE_SEC = 0.02;
const DUCK = 0.2;
const DUCK_RAMP = 0.15;

/** The original sound's level at `s`: ducked under any dub line, with short ramps. */
export function duckGain(dubs, s) {
  let g = 1;
  for (const d of dubs) {
    const before = d.start - s;
    const after = s - d.end;
    const away = Math.max(before, after);
    if (away <= 0) return DUCK;
    if (away < DUCK_RAMP) g = Math.min(g, DUCK + (1 - DUCK) * (away / DUCK_RAMP));
  }
  return g;
}

/** Fades a piece's edges so cuts never click. */
export const edgeGain = (into, durationSec) => clamp(Math.min(into, durationSec - into) / FADE_SEC, 0, 1);

/**
 * Adds a mono/stereo clip into planar stereo output, resampling as it goes.
 * @param {Float32Array[]} out planar output starting at `outStart` seconds
 * @param {{ start: number, rate: number, channels: Float32Array[] }} clip in the same timebase
 */
export function mixClip(out, outStart, clip, gainAt = () => 1) {
  const n = out[0].length;
  const len = clip.channels[0].length;
  const first = Math.max(0, Math.ceil((clip.start - outStart) * SAMPLE_RATE - 1e-6));
  const last = Math.min(n, Math.ceil((clip.start + len / clip.rate - outStart) * SAMPLE_RATE - 1e-6));
  const step = clip.rate / SAMPLE_RATE;
  let gain = 1;
  for (let i = first; i < last; i++) {
    const pos = (outStart + i / SAMPLE_RATE - clip.start) * clip.rate;
    const a = Math.min(len - 1, Math.max(0, Math.floor(pos + 1e-6)));
    const b = Math.min(len - 1, a + 1);
    const f = step === 1 ? 0 : clamp(pos - a, 0, 1);
    if ((i - first) % 64 === 0) gain = gainAt(outStart + i / SAMPLE_RATE);
    for (let c = 0; c < 2; c++) {
      const ch = clip.channels[Math.min(c, clip.channels.length - 1)];
      out[c][i] += (ch[a] * (1 - f) + ch[b] * f) * gain;
    }
  }
}

/** A soft two-chord bed under ad cards, so a break isn't dead air. */
export function cardBed(t, durationSec) {
  const root = t < durationSec / 2 ? 196 : 220;
  const pulse = 0.75 + 0.25 * Math.sin(2 * Math.PI * 1.5 * t);
  const env = clamp(Math.min(t / 0.4, (durationSec - t) / 0.8), 0, 1);
  let v = 0;
  for (const m of [1, 1.25, 1.5, 2]) v += Math.sin(2 * Math.PI * root * m * t);
  return v * 0.035 * pulse * env;
}

export const limit = (x) => (x > 0.98 ? 0.98 : x < -0.98 ? -0.98 : x);

// --- Sharing -----------------------------------------------------------------------------------------

export const isSponsored = (project) => project.breaks.some((b) => b.sponsored) || project.overlays.some((o) => o.sponsored);

/** A post caption to copy: title, call to action, disclosure when something is sponsored. */
export function postCaption({ title, brand, sponsored, language }) {
  const tag = (s) => `#${s.replace(/[^\p{L}\p{N}]/gu, "")}`;
  const lines = [title];
  if (brand.cta) lines.push([brand.cta, brand.handle].filter(Boolean).join(" "));
  if (sponsored) lines.push("Includes a paid promotion.");
  const tags = [sponsored && "#ad", brand.name && tag(brand.name), language && language !== "English" && tag(`${language}Subtitles`), "#MadeWithMyFAST"].filter(Boolean);
  return `${lines.join("\n")}\n\n${tags.join(" ")}`;
}
