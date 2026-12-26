/**
 * Creator Studio's media worker. Everything heavy happens here, on the creator's device: reading the file,
 * finding scene cuts and pauses, and the export (decode → draw → encode → MP4) with WebCodecs through
 * Mediabunny. Finished files stream to the browser's private disk (OPFS), so long videos don't fill RAM.
 *
 * in:  open{file} · speech{} · export{project, timeline, files, dubs, focus, fontUrl} · cancel{}
 * out: opened · thumb · analysed · speech · progress · exported · cancelled · error   (each echoes `job`)
 */
import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, canEncodeAudio, CanvasSink, CanvasSource,
  getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, StreamTarget,
} from "mediabunny";
import { toMono16k } from "../livedub/core.js";
import { cardBed, duckGain, edgeGain, findCuts, findSilences, focusPath, limit, locate, mixClip, PRESETS, SAMPLE_RATE } from "./project.js";
import { drawFrame, loadCanvasFont } from "./render.js";

let source = null; // { input, video, audio, durationSec }
let exportJob = 0;

const open = async (blob) => {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();
  const durationSec = await input.computeDuration();
  return { input, video, audio: audio && (await audio.canDecode()) ? audio : null, durationSec };
};

async function onOpen({ job, file }) {
  let s;
  try {
    s = await open(file);
  } catch {
    throw new Error("This file isn't a video this browser can read. MP4, MOV, WebM and MKV work best.");
  }
  if (!s.video) throw new Error("There's no picture in this file.");
  if (!(await s.video.canDecode())) throw new Error(`This browser can't decode this video's format (${s.video.codec ?? "unknown"}). Try an H.264 MP4.`);
  source?.input.dispose();
  source = s;
  const stats = await s.video.computePacketStats(120);
  s.fps = Math.min(30, Math.max(12, Math.round(stats.averagePacketRate || 30)));
  postMessage({ type: "opened", job, durationSec: s.durationSec, width: s.video.displayWidth, height: s.video.displayHeight, fps: s.fps, hasAudio: !!s.audio });
  await analyse(job, s);
}

const THUMBS = 20;
const GRID_W = 48;
const GRID_H = 27;

async function analyse(job, s) {
  // Loudness every 50 ms, plus a waveform.
  const step = 0.05;
  const levels = new Float32Array(Math.ceil(s.durationSec / step));
  if (s.audio) {
    const sums = new Float64Array(levels.length);
    const counts = new Uint32Array(levels.length);
    for await (const sample of new AudioSampleSink(s.audio).samples()) {
      const [ch] = planes(sample, 1);
      for (let i = 0; i < ch.length; i += 4) {
        const k = Math.floor((sample.timestamp + i / sample.sampleRate) / step);
        if (k < 0 || k >= levels.length) continue;
        sums[k] += ch[i] * ch[i];
        counts[k]++;
      }
      sample.close();
      if (source !== s) return;
    }
    for (let i = 0; i < levels.length; i++) levels[i] = counts[i] ? Math.sqrt(sums[i] / counts[i]) : 0;
  }
  // Up to 480 small frames: thumbnails, scene cuts and where the movement is.
  const every = Math.max(0.25, s.durationSec / 480);
  const times = [];
  for (let t = 0; t < s.durationSec; t += every) times.push(t);
  const grid = new OffscreenCanvas(GRID_W, GRID_H);
  const g = grid.getContext("2d", { willReadFrequently: true });
  const sink = new CanvasSink(s.video, { width: 160, poolSize: 2 });
  const diffs = [];
  const seen = [];
  const motion = [];
  let prev = null;
  let i = -1;
  let nextThumb = 0;
  for await (const w of sink.canvasesAtTimestamps(times)) {
    i++;
    if (source !== s) return;
    if (!w) continue;
    g.drawImage(w.canvas, 0, 0, GRID_W, GRID_H);
    const px = g.getImageData(0, 0, GRID_W, GRID_H).data;
    const luma = new Float32Array(GRID_W * GRID_H);
    for (let k = 0; k < luma.length; k++) luma[k] = (0.299 * px[k * 4] + 0.587 * px[k * 4 + 1] + 0.114 * px[k * 4 + 2]) / 255;
    let diff = 0;
    let mx = 0;
    if (prev) {
      for (let k = 0; k < luma.length; k++) {
        const d = Math.abs(luma[k] - prev[k]);
        diff += d;
        mx += d * ((k % GRID_W) + 0.5);
      }
      if (diff > 0) motion.push({ t: times[i], x: mx / diff / GRID_W, w: diff / luma.length });
      diff /= luma.length;
    }
    prev = luma;
    diffs.push(diff);
    seen.push(times[i]);
    if (times[i] >= (nextThumb * s.durationSec) / THUMBS) {
      postMessage({ type: "thumb", job, index: nextThumb, bitmap: await createImageBitmap(w.canvas), done: (i + 1) / times.length }, []);
      nextThumb = Math.floor((times[i] * THUMBS) / s.durationSec) + 1;
    }
  }
  const cuts = findCuts(diffs, seen);
  // A cut's own frame-to-frame jump says nothing about where the action is.
  const focus = focusPath(motion.filter((m) => !cuts.includes(m.t)), cuts);
  const peaks = new Float32Array(400);
  let top = 0;
  for (let k = 0; k < levels.length; k++) {
    const b = Math.min(399, Math.floor((k / levels.length) * 400));
    peaks[b] = Math.max(peaks[b], levels[k]);
    top = Math.max(top, levels[k]);
  }
  if (top) for (let k = 0; k < 400; k++) peaks[k] /= top;
  postMessage({ type: "analysed", job, cuts, silences: s.audio ? findSilences(levels, step) : [], focus, peaks });
}

function planes(sample, max = 2) {
  const out = [];
  for (let c = 0; c < Math.min(max, sample.numberOfChannels); c++) {
    const p = new Float32Array(sample.numberOfFrames);
    sample.copyTo(p, { planeIndex: c, format: "f32-planar" });
    out.push(p);
  }
  return out;
}

/** The whole soundtrack as 16 kHz mono, for speech recognition. */
async function onSpeech({ job }) {
  if (!source?.audio) throw new Error("This video has no sound to caption.");
  const mono = new Float32Array(Math.ceil(source.durationSec * 16000));
  for await (const sample of new AudioSampleSink(source.audio).samples()) {
    const part = toMono16k(planes(sample), sample.sampleRate);
    const at = Math.round(sample.timestamp * 16000);
    if (at >= 0 && at < mono.length) mono.set(part.subarray(0, mono.length - at), at);
    sample.close();
  }
  postMessage({ type: "speech", job, mono }, [mono.buffer]);
}

/** Reads a track's sound forward in time, a chunk at a time, keeping only what the next chunk needs. */
class SoundReader {
  constructor(track, fromSec, toSec) {
    this.iterator = new AudioSampleSink(track).samples(fromSec, toSec);
    this.held = [];
    this.ended = false;
  }
  /** Mixes [fromSec, fromSec + n samples) into `out`; `gainAt` takes seconds of this track. */
  async mix(out, fromSec, gainAt) {
    const toSec = fromSec + out[0].length / SAMPLE_RATE;
    while (!this.ended && (this.held.at(-1)?.end ?? -Infinity) < toSec) {
      const { value: s, done } = await this.iterator.next();
      if (done) this.ended = true;
      else {
        this.held.push({ start: s.timestamp, end: s.timestamp + s.numberOfFrames / s.sampleRate, rate: s.sampleRate, channels: planes(s) });
        s.close();
      }
    }
    for (const clip of this.held) if (clip.end > fromSec && clip.start < toSec) mixClip(out, fromSec, clip, gainAt);
    this.held = this.held.filter((c) => c.end > toSec);
  }
  close() {
    this.iterator.return?.();
  }
}

/** The output's sound, produced in order, one second at a time. */
async function* soundtrack({ timeline, clips, dubs }) {
  const total = Math.round(timeline.durationSec * SAMPLE_RATE);
  let done = 0;
  for (const piece of timeline.pieces) {
    const clip = piece.kind === "break" && piece.item.kind === "clip" ? clips.get(piece.item.fileId) : null;
    const from = piece.kind === "source" ? piece.from : 0;
    const track = piece.kind === "source" ? source.audio : clip?.audio;
    const reader = track ? new SoundReader(track, from, from + piece.durationSec + 0.1) : null;
    const end = Math.min(total, Math.round((piece.start + piece.durationSec) * SAMPLE_RATE));
    for (let at = done; at < end; at += SAMPLE_RATE) {
      const n = Math.min(SAMPLE_RATE, end - at);
      const out = [new Float32Array(n), new Float32Array(n)];
      const into = at / SAMPLE_RATE - piece.start;
      const isSource = piece.kind === "source";
      if (reader) await reader.mix(out, from + into, (s) => (isSource ? duckGain(dubs, s) : 1));
      if (isSource) for (const d of dubs) if (d.end > from + into && d.start < from + into + 1) mixClip(out, from + into, d);
      if (piece.kind === "break" && piece.item.kind === "card") {
        for (let i = 0; i < n; i++) {
          const v = cardBed(into + i / SAMPLE_RATE, piece.durationSec);
          out[0][i] += v;
          out[1][i] += v;
        }
      }
      for (let i = 0; i < n; i++) {
        const g = edgeGain(into + i / SAMPLE_RATE, piece.durationSec);
        out[0][i] = limit(out[0][i] * g);
        out[1][i] = limit(out[1][i] * g);
      }
      yield { at: at / SAMPLE_RATE, channels: out };
    }
    reader?.close();
    done = end;
  }
}

async function outputTarget(needBytes, useDisk) {
  try {
    if (!useDisk) throw new Error("memory");
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    if (quota - usage < needBytes * 1.5) throw new Error("not enough room on disk");
    const dir = await navigator.storage.getDirectory();
    // Clear earlier exports: the creator has downloaded or abandoned them.
    for await (const name of dir.keys()) if (name.startsWith("studio-")) await dir.removeEntry(name).catch(() => {});
    const handle = await dir.getFileHandle(`studio-${Date.now()}.mp4`, { create: true });
    const writable = await handle.createWritable();
    return { target: new StreamTarget(writable, { chunked: true, chunkSize: 4 * 2 ** 20 }), result: () => handle.getFile(), disk: true };
  } catch {
    const target = new BufferTarget();
    return { target, result: () => new Blob([target.buffer], { type: "video/mp4" }), disk: false };
  }
}

async function onExport(message, useDisk = true) {
  const { job, project, timeline, files, dubs, focus, fontUrl } = message;
  exportJob = job;
  const cancelled = () => exportJob !== job;
  const { width: W, height: H } = PRESETS[project.preset];
  const fps = source.fps;
  await loadCanvasFont(fontUrl);

  const images = new Map();
  const clips = new Map();
  for (const [id, { file, kind }] of Object.entries(files)) {
    if (kind === "image") images.set(id, await createImageBitmap(file));
    else clips.set(id, await open(file));
  }

  // Good 720p at a size that sends easily over WhatsApp (about 17 MB a minute).
  const bitrate = Math.round(2_100_000 * Math.min(1, (W * H) / (1280 * 720))) + 100_000;
  const codec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: W, height: H, bitrate, frameRate: fps });
  if (!codec) throw new Error("This browser can't encode video. Use a current version of Chrome, Edge or Safari.");
  if (!(await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: SAMPLE_RATE, bitrate: 160_000 }))) {
    // Firefox and some Linux builds have no AAC encoder: bring our own, only when needed.
    const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
    registerAacEncoder();
  }

  const { target, result, disk } = await outputTarget(((bitrate + 160_000) / 8) * timeline.durationSec, useDisk);
  const frames = Math.max(1, Math.round(timeline.durationSec * fps));
  // "reserve" leaves room for the index at the front, so the MP4 starts playing before it's fully loaded.
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: disk ? "reserve" : "in-memory" }), target });
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
  const scratch = new OffscreenCanvas(Math.round(W / 24), Math.round(H / 24));
  const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2, latencyMode: "quality" });
  const audio = new AudioSampleSource({ codec: "aac", bitrate: 160_000 });
  output.addVideoTrack(video, { frameRate: fps, maximumPacketCount: frames + 8 });
  output.addAudioTrack(audio, { maximumPacketCount: Math.ceil((timeline.durationSec * SAMPLE_RATE) / 1024) + 32 });
  output.setMetadataTags({ title: project.title, comment: "Made with MyFAST Creator Studio" });

  const sound = soundtrack({ timeline, clips, dubs });
  let soundAt = 0;
  const addSound = async (until) => {
    while (soundAt < until) {
      const { value, done } = await sound.next();
      if (done) return void (soundAt = Infinity);
      const n = value.channels[0].length;
      const data = new Float32Array(n * 2);
      data.set(value.channels[0], 0);
      data.set(value.channels[1], n);
      const sample = new AudioSample({ data, format: "f32-planar", numberOfChannels: 2, sampleRate: SAMPLE_RATE, timestamp: value.at });
      await audio.add(sample);
      sample.close();
      soundAt = value.at + n / SAMPLE_RATE;
    }
  };

  const t0 = performance.now();
  let reported = 0;
  let retry = false;
  try {
    await output.start();
    let index = -1;
    let picture = null;
    let last = null;
    for (let n = 0; n < frames; n++) {
      if (cancelled()) throw new Error("cancelled");
      const t = n / fps;
      const at = locate(timeline, t + 1e-4);
      if (at.index !== index) {
        index = at.index;
        await picture?.return();
        picture = null;
        last = null;
        const { piece } = at;
        const media = piece.kind === "source" ? source : piece.kind === "break" && piece.item.kind === "clip" ? clips.get(piece.item.fileId) : null;
        if (media?.video) {
          const stamps = [];
          for (let k = n; k < frames && k / fps + 1e-4 < piece.start + piece.durationSec; k++) stamps.push((piece.from ?? 0) + k / fps - piece.start + 1e-4);
          // Decode no larger than needed: a 4K source for a 720p file is mostly wasted work.
          const [dw, dh] = [media.video.displayWidth, media.video.displayHeight];
          const scale = Math.min(1, Math.max(W / dw, H / dh));
          picture = new CanvasSink(media.video, { width: Math.round(dw * scale), height: Math.round(dh * scale), fit: "fill", poolSize: 3 }).canvasesAtTimestamps(stamps);
        }
      }
      if (picture) {
        const { value } = await picture.next();
        if (value) last = value.canvas;
      }
      drawFrame(ctx, W, H, { project, at, frame: last, images, scratch, focus });
      // Keep sound a second ahead of picture so the file interleaves tightly.
      await addSound(t + 1);
      await video.add(t, 1 / fps);
      const now = performance.now();
      if (now - reported > 250) {
        reported = now;
        postMessage({ type: "progress", job, done: (n + 1) / frames, speed: (t * 1000) / (now - t0) });
      }
    }
    await picture?.return();
    await addSound(Infinity);
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    if (cancelled()) return postMessage({ type: "cancelled", job });
    // The browser's disk space can run out part-way (the AI models live there too): start over in memory.
    if (!disk) throw err;
    retry = true;
  } finally {
    for (const c of clips.values()) c.input.dispose();
    for (const i of images.values()) i.close();
  }
  if (retry) return onExport(message, false);
  const file = await result();
  postMessage({ type: "exported", job, file, codec, seconds: (performance.now() - t0) / 1000, durationSec: timeline.durationSec, fps });
}

self.onmessage = ({ data: msg }) => {
  if (msg.type === "cancel") {
    exportJob = 0;
    return;
  }
  const run = { open: onOpen, speech: onSpeech, export: onExport }[msg.type];
  run?.(msg).catch((err) => postMessage({ type: "error", job: msg.job, message: String(err?.message ?? err) }));
};
